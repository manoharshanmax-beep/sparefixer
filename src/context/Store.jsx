// One store for everything the visitor can change.
//   data   -> cart, vehicles and so on of the signed-in account (or the guest), kept in localStorage
//   shops, products, the admin's edits -> kept online by the Sparefixer server, or in IndexedDB on a copy without it
//   orders, notices, reviews -> a demo, kept in this browser only
import { flushSync } from 'react-dom';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, useLayoutEffect } from 'react';
import * as db from '../services/storage.js';
import { loadParts, partKey, typeItem, useData } from '../services/catalogue.js';
import { categoryOf, subOf } from '../data/categories.js';
import { PART_TYPES, partTypeByName } from '../data/partTypes.js';
import { canBuy, fitFor, priceFor, soldOut, vehicleName } from '../services/fitment.js';
import { addVehicle, dropVehicle, editVehicle } from '../services/account.js';
import { metres } from '../services/location.js';
import { answer } from '../services/demo.js';
import { tellNews } from '../services/news.js';
import { moved } from '../services/orders.js';

const { api } = db;
export const Store = createContext(null);
export const useStore = () => useContext(Store);

const BLANK = { vehicles: [], vehicleId: null, mainId: null, cart: [], later: [], wishlist: [], compare: [], addresses: [], savedShops: [], recent: [], searches: [] };
const loadUser = (id) => { const d = { ...BLANK, ...db.load('user:' + id, {}) }; return { ...d, mainId: d.vehicles.some((v) => v.id === d.mainId) ? d.mainId : null }; };
const GUEST = 'guest';
// Opens an account's own data. What a guest collected comes along.
function enter(s, acc) {
  const next = loadUser(acc.id);
  next.vehicleId ||= next.mainId;
  if (s.id === GUEST) {
    const g = s.data;
    const join = (a, b, k) => [...a, ...b.filter((x) => !a.some((y) => (k ? y[k] === x[k] : y === x)))];
    Object.assign(next, {
      cart: join(g.cart, next.cart, 'key'), later: join(next.later, g.later, 'key'), wishlist: join(g.wishlist, next.wishlist), compare: join(g.compare, next.compare).slice(0, 4),
      vehicles: join(g.vehicles, next.vehicles, 'id'), vehicleId: g.vehicleId || next.vehicleId, mainId: next.mainId || g.mainId, savedShops: join(next.savedShops, g.savedShops), recent: join(g.recent, next.recent),
    });
    db.save('user:' + GUEST, BLANK);
  }
  db.save('session', acc.id);
  return { id: acc.id, data: next };
}
const SITE = { cod: true, online: false }, NOTHING = async () => {};
const SHARED = ['shops', 'products', 'orders', 'notices', 'reports', 'reviews', 'overrides'];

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
  const { id: accountId, data } = session;
  const [web, setWeb] = useState(null); // what the server sent, null without a server
  const online = !!web, me = web?.me || null;
  const latest = useRef(data);
  latest.current = data;
  // Online, sellers and admins have real accounts. Customers do too once SMS codes are switched on, until then theirs are a demo in this browser.
  const known = useMemo(() => (web ? [...accounts.filter((a) => a.role === 'customer'), ...(web.accounts || (web.me ? [web.me] : []))] : accounts), [accounts, web]);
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
      setSettingsState({ deliveryFee: '', notice: '', ...web.settings });
      setSession((s) => (web.me ? (s.id === web.me.id ? s : enter(s, web.me)) : s.id === GUEST || db.load('accounts', []).some((a) => a.id === s.id && a.role === 'customer') ? s : { id: GUEST, data: loadUser(GUEST) }));
    }
  }, [toast]);
  useEffect(() => { reload().finally(() => setReady(true)); }, [reload]);
  // Someone who manages shops always works on fresh data, also when the tab was left open.
  useEffect(() => {
    if (!me) return;
    const back = () => document.visibilityState === 'visible' && reload(true);
    document.addEventListener('visibilitychange', back);
    return () => document.removeEventListener('visibilitychange', back);
  }, [me?.id, reload]); // eslint-disable-line
  const warned = useRef(false);
  useEffect(() => {
    if (!db.save('user:' + session.id, session.data) && !warned.current) { warned.current = true; toast('This browser is not saving changes. Your cart will clear when you leave.'); }
  }, [session, toast]);

  // update({ cart: [...] }) or update((data) => ({ cart: [...] }))
  const update = useCallback((change) => setSession((s) => ({ ...s, data: { ...s.data, ...(typeof change === 'function' ? change(s.data) : change) } })), []);

  // Anything the server refuses is shown, also where the page itself does not handle the error.
  const ask = useCallback(async (work) => { try { return await work; } catch (e) { toast(e.message); if (e.status === 401 && db.server.me) reload(true); throw e; } }, [toast, reload]);
  const put = useCallback(async (store, sent) => {
    const item = await ask(db.put(store, sent));
    setShared((s) => ({ ...s, [store]: [...s[store].filter((x) => x.id !== item.id), item] }));
    if (store === 'orders' || store === 'reviews') tellNews({ kind: 'order' });
    return item;
  }, [ask]);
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
    const mine = shared.products.map((p) => { const sub = p.sub || subOf(p); return { ...p, sub, pic: partTypeByName(sub)?.pic, shop: shopById.get(p.shopId) }; });
    return [...mine, ...base];
  }, [catalogue.data, edits, shared.products, shopById]);
  // Published = has a picture, is not hidden by an admin, and its shop is visible.
  const published = useMemo(() => products.filter((p) => !p.hidden && (p.pic || p.img || p.photos?.length) && (!p.sellerId || (p.shop && !p.shop.hidden && !p.shop.closed))), [products]);
  const productById = useMemo(() => new Map([...PART_TYPES.map(typeItem), ...products].map((p) => [p.id, p])), [products]);
  const visibleShops = useMemo(() => shared.shops.filter((s) => !s.hidden), [shared.shops]);

  const vehicle = data.vehicles.find((v) => v.id === data.vehicleId) || null;

  const actions = useMemo(() => ({
    pickVehicle(v) {
      update((d) => addVehicle(d, v, 20));
    },
    clearVehicle: () => update({ vehicleId: null }),
    mainVehicle: (id) => update({ mainId: id, vehicleId: id }),
    dropVehicle: (id) => update((d) => dropVehicle(d, id)),
    editVehicle: (id, v) => update((d) => editVehicle(d, id, v)),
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

  // The shop to buy a part from: with a price and stock, the lowest price first, then the nearest.
  const offers = useMemo(() => { const m = new Map(); for (const p of published) if (p.shop && p.partNo && canBuy(p)) (m.get(partKey(p)) || m.set(partKey(p), []).get(partKey(p))).push(p); return m; }, [published]);
  const offersFor = useCallback((p) => (p.shopId ? (canBuy(p) ? [p] : []) : [...(offers.get(partKey(p)) || [])].sort((a, b) => a.price - b.price || (place ? metres(place, a.shop.point) - metres(place, b.shop.point) : 0))), [offers, place]);
  const bestOffer = useCallback((p) => (p.shopId ? p : offersFor(p)[0]), [offersFor]);

  // Every "Add to cart" button on the site calls this one function.
  const addToCart = useCallback((part, qty = 1, forVehicle = vehicle) => {
    if (!forVehicle && !part.universal) { setDialog({ name: 'vehicle', then: (v) => addToCart(part, qty, v) }); return; }
    if (fitFor(part, forVehicle).state === 'no') { toast(`This part is not compatible with your ${vehicleName(forVehicle)}, so it was not added.`); return; }
    const product = bestOffer(part);
    // No price or no stock count means the shop has to be asked first.
    if (!product || !canBuy(product)) { if (product && soldOut(product)) toast('This part is out of stock.'); else setDialog({ name: 'ask', product: product || part, vehicle: forVehicle }); return; }
    const key = product.id + '@' + (product.universal ? '' : forVehicle.id);
    update((d) => {
      const old = d.cart.find((l) => l.key === key);
      const line = { key, id: product.id, qty: Math.min(product.stock, 99, (old?.qty || 0) + qty), vehicle: product.universal ? null : forVehicle };
      return { cart: old ? d.cart.map((l) => (l.key === key ? line : l)) : [line, ...d.cart], later: d.later.filter((l) => l.key !== key) };
    });
    toast(`Added to cart from ${product.shop.name}`, { label: 'View cart', to: '/cart' });
    return true;
  }, [vehicle, update, toast, bestOffer]);

  const lineOf = useCallback((line) => {
    const product = productById.get(line.id);
    const price = product ? priceFor(product, line.vehicle) : { state: 'gone' };
    return { ...line, product, price, total: price.amount && product.price ? price.amount * line.qty : null };
  }, [productById]);

  // ---- Addresses. The first one is the default, and there is always exactly one default. One that was not to be saved (`once`) is kept only for the order being made. ----
  const setAddresses = useCallback((change) => flushSync(() => update((d) => { const list = change(d.addresses), own = list.filter((a) => !a.once), main = own.find((a) => a.isDefault) || own[0]; return { addresses: list.map((a) => ({ ...a, isDefault: a === main })) }; })), [update]);
  const saveAddress = useCallback(async (id, a) => { const saved = { ...a, id: id || db.newId('addr'), line: [a.house, a.street, a.area].filter(Boolean).join(', ') || a.line }; setAddresses((l) => { const rest = saved.isDefault ? l.map((x) => ({ ...x, isDefault: false })) : l; return id ? rest.map((x) => (x.id === id ? { ...x, ...saved } : x)) : [saved, ...rest.filter((x) => !saved.once || !x.once)]; }); return saved; }, [setAddresses]);
  const dropAddress = useCallback(async (id) => setAddresses((l) => l.filter((x) => x.id !== id)), [setAddresses]);

  // Cancelling puts seller stock back. Demo orders never change the real stock kept online.
  const cancelOrder = useCallback(async (order) => {
    if ((await db.get('orders', order.id))?.status === 'Cancelled') return; // cancelled elsewhere already, so the stock is not counted twice
    await put('orders', moved(order, 'Cancelled'));
    if (!online) for (const l of order.lines) {
      const item = shared.products.find((p) => p.id === l.productId);
      if (item?.stock != null) await put('products', { ...item, stock: item.stock + l.qty });
    }
  }, [put, shared.products, online]);
  // Sellers and the admin move orders along. The customer is told each time.
  const moveOrder = useCallback(async (order, status) => {
    await (status === 'Cancelled' ? cancelOrder(order) : put('orders', moved(order, status)));
    await notify(order.accountId, `Demo order ${order.id} is now ${status.toLowerCase()}`, `/account/orders/${order.id}`);
    toast(`Order marked ${status.toLowerCase()}`);
  }, [cancelOrder, notify, put, toast]);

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
    db.forget();
    db.save('session', GUEST); setSession({ id: GUEST, data: loadUser(GUEST) });
    if (db.server.me) { setWeb((w) => ({ ...w, me: null, accounts: null })); api('POST', 'logout').catch((e) => toast(e.message)).finally(() => reload(true)); }
  }, [toast, reload]);

  const setPlace = useCallback((p) => { setPlaceState(p); db.save('place', p); }, []);
  const setSettings = useCallback(async (s) => { if (db.server.on) await ask(api('PUT', 'records/settings/site', s)); else db.save('settings', s); setSettingsState(s); }, [ask]);

  const now = useRef(null), server = useCallback((method, path, body) => answer(() => now.current, method, path, body), []);
  const value = {
    ready, catalogue, ...shared, products, published, productById, shopById, visibleShops, edits, put, drop, notify,
    accounts: known, account, accountId, online, setup: !!web?.setup, sms: !!web?.sms, real: !!me && accountId === me.id, byCode: !!me?.byCode, refresh: reload, login, saveAccount, data, vehicle, update, ...actions, addToCart, bestOffer, offersFor, lineOf, cancelOrder, moveOrder,
    signIn, register, signOut, editAccount, removeAccount, place, setPlace, settings, setSettings, theme, setTheme, toast, toasts, dialog, setDialog,
    server, site: SITE, saveAddress, dropAddress, loadMe: NOTHING,
  };
  now.current = value;
  return <Store.Provider value={value}>{children}</Store.Provider>;
}
