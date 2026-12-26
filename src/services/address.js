// What a map service's answer means for one exact spot. Pure rules, covered by `npm test` with real answers.
const RAD = Math.PI / 180;
const metres = (a, b) => { const h = Math.sin(((b.lat - a.lat) * RAD) / 2) ** 2 + Math.cos(a.lat * RAD) * Math.cos(b.lat * RAD) * Math.sin(((b.lng - a.lng) * RAD) / 2) ** 2; return 12742000 * Math.asin(Math.sqrt(h)); };
const clamp = (x, a, b) => Math.min(Math.max(x, a), b);
// A swapped latitude and longitude lands outside India, so this catches it.
export const inIndia = (p) => p?.lat >= 6 && p.lat <= 38 && p.lng >= 68 && p.lng <= 98;
export const NO_STREET = 'Exact street address unavailable. Please confirm your location on the map or add a nearby landmark.';

// Highways are named after both of their ends: the road through Kovilpatti is the “Varanasi - Kanniyakumari Road (Old NH7)”.
// Written as an address that reads like a street in Kanniyakumari, so the road number, or “A to B road”, is used instead.
export function roadName(name = '') {
  const ref = name.match(/\(([^)]*\b(?:NH|SH|MDR|AH)\s?-?\d+\w*)\)/)?.[1] || name.match(/^((?:NH|SH|MDR|AH)\s?-?\d+\w*)$/)?.[1];
  if (ref) return `${ref} highway`;
  const ends = name.replace(/\s*\broad$/i, '').split(/\s+[-–]\s+/);
  return ends.length > 1 ? `${ends[0]} to ${ends.at(-1)} road` : name;
}
const near = (r, p) => { const [s, n, w, e] = (r.boundingbox || []).map(Number); return metres(p, n == null || Number.isNaN(n) ? { lat: +r.lat, lng: +r.lon } : { lat: clamp(p.lat, s, n), lng: clamp(p.lng, w, e) }); };
const town = (a) => a.city || a.town || a.village || a.hamlet || a.municipality || '';

// { street, area, landmark, city, district, state, pin, text, known } of a spot. Whatever the answer has from further away is left out,
// so an address never names a place the pin is not in.
export function readPlace(r, point) {
  const a = r?.address || {}, away = r?.address ? near(r, point) : Infinity;
  if (away > 5000 || (a.country_code && a.country_code !== 'in')) return { street: '', area: '', landmark: '', city: '', district: '', state: '', pin: '', text: '', known: false };
  const close = away <= 300, city = town(a), spot = close && (a.railway && a.railway !== a.road ? `${a.railway}${/station/i.test(a.railway) ? '' : ' railway station'}` : a.amenity || a.shop || a.tourism || a.highway || '');
  const out = { street: close ? roadName(a.road || a.pedestrian || a.residential) : '', area: [a.neighbourhood, a.suburb, a.city_district].find((x) => x && x !== city) || '', landmark: spot || '', city, district: a.state_district || a.county || '', state: a.state || '', pin: /^[1-9]\d{5}$/.test(String(a.postcode).replace(/\s/g, '')) ? String(a.postcode).replace(/\s/g, '') : '' };
  return { ...out, known: !!out.street, text: placeText({ ...out, taluk: a.county }) };
}
const placeText = (p) => [p.street, p.area, p.city || (p.taluk && p.taluk !== p.district && `${p.taluk} taluk`), p.district && p.district !== p.city && `${p.district} district`, [p.state, p.pin].filter(Boolean).join(' ')].filter(Boolean).join(', ');

// ---- Search results ----
const squash = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '');
// A search answer as { id, label, note, lat, lng, … }. The note tells two places of the same name apart.
export function readFound(f) {
  const a = f.address || {}, name = f.name || f.display_name?.split(', ')[0] || '', station = f.category === 'railway' || f.type === 'station';
  const label = station && !/station/i.test(name) ? `${name} railway station` : roadName(name), city = town(a), district = a.state_district || a.county || '';
  const note = [a.road && a.road !== name && roadName(a.road), a.suburb, city, district && `${district} district`, a.state, a.postcode].filter((x, i, all) => x && x !== name && all.indexOf(x) === i).join(', ');
  return { id: `${f.osm_type}:${f.osm_id}`, label, note, district, state: a.state || '', pin: a.postcode || '', area: /county|state_district|state|municipality/.test(f.addresstype) || f.category === 'boundary', lat: +f.lat, lng: +f.lon, source: 'manual' };
}
// One line for each real place. The same ID, or the same name in the same district within 15 km, is one place. Same names further apart stay.
export function uniquePlaces(list, from) {
  const out = [];
  for (const p of [...list].sort((a, b) => !!a.area - !!b.area)) if (!out.some((o) => o.id === p.id || (squash(o.label) === squash(p.label) && squash(o.district) === squash(p.district) && metres(o, p) < 15000))) out.push(p);
  return (inIndia(from) ? out.map((p) => ({ ...p, metres: metres(from, p) })).sort((a, b) => a.metres - b.metres) : out).slice(0, 8);
}
// The saved towns, used when the map service cannot be reached. They have no district, so each says how far it is from the nearest city.
export function savedTowns(towns, text) {
  const q = squash(text), rank = { city: 0, town: 1, suburb: 2 }, cities = towns.filter((t) => t[1] === 'city');
  if (!q) return [];
  return towns.filter((t) => squash(t[0]).startsWith(q)).sort((a, b) => rank[a[1]] - rank[b[1]]).slice(0, 8).map(([label, kind, lat, lng]) => {
    const [km, city] = cities.filter((c) => c[0] !== label).map((c) => [metres({ lat, lng }, { lat: c[2], lng: c[3] }) / 1000, c[0]]).sort((a, b) => a[0] - b[0])[0] || [];
    return { id: `${label}:${lat}`, label, note: kind === 'city' ? 'Tamil Nadu' : `${Math.round(km)} km from ${city}`, district: city || '', lat, lng, source: 'manual' };
  });
}
