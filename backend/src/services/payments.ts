// Razorpay. The order is created here, the signature is checked here, and only the server decides that something is paid.
import { createHmac } from 'node:crypto';
import { env, razorpayOn, razorpayTest } from '../config.ts';
import { all, one, pool, tx, type Db, type Row } from '../db.ts';
import type { Me } from '../middleware/auth.ts';
import { redact } from '../middleware/route.ts';
import { notFound, Problem } from '../utils/errors.ts';
import { remember } from '../utils/cache.ts';
import { inr, same } from '../utils/values.ts';
import { commitStock, releaseStock, tellPlaced } from './checkout.ts';
import { admins, notify } from './messages.ts';
import { settings } from './settings.ts';
import { addEvent, orderView, recompute } from './orders.ts';

async function razorpay(method: string, path: string, body?: Row, headers: Record<string, string> = {}, secret = env.RAZORPAY_KEY_SECRET!): Promise<Row> {
  let r: Response;
  try { r = await fetch(`${env.RAZORPAY_API_URL}/v1/${path}`, { method, headers: { authorization: 'Basic ' + Buffer.from(`${env.RAZORPAY_KEY_ID}:${secret}`).toString('base64'), 'content-type': 'application/json', ...headers }, body: body && JSON.stringify(body), signal: AbortSignal.timeout(20000) }); }
  catch { throw new Problem('The payment service is not answering. Try again in a minute.', 503, 'payment_down'); }
  const data = (await r.json().catch(() => ({}))) as Row;
  if (!r.ok) { console.error(`Razorpay ${method} ${path}: ${r.status} ${data.error?.description || ''}`); throw Object.assign(new Problem('The payment service refused the request. Try again, or choose cash on delivery.', 502, 'payment_refused'), { reason: data.error?.description, status: r.status >= 500 ? 503 : 502 }); }
  return data;
}

// The ways to pay that are switched on in the Razorpay account, asked from Razorpay with the public key only.
export const payMethods = async () => ((await settings()).online_payment_enabled && razorpayOn ? remember('razorpay:methods', 3600, async () => {
  const m = await razorpay('GET', 'methods', undefined, {}, ''), some = (x: unknown) => (x && typeof x === 'object' ? Object.values(x).some(Boolean) : !!x);
  return { upi: some(m.upi), card: some(m.card), netbanking: some(m.netbanking), wallet: some(m.wallet), wallets: m.wallet && typeof m.wallet === 'object' ? Object.keys(m.wallet).filter((k) => m.wallet[k]) : [], emi: some(m.emi), paylater: some(m.paylater) };
}) : null);
// What the browser needs to open Razorpay's window. Trying again reuses the same Razorpay order, so a customer cannot pay twice by mistake.
export async function startPayment(orderId: string) {
  if (!razorpayOn) throw new Problem('Online payment is not switched on yet', 409, 'payment');
  const o = (await one('select o.*, p.name, p.email from orders o join profiles p on p.id = o.user_id where o.id = $1', [orderId]))!;
  if (o.status !== 'payment_pending') throw new Problem(o.status === 'cancelled' ? 'The time to pay for this order is over. Place it again from your cart.' : 'This order is already paid', 409, 'not_pending');
  let p = await one(`select * from payments where order_id = $1 and provider = 'razorpay'`, [orderId]);
  if (!p) {
    const made = await razorpay('POST', 'orders', { amount: o.total_paise, currency: 'INR', receipt: o.ref, notes: { order: o.ref } });
    p = await one(`insert into payments (order_id, provider, provider_order_id, amount_paise, status, test_mode) values ($1, 'razorpay', $2, $3, 'created', $4) returning *`, [orderId, made.id, o.total_paise, razorpayTest]);
  }
  return { key: env.RAZORPAY_KEY_ID, orderId: p!.provider_order_id, amount: p!.amount_paise, currency: 'INR', name: 'Sparefixer', description: `Order ${o.ref}`, prefill: { name: o.name, email: o.email || '', contact: '+91' + o.phone }, until: o.expires_at, test: razorpayTest };
}
export async function payAgain(me: Me, ref: string) {
  const o = await one('select id from orders where ref = $1 and user_id = $2', [ref, me.id]);
  if (!o) throw notFound('That order');
  return startPayment(o.id);
}
// Where a payment stands. Asks Razorpay too, so a lost message does not leave the customer waiting.
export async function paymentState(me: Me, ref: string) {
  const read = () => one(`select o.id, o.ref, o.status, o.payment_method, o.total_paise, o.expires_at, p.provider_order_id, p.status as paid, p.error from orders o left join payments p on p.order_id = o.id and p.provider = 'razorpay' and p.provider_order_id is not null where o.ref = $1 and o.user_id = $2`, [ref, me.id]);
  let o = await read();
  if (!o) throw notFound('That order');
  let going = false, failed = ''; // `going`: the bank is still working on one
  if (o.status === 'payment_pending' && o.provider_order_id) {
    const tries = ((await razorpay('GET', `orders/${o.provider_order_id}/payments`).catch(() => null))?.items || []) as Row[], good = tries.find((p) => p.status === 'captured' || p.status === 'authorized');
    if (good) { await takePayment(good.id); o = (await read())!; } else { going = tries.some((p) => p.status === 'created'); failed = tries.find((p) => p.status === 'failed')?.error_description || (tries.some((p) => p.status === 'failed') ? 'The bank did not accept the payment' : ''); }
  }
  return { id: o.ref, status: o.status !== 'payment_pending' ? (o.status === 'cancelled' ? 'cancelled' : o.payment_method === 'cod' ? 'cash' : 'paid') : going ? 'pending' : o.paid === 'failed' || failed ? 'failed' : 'waiting', reason: o.status === 'payment_pending' ? o.error || failed : '', total: o.total_paise / 100, until: o.expires_at };
}
// “Pay in cash instead”, for an order that is still waiting for its online payment.
export async function payInCash(me: Me, ref: string) {
  if (!(await settings()).cod_enabled) throw new Problem('Cash on delivery is not offered right now', 409, 'payment');
  if (['paid', 'cash'].includes((await paymentState(me, ref)).status)) return orderView(me, ref); // the money came after all, or it was pressed twice
  await tx(async (db) => {
    const o = await one('select * from orders where ref = $1 and user_id = $2 for update', [ref, me.id], db);
    if (!o) throw notFound('That order');
    if (o.status !== 'payment_pending') throw new Problem('The time to pay for this order is over. Place it again from your cart.', 409, 'not_pending');
    await db.query(`update payments set status = 'cancelled' where order_id = $1 and provider = 'razorpay' and status in ('created', 'failed')`, [o.id]);
    await db.query(`insert into payments (order_id, seller_order_id, provider, amount_paise, status, test_mode) select order_id, id, 'cod', total_paise, 'due', $2 from seller_orders where order_id = $1`, [o.id, o.is_test]);
    await db.query(`update orders set payment_method = 'cod', status = 'placed', placed_at = now(), expires_at = null where id = $1`, [o.id]);
    await db.query(`update seller_orders set status = 'placed' where order_id = $1`, [o.id]);
    await commitStock(db, o.id);
    await addEvent(db, o.id, null, 'placed', me.id, 'Changed to cash on delivery');
    await tellPlaced(db, o.id);
  });
  return orderView(me, ref);
}
// The browser came back from Razorpay with a signed answer.
export async function confirmPayment(me: Me, ref: string, d: { razorpay_order_id: string; razorpay_payment_id: string; razorpay_signature: string }) {
  const o = await one(`select o.id, p.provider_order_id from orders o join payments p on p.order_id = o.id and p.provider = 'razorpay' where o.ref = $1 and o.user_id = $2`, [ref, me.id]);
  if (!o) throw notFound('That order');
  const right = createHmac('sha256', env.RAZORPAY_KEY_SECRET!).update(`${o.provider_order_id}|${d.razorpay_payment_id}`).digest('hex');
  if (d.razorpay_order_id !== o.provider_order_id || !same(right, d.razorpay_signature)) throw new Problem('This payment could not be confirmed. If money left your account, it will be matched or returned.', 400, 'bad_signature');
  await takePayment(d.razorpay_payment_id);
  return orderView(me, ref);
}
// Asks Razorpay itself about the payment, then settles it.
async function takePayment(paymentId: string) {
  let p = await razorpay('GET', `payments/${encodeURIComponent(paymentId)}`);
  if (p.status === 'authorized') p = await razorpay('POST', `payments/${encodeURIComponent(paymentId)}/capture`, { amount: p.amount, currency: p.currency });
  if (p.status !== 'captured') throw new Problem('The payment is not finished yet. We will update the order when it is.', 409, 'not_captured');
  await settle(p);
}

// Marks the order paid, once. Handles the same news arriving twice, a second payment, and money that came after the stock was given back.
export async function settle(p: Row) {
  await tx(async (db) => {
    const row = await one('select * from payments where provider_order_id = $1', [p.order_id], db);
    if (!row) { console.error(`Payment ${p.id} is for an order we do not know: ${p.order_id}`); return; }
    const o = (await one('select * from orders where id = $1 for update', [row.order_id], db))!, pay = (await one('select * from payments where id = $1 for update', [row.id], db))!;
    if (pay.provider_payment_id === p.id && pay.status === 'captured') return;
    if (pay.status === 'captured') {
      // Paid a second time. The extra money goes straight back.
      const extra = await one(`insert into payments (order_id, provider, provider_payment_id, amount_paise, status, method, test_mode, error) values ($1, 'razorpay', $2, $3, 'captured', $4, $5, 'Second payment for the same order') on conflict (provider_payment_id) do nothing returning *`, [o.id, p.id, p.amount, p.method || '', razorpayTest], db);
      if (extra) { await db.query(`insert into transactions (kind, amount_paise, order_id, payment_id) values ('payment', $1, $2, $3)`, [p.amount, o.id, extra.id]); await refund(db, extra, null, p.amount, 'Paid twice'); }
      return;
    }
    if (p.amount !== pay.amount_paise || p.currency !== 'INR') { console.error(`Payment ${p.id} has the wrong amount`); await db.query('update payments set error = $2 where id = $1', [pay.id, `Paid ${p.amount} ${p.currency} instead of ${pay.amount_paise}`]); await notify(db, await admins(db, 'payments'), 'payment', `Order ${o.ref} was paid with a wrong amount. Check it in Razorpay.`, '/admin/payments'); return; }
    await db.query(`update payments set provider_payment_id = $2, status = 'captured', method = $3, error = '' where id = $1`, [pay.id, p.id, p.method || '']);
    await db.query(`insert into transactions (kind, amount_paise, order_id, payment_id) values ('payment', $1, $2, $3)`, [p.amount, o.id, pay.id]);
    // Only an order that ran out of time comes back. One the customer cancelled stays cancelled and is refunded.
    const timedOut = o.status === 'cancelled' && !(await one(`select 1 from seller_orders where order_id = $1 and cancelled_by <> 'system'`, [o.id], db));
    if (o.status === 'payment_pending' || (timedOut && (await holdAgain(db, o.id)))) {
      await db.query(`update orders set status = 'placed', placed_at = now(), expires_at = null where id = $1`, [o.id]);
      await db.query(`update seller_orders set status = 'placed', cancel_reason = '', cancelled_by = '' where order_id = $1`, [o.id]);
      await commitStock(db, o.id);
      await addEvent(db, o.id, null, 'payment_confirmed', null);
      await addEvent(db, o.id, null, 'placed', null);
      await notify(db, [o.user_id], 'payment', `We received ${inr(p.amount)} for order ${o.ref}`, `/account/orders/${o.ref}`, { template: 'payment_received', data: { ref: o.ref, total: inr(p.amount) } });
      await tellPlaced(db, o.id);
    } else {
      const cash = o.payment_method === 'cod';
      await refund(db, { ...pay, provider_payment_id: p.id }, null, p.amount, cash ? 'Paid online after choosing cash on delivery' : 'Paid after the order was closed');
      await notify(db, [o.user_id], 'refund', cash ? `Order ${o.ref} is cash on delivery, so your online payment of ${inr(p.amount)} is on its way back` : `Order ${o.ref} was closed before your payment arrived, so ${inr(p.amount)} is on its way back`, `/account/orders/${o.ref}`, { template: 'refund', data: { ref: o.ref, text: cash ? `You chose cash on delivery, and an online payment of ${inr(p.amount)} arrived afterwards. The full amount is being returned.` : `Your payment of ${inr(p.amount)} arrived after the order had closed and the part was gone. The full amount is being returned.` } });
    }
  });
}
// The money came late. If every part is still there, the order goes ahead.
async function holdAgain(db: Db, orderId: string) {
  const need = await all(`select r.inventory_id as id, sum(r.qty)::int as qty from stock_reservations r where r.order_id = $1 group by 1 order by 1`, [orderId], db);
  const have = new Map((await all('select id, stock - reserved as free from shop_inventory where id = any($1) and deleted_at is null and not paused order by id for update', [need.map((n) => n.id)], db)).map((x) => [x.id, x.free]));
  if (!need.length || need.some((n) => (have.get(n.id) ?? 0) < n.qty)) return false;
  for (const n of need) await db.query('update shop_inventory set reserved = reserved + $2 where id = $1', [n.id, n.qty]);
  await db.query(`update stock_reservations set state = 'held' where order_id = $1`, [orderId]);
  return true;
}

// ---- Webhook. Razorpay may send the same event several times, and in any order. ----
export async function webhook(raw: Buffer, signature: string, eventId: string) {
  if (!razorpayOn) throw notFound('That page');
  if (!same(createHmac('sha256', env.RAZORPAY_WEBHOOK_SECRET!).update(raw).digest('hex'), signature)) throw new Problem('Wrong signature', 401);
  const event = JSON.parse(raw.toString()) as Row, id = eventId || createHmac('sha256', 'event').update(raw).digest('hex');
  await pool.query(`insert into payment_events (provider, event_id, type, payload) values ('razorpay', $1, $2, $3) on conflict do nothing`, [id, event.event, JSON.stringify(redact({ payment: pickPayment(event.payload?.payment?.entity), refund: event.payload?.refund?.entity }))]);
  // Claimed by one worker. A repeat that was handled before stops here.
  const mine = await one(`update payment_events set error = 'working' where provider = 'razorpay' and event_id = $1 and handled_at is null and (error <> 'working' or created_at < now() - interval '1 minute') returning id`, [id]);
  if (!mine) return;
  try {
    const p = event.payload?.payment?.entity, r = event.payload?.refund?.entity;
    if ((event.event === 'payment.captured' || event.event === 'order.paid') && p) await settle(p);
    else if (event.event === 'payment.authorized' && p) await takePayment(p.id);
    else if (event.event === 'payment.failed' && p) await failed(p);
    else if (event.event === 'refund.processed' && r) await refundDone(r.id, r.receipt || r.notes?.refund);
    else if (event.event === 'refund.failed' && r) await pool.query(`update refunds set status = 'failed', error = 'Razorpay could not return the money' where provider_refund_id = $1 and status <> 'processed'`, [r.id]);
    await pool.query(`update payment_events set handled_at = now(), error = '' where id = $1`, [mine.id]);
  } catch (e: any) { await pool.query('update payment_events set error = $2 where id = $1', [mine.id, e.message]); throw e; } // answered with an error, so Razorpay sends it again
}
const pickPayment = (p?: Row) => p && { id: p.id, order_id: p.order_id, amount: p.amount, currency: p.currency, status: p.status, method: p.method, error_description: p.error_description };
async function failed(p: Row) {
  const row = await one(`update payments set error = $2, status = case when status = 'created' then 'failed' else status end where provider_order_id = $1 and status in ('created', 'failed') returning order_id`, [p.order_id, String(p.error_description || 'The payment did not go through').slice(0, 300)]);
  // The order stays open until its 15 minutes are over, so the customer can try another way.
  if (row) await addEvent(pool, row.order_id, null, 'payment_failed', null, String(p.error_description || '').slice(0, 200));
}

// ---- Refunds ----
export async function refund(db: Db, payment: Row, sellerOrderId: string | null, amount: number, reason: string, returnId: string | null = null) {
  if (amount <= 0) return null;
  await db.query('update payments set refunded_paise = refunded_paise + $2 where id = $1', [payment.id, amount]); // the table refuses more than was paid
  return one('insert into refunds (payment_id, order_id, seller_order_id, return_id, amount_paise, reason) values ($1, $2, $3, $4, $5, $6) returning *', [payment.id, payment.order_id, sellerOrderId, returnId, amount, reason], db);
}
// Sent one at a time by the background job. The same key every time, so a retry cannot pay back twice.
export async function sendRefunds() {
  if (!razorpayOn) return 0;
  const rows = await all(`update refunds r set attempts = attempts + 1, status = 'processing' from payments p where p.id = r.payment_id and p.provider = 'razorpay' and (r.status = 'pending' or (r.status = 'processing' and r.provider_refund_id is null and r.updated_at < now() - interval '10 minutes')) and r.attempts < 8 and r.updated_at < now() - make_interval(secs => case when r.attempts = 0 then 0 else 30 * 2 ^ r.attempts end) returning r.*, p.provider_payment_id`);
  for (const r of rows) {
    try {
      const made = await razorpay('POST', `payments/${r.provider_payment_id}/refund`, { amount: r.amount_paise, receipt: r.id, notes: { refund: r.id } }, { 'X-Refund-Idempotency': r.id });
      await pool.query('update refunds set provider_refund_id = $2 where id = $1', [r.id, made.id]);
      if (made.status === 'processed') await refundDone(made.id, r.id);
    } catch (e: any) { await pool.query(`update refunds set status = $2, error = $3 where id = $1 and status = 'processing'`, [r.id, r.attempts >= 8 ? 'failed' : 'pending', e.reason || e.message]); }
  }
  return rows.length;
}
export async function refundDone(providerId: string | null, id: string | null, reference = '') {
  await tx(async (db) => {
    const r = await one(`update refunds set status = 'processed', error = '', provider_refund_id = coalesce(provider_refund_id, $1), reference = case when $3 = '' then reference else $3 end where (provider_refund_id = $1 or id::text = $2) and status <> 'processed' returning *`, [providerId, id, reference], db);
    if (!r) return;
    const o = (await one('select ref, user_id from orders where id = $1', [r.order_id], db))!;
    await db.query(`insert into transactions (kind, amount_paise, order_id, shop_id, payment_id, refund_id) values ('refund', $1, $2, (select shop_id from seller_orders where id = $3), $4, $5) on conflict do nothing`, [-r.amount_paise, r.order_id, r.seller_order_id, r.payment_id, r.id]);
    if (r.return_id) await db.query(`update returns set status = 'refunded' where id = $1`, [r.return_id]);
    if (r.seller_order_id && (await one(`update seller_orders set status = 'refunded' where id = $1 and status = 'returned' returning 1`, [r.seller_order_id], db))) { await addEvent(db, r.order_id, r.seller_order_id, 'refunded', null); await recompute(db, r.order_id); }
    await notify(db, [o.user_id], 'refund', `${inr(r.amount_paise)} was returned for order ${o.ref}`, `/account/orders/${o.ref}`, { template: 'refund', data: { ref: o.ref, text: `We returned ${inr(r.amount_paise)}. Banks usually show it within 5 to 7 working days.` } });
  });
}
// ---- Orders nobody paid for ----
export async function closeUnpaid() {
  const old = await all(`select o.id, p.provider_order_id from orders o left join payments p on p.order_id = o.id and p.provider = 'razorpay' where o.status = 'payment_pending' and o.expires_at < now() order by o.expires_at limit 50`);
  for (const o of old) {
    // One last look, in case the payment went through but the message about it was lost.
    if (razorpayOn && o.provider_order_id) {
      try { const paid = (await razorpay('GET', `orders/${o.provider_order_id}/payments`)).items?.find((p: Row) => p.status === 'captured' || p.status === 'authorized'); if (paid) { await takePayment(paid.id); continue; } }
      catch (e: any) { console.error('Could not check an unpaid order:', e.message); continue; } // tried again in a minute, the parts stay held
    }
    await tx(async (db) => {
      if (!(await one(`update orders set status = 'cancelled' where id = $1 and status = 'payment_pending' returning id`, [o.id], db))) return;
      await db.query(`update seller_orders set status = 'cancelled', cancelled_by = 'system', cancel_reason = 'Not paid in time' where order_id = $1`, [o.id]);
      await db.query(`update payments set status = 'cancelled' where order_id = $1 and status in ('created', 'failed')`, [o.id]);
      await releaseStock(db, o.id);
      await addEvent(db, o.id, null, 'cancelled', null, 'Not paid in time');
    });
  }
  return old.length;
}
