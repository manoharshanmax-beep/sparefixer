// The full copy of the online database as one file: the first line holds the records and accounts, then comes one line for each photo.
// shortcut: the file is put together in this browser, move it to the server once the photos pass about 400 MB
import { api } from './storage.js';

const toText = (blob) => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result.split(',')[1] || ''); r.onerror = () => no(Error('A photo could not be read. Try again.')); r.readAsDataURL(blob); });
export async function fullCopy(step) {
  const data = await api('GET', 'backup'), lines = [JSON.stringify(data) + '\n'];
  for (const [i, p] of data.photos.entries()) {
    step(`Photo ${i + 1} of ${data.photos.length}`);
    const r = await fetch('/api/photos/' + p.id).catch(() => null);
    if (!r?.ok) throw Error('A photo did not load, so no backup was saved. Try again.'); // never half a backup that looks whole
    lines.push(JSON.stringify({ id: p.id, data: await toText(await r.blob()) }) + '\n');
  }
  return new Blob(lines, { type: 'application/json' });
}
// Answers null for a file that is no full backup.
export function readCopy(text) {
  const lines = text.split('\n').filter((l) => l.trim()); let data;
  try { data = JSON.parse(lines[0]); } catch { return null; }
  if (data?.app !== 'sparefixer' || !data.full) return null;
  let photos; try { photos = new Map(lines.slice(1).map((l) => JSON.parse(l)).map((p) => [p.id, p.data])); } catch { photos = new Map(); }
  if (!data.photos.every((p) => photos.has(p.id))) throw Error('This backup file is not complete, so nothing was put back. Use another one.');
  return { data, photos };
}
// Photos go first, so no order is ever shown without them.
export async function putBackCopy({ data: { photos: list, log, ...data }, photos }, step) {
  let n = 0;
  for (const [i, { id, type, ...of }] of list.entries()) { step(`Photo ${i + 1} of ${list.length}`); n += (await api('POST', `restore/${id}?of=${encodeURIComponent(JSON.stringify(of))}`, new Blob([Uint8Array.from(atob(photos.get(id)), (c) => c.charCodeAt(0))], { type }))).photos; }
  step('Records'); return { ...await api('POST', 'restore', data), photos: n };
}
