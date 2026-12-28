import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ChevronDown } from 'lucide-react';
import { useStore } from '../context/Store.jsx';
import { SEE_THROUGH } from '../data/seeThrough.js';
import { applies } from '../data/partTypes.js';
import { can3d } from '../services/can3d.js';
import { asset } from '../services/catalogue.js';
import { LICENCES, MODELS } from '../data/models.js';

const KINDS = { body: 'Outside', car: 'Inside', bike: 'Bike' }, credit = MODELS['concept-car'];

// A whole car, and a see-through car and bike with every part at its place. Point at one, or at its name in the list, and it lights up.
// Without 3D (data saver, an old phone, no connection) the still picture stays and the list does the same job.
export default function SeeThrough() {
  const { vehicle } = useStore(), go = useNavigate();
  const box = useRef(null), car = useRef(null), drag = useRef(null), frame = useRef(0);
  const [shown, setKind] = useState('body'), bike = /bike|scooter/.test(vehicle?.type), kind = bike ? 'bike' : vehicle && shown === 'bike' ? 'body' : shown; // your own kind of vehicle, and only the parts it has
  const [near, setNear] = useState(false), [live, setLive] = useState(false), [on, setOn] = useState(null);
  const groups = SEE_THROUGH[kind].map(([title, list]) => [title, list.filter(([, t]) => !vehicle || applies(t, vehicle.type, vehicle))]).filter(([, list]) => list.length), typeOf = (pic) => groups.flatMap(([, list]) => list).find(([p]) => p === pic)?.[1], part = on && typeOf(on);

  useEffect(() => {
    if (!can3d()) return;
    const watch = new IntersectionObserver(([e]) => { if (e.isIntersecting) { setNear(true); watch.disconnect(); } }, { rootMargin: '500px' });
    watch.observe(box.current); return () => watch.disconnect();
  }, []);

  useEffect(() => {
    if (!near) return;
    const el = box.current; let here = true, made = null;
    const scroll = () => { const b = el.getBoundingClientRect(), share = (innerHeight - b.top) / (innerHeight + b.height); if (share > 0 && share < 1) made.scroll(share); };
    const place = (name, x, y) => { setOn(name); if (name) { el.style.setProperty('--px', x + '%'); el.style.setProperty('--py', y + '%'); } };
    import('../services/car3d.js').then((m) => m.createCar(el, kind, place)).then((c) => {
      if (!here) return c.dispose();
      made = car.current = c; setLive(true);
      if (!matchMedia('(prefers-reduced-motion: reduce)').matches) { addEventListener('scroll', scroll, { passive: true }); scroll(); }
    }).catch(() => {}); // the picture stays
    return () => { here = false; removeEventListener('scroll', scroll); cancelAnimationFrame(frame.current); made?.dispose(); car.current = null; setLive(false); setOn(null); };
  }, [near, kind]);

  const down = (e) => { if (e.target.closest('a')) return; drag.current = { x: e.clientX, y: e.clientY, far: 0 }; e.currentTarget.setPointerCapture(e.pointerId); };
  const move = (e) => {
    const d = drag.current, { clientX: x, clientY: y } = e;
    if (!car.current) return;
    if (d && e.buttons) { const k = 3.4 / box.current.clientWidth; car.current.drag((d.x - x) * k, (y - d.y) * k * .7); d.far += Math.abs(x - d.x) + Math.abs(y - d.y); d.x = x; d.y = y; return; }
    if (e.pointerType === 'mouse') { cancelAnimationFrame(frame.current); frame.current = requestAnimationFrame(() => car.current?.pick(x, y)); }
  };
  const leave = () => { cancelAnimationFrame(frame.current); if (!drag.current) car.current?.light(null); };
  // A mouse has already named the part, so a click opens it. A finger names it first; its label is the link.
  const click = (e) => {
    const far = drag.current?.far; drag.current = null;
    if (!car.current || far > 6 || e.target.closest('a')) return;
    const touch = e.nativeEvent.pointerType === 'touch', pic = car.current.pick(e.clientX, e.clientY, touch ? 16 : 0);
    if (typeOf(pic) && !touch) go(`/part/${typeOf(pic).id}`);
  };
  const light = (pic) => () => car.current?.light(pic);

  return (
    <section className="see">
      <div className="wrap see-in">
        <div className="see-copy">
          <h2>Don’t know its name? Point at it.</h2>
          <p>{kind === 'body' ? 'A concept car, not one you can buy, with its parts where yours are. ' : `Every part sits where it does on a typical petrol ${kind}. `}{live ? 'Drag to turn it. Pick a part to see what it does and which number fits yours.' : 'Pick a part to see what it does and which number fits yours.'}</p>
          {!bike && <div className="see-switch" role="group" aria-label="View">{Object.keys(KINDS).filter((k) => !vehicle || k !== 'bike').map((k) => <button key={k} aria-pressed={k === kind} onClick={() => setKind(k)}>{KINDS[k]}</button>)}</div>}
        </div>
        <div className="see-list">{groups.map(([title, list], i) => <details key={kind + title} name="see" open={!i}><summary>{title}<ChevronDown size={18} aria-hidden="true" /></summary>
          <div>{list.map(([pic, t]) => <Link key={pic} to={`/part/${t.id}`} className={pic === on ? 'on' : ''} onPointerEnter={light(pic)} onPointerLeave={light(null)} onFocus={light(pic)} onBlur={light(null)}>{t.name}</Link>)}</div></details>)}</div>
        <div ref={box} className={`see-stage ${live ? 'live' : ''} ${on ? 'lit' : ''}`} onPointerDown={down} onPointerMove={move} onPointerLeave={leave} onClick={click}>
          <img src={asset(`images/hero/see-${kind}.webp`)} alt={kind === 'body' ? 'A grey concept car' : `A see-through ${kind} with its parts inside`} width={kind === 'bike' ? 1400 : 1640} height="800" loading="lazy" draggable="false" />
          {part && <><i className="see-dot" /><Link className="see-tag" to={`/part/${part.id}`}>{part.name}</Link></>}
          {kind === 'body' && <p className="see-credit">3D model: <a href={credit.source} target="_blank" rel="noreferrer">{credit.name}</a> by {credit.by}, <a href={LICENCES[credit.licence]} target="_blank" rel="noreferrer">{credit.licence}</a>, {credit.changed}</p>}
        </div>
      </div>
    </section>
  );
}
