import { createHmac, randomInt, timingSafeEqual } from 'node:crypto';
import { z } from 'zod';
import { env } from '../config.ts';

export const rupees = (paise: number | null | undefined) => (paise == null ? null : paise / 100);
export const paise = (rs: number) => Math.round(rs * 100);
export const inr = (p: number) => '₹' + (p / 100).toLocaleString('en-IN', { minimumFractionDigits: p % 100 ? 2 : 0 });

const LETTERS = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ'; // nothing that looks like another letter
export const newRef = (prefix: string, size = 8) => prefix + Array.from({ length: size }, () => LETTERS[randomInt(LETTERS.length)]).join('');
export const kebab = (s: string) => s.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 80);
export const partKey = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');
export const hmac = (text: string, secret = env.APP_SECRET) => createHmac('sha256', secret).update(text).digest('hex');
export const same = (a: string, b: string) => { const x = Buffer.from(a), y = Buffer.from(b); return x.length === y.length && timingSafeEqual(x, y); };

// ---- Shapes used by many endpoints ----
export const uuid = z.uuid();
export const text = (max: number, min = 0) => z.string().trim().min(min, min === 1 ? 'This is needed' : `Use at least ${min} characters`).max(max, `Use at most ${max} characters`);
export const phone = z.string().transform((v, ctx) => {
  const n = v.replace(/[\s-]/g, '').replace(/^(\+?91|0)(?=\d{10}$)/, '');
  if (!/^[6-9]\d{9}$/.test(n)) { ctx.addIssue({ code: 'custom', message: 'Enter a 10-digit Indian mobile number' }); return z.NEVER; }
  return n;
});
export const pin = z.string().trim().regex(/^[1-9]\d{5}$/, 'Enter a 6-digit PIN code');
export const money = z.number().positive('Enter an amount above zero').max(1e7, 'That amount is too large');
export const point = z.object({ lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180) });
export const gstin = z.string().trim().toUpperCase().regex(/^(\d{2}[A-Z]{5}\d{4}[A-Z][A-Z\d]Z[A-Z\d])?$/, 'A GST number has 15 characters, like 33ABCDE1234F1Z5');
export const page = z.object({ page: z.coerce.number().int().min(1).max(10000).default(1), size: z.coerce.number().int().min(1).max(100).default(24) });
export const vehicleShape = z.object({
  type: text(30, 1), make: text(80, 1), model: text(120, 1), year: z.coerce.number().int().min(1950).max(2100),
  gen: text(120).default(''), generation: text(120).default(''), fuel: text(30).default(''), engine: text(60).default(''), trans: text(30).default(''), variant: text(120).default(''),
});
export type Vehicle = z.infer<typeof vehicleShape>;
// The same text for the same vehicle, on the website and here.
export const vehicleKeyOf = (v: Vehicle | null | undefined) => (v ? [v.type, v.make, v.model, v.year, v.gen, v.generation, v.fuel, v.engine, v.trans, v.variant].join('|') : '');
