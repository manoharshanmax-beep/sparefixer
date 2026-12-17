import test from 'node:test';
import assert from 'node:assert/strict';
import { businesses, overpassQuery, meters } from '../server/businesses.mjs';
import { providers } from '../server/providers.mjs';
const signal = () => new AbortController().signal;
const center = { lat: 10, lng: 77 };
const nearby = { center, radius: 5000 };
const node = (id, tags, lat = 10, lon = 77) => ({ id, type: 'node', tags, lat, lon });
const resp = (x) => Response.json(x);
test('OSM nodes, ways and relations; duplicate representations merge, unrelated businesses stay separate', () => {
  const shops = businesses([
    node(1, { name: 'Test Garage', shop: 'car_repair', phone: '10001' }),
    {
      type: 'way',
      id: 2,
      center: { lat: 10.00001, lon: 77 },
      tags: { shop: 'car_repair', name: 'Test Garage', opening_hours: 'Mo-Fr' },
    },
    node(3, { shop: 'motorcycle_repair', name: 'Test Garage' }, 10.01),
    node(4, { shop: 'tyres' }),
    node(4, { shop: 'tyres' }),
    node(5, { shop: 'tyres', access: 'private' }),
    node(6, { shop: 'tyres' }, null),
    { type: 'relation', id: 7, center: { lat: 10, lon: 77 }, tags: { shop: 'car_parts' } },
  ]);
  assert.equal(shops.length, 4);
  assert.equal(shops[0].hours, 'Mo-Fr');
  assert.equal(shops[0].phone, '10001');
  assert.equal(shops[1].vehicle, 'Motorcycle repair');
  assert.equal(shops[2].name, '');
  assert.equal(shops[3].kinds[0], 'parts');
});
test('specialists require automotive evidence; parsing preserves source fields, missing ratings omitted', () => {
  const tags = [
    { emergency: 'road_service' },
    { shop: 'batteries', battery: 'car' },
    { craft: 'auto_electrician' },
    { shop: 'motorcycle_service' },
    { shop: 'car_parts' },
    { shop: 'tyres' },
    { shop: 'car_repair' },
  ];
  assert.deepEqual(
    businesses(tags.map((t, i) => node(i, t))).map((s) => s.kinds[0]),
    ['emergency', 'battery', 'electrical', 'service', 'parts', 'tyres', 'mechanic'],
  );
  assert.equal(businesses([node(42, { shop: 'batteries' })]).length, 0);
  assert.ok(!('rating' in businesses([node(5, { shop: 'car_repair', stars: '5' })])[0]));
});
test('query includes coordinates for nodes and centers for ways; high latitudes remain valid', () => {
  assert.match(overpassQuery(center, 5850), /out center;/);
  assert.match(overpassQuery({ lat: 89.99, lng: 179.98 }, 50850), /,-180.000000,90.000000,180.000000/);
  assert.ok(meters(center, { lat: 10.01, lng: 77 }) > 1000);
});
test('reject invalid coordinates, radius, geocoder input and production configuration', async () => {
  const p = providers({});
  await assert.rejects(p.run('nearby', { center: { lat: null, lng: 3 }, radius: 5000 }, signal()), {
    status: 400,
  });
  await assert.rejects(p.run('nearby', { center, radius: 35 }, signal()), { status: 400 });
  await assert.rejects(p.run('geocode', { query: ' ' }, signal()), { status: 400 });
  assert.throws(() => providers({ NODE_ENV: 'production' }));
});
test('coalesce equivalent area lookups, isolate subscriber cancellation, then serve cache', async () => {
  let calls = 0,
    finish,
    upstream;
  const p = providers({}, async (url, opts) => {
    calls++;
    upstream = opts.signal;
    await new Promise((resolve) => (finish = resolve));
    return resp({ elements: [] });
  });
  const c = new AbortController();
  const a = p.run('nearby', nearby, c.signal),
    b = p.run('nearby', { center: { lat: 10.001, lng: 77 }, radius: 5000 }, signal());
  c.abort();
  assert.equal(upstream.aborted, false);
  finish();
  await Promise.all([a, b]);
  await p.run('nearby', nearby, signal());
  assert.equal(calls, 1);
});
test('final subscriber leaving cancels upstream work', async () => {
  const p = providers(
    {},
    async (_url, { signal }) =>
      new Promise((_, reject) => signal.addEventListener('abort', () => reject(Error('aborted')))),
  );
  const c = new AbortController(),
    pending = p.run('nearby', nearby, c.signal);
  c.abort();
  await assert.rejects(pending, { status: 504 });
});
test('rate limit is application-wide; provider Retry-After is respected', async () => {
  const p = providers(
    {},
    async () => new Response('', { status: 429, headers: { 'Retry-After': '7' } }),
  );
  await assert.rejects(p.run('geocode', { query: 'City 1' }, signal()), { status: 429, retry: 7 });
  await assert.rejects(
    p.run('geocode', { query: 'City 2' }, signal()),
    (e) => e.status === 429 && e.retry >= 6,
  );
});
test('provider errors and partial Overpass output remain distinct from a genuine empty result', async () => {
  for (const [body, status] of [
    [{ remark: 'runtime error', elements: [] }, 503],
    [{ bad: true }, 503],
  ]) {
    await assert.rejects(providers({}, async () => resp(body)).run('nearby', nearby, signal()), {
      status,
    });
  }
  assert.deepEqual(
    await providers({}, async () => resp({ elements: [] })).run('nearby', nearby, signal()),
    [],
  );
});
test('driving route preserves OSRM coordinate order, distance and duration, and handles NoRoute', async () => {
  const to = { lat: 10.03, lng: 77.03 },
    geometry = {
      type: 'LineString',
      coordinates: [
        [77, 10],
        [77.03, 10.03],
      ],
    };
  const p = providers({}, async (url) => {
    assert.match(url, /77.00000,10.00000;77.03000,10.03000/);
    return resp({ code: 'Ok', routes: [{ geometry, duration: 400, distance: 4100 }] });
  });
  assert.deepEqual(await p.run('route', { from: center, to }, signal()), {
    geometry,
    duration: 400,
    distance: 4100,
  });
  await assert.rejects(
    providers({}, async () => resp({ code: 'NoRoute' })).run('route', { from: center, to }, signal()),
    { status: 404 },
  );
});
test('queries contain valid quoted Overpass selectors', () => {
  const q = overpassQuery(center, 5850);
  assert.match(q, /nwr\["shop"~"\^\([^"]+\)\$"\];/);
  assert.doesNotMatch(q, /""\]/);
});
test('Google Places is optional, server-keyed, and returns only available provider ratings', async () => {
  const off = providers({});
  await assert.rejects(off.run('places', nearby, signal()), { status: 404 });
  let calls = 0;
  const p = providers({ GOOGLE_PLACES_API_KEY: 'test-key' }, async (_url, opts) => {
    calls++;
    assert.equal(opts.headers['X-Goog-Api-Key'], 'test-key');
    assert.equal(JSON.parse(opts.body).locationRestriction.circle.radius, 5000);
    return resp({
      places: [
        {
          id: 'abc',
          displayName: { text: 'Test shop' },
          rating: 4.2,
          userRatingCount: 5,
          location: { latitude: 10, longitude: 77 },
        },
      ],
    });
  });
  assert.equal(JSON.stringify(p.config).includes('test-key'), false);
  assert.equal((await p.run('places', nearby, signal()))[0].rating, 4.2);
  await assert.rejects(p.run('places', nearby, signal()), { status: 429 });
  assert.equal(calls, 1);
});
test('a failing first provider falls through to the next for shops, areas and routes', async () => {
  const urls = [];
  const p = providers({}, async (url) => {
    urls.push(String(url));
    if (/private\.coffee|nominatim|routing\.openstreetmap/.test(String(url))) return new Response('', { status: 503 });
    if (/overpass-api/.test(String(url))) return resp({ elements: [] });
    if (/photon/.test(String(url)))
      return resp({ features: [{ properties: { name: 'Sattur', state: 'Tamil Nadu' }, geometry: { coordinates: [77.9, 9.35] } }] });
    return resp({ code: 'Ok', routes: [{ geometry: { type: 'LineString', coordinates: [[77, 10], [77.03, 10.03]] }, duration: 400, distance: 4100 }] });
  });
  assert.deepEqual(await p.run('nearby', nearby, signal()), []);
  assert.deepEqual(await p.run('geocode', { query: 'Sattur' }, signal()), [{ name: 'Sattur, Tamil Nadu', lat: 9.35, lng: 77.9 }]);
  assert.equal((await p.run('route', { from: center, to: { lat: 10.03, lng: 77.03 } }, signal())).distance, 4100);
  assert.ok(urls.some((u) => /overpass-api\.de/.test(u)) && urls.some((u) => /router\.project-osrm/.test(u)));
});
test('a genuine NoRoute answer is final and does not try another router', async () => {
  let calls = 0;
  const p = providers({}, async () => (calls++, resp({ code: 'NoRoute' })));
  await assert.rejects(p.run('route', { from: center, to: { lat: 10.03, lng: 77.03 } }, signal()), { status: 404 });
  assert.equal(calls, 1);
});
