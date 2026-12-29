// Pure order rules, covered by `npm test`.
import { PHONE_TEXT } from '../data/contact.js';
import { cannotReach, reaches } from '../data/delivery.js';
import { fitFor, lineProblem, priceFor, withId } from './fitment.js';

export const READY = 'Ready for pickup';
export const STATUSES = ['Placed', 'Confirmed', 'Processing', 'Packed', 'Shipped', 'Out for delivery', READY, 'Delivered'];
const WAYS = { delivery: STATUSES.filter((s) => s !== READY), pickup: STATUSES.filter((s) => s !== 'Shipped' && s !== 'Out for delivery') };
export const UNPAID = 'Awaiting payment'; // an online order whose money has not arrived yet
// An order that will not come. A shop declines a new one, and anyone who may can cancel a later one.
export const isGone = (status) => status === 'Cancelled' || status === 'Declined';
export const labelOf = (status, method = 'delivery') => (status === 'Packed' && method === 'delivery' ? 'Ready for dispatch' : status);
// The same steps as the marketplace server names them.
const STEP = { [UNPAID]: 'payment_pending', Placed: 'placed', Confirmed: 'accepted', Processing: 'processing', Packed: 'packed', Shipped: 'shipped', 'Out for delivery': 'out_for_delivery', [READY]: 'ready_for_pickup', Delivered: 'delivered', Cancelled: 'cancelled', Declined: 'declined' };
const HOUSE = { id: 'sparefixer', name: 'Sparefixer', city: '', phone: PHONE_TEXT }; // sells the catalogue parts that no shop has listed
export const shopOf = (l) => l.shopId || HOUSE.id;

// ---- Who has how much of an order ----
// Every shop moves its own part. The order as a whole is as far as its slowest part.
export const orderShops = (o) => [...new Set(o.lines.map(shopOf))];
export const stateOf = (o, shop) => o.states?.[shop] || o.status;
export const linesOf = (o, shop) => o.lines.filter((l) => shopOf(l) === shop);
export const methodOf = (o, shop) => linesOf(o, shop)[0]?.method || 'delivery';
// The steps that can come next. A courier (“Shipped”) comes in between only when one is used.
export const nextSteps = (o, shop) => { const at = stateOf(o, shop), way = WAYS[methodOf(o, shop)], i = way.indexOf(at); return i < 0 || !way[i + 1] ? [] : way[i + 1] === 'Shipped' ? ['Out for delivery', 'Shipped'] : [way[i + 1]]; };
export const sumOf = (lines) => lines.reduce((n, l) => n + (l.price || 0) * l.qty, 0);
export const canStillCancel = (status) => status === UNPAID || status === READY || (STATUSES.includes(status) && STATUSES.indexOf(status) < STATUSES.indexOf('Shipped'));
// The shop and the admin can also stop an order that is on its way, for example when nobody takes it in.
export const canStop = (status) => !isGone(status) && status !== 'Delivered';
export function moved(o, status, shops = orderShops(o)) {
  const all = orderShops(o), states = Object.fromEntries(all.map((id) => [id, shops.includes(id) ? status : stateOf(o, id)])), open = Object.values(states).filter((x) => !isGone(x));
  return { ...o, states, status: open.length ? open.reduce((a, b) => (STATUSES.indexOf(b) < STATUSES.indexOf(a) ? b : a)) : Object.values(states).every((x) => x === 'Declined') ? 'Declined' : 'Cancelled', log: [...o.log, { status, at: Date.now(), ...(all.length > 1 && shops.length < all.length && { shop: shops[0] }) }] };
}
// Takes the parts of these shops out. What is left to pay on delivery goes down, and money that was paid online is owed back.
export function cancelled(o, shops, reason, as = 'Cancelled') {
  const next = moved(o, as, shops), left = o.lines.filter((l) => !isGone(next.states[shopOf(l)])), gone = o.lines.filter((l) => shops.includes(shopOf(l))), back = sumOf(gone) + (left.length ? 0 : o.fee || 0);
  return { order: { ...next, reason, reasons: { ...o.reasons, ...Object.fromEntries(shops.map((id) => [id, reason])) }, ...(left.length && !o.paid && { total: sumOf(left) + (o.fee || 0) }), ...(o.paid && { refunds: [...(o.refunds || []), { id: `${o.id}-R${(o.refunds?.length || 0) + 1}`, amount: back, status: 'pending', payment: o.paid, why: as, at: Date.now() }] }) }, gone };
}

// ---- Returns ----
// How long a part can be returned is set by the admin, and an order keeps what was promised when it was placed. Without it returns go through the shop by phone.
const DAY = 864e5, deliveredAt = (o, shop) => (stateOf(o, shop) === 'Delivered' ? o.log.findLast((e) => e.status === 'Delivered' && (!e.shop || e.shop === shop))?.at || null : null);
export function returnUntil(o, shop) { const at = deliveredAt(o, shop), until = at && o.returnDays > 0 ? at + o.returnDays * DAY : 0; return until > Date.now() ? until : null; }
const live = (r) => !['rejected', 'cancelled'].includes(r.status);
export const returnedOf = (o, i) => (o.returns || []).filter((r) => r.line === i && live(r)).reduce((n, r) => n + r.qty, 0);
// Money on its way back through Razorpay counts as paid back only once Razorpay says so.
export const returnState = (o, r) => (r.status === 'received' && r.refund && o.refunds?.find((x) => x.id === r.refund)?.status === 'processed' ? 'refunded' : r.status);
export const RETURN_STEPS = { requested: ['approved', 'rejected'], approved: ['received', 'rejected'], received: ['refunded', 'replaced'] };

// ---- The answers, in the shape the marketplace server uses. `s` is what is on sale now, see desk.js ----
const unset = (fee) => fee === '' || fee == null; // no delivery fee was set, so it is not called free
export const lineWith = (product, line) => { const price = product ? priceFor(product, line.vehicle) : { state: 'gone' }; return { ...line, product, price, total: price.amount && product.price ? price.amount * line.qty : null }; };
const inDays = (n) => (+n > 0 ? new Date(Date.now() + 198e5 + n * 864e5).toISOString().slice(0, 10) : null); // counted from today in India

const FIT = { yes: 'confirmed', any: 'universal', maybe: 'check' };
// A part that replaces an old one needs a photo of the vehicle and of that old part, so the right one is sent.
export const needsPhotos = (p) => !p.universal && !['lubricants', 'accessories'].includes(p.cat);
// What these parts would cost now, and what stands in the way of ordering them.
export function quote(s, { items, addressId, methods = {} }) {
  const address = s.data.addresses.find((a) => a.id === addressId) || null, used = new Map();
  const lines = items.map((w) => {
    const vehicle = withId(w.vehicle), l = lineWith(s.productById.get(w.offerId), { key: `${w.offerId}@${vehicle?.id || ''}`, id: w.offerId, qty: w.qty, vehicle }), p = l.product, price = p?.price > 0 ? p.price : null, all = (used.get(w.offerId) || 0) + w.qty; // the same part can be there twice, for two vehicles
    const problem = lineProblem(l) || (p.stock != null && all > p.stock ? `Only ${p.stock} left` : '');
    if (!problem) used.set(w.offerId, all);
    return { offerId: w.offerId, productId: w.offerId, key: l.key, qty: w.qty, vehicle, name: p?.name, brand: p?.brand, partNo: p?.partNo, shopId: p?.shop?.id || HOUSE.id, shop: p?.shop?.name || HOUSE.name, fit: p && (p.asType ? 'number' : FIT[fitFor(p, vehicle).state]), price, mrp: p?.mrp || null, discount: 0, total: problem || !price ? null : price * w.qty, available: p?.stock ?? 99, problem, photos: !problem && needsPhotos(p) };
  });
  const good = lines.filter((l) => !l.problem), fee = +s.settings.deliveryFee || 0;
  const shops = [...new Set(good.map((l) => l.shopId))].map((id) => {
    const shop = s.shopById.get(id) || HOUSE, canPickup = !!shop.pickup, canDeliver = shop.delivers !== false, method = canPickup && (methods[id] === 'pickup' || !canDeliver) ? 'pickup' : 'delivery';
    return { id, name: shop.name, slug: shop.slug, city: shop.city, canDeliver, canPickup, method, expected: method === 'delivery' && shop !== HOUSE ? inDays(shop.deliveryDays ?? s.settings.deliveryDays) : null, shipping: 0, problem: method === 'delivery' && address && !reaches(address) ? cannotReach(address) : '' };
  });
  const sent = shops.find((x) => x.method === 'delivery'), subtotal = good.reduce((n, l) => n + l.total, 0), shipping = sent ? fee : 0;
  if (sent) sent.shipping = fee;
  return { lines, shops, open: good.filter((l) => !l.price).length, coupon: null, couponProblem: '', subtotal, discount: 0, shipping, total: subtotal + shipping, tax: null, taxes: [], shippingNote: sent && !unset(s.settings.deliveryFee) ? '' : sent ? 'Agreed by phone' : '' };
}

export function orderJson(o, s) {
  const name = (id) => s.shopById.get(id)?.name || linesOf(o, id)[0]?.shop, log = o.log.map((e) => ({ status: STEP[e.status], label: labelOf(e.status, methodOf(o, e.shop || orderShops(o)[0])), note: '', shop: e.shop ? name(e.shop) : null, at: e.at }));
  const parts = orderShops(o).map((id) => {
    const own = o.lines.map((l, i) => ({ ...l, i })).filter((l) => shopOf(l) === id), shop = s.shopById.get(id), until = returnUntil(o, id), sent = o.sent?.[id], at = stateOf(o, id), step = STATUSES.indexOf(at), method = own[0].method || 'delivery', rider = canStop(at) && o.riders?.[id];
    return { id: `${o.id}:${id}`, ref: `${o.id}:${id}`, status: STEP[at], label: labelOf(at, method), method, shop: shop ? { id, name: shop.name, slug: shop.slug, phone: shop.phone, address: shop.address, city: shop.city, point: shop.point } : { ...HOUSE, id, name: own[0].shop }, total: sumOf(own), canCancel: canStillCancel(at), cancelReason: o.reasons?.[id] || o.reason || '', returnUntil: until, expected: o.expected?.[id] || null, code: null, delivery: rider ? { partner: { name: rider.name, phone: rider.phone } } : null, courier: sent?.courier || '', trackingNo: sent?.no || '', trackingUrl: sent?.url || '', invoice: s.bills && step >= 1 ? `BILL/${o.id}/${orderShops(o).indexOf(id) + 1}` : null, deliveredAt: deliveredAt(o, id),
      items: own.map((l) => ({ id: `${o.id}:${l.i}`, offerId: l.productId, productId: l.productId, name: l.name, brand: l.brand, partNo: l.partNo, qty: l.qty, price: l.price || null, total: l.price ? l.price * l.qty : null, vehicle: l.car || null, vehicleText: l.vehicle, fit: l.fit, photos: l.photos || null, returned: returnedOf(o, l.i), returnable: !!l.price, reviewed: s.reviews.some((r) => r.productId === l.productId && r.accountId === o.accountId) })) };
  });
  const open = o.lines.filter((l) => !l.price).length, test = o.demo !== false;
  return { id: o.id, status: STEP[o.status], label: labelOf(o.status, methodOf(o, orderShops(o)[0])), customer: o.customer, address: o.address, payment: o.payment, paid: !!o.paid || o.status === 'Delivered', subtotal: sumOf(o.lines), discount: 0, shipping: o.fee || 0, shippingNote: unset(o.fee) ? 'Agreed by phone' : '', total: o.total, open, note: o.note || '', test, demo: test, at: o.at, payBy: o.payBy || null, returnDays: o.returnDays || null, items: o.lines.map((l) => l.name + (l.qty > 1 ? ` × ${l.qty}` : '')).join(', '), parts, log, payments: o.payments || [],
    returns: (o.returns || []).map((r) => ({ id: r.id, ref: r.id.split('-').pop(), itemId: `${o.id}:${r.line}`, qty: r.qty, want: r.want, status: returnState(o, r), reason: r.reason, note: r.note || '', at: r.at })),
    refunds: (o.refunds || []).map((r) => ({ id: r.id, amount: r.amount, status: r.status, reason: r.why || 'Refund', asked: r.at, how: r.payment ? o.payments?.find((x) => x.status === 'captured')?.method || 'online' : 'hand', reference: r.reference || '' })) };
}
