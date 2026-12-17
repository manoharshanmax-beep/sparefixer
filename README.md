## GitHub and Vercel

Run `npm run build` with Node 24 and tar installed. This restores the vehicle, brand and part images from the grouped media files in `media/` and builds the static storefront in `dist/`. Vercel serves this directory using the existing clean URLs. The static catalogue is read-only. The inherited SEO settings stay in demo mode.

Run `npm start` for the Node API and SQLite admin tools. The start, build and test commands automatically restore the original image paths. For direct use of index.html, run `npm run media` first. After changing a tar bundle, run `python3 tools/index-media.py` to refresh the image index used by GitHub Pages.

For the parts upgrade, start with [CATALOGUE.md](CATALOGUE.md). It supersedes the original catalogue and setup notes below.

# Sparefixer mechanic and parts locator

The public locator opens under **Workshops** at `/#/workshops`. It uses the supplied storefront, page router, workshop booking flow and bundled Leaflet. The storefront and admin data model are the ones in the original project. The interactive locator reads actual map-provider responses. Booking demo cards below it are separate from search results.

## Open the fixed map

Extract the whole ZIP, keep the `assets` folder alongside `index.html`, open `index.html` and choose **Workshops**. The locator also runs on static web hosting, including a subdirectory. Browser GPS on a phone works most reliably on HTTPS. You can search for an area or move the map if the browser declines location permission.

Opening **Workshops** asks for browser location access and starts discovery on the first fix. Results and pins appear automatically. Dragging the map searches the new centre after the pan settles. The city and PIN field is optional.

The map handles unavailable streets and unavailable listings independently. Static mode contacts the map providers directly. Normal deployments use the same-origin API, provider budgets and any configured private Google key. Static mode's request limits apply per tab; use the Node server for a public storefront.

**Tamil Nadu directory coverage.** The ZIP includes 5,805 automotive records from the 18 November 2026 Overture Maps Places release. It loads the relevant geographic cells as soon as GPS supplies the centre and merges the results with the live OSM directory, checking for nearby duplicate names. An empty OSM result leaves independently sourced Overture shops available. The detail card identifies the source and its date. The 29 November 2026 OSM fallback also supplies 303 records plus saved main roads and place names. Coverage varies by locality. Business hours, stock, and availability should be confirmed with the shop.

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
| OVERPASS_URL | Full Overpass interpreter endpoint serving your market. Use a hosted instance with appropriate capacity/terms, or your own instance populated with a regional OSM extract and replication updates. May list several endpoints separated by commas; they are tried in order if one is down or rate-limited. |
| GEOCODER_URL | Nominatim- or Photon-compatible search endpoint, including the search path (comma-separated list allowed, tried in order). The app submits text for an area lookup only after pressing Search. |
| OSRM_URL | Base URL of a driving-profile OSRM service (comma-separated list allowed, tried in order). The backend appends `/route/v1/driving/…`. Service coverage must include your operating region. |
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

## Map behaviour

Opening the map requests GPS and, without any typing or extra click, lists the mapped automobile businesses within 10 km: mechanics and workshops, spare parts, car and bike service, tyre and puncture, batteries, auto electricians, towing and roadside assistance. A cached or network fix paints results within moments while the precise GPS fix refines them; if high-accuracy GPS times out, the map retries once with approximate location.

- **Dynamic loading.** Panning, dragging or zooming out loads the visible area automatically, growing the radius to cover the view (up to 50 km). Live GPS movement refreshes results as you travel (throttled, see below). If a search finds nothing and you have not chosen the radius yourself, it widens step by step up to 50 km and says so.
- **One search box.** It understands problems and services ("flat tyre", "my bike won't start", "car breakdown", "need a mechanic", "battery replacement", "spare parts"), vehicle type ("bike", "car"), shop names among loaded shops, and places (city, area, PIN). A recognised problem filters immediately and ranks the most relevant kind first, then by distance. Searching is optional.
- **Filters.** Open now, Nearest (the 10 closest), Car, Bike, plus the category filters (Mechanics, Spare parts, Service, Tyres, Emergency, Batteries, Electrical).
- **Shop details.** Name, address, distance, phone, opening hours with an Open now / Closed now status, services, website, and ratings where a source provides them (ratings come only from the optional Google listings). Fields appear only when the source has verified data.
- **Quick actions.** Call and Directions; WhatsApp and Request help only when the listing has a WhatsApp tag or an Indian mobile number (never guessed). Request help opens WhatsApp (or the share sheet) with your problem and a location link; nothing is sent until you press send.
- **Emergency SOS.** Picks the nearest mechanic or towing service that is not known to be closed, honouring the problem or vehicle type already searched, and routes to it. If none is in range it widens to 50 km, then points to Google Maps, 112 and the NHAI highway helpline 1033.
- **If GPS is denied or unavailable.** The map explains why and offers Try GPS again, Search an area, or tapping the map to drop a location; shops then load automatically.
- **Resilience.** Marker clustering; overlapping API fallbacks (Overpass, Nominatim/Photon, OSRM each have a second provider); a five-minute server cache; and a short-lived on-device cache of the last six searched areas (about 1 km cells) that shows instantly on a revisit and keeps the map useful if providers are down. The on-device cache holds shop data and rounded coordinates in the browser's local storage for up to 24 hours and is cleared by **Stop using GPS**.
- **Limits worth knowing.** Results are only as complete as OpenStreetMap and Overture. Open now uses the OSM `opening_hours` tag in the device's time zone and treats unsupported or missing hours as unknown, never as open. Staff availability and dispatch are not tracked, so SOS suggests calling to confirm. Vehicle type comes from OSM tags and shop names; a shop that states nothing is not excluded from Car or Bike.

## Search, routing and privacy

- Searches start at 10 km. Radius choices are 1, 5, 10, 25 and 50 km. A blue dot always represents a device fix. A manual area supplies a search centre only. Distance labels identify their origin. With GPS enabled, distances still use the device position when searching another area.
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

The Node tests cover opening-hours parsing, help-search interpretation, WhatsApp number rules, category parsing, deduplication, coordinate validation, query syntax, incomplete provider responses, duplicate in-flight requests, cancellation, throttling, optional Places configuration OSRM responses and provider fallback.

For reproducible desktop and mobile browser checks, install Python 3, the Python `playwright` package and Chromium. Run from this folder:

```sh
python -m pip install playwright
python -m playwright install chromium
python tests/browser.py
```

Set `CHROMIUM` to an existing browser executable when using a system installation. Browser tests use controlled locations and isolated network fixtures; none of these records are in the application. The suite covers GPS consent states, movement, area/PIN search, errors, route retries and external navigation, clustering, filtering, embedded permissions, both layouts, and teardown.

Run `python tests/features.py` for the map upgrade: automatic discovery with the 10 km default, every filter, help/name/area search, details and quick actions, SOS, zoom and drag loading, saved results during an outage, GPS denial with tap-to-set location, auto-widening, and the mobile layout.

Run `python tests/outage.py` to test the automatic opening flow at a simulated Kovilpatti GPS position using an extracted file and a static site hosted in a subdirectory with all external providers blocked. It verifies actual bundled shop listings, main roads, filtering, area search and recovery UI. Test coordinates are used only in the test program.

For a single live check with current providers and a running app, execute:

```sh
node tests/live.mjs Chennai
```

The check geocodes the city, queries businesses within 10 km, filters to the actual radius, prints counts per category, how many list opening hours, phone and WhatsApp-capable numbers, and requests a driving route to the nearest result. This is the only test that touches the real providers, so run it from a machine with internet access before release. Set `TEST_APP_URL` to test a deployed origin. Provider data and travel estimates change. For release testing, also open the HTTPS site in Safari on an iPhone and Chrome on Android, allow/deny GPS, move or change location, and verify external navigation using the installed navigation app.

## Source layout

| Path | Role |
| --- | --- |
| index.html, mechanics.css, mechanics.js | Existing Workshops route, responsive locator, GPS lifecycle, marker clustering, list/detail sheet and navigation. |
| assets/locator-smart.js | Opening-hours parsing, help-search interpretation, vehicle type and WhatsApp rules (pure functions, unit tested). |
| assets/locator-osm.js, server/businesses.mjs | Shared Overpass query generation, OSM tag mapping and deduplication. |
| assets/locator-standalone.js, assets/locator-basemap.js | Direct browser provider requests and independent map recovery. |
| assets/region/, tools/region.py | Dated regional OSM fallback, attribution, and reproducible extraction tool. |
| server/providers.mjs | Provider clients, validation, cache, cancellation and rate limiting. |
| server/start.mjs | Same-origin static server and map API; optional TLS. |
| script.js, style.css, assets/ | Supplied storefront, catalog, admin flows, branding and bundled assets. |
| tests/ | Provider unit tests, browser flows and optional live smoke check. |
