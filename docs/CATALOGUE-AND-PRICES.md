# Catalogue, fitment and prices

31 December 2026. What was missing, what was built, what is connected and what is not. The numbers of the catalogue itself are in [COVERAGE.md](../COVERAGE.md), which `npm run coverage` writes again at any time.

## In short

- **No outside price service is connected.** Every one of them needs a key or a contract that only the owner of Sparefixer can get. Nothing on the site pretends otherwise.
- **Prices come from shops:** typed in, uploaded as a file, sent as an answer to a request, or read from a price list on the internet every 6, 12 or 24 hours. Each price shows its date and its source.
- **A price is never called live.** It is as new as the date beside it. After 30 days it is marked, and the shop has to confirm it.

## 1. Audit: what the site had on 31 December 2026, and what changed

| Looked for | Found | Now |
|---|---|---|
| Vehicle brands | Chevrolet, Fiat, Opel, Hindustan Motors, Premier and Daewoo missing. Few makers of trucks, buses, autos and tractors | added |
| Vehicle models | 1,218. Almost nothing from before 2017 | 1,650 |
| Variants | Exact variants for one car only, the Swift of May 2024 | unchanged: no source gives them, and none were made up |
| Parts and categories | 175 kinds in 19 categories. 25 kinds of the brief had no page | 200 kinds, each with a picture, a 3D view and a text in three languages |
| Carmakers’ own numbers | 25 Maruti Suzuki numbers. A shop could type one number for its part | a shop can type several, and the search finds all parts that carry one |
| Aftermarket equivalents | shown for the same vehicle and kind of part | unchanged, plus OES as a class of its own |
| Wrong fitment | none new. Uncertain fit was named “needs checking” | “Compatibility not verified. Please confirm with the seller.” |
| Duplicates | none: one entry for each maker and number | tested by `npm test` for vehicles too |
| Fake prices | none. 575 printed MRPs, always named as MRP | unchanged |
| Outdated prices | a shop’s price had no date | date, source, history, and a mark after 30 days |
| Pictures | 164 of 1,068 numbers have the maker’s own photo, the others a picture of the kind | unchanged |
| Inventory | none: no shop has listed a part yet | **only real shops can fill this** |
| Specifications | few. The makers’ lists do not print them | unchanged |
| Buttons and pages | no dead one found | the new pages are in the same tests |
| Features that did not exist | comparing shops by total, price lists that refresh, part requests, supplier status, price history | built, see below |

Years: 58 models and 21 older generations got their years from Wikipedia’s pages about Maruti Suzuki, Hyundai, Honda, General Motors, Renault and Nissan, Fiat, Skoda and Ford in India. The other 374 added models are real, but their years are **not checked**, and the page says so when one is chosen.

## 2. Services that sell part data in India

| Service | What it has | Prices | Stock | Access | Status here |
|---|---|---|---|---|---|
| [India SKU Register](https://indiaskuregister.com) | part numbers, sellers, alternatives, fitment | yes, as found at other sellers, without a date | no | own sign-up, prepaid, about ₹0.50 for each answer | **built, waiting for the key.** Not tested against the real service |
| [Autorox](https://autorox.ai/developers-api) | 25,000 passenger cars, 500,000 parts with fitment | yes | not mentioned | only after a demo and a contract. The technical papers are not public | nothing to build against yet |
| [TecAlliance, TecDoc](https://www.tecalliance.net) | about 100 makers in India, numbers and fitment | no selling prices | no | paid licence. Office in Chennai | contract needed |
| boodmo | large shop | on its own pages | on its own pages | no public service, and its terms forbid copying | not used |
| Koovers, SpareIt and other wholesalers | wholesale | for their customers | for their customers | direct agreement | their price list can be read as soon as they give an address |
| auto-parts-catalog (apiprofile) | European data | no | no | 100 questions a month free | not useful for Indian vehicles |

**What I would do first:** ask one or two wholesalers you already buy from for their price list as a CSV file at a fixed address. It costs nothing and gives real prices and stock. Then India SKU Register for comparing. Autorox and TecDoc are worth a call once there are orders.

## 3. How prices work

- `worker/supply.js` writes the date (`priceAt`) and the source (`priceFrom`) of a price. A browser cannot send them. Changing something else on a part does not make its price look new.
- Every change is kept, the last 60 for each part. The shop sees its own under **Products, Edit**, the admin sees all under **Suppliers and prices**.
- The product page compares only shops with the same maker and the same number: lowest total with delivery, lowest price, highest price, fastest delivery, genuine first, best stock, nearest.
- A shop is told once when prices reach 30 days, and confirms them with one press in **Inventory and prices**.
- Without a price the page says “Price unavailable” and offers “Request a quote from all shops”.

### Price lists on the internet

Admin: **Suppliers and prices**. Shop: **Price lists**. Give the address of a CSV or JSON file. The columns can be named in the usual ways:

```
part number, brand, price, mrp, stock
F 002 H23 605, Bosch, 245, 290, 12
```

A Google Sheet works: **File, Share, Publish to web, Comma-separated values**, then copy the address.

- Only parts the shop already sells are changed. Others are counted and named in the log. Add them once under **Add parts**.
- A price that doubled or halved, or is above the MRP beside it, is not taken over. It stands in the log with both numbers.
- The list is asked with “only if changed”, so an unchanged file costs nothing. At most 3 MB and 20,000 rows, 25 seconds, 6 presses of **Read now** an hour.
- After an error it tries again after 15 minutes, 1 hour and 4 hours. After 3 errors the shop and the admin get a message, after 10 it stops.
- Only public `https` addresses, checked again at every redirect.

If the supplier asks for a key, the window **Edit** shows the name of the secret to make in Cloudflare, like `FEED_KEY_1A2B3C4D`. It is sent as `Authorization: Bearer`.

### Connecting India SKU Register

1. Sign up on indiaskuregister.com and make a key. It starts with `isr_`.
2. Cloudflare, **Workers & Pages, sparefixer-website, Settings, Variables and Secrets, Add**: type **Secret**, name `ISR_API_KEY`, and paste the key there. Not in GitHub, and not in a chat.
3. Admin, **Suppliers and prices**: the tag changes to “Key set, not tried yet”. Look up one number you know.
4. The answer is shown as it came. It does not change any price. Their papers do not name the fields of an answer, so showing it to customers can only be built after one real answer was seen.

At most 100 questions a day, and the same question within a day is answered from memory.

## 4. Parts nobody lists

A customer opens **Ask all shops for a part**, from the search, a part’s page, the menu or the footer, and gives the vehicle, the part, the number, a photo, the quantity, the town and the PIN code.

- Shops see it under **Part requests** without the customer’s name and number. The admin sees everything.
- A shop answers with maker, number, price, stock and days. That puts the part on sale at the shop for that vehicle, so the customer buys it like any other part and the server checks the price.
- The customer finds the answers under **My part requests** and gets a notification.
- Requests close after 90 days and are deleted with their photo 90 days later.

New shops ask for an account on the page **Become a seller**. The admin checks the shop and makes the account under **Users**.

## 5. Fitment

| State | Text | When |
|---|---|---|
| verified | Verified fit | the maker names this exact version, or every version of that engine |
| universal | Universal | oils, tools, some accessories |
| not verified | Compatibility not verified. Please confirm with the seller. | the maker lists the model, not this exact version |
| no | Not compatible | not listed, or for another fuel, gearbox, year or generation. It cannot be bought |

Front, rear, left and right come from the maker’s own name for the part, or from the shop’s choice. **A chassis number (VIN) cannot be looked up:** no permitted service for India was found.

## 6. Changes to the database

No new table and no change to an existing one. The table `records` of the site’s own server got five new kinds of entry:

| `store` | Holds |
|---|---|
| `prices` | the last 60 prices of a part, each with date and source |
| `feeds` | price lists: address, times, last 20 tries. Never a key |
| `wants` | part requests and their answers |
| `market` | answers of India SKU Register, for 7 days |

A part (`products`) can now also hold `priceAt`, `priceFrom`, `side` and `checked`. Older parts without a date count from the day they were added. All of it is in the full backup. The marketplace server in `backend/` is not in use and was not changed.

## 7. Tests

| What | Result |
|---|---|
| `npm test`: dates, history, lists with errors, redirects, private addresses, keys that never come back, retries, requests, privacy between shops, photos, order of offers, 1,650 models, 200 kinds | passes |
| Browser, phone 390 and laptop 1366: ask, answer, buy, compare, price list, history, close | 22 of 22 steps |
| Reading a real file from the internet (GitHub) with the real server | works |
| India SKU Register | **only with a stand-in.** No key yet |
| A real supplier’s list | **not tested.** There is none yet |

Check it yourself: `npm test`, then on the site ask for a part as a customer, sign in as a shop, answer, and open **My part requests** again.

## 8. Waiting for you

| Needs | For |
|---|---|
| Shops with an account, their parts, prices and stock | everything: comparison, delivery dates, “in stock” |
| A price list address from a wholesaler | prices and stock that refresh by themselves |
| The secret `ISR_API_KEY` | looking up prices of other sellers |
| A contract with Autorox or TecAlliance | exact variants, many more numbers and carmakers’ numbers |
| A permitted VIN service | looking up a chassis number |
