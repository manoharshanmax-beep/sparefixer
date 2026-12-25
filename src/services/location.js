import { OSM } from './osm.js';
import { fetchData } from './catalogue.js';
import { searchable } from './text.js';

export const metres = OSM.meters; // Haversine straight-line distance
export const distanceText = (m) => (m < 950 ? `${Math.round(m / 10) * 10} m` : `${(m / 1000).toFixed(m < 9950 ? 1 : 0)} km`);

const GPS_ERRORS = {
  1: 'Location is blocked for this site. Allow it from the icon beside the address bar, or choose your area below.',
  2: 'Your device could not find its position. Choose your area below.',
  3: 'Finding your position took too long. Try again, or choose your area below.',
};
export function gps() {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) return reject(Error('This browser cannot share its location. Choose your area below.'));
    const ok = (p) => resolve({ lat: p.coords.latitude, lng: p.coords.longitude, accuracy: p.coords.accuracy, source: 'gps', label: 'Your location' });
    const rough = (e) => (e.code === 1 ? reject(Error(GPS_ERRORS[1])) : navigator.geolocation.getCurrentPosition(ok, (e2) => reject(Error(GPS_ERRORS[e2.code] || GPS_ERRORS[2])), { timeout: 12000, maximumAge: 300000 }));
    navigator.geolocation.getCurrentPosition(ok, rough, { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 });
  });
}

async function getJson(url, options = {}, ms = 12000) {
  const r = await fetch(url, { ...options, signal: AbortSignal.timeout(ms) });
  if (!r.ok) throw Error('Service unavailable');
  return r.json();
}

// Saved Tamil Nadu towns answer first; anything else goes to OpenStreetMap's search.
export async function findPlaces(text) {
  const q = searchable(text);
  if (!q) return [];
  const rank = { city: 0, town: 1, suburb: 2 };
  const towns = await fetchData('towns').catch(() => []);
  const local = towns.filter((t) => searchable(t[0]).startsWith(q)).sort((a, b) => rank[a[1]] - rank[b[1]]).slice(0, 6)
    .map(([label, , lat, lng]) => ({ label, note: 'Tamil Nadu region', lat, lng, source: 'manual' }));
  if (local.length) return local;
  const found = await getJson(`https://nominatim.openstreetmap.org/search?format=jsonv2&countrycodes=in&limit=6&q=${encodeURIComponent(text)}`)
    .catch(() => { throw Error('Place search is not reachable right now. Try a nearby town, or pick a point on the map.'); });
  return found.map((f) => { const [label, ...rest] = f.display_name.split(', '); return { label, note: rest.slice(0, 3).join(', '), lat: +f.lat, lng: +f.lon, source: 'manual' }; });
}
// Town, district and state of a PIN code, or null when OpenStreetMap does not know it.
export async function findPin(pin) {
  const [f] = await getJson(`https://nominatim.openstreetmap.org/search?format=jsonv2&addressdetails=1&countrycodes=in&limit=1&postalcode=${pin}`), a = f?.address;
  return a?.state ? { city: a.city || a.town || a.village || a.municipality || '', district: a.state_district || a.county || '', state: a.state } : null;
}
export async function reverse(point) {
  const { address: a } = await getJson(`https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${point.lat}&lon=${point.lng}`);
  return {
    address: [a.house_number, a.road, a.neighbourhood || a.suburb].filter(Boolean).join(', '),
    street: a.road || '', area: a.neighbourhood || a.suburb || '',
    city: a.city || a.town || a.village || a.municipality || '',
    district: a.state_district || a.county || '', state: a.state || '', pin: (a.postcode || '').replace(/\D/g, ''),
  };
}

// ---- Public listings. Never shown as Sparefixer sellers. ----
const row = ([id, name, lat, lng, kind, address, phone]) => ({ id: 'ov-' + id, name, point: { lat, lng }, groups: [kind], address, phone, hours: '', listing: 'Overture Maps' });
const fromOsm = (s) => ({ id: 'osm-' + s.id, name: s.name || 'Unnamed listing', point: s.point, groups: s.kinds, address: s.address, phone: s.phone, hours: s.hours, services: s.services, website: s.website, listing: 'OpenStreetMap' });

async function bundled(point, radius) {
  const index = await fetchData('places/index');
  const dLat = radius / 111000, dLng = dLat / Math.cos((point.lat * Math.PI) / 180);
  const keys = index.keys.filter((k) => {
    const [x, y] = k.split('_').map((n) => n / 2);
    return x <= point.lng + dLng && x + 0.5 >= point.lng - dLng && y <= point.lat + dLat && y + 0.5 >= point.lat - dLat;
  });
  const cells = await Promise.all(keys.map((k) => fetchData('places/' + k).catch(() => [])));
  const osm = await fetchData('osm-shops').catch(() => ({ shops: [] }));
  return { covered: keys.length > 0, list: [...cells.flat().map(row), ...osm.shops.map(fromOsm)] };
}

const live = new Map();
async function overpass(point, radius) {
  const at = { lat: +point.lat.toFixed(2), lng: +point.lng.toFixed(2) };
  const key = `${at.lat},${at.lng},${radius}`;
  const hit = live.get(key);
  if (hit && Date.now() - hit.at < 600000) return hit.list;
  const body = new URLSearchParams({ data: OSM.overpassQuery(at, radius + 1500) });
  let data;
  for (const url of ['https://overpass-api.de/api/interpreter', 'https://overpass.private.coffee/api/interpreter']) {
    try { data = await getJson(url, { method: 'POST', body }, 20000); break; } catch { /* try the next server */ }
  }
  if (!data) throw Error('Live map listings are not reachable right now.');
  const list = OSM.businesses(data.elements || []).map(fromOsm);
  live.set(key, { at: Date.now(), list });
  return list;
}

function tidy(list, point, radius) {
  const seen = [];
  return list.map((s) => ({ ...s, metres: metres(point, s.point) })).filter((s) => {
    if (s.metres > radius) return false;
    const name = searchable(s.name);
    const twin = s.name !== 'Unnamed listing' && seen.some((o) => o.name === name && metres(o.point, s.point) < 120);
    if (!twin) seen.push({ name, point: s.point });
    return !twin;
  }).sort((a, b) => a.metres - b.metres);
}

// Calls onResult first with saved listings, then again when live data arrives.
export async function publicListings(point, radius, onResult) {
  const saved = await bundled(point, radius).catch(() => ({ list: [] }));
  const first = tidy(saved.list, point, radius);
  onResult({ list: first, live: false });
  try {
    onResult({ list: tidy([...saved.list, ...(await overpass(point, radius))], point, radius), live: true });
  } catch (e) {
    onResult({ list: first, live: true, warning: first.length ? '' : e.message });
  }
}

export async function drivingRoute(from, to) {
  const d = await getJson(`https://router.project-osrm.org/route/v1/driving/${from.lng},${from.lat};${to.lng},${to.lat}?overview=full&geometries=geojson`);
  const r = d.routes?.[0];
  if (!r) throw Error('No route');
  return { line: r.geometry.coordinates.map(([x, y]) => [y, x]), metres: r.distance, minutes: Math.round(r.duration / 60) };
}
export const directionsUrl = (p) => `https://www.google.com/maps/dir/?api=1&destination=${p.lat},${p.lng}`;
