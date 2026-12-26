import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Check, LoaderCircle, ShoppingCart } from 'lucide-react';
import { useStore } from '../context/Store.jsx';
import { fitFor, lacks, plain, priceFor, stockText, vehicleName } from '../services/fitment.js';
import { distanceText, metres } from '../services/location.js';
import { newId } from '../services/storage.js';
import { Price } from './ProductCard.jsx';
import { Dialog, Field, isPhone, need, useForm } from './ui.jsx';

// What someone wants to buy is kept for this tab, so signing in, also with Google, comes back to the same checkout.
export const WANT = 'sparefixer:buy';
export function useCheckout() {
  const nav = useNavigate();
  // The button stays locked while the next page is fetched, so that page opens at once.
  return async (want) => { const from = location.href; sessionStorage.setItem(WANT, JSON.stringify(want)); await Promise.all([import('../pages/Checkout.jsx').catch(() => {}), new Promise((r) => setTimeout(r, 400))]); if (location.href === from) nav('/checkout'); };
}
// Every shop this part can be bought from right now: with a price and stock, and for this vehicle.
export const sellersOf = (s, p, v) => s.offersFor(p).filter((o) => !v || fitFor(o, v).state !== 'no');
// All the buttons go through the same questions: which vehicle, does it fit, which shop. Answers false when nothing was bought yet.
// `act` is 'cart' or 'buy', and 'quote', 'stock' or 'back' to ask about a price or stock, or to hear when it is back.
export function useBuy() {
  const s = useStore(), checkout = useCheckout(), { vehicle, setDialog, toast, addToCart } = s;
  const finish = (act, p, qty, v, how, lock) => (act === 'cart' ? addToCart(p, qty, v) : (lock?.(), checkout({ source: 'now', items: [{ offerId: p.id, qty, vehicle: p.universal ? null : plain(v) }], ...(how && p.shopId && { methods: { [p.shopId]: how } }) }), true));
  return function go(act, p, qty = 1, v = vehicle, how = '', lock) {
    if (!v && !p.universal) { setDialog({ name: 'vehicle', then: (picked) => go(act, p, qty, picked, how, lock) }); return false; }
    if (fitFor(p, v).state === 'no') { toast(`This part is not compatible with your ${vehicleName(v)}.`); return false; }
    const sellers = sellersOf(s, p, v), asking = ['quote', 'stock', 'back'].includes(act);
    if (asking || !sellers.length) { setDialog({ name: 'ask', product: p, vehicle: v, about: asking ? act : lacks(s.everyOffer(p)) }); return false; }
    if (sellers.length > 1) { setDialog({ name: 'sellers', product: p, vehicle: v, list: sellers, act, onPick: (o) => finish(act, o, qty, v, how, lock) }); return false; }
    return finish(act, sellers[0], qty, v, how, lock);
  };
}

// `wide` is for the product page, `how` is 'delivery' or 'pickup' when it was chosen there. Busy until the server has it, then a tick.
// Without a shop's price and stock there is nothing to order, so the buttons say what is missing and ask for it.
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
    const why = lacks(s.everyOffer(p)), ask = (act, label, kind = '') => <button className={`btn${kind}${size}`} onClick={() => go(act, p, qty, v)}>{label}</button>;
    if (why === 'back') return <><button className={`btn line${size}`} disabled>Out of stock</button>{ask('back', 'Notify me')}</>;
    return <>{why !== 'stock' && ask('quote', 'Request price')}{why !== 'price' && ask('stock', 'Check availability', why === 'stock' ? '' : ' line')}</>;
  }
  const I = { adding: LoaderCircle, added: Check }[state] || ShoppingCart;
  return <><button className={`btn line${size}`} disabled={state === 'adding'} onClick={add}><I size={wide ? 18 : 16} className={state === 'adding' ? 'wheel' : state === 'added' ? 'pop' : ''} aria-hidden="true" />{state === 'added' ? 'Added' : 'Add to cart'}</button>
    <button className={`btn${size}`} disabled={state === 'buying'} onClick={buy}>{state === 'buying' && <LoaderCircle size={16} className="wheel" aria-hidden="true" />}Buy now</button></>;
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
  back: ['Tell me when it is back', () => 'Please tell me when this part is back in stock.', 'Waits for stock', 'Notify me'],
};
export function AskStock({ product: p, vehicle: v, about, onClose }) {
  const { put, toast, account, online, vehicle } = useStore(), car = v || vehicle, [busy, setBusy] = useState(false), [title, text, reason, action] = ASK[about] || ASK.quote, back = about === 'back';
  const form = useForm({ text: text(car ? ` for my ${vehicleName(car)}` : ''), phone: account?.phone || '' }, { text: need('your question'), phone: isPhone });
  const send = async (e) => { e.preventDefault(); if (!form.check()) return; setBusy(true); try { await put('reports', { id: newId('report'), kind: back ? 'back' : 'product', ref: p.id, label: `${p.brand} ${p.name} ${p.partNo}`, reason, text: `${form.values.text.trim()}${car ? ` My vehicle: ${vehicleName(car)}.` : ''} Call ${form.values.phone}`, by: account?.name || 'A visitor', at: Date.now() }); toast(!online ? 'Saved for the admin on this device' : back ? account ? 'We tell you under Notifications when it is back' : 'We call you when it is back' : 'Sent to Sparefixer. We call you back.'); onClose(); } catch (err) { form.setErrors({ text: err.message }); setBusy(false); } };
  return <Dialog title={title} onClose={onClose}><form className="form" noValidate onSubmit={send}><p><b>{p.name}</b> <span className="code soft">{p.partNo}</span><br /><span className="small soft">{p.shop ? `${p.shop.name}, ${p.shop.city}. Call the shop for a quicker answer: ` : 'No shop has confirmed a price and stock for this part yet, so it cannot be ordered online. Sparefixer reads your question and calls you. You can also call '}<a className="link" href={`tel:${p.shop?.phone || '+919626750414'}`}>{p.shop?.phone || '+91 96267 50414'}</a></span></p>{!back && <Field label="Your question" name="text" as="textarea" form={form} />}<Field label="Mobile number" name="phone" type="tel" form={form} autoComplete="tel" /><button className="btn" disabled={busy}>{busy ? 'Sending' : action}</button></form></Dialog>;
}
