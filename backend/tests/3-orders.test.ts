import assert from 'node:assert/strict';
import { test } from 'node:test';
import { all, BRAKE_PADS, call, customerWithAddress, key, newAdmin, newPerson, one, openShop, type Person, payIn, pool, razorpay, razorpayTells, runJob, settle, socket, SWIFT, until } from './setup.ts';

const admin = await newAdmin('Boss Orders'), seller = await newPerson('Seller Orders'), shop = await openShop(seller, admin, 'Order Shop'), seller2 = await newPerson('Seller Two'), shop2 = await openShop(seller2, admin, 'Second Shop');
const PART2 = (await one(`select p.ref from products p join product_compatibility c on c.product_id = p.id join vehicle_models m on m.id = c.model_id where m.name = 'Swift' and p.name ilike '%air filter%' and c.fuel = '' and c.year_from is null limit 1`))?.ref || (await one(`select p.ref from products p join product_compatibility c on c.product_id = p.id join vehicle_models m on m.id = c.model_id where m.name = 'Swift' and p.ref <> $1 and c.year_from is null and c.fuel = '' limit 1`, [BRAKE_PADS]))!.ref;
// A different part for every offer, so no test sees another one's stock.
let made = 0;
const offer = async (stock: number | null, price: number | null = 1000, who = seller, at = shop, from?: string) => (await who.ok('POST', '/seller/stock', { shopId: at.id, price, stock, ...(from ? { from } : { part: { name: 'Test part', brand: 'Test', partNo: 'T-' + ++made, cat: 'brakes', rules: [{ k: 'car|Maruti Suzuki|Swift' }] } }) })).id as string;
const stockOf = (id: string) => one('select stock, reserved from shop_inventory where id = $1', [id]);
const WHY = { reason: 'Ordered by mistake' };
const order = (p: Person, addressId: string, offerId: string, qty = 1, more: object = {}) => p.post('/orders', { items: [{ offerId, qty, vehicle: SWIFT }], addressId, key: key(), payment: 'cod', checked: true, ...more });
const setting = (d: object) => admin.ok('PATCH', '/admin/settings', d);

test('cart: add, change, save for later, merge a guest’s cart, and it is the same on every device', async () => {
  const id = await offer(5), { p } = await customerWithAddress('Cart Person'), other = await socket(p.token);
  let c = await p.ok('PUT', '/me/cart', { offerId: id, qty: 2, vehicle: SWIFT }); assert.equal(c.items[0].qty, 2);
  assert.ok(await other.has('cart')); other.close();
  c = await p.ok('PUT', '/me/cart', { offerId: id, qty: 3, vehicle: SWIFT }); assert.equal(c.items.length, 1); assert.equal(c.items[0].qty, 3);
  c = await p.ok('PUT', '/me/cart', { offerId: id, qty: 50, vehicle: SWIFT }); assert.equal(c.items[0].qty, 5); assert.match(c.told[0], /Only 5/);
  c = await p.ok('PUT', '/me/cart', { offerId: id, qty: 1, vehicle: SWIFT, saved: true }); assert.equal(c.items[0].saved, true);
  assert.equal((await p.post('/checkout/quote', {})).data.code, 'empty'); // saved for later is not bought
  c = await p.ok('POST', '/me/cart/merge', { items: [{ offerId: id, qty: 2, vehicle: SWIFT }] }); c = await p.ok('POST', '/me/cart/merge', { items: [{ offerId: id, qty: 2, vehicle: SWIFT }] }); assert.equal(c.items.length, 1); assert.equal(c.items[0].qty, 2);
  assert.equal((await p.put('/me/cart', { offerId: id, qty: 1, vehicle: null })).status, 409);
  const wrong = await p.put('/me/cart', { offerId: id, qty: 1, vehicle: { type: 'bike', make: 'Hero', model: 'Splendor Plus', year: 2020 } }); assert.equal(wrong.status, 409); assert.match(wrong.data.error, /not compatible with the Splendor Plus/);
  assert.equal((await p.ok('GET', '/me')).cart[0].qty, 2);
  assert.deepEqual((await p.ok('DELETE', `/me/cart/${c.items[0].id}`)).items, []);
});

test('the server decides the price, whatever the browser sends', async () => {
  const id = await offer(10, 1000), { p, addressId } = await customerWithAddress('Tamper');
  const r = await p.ok('POST', '/orders', { items: [{ offerId: id, qty: 2, vehicle: SWIFT, price: 1, total: 1 }], addressId, key: key(), payment: 'cod', checked: true, total: 1, discount: 999 });
  assert.equal(r.order.total, 2000); assert.equal((await one('select total_paise from orders where ref = $1', [r.order.id]))!.total_paise, 200000);
  await seller.ok('PATCH', `/seller/stock/${id}`, { price: 1100 });
  assert.equal((await p.ok('GET', `/orders/${r.order.id}`)).total, 2000); // an order keeps the price it was placed at
  assert.equal((await p.ok('POST', '/checkout/quote', { items: [{ offerId: id, qty: 1, vehicle: SWIFT }] })).total, 1100);
});

test('checkout refuses what cannot be sold: wrong vehicle, no price, no stock count, hidden shop, other areas', async () => {
  const id = await offer(3, 1000), { p, addressId } = await customerWithAddress('Refused'), why = async (d: object, more: object = {}) => { const r = await p.post('/orders', { items: [{ offerId: id, qty: 1, vehicle: SWIFT, ...d }], addressId, key: key(), payment: 'cod', checked: true, ...more }); assert.ok([409, 422].includes(r.status), JSON.stringify(r.data)); return r.data.error as string; };
  assert.match(await why({ vehicle: { type: 'car', make: 'Hyundai', model: 'i20', year: 2022 } }), /not compatible with|not made/); assert.match(await why({ vehicle: null }), /Choose the vehicle/); assert.match(await why({ qty: 9 }), /Only 3 left/);
  await seller.ok('PATCH', `/seller/stock/${id}`, { price: null }); assert.match(await why({}), /Ask the shop for the price/);
  await seller.ok('PATCH', `/seller/stock/${id}`, { price: 1000, stock: null }); assert.match(await why({}), /Ask the shop if it is in stock/);
  await seller.ok('PATCH', `/seller/stock/${id}`, { stock: 3 }); await seller.ok('POST', `/seller/shops/${shop.id}/closed`, { closed: true }); assert.match(await why({}), /closed for now/); await seller.ok('POST', `/seller/shops/${shop.id}/closed`, { closed: false });
  const far = await p.ok('POST', '/me/addresses', { name: 'A', phone: '9876543210', line: '1 Street', city: 'Delhi', state: 'Delhi', pin: '110001' });
  assert.match(await why({}, { addressId: far.id }), /do not deliver to 110001/); assert.equal((await p.post('/orders', { items: [{ offerId: id, qty: 1, vehicle: SWIFT }], addressId: far.id, key: key(), payment: 'cod', checked: true, methods: { [shop.id]: 'pickup' } })).status, 200);
  const stranger = await newPerson('Stranger Address'); assert.equal((await order(stranger, addressId, id)).status, 404); // someone else's address
  assert.equal((await call('POST', '/orders', {})).status, 401);
});

test('20 people buy the last 3 at the same moment: exactly 3 get it', async () => {
  const id = await offer(3), people = await Promise.all(Array.from({ length: 20 }, (_, i) => customerWithAddress('Rush ' + i)));
  const r = await Promise.all(people.map(({ p, addressId }) => order(p, addressId, id)));
  assert.equal(r.filter((x) => x.status === 200).length, 3); assert.equal(r.filter((x) => x.status === 409).length, 17);
  assert.deepEqual(await stockOf(id), { stock: 0, reserved: 0 });
});

test('orders for the same two parts in opposite order do not block each other', async () => {
  const a = await offer(100), b = await offer(100, 500, seller, shop, PART2), people = await Promise.all(Array.from({ length: 8 }, (_, i) => customerWithAddress('Cross ' + i)));
  const r = await Promise.all(people.map(({ p, addressId }, i) => p.post('/orders', { items: (i % 2 ? [a, b] : [b, a]).map((offerId) => ({ offerId, qty: 1, vehicle: SWIFT })), addressId, key: key(), payment: 'cod', checked: true })));
  assert.deepEqual(r.map((x) => x.status), Array(8).fill(200));
});

test('pressing “Place order” twice makes one order', async () => {
  const id = await offer(10), { p, addressId } = await customerWithAddress('Double Click'), k = key(), before = (await stockOf(id))!.stock;
  const [a, b] = await Promise.all([order(p, addressId, id, 1, { key: k }), order(p, addressId, id, 1, { key: k })]); assert.equal(a.data.order.id, b.data.order.id);
  assert.equal((await order(p, addressId, id, 1, { key: k })).data.order.id, a.data.order.id); assert.equal((await stockOf(id))!.stock, before - 1); assert.equal((await p.ok('GET', '/orders')).total, 1);
});

test('one order from two shops: each shop sees and handles only its own part', async () => {
  const a = await offer(5, 1000), b = await offer(5, 700, seller2, shop2, PART2), { p, addressId } = await customerWithAddress('Two Shops'), live = await socket(seller2.token), mine = await socket(p.token), stranger = await socket();
  await p.ok('PUT', '/me/cart', { offerId: a, qty: 1, vehicle: SWIFT }); await p.ok('PUT', '/me/cart', { offerId: b, qty: 2, vehicle: SWIFT });
  const { order: o } = await p.ok('POST', '/orders', { addressId, key: key(), payment: 'cod', checked: true });
  assert.equal(o.total, 2400); assert.equal(o.parts.length, 2); assert.deepEqual((await p.ok('GET', '/me')).cart, []);
  assert.ok(await live.has('order', o.id)); assert.ok(await live.has('notice')); await settle(); assert.ok(!stranger.got.some((m) => m.kind === 'order')); // private news stays private
  const s1 = (await seller.ok('GET', `/seller/shops/${shop.id}/orders`)).filter((x: any) => x.orderRef === o.id), s2 = (await seller2.ok('GET', `/seller/shops/${shop2.id}/orders`)).filter((x: any) => x.orderRef === o.id);
  assert.equal(s1.length, 1); assert.equal(s1[0].total, 1000); assert.equal(s2[0].total, 1400); assert.equal(s1[0].code, undefined);
  assert.equal((await seller.post(`/seller/orders/${s2[0].ref}/move`, { to: 'accepted' })).status, 403);
  await seller.ok('POST', `/seller/orders/${s1[0].ref}/move`, { to: 'accepted' }); assert.equal((await p.ok('GET', `/orders/${o.id}`)).status, 'placed'); // the slower shop decides
  assert.equal((await seller2.post(`/seller/orders/${s2[0].ref}/move`, { to: 'delivered' })).status, 409);
  await seller2.ok('POST', `/seller/orders/${s2[0].ref}/cancel`, { reason: 'Not in stock any more' });
  const now = await p.ok('GET', `/orders/${o.id}`); assert.equal(now.status, 'accepted'); assert.equal(now.parts.find((x: any) => x.shop.id === shop2.id).cancelReason, 'Not in stock any more'); assert.equal((await stockOf(b))!.stock, 5);
  assert.ok(await mine.has('order', o.id)); live.close(); mine.close(); stranger.close();
  const nosy = await newPerson('Nosy'); assert.equal((await nosy.get(`/orders/${o.id}`)).status, 404); assert.equal((await nosy.post(`/orders/${o.id}/cancel`, WHY)).status, 404); assert.equal((await nosy.get(`/orders/${o.id}/where`)).data.length, 0);
});

test('cancelling puts the stock back once, and not after it was sent', async () => {
  const id = await offer(4), { p, addressId } = await customerWithAddress('Changes Mind'), { data } = await order(p, addressId, id, 3), ref = data.order.id; assert.equal((await stockOf(id))!.stock, 1);
  await Promise.all([p.post(`/orders/${ref}/cancel`, WHY), p.post(`/orders/${ref}/cancel`, WHY)]); assert.deepEqual(await stockOf(id), { stock: 4, reserved: 0 }); assert.equal((await p.ok('GET', `/orders/${ref}`)).status, 'cancelled'); assert.equal((await p.post(`/orders/${ref}/cancel`, WHY)).status, 409);
  assert.equal((await one(`select status from payments where order_id = (select id from orders where ref = $1)`, [ref]))!.status, 'cancelled');
});

test('coupons: limits, minimum, one shop, and the discount is shared to the paisa', async () => {
  const a = await offer(50, 333.33), b = await offer(50, 100, seller2, shop2, PART2), { p, addressId } = await customerWithAddress('Coupon'), items = [{ offerId: a, qty: 1, vehicle: SWIFT }, { offerId: b, qty: 1, vehicle: SWIFT }];
  await admin.ok('POST', '/admin/coupons', { code: 'ten', kind: 'percent', value: 10, maxDiscount: 40, usageLimit: 2 }); await admin.ok('POST', '/admin/coupons', { code: 'BIG', kind: 'flat', value: 50, minOrder: 5000 }); await admin.ok('POST', '/admin/coupons', { code: 'SECOND', kind: 'flat', value: 30, shopId: shop2.id }); await admin.ok('POST', '/admin/coupons', { code: 'OLD', kind: 'flat', value: 30, endsAt: '2020-01-01T00:00:00Z' });
  const q = async (coupon: string) => p.ok('POST', '/checkout/quote', { items, addressId, coupon });
  const ten = await q('Ten'); assert.equal(ten.discount, 40); assert.equal(Math.round((ten.lines[0].discount + ten.lines[1].discount) * 100), 4000); assert.equal(ten.total, 393.33);
  assert.match((await q('BIG')).couponProblem, /₹5,000 or more/); assert.match((await q('NOPE')).couponProblem, /not valid/); assert.match((await q('OLD')).couponProblem, /ended/); const s = await q('SECOND'); assert.equal(s.lines[0].discount, 0); assert.equal(s.lines[1].discount, 30);
  const first = await p.ok('POST', '/orders', { items, addressId, coupon: 'TEN', key: key(), payment: 'cod', checked: true }); assert.equal(first.order.discount, 40); assert.match((await q('TEN')).couponProblem, /already used/);
  const rush = await Promise.all((await Promise.all([1, 2, 3].map((n) => customerWithAddress('Coupon Rush ' + n)))).map((x) => x.p.post('/orders', { items, addressId: x.addressId, coupon: 'TEN', key: key(), payment: 'cod', checked: true }))); assert.equal(rush.filter((r) => r.status === 200).length, 1); // one use was left
  const row = await one('select * from orders where ref = $1', [first.order.id]), parts = await all('select * from seller_orders where order_id = $1', [row!.id]); assert.equal(parts.reduce((n, x) => n + x.total_paise, 0), row!.total_paise);
});

test('delivery fee, free delivery, and pickup without a fee', async () => {
  const id = await offer(20, 600), { p, addressId } = await customerWithAddress('Fee'); await setting({ delivery_fee_paise: 4900, free_delivery_over_paise: 100000 });
  const q = (qty: number, methods = {}) => p.ok('POST', '/checkout/quote', { items: [{ offerId: id, qty, vehicle: SWIFT }], addressId, methods });
  assert.equal((await q(1)).total, 649); assert.equal((await q(2)).total, 1200); assert.equal((await q(1, { [shop.id]: 'pickup' })).total, 600);
  await setting({ delivery_fee_paise: null, free_delivery_over_paise: null }); assert.equal((await admin.patch('/admin/settings', { delivery_fee_paise: 'free' })).status, 422); assert.equal((await admin.patch('/admin/settings', { nothing: 1 })).status, 400);
});

// ---- Online payment ----
const online = async (name: string, qty = 1, stock = 5) => { await setting({ online_payment_enabled: true }); const id = await offer(stock); const c = await customerWithAddress(name), r = await order(c.p, c.addressId, id, qty, { payment: 'online', checked: true }); assert.equal(r.status, 200, JSON.stringify(r.data)); return { ...c, id, ref: r.data.order.id as string, pay: r.data.pay }; };

test('online payment is refused until an administrator switches it on', async () => { await setting({ online_payment_enabled: false }); const id = await offer(5), { p, addressId } = await customerWithAddress('Too Early'), r = await order(p, addressId, id, 1, { payment: 'online', checked: true }); assert.equal(r.status, 409); assert.equal((await stockOf(id))!.reserved, 0); });

test('payment succeeds: stock is held, then taken, and the shop hears of it only after the money', async () => {
  const live = await socket(seller.token), { p, id, ref, pay } = await online('Pays');
  assert.equal(pay.amount, 100000); assert.equal(pay.key, 'rzp_test_key'); assert.equal(pay.test, true); assert.ok(!JSON.stringify(pay).includes('secret')); assert.deepEqual(await stockOf(id), { stock: 5, reserved: 1 });
  assert.ok(!(await seller.ok('GET', `/seller/shops/${shop.id}/orders`)).some((o: any) => o.orderRef === ref));
  const done = payIn(pay.orderId); assert.equal((await p.post(`/orders/${ref}/paid`, { ...done, razorpay_signature: '0'.repeat(64) })).data.code, 'bad_signature'); assert.equal((await p.ok('GET', `/orders/${ref}`)).status, 'payment_pending');
  const o = await p.ok('POST', `/orders/${ref}/paid`, done); assert.equal(o.status, 'placed'); assert.equal(o.payments[0].status, 'captured'); assert.deepEqual(await stockOf(id), { stock: 4, reserved: 0 }); assert.ok(o.log.some((e: any) => e.status === 'payment_confirmed'));
  assert.ok((await seller.ok('GET', `/seller/shops/${shop.id}/orders`)).some((x: any) => x.orderRef === ref)); assert.ok(await live.has('order', ref)); live.close();
});

test('the same payment news five times counts once, and a false webhook counts never', async () => {
  const { p, id, ref, pay } = await online('Repeats'), done = payIn(pay.orderId), entity = razorpay.payments.get(done.razorpay_payment_id), news = { payment: { entity } };
  assert.equal(await razorpayTells('payment.captured', news, 'evt_x', 'wrong secret'), 401); assert.equal((await p.ok('GET', `/orders/${ref}`)).status, 'payment_pending');
  const codes = await Promise.all([razorpayTells('payment.captured', news, 'evt_same_' + ref), razorpayTells('payment.captured', news, 'evt_same_' + ref), razorpayTells('order.paid', news), p.post(`/orders/${ref}/paid`, done).then((r) => r.status), razorpayTells('payment.captured', news)]); assert.deepEqual(codes, Array(5).fill(200));
  assert.deepEqual(await stockOf(id), { stock: 4, reserved: 0 }); const o = (await one('select id from orders where ref = $1', [ref]))!.id;
  assert.equal((await one(`select count(*)::int as n from transactions where order_id = $1`, [o]))!.n, 1); assert.equal((await one(`select count(*)::int as n from order_events where order_id = $1 and status = 'placed'`, [o]))!.n, 1); assert.equal((await one(`select count(*)::int as n from refunds where order_id = $1`, [o]))!.n, 0);
  assert.equal((await one(`select count(*)::int as n from payment_events where event_id = $1`, ['evt_same_' + ref]))!.n, 1);
});

test('payment fails, the customer tries again and it works', async () => {
  const { p, id, ref, pay } = await online('Second Try'); await razorpayTells('payment.failed', { payment: { entity: { id: 'pay_bad', order_id: pay.orderId, amount: pay.amount, currency: 'INR', status: 'failed', error_description: 'Bank declined it' } } });
  const o = await p.ok('GET', `/orders/${ref}`); assert.equal(o.status, 'payment_pending'); assert.equal(o.payments[0].error, 'Bank declined it'); assert.deepEqual(await stockOf(id), { stock: 5, reserved: 1 });
  const again = await p.ok('POST', `/orders/${ref}/pay`); assert.equal(again.orderId, pay.orderId); assert.equal((await p.ok('POST', `/orders/${ref}/paid`, payIn(again.orderId))).status, 'placed'); assert.equal((await p.post(`/orders/${ref}/pay`)).status, 409);
});

test('nobody pays: after 15 minutes the stock is free again', async () => {
  const { p, id, ref } = await online('Walks Away', 2); await runJob('unpaid'); assert.equal((await stockOf(id))!.reserved, 2); // not yet
  await pool.query(`update orders set expires_at = now() - interval '1 second' where ref = $1`, [ref]); await runJob('unpaid');
  assert.deepEqual(await stockOf(id), { stock: 5, reserved: 0 }); const o = await p.ok('GET', `/orders/${ref}`); assert.equal(o.status, 'cancelled'); assert.equal((await p.post(`/orders/${ref}/pay`)).status, 409);
});

test('paid, but the message got lost: found before the order is closed', async () => { const { p, ref, pay } = await online('Lost Message'); payIn(pay.orderId); await pool.query(`update orders set expires_at = now() - interval '1 second' where ref = $1`, [ref]); await runJob('unpaid'); assert.equal((await p.ok('GET', `/orders/${ref}`)).status, 'placed'); });

test('paid too late: the order goes ahead if the part is still there, otherwise the money goes back', async () => {
  const late = async (stockLeft: number) => { const x = await online('Late ' + stockLeft); await pool.query(`update orders set expires_at = now() - interval '1 second' where ref = $1`, [x.ref]); await runJob('unpaid'); await pool.query('update shop_inventory set stock = $2 where id = $1', [x.id, stockLeft]); const d = payIn(x.pay.orderId); assert.equal(await razorpayTells('payment.captured', { payment: { entity: razorpay.payments.get(d.razorpay_payment_id) } }), 200); return x; };
  const ok = await late(5); assert.equal((await ok.p.ok('GET', `/orders/${ok.ref}`)).status, 'placed'); assert.equal((await stockOf(ok.id))!.stock, 4);
  const no = await late(0); await runJob('refunds'); const o = await no.p.ok('GET', `/orders/${no.ref}`); assert.equal(o.status, 'cancelled'); assert.equal(o.refunds[0].status, 'processed'); assert.equal(o.refunds[0].amount, 1000); assert.deepEqual(await stockOf(no.id), { stock: 0, reserved: 0 });
});

test('paying twice for one order returns the second payment, and a wrong amount is not accepted', async () => {
  const { p, ref, pay } = await online('Twice'); await p.ok('POST', `/orders/${ref}/paid`, payIn(pay.orderId)); const second = payIn(pay.orderId); await razorpayTells('payment.captured', { payment: { entity: razorpay.payments.get(second.razorpay_payment_id) } }); await runJob('refunds');
  const o = await p.ok('GET', `/orders/${ref}`); assert.equal(o.status, 'placed'); assert.equal(o.refunds.length, 1); assert.equal(o.refunds[0].reason, 'Paid twice'); assert.ok([...razorpay.refunds.values()].some((r) => r.payment_id === second.razorpay_payment_id && r.amount === 100000));
  const x = await online('Wrong Amount'), bad = payIn(x.pay.orderId, { amount: 100 }); await razorpayTells('payment.captured', { payment: { entity: razorpay.payments.get(bad.razorpay_payment_id) } }); assert.equal((await x.p.ok('GET', `/orders/${x.ref}`)).status, 'payment_pending');
});

test('cancelling a paid order returns the money once, also when Razorpay fails at first', async () => {
  const { p, id, ref, pay } = await online('Refund Me'), d = payIn(pay.orderId); await p.ok('POST', `/orders/${ref}/paid`, d); await p.ok('POST', `/orders/${ref}/cancel`, { reason: 'Purchased from a nearby shop' }); assert.equal((await stockOf(id))!.stock, 5);
  razorpay.refundFails = 1; await runJob('refunds'); assert.equal((await p.ok('GET', `/orders/${ref}`)).refunds[0].status, 'pending');
  await pool.query(`update refunds set attempts = 0`); await runJob('refunds'); await runJob('refunds'); const o = await p.ok('GET', `/orders/${ref}`); assert.equal(o.refunds[0].status, 'processed'); assert.equal([...razorpay.refunds.values()].filter((r) => r.payment_id === d.razorpay_payment_id).length, 1);
  const r = [...razorpay.refunds.values()].find((x) => x.payment_id === d.razorpay_payment_id); await razorpayTells('refund.processed', { refund: { entity: r } }); assert.equal((await one(`select count(*)::int as n from transactions where kind = 'refund' and order_id = (select id from orders where ref = $1)`, [ref]))!.n, 1); assert.ok((await p.ok('GET', '/me/payments'))[0].refunds.length === 1);
});

test('a customer who cancels while paying is refunded, not charged', async () => { const { p, id, ref, pay } = await online('Cancel While Paying'); await p.ok('POST', `/orders/${ref}/cancel`, WHY); const d = payIn(pay.orderId); await razorpayTells('payment.captured', { payment: { entity: razorpay.payments.get(d.razorpay_payment_id) } }); await runJob('refunds'); const o = await p.ok('GET', `/orders/${ref}`); assert.equal(o.status, 'cancelled'); assert.equal(o.refunds[0].status, 'processed'); assert.deepEqual(await stockOf(id), { stock: 5, reserved: 0 }); });

test('Razorpay is down: the order waits and can be paid later', async () => { await setting({ online_payment_enabled: true }); const id = await offer(5), { p, addressId } = await customerWithAddress('Outage'), k = key(); razorpay.down = true; const r = await order(p, addressId, id, 1, { payment: 'online', checked: true, key: k }); assert.equal(r.status, 503); razorpay.down = false; const again = await order(p, addressId, id, 1, { payment: 'online', checked: true, key: k }); assert.equal(again.status, 200); assert.ok(again.data.pay.orderId); assert.equal((await p.ok('GET', '/orders')).total, 1); assert.ok(await until(async () => (await stockOf(id))!.reserved === 1)); });

test('stock never goes below zero and never leaks: the books agree at the end', async () => {
  assert.deepEqual(await all(`select id from shop_inventory where stock < 0 or reserved < 0 or reserved > stock`), []);
  assert.deepEqual(await all(`select i.id from shop_inventory i where i.reserved <> coalesce((select sum(qty) from stock_reservations r where r.inventory_id = i.id and r.state = 'held'), 0)`), []);
  assert.deepEqual(await all(`select o.ref from orders o where o.total_paise <> (select sum(total_paise) from seller_orders where order_id = o.id)`), []);
});
