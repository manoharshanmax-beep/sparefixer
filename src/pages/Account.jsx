import { useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { Bell, Car, Heart, MapPin, Package, Store as Shop, User } from 'lucide-react';
import { useStore } from '../context/Store.jsx';
import { inr } from '../services/catalogue.js';
import { newId } from '../services/storage.js';
import { vehicleDetail } from '../services/fitment.js';
import { orderTotal, STATUSES } from '../services/orders.js';
import { cost, dateText } from '../services/text.js';
import { ChangePassword, ROLES } from '../components/LoginDialog.jsx';
import AddressForm, { addressText } from '../components/AddressForm.jsx';
import { mapPath, ShopRow } from '../components/Shops.jsx';
import { Confirm, Empty, Field, Loading, Note, Plate, Stars, isEmail, isPhone, need, useForm, useSeo } from '../components/ui.jsx';
import { PAID_BY } from './Shopping.jsx';
import NotFound from './NotFound.jsx';

// Old links to /login and /register open the sign-in window over the homepage.
export function Login() {
  const { setDialog } = useStore(), nav = useNavigate(), [q] = useSearchParams();
  useEffect(() => { const next = q.get('next'); setDialog({ name: 'login', next: /^\/(?!\/)/.test(next) ? next : undefined }); nav('/', { replace: true }); }, []); // eslint-disable-line
  return null;
}

export function AccountLayout() {
  const { account, signOut } = useStore(), nav = useNavigate();
  const links = [['/account', User, 'Profile'], ['/account/orders', Package, 'My orders'], ['/account/vehicles', Car, 'My vehicles'], ['/account/addresses', MapPin, 'Saved addresses'], ['/account/shops', Shop, 'Saved shops'], ['/wishlist', Heart, 'Wishlist'], ['/notifications', Bell, 'Notifications']];
  return <div className="wrap page"><div className="dash"><nav className="dash-nav" aria-label="Account">{links.map(([to, I, label]) => <NavLink key={to} to={to} end>{<I size={17} />}{label}</NavLink>)}{account && <button onClick={() => { signOut(); nav('/'); }}>Sign out</button>}</nav><Outlet /></div></div>;
}
export function NeedAccount({ children }) {
  const { account, setDialog, ready } = useStore();
  if (!ready) return <Loading />;
  if (!account) return <Empty top title="Sign in to see this" action="Sign in" onClick={() => setDialog({ name: 'login' })}>Each demo account keeps its own orders, addresses and saved items on this device.</Empty>;
  return children;
}
// The form is only built once the account is here, or it would start out empty.
export const Profile = () => <NeedAccount><ProfileForm /></NeedAccount>;
function ProfileForm() {
  const { account, editAccount, toast, accounts, removeAccount, signOut, real } = useStore(), bySms = real && account.role === 'customer';
  const [ask, setAsk] = useState(false), nav = useNavigate();
  useSeo('My account', '', { index: false });
  const form = useForm({ name: account?.name || '', email: account?.email || '', phone: account?.phone || '' }, { name: need('your name'), phone: (v) => (v ? isPhone(v) : ''), email: (v) => (!v && account.role === 'customer' ? '' : isEmail(v)) || (v && accounts.some((a) => a.id !== account.id && a.email === v.trim().toLowerCase()) ? 'Another demo account uses this email' : '') });
  return <div className="stack"><h1>Profile</h1><form className="sheet form" noValidate onSubmit={async (e) => { e.preventDefault(); if (!form.check()) return; try { await editAccount(account.id, { ...form.values, email: form.values.email.trim().toLowerCase() }); toast('Profile saved'); } catch { /* the store has shown why */ } }}><div className="cols"><Field label="Name" name="name" form={form} />{!bySms && <Field label={account.role === 'customer' ? 'Email (optional)' : 'Email'} name="email" type="email" form={form} readOnly={real} hint={real ? 'Ask Sparefixer to change this.' : ''} />}<Field label="Mobile" name="phone" type="tel" form={form} readOnly={bySms} hint={bySms ? 'You sign in with this number.' : real ? `A code sent to this phone opens ${account.role === 'admin' ? 'the admin area' : 'your shop account'}. Check it twice.` : ''} /></div><p className="small soft">{ROLES[account.role]}{real ? '' : ' demo'} account, created {dateText(account.at)}</p><button className="btn" style={{ justifySelf: 'start' }}>Save profile</button></form>
    {real ? <>{!bySms && <ChangePassword />}<p className="soft">To close this account, <Link className="link" to="/contact">contact Sparefixer</Link>.</p></> : <button className="btn bad sm" style={{ justifySelf: 'start' }} onClick={() => setAsk(true)}>Delete this demo account</button>}{ask && <Confirm title="Delete this demo account?" text="Its cart, wishlist, addresses and vehicles will be removed from this browser." action="Delete account" onClose={() => setAsk(false)} onYes={() => { signOut(); removeAccount(account.id); nav('/'); }} />}</div>;
}
export function Vehicles() {
  const { data, vehicle, pickVehicle, dropVehicle, setDialog, toast } = useStore();
  useSeo('My vehicles', '', { index: false });
  return <div className="stack"><div className="between"><h1>My vehicles</h1><Link className="btn" to="/vehicle?new=1">Add a vehicle</Link></div>
    {data.vehicles.length ? <div className="sheet rows" style={{ paddingBlock: 4 }}>{data.vehicles.map((v) => <div key={v.id} className="between" style={{ paddingBlock: 16 }}><div className="stack-s"><Plate vehicle={v} /><span className="small soft">{v.make}{vehicleDetail(v) && `, ${vehicleDetail(v)}`}</span></div><div className="row">{v.id === vehicle?.id ? <span className="tag ok">Selected</span> : <button className="btn line sm" onClick={() => { pickVehicle(v); toast(`Showing parts for your ${v.model}`); }}>Use this vehicle</button>}<Link className="link small" to="/parts" onClick={() => pickVehicle(v)}>See parts</Link><button className="link small" onClick={() => dropVehicle(v.id)}>Remove</button></div></div>)}</div>
      : <Empty title="No vehicles saved" action="Add your vehicle" onClick={() => setDialog({ name: 'vehicle' })}>Save your car, bike or truck once and every page will show what fits it.</Empty>}</div>;
}
export function Addresses() {
  const { data, update, toast } = useStore();
  const [edit, setEdit] = useState(null);
  useSeo('Saved addresses', '', { index: false });
  const save = (a) => { update((d) => ({ addresses: edit.id ? d.addresses.map((x) => (x.id === edit.id ? { ...a, id: edit.id } : x)) : [a, ...d.addresses] })); setEdit(null); toast('Address saved'); };
  return <NeedAccount><div className="stack"><div className="between"><h1>Saved addresses</h1>{!edit && <button className="btn" onClick={() => setEdit({})}>Add an address</button>}</div>
    {edit && <div className="sheet"><AddressForm start={edit} onSave={save} onCancel={() => setEdit(null)} /></div>}
    {data.addresses.length ? <div className="sheet rows" style={{ paddingBlock: 4 }}>{data.addresses.map((a) => <div key={a.id} className="between" style={{ paddingBlock: 14 }}><div><b>{a.name}</b><p className="soft">{addressText(a)}<br />{a.phone}</p></div><div className="row"><button className="link small" onClick={() => setEdit(a)}>Edit</button><button className="link small" onClick={() => update((d) => ({ addresses: d.addresses.filter((x) => x.id !== a.id) }))}>Remove</button></div></div>)}</div> : !edit && <p className="soft">No addresses yet. You can also add one at checkout.</p>}</div></NeedAccount>;
}
export function SavedShops() {
  const { data, visibleShops } = useStore();
  useSeo('Saved shops', '', { index: false });
  const list = data.savedShops.map((s) => (typeof s === 'string' ? visibleShops.find((x) => x.id === s) : s)).filter(Boolean);
  return <div className="stack"><h1>Saved shops</h1>{list.length ? <div className="sheet" style={{ padding: 0 }}>{list.map((s) => <ShopRow key={s.id} shop={s} to={mapPath(s)} />)}</div> : <Empty title="No saved shops" action="Find shops near you" to="/shops">Save a shop to find its number and directions quickly.</Empty>}</div>;
}
export function Orders() {
  const { orders, accountId, ready } = useStore();
  useSeo('My orders', '', { index: false });
  const mine = orders.filter((o) => o.accountId === accountId).sort((a, b) => b.at - a.at);
  return <NeedAccount><div className="stack"><h1>My orders</h1>{!ready ? <Loading /> : mine.length ? <div className="sheet rows" style={{ paddingBlock: 4 }}>{mine.map((o) => <div key={o.id} className="between" style={{ paddingBlock: 16 }}><div><Link className="link code" to={`/account/orders/${o.id}`}>{o.id}</Link><p className="small soft">{dateText(o.at)}, {o.lines.map((l) => l.name).join(', ')}</p></div><div className="row"><span className="tag">{o.status}</span><b className="num">{orderTotal(o)}</b><Link className="btn line sm" to={`/account/orders/${o.id}`}>View order</Link></div></div>)}</div> : <Empty title="No orders yet" action="Look for parts" to="/parts">Demo orders you place will be listed here.</Empty>}</div></NeedAccount>;
}
export function OrderDetails() {
  const { id } = useParams(), { orders, accountId, ready, put, cancelOrder, account, reviews, toast, notify, productById, addToCart } = useStore(), nav = useNavigate();
  const [ask, setAsk] = useState(false);
  useSeo(`Order ${id}`, '', { index: false });
  if (!account) return <NeedAccount />;
  if (!ready) return <Loading />;
  const o = orders.find((x) => x.id === id && x.accountId === accountId);
  if (!o) return <NotFound title="We could not find that order" text="Orders are visible only to the demo account that placed them." to="/account/orders" action="My orders" />;
  const step = STATUSES.indexOf(o.status);
  const again = o.lines.filter((l) => productById.has(l.productId) && (l.car || l.vehicle === 'Universal'));
  const cancel = async () => { await cancelOrder(o); for (const s of new Set(o.lines.map((l) => l.sellerId).filter(Boolean))) await notify(s, `Order ${o.id} was cancelled by the customer`, '/seller/orders'); toast('Order cancelled'); };
  return (
    <div className="stack"><div className="between"><div><h1>Order {o.id}</h1><p className="soft">Demo order placed {dateText(o.at)}</p></div><div className="row">{again.length > 0 && <button className="btn sm" onClick={() => { again.forEach((l) => addToCart(productById.get(l.productId), l.qty, l.car)); nav('/cart'); }}>Buy again</button>}<button className="btn line sm" onClick={() => print()}>Print</button>{step >= 0 && step < 3 && <button className="btn bad sm" onClick={() => setAsk(true)}>Cancel order</button>}</div></div>
      <div className="two"><div className="stack"><div className="sheet rows" style={{ paddingBlock: 4 }}>{o.lines.map((l) => <div key={l.productId} style={{ paddingBlock: 14 }} className="stack-s"><div className="between"><span><b>{l.name}</b><br /><span className="small soft">{l.brand} <span className="code">{l.partNo}</span>, quantity {l.qty}<br />For {l.vehicle}. Seller: {l.shop}</span></span><span className="num">{cost(l.price * l.qty)}</span></div>{o.status === 'Delivered' && !reviews.some((r) => r.productId === l.productId && r.accountId === accountId) && <Review onSave={async (r) => { await put('reviews', { id: newId('review'), productId: l.productId, shopId: l.shopId, accountId, name: account.name, at: Date.now(), ...r }); toast('Review saved'); }} />}</div>)}</div>
        <div className="sheet stack-s"><h3>Delivery address</h3><p className="soft">{o.address.name}<br />{addressText(o.address)}<br />{o.address.phone}</p></div></div>
        <aside className="stack"><div className="sheet stack-s"><h2>Progress</h2>{o.status === 'Cancelled' ? <Note kind="bad">Cancelled {dateText(o.log.at(-1).at)}</Note> : <ol className="steps">{STATUSES.map((s, i) => { const at = o.log.find((x) => x.status === s)?.at; return <li key={s} className={i <= step ? 'done' : ''}><span>{s}{at && <><br /><span className="small faint">{dateText(at)}</span></>}</span></li>; })}</ol>}<p className="small faint">To move this demo order along, open <Link className="link" to="/admin/orders">Orders in the admin demo</Link>.</p></div>
          <div className="sheet"><p className="total"><span>Payment</span><span>{PAID_BY[o.payment]} (demo)</span></p><p className="total"><span>Delivery</span><span className="num">{o.fee ? inr(o.fee) : 'Not charged'}</span></p><p className="total big"><span>Total</span><span className="num">{orderTotal(o)}</span></p></div></aside></div>
      {ask && <Confirm title="Cancel this order?" text="The seller will be told. You can place it again later." action="Cancel order" onYes={cancel} onClose={() => setAsk(false)} />}</div>
  );
}
function Review({ onSave }) {
  const [open, setOpen] = useState(false), form = useForm({ stars: '5', text: '' }, { text: need('a few words about the part') });
  if (!open) return <button className="link small" style={{ justifySelf: 'start' }} onClick={() => setOpen(true)}>Write a review</button>;
  return <form className="form" onSubmit={(e) => { e.preventDefault(); if (form.check()) onSave({ stars: +form.values.stars, text: form.values.text.trim() }); }}><Field label="Rating" name="stars" as="select" form={form}>{[5, 4, 3, 2, 1].map((n) => <option key={n} value={n}>{n} out of 5</option>)}</Field><Field label="Your review" name="text" as="textarea" form={form} /><div className="row"><button className="btn sm">Save review</button><Stars value={+form.values.stars} /></div></form>;
}
export function Notifications() {
  const { notices, accountId, put, account } = useStore();
  useSeo('Notifications', '', { index: false });
  const mine = notices.filter((n) => n.to === accountId).sort((a, b) => b.at - a.at);
  return <div className="wrap page"><div className="stack" style={{ maxWidth: 760 }}><div className="between"><h1>Notifications</h1>{mine.some((n) => !n.read) && <button className="link" onClick={() => mine.filter((n) => !n.read).forEach((n) => put('notices', { ...n, read: true }))}>Mark all as read</button>}</div>
    {!account ? <NeedAccount /> : mine.length ? <div className="sheet rows" style={{ paddingBlock: 4 }}>{mine.map((n) => <div key={n.id} className="between" style={{ paddingBlock: 14 }}><div><p style={{ fontWeight: n.read ? 400 : 620 }}>{n.text}</p><span className="small faint">{dateText(n.at)}</span></div>{n.link && <Link className="btn line sm" to={n.link} onClick={() => !n.read && put('notices', { ...n, read: true })}>Open</Link>}</div>)}</div> : <Empty title="No notifications">Order updates and visit requests will appear here.</Empty>}</div></div>;
}
