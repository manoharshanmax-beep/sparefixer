// Shops, workshops and delivery partners. Each call checks that the shop or delivery belongs to the person asking.
import { z } from 'zod';
import { route } from '../middleware/route.ts';
import { needShop } from '../middleware/auth.ts';
import * as bookings from '../services/bookings.ts';
import * as delivery from '../services/delivery.ts';
import { paperLink } from '../services/files.ts';
import * as inventory from '../services/inventory.ts';
import { earnings } from '../services/money.ts';
import { all, one, pool } from '../db.ts';
import * as orders from '../services/orders.ts';
import * as returns from '../services/returns.ts';
import * as shops from '../services/shops.ts';
import { shopQuestions } from '../services/talk.ts';
import { REVIEW } from '../services/customer.ts';
import { forbidden, notFound } from '../utils/errors.ts';
import { gstin, page, phone, pin, point, text, uuid } from '../utils/values.ts';

const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use a time like 09:00');
const words = (max: number) => z.array(z.string().trim().min(1).max(80)).max(max).default([]);
export const shopShape = z.object({
  name: text(80, 3), owner: text(80).default(''), kinds: words(12), about: text(2000).default(''), phone, email: z.union([z.email('Enter an email address like name@example.com'), z.literal('')]).default(''), gst: gstin.default(''),
  logo: z.string().max(500).default(''), photos: z.array(z.string().max(500)).max(8).default([]), cover: z.string().max(500).default(''), opens: time, closes: time, days: z.array(z.enum(['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'])).min(1, 'Choose at least one working day').max(7),
  services: words(60), types: words(20), brands: text(400).default(''), parts: text(400).default(''), address: text(300, 3), landmark: text(120).default(''), city: text(80, 2), district: text(80).default(''), state: text(60, 2), pin, point,
  delivers: z.boolean().default(true), pickup: z.boolean().default(true), deliveryDays: z.number().int().min(0).max(60).nullable().default(null), emergency: z.boolean().default(false), closed: z.boolean().default(false), ownerId: uuid.optional(),
});
const rule = z.object({ k: text(250, 5), d: text(300).optional(), y0: z.number().int().min(1950).max(2100).nullish(), y1: z.number().int().min(1950).max(2100).nullish(), gen: text(120).optional(), generation: text(120).optional(), fuel: text(30).optional(), engine: text(60).optional(), variant: text(120).optional(), ok: z.union([z.boolean(), z.number()]).optional() });
const count = z.number().int().min(0).max(1e6).nullable(), amount = z.number().positive('Enter a price above zero').max(1e7).nullable();
export const partShape = z.object({
  name: text(120, 2), brand: text(80, 1), partNo: text(60, 1), oem: text(80).default(''), altNos: z.array(text(60, 1)).max(20).default([]), cat: text(40, 1), sub: text(60).default(''), kind: z.enum(['OEM', 'Aftermarket']).default('Aftermarket'), about: text(3000).default(''), mrp: amount.default(null), gst: z.number().min(0).max(50).nullable().default(null), hsn: text(12).default(''),
  warranty: text(200).default(''), contents: text(300).default(''), fitting: text(500).default(''), specs: z.array(z.tuple([text(80, 1), text(300, 1)])).max(40).default([]), universal: z.boolean().default(false), rules: z.array(rule).max(600).default([]), returnable: z.boolean().nullable().default(null),
  size: z.object({ length: z.number().positive(), width: z.number().positive(), height: z.number().positive() }).nullable().default(null), weight: z.number().positive().nullable().default(null),
}).refine((p) => p.universal || p.rules.length, { message: 'Add at least one vehicle this part fits, or mark it as universal.', path: ['rules'] });
const offer = z.object({ shopId: uuid, from: text(80).optional(), part: partShape.optional(), sku: text(60).default(''), price: amount, mrp: amount.default(null), stock: count, stockSeen: count.optional(), lowAt: z.number().int().min(0).max(1e6).default(5), paused: z.boolean().default(false), about: text(3000).default(''), warranty: text(200).default(''), contents: text(300).default(''), fitting: text(500).default(''), photos: z.array(z.string().max(500)).max(8).default([]) });

route('get', '/seller/shops', { tag: 'Seller', summary: 'The shops you own or work in', who: 'user' }, ({ me }) => shops.myShops(me));
route('post', '/seller/shops', { tag: 'Seller', summary: 'Register a shop, garage or service centre. It is public once an administrator approves it', who: 'user', body: shopShape, limit: [10, 3600] }, ({ me, body }) => shops.saveShop(me, null, body));
route('put', '/seller/shops/:id', { tag: 'Seller', summary: 'Change a shop. Its position changes only when you move the pin', who: 'user', body: shopShape }, ({ me, id, body }) => shops.saveShop(me, uuid.parse(id), body));
route('post', '/seller/shops/:id/closed', { tag: 'Seller', summary: 'Close a shop for a while, or open it again', who: 'user', body: z.object({ closed: z.boolean() }) }, ({ me, id, body }) => shops.closeShop(me, uuid.parse(id), body.closed));
route('delete', '/seller/shops/:id', { tag: 'Seller', summary: 'Delete a shop', who: 'user' }, ({ me, id }) => shops.removeShop(me, uuid.parse(id)));
route('get', '/seller/shops/:id/numbers', { tag: 'Seller', summary: 'Sales, orders and stock at a glance', who: 'user', query: z.object({ days: z.coerce.number().int().min(7).max(90).default(30) }) }, ({ me, id, query }) => shops.shopNumbers(me, uuid.parse(id), query.days));
route('get', '/seller/shops/:id/staff', { tag: 'Seller', summary: 'Staff of a shop', who: 'user' }, ({ me, id }) => shops.staff(me, uuid.parse(id)));
route('put', '/seller/shops/:id/staff', { tag: 'Seller', summary: 'Add someone, or change what they may do', who: 'user', body: z.object({ contact: text(120, 5), permissions: z.array(z.enum(['inventory', 'orders', 'bookings', 'enquiries'])).min(1, 'Choose at least one job') }) }, ({ me, id, body }) => shops.saveStaff(me, uuid.parse(id), body.contact, body.permissions));
route('delete', '/seller/shops/:id/staff/:user', { tag: 'Seller', summary: 'Remove someone from a shop', who: 'user' }, ({ me, id, params }) => shops.dropStaff(me, uuid.parse(id), uuid.parse(params.user)));
route('get', '/seller/papers', { tag: 'Seller', summary: 'Your business papers', who: 'user' }, ({ me }) => shops.papersOf({ userId: me.id }));
route('post', '/seller/papers', { tag: 'Seller', summary: 'Send a paper for verification', who: 'user', body: z.object({ kind: z.enum(['gst', 'shop_licence', 'identity', 'authorisation', 'other']), fileId: uuid }) }, async ({ me, body }) => { await shops.addPaper(me, body.kind, body.fileId); return shops.papersOf({ userId: me.id }); });
route('get', '/papers/:id/link', { tag: 'Files', summary: 'A link to a private paper that works for five minutes', who: 'user' }, async ({ me, id }) => {
  const f = await one('select owner_id from files where id::text = $1', [id]);
  if (!f) throw notFound('That file');
  if (f.owner_id !== me.id && !me.roles.includes('super_admin') && !(me.roles.includes('admin') && me.permissions.some((p) => ['shops', 'delivery'].includes(p)))) throw forbidden();
  return { url: await paperLink(id) };
});

route('get', '/seller/shops/:id/stock', { tag: 'Inventory', summary: 'A shop’s parts, prices and stock', who: 'user' }, ({ me, id }) => inventory.shopStock(me, uuid.parse(id)));
route('post', '/seller/stock', { tag: 'Inventory', summary: 'Sell a part. Use `from` for a part in the catalogue, or `part` for a new one', who: 'user', body: offer }, ({ me, body }) => inventory.saveOffer(me, null, body as inventory.OfferInput));
route('put', '/seller/stock/:id', { tag: 'Inventory', summary: 'Change a part you sell', who: 'user', body: offer }, ({ me, id, body }) => inventory.saveOffer(me, uuid.parse(id), body as inventory.OfferInput));
route('patch', '/seller/stock/:id', { tag: 'Inventory', summary: 'Change only the price, stock or pause', who: 'user', body: z.object({ price: amount.optional(), stock: count.optional(), stockSeen: count.optional(), paused: z.boolean().optional(), lowAt: z.number().int().min(0).max(1e6).optional() }) }, ({ me, id, body }) => inventory.setNumbers(me, uuid.parse(id), body));
route('delete', '/seller/stock/:id', { tag: 'Inventory', summary: 'Stop selling a part', who: 'user' }, ({ me, id }) => inventory.removeOffer(me, uuid.parse(id)));
route('post', '/seller/shops/:id/import', { tag: 'Inventory', summary: 'Import prices and stock from CSV, Excel or JSON. With `dry=1` it only checks the file', who: 'user', raw: '5mb', query: z.object({ name: text(120, 3), dry: z.string().optional() }), limit: [10, 600] }, async ({ me, id, body, query }) => inventory.importRows(me, await inventory.readRows(body, query.name), uuid.parse(id), query.dry === '1'));

route('get', '/seller/shops/:id/orders', { tag: 'Seller orders', summary: 'Orders for a shop', who: 'user', query: page.extend({ status: text(30).optional() }) }, ({ me, id, query }) => orders.shopOrders(me, uuid.parse(id), query));
route('post', '/seller/orders/:id/move', { tag: 'Seller orders', summary: 'Accept, pack, send or hand over an order', who: 'user', body: z.object({ to: text(30, 1), courier: text(60).optional(), trackingNo: text(60).optional(), code: text(6).optional() }) }, ({ me, id, body }) => orders.moveOrder(me, id, body.to, body));
route('post', '/seller/orders/:id/cancel', { tag: 'Seller orders', summary: 'Decline or cancel an order. The customer is told why and paid back', who: 'user', body: z.object({ reason: text(300, 3) }) }, ({ me, id, body }) => orders.cancelForShop(me, id, body.reason));
route('post', '/seller/orders/:id/expected', { tag: 'Seller orders', summary: 'Say when a delivery should arrive', who: 'user', body: z.object({ on: z.iso.date() }) }, ({ me, id, body }) => orders.setExpected(me, id, body.on));
route('post', '/seller/orders/:id/invoice', { tag: 'Seller orders', summary: 'Make the invoice of a packed order', who: 'user' }, ({ me, id }) => orders.makeInvoice(me, id));
route('get', '/seller/shops/:id/partners', { tag: 'Seller orders', summary: 'Delivery partners who are working now', who: 'user' }, ({ me, id }) => delivery.partnersFor(me, uuid.parse(id)));
route('post', '/seller/orders/:id/partner', { tag: 'Seller orders', summary: 'Give a delivery to a partner', who: 'user', body: z.object({ partnerId: uuid }) }, async ({ me, id, body }) => { await delivery.assignForShop(me, id, body.partnerId); return orders.shopOrder(me, id); });
route('get', '/seller/shops/:id/returns', { tag: 'Returns', summary: 'Returns for a shop', who: 'user' }, ({ me, id }) => returns.shopReturns(me, uuid.parse(id)));
route('post', '/seller/returns/:id/:step', { tag: 'Returns', summary: 'Move a return: approved (with pickup details), rejected, received or replaced', who: 'user', body: z.object({ note: text(500).default(''), restock: z.boolean().default(false), refund: z.boolean().default(false), collect: z.boolean().default(false), collectOn: z.iso.date().nullish(), sentWith: text(120).default('') }) }, ({ me, id, params, body }) => returns.moveReturn(me, id, z.enum(['approved', 'rejected', 'received', 'replaced']).parse(params.step), body));
route('get', '/seller/shops/:id/earnings', { tag: 'Seller', summary: 'What the shop earned, commission and settlements', who: 'user' }, ({ me, id }) => earnings(me, uuid.parse(id)));
route('get', '/seller/shops/:id/enquiries', { tag: 'Enquiries', summary: 'Questions from customers', who: 'user' }, ({ me, id }) => shopQuestions(me, uuid.parse(id)));
route('get', '/seller/shops/:id/reviews', { tag: 'Reviews', summary: 'Reviews of a shop', who: 'user' }, async ({ me, id }) => { await needShop(me, uuid.parse(id)); return all(REVIEW + ' where r.shop_id = $1 order by r.created_at desc limit 500', [id]); });
route('post', '/seller/reviews/:id/reply', { tag: 'Reviews', summary: 'Answer a review', who: 'user', body: z.object({ text: text(1000) }) }, async ({ me, id, body }) => { const r = await one('select shop_id from reviews where id::text = $1', [id]); if (!r) throw notFound('That review'); await needShop(me, r.shop_id, 'owner'); await pool.query('update reviews set reply = $2 where id::text = $1', [id, body.text]); });
route('get', '/seller/shops/:id/bookings', { tag: 'Bookings', summary: 'Bookings at a workshop', who: 'user' }, ({ me, id }) => bookings.shopBookings(me, uuid.parse(id)));
route('put', '/seller/shops/:id/workshop', { tag: 'Bookings', summary: 'Open or close bookings, and set services, prices and bays', who: 'user', body: z.object({ open: z.boolean(), bays: z.number().int().min(1).max(50), slot: z.number().int().min(15).max(480), expertise: words(30), services: z.array(z.object({ name: text(80, 2), price: amount, minutes: z.number().int().min(10).max(1440) })).max(60) }) }, async ({ me, id, body }) => { await bookings.saveWorkshop(me, uuid.parse(id), body); return shops.shopPage(id, me); });

// ---- Delivery partners ----
route('get', '/delivery/me', { tag: 'Delivery', summary: 'Your delivery partner account', who: 'user' }, async ({ me }) => ({ partner: await delivery.partner(me.id) }));
route('post', '/delivery/apply', { tag: 'Delivery', summary: 'Ask to become a delivery partner', who: 'user', body: z.object({ name: text(80, 1), phone, vehicleKind: z.enum(['bicycle', 'bike', 'auto', 'van']), vehicleNo: text(20).default(''), city: text(80, 2) }) }, ({ me, body }) => delivery.applyToDeliver(me, body));
route('get', '/delivery/jobs', { tag: 'Delivery', summary: 'Your deliveries, the ones waiting for a partner, and your earnings', who: 'user' }, ({ me }) => delivery.myDeliveries(me));
route('get', '/delivery/jobs/:id', { tag: 'Delivery', summary: 'One of your deliveries', who: 'user' }, ({ me, id }) => delivery.job(me, uuid.parse(id)));
route('post', '/delivery/available', { tag: 'Delivery', summary: 'Say whether you are working now', who: 'user', body: z.object({ available: z.boolean() }) }, ({ me, body }) => delivery.setAvailable(me, body.available));
route('post', '/delivery/jobs/:id/accept', { tag: 'Delivery', summary: 'Take a delivery', who: 'user' }, ({ me, id }) => delivery.accept(me, uuid.parse(id)));
route('post', '/delivery/jobs/:id/decline', { tag: 'Delivery', summary: 'Give a delivery back before picking it up', who: 'user' }, ({ me, id }) => delivery.decline(me, uuid.parse(id)));
route('post', '/delivery/jobs/:id/move', { tag: 'Delivery', summary: 'Picked up, out for delivery, delivered (with the customer’s code) or failed', who: 'user', body: z.object({ to: z.enum(['picked_up', 'out_for_delivery', 'delivered', 'failed']), code: text(6).optional(), proof: uuid.optional(), note: text(300).optional() }) }, ({ me, id, body }) => delivery.moveDelivery(me, uuid.parse(id), body.to, body));
route('post', '/delivery/jobs/:id/position', { tag: 'Delivery', summary: 'Share where you are. Refused unless the delivery is on the way', who: 'user', body: point.extend({ accuracy: z.number().min(0).max(100000).optional() }), limit: [30, 60] }, ({ me, id, body }) => delivery.savePosition(me, uuid.parse(id), body));
