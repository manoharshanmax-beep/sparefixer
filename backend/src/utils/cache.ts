// Short-lived values and counters. In this process by default, in Redis when REDIS_URL is set (needed once there are two servers).
import { createClient } from 'redis';
import { env } from '../config.ts';

type Entry = { value: string; until: number };
const local = new Map<string, Entry>();
setInterval(() => { const now = Date.now(); for (const [k, e] of local) if (e.until < now) local.delete(k); }, 60000).unref();

const redis = env.REDIS_URL ? createClient({ url: env.REDIS_URL, socket: { reconnectStrategy: (n) => Math.min(n * 200, 5000) } }) : null;
redis?.on('error', (e) => console.error('Redis:', e.message));
export const openCache = async () => { await redis?.connect(); };
export const closeCache = async () => { if (redis?.isOpen) await redis.close(); };
const up = () => redis?.isReady; // a broken Redis never stops the shop: this process counts for itself meanwhile

export async function remember<T>(key: string, seconds: number, make: () => Promise<T>): Promise<T> {
  const hit = up() ? await redis!.get('c:' + key) : ((e) => (e && e.until > Date.now() ? e.value : null))(local.get('c:' + key));
  if (hit) return JSON.parse(hit);
  const value = await make(), text = JSON.stringify(value);
  if (up()) await redis!.set('c:' + key, text, { EX: seconds }); else local.set('c:' + key, { value: text, until: Date.now() + seconds * 1000 });
  return value;
}
export async function forget(...keys: string[]) { for (const k of keys) { local.delete('c:' + k); if (up()) await redis!.del('c:' + k); } }

// Counts one use and says how many there were in this window.
export async function count(key: string, seconds: number): Promise<number> {
  key = `n:${key}:${Math.floor(Date.now() / 1000 / seconds)}`;
  if (up()) { const n = await redis!.incr(key); if (n === 1) await redis!.expire(key, seconds); return n; }
  const e = local.get(key), n = (e ? +e.value : 0) + 1;
  local.set(key, { value: String(n), until: Date.now() + seconds * 1000 });
  return n;
}
