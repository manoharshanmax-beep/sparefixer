// Returns: asked for by the customer, decided by the shop, paid back once the part is in the shop's hands.
import { all, one, tx, type Row } from '../db.ts';
import { mayAdmin, needShop, shopsOf, type Me } from '../middleware/auth.ts';
import { notFound, Problem } from '../utils/errors.ts';
import { inr, newRef, rupees } from '../utils/values.ts';
import { photoUrl, takePhotos } from './files.ts';
import { admins, notify, shopPeople } from './messages.ts';
import { addEvent, recompute } from './orders.ts';
import { refund, refundDone } from './payments.ts';
import { settings } from './settings.ts';

const LIST = `select r.id, r.ref, r.qty, r.reason, r.details, r.photos, r.status, r.note, r.want, r.collect, r.collect_on::text as collect_on, r.sent_with, r.created_at, r.user_id, so.ref as order_part, so.shop_id, o.ref as order_ref, oi.name, oi.part_no, oi.maker, oi.total_paise, oi.qty as bought, s.name as shop, p.name as customer, o.payment_method,
    f.status as refund_status, f.amount_paise as refund_amount, f.id as refund_id, f.reference, f.error from returns r join order_items oi on oi.id = r.order_item_id join seller_orders so on so.id = r.seller_order_id join orders o on o.id = so.order_id join shops s on s.id = so.shop_id join profiles p on p.id = r.user_id left join refunds f on f.return_id = r.id`;
const json = (r: Row) => ({ id: r.id, ref: r.ref, orderRef: r.order_ref, part: r.order_part, name: r.name, brand: r.maker, partNo: r.part_no, qty: r.qty, amount: rupees(Math.floor((r.total_paise * r.qty) / r.bought)), reason: r.reason, details: r.details, photos: r.photos.map(photoUrl), status: r.status, note: r.note, want: r.want, collect: r.collect, collectOn: r.collect_on, sentWith: r.sent_with, shop: r.shop, customer: r.customer, payment: r.payment_method, at: r.created_at, refund: r.refund_id ? { id: r.refund_id, status: r.refund_status, amount: rupees(r.refund_amount), reference: r.reference, error: r.error } : null });
export const myReturns = async (me: Me) => (await all(LIST + ' where r.user_id = $1 order by r.created_at desc', [me.id])).map(json);
export const shopReturns = async (me: Me, shopId: string) => { await needShop(me, shopId, 'orders', 'orders'); return (await all(LIST + ' where so.shop_id = $1 order by r.created_at desc limit 200', [shopId])).map(json); };
export const allReturns = async () => (await all(LIST + ` order by (r.status in ('requested', 'approved', 'received')) desc, r.created_at desc limit 500`)).map(json);

export async function askReturn(me: Me, d: { itemId: string; qty: number; reason: string; details: string; photos: string[]; want: 'refund' | 'replacement' }) {
  const photos = await takePhotos(me, d.photos), days = (await settings()).return_days;
  const id = await tx(async (db) => {
    const i = await one('select oi.*, so.status, so.shop_id, so.delivered_at, so.ref as part_ref, o.user_id from order_items oi join seller_orders so on so.id = oi.seller_order_id join orders o on o.id = so.order_id where oi.id = $1 for update of so', [d.itemId], db);
    if (!i || i.user_id !== me.id) throw notFound('That part');
    if (!['delivered', 'return_requested'].includes(i.status)) throw new Problem('A part can be returned after it is delivered', 409);
    if (i.returnable === false) throw new Problem('The shop does not take this part back. Contact Sparefixer if it is wrong or damaged.', 409, 'not_returnable');
    if (Date.now() - +i.delivered_at > days * 86400000) throw new Problem(`The ${days} days for a return are over`, 409, 'too_late');
    const before = (await one(`select coalesce(sum(qty), 0)::int as n from returns where order_item_id = $1 and status in ('requested', 'approved', 'received', 'refunded')`, [i.id], db))!.n;
    if (before + d.qty > i.qty) throw new Problem(`You can return ${i.qty - before} of this part`, 409);
    let r: Row;
    try { r = (await one('insert into returns (ref, order_item_id, seller_order_id, user_id, qty, reason, details, photos, want) values ($1, $2, $3, $4, $5, $6, $7, $8, $9) returning id, ref', [newRef('RT'), i.id, i.seller_order_id, me.id, d.qty, d.reason, d.details, photos, d.want], db))!; }
    catch (e: any) { if (e.code === '23505') throw new Problem('A return for this part is already open', 409); throw e; }
    await db.query(`update seller_orders set status = 'return_requested' where id = $1`, [i.seller_order_id]);
    await addEvent(db, i.order_id, i.seller_order_id, 'return_requested', me.id, `${d.qty} × ${i.name}: ${d.reason}`);
    await recompute(db, i.order_id);
    await notify(db, await shopPeople(db, i.shop_id, 'orders'), 'return', `${d.want === 'replacement' ? 'Replacement' : 'Return'} ${r.ref} for ${i.part_ref}: ${d.reason}`, '/seller/returns', { template: 'reply', data: { title: `Return request ${r.ref}`, text: `${d.qty} × ${i.name}. ${d.reason}. ${d.details}`, link: '/seller/returns' } });
    return r.id as string;
  });
  return json((await one(LIST + ' where r.id = $1', [id]))!);
}
// `refund` with “received” pays the money back also when a replacement was asked for, for example when none is left.
export async function moveReturn(me: Me, id: string, to: 'approved' | 'rejected' | 'received' | 'replaced' | 'cancelled', d: { note: string; restock?: boolean; refund?: boolean; collect?: boolean; collectOn?: string | null; sentWith?: string }) {
  const r = await one(LIST + ' where r.id::text = $1', [id]);
  if (!r) throw notFound('That return');
  if (to === 'cancelled') { if (r.user_id !== me.id) throw notFound('That return'); } else if (!mayAdmin(me, 'orders')) { if (!(await shopsOf(me)).some((s) => s.id === r.shop_id && s.permissions.includes('orders'))) throw notFound('That return'); }
  if (to === 'rejected' && !d.note) throw new Problem('Tell the customer why', 422);
  await tx(async (db) => {
    const from = { approved: ['requested'], rejected: ['requested', 'approved'], received: d.refund ? ['approved', 'received'] : ['approved'], replaced: ['received'], cancelled: ['requested', 'approved'] }[to];
    const x = await one(`update returns set status = $2, note = $3, restock = restock or $4, want = case when $6 then 'refund' else want end, collect = coalesce($7, collect), collect_on = coalesce($8, collect_on), sent_with = coalesce($9, sent_with) where id = $1 and status = any($5) and (status <> 'received' or want = 'replacement') returning *`, [r.id, to, d.note, to === 'received' && !!d.restock, from, to === 'received' && !!d.refund, to === 'approved' ? !!d.collect : null, to === 'approved' ? d.collectOn || null : null, to === 'approved' || to === 'replaced' ? d.sentWith || '' : null], db);
    if (!x) throw new Problem('This return is not at that step', 409, 'wrong_step');
    const i = (await one('select oi.*, o.ref as order_ref, o.payment_method from order_items oi join orders o on o.id = oi.order_id where oi.id = $1', [x.order_item_id], db))!;
    if (to === 'received') {
      if (d.restock && r.status !== 'received') await db.query('update shop_inventory set stock = stock + $2 where id = $1 and stock is not null', [i.inventory_id, x.qty]); // only when it can be sold again
    }
    if (to === 'received' && x.want === 'refund') {
      const pay = await one(`select * from payments where (seller_order_id = $1 or (order_id = $2 and seller_order_id is null)) and status in ('captured', 'collected') order by created_at limit 1`, [x.seller_order_id, i.order_id], db);
      if (!pay) throw new Problem('There is no payment on record to return', 409);
      const f = await refund(db, pay, x.seller_order_id, Math.floor((i.total_paise * x.qty) / i.qty), `Return ${x.ref}`, x.id);
      if (pay.provider === 'cod') await notify(db, await admins(db, 'payments'), 'refund', `Pay back ${inr(f!.amount_paise)} for return ${x.ref}`, '/admin/refunds');
    }
    // The replacement is one more part from the shelf. A shop that does not count its stock is not stopped.
    if (to === 'replaced' && !(await one('update shop_inventory set stock = stock - $2 where id = $1 and (stock is null or stock - reserved >= $2) returning id', [i.inventory_id, x.qty], db))) throw new Problem('There is not enough stock for a replacement. Pay the money back instead.', 409, 'no_stock');
    // Back to delivered when nothing is open any more, or returned when every part came back.
    const left = (await one(`select count(*) filter (where r.status in ('requested', 'approved') or (r.status = 'received' and r.want = 'replacement'))::int as open, (select sum(qty)::int from order_items where seller_order_id = $1) as bought, coalesce(sum(r.qty) filter (where r.status in ('received', 'refunded') and r.want = 'refund'), 0)::int as back from returns r where r.seller_order_id = $1`, [x.seller_order_id], db))!;
    const next = left.open ? 'return_requested' : left.back >= left.bought ? 'returned' : 'delivered';
    if ((await one('update seller_orders set status = $2 where id = $1 and status <> $2 returning id', [x.seller_order_id, next], db)) && next === 'returned') await addEvent(db, i.order_id, x.seller_order_id, 'returned', me.id);
    else await addEvent(db, i.order_id, x.seller_order_id, 'return_requested', me.id, { approved: 'The shop accepted the return', rejected: `The shop refused the return: ${d.note}`, received: 'The shop has the part back', replaced: 'The shop sent the replacement', cancelled: 'The customer cancelled the return' }[to]);
    await recompute(db, i.order_id);
    if (to === 'cancelled') await notify(db, await shopPeople(db, r.shop_id, 'orders'), 'return', `Return ${x.ref} was cancelled by the customer`, '/seller/returns');
    else { const title = { approved: `Return ${x.ref} is accepted`, rejected: `Return ${x.ref} was refused`, received: `The shop received return ${x.ref}`, replaced: `Your replacement for ${x.ref} is on its way` }[to]; await notify(db, [x.user_id], 'return', title, `/account/orders/${i.order_ref}`, { template: 'reply', data: { title, text: to === 'approved' ? (d.collect ? `The part will be picked up from you${d.collectOn ? ` on ${new Date(d.collectOn).toLocaleDateString('en-IN', { day: 'numeric', month: 'long', timeZone: 'UTC' })}` : ''}. Keep it in its box. ` : 'Bring or send the part to the shop in its box. ') + d.note : to === 'received' ? (x.want === 'refund' ? 'Your money is on its way back.' : 'The shop will send the replacement next.') : [d.sentWith && `Sent with ${d.sentWith}.`, d.note].filter(Boolean).join(' '), link: `/account/orders/${i.order_ref}` } }); }
  });
  return json((await one(LIST + ' where r.id = $1', [r.id]))!);
}
// Cash orders are paid back by hand, so an administrator records how.
export const allRefunds = async (status?: string) => (await all(`select r.id, r.amount_paise, r.status, r.reason, r.reference, r.error, r.created_at as at, o.ref as "orderRef", p.provider, c.name as customer, o.phone from refunds r join orders o on o.id = r.order_id join payments p on p.id = r.payment_id join profiles c on c.id = o.user_id where ($1::text is null or r.status = $1) order by (r.status in ('pending', 'failed')) desc, r.created_at desc limit 500`, [status || null])).map(({ amount_paise, ...r }) => ({ ...r, amount: rupees(amount_paise) }));
export async function paidBack(id: string, reference: string) {
  const r = await one(`select r.status, p.provider from refunds r join payments p on p.id = r.payment_id where r.id::text = $1`, [id]);
  if (!r) throw notFound('That refund');
  if (r.status === 'processed') throw new Problem('This refund is already done', 409);
  if (r.provider !== 'cod' && r.status !== 'failed') throw new Problem('Razorpay is returning this money by itself', 409);
  await refundDone(null, id, reference);
}
export async function retryRefund(id: string) { if (!(await one(`update refunds r set status = 'pending', attempts = 0, error = '' from payments p where p.id = r.payment_id and p.provider = 'razorpay' and r.id::text = $1 and r.status = 'failed' returning r.id`, [id]))) throw new Problem('Only a failed online refund can be tried again', 409); }
