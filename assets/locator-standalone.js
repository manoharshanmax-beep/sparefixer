// Limited to one user's interactive requests. Production deployments use the
// same-origin server, where rate limits and private credentials are shared.
const SparefixerStandalone = (() => {
  const cache = new Map(),
    next = new Map();
  const config = {
    standalone: true,
    placesEnabled: false,
    tiles: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
    fallbackStyle: 'https://tiles.openfreemap.org/styles/positron',
  };
  async function json(url, signal) {
    const r = await fetch(url, {
      signal,
      credentials: 'omit',
      referrerPolicy: 'strict-origin-when-cross-origin',
    });
    if (!r.ok) {
      const error = Error('The map provider is temporarily unavailable.');
      error.status = r.status;
      const raw = r.headers.get('Retry-After');
      error.cooldown = Math.min(3600000, Math.max(1000, (Number(raw) || 15) * 1000));
      throw error;
    }
    return r.json();
  }
  // Try each provider in turn so one outage or rate limit does not blank the map.
  async function firstWorking(urls, attempt, signal) {
    let last;
    for (const u of urls) {
      try {
        return await attempt(u);
      } catch (e) {
        if (signal.aborted) throw e;
        last = e;
      }
    }
    throw last;
  }
  const overpass = [
    'https://overpass.private.coffee/api/interpreter',
    'https://overpass-api.de/api/interpreter',
  ];
  const routers = [
    'https://routing.openstreetmap.de/routed-car',
    'https://router.project-osrm.org',
  ];
  async function query(kind, b, signal) {
    if (kind === 'nearby') {
      return firstWorking(
        overpass,
        async (base) => {
          const url = new URL(base);
          url.searchParams.set('data', SparefixerOSM.overpassQuery(b.center, b.radius + 850));
          const data = await json(url, signal);
          if (!Array.isArray(data?.elements) || data.remark) throw Error('Incomplete directory response.');
          return SparefixerOSM.businesses(data.elements);
        },
        signal,
      );
    }
    if (kind === 'geocode') {
      const data = await firstWorking(
        ['photon', 'nominatim'],
        async (which) => {
          const url = new URL(
            which === 'photon'
              ? 'https://photon.komoot.io/api/'
              : 'https://nominatim.openstreetmap.org/search',
          );
          url.searchParams.set('q', b.query);
          url.searchParams.set('limit', '5');
          if (which === 'nominatim') url.searchParams.set('format', 'jsonv2');
          const d = await json(url, signal);
          if (which === 'nominatim' && Array.isArray(d))
            return {
              features: d.map((x) => ({
                properties: { name: x.display_name },
                geometry: { coordinates: [parseFloat(x.lon), parseFloat(x.lat)] },
              })),
            };
          if (!Array.isArray(d.features)) throw Error('Area search is temporarily unavailable.');
          return d;
        },
        signal,
      );
      return data.features
        .map((f) => {
          const props = f.properties || {},
            coords = f.geometry?.coordinates || [];
          return {
            name: [
              ...new Set([props.name, props.city, props.state, props.country].filter(Boolean)),
            ].join(', '),
            lat: coords[1],
            lng: coords[0],
          };
        })
        .filter((p) => p.name && SparefixerOSM.validPoint(p));
    }
    if (kind === 'route') {
      const points = [b.from, b.to].map((p) => p.lng.toFixed(5) + ',' + p.lat.toFixed(5)).join(';');
      return firstWorking(
        routers,
        async (base) => {
          const data = await json(
            base + '/route/v1/driving/' + points + '?overview=full&geometries=geojson&steps=false',
            signal,
          );
          const route = data.routes?.[0];
          if (
            data.code !== 'Ok' ||
            !Number.isFinite(route?.distance) ||
            !Number.isFinite(route?.duration) ||
            route.geometry?.type !== 'LineString'
          )
            throw Error('No driving route is available.');
          return { distance: route.distance, duration: route.duration, geometry: route.geometry };
        },
        signal,
      );
    }
    throw Error('This feature requires the hosted locator.');
  }
  async function request(kind, b, signal) {
    const key = kind + JSON.stringify(b),
      hit = cache.get(key),
      now = Date.now();
    if (hit && hit.until > now) return hit.result;
    if ((next.get(kind) || 0) > now) throw Error('Please wait a moment before searching again.');
    next.set(kind, now + (kind === 'nearby' ? 3000 : 1100));
    try {
      const result = await query(kind, b, signal);
      if (kind !== 'route') {
        if (cache.size >= 80) cache.delete(cache.keys().next().value);
        cache.set(key, { result, until: now + (kind === 'nearby' ? 300000 : 3600000) });
      }
      return result;
    } catch (e) {
      if (e.status === 429) next.set(kind, Date.now() + e.cooldown);
      if (signal.aborted) throw new DOMException('Cancelled', 'AbortError');
      if (kind === 'nearby')
        throw Error(
          'The live shop directory could not be reached. Retry live search or open this area in Google Maps.',
        );
      if (kind === 'geocode')
        throw Error('Area search is unavailable. Pan to your area and choose Search this area.');
      throw Error('Routing is unavailable. Use Get directions to open navigation.');
    }
  }
  return { config, request };
})();
