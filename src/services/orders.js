// Pure order rules, covered by `npm test`.
import { totalText } from './text.js';

export const STATUSES = ['Placed', 'Confirmed', 'Packed', 'Shipped', 'Delivered'];
export const orderTotal = (o) => totalText(o.total, o.lines.filter((l) => !l.price).length);
export const moved = (o, status) => ({ ...o, status, log: [...o.log, { status, at: Date.now() }] });
// The prices agreed with the customer by phone, one for each line.
export function withPrices(o, prices) {
  const lines = o.lines.map((l, i) => ({ ...l, price: +prices[i] }));
  return { ...o, lines, total: lines.reduce((n, l) => n + l.price * l.qty, 0) + (o.fee || 0) };
}
