// Every endpoint is declared with route(). That one call checks the account, checks the input,
// writes the documentation, and logs what administrators change.
import express, { Router, type NextFunction, type Request, type Response } from 'express';
import { z, type ZodType } from 'zod';
import { env, isTest } from '../config.ts';
import { pool } from '../db.ts';
import { count } from '../utils/cache.ts';
import { forbidden, Problem } from '../utils/errors.ts';
import { isAdmin, mayAdmin, whoIs, type Me, type Permission } from './auth.ts';

export const router = Router();
type Who = 'anyone' | 'user' | 'super' | `admin:${Permission}`;
interface Options<B, Q> { tag: string; summary: string; who: Who; body?: ZodType<B>; query?: ZodType<Q>; raw?: string; limit?: [number, number]; answers?: string }
interface Ctx<B, Q, M> { me: M; body: B; query: Q; id: string; params: Record<string, string>; req: Request; res: Response }
export interface Endpoint { method: string; path: string; tag: string; summary: string; who: Who; body?: ZodType; query?: ZodType; raw?: string; answers?: string }
export const endpoints: Endpoint[] = [];
export const SENT = Symbol('the handler answered itself');

export function route<B = undefined, Q = undefined, W extends Who = Who>(method: 'get' | 'post' | 'put' | 'patch' | 'delete', path: string, o: Options<B, Q> & { who: W }, work: (c: Ctx<B, Q, W extends 'anyone' ? Me | null : Me>) => Promise<unknown>) {
  endpoints.push({ method, path, ...o } as Endpoint);
  const parse = o.raw ? express.raw({ type: () => true, limit: o.raw }) : express.json({ limit: '1mb' });
  router[method](path, method === 'get' ? (_q: Request, _s: Response, n: NextFunction) => n() : parse, async (req: Request, res: Response) => {
    const token = req.headers.authorization?.match(/^Bearer (.+)$/)?.[1];
    // A guest page still works when an old token is sent along.
    const me = token ? await whoIs(token).catch((e) => { if (o.who === 'anyone' && e.status === 401) return null; throw e; }) : null;
    if (o.who !== 'anyone' && !me) throw new Problem('Sign in to continue', 401, 'signed_out');
    if (o.who === 'super' && !me!.roles.includes('super_admin')) throw forbidden('Only the super administrator can do this');
    if (o.who.startsWith('admin:') && !mayAdmin(me, o.who.slice(6) as Permission)) throw forbidden(isAdmin(me) ? 'Your administrator account does not cover this part' : 'Only an administrator can do this');
    if (o.limit) await slowDown(`${method}${path}:${me?.id || req.ip}`, ...o.limit);
    const params = req.params as Record<string, string>;
    if (params.id !== undefined && !/^[\w:.\-]{1,120}$/.test(params.id)) throw new Problem('That address is not valid', 404);
    const body = o.body ? check(o.body, req.body ?? {}) : (o.raw ? req.body : undefined), query = o.query ? check(o.query, req.query) : undefined;
    const result = await work({ me: me as any, body: body as B, query: query as Q, id: params.id, params, req, res });
    if (method !== 'get' && (o.who === 'super' || o.who.startsWith('admin:'))) await audit(me!, o.summary, req.originalUrl.replace(/^\/v1/, '').split('?')[0], o.body ? body : {}, req.ip);
    if (result !== SENT && !res.headersSent) res.json(result === undefined ? { ok: true } : result);
  });
}
function check<T>(shape: ZodType<T>, value: unknown): T {
  const r = shape.safeParse(value);
  if (r.success) return r.data;
  const fields = Object.fromEntries(r.error.issues.map((i) => [i.path.join('.') || 'form', i.message]));
  const [name, message] = Object.entries(fields)[0];
  throw new Problem(name === 'form' ? message : `${name}: ${message}`, 422, 'invalid', { fields });
}
export async function slowDown(key: string, max: number, seconds: number) {
  if ((await count(key, seconds)) > max * (isTest ? +(process.env.TEST_LIMIT || 50) : 1)) throw new Problem('Too many requests. Wait a minute and try again.', 429, 'slow_down');
}

const SECRET = /pass|secret|token|otp|code|card|cvv/i;
export const redact = (v: any): any => (Array.isArray(v) ? v.slice(0, 50).map(redact) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, SECRET.test(k) && typeof x === 'string' ? '[hidden]' : redact(x)])) : typeof v === 'string' && v.length > 500 ? v.slice(0, 500) + '…' : v);
export const audit = (me: Me | null, action: string, target: string, details: unknown = {}, ip = '') => pool.query('insert into audit_logs (actor_id, action, target, details, ip) values ($1, $2, $3, $4, $5)', [me?.id ?? null, action, target, JSON.stringify(redact(details) ?? {}), ip]);

// ---- The OpenAPI description, made from the declarations above ----
export function openapi() {
  const schema = (s: ZodType) => { const { $schema, ...rest } = z.toJSONSchema(s, { io: 'input', unrepresentable: 'any' }) as any; return rest; };
  const paths: any = {};
  for (const e of endpoints) {
    const path = e.path.replace(/:(\w+)/g, '{$1}'), q = e.query && schema(e.query);
    (paths[path] ||= {})[e.method] = {
      tags: [e.tag], summary: e.summary, operationId: e.method + path.replace(/[{}]/g, '').replace(/\W+(\w)/g, (_, c) => c.toUpperCase()),
      description: e.who === 'anyone' ? 'No account needed.' : e.who === 'user' ? 'Needs an account.' : e.who === 'super' ? 'Super administrator only.' : `Administrators with the “${e.who.slice(6)}” permission.`,
      ...(e.who !== 'anyone' && { security: [{ bearer: [] }] }),
      parameters: [...[...e.path.matchAll(/:(\w+)/g)].map(([, name]) => ({ name, in: 'path', required: true, schema: { type: 'string' } })), ...Object.entries(q?.properties || {}).map(([name, s]) => ({ name, in: 'query', required: !!q.required?.includes(name) && (s as any).default === undefined, schema: s }))],
      ...(e.body && { requestBody: { required: true, content: { 'application/json': { schema: schema(e.body) } } } }),
      ...(e.raw && { requestBody: { required: true, content: { 'application/octet-stream': { schema: { type: 'string', format: 'binary' } } } } }),
      responses: { 200: { description: e.answers || 'Done' }, ...(e.who !== 'anyone' && { 401: { $ref: '#/components/responses/Problem' }, 403: { $ref: '#/components/responses/Problem' } }), ...((e.body || q) && { 422: { $ref: '#/components/responses/Problem' } }) },
    };
  }
  const problem = { type: 'object', properties: { error: { type: 'string', description: 'A sentence that can be shown to the visitor' }, code: { type: 'string' }, details: {} }, required: ['error'] };
  return { openapi: '3.1.0', info: { title: 'Sparefixer API', version: '1.0.0', description: 'Amounts are in rupees. Dates are ISO 8601. Send the Supabase access token as `Authorization: Bearer <token>`.' }, servers: [{ url: env.API_URL + '/v1' }], paths,
    components: { securitySchemes: { bearer: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' } }, responses: { Problem: { description: 'It did not work', content: { 'application/json': { schema: problem } } } } } };
}
