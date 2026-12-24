// Conversations: questions to a shop, requests for a price, and support tickets.
import { all, one, pool, tx, type Row } from '../db.ts';
import { mayAdmin, needShop, shopsOf, type Me } from '../middleware/auth.ts';
import { notFound, Problem } from '../utils/errors.ts';
import { inr, newRef, paise, type Vehicle } from '../utils/values.ts';
import { photoUrl, takePhotos } from './files.ts';
import { admins, notify, shopPeople } from './messages.ts';

const ASKED = `select e.id, e.ref, e.kind, e.status, e.vehicle, e.phone, e.photos, e.created_at as at, e.updated_at as "updatedAt", e.shop_id as "shopId", e.user_id, s.name as shop, s.slug as "shopSlug", p.name as part, p.part_no as "partNo", p.ref as "productId", c.name as customer,
  (select json_agg(json_build_object('id', m.id, 'text', m.body, 'fromShop', m.from_shop, 'price', m.quoted_paise / 100.0, 'at', m.created_at) order by m.created_at) from enquiry_messages m where m.enquiry_id = e.id) as messages
  from enquiries e join profiles c on c.id = e.user_id left join shops s on s.id = e.shop_id left join products p on p.id = e.product_id`;
const asked = ({ user_id, ...r }: Row) => ({ ...r, photos: r.photos.map(photoUrl) });
export const myQuestions = async (me: Me) => (await all(ASKED + ' where e.user_id = $1 order by e.updated_at desc limit 200', [me.id])).map(asked);
export const shopQuestions = async (me: Me, shopId: string) => { await needShop(me, shopId, 'enquiries', 'support'); return (await all(ASKED + ` where e.shop_id = $1 order by (e.status = 'open') desc, e.updated_at desc limit 200`, [shopId])).map(asked); };
export const siteQuestions = async () => (await all(ASKED + ` where e.shop_id is null order by (e.status = 'open') desc, e.updated_at desc limit 200`)).map(asked);
export async function ask(me: Me, d: { shopId?: string | null; productId?: string | null; kind: 'stock' | 'quote' | 'question'; vehicle: Vehicle | null; text: string; phone: string; photos: string[] }) {
  const photos = await takePhotos(me, d.photos);
  const id = await tx(async (db) => {
    const shop = d.shopId ? await one(`select id, name from shops where id = $1 and status = 'approved' and deleted_at is null`, [d.shopId], db) : null;
    if (d.shopId && !shop) throw notFound('That shop');
    const part = d.productId ? await one('select p.id, p.name, p.part_no from products p where p.ref = $1 or p.id = (select product_id from shop_inventory where id::text = $1)', [d.productId], db) : null;
    if (d.productId && !part) throw notFound('That part');
    const e = (await one('insert into enquiries (ref, user_id, shop_id, product_id, kind, vehicle, phone, photos) values ($1, $2, $3, $4, $5, $6, $7, $8) returning id, ref', [newRef('EQ'), me.id, shop?.id ?? null, part?.id ?? null, d.kind, d.vehicle ? JSON.stringify(d.vehicle) : null, d.phone || me.phone, photos], db))!;
    await db.query('insert into enquiry_messages (enquiry_id, sender_id, from_shop, body) values ($1, $2, false, $3)', [e.id, me.id, d.text]);
    const title = part ? `${me.name} asks about ${part.name} ${part.part_no}` : `${me.name} has a question`, link = shop ? '/seller/enquiries' : '/admin/enquiries';
    await notify(db, shop ? await shopPeople(db, shop.id, 'enquiries') : await admins(db, 'support'), 'enquiry', title, link, { template: 'reply', data: { title, text: d.text, link } });
    return e.id;
  });
  return asked((await one(ASKED + ' where e.id = $1', [id]))!);
}
export async function answer(me: Me, id: string, d: { text: string; price?: number | null; close?: boolean }) {
  const e = await one(ASKED + ' where e.id::text = $1', [id]);
  const staff = !!e && (e.shopId ? (await shopsOf(me)).some((s) => s.id === e.shopId && s.permissions.includes('enquiries')) : false) || mayAdmin(me, 'support');
  if (!e || (e.user_id !== me.id && !staff)) throw notFound('That question');
  const fromShop = e.user_id !== me.id;
  if (d.price && !fromShop) throw new Problem('Only the shop can give a price');
  await tx(async (db) => {
    await db.query('insert into enquiry_messages (enquiry_id, sender_id, from_shop, body, quoted_paise) values ($1, $2, $3, $4, $5)', [e.id, me.id, fromShop, d.text, d.price ? paise(d.price) : null]);
    await db.query('update enquiries set status = $2 where id = $1', [e.id, d.close ? 'closed' : fromShop ? 'answered' : 'open']);
    if (fromShop) { const title = `${e.shop || 'Sparefixer'} answered${e.part ? ` about ${e.part}` : ''}`; await notify(db, [e.user_id], 'enquiry', d.price ? `${title}: ${inr(paise(d.price))}` : title, '/account/enquiries', { template: 'reply', data: { title, text: d.price ? `${d.text} Price: ${inr(paise(d.price))}.` : d.text, link: '/account/enquiries' } }); }
    else await notify(db, e.shopId ? await shopPeople(db, e.shopId, 'enquiries') : await admins(db, 'support'), 'enquiry', `${e.customer} wrote again about ${e.part || e.ref}`, e.shopId ? '/seller/enquiries' : '/admin/enquiries');
  });
  return asked((await one(ASKED + ' where e.id = $1', [e.id]))!);
}

// ---- Support ----
const TICKET = `select t.id, t.ref, t.kind, t.subject, t.status, t.created_at as at, t.updated_at as "updatedAt", t.user_id, o.ref as "orderRef", p.name as customer, p.email, p.phone, a.name as "assignedTo",
  (select json_agg(json_build_object('id', m.id, 'text', m.body, 'fromTeam', m.from_team, 'at', m.created_at) order by m.created_at) from ticket_messages m where m.ticket_id = t.id) as messages from support_tickets t join profiles p on p.id = t.user_id left join profiles a on a.id = t.assigned_to left join orders o on o.id = t.order_id`;
const ticketJson = ({ user_id, ...t }: Row) => t;
export const myTickets = async (me: Me) => (await all(TICKET + ' where t.user_id = $1 order by t.updated_at desc', [me.id])).map(ticketJson);
export const allTickets = async (status?: string) => (await all(TICKET + ` where ($1::text is null or t.status = $1) order by (t.status = 'open') desc, t.updated_at desc limit 500`, [status || null])).map(ticketJson);
export async function openTicket(me: Me, d: { kind: 'support' | 'complaint'; subject: string; text: string; orderRef?: string }) {
  const id = await tx(async (db) => {
    const o = d.orderRef ? await one('select id from orders where ref = $1 and user_id = $2', [d.orderRef, me.id], db) : null;
    if (d.orderRef && !o) throw notFound('That order');
    const t = (await one('insert into support_tickets (ref, user_id, order_id, kind, subject) values ($1, $2, $3, $4, $5) returning id', [newRef('TK'), me.id, o?.id ?? null, d.kind, d.subject], db))!;
    await db.query('insert into ticket_messages (ticket_id, sender_id, from_team, body) values ($1, $2, false, $3)', [t.id, me.id, d.text]);
    await notify(db, await admins(db, 'support'), 'ticket', `${me.name}: ${d.subject}`, '/admin/tickets', { template: 'reply', data: { title: d.subject, text: d.text, link: '/admin/tickets' } });
    return t.id;
  });
  return ticketJson((await one(TICKET + ' where t.id = $1', [id]))!);
}
export async function writeTicket(me: Me, id: string, d: { text: string; close?: boolean }) {
  const t = await one(TICKET + ' where t.id::text = $1', [id]), team = mayAdmin(me, 'support');
  if (!t || (t.user_id !== me.id && !team)) throw notFound('That ticket');
  const fromTeam = t.user_id !== me.id;
  await tx(async (db) => {
    await db.query('insert into ticket_messages (ticket_id, sender_id, from_team, body) values ($1, $2, $3, $4)', [t.id, me.id, fromTeam, d.text]);
    await db.query(`update support_tickets set status = $2, assigned_to = case when $3 then $4 else assigned_to end where id = $1`, [t.id, d.close ? 'closed' : fromTeam ? 'waiting' : 'open', fromTeam, me.id]);
    if (fromTeam) await notify(db, [t.user_id], 'ticket', `Sparefixer answered: ${t.subject}`, '/account/support', { template: 'reply', data: { title: `Re: ${t.subject}`, text: d.text, link: '/account/support' } });
    else await notify(db, await admins(db, 'support'), 'ticket', `${t.customer} wrote again: ${t.subject}`, '/admin/tickets');
  });
  return ticketJson((await one(TICKET + ' where t.id = $1', [t.id]))!);
}

// ---- Reports about a wrong part or shop. Anyone may send one. ----
export async function report(me: Me | null, d: { kind: 'product' | 'shop'; ref: string; label: string; reason: string; text: string }) {
  await tx(async (db) => { await db.query('insert into reports (kind, ref, label, reason, body, by_name, user_id) values ($1, $2, $3, $4, $5, $6, $7)', [d.kind, d.ref, d.label, d.reason, d.text, me?.name || 'Guest', me?.id ?? null]); await notify(db, await admins(db, 'support'), 'report', `Report: ${d.reason}, ${d.label}`, '/admin/reports'); });
}
export const reports = () => all('select id, kind, ref, label, reason, body as text, by_name as by, created_at as at from reports where closed_at is null order by created_at desc');
export const closeReport = (id: string) => pool.query('update reports set closed_at = now() where id::text = $1', [id]);
