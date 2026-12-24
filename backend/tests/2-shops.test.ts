import assert from 'node:assert/strict';
import { test } from 'node:test';
import { all, BRAKE_PADS, call, MADURAI, move, newAdmin, newPerson, one, openShop, PNG, pool, shopData, socket, SWIFT, until } from './setup.ts';

const admin = await newAdmin('Boss');
const near = async (p: { lat: number; lng: number }, km: number, more = '') => (await call('GET', `/shops/near?lat=${p.lat}&lng=${p.lng}&km=${km}${more}`)).data;

test('a new shop waits for approval, then shows on another device without reloading', async () => {
  const seller = await newPerson('Seller Muthu'), visitor = await socket(), bossLive = await socket(admin.token);
  const shop = await seller.ok('POST', '/seller/shops', shopData('Muthu Auto Parts', move(MADURAI, 2)));
  assert.equal(shop.status, 'pending'); assert.ok((await seller.ok('GET', '/me')).me.roles.includes('seller'));
  assert.equal((await call('GET', `/shops/${shop.slug}`)).status, 404); assert.ok(!(await near(MADURAI, 10)).some((s: any) => s.id === shop.id));
  assert.equal((await seller.get(`/shops/${shop.slug}`)).status, 200); // the owner sees a preview
  assert.ok(await bossLive.has('shop', shop.id)); assert.ok((await admin.ok('GET', '/me/notices')).some((n: any) => n.text.includes('Muthu Auto Parts')));
  assert.equal((await seller.post(`/admin/shops/${shop.id}/review`, { status: 'approved' })).status, 403);
  visitor.got.length = 0;
  await admin.ok('POST', `/admin/shops/${shop.id}/review`, { status: 'approved', verified: true });
  assert.ok(await visitor.has('shop', shop.id));
  const page = (await call('GET', `/shops/${shop.slug}`)).data.shop;
  assert.equal(page.verified, true); assert.equal(page.gst, undefined); assert.equal(page.owner, undefined); // private details stay private
  assert.ok((await near(MADURAI, 10)).some((s: any) => s.id === shop.id));
  assert.ok((await seller.ok('GET', '/me/notices')).some((n: any) => n.text === 'Muthu Auto Parts is live on Sparefixer'));
  visitor.close(); bossLive.close();
});

test('radius: a shop 88 km away never appears inside 1 km, and distances are right', async () => {
  const seller = await newPerson('Seller Radius'), here = { lat: 9.17, lng: 77.87 }; // Kovilpatti
  const spots = [['Zero Point Seven', 0.7], ['Just Outside One', 1.02], ['Four Km', 4], ['Nine Km', 9], ['Twenty Four Km', 24], ['Forty Nine Km', 49], ['Eighty Eight Km', 88]] as const;
  const ids: Record<string, string> = {};
  for (const [name, km] of spots) ids[name] = (await openShop(seller, admin, name, move(here, km))).id;
  const inside = async (km: number) => (await near(here, km)).filter((s: any) => Object.values(ids).includes(s.id));
  for (const [km, count] of [[1, 1], [5, 3], [10, 4], [25, 5], [50, 6]]) {
    const list = await inside(km);
    assert.equal(list.length, count, `${km} km`); assert.ok(list.every((s: any) => s.metres <= km * 1000), `${km} km`);
    assert.ok(!list.some((s: any) => s.name === 'Eighty Eight Km')); assert.deepEqual(list.map((s: any) => s.metres), list.map((s: any) => s.metres).sort((a: number, b: number) => a - b));
  }
  const four = (await inside(5)).find((s: any) => s.name === 'Four Km'); assert.ok(Math.abs(four.metres - 4000) < 40, String(four.metres)); assert.ok(Math.abs(four.point.lat - move(here, 4).lat) < 1e-9); assert.equal(four.point.lng, here.lng);
  assert.equal((await near(here, 10, '&groups=tyres')).filter((s: any) => ids[s.name]).length, 0);
  assert.equal((await near(here, 50, '&q=forty%20nine')).length, 1);
  assert.equal((await call('GET', '/shops/near?lat=99&lng=78&km=1')).status, 422); assert.equal((await call('GET', '/shops/near?lat=9&lng=78&km=5000')).status, 422);
  const plan = (await all(`explain select shop_id from shop_locations where st_dwithin(location, st_makepoint(78, 9)::geography, 1000)`)).map((x) => x['QUERY PLAN']).join(' '); assert.ok(plan);
});

test('the shop’s place stays put when the seller travels, and moves only with the pin', async () => {
  const seller = await newPerson('Seller Travels'), shop = await openShop(seller, admin, 'Fixed Place');
  const read = () => one('select st_y(location::geometry) as lat, st_x(location::geometry) as lng, confirmed_at from shop_locations where shop_id = $1', [shop.id]);
  const before = await read();
  await seller.ok('PUT', `/seller/shops/${shop.id}`, shopData('Fixed Place Renamed'));
  const after = await read(); assert.deepEqual(after, before);
  assert.equal((await seller.ok('GET', '/seller/shops'))[0].slug, shop.slug); // the page address survives a new name
  await seller.ok('PUT', `/seller/shops/${shop.id}`, shopData('Fixed Place', move(MADURAI, 1)));
  const moved = await read(); assert.ok(moved!.lat > before!.lat); assert.ok(moved!.confirmed_at > before!.confirmed_at);
});

test('sellers manage several shops, and never someone else’s', async () => {
  const a = await newPerson('Seller A'), b = await newPerson('Seller B');
  const one1 = await openShop(a, admin, 'A Main Road'), two = await openShop(a, admin, 'A Bypass'), other = await openShop(b, admin, 'B Shop');
  assert.deepEqual((await a.ok('GET', '/seller/shops')).map((s: any) => s.id).sort(), [one1.id, two.id].sort());
  const offer = await b.ok('POST', '/seller/stock', { shopId: other.id, from: BRAKE_PADS, price: 900, stock: 5 });
  for (const [m, p, d] of [['PUT', `/seller/shops/${other.id}`, shopData('Stolen')], ['DELETE', `/seller/shops/${other.id}`, undefined], ['POST', `/seller/shops/${other.id}/closed`, { closed: true }], ['GET', `/seller/shops/${other.id}/stock`, undefined], ['GET', `/seller/shops/${other.id}/orders`, undefined], ['GET', `/seller/shops/${other.id}/earnings`, undefined], ['GET', `/seller/shops/${other.id}/numbers`, undefined], ['GET', `/seller/shops/${other.id}/enquiries`, undefined], ['GET', `/seller/shops/${other.id}/bookings`, undefined], ['GET', `/seller/shops/${other.id}/returns`, undefined], ['GET', `/seller/shops/${other.id}/staff`, undefined], ['GET', `/seller/shops/${other.id}/reviews`, undefined],
    ['POST', '/seller/stock', { shopId: other.id, from: BRAKE_PADS, price: 1, stock: 1 }], ['PATCH', `/seller/stock/${offer.id}`, { price: 1 }], ['DELETE', `/seller/stock/${offer.id}`, undefined], ['PUT', `/seller/shops/${other.id}/staff`, { contact: a.email, permissions: ['orders'] }]] as const) assert.equal((await call(m, p, d, a.token)).status, 403, `${m} ${p}`);
  assert.equal((await a.put(`/seller/stock/${offer.id}`, { shopId: one1.id, from: BRAKE_PADS, price: 1, stock: 1 })).status, 404); // moving someone's product into my shop
  assert.equal((await one('select price_paise from shop_inventory where id = $1', [offer.id]))!.price_paise, 90000);
});

test('staff can do the jobs they were given and nothing else', async () => {
  const owner = await newPerson('Owner Staff'), helper = await newPerson('Helper'), shop = await openShop(owner, admin, 'Staff Shop');
  assert.equal((await owner.put(`/seller/shops/${shop.id}/staff`, { contact: 'nobody@example.com', permissions: ['inventory'] })).status, 404);
  await owner.ok('PUT', `/seller/shops/${shop.id}/staff`, { contact: helper.email, permissions: ['inventory'] });
  assert.equal((await helper.post('/seller/stock', { shopId: shop.id, from: BRAKE_PADS, price: 500, stock: 3 })).status, 200);
  assert.equal((await helper.get(`/seller/shops/${shop.id}/orders`)).status, 403); assert.equal((await helper.get(`/seller/shops/${shop.id}/earnings`)).status, 403); assert.equal((await helper.put(`/seller/shops/${shop.id}`, shopData('Taken over'))).status, 403);
  await owner.ok('DELETE', `/seller/shops/${shop.id}/staff/${helper.id}`);
  assert.equal((await helper.get(`/seller/shops/${shop.id}/stock`)).status, 403);
});

test('prices and stock: seller’s own numbers, limits, and no overwriting a sale', async () => {
  const seller = await newPerson('Seller Stock'), shop = await openShop(seller, admin, 'Stock Shop'), visitor = await socket();
  assert.equal((await seller.post('/seller/stock', { shopId: shop.id, from: BRAKE_PADS, price: 1200, mrp: 1000, stock: 2 })).status, 400); // above MRP
  assert.equal((await seller.post('/seller/stock', { shopId: shop.id, from: BRAKE_PADS, price: -5, stock: 2 })).status, 422);
  assert.equal((await seller.post('/seller/stock', { shopId: shop.id, from: BRAKE_PADS, price: 5, stock: 1.5 })).status, 422);
  const o = await seller.ok('POST', '/seller/stock', { shopId: shop.id, from: BRAKE_PADS, price: 950.5, mrp: 1000, stock: 4 });
  assert.equal(o.price, 950.5); assert.equal(o.stock, 4);
  const again = await seller.ok('POST', '/seller/stock', { shopId: shop.id, from: BRAKE_PADS, price: 940, stock: 6 }); assert.equal(again.id, o.id); // one row for each part in a shop
  await pool.query('update shop_inventory set stock = stock - 2 where id = $1', [o.id]); // two were sold meanwhile
  const stale = await seller.patch(`/seller/stock/${o.id}`, { stock: 10, stockSeen: 6 }); assert.equal(stale.status, 409); assert.equal(stale.data.details.stock, 4);
  assert.equal((await seller.ok('PATCH', `/seller/stock/${o.id}`, { stock: 10, stockSeen: 4 })).stock, 10);
  assert.ok(await visitor.has('stock', o.id)); visitor.close();
  const pub = (await call('GET', `/offers?id=${o.id}`)).data; assert.equal(pub[0].stock, 10); assert.equal(pub[0].sku, undefined);
  const seen = async (path: string) => (await call('GET', path)).data;
  const q = `vehicle=${encodeURIComponent(JSON.stringify(SWIFT))}&lat=${MADURAI.lat}&lng=${MADURAI.lng}`;
  assert.equal((await seen(`/products/${BRAKE_PADS}`)).offers.find((x: any) => x.id === o.id).price, null); // no vehicle, no price
  const withCar = await seen(`/products/${BRAKE_PADS}?${q}`), mine = withCar.offers.find((x: any) => x.id === o.id); assert.equal(mine.price, 940); assert.equal(mine.metres, 0); assert.equal(withCar.fit, 'check');
  assert.equal((await seen(`/products/${o.id}?${q}`)).product.id, BRAKE_PADS);
  await seller.ok('POST', `/seller/shops/${shop.id}/closed`, { closed: true }); assert.equal((await seen(`/offers?id=${o.id}`)).length, 0);
  await seller.ok('POST', `/seller/shops/${shop.id}/closed`, { closed: false }); await seller.ok('DELETE', `/seller/stock/${o.id}`); assert.equal((await seen(`/offers?id=${o.id}`)).length, 0);
});

test('a part that is not in the catalogue: added by a seller, marked as unchecked, checked by an administrator', async () => {
  const s1 = await newPerson('Seller New Part'), s2 = await newPerson('Seller Same Part'), a = await openShop(s1, admin, 'New Part Shop'), b = await openShop(s2, admin, 'Same Part Shop');
  const part = { name: 'Clutch cable', brand: 'Local Maker', partNo: 'LM-77/1', cat: 'clutch', rules: [{ k: 'car|Maruti Suzuki|Swift', y0: 2018, y1: 2024, ok: 1 }] };
  assert.equal((await s1.post('/seller/stock', { shopId: a.id, part: { ...part, rules: [] }, price: 300, stock: 1 })).status, 422);
  assert.equal((await s1.post('/seller/stock', { shopId: a.id, part: { ...part, rules: [{ k: 'car|Nobody|Nothing' }] }, price: 300, stock: 1 })).status, 422);
  const o = await s1.ok('POST', '/seller/stock', { shopId: a.id, part, price: 300, stock: 5 });
  const found = (await call('GET', '/products?q=lm77%201')).data.items[0]; assert.equal(found.id, o.from); assert.equal(found.rules[0].ok, undefined); // a seller cannot claim a confirmed fit
  const two = await s2.ok('POST', '/seller/stock', { shopId: b.id, part: { ...part, name: 'Renamed by someone else' }, price: 280, stock: 1 }); assert.equal(two.from, o.from); // the same number is the same part
  assert.equal((await call('GET', `/products/${o.from}`)).data.product.name, 'Clutch cable');
  assert.ok((await admin.ok('GET', '/admin/parts/waiting')).some((p: any) => p.id === o.from));
  await admin.ok('PATCH', `/admin/parts/${o.from}`, { verification: 'rejected' }); assert.equal((await call('GET', `/products/${o.from}`)).status, 404); assert.equal((await call('GET', `/offers?id=${o.id}`)).data.length, 0);
});

test('bulk import: good rows go in, bad rows are named, duplicates are found, a check run changes nothing', async () => {
  const seller = await newPerson('Seller Import'), shop = await openShop(seller, admin, 'Import Shop');
  const csv = ['Product name,Maker,Part number,Category,Type,Price,MRP,Stock,Fits', 'Brake pad set,Bosch,F 002 H24 165,brakes,Aftermarket,1500,1800,4,car|Maruti Suzuki|Swift|2018-2021', 'Horn,Local,H1,electrical,Aftermarket,"₹1,250",,3,universal', 'Horn,Local,h-1,electrical,Aftermarket,100,,3,universal', 'Mirror,Local,M1,body,Aftermarket,abc,,3,universal', 'Mirror,Local,M2,nothing,Aftermarket,10,,3,universal', 'Mirror,Local,M3,body,Aftermarket,10,,3,car|Tata|Spaceship', 'Mirror,Local,M4,body,Aftermarket,10,,2.5,universal', 'Mirror,Local,,body,Aftermarket,10,,2,universal', 'Mirror,Local,M5,body,Aftermarket,20,10,2,universal'].join('\n');
  const send = (dry: string, name = 'parts.csv', data: Uint8Array = Buffer.from(csv)) => seller.ok('POST', `/seller/shops/${shop.id}/import?name=${name}${dry}`, new Uint8Array(data));
  const check = await send('&dry=1'); assert.equal(check.added, 2); assert.equal(check.same.length, 1); assert.equal(check.bad.length, 6); assert.equal((await seller.ok('GET', `/seller/shops/${shop.id}/stock`)).length, 0);
  const real = await send(''); assert.deepEqual([real.added, real.updated, real.same.length, real.bad.length], [2, 0, 1, 6]);
  assert.match(real.same[0], /Row 4: .* already in row 3/); assert.match(real.bad.join('\n'), /Row 5: “abc” is not a valid price/); assert.match(real.bad.join('\n'), /Row 6: “nothing” is not a category/); assert.match(real.bad.join('\n'), /Row 7: .*Spaceship.* is not a vehicle we know/); assert.match(real.bad.join('\n'), /Row 10: the price is above the MRP/);
  const stock = await seller.ok('GET', `/seller/shops/${shop.id}/stock`); assert.equal(stock.length, 2); assert.equal(stock.find((o: any) => o.price === 1250).stock, 3);
  const again = await send(''); assert.deepEqual([again.added, again.updated], [0, 2]); assert.equal((await seller.ok('GET', `/seller/shops/${shop.id}/stock`)).length, 2);
  const asJson = await send('', 'parts.json', Buffer.from(JSON.stringify([{ name: 'Horn', brand: 'Local', partNo: 'H2', cat: 'electrical', price: 90, stock: 1, fits: 'universal' }]))); assert.equal(asJson.added, 1);
  assert.equal((await seller.post(`/seller/shops/${shop.id}/import?name=x.csv`, new Uint8Array(Buffer.from('nothing here')))).status, 400);
  const list = await send('', 'prices.csv', Buffer.from('Maker,Part number,Price,Stock\nBosch,F 002 H24 165,1450,7\nBosch,F 002 H26 057,999,2\nBosch,NOT-REAL,5,1')); // a plain price list
  assert.deepEqual([list.added, list.updated, list.bad.length], [1, 1, 1]); const pads = (await seller.ok('GET', `/seller/shops/${shop.id}/stock`)).find((o: any) => o.price === 1450); assert.equal(pads.stock, 7); assert.equal(pads.mrp, 1800); // the MRP it had is kept
  assert.equal((await one(`select count(*)::int as n from products where part_key = 'f002h24165'`))!.n, 1); // the catalogue part was used, not copied
});

test('photos and private papers', async () => {
  const seller = await newPerson('Seller Papers'), thief = await newPerson('Curious'), photo = await seller.ok('POST', '/photos', new Uint8Array(PNG));
  const shop = await seller.ok('POST', '/seller/shops', shopData('Paper Shop', MADURAI, { photos: [photo.id], cover: photo.id, gst: '33ABCDE1234F1Z5' }));
  assert.deepEqual(shop.photos, [photo.id]); assert.equal(shop.gst, '33ABCDE1234F1Z5'); assert.equal((await seller.post('/seller/shops', shopData('Bad GST', MADURAI, { gst: '123' }))).status, 422);
  const paper = await seller.ok('POST', '/papers', new Uint8Array(Buffer.from('%PDF-1.4 test')));
  await seller.ok('POST', '/seller/papers', { kind: 'gst', fileId: paper.id });
  assert.equal((await thief.get(`/papers/${paper.id}/link`)).status, 403); assert.equal((await thief.get(`/admin/shops/${shop.id}/papers`)).status, 403);
  assert.equal((await admin.ok('GET', `/admin/shops/${shop.id}/papers`))[0].fileId, paper.id);
  const { url } = await admin.ok('GET', `/papers/${paper.id}/link`); const file = await fetch(url); assert.equal(file.status, 200); assert.match(await file.text(), /^%PDF/);
  assert.notEqual((await fetch(url.replace(/token=[^&]+/, 'token=wrong'))).status, 200);
});

test('a mechanic and a service centre get their own role; removing a map listing and suspending a shop work', async () => {
  const m = await newPerson('Mechanic Raja'); await m.ok('POST', '/seller/shops', shopData('Raja Garage', MADURAI, { kinds: ['car-mechanic'] })); assert.ok((await m.ok('GET', '/me')).me.roles.includes('mechanic'));
  const c = await newPerson('Centre'); await c.ok('POST', '/seller/shops', shopData('Authorised Centre', MADURAI, { kinds: ['authorised'] })); assert.ok((await c.ok('GET', '/me')).me.roles.includes('service_centre'));
  await admin.ok('POST', '/admin/places', { id: 'ov-1', name: 'Closed garage' }); assert.ok((await call('GET', '/site')).data.removedPlaces.some((p: any) => p.id === 'ov-1')); await admin.ok('DELETE', '/admin/places/ov-1'); assert.ok(!(await call('GET', '/site')).data.removedPlaces.length);
  const s = await openShop(m, admin, 'Suspended Shop'); await admin.ok('POST', `/admin/shops/${s.id}/review`, { status: 'suspended', note: 'Wrong address' }); assert.equal((await call('GET', `/shops/${s.slug}`)).status, 404); assert.ok(await until(async () => (await m.ok('GET', '/me/notices')).some((n: any) => n.text.includes('taken off'))));
});
