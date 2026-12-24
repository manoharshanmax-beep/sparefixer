// Applies the files in supabase/migrations once each, in order. Uses the same table as the Supabase CLI, so either tool can be used.
import { readdir, readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { newClient } from './db.ts';

const FOLDER = fileURLToPath(new URL('../../supabase/migrations/', import.meta.url));
export async function migrate(say: (s: string) => void = console.log) {
  const db = newClient();
  await db.connect();
  try {
    await db.query('select pg_advisory_lock(727274)');
    await db.query('create schema if not exists supabase_migrations');
    await db.query('create table if not exists supabase_migrations.schema_migrations (version text primary key, statements text[], name text)');
    const done = new Set((await db.query('select version from supabase_migrations.schema_migrations')).rows.map((r) => r.version));
    let n = 0;
    for (const file of (await readdir(FOLDER)).filter((f) => f.endsWith('.sql')).sort()) {
      const [, version, name] = file.match(/^(\d+)_(.+)\.sql$/)!;
      if (done.has(version)) continue;
      await db.query('begin');
      try {
        await db.query('set local search_path = public, extensions');
        await db.query(await readFile(FOLDER + file, 'utf8'));
        await db.query('insert into supabase_migrations.schema_migrations (version, name) values ($1, $2)', [version, name]);
        await db.query('commit');
      } catch (e: any) { await db.query('rollback'); throw Error(`${file} was not applied, and nothing of it was kept: ${e.message}`); }
      say(`Applied ${file}`); n++;
    }
    say(n ? `${n} migrations applied.` : 'The database is up to date.');
  } finally { await db.end(); }
}
