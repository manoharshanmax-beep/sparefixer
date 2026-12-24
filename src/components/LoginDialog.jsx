import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useStore } from '../context/Store.jsx';
import { Dialog, Field, Note, isEmail, need, useForm } from './ui.jsx';

export const ROLES = { customer: 'Customer', seller: 'Spare parts seller', mechanic: 'Mechanic', provider: 'Service provider', centre: 'Authorised service centre', admin: 'Administrator' };
export const isSeller = (a) => ['seller', 'mechanic', 'provider', 'centre'].includes(a?.role);

export function DemoNote() {
  return <Note>This is a demo account kept only in this browser. We do not ask for a password, and Google, OTP and email sign-in will arrive with the real backend.</Note>;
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
export default function LoginDialog({ onClose, onDone, reason }) {
  return (
    <Dialog title="Sign in to continue" onClose={onClose}>
      <div className="stack">{reason && <p className="soft">{reason}</p>}<LoginForm onDone={onDone} />
        <p className="small soft">Selling parts or running a workshop? <Link className="link" to="/sell" onClick={onClose}>Create a seller account</Link></p></div>
    </Dialog>
  );
}
