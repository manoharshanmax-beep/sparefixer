// Workshop bookings. A bay cannot be booked twice: the database refuses it, however many people press the button together.
import { isOpen } from '../../../src/services/hours.js';
import { all, one, pool, tx, type Db, type Row } from '../db.ts';
import { needShop, shopsOf, type Me } from '../middleware/auth.ts';
import { notFound, Problem } from '../utils/errors.ts';
import { newRef, paise, rupees, type Vehicle } from '../utils/values.ts';
import { photoUrl, takePhotos } from './files.ts';
import { notify, shopPeople } from './messages.ts';
import { checkVehicle } from './vehicles.ts';

const IST = 330 * 60000, DAY = 86400000;
const at = (day: string, minutes: number) => new Date(Date.parse(day + 'T00:00:00Z') - IST + minutes * 60000);
const mins = (t: string) => { const [h, m] = t.split(':').map(Number); return h * 60 + m; };
const WEEK = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const TAKEN = `('requested', 'confirmed', 'in_progress')`;

async function workshop(id: string, db?: Db) {
  const s = await one(`select s.id, s.name, s.opens, s.closes, s.days, s.closed, s.status, s.deleted_at, m.takes_bookings, m.bays, m.slot_minutes from shops s join mechanics m on m.shop_id = s.id where s.id = $1`, [id], db);
  if (!s || s.status !== 'approved' || s.deleted_at) throw notFound('That workshop');
  if (!s.takes_bookings) throw new Problem(`${s.name} does not take bookings here. Call the workshop.`, 409, 'no_bookings');
  return s;
}
// Free start times on one day, worked out from opening hours, the length of the job and what is already booked.
export async function freeTimes(shopId: string, day: string, serviceId?: string) {
  const s = await workshop(shopId), service = serviceId ? await one('select minutes from shop_services where id::text = $1 and shop_id = $2 and active', [serviceId, shopId]) : null, length = service?.minutes || s.slot_minutes;
  if (s.closed || !s.days.includes(WEEK[new Date(day + 'T00:00:00Z').getUTCDay()])) return { day, minutes: length, times: [] };
  const open = mins(s.opens), end = mins(s.closes) <= open ? 1440 : mins(s.closes);
  const busy = await all<{ bay: number; a: Date; b: Date }>(`select bay, starts_at as a, ends_at as b from service_bookings where shop_id = $1 and status in ${TAKEN} and starts_at < $3 and ends_at > $2`, [shopId, at(day, 0), at(day, 1440)]);
  const times = [];
  for (let t = open; t + length <= end; t += s.slot_minutes) {
    const from = at(day, t), to = at(day, t + length);
    if (+from < Date.now() + 15 * 60000) continue;
    const bays = new Set(busy.filter((b) => b.a < to && b.b > from).map((b) => b.bay)).size;
    if (bays < s.bays) times.push({ at: from.toISOString(), free: s.bays - bays });
  }
  return { day, minutes: length, times };
}

const BOOKING = `select b.id, b.ref, b.status, b.service_name as service, b.vehicle, b.problem, b.photos, b.phone, b.starts_at as "startsAt", b.ends_at as "endsAt", b.price_paise, b.note, b.created_at as at, b.shop_id as "shopId", b.user_id, s.name as shop, s.slug as "shopSlug", s.phone as "shopPhone", l.address as "shopAddress", l.city as "shopCity", p.name as customer, exists (select 1 from reviews r where r.booking_id = b.id) as reviewed
  from service_bookings b join shops s on s.id = b.shop_id join shop_locations l on l.shop_id = s.id join profiles p on p.id = b.user_id`;
const json = ({ price_paise, user_id, ...b }: Row) => ({ ...b, photos: b.photos.map(photoUrl), price: rupees(price_paise) });
export const myBookings = async (me: Me) => (await all(BOOKING + ' where b.user_id = $1 order by b.starts_at desc limit 200', [me.id])).map(json);
export const shopBookings = async (me: Me, shopId: string) => { await needShop(me, shopId, 'bookings'); return (await all(BOOKING + ' where b.shop_id = $1 order by b.starts_at desc limit 500', [shopId])).map(json); };

export async function book(me: Me, d: { shopId: string; serviceId?: string; service?: string; startsAt: string; vehicle: Vehicle | null; problem: string; phone: string; photos: string[] }) {
  const photos = await takePhotos(me, d.photos), vehicle = d.vehicle ? (await checkVehicle(d.vehicle)).vehicle : null, starts = new Date(d.startsAt);
  const day = new Date(+starts + IST).toISOString().slice(0, 10);
  if (+starts > Date.now() + 60 * DAY) throw new Problem('Choose a day in the next 60 days');
  const free = await freeTimes(d.shopId, day, d.serviceId);
  if (!free.times.some((t) => t.at === starts.toISOString())) throw new Problem('That time is not free any more. Choose another.', 409, 'taken');
  const id = await tx(async (db) => {
    const s = await workshop(d.shopId, db), service = d.serviceId ? await one('select id, name, price_paise from shop_services where id::text = $1 and shop_id = $2 and active', [d.serviceId, d.shopId], db) : null;
    if (d.serviceId && !service) throw notFound('That service');
    if ((await one(`select count(*)::int as n from service_bookings where user_id = $1 and status in ${TAKEN}`, [me.id], db))!.n >= 10) throw new Problem('You have 10 open bookings. Finish or cancel one first.');
    const ends = new Date(+starts + free.minutes * 60000), ref = newRef('BK');
    for (let bay = 1; bay <= s.bays; bay++) {
      await db.query('savepoint bay');
      try {
        const b = (await one('insert into service_bookings (ref, shop_id, user_id, service_id, service_name, vehicle, problem, photos, phone, starts_at, ends_at, bay, price_paise) values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13) returning id', [ref, s.id, me.id, service?.id ?? null, service?.name || d.service || 'Visit', vehicle ? JSON.stringify(vehicle) : null, d.problem, photos, d.phone, starts, ends, bay, service?.price_paise ?? null], db))!;
        const title = `${me.name} asked for ${service?.name || d.service || 'a visit'} on ${when(starts)}`;
        await notify(db, await shopPeople(db, s.id, 'bookings'), 'booking', title, '/seller/bookings', { template: 'booking', data: { title, text: [vehicle && `${vehicle.make} ${vehicle.model} ${vehicle.year}`, d.problem].filter(Boolean).join('. '), link: '/seller/bookings' } });
        return b.id as string;
      } catch (e: any) { if (e.code !== '23P01') throw e; await db.query('rollback to savepoint bay'); } // this bay is taken, try the next
    }
    throw new Problem('That time was just taken. Choose another.', 409, 'taken');
  });
  return json((await one(BOOKING + ' where b.id = $1', [id]))!);
}
const when = (d: Date) => d.toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
const STEPS: Record<string, string[]> = { requested: ['confirmed', 'declined', 'cancelled'], confirmed: ['in_progress', 'completed', 'cancelled', 'no_show'], in_progress: ['completed', 'cancelled'] };
export async function moveBooking(me: Me, id: string, to: string, d: { note: string; price?: number | null }) {
  const b = await one(BOOKING + ' where b.id::text = $1', [id]);
  const shop = !!b && (await shopsOf(me)).some((s) => s.id === b.shopId && s.permissions.includes('bookings'));
  if (!b || (b.user_id !== me.id && !shop)) throw notFound('That booking');
  if (!shop && to !== 'cancelled') throw new Problem('Only the workshop can do this', 403);
  if (!STEPS[b.status]?.includes(to) || (!shop && b.status === 'in_progress')) throw new Problem('This booking is not at that step', 409, 'wrong_step');
  await tx(async (db) => {
    if (!(await one('update service_bookings set status = $2, note = case when $3 = \'\' then note else $3 end, price_paise = coalesce($4, price_paise) where id = $1 and status = $5 returning id', [b.id, to, d.note, d.price ? paise(d.price) : null, b.status], db))) throw new Problem('This booking was just changed. Load it again.', 409, 'changed');
    const time = when(b.startsAt);
    if (shop) {
      const title: Record<string, string> = { confirmed: `${b.shop} confirmed ${b.service} on ${time}`, declined: `${b.shop} cannot take you on ${time}`, cancelled: `${b.shop} cancelled ${b.service} on ${time}`, in_progress: `${b.shop} started work on your vehicle`, completed: `${b.service} at ${b.shop} is done`, no_show: `You missed ${b.service} at ${b.shop}` };
      await notify(db, [b.user_id], 'booking', title[to], '/account/bookings', ['confirmed', 'declined', 'cancelled'].includes(to) ? { template: 'booking', data: { title: title[to], text: d.note || `${b.shopAddress}, ${b.shopCity}. Phone ${b.shopPhone}.`, link: '/account/bookings' } } : undefined);
    } else await notify(db, await shopPeople(db, b.shopId, 'bookings'), 'booking', `${b.customer} cancelled ${b.service} on ${time}`, '/seller/bookings');
  });
  return json((await one(BOOKING + ' where b.id = $1', [b.id]))!);
}
// The workshop's own settings and its price list.
export async function saveWorkshop(me: Me, shopId: string, d: { open: boolean; bays: number; slot: number; expertise: string[]; services: { name: string; price: number | null; minutes: number }[] }) {
  await needShop(me, shopId, 'owner');
  if (d.open && !d.services.length) throw new Problem('Add at least one service before you open bookings');
  await tx(async (db) => {
    await db.query('insert into mechanics (shop_id, takes_bookings, bays, slot_minutes, expertise) values ($1, $2, $3, $4, $5) on conflict (shop_id) do update set takes_bookings = excluded.takes_bookings, bays = excluded.bays, slot_minutes = excluded.slot_minutes, expertise = excluded.expertise', [shopId, d.open, d.bays, d.slot, d.expertise]);
    await db.query('update shop_services set active = name = any($2) where shop_id = $1', [shopId, d.services.map((s) => s.name)]);
    for (const s of d.services) await db.query('insert into shop_services (shop_id, name, price_paise, minutes) values ($1, $2, $3, $4) on conflict (shop_id, name) do update set price_paise = excluded.price_paise, minutes = excluded.minutes, active = true', [shopId, s.name, s.price == null ? null : paise(s.price), s.minutes]);
    await db.query(`select tell('shop', $1)`, [shopId]);
  });
}
export { isOpen, pool };
