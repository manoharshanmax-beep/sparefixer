import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Check, LoaderCircle, ShoppingCart } from 'lucide-react';
import { useStore } from '../context/Store.jsx';
import { samePart } from '../services/catalogue.js';
import { canOrder, fitFor, plain, priceFor, stockText, vehicleName } from '../services/fitment.js';
import { distanceText, metres } from '../services/location.js';
import { newId } from '../services/storage.js';
import { asSold, Price } from './ProductCard.jsx';
import { Dialog, Field, isPhone, need, useForm } from './ui.jsx';

// What someone wants to buy is kept for this tab, so signing in, also with Google, comes back to the same checkout.
export const WANT = 'sparefixer:buy';
export function useCheckout() {
  const nav = useNavigate();
  // The button stays locked while the next page is fetched, so that page opens at once.
  return async (want) => { const from = location.href; sessionStorage.setItem(WANT, JSON.stringify(want)); await Promise.all([import('../pages/Checkout.jsx').catch(() => {}), new Promise((r) => setTimeout(r, 400))]); if (location.href === from) nav('/checkout'); };
}
// Every shop this part can be bought from right now, for the vehicle.
export function sellersOf(s, p) {
  if (p.shopId) return [p];
  if (s.live) return (s.offersOf.get(p.id) || []).filter((o) => o.price > 0 && o.stock > 0 && !o.paused);
  return [...s.published.filter((o) => o.shop && samePart(o, p) && canOrder(o)), p];
}
// Both buttons go through the same questions: which vehicle, does it fit, which shop. Answers false when nothing was bought yet.
export function useBuy() {
  const s = useStore(), checkout = useCheckout(), { vehicle, setDialog, toast, addToCart } = s;
  const finish = (act, p, qty, v, how, lock) => (act === 'cart' ? addToCart(p, qty, v) : (lock?.(), checkout({ source: 'now', items: [{ offerId: p.id, qty, vehicle: p.universal ? null : plain(v) }], ...(how && p.shopId && { methods: { [p.shopId]: how } }) }), true));
  return function go(act, p, qty = 1, v = vehicle, how = '', lock) {
    if (!v && !p.universal) { setDialog({ name: 'vehicle', then: (picked) => go(act, p, qty, picked, how, lock) }); return false; }
    if (priceFor(p, v).state === 'unlisted' || fitFor(p, v).state === 'no') { toast(`This part is not listed for your ${vehicleName(v)}.`); return false; }
    if (!canOrder(p)) { toast('This part is out of stock.'); return false; }
    const sellers = sellersOf(s, p);
    if (!sellers.length || (s.live && (!sellers[0].price || sellers[0].stock == null))) { setDialog({ name: 'ask', product: p, vehicle: v }); return false; }
    if (sellers.length > 1) { setDialog({ name: 'sellers', product: p, vehicle: v, list: sellers, act, onPick: (o) => finish(act, o, qty, v, how, lock) }); return false; }
    return finish(act, sellers[0], qty, v, how, lock);
  };
}

// `wide` is for the product page, `how` is 'delivery' or 'pickup' when it was chosen there. Busy until the server has it, then a tick.
export default function BuyButtons({ product: p, qty = 1, wide, vehicle, how }) {
  const s = useStore(), go = useBuy(), [state, setState] = useState(''), alive = useRef(true), size = wide ? '' : ' sm', v = vehicle === undefined ? s.vehicle : vehicle;
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  const add = async () => {
    setState('adding');
    const r = await go('cart', p, qty, v);
    if (!alive.current) return;
    setState(r === false ? '' : 'added');
    if (r !== false) setTimeout(() => alive.current && setState(''), 1400);
  };
  const buy = () => go('buy', p, qty, v, how, () => setState('buying'));
  if (s.live && canOrder(p) && !sellersOf(s, p).some((o) => o.price > 0 && o.stock != null)) return <button className={`btn line${size}`} onClick={() => s.setDialog({ name: 'ask', product: p, vehicle: v })}>Ask for price{wide && ' and stock'}</button>;
  const I = { adding: LoaderCircle, added: Check }[state] || ShoppingCart;
  return <><button className={`btn line${size}`} disabled={state === 'adding'} onClick={add}><I size={wide ? 18 : 16} className={state === 'adding' ? 'wheel' : state === 'added' ? 'pop' : ''} aria-hidden="true" />{state === 'added' ? 'Added' : 'Add to cart'}</button>
    <button className={`btn${size}`} disabled={state === 'buying'} onClick={buy}>{state === 'buying' && <LoaderCircle size={16} className="wheel" aria-hidden="true" />}Buy now</button></>;
}

// Several shops sell the same part: the customer chooses. Lowest price first, then the nearest.
export function Sellers({ product: p, vehicle, list, act, onPick, onClose }) {
  const { place, live } = useStore();
  const rows = list.map((o) => ({ o, price: priceFor(o, vehicle).amount || 0, away: place && o.shop ? metres(place, o.shop.point) : null })).sort((a, b) => (a.price || 1e12) - (b.price || 1e12) || (a.away ?? 1e12) - (b.away ?? 1e12));
  return <Dialog title="Choose a shop" onClose={onClose}><div className="stack-s"><p className="soft"><b>{p.name}</b> <span className="code">{p.partNo}</span>, for {vehicle ? `your ${vehicleName(vehicle)}` : 'any vehicle'}</p>
    <div className="rows">{rows.map(({ o, away }) => <div key={o.id} className="between" style={{ paddingBlock: 14 }}><div><b>{o.shop?.name || 'Sparefixer catalogue'}</b><p className="small soft">{[o.shop?.city, away != null && `${distanceText(away)} straight line`, o.shop?.ratings > 0 && `rated ${o.shop.rating} out of 5`].filter(Boolean).join(', ')}{o.shop ? '. ' : ''}{stockText(o)}</p></div><div className="row"><Price product={live ? asSold(o, o) : o} vehicle={vehicle} /><button className={`btn sm ${act === 'cart' ? 'line' : ''}`} onClick={() => { onClose(); onPick(o); }}>{act === 'cart' ? 'Add to cart' : 'Buy now'}</button></div></div>)}</div></div></Dialog>;
}

// Without the marketplace server a question about stock goes to Sparefixer, where the administrator reads it.
export function AskStock({ product: p, vehicle: v, onClose }) {
  const { put, toast, account, online, vehicle } = useStore(), car = v || vehicle, [busy, setBusy] = useState(false);
  const form = useForm({ text: `Do you have this part, and what does it cost${car ? ` for my ${vehicleName(car)}` : ''}?`, phone: account?.phone || '' }, { text: need('your question'), phone: isPhone });
  const send = async (e) => { e.preventDefault(); if (!form.check()) return; setBusy(true); try { await put('reports', { id: newId('report'), kind: 'product', ref: p.id, label: `${p.brand} ${p.name} ${p.partNo}`, reason: 'Question about stock or price', text: `${form.values.text.trim()} Call ${form.values.phone}`, by: account?.name || 'A visitor', at: Date.now() }); toast(online ? 'Question sent to Sparefixer' : 'Question saved for the admin on this device'); onClose(); } catch (err) { form.setErrors({ text: err.message }); setBusy(false); } };
  return <Dialog title="Ask about stock and price" onClose={onClose}><form className="form" noValidate onSubmit={send}><p><b>{p.name}</b> <span className="code soft">{p.partNo}</span><br /><span className="small soft">{p.shop ? `${p.shop.name}, ${p.shop.city}. Call the shop for a quicker answer: ` : 'Sparefixer reads your question and calls you. You can also call '}<a className="link" href={`tel:${p.shop?.phone || '+919626750414'}`}>{p.shop?.phone || '+91 96267 50414'}</a></span></p><Field label="Your question" name="text" as="textarea" form={form} /><Field label="Mobile number" name="phone" type="tel" form={form} autoComplete="tel" /><button className="btn" disabled={busy}>Send question</button></form></Dialog>;
}
export const NoStock = ({ product, vehicle }) => { const { setDialog } = useStore(); return <><span className="small faint">{stockText(product)}</span><button className="btn line sm" onClick={() => setDialog({ name: 'ask', product, vehicle })}>Ask about stock</button></>; };
