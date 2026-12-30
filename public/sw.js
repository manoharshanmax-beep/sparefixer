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

// Alerts. The site's own server only says “look now”, and what is new is asked here (worker/push.js). The marketplace server sends the words along, through Firebase.
const show = (title, body, link, more) => self.registration.showNotification(title, { body, icon: '/images/icons/icon-192.png', data: { link: link || '/notifications' }, ...more });
async function look() {
  const endpoint = (await self.registration.pushManager.getSubscription())?.endpoint;
  const { news } = await fetch('/api/news', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ endpoint }) }).then((r) => r.json()).catch(() => ({}));
  if (!news) return show('Sparefixer', 'Something is new. Open Sparefixer to see it.');
  for (const n of news.reverse()) await show('Sparefixer', n.text, n.link, { tag: n.id });
  // Two that came together were both shown by the first one. A browser wants to see something each time, so the last one is shown again without a sound.
  const last = !news.length && (await self.registration.getNotifications()).at(-1);
  if (last) await show(last.title, last.body, last.data?.link, { tag: last.tag, silent: true });
}
self.addEventListener('push', (e) => {
  const m = e.data?.json(), n = m?.notification || {};
  e.waitUntil(m ? show(n.title || 'Sparefixer', n.body || '', m.fcmOptions?.link || m.webpush?.fcm_options?.link) : look());
});
self.addEventListener('notificationclick', (e) => { e.notification.close(); const to = new URL(e.notification.data?.link || '/', location.origin); if (to.origin === location.origin) e.waitUntil(clients.openWindow(to.href)); });
