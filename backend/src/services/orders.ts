// The life of an order. Each shop's part moves on its own, and the whole order shows the part that is furthest behind.
import { cancelReason } from '../../../src/data/delivery.js';
import { all, one, pool, tx, type Db, type Row } from '../db.ts';
import { isAdmin, mayAdmin, needShop, shopsOf, type Me } from '../middleware/auth.ts';
import { notFound, Problem } from '../utils/errors.ts';
import { hmac, inr, rupees, same } from '../utils/values.ts';
import { photoUrl } from './files.ts';
import { releaseStock } from './checkout.ts';
import { notify, shopPeople } from './messages.ts';
import { issueInvoice } from './money.ts';
import { refund } from './payments.ts';
import { settings } from './settings.ts';

export const LABELS: Record<string, string> = { payment_pending: 'Payment pending', payment_confirmed: 'Payment confirmed', payment_failed: 'Payment failed', placed: 'Order placed', accepted: 'Accepted by the shop', processing: 'Processing', packed: 'Packed', ready_for_pickup: 'Ready for pickup', shipped: 'Shipped', out_for_delivery: 'Out for delivery', delivered: 'Delivered', cancelled: 'Cancelled', return_requested: 'Return requested', returned: 'Returned', refunded: 'Refunded' };
const RANK = ['payment_pending', 'placed', 'accepted', 'processing', 'packed', 'ready_for_pickup', 'shipped', 'out_for_delivery', 'delivered', 'return_requested', 'returned', 'refunded'];
export const CAN_CANCEL = ['payment_pending', 'placed', 'accepted', 'processing', 'packed'];
// What a shop may do next.
const NEXT: Record<string, (method: string) => string[]> = {
  placed: () => ['accepted'], accepted: () => ['processing', 'packed'], processing: () => ['packed'], packed: (m) => (m === 'pickup' ? ['ready_for_pickup'] : ['shipped']),
  shipped: () => ['out_for_delivery', 'delivered'], out_for_delivery: () => ['delivered'], ready_for_pickup: () => ['delivered'],
};
export const addEvent = (db: Db, orderId: string, sellerOrderId: string | null, status: string, actor: string | null, note = '') => db.query('insert into order_events (order_id, seller_order_id, status, actor_id, note) values ($1, $2, $3, $4, $5)', [orderId, sellerOrderId, status, actor, note]);
export async function recompute(db: Db, orderId: string) {
  const parts = (await all('select status from seller_orders where order_id = $1', [orderId], db)).map((x) => x.status), live = parts.filter((s) => s !== 'cancelled');
  await db.query('update orders set status = $2 where id = $1 and status <> $2', [orderId, live.length ? live.sort((a, b) => RANK.indexOf(a) - RANK.indexOf(b))[0] : 'cancelled']);
}
// The six digits the customer reads out when the parts are handed over. Worked out from a secret, so they are stored nowhere.
export const handoverCode = (sellerOrderId: string) => String(parseInt(hmac('handover:' + sellerOrderId).slice(0, 12), 16) % 1e6).padStart(6, '0');
export async function checkCode(sellerOrderId: string, code: string) {
  // Counted outside the caller's transaction, so a wrong try stays counted when that is undone.
  const r = await one('update seller_orders set otp_attempts = otp_attempts + 1 where id = $1 and otp_attempts < 5 returning otp_attempts', [sellerOrderId]);
  if (!r) throw new Problem('Too many wrong codes. Ask Sparefixer to help.', 429, 'code_locked');
  if (!same(handoverCode(sellerOrderId), code)) throw new Problem(`That code is not right. ${5 - r.otp_attempts} ${r.otp_attempts === 4 ? 'try' : 'tries'} left.`, 400, 'wrong_code');
}

// ---- Reading ----
const ITEMS = `(select json_agg(json_build_object('id', oi.id, 'offerId', oi.inventory_id, 'productId', p.ref, 'name', oi.name, 'brand', oi.maker, 'partNo', oi.part_no, 'qty', oi.qty, 'price', oi.price_paise / 100.0, 'mrp', oi.mrp_paise / 100.0, 'discount', oi.discount_paise / 100.0, 'total', oi.total_paise / 100.0, 'vehicle', oi.vehicle, 'fit', oi.fit, 'returnable', oi.returnable,
    'returned', coalesce((select sum(r.qty)::int from returns r where r.order_item_id = oi.id and r.status in ('requested', 'approved', 'received', 'refunded')), 0), 'reviewed', exists (select 1 from reviews v where v.order_item_id = oi.id)) order by oi.name, oi.id) from order_items oi join products p on p.id = oi.product_id where oi.seller_order_id = so.id)`;
const PART = `select so.*, so.expected_on::text as expected, o.ref as order_ref, o.address, o.phone as customer_phone, o.payment_method, o.placed_at, o.is_test, o.note as order_note, cu.name as customer, s.name as shop_name, s.slug as shop_slug, s.phone as shop_phone, l.address as shop_address, l.city as shop_city, l.pin as shop_pin, st_y(l.location::geometry) as shop_lat, st_x(l.location::geometry) as shop_lng, ${ITEMS} as items,
    sh.id as shipment_id, sh.status as shipment_status, sh.partner_id, dp.name as partner_name, dp.phone as partner_phone, sh.tracking_url, (select number from invoices i where i.seller_order_id = so.id) as invoice, (select status from payments where seller_order_id = so.id) as cash_status
  from seller_orders so join orders o on o.id = so.order_id join profiles cu on cu.id = o.user_id join shops s on s.id = so.shop_id join shop_locations l on l.shop_id = s.id left join shipments sh on sh.seller_order_id = so.id left join delivery_partners dp on dp.user_id = sh.partner_id`;
const iso = (d: Date | null) => (d ? d.toISOString() : null);
function partJson(r: Row, side: 'customer' | 'shop', returnDays = 0) {
  const moving = ['picked_up', 'out_for_delivery'].includes(r.shipment_status);
  const out: Row = {
    id: r.id, ref: r.ref, orderRef: r.order_ref, status: r.status, label: LABELS[r.status], method: r.method, subtotal: rupees(r.subtotal_paise), discount: rupees(r.discount_paise), shipping: rupees(r.shipping_paise), total: rupees(r.total_paise), items: r.items, cancelReason: r.cancel_reason, courier: r.courier, trackingNo: r.tracking_no, trackingUrl: r.tracking_url,
    shop: { id: r.shop_id, name: r.shop_name, slug: r.shop_slug, phone: r.shop_phone, address: r.shop_address, city: r.shop_city, pin: r.shop_pin, point: { lat: r.shop_lat, lng: r.shop_lng } },
    delivery: r.shipment_id ? { id: r.shipment_id, status: r.shipment_status, partner: r.partner_name ? { name: r.partner_name, phone: moving || side === 'shop' ? r.partner_phone : null } : null, live: moving } : null, invoice: r.invoice || null, at: iso(r.created_at), deliveredAt: iso(r.delivered_at), expected: r.expected, test: r.is_test,
  };
  // The customer reads this code out at the door. The shop and the partner never see it.
  if (side === 'customer') return { ...out, code: ['shipped', 'out_for_delivery', 'ready_for_pickup'].includes(r.status) && !r.courier ? handoverCode(r.id) : null, canCancel: CAN_CANCEL.includes(r.status), returnUntil: ['delivered', 'return_requested'].includes(r.status) && +r.delivered_at + returnDays * 86400000 > Date.now() ? iso(new Date(+r.delivered_at + returnDays * 86400000)) : null };
  return { ...out, customer: { name: r.address.name, account: r.customer, phone: r.customer_phone }, address: r.method === 'delivery' ? r.address : null, note: r.order_note, payment: r.payment_method, cash: r.cash_status, commission: r.commission_bps / 100, canInvoice: !r.invoice && ['packed', 'ready_for_pickup'].includes(r.status), next: (NEXT[r.status]?.(r.method) || []).filter((n) => !(r.partner_id && ['out_for_delivery', 'delivered', 'shipped'].includes(n))), canCancel: CAN_CANCEL.includes(r.status) };
}
export async function orderView(me: Me, ref: string) {
  const o = await one('select o.*, p.name as customer from orders o join profiles p on p.id = o.user_id where o.ref = $1', [ref]);
  if (!o || (o.user_id !== me.id && !mayAdmin(me, 'orders'))) throw notFound('That order');
  const [set, parts, events, pay, refunds, returns] = await Promise.all([settings(),
    all(PART + ' where so.order_id = $1 order by so.ref', [o.id]), all('select e.status, e.note, e.created_at, s.name as shop from order_events e left join seller_orders so on so.id = e.seller_order_id left join shops s on s.id = so.shop_id where e.order_id = $1 order by e.id', [o.id]),
    all('select provider, status, method, amount_paise, refunded_paise, test_mode, error, created_at from payments where order_id = $1 order by created_at', [o.id]), all('select f.id, f.amount_paise, f.status, f.reason, f.reference, f.created_at, f.updated_at, p.provider, p.method, r.ref as return_ref from refunds f join payments p on p.id = f.payment_id left join returns r on r.id = f.return_id where f.order_id = $1 order by f.created_at', [o.id]),
    all('select r.id, r.ref, r.order_item_id as "itemId", r.qty, r.reason, r.details, r.status, r.note, r.want, r.collect, r.collect_on::text as "collectOn", r.sent_with as "sentWith", r.created_at as at from returns r join seller_orders so on so.id = r.seller_order_id where so.order_id = $1 order by r.created_at', [o.id]),
  ]);
  return {
    id: o.ref, status: o.status, label: LABELS[o.status], customer: o.customer, address: o.address, payment: o.payment_method, subtotal: rupees(o.subtotal_paise), discount: rupees(o.discount_paise), shipping: rupees(o.shipping_paise), total: rupees(o.total_paise), note: o.note, test: o.is_test, at: iso(o.created_at), payBy: iso(o.expires_at),
    returnDays: set.return_days, parts: parts.map((p) => partJson(p, 'customer', set.return_days)), log: events.map((e) => ({ status: e.status, label: LABELS[e.status], note: e.note, shop: e.shop, at: iso(e.created_at) })), returns,
    payments: pay.map((p) => ({ provider: p.provider, status: p.status, method: p.method, amount: rupees(p.amount_paise), refunded: rupees(p.refunded_paise), test: p.test_mode, error: p.error, at: iso(p.created_at) })), refunds: refunds.map((r) => ({ id: r.id, amount: rupees(r.amount_paise), status: r.status, reason: r.reason, reference: r.reference, how: r.provider === 'cod' ? 'cash' : r.method || 'online', returnRef: r.return_ref, asked: iso(r.created_at), at: iso(r.updated_at) })),
  };
}
const SHORT = `select o.ref as id, o.status, o.total_paise, o.payment_method as payment, o.is_test as test, o.created_at, p.name as customer, o.phone, (select string_agg(oi.name || case when oi.qty > 1 then ' × ' || oi.qty else '' end, ', ' order by oi.name) from order_items oi where oi.order_id = o.id) as items, (select string_agg(distinct s.name, ', ') from seller_orders so join shops s on s.id = so.shop_id where so.order_id = o.id) as shops, count(*) over ()::int as count from orders o join profiles p on p.id = o.user_id`;
const shortJson = (rows: Row[]) => ({ total: rows[0]?.count || 0, items: rows.map(({ total_paise, created_at, count, ...r }) => ({ ...r, label: LABELS[r.status], total: rupees(total_paise), at: iso(created_at) })) });
// The filters on “My orders”.
export const GROUPS: Record<string, string[]> = { pending: ['payment_pending', 'placed'], confirmed: ['accepted'], processing: ['processing', 'packed', 'ready_for_pickup'], shipped: ['shipped'], out_for_delivery: ['out_for_delivery'], delivered: ['delivered'], cancelled: ['cancelled'], returned: ['return_requested', 'returned'], refunded: ['refunded'] };
export async function myOrders(me: Me, p: { page: number; size: number; show?: string }) {
  const rows = await all(`${SHORT} where o.user_id = $1 and ($4::text[] is null or o.status = any($4)) order by o.created_at desc limit $2 offset $3`, [me.id, p.size, (p.page - 1) * p.size, p.show ? GROUPS[p.show] || [] : null]), list = shortJson(rows), days = (await settings()).return_days;
  const parts = rows.length ? await all(PART + ' where o.ref = any($1) order by so.ref', [rows.map((r) => r.id)]) : [], paid = new Map((await all(`select o.ref, bool_or(p.status in ('captured', 'collected')) as yes from orders o join payments p on p.order_id = o.id where o.ref = any($1) group by 1`, [rows.map((r) => r.id)])).map((x) => [x.ref, x.yes]));
  return { ...list, items: list.items.map((o) => ({ ...o, paid: !!paid.get((o as Row).id), parts: parts.filter((x) => x.order_ref === (o as Row).id).map((x) => partJson(x, 'customer', days)) })) };
}
export const allOrders = async (f: { status?: string; q?: string; page: number; size: number }) => shortJson(await all(`${SHORT} where ($1::text is null or o.status = $1) and ($2 = '' or o.ref ilike $2 || '%' or o.phone like $2 || '%' or p.name ilike '%' || $2 || '%') order by o.created_at desc limit $3 offset $4`, [f.status || null, (f.q || '').trim(), f.size, (f.page - 1) * f.size]));
export async function shopOrders(me: Me, shopId: string, f: { status?: string; page: number; size: number }) {
  await needShop(me, shopId, 'orders', 'orders');
  return (await all(`${PART} where so.shop_id = $1 and so.status <> 'payment_pending' and not (so.status = 'cancelled' and so.cancelled_by = 'system') and ($2::text is null or so.status = $2) order by so.created_at desc limit $3 offset $4`, [shopId, f.status || null, f.size, (f.page - 1) * f.size])).map((r) => partJson(r, 'shop'));
}
export async function shopOrder(me: Me, ref: string) {
  const r = await one(PART + ' where so.ref = $1', [ref]);
  if (!r) throw notFound('That order');
  await needShop(me, r.shop_id, 'orders', 'orders');
  return partJson(r, 'shop');
}

// ---- Moving along ----
export async function moveOrder(me: Me, ref: string, to: string, d: { courier?: string; trackingNo?: string; code?: string }) {
  const r = await one(PART + ' where so.ref = $1', [ref]);
  if (!r) throw notFound('That order');
  await needShop(me, r.shop_id, 'orders', 'orders');
  const allowed = partJson(r, 'shop') as Row;
  if (!allowed.next.includes(to)) throw new Problem(r.partner_id && ['shipped', 'out_for_delivery', 'delivered'].includes(to) ? 'The delivery partner updates this order from here' : `An order that is ${LABELS[r.status].toLowerCase()} cannot be marked ${LABELS[to]?.toLowerCase() || to}`, 409, 'wrong_step');
  if (to === 'shipped' && !d.courier) throw new Problem('Enter the courier, or wait for a delivery partner', 422);
  // Handing over at the counter needs the customer's code. A courier has its own proof.
  if (to === 'delivered' && r.method === 'pickup') { if (!d.code) throw new Problem('Ask the customer for the 6-digit code', 422, 'code'); await checkCode(r.id, d.code); }
  await tx(async (db) => {
    if (to === 'shipped') await db.query(`update seller_orders set courier = $2, tracking_no = $3 where id = $1`, [r.id, d.courier, d.trackingNo || '']);
    await step(db, r.id, r.status, to, me.id, to === 'shipped' ? [d.courier, d.trackingNo].filter(Boolean).join(' ') : '', 'shop');
  });
  return shopOrder(me, ref);
}
// One change of status with everything that belongs to it. `from` makes sure nobody else moved it meanwhile.
export async function step(db: Db, id: string, from: string, to: string, actor: string | null, note = '', collectedBy: 'shop' | 'partner' = 'shop') {
  const so = await one(`update seller_orders set status = $3, delivered_at = case when $3 = 'delivered' then now() else delivered_at end where id = $1 and status = $2 returning *`, [id, from, to], db);
  if (!so) throw new Problem('This order was just changed by someone else. Load it again.', 409, 'changed');
  const o = (await one('select ref, user_id from orders where id = $1', [so.order_id], db))!;
  await addEvent(db, so.order_id, id, to, actor, note);
  if (to === 'packed' && so.method === 'delivery') await db.query(`insert into shipments (seller_order_id, fee_paise) select $1, (value)::text::bigint from system_settings where key = 'delivery_partner_fee_paise' on conflict do nothing`, [id]);
  if (['shipped', 'ready_for_pickup', 'delivered'].includes(to)) await issueInvoice(db, id);
  if (to === 'delivered') {
    const cash = await one(`update payments set status = 'collected', collected_by = $2 where seller_order_id = $1 and status = 'due' returning *`, [id, collectedBy], db);
    if (cash) await db.query(`insert into transactions (kind, amount_paise, order_id, shop_id, payment_id) values ('cash_collected', $1, $2, $3, $4)`, [cash.amount_paise, so.order_id, so.shop_id, cash.id]);
    const base = so.subtotal_paise - so.discount_paise;
    await db.query('insert into commissions (seller_order_id, shop_id, bps, base_paise, amount_paise) values ($1, $2, $3, $4, $5) on conflict do nothing', [id, so.shop_id, so.commission_bps, base, Math.round((base * so.commission_bps) / 10000)]);
  }
  await recompute(db, so.order_id);
  const says: Record<string, string> = { accepted: 'The shop accepted your order.', packed: 'Your parts are packed.', ready_for_pickup: 'Your parts are ready. Show the code on your order page at the counter.', shipped: 'Your parts are on the way.', out_for_delivery: 'Your parts arrive today. Give the code on your order page to the person who brings them.', delivered: 'Your parts were delivered. Check them before fitting.' };
  if (says[to]) await notify(db, [o.user_id], 'order', `Order ${so.ref}: ${LABELS[to].toLowerCase()}`, `/account/orders/${o.ref}`, ['ready_for_pickup', 'shipped', 'delivered'].includes(to) ? { template: 'order_update', data: { ref: so.ref, status: LABELS[to].toLowerCase(), text: says[to] } } : undefined);
  return so;
}

// ---- Cancelling ----
export async function cancelPart(db: Db, so: Row, by: 'customer' | 'shop' | 'admin', actor: string, reason: string) {
  const now = await one(`update seller_orders set status = 'cancelled', cancelled_by = $2, cancel_reason = $3 where id = $1 and status = any($4) returning *`, [so.id, by, reason, by === 'admin' ? [...CAN_CANCEL, 'ready_for_pickup', 'shipped', 'out_for_delivery'] : CAN_CANCEL], db);
  if (!now) throw new Problem(so.status === 'cancelled' ? 'This order is already cancelled' : 'It is too late to cancel this order. You can return it after delivery.', 409, 'too_late');
  await releaseStock(db, so.order_id, so.id);
  await db.query(`update shipments set status = 'cancelled' where seller_order_id = $1 and status <> 'delivered'`, [so.id]);
  await db.query(`update payments set status = 'cancelled' where seller_order_id = $1 and status = 'due'`, [so.id]);
  const paid = await one(`select * from payments where order_id = $1 and provider = 'razorpay' and status = 'captured' order by created_at limit 1`, [so.order_id], db);
  if (paid) await refund(db, paid, so.id, so.total_paise, by === 'customer' ? 'Cancelled by the customer' : 'Cancelled by the shop');
  await addEvent(db, so.order_id, so.id, 'cancelled', actor, reason);
  await recompute(db, so.order_id);
  const o = (await one('select ref, user_id from orders where id = $1', [so.order_id], db))!;
  if (by === 'customer') { if (so.status !== 'payment_pending') await notify(db, await shopPeople(db, so.shop_id, 'orders'), 'order', `Order ${so.ref} was cancelled by the customer: ${reason}`, '/seller/orders'); await notify(db, [o.user_id], 'order', `Order ${so.ref} is cancelled${paid ? `. We asked for ${inr(so.total_paise)} to be paid back to you` : ''}`, `/account/orders/${o.ref}`); }
  else await notify(db, [o.user_id], 'order', `Order ${so.ref} was cancelled${reason ? `: ${reason}` : ''}`, `/account/orders/${o.ref}`, { template: 'order_update', data: { ref: so.ref, status: 'cancelled', text: `${reason || 'The shop could not supply it.'}${paid ? ` ${inr(so.total_paise)} is being returned to you.` : ''}` } });
}
// All of it, or only what comes from some of the shops.
export async function cancelMine(me: Me, ref: string, said: { reason: string; text: string }, only?: string[]) {
  const { reason = '', error } = cancelReason(said.reason, said.text) as { reason?: string; error?: string };
  if (error) throw new Problem(error, 422, 'reason');
  await tx(async (db) => {
    const o = await one('select id, status from orders where ref = $1 and user_id = $2 for update', [ref, me.id], db);
    if (!o) throw notFound('That order');
    const parts = (await all('select * from seller_orders where order_id = $1 order by id', [o.id], db)).filter((p) => CAN_CANCEL.includes(p.status) && (!only || o.status === 'payment_pending' || only.includes(p.ref)));
    if (!parts.length) throw new Problem(o.status === 'cancelled' ? 'This order is already cancelled' : 'It is too late to cancel this order. You can return it after delivery.', 409, 'too_late');
    for (const p of parts) await cancelPart(db, p, 'customer', me.id, reason);
    if (o.status === 'payment_pending') await db.query(`update payments set status = 'cancelled' where order_id = $1 and status in ('created', 'failed')`, [o.id]);
  });
  return orderView(me, ref);
}
// The day the shop expects to deliver. The customer is told when it changes.
export async function setExpected(me: Me, ref: string, on: string) {
  const so = await one('select so.*, so.expected_on::text as expected, o.ref as order_ref, o.user_id from seller_orders so join orders o on o.id = so.order_id where so.ref = $1', [ref]);
  if (!so) throw notFound('That order');
  await needShop(me, so.shop_id, 'orders', 'orders');
  if (so.method !== 'delivery' || !['placed', 'accepted', 'processing', 'packed', 'shipped', 'out_for_delivery'].includes(so.status)) throw new Problem('This order has no delivery date any more', 409);
  if (on < new Date(Date.now() + 330 * 60000).toISOString().slice(0, 10)) throw new Problem('Choose today or a later day', 422);
  if (so.expected !== on) await tx(async (db) => {
    await db.query('update seller_orders set expected_on = $2 where id = $1', [so.id, on]);
    await notify(db, [so.user_id], 'order', `Order ${so.ref} should arrive on ${new Date(on).toLocaleDateString('en-IN', { day: 'numeric', month: 'long', timeZone: 'UTC' })}`, `/account/orders/${so.order_ref}`);
  });
  return shopOrder(me, ref);
}
// The invoice is made by itself when the parts leave. A shop that puts it in the box makes it once they are packed.
export async function makeInvoice(me: Me, ref: string) {
  const so = await one('select * from seller_orders where ref = $1', [ref]);
  if (!so) throw notFound('That order');
  await needShop(me, so.shop_id, 'orders', 'orders');
  if (!['packed', 'ready_for_pickup', 'shipped', 'out_for_delivery', 'delivered'].includes(so.status)) throw new Problem('The invoice can be made once the parts are packed', 409);
  await tx(async (db) => { await db.query('select 1 from seller_orders where id = $1 for update', [so.id]); await issueInvoice(db, so.id); }); // pressed twice still makes one
  return shopOrder(me, ref);
}
export async function cancelForShop(me: Me, ref: string, reason: string) {
  const so = await one('select * from seller_orders where ref = $1', [ref]);
  if (!so) throw notFound('That order');
  await needShop(me, so.shop_id, 'orders', 'orders');
  const mine = (await shopsOf(me)).some((s) => s.id === so.shop_id);
  await tx((db) => cancelPart(db, so, !mine && isAdmin(me) ? 'admin' : 'shop', me.id, reason));
  return shopOrder(me, ref);
}
export { photoUrl, pool };
