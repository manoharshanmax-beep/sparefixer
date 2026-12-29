import { useEffect, useRef, useState } from 'react';
import { ChevronDown, LoaderCircle, LocateFixed, Navigation } from 'lucide-react';
import { useStore } from '../context/Store.jsx';
import { AREA, cannotReach, delivers, HANDOVER, KINDS, reaches } from '../data/delivery.js';
import { STATES } from '../data/categories.js';
import { isName } from '../services/account.js';
import { directionsUrl, findPin } from '../services/location.js';
import SpotPicker, { CHECK_PIN, unsure } from './SpotPicker.jsx';
import { Field, isPhone, isPin, need, Note, useForm } from './ui.jsx';

export const addressText = (a) => [a.line, a.landmark && (a.kind === 'roadside' ? `near ${a.landmark}` : a.landmark), a.city, a.state, a.pin].filter((x, i, all) => x && all.indexOf(x) === i).join(', ');
// An address for the people who read it on an order. `go` adds the button that opens the way there, for the shop and the delivery partner.
export function AddressLines({ a, go }) {
  const d = a.details || {};
  return <div className="stack-s"><p className="soft"><b>{a.name}</b>{a.kind === 'roadside' ? <> <span className="tag warn">{d.handover === 'here' ? 'Live location' : 'Roadside'}</span></> : KINDS[a.kind] && <> <span className="tag">{KINDS[a.kind]}</span></>}<br />{addressText(a)}<br />{a.phone}{a.altPhone && `, ${a.altPhone}`}</p>
    {a.kind === 'roadside' && <p className="small soft">{HANDOVER[d.handover]}{(d.colour || d.plate) && <><br />Vehicle: {[d.colour, d.plate].filter(Boolean).join(', ')}</>}</p>}
    {a.point && (go || a.kind === 'roadside') && <p className="small soft">Pin at <span className="num">{a.point.lat.toFixed(5)}, {a.point.lng.toFixed(5)}</span>{a.source === 'gps' ? `, by GPS, exact to about ${Math.max(10, a.accuracy)} m` : a.source ? ', set by hand' : ''}</p>}
    {a.instructions && <p className="small soft">Instructions: {a.instructions}</p>}
    {go && a.point && <a className="btn line sm" style={{ justifySelf: 'start' }} href={directionsUrl(a.point)} target="_blank" rel="noopener noreferrer"><Navigation size={16} aria-hidden="true" />Navigate</a>}</div>;
}

const BLANK = { name: '', phone: '', altPhone: '', pin: '', house: '', street: '', area: '', landmark: '', city: '', district: '', state: 'Tamil Nadu', country: 'India', kind: 'home', instructions: '', isDefault: false, point: null, source: '', accuracy: null };
const TAMIL_NADU = /^6[0-4]/, AUTO = ['street', 'area', 'city', 'district', 'state', 'pin'], maybePhone = (v) => (v ? isPhone(v) : '');
// The name comes from the profile, or from the last address of someone who has not filled in the profile yet.
const known = (account, data) => ({ name: isName(account?.name) ? data.addresses[0]?.name || '' : account.name, phone: account?.phone || '' });

// Ticks at the end of both forms. `once` is there at the checkout, where an address can also be for one order only.
const Keep = ({ form, once, keep, setKeep }) => <>{once && <label className="check"><input type="checkbox" checked={keep} onChange={(e) => setKeep(e.target.checked)} />Save this address for next time</label>}
  {(!once || keep) && <label className="check"><input type="checkbox" checked={!!form.values.isDefault} onChange={(e) => form.set('isDefault', e.target.checked)} />Use it as my default address</label>}</>;
// An address with a house number. The questions that are not needed for a delivery are under “More details”.
export default function AddressForm({ start = {}, kind, action = 'Save address', onSave, onCancel, once }) {
  const { account, data } = useStore(), from = { ...BLANK, ...known(account, data), ...(kind && { kind }), ...start, sure: true, street: start.street || start.line || '' };
  const form = useForm(from, { name: need('the full name'), phone: isPhone, house: (v, a) => (start.line && !start.house && a.street ? '' : need('the house, flat or building')(v)), street: need('the street'), pin: isPin, city: need('the town'), district: need('the district'), altPhone: maybePhone });
  const v = form.values, latest = useRef(v), [map, setMap] = useState(false), [more, setMore] = useState(!!(start.altPhone || start.area || start.landmark || start.instructions)), [keep, setKeep] = useState(true), [busy, setBusy] = useState(false), [note, setNote] = useState(null);
  latest.current = v;
  // What the map or the PIN code filled in. It follows the pin, while what someone typed stays until they ask for the map's version.
  const auto = useRef({ state: 'Tamil Nadu' }), asked = useRef(v.city ? v.pin : '');
  const fill = (got, { force, only = AUTO } = {}) => {
    const next = { ...latest.current }, kept = [];
    for (const k of only) {
      const x = got[k] || '', typed = next[k] && next[k] !== auto.current[k];
      if (k === 'state' && !STATES.includes(x)) continue;
      if (typed && !force) { if (x && x !== next[k]) kept.push(k); continue; }
      next[k] = auto.current[k] = x;
    }
    if (next.pin) asked.current = next.pin;
    form.setErrors({}); form.setValues(latest.current = next);
    return kept;
  };
  useEffect(() => {
    if (isPin(v.pin) || asked.current === v.pin) return;
    asked.current = v.pin; let on = true;
    if (TAMIL_NADU.test(v.pin)) fill({ state: 'Tamil Nadu' }, { only: ['state'] });
    findPin(v.pin).then((a) => on && a && fill(a, { only: ['city', 'district', 'state'] })).catch(() => {}); // typing them works just as well
    return () => { on = false; };
  }, [v.pin]); // eslint-disable-line
  const read = (got) => {
    if (!got?.text) return setNote(['', 'The pin is saved, but the map gives no address for it. Type the address below.']);
    const kept = fill(got);
    setNote(kept.length ? ['', <>You typed some of this yourself, so it was kept. <button type="button" className="link" onClick={() => { fill(got, { force: true }); setNote(null); }}>Use the map’s address</button></>] : ['ok', 'Filled in from the map. Check it, and add your house number.']);
  };
  const send = async (e) => { e.preventDefault(); if (v.altPhone && isPhone(v.altPhone)) setMore(true); if (!form.check()) return; if (v.point && unsure(v)) return setNote(['warn', CHECK_PIN]); setBusy(true); setNote(null); try { const { id, line, details, sure, once: _, ...a } = v; await onSave({ ...a, name: v.name.trim(), pin: v.pin.trim(), once: !!once && !keep }); } catch (err) { setNote(['bad', err.message]); setBusy(false); } };
  return (
    <form className="form" noValidate onSubmit={send}>
      <div className="cols pair"><Field label="Recipient’s full name" name="name" form={form} autoComplete="name" /><Field label="Mobile number" name="phone" form={form} type="tel" autoComplete="tel" /></div>
      {map ? <SpotPicker auto value={v} onSpot={(s) => { if (s.point !== v.point) fill({}); form.setValues((old) => ({ ...old, ...s })); }} onPlace={read}><button type="button" className="link small" style={{ justifySelf: 'start' }} onClick={() => { form.set('point', null); setMap(false); setNote(null); }}>Remove the pin</button></SpotPicker>
        : v.point ? <button type="button" className="link small" style={{ justifySelf: 'start' }} onClick={() => setMap(true)}>Change the pin on the map</button>
          : <button type="button" className="pick" onClick={() => setMap(true)}><LocateFixed size={22} aria-hidden="true" style={{ color: 'var(--orange-text)' }} /><span><b>Fill in from my live location</b><br /><span className="small soft">You can also search, or move the pin on the map.</span></span></button>}
      {note && <Note kind={note[0]}>{note[1]}</Note>}
      <div className="cols pair" style={{ '--pair': '2fr 3fr' }}><Field label="House, flat or building" name="house" form={form} autoComplete="address-line1" /><Field label="Street" name="street" form={form} autoComplete="address-line2" /></div>
      <div className="cols pair"><Field label="PIN code" name="pin" form={form} inputMode="numeric" maxLength={6} autoComplete="postal-code" /><Field label="City or town" name="city" form={form} autoComplete="address-level2" /></div>
      {!isPin(v.pin) && <p className="small soft" style={{ marginTop: -8 }}>{delivers(v.pin) ? `We deliver to ${v.pin}.` : `We do not deliver to ${v.pin} yet, only in the ${AREA} area.`}</p>}
      <div className="cols pair"><Field label="District" name="district" form={form} /><Field label="State" name="state" as="select" form={form} autoComplete="address-level1">{STATES.map((s) => <option key={s}>{s}</option>)}</Field></div>
      <button type="button" className="link small row-s" style={{ justifySelf: 'start' }} aria-expanded={more} onClick={() => setMore(!more)}>More details (optional)<ChevronDown size={15} aria-hidden="true" style={{ transform: more ? 'rotate(180deg)' : 'none' }} /></button>
      {more && <><div className="cols pair"><Field label="Area or locality" name="area" form={form} /><Field label="Nearby landmark" name="landmark" form={form} /></div>
        <Field label="Alternate mobile number" name="altPhone" form={form} type="tel" />
        <Field label="Delivery instructions" name="instructions" form={form} maxLength={300} placeholder="Ring the bell twice" />
        {start.id && <div className="chips" role="radiogroup" aria-label="Address type">{Object.entries(KINDS).map(([k, name]) => <label key={k} className="chip"><input type="radio" name="kind" checked={v.kind === k} onChange={() => form.set('kind', k)} />{name}</label>)}</div>}</>}
      <Keep form={form} once={once} keep={keep} setKeep={setKeep} />
      <div className="row"><button className="btn" disabled={busy}>{busy && <LoaderCircle size={16} className="wheel" aria-hidden="true" />}{action}</button>{onCancel && <button type="button" className="btn quiet" onClick={onCancel}>Cancel</button>}</div>
    </form>
  );
}

// Where someone is right now, or with `road` a vehicle that broke down: no house number, no street number and no PIN code are asked for.
// The confirmed pin is where the parts go.
export function RoadsideForm({ start = {}, road = true, action = 'Confirm delivery location', onSave, onCancel, once }) {
  const { account, vehicle, data } = useStore(), d = start.details || {};
  const form = useForm({ ...known(account, data), street: '', landmark: '', instructions: '', colour: '', plate: '', handover: road ? 'call' : 'here', point: null, accuracy: null, source: '', isDefault: false, sure: true, ...start, ...d }, { name: need('the full name'), phone: isPhone, plate: (v) => (!v || /^[A-Z0-9]{5,11}$/i.test(v.replace(/[\s-]/g, '')) ? '' : 'Enter it as on the number plate, like TN 69 AB 1234') });
  const v = form.values, [at, setAt] = useState(start.point ? start : {}), [keep, setKeep] = useState(!!start.id && !start.once), auto = useRef({}), latest = useRef(v), [busy, setBusy] = useState(false), [problem, setProblem] = useState('');
  latest.current = v;
  const read = (got) => { // the road follows the pin, unless it was typed
    setAt(got || {}); const next = { ...latest.current }, road = [got?.street, got?.area].filter(Boolean).join(', ');
    if (!next.street || next.street === auto.current.street) next.street = auto.current.street = road;
    if (!next.landmark || next.landmark === auto.current.landmark) next.landmark = auto.current.landmark = got?.landmark || '';
    form.setValues(latest.current = next);
  };
  const a = v.point && { kind: 'roadside', pin: at.pin || '', point: v.point };
  const send = async (e) => {
    e.preventDefault();
    if (!v.point) return setProblem('Place the pin first: use GPS, search, or tap the map.');
    if (unsure(v)) return setProblem(CHECK_PIN);
    if (!form.check()) return;
    setBusy(true); setProblem('');
    try { await onSave({ kind: 'roadside', name: v.name.trim(), phone: v.phone, altPhone: '', house: '', street: v.street.trim(), line: v.street.trim() || 'Pinned location', area: '', landmark: v.landmark.trim(), city: at.city || '', district: at.district || '', state: at.state || '', pin: at.pin || '', country: 'India', point: v.point, accuracy: v.accuracy, source: v.source, instructions: v.instructions.trim(), isDefault: !!v.isDefault, once: !!once && !keep, details: { colour: v.colour.trim(), plate: v.plate.replace(/[\s-]/g, '').toUpperCase(), handover: v.handover } }); } catch (err) { setProblem(err.message); setBusy(false); }
  };
  return (
    <form className="form" noValidate onSubmit={send}>
      <SpotPicker auto={!v.point} value={v} onSpot={(s) => { if (s.point === v.point) return form.setValues((old) => ({ ...old, ...s })); setAt({}); form.setValues((old) => ({ ...old, ...s, ...Object.fromEntries(['street', 'landmark'].filter((k) => old[k] === auto.current[k]).map((k) => [k, ''])) })); }} onPlace={read} />
      {a && (reaches(a) ? <Note kind="ok">We reach this spot.</Note> : <Note kind="warn">{cannotReach(a)}</Note>)}
      <Field label="Road or area" name="street" form={form} hint="Read from the map. Correct it if it is wrong." />
      <Field label="Nearby landmark (optional)" name="landmark" form={form} placeholder="Petrol bunk, toll gate, bus stop" />
      <div className="cols pair"><Field label="Recipient’s name" name="name" form={form} autoComplete="name" /><Field label="Mobile number" name="phone" form={form} type="tel" autoComplete="tel" /></div>
      {road && <><div className="cols pair"><Field label="Vehicle colour (optional)" name="colour" form={form} maxLength={30} /><Field label="Registration number (optional)" name="plate" form={form} maxLength={14} placeholder="TN 69 AB 1234" /></div>
      <fieldset className="stack-s"><legend className="legend" style={{ marginBottom: 8 }}>{vehicle ? `How should we find you and your ${vehicle.model}?` : 'How should we find you?'}</legend>{Object.entries(HANDOVER).filter(([k]) => k !== 'here').map(([k, name]) => <label key={k} className="pick"><input type="radio" name="handover" checked={v.handover === k} onChange={() => form.set('handover', k)} /><span>{name}</span></label>)}</fieldset></>}
      <Field label="Delivery instructions (optional)" name="instructions" form={form} maxLength={300} placeholder={/mechanic|workshop/.test(v.handover) ? 'Name and number of the mechanic or workshop' : 'Parked on the left, hazard lights on'} />
      <Keep form={form} once={once} keep={keep} setKeep={setKeep} />
      {problem && <Note kind="bad">{problem}</Note>}
      <div className="row"><button className="btn" disabled={busy}>{busy && <LoaderCircle size={16} className="wheel" aria-hidden="true" />}{action}</button>{onCancel && <button type="button" className="btn quiet" onClick={onCancel}>Cancel</button>}</div>
    </form>
  );
}
