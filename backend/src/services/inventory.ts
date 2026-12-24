// A shop's own prices and stock, one part at a time or from a file.
import readExcel from 'read-excel-file/node';
import { parseCsv } from '../../../src/services/text.js';
import { all, one, pool, tx, type Db, type Row } from '../db.ts';
import { mayAdmin, needShop, type Me } from '../middleware/auth.ts';
import { notFound, Problem } from '../utils/errors.ts';
import { inr, paise, partKey } from '../utils/values.ts';
import { catalogueChanged, OFFER, offerJson, partByNumber, savePart, type PartInput } from './catalogue.ts';
import { takePhotos } from './files.ts';
import { vehicleData } from './vehicles.ts';

export const shopStock = async (me: Me, shopId: string) => { await needShop(me, shopId, 'inventory'); return (await all(`${OFFER} from shop_inventory i join shops s on s.id = i.shop_id join products p on p.id = i.product_id where i.shop_id = $1 and i.deleted_at is null order by i.created_at desc`, [shopId])).map(offerJson); };

export interface OfferInput { shopId: string; from?: string; part?: PartInput; sku: string; price: number | null; mrp: number | null; stock: number | null; stockSeen?: number | null; lowAt: number; paused: boolean; about: string; warranty: string; contents: string; fitting: string; photos: string[] }
export async function saveOffer(me: Me, id: string | null, d: OfferInput, db?: Db): Promise<Row> {
  await needShop(me, d.shopId, 'inventory');
  if (d.mrp && d.price && d.price > d.mrp) throw new Problem(`The price is above the MRP of ${inr(paise(d.mrp))}, which is not allowed. If your box shows a newer MRP, add the part with its details and enter that MRP.`);
  const old = id ? await one('select * from shop_inventory where id = $1 and deleted_at is null', [id]) : null;
  if (id && (!old || old.shop_id !== d.shopId)) throw notFound('That product');
  const photos = await takePhotos(me, d.photos, old?.photos), boss = mayAdmin(me, 'catalogue');
  let made = false;
  const work = async (db: Db) => {
    let product = old?.product_id as string | undefined;
    if (!product && d.from) product = (await one('select id from products where ref = $1 and deleted_at is null', [d.from], db))?.id;
    if (d.part) {
      const known = await partByNumber(d.part.brand, d.part.partNo, db);
      // Sellers may correct a part they added themselves until it is checked. The shared catalogue stays as it is.
      const own = known && known.created_by === me.id && known.verification === 'pending';
      if (!known || own || boss) { product = (await savePart(db, me, d.part, known?.id ?? null, boss || known?.verification === 'verified')).id; made = true; } else product = known.id;
    }
    if (!product) throw new Problem('Choose the part first');
    if (old) {
      const now = (await one('select stock, reserved from shop_inventory where id = $1 for update', [id], db))!;
      const free = now.stock == null ? null : now.stock - now.reserved;
      // Someone may have bought one while the seller had the form open.
      if (d.stockSeen !== undefined && d.stockSeen !== free && d.stock !== free) throw new Problem(`The stock changed to ${free ?? 'not counted'} while you were editing. Check it and save again.`, 409, 'stock_changed', { stock: free });
      if (d.stock == null && now.reserved) throw new Problem('Customers are paying for this part right now. Try again in 15 minutes.', 409);
    }
    const values = [d.shopId, product, d.sku, d.price == null ? null : paise(d.price), d.mrp == null ? null : paise(d.mrp), d.stock, d.lowAt, d.paused, d.about, d.warranty, d.contents, d.fitting, photos];
    const row = old
      ? await one(`update shop_inventory set product_id = $2, sku = $3, price_paise = $4, mrp_paise = $5, stock = $6::int + reserved, low_stock_at = $7, paused = $8, about = $9, warranty = $10, contents = $11, fitting = $12, photos = $13 where id = $14 and shop_id = $1 returning id`, [...values, id], db)
      : await one(`insert into shop_inventory (shop_id, product_id, sku, price_paise, mrp_paise, stock, low_stock_at, paused, about, warranty, contents, fitting, photos) values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)
          on conflict (shop_id, product_id) where deleted_at is null do update set sku = excluded.sku, price_paise = excluded.price_paise, mrp_paise = excluded.mrp_paise, stock = excluded.stock + shop_inventory.reserved, low_stock_at = excluded.low_stock_at, paused = excluded.paused, about = excluded.about, warranty = excluded.warranty, contents = excluded.contents, fitting = excluded.fitting, photos = case when excluded.photos = '{}' then shop_inventory.photos else excluded.photos end returning id`, values, db);
    return offerJson((await one(`${OFFER} from shop_inventory i join shops s on s.id = i.shop_id join products p on p.id = i.product_id where i.id = $1`, [row!.id], db))!);
  };
  const out = db ? await work(db) : await tx(work);
  if (made) await catalogueChanged();
  return out;
}
// Only the numbers, for the inventory table.
export async function setNumbers(me: Me, id: string, d: { price?: number | null; stock?: number | null; stockSeen?: number | null; paused?: boolean; lowAt?: number }) {
  const o = await one('select * from shop_inventory where id = $1 and deleted_at is null', [id]);
  if (!o) throw notFound('That product');
  const pick = <T,>(a: T | undefined, b: T) => (a === undefined ? b : a);
  return saveOfferFields(me, o, { price_paise: d.price === undefined ? o.price_paise : d.price == null ? null : paise(d.price), stock: d.stock, stockSeen: d.stockSeen, paused: pick(d.paused, o.paused), low: pick(d.lowAt, o.low_stock_at) });
}
async function saveOfferFields(me: Me, o: Row, d: { price_paise: number | null; stock?: number | null; stockSeen?: number | null; paused: boolean; low: number }) {
  await needShop(me, o.shop_id, 'inventory');
  if (o.mrp_paise && d.price_paise && d.price_paise > o.mrp_paise) throw new Problem('The price is above the MRP. Selling above the printed MRP is not allowed.');
  return tx(async (db) => {
    const now = (await one('select stock, reserved from shop_inventory where id = $1 for update', [o.id], db))!, free = now.stock == null ? null : now.stock - now.reserved;
    if (d.stock !== undefined && d.stockSeen !== undefined && d.stockSeen !== free && d.stock !== free) throw new Problem(`The stock changed to ${free ?? 'not counted'} while you were editing. Check it and save again.`, 409, 'stock_changed', { stock: free });
    if (d.stock === null && now.reserved) throw new Problem('Customers are paying for this part right now. Try again in 15 minutes.', 409);
    await db.query('update shop_inventory set price_paise = $2, stock = $3, paused = $4, low_stock_at = $5 where id = $1', [o.id, d.price_paise, d.stock === undefined ? now.stock : d.stock == null ? null : d.stock + now.reserved, d.paused, d.low]);
    return offerJson((await one(`${OFFER} from shop_inventory i join shops s on s.id = i.shop_id join products p on p.id = i.product_id where i.id = $1`, [o.id], db))!);
  });
}
export async function removeOffer(me: Me, id: string) {
  const o = await one('select shop_id, reserved from shop_inventory where id = $1 and deleted_at is null', [id]);
  if (!o) throw notFound('That product');
  await needShop(me, o.shop_id, 'inventory');
  if (!(await pool.query('update shop_inventory set deleted_at = now() where id = $1 and reserved = 0', [id])).rowCount) throw new Problem('A customer is paying for this part right now. Try again in 15 minutes.', 409);
}

// ---- Import from CSV, Excel or JSON ----
const COLUMNS = ['name', 'brand', 'partNo', 'oem', 'altNos', 'cat', 'sub', 'kind', 'price', 'mrp', 'stock', 'warranty', 'contents', 'fitting', 'about', 'fits', 'gst', 'hsn', 'sku'];
const HEADERS: Record<string, string> = { ...Object.fromEntries(COLUMNS.map((c) => [c.toLowerCase(), c])), 'part number': 'partNo', 'part no': 'partNo', maker: 'brand', manufacturer: 'brand', 'product name': 'name', category: 'cat', type: 'kind', description: 'about', vehicles: 'fits', 'selling price': 'price', quantity: 'stock', qty: 'stock', 'oem number': 'oem', 'alternative numbers': 'altNos', 'gst rate': 'gst', 'hsn code': 'hsn', subcategory: 'sub' };
export async function readRows(data: unknown, name: string): Promise<Row[]> {
  if (!Buffer.isBuffer(data) || !data.length) throw new Problem('Choose a file first');
  let rows: Row[];
  try {
    if (/\.json$/i.test(name)) rows = JSON.parse(data.toString('utf8'));
    else if (/\.xlsx$/i.test(name)) { const read: any = await readExcel(data as any); const sheet: any[][] = Array.isArray(read[0]) ? read : read[0].data; const [head, ...body] = sheet; rows = body.map((r) => Object.fromEntries(head.map((h: any, i: number) => [String(h ?? '').trim(), r[i] ?? '']))); }
    else rows = parseCsv(data.toString('utf8')) as Row[];
  } catch { throw new Problem('That file could not be read. Use the CSV template, an .xlsx file or JSON.'); }
  if (!Array.isArray(rows) || !rows.length) throw new Problem('The file has no product rows.');
  if (rows.length > 5000) throw new Problem('Import 5,000 rows at a time.');
  return rows.map((r) => Object.fromEntries(Object.entries(r || {}).map(([k, v]) => [HEADERS[k.trim().toLowerCase()] || k.trim(), v])));
}
const str = (v: unknown, max = 300) => { const s = String(v ?? '').trim().replace(/^'/, ''); if (s.length > max) throw Error(`“${s.slice(0, 30)}…” is too long`); return s; };
const num = (v: unknown, what: string, whole = false) => { if (v === '' || v == null) return null; const n = Number(String(v).replace(/[₹,\s]/g, '')); if (!Number.isFinite(n) || n < 0 || n > 1e7 || (whole && !Number.isInteger(n)) || (!whole && what !== 'gst' && n === 0)) throw Error(`“${v}” is not a valid ${what}`); return n; };
// Nothing is guessed: a row with an unknown vehicle, category or number is refused and named in the report.
export function rowToPart(r: Row, vehicles: Row, cats: Set<string>): PartInput {
  for (const [k, label] of [['name', 'the name'], ['brand', 'the maker'], ['partNo', 'the part number'], ['cat', 'the category'], ['fits', 'the vehicles it fits']]) if (!str(r[k], 20000)) throw Error(`${label} is missing`);
  if (!cats.has(str(r.cat))) throw Error(`“${r.cat}” is not a category`);
  const fits = str(r.fits, 20000), universal = /^universal$/i.test(fits);
  const rules = universal ? [] : fits.split(';').filter((x) => x.trim()).map((x) => {
    const [type, make, model, years = ''] = x.trim().split('|').map((s) => s.trim());
    if (!vehicles[type]?.[make]?.some((m: Row) => m.m === model)) throw Error(`“${x.trim()}” is not a vehicle we know`);
    const [y0, y1] = years.split('-').map(Number);
    if ((y0 && (y0 < 1950 || y0 > 2100)) || (y0 && y1 && y1 < y0)) throw Error(`“${years}” is not a range of years`);
    return { k: `${type}|${make}|${model}`, ...(y0 && { y0 }), ...(y1 && { y1 }) };
  });
  const gst = num(r.gst, 'gst');
  if (gst != null && gst > 50) throw Error(`“${r.gst}” is not a GST rate`);
  return { name: str(r.name, 120), brand: str(r.brand, 80), partNo: str(r.partNo, 60), oem: str(r.oem, 80), altNos: str(r.altNos).split(/[;,]/).map((x) => x.trim()).filter(Boolean).slice(0, 20), cat: str(r.cat), sub: str(r.sub), kind: /^(oem|genuine)/i.test(str(r.kind)) ? 'OEM' : 'Aftermarket', about: str(r.about, 3000), mrp: num(r.mrp, 'MRP'), gst, hsn: str(r.hsn, 12), warranty: str(r.warranty, 200), contents: str(r.contents), fitting: str(r.fitting, 500), specs: [], universal, rules, returnable: null, size: null, weight: null };
}
export interface Report { rows: number; added: number; updated: number; same: string[]; bad: string[]; dry: boolean }
// shopId null = the shared catalogue, for administrators.
export async function importRows(me: Me, rows: Row[], shopId: string | null, dry: boolean): Promise<Report> {
  if (shopId) await needShop(me, shopId, 'inventory');
  const vehicles = await vehicleData(), cats = new Set((await all('select id from categories')).map((c) => c.id)), seen = new Map<string, number>();
  const report: Report = { rows: rows.length, added: 0, updated: 0, same: [], bad: [], dry };
  for (const [i, r] of rows.entries()) {
    try {
      const brand = str(r.brand, 80), partNo = str(r.partNo, 60), key = brand.toLowerCase() + partKey(partNo);
      if (!brand) throw Error('the maker is missing');
      if (!partKey(partNo)) throw Error('the part number is missing');
      const known = await partByNumber(brand, partNo);
      // A shop's price list needs no names or vehicles for parts that are in the catalogue already.
      const part = shopId && known && !str(r.fits, 20000) ? null : rowToPart(r, vehicles, cats);
      if (seen.has(key)) { report.same.push(`Row ${i + 2}: ${brand} ${partNo} is already in row ${seen.get(key)}`); continue; }
      seen.set(key, i + 2);
      const price = num(r.price, 'price'), stock = num(r.stock, 'stock', true), mrp = num(r.mrp, 'MRP');
      if (mrp && price && price > mrp) throw Error('the price is above the MRP');
      const had = shopId ? known && (await one('select id from shop_inventory where shop_id = $1 and product_id = $2 and deleted_at is null', [shopId, known.id])) : known;
      if (!dry) {
        if (!part && had) await setNumbers(me, had.id, { ...(price != null && { price }), ...(stock != null && { stock }) });
        else if (shopId) await saveOffer(me, null, { shopId, ...(part ? { part } : { from: known!.ref }), sku: str(r.sku, 60), price, mrp, stock, lowAt: 5, paused: false, about: part?.about || '', warranty: part?.warranty || '', contents: part?.contents || '', fitting: part?.fitting || '', photos: [] });
        else await tx((db) => savePart(db, me, part!, known?.id ?? null, true));
      }
      report[had ? 'updated' : 'added']++;
    } catch (e: any) {
      if (e.code && !(e instanceof Problem)) throw e; // a database fault, not a bad row
      report.bad.push(`Row ${i + 2}: ${e.message}`);
    }
  }
  if (!dry) await catalogueChanged();
  return report;
}
