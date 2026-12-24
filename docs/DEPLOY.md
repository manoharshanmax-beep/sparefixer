# Put the marketplace online

sparefixer.com keeps working as it is today until the very last step. Do the steps in order, first with test keys.

What you need: a [Supabase](https://supabase.com) project, a host for the server (this guide uses [Render](https://render.com)), and the DNS of sparefixer.com in Cloudflare. Optional: Google, Razorpay, Resend, an SMS service, Firebase, Shiprocket.

**Never put a secret key in the website, in GitHub or in a chat.** Type it only into the settings page of the service that needs it.

## 1. Supabase: database, sign-in, files

1. Create a project, best in Mumbai (`ap-south-1`), and keep its database password safe.
2. **Connect, Session pooler**: copy the address (port 5432). This is `DATABASE_URL`. The transaction pooler (6543) does not work, because live updates need a lasting connection.
3. **Project Settings, API Keys**: copy the project URL, the publishable key (for the website) and a secret key (for the server only).
4. On your computer, copy `backend/.env.example` to `backend/.env`, fill in the first part, then run in `backend/`:

   ```
   npm install
   npm run migrate
   npm run seed
   ```

   This makes the tables, the security rules, and adds 1,218 vehicle models and 1,055 part numbers.
5. The two storage folders are made by the server at its first start: `public-images` (shop and part photos) and `documents` (business papers, delivery proof), which opens only with links that end after five minutes.
6. **Authentication, URL Configuration**: Site URL `https://sparefixer.com`. Redirect URLs: `https://sparefixer.com/**` and `http://localhost:5173/**`.
7. **Authentication, Sign In / Providers, Email**: on, with “Confirm email” on. Smallest password length 10. Code length 6.
8. **Authentication, Emails, Templates**: paste the files from `supabase/templates`: `confirm-signup.html` into Confirm signup, `reset-password.html` into Reset password, `invite.html` into Invite user. The website asks for the 6-digit code, so the standard templates, which send a link, do not work.
9. **Authentication, Emails, SMTP Settings**: use Resend (step 4 below). Supabase’s own mail is only for trying things out and sends very few emails an hour.

## 2. The server on Render

1. New, Web Service, choose the GitHub repository.
2. Settings:

   | | |
   |---|---|
   | Region | Singapore (the nearest to India) |
   | Root directory | leave empty: the server reads rules and data from the website’s folders |
   | Build command | `npm --prefix backend ci` |
   | Start command | `npm --prefix backend start` |
   | Health check path | `/v1/health` |
   | Pre-deploy command (paid plans) | `npm --prefix backend run migrate` |

3. **Environment**: add the names from `backend/.env.example`. Needed: `NODE_ENV`, `NODE_VERSION` = `22`, `API_URL`, `SITE_URL`, `TRUST_PROXY`, `DATABASE_URL`, `APP_SECRET`, `SUPABASE_URL`, `SUPABASE_SECRET_KEY`, `STORAGE`.
4. Deploy, then open `https://<name>.onrender.com/v1/health`. It answers `{"ok":true}`.

Render’s free plan is fine for testing, but it stops the server after 15 quiet minutes. Then orders that nobody pays are not closed and emails wait. Use a paid plan before real orders.

## 3. The address api.sparefixer.com

1. Render, your service, Settings, Custom Domains: add `api.sparefixer.com`.
2. Cloudflare, sparefixer.com, DNS: add a **CNAME**, name `api`, target the `onrender.com` address Render shows, proxy **off** (grey cloud) until Render says the certificate is ready.
3. Open `https://api.sparefixer.com/v1/health`.

Do not change the existing records of `sparefixer.com` and `www`.

## 4. Emails with Resend

1. Resend, Domains: add `sparefixer.com` and copy the DNS records it shows into Cloudflare. Wait until it says verified.
2. Create an API key with sending access. Put it on Render as `RESEND_API_KEY`, with `MAIL_FROM` = `Sparefixer <orders@sparefixer.com>`.
3. In Supabase’s SMTP Settings: host `smtp.resend.com`, port 465, user `resend`, password: a second API key.

## 5. Google sign-in (optional)

1. [Google Cloud Console](https://console.cloud.google.com), APIs and Services, OAuth consent screen: app name Sparefixer, domain `sparefixer.com`, links to the privacy and terms pages.
2. Credentials, Create OAuth client ID, Web application. JavaScript origins: `https://sparefixer.com` and `http://localhost:5173`. Redirect URI: `https://<project>.supabase.co/auth/v1/callback` (Supabase shows it).
3. Supabase, Authentication, Sign In / Providers, Google: switch on, paste the client ID and secret.

The Google button appears on the website by itself.

## 6. Sign-in codes by SMS (optional)

1. Render: `STARTMESSAGING_API_KEY`.
2. Supabase, Authentication, Hooks, **Send SMS hook**, HTTPS: URL `https://api.sparefixer.com/v1/hooks/send-sms`, press Generate secret, and put that secret on Render as `SMS_HOOK_SECRET`.
3. Supabase, Sign In / Providers, Phone: on.

The button “Get a code by SMS” appears by itself.

## 7. Razorpay in test mode

1. Razorpay dashboard, **Test mode**, Account and Settings, API Keys: create a key. Render: `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`.
2. Webhooks, Add: URL `https://api.sparefixer.com/v1/hooks/razorpay`, a secret of your own (also on Render as `RAZORPAY_WEBHOOK_SECRET`), and these events: `payment.authorized`, `payment.captured`, `payment.failed`, `order.paid`, `refund.processed`, `refund.failed`.
3. Payment capture: automatic.
4. Website: Admin, Website settings, switch on “Online payment”.
   The payment page then shows exactly the ways your Razorpay account has switched on (UPI, cards, net banking, wallets). To add or remove one, change it in the Razorpay dashboard. The site notices within an hour.
5. Pay with Razorpay’s [test cards and UPI](https://razorpay.com/docs/payments/payments/test-card-details/). Try one that fails, close the window once, and cancel a paid order to see the refund.

Live keys are refused by the server until `RAZORPAY_LIVE_APPROVED=yes`.

## 8. Push messages and Shiprocket (optional)

- Firebase: create a project, add a web app. Website: `VITE_FIREBASE_CONFIG` and `VITE_FIREBASE_VAPID_KEY`. Server: `FIREBASE_SERVICE_ACCOUNT`.
- Shiprocket: create an API user, then `SHIPROCKET_EMAIL` and `SHIPROCKET_PASSWORD` on the server. Each shop needs a pickup address in Shiprocket, named like the end of its page address (for `/shops/ravi-auto-spares-xurjmm` that is `ravi-auto-spares-xurjmm`).

## 9. The first administrator

Create your account on the website like anyone else. Then, on your computer in `backend/` (with the same `.env`):

```
npm run make-admin -- your@email.com
```

This is the only way to get the first administrator. More administrators, each with only the rights they need: Admin, Accounts, Admin rights.

## 10. Bring today’s shops over

1. On today’s sparefixer.com: Admin, Import and export, Export everything.
2. In `backend/`: `npm run import-site -- "C:\path\export.json" --owner your@email.com`

Shops, parts, prices, stock and photos are copied and belong to that account. Running it twice does not double anything. Passwords cannot be copied, so shop owners create an account and you give them their shop.

## 11. Test before anyone sees it

Run the website on your computer against the new server (see “Against your own test server” in [SETUP.md](SETUP.md)) and go through [TESTING.md](TESTING.md), “By hand”.

## 12. Switch sparefixer.com over

1. Cloudflare, Workers & Pages, the Worker that runs sparefixer.com, Settings, Build, **Build variables and secrets**: add `VITE_API_URL` = `https://api.sparefixer.com`, `VITE_SUPABASE_URL`, `VITE_SUPABASE_KEY` (the publishable key).
2. Retry the last build.

Every page still says “Test mode”. When prices, stock, delivery and payment are checked: Admin, Website settings, **Open for real orders**. For real online payment also exchange the Razorpay keys for live ones, add the live webhook, and set `RAZORPAY_LIVE_APPROVED=yes`.

Before that: publish the final privacy, terms, shipping and returns texts (they still say “Draft”), and ask an accountant about GST invoices and collecting money for other sellers.

## Going back

| Problem | What to do |
|---|---|
| The new website | Cloudflare: delete `VITE_API_URL` and retry the build. Today’s website is back, with its own data |
| A bad server update | Render, Events, the earlier deploy, Rollback |
| A bad database change | Migrations only add. Write a new file in `supabase/migrations` that corrects it. For lost data, restore a backup |
| Stop new orders at once | Admin, Website settings: switch off cash and online payment |

## Backups

- Supabase’s Pro plan keeps daily backups for 7 days. The free plan keeps none, so do not take real orders on it.
- A second copy, once a week, on your computer (needs [Docker Desktop](https://www.docker.com/products/docker-desktop/)): `npx supabase db dump --remote="<session pooler address>" -f schema.sql`, then the same with `--data-only --use-copy -f data.sql`. Keep it in a safe place, it holds customers’ addresses.
- Photos are not in database backups. Admin, Export downloads the catalogue, shops and orders as one file.
- Practise once: restore into a new test project before you need it.

## Watching it

- Render shows the server’s log. Each error is one line with an ID that the visitor also saw. Passwords, codes and tokens are never written.
- With `ALERT_EMAIL` the server writes to you when something fails, at most once in 15 minutes.
- Admin, Overview shows emails that could not be sent and payment messages that could not be handled.

## When it grows

- Several servers: set `REDIS_URL`, so limits are counted together. Live updates work across servers already.
- Routes come from OSRM’s public demo server. For real traffic set `OSRM_URL` to your own or a paid one. The same goes for map pictures.
- More than about 10,000 parts: the lists should load page by page from `/v1/products`, which is ready for it.
