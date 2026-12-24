// The admin panel. `who` names the permission each call needs, and every change is logged.
import { z } from 'zod';
import { env } from '../config.ts';
import { PERMISSIONS } from '../middleware/auth.ts';
import { route, SENT } from '../middleware/route.ts';
import { all, tx } from '../db.ts';
import * as admin from '../services/admin.ts';
import { savePart, type PartInput } from '../services/catalogue.ts';
import { signOutEverywhere } from '../services/customer.ts';
import { sendToCourier, courierOn } from '../services/courier.ts';
import * as delivery from '../services/delivery.ts';
import { importRows, readRows } from '../services/inventory.ts';
import { markPaid, settlements, settleShop } from '../services/money.ts';
import { allOrders, orderView } from '../services/orders.ts';
import * as returns from '../services/returns.ts';
import { saveSettings, settings } from '../services/settings.ts';
import * as shops from '../services/shops.ts';
import * as talk from '../services/talk.ts';
import { addedModels, addModel, removeModel } from '../services/vehicles.ts';
import { page, text, uuid } from '../utils/values.ts';
import { partShape } from './seller.ts';
import { catalogueChanged } from '../services/catalogue.ts';
import { Problem } from '../utils/errors.ts';
import { isAdmin } from '../middleware/auth.ts';

const note = text(500).default('');
route('get', '/admin/overview', { tag: 'Admin', summary: 'Numbers for the whole site', who: 'user' }, async ({ me }) => { if (!isAdmin(me)) throw new Problem('Only an administrator can do this', 403, 'forbidden'); return { ...(await admin.overview()), courier: courierOn, siteUrl: env.SITE_URL[0] }; });
route('get', '/admin/audit', { tag: 'Admin', summary: 'Who changed what', who: 'super', query: page }, ({ query }) => admin.auditLog(query));

route('get', '/admin/shops', { tag: 'Admin', summary: 'Every shop, the ones waiting for approval first', who: 'admin:shops', query: z.object({ status: text(20).optional() }) }, ({ query }) => shops.allShops(query.status));
route('post', '/admin/shops/:id/review', { tag: 'Admin', summary: 'Approve, refuse or suspend a shop, give the verified badge, set its commission', who: 'admin:shops', body: z.object({ status: z.enum(['approved', 'rejected', 'suspended']), note, verified: z.boolean().optional(), commission: z.number().min(0).max(50).nullable().optional() }) }, ({ me, id, body }) => shops.reviewShop(me, uuid.parse(id), body));
route('get', '/admin/shops/:id/papers', { tag: 'Admin', summary: 'Business papers of a shop’s owner', who: 'admin:shops' }, ({ id }) => shops.papersOf({ shopId: uuid.parse(id) }));
route('get', '/admin/places', { tag: 'Admin', summary: 'Public map listings taken off the site', who: 'admin:shops' }, () => admin.removedPlaces());
route('post', '/admin/places', { tag: 'Admin', summary: 'Take a public map listing off the site', who: 'admin:shops', body: z.object({ id: text(120, 3), name: text(200, 1), address: text(300).default('') }) }, async ({ me, body }) => { await admin.removePlace(me, body); return admin.removedPlaces(); });
route('delete', '/admin/places/:id', { tag: 'Admin', summary: 'Put a map listing back', who: 'admin:shops' }, async ({ id }) => { await admin.putBackPlace(id); return admin.removedPlaces(); });

route('get', '/admin/people', { tag: 'Admin', summary: 'Accounts', who: 'admin:users', query: page.extend({ q: text(80).optional(), role: text(30).optional() }) }, ({ query }) => admin.people(query));
route('post', '/admin/people', { tag: 'Admin', summary: 'Invite someone by email. They choose their own password', who: 'admin:users', body: z.object({ name: text(80, 1), email: z.email() }) }, ({ body }) => admin.invite(body));
route('post', '/admin/people/:id/blocked', { tag: 'Admin', summary: 'Block an account and sign it out, or unblock it', who: 'admin:users', body: z.object({ blocked: z.boolean() }) }, ({ me, id, body }) => admin.setBlocked(me, uuid.parse(id), body.blocked));
route('post', '/admin/people/:id/sign-out', { tag: 'Admin', summary: 'End every session of an account', who: 'admin:users' }, async ({ id }) => { await signOutEverywhere(uuid.parse(id)); });
route('put', '/admin/people/:id/admin', { tag: 'Admin', summary: 'Make someone an administrator with these permissions, or take it away', who: 'super', body: z.object({ permissions: z.array(z.enum(PERMISSIONS)).nullable() }) }, ({ me, id, body }) => admin.setAdmin(me, uuid.parse(id), body.permissions));
route('post', '/admin/notices', { tag: 'Admin', summary: 'Send a notification to many people', who: 'admin:content', body: z.object({ to: z.enum(['everyone', 'customers', 'sellers', 'partners']), text: text(200, 3), link: z.string().max(200).regex(/^(\/(?!\/).*)?$/, 'Use a page of this site, like /products').default('') }), limit: [5, 3600] }, ({ body }) => admin.tellPeople(body));

route('get', '/admin/parts/waiting', { tag: 'Admin', summary: 'Parts added by sellers that need a check', who: 'admin:catalogue' }, () => all(`select p.ref as id, p.name, m.name as brand, p.part_no as "partNo", p.category_id as cat, p.created_at as at, u.name as by, (select count(*)::int from product_compatibility c where c.product_id = p.id) as fits, (select string_agg(distinct s.name, ', ') from shop_inventory i join shops s on s.id = i.shop_id where i.product_id = p.id and i.deleted_at is null) as shops from products p join manufacturers m on m.id = p.manufacturer_id left join profiles u on u.id = p.created_by where p.verification = 'pending' and p.deleted_at is null order by p.created_at desc limit 500`));
route('post', '/admin/parts', { tag: 'Admin', summary: 'Add a checked part to the catalogue', who: 'admin:catalogue', body: partShape }, async ({ me, body }) => { const r = await tx((db) => savePart(db, me, body as PartInput, null, true)).catch((e) => { throw e.code === '23505' ? new Problem('This part number is already in the catalogue', 409) : e; }); await catalogueChanged(); return { id: r.ref }; });
route('patch', '/admin/parts/:id', { tag: 'Admin', summary: 'Correct, check, hide or show a part', who: 'admin:catalogue', body: z.object({ hidden: z.boolean().optional(), verification: z.enum(['verified', 'rejected']).optional(), name: text(120, 2).optional(), about: text(3000).optional(), cat: text(40).optional(), mrp: z.number().positive().max(1e7).nullable().optional(), photos: z.array(z.string().max(500)).max(8).optional() }) }, ({ me, id, body }) => admin.setPart(id, body, me));
route('post', '/admin/parts/import', { tag: 'Admin', summary: 'Import catalogue parts from CSV, Excel or JSON. With `dry=1` it only checks the file', who: 'admin:catalogue', raw: '20mb', query: z.object({ name: text(120, 3), dry: z.string().optional() }) }, async ({ me, body, query }) => importRows(me, await readRows(body, query.name), null, query.dry === '1'));
route('get', '/admin/categories', { tag: 'Admin', summary: 'Categories', who: 'admin:catalogue' }, () => admin.categories());
route('patch', '/admin/categories/:id', { tag: 'Admin', summary: 'Rename or hide a category', who: 'admin:catalogue', body: z.object({ name: text(60, 2).optional(), hidden: z.boolean().optional() }) }, ({ id, body }) => admin.setCategory(id, body));
route('get', '/admin/makers', { tag: 'Admin', summary: 'Parts makers', who: 'admin:catalogue' }, () => admin.makers());
route('patch', '/admin/makers/:id', { tag: 'Admin', summary: 'Rename a maker, mark it as checked or set its logo', who: 'admin:catalogue', body: z.object({ name: text(80, 1).optional(), verified: z.boolean().optional(), logo: z.string().max(500).optional() }) }, ({ me, id, body }) => admin.setMaker(id, body, me));
route('get', '/admin/models', { tag: 'Admin', summary: 'Vehicle models added here', who: 'admin:catalogue' }, () => addedModels());
route('post', '/admin/models', { tag: 'Admin', summary: 'Add a vehicle model', who: 'admin:catalogue', body: z.object({ type: text(30, 1), make: text(80, 1), model: text(120, 1), from: z.number().int().min(1950).max(2100), to: z.number().int().min(1950).max(2100), ev: z.boolean().default(false) }) }, ({ body }) => addModel(body));
route('delete', '/admin/models/:id', { tag: 'Admin', summary: 'Remove a model that was added here', who: 'admin:catalogue' }, ({ id }) => removeModel(uuid.parse(id)));

route('get', '/admin/orders', { tag: 'Admin', summary: 'Every order', who: 'admin:orders', query: page.extend({ status: text(30).optional(), q: text(60).optional() }) }, ({ query }) => allOrders(query));
route('get', '/admin/orders/:id', { tag: 'Admin', summary: 'One order', who: 'admin:orders' }, ({ me, id }) => orderView(me, id));
route('get', '/admin/returns', { tag: 'Admin', summary: 'Every return', who: 'admin:orders' }, () => returns.allReturns());
route('get', '/admin/payments', { tag: 'Admin', summary: 'Payments, and messages from Razorpay that were not handled', who: 'admin:payments', query: page }, async ({ query }) => ({ payments: await admin.allPayments(query), notHandled: await admin.eventsNotHandled() }));
route('get', '/admin/refunds', { tag: 'Admin', summary: 'Refunds', who: 'admin:payments', query: z.object({ status: text(20).optional() }) }, ({ query }) => returns.allRefunds(query.status));
route('post', '/admin/refunds/:id/paid', { tag: 'Admin', summary: 'Record that a cash order was paid back, with its reference', who: 'admin:payments', body: z.object({ reference: text(120, 3) }) }, ({ id, body }) => returns.paidBack(id, body.reference));
route('post', '/admin/refunds/:id/retry', { tag: 'Admin', summary: 'Try a failed online refund again', who: 'admin:payments' }, ({ id }) => returns.retryRefund(id));
route('get', '/admin/settlements', { tag: 'Admin', summary: 'What each shop is owed, and past settlements', who: 'admin:payments' }, () => settlements());
route('post', '/admin/settlements', { tag: 'Admin', summary: 'Close a shop’s account up to now', who: 'admin:payments', body: z.object({ shopId: uuid }) }, ({ me, body }) => settleShop(me, body.shopId));
route('post', '/admin/settlements/:id/paid', { tag: 'Admin', summary: 'Record the bank transfer of a settlement', who: 'admin:payments', body: z.object({ reference: text(120, 3) }) }, ({ id, body }) => markPaid(id, body.reference));

route('get', '/admin/partners', { tag: 'Admin', summary: 'Delivery partners', who: 'admin:delivery', query: z.object({ status: text(20).optional() }) }, ({ query }) => delivery.partners(query.status));
route('post', '/admin/partners/:id/review', { tag: 'Admin', summary: 'Approve, refuse or suspend a delivery partner', who: 'admin:delivery', body: z.object({ status: z.enum(['approved', 'rejected', 'suspended']) }) }, ({ id, body }) => delivery.reviewPartner(uuid.parse(id), body.status));
route('get', '/admin/shipments', { tag: 'Admin', summary: 'Deliveries in progress', who: 'admin:delivery' }, () => all(`select so.ref, sh.status, so.status as "orderStatus", s.name as shop, o.address->>'city' as city, o.address->>'pin' as pin, d.name as partner, sh.partner_id as "partnerId", sh.courier, sh.courier_ref as "courierRef", sh.created_at as at from shipments sh join seller_orders so on so.id = sh.seller_order_id join orders o on o.id = so.order_id join shops s on s.id = so.shop_id left join delivery_partners d on d.user_id = sh.partner_id where sh.status not in ('delivered', 'cancelled') order by sh.created_at`));
route('post', '/admin/shipments/:id/partner', { tag: 'Admin', summary: 'Give a delivery to a partner', who: 'admin:delivery', body: z.object({ partnerId: uuid }) }, ({ id, body }) => delivery.assign(id, body.partnerId));
route('post', '/admin/shipments/:id/courier', { tag: 'Admin', summary: 'Book Shiprocket for a packed order', who: 'admin:delivery', body: z.object({ weightKg: z.number().positive().max(100), length: z.number().positive().max(300), breadth: z.number().positive().max(300), height: z.number().positive().max(300) }) }, ({ me, id, body }) => sendToCourier(me, id, body));

route('get', '/admin/coupons', { tag: 'Admin', summary: 'Coupons', who: 'admin:content' }, () => admin.coupons());
const coupon = z.object({ code: z.string().trim().regex(/^[A-Za-z0-9]{3,20}$/, 'Use 3 to 20 letters and digits'), about: text(200).default(''), kind: z.enum(['percent', 'flat']), value: z.number().positive().max(100000), maxDiscount: z.number().positive().nullish(), minOrder: z.number().min(0).default(0), shopId: uuid.nullish(), endsAt: z.iso.datetime().nullish(), usageLimit: z.number().int().positive().nullish(), perUser: z.number().int().positive().default(1), active: z.boolean().default(true) });
route('post', '/admin/coupons', { tag: 'Admin', summary: 'Add a coupon', who: 'admin:content', body: coupon }, ({ body }) => admin.saveCoupon(null, body));
route('put', '/admin/coupons/:id', { tag: 'Admin', summary: 'Change a coupon', who: 'admin:content', body: coupon }, ({ id, body }) => admin.saveCoupon(id, body));
route('get', '/admin/banners', { tag: 'Admin', summary: 'Banners', who: 'admin:content' }, () => admin.banners(true));
const banner = z.object({ title: text(80, 2), text: text(200).default(''), link: z.string().max(200).regex(/^(\/(?!\/).*)?$/, 'Use a page of this site, like /products').default(''), image: z.string().max(500).default(''), active: z.boolean().default(true), endsAt: z.iso.datetime().nullish(), position: z.number().int().default(0) });
route('post', '/admin/banners', { tag: 'Admin', summary: 'Add a banner', who: 'admin:content', body: banner }, ({ me, body }) => admin.saveBanner(me, null, body));
route('put', '/admin/banners/:id', { tag: 'Admin', summary: 'Change a banner', who: 'admin:content', body: banner }, ({ me, id, body }) => admin.saveBanner(me, id, body));
route('delete', '/admin/banners/:id', { tag: 'Admin', summary: 'Delete a banner', who: 'admin:content' }, ({ id }) => admin.dropBanner(id));

route('get', '/admin/tickets', { tag: 'Admin', summary: 'Support tickets and complaints', who: 'admin:support', query: z.object({ status: text(20).optional() }) }, ({ query }) => talk.allTickets(query.status));
route('get', '/admin/enquiries', { tag: 'Admin', summary: 'Questions sent to Sparefixer', who: 'admin:support' }, () => talk.siteQuestions());
route('get', '/admin/reports', { tag: 'Admin', summary: 'Open reports about wrong parts and shops', who: 'admin:support' }, () => talk.reports());
route('post', '/admin/reports/:id/close', { tag: 'Admin', summary: 'Close a report', who: 'admin:support' }, async ({ id }) => { await talk.closeReport(id); });
route('get', '/admin/reviews', { tag: 'Admin', summary: 'Every review', who: 'admin:support' }, () => admin.allReviews());
route('post', '/admin/reviews/:id/hidden', { tag: 'Admin', summary: 'Hide a review that breaks the rules, or show it again', who: 'admin:support', body: z.object({ hidden: z.boolean(), why: text(300, 3) }) }, ({ id, body }) => admin.hideReview(id, body.hidden));

route('get', '/admin/settings', { tag: 'Admin', summary: 'Every setting', who: 'admin:settings' }, () => settings());
route('patch', '/admin/settings', { tag: 'Admin', summary: 'Change settings', who: 'admin:settings', body: z.record(z.string(), z.any()) }, ({ me, body }) => saveSettings(me, body));
route('get', '/admin/export', { tag: 'Admin', summary: 'The shop’s data in one JSON file', who: 'super', limit: [5, 3600] }, async ({ res }) => { res.set('content-disposition', `attachment; filename="sparefixer-${new Date().toISOString().slice(0, 10)}.json"`).json(await admin.exportAll()); return SENT; });
