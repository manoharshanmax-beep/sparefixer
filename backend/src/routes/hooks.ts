// Messages from other services. Each one is checked by its signature before anything else happens.
import { createHmac } from 'node:crypto';
import { env } from '../config.ts';
import { route } from '../middleware/route.ts';
import { webhook } from '../services/payments.ts';
import { Problem } from '../utils/errors.ts';
import { same } from '../utils/values.ts';

route('post', '/hooks/razorpay', { tag: 'Webhooks', summary: 'Payment and refund news from Razorpay', who: 'anyone', raw: '1mb' }, async ({ body, req }) => { await webhook(body as unknown as Buffer, String(req.headers['x-razorpay-signature'] || ''), String(req.headers['x-razorpay-event-id'] || '')); });

// Supabase asks us to send its sign-in codes, so they can go through an Indian SMS service.
route('post', '/hooks/send-sms', { tag: 'Webhooks', summary: 'Sends a sign-in code by SMS (called by Supabase Auth)', who: 'anyone', raw: '64kb' }, async ({ body, req }) => {
  if (!env.SMS_HOOK_SECRET || !env.STARTMESSAGING_API_KEY) throw new Problem('SMS is not set up on the server', 503);
  const id = String(req.headers['webhook-id'] || ''), time = String(req.headers['webhook-timestamp'] || ''), given = String(req.headers['webhook-signature'] || '').split(' ').map((s) => s.replace(/^v1,/, ''));
  const right = env.SMS_HOOK_SECRET.split('|').map((s) => createHmac('sha256', Buffer.from(s.replace(/^v1,whsec_/, ''), 'base64')).update(`${id}.${time}.${body}`).digest('base64'));
  if (!(Math.abs(Date.now() / 1000 - +time) < 300) || !right.some((r) => given.some((g) => same(r, g)))) throw new Problem('Wrong signature', 401);
  const { user, sms } = JSON.parse(String(body)), phone = String(user?.phone || '').replace(/^\+/, '');
  if (!/^91[6-9]\d{9}$/.test(phone)) throw new Problem('Only Indian mobile numbers can get a code', 400);
  const r = await fetch(env.STARTMESSAGING_API_URL + '/otp/send', { method: 'POST', headers: { 'x-api-key': env.STARTMESSAGING_API_KEY, 'content-type': 'application/json' }, body: JSON.stringify({ phoneNumber: '+' + phone, variables: { otp: sms.otp, appName: 'Sparefixer' } }), signal: AbortSignal.timeout(4000) }).catch(() => null);
  if (!r?.ok) { console.error('The SMS service refused a code:', r?.status); throw new Problem('The code could not be sent. Try again in a minute.', 502); }
  return {};
});
