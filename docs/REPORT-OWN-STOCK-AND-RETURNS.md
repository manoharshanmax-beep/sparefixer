# Report: selling your own stock, returns, pickup and invoices

27 December 2026. Colours, fonts, menus and animations are the same as before.

## Added the same day: every part can be ordered

Buy now no longer waits for a shop to list a part. Without one the order comes to the admin, who gets the part from a shop and sets the price when confirming. The customer reads the price and can cancel. Nothing is made up: no price, date or stock is shown before it is known, and such an order cannot be paid online.

Tests: 30 checks of this journey on a site without any shop, at 390 and 1366 pixels, and a new part in `npm test`.

## Why nothing could be bought before

Buy now shows on a part once somebody sells it with a price and a stock count. **On the live site nobody did: 0 shops, 0 priced parts.** Until now that also needed a shop with a place on the map first. Prices and stock are yours to give, so none were made up.

**Do this once:** Admin, Our stock. Fill in your address, type how many pieces you have, press “Put 575 parts on sale”. Or set parts one by one.

## What is new

| Asked for | What it does now |
|---|---|
| Sparefixer sells without other shops | Admin, Our stock: its own stock, with address, phone, GST number, pickup and a “stop selling” switch |
| Many prices at once | From the printed MRP with your discount, from an Excel list, or one by one. 575 parts are saved in a few seconds |
| Buy now opens the checkout | No window to choose a shop any more. It takes the lowest price; the other shops are on the part's page |
| MRP, price, discount, stock, date | On every card and part page, for example “10% off”, “Only 4 left at Sparefixer, Madurai”, “Delivery by Wed, 30 Dec” |
| Home delivery or store pickup | The customer chooses. Pickup has no delivery charge and its own steps |
| Tracking | Courier, number and link from the seller. The customer's order pages refresh every half minute |
| Invoices | A page for each shop's part of an order, for the customer, that shop and the admin only |
| Returns and refunds | Asked, accepted or refused, part back, then money or a replacement. Stock goes up only if the part can be sold again |
| Payments | A page for the admin and for each seller: paid online, cash collected, to collect, paid back |
| Admin | Orders by state, products with seller, price and stock, and a list of what is missing before you open |

Login at the checkout, three OTP tries, addresses, PIN check, Razorpay, cash on delivery, cancelling, saved cart and vehicle were there before, and were tested again.

## Rules the server keeps

- A cash refund needs a reference. An online refund is “paid back” only after Razorpay says so. If Razorpay refuses one, the admin can record another way.
- Nobody returns more than was bought, after the days are over, or for somebody else's order.
- Only the admin can sell as Sparefixer. A seller's price list cannot touch another shop.
- A price from the MRP is rounded down, so it is never above the MRP.

Found while testing: one empty row in a price list stopped the whole list. It is now named and skipped.

## Tests

In Chrome on test data, on Cloudflare's own runtime.

| Test | Result |
|---|---|
| Own stock to refund: 575 parts on sale, vehicle, Buy now, OTP, refused PIN, order, courier, invoice, delivered, return, refund, pickup, payments, stop selling | 47 of 47 at 390, 768 and 1366 pixels |
| Vehicle once, then buying | 48 of 48 at 390 and 1366 |
| Login and buying | 71 of 71 with SMS and payment stand-ins, 62 of 62 without |
| Every page at 390, 768 and 1366 | none is wider than the screen |
| Admin and shops 62, SMS 22, site without a server 80, features 121 and 122, buying 35 | all passed |
| Marketplace version: four journeys, 76 server tests | all passed |
| `npm test` | passed, with new checks for own stock, pickup, courier, invoices, returns and refunds |

## Known limits

- **The test notice is still there.** It goes away when you switch on “The shop is open for real orders” in Admin, Website settings. That is your decision, because from then on people expect their parts.
- **Not tried:** a real phone, Safari, real SMS, real Razorpay. UPI and cards need your Razorpay keys, codes by SMS need the SMS key.
- Tracking shows what the seller enters. There is no live position of a parcel.
- The invoice is a bill, not a GST tax invoice.
- Photos cannot be added to a return.

## Going back

The version before is `289e818`. The database was not changed; new orders only carry more details.
