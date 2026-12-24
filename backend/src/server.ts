import { createServer } from 'node:http';
import { makeApp } from './app.ts';
import { env, razorpayOn, razorpayTest } from './config.ts';
import { pool } from './db.ts';
import { startJobs } from './jobs/index.ts';
import { makeBuckets } from './services/files.ts';
import { startLive } from './services/live.ts';
import { closeCache, openCache } from './utils/cache.ts';

await openCache().catch((e) => console.error('Redis did not answer, so this server counts for itself:', e.message));
await pool.query('select 1 from profiles limit 1').catch((e) => { console.error(e.code === '42P01' ? 'The database is empty. Run: npm run migrate' : `The database did not answer: ${e.message}`); process.exit(1); });
await makeBuckets().catch((e) => console.error('Photo storage is not ready:', e.message));
const server = createServer(makeApp()), stopLive = await startLive(server), stopJobs = startJobs();
server.listen(env.PORT, () => console.log(`Sparefixer API on port ${env.PORT}. Payments: ${razorpayOn ? (razorpayTest ? 'test mode' : 'LIVE') : 'off'}. Email: ${env.RESEND_API_KEY ? 'on' : 'off'}. SMS: ${env.STARTMESSAGING_API_KEY ? 'on' : 'off'}. Files: ${env.STORAGE}.`));
// Finish what is running before a new version takes over.
for (const signal of ['SIGTERM', 'SIGINT'] as const) process.once(signal, async () => { stopJobs(); await stopLive(); server.close(async () => { await pool.end(); await closeCache(); process.exit(0); }); setTimeout(() => process.exit(0), 10000).unref(); });
