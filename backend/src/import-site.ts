// Moves shops, parts and the admin's edits from the present sparefixer.com into the database.
// The file comes from Admin, Import and export. Accounts and passwords are not in it, so everything goes to one owner first.
import { one, pool, type Row } from './db.ts';
import { PERMISSIONS, type Me } from './middleware/auth.ts';
import { removePlace, setCategory, setPart } from './services/admin.ts';
import { savePhoto } from './services/files.ts';
import { saveOffer } from './services/inventory.ts';
import { saveShop, type ShopInput } from './services/shops.ts';
import { addModel } from './services/vehicles.ts';
import { partShape, shopShape } from './routes/seller.ts';

export async function importSite(file: Row, owner: Row, from: string) {
  if (file.app !== 'sparefixer') throw Error('This is not an export from the Sparefixer admin panel.');
  const me: Me = { id: owner.id, name: owner.name, email: owner.email || '', phone: owner.phone || '', photo: '', roles: ['super_admin'], permissions: [...PERMISSIONS], signedInAt: Date.now() };
  const moved = new Map<string, string>(), problems: string[] = [], n = { shops: 0, parts: 0, edits: 0 };
  const photo = async (id: string) => {
    if (!id) return '';
    if (!moved.has(id)) {
      const r = /^web-[\w-]+$/.test(id) ? await fetch(`${from}/api/photos/${id}`).catch(() => null) : null;
      moved.set(id, r?.ok ? (await savePhoto(me, Buffer.from(await r.arrayBuffer()))).id : '');
      if (!r?.ok) problems.push(`Photo ${id} could not be copied`);
    }
    return moved.get(id)!;
  };
  const photos = async (ids: string[] = []) => { const out = []; for (const id of ids) out.push(await photo(id)); return out.filter(Boolean); };
  const attempt = async (what: string, work: () => Promise<unknown>) => { try { await work(); return true; } catch (e: any) { problems.push(`${what}: ${e.issues ? e.issues.map((i: Row) => `${i.path.join('.')} ${i.message}`).join(', ') : e.message}`); return false; } };
  const shops = new Map<string, string>();
  for (const s of file.shops || []) await attempt(s.name, async () => {
    const had = await one(`select id from shops where slug like $1 and deleted_at is null`, [`%-old-${String(s.id).replace(/\W/g, '').slice(-12).toLowerCase()}`]);
    if (had) { shops.set(s.id, had.id); return; } // moved by an earlier run
    const made = await saveShop(me, null, shopShape.parse({ ...s, gst: s.gst || '', email: s.email || '', logo: await photo(s.logo), photos: await photos(s.photos), cover: await photo(s.cover), closed: !!s.closed, ownerId: undefined }) as ShopInput);
    await pool.query('update shops set slug = $2, status = $3 where id = $1', [made.id, `${s.slug || made.slug}-old-${String(s.id).replace(/\W/g, '').slice(-12).toLowerCase()}`, s.hidden ? 'suspended' : 'approved']);
    shops.set(s.id, made.id); n.shops++;
  });
  for (const o of file.overrides || []) if (await attempt(o.id, async () => {
    if (o.vehicle) await addModel({ type: o.vehicle.type, make: o.vehicle.make, model: o.vehicle.m, from: o.vehicle.y0, to: o.vehicle.y1, ev: false });
    else if (o.category) await setCategory(o.category, { name: o.fields?.name, hidden: !!o.fields?.hidden });
    else if (o.place) await removePlace(me, { id: String(o.id).replace(/^place:/, ''), name: o.name || 'Listing', address: o.address || '' });
    else if (String(o.id).startsWith('part:')) await setPart(o.id.slice(5), { hidden: !!o.hidden, name: o.fields?.name, about: o.fields?.about, cat: o.fields?.cat, ...(o.fields && 'mrp' in o.fields && { mrp: o.fields.mrp || null }), ...(o.fields?.photos && { photos: await photos(o.fields.photos) }) }, me);
  })) n.edits++;
  for (const p of file.products || []) if (await attempt(`${p.brand} ${p.partNo}`, async () => {
    const shopId = shops.get(p.shopId);
    if (!shopId) throw Error('its shop was not moved');
    const part = partShape.parse({ ...p, mrp: p.mrp || null, oem: p.oem || '', sub: p.sub || '', about: p.about || '', specs: p.specs || [], rules: (p.rules || []).map(({ source, s, ...r }: Row) => r) });
    await saveOffer(me, null, { shopId, from: p.from, part: (await one('select 1 from products where ref = $1', [p.from || ''])) ? undefined : (part as any), sku: '', price: p.price || null, mrp: p.mrp || null, stock: p.stock ?? null, lowAt: 5, paused: !!p.paused, about: '', warranty: p.warranty || '', contents: p.contents || '', fitting: p.fitting || '', photos: await photos(p.photos) });
  })) n.parts++;
  console.log(`${n.shops} shops, ${n.parts} parts and ${n.edits} edits moved to ${owner.email}.`);
  if (problems.length) console.log(`${problems.length} things need a look:\n${problems.map((x) => '- ' + x).join('\n')}`);
  return { ...n, problems };
}
