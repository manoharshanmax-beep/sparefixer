// Optional, single interactive smoke check against the running server's actual providers.
import { meters } from '../server/businesses.mjs';
const city = process.argv.slice(2).join(' ').trim();
if (!city) throw Error('Pass a city or PIN code, for example: node tests/live.mjs Chennai');
const base = process.env.TEST_APP_URL || 'http://127.0.0.1:8080';
async function call(kind, body) {
  const res = await fetch(base + '/api/locator/' + kind, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(40000),
  });
  const data = await res.json();
  if (!res.ok) throw Error(kind + ' ' + res.status + ': ' + data.error);
  return data;
}
const places = await call('geocode', { query: city });
if (!places.length) throw Error('No matching place.');
const from = { lat: places[0].lat, lng: places[0].lng },
  radius = 5000;
const nearby = (await call('nearby', { center: from, radius }))
  .filter((s) => meters(from, s.point) <= radius)
  .sort((a, b) => meters(from, a.point) - meters(from, b.point));
console.log(places[0].name + ' — ' + nearby.length + ' mapped shops within 5 km.');
if (nearby.length) {
  const shop = nearby[0];
  console.log(
    'Closest listing: ' +
      (shop.name || shop.kinds[0]) +
      ' (https://www.openstreetmap.org/' +
      shop.id +
      ')',
  );
  const route = await call('route', { from, to: shop.point });
  console.log(
    'Driving route: ' + Math.round(route.distance) + ' m, ' + Math.round(route.duration) + ' s.',
  );
}
