# Tests

Results are from 24 to 26 December 2026, on test data that was thrown away afterwards. The tests of 26 December are in [REPORT.md](REPORT.md) and, for sign-in and buying, in [REPORT-LOGIN-AND-BUYING.md](REPORT-LOGIN-AND-BUYING.md). `npm test` runs the rules and the real code of `worker/` with stand-ins for SMS and Razorpay.

| What | How | Result |
|---|---|---|
| Server | `npm test` in `backend/`: 76 tests on a real PostgreSQL 16 with PostGIS, as a database user without special rights | 76 of 76 pass |
| Whole journeys | Real Chrome browsers for customer, seller, delivery partner and admin at the same time, on phone (390), tablet (768) and desktop (1366) | all pass |
| Every page of the marketplace | Opened as guest, customer, seller, mechanic, delivery partner and admin at 360, 390, 768, 1024 and 1920 pixels: errors, broken pictures, things that stick out, buttons without a name | no problems |
| The copy without a server (demo orders) | 79 steps on phone and desktop. The whole purchase, 66 steps, at 390, 768, 1366 and 1920. The admin, SMS, every page at 360, 1024 and 1920 | all pass |
| Speed (24 December) | 40 visitors at once for 20 seconds, on the test computer | 2,935 answers, no errors, middle 40 to 90 ms, slowest 5% under 0.21 s |
| `npm run local` | Fresh start, restart, sign-up, shop, approval, order | passes on Linux. Not tried on Windows |

## The 22 scenarios

| | Scenario | Where it is tested |
|---|---|---|
| 1 | Customer registration and login | server: accounts. Browser: new account with a code, wrong code, short password |
| 2 | Two customers, own accounts | server: “two customers never see each other’s things”. Browser: carts and orders of two people |
| 3 | Data stays after logout | the same server test |
| 4 | Seller registration and shop | server: shops. Browser: sign-up, photos, GPS pin, papers, approval |
| 5 | Shop visible on another device | server and browser: appears live without loading the page again |
| 6 | Coordinates and radius | server: “a shop 88 km away never appears inside 1 km”. Also at every other distance filter |
| 7 | Vehicle and fit | server: impossible vehicles, wrong vehicle at checkout. Site: `npm test` |
| 8 | Search with a vehicle | server and `npm test` |
| 9 | Add from product and compare page | browser |
| 10 | Cart after refresh | server and browser |
| 11 | Login during checkout | browser: the guest’s cart is still there and the page stays at checkout |
| 12 | Payment success and failure | server: 9 payment tests. Browser: pay, close the window, pay again |
| 13 | Payment news twice | server: five times the same message counts once, a false one never |
| 14 | Last pieces, many buyers | server: 20 people, 3 pieces, exactly 3 get one |
| 15 | Order and seller notice | server and browser: the seller sees it live |
| 16 | Cancel and stock | server: put back once |
| 17 | Return and refund | server and browser |
| 18 | Delivery tracking | server and browser: only on the way, only for the right people |
| 19 | Administrator rights | server: each right on its own, nobody can give it to themselves |
| 20 | No access to other accounts | server: every endpoint without sign-in, and as the wrong person. Also directly at the database |
| 21 | Phone, tablet, desktop | browser |
| 22 | Design and animations | today’s tests, and the same component files are used |

## Buying, step by step

| Step | What was checked |
|---|---|
| Buttons | Every product card on the homepage, all products, search, categories, compatible parts, wishlist and product page has both buttons, and nothing overlaps. Compare and shop pages too |
| Add to cart | Counter, tick and message. The other device shows it at once. Choosing single lines, all lines, moving to the wishlist, coupon, delivery and GST |
| Buy now | Vehicle question, choice of shop when several sell it, sign-in, then the address. The cart stays as it was |
| Sign-in | Closing the window goes back and it does not open again. After signing in the checkout goes on, with the same part, shop and quantity |
| Address | GPS, map pin, town and state from the PIN code, missing fields, a PIN code outside the area, edit, default, delete |
| Summary | Quantity, removing, delivery or pickup, a price that changes while the customer looks, an unknown coupon, back and reload |
| Payment | Only the ways the Razorpay account has. Window closed, bank refuses with its reason, another way to pay, changed to cash, connection lost right after paying. Always one order. Pressing twice, and five times at once, makes one order |
| After | Success page only when the money is confirmed or it is cash. Only the bought lines leave the cart, and with online payment only once it is paid |
| Tracking | Seven steps with their real times, live. Position, road and minutes only while a partner is on the way. Deleted after delivery |
| Cancel, return | Reason needed. One shop’s part of an order alone. Photos. Pickup details. Replacement from stock, or the money when none is left, once |
| Seller, partner | Accept with the stock left, delivery date, invoice, choosing a partner, the partner’s own pages, handover code, proof photo, earnings |
| Other people | Another customer sees none of these pages, also not directly in the database |

## What stood in for the real thing

Razorpay, Resend, the SMS service and the route service were played by small programs on the test computer that check keys and signatures the way the documentation describes. Sign-in ran on Supabase’s own small server (`@supabase/lite`).

**Not tested, because it needs your accounts:**

- a real Supabase project, and photos in its storage
- a payment in Razorpay’s real test window, and its real webhook
- a real email, a real SMS, Google sign-in
- push messages (Firebase) and Shiprocket: written from their documentation, never run
- the PIN code lookup with a real answer. The addresses of map pins were tested with real answers of OpenStreetMap, saved and played back
- map pictures and address search inside the test computer, which has no access to them. They are the same as on today’s website
- Windows, Safari, and a real phone in someone’s hand
- many visitors at once over days

## By hand, before opening the shop

With your own test server and Razorpay test keys:

1. Create a customer with email, then one with Google and one by SMS.
2. Pay with a test card that works, one that fails, and UPI. Close the window once and pay later from the order.
3. Cancel a paid order. The refund shows in Razorpay’s dashboard.
4. In Razorpay’s dashboard, Webhooks: every delivery says 200.
5. Take a delivery with a real phone, walk around, and watch the map as the customer. Hand it over with the code.
6. Check that the order emails arrive and are not in the spam folder.
7. Open an invoice PDF and show it to your accountant.
8. Sign in on a phone and a computer. Add to the cart on one, see it on the other.

## Known limits

- The site loads the whole catalogue at once. That is fine to about 10,000 parts.
- Delivery areas are by the customer’s PIN code, the same for all shops. A shop far away can still deliver there. Each shop can switch delivery off.
- Money for sellers is worked out and recorded, but you pay it by bank or UPI and write the reference. Razorpay Route (automatic payouts) is not connected.
- The delivery date is what the shop says: its usual number of days (Shop form), or a date for one order. Without either, the customer reads that the shop gives it later.
- The minutes on the tracking map are the road time from the partner’s last position. Traffic is not counted.
- An order for two shops is one payment and one refund for each shop’s part.
- Shop owners’ passwords cannot be moved from today’s website.
- The privacy, terms, shipping and returns pages are drafts with the points you still have to decide.

## Run the server tests yourself

They need a PostgreSQL with PostGIS that you can throw away, for example with Docker:

```
docker run --rm -d -p 5433:5432 -e POSTGRES_HOST_AUTH_METHOD=trust postgis/postgis:16-3.4
cd backend
npm test
```
