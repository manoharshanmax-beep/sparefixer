// What cards do under a mouse. The one below the pointer leans towards it, and its picture becomes the live 3D part.
// One listener for the whole page, so nothing re-renders.
import { can3d } from './can3d.js';

const CARDS = '.tile, .card, .shop-card, .guide, .brands > *, .models > *, .types button, .drive a, .stage';

export function startLean() {
  if (!matchMedia('(hover: hover) and (prefers-reduced-motion: no-preference)').matches) return () => {};
  let on = null, host = null, stage = null, timer = 0, off = false;
  const rest = () => { host?.classList.remove('live'); stage?.canvas.remove(); host = null; };
  const wake = async (el) => {
    const img = el.querySelector('.tile-pic > img'), name = img?.src.match(/\/parts\/([\w-]+)\.webp$/)?.[1];
    if (!name || !can3d()) return;
    try {
      const { createStage } = await import('./stage3d.js');
      if (off || on !== el) return;
      stage ||= createStage(); await stage.show(name);
      if (off || on !== el || !img.isConnected) return;
      rest(); host = img.parentElement; stage.into(host); host.classList.add('live');
    } catch { off = true; } // no 3D here: the pictures stay
  };
  const move = (e) => {
    const el = e.target.closest?.(CARDS) || null;
    if (el !== on) {
      on?.style.removeProperty('--x'); on?.style.removeProperty('--y'); on = el; clearTimeout(timer);
      if (host) stage.turn(0, 0);
      timer = setTimeout(() => (el && !off ? wake(el) : rest()), el ? 110 : 420);
    }
    if (!el) return;
    const r = el.getBoundingClientRect(), x = (e.clientX - r.left) / r.width * 2 - 1, y = (e.clientY - r.top) / r.height * 2 - 1;
    el.style.setProperty('--x', x.toFixed(2)); el.style.setProperty('--y', y.toFixed(2));
    if (host && el.contains(host)) stage.turn(x * 1.15, y * .3);
  };
  document.addEventListener('pointermove', move, { passive: true });
  return () => { off = true; clearTimeout(timer); document.removeEventListener('pointermove', move); rest(); stage?.dispose(); };
}
