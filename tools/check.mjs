// npm test: checks the rules that decide fit, price, search and import.
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { lacks, canBuy, finishVehicle, fitFor, fromMrp, isQuick, lineProblem, nextQuestion, onePerPart, plain, priceFor, sameVehicle, typeItem, withId } from '../src/services/fitment.js';
import { correct, distance, findVehicle, searchParts, suggest } from '../src/services/search.js';
import { parseCsv, toCsv, totalText } from '../src/services/text.js';
import { compareOffers, costOf, priceState, sideOf } from '../src/services/prices.js';
import { missing, strength } from '../src/services/account.js';
import { cancelReason, delivers, reaches, REASONS, RETURN_REASONS } from '../src/data/delivery.js';
import { inIndia, readFound, readPlace, savedTowns, uniquePlaces } from '../src/services/address.js';
import { cancelled, isGone, moved, needsPhotos, nextSteps, orderJson, quote, stateOf, STATUSES } from '../src/services/orders.js';
import { judge } from '../src/services/photoCheck.js';
import { pick } from '../src/services/random.js';
import { perPeriod, splitBy, totals } from '../src/services/sales.js';
import { OSM } from '../src/services/osm.js';
import { CATEGORIES, GROUPED, kindsIn, subOf } from '../src/data/categories.js';
import { logoFile, TYPES } from '../src/data/types.js';
import { applies, PART_TYPES, partTypeByName } from '../src/data/partTypes.js';
import { POINTS } from '../src/data/hero.js';
import { SEE_THROUGH } from '../src/data/seeThrough.js';
import { LICENCES, MODELS } from '../src/data/models.js';
import { PHOTOS, PHOTO_LICENCES } from '../src/data/photos.js';
import { modelInAddress } from '../src/services/looking.js';
import { clean, cleanAccount, mobile, visible } from '../worker/rules.js';
import { inside, setWords, shown, tr } from '../src/i18n/index.js';

const root = new URL('../public/', import.meta.url), read = (n) => JSON.parse(readFileSync(new URL(`data/${n}.json`, root)));
const vehicles = read('vehicles'), parts = read('parts').items.map((p) => ({ ...p, sub: subOf(p) }));

// Answer the picker's questions with a chooser and return the vehicle.
const choose = (type, make, name, want) => {
  const model = vehicles[type][make].find((m) => m.m === name);
  let v = {};
  for (let i = 0; i < 12; i++) { const q = nextQuestion(model, type, v); if (q.done) return finishVehicle(type, make, model, q.values); v = { ...q.values, [q.ask]: q.options.includes(want[q.ask]) ? want[q.ask] : '' }; }
  throw Error('picker never finished');
};
// The picker finishes for every model and every year.
for (const type in vehicles) for (const make in vehicles[type]) for (const m of vehicles[type][make]) for (const [, y0, y1] of m.g) { assert(y0 <= y1, m.m); for (const year of [y0, y1]) assert(choose(type, make, m.m, { year }).id); }

const swift24 = choose('car', 'Maruti Suzuki', 'Swift', { year: 2024, gen: 'Swift', trans: '5MT', variant: '5MT:ZXI' });
const swift19 = choose('car', 'Maruti Suzuki', 'Swift', { year: 2019 });
const pads = parts.find((p) => p.partNo === '55810M50S00');
assert.equal(fitFor(pads, swift24).state, 'yes');
assert.equal(fitFor(pads, swift19).state, 'no', 'a 2024 part must not fit a 2019 car');
assert.equal(fitFor(pads, { ...swift24, variant: '' }).state, 'maybe', 'an unknown variant is never confirmed');
assert.equal(priceFor(pads, null).state, 'locked');
{ // the vehicle in use is known again, by model and, when one is said, by year
  const own = { type: 'car', make: 'Maruti Suzuki', model: 'Swift', year: 2022 }, ask = { type: 'car', make: 'Maruti Suzuki', model: 'Swift' };
  assert.deepEqual([sameVehicle(own, ask), sameVehicle(own, { ...ask, year: '2022' }), sameVehicle(own, { ...ask, year: 2018 }), sameVehicle(own, { ...ask, type: 'bike' }), sameVehicle(own, null), sameVehicle(null, ask)], [true, true, false, false, false, false]);
  // engine parts depend on the fuel and engine, brakes and lamps do not, and a polish depends on nothing
  const kind = (n) => typeItem(partTypeByName(n)); assert.deepEqual([isQuick(kind('Oil filters')), isQuick(kind('Brake pads')), isQuick(kind('Headlights')), kind('Car care').universal, kind('Brake pads').universal], [false, true, true, true, undefined]);
  // a part that the catalogue and three shops have is one entry: the cheapest that can be bought, and one that fits before one that does not
  const base = { id: 'c', brand: 'Bosch', partNo: 'F 1', universal: true }, shop = (id, price, stock, more) => ({ ...base, id, partNo: 'f-1', shopId: id, price, stock, ...more }), one = (...l) => onePerPart(l, own).map((p) => p.id);
  assert.deepEqual(one(shop('a', 90, 0), shop('b', 120, 3), shop('d', 100, 2), base), ['d']); assert.deepEqual(one(shop('a', 90, 0), base), ['a']); assert.deepEqual(one(shop('a', 90, 5, { universal: false, rules: [] }), shop('b', 120, 3), base), ['b']);
  assert.deepEqual(one(base, { ...base, id: 'x', partNo: '' }, { ...base, id: 'y', partNo: '' }), ['c', 'x', 'y']);
  // the profile window opens for a name or a number, never for the optional age alone
  assert.deepEqual([missing({ role: 'customer', name: 'Asha Raj', phone: '9812300001' }), missing({ role: 'customer', name: 'Customer 0001', phone: '9812300001' })], [[], ['name', 'age']]);
}
assert.equal(priceFor(pads, swift19).state, 'unlisted');
assert.equal(priceFor(pads, swift24).state, 'mrp');
assert.equal(priceFor({ ...pads, mrp: null }, swift24).state, 'unavailable');
assert.equal(priceFor({ universal: true, price: 400 }, null).amount, 400);
assert.equal(fitFor({ rules: [{ k: 'car|Tata|Tiago', d: 'Tiago diesel' }] }, { type: 'car', make: 'Tata', model: 'Tiago', fuel: 'Petrol' }).state, 'no');
// Every kind of part has one answer for a vehicle, without a price, and the fit survives the way through the checkout.
for (const t of PART_TYPES) for (const v of [swift24, choose('bike', 'Bajaj', 'Pulsar NS160', { year: 2022 })]) {
  const item = { asType: t }, state = applies(t, v.type, v) ? 'maybe' : 'no';
  assert.equal(fitFor(item, v).state, state, t.name); assert.equal(fitFor(item, withId(plain(v))).state, state, t.name);
  assert.equal(priceFor(item, v).state, state === 'no' ? 'unlisted' : 'unavailable'); assert.equal(priceFor(item, null).state, 'locked');
}
// The Swift 2022 petrol manual from the bug report: nothing for motorcycles, diesels or other years, and only the maker's own list for this engine counts as verified.
{
  const swift22 = choose('car', 'Maruti Suzuki', 'Swift', { year: 2022, fuel: 'Petrol', trans: 'MT' }), all = parts.map((p) => ({ ...p, sub: subOf(p) })), mine = all.filter((p) => fitFor(p, swift22).state !== 'no');
  assert(mine.length > 40 && mine.every((p) => applies(partTypeByName(p.sub), 'car', swift22)));
  const sureOf = (v) => all.filter((p) => fitFor(p, v).state === 'yes').map((p) => p.partNo).sort().join(' '), k12n = '09482M00651 15410M68P00 16510M65L10 17521M68PA0 53200M54T00 55810M50S00 71711M55R00-5PK 71810M55R10-5PK';
  assert.equal(sureOf(swift22), k12n); assert.equal(sureOf({ ...swift22, trans: 'AMT' }), k12n); assert.equal(sureOf({ ...swift22, year: 2023 }), '', 'the maker’s list ends in 2022'); assert.equal(sureOf({ ...swift22, fuel: '' }), '', 'an unknown fuel is never confirmed'); assert(!sureOf({ ...swift22, fuel: 'CNG' }).includes('15410M68P00'));
  const old = { ...swift22, year: 2019, gen: 'Swift [2018-2021]' }; assert.equal(sureOf(old), '09482M00636 15410M68P00 16510M68K20 55810M55R01 71711M55R00-5PK'); assert.equal(sureOf({ ...old, trans: 'AMT' }), '', 'one automatic version is missing in the list'); assert.equal(sureOf({ ...old, trans: '' }), '');
  assert(mine.every((p) => !/\(D\)|\(2018\.01 ?-2020|2011\.08|2005\.06/.test(fitFor(p, swift22).rule.d)));
  const type = (n) => PART_TYPES.find((t) => t.name === n), at = (n, v) => applies(type(n), v.type, v);
  assert(!['Chain and sprocket kits', 'Drive chains', 'Kick-start parts', 'Battery packs', 'Glow plugs', 'CVT belts'].some((n) => at(n, swift22)) && at('Clutch plates', swift22));
  const auto = { ...swift22, trans: 'CVT' }; assert(!at('Clutch plates', auto) && !at('Clutch cables', auto) && at('CVT belts', auto));
  // Dates, emission stages and gearboxes that only the maker's wording has.
  const says = (d, v, more) => fitFor({ rules: [{ k: 'car|Maruti Suzuki|Swift', d, ...more }] }, { ...swift22, ...v }).state;
  assert.deepEqual([says('Swift 1.2 (P) 61 Kw (2011.08 -2018.11)'), says('Swift (P) (2018.01-->)'), says('SWIFT BS-VI'), says('Swift BS IV'), says('Swift-14-18'), says('Swift 1.2 AMT'), says('Swift 1.2 AMT', { trans: 'AMT' }), says('Swift MT-15')], ['no', 'maybe', 'maybe', 'no', 'no', 'no', 'maybe', 'maybe']);
  // An electric car never gets a part recorded for the petrol one, nor the other way round.
  const nexon = (fuel, d) => fitFor({ rules: [{ k: 'suv|Tata|Nexon', d }] }, { type: 'suv', make: 'Tata', model: 'Nexon', year: 2022, fuel, ev: fuel === 'Electric' }).state;
  assert.deepEqual([nexon('Electric', 'Nexon 1.2'), nexon('Electric', 'Nexon EV'), nexon('Petrol', 'Nexon 1.5 diesel')], ['no', 'maybe', 'no']);
}
// Buying needs a shop's price and stock, and a part that fits.
const cartLine = (state, product, vehicle = null, qty = 1) => ({ product, vehicle, qty, price: { state } }), fine = { price: 500, stock: 3 };
assert.equal(lineProblem(cartLine('price', fine, swift24)), '');
const listedAt = (p) => ({ sellerId: 'x', shopId: 's', shop: {}, ...p }); // listed by a shop
for (const l of [cartLine('mrp', listedAt({ mrp: 500, stock: null })), cartLine('unavailable', listedAt({ stock: 5 })), cartLine('price', listedAt({ price: 500, stock: null })), cartLine('price', listedAt({ price: 500, stock: 0 })), cartLine('price', listedAt(fine), null, 4), cartLine('unlisted', fine, swift24), cartLine('gone'), cartLine('mrp', { mrp: 500, hidden: true }), cartLine('unlisted', { mrp: 500 }, swift24), cartLine('locked', { mrp: 500 })]) assert(lineProblem(l), JSON.stringify(l).slice(0, 90));
assert.deepEqual([totalText(500, 0), totalText(500, 2), totalText(0, 1)], ['₹500', '₹500 + 2 to confirm', 'To be confirmed']);
assert.equal(lineProblem(cartLine('mrp', { mrp: 500 }, swift24)), '', 'a part no shop has listed can be ordered for the vehicle it fits');
// Every shop moves its own part of an order, and the order is as far as its slowest part. What is cancelled is not paid for.
const two = { id: 'SF9', status: 'Placed', fee: 40, total: 640, log: [], lines: [{ price: 500, qty: 1, shopId: 's' }, { price: 50, qty: 2, shopId: 't' }] }, ahead = moved(two, STATUSES[1], ['s']);
assert.deepEqual([ahead.status, stateOf(ahead, 's'), stateOf(ahead, 't'), moved(ahead, STATUSES[1], ['t']).status], ['Placed', 'Confirmed', 'Placed', 'Confirmed']);
const half = cancelled(ahead, ['t'], 'why').order, none = cancelled(half, ['s'], 'why').order, paidOne = cancelled({ ...two, paid: 'pay_1' }, ['t'], 'why').order;
assert.deepEqual([half.status, half.total, none.status, none.total, paidOne.total, paidOne.refunds[0].amount, cancelled(paidOne, ['s'], 'why').order.refunds[1].amount], ['Confirmed', 540, 'Cancelled', 540, 640, 100, 540]);
// Declined and Cancelled are told apart, and a courier is only one of two ways on.
assert.deepEqual([cancelled(two, ['s', 't'], '', 'Declined').order.status, cancelled(cancelled(two, ['s'], '', 'Declined').order, ['t'], '').order.status, ['Declined', 'Cancelled', 'Delivered'].map(isGone), nextSteps({ ...two, status: 'Packed' }, 's'), nextSteps({ ...two, status: 'Shipped' }, 's'), nextSteps({ ...two, status: 'Declined' }, 's')], ['Declined', 'Cancelled', [true, true, false], ['Out for delivery', 'Shipped'], ['Out for delivery'], []]);
// Sales: what was stopped does not count, revenue is money that came in, and a day begins at midnight in India.
{
  const late = Date.parse('2026-12-28T23:30:00+05:30'), next = Date.parse('2026-12-29T00:30:00+05:30'), o = (more, at = next) => ({ id: 'SF' + at, at, status: 'Placed', total: 0, fee: 0, log: [], lines: [{ price: 100, qty: 2, shopId: 's', shop: 'A', productId: 'x' }, { price: null, qty: 1, shopId: 't', shop: 'B' }], ...more });
  const list = [o({ total: 200 }, late), o({ status: 'Delivered', total: 240, fee: 40 }), o({ status: 'Cancelled' }), o({ status: 'Declined' }), o({ paid: 'p1', total: 200, refunds: [{ amount: 50, status: 'processed', payment: 'p1' }, { amount: 200, status: 'processed', payment: 'twice' }] })], t = totals(list);
  assert.deepEqual([t.orders, t.active, t.completed, t.cancelled, t.declined, t.sales, t.revenue, t.pending, t.refunded, Math.round(t.average)], [5, 2, 1, 1, 1, 640, 390, 200, 250, 213]);
  const days = perPeriod(list, 'day', next); assert.deepEqual([days.length, days.at(-1).sales, days.at(-2).sales, days.at(-1).orders], [14, 440, 200, 4]); for (const k of ['week', 'month', 'year']) assert.equal(perPeriod(list, k, next).at(-1).sales, 640, k); assert.equal(perPeriod(list, 'week', Date.parse('2026-12-27T12:00:00+05:30')).at(-1).sales, 0, 'a week begins on Monday');
  assert.deepEqual(splitBy(list, (l) => l.shop), [['A', 600]]);
}
// A part that is picked up is never “shipped”, and one that is sent never waits at the shop. A price from the MRP is never above it.
const way = (method) => { const seen = []; let o = { status: 'Placed', log: [], lines: [{ price: 1, qty: 1, shopId: 's', method }] }, at; while (([at] = nextSteps(o, 's')) && at) { seen.push(at); o = moved(o, at); } return seen.join(); };
assert.deepEqual([way('pickup'), way('delivery')], ['Confirmed,Processing,Packed,Ready for pickup,Delivered', 'Confirmed,Processing,Packed,Out for delivery,Delivered']);
assert.deepEqual([fromMrp(290, 0), fromMrp(123.5, 0), fromMrp(290, 10), fromMrp(99, 15), fromMrp(.6, 0)], [290, 123, 261, 84, .6]);
// What is missing decides which button a part gets.
assert.deepEqual([[], [{ price: 5, stock: null }], [{ price: null, stock: 4 }], [{ price: 5, stock: 0 }], [{ price: 5, stock: 0 }, { price: 6, stock: null }]].map(lacks), ['quote', 'stock', 'price', 'back', 'stock']);
assert(['625001', '626203', '628501'].every((p) => delivers(p)) && !['600001', '625531', '', undefined].some((p) => delivers(p)));
// A roadside stop is reached by its spot, a home only by its PIN code.
const onRoad = (lat, lng, pin = '') => reaches({ kind: 'roadside', pin, point: { lat, lng } });
assert(onRoad(9.25, 77.97) && onRoad(9.195, 77.852) && !onRoad(8.7289, 77.708) && !onRoad(13.08, 80.27) && !reaches({ kind: 'home', pin: '', point: { lat: 9.25, lng: 77.97 } }));
// Why an order is cancelled: the text counts only for “Other reason”.
assert.deepEqual([cancelReason('Ordered by mistake', 'left over'), cancelReason('Other reason', ' '), cancelReason('Other reason', ' Moving house '), cancelReason('made up')], [{ reason: 'Ordered by mistake' }, { error: 'Tell us why you are cancelling' }, { reason: 'Other reason: Moving house' }, { error: 'Choose a reason' }]);
assert.equal(REASONS.length, 14);
// The checkout of the demo store: a part without a price is refused, and what cannot be bought says why.
const stock = { a: { id: 'a', name: 'Pad', price: 500, universal: true, stock: 3, shopId: 's', sellerId: 'x', shop: { id: 's', name: 'Shop', pickup: true } }, b: { id: 'b', name: 'Plug', universal: true, stock: 2, shopId: 's', sellerId: 'x' }, c: { id: 'c', name: 'Belt', universal: true, mrp: 300 } };
stock.b.shop = stock.a.shop;
const shopStore = { data: { addresses: [{ id: 'in', pin: '625001' }, { id: 'out', pin: '600001' }] }, settings: { deliveryFee: '40' }, reviews: [], shopById: new Map([['s', stock.a.shop]]), productById: new Map(Object.entries(stock)) };
const asked = (list, more) => quote(shopStore, { items: list.map(([offerId, qty]) => ({ offerId, qty, vehicle: null })), ...more });
assert.deepEqual([asked([['a', 2], ['b', 1]]).total, asked([['a', 2]], { methods: { s: 'pickup' } }).total], [1040, 1000]);
assert.deepEqual([asked([['a', 4]]).lines[0].problem, asked([['b', 1]]).lines[0].problem, asked([['gone', 1]]).lines[0].problem], ['Only 3 left', 'No shop has given a price yet', 'This part is no longer sold']);
// No shop has the belt: it is ordered without a price or a date, never at its MRP.
const belt = asked([['a', 1], ['c', 2]], { addressId: 'in' }); assert.deepEqual([belt.open, belt.subtotal, belt.total, belt.lines[1].price, belt.lines[1].mrp, belt.lines[1].problem, belt.shops[1].name, belt.shops[1].expected, belt.shops[1].method], [1, 500, 540, null, 300, '', 'Sparefixer', null, 'delivery']);
assert.deepEqual(asked([['a', 2], ['a', 2]]).lines.map((l) => l.problem), ['', 'Only 3 left']); // the same part for two vehicles counts together
assert(asked([['a', 1]], { addressId: 'out' }).shops[0].problem && !asked([['a', 1]], { addressId: 'in' }).shops[0].problem);
const saved = (status) => orderJson({ id: 'SF1', status, log: [{ status, at: 1 }], total: 540, fee: 40, lines: [{ name: 'Pad', qty: 1, price: 500, shopId: 's' }, { name: 'Plug', qty: 1, price: null }] }, shopStore);
assert.deepEqual([saved('Packed').parts.length, saved('Packed').open, saved('Packed').parts[0].canCancel, saved('Shipped').parts[0].canCancel, saved('Out for delivery').status], [2, 1, true, false, 'out_for_delivery']);
assert(canBuy({ price: 9, stock: 1 }) && ![{ price: 9, stock: null }, { mrp: 9, stock: 5 }, { price: 9, stock: 5, paused: true }, { price: 0, stock: 5 }].some(canBuy));

// Catalogue integrity.
for (const p of parts) { assert(CATEGORIES.some((c) => c.id === p.cat)); for (const r of p.rules) { const [t, mk, m] = r.k.split('|'); assert(vehicles[t]?.[mk]?.some((x) => x.m === m), r.k); } }
const has = (path) => existsSync(new URL('images/' + path, root));
for (const p of parts) { assert(!p.img || has('products/' + p.img), p.img); assert(p.img || partTypeByName(p.sub), `${p.name} has no picture`); }
assert.equal(new Set(parts.map((p) => p.id)).size, parts.length);

// Every part type has its page details and a picture, and every vehicle gets a full parts list.
const pictured = (pic) => (PHOTOS[pic] ? existsSync(new URL(PHOTOS[pic].file, root)) : has(`parts/${pic}.webp`) && has(`models/${pic}.glb`));
// Phones get a copy of each part picture that is 480 px wide.
for (const dir of ['parts', 'photos']) for (const f of readdirSync(new URL(`images/${dir}/`, root))) assert(f === 'hero.webp' || has(`small/${dir}/${f}`), `images/small/${dir}/${f} is missing: make a copy of images/${dir}/${f}, 480 px wide`);
for (const c of CATEGORIES) { assert(pictured(c.pic), c.pic); for (const [s] of c.subs) assert(partTypeByName(s), s); }
// Every kind of part is in a group that customers see, and a hidden category leaves its parts out.
const grouped = new Set(GROUPED.flatMap(kindsIn)); for (const t of PART_TYPES) assert(grouped.has(t.name), `${t.name} is in no group`);
for (const g of GROUPED) { assert(pictured(g.pic) && !CATEGORIES.some((c) => c.id === g.id), g.id); for (const s of [...g.subs, ...kindsIn(g)]) assert(partTypeByName(s), s); }
{ const lights = CATEGORIES.find((c) => c.id === 'lighting'); lights.hidden = true; assert(!kindsIn(GROUPED[0]).includes('Headlights') && kindsIn(GROUPED[0]).includes('Mirrors')); delete lights.hidden; }
for (const t of PART_TYPES) { assert(pictured(t.pic), t.pic); assert(t.does && t.signs.length && t.match, t.name); }
for (const t of TYPES) { assert(!t.pic || pictured(t.pic), t.pic); for (const ev of [false, true]) assert(PART_TYPES.filter((p) => applies(p, t.id, { ev })).length > 50, t.id); }
const names = (type, o) => PART_TYPES.filter((p) => applies(p, type, o)).map((p) => p.name);
assert(!names('scooter', { ev: true }).some((n) => ['Spark plugs', 'Engine oils', 'Exhausts'].includes(n)) && names('scooter', { ev: true }).includes('Motor controllers'));
assert(!names('car', { fuel: 'Petrol' }).includes('Glow plugs') && !names('car', { fuel: 'Diesel' }).includes('Spark plugs') && !names('car', {}).includes('Battery packs'));
for (const t in vehicles) for (const mk in vehicles[t]) { const l = logoFile(mk, t); if (l) assert(existsSync(new URL('images/brands/' + l, root)), l); for (const m of vehicles[t][mk]) for (const g of [...m.g, [0, 0, 0, m.like?.[1]]]) if (g[3]) assert(existsSync(new URL('images/vehicles/' + g[3], root)), g[3]); }

// Search, including spelling mistakes.
const find = (q, list = parts) => searchParts(q, list, vehicles);
assert(find('Swift 2020 brake pads').results.length > 0);
assert.equal(find('Swift 2020 brake pads').vehicle.model.m, 'Swift');
assert(find('swfit brake pads').vehicle?.model?.m === 'Swift');
assert(find('55810M50S00').results[0] === pads && find('55810-m50s00').results[0] === pads);
assert(find('brake shos').results.every((p) => /shoe/i.test(p.name + p.sub)) && find('brake shos').results.length);
assert.equal(find('zzzzzz').results.length, 0);
assert.equal(findVehicle('Honda Activa air filter', vehicles).model.m, 'Activa');
assert.equal(findVehicle('Royal Enfield Classic 350 clutch plate', vehicles).model.m, 'Classic 350');
assert.equal(findVehicle('Toyota Fortuner oil filter', vehicles).model.m, 'Fortuner');
assert.equal(findVehicle('Tata Ace fuel filter', vehicles).model.m, 'Ace');
assert.equal(distance('brkae', 'brake', 2), 1);
const only = (q, sub) => { const r = find(q).results; return r.length > 0 && r.every((p) => partTypeByName(subOf(p)).name === sub); };
assert(only('disc pad', 'Brake pads') && only('head lamp', 'Headlights') === only('headlight', 'Headlights') && only('shocker', 'Shock absorbers') === only('shock absorber', 'Shock absorbers') && find('cam belt').results.length === find('timing belt').results.length);
// What someone meant. Known words, numbers and part numbers stay, and nothing is made up for a word that is like no other.
{
  const say = (q) => { const c = correct(q, { products: parts, vehicles }); return c.changed ? c.text : ''; };
  assert.deepEqual(['Engin oill', 'Break pad', 'Headlmp', 'hundai creta cluch plate', 'swfit 2022 oil filtr', 'Marooti suzki', 'hed light', 'bettery', 'royal enfild bullet'].map(say), ['Engine Oil', 'Brake Pad', 'Headlamp', 'Hyundai Creta Clutch Plate', 'Swift 2022 Oil Filter', 'Maruti Suzuki', 'Head Light', 'Battery', 'Royal Enfield Bullet']);
  for (const q of ['Audi', 'brake pads', 'front bumper', 'air filter', 'F 002 H23 605', '55810M50S00', 'activa 6g', 'xyzzyq', 'left mirror for my swift']) assert.equal(say(q), '', q);
  assert.equal(find('front bumper').vehicle, null, '“front” is not a Fronx'); assert.equal(find('Audi').vehicle.make, 'Audi'); assert(suggest('Engin oill', { products: parts, vehicles, shops: [] })[0].label === 'Engine Oil');
  assert.equal(searchParts('brak pds', parts, vehicles, true).results.length, 0, 'the words as they were typed'); assert(searchParts('brake pad', parts, vehicles, true).results.length > 50);
}
// Suggestions for a car never offer a motorcycle part, whatever is typed.
const offered = (q, mine) => suggest(q, { products: parts.map((p) => ({ ...p, sub: subOf(p) })), vehicles, shops: [], mine }).map((x) => x.label);
assert(offered('chain sprocket').some((l) => /Chain and sprocket/.test(l)) && !offered('chain sprocket', swift24).some((l) => /sprocket/i.test(l)) && offered('brake pads', swift24).includes('Brake pads for Swift'));

// The address of a pin, with real answers of the map service. The road through Kovilpatti must not read like a street in Kanniyakumari.
{
  const at = (lat, lng, box, address) => readPlace({ lat, lon: lng, boundingbox: box, address: { country_code: 'in', state: 'Tamil Nadu', ...address } }, { lat, lng }), nh7 = 'Varanasi - Kanniyakumari Road (Old NH7)';
  const stand = at(9.17489, 77.86582, ['9.1749836', '9.1750836', '77.8658775', '77.8659775'], { amenity: 'Kovilpatti Town Bus Stand', road: nh7, town: 'Kovilpatti', county: 'Kovilpatti', state_district: 'Thoothukudi', postcode: '628501' });
  assert.equal(stand.text, 'Old NH7 highway, Kovilpatti, Thoothukudi district, Tamil Nadu 628501'); assert.equal(stand.landmark, 'Kovilpatti Town Bus Stand');
  const train = at(9.18262, 77.87306, ['9.1776185', '9.1876185', '77.8680646', '77.8780646'], { railway: 'Kovilpatti', road: nh7, town: 'Kovilpatti', state_district: 'Thoothukudi', postcode: '628502' }); assert.equal(train.landmark, 'Kovilpatti railway station');
  const middle = at(9.1717, 77.8689, ['9.1719810', '9.1773510', '77.8664102', '77.8700785'], { road: 'Paruvakudi - Kovilpatti - Ettayapuram - Vilathikulam - Vembar Road', town: 'Kovilpatti', state_district: 'Thoothukudi', postcode: '628501' }); assert.equal(middle.street, 'Paruvakudi to Vembar road');
  const rural = at(9.25, 77.97, ['9.2493939', '9.2526002', '77.9643152', '77.9701482'], { county: 'Sattur', state_district: 'Virudhunagar', postcode: '626205' }); assert.deepEqual([rural.known, rural.text], [false, 'Sattur taluk, Virudhunagar district, Tamil Nadu 626205']);
  assert.equal(at(9.47, 77.939, ['9.4583666', '9.4745820', '77.9316060', '77.9382677'], { road: 'NH44', village: 'Vachchakkarapatti Chattram', county: 'Virudhunagar', postcode: '626204' }).street, 'NH44 highway');
  // An answer from 1 km away gives no street, and one from another town gives nothing at all.
  const off = (km) => readPlace({ lat: 9.17, lon: 77.86, boundingbox: ['9.17', '9.17', '77.86', '77.86'], address: { road: 'Main Road', town: 'Kovilpatti' } }, { lat: 9.17 + km / 111, lng: 77.86 });
  assert.deepEqual([off(0.1).street, off(1).street, off(1).city, off(9).city], ['Main Road', '', 'Kovilpatti', '']);
  assert(inIndia({ lat: 9.17, lng: 77.86 }) && !inIndia({ lat: 77.86, lng: 9.17 }) && !inIndia(null));
  // “Kovilpatti” is one town, its station and four other places. The taluk around the town is not listed a second time.
  const f = (id, name, lat, lon, district, more) => ({ osm_type: 'n', osm_id: id, name, lat, lon, address: { state: 'Tamil Nadu', state_district: district, ...more?.address }, ...more, address: { state: 'Tamil Nadu', state_district: district, ...more?.address } });
  const list = [f(1, 'Kovilpatti', 9.17559, 77.8687, 'Thoothukudi', { addresstype: 'town', address: { town: 'Kovilpatti' } }), f(2, 'Kovilpatti', 9.18, 77.8731, 'Thoothukudi', { category: 'railway', address: { town: 'Kovilpatti', postcode: '628502' } }), f(3, 'Kovilpatti', 9.0653, 77.8305, 'Thoothukudi', { category: 'boundary' }), f(1, 'Kovilpatti', 9.17559, 77.8687, 'Thoothukudi'), f(4, 'Kovilpatti', 10.4, 78.8, 'Pudukkottai', { address: { postcode: '622005' } }), f(5, 'Kovilpatti', 10.2, 78.2, 'Dindigul')].map(readFound);
  const seen = uniquePlaces(list, { lat: 10.38, lng: 78.8 }); assert.deepEqual(seen.map((p) => p.id), ['n:4', 'n:5', 'n:2', 'n:1']); assert.equal(seen[0].note, 'Pudukkottai district, Tamil Nadu, 622005'); assert(!uniquePlaces(list).some((p) => p.id === 'n:3'));
  const towns = savedTowns(read('towns'), 'kovilpatti'); assert(towns.length === 2 && towns[0].note !== towns[1].note, towns.map((t) => t.note).join());
}

// A photo that is dark, blank or blurred is told apart from one that shows something.
{
  const w = 60, shot = (f) => Float32Array.from({ length: w * w }, (_, i) => f(i % w, Math.floor(i / w))), sharp = (x, y) => ((x >> 2) + (y >> 2)) % 2 * 200 + 20;
  assert.deepEqual(judge(shot(sharp), w), {}); assert(judge(shot(() => 5), w).bad.includes('dark') && judge(shot(() => 130), w).bad && judge(shot((x, y) => 120 + 60 * Math.sin(x / 9) * Math.cos(y / 9)), w).warn);
  assert.deepEqual([{ cat: 'brakes' }, { cat: 'brakes', universal: true }, { cat: 'lubricants' }].map(needsPhotos), [true, false, false]);
}
// CSV round trip, quotes and formula safety.
const rows = [{ name: 'Pad "front", set', note: 'two\nlines', price: '-5', evil: '=1+1' }];
const back = parseCsv(toCsv(['name', 'note', 'price', 'evil'], rows));
assert.deepEqual(back, [{ ...rows[0], evil: "'=1+1" }]);

// Haversine: Chennai to Madurai is about 425 km in a straight line.
const d = OSM.meters({ lat: 13.0827, lng: 80.2707 }, { lat: 9.9252, lng: 78.1198 }) / 1000;
assert(d > 415 && d < 430);
// The moving wheel on the homepage: every step has its pictures and a place for all seven labels.
assert(POINTS.length === 36 && POINTS.every((p) => p.length === 7 && p.flat().every(Number.isFinite)));
for (const f of ['shut', 'open', 'shut-s', 'open-s', 'bay', 'shop', 'map', ...POINTS.flatMap((_, i) => [`l/${i}`, `s/${i}`])]) assert(existsSync(new URL(`images/hero/${f}.webp`, root)), `images/hero/${f}.webp is missing`);
// The see-through car and bike: the list beside each one names exactly the parts that are inside it, and every one has a page.
// Every model file is in the list of models, and a real one names its maker, its source and a licence that allows a shop.
assert.deepEqual(readdirSync(new URL('images/models/', root)).filter((f) => f.endsWith('.glb')).sort(), Object.values(MODELS).map((m) => m.file.split('/').pop()).sort());
for (const m of Object.values(MODELS)) { assert(m.name && m.category && m.fits && m.scale && existsSync(new URL(m.thumbnail, root)), m.id); if (m.real) assert(m.by && m.source.startsWith('https://') && m.licence in LICENCES, m.id); }
// A page that names a model hands it to the vehicle questions, with spaces in the name put back.
const grande = { type: 'scooter', make: 'TVS', model: 'Jupiter Grande' };
assert.deepEqual(modelInAddress({ pathname: '/brands/scooter/TVS/Jupiter%20Grande', search: '' }), grande);
assert.deepEqual(modelInAddress({ pathname: '/part/brake-discs', search: '?type=scooter&make=TVS&model=Jupiter%20Grande' }), grande);
for (const pathname of ['/', '/brands/scooter/TVS', '/brands/scooter/TVS/%']) assert.equal(modelInAddress({ pathname, search: '?type=scooter' }), null);
// Every photo has its file and no old drawing beside it, and names its source and a licence that allows a shop. Where the licence asks for a name, there is one.
assert.deepEqual(readdirSync(new URL('images/photos/', root)).sort(), Object.values(PHOTOS).map((p) => p.file.split('/').pop()).sort());
for (const p of Object.values(PHOTOS)) { assert(p.source.startsWith('https://') && p.licence in PHOTO_LICENCES && (p.by || !/^(CC BY|Free)/.test(p.licence)), p.name); assert(!has(`parts/${p.name}.webp`) && !has(`models/${p.name}.glb`), `${p.name} still has its old drawing`); }
for (const [kind, groups] of Object.entries(SEE_THROUGH)) {
  const glb = readFileSync(new URL(`images/models/${kind === 'body' ? 'concept-car' : `see-through-${kind}`}.glb`, root)), { scenes, nodes } = JSON.parse(glb.subarray(20, 20 + glb.readUInt32LE(12)));
  const listed = groups.flatMap(([, list]) => list); for (const [pic, type] of listed) assert(type, `${pic} has no page`);
  assert.deepEqual(listed.map(([pic]) => pic).sort(), scenes[0].nodes.map((i) => nodes[i].name).filter((n) => !['shell', 'lines', 'body'].includes(n)).sort());
  assert(has(`hero/see-${kind}.webp`));
}
// The server: who may change what, and what visitors get to see.
{
  const boss = { id: 'acc-1', role: 'admin' }, ravi = { id: 'acc-2', role: 'seller' }, mala = { id: 'acc-3', role: 'mechanic' }, no = (f, status = 400) => assert.throws(f, (e) => e.status === status);
  const form = { name: 'Ravi Motors', owner: 'Ravi', gst: 'SECRET', phone: '9876543210', opens: '09:00', closes: '20:00', address: '1 Main Road', city: 'Madurai', state: 'Tamil Nadu', pin: '625001', point: { lat: 9.9, lng: 78.1 }, photos: ['web-1a', 'https://bad.example/x.png'] };
  const shop = clean('shops', 'shop-1111', { ...form, sellerId: 'acc-1', hidden: true, role: 'admin' }, ravi);
  assert.deepEqual([shop.sellerId, shop.hidden, shop.role, shop.photos, shop.slug], ['acc-2', false, undefined, ['web-1a'], 'ravi-motors-1111']);
  assert.equal(clean('shops', 'shop-1111', { ...form, sellerId: 'acc-3', hidden: true }, boss, shop).sellerId, 'acc-3');
  no(() => clean('shops', 'shop-1111', form, mala, shop), 403); no(() => clean('shops', 'shop-1111', { ...form, point: null }, ravi)); no(() => clean('accounts', 'acc-1', {}, boss), 404); no(() => clean('settings', 'site', {}, ravi), 403);
  const part = { name: 'Brake pad', brand: 'Bosch', partNo: 'F002', cat: 'brakes', price: 500, rules: [{ k: 'car|Tata|Nexon', y0: 2018, fuel: 'Diesel', x: {} }], shopId: 'shop-1111' };
  assert.deepEqual(clean('products', 'sp-1', part, boss, null, shop).rules, [{ k: 'car|Tata|Nexon', y0: 2018, fuel: 'Diesel' }]); assert.equal(clean('products', 'sp-1', part, boss, null, shop).sellerId, 'acc-2');
  no(() => clean('products', 'sp-1', part, mala, null, shop), 403); no(() => clean('products', 'sp-1', { ...part, price: '500' }, ravi, null, shop));
  // Every fitment detail in our own catalogue survives being saved online.
  for (const p of parts) assert.deepEqual(clean('products', 'sp-1', { ...part, rules: p.rules }, ravi, null, shop).rules, p.rules);
  no(() => cleanAccount({ name: 'Ravi', email: 'ravi@x.in', role: 'boss', password: 'long enough 1' })); no(() => cleanAccount({ name: 'Ravi', email: 'ravi@x.in', role: 'seller', password: 'short' }));
  assert.deepEqual(['+91 98765 43210', '098765-43210', '919876543210', '9198765432'].map(mobile), ['9876543210', '9876543210', '9876543210', '9198765432']); for (const v of ['', '12345', '5876543210', '+1 2025550123', "9876543210' OR 1"]) no(() => mobile(v));
  no(() => clean('shops', 'shop-3333', form, { id: 'acc-4', role: 'customer' }), 403);
  const all = { shops: [shop, { ...shop, id: 'shop-2222', hidden: true }], products: [{ id: 'a', shopId: 'shop-1111' }, { id: 'b', shopId: 'shop-2222' }] }, seen = visible(all, null);
  assert.deepEqual([seen.shops.length, seen.products.length, seen.shops[0].gst, seen.shops[0].owner], [1, 1, undefined, undefined]); assert.equal(visible(all, ravi).shops[1].gst, 'SECRET');
}

// Tamil and Hindi: the same texts in both, nothing lost on the way, and names, codes and saved answers stay as they are.
{
  const read = (l) => JSON.parse(readFileSync(new URL(`../src/i18n/${l}.json`, import.meta.url))), ta = read('ta'), hi = read('hi'), holes = (x) => (x.match(/#|[{<]\d[}>]/g) || []).sort().join();
  assert.deepEqual(Object.keys(ta), Object.keys(hi)); for (const words of [ta, hi]) for (const [k, to] of Object.entries(words)) assert(to && holes(k) === holes(to), k);
  const missing = new Set(); globalThis.__miss = missing;
  for (const words of [ta, hi]) {
    setWords(words); const same = (a, b) => assert.equal(tr(a), b);
    for (const t of PART_TYPES) for (const x of [t.name, t.does, ...t.signs, `${t.match}.`]) tr(x); for (const c of CATEGORIES) tr(c.name); for (const g of GROUPED) tr(g.name); for (const x of [...STATUSES, ...REASONS, ...RETURN_REASONS]) tr(x);
    same('About brake pads', words['About {0}'].replace('{0}', words['Brake pads'])); same('12 parts', words['# parts'].replace('#', '12')); same('many parts', 'many parts'); same('Bosch', 'Bosch'); same('SFMY8NY3OL516', 'SFMY8NY3OL516');
    same('No charge. We tell you when it is ready.', `${words['No charge.']} ${words['We tell you when it is ready.']}`);
    assert.deepEqual(inside(['Order ', 'SF1', ' is now ', 'delivered']), words['Order {0} is now {1}'].replace('{0}', 'SF1').replace('{1}', words.Delivered)); const link = { a: 1 }; assert(inside(['See ', link]).includes(link)); assert(inside(['Thank you, ', 'Asha', '. ', link]).includes(link));
    assert.equal(shown('option', { children: 'Tamil Nadu' }).value, 'Tamil Nadu'); assert.equal(shown('input', { placeholder: 'PIN code', value: 'Car' }).value, 'Car');
  }
  assert.deepEqual([...missing].filter((x) => !['many parts', 'Bosch', 'SF1', 'Asha', 'See'].includes(x)), []); setWords(null); delete globalThis.__miss; assert.equal(tr('Add to cart'), 'Add to cart');
}

// Prices: how old they are, what an offer costs in all, and in which order the shops are shown.
{
  const now = 1e12, day = 864e5, of = (id, price, more = {}, shop = {}) => ({ id, price, stock: 5, priceAt: now, shop, ...more }), ids = (list, by, set = { deliveryFee: '40' }) => compareOffers(list, by, set, now).map((p) => p.id).join('');
  assert.deepEqual([0, .9, 1.1, 29.9, 30].map((d) => priceState(of('a', 5, { priceAt: now - d * day }), now).state), ['new', 'new', 'known', 'known', 'old']); assert.equal(priceState(of('a', null), now).state, 'none'); assert.equal(priceState({ price: 5, at: now - 40 * day }, now).state, 'old', 'a price from before dates were kept counts from the day it was added');
  assert.deepEqual([costOf(of('a', 100), { deliveryFee: '40' }), costOf(of('a', 100), { deliveryFee: '' }), costOf(of('a', 100, {}, { delivers: false }), { deliveryFee: '40' })].map((c) => [c.fee, c.total]), [[40, 140], [null, 100], [0, 100]]);
  const a = of('a', 200, { kind: 'OEM', stock: 2, metres: 900 }, { deliveryDays: 5 }), b = of('b', 180, { kind: 'Aftermarket', metres: 100 }, { deliveryDays: 2 }), c = of('c', 190, { kind: 'OES', stock: 9 }, { delivers: false }), d = of('d', 100, { stock: 0 });
  assert.deepEqual(['total', 'low', 'high', 'fast', 'oem', 'stock', 'near'].map((by) => ids([a, b, c, d], by)), ['cbad', 'bcad', 'acbd', 'bacd', 'acbd', 'cbad', 'bacd']); assert.equal(ids([of('x', 50, { priceAt: now - 40 * day }), of('y', 50)], 'low'), 'yx', 'of two equal prices the newer one');
  assert.deepEqual(['Disc Brake Pad Set, Rear', 'Rear combination lamp, right', 'Air filter', 'Shock absorber front and rear', 'Brake Copyright'].map((name) => sideOf({ name })), ['Rear', 'Rear right', '', '', '']); assert.equal(sideOf({ name: 'x', side: 'Front left' }), 'Front left'); assert.equal(sideOf({ name: 'Lamp', about: 'Left front fog lamp. Rear wiper.' }), 'Front left');
}
// Vehicles: every model has a year range that makes sense and a name of its own.
for (const [type, makes] of Object.entries(JSON.parse(readFileSync(new URL('../public/data/vehicles.json', import.meta.url))))) for (const [make, list] of Object.entries(makes)) { assert.equal(new Set(list.map((m) => m.m)).size, list.length, `${type} ${make}`); for (const m of list) assert(m.g.length && m.g.every(([name, y0, y1]) => name && y0 >= 1950 && y0 <= y1 && y1 <= 2030), `${make} ${m.m}`); }
for (const [name, cat, sub] of [['Valve guide set', 'engine', 'Valve guides'], ['Inlet valve', 'engine', 'Engine valves'], ['ABS module', 'brakes', 'ABS modules'], ['Wiper motor', 'body', 'Wiper motors'], ['Radiator cap', 'cooling', 'Radiator caps'], ['Disc Brake Pad Set, Rear', 'brakes', 'Brake pads']]) assert.equal(subOf({ name, cat }), sub);

// Codes: every number is as likely as any other.
const tally = Array(10).fill(0); for (let i = 0; i < 1e5; i++) tally[pick(10)]++; assert(tally.every((n) => n > 9500 && n < 10500), tally.join(' ')); assert(Array.from({ length: 2000 }, () => pick(1000)).every((n) => n >= 0 && n < 1000));
// How hard a password is to guess
assert.deepEqual(['short', 'aaaaaaaaaaaa', 'Password2027', 'coil springs', 'Coil springs 9', 'Coil-springs-for-9!'].map(strength), [0, 1, 1, 2, 3, 4]);
console.log(`All checks passed: ${parts.length} part numbers, ${PART_TYPES.length} part types.`);
