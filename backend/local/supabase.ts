// Stands in for Supabase's sign-in and file service on this computer. It runs @supabase/lite, Supabase's own small server.
// Only for tests and `npm run local`, never for the real website.
import { randomUUID } from 'node:crypto';
import { createServer, type IncomingMessage, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';

export interface Mail { to: string; subject: string; text?: string }
export interface Keys { jwt: string; secret: string; publishable: string }
export const readBody = async (req: IncomingMessage) => { const parts = []; for await (const c of req) parts.push(c); return Buffer.concat(parts as Buffer[]); };
export const listen = (s: Server, port = 0) => new Promise<number>((ok, no) => { s.once('error', no); s.listen(port, '127.0.0.1', () => ok((s.address() as AddressInfo).port)); });

export async function startSupabase(o: { port?: number; file?: string; siteUrl: string; keys: Keys; onMail: (m: Mail) => void }) {
  process.env.EXPERIMENTAL_STORAGE = '1';
  const { App } = await import('@supabase/lite'), { createConnection } = await import('@supabase/lite/sqlite');
  let lite: any, url = '';
  const server = createServer(async (req, res) => {
    const data = await readBody(req), at = new URL(req.url!, url);
    // The real service lets a website call it from the browser.
    res.setHeader('access-control-allow-origin', '*'); res.setHeader('access-control-allow-headers', '*, authorization'); res.setHeader('access-control-allow-methods', '*');
    if (req.method === 'OPTIONS') return res.writeHead(204).end();
    // The admin part is not in the small version, so deleting and inviting accounts are answered here.
    if (at.pathname.startsWith('/auth/v1/admin/users/') && req.method === 'DELETE') return res.writeHead(req.headers.apikey === o.keys.secret ? 200 : 401, { 'content-type': 'application/json' }).end('{}');
    if (at.pathname === '/auth/v1/invite') return req.headers.apikey === o.keys.secret ? res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ id: randomUUID(), email: JSON.parse(String(data)).email })) : res.writeHead(401).end('{}');
    const answer: Response = await lite.fetch(new Request(at, { method: req.method, headers: req.headers as any, body: ['GET', 'HEAD'].includes(req.method!) ? undefined : new Uint8Array(data) }), { peerAddress: null });
    let out = Buffer.from(await answer.arrayBuffer());
    // The real service names this field signedURL and leaves out /storage/v1, as Supabase's own client expects.
    if (at.pathname.startsWith('/storage/v1/object/sign/') && req.method === 'POST') out = Buffer.from(JSON.stringify({ signedURL: JSON.parse(String(out)).signedUrl.replace('/storage/v1', '') }));
    const { 'content-length': _, ...headers } = Object.fromEntries(answer.headers); res.writeHead(answer.status, headers).end(out);
  });
  url = `http://127.0.0.1:${await listen(server, o.port)}`;
  lite = new App({
    connection: (await createConnection({ url: o.file || ':memory:' })) as any,
    api: { external_url: url } as any,
    auth: { enabled: true, jwt_secret: o.keys.jwt, site_url: o.siteUrl, additional_redirect_urls: [o.siteUrl + '/**'], secret_key: o.keys.secret, publishable_key: o.keys.publishable, email: { enable_confirmations: true, max_frequency: '0s' } } as any,
    storage: { enabled: true } as any,
    options: { drivers: { email: { send: async (m: any) => o.onMail(m) } } } as any,
  });
  const kept = new Map<string, { data: Buffer; meta: any }>();
  const collect = async (b: any) => { if (Buffer.isBuffer(b) || b instanceof Uint8Array) return Buffer.from(b); const parts = []; for await (const c of b) parts.push(Buffer.from(c)); return Buffer.concat(parts); };
  lite._storageAdapter = {
    driver: null,
    uploadObject: async (b: string, k: string, _v: any, data: any, type: string, cache: string) => { const d = await collect(data), meta = { cacheControl: cache, contentLength: d.length, size: d.length, mimetype: type, lastModified: new Date(), eTag: '"' + randomUUID() + '"', httpStatusCode: 200 }; kept.set(b + '/' + k, { data: d, meta }); return meta; },
    getObject: async (b: string, k: string) => { const f = kept.get(b + '/' + k); if (!f) throw Error('missing'); return { metadata: f.meta, httpStatusCode: 200, body: new Blob([new Uint8Array(f.data)]).stream() }; },
    headObject: async (b: string, k: string) => kept.get(b + '/' + k)!.meta,
    deleteObject: async (b: string, k: string) => void kept.delete(b + '/' + k), deleteObjects: async (b: string, ks: string[]) => ks.forEach((k) => kept.delete(b + '/' + k)),
  };
  await lite.init?.();
  await lite.connection.createMigrator('create table if not exists t (id int);').migrate(); // creates its own login and storage tables on the way
  return { url, close: () => server.close() };
}
