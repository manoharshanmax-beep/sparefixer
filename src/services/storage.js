// The only file that touches browser storage. To add a backend later,
// keep these function names and replace what is inside them with API calls.
const PREFIX = 'sparefixer:';

export function load(key, fallback) {
  try { return JSON.parse(localStorage.getItem(PREFIX + key)) ?? fallback; } catch { return fallback; }
}
export function save(key, value) {
  try { localStorage.setItem(PREFIX + key, JSON.stringify(value)); return true; } catch { return false; }
}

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
export const all = (store) => run(store, 'readonly', (s) => s.getAll());
export const get = (store, id) => run(store, 'readonly', (s) => s.get(id));
export const put = (store, item) => run(store, 'readwrite', (s) => s.put(item)).then(() => item);
export const remove = (store, id) => run(store, 'readwrite', (s) => s.delete(id));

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
  const blob = await new Promise((done) => canvas.toBlob(done, 'image/webp', 0.82));
  return (await put('photos', { id: newId('photo'), blob })).id;
}
