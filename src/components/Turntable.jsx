import { useEffect, useRef, useState } from 'react';
import { Minus, Plus, Rotate3d, RotateCcw } from 'lucide-react';
import { can3d } from '../services/can3d.js';
import { LICENCES, MODELS } from '../data/models.js';
import { PHOTOS, PHOTO_LICENCES } from '../data/photos.js';
import { PartPic, STAGE } from './ui.jsx';

// A part you can turn. It starts as the picture, and the live model takes over once it has loaded.
// A part with a real photo shows only that: a tap zooms in. Without 3D (an old phone, data saver, no connection) the picture stays, and a tap still zooms in.
export const PhotoCredit = ({ photo: p }) => <p className="small faint" style={{ marginTop: 8 }}>Photo: <a className="link" href={p.source} target="_blank" rel="noreferrer">{p.by || p.site}</a>{p.by && <>, {PHOTO_LICENCES[p.licence] ? <a className="link" href={PHOTO_LICENCES[p.licence]} target="_blank" rel="noreferrer">{p.licence}</a> : p.licence}, {p.cut ? 'cut out' : 'cropped'} and edited</>}</p>;

export default function Turntable({ pic, alt, below }) {
  const box = useRef(null), stage = useRef(null), drag = useRef(null), fingers = useRef(new Map()), close = useRef(1);
  const [live, setLive] = useState(false), [near, setNear] = useState(false), [used, setUsed] = useState(false), [share, setShare] = useState(null);
  const model = MODELS[pic], photo = PHOTOS[pic];
  const zoom = (n) => { close.current = stage.current ? stage.current.zoom(n) : n < 1 ? .52 : 1; setNear(close.current < 1); };

  useEffect(() => {
    if (!model || !can3d()) return;
    const el = box.current; let on = true, s = null, resize = null, wait = 0;
    // The wheel zooms once you are zoomed in, or with a trackpad pinch. Before that it scrolls the page as always.
    const wheel = (e) => { if (!stage.current || !(e.ctrlKey || close.current < 1)) return; e.preventDefault(); zoom(close.current * Math.exp(e.deltaY * (e.ctrlKey ? .01 : .0015))); };
    (async () => {
      setShare(0);
      const { createStage } = await import('../services/stage3d.js');
      if (!on) return;
      s = createStage(); await s.show(pic, (n) => on && setShare(n));
      if (!on) return;
      s.into(el); stage.current = s; setLive(true); el.addEventListener('wheel', wheel, { passive: false });
      resize = new ResizeObserver(() => s.into(el)); resize.observe(el);
      // One small swing says "this turns".
      if (!matchMedia('(prefers-reduced-motion: reduce)').matches) { s.turn(.7, .1); wait = setTimeout(() => !drag.current && s.turn(0, 0), 620); }
    })().catch(() => {}).finally(() => on && setShare(null)); // when it fails, the picture stays
    return () => { on = false; clearTimeout(wait); el.removeEventListener('wheel', wheel); resize?.disconnect(); s?.dispose(); stage.current = null; };
  }, [pic]);

  const gap = () => { const [a, b] = [...fingers.current.values()]; return Math.hypot(a.x - b.x, a.y - b.y); };
  const down = (e) => {
    if (e.isPrimary) { fingers.current.clear(); drag.current = { x: e.clientX, y: e.clientY, far: 0 }; }
    fingers.current.set(e.pointerId, { x: e.clientX, y: e.clientY }); e.currentTarget.setPointerCapture(e.pointerId);
  };
  const up = (e) => fingers.current.delete(e.pointerId);
  const move = (e) => {
    const d = drag.current; if (!d || !e.buttons || !stage.current || !fingers.current.has(e.pointerId)) return;
    const two = fingers.current.size === 2, before = two && gap();
    fingers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (two) { zoom(close.current * before / Math.max(1, gap())); d.far = 99; return setUsed(true); }
    if (!e.isPrimary) return;
    const dx = e.clientX - d.x, dy = e.clientY - d.y, k = 4.2 / box.current.clientWidth;
    d.x = e.clientX; d.y = e.clientY; d.far += Math.abs(dx) + Math.abs(dy);
    stage.current.drag(dx * k, dy * k * .6); if (d.far > 20) setUsed(true);
  };
  const click = () => { if (drag.current?.far > 6) return; zoom(near ? 1 : .52); };
  const key = (e) => { const turn = { ArrowLeft: [-.4, 0], ArrowRight: [.4, 0], ArrowUp: [0, -.2], ArrowDown: [0, .2] }[e.key]; if (turn && stage.current) { e.preventDefault(); drag.current = {}; stage.current.drag(...turn); setUsed(true); } };
  const reset = () => { drag.current = {}; stage.current.reset(); close.current = 1; setNear(false); };

  return (
    <div className="turn-box">
      <button ref={box} type="button" className={`stage turn ${live ? 'live' : ''} ${near ? 'near' : ''}`} aria-label={`${alt}. ${live ? 'Drag or use the arrow keys to turn it. ' : ''}Press to zoom ${near ? 'out' : 'in'}`} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onClick={click} onKeyDown={key}>
        <PartPic pic={pic} eager={!below} sizes={STAGE} />
        {live && !used && <span className="hint"><Rotate3d size={18} aria-hidden="true" />Drag to turn</span>}
        {!live && share !== null && <span className="hint late" role="status">Loading 3D view{share > 0 && ` ${Math.round(share * 100)}%`}</span>}
      </button>
      {live && <div className="turn-tools" role="group" aria-label="3D view">
        <button type="button" aria-label="Zoom in" onClick={() => zoom(close.current * .75)}><Plus size={18} /></button>
        <button type="button" aria-label="Zoom out" disabled={!near} onClick={() => zoom(close.current / .75)}><Minus size={18} /></button>
        <button type="button" aria-label="Reset view" onClick={reset}><RotateCcw size={17} /></button>
      </div>}
      {photo && <PhotoCredit photo={photo} />}
      {model?.real && <p className="small faint" style={{ marginTop: 8 }}>3D model: <a className="link" href={model.source} target="_blank" rel="noreferrer">{model.name}</a> by {model.by}{LICENCES[model.licence] && <>, <a className="link" href={LICENCES[model.licence]} target="_blank" rel="noreferrer">{model.licence}</a></>}{model.changed && `, ${model.changed}`}</p>}
    </div>
  );
}
