// Talking to the Sparefixer server and to Supabase sign-in. Used only when the site is built with VITE_API_URL.
import { AuthClient } from '@supabase/auth-js';
import { API, LIVE } from '../services/live.js';

const SUPABASE = (import.meta.env.VITE_SUPABASE_URL || '').replace(/\/$/, ''), KEY = import.meta.env.VITE_SUPABASE_KEY || '';
export const auth = LIVE ? new AuthClient({ url: SUPABASE + '/auth/v1', headers: { apikey: KEY, Authorization: `Bearer ${KEY}` }, storageKey: 'sparefixer:sign-in', persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, flowType: 'pkce' }) : null;
// Which ways of signing in are switched on in Supabase.
export const ways = () => (ways.asked ||= fetch(SUPABASE + '/auth/v1/settings', { headers: { apikey: KEY } }).then((r) => r.json()).then((s) => ({ google: !!s.external?.google, phone: !!s.external?.phone })).catch(() => { ways.asked = null; return { google: false, phone: false }; }));
const token = async () => (await auth.getSession()).data.session?.access_token || '';

// call('POST', '/orders', {...}) answers with the server's data, or throws its message.
export async function call(method, path, body) {
  const file = body instanceof Blob, t = await token();
  const r = await fetch(API + '/v1' + path, { method, headers: { ...(t && { authorization: `Bearer ${t}` }), ...(body !== undefined && { 'content-type': file ? 'application/octet-stream' : 'application/json' }) }, body: file ? body : body === undefined ? undefined : JSON.stringify(body), signal: AbortSignal.timeout(file ? 60000 : 30000) })
    .catch(() => { throw Error('No connection to Sparefixer. Check your internet and try again.'); });
  if ((r.headers.get('content-type') || '').includes('pdf')) return r.blob();
  const data = await r.json().catch(() => null);
  if (!r.ok || !data) throw Object.assign(Error((data?.error || 'Sparefixer is not answering. Try again in a minute.').replace(/^[a-z]\w*(\.\w+)*: /i, '')), { status: r.status, code: data?.code, details: data?.details });
  return data;
}

// ---- Live news from the server ----
const ears = new Set();
export const onNews = (fn) => { ears.add(fn); return () => ears.delete(fn); };
let socket = null, wanted = false, wait = 1000;
export async function listen() {
  wanted = true;
  if (socket) return;
  const s = socket = new WebSocket(API.replace(/^http/, 'ws') + '/v1/live');
  s.onopen = async () => { wait = 1000; const t = await token(); if (t && s.readyState === 1) s.send(JSON.stringify({ token: t })); };
  s.onmessage = (e) => { const m = JSON.parse(e.data); ears.forEach((fn) => fn(m)); };
  s.onclose = () => { if (socket === s) socket = null; if (wanted) setTimeout(listen, wait = Math.min(wait * 2, 30000)); };
}
export const listenAgain = () => { const s = socket; socket = null; if (s) { s.onclose = null; s.close(); } if (wanted) listen(); };

// Opens a file from the server, like an invoice, as a download.
export async function save(path, name) {
  const blob = await call('GET', path), a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
