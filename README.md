# Sparefixer

Frontend for sparefixer.com: find spare parts by vehicle, compare them, find shops and mechanics nearby, and run a shop. Built with React and Vite. There is no server. Accounts, orders and shops are demonstrations kept in the visitor's own browser.

## Run it

You need [Node.js](https://nodejs.org) 22 or newer. Open a terminal in this folder:

```bash
npm install
npm run dev       # work on it at http://localhost:5173
npm test          # checks fit, price, search and import rules
npm run build     # makes the finished site in dist/
npm run preview   # opens the finished site at http://localhost:4173
npm run coverage  # rewrites COVERAGE.md
```

## Put it online

The site must be **built** first. Publishing the source folder as it is will show a blank page.

- **Cloudflare (runs sparefixer.com):** Cloudflare Workers builds and publishes every push to `main` by itself. Settings are in `wrangler.jsonc`.
- **GitHub Pages (a second copy):** in the repository's Settings, Pages, Source is **GitHub Actions**, and `.github/workflows/pages.yml` publishes every push to `main`.
- **Vercel:** import the repository. `vercel.json` has the settings.

Location only works on HTTPS or on localhost.

## Where things are

| To change | Open |
|---|---|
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

Real: part numbers, printed MRPs, maker fitment wording, public shop listings, distances, search, filters.
Demo: accounts, orders, payments, seller stock, reviews and admin tools. They work, but only inside one browser. The seller and admin areas are **not protected**. Real access control needs a server.

## Adding the backend later

Pages never touch storage directly. Replace the functions in `src/services/storage.js` (`all`, `get`, `put`, `remove`, `savePhoto`) with calls to Supabase or your API, and replace `signIn` and `register` in `src/context/Store.jsx` with real authentication. Prices, stock and totals must then be checked on the server.

## Outside services

OpenStreetMap tiles and Nominatim, Overpass, and the OSRM demo router are free shared services with usage limits. They suit a preview. Choose a paid or self-hosted provider before heavy traffic.
