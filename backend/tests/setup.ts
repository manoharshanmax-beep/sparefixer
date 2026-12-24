// Starts everything the tests need: a fresh database with the real catalogue, Supabase's own small login and storage server
// (@supabase/lite), and stand-ins for Razorpay, Resend, the SMS service and the route service. Nothing leaves this computer.
import { createHmac, randomUUID } from 'node:crypto';
import { mkdtempSync, readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after } from 'node:test';
import pg from 'pg';
import { SignJWT } from 'jose';
import { GoTrueClient } from '@supabase/auth-js';
import { listen, readBody, startSupabase, type Mail } from '../local/supabase.ts';

const ADMIN_DB = process.env.TEST_DATABASE_URL || 'postgres://postgres@localhost:5433/postgres';
const dbName = 'sparefixer_test_' + process.pid, dbUrl = new URL(ADMIN_DB); dbUrl.pathname = '/' + dbName;
const root = new pg.Client(ADMIN_DB);
await root.connect();
await root.query(`drop database if exists ${dbName} with (force)`);
await root.query(`create database ${dbName}`);
await root.query(`alter database ${dbName} set search_path = "$user", public, extensions`);
const plain = new pg.Client(dbUrl.href);
await plain.connect();
await plain.query(readFileSync(new URL('../local/plain-postgres.sql', import.meta.url), 'utf8'));
// On Supabase the server's database user owns the tables but is no superuser. The tests use such a user too.
await plain.query(`create schema if not exists extensions; create extension if not exists postgis with schema extensions; create extension if not exists pg_trgm with schema extensions; create extension if not exists btree_gist with schema extensions;
  do $$ begin if not exists (select 1 from pg_roles where rolname = 'sparefixer_owner') then create role sparefixer_owner login; end if; end $$;
  alter database ${dbName} owner to sparefixer_owner; alter schema public owner to sparefixer_owner; grant usage on schema extensions, auth to sparefixer_owner, anon, authenticated; grant anon, authenticated, service_role to sparefixer_owner; alter default privileges for role sparefixer_owner in schema public grant all on tables to anon, authenticated, service_role`);
await plain.end();
dbUrl.username = 'sparefixer_owner';

// ---- Supabase ----
export const mails: Mail[] = [];
const JWT_SECRET = 'test-secret-with-at-least-thirty-two-characters', SECRET_KEY = 'sb_secret_test_key_for_the_tests_only';
const files = mkdtempSync(join(tmpdir(), 'sf-files-'));
const supabase = await startSupabase({ siteUrl: 'http://localhost:5173', keys: { jwt: JWT_SECRET, secret: SECRET_KEY, publishable: 'sb_publishable_test_key_for_the_tests' }, onMail: (m) => mails.push(m) }), supabaseUrl = supabase.url;

// ---- Razorpay, Resend, SMS, routes ----
export const sent = { mail: [] as any[], sms: [] as any[] };
export const razorpay = { orders: new Map<string, any>(), payments: new Map<string, any>(), refunds: new Map<string, any>(), calls: [] as string[], down: false, refundFails: 0 };
const KEY_SECRET = 'razorpay-test-secret', HOOK_SECRET = 'razorpay-webhook-secret';
const others = createServer(async (req, res) => {
  const text = String(await readBody(req)), data = text && /^[[{]/.test(text) ? JSON.parse(text) : {}, path = req.url!, json = (code: number, x: unknown) => res.writeHead(code, { 'content-type': 'application/json' }).end(JSON.stringify(x));
  if (path === '/emails') { sent.mail.push(data); return json(200, { id: 'mail' }); }
  if (path === '/otp/send') { sent.sms.push(data); return json(201, {}); }
  if (path.startsWith('/route/')) return json(200, { routes: [{ distance: 1234, duration: 300, geometry: { coordinates: [[78.1, 9.9], [78.2, 9.95]] } }] });
  razorpay.calls.push(`${req.method} ${path}`);
  if (razorpay.down) return json(503, { error: { description: 'down' } });
  if (path === '/v1/methods') return req.headers.authorization === 'Basic ' + Buffer.from('rzp_test_key:').toString('base64') ? json(200, { entity: 'methods', upi: true, card: true, netbanking: { HDFC: 'HDFC Bank' }, wallet: { mobikwik: true, payzapp: false }, emi: false, paylater: [] }) : json(401, {});
  if (req.headers.authorization !== 'Basic ' + Buffer.from(`rzp_test_key:${KEY_SECRET}`).toString('base64')) return json(401, { error: { description: 'Authentication failed' } });
  let m;
  if (path === '/v1/orders') { const o = { id: 'order_' + randomUUID().slice(0, 12), status: 'created', ...data }; razorpay.orders.set(o.id, o); return json(200, o); }
  if ((m = path.match(/^\/v1\/orders\/(\w[\w-]*)\/payments$/))) return json(200, { items: [...razorpay.payments.values()].filter((p) => p.order_id === m![1]) });
  if ((m = path.match(/^\/v1\/payments\/([\w-]+)$/))) return razorpay.payments.has(m[1]) ? json(200, razorpay.payments.get(m[1])) : json(400, { error: { description: 'no such payment' } });
  if ((m = path.match(/^\/v1\/payments\/([\w-]+)\/capture$/))) { const p = razorpay.payments.get(m[1]); p.status = 'captured'; return json(200, p); }
  if ((m = path.match(/^\/v1\/payments\/([\w-]+)\/refund$/))) {
    if (razorpay.refundFails-- > 0) return json(500, { error: { description: 'Try later' } });
    const key = String(req.headers['x-refund-idempotency']), had = razorpay.refunds.get(key);
    if (had) return json(200, had);
    const r = { id: 'rfnd_' + randomUUID().slice(0, 12), payment_id: m[1], status: 'processed', ...data }; razorpay.refunds.set(key, r); return json(200, r);
  }
  json(404, {});
});
const othersUrl = `http://127.0.0.1:${await listen(others)}`;
// A customer pays in Razorpay's window. Returns what the window hands back to the website.
export function payIn(orderId: string, over: any = {}) {
  const o = razorpay.orders.get(orderId), p = { id: 'pay_' + randomUUID().slice(0, 12), order_id: orderId, amount: o.amount, currency: 'INR', status: 'captured', method: 'upi', ...over };
  razorpay.payments.set(p.id, p);
  return { razorpay_order_id: orderId, razorpay_payment_id: p.id, razorpay_signature: createHmac('sha256', KEY_SECRET).update(`${orderId}|${p.id}`).digest('hex') };
}
export async function razorpayTells(event: string, payload: any, id = 'evt_' + randomUUID(), secret = HOOK_SECRET) {
  const raw = JSON.stringify({ event, payload });
  return (await fetch(api.url + '/hooks/razorpay', { method: 'POST', headers: { 'content-type': 'application/json', 'x-razorpay-event-id': id, 'x-razorpay-signature': createHmac('sha256', secret).update(raw).digest('hex') }, body: raw })).status;
}

// ---- The API itself ----
export const SMS_SECRET = 'v1,whsec_' + Buffer.from('a-test-secret-for-the-sms-hook-32').toString('base64');
Object.assign(process.env, { NODE_ENV: 'test', DATABASE_URL: dbUrl.href, APP_SECRET: 'test-app-secret-with-at-least-32-characters', SUPABASE_URL: supabaseUrl, SUPABASE_SECRET_KEY: SECRET_KEY, SUPABASE_JWT_SECRET: JWT_SECRET, SITE_URL: 'http://localhost:5173', STORAGE: process.env.TEST_STORAGE || 'supabase', LOCAL_FILES: files,
  RAZORPAY_KEY_ID: 'rzp_test_key', RAZORPAY_KEY_SECRET: KEY_SECRET, RAZORPAY_WEBHOOK_SECRET: HOOK_SECRET, RAZORPAY_API_URL: othersUrl, RESEND_API_KEY: 're_test', RESEND_API_URL: othersUrl, STARTMESSAGING_API_KEY: 'sms_test', STARTMESSAGING_API_URL: othersUrl, SMS_HOOK_SECRET: SMS_SECRET, OSRM_URL: othersUrl });
const { migrate } = await import('../src/migrate.ts'), { seed } = await import('../src/seed.ts'), { makeApp } = await import('../src/app.ts'), { startLive } = await import('../src/services/live.ts'), { makeBuckets } = await import('../src/services/files.ts');
await migrate(() => {}); await seed(() => {});
await makeBuckets();
export const { pool, one, all } = await import('../src/db.ts');
export const { runJob } = await import('../src/jobs/index.ts');
const server = createServer(makeApp()), stopLive = await startLive(server), port = await listen(server);
export const api = { url: `http://127.0.0.1:${port}/v1`, live: `ws://127.0.0.1:${port}/v1/live`, root: `http://127.0.0.1:${port}` };
after(async () => { await stopLive(); server.close(); supabase.close(); others.close(); await pool.end(); await new Promise((r) => setTimeout(r, 100)); await root.query(`drop database if exists ${dbName} with (force)`); await root.end(); });

// ---- People ----
export interface Answer { status: number; data: any; headers: Headers }
export async function call(method: string, path: string, data?: unknown, token = ''): Promise<Answer> {
  const raw = data instanceof Uint8Array;
  const r = await fetch(api.url + path, { method, headers: { ...(token && { authorization: `Bearer ${token}` }), ...(data !== undefined && { 'content-type': raw ? 'application/octet-stream' : 'application/json' }) }, body: raw ? (data as any) : data === undefined ? undefined : JSON.stringify(data) });
  const type = r.headers.get('content-type') || '';
  return { status: r.status, data: type.includes('json') ? await r.json() : Buffer.from(await r.arrayBuffer()), headers: r.headers };
}
export const newAuth = () => { const kept = new Map<string, string>(); return new GoTrueClient({ url: supabaseUrl + '/auth/v1', headers: { apikey: 'sb_publishable_test_key_for_the_tests' }, storage: { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v), removeItem: (k: string) => void kept.delete(k) }, autoRefreshToken: false, persistSession: true }); };
export class Person {
  token = ''; auth = newAuth(); id = '';
  constructor(public email: string, public name: string) {}
  get = (path: string) => call('GET', path, undefined, this.token);
  post = (path: string, data: unknown = {}) => call('POST', path, data, this.token);
  put = (path: string, data: unknown = {}) => call('PUT', path, data, this.token);
  patch = (path: string, data: unknown = {}) => call('PATCH', path, data, this.token);
  del = (path: string, data?: unknown) => call('DELETE', path, data, this.token);
  // Fails the test with the server's words when something does not work.
  async ok(method: string, path: string, data?: unknown) { const r = await call(method, path, data, this.token); if (r.status !== 200) throw Error(`${method} ${path}: ${r.status} ${JSON.stringify(r.data).slice(0, 400)}`); return r.data; }
}
const PASSWORD = 'correct horse battery';
export async function newPerson(name: string): Promise<Person> {
  const p = new Person(`${name.toLowerCase().replace(/\W+/g, '.')}.${randomUUID().slice(0, 6)}@example.com`, name);
  const up = await p.auth.signUp({ email: p.email, password: PASSWORD, options: { data: { name } } });
  if (up.error) throw up.error;
  const code = mails.findLast((m) => m.to === p.email)?.text?.match(/\b\d{6}\b/)?.[0];
  const ok = await p.auth.verifyOtp({ email: p.email, token: code!, type: 'signup' });
  if (ok.error) throw ok.error;
  p.token = ok.data.session!.access_token; p.id = ok.data.user!.id;
  await p.ok('GET', '/me');
  return p;
}
export { PASSWORD };
// A phone sign-in. The small login server has no SMS, so the token Supabase would give is signed here with the same secret.
export async function phonePerson(phone: string, id = randomUUID()): Promise<Person> { const p = new Person('', 'Customer ' + phone.slice(-4)); p.id = id; p.token = await new SignJWT({ phone: '91' + phone, role: 'authenticated', user_metadata: {} }).setProtectedHeader({ alg: 'HS256' }).setSubject(id).setIssuer(supabaseUrl + '/auth/v1').setAudience('authenticated').setIssuedAt().setExpirationTime('1h').sign(new TextEncoder().encode(JWT_SECRET)); return p; }
export async function newAdmin(name: string, permissions?: string[]) { const p = await newPerson(name); await pool.query('insert into user_roles (user_id, role, permissions) values ($1, $2, $3)', [p.id, permissions ? 'admin' : 'super_admin', permissions || []]); return p; }

// ---- Shops and stock ----
export const MADURAI = { lat: 9.9252, lng: 78.1198 };
export const move = (p: { lat: number; lng: number }, northKm: number) => ({ lat: p.lat + northKm / 111.195, lng: p.lng });
export const shopData = (name: string, point = MADURAI, more: object = {}) => ({ name, owner: 'Owner', kinds: ['parts'], phone: '9876543210', opens: '09:00', closes: '20:00', days: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'], address: '12 West Masi Street', city: 'Madurai', state: 'Tamil Nadu', pin: '625001', point, ...more });
export async function openShop(owner: Person, admin: Person, name: string, point = MADURAI, more: object = {}) { const s = await owner.ok('POST', '/seller/shops', shopData(name, point, more)); await admin.ok('POST', `/admin/shops/${s.id}/review`, { status: 'approved' }); return s; }
export const SWIFT = { type: 'car', make: 'Maruti Suzuki', model: 'Swift', year: 2022, gen: 'Swift [2021-2024]', fuel: 'Petrol', engine: '1.2L', trans: 'MT', variant: '' };
export const BRAKE_PADS = (await one(`select p.ref from products p join product_compatibility c on c.product_id = p.id join vehicle_models m on m.id = c.model_id where m.name = 'Swift' and p.name ilike '%brake pad%' and c.fuel = '' and c.year_from is null limit 1`))?.ref || (await one(`select ref from products where part_no = 'VKAD 5903 N'`))!.ref;
export const address = { name: 'Asha', phone: '98765 43211', line: '4 Kamarajar Salai', city: 'Madurai', state: 'Tamil Nadu', pin: '625009' };
export async function customerWithAddress(name: string) { const p = await newPerson(name), a = await p.ok('POST', '/me/addresses', address); return { p, addressId: a.id as string }; }
export const key = () => randomUUID();
export async function socket(token = '') {
  const s = new WebSocket(api.live), got: any[] = [];
  s.onmessage = (e) => got.push(JSON.parse(String(e.data)));
  await new Promise((ok, no) => { s.onopen = ok; s.onerror = no; });
  if (token) { s.send(JSON.stringify({ token })); await until(() => got.some((m) => m.kind === 'ready')); }
  return { got, close: () => s.close(), has: (kind: string, id?: string) => until(() => got.some((m) => m.kind === kind && (!id || m.id === id))) };
}
export async function until(test: () => unknown, ms = 4000) { const end = Date.now() + ms; while (Date.now() < end) { if (await test()) return true; await new Promise((r) => setTimeout(r, 25)); } return false; }
export const settle = () => new Promise((r) => setTimeout(r, 250));
export const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
