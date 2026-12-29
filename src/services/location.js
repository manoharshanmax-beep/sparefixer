import { OSM } from './osm.js';
import { fetchData } from './catalogue.js';
import { searchable } from './text.js';
import { inIndia, readFound, readPlace, savedTowns, uniquePlaces } from './address.js';

export const metres = (a, b) => (a && b ? OSM.meters(a, b) : Infinity); // Haversine straight-line distance. A seller without a place on the map is never “near”
export const distanceText = (m) => (m < 950 ? `${Math.round(m / 10) * 10} m` : `${(m / 1000).toFixed(m < 9950 ? 1 : 0)} km`);

const GPS_ERRORS = {
  1: 'Location is blocked for this site. Allow it from the icon beside the address bar, or choose your area below.',
  2: 'Your device could not find its position. Choose your area below.',
  3: 'Finding your position took too long. Try again, or choose your area below.',
};
export const ROUGH = 50; // metres. A pin that is less exact than this is never used before someone has checked it.
export const AREA_ONLY = 1000; // a computer without GPS guesses from its network and can be a whole town away, so this places no pin at all
// Always a fresh position, never one the browser kept from another place. A phone's first answer is often rough, so with `wait`
// (milliseconds) it keeps listening for a better one and stops early once it is within 20 m. `heard` gets how exact it is so far.
export function gps(wait = 0, heard = () => {}) {
  return new Promise((resolve, reject) => {
    const geo = navigator.geolocation;
    if (!geo) return reject(Error('This browser cannot share its location. Choose your area below.'));
    let best = null, over = !wait;
    const finish = (code) => { geo.clearWatch(id); clearTimeout(timer); if (best && !inIndia(best)) reject(Error('Your device gave a position outside India. Search for the place, or move the pin.')); else if (best) resolve(best); else reject(Error(GPS_ERRORS[code] || GPS_ERRORS[2])); };
    const got = ({ coords: c }) => { if (!best || c.accuracy <= best.accuracy) best = { lat: c.latitude, lng: c.longitude, accuracy: Math.round(c.accuracy), source: 'gps', label: 'Your location' }; heard(best.accuracy); if (over || c.accuracy <= 20) finish(); };
    // Indoors the exact way can fail where the rough one still answers.
    const failed = (e) => { if (best) finish(); else if (e.code === 1) finish(1); else { over = true; geo.getCurrentPosition(got, (e2) => finish(e2.code), { timeout: 12000, maximumAge: 0 }); } };
    const id = geo.watchPosition(got, failed, { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 });
    const timer = setTimeout(() => { over = true; if (best) finish(); }, wait);
  });
}

async function getJson(url, options = {}, ms = 12000) {
  const r = await fetch(url, { ...options, signal: AbortSignal.timeout(ms) });
  if (!r.ok) throw Error('Service unavailable');
  return r.json();
}

// The address service: OpenStreetMap's own, or another server that speaks the same language (VITE_GEOCODER_URL).
// Its rules allow one question a second, so questions wait their turn.
const MAP = (import.meta.env.VITE_GEOCODER_URL || 'https://nominatim.openstreetmap.org').replace(/\/$/, '');
let free = 0;
async function askMap(path, q) {
  const now = Date.now(), wait = Math.max(0, free - now);
  free = now + wait + 1050;
  if (wait) await new Promise((r) => setTimeout(r, wait));
  return getJson(`${MAP}/${path}?${new URLSearchParams({ format: 'jsonv2', addressdetails: 1, 'accept-language': 'en', ...q })}`);
}
// Places in India with their town, district, state and PIN code, one line for each real place, nearest to `from` first.
export async function findPlaces(text, from) {
  if (!searchable(text)) return [];
  try { return uniquePlaces((await askMap('search', { q: text, countrycodes: 'in', limit: 15 })).map(readFound), from); } catch {
    const towns = uniquePlaces(savedTowns(await fetchData('towns').catch(() => []), text), from);
    if (towns.length) return towns;
    throw Error('Place search is not reachable right now. Try a nearby town, or pick a point on the map.');
  }
}
// Town, district and state of a PIN code, or null when OpenStreetMap does not know it.
export async function findPin(pin) {
  const [f] = await askMap('search', { countrycodes: 'in', limit: 1, postalcode: pin }), a = f?.address;
  return a?.state ? { city: a.city || a.town || a.village || a.municipality || '', district: a.state_district || a.county || '', state: a.state } : null;
}
// The address of exactly this spot, or nothing where the map service only knows something further away.
export const reverse = async (point) => readPlace(await askMap('reverse', { lat: point.lat.toFixed(6), lon: point.lng.toFixed(6), zoom: 18 }), point);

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
