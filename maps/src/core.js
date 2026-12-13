export const cats = [
  "Car",
  "Bike",
  "Parts",
  "Tyres",
  "Battery",
  "Electrical",
  "Service",
  "Towing",
  "Roadside",
];
const terms = [
  /\bcar|கார்/,
  /bike|motorcycle|scoot|two wheeler|பைக்|இருசக்கர/,
  /parts|spare|உதிரி/,
  /tyre|tire|punct|panch|panchar|puncar|பஞ்ச|டயர்/,
  /batter|பேட்டரி/,
  /electric|wiring|எலக்ட்ரி|மின்சார/,
  /service|சர்வீஸ்/,
  /tow|டோயிங்/,
  /roadside|emergency|அவசர/,
];
export function parse(raw) {
  let q = raw.trim().toLowerCase();
  let place =
    q.match(
      /(?:^|\s)(?:in|at|near)\s+(?!me\b)(.+?)(?:\s+within.*)?[?.!]*$/,
    )?.[1] || q.match(/^(.+?)(?:\s+la\b|யில்|வில்|இல்)\s/)?.[1];
  let i = [3, 2, 4, 5, 7, 8, 1, 0, 6].find((i) => terms[i].test(q));
  let cat =
    cats[i] ||
    (/mechan|mech|mekan|repair|garage|broke|start|vandi|workshop|pazhuthu|மெக்கா|மெக்க|மெக்கானிக்|மெகானிக்|பழுது|வண்டி/.test(
      q,
    )
      ? "Mechanics"
      : "");
  let km = Number(q.match(/(\d+(?:\.\d+)?)\s*(?:km|kilomet|கி)/)?.[1]);
  return {
    cat,
    place,
    km: km ? Math.min(50, Math.max(0.5, km)) : null,
    open: /open|thiran|திறந்/.test(q),
    name: cat || place ? "" : q,
  };
}
export function distance(a, b) {
  let r = Math.PI / 180;
  return (
    12742000 *
    Math.asin(
      Math.min(
        1,
        Math.sqrt(
          Math.sin(((a.lat - b.lat) * r) / 2) ** 2 +
            Math.cos(a.lat * r) *
              Math.cos(b.lat * r) *
              Math.sin(((a.lon - b.lon) * r) / 2) ** 2,
        ),
      ),
    )
  );
}
export function osm(e) {
  let t = e.tags || {},
    p = e.center || e,
    n = t.name || t["name:en"] || t["name:ta"],
    c = new Set(),
    s = t.shop;
  if (!n || !Number.isFinite(p.lat)) return;
  if (
    s === "car_repair" ||
    t["service:vehicle:repair"] === "yes" ||
    t.craft === "car_repair"
  )
    c.add("Car");
  if (s === "motorcycle_repair" || t["service:motorcycle:repair"] === "yes")
    c.add("Bike");
  if (
    /^(car_parts|motorcycle_parts|auto_parts)$/.test(s) ||
    t["service:motorcycle:parts"] === "yes"
  )
    c.add("Parts");
  if (s === "tyres" || t["service:vehicle:tyres"] === "yes") c.add("Tyres");
  if (s === "car_battery" || t["service:vehicle:batteries"] === "yes")
    c.add("Battery");
  if (t["service:vehicle:electrical"] === "yes" || s === "auto_electrician")
    c.add("Electrical");
  if (t.amenity === "towing" || t.emergency === "towing" || s === "towing")
    c.add("Towing");
  if (t.emergency === "roadside_assistance") c.add("Roadside");
  if (c.has("Car") || c.has("Bike")) c.add("Service");
  if (!c.size) return;
  return {
    id: e.type + e.id,
    lat: p.lat,
    lon: p.lon,
    name: n,
    categories: [...c],
    address: ["housenumber", "street", "suburb", "city"]
      .map((k) => t["addr:" + k])
      .filter(Boolean)
      .join(", "),
    hours: t.opening_hours,
    phone: t.phone || t["contact:phone"],
    whatsapp: t["contact:whatsapp"],
    source: "OpenStreetMap",
  };
}
export function shortlist(items, a, intent, km, open) {
  let arr = [];
  for (let b of items
    .filter(Boolean)
    .sort((a, b) => Number(!!b.verified) - Number(!!a.verified))) {
    let direct = distance(a, b),
      cat = intent.cat;
    if (
      direct > km * 1000 ||
      (cat &&
        !(cat === "Mechanics"
          ? b.categories.some((c) => ["Bike", "Car", "Service"].includes(c))
          : b.categories.includes(cat))) ||
      (intent.name && !b.name.toLowerCase().includes(intent.name)) ||
      (intent.open && !open(b.hours))
    )
      continue;
    let norm = (s) => s.toLowerCase().replace(/[^\p{L}\p{N}\p{M}]/gu, "");
    if (
      !arr.some(
        (x) =>
          distance(x, b) < 80 &&
          (norm(x.name) === norm(b.name) ||
            (b.phone && norm(x.phone || "") === norm(b.phone))),
      )
    )
      arr.push({ ...b, direct });
  }
  return arr.sort((a, b) => a.direct - b.direct);
}
export function rank(items, m) {
  return items
    .map((x, i) => ({
      ...x,
      meters: m.distances[0][i],
      seconds: m.durations[0][i],
    }))
    .sort((a, b) => (a.meters ?? Infinity) - (b.meters ?? Infinity));
}
export function watch(geo, success, error) {
  if (!geo) {
    error("GPS unavailable. Pick a point on the map.");
    return () => {};
  }
  let id = geo.watchPosition(
    ({ coords: c }) =>
      success({ lat: c.latitude, lon: c.longitude, accuracy: c.accuracy }),
    (e) =>
      error(
        (e.code === 1
          ? "Location blocked. Allow it in site settings."
          : "No GPS fix.") + " Pick a point on the map.",
      ),
    { maximumAge: 15000, enableHighAccuracy: true, timeout: 18000 },
  );
  return () => geo.clearWatch(id);
}
// Project onto each nearby route segment, including long roads with sparse vertices.
export function offRoute(p, line, limit = 120) {
  const cos = Math.cos((p.lat * Math.PI) / 180);
  const local = ([x, y]) => [(x - p.lon) * 111320 * cos, (y - p.lat) * 111320];
  for (let i = 1; i < line.length; i++) {
    const [x, y] = local(line[i - 1]),
      [u, v] = local(line[i]);
    const dx = u - x,
      dy = v - y;
    const t = Math.min(
      1,
      Math.max(0, -(x * dx + y * dy) / (dx * dx + dy * dy || 1)),
    );
    if (Math.hypot(x + dx * t, y + dy * t) <= limit) return false;
  }
  return true;
}
