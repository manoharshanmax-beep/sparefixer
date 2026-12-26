// Prices, stock and fit are read from the database here. Nothing the browser says about money is used.
import { all, one, pool, tx, type Db, type Row } from '../db.ts';
import type { Me } from '../middleware/auth.ts';
import { notFound, Problem } from '../utils/errors.ts';
import { inr, newRef, rupees, vehicleKeyOf, type Vehicle } from '../utils/values.ts';
import { notify, shopPeople } from './messages.ts';
import { orderView } from './orders.ts';
import { startPayment } from './payments.ts';
import { cannotReach, reaches } from '../../../src/data/delivery.js';
import { settings } from './settings.ts';
import { checkVehicle, fitOf, RULES, SUB } from './vehicles.ts';

export interface Wanted { offerId: string; qty: number; vehicle: Vehicle | null }
interface Ask { items: Wanted[] | null; addressId: string | null; methods: Record<string, 'delivery' | 'pickup'>; coupon: string; payment: 'cod' | 'online'; clearCart?: boolean }
interface Line extends Row { offerId: string; key: string; qty: number; problem: string; price: number; total: number; discount: number; shopId: string }
export const HOLD_MINUTES = 15;
// A day in India, counted from today. Null when the shop has not said how long it needs.
const inDays = (days: number | null) => (days == null ? null : new Date(Date.now() + 330 * 60000 + days * 86400000).toISOString().slice(0, 10));

async function quote(db: Db, me: Me, ask: Ask, lock: boolean) {
  const set = await settings();
  const wanted = ask.items ?? (await all<Wanted>('select inventory_id as "offerId", qty, vehicle from cart_items where user_id = $1 and not saved order by created_at', [me.id], db));
  if (!wanted.length) throw new Problem('There is nothing to check out', 400, 'empty');
  if (wanted.length > 50) throw new Problem('Order up to 50 different parts at a time');
  // Always locked in the same order, so two orders can never wait for each other.
  const offers = new Map((await all(`select i.*, p.ref, p.id as pid, p.name, mk.name as maker, p.part_no, p.hsn, p.gst_bps, p.is_universal, p.hidden as part_hidden, p.verification, p.deleted_at as part_gone, p.mrp_paise as part_mrp, p.returnable, ${SUB}, ${RULES} as rules, s.name as shop_name, s.slug as shop_slug, s.status as shop_status, s.closed, s.deleted_at as shop_gone, s.delivers, s.pickup, s.delivery_days, l.city as shop_city, l.address as shop_address, l.pin as shop_pin
    from shop_inventory i join products p on p.id = i.product_id join manufacturers mk on mk.id = p.manufacturer_id join shops s on s.id = i.shop_id join shop_locations l on l.shop_id = s.id where i.id = any($1) order by i.id ${lock ? 'for update of i' : ''}`, [wanted.map((w) => w.offerId)], db)).map((o) => [o.id, o]));
  const left = new Map<string, number>();
  const lines: Line[] = [];
  for (const w of wanted) {
    const o = offers.get(w.offerId), out = { offerId: w.offerId, qty: w.qty, vehicle: w.vehicle, key: `${w.offerId}@${o?.is_universal ? '' : vehicleKeyOf(w.vehicle)}`, problem: '', price: 0, total: 0, discount: 0, shopId: o?.shop_id || '' } as Line;
    lines.push(out);
    if (!o || o.deleted_at || o.hidden || o.part_hidden || o.part_gone || o.verification === 'rejected' || o.shop_gone || o.shop_status !== 'approved') { out.problem = 'This part is no longer sold'; continue; }
    Object.assign(out, { ref: o.ref, productId: o.pid, name: o.name, maker: o.maker, partNo: o.part_no, hsn: o.hsn, gst: o.gst_bps, mrp: o.mrp_paise ?? o.part_mrp, returnable: o.returnable, shop: o.shop_name, shopSlug: o.shop_slug, shopCity: o.shop_city, shopDelivers: o.delivers, shopPickup: o.pickup, shopDays: o.delivery_days });
    if (o.closed) { out.problem = `${o.shop_name} is closed for now`; continue; }
    // Checked again here, however the part got into the cart.
    if (!o.is_universal) {
      if (!w.vehicle) { out.problem = 'Choose the vehicle this part is for'; continue; }
      try { out.vehicle = (await checkVehicle(w.vehicle, db)).vehicle; } catch (e: any) { if (!(e instanceof Problem)) throw e; out.problem = e.message; continue; }
    } else out.vehicle = null;
    out.fit = fitOf({ universal: o.is_universal, rules: o.rules, sub: o.sub }, out.vehicle);
    if (out.fit === 'no') { out.problem = `This part is not compatible with the ${out.vehicle.model} ${out.vehicle.year}`; continue; }
    if (!o.price_paise) { out.problem = 'Ask the shop for the price first'; continue; }
    if (o.stock == null) { out.problem = 'Ask the shop if it is in stock first'; continue; }
    const free = left.get(o.id) ?? (o.paused ? 0 : o.stock - o.reserved);
    left.set(o.id, free - w.qty);
    out.available = Math.max(0, free);
    if (free < w.qty) { out.problem = free <= 0 ? 'Out of stock' : `Only ${free} left`; continue; }
    out.price = o.price_paise; out.total = o.price_paise * w.qty;
  }
  const good = lines.filter((l) => !l.problem), subtotal = good.reduce((n, l) => n + l.total, 0);

  // ---- Coupon ----
  let coupon: Row | null = null, couponProblem = '';
  if (ask.coupon) {
    const c = await one(`select c.*, (select count(*)::int from coupon_uses u join orders o on o.id = u.order_id where u.coupon_id = c.id and o.status <> 'cancelled') as used, (select count(*)::int from coupon_uses u join orders o on o.id = u.order_id where u.coupon_id = c.id and u.user_id = $2 and o.status <> 'cancelled') as mine from coupons c where c.code = upper($1) ${lock ? 'for update of c' : ''}`, [ask.coupon.trim(), me.id], db);
    const on = c && good.filter((l) => !c.shop_id || l.shopId === c.shop_id), base = on ? on.reduce((n, l) => n + l.total, 0) : 0;
    if (!c || !c.active || c.starts_at > new Date()) couponProblem = 'That code is not valid';
    else if (c.ends_at && c.ends_at < new Date()) couponProblem = 'That code has ended';
    else if (!base) couponProblem = 'That code is for parts from another shop';
    else if (base < c.min_order_paise) couponProblem = `That code needs an order of ${inr(c.min_order_paise)} or more`;
    else if (c.usage_limit && c.used >= c.usage_limit) couponProblem = 'That code has been used up';
    else if (c.mine >= c.per_user_limit) couponProblem = 'You have already used that code';
    else {
      coupon = c;
      let off = c.kind === 'flat' ? Math.min(c.value, base) : Math.floor((base * c.value) / 10000);
      if (c.max_discount_paise) off = Math.min(off, c.max_discount_paise);
      // Shared over the lines by value. The last line takes what rounding left over.
      let rest = off;
      on!.forEach((l, i) => { l.discount = i === on!.length - 1 ? rest : Math.floor((off * l.total) / base); rest -= l.discount; l.total -= l.discount; });
    }
  }

  // ---- Delivery ----
  const address = ask.addressId ? await one(`select a.*, case when location is not null then json_build_object('lat', st_y(location::geometry), 'lng', st_x(location::geometry)) end as point from addresses a where id = $1 and user_id = $2 and deleted_at is null`, [ask.addressId, me.id], db) : null;
  if (ask.addressId && !address) throw notFound('That address');
  const inArea = !!address && reaches(address as any, set.delivery_pins), discount = good.reduce((n, l) => n + l.discount, 0);
  const free = set.free_delivery_over_paise != null && subtotal - discount >= set.free_delivery_over_paise;
  const shops = [...new Set(good.map((l) => l.shopId))].map((id) => {
    const mine = good.filter((l) => l.shopId === id), f = mine[0], method = ask.methods[id] || (f.shopDelivers ? 'delivery' : 'pickup');
    const problem = method === 'pickup' ? (f.shopPickup ? '' : `${f.shop} does not offer pickup`) : !f.shopDelivers ? `${f.shop} offers pickup only` : address && !inArea ? `${cannotReach(address as any, set.delivery_area)}${f.shopPickup ? ' You can pick it up from the shop.' : ''}` : '';
    const sub = mine.reduce((n, l) => n + l.price * l.qty, 0), off = mine.reduce((n, l) => n + l.discount, 0);
    return { id, name: f.shop as string, slug: f.shopSlug as string, city: f.shopCity as string, canDeliver: f.shopDelivers as boolean, canPickup: f.shopPickup as boolean, method, problem, expected: method === 'delivery' ? inDays(f.shopDays) : null, subtotal: sub, discount: off, shipping: method === 'delivery' && !free ? set.delivery_fee_paise ?? 0 : 0, lines: mine };
  });
  const shipping = shops.reduce((n, s) => n + s.shipping, 0), taxed = good.filter((l) => l.gst != null);
  // GST is inside Indian shop prices, so it is worked out of the price and never added to it.
  const taxes = [...new Set(taxed.map((l) => l.gst as number))].sort((a, b) => a - b).map((rate) => ({ rate: rate / 100, amount: taxed.filter((l) => l.gst === rate).reduce((n, l) => n + Math.round((l.total * rate) / (10000 + rate)), 0) })).filter((t) => t.amount);
  return { set, address, inArea, lines, good, shops, coupon, couponProblem, subtotal, discount, shipping, total: subtotal - discount + shipping, taxes, tax: taxes.reduce((n, t) => n + t.amount, 0), taxKnown: taxed.length === good.length && good.length > 0 };
}
type Quote = Awaited<ReturnType<typeof quote>>;
const show = (q: Quote) => ({
  lines: q.lines.map((l) => ({ offerId: l.offerId, productId: l.ref, key: l.key, qty: l.qty, vehicle: l.vehicle, name: l.name, brand: l.maker, partNo: l.partNo, shopId: l.shopId, shop: l.shop, fit: l.fit, price: rupees(l.price || null), mrp: rupees(l.mrp), discount: rupees(l.discount), total: l.problem ? null : rupees(l.total), available: l.available, problem: l.problem })),
  shops: q.shops.map(({ lines, ...s }) => ({ ...s, subtotal: rupees(s.subtotal), discount: rupees(s.discount), shipping: rupees(s.shipping) })),
  coupon: q.coupon ? { code: q.coupon.code, about: q.coupon.about } : null, couponProblem: q.couponProblem, subtotal: rupees(q.subtotal), discount: rupees(q.discount), shipping: rupees(q.shipping), total: rupees(q.total), tax: q.taxKnown ? rupees(q.tax) : null, taxes: q.taxes.map((t) => ({ rate: t.rate, amount: rupees(t.amount) })),
});
export const getQuote = async (me: Me, ask: Ask) => show(await quote(pool, me, ask, false));

// `checked` says that the customer matched the number of every part the maker lists for the model but not for this exact version.
export async function placeOrder(me: Me, ask: Ask & { key: string; note: string; checked: boolean }) {
  const known = () => one<{ ref: string }>('select ref from orders where user_id = $1 and idempotency_key = $2', [me.id, ask.key]);
  const before = await known();
  if (before) return finish(me, before.ref); // the same press of the button, sent twice
  let ref: string;
  try {
    ref = await tx(async (db) => {
      const q = await quote(db, me, ask, true), online = ask.payment === 'online', bad = q.lines.filter((l) => l.problem), stuck = q.shops.find((s) => s.problem);
      if (bad.length) throw new Problem(bad.length === 1 && bad[0].name ? `${bad[0].name}: ${bad[0].problem}` : 'Some parts cannot be ordered. Check your cart.', 409, 'cart_changed', show(q));
      if (q.couponProblem) throw new Problem(q.couponProblem, 409, 'coupon');
      if (stuck) throw new Problem(stuck.problem, 409, 'delivery');
      if (!q.address) throw new Problem('Choose an address first', 422, 'address');
      if (!ask.checked && q.lines.some((l) => l.fit === 'check')) throw new Problem('Match the part number with your old part first, then tick the box', 409, 'unchecked');
      if (!(online ? q.set.online_payment_enabled : q.set.cod_enabled)) throw new Problem(online ? 'Online payment is not switched on yet' : 'Cash on delivery is not offered right now', 409, 'payment');
      const status = online ? 'payment_pending' : 'placed', { name, phone, alt_phone: altPhone, line, landmark, city, district, state, country, pin, kind, instructions, details, point } = q.address;
      const order = (await one(`insert into orders (ref, user_id, idempotency_key, status, payment_method, address, phone, subtotal_paise, discount_paise, shipping_paise, total_paise, coupon_id, note, is_test, expires_at, placed_at, from_cart)
        values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17) returning id, ref, expires_at`, [newRef('SF'), me.id, ask.key, status, ask.payment, JSON.stringify({ name, phone, altPhone, line, landmark, city, district, state, country, pin, kind, instructions, details, point }), phone, q.subtotal, q.discount, q.shipping, q.total, q.coupon?.id ?? null, ask.note, !q.set.orders_open, online ? new Date(Date.now() + HOLD_MINUTES * 60000) : null, online ? null : new Date(), !ask.items || !!ask.clearCart], db))!;
      if (q.coupon) await db.query('insert into coupon_uses (coupon_id, user_id, order_id) values ($1, $2, $3)', [q.coupon.id, me.id, order.id]);
      for (const [i, s] of q.shops.entries()) {
        const total = s.subtotal - s.discount + s.shipping;
        const so = (await one(`insert into seller_orders (ref, order_id, shop_id, status, method, subtotal_paise, discount_paise, shipping_paise, total_paise, expected_on, commission_bps) select $1, $2, s.id, $4, $5, $6, $7, $8, $9, $11, coalesce(s.commission_bps, $10) from shops s where s.id = $3 returning id`, [`${order.ref}-${i + 1}`, order.id, s.id, status, s.method, s.subtotal, s.discount, s.shipping, total, q.set.commission_bps, s.expected], db))!;
        for (const l of s.lines) {
          const item = (await one(`insert into order_items (order_id, seller_order_id, inventory_id, product_id, name, maker, part_no, hsn, gst_bps, vehicle, fit, qty, price_paise, mrp_paise, discount_paise, total_paise, returnable) values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17) returning id`, [order.id, so.id, l.offerId, l.productId, l.name, l.maker, l.partNo, l.hsn, l.gst, l.vehicle ? JSON.stringify(l.vehicle) : null, l.fit, l.qty, l.price, l.mrp, l.discount, l.total, l.returnable], db))!;
          await db.query('insert into stock_reservations (order_id, order_item_id, inventory_id, qty, expires_at) values ($1, $2, $3, $4, $5)', [order.id, item.id, l.offerId, l.qty, order.expires_at]);
          await db.query('update shop_inventory set reserved = reserved + $2 where id = $1', [l.offerId, l.qty]);
        }
        if (!online) await db.query(`insert into payments (order_id, seller_order_id, provider, amount_paise, status, test_mode) values ($1, $2, 'cod', $3, 'due', $4)`, [order.id, so.id, total, !q.set.orders_open]);
      }
      await db.query('insert into order_events (order_id, status, actor_id) values ($1, $2, $3)', [order.id, status, me.id]);
      if (!online) { await commitStock(db, order.id); await tellPlaced(db, order.id); }
      return order.ref as string;
    });
  } catch (e: any) {
    if (e.code === '23505' && /idempotency/.test(e.constraint || '')) return finish(me, (await known())!.ref);
    if (e.code === '23514' && e.constraint === 'stock_covers_reserved') throw new Problem('Someone just bought the last one. Check your cart.', 409, 'cart_changed');
    throw e;
  }
  return finish(me, ref);
}
// ---- The checkout, kept on the server from the first press of a button to the order ----
export async function startCheckout(me: Me, d: { source: 'cart' | 'now'; items: Wanted[]; methods: Ask['methods']; coupon: string }) {
  await pool.query(`delete from checkout_sessions where user_id = $1 and order_id is null and updated_at < now() - interval '7 days'`, [me.id]);
  const s = (await one(`insert into checkout_sessions (user_id, source, items, methods, coupon, address_id) values ($1, $2, $3, $4, $5, (select id from addresses where user_id = $1 and deleted_at is null and not one_time order by is_default desc, updated_at desc limit 1)) returning id`, [me.id, d.source, JSON.stringify(d.items), JSON.stringify(d.methods), d.coupon]))!;
  return checkoutView(me, s.id);
}
async function sessionOf(me: Me, id: string) {
  const s = await one(`select c.*, a.id as address, o.ref, o.status as order_status from checkout_sessions c left join addresses a on a.id = c.address_id and a.deleted_at is null left join orders o on o.id = c.order_id where c.id = $1 and c.user_id = $2`, [id, me.id]);
  if (!s) throw notFound('That checkout');
  return s;
}
const askOf = (s: Row, more: Partial<Ask> = {}): Ask => ({ items: s.items, addressId: s.address, methods: s.methods, coupon: s.coupon, payment: s.payment || 'cod', ...more });
export async function checkoutView(me: Me, id: string) {
  const s = await sessionOf(me, id);
  return { id: s.id, source: s.source, addressId: s.address, methods: s.methods, coupon: s.coupon, payment: s.payment, note: s.note, order: s.ref ? { id: s.ref, status: s.order_status } : null, quote: s.ref || !s.items.length ? null : await getQuote(me, askOf(s)) };
}
export async function changeCheckout(me: Me, id: string, d: { items?: Wanted[]; addressId?: string | null; methods?: Ask['methods']; coupon?: string; payment?: string; note?: string }) {
  if (d.addressId && !(await one('select 1 from addresses where id = $1 and user_id = $2 and deleted_at is null', [d.addressId, me.id]))) throw notFound('That address');
  const s = await one(`update checkout_sessions set items = coalesce($3, items), address_id = case when $4::boolean then $5::uuid else address_id end, methods = coalesce($6, methods), coupon = coalesce($7, coupon), payment = coalesce($8, payment), note = coalesce($9, note) where id = $1 and user_id = $2 and order_id is null returning id`,
    [id, me.id, d.items ? JSON.stringify(d.items) : null, d.addressId !== undefined, d.addressId ?? null, d.methods ? JSON.stringify(d.methods) : null, d.coupon ?? null, d.payment ?? null, d.note ?? null]);
  if (!s) await sessionOf(me, id); // says so when it is not theirs. Otherwise it is an order already and stays as it is.
  return checkoutView(me, id);
}
// The checkout's own ID is the order's key, so pressing twice, two tabs or a lost answer still make one order.
export async function orderFromCheckout(me: Me, id: string, payment: 'cod' | 'online', checked = false) {
  const s = await sessionOf(me, id);
  if (s.ref) return finish(me, s.ref);
  if (!s.address) throw new Problem('Choose an address first', 422, 'address');
  await pool.query('update checkout_sessions set payment = $2 where id = $1', [id, payment]);
  return placeOrder(me, { ...askOf(s, { payment, clearCart: s.source === 'cart' }), key: `checkout:${id}`, note: s.note, checked });
}
async function finish(me: Me, ref: string) {
  const o = (await one('select id, status, idempotency_key from orders where ref = $1', [ref]))!;
  // Linked before the payment starts, so the checkout knows its order even when the payment service does not answer.
  if (o.idempotency_key.startsWith('checkout:')) await pool.query('update checkout_sessions set order_id = $2 where id = $1 and order_id is null', [o.idempotency_key.slice(9), o.id]);
  return { order: await orderView(me, ref), pay: o.status === 'payment_pending' ? await startPayment(o.id) : null };
}

// The parts leave the stock for good, and what was bought leaves the cart. Called once the order is certain, so a payment that fails keeps the cart.
export async function commitStock(db: Db, orderId: string) {
  await db.query('delete from cart_items c using orders o, order_items i where o.id = $1 and o.from_cart and i.order_id = o.id and c.user_id = o.user_id and not c.saved and c.inventory_id = i.inventory_id and c.vehicle is not distinct from i.vehicle', [orderId]);
  const low = await all(`with r as (update stock_reservations set state = 'committed', expires_at = null where order_id = $1 and state = 'held' returning inventory_id, qty), t as (select inventory_id, sum(qty)::int as qty from r group by 1)
    update shop_inventory i set stock = i.stock - t.qty, reserved = i.reserved - t.qty from t where i.id = t.inventory_id returning i.id, i.shop_id, i.stock - i.reserved as left, i.low_stock_at, i.stock - i.reserved + t.qty as before, (select name || ' ' || part_no from products where id = i.product_id) as part, (select name from shops where id = i.shop_id) as shop`, [orderId], db);
  for (const l of low) if (l.left <= l.low_stock_at && l.before > l.low_stock_at) await notify(db, await shopPeople(db, l.shop_id, 'inventory'), 'stock', l.left ? `Only ${l.left} left of ${l.part}` : `${l.part} is out of stock`, '/seller/inventory', { template: 'low_stock', data: { part: l.part, left: l.left, shop: l.shop } });
}
// Gives the parts back, for one shop's part of the order or for all of it. Safe to call twice.
export async function releaseStock(db: Db, orderId: string, sellerOrderId: string | null = null) {
  await db.query(`with r as (select r.id, r.inventory_id, r.qty, r.state from stock_reservations r join order_items oi on oi.id = r.order_item_id where r.order_id = $1 and r.state <> 'released' and ($2::uuid is null or oi.seller_order_id = $2) for update of r),
    done as (update stock_reservations s set state = 'released', expires_at = null from r where s.id = r.id), t as (select inventory_id, coalesce(sum(qty) filter (where state = 'held'), 0)::int as held, coalesce(sum(qty) filter (where state = 'committed'), 0)::int as sold from r group by 1)
    update shop_inventory i set reserved = i.reserved - t.held, stock = i.stock + t.sold from t where i.id = t.inventory_id`, [orderId, sellerOrderId]);
}
export async function tellPlaced(db: Db, orderId: string) {
  const o = (await one('select * from orders where id = $1', [orderId], db))!, paid = o.payment_method === 'online' ? 'Paid online' : 'Cash on delivery';
  const parts = async (where: string, id: string) => (await all(`select qty || ' × ' || name as x from order_items where ${where} = $1 order by name`, [id], db)).map((x) => x.x).join(', ');
  await notify(db, [o.user_id], 'order', `Order ${o.ref} is placed`, `/account/orders/${o.ref}`, { template: 'order_placed', data: { ref: o.ref, items: await parts('order_id', o.id), total: inr(o.total_paise), payment: paid } });
  for (const s of await all('select so.*, s.name from seller_orders so join shops s on s.id = so.shop_id where order_id = $1', [orderId], db)) await notify(db, await shopPeople(db, s.shop_id, 'orders'), 'order', `New order ${s.ref} for ${s.name}`, '/seller/orders', { template: 'new_order', data: { ref: s.ref, shop: s.name, items: await parts('seller_order_id', s.id), total: inr(s.total_paise), payment: paid } });
}
