# SpareFixer SEO report (December 2026)

## 1. Audit findings (from the source code; the live site blocked automated fetching, so it was not audited directly)

| # | Finding | Severity | Status |
|---|---------|----------|--------|
| 1 | All pages used hash URLs (`/#/shop`). Search engines ignore the fragment, so the whole site was one URL. | Critical | Fixed: clean paths served by the Node server; hash mode kept as fallback for static hosting/file://; old `#/` links redirect client-side. |
| 2 | One static `<title>`/description for every page; description made unverifiable claims (verified sellers, fast delivery). | High | Fixed: unique title/description per route (`seo-shared.js`), unverifiable claims removed. |
| 3 | No canonical, hreflang, Open Graph, Twitter tags, JSON-LD, sitemap or robots.txt. | High | Fixed (server-rendered into the HTML head). |
| 4 | Products, categories and articles were buttons/divs with click handlers, not links. | High | Fixed: real `<a href>` on product names, category tiles, article titles. |
| 5 | Product pages had no URL at all (modal only). | High | Fixed: `/product/<brand-name>-<id>`; opening a card updates the URL, closing restores the list. Direct loads and wrong slugs (301 to canonical) work. |
| 6 | Unknown URLs returned the app shell with 200. | Medium | Fixed: real 404 + noindex. |
| 7 | Google Fonts via CSS `@import` and ~76 KB of map CSS loaded on every page. | Medium | Fixed: font in `<head>`, map CSS loaded only when the locator opens. |
| 8 | No compression in the Node server, short asset caching. | Medium | Fixed: brotli/gzip with ETags, 7-day asset cache. |
| 9 | Heading levels jumped (h1 -> h4) on product/category cards. | Low | Fixed (h3, styled identically). |
| 10 | Demo data: sample prices, 12 sample reviews, 10 fictional sellers, placeholder phone/email, About-page claims (founded 2021, 8 cities, same-day dispatch). | Critical for indexing | Mitigated: `catalog: "demo"` keeps product/shop/seller pages `noindex`, out of the sitemap, with no Product schema and no feed. **You must replace these before going live.** |
| 11 | 112 SVGs carry ~866 KB of embedded C2PA content-credential metadata. | Low | Not changed (it is provenance data; strip only if you decide to). |
| 12 | Product art is SVG. Social previews need raster; Merchant Center does not accept SVG as far as I know (verify in Merchant Center help). | Medium | OG image generated as PNG; feed skips products without a raster `image`. |

Not measured: Core Web Vitals. No real browser or Lighthouse was available. Run PageSpeed Insights on the deployed site and use field data from Search Console.

## 2. What was implemented

- `seo.config.json` - site URL, catalog mode, organization details, GA4 ID, Search Console/Bing verification, Merchant settings. Empty values are omitted.
- `seo-shared.js` - slugs, titles, descriptions, robots rules (browser + server share it so client navigation updates title/canonical/description consistently).
- `server/seo.mjs` - head tags, JSON-LD (Organization, WebSite, BreadcrumbList, Article; Product + CollectionPage only when live), crawler fallback content, sitemap, robots.txt, Merchant feed.
- `server/start.mjs` - routing, redirects, 404, compression, caching, www -> apex in production.
- `data.js` - the demo catalogue moved out of `script.js` unchanged so server and browser read one source.
- `script.js`, `mechanics.js`, `assets/*.js`, `index.html`, `style.css` - path routing, anchors, lazy map CSS, asset base path.
- `tests/seo.test.mjs` - 14 integration tests, run in demo and live mode (`npm test`).

Rendering approach: the server sends a per-route `<head>` plus a visually hidden text/link version of the page; the app then renders the real page and removes the fallback. Googlebot runs JavaScript, and non-JS crawlers (many social and AI crawlers) still get titles, text and links. This is lighter than a React SSR rewrite and preserves the design. If you later add a real product database, product pages should be rendered from it server-side (the module already reads from `data.js`; swap that for an API/DB query).

## 3. Switching to live

1. Replace `data.js` content with real products (real prices, stock, part numbers, **raster photos in `image`**, GTIN where available).
2. Remove sample reviews/sellers; fill `organization` in `seo.config.json` with the real phone, email, social profiles.
3. Set `"catalog": "live"` and restart. Product schema, shop/category indexing, sitemap entries and the feed turn on.
4. Ratings stay off unless you set `"schema": {"emitRatings": true}`, and only do that with genuine collected reviews.

## 4. Manual tasks (cannot be done in code)

- Set `SITE_URL`, deploy behind HTTPS, point `www` to the apex (Caddyfile updated).
- Google Search Console: add the property, put the verification code in `seo.config.json`, submit `https://sparefixer.com/sitemap.xml`, inspect key URLs.
- Google Analytics 4: create a property, put the `G-` ID in config. Add a consent notice if you serve EU traffic; for India review DPDP Act obligations.
- Bing Webmaster Tools (can import from Search Console).
- Google Business Profile: only if you have a staffed physical location; do not create one for a marketplace without an address.
- Merchant Center: verify and claim the domain; configure shipping, returns and tax in the account; publish returns/shipping/privacy/contact pages and fill `returnPolicyUrl`/`shippingPolicyUrl`; add the feed URL once live.
- Real product photography, real About/contact details, real seller onboarding.
- Backlinks: earn them legitimately (manufacturer and supplier listings, local business directories, genuine press/partners). None were generated.
- Validate with Google's Rich Results Test and URL Inspection after deploy.
