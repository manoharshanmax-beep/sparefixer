# Keyword themes and competitor observations

**No search-volume, difficulty or traffic numbers are included.** I had no access to Google Keyword Planner, Search Console, Semrush or Ahrefs, and I will not invent them. Everything below is either derived from SpareFixer's own catalogue structure or observed in search results on 13 Dec 2026. Validate demand in Keyword Planner (free with a Google Ads account) and, after launch, Search Console's Performance report.

## Competitor observations (public search results only)

| Competitor | What was observed | Takeaway |
|---|---|---|
| IndiaMART (m.indiamart.com) | B2B directory. Category pages per product (Car Parts, Honda/Hero/Maruti Suzuki/Hyundai/TVS/Bajaj/Royal Enfield spare parts) and per city (Chennai, Madurai, Coimbatore...). Contact-first (Call/WhatsApp), price filters, seller ratings. | Brand-and-city pages are how local parts demand is organised. SpareFixer can target the same shapes with fitment depth. |
| Boodmo | Positions itself as India's online spare-parts catalogue; trade press (Autocar Pro) described 530,000+ parts organised by body, electrical, engine, suspension, brake, transmission (figure is from an older article). | Large catalogue is not matchable at launch; compete on fitment clarity and local discovery (the shop/mechanic locator). |
| SparesHub, M2ALL (Mahindra) | Genuine-parts positioning; brand-owned store for Mahindra with doorstep delivery in 20 cities (2019 article). | "Genuine" is the main trust claim; only use it if you can prove sourcing. |
| MechKartz | Publishes buying-guide content ("Car spare parts online shopping: what every Indian car owner should know", Jul 2026) targeting "car spare parts online", "genuine/OEM/aftermarket". | Educational guides on genuine vs aftermarket and fakes are an active content angle. |

## Keyword themes to validate (no volumes claimed)

Themes come from SpareFixer's categories, vehicles in `data.js`, and the locator.

1. **Part + vehicle** (highest commercial intent, best fit to your fitment data): "brake pads for [model]", "[model] air filter", "[model] clutch plate". Needs real products per model.
2. **Part category**: brake pads, oil filter, spark plug, car battery, headlight bulb, wiper blades, suspension parts.
3. **Brand + parts**: Maruti Suzuki, Hyundai, Honda, TVS, Bajaj, Hero, Royal Enfield spare parts (mirrors IndiaMART's structure).
4. **Local / near me**: "auto spare parts shop near me", "[city] spare parts shop", "mechanic near me". Served by `/workshops`. City pages for Tamil Nadu cities should be built only with real shop data and unique content, otherwise they are doorway pages.
5. **Informational**: how to find the right part number, genuine vs aftermarket, when to replace brake pads, battery buying, service intervals.
6. **Part-number queries**: OEM/part-number searches; product pages already expose part numbers in titles/descriptions when live.

Current page-to-keyword mapping: `/` generic + brand; `/workshops` local/near me; `/category/*` part categories; `/product/*` part + vehicle + part number; `/blog/*` informational.
