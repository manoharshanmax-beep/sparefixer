// The Sparefixer server: accounts, shops, products, photos, carts, orders, payments and the admin's edits.
// Cloudflare runs it for /api/... and keeps its data in one small SQLite database (a Durable Object).
import { DurableObject } from 'cloudflare:workers';
import { checkPassword, clean, cleanAccount, cleanAge, cleanMine, isId, mobile, Refused, visible } from './rules.js';
import { bill, deskFor, forShop, orders } from './orders.js';
import { look, payMode, signed, sweep } from './pay.js';
import { copy, putBack, putPhoto } from './backup.js';
import { email, message, sms, ways } from './codes.js';
import { problem } from './log.js';
import { checkMoney, lastCheck } from './money.js';
import { page, wordsOf } from './page.js';
import { keys, news, ring, turnOff, turnOn } from './push.js';
import { feeds, feedsDue, market, prices, remind, stamp } from './supply.js';
import { tidyWants, wants, wantsFor } from './wants.js';
import { canBuy } from '../src/services/fitment.js';
import { UNPAID } from '../src/services/orders.js';
import { pick } from '../src/services/random.js';
import { SETUP } from './setup.js';

const site = (env) => env.DATA.get(env.DATA.idFromName('site'), { locationHint: 'apac' });
export default {
  fetch: (request, env) => (new URL(request.url).pathname.startsWith('/api/') ? site(env).fetch(request) : page(request, env, (path) => site(env).words(path))),
  // Every night, see `triggers` in wrangler.jsonc.
  scheduled: (event, env) => site(env).nightly(),
};

const DAY = 864e5, COOKIE = '__Host-sparefixer', DEVICE = '__Host-sparefixer-device', LIFE = 3e5, WAIT = 3e4, TRIES = 3, bytes = (s) => new TextEncoder().encode(s);
const hex = (b) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');
const random = (n) => hex(crypto.getRandomValues(new Uint8Array(n)));
const sha = async (s) => hex(await crypto.subtle.digest('SHA-256', bytes(s)));
const same = (a, b) => a.length === b.length && crypto.subtle.timingSafeEqual(bytes(a), bytes(b));
// 100,000 rounds is the most Cloudflare allows.
async function scramble(password, salt = random(16)) {
  const key = await crypto.subtle.importKey('raw', bytes(password), 'PBKDF2', false, ['deriveBits']);
  return salt + '$' + hex(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: bytes(salt), iterations: 100000 }, key, 256));
}
// Phones and chats add a space at the end of a pasted password. New ones are kept without it, and one that was saved with it still opens the account.
const secret = (password) => { checkPassword(password); return scramble(password.trim()); };
// The same work is done without a hash, so the time it takes does not tell which emails exist.
async function fits(password, hash) {
  const p = String(password || '').slice(0, 200), [salt] = hash?.split('$') || []; let yes = false;
  for (const x of new Set([p, p.trim()])) if (same(await scramble(x, salt), hash || '')) yes = true;
  return yes;
}
const reply = (data, status = 200, headers = {}) => Response.json(data, { status, headers: { 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', ...headers } });
const cookie = (token, days, name = COOKIE) => ({ 'set-cookie': `${name}=${token}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=${days * 86400}` });
const address = (v) => String(v || '').trim().toLowerCase().slice(0, 120);
// Gmail does not look at dots: spare.fixer@gmail.com and sparefixer@gmail.com are one mailbox. Limits count per mailbox, or every other dot would be a new chance.
const mailbox = (mail) => (mail.endsWith('@gmail.com') ? mail.replaceAll('.', '') : mail);
const sent = (request, name) => request.headers.get('cookie')?.match(new RegExp(`${name}=([0-9a-f]{64})`))?.[1];
// What a photo really is, by its first bytes and not by what the browser says.
const isImage = (type, b) => { const at = (i, ...x) => x.every((v, n) => b[i + n] === v); return { 'image/jpeg': at(0, 0xff, 0xd8, 0xff), 'image/png': at(0, 0x89, 0x50, 0x4e, 0x47), 'image/webp': at(0, 0x52, 0x49, 0x46, 0x46) && at(8, 0x57, 0x45, 0x42, 0x50) }[type]; };
const CODE_ROLE = (r) => (['customer', 'admin'].includes(r) ? r : 'seller');
const PUBLIC = ({ id, name, email, phone, role, blocked, at, guess }) => ({ id, name, email, phone, role, blocked: !!blocked, at, ...(guess && { guess: true }) });

export class SiteData extends DurableObject {
  constructor(state, env) {
    super(state, env);
    this.sql = state.storage.sql; this.state = state;
    this.sql.exec(`
      CREATE TABLE IF NOT EXISTS accounts (id TEXT PRIMARY KEY, email TEXT UNIQUE, name TEXT, phone TEXT, role TEXT, hash TEXT, blocked INTEGER DEFAULT 0, at INTEGER);
      CREATE TABLE IF NOT EXISTS sessions (id TEXT PRIMARY KEY, account TEXT, until INTEGER);
      CREATE TABLE IF NOT EXISTS records (store TEXT, id TEXT, body TEXT, PRIMARY KEY (store, id));
      CREATE TABLE IF NOT EXISTS photos (id TEXT PRIMARY KEY, type TEXT, body BLOB, owner TEXT, at INTEGER);
      CREATE TABLE IF NOT EXISTS codes (id TEXT PRIMARY KEY, code TEXT, n INTEGER DEFAULT 0, until INTEGER);
      CREATE TABLE IF NOT EXISTS unproven (account TEXT PRIMARY KEY, device TEXT);
      CREATE TABLE IF NOT EXISTS tries (id TEXT PRIMARY KEY, n INTEGER, until INTEGER);
      CREATE TABLE IF NOT EXISTS log (n INTEGER PRIMARY KEY AUTOINCREMENT, at INTEGER, who TEXT, what TEXT);
      CREATE TABLE IF NOT EXISTS meta (k TEXT PRIMARY KEY, v TEXT);
      CREATE TABLE IF NOT EXISTS order_photos (photo TEXT PRIMARY KEY REFERENCES photos (id) ON DELETE CASCADE, kind TEXT NOT NULL, account TEXT NOT NULL, order_id TEXT, at INTEGER NOT NULL);
      CREATE INDEX IF NOT EXISTS order_photos_by_order ON order_photos (order_id);
      CREATE INDEX IF NOT EXISTS orders_by_account ON records (json_extract(body, '$.accountId')) WHERE store = 'orders';
      CREATE INDEX IF NOT EXISTS orders_by_status ON records (json_extract(body, '$.status')) WHERE store = 'orders';
      CREATE INDEX IF NOT EXISTS notices_by_reader ON records (json_extract(body, '$.to')) WHERE store = 'notices';
      CREATE INDEX IF NOT EXISTS accounts_by_phone ON accounts (phone);
      CREATE INDEX IF NOT EXISTS sessions_by_account ON sessions (account);`);
  }
  all(q, ...v) { return this.sql.exec(q, ...v).toArray(); }
  one(q, ...v) { return this.all(q, ...v)[0]; }
  list(store) { return this.all('SELECT body FROM records WHERE store = ?', store).map((r) => JSON.parse(r.body)); }
  read(store, id) { const r = this.one('SELECT body FROM records WHERE store = ? AND id = ?', store, id); return r && JSON.parse(r.body); }
  write(store, item) { this.sql.exec('INSERT OR REPLACE INTO records VALUES (?, ?, ?)', store, item.id, JSON.stringify(item)); }
  once(work) { return this.state.storage.transactionSync(work); }
  note(who, what) { this.sql.exec('INSERT INTO log (at, who, what) VALUES (?, ?, ?)', Date.now(), who, what); this.sql.exec('DELETE FROM log WHERE n <= (SELECT MAX(n) FROM log) - 2000'); }

  newId(prefix) { return `${prefix}-${random(6)}`; }
  ordersOf(account) { return this.all("SELECT body FROM records WHERE store = 'orders' AND json_extract(body, '$.accountId') = ?", account).map((r) => JSON.parse(r.body)); }
  tell(to, text, link) { this.sql.exec("DELETE FROM records WHERE store = 'notices' AND json_extract(body, '$.at') < ?", Date.now() - 90 * DAY); this.write('notices', { id: this.newId('note'), to, text, link, at: Date.now() }); this.bell(to); }
  // The devices are called a moment later, so an alert never holds up an order, and one that was taken back does not ring.
  bell(to) { if (!this.due?.size) { this.due = new Set(); setTimeout(() => { const people = [...this.due]; this.due.clear(); ring(this, people).catch(problem); }); } this.due.add(to); }
  tellAdmins(text, link) { for (const a of this.all("SELECT id FROM accounts WHERE role = 'admin'")) this.tell(a.id, text, link); }
  // Saves a part. Who waits for it, at this shop or at any other, gets a message once it can be bought.
  restock(old, item) {
    this.write('products', item);
    if (!canBuy(item) || (old && canBuy(old))) return;
    const same = (id) => id === item.id || (item.from && (id === item.from || this.read('products', id)?.from === item.from));
    for (const r of this.list('reports')) if (r.kind === 'back' && !r.told && same(r.ref)) { if (r.account) this.tell(r.account, `You can buy ${item.name} ${item.partNo} now`, `/product/part--${item.id}`); if (r.account) this.sql.exec("DELETE FROM records WHERE store = 'reports' AND id = ?", r.id); else this.write('reports', { ...r, told: true }); } // someone without an account is called by the admin
  }
  // Payments that never came and refunds on their way are looked at again later.
  async wake(ms) { const at = Date.now() + ms, next = await this.state.storage.getAlarm(); if (!next || next > at) await this.state.storage.setAlarm(at); }
  async alarm() { await sweep(this); await feedsDue(this); }
  async nightly() { tidyWants(this); remind(this); await feedsDue(this).catch(problem); try { await checkMoney(this); } catch (e) { problem(e); throw e; } }
  desk(me) { return deskFor(this, me); }
  words(path) { return wordsOf(this, path); }

  // Counts attempts, so passwords and the setup code cannot be guessed and reports cannot flood in.
  limit(id, max, minutes) {
    const now = Date.now(); this.sql.exec('DELETE FROM tries WHERE until < ?', now);
    const n = (this.one('SELECT n FROM tries WHERE id = ?', id)?.n || 0) + 1;
    if (n > max) throw new Refused(`Too many attempts. Wait ${minutes} minutes and try again.`, 429);
    this.sql.exec('INSERT INTO tries VALUES (?, 1, ?) ON CONFLICT (id) DO UPDATE SET n = n + 1', id, now + minutes * 6e4);
  }
  async who(request) {
    const token = sent(request, COOKIE);
    if (!token) return null;
    const s = this.one('SELECT * FROM sessions WHERE id = ? AND until > ?', await sha(token), Date.now()), a = s && this.one('SELECT * FROM accounts WHERE id = ? AND blocked = 0', s.account);
    return a ? { ...a, session: s.id } : null;
  }
  async enter(a, byCode) {
    const token = random(32), id = await sha(token), days = a.role === 'admin' ? 7 : 30;
    this.sql.exec('DELETE FROM sessions WHERE until < ?', Date.now());
    this.sql.exec('INSERT INTO sessions VALUES (?, ?, ?)', id, a.id, Date.now() + days * DAY);
    // Whoever just proved the phone is theirs may set a new password without the old one, for 15 minutes.
    if (byCode && a.role !== 'customer') this.sql.exec("INSERT OR REPLACE INTO codes VALUES (?, '', 0, ?)", 'password ' + id, Date.now() + 9e5);
    return reply({ me: PUBLIC(a) }, 200, cookie(token, days));
  }

  async fetch(request) {
    try { return await this.route(request); } catch (e) {
      if (e instanceof URIError) return reply({ error: 'Not found' }, 404); // an address with a broken % sign
      if (e instanceof Refused || e.status) return reply({ error: e.message, code: e.code, ...e.more }, e.status);
      problem(e); return reply({ error: 'Something went wrong on the server. Nothing was changed.' }, 500);
    }
  }
  async route(request) {
    const url = new URL(request.url), [, , area, a1, a2] = url.pathname.split('/').map(decodeURIComponent), go = `${request.method} ${area}`; this.host = url.hostname;
    const me = await this.who(request), ip = request.headers.get('cf-connecting-ip') || 'local';
    if (go === 'GET photos') return this.photo(a1, me);
    if (go === 'GET data') return this.data(me);
    if (go === 'GET bill') return new Response(bill(this, me, a1 || ''), { headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' } });
    // Razorpay's messages only say where to look. The answer is always asked from Razorpay itself.
    if (go === 'POST razorpay') {
      const text = await request.text(), secret = this.env.RAZORPAY_WEBHOOK_SECRET;
      if (!secret || !(await signed(secret, text, request.headers.get('x-razorpay-signature')))) throw new Refused('Wrong signature', 401);
      const { payload: p = {}, created_at: made } = JSON.parse(text), id = p.payment?.entity?.notes?.order || p.refund?.entity?.notes?.order, age = Date.now() / 1000 - made;
      // Razorpay tries again for 24 hours. Anything older, or without a time, is somebody repeating an old message. The answer is still 200, because Razorpay switches the messages off after too many errors.
      if (!(age < 25 * 3600 && age > -300)) return reply({ ignored: 'too old' });
      // Each message counts once: by its event number, and by its signed text, since the number itself is not signed.
      const seen = [request.headers.get('x-razorpay-event-id'), await sha(text)].filter(Boolean).map((x) => 'event ' + x.slice(0, 80)), is = seen.map(() => '?').join(', '), until = Date.now() + 2 * DAY;
      if (this.one(`SELECT id FROM tries WHERE id IN (${is}) AND until > ?`, ...seen, Date.now())) return reply({ ignored: 'seen before' });
      for (const x of seen) this.sql.exec('INSERT OR REPLACE INTO tries VALUES (?, 1, ?)', x, until);
      try { if (id && this.read('orders', id)) await look(this, id); } catch (e) { this.sql.exec(`DELETE FROM tries WHERE id IN (${is})`, ...seen); throw e; } // it did not count, so Razorpay may send it again
      return reply({});
    }
    if (request.method !== 'GET' && request.headers.get('origin') !== url.origin) throw new Refused('This request did not come from the Sparefixer site', 403);
    const admin = () => { if (me?.role !== 'admin') throw new Refused(me ? 'Only the admin can do this' : 'Sign in first', me ? 403 : 401); };
    if (go === 'POST photos') { if (!me) throw new Refused('Sign in first', 401); const kind = url.searchParams.get('for'); if (kind ? !['vehicle', 'part'].includes(kind) : me.role === 'customer') throw new Refused('A customer account cannot add photos here', 403); return this.addPhoto(request, me, kind); }
    if (go === 'GET log') { admin(); return reply({ log: this.all('SELECT at, who, what FROM log ORDER BY n DESC LIMIT 300') }); }

    if (go === 'GET backup') { admin(); return reply(copy(this)); }
    if (go === 'POST restore' && a1) { admin(); const { type, body } = await this.readPhoto(request); let of; try { of = JSON.parse(url.searchParams.get('of')); } catch { /* refused below */ } return reply({ photos: putPhoto(this, a1, of || {}, type, body) }); }
    const big = go === 'POST restore'; if (big) admin();

    const raw = await request.text();
    if (raw.length > (big ? 6e7 : 2e5)) throw new Refused('That is too much to save at once', 413);
    let body = {}; try { if (raw) body = JSON.parse(raw); } catch { throw new Refused('That record is not valid'); }
    if (!body || typeof body !== 'object') throw new Refused('That record is not valid');

    if (big) { const done = putBack(this, body); this.note(me.name, `put back ${done.records} records and ${done.accounts} accounts from a backup`); return reply(done); }
    if (go === 'POST setup') return this.setup(body, ip);
    if (go === 'POST login') return this.login(body, ip);
    if (go === 'POST forgot') return this.forgot(body, ip);
    if (go === 'POST proof') return this.proof(body, ip);
    if (go === 'POST reset') return this.reset(body, ip);
    if (go === 'POST code') return this.sendCode(body, ip);
    if (go === 'POST verify') return this.verify(body, ip, sent(request, DEVICE));
    if (go === 'POST reports') return this.report(body, ip, me);
    if (go === 'POST news') return reply({ news: await news(this, body.endpoint) });
    if (area === 'shop') return reply(await orders(this, me, request.method, url.pathname.slice(9) + url.search, body, ip));
    if (area === 'wants') return reply(wants(this, me, request.method, a1, a2, body));
    if (area === 'feeds') return reply(await feeds(this, me, request.method, a1, a2, body));
    if (go === 'PUT records' && a1 === 'notices') return this.notice(a2, body, me, ip);
    if (!me) throw new Refused('Sign in first', 401);
    if (go === 'POST push') { await turnOn(this, me, body.endpoint); return reply({}); }
    if (go === 'DELETE push') { await turnOff(this, me, body.endpoint); return reply({}); }
    if (go === 'POST logout') { this.sql.exec('DELETE FROM sessions WHERE id = ?', me.session); this.sql.exec("DELETE FROM records WHERE store = 'push' AND json_extract(body, '$.session') = ?", me.session); return reply({}, 200, cookie('', 0)); }
    if (go === 'POST password') {
      if (me.role === 'customer') throw new Refused('This account signs in with a code, not a password');
      this.limit('password ' + me.id, 10, 15); const hash = await secret(body.password);
      if (!this.one('DELETE FROM codes WHERE id = ? AND until > ? RETURNING id', 'password ' + me.session, Date.now()) && !(await fits(body.old, me.hash))) throw new Refused('Your current password is not right');
      this.setPassword(me, hash, 'in the settings of your account', me.session); this.note(me.name, 'changed their password'); return reply({});
    }
    if (go === 'POST recovery') return this.makeRecovery(body, me);
    if (go === 'PUT mine') { this.write('mine', { id: me.id, data: cleanMine(body) }); return reply({}); }
    if (go === 'PUT me') {
      // A customer's number is how they sign in, so only the name can change.
      const f = cleanAccount({ ...me, name: body.name, phone: body.phone, ...(me.role === 'customer' && { phone: me.phone, email: 'x@x.in', role: 'seller' }) }, me);
      this.freePhone(f.phone, me); this.sql.exec('UPDATE accounts SET name = ?, phone = ? WHERE id = ?', f.name, f.phone, me.id);
      if (me.role === 'customer') { const old = this.read('profiles', me.id); this.write('profiles', { id: me.id, age: body.age === undefined ? old?.age ?? null : cleanAge(body.age), profiled: body.profiled === true || !!old?.profiled }); }
      return reply({});
    }
    if (go === 'POST records' && a1 === 'products') return this.saveMany(body, me);
    if (area === 'records') return request.method === 'PUT' ? this.save(a1, a2, body, me) : request.method === 'DELETE' ? this.remove(a1, a2, me) : reply({ error: 'Not found' }, 404);
    if (go === 'GET prices') return reply(prices(this, me, a1));
    if (go === 'GET market') { admin(); return reply(await market(this, a1, url.searchParams.get('brand') || '')); }
    // Sends a code to the admin's own address or number, and says what the service answered. “Forgot password?” never does, because that would tell who has an account.
    if (go === 'POST trycode') { admin(); this.limit('trycode ' + me.id, 10, 60); const code = this.digits(); if (body.by === 'phone') { if (!ways(this.env).phone || !me.phone) throw new Refused('There is no key for it yet, or no mobile number in your account'); await message(this.env, me.phone, code); } else { if (!ways(this.env).email) throw new Refused('There is no key for it yet'); await email(this.env, me.email, 'Sparefixer: codes by email work', 'This is a test from your own settings. The number above opens nothing.', code); } return reply({}); }
    if (go === 'POST money') { admin(); return reply({ money: await checkMoney(this) }); }
    if (go === 'POST backup') { admin(); this.sql.exec("INSERT OR REPLACE INTO meta VALUES ('backup', ?)", String(Date.now())); this.note(me.name, 'downloaded a full backup'); return reply({}); }
    if (area === 'accounts') { admin(); return this.accounts(request.method, a1, body, me); }
    return reply({ error: 'Not found' }, 404);
  }

  // shortcut: sends every shop and product to every visitor, fetch them page by page once there are a few thousand
  async data(me) {
    const key = await this.setupKey(), boss = me?.role === 'admin', seen = visible({ shops: this.list('shops'), products: this.list('products') }, me), settings = this.read('settings', 'site') || null, works = me && me.role !== 'customer';
    return reply({ app: 'sparefixer', me: me && { ...this.read('profiles', me.id), ...PUBLIC(me), recovery: !!this.one('SELECT id FROM codes WHERE id = ?', 'recover ' + me.id), byCode: !!this.one('SELECT id FROM codes WHERE id = ? AND until > ?', 'password ' + me.session, Date.now()) }, setup: this.one("SELECT v FROM meta WHERE k = 'setup'")?.v !== key, sms: !!this.env.SMS_KEY, codes: ways(this.env), pay: payMode(this.env, settings?.open), ...seen, overrides: this.list('overrides'), settings, reviews: this.list('reviews').map(({ accountId, ...r }) => r),
      ...(me && { push: (await keys(this)).open, mine: this.read('mine', me.id)?.data || null, wants: wantsFor(this, me), notices: this.all("SELECT body FROM records WHERE store = 'notices' AND json_extract(body, '$.to') = ? ORDER BY json_extract(body, '$.at') DESC LIMIT 100", me.id).map((r) => JSON.parse(r.body)) }),
      ...(works && { orders: this.list('orders').filter((o) => o.status !== UNPAID && (boss || o.lines.some((l) => l.sellerId === me.id))).map((o) => forShop(o, me)) }),
      ...(boss && { money: lastCheck(this), backup: +this.one("SELECT v FROM meta WHERE k = 'backup'")?.v || 0, reports: this.list('reports'), riders: this.list('riders'), accounts: this.all('SELECT a.*, u.account IS NOT NULL AS guess FROM accounts a LEFT JOIN unproven u ON u.account = a.id ORDER BY a.at').map(PUBLIC) }) });
  }

  // ---- Accounts ----
  // The owner can start again with a code of his own: a Cloudflare secret named SETUP_CODE, 16 characters or more.
  async setupKey() { const own = this.env.SETUP_CODE?.trim().toUpperCase(); return own?.length >= 16 ? sha(own) : SETUP; }
  async setup(b, ip) {
    this.limit('setup ' + ip, 10, 60);
    const key = await this.setupKey();
    if (this.one("SELECT v FROM meta WHERE k = 'setup'")?.v === key) throw new Refused('The admin account already exists. Sign in instead.', 403);
    if (!same(await sha(String(b.code || '').trim().toUpperCase()), key)) throw new Refused('That setup code is not right', 403);
    const f = cleanAccount({ ...b, role: 'admin' }), hash = await secret(b.password), old = this.one('SELECT id FROM accounts WHERE email = ?', f.email), id = old?.id || 'acc-' + random(8);
    if (f.phone) this.sql.exec("UPDATE accounts SET phone = '' WHERE phone = ? AND role != 'customer'", f.phone);
    this.sql.exec('INSERT OR REPLACE INTO accounts VALUES (?, ?, ?, ?, ?, ?, 0, ?)', id, f.email, f.name, f.phone, 'admin', hash, Date.now());
    this.signOut(id); this.sql.exec("DELETE FROM codes WHERE id IN ('recover ' || ?, 'reset ' || ?)", id, id);
    this.sql.exec("INSERT OR REPLACE INTO meta VALUES ('setup', ?)", key); this.note(f.name, 'set up the admin account');
    return this.enter(this.one('SELECT * FROM accounts WHERE id = ?', id));
  }
  async login(b, ip) {
    const typed = address(b.email), a = this.find(typed), tries = `login ${ip} ${mailbox(typed)}`;
    this.limit('ip ' + ip, 40, 15); this.limit(tries, 6, 15);
    if (!(await fits(b.password, a?.hash))) throw new Refused('That email and password do not match', 401);
    if (a.blocked) throw new Refused('This account is blocked. Contact Sparefixer.', 403);
    this.sql.exec('DELETE FROM tries WHERE id = ?', tries);
    return this.enter(a);
  }
  find(mail) { return this.one('SELECT * FROM accounts WHERE email = ?', mail) || (mail.endsWith('@gmail.com') ? this.one("SELECT * FROM accounts WHERE email LIKE '%@gmail.com' AND replace(email, '.', '') = ?", mailbox(mail)) : undefined); }
  // ---- Codes of six digits ----
  digits() { return String(pick(1e6)).padStart(6, '0'); }
  // The last code of this person while it still counts. A new one keeps the count of wrong tries.
  lastCode(id) { return this.one('SELECT * FROM codes WHERE id = ? AND until > ? AND n < ?', id, Date.now(), TRIES); }
  clock(c) { const now = Date.now(); return { lasts: Math.round((c.until - now) / 1000), wait: Math.max(0, Math.ceil((WAIT - (now - (c.until - LIFE))) / 1000)), left: TRIES - c.n }; }
  async newCode(id, n = 0) {
    const code = this.digits(), salt = random(8);
    this.sql.exec('INSERT OR REPLACE INTO codes VALUES (?, ?, ?, ?)', id, `${salt}$${await sha(salt + code)}$`, n, Date.now() + LIFE);
    return code;
  }
  // Throws until the code is right, and then it is used up.
  async useCode(id, typed, over = 'Too many incorrect attempts. Please log in again.') {
    const now = Date.now(), locked = () => new Refused(over, 401, { code: 'locked', left: 0 });
    this.sql.exec('DELETE FROM codes WHERE until < ?', now - 36e5);
    // Counted before it is compared, so guesses sent at the same moment cannot slip past the limit.
    const c = this.one('UPDATE codes SET n = n + 1 WHERE id = ? AND until > ? AND n < ? RETURNING *', id, now, TRIES);
    if (!c) throw this.one('SELECT id FROM codes WHERE id = ? AND n >= ?', id, TRIES) ? locked() : new Refused('This OTP has expired. Press “Resend OTP” to get a new one.', 410, { code: 'expired' });
    const [salt, right, last] = c.code.split('$'), given = await sha(salt + String(typed || '').slice(0, 10));
    if (!same(given, right)) {
      // The same wrong code again is a repeat after a lost connection, not another try.
      const n = given === last ? this.one('UPDATE codes SET n = n - 1 WHERE id = ? RETURNING n', id).n : c.n, left = TRIES - n;
      this.sql.exec('UPDATE codes SET code = ? WHERE id = ? AND code = ?', `${salt}$${right}$${given}`, id, c.code);
      throw left > 0 ? new Refused(`Incorrect OTP. You have ${left} ${left === 1 ? 'attempt' : 'attempts'} remaining.`, 401, { code: 'wrong', left }) : locked();
    }
    if (!this.one('DELETE FROM codes WHERE id = ? RETURNING id', id)) throw new Refused('That code was already used. Ask for a new one.', 410, { code: 'expired' });
  }
  // ---- Forgot password ----
  // 1. A code goes to the email or the mobile number that the account already has. The answer is the same when nobody has it, and so is everything
  //    after it: that code exists too, but it is sent to nobody and opens nothing.
  owner(by, to) { return by === 'phone' ? this.one("SELECT * FROM accounts WHERE phone = ? AND role != 'customer'", to) : this.find(to); }
  reach(b) { const by = b.by === 'phone' ? 'phone' : 'email', to = by === 'phone' ? mobile(b.to) : address(b.to); return { by, to, id: `forgot ${by} ${mailbox(to)}` }; }
  async forgot(b, ip) {
    const { by, to, id } = this.reach(b), way = ways(this.env)[by];
    if (!way) throw new Refused('These codes are not switched on yet', 503);
    const old = this.lastCode(id); if (old && this.clock(old).wait) return reply(this.clock(old)); // it is still on its way
    this.limit('forgot ip ' + ip, 10, 60); this.limit(id, 4, 30); this.limit('day ' + id, 10, 1440);
    const code = await this.newCode(id, old?.n), a = this.owner(by, to);
    // Not waited for, or the time would tell that there is an account. What goes wrong is in the admin's Activity.
    if (a && !a.blocked) this.deliver(by, a, code).catch((e) => this.note('Sparefixer', `could not send a code by ${by === 'phone' ? way : 'email'}: ${e.more?.answer || e.message}`));
    return reply(this.clock(this.lastCode(id)));
  }
  // shortcut: 90 emails a day fit Resend's free plan (100), raise it together with the plan
  async deliver(by, a, code) {
    this.limit(`forgot today ${by}`, by === 'phone' ? 300 : 90, 1440);
    if (by === 'phone') return message(this.env, a.phone, code);
    return email(this.env, a.email, 'Your code for a new Sparefixer password', 'Type this code on Sparefixer to choose a new password. It works once, for 5 minutes. Nobody from Sparefixer will ask you for it. If you did not ask for a new password, do nothing: your password stays as it is.', code);
  }
  // 2. The code, or the recovery code that was made earlier, is changed for a pass of ten minutes that can only set a new password.
  async proof(b, ip) {
    this.limit('verify ' + ip, 60, 15); let a;
    if (b.by === 'recovery') {
      const mail = address(b.to); this.limit('recover ' + ip, 10, 60); this.limit('recover ' + mailbox(mail), 10, 60);
      a = this.find(mail); const kept = a && this.one('SELECT code FROM codes WHERE id = ?', 'recover ' + a.id)?.code, [salt, right] = (kept || '$').split('$');
      if (!same(await sha(salt + String(b.code || '').toUpperCase().replace(/[^A-Z0-9]/g, '')), right)) throw new Refused('That email and recovery code do not match', 401);
    } else {
      const { by, to, id } = this.reach(b); await this.useCode(id, b.code, 'Too many incorrect attempts. Ask for a new code.');
      a = this.owner(by, to); if (!a) throw new Refused('This OTP has expired. Press “Resend OTP” to get a new one.', 410, { code: 'expired' });
    }
    if (a.blocked) throw new Refused('This account is blocked. Contact Sparefixer.', 403);
    const pass = random(32); this.sql.exec('INSERT OR REPLACE INTO codes VALUES (?, ?, 0, ?)', 'reset ' + a.id, await sha(pass), Date.now() + 6e5);
    return reply({ pass, email: a.email });
  }
  // 3. The new password. Everybody is signed out, and the recovery code is used up.
  async reset(b, ip) {
    this.limit('verify ' + ip, 60, 15);
    const hash = await secret(b.password), id = this.one("DELETE FROM codes WHERE id LIKE 'reset %' AND code = ? AND until > ? RETURNING id", await sha(String(b.pass || '')), Date.now())?.id.slice(6), a = id && this.one('SELECT * FROM accounts WHERE id = ?', id);
    if (!a) throw new Refused('That took too long. Start again with a new code.', 410, { code: 'expired' });
    this.setPassword(a, hash, 'with “Forgot password?”'); this.note(a.name, 'set a new password with “Forgot password?”');
    this.sql.exec("DELETE FROM tries WHERE id LIKE 'login %' AND substr(id, -length(?)) = ?", ' ' + mailbox(a.email), ' ' + mailbox(a.email)); // the wrong guesses from before
    return reply({ email: a.email });
  }
  async makeRecovery(b, me) {
    if (me.role === 'customer') throw new Refused('This account signs in with a code, not a password');
    this.limit('password ' + me.id, 10, 15);
    if (!(await fits(b.password, me.hash))) throw new Refused('Your current password is not right');
    const code = [...crypto.getRandomValues(new Uint8Array(20))].map((x) => 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[x & 31]).join(''), salt = random(8);
    this.sql.exec('INSERT OR REPLACE INTO codes VALUES (?, ?, 0, ?)', 'recover ' + me.id, `${salt}$${await sha(salt + code)}`, Date.now() + 36500 * DAY);
    this.note(me.name, 'made a new recovery code'); return reply({ code: code.match(/.{5}/g).join('-') });
  }
  // ---- Sign-in with a code by SMS ----
  // A customer's number counts as theirs once a code by SMS proved it.
  byPhone(role, phone) { return this.one(`SELECT * FROM accounts WHERE phone = ? AND ${role === 'seller' ? "role NOT IN ('customer', 'admin')" : 'role = ? AND id NOT IN (SELECT account FROM unproven)'}`, phone, ...(role === 'seller' ? [] : [role])); }
  typed(phone, device) { return device && this.one('SELECT a.* FROM accounts a JOIN unproven u ON u.account = a.id WHERE a.phone = ? AND u.device = ?', phone, device); }
  freePhone(phone, me) {
    if (phone && me?.role !== 'customer' && this.one("SELECT id FROM accounts WHERE phone = ? AND role != 'customer' AND id != ?", phone, me?.id || '')) throw new Refused('Another account already uses this mobile number');
  }
  // One sign-in has three tries. Asking for a new code or loading the page again keeps the count, and only a new sign-in after the third starts over.
  // Until SMS is switched on a customer's code is shown on their own screen. Such an account opens only on the device it was made on.
  // shortcut: limits per number, per visitor and per day protect the SMS balance, add Cloudflare Turnstile if bots still use it up
  async sendCode(b, ip) {
    const bySms = !!this.env.SMS_KEY, role = CODE_ROLE(b.role), phone = mobile(b.phone), id = role + phone;
    if (!bySms && role !== 'customer') throw new Refused('Sign-in by SMS is not switched on yet', 503);
    const a = bySms && this.byPhone(role, phone), old = this.lastCode(id);
    if (bySms && old && this.clock(old).wait) return reply(this.clock(old)); // the last code is still on its way
    this.limit('sms ip ' + ip, bySms ? 10 : 30, 60); this.limit('sms ' + phone, bySms ? 4 : 10, 30);
    if (bySms && role !== 'customer' && !a) throw new Refused(role === 'admin' ? 'This is not the admin’s registered mobile number.' : 'No shop account uses this number. Contact Sparefixer to get one.', 404);
    if (a?.blocked) throw new Refused('This account is blocked. Contact Sparefixer.', 403);
    // Few codes a day for one account, so nobody can keep guessing at it. The password still works.
    if (bySms) { this.limit(`sms day ${role} ${phone}`, role === 'admin' ? 5 : 10, 1440); this.limit('sms today', 300, 1440); }
    const code = await this.newCode(id, old?.n);
    if (bySms) try { await sms(this.env, phone, code); } catch {
      if (old) this.sql.exec('INSERT OR REPLACE INTO codes VALUES (?, ?, ?, ?)', id, old.code, old.n, old.until); else this.sql.exec('DELETE FROM codes WHERE id = ?', id);
      throw new Refused('The SMS could not be sent. Try again in a minute.', 502);
    }
    return reply({ lasts: LIFE / 1000, wait: WAIT / 1000, left: TRIES - (old?.n || 0), ...(!bySms && { shown: code }) });
  }
  async verify(b, ip, token) {
    this.limit('verify ' + ip, 60, 15);
    const bySms = !!this.env.SMS_KEY, role = CODE_ROLE(b.role), phone = mobile(b.phone), now = Date.now();
    await this.useCode(role + phone, b.code);
    const key = token || random(32), device = await sha(key);
    let a = bySms ? this.byPhone(role, phone) : this.typed(phone, device);
    // The number is proven now, so what was ordered on this device before belongs to it.
    if (bySms && !a && role === 'customer' && (a = this.typed(phone, device))) this.sql.exec('DELETE FROM unproven WHERE account = ?', a.id);
    if (!a && role === 'customer') {
      const name = 'Customer ' + phone.slice(-4), me = 'acc-' + random(8);
      this.sql.exec("INSERT INTO accounts VALUES (?, NULL, ?, ?, 'customer', NULL, 0, ?)", me, name, phone, now); this.note(name, 'joined as a customer');
      if (!bySms) this.sql.exec('INSERT INTO unproven VALUES (?, ?)', me, device);
      a = this.one('SELECT * FROM accounts WHERE id = ?', me);
    }
    if (!a || a.blocked) throw new Refused('This account cannot sign in. Contact Sparefixer.', 403);
    if (role === 'admin') this.note(a.name, 'signed in as admin with a code by SMS');
    const r = await this.enter(a, true);
    if (!bySms && !token) r.headers.append('set-cookie', cookie(key, 400, DEVICE)['set-cookie']);
    return r;
  }
  // Signed out everywhere, or everywhere else, which also stops the alerts there.
  signOut(id, keep = '') { this.sql.exec('DELETE FROM sessions WHERE account = ? AND id != ?', id, keep); this.sql.exec("DELETE FROM records WHERE store = 'push' AND json_extract(body, '$.account') = ? AND json_extract(body, '$.session') != ?", id, keep); }
  // The only place that changes the password of an account, apart from setup() with its code. Nothing else does, and no start or update of the site. `keep` is the session that stays, when the owner changed it with the old one. Otherwise a recovery code made before ends too.
  // The owner is told, so a change never comes as a surprise.
  setPassword(a, hash, how, keep) {
    this.sql.exec('UPDATE accounts SET hash = ? WHERE id = ?', hash, a.id); this.signOut(a.id, keep); this.sql.exec('DELETE FROM codes WHERE id = ?', 'reset ' + a.id);
    if (!keep) { this.sql.exec('DELETE FROM codes WHERE id = ?', 'recover ' + a.id); this.tell(a.id, `Your password was changed ${how}`, a.role === 'admin' ? '/admin/settings' : '/seller/settings'); }
    if (ways(this.env).email) email(this.env, a.email, 'Your Sparefixer password was changed', `It was changed ${how}, on ${new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'long', timeStyle: 'short' })}. If that was not you, open sparefixer.com now and press “Forgot password?”.`).catch(() => {});
  }
  async accounts(method, id, b, me) {
    const old = id && this.one('SELECT * FROM accounts WHERE id = ?', id);
    if (id && !old) throw new Refused('That account no longer exists', 404);
    if (method === 'GET' && old) return reply({ account: PUBLIC(old), addresses: (this.read('mine', id)?.data?.addresses || []).filter((a) => !a.once), sessions: this.one('SELECT COUNT(*) AS n FROM sessions WHERE account = ? AND until > ?', id, Date.now()).n });
    if (method === 'DELETE' && old) {
      if (id === me.id) throw new Refused('You cannot delete your own account');
      // Its shops stay, and move to the admin.
      for (const s of ['shops', 'products']) for (const x of this.list(s)) if (x.sellerId === id) this.write(s, { ...x, sellerId: me.id });
      this.signOut(id); this.sql.exec('DELETE FROM accounts WHERE id = ?', id); this.sql.exec("DELETE FROM records WHERE store IN ('profiles', 'mine') AND id = ?", id); this.sql.exec('DELETE FROM unproven WHERE account = ?', id); this.sql.exec("DELETE FROM codes WHERE id IN ('recover ' || ?, 'reset ' || ?)", id, id); this.note(me.name, `deleted the account of ${old.name}`); return reply({});
    }
    if (method !== 'POST' && !(method === 'PUT' && old)) return reply({ error: 'Not found' }, 404);
    // A customer's number is how they sign in, so the admin can correct the name and close or open the account, and nothing else.
    if (old?.role === 'customer') {
      const name = cleanAccount({ name: b.name, email: 'x@x.in', role: 'seller' }, old).name, blocked = b.blocked === true;
      this.sql.exec('UPDATE accounts SET name = ?, blocked = ? WHERE id = ?', name, +blocked, id);
      if (blocked) this.signOut(id);
      this.note(me.name, `${blocked && !old.blocked ? 'blocked' : !blocked && old.blocked ? 'unblocked' : 'edited'} the account of ${name}`);
      return reply({ account: PUBLIC(this.one('SELECT * FROM accounts WHERE id = ?', id)) });
    }
    const f = cleanAccount(b, old), blocked = b.blocked === true; this.freePhone(f.phone, old);
    if (old?.id === me.id && (f.role !== 'admin' || blocked)) throw new Refused('You cannot block yourself or stop being the admin');
    if (this.one('SELECT id FROM accounts WHERE email = ? AND id != ?', f.email, id || '')) throw new Refused('Another account already uses this email');
    // The admin's own password changes only with the old one or with “Forgot password?”, never by a form that a browser may fill in.
    if (b.password && old?.id === me.id) throw new Refused('Change your own password under Website settings');
    const hash = b.password ? await secret(b.password) : null, key = old?.id || 'acc-' + random(8);
    if (old) this.sql.exec('UPDATE accounts SET email = ?, name = ?, phone = ?, role = ?, blocked = ? WHERE id = ?', f.email, f.name, f.phone, f.role, +blocked, key);
    else this.sql.exec('INSERT INTO accounts VALUES (?, ?, ?, ?, ?, ?, 0, ?)', key, f.email, f.name, f.phone, f.role, hash, Date.now());
    if (old && hash) this.setPassword(old, hash, 'by Sparefixer');
    if (blocked) this.signOut(key);
    this.note(me.name, old ? `${blocked && !old.blocked ? 'blocked' : !blocked && old.blocked ? 'unblocked' : hash ? 'set a new password for' : 'edited'} the account of ${f.name}` : `added an account for ${f.name}`);
    return reply({ account: PUBLIC(this.one('SELECT * FROM accounts WHERE id = ?', key)) });
  }

  // ---- Shops, products, the admin's edits and settings ----
  save(store, id, body, me) {
    const { item, old } = this.keep(store, id, body, me), name = item.name || item.vehicle?.m || item.fields?.name || id;
    this.note(me.name, store === 'settings' ? 'changed the website settings' : item.place ? `removed the map listing ${name}` : store === 'overrides' ? `edited the catalogue: ${name}` : `${old ? (item.hidden !== !!old.hidden ? (item.hidden ? 'hid' : 'showed') : 'edited') : 'added'} the ${{ shops: 'shop', riders: 'delivery boy' }[store] || 'part'} ${name}`);
    return reply({ item });
  }
  // A whole price list at once. A part that cannot be saved is named and does not stop the others.
  saveMany({ items }, me) {
    const saved = [], bad = [];
    for (const x of (Array.isArray(items) ? items : []).slice(0, 300)) try { saved.push(this.keep('products', String(x?.id || ''), x || {}, me).item); } catch (e) { if (!(e instanceof Refused)) throw e; bad.push({ id: x?.id, error: e.message, ...e.more }); }
    if (saved.length) this.note(me.name, `saved prices and stock of ${saved.length} part${saved.length > 1 ? 's' : ''}`);
    return reply({ saved, bad });
  }
  keep(store, id, body, me) {
    if (store === 'reports') throw new Refused('Nothing is saved there', 404);
    const old = this.read(store, id), item = clean(store, id, body, me, old, store === 'products' && this.read('shops', body.shopId)), rev = old?.rev || 0;
    // `rev` is the version that was opened. A change made by someone else in the meantime is not written over unseen. Without it (an import) nothing is compared.
    if (old && body.rev != null && body.rev !== rev) throw new Refused(`${item.name || 'This'} was changed after you opened it, so nothing was saved yet. Save again to keep your version, or reload the page to see the other one.`, 409, { code: 'changed', rev });
    item.rev = rev + 1;
    if (store === 'shops' && !this.one('SELECT id FROM accounts WHERE id = ?', item.sellerId)) item.sellerId = me.id;
    // `was` is the stock the shop saw. When it only changed something else, what was sold in the meantime stays sold.
    if (store === 'products' && old && body.was !== undefined && item.stock === body.was) item.stock = old.stock;
    if (store === 'products') { stamp(this, old, item, body.sure === true); this.restock(old, item); } else this.write(store, item);
    if (old) this.tidy(old);
    if (store === 'shops' && old && old.sellerId !== item.sellerId) for (const p of this.list('products')) if (p.shopId === id) this.write('products', { ...p, sellerId: item.sellerId });
    return { item, old };
  }
  remove(store, id, me) {
    const old = this.read(store, id);
    if (!old) return reply({});
    if (me.role !== 'admin' && !(['shops', 'products'].includes(store) && old.sellerId === me.id)) throw new Refused('This belongs to another account', 403);
    this.sql.exec('DELETE FROM records WHERE store = ? AND id = ?', store, id);
    if (store === 'products') this.sql.exec("DELETE FROM records WHERE store = 'prices' AND id = ?", id);
    this.tidy(old);
    if (store === 'shops') for (const p of this.list('products')) if (p.shopId === id) { this.sql.exec("DELETE FROM records WHERE store IN ('products', 'prices') AND id = ?", p.id); this.tidy(p); }
    if (store === 'shops') this.sql.exec("DELETE FROM records WHERE store = 'feeds' AND json_extract(body, '$.shopId') = ?", id);
    this.note(me.name, store === 'reports' ? `closed a report about ${old.label}` : old.place ? `put back the map listing ${old.name}` : `deleted ${old.name || old.vehicle?.m || old.fields?.name || id}`);
    return reply({});
  }
  // A message on the site. Its reader marks it as read, the admin and an owner can write one, and a visitor can ask a shop for a visit.
  notice(id, b, me, ip) {
    const old = this.read('notices', id);
    if (old) { if (old.to !== me?.id) throw new Refused('This belongs to another account', 403); const item = { ...old, read: b.read === true }; this.write('notices', item); return reply({ item }); }
    const own = me && (me.role === 'admin' || b.to === me.id), shop = this.list('shops').some((s) => s.sellerId === b.to && !s.hidden);
    if (!isId(id) || !(own || shop)) throw new Refused('That message has no reader', 404);
    if (!own) this.limit('visit ' + ip, 5, 60);
    const item = { id, to: String(b.to), text: (own ? '' : 'Visit request ') + String(b.text || '').replace(/^Visit request /, '').slice(0, 400), link: own && /^\/[\w/-]*$/.test(b.link) ? b.link : '/seller', at: Date.now() };
    this.write('notices', item); this.bell(item.to); return reply({ item });
  }
  // Any visitor can report a part or a shop, or ask about one. The admin reads and closes these.
  report(b, ip, me) {
    const back = b.kind === 'back';
    this.limit((back ? 'wait ' : 'report ') + ip, back ? 30 : 5, 60);
    const cut = (v, n) => String(v || '').trim().slice(0, n), item = { id: 'report-' + random(8), kind: ['shop', 'back', 'support'].includes(b.kind) ? b.kind : 'product', ...(me && { account: me.id }), ref: cut(b.ref, 80), label: cut(b.label, 200), reason: cut(b.reason, 80), text: cut(b.text, 1000), by: cut(b.by, 80) || 'A visitor', at: Date.now() };
    if (!isId(item.ref) || !item.text) throw new Refused('Tell us what is wrong');
    if (this.one("SELECT COUNT(*) AS n FROM records WHERE store = 'reports'").n >= 500) throw new Refused('Reports are full right now. Please call or email us.', 429);
    if (back) {
      const waits = this.list('reports').filter((r) => r.kind === 'back' && !r.told && r.ref === item.ref), mine = me && waits.find((r) => r.account === me.id), p = this.read('products', item.ref);
      if (mine) return reply({ item: mine }); // pressed again
      if (p && !waits.length) this.tell(p.sellerId, `A customer waits for ${p.name} ${p.partNo}. Add ${p.price > 0 ? 'stock' : 'a price and stock'}, and it can be bought at once.`, `/seller/products/${p.id}`);
    }
    if (item.kind === 'support') this.tellAdmins(`${item.reason} from ${item.by}`, '/admin/reports');
    this.write('reports', item); return reply({ item });
  }

  // ---- Photos ----
  // Deletes the photos of an old record that nothing uses any more.
  // shortcut: a photo uploaded in a form that is never saved stays, clear those by age if the free 1 GB fills up
  tidy(old) { for (const id of JSON.stringify(old).match(/web-[0-9a-f]{24}/g) || []) this.sql.exec('DELETE FROM photos WHERE id = ? AND NOT EXISTS (SELECT 1 FROM records WHERE instr(body, ?))', id, id); }
  async readPhoto(request) {
    const type = request.headers.get('content-type'), body = await request.arrayBuffer();
    if (!['image/webp', 'image/jpeg', 'image/png'].includes(type)) throw new Refused('Choose a JPG, PNG or WebP photo');
    if (!body.byteLength) throw new Refused('That photo is empty');
    if (body.byteLength > 1.5e6) throw new Refused('That photo is too big', 413);
    if (!isImage(type, new Uint8Array(body, 0, Math.min(12, body.byteLength)))) throw new Refused('That file is not a photo');
    return { type, body };
  }
  // `kind` is 'vehicle' or 'part' for a photo that belongs to an order. Those are private, see photo().
  async addPhoto(request, me, kind) {
    this.limit('photo ' + me.id, kind ? 60 : 300, 60);
    const { type, body } = await this.readPhoto(request), id = 'web-' + random(12), at = Date.now();
    this.once(() => {
      this.sql.exec('INSERT INTO photos VALUES (?, ?, ?, ?, ?)', id, type, body, me.id, at);
      if (kind) this.sql.exec('INSERT INTO order_photos VALUES (?, ?, ?, NULL, ?)', id, kind, me.id, at);
      // Photos of orders that were never placed go after three days.
      this.sql.exec('DELETE FROM photos WHERE id IN (SELECT photo FROM order_photos WHERE order_id IS NULL AND at < ?)', at - 3 * DAY);
      this.sql.exec('DELETE FROM order_photos WHERE order_id IS NULL AND at < ?', at - 3 * DAY);
    });
    return reply({ id });
  }
  // A photo of an order is for the customer, the shop that sells that part, and the admin. Every other photo is on public pages.
  photo(id, me) {
    const p = this.one('SELECT p.type, p.body, o.photo, o.account, o.order_id FROM photos p LEFT JOIN order_photos o ON o.photo = p.id WHERE p.id = ?', id || '');
    const sells = () => p.order_id && (p.order_id.startsWith('want-') ? me.role !== 'customer' : this.read('orders', p.order_id)?.lines.some((l) => l.sellerId === me.id && Object.values(l.photos || {}).includes(id)));
    if (!p || (p.photo && !(me && (me.role === 'admin' || me.id === p.account || sells())))) return reply({ error: 'Not found' }, 404);
    return new Response(p.body, { headers: { 'content-type': p.type, 'cache-control': p.photo ? 'private, no-store' : 'public, max-age=31536000, immutable', 'x-content-type-options': 'nosniff', 'content-security-policy': "default-src 'none'; sandbox" } });
  }
}
