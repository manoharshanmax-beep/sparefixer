import { useState } from 'react';
import { KeyRound, Mail, Smartphone } from 'lucide-react';
import { useStore } from '../context/Store.jsx';
import { api } from '../services/storage.js';
import { PHONE, PHONE_TEXT } from '../data/contact.js';
import { Field, isEmail, isPhone, need, Note, useForm } from './ui.jsx';
import { again, longEnough } from './LoginDialog.jsx';
import Otp from './Otp.jsx';

// The title of the window at each step.
export const STEPS = { who: 'Reset your password', code: 'Enter the code', new: 'Create a new password', done: 'Your password is changed' };
// “Forgot password?”: where the code goes, the code, a new password, done. The server checks every step (forgot, proof and reset in worker/index.js).
export default function Forgot({ at, go, onSignIn }) {
  const { codes, toast } = useStore(), [sent, setSent] = useState(null), [pass, setPass] = useState(null), [problem, setProblem] = useState(''), [busy, setBusy] = useState(false);
  const WAYS = [['email', Mail, 'Email', 'A code to the email address of your account', codes.email], ['phone', Smartphone, codes.phone || 'WhatsApp', 'A code to the mobile number of your account', !!codes.phone], ['recovery', KeyRound, 'Recovery code', 'The code you saved earlier', true]];
  const [by, setBy] = useState(() => WAYS.find((w) => w[4])[0]), phone = by === 'phone', own = by === 'recovery';
  const form = useForm({ email: '', phone: '', code: '', password: '', repeat: '' }, { email: (v) => !phone && isEmail(v), phone: (v) => phone && isPhone(v), code: (v) => own && need('your recovery code')(v), password: longEnough, repeat: again }), to = form.values[phone ? 'phone' : 'email'].trim();
  const work = (fields, job) => async (e) => { e.preventDefault(); if (!form.check(fields)) return; setBusy(true); setProblem(''); try { await job(); } catch (err) { setProblem(err.message); } setBusy(false); };
  const proven = (r) => { setPass(r); go('new'); }, send = async () => setSent({ ...(await api('POST', 'forgot', { by, to })), at: Date.now() });
  const begin = work(['email', 'phone', 'code'], async () => { if (own) proven(await api('POST', 'proof', { by, to, code: form.values.code })); else { await send(); go('code'); } });
  const finish = work(['password', 'repeat'], async () => { try { await api('POST', 'reset', { pass: pass.pass, password: form.values.password }); go('done'); } catch (e) { if (e.code === 'expired') go('who'); throw e; } });

  if (at === 'done') return <div className="stack done"><svg viewBox="0 0 64 64" aria-hidden="true"><circle cx="32" cy="32" r="30" /><path pathLength="1" d="m19 33 9 9 18-20" /></svg><p>Sign in with your new password. For your safety, every device was signed out.</p><button className="btn full" autoFocus onClick={() => onSignIn(pass.email)}>Go to sign-in</button></div>;
  if (at === 'new') return <form className="form" onSubmit={finish} noValidate><p className="soft">Step 3 of 3. For the account <b>{pass.email}</b></p><input type="email" name="username" autoComplete="username" value={pass.email} readOnly hidden />
    <Field label="New password" name="password" type="password" form={form} autoComplete="new-password" strong autoFocus hint="At least 10 characters. Do not share it." /><Field label="New password again" name="repeat" type="password" form={form} autoComplete="new-password" />
    {problem && <Note kind="bad">{problem}</Note>}<button className="btn full" disabled={busy}>{busy ? 'Saving' : 'Save new password'}</button></form>;
  if (at === 'code') return <><p className="soft">{phone ? `Step 2 of 3. If an account has this number, a code is on its way by ${codes.phone}:` : 'Step 2 of 3. If an account has this address, a code is on its way by email:'} <b className="num">{to}</b> <button className="link" onClick={() => go('who')}>Change</button></p>
    <Otp key={sent.at} check={(code) => api('POST', 'proof', { by, to, code })} said="The code is right" onRight={async (r, shown) => { await shown; proven(r); }} lasts={sent.lasts} again={sent.wait} left={sent.left} onResend={() => send().catch((e) => toast(e.message))} onLocked={(m) => { setProblem(m); go('who'); }} />
    <p className="small soft">{phone ? 'Nothing there after two minutes? Use another way, or check that this is the number of your account.' : 'Nothing there after two minutes? Look in the spam folder, use another way, or check that this is the address of your account.'}</p></>;
  return <form className="form" onSubmit={begin} noValidate><p className="soft">Step 1 of 3. How do you want to prove that it is you?</p>
    <div className="ways-in" role="radiogroup" aria-label="How do you want to prove that it is you?">{WAYS.map(([k, I, name, what, on]) => <label key={k} data-off={!on}><input type="radio" name="by" checked={by === k} disabled={!on} onChange={() => { setBy(k); setProblem(''); form.setErrors({}); }} /><I size={20} aria-hidden="true" /><span><b>{name}</b><span className="small soft">{on ? what : 'Not switched on yet'}</span></span></label>)}</div>
    {phone ? <Field label="Mobile number of your account" name="phone" type="tel" form={form} autoComplete="tel" placeholder="98765 43210" /> : <Field label="Email of your account" name="email" type="email" form={form} autoComplete="username" />}
    {own && <Field label="Recovery code" name="code" form={form} autoComplete="off" autoCapitalize="characters" spellCheck="false" hint="The code you saved when you made it in your settings." />}
    {problem && <Note kind="bad">{problem}</Note>}<button className="btn full" disabled={busy}>{busy ? (own ? 'Checking the code' : 'Sending the code') : own ? 'Continue' : 'Send me a code'}</button>
    <p className="small soft">None of these? Shop owners get a new password from Sparefixer: <a className="link" style={{ whiteSpace: 'nowrap' }} href={`tel:${PHONE}`}>{PHONE_TEXT}</a></p></form>;
}
