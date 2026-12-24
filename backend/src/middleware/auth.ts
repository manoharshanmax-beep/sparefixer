// Who is asking. Supabase Auth signs people in; this checks the token it gave them and loads their account.
import { createRemoteJWKSet, jwtVerify, type JWTPayload } from 'jose';
import { env } from '../config.ts';
import { all, one, pool, tx, type Row } from '../db.ts';
import { Problem } from '../utils/errors.ts';

export interface Me { id: string; name: string; email: string; phone: string; photo: string; roles: string[]; permissions: string[]; signedInAt: number }
export const PERMISSIONS = ['shops', 'catalogue', 'orders', 'payments', 'users', 'delivery', 'support', 'content', 'settings'] as const;
export type Permission = (typeof PERMISSIONS)[number];
export const isAdmin = (me: Me | null) => !!me && (me.roles.includes('admin') || me.roles.includes('super_admin'));
export const mayAdmin = (me: Me | null, p: Permission) => !!me && (me.roles.includes('super_admin') || (me.roles.includes('admin') && me.permissions.includes(p)));

const issuer = env.SUPABASE_URL + '/auth/v1';
const keys = createRemoteJWKSet(new URL(issuer + '/.well-known/jwks.json'), { cooldownDuration: 30000 });
const secret = env.SUPABASE_JWT_SECRET ? new TextEncoder().encode(env.SUPABASE_JWT_SECRET) : null;

async function readToken(token: string): Promise<JWTPayload> {
  const rules = { audience: 'authenticated', requiredClaims: ['sub', 'iat', 'exp'] };
  try {
    // New Supabase projects sign with a key pair, older ones with a shared secret. Either way only this project has the key.
    const alg = JSON.parse(Buffer.from(token.split('.')[0], 'base64url').toString()).alg;
    if (alg === 'HS256' && !secret) throw Error('no secret');
    const { payload } = alg === 'HS256' ? await jwtVerify(token, secret!, { ...rules, algorithms: ['HS256'] }) : await jwtVerify(token, keys, { ...rules, algorithms: ['ES256', 'RS256'] });
    if (payload.iss && payload.iss !== issuer) throw Error('from another project');
    return payload;
  } catch (e: any) {
    if (e.code === 'ERR_JWKS_TIMEOUT' || e.cause?.code === 'ECONNREFUSED' || /fetch failed|Expected 200/.test(e.message)) throw new Problem('Sign-in cannot be checked right now. Try again in a minute.', 503);
    throw new Problem('Sign in again to continue', 401, 'signed_out');
  }
}

export async function whoIs(token: string): Promise<Me> {
  const t = await readToken(token), id = t.sub!, email = String(t.email || ''), phone = String(t.phone || '').replace(/^\+?91(?=\d{10}$)/, '');
  let p = await one(PROFILE, [id]);
  if (!p) {
    // The name given at sign-up. Usually in the token, otherwise Supabase is asked once.
    const meta = (t.user_metadata || (await fetch(issuer + '/user', { headers: { apikey: env.SUPABASE_SECRET_KEY || '', authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(5000) }).then((r) => (r.ok ? r.json() : {}), () => ({})) as Row).user_metadata || {}) as Row;
    await tx(async (db) => {
      await db.query(`insert into profiles (id, name, email, phone) values ($1, $2, nullif($3, ''), nullif($4, '')) on conflict (id) do nothing`, [id, String(meta.name || meta.full_name || email.split('@')[0] || (phone && 'Customer ' + phone.slice(-4))).slice(0, 80), email, phone]);
      await db.query(`insert into user_roles (user_id, role) values ($1, 'customer') on conflict do nothing`, [id]);
      if (email) await db.query(`insert into email_outbox (recipient, template, data) values ($1, 'welcome', $2)`, [email, { name: meta.name || meta.full_name || '' }]);
    });
    p = (await one(PROFILE, [id]))!;
  }
  if (p.status === 'blocked') throw new Problem('This account is blocked. Contact Sparefixer.', 403, 'blocked');
  if (p.status === 'deleted') throw new Problem('This account was deleted', 401, 'signed_out');
  if (p.signed_out_at && (t.iat || 0) * 1000 < +p.signed_out_at - 1000) throw new Problem('You signed out on all devices. Sign in again.', 401, 'signed_out');
  // The address and number in the token were confirmed by Supabase, so they win over an older copy.
  if ((email && email !== p.email) || (phone && phone !== p.phone)) {
    await pool.query(`update profiles set email = coalesce(nullif($2, ''), email), phone = coalesce(nullif($3, ''), phone) where id = $1`, [id, email, phone]);
    Object.assign(p, { email: email || p.email, phone: phone || p.phone });
  }
  if (!p.last_seen_at || Date.now() - +p.last_seen_at > 300000) pool.query('update profiles set last_seen_at = now() where id = $1', [id]).catch(() => {});
  return { id, name: p.name, email: p.email || '', phone: p.phone || '', photo: p.photo, roles: p.roles, permissions: p.permissions, signedInAt: (t.iat || 0) * 1000 };
}
const PROFILE = `select p.*, coalesce((select array_agg(role) from user_roles where user_id = p.id), '{}') as roles, coalesce((select permissions from user_roles where user_id = p.id and role = 'admin'), '{}') as permissions from profiles p where p.id = $1`;

// Every shop this person may work in, with what they may do there. The owner may do everything.
export async function shopsOf(me: Me): Promise<{ id: string; owner: boolean; permissions: string[] }[]> {
  return all(`select p.id, true as owner, array['inventory','orders','bookings','enquiries'] as permissions from shops p join sellers s on s.id = p.seller_id where s.user_id = $1 and p.deleted_at is null
    union all select e.shop_id, false, e.permissions from shop_employees e join shops p on p.id = e.shop_id where e.user_id = $1 and p.deleted_at is null`, [me.id]);
}
// Stops unless this person runs the shop, or is an administrator who looks after shops.
export async function needShop(me: Me, shopId: string, may?: 'inventory' | 'orders' | 'bookings' | 'enquiries' | 'owner', admin: Permission = 'shops') {
  if (mayAdmin(me, admin)) { if (await one('select 1 from shops where id = $1 and deleted_at is null', [shopId])) return; throw new Problem('That shop was not found', 404); }
  const s = (await shopsOf(me)).find((x) => x.id === shopId);
  if (!s || (may === 'owner' ? !s.owner : may && !s.permissions.includes(may))) throw new Problem('This shop belongs to another account', 403, 'forbidden');
}
