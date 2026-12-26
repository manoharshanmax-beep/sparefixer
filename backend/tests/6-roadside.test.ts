// Roadside delivery, the profile, cancel reasons, and parts that must never be ordered unseen.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { all, customerWithAddress, newAdmin, newPerson, one, openShop, pool, SWIFT } from './setup.ts';

const KOVILPATTI = { lat: 9.17489, lng: 77.86582 }, WHO = { name: 'Asha Raj', phone: '9876543210' };
const admin = await newAdmin('Boss Road'), seller = await newPerson('Seller Road'), shop = await openShop(seller, admin, 'Road Shop', KOVILPATTI);
let made = 0;
const offer = async (stock: number | null, price: number | null, more: object = {}) => (await seller.ok('POST', '/seller/stock', { shopId: shop.id, price, stock, part: { name: 'Road part', brand: 'Test', partNo: 'R-' + ++made, cat: 'brakes', rules: [{ k: 'car|Maruti Suzuki|Swift' }], ...more } })).id as string;
const item = (offerId: string, qty = 1, vehicle: object = SWIFT) => ({ offerId, qty, vehicle });
const roadside = (more: object = {}) => ({ ...WHO, kind: 'roadside', street: 'Old NH7 highway', landmark: 'Toll gate', point: KOVILPATTI, details: { accuracy: 8, source: 'gps', colour: 'White', plate: 'tn69ab1234', handover: 'pin' }, instructions: 'Hazard lights on', ...more });

test('a roadside stop needs a pin and a phone number, and nothing about a house', async () => {
  const id = await offer(5, 950), { p } = await customerWithAddress('Broken Down'), a = await p.ok('POST', '/me/addresses', roadside());
  assert.deepEqual([a.kind, a.house, a.pin, a.city, a.once, a.isDefault, a.line, a.details.plate], ['roadside', '', '', '', true, false, 'Old NH7 highway', 'TN69AB1234']);
  let c = await p.ok('POST', '/checkout', { source: 'now', items: [item(id)] }); assert.notEqual(c.addressId, a.id); // the saved address is the usual one
  c = await p.ok('PATCH', `/checkout/${c.id}`, { addressId: a.id }); assert.equal(c.quote.shops[0].problem, '');
  const { order } = await p.ok('POST', `/checkout/${c.id}/order`, { payment: 'cod', checked: true });
  assert.deepEqual([order.address.kind, order.address.point.lat, order.address.point.lng, order.address.details.handover, order.address.instructions], ['roadside', KOVILPATTI.lat, KOVILPATTI.lng, 'pin', 'Hazard lights on']);
  // The shop reads the same spot. Moving or deleting the address later does not move the order.
  await p.ok('PUT', `/me/addresses/${a.id}`, roadside({ point: { lat: 9.2, lng: 77.9 } })); await p.del(`/me/addresses/${a.id}`);
  const seen = (await seller.ok('GET', `/seller/shops/${shop.id}/orders`)).find((o: any) => o.ref === `${order.id}-1`); assert.deepEqual(seen.address.point, KOVILPATTI); assert.equal(seen.address.details.colour, 'White');
});
test('a roadside stop without a pin, far away or outside India is refused, also by the database', async () => {
  const id = await offer(5, 950), { p } = await customerWithAddress('No Pin');
  for (const bad of [{ point: null }, { point: { lat: KOVILPATTI.lng, lng: KOVILPATTI.lat } }, { phone: '12' }, { details: { handover: 'fly' } }, { details: { plate: '<b>' } }, { instructions: 'x'.repeat(301) }]) assert.equal((await p.post('/me/addresses', roadside(bad))).status, 422, JSON.stringify(bad).slice(0, 60));
  const far = await p.ok('POST', '/me/addresses', roadside({ point: { lat: 8.7289, lng: 77.708 } })), c = await p.ok('POST', '/checkout', { source: 'now', items: [item(id)] });
  const r = await p.ok('PATCH', `/checkout/${c.id}`, { addressId: far.id }); assert.match(r.quote.shops[0].problem, /do not reach this spot/); assert.equal((await p.post(`/checkout/${c.id}/order`, { payment: 'cod', checked: true })).status, 409);
  const raw = (kind: string, pin: string, spot: string) => pool.query(`insert into addresses (user_id, name, phone, line, city, state, pin, kind, location) values ($1, 'A', '9', 'x', '', '', $2, $3, ${spot})`, [p.id, pin, kind]);
  await assert.rejects(raw('roadside', '', 'null'), /addresses_roadside_spot/); await assert.rejects(raw('home', '', 'null'), /addresses_pin_check/); await assert.rejects(raw('home', '123', 'null'), /addresses_pin_check/);
  assert.equal((await p.post('/me/addresses', { ...WHO, city: 'Madurai', state: 'Tamil Nadu', pin: '625009' })).status, 422); // a home still needs its house and street
});
test('an address for one order is not the default, is not offered next time, and goes after a day', async () => {
  const p = await newPerson('One Time'), home = (more: object) => ({ ...WHO, house: '4', street: 'Main Road', city: 'Kovilpatti', district: 'Thoothukudi', state: 'Tamil Nadu', pin: '628501', instructions: 'Call first', ...more });
  const once = await p.ok('POST', '/me/addresses', home({ once: true, isDefault: true })); assert.deepEqual([once.once, once.isDefault, once.instructions], [true, false, 'Call first']);
  const kept = await p.ok('POST', '/me/addresses', home({ house: '5' })); assert.equal(kept.isDefault, true);
  await pool.query('alter table addresses disable trigger touch'); await pool.query(`update addresses set updated_at = now() - interval '2 days' where id = $1`, [once.id]); await pool.query('alter table addresses enable trigger touch');
  await p.ok('POST', '/me/addresses', home({ house: '6', once: true })); assert.deepEqual((await p.ok('GET', '/me')).addresses.map((a: any) => a.house).sort(), ['5', '6']);
});
test('the profile is completed once, and every answer is checked', async () => {
  const p = await newPerson('Customer 1234'), other = await newPerson('Someone Else'); let me = (await p.ok('GET', '/me')).me; assert.deepEqual([me.age, me.profiled], [null, false]);
  for (const bad of [{ age: 7 }, { age: 200 }, { age: 30.5 }, { age: 'old' }, { name: '' }, { phone: '12345' }, { profiled: false }]) assert.equal((await p.patch('/me', bad)).status, 422, JSON.stringify(bad));
  me = await p.ok('PATCH', '/me', { name: 'Asha Raj', phone: '+91 98765 43210', age: 29, profiled: true }); assert.deepEqual([me.name, me.phone, me.age, me.profiled], ['Asha Raj', '9876543210', 29, true]);
  me = await p.ok('PATCH', '/me', { age: null }); assert.deepEqual([me.age, me.profiled], [null, true]); assert.equal((await other.ok('GET', '/me')).me.profiled, false);
});
test('cancelling needs a reason from the list, and its text only counts for “Other reason”', async () => {
  const id = await offer(5, 950), { p } = await customerWithAddress('Has Reasons'), place = async () => { const c = await p.ok('POST', '/checkout', { source: 'now', items: [item(id)] }); return (await p.ok('POST', `/checkout/${c.id}/order`, { payment: 'cod', checked: true })).order.id as string; };
  const a = await place(), b = await place();
  for (const bad of [{}, { reason: 'because' }, { reason: 'Other reason' }, { reason: 'Other reason', text: '  ' }]) assert.equal((await p.post(`/orders/${a}/cancel`, bad)).status, 422, JSON.stringify(bad));
  assert.equal((await one('select stock - reserved as n from shop_inventory where id = $1', [id]))!.n, 3);
  const r = await p.ok('POST', `/orders/${a}/cancel`, { reason: 'Ordered by mistake', text: 'left over from before' }); assert.equal(r.parts[0].cancelReason, 'Ordered by mistake'); assert.equal((await p.post(`/orders/${a}/cancel`, { reason: 'Ordered by mistake' })).status, 409);
  assert.equal((await p.ok('POST', `/orders/${b}/cancel`, { reason: 'Other reason', text: ' Moving to Chennai ' })).parts[0].cancelReason, 'Other reason: Moving to Chennai');
  assert.equal((await one('select stock - reserved as n from shop_inventory where id = $1', [id]))!.n, 5);
  const told = await all(`select user_id, title from notifications where title like '%' || $1 || '%' and title like '%cancelled%'`, [a]); assert.equal(told.filter((n) => n.user_id === seller.id && /Ordered by mistake/.test(n.title)).length, 1); assert.equal(told.filter((n) => n.user_id === p.id).length, 1);
});
test('no order without a price, a stock count, a fitting vehicle, or a matched number', async () => {
  const { p, addressId } = await customerWithAddress('Tries It Anyway'), order = (offerId: string, more: object = {}, vehicle: object = SWIFT) => p.post('/orders', { items: [item(offerId, 1, vehicle)], addressId, key: 'try-' + ++made + '-road', payment: 'cod', checked: true, ...more });
  for (const [stock, price] of [[5, null], [null, 950], [0, 950]] as const) assert.equal((await order(await offer(stock, price))).status, 409, `${stock} ${price}`);
  const good = await offer(5, 950); assert.equal((await order(good, { checked: false })).data.code, 'unchecked'); assert.equal((await order(good)).status, 200);
  // Whatever a shop writes, a glow plug is never for a petrol car: that follows from the kind of part.
  const glow = await offer(5, 950, { cat: 'engine', sub: 'Glow plugs', name: 'Glow plug' }), plug = await offer(5, 950, { cat: 'engine', sub: 'Spark plugs', name: 'Spark plug' }); assert.equal((await order(glow)).status, 409); assert.equal((await order(plug)).status, 200);
  const old = await offer(5, 950, { rules: [{ k: 'car|Maruti Suzuki|Swift', d: 'Swift 1.2 (P) 61 Kw (2011.08 -2018.11)' }] }); assert.equal((await order(old)).status, 409);
  assert.equal((await one(`select count(*)::int as n from orders where user_id = $1`, [p.id]))!.n, 2);
});
