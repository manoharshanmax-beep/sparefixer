import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { LoaderCircle, LocateFixed } from 'lucide-react';
import { useStore } from '../context/Store.jsx';
import { AREA, delivers } from '../data/delivery.js';
import { STATES } from '../data/categories.js';
import { findPin, gps, reverse } from '../services/location.js';
import { Field, isPhone, isPin, need, Note, useForm } from './ui.jsx';
const MapView = lazy(() => import('./MapView.jsx'));

export const addressText = (a) => [a.line, a.landmark, a.city, a.state, a.pin].filter(Boolean).join(', ');
const BLANK = { name: '', phone: '', altPhone: '', pin: '', house: '', street: '', area: '', landmark: '', city: '', district: '', state: 'Tamil Nadu', country: 'India', kind: 'home', isDefault: false, point: null };
const MADURAI = { lat: 9.9252, lng: 78.1198 }, TAMIL_NADU = /^6[0-4]/, together = (...x) => x.filter(Boolean).join(', ');

// Six questions. The name and number come from the account, the state from the PIN code, and live location fills in most of the rest.
export default function AddressForm({ start = {}, action = 'Save address', onSave, onCancel }) {
  const { account } = useStore(), from = { ...BLANK, name: account?.name || '', phone: account?.phone || '', ...start };
  // Older addresses keep their area and landmark, now in the street line.
  const form = useForm({ ...from, street: together(start.street || start.line, start.area, start.landmark), area: '', landmark: '', altPhone: '' }, { name: need('the full name'), house: (v, a) => (start.line && !start.house && a.street ? '' : need('the house number')(v)), street: need('the street'), pin: isPin, city: need('the town'), district: need('the district'), phone: isPhone });
  const v = form.values, [map, setMap] = useState(!!start.point), [busy, setBusy] = useState(''), [note, setNote] = useState(null), filled = useRef({});
  // Fills what is empty or was filled in by us before, and never what someone typed.
  const fill = (found, always) => { form.setErrors({}); form.setValues((old) => { const next = { ...old }; for (const [k, x] of Object.entries(found)) if (x && (k !== 'state' || STATES.includes(x)) && (always?.includes(k) || !old[k] || old[k] === filled.current[k] || k === 'state')) { next[k] = x; filled.current[k] = x; } return next; }); };
  const asked = useRef(v.city ? v.pin : '');
  useEffect(() => {
    if (isPin(v.pin) || asked.current === v.pin) return;
    asked.current = v.pin; let on = true;
    if (TAMIL_NADU.test(v.pin)) fill({ state: 'Tamil Nadu' });
    findPin(v.pin).then((a) => on && a && fill(a)).catch(() => {}); // typing them works just as well
    return () => { on = false; };
  }, [v.pin]); // eslint-disable-line
  const spot = async (point) => { form.set('point', point); try { const { address, street, area, ...a } = await reverse(point); asked.current = a.pin || asked.current; fill({ ...a, street: together(street, area) }, ['city', 'district', 'pin']); setNote(['ok', 'Filled in from the map. Check it, and add your house number.']); } catch { setNote(['', 'The pin is saved. Type the address below.']); } };
  const here = async (e) => { const { house } = e.currentTarget.form.elements; setBusy('gps'); setNote(null); try { const p = await gps(); setMap(true); await spot({ lat: p.lat, lng: p.lng }); house.focus(); } catch (err) { setNote(['bad', err.message]); } setBusy(''); };
  const send = async (e) => { e.preventDefault(); if (!form.check()) return; setBusy('save'); setNote(null); try { const { id, line, ...a } = v; await onSave({ ...a, pin: v.pin.trim() }); } catch (err) { setNote(['bad', err.message]); setBusy(''); } };
  return (
    <form className="form" noValidate onSubmit={send}>
      <button type="button" className="pick" disabled={!!busy} onClick={here}>{busy === 'gps' ? <LoaderCircle size={22} className="wheel" aria-hidden="true" /> : <LocateFixed size={22} aria-hidden="true" style={{ color: 'var(--orange-text)' }} />}<span><b>{busy === 'gps' ? 'Finding you' : 'Use my live location'}</b><br /><span className="small soft">Fills in the street, town, district and PIN code</span></span></button>
      {map ? <div className="stack-s"><div style={{ height: 220, borderRadius: 10, overflow: 'hidden' }}><Suspense fallback={<div className="map" />}><MapView center={v.point || MADURAI} zoom={v.point ? 16 : 11} pickable pin={v.point} onPin={spot} /></Suspense></div><p className="small soft">{v.point ? 'Drag the pin to your door.' : 'Tap the map to place a pin at your door.'}{v.point && <> <button type="button" className="link" onClick={() => form.set('point', null)}>Remove the pin</button></>}</p></div>
        : <button type="button" className="link small" style={{ justifySelf: 'start' }} onClick={() => setMap(true)}>Choose on the map</button>}
      {note && <Note kind={note[0]}>{note[1]}</Note>}
      {!from.name && <Field label="Full name" name="name" form={form} autoComplete="name" />}
      <div className="cols pair" style={{ '--pair': '2fr 3fr' }}><Field label="House number" name="house" form={form} autoComplete="address-line1" /><Field label="Street" name="street" form={form} autoComplete="address-line2" /></div>
      <div className="cols pair"><Field label="PIN code" name="pin" form={form} inputMode="numeric" maxLength={6} autoComplete="postal-code" /><Field label="Town" name="city" form={form} autoComplete="address-level2" /></div>
      {!isPin(v.pin) && <p className="small soft" style={{ marginTop: -8 }}>{delivers(v.pin) ? `We deliver to ${v.pin}.` : `We do not deliver to ${v.pin} yet, only in the ${AREA} area.`}</p>}
      <div className="cols pair"><Field label="District" name="district" form={form} /><Field label="Phone number" name="phone" form={form} type="tel" autoComplete="tel" /></div>
      {!isPin(v.pin) && !TAMIL_NADU.test(v.pin) && <Field label="State" name="state" as="select" form={form} autoComplete="address-level1">{STATES.map((s) => <option key={s}>{s}</option>)}</Field>}
      <div className="row"><button className="btn" disabled={!!busy}>{busy === 'save' && <LoaderCircle size={16} className="wheel" aria-hidden="true" />}{action}</button>{onCancel && <button type="button" className="btn quiet" onClick={onCancel}>Cancel</button>}</div>
    </form>
  );
}
