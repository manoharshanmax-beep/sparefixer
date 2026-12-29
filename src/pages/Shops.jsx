import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { BadgeCheck, Bookmark, CalendarClock, Flag, MapPin, MessageCircleQuestion, Navigation, Phone, Plus } from 'lucide-react';
import { useStore } from '../context/Store.jsx';
import { categoryOf, DAYS } from '../data/categories.js';
import { typeOf } from '../data/types.js';
import { clock } from '../services/hours.js';
import { directionsUrl, distanceText, metres } from '../services/location.js';
import { fitFor, vehicleName } from '../services/fitment.js';
import { searchParts } from '../services/search.js';
import { dateText, inr } from '../services/text.js';
import MapPage, { NearList } from '../components/ShopFinder.jsx';
import { isSeller } from '../components/LoginDialog.jsx';
import { Cards } from '../components/Listing.jsx';
import ReportForm from '../components/ReportForm.jsx';
import { kindLabel, mapPath, OpenState, RemoveShop, SELLS, ratingOf, ShopFront, telOf, useSaveShop } from '../components/Shops.jsx';
import { Dialog, Empty, Field, Loading, Note, Stars, Stored, isPhone, need, useForm, useSeo } from '../components/ui.jsx';
import NotFound from './NotFound.jsx';
import MapView from '../components/MapView.jsx';

const MECH = ['mechanic', 'service', 'emergency'], CENTRE = ['service'];
const Page = ({ title, text, children, ...rest }) => <div className="wrap page stack-l" style={{ gap: 24 }}><div className="between"><div><h1>{title}</h1><p className="soft measure">{text}</p></div>{children}</div><NearList {...rest} /></div>;
const AddMine = () => { const { account } = useStore(); return <Link className="btn" to={account?.role === 'admin' ? '/admin/shops/new' : isSeller(account) ? '/seller/shops/new' : '/sell'}><Plus size={17} />Add my shop</Link>; };
export function Shops() { useSeo('Automobile shops near you', 'Find spare parts, tyre, battery and electrical shops near you, sorted by distance.'); return <Page title="Shops near you" text="Spare parts, tyre, battery and electrical shops. Choose one to see its exact place on the map." groups={SELLS} noun="shops" from="shops"><AddMine /></Page>; }
export function Mechanics() { useSeo('Mechanics near you', 'Find car, bike and truck mechanics and service centres near you.'); return <Page title="Mechanics near you" text="Garages and service centres for cars, bikes and trucks. Choose one to see its exact place on the map." groups={MECH} noun="mechanics" from="mechanics"><AddMine /></Page>; }
export function Centres() { useSeo('Service centres near you', 'Find automobile service centres near you.'); return <Page title="Service centres near you" text="Choose one to see its exact place on the map. “Authorised” appears only when the centre says so." groups={CENTRE} noun="service centres" from="centres" />; }
export function Maps() { const [q] = useSearchParams(); useSeo('Sparefixer Maps', 'A map of parts shops, mechanics, tyre shops and service centres near you.'); return <div className="wrap page stack" style={{ paddingTop: 20 }}>{!q.get('shop') && <h1>Sparefixer Maps</h1>}<MapPage /></div>; }

export function ShopProfile() {
  const { slug } = useParams(), s = useStore();
  const shop = s.shops.find((x) => x.slug === slug);
  if (!s.ready) return <div className="wrap page"><Loading /></div>;
  if (!shop || (shop.hidden && shop.sellerId !== s.accountId && s.account?.role !== 'admin')) return <NotFound title="We could not find that shop" text={s.online ? 'It may have been removed or hidden.' : 'Demo shops can only be opened in the browser where they were registered.'} to="/shops" action="Find shops near you" />;
  return <Profile shop={shop} s={s} />;
}
function Profile({ shop, s }) {
  const { published, place, reviews, accountId } = s;
  const save = useSaveShop(), nav = useNavigate(), [params] = useSearchParams();
  const [q, setQ] = useState(params.get('q') || ''), [report, setReport] = useState(false), [visit, setVisit] = useState(false), [shot, setShot] = useState(null);
  const own = useMemo(() => published.filter((p) => p.shopId === shop.id), [published, shop.id]);
  const [every, setEvery] = useState(false), fits = s.vehicle ? own.filter((p) => fitFor(p, s.vehicle).state !== 'no') : own, found = q.trim() ? searchParts(q, own, null).results : own, list = every ? found : found.filter((p) => fits.includes(p));
  useEffect(() => { s.loadReviews?.({ shop: shop.id }); }, [shop.id]); // eslint-disable-line
  const rate = ratingOf(reviews, shop.id, shop), mine = reviews.filter((r) => r.shopId === shop.id);
  useSeo(shop.name, `${shop.name}, ${kindLabel(shop).toLowerCase()} in ${shop.city}.`, { index: false });
  const gallery = shop.photos.filter((x) => x !== shop.cover), boss = s.account?.role === 'admin', owner = boss || accountId === shop.sellerId;
  return (
    <div className="wrap page stack-l" style={{ gap: 48 }}>
      <div className="stack">
        {owner && <div className={`note ${params.get('new') ? 'ok' : ''} owner`}><div><b>{shop.status === 'pending' ? 'Waiting for approval' : params.get('new') ? (boss ? 'The shop is live' : 'Your shop is live') : boss ? 'You manage this shop as admin' : 'This is your shop page'}</b><p>{shop.status === 'pending' ? 'Sparefixer checks every new shop. Only you can see this page until then, and you can already list your parts.' : params.get('new') ? 'It has its own page now, and it shows on the Shops page and on the map. Next, list the parts you stock.' : `Customers see it exactly like this.${shop.cover ? '' : ' Add a photo of the shop front so they recognise it from the road.'}`}</p></div><div className="row"><Link className="btn sm" to={`/seller/products/quick?shop=${shop.id}`}><Plus size={16} />Add parts</Link><Link className="btn line sm" to="/shops">See it on the Shops page</Link><Link className="btn line sm" to={boss ? `/admin/shops/${shop.id}` : `/seller/shops/${shop.id}/edit`}>Edit shop</Link><RemoveShop shop={shop} className="btn line sm" onDone={() => nav('/admin/shops')} /></div></div>}
        {shop.hidden && shop.status !== 'pending' && <Note kind="warn">{shop.reviewNote && <><b>{shop.reviewNote}</b> </>}This shop is hidden{boss ? '' : ' by the admin'}. {boss ? 'Only you and its owner' : 'Only you'} can see this page.</Note>}
        <div className="store-head">
          <div className="photo cover store-cover"><ShopFront shop={shop} /></div>
          <div className="store-card">{shop.logo && <span className="photo store-logo"><Stored id={shop.logo} alt={`${shop.name} logo`} /></span>}
            <div><h1>{shop.name}</h1><p className="soft">{kindLabel(shop)}, {shop.city}</p>{shop.verified && <p className="fit yes" style={{ marginTop: 6 }}><BadgeCheck size={16} aria-hidden="true" /><span>Papers checked by Sparefixer</span></p>}</div>
            <div className="row-s" style={{ flexWrap: 'wrap' }}><OpenState shop={shop} />{rate ? <span className="row-s small"><Stars value={rate.value} />{rate.value} from {rate.count}</span> : <span className="small faint">Not yet rated</span>}</div>
            <div className="store-acts"><a className="btn" href={telOf(shop.phone)}><Phone size={17} />Call shop</a>{shop.point && <><Link className="btn line" to={mapPath(shop)}><MapPin size={17} />See on map</Link><a className="btn line" href={directionsUrl(shop.point)} target="_blank" rel="noopener noreferrer"><Navigation size={17} />Directions</a></>}{shop.services.length > 0 && !owner && !s.live && <button className="btn line" onClick={() => setVisit(true)}>Request a visit</button>}{s.live && !owner && <>{shop.bookings?.open && <button className="btn line" onClick={() => s.setDialog({ name: 'book', shop })}><CalendarClock size={17} />Book a time</button>}<button className="btn line" onClick={() => s.setDialog({ name: 'ask', shop })}><MessageCircleQuestion size={17} />Ask the shop</button></>}</div>
            <div className="row-s" style={{ marginLeft: -10 }}><button className="btn quiet sm" aria-pressed={save.isSaved(shop.id)} onClick={() => save.flip(shop)}><Bookmark size={17} fill={save.isSaved(shop.id) ? 'currentColor' : 'none'} />{save.isSaved(shop.id) ? 'Saved' : 'Save shop'}</button><button className="btn quiet sm" onClick={() => setReport(true)}><Flag size={17} />Report</button></div></div>
        </div>
      </div>
      <section><div className="head"><h2>Parts at this shop</h2>{own.length > 6 && <input className="input" type="search" style={{ maxWidth: 280 }} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search this shop" aria-label="Search this shop" />}</div>{s.vehicle && fits.length < own.length && <p className="soft" style={{ marginBottom: 14 }}>{every ? <>The vehicle filter is off, so parts for other vehicles are shown too. <button className="link" onClick={() => setEvery(false)}>Show only parts for my {s.vehicle.model}</button></> : <>Showing {fits.length} of {own.length} parts, for your {vehicleName(s.vehicle)}. <button className="link" onClick={() => setEvery(true)}>Browse all parts</button></>}</p>}{own.length ? list.length ? <Cards list={list} vehicle={s.vehicle} /> : <p className="soft">{q.trim() && !found.length ? `Nothing in this shop matches “${q}”.` : 'No compatible part here. Call the shop to ask.'}</p> : owner ? <Empty title="List your first parts" action="Add parts" to="/seller/products/quick">Pick them from the catalogue, then set your price and stock.</Empty> : <Empty title="No parts listed yet">Call the shop to ask what it stocks.</Empty>}</section>
      <div className="two"><div className="stack-l">
        {shop.about && <section className="stack-s"><h2>About</h2><p className="measure">{shop.about}</p></section>}
        <section className="stack-s"><h2>Services</h2>{shop.serviceList?.some((x) => x.price) ? <dl className="dl">{shop.serviceList.map((x) => [<dt key={x.id}>{x.name}</dt>, <dd key={x.id + 'p'}>{x.price ? `${inr(x.price)}, about ${x.minutes} minutes` : 'Price on request'}</dd>])}</dl> : shop.services.length ? <div className="chips">{shop.services.map((x) => <span key={x} className="tag">{x}</span>)}</div> : <p className="soft">None listed.</p>}</section>
        <section className="stack-s"><h2>Vehicles</h2><p>{shop.types.map((t) => typeOf(t)?.many).join(', ') || 'Not listed'}</p>{shop.brands && <p className="soft">{shop.brands}</p>}{shop.parts && <p className="soft">Stocks: {shop.parts}</p>}</section>
        {shop.cats?.length > 0 && <section className="stack-s"><h2>Parts it sells</h2><div className="chips">{shop.cats.map((c) => categoryOf(c)).filter(Boolean).map((c) => <Link key={c.id} className="chip" to={`/categories/${c.id}`}>{c.name}</Link>)}</div></section>}
        {gallery.length > 0 && <section className="stack-s"><h2>Photos</h2><div className="pics">{gallery.map((id) => <button key={id} className="photo cover" style={{ aspectRatio: 1 }} aria-label="Open photo" onClick={() => setShot(id)}><Stored id={id} alt={`${shop.name} photo`} /></button>)}</div></section>}
        <section className="stack-s"><h2>Customer reviews</h2>{mine.length ? <div className="sheet rows">{mine.map((r) => <div key={r.id} style={{ paddingBlock: 12 }}><div className="row"><Stars value={r.stars} /><b>{r.name}</b><span className="small faint">{dateText(r.at)}</span></div><p>{r.text}</p>{r.reply && <p className="small soft">The shop answered: {r.reply}</p>}</div>)}</div> : <p className="soft">Not yet rated.</p>}</section>
      </div>
        <aside className="sheet stack"><h2 className="h3">Find the shop</h2>{shop.point && <div style={{ height: 200, borderRadius: 8, overflow: 'hidden' }}><MapView center={shop.point} zoom={15} pin={shop.point} /></div>}<p>{[shop.address, shop.landmark, shop.city, shop.district, shop.state, shop.pin].filter(Boolean).join(', ')}{place && shop.point && <><br /><span className="soft small">{distanceText(metres(place, shop.point))} straight line from {place.label.toLowerCase()}</span></>}</p>
          <dl className="dl"><dt>Phone</dt><dd><a className="link" href={telOf(shop.phone)}>{shop.phone}</a></dd>{shop.email && <><dt>Email</dt><dd>{shop.email}</dd></>}{DAYS.map((d) => [<dt key={d}>{d}</dt>, <dd key={d + 1}>{shop.days.includes(d) ? `${clock(shop.opens)} to ${clock(shop.closes)}` : 'Closed'}</dd>])}</dl></aside></div>
      <Note>{s.online ? 'These details come from the shop. Call before you travel.' : 'This is a demo shop registered in this browser. Its details have not been verified by Sparefixer.'}</Note>
      {report && <Dialog title="Report this shop" onClose={() => setReport(false)}><ReportForm about={{ kind: 'shop', ref: shop.id, label: shop.name }} onDone={() => setReport(false)} /></Dialog>}
      {visit && <Dialog title={`Request a visit to ${shop.name}`} onClose={() => setVisit(false)}><VisitForm shop={shop} onDone={() => setVisit(false)} /></Dialog>}
      {shot && <Dialog className="wide" title={shop.name} onClose={() => setShot(null)}><div className="photo"><Stored id={shot} alt={`${shop.name} photo`} /></div></Dialog>}
    </div>
  );
}
function VisitForm({ shop, onDone }) {
  const { notify, account, vehicle, toast, online } = useStore();
  const today = new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  const form = useForm({ name: account?.name || '', phone: account?.phone || '', service: shop.services[0], date: today }, { name: need('your name'), phone: isPhone, date: (v) => (!v || v < today ? 'Choose today or a later date' : !shop.days.includes(DAYS[(new Date(v + 'T00:00').getDay() + 6) % 7]) ? 'The shop is closed that day' : '') });
  const send = async (e) => { e.preventDefault(); if (!form.check()) return; const v = form.values; try { await notify(shop.sellerId, `Visit request for ${shop.name}: ${v.service} on ${dateText(v.date)}. ${v.name}, ${v.phone}${vehicle ? `, ${vehicle.make} ${vehicle.model} ${vehicle.year}` : ''}`, '/seller'); toast(online ? 'Request sent to the shop' : 'Request saved for the shop’s demo account'); onDone(); } catch (err) { form.setErrors({ name: err.message }); } };
  return <form className="form" noValidate onSubmit={send}><div className="cols"><Field label="Name" name="name" form={form} /><Field label="Mobile number" name="phone" type="tel" form={form} /></div><div className="cols"><Field label="Service" name="service" as="select" form={form}>{shop.services.map((x) => <option key={x}>{x}</option>)}</Field><Field label="Date" name="date" type="date" min={today} form={form} /></div><Note>{online ? 'The shop reads it in its account. Call to be sure that the time suits.' : 'Demo request. It reaches the shop’s account in this browser only. Call the shop to confirm.'}</Note><button className="btn">Send request</button></form>;
}
