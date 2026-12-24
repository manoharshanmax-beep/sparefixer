// npm test: checks the rules that decide fit, price, search and import.
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { canOrder, finishVehicle, fitFor, nextQuestion, orderable, priceFor } from '../src/services/fitment.js';
import { distance, findVehicle, searchParts } from '../src/services/search.js';
import { parseCsv, toCsv, totalText } from '../src/services/text.js';
import { delivers } from '../src/data/delivery.js';
import { moved, orderTotal, STATUSES, withPrices } from '../src/services/orders.js';
import { OSM } from '../src/services/osm.js';
import { CATEGORIES, subOf } from '../src/data/categories.js';
import { logoFile, TYPES } from '../src/data/types.js';
import { applies, PART_TYPES, partTypeByName } from '../src/data/partTypes.js';
import { POINTS } from '../src/data/hero.js';
import { SEE_THROUGH } from '../src/data/seeThrough.js';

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
assert.equal(priceFor(pads, swift19).state, 'unlisted');
assert.equal(priceFor(pads, swift24).state, 'mrp');
assert.equal(priceFor({ ...pads, mrp: null }, swift24).state, 'unavailable');
assert.equal(priceFor({ universal: true, price: 400 }, null).amount, 400);
assert.equal(fitFor({ rules: [{ k: 'car|Tata|Tiago', d: 'Tiago diesel' }] }, { type: 'car', make: 'Tata', model: 'Tiago', fuel: 'Petrol' }).state, 'no');
// Buying: a part with no price can be ordered, one that is not listed for the vehicle or is out of stock cannot.
const cartLine = (state, total = null, product = { stock: null }) => ({ product, total, price: { state } });
assert(orderable(cartLine('mrp', 500)) && orderable(cartLine('unavailable')) && !orderable(cartLine('unlisted')) && !orderable(cartLine('unavailable', null, { stock: 0 })) && !orderable(cartLine('gone', null, undefined)));
assert.deepEqual([totalText(500, 0), totalText(500, 2), totalText(0, 1)], ['₹500', '₹500 + 2 to confirm', 'To be confirmed']);
const placed = { status: 'Placed', fee: 40, total: 540, log: [], lines: [{ price: 500, qty: 1 }, { price: null, qty: 2 }] }, agreed = withPrices(placed, ['450', '100']);
assert.equal(orderTotal(placed), '₹540 + 1 to confirm');
assert.equal(orderTotal(agreed), '₹690');
assert(moved(agreed, STATUSES[1]).log[0].status === 'Confirmed' && placed.lines[1].price === null);
assert(['625001', '626203', '628501'].every(delivers) && !['600001', '625531', '', undefined].some(delivers));
assert(canOrder({ stock: null }) && !canOrder({ stock: 0 }) && !canOrder({ stock: 5, paused: true }));

// Catalogue integrity.
for (const p of parts) { assert(CATEGORIES.some((c) => c.id === p.cat)); for (const r of p.rules) { const [t, mk, m] = r.k.split('|'); assert(vehicles[t]?.[mk]?.some((x) => x.m === m), r.k); } }
const has = (path) => existsSync(new URL('images/' + path, root));
for (const p of parts) { assert(!p.img || has('products/' + p.img), p.img); assert(p.img || partTypeByName(p.sub), `${p.name} has no picture`); }
assert.equal(new Set(parts.map((p) => p.id)).size, parts.length);

// Every part type has its page details and a picture, and every vehicle gets a full parts list.
for (const c of CATEGORIES) { assert(has(`parts/${c.pic}.webp`), c.pic); for (const [s] of c.subs) assert(partTypeByName(s), s); }
for (const t of PART_TYPES) { assert(has(`parts/${t.pic}.webp`) && has(`models/${t.pic}.glb`), t.pic); assert(t.does && t.signs.length && t.match, t.name); }
for (const t of TYPES) { assert(!t.pic || has(`parts/${t.pic}.webp`), t.pic); for (const ev of [false, true]) assert(PART_TYPES.filter((p) => applies(p, t.id, { ev })).length > 50, t.id); }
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
for (const [kind, groups] of Object.entries(SEE_THROUGH)) {
  const glb = readFileSync(new URL(`images/models/see-through-${kind}.glb`, root)), { scenes, nodes } = JSON.parse(glb.subarray(20, 20 + glb.readUInt32LE(12)));
  const listed = groups.flatMap(([, list]) => list); for (const [pic, type] of listed) assert(type, `${pic} has no page`);
  assert.deepEqual(listed.map(([pic]) => pic).sort(), scenes[0].nodes.map((i) => nodes[i].name).filter((n) => !['shell', 'lines', 'body'].includes(n)).sort());
  assert(has(`hero/see-${kind}.webp`));
}
console.log(`All checks passed: ${parts.length} part numbers, ${PART_TYPES.length} part types.`);
