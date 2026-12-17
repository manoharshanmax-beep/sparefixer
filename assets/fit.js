globalThis.Fit = (() => {
  const categories =
    "engine brakes suspension steering clutch transmission electrical battery filters cooling body lighting ac accessories wheels lubricants".split(
      " ",
    );
  const key = (v) => [v.type, v.make, v.model].join("|");
  const norm = (s) =>
    String(s || "")
      .toLowerCase()
      .replace(/[^a-z0-9]/g, "");
  const sku = (p) => norm(p.brand) + "|" + norm(p.partNo);
  const label = (r) =>
    [r.variant, r.fuel, r.engine, r.generation].filter(Boolean).join(" · ");
  const year = (r, y) => (!r.start || y >= r.start) && (!r.end || y <= r.end);
  function matches(r, v) {
    if (!v || key(v) !== r.vehicle || !year(r, +v.year)) return false;
    if (r.verified)
      return ["variant", "fuel", "engine", "generation"].every(
        (k) => r[k] && v[k] === r[k],
      );
    const fuel =
      v.fuel || v.variant?.match(/petrol|diesel|cng|electric|hybrid/i)?.[0];
    const engine = v.engine || v.variant?.match(/[\d.]+\s*(?:cc|L)\b/i)?.[0];
    if (
      v.type &&
      fuel &&
      v.variant &&
      r.detail &&
      /electric/i.test(fuel) &&
      /\b(TD|Diesel|Petrol)\b/i.test(r.detail)
    )
      return false;
    if (r.fuel && fuel && norm(r.fuel) !== norm(fuel)) return false;
    if (r.engine && engine) {
      const cc = (x) => parseFloat(x) * (/cc/i.test(x) ? 1 : 1000);
      if (Math.abs(cc(engine) - cc(r.engine)) > 49) return false;
    }
    if (v.generation && r.generation && v.generation !== r.generation)
      return false;
    if (r.variant && v.generation && v.variant !== r.variant) return false;
    return true;
  }
  function validate(p, vehicles) {
    const required = (s, n) => {
      if (typeof s !== "string" || !s.trim() || s.length > 1500)
        throw Error("Check " + n);
    };
    const url = (s) => {
      if (!/^https:\/\/[^\s"<>]+$/i.test(s) || !URL.canParse(s))
        throw Error("Use an HTTPS source or image URL");
    };
    for (const k of ["name", "brand", "partNo", "about", "source"])
      required(p[k], k);
    if (
      !norm(p.partNo) ||
      !norm(p.brand) ||
      !categories.includes(p.cat) ||
      !["Aftermarket", "OEM"].includes(p.kind)
    )
      throw Error(
        "Check category, manufacturer, part number and classification",
      );
    url(p.source);
    if (p.image && !/^assets\/images\/parts\/[A-Za-z0-9]+\.jpg$/.test(p.image))
      url(p.image);
    if (
      p.price != null &&
      (!Number.isFinite(p.price) || p.price <= 0 || p.price > 1e8)
    )
      throw Error("Invalid INR price");
    if (p.stock != null && (!Number.isSafeInteger(p.stock) || p.stock < 0))
      throw Error("Invalid quantity");
    if (p.price != null || p.stock != null)
      required(p.inventoryRef, "price / stock reference");
    if (!Array.isArray(p.rules) || !p.rules.length)
      throw Error("Assign a vehicle");
    for (const r of p.rules) {
      const range = vehicles[r.vehicle];
      if (!Array.isArray(range)) throw Error("Unknown vehicle " + r.vehicle);
      if (r.source) url(r.source);
      if (
        [r.start, r.end].some(
          (y) => y != null && (!Number.isInteger(y) || y < 1900 || y > 2100),
        ) ||
        r.start > r.end ||
        r.start > range[1] ||
        (r.end < range[0] && r.end != null)
      )
        throw Error("Check years for " + r.vehicle);
      if (typeof r.verified !== "boolean")
        throw Error("Invalid verification status");
      if (r.verified) {
        for (const k of ["fuel", "generation", "variant", "engine", "source"])
          required(r[k], k);
        if (!r.start || !r.end) throw Error("Verified fit requires both years");
      }
    }
    if (new Set(p.rules.map((r) => JSON.stringify(r))).size !== p.rules.length)
      throw Error("Duplicate fitment");
  }
  return { key, norm, sku, label, year, matches, validate };
})();
