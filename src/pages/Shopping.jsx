import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { Trash2 } from 'lucide-react';
import { useStore } from '../context/Store.jsx';
import { inr, productPath } from '../services/catalogue.js';
import { canOrder, fitFor, orderable, stockText, vehicleName } from '../services/fitment.js';
import { load } from '../services/storage.js';
import { orderTotal } from '../services/orders.js';
import { cost, dateText, plural, totalText } from '../services/text.js';
import { AREA, delivers } from '../data/delivery.js';
import { categoryOf } from '../data/categories.js';
import ProductCard, { Fit, Price, useBuyNow } from '../components/ProductCard.jsx';
import AddressForm, { addressText } from '../components/AddressForm.jsx';
import { Empty, Loading, Note, Plate, ProductPhoto, Qty, useSeo } from '../components/ui.jsx';
import NotFound from './NotFound.jsx';

const sellerName = (p) => p?.shop?.name || 'Sparefixer catalogue';
const priceNote = (price) => ({ mrp: 'Printed MRP', price: 'Seller price', unavailable: 'Price confirmed by phone', gone: 'No longer listed', locked: 'Select a vehicle', unlisted: 'Not listed for this vehicle' }[price.state]);

export function Wishlist() {
  const { data, productById, catalogue, ready } = useStore();
  useSeo('Wishlist', '', { index: false });
  const list = data.wishlist.map((id) => productById.get(id)).filter(Boolean);
  if (catalogue.loading || !ready) return <div className="wrap page"><Loading /></div>;
  return <div className="wrap page"><div className="head"><h1>Wishlist</h1><p className="soft">{list.length > 0 && plural(list.length, 'part')}</p></div>{list.length ? <div className="grid">{list.map((p) => <ProductCard key={p.id} product={p} />)}</div> : <Empty pic="alloy-wheel" title="Nothing saved yet" action="Browse parts" to="/products">Use the heart on any part to keep it here.</Empty>}</div>;
}

export function Compare() {
  const { data, productById, vehicle, toggle, addToCart, catalogue, setDialog } = useStore();
  const buy = useBuyNow();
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
        <thead><tr><th scope="row"><span className="sr">Part</span></th>{list.map((p) => <th key={p.id} scope="col"><div className="photo"><ProductPhoto product={p} /></div><Link className="link" to={productPath(p)}>{p.name}</Link><div className="stack-s" style={{ marginTop: 12 }}><button className="btn sm" disabled={!canOrder(p)} onClick={() => addToCart(p)}>Add to cart</button><button className="btn sm line" disabled={!canOrder(p)} onClick={() => buy(p)}>Buy now</button><button className="btn sm quiet" onClick={() => toggle('compare', p.id)}>Remove</button></div></th>)}</tr></thead>
        <tbody>{rows.map(([label, show]) => <tr key={label}><th scope="row">{label}</th>{list.map((p) => <td key={p.id}>{show(p)}</td>)}</tr>)}</tbody>
      </table></div></div>
  );
}

export function Line({ line, children }) {
  const { product: p, vehicle: v } = line;
  if (!p) return <div className="item"><span className="photo" /><p className="soft">This part is no longer listed.</p><div className="end">{children}</div></div>;
  return (
    <div className="item"><Link className="photo" to={productPath(p)} tabIndex={-1} aria-hidden="true"><ProductPhoto product={p} /></Link>
      <div className="stack-s"><h3><Link to={productPath(p)}>{p.name}</Link></h3><p className="small soft">{p.brand} <span className="code">{p.partNo}</span></p>{v ? <div className="row-s" style={{ flexWrap: 'wrap' }}><Plate vehicle={v} /><Fit product={p} vehicle={v} /></div> : <Fit product={p} vehicle={v} />}<p className="small soft">Seller: {sellerName(p)}. {stockText(p)}</p></div>
      <div className="end">{children}</div></div>
  );
}
export function Totals({ lines, fee }) {
  const sum = lines.reduce((n, l) => n + (l.total || 0), 0);
  const open = lines.filter((l) => !l.total).length;
  const off = lines.reduce((n, l) => n + (l.price.mrp ? (l.price.mrp - l.price.amount) * l.qty : 0), 0);
  return <><p className="total"><span>Subtotal, {plural(lines.reduce((n, l) => n + l.qty, 0), 'item')}</span><span className="num">{totalText(sum, open)}</span></p>{off > 0 && <p className="total" style={{ color: 'var(--ok)' }}><span>Saved against MRP</span><span className="num">{inr(off)}</span></p>}<p className="total"><span>Delivery</span><span className="num">{fee === '' || fee == null ? 'Not set yet' : +fee ? inr(+fee) : 'Free'}</span></p><p className="total big"><span>Total</span><span className="num">{totalText(sum + (+fee || 0), open)}</span></p></>;
}

export function Cart() {
  const { data, lineOf, setQty, dropLine, saveForLater, backToCart, settings, catalogue, ready, live, site } = useStore();
  useSeo('Cart', '', { index: false });
  if (catalogue.loading || !ready) return <div className="wrap page"><Loading /></div>;
  const lines = data.cart.map(lineOf), later = data.later.map(lineOf), good = lines.filter(orderable), stuck = lines.length - good.length;
  return (
    <div className="wrap page stack-l"><h1>Cart</h1>
      {!lines.length ? <Empty pic="maintenance-kit" title="Your cart is empty" action="Look for parts" to="/parts">Add a part and it will stay here, even after you close the browser.</Empty> : (
        <div className="two">
          <div className="sheet rows" style={{ paddingBlock: 4 }}>{lines.map((l) => <Line key={l.key} line={l}>
            <div style={{ textAlign: 'right' }}><b className="num" style={{ fontSize: 18 }}>{l.total ? inr(l.total) : ''}</b><p className="small soft">{priceNote(l.price)}{l.qty > 1 && l.price.amount ? `, ${inr(l.price.amount)} each` : ''}</p></div>
            {l.product && <Qty value={l.qty} max={l.product.stock || 99} label={`Quantity of ${l.product.name}`} onChange={(n) => setQty(l.key, n)} />}
            <div className="row-s"><button className="link small" onClick={() => saveForLater(l.key)}>Save for later</button><button className="icon-btn" aria-label={`Remove ${l.product?.name || 'item'}`} onClick={() => dropLine(l.key)}><Trash2 size={18} /></button></div>
          </Line>)}</div>
          <aside className="sheet stack-s"><h2>Summary</h2><Totals lines={good} fee={settings.deliveryFee} />{stuck > 0 && <Note kind="warn">{plural(stuck, 'item')} not in stock or not listed for your vehicle will stay in your cart and not be ordered.</Note>}
            {good.length ? <Link className="btn full" to="/checkout">Go to checkout</Link> : <button className="btn full" disabled>Go to checkout</button>}<p className="small faint">{!live ? 'Demo checkout. No money is taken.' : site.ordersOpen ? 'Prices and stock are checked again at checkout.' : 'Test mode. Orders are not real yet and nothing is delivered.'}</p></aside>
        </div>)}
      {later.length > 0 && <section><h2>Saved for later</h2><div className="sheet rows" style={{ marginTop: 16, paddingBlock: 4 }}>{later.map((l) => <Line key={l.key} line={l}><button className="btn line sm" onClick={() => backToCart(l.key)}>Move to cart</button><button className="link small" onClick={() => dropLine(l.key)}>Remove</button></Line>)}</div></section>}
    </div>
  );
}

// Checkout offers cash on delivery only. The other names are for orders saved before 24 December 2026.
export const PAID_BY = { cod: 'Cash on delivery', upi: 'UPI', card: 'Debit or credit card' };
export function Checkout() {
  const s = useStore();
  const { account, data, lineOf, settings, update, put, notify, toast, setDialog, catalogue, ready, dialog } = s;
  const [q] = useSearchParams(), nav = useNavigate();
  const now = q.get('buy') === 'now';
  const [quick, setQuick] = useState(() => { try { return JSON.parse(sessionStorage.getItem('sparefixer:buynow')); } catch { return null; } });
  const [where, setWhere] = useState(data.addresses[0]?.id), [adding, setAdding] = useState(false), [busy, setBusy] = useState(false), [problem, setProblem] = useState('');
  useSeo('Checkout', '', { index: false });
  // Sign-in opens over checkout, so the chosen part and quantity are kept.
  useEffect(() => { if (!account) setDialog({ name: 'login', reason: 'Sign in to place your order. Your items are kept.', onCancel: () => nav(-1) }); }, [account]); // eslint-disable-line
  useEffect(() => { if (!data.addresses.some((a) => a.id === where)) setWhere(data.addresses[0]?.id); }, [data.addresses, where]);
  if (catalogue.loading || !ready) return <div className="wrap page"><Loading /></div>;
  const lines = (now ? (quick ? [quick] : []) : data.cart).map(lineOf).filter(orderable);
  if (!lines.length) return <div className="wrap page"><Empty top title="There is nothing to check out" action="Go to cart" to="/cart">Parts must be in stock and listed for your vehicle before they can be ordered.</Empty></div>;
  if (!account) return <div className="wrap page"><Empty top title="Sign in to finish your order" action={dialog ? undefined : 'Sign in'} onClick={() => setDialog({ name: 'login', onCancel: () => {} })}>Your {plural(lines.length, 'item')} will be waiting.</Empty></div>;
  const address = data.addresses.find((a) => a.id === where);
  const place = async () => {
    if (!address) { setProblem('Add a delivery address first.'); setAdding(true); return; }
    if (!delivers(address.pin)) return setProblem(`We do not deliver to ${address.pin} yet, only in the ${AREA} area. Choose another address, or find a parts shop near you on the Shops page.`);
    const short = lines.find((l) => l.product.stock != null && l.qty > l.product.stock);
    if (short) return setProblem(`Only ${short.product.stock} of ${short.product.name} left. Lower the quantity to continue.`);
    setBusy(true); setProblem('');
    const fee = +settings.deliveryFee || 0;
    const order = {
      id: 'SF' + Date.now().toString(36).toUpperCase(), accountId: account.id, customer: account.name, address, payment: 'cod', fee, at: Date.now(), status: 'Placed', log: [{ status: 'Placed', at: Date.now() }], demo: true,
      lines: lines.map((l) => ({ productId: l.id, name: l.product.name, brand: l.product.brand, partNo: l.product.partNo, qty: l.qty, price: l.price.amount || null, basis: l.price.state, sellerId: l.product.sellerId || null, shopId: l.product.shopId || null, shop: sellerName(l.product), vehicle: l.vehicle ? vehicleName(l.vehicle) : 'Universal', car: l.vehicle })),
    };
    order.total = order.lines.reduce((n, l) => n + l.price * l.qty, 0) + fee;
    try {
      await put('orders', order);
      if (!s.online) for (const l of lines) if (l.product.stock != null && l.product.sellerId) { const { shop, ...record } = l.product; await put('products', { ...record, stock: record.stock - l.qty }); }
      await notify(account.id, `Demo order ${order.id} placed`, `/account/orders/${order.id}`);
      for (const id of new Set(order.lines.map((l) => l.sellerId).filter(Boolean))) await notify(id, `New demo order ${order.id} from ${account.name}`, '/seller/orders');
      if (now) { sessionStorage.removeItem('sparefixer:buynow'); } else update((d) => ({ cart: d.cart.filter((c) => !lines.some((l) => l.key === c.key)) }));
      nav(`/order-confirmed/${order.id}`, { replace: true });
    } catch (e) { setProblem(e.message); setBusy(false); }
  };
  return (
    <div className="wrap page stack-l"><div><h1>Checkout</h1><p className="soft">Ordering as {account.name}, {account.email || account.phone}</p></div>
      <div className="two">
        <div className="stack">
          <section className="sheet stack"><div className="between"><h2>Deliver to</h2>{data.addresses.length > 0 && !adding && <button className="link" onClick={() => setAdding(true)}>Add new address</button>}</div>
            {data.addresses.map((a) => <label key={a.id} className="pick"><input type="radio" name="address" checked={where === a.id} onChange={() => setWhere(a.id)} /><span><b>{a.name}</b><br /><span className="soft">{addressText(a)}<br />{a.phone}{!delivers(a.pin) && <><br /><b>We do not deliver to this PIN code yet</b></>}</span></span></label>)}
            {(adding || !data.addresses.length) && <AddressForm start={{ name: account.name, pin: load('pin', '') }} onCancel={data.addresses.length ? () => setAdding(false) : null} onSave={(a) => { update((d) => ({ addresses: [a, ...d.addresses] })); setWhere(a.id); setAdding(false); setProblem(''); toast('Address saved'); }} />}</section>
          <section className="sheet stack"><h2>Payment</h2><p><b>Cash on delivery</b><br /><span className="small soft">Pay when the part reaches you. The price is confirmed by phone before anything is sent.</span></p></section>
        </div>
        <aside className="sheet stack-s"><h2>Order summary</h2><div className="rows">{lines.map((l) => <div key={l.key} style={{ paddingBlock: 12 }} className="stack-s"><div className="between" style={{ flexWrap: 'nowrap', alignItems: 'start' }}><span><b>{l.product.name}</b><br /><span className="small soft">{l.product.brand} <span className="code">{l.product.partNo}</span><br />{l.vehicle ? `For ${vehicleName(l.vehicle)}` : 'Universal'}<br />{sellerName(l.product)}</span></span><span className="num">{cost(l.total)}</span></div>{now ? <Qty value={l.qty} max={l.product.stock || 99} onChange={(qty) => { const n = { ...quick, qty }; setQuick(n); sessionStorage.setItem('sparefixer:buynow', JSON.stringify(n)); }} /> : <span className="small soft">Quantity {l.qty}. <Link className="link" to="/cart">Change</Link></span>}{l.vehicle && fitFor(l.product, l.vehicle).state === 'maybe' && <Fit product={l.product} vehicle={l.vehicle} />}</div>)}</div>
          <Totals lines={lines} fee={settings.deliveryFee} />{problem && <Note kind="bad">{problem}</Note>}<button className="btn full" disabled={busy} onClick={place}>{busy ? 'Placing your order' : 'Place order'}</button><p className="small soft">This is a demo shop. No one will call, no payment is taken and nothing will be delivered.</p></aside>
      </div></div>
  );
}

export function Confirmed() {
  const { id } = useParams(), { orders, accountId, ready } = useStore();
  useSeo('Order confirmed', '', { index: false });
  const o = useMemo(() => orders.find((x) => x.id === id && x.accountId === accountId), [orders, id, accountId]);
  if (!ready) return <div className="wrap page"><Loading /></div>;
  if (!o) return <NotFound title="We could not find that order" text="Orders are visible only to the demo account that placed them." to="/account/orders" action="My orders" />;
  return (
    <div className="wrap page"><div className="sheet stack" style={{ maxWidth: 680 }}><h1>Order placed</h1><p className="soft measure">Order <b className="code">{o.id}</b>, {dateText(o.at)}. {PAID_BY[o.payment]}.</p><Note kind="warn">This is a demo order. It is saved only in this browser, so no one will call and nothing will be delivered. To see the shop’s side, open <Link className="link" to="/admin/orders">Orders in the admin demo</Link>.</Note>
      <div className="rows">{o.lines.map((l) => <div key={l.productId} className="between" style={{ paddingBlock: 10 }}><span>{l.name} <span className="soft small">× {l.qty}, for {l.vehicle}</span></span><span className="num">{cost(l.price * l.qty)}</span></div>)}</div><p className="total big"><span>Total</span><span className="num">{orderTotal(o)}</span></p><p className="small soft">Deliver to {o.address.name}, {addressText(o.address)}</p>
      <div className="row"><Link className="btn" to={`/account/orders/${o.id}`}>View order</Link><Link className="btn line" to="/products">Keep browsing</Link></div></div></div>
  );
}
