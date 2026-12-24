// Small jobs run by hand: npm run migrate | seed | make-admin -- you@example.com | import-site -- export.json --owner you@example.com | docs
import { readFile, writeFile } from 'node:fs/promises';

const [job, ...args] = process.argv.slice(2);
if (job === 'docs') { process.env.DATABASE_URL ||= 'postgres://docs'; process.env.APP_SECRET ||= 'x'.repeat(32); process.env.API_URL ||= 'https://api.sparefixer.com'; }
const { one, pool } = await import('./db.ts');
const { closeCache } = await import('./utils/cache.ts');
const option = (name: string) => { const i = args.indexOf('--' + name); return i < 0 ? '' : args[i + 1] || ''; };
const stop = (message: string): never => { throw Error(message); };
const account = async (email: string) => (await one(`select id, name, email, phone from profiles where lower(email) = lower($1) and status = 'active'`, [email])) || stop(`Nobody has signed in with ${email || 'that email'} yet. Create the account on the website first, then run this again.`);

const jobs: Record<string, () => Promise<unknown>> = {
  migrate: async () => (await import('./migrate.ts')).migrate(),
  seed: async () => (await import('./seed.ts')).seed(),
  // The only way to become the first administrator: someone with access to the server runs this.
  'make-admin': async () => {
    const p = await account(args[0]);
    await pool.query(`insert into user_roles (user_id, role) values ($1, 'super_admin') on conflict do nothing`, [p.id]);
    await pool.query(`insert into audit_logs (actor_id, action, target) values ($1, 'Made super administrator from the server', $2)`, [p.id, p.email]);
    console.log(`${p.name} (${p.email}) is now the super administrator. Reload the website to see the admin panel.`);
  },
  // Shops, parts and the admin's edits from the present site: Admin, Import and export, Export everything.
  'import-site': async () => (await import('./import-site.ts')).importSite(JSON.parse(await readFile(args[0] || stop('Give the export file'), 'utf8')), await account(option('owner')), option('from') || 'https://sparefixer.com'),
  docs: async () => {
    const { makeApp } = await import('./app.ts'); makeApp();
    const { openapi } = await import('./middleware/route.ts'), { postman } = await import('./postman.ts'), spec = openapi(), out = new URL('../../docs/', import.meta.url);
    await writeFile(new URL('openapi.json', out), JSON.stringify(spec, null, 1));
    await writeFile(new URL('Sparefixer.postman_collection.json', out), JSON.stringify(postman(spec), null, 1));
    console.log(`${Object.values(spec.paths).reduce((n: number, p: any) => n + Object.keys(p).length, 0)} endpoints written to docs/openapi.json and the Postman collection.`);
  },
};
try { if (!jobs[job]) stop(`Choose one of: ${Object.keys(jobs).join(', ')}`); await jobs[job](); } catch (e: any) { console.error(e.message); process.exitCode = 1; }
await closeCache(); await pool.end();
process.exit();
