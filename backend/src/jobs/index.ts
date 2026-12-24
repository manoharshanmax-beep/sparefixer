// Work that happens by itself. A database lock makes sure only one server does each job at a time.
import { pool } from '../db.ts';
import { alertOwner, sendWaitingMail, sendWaitingPush } from '../services/messages.ts';
import { clearUnused } from '../services/files.ts';
import { closeUnpaid, sendRefunds } from '../services/payments.ts';

export const JOBS: Record<string, [seconds: number, work: () => Promise<unknown>]> = {
  mail: [10, sendWaitingMail], push: [5, sendWaitingPush], unpaid: [60, closeUnpaid], refunds: [30, sendRefunds], photos: [3600, clearUnused],
  tidy: [3600, async () => { await pool.query(`delete from delivery_tracking where created_at < now() - interval '1 day'`); await pool.query(`delete from email_outbox where status = 'sent' and created_at < now() - interval '30 days'`); await pool.query(`delete from notifications where read_at < now() - interval '90 days'`); await pool.query(`delete from search_history where created_at < now() - interval '1 year'`); }],
};
// One after the other, so the jobs together never hold more than one waiting connection.
let line: Promise<void> = Promise.resolve();
export const runJob = (name: string) => (line = line.then(() => work(name)));
async function work(name: string) {
  // The lock belongs to a connection of its own, so a job may open as many transactions as it needs.
  const db = await pool.connect();
  try {
    if (!(await db.query('select pg_try_advisory_lock(hashtext($1)) as mine', ['job:' + name])).rows[0].mine) return;
    try { await JOBS[name][1](); } finally { await db.query('select pg_advisory_unlock(hashtext($1))', ['job:' + name]); }
  } catch (e: any) { console.error(`Job ${name} failed:`, e.message); await alertOwner(e.message, `Background job “${name}”`); } finally { db.release(); }
}
export function startJobs() {
  let stopped = false;
  const timers = new Set<NodeJS.Timeout>();
  const next = (name: string) => { const t = setTimeout(async () => { timers.delete(t); await runJob(name); if (!stopped) next(name); }, JOBS[name][0] * 1000); timers.add(t); };
  Object.keys(JOBS).forEach(next);
  return () => { stopped = true; timers.forEach(clearTimeout); };
}
