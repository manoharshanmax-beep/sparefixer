// Public Workshops route. All location state lives in this page session.
const mechanicFinder = (() => {
  const el = (id) => document.getElementById('gps-' + id);
  const types = {
    mechanic: ['Mechanics', 'Mechanic', '#bd4916', 'wrench'],
    parts: ['Parts', 'Spare parts', '#2466b3', 'package'],
    service: ['Service', 'Service centre', '#16734f', 'car'],
    tyres: ['Tyres', 'Tyre & puncture', '#803fb0', 'disc'],
    emergency: ['Roadside', 'Emergency repair', '#ba3044', 'truck'],
    battery: ['Batteries', 'Vehicle batteries', '#245786', 'battery'],
    electrical: ['Electrical', 'Auto electrical repair', '#b9511a', 'zap'],
  };
  const titles = (id) => types[id][1];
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
  function filtered() {
    const origin = here || center;
    if (!origin || !center) return [];
    return shops
      .filter(
        (s) => (mode === 'all' || s.kinds.includes(mode)) && center.distanceTo(s.point) <= radius(),
      )
      .map((s) => ({ ...s, distance: origin.distanceTo(s.point) }))
      .sort((a, b) => a.distance - b.distance || a.id.localeCompare(b.id));
  }
  function category(s) {
    return mode !== 'all' && s.kinds.includes(mode) ? mode : s.kinds[0];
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
      tag('small', dist(s.distance) + ' · ' + (s.vehicle || titles(category(s)))),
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
    el('status').textContent = visible.length
      ? 'Nearest first · straight-line distance from ' + origin + '.'
      : 'No mapped ' +
        (mode === 'all' ? 'shops' : types[mode][0].toLowerCase()) +
        ' in this area. Try another category or radius.';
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
    let state = 'loading', directory = [];
    function display() {
      if (!current()) return;
      shops = directory;
      searched = true;
      render();
      const notes = [];
      if (state === 'offline') notes.push('Live directory unavailable.');
      if (state === 'loading') notes.push('Updating live listings…');
      el('source').textContent = notes.join(' ');
      el('source').hidden = !notes.length;
      el('skeleton').hidden = true;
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
    try {
      const fresh = await api('nearby', {
        center: { lat: +searchCenter.lat.toFixed(2), lng: +searchCenter.lng.toFixed(2) },
        radius: range,
      });
      if (!current()) return;
      state = 'live';
      directory = fresh;

      retryDelay = 30000;
      display();
    } catch (e) {
      if (!current() || e.name === 'AbortError') return;
      state = 'offline';

      if (!current()) return;
      display();
      if (!shops.length) el('status').textContent = e.message;
      el('retry').hidden = false;
      if (navigator.onLine !== false) {
        retryTimer = setTimeout(() => {
          if (current()) discover(true);
        }, retryDelay);
        retryDelay = Math.min(retryDelay * 2, 180000);
      }
    } finally {

      if (current()) el('skeleton').hidden = true;
    }
  }
  window.addEventListener('online', () => {
    if (active && center && !el('retry').hidden) discover(true);
  });
  function searchAt(point, label, manualSearch) {
    clearTimeout(panTimer);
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
    if (s.hours) d.append(tag('p', 'Opening hours · ' + s.hours));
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

  function showFix(fix) {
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
      return;
    }
    if (policy?.allowsFeature && !policy.allowsFeature('geolocation')) {
      el('signal').textContent =
        'GPS is restricted by the host. Open the map in its own tab or ask the host to allow location.' +
        hint;
      return;
    }
    if (!navigator.geolocation) {
      el('signal').textContent = 'Device location is unavailable.' + hint;
      return;
    }
    el('signal').textContent = 'Waiting for location permission and a device fix…';
    el('stop').hidden = false;
    const token = ++gpsToken;
    followNext = recenter;
    watch = navigator.geolocation.watchPosition(
      (f) => {
        if (token === gpsToken && active) showFix(f);
      },
      (err) => {
        if (token !== gpsToken || !active) return;
        if (err.code === 1 || !here) stopGPS();
        el('signal').textContent =
          (err.code === 1
            ? 'Location denied. Open site settings beside the address, allow Location, then tap Locate me. On a phone, also enable device Location Services.'
            : err.code === 3
              ? 'GPS timed out. Try Locate me outdoors or near a window.'
              : 'GPS signal unavailable. Check device location settings and try Locate me.') + hint;
      },
      { enableHighAccuracy: true, maximumAge: 10000, timeout: 18000 },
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
      const base = window.SF_BASE || '';
      /* map stylesheets are only needed here, so they are not render-blocking on every other page */
      const sheet = (href) => new Promise((ok) => {
        if (document.querySelector('link[href="' + href + '"]')) return ok();
        const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = href; l.onload = l.onerror = ok; document.head.appendChild(l);
      });
      await Promise.all([sheet(base + 'assets/vendor/leaflet/leaflet.css'), script(base + 'assets/vendor/leaflet/leaflet.min.js')]);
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
      script((window.SF_BASE || '') + 'assets/map-overview.js')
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
      let dragged = false;
      map.on('dragstart', () => {
        dragged = true;
        clearTimeout(panTimer);
      });
      map.on('moveend', () => {
        markers();
        if (programmatic || !dragged) return;
        clearTimeout(panTimer);
        panTimer = setTimeout(() => {
          dragged = false;
          if (!active || !map) return;
          const target = map.getCenter().wrap();
          if (center && target.distanceTo(center) < Math.max(100, radius() * 0.08)) return;
          clearTimeout(moveTimer);
          center = target;
          areaName = 'map centre';
          manual = true;
          followNext = false;
          el('area').hidden = true;
          discover();
        }, 650);
      });
      // Explicit search remains available on a user zoom; a GPS fix and a drag both search automatically.
      map.on('zoomend', () => {
        if (!programmatic && manual) el('area').hidden = false;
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
    config = null;
    el('finder').classList.remove('expanded');
    el('full').setAttribute('aria-pressed', 'false');
    el('full').setAttribute('aria-label', 'Full screen');
    el('radius').value = '5000';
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
    ])
      el(k).hidden = true;
    el('status').textContent = '';
    el('signal').textContent = '';
    sheet(true);
    updateFilters();
  }
  function updateFilters() {
    for (const b of el('filters').children)
      b.setAttribute('aria-pressed', String(b.dataset.kind === mode));
  }
  for (const [k, v] of Object.entries({ all: ['All'], ...types })) {
    const b = button(v[0], () => {
      mode = k;
      groupIds = null;
      limit = 35;
      updateFilters();
      render();
    });
    b.dataset.kind = k;
    el('filters').append(b);
  }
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
  el('stop').onclick = () => {
    stopGPS();
    el('signal').textContent = 'GPS stopped. Search an area or tap Locate me.';
  };
  el('retry').onclick = () => discover(searched);
  el('radius').onchange = () => {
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
  el('search').onsubmit = async (e) => {
    e.preventDefault();
    if (!map) return;
    const searchId = ++areaSearchVersion;
    const query = el('query').value.trim();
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
        await script((window.SF_BASE || '') + 'assets/region/places.js');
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
  };
  window.addEventListener('pagehide', close);
  window.addEventListener('pageshow', (e) => {
    if (e.persisted && !el('finder').closest('.page').hidden) open();
  });
  return { open, close };
})();
