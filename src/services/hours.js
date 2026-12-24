import { DAYS } from '../data/categories.js';
import { Smart } from './openingHours.js';

const mins = (t) => { const [h, m] = t.split(':'); return h * 60 + +m; };
// true = open, false = closed, null = the listing does not say
export function isOpen(shop, now = new Date()) {
  if (shop.closed) return false;
  if (shop.opens) {
    const day = (now.getDay() + 6) % 7, t = now.getHours() * 60 + now.getMinutes();
    const a = mins(shop.opens), b = mins(shop.closes);
    const on = (d) => shop.days.includes(DAYS[(d + 7) % 7]);
    if (a === b) return on(day);
    return a < b ? on(day) && t >= a && t < b : (on(day) && t >= a) || (on(day - 1) && t < b);
  }
  return shop.hours ? Smart.openState(shop.hours, now) : null;
}
export const clock = (t) => { const [h, m] = t.split(':'); return `${h % 12 || 12}:${m} ${h < 12 ? 'am' : 'pm'}`; };
