// Live updates over a WebSocket at /v1/live. The database announces a change, this passes it on to the right people.
import type { Server } from 'node:http';
import { decodeJwt } from 'jose';
import { WebSocketServer, type WebSocket } from 'ws';
import type { Client } from 'pg';
import { env, isTest } from '../config.ts';
import { newClient } from '../db.ts';
import { isAdmin, whoIs } from '../middleware/auth.ts';

type Person = WebSocket & { userId?: string; admin?: boolean; alive?: boolean };
const everyone = new Set<Person>();
let listener: Client | null = null, stopped = false;

export function pass(raw: string) {
  const m = JSON.parse(raw) as { kind: string; id: string; to: 'all' | string[] };
  const text = JSON.stringify({ kind: m.kind, id: m.id });
  for (const s of everyone) {
    if (m.to !== 'all' && !(s.userId && m.to.includes(s.userId)) && !(s.admin && ['order', 'ticket', 'delivery', 'shop'].includes(m.kind))) continue;
    if (m.kind === 'signout') { s.close(4001, 'signed out'); continue; }
    if (s.readyState === s.OPEN) s.send(text);
  }
}
async function listen() {
  if (stopped) return;
  const c = newClient();
  const again = () => { if (listener === c || !listener) { listener = null; if (!stopped) setTimeout(listen, 3000); } };
  c.on('error', (e) => { console.error('Live updates lost the database:', e.message); again(); });
  c.on('end', again);
  c.on('notification', (n) => { try { pass(n.payload!); } catch (e: any) { console.error('A live message could not be read:', e.message); } });
  try { await c.connect(); await c.query('listen live'); listener = c; for (const s of everyone) if (s.readyState === s.OPEN) s.send('{"kind":"again","id":""}'); } // they may have missed something
  catch (e: any) { console.error('Live updates could not start:', e.message); c.end().catch(() => {}); again(); }
}
export async function startLive(server: Server) {
  const sockets = new WebSocketServer({ server, path: '/v1/live', maxPayload: 8192 });
  sockets.on('connection', (s: Person, req) => {
    if (!isTest && req.headers.origin && !env.SITE_URL.includes(req.headers.origin)) return s.close(1008, 'origin');
    s.alive = true; everyone.add(s);
    s.on('pong', () => { s.alive = true; });
    s.on('error', () => {});
    s.on('close', () => everyone.delete(s));
    let ends: NodeJS.Timeout;
    // The token comes as a message and not in the address, so it is never written to a log.
    s.on('message', async (data) => {
      try {
        const { token } = JSON.parse(String(data)), me = await whoIs(String(token));
        s.userId = me.id; s.admin = isAdmin(me);
        clearTimeout(ends); ends = setTimeout(() => s.close(4002, 'token ended'), Math.min(2 ** 31 - 1, Math.max(1000, decodeJwt(token).exp! * 1000 - Date.now()))); ends.unref();
        s.send('{"kind":"ready","id":""}');
      } catch { s.close(4001, 'signed out'); }
    });
  });
  const beat = setInterval(() => { for (const s of everyone) { if (!s.alive) { s.terminate(); continue; } s.alive = false; s.ping(); } }, 30000);
  await listen();
  return async () => { stopped = true; clearInterval(beat); for (const s of everyone) s.terminate(); sockets.close(); await listener?.end().catch(() => {}); };
}
