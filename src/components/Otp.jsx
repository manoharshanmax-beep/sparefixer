import { useEffect, useRef, useState } from 'react';
import { ClipboardPaste } from 'lucide-react';

const wait = (ms) => new Promise((done) => setTimeout(done, ms));
// Six digits stamped on two steel plates. While the code is checked the plates close up and strain.
// A right code folds them away into a tick. A wrong one springs the seam open, and the digits stay readable.
export default function Otp({ check, onRight, onResend }) {
  const [code, setCode] = useState(''), [state, setState] = useState('typing'), [said, setSaid] = useState(''), [left, setLeft] = useState(30), box = useRef(null);
  useEffect(() => { box.current.focus(); }, []);
  useEffect(() => { if (!left) return; const t = setTimeout(() => setLeft(left - 1), 1000); return () => clearTimeout(t); }, [left]);
  const type = async (text) => {
    let v = text.replace(/\D/g, '');
    if (state === 'wrong' && v.length > 6) v = v.slice(6); // typing on after a wrong code starts a new one
    v = v.slice(0, 6); setCode(v); setSaid(''); setState('typing');
    if (v.length < 6) return;
    setState('checking'); setSaid('Checking the code');
    const [r] = await Promise.allSettled([check(v), wait(1000)]);
    if (r.status === 'rejected') { setState('wrong'); setSaid(r.reason.message); box.current?.select(); return; }
    setState('right'); setSaid('Signed in'); onRight(r.value, wait(1500));
  };
  const plate = (from) => <span className="slab" data-full={code.length >= from + 3}>{[0, 1, 2].map((i) => <span key={i} data-on={from + i < code.length} data-next={from + i === code.length}>{code[from + i]}</span>)}</span>;
  return (
    <div className="otp" data-state={state}>
      <div className="otp-code">
        <input ref={box} value={code} onChange={(e) => type(e.target.value)} readOnly={state === 'checking' || state === 'right'} inputMode="numeric" autoComplete="one-time-code" aria-label="6-digit code" aria-invalid={state === 'wrong'} aria-describedby="otp-said" />
        <div className="plates" aria-hidden="true">{plate(0)}<span className="seam"><i /><b>!</b></span>{plate(3)}</div>
        <svg className="otp-tick" viewBox="0 0 64 64" aria-hidden="true"><circle cx="32" cy="32" r="30" /><path pathLength="1" d="m19 33 9 9 18-20" /></svg>
      </div>
      <p className="otp-said" id="otp-said" role="status">{said}</p>
      <div className="between small">{navigator.clipboard?.readText ? <button className="row-s link" onClick={() => navigator.clipboard.readText().then(type, () => box.current.focus())}><ClipboardPaste size={16} />Paste code</button> : <span />}
        {left ? <span className="soft num">New code in 0:{String(left).padStart(2, '0')}</span> : <button className="link" onClick={onResend}>Send a new code</button>}</div>
    </div>
  );
}
