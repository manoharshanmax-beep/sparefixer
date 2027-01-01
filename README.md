# Sparefixer

The website sparefixer.com and the server that makes it a marketplace: find spare parts by vehicle, buy them from shops nearby, book a mechanic, follow a delivery, and run a shop.

The project has two parts that work together or apart:

- **The website** (`src/`, React and Vite). On its own it works as sparefixer.com does today, with the small server in `worker/` that keeps shops, parts, photos, accounts, carts and orders, and takes payments through Razorpay once its keys are there.
- **The marketplace server** (`backend/`, Node, Express and TypeScript, with Supabase). Set `VITE_API_URL` when building and the same website uses it: real accounts, orders, payment, deliveries, bookings and dashboards.

## Try the whole marketplace on your computer

With [Node.js](https://nodejs.org) 22.13 or newer, in this folder:

```bash
npm install
npm --prefix backend install
npm run local
```

No account is needed anywhere. The terminal shows the website's address and an administrator's password. More in [docs/SETUP.md](docs/SETUP.md).

| Read | About |
|---|---|
| [docs/SETUP.md](docs/SETUP.md) | Running it on your computer, all commands |
| [docs/DEPLOY.md](docs/DEPLOY.md) | Putting it online: Supabase, Render, DNS, Google, Razorpay, emails, backups, going back |
| [docs/CATALOGUE-AND-PRICES.md](docs/CATALOGUE-AND-PRICES.md) | Vehicles, parts, prices, price lists, part requests: audit, services in India, how to connect them, what is still open, 31 December 2026 |
| [docs/REPORT-VEHICLE-AND-BUYING.md](docs/REPORT-VEHICLE-AND-BUYING.md) | Vehicle chosen once, pages that sell first: every fault with its cause, repair and test, 27 December 2026 |
| [docs/REPORT-OWN-STOCK-AND-RETURNS.md](docs/REPORT-OWN-STOCK-AND-RETURNS.md) | Selling your own stock, pickup, couriers, invoices, returns, payments: what is new and how it was tested |
| [docs/REPORT-LOGIN-AND-BUYING.md](docs/REPORT-LOGIN-AND-BUYING.md) | Sign-in codes and buying: every fault with its cause, repair and test, 26 December 2026 |
| [docs/REPORT.md](docs/REPORT.md) | The changes of 26 December 2026: faults, repairs, pictures, tests, limits, going back |
| [docs/TESTING.md](docs/TESTING.md) | What was tested, what was not, and known limits |
| [docs/AUDIT.md](docs/AUDIT.md) | What was a demo before, the faults found, how it is built |
| [docs/DATABASE.md](docs/DATABASE.md) | The tables, with diagrams |
| `docs/openapi.json`, `docs/Sparefixer.postman_collection.json` | Every endpoint of the server |

## Run the website alone

You need [Node.js](https://nodejs.org) 22 or newer. Open a terminal in this folder:

```bash
npm install
npm run dev       # work on it at http://localhost:5173
npm test          # checks fit, price, search and import rules
npm run build     # makes the finished site in dist/
npm run preview   # opens the finished site at http://localhost:4173
npm run coverage  # rewrites COVERAGE.md
npx wrangler dev  # the site with its server and an empty test database, at http://localhost:8787
```

`npm run dev` and `npm run preview` have no server. There the site falls back to demo accounts and shops in your browser.

## Put it online

The site must be **built** first. Publishing the source folder as it is will show a blank page.

- **Cloudflare (runs sparefixer.com):** Cloudflare Workers builds and publishes every push to `main` by itself. Settings are in `wrangler.jsonc`. The database is made by Cloudflare on the first publish and stays when you publish again.
- **GitHub Pages (a second copy):** in the repository's Settings, Pages, Source is **GitHub Actions**, and `.github/workflows/pages.yml` publishes every push to `main`.
- **Vercel:** import the repository. `vercel.json` has the settings.

Location only works on HTTPS or on localhost.

Going back to a version from before the server needs an extra step: Cloudflare refuses a publish that drops the database class, to protect the data.

## The admin (today's website)

Open `/admin` on sparefixer.com. The first time, it asks for the setup code and lets you choose your email and password. The code works once and is not in this project, only its fingerprint in `worker/setup.js`. Forgot the password? Press “Forgot password?” and get a code by email or WhatsApp once their keys are in Cloudflare ([docs/LOGIN-AND-CODES.md](docs/LOGIN-AND-CODES.md)), or use your recovery code: make one in Admin, Website settings, and keep it somewhere safe. It works once. Shop owners have the same, and the admin can give them a new password under Users. Without any of these, add a Cloudflare secret named `SETUP_CODE` (16 characters or more, your own choice): `/admin` then asks for that code once and sets up the admin again. Shops and accounts stay.

- Admin, Database: every total on one page, each one a link to its list. Admin, Sales: sales and money per day, week, month and year, by category and by seller. Test orders are left out unless you tick them.
- Admin, Users: customers, shop owners and admins. Search, open the details (orders and saved addresses), edit, deactivate. Shop owners sign in at `/sell`. Passwords are never shown.
- Admin, Mechanics and Admin, Shops: add, edit, move on the map, set “not available”, deactivate or remove. Customers see the change at once.
- Admin, Delivery boys: name, number, places and whether they are free. Choose one on an order and the customer sees the name and number.
- Signed in as admin, every shop in the lists and on the map also has a Remove button, public map listings included. Those can be put back from Admin, Shops.
- **Alerts on your phone.** Press “Turn on alerts” on the Overview page, on each phone or computer that should ring. A new order then shows up at once, also while the site is closed. Shops have the same button on their dashboard, and customers after an order and under Notifications. Nothing has to be set up and it costs nothing. On an iPhone, first add Sparefixer to the Home Screen and open it from there. Signing out ends the alerts on that device.
- Admin, Activity: who changed what. Admin, Import and export: download a backup.

Backup, putting data back, rebuilding the site from nothing, and the automatic checks: `docs/RUNNING.md`.

## Selling (today's website)

**Every part can be ordered.** Buy now and Add to cart are on every part that fits the customer's vehicle.

- **No shop has listed it:** the order comes to you without a price. Admin, Orders: ask a shop for its price, call the customer, press **Set price and accept**. You can note which shop it comes from; only you see that. The customer gets a message with the price and the total, and can still cancel. These orders are paid in cash. The MRP is shown as “printed MRP”, never as the price.
- **A shop has it with a price and a stock count:** it is bought at that price, and the shop gets the order. The cheapest shop comes first.
- **The makers' lists have no number for the vehicle:** the kind of part, for example “Brake pads for your e-tron”, is ordered in the same way. Find the right number for the vehicle before you confirm the price.
- **Every shop that has it is sold out:** Notify me.

To sell parts yourself at a fixed price:

1. Admin, **Our stock**. Fill in the address and phone number once. They are printed on every invoice.
2. Give parts a price and a stock count, in one of three ways:
   - **Use the printed MRP as price:** 575 of the 1,068 parts have an MRP in the maker's list. Type how many per cent below it you sell and how many pieces of each you have, and press Put on sale. A search or a category narrows it down. Only do this for parts you can really supply: some lists are from an earlier year.
   - **One by one** in the list below. The same boxes change a price or stock later.
   - **Price list:** Download price list, type price and stock in Excel, save as CSV, Upload filled list. Empty rows are skipped, wrong ones are named.
3. Admin, Website settings: delivery charge, delivery days and return days. “Before you open” there shows what is still missing.

Other shops: Admin, **Add shop**, then their owner uses Seller dashboard, **Add parts**. Each shop says whether it delivers, whether parts can be picked up, and how long a delivery takes. “Buy now” takes the shop with the lowest price; the others are on the part's page, each with its own button.

**Orders.** They arrive in Admin, Orders, and in the shop's own Orders page, with the customer's vehicle, a photo of it and a photo of the old part. Press Accept, Decline or Cancel: each works at once, without a question, puts the stock back and tells the customer. Then move it along: Processing, Ready for dispatch, Out for delivery, Delivered. For a courier you can add the courier, tracking number and link, and the customer sees them. An order that is picked up has “Ready for pickup” instead. The invoice is there as soon as an order is confirmed, and saves as a PDF from its own page. It is a bill, not a GST tax invoice.

**Returns.** With a number in “Returns after delivery”, customers ask for a return on their order page. You accept or refuse it, press “I have the part back”, and pay back or send another one. Money that was paid online goes back through Razorpay. Cash is paid back by you, and you write how. Without a number, customers call the shop.

**Payments** (Admin, and Seller dashboard) lists every order with how it was paid, what is still to be collected and what went back.

**Test or real.** Admin, Website settings has the switch “The shop is open for real orders”. While it is off, every page says “Test mode”. Orders are saved and stock goes down either way.

**Online payment.** In Cloudflare open the Worker that runs sparefixer.com, then Settings, Variables and Secrets, and add two **Secrets** from your Razorpay dashboard: `RAZORPAY_KEY_ID` and `RAZORPAY_KEY_SECRET`. UPI, cards and net banking then show at checkout.

- Test keys (`rzp_test_…`) work only while the shop is in test mode. Live keys work only when the shop is open **and** a variable `RAZORPAY_LIVE_APPROVED` is `yes`. So test money never buys a real part, and a test order never takes real money.
- Optional: in Razorpay add a webhook to `https://sparefixer.com/api/razorpay` for `payment.captured`, `payment.failed` and `refund.processed`, and save its secret as `RAZORPAY_WEBHOOK_SECRET`. Without it the site asks Razorpay itself when the customer comes back, and after 15 minutes.
- An order nobody paid for is closed after 15 minutes and its parts are on sale again. Refunds are sent to Razorpay, and called “paid back” only once Razorpay says so.

## Sign-in with a code by SMS (today's website)

The language (English, Tamil or Hindi) is chosen in this window, in the menu, at the foot of every page and in the profile, and is kept in the account.

The sign-in window (`src/components/LoginDialog.jsx`, the code form is `Otp.jsx`) asks who you are: customer, seller or admin. Until an SMS service is connected, a customer's code is shown on their own screen, the account opens only on that device, and orders are marked “number not checked”. Sellers use email and password. To send real codes:

1. Make an account at [StartMessaging](https://startmessaging.com), add money and create an API key.
2. In Cloudflare open the Worker that runs sparefixer.com, then Settings, Variables and Secrets, and add a **Secret** named `SMS_KEY` with that key. Never put the key in this project.

That is all: customers can then sign in on every device, and sellers can use the mobile number on their account. The admin signs in with the password, or with a code to the registered mobile number (at most 5 a day) and can then set a new password. Another service can be used by changing `sms` in `worker/codes.js`. A code works for 5 minutes and has 3 tries, counted on the server. A new code or a refresh keeps the count. A number gets at most 4 codes in 30 minutes and one every 30 seconds, a visitor 10 an hour, and the whole site 300 a day.

## Where things are

| To change | Open |
|---|---|
| Logo | `src/data/logo.js` (shapes), icons in `public/images/icons/` |
| Colours, spacing, type | `src/styles/app.css` (the values are at the top) |
| Header, menu, footer | `src/components/Layout.jsx` |
| Homepage | `src/pages/Home.jsx` |
| Product card, price and fit wording | `src/components/ProductCard.jsx` |
| Fit and price rules | `src/services/fitment.js` |
| Delivery area (PIN codes) | `src/data/delivery.js` |
| Cart, wishlist, compare | `src/pages/Shopping.jsx` |
| “Add to cart” and “Buy now” | `src/components/BuyButtons.jsx` |
| Address, summary, payment, confirmation | `src/pages/Checkout.jsx`, the address form in `src/components/AddressForm.jsx` |
| My orders, tracking, cancel, return, refund | `src/pages/Orders.jsx` |
| What may be ordered, and what happens to an order | `src/services/desk.js` and `orders.js`, on the server through `worker/orders.js`, without a server through `demo.js` |
| Razorpay | `worker/pay.js` |
| Orders for shops and the admin | `src/components/OrderWork.jsx` |
| Search | `src/services/search.js` |
| Distance, GPS, map listings | `src/services/location.js` |
| Policy and FAQ | `src/pages/Info.jsx` |
| Phone number, email and customer service page | `src/data/contact.js`, `src/pages/Support.jsx` |
| Tamil and Hindi | `src/i18n/ta.json` and `hi.json`: the English sentence, then its translation. `src/i18n/index.js` explains the signs. A sentence that is missing there stays English |
| The two photos of an order, and when a photo is refused | `src/components/OrderPhoto.jsx`, `src/services/photoCheck.js` |
| The place window at checkout, GPS and the pin | `src/components/LocationDialog.jsx`, `SpotPicker.jsx`, `src/services/location.js` |
| Database, users, delivery boys and sales in the admin | `src/pages/AdminData.jsx`, the sums in `src/services/sales.js` |
| Categories, shop types, services | `src/data/categories.js` |
| Part details: what it does, signs of wear, what to match, which vehicles use it | `src/data/partTypes.js` |
| Shops and Mechanics lists, and the map page | `src/components/ShopFinder.jsx` |
| Page addresses | `src/App.jsx` |
| Pages that need the marketplace server | `src/live/` |
| The marketplace server | `backend/src/`, see [docs/AUDIT.md](docs/AUDIT.md) |
| Order emails | `backend/src/services/emails.ts` |
| Tables and security rules | `supabase/migrations/` (add a new file, never change an old one) |
| What the server accepts, and who may do what | `worker/rules.js` (covered by `npm test`) |
| The server itself | `worker/index.js` |
| Everything that is saved | `src/services/storage.js` and `src/context/Store.jsx` |
| What a page may load from other sites (security headers) | `tools/after-build.mjs` |
| Price dates, history and price lists on the internet | `worker/supply.js`, `src/services/prices.js` (order and age), `src/pages/Supply.jsx` |
| Part requests and the shops’ answers | `worker/wants.js`, `src/pages/Wants.jsx` |
| Alerts on a device | `worker/push.js`, `src/services/alerts.js`, `public/sw.js` |
| Title, text and picture of a shared link | `src/services/head.js` (the words), `tools/after-build.mjs` (writes them down), `worker/page.js` (puts them into the page) |
| Backup, log filter, nightly payment check | `worker/backup.js`, `log.js`, `money.js`, see `docs/RUNNING.md` |

## The data files in `public/data`

- `vehicles.json`: type, then make, then models. `g` lists generations as `[name, first year, last year, photo, 1 if cut out]`. `v` lists engine options. `x` lists exact variants from maker records. `un` means the years are unchecked.
- `parts.json`: every part number, each with a link to the maker’s list it was taken from (Bosch, SKF, HifloFiltro, PowerZone, NGK and Maruti Suzuki). Each rule has `k` (`type|make|model`), `d` (the maker’s wording), `y0` and `y1` (years), `fuel` and `engine` where the list gives them, and `ok: 1` only when the maker names the exact variant. `img` is the maker's own small photo, when we hold one.
- `places/`, `osm-shops.json`, `towns.json`: public listings and town names for the Tamil Nadu region. Sources and licences are in `public/data/NOTICE.txt`.

`like` in `vehicles.json` borrows the photo of a close relative for a model that has none. The page says so.

## Look

A garage at night: dark steel, one lamp overhead, orange paint only on the main button. Every colour, shadow and light is a variable at the top of `src/styles/app.css`, once for dark (the default) and once for light. The sun or moon button in the header switches between them.

## 3D

Every kind of part is also a real 3D model. It is drawn by three.js, which is downloaded only when someone points at a card, opens a part or reaches the see-through car. With data saver on, or on a device without 3D, the pictures stay and everything still works.

- `src/services/stage3d.js`: one part on a turntable, lit like its picture. `src/components/Turntable.jsx` uses it on part and product pages, `src/services/lean.js` on cards.
- `src/services/car3d.js` and `src/components/SeeThrough.jsx`: the see-through car and bike on the homepage. `src/data/seeThrough.js` lists the parts beside them.
- `src/services/glide.js`: the pressed picture grows into the next page.

## Pictures

- `public/images/hero/`: the homepage garage, the small parts shop and the town map, drawn in 3D. `l/` and `s/` hold the 36 steps of the moving wheel, for large and small screens. `src/data/hero.js` says where each label sits in each step.
- `public/images/photos/`: real photos of parts and vehicle types, listed in `src/data/photos.js` with the photographer, the source and the licence. Where a part has one, it is shown in place of our 3D picture. The site names the photographers under the picture and on the About page, because their licences ask for it.
- `public/images/parts/`: our own 3D pictures of each kind of part that has no photo yet, and the exploded wheel on the homepage. They show a **typical** part and the site says so. They are not photographs of a numbered part.
- `public/images/small/`: a copy of every picture in `parts/` and `photos/`, 480 px wide, which phones load. A new picture needs one with the same name. `npm test` tells you when it is missing.
- `public/images/share/`: the picture a chat shows with a link to a part, 800 x 420, JPEG, named like the picture of that part. A part without one shows `icons/share.jpg`.
- `public/images/models/`: the 3D models, one for each picture in `parts/` with the same name, plus the see-through car and bike. The car and bike are typical ones, not a real make.
- `public/images/products/`: the makers' small catalogue photos, shown second on a product page.
- `public/images/brands/`: maker logos. To add one, save `<name-in-lower-case>.png` there and add the name to `LOGOS` in `src/data/types.js`.

## What is real and what is a demo, without the marketplace server

Real: part numbers, printed MRPs, maker fitment wording, public shop listings, distances, search, filters. On sparefixer.com also the shops, parts and photos that owners add, their accounts and passwords, customer accounts, carts, orders, stock, reviews, messages, reports, and everything the admin changes.
A copy without a server (`npm run dev`, GitHub Pages, Vercel) keeps all of that in one browser and says that it is a demo.

Delivery partners with live tracking, bookings, coupons, returns online, GST invoices and payouts to sellers need the marketplace server: [docs/DEPLOY.md](docs/DEPLOY.md).

## Outside services

OpenStreetMap tiles and Nominatim, Overpass, and the OSRM demo router are free shared services with usage limits. They suit a preview. Choose a paid or self-hosted provider before heavy traffic.
