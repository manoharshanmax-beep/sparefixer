// Where a price comes from, how old it is, and comparing the shops that sell one part. Pure functions, covered by `npm test`.
import { canBuy } from './fitment.js';

const DAY = 864e5;
export const STALE_DAYS = 30; // a price nobody confirmed for this long is marked as old
export const KIND = { OEM: 'Genuine OEM', OES: 'OES, from the carmaker’s supplier', Aftermarket: 'Aftermarket' };
export const kindOf = (p) => KIND[p.kind] || KIND.Aftermarket;

// Front, rear, left and right: what the seller chose, or what the maker's own name for the part says.
export const SIDES = ['Front', 'Rear', 'Left', 'Right', 'Front left', 'Front right', 'Rear left', 'Rear right'];
export function sideOf(p) {
  if (SIDES.includes(p.side)) return p.side;
  const t = ` ${p.name} ${String(p.about || '').split('.')[0]} `.toLowerCase(), has = (w) => new RegExp(`\\b${w}\\b`).test(t);
  const one = (a, b, x) => (has(a) !== has(b) ? (has(a) ? x[0] : x[1]) : ''); // a set that names both sides has none
  const along = one('front', 'rear', ['Front', 'Rear']), across = one('left', 'right', ['left', 'right']);
  return along && across ? `${along} ${across}` : along || (across && across[0].toUpperCase() + across.slice(1));
}

// 'none' has no price, 'new' was set or confirmed in the last 24 hours, 'known' within 30 days, and 'old' has to be confirmed by the shop again.
export function priceState(p, now = Date.now()) {
  const at = p.priceAt || p.at || 0, age = now - at;
  return { at, by: p.priceFrom || 'shop', state: !(p.price > 0) ? 'none' : age < DAY ? 'new' : age < STALE_DAYS * DAY ? 'known' : 'old' };
}

// What one shop's offer costs in all. The delivery charge is the site's own, and null while it is agreed by phone.
export function costOf(p, settings = {}) {
  const fee = p.shop?.delivers === false ? 0 : settings.deliveryFee === '' || settings.deliveryFee == null ? null : +settings.deliveryFee;
  return { price: p.price, fee, total: p.price + (fee || 0) };
}
const daysOf = (p, settings) => (p.shop?.delivers === false ? null : p.shop?.deliveryDays ?? (+settings.deliveryDays || null));
export const ORDERS = [['total', 'Lowest total'], ['low', 'Lowest price'], ['high', 'Highest price'], ['fast', 'Fastest delivery'], ['oem', 'Genuine OEM first'], ['stock', 'Best stock'], ['near', 'Nearest']];
// Offers that can be bought always come first. Between equal ones the lowest price decides, and then the nearest shop.
export function compareOffers(list, by, settings = {}, now = Date.now()) {
  const old = (p) => +(priceState(p, now).state === 'old'), far = (p) => p.metres ?? 1e12, rank = {
    total: (p) => costOf(p, settings).total || Infinity, low: (p) => p.price || Infinity, high: (p) => -(p.price || 0), fast: (p) => daysOf(p, settings) ?? 999,
    oem: (p) => ({ OEM: 0, OES: 1 }[p.kind] ?? 2), stock: (p) => -(p.stock || 0) + old(p) * 1e6, near: far,
  }[by] || ((p) => p.price || Infinity);
  return [...list].sort((a, b) => canBuy(b) - canBuy(a) || rank(a) - rank(b) || old(a) - old(b) || (a.price || Infinity) - (b.price || Infinity) || far(a) - far(b));
}
