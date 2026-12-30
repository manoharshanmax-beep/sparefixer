// Buying, one step at a time: vehicle and photos, address, summary, payment, confirmation. The checkout itself is kept by `server` in the store, so going
// back, loading again or signing in on the way loses nothing, and every step is checked there again.
import { useEffect, useRef, useState } from 'react';
import { locale } from '../i18n/index.js';
import { Link, Navigate, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { Banknote, Check, CreditCard, Landmark, LoaderCircle, MapPin, Smartphone, Trash2, Wallet } from 'lucide-react';
import { useStore } from '../context/Store.jsx';
import { reaches } from '../data/delivery.js';
import { productPath } from '../services/catalogue.js';
import { isQuick, lineProblem, plain, transLabel, vehicleDetail, vehicleName, withId } from '../services/fitment.js';
import { isName } from '../services/account.js';
import { payOnline } from '../services/razorpay.js';
import { categoryOf } from '../data/categories.js';
import { typeOf } from '../data/types.js';
import Alerts from '../components/Alerts.jsx';
import { AddressLines, addressText } from '../components/AddressForm.jsx';
import LocationDialog from '../components/LocationDialog.jsx';
import OrderPhoto from '../components/OrderPhoto.jsx';
import { WANT } from '../components/BuyButtons.jsx';
import { Fit } from '../components/ProductCard.jsx';
import { Next, QuoteTotals } from '../components/Totals.jsx';
import { Empty, Loading, Note, Plate, ProductPhoto, Qty, Stored, useSeo } from '../components/ui.jsx';
import { Do, Invoice, owed, rupee, TestNote, useLoad } from '../live/parts.jsx';
import NotFound from './NotFound.jsx';

export const dayText = (day) => new Date(day).toLocaleDateString(locale(), { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });
const Wrap = ({ children }) => <div className="wrap page stack-l">{children}</div>;
const STEPS = ['Vehicle', 'Address', 'Summary', 'Payment', 'Confirmation'];
// The first step is there only for parts that replace an old one (`photos`).
const Steps = ({ now, session, photos }) => { const list = STEPS.slice(photos ? 0 : 1), at = list.indexOf(now); return <ol className={`chips ${photos ? 'five' : 'four'}`} aria-label="Checkout progress">{list.map((name, i) => <li key={name}>{i < at && session ? <Link className="chip" to={`/checkout/${name.toLowerCase()}?session=${session}`}><Check size={15} aria-hidden="true" />{name}</Link> : <span className="chip" style={{ cursor: 'default' }} aria-current={i === at ? 'step' : undefined}>{i < at ? <Check size={15} aria-hidden="true" /> : `${i + 1}. `}{name}</span>}</li>)}</ol>; };
const vehicleKey = (l) => 'v:' + l.vehicle.id;
export const photosLeft = (c) => (c.quote?.lines || []).filter((l) => l.photos && !(c.photos?.[vehicleKey(l)] && c.photos[l.key])).length;

// The sign-in window opens by itself once. Closing it goes back, so it never keeps coming up.
function SignInFirst() {
  const { setDialog, dialog } = useStore(), nav = useNavigate(), asked = useRef(false), open = () => setDialog({ name: 'login', reason: 'Sign in to place your order. Your items are kept.', onCancel: () => nav(-1) });
  useEffect(() => { if (!asked.current) { asked.current = true; open(); } }, []); // eslint-disable-line
  return <Wrap><Empty top title="Sign in to finish your order" action={dialog ? undefined : 'Sign in'} onClick={open}>Your items will be waiting.</Empty></Wrap>;
}

// ---- Start: what was chosen becomes a checkout. With a saved address we deliver to, it opens at the summary, where it can be changed ----
function wanted(data, lineOf) {
  try { const w = JSON.parse(sessionStorage.getItem(WANT)); if (w?.items?.length) return w; } catch { /* nothing kept */ }
  const items = data.cart.map(lineOf).filter((l) => !lineProblem(l)).map((l) => ({ offerId: l.id, qty: l.qty, vehicle: plain(l.vehicle) }));
  return items.length ? { source: 'cart', items } : null;
}
export function Checkout() {
  const { ready, catalogue, account, data, lineOf, server } = useStore(), nav = useNavigate(), started = useRef(false), [problem, setProblem] = useState(''), here = ready && !catalogue.loading;
  useSeo('Checkout', '', { index: false });
  useEffect(() => {
    if (!here || !account || started.current) return;
    started.current = true;
    const want = wanted(data, lineOf);
    if (!want) return setProblem('empty');
    server('POST', '/checkout', want).then((c) => { sessionStorage.removeItem(WANT); nav(`/checkout/${photosLeft(c) ? 'vehicle' : c.addressId && !c.quote?.shops.some((x) => x.problem) ? 'summary' : 'address'}?session=${c.id}`, { replace: true }); }, (e) => { started.current = false; setProblem(e.message); });
  }, [here, account]); // eslint-disable-line
  if (problem === 'empty') return <Wrap><Empty top title="There is nothing to check out" action="Go to cart" to="/cart">A part can be ordered when it fits your vehicle and is not sold out.</Empty></Wrap>;
  if (problem) return <Wrap><Empty top title="Checkout did not open" action="Go to cart" to="/cart">{problem}</Empty></Wrap>;
  return here && !account ? <SignInFirst /> : <Wrap><Loading /></Wrap>;
}

// ---- What the steps share ----
function step(title, at, View) {
  return function Step() {
    const { ready, catalogue, account, server } = useStore(), [q] = useSearchParams(), id = q.get('session'), order = at === 'Payment' && q.get('order'), sent = useRef(0), held = useRef(null);
    const l = useLoad(account && id && !order ? `/checkout/${id}` : null, 'stock'), c = held.current || l.data; // held while the payment window is open
    useSeo(title, '', { index: false });
    // Only the newest answer counts, so quick presses on “+” do not jump back.
    const patch = async (change) => { const n = ++sent.current, r = await server('PATCH', `/checkout/${id}`, change); if (n === sent.current) l.show(r); return r; };
    if (!ready || catalogue.loading) return <Wrap><Loading /></Wrap>;
    if (!account) return <SignInFirst />;
    if (order) return <PayOrder id={order} />;
    if (!id) return <Navigate to="/checkout" replace />;
    if (l.error && !c) return <Wrap><Empty top title={l.error.status === 404 ? 'This checkout is closed' : 'This did not load'} action="Go to cart" to="/cart">{l.error.status === 404 ? 'It belongs to another account, or it is too old. Start again from your cart.' : l.error.message}</Empty></Wrap>;
    if (!c) return <Wrap><Loading /></Wrap>;
    if (c.order) return <Navigate to={c.order.status === 'payment_pending' ? `/checkout/payment?order=${c.order.id}` : `/order/success/${c.order.id}`} replace />;
    if (!c.quote) return <Wrap><Empty top title="Nothing left to buy" action="Go to cart" to="/cart">You took every part out of this order.</Empty></Wrap>;
    return <Wrap><Steps now={at} session={id} photos={c.quote.lines.some((l) => l.photos)} /><h1>{title}</h1><TestNote /><View c={c} patch={patch} hold={(on) => { held.current = on ? c : null; }} /><p className="small soft">Need help with this order? <Link className="link" to="/support?topic=order">Customer service</Link></p></Wrap>;
  };
}
const FITS = { confirmed: 'Verified fit', universal: 'Fits every vehicle', check: 'You matched the number with the old part', number: 'We match the part number for this vehicle' };
// The photos of one part, small, with the way back to change them. `c` is the checkout.
const Shots = ({ c, l }) => l.photos && <div className="row-s">{[['v:' + l.vehicle.id, 'Your vehicle'], [l.key, 'Your old part']].map(([k, alt]) => c.photos?.[k] && <span key={k} className="photo shot"><Stored id={c.photos[k]} alt={alt} /></span>)}<Link className="link small" to={`/checkout/vehicle?session=${c.id}`}>Vehicle and photos</Link></div>;
const shortNames = (lines) => <div className="rows">{lines.map((l) => <div key={l.key || l.id} className="between" style={{ paddingBlock: 10, flexWrap: 'nowrap', alignItems: 'start' }}><span>{l.name} <span className="small soft">× {l.qty}<br />{l.brand} <span className="code">{l.partNo}</span>{l.vehicle?.model && <><br />For your {[vehicleName(l.vehicle), vehicleDetail(l.vehicle)].filter(Boolean).join(', ')}</>}{l.fit && <><br />{FITS[l.fit]}</>}</span></span><span className="num" style={{ whiteSpace: 'nowrap' }}>{l.total ? rupee(l.total) : 'By phone'}</span></div>)}</div>;

// ---- 1. Vehicle: what it is, what is ordered for it, and the photos that keep a wrong part from being sent ----
const FACTS = [['Vehicle type', (v) => typeOf(v.type)?.label], ['Brand', (v) => v.make], ['Model', (v) => v.model], ['Year', (v) => v.year], ['Built', (v) => v.gen?.match(/\[(\d{4})-(\d{4})\]/)?.slice(1).join(' to ')], ['Series', (v) => v.generation], ['Variant', (v) => v.variant?.split(':').pop()], ['Fuel', (v) => v.fuel], ['Engine', (v) => v.engine], ['Gearbox', (v) => transLabel(v.trans)]];
export const Vehicle = step('Your vehicle and photos', 'Vehicle', function CheckVehicle({ c, patch }) {
  const { productById, setDialog } = useStore(), nav = useNavigate(), lines = c.quote.lines, [problem, setProblem] = useState(''), [asked, setAsked] = useState(false), photos = useRef(c.photos || {}); photos.current = { ...photos.current, ...c.photos };
  const cars = [...new Map(lines.filter((l) => l.vehicle).map((l) => [l.vehicle.id, l.vehicle])).values()], left = photosLeft(c), bad = lines.filter((l) => l.problem);
  const save = async (change) => { setProblem(''); try { return await patch(change); } catch (e) { setProblem(e.message); throw e; } };
  const setPhoto = (key) => (id) => { photos.current = { ...photos.current, [key]: id }; return save({ photos: Object.fromEntries(Object.entries(photos.current).filter(([, x]) => x)) }); };
  const swap = (old) => { const own = lines.filter((l) => l.vehicle?.id === old.id), kinds = own.map((l) => productById.get(l.offerId)); setDialog({ name: 'vehicle', quick: kinds.every((p) => p && isQuick(p)), then: (v) => save({ items: lines.map((l) => ({ offerId: l.offerId, qty: l.qty, vehicle: plain(own.includes(l) ? v : l.vehicle) })) }).catch(() => {}) }); };
  const next = () => { if (left) { setAsked(true); return setProblem(`${left > 1 ? 'Some photos are' : 'A photo is'} still missing.`); } nav(`/checkout/${c.addressId && !c.quote.shops.some((x) => x.problem) ? 'summary' : 'address'}?session=${c.id}`); };
  const part = (l) => { const p = productById.get(l.offerId); return <div key={l.key} className="stack-s" style={{ paddingBlock: 16 }}><div className="row" style={{ flexWrap: 'nowrap', alignItems: 'start', gap: 14 }}>{p && <span className="photo" style={{ width: 72, height: 72, flex: 'none', borderRadius: 10 }}><ProductPhoto product={p} /></span>}<div style={{ minWidth: 0 }}><b>{l.name || 'A part'}</b><p className="small soft">{l.brand} <span className="code">{l.partNo}</span><br />{p && `${categoryOf(p.cat)?.name}. `}Quantity {l.qty}. {l.price ? rupee(l.price) : 'Price by phone'}</p>{p && <Fit product={p} vehicle={withId(l.vehicle)} />}</div></div>
    {l.problem && <Note kind="bad">{l.problem}</Note>}{l.photos && <OrderPhoto kind="part" label="Photo of your old part" hint="The one that is on your vehicle now, with its number if you can see it." value={c.photos?.[l.key]} missing={asked} onChange={setPhoto(l.key)} />}</div>; };
  return <div className="stack" style={{ maxWidth: 820 }}><p className="soft measure">The shop compares these photos with the part before it is sent, so you do not get a wrong one. Only you, the shop and Sparefixer can see them.</p>
    {cars.map((v) => { const own = lines.filter((l) => l.vehicle?.id === v.id); return <section key={v.id} className="sheet stack"><div className="between"><Plate vehicle={withId(v)} /><button type="button" className="btn line sm" onClick={() => swap(v)}>Change vehicle</button></div>
      <dl className="facts">{FACTS.map(([k, f]) => [k, f(v)]).filter(([, x]) => x).map(([k, x]) => <div key={k}><dt>{k}</dt><dd>{x}</dd></div>)}</dl>
      {own.some((l) => l.photos) && <OrderPhoto kind="vehicle" label="Photo of your vehicle" hint="The whole vehicle, from the front or the side." value={c.photos?.['v:' + v.id]} missing={asked} onChange={setPhoto('v:' + v.id)} />}
      <div className="rows">{own.map(part)}</div></section>; })}
    {lines.some((l) => !l.vehicle) && <section className="sheet"><h2 className="h3">For any vehicle</h2><div className="rows">{lines.filter((l) => !l.vehicle).map(part)}</div></section>}
    {bad.length > 0 && <Note kind="warn">A part that cannot be ordered can be taken out in the summary, or choose another vehicle.</Note>}{problem && <Note kind="bad">{problem}</Note>}
    <Next total={owed(c.quote.total, c.quote.open)}><button className="btn" style={{ justifySelf: 'start' }} onClick={next}>Continue</button></Next></div>;
});

// ---- 2. Address: a saved one, or a place chosen in the location window ----
export const Address = step('Delivery address', 'Address', function ChooseAddress({ c, patch }) {
  const { data, saveAddress, dropAddress, account, editAccount, live } = useStore(), nav = useNavigate(), list = data.addresses.filter((a) => !a.once || a.id === c.addressId), [open, setOpen] = useState(null), [picked, setPicked] = useState(c.addressId), [problem, setProblem] = useState(''), [busy, setBusy] = useState(false);
  const at = list.find((a) => a.id === picked) || list.find((a) => a.id === c.addressId), stuck = c.quote.shops.filter((x) => x.problem);
  // Buy now with a first address: the payment page shows the parts, the address and the full price, so the summary is not a step of its own.
  const straight = useRef(!c.addressId && c.source === 'now' && !live).current && !c.quote?.shops.some((x) => x.canDeliver && x.canPickup && !c.methods[x.id]); // delivery or pickup is still to be chosen there
  const tryTo = async (work) => { setBusy(true); setProblem(''); try { return await work(); } catch (e) { setProblem(e.message); } finally { setBusy(false); } };
  const pick = (id) => { setPicked(id); return tryTo(() => patch({ addressId: id })); };
  const go = (id) => { setPicked(id); return tryTo(async () => { const r = await patch({ addressId: id }); if (!r.quote.shops.some((x) => x.problem)) nav(`/checkout/${straight ? 'payment' : 'summary'}?session=${c.id}`); }); };
  const keep = async (a) => {
    const r = await saveAddress(open?.id || null, a); setOpen(null);
    if (!live && !open?.id && isName(account.name) && !isName(a.name)) editAccount(account.id, { name: a.name }).catch(() => {}); // the first address names a new account, so the name is not asked for again
    await go(r.id);
  };
  return <div className="stack" style={{ maxWidth: 820 }}>
    <button type="button" className="pick" onClick={() => setOpen({})}><MapPin size={24} aria-hidden="true" style={{ flex: 'none', color: 'var(--orange-text)' }} /><span><b>{list.length ? 'Deliver somewhere else' : 'Choose delivery location'}</b><br /><span className="small soft">Live location, home, office, roadside or another address</span></span></button>
    {list.length > 0 && <h2 className="h3">Saved addresses</h2>}
    {list.map((a) => <div key={a.id} className="sheet stack-s"><label className="pick"><input type="radio" name="address" checked={at?.id === a.id} onChange={() => pick(a.id)} /><AddressLines a={a} /></label>
      <div className="row-s" style={{ gap: 18 }}>{a.once ? <span className="tag">For this order only</span> : a.isDefault && list.length > 1 && <span className="tag ok">Default</span>}<button className="link small" onClick={() => setOpen(a)}>Edit</button><button className="link small" onClick={() => tryTo(() => dropAddress(a.id))}>Delete</button>{!a.isDefault && !a.once && <button className="link small" onClick={() => tryTo(() => saveAddress(a.id, { ...a, isDefault: true }))}>Make default</button>}</div></div>)}
    {at && stuck.map((x) => <Note key={x.id} kind="bad"><b>{x.problem}</b><span className="row" style={{ marginTop: 10 }}>{x.canPickup && <button className="btn sm" disabled={busy} onClick={() => tryTo(() => patch({ methods: { ...c.methods, [x.id]: 'pickup' } }))}>Pick up at {x.name}</button>}<Link className="link small" to="/shops">Find a parts shop near you</Link></span></Note>)}
    {at && !stuck.length && reaches(at) && <Note kind="ok">{at.kind === 'roadside' ? 'We reach this spot.' : `We deliver to ${at.pin}.`}</Note>}{problem && <Note kind="bad">{problem}</Note>}
    {at && <Next total={owed(c.quote.total, c.quote.open)}><button className="btn" style={{ justifySelf: 'start' }} disabled={busy || !!stuck.length} onClick={() => go(at.id)}>{busy && <LoaderCircle size={16} className="wheel" aria-hidden="true" />}Deliver to this address</button></Next>}
    {open && <LocationDialog key={open.id || 'new'} edit={open.id ? open : null} saved={list.filter((a) => !a.once)} once action={open.id ? 'Save and continue' : 'Deliver here'} onUse={(a) => { setOpen(null); go(a.id); }} onSave={keep} onClose={() => setOpen(null)} />}</div>;
});

// ---- 3. Summary ----
export const Summary = step('Order summary', 'Summary', function Review({ c, patch }) {
  const { data, productById, live } = useStore(), nav = useNavigate(), q = c.quote, left = photosLeft(c), a = data.addresses.find((x) => x.id === c.addressId), [typed, setTyped] = useState(c.coupon), [note, setNote] = useState(c.note), [busy, setBusy] = useState(false), [problem, setProblem] = useState('');
  const bad = q.lines.filter((l) => l.problem), stuck = q.shops.filter((x) => x.problem), change = async (d) => { setProblem(''); try { return await patch(d); } catch (e) { setProblem(e.message); } };
  const items = (fn) => q.lines.map((l) => ({ offerId: l.offerId, qty: l.qty, vehicle: plain(l.vehicle), key: l.key })).map(fn).filter(Boolean).map(({ key, ...i }) => i);
  // Asked once more right before paying: the price, the stock, the fit and the shop.
  const go = async () => {
    if (left) return nav(`/checkout/vehicle?session=${c.id}`);
    if (!a) return nav(`/checkout/address?session=${c.id}`);
    setBusy(true); const before = q.total, r = await change({ note: note.trim() }); setBusy(false);
    if (!r?.quote || r.quote.lines.some((l) => l.problem) || r.quote.shops.some((x) => x.problem) || r.quote.couponProblem) return;
    if (r.quote.total !== before) return setProblem(`A price changed while you were here. The total is now ${rupee(r.quote.total)}. Continue if you agree.`);
    nav(`/checkout/payment?session=${c.id}`);
  };
  return <div className="two"><div className="stack">
    {q.shops.concat(bad.length ? [{ id: 'bad', name: 'Cannot be ordered' }] : []).map((x) => <section key={x.id} className="sheet stack"><h2 className="h3">{x.id === 'bad' ? x.name : <>From {x.slug ? <Link className="link" to={`/shops/${x.slug}`}>{x.name}</Link> : x.name}{x.city && `, ${x.city}`}</>}</h2>
      <div className="rows">{(x.id === 'bad' ? bad : q.lines.filter((l) => l.shopId === x.id && !l.problem)).map((l) => { const p = productById.get(l.offerId) || productById.get(l.productId), v = withId(l.vehicle); return <div key={l.key} className="item">{p ? <Link className="photo" to={productPath(p)} tabIndex={-1} aria-hidden="true"><ProductPhoto product={p} /></Link> : <span className="photo" />}
        <div className="stack-s"><h3>{p ? <Link to={productPath(p)}>{l.name}</Link> : l.name || 'A part'}</h3><p className="small soft">{l.brand} <span className="code">{l.partNo}</span></p>{p && <div className="row-s" style={{ flexWrap: 'wrap' }}>{v && <Plate vehicle={v} />}<Fit product={p} vehicle={v} /></div>}{v && vehicleDetail(v) && <p className="small soft">{vehicleDetail(v)}</p>}<Shots c={c} l={l} />{l.problem && <Note kind="bad">{l.problem}</Note>}</div>
        <div className="end"><div style={{ textAlign: 'right' }}><b className="num" style={{ fontSize: 18 }}>{l.total ? rupee(l.total) : l.problem ? '' : 'By phone'}</b><p className="small soft">{l.price ? l.qty > 1 && `${rupee(l.price)} each` : !l.problem && l.mrp && `Printed MRP ${rupee(l.mrp)}`}</p></div>{(!l.problem || l.available > 0) && <Qty value={l.qty} max={Math.min(99, l.available || 99)} label={`Quantity of ${l.name}`} onChange={(n) => change({ items: items((i) => (i.key === l.key ? { ...i, qty: n } : i)) })} />}<button className="icon-btn" aria-label={`Remove ${l.name || 'this part'}`} onClick={() => change({ items: items((i) => (i.key === l.key ? null : i)) })}><Trash2 size={18} /></button></div></div>; })}</div>
      {x.id !== 'bad' && <div className="cols" role="radiogroup" aria-label={`How to get the parts from ${x.name}`}>{x.canDeliver && <label className="pick"><input type="radio" name={'how' + x.id} checked={x.method === 'delivery'} onChange={() => change({ methods: { ...c.methods, [x.id]: 'delivery' } })} /><span><b>Home delivery</b><br /><span className="small soft">{x.method === 'delivery' ? q.shippingNote ? 'The delivery charge is agreed by phone' : x.shipping ? rupee(x.shipping) : 'No charge' : 'To your address'}<br />{x.expected ? `Expected by ${dayText(x.expected)}` : x.id === 'sparefixer' ? 'We tell you the date when we call' : 'The shop gives you a delivery date after it accepts the order'}</span></span></label>}
        {x.canPickup && <label className="pick"><input type="radio" name={'how' + x.id} checked={x.method === 'pickup'} onChange={() => change({ methods: { ...c.methods, [x.id]: 'pickup' } })} /><span><b>Pick up at the shop</b><br /><span className="small soft">No charge. We tell you when it is ready.</span></span></label>}</div>}
      {x.problem && <Note kind="bad">{x.problem}</Note>}</section>)}
    <section className="sheet stack-s"><div className="between"><h2 className="h3">Deliver to</h2><Link className="link" to={`/checkout/address?session=${c.id}`}>Change address</Link></div>{a ? <AddressLines a={a} /> : <Note kind="warn">Choose an address to continue.</Note>}
      <label className="field"><span>Note for the shop (optional)</span><input value={note} maxLength={500} onChange={(e) => setNote(e.target.value)} onBlur={() => note.trim() !== c.note && change({ note: note.trim() })} placeholder="Ring the bell twice" /></label></section></div>
    <aside className="sheet stack-s"><h2>Price details</h2>
      {live && <><form className="row-s" onSubmit={(e) => { e.preventDefault(); change({ coupon: typed.trim() }); }}><input className="input" value={typed} onChange={(e) => setTyped(e.target.value)} placeholder="Coupon code" aria-label="Coupon code" /><button className="btn line sm" style={{ minHeight: 44 }}>Apply</button></form>
        {q.coupon && <p className="small" style={{ color: 'var(--ok)' }}>{q.coupon.code} applied. <button className="link" onClick={() => { setTyped(''); change({ coupon: '' }); }}>Remove</button></p>}{c.coupon && q.couponProblem && <p className="err">{q.couponProblem} <button className="link" onClick={() => { setTyped(''); change({ coupon: '' }); }}>Remove it</button></p>}</>}
      <QuoteTotals q={q} />{left > 0 && <Note kind="warn">A photo is still missing. <Link className="link" to={`/checkout/vehicle?session=${c.id}`}>Add it</Link></Note>}{bad.length > 0 && <Note kind="warn">Remove the parts that cannot be ordered to continue. They stay in your cart.</Note>}{problem && <Note kind="bad">{problem}</Note>}
      <Next total={owed(q.total, q.open)}><button className="btn full" disabled={busy || !!bad.length || !!stuck.length || !!(c.coupon && q.couponProblem)} onClick={go}>{busy && <LoaderCircle size={16} className="wheel" aria-hidden="true" />}{busy ? 'Checking price and stock' : 'Continue to payment'}</button></Next></aside></div>;
});

// ---- 4. Payment ----
const ONLINE = [['upi', Smartphone, 'UPI', 'Google Pay, PhonePe, Paytm and other UPI apps, or scan a QR code'], ['card', CreditCard, 'Debit or credit card', 'Visa, Mastercard, RuPay and others'], ['netbanking', Landmark, 'Net banking', 'Choose your bank in the next window'], ['wallet', Wallet, 'Wallet', '']];
const Busy = ({ children, more }) => <div className="sheet stack result" role="status"><LoaderCircle size={56} className="wheel" aria-hidden="true" /><h2>{children}</h2>{more && <p className="soft">{more}</p>}</div>;
// `order` is there when the order exists already and only its payment is open.
// A price that is still to be confirmed cannot be paid online.
function Pay({ total, lines, to, order, start, hold, q, children }) {
  const { site, server, loadMe } = useStore(), online = site.online && !q?.open, nav = useNavigate(), m = useLoad(online ? '/payment-methods' : null), [stage, setStage] = useState(''), [problem, setProblem] = useState(''), [checked, setChecked] = useState(false), unsure = order ? [] : lines.filter((l) => l.fit === 'check');
  const on = m.data?.online, list = online ? (on ? ONLINE.filter(([k]) => on[k]) : m.error ? [['any', CreditCard, 'Pay online', 'UPI, cards, net banking and wallets through Razorpay']] : []) : [], [way, setWay] = useState(''), method = way || (site.cod ? 'cod' : list[0]?.[0]), going = useRef(false);
  const run = async () => {
    let ref = order?.id;
    if (unsure.length && !checked) return setProblem('Match the part number first, then tick the box above.');
    if (going.current) return; // pressed twice before the button was gone
    going.current = true;
    hold?.(true); setProblem(''); setStage('order');
    try {
      let pay = null;
      if (!ref) ({ order: { id: ref }, pay } = await start(method === 'cod' ? 'cod' : 'online', checked));
      else if (method === 'cod') await server('POST', `/orders/${ref}/cash`); else pay = await server('POST', `/orders/${ref}/pay`);
      if (pay) { setStage('paying'); await payOnline(server, pay, ref, method === 'any' ? '' : method, () => setStage('checking')); }
      loadMe().catch(() => {}); // the bought parts leave the cart
      nav(`/order/success/${ref}`, { replace: true });
    } catch (e) {
      // The order is there and only the money is open, so it is never placed a second time.
      if (ref && e.closed) return nav(`/payment/failed?order=${ref}&how=${method}&why=${encodeURIComponent(e.message)}`, { replace: true });
      if (ref && !order) return nav(`/payment/pending?order=${ref}&how=${method}`, { replace: true });
      going.current = false; hold?.(false); setProblem(e.message); setStage('');
    }
  };
  if (stage) return <Busy more={stage === 'paying' ? 'Finish the payment in the Razorpay window. Do not close this page.' : 'This takes a few seconds. Please stay on this page.'}>{{ order: method === 'cod' ? 'Placing your order' : 'Preparing your payment', paying: 'Waiting for your payment', checking: 'Checking your payment with the bank' }[stage]}</Busy>;
  const row = ([k, I, name, text]) => <label key={k} className="pick"><input type="radio" name="pay" checked={method === k} onChange={() => setWay(k)} /><I size={22} aria-hidden="true" style={{ flex: 'none' }} /><span><b>{name}</b>{text && <><br /><span className="small soft">{text}</span></>}</span></label>;
  return <div className="two"><section className="sheet stack"><h2>How do you want to pay?</h2>
    {online && !m.data && !m.error && <Loading rows={2} />}{list.map((x) => row(x[0] === 'wallet' && on?.wallets.length ? [...x.slice(0, 3), on.wallets.map((w) => w[0].toUpperCase() + w.slice(1)).join(', ')] : x))}
    {site.cod && row(['cod', Banknote, 'Cash on delivery', 'Pay when you get the parts.'])}
    {!site.cod && !online && <Note kind="warn">No way to pay is switched on right now.</Note>}{q?.open > 0 ? <p className="small faint">The price is confirmed by phone first, so this order is paid in cash.</p> : !online && <p className="small faint">UPI, debit and credit cards and net banking show here once online payment is switched on.</p>}
    {online && <p className="small faint">You pay in Razorpay’s own secure window. Sparefixer never sees your card or UPI details.{site.paymentTest && ' Test mode: no real money is taken.'}</p>}</section>
    <aside className="sheet stack-s"><h2>Your order</h2>{shortNames(lines)}{children}{to && <p className="small soft">{to}</p>}{q ? <>{q.shops.map((x) => <p key={x.id} className="small soft">From {x.name}. {x.method === 'pickup' ? `You pick it up in ${x.city}` : x.expected ? `Expected by ${dayText(x.expected)}` : x.id === 'sparefixer' ? 'We tell you the delivery date when we call' : 'The shop gives you a delivery date after it accepts the order'}.</p>)}<QuoteTotals q={q} /></> : <p className="total big"><span>Total to pay</span><span className="num">{rupee(total)}</span></p>}
      {unsure.length > 0 && <Note kind="warn"><b>Check before you buy.</b> The maker lists {unsure.length > 1 ? 'these parts' : 'this part'} for the model, not for your exact version: {unsure.map((l) => `${l.name} ${l.partNo}`).join(', ')}.<label className="check" style={{ marginTop: 8 }}><input type="checkbox" checked={checked} onChange={(e) => { setChecked(e.target.checked); setProblem(''); }} />I matched the number with my old part</label></Note>}{problem && <Note kind="bad">{problem}</Note>}
      <Next total={owed(total, q?.open)}><button className="btn full" disabled={!method} onClick={run}>{method === 'cod' ? 'Place order' : `Pay now ${rupee(total)}`}</button></Next></aside></div>;
}
export const Payment = step('Check and pay', 'Payment', function PayCheckout({ c, hold, patch }) {
  const { server, data, live } = useStore(), a = data.addresses.find((x) => x.id === c.addressId), q = c.quote, ok = a && !q.lines.some((l) => l.problem) && !q.shops.some((x) => x.problem);
  if (!ok || photosLeft(c)) return <Navigate to={`/checkout/${photosLeft(c) ? 'vehicle' : a ? 'summary' : 'address'}?session=${c.id}`} replace />;
  return <Pay q={q} total={q.total} lines={q.lines} hold={hold} start={(payment, checked) => server('POST', `/checkout/${c.id}/order`, { payment, checked, ...(!live && { total: q.total }) }).catch(async (e) => { if (e.code === 'price_changed') await patch({}); throw e; })}>
    {q.lines.filter((l, i, all) => l.photos && all.findIndex((x) => x.photos && x.key === l.key) === i).map((l) => <Shots key={l.key} c={c} l={l} />)}
    <div className="stack-s"><div className="between"><b>Deliver to</b><Link className="link small" to={`/checkout/address?session=${c.id}`}>Change</Link></div><AddressLines a={a} /></div></Pay>;
});
// An order that waits for its payment: try again, or choose another way.
function PayOrder({ id }) {
  const l = useLoad(`/orders/${id}`, 'order'), o = l.data;
  if (l.error?.status === 404) return <NoOrder />;
  if (!o) return <Wrap><Loading /></Wrap>;
  if (o.status !== 'payment_pending') return <Navigate to={['cancelled', 'declined'].includes(o.status) ? `/account/orders/${id}` : `/order/success/${id}`} replace />;
  return <Wrap><Steps now="Payment" /><h1>Payment</h1><TestNote /><Note kind="warn">Order <b className="code">{id}</b> is waiting for your payment. The parts are kept for you until {new Date(o.payBy).toLocaleTimeString(locale(), { timeZone: 'Asia/Kolkata', hour: 'numeric', minute: '2-digit' })}.</Note><Pay total={o.total} lines={o.parts.flatMap((p) => p.items)} to={`To ${o.address.name}, ${addressText(o.address)}`} order={o} /></Wrap>;
}
const NoOrder = () => <NotFound title="We could not find that order" text="Orders are visible only to the account that placed them." to="/account/orders" action="My orders" />;

// ---- 5. Confirmation ----
const Mark = ({ kind }) => <svg className={`mark ${kind}`} viewBox="0 0 80 80" aria-hidden="true"><circle cx="40" cy="40" r="36" />{kind === 'ok' ? <path pathLength="1" d="M24 41 L36 53 L57 29" /> : <path pathLength="1" d="M28 28 L52 52 M52 28 L28 52" />}</svg>;
export const paidText = (o) => (o.payment === 'cod' ? (o.paid || (o.status === 'delivered' && !o.demo) ? 'Paid in cash' : 'To pay on delivery') : o.status === 'payment_pending' ? 'Waiting for payment' : (o.payments || []).some((p) => p.status === 'captured') || o.paid ? 'Paid' : ['cancelled', 'declined'].includes(o.status) ? 'Not paid' : 'Being checked');
export function Success() {
  const { orderId } = useParams(), { account, ready, live } = useStore(), l = useLoad(account ? `/orders/${orderId}` : null, 'order'), o = l.data;
  useSeo('Order placed', '', { index: false });
  if (ready && !account) return <SignInFirst />;
  if (l.error?.status === 404) return <NoOrder />;
  if (!o) return <Wrap><Loading /></Wrap>;
  // Never “placed” before the server has the money or the order is cash on delivery.
  if (o.status === 'payment_pending') return <Navigate to={`/payment/pending?order=${o.id}`} replace />;
  if (['cancelled', 'declined'].includes(o.status)) return <Navigate to={`/account/orders/${o.id}`} replace />;
  return <Wrap><Steps now="Confirmation" photos={o.parts.some((p) => p.items.some((i) => i.photos))} /><div className="two"><section className="sheet stack result left"><Mark kind="ok" /><h1>Your order has been placed successfully!</h1><p className="soft">Thank you, {o.customer || o.address.name}. {live ? 'We tell you here and by email when the shop accepts it.' : 'You can follow it in My orders. '}{!live && (o.open ? 'We call you with the price before we send it. If you do not agree, cancel it there.' : 'The shop may call you to confirm.')}</p><TestNote />
      <dl className="dl"><dt>Order number</dt><dd className="code">{o.id}</dd><dt>Payment</dt><dd>{o.payment === 'cod' ? 'Cash on delivery' : 'Paid online'}, <b>{paidText(o)}</b></dd><dt>Deliver to</dt><dd><AddressLines a={o.address} /></dd>{o.parts.map((p) => [<dt key={p.id}>{o.parts.length > 1 ? `From ${p.shop.name}` : 'Seller'}</dt>, <dd key={p.id + 'd'}>{o.parts.length < 2 && <>{p.shop.name}{p.shop.city && `, ${p.shop.city}`}<br /></>}{p.method === 'pickup' ? 'Pick up at the shop. We tell you when it is ready.' : p.expected ? `Expected by ${dayText(p.expected)}` : p.shop.id === 'sparefixer' ? 'We tell you the delivery date when we call' : 'The delivery date comes after the shop accepts the order'}{p.invoice && <><br /><Invoice p={p} className="link" /></>}</dd>])}</dl>
      <Alerts>Get told when your order moves</Alerts>
      <div className="row"><Link className="btn" to={`/track-order/${o.id}`}>Track order</Link><Link className="btn line" to="/account/orders">View my orders</Link><Link className="btn quiet" to="/products">Continue shopping</Link></div></section>
    <aside className="sheet stack-s"><h2>What you ordered</h2>{shortNames(o.parts.flatMap((p) => p.items))}<p className="total"><span>Delivery</span><span className="num">{o.shippingNote || (o.shipping ? rupee(o.shipping) : 'Free')}</span></p>{o.discount > 0 && <p className="total"><span>Discount</span><span className="num">− {rupee(o.discount)}</span></p>}<p className="total big"><span>Total</span><span className="num">{owed(o.total, o.open)}</span></p></aside></div></Wrap>;
}

// ---- The payment did not work, or is not certain yet ----
function usePayment() {
  const { account, ready } = useStore(), [q] = useSearchParams(), id = q.get('order'), l = useLoad(account && id ? `/orders/${encodeURIComponent(id)}/payment` : null, 'order');
  const gate = !id ? <Wrap><Empty top title="No payment to show" action="My orders" to="/account/orders">Payments that need your attention are listed with their order.</Empty></Wrap> : ready && !account ? <SignInFirst /> : l.error?.status === 404 ? <NoOrder /> : !l.data ? (l.error ? <Wrap><Empty top title="This did not load" action="Try again" onClick={l.reload}>{l.error.message}</Empty></Wrap> : <Wrap><Loading /></Wrap>) : ['paid', 'cash'].includes(l.data.status) ? <Navigate to={`/order/success/${id}`} replace /> : null;
  return { id, how: q.get('how') || '', why: q.get('why') || '', state: l.data, reload: l.reload, gate };
}
const helpLink = (live, id) => (live ? `/account/support?order=${id}` : `/support?order=${id}`);
function Retry({ id, how, reload }) {
  const { server, loadMe, toast } = useStore(), nav = useNavigate(), [busy, setBusy] = useState(false);
  const again = async () => {
    setBusy(true);
    try { await payOnline(server, await server('POST', `/orders/${id}/pay`), id, ['upi', 'card', 'netbanking', 'wallet'].includes(how) ? how : ''); loadMe().catch(() => {}); nav(`/order/success/${id}`, { replace: true }); } catch (e) { toast(e.message); setBusy(false); if (e.closed) reload(); else nav(`/payment/pending?order=${id}&how=${how}`, { replace: true }); }
  };
  return <button className="btn" disabled={busy} onClick={again}>{busy ? 'Waiting for your payment' : 'Retry payment'}</button>;
}
const Closed = ({ id }) => <Wrap><div className="sheet stack result"><Mark kind="bad" /><h1>This order is closed</h1><p className="soft">Order <b className="code">{id}</b> was not paid in time, so the parts went back on sale. If money left your account, it is returned to you. What was in your cart is still there.</p><div className="row"><Link className="btn" to="/cart">Return to cart</Link><Link className="btn line" to={`/account/orders/${id}`}>See the order</Link></div></div></Wrap>;
export function PaymentFailed() {
  const { live, server } = useStore(), nav = useNavigate(), { id, how, why, state, reload, gate } = usePayment();
  useSeo('Payment failed', '', { index: false });
  if (gate) return gate;
  if (state.status === 'cancelled') return <Closed id={id} />;
  if (state.status === 'pending') return <Navigate to={`/payment/pending?order=${id}&how=${how}`} replace />;
  return <Wrap><div className="sheet stack result"><Mark kind="bad" /><h1>Payment not completed</h1><p className="soft measure">{state.reason || why || 'The payment did not go through.'} Your order is not lost: the parts are kept for you until {new Date(state.until).toLocaleTimeString(locale(), { timeZone: 'Asia/Kolkata', hour: 'numeric', minute: '2-digit' })}.</p><p>Order <b className="code">{id}</b>, {rupee(state.total)}</p>
    <div className="row"><Retry id={id} how={how} reload={reload} /><Link className="btn line" to={`/checkout/payment?order=${id}`}>Change payment method</Link></div><div className="row"><Do className="link" run={async () => { await server('POST', `/orders/${id}/cancel`, { reason: 'Payment-related issue' }); nav('/cart'); }}>Return to cart and close this order</Do><Link className="link" to={helpLink(live, id)}>Contact support</Link></div></div></Wrap>;
}
export function PaymentPending() {
  const { live } = useStore(), { id, how, state, reload, gate } = usePayment(), [looks, setLooks] = useState(0);
  useSeo('Checking your payment', '', { index: false });
  // Asks the server, which asks Razorpay, every 4 seconds. The live news usually comes first.
  useEffect(() => { const t = setInterval(() => { setLooks((n) => n + 1); reload(); }, 4000); return () => clearInterval(t); }, [reload]);
  if (gate) return gate;
  if (state.status === 'cancelled') return <Closed id={id} />;
  if (state.status === 'failed') return <Navigate to={`/payment/failed?order=${id}&how=${how}`} replace />;
  const none = state.status === 'waiting' && looks > 4;
  return <Wrap><div className="sheet stack result" role="status"><LoaderCircle size={64} className="wheel" aria-hidden="true" /><h1>{none ? 'No payment has arrived yet' : 'Checking your payment'}</h1><p className="soft measure">{none ? 'If you have paid, this page changes by itself as soon as the bank confirms it. If you did not pay, try again now. You are never charged twice for one order.' : 'We are asking the bank. This page changes by itself. Please do not pay a second time.'}</p><p>Order <b className="code">{id}</b>, {rupee(state.total)}</p>
    <div className="row">{none && <Retry id={id} how={how} reload={reload} />}<Link className="btn line" to={`/account/orders/${id}`}>See the order</Link><Link className="link" to={helpLink(live, id)}>Contact support</Link></div></div></Wrap>;
}
