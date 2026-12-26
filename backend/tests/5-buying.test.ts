import assert from 'node:assert/strict';
import { test } from 'node:test';
import { call, customerWithAddress, MADURAI, newAdmin, newPerson, one, openShop, payIn, type Person, pool, razorpay, razorpayTells, runJob, socket, SWIFT } from './setup.ts';

const admin = await newAdmin('Boss Buying'), seller = await newPerson('Seller Buying'), shop = await openShop(seller, admin, 'Buying Shop', MADURAI, { deliveryDays: 2 }), seller2 = await newPerson('Seller Buying Two'), shop2 = await openShop(seller2, admin, 'Buying Shop Two');
let made = 0;
const offer = async (stock: number, price = 1000, who = seller, at = shop, more: object = {}) => (await who.ok('POST', '/seller/stock', { shopId: at.id, price, stock, part: { name: 'Buying part', brand: 'Test', partNo: 'B-' + ++made, cat: 'brakes', rules: [{ k: 'car|Maruti Suzuki|Swift' }], ...more } })).id as string;
const stockOf = async (id: string) => { const r = (await one('select stock, reserved from shop_inventory where id = $1', [id]))!; return [r.stock, r.reserved]; };
const setting = (d: object) => admin.ok('PATCH', '/admin/settings', d), item = (offerId: string, qty = 1) => ({ offerId, qty, vehicle: SWIFT });
const start = (p: Person, items: object[], source = 'now') => p.ok('POST', '/checkout', { source, items });
const buy = async (p: Person, items: object[], payment = 'cod') => { const c = await start(p, items); return p.ok('POST', `/checkout/${c.id}/order`, { payment, checked: true }); };
const india = (days: number) => new Date(Date.now() + 330 * 60000 + days * 86400000).toISOString().slice(0, 10);
const handOver = async (p: Person, ref: string, who = seller) => { for (const to of ['accepted', 'processing', 'packed', 'shipped', 'out_for_delivery']) await who.ok('POST', `/seller/orders/${ref}-1/move`, { to, courier: 'ST Courier', trackingNo: 'ST1' }); const code = (await p.ok('GET', `/orders/${ref}`)).parts[0].code; return who.ok('POST', `/seller/orders/${ref}-1/move`, { to: 'delivered', ...(code && { code }) }); };

test('a checkout remembers everything, belongs to one person, and becomes exactly one order', async () => {
  const id = await offer(5), { p, addressId } = await customerWithAddress('Session'), stranger = await newPerson('Session Stranger');
  let c = await start(p, [item(id, 2)]); assert.equal(c.addressId, addressId); assert.equal(c.quote.total, 2000); assert.equal(c.quote.shops[0].expected, india(2)); assert.equal(c.order, null);
  c = await p.ok('PATCH', `/checkout/${c.id}`, { items: [item(id, 1)], methods: { [shop.id]: 'pickup' }, note: 'Ring the bell', payment: 'cod', checked: true }); assert.equal(c.quote.total, 1000); assert.equal(c.quote.shops[0].expected, null);
  const again = await p.ok('GET', `/checkout/${c.id}`); assert.equal(again.note, 'Ring the bell'); assert.equal(again.methods[shop.id], 'pickup');
  for (const r of [stranger.get(`/checkout/${c.id}`), stranger.patch(`/checkout/${c.id}`, { note: 'x' }), stranger.post(`/checkout/${c.id}/order`, { payment: 'cod', checked: true }), p.patch(`/checkout/${c.id}`, { addressId: (await customerWithAddress('Other Address')).addressId })]) assert.equal((await r).status, 404);
  const five = await Promise.all(Array.from({ length: 5 }, () => p.post(`/checkout/${c.id}/order`, { payment: 'cod', checked: true }))); assert.deepEqual(five.map((r) => r.status), Array(5).fill(200)); assert.equal(new Set(five.map((r) => r.data.order.id)).size, 1);
  assert.deepEqual(await stockOf(id), [4, 0]); assert.equal((await p.ok('GET', `/checkout/${c.id}`)).order.id, five[0].data.order.id);
  assert.equal((await p.ok('PATCH', `/checkout/${c.id}`, { items: [item(id, 4)] })).order.id, five[0].data.order.id); assert.deepEqual(await stockOf(id), [4, 0]); // an order does not change any more
});

test('Buy now leaves the cart alone, and a cart order takes only what was bought out of it', async () => {
  const a = await offer(5), b = await offer(5), later = await offer(5), now = await offer(5), { p } = await customerWithAddress('Two Ways');
  for (const [offerId, saved] of [[a, false], [b, false], [later, true]] as const) await p.ok('PUT', '/me/cart', { offerId, qty: 1, vehicle: SWIFT, saved });
  await buy(p, [item(now)]); assert.equal((await p.ok('GET', '/me')).cart.length, 3);
  const c = await start(p, [item(a)], 'cart'); await p.ok('POST', `/checkout/${c.id}/order`, { payment: 'cod', checked: true });
  assert.deepEqual((await p.ok('GET', '/me')).cart.map((l: any) => l.offerId).sort(), [b, later].sort());
});

test('the cart stays as it is until an online payment arrives, and only the bought vehicle’s line goes', async () => {
  await setting({ online_payment_enabled: true }); const a = await offer(5), { p } = await customerWithAddress('Cart Waits'), other = { ...SWIFT, year: 2021 };
  for (const vehicle of [SWIFT, other]) await p.ok('PUT', '/me/cart', { offerId: a, qty: 1, vehicle });
  const c = await start(p, [item(a)], 'cart'), { order, pay } = await p.ok('POST', `/checkout/${c.id}/order`, { payment: 'online', checked: true }); assert.equal((await p.ok('GET', '/me')).cart.length, 2);
  await p.ok('POST', `/orders/${order.id}/paid`, payIn(pay.orderId)); assert.deepEqual((await p.ok('GET', '/me')).cart.map((l: any) => l.vehicle.year), [2021]);
});

test('a price or stock change during checkout is shown, and never charged or sold silently', async () => {
  const id = await offer(2), { p } = await customerWithAddress('Changed'), c = await start(p, [item(id, 2)]);
  await seller.ok('PATCH', `/seller/stock/${id}`, { price: 1200 }); assert.equal((await p.ok('GET', `/checkout/${c.id}`)).quote.total, 2400);
  await seller.ok('PATCH', `/seller/stock/${id}`, { stock: 1 }); const q = (await p.ok('GET', `/checkout/${c.id}`)).quote; assert.equal(q.lines[0].problem, 'Only 1 left'); assert.equal(q.total, 0);
  const r = await p.post(`/checkout/${c.id}/order`, { payment: 'cod', checked: true }); assert.equal(r.status, 409); assert.equal(r.data.code, 'cart_changed'); assert.deepEqual(await stockOf(id), [1, 0]);
});

test('an address has all its parts, and the order keeps them with the map pin', async () => {
  const id = await offer(5), p = await newPerson('Full Address');
  assert.equal((await p.post('/me/addresses', { name: 'A', phone: '9876543210', city: 'Madurai', state: 'Tamil Nadu', pin: '625009' })).status, 422);
  const a = await p.ok('POST', '/me/addresses', { name: 'Ravi', phone: '9876543210', altPhone: '98765 43212', house: '4B', street: 'Kamarajar Salai', area: 'Anna Nagar', landmark: 'Near the temple', city: 'Madurai', district: 'Madurai', state: 'Tamil Nadu', pin: '625020', kind: 'work', point: MADURAI });
  assert.equal(a.line, '4B, Kamarajar Salai, Anna Nagar'); assert.equal(a.altPhone, '9876543212'); assert.equal(a.kind, 'work'); assert.equal(a.country, 'India'); assert.equal(a.isDefault, true);
  const { order } = await buy(p, [item(id)]); assert.equal(order.address.altPhone, '9876543212'); assert.ok(Math.abs(order.address.point.lat - MADURAI.lat) < 1e-6);
  assert.equal(order.parts[0].expected, india(2));
});

test('GST is shown for each rate and stays inside the price', async () => {
  const a = await offer(5, 1180, seller, shop, { gst: 18 }), b = await offer(5, 1280, seller, shop, { gst: 28 }), { p } = await customerWithAddress('Tax'), q = (await start(p, [item(a), item(b)])).quote;
  assert.deepEqual(q.taxes, [{ rate: 18, amount: 180 }, { rate: 28, amount: 280 }]); assert.equal(q.tax, 460); assert.equal(q.total, 2460);
});

test('only ways to pay that the Razorpay account has are offered', async () => {
  await setting({ online_payment_enabled: false }); assert.equal((await call('GET', '/payment-methods')).data.online, null);
  await setting({ online_payment_enabled: true }); const { online } = (await call('GET', '/payment-methods')).data;
  assert.deepEqual([online.upi, online.card, online.netbanking, online.wallet, online.emi, online.paylater], [true, true, true, true, false, false]); assert.deepEqual(online.wallets, ['mobikwik']);
});

test('a waiting payment is followed on the server: waiting, failed with a reason, then paid', async () => {
  const id = await offer(5), { p } = await customerWithAddress('Follow'), { order, pay } = await buy(p, [item(id)], 'online'), state = async () => p.ok('GET', `/orders/${order.id}/payment`);
  assert.equal((await state()).status, 'waiting');
  payIn(pay.orderId, { status: 'created' }); assert.equal((await state()).status, 'pending');
  razorpay.payments.clear(); const bad = payIn(pay.orderId, { status: 'failed', error_description: 'Your bank declined it' }); await razorpayTells('payment.failed', { payment: { entity: razorpay.payments.get(bad.razorpay_payment_id) } });
  const f = await state(); assert.equal(f.status, 'failed'); assert.match(f.reason, /declined/); assert.equal((await one('select status from orders where ref = $1', [order.id]))!.status, 'payment_pending');
  payIn(pay.orderId); assert.equal((await state()).status, 'paid'); assert.equal((await p.ok('GET', `/orders/${order.id}`)).status, 'placed'); // found by asking Razorpay, without any webhook
  assert.equal((await (await newPerson('Follow Stranger')).get(`/orders/${order.id}/payment`)).status, 404);
});

test('changing to cash on delivery: one order, stock taken once, and a late online payment goes back', async () => {
  const id = await offer(5), { p } = await customerWithAddress('Cash Instead'), { order, pay } = await buy(p, [item(id)], 'online'); assert.deepEqual(await stockOf(id), [5, 1]);
  const both = await Promise.all([p.post(`/orders/${order.id}/cash`), p.post(`/orders/${order.id}/cash`)]); assert.ok(both.some((r) => r.status === 200)); assert.deepEqual(await stockOf(id), [4, 0]);
  const o = await p.ok('GET', `/orders/${order.id}`); assert.equal(o.payment, 'cod'); assert.equal(o.status, 'placed'); assert.equal((await p.ok('GET', `/orders/${order.id}/payment`)).status, 'cash');
  const d = payIn(pay.orderId); await razorpayTells('payment.captured', { payment: { entity: razorpay.payments.get(d.razorpay_payment_id) } }); await runJob('refunds');
  const after = await p.ok('GET', `/orders/${order.id}`); assert.equal(after.status, 'placed'); assert.equal(after.refunds[0].status, 'processed'); assert.deepEqual(await stockOf(id), [4, 0]);
});

test('money that arrived just before “pay in cash” is kept as an online payment', async () => {
  const id = await offer(5), { p } = await customerWithAddress('Paid After All'), { order, pay } = await buy(p, [item(id)], 'online'); payIn(pay.orderId);
  const o = await p.ok('POST', `/orders/${order.id}/cash`); assert.equal(o.payment, 'online'); assert.equal(o.status, 'placed');
});

test('My orders: the filters, and cancelling only one shop’s part', async () => {
  const a = await offer(5), b = await offer(5, 500, seller2, shop2), { p } = await customerWithAddress('Partly'), { order } = await buy(p, [item(a), item(b)]);
  const count = async (show: string) => (await p.ok('GET', `/orders?show=${show}`)).items.length; assert.equal(await count('pending'), 1); assert.equal(await count('cancelled'), 0); assert.equal((await p.get('/orders?show=nonsense')).status, 422);
  const card = (await p.ok('GET', '/orders')).items[0]; assert.equal(card.parts.length, 2); assert.equal(card.paid, false);
  const mine = order.parts.find((x: any) => x.shopId === shop2.id || x.shop?.id === shop2.id || x.items[0].price === 500); await p.ok('POST', `/orders/${order.id}/cancel`, { reason: 'Product is no longer required', parts: [mine.ref] });
  assert.deepEqual([await stockOf(a), await stockOf(b)], [[4, 0], [5, 0]]); const o = await p.ok('GET', `/orders/${order.id}`); assert.deepEqual(o.parts.map((x: any) => x.status).sort(), ['cancelled', 'placed']);
});

test('the shop sets the delivery date, makes the invoice and chooses the partner', async () => {
  const id = await offer(5), { p } = await customerWithAddress('Dated'), { order } = await buy(p, [item(id)]), ref = `${order.id}-1`, news = await socket(p.token);
  assert.equal((await seller.post(`/seller/orders/${ref}/expected`, { on: india(-1) })).status, 422); assert.equal((await seller2.post(`/seller/orders/${ref}/expected`, { on: india(3) })).status, 403);
  await seller.ok('POST', `/seller/orders/${ref}/expected`, { on: india(3) }); assert.equal((await p.ok('GET', `/orders/${order.id}`)).parts[0].expected, india(3)); assert.ok(await news.has('order')); news.close();
  assert.equal((await seller.post(`/seller/orders/${ref}/invoice`)).status, 409); for (const to of ['accepted', 'processing', 'packed']) await seller.ok('POST', `/seller/orders/${ref}/move`, { to });
  const rider = await newPerson('Rider Buying'); await rider.ok('POST', '/delivery/apply', { name: 'Rider', phone: '9876500001', vehicleKind: 'bike', city: 'Madurai' }); await admin.ok('POST', `/admin/partners/${rider.id}/review`, { status: 'approved' }); await rider.ok('POST', '/delivery/available', { available: true });
  assert.ok((await seller.ok('GET', `/seller/shops/${shop.id}/partners`)).some((x: any) => x.id === rider.id)); assert.equal((await seller2.get(`/seller/shops/${shop.id}/partners`)).status, 403);
  assert.equal((await seller2.post(`/seller/orders/${ref}/partner`, { partnerId: rider.id })).status, 403); await seller.ok('POST', `/seller/orders/${ref}/partner`, { partnerId: rider.id });
  const job = (await rider.ok('GET', '/delivery/jobs')).open[0]; assert.equal((await rider.ok('GET', `/delivery/jobs/${job.id}`)).expected, india(3)); assert.equal((await seller.get(`/delivery/jobs/${job.id}`)).status, 404);
  const made = await Promise.all([seller.ok('POST', `/seller/orders/${ref}/invoice`), seller.ok('POST', `/seller/orders/${ref}/invoice`)]); assert.ok(made[0].invoice); assert.equal((await one('select count(*)::int as n from invoices i join seller_orders so on so.id = i.seller_order_id where so.ref = $1', [ref]))!.n, 1);
});

test('a replacement: picked up, sent again from stock, and no money moves', async () => {
  const id = await offer(2), { p } = await customerWithAddress('Swap'), { order } = await buy(p, [item(id)]); await handOver(p, order.id); const part = (await p.ok('GET', `/orders/${order.id}`)).parts[0]; assert.ok(part.returnUntil);
  const r = await p.ok('POST', '/returns', { itemId: part.items[0].id, qty: 1, reason: 'It is damaged', want: 'replacement' }); assert.equal(r.want, 'replacement');
  await seller.ok('POST', `/seller/returns/${r.id}/approved`, { collect: true, collectOn: india(1), sentWith: 'our driver Kumar' }); let mine = (await p.ok('GET', '/me/returns'))[0]; assert.deepEqual([mine.collect, mine.collectOn, mine.sentWith], [true, india(1), 'our driver Kumar']);
  assert.equal((await seller.post(`/seller/returns/${r.id}/replaced`)).status, 409); await seller.ok('POST', `/seller/returns/${r.id}/received`); assert.equal((await p.ok('GET', `/orders/${order.id}`)).status, 'return_requested');
  await seller.ok('POST', `/seller/returns/${r.id}/replaced`, { sentWith: 'ST Courier 123' }); assert.deepEqual(await stockOf(id), [0, 0]);
  mine = (await p.ok('GET', '/me/returns'))[0]; assert.equal(mine.status, 'replaced'); assert.equal(mine.refund, null); assert.equal((await p.ok('GET', `/orders/${order.id}`)).status, 'delivered');
});

test('no stock for a replacement: the shop pays back instead, once', async () => {
  const id = await offer(1), { p } = await customerWithAddress('Swap Not Possible'), { order } = await buy(p, [item(id)]); await handOver(p, order.id); const part = (await p.ok('GET', `/orders/${order.id}`)).parts[0];
  const r = await p.ok('POST', '/returns', { itemId: part.items[0].id, qty: 1, reason: 'It is damaged', want: 'replacement' }); await seller.ok('POST', `/seller/returns/${r.id}/approved`); await seller.ok('POST', `/seller/returns/${r.id}/received`);
  assert.equal((await seller.post(`/seller/returns/${r.id}/replaced`)).data.code, 'no_stock'); await seller.ok('POST', `/seller/returns/${r.id}/received`, { refund: true }); assert.equal((await seller.post(`/seller/returns/${r.id}/received`, { refund: true })).status, 409);
  assert.equal((await one('select count(*)::int as n from refunds where return_id = $1', [r.id]))!.n, 1); assert.equal((await p.ok('GET', '/me/returns'))[0].refund.amount, 1000); assert.equal((await p.ok('GET', `/orders/${order.id}`)).status, 'returned');
});

test('“bought together” needs two different customers', async () => {
  const a = await offer(9), b = await offer(9), ref = async (id: string) => (await one('select p.ref from products p join shop_inventory i on i.product_id = p.id where i.id = $1', [id]))!.ref, path = `/products/${await ref(a)}/together`;
  await buy((await customerWithAddress('Pair One')).p, [item(a), item(b)]);
  await buy((await customerWithAddress('Pair Two')).p, [item(a), item(b)]); const r = (await call('GET', path)).data; assert.deepEqual(r, [{ id: await ref(b), times: 2 }]);
});

test('nobody reads another person’s checkout straight from the database either', async () => {
  const id = await offer(5), { p } = await customerWithAddress('Direct'), c = await start(p, [item(id)]), stranger = await newPerson('Direct Stranger'), db = await pool.connect();
  const seen = async (who: string) => { await db.query('begin'); await db.query('set local role authenticated'); await db.query(`select set_config('request.jwt.claim.sub', $1, true)`, [who]); const n = (await db.query('select 1 from checkout_sessions where id = $1', [c.id])).rowCount; await db.query('rollback'); return n; };
  try { assert.equal(await seen(p.id), 1); assert.equal(await seen(stranger.id), 0); } finally { db.release(); }
});

test('deleting the account deletes its open checkouts', async () => {
  const id = await offer(5), { p } = await customerWithAddress('Gone Soon'), c = await start(p, [item(id)]); await p.ok('DELETE', '/me', { sure: 'delete my account' });
  assert.equal((await one('select count(*)::int as n from checkout_sessions where id = $1', [c.id]))!.n, 0);
});
