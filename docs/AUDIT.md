# What was there, and what changed

The state of the website on 24 December 2026, before the marketplace server, and what each point became.

## Kept as it is

The whole design: pages, colours, both themes, header, footer, cards, buttons, the exploded wheel, the see-through car, the 3D parts, the vehicle steps and the page transitions. Also the catalogue (1,055 part numbers with sources), the vehicle list (1,218 models), the search and fit rules, the map with public listings, and the small Cloudflare server in `worker/`.

Without `VITE_API_URL` the website works without the server, with demo orders. Its tests are in [TESTING.md](TESTING.md).

## What was a demo

| Before | Now, with the server |
|---|---|
| Customer accounts were kept in one browser | Supabase sign-in: email, code by SMS, Google. The same account on every device |
| Cart, wishlist, garage, addresses, history in `localStorage` | In the account. A guest’s things stay in the browser and move over at sign-in |
| Orders were saved in the browser and nobody got them | Orders in the database, one part for each shop, seen by the seller at once |
| No payment | Razorpay, in test mode until you approve live keys, and cash on delivery |
| One page for checkout | Address, summary, payment and confirmation, each with its own page. The checkout is kept in the database (`checkout_sessions`) and becomes one order at most |
| Order steps were pressed by the same visitor | Seller, delivery partner and customer each do their own part |
| Reviews without a purchase | Only after delivery, or after finished work |
| Visit requests to a mechanic were a message | Bookings with real free times. Two people cannot take the same bay |
| “Price confirmed by phone” | A question to the shop, answered in the account |
| Seller statistics counted demo orders | Counted from the database |
| Admin: one password, everything or nothing | Rights for each area, and a record of every change |

`worker/` had real shop accounts, shops, parts, photos and reports. `npm run import-site` brings them over.

There was no Supabase code in the project. A paused Supabase project exists in your account. It was not touched.

## Faults that were found

These two are in today’s website as well. The fix is in this project and reaches sparefixer.com when you publish it, with or without the server:

1. **Distance.** Registered shops were shown whatever the distance filter said. A shop 88 km away appeared inside 1 km. Fixed in `src/components/ShopFinder.jsx`.
2. **Search.** Part names were read as vehicles: “air filter” as the Citroen Aircross, “brake disc” as the Land Rover Discovery, “starter motor” as Force Motors. Fixed in `src/services/search.js`.

Smaller ones: a rare error when leaving the homepage while the wheel was moving, and two part names with an unreadable character from the maker’s PDF.

## Where each thing is kept

Carts `carts`, `cart_items`. Customers `profiles`. Addresses `addresses`. Products `products`. Sellers `sellers`, `shops`. Inventory `shop_inventory`, `stock_reservations`. Checkout `checkout_sessions`. Orders `orders`, `seller_orders`, `order_items`, `order_events`. Money `payments`, `payment_events`, `transactions`, `refunds`, `invoices`. Delivery `shipments`, `delivery_partners`, `delivery_tracking`. Also `coupons`, `returns`, `reviews`, `notifications`.

A cancellation is not a table of its own: `seller_orders` holds who cancelled and why, and `order_events` when. That way one shop’s part can be cancelled and the rest goes on.

## How it is built

```
Browser (React, the same website)
   |-- sign-in ------------------> Supabase Auth
   |-- everything else ----------> api.sparefixer.com (backend/, Node, Express, TypeScript)
   |-- live news (WebSocket) ----> the same server
                                      |-- PostgreSQL + PostGIS (Supabase)
                                      |-- photos and papers (Supabase Storage)
                                      |-- Razorpay, Resend, SMS, Firebase, Shiprocket, OSRM
```

- **Prices, fit, stock and permissions are decided on the server.** The browser sends which part and how many, never a price.
- **The server uses the website’s own rule files** for fit, search and opening hours, so both always say the same.
- **Row Level Security** is on for every table. Even with the public key, a browser can only read public data and its own rows.
- **Supabase Realtime was not used** for live updates. The database tells the server, and the server tells each signed-in person only what concerns them. That way one set of permission rules covers everything.
- **Redis is optional.** One server does not need it.

| Folder | What is in it |
|---|---|
| `src/pages/Checkout.jsx`, `src/pages/Orders.jsx` | Buying, orders, tracking, cancelling, returns and refunds, the same pages for both websites. With the server they ask the server. Without it `src/services/demo.js` answers in the same form, cash on delivery only, and says that it is a demo |
| `src/live/` | The pages that need the server: sign-in, account, seller, delivery, admin |
| `backend/src/routes/` | The addresses of the API, with what each accepts and who may call it |
| `backend/src/services/` | The work itself: checkout, payments, orders, delivery, shops, search |
| `backend/src/jobs/` | What happens by itself: emails, unpaid orders, refunds, cleaning up |
| `backend/tests/` | The tests |
| `backend/local/` | The version that runs on your computer without accounts |
| `supabase/migrations/` | The tables and security rules |
| `supabase/templates/` | The sign-in emails |
| `docs/openapi.json`, `docs/Sparefixer.postman_collection.json` | Every endpoint. Import the second one into Postman |
