// Photos and papers. Kept in Supabase Storage, or in a local folder while developing.
import { randomUUID } from 'node:crypto';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import sharp from 'sharp';
import { env } from '../config.ts';
import { all, one, pool } from '../db.ts';
import { mayAdmin, type Me } from '../middleware/auth.ts';
import { notFound, Problem } from '../utils/errors.ts';
import { hmac, same } from '../utils/values.ts';

const BUCKETS = { public: 'public-images', private: 'documents' } as const;
type Bucket = keyof typeof BUCKETS;
const root = resolve(env.LOCAL_FILES);
const place = (bucket: Bucket, path: string) => join(root, BUCKETS[bucket], path);

async function storage(method: string, path: string, body?: Buffer | string, type = 'application/json') {
  const r = await fetch(`${env.SUPABASE_URL}/storage/v1/${path}`, { method, headers: { apikey: env.SUPABASE_SECRET_KEY!, authorization: `Bearer ${env.SUPABASE_SECRET_KEY}`, 'content-type': type, 'cache-control': 'max-age=31536000' }, body: body as any, signal: AbortSignal.timeout(20000) });
  if (!r.ok) throw Error(`Storage answered ${r.status}: ${(await r.text()).slice(0, 200)}`);
  return r;
}
async function write(bucket: Bucket, path: string, data: Buffer, mime: string) {
  if (env.STORAGE === 'supabase') { await storage('POST', `object/${BUCKETS[bucket]}/${path}`, data, mime); return; }
  await mkdir(dirname(place(bucket, path)), { recursive: true });
  await writeFile(place(bucket, path), data);
}
async function save(me: Me, bucket: Bucket, data: Buffer, mime: string, ext: string) {
  const path = `${new Date().toISOString().slice(0, 7)}/${randomUUID()}.${ext}`;
  await write(bucket, path, data, mime);
  return (await one<{ id: string; path: string }>('insert into files (owner_id, bucket, path, mime, bytes) values ($1, $2, $3, $4, $5) returning id, path', [me.id, bucket, path, mime, data.length]))!;
}
// The picture is drawn again from its pixels. That removes the place it was taken and anything hidden in the file.
async function redraw(data: Buffer, side: number) {
  try { return await sharp(data, { limitInputPixels: 50e6, failOn: 'error' }).rotate().resize(side, side, { fit: 'inside', withoutEnlargement: true }).webp({ quality: 82 }).toBuffer(); }
  catch { throw new Problem('That file is not a picture we can read. Use a JPG, PNG or WebP.', 415); }
}
const given = (data: unknown): Buffer => { if (!Buffer.isBuffer(data) || !data.length) throw new Problem('Choose a file first'); return data; };

export async function savePhoto(me: Me, data: unknown) { const f = await save(me, 'public', await redraw(given(data), 1600), 'image/webp', 'webp'); return { id: photoUrl(f.path) }; }
export async function savePaper(me: Me, data: unknown) {
  const file = given(data), pdf = file.subarray(0, 5).toString() === '%PDF-';
  return (await save(me, 'private', pdf ? file : await redraw(file, 2400), pdf ? 'application/pdf' : 'image/webp', pdf ? 'pdf' : 'webp')).id;
}

const base = env.STORAGE === 'supabase' ? `${env.SUPABASE_URL}/storage/v1/object/public/${BUCKETS.public}/` : `${env.API_URL}/files/`;
export const photoUrl = (path: string | null | undefined) => (path ? base + path : '');
// Turns photo links sent by the website back into stored paths. Only your own photos, or ones already on the record, are accepted.
export async function takePhotos(me: Me, links: string[], already: string[] = []): Promise<string[]> {
  const paths = [...new Set(links.filter(Boolean).map((l) => (l.startsWith(base) ? l.slice(base.length) : '')))];
  if (paths.includes('')) throw new Problem('Upload the photo again. It is not stored on Sparefixer.');
  const fresh = paths.filter((p) => !already.includes(p));
  if (fresh.length && !mayAdmin(me, 'shops')) {
    const mine = await all<{ path: string }>(`select path from files where bucket = 'public' and owner_id = $1 and path = any($2)`, [me.id, fresh]);
    if (mine.length !== fresh.length) throw new Problem('That photo belongs to another account', 403);
  }
  return paths;
}
export const takePhoto = async (me: Me, link: string, already = '') => (await takePhotos(me, [link], [already]))[0] || '';

// A link to a private paper that works for five minutes.
export async function paperLink(id: string) {
  const f = await one('select path from files where id = $1', [id]);
  if (!f) throw notFound('That file');
  if (env.STORAGE === 'supabase') return env.SUPABASE_URL + '/storage/v1' + ((await (await storage('POST', `object/sign/${BUCKETS.private}/${f.path}`, JSON.stringify({ expiresIn: 300 }))).json()) as { signedURL: string }).signedURL;
  const until = Date.now() + 300000;
  return `${env.API_URL}/papers/${f.path}?until=${until}&sign=${hmac(f.path + until)}`;
}
export async function localFile(bucket: Bucket, path: string, until = '', sign = '') {
  if (env.STORAGE !== 'local' || !/^\d{4}-\d\d\/[\w-]+\.\w+$/.test(path)) throw notFound('That file');
  if (bucket === 'private' && (!(+until > Date.now()) || !same(hmac(path + until), String(sign)))) throw new Problem('That link has expired', 403);
  return readFile(place(bucket, path)).catch(() => { throw notFound('That file'); });
}
// Photos uploaded but never used on anything, one day later.
export async function clearUnused() {
  const old = await all<{ id: string; path: string }>(`select f.id, f.path from files f where f.bucket = 'public' and f.created_at < now() - interval '1 day'
    and not exists (select 1 from shop_images x where x.path = f.path) and not exists (select 1 from shops x where f.path in (x.logo, x.cover)) and not exists (select 1 from shop_inventory x where f.path = any(x.photos))
    and not exists (select 1 from product_images x where x.path = f.path) and not exists (select 1 from profiles x where x.photo = f.path) and not exists (select 1 from service_bookings x where f.path = any(x.photos))
    and not exists (select 1 from enquiries x where f.path = any(x.photos)) and not exists (select 1 from returns x where f.path = any(x.photos)) and not exists (select 1 from banners x where x.image = f.path) limit 200`);
  if (!old.length) return 0;
  if (env.STORAGE === 'supabase') await storage('DELETE', `object/${BUCKETS.public}`, JSON.stringify({ prefixes: old.map((f) => f.path) }));
  else await Promise.all(old.map((f) => rm(place('public', f.path), { force: true })));
  await pool.query('delete from files where id = any($1)', [old.map((f) => f.id)]);
  return old.length;
}
// Creates the two buckets, once.
export async function makeBuckets() {
  if (env.STORAGE !== 'supabase') return;
  for (const [kind, id] of Object.entries(BUCKETS)) await storage('POST', 'bucket', JSON.stringify({ id, name: id, public: kind === 'public', file_size_limit: 10485760, allowed_mime_types: kind === 'public' ? ['image/webp'] : ['image/webp', 'application/pdf'] })).catch((e) => { if (!/exist|Duplicate/i.test(e.message)) throw e; });
}
