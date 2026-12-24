// Telling people things: the bell on the site, email through Resend, push through Firebase.
import { importPKCS8, SignJWT } from 'jose';
import { env } from '../config.ts';
import { all, one, pool, type Db } from '../db.ts';
import { esc, render, type Template } from './emails.ts';

interface Mail { template: Template; data: Record<string, unknown> }
export async function notify(db: Db, users: (string | null | undefined)[], kind: string, title: string, link: string, mail?: Mail) {
  const to = [...new Set(users.filter(Boolean))];
  if (!to.length) return;
  await db.query('insert into notifications (user_id, kind, title, link) select x, $2, $3, $4 from unnest($1::uuid[]) x', [to, kind, title, link]);
  if (mail) await db.query(`insert into email_outbox (recipient, template, data) select email, $2, $3::jsonb || jsonb_build_object('name', name) from profiles where id = any($1::uuid[]) and email <> '' and wants_email and status = 'active'`, [to, mail.template, JSON.stringify(mail.data)]);
}
// The owner, and staff who look after this kind of work.
export const shopPeople = async (db: Db, shopId: string, may: string) => (await all<{ id: string }>(`select s.user_id as id from shops p join sellers s on s.id = p.seller_id where p.id = $1 union select user_id from shop_employees where shop_id = $1 and $2 = any(permissions)`, [shopId, may], db)).map((x) => x.id);
export const admins = async (db: Db, permission: string) => (await all<{ id: string }>(`select user_id as id from user_roles where role = 'super_admin' or (role = 'admin' and $1 = any(permissions))`, [permission], db)).map((x) => x.id);

export async function sendMail(to: string, template: Template, data: Record<string, unknown>) {
  const { subject, html, text } = render(template, data);
  const r = await fetch(env.RESEND_API_URL + '/emails', { method: 'POST', headers: { authorization: `Bearer ${env.RESEND_API_KEY}`, 'content-type': 'application/json' }, body: JSON.stringify({ from: env.MAIL_FROM, to: [to], subject, html, text }), signal: AbortSignal.timeout(15000) });
  if (!r.ok) throw Error(`Resend answered ${r.status}: ${(await r.text()).slice(0, 200)}`);
}
// Emails wait in a table, so none is lost when the email service is down. Tried 6 times over about 5 hours.
export async function sendWaitingMail() {
  if (!env.RESEND_API_KEY) return 0;
  const rows = await all(`update email_outbox set attempts = attempts + 1, next_try_at = now() + make_interval(mins => 10 * (2 ^ attempts)::int) where id in (select id from email_outbox where status = 'waiting' and next_try_at <= now() order by id limit 20 for update skip locked) returning *`);
  for (const m of rows) {
    try { await sendMail(m.recipient, m.template, m.data); await pool.query(`update email_outbox set status = 'sent', sent_at = now(), error = '' where id = $1`, [m.id]); }
    catch (e: any) { await pool.query(`update email_outbox set status = $2, error = $3 where id = $1`, [m.id, m.attempts >= 6 ? 'failed' : 'waiting', e.message]); }
  }
  return rows.length;
}

const firebase = env.FIREBASE_SERVICE_ACCOUNT ? JSON.parse(env.FIREBASE_SERVICE_ACCOUNT.trim().startsWith('{') ? env.FIREBASE_SERVICE_ACCOUNT : Buffer.from(env.FIREBASE_SERVICE_ACCOUNT, 'base64').toString()) : null;
export const pushOn = !!firebase;
let access = { token: '', until: 0 };
async function firebaseToken() {
  if (access.until > Date.now()) return access.token;
  const signed = await new SignJWT({ scope: 'https://www.googleapis.com/auth/firebase.messaging' }).setProtectedHeader({ alg: 'RS256' }).setIssuer(firebase.client_email).setAudience('https://oauth2.googleapis.com/token').setIssuedAt().setExpirationTime('1h').sign(await importPKCS8(firebase.private_key, 'RS256'));
  const r = await fetch('https://oauth2.googleapis.com/token', { method: 'POST', body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: signed }), signal: AbortSignal.timeout(15000) });
  if (!r.ok) throw Error('Google refused the Firebase service account');
  const t = await r.json() as { access_token: string; expires_in: number };
  access = { token: t.access_token, until: Date.now() + (t.expires_in - 120) * 1000 };
  return access.token;
}
export async function sendWaitingPush() {
  if (!firebase) return 0;
  const rows = await all(`update notifications n set pushed_at = now() where n.id in (select id from notifications where pushed_at is null and created_at > now() - interval '1 hour' limit 50 for update skip locked) returning n.id, n.title, n.link, (select array_agg(t.token) from push_tokens t join profiles p on p.id = t.user_id where t.user_id = n.user_id and p.wants_push) as tokens`);
  for (const n of rows) for (const token of n.tokens || []) {
    try {
      const r = await fetch(`https://fcm.googleapis.com/v1/projects/${firebase.project_id}/messages:send`, { method: 'POST', headers: { authorization: `Bearer ${await firebaseToken()}`, 'content-type': 'application/json' }, body: JSON.stringify({ message: { token, notification: { title: 'Sparefixer', body: n.title }, webpush: { fcm_options: { link: env.SITE_URL[0] + (n.link || '/notifications') } } } }), signal: AbortSignal.timeout(15000) });
      if (r.status === 404 || r.status === 400) await pool.query('delete from push_tokens where token = $1', [token]); // that browser is gone
    } catch (e: any) { console.error('Push failed:', e.message); }
  }
  return rows.length;
}

// One email about a new kind of server error, at most every 15 minutes.
let alerted = 0;
export async function alertOwner(message: string, where: string) {
  if (!env.ALERT_EMAIL || Date.now() - alerted < 900000) return;
  alerted = Date.now();
  await pool.query(`insert into email_outbox (recipient, template, data) values ($1, 'alert', $2)`, [env.ALERT_EMAIL, { message: esc(message).slice(0, 500), where }]).catch(() => {});
}
export const openTicketCount = () => one<{ n: number }>(`select count(*)::int as n from support_tickets where status = 'open'`);
