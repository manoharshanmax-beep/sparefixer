# Sign-in, forgotten passwords and codes (1 January 2027)

## Switch on codes by email (about 10 minutes, free for 100 emails a day)

1. Open [resend.com](https://resend.com) and sign up with the email of your admin account.
2. **Domains, Add domain**: `sparefixer.com`. Your domain is at Cloudflare, so Resend can add the records for you: allow it, then wait until it says **Verified**.
3. **API Keys, Create API key**: permission **Sending access**. Copy the key. Resend shows it once.
4. Cloudflare, **Workers & Pages, sparefixer-website, Settings, Variables and Secrets, Add**: type **Secret**, name `RESEND_API_KEY`, paste the key, then **Deploy**. Not in GitHub and not in a chat.
5. Sparefixer, **Admin, Website settings, Codes for a forgotten password, Send me a test**. It says what Resend answers.

Until step 2 is finished, emails only reach the address that you signed up with at Resend, and come from `onboarding@resend.dev`. Your own “Forgot password?” works like that. The shops have to wait for step 2.

## Switch on codes by WhatsApp (needs a Meta business account, Meta takes money for each message)

1. [developers.facebook.com](https://developers.facebook.com), **My Apps, Create app**, and add **WhatsApp**. Use a mobile number that is not already in the WhatsApp app.
2. **WhatsApp Manager, Message templates, Create**: category **Authentication**, button **Copy code**, name `sparefixer_code`, language **English**, code valid for 5 minutes. Meta has to approve it, and may ask you to verify your business first.
3. **Business settings, System users**: make one, and give it a token that does not end, with the permission `whatsapp_business_messaging`.
4. In Cloudflare, like above, two secrets: `WHATSAPP_TOKEN` (that token) and `WHATSAPP_PHONE_ID` (the **Phone number ID** from the WhatsApp page of your app, not the number itself).
5. **Send me a test** in Website settings.

| Secret in Cloudflare | For | Needed |
|---|---|---|
| `RESEND_API_KEY` | codes by email | yes, for email |
| `EMAIL_FROM` | another sender than `Sparefixer <login@sparefixer.com>` | no |
| `WHATSAPP_TOKEN`, `WHATSAPP_PHONE_ID` | codes by WhatsApp | yes, for WhatsApp |
| `WHATSAPP_TEMPLATE`, `WHATSAPP_LANGUAGE` | another template than `sparefixer_code`, or another language than `en` | no |
| `SMS_KEY` | customers' sign-in by SMS. Without WhatsApp, also the code for a forgotten password | no |

## How “Forgot password?” works

1. Choose email, WhatsApp or the recovery code, and type the email or number of your account.
2. Type the six digits. They are made on the server, kept only scrambled, work once, for 5 minutes, and have 3 tries. A new one can be asked for after 30 seconds, 4 times in half an hour and 10 times a day.
3. Choose a new password (10 minutes). Every device is signed out, and the owner gets a message about it.

The code only goes to the address or number that the account already has. Every answer is the same when there is no such account, so nobody can find out who has one. When an email could not be sent, it is in **Admin, Activity**.

## What was wrong, and what was done

**Nothing in the code changes a password by itself.** No start, update or publish touches it. A test now proves that (`tools/server.mjs`, part 22). These are the causes that were found:

| What you saw | Cause | Now |
|---|---|---|
| The right email and password are refused | Cloudflare runs this project **twice**: `sparefixer-website` (this is sparefixer.com) and `sparefixer-web`, at `sparefixer-web.sparefixers.workers.dev`, with **an empty database of its own**. No password from sparefixer.com works there, and its `/admin` asks for a setup code | Both of Cloudflare's own addresses lead to sparefixer.com. Delete the second one, see below |
| The admin password “changes” | The form for changing a password did not tell the browser whose password it was. A browser can then keep the old one and fill it in next time | The form names the account, so the browser changes the saved password. An eye shows what is in the box |
| The same | The form under Users had an open password box, also for your own account. Whatever a browser or a password app filled in was saved as the new password | Your own password cannot be changed there any more, here and on the server. For a shop the box opens on purpose only |
| The same | On 31 December a new setup code was published because the password was lost, and a new admin password was chosen with it | Not needed any more: email, WhatsApp or the recovery code |
| A pasted password is refused | A space at the end, which phones and chats add, counted as part of it | It does not count |
| A Gmail address is refused | `spare.fixer@gmail.com` and `sparefixer@gmail.com` are one mailbox, but counted as two | They open the same account |
| “Forgot password?” did nothing | It needed SMS, which was never switched on | Three ways, and each one says when it is not switched on |

Which of these it was for you cannot be seen from outside. **Admin, Activity** lists every change of a password since 24 December, with the time.

**Where a password can change:** with the old one, with “Forgot password?”, by the admin for a shop, or with the setup code. That is all.

## By hand

1. The two keys above.
2. Cloudflare, **Workers & Pages, sparefixer-web** (not sparefixer-website), **Settings, Delete**. Its public part was empty on 1 January 2027: no shop, no part, no order settings.
3. **Admin, Users, Admins**: remove an admin account that you do not use.

## Changed

- Server: `worker/codes.js` (new: email, WhatsApp and SMS), `worker/index.js`, `worker/rules.js`. New: `POST /api/forgot`, `/api/proof`, `/api/reset`, and `/api/trycode` for the admin. Gone: `/api/recover`.
- Screens: `src/components/Forgot.jsx` (new), `LoginDialog.jsx`, `Otp.jsx`, `ui.jsx`, `src/pages/Admin.jsx`, `AdminData.jsx`, `src/styles/app.css`, `src/main.jsx`, Tamil and Hindi.
- **Database: no change.** The codes are in the table `codes`, which was already there. Accounts, passwords and sign-ins stay as they are.
- Passwords are kept the same way as before (PBKDF2, 100,000 rounds, the most Cloudflare allows, with a salt for each). Argon2id would need a new package.

## Tests

| # | What | Result |
|---|---|---|
| 1 | Existing account signs in with the right password | passed |
| 2 | Wrong password is refused | passed |
| 3 | Asking for a code by email | passed, with a stand-in for Resend |
| 4 | The code arrives in a real Gmail inbox | **not tested**: there is no key yet |
| 5 | The right code allows a new password | passed |
| 6, 7, 8 | Late, used and wrong codes are refused | passed |
| 9 | Code by WhatsApp | passed with a stand-in for Meta. **Not tested** with Meta itself |
| 10 | The admin signs in with the password from before | passed on a copy. On sparefixer.com only you can do it |
| 11 | The admin password stays after restarts, an update and another setup code | passed: accounts made with the version that was online, then this version, then two restarts |
| 12 | Signing in with the new password | passed |
| 13 | Accounts and records stay | passed, same test as 11 |
| 14 | Phone and computer | passed in Chrome at 390, 768 and 1366 pixels. **Not tested** on a real phone or in Safari |

Also tested: the same answer for an address without an account, the limits, resending, pasting a code, a blocked account, Tamil and Hindi, the light theme, and that shops and visitors cannot reach any of it. Run the server tests with `npm test`.
