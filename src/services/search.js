// Search over the loaded catalogue. Pure functions, covered by `npm test`.
import { applies, partTypeByName } from '../data/partTypes.js';
import { CATEGORIES } from '../data/categories.js';
import { fitFor } from './fitment.js';

export const words = (s) => String(s || '').toLowerCase().replace(/([a-z])-(?=[a-z])/g, '$1 ').split(/[^a-z0-9.]+/).filter(Boolean);
const squash = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '');
// Everyday names, and what the catalogue calls the same part.
const SAME = [['shocker|shockers|shock up|shockup', 'shock absorber'], ['silencer pipe|muffler|muffler box', 'silencer'], ['stepney|spare wheel', 'tyre'], ['tire', 'tyre'], ['tires', 'tyres'], ['disc pad|disk pad|disc brake pad|disk brake pad', 'brake pad'], ['disc rotor|brake rotor|disk rotor|rotor disc|brake disk', 'brake disc'], ['brake liner|brake lining', 'brake shoe'],
  ['self motor|self starter|self start motor', 'starter motor'], ['dynamo', 'alternator'], ['head lamp|headlamp|head light', 'headlight'], ['tail lamp|taillight|brake light|rear light', 'tail light'], ['blinker|turn signal|side indicator', 'indicator'], ['wind shield|windscreen|front glass', 'windshield'], ['hood', 'bonnet'], ['ac filter|a c filter|pollen filter|cabin air filter', 'cabin filter'],
  ['petrol filter|diesel filter', 'fuel filter'], ['clutch disc|clutch disk|clutch friction plate', 'clutch plate'], ['fan belt|serpentine belt|alternator belt', 'drive belt'], ['cam belt', 'timing belt'], ['antifreeze|radiator water', 'coolant'], ['link rod|stabilizer link|sway bar link', 'stabiliser link'], ['lower arm|wishbone|suspension arm', 'control arm'], ['chain set|chain kit|chain sprocket', 'chain sprocket'], ['side mirror|rear view mirror|orvm', 'mirror'], ['gear box', 'gearbox'], ['carb|carburetor', 'carburettor'], ['spark plugs?', 'spark plug']].map(([from, to]) => [new RegExp(`\\b(?:${from})\\b`, 'g'), to]);
const known = (q) => SAME.reduce((s, [from, to]) => s.replace(from, to), String(q || '').toLowerCase().replace(/-/g, ' '));
const STOP = new Set('for the a an and of in to my with near me part parts spare price buy online genuine'.split(' '));
const stem = (w) => (w.length > 3 ? w.replace(/(sses)$/, 'ss').replace(/([^s])s$/, '$1') : w);

export function distance(a, b, max) {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i), before;
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    for (let j = 1; j <= b.length; j++) {
      row[j] = Math.min(prev[j] + 1, row[j - 1] + 1, prev[j - 1] + (a[i - 1] !== b[j - 1]));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) row[j] = Math.min(row[j], before[j - 2] + 1);
    }
    before = prev; prev = row;
  }
  return prev[b.length];
}
// 1 = exact, lower = looser, 0 = no match. Numbers never match loosely.
export function likeness(q, w) {
  q = stem(q); w = stem(w);
  if (q === w) return 1;
  if (q.length > 2 && w.startsWith(q)) return 0.85;
  if (/\d/.test(q) || q.length < 4) return 0;
  const max = q.length > 6 ? 2 : 1;
  return distance(q, w, max) <= max ? 0.6 : 0;
}

// A word that names a part is never taken for the start of a vehicle's name: "air filter" is not an Aircross, "disc" is not a Discover.
const PART_WORDS = new Set(CATEGORIES.flatMap((c) => [c.name, ...c.subs.map(([label]) => label)]).flatMap(words).map(stem));
const names = (w, m) => { const s = likeness(w, m); return s === 1 || (s >= 0.6 && !STOP.has(w) && !PART_WORDS.has(stem(w))); };

// Finds a vehicle mentioned in the text: { type, make, model, year, used: Set of words }.
export function findVehicle(query, vehicles) {
  const q = words(query);
  const year = q.map(Number).find((n) => n >= 1990 && n <= 2035);
  let best = null;
  for (const type in vehicles) for (const make in vehicles[type]) {
    const makeWords = words(make).filter((m) => !PART_WORDS.has(stem(m))); // "starter motor" is not Force Motors
    const madeBy = q.filter((w) => makeWords.some((m) => m.length > 2 && names(w, m)));
    for (const model of vehicles[type][make]) {
      const mw = words(model.m);
      const hits = mw.map((m) => q.find((w) => likeness(w, m) === 1 || (m.length > 4 && names(w, m))));
      if (!hits.every(Boolean)) continue;
      const exact = mw.filter((m, i) => hits[i] === m).length;
      if (mw.join('').length < 3 && !madeBy.length) continue;
      const score = mw.join('').length * 2 + exact * 3 + madeBy.length * 6 + (model.g.some((g) => g[3]) ? 1 : 0);
      if (!best || score > best.score) best = { score, type, make, model, used: new Set([...hits, ...madeBy]) };
    }
    if (!best && madeBy.length && madeBy.some((w) => w.length > 2)) best = { score: 0, type, make, model: null, used: new Set(madeBy) };
  }
  return best && { ...best, year: year || null };
}

export function searchParts(typed, products, vehicles) {
  const query = known(typed);
  const found = vehicles ? findVehicle(query, vehicles) : null;
  const code = squash(typed);
  const terms = words(query).filter((w) => !STOP.has(w) && !(found?.used.has(w)) && !(found && +w === found.year));
  const vehicle = found?.model ? { type: found.type, make: found.make, model: found.model.m, year: found.year } : null;
  const results = [];
  for (const p of products) {
    let score = 0;
    if (code.length > 3 && [p.partNo, p.oem].some((n) => squash(n).includes(code))) score = 100;
    else {
      const name = words(p.name), rest = words([p.brand, p.sub, CATEGORIES.find((c) => c.id === p.cat)?.name, p.partNo].join(' '));
      let ok = true;
      for (const t of terms) {
        const s = Math.max(...name.map((w) => likeness(t, w) * 2), ...rest.map((w) => likeness(t, w)), 0);
        if (!s) { ok = false; break; }
        score += s;
      }
      if (!ok) continue;
      if (vehicle && !p.universal) {
        const fit = fitFor(p, vehicle);
        if (fit.state === 'no') continue;
        score += fit.state === 'yes' ? 4 : 2;
      } else if (found && !vehicle && !p.rules?.some((r) => r.k.startsWith(`${found.type}|${found.make}|`) || r.k.split('|')[1] === found.make)) continue;
      if (!terms.length && !found) continue;
    }
    results.push([score + (p.price ? 0.5 : 0), p]);
  }
  return { results: results.sort((a, b) => b[0] - a[0]).map((r) => r[1]), vehicle: found, terms };
}

// Suggestions follow the vehicle named in the text, or else the chosen one (`mine`), so they never offer a part it cannot use.
export function suggest(typed, { products, vehicles, shops, mine }) {
  const query = known(typed), q = words(query).filter((w) => !STOP.has(w)), out = [];
  if (/\b(mechanic|garage|workshop|puncture|repair)/i.test(query)) out.push({ kind: 'Services', label: 'Mechanics near me', to: '/mechanics' });
  if (!q.length) return out;
  const { results, vehicle, terms } = searchParts(typed, products, vehicles), v = vehicle ? (vehicle.model ? { type: vehicle.type, make: vehicle.make, model: vehicle.model.m, year: vehicle.year, ev: !!vehicle.model.ev } : null) : mine;
  if (vehicle?.model) out.push({ kind: 'Vehicle', label: `${vehicle.make} ${vehicle.model.m}`, to: `/brands/${vehicle.type}/${encodeURIComponent(vehicle.make)}/${encodeURIComponent(vehicle.model.m)}` });
  else if (vehicle) out.push({ kind: 'Brand', label: vehicle.make, to: `/brands/${vehicle.type}/${encodeURIComponent(vehicle.make)}` });
  if (terms.length) for (const c of CATEGORIES) {
    const sub = c.subs.find(([label]) => terms.every((t) => words(label).some((w) => likeness(t, w)))), type = sub && partTypeByName(sub[0]);
    if (type) { if ((!v || applies(type, v.type, v)) && !out.some((o) => o.to.startsWith(`/part/${type.id}`))) out.push({ kind: 'Part', label: v ? `${type.name} for ${v.model}` : type.name, to: `/part/${type.id}${v && v !== mine ? `?type=${v.type}&make=${encodeURIComponent(v.make)}&model=${encodeURIComponent(v.model)}` : ''}` }); }
    else if (!sub && terms.every((t) => words(c.name).some((w) => likeness(t, w)))) out.push({ kind: 'Category', label: c.name, to: `/categories/${c.id}` });
  }
  for (const s of shops) if (q.every((t) => words(s.name + ' ' + s.city).some((w) => likeness(t, w)))) out.push({ kind: 'Shop', label: s.name, to: `/shops/${s.slug}` });
  const parts = results.filter((p) => !v || p.universal || fitFor(p, v).state !== 'no').slice(0, 5).map((p) => ({ kind: 'Part', product: p, label: p.name, note: `${p.brand} ${p.partNo}` }));
  return [...out.slice(0, 5), ...parts];
}
