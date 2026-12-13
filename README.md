# Deployment on Vercel

Run npm run build with Node 22.16+ to generate dist/ including clean HTML routes, sitemap and robots. Vercel uses vercel.json. The static deployment uses direct map lookup, with no provider secrets. Products, checkout, seller accounts and bookings are local demos. Before enabling live indexing, replace the demo data, wire order processing and update the preview banner. Run npm test to check the optional Node server.

# Sparefixer mechanic and parts locator

The public locator opens under **Workshops** at `/#/workshops`. It uses the supplied storefront, page router, workshop booking flow and bundled Leaflet. The storefront and admin data model are the ones in the original project. The interactive locator reads actual map-provider responses. Booking demo cards below it are separate from search results.

## Open the fixed map

Extract the whole ZIP, keep the `assets` folder alongside `index.html`, open `index.html` and choose **Workshops**. The locator also runs on static web hosting, including a subdirectory. Browser GPS on a phone works most reliably on HTTPS. You can search for an area or move the map if the browser declines location permission.

Opening **Workshops** asks for browser location access and starts discovery on the first fix. Results and pins appear automatically. Dragging the map searches the new centre after the pan settles. The city and PIN field is optional.

The map handles unavailable streets and unavailable listings independently. Static mode contacts the map providers directly. Normal deployments use the same-origin API, provider budgets and any configured private Google key. Static mode's request limits apply per tab; use the Node server for a public storefront.

**Live directory.** The public build excludes bulk shop records. Nearby shops require an available Overpass provider. The regional road and place-name fallbacks remain available.

A transient directory failure automatically retries after 30 seconds, with an increasing delay capped at three minutes, while the locator is open. Reconnecting the network also retries an unsuccessful lookup. Driving routes still require a reachable router. See `assets/places/NOTICE.txt` for the Overture source and license.

When street tiles fail, the locator attempts its configured alternate map and draws locally bundled Tamil Nadu roads at neighbourhood and district zoom levels. Saved place names and some PIN codes also work when area search fails. Worldwide live searches still use the selected providers. The offline road layer provides orientation; driving routes require a reachable router. A client must have access to the extracted files or static host to load the saved map cells.

## Run locally

Install **Node.js 22.16 or later**. Extract the ZIP, open a terminal in the `sparefixer` folder and run:

```sh
npm start
```

Open **http://localhost:8080/#/workshops** on that computer and allow location when prompted. The Node server serves both the site and its same-origin API. Opening the HTML directly uses the standalone locator. Run Node to use server-side caching, shared limits, custom providers or optional Google Places. There are no runtime npm packages to install. Leaflet and its license are in `assets/vendor/leaflet/`; JavaScript for the map loads on first entry.

Local development uses Private.coffee Overpass, OSM raster tiles, Nominatim and the FOSSGIS OSRM car routing demo. These shared services can throttle requests or go offline. For a mobile device, use the public HTTPS deployment or a trusted HTTPS endpoint on your LAN. Plain HTTP at a LAN IP does not provide a secure geolocation context.

## Deploy with HTTPS

1. Install Node and Caddy on the server. Point your domain's DNS to it and make TCP 80 and 443 available to Caddy.
2. Copy `.env.example` to `.env`. Set `NODE_ENV=production`, your real `PROVIDER_CONTACT` and the five provider settings below. Keep `HOST=127.0.0.1` and `PORT=8080` when using the supplied Caddy configuration. The server checks required settings at startup.
3. Start `npm start` from the project directory. Configure your hosting service or process manager to run that same command on restart. On a managed Node host, use its assigned port and bind address, and enable its HTTPS ingress.
4. Put the supplied Caddyfile in Caddy's configuration. Replace `{$SPAREFIXER_DOMAIN}` with your actual domain, or set that environment variable for Caddy. Validate with `caddy validate --config /etc/caddy/Caddyfile` and reload Caddy. Caddy obtains and renews certificates and redirects HTTP to HTTPS. When this loopback proxy is the only client reaching Node, set `TRUST_LOOPBACK_PROXY=true` to rate-limit by client IP.
5. Open `https://YOUR-DOMAIN/#/workshops` directly on a phone. Check the prompt, blue dot and shop search, then navigate away. No account or admin access is required.

**Direct TLS alternative.** Supply both `TLS_CERT_FILE` (full certificate chain) and `TLS_KEY_FILE` (private key) from a trusted certificate issuer. Set `HOST` and `PORT` for the public HTTPS listener and restart Node after certificate renewal. Configure your ingress/redirect accordingly. Keep certificates outside the application's public assets.

### Provider configuration

| Variable | Meaning |
| --- | --- |
| OVERPASS_URL | Full Overpass interpreter endpoint serving your market. Use a hosted instance with appropriate capacity/terms, or your own instance populated with a regional OSM extract and replication updates. |
| GEOCODER_URL | Nominatim-compatible search endpoint, including the search path. The app submits a city, area or PIN code only after pressing Search. |
| OSRM_URL | Base URL of a driving-profile OSRM service. The backend appends `/route/v1/driving/…`. Service coverage must include your operating region. |
| TILE_URL | Public HTTPS XYZ raster tile template with `{z}`, `{x}`, `{y}` and street coverage through the intended zoom range. The browser loads tiles directly and respects HTTP caching. |
| TILE_CREDIT | Provider-required attribution text or trusted HTML. OSM attribution is added separately and stays visible on the map. |
| PROVIDER_CONTACT | Real operator email or contact URL included in backend provider requests. |
| FALLBACK_MAP_STYLE | Optional HTTPS OpenFreeMap-compatible street style for failure of the primary raster tiles. Local and static mode use OpenFreeMap. Production uses the configured URL and its appropriate attribution; the bundled vector adapter credits OpenFreeMap, OpenMapTiles and OSM. |
| DARK_TILE_URL, DARK_TILE_CREDIT | Optional dark raster tiles and associated attribution. With one tile style the dark toggle recolours the base tiles locally. |
| GOOGLE_PLACES_API_KEY | Optional server-only Places API (New) key. The default OSM locator requires no Google credentials. |

Choose providers licensed for your traffic and commercial use. A public tile URL may use an origin-restricted **publishable** token when the provider permits it. Private keys belong on the server. Map and directory services can have different geographic coverage. The app never inserts substitute businesses when a provider has no data or fails.

Provider policies and deployment references: [OSM tiles](https://operations.osmfoundation.org/policies/tiles/), [Nominatim](https://operations.osmfoundation.org/policies/nominatim/), [Overpass instances](https://wiki.openstreetmap.org/wiki/Overpass_API#Public_Overpass_API_instances), [OSRM](https://project-osrm.org/docs/v5.24.0/api/), [Caddy HTTPS](https://caddyserver.com/docs/automatic-https).

### Optional Google coverage and ratings

Enable Places API (New) in a billing-enabled Google Cloud project. Restrict the key to that API and the backend's egress IP, set project quotas, add your publicly accessible Terms of Use and Privacy Policy as required by Google, set the environment variable and restart. **More listings from Google Maps** then appears after choosing a search area. It runs a separate on-demand search for repair, auto parts and tyre shops and displays up to 20 matches. Its dedicated list shows provider-supplied ratings, phone and hours when available, with Google attribution and a link to the listing. The backend neither caches these results nor sends the key to the browser. The supplied Google Maps attribution asset belongs to Google. [Places policies](https://developers.google.com/maps/documentation/places/web-service/policies) · [Nearby Search](https://developers.google.com/maps/documentation/places/web-service/nearby-search)

## Location permissions and embedding

Opening Workshops starts a browser location watch. The browser controls consent and chooses the available location sources, which may include GPS, Wi-Fi or network estimates. The blue circle shows the device-reported horizontal accuracy. **Locate me** restores a device-centred search. **Stop using GPS** clears the fix and accuracy ring. Leaving Workshops or unloading the page clears the watch, outstanding requests, routes and map state.

For a blocked permission use the site controls near the browser address bar, allow Location and tap **Locate me**. On phones also check the operating system's Location Services and browser permission. Desktop position accuracy depends on the device. A denied, unavailable or timed-out fix leaves area search and map panning available.

The app sends the HTTP header `Permissions-Policy: geolocation=(self)`. Same-origin frames can use `allow="geolocation"`. For a cross-origin embed, the **parent** must delegate the locator origin in its own response header and iframe. For example, with your actual locator hostname:

```http
Permissions-Policy: geolocation=(self "https://locator.example.com")
```

```html
<iframe src="https://locator.example.com/#/workshops"
        allow="geolocation" title="Sparefixer nearby shops"></iframe>
```

Use HTTPS for the parent and child. Ancestor restrictions and opaque sandbox origins can prevent location access. The locator offers a standalone link in an iframe. Browser permission still belongs to the visitor. [Browser geolocation](https://developer.mozilla.org/en-US/docs/Web/API/Geolocation/watchPosition)

## Search, routing and privacy

- Searches start at 5 km. Radius choices are 1, 5, 10, 25 and 50 km. A blue dot always represents a device fix. A manual area supplies a search centre only. Distance labels identify their origin. With GPS enabled, distances still use the device position when searching another area.
- OSM tags and explicit business names determine categories. Nodes, ways and relations are supported. Duplicate OSM IDs and close same-name records with compatible contact/address data are merged. Missing shop names display as unnamed listings. Available data determines whether contact and hours appear.
- GPS movement updates the dot and accuracy circle on every fix. Directory refreshes require movement of 400–1,200 m depending on radius, at most once per 18 seconds in follow mode. Manually choosing an area keeps it selected until **Locate me**. The search centre sent for OSM discovery is rounded to 0.01°. A padded bounding box and exact client-side radius check prevent omissions near cell edges.
- With GPS available, selecting a shop requests an OSRM driving route. Road distance and estimated driving time are separate from straight-line distance. External directions also work without sharing GPS with Sparefixer. **Share location** shares the shop's OSM link, not the visitor's position.
- The backend caches mapped business candidates for five minutes and manually submitted place searches for one hour, in RAM only. It coalesces concurrent identical requests and bounds cache size. It does not cache driving routes or write location histories. Map tiles are fetched directly from the configured provider. A route request sends its origin and destination to the routing provider; optional Google searches send the chosen area to Google.
- The server uses per-client request budgets plus per-provider intervals, timeouts, cancellation and provider cooldowns. Browser requests cancel superseded work and retry short rate limits once. Reverse proxies and infrastructure should exclude request bodies, provider URLs and precise coordinates from logs. The included Caddyfile does not enable access logging.
- Deploy a single Node process with the supplied in-memory limiter, or use a shared rate limiter/cache for a multi-instance deployment. Confirm contracted upstream capacity for the largest 50 km radius. Live listings reflect the current provider response and cache window. The dated regional fallback is explicitly labelled; availability of staff, emergency dispatch and live tyre/battery inventory are not tracked.

## Test

```sh
npm test
```

The Node tests cover category parsing, deduplication, coordinate validation, query syntax, incomplete provider responses, duplicate in-flight requests, cancellation, throttling, optional Places configuration and OSRM responses.

For reproducible desktop and mobile browser checks, install Python 3, the Python `playwright` package and Chromium. Run from this folder:

```sh
python -m pip install playwright
python -m playwright install chromium
python tests/browser.py
```

Set `CHROMIUM` to an existing browser executable when using a system installation. Browser tests use controlled locations and isolated network fixtures; none of these records are in the application. The suite covers GPS consent states, movement, area/PIN search, errors, route retries and external navigation, clustering, filtering, embedded permissions, both layouts, and teardown.

Run `python tests/outage.py` to test the automatic opening flow at a simulated Kovilpatti GPS position using an extracted file and a static site hosted in a subdirectory with all external providers blocked. It verifies actual bundled shop listings, main roads, filtering, area search and recovery UI. Test coordinates are used only in the test program.

For a single live check with current providers and a running app, execute:

```sh
node tests/live.mjs Chennai
```

The check geocodes the city, queries businesses, filters to the actual radius and requests a driving route to the nearest result. Set `TEST_APP_URL` to test a deployed origin. Provider data and travel estimates change. For release testing, also open the HTTPS site in Safari on an iPhone and Chrome on Android, allow/deny GPS, move or change location, and verify external navigation using the installed navigation app.

## Source layout

| Path | Role |
| --- | --- |
| index.html, mechanics.css, mechanics.js | Existing Workshops route, responsive locator, GPS lifecycle, marker clustering, list/detail sheet and navigation. |
| assets/locator-osm.js, server/businesses.mjs | Shared Overpass query generation, OSM tag mapping and deduplication. |
| assets/locator-standalone.js, assets/locator-basemap.js | Direct browser provider requests and independent map recovery. |
| assets/region/, tools/region.py | Dated regional OSM fallback, attribution, and reproducible extraction tool. |
| server/providers.mjs | Provider clients, validation, cache, cancellation and rate limiting. |
| server/start.mjs | Same-origin static server and map API; optional TLS. |
| script.js, style.css, assets/ | Supplied storefront, catalog, admin flows, branding and bundled assets. |
| tests/ | Provider unit tests, browser flows and optional live smoke check. |


## SEO

Clean URLs, per-page metadata, JSON-LD, sitemap, robots.txt and a Merchant Center feed are served by `server/seo.mjs`. Settings live in `seo.config.json`; the catalogue ships in `"demo"` mode (product/shop/seller pages are noindex until you set `"live"` with real data). See `docs/seo/` for the report, keyword notes and the 30-day content plan. `npm test` runs the SEO tests.
