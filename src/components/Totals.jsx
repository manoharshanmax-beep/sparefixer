import { inr } from '../services/catalogue.js';
import { plural, totalText } from '../services/text.js';
import { owed, rupee } from '../live/parts.jsx';

// Counted here, for a visitor who is not signed in and for the demo store.
export function Totals({ lines, fee, unknown = 'Agreed by phone' }) {
  const sum = lines.reduce((n, l) => n + (l.total || 0), 0), open = lines.filter((l) => !l.total).length, off = lines.reduce((n, l) => n + (l.price.mrp ? (l.price.mrp - l.price.amount) * l.qty : 0), 0);
  return <div><p className="total"><span>Subtotal, {plural(lines.reduce((n, l) => n + l.qty, 0), 'item')}</span><span className="num">{totalText(sum, open)}</span></p>{off > 0 && <p className="total small soft"><span>Below the printed MRP by</span><span className="num">{inr(off)}</span></p>}<p className="total"><span>Delivery</span><span className="num">{fee === '' || fee == null ? unknown : +fee ? inr(+fee) : 'Free'}</span></p><p className="total big"><span>Total</span><span className="num">{totalText(sum + (+fee || 0), open)}</span></p></div>;
}
// Counted by the server.
export function QuoteTotals({ q }) {
  const good = q.lines.filter((l) => !l.problem), off = good.reduce((n, l) => n + (l.mrp > l.price && l.price ? (l.mrp - l.price) * l.qty : 0), 0);
  return <div><p className="total"><span>Subtotal, {plural(good.reduce((n, l) => n + l.qty, 0), 'item')}</span><span className="num">{owed(q.subtotal, q.open)}</span></p>
    {off > 0 && <p className="total small soft"><span>Below the printed MRP by</span><span className="num">{rupee(off)}</span></p>}
    {q.discount > 0 && <p className="total" style={{ color: 'var(--ok)' }}><span>Coupon {q.coupon?.code}</span><span className="num">− {rupee(q.discount)}</span></p>}
    <p className="total"><span>Delivery</span><span className="num">{q.shippingNote || (q.shipping ? rupee(q.shipping) : 'Free')}</span></p>
    {q.taxes.map((t) => <p key={t.rate} className="total small soft"><span>GST {t.rate}%, inside the price</span><span className="num">{rupee(t.amount)}</span></p>)}
    <p className="total big"><span>Total to pay</span><span className="num">{owed(q.total, q.open)}</span></p>
    {q.open > 0 && <p className="small soft">We call you with the price before we send it. Until then you can cancel, and you pay nothing.</p>}{q.tax == null && <p className="small faint">GST is included in the price where it applies.</p>}</div>;
}
// The main button of a step. On a phone it stays at the bottom of the screen, next to the total.
export const Next = ({ total, children }) => <div className="buy-bar one"><span className="sum"><small>Total</small><b className="num">{total}</b></span>{children}</div>;
