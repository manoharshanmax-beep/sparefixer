// Every setting comes from the environment. `.env.example` explains each one.
import { z } from 'zod';

const blank = (v: unknown) => (v === '' ? undefined : v);
const optional = z.preprocess(blank, z.string().optional());
const Env = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().default(4000),
  API_URL: z.preprocess(blank, z.url().default('http://localhost:4000')),
  SITE_URL: z.string().default('http://localhost:5173').transform((s) => s.split(',').map((x) => x.trim().replace(/\/$/, ''))),
  DATABASE_URL: z.string({ error: 'DATABASE_URL is missing. Copy backend/.env.example to backend/.env and fill it in.' }).min(1),
  DATABASE_DIRECT_URL: optional,
  DATABASE_CA: optional,
  DATABASE_POOL: z.coerce.number().int().min(2).max(100).default(6),
  APP_SECRET: z.string({ error: 'APP_SECRET is missing. Use a long random text.' }).min(32, 'APP_SECRET must have at least 32 characters'),
  TRUST_PROXY: z.coerce.number().default(0),
  SUPABASE_URL: z.preprocess(blank, z.url().default('http://localhost:54321')).transform((s) => s.replace(/\/$/, '')),
  SUPABASE_SECRET_KEY: optional,
  SUPABASE_JWT_SECRET: optional,
  STORAGE: z.enum(['supabase', 'local']).default('local'),
  LOCAL_FILES: z.string().default('./uploads'),
  REDIS_URL: optional,
  RAZORPAY_KEY_ID: optional,
  RAZORPAY_KEY_SECRET: optional,
  RAZORPAY_WEBHOOK_SECRET: optional,
  RAZORPAY_API_URL: z.preprocess(blank, z.url().default('https://api.razorpay.com')),
  RAZORPAY_LIVE_APPROVED: optional,
  RESEND_API_KEY: optional,
  RESEND_API_URL: z.preprocess(blank, z.url().default('https://api.resend.com')),
  MAIL_FROM: z.string().default('Sparefixer <orders@sparefixer.com>'),
  ALERT_EMAIL: optional,
  STARTMESSAGING_API_KEY: optional,
  STARTMESSAGING_API_URL: z.preprocess(blank, z.url().default('https://api.startmessaging.com')),
  SMS_HOOK_SECRET: optional,
  FIREBASE_SERVICE_ACCOUNT: optional,
  OSRM_URL: z.preprocess(blank, z.url().default('https://router.project-osrm.org')),
  SHIPROCKET_EMAIL: optional,
  SHIPROCKET_PASSWORD: optional,
  SHIPROCKET_API_URL: z.preprocess(blank, z.url().default('https://apiv2.shiprocket.in')),
}).superRefine((e, ctx) => {
  const bad = (message: string) => ctx.addIssue({ code: 'custom', message });
  // Real money stays off until it is switched on in two places on purpose.
  if (e.RAZORPAY_KEY_ID?.startsWith('rzp_live_') && e.RAZORPAY_LIVE_APPROVED !== 'yes') bad('This is a live Razorpay key. Test everything with a test key first, then set RAZORPAY_LIVE_APPROVED=yes.');
  if (e.RAZORPAY_KEY_ID && !(e.RAZORPAY_KEY_SECRET && e.RAZORPAY_WEBHOOK_SECRET)) bad('Razorpay needs RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET and RAZORPAY_WEBHOOK_SECRET together.');
  if (e.STORAGE === 'supabase' && !e.SUPABASE_SECRET_KEY) bad('STORAGE=supabase needs SUPABASE_SECRET_KEY.');
  if (e.NODE_ENV === 'production' && e.STORAGE === 'local') bad('Set STORAGE=supabase in production. Files kept on the server are lost at the next deployment.');
});

const read = Env.safeParse(process.env);
if (!read.success) {
  console.error('The server cannot start:\n' + read.error.issues.map((i) => `- ${i.message.startsWith('Invalid') ? i.path.join('.') + ': ' + i.message : i.message}`).join('\n'));
  process.exit(1);
}
export const env = read.data;
export const isTest = env.NODE_ENV === 'test';
export const razorpayOn = !!env.RAZORPAY_KEY_ID;
export const razorpayTest = !env.RAZORPAY_KEY_ID?.startsWith('rzp_live_');
