// npm run coverage: writes COVERAGE.md, listing what the catalogue does and does not hold.
import { readFileSync, writeFileSync } from 'node:fs';
import { CATEGORIES, PART_MAKERS, subOf } from '../src/data/categories.js';
import { logoFile, TYPES } from '../src/data/types.js';
import { applies, PART_TYPES } from '../src/data/partTypes.js';
import { finishVehicle, fitFor, nextQuestion, vehicleName } from '../src/services/fitment.js';

const read = (n) => JSON.parse(readFileSync(new URL(`../public/data/${n}.json`, import.meta.url)));
const V = read('vehicles'), all = read('parts').items, live = all.filter((p) => p.img);
const models = TYPES.flatMap((t) => Object.entries(V[t.id] || {}).flatMap(([make, ms]) => ms.map((m) => ({ type: t, make, ...m, key: [t.id, make, m.m].join('|') }))));
const withRules = new Set(all.flatMap((p) => p.rules.map((r) => r.k))), exact = new Set(all.flatMap((p) => p.rules.filter((r) => r.ok).map((r) => r.k)));
const noPhoto = models.filter((m) => !m.g.some((g) => g[3])), unchecked = models.filter((m) => m.un);
const wanted = { cars: ['Chevrolet', 'Fiat', 'Opel', 'Hindustan Motors'], twoWheelers: ['Husqvarna', 'KTM', 'Simple', 'Ather', 'OLA'], commercial: ['Force Motors', 'Volvo', 'Scania', 'Isuzu', 'BharatBenz', 'Eicher'], tractors: ['Escorts'] };
// Named in the brief of 31 December 2026 and not a kind of part here yet, with the reason.
const noKind = [['Superchargers', 'no model in this list has one from the factory'], ['Fuel tanks for cars and trucks', 'only the two-wheeler tank is there'], ['Bus body parts', 'built by the body maker for each bus, without shared part numbers'], ['Seat belts and airbags', 'safety parts: only a workshop of the maker should sell and fit them']];
const have = new Set(models.map((m) => m.make)), missingMakes = Object.values(wanted).flat().filter((m) => !have.has(m));
const makers = [...new Set(all.map((p) => p.brand))], missingMakers = PART_MAKERS.filter((m) => !makers.includes(m));
const makes = [...new Set(models.map((m) => m.make))], noLogo = makes.filter((m) => !models.some((x) => x.make === m && logoFile(m, x.type.id)));
const n = (x) => x.toLocaleString('en-IN');
const t = [];
// What a customer with one exact vehicle sees. Popular ones, so a gap here is felt first.
const pick = (type, make, name, want) => { const m = V[type][make].find((x) => x.m === name); let v = {}; for (;;) { const q = nextQuestion(m, type, v); if (q.done) return finishVehicle(type, make, m, q.values); v = { ...q.values, [q.ask]: q.options.includes(want[q.ask]) ? want[q.ask] : q.ask === 'year' ? q.options[0] : '' }; } };
const petrol = { fuel: 'Petrol', trans: 'MT' }, popular = [['car', 'Maruti Suzuki', 'Swift', { year: 2022, ...petrol }], ['car', 'Maruti Suzuki', 'Swift', { year: 2019, ...petrol }], ['car', 'Maruti Suzuki', 'Alto 800', { year: 2018, ...petrol }], ['car', 'Maruti Suzuki', 'Wagon R', { year: 2021, ...petrol }], ['car', 'Maruti Suzuki', 'Baleno', { year: 2021, ...petrol }], ['car', 'Hyundai', 'i20', { year: 2021, ...petrol }], ['car', 'Tata', 'Tiago', { year: 2021, ...petrol }], ['suv', 'Tata', 'Nexon', { year: 2021, ...petrol }], ['suv', 'Tata', 'Nexon EV', { year: 2022 }], ['suv', 'Mahindra', 'Bolero', { year: 2020, fuel: 'Diesel' }], ['bike', 'Hero', 'Splendor Plus', { year: 2021 }], ['bike', 'Bajaj', 'Pulsar NS160', { year: 2022 }], ['scooter', 'Honda', 'Activa', { year: 2020 }]].filter(([a, b, c]) => V[a]?.[b]?.some((x) => x.m === c)).map((a) => pick(...a));
const named = all.map((p) => ({ ...p, sub: subOf(p) })), shows = (v) => { const fits = named.map((p) => [p, fitFor(p, v).state]).filter(([, s]) => s !== 'no'), kinds = PART_TYPES.filter((k) => applies(k, v.type, v)), have = new Set(fits.map(([p]) => p.sub)); return { v, yes: fits.filter(([, s]) => s === 'yes'), check: fits.filter(([, s]) => s === 'maybe'), kinds, none: kinds.filter((k) => !have.has(k.name)) }; };
const swift = shows(popular[0]), listOf = (l) => [...new Set(l.map(([p]) => p.sub))].sort().join(', ');
t.push('# Catalogue coverage report', '', 'Written by `npm run coverage` from the files in `public/data`. **Sparefixer does not cover the whole Indian market.** This report says where the gaps are.', '',
  '## Summary', '', '| | Count |', '|---|---:|',
  `| Vehicle models | ${n(models.length)} |`, `| Models with a photo | ${n(models.length - noPhoto.length)} |`, `| Models with at least one listed part | ${n(models.filter((m) => withRules.has(m.key)).length)} |`, `| Models with an exact, variant-level fit | ${n(exact.size)} |`,
  `| Part numbers published | ${n(all.length)} |`, `| Part numbers with the maker's own photo or drawing | ${n(live.length)} |`, `| Kinds of part with a details page and a picture | ${PART_TYPES.length} |`, `| Parts with a printed MRP | ${n(all.filter((p) => p.mrp).length)} |`, '| Parts with a verified selling price | 0 |', '| Parts with verified stock | 0 |', '',
  '## Read this before launch', '',
  '- **Image rights are not confirmed.** Vehicle photos came with the previous Sparefixer project and are credited there to CarWale and BikeWale listings. Some show a CarWale plate. Bosch and Maruti Suzuki part images come from their catalogues. Get permission or replace them before the store trades. Manufacturer logos are trademarks and are used only to identify vehicles.',
  '- **The large part pictures are our own 3D drawings of a typical part**, not photographs of that number. Every product page says so. Where we hold the maker\'s small catalogue photo, it is the second picture.',
  '- **The six vehicle drawings** (auto rickshaw, van, truck, bus, tractor, construction) are ours too, and are used where we have no photo of the model.',
  `- **A full parts list is not the same as a part number.** All ${n(models.length)} models list every kind of part they use, but only ${n(models.filter((m) => withRules.has(m.key)).length)} have at least one maker\'s number on file. The rest send the customer to a shop with the old part.`,
  `- **${live.filter((p) => p.drawing).length} Maruti Suzuki parts show the maker's line drawing**, not a photograph. The product page says so.`,
  '- **Printed MRPs can be old.** The SKF list is from January 2022 and the Bosch brake list from June 2024.',
  '- **Model end years are partly unknown.** Where a model name carries no end year, the picker offers years up to 2026 even if sales stopped earlier.',
  '- **Engine choices for about 60 popular models** came from the earlier demo data and have not been checked against a maker source. They narrow results but never create a green tick.', '',
  '## Vehicles by type', '', '| Type | Makes | Models | Without photo | Kinds of part listed | Models with part numbers |', '|---|---:|---:|---:|---:|---:|',
  ...TYPES.map((x) => { const m = models.filter((y) => y.type.id === x.id); return `| ${x.many} | ${new Set(m.map((y) => y.make)).size} | ${m.length} | ${m.filter((y) => noPhoto.includes(y)).length} | ${PART_TYPES.filter((p) => applies(p, x.id)).length} | ${m.filter((y) => withRules.has(y.key)).length} |`; }), '',
  '## Parts by category', '', '| Category | Part numbers | Part types with no number yet |', '|---|---:|---|',
  ...CATEGORIES.map((c) => { const l = all.filter((p) => p.cat === c.id), done = new Set(l.map(subOf)); return `| ${c.name} | ${l.length} | ${c.subs.map((s) => s[0]).filter((s) => !done.has(s)).join(', ')} |`; }), '',
  '## Missing makes and makers', '', `- Vehicle makes named in the brief with no models here: ${missingMakes.join(', ') || 'none'}. Older models from before 2017 are thin across every make.`, `- Part makers held: ${makers.join(', ')}.`, `- Part makers in the brief with nothing on file: ${missingMakers.join(', ')}.`, '',
  '## Kinds of part that are not here yet', '', ...noKind.map(([a, b]) => `- ${a}: ${b}.`), '',
  `## Manufacturers without a logo (${noLogo.length})`, '', noLogo.sort().join(', '), '', `## Models without a photo (${noPhoto.length})`, '', noPhoto.map((m) => `${m.make} ${m.m}`).join(', '), '',
  `## Models with unchecked production years (${unchecked.length})`, '', 'These names were added so sellers can list parts for them. No parts or photos are held yet, and the years are not checked against a source. The page says so when one is chosen.', '', unchecked.map((m) => `${m.make} ${m.m}`).join(', '), '',
  '## What one exact vehicle shows', '', '“Verified” means the maker names that exact version, or every version of that engine. “To check” means the maker lists the model only, so the site asks for the old part number first.', '',
  '| Vehicle | Verified numbers | Numbers to check | Kinds of part it has | Kinds with no number yet |', '|---|---:|---:|---:|---:|', ...popular.map(shows).map((s) => `| ${vehicleName(s.v)}${s.v.fuel ? `, ${s.v.fuel}` : ''}${s.v.trans ? ` ${s.v.trans}` : ''} | ${s.yes.length} | ${s.check.length} | ${s.kinds.length} | ${s.none.length} |`), '',
  `**${vehicleName(swift.v)} petrol manual in detail.** Verified: ${listOf(swift.yes)}. To check: ${listOf(swift.check)}. No number yet: ${swift.none.map((k) => k.name).join(', ')}.`, '',
  '## Unverified compatibility', '', `Only ${all.filter((p) => p.rules.some((r) => r.ok)).length} parts have a match that the maker confirms for an exact version, all for the ${[...exact].map((k) => k.split('|').slice(1).join(' ')).join(', ')}. The other ${all.filter((p) => !p.rules.some((r) => r.ok)).length} are matched by model name from the maker's list and always tell the customer to check the part number.`, '');
writeFileSync(new URL('../COVERAGE.md', import.meta.url), t.join('\n'));
console.log('COVERAGE.md written');
