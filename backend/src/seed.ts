// Brings the website's own catalogue into the database: vehicles, makers, part numbers, printed MRPs, sources and fitment.
// Safe to run again. It adds what is new and never touches prices, stock or anything an administrator changed.
import { readFile } from 'node:fs/promises';
import { CATEGORIES, subOf } from '../../src/data/categories.js';
import { TYPES, logoFile } from '../../src/data/types.js';
import { tx, type Db, type Row } from './db.ts';
import { kebab, paise } from './utils/values.ts';

// Two records carry a zero character from the maker's PDF, which a database cannot store.
const load = async (name: string) => JSON.parse((await readFile(new URL(`../../public/data/${name}.json`, import.meta.url), 'utf8')).replaceAll('\\u0000', ' '));
// Many rows in one statement. `as` lists the columns with their types.
const many = (db: Db, rows: Row[], as: string, sql: string) => db.query(sql.replace('ROWS', `jsonb_to_recordset($1::jsonb) as x(${as})`), [JSON.stringify(rows)]);
const cc = (s: string) => { const m = String(s || '').match(/([\d.]+)\s*(cc|L)\b/i); return m ? Math.round(/cc/i.test(m[2]) ? +m[1] : +m[1] * 1000) : null; };

export async function seed(say: (s: string) => void = console.log) {
  const vehicles = await load('vehicles'), parts = await load('parts');
  await tx(async (db) => {
    await db.query('set local search_path = public, extensions');
    await many(db, TYPES.map((t: Row, i: number) => ({ id: t.id, name: t.label, many: t.many, position: i })), 'id text, name text, many text, position int', 'insert into vehicle_types (id, name, many, position) select id, name, many, position from ROWS on conflict (id) do nothing');
    const models: Row[] = [], gens: Row[] = [], variants: Row[] = [], brands = new Map<string, Row>();
    for (const [type, makes] of Object.entries(vehicles) as [string, Row][]) for (const [make, list] of Object.entries(makes)) {
      if (!brands.has(make)) brands.set(make, { name: make, logo: logoFile(make, type) });
      for (const m of list as Row[]) {
        const key = { type, make, model: m.m };
        models.push({ ...key, ev: !!m.ev, un: !!m.un, lookalike: m.like || null, position: models.length });
        m.g.forEach(([name, a, b, photo, cutout]: any[], i: number) => gens.push({ ...key, name, a, b, photo: photo || '', cutout: !!cutout, position: i }));
        (m.v || []).forEach((name: string, i: number) => variants.push({ ...key, series: '', name, fuel: name.match(/Petrol|Diesel|CNG|Electric|Hybrid/)?.[0] || '', engine: name.match(/[\d.]+\s?(?:L|cc|kWh)\b/)?.[0] || '', cc: cc(name), trans: name.match(/\b(MT|AMT|AT|CVT|IVT|DCT|DSG)\b/)?.[0] || '', a: null, b: null, exact: false, position: i }));
        (m.x || []).forEach(([a, b, series, fuel, engine, name]: any[], i: number) => variants.push({ ...key, series, name, fuel, engine, cc: cc(engine), trans: name.split(':')[0], a, b, exact: true, position: i }));
      }
    }
    const AT = 'join vehicle_brands b on b.name = x.make join vehicle_models m on m.brand_id = b.id and m.type_id = x.type and m.name = x.model';
    await many(db, [...brands.values()], 'name text, logo text', 'insert into vehicle_brands (name, logo) select name, logo from ROWS on conflict (name) do nothing');
    const fresh = new Set((await many(db, models, 'type text, make text, model text, ev boolean, un boolean, lookalike jsonb, position int', 'insert into vehicle_models (type_id, brand_id, name, is_electric, years_unchecked, lookalike, position) select x.type, b.id, x.model, x.ev, x.un, x.lookalike, x.position from ROWS join vehicle_brands b on b.name = x.make on conflict (type_id, brand_id, name) do nothing returning id')).rows.map((r) => r.id));
    await many(db, gens, 'type text, make text, model text, name text, a int, b int, photo text, cutout boolean, position int', `insert into vehicle_generations (model_id, name, year_from, year_to, photo, cutout, position) select m.id, x.name, x.a, x.b, x.photo, x.cutout, x.position from ROWS ${AT} on conflict (model_id, name, year_from) do nothing`);
    if (fresh.size) {
      await many(db, variants.filter((v) => v.engine), 'type text, make text, model text, engine text, cc int, fuel text', `insert into vehicle_engines (model_id, label, capacity_cc, fuel) select distinct on (m.id, x.engine, x.fuel) m.id, x.engine, x.cc, x.fuel from ROWS ${AT} on conflict (model_id, label, fuel) do nothing`);
      await db.query(`insert into vehicle_variants (model_id, engine_id, series, name, fuel, transmission, year_from, year_to, exact, position) select m.id, e.id, x.series, x.name, x.fuel, x.trans, x.a, x.b, x.exact, x.position from jsonb_to_recordset($1::jsonb) as x(type text, make text, model text, series text, name text, fuel text, engine text, trans text, a int, b int, exact boolean, position int) ${AT} left join vehicle_engines e on e.model_id = m.id and e.label = x.engine and e.fuel = x.fuel where m.id = any($2)`, [JSON.stringify(variants), [...fresh]]);
    }
    say(`${models.length} vehicle models, ${gens.length} generations, ${variants.length} variants (${fresh.size} models new)`);

    await many(db, CATEGORIES.map((c: Row, i: number) => ({ id: c.id, name: c.name, pic: c.pic, position: i })), 'id text, name text, pic text, position int', 'insert into categories (id, name, pic, position) select id, name, pic, position from ROWS on conflict (id) do nothing');
    await many(db, CATEGORIES.flatMap((c: Row) => c.subs.map(([name]: string[], i: number) => ({ cat: c.id, name, position: i }))), 'cat text, name text, position int', 'insert into subcategories (category_id, name, position) select cat, name, position from ROWS on conflict (category_id, name) do nothing');
    await many(db, [...new Set(parts.items.map((p: Row) => p.brand))].map((name) => ({ name, own: /Genuine Parts$/.test(String(name)) })), 'name text, own boolean', 'insert into manufacturers (name, is_vehicle_maker, verified) select name, own, true from ROWS on conflict (name) do nothing');
    await many(db, parts.sources.map((url: string) => ({ url })), 'url text', 'insert into product_sources (url) select url from ROWS on conflict (url) do nothing');
    const rows = parts.items.map((p: Row, i: number) => ({ ref: p.id, slug: kebab([p.brand, p.name, p.partNo].join(' ')), name: p.name, cat: p.cat, sub: subOf(p) || null, brand: p.brand, part_no: p.partNo, kind: p.kind, about: p.about || '', mrp: p.mrp > 0 ? paise(p.mrp) : null, source: parts.sources[p.src], img: p.img || '', drawing: !!p.drawing, i }));
    const added = (await many(db, rows, 'ref text, slug text, name text, cat text, sub text, brand text, part_no text, kind text, about text, mrp bigint, source text, i int', `insert into products (ref, slug, name, category_id, subcategory_id, manufacturer_id, part_no, kind, about, mrp_paise, source_id, verification, created_at)
      select x.ref, x.slug, x.name, x.cat, s.id, m.id, x.part_no, x.kind, x.about, x.mrp, src.id, 'verified', now() + x.i * interval '1 microsecond' from ROWS join manufacturers m on m.name = x.brand left join subcategories s on s.category_id = x.cat and s.name = x.sub left join product_sources src on src.url = x.source on conflict do nothing returning ref`)).rows.map((r) => r.ref);
    const isNew = new Set(added);
    await many(db, rows.filter((r: Row) => r.img && isNew.has(r.ref)).map((r: Row) => ({ ref: r.ref, path: r.img, kind: r.drawing ? 'drawing' : 'maker' })), 'ref text, path text, kind text', 'insert into product_images (product_id, path, kind) select p.id, x.path, x.kind from ROWS join products p on p.ref = x.ref');
    const rules = parts.items.filter((p: Row) => isNew.has(p.id)).flatMap((p: Row) => p.rules.map((r: Row, i: number) => { const [type, make, model] = r.k.split('|'); return { ref: p.id, type, make, model, note: r.d || '', y0: r.y0 || null, y1: r.y1 || null, fuel: r.fuel || '', engine: r.engine || '', gen: r.gen || '', series: r.generation || '', variant: r.variant || '', ok: !!r.ok, source: parts.sources[r.s], position: i }; }));
    const linked = (await many(db, rules, 'ref text, type text, make text, model text, note text, y0 int, y1 int, fuel text, engine text, gen text, series text, variant text, ok boolean, source text, position int', `insert into product_compatibility (product_id, model_id, note, year_from, year_to, fuel, engine, gen, series, variant, confirmed, source_id, position) select p.id, m.id, x.note, x.y0, x.y1, x.fuel, x.engine, x.gen, x.series, x.variant, x.ok, src.id, x.position from ROWS ${AT} join products p on p.ref = x.ref left join product_sources src on src.url = x.source`)).rowCount;
    if (linked !== rules.length) throw Error(`${rules.length - linked!} compatibility records name a vehicle that is not in the list`);
    say(`${rows.length} parts, ${parts.items.reduce((n: number, p: Row) => n + p.rules.length, 0)} compatibility records, ${parts.sources.length} sources (${added.length} parts new)`);
  });
}
