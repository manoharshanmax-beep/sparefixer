// Prepares an attack test (DAST) on a throwaway copy of the site, and reads its result. Used by .github/workflows/checks.yml.
//   node tools/attack.mjs prepare http://127.0.0.1:8787   makes a test shop and writes what ZAP needs into zap/
//   node tools/attack.mjs read zap/pages.json zap/api.json   lists the findings, and fails on a medium or high one that is not explained below
// It refuses any address that is not on this computer, so it can never run against sparefixer.com.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';

// Looked at and accepted: the name ZAP gives it, and why.
const EXPLAINED = {
  'CSP: style-src unsafe-inline': 'The map and the 3D view write styles into the page. Scripts are not allowed that way.',
};
const [what, ...rest] = process.argv.slice(2);
if (what === 'prepare') {
  const site = rest[0]; if (!/^http:\/\/(127\.0\.0\.1|localhost):\d+$/.test(site)) throw Error('Only a copy on this computer may be attacked.');
  const ask = async (method, path, body, cookie) => { const r = await fetch(`${site}/api/${path}`, { method, headers: { origin: site, 'content-type': 'application/json', ...(cookie && { cookie }) }, body: body && JSON.stringify(body) }), d = await r.json(); if (!r.ok) throw Error(`${path}: ${d.error}`); return { ...d, cookie: r.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ') }; };
  const boss = (await ask('POST', 'setup', { code: 'ATTACK-TEST-SETUP-CODE', name: 'Test admin', email: 'admin@example.com', phone: '9000000001', password: 'only for this test' })).cookie;
  const shop = { name: 'Test shop', owner: 'Test', kinds: ['parts'], groups: ['parts'], phone: '9000000002', opens: '09:00', closes: '20:00', days: ['Mon'], address: '1 Test Street', city: 'Madurai', state: 'Tamil Nadu', pin: '625001', point: { lat: 9.92, lng: 78.12 } }, part = { name: 'Oil filter', brand: 'Test', partNo: 'T1', cat: 'filters', sub: 'Oil filters', price: 100, mrp: 120, stock: 5, rules: [], universal: true, shopId: 'shop-1' };
  await ask('PUT', 'records/shops/shop-1', shop, boss); await ask('PUT', 'records/products/sp-1', part, boss);
  const { shown } = await ask('POST', 'code', { phone: '9000000003', role: 'customer' }), customer = (await ask('POST', 'verify', { phone: '9000000003', role: 'customer', code: shown })).cookie;
  const checkout = await ask('POST', 'shop/checkout', { items: [{ offerId: 'sp-1', qty: 1, vehicle: null }] }, customer);
  // Every address of the server, with a request that works, so the attack starts from there.
  const body = (example) => ({ requestBody: { content: { 'application/json': { schema: { type: 'object', properties: Object.fromEntries(Object.entries(example).map(([k, v]) => [k, typeof v === 'string' ? { type: 'string', example: v } : typeof v === 'number' ? { type: 'number', example: v } : { example: v }])) }, example } } } }), ok = { responses: { 200: { description: 'ok' } } };
  const paths = {}, add = (method, path, example) => { const names = [...path.matchAll(/\{(\w+)=([^}]+)\}/g)], at = '/api/' + path.replace(/\{(\w+)=[^}]+\}/g, '{$1}'); (paths[at] ||= {})[method] = { ...ok, ...(names.length && { parameters: names.map(([, name, value]) => ({ name, in: 'path', required: true, schema: { type: 'string' }, example: value })) }), ...(example && body(example)) }; };
  add('get', 'data'); add('get', 'log'); add('get', 'photos/{id=web-000000000000000000000000}'); add('get', 'bill/{ref=SF1:shop-1}'); add('get', 'shop/orders'); add('get', 'shop/orders/{id=SF1}'); add('get', `shop/checkout/{id=${checkout.id}}`); add('get', 'accounts/{id=acc-1}'); add('get', 'backup');
  add('post', 'login', { email: 'nobody@example.com', password: 'a wrong password' }); add('post', 'forgot', { by: 'email', to: 'nobody@example.com' }); add('post', 'proof', { by: 'recovery', to: 'nobody@example.com', code: 'AAAAA' }); add('post', 'reset', { pass: 'x', password: 'a wrong password' }); add('post', 'code', { phone: '9000000004', role: 'customer' }); add('post', 'verify', { phone: '9000000004', role: 'customer', code: '000000' }); add('post', 'setup', { code: 'WRONG-CODE-WRONG-CODE', name: 'x y', email: 'x@example.com', password: 'a long password' });
  add('post', 'news', { endpoint: 'https://example.com/device' }); add('post', 'push', { endpoint: 'https://example.com/device' });
  add('post', 'reports', { kind: 'support', ref: 'support', label: 'Help', reason: 'Question', text: 'Where is my order?', by: 'Test' }); add('put', 'records/shops/{id=shop-1}', shop); add('put', 'records/products/{id=sp-1}', part); add('put', 'records/settings/{id=site}', { notice: 'Hello', returnDays: '7' }); add('put', 'records/notices/{id=note-1}', { to: 'acc-1', text: 'Hello', link: '/seller' });
  add('put', 'mine', { at: 1, cart: [], addresses: [] }); add('post', 'shop/checkout', { items: [{ offerId: 'sp-1', qty: 1 }] }); add('post', 'shop/orders/{id=SF1}/cancel', { reason: 'Ordered by mistake' }); add('post', 'razorpay', { payload: {}, created_at: 1 });
  mkdirSync('zap', { recursive: true });
  writeFileSync('zap/openapi.json', JSON.stringify({ openapi: '3.0.0', info: { title: 'Sparefixer server', version: '1' }, servers: [{ url: site }], paths }));
  // Signed in as the test admin, and sent as if from the site itself, or every change would be refused at the door.
  const set = (n, header, value) => `replacer.full_list(${n}).description=${header}\nreplacer.full_list(${n}).enabled=true\nreplacer.full_list(${n}).matchtype=REQ_HEADER\nreplacer.full_list(${n}).matchstr=${header}\nreplacer.full_list(${n}).regex=false\nreplacer.full_list(${n}).replacement=${value}\n`;
  writeFileSync('zap/options.prop', set(0, 'Cookie', boss) + set(1, 'Origin', site) + 'scanner.maxScanDurationInMins=12\nscanner.maxRuleDurationInMins=2\n');
  console.log(`The copy is filled. ${Object.keys(paths).length} addresses of the server are listed for the attack.`);
} else {
  let bad = 0; const level = ['info', 'low', 'medium', 'high'], seen = new Set();
  for (const file of rest) for (const s of JSON.parse(readFileSync(file, 'utf8')).site || []) for (const a of s.alerts || []) {
    const key = a.pluginid + a.riskcode + a.name; if (seen.has(key)) continue; seen.add(key);
    const why = EXPLAINED[a.name], fails = +a.riskcode >= 2 && !why; bad += fails;
    console.log(`${fails ? 'FIX ' : why ? 'known' : 'note'} ${level[a.riskcode].padEnd(6)} ${a.pluginid} ${a.name}, ${a.count} times${why ? `\n      ${why}` : ''}`); for (const i of (a.instances || []).slice(0, fails ? 5 : 1)) console.log(`      ${i.method} ${i.uri} ${(i.param || '').slice(0, 60)} ${(i.evidence || '').slice(0, 100)}`);
  }
  console.log(bad ? `${bad} findings have to be fixed or explained in tools/attack.mjs.` : 'Nothing that has to be fixed.'); process.exit(bad ? 1 : 0);
}
