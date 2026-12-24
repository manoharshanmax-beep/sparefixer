// The whole marketplace on this computer, without any account elsewhere: `npm run local` in the project folder.
// Everything is kept in backend/.local. Delete that folder to begin again. Never use this for the real website.
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';
import { PGlite } from '@electric-sql/pglite';
import { btree_gist } from '@electric-sql/pglite/contrib/btree_gist';
import { pg_trgm } from '@electric-sql/pglite/contrib/pg_trgm';
import { postgis } from '@electric-sql/pglite-postgis';
import { PGLiteSocketServer } from '@electric-sql/pglite-socket';
import { GoTrueClient } from '@supabase/auth-js';
import { listen, startSupabase } from './supabase.ts';

const [major, minor] = process.versions.node.split('.').map(Number);
if (major < 22 || (major === 22 && minor < 13)) { console.error(`This needs Node.js 22.13 or newer. You have ${process.versions.node}. Get it from https://nodejs.org`); process.exit(1); }
const root = fileURLToPath(new URL('../../', import.meta.url)), home = fileURLToPath(new URL('../.local/', import.meta.url)), SITE = 'http://localhost:5173', API = 'http://localhost:4000';
mkdirSync(home, { recursive: true });
const kept = <T,>(name: string, make: () => T): T => { if (!existsSync(home + name)) writeFileSync(home + name, JSON.stringify(make(), null, 2)); return JSON.parse(readFileSync(home + name, 'utf8')); };
const word = () => randomBytes(24).toString('hex'), keys = kept('keys.json', () => ({ jwt: word(), secret: 'sb_secret_' + word(), publishable: 'sb_publishable_' + word(), app: word() }));

console.log('Starting the database. The first time takes about a minute.');
const db = await PGlite.create({ dataDir: home + 'database', extensions: { postgis, pg_trgm, btree_gist } });
if (!(await db.query("select 1 from pg_roles where rolname = 'anon'")).rows.length) { await db.exec('create schema if not exists extensions'); await db.exec(readFileSync(new URL('./plain-postgres.sql', import.meta.url), 'utf8')); }
await db.exec('set search_path = "$user", public, extensions'); // Supabase has this set for the whole database
const sql = new PGLiteSocketServer({ db, port: 0, host: '127.0.0.1', maxConnections: 40 });
await sql.start();

let code = '';
const supabase = await startSupabase({ port: 54321, file: 'file:' + home + 'sign-in.db', siteUrl: SITE, keys, onMail: (m) => { code = m.text?.match(/\b\d{6}\b/)?.[0] || ''; console.log(`\n  Email to ${m.to}: ${m.subject}. Code: ${code}\n`); } });
Object.assign(process.env, { NODE_ENV: 'development', PORT: '4000', API_URL: API, SITE_URL: SITE, DATABASE_URL: `postgres://postgres@${sql.getServerConn()}/postgres`, DATABASE_DIRECT_URL: '', APP_SECRET: keys.app, SUPABASE_URL: supabase.url, SUPABASE_SECRET_KEY: keys.secret, SUPABASE_JWT_SECRET: keys.jwt, STORAGE: 'local', LOCAL_FILES: home + 'uploads', REDIS_URL: '' });
const { migrate } = await import('../src/migrate.ts'), { seed } = await import('../src/seed.ts'), { pool, one } = await import('../src/db.ts'), { pass } = await import('../src/services/live.ts');
pool.on('connect', (c) => c.on('notification', (n) => pass(n.payload!))); // this small database tells whoever made the change, not whoever listens
await migrate();
if (!(await one('select 1 from products limit 1'))) await seed();
const { makeApp } = await import('../src/app.ts'), { startLive } = await import('../src/services/live.ts'), { startJobs } = await import('../src/jobs/index.ts');
const server = createServer(makeApp());
await startLive(server); startJobs();
await listen(server, 4000);

// One administrator to begin with. The password is made here and stays in backend/.local.
const admin = kept('admin.json', () => ({ email: 'admin@example.com', password: randomBytes(9).toString('base64url') }));
if (!(await one("select 1 from user_roles where role = 'super_admin' limit 1"))) {
  const auth = new GoTrueClient({ url: supabase.url + '/auth/v1', headers: { apikey: keys.publishable }, persistSession: false, autoRefreshToken: false });
  const up = await auth.signUp({ ...admin, options: { data: { name: 'Admin' } } });
  if (up.error) throw up.error;
  const { data, error } = await auth.verifyOtp({ email: admin.email, token: code, type: 'signup' });
  if (error) throw error;
  await fetch(API + '/v1/me', { headers: { authorization: `Bearer ${data.session!.access_token}` } });
  await pool.query("insert into user_roles (user_id, role) values ($1, 'super_admin')", [data.user!.id]);
}
const site = spawn(process.execPath, ['node_modules/vite/bin/vite.js', '--port', '5173', '--strictPort'], { cwd: root, stdio: 'inherit', env: { ...process.env, VITE_API_URL: API, VITE_SUPABASE_URL: supabase.url, VITE_SUPABASE_KEY: keys.publishable } });
console.log(`\n  Website:  ${SITE}\n  API:      ${API}/v1/health\n  Admin:    ${admin.email}   password: ${admin.password}\n\n  Codes for new accounts are printed here instead of being sent by email.\n  Press Ctrl+C to stop.\n`);
const stop = async () => { site.kill(); server.close(); await db.close().catch(() => {}); process.exit(0); };
process.once('SIGINT', stop); process.once('SIGTERM', stop); site.once('exit', stop);
