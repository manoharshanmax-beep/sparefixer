import { useEffect, useRef } from 'react';
import { Link } from 'react-router-dom';
import { asset } from '../services/catalogue.js';
import { POINTS } from '../data/hero.js';

// The pictures are numbered: 0 is the wheel closed up, 23 is fully open, 24 to 35 walk the camera round it.
const OPEN = 23, LAST = 35;
// Same order as POINTS: the part page, its label, and the side the label sits on.
const LABELS = [['tyres', 'Tyre', 'up'], ['alloy-wheels', 'Alloy wheel', 'down'], ['brake-discs', 'Brake disc', 'up'], ['brake-calipers', 'Brake caliper', 'up'], ['brake-pads', 'Brake pads', 'down'], ['wheel-hubs', 'Wheel hub', 'down'], ['struts', 'Strut', 'up']];
let frames = null; // kept after the first visit, so coming back does not play the opening again

export default function HeroScene() {
  const box = useRef(null), canvas = useRef(null);

  useEffect(() => {
    // Standing still and fully open, so the sharp picture can show. A class, not state, because it changes while the pointer moves.
    const rest = (on) => box.current.classList.toggle('rest', on), stay = () => { box.current.classList.add('named'); rest(true); };
    if (matchMedia('(prefers-reduced-motion: reduce)').matches || navigator.connection?.saveData) return stay();
    const hero = box.current.closest('.hero'), names = [...box.current.querySelectorAll('a')], ctx = canvas.current.getContext('2d');
    const touch = matchMedia('(hover: none)').matches;
    let live = true, at = frames ? OPEN : 0, to = at, shown = -1, last = 0, raf = 0;
    const paint = () => {
      const i = Math.round(at);
      if (i === shown) return;
      ctx.drawImage(frames[i], 0, 0, canvas.current.width, canvas.current.height);
      POINTS[i].forEach(([x, y], n) => { names[n].style.setProperty('--px', x); names[n].style.setProperty('--py', y); });
      box.current.classList.toggle('named', i > OPEN - 5);
      shown = i;
    };
    const step = (now) => {
      if (!box.current) return; // the page was left a moment ago
      at += (to - at) * (1 - Math.exp(-Math.min(50, now - (last || now)) / 240)); last = now;
      if (Math.abs(to - at) < .25) at = to;
      paint();
      if (at !== to) { raf = requestAnimationFrame(step); return; }
      raf = last = 0;
      if (at === OPEN) rest(true);
    };
    const go = (n) => { if (!frames) return; to = Math.max(0, Math.min(LAST, n)); if (to !== at) rest(false); raf ||= requestAnimationFrame(step); };
    // Left closes it, right opens it and walks round. It holds still while a label is under the pointer.
    const move = (e) => { if (e.pointerType === 'touch' || e.target.closest('a, button')) return; const r = hero.getBoundingClientRect(); go(OPEN + ((e.clientX - r.left) / r.width * 2 - 1) * 12); };
    const leave = () => go(OPEN);
    const scroll = () => scrollY < hero.offsetHeight && go(OPEN + 12 * scrollY / hero.offsetHeight);
    const load = async () => {
      try {
        frames ||= await Promise.all(Array.from({ length: LAST + 1 }, async (_, i) => { const im = new Image(); im.src = asset(`images/hero/${innerWidth < 900 ? 's' : 'l'}/${i}.webp`); await im.decode(); return im; }));
        if (live && box.current) { paint(); go(OPEN); }
      } catch { if (live && box.current) stay(); } // offline: the open picture says the same thing
    };
    if (document.readyState === 'complete') load(); else addEventListener('load', load, { once: true });
    if (touch) addEventListener('scroll', scroll, { passive: true });
    else { hero.addEventListener('pointermove', move, { passive: true }); hero.addEventListener('pointerleave', leave); }
    return () => { live = false; cancelAnimationFrame(raf); removeEventListener('load', load); removeEventListener('scroll', scroll); hero.removeEventListener('pointermove', move); hero.removeEventListener('pointerleave', leave); };
  }, []);

  const still = (n) => ({ src: asset(`images/hero/${n}.webp`), srcSet: `${asset(`images/hero/${n}-s.webp`)} 1200w, ${asset(`images/hero/${n}.webp`)} 2400w`, sizes: '(max-width: 900px) 150vw, 110vw', width: 2400, height: 1290 });
  return (
    <div ref={box} className="scene">
      <img {...still('shut')} alt="A wheel in a dark garage. Its parts come apart: strut, wheel hub, brake caliper, brake pads, brake disc, tyre and alloy wheel" fetchPriority="high" />
      <canvas ref={canvas} width="1360" height="731" aria-hidden="true" />
      <img {...still('open')} className="open" alt="" fetchPriority="low" />
      {LABELS.map(([id, label, side], n) => <Link key={id} className={side} to={`/part/${id}`} style={{ '--px': POINTS[OPEN][n][0], '--py': POINTS[OPEN][n][1] }}><span>{label}</span></Link>)}
    </div>
  );
}
