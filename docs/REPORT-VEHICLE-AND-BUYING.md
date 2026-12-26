# Report: one vehicle, and pages that sell first

27 December 2026. Colours, fonts, menus and animations are the same as before.

## What still keeps parts from being bought

**sparefixer.com has no shop and no stock yet.** So no part has a real price, and none was made up. Every button below works as soon as a shop has a part with a price and a stock count. The quickest way: Admin, Add shop, then Add parts, **Download price list**, fill in price and stock, **Upload filled list**.

## Faults, causes and repairs

| Fault | Cause | Repair |
|---|---|---|
| “All Swift parts” asked for the vehicle again | The link opened the general Swift page, which did not look at the chosen vehicle and only offered “This is my vehicle” | It opens the parts of the vehicle in use. The model page and `/vehicle?model=…` do the same |
| A saved vehicle had to be entered again | Search, model and part pages only knew the vehicle in use, not the garage | “Use my Swift 2022” brings it back with one press |
| No way to remove the vehicle from its own page | It was only in the account | Change vehicle, Remove vehicle and My garage are on every vehicle page |
| “What do you drive?” on the homepage, with a vehicle chosen | The section never looked at it | Parts to buy for the vehicle come first. That section moves down as “Parts for another vehicle” |
| One part listed several times | The catalogue’s entry and every shop’s copy were all shown | One card for each part, at the cheapest shop. The other shops are on its page |
| “Request price” and “Check availability” everywhere | Two enquiry forms on every part without a seller | One **Notify me**. Signed in it is one press without a form, and the message comes by itself when any shop starts selling the part. The shop is told that a customer waits |
| Waiting customers were not told about a new shop | Only the same shop’s own entry was watched | Every shop that has the part counts |
| Nothing was offered in place of a part that is sold out | Only the part’s own shop was looked at | “In stock now for your Swift”: the same part from another shop, then other makers’ parts that fit. In the cart too |
| Buying controls far down the page (1,400 to 2,400 pixels on a phone) | A full-width picture, tiles and reading text came first | Parts to buy come first in lists, categories, search and part pages. Reading is below |
| Pictures too large | They grew to the size of the image file | 230 pixels high on a phone (was 357), 340 on a tablet, lower on a computer |
| No delivery estimate on parts | The page looked at the shop, but the days are in Website settings | On cards, the part’s page and the payment page. The PIN comes from the saved address |
| Filter counts too high when several shops sell a part | Copies were counted | Counted once |
| Name asked again after the first order | The profile window did not know the address | A first address names the account. The optional age no longer opens a window by itself, and “Not now” is remembered |
| One step too many for a first order | The summary repeated what was just typed | Buy now: address, payment, confirmed. The payment page has the parts, the vehicle, delivery and the full price. Later orders: confirm address, payment, confirmed |
| Slow to put stock on the site | One part at a time | The price list |

## Tests

In Chrome on test shops with test prices, on Cloudflare’s own runtime.

| Test | Result |
|---|---|
| The whole journey: vehicle once, twelve areas, refresh, sign-in, buy, buy again, emptied browser, price list, notify, sold out in the cart, dashboards | 48 of 48 at 390, 768 and 1366 pixels |
| 49 pages with a vehicle chosen, at 320, 360, 390, 768 and 1366 pixels | no page asks for it, none is wider than the screen, no part twice in a list |
| The 18 login and buying tests | 71 of 71 with SMS and payment stand-ins, 62 of 62 without |
| Admin and shops 62, SMS 22, whole site without a server 80, features 121 and 122, buying 35 | all passed |
| Marketplace version: four journeys, 76 server tests | all passed |

## Known limits

- **Not tried:** a real phone, Safari, real SMS, real Razorpay. That is why the site stays in test mode. The switch is in Admin, Website settings.
- Prices show once a vehicle is chosen, as asked in the first specification.
- 164 parts have a photo of the maker, small and not sharp. The others show a picture of the kind of part. Shops can add their own photos.
- Without SMS an account opens only on the device it was made on.
- Someone who signs out leaves nothing on the device, the vehicle included. It is back after signing in.

## Going back

The version before is `089a816`. The database did not change.
