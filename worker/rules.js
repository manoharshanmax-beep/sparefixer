// What may be saved online, and by whom. Pure functions, covered by `npm test`.
export class Refused extends Error { constructor(message, status = 400, more = {}) { super(message); this.status = status; this.more = more; } }
export const ROLES = ['seller', 'mechanic', 'provider', 'centre', 'admin'];
export const isId = (id) => /^[\w:.-]{3,80}$/.test(id);

const text = (max, min = 0) => (v, name) => {
  const s = typeof v === 'string' ? v.trim() : '';
  if (s.length < min) throw new Refused(`Enter ${name}`);
  if (s.length > max) throw new Refused(`${name} is too long`);
  return s;
};
const list = (max, each = 80) => (v) => (Array.isArray(v) ? v : []).filter((x) => typeof x === 'string' && x.length <= each).slice(0, max);
const number = (v, name) => { if (v === null || v === undefined || v === '') return null; if (typeof v !== 'number' || !(v >= 0 && v < 1e7)) throw new Refused(`${name} is not a valid number`); return v; };
const yes = (v) => v === true;
const days = (v) => (v == null || v === '' ? null : Math.min(60, Math.max(0, Math.round(+v) || 0)));
const point = (v) => { if (!(Math.abs(v?.lat) <= 90 && Math.abs(v?.lng) <= 180)) throw new Refused('Set the shop’s position on the map'); return { lat: +v.lat, lng: +v.lng }; };
const photo = (v) => (typeof v === 'string' && /^web-[\w-]+$/.test(v) ? v : '');
const photos = (v) => list(8)(v).filter(photo);
const pairs = (v) => (Array.isArray(v) ? v : []).filter((x) => Array.isArray(x) && x.length === 2 && x.every((s) => typeof s === 'string' && s.length < 300)).slice(0, 40);
// A fitment rule holds plain words and numbers only.
const rules = (v) => (Array.isArray(v) ? v : []).filter((r) => typeof r?.k === 'string' && r.k.split('|').length === 3).slice(0, 600)
  .map((r) => Object.fromEntries(Object.entries(r).filter(([, x]) => ['string', 'number', 'boolean'].includes(typeof x) && String(x).length < 600)));

const SHAPES = {
  shops: { name: text(80, 3), owner: text(80), kinds: list(12), groups: list(12), about: text(2000), phone: text(20, 10), email: text(120), gst: text(15), logo: photo, photos, cover: photo, opens: text(5, 4), closes: text(5, 4), days: list(7), services: list(60), types: list(20), brands: text(400), parts: text(400), cats: list(20), address: text(300, 3), landmark: text(120), city: text(80, 2), district: text(80), state: text(60, 2), pin: text(6, 6), point, closed: yes, delivers: (v) => v !== false, pickup: yes, deliveryDays: days },
  riders: { name: text(80, 2), phone: mobile, areas: text(300), note: text(300), available: (v) => v !== false },
  products: { name: text(120, 2), brand: text(80, 1), partNo: text(60, 1), oem: text(300), side: text(20), cat: text(40, 2), sub: text(60), kind: text(20), price: number, mrp: number, stock: number, paused: yes, warranty: text(200), contents: text(300), fitting: text(500), about: text(3000), specs: pairs, photos, rules, universal: yes, shopId: text(80, 3), from: text(80) },
};
const kebab = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'shop';

// Returns the record to save. `me` is the signed-in account, `old` the saved record, `shop` the product's shop.
export function clean(store, id, item, me, old, shop) {
  if (!isId(id) || !item || typeof item !== 'object' || Array.isArray(item)) throw new Refused('That record is not valid');
  if (!ROLES.includes(me.role)) throw new Refused('A customer account cannot change shops', 403);
  const boss = me.role === 'admin';
  if (store === 'overrides' || store === 'settings') { if (!boss) throw new Refused('Only the admin can change this', 403); return { ...item, id }; }
  const shape = SHAPES[store];
  if (!shape) throw new Refused('Nothing is saved there', 404);
  if (store === 'riders') { if (!boss) throw new Refused('Only the admin can change this', 403); return { ...Object.fromEntries(Object.entries(shape).map(([k, f]) => [k, f(item[k], `the ${k}`)])), id, at: old?.at || Date.now(), hidden: item.hidden === true }; }
  const owner = store === 'products' ? shop?.sellerId : old?.sellerId ?? me.id;
  if (store === 'products' && !shop) throw new Refused('Choose the shop that sells this part');
  if (!boss && (owner !== me.id || (old && old.sellerId !== me.id))) throw new Refused('This belongs to another account', 403);
  // Sparefixer's own stock is kept as a shop of the admin. It needs no place on the map.
  const house = store === 'shops' && boss && item.house === true;
  const out = Object.fromEntries(Object.entries(shape).map(([k, f]) => [k, house && k === 'point' && !item.point ? null : f(item[k], k === 'partNo' ? 'the part number' : `the ${k}`)]));
  // Only the admin decides who owns a shop and whether something is hidden.
  Object.assign(out, { id, at: old?.at || Date.now(), hidden: boss ? item.hidden === true : !!old?.hidden, sellerId: store === 'shops' && boss ? item.sellerId || owner : owner });
  if (house) out.house = true;
  // “Checked by Sparefixer” counts for what was looked at: a new number, maker or list of vehicles has to be looked at again.
  if (store === 'products') out.checked = boss && item.checked !== undefined ? item.checked === true : !!old?.checked && ['brand', 'partNo', 'kind', 'rules'].every((k) => JSON.stringify(old[k]) === JSON.stringify(out[k]));
  if (store === 'shops') out.slug = `${kebab(out.name)}-${id.slice(5)}`;
  return out;
}

// Ten digits, however the number was typed.
export function mobile(v) {
  const n = String(v ?? '').replace(/[\s-]/g, '').replace(/^(\+?91|0)(?=\d{10}$)/, '');
  if (!/^[6-9]\d{9}$/.test(n)) throw new Refused('Enter a 10-digit Indian mobile number');
  return n;
}
// Where an order goes. A customer can write anything into a saved address, so it is checked once more when it is used.
export function cleanAddress(a) {
  const out = { ...Object.fromEntries(['id', 'kind', 'house', 'street', 'line', 'area', 'landmark', 'city', 'district', 'state', 'pin', 'instructions'].map((k) => [k, text(300)(a[k], 'The address')])), name: text(80, 2)(a.name, 'the name of the person who gets the parts'), phone: mobile(a.phone), altPhone: a.altPhone ? mobile(a.altPhone) : '', point: a.point ? point(a.point) : null, country: 'India' };
  if (out.point) Object.assign(out, a.source === 'gps' && a.accuracy > 0 ? { source: 'gps', accuracy: Math.min(99999, Math.round(+a.accuracy)) } : { source: 'manual' }); // how exact the pin is, for whoever drives there
  if (a.kind === 'roadside') { if (!out.point) throw new Refused('Place the pin for the delivery first', 422); return { ...out, details: Object.fromEntries(['colour', 'plate', 'handover'].map((k) => [k, text(60)(a.details?.[k], 'That')])) }; }
  if (!out.line || !out.city || !/^\d{6}$/.test(out.pin)) throw new Refused('The address is not complete. Edit it, then try again.', 422);
  return out;
}
// A customer's own cart, addresses, lists and language. There is always exactly one default address. A vehicle belongs to a cart line and is not kept on its own.
export function cleanMine(d) {
  const out = { at: Number(d?.at) || Date.now() };
  for (const k of ['cart', 'later', 'addresses', 'savedShops']) out[k] = (Array.isArray(d?.[k]) ? d[k] : []).filter((x) => x && (typeof x === 'object' || k === 'savedShops')).slice(0, 100);
  for (const k of ['wishlist', 'compare', 'recent', 'searches']) out[k] = list(300, 200)(d?.[k]);
  const own = out.addresses.filter((a) => !a.once), main = own.find((a) => a.isDefault === true) || own[0];
  out.addresses = out.addresses.map((a) => ({ ...a, isDefault: a === main }));
  out.lang = ['en', 'ta', 'hi'].includes(d?.lang) ? d.lang : '';
  return out;
}
export function cleanAccount(a, old) {
  const out = { name: text(80, 2)(a.name, 'the name'), email: text(120, 5)(a.email, 'the email').toLowerCase(), phone: a.phone ? mobile(a.phone) : '', role: a.role };
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(out.email)) throw new Refused('Enter an email address like name@example.com');
  if (!ROLES.includes(out.role)) throw new Refused('Choose an account type');
  if (!old || a.password) checkPassword(a.password);
  return out;
}
// Optional, whole years.
export function cleanAge(v) {
  if (v == null || v === '') return null;
  if (!Number.isInteger(+v) || +v < 13 || +v > 110) throw new Refused('Enter your age in whole years, from 13 to 110');
  return +v;
}
export function checkPassword(p) {
  if (typeof p !== 'string' || p.trim().length < 10) throw new Refused('Use a password of at least 10 characters');
  if (p.length > 200) throw new Refused('That password is too long');
}

// What a visitor may see. Owners and the admin also get the private details and hidden records.
const mine = (me, x) => !!me && (me.role === 'admin' || x.sellerId === me.id);
export function visible({ shops, products }, me) {
  const seen = shops.filter((s) => !s.hidden || mine(me, s)), open = new Set(seen.map((s) => s.id));
  return { shops: seen.map((s) => { if (mine(me, s)) return s; const { gst, owner, ...rest } = s; return rest; }), products: products.filter((p) => open.has(p.shopId) && (!p.hidden || mine(me, p))) };
}
