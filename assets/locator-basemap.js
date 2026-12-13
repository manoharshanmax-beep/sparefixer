// Separate street-map lifecycle from shop discovery and browser GPS.
function sparefixerBasemap(map, script, status, button, retry) {
  const regionalPane = map.createPane('regionalRoads');
  regionalPane.style.zIndex = 215;
  regionalPane.style.pointerEvents = 'none';
  const lines = L.layerGroup().addTo(map);
  const renderer = L.canvas({ pane: 'regionalRoads', padding: 0.12 });
  const osm = '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>';
  let layer,
    theme,
    config,
    token = 0,
    drawId = 0,
    watchdog,
    closed = false,
    regional = false;
  let message = '',
    haveRoads = false;
  function report(text) {
    message = text;
    status.textContent =
      text + (text && haveRoads ? ' Showing saved main roads (' + SparefixerRegion.date + ').' : '');
    button.parentElement.hidden = !text;
  }
  async function draw() {
    const id = ++drawId;
    if (!regional || closed) return;
    lines.clearLayers();
    haveRoads = false;
    report(message);
    if (map.getZoom() < 8) return;
    const b = map.getBounds(),
      keys = [];
    const west = Math.floor(b.getWest() * 4),
      east = Math.floor(b.getEast() * 4);
    const south = Math.floor(b.getSouth() * 4),
      north = Math.floor(b.getNorth() * 4);
    if ((east - west + 1) * (north - south + 1) > 40) return;
    for (let x = west; x <= east; x++)
      for (let y = south; y <= north; y++) {
        const k = x + '_' + y;
        if (SparefixerRegion.keys.has(k)) keys.push(k);
      }
    if (!keys.length) return;
    const cells = await Promise.all(
      keys.map(async (k) => {
        try {
          await script((window.SF_BASE || '') + 'assets/region/' + k + '.js');
          return SparefixerRegion.cells.get(k);
        } catch {
          return null;
        }
      }),
    );
    if (id !== drawId || closed || !regional) return;
    const groups = [[], [], [], []],
      labels = [];
    for (const c of cells.filter(Boolean)) {
      labels.push(...c.labels);
      for (const [tier, data] of c.roads) {
        const path = [];
        for (let i = 0; i < data.length; i += 2) path.push([data[i] / 10000, data[i + 1] / 10000]);
        groups[tier].push(path);
      }
    }
    const colors = theme
      ? ['#f5ad58', '#dfac77', '#b5a68c', '#818f96']
      : ['#b44d26', '#c17a30', '#b69a68', '#a0a098'];
    for (let i = 3; i >= 0; i--)
      if (groups[i].length) {
        L.polyline(groups[i], {
          pane: 'regionalRoads',
          renderer,
          interactive: false,
          color: colors[i],
          weight: [4, 3, 2, 1.5][i],
          opacity: 0.95,
        }).addTo(lines);
        haveRoads = true;
      }
    const seen = new Set(),
      rank = { city: 0, town: 1, suburb: 2, village: 3 };
    for (const [lat, lng, name, type] of labels.sort((a, b) => rank[a[3]] - rank[b[3]])) {
      if (!b.contains([lat, lng])) continue;
      const point = map.latLngToContainerPoint([lat, lng]),
        key = Math.floor(point.x / 105) + ':' + Math.floor(point.y / 38);
      if (seen.has(key)) continue;
      seen.add(key);
      const label = document.createElement('span');
      label.textContent = name;
      L.marker([lat, lng], {
        pane: 'regionalRoads',
        interactive: false,
        keyboard: false,
        icon: L.divIcon({ className: 'saved-road-label', html: label, iconSize: [1, 1] }),
      }).addTo(lines);
    }
    report(message);
  }
  function enableRegion(on) {
    if (regional === on) return;
    regional = on;
    drawId++;
    map.getContainer().classList.toggle('has-road-backup', on);
    if (on) {
      map.attributionControl.addAttribution(osm);
      draw();
    } else {
      map.attributionControl.removeAttribution(osm);
      lines.clearLayers();
      haveRoads = false;
    }
  }
  function removeLayer() {
    clearTimeout(watchdog);
    if (layer) {
      layer.remove();
      layer = null;
    }
  }
  async function vector(id) {
    if (id !== token || closed) return;
    enableRegion(true);
    report('Loading alternate street map…');
    try {
      if (!config.fallbackStyle) throw Error('No alternate provider configured.');
      if (!document.querySelector('link[href$="maplibre-gl.css"]')) { const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = (window.SF_BASE || '') + 'assets/vendor/maplibre/maplibre-gl.css'; document.head.appendChild(l); }
      await script((window.SF_BASE || '') + 'assets/vendor/maplibre/maplibre-gl.js');
      await script((window.SF_BASE || '') + 'assets/vendor/maplibre/leaflet-maplibre-gl.js');
      if (id !== token || closed) return;
      removeLayer();
      const v = L.maplibreGL({
        style: config.fallbackStyle,
        interactive: false,
        attribution:
          '<a href="https://openfreemap.org/">OpenFreeMap</a> · <a href="https://openmaptiles.org/">OpenMapTiles</a> · ' +
          osm,
      });
      layer = v;
      v.addTo(map);
      const gl = v.getMaplibreMap();
      // Cosmetic glyph/sprite errors need not disable streets that have already rendered.
      let loaded = false;
      const settle = () => {
        if (id !== token || closed || layer !== v) return;
        if (gl.isStyleLoaded() && gl.areTilesLoaded() && gl.queryRenderedFeatures().length) {
          loaded = true;
          clearTimeout(watchdog);
          report('');
          enableRegion(false);
        }
      };
      gl.on('idle', settle);
      gl.on('error', () => {
        if (!loaded && id === token && !closed) report('Street service unavailable.');
      });
      watchdog = setTimeout(() => {
        if (id === token && !loaded && !closed) {
          removeLayer();
          report('Street service unavailable.');
        }
      }, 14000);
    } catch {
      if (id !== token || closed) return;
      removeLayer();
      report('Street service unavailable.');
    }
  }
  function apply(settings, dark) {
    config = settings;
    theme = dark;
    const id = ++token;
    removeLayer();
    enableRegion(false);
    report('');
    const custom = dark && config.darkTiles;
    map.getContainer().classList.toggle('map-dark', dark && !custom);
    map.getContainer().classList.toggle('map-night', dark);
    if (config.regionalOnly) {
      enableRegion(true);
      report('Street configuration unavailable.');
      return;
    }
    if (location.protocol === 'file:' && config.standalone) {
      vector(id);
      return;
    }
    const raster = L.tileLayer(custom || config.tiles, {
      maxZoom: 19,
      updateWhenIdle: true,
      keepBuffer: 1,
      attribution: ((custom ? config.darkCredit : config.credit) || '') + ' ' + osm,
    });
    let ok = 0,
      failed = 0,
      switched = false;
    const fallback = () => {
      if (id !== token || closed || switched || layer !== raster) return;
      switched = true;
      removeLayer();
      vector(id);
    };
    raster.on('loading', () => {
      ok = failed = 0;
      clearTimeout(watchdog);
      watchdog = setTimeout(() => {
        if (!ok) fallback();
      }, 8500);
    });
    raster.on('tileload', () => {
      ok++;
    });
    raster.on('tileerror', () => {
      failed++;
    });
    raster.on('load', () => {
      clearTimeout(watchdog);
      if (!ok && failed) queueMicrotask(fallback);
      else if (id === token && !closed) report(failed ? 'Some street tiles are unavailable.' : '');
    });
    layer = raster;
    raster.addTo(map);
  }
  map.on('moveend', draw);
  button.onclick = retry;
  function close() {
    closed = true;
    token++;
    drawId++;
    removeLayer();
    enableRegion(false);
    map.off('moveend', draw);
    renderer.remove();
    lines.remove();
  }
  return { apply, close };
}
