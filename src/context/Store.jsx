// One store for everything the visitor can change.
//   data   -> belongs to the signed-in demo account (or the guest), kept in localStorage
//   shops, products, orders... -> shared by all demo accounts in this browser, kept in IndexedDB
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, useLayoutEffect } from 'react';
import * as db from '../services/storage.js';
import { loadParts, useData } from '../services/catalogue.js';
import { categoryOf, subOf } from '../data/categories.js';
import { partTypeByName } from '../data/partTypes.js';
import { fitFor, priceFor, vehicleName } from '../services/fitment.js';
import { moved } from '../services/orders.js';

const Store = createContext(null);
export const useStore = () => useContext(Store);

const BLANK = { vehicles: [], vehicleId: null, cart: [], later: [], wishlist: [], compare: [], addresses: [], savedShops: [], recent: [], searches: [] };
const loadUser = (id) => ({ ...BLANK, ...db.load('user:' + id, {}) });
const GUEST = 'guest';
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
  const latest = useRef(data);
  latest.current = data;
  const account = accounts.find((a) => a.id === accountId) || null;

  const toast = useCallback((text, action) => {
    const id = Math.random();
    setToasts((t) => [...t.slice(-2), { id, text, action }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 4500);
  }, []);

  useLayoutEffect(() => { document.documentElement.dataset.theme = theme; db.save('look', theme); }, [theme]);
  useEffect(() => {
    Promise.all(SHARED.map(db.all)).then((lists) => {
      // Category names and visibility changed by the admin.
      lists[SHARED.indexOf('overrides')].forEach((o) => o.category && Object.assign(categoryOf(o.category) || {}, o.fields));
      setShared(Object.fromEntries(SHARED.map((s, i) => [s, lists[i]])));
    })
      .catch(() => toast('This browser is blocking storage, so shops and orders will not be kept.')).finally(() => setReady(true));
  }, [toast]);
  const warned = useRef(false);
  useEffect(() => {
    if (!db.save('user:' + session.id, session.data) && !warned.current) { warned.current = true; toast('This browser is not saving changes. Your cart will clear when you leave.'); }
  }, [session, toast]);

  // update({ cart: [...] }) or update((data) => ({ cart: [...] }))
  const update = useCallback((change) => setSession((s) => ({ ...s, data: { ...s.data, ...(typeof change === 'function' ? change(s.data) : change) } })), []);

  const put = useCallback(async (store, item) => {
    await db.put(store, item);
    setShared((s) => ({ ...s, [store]: [...s[store].filter((x) => x.id !== item.id), item] }));
    return item;
  }, []);
  const drop = useCallback(async (store, id) => {
    await db.remove(store, id);
    setShared((s) => ({ ...s, [store]: s[store].filter((x) => x.id !== id) }));
  }, []);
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
  const productById = useMemo(() => new Map(products.map((p) => [p.id, p])), [products]);
  const visibleShops = useMemo(() => shared.shops.filter((s) => !s.hidden), [shared.shops]);

  const vehicle = data.vehicles.find((v) => v.id === data.vehicleId) || null;

  const actions = useMemo(() => ({
    pickVehicle(v) {
      update((d) => ({ vehicles: d.vehicles.some((x) => x.id === v.id) ? d.vehicles : [v, ...d.vehicles].slice(0, 12), vehicleId: v.id }));
    },
    dropVehicle: (id) => update((d) => ({ vehicles: d.vehicles.filter((v) => v.id !== id), vehicleId: d.vehicleId === id ? null : d.vehicleId })),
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

  // Every "Add to cart" button on the site calls this one function.
  const addToCart = useCallback((product, qty = 1, forVehicle = vehicle) => {
    if (!forVehicle && !product.universal) { setDialog({ name: 'vehicle', then: (v) => addToCart(product, qty, v) }); return; }
    if (fitFor(product, forVehicle).state === 'no') { toast(`This part is not listed for your ${vehicleName(forVehicle)}, so it was not added.`); return; }
    const key = product.id + '@' + (product.universal ? '' : forVehicle.id);
    const limit = product.stock ?? 99;
    if (product.paused || limit < 1) { toast('This part is out of stock.'); return; }
    update((d) => {
      const old = d.cart.find((l) => l.key === key);
      const line = { key, id: product.id, qty: Math.min(limit, 99, (old?.qty || 0) + qty), vehicle: product.universal ? null : forVehicle };
      return { cart: old ? d.cart.map((l) => (l.key === key ? line : l)) : [line, ...d.cart], later: d.later.filter((l) => l.key !== key) };
    });
    toast('Added to cart', { label: 'View cart', to: '/cart' });
  }, [vehicle, update, toast]);

  const lineOf = useCallback((line) => {
    const product = productById.get(line.id);
    const price = product ? priceFor(product, line.vehicle) : { state: 'gone' };
    return { ...line, product, price, total: price.amount ? price.amount * line.qty : null };
  }, [productById]);

  // Cancelling puts seller stock back.
  const cancelOrder = useCallback(async (order) => {
    await put('orders', moved(order, 'Cancelled'));
    for (const l of order.lines) {
      const item = shared.products.find((p) => p.id === l.productId);
      if (item?.stock != null) await put('products', { ...item, stock: item.stock + l.qty });
    }
  }, [put, shared.products]);
  // Sellers and the admin move orders along. The customer is told each time.
  const moveOrder = useCallback(async (order, status) => {
    await (status === 'Cancelled' ? cancelOrder(order) : put('orders', moved(order, status)));
    await notify(order.accountId, `Demo order ${order.id} is now ${status.toLowerCase()}`, `/account/orders/${order.id}`);
    toast(`Order marked ${status.toLowerCase()}`);
  }, [cancelOrder, notify, put, toast]);

  // ---- Demo accounts. No passwords are asked for or stored. ----
  const signIn = useCallback((acc) => {
    setSession((s) => {
      const next = loadUser(acc.id);
      if (s.id === GUEST) {
        const g = s.data;
        const join = (a, b, k) => [...a, ...b.filter((x) => !a.some((y) => (k ? y[k] === x[k] : y === x)))];
        Object.assign(next, {
          cart: join(g.cart, next.cart, 'key'), later: join(next.later, g.later, 'key'), wishlist: join(g.wishlist, next.wishlist), compare: join(g.compare, next.compare).slice(0, 4),
          vehicles: join(g.vehicles, next.vehicles, 'id'), vehicleId: g.vehicleId || next.vehicleId, savedShops: join(next.savedShops, g.savedShops), recent: join(g.recent, next.recent),
        });
        db.save('user:' + GUEST, BLANK);
      }
      return { id: acc.id, data: next };
    });
    db.save('session', acc.id);
    setDialog(null);
  }, []);
  const register = useCallback((fields) => {
    const email = fields.email.trim().toLowerCase();
    if (accounts.some((a) => a.email === email)) throw Error('A demo account with this email already exists on this device. Sign in to it instead.');
    const acc = { ...fields, email, name: fields.name.trim(), id: db.newId('acc'), at: Date.now() };
    const list = [...accounts, acc];
    setAccounts(list); db.save('accounts', list);
    signIn(acc);
    return acc;
  }, [accounts, signIn]);
  const editAccount = useCallback((id, fields) => setAccounts((l) => { const list = l.map((a) => (a.id === id ? { ...a, ...fields } : a)); db.save('accounts', list); return list; }), []);
  const removeAccount = useCallback((id) => {
    setAccounts((l) => { const list = l.filter((a) => a.id !== id); db.save('accounts', list); return list; });
    try { localStorage.removeItem('sparefixer:user:' + id); } catch { /* storage is blocked */ }
  }, []);
  const signOut = useCallback(() => { db.save('session', GUEST); setSession({ id: GUEST, data: loadUser(GUEST) }); }, []);

  const setPlace = useCallback((p) => { setPlaceState(p); db.save('place', p); }, []);
  const setSettings = useCallback((s) => { setSettingsState(s); db.save('settings', s); }, []);

  const value = {
    ready, catalogue, ...shared, products, published, productById, shopById, visibleShops, edits, put, drop, notify,
    accounts, account, accountId, data, vehicle, update, ...actions, addToCart, lineOf, cancelOrder, moveOrder,
    signIn, register, signOut, editAccount, removeAccount, place, setPlace, settings, setSettings, theme, setTheme, toast, toasts, dialog, setDialog,
  };
  return <Store.Provider value={value}>{children}</Store.Provider>;
}
