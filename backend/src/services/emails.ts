// The emails Sparefixer sends. One plain layout in the site's steel and orange, with the words of each email below it.
import { env } from '../config.ts';

export const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
type Words = { subject: string; lines: string[]; button?: [string, string] };
const TEMPLATES = {
  welcome: () => ({ subject: 'Welcome to Sparefixer', lines: ['Your account is ready.', 'Save your vehicle once, and every page shows which parts are listed for it.'], button: ['Add your vehicle', '/account/vehicles'] }),
  order_placed: (d) => ({ subject: `Order ${d.ref} is placed`, lines: [`We have your order for ${d.items}.`, `Total: ${d.total}. ${d.payment}.`, 'We will write again when the shop accepts it.'], button: ['View order', `/account/orders/${d.ref}`] }),
  payment_received: (d) => ({ subject: `Payment received for order ${d.ref}`, lines: [`We received ${d.total}.`, 'The shop has been told and will pack your order.'], button: ['View order', `/account/orders/${d.ref}`] }),
  order_update: (d) => ({ subject: `Order ${d.ref}: ${d.status}`, lines: [String(d.text)], button: ['View order', `/account/orders/${d.ref}`] }),
  refund: (d) => ({ subject: `Refund for order ${d.ref}`, lines: [String(d.text)], button: ['View order', `/account/orders/${d.ref}`] }),
  new_order: (d) => ({ subject: `New order ${d.ref} for ${d.shop}`, lines: [`${d.items}.`, `Total: ${d.total}. ${d.payment}.`, 'Accept it, or decline it if you cannot supply the part.'], button: ['Open the order', '/seller/orders'] }),
  low_stock: (d) => ({ subject: `Low stock: ${d.part}`, lines: [`${d.shop} has ${d.left} left of ${d.part}.`], button: ['Update stock', '/seller/inventory'] }),
  booking: (d) => ({ subject: String(d.title), lines: [String(d.text)], button: ['View booking', String(d.link)] }),
  shop_review: (d) => ({ subject: String(d.title), lines: [String(d.text)], button: ['Open my shops', '/seller/shops'] }),
  reply: (d) => ({ subject: String(d.title), lines: [String(d.text)], button: ['Read and answer', String(d.link)] }),
  alert: (d) => ({ subject: 'Sparefixer server error', lines: [String(d.where), String(d.message)] }),
} satisfies Record<string, (d: Record<string, unknown>) => Words>;
export type Template = keyof typeof TEMPLATES;

export function render(template: Template, data: Record<string, unknown>) {
  const w: Words = (TEMPLATES[template] as (d: Record<string, unknown>) => Words)(data), site = env.SITE_URL[0], hello = data.name ? `Hello ${data.name},` : 'Hello,';
  const html = `<!doctype html><html lang="en"><body style="margin:0;background:#e9ecef;font-family:Archivo,Arial,sans-serif;color:#1b1f24"><table role="presentation" width="100%" cellspacing="0" cellpadding="0"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="560" style="max-width:100%;background:#fff;border-radius:10px;overflow:hidden" cellspacing="0" cellpadding="0"><tr><td style="background:#171b20;padding:18px 28px;color:#fff;font-size:20px;font-weight:700">Spare<span style="color:#ff5a1f">fixer</span></td></tr>
<tr><td style="padding:28px;font-size:16px;line-height:1.55"><h1 style="font-size:20px;margin:0 0 16px">${esc(w.subject)}</h1><p style="margin:0 0 12px">${esc(hello)}</p>${w.lines.map((l) => `<p style="margin:0 0 12px">${esc(l)}</p>`).join('')}
${w.button ? `<p style="margin:22px 0 0"><a href="${esc(site + w.button[1])}" style="background:#c73a06;color:#fff;text-decoration:none;padding:12px 20px;border-radius:8px;display:inline-block;font-weight:600">${esc(w.button[0])}</a></p>` : ''}</td></tr>
<tr><td style="padding:18px 28px;background:#f4f6f8;color:#5a636d;font-size:13px">Sparefixer. Questions? Write to manohar@sparefixer.com. You can turn these emails off in your profile.</td></tr></table></td></tr></table></body></html>`;
  return { subject: w.subject, html, text: [hello, ...w.lines, w.button ? `${w.button[0]}: ${site}${w.button[1]}` : ''].filter(Boolean).join('\n\n') };
}
