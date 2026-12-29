import { useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { LocateFixed } from 'lucide-react';
import { useStore } from '../context/Store.jsx';
import { CATEGORIES, DAYS, SERVICES, SHOP_KINDS, STATES } from '../data/categories.js';
import { slug, TYPES } from '../data/types.js';
import { newId } from '../services/storage.js';
import { findPlaces, gps, reverse } from '../services/location.js';
import { clock } from '../services/hours.js';
import PhotoUpload from '../components/PhotoUpload.jsx';
import MapView from '../components/MapView.jsx';
import { Field, gstOk, isEmail, isPhone, isPin, Loading, need, Note, Stored, useForm, useSeo } from '../components/ui.jsx';
import NotFound from './NotFound.jsx';

const STEPS = ['Business', 'Photos', 'Hours and services', 'Location', 'Review'];
const FIELDS = [['owner', 'name', 'kinds', 'phone', 'email', 'gst'], [], ['opens', 'closes', 'days'], ['address', 'city', 'state', 'pin', 'point'], []];
const RULES = {
  owner: need('the owner’s name'), name: (v) => (String(v).trim().length < 3 ? 'Enter the shop name' : ''), kinds: (v) => (v.length ? '' : 'Choose at least one shop category'), phone: isPhone, email: (v) => (v ? isEmail(v) : ''),
  gst: gstOk,
  opens: need('the opening time'), closes: need('the closing time'), days: (v) => (v.length ? '' : 'Choose at least one working day'),
  address: need('the shop address'), city: need('the town or city'), state: need('the state'), pin: isPin, point: (v) => (v ? '' : 'Set the shop’s position on the map'),
};
const isFixer = (k) => ['mechanic', 'service', 'emergency'].includes(k.group);
const BLANK = { owner: '', name: '', kinds: [], about: '', phone: '', email: '', gst: '', logo: '', photos: [], cover: '', opens: '09:00', closes: '20:00', days: DAYS.slice(0, 6), services: [], types: [], brands: '', parts: '', cats: [], address: '', landmark: '', city: '', district: '', state: 'Tamil Nadu', pin: '', point: null, delivers: true, pickup: true, emergency: false };

export default function ShopForm() {
  const params = useParams(), id = params.id === 'new' ? '' : params.id, { shops, account, ready } = useStore(), boss = account.role === 'admin';
  const shop = id && shops.find((s) => s.id === id && (boss || s.sellerId === account.id));
  useSeo(id ? 'Edit shop' : 'Add my shop', '', { index: false });
  if (!ready) return <Loading />;
  if (id && !shop) return <NotFound title="We could not find that shop" text="It may belong to another seller account." to={boss ? '/admin/shops' : '/seller/shops'} action={boss ? 'All shops' : 'My shops'} />;
  return <Form key={id || 'new'} shop={shop} />;
}
function Form({ shop }) {
  const { account, accounts, put, notify, toast, online, live } = useStore(), nav = useNavigate(), [q] = useSearchParams();
  const boss = account.role === 'admin', fixer = q.get('kind') === 'mechanic', back = boss ? (fixer ? '/admin/mechanics' : '/admin/shops') : '/seller/shops';
  const [step, setStep] = useState(Math.min(4, +q.get('step') || 0)), [busy, setBusy] = useState(''), [note, setNote] = useState(null), [center, setCenter] = useState(shop?.point || { lat: 10.8, lng: 78.4 });
  const keepers = !boss ? [] : !live ? accounts.filter((a) => a.role !== 'customer') : shop ? [] : [account, ...(q.get('owner') ? [{ id: q.get('owner'), name: q.get('name') || 'The chosen account' }] : [])];
  const form = useForm(shop ? { ...BLANK, ...shop } : { ...BLANK, sellerId: q.get('owner') || account.id, ...(!boss && { owner: account.name, email: account.email, phone: account.phone || '' }) }, RULES);
  const v = form.values;
  const flip = (name, x) => form.set(name, v[name].includes(x) ? v[name].filter((y) => y !== x) : [...v[name], x]);
  const chips = (name, list) => <div className="chips">{list.map(([val, label]) => <label key={val} className="chip"><input type="checkbox" name={name} checked={v[name].includes(val)} onChange={() => flip(name, val)} />{label}</label>)}</div>;
  const err = (name) => form.errors[name] && <p className="err" role="alert">{form.errors[name]}</p>;
  const go = (to) => { if (to > step) for (let i = step; i < to; i++) if (!form.check(FIELDS[i])) { setStep(i); return; } setStep(to); window.scrollTo(0, 0); };
  const useGps = async () => {
    setBusy('gps'); setNote(null);
    try {
      const p = await gps(6000), point = { lat: p.lat, lng: p.lng };
      form.set('point', point); setCenter(point);
      let text = `Position found, accurate to about ${Math.round(p.accuracy)} m. Drag the pin if it is not on your shop.`;
      try { const a = await reverse(point); form.setValues((s) => ({ ...s, address: s.address || [a.street, a.area].filter(Boolean).join(', '), city: s.city || a.city, district: s.district || a.district, state: STATES.includes(a.state) ? a.state : s.state, pin: s.pin || a.pin })); } catch { text += ' The address service is not answering, so type the address below.'; }
      setNote(['ok', text]);
    } catch (e) { setNote(['warn', e.message.replace('choose your area below', 'enter the address or tap the map')]); }
    setBusy('');
  };
  const fromAddress = async () => {
    if (!form.check(['address', 'city'])) return;
    setBusy('find'); setNote(null);
    try { const found = (await findPlaces(`${v.address}, ${v.city}, ${v.state}`).catch(() => []))[0] || (await findPlaces(v.city))[0]; if (!found) throw Error('We could not place that address. Tap the map where the shop is.'); form.set('point', { lat: found.lat, lng: found.lng }); setCenter(found); setNote(['', `Pin placed at ${found.label}. Zoom in and drag it to the exact spot.`]); } catch (e) { setNote(['warn', e.message]); }
    setBusy('');
  };
  const publish = async () => {
    for (let i = 0; i < 4; i++) if (!form.check(FIELDS[i])) { setStep(i); return; }
    setBusy('save');
    const id = shop?.id || newId('shop');
    const record = { ...shop, ...v, deliveryDays: v.deliveryDays === '' || v.deliveryDays == null ? null : Math.min(60, Math.max(0, Math.round(+v.deliveryDays) || 0)), id, name: v.name.trim(), gst: v.gst.trim().toUpperCase(), slug: `${slug(v.name)}-${id.slice(5)}`, sellerId: boss ? v.sellerId : account.id, groups: [...new Set(v.kinds.map((k) => SHOP_KINDS.find((x) => x.id === k).group))], at: shop?.at || Date.now() };
    try { const saved = await put('shops', record); if (!shop) await notify(record.sellerId, `${record.name} is live${online ? '' : ' in this browser'}`, `/shops/${record.slug}`); toast(shop ? 'Shop updated' : saved.status === 'pending' ? 'Shop sent for approval' : 'Shop published'); nav(shop ? back : `/shops/${saved.slug}?new=1`); } catch (e) { setNote(['bad', e.message]); setBusy(''); }
  };
  return (
    <div className="stack"><h1>{shop ? `Edit ${shop.name}` : boss ? (fixer ? 'Add a mechanic' : 'Add a shop') : 'Add my shop'}</h1>
      <ol className="chips" aria-label="Progress">{STEPS.map((s, i) => <li key={s}><button className="chip" aria-current={i === step ? 'step' : undefined} onClick={() => go(i)}>{i + 1}. {s}</button></li>)}</ol>
      <div className="sheet form">
        {step === 0 && <>{keepers.length > 0 && <Field label="Account that looks after this shop" name="sellerId" as="select" form={form} hint={live ? 'To add a shop for someone else, open Accounts and choose “Add shop” next to their name.' : 'Its owner can sign in and change the shop, parts, prices and photos. You can always change everything.'}>{keepers.map((a) => <option key={a.id} value={a.id}>{a.id === account.id ? `${a.name} (you)` : [a.name, a.email].filter(Boolean).join(', ')}</option>)}</Field>}<div className="cols"><Field label={fixer ? 'Mechanic’s name' : 'Owner name'} name="owner" form={form} autoComplete="name" /><Field label={fixer ? 'Workshop name' : 'Shop name'} name="name" form={form} hint={fixer ? 'A mechanic without a workshop uses their own name.' : undefined} /></div>
          <fieldset className="stack-s"><legend className="legend" style={{ marginBottom: 8 }}>{fixer ? 'What kind of mechanic?' : 'Shop category'}</legend>{chips('kinds', [...SHOP_KINDS].sort((a, b) => (fixer ? isFixer(b) - isFixer(a) : 0)).map((k) => [k.id, k.label]))}{err('kinds')}</fieldset>
          <Field label="About the shop" name="about" as="textarea" form={form} hint="What you repair or sell, and what you are known for." />
          <div className="cols"><Field label="Mobile number" name="phone" type="tel" form={form} autoComplete="tel" /><Field label="Business email (optional)" name="email" type="email" form={form} /><Field label="GST number (optional)" name="gst" form={form} hint={online ? 'Only you and Sparefixer see this.' : 'Not checked in this demo.'} /></div></>}
        {step === 1 && <><div className="stack-s"><h2>Shop photos</h2><p className="soft">Start with the shop front, so customers recognise it from the road.</p><PhotoUpload photos={v.photos} cover={v.cover} onCover={(c) => form.set('cover', c)} onChange={(photos, cover) => form.setValues((s) => ({ ...s, photos, cover: cover || '' }))} label="shop photo" /></div>
          <div className="stack-s"><h2>Logo (optional)</h2><PhotoUpload max={1} photos={v.logo ? [v.logo] : []} onChange={([logo]) => form.set('logo', logo || '')} label="logo" /></div></>}
        {step === 2 && <><div className="cols"><Field label="Opens at" name="opens" type="time" form={form} /><Field label="Closes at" name="closes" type="time" form={form} hint="Use the same time for both if you never close." /></div>
          <fieldset className="stack-s"><legend className="legend" style={{ marginBottom: 8 }}>Working days</legend>{chips('days', DAYS.map((d) => [d, d]))}{err('days')}</fieldset>
          <fieldset className="stack-s"><legend className="legend" style={{ marginBottom: 8 }}>Services</legend>{chips('services', [...SERVICES, ...v.services.filter((x) => !SERVICES.includes(x))].map((d) => [d, d]))}</fieldset>
          <fieldset className="stack-s"><legend className="legend" style={{ marginBottom: 8 }}>How customers get their parts</legend><div className="chips">{[['delivers', 'Delivery'], ['pickup', 'Pickup at the shop'], ...(live ? [['emergency', 'Emergency help on the road']] : [])].map(([k, label]) => <label key={k} className="chip"><input type="checkbox" name={k} checked={!!v[k]} onChange={() => form.set(k, !v[k])} />{label}</label>)}</div>{!v.delivers && !v.pickup && <p className="small soft">Choose at least one, or nobody can order from this shop.</p>}{v.delivers && <Field label="Days until a delivery arrives (optional)" name="deliveryDays" type="number" min="0" max="60" form={form} hint="Customers see a delivery date before they buy. Leave it empty if you decide for each order." />}</fieldset>
          <fieldset className="stack-s"><legend className="legend" style={{ marginBottom: 8 }}>Vehicles you handle</legend>{chips('types', TYPES.map((t) => [t.id, t.many]))}</fieldset>
           <fieldset className="stack-s"><legend className="legend" style={{ marginBottom: 8 }}>Product categories</legend>{chips('cats', CATEGORIES.filter((c) => !c.hidden || v.cats.includes(c.id)).map((c) => [c.id, c.name]))}</fieldset>
         <label className="check"><input type="checkbox" checked={!v.closed} onChange={(e) => form.set('closed', !e.target.checked)} />Available now. Without the tick the page says “Temporarily closed”</label>
         <div className="cols"><Field label="Vehicle brands" name="brands" form={form} placeholder="Maruti Suzuki, Hyundai, Tata" /><Field label="Parts you usually stock" name="parts" form={form} placeholder="Brake pads, filters, belts" /></div></>}
        {step === 3 && <><div className="stack-s"><h2>Where is the shop?</h2><p className="soft">Stand in the shop and use GPS, type the address, or tap the map. The position stays fixed even when you travel.</p><div className="row"><button className="btn" onClick={useGps} disabled={!!busy}><LocateFixed size={17} />{busy === 'gps' ? 'Finding you' : 'Use my current GPS location'}</button><button className="btn line" onClick={fromAddress} disabled={!!busy}>{busy === 'find' ? 'Looking' : 'Place pin from address'}</button></div></div>
          {note && <Note kind={note[0]}>{note[1]}</Note>}<div style={{ height: 340, borderRadius: 6, overflow: 'hidden' }}><MapView center={center} zoom={v.point ? 16 : 7} pickable pin={v.point} onPin={(p) => form.set('point', p)} /></div>{v.point ? <p className="small soft num">Pin at {v.point.lat.toFixed(6)}, {v.point.lng.toFixed(6)}</p> : <p className="small soft">Tap the map to place the pin.</p>}{err('point')}
          <Field label="Address" name="address" form={form} autoComplete="street-address" /><div className="cols"><Field label="Landmark (optional)" name="landmark" form={form} /><Field label="Town or city" name="city" form={form} /><Field label="District (optional)" name="district" form={form} /></div><div className="cols"><Field label="State" name="state" as="select" form={form}>{STATES.map((s) => <option key={s}>{s}</option>)}</Field><Field label="PIN code" name="pin" form={form} inputMode="numeric" maxLength={6} /></div></>}
        {step === 4 && <><div className="row" style={{ alignItems: 'start' }}><div className="photo cover" style={{ width: 200, aspectRatio: 1.5 }}><Stored id={v.cover} alt="Cover" missing="No photo added" /></div><div><h2>{v.name}</h2><p className="soft">{v.kinds.map((k) => SHOP_KINDS.find((x) => x.id === k).label).join(', ')}</p><p>{v.address}, {v.city}, {v.state} {v.pin}</p><p>{v.phone}</p><p className="soft">{v.days.join(', ')}, {clock(v.opens)} to {clock(v.closes)}</p></div></div>
          {!v.photos.length && <Note kind="warn">Shops with a photo of the front are easier to find. You can add one later.</Note>}<Note>{live && !shop && !boss ? 'Sparefixer checks your shop first. After that everyone sees it in Shops, search and Sparefixer Maps. Its name, address, phone, email and photos are public.' : online ? 'The shop will appear in Shops, search and Sparefixer Maps for everyone, on every phone and computer. Its name, address, phone, email and photos are public.' : 'Your shop will appear in Shops, search and Sparefixer Maps for every demo account in this browser. Other devices will not see it.'}</Note>{note?.[0] === 'bad' && <Note kind="bad">{note[1]}</Note>}</>}
        <div className="between"><span>{step > 0 ? <button className="btn quiet" onClick={() => go(step - 1)}>Back</button> : <Link className="btn quiet" to={back}>Cancel</Link>}</span>{step < 4 ? <button className="btn" onClick={() => go(step + 1)}>Continue</button> : <button className="btn" disabled={busy === 'save'} onClick={publish}>{shop ? 'Save changes' : boss ? (fixer ? 'Publish mechanic' : 'Publish shop') : 'Publish my shop'}</button>}</div>
      </div></div>
  );
}
