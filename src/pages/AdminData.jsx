// The parts of the admin area that look after people, deliveries and numbers. Everything here is read from and written to the site's database.
import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { RefreshCw } from 'lucide-react';
import { useStore } from '../context/Store.jsx';
import { AREA } from '../data/delivery.js';
import { canBuy } from '../services/fitment.js';
import { isGone, orderShops, stateOf } from '../services/orders.js';
import { categoryIn, perPeriod, splitBy, totals } from '../services/sales.js';
import { api, newId } from '../services/storage.js';
import { dateText, inr, plural, searchable } from '../services/text.js';
import { Acts, Bars, Do, Status, Table, Tabs } from '../live/parts.jsx';
import { AddressLines } from '../components/AddressForm.jsx';
import { isSeller, longEnough, ROLES } from '../components/LoginDialog.jsx';
import { Confirm, Dialog, Empty, Field, isEmail, isPhone, Loading, need, Note, useForm } from '../components/ui.jsx';

// A long list, some rows at a time.
export function Paged({ list, size = 20, children }) {
  const [page, setPage] = useState(1), pages = Math.max(1, Math.ceil(list.length / size)), at = Math.min(page, pages);
  return <>{children(list.slice((at - 1) * size, at * size))}{pages > 1 && <nav className="pager" aria-label="Pages" style={{ marginTop: 16 }}>{Array.from({ length: pages }, (_, i) => i + 1).filter((n) => n === 1 || n === pages || Math.abs(n - at) < 3).map((n, i, all) => <span key={n} className="row-s">{i > 0 && n - all[i - 1] > 1 && <span aria-hidden="true">…</span>}<button type="button" aria-current={n === at ? 'page' : undefined} onClick={() => setPage(n)}><span className="sr">Page </span>{n}</button></span>)}</nav>}</>;
}
export const Find = ({ q, setQ, label }) => <input className="input" type="search" style={{ maxWidth: 320 }} value={q} onChange={(e) => setQ(e.target.value)} placeholder={label} aria-label={label} />;
export const isMechanic = (s) => s.groups.some((g) => ['mechanic', 'service', 'emergency'].includes(g)), isPartsShop = (s) => s.groups.some((g) => ['parts', 'tyres', 'battery', 'electrical'].includes(g));
// Test orders count until the shop is open for real ones, and then only when asked for.
function useCounted() {
  const { orders, site, online } = useStore(), [test, setTest] = useState(!online || !site.ordersOpen), n = orders.filter((o) => o.demo).length;
  return { list: useMemo(() => orders.filter((o) => test || !o.demo), [orders, test]), box: n > 0 && <label className="check"><input type="checkbox" checked={test} onChange={(e) => setTest(e.target.checked)} />Count {plural(n, 'test order')}</label> };
}

// ---- Database: how much there is of everything, with the way to manage it ----
export function DataCentre() {
  const { accounts, shops, products, published, riders, reports, reviews, overrides, refresh, online } = useStore(), { list, box } = useCounted(), t = useMemo(() => totals(list), [list]), stock = products.filter((p) => p.shopId);
  const tile = ([n, label, to, more]) => <Link key={label} to={to}><b>{n}</b>{label}{more && <span className="small soft" style={{ display: 'block' }}>{more}</span>}</Link>, group = (title, tiles) => <section className="stack-s"><h2 className="h3">{title}</h2><div className="stats">{tiles.map(tile)}</div></section>;
  return <><div className="between"><p className="soft measure">{online ? 'Counted from the site’s database. It updates by itself every minute.' : 'Counted from this browser’s demo data.'}</p><span className="row">{box}<Do className="btn line sm" run={() => refresh(true)} done="Numbers are up to date"><RefreshCw size={16} aria-hidden="true" />Refresh</Do></span></div>
    {group('People and places', [[accounts.length, 'Registered users', '/admin/users'], [accounts.filter((a) => a.role === 'customer').length, 'Customers', '/admin/users?show=customer'], [shops.filter(isMechanic).length, 'Mechanics', '/admin/mechanics'], [shops.filter(isPartsShop).length, 'Shops', '/admin/shops'], [riders.length, 'Delivery boys', '/admin/riders', `${riders.filter((r) => r.available && !r.hidden).length} available`]])}
    {group('Orders', [[t.orders, 'Total orders', '/admin/orders?show=all'], [t.active, 'Active orders', '/admin/orders'], [t.completed, 'Completed orders', '/admin/orders?show=done'], [t.cancelled, 'Cancelled orders', '/admin/orders?show=cancelled'], [t.declined, 'Declined orders', '/admin/orders?show=declined']])}
    {group('Money', [[inr(t.sales), 'Total sales', '/admin/sales', 'Ordered at a known price'], [inr(t.revenue), 'Revenue', '/admin/sales', 'Money that came in'], [inr(t.pending), 'Pending payments', '/admin/payments', 'Still to be collected'], [inr(t.refunded), 'Refunds', '/admin/payments', t.refundsOpen ? `${t.refundsOpen} more on the way` : 'Paid back']])}
    {group('Products and stock', [[products.length, 'Total products', '/admin/products'], [published.filter((p) => p.shopId && canBuy(p)).length, 'In stock at a shop', '/admin/products?show=sale'], [stock.filter((p) => p.stock > 0 && p.stock <= 5).length, 'Five or fewer left', '/admin/products?show=low'], [stock.filter((p) => p.stock === 0).length, 'Out of stock', '/admin/products?show=out'], [stock.filter((p) => p.stock == null).length, 'Stock not counted', '/admin/products?show=none']])}
    {group('Everything else', [[reviews.length, 'Reviews', '/admin/reports'], [reports.length, 'Open questions and reports', '/admin/reports'], [overrides.length, 'Changes to the catalogue', '/admin/products']])}
    <p className="soft measure">Every change is checked on the server and written down under <Link className="link" to="/admin/activity">Activity</Link>. A copy of the records is under <Link className="link" to="/admin/catalogue">Import and export</Link>.</p></>;
}

// ---- Users: everyone with an account ----
const SHOW = [['', 'All', () => true], ['customer', 'Customers', (a) => a.role === 'customer'], ['shop', 'Shops and mechanics', isSeller], ['admin', 'Admins', (a) => a.role === 'admin'], ['blocked', 'Deactivated', (a) => a.blocked]];
export function Users() {
  const { accounts, shops, orders, removeAccount, saveAccount, account, toast, online, sms } = useStore(), [params, setParams] = useSearchParams(), show = params.get('show') || '', [q, setQ] = useState(''), [ask, setAsk] = useState(null), [edit, setEdit] = useState(null), [look, setLook] = useState(null);
  const is = (SHOW.find(([k]) => k === show) || SHOW[0])[2], list = accounts.filter(is).filter((a) => !q || searchable(`${a.name} ${a.email} ${a.phone}`).includes(searchable(q))).sort((a, b) => b.at - a.at), ordered = useMemo(() => { const m = new Map(); for (const o of orders) m.set(o.accountId, (m.get(o.accountId) || 0) + 1); return m; }, [orders]);
  const block = (a) => saveAccount(a.id, { ...a, blocked: !a.blocked }).then(() => toast(a.blocked ? `${a.name} can sign in again` : `${a.name} is deactivated and signed out`), (e) => toast(e.message));
  return <><div className="between"><Find q={q} setQ={setQ} label="Find by name, number or email" />{online && <button className="btn" onClick={() => setEdit({})}>Add shop account</button>}</div>
    <Tabs label="Users" at={show} set={(k) => setParams(k ? { show: k } : {}, { replace: true })} list={SHOW.map(([k, name, f]) => [k, name, accounts.filter(f).length])} />
    {online && !sms && <p className="small soft measure">Codes by SMS are not switched on, so customers’ mobile numbers are only typed and not checked. Call a customer before you send anything.</p>}
    {list.length ? <Paged list={list}>{(some) => <Table head={['Name', 'Status', 'Account type', 'Orders', 'Created']}>{some.map((a) => <tr key={a.id}><td><b>{a.name}</b>{a.id === account.id && ' (you)'}<br /><span className="small soft">{[a.email, a.phone].filter(Boolean).join(', ')}{a.guess && ', number not checked'}</span><Acts><button className="link" onClick={() => setLook(a)}>Details</button>{online && <button className="link" onClick={() => setEdit(a)}>Edit</button>}{a.role !== 'customer' && <Link className="link" to={`/admin/shops/new?owner=${a.id}`}>Add shop</Link>}{a.id !== account.id && <>{online && <button className="link" onClick={() => block(a)}>{a.blocked ? 'Activate' : 'Deactivate'}</button>}<button className="link" onClick={() => setAsk(a)}>Remove</button></>}</Acts></td><td>{a.blocked ? <span className="tag bad">Deactivated</span> : <span className="tag ok">Active</span>}</td><td>{ROLES[a.role]}{a.role !== 'customer' && <><br /><span className="small soft">{plural(shops.filter((s) => s.sellerId === a.id).length, 'shop')}</span></>}</td><td className="num">{ordered.get(a.id) || 0}</td><td>{dateText(a.at)}</td></tr>)}</Table>}</Paged> : <Empty title={q ? 'Nobody matches' : 'Nobody here yet'}>{q ? 'Try part of the name or number.' : 'People who sign in to buy, and the shop accounts you add, are listed here.'}</Empty>}
    {look && <UserDetails a={look} orders={orders.filter((o) => o.accountId === look.id)} onClose={() => setLook(null)} />}
    {edit && <Dialog title={edit.id ? `Edit ${edit.name}` : 'Add account'} onClose={() => setEdit(null)}>{edit.role === 'customer' ? <CustomerForm acc={edit} onDone={() => setEdit(null)} /> : <AccountForm acc={edit} onDone={() => setEdit(null)} />}</Dialog>}
    {ask && <Confirm title={`Remove ${ask.name}?`} text={ask.role === 'customer' ? 'The account is deleted with its saved addresses, and signed out. Its orders stay.' : online ? 'They cannot sign in any more. Their shops and parts stay on the site and move to your account.' : 'The demo account will be deleted. Its shops stay.'} action="Remove account" onClose={() => setAsk(null)} onYes={async () => { await removeAccount(ask.id); toast('Account removed'); }} />}</>;
}
function UserDetails({ a, orders, onClose }) {
  const { online, shops } = useStore(), [more, setMore] = useState(online ? null : { addresses: [] }), [problem, setProblem] = useState('');
  useEffect(() => { if (online) api('GET', 'accounts/' + a.id).then(setMore, (e) => setProblem(e.message)); }, [a.id, online]);
  return <Dialog className="mid" title={a.name} onClose={onClose}><div className="stack"><dl className="dl"><dt>Account type</dt><dd>{ROLES[a.role]}{a.blocked && ', deactivated'}</dd>{a.phone && <><dt>Mobile</dt><dd><a className="link" href={`tel:${a.phone}`}>{a.phone}</a>{a.guess && ', not checked'}</dd></>}{a.email && <><dt>Email</dt><dd>{a.email}</dd></>}<dt>Created</dt><dd>{dateText(a.at)}</dd></dl>
    {problem && <Note kind="bad">{problem}</Note>}{!more && !problem && <Loading rows={1} />}
    {more?.addresses.length > 0 && <section className="stack-s"><h3>Saved addresses</h3>{more.addresses.map((x) => <div key={x.id}>{x.isDefault && <span className="tag ok">Default</span>}<AddressLines a={x} /></div>)}</section>}
    {a.role !== 'customer' && <section className="stack-s"><h3>Shops</h3>{shops.filter((s) => s.sellerId === a.id).map((s) => <Link key={s.id} className="link" to={`/admin/shops/${s.id}`}>{s.name}, {s.city}</Link>)}</section>}
    <section className="stack-s"><h3>Orders</h3>{orders.length ? <div className="rows">{[...orders].sort((x, y) => y.at - x.at).map((o) => <div key={o.id} className="between" style={{ paddingBlock: 10 }}><span><Link className="link code" to={`/admin/orders?show=all&find=${o.id}`}>{o.id}</Link> <span className="small soft">{dateText(o.at)}</span></span><span className="row-s"><Status is={o.status === 'Delivered' ? 'delivered' : isGone(o.status) ? 'cancelled' : 'shipped'}>{o.status}</Status><b className="num">{inr(o.total)}</b></span></div>)}</div> : <p className="soft">No orders yet.</p>}</section></div></Dialog>;
}
function CustomerForm({ acc, onDone }) {
  const { saveAccount, toast } = useStore(), form = useForm({ name: acc.name }, { name: need('the name') }), [busy, setBusy] = useState(false);
  return <form className="form" noValidate onSubmit={async (e) => { e.preventDefault(); if (!form.check()) return; setBusy(true); try { await saveAccount(acc.id, { ...acc, name: form.values.name.trim() }); toast('Account saved'); onDone(); } catch (err) { form.setErrors({ name: err.message }); setBusy(false); } }}><Field label="Name" name="name" form={form} /><p className="small soft">The mobile number {acc.phone} is how this customer signs in, so only the customer can use another one, with a new account.</p><button className="btn" disabled={busy}>Save account</button></form>;
}
function AccountForm({ acc, onDone }) {
  const { saveAccount, account, toast } = useStore(), [busy, setBusy] = useState(false), [problem, setProblem] = useState(''), [fresh, setFresh] = useState(!acc.id);
  const form = useForm({ role: 'seller', name: '', email: '', phone: '', ...acc, password: '' }, { name: need('the name'), email: isEmail, phone: (v) => (v ? isPhone(v) : ''), password: (v) => fresh && longEnough(v) });
  const save = async (e) => {
    e.preventDefault();
    if (!form.check()) return;
    setBusy(true); setProblem('');
    try { await saveAccount(acc.id, form.values); toast(acc.id ? 'Account saved' : `Account added for ${form.values.name}`); onDone(); } catch (err) { setProblem(err.message); setBusy(false); }
  };
  return <form className="form" onSubmit={save} noValidate autoComplete="off"><Field label="Account type" name="role" as="select" form={form}>{Object.entries(ROLES).filter(([r]) => r !== 'customer').map(([r, label]) => <option key={r} value={r}>{label}</option>)}</Field>{form.values.role === 'admin' && <Note kind="warn">An administrator can change everything on the site, including your account.</Note>}<Field label="Name" name="name" form={form} /><Field label="Email" name="email" type="email" form={form} /><Field label="Mobile (optional)" name="phone" type="tel" form={form} hint="Used for sign-in with a code by SMS, once that is switched on." />{/* asked for on purpose, because a browser may fill a saved password into an open box */}{acc.id === account.id ? <p className="small soft">Change your own password under <Link className="link" to="/admin/settings">Website settings</Link>.</p> : fresh ? <Field label={acc.id ? 'New password' : 'First password'} name="password" form={form} autoComplete="off" spellCheck="false" hint={`At least 10 characters. Tell it to the owner, who can change it after signing in.${acc.id ? ' It signs them out everywhere.' : ''}`} /> : <button type="button" className="btn line" style={{ justifySelf: 'start' }} onClick={() => setFresh(true)}>Set a new password</button>}{problem && <Note kind="bad">{problem}</Note>}<button className="btn" disabled={busy}>{acc.id ? 'Save account' : 'Add account'}</button></form>;
}

// ---- Delivery boys ----
const carried = (orders, id) => orders.filter((o) => Object.values(o.riders || {}).some((r) => r?.id === id));
const partsOf = (o, id) => orderShops(o).filter((s) => o.riders?.[s]?.id === id), waiting = (o, id) => partsOf(o, id).some((s) => !isGone(stateOf(o, s)) && stateOf(o, s) !== 'Delivered');
export function Riders() {
  const { riders, orders, put, drop, toast } = useStore(), [q, setQ] = useState(''), [edit, setEdit] = useState(null), [look, setLook] = useState(null), [ask, setAsk] = useState(null);
  const list = riders.filter((r) => !q || searchable(`${r.name} ${r.phone} ${r.areas}`).includes(searchable(q))).sort((a, b) => a.name.localeCompare(b.name)), save = (r, change, say) => put('riders', { ...r, ...change }).then(() => toast(say), () => {});
  return <><div className="between"><Find q={q} setQ={setQ} label="Find by name, number or place" /><button className="btn" onClick={() => setEdit({})}>Add delivery boy</button></div>
    {list.length ? <Paged list={list}>{(some) => <Table head={['Name', 'Status', 'Assigned locations', 'On the way', 'Delivered']}>{some.map((r) => { const own = carried(orders, r.id); return <tr key={r.id}><td><b>{r.name}</b><br /><a className="small link" href={`tel:${r.phone}`}>{r.phone}</a><Acts><button className="link" onClick={() => setLook(r)}>Deliveries</button><button className="link" onClick={() => setEdit(r)}>Edit</button>{!r.hidden && <button className="link" onClick={() => save(r, { available: !r.available }, r.available ? `${r.name} is not available now` : `${r.name} is available`)}>{r.available ? 'Set not available' : 'Set available'}</button>}<button className="link" onClick={() => save(r, { hidden: !r.hidden }, r.hidden ? `${r.name} is active again` : `${r.name} is deactivated`)}>{r.hidden ? 'Activate' : 'Deactivate'}</button><button className="link" onClick={() => setAsk(r)}>Remove</button></Acts></td><td>{r.hidden ? <span className="tag bad">Deactivated</span> : r.available ? <span className="tag ok">Available</span> : <span className="tag warn">Not available</span>}</td><td>{r.areas || 'Anywhere'}</td><td className="num">{own.filter((o) => waiting(o, r.id)).length}</td><td className="num">{own.filter((o) => partsOf(o, r.id).some((s) => stateOf(o, s) === 'Delivered')).length}</td></tr>; })}</Table>}</Paged> : <Empty title={q ? 'Nobody matches' : 'No delivery boys yet'} action={q ? undefined : 'Add delivery boy'} onClick={() => setEdit({})}>{q ? 'Try the name, the number or a town.' : 'Add who brings your orders. Then choose one on each order, and the customer sees the name and number.'}</Empty>}
    {edit && <Dialog title={edit.id ? `Edit ${edit.name}` : 'Add delivery boy'} onClose={() => setEdit(null)}><RiderForm r={edit} onDone={() => setEdit(null)} /></Dialog>}
    {look && <Dialog className="mid" title={`Deliveries of ${look.name}`} onClose={() => setLook(null)}><History r={look} orders={carried(orders, look.id)} /></Dialog>}
    {ask && <Confirm title={`Remove ${ask.name}?`} text={carried(orders, ask.id).some((o) => waiting(o, ask.id)) ? 'There are deliveries on the way with this person. Their orders keep the name and number, but you cannot choose this person again.' : 'You cannot choose this person for new deliveries. Old orders keep the name.'} action="Remove" onClose={() => setAsk(null)} onYes={() => drop('riders', ask.id).then(() => toast(`${ask.name} removed`), () => {})} />}</>;
}
function RiderForm({ r, onDone }) {
  const { put, toast } = useStore(), form = useForm({ name: '', phone: '', areas: '', note: '', available: true, ...r }, { name: need('the name'), phone: isPhone }), [busy, setBusy] = useState(false), v = form.values;
  return <form className="form" noValidate onSubmit={async (e) => { e.preventDefault(); if (!form.check()) return; setBusy(true); try { await put('riders', { ...v, id: r.id || newId('rider'), name: v.name.trim(), at: r.at || Date.now() }); toast(r.id ? 'Saved' : `${v.name.trim()} added`); onDone(); } catch (err) { form.setErrors({ phone: err.message }); setBusy(false); } }}>
    <Field label="Name" name="name" form={form} /><Field label="Mobile number" name="phone" type="tel" form={form} hint="The customer sees it once an order is assigned." /><Field label="Assigned locations" name="areas" form={form} placeholder={AREA} hint="Towns or areas, separated by commas." /><Field label="Note (optional)" name="note" form={form} placeholder="Bike number, working hours" hint="Only you see this." />
    <label className="check"><input type="checkbox" checked={!!v.available} onChange={(e) => form.set('available', e.target.checked)} />Available for deliveries now</label><button className="btn" disabled={busy}>{r.id ? 'Save' : 'Add delivery boy'}</button></form>;
}
const History = ({ r, orders }) => (orders.length ? <div className="rows">{[...orders].sort((a, b) => b.at - a.at).map((o) => <div key={o.id} className="between" style={{ paddingBlock: 12 }}><span><Link className="link code" to={`/admin/orders?show=all&find=${o.id}`}>{o.id}</Link> <span className="small soft">{dateText(o.at)}, {o.customer}<br />{[o.address.line, o.address.city, o.address.pin].filter(Boolean).join(', ')}</span></span>{partsOf(o, r.id).map((s) => <Status key={s} is={stateOf(o, s) === 'Delivered' ? 'delivered' : isGone(stateOf(o, s)) ? 'cancelled' : 'shipped'}>{stateOf(o, s)}</Status>)}</div>)}</div> : <p className="soft">No deliveries yet. Choose this person on an order under Orders.</p>);

// ---- Sales ----
const PERIODS = [['day', 'Daily'], ['week', 'Weekly'], ['month', 'Monthly'], ['year', 'Yearly']], SPAN = { day: 'the last 14 days', week: 'the last 12 weeks, from Monday', month: 'the last 12 months', year: 'the last 5 years' };
export function Sales() {
  const { productById } = useStore(), { list, box } = useCounted(), [kind, setKind] = useState('day'), t = useMemo(() => totals(list), [list]), rows = useMemo(() => perPeriod(list, kind), [list, kind]), cats = useMemo(() => splitBy(list, categoryIn(productById)).slice(0, 12), [list, productById]), shops = useMemo(() => splitBy(list, (l) => l.shop || 'Sparefixer').slice(0, 12), [list]), share = (n) => (t.orders ? `${Math.round((n / t.orders) * 100)}% of all orders` : '');
  if (!list.length) return <>{box}<Empty title="No sales yet">Orders are added up here as soon as the first one comes in.</Empty></>;
  const stat = (n, label, more) => <div key={label}><b>{n}</b>{label}{more && <span className="small soft" style={{ display: 'block' }}>{more}</span>}</div>;
  return <><div className="between"><Tabs label="Period" at={kind} set={setKind} list={PERIODS} />{box}</div>
    <section className="sheet stack"><div><h2>Sales, {SPAN[kind]}</h2><p className="soft">{inr(rows.reduce((n, r) => n + r.sales, 0))} from {plural(rows.reduce((n, r) => n + r.orders, 0), 'order')}</p></div><Columns rows={rows} />
      <details><summary className="link small">Show as a table</summary><Table head={['Period', 'Orders', 'Sales']}>{[...rows].reverse().map((r) => <tr key={r.label}><td>{r.label}</td><td className="num">{r.orders}</td><td className="num">{inr(r.sales)}</td></tr>)}</Table></details></section>
    <div className="stats">{stat(inr(t.sales), 'Total sales')}{stat(inr(t.revenue), 'Revenue', 'Money that came in')}{stat(inr(t.average), 'Average order')}{stat(inr(t.refunded), 'Refunds', t.refundsOpen ? `${t.refundsOpen} more on the way` : 'Paid back')}</div>
    <div className="stats">{stat(t.orders, 'Total orders')}{stat(t.cancelled, 'Cancelled orders', share(t.cancelled))}{stat(t.declined, 'Declined orders', share(t.declined))}</div>
    <div className="cols" style={{ alignItems: 'start' }}><section className="sheet stack"><h2>Sales by category</h2>{cats.length ? <Bars list={cats.map(([k, n]) => [k, n, inr(n)])} /> : <p className="soft">No order has a price yet.</p>}</section><section className="sheet stack"><h2>Sales by seller</h2>{shops.length ? <Bars list={shops.map(([k, n]) => [k, n, inr(n)])} /> : <p className="soft">No order has a price yet.</p>}</section></div></>;
}
// One column for each period. Its number shows when it is pointed at, tapped or reached with the keyboard.
function Columns({ rows }) {
  const max = Math.max(...rows.map((r) => r.sales), 1), step = 10 ** Math.floor(Math.log10(max)), top = Math.ceil(max / step) * step, few = rows.length > 6;
  return <div className="columns"><div className="columns-grid" aria-hidden="true"><span>{inr(top)}</span><span>{inr(top / 2)}</span><span>₹0</span></div><ol>{rows.map((r, i) => <li key={r.label} tabIndex={0} aria-label={`${r.label}: ${inr(r.sales)}, ${plural(r.orders, 'order')}`}><i style={{ height: `${(r.sales / top) * 100}%` }} /><span className="tip" aria-hidden="true"><b>{inr(r.sales)}</b><br />{plural(r.orders, 'order')}<br />{r.label}</span><small data-skip={few && i % 2 !== (rows.length - 1) % 2 ? '' : undefined}>{r.label}</small></li>)}</ol></div>;
}
