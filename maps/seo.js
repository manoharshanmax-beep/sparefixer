const esc = (s) =>
  String(s ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
const slug = (s) =>
  encodeURIComponent(
    s
      .trim()
      .toLowerCase()
      .replace(/[^\p{L}\p{M}\p{N}]+/gu, "-"),
  );
export async function seo(path, e) {
  let pages = new Map();
  for (let start = 0; ; start += 500) {
    let r = await fetch(
      e.SUPABASE_URL +
        "/rest/v1/directory?select=data&data->>verified=eq.true&order=id&limit=500&offset=" +
        start,
      { headers: { apikey: e.PUBLIC_KEY } },
    );
    if (!r.ok) throw Error();
    let rows = await r.json();
    for (let { data: b } of rows) {
      let link = "/shops/" + slug(b.name) + "-" + b.id;
      pages.set(link, {
        title: b.name + " · " + b.city + " · " + b.address,
        shops: [{ ...b, link }],
        single: true,
      });
      for (let [key, label, types] of [
        ["mechanics", "Mechanics", ["Car", "Bike", "Service"]],
        ["bike-repair", "Bike repair", ["Bike"]],
        ["spare-parts", "Spare parts", ["Parts"]],
      ]) {
        if (!types.some((t) => b.categories.includes(t))) continue;
        let area = "/" + key + "/" + slug(b.city);
        if (!pages.has(area))
          pages.set(area, { title: label + " in " + b.city, shops: [] });
        pages.get(area).shops.push({ ...b, link });
      }
    }
    if (rows.length < 500) break;
  }
  let site = e.SITE;
  if (path === "/sitemap.xml")
    return new Response(
      '<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">' +
        [...pages.keys()]
          .map((x) => "<url><loc>" + esc(site + x) + "</loc></url>")
          .join("") +
        "</urlset>",
      { headers: { "content-type": "application/xml" } },
    );
  let page = pages.get(path);
  if (!page) return new Response("Location not found", { status: 404 });
  let { shops, title } = page;
  let graph = shops.map((b) => ({
    "@context": "https://schema.org",
    "@type": "LocalBusiness",
    name: b.name,
    address: {
      "@type": "PostalAddress",
      streetAddress: b.address,
      addressLocality: b.city,
    },
    telephone: b.phone,
    url: site + b.link,
    geo: { "@type": "GeoCoordinates", latitude: b.lat, longitude: b.lon },
  }));
  return new Response(
    `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${esc(title)} | Sparefixer Maps</title><link rel="canonical" href="${esc(site + path)}"><meta name="description" content="${esc(
      title +
        " • " +
        shops
          .slice(0, 3)
          .map((b) => b.services || b.categories.join(", "))
          .join(" · "),
    )}"><script type="application/ld+json">${JSON.stringify(graph).replaceAll("<", "\\u003c")}</script><style>body{margin:6% auto;padding:20px;max-width:760px;background:#101417;color:white;font:17px/1.6 system-ui}a{color:#ff804e}article{border-top:1px solid #555}</style><a href="/">Sparefixer Maps</a><h1>${esc(title)}</h1>${shops.map((b) => `<article><h2><a href="${b.link}">${esc(b.name)}</a></h2>${esc(b.address)} · ${esc(b.city)}<p>${esc(b.categories.join(", "))} · ${esc(b.services)} ${esc(b.vehicles)}</p>${esc(b.hours)} <a href="tel:${esc(b.phone)}">${esc(b.phone)}</a> · <a href="/?shop=${b.id}">View on map</a></article>`).join("")}</html>`,
    { headers: { "content-type": "text/html;charset=utf-8" } },
  );
}
