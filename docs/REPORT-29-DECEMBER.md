# Report: fixes and new features, 29 December 2026

Everything runs on the existing website, its Cloudflare server (`worker/`) and its database. Nothing was rebuilt.

## 1. Bugs fixed

- GPS showed a wrong point: a rough position was taken as exact. Now the site waits for a better one, shows the accuracy as a circle, asks you to confirm the pin above 50 m, and places no pin at all above 1 km.
- Cancelling an order as admin needed extra choices, and there was no “Declined”: a refused order looked like a cancelled one.
- Wrong spellings often found nothing.
- The one-default-address rule was only kept in the browser. Now the server keeps it.
- Found while testing the new work: the admin pages Mechanics and Shops did not open, the page could be pushed sideways at 1000 to 1024 pixels, a good but dark photo was refused, and the chosen language was not marked in the sign-in window.

## 2. Features

1. **Place window:** first six choices (live location, home, office, roadside, other, new address), then the form or the map. Retry, movable pin, readable address. The confirmed position is saved with the order.
2. **English, Tamil and Hindi:** chosen at sign-in, in the menu, at the foot of the page or in the profile, and kept in the account.
3. **Customer service page:** call, email, WhatsApp, and a question form for orders, products, deliveries and payments. Linked in the bar, menu, footer, profile, checkout and order.
4. **Admin, Mechanics and Shops:** add, edit, move, set not available, deactivate, remove.
5. **Orders:** Accept, Decline, Cancel, Processing, Ready for dispatch, Out for delivery, Delivered. One press each. Stock goes back, the customer is told, paid orders are refunded through Razorpay.
6. **My Vehicle removed.** The vehicle is kept for one order and forgotten on the homepage.
7. **Search** corrects spelling, says so, and still offers what you typed.
8. **Buy now** is guided: vehicle, photos, place, check and pay. A part that fits everything asks for no vehicle.
9. **Two photos are required:** the vehicle and the old part, from the camera or the gallery. The server refuses an order without them.
10. **Categories in 14 groups,** the eight you listed first, each with View all.
11. **Admin, Database:** totals, users, orders, delivery boys, products, sales with charts and tables.
12. **Addresses:** one default. An order keeps its own copy, so later changes do not touch it.

## 3. Files

- New: `src/i18n/` (5 files), `src/pages/AdminData.jsx`, `src/pages/Support.jsx`, `src/components/Language.jsx`, `LocationDialog.jsx`, `OrderPhoto.jsx`, `src/context/useVehicle.js`, `src/data/contact.js`, `src/services/photoCheck.js`, `sales.js`.
- Removed: `src/components/Garage.jsx`.
- Changed on the server: `worker/index.js`, `orders.js`, `pay.js`, `rules.js`.
- Changed on the website: `src/App.jsx`, `main.jsx`, the pages Account, Admin, Catalogue, Checkout, Home, Info, Orders, Seller, ShopForm, Shopping, Shops, the components AddressForm, BuyButtons, Layout, Listing, LoginDialog, OrderWork, PartsList, PlacePicker, ProductCard, Search, ShopFinder, SpotPicker, ui, and `context/Store.jsx`, `data/` (categories, delivery, partTypes), `services/` (account, demo, desk, fitment, location, orders, search, storage, text), `live/` (Account, LiveStore, parts), `styles/app.css`.
- Tests and build: `tools/check.mjs`, `server.mjs`, `after-build.mjs`, `vite.config.js`, `package.json`.

## 4. Database

The server makes these changes by itself the first time it starts. Nothing that is saved now is deleted.

- New table `order_photos`: photo, kind, account, order, time. It is linked to the table `photos`: a deleted photo takes its row with it. Photos of an order that was never placed are deleted after 3 days.
- New list `riders` (delivery boys) and new status `Declined`.
- New indexes: orders by account and by status, messages by reader, accounts by phone, sessions by account.
- Placing, cancelling and declining an order run as one transaction, so stock and order cannot disagree.
- Saved vehicle lists are no longer kept.

## 5. APIs

- `POST /api/photos?for=vehicle` and `?for=part`: a customer's photo. JPG, PNG or WebP only, checked by content.
- `GET /api/photos/:id`: an order photo opens only for its customer, the shop of that part and the admin.
- `POST /api/shop/orders/:id/assign`: give an order to a delivery boy.
- `POST /api/shop/orders/:id/move`: the next step of an order, now also Declined.
- `GET` and `PUT /api/accounts/:id`: details of a user, change, deactivate (admin only).
- `PUT` and `DELETE /api/records/riders/:id` (admin only).

## 6. Tests

| Test | Result |
|---|---|
| `npm test`: rules, search, translations, server | passed |
| Customer and admin, whole order, 1366, 768 and 390 pixels wide | 43 of 43 each |
| Mechanics, shops, seller, bad GPS, addresses, customer service, same three widths | 28 of 28 each |
| A whole purchase and cancellation in Tamil and Hindi, 390, 768 and 1366 | 7 of 7 each |
| 170 pages followed by their links, 1366 and 390 | no dead link, missing picture or sideways scrolling |
| New server on a database made by the version that is online now | accounts, sign-ins, shop, address and order all kept, the old order can be handled |
| Copy without a server | order and cancellation work |
| Marketplace server (`backend/`) | 76 of 76, all its pages open |

All of this ran on a test computer with the real server program and an empty database, in Chrome. **Not tested:** a real phone, Safari, real SMS, a real Razorpay payment, orders on sparefixer.com itself.

## 7. What remains

- The site is still in test mode. Admin, Website settings, “The shop is open for real orders” switches that off.
- New orders show up for the admin and the shop within a minute, not in the same second.
- The seller and admin pages, maker names and product names stay in English. Please let someone who reads Tamil and Hindi every day look over the texts once.
- The site can refuse a dark or empty photo and warns about a blurred one. It cannot tell whether the picture really shows a vehicle or a part, so look at the photos before you send.
- 112 kinds of part still show our drawing instead of a photo.
- The separate marketplace server in `backend/` is not in use. It did not get the new photo step, delivery boys or languages in its database.

## 8. Services to set up

- **SMS** (`SMS_KEY` in Cloudflare): until then the sign-in code is shown on the customer's own screen.
- **Razorpay** (`RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`): until then cash on delivery only.
- The map, address search and routes are free shared services with limits. Take a paid one before many people use the site.
