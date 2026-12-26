// Answers the checkout and order pages while no marketplace server is behind the site (VITE_API_URL is empty): the same questions
// and the same shape of answers as backend/, for cash on delivery only. Orders stay in this browser, and every page about one says so.
import { vehicleName, withId } from './fitment.js';
import { cancelReason } from '../data/delivery.js';
import { orderJson, quote } from './orders.js';
import { load, local, newId, save } from './storage.js';

const no = (message, status = 409, code = '') => { throw Object.assign(Error(message), { status, code }); };
const GROUP = { pending: ['placed'], confirmed: ['accepted'], processing: ['processing', 'packed'], shipped: ['shipped'], out_for_delivery: ['out_for_delivery'], delivered: ['delivered'], cancelled: ['cancelled'] };

const sessions = () => load('checkouts', []), placing = new Map();
function keep(c) { save('checkouts', [c, ...sessions().filter((x) => x.id !== c.id)].slice(0, 10)); return c; }
const view = (c, s) => ({ id: c.id, source: c.source, addressId: s.data.addresses.some((a) => a.id === c.addressId) ? c.addressId : null, methods: c.methods, coupon: '', payment: c.payment, note: c.note, order: c.order ? { id: c.order, status: 'placed' } : null, quote: c.order || !c.items.length ? null : quote(s, c) });

async function place(s, c, checked) {
  const q = quote(s, c), address = s.data.addresses.find((a) => a.id === c.addressId), bad = q.lines.filter((l) => l.problem), stuck = q.shops.find((x) => x.problem);
  if (bad.length) no(bad.length === 1 && bad[0].name ? `${bad[0].name}: ${bad[0].problem}` : 'Some parts cannot be ordered. Check your cart.', 409, 'cart_changed');
  if (stuck) no(stuck.problem, 409, 'delivery');
  if (!address) no('Choose an address first', 422, 'address');
  if (q.lines.some((l) => l.fit === 'check') && !checked) no('Match the part number with your old part first, then tick the box', 409, 'unchecked');
  const at = Date.now(), id = 'SF' + at.toString(36).toUpperCase(), product = (l) => s.productById.get(l.offerId);
  const order = await s.put('orders', {
    id, accountId: s.account.id, customer: s.account.name, address, payment: 'cod', fee: q.shippingNote ? null : q.shipping, note: c.note, at, status: 'Placed', log: [{ status: 'Placed', at }], demo: true, total: q.total,
    lines: q.lines.map((l) => ({ productId: l.offerId, name: l.name, brand: l.brand, partNo: l.partNo, qty: l.qty, price: l.price, fit: l.fit, sellerId: product(l).sellerId || null, shopId: product(l).shopId || null, shop: l.shop, method: q.shops.find((x) => x.id === l.shopId).method, vehicle: l.vehicle ? vehicleName(l.vehicle) : 'Universal', car: l.vehicle })),
  });
  if (!s.online) for (const l of q.lines) { const { shop, ...record } = product(l); if (record.stock != null && record.sellerId) await s.put('products', { ...record, stock: record.stock - l.qty }); }
  await s.notify(s.account.id, `Demo order ${id} placed`, `/account/orders/${id}`);
  for (const to of new Set(order.lines.map((l) => l.sellerId).filter(Boolean))) await s.notify(to, `New demo order ${id} from ${s.account.name}`, '/seller/orders');
  if (c.source === 'cart') s.update((d) => ({ cart: d.cart.filter((x) => !q.lines.some((l) => l.offerId === x.id && l.vehicle?.id === withId(x.vehicle)?.id)) }));
  keep({ ...c, order: id, payment: 'cod' });
  return id;
}

export async function answer(now, method, path, body) {
  // Right after loading a page the shops and parts are still on their way. Without them a part would look as if nobody sold it.
  while (!now()?.ready || now().catalogue.loading) await new Promise((r) => setTimeout(r, 40));
  const s = now(), url = new URL(path, 'http://demo'), [, what, id, step] = url.pathname.split('/');
  if (path === '/checkout/quote') return body.items?.length ? quote(s, body) : no('There is nothing to check out', 400, 'empty');
  if (!s.account) no('Sign in first', 401);
  if (what === 'checkout') {
    if (!id) return view(keep({ id: newId('checkout'), accountId: s.account.id, addressId: (s.data.addresses.find((a) => a.isDefault) || s.data.addresses[0])?.id || null, payment: '', note: '', ...body, methods: body.methods || {} }), s);
    const c = sessions().find((x) => x.id === id && x.accountId === s.account.id) || no('We could not find that checkout', 404);
    if (step === 'order') { // pressed twice still makes one
      if (body.payment !== 'cod') no('Online payment is not switched on yet', 409, 'payment');
      if (!placing.has(id)) placing.set(id, (c.order ? Promise.resolve(c.order) : place(s, c, body.checked)).finally(() => placing.delete(id)));
      return { order: { id: await placing.get(id) }, pay: null };
    }
    return view(method === 'PATCH' && !c.order ? keep({ ...c, ...body }) : c, s);
  }
  const mine = async () => (await local.all('orders')).filter((o) => o.accountId === s.account.id);
  if (what === 'orders' && !id) { const show = GROUP[url.searchParams.get('show')], all = (await mine()).sort((a, b) => b.at - a.at).map((o) => orderJson(o, s)).filter((o) => !url.searchParams.get('show') || show?.includes(o.status)); return { total: all.length, items: all }; }
  if (what === 'orders') {
    const o = (await mine()).find((x) => x.id === id) || no('We could not find that order', 404);
    if (step === 'payment') return { id, status: o.status === 'Cancelled' ? 'cancelled' : 'cash', reason: '', total: o.total, until: null };
    if (step === 'cancel') {
      const { reason, error } = cancelReason(body.reason, body.text);
      if (error) no(error, 422, 'reason');
      if (!orderJson(o, s).parts[0].canCancel) no(o.status === 'Cancelled' ? 'This order is already cancelled' : 'This order has already been sent');
      const once = 'cancel ' + id, work = async () => {
        await s.cancelOrder({ ...o, reason });
        await s.notify(s.account.id, `Demo order ${id} is cancelled`, `/account/orders/${id}`);
        for (const to of new Set(o.lines.map((l) => l.sellerId).filter(Boolean))) await s.notify(to, `Order ${id} was cancelled by the customer: ${reason}`, '/seller/orders');
      };
      if (!placing.has(once)) placing.set(once, work().finally(() => placing.delete(once))); // pressed twice still cancels once
      await placing.get(once);
      return orderJson((await mine()).find((x) => x.id === id), s);
    }
    if (method === 'GET' && !step) return orderJson(o, s);
  }
  if (what === 'reviews') {
    const [order, i] = body.itemId.split(':'), o = (await mine()).find((x) => x.id === order), l = o?.lines[+i];
    if (o?.status !== 'Delivered') no('You can review a part after it is delivered');
    return s.put('reviews', { id: newId('review'), productId: l.productId, shopId: l.shopId, accountId: s.account.id, name: s.account.name, at: Date.now(), stars: body.stars, text: body.text });
  }
  if (what === 'products' && step === 'together') return []; // needs real orders from several customers
  if (what === 'payment-methods') return { online: null };
  return no('This opens once the marketplace server is switched on', 404, 'demo');
}
