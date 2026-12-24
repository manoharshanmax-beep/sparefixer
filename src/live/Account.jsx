import { useState } from 'react';
import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom';
import { Bell, CalendarClock, Car, Heart, LifeBuoy, MapPin, MessageCircleQuestion, Package, ReceiptText, Store as Shop, Undo2, User } from 'lucide-react';
import { useStore } from '../context/Store.jsx';
import { dateText } from '../services/text.js';
import { ROLES } from '../components/LoginDialog.jsx';
import PhotoUpload from '../components/PhotoUpload.jsx';
import { Confirm, Empty, Field, isPhone, need, useForm, useSeo } from '../components/ui.jsx';
import { NeedAccount as Need } from '../pages/Account.jsx';
import { ReviewForm } from '../pages/Orders.jsx';
import { auth, call } from './api.js';
import { Do, forVehicle, Line, Lines, rupee, save, Show, Status, Talk, Tell, useLoad, when } from './parts.jsx';
import { pushReady, turnOnPush } from './push.js';
import { NewPassword } from './SignIn.jsx';
export { Addresses, SavedShops, Vehicles } from '../pages/Account.jsx';
export { Login } from '../pages/Account.jsx';

export function AccountLayout() {
  const { account, signOut } = useStore(), nav = useNavigate();
  const links = [['/account', User, 'Profile'], ['/account/orders', Package, 'My orders'], ['/account/bookings', CalendarClock, 'Workshop bookings'], ['/account/enquiries', MessageCircleQuestion, 'Questions to shops'], ['/account/returns', Undo2, 'Returns'], ['/account/payments', ReceiptText, 'Payments and invoices'], ['/account/vehicles', Car, 'My vehicles'], ['/account/addresses', MapPin, 'Saved addresses'], ['/account/shops', Shop, 'Saved shops'], ['/wishlist', Heart, 'Wishlist'], ['/notifications', Bell, 'Notifications'], ['/account/support', LifeBuoy, 'Help from Sparefixer']];
  return <div className="wrap page"><div className="dash"><nav className="dash-nav" aria-label="Account">{links.map(([to, I, label]) => <NavLink key={to} to={to} end><I size={17} />{label}</NavLink>)}{account && <button onClick={() => { signOut(); nav('/'); }}>Sign out</button>}</nav><Outlet /></div></div>;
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

export const Returns = page('Returns', function ReturnList() {
  const l = useLoad('/me/returns', 'order');
  return <div className="stack"><h1>Returns</h1><Show of={l}>{(list) => (list.length ? <Lines>{list.map((r) => <Line key={r.id}><div><b>{r.name}</b> <span className="code soft">{r.partNo}</span><p className="small soft">{r.want === 'replacement' ? 'Replacement' : 'Return'} {r.ref} from order {r.orderRef}, quantity {r.qty}, {r.shop}. {r.reason}.{r.note && ` ${r.note}`}</p><Link className="link small" to={`/orders/${r.orderRef}/refund`}>Follow it</Link></div><div className="row"><Status is={r.status} />{r.refund && <span className="num">{rupee(r.refund.amount)}</span>}</div></Line>)}</Lines> : <Empty title="No returns">To return a part, open the order it came with.</Empty>)}</Show></div>;
});
export const Payments = page('Payments and invoices', function PaymentList() {
  const l = useLoad('/me/payments', 'order');
  return <div className="stack"><h1>Payments and invoices</h1><Show of={l}>{(list) => (list.length ? <Lines>{list.map((p, i) => <Line key={i}><div><Link className="link code" to={`/account/orders/${p.orderRef}`}>{p.orderRef}</Link><p className="small soft">{dateText(p.at)}, {p.provider === 'cod' ? 'cash on delivery' : `online${p.method ? `, ${p.method}` : ''}`}{p.test && ' (test)'}</p>{p.refunds?.map((r, j) => <p key={j} className="small soft">Refund {rupee(r.amount)}: {r.status}. {r.reason}</p>)}</div><div className="row">{p.invoices?.map((v) => <Do key={v.number} className="link small" run={() => save(call, `/invoices/${v.part}`, `${v.number.replaceAll('/', '-')}.pdf`)}>Invoice {v.number}</Do>)}<Status is={p.status}>{{ due: 'To pay on delivery', captured: 'Paid', collected: 'Paid', created: 'Not paid yet' }[p.status]}</Status><b className="num">{rupee(p.amount)}</b></div></Line>)}</Lines> : <Empty title="No payments yet">Payments, refunds and invoices are listed here.</Empty>)}</Show></div>;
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
