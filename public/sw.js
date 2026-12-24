// Caches the app's own public files only. Accounts, orders and addresses are never sent here.
const CACHE = 'sparefixer-v6', IMAGES = 'sparefixer-images-v6', MAX_IMAGES = 300;
self.addEventListener('install', (e) => e.waitUntil(caches.open(CACHE).then((c) => c.addAll(['/', '/offline.html', '/manifest.json', '/images/icons/icon.svg'])).then(() => self.skipWaiting())));
self.addEventListener('activate', (e) => e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => ![CACHE, IMAGES].includes(k)).map((k) => caches.delete(k)))).then(() => self.clients.claim())));

async function fromCache(name, request) {
  const cache = await caches.open(name), hit = await cache.match(request);
  if (hit) return hit;
  const fresh = await fetch(request);
  if (fresh.ok) {
    await cache.put(request, fresh.clone());
    if (name === IMAGES) { const keys = await cache.keys(); if (keys.length > MAX_IMAGES) await cache.delete(keys[0]); }
  }
  return fresh;
}
async function freshFirst(request, key = request) {
  const cache = await caches.open(CACHE);
  try { const fresh = await fetch(request); if (fresh.ok) await cache.put(key, fresh.clone()); return fresh; }
  catch { return (await cache.match(key)) || (await cache.match('/offline.html')); }
}
self.addEventListener('fetch', (e) => {
  const { request } = e, url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== location.origin) return;
  if (request.mode === 'navigate') e.respondWith(freshFirst(request, '/'));
  else if (url.pathname.startsWith('/assets/')) e.respondWith(fromCache(CACHE, request)); // file names change with every build
  else if (url.pathname.startsWith('/images/')) e.respondWith(fromCache(IMAGES, request));
  else if (url.pathname.startsWith('/data/')) e.respondWith(freshFirst(request));
});

// Push notifications, sent by the marketplace server through Firebase.
self.addEventListener('push', (e) => {
  const m = e.data?.json() || {}, n = m.notification || {};
  e.waitUntil(self.registration.showNotification(n.title || 'Sparefixer', { body: n.body || '', icon: '/images/icons/icon-192.png', data: { link: m.fcmOptions?.link || m.webpush?.fcm_options?.link || '/notifications' } }));
});
self.addEventListener('notificationclick', (e) => { e.notification.close(); const to = new URL(e.notification.data?.link || '/', location.origin); if (to.origin === location.origin) e.waitUntil(clients.openWindow(to.href)); });
