import { useEffect, useRef, useState } from 'react';
import { ClipboardPaste } from 'lucide-react';

const wait = (ms) => new Promise((done) => setTimeout(done, ms)), clock = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
// Six boxes, one digit each. The next box lights up by itself, and a pasted code fills them all. Under the boxes is one real field, because
// phones only offer the code from a message, and only paste it whole, into a single field.
// `check` throws an error with a `code`: 'wrong', 'expired' or 'locked'. Any other error never reached the check, so the digits stay for another go.
// The field is never locked while a code is checked: on a phone that closes the keyboard, and it did not come back.
export default function Otp({ check, onRight, onResend, onLocked, lasts = 300, again = 30, left = 3, said: right = 'Signed in' }) {
  const [code, setCode] = useState(''), [state, setState] = useState('typing'), [said, setSaid] = useState(left < 3 ? `You have ${left} ${left === 1 ? 'attempt' : 'attempts'} remaining.` : ''), [sending, setSending] = useState(false), [past, setPast] = useState(0), box = useRef(null), busy = useRef(false), alive = useRef(true), start = useRef(Date.now());
  const more = Math.max(0, again - past), ends = Math.max(0, lasts - past);
  useEffect(() => { alive.current = true; box.current.focus(); const t = setInterval(() => setPast(Math.floor((Date.now() - start.current) / 1000)), 500); return () => { alive.current = false; clearInterval(t); }; }, []);
  const verify = async (v) => {
    if (busy.current) return;
    busy.current = true; setState('checking'); setSaid('Checking the code');
    const [r] = await Promise.allSettled([check(v), wait(700)]);
    if (!alive.current) return;
    if (r.status === 'fulfilled') { setState('right'); setSaid(right); return onRight(r.value, wait(1500)); }
    busy.current = false;
    const e = r.reason, asked = ['wrong', 'expired'].includes(e.code);
    if (e.code === 'locked') return onLocked(e.message);
    if (asked) setCode('');
    setState(asked ? e.code : 'again'); setSaid(asked ? e.message : `${e.message} This was not counted as an attempt.`);
    box.current.focus();
  };
  const type = (text) => {
    if (busy.current) return;
    const v = text.replace(/\D/g, '').slice(0, 6); setCode(v); setState('typing');
    if (v.length === 6) verify(v);
  };
  // Android reads the code from the SMS when the message names this site. iPhones and keyboards offer it above the keys by themselves.
  useEffect(() => { if (!('OTPCredential' in window)) return; const stop = new AbortController(); navigator.credentials.get({ otp: { transport: ['sms'] }, signal: stop.signal }).then((o) => o?.code && type(o.code), () => {}); return () => stop.abort(); }, []); // eslint-disable-line
  const resend = async () => { setSending(true); await onResend(); if (alive.current) setSending(false); };
  return (
    <div className="otp" data-state={{ expired: 'wrong', again: 'typing' }[state] || state}>
      <div className="otp-code">
        <input ref={box} value={code} onChange={(e) => type(e.target.value)} inputMode="numeric" autoComplete="one-time-code" aria-label="6-digit code" aria-invalid={state === 'wrong'} aria-describedby="otp-said" />
        <div className="digits" aria-hidden="true">{[0, 1, 2, 3, 4, 5].map((i) => <span key={i} data-on={i < code.length} data-next={i === code.length} style={{ '--i': i }}>{code[i]}</span>)}</div>
        <svg className="otp-tick" viewBox="0 0 64 64" aria-hidden="true"><circle cx="32" cy="32" r="30" /><path pathLength="1" d="m19 33 9 9 18-20" /></svg>
      </div>
      <p className="otp-said" id="otp-said" role="status">{said}</p>
      <button type="button" className="btn full" disabled={code.length < 6 || ['checking', 'right'].includes(state)} onClick={() => verify(code)}>{state === 'checking' ? 'Checking' : 'Verify OTP'}</button>
      <div className="between small">{navigator.clipboard?.readText ? <button type="button" className="row-s link" onClick={() => navigator.clipboard.readText().then(type, () => box.current.focus())}><ClipboardPaste size={16} />Paste code</button> : <span />}
        {more ? <span className="soft num">Resend OTP in {clock(more)}</span> : <button type="button" className="link" disabled={sending || ['checking', 'right'].includes(state)} onClick={resend}>{sending ? 'Sending' : 'Resend OTP'}</button>}</div>
      <p className="small soft num">{ends ? `This OTP expires in ${clock(ends)}` : 'This OTP has expired. Press “Resend OTP” to get a new one.'}</p>
    </div>
  );
}
