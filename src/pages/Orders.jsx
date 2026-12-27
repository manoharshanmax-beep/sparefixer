// My orders, one order, tracking, cancelling, returns and refunds. The same pages for the marketplace server and the demo store.
import { lazy, Suspense, useEffect, useState } from 'react';
import { Link, Navigate, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useStore } from '../context/Store.jsx';
import { productPath } from '../services/catalogue.js';
import { withId } from '../services/fitment.js';
import { directionsUrl, distanceText } from '../services/location.js';
import { dateText } from '../services/text.js';
import { AddressLines } from '../components/AddressForm.jsx';
import { cancelReason, REASONS, RETURN_REASONS as WHY_RETURN } from '../data/delivery.js';
import PhotoUpload from '../components/PhotoUpload.jsx';
import { Dialog, Empty, Field, Loading, need, Note, ProductPhoto, Stars, useForm, useSeo } from '../components/ui.jsx';
import { Do, forVehicle, Invoice, owed, rupee, Show, Status, Tabs, TestNote, useLoad, when } from '../live/parts.jsx';
import { NeedAccount } from './Account.jsx';
import { dayText, paidText } from './Checkout.jsx';
import NotFound from './NotFound.jsx';
const MapView = lazy(() => import('../components/MapView.jsx'));

const HOW = { upi: 'UPI', card: 'card', netbanking: 'net banking', wallet: 'wallet', emi: 'EMI', paylater: 'pay later' };
const AFTER = ['delivered', 'return_requested', 'returned', 'refunded'], GONE = ['cancelled', 'payment_pending'];
const Photo = ({ i, size = 72 }) => { const { productById } = useStore(), p = productById.get(i.offerId) || productById.get(i.productId); return p ? <Link className="photo" style={{ width: size, height: size, flex: 'none', borderRadius: 10, background: 'var(--stage)' }} to={productPath(p)} tabIndex={-1} aria-hidden="true"><ProductPhoto product={p} /></Link> : null; };
const canReturn = (p) => (p.returnUntil ? p.items.filter((i) => i.returnable !== false && i.qty > i.returned) : []);
const help = (live, id) => (live ? `/account/support?order=${id}` : '/contact');
function useAgain() {
  const { productById, addToCart } = useStore(), nav = useNavigate(), of = (i) => productById.get(i.offerId) || productById.get(i.productId);
  return { can: (o) => o.parts.some((p) => p.items.some((i) => of(i) && (i.vehicle || of(i).universal))), go: async (o) => { for (const i of o.parts.flatMap((p) => p.items)) if (of(i)) await addToCart(of(i), i.qty, withId(i.vehicle)); nav('/cart'); } };
}

// ---- The list ----
const SHOWS = [['', 'All orders'], ['pending', 'Pending'], ['confirmed', 'Confirmed'], ['processing', 'Processing'], ['shipped', 'Shipped'], ['out_for_delivery', 'Out for delivery'], ['delivered', 'Delivered'], ['cancelled', 'Cancelled'], ['returned', 'Returned'], ['refunded', 'Refunded']];
export function Orders() {
  const { account } = useStore(), [q, setQ] = useSearchParams(), show = q.get('show') || '', [size, setSize] = useState(20), l = useLoad(account ? `/orders?size=${size}${show ? `&show=${show}` : ''}` : null, 'order');
  useSeo('My orders', '', { index: false });
  return <NeedAccount><div className="stack"><h1>My orders</h1><TestNote /><Tabs label="Show" at={show} set={(k) => { setSize(20); setQ(k ? { show: k } : {}, { replace: true }); }} list={SHOWS} />
    <Show of={l}>{({ items, total }) => (items.length ? <>{items.map((o) => <OrderCard key={o.id} o={o} reload={l.reload} />)}{total > items.length && size < 100 && <button className="btn line" style={{ justifySelf: 'start' }} onClick={() => setSize(Math.min(100, size + 20))}>Show more</button>}</> : show ? <p className="soft">No orders here.</p> : <Empty title="No orders yet" action="Look for parts" to="/parts">Orders you place are listed here.</Empty>)}</Show></div></NeedAccount>;
}
function OrderCard({ o, reload }) {
  const { live } = useStore(), again = useAgain(), [review, setReview] = useState(null), back = o.parts.flatMap(canReturn), first = o.parts.find((p) => p.expected && !AFTER.includes(p.status) && p.status !== 'cancelled');
  return <section className="sheet stack-s"><div className="between"><span><Link className="link code" to={`/account/orders/${o.id}`}>{o.id}</Link> <span className="small soft">{dateText(o.at)}</span></span><span className="row"><Status is={o.status}>{o.label}</Status><b className="num">{owed(o.total, o.open)}</b></span></div>
    <div className="rows">{o.parts.flatMap((p) => p.items.map((i) => <div key={i.id} className="row" style={{ paddingBlock: 12, flexWrap: 'nowrap', alignItems: 'start', gap: 14 }}><Photo i={i} /><div style={{ minWidth: 0 }}><b>{i.name}</b> <span className="small soft">× {i.qty}</span><p className="small soft">{i.brand} <span className="code">{i.partNo}</span>, for {i.vehicle ? forVehicle(i.vehicle) : 'any vehicle'}<br />Sold by {p.shop.name}{o.parts.length > 1 && `. ${p.label}`}</p>{AFTER.includes(p.status) && !i.reviewed && <button className="link small" onClick={() => setReview(i)}>Rate and review</button>}</div></div>))}</div>
    <p className="small soft">{o.payment === 'cod' ? 'Cash on delivery' : 'Online payment'}: {paidText(o).toLowerCase()}.{first && ` Expected by ${dayText(first.expected)}.`}</p>
    <div className="row"><Link className="btn line sm" to={`/account/orders/${o.id}`}>View details</Link>{o.status === 'payment_pending' && <Link className="btn sm" to={`/checkout/payment?order=${o.id}`}>Pay {rupee(o.total)}</Link>}{!GONE.includes(o.status) && !AFTER.includes(o.status) && <Link className="btn sm" to={`/track-order/${o.id}`}>Track order</Link>}{back.length > 0 && <Link className="btn line sm" to={`/orders/${o.id}/return`}>Return product</Link>}{o.parts.map((p) => <Invoice key={p.id} p={p} />)}{again.can(o) && o.status !== 'payment_pending' && <button className="btn line sm" onClick={() => again.go(o)}>Buy again</button>}{o.parts.some((p) => p.canCancel) && <Link className="link small" to={`/orders/${o.id}/cancel`}>Cancel order</Link>}<Link className="link small" to={help(live, o.id)}>Contact support</Link></div>
    {review && <ReviewForm about={{ itemId: review.id }} title={`Review ${review.name}`} onClose={() => setReview(null)} onDone={reload} />}</section>;
}

// ---- One order. Every page below loads it the same way. ----
const page = (title, news, View, wrap = true) => function OrderPage() {
  const { id: a, orderId } = useParams(), id = a || orderId, { account, ready, catalogue } = useStore(), l = useLoad(account ? `/orders/${id}` : null, news);
  useSeo(`${title} ${id}`, '', { index: false });
  if (l.error?.status === 404) return <NotFound title="We could not find that order" text="Orders are visible only to the account that placed them." to="/account/orders" action="My orders" />;
  const body = <NeedAccount>{catalogue.loading || !ready ? <Loading /> : <Show of={l}>{(o) => <View o={o} reload={l.reload} />}</Show>}</NeedAccount>;
  return wrap ? <div className="wrap page"><div className="stack">{body}</div></div> : body;
};
const Head = ({ title, o }) => <div><nav className="small soft row-s" aria-label="Breadcrumb"><Link className="link" to="/account/orders">My orders</Link>/<Link className="link code" to={`/account/orders/${o.id}`}>{o.id}</Link></nav><h1 style={{ marginTop: 6 }}>{title}</h1></div>;
const Money = ({ o }) => <div className="sheet"><p className="total"><span>Subtotal</span><span className="num">{owed(o.subtotal, o.open)}</span></p>{o.discount > 0 && <p className="total"><span>Discount</span><span className="num">− {rupee(o.discount)}</span></p>}<p className="total"><span>Delivery</span><span className="num">{o.shippingNote || (o.shipping ? rupee(o.shipping) : 'Free')}</span></p><p className="total big"><span>Total</span><span className="num">{owed(o.total, o.open)}</span></p><p className="small soft">{o.payment === 'cod' ? 'Cash on delivery' : `Online payment${HOW[o.payments.find((x) => x.status === 'captured')?.method] ? `, ${HOW[o.payments.find((x) => x.status === 'captured').method]}` : ''}`}: {paidText(o).toLowerCase()}</p>{o.refunds.map((r) => <p key={r.id} className="total"><span>Refund, {REFUND[r.status]}</span><span className="num">{rupee(r.amount)}</span></p>)}{o.refunds.length > 0 && <Link className="link small" to={`/orders/${o.id}/refund`}>Follow the refund</Link>}</div>;
const REFUND = { pending: 'being prepared', processing: 'on its way', processed: 'paid back', failed: 'needs a look from us' };

export const OrderDetails = page('Order', 'order delivery', function Order({ o, reload }) {
  const { live } = useStore(), again = useAgain(), back = o.parts.flatMap(canReturn);
  return <div className="stack"><div className="between"><div><h1>Order {o.id}</h1><p className="soft">Placed {dateText(o.at)}</p></div><Status is={o.status}>{o.label}</Status></div>
    <div className="row">{!GONE.includes(o.status) && <Link className="btn sm" to={`/track-order/${o.id}`}>Track order</Link>}{again.can(o) && o.status !== 'payment_pending' && <button className="btn line sm" onClick={() => again.go(o)}>Buy again</button>}{back.length > 0 && <Link className="btn line sm" to={`/orders/${o.id}/return`}>Return product</Link>}<button className="btn line sm" onClick={() => print()}>Print</button>{o.parts.some((p) => p.canCancel) && <Link className="btn bad sm" to={`/orders/${o.id}/cancel`}>Cancel order</Link>}<Link className="link small" to={help(live, o.id)}>Contact support</Link></div>
    {o.test && <TestNote />}
    {o.status === 'payment_pending' && <Note kind="warn"><b>This order is waiting for your payment.</b> The parts are kept for you until {when(o.payBy)}.{o.payments[0]?.error && ` The last try did not work: ${o.payments[0].error}.`}<span style={{ display: 'block', marginTop: 10 }}><Link className="btn sm" to={`/checkout/payment?order=${o.id}`}>Pay {rupee(o.total)}</Link></span></Note>}
    <div className="two"><div className="stack">{o.parts.map((p) => <Part key={p.id} p={p} o={o} reload={reload} />)}</div>
      <aside className="stack"><Money o={o} /><div className="sheet stack-s"><h2 className="h3">Address</h2><AddressLines a={o.address} />{o.note && <p className="small soft">Your note: {o.note}</p>}</div>
        <div className="sheet stack-s"><h2 className="h3">What happened</h2><div className="rows">{[...o.log].reverse().map((e, i) => <p key={i} className="small" style={{ paddingBlock: 8 }}>{e.label}{e.shop && o.parts.length > 1 && `, ${e.shop}`}{e.note && `. ${e.note}`}<br /><span className="faint">{when(e.at)}</span></p>)}</div></div></aside></div></div>;
}, false);
function Part({ p, o, reload }) {
  const { server } = useStore(), [review, setReview] = useState(null);
  return <section className="sheet stack"><div className="between"><h2 className="h3">{p.shop.slug ? <Link className="link" to={`/shops/${p.shop.slug}`}>{p.shop.name}</Link> : p.shop.name}</h2><Status is={p.status}>{p.label}</Status></div>
    <div className="rows">{p.items.map((i) => <div key={i.id} style={{ paddingBlock: 12 }} className="stack-s"><div className="row" style={{ flexWrap: 'nowrap', alignItems: 'start', gap: 14 }}><Photo i={i} /><span style={{ flex: 1, minWidth: 0 }}><b>{i.name}</b><br /><span className="small soft">{i.brand} <span className="code">{i.partNo}</span>, quantity {i.qty}<br />For {i.vehicle ? forVehicle(i.vehicle) : 'any vehicle'}</span></span><span className="num">{i.total ? rupee(i.total) : 'By phone'}</span></div>
      {AFTER.includes(p.status) && <div className="row-s" style={{ gap: 16 }}>{!i.reviewed && <button className="link small" onClick={() => setReview(i)}>Rate and review</button>}{canReturn(p).includes(i) && <Link className="link small" to={`/orders/${o.id}/return?item=${i.id}`}>Return this part</Link>}</div>}
      {o.returns.filter((r) => r.itemId === i.id).map((r) => <p key={r.id} className="small soft">{r.want === 'replacement' ? 'Replacement' : 'Return'} {r.ref}, quantity {r.qty}: <Status is={r.status} />{r.note && ` ${r.note}`} <Link className="link" to={`/orders/${o.id}/refund`}>Follow it</Link>{['requested', 'approved'].includes(r.status) && <> <Do className="link" run={() => server('POST', `/returns/${r.id}/cancel`).then(reload)}>Keep it after all</Do></>}</p>)}</div>)}</div>
    <Code p={p} />{p.status === 'cancelled' && <Note kind="bad">Cancelled{p.cancelReason && `: ${p.cancelReason}`}</Note>}
    <p className="small soft">{p.method === 'pickup' ? <>Pick up at {p.shop.address}, {p.shop.city}.{p.shop.point && <> <a className="link" href={directionsUrl(p.shop.point)} target="_blank" rel="noopener noreferrer">Directions</a></>}</> : AFTER.includes(p.status) ? `Delivered${p.deliveredAt ? ` ${when(p.deliveredAt)}` : ''}` : p.expected ? <>Expected by <b>{dayText(p.expected)}</b></> : !GONE.includes(p.status) && 'The delivery date comes from the shop.'}{p.returnUntil && `. You can return it until ${dateText(p.returnUntil)}.`}</p>
    <div className="row">{p.shop.phone && <a className="btn line sm" href={`tel:${p.shop.phone}`}>Call the shop</a>}<Invoice p={p} /></div>
    {review && <ReviewForm about={{ itemId: review.id }} title={`Review ${review.name}`} onClose={() => setReview(null)} onDone={reload} />}</section>;
}
const Code = ({ p }) => p.code && <Note><b className="num" style={{ fontSize: 22, letterSpacing: '.12em' }}>{p.code}</b><br />{p.method === 'pickup' ? 'Show this code at the shop when you collect the parts.' : 'Give this code to the person who brings the parts, once you have them.'}</Note>;
export function ReviewForm({ about, title, onClose, onDone }) {
  const form = useForm({ stars: '5', text: '' }), { toast, server } = useStore();
  return <Dialog title={title} onClose={onClose}><form className="form" onSubmit={async (e) => { e.preventDefault(); try { await server('POST', '/reviews', { ...about, stars: +form.values.stars, text: form.values.text.trim() }); toast('Review published'); onClose(); onDone(); } catch (err) { form.setErrors({ text: err.message }); } }}><Field label="Rating" name="stars" as="select" form={form}>{[5, 4, 3, 2, 1].map((n) => <option key={n} value={n}>{n} out of 5</option>)}</Field><Stars value={+form.values.stars} /><Field label="Your review (optional)" name="text" as="textarea" form={form} hint="Everyone can read it, with your first name." /><button className="btn">Publish review</button></form></Dialog>;
}

// ---- Tracking. Only what really happened: no step is shown as done, and no position is drawn, without a record of it. ----
const WAY = { delivery: ['placed', 'accepted', 'processing', 'packed', 'shipped', 'out_for_delivery', 'delivered'], pickup: ['placed', 'accepted', 'processing', 'packed', 'ready_for_pickup', 'delivered'] };
const STEP = { placed: 'Order placed', accepted: 'Order confirmed', processing: 'Processing', packed: 'Packed', shipped: 'Shipped', out_for_delivery: 'Out for delivery', delivered: 'Delivered', ready_for_pickup: 'Ready at the shop' };
export const Track = page('Track order', 'order delivery', function TrackOrder({ o }) {
  const { live, online } = useStore();
  if (o.status === 'payment_pending') return <Navigate to={`/checkout/payment?order=${o.id}`} replace />;
  return <><Head title="Track order" o={o} />{o.test && <TestNote />}{o.parts.map((p) => <TrackPart key={p.id} o={o} p={p} />)}<div className="row"><Link className="btn line" to={`/account/orders/${o.id}`}>View order</Link>{o.parts.some((p) => p.canCancel) && <Link className="link" to={`/orders/${o.id}/cancel`}>Cancel order</Link>}<Link className="link" to={help(live, o.id)}>Contact support</Link></div>{online && !live && <p className="small faint">This page updates by itself.</p>}{o.demo && !live && !online && <p className="small faint">To move this demo order along, open <Link className="link" to="/admin/orders">Orders in the admin demo</Link>.</p>}</>;
});
function TrackPart({ o, p }) {
  const way = WAY[p.method], done = AFTER.includes(p.status) ? way.length - 1 : way.indexOf(p.status), at = (s) => o.log.find((e) => e.status === s && (!e.shop || e.shop === p.shop.name))?.at;
  return <section className="sheet stack"><div className="between"><div><h2 className="h3">{p.items.map((i) => i.name + (i.qty > 1 ? ` × ${i.qty}` : '')).join(', ')}</h2><p className="small soft">From {p.shop.name}{p.shop.city && `, ${p.shop.city}`}</p></div><Status is={p.status}>{p.label}</Status></div>
    <div className="track"><div className="stack">{p.status === 'cancelled' ? <Note kind="bad">Cancelled{p.cancelReason && `: ${p.cancelReason}`}</Note> : <ol className="steps walk">{way.map((s, i) => <li key={s} className={`${i <= done ? 'done' : ''} ${i === done && i < way.length - 1 ? 'now' : ''}`} style={{ '--i': i }}><span>{STEP[s]}{at(s) ? <><br /><span className="small faint">{when(at(s))}</span></> : i === done + 1 && <><br /><span className="small faint">Next</span></>}</span></li>)}</ol>}</div>
      <div className="stack">{!AFTER.includes(p.status) && p.status !== 'cancelled' && <p>{p.method === 'pickup' ? 'You pick this up at the shop.' : p.expected ? <>Expected by <b>{dayText(p.expected)}</b></> : 'The shop has not given a delivery date yet.'}</p>}<Code p={p} />
        {p.courier && <p>Sent with <b>{p.courier}</b>{p.trackingNo && <>, tracking number <span className="code">{p.trackingNo}</span></>}{p.trackingUrl && <>. <a className="link" href={p.trackingUrl} target="_blank" rel="noopener noreferrer">Open the courier’s page</a></>}</p>}
        {p.delivery?.partner && <p>Delivery partner: <b>{p.delivery.partner.name}</b>{p.delivery.partner.phone && <> <a className="btn line sm" href={`tel:${p.delivery.partner.phone}`}>Call</a></>}</p>}
        {p.shop.point && <TrackMap o={o} p={p} />}</div></div></section>;
}
// The shop, your address, and the partner's own position while the parts are on the way.
function TrackMap({ o, p }) {
  const { server } = useStore(), moving = p.delivery?.live, l = useLoad(moving ? `/orders/${o.id}/where` : null, 'track delivery'), t = moving && l.data?.find((x) => x.ref === p.ref), here = t?.point, home = p.method === 'delivery' ? o.address.point : null, [route, setRoute] = useState(null);
  const from = here ? [here.lat, here.lng].map((n) => n.toFixed(3)).join() : ''; // asked again after about 100 metres
  useEffect(() => { if (!from || !home) return setRoute(null); let on = true; server('GET', `/directions?from=${encodeURIComponent(JSON.stringify({ lat: here.lat, lng: here.lng }))}&to=${encodeURIComponent(JSON.stringify({ lat: home.lat, lng: home.lng }))}`).then((r) => on && setRoute(r), () => on && setRoute(null)); return () => { on = false; }; }, [from]); // eslint-disable-line
  return <div className="stack-s"><div style={{ height: 320, borderRadius: 10, overflow: 'hidden' }}><Suspense fallback={<div className="map" />}><MapView center={here || p.shop.point} zoom={14} me={here ? { ...here, accuracy: t.accuracy } : null} pin={home || undefined} route={route} shops={[{ id: p.shop.id, name: p.shop.name, groups: ['parts'], point: p.shop.point }]} /></Suspense></div>
    <p className="small faint" aria-live="polite">{here ? <>{route && <b>About {route.minutes} minutes away by road, {distanceText(route.metres)}. </b>}Position from {when(t.at)}. It stops showing once the parts are delivered.</> : moving ? 'The partner’s position shows here as soon as the partner shares it.' : `The marker shows ${p.shop.name}. A position shows here only while a delivery partner is on the way to you.`}</p></div>;
}

// ---- Cancel ----
const Reasons = ({ title = 'Why?', list, at, set }) => <fieldset className="stack-s"><legend className="legend" style={{ marginBottom: 8 }}>{title}</legend>{list.map((r) => <label key={r} className="pick"><input type="radio" name="reason" checked={at === r} onChange={() => set(r)} /><span>{r}</span></label>)}</fieldset>;
export const Cancel = page('Cancel order', 'order', function CancelOrder({ o }) {
  const { server, toast, loadMe } = useStore(), nav = useNavigate(), open = o.parts.filter((p) => p.canCancel), [off, setOff] = useState([]), [why, setWhy] = useState(''), [more, setMore] = useState(''), [busy, setBusy] = useState(false), [problem, setProblem] = useState('');
  if (!open.length) return <><Head title="Cancel order" o={o} /><Empty title={o.status === 'cancelled' ? 'This order is cancelled' : 'This order can no longer be cancelled'} action="View order" to={`/account/orders/${o.id}`}>{o.status === 'cancelled' ? 'Nothing more is needed from you.' : 'It has already been sent. You can return a part after it is delivered.'}</Empty></>;
  const chosen = open.filter((p) => !off.includes(p.ref)), several = open.length > 1 && o.status !== 'payment_pending';
  // The text goes along only with “Other reason”, also when something was typed before another reason was chosen.
  const other = why === REASONS.at(-1), send = async (e) => { e.preventDefault(); const { error } = cancelReason(why, more); if (error) return setProblem(error); setBusy(true); setProblem(''); try { await server('POST', `/orders/${o.id}/cancel`, { reason: why, ...(other && { text: more.trim() }), ...(several && { parts: chosen.map((p) => p.ref) }) }); loadMe().catch(() => {}); toast('Order cancelled'); nav(`/account/orders/${o.id}`, { replace: true }); } catch (err) { setProblem(err.message); setBusy(false); } };
  return <form className="stack" style={{ maxWidth: 680 }} noValidate onSubmit={send}><Head title="Cancel order" o={o} />
    <section className="sheet stack-s"><h2 className="h3">{several ? 'What do you want to cancel?' : 'You are cancelling'}</h2>{open.map((p) => { const names = p.items.map((i) => `${i.name} × ${i.qty}`).join(', '); return several ? <label key={p.id} className="pick"><input type="checkbox" checked={!off.includes(p.ref)} onChange={(e) => setOff(e.target.checked ? off.filter((r) => r !== p.ref) : [...off, p.ref])} /><span><b>{names}</b><br /><span className="small soft">{p.shop.name}, {rupee(p.total)}</span></span></label> : <p key={p.id}>{names}<br /><span className="small soft">{p.shop.name}</span></p>; })}</section>
    <section className="sheet stack"><Reasons title="Why would you like to cancel this order?" list={REASONS} at={why} set={(r) => { setWhy(r); setProblem(''); }} />{other && <label className="field"><span>Your reason</span><textarea rows={3} maxLength={500} required value={more} onChange={(e) => { setMore(e.target.value); setProblem(''); }} placeholder="Please tell us why you are cancelling this order." /></label>}</section>
    <Note>{o.payment === 'online' && o.status !== 'payment_pending' ? 'We ask Razorpay to send your money back to the way you paid. Banks usually need 5 to 7 working days. This order shows it as paid back only once Razorpay has confirmed it.' : 'You have not paid anything for these parts, so there is nothing to pay back.'}</Note>{problem && <Note kind="bad">{problem}</Note>}
    <div className="row"><button className="btn bad" disabled={busy || !chosen.length}>{busy ? 'Cancelling' : 'Confirm cancellation'}</button><Link className="btn line" to={`/account/orders/${o.id}`}>Keep my order</Link></div></form>;
});

// ---- Return ----
export const Return = page('Return', 'order', function ReturnOrder({ o }) {
  const { server, toast, live } = useStore(), nav = useNavigate(), [q] = useSearchParams(), list = o.parts.flatMap((p) => canReturn(p).map((i) => ({ ...i, p }))), [id, setId] = useState(q.get('item') || ''), i = list.find((x) => x.id === id) || (list.length === 1 ? list[0] : null), [photos, setPhotos] = useState([]), [why, setWhy] = useState(''), [want, setWant] = useState('refund'), [busy, setBusy] = useState(false);
  const form = useForm({ qty: '1', details: '' }, { details: (v) => (why && why !== WHY_RETURN[4] ? need('what is wrong')(v) : '') }), [problem, setProblem] = useState('');
  if (!list.length) return <><Head title="Return a product" o={o} /><Empty title={live || o.returnDays ? 'Nothing to return in this order' : 'Returns go through the shop'} action="View order" to={`/account/orders/${o.id}`}>{!live && !o.returnDays ? 'Call the shop about a part that is wrong or damaged. Its number is in your order.' : o.parts.some((p) => AFTER.includes(p.status)) ? `The ${o.returnDays} days for a return are over, the shop does not take these parts back, or a return is already open.` : 'A part can be returned after it is delivered.'}</Empty>{o.returns.length > 0 && <Link className="link" to={`/orders/${o.id}/refund`}>See your open returns</Link>}</>;
  const send = async (e) => { e.preventDefault(); if (!i) return setProblem('Choose the part.'); if (!why) return setProblem('Choose a reason.'); if (!form.check()) return; setBusy(true); try { await server('POST', '/returns', { itemId: i.id, qty: +form.values.qty, reason: why, details: form.values.details.trim(), photos, want }); toast('Request sent to the shop'); nav(`/orders/${o.id}/refund`, { replace: true }); } catch (err) { setProblem(err.message); setBusy(false); } };
  return <form className="stack" style={{ maxWidth: 680 }} noValidate onSubmit={send}><Head title="Return a product" o={o} />
    <section className="sheet stack-s"><h2 className="h3">Which part?</h2>{list.map((x) => <label key={x.id} className="pick"><input type="radio" name="item" checked={i?.id === x.id} onChange={() => { setId(x.id); form.set('qty', '1'); setProblem(''); }} /><span><b>{x.name}</b> <span className="code soft">{x.partNo}</span><br /><span className="small soft">{x.p.shop.name}. Return until {dateText(x.p.returnUntil)}</span></span></label>)}{i && i.qty - i.returned > 1 && <Field label="How many?" name="qty" as="select" form={form}>{Array.from({ length: i.qty - i.returned }, (_, n) => <option key={n} value={n + 1}>{n + 1}</option>)}</Field>}</section>
    <section className="sheet stack"><Reasons list={WHY_RETURN} at={why} set={(r) => { setWhy(r); setProblem(''); }} /><Field label={why === WHY_RETURN[4] ? 'Tell the shop more (optional)' : 'What is wrong?'} name="details" as="textarea" form={form} />{live && <div className="stack-s"><span className="legend">Photos of the part and its box</span><PhotoUpload photos={photos} onChange={setPhotos} max={4} label="photo" /></div>}</section>
    <section className="sheet stack-s"><h2 className="h3">What do you want?</h2><label className="pick"><input type="radio" name="want" checked={want === 'refund'} onChange={() => setWant('refund')} /><span><b>My money back</b><br /><span className="small soft">{i && `${rupee(Math.floor(((i.total * 100) / i.qty) * +form.values.qty) / 100)} after the shop has the part back.`}</span></span></label><label className="pick"><input type="radio" name="want" checked={want === 'replacement'} onChange={() => setWant('replacement')} /><span><b>The same part again</b><br /><span className="small soft">If the shop has none left, you get your money back.</span></span></label></section>
    {problem && <Note kind="bad">{problem}</Note>}<div className="row"><button className="btn" disabled={busy}>{busy ? 'Sending' : 'Send request'}</button><Link className="btn line" to={`/account/orders/${o.id}`}>Keep it</Link></div></form>;
});

// ---- Returns and refunds of one order ----
const BACK = { refund: ['requested', 'approved', 'received', 'refunded'], replacement: ['requested', 'approved', 'received', 'replaced'] }, BACK_TEXT = { requested: 'You asked the shop', approved: 'The shop accepted it', received: 'The shop has the part back', refunded: 'Money paid back', replaced: 'Replacement sent' };
const PAID = ['pending', 'processing', 'processed'], PAID_TEXT = { pending: 'Being prepared', processing: 'Sent to your bank', processed: 'Paid back' };
const Line = ({ steps, at, text }) => <ol className="steps walk">{steps.map((s, n) => <li key={s} className={n <= at ? 'done' : ''} style={{ '--i': n }}><span>{text[s]}</span></li>)}</ol>;
export const Refund = page('Returns and refunds', 'order', function RefundStatus({ o, reload }) {
  const { live, server } = useStore(), items = o.parts.flatMap((p) => p.items), back = o.parts.flatMap(canReturn);
  return <><Head title="Returns and refunds" o={o} />{!o.returns.length && !o.refunds.length && <Empty title="No return or refund for this order" action="View order" to={`/account/orders/${o.id}`}>{o.payment === 'cod' && !o.paid ? 'You have not paid anything for this order, so there is nothing to pay back.' : 'When you return a part or cancel a paid order, you follow your money here.'}</Empty>}
    {o.returns.map((r) => { const i = items.find((x) => x.id === r.itemId), steps = BACK[{ refunded: 'refund', replaced: 'replacement' }[r.status] || r.want]; // a shop that has none left pays back instead
       return <section key={r.id} className="sheet stack"><div className="between"><div><h2 className="h3">{i?.name} × {r.qty}</h2><p className="small soft">{r.want === 'replacement' ? 'Replacement' : 'Return'} {r.ref}, {dateText(r.at)}. {r.reason}.</p></div><Status is={r.status} /></div>
      {['rejected', 'cancelled'].includes(r.status) ? <Note kind={r.status === 'rejected' ? 'bad' : ''}>{r.status === 'rejected' ? `The shop refused it: ${r.note}` : 'You kept the part.'}</Note> : <Line steps={steps} at={steps.indexOf(r.status)} text={BACK_TEXT} />}
      {r.status === 'approved' && <Note><b>{r.collect ? 'The part is picked up from you' : 'Bring or send the part to the shop'}</b>{r.collect && r.collectOn && ` on ${dayText(r.collectOn)}`}{r.collect && r.sentWith && ` by ${r.sentWith}`}. {r.note}</Note>}{r.status === 'replaced' && (r.sentWith || r.note) && <Note>{r.sentWith && `Sent with ${r.sentWith}. `}{r.note}</Note>}
      {['requested', 'approved'].includes(r.status) && <Do className="link small" run={() => server('POST', `/returns/${r.id}/cancel`).then(reload)} done="Return cancelled">Keep the part after all</Do>}</section>; })}
    {o.refunds.map((r) => <section key={r.id} className="sheet stack"><div className="between"><div><h2 className="h3">{rupee(r.amount)}</h2><p className="small soft">{r.reason}, {dateText(r.asked)}. {r.how === 'cash' ? 'Sparefixer pays cash orders back by hand and calls you.' : r.how === 'hand' ? 'Paid back by the shop.' : `Back to your ${HOW[r.how] || 'payment'}.`}</p></div><Status is={r.status}>{PAID_TEXT[r.status] || 'Needs a look from us'}</Status></div>{r.status === 'failed' ? <Note kind="bad">The bank refused this refund. We are looking at it and will contact you.</Note> : r.how !== 'hand' && <Line steps={PAID} at={PAID.indexOf(r.status)} text={PAID_TEXT} />}{r.reference && <p className="small soft">Reference <span className="code">{r.reference}</span></p>}</section>)}
    <div className="row">{back.length > 0 && <Link className="btn line" to={`/orders/${o.id}/return`}>Return another part</Link>}<Link className="link" to={help(live, o.id)}>Contact support</Link></div></>;
});
