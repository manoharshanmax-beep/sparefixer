// Prices: when each one was last confirmed and by whom, its history, the price lists that shops and suppliers keep on the internet,
// and looking a part number up at India SKU Register. Nothing here makes up a price: what a source does not say stays as it was.
import { parseCsv } from '../src/services/csv.js';
import { normPart, partKey } from '../src/services/fitment.js';
import { STALE_DAYS } from '../src/services/prices.js';
import { problem } from './log.js';
import { Refused } from './rules.js';

const DAY = 864e5, HOUR = 36e5, EVERY = [6, 12, 24], KEPT = 60, BIG = 3e6, ROWS = 20000, no = (text, status = 400, more) => { throw new Refused(text, status, more); };

// ---- Every price has a date and a source ----
// `sure` is the shop saying that the price it already had is still right. `from` is 'shop', or the id of the price list that said it.
export function stamp(site, old, item, sure, from = 'shop') {
  const now = Date.now(), same = !!old && (old.price ?? null) === (item.price ?? null) && (old.mrp ?? null) === (item.mrp ?? null), keep = same && !sure;
  if (item.price > 0) { item.priceAt = keep ? old.priceAt || old.at : now; item.priceFrom = keep ? old.priceFrom || 'shop' : from; }
  if (same || !(item.price > 0 || old?.price > 0)) return;
  const list = site.read('prices', item.id)?.list || (old?.price > 0 ? [{ at: old.priceAt || old.at, price: old.price, mrp: old.mrp ?? null, by: old.priceFrom || 'shop' }] : []);
  site.write('prices', { id: item.id, sellerId: item.sellerId, name: `${item.brand} ${item.name}`, partNo: item.partNo, list: [...list, { at: now, price: item.price ?? null, mrp: item.mrp ?? null, by: from }].slice(-KEPT) });
}
// The history of one part, or the newest changes of all parts. The admin sees everything, a shop only its own.
export function prices(site, me, id) {
  const mine = (h) => h && (me.role === 'admin' || (me.role !== 'customer' && site.read('products', h.id)?.sellerId === me.id));
  if (id) { const h = site.read('prices', id); return { list: mine(h) ? h.list : [] }; }
  return { changes: site.list('prices').filter(mine).flatMap(({ list, ...h }) => list.map((x, i) => ({ id: h.id, name: h.name, partNo: h.partNo, was: list[i - 1]?.price ?? null, ...x })).reverse()).sort((a, b) => b.at - a.at).slice(0, 200) };
}

// A shop that types its prices in by hand hears once when some of them have not been confirmed for 30 days.
export function remind(site) {
  const due = new Map();
  for (const p of site.list('products')) { const old = Date.now() - (p.priceAt || p.at) - STALE_DAYS * DAY; if (p.price > 0 && !p.paused && old >= 0 && old < DAY) due.set(p.sellerId, (due.get(p.sellerId) || 0) + 1); }
  for (const [seller, n] of due) site.tell(seller, `${n} of your prices ${n > 1 ? 'are' : 'is'} 30 days old. Check and confirm them.`, '/seller/inventory');
}

// ---- Price lists on the internet ----
const letters = (s) => String(s).toLowerCase().replace(/[^a-z]/g, '');
const NAMES = { partNo: ['partno', 'partnumber', 'partcode', 'itemcode', 'sku', 'code'], brand: ['brand', 'maker', 'make', 'manufacturer'], price: ['price', 'sellingprice', 'saleprice', 'rate'], mrp: ['mrp', 'listprice'], stock: ['stock', 'qty', 'quantity', 'available', 'instock'] };
const field = (row, k) => { const key = Object.keys(row).find((x) => NAMES[k].includes(letters(x))); return key === undefined ? '' : row[key]; };
const amount = (v, whole) => { if (v === '' || v == null) return null; const n = Number(String(v).replace(/[₹,\s]|^Rs\.?/gi, '')); return (whole ? Number.isInteger(n) && n >= 0 && n < 1e6 : n > 0 && n < 1e7) ? n : NaN; };
export function readList(text) {
  let rows;
  if (/^\s*[[{]/.test(text)) { try { const d = JSON.parse(text); rows = Array.isArray(d) ? d : Object.values(d).filter(Array.isArray).sort((a, b) => b.length - a.length)[0]; } catch { no('The list is not valid JSON'); } } else if (/^\s*</.test(text)) no('The address answers with a web page, not with a CSV or JSON list'); else rows = parseCsv(text);
  if (!rows?.length) no('The list has no rows');
  if (rows.length > ROWS) no(`The list has more than ${ROWS.toLocaleString('en-IN')} rows`);
  if (!rows.some((r) => r && typeof r === 'object' && field(r, 'partNo'))) no('The list has no column for the part number');
  return rows.filter((r) => r && typeof r === 'object').map((r) => ({ partNo: String(field(r, 'partNo') ?? '').trim(), brand: String(field(r, 'brand') ?? '').trim(), price: amount(field(r, 'price')), mrp: amount(field(r, 'mrp')), stock: amount(field(r, 'stock'), true) }));
}
// Only a public https address. Asked again for every redirect, so a list cannot lead anywhere else.
export function publicUrl(v, own) {
  let u; try { u = new URL(String(v || '').trim()); } catch { no('Enter the full address of the list, starting with https://'); }
  if (u.protocol !== 'https:' || u.username || u.password || u.port || u.href.length > 600) no('The address must start with https:// and hold no password');
  if (!/^(?=.{4,253}$)([a-z0-9-]+\.)+[a-z]{2,}$/i.test(u.hostname) || /\.(local|internal|localhost|test|invalid)$/i.test(u.hostname) || u.hostname === own) no('That address is not a public website');
  return u;
}
async function load(feed, key, own) {
  let u = publicUrl(feed.url, own); const first = u.hostname, stop = AbortSignal.timeout(25000);
  for (let n = 0; n < 4; n++) {
    const r = await fetch(u.href, { redirect: 'manual', signal: stop, headers: { accept: 'text/csv, application/json', 'user-agent': 'Sparefixer price list reader (+https://sparefixer.com)', ...(key && u.hostname === first && { authorization: `Bearer ${key}` }), ...(feed.etag && { 'if-none-match': feed.etag }) } });
    if ([301, 302, 303, 307, 308].includes(r.status)) { u = publicUrl(new URL(r.headers.get('location') || '', u).href, own); continue; }
    if (r.status === 304) return { same: true };
    if (!r.ok) no(r.status === 401 || r.status === 403 ? `The supplier refused the request (${r.status}). Check the key.` : r.status === 429 ? 'The supplier allows fewer requests (429)' : `The supplier answered with an error (${r.status})`, 502, { wait: Math.min(DAY, (+r.headers.get('retry-after') || 0) * 1000) });
    const parts = [], reader = r.body?.getReader(); let size = 0;
    for (;;) { const { done, value } = reader ? await reader.read() : { done: true }; if (done) break; if ((size += value.length) > BIG) { reader.cancel(); no('The list is larger than 3 MB'); } parts.push(value); }
    return { text: await new Blob(parts).text(), etag: r.headers.get('etag') || '' };
  }
  no('The address redirects too often');
}
// Sets the prices and stock of the parts this shop already sells. A price that doubled or halved, or is above the MRP beside it, waits for a person.
function apply(site, feed, rows) {
  const own = new Map(), run = { changed: 0, same: 0, bad: 0, unknown: 0, strange: [], names: [] };
  for (const p of site.list('products')) if (p.shopId === feed.shopId) { for (const k of [partKey(p), normPart(p.partNo)]) own.set(k, own.has(k) && own.get(k)?.id !== p.id ? null : p); }
  site.once(() => {
    for (const r of rows) {
      const p = r.partNo && own.get(r.brand ? partKey(r) : normPart(r.partNo));
      if (!p) { if (run.unknown++ < 20) run.names.push([r.brand, r.partNo].filter(Boolean).join(' ').slice(0, 60)); continue; }
      const price = r.price ?? p.price ?? null, mrp = r.mrp ?? p.mrp ?? null;
      if ([r.price, r.mrp, r.stock].some(Number.isNaN) || (r.price > 0 && r.mrp > 0 && r.price > r.mrp)) { run.bad++; if (run.strange.length < 20) run.strange.push({ partNo: p.partNo, was: p.price ?? null, says: r.price || null, why: r.price > r.mrp ? 'above the MRP' : 'not a number' }); continue; }
      if (p.price > 0 && r.price > 0 && (r.price > p.price * 2 || r.price < p.price / 2)) { run.bad++; if (run.strange.length < 20) run.strange.push({ partNo: p.partNo, was: p.price, says: r.price, why: 'too big a change' }); continue; }
      const now = site.read('products', p.id), item = { ...now, price, mrp, stock: r.stock ?? now.stock }, moved = item.price !== now.price || item.mrp !== now.mrp || item.stock !== now.stock;
      if (r.price > 0) stamp(site, now, item, true, feed.id);
      if (moved) { item.rev = (now.rev || 0) + 1; run.changed++; } else run.same++;
      site.restock(now, item);
    }
  });
  return run;
}
const keyName = (id) => 'FEED_KEY_' + id.slice(5).replace(/[^a-z0-9]/gi, '').toUpperCase(), shown = (site, f) => { const { etag, ...x } = f; return { ...x, key: keyName(f.id), keySet: !!site.env[keyName(f.id)] }; };
// Reads one list now. A failure is written down and tried again after 15 minutes, 1 hour and 4 hours. After ten in a row it stops and says so.
export async function runFeed(site, id, by = 'timer') {
  const running = (site.running ||= new Set()), feed = site.read('feeds', id);
  if (!feed) no('That price list no longer exists', 404);
  if (running.has(id)) no('This list is being read right now', 409);
  running.add(id); const at = Date.now(); let run, etag = feed.etag, wait = 0;
  try {
    const r = await load(feed, site.env[keyName(id)], site.host);
    if (r.same) { run = { changed: 0, same: 0, bad: 0, unknown: 0, strange: [], names: [], unchanged: true }; site.once(() => { for (const p of site.list('products')) if (p.shopId === feed.shopId && p.priceFrom === id) { site.write('products', { ...p, priceAt: at }); run.same++; } }); } else { run = apply(site, feed, readList(r.text)); etag = run.bad ? '' : r.etag; }
  } catch (e) { if (!(e instanceof Refused)) problem('Price list', id, e.message); run = { error: e instanceof Refused ? e.message : e.name === 'TimeoutError' ? 'The supplier did not answer within 25 seconds' : 'The supplier could not be reached' }; wait = e.more?.wait || 0; } finally { running.delete(id); }
  const now = site.read('feeds', id); if (!now) return null; // deleted in the meantime
  const fails = run.error ? (now.fails || 0) + 1 : 0, stop = fails >= 10, next = stop || !now.on ? null : Date.now() + (run.error ? Math.max(wait, Math.min(now.every * HOUR, [0.25, 1, 4][fails - 1] * HOUR || 24 * HOUR)) : now.every * HOUR);
  const saved = { ...now, etag, fails, next, ...(stop && { on: false }), ...(!run.error && { okAt: at }), runs: [{ at, by, ms: Date.now() - at, ...run }, ...(now.runs || [])].slice(0, 20) };
  site.write('feeds', saved); if (next) await site.wake(next - Date.now());
  if (fails === 3 || stop) { const text = `The price list “${now.name}” ${stop ? 'was switched off after 10 failed tries' : 'could not be read 3 times'}: ${run.error}`; site.tellAdmins(text, '/admin/suppliers'); const owner = site.read('shops', now.shopId)?.sellerId; if (owner && site.one("SELECT id FROM accounts WHERE id = ? AND role != 'admin'", owner)) site.tell(owner, text, '/seller/feeds'); }
  return shown(site, saved);
}
export async function feedsDue(site) {
  for (const f of site.list('feeds')) if (f.on && f.next) { if (f.next <= Date.now() + 1000) await runFeed(site, f.id).catch(problem); else await site.wake(f.next - Date.now()); }
}
export async function feeds(site, me, method, id, step, body) {
  if (!me || me.role === 'customer') no('Only a shop can do this', me ? 403 : 401);
  const boss = me.role === 'admin', shopOf = (f) => site.read('shops', f.shopId), mine = (f) => boss || shopOf(f)?.sellerId === me.id;
  if (method === 'GET') return { feeds: site.list('feeds').filter(mine).map((f) => shown(site, f)) };
  const old = site.read('feeds', id);
  // Small letters and digits only, so two lists can never share the name of one key.
  if (!/^feed-[0-9a-z]{4,12}$/.test(id || '') || (method !== 'PUT' && !old)) no('That price list no longer exists', 404);
  if (old && !mine(old)) no('This belongs to another account', 403);
  if (method === 'POST' && step === 'run') { site.limit('feed ' + id, 6, 60); return { feed: await runFeed(site, id, me.name) }; }
  if (method === 'DELETE') { site.sql.exec("DELETE FROM records WHERE store = 'feeds' AND id = ?", id); site.note(me.name, `deleted the price list ${old.name}`); return {}; }
  if (method !== 'PUT') no('Not found', 404);
  const f = { id, name: String(body.name || '').trim().slice(0, 80), shopId: String(body.shopId || ''), url: publicUrl(body.url, site.host).href, every: EVERY.includes(body.every) ? body.every : 24, on: body.on === true };
  if (!shopOf(f) || !mine(f)) no('Choose the shop this list is for');
  if (f.name.length < 2) no('Enter a name for this list');
  if (!old && site.list('feeds').length >= 50) no('There are 50 price lists already. Delete one first.');
  const moved = old && old.url !== f.url;
  // The key of a list goes only where the admin has sent it.
  if (moved && !boss && site.env[keyName(id)] && new URL(old.url).hostname !== new URL(f.url).hostname) no('A key is saved for this list. Ask Sparefixer to change its address.', 403);
  const item = { at: Date.now(), runs: [], fails: 0, etag: '', okAt: null, ...old, ...f, ...(moved && { etag: '' }), ...(f.on && !old?.on && { fails: 0 }), next: f.on ? (old?.on && !moved && old.next) || Date.now() + 5000 : null };
  site.write('feeds', item); if (item.next) await site.wake(item.next - Date.now());
  site.note(me.name, `${old ? 'changed' : 'added'} the price list ${f.name}`);
  return { feed: shown(site, item) };
}

// ---- India SKU Register: what other sellers ask for a part number ----
// A paid service (₹0.50 for each answer), so only the admin asks, at most 100 times a day, and the same question again within a day costs nothing.
// Not tested against the real service yet: that needs a key. The answer is shown as it came and never becomes a price on the site by itself.
const ISR = 'https://indiaskuregister.com/api/v1/', clip = (v, deep = 0) => (deep > 4 ? '…' : Array.isArray(v) ? v.slice(0, 40).map((x) => clip(x, deep + 1)) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).slice(0, 40).map(([k, x]) => [k, clip(x, deep + 1)])) : typeof v === 'string' ? v.slice(0, 500) : v);
export async function market(site, partNo, brand) {
  const key = site.env.ISR_API_KEY, seen = () => site.read('market', 'isr') || { id: 'isr', calls: 0, okAt: null, failAt: null, error: '' };
  if (!partNo) { const { calls, okAt, failAt, error } = seen(); return { isr: { set: !!key, calls, okAt, failAt, error } }; }
  if (!key) no('No key for India SKU Register is set yet. Add ISR_API_KEY in Cloudflare.', 503, { code: 'no_key' });
  const code = normPart(partNo), id = `pn-${code}-${normPart(brand)}`.slice(0, 78), had = site.read('market', id);
  if (code.length < 3) no('Enter the whole part number');
  if (had?.at > Date.now() - DAY) return { ...had, cached: true };
  site.limit('market', 100, 1440);
  const note = (x) => { const s = seen(); site.write('market', { ...s, calls: s.calls + 1, ...x }); }, fail = (text, status = 502) => { note({ failAt: Date.now(), error: text }); no(text, status); };
  const r = await fetch(`${ISR}part-number/${encodeURIComponent(String(partNo).trim())}${brand ? '?brand=' + encodeURIComponent(brand) : ''}`, { headers: { authorization: `Bearer ${key}`, accept: 'application/json' }, signal: AbortSignal.timeout(15000) }).catch(() => null);
  if (!r) fail('India SKU Register is not answering. Try again in a minute.');
  if (r.status === 401 || r.status === 403) fail('India SKU Register refused the key'); if (r.status === 402) fail('The credit at India SKU Register is used up'); if (r.status === 429) fail('India SKU Register asks to wait. Try again later.', 429);
  const data = r.status === 404 ? null : r.ok ? await r.json().catch(() => fail('India SKU Register sent an answer we cannot read')) : fail(`India SKU Register answered with an error (${r.status})`);
  const item = { id, at: Date.now(), partNo: String(partNo).trim(), brand: brand || '', data: clip(data) };
  site.sql.exec("DELETE FROM records WHERE store = 'market' AND id != 'isr' AND json_extract(body, '$.at') < ?", Date.now() - 7 * DAY);
  site.write('market', item); note({ okAt: item.at, error: '' }); return item;
}
