// The checkout and the order desk: what may be ordered, what it costs, and what happens to an order afterwards.
// It runs on the site's own server (worker/), and in the browser for a copy of the site that has no server. `s` is the place it works on:
//   account, data { addresses, vehicles }, settings, productById, shopById, reviews     what is there right now
//   test          orders are only tried out, nothing is delivered
//   orders()      this customer's orders            checkout(id), keep(c)     the open checkouts
//   put, stock(lines, sign), notify, bought(lines)  what an order changes
//   photo(id)     whether this customer added that photo    keepPhotos(ids, order)     ties photos to their order
//   once(work)    does all of it or, when something fails, nothing
import { cancelReason, RETURN_REASONS } from '../data/delivery.js';
import { isName } from './account.js';
import { plain, vehicleName, withId } from './fitment.js';
import { canStillCancel, canStop, cancelled, isGone, labelOf, linesOf, methodOf, moved, nextSteps, orderJson, quote, READY, RETURN_STEPS, returnedOf, returnUntil, shopOf, stateOf, sumOf, UNPAID } from './orders.js';

export const no = (message, status = 409, code = '') => { throw Object.assign(Error(message), { status, code }); };
const GROUP = { pending: ['payment_pending', 'placed'], confirmed: ['accepted'], processing: ['processing', 'packed'], shipped: ['shipped'], out_for_delivery: ['out_for_delivery', 'ready_for_pickup'], delivered: ['delivered'], cancelled: ['cancelled'], declined: ['declined'] };
const tidy = (items) => (Array.isArray(items) ? items : []).slice(0, 50).map((i) => ({ offerId: String(i?.offerId), qty: Math.min(99, Math.max(1, Math.round(+i?.qty) || 1)), vehicle: plain(i?.vehicle) || null }));
// Only these can be changed from outside.
const wish = ({ items, addressId, methods, note, photos }) => ({ ...(items && { items: tidy(items) }), ...(addressId !== undefined && { addressId: addressId && String(addressId) }), ...(methods && { methods: Object.fromEntries(Object.entries(methods).filter(([, m]) => m === 'pickup' || m === 'delivery')) }), ...(note !== undefined && { note: String(note).slice(0, 500) }), ...(photos && { photos: Object.fromEntries(Object.entries(photos).filter(([k, id]) => k.length < 400 && /^(web|photo)-[\w-]{4,60}$/.test(id)).slice(0, 60)) }) });
const view = (c, s) => ({ id: c.id, source: c.source, addressId: s.data.addresses.some((a) => a.id === c.addressId) ? c.addressId : null, methods: c.methods, coupon: '', payment: c.payment, note: c.note, photos: c.photos || {}, order: c.order ? { id: c.order.id, status: c.order.status } : null, quote: c.order || !c.items.length ? null : quote(s, c) });
const word = (s) => (s.test ? 'Test order' : 'Order');
// Tells whoever sells these parts. The admin looks after those that no shop has listed.
const tellSellers = (s, lines, text) => [...new Set(lines.map((l) => l.sellerId || 'admin'))].map((to) => s.notify(to, text, to === 'admin' ? '/admin/orders' : '/seller/orders'));

// The photos of one line: its vehicle, shared by every part for that vehicle, and the old part itself.
const shots = (c, l) => (l.photos ? { vehicle: c.photos?.['v:' + l.vehicle.id], part: c.photos?.[l.key] } : null);
// From the last look at price and stock to the saved order nothing is waited for, so two people never get the same last part.
function place(s, c, { payment, checked, total }) {
  const q = quote(s, c), address = s.data.addresses.find((a) => a.id === c.addressId), bad = q.lines.filter((l) => l.problem), stuck = q.shops.find((x) => x.problem), online = payment === 'online';
  if (bad.length) no(bad.length === 1 && bad[0].name ? `${bad[0].name}: ${bad[0].problem}` : 'Some parts cannot be ordered. Check your cart.', 409, 'cart_changed');
  if (stuck) no(stuck.problem, 409, 'delivery');
  if (!address) no('Choose an address first', 422, 'address');
  if (online && q.open) no('Choose cash on delivery. The price of a part is still to be confirmed, so it cannot be paid online yet.', 409, 'payment');
  if (total != null && total !== q.total) no(`A price changed while you were here. The total is now ₹${q.total.toLocaleString('en-IN')}. Press again if you agree.`, 409, 'price_changed');
  if (q.lines.some((l) => l.fit === 'check') && !checked) no('Match the part number with your old part first, then tick the box', 409, 'unchecked');
  if (q.lines.some((l) => { const x = shots(c, l); return x && !(s.photo(x.vehicle) && s.photo(x.part)); })) no('Add a photo of your vehicle and of the old part first', 422, 'photos');
  const at = Date.now(), id = 'SF' + at.toString(36).toUpperCase() + String(crypto.getRandomValues(new Uint16Array(1))[0] % 1000).padStart(3, '0'), product = (l) => s.productById.get(l.offerId);
  const lines = q.lines.map((l) => ({ productId: l.offerId, name: l.name, brand: l.brand, partNo: l.partNo, qty: l.qty, price: l.price, ...(!l.price && l.mrp && { mrp: l.mrp }), fit: l.fit, sellerId: product(l).sellerId || null, shopId: product(l).shopId || null, shop: l.shop, method: q.shops.find((x) => x.id === l.shopId).method, vehicle: l.vehicle ? vehicleName(l.vehicle) : 'Universal', car: l.vehicle, ...(l.photos && { photos: shots(c, l) }) })), status = online ? UNPAID : 'Placed';
  const order = { id, accountId: s.account.id, customer: isName(s.account.name) ? address.name : s.account.name, address: s.checkAddress ? s.checkAddress(address) : address, payment: online ? 'online' : 'cod', fee: q.shippingNote ? null : q.shipping, note: c.note, ...(s.account.guess && { unproven: true }), ...(+s.settings.returnDays > 0 && { returnDays: +s.settings.returnDays }), at, status, log: [{ status, at }], demo: !!s.test, total: q.total, expected: Object.fromEntries(q.shops.filter((x) => x.expected).map((x) => [x.id, x.expected])), checkout: c.id, source: c.source, lines };
  const work = [s.put('orders', order), s.stock(lines, -1), s.keep({ ...c, payment: order.payment, order: { id, status: online ? 'payment_pending' : 'placed' } })];
  s.keepPhotos?.(lines.flatMap((l) => Object.values(l.photos || {})), id);
  if (!online) work.push(...tellPlaced(s, order));
  return { order, done: Promise.all(work) };
}
// Once an order is certain: the customer and every shop are told, and the parts leave the cart.
export function tellPlaced(s, o) {
  const work = [s.notify(o.accountId, `${word(s)} ${o.id} placed`, `/account/orders/${o.id}`), ...tellSellers(s, o.lines, `New ${word(s).toLowerCase()} ${o.id} from ${o.customer}`)];
  if (o.source === 'cart') work.push(s.bought(o.accountId, (x) => o.lines.some((l) => l.productId === x.id && withId(l.car)?.id === withId(x.vehicle)?.id)));
  return work;
}
// For the customer, a shop, the admin, or a payment that never came. Stock goes back once, because a part is cancelled only once.
// `by` is 'customer', 'time', or the account that stopped it. `who` is its name, and a new order can also be declined (`as`).
export function cancelParts(s, o, shops, reason, by, { as = 'Cancelled', who = 'Sparefixer' } = {}) {
  const own = ['customer', 'time'].includes(by), open = shops.filter((id) => (as === 'Declined' ? stateOf(o, id) === 'Placed' : own ? canStillCancel(stateOf(o, id)) : canStop(stateOf(o, id))));
  if (!open.length) no(isGone(o.status) ? `This order is already ${o.status.toLowerCase()}` : as === 'Declined' ? 'Only a new order can be declined. Cancel this one instead.' : own ? 'This order has already been sent' : 'This order is already delivered');
  const { order, gone } = cancelled(o, open, reason, as), did = as.toLowerCase(), work = [s.put('orders', order), s.stock(gone, 1), s.notify(o.accountId, by === 'customer' ? `${word(s)} ${o.id} is cancelled` : `${word(s)} ${o.id} was ${did}${reason ? `: ${reason}` : ` by ${who}`}`, `/account/orders/${o.id}`)];
  if (o.status !== UNPAID) work.push(...tellSellers(s, by === 'customer' ? gone : gone.filter((l) => l.sellerId && l.sellerId !== by), `Order ${o.id} was ${did} by ${by === 'customer' ? 'the customer' : who}${reason && `: ${reason}`}`));
  return { order, done: Promise.all(work) };
}
// A part that was ordered before its price was known gets one when the order is confirmed. The customer reads it and can still cancel.
function priced(o, shops, prices) {
  const lines = o.lines.map((l, i) => { const price = Math.round(+prices?.[i] * 100) / 100; return !l.price && shops.includes(shopOf(l)) && price > 0 && price < 1e7 ? { ...l, price } : l; }), fresh = lines.filter((l, i) => l !== o.lines[i]);
  if (!fresh.length) return { o, news: '' };
  const total = sumOf(lines.filter((l) => !isGone(stateOf(o, shopOf(l))))) + (o.fee || 0);
  return { o: { ...o, lines, total }, news: `. ${fresh.map((l) => `${l.name} costs ₹${l.price}`).join(', ')}, so the total is ₹${total}${o.fee == null ? ' plus delivery' : ''}. If you do not agree, cancel the order` };
}
// A shop or the admin moves its part one step on, never back and never past a step.
export function moveParts(s, was, shops, status, { day, courier, trackingNo, trackingUrl, prices, supplier } = {}) {
  const { o, news } = priced(was, shops, prices), from = stateOf(o, shops[0]), cut = (v, n) => String(v || '').trim().slice(0, n), url = cut(trackingUrl, 400);
  if (from === UNPAID || shops.some((id) => !nextSteps(o, id).includes(status))) no(`This order is ${labelOf(from).toLowerCase()} by now. Load the page again.`);
  if (url && !/^https?:\/\/[^\s"'<>]+$/.test(url)) no('The tracking link has to start with https://', 422);
  if (shops.some((id) => linesOf(o, id).some((l) => !l.price))) no('Set the price of every part first', 422);
  const sent = status === 'Shipped' && cut(courier, 60) && { courier: cut(courier, 60), no: cut(trackingNo, 60), url }, order = { ...moved(o, status, shops), ...(cut(supplier, 120) && { supplier: cut(supplier, 120) }), ...(sent && { sent: { ...o.sent, ...Object.fromEntries(shops.map((id) => [id, sent])) } }), ...(/^\d{4}-\d\d-\d\d$/.test(day) && { expected: { ...o.expected, ...Object.fromEntries(shops.map((id) => [id, day])) } }) };
  const rider = status === 'Out for delivery' && o.riders?.[shops[0]], name = status === 'Confirmed' ? 'accepted' : labelOf(status, methodOf(o, shops[0])).toLowerCase();
  return { order, done: Promise.all([s.put('orders', order), s.notify(o.accountId, `${word(s)} ${o.id} is now ${name}${rider ? ` with ${rider.name}, ${rider.phone}` : ''}${sent ? `, sent with ${sent.courier}${sent.no && `, number ${sent.no}`}` : status === READY ? `. Pick it up at ${o.lines.find((l) => l.shopId === shops[0])?.shop}` : ''}${news}`, `/account/orders/${o.id}`)]) };
}
// Who brings it. The customer sees the name and number, and the order keeps them when the delivery boy is taken off the list.
export function assignRider(s, o, shops, rider) {
  if (shops.some((id) => !canStop(stateOf(o, id)) || methodOf(o, id) !== 'delivery')) no('There is nothing left to deliver here');
  if (rider && (rider.hidden || !rider.available)) no(`${rider.name} is not available now`);
  const order = { ...o, riders: { ...o.riders, ...Object.fromEntries(shops.map((id) => [id, rider && { id: rider.id, name: rider.name, phone: rider.phone, at: Date.now() }])) } };
  return { order, done: Promise.all([s.put('orders', order)]) };
}
// ---- Returns ----
function askReturn(s, o, i, body) {
  const l = o.lines[i], left = l.qty - returnedOf(o, i), qty = Math.round(+body.qty) || 1, details = String(body.details || '').trim().slice(0, 1000);
  if (!returnUntil(o, l.shopId)) no(o.returnDays ? `The ${o.returnDays} days to return this part are over, or it is not delivered yet` : 'Call the shop about a return. Its number is in your order.');
  if (!l.price || qty < 1 || qty > left) no('A return for this part is already open', 409);
  if (!RETURN_REASONS.includes(body.reason)) no('Choose a reason', 422);
  if (!details && body.reason !== RETURN_REASONS.at(-1)) no('Tell the shop what is wrong', 422);
  const r = { id: `${o.id}-B${(o.returns?.length || 0) + 1}`, line: i, shopId: l.shopId, name: l.name, partNo: l.partNo, amount: l.price * qty, qty, reason: body.reason, details, want: body.want === 'replacement' ? 'replacement' : 'refund', status: 'requested', note: '', at: Date.now() }, order = { ...o, returns: [...(o.returns || []), r] };
  return { order, done: Promise.all([s.put('orders', order), ...tellSellers(s, [l], `${o.customer} wants to return ${l.name} from order ${o.id}: ${r.reason}`)]) };
}
// The shop's or the admin's answer to a return. Money paid online goes back through Razorpay after the part has arrived. Cash is paid back by hand, and `reference` says how.
export function moveReturn(s, o, id, { status, note, reference, again }) {
  const r = o.returns?.find((x) => x.id === id) || no('We could not find that return', 404), l = o.lines[r.line], text = String(note || '').trim().slice(0, 400), how = String(reference || '').trim().slice(0, 120), amount = l.price * r.qty, online = !!o.paid && (status === 'refunded' || (status === 'received' && r.want === 'refund'));
  if (!RETURN_STEPS[r.status]?.includes(status) || r.refund) no('This return has moved on by now. Load the page again.');
  if (status === 'rejected' && !text) no('Tell the customer why', 422);
  if (status === 'refunded' && !o.paid && !how) no('Write how you paid it back, for example the UPI reference', 422);
  const refund = online ? { status: 'pending', payment: o.paid } : status === 'refunded' ? { status: 'processed', reference: how } : null;
  if (status === 'replaced' && l.sellerId && !(s.productById.get(l.productId)?.stock >= r.qty)) no('There is none left in stock to send. Pay the money back instead.');
  const paid = refund && { id: `${o.id}-R${(o.refunds?.length || 0) + 1}`, amount, at: Date.now(), why: `Returned: ${l.name}`, ...refund }, next = { ...r, status: online ? 'received' : status, ...(text && { note: text }), ...(paid && { refund: paid.id }) };
  const order = { ...o, returns: o.returns.map((x) => (x.id === id ? next : x)), ...(paid && { refunds: [...(o.refunds || []), paid] }) };
  const say = { approved: `Your return of ${l.name} was accepted${text && `: ${text}`}`, rejected: `Your return of ${l.name} was refused: ${text}`, received: `The shop has ${l.name} back${online ? `. ₹${amount} is on its way to you` : ''}`, refunded: online ? `₹${amount} for ${l.name} is on its way back to you` : `₹${amount} for ${l.name} was paid back: ${how}`, replaced: `Your replacement for ${l.name} is on its way${text && `: ${text}`}` }[status];
  return { order, done: Promise.all([s.put('orders', order), ...(status === 'received' && again ? [s.stock([{ ...l, qty: r.qty }], 1)] : status === 'replaced' ? [s.stock([{ ...l, qty: r.qty }], -1)] : []), s.notify(o.accountId, say, `/orders/${o.id}/refund`)]) };
}

export async function desk(s, method, path, body = {}) {
  const url = new URL(path, 'http://desk'), [, what, id, step] = url.pathname.split('/').map(decodeURIComponent);
  if (url.pathname === '/checkout/quote') return body.items?.length ? quote(s, { ...body, items: tidy(body.items) }) : no('There is nothing to check out', 400, 'empty');
  if (!s.account) no('Sign in first', 401);
  if (what === 'checkout') {
    if (!id) return view(await s.keep({ id: s.newId('checkout'), accountId: s.account.id, addressId: (s.data.addresses.find((a) => a.isDefault) || s.data.addresses[0])?.id || null, payment: '', note: '', methods: {}, items: [], source: body.source === 'cart' ? 'cart' : 'now', at: Date.now(), ...wish(body) }), s);
    const c = s.checkout(id) || no('We could not find that checkout', 404);
    if (c.accountId !== s.account.id) no('We could not find that checkout', 404);
    if (step === 'order') { // pressed twice still makes one
      if (body.payment !== 'cod' && !(body.payment === 'online' && s.online)) no('Online payment is not switched on yet', 409, 'payment');
      if (c.order) return { order: { id: c.order.id }, pay: null };
      const { order, done } = s.once ? s.once(() => place(s, c, body)) : place(s, c, body); await done;
      return { order: { id: order.id }, pay: null };
    }
    return view(method === 'PATCH' && !c.order ? await s.keep({ ...c, ...wish(body) }) : c, s);
  }
  if (what === 'orders') {
    const mine = (await s.orders()).filter((o) => o.accountId === s.account.id);
    if (!id) { const show = url.searchParams.get('show'), size = Math.min(100, +url.searchParams.get('size') || 20), all = mine.sort((a, b) => b.at - a.at).map((o) => orderJson(o, s)).filter((o) => !show || (show === 'returned' ? o.returns.length > 0 : show === 'refunded' ? o.refunds.some((r) => r.status === 'processed') : GROUP[show]?.includes(o.status))); return { total: all.length, items: all.slice(0, size) }; }
    const o = mine.find((x) => x.id === id) || no('We could not find that order', 404);
    if (step === 'payment') return { id, status: isGone(o.status) ? 'cancelled' : 'cash', reason: '', total: o.total, until: null };
    if (step === 'cancel') {
      const { reason, error } = cancelReason(body.reason, body.text), parts = orderJson(o, s).parts.filter((p) => !Array.isArray(body.parts) || body.parts.includes(p.ref));
      if (error) no(error, 422, 'reason');
      const { order, done } = cancelParts(s, o, parts.map((p) => p.shop.id), reason, 'customer'); await done;
      return orderJson(order, s);
    }
    if (method === 'GET' && !step) return orderJson(o, s);
  }
  if (what === 'returns' && method === 'POST') {
    const [order, i] = String(id ? id.split('-')[0] : body.itemId).split(':'), o = (await s.orders()).find((x) => x.id === order && x.accountId === s.account.id), r = id && o?.returns?.find((x) => x.id === id);
    if (!o || (id ? !r : !o.lines[+i])) no('We could not find that part in your orders', 404);
    if (id && (step !== 'cancel' || !['requested', 'approved'].includes(r.status))) no('This return can no longer be stopped');
    const { order: next, done } = id ? { order: { ...o, returns: o.returns.map((x) => (x === r ? { ...r, status: 'cancelled' } : x)) } } : askReturn(s, o, +i, body);
    if (id) { await s.put('orders', next); await Promise.all(tellSellers(s, [o.lines[r.line]], `${o.customer} keeps ${r.name} from order ${o.id} after all`)); } else await done;
    return orderJson(next, s);
  }
  if (what === 'reviews' && method === 'POST') {
    const [order, i] = String(body.itemId).split(':'), o = (await s.orders()).find((x) => x.id === order && x.accountId === s.account.id), l = o?.lines[+i], stars = Math.round(+body.stars);
    if (!l || stateOf(o, l.shopId) !== 'Delivered') no('You can review a part after it is delivered');
    if (!(stars >= 1 && stars <= 5)) no('Choose 1 to 5 stars', 422);
    if (s.reviews.some((r) => r.productId === l.productId && r.accountId === s.account.id)) no('You reviewed this part already');
    return s.put('reviews', { id: s.newId('review'), productId: l.productId, shopId: l.shopId, accountId: s.account.id, name: s.account.name.split(' ')[0], at: Date.now(), stars, text: String(body.text || '').slice(0, 2000) });
  }
  if (what === 'payment-methods') return { online: null };
  return no('This opens once the marketplace server is switched on', 404, 'demo');
}
