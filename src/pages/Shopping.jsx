import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { LoaderCircle, Trash2 } from 'lucide-react';
import { useStore } from '../context/Store.jsx';
import { inr, productPath, samePart } from '../services/catalogue.js';
import { lineProblem, plain, stockText, vehicleName } from '../services/fitment.js';
import { plural, totalText } from '../services/text.js';
import { categoryOf } from '../data/categories.js';
import { partTypeByName } from '../data/partTypes.js';
import BuyButtons, { insteadOf, useBuy, useCheckout } from '../components/BuyButtons.jsx';
import ProductCard, { Fit, Price } from '../components/ProductCard.jsx';
import { Next, QuoteTotals, Totals } from '../components/Totals.jsx';
import { Empty, Loading, Note, Plate, ProductPhoto, Qty, useSeo } from '../components/ui.jsx';
import { rupee } from '../live/parts.jsx';

const sellerName = (p) => p?.shop?.name || 'Sparefixer';
const priceNote = (price) => ({ mrp: 'Printed MRP', price: 'Seller price', unavailable: 'Price by phone', gone: 'No longer listed', locked: 'Select a vehicle', unlisted: 'Not compatible' }[price.state]);

export function Wishlist() {
  const { data, productById, catalogue, ready } = useStore();
  useSeo('Wishlist', '', { index: false });
  const list = data.wishlist.map((id) => productById.get(id)).filter(Boolean);
  if (catalogue.loading || !ready) return <div className="wrap page"><Loading /></div>;
  return <div className="wrap page"><div className="head"><h1>Wishlist</h1><p className="soft">{list.length > 0 && plural(list.length, 'part')}</p></div>{list.length ? <div className="grid">{list.map((p) => <ProductCard key={p.id} product={p} />)}</div> : <Empty pic="alloy-wheel" title="Nothing saved yet" action="Browse parts" to="/products">Use the heart on any part to keep it here.</Empty>}</div>;
}

export function Compare() {
  const { data, productById, vehicle, toggle, catalogue, setDialog } = useStore();
  useSeo('Compare parts', '', { index: false });
  const list = data.compare.map((id) => productById.get(id)).filter(Boolean);
  if (catalogue.loading) return <div className="wrap page"><Loading /></div>;
  if (!list.length) return <div className="wrap page"><Empty top title="No parts to compare" action="Browse parts" to="/products">Use the compare button on up to four parts to see them side by side.</Empty></div>;
  const keys = [...new Set(list.flatMap((p) => (p.specs || []).map((s) => s[0])))];
  const rows = [
    ['Price', (p) => <Price product={p} vehicle={vehicle} />], ['Fit', (p) => <Fit product={p} vehicle={vehicle} />],
    ['Maker', (p) => p.brand], ['Part number', (p) => <span className="code">{p.partNo}</span>], ['Type', (p) => (p.kind === 'OEM' ? 'Genuine OEM' : 'Aftermarket')],
    ['Category', (p) => [categoryOf(p.cat).name, p.sub].filter(Boolean).join(', ')], ['Availability', stockText], ['Warranty', (p) => p.warranty || 'Not stated'], ['Seller', (p) => (p.shop ? <Link className="link" to={`/shops/${p.shop.slug}`}>{p.shop.name}</Link> : sellerName(p))],
    ['Description', (p) => <span className="small">{p.about}</span>], ...keys.map((k) => [k, (p) => (p.specs || []).find((s) => s[0] === k)?.[1] || 'Not stated']),
  ];
  return (
    <div className="wrap page"><div className="head"><div><h1>Compare parts</h1><p className="soft">{vehicle ? `Fit and prices shown for your ${vehicleName(vehicle)}` : <button className="link" onClick={() => setDialog({ name: 'vehicle' })}>Select your vehicle to compare fit and price</button>}</p></div></div>
      <div className="scroll-x" tabIndex={0} role="region" aria-label="Comparison table"><table className="compare">
        <thead><tr><th scope="row"><span className="sr">Part</span></th>{list.map((p) => <th key={p.id} scope="col"><div className="photo"><ProductPhoto product={p} /></div><Link className="link" to={productPath(p)}>{p.name}</Link><div className="stack-s" style={{ marginTop: 12 }}><BuyButtons product={p} /><button className="btn sm quiet" onClick={() => toggle('compare', p.id)}>Remove</button></div></th>)}</tr></thead>
        <tbody>{rows.map(([label, show]) => <tr key={label}><th scope="row">{label}</th>{list.map((p) => <td key={p.id}>{show(p)}</td>)}</tr>)}</tbody>
      </table></div></div>
  );
}

export function Line({ line, children }) {
  const { product: p, vehicle: v } = line;
  if (!p) return <div className="item"><span className="photo" /><p className="soft">This part is no longer listed.</p><div className="end">{children}</div></div>;
  return (
    <div className="item"><Link className="photo" to={productPath(p)} tabIndex={-1} aria-hidden="true"><ProductPhoto product={p} /></Link>
      <div className="stack-s"><h3><Link to={productPath(p)}>{p.name}</Link></h3><p className="small soft">{p.brand} <span className="code">{p.partNo}</span></p>{v ? <div className="row-s" style={{ flexWrap: 'wrap' }}><Plate vehicle={v} /><Fit product={p} vehicle={v} /></div> : <Fit product={p} vehicle={v} />}<p className="small soft">Seller: {sellerName(p)}. {p.shop ? stockText(p) : 'We get it from a shop and confirm the price by phone'}</p></div>
      <div className="end">{children}</div></div>
  );
}
const SKIP = 'sparefixer:skip'; // the lines someone unticked, for this tab
export function Cart() {
  const s = useStore(), { data, lineOf, setQty, dropLine, saveForLater, backToCart, settings, catalogue, ready, live, online, site, account, server, toggle, toast, pickVehicle, vehicle, addToCart } = s, checkout = useCheckout(), buy = useBuy();
  const [skip, setSkipState] = useState(() => { try { return JSON.parse(sessionStorage.getItem(SKIP)) || []; } catch { return []; } }), [typed, setTyped] = useState(''), [coupon, setCoupon] = useState(''), [quote, setQuote] = useState(null), [going, setGoing] = useState(false), asked = useRef(0);
  const setSkip = (l) => { setSkipState(l); sessionStorage.setItem(SKIP, JSON.stringify(l)); };
  useSeo('Cart', '', { index: false });
  const lines = data.cart.map(lineOf), later = data.later.map(lineOf), garage = data.vehicles.map((v) => v.id), why = new Map(lines.map((l) => [l.key, lineProblem(l, garage)])), good = lines.filter((l) => !why.get(l.key)), chosen = good.filter((l) => !skip.includes(l.key)), stuck = lines.length - good.length;
  const items = chosen.map((l) => ({ offerId: l.id, qty: l.qty, vehicle: plain(l.vehicle) })), counted = live && !!account, mark = counted && ready ? JSON.stringify([items, coupon]) : '';
  // Signed in, the server counts: delivery, GST and the coupon. It is asked again after every change.
  useEffect(() => {
    if (!mark || !items.length) return setQuote(null);
    const n = ++asked.current, t = setTimeout(() => server('POST', '/checkout/quote', { items, coupon }).then((q) => n === asked.current && setQuote(q), () => n === asked.current && setQuote(null)), 300);
    return () => clearTimeout(t);
  }, [mark]); // eslint-disable-line
  if (catalogue.loading || !ready) return <div className="wrap page"><Loading /></div>;
  const wish = (l) => { if (!data.wishlist.includes(l.id)) toggle('wishlist', l.id); dropLine(l.key); toast('Moved to wishlist', { label: 'Wishlist', to: '/wishlist' }); };
  const sum = chosen.reduce((n, l) => n + (l.total || 0), 0), total = quote ? rupee(quote.total) : totalText(sum + (+settings.deliveryFee || 0), chosen.filter((l) => !l.total).length);
  // What can be done about a part that cannot be ordered. Nothing is taken out or swapped by itself.
  const fix = (l) => { const gone = l.vehicle && !garage.includes(l.vehicle.id), p = l.product, type = p && partTypeByName(p.sub), other = p && !gone && l.price.state !== 'unlisted' && insteadOf(s, p, l.vehicle)[0]; return <Note kind="warn"><b>{why.get(l.key)}.</b> It stays in your cart but cannot be ordered.<span className="row-s" style={{ gap: 14, marginTop: 6, flexWrap: 'wrap' }}>
    {gone && <button className="link small" onClick={() => { const was = vehicle; pickVehicle(l.vehicle); if (was) pickVehicle(was); }}>Add the {l.vehicle.model} back</button>}
    {other && <button className="link small" onClick={() => { if (addToCart(other, l.qty, l.vehicle)) dropLine(l.key); }}>{samePart(other, p) ? `Buy it from ${other.shop.name}` : `Take the ${other.brand} one`} for {inr(other.price)}</button>}
    {p && !gone && l.price.state !== 'unlisted' && !(p.price > 0 && p.stock > 0) && <button className="link small" onClick={() => buy('back', p, l.qty, l.vehicle)}>Notify me</button>}
    {p && type && <Link className="link small" to={`/part/${type.id}`}>Replace it</Link>}<button className="link small" onClick={() => dropLine(l.key)}>Remove</button></span></Note>; };
  return (
    <div className="wrap page stack-l"><h1>Cart</h1>
      {!lines.length ? <Empty pic="maintenance-kit" title="Your cart is empty" action="Look for parts" to="/parts">Add a part and it will stay here, even after you close the browser.</Empty> : (
        <div className="two">
          <div className="stack"><div className="between"><label className="check"><input type="checkbox" checked={!!good.length && chosen.length === good.length} disabled={!good.length} ref={(el) => { if (el) el.indeterminate = chosen.length > 0 && chosen.length < good.length; }} onChange={(e) => setSkip(e.target.checked ? [] : good.map((l) => l.key))} />Select all</label><span className="small soft">{chosen.length} of {plural(good.length, 'part')} selected</span></div>
            <div className="sheet rows" style={{ paddingBlock: 4 }}>{lines.map((l) => <div key={l.key} className="pick-line"><input type="checkbox" aria-label={`Buy ${l.product?.name || 'this part'}`} checked={chosen.some((x) => x.key === l.key)} disabled={!good.some((x) => x.key === l.key)} onChange={(e) => setSkip(e.target.checked ? skip.filter((k) => k !== l.key) : [...skip, l.key])} /><Line line={l}>
              <div style={{ textAlign: 'right' }}><b className="num" style={{ fontSize: 18 }}>{l.total ? inr(l.total) : l.price.state === 'mrp' ? inr(l.price.amount * l.qty) : ''}</b><p className="small soft">{priceNote(l.price)}{l.qty > 1 && l.price.amount ? `, ${inr(l.price.amount)} each` : ''}</p></div>
              {l.product && <Qty value={l.qty} max={Math.max(1, Math.min(99, l.product.stock ?? 99))} label={`Quantity of ${l.product.name}`} onChange={(n) => setQty(l.key, n)} />}
              <div className="row-s" style={{ gap: 14, flexWrap: 'wrap', justifyContent: 'end' }}><button className="link small" onClick={() => saveForLater(l.key)}>Save for later</button>{l.product && <button className="link small" onClick={() => wish(l)}>Move to wishlist</button>}<button className="icon-btn" aria-label={`Remove ${l.product?.name || 'item'}`} onClick={() => dropLine(l.key)}><Trash2 size={18} /></button></div>
            </Line>{why.get(l.key) && <div style={{ gridColumn: 2, margin: '-14px 0 16px' }}>{fix(l)}</div>}</div>)}</div><Link className="btn line" style={{ justifySelf: 'start' }} to="/products">Continue shopping</Link></div>
          <aside className="sheet stack-s"><h2>Summary</h2>
            {counted && <form className="row-s" onSubmit={(e) => { e.preventDefault(); setCoupon(typed.trim()); }}><input className="input" value={typed} onChange={(e) => setTyped(e.target.value)} placeholder="Coupon code" aria-label="Coupon code" /><button className="btn line sm" style={{ minHeight: 44 }}>Apply</button></form>}
            {coupon && quote && (quote.coupon ? <p className="small" style={{ color: 'var(--ok)' }}>{quote.coupon.code} applied. <button className="link" onClick={() => { setCoupon(''); setTyped(''); }}>Remove</button></p> : <p className="err">{quote.couponProblem}</p>)}
            {quote ? <QuoteTotals q={quote} /> : <Totals lines={chosen} fee={live ? null : settings.deliveryFee} unknown={live ? 'Shown at checkout' : undefined} />}{live && !account && <p className="small soft">Sign in at checkout to use a coupon and see delivery and GST.</p>}
            {quote?.lines.filter((l) => l.problem).map((l) => <Note key={l.key} kind="warn"><b>{l.name}</b>: {l.problem}</Note>)}
            {stuck > 0 && <Note kind="warn">{plural(stuck, 'item')} cannot be ordered yet and will stay in your cart.</Note>}
            <Next total={total}><button className="btn full" disabled={!chosen.length || going} onClick={() => { setGoing(true); checkout({ source: 'cart', items, ...(quote?.coupon && { coupon }) }); }}>{going && <LoaderCircle size={16} className="wheel" aria-hidden="true" />}Proceed to checkout</button></Next><p className="small faint">{!live && !online ? 'Demo checkout. No money is taken.' : site.ordersOpen ? 'Prices and stock are checked again at checkout.' : 'Test mode. Orders are not real yet and nothing is delivered.'}</p></aside>
        </div>)}
      {later.length > 0 && <section><h2>Saved for later</h2><div className="sheet rows" style={{ marginTop: 16, paddingBlock: 4 }}>{later.map((l) => <Line key={l.key} line={l}><button className="btn line sm" onClick={() => backToCart(l.key)}>Move to cart</button><button className="link small" onClick={() => dropLine(l.key)}>Remove</button></Line>)}</div></section>}
    </div>
  );
}
