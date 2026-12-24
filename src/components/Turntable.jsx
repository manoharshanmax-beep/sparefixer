import { useEffect, useRef, useState } from 'react';
import { Rotate3d } from 'lucide-react';
import { can3d } from '../services/can3d.js';
import { PartPic } from './ui.jsx';

// A part you can turn. It starts as the picture, and the live model takes over once it has loaded.
// Without 3D (an old phone, data saver, no connection) the picture stays, and a tap still zooms in.
export default function Turntable({ pic, alt }) {
  const box = useRef(null), stage = useRef(null), drag = useRef(null);
  const [live, setLive] = useState(false), [near, setNear] = useState(false), [used, setUsed] = useState(false);

  useEffect(() => {
    if (!can3d()) return;
    let on = true, s = null, resize = null, wait = 0;
    (async () => {
      const { createStage } = await import('../services/stage3d.js');
      if (!on) return;
      s = createStage(); await s.show(pic);
      if (!on) return;
      s.into(box.current); stage.current = s; setLive(true);
      resize = new ResizeObserver(() => s.into(box.current)); resize.observe(box.current);
      // One small swing says "this turns".
      if (!matchMedia('(prefers-reduced-motion: reduce)').matches) { s.turn(.7, .1); wait = setTimeout(() => !drag.current && s.turn(0, 0), 620); }
    })().catch(() => {}); // the picture stays
    return () => { on = false; clearTimeout(wait); resize?.disconnect(); s?.dispose(); stage.current = null; };
  }, [pic]);

  const down = (e) => { drag.current = { x: e.clientX, y: e.clientY, far: 0 }; e.currentTarget.setPointerCapture(e.pointerId); };
  const move = (e) => {
    const d = drag.current; if (!d || !e.buttons || !stage.current) return;
    const dx = e.clientX - d.x, dy = e.clientY - d.y, k = 4.2 / box.current.clientWidth;
    d.x = e.clientX; d.y = e.clientY; d.far += Math.abs(dx) + Math.abs(dy);
    stage.current.drag(dx * k, dy * k * .6); if (d.far > 20) setUsed(true);
  };
  const click = () => { if (drag.current?.far > 6) return; stage.current?.zoom(!near); setNear(!near); };
  const key = (e) => { const turn = { ArrowLeft: [-.4, 0], ArrowRight: [.4, 0], ArrowUp: [0, -.2], ArrowDown: [0, .2] }[e.key]; if (turn && stage.current) { e.preventDefault(); drag.current = {}; stage.current.drag(...turn); setUsed(true); } };

  return (
    <button ref={box} type="button" className={`stage turn ${live ? 'live' : ''} ${near ? 'near' : ''}`} aria-label={`${alt}. ${live ? 'Drag or use the arrow keys to turn it. ' : ''}Press to zoom ${near ? 'out' : 'in'}`} onPointerDown={down} onPointerMove={move} onClick={click} onKeyDown={key}>
      <PartPic pic={pic} eager />
      {live && !used && <span className="hint"><Rotate3d size={18} aria-hidden="true" />Drag to turn</span>}
    </button>
  );
}
