// Checks the site's own server (worker/) without Cloudflare: its real code, on Node's SQLite, with a stand-in for the SMS service and Razorpay.
import assert from 'node:assert/strict';
import { createHmac, timingSafeEqual } from 'node:crypto';
import { registerHooks } from 'node:module';
import { DatabaseSync } from 'node:sqlite';
import { readdirSync, readFileSync } from 'node:fs';

registerHooks({ resolve: (name, at, next) => (name === 'cloudflare:workers' ? { url: 'data:text/javascript,export class DurableObject{constructor(s,e){this.ctx=s;this.env=e}}', shortCircuit: true } : next(name, at)) });
crypto.subtle.timingSafeEqual = (a, b) => timingSafeEqual(a, b);
const { SiteData } = await import('../worker/index.js');

const PARTS = readFileSync(new URL('../public/data/parts.json', import.meta.url), 'utf8');
let ahead = 0; const real = Date.now; Date.now = () => real() + ahead; // time can be moved on
const net = {}, rings = [], sms = {}, rzp = { orders: {}, payments: {}, refunds: {}, n: 0, down: false }, id = (k) => `${k}_${++rzp.n}`, SECRET = 'test-secret';
globalThis.fetch = async (url, o = {}) => {
  const u = new URL(url), body = o.body && JSON.parse(o.body), say = (d, status = 200) => Response.json(d, { status });
  if (u.hostname === 'sms') { if (sms.fail) return say({}, 500); sms[body.phoneNumber] = body.variables.otp; sms.n = (sms.n || 0) + 1; return say({}); }
  if (u.hostname === 'fcm.googleapis.com') { rings.push([String(url), o]); return new Response(null, { status: String(url).includes('gone') ? 410 : 201 }); }
  if (u.hostname in net) return net[u.hostname](u, o);
  if (rzp.down) throw Error('no connection');
  const [, , what, ref, step, sub] = u.pathname.split('/');
  if (what === 'methods') return say({ upi: true, card: true, netbanking: { HDFC: 'x' }, wallet: {} });
  if (what === 'orders' && !ref) { const x = { id: id('order'), amount: body.amount, notes: body.notes }; rzp.orders[x.id] = x; return say(x); }
  if (what === 'orders') return say({ items: Object.values(rzp.payments).filter((p) => p.order_id === ref).map((p) => ({ ...p })) });
  if (what === 'payments' && !ref) { const from = +u.searchParams.get('from'), skip = +u.searchParams.get('skip'), all = Object.values(rzp.payments).filter((p) => p.created_at >= from); return say({ items: all.slice(skip, skip + 100).map(sofar) }); }
  if (what === 'payments' && !step) return rzp.payments[ref] ? say(sofar(rzp.payments[ref])) : say({ error: { description: 'The id provided does not exist' } }, 400);
  if (step === 'capture') { rzp.payments[ref].status = 'captured'; return say(rzp.payments[ref]); }
  if (step === 'refund') { const key = o.headers['x-refund-idempotency']; return say(rzp.refunds[key] ||= { id: id('rfnd'), amount: body.amount, status: 'pending', payment_id: ref }); }
  if (step === 'refunds') return say(Object.values(rzp.refunds).find((r) => r.id === sub));
  return say({}, 404);
};
const sofar = (p) => ({ ...p, amount_refunded: Object.values(rzp.refunds).filter((r) => r.payment_id === p.id && r.status !== 'failed').reduce((n, r) => n + r.amount, 0) });
const pay = (order, more = {}) => { const p = { id: id('pay'), created_at: Math.floor(Date.now() / 1000), order_id: order.orderId, amount: order.amount, currency: 'INR', status: 'captured', method: 'upi', ...more }; rzp.payments[p.id] = p; return { razorpay_order_id: p.order_id, razorpay_payment_id: p.id, razorpay_signature: createHmac('sha256', SECRET).update(`${p.order_id}|${p.id}`).digest('hex') }; };

// A message from Razorpay about an order.
const hook = async (w, order, { made = Date.now() / 1000, event = 'evt_' + ++rzp.n, key = 'hook' } = {}) => { const body = JSON.stringify({ payload: { payment: { entity: { notes: { order } } } }, created_at: Math.floor(made) }), r = await w.site.fetch(new Request('https://x.test/api/razorpay', { method: 'POST', body, headers: { 'x-razorpay-event-id': event, 'x-razorpay-signature': createHmac('sha256', key).update(body).digest('hex') } })); return { http: r.status, ...await r.json() }; };
function start(env = {}, before = '') {
  const db = new DatabaseSync(':memory:'), store = { alarm: null }; db.exec(before);
  const sql = { exec(q, ...v) { const many = q.trim().split(';').filter((x) => x.trim()).length > 1; if (many) { db.exec(q); return { toArray: () => [] }; } const s = db.prepare(q), rows = s.all(...v.map((x) => (x === undefined ? null : x instanceof ArrayBuffer ? new Uint8Array(x) : x))); return { toArray: () => rows.map((r) => ({ ...r })) }; } };
  const transactionSync = (work) => { db.exec('SAVEPOINT t'); try { const r = work(); db.exec('RELEASE t'); return r; } catch (e) { db.exec('ROLLBACK TO t; RELEASE t'); throw e; } };
  const site = new SiteData({ storage: { sql, transactionSync, getAlarm: async () => store.alarm, setAlarm: async (t) => { store.alarm = t; } } }, { SETUP_CODE: 'SETUP-CODE-FOR-TESTS', ASSETS: { fetch: async () => new Response(PARTS) }, ...env });
  // One browser: it keeps its cookies.
  const visitor = (ip = '10.0.0.' + Math.floor(Math.random() * 250)) => { const jar = {}; const raw = async (method, path, body, headers = {}) => { const r = await site.fetch(new Request('https://x.test/api/' + path, { method, body: body && (typeof body === 'string' || body instanceof Uint8Array ? body : JSON.stringify(body)), headers: { origin: 'https://x.test', 'cf-connecting-ip': ip, cookie: Object.entries(jar).map(([k, v]) => `${k}=${v}`).join('; '), ...headers } })); for (const c of r.headers.getSetCookie()) { const [k, v] = c.split(';')[0].split('='); jar[k] = v; } return r; }, ask = async (...x) => { const r = await raw(...x), d = await r.json(); return { http: r.status, ...d }; }; ask.jar = jar; ask.raw = raw; return ask; };
  return { site, db, visitor, store, alarm: async () => { store.alarm = null; await site.alarm(); } };
}
const sixOther = (code) => String((+code + 1) % 1e6).padStart(6, '0'), third = (code) => String((+code + 2) % 1e6).padStart(6, '0');
const PHONE = '9812300001', E164 = '+91' + PHONE;

// ---- 1. Codes ----
{
  const { visitor } = start({ SMS_KEY: 'k', SMS_URL: 'https://sms/' }), a = visitor(), ask = () => a('POST', 'code', { phone: PHONE, role: 'customer' }), tryCode = (code) => a('POST', 'verify', { phone: PHONE, role: 'customer', code });
  let r = await ask(); assert.deepEqual([r.http, r.left, r.wait, r.shown], [200, 3, 30, undefined], 'the code never comes back in the answer');
  const n = sms.n; r = await ask(); assert.equal(sms.n, n, 'no second SMS within 30 seconds'); assert.equal(r.left, 3);
  const code = sms[E164];
  r = await tryCode(sixOther(code)); assert.deepEqual([r.http, r.code, r.left, r.error], [401, 'wrong', 2, 'Incorrect OTP. You have 2 attempts remaining.']);
  r = await tryCode(sixOther(code)); assert.equal(r.left, 2, 'the same wrong code sent again after a lost connection is not another attempt');
  r = await tryCode(third(code)); assert.equal(r.error, 'Incorrect OTP. You have 1 attempt remaining.');
  ahead += 31e3; r = await ask(); assert.equal(r.left, 1, 'a new code does not give new attempts'); assert.equal(sms.n, n + 1);
  r = await tryCode(sixOther(sms[E164])); assert.deepEqual([r.code, r.error], ['locked', 'Too many incorrect attempts. Please log in again.']);
  r = await tryCode(sms[E164]); assert.equal(r.code, 'locked', 'the right code is of no use after three wrong ones');
  r = await ask(); assert.equal(r.left, 3, 'a new sign-in starts over, with a new code');
  r = await tryCode(sms[E164]); assert.equal(r.http, 200); assert.equal(r.me.phone, PHONE);
  r = await tryCode(sms[E164]); assert.equal(r.code, 'expired', 'a code works once');
  ahead += 31 * 6e4; await ask(); ahead += 11 * 6e4; r = await tryCode(sms[E164]); assert.deepEqual([r.http, r.code], [410, 'expired']);
  sms.fail = true; ahead += 31 * 6e4; r = await ask(); assert.equal(r.http, 502); sms.fail = false;
  // guesses sent at the same moment
  ahead += 31 * 6e4; await ask(); const all = await Promise.all(['1', '2', '3', '4', '5', '6'].map((x) => tryCode(x.repeat(6)))); assert.equal(all.filter((x) => x.code === 'wrong').length, 2);
  let sent = 0; for (let i = 0; i < 8; i++) { ahead += 31e3; if ((await ask()).http === 200) sent++; } assert.ok(sent <= 4, 'few codes in half an hour');
}
// ---- 2. Without SMS a number is only typed, so it opens nothing on another device ----
const boss = async (w) => { const a = w.visitor(); const r = await a('POST', 'setup', { code: 'SETUP-CODE-FOR-TESTS', name: 'Boss', email: 'boss@x.in', phone: '9626700001', password: 'a long password' }); assert.equal(r.http, 200, r.error); return a; };
const enter = async (w, phone = PHONE, a = w.visitor()) => { const { shown } = await a('POST', 'code', { phone, role: 'customer' }), r = await a('POST', 'verify', { phone, role: 'customer', code: shown }); assert.equal(r.http, 200, r.error); a.me = r.me; return a; };
const ADDRESS = { id: 'addr-1', kind: 'home', name: 'Asha Raj', phone: PHONE, house: '4', street: 'Main Road', line: '4, Main Road', city: 'Kovilpatti', district: 'Thoothukudi', state: 'Tamil Nadu', pin: '628501', isDefault: true };
// A small JPEG, and the photos of a checkout: one of each vehicle and one of each old part.
const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 16, 74, 70, 73, 70, 0, 1, 1]), snap = (a, kind = 'part', body = JPEG, type = 'image/jpeg') => a('POST', 'photos?for=' + kind, body, { 'content-type': type });
const shoot = async (a, c) => { const photos = {}; for (const l of c.quote.lines) if (l.photos) { photos['v:' + l.vehicle.id] ||= (await snap(a, 'vehicle')).id; photos[l.key] = (await snap(a)).id; } return a('PATCH', 'shop/checkout/' + c.id, { photos }); };
const SWIFT = { type: 'car', make: 'Maruti Suzuki', model: 'Swift', year: 2022, gen: 'g', fuel: 'Petrol', engine: '', trans: 'MT', variant: '', generation: '' };
const shop = (n, owner) => ({ name: 'Shop ' + n, owner: 'O', kinds: ['parts'], groups: ['parts'], phone: '9876500000', opens: '09:00', closes: '20:00', days: ['Mon'], address: '1 Bazaar', city: 'Kovilpatti', state: 'Tamil Nadu', pin: '628501', point: { lat: 9.17, lng: 77.87 }, gst: '33AAAAA0000A1Z5', sellerId: owner });
const part = (n, more) => ({ name: 'Oil filter', brand: 'Bosch', partNo: 'P' + n, cat: 'filters', sub: 'Oil filters', price: 250, mrp: 300, stock: 5, rules: [], universal: true, shopId: 'shop-1', ...more });
async function world(env) {
  const w = start(env), b = await boss(w);
  const add = async (email) => (await b('POST', 'accounts', { name: 'Seller ' + email[0], email, phone: '', role: 'seller', password: 'seller password' })).account.id, s1 = await add('a@x.in'), s2 = await add('b@x.in');
  for (const [n, owner] of [[1, s1], [2, s2]]) assert.equal((await b('PUT', 'records/shops/shop-' + n, shop(n, owner))).http, 200);
  for (const [n, more] of [[1], [2, { price: null }], [3, { stock: null }], [4, { stock: 0 }], [5, { shopId: 'shop-2', price: 100 }], [6, { universal: false, rules: [{ k: 'bike|Hero|Splendor Plus' }] }]]) assert.equal((await b('PUT', 'records/products/sp-' + n, part(n, more))).http, 200);
  const seller = async (email) => { const a = w.visitor(); assert.equal((await a('POST', 'login', { email, password: 'seller password' })).http, 200); return a; };
  const stock = (n) => w.site.read('products', 'sp-' + n).stock;
  const cart = async (a, items, more = {}) => { await a('PUT', 'mine', { at: Date.now(), addresses: [ADDRESS], vehicles: [], cart: items.map(([n, qty]) => ({ key: `sp-${n}@`, id: 'sp-' + n, qty, vehicle: null })) }); return a('POST', 'shop/checkout', { source: 'cart', items: items.map(([n, qty]) => ({ offerId: 'sp-' + n, qty, vehicle: null })), ...more }); };
  return { ...w, b, s1: await seller('a@x.in'), s2: await seller('b@x.in'), stock, cart };
}
{
  const w = await world(), one = await enter(w), two = await enter(w);
  assert.notEqual(one.me.id, two.me.id, 'the same number on another device is another account'); assert.equal((await enter(w, PHONE, one)).me.id, one.me.id, 'and on the same device the same one');
  assert.equal((await w.visitor()('POST', 'code', { phone: '9626700001', role: 'admin' })).http, 503, 'a code is never shown for the admin');

  // ---- 3. Buying ----
  let c = await w.cart(one, [[1, 2], [5, 1]]); assert.equal(c.quote.total, 600); assert.equal(c.addressId, 'addr-1');
  const press = () => one('POST', `shop/checkout/${c.id}/order`, { payment: 'cod' }), all = await Promise.all([press(), press(), press()]); // three quick presses
  assert.equal(new Set(all.map((r) => r.order.id)).size, 1); assert.equal(w.site.list('orders').length, 1); assert.deepEqual([w.stock(1), w.stock(5)], [3, 4]);
  const id = all[0].order.id; let o = await one('GET', 'shop/orders/' + id); assert.deepEqual([o.status, o.total, o.parts.length, o.demo], ['placed', 600, 2, true]);
  assert.equal((await one('GET', 'data')).mine.cart.length, 0, 'the bought parts left the cart'); assert.equal((await one('GET', 'data')).notices.length, 1);
  assert.equal((await two('GET', 'shop/orders/' + id)).http, 404, 'nobody else can read it'); assert.equal((await two('POST', `shop/orders/${id}/cancel`, { reason: 'Ordered by mistake' })).http, 404);
  assert.equal((await w.b('GET', 'data')).orders.length, 1); const seen = (await w.s1('GET', 'data')).orders[0]; assert.deepEqual([seen.lines.length, seen.lines[0].productId, seen.unproven], [1, 'sp-1', true], 'a shop sees only its own part, and that nobody checked the number');
  assert.equal((await w.s1('POST', `shop/orders/${id}/move`, { status: 'Confirmed', shop: 'shop-2' })).http, 403); assert.equal((await one('POST', `shop/orders/${id}/move`, { status: 'Confirmed' })).http, 403);
  assert.equal((await w.s1('POST', `shop/orders/${id}/move`, { status: 'Delivered', shop: 'shop-1' })).http, 409, 'no step is skipped');
  assert.equal((await w.s1('POST', `shop/orders/${id}/move`, { status: 'Confirmed', shop: 'shop-1', day: '2027-01-02' })).http, 200);
  o = await one('GET', 'shop/orders/' + id); assert.deepEqual(o.parts.map((p) => p.status), ['accepted', 'placed']); assert.deepEqual([o.status, o.parts[0].expected], ['placed', '2027-01-02']);
  assert.match((await one('GET', `shop/invoices/${encodeURIComponent(o.parts[0].ref)}`)).html, /33AAAAA0000A1Z5/); assert.equal((await two('GET', `shop/invoices/${encodeURIComponent(o.parts[0].ref)}`)).http, 404);
  o = await one('POST', `shop/orders/${id}/cancel`, { reason: 'Ordered by mistake', parts: [o.parts[1].ref] }); assert.deepEqual([o.status, o.total, w.stock(5), w.stock(1)], ['accepted', 500, 5, 3], 'one part cancelled, the other goes on');
  assert.equal((await one('POST', `shop/orders/${id}/cancel`, { reason: 'Ordered by mistake' })).http, 200); assert.equal((await one('POST', `shop/orders/${id}/cancel`, { reason: 'Ordered by mistake' })).http, 409); assert.equal(w.stock(1), 5, 'stock goes back once');
  assert.equal((await one('POST', `shop/orders/${id}/cancel`, { reason: 'nonsense' })).http, 422);

  // ---- 4. What cannot be bought ----
  for (const [n, why] of [[2, /price/], [3, /stock/], [4, /Out of stock/], [6, /vehicle/]]) { const x = await w.cart(one, [[n, 1]]); assert.match(x.quote.lines[0].problem, why); assert.equal((await one('POST', `shop/checkout/${x.id}/order`, { payment: 'cod' })).http, 409); }
  const bike = await one('POST', 'shop/checkout', { items: [{ offerId: 'sp-6', qty: 1, vehicle: SWIFT }] }); assert.match(bike.quote.lines[0].problem, /Not compatible/);
  c = await w.cart(one, [[1, 9]]); assert.match(c.quote.lines[0].problem, /Only 5 left/);
  c = await one('POST', 'shop/checkout', { items: [{ offerId: 'sp-1', qty: 3 }, { offerId: 'sp-1', qty: 3 }] }); assert.match(c.quote.lines[1].problem, /Only 5 left/, 'the same part twice counts together');
  c = await one('POST', 'shop/checkout', { items: [{ offerId: 'sp-1', qty: 1, price: 1 }], total: 1, order: { id: 'x' }, accountId: 'x' }); assert.equal(c.quote.total, 250, 'a price from outside is ignored'); assert.equal(c.order, null);
  assert.equal((await one('POST', `shop/checkout/${c.id}/order`, { payment: 'online' })).http, 409, 'no payment that is not switched on');
  // a price that changes on the payment page is asked again, and a shop that edits its price does not bring sold parts back
  c = await w.cart(one, [[1, 1]]); await w.b('PUT', 'records/products/sp-1', part(1, { price: 260, was: 5 })); let late = await one('POST', `shop/checkout/${c.id}/order`, { payment: 'cod', total: 250 }); assert.deepEqual([late.http, late.code], [409, 'price_changed']);
  late = await one('POST', `shop/checkout/${c.id}/order`, { payment: 'cod', total: 260 }); assert.equal(late.http, 200); assert.equal(w.stock(1), 4);
  await w.b('PUT', 'records/products/sp-1', part(1, { price: 250, was: 5 })); assert.equal(w.stock(1), 4, 'an old stock count is not written back'); await w.b('PUT', 'records/products/sp-1', part(1, { stock: 9, was: 5 })); assert.equal(w.stock(1), 9, 'a new count is');
  // the last one goes to one of two
  w.site.write('products', { ...w.site.read('products', 'sp-1'), stock: 1 }); const [x, y] = [await w.cart(one, [[1, 1]]), await w.cart(two, [[1, 1]])], both = await Promise.all([one('POST', `shop/checkout/${x.id}/order`, { payment: 'cod' }), two('POST', `shop/checkout/${y.id}/order`, { payment: 'cod' })]);
  assert.deepEqual(both.map((r) => r.http).sort(), [200, 409]); assert.equal(w.stock(1), 0);
  // someone waits for it, and hears once when it is back
  await two('POST', 'reports', { kind: 'back', ref: 'sp-1', label: 'Oil filter', reason: 'Tell me', text: 'Call 9812300001' }); const before = (await two('GET', 'data')).notices.length;
  for (const stock of [0, 4, 0, 6]) await w.b('PUT', 'records/products/sp-1', part(1, { stock })); assert.equal((await two('GET', 'data')).notices.length, before + 1);
  // someone waits for a catalogue part that nobody sells: pressed twice is one wait, any shop that starts selling it ends it, and a shop without a price hears that a customer waits
  const waits = () => w.site.all("SELECT body FROM records WHERE store = 'reports'").map((r) => JSON.parse(r.body)).filter((r) => r.kind === 'back'), wait = (ref) => two('POST', 'reports', { kind: 'back', ref, label: 'x', reason: 'x', text: 'Tell me' }), told = async (a) => (await a('GET', 'data')).notices.map((n) => n.text);
  await wait('cat-9'); await wait('cat-9'); assert.equal(waits().filter((r) => r.ref === 'cat-9').length, 1);
  await w.b('PUT', 'records/products/sp-90', part(90, { from: 'cat-9', price: null })); assert.ok(!(await told(two)).some((t) => t.includes('P90'))); await w.b('PUT', 'records/products/sp-91', part(90, { from: 'cat-9', shopId: 'shop-2' }));
  assert.equal((await told(two)).filter((t) => t === 'You can buy Oil filter P90 now').length, 1); assert.equal(waits().filter((r) => r.ref === 'cat-9').length, 0);
  await wait('sp-90'); assert.ok((await told(w.s1)).some((t) => t.startsWith('A customer waits for Oil filter P90. Add a price and stock')));
  // a visitor without an account asks a shop for a visit: that shop reads it, nobody else, and an unknown reader gets nothing
  const ask = (id, to) => w.visitor()('PUT', 'records/notices/' + id, { to, text: 'Visit request for Shop 1: Oil change. Asha, 9812300001', link: 'https://bad.example' }), owner = w.site.read('shops', 'shop-1').sellerId, heard = (to) => w.site.all("SELECT body FROM records WHERE store = 'notices'").map((r) => JSON.parse(r.body)).filter((n) => n.to === to && n.text.startsWith('Visit request'));
  const asked = await ask('note-visit1', owner); assert.equal(asked.http, 200, asked.error); assert.deepEqual(heard(owner).map((n) => n.link), ['/seller']); assert.equal((await ask('note-visit2', one.me.id)).http, 404); assert.equal(heard(one.me.id).length, 0);
  // the roadside, without a house number, and addresses that lead nowhere
  const road = { id: 'addr-2', kind: 'roadside', name: 'Asha Raj', phone: PHONE, line: 'NH44', city: '', state: '', pin: '', point: { lat: 9.2, lng: 77.86 }, details: { handover: 'call' } }, order = async (address) => { await one('PUT', 'mine', { at: Date.now(), addresses: [address] }); const k = await one('POST', 'shop/checkout', { items: [{ offerId: 'sp-1', qty: 1 }], addressId: address.id }); return one('POST', `shop/checkout/${k.id}/order`, { payment: 'cod' }); };
  const r = await order(road); assert.equal(r.http, 200, r.error); assert.deepEqual(w.site.read('orders', r.order.id).address.point, road.point);
  for (const bad of [{ ...road, point: { lat: 13.08, lng: 80.27 } }, { ...ADDRESS, phone: '12' }, { ...ADDRESS, pin: '600001' }, { ...ADDRESS, city: '' }]) assert.ok((await order(bad)).http >= 400);
  // a review needs a delivered part, once
  const done = r.order.id; assert.equal((await one('POST', 'shop/reviews', { itemId: done + ':0', stars: 5 })).http, 409);
  for (const status of ['Confirmed', 'Processing', 'Packed', 'Shipped', 'Out for delivery', 'Delivered']) assert.equal((await w.s1('POST', `shop/orders/${done}/move`, { status, shop: 'shop-1' })).http, 200);
  assert.equal((await one('POST', `shop/orders/${done}/cancel`, { reason: 'Ordered by mistake' })).http, 409); assert.equal((await one('POST', 'shop/reviews', { itemId: done + ':0', stars: 5 })).http, 200); assert.equal((await one('POST', 'shop/reviews', { itemId: done + ':0', stars: 5 })).http, 409);
  assert.equal((await w.visitor()('GET', 'data')).reviews[0].accountId, undefined); assert.equal((await w.visitor()('GET', 'data')).orders, undefined);
}
// ---- 5. Online payment ----
{
  const env = { RAZORPAY_KEY_ID: 'rzp_test_1', RAZORPAY_KEY_SECRET: SECRET, RAZORPAY_WEBHOOK_SECRET: 'hook' }, w = await world(env), a = await enter(w); assert.equal((await a('GET', 'data')).pay, 'test');
  const buy = async (n = 1) => { const c = await w.cart(a, [[1, n]]), r = await a('POST', `shop/checkout/${c.id}/order`, { payment: 'online' }); assert.equal(r.http, 200, r.error); return r; }, now = async (id) => a('GET', 'shop/orders/' + id), money = (id) => a('GET', `shop/orders/${id}/payment`);
  let r = await buy(); const id = r.order.id; assert.deepEqual([r.pay.amount, w.stock(1), (await now(id)).status], [25000, 4, 'payment_pending']); assert.equal((await w.b('GET', 'data')).orders.length, 0, 'nobody packs an unpaid order');
  assert.equal((await a('POST', `shop/orders/${id}/paid`, { razorpay_order_id: r.pay.orderId, razorpay_payment_id: 'pay_x', razorpay_signature: 'a'.repeat(64) })).http, 400, 'a made-up answer is refused');
  const forged = { id: 'pay_none' }; assert.equal((await a('POST', `shop/orders/${id}/paid`, { razorpay_order_id: r.pay.orderId, razorpay_payment_id: forged.id, razorpay_signature: createHmac('sha256', SECRET).update(`${r.pay.orderId}|${forged.id}`).digest('hex') })).http, 409, 'and one that Razorpay does not know');
  pay(r.pay, { status: 'failed', error_description: 'The bank said no' }); assert.deepEqual([(await money(id)).status, (await money(id)).reason], ['failed', 'The bank said no']);
  assert.equal((await a('POST', `shop/orders/${id}/pay`)).orderId, r.pay.orderId, 'another try uses the same Razorpay order');
  const good = pay(r.pay, { status: 'authorized' }), two = await Promise.all([a('POST', `shop/orders/${id}/paid`, good), a('POST', `shop/orders/${id}/paid`, good)]); assert.deepEqual(two.map((x) => x.status), ['placed', 'placed']); assert.equal((await now(id)).log.filter((e) => e.status === 'placed').length, 1);
  assert.equal((await a('GET', 'data')).mine.cart.length, 0); assert.equal((await w.s1('GET', 'data')).orders.length, 1);
  pay(r.pay); await hook(w, id);
  let o = await now(id); assert.deepEqual([o.status, o.refunds.length, o.refunds[0].amount, o.refunds[0].status], ['placed', 1, 250, 'processing'], 'paid twice goes back');
  assert.equal((await w.visitor()('POST', 'razorpay', { payload: {} })).http, 401);
  o = await a('POST', `shop/orders/${id}/cancel`, { reason: 'Ordered by mistake' }); assert.deepEqual([o.status, o.refunds.length, w.stock(1)], ['cancelled', 2, 5]); assert.equal(o.refunds[1].status, 'processing', 'not “paid back” before Razorpay says so');
  for (const x of Object.values(rzp.refunds)) x.status = 'processed'; await w.alarm(); assert.deepEqual((await now(id)).refunds.map((x) => x.status), ['processed', 'processed']); assert.equal(Object.keys(rzp.refunds).length, 2);
  // never paid: closed after 15 minutes, the parts are on sale again, and late money goes back
  r = await buy(2); assert.equal(w.stock(1), 3); ahead += 16 * 6e4; await w.alarm(); assert.deepEqual([(await now(r.order.id)).status, w.stock(1), (await money(r.order.id)).status], ['cancelled', 5, 'cancelled']);
  pay(r.pay); await w.site.wake(1); w.site.write('orders', { ...w.site.read('orders', r.order.id) }); assert.equal((await a('POST', `shop/orders/${r.order.id}/pay`)).http, 409);
  await hook(w, r.order.id); assert.equal((await now(r.order.id)).refunds.length, 1);
  // Razorpay's messages: an old one and one that came before do nothing, a wrong signature is refused, and one that could not be handled may come again
  r = await buy(); pay(r.pay); const stay = async () => (await w.b('GET', 'data')).orders.some((x) => x.id === r.order.id), day = 86400;
  assert.equal((await hook(w, r.order.id, { key: 'wrong' })).http, 401); assert.deepEqual(await hook(w, r.order.id, { made: Date.now() / 1000 - 2 * day }), { http: 200, ignored: 'too old' }); assert.equal((await hook(w, r.order.id, { made: NaN })).ignored, 'too old'); assert.equal(await stay(), false);
  rzp.down = true; const when = Date.now() / 1000 - 3600; assert.equal((await hook(w, r.order.id, { event: 'evt_A', made: when })).http, 503); rzp.down = false; assert.deepEqual(await hook(w, r.order.id, { event: 'evt_A', made: when }), { http: 200 }, 'an hour late is still in time'); assert.equal(await stay(), true);
  assert.equal((await hook(w, r.order.id, { event: 'evt_A' })).ignored, 'seen before', 'the same event'); assert.equal((await hook(w, r.order.id, { event: 'evt_B', made: when })).ignored, 'seen before', 'the same text under another number');
  // cash instead, a wrong amount, and Razorpay not answering
  r = await buy(); assert.equal((await a('POST', `shop/orders/${r.order.id}/cash`)).payment, 'cod'); assert.equal((await now(r.order.id)).status, 'placed');
  r = await buy(); const cheap = pay({ ...r.pay, amount: 100 }); assert.equal((await a('POST', `shop/orders/${r.order.id}/paid`, cheap)).http, 409); assert.equal((await now(r.order.id)).status, 'payment_pending');
  rzp.down = true; const c = await w.cart(a, [[1, 1]]); let fail = await a('POST', `shop/checkout/${c.id}/order`, { payment: 'online' }); assert.equal(fail.http, 503); rzp.down = false; const again = await a('POST', `shop/checkout/${c.id}/order`, { payment: 'online' }); assert.equal(again.http, 200); assert.equal(w.site.list('orders').filter((x) => x.checkout === c.id).length, 1, 'trying again does not make a second order');
  // test keys and real orders never mix
  await w.b('PUT', 'records/settings/site', { open: true }); assert.equal((await a('GET', 'data')).pay, '');
  const { payMode } = await import('../worker/pay.js'), live = { RAZORPAY_KEY_ID: 'rzp_live_1', RAZORPAY_KEY_SECRET: 's' }; assert.deepEqual([payMode(live, true), payMode(live, false), payMode({ ...live, RAZORPAY_LIVE_APPROVED: 'yes' }, true), payMode({ ...live, RAZORPAY_LIVE_APPROVED: 'yes' }, false)], ['', '', 'live', '']);
}
// ---- 6. Sparefixer's own stock: no other shop, no place on the map ----
{
  const w = await world(), a = await enter(w), house = { ...shop(9, w.b.me?.id), name: 'Sparefixer', point: null, house: true, pickup: true, deliveryDays: 2 };
  assert.equal((await w.s1('PUT', 'records/shops/shop-8', { ...house, sellerId: undefined })).http, 400, 'only the admin sells without a place on the map');
  let r = await w.b('PUT', 'records/shops/shop-9', { ...house, sellerId: undefined }); assert.equal(r.http, 200, r.error); assert.deepEqual([r.item.house, r.item.point, r.item.pickup, r.item.deliveryDays, r.item.delivers], [true, null, true, 2, true]);
  assert.equal((await w.s1('PUT', 'records/shops/shop-1', { ...shop(1), house: true })).item.house, undefined, 'a seller cannot pass for Sparefixer');
  // a whole price list in one request: what is wrong is named, the rest is saved, and nobody fills another shop
  const many = [20, 21, 22].map((n) => ({ ...part(n, { shopId: 'shop-9', price: 90 }), id: 'sp-' + n }));
  r = await w.b('POST', 'records/products', { items: [...many, { ...many[0], id: 'sp-23', price: -5 }, null] }); assert.deepEqual([r.http, r.saved.length, r.bad.length, r.bad[0].id], [200, 3, 2, 'sp-23']); assert.ok(!w.site.read('products', 'sp-23'));
  r = await w.s1('POST', 'records/products', { items: many }); assert.deepEqual([r.saved.length, r.bad.length], [0, 3]); assert.equal((await a('POST', 'records/products', { items: many })).saved?.length || 0, 0); assert.equal((await w.visitor()('POST', 'records/products', { items: many })).http, 401);
  assert.equal(w.site.read('products', 'sp-20').sellerId, w.site.read('shops', 'shop-9').sellerId);

  // picked up at the shop: another way, no delivery charge, no other steps
  await w.b('PUT', 'records/settings/site', { deliveryFee: '40', returnDays: '7' });
  let c = await w.cart(a, [[20, 2]]); assert.deepEqual([c.quote.total, c.quote.shops[0].canPickup, !!c.quote.shops[0].expected], [220, true, true]);
  c = await a('PATCH', 'shop/checkout/' + c.id, { methods: { 'shop-9': 'pickup' } }); assert.deepEqual([c.quote.total, c.quote.shops[0].method], [180, 'pickup']);
  let id = (await a('POST', `shop/checkout/${c.id}/order`, { payment: 'cod' })).order.id; const now = () => a('GET', 'shop/orders/' + id), step = (status, more) => w.b('POST', `shop/orders/${id}/move`, { status, shop: 'shop-9', ...more });
  assert.deepEqual([(await now()).total, w.stock(20)], [180, 3]);
  for (const s of ['Confirmed', 'Processing', 'Packed']) assert.equal((await step(s)).http, 200); assert.equal((await step('Shipped')).http, 409, 'nothing is shipped that is picked up'); assert.equal((await step('Ready for pickup')).http, 200);
  let o = await now(); assert.deepEqual([o.parts[0].status, o.parts[0].canCancel, o.parts[0].returnUntil], ['ready_for_pickup', true, null]); assert.equal((await step('Delivered')).http, 200);

  // the invoice opens as a page for the customer, the shop and the admin, and for nobody else
  const page = async (who, ref) => { const x = await who.raw('GET', 'bill/' + encodeURIComponent(ref)); return [x.status, x.headers.get('content-type'), await x.text()]; }, ref = id + ':shop-9';
  let [http, type, html] = await page(a, ref); assert.equal(http, 200); assert.match(type, /text\/html/); assert.ok(html.includes('Sparefixer') && html.includes('180.00') && html.includes('Test order'));
  assert.equal((await page(await enter(w), ref))[0], 404); assert.equal((await page(w.s1, ref))[0], 404); assert.equal((await page(w.b, ref))[0], 200); assert.equal((await page(w.visitor(), ref))[0], 404);

  // ---- 7. Returns ----
  const back = (body) => a('POST', 'shop/returns', { itemId: `${id}:0`, qty: 1, reason: 'It is damaged or broken', details: 'Cracked', want: 'refund', ...body }), answer = (rid, body, who = w.b) => who('POST', `shop/orders/${id}/return`, { id: rid, ...body });
  assert.equal((await back({ reason: 'made up' })).http, 422); assert.equal((await back({ qty: 3 })).http, 409, 'no more than was bought'); assert.equal((await (await enter(w))('POST', 'shop/returns', { itemId: `${id}:0`, qty: 1, reason: 'It is damaged or broken', details: 'x' })).http, 404);
  o = await back(); assert.deepEqual([o.http, o.returns.length, o.returns[0].status, o.parts[0].items[0].returned], [200, 1, 'requested', 1]); const one = o.returns[0].id;
  assert.equal((await answer(one, { status: 'refunded', reference: 'x' })).http, 409, 'no money before the part is back'); assert.equal((await answer(one, { status: 'approved' }, w.s1)).http, 403); assert.equal((await answer(one, { status: 'approved' }, a)).http, 403);
  assert.equal((await answer(one, { status: 'approved', note: 'Bring it' })).http, 200); assert.equal((await answer(one, { status: 'received', again: true })).http, 200); assert.equal(w.stock(20), 4, 'it can be sold again');
  assert.deepEqual([(await now()).refunds.length, (await answer(one, { status: 'refunded' })).http], [0, 422], 'a cash refund needs to say how it was paid'); assert.equal((await answer(one, { status: 'refunded', reference: 'UPI 4411' })).http, 200);
  o = await now(); assert.deepEqual([o.returns[0].status, o.refunds[0].amount, o.refunds[0].status, o.refunds[0].how, o.refunds[0].reference], ['refunded', 90, 'processed', 'hand', 'UPI 4411']); assert.equal((await answer(one, { status: 'refunded', reference: 'again' })).http, 409, 'paid back once');
  const first = id;
  // the other piece: taken back by the customer, asked again, refused, then replaced
  o = await back({ want: 'replacement' }); const two = o.returns[1].id; o = await a('POST', `shop/returns/${two}/cancel`); assert.equal(o.returns[1].status, 'cancelled'); assert.equal((await answer(two, { status: 'approved' })).http, 409);
  let n = (await back()).returns[2].id; assert.equal((await answer(n, { status: 'rejected' })).http, 422, 'a refusal says why'); assert.equal((await answer(n, { status: 'rejected', note: 'It was used' })).http, 200);
  n = (await back({ want: 'replacement' })).returns[3].id; for (const s of ['approved', 'received']) await answer(n, { status: s }); assert.equal(w.stock(20), 4, 'a broken part does not go on sale again'); assert.equal((await answer(n, { status: 'replaced', note: 'By bus' })).http, 200); assert.equal(w.stock(20), 3);

  // sent with a courier: the customer sees with whom, and a link that is none is refused
  const b2 = await enter(w, '9812300077'); c = await w.cart(b2, [[21, 1]]); id = (await b2('POST', `shop/checkout/${c.id}/order`, { payment: 'cod' })).order.id;
  for (const s of ['Confirmed', 'Processing', 'Packed']) await step(s); assert.equal((await step('Shipped', { courier: 'DTDC', trackingUrl: 'javascript:alert(1)' })).http, 422); assert.equal((await step('Shipped', { courier: 'DTDC', trackingNo: 'D77', trackingUrl: 'https://dtdc.in/D77' })).http, 200);
  o = await b2('GET', 'shop/orders/' + id); assert.deepEqual([o.parts[0].courier, o.parts[0].trackingNo, o.parts[0].trackingUrl, o.parts[0].canCancel], ['DTDC', 'D77', 'https://dtdc.in/D77', false]);
  id = first; ahead += 8 * 864e5; assert.equal((await now()).parts[0].returnUntil, null); assert.equal((await back()).http, 409, 'the days are over');
}
// ---- 8. A return that was paid online goes back through Razorpay, and by hand only when Razorpay cannot ----
{
  const w = await world({ RAZORPAY_KEY_ID: 'rzp_test_1', RAZORPAY_KEY_SECRET: SECRET }), a = await enter(w); await w.b('PUT', 'records/settings/site', { returnDays: '7' });
  const c = await w.cart(a, [[1, 2]]), r = await a('POST', `shop/checkout/${c.id}/order`, { payment: 'online' }), id = r.order.id; assert.equal((await a('POST', `shop/orders/${id}/paid`, pay(r.pay))).http, 200);
  for (const status of ['Confirmed', 'Processing', 'Packed', 'Shipped', 'Out for delivery', 'Delivered']) assert.equal((await w.s1('POST', `shop/orders/${id}/move`, { status, shop: 'shop-1' })).http, 200);
  const ask = async () => (await a('POST', 'shop/returns', { itemId: `${id}:0`, qty: 1, reason: 'It does not work', details: 'Dead', want: 'refund' })).returns.at(-1).id, answer = (rid, status) => w.s1('POST', `shop/orders/${id}/return`, { id: rid, status, note: 'ok' }), now = () => a('GET', 'shop/orders/' + id), old = new Set(Object.keys(rzp.refunds));
  let rid = await ask(); await answer(rid, 'approved'); assert.equal((await answer(rid, 'received')).http, 200); let o = await now(); assert.deepEqual([o.returns[0].status, o.refunds[0].amount, o.refunds[0].status], ['received', 250, 'processing'], 'not “paid back” before Razorpay says so');
  assert.equal((await answer(rid, 'refunded')).http, 409, 'and not a second time');
  const fresh = Object.keys(rzp.refunds).filter((k) => !old.has(k)); assert.equal(fresh.length, 1); rzp.refunds[fresh[0]].status = 'processed'; await w.alarm(); assert.equal((await now()).returns[0].status, 'refunded');
  rid = await ask(); await answer(rid, 'approved'); await answer(rid, 'received'); const last = Object.keys(rzp.refunds).filter((k) => !old.has(k) && k !== fresh[0]); rzp.refunds[last[0]].status = 'failed'; await w.alarm(); o = await now(); assert.equal(o.refunds[1].status, 'failed');
  const hand = (who, body) => who('POST', `shop/orders/${id}/repaid`, { refund: o.refunds[1].id, reference: 'UPI 99', ...body }); assert.equal((await hand(w.s1)).http, 403); assert.equal((await hand(w.b, { reference: '' })).http, 422); assert.equal((await hand(w.b, { refund: o.refunds[0].id })).http, 409); assert.equal((await hand(w.b)).http, 200);
  o = await now(); assert.deepEqual([o.refunds[1].status, o.refunds[1].reference, o.returns[1].status], ['processed', 'UPI 99', 'refunded']); const seen = (await w.s1('GET', 'data')).orders[0]; assert.deepEqual([seen.paid, seen.refunds.length, seen.refunds.some((x) => x.payment)], [true, 2, false], 'the shop sees its refunds, not the payment');
}
// ---- 9. A part that no shop has listed: ordered without a price, which the admin sets when confirming ----
{
  const w = await world({ RAZORPAY_KEY_ID: 'rzp_test_1', RAZORPAY_KEY_SECRET: SECRET }), a = await enter(w), p = JSON.parse(PARTS).items.find((x) => x.partNo === '53200M54T00');
  await w.b('PUT', 'records/settings/site', { deliveryFee: '40' }); const { finishVehicle, nextQuestion, plain } = await import('../src/services/fitment.js'), model = JSON.parse(readFileSync(new URL('../public/data/vehicles.json', import.meta.url))).car['Maruti Suzuki'].find((x) => x.m === 'Swift');
  const car = finishVehicle('car', 'Maruti Suzuki', model, nextQuestion(model, 'car', { year: 2022, fuel: 'Petrol', trans: 'MT' }).values), swift = plain(car);
  const start = async (items) => { await a('PUT', 'mine', { at: Date.now(), addresses: [ADDRESS], vehicles: [car], cart: items.map((i) => ({ key: i.offerId, id: i.offerId, qty: i.qty, vehicle: i.vehicle })) }); return a('POST', 'shop/checkout', { source: 'cart', items }); };
  let c = await start([{ offerId: p.id, qty: 2, vehicle: swift, price: 1, name: 'x' }, { offerId: 'sp-1', qty: 1, vehicle: null }]); assert.equal(c.http, 200, c.error);
  assert.deepEqual([c.quote.open, c.quote.total, c.quote.lines[0].problem, c.quote.lines[0].price, c.quote.lines[0].name, c.quote.lines[0].mrp], [1, 290, '', null, p.name, p.mrp], 'name and MRP are the server’s own, and there is no price yet');
  const place = (payment) => a('POST', `shop/checkout/${c.id}/order`, { payment, checked: true, total: 290 }); assert.equal((await place('online')).http, 409, 'nobody pays online for an open price');
  let r = await place('cod'); assert.deepEqual([r.http, r.code], [422, 'photos'], 'no order without the photos'); await shoot(a, c); r = await place('cod'); assert.equal(r.http, 200, r.error); const id = r.order.id, now = () => a('GET', 'shop/orders/' + id), move = (who, body) => who('POST', `shop/orders/${id}/move`, body); let o = await now();
  assert.deepEqual([o.open, o.total, o.parts[0].shop.name, o.parts[0].items[0].price, w.stock(1)], [1, 290, 'Sparefixer', null, 4]); assert.ok((await w.b('GET', 'data')).notices.some((n) => n.text.includes(id) && n.link === '/admin/orders'), 'the admin hears of it');
  const seen = (await w.s1('GET', 'data')).orders[0]; assert.equal(seen.lines.length, 1, 'a shop sees only its own part');
  assert.equal((await move(w.b, { status: 'Confirmed', shop: 'sparefixer' })).http, 422, 'not without a price'); assert.equal((await move(w.b, { status: 'Confirmed', shop: 'sparefixer', prices: { 0: -5 } })).http, 422); assert.equal((await move(w.s1, { status: 'Confirmed', shop: 'sparefixer', prices: { 0: 5 } })).http, 403); assert.equal((await move(a, { status: 'Confirmed', shop: 'sparefixer', prices: { 0: 5 } })).http, 403);
  r = await move(w.b, { status: 'Confirmed', shop: 'sparefixer', prices: { 0: 1500, 1: 1 }, supplier: 'Raja Auto' }); assert.equal(r.http, 200, r.error);
  o = await now(); assert.deepEqual([o.open, o.total, o.parts[0].items[0].total, o.parts[1].items[0].price, o.parts[0].status], [0, 3290, 3000, 250, 'accepted'], 'a price that is known already is not changed'); assert.ok(!JSON.stringify(o).includes('Raja')); assert.equal((await w.s1('GET', 'data')).orders[0].supplier, undefined);
  assert.ok((await a('GET', 'data')).notices.some((n) => n.text.includes('₹1500') && n.text.includes('₹3290')), 'the customer reads the price');
  assert.match(await (await a.raw('GET', 'bill/' + encodeURIComponent(id + ':sparefixer'))).text(), /3,000\.00/);
  o = await a('POST', `shop/orders/${id}/cancel`, { reason: 'Ordered by mistake', parts: [id + ':sparefixer'] }); assert.deepEqual([o.http, o.total, o.parts[0].status], [200, 290, 'cancelled'], 'and can still say no');
  // a kind of part, for a vehicle no maker's list covers: no number to match, and never for a vehicle that does not use it
  const audi = finishVehicle('car', 'Audi', { m: 'e-tron Sportback', ev: 1, g: [['e-tron Sportback', 2020, 2026, '']] }, { year: 2024, gen: 'e-tron Sportback', fuel: 'Electric' }), kind = async (offerId) => { await a('PUT', 'mine', { at: Date.now(), addresses: [ADDRESS], vehicles: [car, audi], cart: [] }); return a('POST', 'shop/checkout', { source: 'now', items: [{ offerId, qty: 1, vehicle: plain(audi) }] }); };
  assert.match((await kind('type-oil-filters')).quote.lines[0].problem, /Not compatible/); c = await kind('type-brake-pads'); assert.deepEqual([c.quote.lines[0].problem, c.quote.lines[0].name, c.quote.open], ['', 'Brake pads', 1]);
  c = await a('PATCH', 'shop/checkout/' + c.id, { addressId: ADDRESS.id }); await shoot(a, c); r = await a('POST', `shop/checkout/${c.id}/order`, { payment: 'cod' }); assert.equal(r.http, 200, r.error);
  // the wrong vehicle, a part the admin has hidden, and a number that does not exist
  const problem = async (offerId, vehicle) => (await start([{ offerId, qty: 1, vehicle }])).quote.lines[0].problem; assert.match(await problem(p.id, { ...swift, model: 'Alto K10' }), /Not compatible/); assert.equal(await problem('nothing', swift), 'This part is no longer sold');
  await w.b('PUT', 'records/overrides/part:' + p.id, { fields: {}, hidden: true }); assert.equal(await problem(p.id, swift), 'This part is no longer sold');
}
// ---- 10. Photos of an order, declining and cancelling, delivery boys, users, addresses and questions ----
{
  const w = await world(), a = await enter(w), other = await enter(w), rule = (n, more) => part(n, { universal: false, rules: [{ k: 'car|Maruti Suzuki|Swift' }], ...more });
  for (const [n, more] of [[30], [31, { shopId: 'shop-2' }]]) assert.equal((await w.b('PUT', 'records/products/sp-' + n, rule(n, more))).http, 200);
  const list = async (...ids) => { await a('PUT', 'mine', { at: Date.now(), addresses: [ADDRESS], cart: [] }); return a('POST', 'shop/checkout', { source: 'now', items: ids.map((n) => ({ offerId: 'sp-' + n, qty: 1, vehicle: SWIFT })) }); }, order = (c) => a('POST', `shop/checkout/${c.id}/order`, { payment: 'cod', checked: true });
  let c = await list(30, 31); assert.deepEqual(c.quote.lines.map((l) => l.photos), [true, true]); const [l1, l2] = c.quote.lines, car = 'v:' + l1.vehicle.id;
  // only real photos, only from someone signed in, and never someone else's
  assert.equal((await snap(w.visitor())).http, 401); assert.equal((await snap(a, 'selfie')).http, 403); assert.equal((await a('POST', 'photos', JPEG, { 'content-type': 'image/jpeg' })).http, 403);
  for (const [body, type] of [[new Uint8Array([60, 115, 118, 103]), 'image/png'], [JPEG, 'image/gif'], [JPEG, 'image/webp'], ['', 'image/jpeg']]) assert.equal((await snap(a, 'part', body, type)).http, 400);
  const v = (await snap(a, 'vehicle')).id, p1 = (await snap(a)).id, p2 = (await snap(a)).id, theirs = (await snap(other)).id, put = (photos) => a('PATCH', 'shop/checkout/' + c.id, { photos });
  for (const photos of [{}, { [car]: v }, { [car]: v, [l1.key]: p1 }, { [car]: v, [l1.key]: p1, [l2.key]: theirs }, { [car]: v, [l1.key]: p1, [l2.key]: 'web-' + '0'.repeat(24) }]) { await put(photos); assert.equal((await order(c)).code, 'photos'); } assert.equal(w.site.list('orders').length, 0); assert.equal(w.stock(30), 5, 'a refused order takes nothing out of stock');
  await put({ [car]: v, [l1.key]: p1, [l2.key]: p2 }); let r = await order(c); assert.equal(r.http, 200, r.error); const id = r.order.id;
  const sees = async (who, photo) => (await who.raw('GET', 'photos/' + photo)).status; assert.deepEqual(await Promise.all([a, w.b, w.s1, w.s2, other, w.visitor()].map((who) => sees(who, p1))), [200, 200, 200, 404, 404, 404], 'the customer, the admin and the shop of that part'); assert.equal(await sees(w.s2, v), 200, 'both shops see the vehicle'); assert.equal((await a.raw('GET', 'photos/' + p1)).headers.get('cache-control'), 'private, no-store');
  assert.deepEqual((await w.s1('GET', 'data')).orders[0].lines.map((l) => [l.photos, l.car.model]), [[{ vehicle: v, part: p1 }, 'Swift']]); assert.equal(w.site.one('SELECT order_id FROM order_photos WHERE photo = ?', p1).order_id, id);
  // photos of an order that was never placed go after three days, the others stay
  ahead += 4 * 864e5; await snap(await enter(w)); assert.deepEqual([await sees(w.b, theirs), await sees(w.b, p1)], [404, 200]);
  // Declined and Cancelled are two things, both at once and without a reason. The stock comes back once.
  const move = (who, status, shop, more) => who('POST', `shop/orders/${id}/move`, { status, shop, ...more }), now = async () => a('GET', 'shop/orders/' + id); assert.deepEqual([w.stock(30), w.stock(31)], [4, 4]);
  assert.equal((await move(a, 'Declined')).http, 403); assert.equal((await move(w.s2, 'Declined', 'shop-2')).http, 200); let o = await now(); assert.deepEqual([o.status, o.parts.map((x) => x.status), w.stock(31), o.total], ['placed', ['placed', 'declined'], 5, 250]);
  assert.equal((await move(w.s2, 'Declined', 'shop-2')).http, 409); assert.equal((await move(w.s2, 'Confirmed', 'shop-2')).http, 409); assert.equal((await move(w.s1, 'Confirmed', 'shop-1')).http, 200); assert.equal((await move(w.b, 'Declined', 'shop-1')).http, 409, 'only a new order can be declined');
  // delivery boys: the admin's own list, one is given a delivery, and the customer sees who comes
  const kumar = { name: 'Kumar', phone: '+91 98765 11111', areas: 'Kovilpatti', available: true }, boy = (who, more) => who('PUT', 'records/riders/rider-1', { ...kumar, ...more }), give = (who, rider = 'rider-1') => who('POST', `shop/orders/${id}/assign`, { shop: 'shop-1', rider });
  assert.equal((await boy(w.s1)).http, 403); assert.equal((await boy(w.b, { phone: '12' })).http, 400); assert.equal((await boy(w.b)).item.phone, '9876511111'); assert.equal((await w.s1('GET', 'data')).riders, undefined); assert.equal((await a('GET', 'data')).riders, undefined); assert.equal((await w.b('GET', 'data')).riders.length, 1);
  await boy(w.b, { available: false }); assert.equal((await give(w.b)).http, 409); await boy(w.b); assert.equal((await give(w.s1)).http, 403); assert.equal((await give(w.b, 'nobody')).http, 404); assert.equal((await give(w.b)).http, 200); assert.deepEqual((await now()).parts[0].delivery.partner, { name: 'Kumar', phone: '9876511111' }); assert.equal((await w.s1('GET', 'data')).orders[0].riders, undefined);
  for (const s of ['Processing', 'Packed']) await move(w.b, s, 'shop-1'); assert.equal((await now()).parts[0].label, 'Ready for dispatch'); await move(w.b, 'Out for delivery', 'shop-1'); assert.ok((await a('GET', 'data')).notices.some((n) => n.text.includes('out for delivery with Kumar, 9876511111')));
  assert.equal((await a('POST', `shop/orders/${id}/cancel`, { reason: 'Ordered by mistake' })).http, 409, 'the customer cannot stop it on the way'); assert.equal((await move(w.b, 'Cancelled', 'shop-1')).http, 200, 'the admin can'); o = await now(); assert.deepEqual([o.status, w.stock(30), o.parts[0].delivery], ['cancelled', 5, null]); assert.equal((await move(w.b, 'Cancelled')).http, 409); assert.equal(w.stock(30), 5);
  c = await list(30); await shoot(a, c); r = await order(c); assert.equal((await w.b('POST', `shop/orders/${r.order.id}/move`, { status: 'Declined' })).http, 200); assert.equal((await a('GET', 'shop/orders/' + r.order.id)).status, 'declined'); assert.deepEqual([(await a('GET', 'shop/orders?show=declined')).total, (await a('GET', 'shop/orders?show=cancelled')).total], [1, 1]);
  // users: the admin reads addresses, corrects a name and closes an account, and never sees a password
  const uid = a.me.id, user = await w.b('GET', 'accounts/' + uid); assert.deepEqual([user.account.phone, user.addresses.length], [PHONE, 1]); assert.ok(!JSON.stringify(user).includes('hash')); assert.equal((await w.s1('GET', 'accounts/' + uid)).http, 403); assert.equal((await a('GET', 'accounts/' + uid)).http, 403);
  assert.equal((await w.b('PUT', 'accounts/' + uid, { name: 'Asha R', phone: '9000000000', role: 'admin', blocked: true })).http, 200); let u = w.site.one('SELECT * FROM accounts WHERE id = ?', uid); assert.deepEqual([u.name, u.phone, u.role, u.blocked], ['Asha R', PHONE, 'customer', 1]); assert.equal((await a('GET', 'data')).me, null, 'signed out at once');
  await w.b('PUT', 'accounts/' + uid, { name: 'Asha R', blocked: false }); assert.equal((await enter(w, PHONE, a)).me.id, uid);
  // one default address, whatever a browser sends, the chosen language, and no list of vehicles
  await a('PUT', 'mine', { at: Date.now(), lang: 'ta', vehicles: [SWIFT], vehicleId: 'x', addresses: [{ ...ADDRESS, isDefault: true }, { ...ADDRESS, id: 'addr-9', isDefault: true }, { ...ADDRESS, id: 'addr-8', isDefault: false }] }); let mine = (await a('GET', 'data')).mine; assert.deepEqual([mine.addresses.map((x) => x.isDefault), mine.lang, mine.vehicles], [[true, false, false], 'ta', undefined]);
  await a('PUT', 'mine', { at: Date.now(), addresses: [{ ...ADDRESS, isDefault: false }] }); assert.equal((await a('GET', 'data')).mine.addresses[0].isDefault, true);
  // an order keeps the address it was placed with
  c = await list(30); await shoot(a, c); r = await order(c); await a('PUT', 'mine', { at: Date.now(), addresses: [{ ...ADDRESS, street: 'Elsewhere', line: '9, Elsewhere' }] }); assert.equal((await a('GET', 'shop/orders/' + r.order.id)).address.line, '4, Main Road'); await a('PUT', 'mine', { at: Date.now(), addresses: [] }); assert.equal((await a('GET', 'shop/orders/' + r.order.id)).address.line, '4, Main Road');
  // a question to customer service reaches the admin
  assert.equal((await w.visitor()('POST', 'reports', { kind: 'support', ref: 'support', label: 'Delivery', reason: 'Delivery question', text: 'When? Call 9812300001', by: 'Asha' })).http, 200); assert.ok((await w.b('GET', 'data')).notices.some((n) => n.text === 'Delivery question from Asha')); assert.ok((await w.b('GET', 'data')).reports.some((x) => x.kind === 'support'));
}
// ---- 11. Two people change the same thing: the second one is told, and nothing is written over unseen ----
{
  const w = await world(), shopNow = () => w.site.read('shops', 'shop-1'), opened = { ...shop(1), id: 'shop-1', sellerId: shopNow().sellerId, rev: shopNow().rev };
  assert.equal(opened.rev, 1); let r = await w.s1('PUT', 'records/shops/shop-1', { ...opened, phone: '9876511111' }); assert.deepEqual([r.http, r.item.rev], [200, 2]);
  r = await w.b('PUT', 'records/shops/shop-1', { ...opened, about: 'By the admin' }); assert.deepEqual([r.http, r.code, r.rev], [409, 'changed', 2]); assert.deepEqual([shopNow().phone, shopNow().about], ['9876511111', ''], 'nothing was saved');
  r = await w.b('PUT', 'records/shops/shop-1', { ...opened, about: 'By the admin', rev: r.rev }); assert.deepEqual([r.http, r.item.rev, shopNow().about], [200, 3, 'By the admin'], 'saving again keeps the own version');
  // a record from before there were versions, a sale in between, an import, a price list, and the settings
  const { rev, ...before } = w.site.read('products', 'sp-1'); w.site.write('products', before); assert.equal((await w.b('PUT', 'records/products/sp-1', part(1, { rev: 0, price: 300 }))).http, 200); assert.equal((await w.s1('PUT', 'records/products/sp-1', part(1, { rev: 0 }))).http, 409);
  const a = await enter(w), c = await w.cart(a, [[1, 1]]); assert.equal((await a('POST', `shop/checkout/${c.id}/order`, { payment: 'cod' })).http, 200); assert.equal((await w.b('PUT', 'records/products/sp-1', part(1, { rev: 1, was: 5, price: 310 }))).http, 200, 'a sale is no edit'); assert.deepEqual([w.stock(1), w.site.read('products', 'sp-1').price], [4, 310]);
  assert.equal((await w.b('PUT', 'records/products/sp-1', part(1))).http, 200, 'an import has no version'); r = await w.b('POST', 'records/products', { items: [{ ...part(1, { rev: 1 }), id: 'sp-1' }] }); assert.deepEqual([r.saved.length, r.bad[0].code, r.bad[0].rev], [0, 'changed', 3]);
  assert.equal((await w.b('PUT', 'records/settings/site', { returnDays: '7', rev: 0 })).http, 200); assert.equal((await w.b('PUT', 'records/settings/site', { returnDays: '9', rev: 0 })).http, 409);
}
// ---- 12. A full backup, and rebuilding the site from nothing with it ----
{
  const w = await world({ SMS_KEY: 'k', SMS_URL: 'https://sms/' }), sign = async (x, phone, role = 'customer') => { const a = x.visitor(); ahead += 31 * 6e4; await a('POST', 'code', { phone, role }); const r = await a('POST', 'verify', { phone, role, code: sms['+91' + phone] }); assert.equal(r.http, 200, r.error); a.me = r.me; return a; };
  const a = await sign(w, '9812300055'), c = await w.cart(a, [[1, 2]]), order = (await a('POST', `shop/checkout/${c.id}/order`, { payment: 'cod' })).order.id, secret = (await snap(a, 'vehicle')).id, open = (await w.s1('POST', 'photos', JPEG, { 'content-type': 'image/jpeg' })).id;
  w.site.sql.exec('UPDATE order_photos SET order_id = ? WHERE photo = ?', order, secret);
  for (const who of [w.s1, a, w.visitor()]) for (const x of [['GET', 'backup'], ['POST', 'backup'], ['POST', 'restore', { app: 'sparefixer' }], ['POST', 'restore/' + open, JPEG, { 'content-type': 'image/jpeg' }]]) assert.ok([401, 403].includes((await who(...x)).http), 'only the admin');
  const { http, ...file } = await w.b('GET', 'backup'), text = JSON.stringify(file), bytes = new Map(await Promise.all(file.photos.map(async (p) => [p.id, new Uint8Array(await (await w.b.raw('GET', 'photos/' + p.id)).arrayBuffer())])));
  assert.equal(http, 200); for (const { hash } of w.site.all('SELECT hash FROM accounts WHERE hash IS NOT NULL')) assert.ok(hash.length > 60 && !text.includes(hash), 'no password in the copy'); for (const { id } of w.site.all('SELECT id FROM sessions')) assert.ok(!text.includes(id), 'and no sign-in');
  assert.equal((await w.b('GET', 'data')).backup, 0); await w.b('POST', 'backup'); assert.ok((await w.b('GET', 'data')).backup > 0);

  // a new, empty site: the admin sets it up, then everything comes back
  const fresh = start({ SMS_KEY: 'k', SMS_URL: 'https://sms/' }), b = await boss(fresh), early = await sign(fresh, '9812300055'); // this customer was quicker than the admin
  const back = async () => { let photos = 0; for (const { id, type, ...of } of file.photos) { const r = await b('POST', `restore/${id}?of=${encodeURIComponent(JSON.stringify(of))}`, bytes.get(id), { 'content-type': type }); assert.equal(r.http, 200, r.error); photos += r.photos; } const { photos: _, log, ...data } = file, r = await b('POST', 'restore', data); assert.equal(r.http, 200, r.error); return { ...r, photos }; };
  let r = await back(); assert.deepEqual([r.photos, r.accounts], [2, 2]); r = await back(); assert.deepEqual([r.photos, r.accounts, r.records], [0, 0, 0], 'a second time adds nothing');
  const same = (x, store) => x.site.list(store).map((o) => ({ ...o, sellerId: 0, accountId: 0, to: 0, lines: 0, id: store === 'mine' || store === 'profiles' ? 0 : o.id })).sort((p, q) => (p.id < q.id ? -1 : 1));
  for (const store of ['shops', 'products', 'orders', 'checkouts', 'settings', 'overrides', 'reviews', 'riders']) assert.deepEqual(same(fresh, store), same(w, store), store);
  assert.equal((await early('GET', 'shop/orders/' + order)).id, order, 'the customer has the old order under the new account'); assert.equal((await b('GET', 'data')).orders.length, 1);
  assert.equal((await early.raw('GET', 'photos/' + secret)).status, 200); assert.equal((await fresh.visitor().raw('GET', 'photos/' + secret)).status, 404, 'a private photo stays private'); assert.deepEqual(new Uint8Array(await (await fresh.visitor().raw('GET', 'photos/' + open)).arrayBuffer()), JPEG);
  // a shop account has no password until the admin gives a new one
  const seller = fresh.site.one("SELECT * FROM accounts WHERE email = 'a@x.in'"), login = (password) => fresh.visitor()('POST', 'login', { email: 'a@x.in', password }); assert.equal((await login('seller password')).http, 401); assert.equal((await login('')).http, 401);
  assert.equal((await b('PUT', 'accounts/' + seller.id, { name: seller.name, email: seller.email, phone: '', role: 'seller', password: 'a new password' })).http, 200); assert.equal((await login('a new password')).http, 200);
  // an old copy never undoes what happened since, and a damaged one changes nothing at all
  await b('PUT', 'records/shops/shop-1', { ...fresh.site.read('shops', 'shop-1'), phone: '9876577777' }); await back(); assert.equal(fresh.site.read('shops', 'shop-1').phone, '9876577777');
  await b('DELETE', 'records/products/sp-5'); for (const bad of [{}, { ...file, full: 2 }, { ...file, records: [...file.records, { store: 'x', id: 'abc', body: '{' }] }, { ...file, accounts: [...file.accounts, { id: 'acc-x1', role: 'king', name: 'x', at: 1 }] }]) assert.equal((await b('POST', 'restore', bad)).http, 400); assert.ok(!fresh.site.read('products', 'sp-5')); await back(); assert.ok(fresh.site.read('products', 'sp-5'), 'what was deleted by mistake comes back');
}
// ---- 13. The log: nothing personal and no key gets into it ----
{
  const { hide } = await import('../worker/log.js'), gone = { '9812300001': 'Call 9812300001', '98123 00001': 'to +91 98123 00001 now', 'asha.raj@gmail.com': 'mail to <asha.raj@gmail.com>', 'pw12345678': '{"password":"pw12345678"}', '482913': 'otp=482913', '4111 1111 1111 1111': 'card 4111 1111 1111 1111.', '4111111111111111': '4111111111111111', 'rzp_live_AbC123': 'key rzp_live_AbC123', 'dXNlcjpwYXNz': 'authorization: Basic dXNlcjpwYXNz', [('ab12'.repeat(16))]: `session ${'ab12'.repeat(16)}`, 'Asha Raj': '{"customer":"Asha Raj","house":"4, Main Road"}', 'Main Road': '{"customer":"Asha Raj","house":"4, Main Road"}' };
  for (const [secret, line] of Object.entries(gone)) assert.ok(!hide(line).includes(secret), hide(line));
  try { JSON.parse('{"x":Asha Raj}'); } catch (e) { assert.ok(!hide(e).split('\n')[0].includes('Asha'), hide(e)); }
  for (const kept of ['Order SF-261229-4821 not found', 'Razorpay GET orders/order_9A33XWu170gUtm/payments: 400 The id provided does not exist', 'SMS service answered 500', 'at SiteData.route (index.js:1204:17)']) assert.equal(hide(kept), kept, 'what helps to find the fault stays');
  // no other way to the log, and a crash of the real server writes no phone number
  for (const f of readdirSync(new URL('../worker/', import.meta.url))) if (f !== 'log.js') assert.ok(!/console\./.test(readFileSync(new URL('../worker/' + f, import.meta.url), 'utf8')), f + ' writes to the log by itself');
  const w = await world(), said = [], real = console.error; console.error = (...x) => said.push(x.join(' ')); w.site.read = () => { throw Error('cannot read {"phone":"9812300001","email":"asha@x.in"}'); }; const r = await w.b('GET', 'data'); console.error = real;
  assert.equal(r.http, 500); assert.equal(said.length, 1); assert.ok(/cannot read/.test(said[0]) && !/98123|asha/.test(said[0]), said[0]);
}
// ---- 14. A new version opens the database of an older one and keeps everything ----
for (const old of readdirSync(new URL('.', import.meta.url)).filter((f) => /^site-.*\.sql$/.test(f))) {
  const now = ahead; ahead = Date.parse(old.slice(5, 15) + 'T12:30:00+05:30') - real();
  const dump = readFileSync(new URL(old, import.meta.url), 'utf8'), plain = new DatabaseSync(':memory:'); plain.exec(dump);
  const w = start({}, dump), tables = plain.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'").all().map((t) => t.name);
  for (const t of tables) { const cols = plain.prepare(`SELECT name FROM pragma_table_info('${t}')`).all().map((c) => c.name).join(', '), rows = (db) => db.prepare(`SELECT ${cols} FROM ${t} ORDER BY 1, 2`).all(); assert.deepEqual(rows(w.db), rows(plain), `${old}: ${t} is not the same any more`); }
  // the people come back: a password, a customer who was still signed in, and what they had
  const pass = async (email, password) => { const a = w.visitor(), r = await a('POST', 'login', { email, password }); assert.equal(r.http, 200, r.error); return a; }, b = await pass('boss@x.in', 'a long password'), s1 = await pass('a@x.in', 'seller password'), a = w.visitor(), token = 'ab'.repeat(32);
  const asha = w.site.one("SELECT id FROM accounts WHERE name = 'Asha Raj'").id; w.site.sql.exec('INSERT INTO sessions VALUES (?, ?, ?)', Buffer.from(await crypto.subtle.digest('SHA-256', Buffer.from(token))).toString('hex'), asha, Date.now() + 1e6); a.jar['__Host-sparefixer'] = token;
  const all = await b('GET', 'data'), her = await a('GET', 'shop/orders'); assert.deepEqual([all.orders.length, all.shops.length, all.products.length, all.riders.length, all.accounts.length], [2, 2, 6, 1, 5]); assert.equal((her.orders || her.items).length, 2);
  for (const o of w.site.list('orders')) assert.equal((await a('GET', 'shop/orders/' + o.id)).id, o.id);
  // and the shop goes on: an old shop can be changed, an old order moved on, and a new one made
  assert.equal((await s1('PUT', 'records/shops/shop-1', { ...w.site.read('shops', 'shop-1'), phone: '9876522222', rev: 0 })).http, 200); const open = w.site.list('orders').find((o) => o.status === 'Placed'); assert.equal((await s1('POST', `shop/orders/${open.id}/move`, { status: 'Confirmed', shop: 'shop-1' })).http, 200);
  await a('PUT', 'mine', { at: Date.now(), addresses: [ADDRESS], cart: [{ key: 'sp-1@', id: 'sp-1', qty: 1, vehicle: null }] }); const c = await a('POST', 'shop/checkout', { source: 'cart', items: [{ offerId: 'sp-1', qty: 1, vehicle: null }] }); assert.equal((await a('POST', `shop/checkout/${c.id}/order`, { payment: 'cod' })).http, 200);
  ahead = now;
}
// Tables only grow. A column or table goes only after no running version uses it any more, see docs/RUNNING.md.
assert.ok(!/\b(DROP\s+(TABLE|COLUMN)|RENAME\s+(TO|COLUMN))\b/i.test(readdirSync(new URL('../worker/', import.meta.url)).map((f) => readFileSync(new URL('../worker/' + f, import.meta.url), 'utf8')).join('\n')), 'the server removes or renames something in the live database');
// ---- 15. Every night: Razorpay's payments against the orders ----
{
  const w = await world({ RAZORPAY_KEY_ID: 'rzp_test_1', RAZORPAY_KEY_SECRET: SECRET, RAZORPAY_WEBHOOK_SECRET: 'hook' }), a = await enter(w); rzp.payments = {}; rzp.refunds = {};
  const buy = async (paid) => { const c = await w.cart(a, [[1, 1]]), r = await a('POST', `shop/checkout/${c.id}/order`, { payment: 'online' }); assert.equal(r.http, 200, r.error); if (paid) assert.equal((await a('POST', `shop/orders/${r.order.id}/paid`, pay(r.pay))).http, 200); return r; }, check = async () => (await w.b('GET', 'data')).money, heard = async () => (await w.b('GET', 'data')).notices.filter((n) => n.text.includes('match')).length;
  assert.equal(await check(), null); const one = await buy(true), two = await buy(true); assert.equal((await a('POST', `shop/orders/${two.order.id}/cancel`, { reason: 'Ordered by mistake' })).http, 200); await a('POST', `shop/checkout/${(await w.cart(a, [[1, 1]])).id}/order`, { payment: 'cod' });
  await w.site.nightly(); let m = await check(); assert.deepEqual([m.payments, m.found, await heard()], [2, [], 0], 'paid, paid back and cash: all fine');
  const hand = await buy(true); assert.equal((await a('POST', `shop/orders/${hand.order.id}/cancel`, { reason: 'Ordered by mistake' })).http, 200); rzp.refunds[hand.order.id + '-R1'].status = 'failed'; await w.alarm(); assert.equal((await w.b('POST', `shop/orders/${hand.order.id}/repaid`, { refund: hand.order.id + '-R1', reference: 'UPI 77' })).http, 200); await w.site.nightly(); assert.deepEqual((await check()).found, [], 'paid back by hand is fine too');
  const mine = (id) => Object.values(rzp.payments).find((p) => p.order_id === id), before = JSON.stringify(w.site.list('orders')), n = Object.keys(rzp.refunds).length;
  const three = await buy(); pay(three.pay); pay({ orderId: 'order_unknown', amount: 9900 }); pay({ orderId: 'order_unknown', amount: 500 }, { status: 'failed' }); // money the order never heard of, money without an order, and one that failed
  mine(one.pay.orderId).amount = 24000; rzp.refunds.x = { id: 'rfnd_x', amount: 5000, status: 'processed', payment_id: mine(one.pay.orderId).id }; // another amount, and a refund made by hand at Razorpay
  delete rzp.payments[mine(two.pay.orderId).id];
  await w.site.nightly(); m = await check(); const of = (id) => m.found.filter((x) => x.order === id).map((x) => x.what);
  assert.deepEqual(of(three.order.id), ['₹250 came in, and the order does not show it.']); assert.deepEqual(of(''), ['₹99 came in, and no order here belongs to it.']); assert.deepEqual(of(one.order.id), ['Razorpay has ₹240, the order has ₹250.', 'Razorpay paid back ₹50, the order says ₹0.']); assert.deepEqual(of(two.order.id), ['The order counts as paid, and Razorpay does not know this payment.']);
  assert.equal(JSON.stringify(w.site.list('orders').filter((o) => o.id !== three.order.id)), before, 'no order was changed'); assert.equal(Object.keys(rzp.refunds).length, n + 1, 'and no money was moved'); assert.equal(await heard(), 1);
  await w.site.nightly(); assert.equal(await heard(), 1, 'the same list does not call the admin again');
  rzp.down = true; await w.site.nightly(); rzp.down = false; assert.ok((await check()).error); assert.equal((await w.b('POST', 'money')).money.found.length, 5); assert.equal((await w.s1('POST', 'money')).http, 403); assert.equal((await w.s1('GET', 'data')).money, undefined);
  for (let i = 0; i < 230; i++) pay({ orderId: 'order_many', amount: 100 }, { status: 'failed' }); assert.equal((await w.b('POST', 'money')).money.payments, 235, 'more than one page');
  const off = await world(); await off.site.nightly(); assert.equal((await off.b('GET', 'data')).money, null, 'nothing to compare without Razorpay');
}
// ---- 16. Alerts on a device, also while the site is closed ----
{
  const w = await world(), a = await enter(w), at = (n) => 'https://fcm.googleapis.com/fcm/send/' + n, soon = () => new Promise((ok) => setTimeout(ok, 30)), news = async (n) => (await w.visitor()('POST', 'news', { endpoint: at(n) })).news.map((x) => x.text), on = (who, n) => who('POST', 'push', { endpoint: at(n) });
  const rang = async () => { await soon(); return rings.splice(0).map(([u]) => u.split('/').pop()).sort(); };
  assert.equal((await w.visitor()('POST', 'push', { endpoint: at('x') })).http, 401);
  for (const bad of ['https://evil.test/x', 'http://fcm.googleapis.com/x', 'https://fcm.googleapis.com.evil.test/x', 'https://fcm.googleapis.com:8443/x', 'https://push.apple.com.evil.test/', '', null]) assert.equal((await w.b('POST', 'push', { endpoint: bad })).http, 400, bad);
  assert.equal((await on(w.b, 'boss')).http, 200); assert.equal((await on(w.s1, 'shop')).http, 200); assert.equal((await on(a, 'asha')).http, 200); await soon();
  // the browser's maker gets a signed call without a word in it
  const [url, call] = rings.find(([u]) => u === at('boss')), [, t, k] = call.headers.authorization.match(/^vapid t=(.+), k=(.+)$/), [head, claims, sign] = t.split('.'), key = await crypto.subtle.importKey('raw', Buffer.from(k, 'base64url'), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
  assert.equal(k, (await w.b('GET', 'data')).push); assert.equal((await w.visitor()('GET', 'data')).push, undefined); assert.ok(await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, key, Buffer.from(sign, 'base64url'), Buffer.from(`${head}.${claims}`))); assert.equal(JSON.parse(Buffer.from(claims, 'base64url')).aud, new URL(url).origin); assert.equal(call.body, undefined);
  assert.deepEqual(await rang(), ['asha', 'boss', 'shop'], 'each device rings once when it is switched on'); assert.ok((await news('boss'))[0].startsWith('Alerts are on')); assert.deepEqual(await news('boss'), [], 'nothing is told twice'); await news('shop'); await news('asha');
  await on(w.b, 'boss'); assert.deepEqual(await rang(), [], 'the same device again is no news');
  // an order rings at the shop that has to act and at the customer, and nowhere else
  const c = await w.cart(a, [[1, 1]]), { order } = await a('POST', `shop/checkout/${c.id}/order`, { payment: 'cod' }); assert.deepEqual(await rang(), ['asha', 'shop']); assert.match((await news('shop'))[0], new RegExp(order.id)); assert.deepEqual(await news('boss'), []);
  // still there after the sign-in ran out, gone with the browser, the sign-out, a new password and a closed account
  await on(w.s1, 'gone'); await soon(); assert.ok(!w.site.list('push').some((d) => d.endpoint.includes('gone')), 'a browser that is gone is forgotten'); rings.length = 0;
  w.site.sql.exec('DELETE FROM sessions WHERE account = ?', w.site.list('push').find((d) => d.endpoint === at('shop')).account); w.site.tell(w.site.read('shops', 'shop-1').sellerId, 'Still here', '/seller'); assert.deepEqual(await rang(), ['shop']); assert.deepEqual(await news('shop'), ['Still here']);
  await a('DELETE', 'push', { endpoint: at('boss') }); assert.equal(w.site.list('push').length, 3, 'nobody switches off the device of someone else'); await a('POST', 'logout'); assert.equal(w.site.list('push').length, 2);
  const seller = w.site.one("SELECT id FROM accounts WHERE id = ?", w.site.read('shops', 'shop-1').sellerId).id; w.site.sql.exec('UPDATE accounts SET blocked = 1 WHERE id = ?', seller); w.site.tell(seller, 'Not for you', '/seller'); assert.deepEqual(await news('shop'), []); w.site.signOut(seller); assert.deepEqual(w.site.list('push').map((d) => d.endpoint), [at('boss')]);
  assert.ok(!JSON.stringify((await w.b('GET', 'backup')).records).includes(at('')), 'the copy holds no device'); assert.equal((await w.visitor().raw('GET', 'photos/%E0%A4%A')).status, 404);
  for (let i = 0; i < 12; i++) { ahead += 1000; await on(w.b, 'n' + i); } assert.equal(w.site.list('push').length, 10); await rang();
}
// ---- 17. What a chat or a search engine reads of a page, without running the app ----
{
  const { page } = await import('../worker/page.js'), app = readFileSync(new URL('../index.html', import.meta.url), 'utf8'), w = await world(), broken = new Error('no assets');
  const heads = { '/heads/part-brake-pads.json': ['Brake pads', 'For "discs" & more <b>', '/images/share/brake-pads.jpg'] }, ASSETS = { fetch: async (r) => { const { pathname } = new URL(r.url || r); return pathname in heads ? Response.json(heads[pathname]) : new Response(app, { headers: { 'content-type': 'text/html', etag: '"1"', link: '</x.js>' } }); } };
  const open = async (path, env = { ASSETS }) => { const r = await page(new Request('https://x.test' + path), env, async (p) => w.site.words(p)), html = await r.text(); return { r, title: html.match(/<title>([^<]*)/)[1], text: html.match(/name="description" content="([^"]*)/)[1], said: html.match(/og:description" content="([^"]*)/)[1], pic: html.match(/og:image" content="([^"]*)/)[1], url: html.match(/canonical" href="([^"]*)/)[1] }; };
  const pads = await open('/part/brake-pads'); assert.deepEqual([pads.title, pads.pic, pads.url], ['Brake pads | Sparefixer', 'https://sparefixer.com/images/share/brake-pads.jpg', 'https://sparefixer.com/part/brake-pads']); assert.equal(pads.text, 'For &#34;discs&#34; &#38; more &#60;b&#62;'); assert.equal(pads.said, pads.text); assert.deepEqual([pads.r.headers.get('etag'), pads.r.headers.get('link')], [null, '</x.js>']);
  // a shop and its part come from the database, as long as everybody may see them
  const shop = w.site.read('shops', 'shop-1'), part = w.site.read('products', 'sp-1'); assert.equal((await open('/shops/' + shop.slug)).title, `${shop.name} | Sparefixer`); assert.match((await open(`/product/x--sp-1`)).text, new RegExp(`^₹${part.price} at ${shop.name}`));
  await w.b('PUT', 'records/shops/shop-1', { ...shop, hidden: true }); for (const path of ['/shops/' + shop.slug, '/product/x--sp-1', '/shops/nobody', '/product/', '/cart']) { const x = await open(path); assert.ok(x.title.startsWith('Sparefixer |'), path); assert.equal(x.r.headers.get('etag'), '"1"'); }
  const real = console.error; console.error = () => {}; let n = 0; assert.equal((await open('/part/brake-pads', { ASSETS: { fetch: async (r) => { if (!n++) throw broken; return ASSETS.fetch('https://x.test/'); } } })).r.status, 200, 'the page comes even when its words do not'); console.error = real;
}
const stay = (w) => w.site.sql.exec('UPDATE sessions SET until = ?', Date.now() + 1e12); // nobody is signed out while the test moves the time on
// ---- 18. Every price has a date, a source and a history, and a shop's price list on the internet is read again and again ----
{
  const HOUR = 36e5, w = await world({ FEED_KEY_LIST1: 'secret-of-the-supplier' }), of = (n) => w.site.read('products', 'sp-' + n), save = (n, more) => w.s1('PUT', 'records/products/sp-' + n, { ...of(n), ...more });
  stay(w); const t0 = of(1).priceAt; assert.ok(t0 > Date.now() - 5000); assert.equal(of(1).priceFrom, 'shop'); assert.equal(of(2).priceAt, undefined, 'without a price there is no date');
  ahead += 30 * 24 * HOUR; await w.site.nightly(); const told = () => w.site.list('notices').filter((n) => /30 days old/.test(n.text)).map((n) => n.text); assert.deepEqual(told().sort(), ['1 of your prices is 30 days old. Check and confirm them.', '4 of your prices are 30 days old. Check and confirm them.']); ahead += 24 * HOUR; await w.site.nightly(); assert.equal(told().length, 2, 'once, and not every night');
  ahead += 9 * 24 * HOUR; await save(1, { warranty: '6 months', priceAt: Date.now(), priceFrom: 'live' }); assert.deepEqual([of(1).priceAt, of(1).priceFrom], [t0, 'shop'], 'another change does not make an old price look new, and nobody can type a date');
  await save(1, { sure: true }); assert.ok(of(1).priceAt > t0); assert.equal(of(1).sure, undefined); await save(1, { price: 260 }); await save(1, { price: null }); await save(1, { price: 255 });
  assert.deepEqual((await w.s1('GET', 'prices/sp-1')).list.map((x) => x.price), [250, 260, null, 255]); assert.deepEqual((await w.s2('GET', 'prices/sp-1')).list, [], 'no shop sees the history of another one'); assert.equal((await w.visitor()('GET', 'prices/sp-1')).http, 401);
  assert.deepEqual((await w.s1('GET', 'prices')).changes.slice(0, 2).map((x) => [x.was, x.price]), [[null, 255], [260, null]]); assert.equal((await w.s2('GET', 'prices')).changes.length, 1); assert.ok((await w.b('GET', 'prices')).changes.length > 5);

  const list = (body, status = 200, headers = {}) => { net['lists.example.com'] = (u, o) => { net.asked = [u.href, o]; return new Response(body, { status, headers }); }; }, put = (a, more = {}, id = 'feed-list1') => a('PUT', 'feeds/' + id, { name: 'Main list', shopId: 'shop-1', url: 'https://lists.example.com/a.csv', every: 6, on: true, ...more }), run = () => w.s1('POST', 'feeds/feed-list1/run'), feed = () => w.site.read('feeds', 'feed-list1');
  for (const url of ['http://lists.example.com/a', 'https://localhost/a', 'https://127.0.0.1/a', 'https://10.0.0.1', 'https://[::1]/', 'https://u:p@lists.example.com/', 'https://lists.example.com:8080/', 'https://x.test/api/data', 'https://db.internal/', 'ftp://lists.example.com', '', null]) assert.equal((await put(w.s1, { url })).http, 400, String(url));
  const buyer = await enter(w); assert.equal((await put(buyer)).http, 403); assert.equal((await w.visitor()('GET', 'feeds')).http, 401); assert.equal((await put(w.s2)).http, 400, 'only for a shop of your own'); assert.equal((await put(w.s1)).http, 200); assert.equal((await put(w.s2, { shopId: 'shop-2' })).http, 403); assert.equal((await w.s2('POST', 'feeds/feed-list1/run')).http, 403); assert.deepEqual((await w.s2('GET', 'feeds')).feeds, []);
  assert.equal((await put(w.s2, { shopId: 'shop-2' }, 'feed-LIST1')).http, 404, 'nobody makes a second list with the name of this key'); assert.match((await put(w.s1, { url: 'https://evil.example.com/a.csv' })).error, /key is saved/); assert.equal((await put(w.s1, { url: 'https://lists.example.com/b.csv' })).http, 200);
  // the shop's own parts get the price and stock of the list. What the list does not say stays, and what is not sold here is only counted
  list('Part Number,Brand,Selling Price,MRP,Qty\nP1,Bosch,"₹270.50",300,9\nP2,Bosch,199,250,3\nP3,Bosch,250,300,\nP4,Bosch,12,300,5\nP5,Bosch,90,100,1\nP6,Bosch,400,300,2\nNEW-9,Bosch,10,20,1\n', 200, { etag: '"v1"' });
  let r = await run(); assert.deepEqual([r.feed.runs[0].changed, r.feed.runs[0].same, r.feed.runs[0].bad, r.feed.runs[0].unknown, r.feed.runs[0].names], [2, 1, 2, 2, ['Bosch P5', 'Bosch NEW-9']]);
  assert.deepEqual([of(1).price, of(1).stock, of(1).priceFrom, of(2).price, of(2).stock, of(3).stock, of(4).price, of(5).price, of(6).price], [270.5, 9, 'feed-list1', 199, 3, null, 250, 100, 250]); assert.deepEqual(r.feed.runs[0].strange.map((x) => [x.partNo, x.says, x.why]), [['P4', 12, 'too big a change'], ['P6', 400, 'above the MRP']]);
  assert.equal(net.asked[1].headers.authorization, 'Bearer secret-of-the-supplier'); assert.ok(!JSON.stringify([r, await w.b('GET', 'feeds'), await w.b('GET', 'data')]).includes('secret-of')); assert.deepEqual([r.feed.key, r.feed.keySet], ['FEED_KEY_LIST1', true]);
  // unchanged at the supplier: the prices are right as of now, nothing else moves
  list('partNo,price\nP1,270.5\nP2,199\n', 200, { etag: '"v2"' }); await run(); const rev = of(1).rev; ahead += HOUR; list(null, 304); r = await run(); assert.equal(net.asked[1].headers['if-none-match'], '"v2"'); assert.deepEqual([r.feed.runs[0].unchanged, r.feed.runs[0].same, of(1).rev], [true, 3, rev]); assert.ok(of(1).priceAt > Date.now() - 5000);
  // by itself, on time, and after a failure sooner. What was there stays.
  ahead += 6 * HOUR + 1e4; list('partNo,price,stock\nP1,280,4'); await w.alarm(); assert.equal(of(1).price, 280); assert.ok(w.store.alarm > Date.now() + 5 * HOUR && w.store.alarm < Date.now() + 7 * HOUR);
  for (const [answer, says] of [[['<html>', 200], /web page/], [['', 200], /no rows/], [['a,b\n1,2', 200], /part number/], [['{bad', 200], /not valid JSON/], [['', 500], /500/], [['', 401], /Check the key/]]) { list(...answer); ahead += 25 * HOUR; await w.site.nightly(); assert.match(feed().runs[0].error, says); assert.equal(of(1).price, 280); }
  assert.equal(feed().fails, 6); assert.ok((await w.s1('GET', 'data')).notices.some((n) => /could not be read 3 times/.test(n.text)));
  net['lists.example.com'] = () => { throw Error('down'); }; for (let i = 0; i < 4; i++) { ahead += 25 * HOUR; await w.alarm(); } assert.deepEqual([feed().on, feed().fails, feed().next], [false, 10, null]); assert.match(feed().runs[0].error, /could not be reached/);
  // a redirect is checked like the address itself, and the key stays with the first one
  net['lists.example.com'] = () => new Response(null, { status: 302, headers: { location: 'https://127.0.0.1/x' } }); assert.match((await run()).feed.runs[0].error, /public website/); net['files.example.org'] = (u, o) => { assert.equal(o.headers.authorization, undefined); return new Response('[{"partNumber":"P1","rate":"290","quantity":2}]'); }; net['lists.example.com'] = () => new Response(null, { status: 302, headers: { location: 'https://files.example.org/x.json' } }); ahead += HOUR; await run(); assert.deepEqual([of(1).price, of(1).stock, feed().fails], [290, 2, 0]);
  list('x'.repeat(3.1e6)); assert.match((await run()).feed.runs[0].error, /3 MB/); for (let i = 0; i < 8; i++) r = await run(); assert.equal(r.http, 429, 'nobody can hammer a supplier'); assert.ok(feed().runs.length <= 20);
  assert.ok((await w.b('GET', 'backup')).records.some((x) => x.store === 'feeds')); await w.b('DELETE', 'records/shops/shop-1'); assert.equal(w.site.list('feeds').length + w.site.list('prices').filter((h) => h.id === 'sp-1').length, 0, 'a shop takes its lists and histories along');

  // India SKU Register: only the admin, only with a key, and the answer is shown and never becomes a price
  assert.equal((await w.s2('GET', 'market/P5')).http, 403); r = await w.b('GET', 'market/P5'); assert.deepEqual([r.http, r.code], [503, 'no_key']); assert.equal((await w.b('GET', 'market')).isr.set, false);
  const m = await world({ ISR_API_KEY: 'isr_test' }); let asked = 0; net['indiaskuregister.com'] = (u, o) => { asked++; assert.equal(o.headers.authorization, 'Bearer isr_test'); assert.equal(u.pathname, '/api/v1/part-number/F%20002%20H23%20605'); return Response.json({ anything: [{ price: 5 }] }); };
  r = await m.b('GET', 'market/F%20002%20H23%20605?brand=Bosch'); assert.deepEqual(r.data, { anything: [{ price: 5 }] }); r = await m.b('GET', 'market/F%20002%20H23%20605?brand=Bosch'); assert.deepEqual([r.cached, asked], [true, 1], 'the same question within a day is not paid twice');
  net['indiaskuregister.com'] = () => new Response('', { status: 402 }); r = await m.b('GET', 'market/F%20002'); assert.match(r.error, /used up/); assert.match((await m.b('GET', 'market')).isr.error, /used up/); assert.equal(m.site.read('products', 'sp-1').price, 250);
}
// ---- 19. A part nobody lists: the customer asks, the shops answer with a price, and it is bought like any other ----
{
  const w = await world(), a = await enter(w), other = await enter(w), photo = (await snap(a)).id, ask = (who, more) => who('POST', 'wants', { part: 'Rocker arm', partNo: 'RA 1', vehicle: SWIFT, qty: 2, photo, city: 'Sattur', pin: '626203', note: 'Both sides', phone: PHONE, ...more });
  stay(w); assert.equal((await ask(w.visitor())).http, 401); for (const bad of [{ part: '' }, { vehicle: null, car: '' }, { qty: 100 }, { pin: '12' }, { phone: '123' }, { photo: 'web-' + '0'.repeat(24) }]) assert.equal((await ask(a, bad)).http, 400, JSON.stringify(bad)); assert.equal((await ask(other)).http, 400, 'not with the photo of someone else');
  const { want } = await ask(a); assert.deepEqual([want.status, want.vehicle.model, want.answers], ['open', 'Swift', []]); const at = `wants/${want.id}`;
  const see = async (who) => (await who('GET', 'data')).wants, s = (await see(w.s1))[0]; assert.deepEqual([s.part, s.city, s.name, s.phone, s.account], ['Rocker arm', 'Sattur', undefined, undefined, undefined], 'a shop does not learn who asks'); assert.equal((await see(w.b))[0].phone, PHONE); assert.deepEqual(await see(other), []); assert.equal((await w.visitor()('GET', 'data')).wants, undefined);
  assert.ok((await w.s2('GET', 'data')).notices.some((n) => n.link === '/seller/requests')); assert.equal((await w.s1.raw('GET', 'photos/' + photo)).status, 200); assert.equal((await other.raw('GET', 'photos/' + photo)).status, 404); assert.equal((await w.visitor().raw('GET', 'photos/' + photo)).status, 404);
  ahead += 4 * 864e5; await snap(other); assert.equal((await a.raw('GET', 'photos/' + photo)).status, 200, 'the photo stays as long as the request');
  const answer = (who, more) => who('POST', at + '/answer', { shopId: 'shop-1', brand: 'Bosch', partNo: 'RA-1', cat: 'engine', sub: 'Rocker arms', kind: 'OES', price: 450, stock: 4, days: 3, note: 'In stock', ...more });
  assert.equal((await answer(a)).http, 403); assert.equal((await answer(w.s2)).http, 400, 'not in the name of another shop'); assert.equal((await answer(w.s1, { price: 0 })).http, 400); assert.equal((await answer(w.s1, { stock: 0 })).http, 400); assert.equal((await answer(w.s1, { brand: '' })).http, 400);
  let r = await answer(w.s1); assert.equal(r.http, 200); const p = w.site.read('products', r.want.answers[0].productId); assert.deepEqual([p.price, p.stock, p.kind, p.oem, p.priceFrom, p.rules[0].k, p.rules[0].y0], [450, 4, 'OES', 'RA 1', 'shop', 'car|Maruti Suzuki|Swift', 2022]);
  r = await answer(w.s1, { price: 430 }); assert.equal(w.site.list('products').filter((x) => x.partNo === 'RA-1').length, 1, 'a second answer changes the first'); assert.deepEqual((await see(w.s2))[0].answers, [], 'and no shop sees the price of another'); await answer(w.s2, { shopId: 'shop-2', partNo: 'P5', price: 99 }); assert.equal(w.site.read('products', 'sp-5').price, 99);
  const mine = (await see(a))[0]; assert.deepEqual([mine.status, mine.answers.map((x) => x.price), 'sellerId' in mine.answers[0]], ['answered', [430, 99], false]); assert.ok((await a('GET', 'data')).notices.some((n) => n.link === '/account/requests'));
  await a('PUT', 'mine', { at: Date.now(), addresses: [ADDRESS], cart: [] }); const c = await a('POST', 'shop/checkout', { source: 'now', items: [{ offerId: p.id, qty: 2, vehicle: SWIFT }] }); assert.deepEqual([c.quote.lines[0].problem, c.quote.total], ['', 860]);
  assert.equal((await w.s1('POST', at + '/close')).http, 403); assert.equal((await other('POST', at + '/close')).http, 404); assert.equal((await a('POST', at + '/close')).want.status, 'closed'); assert.equal((await answer(w.s1)).http, 409);
  ahead += 91 * 864e5; await w.site.nightly(); assert.equal(w.site.list('wants').length, 0); assert.equal((await a.raw('GET', 'photos/' + photo)).status, 404); for (let i = 0; i < 11; i++) r = await ask(a, { photo: '' }); assert.equal(r.http, 429);
  // “Checked by Sparefixer” is the admin's word, for the part as it was
  const of = () => w.site.read('products', 'sp-1'), set = (who, more) => who('PUT', 'records/products/sp-1', { ...of(), ...more }); await set(w.s1, { checked: true }); assert.equal(of().checked, false); await set(w.b, { checked: true }); assert.equal(of().checked, true); await set(w.s1, { price: 240 }); assert.equal(of().checked, true); await set(w.s1, { partNo: 'OTHER' }); assert.equal(of().checked, false);
}
// ---- 20. Forgot password with the recovery code made earlier: it sets a new one, once, and tells nothing to anyone else ----
const WAYS = { RESEND_API_KEY: 'mail-key', RESEND_URL: 'https://resend/emails', WHATSAPP_TOKEN: 'wa-key', WHATSAPP_PHONE_ID: '555', WHATSAPP_URL: 'https://whatsapp/v25.0' };
const mails = [], chats = []; let mailSays = () => 200;
net.resend = (u, o) => { const m = { ...JSON.parse(o.body), key: o.headers.authorization }, status = mailSays(m); if (status === 200) mails.push(m); return Response.json(status === 200 ? { id: '1' } : { message: 'The sparefixer.com domain is not verified' }, { status }); };
net.whatsapp = (u, o) => { chats.push({ path: u.pathname, key: o.headers.authorization, ...JSON.parse(o.body) }); return Response.json({}); };
const says = async (r) => { r = await r; return [r.http, r.error]; }, login = (w, email, password, a = w.visitor()) => a('POST', 'login', { email, password });
{
  const w = await world(), make = (a, password) => a('POST', 'recovery', { password }), prove = (code, to = 'boss@x.in', a = w.visitor()) => a('POST', 'proof', { by: 'recovery', to, code }), no = [401, 'That email and recovery code do not match'];
  const a = await enter(w); assert.equal((await make(a, 'x')).http, 400, 'a customer has no password'); assert.equal((await make(w.visitor(), 'x')).http, 401); assert.equal((await make(w.b, 'not the password')).http, 400); assert.equal((await w.b('GET', 'data')).me.recovery, false);
  const old = (await make(w.b, 'a long password')).code, { code } = await make(w.b, 'a long password'); assert.match(code, /^([A-HJ-NP-Z2-9]{5}-){3}[A-HJ-NP-Z2-9]{5}$/); assert.equal((await w.b('GET', 'data')).me.recovery, true);
  assert.ok(!JSON.stringify([w.site.all('SELECT * FROM codes'), await w.b('GET', 'backup'), await w.b('GET', 'log')]).includes(code.replaceAll('-', '')), 'the code itself is kept nowhere');
  assert.deepEqual(await says(prove(old)), no, 'a new code replaces the old one'); assert.deepEqual(await says(prove(code, 'nobody@x.in')), no); assert.deepEqual(await says(prove(code, 'a@x.in')), no, 'an account without a code answers the same'); assert.deepEqual(await says(prove('')), no);
  const { pass, email } = await prove(code.toLowerCase().replaceAll('-', ' ')); assert.equal(email, 'boss@x.in'); const set = (password, p = pass) => w.visitor()('POST', 'reset', { pass: p, password });
  assert.equal((await set('short')).http, 400); assert.equal((await set('my newer password', 'x')).http, 410); assert.equal((await login(w, 'boss@x.in', 'a long password')).http, 200, 'nothing has changed yet');
  assert.equal((await set('my newer password')).http, 200); assert.equal((await set('another password')).http, 410, 'the pass works once'); assert.deepEqual(await says(prove(code)), no, 'and so does the code');
  assert.equal((await w.b('GET', 'log')).http, 401, 'everybody is signed out'); assert.equal((await login(w, 'boss@x.in', 'a long password')).http, 401); const me = w.visitor(); assert.equal((await login(w, 'boss@x.in', 'my newer password', me)).me.role, 'admin'); const d = await me('GET', 'data'); assert.equal(d.me.recovery, false); assert.match(d.notices[0].text, /Your password was changed with “Forgot password\?”/);
  // a shop has its own, which ends when the admin sets a password, and does not open a blocked account
  let s = (await make(w.s1, 'seller password')).code; const id = w.site.one("SELECT id FROM accounts WHERE email = 'a@x.in'").id, edit = (more) => me('PUT', 'accounts/' + id, { name: 'Seller a', email: 'a@x.in', phone: '', role: 'seller', ...more });
  await w.s1('POST', 'password', { old: 'seller password', password: 'seller password 2' }); assert.equal((await w.s1('GET', 'data')).me.recovery, true, 'changing your own password keeps it');
  await edit({ blocked: true }); assert.equal((await prove(s, 'a@x.in')).http, 403); await edit({ blocked: false }); await edit({ password: 'set by the admin' }); assert.deepEqual(await says(prove(s, 'a@x.in')), no);
  let last; for (let i = 0; i < 12; i++) last = await prove('x', 'b@x.in'); assert.equal(last.http, 429, 'nobody can keep guessing');
}
// ---- 21. Forgot password with a code by email or WhatsApp ----
{
  const off = await world(); assert.deepEqual((await off.b('GET', 'data')).codes, { email: false, phone: '' }); assert.equal((await off.visitor()('POST', 'forgot', { by: 'email', to: 'boss@x.in' })).http, 503, 'nothing pretends to be sent without a key');
  const w = await world(WAYS), ask = (to, by = 'email', a = w.visitor()) => a('POST', 'forgot', { by, to }), prove = (to, code, by = 'email') => w.visitor()('POST', 'proof', { by, to, code }), set = (pass, password) => w.visitor()('POST', 'reset', { pass, password });
  assert.deepEqual((await w.b('GET', 'data')).codes, { email: true, phone: 'WhatsApp' }); const inMail = () => mails.at(-1).text.match(/\b\d{6}\b/)[0], later = () => { ahead += 31 * 6e4; }; mails.length = 0;
  // the code goes to the address of the account, however it was typed, and is nowhere else
  let r = await ask(' BOSS@x.in '); assert.deepEqual([r.http, r.lasts, r.wait, r.left, Object.keys(r).length], [200, 300, 30, 3, 4]); assert.deepEqual([mails.length, mails[0].to, mails[0].key, mails[0].from], [1, ['boss@x.in'], 'Bearer mail-key', 'Sparefixer <login@sparefixer.com>']);
  const code = inMail(); assert.ok(!JSON.stringify([r, w.site.all('SELECT * FROM codes'), w.site.all('SELECT * FROM log'), await w.b('GET', 'backup')]).includes(code)); assert.equal((await ask('boss@x.in')).http, 200); assert.equal(mails.length, 1, 'no second email within 30 seconds');
  // nobody can tell from the answers whether there is an account
  const known = await ask('a@x.in'), unknown = await ask('nobody@x.in'); assert.deepEqual(known, unknown); assert.equal(mails.length, 2); const wrong = sixOther(inMail()); assert.deepEqual(await prove('a@x.in', wrong), await prove('nobody@x.in', wrong)); assert.deepEqual((await prove('nobody@x.in', '1')).left, 1); assert.equal((await prove('nobody@x.in', '2')).code, 'locked');
  // wrong, late and used codes
  assert.deepEqual([(r = await prove('boss@x.in', sixOther(code))).http, r.code, r.left], [401, 'wrong', 2]); ahead += 301e3; assert.deepEqual([(r = await prove('boss@x.in', code)).http, r.code], [410, 'expired'], 'five minutes'); later();
  await ask('boss@x.in'); r = await prove('boss@x.in', inMail()); assert.equal(r.email, 'boss@x.in'); assert.equal((await prove('boss@x.in', inMail())).code, 'expired', 'a code works once'); ahead += 601e3; assert.equal((await set(r.pass, 'my newer password')).http, 410, 'ten minutes to choose the password'); later();
  for (let i = 0; i < 6; i++) await login(w, 'boss@x.in', 'a guess', w.boss ||= w.visitor('10.9.9.9')); assert.equal((await login(w, 'boss@x.in', 'a long password', w.boss)).http, 429);
  await ask('boss@x.in'); r = await prove('boss@x.in', inMail()); assert.equal((await set(r.pass, ' pasted with spaces ')).http, 200); assert.match(mails.at(-1).subject, /was changed/); assert.equal((await login(w, 'boss@x.in', 'pasted with spaces', w.boss)).http, 200, 'the wrong guesses from before are forgotten'); assert.equal((await login(w, 'boss@x.in', 'pasted with spaces ')).http, 200); assert.equal((await login(w, 'boss@x.in', 'a long password')).http, 401); later();
  // WhatsApp: only to the number of an account, and never to a customer's
  await enter(w); for (const n of ['9000000001', PHONE]) assert.equal((await ask(n, 'phone')).http, 200); assert.equal(chats.length, 0); assert.equal((await ask('+91 96267 00001', 'phone')).http, 200);
  const c = chats[0], sent = c.template.components[0].parameters[0].text; assert.deepEqual([c.path, c.key, c.to, c.template.name, c.template.components[1].parameters[0].text, c.template.components[1].sub_type], ['/v25.0/555/messages', 'Bearer wa-key', '919626700001', 'sparefixer_code', sent, 'url']); assert.match(sent, /^\d{6}$/);
  r = await prove('9626700001', sent, 'phone'); assert.equal(r.email, 'boss@x.in'); assert.equal((await set(r.pass, 'by whatsapp 123')).http, 200); const me = w.visitor(); assert.equal((await login(w, 'boss@x.in', 'by whatsapp 123', me)).http, 200); later();
  // an address that is not verified at Resend yet: the owner still gets it, and the admin's own test says what is wrong
  mailSays = (m) => (m.from.includes('resend.dev') && m.to[0] === 'boss@x.in' ? 200 : 403); let n = mails.length; await ask('boss@x.in'); await new Promise((d) => setTimeout(d)); assert.equal(mails.length, n + 1); assert.match(mails.at(-1).from, /onboarding@resend\.dev/);
  await ask('b@x.in'); await new Promise((d) => setTimeout(d)); assert.match((await me('GET', 'log')).log[0].what, /could not send a code by email: 403/); mailSays = () => 401; assert.match((await me('POST', 'trycode', { by: 'email' })).error, /not verified/); mailSays = () => 200; assert.equal((await me('POST', 'trycode', { by: 'email' })).http, 200); assert.equal((await me('POST', 'trycode', { by: 'phone' })).http, 200); assert.equal((await w.s1('POST', 'trycode', { by: 'email' })).http, 403);
  // not too many, and then the same for everybody, also with a dot somewhere else
  const dots = ['s.hop', 'sh.op', 'sho.p', 's.h.op', 'shop']; for (const d of dots) { ahead += 31e3; r = await ask(d + '@gmail.com'); } assert.equal(r.http, 429);
  let last; for (let i = 0; i < 6; i++) { ahead += 31e3; last = await ask('boss@x.in'); } assert.equal(last.http, 429); const one = w.visitor('10.8.8.8'); for (let i = 0; i < 11; i++) last = await ask(`x${i}@x.in`, 'email', one); assert.equal(last.http, 429);
  // without WhatsApp the code goes by SMS
  const t = await world({ SMS_KEY: 'k', SMS_URL: 'https://sms/' }); assert.equal((await t.b('GET', 'data')).codes.phone, 'SMS'); await t.visitor()('POST', 'forgot', { by: 'phone', to: '9626700001' }); assert.equal((await t.visitor()('POST', 'proof', { by: 'phone', to: '9626700001', code: sms['+919626700001'] })).email, 'boss@x.in');
}
// ---- 22. The admin's password stays as it is: a new start, a new version and the forms for other accounts do not touch it ----
{
  const w = await world(), hash = () => w.site.one("SELECT hash FROM accounts WHERE role = 'admin'").hash, before = hash(), again = (env = {}) => { const s = new SiteData(w.site.state, { ...w.site.env, ...env }); return (email, password) => s.fetch(new Request('https://x.test/api/login', { method: 'POST', headers: { origin: 'https://x.test' }, body: JSON.stringify({ email, password }) })).then((r) => r.status); };
  for (const env of [{}, {}, { SETUP_CODE: 'ANOTHER-SETUP-CODE-1' }, { SETUP_CODE: '' }]) assert.equal(await again(env)('boss@x.in', 'a long password'), 200, 'after a restart, and when the setup code is another one'); assert.equal(hash(), before);
  const id = w.site.one("SELECT id FROM accounts WHERE role = 'admin'").id, mine = { name: 'The Boss', email: 'boss@x.in', phone: '9626700001', role: 'admin' }; assert.equal((await w.b('PUT', 'accounts/' + id, { ...mine, password: 'filled in by the browser' })).http, 400); assert.equal((await w.b('PUT', 'accounts/' + id, mine)).http, 200); assert.equal(hash(), before);
  for (const go of [['POST', 'setup', { code: 'WRONG-SETUP-CODE-123', name: 'X', email: 'boss@x.in', password: 'taken over by X' }], ['POST', 'setup', { code: 'SETUP-CODE-FOR-TESTS', name: 'X', email: 'boss@x.in', password: 'taken over by X' }], ['POST', 'password', { password: 'taken over by X' }], ['PUT', 'accounts/' + id, { ...mine, password: 'taken over by X' }], ['POST', 'reset', { pass: '', password: 'taken over by X' }]]) for (const who of [w.visitor(), w.s1]) assert.ok((await who(...go)).http >= 400, go[1]); assert.equal(hash(), before); assert.equal(await again()('boss@x.in', 'a long password'), 200);
  // one Gmail mailbox, however it is typed. At any other provider the dots count.
  await w.b('POST', 'accounts', { name: 'Gmail shop', email: 'Spare.Shop@gmail.com', phone: '', role: 'seller', password: 'a password of a shop' }); for (const e of ['spareshop@gmail.com', 'SPARE.SHOP@Gmail.com', ' s.pareshop@gmail.com ']) assert.equal((await login(w, e, 'a password of a shop')).http, 200, e); assert.equal((await login(w, 'bo.ss@x.in', 'a long password')).http, 401); assert.equal((await w.b('POST', 'accounts', { name: 'Twice', email: 'spareshop@gmail.com', phone: '', role: 'seller', password: 'a password of a shop' })).http, 400, 'and no second account for it'); let last; const guess = w.visitor('10.7.7.7'); for (const e of ['s.pareshop', 'sp.areshop', 'spa.reshop', 'spar.eshop', 'spares.hop', 'sparesh.op', 'sparesho.p']) last = await login(w, e + '@gmail.com', 'a guess', guess); assert.equal(last.http, 429, 'another dot is not another chance'); assert.equal((await login(w, '', '')).http, 401);
}
console.log('All server checks passed: codes, accounts, own stock, orders, photos, delivery boys, stock, payments, returns and refunds, prices, price lists, part requests and forgotten passwords.');
