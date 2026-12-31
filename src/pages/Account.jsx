import { useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useNavigate, useSearchParams } from 'react-router-dom';
import { Bell, Headset, Heart, MapPin, MessagesSquare, Package, Store as Shop, User } from 'lucide-react';
import { useStore } from '../context/Store.jsx';
import { isAge, isName } from '../services/account.js';
import { dateText } from '../services/text.js';
import { ChangePassword, ROLES } from '../components/LoginDialog.jsx';
import Alerts from '../components/Alerts.jsx';
import Language from '../components/Language.jsx';
import { AddressLines } from '../components/AddressForm.jsx';
import LocationDialog from '../components/LocationDialog.jsx';
import { AGE_HINT, phoneTaken } from '../components/ProfileDialog.jsx';
import { mapPath, ShopRow } from '../components/Shops.jsx';
import { Confirm, DashNav, Empty, Field, isEmail, isPhone, Loading, useForm, useSeo } from '../components/ui.jsx';

// Old links to /login and /register open the sign-in window over the homepage.
export function Login() {
  const { setDialog } = useStore(), nav = useNavigate(), [q] = useSearchParams();
  useEffect(() => { const next = q.get('next'); setDialog({ name: 'login', next: /^\/(?!\/)/.test(next) ? next : undefined }); nav('/', { replace: true }); }, []); // eslint-disable-line
  return null;
}

export function AccountLayout() {
  const { account, signOut } = useStore(), nav = useNavigate();
  const links = [['/account', User, 'Profile'], ['/account/orders', Package, 'My orders'], ['/account/requests', MessagesSquare, 'My part requests'], ['/account/addresses', MapPin, 'Saved addresses'], ['/account/shops', Shop, 'Saved shops'], ['/wishlist', Heart, 'Wishlist'], ['/notifications', Bell, 'Notifications'], ['/support', Headset, 'Customer service']];
  return <div className="wrap page"><div className="dash"><DashNav label="Account">{links.map(([to, I, label]) => <NavLink key={to} to={to} end>{<I size={17} />}{label}</NavLink>)}{account && <button onClick={() => { signOut(); nav('/'); }}>Sign out</button>}</DashNav><Outlet /></div></div>;
}
export function NeedAccount({ children }) {
  const { account, setDialog, ready, live, online } = useStore();
  if (!ready) return <Loading />;
  if (!account) return <Empty top title="Sign in to see this" action="Sign in" onClick={() => setDialog({ name: 'login' })}>{live || online ? 'Your orders, addresses and saved things are in your account, on every device.' : 'Each demo account keeps its own orders, addresses and saved items on this device.'}</Empty>;
  return children;
}
// The form is only built once the account is here, or it would start out empty.
export const Profile = () => <NeedAccount><ProfileForm /></NeedAccount>;
function ProfileForm() {
  const { account, editAccount, toast, accounts, removeAccount, signOut, real } = useStore(), bySms = real && account.role === 'customer';
  const [ask, setAsk] = useState(false), nav = useNavigate();
  useSeo('My account', '', { index: false });
  const form = useForm({ name: account?.name || '', email: account?.email || '', phone: account?.phone || '', age: account?.age ?? '' }, { name: (v) => (v === account.name ? '' : isName(v)), age: isAge, phone: (v) => (v ? isPhone(v) || phoneTaken(accounts, account, v) : ''), email: (v) => (!v && account.role === 'customer' ? '' : isEmail(v)) || (v && accounts.some((a) => a.id !== account.id && a.email === v.trim().toLowerCase()) ? 'Another demo account uses this email' : '') });
  return <div className="stack"><h1>Profile</h1><form className="sheet form" noValidate onSubmit={async (e) => { e.preventDefault(); if (!form.check()) return; try { const { age, ...f } = form.values; await editAccount(account.id, { ...f, email: f.email.trim().toLowerCase(), ...(account.role === 'customer' && { age: age === '' ? null : +age }) }); toast('Profile saved'); } catch { /* the store has shown why */ } }}><div className="cols"><Field label="Name" name="name" form={form} />{!bySms && <Field label={account.role === 'customer' ? 'Email (optional)' : 'Email'} name="email" type="email" form={form} readOnly={real} hint={real ? 'Ask Sparefixer to change this.' : ''} />}<Field label="Mobile" name="phone" type="tel" form={form} readOnly={bySms} hint={bySms ? 'You sign in with this number.' : real ? `A code sent to this phone opens ${account.role === 'admin' ? 'the admin area' : 'your shop account'}. Check it twice.` : ''} />{account.role === 'customer' && <Field label="Age (optional)" name="age" form={form} inputMode="numeric" maxLength={3} hint={AGE_HINT} />}</div><p className="small soft">{ROLES[account.role]}{real ? '' : ' demo'} account, created {dateText(account.at)}</p><button className="btn" style={{ justifySelf: 'start' }}>Save profile</button></form>
    <section className="sheet stack-s"><h2>Language</h2><p className="soft">Kept in your account, so every device shows it.</p><Language /></section>
    {real ? <>{!bySms && <ChangePassword />}<p className="soft">To close this account, <Link className="link" to="/support">contact Sparefixer</Link>.</p></> : <button className="btn bad sm" style={{ justifySelf: 'start' }} onClick={() => setAsk(true)}>Delete this demo account</button>}{ask && <Confirm title="Delete this demo account?" text="Its cart, wishlist, addresses and vehicles will be removed from this browser." action="Delete account" onClose={() => setAsk(false)} onYes={() => { signOut(); removeAccount(account.id); nav('/'); }} />}</div>;
}
export function Addresses() {
  const { data, saveAddress, dropAddress, toast } = useStore(), list = data.addresses.filter((a) => !a.once);
  const [edit, setEdit] = useState(null);
  useSeo('Saved addresses', '', { index: false });
  const tell = (work, done) => work.then(() => done && toast(done), (e) => toast(e.message));
  return <NeedAccount><div className="stack"><div className="between"><h1>Saved addresses</h1><button className="btn" onClick={() => setEdit({})}>Add an address</button></div>
    {edit && <LocationDialog key={edit.id || 'new'} edit={edit.id ? edit : null} action="Save address" onSave={async (a) => { await saveAddress(edit.id || null, a); setEdit(null); toast('Address saved'); }} onClose={() => setEdit(null)} />}
    {list.length ? <div className="sheet rows" style={{ paddingBlock: 4 }}>{list.map((a) => <div key={a.id} className="between" style={{ paddingBlock: 14 }}><div>{a.isDefault && list.length > 1 && <span className="tag ok">Default</span>}<AddressLines a={a} /></div><div className="row"><button className="link small" onClick={() => setEdit(a)}>Edit</button>{!a.isDefault && <button className="link small" onClick={() => tell(saveAddress(a.id, { ...a, isDefault: true }))}>Make default</button>}<button className="link small" onClick={() => tell(dropAddress(a.id), 'Address removed')}>Remove</button></div></div>)}</div> : <p className="soft">No addresses yet. You can also add one at checkout.</p>}</div></NeedAccount>;
}
export function SavedShops() {
  const { data, visibleShops } = useStore();
  useSeo('Saved shops', '', { index: false });
  const list = data.savedShops.map((s) => (typeof s === 'string' ? visibleShops.find((x) => x.id === s) : s)).filter(Boolean);
  return <div className="stack"><h1>Saved shops</h1>{list.length ? <div className="sheet" style={{ padding: 0 }}>{list.map((s) => <ShopRow key={s.id} shop={s} to={mapPath(s)} />)}</div> : <Empty title="No saved shops" action="Find shops near you" to="/shops">Save a shop to find its number and directions quickly.</Empty>}</div>;
}
export function Notifications() {
  const { notices, accountId, put, account } = useStore();
  useSeo('Notifications', '', { index: false });
  const mine = notices.filter((n) => n.to === accountId).sort((a, b) => b.at - a.at);
  return <div className="wrap page"><div className="stack" style={{ maxWidth: 760 }}><div className="between"><h1>Notifications</h1>{mine.some((n) => !n.read) && <button className="link" onClick={() => mine.filter((n) => !n.read).forEach((n) => put('notices', { ...n, read: true }))}>Mark all as read</button>}</div>
    {account && <Alerts full>{account.role === 'customer' ? 'Get told when your order moves' : 'Get told when an order comes in'}</Alerts>}
    {!account ? <NeedAccount /> : mine.length ? <div className="sheet rows" style={{ paddingBlock: 4 }}>{mine.map((n) => <div key={n.id} className="between" style={{ paddingBlock: 14 }}><div><p style={{ fontWeight: n.read ? 400 : 620 }}>{n.text}</p><span className="small faint">{dateText(n.at)}</span></div>{n.link && <Link className="btn line sm" to={n.link} onClick={() => !n.read && put('notices', { ...n, read: true })}>Open</Link>}</div>)}</div> : <Empty title="No notifications">Order updates and visit requests will appear here.</Empty>}</div></div>;
}
