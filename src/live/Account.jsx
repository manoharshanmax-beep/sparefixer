import { lazy, Suspense, useState } from 'react';
import { Link, NavLink, Outlet, useNavigate, useParams } from 'react-router-dom';
import { Bell, CalendarClock, Car, Heart, LifeBuoy, MapPin, MessageCircleQuestion, Package, ReceiptText, Store as Shop, Undo2, User } from 'lucide-react';
import { useStore } from '../context/Store.jsx';
import { directionsUrl } from '../services/location.js';
import { dateText } from '../services/text.js';
import { addressText } from '../components/AddressForm.jsx';
import { ROLES } from '../components/LoginDialog.jsx';
import PhotoUpload from '../components/PhotoUpload.jsx';
import { Confirm, Dialog, Empty, Field, isPhone, Loading, need, Note, Stars, useForm, useSeo } from '../components/ui.jsx';
import NotFound from '../pages/NotFound.jsx';
import { auth, call, save } from './api.js';
import { payOnline } from './Checkout.jsx';
import { Do, forVehicle, Line, Lines, rupee, Show, Status, Talk, Tell, TestNote, useLoad, when } from './parts.jsx';
import { pushReady, turnOnPush } from './push.js';
import { NewPassword } from './SignIn.jsx';
export { Addresses, SavedShops, Vehicles } from '../pages/Account.jsx';
export { Login } from '../pages/Account.jsx';
const MapView = lazy(() => import('../components/MapView.jsx'));

export function AccountLayout() {
  const { account, signOut } = useStore(), nav = useNavigate();
  const links = [['/account', User, 'Profile'], ['/account/orders', Package, 'My orders'], ['/account/bookings', CalendarClock, 'Workshop bookings'], ['/account/enquiries', MessageCircleQuestion, 'Questions to shops'], ['/account/returns', Undo2, 'Returns'], ['/account/payments', ReceiptText, 'Payments and invoices'], ['/account/vehicles', Car, 'My vehicles'], ['/account/addresses', MapPin, 'Saved addresses'], ['/account/shops', Shop, 'Saved shops'], ['/wishlist', Heart, 'Wishlist'], ['/notifications', Bell, 'Notifications'], ['/account/support', LifeBuoy, 'Help from Sparefixer']];
  return <div className="wrap page"><div className="dash"><nav className="dash-nav" aria-label="Account">{links.map(([to, I, label]) => <NavLink key={to} to={to} end><I size={17} />{label}</NavLink>)}{account && <button onClick={() => { signOut(); nav('/'); }}>Sign out</button>}</nav><Outlet /></div></div>;
}
export function Need({ children }) {
  const { account, setDialog, ready } = useStore();
  if (!ready) return <Loading />;
  return account ? children : <Empty top title="Sign in to see this" action="Sign in" onClick={() => setDialog({ name: 'login' })}>Your orders, addresses and saved things are in your account, on every device.</Empty>;
}
const page = (title, View) => function Page() { useSeo(title, '', { index: false }); return <Need><View /></Need>; };

// ---- Profile ----
export const Profile = page('My account', function ProfileForm() {
  const { account, editAccount, toast, signOut, call: ask } = useStore(), nav = useNavigate(), [end, setEnd] = useState(''), [push, setPush] = useState(false);
  const form = useForm({ name: account.name, phone: account.phone || '' }, { name: need('your name'), phone: (v) => (v ? isPhone(v) : '') });
  const check = (label, key) => <label className="check"><input type="checkbox" checked={account[key]} onChange={(e) => editAccount('', { [key]: e.target.checked }).catch(() => {})} />{label}</label>;
  return <div className="stack"><h1>Profile</h1>
    <form className="sheet form" noValidate onSubmit={async (e) => { e.preventDefault(); if (!form.check()) return; try { await editAccount('', form.values); toast('Profile saved'); } catch { /* the store has shown why */ } }}><div className="cols"><Field label="Name" name="name" form={form} autoComplete="name" /><label className="field"><span>Email</span><input value={account.email || 'Not set'} readOnly /></label><Field label="Mobile" name="phone" type="tel" form={form} autoComplete="tel" hint="Shops call this number about an order." /></div><p className="small soft">{account.roles.filter((r) => r !== 'customer').map((r) => ({ service_centre: ROLES.centre, delivery_partner: 'Delivery partner', admin: 'Administrator', super_admin: 'Super administrator' }[r] || ROLES[r])).join(', ') || 'Customer'}, since {dateText(account.at)}. Account number <span className="code">{account.id.slice(0, 8)}</span></p><button className="btn" style={{ justifySelf: 'start' }}>Save profile</button></form>
    <section className="sheet stack-s"><h2>Profile picture</h2><PhotoUpload max={1} photos={account.photo ? [account.photo] : []} onChange={([photo]) => editAccount('', { photo: photo || '' }).catch(() => {})} label="photo" /></section>
    <section className="sheet stack-s"><h2>How we tell you things</h2>{check('Email me about my orders and bookings', 'wantsEmail')}{check('Push notifications on my devices', 'wantsPush')}{pushReady() && !push && <Do className="btn line sm" run={async () => { await turnOnPush(); setPush(true); }} done="Push notifications are on for this device">Turn on push on this device</Do>}</section>
    {account.email && <NewPassword card onDone={() => toast('Password changed')} />}
    <section className="sheet stack-s"><h2>Leave</h2><div className="row"><button className="btn line sm" onClick={() => setEnd('out')}>Sign out on all devices</button><button className="btn bad sm" onClick={() => setEnd('gone')}>Delete my account</button></div></section>
    {end === 'out' && <Confirm title="Sign out on all devices?" text="Every phone and computer that uses this account has to sign in again, this one too." action="Sign out everywhere" onClose={() => setEnd('')} onYes={async () => { try { await ask('POST', '/me/sign-out-everywhere'); await signOut('global'); nav('/'); } catch { /* shown */ } }} />}
    {end === 'gone' && <Tell title="Delete your account?" as="input" label="Type “delete my account” to confirm" text="Your profile, addresses, vehicles and saved things are deleted and cannot come back. Orders and invoices stay on record without your name, because tax law asks for it." action="Delete my account" check={(v) => (v.trim().toLowerCase() === 'delete my account' ? '' : 'Type the words exactly')} onClose={() => setEnd('')} onSend={async () => { await call('DELETE', '/me', { sure: 'delete my account' }); await auth.signOut({ scope: 'local' }).catch(() => {}); await signOut(); toast('Your account is deleted'); nav('/'); }} />}</div>;
});

// ---- Orders ----
export const Orders = page('My orders', function OrderList() {
  const l = useLoad('/orders?size=100', 'order');
  return <div className="stack"><h1>My orders</h1><Show of={l}>{({ items }) => (items.length ? <Lines>{items.map((o) => <Line key={o.id}><div><Link className="link code" to={`/account/orders/${o.id}`}>{o.id}</Link><p className="small soft">{dateText(o.at)}, {o.items}</p></div><div className="row"><Status is={o.status}>{o.label}</Status><b className="num">{rupee(o.total)}</b><Link className="btn line sm" to={`/account/orders/${o.id}`}>View order</Link></div></Line>)}</Lines> : <Empty title="No orders yet" action="Look for parts" to="/parts">Orders you place are listed here.</Empty>)}</Show></div>;
});
const WAY = { delivery: ['placed', 'accepted', 'packed', 'shipped', 'out_for_delivery', 'delivered'], pickup: ['placed', 'accepted', 'packed', 'ready_for_pickup', 'delivered'] };
const STEP = { placed: 'Order placed', accepted: 'Accepted by the shop', packed: 'Packed', shipped: 'On its way', out_for_delivery: 'Out for delivery', delivered: 'Delivered', ready_for_pickup: 'Ready at the shop' };
export function OrderDetails() {
  const { id } = useParams(), l = useLoad(`/orders/${id}`, 'order delivery');
  useSeo(`Order ${id}`, '', { index: false });
  if (l.error?.status === 404) return <NotFound title="We could not find that order" text="Orders are visible only to the account that placed them." to="/account/orders" action="My orders" />;
  return <Need><Show of={l}>{(o) => <Order o={o} reload={l.reload} />}</Show></Need>;
}
const HOW = { upi: 'UPI', card: 'card', netbanking: 'net banking', wallet: 'wallet', emi: 'EMI', paylater: 'pay later' };
function Order({ o, reload }) {
  const { productById, addToCart, toast } = useStore(), nav = useNavigate(), [ask, setAsk] = useState(null);
  const again = o.parts.flatMap((p) => p.items).filter((i) => productById.has(i.offerId) || productById.has(i.productId)), cancel = o.parts.some((p) => p.canCancel), paid = o.payments.find((x) => x.status === 'captured');
  const pay = async () => { const p = await call('POST', `/orders/${o.id}/pay`); try { await payOnline(p, o.id); toast('Payment received'); } finally { reload(); } };
  return (
    <div className="stack"><div className="between"><div><h1>Order {o.id}</h1><p className="soft">Placed {dateText(o.at)}</p></div><div className="row"><Status is={o.status}>{o.label}</Status>{again.length > 0 && o.status !== 'payment_pending' && <button className="btn line sm" onClick={() => { again.forEach((i) => addToCart(productById.get(i.offerId) || productById.get(i.productId), i.qty, i.vehicle ? { ...i.vehicle, id: [i.vehicle.type, i.vehicle.make, i.vehicle.model, i.vehicle.year, i.vehicle.gen, i.vehicle.fuel, i.vehicle.engine, i.vehicle.trans, i.vehicle.variant].join('|') } : null)); nav('/cart'); }}>Buy again</button>}<button className="btn line sm" onClick={() => print()}>Print</button>{cancel && <button className="btn bad sm" onClick={() => setAsk('cancel')}>Cancel order</button>}</div></div>
      {o.test && <TestNote />}
      {o.status === 'payment_pending' && <Note kind="warn"><b>This order is waiting for your payment.</b> The parts are kept for you until {when(o.payBy)}.{o.payments[0]?.error && ` The last try did not work: ${o.payments[0].error}.`} <span style={{ display: 'block', marginTop: 10 }}><Do run={pay}>Pay {rupee(o.total)}</Do></span></Note>}
      <div className="two"><div className="stack">{o.parts.map((p) => <Part key={p.id} p={p} o={o} reload={reload} />)}</div>
        <aside className="stack"><div className="sheet"><p className="total"><span>Subtotal</span><span className="num">{rupee(o.subtotal)}</span></p>{o.discount > 0 && <p className="total"><span>Discount</span><span className="num">− {rupee(o.discount)}</span></p>}<p className="total"><span>Delivery</span><span className="num">{o.shipping ? rupee(o.shipping) : 'Free'}</span></p><p className="total big"><span>Total</span><span className="num">{rupee(o.total)}</span></p><p className="small soft">{o.payment === 'cod' ? 'Cash on delivery' : paid ? `Paid online${HOW[paid.method] ? `, ${HOW[paid.method]}` : ''}` : 'Online payment'}</p>{o.refunds.map((r, i) => <p key={i} className="total"><span>Refund, {{ pending: 'being prepared', processing: 'on its way', processed: 'done', failed: 'needs a look from us' }[r.status]}</span><span className="num">{rupee(r.amount)}</span></p>)}</div>
          <div className="sheet stack-s"><h2 className="h3">Address</h2><p className="soft">{o.address.name}<br />{addressText(o.address)}<br />{o.address.phone}</p></div>
          <div className="sheet stack-s"><h2 className="h3">What happened</h2><div className="rows">{[...o.log].reverse().map((e, i) => <p key={i} className="small" style={{ paddingBlock: 8 }}>{e.label}{e.shop && o.parts.length > 1 && `, ${e.shop}`}{e.note && `. ${e.note}`}<br /><span className="faint">{when(e.at)}</span></p>)}</div></div>
          <Link className="link small" to={`/account/support?order=${o.id}`}>Get help with this order</Link></aside></div>
      {ask && <Tell title="Cancel this order?" label="Why? (optional)" text={o.payment === 'online' && o.status !== 'payment_pending' ? 'Your money is returned to the way you paid.' : 'The shop is told at once.'} action="Cancel order" check={() => ''} onClose={() => setAsk(null)} onSend={async (reason) => { await call('POST', `/orders/${o.id}/cancel`, { reason }); toast('Order cancelled'); reload(); }} />}</div>
  );
}
function Part({ p, o, reload }) {
  const { toast } = useStore(), [ask, setAsk] = useState(null), way = WAY[p.method], done = ['return_requested', 'returned', 'refunded'].includes(p.status) ? way.length - 1 : way.indexOf(p.status === 'processing' ? 'accepted' : p.status), at = (s) => o.log.find((e) => e.status === s && (!e.shop || e.shop === p.shop.name))?.at;
  return <section className="sheet stack"><div className="between"><h2 className="h3"><Link className="link" to={`/shops/${p.shop.slug}`}>{p.shop.name}</Link></h2><Status is={p.status}>{p.label}</Status></div>
    <div className="rows">{p.items.map((i) => { const left = i.qty - i.returned; return <div key={i.id} style={{ paddingBlock: 12 }} className="stack-s"><div className="between" style={{ flexWrap: 'nowrap', alignItems: 'start' }}><span><b>{i.name}</b><br /><span className="small soft">{i.brand} <span className="code">{i.partNo}</span>, quantity {i.qty}<br />For {forVehicle(i.vehicle)}</span></span><span className="num">{rupee(i.total)}</span></div>
      {['delivered', 'return_requested', 'returned', 'refunded'].includes(p.status) && <div className="row-s" style={{ gap: 16 }}>{!i.reviewed && <button className="link small" onClick={() => setAsk({ review: i })}>Write a review</button>}{['delivered', 'return_requested'].includes(p.status) && left > 0 && i.returnable !== false && <button className="link small" onClick={() => setAsk({ back: i, left })}>Return this part</button>}</div>}
      {o.returns.filter((r) => r.itemId === i.id).map((r) => <p key={r.id} className="small soft">Return {r.ref}, quantity {r.qty}: <Status is={r.status} />{r.note && ` ${r.note}`}{['requested', 'approved'].includes(r.status) && <> <Do className="link" run={() => call('POST', `/returns/${r.id}/cancel`).then(reload)}>Keep it after all</Do></>}</p>)}</div>; })}</div>
    {p.code && <Note><b className="num" style={{ fontSize: 22, letterSpacing: '.12em' }}>{p.code}</b><br />{p.method === 'pickup' ? 'Show this code at the shop when you collect the parts.' : 'Give this code to the person who brings the parts, once you have them.'}</Note>}
    {p.delivery?.live && <Track o={o} p={p} />}
    {p.status === 'cancelled' ? <Note kind="bad">Cancelled{p.cancelReason && `: ${p.cancelReason}`}</Note> : p.status !== 'payment_pending' && <ol className="steps">{way.map((s, i) => <li key={s} className={i <= done ? 'done' : ''}><span>{STEP[s]}{i <= done && at(s) && <><br /><span className="small faint">{when(at(s))}</span></>}</span></li>)}</ol>}
    {p.status === 'ready_for_pickup' && <p>{p.shop.address}, {p.shop.city}. <a className="link" href={directionsUrl(p.shop.point)} target="_blank" rel="noopener noreferrer">Directions</a></p>}
    {p.courier && <p className="small soft">Sent with {p.courier}{p.trackingNo && <>, number <span className="code">{p.trackingNo}</span></>}{p.trackingUrl && <>. <a className="link" href={p.trackingUrl} target="_blank" rel="noopener noreferrer">Track it</a></>}</p>}
    <div className="row"><a className="btn line sm" href={`tel:${p.shop.phone}`}>Call the shop</a>{p.invoice && <Do className="btn line sm" run={() => save(`/invoices/${p.ref}`, `${p.invoice.replaceAll('/', '-')}.pdf`)}>Download invoice</Do>}</div>
    {ask?.review && <ReviewForm about={{ itemId: ask.review.id }} title={`Review ${ask.review.name}`} onClose={() => setAsk(null)} onDone={reload} />}
    {ask?.back && <ReturnForm item={ask.back} left={ask.left} onClose={() => setAsk(null)} onDone={() => { toast('Return request sent to the shop'); reload(); }} />}</section>;
}
// The partner's position, only while the parts are on the way.
function Track({ o, p }) {
  const l = useLoad(`/orders/${o.id}/where`, 'track delivery'), t = l.data?.find((x) => x.ref === p.ref);
  return <div className="stack-s"><p><b>{p.delivery.partner?.name || 'The delivery partner'}</b> has your parts.{p.delivery.partner?.phone && <> <a className="link" href={`tel:${p.delivery.partner.phone}`}>Call</a></>}</p>{t?.point ? <><div style={{ height: 320, borderRadius: 10, overflow: 'hidden' }}><Suspense fallback={<div className="map" />}><MapView center={t.point} zoom={14} me={{ ...t.point, accuracy: t.accuracy }} shops={[{ id: p.shop.id, name: p.shop.name, groups: ['parts'], point: p.shop.point }]} /></Suspense></div><p className="small faint" aria-live="polite">Position from {when(t.at)}. It stops showing once the parts are delivered.</p></> : <p className="small soft">The position shows here as soon as the partner shares it.</p>}</div>;
}
export function ReviewForm({ about, title, onClose, onDone }) {
  const form = useForm({ stars: '5', text: '' }), { toast } = useStore();
  return <Dialog title={title} onClose={onClose}><form className="form" onSubmit={async (e) => { e.preventDefault(); try { await call('POST', '/reviews', { ...about, stars: +form.values.stars, text: form.values.text.trim() }); toast('Review published'); onClose(); onDone(); } catch (err) { form.setErrors({ text: err.message }); } }}><Field label="Rating" name="stars" as="select" form={form}>{[5, 4, 3, 2, 1].map((n) => <option key={n} value={n}>{n} out of 5</option>)}</Field><Stars value={+form.values.stars} /><Field label="Your review (optional)" name="text" as="textarea" form={form} hint="Everyone can read it, with your first name." /><button className="btn">Publish review</button></form></Dialog>;
}
const WHY = ['It does not fit my vehicle', 'Wrong part sent', 'Damaged or broken', 'Does not work', 'I do not need it any more'];
function ReturnForm({ item, left, onClose, onDone }) {
  const form = useForm({ qty: String(left), reason: WHY[0], details: '' }, {}), [photos, setPhotos] = useState([]), [busy, setBusy] = useState(false);
  return <Dialog title={`Return ${item.name}`} onClose={onClose}><form className="form" onSubmit={async (e) => { e.preventDefault(); setBusy(true); try { await call('POST', '/returns', { itemId: item.id, qty: +form.values.qty, reason: form.values.reason, details: form.values.details.trim(), photos }); onClose(); onDone(); } catch (err) { form.setErrors({ details: err.message }); setBusy(false); } }}>{left > 1 && <Field label="How many?" name="qty" as="select" form={form}>{Array.from({ length: left }, (_, i) => <option key={i} value={i + 1}>{i + 1}</option>)}</Field>}<Field label="Why?" name="reason" as="select" form={form}>{WHY.map((w) => <option key={w}>{w}</option>)}</Field><Field label="Tell the shop more (optional)" name="details" as="textarea" form={form} /><PhotoUpload photos={photos} onChange={setPhotos} max={4} label="photo" /><button className="btn" disabled={busy}>Send request</button></form></Dialog>;
}

export const Returns = page('Returns', function ReturnList() {
  const l = useLoad('/me/returns', 'order');
  return <div className="stack"><h1>Returns</h1><Show of={l}>{(list) => (list.length ? <Lines>{list.map((r) => <Line key={r.id}><div><b>{r.name}</b> <span className="code soft">{r.partNo}</span><p className="small soft">{r.ref}, quantity {r.qty}, {r.shop}. {r.reason}.{r.note && ` ${r.note}`}</p><Link className="link small" to={`/account/orders/${r.orderRef}`}>Order {r.orderRef}</Link></div><div className="row"><Status is={r.status} />{r.refund && <span className="num">{rupee(r.refund.amount)}</span>}</div></Line>)}</Lines> : <Empty title="No returns">To return a part, open the order it came with.</Empty>)}</Show></div>;
});
export const Payments = page('Payments and invoices', function PaymentList() {
  const l = useLoad('/me/payments', 'order');
  return <div className="stack"><h1>Payments and invoices</h1><Show of={l}>{(list) => (list.length ? <Lines>{list.map((p, i) => <Line key={i}><div><Link className="link code" to={`/account/orders/${p.orderRef}`}>{p.orderRef}</Link><p className="small soft">{dateText(p.at)}, {p.provider === 'cod' ? 'cash on delivery' : `online${p.method ? `, ${p.method}` : ''}`}{p.test && ' (test)'}</p>{p.refunds?.map((r, j) => <p key={j} className="small soft">Refund {rupee(r.amount)}: {r.status}. {r.reason}</p>)}</div><div className="row">{p.invoices?.map((v) => <Do key={v.number} className="link small" run={() => save(`/invoices/${v.part}`, `${v.number.replaceAll('/', '-')}.pdf`)}>Invoice {v.number}</Do>)}<Status is={p.status}>{{ due: 'To pay on delivery', captured: 'Paid', collected: 'Paid', created: 'Not paid yet' }[p.status]}</Status><b className="num">{rupee(p.amount)}</b></div></Line>)}</Lines> : <Empty title="No payments yet">Payments, refunds and invoices are listed here.</Empty>)}</Show></div>;
});

// ---- Bookings, questions, help ----
export const Bookings = page('Workshop bookings', function BookingList() {
  const l = useLoad('/me/bookings', 'booking'), [ask, setAsk] = useState(null);
  return <div className="stack"><h1>Workshop bookings</h1><Show of={l}>{(list) => (list.length ? <Lines>{list.map((b) => <Line key={b.id}><div><b>{b.service}</b>, {when(b.startsAt)}<p className="small soft"><Link className="link" to={`/shops/${b.shopSlug}`}>{b.shop}</Link>, {b.shopAddress}, {b.shopCity}. {forVehicle(b.vehicle)}{b.price && `. ${rupee(b.price)}`}</p>{b.note && <p className="small">{b.note}</p>}</div><div className="row"><Status is={b.status} />{['requested', 'confirmed'].includes(b.status) && <Do className="link small" run={() => call('POST', `/bookings/${b.id}/cancelled`, {}).then(l.reload)} done="Booking cancelled">Cancel</Do>}{b.status === 'completed' && !b.reviewed && <button className="link small" onClick={() => setAsk(b)}>Write a review</button>}</div></Line>)}</Lines> : <Empty title="No bookings yet" action="Find a mechanic" to="/mechanics">Workshops that take bookings show “Book a time” on their page.</Empty>)}</Show>{ask && <ReviewForm about={{ bookingId: ask.id }} title={`Review ${ask.shop}`} onClose={() => setAsk(null)} onDone={l.reload} />}</div>;
});
export const Enquiries = page('Questions to shops', function QuestionList() {
  const l = useLoad('/me/enquiries', 'enquiry');
  return <div className="stack"><h1>Questions to shops</h1><Show of={l}>{(list) => (list.length ? list.map((e) => <section key={e.id} className="sheet stack-s"><div className="between"><h2 className="h3">{e.part ? <Link className="link" to={`/product/x--${e.productId}`}>{e.part} {e.partNo}</Link> : 'Question'}</h2><Status is={e.status} /></div><p className="small soft">{e.shop ? <Link className="link" to={`/shops/${e.shopSlug}`}>{e.shop}</Link> : 'Sparefixer'}, {forVehicle(e.vehicle)}</p><Talk messages={e.messages} mine={(m) => !m.fromShop} names={(m) => (m.fromShop ? e.shop || 'Sparefixer' : 'You')} closed={e.status === 'closed'} onSend={(text) => call('POST', `/enquiries/${e.id}/messages`, { text }).then(l.reload)} /></section>) : <Empty title="No questions yet" action="Look for parts" to="/parts">Ask a shop for a price or whether a part is in stock, and the answer comes here.</Empty>)}</Show></div>;
});
export const Support = page('Help from Sparefixer', function TicketList() {
  const l = useLoad('/me/tickets', 'ticket'), order = new URLSearchParams(location.search).get('order') || '', { toast } = useStore();
  const form = useForm({ kind: 'support', subject: order ? `Order ${order}` : '', text: '' }, { subject: need('what it is about'), text: need('what happened') });
  return <div className="stack"><h1>Help from Sparefixer</h1><form className="sheet form" noValidate onSubmit={async (e) => { e.preventDefault(); if (!form.check()) return; try { await call('POST', '/tickets', { ...form.values, ...(order && { orderRef: order }) }); form.setValues({ kind: 'support', subject: '', text: '' }); toast('Sent. The answer comes here and by email.'); l.reload(); } catch (err) { form.setErrors({ text: err.message }); } }}><div className="cols"><Field label="What is it?" name="kind" as="select" form={form}><option value="support">A question</option><option value="complaint">A complaint</option></Field><Field label="About" name="subject" form={form} /></div><Field label="Tell us more" name="text" as="textarea" form={form} /><button className="btn" style={{ justifySelf: 'start' }}>Send</button></form>
    <Show of={l}>{(list) => list.map((t) => <section key={t.id} className="sheet stack-s"><div className="between"><h2 className="h3">{t.subject}</h2><Status is={t.status}>{{ open: 'With Sparefixer', waiting: 'Answered', closed: 'Closed' }[t.status]}</Status></div><p className="small faint">{t.ref}{t.orderRef && `, order ${t.orderRef}`}</p><Talk messages={t.messages} mine={(m) => !m.fromTeam} names={(m) => (m.fromTeam ? 'Sparefixer' : 'You')} closed={t.status === 'closed'} onSend={(text) => call('POST', `/tickets/${t.id}/messages`, { text }).then(l.reload)} /></section>)}</Show></div>;
});
export const Notifications = page('Notifications', function NoticeList() {
  const { put, loadMe } = useStore(), l = useLoad('/me/notices', 'notice');
  const all = async () => { await call('POST', '/me/notices/read', {}); await l.reload(); loadMe(); };
  return <div className="wrap page"><div className="stack" style={{ maxWidth: 760 }}><Show of={l}>{(list) => <><div className="between"><h1>Notifications</h1>{list.some((n) => !n.read) && <button className="link" onClick={all}>Mark all as read</button>}</div>{list.length ? <Lines>{list.map((n) => <Line key={n.id}><div><p style={{ fontWeight: n.read ? 400 : 620 }}>{n.text}</p><span className="small faint">{when(n.at)}</span></div>{n.link && <Link className="btn line sm" to={n.link} onClick={() => !n.read && put('notices', { ...n, read: true })}>Open</Link>}</Line>)}</Lines> : <Empty title="No notifications">News about orders, bookings and answers appears here.</Empty>}</>}</Show></div></div>;
});
