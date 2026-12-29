// What the orders add up to. Pure, covered by `npm test`.
// A sale is every part that was ordered at a known price and that nobody stopped. Revenue is money that came in, less what went back.
import { categoryOf } from '../data/categories.js';
import { isGone, linesOf, orderShops, stateOf, sumOf } from './orders.js';

const DAY = 864e5, INDIA = 198e5, dayOf = (t) => Math.floor((t + INDIA) / DAY), dateOf = (day) => new Date(day * DAY); // days are counted in India, wherever this runs
const open = (o) => orderShops(o).filter((id) => !isGone(stateOf(o, id)));
export const soldOf = (o) => { const shops = open(o); return shops.length ? sumOf(shops.flatMap((id) => linesOf(o, id))) + (o.fee || 0) : 0; };
const back = (o, is) => (o.refunds || []).filter((r) => is.includes(r.status) && (!r.payment || r.payment === o.paid)).reduce((n, r) => n + r.amount, 0), ANY = ['pending', 'processing', 'processed', 'failed'];
export function moneyOf(o) {
  if (o.paid) return Math.max(0, o.total - back(o, ANY)); // a refund that is owed is not our money any more
  const done = orderShops(o).filter((id) => stateOf(o, id) === 'Delivered');
  return done.length ? Math.max(0, sumOf(done.flatMap((id) => linesOf(o, id))) + (o.fee || 0) - back(o, ['processed'])) : 0;
}
export function totals(orders) {
  const n = (f) => orders.filter(f).length, sum = (f) => orders.reduce((s, o) => s + f(o), 0), live = orders.filter((o) => !isGone(o.status)), sales = sum(soldOf);
  return { orders: orders.length, active: n((o) => !isGone(o.status) && o.status !== 'Delivered'), completed: n((o) => o.status === 'Delivered'), cancelled: n((o) => o.status === 'Cancelled'), declined: n((o) => o.status === 'Declined'), sales, revenue: sum(moneyOf), average: live.length ? sales / live.length : 0,
    pending: sum((o) => (o.paid ? 0 : Math.max(0, soldOf(o) - moneyOf(o) - back(o, ['processed'])))), refunded: sum((o) => (o.refunds || []).filter((r) => r.status === 'processed').reduce((s, r) => s + r.amount, 0)), refundsOpen: sum((o) => (o.refunds || []).filter((r) => r.status !== 'processed').length) };
}
// The last `count` days, weeks (from Monday), months or years, oldest first: { label, sales, orders }.
const COUNT = { day: 14, week: 12, month: 12, year: 5 };
export function perPeriod(orders, kind, now = Date.now()) {
  const today = dateOf(dayOf(now)), y = today.getUTCFullYear(), m = today.getUTCMonth(), monday = dayOf(now) - ((today.getUTCDay() + 6) % 7), text = (d, o) => d.toLocaleDateString('en-IN', { timeZone: 'UTC', ...o });
  const starts = Array.from({ length: COUNT[kind] + 1 }, (_, i) => { const n = i - COUNT[kind] + 1; return kind === 'day' ? dayOf(now) + n : kind === 'week' ? monday + n * 7 : Date.UTC(kind === 'year' ? y + n : y, kind === 'month' ? m + n : 0) / DAY; });
  return starts.slice(0, -1).map((from, i) => { const own = orders.filter((o) => dayOf(o.at) >= from && dayOf(o.at) < starts[i + 1]), d = dateOf(from); return { label: kind === 'year' ? String(d.getUTCFullYear()) : kind === 'month' ? text(d, { month: 'short', year: '2-digit' }) : text(d, { day: 'numeric', month: 'short' }), sales: own.reduce((s, o) => s + soldOf(o), 0), orders: own.length }; });
}
// Sales split by the kind of product or by who sold it, the largest first: [name, sum].
export function splitBy(orders, nameOf) {
  const m = new Map();
  for (const o of orders) for (const l of open(o).flatMap((id) => linesOf(o, id))) if (l.price) { const k = nameOf(l); m.set(k, (m.get(k) || 0) + l.price * l.qty); }
  return [...m].sort((a, b) => b[1] - a[1]);
}
export const categoryIn = (productById) => (l) => categoryOf(productById.get(l.productId)?.cat)?.name || 'Other parts';
