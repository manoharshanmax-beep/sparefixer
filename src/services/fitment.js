// Pure fitment rules: no browser APIs, covered by `npm test`.
import { applies, partTypeByName, suits } from '../data/partTypes.js';

export const vehicleKey = (v) => [v.type, v.make, v.model].join('|');
// Whether `v` names the vehicle in use, and its year when it names one, so nobody is asked again during one order.
export const sameVehicle = (now, v) => !!now && !!v?.model && vehicleKey(now) === vehicleKey(v) && (!v.year || now.year === +v.year);
// The answers that name a vehicle, without its pictures, and back again with the id the site uses for it.
export const plain = (v) => v && { type: v.type, make: v.make, model: v.model, year: v.year, gen: v.gen || '', generation: v.generation || '', fuel: v.fuel || '', engine: v.engine || '', trans: v.trans || '', variant: v.variant || '' };
export const withId = (v) => (v ? { ev: v.fuel === 'Electric', ...v, id: [vehicleKey(v), v.year, v.gen, v.fuel, v.engine, v.trans, v.variant].join('|') } : null);
export const vehicleName = (v) => (v ? `${v.make} ${v.model}${v.year ? ` ${v.year}` : ''}` : '');
export const vehicleDetail = (v) => [v.generation || (/\[\d{4}-\d{4}\]/.test(v.gen) ? v.gen.match(/\[(.*)\]/)[1].replace('-', ' to ') + ' generation' : ''), v.fuel, v.engine, transLabel(v.trans), v.variant?.split(':').pop()].filter(Boolean).join(', ');

const litres = (s) => {
  const m = String(s || '').match(/([\d.]+)\s*(cc|L)\b/i);
  return m ? (/cc/i.test(m[2]) ? m[1] / 1000 : +m[1]) : null;
};
const DIESEL = /diesel|ddis|crdi|tdi\b|tdci|crde|multijet|quadrajet|dicor|hdi|\bdci\b|\bcdi\b|d-?4d/i;

// What the maker's own wording adds to a rule: build dates like "(2011.08 -2018.11)", the emission stage, and the gearbox.
const STAGE = { 3: [0, 2017], 4: [2010, 2020], 6: [2019, 9999] }, ROMAN = { III: 3, IV: 4, VI: 6 };
const gear = (s) => { const m = String(s || '').match(/\b\d?(AMT|AGS|MT|AT|CVT|IVT|DCT|DSG)\b(?![\s-]?\d)/); return m && ({ AGS: 'AMT', IVT: 'CVT', DSG: 'DCT' }[m[1]] || m[1]); };
const read = new WeakMap();
function wording(r) {
  if (read.has(r)) return read.get(r);
  const d = r.d || '', short = d.match(/-(\d\d)-(\d\d)$/), stages = [...new Set([...d.matchAll(/\bBS[\s-]*(VI|IV|III|[346])\b/gi)].map((m) => ROMAN[m[1].toUpperCase()] || +m[1]))];
  const years = [...d.matchAll(/(\d{4})\.\d\d\s*(?:-->|[-–]\s*(\d{4})\.\d\d)/g)].map((m) => [+m[1], +m[2] || 9999]);
  if (short) years.push([2000 + +short[1], 2000 + +short[2]]);
  if (!years.length && stages.length === 1) years.push(STAGE[stages[0]]);
  const w = { years, gear: gear(r.variant?.split(':')[0]) || (/^(car|suv|pickup)\|/.test(r.k) ? gear(d) : null) };
  read.set(r, w);
  return w;
}

// The one place that decides fit, for every page, the cart, the checkout and the server.
// yes   = verified: the maker's record names this exact variant, or every variant of this engine
// maybe = needs checking: the maker lists the model, but not this exact variant
// any   = a universal product this vehicle can use
// no    = not compatible: not listed, or for another fuel, gearbox, year or generation
export const sure = (state) => state === 'yes' || state === 'any';
export function fitFor(product, v) {
  const kind = product.asType || partTypeByName(product.sub);
  if (product.universal) return { state: v && kind && !applies(kind, v.type, v) ? 'no' : 'any' };
  if (!v) return { state: 'none' };
  if (product.asType) return { state: applies(kind, v.type, v) ? 'maybe' : 'no' };
  if (kind && !suits(kind, v)) return { state: 'no' };
  const key = vehicleKey(v), electric = v.ev || v.fuel === 'Electric', box = gear(v.trans);
  let best = { state: 'no' };
  for (const r of product.rules || []) {
    if (r.k !== key) continue;
    const w = wording(r);
    if (v.year && ((r.y0 && v.year < r.y0) || (r.y1 && v.year > r.y1) || (w.years.length && !w.years.some(([from, to]) => v.year >= from && v.year <= to)))) continue;
    if (r.gen && v.gen && r.gen !== v.gen) continue;
    if (box && w.gear && box !== w.gear) continue;
    // The maker names every version of this engine, and of this gearbox where one is written, in these years.
    if (r.ok && !r.variant) { if (v.year && v.gen === r.gen && v.fuel === r.fuel && (!w.gear || w.gear === box)) return { state: 'yes', rule: r }; } else if (r.ok) {
      if (v.gen && v.gen !== v.model) continue;
      const fields = ['generation', 'fuel', 'engine', 'variant'];
      if (fields.some((f) => v[f] && r[f] && v[f] !== r[f])) continue;
      if (fields.every((f) => v[f] === r[f])) return { state: 'yes', rule: r };
    }
    if (v.fuel && r.fuel && v.fuel !== r.fuel) continue;
    // A record for a petrol model of the same name says nothing about the electric one.
    if (electric ? r.fuel !== 'Electric' && (/hybrid/i.test(r.d) || !/\bEV\b|electric/i.test(`${r.k} ${r.d}`)) : v.fuel && !r.fuel && DIESEL.test(r.d || '') && v.fuel !== 'Diesel') continue;
    const a = litres(v.engine), b = litres(r.engine);
    if (a && b && Math.abs(a - b) > 0.06) continue;
    if (best.state === 'no') best = { state: 'maybe', rule: r };
  }
  return best;
}

// Prices stay hidden until a vehicle is chosen and the part is listed for it.
export function priceFor(product, v) {
  const fit = fitFor(product, v);
  if (!v && !product.universal) return { state: 'locked' };
  if (fit.state === 'no') return { state: 'unlisted' };
  if (product.price > 0) return { state: 'price', amount: product.price, mrp: product.mrp > product.price ? product.mrp : null };
  if (product.mrp > 0) return { state: 'mrp', amount: product.mrp };
  return { state: 'unavailable' };
}

// Only a shop knows its price and what is on its shelf. Without both, a part is asked about and never ordered.
export const canBuy = (p) => p.price > 0 && p.stock > 0 && !p.paused;
// A catalogue part that no shop has listed. It can still be ordered: Sparefixer gets it from a shop, and the customer hears the price before it is sent.
export const onRequest = (p) => !p.shopId && !p.sellerId && !p.hidden;
// A kind of part, ordered without a part number, for vehicles the makers' lists do not cover. Sparefixer matches the number for the vehicle before it is sent.
// shortcut: not in backend/, add it there before orders by kind are wanted with the marketplace server.
const ANY = ['mobile-holders', 'dashboard-accessories', 'cleaning-products', 'car-care', 'greases', 'lubricants']; // sold without asking which vehicle
export const typeItem = (t) => ({ id: 'type-' + t.id, asType: t, ...(ANY.includes(t.id) && { universal: true }), name: t.name, brand: 'Exact part number confirmed by phone', partNo: '', cat: t.cat, sub: t.name, pic: t.pic, about: t.does });
// Only parts of the engine, the gearbox and the wiring change with the fuel and the engine. For the others the vehicle questions stop at the year.
export const isQuick = (p) => !!p.asType && !['engine', 'filters', 'clutch', 'transmission', 'cooling', 'electrical', 'battery', 'lubricants'].includes(p.cat);
export const soldOut = (p) => !!p.paused || (p.stock != null && p.stock <= 0);
// What keeps a part from being ordered, from the shops that have it: 'stock' has a price but no stock count, 'price' has no price yet,
// 'back' is sold out, and 'quote' means that no shop has listed it.
export const lacks = (offers) => (offers.some((p) => p.price > 0 && p.stock == null && !p.paused) ? 'stock' : offers.some((p) => !(p.price > 0) && !soldOut(p)) ? 'price' : offers.length ? 'back' : 'quote');
export const LACKS = {
  stock: 'The shop has not confirmed how many it has, so it cannot be ordered yet.', price: 'The shop has not set a selling price yet, so it cannot be ordered.',
  back: 'Sold out for now.', quote: 'No shop sells this part on Sparefixer yet.',
};
export function stockText(p) {
  if (p.stock == null) return p.shop ? 'Stock not confirmed' : 'No shop price or stock yet';
  if (soldOut(p)) return 'Out of stock';
  return p.stock <= 5 ? `Only ${p.stock} left` : 'In stock';
}
export const normPart = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '');
export const partKey = (p) => `${normPart(p.brand)}|${normPart(p.partNo)}`;
export const samePart = (a, b) => normPart(a.brand) === normPart(b.brand) && normPart(a.partNo) && normPart(a.partNo) === normPart(b.partNo);
// One entry for each part, however many shops sell it: the cheapest one that can be bought, or else the first.
export function onePerPart(list, v) {
  const at = new Map(), out = [], rank = (p) => (v && fitFor(p, v).state === 'no' ? 2 : canBuy(p) ? 0 : 1);
  for (const p of list) {
    const k = p.partNo ? partKey(p) : p.id, i = at.get(k);
    if (i === undefined) at.set(k, out.push(p) - 1); else if (rank(p) < rank(out[i]) || (canBuy(p) && rank(p) === rank(out[i]) && p.price < out[i].price)) out[i] = p;
  }
  return out;
}
// A cart line can be ordered when the part fits its vehicle, and a shop has a price and stock for it.
export function lineProblem(line) {
  const p = line.product;
  if (!p || p.hidden || (p.sellerId && (!p.shop || p.shop.hidden))) return 'This part is no longer sold';
  if (line.price.state === 'unlisted' || line.price.state === 'locked') return line.vehicle ? `Not compatible with the ${vehicleName(line.vehicle)}` : 'Choose the vehicle this part is for';
  if (onRequest(p)) return '';
  if (p.shop?.closed) return `${p.shop.name} is closed for now`;
  if (soldOut(p)) return 'Out of stock';
  if (!(p.price > 0)) return 'No shop has given a price yet';
  if (p.stock == null) return 'The shop has not confirmed its stock yet';
  return p.stock < line.qty ? `Only ${p.stock} left` : '';
}

// ---- Questions the vehicle picker still has to ask ----
const parseVariant = (s) => ({
  text: s,
  engine: s.match(/[\d.]+\s?(?:L|cc|kWh)\b/)?.[0] || '',
  fuel: s.match(/Petrol|Diesel|CNG|Electric|Hybrid/)?.[0] || '',
  trans: s.match(/\b(MT|AMT|AT|CVT|IVT|DCT|DSG)\b/)?.[0] || '',
});
const uniq = (a) => [...new Set(a.filter(Boolean))];
const TRANS = { MT: 'Manual (MT)', AMT: 'Automated manual (AMT)', AT: 'Automatic (AT)', CVT: 'CVT', IVT: 'IVT', DCT: 'Dual clutch (DCT)', DSG: 'Dual clutch (DSG)', '5MT': '5-speed manual', '5AGS': '5-speed AGS' };
export function transLabel(t) { return TRANS[t] || t; }

export function yearsOf(model) {
  const years = new Set();
  for (const [, from, to] of model.g) for (let y = from; y <= to; y++) years.add(y);
  return [...years].sort((a, b) => b - a);
}

// Returns { ask, options } for the next question, or { done, values } once nothing is left.
// `values` starts as { year } and may hold '' for "Not sure".
export function nextQuestion(model, type, values) {
  const v = { ...values };
  if (!v.year) return { ask: 'year', options: yearsOf(model), values: v };
  const gens = model.g.filter(([, from, to]) => v.year >= from && v.year <= to);
  if (v.gen === undefined) {
    if (gens.length > 1) return { ask: 'gen', options: gens.map((g) => g[0]), values: v };
    v.gen = gens[0]?.[0] || '';
  }
  const gen = model.g.find((g) => g[0] === v.gen);
  let rows = [];
  const exact = (model.x || []).filter((x) => v.year >= x[0] && v.year <= x[1] && gen && gen[1] >= x[0]);
  if (exact.length) rows = exact.map((x) => ({ generation: x[2], fuel: x[3], engine: x[4], trans: x[5].split(':')[0], variant: x[5] }));
  else if (model.v) rows = model.v.map(parseVariant);
  else if (model.ev) rows = [{ fuel: 'Electric' }];
  else if (['car', 'suv', 'pickup'].includes(type)) rows = ['Petrol', 'Diesel', 'CNG', 'Hybrid', 'Electric'].map((fuel) => ({ fuel }));
  for (const field of ['generation', 'fuel', 'engine', 'trans', 'variant']) {
    if (v[field] === undefined) {
      const options = uniq(rows.map((r) => r[field]));
      if (options.length > 1) return { ask: field, options, values: v };
      v[field] = options[0] || '';
    }
    if (v[field]) rows = rows.filter((r) => !r[field] || r[field] === v[field]);
  }
  return { done: true, values: v };
}

// A model's latest photo, or the photo of a close relative (`like`) when it has none of its own.
export const photoOf = (m) => m.g.findLast((g) => g[3])?.[3] || m.like?.[1] || '';

export function finishVehicle(type, make, model, values) {
  const { gen, ...rest } = values;
  const entry = model.g.find((g) => g[0] === gen);
  const photo = entry?.[3] || photoOf(model);
  const v = { type, make, model: model.m, gen, ...rest, img: photo, exactPhoto: !!entry?.[3], cutout: !!(model.g.find((g) => g[3] === photo)?.[4] || model.like?.[2]), ev: rest.fuel === 'Electric' || !!model.ev };
  return { ...v, id: [vehicleKey(v), v.year, gen, v.fuel, v.engine, v.trans, v.variant].join('|') };
}

// A selling price below the printed MRP by so many per cent. Rounded down, because nobody may charge more than the MRP.
export const fromMrp = (mrp, less) => Math.floor(mrp * (100 - less) / 100 + 1e-6) || mrp;
