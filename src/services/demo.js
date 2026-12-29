// The order desk for a copy of the site that has no server: orders stay in this browser, for cash on delivery only, and every page about one says so.
import { desk } from './desk.js';
import { load, local, newId, save } from './storage.js';

const sessions = () => load('checkouts', []);
let busy = Promise.resolve(); // one thing at a time, so pressing twice still makes one order
async function run(now, method, path, body) {
  // Right after loading a page the shops and parts are still on their way. Without them a part would look as if nobody sold it.
  while (!now()?.ready || now().catalogue.loading) await new Promise((r) => setTimeout(r, 40));
  return desk(demoDesk(now()), method, path, body);
}
export function demoDesk(s) {
  return {
    account: s.account, data: s.data, settings: s.settings, productById: s.productById, shopById: s.shopById, reviews: s.reviews, test: true, newId, notify(to, ...x) { const id = to === 'admin' ? s.accounts.find((a) => a.role === 'admin')?.id : to; return id && s.notify(id, ...x); }, put: s.put,
    orders: () => local.all('orders'), checkout: (id) => sessions().find((c) => c.id === id), keep(c) { save('checkouts', [c, ...sessions().filter((x) => x.id !== c.id)].slice(0, 10)); return c; },
    stock: (lines, sign) => Promise.all([...new Set(lines.map((l) => l.productId))].map((id) => { const { shop, ...p } = s.productById.get(id) || {}, n = lines.reduce((sum, l) => sum + (l.productId === id ? l.qty : 0), 0); return p.stock != null && p.sellerId && s.put('products', { ...p, stock: p.stock + sign * n }); })),
    photo: (id) => !!id, bought: (_id, gone) => s.update((d) => ({ cart: d.cart.filter((x) => !gone(x)) })),
  };
}
export const answer = (...ask) => (busy = busy.catch(() => {}).then(() => run(...ask)));
