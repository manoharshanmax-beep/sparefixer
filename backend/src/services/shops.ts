// Shops: finding them by distance, their public page, and what their owners manage.
import { SHOP_KINDS } from '../../../src/data/categories.js';
import { all, one, pool, tx, type Db, type Row } from '../db.ts';
import { mayAdmin, needShop, shopsOf, type Me } from '../middleware/auth.ts';
import { forbidden, notFound, Problem } from '../utils/errors.ts';
import { inr, kebab, newRef, paise, rupees } from '../utils/values.ts';
import { OPEN_SHOP } from './catalogue.ts';
import { photoUrl, takePhoto, takePhotos } from './files.ts';
import { admins, notify } from './messages.ts';

const SHOP = `select s.*, l.address, l.landmark, l.city, l.district, l.state, l.pin, st_y(l.location::geometry) as lat, st_x(l.location::geometry) as lng, sel.user_id as owner_id,
  coalesce((select json_agg(x.path order by x.position) from shop_images x where x.shop_id = s.id), '[]') as photos,
  coalesce((select json_agg(json_build_object('id', x.id, 'name', x.name, 'price', x.price_paise / 100.0, 'minutes', x.minutes) order by x.created_at) from shop_services x where x.shop_id = s.id and x.active), '[]') as service_list,
  (select json_build_object('open', m.takes_bookings, 'bays', m.bays, 'slot', m.slot_minutes, 'expertise', m.expertise) from mechanics m where m.shop_id = s.id) as bookings,
  (select round(avg(r.stars), 1) from reviews r where r.shop_id = s.id and not r.hidden) as rating, (select count(*)::int from reviews r where r.shop_id = s.id and not r.hidden) as ratings`;
const FROM = 'from shops s join shop_locations l on l.shop_id = s.id join sellers sel on sel.id = s.seller_id';

// `full` adds what only the owner and administrators may see.
function shopJson(r: Row, full = false): Row {
  const out: Row = {
    id: r.id, sellerId: r.owner_id, slug: r.slug, name: r.name, kinds: r.kinds, groups: r.groups, about: r.about, phone: r.phone, email: r.email, logo: photoUrl(r.logo), cover: photoUrl(r.cover), photos: r.photos.map(photoUrl),
    opens: r.opens, closes: r.closes, days: r.days, types: r.vehicle_types, brands: r.brands, parts: r.parts, services: r.service_list.map((x: Row) => x.name), serviceList: r.service_list, bookings: r.bookings,
    address: r.address, landmark: r.landmark, city: r.city, district: r.district, state: r.state, pin: r.pin, point: { lat: r.lat, lng: r.lng }, delivers: r.delivers, pickup: r.pickup, deliveryDays: r.delivery_days, emergency: r.emergency,
    closed: r.closed, verified: r.verified, rating: r.rating, ratings: r.ratings, at: +r.created_at, hidden: r.status !== 'approved', ...(r.metres != null && { metres: Math.round(r.metres) }),
  };
  return full ? { ...out, owner: r.owner_name, gst: r.gstin, status: r.status, reviewNote: r.review_note, commission: r.commission_bps == null ? null : r.commission_bps / 100 } : out;
}

// Registered shops inside the circle and nothing outside it. PostGIS measures on the curved earth.
export async function shopsNear(f: { lat: number; lng: number; km: number; groups?: string[]; q?: string; limit: number }) {
  const rows = await all(`${SHOP}, st_distance(l.location, st_makepoint($2, $1)::geography) as metres ${FROM} where s.status = 'approved' and s.deleted_at is null and st_dwithin(l.location, st_makepoint($2, $1)::geography, $3)
    and ($4::text[] is null or s.groups && $4) and ($5 = '' or lower(s.name || ' ' || l.city) like '%' || $5 || '%' or $5 operator(extensions.<%) lower(s.name)) order by metres limit $6`, [f.lat, f.lng, f.km * 1000, f.groups?.length ? f.groups : null, (f.q || '').toLowerCase().trim(), f.limit]);
  return rows.map((r) => shopJson(r));
}
// shortcut: every public shop in one answer, fine to a few thousand shops. After that the site must ask by distance only.
export const publicShops = async () => (await all(`${SHOP} ${FROM} where s.status = 'approved' and s.deleted_at is null order by s.created_at desc limit 5000`)).map((r) => shopJson(r));
export async function shopPage(slugOrId: string, me: Me | null) {
  const r = await one(`${SHOP} ${FROM} where s.deleted_at is null and (s.slug = $1 or s.id::text = $1)`, [slugOrId]);
  const own = !!me && !!r && (r.owner_id === me.id || mayAdmin(me, 'shops') || !!(await one('select 1 from shop_employees where shop_id = $1 and user_id = $2', [r.id, me.id])));
  if (!r || (r.status !== 'approved' && !own)) throw notFound('That shop');
  return shopJson(r, own);
}
// With what this person may do in each one, so the website asks only for what it will get.
export const myShops = async (me: Me) => { const may = new Map((await shopsOf(me)).map((s) => [s.id, s.permissions])); return (await all(`${SHOP} ${FROM} where s.deleted_at is null and (sel.user_id = $1 or exists (select 1 from shop_employees e where e.shop_id = s.id and e.user_id = $1)) order by s.created_at`, [me.id])).map((r): Row => ({ ...shopJson(r, true), may: may.get(r.id) || [] })); };
export const allShops = async (status?: string) => (await all(`${SHOP} ${FROM} where s.deleted_at is null and ($1::text is null or s.status = $1) order by (s.status = 'pending') desc, s.created_at desc limit 5000`, [status || null])).map((r) => shopJson(r, true));

export interface ShopInput { name: string; owner: string; kinds: string[]; about: string; phone: string; email: string; gst: string; logo: string; photos: string[]; cover: string; opens: string; closes: string; days: string[]; services: string[]; types: string[]; brands: string; parts: string; address: string; landmark: string; city: string; district: string; state: string; pin: string; point: { lat: number; lng: number }; delivers: boolean; pickup: boolean; deliveryDays: number | null; emergency: boolean; closed: boolean; ownerId?: string }
const GROUP = new Map(SHOP_KINDS.map((k: any) => [k.id, k.group]));
const roleFor = (kinds: string[]) => (kinds.includes('authorised') ? 'service_centre' : kinds.some((k) => GROUP.get(k) === 'mechanic' || GROUP.get(k) === 'service') && !kinds.some((k) => GROUP.get(k) === 'parts') ? 'mechanic' : 'seller');

// One seller record for each person, made with their first shop. It gives them the seller, mechanic or service centre role.
async function sellerFor(db: Db, userId: string, d: ShopInput, approved: boolean) {
  const role = roleFor(d.kinds);
  await db.query('insert into user_roles (user_id, role) values ($1, $2) on conflict do nothing', [userId, role]);
  return (await one(`insert into sellers (user_id, owner_name, business_name, kind, gstin, status) values ($1, $2, $3, $4, $5, $6) on conflict (user_id) do update set updated_at = now() returning id, status`, [userId, d.owner || d.name, d.name, role, d.gst, approved ? 'approved' : 'pending'], db))!;
}
export async function saveShop(me: Me, id: string | null, d: ShopInput) {
  const boss = mayAdmin(me, 'shops'), kinds = d.kinds.filter((k) => GROUP.has(k)), groups = [...new Set(kinds.map((k) => GROUP.get(k)!))];
  if (!kinds.length) throw new Problem('Choose at least one shop category');
  if (id) await needShop(me, id, 'owner');
  const old = id ? await one(`${SHOP} ${FROM} where s.id = $1`, [id]) : null;
  const logo = await takePhoto(me, d.logo, old?.logo), photos = await takePhotos(me, d.photos, old?.photos), cover = d.cover ? await takePhoto(me, d.cover, old?.cover || old?.photos?.[0]).catch(() => photos[0] || '') : photos[0] || '';
  const shopId = await tx(async (db) => {
    const fields = [d.name, d.owner, kinds, groups, d.about, d.phone, d.email, d.gst, logo, cover, d.opens, d.closes, d.days, d.types, d.brands, d.parts, d.delivers, d.pickup, d.emergency || groups.includes('emergency'), d.closed, d.deliveryDays];
    const cols = 'name, owner_name, kinds, groups, about, phone, email, gstin, logo, cover, opens, closes, days, vehicle_types, brands, parts, delivers, pickup, emergency, closed, delivery_days';
    let sid = id;
    if (id) await db.query(`update shops set (${cols}) = (${fields.map((_, i) => '$' + (i + 1)).join(', ')}) where id = $${fields.length + 1}`, [...fields, id]);
    else {
      const owner = boss && d.ownerId ? d.ownerId : me.id, seller = await sellerFor(db, owner, d, boss);
      if (seller.status === 'suspended') throw forbidden('This seller account is suspended. Contact Sparefixer.');
      if ((await one('select count(*)::int as n from shops where seller_id = $1 and deleted_at is null', [seller.id], db))!.n >= 30) throw new Problem('One account can have 30 shops');
      // The page address never changes afterwards, also when the shop is renamed.
      const row = await one(`insert into shops (seller_id, slug, status, approved_at, ${cols}) values ($1, $2, $3, $4, ${fields.map((_, i) => '$' + (i + 5)).join(', ')}) returning id`, [seller.id, `${kebab(d.name) || 'shop'}-${newRef('', 6).toLowerCase()}`, boss ? 'approved' : 'pending', boss ? new Date() : null, ...fields], db);
      sid = row!.id;
      await db.query('insert into mechanics (shop_id, takes_bookings) values ($1, false)', [sid]);
      if (!boss) await notify(db, await admins(db, 'shops'), 'shop', `${d.name} in ${d.city} is waiting for approval`, '/admin/shops');
    }
    await db.query(`insert into shop_locations (shop_id, address, landmark, city, district, state, pin, location) values ($1, $2, $3, $4, $5, $6, $7, st_makepoint($9, $8)::geography)
      on conflict (shop_id) do update set address = excluded.address, landmark = excluded.landmark, city = excluded.city, district = excluded.district, state = excluded.state, pin = excluded.pin,
      confirmed_at = case when st_dwithin(shop_locations.location, excluded.location, 1) then shop_locations.confirmed_at else now() end, location = excluded.location`, [sid, d.address, d.landmark, d.city, d.district, d.state, d.pin, d.point.lat, d.point.lng]);
    const moved = old && (await one('select st_distance(st_makepoint($1, $2)::geography, st_makepoint($3, $4)::geography) as m', [old.lng, old.lat, d.point.lng, d.point.lat], db))!.m;
    if (moved > 500 && !boss) await notify(db, await admins(db, 'shops'), 'shop', `${d.name} moved its map pin by ${(moved / 1000).toFixed(1)} km`, '/admin/shops');
    await db.query('delete from shop_images where shop_id = $1', [sid]);
    if (photos.length) await db.query('insert into shop_images (shop_id, path, position) select $1, x, n from unnest($2::text[]) with ordinality as t(x, n)', [sid, photos]);
    // A service that is no longer ticked is switched off, so old bookings keep their link and its price returns when it is ticked again.
    await db.query('update shop_services set active = name = any($2) where shop_id = $1', [sid, d.services]);
    await db.query('insert into shop_services (shop_id, name) select $1, x from unnest($2::text[]) x on conflict (shop_id, name) do nothing', [sid, d.services]);
    return sid!;
  });
  return shopPage(shopId, me);
}
export async function closeShop(me: Me, id: string, closed: boolean) { await needShop(me, id, 'owner'); await pool.query('update shops set closed = $2 where id = $1', [id, closed]); return shopPage(id, me); }
export async function removeShop(me: Me, id: string) {
  await needShop(me, id, 'owner');
  await tx(async (db) => {
    const open = await one(`select count(*)::int as n from seller_orders where shop_id = $1 and status not in ('delivered', 'cancelled', 'returned', 'refunded')`, [id], db);
    if (open!.n) throw new Problem(`This shop still has ${open!.n} open ${open!.n > 1 ? 'orders' : 'order'}. Finish or cancel ${open!.n > 1 ? 'them' : 'it'} first.`, 409);
    await db.query('update shops set deleted_at = now() where id = $1', [id]);
    await db.query('update shop_inventory set deleted_at = now() where shop_id = $1 and deleted_at is null', [id]);
    await db.query(`update service_bookings set status = 'cancelled', note = 'The shop left Sparefixer' where shop_id = $1 and status in ('requested', 'confirmed')`, [id]);
  });
}

// ---- Approval, by an administrator ----
export async function reviewShop(me: Me, id: string, d: { status: 'approved' | 'rejected' | 'suspended'; note: string; verified?: boolean; commission?: number | null }) {
  await tx(async (db) => {
    const s = await one(`update shops set status = $2, review_note = $3, verified = coalesce($4, verified) and $2 = 'approved', commission_bps = case when $5 then $6 else commission_bps end, approved_at = case when $2 = 'approved' then coalesce(approved_at, now()) else approved_at end where id = $1 and deleted_at is null returning name, seller_id, slug`,
      [id, d.status, d.note, d.verified ?? null, d.commission !== undefined, d.commission == null ? null : Math.round(d.commission * 100)], db);
    if (!s) throw notFound('That shop');
    const seller = await one(`update sellers set status = case when $2 = 'approved' then 'approved' else status end, reviewed_by = $3, reviewed_at = now() where id = $1 returning user_id`, [s.seller_id, d.status, me.id], db);
    const title = { approved: `${s.name} is live on Sparefixer`, rejected: `${s.name} was not approved`, suspended: `${s.name} was taken off the site` }[d.status];
    await notify(db, [seller!.user_id], 'shop', title, '/seller/shops', { template: 'shop_review', data: { title, text: d.note || (d.status === 'approved' ? 'Customers can find it on the Shops page and on the map. Next, add the parts you stock.' : 'Contact Sparefixer if you have a question about this.') } });
  });
  return shopPage(id, me);
}

// ---- Papers ----
export async function addPaper(me: Me, kind: string, fileId: string) {
  const s = await one('select id from sellers where user_id = $1', [me.id]);
  if (!s) throw new Problem('Add your shop first');
  if (!(await one(`select 1 from files where id = $1 and owner_id = $2 and bucket = 'private'`, [fileId, me.id]))) throw notFound('That file');
  await pool.query('insert into business_documents (seller_id, kind, file_id) values ($1, $2, $3)', [s.id, kind, fileId]);
}
export const papersOf = (where: { userId?: string; shopId?: string }) => all(`select d.id, d.kind, d.status, d.note, d.file_id as "fileId", d.created_at as at from business_documents d join sellers s on s.id = d.seller_id where ($1::uuid is null or s.user_id = $1) and ($2::uuid is null or s.id = (select seller_id from shops where id = $2)) order by d.created_at desc`, [where.userId || null, where.shopId || null]);

// ---- Staff ----
export const staff = async (me: Me, id: string) => { await needShop(me, id, 'owner'); return all('select p.id, p.name, p.email, p.phone, e.permissions from shop_employees e join profiles p on p.id = e.user_id where e.shop_id = $1 order by e.created_at', [id]); };
export async function saveStaff(me: Me, id: string, contact: string, permissions: string[]) {
  await needShop(me, id, 'owner');
  const p = await one(`select id from profiles where status = 'active' and (lower(email) = lower($1) or phone = right(regexp_replace($1, '\\D', '', 'g'), 10))`, [contact.trim()]);
  if (!p) throw new Problem('Nobody on Sparefixer uses that email or mobile. Ask them to sign in once first.', 404);
  if (p.id === me.id) throw new Problem('You own this shop already');
  await pool.query('insert into shop_employees (shop_id, user_id, permissions) values ($1, $2, $3) on conflict (shop_id, user_id) do update set permissions = excluded.permissions', [id, p.id, permissions]);
  return staff(me, id);
}
export async function dropStaff(me: Me, id: string, userId: string) { await needShop(me, id, 'owner'); await pool.query('delete from shop_employees where shop_id = $1 and user_id = $2', [id, userId]); return staff(me, id); }

// ---- Dashboard ----
export async function shopNumbers(me: Me, id: string, days: number) {
  await needShop(me, id);
  const n = await one(`select
      coalesce(sum(total_paise) filter (where created_at >= date_trunc('day', now() at time zone 'Asia/Kolkata') at time zone 'Asia/Kolkata' and status not in ('payment_pending', 'cancelled')), 0) as today,
      coalesce(sum(total_paise) filter (where status in ('delivered', 'return_requested')), 0) as revenue,
      count(*) filter (where status = 'placed')::int as new, count(*) filter (where status in ('placed', 'accepted', 'processing', 'packed', 'ready_for_pickup', 'shipped', 'out_for_delivery'))::int as pending,
      count(*) filter (where status in ('delivered', 'return_requested'))::int as completed, count(*) filter (where status = 'cancelled')::int as cancelled from seller_orders where shop_id = $1`, [id]);
  const [stock, returns, bookings, enquiries, daily, best] = await Promise.all([
    one(`select count(*)::int as products, count(*) filter (where stock - reserved <= low_stock_at)::int as low from shop_inventory where shop_id = $1 and deleted_at is null`, [id]),
    one(`select count(*)::int as n from returns r join seller_orders so on so.id = r.seller_order_id where so.shop_id = $1 and r.status in ('requested', 'approved', 'received')`, [id]),
    one(`select count(*)::int as n from service_bookings where shop_id = $1 and status = 'requested'`, [id]),
    one(`select count(*)::int as n from enquiries where shop_id = $1 and status = 'open'`, [id]),
    all(`select to_char(d, 'YYYY-MM-DD') as day, count(so.id)::int as orders, coalesce(sum(so.total_paise), 0) / 100.0 as sales from generate_series((now() at time zone 'Asia/Kolkata')::date - $2::int + 1, (now() at time zone 'Asia/Kolkata')::date, '1 day') d left join seller_orders so on so.shop_id = $1 and (so.created_at at time zone 'Asia/Kolkata')::date = d and so.status not in ('payment_pending', 'cancelled') group by d order by d`, [id, days]),
    all(`select oi.name, oi.maker, oi.part_no as "partNo", sum(oi.qty)::int as sold, sum(oi.total_paise) / 100.0 as sales from order_items oi join seller_orders so on so.id = oi.seller_order_id where so.shop_id = $1 and so.status in ('delivered', 'return_requested') group by 1, 2, 3 order by 4 desc limit 5`, [id]),
  ]);
  return { today: rupees(n!.today), revenue: rupees(n!.revenue), orders: { new: n!.new, pending: n!.pending, completed: n!.completed, cancelled: n!.cancelled }, products: stock!.products, lowStock: stock!.low, returns: returns!.n, bookings: bookings!.n, enquiries: enquiries!.n, daily, best };
}
export { OPEN_SHOP, inr, paise };
