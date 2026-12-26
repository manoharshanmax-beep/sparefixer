// Vehicles and fit. The rules come from the website's own files, so a page and the checkout always give the same answer.
import { fitFor, nextQuestion } from '../../../src/services/fitment.js';
import { all, one, pool, type Db, type Row } from '../db.ts';
import type { Me } from '../middleware/auth.ts';
import { forget, remember } from '../utils/cache.ts';
import { notFound, Problem } from '../utils/errors.ts';
import type { Vehicle } from '../utils/values.ts';

const MODEL = `select m.id, m.type_id as type, b.name as make, m.name as m, m.is_electric as ev, m.years_unchecked as un, m.lookalike as "like",
  coalesce((select json_agg(case when g.cutout then json_build_array(g.name, g.year_from, g.year_to, g.photo, 1) else json_build_array(g.name, g.year_from, g.year_to, g.photo) end order by g.position) from vehicle_generations g where g.model_id = m.id), '[]') as g,
  (select json_agg(v.name order by v.position) from vehicle_variants v where v.model_id = m.id and not v.exact) as v,
  (select json_agg(json_build_array(v.year_from, v.year_to, v.series, v.fuel, coalesce(e.label, ''), v.name) order by v.position) from vehicle_variants v left join vehicle_engines e on e.id = v.engine_id where v.model_id = m.id and v.exact) as x
  from vehicle_models m join vehicle_brands b on b.id = m.brand_id where m.deleted_at is null`;
const clean = (r: Row) => Object.fromEntries(Object.entries({ m: r.m, g: r.g, v: r.v, x: r.x, ev: r.ev ? 1 : null, un: r.un ? 1 : null, like: r.like }).filter(([, x]) => x));

// { car: { "Maruti Suzuki": [{ m, g, v, x, ev, un, like }] } }, the shape the website reads.
export const vehicleData = (): Promise<Row> => remember('vehicles', 600, async () => {
  const out: Row = {};
  for (const t of await all('select id from vehicle_types order by position')) out[t.id] = {};
  for (const r of await all(MODEL + ' order by m.position, m.created_at')) ((out[r.type][r.make] ||= []) as Row[]).push(clean(r));
  return out;
});
export async function findModel(type: string, make: string, model: string, db: Db = pool) {
  const r = await one(MODEL + ' and m.type_id = $1 and b.name = $2 and m.name = $3', [type, make, model], db);
  return r && { id: r.id as string, data: clean(r) as Row };
}

// Refuses combinations that do not exist, like a diesel engine in a petrol-only year. '' means "not sure".
export async function checkVehicle(v: Vehicle, db: Db = pool) {
  const model = await findModel(v.type, v.make, v.model, db);
  if (!model) throw new Problem(`We do not know the ${v.make} ${v.model}`, 422, 'vehicle');
  const answers: Row = { year: v.year };
  if (!model.data.g.some(([, from, to]: any[]) => v.year >= from && v.year <= to)) throw new Problem(`The ${v.model} was not made in ${v.year}`, 422, 'vehicle');
  const names: Record<string, string> = { gen: 'generation', generation: 'series', fuel: 'fuel', engine: 'engine', trans: 'gearbox', variant: 'variant' };
  for (;;) {
    const q: any = nextQuestion(model.data, v.type, answers);
    if (q.done) {
      const said = Object.keys(names).find((k) => (v as Row)[k] && (v as Row)[k] !== q.values[k]);
      if (said) throw new Problem(`${(v as Row)[said]} is not a ${names[said]} of the ${v.model} ${v.year}`, 422, 'vehicle');
      return { modelId: model.id, vehicle: { type: v.type, make: v.make, model: v.model, year: v.year, gen: '', generation: '', fuel: '', engine: '', trans: '', variant: '', ...q.values } as Vehicle };
    }
    const value = (v as Row)[q.ask] || '';
    if (value && !q.options.includes(value)) throw new Problem(`${value} is not a ${names[q.ask]} of the ${v.model} ${v.year}`, 422, 'vehicle');
    answers[q.ask] = value;
  }
}

export const RULES = `coalesce((select json_agg(json_strip_nulls(json_build_object('k', m.type_id || '|' || b.name || '|' || m.name, 'd', nullif(c.note, ''), 'y0', c.year_from, 'y1', c.year_to, 'fuel', nullif(c.fuel, ''), 'engine', nullif(c.engine, ''), 'gen', nullif(c.gen, ''), 'ok', case when c.confirmed then 1 end, 'generation', nullif(c.series, ''), 'variant', nullif(c.variant, ''), 'src', c.source_id)) order by c.position)
  from product_compatibility c join vehicle_models m on m.id = c.model_id join vehicle_brands b on b.id = m.brand_id where c.product_id = p.id), '[]')`;

export type Fit = 'confirmed' | 'check' | 'universal' | 'no';
const FIT: Record<string, Fit> = { yes: 'confirmed', maybe: 'check', any: 'universal', no: 'no', none: 'no' };
// The kind of part, by name. A clutch plate is never for an automatic, whatever a list says, and that is decided by the kind.
export const SUB = '(select name from subcategories where id = p.subcategory_id) as sub';
export const fitOf = (product: { universal: boolean; rules: Row[]; sub?: string | null }, v: Vehicle | null): Fit => (!v && !product.universal ? 'no' : FIT[fitFor(product, v).state]);

// Every part listed for this vehicle, with how sure the record is.
export async function partsFor(v: Vehicle): Promise<{ confirmed: string[]; check: string[] }> {
  const rows = await all(`select p.id, ${SUB}, ${RULES.replace("where c.product_id = p.id)", "where c.product_id = p.id and c.model_id = x.id)")} as rules from vehicle_models x join vehicle_brands xb on xb.id = x.brand_id join products p on exists (select 1 from product_compatibility pc where pc.product_id = p.id and pc.model_id = x.id)
    where x.type_id = $1 and xb.name = $2 and x.name = $3 and x.deleted_at is null and p.deleted_at is null and not p.is_universal`, [v.type, v.make, v.model]);
  const out = { confirmed: [] as string[], check: [] as string[] };
  for (const p of rows) { const fit = fitOf({ universal: false, rules: p.rules, sub: p.sub }, v); if (fit === 'confirmed' || fit === 'check') out[fit].push(p.id); }
  return out;
}

// ---- My Garage ----
const GARAGE = `select uv.id as "rowId", m.type_id as type, b.name as make, m.name as model, uv.year, uv.gen, uv.series as generation, uv.fuel, uv.engine, uv.trans, uv.variant, uv.is_default as "isDefault"
  from user_vehicles uv join vehicle_models m on m.id = uv.model_id join vehicle_brands b on b.id = m.brand_id where uv.user_id = $1`;
export const garage = (me: Me) => all(GARAGE + ' order by uv.created_at desc', [me.id]);
export async function addVehicle(me: Me, sent: Vehicle, asDefault: boolean) {
  const { modelId, vehicle: v } = await checkVehicle(sent);
  const n = await one<{ n: number }>('select count(*)::int as n from user_vehicles where user_id = $1', [me.id]);
  if (n!.n >= 20) throw new Problem('You can save 20 vehicles. Remove one first.');
  if (asDefault) await pool.query('update user_vehicles set is_default = false where user_id = $1 and is_default', [me.id]);
  await pool.query(`insert into user_vehicles (user_id, model_id, year, gen, series, fuel, engine, trans, variant, is_default) values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
    on conflict (user_id, model_id, year, gen, series, fuel, engine, trans, variant) do update set is_default = user_vehicles.is_default or excluded.is_default`, [me.id, modelId, v.year, v.gen, v.generation, v.fuel, v.engine, v.trans, v.variant, asDefault]);
  return garage(me);
}
export async function pickVehicle(me: Me, id: string | null) {
  await pool.query('update user_vehicles set is_default = false where user_id = $1 and is_default', [me.id]);
  if (id && !(await pool.query('update user_vehicles set is_default = true where user_id = $1 and id = $2', [me.id, id])).rowCount) throw notFound('That vehicle');
  return garage(me);
}
export async function dropVehicle(me: Me, id: string) { await pool.query('delete from user_vehicles where user_id = $1 and id = $2', [me.id, id]); return garage(me); }

// ---- Admin ----
export async function addModel(d: { type: string; make: string; model: string; from: number; to: number; ev: boolean }) {
  if (await findModel(d.type, d.make, d.model)) throw new Problem('This model is already listed');
  if (d.to < d.from) throw new Problem('The last year is before the first year');
  const brand = await one('insert into vehicle_brands (name) values ($1) on conflict (name) do update set name = excluded.name returning id', [d.make]);
  const m = await one(`insert into vehicle_models (type_id, brand_id, name, is_electric, added_by_admin, position) values ($1, $2, $3, $4, true, 100000) returning id`, [d.type, brand!.id, d.model, d.ev]);
  await pool.query('insert into vehicle_generations (model_id, name, year_from, year_to) values ($1, $2, $3, $4)', [m!.id, d.model, d.from, d.to]);
  await forget('vehicles');
  return { id: m!.id };
}
export const addedModels = () => all(`select m.id, m.type_id as type, b.name as make, m.name as m, g.year_from as y0, g.year_to as y1 from vehicle_models m join vehicle_brands b on b.id = m.brand_id left join vehicle_generations g on g.model_id = m.id where m.added_by_admin and m.deleted_at is null order by m.created_at desc`);
export async function removeModel(id: string) {
  if (!(await pool.query('update vehicle_models set deleted_at = now(), name = name || \' (removed \' || id || \')\' where id = $1 and added_by_admin and deleted_at is null', [id])).rowCount) throw new Problem('Only models added here can be removed');
  await forget('vehicles');
}
