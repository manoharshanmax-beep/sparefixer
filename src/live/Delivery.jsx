import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { useStore } from '../context/Store.jsx';
import { directionsUrl } from '../services/location.js';
import { Empty, Field, isPhone, need, Note, useForm, useSeo } from '../components/ui.jsx';
import { call } from './api.js';
import { Need } from './Account.jsx';
import { Do, Line, Lines, rupee, Show, Status, Tabs, Tell, TestNote, useLoad, when } from './parts.jsx';
const MapView = lazy(() => import('../components/MapView.jsx'));

export function Delivery() { useSeo('Deliver for Sparefixer', 'Bring spare parts from shops to customers in Madurai, Sattur and Kovilpatti.'); return <div className="wrap page"><Need><Door /></Need></div>; }
function Door() {
  const l = useLoad('/delivery/me', 'notice');
  return <Show of={l}>{({ partner }) => (partner?.status === 'approved' ? <Board /> : <Apply p={partner} reload={l.reload} />)}</Show>;
}
function Apply({ p, reload }) {
  const { account } = useStore(), form = useForm({ name: account.name, phone: account.phone || '', vehicleKind: 'bike', vehicleNo: '', city: '', ...p }, { name: need('your name'), phone: isPhone, city: need('your town') });
  if (p?.status === 'suspended') return <Empty top title="Your delivery account is paused" action="Contact Sparefixer" to="/account/support" />;
  return <div className="stack" style={{ maxWidth: 680 }}><div><h1>Deliver for Sparefixer</h1><p className="soft">Take parts from shops to customers near you. You choose which deliveries you take.</p></div>{p?.status === 'pending' && <Note kind="warn">We have your request and will answer soon. You can still correct it.</Note>}{p?.status === 'rejected' && <Note kind="bad">Your last request was not approved. You can send it again.</Note>}
    <form className="sheet form" noValidate onSubmit={async (e) => { e.preventDefault(); if (!form.check()) return; const { name, phone, vehicleKind, vehicleNo, city } = form.values; try { await call('POST', '/delivery/apply', { name, phone, vehicleKind, vehicleNo, city }); reload(); } catch (err) { form.setErrors({ name: err.message }); } }}><div className="cols"><Field label="Your name" name="name" form={form} /><Field label="Mobile number" name="phone" type="tel" form={form} hint="Customers and shops can call it during a delivery." /></div><div className="cols"><Field label="You deliver with" name="vehicleKind" as="select" form={form}><option value="bicycle">A bicycle</option><option value="bike">A bike or scooter</option><option value="auto">An auto rickshaw</option><option value="van">A van</option></Field><Field label="Number plate (optional)" name="vehicleNo" form={form} /><Field label="Town" name="city" form={form} /></div><button className="btn" style={{ justifySelf: 'start' }}>{p ? 'Save changes' : 'Send request'}</button></form></div>;
}
function Board() {
  const l = useLoad('/delivery/jobs', 'delivery'), [at, setAt] = useState('open'), t = useRef();
  // New work has no message of its own, so the list looks again every half minute.
  useEffect(() => { t.current = setInterval(() => document.visibilityState === 'visible' && l.reload(), 30000); return () => clearInterval(t.current); }, [l.reload]);
  return <Show of={l}>{(d) => <div className="stack"><div className="between"><h1>Deliveries</h1><Do className={d.partner.available ? 'btn line' : 'btn'} run={() => call('POST', '/delivery/available', { available: !d.partner.available }).then(l.reload)}>{d.partner.available ? 'Stop for today' : 'Start working'}</Do></div><TestNote />
    <div className="stats"><div><b>{rupee(d.earnings.today)}</b>Earned today</div><div><b>{rupee(d.earnings.total)}</b>Earned in total</div><div><b>{d.earnings.deliveries}</b>Deliveries done</div><div><b>{rupee(d.earnings.cashCollected)}</b>Cash collected</div></div>
    <Tabs label="Show" at={at} set={setAt} list={[['open', 'Mine', d.open.length], ['waiting', 'Waiting for a partner', d.waiting.length], ['done', 'Done']]} />
    {at === 'open' && (d.open.length ? d.open.map((j) => <Job key={j.id} j={j} reload={l.reload} />) : <Empty title="No deliveries right now">Take one from “Waiting for a partner”.</Empty>)}
    {at === 'waiting' && (d.waiting.length ? <Lines>{d.waiting.map((j) => <Line key={j.id}><div><b>{j.shop.name}</b> to {j.to.area}<p className="small soft">{j.items}. {j.shop.address}</p></div><div className="row"><b className="num">{rupee(j.fee)}</b><Do run={() => call('POST', `/delivery/jobs/${j.id}/accept`).then(() => { setAt('open'); return l.reload(); })}>Take it</Do></div></Line>)}</Lines> : <Empty title="Nothing is waiting">Packed orders appear here.</Empty>)}
    {at === 'done' && (d.done.length ? <Lines>{d.done.map((j) => <Line key={j.id}><div><b className="code">{j.ref}</b> <span className="small soft">{j.shop.name} to {j.to.area}{j.deliveredAt && `, ${when(j.deliveredAt)}`}</span></div><div className="row"><Status is={j.status} /><b className="num">{rupee(j.fee)}</b></div></Line>)}</Lines> : <Empty title="No finished deliveries yet" />)}</div>}</Show>;
}
// Sends the phone's position while a delivery is on the way, at most every 10 seconds, and stops with it.
function useShare(j) {
  const [here, setHere] = useState(null), [problem, setProblem] = useState(''), moving = ['picked_up', 'out_for_delivery'].includes(j.status);
  useEffect(() => {
    if (!moving || !navigator.geolocation) return;
    let last = 0;
    const id = navigator.geolocation.watchPosition((p) => { const at = { lat: p.coords.latitude, lng: p.coords.longitude, accuracy: Math.round(p.coords.accuracy) }; setHere(at); setProblem(''); if (Date.now() - last < 10000) return; last = Date.now(); call('POST', `/delivery/jobs/${j.id}/position`, at).catch(() => {}); }, () => setProblem('Allow location so the customer can see where you are.'), { enableHighAccuracy: true, maximumAge: 5000 });
    return () => navigator.geolocation.clearWatch(id);
  }, [moving, j.id]);
  return { here, problem, moving };
}
function Job({ j, reload }) {
  const { toast } = useStore(), { here, problem, moving } = useShare(j), [ask, setAsk] = useState(''), [proof, setProof] = useState(''), [route, setRoute] = useState(null), target = j.status === 'accepted' || j.status === 'assigned' ? j.shop.point : j.to.point;
  const go = (to, more = {}) => call('POST', `/delivery/jobs/${j.id}/move`, { to, ...more }).then(reload);
  const way = async () => { try { setRoute(await call('GET', `/directions?from=${encodeURIComponent(JSON.stringify({ lat: here.lat, lng: here.lng }))}&to=${encodeURIComponent(JSON.stringify(target))}`)); } catch (e) { toast(e.message); } };
  const photo = async (f) => { if (!f) return; try { const { id } = await call('POST', '/papers', f); setProof(id); toast('Photo added'); } catch (e) { toast(e.message); } };
  return <section className="sheet stack-s"><div className="between"><b className="code">{j.ref}</b><span className="row"><Status is={j.status} /><b className="num">{rupee(j.fee)}</b></span></div><p>{j.items}</p>
    <div className="cols"><div><h3>Pick up</h3><p className="soft">{j.shop.name}<br />{j.shop.address}<br /><a className="link" href={`tel:${j.shop.phone}`}>{j.shop.phone}</a>, <a className="link" href={directionsUrl(j.shop.point)} target="_blank" rel="noopener noreferrer">directions</a></p></div><div><h3>Bring to</h3><p className="soft">{j.to.name ? <>{j.to.name}<br />{j.to.address}<br /><a className="link" href={`tel:${j.to.phone}`}>{j.to.phone}</a>, <a className="link" href={j.to.point ? directionsUrl(j.to.point) : `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(j.to.address)}`} target="_blank" rel="noopener noreferrer">directions</a></> : j.to.area}</p></div></div>
    {j.collect != null && <Note><b>Collect {rupee(j.collect)} in cash.</b></Note>}{moving && <p className="small soft">{problem || (here ? 'The customer can see your position on the map until you hand over the parts.' : 'Finding your position.')}</p>}
    {here && <div style={{ height: 320, borderRadius: 10, overflow: 'hidden' }}><Suspense fallback={<div className="map" />}><MapView center={here} zoom={14} me={here} route={route} shops={[{ id: 's', name: j.shop.name, groups: ['parts'], point: j.shop.point }]} pin={j.to.point || undefined} /></Suspense></div>}
    <div className="row">{j.status === 'assigned' && <Do run={() => call('POST', `/delivery/jobs/${j.id}/accept`).then(reload)}>Accept</Do>}{['assigned', 'accepted'].includes(j.status) && <Do className="btn quiet sm" run={() => call('POST', `/delivery/jobs/${j.id}/decline`).then(reload)}>Give it back</Do>}{j.status === 'accepted' && <Do run={() => go('picked_up')}>I have the parts</Do>}{j.status === 'picked_up' && <Do run={() => go('out_for_delivery')}>On my way to the customer</Do>}{j.status === 'out_for_delivery' && <><button className="btn sm" onClick={() => setAsk('code')}>Hand over</button><button className="btn line sm" onClick={() => setAsk('failed')}>Could not deliver</button><label className="link small" style={{ cursor: 'pointer' }}>{proof ? 'Photo added' : 'Add a photo'}<input type="file" accept="image/*" capture="environment" className="sr" onChange={(e) => photo(e.target.files[0])} /></label></>}{j.status === 'failed' && <Do run={() => go('picked_up')}>Try again</Do>}{here && target && <button className="btn line sm" onClick={way}>Show route</button>}</div>{route && <p className="small soft">{(route.metres / 1000).toFixed(1)} km by road, about {route.minutes} minutes.</p>}
    {ask === 'code' && <Tell title="Hand over the parts" as="input" inputMode="numeric" maxLength={6} label="6-digit code from the customer" text={j.collect != null ? `Collect ${rupee(j.collect)} first. The customer finds the code on the order page.` : 'The customer finds the code on the order page.'} check={(v) => (/^\d{6}$/.test(v.trim()) ? '' : 'Type the 6 digits')} action="Delivered" onClose={() => setAsk('')} onSend={(code) => go('delivered', { code, ...(proof && { proof }) }).then(() => toast('Delivered. Thank you.'))} />}
    {ask === 'failed' && <Tell title="Could not deliver?" label="What happened?" action="Save" onClose={() => setAsk('')} onSend={(note) => go('failed', { note })} />}</section>;
}
