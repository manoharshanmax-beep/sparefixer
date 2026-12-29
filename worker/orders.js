// Orders on the site's own server: the shared desk (src/services/desk.js) working on this database, plus what only a server can do.
import { subOf } from '../src/data/categories.js';
import { assignRider, cancelParts, desk, moveParts, moveReturn, no, tellPlaced } from '../src/services/desk.js';
import { isGone, linesOf, orderJson, orderShops, returnState, stateOf, sumOf, UNPAID } from '../src/services/orders.js';
import { hold, look, payBack, payMethods, payMode, signed, startPay } from './pay.js';
import { cleanAddress } from './rules.js';
import { PART_TYPES } from '../src/data/partTypes.js';
import { typeItem } from '../src/services/fitment.js';

// The parts list of this version of the site. What no shop has listed is ordered from it, so its name, fit and MRP never come from the customer.
const catalogue = (env) => env.ASSETS.fetch('https://sparefixer.com/data/parts.json').then((r) => r.json()).then(({ items }) => [...PART_TYPES.map(typeItem), ...items.map((p) => ({ ...p, sub: subOf(p) }))]).catch(() => no('The parts list did not load. Try again.', 503));
// What the desk works on. Everything is read at this moment and written at once, so it is made right before it is used.
export function deskFor(site, me) {
  const settings = site.read('settings', 'site') || {}, shopById = new Map(site.list('shops').filter((s) => !s.hidden).map((s) => [s.id, s]));
  const edits = new Map(site.parts && site.list('overrides').map((e) => [e.id, e]));
  const productById = new Map((site.parts || []).map((p) => { const e = edits.get('part:' + p.id); return [p.id, e ? { ...p, ...e.fields, hidden: e.hidden } : p]; }).concat(site.list('products').filter((p) => shopById.has(p.shopId)).map((p) => [p.id, { ...p, sub: p.sub || subOf(p), shop: shopById.get(p.shopId) }]))), mine = me && site.read('mine', me.id)?.data;
  return {
    account: me && { ...me, guess: !!site.one('SELECT account FROM unproven WHERE account = ?', me.id) }, data: { addresses: mine?.addresses || [] }, settings, shopById, productById, reviews: site.list('reviews'), test: !settings.open, bills: true, online: !!payMode(site.env, settings.open), checkAddress: cleanAddress, newId: site.newId,
    orders: () => site.ordersOf(me.id), checkout: (id) => site.read('checkouts', id), keep: (c) => { site.sql.exec("DELETE FROM records WHERE store = 'checkouts' AND json_extract(body, '$.at') < ?", Date.now() - 3 * 864e5); site.write('checkouts', c); return c; },
    put: (store, item) => { site.write(store, item); return item; }, notify: (to, text, link) => (to === 'admin' ? site.tellAdmins(text, link) : site.tell(to, text, link)),
    stock(lines, sign) { for (const l of lines) { const p = site.read('products', l.productId); if (p?.stock != null) site.restock(p, { ...p, stock: p.stock + sign * l.qty }); } },
    photo: (id) => !!site.one('SELECT photo FROM order_photos WHERE photo = ? AND account = ?', id || '', me.id), keepPhotos(ids, order) { for (const id of ids) site.sql.exec('UPDATE order_photos SET order_id = ? WHERE photo = ?', order, id); }, once: (work) => site.once(work),
    bought(id, gone) { const m = site.read('mine', id); if (m?.data?.cart) site.write('mine', { ...m, data: { ...m.data, cart: m.data.cart.filter((x) => !gone(x)), at: Math.max(Date.now(), (m.data.at || 0) + 1) } }); },
  };
}
const ORDER = (site, me, id) => { const o = site.read('orders', id); return o && o.accountId === me.id ? o : no('We could not find that order', 404); };

export async function orders(site, me, method, path, body, ip) {
  const [, what, id, step] = path.split('?')[0].split('/').map(decodeURIComponent), here = () => deskFor(site, me);
  if (what === 'checkout') site.parts ||= await catalogue(site.env);
  if (what === 'payment-methods') return { online: here().online ? await payMethods(site.env) : null };
  if (me && what === 'checkout' && step === 'order') {
    if (!site.read('checkouts', id)?.order) { site.limit('order ' + me.id, 20, 60); site.limit('order ip ' + ip, 40, 60); }
    const r = await desk(here(), method, path, body), o = site.read('orders', r.order.id);
    if (o.status !== UNPAID) return r;
    if (!o.payBy) hold(site, o.id);
    return { ...r, pay: await startPay(site, o.id) };
  }
  if (me && what === 'orders' && id) {
    if (step === 'move') return move(site, me, id, body);
    if (step === 'assign') return assign(site, me, id, body);
    if (step === 'return') return backTo(site, me, id, body);
    if (step === 'repaid') return repaid(site, me, id, body);
    const o = ORDER(site, me, id);
    if (step === 'pay') return startPay(site, id);
    if (step === 'paid') {
      if (!o.rzp || body.razorpay_order_id !== o.rzp || !(await signed(site.env.RAZORPAY_KEY_SECRET, `${o.rzp}|${body.razorpay_payment_id}`, body.razorpay_signature))) no('This payment could not be confirmed. If money left your account, it will be matched or returned.', 400, 'bad_signature');
      if ((await look(site, id)) !== 'paid') no('The payment is not finished yet. We update the order when it is.', 409, 'not_captured');
      return orderJson(site.read('orders', id), here());
    }
    if (step === 'payment' && o.payment === 'online') {
      const at = o.status === UNPAID ? await look(site, id).catch(() => 'pending') : '', now = site.read('orders', id);
      return { id, status: isGone(now.status) ? 'cancelled' : now.status !== UNPAID ? 'paid' : at, reason: now.payments?.[0]?.error || '', total: now.total, until: now.payBy };
    }
    if (step === 'cash') { // “Pay in cash instead”
      if (o.status === UNPAID && o.rzp) await look(site, id);
      const now = site.read('orders', id);
      if (isGone(now.status)) no('The time to pay for this order is over. Place it again from your cart.', 409, 'not_pending');
      if (now.status === UNPAID) { const placed = { ...now, payment: 'cod', status: 'Placed', payBy: null, payments: [], log: [...now.log, { status: 'Placed', at: Date.now() }] }; site.write('orders', placed); tellPlaced(here(), placed); }
      return orderJson(site.read('orders', id), here());
    }
    if (step === 'cancel') { const r = await desk(here(), method, path, body); if (r.refunds.length) await payBack(site, id); return orderJson(site.read('orders', id), here()); }
  }
  if (what === 'invoices') return { html: bill(site, me, decodeURIComponent(path.split('/').slice(2).join('/'))) };
  return desk(here(), method, path, body);
}
// A shop moves its own part of an order, the admin any part.
async function move(site, me, id, { status, shop, reason, ...how }) {
  const o = site.read('orders', id) || no('We could not find that order', 404), shops = shop ? [String(shop)] : orderShops(o);
  if (shops.some((x) => !orderShops(o).includes(x)) || (me.role !== 'admin' && shops.some((x) => linesOf(o, x).some((l) => l.sellerId !== me.id)))) no('This order belongs to another shop', 403);
  const s = deskFor(site, me), who = me.role === 'admin' ? 'Sparefixer' : site.read('shops', shops[0])?.name || 'The shop';
  if (isGone(status)) { site.once(() => cancelParts(s, o, shops, String(reason || '').trim().slice(0, 300), me.id, { as: status, who })); await payBack(site, id); } else site.once(() => moveParts(s, o, shops, status, how));
  site.note(me.name, `marked order ${id} ${status.toLowerCase()}`);
  return { order: forShop(site.read('orders', id), me) };
}
// The admin gives a delivery to a delivery boy, or takes it back.
function assign(site, me, id, { shop, rider }) {
  if (me.role !== 'admin') no('Only the admin can do this', 403);
  const o = site.read('orders', id) || no('We could not find that order', 404), shops = shop ? [String(shop)] : orderShops(o), r = rider ? site.read('riders', String(rider)) || no('That delivery boy is no longer on the list', 404) : null;
  if (shops.some((x) => !orderShops(o).includes(x))) no('We could not find that order', 404);
  assignRider(deskFor(site, me), o, shops, r); site.note(me.name, r ? `gave order ${id} to ${r.name}` : `took the delivery boy off order ${id}`);
  return { order: site.read('orders', id) };
}
// The answer to a return, by the shop that sold the part or the admin.
async function backTo(site, me, id, body) {
  const o = site.read('orders', id) || no('We could not find that order', 404), r = o.returns?.find((x) => x.id === body.id) || no('We could not find that return', 404);
  if (me.role !== 'admin' && o.lines[r.line].sellerId !== me.id) no('This order belongs to another shop', 403);
  await moveReturn(deskFor(site, me), o, r.id, body).done; await payBack(site, id);
  site.note(me.name, `marked return ${r.id} ${String(body.status)}`);
  return { order: forShop(site.read('orders', id), me) };
}
// A refund that Razorpay refused, and that the admin paid back in another way.
function repaid(site, me, id, { refund, reference }) {
  const o = site.read('orders', id), how = String(reference || '').trim().slice(0, 120);
  if (me.role !== 'admin') no('Only the admin can do this', 403);
  if (o?.refunds?.find((r) => r.id === refund)?.status !== 'failed') no('This refund has moved on by now. Load the page again.');
  if (!how) no('Write how you paid it back, for example the UPI reference', 422);
  const next = { ...o, refunds: o.refunds.map((r) => (r.id === refund ? { ...r, status: 'processed', reference: how } : r)) };
  site.write('orders', next); site.tell(o.accountId, `₹${o.refunds.find((r) => r.id === refund).amount} for order ${id} was paid back: ${how}`, `/orders/${id}/refund`); site.note(me.name, `paid back refund ${refund} by hand`);
  return { order: next };
}
// What a shop sees of an order: its own parts. The admin sees everything.
export function forShop(o, me) {
  if (me.role === 'admin') return o;
  const { rzp, checkout, refunds, payments, supplier, riders, ...rest } = o, lines = o.lines.filter((l) => l.sellerId === me.id), shops = [...new Set(lines.map((l) => l.shopId))];
  return { ...rest, paid: !!o.paid, returns: (o.returns || []).filter((r) => shops.includes(r.shopId)).map((r) => ({ ...r, status: returnState(o, r) })), refunds: (refunds || []).filter((r) => o.returns?.some((x) => x.refund === r.id && shops.includes(x.shopId))).map(({ id, amount, status, why, at }) => ({ id, amount, status, why, at })), lines, states: Object.fromEntries(shops.map((x) => [x, stateOf(o, x)])), log: o.log.filter((e) => !e.shop || shops.includes(e.shop)) };
}

// The invoice of one shop's part of an order, once the shop has confirmed it. A page of its own, so every phone can save it as a PDF.
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`), rs = (n) => '₹' + Number(n).toLocaleString('en-IN', { minimumFractionDigits: 2 });
export function bill(site, me, ref) {
  const [id, shopId] = ref.split(':'), o = me && site.read('orders', id), own = o ? linesOf(o, shopId) : [], part = own.length && orderJson(o, { ...deskFor(site, me) }).parts.find((p) => p.shop.id === shopId);
  if (!part?.invoice || !(me.role === 'admin' || o.accountId === me.id || own.every((l) => l.sellerId === me.id))) no('We could not find that invoice', 404);
  const shop = site.read('shops', shopId) || site.list('shops').find((x) => x.house) || { name: own[0].shop }, a = o.address, first = orderShops(o)[0] === shopId, fee = first ? o.fee || 0 : 0;
  return `<!doctype html><html lang="en"><meta charset="utf-8"><title>${esc(part.invoice)}</title><style>body{font:15px/1.5 system-ui,sans-serif;max-width:760px;margin:32px auto;padding:0 20px;color:#111}table{width:100%;border-collapse:collapse;margin:20px 0}td,th{padding:8px 6px;border-bottom:1px solid #ccc;text-align:left}td:last-child,th:last-child,.n{text-align:right}header{display:flex;flex-wrap:wrap;justify-content:space-between;gap:24px}small{color:#555}button{font:inherit;padding:10px 18px;border:0;border-radius:8px;background:#111;color:#fff}@media print{button{display:none}}</style><meta name="viewport" content="width=device-width"><button onclick="print()">Save as PDF or print</button>
<header><div><h1>Invoice</h1><b>${esc(shop.name)}</b><br>${esc([shop.address, shop.city, shop.state, shop.pin].filter(Boolean).join(', '))}<br>${esc(shop.phone)}${shop.gst ? `<br>GSTIN ${esc(shop.gst)}` : ''}</div><div><b>${esc(part.invoice)}</b><br>Order ${esc(o.id)}<br>${new Date(o.at).toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'medium' })}<br>${o.payment === 'cod' ? 'Cash on delivery' : 'Paid online'}${part.method === 'pickup' ? ', picked up at the shop' : ''}</div></header>
${o.demo ? '<p><b>Test order. Nothing was sold.</b></p>' : ''}<p>For <b>${esc(a.name)}</b><br>${esc([a.line, a.landmark, a.city, a.state, a.pin].filter(Boolean).join(', '))}<br>${esc(a.phone)}</p>
<table><tr><th>Part</th><th class="n">Qty</th><th class="n">Price</th><th>Amount</th></tr>${own.map((l) => `<tr><td>${esc(l.name)}<br><small>${esc(l.brand)} ${esc(l.partNo)}, for ${esc(l.vehicle)}</small></td><td class="n">${l.qty}</td><td class="n">${rs(l.price)}</td><td>${rs(l.price * l.qty)}</td></tr>`).join('')}${fee ? `<tr><td colspan="3">Delivery</td><td>${rs(fee)}</td></tr>` : ''}<tr><th colspan="3">Total</th><th>${rs(sumOf(own) + fee)}</th></tr></table>
<small>GST is included in the price where it applies. Ask the shop for its own tax invoice if you need one for your business.</small></html>`;
}
