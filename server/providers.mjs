import { businesses, overpassQuery, radii, validPoint } from './businesses.mjs';

export class Failure extends Error {
  constructor(status, message, retry = 0) {
    super(message);
    this.status = status;
    this.retry = retry;
  }
}
const bad = (message) => new Failure(400, message);
export function providers(env, fetcher = fetch) {
  const production = env.NODE_ENV === 'production';
  const required = [
    'OVERPASS_URL',
    'GEOCODER_URL',
    'OSRM_URL',
    'TILE_URL',
    'TILE_CREDIT',
    'PROVIDER_CONTACT',
  ];
  if (production && required.some((key) => !env[key]))
    throw Error('Set production map providers and contact in .env: ' + required.join(', '));
  const tiles = env.TILE_URL || 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
  const config = {
    placesEnabled: Boolean(env.GOOGLE_PLACES_API_KEY),
    tiles,
    fallbackStyle:
      env.FALLBACK_MAP_STYLE ?? (production ? '' : 'https://tiles.openfreemap.org/styles/positron'),
    credit: env.TILE_CREDIT || '',
    darkTiles: env.DARK_TILE_URL || '',
    darkCredit: env.DARK_TILE_CREDIT || '',
  };
  const ua =
    'Sparefixer-Locator/1.0' +
    (env.PROVIDER_CONTACT ? ' (' + env.PROVIDER_CONTACT + ')' : ' (local interactive development)');
  // Each setting may list several comma-separated endpoints; they are tried in order.
  const list = (value, fallback) =>
    (value || fallback)
      .split(',')
      .map((u) => u.trim().replace(/\/$/, ''))
      .filter(Boolean);
  const endpoints = {
    nearby: list(
      env.OVERPASS_URL,
      'https://overpass.private.coffee/api/interpreter,https://overpass-api.de/api/interpreter',
    ),
    geocode: list(
      env.GEOCODER_URL,
      'https://nominatim.openstreetmap.org/search,https://photon.komoot.io/api',
    ),
    route: list(
      env.OSRM_URL,
      'https://routing.openstreetmap.de/routed-car,https://router.project-osrm.org',
    ),
  };
  // Try each endpoint; a provider failure moves on, a validation failure (4xx other than 429) stops.
  async function firstWorking(urls, signal, attempt) {
    let last;
    for (const base of urls) {
      try {
        return await attempt(base);
      } catch (err) {
        if (signal.aborted) throw err; // a cancelled request never falls through to another provider
        if (err instanceof Failure && err.status < 500 && err.status !== 429) throw err;
        last = err;
      }
    }
    throw last;
  }
  const placesFrom = (d) => {
    // Nominatim returns an array; Photon returns GeoJSON features.
    if (Array.isArray(d))
      return d.map((x) => ({ name: x.display_name, lat: parseFloat(x.lat), lng: parseFloat(x.lon) }));
    if (Array.isArray(d?.features))
      return d.features.map((f) => {
        const p = f.properties || {},
          c = f.geometry?.coordinates || [];
        return {
          name: [...new Set([p.name, p.city, p.state, p.country].filter(Boolean))].join(', '),
          lat: c[1],
          lng: c[0],
        };
      });
    throw new Failure(502, 'Invalid area search response.');
  };
  const next = new Map(),
    cache = new Map(),
    pending = new Map();
  const intervals = { nearby: 3000, geocode: 1100, route: 1100, places: 2500 };
  const limit = 256;
  async function load(kind, key, ttl, signal, work) {
    signal.throwIfAborted();
    const now = Date.now(),
      hit = cache.get(key);
    if (hit?.expires > now) return hit.data;
    let entry = pending.get(key);
    if (!entry || entry.controller.signal.aborted) {
      const wait = (next.get(kind) || 0) - now;
      if (wait > 0 || pending.size >= 12)
        throw new Failure(
          429,
          'Provider is busy. Try again shortly.',
          Math.max(1, Math.ceil(wait / 1000)),
        );
      next.set(kind, now + intervals[kind]);
      const controller = new AbortController();
      entry = { controller, readers: 0 };
      const task = entry;
      task.promise = work(AbortSignal.any([controller.signal, AbortSignal.timeout(32000)]))
        .then((data) => {
          if (ttl && !controller.signal.aborted) {
            if (cache.size >= limit) cache.delete(cache.keys().next().value);
            cache.set(key, { data, expires: Date.now() + ttl });
          }
          return data;
        })
        .catch((err) => {
          if (err.retry) next.set(kind, Math.max(next.get(kind), Date.now() + err.retry * 1000));
          throw err;
        })
        .finally(() => {
          if (pending.get(key) === task) pending.delete(key);
        });
      pending.set(key, entry);
    }
    entry.readers++;
    let released = false;
    const release = () => {
      if (!released && --entry.readers === 0) entry.controller.abort();
      released = true;
    };
    signal.addEventListener('abort', release, { once: true });
    try {
      return await entry.promise;
    } finally {
      signal.removeEventListener('abort', release);
      release();
    }
  }
  async function json(url, options) {
    let r;
    try {
      r = await fetcher(url, {
        ...options,
        headers: { 'User-Agent': ua, Accept: 'application/json', ...options.headers },
      });
      if (!r.ok) {
        const raw = r.headers.get('retry-after');
        const seconds = Number(raw) || (Date.parse(raw) - Date.now()) / 1000;
        throw new Failure(
          r.status === 429 ? 429 : 502,
          'Map provider unavailable. Please retry.',
          r.status === 429 || raw ? Math.max(1, Math.ceil(seconds || 15)) : 0,
        );
      }
      return await r.json();
    } catch (error) {
      if (error instanceof Failure) throw error;
      throw new Failure(
        options.signal.aborted ? 504 : 502,
        'Map provider did not respond. Please retry.',
      );
    }
  }
  async function run(kind, b, signal) {
    if (kind === 'nearby') {
      if (!validPoint(b.center) || !radii.includes(b.radius))
        throw bad('Choose a valid area and radius.');
      const center = { lat: +b.center.lat.toFixed(2), lng: +b.center.lng.toFixed(2) };
      const key = ['nearby', center.lat, center.lng, b.radius].join('/');
      // Max offset from a 0.01-degree cell center is under 790 m; client clips to its exact circle.
      return load(kind, key, 300000, signal, (s) =>
        firstWorking(endpoints.nearby, s, async (base) => {
          const url = new URL(base);
          url.searchParams.set('data', overpassQuery(center, b.radius + 850));
          const d = await json(url, { signal: s });
          if (!Array.isArray(d?.elements) || d.remark)
            throw new Failure(503, 'Incomplete shop search. Retry or choose a smaller radius.');
          return businesses(d.elements);
        }),
      );
    }
    if (kind === 'geocode') {
      const q = typeof b.query === 'string' && b.query.trim();
      if (!q || q.length < 2 || q.length > 120)
        throw bad('Enter a city, area or PIN code (2–120 characters).');
      return load(kind, 'place/' + q.toLowerCase(), 3600000, signal, (s) =>
        firstWorking(endpoints.geocode, s, async (base) => {
          const url = new URL(base);
          for (const [k, v] of Object.entries({ q, format: 'jsonv2', limit: '5' }))
            url.searchParams.set(k, v);
          const d = await json(url, { signal: s });
          return placesFrom(d).filter((x) => x.name && validPoint(x));
        }),
      );
    }
    if (kind === 'places') {
      if (!env.GOOGLE_PLACES_API_KEY) throw new Failure(404, 'Additional listings are not configured.');
      if (!validPoint(b.center) || !radii.includes(b.radius))
        throw bad('Choose a valid area and radius.');
      const circle = { center: { latitude: b.center.lat, longitude: b.center.lng }, radius: b.radius };
      // No cache or background prefetch of Google content. Explicit user action only.
      return load(kind, 'places/' + JSON.stringify(circle), 0, signal, async (s) => {
        const fields = [
          'id',
          'displayName',
          'primaryTypeDisplayName',
          'formattedAddress',
          'location',
          'googleMapsUri',
          'rating',
          'userRatingCount',
          'nationalPhoneNumber',
          'regularOpeningHours',
          'attributions',
        ];
        const data = await json('https://places.googleapis.com/v1/places:searchNearby', {
          method: 'POST',
          signal: s,
          headers: {
            'Content-Type': 'application/json',
            'X-Goog-Api-Key': env.GOOGLE_PLACES_API_KEY,
            'X-Goog-FieldMask': fields.map((f) => 'places.' + f).join(','),
          },
          body: JSON.stringify({
            includedTypes: ['car_repair', 'auto_parts_store', 'tire_shop'],
            rankPreference: 'DISTANCE',
            maxResultCount: 20,
            locationRestriction: { circle },
          }),
        });
        return (data.places || [])
          .filter(
            (p) =>
              p.id &&
              p.displayName?.text &&
              validPoint({ lat: p.location?.latitude, lng: p.location?.longitude }),
          )
          .map((p) => ({
            id: p.id,
            name: p.displayName.text,
            kind: p.primaryTypeDisplayName?.text || '',
            address: p.formattedAddress || '',
            point: { lat: p.location.latitude, lng: p.location.longitude },
            phone: p.nationalPhoneNumber || '',
            rating: p.rating,
            count: p.userRatingCount,
            hours: p.regularOpeningHours?.weekdayDescriptions || [],
            url: p.googleMapsUri,
            credits: p.attributions || [],
          }));
      });
    }
    if (kind === 'route') {
      if (!validPoint(b.from) || !validPoint(b.to)) throw bad('Invalid route endpoints.');
      const pair = [b.from, b.to].map((p) => p.lng.toFixed(5) + ',' + p.lat.toFixed(5)).join(';');
      // Routes and precise origins never enter the cache.
      return load(kind, 'route/' + pair, 0, signal, (s) =>
        firstWorking(endpoints.route, s, async (base) => {
          const d = await json(
            base + '/route/v1/driving/' + pair + '?overview=full&geometries=geojson&steps=false',
            { signal: s },
          );
          const r = d?.routes?.[0];
          if (d.code === 'NoRoute' || d.code === 'NoSegment')
            throw new Failure(404, 'No driving route found.');
          if (
            d.code !== 'Ok' ||
            !Number.isFinite(r?.distance) ||
            !Number.isFinite(r?.duration) ||
            r.geometry?.type !== 'LineString' ||
            !Array.isArray(r.geometry.coordinates) ||
            r.geometry.coordinates.length < 2 ||
            !r.geometry.coordinates.every((p) => Array.isArray(p) && validPoint({ lat: p[1], lng: p[0] }))
          )
            throw new Failure(502, 'Routing data unavailable.');
          return { distance: r.distance, duration: r.duration, geometry: r.geometry };
        }),
      );
    }
    throw new Failure(404, 'Unknown map endpoint.');
  }
  return { run, config };
}
