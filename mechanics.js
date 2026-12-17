// Public Workshops route. All location state lives in this page session.
const mechanicFinder = (() => {
  const el = (id) => document.getElementById('gps-' + id);
  const types = {
    mechanic: ['Mechanics', 'Mechanic', '#bd4916', 'wrench'],
    parts: ['Spare parts', 'Spare parts', '#2466b3', 'package'],
    service: ['Service', 'Service centre', '#16734f', 'car'],
    tyres: ['Tyres', 'Tyre & puncture', '#803fb0', 'disc'],
    emergency: ['Emergency', 'Emergency repair', '#ba3044', 'truck'],
    battery: ['Batteries', 'Vehicle batteries', '#245786', 'battery'],
    electrical: ['Electrical', 'Auto electrical repair', '#b9511a', 'zap'],
  };
  const titles = (id) => types[id][1];
  const RADII = [1000, 5000, 10000, 25000, 50000];
  const smartLib = SparefixerSmart;
  const hoursLabel = (s) => {
    const o = smartLib.openState(s.hours);
    return o === true ? 'Open now' : o === false ? 'Closed now' : '';
  };
  const radius = () => Number(el('radius').value);
  const dist = (meters) =>
    meters < 1000 ? Math.round(meters) + ' m' : (meters / 1000).toFixed(1) + ' km';
  const pt = (p) => ({ lat: p.lat, lng: p.lng });
  const tag = (name, text, cls) => {
    const n = document.createElement(name);
    if (text) n.textContent = text;
    if (cls) n.className = cls;
    return n;
  };
  const button = (label, fn, cls) => {
    const n = tag('button', label, cls);
    n.type = 'button';
    n.onclick = fn;
    return n;
  };
  const link = (label, url) => {
    const n = tag('a', label);
    n.href = url;
    n.target = '_blank';
    n.rel = 'noopener noreferrer';
    return n;
  };
  const icon = (key) => '<svg class="icon" aria-hidden="true"><use href="#i-' + key + '"/></svg>';
  const nameOf = (s) => s.name || 'Unnamed ' + titles(s.kinds[0]).toLowerCase();
  const dirUrl = (p) =>
    'https://www.google.com/maps/dir/?api=1&travelmode=driving&destination=' +
    encodeURIComponent(p.lat + ',' + p.lng);
  const scripts = new Map(),
    requests = new Map();
  let active = false,
    generation = 0,
    map,
    pins,
    basemap,
    configPromise,
    configController,
    observer,
    config,
    dark = false,
    programmatic = false;
  let watch = null,
    gpsToken = 0,
    here,
    ring,
    dot,
    center,
    areaName = '',
    manual = false,
    mode = 'all';
  let shops = [],
    visible = [],
    limit = 35,
    selected,
    path,
    routeFrom,
    lastDraw,
    moveTimer,
    nextMove = 0,
    searched = false,
    groupIds;
  let searchVersion = 0,
    areaSearchVersion = 0;
  let followNext = false,
    sheetOpen = true;
  // Smart filters, help search, SOS and recovery state (all session-only).
  let openNow = false,
    nearestOnly = false,
    vehicleMode = null,
    smart = null,
    pendingSOS = false,
    lastProblem = '',
    widenNote = '',
    userRadius = false,
    areaPin;

  function script(src) {
    if (!scripts.has(src))
      scripts.set(
        src,
        new Promise((ok, fail) => {
          const s = document.createElement('script');
          s.src = src;
          s.onload = ok;
          s.onerror = () => {
            scripts.delete(src);
            s.remove();
            fail(Error('Map assets could not load. Reload to retry.'));
          };
          document.head.append(s);
        }),
      );
    return scripts.get(src);
  }
  function abort(kind) {
    requests.get(kind)?.abort();
    requests.delete(kind);
  }
  function backoff(ms, signal) {
    return new Promise((done, fail) => {
      const cancel = () => {
        clearTimeout(timer);
        fail(new DOMException('Cancelled', 'AbortError'));
      };
      const timer = setTimeout(() => {
        signal.removeEventListener('abort', cancel);
        done();
      }, ms);
      if (signal.aborted) cancel();
      else signal.addEventListener('abort', cancel, { once: true });
    });
  }
  const apiRoot = new URL('api/locator/', document.baseURI);
  function settings() {
    if (configPromise) return configPromise;
    if (window.SF_STATIC || location.protocol === 'file:') return Promise.resolve(SparefixerStandalone.config);
    const c = new AbortController();
    configController = c;
    const timer = setTimeout(() => c.abort('timeout'), 3500);
    configPromise = (async () => {
      try {
        const r = await fetch(new URL('config', apiRoot), {
          signal: c.signal,
          credentials: 'same-origin',
        });
        if (
          [404, 405].includes(r.status) ||
          (r.ok && !r.headers.get('content-type')?.includes('application/json'))
        )
          return SparefixerStandalone.config;
        if (!r.ok) throw Error('Locator configuration unavailable (' + r.status + '). Retry the map.');
        const cfg = await r.json();
        if (!cfg || typeof cfg.tiles !== 'string') throw Error('Invalid locator settings.');
        return cfg;
      } catch (e) {
        if (e instanceof TypeError || c.signal.reason === 'timeout') return SparefixerStandalone.config;
        throw e;
      } finally {
        clearTimeout(timer);
      }
    })();
    // A transient server configuration error can be retried without leaving Workshops.
    const current = configPromise;
    current.catch(() => {
      if (configPromise === current) configPromise = null;
    });
    return current;
  }
  async function api(kind, data) {
    abort(kind);
    const c = new AbortController();
    requests.set(kind, c);
    const timer = setTimeout(() => c.abort('timeout'), 38000);
    try {
      const cfg = await settings();
      if (c.signal.aborted) throw new DOMException('Cancelled', 'AbortError');
      if (kind === 'config') return cfg;
      if (cfg.standalone) return await SparefixerStandalone.request(kind, data, c.signal);
      const opts = { signal: c.signal, credentials: 'same-origin' };
      if (data)
        Object.assign(opts, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(data),
        });
      let r = await fetch(new URL(kind, apiRoot), opts);
      const wait = Number(r.headers.get('Retry-After'));
      if (r.status === 429 && wait > 0 && wait <= 4) {
        await r.text();
        await backoff(wait * 1000 + 100, c.signal);
        r = await fetch(new URL(kind, apiRoot), opts);
      }
      if (!r.headers.get('content-type')?.includes('application/json'))
        throw Error('Locator server unavailable. Open the hosted app or run npm start.');
      const body = await r.json();
      if (!r.ok) {
        const wait = Number(r.headers.get('Retry-After'));
        throw Error((body.error || 'Map request failed.') + (wait ? ' Retry in ' + wait + ' s.' : ''));
      }
      if (c.signal.aborted) throw new DOMException('Cancelled', 'AbortError');
      return body;
    } catch (e) {
      if (c.signal.aborted && c.signal.reason !== 'timeout')
        throw new DOMException('Cancelled', 'AbortError');
      if (c.signal.reason === 'timeout') throw Error('Request timed out. Please retry.');
      if (e instanceof TypeError)
        throw Error('The locator server could not be reached. Check your connection and retry.');
      throw e;
    } finally {
      clearTimeout(timer);
      if (requests.get(kind) === c) requests.delete(kind);
    }
  }
  function setView(fn) {
    programmatic = true;
    try {
      fn();
    } finally {
      programmatic = false;
    }
  }
  function fitArea() {
    if (center)
      setView(() =>
        map.fitBounds(center.toBounds(radius() * 2), { animate: false, padding: [18, 18], maxZoom: 16 }),
      );
    el('area').hidden = true;
  }
  async function loadTiles() {
    try {
      config = await api('config');
      if (!active || !map) return;
      el('places-open').hidden = !center || !config.placesEnabled;
      el('theme').setAttribute('aria-pressed', String(dark));
      basemap.apply(config, dark);
    } catch (e) {
      if (active && e.name !== 'AbortError') {
        basemap?.apply({ regionalOnly: true }, dark);
      }
    }
  }
  function sheet(open) {
    sheetOpen = open;
    el('body').hidden = !open && matchMedia('(max-width:760px)').matches;
    el('sheet').textContent = open ? 'Collapse' : 'Expand';
    el('sheet').setAttribute('aria-expanded', String(open));
  }
  function clearRoute() {
    abort('route');
    path?.remove();
    path = null;
    routeFrom = null;
  }
  function clearSelection() {
    clearRoute();
    selected = null;
    el('detail').replaceChildren();
    el('detail').hidden = true;
  }
  function resetResults() {
    searchVersion++;
    el('source').hidden = true;
    el('source').textContent = '';
    shops = [];
    visible = [];
    groupIds = null;
    searched = false;
    limit = 35;
    clearSelection();
    pins?.clearLayers();
    el('results').replaceChildren();
    el('count').textContent = '—';
    el('more').hidden = true;
  }
  // Results are cached on this device (about 1 km cells, newest 6) so a revisit or a dropped
  // connection still shows shops. Cleared by "Stop using GPS".
  const CACHE = 'sf-locator-cache-v1';
  const cacheKey = (c, r) => c.lat.toFixed(2) + ',' + c.lng.toFixed(2) + ',' + r;
  function cacheRead() {
    try {
      return JSON.parse(localStorage.getItem(CACHE)) || {};
    } catch {
      return {};
    }
  }
  function cacheGet(c, r, maxAge = 1800000) {
    const e = cacheRead()[cacheKey(c, r)];
    const ok =
      e &&
      Date.now() - e.t < maxAge &&
      Array.isArray(e.shops) &&
      e.shops.every(
        (x) =>
          x && typeof x.id === 'string' && Array.isArray(x.kinds) && x.kinds.length && Number.isFinite(x.point?.lat),
      );
    return ok ? e : null;
  }
  function cachePut(c, r, rows) {
    try {
      const all = cacheRead();
      all[cacheKey(c, r)] = { t: Date.now(), shops: rows.slice(0, 400) };
      const keep = Object.keys(all)
        .sort((a, b) => all[b].t - all[a].t)
        .slice(0, 6);
      localStorage.setItem(CACHE, JSON.stringify(Object.fromEntries(keep.map((k) => [k, all[k]]))));
    } catch {}
  }
  function cacheClear() {
    try {
      localStorage.removeItem(CACHE);
    } catch {}
  }
  const filtersActive = () =>
    mode !== 'all' || openNow || nearestOnly || !!vehicleMode || !!smart;
  function passes(s, skipOpen) {
    if (vehicleMode && !smartLib.serves(s, vehicleMode)) return false;
    if (smart) {
      if (smart.kinds && !s.kinds.some((k) => smart.kinds.includes(k))) return false;
      if (smart.vehicle && !smartLib.serves(s, smart.vehicle)) return false;
      if (smart.text && !smartLib.nameMatch(s, smart.text)) return false;
    }
    return skipOpen || !openNow || smartLib.openState(s.hours) === true;
  }
  function matching(skipOpen) {
    const origin = here || center;
    if (!origin || !center) return [];
    return shops
      .filter(
        (s) =>
          (mode === 'all' || s.kinds.includes(mode)) &&
          center.distanceTo(s.point) <= radius() &&
          passes(s, skipOpen),
      )
      .map((s) => ({ ...s, distance: origin.distanceTo(s.point) }))
      .sort((a, b) => a.distance - b.distance || a.id.localeCompare(b.id));
  }
  // Help searches list the most relevant kind first (battery shops for a battery problem), then by distance.
  const tier = (s) => Math.min(...s.kinds.map((k) => smart.kinds.indexOf(k)).filter((i) => i >= 0), 99);
  function filtered() {
    let rows = matching(false);
    if (nearestOnly) rows = rows.slice(0, 10);
    if (smart?.kinds) rows = rows.sort((a, b) => tier(a) - tier(b) || a.distance - b.distance || a.id.localeCompare(b.id));
    return rows;
  }
  function category(s) {
    if (mode !== 'all' && s.kinds.includes(mode)) return mode;
    return (smart?.kinds && s.kinds.find((k) => smart.kinds.includes(k))) || s.kinds[0];
  }
  function clearFilters() {
    mode = 'all';
    openNow = nearestOnly = false;
    vehicleMode = null;
    smart = null;
    lastProblem = '';
    groupIds = null;
    limit = 35;
    el('query').value = '';
    el('places').hidden = true;
    el('sos-info').hidden = true;
    updateFilters();
    render();
  }
  function showFallback(on = true) {
    el('fallback').hidden = !on;
    if (on && map && !center && map.getZoom() < 3)
      setView(() => map.setView([10.9, 78.4], 6, { animate: false })); // regional starting view, not a location claim
  }
  function badge(s) {
    const k = types[category(s)],
      n = tag('span', '', 'locator-badge');
    n.style.setProperty('--pin', k[2]);
    n.innerHTML = icon(k[3]);
    return n;
  }
  function row(s) {
    const li = tag('li'),
      b = button('', () => select(s, true), 'locator-row'),
      label = tag('span');
    label.append(
      tag('strong', nameOf(s)),
      tag(
        'small',
        [dist(s.distance), s.vehicle || titles(category(s)), hoursLabel(s)].filter(Boolean).join(' · '),
      ),
    );
    b.append(badge(s), label);
    li.append(b);
    return li;
  }
  function list() {
    const subset = groupIds ? visible.filter((s) => groupIds.has(s.id)) : visible;
    el('results').replaceChildren(...subset.slice(0, limit).map(row));
    el('more').hidden = subset.length <= limit;
    if (groupIds)
      el('results').prepend(
        button(
          'Back to all results',
          () => {
            groupIds = null;
            list();
          },
          'locator-link',
        ),
      );
  }
  function markers() {
    if (!map || !pins) return;
    pins.clearLayers();
    const bounds = map.getBounds().pad(0.22),
      z = map.getZoom(),
      cells = new Map();
    for (const s of visible) {
      if (!bounds.contains(s.point)) continue;
      const p = map.project(s.point, z),
        key = Math.floor(p.x / 52) + ':' + Math.floor(p.y / 52);
      if (!cells.has(key)) cells.set(key, []);
      cells.get(key).push(s);
    }
    for (const group of cells.values()) {
      const s = group[0],
        k = types[category(s)],
        cluster = group.length > 1;
      const extent = cluster ? L.latLngBounds(group.map((x) => x.point)) : null;
      const label = cluster ? group.length + ' nearby shops' : nameOf(s);
      const size = cluster ? 38 : 32;
      const marker = L.marker(cluster ? extent.getCenter() : s.point, {
        title: label,
        alt: label,
        icon: L.divIcon({
          className: cluster ? 'locator-cluster' : 'locator-pin',
          iconSize: [size, size],
          html: cluster
            ? '<span class="dot">' + group.length + '</span>'
            : '<span class="dot" style="--pin:' + k[2] + '">' + icon(k[3]) + '</span>',
        }),
      }).addTo(pins);
      marker.on('click', () => {
        if (!cluster) return select(s, false);
        if (z >= map.getMaxZoom() - 1 || extent.getNorthEast().distanceTo(extent.getSouthWest()) < 8) {
          groupIds = new Set(group.map((x) => x.id));
          limit = 35;
          list();
          sheet(true);
          el('results').scrollIntoView({ block: 'nearest' });
          return;
        }
        setView(() =>
          map.setView(extent.getCenter(), Math.min(z + 2, map.getMaxZoom()), { animate: false }),
        );
      });
    }
  }
  function render() {
    if (!searched) return;
    visible = filtered();
    lastDraw = here;
    el('count').textContent = String(visible.length);
    const origin = here ? 'your location' : areaName || 'search centre';
    let text;
    if (visible.length) {
      text = (smart?.kinds ? 'Best match first, then nearest' : 'Nearest first') + ' · straight-line distance from ' + origin + '.';
      if (smart?.label) text = 'Showing ' + smart.label + ' · ' + text;
      if (openNow) {
        const unknown = matching(true).filter((x) => smartLib.openState(x.hours) === null).length;
        text +=
          ' Open now is based on listed hours' +
          (unknown ? '; ' + unknown + ' more shop' + (unknown === 1 ? ' lists' : 's list') + ' no hours, so call to confirm.' : '.');
      }
    } else if (filtersActive()) {
      text = 'No mapped shops match these filters here. Clear them or widen the radius.';
    } else {
      text = 'No mapped shops in this area. Try another category or radius.';
    }
    el('status').textContent = (widenNote ? widenNote + ' ' : '') + text;
    el('clear').hidden = !filtersActive();
    list();
    markers();
    if (selected) {
      const s = visible.find((x) => x.id === selected.id);
      if (!s) clearSelection();
      else {
        selected = s;
        el('detail').querySelector('.detail-distance').textContent =
          dist(s.distance) + ' from ' + origin;
      }
    }
  }
  let retryTimer,
    panTimer,
    userMoved = false,
    retryDelay = 30000;
  async function discover(preserveSelection = false) {
    if (!center) return;
    clearTimeout(moveTimer);
    clearTimeout(retryTimer);
    nextMove = Date.now() + 18000;
    abort('nearby');
    if (preserveSelection !== true) resetResults();
    const version = ++searchVersion,
      searchCenter = center,
      range = radius();
    const current = () => active && version === searchVersion;
    let state = 'loading',
      savedOSM = false,
      directory = [],
      extra = [],
      cachedAt = 0;
    const warm = cacheGet(searchCenter, range);
    if (warm) {
      directory = warm.shops;
      cachedAt = warm.t;
    }
    const inRegion = SparefixerRegion.keys.has(
      Math.floor(center.lng * 4) + '_' + Math.floor(center.lat * 4),
    );
    function display() {
      if (!current()) return;
      const combined = mergeShopSources(directory, extra);
      if (state === 'loading' && !combined.length) return;
      shops = combined;
      searched = true;
      render();
      const notes = [];
      const ago = cachedAt ? Math.max(1, Math.round((Date.now() - cachedAt) / 60000)) : 0;
      if (state === 'offline')
        notes.push(
          'Live directory unavailable.' + (cachedAt && !savedOSM ? ' Showing results saved ' + ago + ' min ago.' : ''),
        );
      if (state === 'loading')
        notes.push(cachedAt ? 'Showing results saved ' + ago + ' min ago · updating live listings…' : 'Updating live listings…');
      if (extra.length) notes.push('Overture Maps listings · ' + SparefixerPlaces.date + '.');
      if (savedOSM) notes.push('Saved Tamil Nadu listings · ' + SparefixerRegion.date + '.');
      el('source').textContent = notes.join(' ');
      el('source').hidden = !notes.length;
      el('skeleton').hidden = true;
    }
    async function readOSMBackup() {
      if (!inRegion || cachedAt) return;
      await script('assets/region/shops.js');
      if (!current() || state === 'live') return;
      savedOSM = true;
      directory = SparefixerRegion.shops.filter((s) => searchCenter.distanceTo(s.point) <= range);
      display();
    }
    el('skeleton').hidden = preserveSelection === true && shops.length > 0;
    el('retry').hidden = true;
    el('status').textContent = 'Finding mapped shops within ' + range / 1000 + ' km…';
    el('external').hidden = false;
    el('places-open').hidden = !config?.placesEnabled;
    el('external').href =
      'https://www.google.com/maps/search/?api=1&query=' +
      encodeURIComponent(
        'mechanics and automobile parts near ' + center.lat.toFixed(4) + ', ' + center.lng.toFixed(4),
      );
    if (directory.length) display(); // saved results paint instantly while live data loads
    // Start both sources on the GPS fix; slow network traffic never blocks local pins.
    const more = regionalPlaces(searchCenter, range, script).then((rows) => {
      extra = rows;
      display();
    });
    const preview = setTimeout(() => {
      readOSMBackup().catch(() => {});
    }, 650);
    try {
      const fresh = await api('nearby', {
        center: { lat: +searchCenter.lat.toFixed(2), lng: +searchCenter.lng.toFixed(2) },
        radius: range,
      });
      if (!current()) return;
      state = 'live';
      directory = fresh;
      cachedAt = 0;
      savedOSM = false;
      retryDelay = 30000;
      cachePut(searchCenter, range, fresh);
      await Promise.allSettled([more]);
      if (!current()) return;
      // Never leave the map empty: widen automatically unless the person chose the radius.
      const next = RADII.find((r) => r > range);
      if (!userRadius && next && !mergeShopSources(directory, extra).some((x) => searchCenter.distanceTo(x.point) <= range)) {
        widenNote = 'No mapped shops within ' + range / 1000 + ' km, so the search was widened to ' + next / 1000 + ' km.';
        el('radius').value = String(next);
        fitArea();
        discover();
        return;
      }
      display();
      if (pendingSOS) {
        pendingSOS = false;
        sos();
      }
    } catch (e) {
      if (!current() || e.name === 'AbortError') return;
      state = 'offline';
      if (!directory.length) {
        const old = cacheGet(searchCenter, range, 86400000);
        if (old) {
          directory = old.shops;
          cachedAt = old.t;
        }
      }
      await Promise.allSettled([more, readOSMBackup()]);
      if (!current()) return;
      display();
      if (pendingSOS && shops.length) {
        pendingSOS = false;
        sos();
      }
      if (!shops.length) el('status').textContent = e.message;
      el('retry').hidden = false;
      if (navigator.onLine !== false) {
        retryTimer = setTimeout(() => {
          if (current()) discover(true);
        }, retryDelay);
        retryDelay = Math.min(retryDelay * 2, 180000);
      }
    } finally {
      clearTimeout(preview);
      if (current()) el('skeleton').hidden = true;
    }
  }
  // Loads shops for the visible map after a user pan or zoom, growing the radius to cover it (max 50 km).
  function autoLoad() {
    userMoved = false;
    if (!active || !map) return;
    const c = map.getCenter().wrap(),
      b = map.getBounds(),
      half =
        Math.max(
          map.distance([c.lat, b.getWest()], [c.lat, b.getEast()]),
          map.distance([b.getSouth(), c.lng], [b.getNorth(), c.lng]),
        ) / 2;
    if (half > 150000) {
      // A country-sized view has no meaningful 50 km search; wait for the person to zoom in.
      if (!center) el('status').textContent = 'Zoom in to load shops for this part of the map.';
      return;
    }
    const need = RADII.find((r) => r >= half) || 50000,
      moved = !center || c.distanceTo(center) >= Math.max(100, radius() * 0.08),
      grow = need > radius();
    if (!moved && !grow) return;
    clearTimeout(moveTimer);
    widenNote = half > 50000 ? 'Showing shops within 50 km of the map centre; zoom in for more detail.' : '';
    if (grow) el('radius').value = String(need);
    if (moved) {
      center = c;
      areaName = 'map centre';
      manual = true;
      followNext = false;
    }
    el('area').hidden = true;
    discover(!moved);
  }
  window.addEventListener('online', () => {
    if (active && center && !el('retry').hidden) discover(true);
  });
  function searchAt(point, label, manualSearch) {
    clearTimeout(panTimer);
    widenNote = '';
    showFallback(false);
    areaPin?.remove();
    areaPin = null;
    center = L.latLng(point);
    areaName = label;
    manual = manualSearch;
    followNext = false;
    el('area').hidden = true;
    fitArea();
    discover();
  }
  async function route(s, frame = false) {
    clearRoute();
    const msg = el('route-info');
    if (!here) {
      msg.textContent = 'Allow GPS for a route from your device, or open external directions.';
      return;
    }
    msg.textContent = 'Calculating driving route…';
    routeFrom = here;
    try {
      const r = await api('route', { from: pt(here), to: s.point });
      if (selected?.id !== s.id || !map) return;
      path = L.geoJSON(r.geometry, {
        interactive: false,
        style: { color: '#196cd3', weight: 5, opacity: 0.9 },
      }).addTo(map);
      msg.textContent =
        dist(r.distance) + ' by road · about ' + Math.max(1, Math.round(r.duration / 60)) + ' min ';
      const show = () => {
        if (path)
          setView(() =>
            map.fitBounds(path.getBounds(), {
              paddingTopLeft: [18, 70],
              paddingBottomRight: [20, 48],
              maxZoom: 16,
              animate: false,
            }),
          );
      };
      msg.append(button('Show route', show, 'locator-link'));
      if (frame) show();
    } catch (e) {
      if (e.name === 'AbortError') return;
      msg.textContent = e.message + ' ';
      msg.append(button('Retry route', () => route(s), 'locator-link'));
    }
  }
  function select(s, focusMap) {
    clearRoute();
    selected = s;
    sheet(true);
    if (focusMap) setView(() => map.setView(s.point, Math.max(15, map.getZoom()), { animate: false }));
    const d = el('detail');
    d.hidden = false;
    d.replaceChildren();
    d.append(
      button('Close details', clearSelection, 'locator-link'),
      tag('h3', nameOf(s)),
      tag('p', s.kinds.map(titles).join(' · ')),
      tag(
        'p',
        dist((here || center).distanceTo(s.point)) +
          ' from ' +
          (here ? 'your location' : areaName || 'search centre'),
        'detail-distance',
      ),
      tag('p', s.address || 'Address not listed.'),
    );
    if (s.phone) d.append(tag('p', 'Phone · ' + s.phone));
    d.append(
      tag(
        'p',
        s.hours
          ? 'Opening hours · ' + s.hours + (hoursLabel(s) ? ' · ' + hoursLabel(s) : '')
          : 'Opening hours not listed. Call to confirm.',
      ),
    );
    if (s.services?.length) d.append(tag('p', 'Services · ' + s.services.join(', ')));
    if (s.website) d.append(link('Website ↗', s.website));
    const acts = tag('div', '', 'locator-actions'),
      nav = link('Get directions ↗', dirUrl(s.point));
    nav.className = 'primary';
    acts.append(nav);
    const phone = s.phone.split(/[;,]/)[0].replace(/[\s().-]/g, '');
    if (/^\+?[\d]{3,16}$/.test(phone)) {
      const call = tag('a', 'Call');
      call.href = 'tel:' + phone;
      acts.append(call);
    }
    // WhatsApp only with an explicit WhatsApp tag or an Indian mobile number; never guessed.
    const wa = smartLib.whatsapp(s),
      waUrl = (text) => 'https://wa.me/' + wa + '?text=' + encodeURIComponent(text);
    if (wa) acts.append(link('WhatsApp', waUrl('Hello ' + nameOf(s) + ', I found your shop on Sparefixer.')));
    if (wa || /^\+?[\d]{3,16}$/.test(phone)) {
      if (wa) acts.append(link('Request help', waUrl(helpMessage(s))));
      else
        acts.append(
          button('Request help', async () => {
            const msg = el('share-info'),
              text = helpMessage(s);
            if (!msg) return;
            try {
              if (navigator.share) await navigator.share({ title: 'Help request', text });
              else {
                await navigator.clipboard.writeText(text);
                msg.textContent = 'Help request copied. Paste it in a message, or tap Call.';
              }
            } catch (e) {
              if (e.name !== 'AbortError') msg.textContent = 'Copy this help request: ' + text;
            }
          }),
        );
    }
    const url = s.source
      ? 'https://www.openstreetmap.org/?mlat=' +
        s.point.lat +
        '&mlon=' +
        s.point.lng +
        '#map=18/' +
        s.point.lat +
        '/' +
        s.point.lng
      : 'https://www.openstreetmap.org/' + s.id;
    if (s.source) d.append(tag('p', 'Source · ' + s.source + ' (' + s.date + ')'));
    acts.append(
      button('Share location', async () => {
        const msg = el('share-info');
        if (!msg) return;
        try {
          if (navigator.share) await navigator.share({ title: nameOf(s), url });
          else {
            await navigator.clipboard.writeText(url);
            msg.textContent = 'Shop link copied.';
          }
        } catch (e) {
          if (e.name !== 'AbortError') {
            msg.textContent = 'Share this shop link: ';
            msg.append(link(url, url));
          }
        }
      }),
    );
    const info = tag('p');
    info.id = 'gps-route-info';
    info.setAttribute('role', 'status');
    const shared = tag('p');
    shared.id = 'gps-share-info';
    shared.setAttribute('role', 'status');
    d.append(
      acts,
      info,
      shared,
      link(s.source ? 'View shop location ↗' : 'View OpenStreetMap listing ↗', url),
    );
    route(s, true);
    d.scrollIntoView({ block: 'nearest' });
  }

  // The message only leaves the device when the person taps send in WhatsApp or the share sheet.
  function helpMessage(s) {
    return (
      'Hello ' + nameOf(s) + ', I need vehicle help' + (lastProblem ? ': ' + lastProblem : '') + '.' +
      (here ? ' My location: https://maps.google.com/?q=' + here.lat.toFixed(5) + ',' + here.lng.toFixed(5) : '') +
      ' (sent via Sparefixer)'
    );
  }
  function sosInfo(text) {
    const n = el('sos-info'),
      call = (label, number) => {
        const a = tag('a', label);
        a.href = 'tel:' + number;
        return a;
      };
    n.replaceChildren(
      text + ' ',
      'In danger or injured? ',
      call('Call 112', '112'),
      ' · Highway breakdown: ',
      call('NHAI 1033', '1033'),
    );
    n.hidden = false;
  }
  // Emergency SOS: nearest mechanic or towing service that is not known to be closed.
  function sos() {
    if (!map) return;
    sheet(true);
    if (!center) {
      el('status').textContent = 'Turn on location or choose an area first, then tap SOS.';
      showFallback(true);
      return;
    }
    if (!searched) {
      pendingSOS = true;
      el('status').textContent = 'Finding the nearest help…';
      return;
    }
    const wanted = new Set([...(smart?.kinds || ['emergency', 'mechanic']), 'emergency']),
      type = smart?.vehicle || vehicleMode,
      origin = here || center;
    const pool = shops
      .filter(
        (x) =>
          center.distanceTo(x.point) <= radius() &&
          x.kinds.some((k) => wanted.has(k)) &&
          smartLib.openState(x.hours) !== false &&
          (!type || smartLib.serves(x, type)),
      )
      .map((x) => ({ ...x, distance: origin.distanceTo(x.point) }))
      .sort((a, b) => a.distance - b.distance || a.id.localeCompare(b.id));
    const best = pool[0];
    if (!best) {
      const next = RADII.find((r) => r > radius());
      if (next) {
        widenNote = 'No mechanic or towing service within ' + radius() / 1000 + ' km, so SOS widened to ' + next / 1000 + ' km.';
        el('radius').value = String(next);
        pendingSOS = true;
        fitArea();
        discover();
        return;
      }
      el('status').textContent = 'No mapped mechanic or towing service within 50 km.';
      sosInfo('Try the Google Maps search link below or call a local garage.');
      return;
    }
    if (!visible.some((x) => x.id === best.id)) {
      mode = 'all';
      openNow = nearestOnly = false;
      vehicleMode = null;
      groupIds = null;
      updateFilters();
      render();
    }
    select(visible.find((x) => x.id === best.id) || best, true);
    sosInfo(
      'Nearest ' +
        (best.kinds.includes('emergency') ? 'emergency or towing' : 'mechanic') +
        ' help: ' + nameOf(best) + ', ' + dist(best.distance) + ' away.' +
        (smartLib.openState(best.hours) === null ? ' Opening hours are not listed, so call to confirm.' : ''),
    );
  }

  function showFix(fix) {
    showFallback(false);
    const p = L.latLng(fix.coords.latitude, fix.coords.longitude);
    const first = !here;
    here = p;
    const accuracy = fix.coords.accuracy;
    if (!dot) {
      ring = L.circle(p, {
        radius: accuracy,
        weight: 1,
        color: '#2576dc',
        fillOpacity: 0.12,
        interactive: false,
      }).addTo(map);
      dot = L.circleMarker(p, {
        radius: 8,
        color: '#fff',
        weight: 3,
        fillColor: '#1779eb',
        fillOpacity: 1,
      })
        .bindTooltip('Your location')
        .addTo(map);
    } else {
      dot.setLatLng(p);
      ring.setLatLng(p).setRadius(accuracy);
    }
    el('signal').textContent = 'Device location · accuracy ±' + dist(accuracy);
    if (followNext || (!manual && (first || !center))) {
      searchAt(p, 'your location', false);
      return;
    }
    if (!manual && center && p.distanceTo(center) > Math.max(400, Math.min(radius() * 0.12, 1200))) {
      clearTimeout(moveTimer);
      const refresh = () => {
        if (active && here && !manual) {
          center = here;
          discover(true);
        }
      };
      if (Date.now() >= nextMove) refresh();
      else moveTimer = setTimeout(refresh, nextMove - Date.now());
    }
    if (!lastDraw || p.distanceTo(lastDraw) > 30) render();
    if (selected && (!routeFrom || p.distanceTo(routeFrom) > 250)) route(selected);
  }
  function stopGPS() {
    gpsToken++;
    if (watch !== null) navigator.geolocation.clearWatch(watch);
    watch = null;
    clearTimeout(moveTimer);
    followNext = false;
    here = lastDraw = null;
    dot?.remove();
    ring?.remove();
    dot = ring = null;
    el('stop').hidden = true;
    clearRoute();
    if (!manual) {
      abort('nearby');
      resetResults();
      center = null;
      el('places-open').hidden = true;
      el('external').hidden = true;
      el('external').removeAttribute('href');
      el('skeleton').hidden = el('retry').hidden = true;
      el('status').textContent = '';
    } else {
      render();
      if (selected) route(selected);
    }
  }
  function startGPS(recenter = false) {
    if (!map) return;
    if (watch !== null) {
      if (recenter && here) searchAt(here, 'your location', false);
      else if (recenter) followNext = true;
      return;
    }
    const policy = document.permissionsPolicy || document.featurePolicy;
    const hint = ' Search by city, area or PIN code.';
    if (!window.isSecureContext) {
      el('signal').textContent = 'GPS requires HTTPS or localhost.' + hint;
      showFallback(!center);
      return;
    }
    if (policy?.allowsFeature && !policy.allowsFeature('geolocation')) {
      el('signal').textContent =
        'GPS is restricted by the host. Open the map in its own tab or ask the host to allow location.' +
        hint;
      showFallback(!center);
      return;
    }
    if (!navigator.geolocation) {
      el('signal').textContent = 'Device location is unavailable.' + hint;
      showFallback(!center);
      return;
    }
    el('signal').textContent = 'Waiting for location permission and a device fix…';
    el('stop').hidden = false;
    const token = ++gpsToken;
    followNext = recenter;
    const begin = (high) =>
      navigator.geolocation.watchPosition(
        (f) => {
          if (token === gpsToken && active) showFix(f);
        },
        (err) => {
          if (token !== gpsToken || !active) return;
          // High accuracy can time out indoors or on some phones; retry once with network location.
          if (high && !here && err.code !== 1) {
            navigator.geolocation.clearWatch(watch);
            watch = begin(false);
            el('signal').textContent = 'Trying approximate location…';
            return;
          }
          if (err.code === 1 || !here) stopGPS();
          el('signal').textContent =
            (err.code === 1
              ? 'Location denied. Open site settings beside the address, allow Location, then tap Locate me. On a phone, also enable device Location Services.'
              : err.code === 3
                ? 'GPS timed out. Try Locate me outdoors or near a window.'
                : 'GPS signal unavailable. Check device location settings and try Locate me.') + hint;
          showFallback(!center);
        },
        high
          ? { enableHighAccuracy: true, maximumAge: 10000, timeout: 18000 }
          : { enableHighAccuracy: false, maximumAge: 60000, timeout: 15000 },
      );
    watch = begin(true);
    // A cached or network fix paints shops within a moment; the precise fix refines it.
    navigator.geolocation.getCurrentPosition?.(
      (f) => {
        if (token === gpsToken && active && !here) showFix(f);
      },
      () => {},
      { enableHighAccuracy: false, maximumAge: 600000, timeout: 8000 },
    );
  }
  async function open() {
    if (active) {
      map?.invalidateSize();
      return;
    }
    active = true;
    const token = ++generation;
    el('signal').textContent = 'Opening locator…';
    el('full-page').hidden = window.top === window.self;
    el('full-page').href = location.href;
    try {
      await script('assets/vendor/leaflet/leaflet.min.js');
      if (!active || token !== generation) return;
      map = L.map('mechanic-map', {
        scrollWheelZoom: false,
        zoomControl: false,
        minZoom: 1,
        maxZoom: 19,
        worldCopyJump: true,
      }).fitWorld({ animate: false });
      L.control.zoom({ position: 'bottomleft' }).addTo(map);
      pins = L.layerGroup().addTo(map);
      map.createPane('overview').style.zIndex = 180;
      script('assets/map-overview.js')
        .then(() => {
          if (active && token === generation)
            L.geoJSON(mechanicOverview, {
              pane: 'overview',
              interactive: false,
              style: { color: '#afbdb6', weight: 0.6, fillColor: '#e6ecdf', fillOpacity: 1 },
              attribution: 'Overview: Natural Earth',
            }).addTo(map);
        })
        .catch(() => {});
      const mark = () => {
        if (programmatic) return;
        userMoved = true;
        clearTimeout(panTimer);
      };
      map.on('dragstart', mark);
      map.on('zoomstart', mark);
      map.on('moveend', () => {
        markers();
        if (programmatic || !userMoved) return;
        clearTimeout(panTimer);
        panTimer = setTimeout(autoLoad, 650);
      });
      // The explicit button stays for a user zoom; pans, zooms and GPS fixes also load shops by themselves.
      map.on('zoomend', () => {
        if (!programmatic && manual) el('area').hidden = false;
      });
      // Without a device fix, tapping the map is the manual location picker.
      map.on('click', (e) => {
        if (here || programmatic) return;
        searchAt(e.latlng.wrap(), 'selected point', true);
        areaPin = L.circleMarker(e.latlng, {
          radius: 7,
          color: '#fff',
          weight: 3,
          fillColor: '#bd4916',
          fillOpacity: 1,
        })
          .bindTooltip('Selected location')
          .addTo(map);
      });
      if (window.ResizeObserver) {
        observer = new ResizeObserver(() => {
          if (map) setView(() => map.invalidateSize({ pan: false, animate: false }));
        });
        observer.observe(map.getContainer());
      }
      basemap = sparefixerBasemap(map, script, el('street-status'), el('tiles-retry'), loadTiles);
      dark = document.documentElement.dataset.theme !== 'light';
      loadTiles();
      startGPS();
    } catch (e) {
      if (active && token === generation) el('signal').textContent = e.message;
    }
  }
  function close() {
    active = false;
    clearTimeout(panTimer);
    clearTimeout(retryTimer);
    retryDelay = 30000;
    areaSearchVersion++;
    generation++;
    stopGPS();
    if (googleDialog.open) googleDialog.close();
    clearGoogle();
    for (const k of [...requests.keys()]) abort(k);
    observer?.disconnect();
    resetResults();
    basemap?.close();
    configController?.abort();
    configController = configPromise = null;
    map?.remove();
    map = pins = basemap = null;
    center = null;
    manual = false;
    areaName = '';
    mode = 'all';
    openNow = nearestOnly = pendingSOS = userRadius = false;
    vehicleMode = smart = null;
    lastProblem = widenNote = '';
    areaPin = null;
    config = null;
    el('finder').classList.remove('expanded');
    el('full').setAttribute('aria-pressed', 'false');
    el('full').setAttribute('aria-label', 'Full screen');
    el('radius').value = '10000';
    el('query').value = '';
    el('places').replaceChildren();
    el('external').removeAttribute('href');
    for (const k of [
      'places',
      'places-open',
      'area',
      'tile-error',
      'skeleton',
      'external',
      'retry',
      'stop',
      'fallback',
      'clear',
      'sos-info',
    ])
      el(k).hidden = true;
    el('status').textContent = '';
    el('signal').textContent = '';
    sheet(true);
    updateFilters();
  }
  function updateFilters() {
    for (const b of el('filters').children) {
      const t = b.dataset.toggle,
        on =
          t === 'open'
            ? openNow
            : t === 'nearest'
              ? nearestOnly
              : t === 'car' || t === 'bike'
                ? vehicleMode === t
                : b.dataset.kind === mode;
      b.setAttribute('aria-pressed', String(on));
    }
  }
  const applyFilters = () => {
    groupIds = null;
    limit = 35;
    updateFilters();
    render();
  };
  const addFilter = (label, fn, attr, value) => {
    const b = button(label, fn);
    b.dataset[attr] = value;
    el('filters').append(b);
  };
  addFilter('All', () => ((mode = 'all'), applyFilters()), 'kind', 'all');
  addFilter('Open now', () => ((openNow = !openNow), applyFilters()), 'toggle', 'open');
  addFilter('Nearest', () => ((nearestOnly = !nearestOnly), applyFilters()), 'toggle', 'nearest');
  for (const v of ['car', 'bike'])
    addFilter(
      v === 'car' ? 'Car' : 'Bike',
      () => ((vehicleMode = vehicleMode === v ? null : v), applyFilters()),
      'toggle',
      v,
    );
  for (const [k, v] of Object.entries(types)) addFilter(v[0], () => ((mode = k), applyFilters()), 'kind', k);
  updateFilters();
  const googleDialog = el('google');
  function clearGoogle() {
    abort('places');
    el('google-list').replaceChildren();
  }
  googleDialog.addEventListener('close', clearGoogle);
  el('google-close').onclick = () => googleDialog.close();
  el('places-open').onclick = async () => {
    if (!center || !config?.placesEnabled) return;
    googleDialog.showModal();
    const list = el('google-list'),
      origin = here || center;
    list.textContent = 'Finding additional shops…';
    try {
      const records = await api('places', { center: pt(center), radius: radius() });
      const rows = records
        .sort((a, b) => origin.distanceTo(a.point) - origin.distanceTo(b.point))
        .map((s) => {
          const row = tag('article');
          row.append(
            tag('h3', s.name),
            tag(
              'p',
              [
                s.kind,
                dist(origin.distanceTo(s.point)) + ' from ' + (here ? 'your location' : 'search centre'),
              ]
                .filter(Boolean)
                .join(' · '),
            ),
          );
          if (s.address) row.append(tag('p', s.address));
          if (Number.isFinite(s.rating))
            row.append(
              tag(
                'p',
                '★ ' +
                  s.rating +
                  ' / 5' +
                  (Number.isFinite(s.count) ? ' (' + s.count + ' ratings)' : ''),
              ),
            );
          if (s.hours?.length) {
            const hours = tag('details');
            hours.append(tag('summary', 'Opening hours'), ...s.hours.map((h) => tag('p', h)));
            row.append(hours);
          }
          if (s.phone) {
            const dial = s.phone.replace(/[ ()-]/g, '');
            if (/^\+?\d{3,16}$/.test(dial)) {
              const call = tag('a', 'Call ' + s.phone);
              call.href = 'tel:' + dial;
              row.append(call);
            }
          }
          if (s.url && s.url.startsWith('https://')) row.append(link('View on Google Maps ↗', s.url));
          for (const c of s.credits)
            if (c.provider)
              row.append(
                c.providerUri?.startsWith('https://')
                  ? link(c.provider, c.providerUri)
                  : tag('small', c.provider),
              );
          return row;
        });
      list.replaceChildren(...rows);
      if (!rows.length) list.textContent = 'No matching Google Maps listings in this area.';
    } catch (e) {
      if (e.name !== 'AbortError') list.textContent = e.message;
    }
  };
  el('area').onclick = () => {
    if (map) searchAt(map.getCenter().wrap(), 'map centre', true);
  };
  el('recenter').onclick = () => startGPS(true);
  el('sos').onclick = sos;
  el('clear').onclick = clearFilters;
  el('fallback-retry').onclick = () => startGPS(true);
  el('fallback-search').onclick = () => el('query').focus();
  el('stop').onclick = () => {
    cacheClear();
    stopGPS();
    el('signal').textContent = 'GPS stopped. Search an area or tap Locate me.';
  };
  el('retry').onclick = () => discover(searched);
  el('radius').onchange = () => {
    userRadius = true;
    widenNote = '';
    if (center) {
      fitArea();
      discover();
    }
  };
  el('more').onclick = () => {
    limit += 35;
    list();
  };
  el('theme').onclick = () => {
    dark = !dark;
    loadTiles();
  };
  el('tiles-retry').onclick = loadTiles;
  el('sheet').onclick = () => sheet(!sheetOpen);
  matchMedia('(max-width:760px)').addEventListener('change', () => sheet(sheetOpen));
  function expand(on) {
    el('finder').classList.toggle('expanded', on);
    el('full').setAttribute('aria-pressed', String(on));
    el('full').setAttribute('aria-label', on ? 'Exit full screen' : 'Full screen');
    if (map) setView(() => map.invalidateSize({ pan: false }));
  }
  el('full').onclick = () => expand(!el('finder').classList.contains('expanded'));
  document.addEventListener('keydown', (e) => {
    if (active && e.key === 'Escape') {
      expand(false);
      el('places').hidden = true;
    }
  });
  el('query').oninput = () => {
    areaSearchVersion++;
    abort('geocode');
    el('places').hidden = true;
  };
  const describe = (intent) => {
    const what = intent.kinds
      ? [...new Set(intent.kinds)].map((k) => types[k][0].toLowerCase()).join(', ')
      : 'shops',
      who = intent.vehicle ? (intent.vehicle === 'bike' ? ' for bikes' : ' for cars') : '';
    return what + who;
  };
  async function areaSearch(query, searchId) {
    const box = el('places');
    box.hidden = false;
    box.replaceChildren(tag('p', 'Finding areas…'));
    try {
      let places;
      let saved = false;
      try {
        places = await api('geocode', { query });
      } catch (err) {
        if (err.name === 'AbortError' || searchId !== areaSearchVersion) return;
        await script('assets/region/places.js');
        const q = query.toLocaleLowerCase();
        const rank = (p) => (p[0].toLocaleLowerCase() === q || p[1].toLocaleLowerCase() === q ? 0 : 1);
        places = SparefixerRegion.places
          .filter((p) => p.slice(0, 2).some((n) => n.toLocaleLowerCase().startsWith(q)))
          .sort((a, b) => rank(a) - rank(b))
          .slice(0, 5)
          .map(([name, , kind, lat, lng]) => ({ name: name + ' (' + kind + '), Tamil Nadu', lat, lng }));
        if (!places.length) throw err;
        saved = true;
      }
      if (!active || searchId !== areaSearchVersion) return;
      box.replaceChildren(
        ...places.map((p) =>
          button(p.name, () => {
            box.hidden = true;
            el('query').value = p.name;
            searchAt(p, p.name.split(',')[0], true);
          }),
        ),
      );
      if (saved) box.prepend(tag('p', 'Saved Tamil Nadu areas · ' + SparefixerRegion.date));
      if (!places.length)
        box.append(tag('p', 'No matching area. Try a nearby town or include the district.'));
    } catch (err) {
      if (active && searchId === areaSearchVersion && err.name !== 'AbortError')
        box.replaceChildren(tag('p', err.message));
    }
  }
  // One box, three meanings: a problem or service ("flat tyre"), a shop name, or a place.
  el('search').onsubmit = async (e) => {
    e.preventDefault();
    if (!map) return;
    const searchId = ++areaSearchVersion,
      raw = el('query').value.trim(),
      intent = smartLib.interpret(raw),
      box = el('places');
    box.hidden = true;
    abort('geocode');
    smart = null;
    lastProblem = '';
    el('sos-info').hidden = true;
    if (intent.kinds || intent.vehicle) {
      smart = { kinds: intent.kinds, vehicle: intent.vehicle, text: '', label: describe(intent) };
      lastProblem = raw;
    }
    if (intent.openNow) openNow = true;
    const text = intent.matched ? intent.leftover : raw;
    groupIds = null;
    limit = 35;
    updateFilters();
    if (!text) {
      if (center && searched) {
        render();
        sheet(true);
        if (intent.emergency) sosInfo('Stuck or broken down? Tap SOS for the nearest help.');
      } else {
        el('status').textContent = 'Allow location or choose an area, and matching shops will appear here.';
        showFallback(!center);
      }
      return;
    }
    if (smart && center && searched) {
      render(); // a recognised problem filters at once; any extra words are offered as a place or shop name below
      sheet(true);
    }
    if (center && searched) {
      const hits = shops.filter((x) => smartLib.nameMatch(x, text) && center.distanceTo(x.point) <= radius());
      if (hits.length) {
        smart = { kinds: smart?.kinds || null, vehicle: smart?.vehicle || null, text, label: (smart ? smart.label + ' · ' : '') + '“' + text + '”' };
        render();
        sheet(true);
        box.hidden = false;
        box.replaceChildren(
          tag('p', 'Showing shops named or located like “' + text + '”.'),
          button('Search the area “' + text + '” instead', () => {
            if (smart) smart.text = '';
            if (smart && !smart.kinds && !smart.vehicle) smart = null;
            render();
            areaSearch(text, ++areaSearchVersion);
          }),
        );
        return;
      }
    }
    areaSearch(text, searchId);
  };
  window.addEventListener('pagehide', close);
  window.addEventListener('pageshow', (e) => {
    if (e.persisted && !el('finder').closest('.page').hidden) open();
  });
  return { open, close };
})();
