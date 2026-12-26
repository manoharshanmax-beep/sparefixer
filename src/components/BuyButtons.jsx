import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Check, LoaderCircle, ShoppingCart } from 'lucide-react';
import { useStore } from '../context/Store.jsx';
import { canBuy, fitFor, lacks, plain, priceFor, stockText, sure, vehicleName } from '../services/fitment.js';
import { productPath, samePart } from '../services/catalogue.js';
import { distanceText, metres } from '../services/location.js';
import { newId } from '../services/storage.js';
import { Price } from './ProductCard.jsx';
import { Dialog, Field, isPhone, need, ProductPhoto, useForm } from './ui.jsx';

// What someone wants to buy is kept for this tab, so signing in, also with Google, comes back to the same checkout.
export const WANT = 'sparefixer:buy';
export function useCheckout() {
  const nav = useNavigate();
  // The button stays locked while the next page is fetched, so that page opens at once.
  return async (want) => { const from = location.href; sessionStorage.setItem(WANT, JSON.stringify(want)); await Promise.all([import('../pages/Checkout.jsx').catch(() => {}), new Promise((r) => setTimeout(r, 400))]); if (location.href === from) nav('/checkout'); };
}
// Every shop this part can be bought from right now: with a price and stock, and for this vehicle.
export const sellersOf = (s, p, v) => s.offersFor(p).filter((o) => !v || fitFor(o, v).state !== 'no');
// What can be bought now when `p` cannot: the same part from another shop, then other makers' parts of the same kind that fit the vehicle.
export function insteadOf(s, p, v) {
  const price = (a, b) => a.price - b.price, ok = (x) => !v || fitFor(x, v).state !== 'no', sellable = (l) => l.filter((x) => x.id !== p.id && canBuy(x) && ok(x));
  const others = v || p.universal ? sellable(s.listed).filter((x) => x.sub === p.sub && !samePart(x, p) && (v || x.universal)).sort((a, b) => sure(fitFor(b, v).state) - sure(fitFor(a, v).state) || price(a, b)) : [];
  return [...sellable(s.everyOffer({ ...p, id: p.from || p.id, shopId: null })).sort(price), ...others].slice(0, 3);
}
// All the buttons go through the same questions: which vehicle, does it fit, which shop. Answers false when nothing was bought yet.
// `act` is 'cart' or 'buy', and 'quote', 'stock' or 'back' to ask about a price or stock, or to hear when it is back.
export function useBuy() {
  const s = useStore(), checkout = useCheckout(), { vehicle, setDialog, toast, addToCart } = s;
  const finish = (act, p, qty, v, how, lock) => (act === 'cart' ? addToCart(p, qty, v) : (lock?.(), checkout({ source: 'now', items: [{ offerId: p.id, qty, vehicle: p.universal ? null : plain(v) }], ...(how && p.shopId && { methods: { [p.shopId]: how } }) }), true));
  return function go(act, p, qty = 1, v = vehicle, how = '', lock) {
    if (!v && !p.universal && act !== 'back') { setDialog({ name: 'vehicle', then: (picked) => go(act, p, qty, picked, how, lock) }); return false; }
    if (fitFor(p, v).state === 'no') { toast(`This part is not compatible with your ${vehicleName(v)}.`); return false; }
    // Signed in there is nothing to ask: the message comes by itself.
    if (act === 'back' && s.account?.phone && !s.live) return waitFor(s, p, v, s.account.phone).then(() => { toast('We tell you under Notifications when a shop has it.'); return true; }, () => false);
    const sellers = sellersOf(s, p, v), asking = ['quote', 'stock', 'back'].includes(act);
    if (asking || !sellers.length) { setDialog({ name: 'ask', product: p, vehicle: v, about: asking ? act : lacks(s.everyOffer(p)) }); return false; }
    if (sellers.length > 1) { setDialog({ name: 'sellers', product: p, vehicle: v, list: sellers, act, onPick: (o) => finish(act, o, qty, v, how, lock) }); return false; }
    return finish(act, sellers[0], qty, v, how, lock);
  };
}

const waitFor = (s, p, v, phone, text = 'Tell me when I can buy this.') => s.put('reports', { id: newId('report'), kind: 'back', ref: p.id, label: `${p.brand} ${p.name} ${p.partNo}`, reason: 'Waits for stock', text: `${text}${v ? ` My vehicle: ${vehicleName(v)}.` : ''} Call ${phone}`, by: s.account?.name || 'A visitor', at: Date.now() });

// `wide` is for the product page, `how` is 'delivery' or 'pickup' when it was chosen there. Busy until the server has it, then a tick.
// Without a shop's price and stock there is nothing to order. Then one press is enough to hear when it can be bought.
export default function BuyButtons({ product: p, qty = 1, wide, vehicle, how }) {
  const s = useStore(), go = useBuy(), [state, setState] = useState(''), alive = useRef(true), size = wide ? '' : ' sm', v = vehicle === undefined ? s.vehicle : vehicle;
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  const add = async () => {
    setState('adding');
    const r = await go('cart', p, qty, v);
    if (!alive.current) return;
    setState(r ? 'added' : '');
    if (r) setTimeout(() => alive.current && setState(''), 1400);
  };
  const buy = () => go('buy', p, qty, v, how, () => setState('buying'));
  if (v && fitFor(p, v).state === 'no') return <button className={`btn line${size}`} disabled>Not compatible with your vehicle</button>;
  if (!sellersOf(s, p, v).length) {
    const why = lacks(s.everyOffer(p)), told = state === 'told', wait = async () => { if (await go('back', p, qty, v) && alive.current) setState('told'); };
    if (p.asType) return <button className="btn line" onClick={() => go('quote', p, qty, v)}>Ask for this part</button>;
    return <>{why === 'back' && <button className={`btn line${size}`} disabled>Out of stock</button>}<button className={`btn${wide ? '' : ' line'}${size}`} disabled={told} onClick={wait}>{told ? <><Check size={16} aria-hidden="true" />We will tell you</> : 'Notify me'}</button>
      {wide && why !== 'back' && <button className="btn line" onClick={() => go(why === 'stock' ? 'stock' : 'quote', p, qty, v)}>{why === 'stock' ? 'Ask about stock' : 'Ask the price'}</button>}</>;
  }
  const I = { adding: LoaderCircle, added: Check }[state] || ShoppingCart;
  return <><button className={`btn line${size}`} disabled={state === 'adding'} onClick={add}><I size={wide ? 18 : 16} className={state === 'adding' ? 'wheel' : state === 'added' ? 'pop' : ''} aria-hidden="true" />{state === 'added' ? 'Added' : 'Add to cart'}</button>
    <button className={`btn${size}`} disabled={state === 'buying'} onClick={buy}>{state === 'buying' && <LoaderCircle size={16} className="wheel" aria-hidden="true" />}Buy now</button></>;
}

// “In stock for your Swift”: shown where a part cannot be bought right now.
export function Instead({ product: p, vehicle: v }) {
  const s = useStore(), list = insteadOf(s, p, v);
  return list.length > 0 && <div className="sheet stack-s"><h2 className="h3">{v ? `In stock now for your ${v.model}` : 'In stock now'}</h2><div className="rows">{list.map((o) => <div key={o.id} className="between" style={{ paddingBlock: 12 }}>
    <div className="row-s" style={{ flexWrap: 'nowrap', minWidth: 0 }}><span className="photo" style={{ width: 56, height: 56, flex: 'none' }}><ProductPhoto product={o} /></span><div><Link className="link" to={productPath(o)}>{o.name}</Link><p className="small soft">{o.brand} <span className="code">{o.partNo}</span><br />{o.shop.name}, {o.shop.city}{v && !sure(fitFor(o, v).state) && '. Match the number first'}</p></div></div>
    <div className="row"><Price product={o} vehicle={v} /><BuyNow product={o} vehicle={v} /></div></div>)}</div></div>;
}
function BuyNow({ product, vehicle }) {
  const go = useBuy(), [busy, setBusy] = useState(false);
  return <button className="btn sm" disabled={busy} onClick={() => go('buy', product, 1, vehicle, '', () => setBusy(true))}>Buy now</button>;
}

// Several shops sell the same part: the customer chooses. Lowest price first, then the nearest.
export function Sellers({ product: p, vehicle, list, act, onPick, onClose }) {
  const { place } = useStore();
  const rows = list.map((o) => ({ o, price: priceFor(o, vehicle).amount || 0, away: place && o.shop ? metres(place, o.shop.point) : null })).sort((a, b) => (a.price || 1e12) - (b.price || 1e12) || (a.away ?? 1e12) - (b.away ?? 1e12));
  return <Dialog title="Choose a shop" onClose={onClose}><div className="stack-s"><p className="soft"><b>{p.name}</b> <span className="code">{p.partNo}</span>, for {vehicle ? `your ${vehicleName(vehicle)}` : 'any vehicle'}</p>
    <div className="rows">{rows.map(({ o, away }) => <div key={o.id} className="between" style={{ paddingBlock: 14 }}><div><b>{o.shop?.name || 'Sparefixer catalogue'}</b><p className="small soft">{[o.shop?.city, away != null && `${distanceText(away)} straight line`, o.shop?.ratings > 0 && `rated ${o.shop.rating} out of 5`].filter(Boolean).join(', ')}{o.shop ? '. ' : ''}{stockText(o)}</p></div><div className="row"><Price product={o} vehicle={vehicle} /><button className={`btn sm ${act === 'cart' ? 'line' : ''}`} onClick={() => { onClose(); onPick(o); }}>{act === 'cart' ? 'Add to cart' : 'Buy now'}</button></div></div>)}</div></div></Dialog>;
}

// Without the marketplace server a question about price or stock goes to Sparefixer, where the administrator reads it.
const ASK = {
  quote: ['Request price', (mine) => `What does this part cost${mine}, and can you supply it?`, 'Request for a price', 'Send request'], stock: ['Check availability', (mine) => `Do you have this part in stock${mine}?`, 'Question about stock', 'Send question'],
  back: ['Tell me when I can buy it', () => 'Tell me when I can buy this.', 'Waits for stock', 'Notify me'],
};
export function AskStock({ product: p, vehicle: v, about, onClose }) {
  const s = useStore(), { put, toast, account, online, data } = s, car = v || s.vehicle, [busy, setBusy] = useState(false), [title, text, reason, action] = ASK[about] || ASK.quote, back = about === 'back';
  const form = useForm({ text: text(car ? ` for my ${vehicleName(car)}` : ''), phone: account?.phone || data.addresses[0]?.phone || '' }, { text: need('your question'), phone: isPhone });
  const send = async (e) => {
    e.preventDefault(); if (!form.check()) return; setBusy(true); const { phone } = form.values, asked = form.values.text.trim();
    try {
      await (back ? waitFor(s, p, car, phone) : put('reports', { id: newId('report'), kind: 'product', ref: p.id, label: `${p.brand} ${p.name} ${p.partNo}`, reason, text: `${asked}${car ? ` My vehicle: ${vehicleName(car)}.` : ''} Call ${phone}`, by: account?.name || 'A visitor', at: Date.now() }));
      toast(!online ? 'Saved for the admin on this device' : back ? account ? 'We tell you under Notifications when a shop has it' : 'We call you when a shop has it' : 'Sent to Sparefixer. We call you back.'); onClose();
    } catch (err) { form.setErrors({ [back ? 'phone' : 'text']: err.message }); setBusy(false); }
  };
  return <Dialog title={title} onClose={onClose}><form className="form" noValidate onSubmit={send}><p><b>{p.name}</b> <span className="code soft">{p.partNo}</span><br /><span className="small soft">{p.shop ? `${p.shop.name}, ${p.shop.city}. Call the shop for a quicker answer: ` : back ? 'No shop sells it on Sparefixer yet. Leave your number and we tell you as soon as one does. You can also call ' : 'No shop has confirmed a price and stock for this part yet, so it cannot be ordered online. Sparefixer reads your question and calls you. You can also call '}<a className="link" href={`tel:${p.shop?.phone || '+919626750414'}`}>{p.shop?.phone || '+91 96267 50414'}</a></span></p>{!back && <Field label="Your question" name="text" as="textarea" form={form} />}<Field label="Mobile number" name="phone" type="tel" form={form} autoComplete="tel" /><button className="btn" disabled={busy}>{busy ? 'Sending' : action}</button></form></Dialog>;
}
