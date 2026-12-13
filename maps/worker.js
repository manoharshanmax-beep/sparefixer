import { seo } from "./seo.js";
const json = (data, status = 200) =>
  Response.json(data, { status, headers: { "Cache-Control": "no-store" } });
const valid = (p) =>
  p &&
  Number.isFinite(p.lat) &&
  Number.isFinite(p.lon) &&
  Math.abs(p.lat) <= 90 &&
  Math.abs(p.lon) <= 180;
const selectors = [
  "shop~^(car_repair|car_parts|auto_parts|motorcycle_repair|motorcycle_parts|tyres|car_battery|auto_electrician|towing)$",
  "craft=car_repair",
  "service:motorcycle:repair=yes",
  "service:motorcycle:parts=yes",
  "service:vehicle:repair=yes",
  "service:vehicle:batteries=yes",
  "service:vehicle:tyres=yes",
  "service:vehicle:electrical=yes",
  "amenity=towing",
  "emergency~^(roadside_assistance|towing)$",
];
export async function api(req, e) {
  const path = new URL(req.url).pathname.slice(5);
  if (path === "config")
    return json({
      url: e.SUPABASE_URL,
      key: e.PUBLIC_KEY,
      modes: ["drive", "walk", "motorcycle"].filter((k) => e[k.toUpperCase()]),
      tiles: e.TILES,
      credit: e.CREDIT,
    });
  if (
    req.method !== "POST" ||
    Number(req.headers.get("content-length")) > 4096 ||
    !req.headers.get("content-type")?.includes("application/json")
  )
    return json({}, 400);
  if (
    e.LIMITER &&
    !(
      await e.LIMITER.limit({
        key: req.headers.get("CF-Connecting-IP") || "local",
      })
    ).success
  )
    return json({}, 429);
  let raw = await req.text();
  if (raw.length > 4096) return json({}, 413);
  let { p, km, query, points, mode, kind } = JSON.parse(raw);
  let url,
    opts = {
      headers: { "User-Agent": "SparefixerMaps/1.0 (" + e.SITE + ")" },
      signal: AbortSignal.timeout(22000),
    };
  if (
    path === "event" &&
    ["discovery", "navigation"].includes(kind) &&
    e.EVENT_KEY
  ) {
    let res = await fetch(e.SUPABASE_URL + "/rest/v1/rpc/record_map_event", {
      method: "POST",
      headers: {
        apikey: e.EVENT_KEY,
        ...(e.EVENT_KEY.startsWith("ey")
          ? { Authorization: "Bearer " + e.EVENT_KEY }
          : {}),
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ kind }),
    });
    return json({}, res.ok ? 200 : 502);
  } else if (
    path === "shops" &&
    valid(p) &&
    Number.isFinite(km) &&
    km > 0 &&
    km <= 51
  ) {
    url = e.OVERPASS;
    const dy = km / 110;
    const dx =
      dy /
      Math.max(
        0.001,
        Math.cos((Math.min(90, Math.abs(p.lat) + dy) * Math.PI) / 180),
      );
    const extent = [
      Math.max(-90, p.lat - dy),
      Math.max(-180, p.lon - dx),
      Math.min(90, p.lat + dy),
      Math.min(180, p.lon + dx),
    ]
      .map((n) => n.toFixed(6))
      .join(",");
    url +=
      "?" +
      new URLSearchParams({
        data:
          "[out:json][timeout:18][bbox:" +
          extent +
          "];(" +
          selectors
            .map((s) => {
              let [k, v] = s.split(/[=~]/);
              return (
                'nwr["' +
                k +
                '"' +
                (s.includes("~") ? "~" : "=") +
                '"' +
                v +
                '"]' +
                ";"
              );
            })
            .join("") +
          ");out center qt 2500;",
      });
  } else if (
    path === "place" &&
    typeof query === "string" &&
    query.length < 120 &&
    e.GEOCODER
  ) {
    url = e.GEOCODER + "?limit=6&q=" + encodeURIComponent(query);
  } else if (
    ["table", "route"].includes(path) &&
    ["drive", "walk", "motorcycle"].includes(mode) &&
    Array.isArray(points) &&
    points.length >= 2 &&
    points.length < 14 &&
    points.every(valid)
  ) {
    let base = e[mode.toUpperCase()];
    if (!base) return json({}, 503);
    url =
      base.replace("{action}", path) +
      "/" +
      points.map((t) => t.lon + "," + t.lat).join(";") +
      (path === "route"
        ? "?overview=full&geometries=geojson&steps=true"
        : "?sources=0&destinations=" +
          points
            .slice(1)
            .map((_, i) => i + 1)
            .join(";") +
          "&annotations=distance,duration");
  } else return json({}, 400);
  if (!url || url.startsWith("undefined")) return json({}, 503);
  let r = await fetch(url, opts);
  if (!r.ok) return json({}, 502);
  let data = await r.json();
  if (path === "place")
    return json(
      data.features.map(({ properties: t, geometry: g }) => ({
        label: [t.name, t.county, t.state, t.country, t.postcode]
          .filter(Boolean)
          .join(", "),
        lat: g.coordinates[1],
        lon: g.coordinates[0],
      })),
    );
  if (data.remark || (data.code && data.code !== "Ok")) return json({}, 502);
  return json(data);
}
export default {
  async fetch(req, e) {
    try {
      let path = new URL(req.url).pathname;
      if (path.startsWith("/api/")) return await api(req, e);
      if (
        /^\/(shops|mechanics|bike-repair|spare-parts)\/|^\/sitemap\.xml$/.test(
          path,
        )
      )
        return await seo(path, e);
      if (["/admin", "/owner"].includes(path))
        return e.ASSETS.fetch(new Request(new URL("/", req.url)));
      return e.ASSETS.fetch(req);
    } catch {
      return new Response("Service unavailable", { status: 503 });
    }
  },
};
