# Sparefixer Maps

Independent React + Vite locator and Cloudflare Worker. Intended origin https://maps.sparefixer.com. No example shops, default town, seeded users, customer history, or storefront database changes. Read API.md for contracts and limits.

## Start locally

Use Node 24 and npm. From the maps folder run

    npm ci
    cp .env.example .env
    npm run dev

On Windows use Copy-Item .env.example .env in PowerShell. Open the localhost address printed by Vite. The dev server includes the API middleware. Serving dist alone will fail. Localhost or HTTPS is necessary for GPS. Test phones on HTTPS, not a LAN HTTP address. Browser or OS settings can deny location and speech. The map supports a manual origin. If high accuracy is unavailable, a map pin is safer than a low-confidence fix. Foreground tracking ends on manual selection or leaving the locator. GPS permission does not enable background navigation.

## Connect a dedicated Supabase project

1. Use a fresh project. The migration assumes Supabase Auth, Storage, the supabase_realtime publication and PostGIS in public or extensions. Run supabase/001.sql once in the SQL editor as project owner. Enable the Data API for public, confirm revision appears in the publication, and keep public schema creation restricted to trusted roles. Back up before any migration. No changes to existing commerce tables are needed.
2. Enable email/password login and confirmation. Set Auth Site URL to the deployed origin and allow the exact localhost and production owner URLs for testing. Set up SMTP for real signups. Configure abuse protection, storage quotas and account recovery before opening registrations.
3. Set SUPABASE_URL and PUBLIC_KEY to the project URL without trailing slash and **publishable** key in .env and wrangler.jsonc vars. PUBLIC_KEY is visible in the browser. Never put the role secret in these fields. EVENT_KEY is a server-only Supabase secret for aggregate metrics. Use a project dedicated to Maps. Leave EVENT_KEY blank to disable metrics. Keep .env private and never use a VITE_ key for secrets.
4. Register at /owner, confirm the email and obtain the intended administrator UUID in Auth. Run the following once with that exact UUID, after verifying the account.

       update auth.users
       set raw_app_meta_data = coalesce(raw_app_meta_data,'{}'::jsonb)
           || '{"maps_role":"admin"}'::jsonb
       where id = 'REPLACE-WITH-AUTH-UUID';

5. Sign out and in again at /admin. To revoke, remove maps_role from raw_app_meta_data and revoke sessions. Existing JWTs retain claims until expiry. Use MFA for administrative accounts. Never assign roles from user-editable metadata.
6. Add a real shop with permission. Select its categories, use international digits for WhatsApp, use OSM hours syntax such as Mo-Sa 09:00-18:00, confirm the pin and inspect the contact details. Approve and enable for map publication. Mark verified only after independent checks. Approved, enabled and verified records generate searchable HTML pages. Owner changes remove approval and verification until reviewed. Disabling also locks owner edits.
7. For imports use supabase/import.csv with UTF-8 text. Categories are pipe separated, for example Bike|Service. Required fields are name, city, address, phone, lat, lon and categories. Each import inserts up to 500 pending records in one transaction. Check duplicates before import. Repeat imports insert new records. Manually approve after review. Create a campaign with a center, radius, message, type and inclusive expiry date. Use a partner name in the message if relevant.

## Publish on Cloudflare Workers

1. Commit this folder as a separate GitHub project. Check git status for secrets. Set SITE, Supabase public settings and approved provider URLs in wrangler.jsonc. Choose a unique rate limit namespace if 1409 is already used on your account. Replace community services before significant traffic. See API.md.
2. Run the following from the project folder.

       npm ci
       npm test
       node tests/db.mjs
       npm run build
       npx wrangler login
       npx wrangler deploy --dry-run
       npx wrangler deploy
       npx wrangler secret put EVENT_KEY

   Paste the secret at the prompt only. Worker assets and server routes deploy together. No Cloudflare Pages SPA rewrite is needed. For Git integration use npm run build and npx wrangler deploy from this folder. Configure secrets outside Git.
3. In Workers & Pages choose the Worker, then Settings, Domains & Routes, Add, Custom Domain. Use maps.sparefixer.com on a zone controlled by your Cloudflare account and wait for HTTPS. Leave the apex, www and email DNS records untouched. Match SITE, Supabase redirect URLs and storefront.patch to the final HTTPS origin. Submit /sitemap.xml only after verifying real listings.
4. Test in staging before linking. Check /, /owner, /admin, /api/config, a real verified /shops/ page and /sitemap.xml. Check that no privileged token appears in config. Verify sign-in, image upload, approval in a second tab, disabled listings, CSV review, radius campaigns, daily counts and denied access with a second owner. Confirm navigation works on both iOS Safari and Android Chrome and the user must press Start Navigation. Verify GPS denied, manual pin, low accuracy, offline services and movement away from a route.
5. From a clean checkout of manoharshanmax-beep/sparefixer run the following with the correct relative path.

       git apply --check ../maps/storefront.patch
       git apply ../maps/storefront.patch
       git diff -- index.html

   This adds one link to #/live-map. It was checked against commit 1732da54177a52b523865f91d24ac0364b0b0172. Existing hash routes, legacy live-location.js, products, auth, storage, sellers, checkout and cart remain in place. Review the diff, test the storefront and deploy it through its existing workflow. Roll back the link with git apply -R on the same patch.

## Tests and boundaries

- npm test runs GPS lifecycle, language, proximity, duplicate, road ranking, deviation, SEO escaping and API validation checks.
- node tests/db.mjs runs the migration on disposable PostgreSQL/PostGIS via PGlite with substitute Auth claims and Storage tables. It tests RLS, ownership, public visibility and distance. It does not provision Supabase or exercise managed authentication, file storage or WebSockets.
- With .env present, run CHROME=/path/to/chromium node tests/browser.mjs on an isolated test machine. The script uses Playwright with a local browser, synthetic coordinates and HTTP fixtures, disables the Chromium sandbox for container compatibility and blocks map tiles. Keep it separate from production credentials. It checks mobile and desktop, denial, pin placement, search, explicit navigation and dashboard entry pages.
- Runtime counts are directional indicators. Sensors, voice services, provider data quality and uptime vary. This is a route viewer with maneuver text and rerouting, without spoken turn alerts, live traffic or guaranteed emergency dispatch.

## Vercel

Import the Maps folder as a Vite project. The included vercel.json routes requests to api/gateway.js. Configure SUPABASE_URL, PUBLIC_KEY, EVENT_KEY and SITE under Project Settings → Environment Variables and redeploy. Use the Supabase migration and account setup above. The Vercel fallback rate limit is per warm function instance. Configure a shared firewall limit for production.
