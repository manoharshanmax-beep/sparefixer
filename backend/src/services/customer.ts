// Everything that belongs to one account: profile, garage, cart, saved things and history.
import { env } from '../config.ts';
import { all, one, pool, tx, type Db, type Row } from '../db.ts';
import type { Me } from '../middleware/auth.ts';
import { forbidden, notFound, Problem } from '../utils/errors.ts';
import { vehicleKeyOf, type Vehicle } from '../utils/values.ts';
import { photoUrl, takePhoto } from './files.ts';
import { checkVehicle, fitOf, garage, RULES, SUB } from './vehicles.ts';

export async function profile(me: Me) {
  const p = (await one(`select name, email, phone, photo, age, profiled_at is not null as profiled, wants_email as "wantsEmail", wants_push as "wantsPush", created_at as at, (select status from sellers where user_id = $1) as "sellerStatus", (select status from delivery_partners where user_id = $1) as "deliveryStatus", (select count(*)::int from notifications where user_id = $1 and read_at is null) as unread,
    exists (select 1 from shop_employees where user_id = $1) as "isStaff" from profiles where id = $1`, [me.id]))!;
  return { id: me.id, ...p, photo: photoUrl(p.photo), roles: me.roles, permissions: me.permissions };
}
export async function saveProfile(me: Me, d: { name?: string; phone?: string; photo?: string; age?: number | null; profiled?: boolean; wantsEmail?: boolean; wantsPush?: boolean }) {
  const old = (await one('select photo from profiles where id = $1', [me.id]))!, photo = d.photo === undefined ? old.photo : d.photo ? await takePhoto(me, d.photo, old.photo) : '';
  await pool.query('update profiles set name = coalesce($2, name), phone = coalesce($3, phone), photo = $4, wants_email = coalesce($5, wants_email), wants_push = coalesce($6, wants_push), age = case when $7::boolean then $8 else age end, profiled_at = case when $9::boolean then coalesce(profiled_at, now()) else profiled_at end where id = $1', [me.id, d.name ?? null, d.phone ?? null, photo, d.wantsEmail ?? null, d.wantsPush ?? null, d.age !== undefined, d.age ?? null, !!d.profiled]);
  return profile(me);
}
export async function signOutEverywhere(id: string, db: Db = pool) {
  await db.query('update profiles set signed_out_at = now() where id = $1', [id]);
  await db.query('delete from push_tokens where user_id = $1', [id]);
  await db.query(`select tell('signout', '', array[$1::uuid])`, [id]);
}
export async function authAdmin(method: string, path: string, body?: Row) {
  if (!env.SUPABASE_SECRET_KEY) throw new Problem('SUPABASE_SECRET_KEY is not set on the server', 503);
  const r = await fetch(`${env.SUPABASE_URL}/auth/v1/${path}`, { method, headers: { apikey: env.SUPABASE_SECRET_KEY, authorization: `Bearer ${env.SUPABASE_SECRET_KEY}`, 'content-type': 'application/json' }, body: body && JSON.stringify(body), signal: AbortSignal.timeout(15000) });
  const data = (await r.json().catch(() => ({}))) as Row;
  if (!r.ok && !(method === 'DELETE' && r.status === 404)) throw new Problem(data.msg || data.message || 'Supabase could not do that', r.status === 422 ? 422 : 502);
  return data;
}
// Personal details go, orders and invoices stay because tax law asks for them.
export async function deleteAccount(id: string) {
  const busy = await one(`select count(*)::int as n from orders where user_id = $1 and status not in ('delivered', 'cancelled', 'returned', 'refunded')`, [id]);
  if (busy!.n) throw new Problem('You still have an open order. Wait until it is delivered, or cancel it first.', 409);
  const shops = await one(`select count(*)::int as n from shops s join sellers x on x.id = s.seller_id where x.user_id = $1 and s.deleted_at is null`, [id]);
  if (shops!.n) throw new Problem('Delete your shops first, in My shops.', 409);
  if (await one(`select 1 from user_roles where user_id = $1 and role = 'super_admin' and (select count(*) from user_roles where role = 'super_admin') = 1`, [id])) throw forbidden('You are the only super administrator. Make someone else one first.');
  await authAdmin('DELETE', `admin/users/${id}`);
  await tx(async (db) => {
    for (const t of ['checkout_sessions', 'addresses', 'carts', 'wishlists', 'comparison_items', 'recently_viewed', 'favourite_shops', 'search_history', 'user_vehicles', 'user_roles', 'push_tokens', 'notifications', 'shop_employees']) await db.query(`delete from ${t} where user_id = $1`, [id]);
    await db.query(`update profiles set name = 'Deleted account', email = null, phone = null, photo = '', age = null, status = 'deleted', deleted_at = now() where id = $1`, [id]);
    await db.query(`select tell('signout', '', array[$1::uuid])`, [id]);
  });
}

// ---- Addresses ----
const ADDRESS = `select id, name, phone, alt_phone as "altPhone", line, house, street, area, landmark, city, district, state, country, pin, kind, instructions, details, one_time as once, is_default as "isDefault", case when location is not null then json_build_object('lat', st_y(location::geometry), 'lng', st_x(location::geometry)) end as point from addresses where user_id = $1 and deleted_at is null`;
export const addresses = (me: Me) => all(ADDRESS + ' order by is_default desc, updated_at desc', [me.id]);
export async function saveAddress(me: Me, id: string | null, d: { name: string; phone: string; altPhone: string; line: string; house: string; street: string; area: string; landmark: string; city: string; district: string; state: string; country: string; pin: string; kind: string; instructions: string; details: Row; once: boolean; point?: { lat: number; lng: number } | null; isDefault: boolean }) {
  return tx(async (db) => {
    // One that was used for a single order is not kept. The order has its own copy.
    if (d.once) await db.query(`update addresses set deleted_at = now() where user_id = $1 and one_time and deleted_at is null and updated_at < now() - interval '1 day'`, [me.id]);
    const n = (await one('select count(*)::int as n from addresses where user_id = $1 and deleted_at is null and not one_time', [me.id], db))!.n;
    if (!id && n >= 20) throw new Problem('You can save 20 addresses. Remove one first.');
    const main = !d.once && (d.isDefault || n === 0);
    if (main) await db.query('update addresses set is_default = false where user_id = $1 and is_default', [me.id]);
    const v = [me.id, d.name, d.phone, d.line, d.landmark, d.city, d.district, d.state, d.pin, d.point?.lng ?? null, d.point?.lat ?? null, main, d.altPhone, d.house, d.street, d.area, d.country, d.kind, d.instructions, JSON.stringify(d.details), d.once];
    const spot = 'case when $10::float8 is null then null else st_makepoint($10, $11)::geography end';
    const row = id ? await one(`update addresses set name = $2, phone = $3, line = $4, landmark = $5, city = $6, district = $7, state = $8, pin = $9, location = ${spot}, is_default = (is_default or $12) and not $21, alt_phone = $13, house = $14, street = $15, area = $16, country = $17, kind = $18, instructions = $19, details = $20, one_time = $21 where id = $22 and user_id = $1 and deleted_at is null returning id`, [...v, id], db)
      : await one(`insert into addresses (user_id, name, phone, line, landmark, city, district, state, pin, location, is_default, alt_phone, house, street, area, country, kind, instructions, details, one_time) values ($1, $2, $3, $4, $5, $6, $7, $8, $9, ${spot}, $12, $13, $14, $15, $16, $17, $18, $19, $20, $21) returning id`, v, db);
    if (!row) throw notFound('That address');
    return (await one(ADDRESS + ' and id = $2', [me.id, row.id], db))!;
  });
}
export async function dropAddress(me: Me, id: string) {
  await pool.query('update addresses set deleted_at = now(), is_default = false where id = $1 and user_id = $2', [id, me.id]);
  await pool.query('update addresses set is_default = true where id = (select id from addresses where user_id = $1 and deleted_at is null and not one_time order by updated_at desc limit 1) and not exists (select 1 from addresses where user_id = $1 and is_default and deleted_at is null)', [me.id]);
}

// ---- Cart ----
export interface CartLine { offerId: string; qty: number; vehicle: Vehicle | null; saved: boolean }
export const cart = (me: Me, db?: Db) => all('select id, inventory_id as "offerId", qty, vehicle, saved from cart_items where user_id = $1 order by created_at desc', [me.id], db);
// `set` puts exactly this many in the cart, `most` keeps the larger of the two and is used when a guest signs in.
export async function putInCart(me: Me, lines: CartLine[], how: 'set' | 'most') {
  const told: string[] = [];
  await tx(async (db) => {
    await db.query('insert into carts (user_id) values ($1) on conflict (user_id) do update set updated_at = now()', [me.id]);
    for (const l of lines) {
      const o = await one(`select i.stock, i.reserved, i.paused, p.name, p.is_universal as universal, ${SUB}, ${RULES} as rules from shop_inventory i join products p on p.id = i.product_id join shops s on s.id = i.shop_id where i.id = $1 and i.deleted_at is null and not i.hidden and not p.hidden and s.status = 'approved' and s.deleted_at is null`, [l.offerId], db);
      const no = (message: string) => { if (how === 'set') throw new Problem(message, 409, 'not_added'); told.push(message); };
      if (!o) { no('That part is no longer sold'); continue; }
      let vehicle: Vehicle | null = null;
      if (!o.universal) {
        if (!l.vehicle) { no(`${o.name}: choose the vehicle it is for`); continue; }
        try { vehicle = (await checkVehicle(l.vehicle, db)).vehicle; } catch (e: any) { no(e.message); continue; }
        if (fitOf(o as any, vehicle) === 'no') { no(`${o.name} is not compatible with the ${vehicle.model} ${vehicle.year}`); continue; }
      }
      const free = o.stock == null ? null : o.paused ? 0 : o.stock - o.reserved;
      if (!l.saved && free != null && free < 1) { no(`${o.name} is out of stock`); continue; }
      const qty = l.saved || free == null ? l.qty : Math.min(l.qty, free);
      if (qty < l.qty) told.push(`Only ${free} of ${o.name} left`);
      await db.query(`insert into cart_items (user_id, inventory_id, vehicle, vehicle_key, qty, saved) values ($1, $2, $3, $4, $5, $6) on conflict (user_id, inventory_id, vehicle_key) do update set qty = ${how === 'most' ? 'greatest(cart_items.qty, excluded.qty)' : 'excluded.qty'}, saved = excluded.saved`, [me.id, l.offerId, vehicle ? JSON.stringify(vehicle) : null, vehicleKeyOf(vehicle), qty, l.saved]);
    }
    if ((await one('select count(*)::int as n from cart_items where user_id = $1', [me.id], db))!.n > 100) throw new Problem('Your cart holds 100 different parts at most');
  });
  return { items: await cart(me), told };
}
export async function dropFromCart(me: Me, id: string) { await pool.query('delete from cart_items where user_id = $1 and id::text = $2', [me.id, id]); return { items: await cart(me), told: [] }; }

// ---- Wishlist, compare and recently viewed: a part, or one shop's offer of it ----
const LISTS = { wishlist: ['wishlists', 200], compare: ['comparison_items', 4], recent: ['recently_viewed', 12] } as const;
export type ListName = keyof typeof LISTS;
const listIds = (me: Me, name: ListName) => all<{ id: string }>(`select coalesce(l.inventory_id::text, p.ref) as id from ${LISTS[name][0]} l join products p on p.id = l.product_id where l.user_id = $1 order by l.created_at desc`, [me.id]).then((r) => r.map((x) => x.id));
export async function addTo(me: Me, name: ListName, id: string) {
  const [table, max] = LISTS[name];
  const p = await one(`select p.id as product, i.id as offer from products p left join shop_inventory i on i.product_id = p.id and i.id::text = $1 where p.ref = $1 or i.id::text = $1 limit 1`, [id]);
  if (!p) throw notFound('That part');
  if (name === 'compare' && !(await listIds(me, name)).includes(id) && (await one(`select count(*)::int as n from ${table} where user_id = $1`, [me.id]))!.n >= max) throw new Problem('You can compare four parts at a time. Remove one first.');
  await pool.query(`insert into ${table} (user_id, product_id, inventory_id) values ($1, $2, $3) on conflict (user_id, product_id, inventory_id) do update set created_at = clock_timestamp()`, [me.id, p.product, p.offer]);
  await pool.query(`delete from ${table} where user_id = $1 and (product_id, coalesce(inventory_id, product_id)) in (select product_id, coalesce(inventory_id, product_id) from ${table} where user_id = $1 order by created_at desc offset $2)`, [me.id, max]);
  return listIds(me, name);
}
export async function takeFrom(me: Me, name: ListName, id: string | null) {
  await pool.query(`delete from ${LISTS[name][0]} l using products p where p.id = l.product_id and l.user_id = $1 and ($2::text is null or coalesce(l.inventory_id::text, p.ref) = $2)`, [me.id, id]);
  return listIds(me, name);
}
export const savedPlaces = (me: Me) => all('select place_id as id, shop_id as "shopId", place from favourite_shops where user_id = $1 order by created_at desc', [me.id]);
export async function savePlace(me: Me, id: string, place: Row | null) {
  const shop = await one('select id from shops where id::text = $1', [id]);
  if (!shop && !place) throw notFound('That shop');
  if (JSON.stringify(place || '').length > 4000) throw new Problem('That is too much detail for one place');
  await pool.query('insert into favourite_shops (user_id, place_id, shop_id, place) values ($1, $2, $3, $4) on conflict (user_id, place_id) do nothing', [me.id, id, shop?.id ?? null, shop ? null : JSON.stringify(place)]);
  return savedPlaces(me);
}
export async function dropPlace(me: Me, id: string) { await pool.query('delete from favourite_shops where user_id = $1 and place_id = $2', [me.id, id]); return savedPlaces(me); }

export const searches = (me: Me) => all<{ q: string }>(`select query as q from (select distinct on (lower(query)) query, created_at from search_history where user_id = $1 and not cleared order by lower(query), created_at desc) x order by created_at desc limit 8`, [me.id]).then((r) => r.map((x) => x.q));
export const rememberSearch = (me: Me | null, q: string, results: number) => pool.query('insert into search_history (user_id, query, results) values ($1, $2, $3)', [me?.id ?? null, q.slice(0, 120), results]);
export const clearSearches = (me: Me) => pool.query('update search_history set cleared = true where user_id = $1', [me.id]);

// The website asks for all of it once, right after signing in.
export async function everything(me: Me) {
  const [p, vehicles, items, wishlist, compare, recent, places, looked, homes] = await Promise.all([profile(me), garage(me), cart(me), listIds(me, 'wishlist'), listIds(me, 'compare'), listIds(me, 'recent'), savedPlaces(me), searches(me), addresses(me)]);
  return { me: p, vehicles, cart: items, wishlist, compare, recent, savedShops: places, searches: looked, addresses: homes };
}

// ---- Notifications ----
export const notices = (me: Me) => all('select id, kind, title as text, link, read_at is not null as read, created_at as at from notifications where user_id = $1 order by created_at desc limit 100', [me.id]);
export const readNotices = (me: Me, ids: string[] | null) => pool.query('update notifications set read_at = now() where user_id = $1 and read_at is null and ($2::uuid[] is null or id = any($2))', [me.id, ids]);
export const addPush = (me: Me, token: string) => pool.query('insert into push_tokens (token, user_id) values ($1, $2) on conflict (token) do update set user_id = excluded.user_id', [token, me.id]);
export const dropPush = (me: Me, token: string) => pool.query('delete from push_tokens where token = $1 and user_id = $2', [token, me.id]);
export const payments = (me: Me) => all(`select o.ref as "orderRef", p.provider, p.status, p.method, p.amount_paise / 100.0 as amount, p.refunded_paise / 100.0 as refunded, p.test_mode as test, p.created_at as at, (select json_agg(json_build_object('amount', r.amount_paise / 100.0, 'status', r.status, 'reason', r.reason, 'at', r.updated_at) order by r.created_at) from refunds r where r.payment_id = p.id) as refunds,
  (select json_agg(json_build_object('number', i.number, 'part', so.ref)) from invoices i join seller_orders so on so.id = i.seller_order_id where i.order_id = o.id and (p.seller_order_id is null or p.seller_order_id = so.id)) as invoices from payments p join orders o on o.id = p.order_id where o.user_id = $1 order by p.created_at desc limit 200`, [me.id]);

// ---- Reviews, only by someone who bought the part or used the workshop ----
export const REVIEW = `select r.id, r.stars, r.body as text, r.reply, r.created_at as at, split_part(p.name, ' ', 1) as name, x.ref as "productId", r.shop_id as "shopId", r.order_item_id as "itemId", r.booking_id as "bookingId", r.hidden from reviews r join profiles p on p.id = r.user_id left join products x on x.id = r.product_id`;
export const reviews = (f: { productId?: string; shopId?: string }) => all(`${REVIEW} where not r.hidden and ($1::text is null or x.ref = $1) and ($2::uuid is null or r.shop_id = $2) order by r.created_at desc limit 200`, [f.productId || null, f.shopId || null]);
export const myReviews = (me: Me) => all(REVIEW + ' where r.user_id = $1 order by r.created_at desc', [me.id]);
export async function addReview(me: Me, d: { itemId?: string; bookingId?: string; stars: number; text: string }) {
  const from = d.itemId ? await one(`select oi.id, oi.product_id, so.shop_id from order_items oi join seller_orders so on so.id = oi.seller_order_id join orders o on o.id = so.order_id where oi.id::text = $1 and o.user_id = $2 and so.status in ('delivered', 'return_requested', 'returned', 'refunded')`, [d.itemId, me.id])
    : await one(`select id, null as product_id, shop_id from service_bookings where id::text = $1 and user_id = $2 and status = 'completed'`, [d.bookingId || '', me.id]);
  if (!from) throw new Problem('You can review a part once it is delivered, or a workshop once the work is done', 403, 'not_a_customer');
  const row = await one(`insert into reviews (user_id, product_id, shop_id, order_item_id, booking_id, stars, body) values ($1, $2, $3, $4, $5, $6, $7) on conflict do nothing returning id`, [me.id, from.product_id, from.shop_id, d.itemId ? from.id : null, d.itemId ? null : from.id, d.stars, d.text]);
  if (!row) throw new Problem('You have already reviewed this', 409);
  return one(REVIEW + ' where r.id = $1', [row.id]);
}
