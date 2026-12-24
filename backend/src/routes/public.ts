// What anyone may read, with or without an account.
import { z } from 'zod';
import { env, razorpayOn } from '../config.ts';
import { one } from '../db.ts';
import { route, SENT } from '../middleware/route.ts';
import * as admin from '../services/admin.ts';
import * as catalogue from '../services/catalogue.ts';
import * as customer from '../services/customer.ts';
import { directions } from '../services/delivery.ts';
import { freeTimes } from '../services/bookings.ts';
import { pushOn } from '../services/messages.ts';
import { payMethods } from '../services/payments.ts';
import { publicSettings } from '../services/settings.ts';
import * as shops from '../services/shops.ts';
import { report } from '../services/talk.ts';
import { vehicleData } from '../services/vehicles.ts';
import { page, text, uuid, vehicleShape } from '../utils/values.ts';

const number = (min: number, max: number) => z.coerce.number().min(min).max(max);
const flag = z.enum(['1', 'true', '0', 'false']).transform((v) => v === '1' || v === 'true');
const list = z.string().max(300).transform((s) => s.split(',').map((x) => x.trim()).filter(Boolean));
const json = <T extends z.ZodType>(shape: T) => z.string().max(2000).transform((s, ctx) => { try { return shape.parse(JSON.parse(s)) as z.infer<T>; } catch { ctx.addIssue({ code: 'custom', message: 'That is not valid' }); return z.NEVER; } });

route('get', '/site', { tag: 'Site', summary: 'Settings the website needs before anything else', who: 'anyone' }, async () => ({ ...(await publicSettings()), banners: await admin.banners(false), categories: (await admin.categories()).map(({ parts, ...c }) => c), removedPlaces: await admin.removedPlaces(), auth: { url: env.SUPABASE_URL }, push: pushOn, razorpay: razorpayOn }));
route('get', '/vehicles', { tag: 'Vehicles', summary: 'Every vehicle, with its generations, engines and variants', who: 'anyone' }, async ({ res }) => { res.set('cache-control', 'public, max-age=300'); return vehicleData(); });
route('get', '/catalogue', { tag: 'Parts', summary: 'The whole parts catalogue in compact form', who: 'anyone' }, async ({ res }) => { res.set('cache-control', 'public, max-age=60'); return catalogue.catalogueDump(); });
route('get', '/offers', { tag: 'Parts', summary: 'Shops’ prices and stock, for every shop, one shop or one offer', who: 'anyone', query: z.object({ shop: uuid.optional(), id: uuid.optional() }) }, ({ query }) => catalogue.publicOffers(query.shop, query.id));

const findShape = page.extend({ q: text(120).optional(), vehicle: json(vehicleShape).optional(), category: text(40).optional(), sub: text(80).optional(), maker: text(80).optional(), kind: z.enum(['OEM', 'Aftermarket']).optional(), inStock: flag.optional(), min: number(0, 1e7).optional(), max: number(0, 1e7).optional(), lat: number(-90, 90).optional(), lng: number(-180, 180).optional(), km: number(1, 100).default(50), sort: z.enum(['best', 'price', 'distance', 'name']).optional(), all: flag.optional() });
route('get', '/products', { tag: 'Parts', summary: 'Search and filter parts. With a vehicle, only parts listed for it unless `all` is set', who: 'anyone', query: findShape, limit: [120, 60] }, async ({ query: f, me }) => {
  const found = await catalogue.findProducts({ ...f, cat: f.category, near: f.lat != null && f.lng != null ? { lat: f.lat, lng: f.lng, km: f.km } : null });
  if (f.q && f.page === 1) customer.rememberSearch(me, f.q, found.total).catch((e) => console.error('Search not remembered:', e.message));
  return found;
});
route('get', '/products/:id', { tag: 'Parts', summary: 'One part, and every shop that sells it', who: 'anyone', query: z.object({ vehicle: json(vehicleShape).optional(), lat: number(-90, 90).optional(), lng: number(-180, 180).optional() }) }, async ({ id, query: q }) => ({ ...(await catalogue.productDetail(id, q.vehicle || null, q.lat != null && q.lng != null ? { lat: q.lat, lng: q.lng } : null)), reviews: await customer.reviews({ productId: (await one('select ref from products where ref = $1 or id = (select product_id from shop_inventory where id::text = $1)', [id]))?.ref || '-' }) }));
route('get', '/products/:id/together', { tag: 'Parts', summary: 'Parts that customers really bought in the same order, most often first', who: 'anyone' }, ({ id }) => catalogue.together(id));
route('get', '/payment-methods', { tag: 'Payments', summary: 'The ways to pay online that are switched on in the Razorpay account. Null when online payment is off', who: 'anyone', limit: [60, 60] }, async () => ({ online: await payMethods() }));
route('get', '/suggest', { tag: 'Search', summary: 'Suggestions while typing', who: 'anyone', query: z.object({ q: text(80, 1) }), limit: [240, 60] }, ({ query }) => catalogue.suggest(query.q));
route('get', '/popular', { tag: 'Search', summary: 'What people searched for most in the last 30 days', who: 'anyone' }, () => catalogue.popular());

route('get', '/shops', { tag: 'Shops', summary: 'Every shop on Sparefixer', who: 'anyone' }, () => shops.publicShops());
route('get', '/shops/near', { tag: 'Shops', summary: 'Shops inside a circle, nearest first. Nothing outside it is returned', who: 'anyone', query: z.object({ lat: number(-90, 90), lng: number(-180, 180), km: number(0.1, 100).default(10), groups: list.optional(), q: text(80).optional(), limit: z.coerce.number().int().min(1).max(500).default(200) }), limit: [120, 60] }, ({ query }) => shops.shopsNear(query));
route('get', '/shops/:id', { tag: 'Shops', summary: 'One shop, by its page address or id', who: 'anyone' }, async ({ id, me }) => { const shop = await shops.shopPage(id, me); return { shop, offers: await catalogue.publicOffers(shop.id), reviews: await customer.reviews({ shopId: shop.id }) }; });
route('get', '/shops/:id/times', { tag: 'Bookings', summary: 'Free times at a workshop on one day', who: 'anyone', query: z.object({ day: z.iso.date(), service: uuid.optional() }), limit: [120, 60] }, ({ id, query }) => freeTimes(uuid.parse(id), query.day, query.service));
route('get', '/reviews', { tag: 'Reviews', summary: 'Reviews by customers who bought the part or used the workshop', who: 'anyone', query: z.object({ product: text(80).optional(), shop: uuid.optional() }) }, ({ query }) => customer.reviews({ productId: query.product, shopId: query.shop }));
route('get', '/directions', { tag: 'Shops', summary: 'A driving route between two points', who: 'anyone', query: z.object({ from: json(z.object({ lat: z.number(), lng: z.number() })), to: json(z.object({ lat: z.number(), lng: z.number() })) }), limit: [30, 60] }, ({ query }) => directions(query.from, query.to));
route('post', '/reports', { tag: 'Reviews', summary: 'Report a wrong part or shop', who: 'anyone', body: z.object({ kind: z.enum(['product', 'shop']), ref: text(80, 1), label: text(200, 1), reason: text(80, 1), text: text(1000, 1) }), limit: [5, 600] }, ({ me, body }) => report(me, body));
route('get', '/health', { tag: 'Site', summary: 'Whether the server and its database answer', who: 'anyone' }, async ({ res }) => { await one('select 1'); res.set('cache-control', 'no-store').json({ ok: true }); return SENT; });
