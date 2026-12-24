import { STATES } from '../data/categories.js';
import { newId } from '../services/storage.js';
import { Field, isPhone, isPin, need, useForm } from './ui.jsx';
export const addressText = (a) => [a.line, a.landmark, a.city, a.state, a.pin].filter(Boolean).join(', ');
export default function AddressForm({ start = {}, onSave, onCancel }) {
  const form = useForm({ name: '', phone: '', line: '', landmark: '', city: '', state: 'Tamil Nadu', pin: '', ...start }, { name: need('a name'), phone: isPhone, line: need('the house number and street'), city: need('the town or city'), pin: isPin });
  return (
    <form className="form" noValidate onSubmit={(e) => { e.preventDefault(); if (form.check()) onSave({ id: newId('addr'), ...form.values }); }}>
      <div className="cols"><Field label="Name" name="name" form={form} autoComplete="name" /><Field label="Mobile number" name="phone" form={form} type="tel" autoComplete="tel" /></div>
      <Field label="House number and street" name="line" form={form} autoComplete="street-address" />
      <div className="cols"><Field label="Landmark (optional)" name="landmark" form={form} /><Field label="Town or city" name="city" form={form} autoComplete="address-level2" /></div>
      <div className="cols"><Field label="State" name="state" as="select" form={form}>{STATES.map((s) => <option key={s}>{s}</option>)}</Field><Field label="PIN code" name="pin" form={form} inputMode="numeric" maxLength={6} autoComplete="postal-code" /></div>
      <div className="row"><button className="btn">Save address</button>{onCancel && <button type="button" className="btn quiet" onClick={onCancel}>Cancel</button>}</div>
    </form>
  );
}
