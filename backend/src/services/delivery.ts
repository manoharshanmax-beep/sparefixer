// Delivery partners: taking a delivery, showing where they are while it is on the way, and handing it over.
import { env } from '../config.ts';
import { all, one, pool, tx, type Row } from '../db.ts';
import { needShop, type Me } from '../middleware/auth.ts';
import { remember } from '../utils/cache.ts';
import { forbidden, notFound, Problem } from '../utils/errors.ts';
import { rupees } from '../utils/values.ts';
import { admins, notify } from './messages.ts';
import { addEvent, checkCode, step } from './orders.ts';

export async function applyToDeliver(me: Me, d: { name: string; phone: string; vehicleKind: string; vehicleNo: string; city: string }) {
  await tx(async (db) => {
    const r = await one(`insert into delivery_partners (user_id, name, phone, vehicle_kind, vehicle_no, city) values ($1, $2, $3, $4, $5, $6) on conflict (user_id) do update set name = excluded.name, phone = excluded.phone, vehicle_kind = excluded.vehicle_kind, vehicle_no = excluded.vehicle_no, city = excluded.city, status = case when delivery_partners.status = 'rejected' then 'pending' else delivery_partners.status end returning status`, [me.id, d.name, d.phone, d.vehicleKind, d.vehicleNo, d.city], db);
    if (r!.status === 'pending') await notify(db, await admins(db, 'delivery'), 'delivery', `${d.name} from ${d.city} wants to deliver for Sparefixer`, '/admin/delivery');
  });
  return partner(me.id);
}
export const partner = (id: string) => one(`select user_id as id, name, phone, vehicle_kind as "vehicleKind", vehicle_no as "vehicleNo", city, status, available from delivery_partners where user_id = $1`, [id]);
export const partners = (status?: string) => all(`select d.user_id as id, d.name, d.phone, p.email, d.vehicle_kind as "vehicleKind", d.vehicle_no as "vehicleNo", d.city, d.status, d.available, (select count(*)::int from shipments s where s.partner_id = d.user_id and s.status = 'delivered') as delivered, (select count(*)::int from shipments s where s.partner_id = d.user_id and s.status in ('assigned', 'accepted', 'picked_up', 'out_for_delivery')) as open from delivery_partners d join profiles p on p.id = d.user_id where ($1::text is null or d.status = $1) order by (d.status = 'pending') desc, d.created_at desc`, [status || null]);
export async function reviewPartner(id: string, status: 'approved' | 'rejected' | 'suspended') {
  await tx(async (db) => {
    if (!(await one('update delivery_partners set status = $2, available = available and $2 = \'approved\' where user_id = $1 returning 1', [id, status], db))) throw notFound('That delivery partner');
    if (status === 'approved') await db.query(`insert into user_roles (user_id, role) values ($1, 'delivery_partner') on conflict do nothing`, [id]);
    else await db.query(`delete from user_roles where user_id = $1 and role = 'delivery_partner'`, [id]);
    await notify(db, [id], 'delivery', { approved: 'You can deliver for Sparefixer now', rejected: 'Your request to deliver was not approved', suspended: 'Your delivery account is paused' }[status], '/delivery');
  });
}
async function needPartner(me: Me) { const p = await partner(me.id); if (p?.status !== 'approved') throw forbidden('Your delivery account is not approved yet'); return p; }
export async function setAvailable(me: Me, available: boolean) { await needPartner(me); await pool.query('update delivery_partners set available = $2 where user_id = $1', [me.id, available]); return partner(me.id); }

const JOB = `select sh.id, sh.status, sh.fee_paise, sh.note, sh.assigned_at, sh.delivered_at, so.id as so_id, so.ref, so.status as order_status, so.total_paise, o.ref as order_ref, o.payment_method, o.address, o.phone, s.name as shop, s.phone as shop_phone, l.address as shop_address, l.landmark as shop_landmark, l.city as shop_city, l.pin as shop_pin, st_y(l.location::geometry) as shop_lat, st_x(l.location::geometry) as shop_lng,
    (o.address->'point'->>'lat')::float8 as lat, (o.address->'point'->>'lng')::float8 as lng, so.expected_on::text as expected,
    (select string_agg(qty || ' × ' || name, ', ' order by name) from order_items where seller_order_id = so.id) as items, sh.partner_id
  from shipments sh join seller_orders so on so.id = sh.seller_order_id join orders o on o.id = so.order_id join shops s on s.id = so.shop_id join shop_locations l on l.shop_id = s.id`;
// The customer's address and number are shown only while the partner is working on the delivery.
const jobJson = (r: Row) => {
  const open = ['accepted', 'picked_up', 'out_for_delivery'].includes(r.status);
  return { id: r.id, ref: r.ref, status: r.status, items: r.items, fee: rupees(r.fee_paise), note: r.note, collect: r.payment_method === 'cod' ? rupees(r.total_paise) : null, at: r.assigned_at, deliveredAt: r.delivered_at, expected: r.expected, shop: { name: r.shop, phone: r.shop_phone, address: [r.shop_address, r.shop_landmark, r.shop_city, r.shop_pin].filter(Boolean).join(', '), point: { lat: r.shop_lat, lng: r.shop_lng } },
    to: { area: [r.address.city || r.address.district || 'Roadside', r.address.pin].filter(Boolean).join(' '), ...(open && { name: r.address.name, phone: r.phone, altPhone: r.address.altPhone || '', full: { ...r.address, phone: r.phone }, address: [r.address.line, r.address.landmark, r.address.city, r.address.pin].filter(Boolean).join(', '), point: r.lat ? { lat: r.lat, lng: r.lng } : null }) } };
};
export async function myDeliveries(me: Me) {
  await needPartner(me);
  const [mine, waiting, sums] = await Promise.all([
    all(JOB + ' where sh.partner_id = $1 order by coalesce(sh.delivered_at, now()) desc, sh.assigned_at desc limit 200', [me.id]), all(JOB + ` where sh.partner_id is null and sh.status = 'unassigned' and so.status = 'packed' order by sh.created_at limit 50`),
    one(`select count(*)::int as n, coalesce(sum(fee_paise), 0) as earned, coalesce(sum(fee_paise) filter (where delivered_at >= date_trunc('day', now() at time zone 'Asia/Kolkata') at time zone 'Asia/Kolkata'), 0) as today, coalesce((select sum(p.amount_paise) from payments p join shipments x on x.seller_order_id = p.seller_order_id where x.partner_id = $1 and p.collected_by = 'partner'), 0) as cash from shipments where partner_id = $1 and status = 'delivered'`, [me.id]),
  ]);
  const jobs = mine.map(jobJson), done = ['delivered', 'cancelled', 'failed'];
  return { partner: await partner(me.id), open: jobs.filter((j) => !done.includes(j.status)), done: jobs.filter((j) => done.includes(j.status)), waiting: waiting.map(jobJson), earnings: { deliveries: sums!.n, total: rupees(sums!.earned), today: rupees(sums!.today), cashCollected: rupees(sums!.cash) } };
}
// A shop can choose who brings its parcel, from the partners who are working now.
export async function partnersFor(me: Me, shopId: string) { await needShop(me, shopId, 'orders', 'orders'); return all(`select d.user_id as id, d.name, d.vehicle_kind as "vehicleKind", d.city, (select count(*)::int from shipments s where s.partner_id = d.user_id and s.status in ('assigned', 'accepted', 'picked_up', 'out_for_delivery')) as open from delivery_partners d where d.status = 'approved' and d.available order by d.city, d.name limit 200`); }
export async function assignForShop(me: Me, ref: string, partnerId: string) {
  const so = await one('select shop_id from seller_orders where ref = $1', [ref]);
  if (!so) throw notFound('That order');
  await needShop(me, so.shop_id, 'orders', 'orders');
  await assign(ref, partnerId);
}
export async function assign(shipmentRef: string, partnerId: string) {
  await tx(async (db) => {
    const p = await one(`select user_id from delivery_partners where user_id = $1 and status = 'approved'`, [partnerId], db);
    if (!p) throw new Problem('That delivery partner is not approved');
    const s = await one(`update shipments sh set partner_id = $2, status = 'assigned', assigned_at = now(), accepted_at = null from seller_orders so where so.id = sh.seller_order_id and so.ref = $1 and so.status = 'packed' and sh.status in ('unassigned', 'assigned', 'accepted') returning sh.id, so.ref`, [shipmentRef, partnerId], db);
    if (!s) throw new Problem('A partner can be chosen once the order is packed and until it is picked up', 409);
    await notify(db, [partnerId], 'delivery', `New delivery ${s.ref}`, '/delivery');
  });
}
// Takes a delivery that was assigned, or one that is waiting for anybody. Only one partner can get it.
export async function accept(me: Me, id: string) {
  await needPartner(me);
  const r = await one(`update shipments sh set partner_id = $2, status = 'accepted', accepted_at = now(), assigned_at = coalesce(assigned_at, now()) from seller_orders so where so.id = sh.seller_order_id and so.status = 'packed' and sh.id = $1 and ((sh.status = 'assigned' and sh.partner_id = $2) or (sh.status = 'unassigned' and sh.partner_id is null)) returning sh.id`, [id, me.id]);
  if (!r) throw new Problem('Another partner has taken this delivery', 409, 'taken');
  return job(me, id);
}
export async function decline(me: Me, id: string) { if (!(await one(`update shipments set partner_id = null, status = 'unassigned', assigned_at = null, accepted_at = null where id = $1 and partner_id = $2 and status in ('assigned', 'accepted') returning id`, [id, me.id]))) throw notFound('That delivery'); }
export async function job(me: Me, id: string) { const r = await one(JOB + ' where sh.id = $1 and sh.partner_id = $2', [id, me.id]); if (!r) throw notFound('That delivery'); return jobJson(r); }
export async function moveDelivery(me: Me, id: string, to: 'picked_up' | 'out_for_delivery' | 'delivered' | 'failed', d: { code?: string; proof?: string; note?: string }) {
  await needPartner(me);
  const s = await one('select sh.*, so.status as order_status, so.order_id, o.user_id, so.ref, o.ref as order_ref from shipments sh join seller_orders so on so.id = sh.seller_order_id join orders o on o.id = so.order_id where sh.id = $1 and sh.partner_id = $2', [id, me.id]);
  if (!s) throw notFound('That delivery');
  const from = { picked_up: ['accepted', 'failed'], out_for_delivery: ['picked_up'], delivered: ['out_for_delivery'], failed: ['out_for_delivery'] }[to];
  if (!from.includes(s.status)) throw new Problem('This delivery is not at that step', 409, 'wrong_step');
  if (to === 'delivered') {
    if (!d.code) throw new Problem('Ask the customer for the 6-digit code', 422, 'code');
    await checkCode(s.seller_order_id, d.code);
    if (d.proof && !(await one(`select 1 from files where id::text = $1 and owner_id = $2 and bucket = 'private'`, [d.proof, me.id]))) throw notFound('That photo');
  }
  await tx(async (db) => {
    if (!(await one(`update shipments set status = $2, picked_at = case when $2 = 'picked_up' then now() else picked_at end, delivered_at = case when $2 = 'delivered' then now() end, proof = coalesce($3::uuid, proof), note = $4 where id = $1 and status = any($5) returning id`, [id, to, d.proof || null, d.note || '', from], db))) throw new Problem('This delivery was just changed. Load it again.', 409, 'changed');
    if (to === 'picked_up' && s.order_status === 'packed') await step(db, s.seller_order_id, 'packed', 'shipped', me.id, 'Picked up by the delivery partner', 'partner');
    if (to === 'out_for_delivery' && s.order_status === 'shipped') await step(db, s.seller_order_id, 'shipped', 'out_for_delivery', me.id, '', 'partner');
    if (to === 'delivered') { await step(db, s.seller_order_id, 'out_for_delivery', 'delivered', me.id, 'Handed over with the customer’s code', 'partner'); await db.query('delete from delivery_tracking where shipment_id = $1', [id]); } // the route is nobody's business afterwards
    if (to === 'failed') { await addEvent(db, s.order_id, s.seller_order_id, 'out_for_delivery', me.id, `Delivery not possible: ${d.note || 'nobody was there'}`); await notify(db, [s.user_id], 'delivery', `We could not deliver ${s.ref}. The partner will try again.`, `/account/orders/${s.order_ref}`); }
  });
  return job(me, id);
}

// ---- Live position, only while the delivery is on the way ----
export async function savePosition(me: Me, id: string, p: { lat: number; lng: number; accuracy?: number }) {
  const r = await one(`insert into delivery_tracking (shipment_id, location, accuracy_m) select id, st_makepoint($4, $3)::geography, $5 from shipments where id = $1 and partner_id = $2 and status in ('picked_up', 'out_for_delivery') returning id`, [id, me.id, p.lat, p.lng, p.accuracy ?? null]);
  if (!r) throw new Problem('This delivery is not on the way, so its position is not shared', 409, 'not_moving');
}
export async function whereIsIt(me: Me, ref: string) {
  const rows = await all(`select so.ref, sh.status, st_y(t.location::geometry) as lat, st_x(t.location::geometry) as lng, t.accuracy_m as accuracy, t.created_at as at, dp.name as partner from orders o join seller_orders so on so.order_id = o.id join shipments sh on sh.seller_order_id = so.id left join delivery_partners dp on dp.user_id = sh.partner_id
    left join lateral (select * from delivery_tracking where shipment_id = sh.id order by id desc limit 1) t on true where o.ref = $1 and o.user_id = $2 and sh.status in ('picked_up', 'out_for_delivery')`, [ref, me.id]);
  return rows.map((r) => ({ ref: r.ref, status: r.status, partner: r.partner, point: r.lat == null ? null : { lat: r.lat, lng: r.lng }, accuracy: r.accuracy, at: r.at }));
}
export const directions = (a: { lat: number; lng: number }, b: { lat: number; lng: number }) => remember(`route:${[a.lng, a.lat, b.lng, b.lat].map((n) => n.toFixed(4)).join()}`, 3600, async () => {
  const r = await fetch(`${env.OSRM_URL}/route/v1/driving/${a.lng},${a.lat};${b.lng},${b.lat}?overview=full&geometries=geojson`, { signal: AbortSignal.timeout(12000) }).then((x) => (x.ok ? x.json() : null), () => null) as any;
  if (!r?.routes?.[0]) throw new Problem('The route service is not answering. Try again in a minute.', 503);
  return { line: r.routes[0].geometry.coordinates.map(([x, y]: number[]) => [y, x]), metres: Math.round(r.routes[0].distance), minutes: Math.round(r.routes[0].duration / 60) };
});
