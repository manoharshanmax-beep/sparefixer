import { lazy, Suspense, useRef, useState } from 'react';
import { Link, NavLink, Outlet, useNavigate, useOutletContext, useParams, useSearchParams } from 'react-router-dom';
import { Bell, Boxes, ChartNoAxesColumn, ClipboardList, LayoutDashboard, Package, Plus, Settings, Star, Store as Shop } from 'lucide-react';
import { useStore } from '../context/Store.jsx';
import { CATEGORIES, categoryOf, PART_MAKERS } from '../data/categories.js';
import { inr, loadVehicles, normPart } from '../services/catalogue.js';
import { stockText } from '../services/fitment.js';
import { newId } from '../services/storage.js';
import { dateText, download, parseCsv, plural, searchable, toCsv } from '../services/text.js';
import { ChangePassword, isSeller, LoginForm } from '../components/LoginDialog.jsx';
import { kindLabel, OpenState, ShopFront } from '../components/Shops.jsx';
import FitEditor from '../components/FitEditor.jsx';
import PhotoUpload from '../components/PhotoUpload.jsx';
import { Confirm, Empty, Field, Loading, need, Note, priceOk, ProductPhoto, ShopScene, Stars, useForm, useSeo } from '../components/ui.jsx';
import OrderWork from '../components/OrderWork.jsx';
import { stateOf } from '../services/orders.js';
import { LIVE } from '../services/live.js';
import NotFound from './NotFound.jsx';

// With the marketplace server a file is read and checked there, Excel too.
const ImportFile = LIVE ? lazy(() => import('../live/Seller.jsx').then((m) => ({ default: m.ImportFile }))) : null;

export function Sell() {
  const { account, online, ready, setDialog } = useStore(), nav = useNavigate();
  useSeo('Sell on Sparefixer', 'Register your spare parts shop or garage on Sparefixer.');
  return (
    <div className="wrap page"><div className="two" style={{ gridTemplateColumns: undefined }}><div className="stack-l"><div className="sell solo"><div><h1>Put your shop on the map</h1><p className="soft" style={{ fontSize: 18, maxWidth: '50ch' }}>For parts shops, mechanics, tyre and battery shops, and service centres. Register each branch, add photos, and list stock against the vehicles it fits.</p></div><ShopScene /></div>
      <ol className="how">{online ? <li><h3>Ask for an account</h3><p className="soft">Call or message us. We check your shop and give you an email and password to sign in with.</p></li> : <li><h3>Create a seller account</h3><p className="soft">Choose what kind of business you run.</p></li>}<li><h3>Add your shop</h3><p className="soft">Take a photo of the front, set your hours, and pin the exact spot with GPS.</p></li><li><h3>List your parts</h3><p className="soft">Pick them from the catalogue and set your price. Your shop gets its own page and shows on the Shops page.</p></li></ol>
      {!online && <Note>This is a working preview. Shops you add are stored in this browser and are visible to every demo account here, but not on other devices yet.</Note>}</div>
      <aside className="sheet stack"><h2>{isSeller(account) ? 'You are ready to sell' : online ? 'Shop owner sign-in' : 'Create a seller account'}</h2>{!ready ? <Loading rows={2} /> : isSeller(account) ? <Link className="btn" to="/seller">Open seller dashboard</Link> : online ? <><p className="soft">For shops that already have a Sparefixer account.</p><button className="btn" onClick={() => setDialog({ name: 'login', who: 'seller' })}>Sign in to my shop</button><p className="small soft">No account yet, or forgot your password? <Link className="link" to="/contact">Contact Sparefixer</Link>.</p></> : <LoginForm role="seller" roles={['seller', 'mechanic', 'provider', 'centre']} onDone={(a) => nav(isSeller(a) ? '/seller/shops/new' : '/sell')} />}</aside></div></div>
  );
}

const NAV = [['/seller', LayoutDashboard, 'Overview'], ['/seller/shops', Shop, 'My shops'], ['/seller/shops/new', Plus, 'Add new shop'], ['/seller/products', Package, 'Products'], ['/seller/products/quick', Plus, 'Add parts'], ['/seller/inventory', Boxes, 'Inventory and prices'], ['/seller/orders', ClipboardList, 'Orders'], ['/seller/reviews', Star, 'Customer reviews'], ['/seller/analytics', ChartNoAxesColumn, 'Shop analytics'], ['/notifications', Bell, 'Notifications'], ['/seller/settings', Settings, 'Business settings']];
export function SellerLayout() {
  const { account, shops, products, orders, ready, signOut, setDialog, online } = useStore(), nav = useNavigate(), [q] = useSearchParams();
  const boss = account?.role === 'admin'; // the admin works on any shop from here
  const mine = shops.filter((s) => boss || s.sellerId === account?.id).sort((a, b) => a.at - b.at);
  const [pick, setPick] = useState(q.get('shop') || '');
  if (!ready) return <div className="wrap page"><Loading /></div>;
  if (!account && online) return <div className="wrap page"><Empty top title="Sign in to manage your shop" action="Shop owner sign-in" onClick={() => setDialog({ name: 'login', who: 'seller' })}>Use the account Sparefixer made for you.</Empty></div>;
  if (!isSeller(account) && !boss) return <div className="wrap page"><Empty top title="The seller dashboard needs a seller account" action="Create a seller account" to="/sell">{account ? `You are signed in as ${account.name}, which is not a seller account.` : 'Create one, or sign in to one already on this device.'}</Empty>{!account && <button className="btn line" style={{ marginTop: 12 }} onClick={() => setDialog({ name: 'login' })}>Sign in</button>}</div>;
  const shop = mine.find((s) => s.id === pick) || mine[0] || null;
  const ctx = { account, mine, shop, setPick, own: products.filter((p) => (boss ? shop : p.sellerId === account.id) && (!shop || p.shopId === shop.id)), allOwn: products.filter((p) => p.sellerId && (boss || p.sellerId === account.id)), orders: orders.filter((o) => o.lines.some((l) => l.sellerId === account.id && (!shop || l.shopId === shop.id))).sort((a, b) => b.at - a.at) };
  return <div className="wrap page"><div className="dash"><nav className="dash-nav" aria-label="Seller">{mine.length > 0 && <label className="field" style={{ marginBottom: 8 }}><span className="sr">Current shop</span><select value={shop.id} onChange={(e) => setPick(e.target.value)}>{mine.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></label>}{(boss ? [['/admin/shops', Shop, 'Back to all shops'], ...NAV.filter(([to]) => /products|inventory/.test(to))] : NAV).map(([to, I, label]) => <NavLink key={to} to={to} end><I size={17} />{label}</NavLink>)}<button onClick={() => { signOut(); nav('/'); }}>Sign out</button></nav><Outlet context={ctx} /></div></div>;
}
const useSeller = () => useOutletContext();
const lineTotal = (o, id, shopId) => o.lines.filter((l) => l.sellerId === id && (!shopId || l.shopId === shopId)).reduce((n, l) => n + l.price * l.qty, 0);

export function SellerHome() {
  const { account, shop, own, orders, mine } = useSeller(), { notices } = useStore();
  useSeo('Seller dashboard', '', { index: false });
  if (!mine.length) return <Empty top title={`Welcome, ${account.name}`} action="Add my shop" to="/seller/shops/new">Your account starts empty. Add your shop first, then list the parts it stocks.</Empty>;
  const low = own.filter((p) => p.stock != null && p.stock <= 5), open = orders.filter((o) => !['Delivered', 'Cancelled'].includes(stateOf(o, shop.id)));
  const visits = notices.filter((n) => n.to === account.id && n.text.startsWith('Visit request')).sort((a, b) => b.at - a.at);
  return <div className="stack"><div className="between"><div><h1>{shop.name}</h1><p className="row-s soft">{shop.city} <OpenState shop={shop} /></p></div><div className="row"><Link className="btn" to={`/shops/${shop.slug}`}>See my shop page</Link><Link className="btn line" to="/shops">Shops page</Link></div></div>
    <div className="stats"><div><b>{own.length}</b>Products listed</div><div><b>{open.length}</b>Orders to handle</div><div><b>{low.length}</b>Low or out of stock</div><div><b>{visits.length}</b>Visit requests</div></div>
    {!own.length && <Empty title="Your shop is live. Now list your parts" action="Add parts" to="/seller/products/quick">Pick them from the catalogue and set your price and stock. They appear on your shop page straight away.</Empty>}
    {open.length > 0 && <section className="sheet stack-s"><div className="between"><h2>Orders to handle</h2><Link className="link" to="/seller/orders">All orders</Link></div><OrderList orders={open.slice(0, 5)} /></section>}
    {visits.length > 0 && <section className="sheet stack-s"><h2>Visit requests</h2><div className="rows">{visits.slice(0, 5).map((n) => <p key={n.id} style={{ paddingBlock: 10 }}>{n.text.replace('Visit request for ', '')}</p>)}</div></section>}
    {low.length > 0 && <section className="sheet stack-s"><div className="between"><h2>Low stock</h2><Link className="link" to="/seller/inventory">Update stock</Link></div><div className="rows">{low.map((p) => <p key={p.id} className="between" style={{ paddingBlock: 10 }}><span>{p.name} <span className="code soft">{p.partNo}</span></span><span>{stockText(p)}</span></p>)}</div></section>}</div>;
}

export function MyShops() {
  const { mine, setPick, allOwn } = useSeller(), { put, drop, toast } = useStore();
  const [ask, setAsk] = useState(null);
  useSeo('My shops', '', { index: false });
  return <div className="stack"><div className="between"><h1>My shops</h1><Link className="btn" to="/seller/shops/new">Add my shop</Link></div>
    {mine.length ? mine.map((s) => <div key={s.id} className="sheet"><div className="row" style={{ alignItems: 'start' }}><div className="photo cover" style={{ width: 150, aspectRatio: 1.5, borderRadius: 6 }}><ShopFront shop={s} /></div><div className="stack-s" style={{ flex: 1, minWidth: 220 }}><div className="between"><h2>{s.name}</h2><OpenState shop={s} /></div><p className="soft">{kindLabel(s)}<br />{s.address}, {s.city}</p>{s.hidden && <Note kind="bad">Hidden by the admin.</Note>}
      <div className="row"><Link className="btn sm" to="/seller/products" onClick={() => setPick(s.id)}>Manage products</Link><Link className="btn line sm" to={`/seller/shops/${s.id}/edit`}>Edit details</Link><Link className="btn line sm" to={`/seller/shops/${s.id}/edit?step=1`}>Photos</Link><Link className="btn line sm" to={`/seller/shops/${s.id}/edit?step=2`}>Hours and services</Link><Link className="btn line sm" to={`/seller/shops/${s.id}/edit?step=3`}>Move location</Link></div>
      <div className="row"><Link className="link small" to={`/shops/${s.slug}`}>View public page</Link><button className="link small" onClick={async () => { await put('shops', { ...s, closed: !s.closed }); toast(s.closed ? 'Shop reopened' : 'Shop marked temporarily closed. Its products are hidden until you reopen.'); }}>{s.closed ? 'Reopen shop' : 'Close temporarily'}</button><button className="link small" style={{ color: 'var(--bad)' }} onClick={() => setAsk(s)}>Delete shop</button></div></div></div></div>) : <Empty title="No shops yet" action="Add my shop" to="/seller/shops/new">You can register more than one branch under this account.</Empty>}
    {ask && <Confirm title={`Delete ${ask.name}?`} text={`The shop page, map marker and its ${plural(allOwn.filter((p) => p.shopId === ask.id).length, 'product')} will be removed. This cannot be undone.`} action="Delete shop" onClose={() => setAsk(null)} onYes={async () => { for (const p of allOwn.filter((x) => x.shopId === ask.id)) await drop('products', p.id); await drop('shops', ask.id); for (const id of [...ask.photos, ask.logo].filter(Boolean)) await drop('photos', id).catch(() => {}); toast('Shop deleted'); }} />}</div>;
}

const COLUMNS = ['name', 'brand', 'partNo', 'oem', 'cat', 'kind', 'price', 'mrp', 'stock', 'warranty', 'about', 'fits'];
const toRow = (p) => ({ ...p, price: p.price ?? '', mrp: p.mrp ?? '', stock: p.stock ?? '', fits: p.universal ? 'universal' : p.rules.map((r) => `${r.k}|${r.y0 || ''}-${r.y1 || ''}`).join('; ') });
// A row with only a part number, a price and a stock count (the price list) takes everything else from the catalogue. An empty price or stock stays as it was.
export function fromRow(r, vehicles, catalogue = []) {
  const bad = (m) => { throw Error(m); };
  const num = (v, whole) => { if (v === '' || v == null) return null; const n = Number(String(v).replace(/[₹,\s]/g, '')); if (!(whole ? Number.isInteger(n) && n >= 0 : n > 0)) bad(`"${v}" is not a valid number`); return n; };
  const known = !r.cat && r.partNo && catalogue.find((p) => normPart(p.partNo) === normPart(r.partNo) && (!r.brand || normPart(p.brand) === normPart(r.brand)));
  if (known) { const price = num(r.price), stock = num(r.stock, true); return { ...fromCatalogue(known), ...(price != null && { price }), ...(stock != null && { stock }) }; }
  if (!r.cat && r.partNo && catalogue.length) bad(`${r.partNo} is not in our catalogue. Add it with “Add one not in the catalogue”`);
  for (const k of ['name', 'brand', 'partNo', 'cat', 'fits']) if (!String(r[k] || '').trim()) bad(`${k} is missing`);
  if (!categoryOf(r.cat)) bad(`"${r.cat}" is not a category id`);
  const universal = /^universal$/i.test(String(r.fits).trim());
  const rules = universal ? [] : String(r.fits).split(';').map((x) => { const [type, make, model, years = ''] = x.trim().split('|'); if (!vehicles[type]?.[make]?.some((m) => m.m === model)) bad(`"${x.trim()}" is not a vehicle we know`); const [y0, y1] = years.split('-').map(Number); return { k: `${type}|${make}|${model}`, ...(y0 && { y0 }), ...(y1 && { y1 }), d: `Listed by the seller for ${model}` }; });
  return { name: String(r.name).trim(), brand: String(r.brand).trim(), partNo: String(r.partNo).trim().replace(/^'/, ''), oem: r.oem || '', cat: r.cat, kind: r.kind === 'OEM' ? 'OEM' : 'Aftermarket', price: num(r.price), mrp: num(r.mrp), stock: num(r.stock, true), warranty: r.warranty || '', about: r.about || '', universal, rules };
}
const fromCatalogue = ({ id, name, brand, partNo, cat, sub, kind, mrp, about, rules }) => ({ name, brand, partNo, cat, sub, kind, mrp: mrp ?? null, about, rules: rules.map(({ source, s, ...r }) => r), universal: false, from: id });
// Reads a file of parts into the shop. Rows of the price list that were left empty are passed over.
function useImport() {
  const { own, shop } = useSeller(), { put, catalogue } = useStore(), [report, setReport] = useState(null), [busy, setBusy] = useState(false);
  const importFile = async (file) => {
    if (!file || busy) return;
    setBusy(true); setReport(null);
    const out = { ok: 0, bad: [] };
    try {
      if (file.size > 3e6) throw Error('Choose a file under 3 MB.');
      const text = await file.text(), vehicles = await loadVehicles();
      const rows = /\.json$/i.test(file.name) ? JSON.parse(text) : parseCsv(text);
      if (!Array.isArray(rows) || !rows.length) throw Error('The file has no product rows.');
      for (const [i, r] of rows.entries()) { if (!r.cat && !r.price && !r.stock) continue; try { const p = fromRow(r, vehicles, catalogue.data || []); const old = own.find((x) => normPart(x.partNo) === normPart(p.partNo) && normPart(x.brand) === normPart(p.brand)); const { shop: _, ...prev } = old || {}, { price, stock } = p; await put('products', { photos: [], price: null, stock: null, ...prev, ...(old && p.from ? { from: p.from, ...(price && { price }), ...(stock != null && { stock }) } : p), id: old?.id || newId('sp'), sellerId: shop.sellerId, shopId: shop.id, at: old?.at || Date.now() }); out.ok++; } catch (e) { out.bad.push(`Row ${i + 2}: ${e.message}`); } }
    } catch (e) { out.bad.push(e instanceof SyntaxError ? 'That is not a valid JSON file.' : e.message); }
    setReport(out); setBusy(false);
  };
  const pick = (label, look = 'line sm') => <label className={`btn ${look}`} style={{ cursor: 'pointer' }}>{busy ? 'Reading the file' : label}<input type="file" accept=".csv,.json" className="sr" disabled={busy} onChange={(e) => { importFile(e.target.files[0]); e.target.value = ''; }} /></label>;
  return { pick, note: report && <Note kind={report.bad.length ? 'warn' : 'ok'}>{!report.ok && !report.bad.length ? 'No row had a price or a stock count yet.' : `${plural(report.ok, 'product')} imported.`} {report.bad.slice(0, 8).map((b) => <div key={b}>{b}</div>)}{report.bad.length > 8 && <div>And {report.bad.length - 8} more rows.</div>}</Note> };
}
export function SellerProducts() {
  const { own, shop } = useSeller(), { drop, toast, loadMine } = useStore(), { pick, note } = useImport();
  const [ask, setAsk] = useState(null), [q, setQ] = useState('');
  useSeo('My products', '', { index: false });
  if (!shop) return <NeedShop />;
  const list = own.filter((p) => !q || normPart(p.name + p.brand + p.partNo).includes(normPart(q)));
  return <div className="stack"><div className="between"><div><h1>Products</h1><p className="soft">{shop.name}</p></div><div className="row"><Link className="btn" to="/seller/products/quick">Add parts</Link><Link className="btn line" to="/seller/products/new">Add one not in the catalogue</Link></div></div>
    <div className="row"><input className="input" type="search" style={{ maxWidth: 260 }} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find a product" aria-label="Find a product" />{!LIVE && pick('Import CSV or JSON')}<button className="btn line sm" onClick={() => download('sparefixer-products.csv', toCsv(COLUMNS, own.length ? own.map(toRow) : [{ name: 'Brake pad set', brand: 'Bosch', partNo: 'EXAMPLE-1', cat: 'brakes', kind: 'Aftermarket', fits: 'car|Maruti Suzuki|Swift|2018-2021' }]), 'text/csv')}>{own.length ? 'Export CSV' : 'Download CSV template'}</button>{own.length > 0 && <button className="btn line sm" onClick={() => download('sparefixer-products.json', JSON.stringify(own.map((p) => Object.fromEntries(COLUMNS.map((c) => [c, toRow(p)[c] ?? '']))), null, 2), 'application/json')}>Export JSON</button>}</div>
    {LIVE && <Suspense fallback={null}><ImportFile key={shop.id} path={`/seller/shops/${shop.id}/import`} done={loadMine} /></Suspense>}
    {note}
    {list.length ? <div className="sheet scroll-x" style={{ padding: 8 }}><table className="table"><thead><tr><th>Product</th><th>Part number</th><th>Price</th><th>Stock</th><th>Status</th><th><span className="sr">Actions</span></th></tr></thead><tbody>{list.map((p) => <tr key={p.id}><td><div className="row-s"><span className="photo" style={{ width: 44, height: 44, flex: 'none' }}><ProductPhoto product={p} /></span><span>{p.name}<br /><span className="small soft">{p.brand}</span></span></div></td><td className="code">{p.partNo}</td><td className="num">{p.price ? inr(p.price) : 'Not set'}</td><td>{stockText(p)}</td><td>{p.hidden ? <span className="tag bad">Hidden by admin</span> : <span className="tag ok">Published</span>}</td><td className="r"><div className="row-s"><Link className="link" to={`/seller/products/${p.id}`}>Edit</Link><button className="link" onClick={() => setAsk(p)}>Remove</button></div></td></tr>)}</tbody></table></div> : <Empty title={q ? 'No products match' : 'No products yet'} action={q ? undefined : 'Add parts'} to="/seller/products/quick">{q ? 'Try the part number.' : 'Parts you add appear on your shop page and in searches for the vehicles they fit.'}</Empty>}
    {ask && <Confirm title={`Remove ${ask.name}?`} text="It will disappear from your shop page and from search." action="Remove product" onClose={() => setAsk(null)} onYes={async () => { await drop('products', ask.id); toast('Product removed'); }} />}</div>;
}
const NeedShop = () => <Empty top title="Add your shop first" action="Add my shop" to="/seller/shops/new">Products belong to a shop, so customers know where to find them.</Empty>;

// Every part number we hold, with this shop's own price and stock where it has one.
function priceList(parts, own) {
  const has = new Map(own.map((p) => [normPart(p.brand + p.partNo), p]));
  download('sparefixer-price-list.csv', '\uFEFF' + toCsv(['partNo', 'brand', 'name', 'vehicles', 'price', 'stock'], parts.map((p) => { const mine = has.get(normPart(p.brand + p.partNo)); return { ...p, vehicles: [...new Set(p.rules.map((r) => r.k.split('|')[2]))].slice(0, 6).join(', '), price: mine?.price ?? '', stock: mine?.stock ?? '' }; })), 'text/csv');
}

// Pick parts from the catalogue and publish them one by one with a price and stock.
export function QuickAdd() {
  const { shop, own } = useSeller(), { catalogue } = useStore(), { pick, note } = useImport(), [params] = useSearchParams(), [q, setQ] = useState(params.get('find') || ''), [cat, setCat] = useState(''), [n, setN] = useState(12);
  useSeo('Add parts', '', { index: false });
  const has = new Set(own.map((p) => normPart(p.brand + p.partNo)));
  if (!shop) return <NeedShop />;
  const words = q.split(/\s+/).map((w) => searchable(w).replace(/s$/, '')).filter(Boolean);
  const list = (catalogue.data || []).filter((p) => (!cat || p.cat === cat) && (!words.length || words.every((w) => searchable(`${p.name} ${p.brand} ${p.partNo} ${p.rules.map((r) => r.k).join(' ')}`).includes(w) )));
  const cats = CATEGORIES.filter((c) => (catalogue.data || []).some((p) => p.cat === c.id));
  return <div className="stack"><div className="between"><div><h1>Add parts</h1><p className="soft">Set your price and stock, then publish. The part appears at {shop.name} straight away, and customers can buy it once it has both.</p></div><Link className="btn line" to={`/shops/${shop.slug}`}>See my shop page</Link></div>
    {!LIVE && <div className="sheet stack-s"><h2 className="h3">Many parts? Fill in one list</h2><p className="soft measure">Download the price list, open it in Excel and type your price and stock next to the parts you have. Save it as CSV and upload it here. Empty rows are skipped.</p><div className="row"><button className="btn line sm" disabled={catalogue.loading} onClick={() => priceList(catalogue.data || [], own)}>Download price list</button>{pick('Upload filled list', 'sm')}</div>{note}</div>}
    <input className="input" type="search" value={q} onChange={(e) => { setQ(e.target.value); setN(12); }} placeholder="Swift brake pad, or a part number" aria-label="Search the catalogue" />
    <div className="chips slide" role="group" aria-label="Category"><button className="chip" aria-pressed={!cat} onClick={() => setCat('')}>All</button>{cats.map((c) => <button key={c.id} className="chip" aria-pressed={cat === c.id} onClick={() => { setCat(c.id); setN(12); }}>{c.name}</button>)}</div>
    {catalogue.loading ? <Loading /> : <div className="sheet rows" style={{ paddingBlock: 4 }}>{list.slice(0, n).map((p) => <QuickRow key={p.id} p={p} added={has.has(normPart(p.brand + p.partNo))} />)}{!list.length && <p className="soft" style={{ paddingBlock: 20 }}>No part number matches. Add it with the button below.</p>}</div>}
    <div className="between">{list.length > n ? <button className="btn line" onClick={() => setN(n + 24)}>Show more</button> : <span />}<Link className="link" to="/seller/products/new">My part is not in this list</Link></div></div>;
}
function QuickRow({ p, added }) {
  const { shop } = useSeller(), { put, toast } = useStore(), [price, setPrice] = useState(''), [stock, setStock] = useState(''), [bad, setBad] = useState('');
  const models = [...new Set(p.rules.map((r) => r.k.split('|')[2]))];
  const add = async (e) => {
    e.preventDefault();
    if (!(+price > 0 && +price < 1e7)) return setBad('Enter a price above zero');
    if (stock !== '' && !(Number.isInteger(+stock) && +stock >= 0 && +stock < 1e6)) return setBad('Stock must be a whole number');
    setBad('');
    try { await put('products', { ...fromCatalogue(p), id: newId('sp'), price: +price, stock: stock === '' ? null : +stock, photos: [], sellerId: shop.sellerId, shopId: shop.id, at: Date.now() }); } catch (err) { return setBad(err.message); }
    toast(stock === '' ? `${p.name} is on your shop page. Add a stock count so customers can buy it.` : `${p.name} is on sale at your shop`, { label: 'See my shop', to: `/shops/${shop.slug}` });
  };
  return <form className="quick" onSubmit={add} noValidate><span className="tile-pic"><ProductPhoto product={p} /></span><div><b>{p.name}</b><p className="small soft">{p.brand} <span className="code">{p.partNo}</span></p><p className="small faint">For {models.slice(0, 3).join(', ')}{models.length > 3 && ` and ${models.length - 3} more`}</p>{bad && <p className="err" role="alert">{bad}</p>}</div>
    {added ? <span className="tag ok">On your page</span> : <div className="row-s"><input className="input" inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value)} placeholder="Price ₹" aria-label={`Your price for ${p.partNo}`} /><input className="input" inputMode="numeric" value={stock} onChange={(e) => setStock(e.target.value)} placeholder="Stock" aria-label={`Your stock of ${p.partNo}`} /><button className="btn sm" style={{ minHeight: 44 }}>Publish</button></div>}</form>;
}

export function SellerProductForm() {
  const { id } = useParams(), { shop, allOwn } = useSeller();
  const p = id && allOwn.find((x) => x.id === id);
  useSeo(id ? 'Edit product' : 'Add product', '', { index: false });
  if (!shop) return <NeedShop />;
  if (id && !p) return <NotFound title="We could not find that product" text="It may belong to another seller account." to="/seller/products" action="My products" />;
  return <ProductForm key={id || 'new'} product={p} />;
}
function ProductForm({ product }) {
  const was = useRef(product?.stock).current; // the stock this form was opened with
  const { mine, shop } = useSeller(), { catalogue, put, toast } = useStore(), nav = useNavigate(), [params] = useSearchParams();
  const [find, setFind] = useState(params.get('part') || ''), [photos, setPhotos] = useState(product?.photos || []), [rules, setRules] = useState(product?.rules || []), [universal, setUniversal] = useState(!!product?.universal), [problem, setProblem] = useState('');
  const form = useForm({ name: '', brand: '', partNo: '', oem: '', cat: 'brakes', sub: '', kind: 'Aftermarket', price: '', mrp: '', stock: '', warranty: '', contents: '', fitting: '', about: '', paused: 'no', ...product, shopId: product?.shopId || shop.id, specs: (product?.specs || []).map((s) => s.join(': ')).join('\n'), price: product?.price ?? '', mrp: product?.mrp ?? '', stock: product?.stock ?? '', paused: product?.paused ? 'yes' : 'no' },
    { name: need('the product name'), brand: need('the maker'), partNo: need('the part number printed on the box'), price: priceOk, mrp: priceOk, stock: (v) => (v === '' || (Number.isInteger(+v) && +v >= 0 && +v < 1e6) ? '' : 'Enter a whole number, or leave it empty') });
  const v = form.values, code = normPart(find);
  const hits = code.length > 2 ? (catalogue.data || []).filter((p) => normPart(p.partNo).includes(code) || normPart(p.name).includes(code)).slice(0, 6) : [];
  const fill = (p) => { form.setValues((s) => ({ ...s, name: p.name, brand: p.brand, partNo: p.partNo, cat: p.cat, sub: p.sub, kind: p.kind, mrp: s.mrp, about: p.about, from: p.id })); setRules(p.rules.map(({ source, s, ...r }) => r)); setFind(''); toast('Details filled in from the catalogue. Check them against your box.'); };
  const save = async (e) => {
    e.preventDefault();
    if (!form.check()) return;
    if (!universal && !rules.length) return setProblem('Add at least one vehicle this part fits, or mark it as universal.');
    const n = (x) => (x === '' || x == null ? null : Number(x));
    const { shop: _, ...old } = product || {};
    const item = { ...old, ...v, name: v.name.trim(), brand: v.brand.trim(), partNo: v.partNo.trim(), price: n(v.price), mrp: n(v.mrp), stock: n(v.stock), paused: v.paused === 'yes', specs: v.specs.split('\n').map((l) => l.split(':')).filter((x) => x.length > 1 && x[0].trim()).map(([a, ...b]) => [a.trim(), b.join(':').trim()]), photos, rules: universal ? [] : rules, universal, id: product?.id || newId('sp'), sellerId: mine.find((x) => x.id === v.shopId).sellerId, at: product?.at || Date.now() };
    delete item.shop; if (product && !LIVE) item.was = was;
    try { await put('products', item); toast('Product published', { label: 'See my shop', to: `/shops/${mine.find((x) => x.id === item.shopId)?.slug}` }); nav('/seller/products'); } catch (err) { setProblem(err.message); }
  };
  return (
    <form className="stack" onSubmit={save} noValidate><h1>{product ? 'Edit product' : 'Add product'}</h1>
      {!product && <div className="sheet stack-s"><label className="field"><span>Start from a part number</span><input value={find} onChange={(e) => setFind(e.target.value)} placeholder="F 002 H23 605" /><small>We hold {(catalogue.data || []).length} numbers from Bosch, SKF, NGK and Maruti Suzuki lists. Picking one fills in the vehicles too.</small></label>{hits.map((p) => <button type="button" key={p.id} className="pick" onClick={() => fill(p)}><span><b>{p.name}</b> <span className="code">{p.partNo}</span><br /><span className="small soft">{p.brand}, {plural(new Set(p.rules.map((r) => r.k)).size, 'model')}</span></span></button>)}{code.length > 2 && !hits.length && <p className="small soft">No match. Fill in the details below.</p>}</div>}
      <div className="sheet form"><h2>Part</h2><div className="cols"><Field label="Product name" name="name" form={form} /><Field label="Maker" name="brand" form={form} list="makers" /><Field label="Part number" name="partNo" form={form} /></div><datalist id="makers">{PART_MAKERS.map((m) => <option key={m} value={m} />)}</datalist>
        <div className="cols"><Field label="OEM reference (optional)" name="oem" form={form} /><Field label="Category" name="cat" as="select" form={form} onChange={(e) => form.setValues((s) => ({ ...s, cat: e.target.value, sub: '' }))}>{CATEGORIES.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Field><Field label="Part type" name="sub" as="select" form={form}><option value="">Choose</option>{categoryOf(v.cat).subs.map(([s]) => <option key={s}>{s}</option>)}</Field></div>
        <Field label="Genuine or aftermarket" name="kind" as="select" form={form} hint="Choose genuine only when the box carries the vehicle maker’s own label."><option value="Aftermarket">Aftermarket</option><option value="OEM">Genuine OEM</option></Field>
        <div className="stack-s"><span className="legend">Photos</span><p className="small soft">Photograph the actual part or its box. Without a photo we show a picture of the part type, marked as typical.</p><PhotoUpload photos={photos} onChange={setPhotos} label="photo" max={6} /></div></div>
      <div className="sheet form"><h2>Vehicles it fits</h2><label className="check"><input type="checkbox" checked={universal} onChange={(e) => setUniversal(e.target.checked)} />Universal, not tied to a vehicle (oils, tools, some accessories)</label>{!universal && <FitEditor rules={rules} onChange={(r) => { setRules(r); setProblem(''); }} />}</div>
      <div className="sheet form"><h2>Price and stock</h2><div className="cols"><Field label="Selling price (₹)" name="price" inputMode="decimal" form={form} hint="Needed before anyone can buy it." /><Field label="MRP on the box (₹)" name="mrp" inputMode="decimal" form={form} /><Field label="Quantity in stock" name="stock" inputMode="numeric" form={form} hint="Needed before anyone can buy it. It goes down with every order." /></div><div className="cols"><Field label="Shop" name="shopId" as="select" form={form}>{mine.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</Field><Field label="Availability" name="paused" as="select" form={form}><option value="no">Available</option><option value="yes">Not available right now</option></Field></div></div>
      <div className="sheet form"><h2>More details</h2><Field label="Description" name="about" as="textarea" form={form} /><Field label="Specifications" name="specs" as="textarea" form={form} hint="One per line, like “Diameter: 252 mm”." /><div className="cols"><Field label="Warranty (optional)" name="warranty" form={form} /><Field label="In the box (optional)" name="contents" form={form} /><Field label="Fitting notes (optional)" name="fitting" form={form} /></div></div>
      {problem && <Note kind="bad">{problem}</Note>}<div className="row"><button className="btn">Save product</button><Link className="btn quiet" to="/seller/products">Cancel</Link></div></form>
  );
}

export function Inventory() {
  const { own, shop } = useSeller();
  useSeo('Inventory', '', { index: false });
  if (!shop) return <NeedShop />;
  return <div className="stack"><div><h1>Inventory and prices</h1><p className="soft">{shop.name}. Changes save when you leave a box.</p></div>{own.length ? <div className="sheet scroll-x" style={{ padding: 8 }}><table className="table"><thead><tr><th>Product</th><th>Price (₹)</th><th>Stock</th><th>Available</th></tr></thead><tbody>{own.map((p) => <StockRow key={p.id} p={p} />)}</tbody></table></div> : <Empty title="No products yet" action="Add parts" to="/seller/products/quick">Stock and prices will be listed here.</Empty>}</div>;
}
function StockRow({ p }) {
  const { put, toast } = useStore(), [bad, setBad] = useState('');
  const save = async (field, text) => { const n = text.trim() === '' ? null : Number(text); if (n != null && !(field === 'stock' ? Number.isInteger(n) && n >= 0 : n > 0)) return setBad(field); setBad(''); if (n === (p[field] ?? null)) return; const { shop, ...item } = p; await put('products', { ...item, [field]: n }); toast(`${field === 'price' ? 'Price' : 'Stock'} updated for ${p.partNo}`); };
  const box = (field, label) => <><input className="input" style={{ width: 110 }} inputMode="decimal" aria-label={`${label} of ${p.name}`} aria-invalid={bad === field} defaultValue={p[field] ?? ''} key={p[field]} onBlur={(e) => save(field, e.target.value)} />{bad === field && <p className="err">{field === 'stock' ? 'Use a whole number' : 'Use a number above zero'}</p>}</>;
  return <tr><td>{p.name}<br /><span className="small soft">{p.brand} <span className="code">{p.partNo}</span></span></td><td>{box('price', 'Price')}</td><td>{box('stock', 'Stock')}</td><td><label className="check"><input type="checkbox" checked={!p.paused} onChange={async () => { const { shop, ...item } = p; await put('products', { ...item, paused: !p.paused }); }} /><span className="sr">{p.name} available</span></label></td></tr>;
}

function OrderList({ orders }) {
  const { shop } = useSeller();
  return <div className="rows">{orders.map((o) => <div key={o.id} className="stack-s" style={{ paddingBlock: 16 }}><OrderWork o={o} shops={[shop.id]} /></div>)}</div>;
}
export function SellerOrders() { const { orders } = useSeller(), { online } = useStore(); useSeo('Seller orders', '', { index: false }); return <div className="stack"><div><h1>Orders</h1><p className="soft">{online ? 'Orders with parts of the selected shop. New ones show up here within a minute.' : 'Demo orders placed in this browser for the selected shop.'}</p></div>{orders.length ? <div className="sheet" style={{ paddingBlock: 4 }}><OrderList orders={orders} /></div> : <Empty title="No orders yet">When a customer orders one of your parts, it will appear here.</Empty>}</div>; }
export function SellerReviews() { const { shop } = useSeller(), { reviews, productById } = useStore(); useSeo('Customer reviews', '', { index: false }); const list = reviews.filter((r) => r.shopId === shop?.id); return <div className="stack"><h1>Customer reviews</h1>{list.length ? <div className="sheet rows">{list.map((r) => <div key={r.id} style={{ paddingBlock: 12 }}><div className="row"><Stars value={r.stars} /><b>{r.name}</b><span className="small faint">{dateText(r.at)}, {productById.get(r.productId)?.name}</span></div><p>{r.text}</p></div>)}</div> : <Empty title="Not yet rated">Customers can review a part after you mark their order delivered.</Empty>}</div>; }
export function Analytics() {
  const { shop, own, orders, account } = useSeller();
  useSeo('Shop analytics', '', { index: false });
  if (!shop) return <NeedShop />;
  const done = orders.filter((o) => stateOf(o, shop.id) !== 'Cancelled'), units = new Map(), cats = new Map();
  for (const o of done) for (const l of o.lines) if (l.sellerId === account.id && l.shopId === shop.id) units.set(l.name, (units.get(l.name) || 0) + l.qty);
  for (const p of own) cats.set(categoryOf(p.cat).name, (cats.get(categoryOf(p.cat).name) || 0) + 1);
  const bars = (m) => { const list = [...m].sort((a, b) => b[1] - a[1]).slice(0, 8), top = list[0]?.[1]; return <div className="bars">{list.map(([k, n]) => <div key={k}><span>{k}</span><i style={{ width: `${(n / top) * 100}%` }} /><span className="num">{n}</span></div>)}</div>; };
  return <div className="stack"><div><h1>Shop analytics</h1><p className="soft">Counted from this shop’s orders and products. Visits are not tracked yet.</p></div><div className="stats"><div><b>{done.length}</b>Orders</div><div><b>{inr(done.reduce((n, o) => n + lineTotal(o, account.id, shop.id), 0))}</b>Order value</div><div><b>{own.reduce((n, p) => n + (p.stock || 0), 0)}</b>Units in stock</div></div>
    <div className="cols" style={{ gap: 16 }}><section className="sheet stack"><h2>Units ordered</h2>{units.size ? bars(units) : <p className="soft">No orders yet.</p>}</section><section className="sheet stack"><h2>Products by category</h2>{cats.size ? bars(cats) : <p className="soft">No products yet.</p>}</section></div></div>;
}
export function SellerSettings() {
  const { account } = useSeller(), { editAccount, toast, online } = useStore();
  useSeo('Business settings', '', { index: false });
  const form = useForm({ name: account.name, phone: account.phone || '', business: account.business || '' }, { name: need('your name') });
  return <div className="stack"><h1>Business settings</h1><form className="sheet form" onSubmit={async (e) => { e.preventDefault(); if (!form.check()) return; try { await editAccount(account.id, form.values); toast('Settings saved'); } catch { /* the store has shown why */ } }}><div className="cols"><Field label="Contact name" name="name" form={form} /><Field label="Contact mobile" name="phone" type="tel" form={form} />{!online && <Field label="Registered business name (optional)" name="business" form={form} />}</div><button className="btn" style={{ justifySelf: 'start' }}>Save settings</button></form>{online && <ChangePassword />}<p className="soft">Shop hours, photos, services and location are edited per shop in <Link className="link" to="/seller/shops">My shops</Link>. {online ? <>To close this account, <Link className="link" to="/contact">contact Sparefixer</Link>.</> : <>To delete this account, open <Link className="link" to="/account">your profile</Link>.</>}</p></div>;
}
