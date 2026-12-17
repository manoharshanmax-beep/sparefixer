import { catalogue } from './catalogue.mjs';
const parts = catalogue();
import http from 'node:http';
import https from 'node:https';
import { readFile, stat } from 'node:fs/promises';
import { gzip, brotliCompress, constants as zc } from 'node:zlib';
import { promisify } from 'node:util';
import * as seo from './seo.mjs';
import { fileURLToPath } from 'node:url';
import { extname, resolve, sep } from 'node:path';
import { providers, Failure } from './providers.mjs';
const root = fileURLToPath(new URL('../', import.meta.url));
const api = providers(process.env);
const files = new Set(['/mechanics.css', '/mechanics.js', '/script.js', '/style.css', '/data.js', '/seo-shared.js']);
const gz = promisify(gzip), br = promisify(brotliCompress);
const zcache = new Map();
const compressible = /^(text\/|application\/(json|xml)|image\/svg)/;
let shell, shellAt = 0;
async function template() {
  const st = await stat(resolve(root, 'index.html'));
  if (!shell || st.mtimeMs !== shellAt) { shell = await readFile(resolve(root, 'index.html'), 'utf8'); shellAt = st.mtimeMs; }
  return shell;
}
const mime = {
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2',
  '.html': 'text/html',
  '.css': 'text/css',
  '.js': 'text/javascript',
  '.txt': 'text/plain',
  '.xml': 'application/xml',
};
const buckets = new Map();
const sweep = setInterval(() => {
  for (const [k, v] of buckets) if (v.end <= Date.now()) buckets.delete(k);
}, 60000);
sweep.unref();

async function sendText(req, res, status, type, body, cache) {
  const headers = { 'Content-Type': type + '; charset=utf-8', 'Cache-Control': cache, Vary: 'Accept-Encoding' };
  const tag = seo.etag(body);
  headers.ETag = tag;
  if (status === 200 && req.headers['if-none-match'] === tag) { res.writeHead(304, headers); return res.end(); }
  const ae = String(req.headers['accept-encoding'] || '');
  let out = Buffer.from(body);
  if (out.length > 1024) {
    const key = tag + (ae.includes('br') ? 'br' : ae.includes('gzip') ? 'gz' : '');
    if (ae.includes('br') || ae.includes('gzip')) {
      let z = zcache.get(key);
      if (!z) { z = ae.includes('br') ? await br(out, { params: { [zc.BROTLI_PARAM_QUALITY]: 5 } }) : await gz(out); if (zcache.size > 400) zcache.clear(); zcache.set(key, z); }
      out = z; headers['Content-Encoding'] = ae.includes('br') ? 'br' : 'gzip';
    }
  }
  headers['Content-Length'] = out.length;
  res.writeHead(status, headers);
  res.end(req.method === 'HEAD' ? undefined : out);
}
const redirect = (res, to) => { res.writeHead(301, { Location: to, 'Cache-Control': 'public, max-age=3600' }); res.end(); };
const prod = process.env.NODE_ENV === 'production';
async function handler(req, res) {
  // No access logs; do not log request bodies or location-bearing upstream URLs.
  res.setHeader('Permissions-Policy', 'geolocation=(self)');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  const send = (status, data) => {
    if (res.destroyed) return;
    res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
    res.end(JSON.stringify(data));
  };
  try {
    const path = new URL(req.url, 'http://localhost').pathname;
    if (path === '/api/parts') return await parts(req, send);
    if (path === '/api/locator/config' && req.method === 'GET') return send(200, api.config);
    if (path.startsWith('/api/locator/')) {
      if (req.method !== 'POST') throw new Failure(405, 'Use POST.');
      if (!/^application\/json(?:;|$)/i.test(req.headers['content-type'] || ''))
        throw new Failure(415, 'Use JSON.');
      if (req.headers['sec-fetch-site'] === 'cross-site')
        throw new Failure(403, 'Cross-site API request denied.');
      const client =
        process.env.TRUST_LOOPBACK_PROXY === 'true' &&
        ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress)
          ? (req.headers['x-forwarded-for'] || '').split(',').at(-1).trim() || req.socket.remoteAddress
          : req.socket.remoteAddress;
      const now = Date.now();
      let b = buckets.get(client);
      if (!b || b.end <= now) {
        b = { count: 0, end: now + 60000 };
        buckets.set(client, b);
      }
      if (++b.count > 60)
        throw new Failure(429, 'Too many requests. Retry shortly.', Math.ceil((b.end - now) / 1000));
      let bytes = 0,
        chunks = [];
      for await (const part of req) {
        if ((bytes += part.length) > 2048) throw new Failure(413, 'Request too large.');
        chunks.push(part);
      }
      let body;
      try {
        body = JSON.parse(Buffer.concat(chunks).toString());
      } catch {
        throw new Failure(400, 'Invalid JSON.');
      }
      if (!body || typeof body !== 'object' || Array.isArray(body))
        throw new Failure(400, 'Invalid request.');
      const controller = new AbortController();
      res.once('close', () => controller.abort());
      return send(200, await api.run(path.slice('/api/locator/'.length), body, controller.signal));
    }
    if (prod && req.headers.host && req.headers.host.replace(/:\d+$/, '') === 'www.' + new URL(seo.siteUrl).hostname) return redirect(res, seo.siteUrl + req.url);
    if (['GET', 'HEAD'].includes(req.method)) {
      if (path === '/robots.txt') return sendText(req, res, 200, 'text/plain', seo.robotsTxt(), 'public, max-age=3600');
      if (path === '/sitemap.xml') return sendText(req, res, 200, 'application/xml', seo.sitemapXml(), 'public, max-age=3600');
      if (path === '/feeds/google-merchant.xml') {
        const feed = seo.merchantFeed();
        return feed ? sendText(req, res, 200, 'application/xml', feed, 'public, max-age=900')
          : sendText(req, res, 404, 'text/plain', 'Product feed is disabled while seo.config.json catalog is "demo".', 'no-store');
      }
      if (path === '/index.html') return redirect(res, '/' + (new URL(req.url, 'http://x').search || ''));
      if (path.length > 1 && path.endsWith('/') && !path.startsWith('/assets/')) return redirect(res, path.replace(/\/+$/, '') + (new URL(req.url, 'http://x').search || ''));
      const isFile = files.has(path) || path.startsWith('/assets/');
      if (!isFile && !path.startsWith('/api/')) {
        const route = seo.resolve(decodeURIComponent(path));
        if (route.redirect) return redirect(res, route.redirect);
        if (route.status === 404) return sendText(req, res, 404, 'text/html', seo.notFoundHtml(route), 'no-store');
        return sendText(req, res, 200, 'text/html', seo.renderPage(await template(), route), 'no-cache');
      }
    }
    const name = decodeURIComponent(path);
    const filename = resolve(root, '.' + name);
    if (
      !['GET', 'HEAD'].includes(req.method) ||
      !(
        files.has(name) ||
        (name.startsWith('/assets/') && filename.startsWith(resolve(root, 'assets') + sep))
      )
    )
      throw new Failure(404, 'File not found.');
    const type = mime[extname(name)] || 'application/octet-stream';
    const cacheControl = name.startsWith('/assets/') ? 'public, max-age=604800, stale-while-revalidate=86400' : 'no-cache';
    if (compressible.test(type)) return sendText(req, res, 200, type, await readFile(filename, 'utf8'), cacheControl);
    const data = await readFile(filename);
    res.writeHead(200, { 'Content-Type': type, 'Cache-Control': cacheControl });
    res.end(req.method === 'HEAD' ? undefined : data);
  } catch (err) {
    if (err.retry && !res.destroyed) res.setHeader('Retry-After', String(err.retry));
    send(err.status || (err.code === 'ENOENT' ? 404 : 500), {
      error: err instanceof Failure ? err.message : 'Request unavailable.',
    });
  }
}
const { TLS_CERT_FILE, TLS_KEY_FILE } = process.env;
if (Boolean(TLS_CERT_FILE) !== Boolean(TLS_KEY_FILE))
  throw Error('Set both TLS_CERT_FILE and TLS_KEY_FILE.');
const server = TLS_CERT_FILE
  ? https.createServer(
      { cert: await readFile(TLS_CERT_FILE), key: await readFile(TLS_KEY_FILE), minVersion: 'TLSv1.2' },
      handler,
    )
  : http.createServer(handler);
server.requestTimeout = 40000;
server.listen(Number(process.env.PORT || 8080), process.env.HOST || '127.0.0.1', () =>
  console.log('Sparefixer listening on port ' + server.address().port),
);
