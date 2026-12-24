// The parts catalogue, shops' offers of those parts, and search.
import { likeness, words, findVehicle } from '../../../src/services/search.js';
import { all, one, pool, type Db, type Row } from '../db.ts';
import type { Me } from '../middleware/auth.ts';
import { remember, forget } from '../utils/cache.ts';
import { notFound, Problem } from '../utils/errors.ts';
import { kebab, paise, partKey, rupees, type Vehicle } from '../utils/values.ts';
import { photoUrl } from './files.ts';
import { checkVehicle, findModel, fitOf, partsFor, RULES, vehicleData } from './vehicles.ts';

// A shop's offer is public when the shop is open to the public and the part is not hidden.
export const OPEN_SHOP = `s.status = 'approved' and s.deleted_at is null and not s.closed`;
export const OPEN_OFFER = `i.deleted_at is null and not i.hidden and ${OPEN_SHOP} and p.deleted_at is null and not p.hidden and p.verification <> 'rejected'`;
export const SEEN = `p.deleted_at is null and not p.hidden and p.verification <> 'rejected'`;

const PRODUCT = `select p.id as pid, p.ref as id, p.slug, p.name, mk.name as brand, mk.logo as "brandLogo", p.part_no as "partNo", p.oem_no as oem, p.alt_part_nos as "altNos", p.category_id as cat, coalesce(sc.name, '') as sub, p.kind, p.about, p.mrp_paise, p.gst_bps, p.hsn,
  p.warranty, p.contents, p.fitting, p.length_mm, p.width_mm, p.height_mm, p.weight_g, p.returnable, p.is_universal as universal, p.hidden, p.verification, src.url as source,
  coalesce((select json_agg(json_build_array(x.name, x.value) order by x.position) from product_specifications x where x.product_id = p.id), '[]') as specs,
  coalesce((select json_agg(json_build_object('path', x.path, 'kind', x.kind) order by x.position) from product_images x where x.product_id = p.id), '[]') as images`;
const FROM = `from products p join manufacturers mk on mk.id = p.manufacturer_id left join subcategories sc on sc.id = p.subcategory_id left join product_sources src on src.id = p.source_id`;

// The fields the website already uses. Unknown values are left out, never guessed.
export function productJson(r: Row): Row {
  const maker = r.images.find((x: Row) => x.kind !== 'photo');
  const out: Row = { ...r, mrp: rupees(r.mrp_paise), gst: r.gst_bps == null ? null : r.gst_bps / 100, photos: r.images.filter((x: Row) => x.kind === 'photo').map((x: Row) => photoUrl(x.path)), img: maker?.path || '', drawing: maker?.kind === 'drawing' || undefined,
    size: r.length_mm && r.width_mm && r.height_mm ? { length: r.length_mm, width: r.width_mm, height: r.height_mm } : null, weight: r.weight_g };
  for (const k of ['pid', 'mrp_paise', 'gst_bps', 'images', 'length_mm', 'width_mm', 'height_mm', 'weight_g']) delete out[k];
  for (const k of Object.keys(out)) if (out[k] === '' || out[k] == null || (Array.isArray(out[k]) && !out[k].length && k !== 'photos' && k !== 'rules')) delete out[k];
  if (!out.universal) out.universal = false;
  return out;
}
// The whole catalogue in the compact form the website loads once and keeps.
// shortcut: one file for every part, fine to about 10,000 parts. After that the lists must use /products, which is paged.
export const catalogueDump = () => remember('catalogue', 300, async () => {
  const rows = await all(`${PRODUCT}, ${RULES} as rules ${FROM} where ${SEEN} order by p.created_at, p.ref`);
  const sources: string[] = [], at = new Map<string, number>(), index = (u: string) => { if (!at.has(u)) { at.set(u, sources.length); sources.push(u); } return at.get(u)!; };
  const urls = new Map((await all('select id, url from product_sources')).map((s) => [s.id, s.url]));
  const items = rows.map((r) => { const { source, verification, hidden, slug, brandLogo, ...p } = productJson(r); return { ...p, ...(source && { src: index(source) }), ...(verification !== 'verified' && { pending: true }), rules: r.rules.map(({ src, ...x }: Row) => (src ? { ...x, s: index(urls.get(src)!) } : x)) }; });
  return { sources, items };
});
export const catalogueChanged = () => forget('catalogue', 'words');

export const OFFER = `select i.id, p.ref as "from", i.shop_id as "shopId", s.seller_id as "sellerId", i.sku, i.price_paise, i.mrp_paise, i.stock, i.reserved, i.low_stock_at as "lowAt", i.paused, i.hidden, i.about, i.warranty, i.contents, i.fitting, i.photos, i.created_at`;
export function offerJson(r: Row): Row {
  const { price_paise, mrp_paise, stock, reserved, photos, created_at, ...rest } = r;
  const out: Row = { ...rest, price: rupees(price_paise), mrp: rupees(mrp_paise), stock: stock == null ? null : stock - reserved, photos: photos.map(photoUrl), at: +created_at };
  for (const k of ['about', 'warranty', 'contents', 'fitting', 'sku']) if (!out[k]) delete out[k]; // the catalogue's own words are used then
  return out;
}
// What customers see. The shelf count and what is held for others stay private.
export const publicOffers = (shopId?: string, id?: string) => all(`${OFFER} from shop_inventory i join shops s on s.id = i.shop_id join products p on p.id = i.product_id where ${OPEN_OFFER} and ($1::uuid is null or i.shop_id = $1) and ($2::uuid is null or i.id = $2) order by i.created_at desc`, [shopId || null, id || null]).then((l) => l.map((r) => { const { sku, lowAt, ...o } = offerJson(r); return o; }));

export interface Find { q?: string; vehicle?: Vehicle | null; cat?: string; sub?: string; maker?: string; kind?: string; inStock?: boolean; min?: number; max?: number; near?: { lat: number; lng: number; km: number } | null; sort?: 'best' | 'price' | 'distance' | 'name'; all?: boolean; page: number; size: number }
const STOP = new Set('for the a an and of in to my with near me part parts spare price buy online genuine'.split(' '));
const stem = (w: string) => (w.length > 3 ? w.replace(/(sses)$/, 'ss').replace(/([^s])s$/, '$1') : w);

// Every word used in the catalogue, so "sprak plug" can be read as "spark plug".
const wordList = () => remember('words', 300, async () => (await all(`select distinct w from products p join manufacturers m on m.id = p.manufacturer_id left join subcategories s on s.id = p.subcategory_id join categories c on c.id = p.category_id, unnest(regexp_split_to_array(lower(concat_ws(' ', p.name, m.name, s.name, c.name)), '[^a-z]+')) w where length(w) > 2 and ${SEEN}`)).map((r) => r.w as string));
// Understands "Swift 2022 brake pads": finds the vehicle in the text, and searches the rest.
export async function understand(q: string) {
  const vehicles = await vehicleData(), found: any = findVehicle(q, vehicles), list = await wordList();
  let terms: string[] = (words(q) as string[]).filter((w) => !STOP.has(w) && !found?.used.has(w) && !(found && +w === found.year)).map(stem);
  // "Splendor" alone names a family of models: Splendor Plus, Super Splendor and so on.
  const family: { type: string; make: string; model: string }[] = [], known = (t: string) => list.some((w) => likeness(t, w) === 1);
  if (!found?.model) for (const t of terms.filter((x) => x.length > 4 && !known(x))) {
    for (const type in vehicles) for (const make in vehicles[type]) if (!found || found.make === make) for (const m of vehicles[type][make]) if ((words(m.m) as string[]).some((w) => likeness(t, w) === 1)) family.push({ type, make, model: m.m });
    if (family.length) { terms = terms.filter((x) => x !== t); break; }
  }
  return { terms, family, vehicle: found?.model ? { type: found.type as string, make: found.make as string, model: found.model.m as string, year: found.year as number | null } : null, make: found && !found.model ? { type: found.type as string, make: found.make as string } : null };
}
export async function findProducts(f: Find) {
  const seen = f.q ? await understand(f.q) : { terms: [] as string[], family: [], vehicle: null, make: null }, key = partKey(f.q || '');
  // A vehicle named in the text counts for this search. Otherwise the chosen one does.
  const named = seen.vehicle && ({ ...seen.vehicle, gen: '', generation: '', fuel: '', engine: '', trans: '', variant: '' } as unknown as Vehicle);
  const same = named && f.vehicle && named.model === f.vehicle.model && named.make === f.vehicle.make && (!named.year || named.year === f.vehicle.year);
  const v = named && !same ? named : f.vehicle || null;
  const fits = v ? await partsFor(v) : null;
  const args: unknown[] = [], $ = (x: unknown) => { args.push(x); return '$' + args.length; };
  const where = [SEEN];
  if (f.cat) where.push(`p.category_id = ${$(f.cat)}`);
  if (f.sub) where.push(`sc.name = ${$(f.sub)}`);
  if (f.maker) where.push(`mk.name = ${$(f.maker)}`);
  if (f.kind) where.push(`p.kind = ${$(f.kind)}`);
  const code = key.length > 3 ? `(p.part_key like ${$('%' + key + '%')} or p.search_text like ${$('%' + key + '%')})` : 'false';
  // Each word must be there, as typed or as the nearest words the catalogue uses.
  const list = seen.terms.length ? await wordList() : [], like = (w: string) => `p.search_text like ${$('%' + w.replace(/[%_\\]/g, '\\$&') + '%')}`;
  const loose = seen.terms.map((t) => { const near = list.filter((w) => likeness(t, w) > 0).sort((a, b) => likeness(t, b) - likeness(t, a)).slice(0, 10); return `(${[t, ...near.filter((w) => !w.includes(t))].map(like).join(' or ')})`; });
  if (f.q?.trim()) where.push(`(${code} or (${loose.join(' and ') || (seen.vehicle || seen.make || seen.family.length ? 'true' : 'false')}))`);
  if (seen.family.length) where.push(`(${code} or p.is_universal or exists (select 1 from product_compatibility c join vehicle_models m on m.id = c.model_id join vehicle_brands b on b.id = m.brand_id where c.product_id = p.id and m.type_id || '|' || b.name || '|' || m.name = any(${$(seen.family.map((x) => `${x.type}|${x.make}|${x.model}`))})))`);
  if (seen.make) where.push(`(${code} or p.is_universal or exists (select 1 from product_compatibility c join vehicle_models m on m.id = c.model_id join vehicle_brands b on b.id = m.brand_id where c.product_id = p.id and b.name = ${$(seen.make.make)}))`);
  const good = fits ? `(p.is_universal or p.id = any(${$([...fits.confirmed, ...fits.check])}::uuid[]))` : 'true', sure = fits ? `(p.id = any(${$(fits.confirmed)}::uuid[]))` : 'false';
  // Only parts listed for the vehicle, unless the visitor asks to see everything.
  if (fits && (!f.all || named)) where.push(`(${good}${f.q ? ` or ${code}` : ''})`);
  const near = f.near ? `st_distance(l.location, st_makepoint(${$(f.near.lng)}, ${$(f.near.lat)})::geography)` : 'null::float8';
  const offers = `left join lateral (select count(*)::int as offers, min(i.price_paise) as low, bool_or(coalesce(i.stock, 0) - i.reserved > 0 and not i.paused) as stocked, min(${near}) as metres from shop_inventory i join shops s on s.id = i.shop_id join shop_locations l on l.shop_id = s.id
    where i.product_id = p.id and i.deleted_at is null and not i.hidden and ${OPEN_SHOP}${f.near ? ` and st_dwithin(l.location, st_makepoint($${args.length - 1}, $${args.length})::geography, ${$(f.near.km * 1000)})` : ''}) o on true`;
  if (f.inStock) where.push('o.stocked');
  if (f.min) where.push(`o.low >= ${$(paise(f.min))}`);
  if (f.max) where.push(`o.low <= ${$(paise(f.max))}`);
  const text = seen.terms.join(' ');
  const rank = `(case when ${code} then 100 else 0 end) + (case when ${sure} then 6 when ${fits ? good : 'false'} then 3 else 0 end)${text ? ` + 4 * extensions.word_similarity(${$(text)}, lower(p.name))` : ''} + (case when o.stocked then 1.5 when o.offers > 0 then 0.5 else 0 end) + (case when o.metres < 10000 then 1 else 0 end)`;
  const order = { best: `${rank} desc, p.name, p.ref`, price: 'o.low nulls last, p.name, p.ref', distance: 'o.metres nulls last, p.name, p.ref', name: 'p.name, p.ref' }[f.sort || 'best'];
  const rows = await all(`${PRODUCT}, ${RULES} as rules, o.offers, o.low, o.stocked, o.metres, count(*) over ()::int as total ${FROM} ${offers} where ${where.join(' and ')} order by ${order} limit ${$(f.size)} offset ${$((f.page - 1) * f.size)}`, args);
  return {
    total: rows[0]?.total || 0, page: f.page, size: f.size, understood: { vehicle: seen.vehicle, make: seen.make?.make || null, family: seen.family.length ? { make: seen.family[0].make, models: seen.family.map((x) => x.model) } : null, words: seen.terms },
    items: rows.map(({ offers: n, low, stocked, metres, total, rules, ...r }) => { const p = productJson({ ...r, rules }), fit = v || p.universal ? fitOf(p as any, v) : null; return { ...p, fit, offers: n, lowestPrice: fit && fit !== 'no' ? rupees(low) : null, inStock: !!stocked, metres: metres == null ? null : Math.round(metres) }; }),
  };
}

// The part, and every shop that sells it. `id` is the part's own id or the id of one shop's offer.
export async function productDetail(id: string, vehicle: Vehicle | null, near: { lat: number; lng: number } | null) {
  const row = await one(`${PRODUCT}, ${RULES} as rules ${FROM} where ${SEEN} and (p.ref = $1 or p.id = (select product_id from shop_inventory where id::text = $1 and deleted_at is null))`, [id]);
  if (!row) throw notFound('That part');
  const product = productJson(row), fit = vehicle || product.universal ? fitOf(product as any, vehicle) : null, priced = fit && fit !== 'no';
  const offers = await all(`${OFFER}, s.name as "shopName", s.slug as "shopSlug", l.city, s.delivers, s.pickup, case when $2::float8 is null then null else round(st_distance(l.location, st_makepoint($3, $2)::geography)) end as metres,
      (select round(avg(stars), 1) from reviews r where r.shop_id = s.id and not r.hidden) as rating, (select count(*)::int from reviews r where r.shop_id = s.id and not r.hidden) as ratings
    from shop_inventory i join shops s on s.id = i.shop_id join shop_locations l on l.shop_id = s.id join products p on p.id = i.product_id where ${OPEN_OFFER} and i.product_id = $1 order by metres nulls last, i.price_paise nulls last`, [row.pid, near?.lat ?? null, near?.lng ?? null]);
  return { product, fit, offers: offers.map((o) => { const { sku, lowAt, ...x } = offerJson(o); return priced ? x : { ...x, price: null, mrp: null, locked: true }; }) };
}

export async function suggest(q: string) {
  const { terms, vehicle, make } = await understand(q), out: Row[] = [], fits = (t: string, name: string) => (words(name) as string[]).some((w) => likeness(t, w) > 0);
  if (/\b(mechanic|garage|workshop|puncture|repair)/i.test(q)) out.push({ kind: 'Services', label: 'Mechanics near me', to: '/mechanics' });
  if (vehicle) out.push({ kind: 'Vehicle', label: `${vehicle.make} ${vehicle.model}`, to: `/brands/${vehicle.type}/${encodeURIComponent(vehicle.make)}/${encodeURIComponent(vehicle.model)}` });
  else if (make) out.push({ kind: 'Brand', label: make.make, to: `/brands/${make.type}/${encodeURIComponent(make.make)}` });
  if (terms.length) for (const s of await all('select s.name, s.category_id as cat from subcategories s join categories c on c.id = s.category_id where not c.hidden order by c.position, s.position')) if (terms.every((t) => fits(t, s.name))) { out.push({ kind: 'Part', label: s.name, to: `/categories/${s.cat}?sub=${encodeURIComponent(s.name)}` }); if (out.length > 4) break; }
  out.push(...(await all(`select 'Shop' as kind, s.name || ', ' || l.city as label, '/shops/' || s.slug as to from shops s join shop_locations l on l.shop_id = s.id where ${OPEN_SHOP} and ($1 operator(extensions.<%) lower(s.name) or lower(s.name) like '%' || $1 || '%') limit 3`, [q.toLowerCase().trim()])));
  const { items } = await findProducts({ q, page: 1, size: 5 });
  return [...out, ...items.map((p: Row) => ({ kind: 'Part', id: p.id, label: p.name, note: `${p.brand} ${p.partNo}` }))];
}
export const popular = () => remember('popular', 600, () => all(`select min(query) as query, count(*)::int as times from search_history where created_at > now() - interval '30 days' and results > 0 group by lower(query) having count(*) >= 3 order by 2 desc limit 8`));

// Bought together: only from orders of at least two different customers, never a guess.
export const together = (ref: string) => remember(`together:${ref}`, 600, () => all(`select p.ref as id, count(distinct o.user_id)::int as times from products x join order_items a on a.product_id = x.id join order_items b on b.order_id = a.order_id and b.product_id <> a.product_id join orders o on o.id = a.order_id
  join products p on p.id = b.product_id where x.ref = $1 and o.status not in ('cancelled', 'payment_pending') and p.deleted_at is null and not p.hidden and p.verification <> 'rejected' group by p.ref having count(distinct o.user_id) >= 2 order by 2 desc, 1 limit 6`, [ref]));

// ---- Writing parts ----
export interface PartInput { name: string; brand: string; partNo: string; oem: string; altNos: string[]; cat: string; sub: string; kind: 'OEM' | 'Aftermarket'; about: string; mrp: number | null; gst: number | null; hsn: string; warranty: string; contents: string; fitting: string; specs: [string, string][]; universal: boolean; rules: Row[]; returnable: boolean | null; size: { length: number; width: number; height: number } | null; weight: number | null }
export async function manufacturer(name: string, db: Db = pool) {
  const known = await one('select id from manufacturers where lower(name) = lower($1)', [name.trim()], db);
  return known?.id || (await one('insert into manufacturers (name) values ($1) on conflict (name) do update set name = excluded.name returning id', [name.trim()], db))!.id;
}
export const partByNumber = (brand: string, partNo: string, db: Db = pool) => one(`select p.id, p.ref, p.verification, p.created_by from products p join manufacturers m on m.id = p.manufacturer_id where lower(m.name) = lower($1) and p.part_key = $2 and p.deleted_at is null`, [brand.trim(), partKey(partNo)], db);

// A new part, or changes to one. Parts from sellers wait for a check and their vehicles always say "check the number".
export async function savePart(db: Db, me: Me, d: PartInput, id: string | null, verified: boolean) {
  if (!partKey(d.partNo)) throw new Problem('Enter the part number printed on the box');
  if (!(await one('select 1 from categories where id = $1', [d.cat], db))) throw new Problem(`“${d.cat}” is not a category`);
  const sub = d.sub ? (await one('select id from subcategories where category_id = $1 and name = $2', [d.cat, d.sub], db))?.id : null;
  const values = [d.name, kebab([d.brand, d.name, d.partNo].join(' ')), d.cat, sub ?? null, await manufacturer(d.brand, db), d.partNo.trim(), d.oem, d.altNos, d.kind, d.about, d.mrp == null ? null : paise(d.mrp), d.gst == null ? null : Math.round(d.gst * 100), d.hsn, d.warranty, d.contents, d.fitting, d.size?.length ?? null, d.size?.width ?? null, d.size?.height ?? null, d.weight, d.returnable, d.universal, verified ? 'verified' : 'pending'];
  const cols = 'name, slug, category_id, subcategory_id, manufacturer_id, part_no, oem_no, alt_part_nos, kind, about, mrp_paise, gst_bps, hsn, warranty, contents, fitting, length_mm, width_mm, height_mm, weight_g, returnable, is_universal, verification';
  const marks = values.map((_, i) => '$' + (i + 1)).join(', ');
  const row = id ? await one(`update products set (${cols}) = (${marks}) where id = $${values.length + 1} returning id, ref`, [...values, id], db) : await one(`insert into products (${cols}, created_by) values (${marks}, $${values.length + 1}) returning id, ref`, [...values, me.id], db);
  await db.query('delete from product_specifications where product_id = $1', [row!.id]);
  for (const [i, [name, value]] of d.specs.entries()) await db.query('insert into product_specifications (product_id, name, value, position) values ($1, $2, $3, $4) on conflict do nothing', [row!.id, name, value, i]);
  await db.query('delete from product_compatibility where product_id = $1', [row!.id]);
  for (const [i, r] of (d.universal ? [] : d.rules).entries()) {
    const [type, make, model] = String(r.k || '').split('|'), m = await findModel(type, make, model, db);
    if (!m) throw new Problem(`“${r.k}” is not a vehicle we know`, 422, 'vehicle');
    await db.query(`insert into product_compatibility (product_id, model_id, gen, series, year_from, year_to, fuel, engine, variant, note, confirmed, position) values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)`, [row!.id, m.id, r.gen || '', r.generation || '', r.y0 || null, r.y1 || null, r.fuel || '', r.engine || '', r.variant || '', r.d || `Listed by the seller for ${model}`, verified && !!r.ok, i]);
  }
  return row as { id: string; ref: string };
}
export { checkVehicle };
