// Razorpay. The keys are Cloudflare secrets: RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET and, for its messages, RAZORPAY_WEBHOOK_SECRET.
// An order is paid only when Razorpay itself says so. What the browser reports is a reason to ask, never a proof.
import { problem } from './log.js';
import { isGone, UNPAID } from '../src/services/orders.js';
import { cancelParts, no, tellPlaced } from '../src/services/desk.js';

const MINUTES = 15; // how long the parts are kept while someone pays
const isTest = (env) => /^rzp_test_/.test(env.RAZORPAY_KEY_ID || '');
// Test keys work while the shop is only trying things out, live keys only once it is open and the owner approved them. Never crossed:
// test money must not buy a real part, and a test order must not take real money.
export function payMode(env, open) {
  if (!env.RAZORPAY_KEY_ID || !env.RAZORPAY_KEY_SECRET) return '';
  return isTest(env) ? (open ? '' : 'test') : open && env.RAZORPAY_LIVE_APPROVED === 'yes' ? 'live' : '';
}
export async function razorpay(env, method, path, body, headers, secret = env.RAZORPAY_KEY_SECRET) {
  const r = await fetch(`${env.RAZORPAY_URL || 'https://api.razorpay.com'}/v1/${path}`, { method, headers: { authorization: 'Basic ' + btoa(`${env.RAZORPAY_KEY_ID}:${secret}`), 'content-type': 'application/json', ...headers }, body: body && JSON.stringify(body), signal: AbortSignal.timeout(15000) }).catch(() => no('The payment service is not answering. Try again in a minute.', 503, 'payment_down'));
  const data = await r.json().catch(() => ({}));
  if (!r.ok) { problem(`Razorpay ${method} ${path.split('?')[0]}: ${r.status} ${data.error?.description || ''}`); no('The payment service refused the request. Try again, or choose cash on delivery.', r.status >= 500 ? 503 : 502, 'payment_refused'); }
  return data;
}
const bytes = (s) => new TextEncoder().encode(s);
export async function signed(secret, text, given) {
  const key = await crypto.subtle.importKey('raw', bytes(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['verify']), hex = String(given || '');
  return /^[0-9a-f]{64}$/.test(hex) && crypto.subtle.verify('HMAC', key, Uint8Array.from(hex.match(/../g), (x) => parseInt(x, 16)), bytes(text));
}
const paise = (n) => Math.round(n * 100), read = (site, id) => site.read('orders', id), save = (site, o) => { site.write('orders', o); return o; };

// The ways to pay that are switched on in the Razorpay account.
let methods = null;
export async function payMethods(env) {
  if (methods && methods.at > Date.now() - 36e5) return methods.list;
  const m = await razorpay(env, 'GET', 'methods', undefined, {}, ''), some = (x) => (x && typeof x === 'object' ? Object.values(x).some(Boolean) : !!x);
  methods = { at: Date.now(), list: { upi: some(m.upi), card: some(m.card), netbanking: some(m.netbanking), wallet: some(m.wallet), wallets: m.wallet && typeof m.wallet === 'object' ? Object.keys(m.wallet).filter((k) => m.wallet[k]) : [] } };
  return methods.list;
}
// What the browser needs to open Razorpay's window. Trying again uses the same Razorpay order, so nobody pays twice by mistake.
export async function startPay(site, id) {
  const { env } = site;
  let o = read(site, id);
  if (o.status !== UNPAID) no(isGone(o.status) ? 'The time to pay for this order is over. Place it again from your cart.' : 'This order needs no online payment any more', 409, 'not_pending');
  if (!o.rzp) {
    const made = await razorpay(env, 'POST', 'orders', { amount: paise(o.total), currency: 'INR', receipt: o.id, notes: { order: o.id } });
    o = read(site, id); if (!o.rzp) o = save(site, { ...o, rzp: made.id });
  }
  return { key: env.RAZORPAY_KEY_ID, orderId: o.rzp, amount: paise(o.total), currency: 'INR', name: 'Sparefixer', description: `Order ${o.id}`, prefill: { name: o.customer, contact: '+91' + o.address.phone }, until: o.payBy, test: isTest(env) };
}
export const hold = (site, id) => { save(site, { ...read(site, id), payBy: Date.now() + MINUTES * 6e4 }); site.wake(MINUTES * 6e4 + 2e4); };

// Asks Razorpay how an order stands and writes down what it says. Answers 'paid', 'pending', 'failed' or 'waiting'.
export async function look(site, id) {
  const { env } = site, was = read(site, id);
  if (!was.rzp) return was.paid ? 'paid' : 'waiting';
  const list = (await razorpay(env, 'GET', `orders/${encodeURIComponent(was.rzp)}/payments`)).items || [];
  for (const p of list) if (p.status === 'authorized') Object.assign(p, await razorpay(env, 'POST', `payments/${encodeURIComponent(p.id)}/capture`, { amount: p.amount, currency: p.currency }));
  for (const p of list.filter((x) => x.status === 'captured')) settle(site, id, p);
  await payBack(site, id);
  const o = read(site, id), bad = list.find((p) => p.status === 'failed');
  if (o.paid) return 'paid';
  if (list.some((p) => p.status === 'created')) return 'pending';
  if (bad && o.status === UNPAID) save(site, { ...o, payments: [{ status: 'failed', error: bad.error_description || 'The bank did not accept the payment' }] });
  return bad ? 'failed' : 'waiting';
}
// Money that arrived is matched once: it pays the order, or it goes back.
function settle(site, id, p) {
  const o = read(site, id), known = [o.paid, ...(o.refunds || []).map((r) => r.payment)];
  if (known.includes(p.id)) return;
  const right = p.amount === paise(o.total) && p.currency === 'INR';
  if (right && o.status === UNPAID && !o.paid) {
    const at = Date.now(), placed = save(site, { ...o, paid: p.id, status: 'Placed', states: undefined, payBy: null, payments: [{ status: 'captured', method: p.method || '', amount: p.amount / 100 }], log: [...o.log, { status: 'Placed', at }] });
    tellPlaced(site.desk(null), placed);
    return;
  }
  // Paid twice, too late, after choosing cash, or with another amount.
  const why = o.paid ? 'paid twice' : isGone(o.status) ? 'paid after the order was closed' : o.payment === 'cod' ? 'paid online after choosing cash on delivery' : `a payment of ₹${p.amount / 100} in place of ₹${o.total}`;
  save(site, { ...o, refunds: [...(o.refunds || []), { id: `${o.id}-R${(o.refunds?.length || 0) + 1}`, amount: p.amount / 100, status: 'pending', payment: p.id, at: Date.now() }] });
  site.tell(o.accountId, `₹${p.amount / 100} for order ${o.id} is on its way back to you: ${why}`, `/orders/${o.id}/refund`); site.tellAdmins(`Order ${o.id}: ${why}. The money is being returned.`, '/admin/orders');
}
// Sends money back that is owed, and follows it until Razorpay says it is done. The same refund is never sent twice.
export async function payBack(site, id) {
  const { env } = site;
  for (const { id: ref } of (read(site, id).refunds || []).filter((r) => ['pending', 'processing'].includes(r.status))) {
    const r = read(site, id).refunds.find((x) => x.id === ref);
    let status = r.status, sent = r.sent;
    try {
      const a = sent ? await razorpay(env, 'GET', `payments/${encodeURIComponent(r.payment)}/refunds/${encodeURIComponent(sent)}`) : await razorpay(env, 'POST', `payments/${encodeURIComponent(r.payment)}/refund`, { amount: paise(r.amount), receipt: ref, notes: { order: id } }, { 'x-refund-idempotency': ref });
      sent = a.id; status = a.status === 'processed' ? 'processed' : a.status === 'failed' ? 'failed' : 'processing';
    } catch (e) { if (e.status !== 503) status = 'failed'; } // 503 is tried again later
    const o = read(site, id);
    save(site, { ...o, refunds: o.refunds.map((x) => (x.id === ref ? { ...x, status, sent } : x)) });
    if (status !== r.status && status === 'processed') site.tell(o.accountId, `₹${r.amount} for order ${id} was paid back`, `/orders/${id}/refund`);
    if (status !== r.status && status === 'failed') site.tellAdmins(`The refund of ₹${r.amount} for order ${id} did not go through. Pay it back in Razorpay.`, '/admin/orders');
  }
  if (read(site, id).refunds?.some((r) => ['pending', 'processing'].includes(r.status))) site.wake(6e5);
}
// Runs by itself: closes orders nobody paid for, so the parts can be sold again, and follows refunds.
export async function sweep(site) {
  for (const o of site.all("SELECT body FROM records WHERE store = 'orders' AND (json_extract(body, '$.status') = ? OR body LIKE '%\"status\":\"pending\"%' OR body LIKE '%\"status\":\"processing\"%')", UNPAID).map((r) => JSON.parse(r.body))) {
    try {
      if (o.status !== UNPAID) { await payBack(site, o.id); continue; }
      if (o.payBy > Date.now()) { site.wake(o.payBy - Date.now() + 2e4); continue; }
      if (o.rzp && ['paid', 'pending'].includes(await look(site, o.id))) { site.wake(12e4); continue; } // the bank is still working on it
      const now = read(site, o.id);
      if (now.status === UNPAID) site.once(() => cancelParts(site.desk(null), now, [...new Set(now.lines.map((l) => l.shopId))], 'Not paid in time', 'time'));
    } catch (e) { problem('Order', o.id, e.message); site.wake(3e5); }
  }
}
