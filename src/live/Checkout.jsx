import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useStore } from '../context/Store.jsx';
import { load } from '../services/storage.js';
import { plural } from '../services/text.js';
import AddressForm, { addressText } from '../components/AddressForm.jsx';
import { Empty, Loading, Note, Qty, useSeo } from '../components/ui.jsx';
import NotFound from '../pages/NotFound.jsx';
import { call } from './api.js';
import { plain } from './LiveStore.jsx';
import { forVehicle, rupee, Show, Status, TestNote, useLoad } from './parts.jsx';

// Opens Razorpay's own window. The card or UPI details go to Razorpay and never touch this site.
let script;
const razorpay = () => (script ||= new Promise((ok, no) => { const s = document.createElement('script'); s.src = 'https://checkout.razorpay.com/v1/checkout.js'; s.onload = ok; s.onerror = () => { script = null; s.remove(); no(Error('The payment window did not load. Check your internet and try again.')); }; document.head.append(s); }));
export async function payOnline(pay, ref) {
  await razorpay();
  return new Promise((ok, no) => {
    const w = new window.Razorpay({ key: pay.key, order_id: pay.orderId, amount: pay.amount, currency: pay.currency, name: pay.name, description: pay.description, prefill: pay.prefill, theme: { color: '#ff5a1f' },
      handler: (r) => call('POST', `/orders/${ref}/paid`, { razorpay_order_id: r.razorpay_order_id, razorpay_payment_id: r.razorpay_payment_id, razorpay_signature: r.razorpay_signature }).then(ok, no), modal: { ondismiss: () => no(Object.assign(Error('You closed the payment window. The parts are kept for you for 15 minutes.'), { closed: true })) } });
    w.on('payment.failed', () => {}); // Razorpay shows the reason and offers another try itself
    w.open();
  });
}
export function Checkout() {
  const s = useStore(), { account, data, site, toast, setDialog, catalogue, ready, dialog, update, loadMe } = s, [q] = useSearchParams(), nav = useNavigate(), now = q.get('buy') === 'now';
  const [quick, setQuick] = useState(() => { try { return JSON.parse(sessionStorage.getItem('sparefixer:buynow')); } catch { return null; } });
  const [where, setWhere] = useState(''), [adding, setAdding] = useState(false), [pay, setPay] = useState(''), [methods, setMethods] = useState({}), [coupon, setCoupon] = useState(''), [typed, setTyped] = useState(''), [note, setNote] = useState('');
  const [quote, setQuote] = useState(null), [busy, setBusy] = useState(false), [problem, setProblem] = useState(''), key = useRef(crypto.randomUUID());
  useSeo('Checkout', '', { index: false });
  // The sign-in window opens over this page, so nothing chosen here is lost.
  useEffect(() => { if (ready && !account) setDialog({ name: 'login', reason: 'Sign in to place your order. Your items are kept.', onCancel: () => nav(-1) }); }, [ready, account]); // eslint-disable-line
  const saved = data.addresses, address = saved.find((a) => a.id === where) || saved.find((a) => a.isDefault) || saved[0], method = pay || (site.cod ? 'cod' : 'online');
  const items = useMemo(() => (now ? (quick ? [{ offerId: quick.id, qty: quick.qty, vehicle: plain(quick.vehicle) }] : []) : null), [now, quick]), cartKey = data.cart.map((l) => l.key + l.qty).join();
  const ask = { items, addressId: address && !address.id.startsWith('addr-') ? address.id : null, methods, coupon, payment: method };
  useEffect(() => {
    if (!account || (now ? !items.length : !data.cart.length)) return;
    let on = true; const t = setTimeout(() => call('POST', '/checkout/quote', ask).then((r) => { if (on) { setQuote(r); setProblem(''); } }, (e) => on && (e.code === 'empty' ? setQuote({ lines: [] }) : setProblem(e.message))), quote ? 250 : 0);
    return () => { on = false; clearTimeout(t); };
  }, [account?.id, cartKey, items, ask.addressId, coupon, JSON.stringify(methods), method]); // eslint-disable-line
  if (!ready || catalogue.loading) return <div className="wrap page"><Loading /></div>;
  if (!busy && (now ? !quick : !data.cart.length)) return <div className="wrap page"><Empty top title="There is nothing to check out" action="Go to cart" to="/cart">Add a part to your cart first.</Empty></div>;
  if (!account) return <div className="wrap page"><Empty top title="Sign in to finish your order" action={dialog ? undefined : 'Sign in'} onClick={() => setDialog({ name: 'login', reason: 'Your items are kept.', onCancel: () => {} })}>Your parts will be waiting.</Empty></div>;
  if (!quote) return <div className="wrap page">{problem ? <Note kind="bad">{problem}</Note> : <Loading />}</div>;
  const good = quote.lines.filter((l) => !l.problem), bad = quote.lines.filter((l) => l.problem), stuck = quote.shops?.find((x) => x.problem);
  const place = async () => {
    if (!address) { setProblem('Add an address first.'); setAdding(true); return; }
    setBusy(true); setProblem('');
    let ref = '';
    try {
      const r = await call('POST', '/orders', { ...ask, coupon: quote.coupon ? coupon : '', items: items || good.map((l) => ({ offerId: l.offerId, qty: l.qty, vehicle: l.vehicle })), key: key.current, note });
      ref = r.order.id;
      if (!now) update((d) => ({ cart: d.cart.filter((c) => !good.some((l) => l.offerId === c.id && l.qty === c.qty)) })); else sessionStorage.removeItem('sparefixer:buynow');
      if (r.pay) await payOnline(r.pay, ref);
      nav(`/order-confirmed/${ref}`, { replace: true });
    } catch (e) {
      if (ref) { toast(e.message); nav(`/account/orders/${ref}`, { replace: true }); return; } // the order is there, only the payment is open
      if (e.code === 'cart_changed' && e.details) { setQuote(e.details); loadMe().catch(() => {}); }
      setProblem(e.message); setBusy(false); key.current = crypto.randomUUID();
    }
  };
  return (
    <div className="wrap page stack-l"><div><h1>Checkout</h1><p className="soft">Ordering as {account.name}, {account.email || account.phone}</p></div><TestNote />
      <div className="two">
        <div className="stack">
          <section className="sheet stack"><div className="between"><h2>Your address</h2>{saved.length > 0 && !adding && <button className="link" onClick={() => setAdding(true)}>Add new address</button>}</div>
            {saved.map((a) => <label key={a.id} className="pick"><input type="radio" name="address" checked={address?.id === a.id} onChange={() => setWhere(a.id)} /><span><b>{a.name}</b><br /><span className="soft">{addressText(a)}<br />{a.phone}</span></span></label>)}
            {(adding || !saved.length) && <AddressForm start={{ name: account.name, phone: account.phone || '', pin: load('pin', '') }} onCancel={saved.length ? () => setAdding(false) : null} onSave={async ({ id, ...a }) => { try { const r = await call('POST', '/me/addresses', a); await loadMe(); setWhere(r.id); setAdding(false); setProblem(''); toast('Address saved'); } catch (e) { setProblem(e.message); } }} />}</section>
          {quote.shops?.map((x) => <section key={x.id} className="sheet stack-s"><h2 className="h3">From {x.name}, {x.city}</h2><div className="row" role="radiogroup" aria-label={`How to get the parts from ${x.name}`}>{x.canDeliver && <label className="pick" style={{ flex: 1 }}><input type="radio" name={'how' + x.id} checked={x.method === 'delivery'} onChange={() => setMethods({ ...methods, [x.id]: 'delivery' })} /><span><b>Delivery</b><br /><span className="small soft">{x.method === 'delivery' ? (x.shipping ? rupee(x.shipping) : 'No charge') : 'To your address'}</span></span></label>}{x.canPickup && <label className="pick" style={{ flex: 1 }}><input type="radio" name={'how' + x.id} checked={x.method === 'pickup'} onChange={() => setMethods({ ...methods, [x.id]: 'pickup' })} /><span><b>Pick up at the shop</b><br /><span className="small soft">No charge</span></span></label>}</div>{x.problem && <Note kind="bad">{x.problem}</Note>}</section>)}
          <section className="sheet stack"><h2>Payment</h2>
            {site.online && <label className="pick"><input type="radio" name="pay" checked={method === 'online'} onChange={() => setPay('online')} /><span><b>Pay now</b><br /><span className="small soft">UPI, cards, net banking and wallets through Razorpay{site.paymentTest ? ' (test mode, no real money)' : ''}</span></span></label>}
            {site.cod && <label className="pick"><input type="radio" name="pay" checked={method === 'cod'} onChange={() => setPay('cod')} /><span><b>Cash on delivery</b><br /><span className="small soft">Pay when you get the parts.</span></span></label>}
            {!site.cod && !site.online && <Note kind="warn">No way to pay is switched on right now.</Note>}
            <label className="field"><span>Note for the shop (optional)</span><input value={note} maxLength={500} onChange={(e) => setNote(e.target.value)} placeholder="Ring the bell twice" /></label></section>
        </div>
        <aside className="sheet stack-s"><h2>Order summary</h2><div className="rows">{good.map((l) => <div key={l.key} style={{ paddingBlock: 12 }} className="stack-s"><div className="between" style={{ flexWrap: 'nowrap', alignItems: 'start' }}><span><b>{l.name}</b><br /><span className="small soft">{l.brand} <span className="code">{l.partNo}</span><br />For {forVehicle(l.vehicle)}<br />{l.shop}</span></span><span className="num">{rupee(l.total)}</span></div>{now ? <Qty value={l.qty} max={l.available || 99} onChange={(qty) => { const n = { ...quick, qty }; setQuick(n); sessionStorage.setItem('sparefixer:buynow', JSON.stringify(n)); }} /> : <span className="small soft">Quantity {l.qty}. <Link className="link" to="/cart">Change</Link></span>}{l.fit === 'check' && <Note kind="warn">The maker lists your model, but match the number on your old part before you order.</Note>}</div>)}</div>
          {bad.length > 0 && <Note kind="warn">{bad.map((l) => <div key={l.key}><b>{l.name || 'A part'}</b>: {l.problem}</div>)}These stay in your cart and are not ordered.</Note>}
          <form className="row-s" onSubmit={(e) => { e.preventDefault(); setCoupon(typed.trim()); }}><input className="input" value={typed} onChange={(e) => setTyped(e.target.value)} placeholder="Coupon code" aria-label="Coupon code" /><button className="btn line sm" style={{ minHeight: 44 }}>Apply</button></form>
          {quote.coupon && <p className="small" style={{ color: 'var(--ok)' }}>{quote.coupon.code} applied. <button className="link" onClick={() => { setCoupon(''); setTyped(''); }}>Remove</button></p>}{coupon && quote.couponProblem && <p className="err">{quote.couponProblem}</p>}
          <p className="total"><span>Subtotal, {plural(good.reduce((n, l) => n + l.qty, 0), 'item')}</span><span className="num">{rupee(quote.subtotal)}</span></p>{quote.discount > 0 && <p className="total" style={{ color: 'var(--ok)' }}><span>Discount</span><span className="num">− {rupee(quote.discount)}</span></p>}<p className="total"><span>Delivery</span><span className="num">{quote.shipping ? rupee(quote.shipping) : 'Free'}</span></p><p className="total big"><span>Total</span><span className="num">{rupee(quote.total)}</span></p>
          <p className="small faint">{quote.tax != null ? `Includes ${rupee(quote.tax)} GST.` : 'GST is included in the shop’s price where it applies.'}</p>
          {problem && <Note kind="bad">{problem}</Note>}<button className="btn full" disabled={busy || !good.length || !!stuck || (!site.cod && !site.online)} onClick={place}>{busy ? (method === 'online' ? 'Waiting for the payment' : 'Placing your order') : method === 'online' ? `Pay ${rupee(quote.total)}` : 'Place order'}</button></aside>
      </div></div>
  );
}
export function Confirmed() {
  const { id } = useParams(), o = useLoad(`/orders/${id}`, 'order');
  useSeo('Order placed', '', { index: false });
  if (o.error?.status === 404) return <NotFound title="We could not find that order" text="Orders are visible only to the account that placed them." to="/account/orders" action="My orders" />;
  return <div className="wrap page"><Show of={o}>{(v) => <div className="sheet stack" style={{ maxWidth: 680 }}><h1>{v.status === 'payment_pending' ? 'Waiting for your payment' : 'Order placed'}</h1><p className="soft measure">Order <b className="code">{v.id}</b>. {v.payment === 'cod' ? 'Cash on delivery.' : 'Paid online.'} We tell you when the shop accepts it.</p><TestNote />
    <div className="rows">{v.parts.flatMap((p) => p.items).map((l) => <div key={l.id} className="between" style={{ paddingBlock: 10 }}><span>{l.name} <span className="soft small">× {l.qty}, for {forVehicle(l.vehicle)}</span></span><span className="num">{rupee(l.total)}</span></div>)}</div><p className="total big"><span>Total</span><span className="num">{rupee(v.total)}</span></p><p className="small soft">{v.parts.map((p) => `${p.shop.name}: ${p.method === 'pickup' ? `pick up at ${p.shop.address}, ${p.shop.city}` : `deliver to ${addressText(v.address)}`}`).join('. ')}</p><p><Status is={v.status}>{v.label}</Status></p>
    <div className="row"><Link className="btn" to={`/account/orders/${v.id}`}>View order</Link><Link className="btn line" to="/products">Keep browsing</Link></div></div>}</Show></div>;
}
