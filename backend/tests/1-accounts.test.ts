import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { test } from 'node:test';
import { address, all, api, call, mails, newAdmin, newAuth, newPerson, one, PASSWORD, phonePerson, PNG, pool, sent, SMS_SECRET, socket, SWIFT, until, runJob } from './setup.ts';

test('register, confirm the email, sign in, change and reset the password', async () => {
  const asha = await newPerson('Asha Raman');
  const me = await asha.ok('GET', '/me');
  assert.equal(me.me.name, 'Asha Raman'); assert.deepEqual(me.me.roles, ['customer']); assert.equal(me.me.id, asha.id);
  const again = newAuth();
  assert.ok((await again.signInWithPassword({ email: asha.email, password: 'wrong password' })).error);
  const right = await again.signInWithPassword({ email: asha.email, password: PASSWORD });
  assert.equal(right.data.user!.id, asha.id); // the same permanent id every time
  // Forgotten password
  mails.length = 0;
  assert.equal((await again.resetPasswordForEmail(asha.email)).error, null);
  const code = mails[0].text!.match(/\b\d{6}\b/)![0];
  assert.equal((await again.verifyOtp({ email: asha.email, token: code, type: 'recovery' })).error, null);
  assert.equal((await again.updateUser({ password: 'a brand new password' })).error, null);
  assert.ok((await newAuth().signInWithPassword({ email: asha.email, password: PASSWORD })).error);
  assert.equal((await newAuth().signInWithPassword({ email: asha.email, password: 'a brand new password' })).error, null);
});

test('a token that is missing, broken, or signed by someone else opens nothing', async () => {
  const p = await newPerson('Bala');
  assert.equal((await call('GET', '/me')).status, 401);
  assert.equal((await call('GET', '/me', undefined, 'abc')).status, 401);
  const [h, b] = p.token.split('.');
  assert.equal((await call('GET', '/me', undefined, `${h}.${b}.${createHmac('sha256', 'another secret').update(`${h}.${b}`).digest('base64url')}`)).status, 401);
  assert.equal((await call('GET', '/me', undefined, Buffer.from('{"alg":"none"}').toString('base64url') + '.' + b + '.')).status, 401);
  assert.equal((await call('GET', '/products?q=brake', undefined, 'abc')).status, 200); // a guest page still works with an old token
});

test('two customers never see each other’s things, and everything is still there after signing out', async () => {
  const a = await newPerson('Customer One'), b = await newPerson('Customer Two');
  await a.ok('POST', '/me/vehicles', SWIFT);
  const home = await a.ok('POST', '/me/addresses', address);
  const part = (await all('select ref from products limit 3')).map((x) => x.ref);
  await a.ok('PUT', `/me/lists/wishlist/${part[0]}`); await a.ok('PUT', `/me/lists/compare/${part[1]}`); await a.ok('PUT', `/me/lists/recent/${part[2]}`);
  await a.ok('PUT', '/me/places/ov-123', { place: { name: 'A garage', point: { lat: 9, lng: 78 } } });
  await a.get('/products?q=clutch');
  assert.ok(await until(async () => (await a.ok('GET', '/me')).searches.includes('clutch')));
  const empty = await b.ok('GET', '/me');
  for (const k of ['vehicles', 'cart', 'wishlist', 'compare', 'recent', 'savedShops', 'searches', 'addresses']) assert.deepEqual(empty[k], [], k);
  // B knows the id of A's address and still cannot touch it.
  assert.equal((await b.put(`/me/addresses/${home.id}`, address)).status, 404);
  await b.del(`/me/addresses/${home.id}`);
  assert.equal((await a.ok('GET', '/me')).addresses.length, 1);
  await a.auth.signOut();
  const back = newAuth(); const s = await back.signInWithPassword({ email: a.email, password: PASSWORD }); a.token = s.data.session!.access_token;
  const kept = await a.ok('GET', '/me');
  assert.equal(kept.vehicles[0].model, 'Swift'); assert.equal(kept.vehicles[0].isDefault, true); assert.deepEqual(kept.wishlist, [part[0]]); assert.deepEqual(kept.compare, [part[1]]); assert.deepEqual(kept.recent, [part[2]]);
  assert.equal(kept.savedShops[0].id, 'ov-123'); assert.equal(kept.addresses[0].isDefault, true);
});

test('garage: impossible vehicles are refused, one is the default', async () => {
  const p = await newPerson('Garage');
  for (const [bad, why] of [[{ fuel: 'Diesel', year: 2025, gen: 'Swift' }, /not a fuel/], [{ year: 1980 }, /not made in/], [{ model: 'Nonsense' }, /do not know/], [{ engine: '9.9L' }, /not a.* engine/]] as const) { const r = await p.post('/me/vehicles', { ...SWIFT, engine: '', trans: '', variant: '', ...bad }); assert.equal(r.status, 422); assert.match(r.data.error, why); }
  await p.ok('POST', '/me/vehicles', SWIFT);
  const two = await p.ok('POST', '/me/vehicles', { ...SWIFT, year: 2023 });
  assert.equal(two.length, 2); assert.equal(two.filter((v: any) => v.isDefault).length, 1);
  const first = two.find((v: any) => v.year === 2022);
  assert.equal((await p.ok('PUT', '/me/vehicles/default', { id: first.rowId })).find((v: any) => v.isDefault).year, 2022);
  assert.equal((await p.ok('DELETE', `/me/vehicles/${first.rowId}`)).length, 1);
});

test('sign out on all devices ends every session at once', async () => {
  const p = await newPerson('Many Devices'), other = newAuth(), s = await other.signInWithPassword({ email: p.email, password: PASSWORD });
  await pool.query(`update profiles set created_at = created_at where id = $1`, [p.id]);
  await new Promise((r) => setTimeout(r, 2100)); // tokens count whole seconds
  const live = await socket(p.token);
  await p.ok('POST', '/me/sign-out-everywhere');
  assert.equal((await p.get('/me')).status, 401); assert.equal((await call('GET', '/me', undefined, s.data.session!.access_token)).status, 401);
  live.close();
});

test('sign in with a mobile number and a code by SMS', async () => {
  const raw = JSON.stringify({ user: { id: 'x', phone: '919876501234' }, sms: { otp: '123456' } }), time = String(Math.floor(Date.now() / 1000)), sign = (secret: string) => 'v1,' + createHmac('sha256', Buffer.from(secret.replace('v1,whsec_', ''), 'base64')).update(`msg_1.${time}.${raw}`).digest('base64');
  const hook = (signature: string, at = time) => fetch(api.url + '/hooks/send-sms', { method: 'POST', headers: { 'webhook-id': 'msg_1', 'webhook-timestamp': at, 'webhook-signature': signature }, body: raw });
  assert.equal((await hook('v1,wrong')).status, 401); assert.equal(sent.sms.length, 0);
  assert.equal((await hook(sign(SMS_SECRET), String(+time - 4000))).status, 401);
  assert.equal((await hook(sign(SMS_SECRET))).status, 200);
  assert.deepEqual(sent.sms[0], { phoneNumber: '+919876501234', variables: { otp: '123456', appName: 'Sparefixer' } });
  const p = await phonePerson('9876501234');
  const me = await p.ok('GET', '/me');
  assert.equal(me.me.phone, '9876501234'); assert.equal(me.me.name, 'Customer 1234');
});

test('profile, photo and account deletion', async () => {
  const p = await newPerson('Leaving Soon');
  const photo = await p.ok('POST', '/photos', new Uint8Array(PNG));
  assert.equal((await p.ok('PATCH', '/me', { name: 'New Name', phone: '+91 98765 00000', photo: photo.id })).photo, photo.id);
  const file = await fetch(photo.id); assert.equal(file.status, 200); assert.equal(file.headers.get('content-type'), 'image/webp');
  const other = await newPerson('Photo Thief');
  assert.equal((await other.patch('/me', { photo: photo.id })).status, 403);
  assert.equal((await p.patch('/me', { photo: 'https://evil.example/x.png' })).status, 400);
  assert.equal((await p.post('/photos', new Uint8Array(Buffer.from('<script>alert(1)</script>')))).status, 415);
  assert.equal((await p.del('/me', { sure: 'yes' })).status, 422);
  await p.ok('DELETE', '/me', { sure: 'delete my account' });
  assert.equal((await p.get('/me')).status, 401);
  const row = await one('select * from profiles where id = $1', [p.id]); assert.equal(row!.email, null); assert.equal(row!.name, 'Deleted account');
});

test('nobody can make themselves an administrator, and administrators only reach their own part', async () => {
  const boss = await newAdmin('Super'), clerk = await newAdmin('Clerk', ['shops']), p = await newPerson('Ambitious');
  await p.patch('/me', { roles: ['super_admin'], permissions: ['settings'] });
  assert.deepEqual((await p.ok('GET', '/me')).me.roles, ['customer']);
  assert.equal((await p.put(`/admin/people/${p.id}/admin`, { permissions: ['settings'] })).status, 403);
  assert.equal((await clerk.put(`/admin/people/${p.id}/admin`, { permissions: ['shops'] })).status, 403);
  assert.equal((await clerk.get('/admin/shops')).status, 200); assert.equal((await clerk.get('/admin/people')).status, 403); assert.equal((await clerk.patch('/admin/settings', { notice: 'x' })).status, 403);
  await boss.ok('PUT', `/admin/people/${p.id}/admin`, { permissions: ['support'] });
  assert.equal((await boss.put(`/admin/people/${boss.id}/admin`, { permissions: null })).status, 403);
  assert.equal((await clerk.post(`/admin/people/${boss.id}/blocked`, { blocked: true })).status, 403);
  const users = await newAdmin('People Clerk', ['users']);
  assert.equal((await users.post(`/admin/people/${boss.id}/blocked`, { blocked: true })).status, 403);
  // A blocked customer is out at once.
  const rude = await newPerson('Rude'); await users.ok('POST', `/admin/people/${rude.id}/blocked`, { blocked: true });
  assert.equal((await rude.get('/me')).status, 403);
  const log = await boss.ok('GET', '/admin/audit'); assert.ok(log.some((x: any) => x.by === 'People Clerk' && x.action.startsWith('Block an account') && x.target.includes(rude.id)));
});

test('a browser that talks to the database directly sees only public data and its own rows, and can change nothing', async () => {
  const a = await newPerson('Row One'), b = await newPerson('Row Two');
  await a.ok('POST', '/me/addresses', address);
  const as = async (role: string, id: string, sql: string) => { const c = await pool.connect(); try { await c.query('begin'); await c.query(`set local role ${role}`); await c.query(`select set_config('request.jwt.claim.sub', $1, true)`, [id]); return (await c.query(sql)).rows; } finally { await c.query('rollback'); c.release(); } };
  assert.equal((await as('authenticated', a.id, 'select * from addresses')).length, 1); assert.equal((await as('authenticated', b.id, 'select * from addresses')).length, 0);
  assert.deepEqual((await as('authenticated', b.id, 'select id from profiles')).map((r) => r.id), [b.id]);
  assert.ok((await as('anon', '', 'select * from products limit 5')).length === 5);
  for (const t of ['profiles', 'addresses', 'orders', 'shops', 'payments', 'audit_logs', 'system_settings', 'coupons', 'email_outbox']) await assert.rejects(as('anon', '', `select * from ${t}`), /permission denied/, t);
  for (const t of ['audit_logs', 'system_settings', 'coupons', 'email_outbox', 'payment_events', 'transactions', 'stock_reservations', 'delivery_tracking', 'reports']) assert.deepEqual(await as('authenticated', a.id, `select * from ${t}`), [], t);
  for (const sql of [`insert into user_roles (user_id, role) values ('${a.id}', 'super_admin')`, `update profiles set name = 'x'`, `update shop_inventory set price_paise = 1`, `delete from orders`, `insert into payments (order_id, provider, amount_paise, status) values ('${a.id}', 'cod', 1, 'captured')`]) await assert.rejects(as('authenticated', a.id, sql), /permission denied/, sql);
  await assert.rejects(as('authenticated', a.id, `select public.tell('order', 'x')`), /permission denied/);
  const open = await all(`select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity`); assert.deepEqual(open, []);
});

test('welcome email goes out once, from the queue', async () => {
  const p = await newPerson('Mail Me'); await runJob('mail');
  assert.equal(sent.mail.filter((m) => m.to[0] === p.email && m.subject === 'Welcome to Sparefixer').length, 1);
  assert.match(sent.mail.at(-1).html, /Sparefixer|Spare<span/);
});
