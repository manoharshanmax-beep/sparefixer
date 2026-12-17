// Companion Places records are independent of the live OSM response.
async function regionalPlaces(point, radius, loadScript) {
  const bounds = point.toBounds(radius * 2).pad(0.02);
  const keys = [];
  for (let x = Math.floor(bounds.getWest() * 2); x <= Math.floor(bounds.getEast() * 2); x++) {
    for (let y = Math.floor(bounds.getSouth() * 2); y <= Math.floor(bounds.getNorth() * 2); y++) {
      const key = x + '_' + y;
      if (SparefixerPlaces.keys.has(key)) keys.push(key);
    }
  }
  const cells = await Promise.all(
    keys.map(async (key) => {
      try {
        await loadScript('assets/places/' + key + '.js');
        return SparefixerPlaces.cells.get(key) || [];
      } catch {
        return [];
      }
    }),
  );
  const result = [];
  for (const cell of cells)
    for (const [id, name, lat, lng, kind, address, phone] of cell) {
      if (point.distanceTo([lat, lng]) > radius) continue;
      result.push({
        id: 'overture/' + id,
        name,
        point: { lat, lng },
        kinds: [kind],
        address,
        phone,
        hours: '',
        source: 'Overture Maps',
        date: SparefixerPlaces.date,
      });
    }
  return result;
}
function mergeShopSources(primary, additional) {
  const rows = [],
    names = new Map();
  const normalized = (n) =>
    n
      .normalize('NFKC')
      .toLowerCase()
      .replace(/^gulf retail shop\s*[-–]\s*/, '')
      .replace(/[^\p{L}\p{M}\p{N}]+/gu, '');
  for (const s of [...primary, ...additional]) {
    const key = normalized(s.name || ''),
      same = names.get(key) || [];
    if (key && same.some((x) => SparefixerOSM.meters(x.point, s.point) < 60)) continue;
    rows.push(s);
    if (key) {
      same.push(s);
      names.set(key, same);
    }
  }
  return rows;
}
