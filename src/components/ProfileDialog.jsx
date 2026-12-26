import { useEffect, useState } from 'react';
import { useStore } from '../context/Store.jsx';
import { isAge, isName, missing } from '../services/account.js';
import { Dialog, Field, isPhone, useForm } from './ui.jsx';

export const AGE_HINT = 'Optional. It only helps Sparefixer know its customers. Shops never see it.';
const ten = (v) => String(v || '').replace(/\D/g, '').slice(-10);
// One number, one account: this browser's own accounts are checked here, the server checks its own.
export const phoneTaken = (accounts, me, v) => (v && accounts.some((a) => a.id !== me.id && a.role === me.role && ten(a.phone) === ten(v)) ? 'Another account already uses this number' : '');

const LATER = 'sparefixer:later';
// After the first sign-in, over whatever page someone was on. It asks only for what is missing, and never again once it is saved.
export default function ProfileDialog() {
  const { account, accounts, editAccount, toast } = useStore(), [ask] = useState(() => missing(account)), [busy, setBusy] = useState(false), [closed, setClosed] = useState(() => sessionStorage.getItem(LATER) === account.id);
  const form = useForm({ name: isName(account.name) ? '' : account.name, age: '', phone: account.phone || '' }, { ...(ask.includes('name') && { name: isName }), ...(ask.includes('age') && { age: isAge }), ...(ask.includes('phone') && { phone: (v) => isPhone(v) || phoneTaken(accounts, account, v) }) });
  useEffect(() => { document.querySelector(`dialog [name="${ask[0]}"]`)?.focus(); }, []); // eslint-disable-line
  if (closed || !ask.length) return null;
  const later = () => { sessionStorage.setItem(LATER, account.id); setClosed(true); };
  const save = async (e) => {
    e.preventDefault();
    if (!form.check()) return;
    const { name, age, phone } = form.values; setBusy(true);
    try { await editAccount(account.id, { name: name.trim() || account.name, phone: ask.includes('phone') ? ten(phone) : account.phone, ...(ask.includes('age') && { age: age === '' ? null : +age }), profiled: true }); toast('Profile saved. You can change it in My account.'); setClosed(true); } catch (err) { form.setErrors({ [ask[0]]: err.message }); setBusy(false); }
  };
  return <Dialog title="Complete your profile" onClose={later}><form className="form" noValidate onSubmit={save}><p className="soft">{ask.length === 1 ? 'One thing is missing.' : 'You are asked this once. It fills in your orders and addresses for you.'}</p>
    {ask.includes('name') && <Field label="Full name" name="name" form={form} autoComplete="name" />}
    {ask.includes('phone') && <Field label="Mobile number (+91)" name="phone" type="tel" form={form} autoComplete="tel" placeholder="98765 43210" />}
    {ask.includes('age') && <Field label="Age (optional)" name="age" form={form} inputMode="numeric" maxLength={3} hint={AGE_HINT} />}
    <div className="row"><button className="btn" disabled={busy}>{busy ? 'Saving' : ask.includes('age') && !form.values.age ? (ask.length === 1 ? 'Skip' : 'Save without age') : 'Save'}</button><button type="button" className="btn quiet" onClick={later}>Not now</button></div></form></Dialog>;
}
