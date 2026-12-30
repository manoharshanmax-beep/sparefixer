// Alerts on a phone or computer, also while the site is closed. No outside account or key is needed: the server makes its own pair of keys once.
// The browser's maker (Google, Mozilla, Apple or Microsoft) only passes on “look now”. What happened is then asked from this server, so nobody in between can read it.
import { problem } from './log.js';
import { Refused } from './rules.js';

// Where browsers let themselves be called. Any other address is refused, so nobody can make the server call something else.
const BROWSERS = /^(fcm\.googleapis\.com|jmt17\.google\.com|[\w.-]+\.push\.services\.mozilla\.com|[\w.-]+\.push\.apple\.com|[\w.-]+\.notify\.windows\.com)$/;
const CURVE = { name: 'ECDSA', namedCurve: 'P-256' };
const b64 = (b) => btoa(typeof b === 'string' ? b : String.fromCharCode(...new Uint8Array(b))).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
const idOf = async (endpoint) => 'push-' + b64(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(String(endpoint)))).slice(0, 32);

export async function keys(site) {
  const saved = () => { const r = site.one("SELECT v FROM meta WHERE k = 'push'"); return r && JSON.parse(r.v); };
  if (saved()) return saved();
  const pair = await crypto.subtle.generateKey(CURVE, true, ['sign', 'verify']), made = JSON.stringify({ open: b64(await crypto.subtle.exportKey('raw', pair.publicKey)), own: await crypto.subtle.exportKey('jwk', pair.privateKey) });
  site.sql.exec("INSERT OR IGNORE INTO meta VALUES ('push', ?)", made); // of two made at the same moment the first counts
  return saved();
}
export async function turnOn(site, me, endpoint) {
  const url = URL.canParse(String(endpoint)) && new URL(endpoint);
  if (!url || url.protocol !== 'https:' || url.port || !BROWSERS.test(url.hostname) || endpoint.length > 1000) throw new Refused('This browser cannot get alerts');
  const id = await idOf(endpoint), old = site.read('push', id), known = old?.account === me.id;
  if (!known) site.limit('push ' + me.id, 20, 60);
  site.write('push', { id, endpoint, account: me.id, session: me.session, at: Date.now(), told: known ? old.told : Date.now(), hello: known ? !!old.hello : true });
  site.sql.exec("DELETE FROM records WHERE store = 'push' AND json_extract(body, '$.account') = ?1 AND id NOT IN (SELECT id FROM records WHERE store = 'push' AND json_extract(body, '$.account') = ?1 ORDER BY json_extract(body, '$.at') DESC LIMIT 10)", me.id);
  if (!known) site.bell(me.id); // the first one says hello, so it is clear at once that it works
}
export async function turnOff(site, me, endpoint) { site.sql.exec("DELETE FROM records WHERE store = 'push' AND id = ? AND json_extract(body, '$.account') = ?", await idOf(endpoint), me.id); }

// What this device was not told yet, the newest first.
const fresh = (site, device) => site.all("SELECT body FROM records WHERE store = 'notices' AND json_extract(body, '$.to') = ? AND json_extract(body, '$.at') > ? ORDER BY json_extract(body, '$.at') DESC LIMIT 3", device.account, device.told).map((r) => JSON.parse(r.body)).filter((n) => !n.read).concat(device.hello ? { id: 'hello', text: 'Alerts are on for this device. New messages arrive like this one.', at: device.told } : []);
// The device asks with its own secret address, so an order also rings after the sign-in ran out.
export async function news(site, endpoint) {
  const device = site.read('push', await idOf(endpoint));
  if (!device || !site.one('SELECT id FROM accounts WHERE id = ? AND blocked = 0', device.account)) return [];
  const list = fresh(site, device);
  if (list.length) site.write('push', { ...device, told: list[0].at, hello: false });
  return list.map(({ id, text, link }) => ({ id, text, link }));
}

const passes = async (site, origin) => {
  const { open, own } = await keys(site), key = await crypto.subtle.importKey('jwk', own, CURVE, false, ['sign']);
  const words = [{ typ: 'JWT', alg: 'ES256' }, { aud: origin, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: 'https://sparefixer.com' }].map((x) => b64(JSON.stringify(x))).join('.');
  return `vapid t=${words}.${b64(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, new TextEncoder().encode(words)))}, k=${open}`;
};
export async function ring(site, people) {
  const devices = people.flatMap((to) => site.all("SELECT body FROM records WHERE store = 'push' AND json_extract(body, '$.account') = ?", to).map((r) => JSON.parse(r.body))).filter((d) => fresh(site, d).length);
  await Promise.all(devices.map(async (d) => {
    const r = await fetch(d.endpoint, { method: 'POST', headers: { authorization: await passes(site, new URL(d.endpoint).origin), ttl: '86400', urgency: 'high' }, signal: AbortSignal.timeout(15000) }).catch((e) => ({ status: e.name }));
    if ([404, 410].includes(r.status)) site.sql.exec("DELETE FROM records WHERE store = 'push' AND id = ?", d.id); // switched off in the browser, or the browser is gone
    else if (!r.ok) problem('Alert service answered', r.status);
  }));
}
