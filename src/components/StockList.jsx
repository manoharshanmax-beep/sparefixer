import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useStore } from '../context/Store.jsx';
import { CATEGORIES, categoryOf } from '../data/categories.js';
import { inr, loadVehicles, normPart } from '../services/catalogue.js';
import { fromMrp } from '../services/fitment.js';
import { newId } from '../services/storage.js';
import { download, parseCsv, plural, searchable, toCsv } from '../services/text.js';
import { LIVE } from '../services/live.js';
import { Confirm, Loading, Note, ProductPhoto } from './ui.jsx';

const numberOf = (p) => normPart(p.brand + p.partNo), sameNo = (a, b) => numberOf(a) === numberOf(b);
// The record of one part at one shop. What the shop had before stays, unless `d` says something new.
const listed = (shop, old, d) => { const { shop: _, ...prev } = old || {}; return { photos: [], price: null, stock: null, ...prev, ...d, id: old?.id || newId('sp'), sellerId: shop.sellerId, shopId: shop.id, at: old?.at || Date.now() }; };

// A row with only a part number, a price and a stock count (the price list) takes everything else from the catalogue. An empty price or stock stays as it was.
function fromRow(r, vehicles, catalogue = []) {
  const bad = (m) => { throw Error(m); };
  const num = (v, whole) => { if (v === '' || v == null) return null; const n = Number(String(v).replace(/[₹,\s]/g, '')); if (!(whole ? Number.isInteger(n) && n >= 0 : n > 0)) bad(`"${v}" is not a valid number`); return n; };
  const known = !r.cat && r.partNo && catalogue.find((p) => normPart(p.partNo) === normPart(r.partNo) && (!r.brand || normPart(p.brand) === normPart(r.brand)));
  if (known) { const price = num(r.price), stock = num(r.stock, true); return { ...fromCatalogue(known), ...(price != null && { price }), ...(stock != null && { stock }) }; }
  if (!r.cat && r.partNo && catalogue.length) bad(`${r.partNo} is not in our catalogue. Add it with “Add one not in the catalogue”`);
  for (const k of ['name', 'brand', 'partNo', 'cat', 'fits']) if (!String(r[k] || '').trim()) bad(`${k} is missing`);
  if (!categoryOf(r.cat)) bad(`"${r.cat}" is not a category id`);
  const universal = /^universal$/i.test(String(r.fits).trim());
  const rules = universal ? [] : String(r.fits).split(';').map((x) => { const [type, make, model, years = ''] = x.trim().split('|'); if (!vehicles[type]?.[make]?.some((m) => m.m === model)) bad(`"${x.trim()}" is not a vehicle we know`); const [y0, y1] = years.split('-').map(Number); return { k: `${type}|${make}|${model}`, ...(y0 && { y0 }), ...(y1 && { y1 }), d: `Listed by the seller for ${model}` }; });
  return { name: String(r.name).trim(), brand: String(r.brand).trim(), partNo: String(r.partNo).trim().replace(/^'/, ''), oem: r.oem || '', cat: r.cat, kind: ['OEM', 'OES'].includes(r.kind) ? r.kind : 'Aftermarket', price: num(r.price), mrp: num(r.mrp), stock: num(r.stock, true), warranty: r.warranty || '', about: r.about || '', universal, rules };
}
const fromCatalogue = ({ id, name, brand, partNo, cat, sub, kind, mrp, about, rules }) => ({ name, brand, partNo, cat, sub, kind, mrp: mrp ?? null, about, rules: rules.map(({ source, s, ...r }) => r), universal: false, from: id });
// Reads a file of parts into the shop. Rows of the price list that were left empty are passed over.
export function useImport(shop, own) {
  const { putMany, catalogue } = useStore(), [report, setReport] = useState(null), [busy, setBusy] = useState(false);
  const importFile = async (file) => {
    if (!file || busy) return;
    setBusy(true); setReport(null);
    const out = { ok: 0, bad: [] }, items = [];
    try {
      if (file.size > 3e6) throw Error('Choose a file under 3 MB.');
      const text = await file.text(), vehicles = await loadVehicles();
      const rows = /\.json$/i.test(file.name) ? JSON.parse(text) : parseCsv(text);
      if (!Array.isArray(rows) || !rows.length) throw Error('The file has no product rows.');
      for (const [i, r] of rows.entries()) {
        if (!r.cat && !r.price && !r.stock) continue;
        try {
          const p = fromRow(r, vehicles, catalogue.data || []), { price, stock } = p, prev = own.find((x) => sameNo(x, p));
          items.push(listed(shop, prev, prev && p.from ? { from: p.from, ...(price && { price }), ...(stock != null && { stock }) } : p));
        } catch (e) { out.bad.push(`Row ${i + 2}: ${e.message}`); }
      }
      const bad = await putMany(items);
      out.ok = items.length - bad.length; out.bad.push(...bad.map((x) => `${items.find((p) => p.id === x.id)?.partNo}: ${x.error}`));
    } catch (e) { out.bad.push(e instanceof SyntaxError ? 'That is not a valid JSON file.' : e.message); }
    setReport(out); setBusy(false);
  };
  const pick = (label, look = 'line sm') => <label className={`btn ${look}`} style={{ cursor: 'pointer' }}>{busy ? 'Reading the file' : label}<input type="file" accept=".csv,.json" className="sr" disabled={busy} onChange={(e) => { importFile(e.target.files[0]); e.target.value = ''; }} /></label>;
  return { pick, note: report && <Note kind={report.bad.length ? 'warn' : 'ok'}>{!report.ok && !report.bad.length ? 'No row had a price or a stock count yet.' : `${plural(report.ok, 'product')} imported.`} {report.bad.slice(0, 8).map((b) => <div key={b}>{b}</div>)}{report.bad.length > 8 && <div>And {report.bad.length - 8} more rows.</div>}</Note> };
}

// Every part number we hold, with this shop's own price and stock where it has one.
function priceList(parts, own) {
  const has = new Map(own.map((p) => [numberOf(p), p]));
  download('sparefixer-price-list.csv', '\uFEFF' + toCsv(['partNo', 'brand', 'name', 'vehicles', 'mrp', 'price', 'stock'], parts.map((p) => { const mine = has.get(numberOf(p)); return { ...p, vehicles: [...new Set(p.rules.map((r) => r.k.split('|')[2]))].slice(0, 6).join(', '), mrp: p.mrp ?? '', price: mine?.price ?? '', stock: mine?.stock ?? '' }; })), 'text/csv');
}

// Every part number of the catalogue beside this shop's own price and stock. Used by the shops and for Sparefixer's own stock.
const SHOW = [['', 'All parts'], ['on', 'On sale'], ['off', 'Not on sale']];
export default function StockList({ shop, own, find = '' }) {
  const { catalogue } = useStore(), { pick, note } = useImport(shop, own), [q, setQ] = useState(find), [cat, setCat] = useState(''), [show, setShow] = useState(''), [n, setN] = useState(12);
  const has = new Map(own.map((p) => [numberOf(p), p])), all = catalogue.data || [], words = q.split(/\s+/).map((w) => searchable(w).replace(/s$/, '')).filter(Boolean);
  const list = all.filter((p) => (!cat || p.cat === cat) && (!show || (show === 'on') === has.get(numberOf(p))?.price > 0) && (!words.length || words.every((w) => searchable(`${p.name} ${p.brand} ${p.partNo} ${p.rules.map((r) => r.k).join(' ')}`).includes(w))));
  const cats = CATEGORIES.filter((c) => all.some((p) => p.cat === c.id));
  return <>
    {!LIVE && <><FromMrp shop={shop} parts={list.filter((p) => p.mrp > 0 && !(has.get(numberOf(p))?.price > 0))} has={has} some={!!(cat || words.length)} />
      <div className="sheet stack-s"><h2 className="h3">Many parts? Fill in one list</h2><p className="soft measure">Download the price list, open it in Excel and type your price and stock next to the parts you have. Save it as CSV and upload it here. Empty rows are skipped.</p><div className="row"><button className="btn line sm" disabled={catalogue.loading} onClick={() => priceList(all, own)}>Download price list</button>{pick('Upload filled list', 'sm')}</div>{note}</div></>}
    <input className="input" type="search" value={q} onChange={(e) => { setQ(e.target.value); setN(12); }} placeholder="Swift brake pad, or a part number" aria-label="Search the catalogue" />
    {!LIVE && <div className="chips" role="group" aria-label="Show">{SHOW.map(([k, label]) => <button key={k} className="chip" aria-pressed={show === k} onClick={() => { setShow(k); setN(12); }}>{label}</button>)}</div>}
    <div className="chips slide" role="group" aria-label="Category"><button className="chip" aria-pressed={!cat} onClick={() => setCat('')}>All</button>{cats.map((c) => <button key={c.id} className="chip" aria-pressed={cat === c.id} onClick={() => { setCat(c.id); setN(12); }}>{c.name}</button>)}</div>
    {catalogue.loading ? <Loading /> : <div className="sheet rows" style={{ paddingBlock: 4 }}>{list.slice(0, n).map((p) => { const mine = has.get(numberOf(p)); return <StockRow key={p.id + (mine ? `${mine.price}/${mine.stock}` : '')} p={p} mine={mine} shop={shop} />; })}{!list.length && <p className="soft" style={{ paddingBlock: 20 }}>{show === 'on' ? 'Nothing is on sale here yet.' : 'No part number matches. Add it with the button below.'}</p>}</div>}
    <div className="between">{list.length > n ? <button className="btn line" onClick={() => setN(n + 24)}>Show more</button> : <span />}<Link className="link" to={`/seller/products/new?shop=${shop.id}`}>My part is not in this list</Link></div></>;
}
function StockRow({ p, mine, shop }) {
  const { put, toast } = useStore(), [price, setPrice] = useState(mine?.price ?? ''), [stock, setStock] = useState(mine?.stock ?? ''), [bad, setBad] = useState(''), [busy, setBusy] = useState(false);
  const models = [...new Set(p.rules.map((r) => r.k.split('|')[2]))], same = mine && String(mine.price ?? '') === String(price) && String(mine.stock ?? '') === String(stock);
  const save = async (e) => {
    e.preventDefault();
    if (!(+price > 0 && +price < 1e7)) return setBad('Enter a price above zero');
    if (stock !== '' && !(Number.isInteger(+stock) && +stock >= 0 && +stock < 1e6)) return setBad('Stock must be a whole number');
    setBad(''); setBusy(true);
    try { await put('products', { ...listed(shop, mine, { ...(!mine && fromCatalogue(p)), price: +price, stock: stock === '' ? null : +stock }), ...(mine && !LIVE && { was: mine.stock }) }); } catch (err) { setBusy(false); return setBad(err.message); }
    setBusy(false);
    toast(stock === '' ? `${p.name} is on your shop page. Add a stock count so customers can buy it.` : +stock ? `${p.name} is on sale${shop.house ? '' : ' at your shop'}` : `${p.name} is marked out of stock`, { label: 'See my shop', to: `/shops/${shop.slug}` });
  };
  return <form className="quick" onSubmit={save} noValidate><span className="tile-pic"><ProductPhoto product={p} /></span><div><b>{p.name}</b><p className="small soft">{p.brand} <span className="code">{p.partNo}</span>{p.mrp > 0 && <>, printed MRP {inr(p.mrp)}</>}</p><p className="small faint">For {models.slice(0, 3).join(', ')}{models.length > 3 && ` and ${models.length - 3} more`}</p>{mine && <span className={`tag ${mine.price > 0 && mine.stock > 0 ? 'ok' : 'warn'}`}>{!(mine.price > 0) ? 'No price yet' : mine.stock > 0 ? 'On sale' : mine.stock === 0 ? 'Out of stock' : 'No stock count yet'}</span>}{bad && <p className="err" role="alert">{bad}</p>}</div>
    {mine && LIVE ? <span className="tag ok">On your page</span> : <div className="row-s"><input className="input" inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value)} placeholder="Price ₹" aria-label={`Your price for ${p.partNo}`} /><input className="input" inputMode="numeric" value={stock} onChange={(e) => setStock(e.target.value)} placeholder="Stock" aria-label={`Your stock of ${p.partNo}`} /><button className="btn sm" style={{ minHeight: 44 }} disabled={busy || same}>{mine ? 'Save' : 'Publish'}</button></div>}</form>;
}
// Prices for many parts at once, counted from the MRP the maker prints. The seller types how many pieces there are: nothing here guesses stock.
function FromMrp({ shop, parts, has, some }) {
  const { putMany, toast } = useStore(), [less, setLess] = useState(''), [stock, setStock] = useState(''), [bad, setBad] = useState(''), [ask, setAsk] = useState(false), [busy, setBusy] = useState(false), [failed, setFailed] = useState([]);
  if (!parts.length) return null;
  const check = (e) => {
    e.preventDefault(); const why = !(+less >= 0 && +less < 100) ? 'The discount has to be between 0 and 99' : !(Number.isInteger(+stock) && +stock > 0 && +stock < 1e6) ? 'Type how many pieces of each part you have' : '';
    setBad(why); setAsk(!why);
  };
  const go = async () => {
    setBusy(true); setFailed([]);
    try { const items = parts.map((p) => { const mine = has.get(numberOf(p)); return listed(shop, mine, { ...(!mine && fromCatalogue(p)), price: fromMrp(p.mrp, +less || 0), stock: +stock }); }), no = await putMany(items); setFailed(no.map((x) => `${items.find((p) => p.id === x.id)?.partNo}: ${x.error}`)); toast(`${plural(items.length - no.length, 'part')} on sale`, { label: 'See my shop', to: `/shops/${shop.slug}` }); } catch { /* the store has shown why */ }
    setBusy(false);
  };
  return <form className="sheet stack-s" onSubmit={check} noValidate><h2 className="h3">Use the printed MRP as price</h2><p className="soft measure">{plural(parts.length, 'part')}{some && ' of your search'} without a price {parts.length > 1 ? 'have' : 'has'} an MRP in the maker’s list. Set a price for all of them at once, and change single ones below.</p>
    <div className="row" style={{ alignItems: 'end' }}><label className="field" style={{ width: 170 }}><span>Below MRP (%)</span><input inputMode="decimal" value={less} onChange={(e) => setLess(e.target.value)} placeholder="0" /></label><label className="field" style={{ width: 170 }}><span>Pieces of each part</span><input inputMode="numeric" value={stock} onChange={(e) => setStock(e.target.value)} /></label><button className="btn" disabled={busy}>{busy ? 'Saving' : `Put ${plural(parts.length, 'part')} on sale`}</button></div>
    {bad && <p className="err" role="alert">{bad}</p>}{failed.length > 0 && <Note kind="warn">{failed.slice(0, 5).map((x) => <div key={x}>{x}</div>)}{failed.length > 5 && <div>And {failed.length - 5} more.</div>}</Note>}
    {ask && <Confirm title={`Put ${plural(parts.length, 'part')} on sale?`} text={`Customers can then buy ${stock} of each from ${shop.name}${+less ? `, ${+less}% below the printed MRP` : ' at the printed MRP'}. Only do this for parts you can really supply. Some maker’s lists are from an earlier year, so check the price on the box before you send a part.`} action="Put on sale" onClose={() => setAsk(false)} onYes={go} />}</form>;
}
