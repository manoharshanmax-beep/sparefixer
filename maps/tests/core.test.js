import test from "node:test";
import assert from "node:assert/strict";
import { parse, watch, osm, shortlist, rank } from "../src/core.js";
import { api } from "../worker.js";
import { seo } from "../seo.js";
test("English, Tamil, Tanglish and location intent", () => {
  for (let [q, c] of [
    ["mechanic shop near me", "Mechanics"],
    ["my bike broke down", "Bike"],
    ["பைக் மெக்கானிக்", "Bike"],
    ["panchar kadai", "Tyres"],
    ["car repair shop near me", "Car"],
    ["பஞ்சர் கடை", "Tyres"],
    ["battery kadai", "Battery"],
  ])
    assert.equal(parse(q).cat, c);
  assert.equal(parse("find a mechanic in Kovilpatti").place, "kovilpatti");
  assert.equal(parse("nearest open mechanic").open, true);
  assert.equal(parse("spare parts shop within 5 km").km, 5);
});
test("GPS updates, denial and release", () => {
  let fix, msg, id;
  let clear = watch(
    {
      watchPosition(ok, bad) {
        ok({ coords: { latitude: 1, longitude: 2, accuracy: 12 } });
        bad({ code: 1 });
        return 9;
      },
      clearWatch(n) {
        id = n;
      },
    },
    (p) => (fix = p),
    (m) => (msg = m),
  );
  assert.equal(fix.accuracy, 12);
  assert.match(msg, /blocked/);
  clear();
  assert.equal(id, 9);
});
test("deduplication and road ranking exclude unreachable as nearest", () => {
  let a = osm({
    type: "node",
    id: 1,
    lat: 10,
    lon: 80,
    tags: { shop: "car_repair", name: "Fixture" },
  });
  assert.equal(
    shortlist([a, { ...a, verified: true }], a, {}, 1)[0].verified,
    true,
  );
  assert.deepEqual(
    rank(
      [1, 2, 3].map((id) => ({ id })),
      { distances: [[400, null, 210]], durations: [[40, null, 31]] },
    ).map((x) => x.id),
    [3, 1, 2],
  );
});
test("invalid coordinates and rate limit", async () => {
  let req = () =>
    new Request("https://example.com/api/shops", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: '{"km":5,"p":{"lat":999,"lon":1}}',
    });
  assert.equal((await api(req(), {})).status, 400);
  assert.equal(
    (await api(req(), { LIMITER: { limit: async () => ({ success: false }) } }))
      .status,
    429,
  );
});
test("empty areas are 404 and unsafe names escaped", async () => {
  let real = global.fetch;
  try {
    global.fetch = async () =>
      Response.json([
        {
          data: {
            id: "1",
            name: "</script>",
            city: "Test",
            categories: ["Bike"],
            verified: true,
          },
        },
      ]);
    let e = { SITE: "https://example.com" };
    assert.equal((await seo("/mechanics/elsewhere", e)).status, 404);
    let body = await (await seo("/mechanics/test", e)).text();
    assert.ok(body.includes("&lt;/script&gt;"));
    assert.ok(!body.includes('"name":"</script>'));
  } finally {
    global.fetch = real;
  }
});
import { offRoute } from "../src/core.js";
test("rerouting measures segments, not only turn points", () => {
  assert.equal(
    offRoute({ lat: 1, lon: 2 }, [
      [1, 1],
      [3, 1],
    ]),
    false,
  );
  assert.equal(
    offRoute({ lat: 1.01, lon: 2 }, [
      [1, 1],
      [3, 1],
    ]),
    true,
  );
});
