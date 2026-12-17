# Sparefixer parts catalogue

## Run on Windows

Extract the ZIP. Open PowerShell in the sparefixer folder that contains package.json. Use Node.js 24 or newer. All browser dependencies are bundled.

```powershell
$env:PARTS_ADMIN_KEY = node -p "require('node:crypto').randomBytes(32).toString('hex')"
$env:PARTS_ADMIN_KEY
npm.cmd start
```

Keep the printed key private. Open http://127.0.0.1:8080/ and use the existing admin page at http://127.0.0.1:8080/#/admin under Products. The demo account alone cannot save changes. For a persistent key, set PARTS_ADMIN_KEY in a private .env file or host environment and restart. Never publish a key in a static site. Use HTTPS for remote access.

The database defaults to .sparefixer.sqlite in the server user's home. Set PARTS_DB to an absolute path on writable persistent storage outside the public folder for a hosted server. Back up the database before replacing or moving a server. Static hosting and opening index.html directly show a read-only seed. If the server API is unreachable the fallback cannot sell or write. The existing checkout and account system remain demonstrations. Orders do not take payment, reserve or decrement stock, or send fulfilment requests.

## Try a lookup

Choose Car → Maruti Suzuki → Swift → 2024 → 5MT:ZXI · Petrol · 1197 cc · May 2024 series. Use Confirmed fit to restrict the results to the exact combination. Broader choices from the original list cannot establish exact fit. A model year may span generations. Check the production month, engine code and VIN with a supplier before authorising a sale.

The original vehicle list contains 1,619 entries, including historic, imported and overlapping model labels. Four commercial models were added from Bosch India. The selectable years are browsing ranges. They do not establish production or availability. See vehicle-coverage.csv for every vehicle, reference counts and category gaps at delivery. For entries without records, customers can choose the required part group and request verification on WhatsApp. No message is sent automatically.

## What was sourced

The seed has 792 unique references and 2,892 application rows across 219 vehicle entries. Seven products have full Swift application rules for the May 2024 series. Other source applications are review candidates. Partial dates, model-family matches, OCR or table extraction issues, superseded numbers and engine differences require human review. Products without exact rules never receive a compatible badge. A positive match represents the listed application and does not establish availability. The original sample listings are excluded from the main catalogue and retained for the existing demo dashboards.

Each product links to its source in Specifications. Vehicle application links open the corresponding page where available. The seed includes 327 product images from Maruti listings and Bosch braking catalogue rows. Other cards use existing labelled illustrations or an image placeholder. Confirm publishing rights and replace with authorised supplier media before commercial use.

Manufacturer reference MRPs are available on 560 records. Bosch and SKF prices are historical, including the SKF January 2022 list and Bosch June 2024 brakes list. They are displayed separately from a selling price. The price filter uses selling price first, then reference MRP. No shop stock or selling price was supplied. Add to cart and Buy now require an exact selected fit, a verified positive selling price and positive quantity. Buy now opens the existing checkout with the current cart.

## Edit and import

In Admin → Products, use Add part, the pencil or the delete action. Add vehicle creates another independent application for the same part. Enter the key on each save. Reload other browsers to fetch edits. Shared edits require the latest revision. Import CSV / Excel accepts UTF-8 CSV or the first worksheet of an XLSX file. Download the header template and vehicle key list from the dialog. Format part numbers as text to retain leading zeroes. Supply up to 5,000 new products per batch within the 4 MB file limit. Batch validation is atomic. Use the editor for existing products.

- Repeat identical product columns for each application of the same manufacturer and number. Enter one vehicle key per row. A complete list is in assets/vehicle-keys.txt.
- name, brand, partNo, cat, kind, about and source are required. kind is OEM or Aftermarket. Use a public HTTPS URL for source and any image. oem is an optional cross-reference.
- cat must be engine, brakes, suspension, steering, clutch, transmission, electrical, battery, filters, cooling, body, lighting, ac, accessories, wheels or lubricants.
- price is the verified selling price in INR. stock is a non-negative integer. Blank means unknown. Zero units means sold out. Supply a public, non-sensitive inventoryRef with a date if either is entered. The catalogue API is public for reading.
- Each application uses vehicle, start, end, generation, fuel, engine, variant, detail, verified and fitSource. Use numeric inclusive years. Leave unknown fields blank and set verified to false. Only enter true after confirming every field. The product source is used if fitSource is omitted. Keep generation, fuel, engine and variant spelling consistent across products.
- Use node --test tests/*.test.mjs or npm.cmd test for automated checks. Source-independent tests run against an in-memory database.

## References

- [Maruti Suzuki parts](https://www.marutisuzuki.com/genuine-parts/sitemap/swift) and [Swift specifications](https://www.marutisuzuki.com/arena/swift/price)
- [Bosch India brakes](https://www.boschaftermarket.com/xrm/media/images/country_specific/in/parts_11/brakes_4/pdf_76/catalogue_bosch_breaking_systems.pdf)
- [Bosch India filters](https://www.boschaftermarket.com/xrm/media/images/country_specific/in/parts_11/pdf_8/bosch-automotive-filters-india-catalogue.pdf) and [commercial vehicle filters](https://www.boschaftermarket.com/xrm/media/images/country_specific/in/services_and_support_1/downloads_10/pdf_5/cv_filter_catalogue.pdf)
- [Bosch India wipers](https://www.boschaftermarket.com/xrm/media/images/country_specific/in/parts_11/pdf_8/bosch-wiper-blades-india-catalogue.pdf) and [spark plugs](https://www.boschaftermarket.com/xrm/media/images/country_specific/in/parts_11/spark_plugs_2/pdf_47/spark_plug_catalogue.pdf)
- [NGK India application chart](https://www.ngkntk.in/wp-content/uploads/2024/11/2W-3W-SMALLENGINE-MARINE-CONVENTIONAL-SPARK-PLUG-APPLICATION-CHART.pdf)
- [SKF India two-wheelers](https://in.promo.skf.com/acton/attachment/23418/f-bbcfce2a-8f73-4fa5-ac45-94313191d989/1/-/-/-/2W%20%263W%20Kit%20Pricelist.pdf) and [passenger vehicles](https://in.promo.skf.com/acton/attachment/23418/f-c17ee222-66c9-4884-aa9f-1b1f8eb63c6c/1/-/-/-/4W%20Kit%20Pricelist.pdf)
