import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { LocateFixed, MapPin } from 'lucide-react';
import { AREA, delivers } from '../data/delivery.js';
import { STATES } from '../data/categories.js';
import { findPin, gps, reverse } from '../services/location.js';
import { Field, isPhone, isPin, need, Note, useForm } from './ui.jsx';
const MapView = lazy(() => import('./MapView.jsx'));

export const KINDS = { home: 'Home', work: 'Work', other: 'Other' };
export const addressText = (a) => [a.line, a.landmark, a.city, a.state, a.pin].filter(Boolean).join(', ');
const BLANK = { name: '', phone: '', altPhone: '', pin: '', house: '', street: '', area: '', landmark: '', city: '', district: '', state: 'Tamil Nadu', country: 'India', kind: 'home', isDefault: false, point: null };
const MADURAI = { lat: 9.9252, lng: 78.1198 };

export default function AddressForm({ start = {}, onSave, onCancel }) {
  // Addresses saved before 25 December 2026 have one line for house, street and area.
  const form = useForm({ ...BLANK, ...start, ...(!start.street && start.line && { street: start.line }) }, { name: need('the full name'), phone: isPhone, altPhone: (v) => (v ? isPhone(v) : ''), pin: isPin, house: (v, a) => (start.line && !start.house && a.street ? '' : need('the house or flat number')(v)), street: need('the street'), city: need('the town or city') });
  const v = form.values, [map, setMap] = useState(!!start.point), [busy, setBusy] = useState(''), [note, setNote] = useState(null), filled = useRef({});
  // Fills what is empty or was filled in by us before, and never what someone typed.
  const fill = (found, always) => { form.setErrors({}); form.setValues((old) => { const next = { ...old }; for (const [k, x] of Object.entries(found)) if (x && (k !== 'state' || STATES.includes(x)) && (always?.includes(k) || !old[k] || old[k] === filled.current[k] || k === 'state')) { next[k] = x; filled.current[k] = x; } return next; }); };
  const asked = useRef(v.pin);
  useEffect(() => {
    if (isPin(v.pin) || asked.current === v.pin) return;
    asked.current = v.pin; let on = true;
    findPin(v.pin).then((a) => { if (on && a) { fill(a); setNote(['', `Town and state are filled in from ${v.pin}. Correct them if they are wrong.`]); } }).catch(() => {}); // typing them works just as well
    return () => { on = false; };
  }, [v.pin]); // eslint-disable-line
  const spot = async (point) => { form.set('point', point); try { const { address, ...a } = await reverse(point); asked.current = a.pin || asked.current; fill(a, ['city', 'district', 'pin']); setNote(['', 'We filled in what the map knows about this spot. Check it, and add your house number.']); } catch { setNote(['', 'The pin is saved. Type the address below.']); } };
  const here = async () => { setBusy('gps'); setNote(null); try { const p = await gps(); setMap(true); await spot({ lat: p.lat, lng: p.lng }); } catch (e) { setNote(['bad', e.message]); } setBusy(''); };
  const send = async (e) => { e.preventDefault(); if (!form.check()) return; setBusy('save'); setNote(null); try { const { id, line, ...a } = v; await onSave({ ...a, pin: v.pin.trim() }); } catch (err) { setNote(['bad', err.message]); setBusy(''); } };
  return (
    <form className="form" noValidate onSubmit={send}>
      <div className="row"><button type="button" className="btn line sm" disabled={!!busy} onClick={here}><LocateFixed size={16} aria-hidden="true" />{busy === 'gps' ? 'Finding you' : 'Use my current location'}</button>{!map && <button type="button" className="btn line sm" onClick={() => setMap(true)}><MapPin size={16} aria-hidden="true" />Choose on the map</button>}</div>
      {map && <div className="stack-s"><div style={{ height: 280, borderRadius: 10, overflow: 'hidden' }}><Suspense fallback={<div className="map" />}><MapView center={v.point || MADURAI} zoom={v.point ? 16 : 11} pickable pin={v.point} onPin={spot} /></Suspense></div><p className="small soft">{v.point ? 'Drag the pin to your door.' : 'Tap the map to place a pin at your door.'}{v.point && <> <button type="button" className="link" onClick={() => form.set('point', null)}>Remove the pin</button></>}</p></div>}
      {note && <Note kind={note[0]}>{note[1]}</Note>}
      <Field label="Full name" name="name" form={form} autoComplete="name" />
      <div className="cols"><Field label="Mobile number" name="phone" form={form} type="tel" autoComplete="tel" /><Field label="Second mobile number (optional)" name="altPhone" form={form} type="tel" /></div>
      <div className="cols"><Field label="PIN code" name="pin" form={form} inputMode="numeric" maxLength={6} autoComplete="postal-code" hint={isPin(v.pin) ? '' : delivers(v.pin) ? 'We deliver here.' : `We do not deliver here yet, only in the ${AREA} area.`} /><Field label="House or flat number" name="house" form={form} autoComplete="address-line1" /></div>
      <div className="cols"><Field label="Street" name="street" form={form} autoComplete="address-line2" /><Field label="Area (optional)" name="area" form={form} /></div>
      <div className="cols"><Field label="Landmark (optional)" name="landmark" form={form} /><Field label="Town or city" name="city" form={form} autoComplete="address-level2" /></div>
      <div className="cols"><Field label="District (optional)" name="district" form={form} /><Field label="State" name="state" as="select" form={form} autoComplete="address-level1">{STATES.map((s) => <option key={s}>{s}</option>)}</Field><Field label="Country" name="country" form={form} readOnly hint="We deliver in India only." /></div>
      <fieldset className="stack-s"><legend className="legend" style={{ marginBottom: 8 }}>Kind of address</legend><div className="chips">{Object.entries(KINDS).map(([k, name]) => <label key={k} className="chip"><input type="radio" name="kind" checked={v.kind === k} onChange={() => form.set('kind', k)} />{name}</label>)}</div></fieldset>
      <label className="check"><input type="checkbox" checked={!!v.isDefault} onChange={(e) => form.set('isDefault', e.target.checked)} />Use this address by default</label>
      <div className="row"><button className="btn" disabled={!!busy}>{busy === 'save' ? 'Saving' : 'Save address'}</button>{onCancel && <button type="button" className="btn quiet" onClick={onCancel}>Cancel</button>}</div>
    </form>
  );
}
