import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, ChevronRight, ShieldUser, ShoppingBag, Store } from 'lucide-react';
import { useStore } from '../context/Store.jsx';
import { api } from '../services/storage.js';
import { download } from '../services/text.js';
import { MARK, WORD } from '../data/logo.js';
import { PHONE, PHONE_TEXT } from '../data/contact.js';
import { Dialog, Field, Loading, Note, isEmail, isPhone, need, useForm } from './ui.jsx';
import Language from './Language.jsx';
import Otp from './Otp.jsx';
import { LIVE } from '../services/live.js';
import { ROLES } from '../services/account.js';
import { demoCheck, demoCode } from '../services/otp.js';

export { isSeller, ROLES } from '../services/account.js';

const SignIn = LIVE ? lazy(() => import('../live/SignIn.jsx')) : null;

// The whole logo as it is on the business card, in brushed steel.
export const LogoStamp = () => <svg className="stamp" viewBox="0 0 525 243" aria-hidden="true"><defs><linearGradient id="steel" x1="0" y1="0" x2=".35" y2="1"><stop stopColor="var(--steel-1)" /><stop offset="1" stopColor="var(--steel-2)" /></linearGradient></defs>{[MARK, WORD].map(([steel, red]) => <g key={red}><path fill="url(#steel)" d={steel} /><path fill="var(--red)" d={red} /></g>)}</svg>;

export function DemoNote() {
  return <Note>This is a demo account kept only in this browser. We do not ask for a password.</Note>;
}
// Real sign-in for sellers and the admin. The server checks the password.
export function PasswordForm({ onDone }) {
  const { login, toast } = useStore(), [busy, setBusy] = useState(false), [problem, setProblem] = useState('');
  const form = useForm({ email: '', password: '' }, { email: isEmail, password: need('your password') });
  const submit = async (e) => {
    e.preventDefault();
    if (!form.check()) return;
    setBusy(true); setProblem('');
    try { const a = await login('login', form.values); toast(`Signed in as ${a.name}`); onDone?.(a); } catch (err) { setProblem(err.message); setBusy(false); }
  };
  return <form className="form" onSubmit={submit} noValidate><Field label="Email" name="email" type="email" form={form} autoComplete="username" /><Field label="Password" name="password" type="password" form={form} autoComplete="current-password" />{problem && <Note kind="bad">{problem}</Note>}<button className="btn" disabled={busy}>{busy ? 'Signing in' : 'Sign in'}</button></form>;
}
export const longEnough = (v) => (String(v).length < 10 ? 'Use at least 10 characters' : '');
const again = (v, all) => (v === all.password ? '' : 'The two passwords are different');
// Forgot password: the email, the recovery code made earlier, and a new password. It signs in straight away.
export function ForgotForm({ onDone }) {
  const { login, toast } = useStore(), [busy, setBusy] = useState(false), [problem, setProblem] = useState('');
  const form = useForm({ email: '', code: '', password: '', repeat: '' }, { email: isEmail, code: need('your recovery code'), password: longEnough, repeat: again });
  const submit = async (e) => {
    e.preventDefault(); if (!form.check()) return; setBusy(true); setProblem(''); const { repeat, ...fields } = form.values;
    try { const a = await login('recover', fields); toast('New password saved. Make a new recovery code, the old one is used up.'); onDone?.(a); } catch (err) { setProblem(err.message); setBusy(false); }
  };
  return <form className="form" onSubmit={submit} noValidate><Field label="Email" name="email" type="email" form={form} autoComplete="username" /><Field label="Recovery code" name="code" form={form} autoComplete="off" autoCapitalize="characters" spellCheck="false" hint="The code you saved when you made it in your settings." />
    <Field label="New password" name="password" type="password" form={form} autoComplete="new-password" hint="At least 10 characters. Do not share it." /><Field label="New password again" name="repeat" type="password" form={form} autoComplete="new-password" />
    {problem && <Note kind="bad">{problem}</Note>}<button className="btn" disabled={busy}>{busy ? 'Saving' : 'Save new password'}</button><p className="small soft">No recovery code? Shop owners get a new password from Sparefixer: <a className="link" href={`tel:${PHONE}`}>{PHONE_TEXT}</a></p></form>;
}
// Makes the code for “Forgot password?”. It is shown once, a new one replaces the old.
function RecoveryCode() {
  const { account, recovery, toast, refresh } = useStore(), [code, setCode] = useState(''), [busy, setBusy] = useState(false), form = useForm({ now: '' }, { now: need('your current password') }), box = useRef(null);
  useEffect(() => { if (location.hash === '#recovery') requestAnimationFrame(() => box.current?.scrollIntoView()); }, []); // from the reminder on the overview
  const make = async (e) => { e.preventDefault(); if (!form.check()) return; setBusy(true); try { setCode((await api('POST', 'recovery', { password: form.values.now })).code); form.setValues({ now: '' }); refresh(true); } catch (err) { form.setErrors({ now: err.message }); } setBusy(false); };
  return <section ref={box} className="sheet form" style={{ scrollMarginTop: 150 }}><div><h2>Recovery code</h2><p className="soft measure">If you forget your password, this code lets you set a new one under “Forgot password?”. It works once. Whoever has it can open your account, so keep it like a key and not on this device only.</p></div>
    {code ? <><Note kind="ok"><b>Save this code now. It is not shown again.</b><br /><span className="code" style={{ fontSize: 20, overflowWrap: 'anywhere' }}>{code}</span></Note><div className="row"><button className="btn" onClick={() => navigator.clipboard.writeText(code).then(() => toast('Code copied'), () => toast('Copying did not work. Write the code down.'))}>Copy code</button><button className="btn line" onClick={() => download('sparefixer-recovery-code.txt', `Sparefixer recovery code\n\n${code}\n\nAccount: ${account.email}\nUse it at https://sparefixer.com/${account.role === 'admin' ? 'admin' : ''} under "Forgot password?". It works once. Do not share it.\n`)}>Download as a file</button></div></>
      : <form className="form" onSubmit={make} noValidate><p>{recovery ? <span className="tag ok">You have a recovery code</span> : <span className="tag warn">No recovery code yet</span>}</p><Field label="Current password" name="now" type="password" form={form} autoComplete="current-password" /><button className="btn" style={{ justifySelf: 'start' }} disabled={busy}>{recovery ? 'Make a new code' : 'Make a recovery code'}</button></form>}</section>;
}
// Creates the one admin account, with the setup code that came with the website.
export function SetupForm({ onDone }) {
  const { login, toast } = useStore(), [busy, setBusy] = useState(false), [problem, setProblem] = useState('');
  const form = useForm({ code: '', name: '', email: '', phone: '', password: '', repeat: '' }, { code: need('the setup code'), name: need('your name'), email: isEmail, phone: isPhone, password: longEnough, repeat: again });
  const submit = async (e) => {
    e.preventDefault();
    if (!form.check()) return;
    setBusy(true); setProblem('');
    const { repeat, ...fields } = form.values;
    try { const a = await login('setup', fields); toast('Your admin account is ready'); onDone?.(a); } catch (err) { setProblem(err.message); setBusy(false); }
  };
  return <form className="form" onSubmit={submit} noValidate><Field label="Setup code" name="code" form={form} autoComplete="off" autoCapitalize="characters" spellCheck="false" hint="It works once." /><div className="cols"><Field label="Your name" name="name" form={form} autoComplete="name" /><Field label="Email" name="email" type="email" form={form} autoComplete="username" /></div><Field label="Your mobile number" name="phone" type="tel" form={form} autoComplete="tel" hint="If you forget the password, a code sent to this phone opens the admin area. Check it twice." /><div className="cols"><Field label="Choose a password" name="password" type="password" form={form} autoComplete="new-password" hint="At least 10 characters. Do not share it." /><Field label="Type it again" name="repeat" type="password" form={form} autoComplete="new-password" /></div>{problem && <Note kind="bad">{problem}</Note>}<button className="btn" disabled={busy}>{busy ? 'Creating your account' : 'Create my admin account'}</button></form>;
}
export function ChangePassword() {
  const { toast, byCode, refresh } = useStore(), [busy, setBusy] = useState(false), start = { old: '', password: '', repeat: '' };
  const form = useForm(start, { old: (v) => (byCode || v ? '' : 'Enter your current password'), password: longEnough, repeat: again });
  const submit = async (e) => {
    e.preventDefault();
    if (!form.check()) return;
    setBusy(true);
    try { await api('POST', 'password', { old: form.values.old, password: form.values.password }); form.setValues(start); toast('Password changed. Other devices are signed out.'); refresh(true); } catch (err) { form.setErrors({ [byCode ? 'password' : 'old']: err.message }); }
    setBusy(false);
  };
  return <><form className="sheet form" onSubmit={submit} noValidate><h2>{byCode ? 'Set a new password' : 'Change password'}</h2>{byCode && <p className="soft">You signed in with a code, so the old password is not needed for the next 15 minutes.</p>}<div className="cols">{!byCode && <Field label="Current password" name="old" type="password" form={form} autoComplete="current-password" />}<Field label="New password" name="password" type="password" form={form} autoComplete="new-password" /><Field label="New password again" name="repeat" type="password" form={form} autoComplete="new-password" /></div><button className="btn" style={{ justifySelf: 'start' }} disabled={busy}>{byCode ? 'Save new password' : 'Change password'}</button></form><RecoveryCode /></>;
}
export function LoginForm({ onDone, role = 'customer', roles = ['customer'] }) {
  const { accounts, signIn, register, toast } = useStore();
  const [making, setMaking] = useState(!accounts.length || roles.length > 1);
  const form = useForm({ name: '', email: '', role }, { name: need('your name'), email: isEmail });
  const submit = (e) => {
    e.preventDefault();
    if (!form.check()) return;
    try { const a = register(form.values); toast(`Signed in as ${a.name}`); onDone?.(a); } catch (err) { form.setErrors({ email: err.message }); }
  };
  if (!making) return (
    <div className="stack">
      <p className="soft">Choose a demo account on this device.</p>
      <div className="stack-s">{accounts.map((a) => <button key={a.id} className="pick" onClick={() => { signIn(a); toast(`Signed in as ${a.name}`); onDone?.(a); }}><span><b>{a.name}</b><br /><span className="small soft">{ROLES[a.role]}, {a.email}</span></span></button>)}</div>
      <button className="btn line" onClick={() => setMaking(true)}>Create another demo account</button>
    </div>
  );
  return (
    <form className="form" onSubmit={submit} noValidate>
      {roles.length > 1 && <Field label="I am a" name="role" as="select" form={form}>{roles.map((r) => <option key={r} value={r}>{ROLES[r]}</option>)}</Field>}
      <Field label="Name" name="name" form={form} autoComplete="name" />
      <Field label="Email" name="email" type="email" form={form} autoComplete="email" hint="Used only to tell demo accounts apart. Nothing is sent to it." />
      <DemoNote />
      <button className="btn">Create demo account</button>
      {accounts.length > 0 && <button type="button" className="btn quiet" onClick={() => setMaking(false)}>Use an account already on this device</button>}
    </form>
  );
}
export const WHO = { customer: [ShoppingBag, 'Customer', 'Buy parts and follow your orders'], seller: [Store, 'Seller', 'Shops, garages and service centres'], admin: [ShieldUser, 'Admin', 'Look after the whole site'] };
const ten = (v) => String(v || '').replace(/\D/g, '').slice(-10);
const spaced = (n, at) => `${n.slice(0, at)} ${n.slice(at)}`;
// The floating sign-in window: who are you, then a code by SMS or a password.
export default function LoginDialog(props) { return LIVE ? <Suspense fallback={null}><SignIn {...props} /></Suspense> : <Window {...props} />; }
function Window({ onClose, onDone, reason, start, forgot }) {
  const { ready, online, sms, setup, accounts, signIn, register, refresh, toast } = useStore();
  const [who, setWho] = useState(start || (reason ? 'customer' : '')), [sent, setSent] = useState(null), [way, setWay] = useState(forgot ? (sms ? 'code' : 'forgot') : ''), [over, setOver] = useState('');
  // Sellers start with a code by SMS, the admin with the password. Both can switch.
  const byCode = sms && (way || (who === 'seller' ? 'code' : 'password')) === 'code';
  const swap = sms ? <><button className="btn quiet" onClick={() => setWay(byCode ? 'password' : 'code')}>{byCode ? 'Use email and password instead' : 'Forgot password? Get a code by SMS'}</button>{byCode && <button className="btn quiet" onClick={() => setWay('forgot')}>Use my recovery code</button>}</>
    : <button className="btn quiet" onClick={() => setWay(way === 'forgot' ? '' : 'forgot')}>{way === 'forgot' ? 'Back to sign-in' : 'Forgot password?'}</button>;
  const byPassword = way === 'forgot' ? <ForgotForm onDone={onDone} /> : <PasswordForm onDone={onDone} />;
  // The server makes and checks the code. Until SMS is switched on it also sends it back, to be shown here.
  const send = async (phone) => { const r = online ? await api('POST', 'code', { phone, role: who }) : demoCode(phone); setOver(''); setSent({ ...r, phone, role: who, at: Date.now() }); };
  const check = async (code) => {
    if (online) return (await api('POST', 'verify', { phone: sent.phone, role: who, code })).me;
    demoCheck(sent.phone, code);
    return accounts.find((a) => a.role === 'customer' && ten(a.phone) === sent.phone) || { name: 'Customer ' + sent.phone.slice(-4), phone: sent.phone, role: 'customer' };
  };
  const enter = async (a, shown) => {
    if (online) await Promise.all([refresh(true), shown]);
    else { await shown; if (a.id) signIn(a); else a = register(a); }
    toast(`Signed in as ${a.name}`); onDone?.(a);
  };
  const back = () => (sent ? setSent(null) : setWho('')), mine = online ? [] : accounts.filter((a) => a.role === 'customer' && !a.phone); // the others sign in with their number
  const body = !ready ? <Loading rows={2} />
    : !who ? <div className="who">{Object.entries(WHO).map(([k, [I, name, what]]) => <button key={k} onClick={() => setWho(k)}><I size={22} aria-hidden="true" /><span><b>{name}</b><span className="small soft">{what}</span></span><ChevronRight size={18} aria-hidden="true" /></button>)}</div>
    : sent ? <><p className="soft" style={{ textAlign: 'center' }}>{sms ? 'Sent by SMS to' : 'For'} <b className="num">+91 {spaced(sent.phone, 5)}</b>. <button className="link" onClick={back}>Change mobile number</button></p>
        {sent.shown && <Note>SMS is not switched on yet, so your code is shown here: <b className="num">{spaced(sent.shown, 3)}</b></Note>}
        <Otp key={sent.at} check={check} onRight={enter} lasts={sent.lasts} again={sent.wait} left={sent.left} onResend={() => send(sent.phone).catch((e) => toast(e.message))} onLocked={(m) => { setSent(null); setOver(m); }} /></>
    : who === 'customer' ? <>{reason && <p className="soft">{reason}</p>}<PhoneForm send={send} over={over} demo={!sms} />
        {mine.length > 0 && <div className="stack-s"><p className="small soft">Or use an account already in this browser</p>{mine.map((a) => <button key={a.id} className="pick" onClick={() => { signIn(a); toast(`Signed in as ${a.name}`); onDone?.(a); }}><span><b>{a.name}</b><br /><span className="small soft">{a.email || a.phone}</span></span></button>)}</div>}</>
    : who === 'seller' ? (!online ? <LoginForm role="seller" roles={['seller', 'mechanic', 'provider', 'centre']} onDone={onDone} />
      : <>{byCode ? <PhoneForm send={send} over={over} /> : byPassword}{swap}
        <p className="small soft">No shop account yet? <Link className="link" to="/sell" onClick={onClose}>See how to join</Link></p></>)
    : online ? <>{byCode ? <PhoneForm send={send} over={over} hint="Use the mobile number registered for the admin." /> : byPassword}{swap}{setup && <p className="small soft">First time here? <Link className="link" to="/admin" onClick={onClose}>Create the admin account</Link></p>}</>
      : <Link className="btn" to="/admin" onClick={onClose}>Open the admin demo</Link>;
  return (
    <Dialog className="glass" top={<LogoStamp />} title={sent ? 'Enter the code' : who ? `${WHO[who][1]} sign-in` : 'Who is signing in?'} onClose={onClose}>
      <div className="stack step" key={who + sent?.at + byCode}>{!sent && <Language />}{body}{who && !sent && <button className="btn quiet" onClick={back}><ArrowLeft size={16} aria-hidden="true" />Someone else</button>}</div>
    </Dialog>
  );
}
function PhoneForm({ send, demo, over, hint = 'We send a 6-digit code to this number by SMS.' }) {
  const form = useForm({ phone: '' }, { phone: isPhone }), [busy, setBusy] = useState(false);
  const submit = async (e) => {
    e.preventDefault();
    if (!form.check()) return;
    setBusy(true);
    try { await send(ten(form.values.phone)); } catch (err) { form.setErrors({ phone: err.message }); setBusy(false); }
  };
  return <form className="form" onSubmit={submit} noValidate>{over && <Note kind="bad">{over}</Note>}<Field label="Mobile number" name="phone" type="tel" form={form} autoComplete="tel" placeholder="98765 43210" autoFocus hint={demo ? 'SMS is not switched on yet, so the code is shown on the next screen.' : hint} /><button className="btn" disabled={busy}>{busy ? 'Sending the code' : 'Get my code'}</button></form>;
}
