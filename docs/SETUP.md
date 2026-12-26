# Run Sparefixer on your computer

## Everything, without any account

You need [Node.js](https://nodejs.org) 22.13 or newer. Check it with `node --version`.

Open a terminal in the project folder (Windows: open the folder, type `cmd` in the address bar, press Enter):

```
npm install
npm --prefix backend install
npm run local
```

The first start takes about a minute. Then the terminal shows:

- the website, http://localhost:5173
- an administrator's email and password, made on your computer
- every sign-in code that would be sent by email

Try this once from start to end:

1. In one browser, sign in as the administrator.
2. In a second browser (or a private window), choose **Become a seller**, create an account and add a shop.
3. As the administrator: **Admin, Shops, Check and decide, Approve**.
4. As the seller: **Add parts**, set a price and a stock.
5. In a third browser, create a customer, buy the part, and watch the order arrive at the seller.

Everything is kept in `backend/.local`. Delete that folder to begin again. Press Ctrl+C to stop.

Not included in this mode: Google sign-in, SMS, push messages and real emails, because they need accounts. Cash on delivery works. To try payment, create `backend/.env.local` with your Razorpay **test** keys (`RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`), start again and switch on online payment in **Admin, Website settings**.

## Only the website, as it is today

```
npm install
npm run dev
```

Without `VITE_API_URL` the site works as before: `worker/` on sparefixer.com keeps accounts and orders, and on your computer they stay in the browser.

## Against your own test server

When the server from [DEPLOY.md](DEPLOY.md) is running, copy `.env.example` to `.env.local`, fill in the three `VITE_` lines, add `http://localhost:5173` to the server's `SITE_URL`, and run `npm run dev`. The real website is not touched.

## Commands

| In the project folder | What it does |
|---|---|
| `npm run local` | The whole marketplace on this computer |
| `npm run dev` | The website alone |
| `npm test` | Checks fit, price, search and import rules |
| `npm run build` | Makes the finished website in `dist/` |

| In `backend/` | What it does |
|---|---|
| `npm run dev` | The server with your `.env`, restarts when you change a file |
| `npm start` | The server on a host |
| `npm run migrate` | Creates or updates the database tables |
| `npm run seed` | Adds the vehicles and part numbers from `public/data` |
| `npm run make-admin -- you@example.com` | Makes an account the super administrator |
| `npm run import-site -- export.json --owner you@example.com` | Brings the shops and parts of the present website over |
| `npm test` | All server tests. Needs a Postgres with PostGIS, see [TESTING.md](TESTING.md) |
| `npm run docs` | Writes `docs/openapi.json` and the Postman collection again |

## If something goes wrong

- **“Port 5173 (or 4000, 54321) is already in use”**: another copy is running. Close that terminal.
- **“This needs Node.js 22.13”**: install the newer version and open a new terminal.
- **`npm install` fails with “EPERM” on Windows**: close editors and terminals that use the folder, delete `node_modules`, and try again.
- **The location does not work**: allow it from the icon beside the address bar. It works on `localhost` and on HTTPS only.
