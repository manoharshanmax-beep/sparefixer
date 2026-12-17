import test from "node:test";
import assert from "node:assert/strict";
import { catalogue } from "../server/catalogue.mjs";
import { existsSync } from "node:fs";
test("catalogue has unique SKU, references, valid rules and no assumed inventory", () => {
  const keys = new Set();
  for (const p of partsSeed.items) {
    Fit.validate(p, partsSeed.vehicles);
    assert(!keys.has(Fit.sku(p)));
    keys.add(Fit.sku(p));
    assert.equal(p.stock, null);
    assert.equal(p.price, null);
    if (p.image) assert(existsSync(new URL("../" + p.image, import.meta.url)));
    for (const r of p.rules) assert(r.source.startsWith("https:"));
  }
});
test("exact matches reject a mismatch on any dimension", () => {
  for (const r of partsSeed.items
    .flatMap((p) => p.rules)
    .filter((r) => r.verified)) {
    const [type, make, model] = r.vehicle.split("|");
    const v = { type, make, model, ...r, year: r.start };
    assert(Fit.matches(r, v));
    for (const k of [
      "type",
      "make",
      "model",
      "fuel",
      "engine",
      "generation",
      "variant",
      "year",
    ])
      assert(
        !Fit.matches(r, {
          ...v,
          [k]: k === "year" ? r.start - 1 : "different",
        }),
      );
  }
});
test("authenticated atomic batch, stale revision, edit, delete and multi-model insert", async () => {
  const api = catalogue(":memory:", "local-test");
  const run = async (body, token = "local-test") => {
    const req = {
      method: body ? "POST" : "GET",
      headers: { authorization: "Bearer " + token },
      async *[Symbol.asyncIterator]() {
        yield Buffer.from(JSON.stringify(body));
      },
    };
    return api(req, (status, data) => ({ status, ...data }));
  };
  const { items, revision } = await run();
  const p = items.find((p) => new Set(p.rules.map((r) => r.vehicle)).size > 1);
  assert.equal((await run({ revision, remove: p.id }, "bad")).status, 403);
  assert.equal(
    (
      await run({
        revision,
        items: [{ ...p, stock: 0, inventoryRef: "stock check" }, {}],
      })
    ).status,
    400,
  );
  assert.equal((await run()).items.find((x) => x.id === p.id).stock, null);
  const changed = await run({
    revision,
    items: [{ ...p, stock: 0, inventoryRef: "stock check" }],
  });
  assert.equal(changed.items.find((x) => x.id === p.id).stock, 0);
  assert.equal((await run({ revision, remove: p.id })).status, 400);
  const removed = await run({ revision: changed.revision, remove: p.id });
  assert(!removed.items.find((x) => x.id === p.id));
  const copy = { ...p };
  delete copy.id;
  const restored = await run({ revision: removed.revision, items: [copy] });
  assert.deepEqual(restored.items.at(-1).rules, p.rules);
});
