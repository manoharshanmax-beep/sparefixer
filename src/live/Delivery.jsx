import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { AddressLines } from '../components/AddressForm.jsx';
import { Link, NavLink, Outlet, useNavigate, useOutletContext, useParams, useSearchParams } from 'react-router-dom';
import { ClipboardList, IndianRupee, LayoutDashboard, Navigation as Compass } from 'lucide-react';
import { useStore } from '../context/Store.jsx';
import { directionsUrl, distanceText } from '../services/location.js';
import { dateText } from '../services/text.js';
import { Empty, Field, isPhone, Loading, need, Note, useForm, useSeo } from '../components/ui.jsx';
import { NeedAccount } from '../pages/Account.jsx';
import { dayText } from '../pages/Checkout.jsx';
import { call } from './api.js';
import { Bars, Do, Line, Lines, rupee, Show, Status, Tabs, Tell, TestNote, useLoad, when } from './parts.jsx';
const MapView = lazy(() => import('../components/MapView.jsx'));

const MOVING = ['picked_up', 'out_for_delivery'];
export function DeliveryLayout() { useSeo('Deliver for Sparefixer', 'Bring spare parts from shops to customers in Madurai, Sattur and Kovilpatti.'); return <div className="wrap page"><NeedAccount><Door /></NeedAccount></div>; }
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
// The frame around every delivery page. It shares the position, so changing pages does not interrupt it.
const NAV = [['/delivery/dashboard', LayoutDashboard, 'Overview'], ['/delivery/orders', ClipboardList, 'Deliveries'], ['/delivery/navigation', Compass, 'Navigation'], ['/delivery/earnings', IndianRupee, 'Earnings']];
function Board() {
  const l = useLoad('/delivery/jobs', 'delivery'), gps = useShare(l.data?.open || []);
  // New work has no message of its own, so the list looks again every half minute.
  useEffect(() => { const t = setInterval(() => document.visibilityState === 'visible' && l.reload(), 30000); return () => clearInterval(t); }, [l.reload]);
  return <div className="dash"><nav className="dash-nav" aria-label="Delivery">{NAV.map(([to, I, label]) => <NavLink key={to} to={to}><I size={17} />{label}</NavLink>)}</nav><div><Show of={l}>{(d) => <Outlet context={{ d, reload: l.reload, ...gps }} />}</Show></div></div>;
}
// Sends the phone's position while a delivery is on the way, at most every 10 seconds, and stops with the last one.
function useShare(jobs) {
  const [here, setHere] = useState(null), [problem, setProblem] = useState(''), ids = jobs.filter((j) => MOVING.includes(j.status)).map((j) => j.id).join();
  useEffect(() => {
    if (!ids) return setHere(null);
    if (!navigator.geolocation) return setProblem('This phone cannot share its position.');
    let last = 0;
    const id = navigator.geolocation.watchPosition((p) => { const at = { lat: p.coords.latitude, lng: p.coords.longitude, accuracy: Math.round(p.coords.accuracy) }; setHere(at); setProblem(''); if (Date.now() - last < 10000) return; last = Date.now(); ids.split(',').forEach((job) => call('POST', `/delivery/jobs/${job}/position`, at).catch(() => {})); }, () => setProblem('Allow location so the customer can see where you are.'), { enableHighAccuracy: true, maximumAge: 5000 });
    return () => navigator.geolocation.clearWatch(id);
  }, [ids]);
  return { here, problem };
}
const Row = ({ j }) => <Line><div><Link className="link code" to={`/delivery/order/${j.id}`}>{j.ref}</Link><p className="small soft">{j.shop.name} to {j.to.area}{j.deliveredAt && `, ${when(j.deliveredAt)}`}</p></div><div className="row"><Status is={j.status} /><b className="num">{rupee(j.fee)}</b><Link className="btn line sm" to={`/delivery/order/${j.id}`}>Open</Link></div></Line>;
const Waiting = ({ list, reload }) => { const nav = useNavigate(); return list.length ? <Lines>{list.map((j) => <Line key={j.id}><div><b>{j.shop.name}</b> to {j.to.area}<p className="small soft">{j.items}. {j.shop.address}</p></div><div className="row"><b className="num">{rupee(j.fee)}</b><Do run={async () => { await call('POST', `/delivery/jobs/${j.id}/accept`); await reload(); nav(`/delivery/order/${j.id}`); }}>Take it</Do></div></Line>)}</Lines> : <Empty title="Nothing is waiting">Packed orders appear here.</Empty>; };

export function DeliveryHome() {
  const { d, reload } = useOutletContext();
  return <div className="stack"><div className="between"><h1>Deliveries</h1><Do className={d.partner.available ? 'btn line' : 'btn'} run={() => call('POST', '/delivery/available', { available: !d.partner.available }).then(reload)}>{d.partner.available ? 'Stop for today' : 'Start working'}</Do></div><TestNote />
    <div className="stats"><div><b>{d.open.length}</b>With you now</div><div><b>{d.waiting.length}</b>Waiting for a partner</div><div><b>{rupee(d.earnings.today)}</b>Earned today</div><div><b>{d.earnings.deliveries}</b>Deliveries done</div></div>
    <section className="stack-s"><h2>With you now</h2>{d.open.length ? <Lines>{d.open.map((j) => <Row key={j.id} j={j} />)}</Lines> : <p className="soft">{d.partner.available ? 'Take one from the list below.' : 'Press “Start working” so shops can give you a delivery.'}</p>}</section>
    <section className="stack-s"><h2>Waiting for a partner</h2><Waiting list={d.waiting} reload={reload} /></section></div>;
}
export function DeliveryOrders() {
  const { d, reload } = useOutletContext(), [at, setAt] = useState('open');
  return <div className="stack"><h1>Deliveries</h1><Tabs label="Show" at={at} set={setAt} list={[['open', 'Mine', d.open.length], ['waiting', 'Waiting for a partner', d.waiting.length], ['done', 'History']]} />
    {at === 'open' && (d.open.length ? <Lines>{d.open.map((j) => <Row key={j.id} j={j} />)}</Lines> : <Empty title="No deliveries right now">Take one from “Waiting for a partner”.</Empty>)}{at === 'waiting' && <Waiting list={d.waiting} reload={reload} />}
    {at === 'done' && (d.done.length ? <Lines>{d.done.map((j) => <Row key={j.id} j={j} />)}</Lines> : <Empty title="No finished deliveries yet" />)}</div>;
}
const targetOf = (j) => (['accepted', 'assigned', 'failed'].includes(j.status) ? { point: j.shop.point, name: j.shop.name, address: j.shop.address } : { point: j.to.point, name: j.to.name, address: j.to.address });
const mapsLink = (t) => (t.point ? directionsUrl(t.point) : `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(t.address)}`);
export function DeliveryOrder() {
  const { id } = useParams(), { d } = useOutletContext(), known = [...d.open, ...d.done].find((x) => x.id === id), l = useLoad(known ? null : `/delivery/jobs/${id}`, 'delivery'), j = known || l.data;
  if (!j) return l.error ? <Empty title="This delivery is not yours" action="Deliveries" to="/delivery/orders">Another partner has it, or it was given back.</Empty> : <Loading />;
  return <Job key={j.id} j={j} />;
}
function Job({ j }) {
  const { toast } = useStore(), { here, problem, reload } = useOutletContext(), [ask, setAsk] = useState(''), [proof, setProof] = useState(''), nav = useNavigate(), moving = MOVING.includes(j.status), over = ['delivered', 'cancelled'].includes(j.status);
  const go = (to, more = {}) => call('POST', `/delivery/jobs/${j.id}/move`, { to, ...more }).then(reload);
  const photo = async (f) => { if (!f) return; try { const { id } = await call('POST', '/papers', f); setProof(id); toast('Photo added'); } catch (e) { toast(e.message); } };
  return <div className="stack"><div className="between"><div><nav className="small"><Link className="link" to="/delivery/orders">Deliveries</Link></nav><h1>{j.ref}</h1></div><span className="row"><Status is={j.status} /><b className="num">{rupee(j.fee)}</b></span></div>
    <section className="sheet stack-s"><p>{j.items}</p>{j.expected && !over && <p className="small soft">The customer expects it by {dayText(j.expected)}.</p>}
      <div className="cols"><div><h3>Pick up</h3><p className="soft">{j.shop.name}<br />{j.shop.address}<br /><a className="link" href={`tel:${j.shop.phone}`}>{j.shop.phone}</a></p></div><div className="stack-s"><h3>Bring to</h3>{j.to.name ? <><AddressLines a={j.to.full} go />{[j.to.phone, j.to.altPhone].filter(Boolean).map((n) => <a key={n} className="link" href={`tel:${n}`}>Call {n}</a>)}</> : <p className="soft">{j.to.area}<br />{!over && 'The full address shows once you accept.'}</p>}</div></div>
      {j.collect != null && !over && <Note><b>Collect {rupee(j.collect)} in cash.</b></Note>}{moving && <p className="small soft">{problem || (here ? 'The customer can see your position on the map until you hand over the parts.' : 'Finding your position.')}</p>}
      <div className="row">{j.status === 'assigned' && <Do run={() => call('POST', `/delivery/jobs/${j.id}/accept`).then(reload)}>Accept</Do>}{['assigned', 'accepted'].includes(j.status) && <Do className="btn quiet sm" run={async () => { await call('POST', `/delivery/jobs/${j.id}/decline`); nav('/delivery/orders'); await reload(); }}>Give it back</Do>}{j.status === 'accepted' && <Do run={() => go('picked_up')}>I have the parts</Do>}{j.status === 'picked_up' && <Do run={() => go('out_for_delivery')}>Start delivery</Do>}{j.status === 'out_for_delivery' && <><button className="btn sm" onClick={() => setAsk('code')}>Hand over</button><button className="btn line sm" onClick={() => setAsk('failed')}>Could not deliver</button><label className="link small" style={{ cursor: 'pointer' }}>{proof ? 'Photo added' : 'Add a photo as proof'}<input type="file" accept="image/*" capture="environment" className="sr" onChange={(e) => photo(e.target.files[0])} /></label></>}{j.status === 'failed' && <Do run={() => go('picked_up')}>Try again</Do>}{!over && <Link className="btn line sm" to={`/delivery/navigation?job=${j.id}`}>Navigate</Link>}</div></section>
    {ask === 'code' && <Tell title="Hand over the parts" as="input" inputMode="numeric" maxLength={6} label="6-digit code from the customer" text={j.collect != null ? `Collect ${rupee(j.collect)} first. The customer finds the code on the order page.` : 'The customer finds the code on the order page.'} check={(v) => (/^\d{6}$/.test(v.trim()) ? '' : 'Type the 6 digits')} action="Delivered" onClose={() => setAsk('')} onSend={(code) => go('delivered', { code, ...(proof && { proof }) }).then(() => toast('Delivered. Thank you.'))} />}
    {ask === 'failed' && <Tell title="Could not deliver?" label="What happened?" action="Save" onClose={() => setAsk('')} onSend={(note) => go('failed', { note })} />}</div>;
}
// The road from where the phone is to the shop, or to the customer once the parts are picked up.
export function DeliveryNavigation() {
  const { d, here: shared, problem } = useOutletContext(), [q, setQ] = useSearchParams(), j = d.open.find((x) => x.id === q.get('job')) || d.open.find((x) => MOVING.includes(x.status)) || d.open[0], [own, setOwn] = useState(null), [route, setRoute] = useState(null), [note, setNote] = useState(''), here = shared || own, t = j && targetOf(j), from = useRef('');
  // Before the parts are picked up the position is used on this phone only and is not sent to anyone.
  useEffect(() => { if (shared || !navigator.geolocation) return; const id = navigator.geolocation.watchPosition((p) => { setOwn({ lat: p.coords.latitude, lng: p.coords.longitude, accuracy: Math.round(p.coords.accuracy) }); setNote(''); }, () => setNote('Allow location to see the road from here.'), { enableHighAccuracy: true, maximumAge: 5000 }); return () => navigator.geolocation.clearWatch(id); }, [!!shared]); // eslint-disable-line
  const spot = here && t?.point ? [here.lat, here.lng, t.point.lat, t.point.lng].map((n) => n.toFixed(3)).join() : '';
  useEffect(() => { if (!spot || from.current === spot) return; from.current = spot; call('GET', `/directions?from=${encodeURIComponent(JSON.stringify({ lat: here.lat, lng: here.lng }))}&to=${encodeURIComponent(JSON.stringify({ lat: t.point.lat, lng: t.point.lng }))}`).then((r) => { setRoute(r); setNote(''); }, (e) => { setRoute(null); setNote(e.message); }); }, [spot]); // eslint-disable-line
  if (!j) return <div className="stack"><h1>Navigation</h1><Empty title="No delivery to drive to" action="See deliveries" to="/delivery/orders">Take a delivery first, and the road to it shows here.</Empty></div>;
  return <div className="stack"><div className="between"><h1>Navigation</h1>{d.open.length > 1 && <select className="input" style={{ width: 'auto' }} aria-label="Delivery" value={j.id} onChange={(e) => setQ({ job: e.target.value }, { replace: true })}>{d.open.map((x) => <option key={x.id} value={x.id}>{x.ref}, {targetOf(x).name || x.to.area}</option>)}</select>}</div>
    <section className="sheet stack-s"><p><b>{MOVING.includes(j.status) ? 'To the customer' : 'To the shop'}: {t.name}</b><br /><span className="soft">{t.address}</span></p>{route && <p className="num"><b>{distanceText(route.metres)}</b> by road, about <b>{route.minutes} minutes</b></p>}{(note || problem) && <Note>{note || problem}</Note>}{!t.point && <Note>The customer did not set a map pin. Google Maps finds the address for you.</Note>}
      <div className="row"><a className="btn sm" href={mapsLink(t)} target="_blank" rel="noopener noreferrer">Start in Google Maps</a><Link className="btn line sm" to={`/delivery/order/${j.id}`}>Back to the delivery</Link></div></section>
    <div style={{ height: 'min(62vh, 560px)', borderRadius: 14, overflow: 'hidden' }}><Suspense fallback={<div className="map" />}><MapView center={here || t.point || j.shop.point} zoom={14} me={here} route={t.point ? route : null} shops={[{ id: 's', name: j.shop.name, groups: ['parts'], point: j.shop.point }]} pin={j.to.point || undefined} /></Suspense></div></div>;
}
export function DeliveryEarnings() {
  const { d } = useOutletContext(), done = d.done.filter((j) => j.status === 'delivered'), days = new Map();
  for (const j of done) { const k = dateText(j.deliveredAt); days.set(k, (days.get(k) || 0) + j.fee); }
  return <div className="stack"><h1>Earnings</h1><TestNote /><div className="stats"><div><b>{rupee(d.earnings.today)}</b>Earned today</div><div><b>{rupee(d.earnings.total)}</b>Earned in total</div><div><b>{d.earnings.deliveries}</b>Deliveries done</div><div><b>{rupee(d.earnings.cashCollected)}</b>Cash collected</div></div>
    {done.length ? <><section className="sheet stack"><h2>By day</h2><Bars list={[...days].slice(0, 14).map(([k, n]) => [k, n, rupee(n)])} /></section><section className="stack-s"><h2>Each delivery</h2><Lines>{done.map((j) => <Row key={j.id} j={j} />)}</Lines></section></> : <Empty title="No finished deliveries yet">What you earn is listed here after you hand over the parts.</Empty>}</div>;
}
