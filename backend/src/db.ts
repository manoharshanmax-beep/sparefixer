import pg from 'pg';
import { env } from './config.ts';

pg.types.setTypeParser(20, Number); // bigint. Amounts are paise, far below the limit of a JavaScript number.
pg.types.setTypeParser(1700, Number); // numeric

// Supabase signs its database certificate itself. With DATABASE_CA (the certificate from its dashboard) the server's identity is checked too.
const ssl = (url: string) => (/@(localhost|127\.0\.0\.1)/.test(url) ? undefined : env.DATABASE_CA ? { ca: env.DATABASE_CA.replace(/\\n/g, '\n') } : { rejectUnauthorized: false });
// Supabase's session pooler allows 15 connections on the small plans. During an update two servers run side by side, each with 6 and one listener.
export const pool = new pg.Pool({ connectionString: env.DATABASE_URL, max: env.DATABASE_POOL, idleTimeoutMillis: 30000, connectionTimeoutMillis: 10000, ssl: ssl(env.DATABASE_URL) });
pool.on('error', (e) => console.error('A database connection was lost:', e.message));

export type Db = Pick<pg.PoolClient, 'query'>;
export type Row = Record<string, any>;
// All rows, or the first one. Pass the transaction's `db` as the last argument when inside tx().
export const all = async <T = Row>(sql: string, values: unknown[] = [], db: Db = pool): Promise<T[]> => (await db.query(sql, values)).rows as T[];
export const one = async <T = Row>(sql: string, values: unknown[] = [], db: Db = pool): Promise<T | null> => ((await db.query(sql, values)).rows[0] as T) ?? null;

// Everything inside happens completely or not at all. A deadlock is tried again.
export async function tx<T>(work: (db: Db) => Promise<T>, tries = 3): Promise<T> {
  const db = await pool.connect();
  try {
    await db.query('begin');
    const result = await work(db);
    await db.query('commit');
    return result;
  } catch (e: any) {
    await db.query('rollback').catch(() => {});
    if (tries > 1 && (e.code === '40P01' || e.code === '40001')) return tx(work, tries - 1);
    throw e;
  } finally {
    db.release();
  }
}
export const newClient = () => new pg.Client({ connectionString: env.DATABASE_DIRECT_URL || env.DATABASE_URL, ssl: ssl(env.DATABASE_DIRECT_URL || env.DATABASE_URL), keepAlive: true });
