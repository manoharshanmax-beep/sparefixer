// Parts that customers could not find. They ask here, every shop sees it without the customer's name and number, and answers with its price.
// An answer puts the part on sale at that shop, so the customer buys it like any other part and the price is checked by the server.
import { partKey, plain } from '../src/services/fitment.js';
import { isId, mobile, Refused } from './rules.js';

const DAY = 864e5, LIFE = 90, no = (text, status = 400) => { throw new Refused(text, status); }, cut = (v, n) => String(v ?? '').trim().slice(0, n);
const words = (v, n) => Object.fromEntries(Object.entries(plain(v) || {}).map(([k, x]) => [k, typeof x === 'number' ? x : cut(x, n)]));
export const wantName = (w) => [w.part, w.vehicle ? `${w.vehicle.make} ${w.vehicle.model} ${w.vehicle.year || ''}`.trim() : w.car].filter(Boolean).join(' for ');

// What each side may see. A shop gets no name, no number and no other shop's answer.
export function wantsFor(site, me) {
  const all = site.list('wants').sort((a, b) => b.at - a.at);
  if (me.role === 'admin') return all;
  if (me.role === 'customer') return all.filter((w) => w.account === me.id).map(({ account, ...w }) => ({ ...w, answers: w.answers.map(({ sellerId, ...a }) => a) }));
  return all.filter((w) => w.status !== 'closed' || w.answers.some((a) => a.sellerId === me.id)).map(({ account, name, phone, ...w }) => ({ ...w, answers: w.answers.filter((a) => a.sellerId === me.id) }));
}
const save = (site, w) => { site.write('wants', w); return w; };
export function wants(site, me, method, id, step, body) {
  if (!me) no('Sign in first', 401);
  if (method !== 'POST') no('Not found', 404);
  const answer = (w) => ({ want: wantsFor(site, me).find((x) => x.id === w.id) || null });
  if (!id) {
    const vehicle = body.vehicle?.model ? words(body.vehicle, 80) : null, qty = Math.round(+body.qty) || 1, pin = cut(body.pin, 6), photo = cut(body.photo, 40);
    const w = { id: site.newId('want'), at: Date.now(), status: 'open', account: me.id, name: cut(body.name || me.name, 80), phone: mobile(body.phone || me.phone), vehicle, car: vehicle ? '' : cut(body.car, 120), part: cut(body.part, 80), partNo: cut(body.partNo, 60), qty, photo, city: cut(body.city, 60), pin, note: cut(body.note, 500), answers: [] };
    if (w.part.length < 3) no('Enter the name of the part');
    if (vehicle && !(vehicle.type && vehicle.make)) no('Choose the vehicle again');
    if (!vehicle && w.car.length < 4) no('Choose your vehicle, or write its make, model and year');
    if (!(qty > 0 && qty < 100)) no('The quantity has to be between 1 and 99');
    if (w.city.length < 2 || !/^\d{6}$/.test(pin)) no('Enter your town and its 6-digit PIN code');
    if (photo && !site.one('SELECT photo FROM order_photos WHERE photo = ? AND account = ? AND order_id IS NULL', photo, me.id)) no('Add the photo again');
    if (site.one("SELECT COUNT(*) AS n FROM records WHERE store = 'wants'").n >= 2000) no('There are too many open requests right now. Please call us.', 429);
    site.limit('want ' + me.id, 10, 1440);
    site.once(() => { save(site, w); if (photo) site.sql.exec('UPDATE order_photos SET order_id = ? WHERE photo = ?', w.id, photo); });
    const text = `${wantName(w)}: a customer in ${w.city} looks for this`;
    site.tellAdmins(text, '/admin/requests');
    const shops = new Set(site.list('shops').filter((s) => !s.hidden && !s.closed).map((s) => s.sellerId));
    for (const a of site.all("SELECT id FROM accounts WHERE blocked = 0 AND role NOT IN ('customer', 'admin')")) if (shops.has(a.id)) site.tell(a.id, text, '/seller/requests');
    return answer(w);
  }
  const w = isId(id) && site.read('wants', id);
  if (!w || (me.role === 'customer' && w.account !== me.id)) no('That request no longer exists', 404);
  if (step === 'close') {
    if (me.role !== 'admin' && w.account !== me.id) no('Only the customer or the admin can close this', 403);
    return answer(save(site, { ...w, status: 'closed', closedAt: Date.now() }));
  }
  if (step !== 'answer') no('Not found', 404);
  if (me.role === 'customer') no('Only a shop can answer', 403);
  if (w.status === 'closed') no('This request is closed', 409);
  const shop = site.read('shops', cut(body.shopId, 80));
  if (!shop || (me.role !== 'admin' && shop.sellerId !== me.id)) no('Choose the shop that sells this part');
  const price = +body.price, stock = Math.round(+body.stock), days = body.days === '' || body.days == null ? null : Math.min(60, Math.max(0, Math.round(+body.days) || 0));
  if (!(price > 0)) no('Enter your price');
  if (!(stock >= 1)) no('Enter how many pieces you have');
  // The same number at this shop is updated. Otherwise it is added, for exactly the vehicle that was asked about.
  const had = site.list('products').find((p) => p.shopId === shop.id && partKey(p) === partKey(body)), v = w.vehicle, rule = v && { k: [v.type, v.make, v.model].join('|'), ...(v.year && { y0: +v.year, y1: +v.year }), ...(v.fuel && { fuel: v.fuel }), d: `Offered by ${shop.name} for this vehicle` };
  const fits = (p) => p.universal || !rule || p.rules.some((r) => r.k === rule.k && (!v.year || ((r.y0 || 0) <= v.year && (r.y1 || 9999) >= v.year)));
  const next = had ? { ...had, price, mrp: +body.mrp || had.mrp, stock, paused: false, rules: fits(had) ? had.rules : [...had.rules, rule] }
    : { name: cut(body.name || w.part, 120), brand: cut(body.brand, 80), partNo: cut(body.partNo, 60), oem: w.partNo && w.partNo !== cut(body.partNo, 60) ? w.partNo : '', cat: cut(body.cat, 40), sub: cut(body.sub, 60), kind: cut(body.kind, 20), price, mrp: +body.mrp || null, stock, rules: rule ? [rule] : [], photos: [], shopId: shop.id };
  const { item } = site.keep('products', had?.id || site.newId('sp'), { ...next, rev: undefined, sure: true }, me);
  const a = { id: site.newId('answer'), at: Date.now(), shopId: shop.id, sellerId: shop.sellerId, shop: shop.name, city: shop.city, phone: shop.phone, productId: item.id, name: item.name, brand: item.brand, partNo: item.partNo, kind: item.kind, price, days, note: cut(body.note, 300) };
  const done = save(site, { ...site.read('wants', id), status: 'answered', answers: [...w.answers.filter((x) => x.shopId !== shop.id), a] });
  site.tell(w.account, `${shop.name} has your ${w.part} for ₹${price}`, '/account/requests');
  return answer(done);
}
// Old requests close by themselves, and closed ones are deleted with their photo after the same time.
export function tidyWants(site) {
  for (const w of site.list('wants')) {
    if (w.status !== 'closed' && w.at < Date.now() - LIFE * DAY) save(site, { ...w, status: 'closed', closedAt: Date.now() });
    else if (w.status === 'closed' && w.closedAt < Date.now() - LIFE * DAY) { site.sql.exec("DELETE FROM records WHERE store = 'wants' AND id = ?", w.id); site.tidy(w); }
  }
}
