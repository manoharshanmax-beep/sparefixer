# Maps API and operational limits

## Worker

GET /api/config returns public URL, key, available modes, tiles and attribution. No private credentials. For other calls use same-origin POST with Content-Type application/json and at most 4096 characters. A point is an object with numeric lat and lon in WGS84 degrees. Do not send other customer data. The Worker limits requests to 30 per minute per client IP at the edge. Shared networks may hit this limit. The Vite harness does not emulate that binding. Server errors return non-2xx, including 400 for invalid fields, 429 for throttling, 502 or 503 for provider errors.

| Path | JSON body | Result |
|---|---|---|
| /api/shops | p, km up to 51 | Raw Overpass elements, up to 2500, for the bounding box. Browser applies exact radius, identity matching and category filters. |
| /api/place | query string | Photon candidates with label, lat and lon. User chooses among namesakes. |
| /api/table | mode, points array with origin first and 1–12 destinations | OSRM distances in meters and durations in seconds. Null cells indicate no matching route. |
| /api/route | mode, points array with origin and destination | OSRM routes with GeoJSON geometry and leg steps. |
| /api/event | kind equal to discovery or navigation | Empty JSON on success. Increments a daily counter after discovery with matches or a successful navigation request. Counts can include refreshes and automated traffic. |

Modes are drive, walk and motorcycle. Set an OSRM URL containing {action} in the respective binding. Each server must actually run the correct vehicle profile. The default pedestrian backend uses its routed-foot instance. No motorcycle endpoint is presumed. Road ordering compares the length of the routes returned by the provider, which may optimize travel time. Only the 12 nearest straight-line candidates are compared by road. A farther candidate could have a shorter road route. Snapping, road restrictions, business access and travel time require local verification.

## Database and public URLs

Supabase Auth handles email/password and session refresh. Use the publishable key and a signed-in bearer token for owner/admin operations through supabase-js. All listed tables are in public.

- rpc('nearby', {x: longitude, y: latitude, r: radiusMeters}) returns shops and offers. Radius clamps at 50 km, nearest 500 directory records. Public fields only. The GiST geography index supports ST_DWithin. Offers use the selected origin and campaign radius, independent of search radius.
- listings accepts owner inserts and re-submissions. Updates must keep owner_id and reset approved and verified to false. The admin JWT controls moderation and deletion. Underlying business contact details and photos are for publication. Collect only information a shop authorizes for display.
- directory is a read-only published projection without owner IDs. revision is a one-row signal. Subscribe to UPDATE on revision and refetch nearby after publication changes. Disabled and pending records stay off the directory.
- zones contains public current campaigns and radius definitions. Only admins manage campaigns. counts is admin-readable. record_map_event is a server-only RPC. Storage bucket shop-images is public by URL, including pending uploads. Signed-in uploads are restricted to their UUID prefix. Files are immutable through the app. Unlinking or deleting a record does not purge stored photos. Set retention and cleanup in Storage. Use a private review bucket and moderation pipeline if preapproval confidentiality is required.
- GET /sitemap.xml, /shops/{slug}-{uuid}, /mechanics/{city}, /bike-repair/{city}, /spare-parts/{city} render from enabled, approved, verified entries. Empty groups return 404. Links are on a dedicated subdomain. SEO generation currently scans the verified catalogue in 500-row pages. For a large directory precompute slugs, cache rendered pages with invalidation and shard sitemaps.

## Privacy, service choices and costs

GPS starts through browser permission. A manually placed origin works without GPS. Maps does not write a location history. The browser keeps short-lived request results in memory, including a 3-minute rounded OSM search cache, 1-minute route matrix and 1-hour place query cache. Supabase receives exact coordinates for proximity. The Worker sees search and routing inputs. The Overpass server gets a bounding box around the rounded origin, OSRM receives exact route coordinates, Photon receives submitted place text, and the tile service receives map area requests. Providers may retain their own logs. Voice processing depends on the browser and may transmit audio to its provider. External links open only on explicit actions. Publish a privacy notice, review regional processing arrangements, avoid logging bodies, and replace third-party endpoints if needed.

The included endpoints are for evaluation at low volume. No uptime, completeness or zero-cost production guarantee is implied. Overpass defaults to maps.mail.ru, Photon to photon.komoot.io, routing to router.project-osrm.org and routing.openstreetmap.de. Replace with authorized hosted endpoints or self-host, particularly for commercial traffic. Respect individual service limits. Use dedicated infrastructure before general launch. Public tile usage must retain visible attribution, browser referrers and normal HTTP caching. Do not prefetch, bulk-download or offer offline tile packs. CREDIT is trusted provider attribution HTML set by the deployer only. OSM data is under ODbL. Review obligations before republishing a derived database. The application keeps OSM search results separate from persisted partner records.

Cloudflare requests and compute, Supabase database, storage, egress, email, realtime connections, maps and routing hosting may incur charges above provider allowances. Check current plans and usage before enabling traffic. The rule-based assistant needs no paid model. It supports service keywords, selected breakdown phrases, radius and city patterns, not unrestricted conversation. Open filtering uses parseable hours in the viewer's device timezone, without reliable remote public-holiday data. Unknown hours are excluded. OpenStreetMap coverage can be sparse. The parser omits unnamed features and does not infer that every vehicle dealer repairs vehicles. Dedupe uses normalized names or phones within 80 m and favors verified records.

- https://operations.osmfoundation.org/policies/tiles/
- https://www.openstreetmap.org/copyright
- https://dev.overpass-api.de/overpass-doc/en/preface/commons.html
- https://github.com/komoot/photon
- https://routing.openstreetmap.de/about.html
- https://project-osrm.org/
- https://supabase.com/pricing
- https://developers.cloudflare.com/workers/platform/pricing/
