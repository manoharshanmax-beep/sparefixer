// Pure fitment rules: no browser APIs, covered by `npm test`.
import { applies } from '../data/partTypes.js';

export const vehicleKey = (v) => [v.type, v.make, v.model].join('|');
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

// yes   = the maker's record names this exact variant
// maybe = the maker lists the model, but the exact variant still has to be checked
// any   = a universal product
// no    = not listed for this vehicle
export function fitFor(product, v) {
  if (product.universal) return { state: 'any' };
  if (!v) return { state: 'none' };
  if (product.asType) return { state: applies(product.asType, v.type, v) ? 'maybe' : 'no' };
  const key = vehicleKey(v);
  let best = { state: 'no' };
  for (const r of product.rules || []) {
    if (r.k !== key) continue;
    if (v.year && ((r.y0 && v.year < r.y0) || (r.y1 && v.year > r.y1))) continue;
    if (r.gen && v.gen && r.gen !== v.gen) continue;
    if (r.ok) {
      if (v.gen && v.gen !== v.model) continue;
      const fields = ['generation', 'fuel', 'engine', 'variant'];
      if (fields.some((f) => v[f] && r[f] && v[f] !== r[f])) continue;
      if (fields.every((f) => v[f] === r[f])) return { state: 'yes', rule: r };
    }
    if (v.fuel && r.fuel && v.fuel !== r.fuel) continue;
    if (v.fuel === 'Electric' || (v.fuel && !r.fuel && DIESEL.test(r.d || '') && v.fuel !== 'Diesel')) continue;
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

export function stockText(p) {
  if (p.stock == null) return 'Check availability';
  if (p.paused || p.stock <= 0) return 'Out of stock';
  return p.stock <= 5 ? `Only ${p.stock} left` : 'In stock';
}
export const canOrder = (p) => !(p.paused || (p.stock != null && p.stock <= 0));
// A cart line can be ordered when the part is listed for its vehicle and in stock. A missing price is confirmed by phone.
export const orderable = (line) => !!line.product && canOrder(line.product) && (line.total > 0 || line.price.state === 'unavailable');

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
