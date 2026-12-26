// Two windows that open over any page: ask a shop about a part, and book a time at a workshop.
import { useEffect, useState } from 'react';
import { useStore } from '../context/Store.jsx';
import { plain, vehicleName } from '../services/fitment.js';
import PhotoUpload from '../components/PhotoUpload.jsx';
import { Dialog, Field, isPhone, Loading, need, Note, useForm } from '../components/ui.jsx';
import { call } from './api.js';
import { rupee } from './parts.jsx';

function NeedAccount({ what }) { const { setDialog, dialog } = useStore(); return <div className="stack"><p className="soft">Sign in so the {what} can answer you. This stays open for you.</p><button className="btn" onClick={() => { const back = dialog; setDialog({ name: 'login', reason: 'Sign in to continue.', then: back }); }}>Sign in</button></div>; }
export function Ask({ product, shop, vehicle: chosen, about = 'quote', onClose }) {
  const { account, vehicle: mine, toast } = useStore(), to = shop || product?.shop, vehicle = chosen || mine, [photos, setPhotos] = useState([]), [busy, setBusy] = useState(false);
  const form = useForm({ text: product ? `${product.asType ? `${product.name}: ` : ''}${about === 'stock' ? 'do you have this part in stock' : 'what does this part cost'}${vehicle ? ` for my ${vehicleName(vehicle)}` : ''}?`.replace(/^./, (c) => c.toUpperCase()) : '', phone: account?.phone || '' }, { text: need('your question'), phone: (v) => (v ? isPhone(v) : '') });
  const send = async (e) => { e.preventDefault(); if (!form.check()) return; setBusy(true); try { await call('POST', '/enquiries', { shopId: to?.id || null, productId: product && !product.asType ? product.id : null, kind: product ? about : 'question', vehicle: plain(vehicle), text: form.values.text.trim(), phone: form.values.phone, photos }); toast('Question sent', { label: 'See it', to: '/account/enquiries' }); onClose(); } catch (err) { form.setErrors({ text: err.message }); setBusy(false); } };
  return <Dialog title={!product ? `Ask ${to.name}` : about === 'stock' ? 'Check availability' : 'Request price'} onClose={onClose}>{!account ? <NeedAccount what="shop" /> : <form className="form" noValidate onSubmit={send}>
    {product && <p><b>{product.name}</b> <span className="code soft">{product.partNo}</span><br /><span className="small soft">{to ? `${to.name} has not given a price and a stock count for it yet.` : 'No shop has given a price for this part yet. Sparefixer looks for it and answers you.'}</span></p>}
    <Field label="Your question" name="text" as="textarea" form={form} /><Field label="Mobile (optional)" name="phone" type="tel" form={form} hint="Only if you want a call back." /><PhotoUpload photos={photos} onChange={setPhotos} max={4} label="photo of the old part" /><button className="btn" disabled={busy}>Send question</button></form>}</Dialog>;
}
const day = (n) => new Date(Date.now() + 330 * 60000 + n * 86400000).toISOString().slice(0, 10);
export function Book({ shop, onClose }) {
  const { account, vehicle, toast, setDialog } = useStore(), services = shop.serviceList, [service, setService] = useState(services[0]?.id || ''), [date, setDate] = useState(day(1)), [free, setFree] = useState(null), [at, setAt] = useState(''), [photos, setPhotos] = useState([]), [busy, setBusy] = useState(false);
  const form = useForm({ problem: '', phone: account?.phone || '' }, { phone: isPhone }), picked = services.find((s) => s.id === service);
  const look = () => { setFree(null); setAt(''); return call('GET', `/shops/${shop.id}/times?day=${date}${service ? `&service=${service}` : ''}`).then(setFree, (e) => setFree({ times: [], problem: e.message })); };
  useEffect(() => { look(); }, [date, service]); // eslint-disable-line
  const send = async (e) => { e.preventDefault(); if (!at || !form.check()) return; setBusy(true); try { await call('POST', '/bookings', { shopId: shop.id, serviceId: service || undefined, startsAt: at, vehicle: plain(vehicle), problem: form.values.problem.trim(), phone: form.values.phone, photos }); toast('Booking sent to the workshop', { label: 'See it', to: '/account/bookings' }); onClose(); } catch (err) { form.setErrors({ problem: err.message }); setBusy(false); if (err.code === 'taken') look(); } };
  return <Dialog title={`Book at ${shop.name}`} onClose={onClose}>{!account ? <NeedAccount what="workshop" /> : <form className="form" noValidate onSubmit={send}>
    <label className="field"><span>What needs doing?</span><select value={service} onChange={(e) => setService(e.target.value)}>{services.map((s) => <option key={s.id} value={s.id}>{s.name}{s.price ? `, ${rupee(s.price)}` : ''}</option>)}</select>{picked && <small>About {picked.minutes} minutes. {picked.price ? 'The workshop tells you first if it costs more.' : 'The workshop tells you the price.'}</small>}</label>
    <label className="field"><span>Day</span><input type="date" value={date} min={day(0)} max={day(59)} onChange={(e) => e.target.value && setDate(e.target.value)} /></label>
    <div className="field"><span>Time</span>{!free ? <Loading rows={1} /> : free.times.length ? <div className="chips">{free.times.map((t) => <button type="button" key={t.at} className="chip" aria-pressed={at === t.at} onClick={() => setAt(t.at)}>{new Date(t.at).toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata', hour: 'numeric', minute: '2-digit' })}</button>)}</div> : <p className="soft">{free.problem || 'Nothing free on this day. Try another.'}</p>}</div>
    <p className="small soft">{vehicle ? <>For your {vehicleName(vehicle)}. </> : 'No vehicle chosen. '}<button type="button" className="link" onClick={() => setDialog({ name: 'vehicle', then: () => setDialog({ name: 'book', shop }) })}>{vehicle ? 'Change' : 'Add your vehicle'}</button></p>
    <Field label="What is wrong? (optional)" name="problem" as="textarea" form={form} /><PhotoUpload photos={photos} onChange={setPhotos} max={4} label="photo" /><Field label="Mobile number" name="phone" type="tel" form={form} autoComplete="tel" />{!at && free?.times.length > 0 && <Note>Choose a time to continue.</Note>}<button className="btn" disabled={busy || !at}>Ask for this time</button></form>}</Dialog>;
}
