// One store for everything the visitor can change.
//   data   -> cart, addresses and so on of the signed-in account (or the guest), kept in localStorage
//           and online, for an account, also on the Sparefixer server, so it is the same on every device
//   shops, products, orders, notices, reviews, the admin's edits -> kept by the Sparefixer server, or in IndexedDB on a copy without it
import { flushSync } from 'react-dom';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, useLayoutEffect } from 'react';
import * as db from '../services/storage.js';
import { loadParts, onePerPart, partKey, typeItem, useData } from '../services/catalogue.js';
import { categoryOf, subOf } from '../data/categories.js';
import { PART_TYPES, partTypeByName } from '../data/partTypes.js';
import { canBuy, fitFor, isQuick, lacks, onRequest, vehicleName } from '../services/fitment.js';
import { useVehicle } from './useVehicle.js';
import { looking } from '../services/looking.js';
import { metres } from '../services/metres.js';
import { language, setLanguage } from '../i18n/index.js';
import { tellNews } from '../services/news.js';
import { isGone, labelOf, lineWith, methodOf, orderShops } from '../services/orders.js';

const { api } = db;
// The order desk in this browser, only for a copy of the site without a server.
const offline = () => Promise.all([import('../services/demo.js'), import('../services/desk.js')]).then(([a, b]) => ({ ...a, ...b }));
export const Store = createContext(null);
export const useStore = () => useContext(Store);

const BLANK = { cart: [], later: [], wishlist: [], compare: [], addresses: [], savedShops: [], recent: [], searches: [], lang: '', at: 0 };
// `web` is the copy the server has. The newer one counts, so a change made right before the page was closed is not lost.
// Older copies still have a list of vehicles, which is left behind here.
const loadUser = (id, web) => { const own = db.load('user:' + id, {}), { vehicles, vehicleId, mainId, ...d } = { ...BLANK, ...(web && !(own.at > web.at) ? web : own) }; return d; };
const GUEST = 'guest';
// Opens an account's own data. What a guest collected comes along.
function enter(s, acc, web) {
  const next = loadUser(acc.id, web);
  if (s.id === GUEST) {
    const g = s.data;
    const join = (a, b, k) => [...a, ...b.filter((x) => !a.some((y) => (k ? y[k] === x[k] : y === x)))];
    Object.assign(next, {
      cart: join(g.cart, next.cart, 'key'), later: join(next.later, g.later, 'key'), wishlist: join(g.wishlist, next.wishlist), compare: join(g.compare, next.compare).slice(0, 4),
      savedShops: join(next.savedShops, g.savedShops), recent: join(g.recent, next.recent), addresses: join(next.addresses, g.addresses, 'id'), lang: g.lang || next.lang, at: Date.now(),
    });
    db.save('user:' + GUEST, BLANK);
  }
  db.save('session', acc.id);
  return { id: acc.id, data: next };
}
const SITE = { cod: true, online: false };
const SHARED = ['shops', 'products', 'orders', 'notices', 'reports', 'reviews', 'overrides', 'riders'];

export function StoreProvider({ children }) {
  const [accounts, setAccounts] = useState(() => db.load('accounts', []));
  const [session, setSession] = useState(() => {
    const id = db.load('session', GUEST);
    const known = id === GUEST || db.load('accounts', []).some((a) => a.id === id);
    return { id: known ? id : GUEST, data: loadUser(known ? id : GUEST) };
  });
  const [shared, setShared] = useState(() => Object.fromEntries(SHARED.map((s) => [s, []])));
  const [ready, setReady] = useState(false);
  const [place, setPlaceState] = useState(() => db.load('place', null));
  const [settings, setSettingsState] = useState(() => db.load('settings', { deliveryFee: '', notice: '' }));
  const [theme, setTheme] = useState(() => db.load('look', 'dark'));
  const [toasts, setToasts] = useState([]);
  const [dialog, setDialog] = useState(null); // 'login' or 'vehicle', with an optional next step
  const catalogue = useData(loadParts);
  const { id: accountId, data } = session, now = useRef(null);
  const [web, setWeb] = useState(null); // what the server sent, null without a server
  const online = !!web, me = web?.me || null;
  const latest = useRef(data), saved = useRef(null), sending = useRef(Promise.resolve());
  latest.current = data;
  // Online every account is on the server. A copy without one keeps demo accounts in this browser.
  const known = useMemo(() => (web ? web.accounts || (web.me ? [web.me] : []) : accounts), [accounts, web]);
  const account = known.find((a) => a.id === accountId) || null;

  const toast = useCallback((text, action) => {
    const id = Math.random();
    setToasts((t) => [...t.slice(-2), { id, text, action }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 4500);
  }, []);

  useLayoutEffect(() => { document.documentElement.dataset.theme = theme; db.save('look', theme); }, [theme]);
  const reload = useCallback(async (again) => {
    const web = await db.fromServer(again);
    if (web?.down) toast(web.down);
    // A failed refresh keeps what is already on screen.
    if (again && web?.down) return;
    let blocked = false;
    const lists = Object.fromEntries(await Promise.all(SHARED.map(async (s) => [s, await db.all(s).catch(() => { blocked = true; return []; })])));
    if (blocked) toast('This browser is blocking storage, so your orders will not be kept.');
    // Category names and visibility changed by the admin.
    lists.overrides.forEach((o) => o.category && Object.assign(categoryOf(o.category) || {}, o.fields));
    setShared(lists); setWeb(web);
    if (web) {
      setSettingsState({ deliveryFee: '', notice: '', rev: 0, ...web.settings });
      setSession((s) => {
        if (web.me) { if (s.id === web.me.id && !(web.mine?.at > s.data.at)) return s; const next = s.id === web.me.id ? { id: s.id, data: loadUser(s.id, web.mine) } : enter(s, web.me, web.mine); if (next.data.at === web.mine?.at) saved.current = next.data; return next; }
        if (s.id === GUEST) return s;
        // A demo customer from before the accounts moved online keeps their cart and vehicles as a guest. A real one who was signed out leaves nothing.
        const old = db.load('accounts', []).some((a) => a.id === s.id && a.role === 'customer'); db.save('session', GUEST);
        return { id: GUEST, data: loadUser(old ? s.id : GUEST) };
      });
    }
  }, [toast]);
  useEffect(() => { reload().finally(() => setReady(true)); }, [reload]);
  // Someone who manages shops always works on fresh data, also when the tab was left open.
  useEffect(() => {
    if (!me) return;
    const back = () => document.visibilityState === 'visible' && reload(true).then(() => tellNews({ kind: 'order' })), often = me.role !== 'customer' && setInterval(back, 60000); // new orders show up by themselves
    document.addEventListener('visibilitychange', back);
    return () => { document.removeEventListener('visibilitychange', back); clearInterval(often); };
  }, [me?.id, reload]); // eslint-disable-line
  // This device keeps its alerts when a new sign-in replaces an old one.
  useEffect(() => { if (me && globalThis.Notification?.permission === 'granted') import('../services/alerts.js').then((a) => a.renewAlerts(web.push)).catch(() => {}); }, [me?.id]); // eslint-disable-line
  const warned = useRef(false);
  useEffect(() => {
    if (!db.save('user:' + session.id, session.data) && !warned.current) { warned.current = true; toast('This browser is not saving changes. Your cart will clear when you leave.'); }
  }, [session, toast]);

  // update({ cart: [...] }) or update((data) => ({ cart: [...] }))
  const update = useCallback((change) => setSession((s) => ({ ...s, data: { ...s.data, ...(typeof change === 'function' ? change(s.data) : change), at: Math.max(Date.now(), s.data.at + 1) } })), []);
  // Sends the cart, addresses and lists of a signed-in person to the server, one after another, a moment after the last change.
  const send = useCallback(() => { const { data: d, real } = now.current; return (sending.current = sending.current.catch(() => {}).then(async () => { if (!real || saved.current === d) return; await api('PUT', 'mine', d); saved.current = d; })); }, []);
  useEffect(() => { if (!me || session.id !== me.id || saved.current === session.data) return; const t = setTimeout(() => send().catch(() => {}), 700); return () => clearTimeout(t); }, [session, me?.id, send]); // eslint-disable-line

  // Anything the server refuses is shown, also where the page itself does not handle the error.
  const ask = useCallback(async (work) => { try { return await work; } catch (e) { toast(e.message); if (e.status === 401 && db.server.me) reload(true); throw e; } }, [toast, reload]);
  const seen = useRef([]); seen.current = shared.products;
  // The server refuses to save over a change this page has not seen, once. Whoever saves again after reading that keeps their own version.
  const told = useRef({});
  const versioned = useCallback(async (id, item, work) => {
    try { const r = await work(item.rev == null ? item : { ...item, rev: Math.max(item.rev, told.current[id] || 0) }); delete told.current[id]; return r; } catch (e) { if (e.code === 'changed') told.current[id] = e.rev; throw e; }
  }, []);
  const put = useCallback(async (store, sent) => {
    const item = await ask(versioned(sent.id, store === 'products' && db.server.on ? { was: seen.current.find((p) => p.id === sent.id)?.stock, ...sent } : sent, (x) => db.put(store, x)));
    setShared((s) => ({ ...s, [store]: [...s[store].filter((x) => x.id !== item.id), item] }));
    if (store === 'orders' || store === 'reviews') tellNews({ kind: 'order' });
    return item;
  }, [ask, versioned]);
  const drop = useCallback(async (store, id) => {
    await ask(db.remove(store, id));
    setShared((s) => ({ ...s, [store]: s[store].filter((x) => x.id !== id), ...(store === 'shops' && { products: s.products.filter((p) => p.shopId !== id) }) }));
  }, [ask]);
  const notify = useCallback((to, text, link) => put('notices', { id: db.newId('note'), to, text, link, at: Date.now() }), [put]);

  // ---- Products: bundled catalogue, admin edits, then seller products ----
  const shopById = useMemo(() => new Map(shared.shops.map((s) => [s.id, s])), [shared.shops]);
  const edits = useMemo(() => new Map(shared.overrides.map((o) => [o.id, o])), [shared.overrides]);
  const products = useMemo(() => {
    const base = (catalogue.data || []).map((p) => { const e = edits.get('part:' + p.id); return e ? { ...p, ...e.fields, hidden: e.hidden } : p; });
    const byKey = new Map(base.map((p) => [partKey(p), p])); // a shop's part shows the maker's own photo too
    const mine = shared.products.map((p) => { const sub = p.sub || subOf(p), maker = byKey.get(partKey(p)); return { ...p, sub, pic: partTypeByName(sub)?.pic, img: maker?.img, drawing: maker?.drawing, shop: shopById.get(p.shopId) }; });
    return [...mine, ...base];
  }, [catalogue.data, edits, shared.products, shopById]);
  // Published = has a picture, is not hidden by an admin, and its shop is visible.
  const published = useMemo(() => products.filter((p) => !p.hidden && (p.pic || p.img || p.photos?.length) && (!p.sellerId || (p.shop && !p.shop.hidden && !p.shop.closed))), [products]);
  const productById = useMemo(() => new Map([...PART_TYPES.map(typeItem), ...products].map((p) => [p.id, p])), [products]);
  const visibleShops = useMemo(() => shared.shops.filter((s) => !s.hidden && s.point), [shared.shops]); // Sparefixer's own stock has no place on the map

  const { vehicle, pickVehicle, clearVehicle } = useVehicle();
  const listed = useMemo(() => onePerPart(published, vehicle), [published, vehicle]); // every part once, for the pages that show parts

  const actions = useMemo(() => ({
    toggle(list, id, max) {
      const now = latest.current[list];
      if (now.includes(id)) { update((d) => ({ [list]: d[list].filter((x) => x !== id) })); return 'removed'; }
      if (max && now.length >= max) return 'full';
      update((d) => ({ [list]: [id, ...d[list].filter((x) => x !== id)] }));
      return 'added';
    },
    setQty: (key, qty) => update((d) => ({ cart: d.cart.map((l) => (l.key === key ? { ...l, qty: Math.max(1, Math.min(99, Math.round(qty) || 1)) } : l)) })),
    dropLine: (key) => update((d) => ({ cart: d.cart.filter((l) => l.key !== key), later: d.later.filter((l) => l.key !== key) })),
    saveForLater: (key) => update((d) => ({ later: [...d.cart.filter((l) => l.key === key), ...d.later], cart: d.cart.filter((l) => l.key !== key) })),
    backToCart: (key) => update((d) => ({ cart: [...d.later.filter((l) => l.key === key), ...d.cart.filter((l) => l.key !== key)], later: d.later.filter((l) => l.key !== key) })),
    viewed: (id) => update((d) => (d.recent[0] === id ? {} : { recent: [id, ...d.recent.filter((x) => x !== id)].slice(0, 12) })),
    searched: (q) => update((d) => ({ searches: [q, ...d.searches.filter((x) => x.toLowerCase() !== q.toLowerCase())].slice(0, 8) })),
  }), [update]);

  // The shops that have a part, and those to buy it from: with a price and stock, the lowest price first, then the nearest.
  const offers = useMemo(() => { const m = new Map(); for (const p of published) if (p.shop && p.partNo) (m.get(partKey(p)) || m.set(partKey(p), []).get(partKey(p))).push(p); return m; }, [published]);
  const everyOffer = useCallback((p) => (p.shopId ? [p] : offers.get(partKey(p)) || []), [offers]);
  const offersFor = useCallback((p) => everyOffer(p).filter(canBuy).sort((a, b) => a.price - b.price || (place ? metres(place, a.shop.point) - metres(place, b.shop.point) : 0)), [everyOffer, place]);
  const bestOffer = useCallback((p) => (p.shopId ? p : offersFor(p)[0]), [offersFor]);

  // Every "Add to cart" button on the site calls this one function.
  const addToCart = useCallback((part, qty = 1, forVehicle = vehicle) => {
    if (!forVehicle && !part.universal) { setDialog({ name: 'vehicle', quick: isQuick(part), start: looking.at, then: (v) => addToCart(part, qty, v) }); return; }
    if (fitFor(part, forVehicle).state === 'no') { toast(`This part is not compatible with your ${vehicleName(forVehicle)}, so it was not added.`); return; }
    const product = bestOffer(part) || part;
    // No price or no stock count means the shop has to be asked first.
    if (!canBuy(product) && !onRequest(product)) { setDialog({ name: 'ask', product, vehicle: forVehicle, about: lacks(everyOffer(part)) }); return; }
    const key = product.id + '@' + (product.universal ? '' : forVehicle.id);
    update((d) => {
      const old = d.cart.find((l) => l.key === key);
      const line = { key, id: product.id, qty: Math.min(product.stock ?? 99, 99, (old?.qty || 0) + qty), vehicle: product.universal ? null : forVehicle };
      return { cart: old ? d.cart.map((l) => (l.key === key ? line : l)) : [line, ...d.cart], later: d.later.filter((l) => l.key !== key) };
    });
    toast(product.shop ? `Added to cart from ${product.shop.name}` : 'Added to cart', { label: 'View cart', to: '/cart' });
    return true;
  }, [vehicle, update, toast, bestOffer, everyOffer]);

  const lineOf = useCallback((line) => lineWith(productById.get(line.id), line), [productById]);

  // ---- Addresses. The first one is the default, and there is always exactly one default. One that was not to be saved (`once`) is kept only for the order being made. ----
  const setAddresses = useCallback((change) => flushSync(() => update((d) => { const list = change(d.addresses), own = list.filter((a) => !a.once), main = own.find((a) => a.isDefault) || own[0]; return { addresses: list.map((a) => ({ ...a, isDefault: a === main })) }; })), [update]);
  const saveAddress = useCallback(async (id, a) => { const saved = { ...a, id: id || db.newId('addr'), line: [a.house, a.street, a.area].filter(Boolean).join(', ') || a.line }; setAddresses((l) => { const rest = saved.isDefault ? l.map((x) => ({ ...x, isDefault: false })) : l; return id ? rest.map((x) => (x.id === id ? { ...x, ...saved } : x)) : [saved, ...rest.filter((x) => !saved.once || !x.once)]; }); return saved; }, [setAddresses]);
  const dropAddress = useCallback(async (id) => setAddresses((l) => l.filter((x) => x.id !== id)), [setAddresses]);

  // A shop and the admin move their part of an order along. The customer is told each time. `shop` is one shop of the order, or all of them.
  // `how` is a delivery date, or the courier with its tracking number.
  const work = useCallback(async (order, step, body, inBrowser) => {
    if (online) { const r = await ask(api('POST', `shop/orders/${order.id}/${step}`, body)); setShared((s) => ({ ...s, orders: s.orders.map((o) => (o.id === order.id ? r.order : o)) })); } else await ask(offline().then((d) => inBrowser(d.demoDesk(now.current), d).done));
  }, [online, ask]);
  const moveOrder = useCallback(async (order, status, { shop, reason, ...how } = {}) => {
    const shops = shop ? [shop] : orderShops(order);
    await work(order, 'move', { status, shop, reason, ...how }, (s, d) => (isGone(status) ? d.cancelParts(s, order, shops, reason || '', s.account.id, { as: status }) : d.moveParts(s, order, shops, status, how)));
    if (online && isGone(status)) reload(true); // the stock went back
    toast(status === 'Confirmed' ? 'Order accepted' : isGone(status) ? `Order ${status.toLowerCase()}` : `Order marked ${labelOf(status, methodOf(order, shops[0])).toLowerCase()}`);
  }, [work, online, reload, toast]);
  const giveOrder = useCallback(async (order, rider, shop) => { await work(order, 'assign', { shop, rider: rider?.id || null }, (s, d) => d.assignRider(s, order, shop ? [shop] : orderShops(order), rider)); toast(rider ? `${rider.name} brings this order` : 'Nobody is set to bring this order'); }, [work, toast]);
  const answerReturn = useCallback(async (order, id, body) => { await work(order, 'return', { ...body, id }, (s, d) => d.moveReturn(s, order, id, body)); if (online) reload(true); toast('Return updated'); }, [work, online, reload, toast]);
  const paidBack = useCallback(async (order, refund, reference) => { await work(order, 'repaid', { refund, reference }); toast('Marked as paid back'); }, [work, toast]);
  // Many parts of a price list in a few requests. Answers what could not be saved, and why.
  const putMany = useCallback(async (list) => {
    if (!online) { for (const p of list) await put('products', p); return []; }
    const bad = [];
    for (let i = 0; i < list.length;) {
      const some = []; let size = 0;
      while (i < list.length && some.length < 200 && (size += JSON.stringify(list[i]).length) < 15e4) some.push(list[i++]);
      if (!some.length) some.push(list[i++]);
      some.forEach((p, n) => { if (told.current[p.id]) some[n] = { ...p, rev: Math.max(p.rev || 0, told.current[p.id]) }; });
      const r = await ask(api('POST', 'records/products', { items: some })), ids = new Set(r.saved.map((p) => p.id)); bad.push(...r.bad);
      for (const b of r.bad) if (b.code === 'changed') told.current[b.id] = b.rev;
      setShared((s) => ({ ...s, products: [...s.products.filter((p) => !ids.has(p.id)), ...r.saved] }));
    }
    return bad;
  }, [online, ask, put]);

  // ---- Real accounts, for sellers and the admin. The password goes to the server and is never kept here. ----
  const login = useCallback(async (path, fields) => { const { me } = await api('POST', path, fields); await reload(true); setDialog(null); return me; }, [reload]);
  const saveAccount = useCallback(async (id, fields) => { await api(id ? 'PUT' : 'POST', 'accounts' + (id ? '/' + id : ''), fields); await reload(true); }, [reload]);

  // ---- Demo accounts. No passwords are asked for or stored. ----
  const signIn = useCallback((acc) => { setSession((s) => enter(s, acc)); setDialog(null); }, []);
  const register = useCallback((fields) => {
    const email = (fields.email || '').trim().toLowerCase();
    if (email && known.some((a) => a.email === email)) throw Error('A demo account with this email already exists on this device. Sign in to it instead.');
    const acc = { ...fields, email, name: fields.name.trim(), id: db.newId('acc'), at: Date.now() };
    const list = [...accounts, acc];
    setAccounts(list); db.save('accounts', list);
    signIn(acc);
    return acc;
  }, [accounts, known, signIn]);
  const editAccount = useCallback(async (id, fields) => (db.server.me ? ask(api('PUT', 'me', fields)).then(() => reload(true)) : setAccounts((l) => { const list = l.map((a) => (a.id === id ? { ...a, ...fields } : a)); db.save('accounts', list); return list; })), [ask, reload]);
  const removeAccount = useCallback(async (id) => {
    if (web?.accounts?.some((a) => a.id === id)) { await ask(api('DELETE', 'accounts/' + id)); return reload(true); }
    setAccounts((l) => { const list = l.filter((a) => a.id !== id); db.save('accounts', list); return list; });
    try { localStorage.removeItem('sparefixer:user:' + id); } catch { /* storage is blocked */ }
  }, [web, ask, reload]);
  const signOut = useCallback(() => {
    // The last changes go to the server first, then nothing of this person stays on the device.
    const last = db.server.me && send().catch(() => {});
    db.forget();
    db.save('session', GUEST); setSession({ id: GUEST, data: loadUser(GUEST) });
    if (last) { setWeb((w) => ({ ...w, me: null, accounts: null })); setShared((s) => ({ ...s, orders: [], notices: [], reports: [] })); last.then(() => api('POST', 'logout')).then(() => globalThis.Notification?.permission === 'granted' && import('../services/alerts.js').then((a) => a.turnOffAlerts(false))).catch((e) => toast(e.message)).finally(() => reload(true)); }
  }, [toast, reload, send]);

  // A part nobody lists: the customer asks, a shop answers with a price, which is then on sale like any other (worker/wants.js).
  const askShops = useCallback(async (path, body, own) => { const work = api('POST', 'wants' + (path && '/' + path), body); const r = await (own || !path ? work : ask(work)); await reload(true); return r.want; }, [ask, reload]);
  // The language stays on this device, and in the account for the next one.
  const setLang = useCallback((l) => { db.save('lang', l); update({ lang: l }); setLanguage(l).catch(() => toast('That language did not load. Check your internet and try again.')); }, [update, toast]);
  useEffect(() => { if (data.lang && data.lang !== language()) { db.save('lang', data.lang); setLanguage(data.lang).catch(() => {}); } }, [accountId, data.lang]);
  const setPlace = useCallback((p) => { setPlaceState(p); db.save('place', p); }, []);
  const setSettings = useCallback(async (s) => { if (db.server.on) s = (await ask(versioned('site', s, (x) => api('PUT', 'records/settings/site', x)))).item; else db.save('settings', s); setSettingsState(s); return s; }, [ask, versioned]);

  // The checkout and the orders: asked from the site's server, which gets the newest cart and addresses first, or from the demo desk in this browser.
  const server = useCallback(async (method, path, body) => {
    if (!db.server.on) return (await offline()).answer(() => now.current, method, path, body);
    await send();
    const r = await api(method, 'shop' + path, body).catch((e) => { if (e.status === 401 && db.server.me) reload(true); throw e; });
    return r.html ? new Blob([r.html], { type: 'text/html' }) : r;
  }, [send, reload]);
  // After an order the bought parts are gone from the cart, and the stock on the pages is right again.
  const loadMe = useCallback(() => (db.server.on ? reload(true) : Promise.resolve()), [reload]);
  const site = useMemo(() => ({ ...(web ? { cod: true, online: !!web.pay, paymentTest: web.pay === 'test', ordersOpen: !!settings.open } : SITE), returnDays: +settings.returnDays || 0 }), [web, settings.open, settings.returnDays]);
  const value = {
    ready, catalogue, ...shared, products, published, listed, productById, shopById, visibleShops, edits, put, putMany, drop, notify,
    accounts: known, account, accountId, online, setup: !!web?.setup, pushKey: web?.push, lastBackup: web?.backup, moneyCheck: web?.money, sms: !!web?.sms, codes: web?.codes || {}, wants: web?.wants || [], askShops, real: !!me && accountId === me.id, byCode: !!me?.byCode, recovery: !!me?.recovery, refresh: reload, login, saveAccount, data, vehicle, pickVehicle, clearVehicle, update, ...actions, addToCart, bestOffer, offersFor, everyOffer, lineOf, moveOrder, giveOrder, answerReturn, paidBack,
    signIn, register, signOut, editAccount, removeAccount, place, setPlace, settings, setSettings, theme, setTheme, setLang, toast, toasts, dialog, setDialog,
    server, site, saveAddress, dropAddress, loadMe,
  };
  now.current = value;
  return <Store.Provider value={value}>{children}</Store.Provider>;
}
