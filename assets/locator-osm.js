const SparefixerOSM = (() => {
  // The same rules select Overpass objects and classify the returned tags.
  const rules = [
    ['emergency', 'emergency', ['road_service', 'breakdown_service', 'roadside_assistance']],
    ['emergency', 'amenity', ['roadside_assistance', 'breakdown_service']],
    ['emergency', 'service:vehicle:breakdown', ['yes']],
    ['tyres', 'shop', ['tyres', 'tires', 'tyre_repair']],
    ['tyres', 'service:vehicle:tyres', ['yes', 'repair']],
    ['battery', 'shop', ['car_battery', 'vehicle_battery', 'auto_battery']],
    ['battery', 'service:vehicle:batteries', ['yes']],
    ['electrical', 'craft', ['auto_electrician', 'vehicle_electrician']],
    ['electrical', 'service:vehicle:electrical', ['yes', 'repair']],
    ['parts', 'shop', ['car_parts', 'motorcycle_parts', 'vehicle_parts', 'auto_parts']],
    ['parts', 'service:motorcycle:parts', ['yes']],
    ['parts', 'service:vehicle:parts', ['yes']],
    ['service', 'shop', ['car_service', 'motorcycle_service', 'vehicle_service']],
    ['service', 'service:vehicle:maintenance', ['yes']],
    ['service', 'service:motorcycle:maintenance', ['yes']],
    ['service', 'service:vehicle:oil_change', ['yes']],
    ['mechanic', 'shop', ['car_repair', 'motorcycle_repair', 'vehicle_repair']],
    ['mechanic', 'craft', ['car_repair', 'motorcycle_repair']],
    ['mechanic', 'service:vehicle:repair', ['yes']],
    ['mechanic', 'service:motorcycle:repair', ['yes']],
  ];

  const radii = [1000, 5000, 10000, 25000, 50000];
  function validPoint(p) {
    return (
      p &&
      Number.isFinite(p.lat) &&
      Math.abs(p.lat) <= 90 &&
      Number.isFinite(p.lng) &&
      Math.abs(p.lng) <= 180
    );
  }
  function overpassQuery(center, radius) {
    // A single indexed bounding box bounds all selectors. The browser clips the
    // corners of this box to the user's actual geodesic radius.
    const rad = Math.PI / 180,
      angle = radius / 6371000;
    const dy = angle / rad;
    const allLongitudes = Math.abs(center.lat) + dy >= 90;
    const dx = allLongitudes ? 180 : Math.asin(Math.sin(angle) / Math.cos(center.lat * rad)) / rad;
    const wrap = (lon) => ((lon + 540) % 360) - 180;
    const box = [
      Math.max(-90, center.lat - dy),
      allLongitudes ? -180 : wrap(center.lng - dx),
      Math.min(90, center.lat + dy),
      allLongitudes ? 180 : wrap(center.lng + dx),
    ]
      .map((v) => v.toFixed(6))
      .join(',');
    const byKey = new Map();
    for (const [, key, values] of rules) byKey.set(key, [...(byKey.get(key) || []), ...values]);
    const selectors = [...byKey].map(([key, values]) => {
      const test = values.length === 1 ? '="' + values[0] + '"' : '~"^(' + values.join('|') + ')$"';
      return 'nwr["' + key + '"' + test + '];';
    });
    selectors.push('nwr["shop"="batteries"]["battery"~"^(car|motorcycle|automotive)$"];');
    return '[out:json][timeout:24][bbox:' + box + '];(' + selectors.join('') + ');out center;';
  }
  function categories(t) {
    const found = new Set(rules.filter(([, k, values]) => values.includes(t[k])).map((rule) => rule[0]));
    if (t.shop === 'batteries' && /^(car|motorcycle|automotive)$/.test(t.battery)) found.add('battery');
    // Some specialist garages are mapped simply as car_repair. Refine only from explicit wording.
    const name = t.name || t['name:en'] || '';
    if (found.size) {
      if (/\b(service cent(re|er)|service station)\b/i.test(name)) found.add('service');
      if (/\b(tyre|tyres|tire|tires|puncture)\b/i.test(name)) found.add('tyres');
      if (/\b(batter(y|ies))\b/i.test(name)) found.add('battery');
      if (/\b(auto electricals?|auto electrician)\b/i.test(name)) found.add('electrical');
      if (/\b(roadside assistance|breakdown service)\b/i.test(name)) found.add('emergency');
    }
    return ['emergency', 'tyres', 'battery', 'electrical', 'parts', 'service', 'mechanic'].filter((k) =>
      found.has(k),
    );
  }
  function meters(a, b) {
    const rad = Math.PI / 180;
    const h =
      Math.sin(((a.lat - b.lat) * rad) / 2) ** 2 +
      Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(((a.lng - b.lng) * rad) / 2) ** 2;
    return 12742000 * Math.asin(Math.sqrt(Math.min(1, h)));
  }
  function businesses(elements) {
    const ids = new Set(),
      names = new Map(),
      shops = [];
    for (const e of elements) {
      const t = e.tags || {},
        loc = e.center || e,
        point = { lat: loc.lat, lng: loc.lon };
      const kinds = categories(t),
        id = e.type + '/' + e.id;
      if (
        !validPoint(point) ||
        !kinds.length ||
        ids.has(id) ||
        !/^(node|way|relation)\/[0-9]+$/.test(id) ||
        ['no', 'private'].includes(t.access) ||
        t.disused === 'yes' ||
        t.abandoned === 'yes'
      )
        continue;
      ids.add(id);
      const name = t.name || t['name:en'] || '';
      const rec = {
        id,
        point,
        kinds,
        name,
        phone: t['contact:phone'] || t.phone || '',
        hours: t.opening_hours || '',
        address:
          t['addr:full'] ||
          [
            t['addr:housename'],
            t['addr:housenumber'],
            t['addr:street'] || t['addr:place'],
            t['addr:suburb'],
            t['addr:city'],
            t['addr:postcode'],
          ]
            .filter(Boolean)
            .join(', '),
        vehicle:
          t.shop === 'motorcycle_repair' || t['service:motorcycle:repair'] === 'yes'
            ? 'Motorcycle repair'
            : t.shop === 'car_repair'
              ? 'Car repair'
              : '',
      };
      const key = name
        .normalize('NFKC')
        .toLowerCase()
        .replace(/[^\p{L}\p{M}\p{N}]+/gu, '');
      const sameName = names.get(key) || [];
      const duplicate =
        key &&
        sameName.find(
          (other) =>
            meters(other.point, point) < 45 &&
            !(other.address && rec.address && other.address !== rec.address) &&
            !(other.phone && rec.phone && other.phone !== rec.phone),
        );
      if (duplicate) {
        for (const field of ['phone', 'address', 'hours', 'vehicle']) duplicate[field] ||= rec[field];
        duplicate.kinds = [...new Set([...duplicate.kinds, ...kinds])];
      } else {
        shops.push(rec);
        if (key) {
          sameName.push(rec);
          names.set(key, sameName);
        }
      }
    }
    return shops;
  }

  return { radii, validPoint, overpassQuery, meters, businesses };
})();
if (typeof module !== 'undefined' && module.exports) module.exports = SparefixerOSM;
