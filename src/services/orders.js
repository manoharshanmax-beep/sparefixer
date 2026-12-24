// Pure order rules, covered by `npm test`.
import { AREA, delivers } from '../data/delivery.js';
import { canOrder, vehicleName, withId } from './fitment.js';
import { totalText } from './text.js';

export const STATUSES = ['Placed', 'Confirmed', 'Processing', 'Packed', 'Shipped', 'Out for delivery', 'Delivered'];
// The same steps as the marketplace server names them.
const STEP = { Placed: 'placed', Confirmed: 'accepted', Processing: 'processing', Packed: 'packed', Shipped: 'shipped', 'Out for delivery': 'out_for_delivery', Delivered: 'delivered', Cancelled: 'cancelled' };
const stepOf = (status) => STEP[status];
const orderShops = (o) => [...new Set(o.lines.map((l) => l.shopId || null))];
export const orderTotal = (o) => totalText(o.total, o.lines.filter((l) => !l.price).length);
export const moved = (o, status) => ({ ...o, status, log: [...o.log, { status, at: Date.now() }] });
// The prices agreed with the customer by phone, one for each line.
export function withPrices(o, prices) {
  const lines = o.lines.map((l, i) => ({ ...l, price: +prices[i] }));
  return { ...o, lines, total: lines.reduce((n, l) => n + l.price * l.qty, 0) + (o.fee || 0) };
}

// ---- The demo store's answers, in the shape the marketplace server uses ----
// `s` is the store. What an order of these parts would cost now, and what stands in its way.
const unset = (fee) => fee === '' || fee == null; // no delivery fee was set, so it is not called free
const HOUSE = { id: 'sparefixer', name: 'Sparefixer catalogue', city: '' }; // catalogue parts that no shop has listed yet

export function quote(s, { items, addressId, methods = {} }) {
  const address = s.data.addresses.find((a) => a.id === addressId) || null;
  const lines = items.map((w) => {
    const vehicle = withId(w.vehicle), l = s.lineOf({ key: `${w.offerId}@${vehicle?.id || ''}`, id: w.offerId, qty: w.qty, vehicle }), p = l.product, price = l.price.amount || null;
    const problem = !p || p.hidden || (p.sellerId && (!p.shop || p.shop.hidden)) ? 'This part is no longer sold' : p.shop?.closed ? `${p.shop.name} is closed for now` : !vehicle && !p.universal ? 'Choose the vehicle this part is for' : l.price.state === 'unlisted' ? `This part is not listed for the ${vehicleName(vehicle)}` : !canOrder(p) ? 'Out of stock' : p.stock != null && p.stock < w.qty ? `Only ${p.stock} left` : '';
    return { offerId: w.offerId, productId: w.offerId, key: l.key, qty: w.qty, vehicle, name: p?.name, brand: p?.brand, partNo: p?.partNo, shopId: p?.shop?.id || HOUSE.id, shop: p?.shop?.name || HOUSE.name, price, mrp: p?.mrp || null, basis: l.price.state, discount: 0, total: problem || !price ? null : price * w.qty, available: p?.stock ?? 99, problem };
  });
  const good = lines.filter((l) => !l.problem), fee = +s.settings.deliveryFee || 0;
  const shops = [...new Set(good.map((l) => l.shopId))].map((id) => {
    const shop = s.shopById.get(id) || HOUSE, canPickup = !!shop.pickup, canDeliver = shop.delivers !== false, method = methods[id] || (canDeliver ? 'delivery' : 'pickup');
    return { id, name: shop.name, slug: shop.slug, city: shop.city, canDeliver, canPickup, method, expected: null, shipping: 0, problem: method === 'delivery' && address && !delivers(address.pin) ? `We do not deliver to ${address.pin} yet, only in the ${AREA} area.` : '' };
  });
  const sent = shops.find((x) => x.method === 'delivery'), subtotal = good.reduce((n, l) => n + (l.total || 0), 0), shipping = sent ? fee : 0;
  if (sent) sent.shipping = fee;
  return { lines, shops, coupon: null, couponProblem: '', subtotal, discount: 0, shipping, total: subtotal + shipping, tax: null, taxes: [], shippingNote: sent && !unset(s.settings.deliveryFee) ? '' : sent ? 'Agreed by phone' : '', open: good.filter((l) => !l.price).length };
}

// A saved demo order. It has one status for all its parts.
export function orderJson(o, s) {
  const status = stepOf(o.status), log = o.log.map((e) => ({ status: stepOf(e.status), label: e.status, note: '', shop: null, at: e.at })), moving = STATUSES.indexOf(o.status), can = moving >= 0 && moving < STATUSES.indexOf('Shipped');
  const parts = orderShops(o).map((shopId) => {
    const own = o.lines.map((l, i) => ({ ...l, i })).filter((l) => (l.shopId || null) === shopId), shop = s.shopById.get(shopId);
    return { id: `${o.id}:${shopId || HOUSE.id}`, ref: o.id, status, label: o.status, method: own[0].method || 'delivery', shop: shop ? { id: shop.id, name: shop.name, slug: shop.slug, phone: shop.phone, address: shop.address, city: shop.city, point: shop.point } : { ...HOUSE, id: shopId || HOUSE.id, name: own[0].shop }, canCancel: can, cancelReason: o.reason || '', returnUntil: null, expected: null, code: null, delivery: null, courier: '', trackingNo: '', trackingUrl: '', invoice: null, deliveredAt: o.log.find((e) => e.status === 'Delivered')?.at || null,
      items: own.map((l) => ({ id: `${o.id}:${l.i}`, offerId: l.productId, productId: l.productId, name: l.name, brand: l.brand, partNo: l.partNo, qty: l.qty, price: l.price || null, total: l.price ? l.price * l.qty : null, vehicle: l.car || null, vehicleText: l.vehicle, returned: 0, returnable: false, reviewed: s.reviews.some((r) => r.productId === l.productId && r.accountId === o.accountId) })) };
  });
  const open = o.lines.filter((l) => !l.price).length, subtotal = o.lines.reduce((n, l) => n + (l.price || 0) * l.qty, 0);
  return { id: o.id, status, label: o.status, customer: o.customer, address: o.address, payment: o.payment, paid: o.status === 'Delivered', subtotal, discount: 0, shipping: o.fee || 0, shippingNote: unset(o.fee) ? 'Agreed by phone' : '', total: o.total, open, note: o.note || '', test: true, demo: true, at: o.at, payBy: null, returnDays: null, items: o.lines.map((l) => l.name + (l.qty > 1 ? ` × ${l.qty}` : '')).join(', '), parts, log, returns: [], payments: [], refunds: [] };
}
