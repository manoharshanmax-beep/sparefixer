// What administrators see and change. Every change is written to the audit log by route().
import { all, one, pool, tx, type Row } from '../db.ts';
import type { Me } from '../middleware/auth.ts';
import { forbidden, notFound, Problem } from '../utils/errors.ts';
import { paise, rupees } from '../utils/values.ts';
import { catalogueChanged } from './catalogue.ts';
import { authAdmin, REVIEW, signOutEverywhere } from './customer.ts';
import { photoUrl, takePhoto } from './files.ts';
import { settings } from './settings.ts';

// Counted from the database at this moment. Before the shop opens these are test orders, afterwards only real ones.
export async function overview() {
  const test = !(await settings()).orders_open, day = `date_trunc('day', now() at time zone 'Asia/Kolkata') at time zone 'Asia/Kolkata'`, month = `date_trunc('month', now() at time zone 'Asia/Kolkata') at time zone 'Asia/Kolkata'`, SOLD = `status not in ('payment_pending', 'cancelled')`;
  const [n, o, best, searched, low, daily, waiting] = await Promise.all([
    one(`select (select count(*)::int from profiles where status <> 'deleted') as users, (select count(*)::int from profiles where last_seen_at > now() - interval '30 days') as "activeUsers", (select count(*)::int from sellers where status = 'approved') as sellers, (select count(*)::int from shops where status = 'approved' and deleted_at is null) as shops, (select count(*)::int from products where deleted_at is null and not hidden) as products, (select count(*)::int from shop_inventory where deleted_at is null) as offers`),
    one(`select count(*) filter (where status <> 'payment_pending')::int as orders, count(*) filter (where status = 'cancelled')::int as cancelled, coalesce(sum(total_paise) filter (where ${SOLD} and created_at >= ${day}), 0) as today, coalesce(sum(total_paise) filter (where ${SOLD} and created_at >= ${month}), 0) as month from orders where is_test = $1`, [test]),
    all(`select oi.name, oi.maker as brand, oi.part_no as "partNo", sum(oi.qty)::int as sold from order_items oi join seller_orders so on so.id = oi.seller_order_id join orders o on o.id = so.order_id where so.${SOLD} and o.is_test = $1 group by 1, 2, 3 order by 4 desc limit 8`, [test]),
    all(`select min(query) as query, count(*)::int as times, bool_or(results > 0) as found from search_history where created_at > now() - interval '30 days' group by lower(query) order by 2 desc limit 8`),
    all(`select p.name, p.part_no as "partNo", s.name as shop, i.stock - i.reserved as left from shop_inventory i join products p on p.id = i.product_id join shops s on s.id = i.shop_id where i.deleted_at is null and s.deleted_at is null and i.stock - i.reserved <= i.low_stock_at order by 4 limit 10`),
    all(`select to_char(d, 'YYYY-MM-DD') as day, count(o.id)::int as orders, coalesce(sum(o.total_paise), 0) / 100.0 as sales from generate_series((now() at time zone 'Asia/Kolkata')::date - 29, (now() at time zone 'Asia/Kolkata')::date, '1 day') d left join orders o on (o.created_at at time zone 'Asia/Kolkata')::date = d and o.${SOLD} and o.is_test = $1 group by d order by d`, [test]),
    one(`select (select count(*)::int from shops where status = 'pending' and deleted_at is null) as shops, (select count(*)::int from delivery_partners where status = 'pending') as delivery, (select count(*)::int from products where verification = 'pending' and deleted_at is null) as parts, (select count(*)::int from refunds r join payments p on p.id = r.payment_id where r.status = 'failed' or (r.status = 'pending' and p.provider = 'cod')) as refunds, (select count(*)::int from returns where status = 'requested') as returns, (select count(*)::int from support_tickets where status = 'open') as tickets, (select count(*)::int from enquiries where shop_id is null and status = 'open') as enquiries, (select count(*)::int from reports where closed_at is null) as reports, (select count(*)::int from email_outbox where status = 'failed') as emails, (select count(*)::int from payment_events where handled_at is null and created_at < now() - interval '10 minutes') as payments`),
  ]);
  return { test, ...n, orders: o!.orders, cancelled: o!.cancelled, cancelRate: o!.orders ? Math.round((o!.cancelled / o!.orders) * 1000) / 10 : 0, today: rupees(o!.today), month: rupees(o!.month), best, searched, low, daily, waiting };
}

// ---- People ----
export async function people(f: { q?: string; role?: string; page: number; size: number }) {
  const rows = await all(`select p.id, p.name, p.email, p.phone, p.status, p.created_at as at, p.last_seen_at as "lastSeen", array(select role from user_roles where user_id = p.id) as roles, coalesce((select permissions from user_roles where user_id = p.id and role = 'admin'), '{}') as permissions, (select count(*)::int from orders where user_id = p.id and status <> 'payment_pending') as orders, (select count(*)::int from shops s join sellers x on x.id = s.seller_id where x.user_id = p.id and s.deleted_at is null) as shops, count(*) over ()::int as total
    from profiles p where p.status <> 'deleted' and ($1 = '' or p.name ilike '%' || $1 || '%' or p.email ilike '%' || $1 || '%' or p.phone like $1 || '%') and ($2::text is null or exists (select 1 from user_roles where user_id = p.id and role = $2)) order by p.created_at desc limit $3 offset $4`, [(f.q || '').trim(), f.role || null, f.size, (f.page - 1) * f.size]);
  return { total: rows[0]?.total || 0, items: rows.map(({ total, ...r }) => r) };
}
const rolesOf = async (id: string) => (await all('select role from user_roles where user_id = $1', [id])).map((r) => r.role);
export async function setBlocked(me: Me, id: string, blocked: boolean) {
  const roles = await rolesOf(id);
  if (id === me.id) throw forbidden('You cannot block yourself');
  if ((roles.includes('admin') || roles.includes('super_admin')) && !me.roles.includes('super_admin')) throw forbidden('Only the super administrator can block an administrator');
  await tx(async (db) => {
    if (!(await one(`update profiles set status = $2 where id = $1 and status <> 'deleted' returning id`, [id, blocked ? 'blocked' : 'active'], db))) throw notFound('That account');
    if (blocked) await signOutEverywhere(id, db);
  });
}
// Only the super administrator reaches this. Nobody can give themselves more than they have.
export async function setAdmin(me: Me, id: string, permissions: string[] | null) {
  if (id === me.id) throw forbidden('You cannot change your own administrator rights');
  if (!(await one(`select 1 from profiles where id = $1 and status = 'active'`, [id]))) throw notFound('That account');
  if (permissions) await pool.query(`insert into user_roles (user_id, role, permissions, granted_by) values ($1, 'admin', $2, $3) on conflict (user_id, role) do update set permissions = excluded.permissions, granted_by = excluded.granted_by`, [id, permissions, me.id]);
  else await pool.query(`delete from user_roles where user_id = $1 and role = 'admin'`, [id]);
  await signOutEverywhere(id);
}
// An account for a shop owner. Supabase emails them a link to choose their own password, so nobody else ever knows it.
export async function invite(d: { name: string; email: string }) {
  const u = await authAdmin('POST', 'invite', { email: d.email, data: { name: d.name } });
  await tx(async (db) => { await db.query(`insert into profiles (id, name, email) values ($1, $2, $3) on conflict (id) do nothing`, [u.id, d.name, d.email]); await db.query(`insert into user_roles (user_id, role) values ($1, 'customer') on conflict do nothing`, [u.id]); });
  return { id: u.id as string };
}
export const auditLog = (f: { page: number; size: number }) => all('select a.id, a.action, a.target, a.details, a.created_at as at, p.name as by from audit_logs a left join profiles p on p.id = a.actor_id order by a.id desc limit $1 offset $2', [f.size, (f.page - 1) * f.size]);

// ---- Catalogue ----
export async function setPart(ref: string, d: { hidden?: boolean; verification?: 'verified' | 'rejected'; name?: string; about?: string; cat?: string; mrp?: number | null; photos?: string[] }, me: Me) {
  const p = await one('select id, name, about, category_id, mrp_paise, subcategory_id from products where ref = $1 and deleted_at is null', [ref]);
  if (!p) throw notFound('That part');
  const cat = d.cat ?? p.category_id;
  if (d.cat && !(await one('select 1 from categories where id = $1', [d.cat]))) throw new Problem('That is not a category');
  await pool.query('update products set hidden = coalesce($2, hidden), verification = coalesce($3, verification), name = $4, about = $5, category_id = $6, subcategory_id = case when $6 = category_id then subcategory_id end, mrp_paise = $7 where id = $1', [p.id, d.hidden ?? null, d.verification ?? null, d.name ?? p.name, d.about ?? p.about, cat, d.mrp === undefined ? p.mrp_paise : d.mrp == null ? null : paise(d.mrp)]);
  if (d.photos) {
    const old = (await all(`select path from product_images where product_id = $1 and kind = 'photo'`, [p.id])).map((x) => x.path), paths: string[] = [];
    for (const url of d.photos) paths.push(await takePhoto(me, url, old.find((x) => photoUrl(x) === url)));
    await tx(async (db) => { await db.query(`delete from product_images where product_id = $1 and kind = 'photo'`, [p.id]); for (const [i, path] of paths.entries()) await db.query(`insert into product_images (product_id, path, kind, position) values ($1, $2, 'photo', $3)`, [p.id, path, i - 100]); });
  }
  await catalogueChanged();
}
export const categories = () => all(`select c.id, c.name, c.pic, c.hidden, coalesce((select json_agg(s.name order by s.position) from subcategories s where s.category_id = c.id), '[]') as subs, (select count(*)::int from products p where p.category_id = c.id and p.deleted_at is null and not p.hidden) as parts from categories c order by c.position`);
export async function setCategory(id: string, d: { name?: string; hidden?: boolean }) { if (!(await one('update categories set name = coalesce($2, name), hidden = coalesce($3, hidden) where id = $1 returning id', [id, d.name ?? null, d.hidden ?? null]))) throw notFound('That category'); await catalogueChanged(); }
export const makers = () => all(`select m.id, m.name, m.logo, m.verified, (select count(*)::int from products p where p.manufacturer_id = m.id and p.deleted_at is null) as parts from manufacturers m order by m.name`);
export async function setMaker(id: string, d: { name?: string; verified?: boolean; logo?: string }, me: Me) { if (!(await one('update manufacturers set name = coalesce($2, name), verified = coalesce($3, verified), logo = coalesce($4, logo) where id::text = $1 returning id', [id, d.name ?? null, d.verified ?? null, d.logo === undefined ? null : await takePhoto(me, d.logo)]))) throw notFound('That maker'); await pool.query('update products set updated_at = now() where manufacturer_id::text = $1', [id]); await catalogueChanged(); }

// ---- Coupons and banners ----
export const coupons = async () => (await all(`select c.*, s.name as shop, (select count(*)::int from coupon_uses u join orders o on o.id = u.order_id where u.coupon_id = c.id and o.status <> 'cancelled') as used from coupons c left join shops s on s.id = c.shop_id order by c.created_at desc`)).map((c) => ({ id: c.id, code: c.code, about: c.about, kind: c.kind, value: c.value / 100, maxDiscount: rupees(c.max_discount_paise), minOrder: rupees(c.min_order_paise), shop: c.shop, shopId: c.shop_id, startsAt: c.starts_at, endsAt: c.ends_at, usageLimit: c.usage_limit, perUser: c.per_user_limit, active: c.active, used: c.used }));
export async function saveCoupon(id: string | null, d: { code: string; about: string; kind: 'percent' | 'flat'; value: number; maxDiscount?: number | null; minOrder: number; shopId?: string | null; endsAt?: string | null; usageLimit?: number | null; perUser: number; active: boolean }) {
  const v = [d.code.toUpperCase(), d.about, d.kind, Math.round(d.value * 100), d.maxDiscount ? paise(d.maxDiscount) : null, paise(d.minOrder), d.shopId || null, d.endsAt || null, d.usageLimit || null, d.perUser, d.active];
  if (d.kind === 'percent' && d.value > 100) throw new Problem('A discount cannot be more than 100%');
  try { if (id) { if (!(await one('update coupons set code = $1, about = $2, kind = $3, value = $4, max_discount_paise = $5, min_order_paise = $6, shop_id = $7, ends_at = $8, usage_limit = $9, per_user_limit = $10, active = $11 where id::text = $12 returning id', [...v, id]))) throw notFound('That coupon'); } else await pool.query('insert into coupons (code, about, kind, value, max_discount_paise, min_order_paise, shop_id, ends_at, usage_limit, per_user_limit, active) values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)', v); }
  catch (e: any) { if (e.code === '23505') throw new Problem('That code already exists', 409); throw e; }
  return coupons();
}
const BANNER = 'select id, title, body as text, link, image, position, active, starts_at as "startsAt", ends_at as "endsAt" from banners';
const banner = (b: Row) => ({ ...b, image: photoUrl(b.image) });
export const banners = async (everyone: boolean) => (await all(BANNER + (everyone ? '' : ' where active and starts_at <= now() and (ends_at is null or ends_at > now())') + ' order by position, created_at desc')).map(banner);
export async function saveBanner(me: Me, id: string | null, d: { title: string; text: string; link: string; image: string; active: boolean; endsAt?: string | null; position: number }) {
  const old = id ? await one('select image from banners where id::text = $1', [id]) : null;
  if (id && !old) throw notFound('That banner');
  const v = [d.title, d.text, d.link, d.image ? await takePhoto(me, d.image, old?.image) : '', d.active, d.endsAt || null, d.position];
  if (id) await pool.query('update banners set title = $1, body = $2, link = $3, image = $4, active = $5, ends_at = $6, position = $7 where id::text = $8', [...v, id]); else await pool.query('insert into banners (title, body, link, image, active, ends_at, position) values ($1, $2, $3, $4, $5, $6, $7)', v);
  return banners(true);
}
export async function dropBanner(id: string) { await pool.query('delete from banners where id::text = $1', [id]); return banners(true); }

// ---- Reviews and removed map listings ----
export const allReviews = () => all(REVIEW + ' order by r.created_at desc limit 500');
export async function hideReview(id: string, hidden: boolean) { if (!(await one('update reviews set hidden = $2 where id::text = $1 returning id', [id, hidden]))) throw notFound('That review'); }
export const removedPlaces = () => all('select place_id as id, name, address, created_at as at from removed_places order by created_at desc');
export const removePlace = (me: Me, d: { id: string; name: string; address: string }) => pool.query('insert into removed_places (place_id, name, address, removed_by) values ($1, $2, $3, $4) on conflict do nothing', [d.id, d.name, d.address, me.id]);
export const putBackPlace = (id: string) => pool.query('delete from removed_places where place_id = $1', [id]);

// ---- Notices to people ----
export async function tellPeople(d: { to: 'everyone' | 'customers' | 'sellers' | 'partners'; text: string; link: string }) {
  const who = { everyone: 'true', customers: `not exists (select 1 from user_roles r where r.user_id = p.id and r.role in ('seller', 'mechanic', 'service_centre', 'delivery_partner'))`, sellers: `exists (select 1 from user_roles r where r.user_id = p.id and r.role in ('seller', 'mechanic', 'service_centre'))`, partners: `exists (select 1 from user_roles r where r.user_id = p.id and r.role = 'delivery_partner')` }[d.to];
  return { sent: (await pool.query(`insert into notifications (user_id, kind, title, link) select p.id, 'news', $1, $2 from profiles p where p.status = 'active' and ${who}`, [d.text, d.link])).rowCount };
}
export const eventsNotHandled = () => all(`select id, event_id as "eventId", type, error, created_at as at from payment_events where handled_at is null order by id desc limit 100`);
export const allPayments = (f: { page: number; size: number }) => all(`select p.id, o.ref as "orderRef", c.name as customer, p.provider, p.status, p.method, p.amount_paise / 100.0 as amount, p.refunded_paise / 100.0 as refunded, p.provider_payment_id as "paymentId", p.error, p.test_mode as test, p.collected_by as "collectedBy", p.created_at as at from payments p join orders o on o.id = p.order_id join profiles c on c.id = o.user_id order by p.created_at desc limit $1 offset $2`, [f.size, (f.page - 1) * f.size]);

// ---- Everything in one file ----
const TABLES = ['categories', 'subcategories', 'manufacturers', 'products', 'product_specifications', 'product_compatibility', 'product_images', 'vehicle_brands', 'vehicle_models', 'vehicle_generations', 'vehicle_variants', 'sellers', 'shops', 'shop_locations', 'shop_images', 'shop_services', 'shop_inventory', 'coupons', 'banners', 'removed_places', 'orders', 'seller_orders', 'order_items', 'payments', 'refunds', 'returns', 'commissions', 'settlements', 'reviews', 'system_settings'];
export async function exportAll() {
  const out: Row = { app: 'sparefixer-database', at: new Date().toISOString() };
  for (const t of TABLES) out[t] = (await all(`select to_jsonb(t) - 'search' - 'search_text' as row from ${t} t`)).map((r) => r.row);
  return out;
}
