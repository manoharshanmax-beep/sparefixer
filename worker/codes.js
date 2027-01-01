// Everything that carries a code or a warning to a person: email by Resend, WhatsApp by Meta's own Cloud API, SMS by StartMessaging.
// Their keys are secrets in Cloudflare (docs/LOGIN-AND-CODES.md). Without its key a way is off, and the site says so.
import { problem } from './log.js';
import { Refused } from './rules.js';

export const ways = (env) => ({ email: !!env.RESEND_API_KEY, phone: env.WHATSAPP_TOKEN && env.WHATSAPP_PHONE_ID ? 'WhatsApp' : env.SMS_KEY ? 'SMS' : '' });

// What a service says when it refuses can hold an address or a number, so only the admin's own test shows it. The log gets the status.
async function post(service, url, headers, body) {
  const r = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body), signal: AbortSignal.timeout(15000) }).catch((e) => ({ ok: false, status: e.name }));
  if (r.ok) return;
  const d = await r.json?.().catch(() => null), why = d?.error?.message || d?.message || '';
  problem(`${service} answered`, r.status);
  throw new Refused(`${service} did not send it (${r.status})${why ? ': ' + String(why).slice(0, 300) : ''}`, 502, { answer: r.status });
}
export const sms = (env, phone, code) => post('The SMS service', env.SMS_URL || 'https://api.startmessaging.com/otp/send', { 'x-api-key': env.SMS_KEY }, { phoneNumber: '+91' + phone, variables: { otp: code, appName: 'Sparefixer' } });
// Meta wants the code twice: in the text and in the “Copy code” button. The message itself is a template that Meta approved.
const whatsapp = (env, phone, code) => post('WhatsApp', `${env.WHATSAPP_URL || 'https://graph.facebook.com/v25.0'}/${env.WHATSAPP_PHONE_ID}/messages`, { authorization: 'Bearer ' + env.WHATSAPP_TOKEN },
  { messaging_product: 'whatsapp', recipient_type: 'individual', to: '91' + phone, type: 'template', template: { name: env.WHATSAPP_TEMPLATE || 'sparefixer_code', language: { code: env.WHATSAPP_LANGUAGE || 'en' }, components: [{ type: 'body', parameters: [{ type: 'text', text: code }] }, { type: 'button', sub_type: 'url', index: '0', parameters: [{ type: 'text', text: code }] }] } });
export const message = (env, phone, code) => (ways(env).phone === 'WhatsApp' ? whatsapp : sms)(env, phone, code);

// `text` is our own words only, never something a visitor typed.
export async function email(env, to, subject, text, code) {
  const html = `<div style="font:16px/1.5 Arial,sans-serif;color:#14181a;max-width:480px;margin:auto;padding:24px"><p style="font-size:20px;font-weight:bold;margin:0 0 16px">Spare<span style="color:#d90a0a">fixer</span></p>${code ? `<p style="font-size:34px;font-weight:bold;letter-spacing:8px;background:#f1f3f4;border-radius:10px;padding:16px;text-align:center;margin:0 0 16px">${code}</p>` : ''}<p style="margin:0">${text}</p></div>`;
  const send = (from) => post('The email service', env.RESEND_URL || 'https://api.resend.com/emails', { authorization: 'Bearer ' + env.RESEND_API_KEY }, { from, to: [to], subject, text: (code ? code + '\n\n' : '') + text, html });
  // Until sparefixer.com is verified at Resend (403), its test sender still reaches the owner of that Resend account.
  try { await send(env.EMAIL_FROM || 'Sparefixer <login@sparefixer.com>'); } catch (e) { if (e.more?.answer !== 403) throw e; await send('Sparefixer <onboarding@resend.dev>').catch(() => { throw e; }); }
}
