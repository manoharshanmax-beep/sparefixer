import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ChevronDown, SlidersHorizontal, X } from 'lucide-react';
import { useStore } from '../context/Store.jsx';
import { CATEGORIES, categoryOf } from '../data/categories.js';
import { typeOf } from '../data/types.js';
import { canBuy, fitFor, priceFor, sure, vehicleName } from '../services/fitment.js';
import { KIND } from '../services/prices.js';
import { onePerPart } from '../services/catalogue.js';
import { metres } from '../services/metres.js';
import { plural } from '../services/text.js';
import ProductCard, { asSold } from './ProductCard.jsx';
import { Dialog, Empty, LoadError, Loading, Note, Plate } from './ui.jsx';

const PER_PAGE = 24;
const SORTS = [['', 'Best match'], ['low', 'Price, low to high'], ['high', 'Price, high to low'], ['new', 'Recently added'], ['near', 'Nearest seller'], ['rated', 'Highest rated']];
const tally = (list, f) => { const m = new Map(); for (const p of list) for (const k of [f(p)].flat()) if (k) m.set(k, (m.get(k) || 0) + 1); return [...m].sort((a, b) => b[1] - a[1]); };
const rating = (reviews, id) => { const r = reviews.filter((x) => x.productId === id); return r.length ? r.reduce((n, x) => n + x.stars, 0) / r.length : 0; };

function Group({ title, children, open }) { return <details open={open}><summary>{title}<ChevronDown size={16} aria-hidden="true" /></summary><div className="opts">{children}</div></details>; }

// One of each kind of part first, then the second of each, so a page is not twelve master cylinders in a row.
export const mixed = (list) => { const seen = {}; return list.map((p) => [seen[p.sub] = (seen[p.sub] || 0) + 1, p]).sort((a, b) => a[0] - b[0]).map((x) => x[1]); };

// “3 verified, 37 to check”: a part that still has to be checked is never counted as one that fits.
export const fitTally = (list, v) => { const ok = list.filter((p) => sure(fitFor(p, v).state)).length, check = list.length - ok; return [ok && `${plural(ok, 'verified part number')}`, check && `${plural(check, 'number')} to check`].filter(Boolean).join(', '); };
// What can be bought now comes first. Then verified fits, and parts that still have to be checked, or that do not fit, under their own heading, so nobody takes them for a sure fit.
export function Cards({ list, vehicle: v, model, className = 'grid' }) {
  const state = (p) => fitFor(p, v).state, at = v?.model, now = new Set(list.filter((p) => canBuy(p) && (!v || state(p) !== 'no'))), rest = list.filter((p) => !now.has(p)), group = [
    [[...now], now.size < list.length && 'Ready to buy', 'In stock at a shop, with the shop’s own price.'],
    [rest.filter((p) => !v || sure(state(p))), v ? 'Verified fit' : now.size > 0 && 'Not sold here yet', !v ? 'We know these parts, but no shop has them on Sparefixer right now.' : `The maker names your version of the ${at}, or the part fits every vehicle.`],
    [rest.filter((p) => v && state(p) === 'maybe'), 'Check before you buy', v?.year ? `The maker lists these for the ${at}, but not for your exact version. Match the part number with your old part. They are not guaranteed to fit.` : `The makers list these for the ${at}. Choose the year and engine, then match the part number with your old part.`],
    [rest.filter((p) => v && state(p) === 'no'), `Not compatible with your ${at}`, 'These are for other vehicles.'],
  ].filter(([l]) => l.length);
  return <div className="stack">{group.map(([l, title, text], g) => <section key={title || 'fit'} className="stack-s">{title && <div style={{ marginBottom: 4 }}><h3>{title}</h3><p className="small soft measure">{text}</p></div>}<div className={className}>{l.map((p, i) => <ProductCard key={p.id} product={p} model={model} eager={!g && i < 2} />)}</div></section>)}</div>;
}

export default function Listing({ products, empty, fixed = {}, sortDefault = '' }) {
  const { bestOffer, vehicle, clearVehicle, setDialog, place, reviews, catalogue } = useStore();
  const [q, setQ] = useSearchParams();
  const [drawer, setDrawer] = useState(false);
  const many = (k) => q.getAll(k);
  const change = (fn) => { const n = new URLSearchParams(q); fn(n); n.delete('page'); setQ(n, { replace: true, preventScrollReset: true }); };
  const flip = (k, v) => change((n) => { const now = n.getAll(k); n.delete(k); (now.includes(v) ? now.filter((x) => x !== v) : [...now, v]).forEach((x) => n.append(k, x)); });
  const one = (k, v) => change((n) => (v ? n.set(k, v) : n.delete(k)));
  // Always your vehicle's parts, also in a search, until someone asks for all of them (fit=0), and then the page says so.
  const fitOn = !!vehicle && q.get('fit') !== '0', fitFlip = () => one('fit', fitOn ? '0' : '');
  const far = (p) => (place && p.shop?.point ? metres(place, p.shop.point) : Infinity);
  const amount = (p) => priceFor(asSold(p, bestOffer?.(p)), vehicle).amount;

  const tests = {
    fit: (p) => !fitOn || fitFor(p, vehicle).state !== 'no',
    cat: (p) => !many('cat').length || many('cat').includes(p.cat),
    sub: (p) => !many('sub').length || many('sub').includes(p.sub),
    maker: (p) => !many('maker').length || many('maker').includes(p.brand),
    kind: (p) => !many('kind').length || many('kind').includes(p.kind),
    type: (p) => !many('type').length || p.universal || p.rules.some((r) => many('type').includes(r.k.split('|')[0])),
    make: (p) => !many('make').length || p.universal || p.rules.some((r) => many('make').includes(r.k.split('|')[1])),
    model: (p) => !q.get('model') || p.universal || p.rules.some((r) => r.k.split('|')[2] === q.get('model')),
    stock: (p) => !q.get('stock') || (p.stock > 0 && !p.paused),
    shop: (p) => !many('shop').length || many('shop').includes(p.shopId),
    away: (p) => !q.get('away') || far(p) <= q.get('away') * 1000,
    stars: (p) => !q.get('stars') || rating(reviews, p.id) >= +q.get('stars'),
    price: (p) => { const lo = +q.get('min'), hi = +q.get('max'); if (!lo && !hi) return true; const a = amount(p); return a && (!lo || a >= lo) && (!hi || a <= hi); },
  };
  // A part that several shops sell is one entry, except when shops themselves are counted.
  const without = (skip) => { const l = products.filter((p) => Object.entries(tests).every(([k, t]) => k === skip || t(p))); return skip === 'shop' ? l : onePerPart(l, vehicle); };
  const list = useMemo(() => {
    const out = without();
    const sort = q.get('sort') ?? sortDefault;
    const by = { low: (p) => amount(p) ?? Infinity, high: (p) => -(amount(p) ?? -1), new: (p) => -(p.at || 0), near: far, rated: (p) => -rating(reviews, p.id) }[sort];
    if (by) return [...out].sort((a, b) => by(a) - by(b));
    const rank = (p) => { const fit = vehicle ? { yes: 0, any: 0, maybe: 1, no: 5 }[fitFor(p, vehicle).state] : 0; return fit + (canBuy(p) || fit > 1 ? 0 : 2); };
    return (q.get('q') || fixed.keepOrder ? [...out] : mixed(out)).sort((a, b) => rank(a) - rank(b));
  }, [products, q, vehicle, place, reviews]); // eslint-disable-line

  if (catalogue.error) return <LoadError retry={catalogue.retry} />;
  if (catalogue.loading) return <Loading rows={4} label="Loading parts" />;

  const boxes = (k, label = (x) => x) => tally(without(k), { cat: (p) => p.cat, sub: (p) => p.sub, maker: (p) => p.brand, kind: (p) => p.kind, type: (p) => [...new Set((p.rules || []).map((r) => r.k.split('|')[0]))], make: (p) => [...new Set((p.rules || []).filter((r) => !many('type').length || many('type').includes(r.k.split('|')[0])).map((r) => r.k.split('|')[1]))], shop: (p) => p.shopId }[k])
    .map(([v, n]) => <label key={v} className="check"><input type="checkbox" checked={many(k).includes(v)} onChange={() => flip(k, v)} /><span>{label(v)}</span><span>{n}</span></label>);
  const shopName = (id) => products.find((p) => p.shopId === id)?.shop?.name || 'Shop';
  const active = [...q.keys()].filter((k) => !['page', 'sort', 'q', 'fit'].includes(k)).length;
  const models = many('make').length === 1 ? tally(without('model'), (p) => [...new Set((p.rules || []).filter((r) => r.k.split('|')[1] === many('make')[0]).map((r) => r.k.split('|')[2]))]) : [];

  const filters = (
    <div className="filters">
      <div className="stack-s">
        {vehicle ? <><Plate vehicle={vehicle} /><label className="check"><input type="checkbox" checked={fitOn} onChange={fitFlip} />Only parts for this vehicle</label><button className="link small" style={{ justifySelf: 'start' }} onClick={() => setDialog({ name: 'vehicle' })}>Change vehicle, year or engine</button><button className="link small" style={{ justifySelf: 'start' }} onClick={clearVehicle}>Show all vehicles</button></>
          : <><p className="small soft">Choose your vehicle to filter by model, year, engine and variant, and to see prices.</p><button className="btn sm" onClick={() => setDialog({ name: 'vehicle' })}>Select your vehicle</button></>}
      </div>
      {!fixed.cat && <Group title="Category" open>{boxes('cat', (c) => categoryOf(c)?.name || c)}</Group>}
      {(fixed.cat || many('cat').length === 1) && <Group title="Part type" open>{boxes('sub')}</Group>}
      <Group title="Part maker" open>{boxes('maker')}</Group>
      <Group title="Genuine or aftermarket" open>{boxes('kind', (k) => KIND[k] || k)}</Group>
      {!vehicle && <Group title="Vehicle type">{boxes('type', (t) => typeOf(t)?.many || t)}</Group>}
      {!vehicle && <Group title="Vehicle make">{boxes('make')}</Group>}
      {!vehicle && models.length > 0 && <Group title="Model" open><label className="field"><span className="sr">Model</span><select value={q.get('model') || ''} onChange={(e) => one('model', e.target.value)}><option value="">All models</option>{models.map(([m, n]) => <option key={m} value={m}>{m} ({n})</option>)}</select></label></Group>}
      {vehicle && <Group title="Price"><form className="row-s" style={{ padding: 4 }} onSubmit={(e) => { e.preventDefault(); const f = new FormData(e.target); change((n) => ['min', 'max'].forEach((k) => (f.get(k) > 0 ? n.set(k, f.get(k)) : n.delete(k)))); }}><input className="input" name="min" inputMode="numeric" defaultValue={q.get('min') || ''} placeholder="From ₹" aria-label="Lowest price" /><input className="input" name="max" inputMode="numeric" defaultValue={q.get('max') || ''} placeholder="To ₹" aria-label="Highest price" /><button className="btn sm">Go</button></form></Group>}
      <Group title="Availability and seller"><label className="check"><input type="checkbox" checked={!!q.get('stock')} onChange={() => one('stock', q.get('stock') ? '' : '1')} />In stock at a shop</label>{boxes('shop', shopName)}
        {place ? <label className="field"><span>Distance from {place.label}</span><select value={q.get('away') || ''} onChange={(e) => one('away', e.target.value)}><option value="">Any distance</option>{[1, 5, 10, 25, 50].map((n) => <option key={n} value={n}>Within {n} km</option>)}</select></label> : <p className="small faint">Set your location to filter by distance.</p>}</Group>
      {reviews.length > 0 && <Group title="Rating"><label className="field"><span className="sr">Rating</span><select value={q.get('stars') || ''} onChange={(e) => one('stars', e.target.value)}><option value="">Any rating</option><option value="4">4 stars and up</option><option value="3">3 stars and up</option></select></label></Group>}
      {active > 0 && <button className="btn line sm" onClick={() => change((n) => [...n.keys()].forEach((k) => !['q', 'sort'].includes(k) && n.delete(k)))}><X size={16} />Clear all filters</button>}
    </div>
  );
  const pages = Math.ceil(list.length / PER_PAGE), page = Math.min(Math.max(1, +q.get('page') || 1), pages || 1);
  const goPage = (n) => { const x = new URLSearchParams(q); x.set('page', n); setQ(x); document.getElementById('results')?.scrollIntoView(); };
  return (
    <div className="with-side" id="results" style={{ scrollMarginTop: 140 }}>
      <aside className="side" aria-label="Filters">{filters}</aside>
      <div className="stack">
        <div className="between">
          <p className="soft" aria-live="polite">{plural(list.length, 'part')}{fitOn ? <> for your {vehicleName(vehicle)}, {list.filter((p) => sure(fitFor(p, vehicle).state)).length} verified. <button className="link" onClick={fitFlip}>Browse all parts</button></> : ''}</p>
          <span className="row-s"><button className="btn line sm side-open" onClick={() => setDrawer(true)}><SlidersHorizontal size={16} />Filters{active ? ` (${active})` : ''}</button>
            <label className="field"><span className="sr">Sort by</span><select value={q.get('sort') ?? sortDefault} onChange={(e) => one('sort', e.target.value)}>{SORTS.filter(([k]) => (k !== 'near' || place) && (k !== 'rated' || reviews.length)).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label></span>
        </div>
        {vehicle && !fitOn && <Note kind="warn"><b>The vehicle filter is off.</b> You are browsing all parts, also ones that do not fit your {vehicleName(vehicle)}. <button className="link" onClick={fitFlip}>Show only parts for my {vehicle.model}</button></Note>}
        {list.length ? <Cards list={list.slice((page - 1) * PER_PAGE, page * PER_PAGE)} vehicle={vehicle} />
          : active ? <Empty title={fitOn ? `No compatible part for your ${vehicleName(vehicle)} with these filters` : 'No parts match these filters'} action="Clear all filters" onClick={() => change((n) => [...n.keys()].forEach((k) => !['q', 'fit'].includes(k) && n.delete(k)))}>Remove a filter to see more.</Empty>
          : empty && !products.length ? empty
          : <Empty title={fitOn ? `No verified compatible part found for your ${vehicleName(vehicle)}` : 'No parts here yet'} action={fitOn ? 'Browse all parts' : undefined} onClick={fitFlip}>{fitOn ? 'Compatible part information is currently unavailable here: the makers’ lists we hold do not name this vehicle. A shop near you can match the number on your old part.' : ''}</Empty>}
        {pages > 1 && <nav className="pager" aria-label="Pages">{Array.from({ length: pages }, (_, i) => i + 1).filter((n) => n === 1 || n === pages || Math.abs(n - page) < 3).map((n, i, arr) => <span key={n} className="row-s">{i > 0 && n - arr[i - 1] > 1 && <span aria-hidden="true">…</span>}<button aria-current={n === page ? 'page' : undefined} onClick={() => goPage(n)}><span className="sr">Page </span>{n}</button></span>)}</nav>}
      </div>
      {drawer && <Dialog title="Filters" className="drawer" onClose={() => setDrawer(false)}>{filters}<button className="btn full" style={{ marginTop: 20 }} onClick={() => setDrawer(false)}>Show {plural(list.length, 'part')}</button></Dialog>}
    </div>
  );
}

export const countByCat = (products) => { const m = {}; for (const c of CATEGORIES) m[c.id] = products.filter((p) => p.cat === c.id); return m; };
