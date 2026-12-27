import { useEffect, useMemo, useState } from 'react';
import { Link, NavLink, useParams, useSearchParams } from 'react-router-dom';
import { Check, TriangleAlert } from 'lucide-react';
import { useStore } from '../context/Store.jsx';
import { CATEGORIES, categoryOf, DAYS, STATES } from '../data/categories.js';
import { logoFile, slug, TYPES, typeOf } from '../data/types.js';
import { Tabs } from '../live/parts.jsx';
import { addModel, inr, loadVehicles, normPart, productPath, useData } from '../services/catalogue.js';
import { canBuy } from '../services/fitment.js';
import { api, get, local, newId } from '../services/storage.js';
import OrderWork, { openReturns, Payments as PaymentList } from '../components/OrderWork.jsx';
import StockList from '../components/StockList.jsx';
import { dateText, download, inSentence, plural, toCsv } from '../services/text.js';
import { ChangePassword, DemoNote, isSeller, longEnough, PasswordForm, ROLES, SetupForm } from '../components/LoginDialog.jsx';
import { RemoveShop, kindLabel } from '../components/Shops.jsx';
import PhotoUpload from '../components/PhotoUpload.jsx';
import { Confirm, Dialog, Empty, Field, gstOk, isEmail, isPhone, isPin, Loading, MakeLogo, need, Note, priceOk, ProductPhoto, useForm, useSeo } from '../components/ui.jsx';
import NotFound from './NotFound.jsx';
import ShopForm from './ShopForm.jsx';

const TABS = { overview: ['Overview', Overview], orders: ['Orders', Orders], stock: ['Our stock', Stock], payments: ['Payments', Payments], shops: ['Shops', Shops], accounts: ['Accounts', Accounts], customers: ['Customers', Customers], products: ['Products', Products], vehicles: ['Vehicles', Vehicles], makers: ['Manufacturers', Makers], categories: ['Categories', Categories], images: ['Images', Images], reports: ['Reports', Reports], activity: ['Activity', Activity], catalogue: ['Import and export', Transfer], settings: ['Website settings', Settings] };
export default function Admin() {
  const { tab = 'overview', id } = useParams(), { account, ready, orders, online } = useStore(), fresh = orders.filter((o) => o.status === 'Placed' || openReturns(o).length).length;
  useSeo('Admin dashboard', '', { index: false });
  if (!ready) return <div className="wrap page"><Loading /></div>;
  if (account?.role !== 'admin') return <div className="wrap page"><div className="sheet stack" style={{ maxWidth: 560 }}><Gate /></div></div>;
  const tabs = Object.entries(TABS).filter(([t]) => t !== 'activity' || online);
  if (!tabs.some(([t]) => t === tab) || (id && tab !== 'shops')) return <NotFound to="/admin" action="Admin overview" />;
  const [title, View] = TABS[tab];
  return <div className="wrap page"><div className="dash"><nav className="dash-nav" aria-label="Admin">{tabs.map(([t, [label]]) => <NavLink key={t} to={t === 'overview' ? '/admin' : `/admin/${t}`} end={t === 'overview'}>{label}{t === 'orders' && fresh > 0 && <span className="tag warn">{fresh} new</span>}</NavLink>)}</nav>{id ? <ShopForm key={id} /> : <div className="stack"><h1>{title}</h1><View /></div>}</div></div>;
}
// What anyone else sees at /admin.
function Gate() {
  const { account, accounts, register, signIn, signOut, online, setup, setDialog } = useStore(), [making, setMaking] = useState(setup);
  if (!online) return <><h1>Admin demo</h1><p className="soft">Manage the shops, products and accounts stored in this browser. This copy of the site has no server, so this is a preview and not a secure login.</p><DemoNote /><button className="btn" onClick={() => { const a = accounts.find((x) => x.role === 'admin'); if (a) signIn(a); else register({ name: 'Demo admin', email: 'admin@demo.sparefixer.com', role: 'admin' }); }}>Open as demo admin</button></>;
  if (account) return <><h1>Admin only</h1><p className="soft">You are signed in as {account.name}, which is not an admin account.</p><button className="btn" onClick={signOut}>Sign out and use another account</button></>;
  if (making) return <><h1>Create the admin account</h1><p className="soft">This is done once. The admin can add and change every shop, part and account on Sparefixer.</p><SetupForm /><button className="btn quiet" onClick={() => setMaking(false)}>I already have an admin account</button></>;
  return <><h1>Admin sign-in</h1><PasswordForm /><button className="btn quiet" onClick={() => setDialog({ name: 'login', who: 'admin', forgot: true })}>Forgot password?</button>{setup && <button className="btn quiet" onClick={() => setMaking(true)}>Use a setup code instead</button>}</>;
}
const Table = ({ head, children }) => <div className="sheet scroll-x" style={{ padding: 8 }}><table className="table"><thead><tr>{head.map((h) => <th key={h}>{h}</th>)}</tr></thead><tbody>{children}</tbody></table></div>;
const Find = ({ q, setQ, label }) => <input className="input" type="search" style={{ maxWidth: 320 }} value={q} onChange={(e) => setQ(e.target.value)} placeholder={label} aria-label={label} />;

function Overview() {
  const { accounts, shops, published, orders, reports, products, online, account, byCode } = useStore();
  const by = CATEGORIES.map((c) => [c.name, published.filter((p) => p.cat === c.id).length]).filter((x) => x[1]).sort((a, b) => b[1] - a[1]);
  return <><p className="soft">{online ? 'Shops, accounts, parts, orders and reports are live on the site.' : 'Counted from this browser’s demo data and the bundled catalogue.'}</p>
    {byCode && <Note>You signed in with a code. <Link className="link" to="/admin/settings">Set a new password</Link> now, while the old one is not needed.</Note>}
    {online && !account.phone && <Note kind="warn">No mobile number is registered for you. <Link className="link" to="/account">Add it</Link>, so a code by SMS can let you in if you forget the password.</Note>}
    {!published.some((p) => p.shopId && canBuy(p)) && <Note kind="warn"><b>No shop has a part in stock yet.</b> Customers can still order every part. You get the order, ask a shop for its price, call the customer and confirm. To sell with a fixed price, <Link className="link" to="/admin/shops/new">add a shop</Link> or use <Link className="link" to="/admin/stock">Our stock</Link>.</Note>}
    <div className="row"><Link className="btn" to="/admin/stock">Our stock</Link><Link className="btn line" to="/admin/shops/new">Add shop</Link><Link className="btn line" to="/admin/accounts">Manage accounts</Link></div><div className="stats"><div><b>{shops.length}</b>Shops</div><div><b>{accounts.filter(isSeller).length}</b>Shop accounts</div><div><b>{published.length}</b>Published products</div><div><b>{orders.length}</b>Orders</div><div><b>{reports.length}</b>Open reports</div></div>
    <Note kind="warn">{plural(products.filter((p) => !p.img && !p.photos?.length).length, 'part')} still use our picture of the part type instead of a real photo. <Link className="link" to="/admin/images">See what is missing</Link></Note><section className="sheet stack"><h2>Published products by category</h2><div className="bars">{by.map(([k, n]) => <div key={k}><span>{k}</span><i style={{ width: `${(n / by[0][1]) * 100}%` }} /><span className="num">{n}</span></div>)}</div></section></>;
}
function Orders() {
  const { orders, online, site } = useStore(), [show, setShow] = useState('');
  if (!orders.length) return <Empty title="No orders yet" action="Browse parts" to="/products">Place an order as a customer and it will appear here.</Empty>;
  const is = { '': () => true, new: (o) => o.status === 'Placed', way: (o) => !['Placed', 'Delivered', 'Cancelled'].includes(o.status), returns: (o) => openReturns(o).length > 0 || (o.refunds || []).some((r) => r.status === 'failed') }, list = orders.filter(is[show]).sort((a, b) => b.at - a.at);
  return <><p className="soft measure">Call the customer, then confirm the order. {!online ? 'These are demo orders from this browser only.' : !site.ordersOpen && 'These are test orders until you open the shop in Website settings.'}</p>
    <Tabs label="Orders" at={show} set={setShow} list={[['', 'All', orders.length], ['new', 'New', orders.filter(is.new).length], ['way', 'In progress', orders.filter(is.way).length], ['returns', 'Returns and refunds', orders.filter(is.returns).length]]} />
    {list.map((o) => <section key={o.id} className="sheet stack-s"><OrderWork o={o} /></section>)}{!list.length && <p className="soft">Nothing here right now.</p>}</>;
}
function Payments() {
  const { orders, site, online } = useStore();
  return <><p className="soft measure">{online && !site.ordersOpen ? 'Orders are still a test, so no money has moved. ' : ''}Online payments are only counted once Razorpay has confirmed them.</p><PaymentList orders={orders} /></>;
}
// What Sparefixer sells itself. It is kept as one shop of the admin, so the cart, checkout, invoices and stock work as for every other shop.
function Stock() {
  const { shops, products } = useStore(), shop = shops.find((s) => s.house), [edit, setEdit] = useState(false), [params] = useSearchParams();
  if (!shop || edit) return <><p className="soft measure">{shop ? 'These details are on every invoice.' : 'Sell parts from your own stock, without any other shop. Fill this in once. It is printed on every invoice, and customers call this number.'}</p><HouseForm shop={shop} onDone={shop ? () => setEdit(false) : null} /></>;
  const own = products.filter((p) => p.shopId === shop.id), ready = own.filter(canBuy).length;
  return <><p className="soft measure">Parts with a price and a stock count can be bought straight away. The stock goes down with every order.</p>
    {(shop.closed || shop.hidden) && <Note kind="warn">Your stock is not on sale right now. {shop.hidden ? <>It is hidden, see <Link className="link" to="/admin/shops">Shops</Link>.</> : 'Change that in the details.'}</Note>}
    <div className="stats"><div><b>{ready}</b>On sale</div><div><b>{own.filter((p) => p.price > 0 && p.stock === 0).length}</b>Out of stock</div><div><b>{own.filter((p) => p.stock > 0 && p.stock <= 5).length}</b>Five or fewer left</div></div>
    <div className="row"><button className="btn line" onClick={() => setEdit(true)}>Address, phone and delivery</button><Link className="btn line" to={`/seller/inventory?shop=${shop.id}`}>Prices and stock as a table</Link><Link className="btn line" to={`/shops/${shop.slug}`}>See it as a customer</Link></div>
    <StockList shop={shop} own={own} find={params.get('find') || ''} /></>;
}
function HouseForm({ shop, onDone }) {
  const { account, put, toast, settings } = useStore(), [busy, setBusy] = useState(false), old = shop || {};
  const form = useForm({ name: 'Sparefixer', phone: account.phone || '', address: '', city: '', state: 'Tamil Nadu', pin: '', gst: '', opens: '09:00', closes: '20:00', deliveryDays: '', pickup: false, closed: false, ...old, ...(shop && { deliveryDays: shop.deliveryDays ?? '' }) }, { name: (v) => (v.trim().length < 3 ? 'Enter the name on the invoice' : ''), phone: isPhone, address: need('the address'), city: need('the town'), pin: isPin, opens: need('the opening time'), closes: need('the closing time'), gst: gstOk, deliveryDays: (v) => (v === '' || (Number.isInteger(+v) && +v >= 0 && +v <= 60) ? '' : 'Enter whole days, or leave it empty') });
  const v = form.values, save = async (e) => {
    e.preventDefault(); if (!form.check()) return; setBusy(true);
    const id = old.id || newId('shop'), name = v.name.trim();
    try { await put('shops', { owner: account.name, about: '', kinds: ['parts'], groups: ['parts'], email: '', logo: '', photos: [], cover: '', days: DAYS.slice(0, 6), services: [], types: [], brands: '', parts: '', landmark: '', district: '', point: null, delivers: true, ...old, ...v, id, house: true, name, gst: v.gst.trim().toUpperCase(), deliveryDays: v.deliveryDays === '' ? null : +v.deliveryDays, slug: `${slug(name)}-${id.slice(5)}`, sellerId: old.sellerId || account.id, at: old.at || Date.now() }); toast(shop ? 'Details saved' : 'Your stock is set up. Now add parts.'); onDone?.(); } catch { setBusy(false); /* the store has shown why */ }
  };
  return <form className="sheet form" onSubmit={save} noValidate><div className="cols"><Field label="Name on the invoice" name="name" form={form} /><Field label="Mobile number for customers" name="phone" type="tel" form={form} autoComplete="tel" /></div>
    <Field label="Address the parts are sent from" name="address" form={form} autoComplete="street-address" /><div className="cols"><Field label="Town or city" name="city" form={form} /><Field label="State" name="state" as="select" form={form}>{STATES.map((s) => <option key={s}>{s}</option>)}</Field><Field label="PIN code" name="pin" form={form} inputMode="numeric" maxLength={6} /></div>
    <div className="cols"><Field label="GST number (optional)" name="gst" form={form} /><Field label="Delivery takes (days)" name="deliveryDays" inputMode="numeric" form={form} hint={settings.deliveryDays ? `Empty uses ${settings.deliveryDays} from Website settings.` : 'Customers see the expected date before they buy.'} /></div>
    <label className="check"><input type="checkbox" checked={!!v.pickup} onChange={(e) => form.set('pickup', e.target.checked)} />Customers can also pick up at this address</label>
    {v.pickup && <div className="cols"><Field label="Opens at" name="opens" type="time" form={form} /><Field label="Closes at" name="closes" type="time" form={form} /></div>}
    {shop && <label className="check"><input type="checkbox" checked={!!v.closed} onChange={(e) => form.set('closed', e.target.checked)} />Take this stock off sale for now. Prices and stock stay saved, and customers can still ask for the parts by ordering them without a price</label>}
    <div className="row"><button className="btn" disabled={busy}>{shop ? 'Save details' : 'Continue to parts'}</button>{onDone && <button type="button" className="btn quiet" onClick={onDone}>Cancel</button>}</div></form>;
}
function Customers() {
  const { accounts, orders, removeAccount, toast, online, sms } = useStore(), [ask, setAsk] = useState(null), list = accounts.filter((a) => a.role === 'customer');
  return <>{online && !sms && <p className="soft measure">Codes by SMS are not switched on, so these mobile numbers are only typed and not checked. Call a customer before you send anything.</p>}
    {list.length ? <Table head={['Name', 'Created', 'Orders', '']}>{list.map((a) => <tr key={a.id}><td>{a.name}<br /><span className="small soft">{a.email || a.phone}{a.guess && ', number not checked'}</span></td><td>{dateText(a.at)}</td><td>{orders.filter((o) => o.accountId === a.id).length}</td><td className="r"><button className="link" onClick={() => setAsk(a)}>Remove</button></td></tr>)}</Table> : <Empty title="No customers yet">People who sign in to buy are listed here.</Empty>}
    {ask && <Confirm title={`Remove ${ask.name}?`} text="The account will be deleted and signed out. Its orders stay." action="Remove account" onClose={() => setAsk(null)} onYes={async () => { await removeAccount(ask.id); toast('Account removed'); }} />}</>;
}
// Under the name, so a phone shows them without scrolling sideways.
const Acts = ({ children }) => <div className="row-s" style={{ gap: 16, marginTop: 8, whiteSpace: 'nowrap' }}>{children}</div>;
// Sellers, mechanics, service centres and admins.
function Accounts() {
  const { accounts, shops, removeAccount, saveAccount, account, toast, online } = useStore(), [ask, setAsk] = useState(null), [edit, setEdit] = useState(null), list = accounts.filter((a) => a.role !== 'customer');
  const block = (a) => saveAccount(a.id, { ...a, blocked: !a.blocked }).then(() => toast(a.blocked ? `${a.name} can sign in again` : `${a.name} is blocked and signed out`), (e) => toast(e.message));
  return <><div className="between"><p className="soft measure">{online ? 'Add an account for a shop owner, then give them the email and password. They sign in from “Sell on Sparefixer”.' : 'Demo seller accounts in this browser.'}</p>{online && <button className="btn" onClick={() => setEdit({})}>Add account</button>}</div>
    <Table head={['Name', 'Status', 'Account type', 'Shops', 'Created']}>{list.map((a) => <tr key={a.id}><td>{a.name}{a.id === account.id && ' (you)'}<br /><span className="small soft">{a.email}{a.phone && `, ${a.phone}`}</span><Acts><Link className="link" to={`/admin/shops/new?owner=${a.id}`}>Add shop</Link>{online && <button className="link" onClick={() => setEdit(a)}>Edit</button>}{a.id !== account.id && <>{online && <button className="link" onClick={() => block(a)}>{a.blocked ? 'Unblock' : 'Block'}</button>}<button className="link" onClick={() => setAsk(a)}>Remove</button></>}</Acts></td><td>{a.blocked ? <span className="tag bad">Blocked</span> : <span className="tag ok">Active</span>}</td><td>{ROLES[a.role]}</td><td>{shops.filter((s) => s.sellerId === a.id).length}</td><td>{dateText(a.at)}</td></tr>)}</Table>
    {edit && <Dialog title={edit.id ? `Edit ${edit.name}` : 'Add account'} onClose={() => setEdit(null)}><AccountForm acc={edit} onDone={() => setEdit(null)} /></Dialog>}
    {ask && <Confirm title={`Remove ${ask.name}?`} text={online ? 'They cannot sign in any more. Their shops and parts stay on the site and move to your account.' : 'The demo account will be deleted. Its shops stay.'} action="Remove account" onClose={() => setAsk(null)} onYes={async () => { await removeAccount(ask.id); toast('Account removed'); }} />}</>;
}
function AccountForm({ acc, onDone }) {
  const { saveAccount, toast } = useStore(), [busy, setBusy] = useState(false), [problem, setProblem] = useState('');
  const form = useForm({ role: 'seller', name: '', email: '', phone: '', ...acc, password: '' }, { name: need('the name'), email: isEmail, phone: (v) => (v ? isPhone(v) : ''), password: (v) => (acc.id && !v ? '' : longEnough(v)) });
  const save = async (e) => {
    e.preventDefault();
    if (!form.check()) return;
    setBusy(true); setProblem('');
    try { await saveAccount(acc.id, form.values); toast(acc.id ? 'Account saved' : `Account added for ${form.values.name}`); onDone(); } catch (err) { setProblem(err.message); setBusy(false); }
  };
  return <form className="form" onSubmit={save} noValidate autoComplete="off"><Field label="Account type" name="role" as="select" form={form}>{Object.entries(ROLES).filter(([r]) => r !== 'customer').map(([r, label]) => <option key={r} value={r}>{label}</option>)}</Field>{form.values.role === 'admin' && <Note kind="warn">An administrator can change everything on the site, including your account.</Note>}<Field label="Name" name="name" form={form} /><Field label="Email" name="email" type="email" form={form} /><Field label="Mobile (optional)" name="phone" type="tel" form={form} hint="Used for sign-in with a code by SMS, once that is switched on." /><Field label={acc.id ? 'New password (optional)' : 'First password'} name="password" form={form} autoComplete="off" spellCheck="false" hint={acc.id ? 'Leave empty to keep the current one. A new one signs them out everywhere.' : 'At least 10 characters. Tell it to the owner, who can change it after signing in.'} />{problem && <Note kind="bad">{problem}</Note>}<button className="btn" disabled={busy}>{acc.id ? 'Save account' : 'Add account'}</button></form>;
}
function Shops() {
  const { shops, accounts, products, overrides, put, drop, toast, notify } = useStore(), [q, setQ] = useState(''), gone = overrides.filter((o) => o.place);
  const count = (s) => products.filter((p) => p.shopId === s.id).length, list = shops.filter((s) => !q || normPart(s.name + s.city).includes(normPart(q))).sort((a, b) => b.at - a.at);
  const flip = async (s) => { await put('shops', { ...s, hidden: !s.hidden }); await notify(s.sellerId, `${s.name} was ${s.hidden ? 'made visible' : 'hidden'} by the admin`, '/seller/shops'); toast(s.hidden ? 'Shop is visible again' : 'Shop hidden'); };
  return <><div className="between"><Find q={q} setQ={setQ} label="Find by name or town" /><Link className="btn" to="/admin/shops/new">Add shop</Link></div><Leftovers />
    {list.length ? <Table head={['Shop', 'Status', 'Owner account', 'Parts']}>{list.map((s) => <tr key={s.id}><td><b>{s.name}</b><br /><span className="small soft">{s.house ? 'Our own stock' : kindLabel(s)}, {s.city}</span><Acts><Link className="link" to={`/shops/${s.slug}`}>Open</Link><Link className="link" to={s.house ? '/admin/stock' : `/admin/shops/${s.id}`}>Edit</Link><Link className="link" to={`/seller/products?shop=${s.id}`}>Parts</Link><button className="link" onClick={() => flip(s)}>{s.hidden ? 'Show' : 'Hide'}</button><RemoveShop shop={s} /></Acts></td><td>{s.hidden ? <span className="tag bad">Hidden</span> : s.closed ? <span className="tag">Closed by seller</span> : <span className="tag ok">Visible</span>}</td><td>{accounts.find((a) => a.id === s.sellerId)?.name || 'Removed'}</td><td>{count(s)}</td></tr>)}</Table>
      : <Empty title={q ? 'No shops match' : 'No shops yet'} action={q ? undefined : 'Add shop'} to="/admin/shops/new">{q ? 'Try the town, or part of the name.' : 'Shops you or shop owners add appear here.'}</Empty>}
    <p className="soft measure">Shops marked “public listing” come from open map data. To take one off the site, open <Link className="link" to="/shops">Shops</Link> or <Link className="link" to="/mechanics">Mechanics</Link> and press Remove.</p>
    {gone.length > 0 && <section className="sheet stack-s"><h2>Removed map listings</h2><div className="rows">{gone.map((o) => <div key={o.id} className="between" style={{ paddingBlock: 10 }}><span>{o.name}<br /><span className="small soft">{o.address}</span></span><button className="link" onClick={() => drop('overrides', o.id).then(() => toast(`${o.name} is back on the site`), () => {})}>Put back</button></div>)}</div></section>}</>;
}
// Shops added in this browser before the site kept them online.
function Leftovers() {
  const { online, put, account, toast } = useStore(), [old, setOld] = useState([]), [busy, setBusy] = useState(false);
  useEffect(() => { if (online) local.all('shops').then(setOld, () => {}); }, [online]);
  if (!old.length) return null;
  const move = async () => {
    setBusy(true);
    const sent = async (id) => { const p = id && await get('photos', id); return p ? (await api('POST', 'photos', p.blob)).id : ''; };
    try {
      const parts = await local.all('products');
      for (const s of old) {
        const ids = Object.fromEntries(await Promise.all([...new Set([...s.photos, s.cover, s.logo])].map(async (id) => [id, await sent(id)])));
        await put('shops', { ...s, sellerId: account.id, photos: s.photos.map((id) => ids[id]), cover: ids[s.cover], logo: ids[s.logo] });
        for (const p of parts.filter((x) => x.shopId === s.id)) { await put('products', { ...p, photos: await Promise.all((p.photos || []).map(sent)) }); await local.remove('products', p.id); }
        await local.remove('shops', s.id); setOld((l) => l.filter((x) => x.id !== s.id));
      }
      toast('Those shops are online now');
    } catch (e) { toast(e.message); }
    setBusy(false);
  };
  return <Note kind="warn">{plural(old.length, 'shop')} added earlier ({old.map((s) => s.name).join(', ')}) {old.length > 1 ? 'are' : 'is'} saved only in this browser. <button className="link" disabled={busy} onClick={move}>{busy ? 'Moving' : 'Put online'}</button></Note>;
}
function Products() {
  const { products, put, toast, edits } = useStore(), [q, setQ] = useState(''), [edit, setEdit] = useState(null);
  const list = products.filter((p) => !q || normPart(p.name + p.brand + p.partNo).includes(normPart(q))).sort((a, b) => !!b.shopId - !!a.shopId).slice(0, 60);
  const change = (p, patch) => { if (p.sellerId) { const { shop, ...item } = p; return put('products', { ...item, ...patch.fields, ...('hidden' in patch && { hidden: patch.hidden }) }); } const id = p.fromRef ? 'ref:' + p.id : 'part:' + p.id, old = edits.get(id) || { id }; return put('overrides', { ...old, ...patch, fields: { ...old.fields, ...patch.fields } }); };
  return <><div className="between"><Find q={q} setQ={setQ} label="Find by name or number" /><span className="soft small">Showing {list.length} of {products.length}</span></div>
    <Table head={['Product', 'Part number', 'Sold by', 'Price', 'Stock', 'Status', '']}>{list.map((p) => <tr key={p.id}><td><div className="row-s"><span className="photo" style={{ width: 40, height: 40, flex: 'none' }}><ProductPhoto product={p} /></span><span><Link className="link" to={productPath(p)}>{p.name}</Link><br /><span className="small soft">{p.brand}</span></span></div></td><td className="code">{p.partNo}</td><td>{p.shop?.name || 'Nobody yet'}</td><td className="num">{p.price ? inr(p.price) : p.mrp ? <span className="small soft">MRP {inr(p.mrp)}</span> : ''}</td><td className="num">{p.stock ?? ''}</td><td>{p.hidden ? <span className="tag bad">Hidden</span> : p.img || p.photos?.length ? <span className="tag ok">Published</span> : <span className="tag warn">Needs a photo</span>}</td><td><div className="row-s"><button className="link" onClick={() => setEdit(p)}>Edit</button><button className="link" onClick={async () => { await change(p, { hidden: !p.hidden }); toast(p.hidden ? 'Product shown' : 'Product hidden'); }}>{p.hidden ? 'Show' : 'Hide'}</button></div></td></tr>)}</Table>
    {edit && <Dialog title="Edit product" onClose={() => setEdit(null)}><EditProduct p={edit} onSave={async (fields) => { await change(edit, { fields }); setEdit(null); toast('Product saved'); }} /></Dialog>}</>;
}
function EditProduct({ p, onSave }) {
  const form = useForm({ name: p.name, about: p.about || '', cat: p.cat, mrp: p.mrp ?? '' }, { name: need('a name'), mrp: priceOk });
  return <form className="form" onSubmit={(e) => { e.preventDefault(); if (form.check()) onSave({ ...form.values, sub: form.values.cat === p.cat ? p.sub : '', mrp: form.values.mrp === '' ? null : +form.values.mrp }); }}><Field label="Name" name="name" form={form} /><Field label="Category" name="cat" as="select" form={form}>{CATEGORIES.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Field><Field label="Verified MRP (₹)" name="mrp" form={form} inputMode="decimal" /><Field label="Description" name="about" as="textarea" form={form} /><button className="btn">Save product</button></form>;
}
function Vehicles() {
  const { data } = useData(loadVehicles), { put, drop, overrides, toast } = useStore(), [type, setType] = useState('car'), [q, setQ] = useState('');
  const form = useForm({ make: '', m: '', y0: '', y1: '' }, { make: need('the make'), m: need('the model'), y0: (v) => (/^(19|20)\d\d$/.test(v) ? '' : 'Enter a year'), y1: (v, a) => (!/^(19|20)\d\d$/.test(v) ? 'Enter a year' : +v < +a.y0 ? 'This is before the first year' : '') });
  if (!data) return <Loading />;
  const list = Object.entries(data[type] || {}).flatMap(([make, ms]) => ms.map((m) => ({ make, ...m }))).filter((m) => !q || normPart(m.make + m.m).includes(normPart(q)));
  const added = overrides.filter((o) => o.vehicle);
  return <><form className="sheet form" onSubmit={async (e) => { e.preventDefault(); if (!form.check()) return; const f = form.values, vehicle = { type, make: f.make.trim(), m: f.m.trim(), y0: +f.y0, y1: +f.y1 }; if (data[type]?.[vehicle.make]?.some((x) => x.m === vehicle.m)) return form.setErrors({ m: 'This model is already listed' }); await put('overrides', { id: newId('vehicle'), vehicle }); addModel(data, vehicle); form.setValues({ make: f.make, m: '', y0: '', y1: '' }); toast('Model added'); }}><h2>Add a model</h2><div className="cols"><label className="field"><span>Type</span><select value={type} onChange={(e) => setType(e.target.value)}>{TYPES.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}</select></label><Field label="Make" name="make" form={form} list="mk" /><Field label="Model" name="m" form={form} /><Field label="First year" name="y0" form={form} inputMode="numeric" /><Field label="Last year" name="y1" form={form} inputMode="numeric" /></div><datalist id="mk">{Object.keys(data[type] || {}).map((m) => <option key={m} value={m} />)}</datalist><button className="btn" style={{ justifySelf: 'start' }}>Add model</button></form>
    {added.length > 0 && <div className="sheet stack-s"><h2>Added here</h2>{added.map((o) => <div key={o.id} className="between"><span>{o.vehicle.make} {o.vehicle.m}, {o.vehicle.y0} to {o.vehicle.y1}</span><button className="link" onClick={async () => { await drop('overrides', o.id); const l = data[o.vehicle.type][o.vehicle.make]; l.splice(l.findIndex((x) => x.m === o.vehicle.m), 1); toast('Model removed'); }}>Remove</button></div>)}</div>}
    <div className="between"><Find q={q} setQ={setQ} label={`Find a ${inSentence(typeOf(type).label)}`} /><span className="small soft">{plural(list.length, 'model')}{list.length > 80 && ', showing 80'}</span></div><Table head={['Make', 'Model', 'Years', 'Photo']}>{list.slice(0, 80).map((m) => <tr key={m.make + m.m}><td>{m.make}</td><td>{m.m}</td><td className="num">{m.un ? 'Not checked' : `${Math.min(...m.g.map((g) => g[1]))} to ${Math.max(...m.g.map((g) => g[2]))}`}</td><td>{m.g.some((g) => g[3]) ? <span className="tag ok">On file</span> : <span className="tag warn">Missing</span>}</td></tr>)}</Table></>;
}
function Makers() {
  const { data } = useData(loadVehicles);
  if (!data) return <Loading />;
  const rows = [...new Set(Object.values(data).flatMap(Object.keys))].sort().map((m) => ({ m, types: TYPES.filter((t) => data[t.id]?.[m]) }));
  return <Table head={['Logo', 'Manufacturer', 'Vehicle types', 'Models', 'Logo file']}>{rows.map(({ m, types }) => <tr key={m}><td><span className="photo" style={{ width: 64, height: 40 }}>{logoFile(m, types[0].id) ? <MakeLogo make={m} type={types[0].id} /> : null}</span></td><td><Link className="link" to={`/brands/${types[0].id}/${encodeURIComponent(m)}`}>{m}</Link></td><td>{types.map((t) => t.label).join(', ')}</td><td className="num">{types.reduce((n, t) => n + data[t.id][m].length, 0)}</td><td>{logoFile(m, types[0].id) || <span className="tag warn">Missing</span>}</td></tr>)}</Table>;
}
function Categories() {
  const { published, put, edits, toast } = useStore();
  const save = async (c, fields) => { Object.assign(c, fields); await put('overrides', { ...edits.get('cat:' + c.id), id: 'cat:' + c.id, category: c.id, fields: { name: c.name, hidden: !!c.hidden } }); toast('Category saved'); };
  return <Table head={['Name', 'Part types', 'Published', '']}>{CATEGORIES.map((c) => <tr key={c.id}><td><input className="input" style={{ minWidth: 180 }} defaultValue={c.name} aria-label={`Name of ${c.name}`} onBlur={(e) => { const n = e.target.value.trim(); if (n && n !== c.name) save(c, { name: n }); else e.target.value = c.name; }} /></td><td>{c.subs.length}</td><td>{published.filter((p) => p.cat === c.id).length}</td><td><button className="link" onClick={() => save(c, { hidden: !c.hidden })}>{c.hidden ? 'Show' : 'Hide'}</button></td></tr>)}</Table>;
}
function Images() {
  const { data: vehicles } = useData(loadVehicles), { put, toast, edits, products } = useStore(), [q, setQ] = useState('');
  const list = useMemo(() => products.filter((p) => !p.sellerId && !p.img && !p.photos?.length && (!q || normPart(p.name + p.brand + p.partNo).includes(normPart(q)))), [products, q]);
  const models = vehicles ? Object.values(vehicles).flatMap((t) => Object.entries(t).flatMap(([mk, ms]) => ms.filter((m) => !m.g.some((g) => g[3])).map((m) => `${mk} ${m.m}`))) : [];
  return <><p className="soft measure">These parts show our picture of the part type. Add a real photo and it becomes the main picture.</p><div className="between"><Find q={q} setQ={setQ} label="Find by name or number" /><span className="small soft">{plural(list.length, 'part')}{list.length > 30 && ', showing 30'}</span></div>
    <Table head={['Part', 'Part number', 'Add a photo']}>{list.slice(0, 30).map((p) => <tr key={p.id}><td>{p.name}<br /><span className="small soft">{p.brand}, {categoryOf(p.cat).name}</span></td><td className="code">{p.partNo}</td><td><PhotoUpload photos={[]} max={1} label="photo" onChange={async (photos) => { if (!photos.length) return; const e = edits.get('part:' + p.id); await put('overrides', { ...e, id: 'part:' + p.id, fields: { ...e?.fields, photos } }); toast(`Photo added to ${p.partNo}`); }} /></td></tr>)}</Table>
    <section className="sheet stack-s"><h2>Vehicle models without a photo ({models.length})</h2><p className="small soft">Add the file to public/images/vehicles and its path to vehicles.json.</p><p className="small">{models.join(', ')}</p></section></>;
}
function Reports() {
  const { reports, drop, shops, toast } = useStore();
  if (!reports.length) return <Empty title="No open reports">Reports sent from product and shop pages appear here.</Empty>;
  return <div className="sheet rows" style={{ paddingBlock: 4 }}>{[...reports].sort((a, b) => b.at - a.at).map((r) => <div key={r.id} className="between" style={{ paddingBlock: 14 }}><div><b>{r.reason}</b>: {r.label} <span className="tag">{r.kind}</span><p>{r.text}</p><span className="small faint">{r.by}, {dateText(r.at)}</span></div><div className="row"><Link className="btn line sm" to={r.ref?.startsWith('type-') ? `/part/${r.ref.slice(5)}` : r.kind === 'shop' ? `/shops/${shops.find((s) => s.id === r.ref)?.slug || 'removed'}` : `/product/x--${r.ref}`}>Open</Link><button className="btn sm" onClick={async () => { await drop('reports', r.id); toast('Report closed'); }}>Close report</button></div></div>)}</div>;
}
const SAVED = ['shops', 'products', 'orders', 'reviews', 'reports', 'overrides'];
function Transfer() {
  const store = useStore(), { products, put, toast, online } = store, [error, setError] = useState('');
  const load = async (file) => {
    if (!file) return; setError('');
    try { const data = JSON.parse(await file.text()); if (data.app !== 'sparefixer') throw Error('This is not a Sparefixer export file.'); let n = 0; for (const s of SAVED.filter((x) => !online || x !== 'reports')) for (const x of Array.isArray(data[s]) ? data[s] : []) if (x && typeof x.id === 'string') { await put(s, x); n++; } toast(`${plural(n, 'record')} imported`); } catch (e) { setError(e instanceof SyntaxError ? 'That is not a valid JSON file.' : e.message); }
  };
  return <><section className="sheet stack-s"><h2>Catalogue</h2><p className="soft">Every product with its number, category, price and vehicles.</p><button className="btn line" style={{ justifySelf: 'start' }} onClick={() => download('sparefixer-catalogue.csv', toCsv(['id', 'name', 'brand', 'partNo', 'category', 'type', 'price', 'mrp', 'stock', 'vehicles', 'source'], products.map((p) => ({ ...p, category: categoryOf(p.cat).name, type: p.kind, vehicles: [...new Set((p.rules || []).map((r) => r.k.split('|').slice(1).join(' ')))].join('; ') }))), 'text/csv')}>Export catalogue CSV</button></section>
    <section className="sheet stack-s"><h2>{online ? 'Backup' : 'This browser’s data'}</h2><p className="soft">Shops, seller products, orders, reviews and edits. Photos and accounts are not included.</p><div className="row"><button className="btn line" onClick={() => download('sparefixer-data.json', JSON.stringify({ app: 'sparefixer', at: Date.now(), ...Object.fromEntries(SAVED.map((s) => [s, store[s === 'products' ? 'products' : s].filter((x) => s !== 'products' || x.sellerId).map(({ shop, ...x }) => (s === 'products' ? x : { ...x, ...(shop && { shop }) }))])) }), 'application/json')}>Export JSON</button><label className="btn line" style={{ cursor: 'pointer' }}>Import JSON<input type="file" accept=".json" className="sr" onChange={(e) => { load(e.target.files[0]); e.target.value = ''; }} /></label></div>{error && <p className="err" role="alert">{error}</p>}</section></>;
}
function Settings() {
  const { settings, setSettings, toast, online, sms, site, published } = useStore(), [open, setOpen] = useState(!!settings.open), selling = published.filter((p) => p.shopId && canBuy(p)).length;
  // What a real order needs. The switch below stays the admin’s own decision.
  const ready = [selling ? [true, `${plural(selling, 'part')} on sale`] : [false, 'No part has a fixed price yet, so you confirm the price of every order by phone', '/admin/shops/new', 'Add a shop'], settings.deliveryFee !== '' && settings.deliveryFee != null ? [true, 'Delivery charge is set'] : [false, 'No delivery charge is set, so it is agreed by phone for every order'], settings.deliveryDays ? [true, 'Delivery time is set'] : [false, 'No delivery time is set, so customers see no date before they buy'], sms ? [true, 'Mobile numbers are checked by SMS'] : [false, 'Codes by SMS are off, so numbers are not checked'], site.online ? [!site.paymentTest, site.paymentTest ? 'Online payment runs with test keys, so no real money comes in' : 'Online payment is on'] : [false, 'Online payment is off. Customers can only pay cash']];
  const form = useForm({ notice: '', deliveryFee: '', deliveryDays: '', returnDays: '', ...settings }, { deliveryFee: (v) => (v === '' || (+v >= 0 && +v < 1e5) ? '' : 'Enter zero or more, or leave it empty'), deliveryDays: (v) => (v === '' || (Number.isInteger(+v) && +v > 0 && +v < 60) ? '' : 'Enter whole days, or leave it empty'), returnDays: (v) => (v === '' || (Number.isInteger(+v) && +v >= 0 && +v <= 60) ? '' : 'Enter whole days up to 60, or leave it empty') });
  const save = async (e) => { e.preventDefault(); if (!form.check()) return; const { notice, deliveryFee, deliveryDays, returnDays } = form.values; try { await setSettings({ ...settings, notice, deliveryFee, deliveryDays, returnDays, open }); toast('Settings saved'); } catch { /* the store has shown why */ } };
  return <><form className="sheet form" onSubmit={save}><Field label="Notice above the header" name="notice" form={form} hint="Leave empty to use the standard notice." /><div className="cols"><Field label="Delivery charge per order (₹)" name="deliveryFee" inputMode="numeric" form={form} hint="Empty shows “Agreed by phone”. Zero shows “Free”." /><Field label="Delivery takes (days)" name="deliveryDays" inputMode="numeric" form={form} hint="Customers see the expected date. A shop can change it when it confirms an order." /><Field label="Returns after delivery (days)" name="returnDays" inputMode="numeric" form={form} hint="Customers can ask for a return this long. Empty means they call the shop." /></div>
      {online && <div className="stack-s"><span className="legend">Before you open</span><div className="stack-s">{ready.map(([ok, text, to, go]) => <p key={text} className={`fit ${ok ? 'yes' : 'maybe'}`}>{ok ? <Check size={16} aria-hidden="true" /> : <TriangleAlert size={16} aria-hidden="true" />}<span>{text}{to && <>. <Link className="link" to={to}>{go}</Link></>}</span></p>)}</div>
        <label className="check"><input type="checkbox" checked={open} onChange={(e) => setOpen(e.target.checked)} />The shop is open for real orders</label><p className="small soft measure">Off: orders are saved and shops see them, but every page says that this is a test. On: the test notice goes away, and shops have to deliver what is ordered.{!sms && ' Codes by SMS are not switched on, so call each customer before you send anything.'}</p>
        <p className="small soft measure">Online payment: {site.online ? (site.paymentTest ? 'on, with Razorpay’s test keys. No real money is taken.' : 'on.') : open ? 'off. Real orders need live Razorpay keys and your approval, see “Selling” in README.md. Until then customers pay cash on delivery.' : 'off. Add your Razorpay test keys in Cloudflare to try it, see “Selling” in README.md.'}</p></div>}
      <button className="btn" style={{ justifySelf: 'start' }}>Save settings</button></form>{online && <ChangePassword />}</>;
}
// Who changed what, newest first.
function Activity() {
  const [log, setLog] = useState(null), [problem, setProblem] = useState('');
  useEffect(() => { api('GET', 'log').then((d) => setLog(d.log), (e) => setProblem(e.message)); }, []);
  if (problem) return <Note kind="bad">{problem}</Note>;
  if (!log) return <Loading />;
  return <><p className="soft">The last 300 changes to shops, parts, accounts and settings.</p><Table head={['When', 'Who', 'What']}>{log.map((x, i) => <tr key={i}><td className="num">{new Date(x.at).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}</td><td>{x.who}</td><td>{x.what[0].toUpperCase() + x.what.slice(1)}</td></tr>)}</Table></>;
}
