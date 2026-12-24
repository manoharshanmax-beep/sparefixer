// The switches an administrator sets on the site, like the delivery area and whether real orders are open.
import { z } from 'zod';
import { razorpayOn, razorpayTest } from '../config.ts';
import { all, pool, type Row } from '../db.ts';
import type { Me } from '../middleware/auth.ts';
import { Problem } from '../utils/errors.ts';
import { forget, remember } from '../utils/cache.ts';

const amount = z.number().int().min(0).max(1e9).nullable();
export const SETTINGS = {
  delivery_pins: z.array(z.string().regex(/^[1-9]\d{1,5}$/, 'Use the start of a PIN code, like 6250')).max(2000), delivery_area: z.string().max(200),
  delivery_fee_paise: amount, free_delivery_over_paise: amount, cod_enabled: z.boolean(), online_payment_enabled: z.boolean(), orders_open: z.boolean(),
  return_days: z.number().int().min(0).max(90), commission_bps: z.number().int().min(0).max(5000), delivery_partner_fee_paise: z.number().int().min(0).max(1e7), notice: z.string().max(300),
} as const;
type Settings = { [K in keyof typeof SETTINGS]: z.infer<(typeof SETTINGS)[K]> };
export const settings = (): Promise<Settings> => remember('settings', 30, async () => Object.fromEntries((await all('select key, value from system_settings')).map((r) => [r.key, r.value])) as Settings);
export async function publicSettings() {
  const s = await settings(), rs = (p: number | null) => (p == null ? null : p / 100);
  return { deliveryArea: s.delivery_area, deliveryPins: s.delivery_pins, deliveryFee: rs(s.delivery_fee_paise), freeDeliveryOver: rs(s.free_delivery_over_paise), cod: s.cod_enabled, online: s.online_payment_enabled && razorpayOn, paymentTest: razorpayTest, ordersOpen: s.orders_open, returnDays: s.return_days, notice: s.notice };
}
export async function saveSettings(me: Me, d: Row) {
  for (const [key, value] of Object.entries(d)) {
    const shape = SETTINGS[key as keyof typeof SETTINGS];
    if (!shape) throw new Problem(`There is no setting called ${key}`);
    const r = shape.safeParse(value);
    if (!r.success) throw new Problem(`${key}: ${r.error.issues[0].message}`, 422);
    if (key === 'online_payment_enabled' && value && !razorpayOn) throw new Problem('Add the Razorpay keys to the server first');
    if (key === 'orders_open' && value && razorpayOn && razorpayTest && (d.online_payment_enabled ?? (await settings()).online_payment_enabled)) throw new Problem('Razorpay is still in test mode, so real orders would not be paid. Turn online payment off, or add live keys first.');
    await pool.query('update system_settings set value = $2, updated_by = $3 where key = $1', [key, JSON.stringify(value), me.id]);
  }
  await forget('settings');
  return settings();
}
export const delivers = (pins: string[], pin: string) => pins.some((p) => pin.startsWith(p));
