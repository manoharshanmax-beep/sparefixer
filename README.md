# Sparefixer

Frontend for sparefixer.com: find spare parts by vehicle, compare them, find shops and mechanics nearby, and run a shop. Built with React and Vite, with a small server in `worker/` that keeps shops, parts, photos and accounts. Orders and payments are still a demo kept in the visitor's own browser, and so are customer accounts until codes by SMS are switched on.

## Run it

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

## The admin

Open `/admin` on sparefixer.com. The first time, it asks for the setup code and lets you choose your email and password. The code works once and is not in this project, only its fingerprint in `worker/setup.js`. Forgot the password? Press “Forgot password?” and use the code sent to your registered phone. Without SMS, add a Cloudflare secret named `SETUP_CODE` (16 characters or more, your own choice): `/admin` then asks for that code once and sets up the admin again. Shops and accounts stay.

- Admin, Accounts: add, edit, block or remove shop owners and other admins. They sign in at `/sell`.
- Admin, Shops: add, edit, hide or remove any shop, and open its parts and prices. Signed in as admin, every shop in the lists and on the map also has a Remove button, public map listings included. Those can be put back from Admin, Shops.
- Admin, Activity: who changed what. Admin, Import and export: download a backup.

## Sign-in with a code by SMS

The sign-in window (`src/components/LoginDialog.jsx`, the code form is `Otp.jsx`) asks who you are: customer, seller or admin. Until an SMS service is connected, customers get a demo code on the screen and sellers use email and password. To send real codes:

1. Make an account at [StartMessaging](https://startmessaging.com), add money and create an API key.
2. In Cloudflare open the Worker that runs sparefixer.com, then Settings, Variables and Secrets, and add a **Secret** named `SMS_KEY` with that key. Never put the key in this project.

That is all: customers then have real accounts, and sellers can use the mobile number on their account. The admin signs in with the password, or with a code to the registered mobile number (at most 5 a day) and can then set a new password. Another service can be used by changing the one `fetch` in `sendCode` in `worker/index.js`. A number gets at most 4 codes in 30 minutes, a visitor 10 an hour, and the whole site 300 a day.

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
| Cart and checkout | `src/pages/Shopping.jsx` |
| Order steps and phone-confirmed prices | `src/services/orders.js`, shown in Admin, Orders |
| Search | `src/services/search.js` |
| Distance, GPS, map listings | `src/services/location.js` |
| Policy, FAQ, contact text | `src/pages/Info.jsx` |
| Categories, shop types, services | `src/data/categories.js` |
| Part details: what it does, signs of wear, what to match, which vehicles use it | `src/data/partTypes.js` |
| Shops and Mechanics lists, and the map page | `src/components/ShopFinder.jsx` |
| Page addresses | `src/App.jsx` |
| What the server accepts, and who may do what | `worker/rules.js` (covered by `npm test`) |
| The server itself | `worker/index.js` |
| Everything that is saved | `src/services/storage.js` and `src/context/Store.jsx` |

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
- `public/images/parts/`: our own 3D pictures of each kind of part, the exploded wheel on the homepage, and six vehicle types. They show a **typical** part and the site says so. They are not photographs of a numbered part.
- `public/images/models/`: the 3D models, one for each picture in `parts/` with the same name, plus the see-through car and bike. The car and bike are typical ones, not a real make.
- `public/images/products/`: the makers' small catalogue photos, shown second on a product page.
- `public/images/brands/`: maker logos. To add one, save `<name-in-lower-case>.png` there and add the name to `LOGOS` in `src/data/types.js`.

## What is real and what is a demo

Real: part numbers, printed MRPs, maker fitment wording, public shop listings, distances, search, filters. On sparefixer.com also the shops, parts and photos that owners add, their accounts and passwords, reports, and everything the admin changes.
Demo, inside one browser only: customer accounts, orders, payments, reviews and notifications.

To make orders real, save them in `worker/index.js` too, and check prices, stock and totals there.

## Outside services

OpenStreetMap tiles and Nominatim, Overpass, and the OSRM demo router are free shared services with usage limits. They suit a preview. Choose a paid or self-hosted provider before heavy traffic.
