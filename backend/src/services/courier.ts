// Shiprocket, for orders outside the reach of Sparefixer's own partners. Off until SHIPROCKET_EMAIL and SHIPROCKET_PASSWORD are set.
import { env } from '../config.ts';
import { all, one, tx, type Row } from '../db.ts';
import type { Me } from '../middleware/auth.ts';
import { notFound, Problem } from '../utils/errors.ts';
import { step } from './orders.ts';

export const courierOn = !!(env.SHIPROCKET_EMAIL && env.SHIPROCKET_PASSWORD);
let pass = { token: '', until: 0 };
async function call(method: string, path: string, body?: Row, auth = true): Promise<Row> {
  if (auth && pass.until < Date.now()) pass = { token: (await call('POST', 'auth/login', { email: env.SHIPROCKET_EMAIL, password: env.SHIPROCKET_PASSWORD }, false)).token, until: Date.now() + 8 * 86400000 };
  const r = await fetch(`${env.SHIPROCKET_API_URL}/v1/external/${path}`, { method, headers: { 'content-type': 'application/json', ...(auth && { authorization: `Bearer ${pass.token}` }) }, body: body && JSON.stringify(body), signal: AbortSignal.timeout(20000) }).catch(() => { throw new Problem('Shiprocket is not answering. Try again in a minute.', 503); });
  const data = (await r.json().catch(() => ({}))) as Row;
  if (!r.ok) throw new Problem(`Shiprocket refused it: ${data.message || r.status}`, 502);
  return data;
}
// The pickup address must exist in the Shiprocket account under the shop's page address, which is unique.
export async function sendToCourier(me: Me, ref: string, box: { weightKg: number; length: number; breadth: number; height: number }) {
  if (!courierOn) throw new Problem('Shiprocket is not set up on the server yet', 409);
  const so = await one(`select so.*, o.address, o.phone, o.payment_method, o.placed_at, p.email, s.slug, sh.status as ship from seller_orders so join orders o on o.id = so.order_id join profiles p on p.id = o.user_id join shops s on s.id = so.shop_id join shipments sh on sh.seller_order_id = so.id where so.ref = $1`, [ref]);
  if (!so) throw notFound('That delivery');
  if (so.status !== 'packed' || so.ship !== 'unassigned') throw new Problem('Only a packed order without a partner can go to Shiprocket', 409);
  const items = await all('select name, part_no, qty, price_paise, hsn from order_items where seller_order_id = $1', [so.id]), a = so.address;
  const made = await call('POST', 'orders/create/adhoc', { order_id: so.ref, order_date: so.placed_at.toISOString().slice(0, 16).replace('T', ' '), pickup_location: so.slug, billing_customer_name: a.name, billing_last_name: '', billing_address: a.line, billing_address_2: a.landmark, billing_city: a.city, billing_pincode: a.pin, billing_state: a.state, billing_country: 'India', billing_email: so.email || '', billing_phone: so.phone, shipping_is_billing: true,
    order_items: items.map((i) => ({ name: i.name, sku: i.part_no, units: i.qty, selling_price: i.price_paise / 100, hsn: i.hsn })), payment_method: so.payment_method === 'cod' ? 'COD' : 'Prepaid', sub_total: so.total_paise / 100, length: box.length, breadth: box.breadth, height: box.height, weight: box.weightKg });
  const label = await call('POST', 'courier/assign/awb', { shipment_id: made.shipment_id }), awb = label.response?.data?.awb_code, name = label.response?.data?.courier_name || 'Shiprocket';
  if (!awb) throw new Problem('Shiprocket took the order but gave no tracking number. Finish it in the Shiprocket panel.', 502);
  await tx(async (db) => {
    await db.query(`update shipments set status = 'accepted', courier = $2, courier_ref = $3, tracking_url = $4 where seller_order_id = $1`, [so.id, name, String(made.shipment_id), `https://shiprocket.co/tracking/${awb}`]);
    await db.query('update seller_orders set courier = $2, tracking_no = $3 where id = $1', [so.id, name, awb]);
    await step(db, so.id, 'packed', 'shipped', me.id, `${name} ${awb}`);
  });
}
