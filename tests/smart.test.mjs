import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const S = require('../assets/locator-smart.js');
const osm = require('../assets/locator-osm.js');

// Local-time dates: 2026-12-14 is a Monday.
const at = (day, h, m = 0) => new Date(2026, 11, 14 + day, h, m);

test('opening hours: ranges, overrides, split shifts, overnight, 24/7', () => {
  const h = 'Mo-Sa 09:00-13:00,16:00-20:30; Su off';
  assert.equal(S.openState(h, at(0, 10)), true);
  assert.equal(S.openState(h, at(0, 14)), false); // lunch break
  assert.equal(S.openState(h, at(0, 16, 30)), true);
  assert.equal(S.openState(h, at(6, 10)), false); // Sunday off
  assert.equal(S.openState('Mo-Fr 09:00-17:00; We off', at(2, 10)), false);
  assert.equal(S.openState('Mo-Fr 09:00-17:00', at(5, 10)), false); // unlisted days are closed
  assert.equal(S.openState('24/7', at(3, 3)), true);
  assert.equal(S.openState('Mo-Su 22:00-02:00', at(1, 1)), true); // overnight spill from Monday
  assert.equal(S.openState('Mo-Su 22:00-02:00', at(1, 3)), false);
  assert.equal(S.openState('09:00-18:00', at(2, 9)), true); // no days = every day
  assert.equal(S.openState('Mo-Fr 08:00-20:00; PH off', at(0, 9)), true); // holiday rules are skipped
  assert.equal(S.openState('Sa-Mo 10:00-12:00', at(0, 11)), true); // wrap-around range
});
test('opening hours: anything unsupported or missing is unknown, never guessed', () => {
  for (const h of ['', undefined, 'by appointment', 'Mo-Fr sunrise-sunset', 'Jan-Mar Mo-Fr 09:00-17:00', 'Mo-Fr 09:00-17:00 "call"', 'week 1-4 Mo 09:00-10:00'])
    assert.equal(S.openState(h, at(0, 10)), null, String(h));
});
test('help search maps problems to categories and vehicle types', () => {
  const t = (q) => S.interpret(q);
  assert.deepEqual(t("My bike won't start").kinds.sort(), ['battery', 'electrical', 'mechanic']);
  assert.equal(t("My bike won't start").vehicle, 'bike');
  assert.equal(t("My bike won't start").leftover, '');
  assert.deepEqual(t('Flat tyre').kinds.sort(), ['emergency', 'tyres']);
  assert.equal(t('Car breakdown').vehicle, 'car');
  assert.equal(t('Car breakdown').emergency, true);
  assert.ok(t('Need a mechanic').kinds.includes('mechanic'));
  assert.equal(t('Need a mechanic').leftover, '');
  assert.ok(t('Battery replacement').kinds.includes('battery'));
  assert.ok(t('Puncture shop').kinds.includes('tyres'));
  assert.ok(t('towing service').kinds.includes('emergency'));
  assert.deepEqual(t('spare parts').kinds, ['parts']);
  assert.equal(t('two wheeler servicing').vehicle, 'bike');
});
test('leftover words stay available as a shop name or place', () => {
  assert.equal(S.interpret('garage in Sattur').leftover, 'sattur');
  assert.deepEqual(S.interpret('garage in Sattur').kinds.sort(), ['mechanic', 'service']);
  assert.equal(S.interpret('Madurai').matched, false);
  assert.equal(S.interpret('Madurai').leftover, 'madurai');
  assert.equal(S.interpret('Sri Murugan Motors').matched, false);
  assert.equal(S.interpret('flat tyre open now').openNow, true);
  assert.equal(S.interpret('bike and car').vehicle, null);
  assert.equal(S.interpret('Battery replacement').leftover, '');
  assert.equal(S.interpret('emergency').emergency, true);
  assert.equal(S.interpret('tyre change near me').leftover, '');
});
test('name matching and vehicle serving', () => {
  const a = { name: 'Ravi Bike Works', address: 'Main Road, Sattur' };
  assert.ok(S.nameMatch(a, 'ravi sattur'));
  assert.ok(!S.nameMatch(a, 'ravi madurai'));
  assert.deepEqual(S.vehiclesOf(a), ['bike']);
  assert.equal(S.serves(a, 'car'), false);
  assert.equal(S.serves({ name: 'Murugan Garage' }, 'car'), true); // unstated is not excluded
  assert.equal(S.serves({ name: 'X', vehicles: ['car'] }, 'bike'), false);
  assert.equal(S.serves({ name: 'X', vehicle: 'Motorcycle repair' }, 'car'), false);
});
test('WhatsApp only from an explicit tag or an Indian mobile number', () => {
  assert.equal(S.whatsapp({ whatsapp: '+91 98765 43210' }), '919876543210');
  assert.equal(S.whatsapp({ phone: '098765 43210' }), '919876543210');
  assert.equal(S.whatsapp({ phone: '+91 9876543210; 0452 2345678' }), '919876543210');
  assert.equal(S.whatsapp({ phone: '0452 2345678' }), ''); // landline
  assert.equal(S.whatsapp({ phone: '+44 7700 900123' }), ''); // not assumed
  assert.equal(S.whatsapp({ whatsapp: '+44 7700 900123' }), '447700900123'); // explicit tag is trusted
  assert.equal(S.whatsapp({}), '');
});
test('OSM mapping exposes vehicles, WhatsApp, website, services and towing', () => {
  const [bike, tow] = osm.businesses([
    { type: 'node', id: 1, lat: 10, lon: 77, tags: { shop: 'motorcycle_repair', name: 'Ravi Bike Works', 'contact:whatsapp': '+919876543210', website: 'https://example.com', 'service:motorcycle:tyres': 'yes' } },
    { type: 'node', id: 2, lat: 10.01, lon: 77, tags: { shop: 'car_repair', name: 'Sri Towing Service', website: 'javascript:alert(1)' } },
  ]);
  assert.deepEqual(bike.vehicles, ['bike']);
  assert.equal(bike.whatsapp, '+919876543210');
  assert.equal(bike.website, 'https://example.com');
  assert.deepEqual(bike.services, ['Motorcycle tyres']);
  assert.ok(tow.kinds.includes('emergency'));
  assert.equal(tow.website, ''); // non-http(s) URLs are dropped
});
