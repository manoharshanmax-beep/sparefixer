// The same store as context/Store.jsx, filled from the marketplace server. Pages cannot tell the difference.
// A guest's cart and vehicles stay in this browser until they sign in, then they move into the account.
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Store } from '../context/Store.jsx';
import { categoryOf } from '../data/categories.js';
import { partTypeByName } from '../data/partTypes.js';
import { setArea } from '../data/delivery.js';
import { loadParts, loadVehicles, onePerPart, useData } from '../services/catalogue.js';
import { canBuy, finishVehicle, fitFor, plain, priceFor, vehicleName } from '../services/fitment.js';
import { addVehicle, dropVehicle, editVehicle } from '../services/account.js';
import { looking } from '../services/looking.js';
import { metres } from '../services/location.js';
import { forget, load, save } from '../services/storage.js';
import { onNews } from '../services/news.js';
import { auth, call, listen, listenAgain } from './api.js';

const BLANK = { vehicles: [], vehicleId: null, mainId: null, cart: [], later: [], wishlist: [], compare: [], addresses: [], savedShops: [], recent: [], searches: [] };
const guestData = () => ({ ...BLANK, ...load('live:guest', {}) });
const ROLE = (roles) => (roles.some((r) => r === 'admin' || r === 'super_admin') ? 'admin' : roles.includes('seller') ? 'seller' : roles.includes('mechanic') ? 'mechanic' : roles.includes('service_centre') ? 'centre' : 'customer');
const idOf = (s) => (typeof s === 'string' ? s : s.id);
const revive = (v, all) => { const m = v && all?.[v.type]?.[v.make]?.find((x) => x.m === v.model); if (!m) return v ? { ...v, id: [v.type, v.make, v.model, v.year].join('|') } : null; const { type, make, model, rowId, isDefault, ...values } = v; return { ...finishVehicle(type, make, m, values), ...(rowId && { rowId, isDefault }) }; };

export function LiveStoreProvider({ children }) {
  const [site, setSite] = useState(null), [shops, setShops] = useState([]), [offers, setOffers] = useState([]), [mine, setMine] = useState({ shops: [], offers: [] });
  const [me, setMe] = useState(null), [data, setData] = useState(guestData), [notices, setNotices] = useState([]), [reviews, setReviews] = useState([]), [ready, setReady] = useState(false);
  const [place, setPlaceState] = useState(() => load('place', null)), [theme, setTheme] = useState(() => load('look', 'dark')), [toasts, setToasts] = useState([]), [dialog, setDialog] = useState(null);
  const catalogue = useData(loadParts);
  const [every, setEvery] = useState([]), watched = useRef(new Set()); // an administrator's view of all shops, and the ones opened to work on
  const rows = useRef(new Map()), latest = useRef(data), who = useRef(null), queue = useRef(Promise.resolve());
  latest.current = data;
  const ownOffers = useRef(new Set()); ownOffers.current = useMemo(() => new Set(mine.offers.map((o) => o.id)), [mine.offers]);

  const toast = useCallback((text, action) => { const id = Math.random(); setToasts((t) => [...t.slice(-2), { id, text, action }]); setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 4500); }, []);
  // Shows whatever the server refuses, also where a page does not handle it.
  const ask = useCallback(async (method, path, body) => { try { return await call(method, path, body); } catch (e) { toast(e.message); e.shown = true; throw e; } }, [toast]);
  useEffect(() => { const seen = (e) => e.reason?.shown && e.preventDefault(); addEventListener('unhandledrejection', seen); return () => removeEventListener('unhandledrejection', seen); }, []); // the visitor has read it already
  useLayoutEffect(() => { document.documentElement.dataset.theme = theme; save('look', theme); }, [theme]);

  // ---- What everyone sees ----
  const loadShops = useCallback(() => call('GET', '/shops').then(setShops), []), loadOffers = useCallback(() => call('GET', '/offers').then(setOffers), []);
  const loadSite = useCallback(async () => { const s = await call('GET', '/site'); s.categories.forEach((c) => Object.assign(categoryOf(c.id) || {}, { name: c.name, hidden: c.hidden })); setArea(s.deliveryPins, s.deliveryArea); setSite(s); }, []);

  // ---- One account's own things ----
  const lines = useCallback((items, vehicles) => { rows.current = new Map(); const out = { cart: [], later: [] }; for (const i of items) { const vehicle = revive(i.vehicle, vehicles), key = `${i.offerId}@${vehicle?.id || ''}`; rows.current.set(key, i.id); out[i.saved ? 'later' : 'cart'].push({ key, id: i.offerId, qty: i.qty, vehicle }); } return out; }, []);
  const loadEveryShop = useCallback(() => call('GET', '/admin/shops').then(setEvery, () => {}), []);
  const loadMine = useCallback(async () => { const list = await call('GET', '/seller/shops'), stock = await Promise.all([...list, ...[...watched.current].map((id) => ({ id }))].filter((s) => !s.may || s.may.includes('inventory')).map((s) => call('GET', `/seller/shops/${s.id}/stock`).catch(() => []))); setMine({ shops: list, offers: stock.flat() }); }, []);
  const openShop = useCallback((id) => { watched.current.add(id); return Promise.all([loadEveryShop(), loadMine()]); }, [loadMine, loadEveryShop]);
  const loadNotices = useCallback(() => call('GET', '/me/notices').then((l) => { setNotices(l.map((n) => ({ ...n, to: who.current }))); return l; }), []);
  const loadMe = useCallback(async (guest) => {
    let all = await call('GET', '/me');
    const vehicles = await loadVehicles();
    // What a guest collected comes along. Sending it twice changes nothing.
    if (guest) {
      const g = guest, told = [], quiet = (p) => p.catch((e) => told.push(e.message));
      for (const v of [...g.vehicles].reverse()) await quiet(call('POST', '/me/vehicles', { ...plain(v), isDefault: !all.vehicles.length && v.id === (g.mainId || g.vehicleId) }));
      if (g.vehicleId) save('live:using', { who: all.me.id, id: g.vehicleId });
      if (g.cart.length || g.later.length) await quiet(call('POST', '/me/cart/merge', { items: [...g.cart, ...g.later].map((l) => ({ offerId: l.id, qty: l.qty, vehicle: plain(l.vehicle), saved: g.later.includes(l) })) }).then((r) => told.push(...r.told)));
      for (const [list, ids] of [['wishlist', g.wishlist], ['compare', g.compare], ['recent', g.recent]]) for (const id of [...ids].reverse()) await call('PUT', `/me/lists/${list}/${encodeURIComponent(id)}`).catch(() => {});
      for (const s of [...g.savedShops].reverse()) await call('PUT', `/me/places/${encodeURIComponent(idOf(s))}`, { place: typeof s === 'string' ? null : s }).catch(() => {});
      told.slice(0, 2).forEach((t) => toast(t));
      save('live:guest', BLANK);
      all = await call('GET', '/me');
    }
    const garage = all.vehicles.map((v) => revive(v, vehicles)), account = { ...all.me, role: ROLE(all.me.roles) };
    who.current = account.id;
    // The default vehicle is kept by the server. Which one is used right now, or none, is remembered on this device.
    const using = load('live:using', null), mainId = garage.find((v) => v.isDefault)?.id || null, now = using?.who === account.id ? using.id : mainId;
    setData({ vehicles: garage, mainId, vehicleId: garage.some((v) => v.id === now) ? now : null, ...lines(all.cart, vehicles), wishlist: all.wishlist, compare: all.compare, recent: all.recent, searches: all.searches, addresses: all.addresses, savedShops: all.savedShops.map((s) => (s.shopId ? s.shopId : { ...s.place, id: s.id })) });
    if (account.role !== 'customer' || account.isStaff) await loadMine().catch(() => {}); // first the shops, so the seller pages never look empty
    setMe(account);
    loadNotices().catch(() => {});
    return account;
  }, [lines, loadMine, loadNotices, toast]);

  const leave = useCallback(() => { who.current = null; rows.current = new Map(); setMe(null); setMine({ shops: [], offers: [] }); setEvery([]); watched.current.clear(); setNotices([]); setData(guestData()); }, []);
  const failed = useCallback((e) => { toast(e.message); if (e.status === 401 || e.code === 'blocked') { auth.signOut({ scope: 'local' }); leave(); } }, [toast, leave]);

  useEffect(() => {
    let live = true;
    const first = Promise.allSettled([loadSite(), loadShops(), loadOffers()]).then(([a]) => { if (a.status === 'rejected') toast(a.reason.message); });
    // Runs for the saved session, a new sign-in, a link from an email and Google.
    const { data: sub } = auth.onAuthStateChange((event, session) => {
      setTimeout(async () => { // Supabase asks not to call it from inside this function
        if (!live) return;
        if (event === 'PASSWORD_RECOVERY') setDialog({ name: 'login', step: 'new' });
        if (event === 'SIGNED_OUT' || !session) { if (who.current) { leave(); listenAgain(); } }
        else if (who.current !== session.user.id && ['INITIAL_SESSION', 'SIGNED_IN', 'PASSWORD_RECOVERY'].includes(event)) { who.current = session.user.id; try { await loadMe(guestData()); listenAgain(); } catch (e) { who.current = null; failed(e); } }
        if (event === 'INITIAL_SESSION') { await first; setReady(true); listen(); }
      });
    });
    // A link from an email, like an invitation: signs in once, then asks for a password of one's own.
    const q = new URLSearchParams(location.search), link = q.get('token_hash'), type = q.get('type');
    if (link) {
      history.replaceState(null, '', location.pathname);
      auth.verifyOtp({ token_hash: link, type }).then(({ error }) => { if (error) toast('That link is too old or was used already. Ask for a new one.'); else if (type === 'invite' || type === 'recovery') setDialog({ name: 'login', step: 'new' }); });
    }
    return () => { live = false; sub.subscription.unsubscribe(); };
  }, []); // eslint-disable-line

  // Another device, another customer or a shop changed something.
  useEffect(() => {
    const later = {}, soon = (key, work, ms = 400) => { clearTimeout(later[key]); later[key] = setTimeout(() => work().catch(() => {}), ms); };
    return onNews(({ kind, id }) => {
      if (kind === 'shop') { soon('shops', loadShops); soon('offers', loadOffers); if (who.current) soon('mine', loadMine, 600); }
      if (kind === 'stock' && ownOffers.current.has(id)) soon('mine', loadMine, 600); // a sale changes the shop's own list too
      if (kind === 'stock') soon('stock' + id, () => call('GET', '/offers?id=' + id).then(([o]) => setOffers((l) => (o ? [o, ...l.filter((x) => x.id !== id)] : l.filter((x) => x.id !== id)))));
      if (kind === 'cart') soon('cart', async () => { await queue.current; const r = await call('GET', '/me/cart'), v = await loadVehicles(); setData((d) => ({ ...d, ...lines(r.items, v) })); }, 700);
      if (kind === 'notice') soon('notice', () => loadNotices().then(([n]) => { if (n && !n.read && Date.now() - Date.parse(n.at) < 15000) toast(n.text, n.link && { label: 'Open', to: n.link }); }));
      if (kind === 'again') { loadShops(); loadOffers(); if (who.current) { loadNotices(); } }
    });
  }, [loadShops, loadOffers, loadMine, loadNotices, lines, toast]);
  // The place of sign-in tells the server when a guest's things change.
  useEffect(() => { if (!me && !who.current) save('live:guest', data); }, [data, me]);
  useEffect(() => { if (me) save('live:using', { who: me.id, id: data.vehicleId }); }, [me, data.vehicleId]);

  // ---- Changes. Shown at once, then sent in order. If the server refuses one, the page shows what the server has. ----
  const send = useCallback((before, after) => {
    const jobs = [], j = (method, path, body, then) => jobs.push(() => call(method, path, body).then(then));
    const cartDone = async (r) => { r.items.forEach((i) => { const l = [...latest.current.cart, ...latest.current.later].find((x) => x.id === i.offerId && !rows.current.has(x.key)); if (l) rows.current.set(l.key, i.id); }); if (r.told.length) { r.told.forEach((t) => toast(t)); const v = await loadVehicles(); setData((d) => ({ ...d, ...lines(r.items, v) })); } };
    const old = new Map([...before.cart.map((l) => [l.key, [l, false]]), ...before.later.map((l) => [l.key, [l, true]])]), now = new Map([...after.cart.map((l) => [l.key, [l, false]]), ...after.later.map((l) => [l.key, [l, true]])]);
    for (const [key, [l, saved]] of now) { const o = old.get(key); if (!o || o[0].qty !== l.qty || o[1] !== saved) j('PUT', '/me/cart', { offerId: l.id, qty: l.qty, vehicle: plain(l.vehicle), saved }, cartDone); }
    for (const key of old.keys()) if (!now.has(key)) jobs.push(() => (rows.current.has(key) ? call('DELETE', `/me/cart/${rows.current.get(key)}`).then(() => rows.current.delete(key)) : null));
    const garage = (list) => setData((d) => ({ ...d, vehicles: d.vehicles.map((x) => { const r = list.find((y) => y.model === x.model && y.year === x.year && y.make === x.make && y.gen === x.gen && y.fuel === x.fuel && y.engine === x.engine && y.trans === x.trans && y.variant === x.variant); return r ? { ...x, rowId: r.rowId } : x; }) }));
    const added = after.vehicles.filter((v) => !before.vehicles.some((x) => x.id === v.id));
    added.forEach((v) => j('POST', '/me/vehicles', { ...plain(v), isDefault: v.id === after.mainId }, garage));
    before.vehicles.filter((v) => !after.vehicles.some((x) => x.id === v.id)).forEach((v) => v.rowId && j('DELETE', `/me/vehicles/${v.rowId}`));
    if (before.mainId !== after.mainId && !added.some((v) => v.id === after.mainId)) { const id = after.vehicles.find((v) => v.id === after.mainId)?.rowId; if (id || !after.mainId) j('PUT', '/me/vehicles/default', { id: id || null }); }
    for (const list of ['wishlist', 'compare', 'recent']) {
      if (before[list] === after[list]) continue;
      if (before[list].length && !after[list].length) { j('DELETE', `/me/lists/${list}`); continue; }
      after[list].filter((id) => !before[list].includes(id) || (list === 'recent' && id === after.recent[0])).forEach((id) => j('PUT', `/me/lists/${list}/${encodeURIComponent(id)}`));
      if (list !== 'recent') before[list].filter((id) => !after[list].includes(id)).forEach((id) => j('DELETE', `/me/lists/${list}/${encodeURIComponent(id)}`));
    }
    after.savedShops.filter((s) => !before.savedShops.some((x) => idOf(x) === idOf(s))).forEach((s) => j('PUT', `/me/places/${encodeURIComponent(idOf(s))}`, { place: typeof s === 'string' ? null : s }));
    before.savedShops.filter((s) => !after.savedShops.some((x) => idOf(x) === idOf(s))).forEach((s) => j('DELETE', `/me/places/${encodeURIComponent(idOf(s))}`));
    if (before.searches.length && !after.searches.length) j('DELETE', '/me/searches');
    if (jobs.length) queue.current = queue.current.then(async () => { try { for (const job of jobs) await job(); } catch (e) { toast(e.message); await loadMe().catch(failed); } });
  }, [toast, lines, loadMe, failed]);
  const update = useCallback((change) => {
    const before = latest.current, after = { ...before, ...(typeof change === 'function' ? change(before) : change) };
    latest.current = after; setData(after);
    if (who.current) send(before, after);
  }, [send]);

  // ---- Products: the catalogue, and every shop's offer of a part ----
  const allShops = useMemo(() => { const m = new Map(); for (const s of [...mine.shops, ...every, ...shops]) if (!m.has(s.id)) m.set(s.id, s); return [...m.values()]; }, [shops, every, mine.shops]);
  const shopById = useMemo(() => new Map(allShops.map((s) => [s.id, s])), [allShops]);
  const products = useMemo(() => {
    const base = (catalogue.data || []), byId = new Map(base.map((p) => [p.id, p])), own = new Set(mine.offers.map((o) => o.id));
    return [...[...mine.offers, ...offers.filter((o) => !own.has(o.id))].flatMap((o) => { const p = byId.get(o.from), shop = shopById.get(o.shopId); return p && shop ? [{ ...p, ...o, photos: o.photos?.length ? o.photos : p.photos || [], mrp: o.mrp || p.mrp, sub: p.sub, pic: partTypeByName(p.sub)?.pic, shop }] : []; }), ...base];
  }, [catalogue.data, offers, mine.offers, shopById]);
  const published = useMemo(() => products.filter((p) => !p.hidden && (!p.shopId || (p.shop && !p.shop.hidden && !p.shop.closed))), [products]);
  const productById = useMemo(() => new Map(products.map((p) => [p.id, p])), [products]);
  const offersOf = useMemo(() => { const m = new Map(); for (const p of published) if (p.shopId) (m.get(p.from) || m.set(p.from, []).get(p.from)).push(p); return m; }, [published]);
  const visibleShops = useMemo(() => shops, [shops]);
  const vehicle = data.vehicles.find((v) => v.id === data.vehicleId) || null;
  const listed = useMemo(() => onePerPart(published, vehicle), [published, vehicle]); // every part once, for the pages that show parts
  // The shop to buy a part from: with a price and stock, the lowest price first, then the nearest.
  const offersFor = useCallback((p) => (p.shopId ? (canBuy(p) ? [p] : []) : (offersOf.get(p.id) || []).filter(canBuy).sort((a, b) => a.price - b.price || (place ? metres(place, a.shop.point) - metres(place, b.shop.point) : 0))), [offersOf, place]);
  const bestOffer = useCallback((p) => (p.shopId ? p : offersFor(p)[0]), [offersFor]), everyOffer = useCallback((p) => (p.shopId ? [p] : offersOf.get(p.id) || []), [offersOf]);

  const actions = useMemo(() => ({
    pickVehicle: (v) => update((d) => addVehicle(d, v, 20)),
    clearVehicle: () => update({ vehicleId: null }),
    mainVehicle: (id) => update({ mainId: id, vehicleId: id }),
    dropVehicle: (id) => update((d) => dropVehicle(d, id)),
    editVehicle: (id, v) => update((d) => editVehicle(d, id, v)),
    toggle(list, id, max) { const now = latest.current[list]; if (now.includes(id)) { update((d) => ({ [list]: d[list].filter((x) => x !== id) })); return 'removed'; } if (max && now.length >= max) return 'full'; update((d) => ({ [list]: [id, ...d[list]] })); return 'added'; },
    setQty: (key, qty) => update((d) => ({ cart: d.cart.map((l) => (l.key === key ? { ...l, qty: Math.max(1, Math.min(99, Math.round(qty) || 1)) } : l)) })),
    dropLine: (key) => update((d) => ({ cart: d.cart.filter((l) => l.key !== key), later: d.later.filter((l) => l.key !== key) })),
    saveForLater: (key) => update((d) => ({ later: [...d.cart.filter((l) => l.key === key), ...d.later], cart: d.cart.filter((l) => l.key !== key) })),
    backToCart: (key) => update((d) => ({ cart: [...d.later.filter((l) => l.key === key), ...d.cart.filter((l) => l.key !== key)], later: d.later.filter((l) => l.key !== key) })),
    viewed: (id) => update((d) => (d.recent[0] === id ? {} : { recent: [id, ...d.recent.filter((x) => x !== id)].slice(0, 12) })),
    searched: (q) => update((d) => ({ searches: [q, ...d.searches.filter((x) => x.toLowerCase() !== q.toLowerCase())].slice(0, 8) })), // the search page tells the server
  }), [update]);

  const addToCart = useCallback((part, qty = 1, forVehicle = vehicle) => {
    if (!forVehicle && !part.universal) { setDialog({ name: 'vehicle', quick: part.asType, start: looking.at, then: (v) => addToCart(part, qty, v) }); return; }
    if (fitFor(part, forVehicle).state === 'no') { toast(`This part is not compatible with your ${vehicleName(forVehicle)}, so it was not added.`); return; }
    const p = bestOffer(part);
    // No price or no stock count means the shop has to be asked first.
    if (!p || !p.price || p.stock == null) { setDialog({ name: 'ask', product: p || part, vehicle: forVehicle }); return; }
    if (p.paused || p.stock < 1) { toast('This part is out of stock.'); return; }
    const key = `${p.id}@${p.universal ? '' : forVehicle.id}`;
    update((d) => { const old = d.cart.find((l) => l.key === key), line = { key, id: p.id, qty: Math.min(p.stock, 99, (old?.qty || 0) + qty), vehicle: p.universal ? null : forVehicle }; return { cart: old ? d.cart.map((l) => (l.key === key ? line : l)) : [line, ...d.cart], later: d.later.filter((l) => l.key !== key) }; });
    toast(`Added to cart from ${p.shop.name}`, { label: 'View cart', to: '/cart' });
    return queue.current; // done once the server has it
  }, [vehicle, update, toast, bestOffer]);
  const lineOf = useCallback((line) => { const product = productById.get(line.id), price = product ? priceFor(product, line.vehicle) : { state: 'gone' }; return { ...line, product, price, total: price.amount && product.price ? price.amount * line.qty : null }; }, [productById]);

  // ---- Addresses. Waited for, because checkout needs the server's own record. ----
  const loadAddresses = useCallback(async () => { const { addresses } = await call('GET', '/me'); latest.current = { ...latest.current, addresses }; setData((d) => ({ ...d, addresses })); }, []);
  const saveAddress = useCallback(async (id, a) => { const r = await call(id ? 'PUT' : 'POST', '/me/addresses' + (id ? '/' + id : ''), a); await loadAddresses(); return r; }, [loadAddresses]);
  const dropAddress = useCallback(async (id) => { await call('DELETE', `/me/addresses/${id}`); await loadAddresses(); }, [loadAddresses]);

  // ---- What the shop and seller pages save ----
  const put = useCallback(async (store, item) => {
    if (store === 'shops') { const had = shopById.has(item.id), { sellerId, hidden, ...d } = item, s = await ask(had ? 'PUT' : 'POST', '/seller/shops' + (had ? '/' + item.id : ''), { ...d, ownerId: sellerId && sellerId !== who.current ? sellerId : undefined }); await Promise.all([loadMine(), loadShops(), every.length && loadEveryShop()]); if (!had) loadMe().catch(() => {}); return s; }
    if (store === 'products') {
      const had = productById.get(item.id), base = catalogue.data?.find((p) => p.id === item.from), n = (x) => (x > 0 ? x : null);
      // A checked part belongs to everyone, so only this shop's own numbers change. A new part is sent with its details.
      const part = !base || base.pending ? { name: item.name, brand: item.brand, partNo: item.partNo, oem: item.oem || '', cat: item.cat, sub: item.sub || '', kind: item.kind || 'Aftermarket', about: item.about || '', mrp: n(item.mrp), specs: item.specs || [], universal: !!item.universal, rules: item.rules || [], gst: item.gst ?? null, hsn: item.hsn || '', warranty: '', contents: '', fitting: '' } : undefined;
      const o = await ask(had ? 'PUT' : 'POST', '/seller/stock' + (had ? '/' + item.id : ''), { shopId: item.shopId, from: item.from, part, price: n(item.price), mrp: n(item.mrp), stock: item.stock ?? null, ...(had && { stockSeen: had.stock ?? null }), paused: !!item.paused, warranty: item.warranty || '', contents: item.contents || '', fitting: item.fitting || '', about: base ? '' : item.about || '', photos: (item.photos || []).filter((x) => !base?.photos?.includes(x)) });
      if (part) { loadParts.again(); catalogue.retry(); }
      await loadMine(); return o;
    }
    if (store === 'overrides' && item.place) { await ask('POST', '/admin/places', { id: item.id.replace(/^place:/, ''), name: item.name || 'Listing', address: item.address || '' }); return loadSite(); }
    if (store === 'reports') return ask('POST', '/reports', { kind: item.kind, ref: item.ref, label: item.label, reason: item.reason, text: item.text });
    if (store === 'notices') { setNotices((l) => l.map((n) => (n.id === item.id ? item : n))); return call('POST', '/me/notices/read', { ids: [item.id] }).catch(() => {}); }
    throw Error('This cannot be saved here');
  }, [ask, shopById, productById, catalogue, loadMine, loadShops, loadMe, loadSite, every.length, loadEveryShop]);
  const drop = useCallback(async (store, id) => { await ask('DELETE', store === 'shops' ? `/seller/shops/${id}` : store === 'products' ? `/seller/stock/${id}` : `/admin/places/${encodeURIComponent(String(id).replace(/^place:/, ''))}`); await Promise.all(store === 'overrides' ? [loadSite()] : [loadMine(), loadShops(), loadOffers()]); }, [ask, loadMine, loadShops, loadOffers, loadSite]);
  const loadReviews = useCallback((what) => call('GET', '/reviews?' + new URLSearchParams(what)).then((l) => setReviews((old) => [...l, ...old.filter((r) => !l.some((x) => x.id === r.id))]), () => {}), []);

  const setPlace = useCallback((p) => { setPlaceState(p); save('place', p); }, []);
  const signOut = useCallback(async (scope = 'local') => { await auth.signOut({ scope: scope === 'global' ? 'global' : 'local' }).catch(() => {}); forget(); save('live:using', null); leave(); }, [leave]);
  const editAccount = useCallback(async (_id, d) => { const m = await ask('PATCH', '/me', d); setMe((x) => ({ ...x, ...m, role: ROLE(m.roles) })); }, [ask]);
  const overrides = useMemo(() => (site?.removedPlaces || []).map((p) => ({ id: 'place:' + p.id, place: true, name: p.name, address: p.address })), [site]);
  const settings = useMemo(() => ({ deliveryFee: site?.deliveryFee ?? '', notice: site?.notice || '' }), [site]);
  const can = useCallback((p) => !!me && (me.roles.includes('super_admin') || (me.roles.includes('admin') && me.permissions.includes(p))), [me]);
  const none = useMemo(() => [], []), noEdits = useMemo(() => new Map(), []);

  return <Store.Provider value={{
    live: true, site: site || {}, call: ask, server: call, saveAddress, dropAddress, can, bestOffer, offersFor, everyOffer, offersOf, loadReviews, loadMe, loadMine, loadSite, loadShops, loadOffers, loadEveryShop, openShop, mineShops: mine.shops,
    ready, catalogue, shops: allShops, products, published, listed, productById, shopById, visibleShops, orders: none, notices, reports: none, reviews, overrides, edits: noEdits, put, drop, notify: async () => {},
    accounts: me ? [me] : none, account: me, accountId: me?.id || 'guest', online: true, setup: false, sms: false, real: true, byCode: false, refresh: loadMe, data, vehicle, update, ...actions, addToCart, lineOf,
    signOut, editAccount, place, setPlace, settings, theme, setTheme, toast, toasts, dialog, setDialog,
  }}>{children}</Store.Provider>;
}
