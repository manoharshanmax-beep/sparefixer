# Keeping sparefixer.com running

This is about the live site: the Cloudflare server in `worker/`. (`docs/DEPLOY.md` is about the marketplace server, which is not in use.)

## Backup, once a week

1. Open **Admin, Import and export** and press **Download full backup**.
2. Keep the file somewhere private that is not this computer, for example your own Google Drive. It holds names, numbers and addresses of customers. Never put it on GitHub: this project is public.

The admin overview reminds you when the last backup is older than a week. Passwords, sign-ins and codes are never in the file.

Something deleted by mistake? On the same page press **Put back from a backup**. It only adds what is missing. Nothing that is on the site now is changed or removed. An account you deleted on purpose also comes back, so delete it again.

## Rebuild everything from nothing

You need: this project from GitHub, your newest backup file, and your Cloudflare, SMS and Razorpay accounts.

1. **Site and server.** Cloudflare, Workers & Pages, Create, import this GitHub project, name `sparefixer-website`. The deploy command is `npx wrangler deploy`. Cloudflare creates an empty database with it.
2. **Secrets.** In that Worker: Settings, Variables and Secrets. Add `SETUP_CODE`, a new code of your own with 16 characters or more. If you used them before, also `RESEND_API_KEY`, `WHATSAPP_TOKEN`, `WHATSAPP_PHONE_ID`, `SMS_KEY`, `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET` and `RAZORPAY_LIVE_APPROVED`. Take the values from the websites of Resend, Meta, the SMS service and Razorpay. Never write them into this project.
3. **Address.** In that Worker: Settings, Domains & Routes, add `sparefixer.com`.
4. **Admin.** Open `sparefixer.com/admin`, enter your setup code, and use the **same email as before**.
5. **Data.** Admin, Import and export, **Put back from a backup**.
6. **Shop accounts.** Admin, Users: give each shop account a new password and tell them. Customers sign in with a code as always.
7. **Look.** Open one order, one shop and one product with a photo, and search for a part.

## The drill

`npm test` does steps 4 to 6 every time: it fills a site, takes the backup, starts an empty site, puts everything back and compares each shop, part, order and photo. Do it once a year by hand too: run `npx wrangler dev --var SETUP_CODE:ANY-CODE-OF-16-SIGNS`, open the address it shows, and follow steps 4 to 7 with your real backup file. That copy has its own empty database, so nothing can happen to the live site.

Cloudflare also keeps the database of the last 30 days for itself. Going back to a moment in it needs a small piece of code that is not in this project, because it would erase every order made since then.

## Payments against Razorpay

Once Razorpay is switched on, the server compares the payments of the last 3 days with the orders every night at 01:40. What does not match is listed under Admin, Payments, and you get a message on the site. It never moves money and never changes an order: look at the order and at Razorpay, and decide yourself. **Check now** does the same at once.

Razorpay's own messages count once each, and not at all when they are older than a day. Missed one? The server asks Razorpay itself when the customer comes back, after 15 minutes, and in this nightly check.

## The automatic checks

They run on GitHub for free, on every pull request, on every push and once a week. See the **Actions** tab.

| Check | What it does | When it fails |
|---|---|---|
| Code scan | CodeQL reads the code for security holes. `tools/findings.mjs` lists them | Fix it, or write in that file why it is safe |
| Parts list | Lists every package in `parts-list.json` and compares them with the known holes | `npm audit fix`, then `npm test` |
| Tests and speed | `npm test`, the build, and `npm run speed` | See “Speed” |
| Attack test | ZAP attacks a throwaway copy with a test account and an empty database. It cannot be pointed at the real site | Fix it, or write in `tools/attack.mjs` why it is safe |

## The robot customer

Every 15 minutes a robot opens sparefixer.com on a phone, searches a part, picks a vehicle and presses Buy now, up to the sign-in. It never makes an order. When it fails twice in a row it opens an **issue** on GitHub, and GitHub emails you. It closes the issue when the site works again. Try it yourself with `npm run robot`.

- **It has to be let in.** Cloudflare's Bot Fight Mode asks robots to prove that they are people, and this one does not try to get around that. Then its run says “NOT CHECKED”, and nobody is watching the site. Cloudflare has no exception for one robot on the free plan, so it is your choice: turn it off under sparefixer.com, Security, Settings, Bot traffic, Bot fight mode, or keep it on and go without the robot. The server has its own limits against guessing passwords and codes either way.
- Emails: in GitHub press Watch on this project and choose All activity. The address is the one of your GitHub account.
- GitHub can start it some minutes late, and stops it after 60 days without any change to the project. Then open Actions, Robot customer, Enable.

## Speed

`npm run build`, then `npm run speed`. It opens six pages on a cheap phone with ordinary 4G and measures Google's three numbers. The limits: main picture within 2.5 s (LCP), an answer to a press within 200 ms (INP), and nothing jumps (CLS under 0.1).

The build itself stops when the first download grows over 160 KB of code or 22 KB of styles. Cloudflare then keeps the version that is online.

## Changing the database

The live database is changed by the code itself: the tables are at the top of `worker/index.js`, and Cloudflare runs them when a new version starts. So a change goes in steps, each published on its own:

1. **Add** the new table or column next to the old one (`CREATE TABLE IF NOT EXISTS`). Nothing uses it yet.
2. **Copy** the old data into it.
3. **Move** the code over to it, and leave the old one alone for at least two weeks, so you can go back.
4. **Remove** the old one last.

`npm test` opens the databases of older versions (`tools/site-….sql`) with today's code and fails when a row, a password or an order is lost. It also fails when the code removes or renames a table, so step 4 is always a decision: that check has to be changed for it. After step 1, add a new file of that kind and keep the old ones.
