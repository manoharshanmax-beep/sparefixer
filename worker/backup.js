// A full copy of the database for the admin, and putting back what is missing from one.
// Passwords, sign-ins, codes and the devices that get alerts are never in the copy: after a rebuild the admin gives each shop account a new password.
// Putting back only adds. What is on the site now is never changed or removed, so an old copy cannot undo a newer order.
import { isId, Refused, ROLES } from './rules.js';

const PHOTO = 'SELECT p.id, p.type, p.owner, p.at, o.kind, o.account, o.order_id FROM photos p LEFT JOIN order_photos o ON o.photo = p.id';
const text = (v) => v == null || typeof v === 'string', number = (v) => Number.isFinite(v);

// The photos are only listed here. The browser fetches them one by one, so the server never holds them all at once.
export const copy = (site) => ({
  app: 'sparefixer', full: 1, at: Date.now(),
  accounts: site.all('SELECT id, email, name, phone, role, blocked, at FROM accounts'), unproven: site.all('SELECT account, device FROM unproven'),
  records: site.all("SELECT store, id, body FROM records WHERE store != 'push'"), log: site.all('SELECT at, who, what FROM log ORDER BY n'), photos: site.all(PHOTO + ' ORDER BY p.at'),
});

// One photo, together with whose it is, so the photo of an order is private from its first moment.
export function putPhoto(site, id, x, type, body) {
  if (!/^web-[0-9a-f]{24}$/.test(id) || !isId(x.owner || '') || !number(x.at) || (x.kind && !(['vehicle', 'part'].includes(x.kind) && isId(x.account || '') && text(x.order_id)))) throw new Refused('This photo is not from a Sparefixer backup');
  return site.once(() => {
    if (site.one('SELECT id FROM photos WHERE id = ?', id)) return 0;
    site.sql.exec('INSERT INTO photos VALUES (?, ?, ?, ?, ?)', id, type, body, x.owner, x.at);
    if (x.kind) site.sql.exec('INSERT INTO order_photos VALUES (?, ?, ?, ?, ?)', id, x.kind, x.account, x.order_id, x.at);
    return 1;
  });
}

export function putBack(site, given) {
  if (given.app !== 'sparefixer' || given.full !== 1 || !['accounts', 'records', 'unproven'].every((k) => Array.isArray(given[k]))) throw new Refused('This is not a full Sparefixer backup');
  // Someone may have an account again under a new id, like the admin after a rebuild. Everything in the copy then belongs to that account.
  const typed = new Set(given.unproven.map((u) => u?.account)), renamed = [];
  for (const a of given.accounts) {
    if (!a || !isId(a.id || '') || ![...ROLES, 'customer'].includes(a.role) || !text(a.name) || !text(a.email) || !text(a.phone) || !number(a.at)) throw new Refused('An account in this backup is not valid. Nothing was changed.');
    const now = a.role === 'customer' ? !typed.has(a.id) && site.byPhone('customer', a.phone) : site.one('SELECT id FROM accounts WHERE email = ?', a.email);
    if (now && now.id !== a.id) renamed.push([a.id, now.id]);
  }
  const words = JSON.stringify([given.accounts, given.unproven, given.records]), [accounts, unproven, records] = JSON.parse(renamed.reduce((s, [from, to]) => s.replaceAll(from, to), words));
  for (const r of records) { let body; try { body = JSON.parse(r.body); } catch { /* refused below */ } if (!isId(r?.id || '') || !/^[a-z]{3,20}$/.test(r.store) || !body || typeof body !== 'object') throw new Refused('A record in this backup is not valid. Nothing was changed.'); }
  return site.once(() => {
    const count = (table) => site.one(`SELECT COUNT(*) AS n FROM ${table}`).n, before = [count('accounts'), count('records')];
    for (const a of accounts) site.sql.exec('INSERT OR IGNORE INTO accounts VALUES (?, ?, ?, ?, ?, ?, ?, ?)', a.id, a.email, a.name, a.phone, a.role, a.role === 'customer' ? null : '', a.blocked ? 1 : 0, a.at);
    for (const u of unproven) if (isId(u?.account || '') && text(u.device)) site.sql.exec('INSERT OR IGNORE INTO unproven VALUES (?, ?)', u.account, u.device);
    for (const r of records) site.sql.exec('INSERT OR IGNORE INTO records VALUES (?, ?, ?)', r.store, r.id, r.body);
    for (const [from, to] of renamed) { site.sql.exec('UPDATE photos SET owner = ? WHERE owner = ?', to, from); site.sql.exec('UPDATE order_photos SET account = ? WHERE account = ?', to, from); }
    return { accounts: count('accounts') - before[0], records: count('records') - before[1] };
  });
}
