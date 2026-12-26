import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, ChevronRight } from 'lucide-react';
import { useStore } from '../context/Store.jsx';
import { LogoStamp, longEnough, WHO } from '../components/LoginDialog.jsx';
import Otp from '../components/Otp.jsx';
import { Dialog, Field, isEmail, isPhone, Loading, need, Note, useForm } from '../components/ui.jsx';
import { incorrect } from '../services/otp.js';
import { save } from '../services/storage.js';
import { auth, ways } from './api.js';

const ten = (v) => String(v || '').replace(/\D/g, '').slice(-10);
// Supabase answers in English for developers. These are the ones a visitor can meet.
const SAYS = [[/invalid login credentials/i, 'That email and password do not match.'], [/already registered|already been registered/i, 'This email already has an account. Sign in, or use “Forgot password?”.'], [/not confirmed/i, 'Confirm your email first. We can send the code again.'], [/expired|invalid.*(token|otp)|token.*invalid/i, 'That code is wrong or too old. Check it, or ask for a new one.'], [/rate limit|too many|only request this after|security purposes/i, 'Please wait a minute before you ask again.'], [/different from the old/i, 'Choose a password you have not used here before.'], [/password should|weak/i, 'Choose a longer or less common password.'], [/fetch|network/i, 'No connection. Check your internet and try again.']];
const ok = (r) => { if (r.error) throw Error(SAYS.find(([re]) => re.test(r.error.message))?.[1] || r.error.message); return r.data; };
function useSend(work) { const [busy, setBusy] = useState(false), [problem, setProblem] = useState(''); return { busy, problem, setProblem, send: (form) => async (e) => { e.preventDefault(); if (!form.check()) return; setBusy(true); setProblem(''); try { await work(form.values); } catch (err) { setProblem(err.message); } setBusy(false); } }; }

// The same floating window as before: who are you, then an email and password, a code by SMS, or Google.
export default function SignIn({ onClose, onDone, reason, start, step: first }) {
  const { account, toast } = useStore(), [who, setWho] = useState(start || (reason || first ? 'customer' : '')), [step, setStep] = useState(first || 'in'), [code, setCode] = useState(null), [can, setCan] = useState(null), [over, setOver] = useState(''), shown = useRef(null), tries = useRef(0);
  useEffect(() => { ways().then(setCan); }, []);
  // The account arrives a moment after signing in. Then the window closes and the page carries on where it was.
  useEffect(() => { if (!account || step === 'new' || code?.type === 'recovery' && step === 'code') return; let on = true; Promise.resolve(shown.current).then(() => { if (on) { toast(`Signed in as ${account.name}`); onDone({ ...account, role: who === 'admin' && account.role !== 'admin' ? 'customer' : who === 'seller' && account.role === 'customer' ? 'seller' : account.role }); } }); return () => { on = false; }; }, [account?.id, step]); // eslint-disable-line
  const google = async () => { try { save('live:next', location.pathname + location.search); ok(await auth.signInWithOAuth({ provider: 'google', options: { redirectTo: location.origin + location.pathname + location.search } })); } catch (e) { toast(e.message); } };
  const sent = (c) => { tries.current = 0; setOver(''); setCode({ ...c, at: Date.now() }); setStep('code'); };
  // shortcut: three tries are counted here, Supabase itself limits by time. Count them on the server if codes are ever guessed.
  const check = async (token) => {
    const r = await auth.verifyOtp(code.phone ? { phone: '+91' + code.phone, token, type: 'sms' } : { email: code.email, token, type: code.type });
    if (r.error && /expired|invalid/i.test(r.error.message)) incorrect(3 - ++tries.current);
    return ok(r);
  };
  const right = async (_r, wait) => { shown.current = wait; if (code.type === 'recovery') { await wait; setStep('new'); } };
  const again = () => (code.phone ? auth.signInWithOtp({ phone: '+91' + code.phone }) : code.type === 'recovery' ? auth.resetPasswordForEmail(code.email) : auth.resend({ type: 'signup', email: code.email })).then(ok).then(() => setCode((c) => ({ ...c, at: Date.now() })), (e) => toast(e.message));
  const title = step === 'new' ? 'Choose a new password' : step === 'code' ? 'Enter the code' : !who ? 'Who is signing in?' : { in: `${WHO[who][1]} sign-in`, up: 'Create your account', forgot: 'Forgot your password?', phone: `${WHO[who][1]} sign-in` }[step];
  const link = (to, text) => <button className="link small" onClick={() => setStep(to)}>{text}</button>;
  const body = step === 'new' ? <NewPassword onDone={() => { toast('Password changed'); setStep('in'); }} />
    : step === 'code' ? <><p className="soft" style={{ textAlign: 'center' }}>Sent to <b>{code.phone ? `+91 ${code.phone}` : code.email}</b>. <button className="link" onClick={() => setStep(code.phone ? 'phone' : 'in')}>Change</button></p><Otp key={code.at} check={check} onRight={right} onResend={again} left={3 - tries.current} onLocked={(m) => { setOver(m); setStep(code.phone ? 'phone' : 'in'); }} />{!code.phone && <p className="small soft" style={{ textAlign: 'center' }}>Nothing there? Look in the spam folder.</p>}</>
    : !who ? <div className="who">{Object.entries(WHO).map(([k, [I, name, what]]) => <button key={k} onClick={() => setWho(k)}><I size={22} aria-hidden="true" /><span><b>{name}</b><span className="small soft">{what}</span></span><ChevronRight size={18} aria-hidden="true" /></button>)}</div>
    : !can ? <Loading rows={2} />
    : <>{over && <Note kind="bad">{over}</Note>}{reason && <p className="soft">{reason}</p>}
        {step === 'phone' ? <Phone sent={sent} /> : step === 'up' ? <Create sent={sent} /> : step === 'forgot' ? <Forgot sent={sent} /> : <Password sent={sent} />}
        <div className="between">{step === 'in' ? <>{who !== 'admin' ? link('up', 'Create an account') : <span />}{link('forgot', 'Forgot password?')}</> : link('in', 'Sign in with email and password')}</div>
        {(can.phone || can.google) && <div className="stack-s">{can.phone && step !== 'phone' && <button className="btn line" onClick={() => setStep('phone')}>Get a code by SMS</button>}{can.google && <button className="btn line" onClick={google}>Continue with Google</button>}</div>}</>;
  return <Dialog className="glass" top={<LogoStamp />} title={title} onClose={onClose}><div className="stack step" key={who + step + code?.at}>{body}{who && !reason && !first && step !== 'code' && step !== 'new' && <button className="btn quiet" onClick={() => { setWho(''); setStep('in'); }}><ArrowLeft size={16} aria-hidden="true" />Someone else</button>}</div></Dialog>;
}
function Password({ sent }) {
  const form = useForm({ email: '', password: '' }, { email: isEmail, password: need('your password') });
  const s = useSend(async ({ email, password }) => { const r = await auth.signInWithPassword({ email: email.trim(), password }); if (r.error && /not confirmed/i.test(r.error.message)) { await auth.resend({ type: 'signup', email: email.trim() }); return sent({ email: email.trim(), type: 'signup' }); } ok(r); });
  return <form className="form" noValidate onSubmit={s.send(form)}><Field label="Email" name="email" type="email" form={form} autoComplete="username" /><Field label="Password" name="password" type="password" form={form} autoComplete="current-password" />{s.problem && <Note kind="bad">{s.problem}</Note>}<button className="btn" disabled={s.busy}>{s.busy ? 'Signing in' : 'Sign in'}</button></form>;
}
function Create({ sent }) {
  const form = useForm({ name: '', email: '', password: '' }, { name: need('your name'), email: isEmail, password: longEnough });
  const s = useSend(async ({ name, email, password }) => { const d = ok(await auth.signUp({ email: email.trim(), password, options: { data: { name: name.trim() }, emailRedirectTo: location.origin } })); if (d.user && !d.user.identities?.length && !d.session) throw Error(SAYS[1][1]); if (!d.session) sent({ email: email.trim(), type: 'signup' }); });
  return <form className="form" noValidate onSubmit={s.send(form)}><Field label="Your name" name="name" form={form} autoComplete="name" /><Field label="Email" name="email" type="email" form={form} autoComplete="username" hint="We send a code to this address." /><Field label="Choose a password" name="password" type="password" form={form} autoComplete="new-password" hint="At least 10 characters." />{s.problem && <Note kind="bad">{s.problem}</Note>}<button className="btn" disabled={s.busy}>{s.busy ? 'Creating your account' : 'Create account'}</button></form>;
}
function Forgot({ sent }) {
  const form = useForm({ email: '' }, { email: isEmail }), s = useSend(async ({ email }) => { ok(await auth.resetPasswordForEmail(email.trim(), { redirectTo: location.origin })); sent({ email: email.trim(), type: 'recovery' }); });
  return <form className="form" noValidate onSubmit={s.send(form)}><Field label="Email" name="email" type="email" form={form} autoComplete="username" hint="We send a code to set a new password." />{s.problem && <Note kind="bad">{s.problem}</Note>}<button className="btn" disabled={s.busy}>Send me a code</button></form>;
}
function Phone({ sent }) {
  const form = useForm({ phone: '' }, { phone: isPhone }), s = useSend(async ({ phone }) => { ok(await auth.signInWithOtp({ phone: '+91' + ten(phone) })); sent({ phone: ten(phone) }); });
  return <form className="form" noValidate onSubmit={s.send(form)}><Field label="Mobile number" name="phone" type="tel" form={form} autoComplete="tel" placeholder="98765 43210" hint="We send a 6-digit code to this number by SMS." />{s.problem && <Note kind="bad">{s.problem}</Note>}<button className="btn" disabled={s.busy}>{s.busy ? 'Sending the code' : 'Get my code'}</button></form>;
}
export function NewPassword({ onDone, card }) {
  const start = { password: '', repeat: '' }, form = useForm(start, { password: longEnough, repeat: (v, a) => (v === a.password ? '' : 'The two passwords are different') });
  const s = useSend(async ({ password }) => { ok(await auth.updateUser({ password })); form.setValues(start); onDone(); });
  return <form className={`form ${card ? 'sheet' : ''}`} noValidate onSubmit={s.send(form)}>{card && <h2>Change password</h2>}<div className={card ? 'cols' : 'form'}><Field label="New password" name="password" type="password" form={form} autoComplete="new-password" hint="At least 10 characters." /><Field label="Type it again" name="repeat" type="password" form={form} autoComplete="new-password" /></div>{s.problem && <Note kind="bad">{s.problem}</Note>}<button className="btn" style={{ justifySelf: card ? 'start' : undefined }} disabled={s.busy}>Save new password</button></form>;
}
