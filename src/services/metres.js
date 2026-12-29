// Distances on their own: the first page needs them, and not the map code in location.js and osm.js.
export function meters(a, b) {
  const rad = Math.PI / 180;
  const h =
    Math.sin(((a.lat - b.lat) * rad) / 2) ** 2 +
    Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(((a.lng - b.lng) * rad) / 2) ** 2;
  return 12742000 * Math.asin(Math.sqrt(Math.min(1, h)));
}
// Haversine straight-line distance. A seller without a place on the map is never “near”.
export const metres = (a, b) => (a && b ? meters(a, b) : Infinity);
