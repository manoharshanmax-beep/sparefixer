// A signed-in person's own things. Every query is tied to their account id.
import { z } from 'zod';
import { route, SENT } from '../middleware/route.ts';
import * as bookings from '../services/bookings.ts';
import { changeCheckout, checkoutView, getQuote, orderFromCheckout, placeOrder, startCheckout } from '../services/checkout.ts';
import * as customer from '../services/customer.ts';
import { whereIsIt } from '../services/delivery.ts';
import { HANDOVER, REASONS } from '../../../src/data/delivery.js';
import { inIndia } from '../../../src/services/address.js';
import * as files from '../services/files.ts';
import { invoicePdf } from '../services/money.ts';
import * as orders from '../services/orders.ts';
import { confirmPayment, payAgain, payInCash, paymentState } from '../services/payments.ts';
import * as returns from '../services/returns.ts';
import * as talk from '../services/talk.ts';
import * as vehicles from '../services/vehicles.ts';
import { page, phone, pin, point, text, uuid, vehicleShape } from '../utils/values.ts';

const photos = z.array(z.string().max(500)).max(8).default([]);
route('get', '/me', { tag: 'Account', summary: 'Your account and everything saved in it', who: 'user' }, ({ me }) => customer.everything(me));
route('patch', '/me', { tag: 'Account', summary: 'Change your profile', who: 'user', body: z.object({ name: text(80, 1).optional(), phone: z.union([phone, z.literal('')]).optional(), photo: z.string().max(500).optional(), age: z.number().int().min(13, 'Enter an age from 13 to 110').max(110, 'Enter an age from 13 to 110').nullable().optional(), profiled: z.literal(true).optional(), wantsEmail: z.boolean().optional(), wantsPush: z.boolean().optional() }) }, ({ me, body }) => customer.saveProfile(me, body));
route('delete', '/me', { tag: 'Account', summary: 'Delete your account. Orders and invoices stay on record without your details', who: 'user', body: z.object({ sure: z.literal('delete my account') }), limit: [5, 3600] }, ({ me }) => customer.deleteAccount(me.id));
route('post', '/me/sign-out-everywhere', { tag: 'Account', summary: 'End every session of your account at once', who: 'user' }, async ({ me }) => { await customer.signOutEverywhere(me.id); });
route('post', '/photos', { tag: 'Files', summary: 'Upload a photo (JPG, PNG, WebP or AVIF, up to 10 MB). It is made smaller and its location data is removed', who: 'user', raw: '10mb', limit: [40, 600] }, ({ me, body }) => files.savePhoto(me, body));
route('post', '/papers', { tag: 'Files', summary: 'Upload a private paper (PDF or photo, up to 10 MB)', who: 'user', raw: '10mb', limit: [20, 600] }, async ({ me, body }) => ({ id: await files.savePaper(me, body) }));

route('post', '/me/vehicles', { tag: 'Vehicles', summary: 'Save a vehicle. Combinations that do not exist are refused', who: 'user', body: vehicleShape.extend({ isDefault: z.boolean().default(true) }) }, ({ me, body: { isDefault, ...v } }) => vehicles.addVehicle(me, v, isDefault));
route('put', '/me/vehicles/default', { tag: 'Vehicles', summary: 'Choose the vehicle you are buying for', who: 'user', body: z.object({ id: uuid.nullable() }) }, ({ me, body }) => vehicles.pickVehicle(me, body.id));
route('delete', '/me/vehicles/:id', { tag: 'Vehicles', summary: 'Remove a saved vehicle', who: 'user' }, ({ me, id }) => vehicles.dropVehicle(me, uuid.parse(id)));

// The house, street and area make up the first line. A single `line` is still accepted.
// A roadside stop is a pin with a phone number: no house, PIN code or town is asked for, because on a highway there is none.
const details = z.object({ accuracy: z.number().min(0).max(1e6).nullable().default(null), source: text(20).default(''), colour: text(30).default(''), plate: z.string().trim().toUpperCase().regex(/^([A-Z0-9]{5,11})?$/, 'Enter the registration number as on the plate').default(''), handover: z.enum(Object.keys(HANDOVER) as [string, ...string[]]).default('call') });
const spot = point.refine(inIndia, { message: 'That spot is outside India' });
const anyAddress = { name: text(80, 1), phone, altPhone: z.union([z.literal(''), phone]).default(''), house: text(80).default(''), street: text(160).default(''), area: text(120).default(''), line: text(320).default(''), landmark: text(120).default(''), district: text(80).default(''), country: z.literal('India').default('India'), instructions: text(300).default(''), once: z.boolean().default(false), isDefault: z.boolean().default(false) };
const address = z.discriminatedUnion('kind', [
  z.object({ ...anyAddress, kind: z.literal('roadside'), city: text(80).default(''), state: text(60).default(''), pin: z.union([z.literal(''), pin]).default(''), point: spot, details: details.default({} as any) }).transform((a) => ({ ...a, house: '', once: true, isDefault: false, line: [a.street, a.area].filter(Boolean).join(', ') || a.line || 'Pinned location' })),
  z.object({ ...anyAddress, kind: z.enum(['home', 'work', 'other']), city: text(80, 1), state: text(60, 1), pin, point: spot.nullish() }).transform((a) => { const parts = [a.house, a.street, a.area].filter(Boolean); return { ...a, details: {}, ...(parts.length ? { line: parts.join(', ') } : { street: a.line }) }; }).refine((a) => a.line, { message: 'Enter the house number and street', path: ['house'] }),
]);
const anyKind = z.preprocess((a) => (a && typeof a === 'object' && !('kind' in a) ? { ...a, kind: 'home' } : a), address);
route('post', '/me/addresses', { tag: 'Account', summary: 'Add an address', who: 'user', body: anyKind }, ({ me, body }) => customer.saveAddress(me, null, body));
route('put', '/me/addresses/:id', { tag: 'Account', summary: 'Change an address', who: 'user', body: anyKind }, ({ me, id, body }) => customer.saveAddress(me, uuid.parse(id), body));
route('delete', '/me/addresses/:id', { tag: 'Account', summary: 'Remove an address', who: 'user' }, ({ me, id }) => customer.dropAddress(me, uuid.parse(id)));

const line = z.object({ offerId: uuid, qty: z.number().int().min(1).max(99), vehicle: vehicleShape.nullable().default(null), saved: z.boolean().default(false) });
route('get', '/me/cart', { tag: 'Cart', summary: 'Your cart and what you saved for later', who: 'user' }, async ({ me }) => ({ items: await customer.cart(me), told: [] }));
route('put', '/me/cart', { tag: 'Cart', summary: 'Put a part in the cart with this quantity, or change it', who: 'user', body: line }, ({ me, body }) => customer.putInCart(me, [body], 'set'));
route('post', '/me/cart/merge', { tag: 'Cart', summary: 'Bring in a guest’s cart after signing in. Safe to send twice', who: 'user', body: z.object({ items: z.array(line).max(100) }) }, ({ me, body }) => customer.putInCart(me, body.items, 'most'));
route('delete', '/me/cart/:id', { tag: 'Cart', summary: 'Take a part out of the cart', who: 'user' }, ({ me, id }) => customer.dropFromCart(me, id));

const listName = (s: string) => z.enum(['wishlist', 'compare', 'recent']).parse(s);
route('put', '/me/lists/:list/:id', { tag: 'Saved', summary: 'Add a part to your wishlist, compare list or recently viewed', who: 'user' }, ({ me, params, id }) => customer.addTo(me, listName(params.list), id));
route('delete', '/me/lists/:list/:id', { tag: 'Saved', summary: 'Take a part off a list', who: 'user' }, ({ me, params, id }) => customer.takeFrom(me, listName(params.list), id));
route('delete', '/me/lists/:list', { tag: 'Saved', summary: 'Empty a list', who: 'user' }, ({ me, params }) => customer.takeFrom(me, listName(params.list), null));
route('put', '/me/places/:id', { tag: 'Saved', summary: 'Save a shop or mechanic', who: 'user', body: z.object({ place: z.record(z.string(), z.any()).nullable().default(null) }) }, ({ me, id, body }) => customer.savePlace(me, id, body.place));
route('delete', '/me/places/:id', { tag: 'Saved', summary: 'Remove a saved shop or mechanic', who: 'user' }, ({ me, id }) => customer.dropPlace(me, id));
route('delete', '/me/searches', { tag: 'Search', summary: 'Clear your search history', who: 'user' }, async ({ me }) => { await customer.clearSearches(me); });

route('get', '/me/notices', { tag: 'Notifications', summary: 'Your notifications', who: 'user' }, ({ me }) => customer.notices(me));
route('post', '/me/notices/read', { tag: 'Notifications', summary: 'Mark some or all as read', who: 'user', body: z.object({ ids: z.array(uuid).max(100).nullable().default(null) }) }, async ({ me, body }) => { await customer.readNotices(me, body.ids); });
route('put', '/me/push', { tag: 'Notifications', summary: 'Send push notifications to this device', who: 'user', body: z.object({ token: text(500, 20) }) }, async ({ me, body }) => { await customer.addPush(me, body.token); });
route('delete', '/me/push', { tag: 'Notifications', summary: 'Stop push notifications to this device', who: 'user', body: z.object({ token: text(500, 20) }) }, async ({ me, body }) => { await customer.dropPush(me, body.token); });

// ---- Checkout and orders ----
const wanted = z.array(z.object({ offerId: uuid, qty: z.number().int().min(1).max(99), vehicle: vehicleShape.nullable().default(null) })).max(50), methods = z.record(uuid, z.enum(['delivery', 'pickup'])), payment = z.enum(['cod', 'online']);
const checkout = z.object({ items: wanted.min(1).nullable().default(null), addressId: uuid.nullable().default(null), methods: methods.default({}), coupon: text(40).default(''), payment: payment.default('cod') });
route('post', '/checkout/quote', { tag: 'Orders', summary: 'What an order would cost now. Prices, stock, fit, coupon and delivery are checked. `items: null` means your cart', who: 'user', body: checkout, limit: [120, 60] }, ({ me, body }) => getQuote(me, body));
route('post', '/checkout', { tag: 'Orders', summary: 'Start a checkout, from the cart or with “Buy now”. It is kept here, so going back or coming back later loses nothing', who: 'user', body: z.object({ source: z.enum(['cart', 'now']), items: wanted.min(1), methods: methods.default({}), coupon: text(40).default('') }), limit: [30, 60] }, ({ me, body }) => startCheckout(me, body));
route('get', '/checkout/:id', { tag: 'Orders', summary: 'A checkout, with today’s prices and stock', who: 'user', limit: [120, 60] }, ({ me, id }) => checkoutView(me, uuid.parse(id)));
route('patch', '/checkout/:id', { tag: 'Orders', summary: 'Change the parts, address, delivery, coupon or way to pay of a checkout', who: 'user', body: z.object({ items: wanted.optional(), addressId: uuid.nullish(), methods: methods.optional(), coupon: text(40).optional(), payment: payment.optional(), note: text(500).optional() }), limit: [120, 60] }, ({ me, id, body }) => changeCheckout(me, uuid.parse(id), body));
route('post', '/checkout/:id/order', { tag: 'Orders', summary: 'Place the order. One checkout makes one order, however often this is sent', who: 'user', body: z.object({ payment, checked: z.boolean().default(false) }), limit: [10, 60] }, ({ me, id, body }) => orderFromCheckout(me, uuid.parse(id), body.payment, body.checked));
route('post', '/orders', { tag: 'Orders', summary: 'Place an order. Sending the same `key` again returns the same order', who: 'user', body: checkout.extend({ addressId: uuid, key: text(80, 8), note: text(500).default(''), checked: z.boolean().default(false) }), limit: [10, 60] }, ({ me, body }) => placeOrder(me, body));
route('get', '/orders', { tag: 'Orders', summary: 'Your orders, all or one group of them', who: 'user', query: page.extend({ show: z.enum(Object.keys(orders.GROUPS) as [string, ...string[]]).optional() }) }, ({ me, query }) => orders.myOrders(me, query));
route('get', '/orders/:id', { tag: 'Orders', summary: 'One order with its parts, payments, returns and progress', who: 'user' }, ({ me, id }) => orders.orderView(me, id));
route('post', '/orders/:id/cancel', { tag: 'Orders', summary: 'Cancel what has not been sent yet. The stock goes back and money is returned', who: 'user', body: z.object({ reason: z.enum(REASONS as [string, ...string[]], 'Choose a reason'), text: text(500).default(''), parts: z.array(text(40, 1)).min(1).max(50).optional() }) }, ({ me, id, body }) => orders.cancelMine(me, id, body, body.parts));
route('get', '/orders/:id/payment', { tag: 'Payments', summary: 'Where the payment of an order stands. Razorpay is asked too', who: 'user', limit: [60, 60] }, ({ me, id }) => paymentState(me, id));
route('post', '/orders/:id/cash', { tag: 'Payments', summary: 'Pay an order that is waiting for its payment in cash instead', who: 'user', limit: [10, 60] }, ({ me, id }) => payInCash(me, id));
route('post', '/orders/:id/pay', { tag: 'Payments', summary: 'Pay for an order that is waiting, or try again after a failure', who: 'user', limit: [10, 60] }, ({ me, id }) => payAgain(me, id));
route('post', '/orders/:id/paid', { tag: 'Payments', summary: 'Confirm a payment with Razorpay’s signed answer', who: 'user', body: z.object({ razorpay_order_id: text(60, 1), razorpay_payment_id: text(60, 1), razorpay_signature: text(200, 1) }), limit: [20, 60] }, ({ me, id, body }) => confirmPayment(me, id, body));
route('get', '/orders/:id/where', { tag: 'Delivery', summary: 'Where the delivery partner is, only while the parts are on the way', who: 'user' }, ({ me, id }) => whereIsIt(me, id));
route('get', '/invoices/:id', { tag: 'Orders', summary: 'The invoice of one shop’s part of an order, as a PDF', who: 'user' }, async ({ me, id, res }) => { const { name, pdf } = await invoicePdf(me, id); res.type('application/pdf').set('content-disposition', `attachment; filename="${name}"`).send(pdf); return SENT; });
route('get', '/me/payments', { tag: 'Payments', summary: 'Your payments, refunds and invoices', who: 'user' }, ({ me }) => customer.payments(me));
route('get', '/me/returns', { tag: 'Returns', summary: 'Your returns', who: 'user' }, ({ me }) => returns.myReturns(me));
route('post', '/returns', { tag: 'Returns', summary: 'Ask to return a delivered part, for the money or for a replacement', who: 'user', body: z.object({ itemId: uuid, qty: z.number().int().min(1).max(99), reason: text(80, 1), details: text(1000).default(''), photos, want: z.enum(['refund', 'replacement']).default('refund') }) }, ({ me, body }) => returns.askReturn(me, body));
route('post', '/returns/:id/cancel', { tag: 'Returns', summary: 'Keep the part after all', who: 'user' }, ({ me, id }) => returns.moveReturn(me, id, 'cancelled', { note: '', restock: false }));
route('get', '/me/reviews', { tag: 'Reviews', summary: 'Reviews you wrote', who: 'user' }, ({ me }) => customer.myReviews(me));
route('post', '/reviews', { tag: 'Reviews', summary: 'Review a part you received, or a workshop that finished your work', who: 'user', body: z.object({ itemId: uuid.optional(), bookingId: uuid.optional(), stars: z.number().int().min(1).max(5), text: text(1000).default('') }) }, ({ me, body }) => customer.addReview(me, body));

// ---- Workshops, questions, help ----
route('get', '/me/bookings', { tag: 'Bookings', summary: 'Your bookings', who: 'user' }, ({ me }) => bookings.myBookings(me));
route('post', '/bookings', { tag: 'Bookings', summary: 'Book a time at a workshop', who: 'user', body: z.object({ shopId: uuid, serviceId: uuid.optional(), service: text(80).optional(), startsAt: z.iso.datetime(), vehicle: vehicleShape.nullable().default(null), problem: text(1000).default(''), phone, photos }), limit: [10, 60] }, ({ me, body }) => bookings.book(me, body));
route('post', '/bookings/:id/:step', { tag: 'Bookings', summary: 'Move a booking: confirmed, declined, in_progress, completed, no_show or cancelled', who: 'user', body: z.object({ note: text(500).default(''), price: z.number().positive().max(1e7).nullish() }) }, ({ me, id, params, body }) => bookings.moveBooking(me, id, params.step, body));
route('get', '/me/enquiries', { tag: 'Enquiries', summary: 'Questions you asked shops', who: 'user' }, ({ me }) => talk.myQuestions(me));
route('post', '/enquiries', { tag: 'Enquiries', summary: 'Ask a shop about stock or a price. Without a shop it goes to Sparefixer', who: 'user', body: z.object({ shopId: uuid.nullish(), productId: text(80).nullish(), kind: z.enum(['stock', 'quote', 'question']), vehicle: vehicleShape.nullable().default(null), text: text(1000, 1), phone: z.union([phone, z.literal('')]).default(''), photos }), limit: [10, 600] }, ({ me, body }) => talk.ask(me, body));
route('post', '/enquiries/:id/messages', { tag: 'Enquiries', summary: 'Answer in a question. Shops can add a price', who: 'user', body: z.object({ text: text(1000, 1), price: z.number().positive().max(1e7).nullish(), close: z.boolean().optional() }), limit: [30, 600] }, ({ me, id, body }) => talk.answer(me, id, body));
route('get', '/me/tickets', { tag: 'Support', summary: 'Your support tickets', who: 'user' }, ({ me }) => talk.myTickets(me));
route('post', '/tickets', { tag: 'Support', summary: 'Ask Sparefixer for help, or complain', who: 'user', body: z.object({ kind: z.enum(['support', 'complaint']).default('support'), subject: text(120, 1), text: text(3000, 1), orderRef: text(30).optional() }), limit: [5, 600] }, ({ me, body }) => talk.openTicket(me, body));
route('post', '/tickets/:id/messages', { tag: 'Support', summary: 'Write in a ticket', who: 'user', body: z.object({ text: text(3000, 1), close: z.boolean().optional() }), limit: [30, 600] }, ({ me, id, body }) => talk.writeTicket(me, id, body));
