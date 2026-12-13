# Validation record

The storefront was inspected in GitHub and against the public page. The link-only patch passes git apply --check on the inspected revision. These checks preceded publication.

Local checks passed for Vite production compilation, six Node tests, PGlite/PostGIS with simulated Supabase access roles, and Playwright Chromium at 390 and 1280 CSS pixels with test data and simulated browser GPS. The Cloudflare Worker dry run succeeded. The local Worker answered /, /admin, /owner and /api/config with HTTP 200 using a local network-interface enumeration workaround in this container. The workaround is not part of the project.

Provider probes used public test coordinates, not a customer's GPS. A 5 km query around the tested Kovilpatti point returned zero mapped matches. An initial Coimbatore probe returned 20 features with 17 named matches. The final bounding-box query, client filtering, OSRM matrix and route request were exercised with live data through a curl transport in this environment. The Coimbatore test ranked 12 candidates and returned a route of approximately 835 m with five steps. A separate walking matrix probe also returned a distance. These are historical test outcomes, not data included in the app or claims about current shop status. Other Overpass requests timed out or returned provider errors.

No hosted Supabase project was connected. Real email sign-in, storage, realtime events, hosted RLS and production Cloudflare credentials, custom DNS, device GPS, voice input and physical rerouting remain to be tested. Follow the release checks in README.md.
