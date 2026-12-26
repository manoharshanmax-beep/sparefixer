# Report: vehicle fit, locations, checkout and orders

26 December 2026. The design, colours, pages, web addresses and part pictures are the same as before.

## What is different from the wish list

- **No shop price or stock means no order.** Such parts showed “Request quote” and “Ask about stock” (now “Notify me”) in place of “Buy now” and “Add to cart”. Both send a real question that waits in Admin, Reports. As soon as a shop adds the part with its price and stock, the buying buttons appear.
- **The address form asks for eight things**: name, mobile number, house, street, PIN code, town, district and state. The rest (second number, area, landmark, delivery instructions, type) is under “More details (optional)”.
- **Roadside delivery reaches 25 km** around Madurai, Sattur and Kovilpatti. This number is a guess, `ROADSIDE_KM` in `src/data/delivery.js`.
- **Orders were still a demonstration** on that day. Since then they are saved on the server, see [REPORT-LOGIN-AND-BUYING.md](REPORT-LOGIN-AND-BUYING.md).

## Faults found and repaired

| Seen | Cause | Repair |
|---|---|---|
| A spot in Kovilpatti got the street “Kanniyakumari” | The map calls the old highway “Varanasi - Kanniyakumari Road (Old NH7)”, and the site copied that as a street | `src/services/address.js` turns highway names into “Old NH7 highway”. A street counts only within 300 m of the pin, a town or PIN code within 5 km. Otherwise the field stays empty for the customer |
| Old street after moving the pin | Slow answers for the old spot arrived after the new one, and only empty fields were replaced | Only the newest answer counts, and it replaces everything that came from the map |
| “Kovilpatti” twice, looking the same | The saved town list came first, without districts | OpenStreetMap comes first, results show the district, equal ones are joined, the nearest is on top. The saved list is only for when the service is down, with the distance to a known city |
| “Chain and sprocket kits for Maruti Suzuki Swift 2022” | Headings added the vehicle without asking whether it has that part | The page says “This part is not applicable to your selected vehicle” and offers compatible parts, another vehicle or another search |
| “More two-wheeler parts parts” | The heading added “parts” to a name that already had it | “More in two-wheeler parts”. All 172 part pages, the categories and the main pages were read by a program for doubled words: none left |
| Parts for other years and engines in “parts for your Swift” | Year and emission stage in the maker’s text were not compared | `src/services/fitment.js` compares year, engine, gearbox and emission stage. Three answers everywhere: verified, needs checking, not compatible |
| The fit filter was off in searches and “related parts” | Each page decided for itself | One rule for all lists. “Browse all parts” switches it off and says so |
| Parts could be ordered without a price or stock | The price was meant to be confirmed by phone | See above. The demo and the server both refuse such an order |
| A vehicle vanished with one tap, and another one was chosen instead | No question, and “first in the list” | A question first, no other vehicle is chosen, cart lines are marked and never deleted, old orders keep their vehicle |
| “Customer 3210” as a name | The name was made from the phone number | “Complete your profile” once after the first sign-in: name, age (optional, with the reason) and mobile number |
| Any text was needed to cancel | One free text field | 14 reasons. Text is needed only for “Other reason”. Cancelling twice changes nothing, stock goes back once |
| “This part is no longer sold” after reloading the summary | The demo answered before the shops were loaded | It waits for them |
| The PIN code and the last purchase stayed after signing out | They were kept outside the account | Signing out clears them |

## Pictures, before on the left and after on the right

Taken on the test computer, which cannot load map pictures, so the map is dark here.

![Parts that do not belong to the vehicle](pictures/1-parts-that-do-not-belong.jpg)
![Verified parts and buttons](pictures/2-verified-and-honest-buttons.jpg)
![Place search and address](pictures/3-places-and-address.jpg)
![On a laptop](pictures/4-desktop.jpg)

## Compatibility coverage

The full list is in [COVERAGE.md](../COVERAGE.md), made by `npm run coverage`.

- 1,068 part numbers, each from a maker’s list, no number twice. 13 are new, read on Maruti Suzuki’s own part pages today.
- Only 18 are verified for an exact version, all for the Swift. The others name the model only, so they say “needs checking”, and the customer has to tick “I matched the number with my old part”.
- **Swift 2022 petrol manual: 8 verified, 40 to check.** 109 of its 131 kinds of part have no number yet.
- Popular vehicles with very few numbers: Nexon EV 1, Pulsar NS160 4, Splendor Plus 6, Nexon 7.
- More verified parts need the makers’ catalogues or a licence for their data. Nothing was guessed.

## GPS and address accuracy

Real answers of OpenStreetMap, fetched on 26 December 2026 for nine spots, and what the form makes of them:

| Spot | The map’s road | Street in the form | Town, district, PIN |
|---|---|---|---|
| Kovilpatti centre | Paruvakudi - Kovilpatti - … - Vembar Road | Paruvakudi to Vembar road | Kovilpatti, Thoothukudi, 628501 |
| Kovilpatti bus stand | Varanasi - Kanniyakumari Road (Old NH7) | Old NH7 highway, landmark Kovilpatti Town Bus Stand | Kovilpatti, Thoothukudi, 628501 |
| Kovilpatti railway station | the same | Old NH7 highway, landmark Kovilpatti railway station | Kovilpatti, Thoothukudi, 628502 |
| Bypass, west of Kovilpatti | none | empty, with a note | Kovilpatti, Tenkasi, 628502 |
| Madurai, Jaihindpuram | West Aadi Street | West Aadi Street | Madurai, Madurai, 625001 |
| Tirunelveli | Tiruvalluvar Palam | Tiruvalluvar Palam | Tirunelveli, Tirunelveli, 627001 |
| Thoothukudi | NH38 | NH38 highway | Thoothukudi, Thoothukudi, 628001 |
| Between fields near Sattur | none | empty, with a note | no town, Virudhunagar, 626205 |
| NH44 north of Sattur | NH44 | NH44 highway | Vachchakkarapatti Chattram, Virudhunagar, 626204 |

- No spot got a street or town from somewhere else.
- The exact pin is always saved with the address, and the seller and the delivery partner get the pin, so a gap in the map’s names does not send anyone to a wrong place.
- The form shows how exact the GPS was and asks to check the pin when it is worse than 100 m.
- House numbers are almost never in the map, so the customer types them.

## The 18 tests

Run in Chrome on the finished build at 390 (phone), 768 (tablet) and 1366 (laptop) pixels.

| | Test | Result |
|---|---|---|
| 01 | A removed vehicle stays away after a refresh, and no other one is picked | passed |
| 02 | Swift 2022 petrol manual: no motorcycle part on any page, search or suggestion | passed |
| 03 | From the car to a motorcycle: lists, headings and the see-through picture change at once | passed |
| 04 | A vehicle without part numbers gets an honest empty page | passed |
| 05 | A new customer sees “Complete your profile” | passed |
| 06 | It does not come back after a refresh or the next sign-in | passed |
| 07 | Pins inside Kovilpatti get their own address, or “Exact street address unavailable” | passed, see the nine spots above |
| 08 | The pin moved quickly: a slow answer for the old spot is thrown away | passed |
| 09 | Roadside order with GPS, no house or door number asked | passed |
| 10 | GPS refused: search and map do the job | passed |
| 11 | A listed reason opens no text box | passed |
| 12 | “Other reason” opens it, and it has to be filled in | passed |
| 13 | Back to a listed reason: the box is gone | passed |
| 14 | Two customers: no address, vehicle, cart or order of the other one | passed |
| 15 | A seller publishes a shop, another customer finds it in Shops and on the map | passed |
| 16 | No price or no stock: a question instead of an order, also with a hand-made checkout | passed |
| 17 | The whole journey on Android, iPhone, tablet and desktop | **partly**: passed in Chrome at the three sizes. A real Android phone and an iPhone still have to be tried by hand |
| 18 | What worked before still works | passed, see below |

| Also run | Result |
|---|---|
| Server, on a real PostgreSQL with PostGIS and the new migration | 76 of 76 |
| Website rules, part numbers and vehicles (`npm test`) | passed |
| The whole website, 78 steps, phone and laptop | passed |
| Buying, 35 steps, phone and laptop | passed |
| With the marketplace server: customer, seller, partner and admin at once, roadside delivery | passed on phone and laptop |
| The small server behind today’s site: admin, shops, photos, questions, codes by SMS | 62 and 22 steps passed, phone and laptop |

## Not tested, and known limits

- No real phone, no iPhone or Safari. GPS was played by the browser.
- No real SMS and no real payment. No refund is shown unless Razorpay confirmed it.
- **The address service on the live site still has to be tried from a real phone.** After publishing, OpenStreetMap refused the test browser (error 629), also when it was opened without Sparefixer. It had answered the same browser that morning. The site then used its saved town list, as planned. When the service does not answer, the pin is still saved and the customer types the address.
- That service is free and allows only light use, about one question a second for the whole site. With more visitors set `VITE_GEOCODER_URL`, see `.env.example`.
- Quote and stock questions wait in Admin, Reports. Nobody gets a message about them, so look there.
- Swift petrol from 2023 on stays “needs checking”: the maker’s list by version ends in 2022.

## Putting it online

1. **The website**: a push to `main`. Cloudflare builds it by itself. No new settings are needed.
2. **The database, only for the marketplace server**: `supabase/migrations/20261226000100_roadside_profile.sql` after the earlier files, with `npm --prefix backend run migrate`. It only adds columns and rules. It has **not** been run on your Supabase project. Update the database first and the server after it.

## Going back

- **Website**: Cloudflare, Workers & Pages, the project, Deployments, the version before, **Rollback**. Or in Git: `git revert` this commit and push. The version before is `a2c6a29`.
- **Saved data**: nothing has to be undone. Only an unfinished roadside checkout has to be started again.
- **Database**: the old server ignores the new columns, so they can stay.
