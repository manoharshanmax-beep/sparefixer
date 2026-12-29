// Every night: the payments at Razorpay against the orders here. It only lists what does not match. It never moves money and never changes an order.
import { razorpay } from './pay.js';

const DAYS = 3, HOUR = 36e5, inr = (n) => '₹' + n.toLocaleString('en-IN'), came = ['captured', 'refunded'];
async function differences(site) {
  const { env } = site, now = Date.now(), since = now - DAYS * 24 * HOUR, range = `from=${Math.floor(since / 1000)}&to=${Math.floor(now / 1000)}`, list = [], found = [];
  for (let skip = 0, some; !some || some.length === 100; skip += 100) list.push(...(some = (await razorpay(env, 'GET', `payments?${range}&count=100&skip=${skip}`)).items || []));
  const orders = site.list('orders').filter((o) => o.rzp), byRzp = new Map(orders.map((o) => [o.rzp, o])), seen = new Set(list.map((p) => p.id)), say = (order, payment, what) => found.push({ order, payment, what });
  // A payment from before these days, whose order or refund is from these days.
  for (const o of orders) for (const id of new Set([o.log.some((e) => e.at > since) && o.paid, ...(o.refunds || []).filter((r) => r.at > since).map((r) => r.payment)])) {
    if (!id || seen.has(id)) continue;
    seen.add(id);
    try { list.push(await razorpay(env, 'GET', 'payments/' + encodeURIComponent(id))); } catch (e) { if (e.status === 503) throw e; say(o.id, id, 'The order counts as paid, and Razorpay does not know this payment.'); }
  }
  // A refund with a reference was paid back by hand, outside Razorpay.
  for (const p of list) {
    const o = byRzp.get(p.order_id), amount = p.amount / 100, back = (o?.refunds || []).filter((r) => r.payment === p.id && !r.reference && ['processing', 'processed'].includes(r.status)).reduce((n, r) => n + r.amount, 0), returned = (p.amount_refunded || 0) / 100;
    if (p.status === 'authorized' && p.created_at * 1000 < now - HOUR) say(o?.id || '', p.id, `${inr(amount)} waits at Razorpay and was not taken.`);
    if (o?.paid === p.id && !came.includes(p.status)) say(o.id, p.id, `The order counts as paid, and Razorpay says “${p.status}”.`);
    if (!came.includes(p.status)) continue;
    if (!o) say('', p.id, `${inr(amount)} came in, and no order here belongs to it.`);
    else if (o.paid !== p.id && !(o.refunds || []).some((r) => r.payment === p.id)) say(o.id, p.id, `${inr(amount)} came in, and the order does not show it.`);
    else if (o.paid === p.id && o.payments?.[0]?.amount !== amount) say(o.id, p.id, `Razorpay has ${inr(amount)}, the order has ${inr(o.payments?.[0]?.amount || 0)}.`);
    if (o && returned !== back) say(o.id, p.id, `Razorpay paid back ${inr(returned)}, the order says ${inr(back)}.`);
  }
  for (const o of orders) for (const r of o.refunds || []) if (['pending', 'processing'].includes(r.status) && r.at < now - 7 * 24 * HOUR) say(o.id, r.payment, `A refund of ${inr(r.amount)} is not finished after a week.`);
  return { days: DAYS, payments: list.length, found };
}
export const lastCheck = (site) => { const m = site.one("SELECT v FROM meta WHERE k = 'money'"); return m ? JSON.parse(m.v) : null; };
export async function checkMoney(site) {
  if (!site.env.RAZORPAY_KEY_ID || !site.env.RAZORPAY_KEY_SECRET) return null;
  const before = new Set((lastCheck(site)?.found || []).map((x) => x.payment + x.what)), result = { at: Date.now(), ...await differences(site).catch((e) => { if (!e.status) throw e; return { error: 'Razorpay did not answer, so nothing was compared.' }; }) };
  site.sql.exec("INSERT OR REPLACE INTO meta VALUES ('money', ?)", JSON.stringify(result));
  if (result.error) site.tellAdmins('The payments could not be compared with Razorpay. Try it again under Payments.', '/admin/payments');
  else if (result.found.some((x) => !before.has(x.payment + x.what))) site.tellAdmins(`${result.found.length === 1 ? 'One payment does' : `${result.found.length} payments do`} not match the orders. Nothing was changed. See Payments.`, '/admin/payments');
  return result;
}
