import { useMemo, useState } from 'react';
import { Link, NavLink, useParams } from 'react-router-dom';
import { useStore } from '../context/Store.jsx';
import { CATEGORIES, categoryOf } from '../data/categories.js';
import { logoFile, TYPES, typeOf } from '../data/types.js';
import { addModel, inr, loadVehicles, normPart, productPath, useData } from '../services/catalogue.js';
import { newId } from '../services/storage.js';
import { orderTotal, STATUSES, withPrices } from '../services/orders.js';
import { cost, dateText, download, inSentence, plural, toCsv } from '../services/text.js';
import { addressText } from '../components/AddressForm.jsx';
import { DemoNote, isSeller, ROLES } from '../components/LoginDialog.jsx';
import { kindLabel } from '../components/Shops.jsx';
import PhotoUpload from '../components/PhotoUpload.jsx';
import { Confirm, Dialog, Empty, Field, Loading, MakeLogo, need, Note, priceOk, ProductPhoto, useForm, useSeo } from '../components/ui.jsx';
import NotFound from './NotFound.jsx';

const TABS = { overview: ['Overview', Overview], orders: ['Orders', Orders], users: ['Customers', Users], sellers: ['Sellers', Sellers], shops: ['Shops', Shops], products: ['Products', Products], vehicles: ['Vehicles', Vehicles], makers: ['Manufacturers', Makers], categories: ['Categories', Categories], images: ['Images', Images], reports: ['Reports', Reports], catalogue: ['Import and export', Transfer], settings: ['Website settings', Settings] };
export default function Admin() {
  const { tab = 'overview' } = useParams(), { account, accounts, register, signIn, ready, orders } = useStore(), fresh = orders.filter((o) => o.status === 'Placed').length;
  useSeo('Admin dashboard', '', { index: false });
  if (account?.role !== 'admin') return <div className="wrap page"><div className="sheet stack" style={{ maxWidth: 560 }}><h1>Admin demo</h1><p className="soft">Manage the shops, products and accounts stored in this browser. This is a preview of the admin area, not a secure login. Real access control needs the backend.</p><DemoNote /><button className="btn" onClick={() => { const a = accounts.find((x) => x.role === 'admin'); if (a) signIn(a); else register({ name: 'Demo admin', email: 'admin@demo.sparefixer.com', role: 'admin' }); }}>Open as demo admin</button></div></div>;
  if (!TABS[tab]) return <NotFound to="/admin" action="Admin overview" />;
  const View = TABS[tab][1];
  return <div className="wrap page"><div className="dash"><nav className="dash-nav" aria-label="Admin">{Object.entries(TABS).map(([id, [label]]) => <NavLink key={id} to={id === 'overview' ? '/admin' : `/admin/${id}`} end>{label}{id === 'orders' && fresh > 0 && <span className="tag warn">{fresh} new</span>}</NavLink>)}</nav><div className="stack"><h1>{TABS[tab][0]}</h1>{ready ? <View /> : <Loading />}</div></div></div>;
}
const Table = ({ head, children }) => <div className="sheet scroll-x" style={{ padding: 8 }}><table className="table"><thead><tr>{head.map((h) => <th key={h}>{h}</th>)}</tr></thead><tbody>{children}</tbody></table></div>;
const Find = ({ q, setQ, label }) => <input className="input" type="search" style={{ maxWidth: 320 }} value={q} onChange={(e) => setQ(e.target.value)} placeholder={label} aria-label={label} />;

function Overview() {
  const { accounts, shops, published, orders, reports, products } = useStore();
  const by = CATEGORIES.map((c) => [c.name, published.filter((p) => p.cat === c.id).length]).filter((x) => x[1]).sort((a, b) => b[1] - a[1]);
  return <><p className="soft">Counted from this browser’s demo data and the bundled catalogue.</p><div className="stats"><div><b>{accounts.filter((a) => a.role === 'customer').length}</b>Customers</div><div><b>{accounts.filter(isSeller).length}</b>Sellers</div><div><b>{shops.length}</b>Shops</div><div><b>{published.length}</b>Published products</div><div><b>{orders.length}</b>Demo orders</div><div><b>{reports.length}</b>Open reports</div></div>
    <Note kind="warn">{plural(products.filter((p) => !p.img && !p.photos?.length).length, 'part')} still use our picture of the part type instead of a real photo. <Link className="link" to="/admin/images">See what is missing</Link></Note><section className="sheet stack"><h2>Published products by category</h2><div className="bars">{by.map(([k, n]) => <div key={k}><span>{k}</span><i style={{ width: `${(n / by[0][1]) * 100}%` }} /><span className="num">{n}</span></div>)}</div></section></>;
}
function Orders() {
  const { orders } = useStore();
  if (!orders.length) return <Empty title="No orders yet" action="Browse parts" to="/products">Place an order as a customer and it will appear here.</Empty>;
  return <><p className="soft measure">Call the customer, agree the price, then confirm the order. These are demo orders from this browser only.</p>{[...orders].sort((a, b) => b.at - a.at).map((o) => <OrderCard key={o.id} o={o} />)}</>;
}
function OrderCard({ o }) {
  const { moveOrder } = useStore(), [prices, setPrices] = useState(() => o.lines.map((l) => l.price || '')), [problem, setProblem] = useState('');
  const fresh = o.status === 'Placed', next = STATUSES[STATUSES.indexOf(o.status) + 1];
  const go = () => {
    if (!fresh) return moveOrder(o, next);
    if (!prices.every((p) => +p > 0 && +p < 1e7)) return setProblem('Enter a price above zero for every part.');
    moveOrder(withPrices(o, prices), next);
  };
  return (
    <section className="sheet stack-s"><div className="between"><span><b className="code">{o.id}</b> <span className="small soft">{dateText(o.at)}</span></span><span className="row"><span className="tag">{o.status}</span><b className="num">{orderTotal(o)}</b></span></div>
      <p>{o.address.name}, <a className="link" href={`tel:${o.address.phone}`}>{o.address.phone}</a><br /><span className="small soft">{addressText(o.address)}</span></p>
      <div className="rows">{o.lines.map((l, i) => <div key={l.productId + l.vehicle} className="between" style={{ paddingBlock: 10 }}><span>{l.qty} × {l.name} <span className="code soft">{l.partNo}</span><br /><span className="small soft">{l.brand}, for {l.vehicle}. {l.shop}</span></span>
        {fresh ? <label className="row-s small">Price each (₹)<input className="input" style={{ width: 110 }} inputMode="decimal" value={prices[i]} onChange={(e) => { setPrices(prices.map((p, j) => (j === i ? e.target.value.trim() : p))); setProblem(''); }} aria-label={`Price of ${l.name}`} /></label> : <span className="num">{cost(l.price * l.qty)}</span>}</div>)}</div>
      {problem && <Note kind="bad">{problem}</Note>}
      {next && <div className="row"><button className="btn sm" onClick={go}>{fresh ? 'Confirm order' : `Mark ${next.toLowerCase()}`}</button>{fresh && <button className="btn line sm" onClick={() => moveOrder(o, 'Cancelled')}>Decline order</button>}</div>}</section>
  );
}
function AccountTable({ list, empty }) {
  const { shops, orders, removeAccount, account, toast } = useStore(), [ask, setAsk] = useState(null);
  if (!list.length) return <Empty title={empty}>Demo accounts created in this browser will be listed here.</Empty>;
  return <><Table head={['Name', 'Account type', 'Created', 'Shops', 'Orders', '']}>{list.map((a) => <tr key={a.id}><td>{a.name}<br /><span className="small soft">{a.email}</span></td><td>{ROLES[a.role]}</td><td>{dateText(a.at)}</td><td>{shops.filter((s) => s.sellerId === a.id).length}</td><td>{orders.filter((o) => o.accountId === a.id).length}</td><td className="r">{a.id !== account.id && <button className="link" onClick={() => setAsk(a)}>Remove</button>}</td></tr>)}</Table>{ask && <Confirm title={`Remove ${ask.name}?`} text="The demo account and its cart, addresses and vehicles will be deleted. Its shops and orders stay." action="Remove account" onClose={() => setAsk(null)} onYes={() => { removeAccount(ask.id); toast('Account removed'); }} />}</>;
}
function Users() { const { accounts } = useStore(); return <AccountTable list={accounts.filter((a) => !isSeller(a))} empty="No customers yet" />; }
function Sellers() { const { accounts } = useStore(); return <AccountTable list={accounts.filter(isSeller)} empty="No sellers yet" />; }
function Shops() {
  const { shops, accounts, products, put, toast, notify } = useStore();
  if (!shops.length) return <Empty title="No shops registered">Shops added by seller accounts appear here for moderation.</Empty>;
  return <Table head={['Shop', 'Owner account', 'Products', 'Status', '']}>{shops.map((s) => <tr key={s.id}><td><Link className="link" to={`/shops/${s.slug}`}>{s.name}</Link><br /><span className="small soft">{kindLabel(s)}, {s.city}</span></td><td>{accounts.find((a) => a.id === s.sellerId)?.name || 'Removed'}</td><td>{products.filter((p) => p.shopId === s.id).length}</td><td>{s.hidden ? <span className="tag bad">Hidden</span> : s.closed ? <span className="tag">Closed by seller</span> : <span className="tag ok">Visible</span>}</td><td className="r"><button className="link" onClick={async () => { await put('shops', { ...s, hidden: !s.hidden }); await notify(s.sellerId, `${s.name} was ${s.hidden ? 'made visible' : 'hidden'} by the admin`, '/seller/shops'); toast(s.hidden ? 'Shop is visible again' : 'Shop hidden'); }}>{s.hidden ? 'Show' : 'Hide'}</button></td></tr>)}</Table>;
}
function Products() {
  const { products, put, toast, edits } = useStore(), [q, setQ] = useState(''), [edit, setEdit] = useState(null);
  const list = products.filter((p) => !q || normPart(p.name + p.brand + p.partNo).includes(normPart(q))).slice(0, 60);
  const change = (p, patch) => { if (p.sellerId) { const { shop, ...item } = p; return put('products', { ...item, ...patch.fields, ...('hidden' in patch && { hidden: patch.hidden }) }); } const id = p.fromRef ? 'ref:' + p.id : 'part:' + p.id, old = edits.get(id) || { id }; return put('overrides', { ...old, ...patch, fields: { ...old.fields, ...patch.fields } }); };
  return <><div className="between"><Find q={q} setQ={setQ} label="Find by name or number" /><span className="soft small">Showing {list.length} of {products.length}</span></div>
    <Table head={['Product', 'Part number', 'Source', 'Status', '']}>{list.map((p) => <tr key={p.id}><td><div className="row-s"><span className="photo" style={{ width: 40, height: 40, flex: 'none' }}><ProductPhoto product={p} /></span><span><Link className="link" to={productPath(p)}>{p.name}</Link><br /><span className="small soft">{p.brand}</span></span></div></td><td className="code">{p.partNo}</td><td>{p.shop?.name || 'Catalogue'}</td><td>{p.hidden ? <span className="tag bad">Hidden</span> : p.img || p.photos?.length ? <span className="tag ok">Published</span> : <span className="tag warn">Needs a photo</span>}</td><td><div className="row-s"><button className="link" onClick={() => setEdit(p)}>Edit</button><button className="link" onClick={async () => { await change(p, { hidden: !p.hidden }); toast(p.hidden ? 'Product shown' : 'Product hidden'); }}>{p.hidden ? 'Show' : 'Hide'}</button></div></td></tr>)}</Table>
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
  return <><p className="soft measure">These parts show our picture of the part type. Add a real photo and it becomes the main picture in this browser.</p><div className="between"><Find q={q} setQ={setQ} label="Find by name or number" /><span className="small soft">{plural(list.length, 'part')}{list.length > 30 && ', showing 30'}</span></div>
    <Table head={['Part', 'Part number', 'Add a photo']}>{list.slice(0, 30).map((p) => <tr key={p.id}><td>{p.name}<br /><span className="small soft">{p.brand}, {categoryOf(p.cat).name}</span></td><td className="code">{p.partNo}</td><td><PhotoUpload photos={[]} max={1} label="photo" onChange={async (photos) => { if (!photos.length) return; const e = edits.get('part:' + p.id); await put('overrides', { ...e, id: 'part:' + p.id, fields: { ...e?.fields, photos } }); toast(`Photo added to ${p.partNo}`); }} /></td></tr>)}</Table>
    <section className="sheet stack-s"><h2>Vehicle models without a photo ({models.length})</h2><p className="small soft">Add the file to public/images/vehicles and its path to vehicles.json.</p><p className="small">{models.join(', ')}</p></section></>;
}
function Reports() {
  const { reports, drop, shops, toast } = useStore();
  if (!reports.length) return <Empty title="No open reports">Reports sent from product and shop pages appear here.</Empty>;
  return <div className="sheet rows" style={{ paddingBlock: 4 }}>{[...reports].sort((a, b) => b.at - a.at).map((r) => <div key={r.id} className="between" style={{ paddingBlock: 14 }}><div><b>{r.reason}</b>: {r.label} <span className="tag">{r.kind}</span><p>{r.text}</p><span className="small faint">{r.by}, {dateText(r.at)}</span></div><div className="row"><Link className="btn line sm" to={r.kind === 'shop' ? `/shops/${shops.find((s) => s.id === r.ref)?.slug || 'removed'}` : `/product/x--${r.ref}`}>Open</Link><button className="btn sm" onClick={async () => { await drop('reports', r.id); toast('Report closed'); }}>Close report</button></div></div>)}</div>;
}
const SAVED = ['shops', 'products', 'orders', 'reviews', 'reports', 'overrides'];
function Transfer() {
  const store = useStore(), { products, put, toast } = store, [error, setError] = useState('');
  const load = async (file) => {
    if (!file) return; setError('');
    try { const data = JSON.parse(await file.text()); if (data.app !== 'sparefixer') throw Error('This is not a Sparefixer export file.'); let n = 0; for (const s of SAVED) for (const x of Array.isArray(data[s]) ? data[s] : []) if (x && typeof x.id === 'string') { await put(s, x); n++; } toast(`${plural(n, 'record')} imported`); } catch (e) { setError(e instanceof SyntaxError ? 'That is not a valid JSON file.' : e.message); }
  };
  return <><section className="sheet stack-s"><h2>Catalogue</h2><p className="soft">Every product with its number, category, price and vehicles.</p><button className="btn line" style={{ justifySelf: 'start' }} onClick={() => download('sparefixer-catalogue.csv', toCsv(['id', 'name', 'brand', 'partNo', 'category', 'type', 'price', 'mrp', 'stock', 'vehicles', 'source'], products.map((p) => ({ ...p, category: categoryOf(p.cat).name, type: p.kind, vehicles: [...new Set((p.rules || []).map((r) => r.k.split('|').slice(1).join(' ')))].join('; ') }))), 'text/csv')}>Export catalogue CSV</button></section>
    <section className="sheet stack-s"><h2>This browser’s data</h2><p className="soft">Shops, seller products, orders, reviews and edits. Photos are not included.</p><div className="row"><button className="btn line" onClick={() => download('sparefixer-data.json', JSON.stringify({ app: 'sparefixer', at: Date.now(), ...Object.fromEntries(SAVED.map((s) => [s, store[s === 'products' ? 'products' : s].filter((x) => s !== 'products' || x.sellerId).map(({ shop, ...x }) => (s === 'products' ? x : { ...x, ...(shop && { shop }) }))])) }), 'application/json')}>Export JSON</button><label className="btn line" style={{ cursor: 'pointer' }}>Import JSON<input type="file" accept=".json" className="sr" onChange={(e) => { load(e.target.files[0]); e.target.value = ''; }} /></label></div>{error && <p className="err" role="alert">{error}</p>}</section></>;
}
function Settings() {
  const { settings, setSettings, toast } = useStore();
  const form = useForm({ notice: '', deliveryFee: '', ...settings }, { deliveryFee: (v) => (v === '' || (+v >= 0 && +v < 1e5) ? '' : 'Enter zero or more, or leave it empty') });
  return <form className="sheet form" onSubmit={(e) => { e.preventDefault(); if (form.check()) { setSettings(form.values); toast('Settings saved'); } }}><Field label="Notice above the header" name="notice" form={form} hint="Leave empty to use the standard demo notice." /><Field label="Delivery charge per order (₹)" name="deliveryFee" inputMode="numeric" form={form} hint="Empty shows “Not set yet”. Zero shows “Free”." /><button className="btn" style={{ justifySelf: 'start' }}>Save settings</button></form>;
}
