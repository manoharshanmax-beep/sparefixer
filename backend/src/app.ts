import { randomUUID } from 'node:crypto';
import compression from 'compression';
import express, { type NextFunction, type Request, type Response } from 'express';
import { env, isTest } from './config.ts';
import { openapi, router, slowDown } from './middleware/route.ts';
import { localFile } from './services/files.ts';
import { alertOwner } from './services/messages.ts';
import { Problem } from './utils/errors.ts';
import './routes/public.ts';
import './routes/me.ts';
import './routes/seller.ts';
import './routes/admin.ts';
import './routes/hooks.ts';

export function makeApp() {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', env.TRUST_PROXY);
  app.use((req, res, next) => {
    const from = req.headers.origin;
    // Only the website itself may call the API from a browser. There are no cookies, so there is nothing for another site to misuse.
    if (from && env.SITE_URL.includes(from)) res.set({ 'access-control-allow-origin': from, 'access-control-allow-headers': 'authorization, content-type', 'access-control-allow-methods': 'GET, POST, PUT, PATCH, DELETE', 'access-control-max-age': '86400', 'access-control-expose-headers': 'content-disposition' });
    res.set({ vary: 'Origin', 'x-content-type-options': 'nosniff', 'x-frame-options': 'DENY', 'referrer-policy': 'no-referrer', 'content-security-policy': "default-src 'none'; frame-ancestors 'none'", 'cross-origin-resource-policy': 'cross-origin', 'cache-control': 'no-store', ...(env.NODE_ENV === 'production' && { 'strict-transport-security': 'max-age=31536000; includeSubDomains' }) });
    if (req.method === 'OPTIONS') return void res.status(204).end();
    next();
  });
  app.use(compression());
  app.use('/v1', async (req, _res, next) => { if (!req.path.startsWith('/hooks/')) await slowDown('all:' + req.ip, 600, 60); next(); }, router);
  app.get('/openapi.json', (_req, res) => { res.json(openapi()); });
  const file = (bucket: 'public' | 'private') => async (req: Request, res: Response) => { const path = (req.params as any).path.join('/'); res.type(path.split('.').pop()!).set('cache-control', bucket === 'public' ? 'public, max-age=31536000, immutable' : 'no-store').send(await localFile(bucket, path, String(req.query.until || ''), String(req.query.sign || ''))); };
  app.get('/files/*path', file('public'));
  app.get('/papers/*path', file('private'));
  app.get('/', (_req, res) => { res.json({ name: 'Sparefixer API', docs: env.API_URL + '/openapi.json' }); });
  app.use((_req, _res) => { throw new Problem('There is nothing at this address', 404, 'not_found'); });
  app.use((e: any, req: Request, res: Response, _next: NextFunction) => {
    if (res.headersSent) return void res.end();
    if (e instanceof Problem) return void res.status(e.status).json({ error: e.message, code: e.code || undefined, details: e.details });
    if (e.name === 'ZodError') return void res.status(404).json({ error: 'There is nothing at this address', code: 'not_found' }); // a malformed id
    if (e.type === 'entity.too.large') return void res.status(413).json({ error: 'That file is too large', code: 'too_large' });
    if (e.type === 'entity.parse.failed') return void res.status(400).json({ error: 'That request could not be read', code: 'invalid' });
    // Anything else is our fault. The visitor gets a number to quote, the details stay in the log.
    const id = randomUUID().slice(0, 8);
    console.error(JSON.stringify({ level: 'error', id, at: new Date().toISOString(), method: req.method, path: req.path, message: e.message, code: e.code, constraint: e.constraint, stack: isTest ? e.stack : e.stack?.split('\n').slice(0, 6) }));
    alertOwner(e.message, `${req.method} ${req.path} (${id})`);
    res.status(500).json({ error: `Something went wrong on our side. Try again, or tell us the number ${id}.`, code: 'server' });
  });
  return app;
}
