// Invoices, commission and what each shop is owed.
import PDFDocument from 'pdfkit';
import { all, one, tx, type Db, type Row } from '../db.ts';
import { mayAdmin, needShop, shopsOf, type Me } from '../middleware/auth.ts';
import { notFound, Problem } from '../utils/errors.ts';
import { rupees } from '../utils/values.ts';
import { admins, notify, shopPeople } from './messages.ts';
import { settings } from './settings.ts';

const fiscalYear = (d = new Date()) => { const y = d.getFullYear() - (d.getMonth() < 3 ? 1 : 0); return `${String(y).slice(2)}-${String(y + 1).slice(2)}`; };
// One number after another for each shop and year, without gaps, as the GST rules ask.
export async function issueInvoice(db: Db, sellerOrderId: string) {
  if (await one('select 1 from invoices where seller_order_id = $1', [sellerOrderId], db)) return;
  const so = (await one('select so.*, o.address, o.ref as order_ref, o.payment_method, o.placed_at, o.is_test, s.name as shop, s.gstin, s.phone as shop_phone, l.address as shop_address, l.city as shop_city, l.state as shop_state, l.pin as shop_pin from seller_orders so join orders o on o.id = so.order_id join shops s on s.id = so.shop_id join shop_locations l on l.shop_id = s.id where so.id = $1', [sellerOrderId], db))!;
  const items = await all('select name, maker, part_no, hsn, gst_bps, qty, price_paise, discount_paise, total_paise from order_items where seller_order_id = $1 order by name', [sellerOrderId], db), year = fiscalYear();
  const n = (await one('insert into invoice_numbers (shop_id, year, last) values ($1, $2, 1) on conflict (shop_id, year) do update set last = invoice_numbers.last + 1 returning last', [so.shop_id, year], db))!.last;
  const data = { seller: { name: so.shop, gstin: so.gstin, phone: so.shop_phone, address: [so.shop_address, so.shop_city, so.shop_state, so.shop_pin].join(', '), state: so.shop_state }, buyer: so.address, orderRef: so.order_ref, partRef: so.ref, placedAt: so.placed_at, payment: so.payment_method, test: so.is_test, items, subtotal: so.subtotal_paise, discount: so.discount_paise, shipping: so.shipping_paise, total: so.total_paise };
  await db.query('insert into invoices (number, shop_id, order_id, seller_order_id, data) values ($1, $2, $3, $4, $5)', [`SF/${year}/${String(n).padStart(4, '0')}`, so.shop_id, so.order_id, sellerOrderId, JSON.stringify(data)]);
}
export async function invoicePdf(me: Me, partRef: string): Promise<{ name: string; pdf: Buffer }> {
  const v = await one('select i.*, o.user_id from invoices i join seller_orders so on so.id = i.seller_order_id join orders o on o.id = i.order_id where so.ref = $1', [partRef]);
  if (!v || (v.user_id !== me.id && !mayAdmin(me, 'orders') && !(await shopsOf(me)).some((s) => s.id === v.shop_id))) throw notFound('That invoice');
  const d = v.data as Row, rs = (p: number) => 'Rs. ' + (p / 100).toLocaleString('en-IN', { minimumFractionDigits: 2 }), doc = new PDFDocument({ size: 'A4', margin: 48, info: { Title: `Invoice ${v.number}` } }), parts: Buffer[] = [];
  doc.on('data', (x) => parts.push(x));
  const done = new Promise<void>((ok) => doc.on('end', ok)), left = 48, width = 499;
  // GST is worked out only when the shop has a GST number and gave the rate. Otherwise the invoice says so.
  const taxed = !!d.seller.gstin && d.items.every((i: Row) => i.gst_bps != null), local = d.seller.state === d.buyer.state;
  doc.font('Helvetica-Bold').fontSize(20).fillColor('#171b20').text('Spare', { continued: true }).fillColor('#ff5a1f').text('fixer');
  doc.fillColor('#171b20').fontSize(15).text(taxed ? 'Tax invoice' : 'Invoice', left, 48, { width, align: 'right' }).font('Helvetica').fontSize(10).fillColor('#444').text(`${v.number}\n${new Date(v.issued_at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' })}\nOrder ${d.partRef}`, { width, align: 'right' });
  if (d.test) doc.fillColor('#b00').text('Test order. This is not a bill.', left, 78);
  const y = 130, box = (title: string, lines: string[], x: number) => { doc.font('Helvetica-Bold').fillColor('#171b20').text(title, x, y, { width: 240 }).font('Helvetica').fillColor('#333').text(lines.filter(Boolean).join('\n'), { width: 240 }); return doc.y; };
  const end = Math.max(box('Sold by', [d.seller.name, d.seller.address, d.seller.phone, d.seller.gstin ? `GSTIN ${d.seller.gstin}` : 'Not registered for GST'], left), box('Sold to', [d.buyer.name, d.buyer.line, d.buyer.landmark, `${d.buyer.city}, ${d.buyer.state} ${d.buyer.pin}`, d.buyer.phone], 310));
  const cols: [string, number, number, 'left' | 'right'][] = [['Part', left, 215, 'left'], ['HSN', 268, 50, 'left'], ['Qty', 318, 30, 'right'], ['Price', 350, 72, 'right'], ['GST', 424, 38, 'right'], ['Amount', 464, 83, 'right']];
  let row = end + 20;
  const line = (cells: string[], bold = false) => { doc.font(bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(9.5).fillColor('#222'); const h = Math.max(...cells.map((c, i) => doc.heightOfString(c || ' ', { width: cols[i][2] }))); if (row + h > 770) { doc.addPage(); row = 48; } cells.forEach((c, i) => doc.text(c, cols[i][1], row, { width: cols[i][2], align: cols[i][3] })); row += h + 7; doc.moveTo(left, row - 3).lineTo(left + width, row - 3).strokeColor('#ddd').stroke(); };
  line(cols.map((c) => c[0]), true);
  for (const i of d.items) line([`${i.name}\n${i.maker} ${i.part_no}`, i.hsn || '', String(i.qty), rs(i.price_paise), i.gst_bps == null ? '' : `${i.gst_bps / 100}%`, rs(i.price_paise * i.qty)]);
  const sum = (label: string, amount: string, bold = false) => { if (row > 770) { doc.addPage(); row = 48; } doc.font(bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(bold ? 12 : 10).fillColor('#222').text(label, 300, row + 4, { width: 150, align: 'right' }).text(amount, 455, row + 4, { width: 92, align: 'right' }); row += bold ? 22 : 17; };
  sum('Parts', rs(d.subtotal));
  if (d.discount) sum('Discount', '- ' + rs(d.discount));
  if (d.shipping) sum('Delivery', rs(d.shipping));
  if (taxed) { const tax = d.items.reduce((n: number, i: Row) => n + Math.round((i.total_paise * i.gst_bps) / (10000 + i.gst_bps)), 0); if (local) { sum('CGST included', rs(Math.floor(tax / 2))); sum('SGST included', rs(Math.ceil(tax / 2))); } else sum('IGST included', rs(tax)); }
  sum('Total', rs(d.total), true);
  doc.font('Helvetica').fontSize(9).fillColor('#555').text(`${d.payment === 'cod' ? 'Cash on delivery.' : 'Paid online.'}${taxed ? '' : ' GST is not shown because the shop has not given a GST number or rate.'} Sold by the shop named above through sparefixer.com.`, left, row + 24, { width });
  doc.end(); await done;
  return { name: `${v.number.replaceAll('/', '-')}.pdf`, pdf: Buffer.concat(parts) };
}

// ---- What a shop has earned and what is still to be paid out ----
// Sales count once the days for a return are over and nothing is open on the order.
const DUE = `from commissions c join seller_orders so on so.id = c.seller_order_id join orders o on o.id = so.order_id where c.settlement_id is null and c.shop_id = $1 and so.delivered_at < now() - make_interval(days => $2) and so.status <> 'return_requested' and not exists (select 1 from refunds r where r.seller_order_id = so.id and r.status in ('pending', 'processing'))`;
async function due(db: Db | undefined, shopId: string, days: number) {
  const s = (await one(`select count(*)::int as orders, coalesce(sum(c.base_paise), 0) as sales, coalesce(sum(c.amount_paise), 0) as commission, coalesce(sum((select sum(p.amount_paise) from payments p where p.seller_order_id = so.id and p.collected_by = 'shop')), 0) as collected ${DUE}`, [shopId, days], db))!;
  const r = (await one(`select coalesce(sum(r.amount_paise), 0) as amount, coalesce(sum(round(r.amount_paise * c.bps / 10000.0)), 0) as commission from refunds r join commissions c on c.seller_order_id = r.seller_order_id where c.shop_id = $1 and r.status = 'processed' and r.settlement_id is null`, [shopId], db))!;
  // Commission is not kept on parts that came back.
  const commission = s.commission - r.commission;
  return { orders: s.orders as number, sales: s.sales as number, refunds: r.amount as number, commission, collected: s.collected as number, net: s.sales - r.amount - commission - s.collected };
}
const dueJson = (d: Row) => ({ orders: d.orders, sales: rupees(d.sales), refunds: rupees(d.refunds), commission: rupees(d.commission), collected: rupees(d.collected), net: rupees(d.net) });
const paidJson = (s: Row) => ({ id: s.id, shopId: s.shop_id, shop: s.shop, orders: s.orders, sales: rupees(s.sales_paise), refunds: rupees(s.refunds_paise), commission: rupees(s.commission_paise), collected: rupees(s.collected_paise), net: rupees(s.net_paise), status: s.status, reference: s.reference, at: s.created_at, paidAt: s.paid_at });
export async function earnings(me: Me, shopId: string) {
  await needShop(me, shopId, 'owner', 'payments');
  const days = (await settings()).return_days;
  const waiting = (await one(`select coalesce(sum(base_paise - amount_paise), 0) as n from commissions where shop_id = $1 and settlement_id is null`, [shopId]))!.n;
  return { returnDays: days, ready: dueJson(await due(undefined, shopId, days)), notSettled: rupees(waiting), history: (await all('select * from settlements where shop_id = $1 order by created_at desc', [shopId])).map(paidJson) };
}
export async function settlements() {
  const days = (await settings()).return_days, shops = await all('select distinct c.shop_id as id, s.name from commissions c join shops s on s.id = c.shop_id where c.settlement_id is null');
  const ready = [];
  for (const s of shops) { const d = await due(undefined, s.id, days); if (d.orders || d.refunds) ready.push({ shopId: s.id, shop: s.name, ...dueJson(d) }); }
  return { ready, history: (await all('select t.*, s.name as shop from settlements t join shops s on s.id = t.shop_id order by t.created_at desc limit 500')).map(paidJson) };
}
export async function settleShop(me: Me, shopId: string) {
  const days = (await settings()).return_days;
  await tx(async (db) => {
    await db.query('select 1 from shops where id = $1 for update', [shopId]); // one settlement at a time for a shop
    const d = await due(db, shopId, days);
    if (!d.orders && !d.refunds) throw new Problem('There is nothing to settle yet', 409);
    const s = (await one('insert into settlements (shop_id, up_to, orders, sales_paise, refunds_paise, commission_paise, collected_paise, net_paise, created_by) values ($1, now(), $2, $3, $4, $5, $6, $7, $8) returning id', [shopId, d.orders, d.sales, d.refunds, d.commission, d.collected, d.net, me.id], db))!;
    await db.query(`update commissions set settlement_id = $3 where id in (select c.id ${DUE})`, [shopId, days, s.id]);
    await db.query(`update refunds r set settlement_id = $2 from commissions c where c.seller_order_id = r.seller_order_id and c.shop_id = $1 and r.status = 'processed' and r.settlement_id is null`, [shopId, s.id]);
  });
  return settlements();
}
export async function markPaid(id: string, reference: string) {
  await tx(async (db) => {
    const s = await one(`update settlements set status = 'paid', reference = $2, paid_at = now() where id::text = $1 and status = 'due' returning *`, [id, reference], db);
    if (!s) throw new Problem('That settlement is already paid, or does not exist', 409);
    await db.query(`insert into transactions (kind, amount_paise, shop_id, settlement_id) values ('settlement', $1, $2, $3)`, [-s.net_paise, s.shop_id, s.id]);
    await notify(db, await shopPeople(db, s.shop_id, 'orders'), 'money', `Rs. ${(s.net_paise / 100).toLocaleString('en-IN')} was paid out to your shop`, '/seller/earnings');
  });
  return settlements();
}
export { admins };
