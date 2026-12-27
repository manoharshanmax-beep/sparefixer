# Report: sign-in codes and buying

26 December 2026. The design, colours, pages and addresses are the same as before.

## Why nobody could buy

1. **Nothing was for sale.** On 26 December, 22:20, sparefixer.com had 0 shops and 0 parts with a price and stock (`/api/data`). The 1,068 catalogue parts are makers’ part numbers. They have no seller, so there is nobody to sell them. This is not a fault in the code, and no price or stock was made up. The admin’s first page now says it, with the way to change it.
2. **Orders never left the customer’s browser.** Even with a shop, neither the shop nor the admin would have seen them. This is repaired: orders, accounts, carts and stock are now on the site’s own server (`worker/`).

## Faults, causes and repairs

| Fault | Cause | Repair | Tested |
|---|---|---|---|
| Stuck after a wrong code | The field was made read-only while a code was checked, which closes the keyboard on a phone, and the wrong digits stayed in it | The field is never locked. After a wrong code the boxes are empty, the first one is ready, and the message says how many attempts are left (`Otp.jsx`) | Tests 1, 2 |
| No limit without SMS, five tries with SMS | The code was made and compared in the browser. On the server a new code set the count back to zero | Three attempts, always counted on the server. A new code, a refresh or six guesses at once do not get around it. After the third the code is dead and the login screen is back | Test 3, `npm test` |
| A lost connection cost an attempt | Every failed check looked the same | Only an answer of the server counts. The digits stay, “Verify OTP” sends them again, and the same code twice counts once | Test 6 |
| Orders, accounts and carts in one browser only | They were a demonstration | Saved on the server, the same on every device (with SMS). Shops see only their own part of an order, the admin sees all | Tests 10, 16 |
| Stock did not go down | Only the demonstration in the browser changed it | It goes down in the same moment the order is saved, and comes back once when it is cancelled. The last part goes to one of two buyers | Test 15, `npm test` |
| Stock could be sold twice | The same part for two vehicles was counted separately, and a shop saving an open form wrote the old count back | Counted together. A count the shop did not change is not written | `npm test`, browser |
| One status for a whole order | An order for two shops had one status, so one shop moved the other’s part | Every shop confirms, moves or cancels its own part. The order is as far as its slowest part | Browser |
| A price could change between the page and the order | The order took the new price without a word | The customer is asked again with the new total | Browser |
| No online payment on this site | It existed only for the marketplace server | Razorpay on the site’s own server: the signature is checked, and then Razorpay itself is asked. Unpaid orders close after 15 minutes, late or double payments go back | Tests 12, 13 |
| Two payment windows on a double press | The button was locked one moment too late | Locked on the first press | Test 17 |
| “Return to cart and close this order” was refused | It sent a reason that is not in the list | It sends “Payment-related issue” | Test 13 |
| The profile window opened over the checkout | It came right after the first sign-in | It waits until the purchase is done | Test 7 |
| The recipient’s name was asked for again | It was only taken from the profile | Also from the last address | Browser |
| Nobody could ask a shop for a visit | “Request a visit” was hidden on sparefixer.com, because requests were only kept in the visitor’s browser | The button is there, and the request reaches the shop’s own account | Browser, `npm test` |
| Carts of visitors from the version before | Accounts were in the browser, now they are on the server | The cart, vehicle and addresses stay, and move to the account at the next sign-in | Browser |

## What a part showed on 26 December

Changed a day later, see [REPORT-VEHICLE-AND-BUYING.md](REPORT-VEHICLE-AND-BUYING.md).

| State | Buttons |
|---|---|
| A shop has a price and stock, and it fits | **Add to cart**, **Buy now** |
| No price | Request price |
| A price but no stock count | Check availability |
| No shop has it | Request price, Check availability |
| Sold out | Out of stock, **Notify me** (a message on the site when it is back) |
| Does not fit | Not compatible with your vehicle |

The reason stands next to the buttons on the part’s page. They change by themselves when the shop types a price or stock.

## The mandatory tests

In Chrome at 390, 768 and 1366 pixels, on Cloudflare’s own runtime (`workerd`), with and without SMS. SMS and Razorpay were stand-ins on the test computer.

| | Test | Result |
|---|---|---|
| 1 | One wrong code, then the right one | passed |
| 2 | Two wrong codes, then the right one | passed |
| 3 | Three wrong codes: back to the login screen, cart and vehicle kept | passed |
| 4 | Resend after 30 seconds, then sign in with a pasted code | passed |
| 5 | Expired code | passed. Ten minutes were moved on in `npm test`, the browser got the server’s answer played back |
| 6 | No connection while checking | passed |
| 7 | Sign in during checkout without losing the part | passed |
| 8 | Add to cart, counter, refresh | passed |
| 9 | Buy now, next to a cart with something else in it | passed |
| 10 | Through the cart, from two shops | passed |
| 11 | Cash on delivery | passed |
| 12 | Online payment | passed with a stand-in. **Not tried in Razorpay’s own test mode: that needs your test keys** |
| 13 | Refused, closed and cancelled payments | passed with the stand-in |
| 14 | Roadside and live location without a door number | passed |
| 15 | Stock after buying and cancelling | passed |
| 16 | The order for the customer, the shop and the admin | passed |
| 17 | Quick repeated presses | passed: one order, one payment window |
| 18 | Android, iPhone, desktop | **partly**: three screen sizes in Chrome. No real phone and no Safari |

| Also run | Result |
|---|---|
| Rules and server code (`npm test`) | passed |
| Sign-in: 16 checks, buying: 44, buttons: 13, at the three sizes | all passed |
| Admin and shop owners 62, sign-in by SMS 22 | all passed |
| The copy without a server: whole site 79 at three sizes, features 121 and 122, buying 35 | all passed |
| Marketplace server: 76 server tests, journeys of customer, seller, partner and admin | all passed |

## Known limits

- **While SMS is off, the code is shown on the customer’s own screen**, so a phone number is typed and not proven. Such an account opens only on the device it was made on, and its orders say “call before you send anything”.
- Shops and the admin see new orders on the site, within a minute while a page is open. There is no email or SMS about orders on this server.
- The invoice is a page that saves as a PDF, not a GST tax invoice. Returns after delivery came later, see REPORT-OWN-STOCK-AND-RETURNS.md.
- An order for two shops has one delivery charge.
- The test notice stays until you switch “The shop is open for real orders” on.

## Going back

Cloudflare, Workers & Pages, the project, Deployments, the version before, **Rollback**. Or in Git: `git revert` and push. The version before is `c5f9061`. Shops, parts and accounts work with both. Orders made with the new version stay saved, and the old version does not show them.
