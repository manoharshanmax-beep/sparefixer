// The only file that saves anything. When the site runs on the Sparefixer server (worker/), shops, parts, photos, orders, messages and
// accounts are kept there, and this browser holds a copy of the cart. A copy without the server, like `npm run dev`, keeps everything here.
import { LIVE } from './live.js';

const PREFIX = 'sparefixer:';

export function load(key, fallback) {
  try { return JSON.parse(localStorage.getItem(PREFIX + key)) ?? fallback; } catch { return fallback; }
}
export function save(key, value) {
  try { localStorage.setItem(PREFIX + key, JSON.stringify(value)); return true; } catch { return false; }
}
// What this device noted for the person who just left: their PIN code, what they were buying and what they unticked in the cart.
export function forget() { try { localStorage.removeItem(PREFIX + 'pin'); if (server.me) localStorage.removeItem(PREFIX + 'user:' + server.me.id); ['buy', 'skip', 'later'].forEach((k) => sessionStorage.removeItem(PREFIX + k)); } catch { /* storage is blocked */ } }

export const STORES = ['shops', 'products', 'photos', 'orders', 'notices', 'reports', 'reviews', 'overrides'];
let opening;
const open = () => (opening ||= new Promise((resolve, reject) => {
  const request = indexedDB.open('sparefixer', 1);
  request.onupgradeneeded = () => STORES.forEach((s) => request.result.createObjectStore(s, { keyPath: 'id' }));
  request.onsuccess = () => resolve(request.result);
  request.onerror = () => { opening = null; reject(request.error); };
}));

async function run(store, mode, action) {
  const db = await open();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(store, mode);
    const request = action(tx.objectStore(store));
    const fail = () => {
      const full = (tx.error || request.error)?.name === 'QuotaExceededError';
      reject(Error(full ? 'This browser is out of storage space. Remove some photos and try again.' : 'This browser could not save the change. Private windows often block storage.'));
    };
    tx.oncomplete = () => resolve(request.result);
    tx.onerror = tx.onabort = fail;
  });
}
// What this browser holds itself.
export const local = {
  all: (store) => run(store, 'readonly', (s) => s.getAll()),
  put: (store, item) => run(store, 'readwrite', (s) => s.put(item)).then(() => item),
  remove: (store, id) => run(store, 'readwrite', (s) => s.delete(id)),
};
export const get = (store, id) => run(store, 'readonly', (s) => s.get(id));

// ---- The server ----
export const server = { on: false, me: null };
const ONLINE = ['shops', 'products', 'overrides', 'reports', 'orders', 'notices', 'reviews'];
export async function api(method, path, body) {
  const file = body instanceof Blob;
  const answer = await fetch('/api/' + path, { method, body: file ? body : body && JSON.stringify(body), headers: body && { 'content-type': file ? body.type : 'application/json' }, signal: AbortSignal.timeout(30000) })
    .catch(() => { throw Error('No connection to Sparefixer. Check your internet and try again.'); });
  const data = await answer.json().catch(() => null);
  if (!answer.ok || !data) throw Object.assign(Error(data?.error || 'Sparefixer is not answering. Try again in a minute.'), { status: answer.status, code: data?.code, left: data?.left, missing: !data && (answer.ok || answer.status === 404) });
  return data;
}
let loading;
// Everything the visitor may see, or null when this copy of the site has no server.
export const fromServer = (again) => (loading = (!again && loading) || api('GET', 'data').then((d) => { Object.assign(server, { on: true, me: d.me }); return d; }, (e) => {
  if (e.missing) return null;
  server.on = true;
  return { down: e.message };
}));

export async function all(store) { const web = await fromServer(); return web && ONLINE.includes(store) ? web[store] || [] : local.all(store); }
export async function put(store, item) {
  await fromServer();
  if (!server.on || !ONLINE.includes(store)) return local.put(store, item);
  return (await (store === 'reports' ? api('POST', store, item) : api('PUT', `records/${store}/${encodeURIComponent(item.id)}`, item))).item;
}
export async function remove(store, id) {
  await fromServer();
  if (server.on && ONLINE.includes(store)) return api('DELETE', `records/${store}/${encodeURIComponent(id)}`);
  return local.remove(store, id); // the server clears its own unused photos
}

export const newId = (prefix) => `${prefix}-${crypto.randomUUID ? crypto.randomUUID().slice(0, 8) : Math.random().toString(36).slice(2, 10)}`;

// Shrinks a chosen or captured photo before saving, so a phone camera shot takes about 150 KB.
export async function savePhoto(file, maxSide = 1280) {
  if (!file.type.startsWith('image/')) throw Error('Choose an image file (JPG, PNG or WebP).');
  const image = await createImageBitmap(file).catch(() => { throw Error('That image could not be read. Try a JPG or PNG.'); });
  const scale = Math.min(1, maxSide / Math.max(image.width, image.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(image.width * scale);
  canvas.height = Math.round(image.height * scale);
  canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height);
  let blob = await new Promise((done) => canvas.toBlob(done, 'image/webp', 0.82));
  if (blob.type !== 'image/webp') { // Safari cannot write WebP and would hand back a huge PNG
    const c = canvas.getContext('2d');
    c.globalCompositeOperation = 'destination-over'; c.fillStyle = '#fff'; c.fillRect(0, 0, canvas.width, canvas.height);
    blob = await new Promise((done) => canvas.toBlob(done, 'image/jpeg', 0.82));
  }
  if (LIVE) return (await (await import('../live/api.js')).call('POST', '/photos', blob)).id;
  return (server.me && server.me.role !== 'customer' ? await api('POST', 'photos', blob) : await local.put('photos', { id: newId('photo'), blob })).id;
}
