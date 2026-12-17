import { DatabaseSync } from "node:sqlite";
import { randomUUID, timingSafeEqual } from "node:crypto";
import { homedir } from "node:os";
import { join } from "node:path";
import "../assets/parts.js";
import "../assets/fit.js";
export function catalogue(
  file = process.env.PARTS_DB || join(homedir(), ".sparefixer.sqlite"),
  token = process.env.PARTS_ADMIN_KEY,
) {
  const db = new DatabaseSync(file);
  db.exec(`PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000;
 CREATE TABLE IF NOT EXISTS vehicle(code TEXT PRIMARY KEY);
 CREATE TABLE IF NOT EXISTS product(id TEXT PRIMARY KEY, sku TEXT NOT NULL UNIQUE, data TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS fitment(product TEXT REFERENCES product(id) ON DELETE CASCADE, vehicle TEXT REFERENCES vehicle(code), data TEXT NOT NULL, PRIMARY KEY(product,vehicle,data));
 CREATE INDEX IF NOT EXISTS by_vehicle ON fitment(vehicle);
 CREATE TABLE IF NOT EXISTS revision(n INTEGER);`);
  const add = db.prepare("INSERT INTO product VALUES(?,?,?)"),
    link = db.prepare("INSERT INTO fitment VALUES(?,?,?)"),
    del = db.prepare("DELETE FROM product WHERE id=?");
  const rev = () => db.prepare("SELECT n FROM revision").get()?.n;
  function insert({ rules, id, ...data }) {
    add.run(id, Fit.sku(data), JSON.stringify(data));
    for (const { vehicle, ...r } of rules)
      link.run(id, vehicle, JSON.stringify(r));
  }
  if (rev() == null) {
    db.exec("BEGIN IMMEDIATE");
    const vehicle = db.prepare("INSERT INTO vehicle VALUES(?)");
    for (const k of Object.keys(partsSeed.vehicles)) vehicle.run(k);
    for (const p of partsSeed.items) insert(p);
    db.exec("INSERT INTO revision VALUES(1); COMMIT");
  }
  function list() {
    const byId = new Map(
      db
        .prepare("SELECT * FROM product ORDER BY rowid")
        .all()
        .map((r) => [r.id, { id: r.id, ...JSON.parse(r.data), rules: [] }]),
    );
    for (const r of db
      .prepare("SELECT * FROM fitment ORDER BY rowid")
      .iterate())
      byId
        .get(r.product)
        .rules.push({ vehicle: r.vehicle, ...JSON.parse(r.data) });
    return { revision: rev(), items: [...byId.values()] };
  }
  function write(body) {
    db.exec("BEGIN IMMEDIATE");
    try {
      if (body.revision !== rev())
        throw Error("Catalogue has changed. Reload and retry.");
      if (body.remove) {
        if (!del.run(body.remove).changes) throw Error("Part not found");
      } else {
        if (
          !Array.isArray(body.items) ||
          !body.items.length ||
          body.items.length > 5000
        )
          throw Error("Submit 1–5000 parts");
        for (const [i, p] of body.items.entries()) {
          try {
            Fit.validate(p, partsSeed.vehicles);
            if (p.id && !del.run(p.id).changes) throw Error("Unknown part");
            insert({ ...p, id: p.id || "part-" + randomUUID() });
          } catch (e) {
            throw Error(
              "Product " +
                (i + 1) +
                " — " +
                (e.message.includes("UNIQUE")
                  ? "Duplicate manufacturer and part number"
                  : e.message),
            );
          }
        }
      }
      db.exec("UPDATE revision SET n=n+1; COMMIT");
    } catch (e) {
      db.exec("ROLLBACK");
      throw e;
    }
  }
  return async (req, send) => {
    if (req.method === "GET") return send(200, list());
    if (req.method !== "POST") return send(405, { error: "Use POST" });
    if (!token)
      return send(503, {
        error:
          "Set PARTS_ADMIN_KEY on the server and restart to enable editing.",
      });
    const auth = Buffer.from(req.headers.authorization || ""),
      expected = Buffer.from("Bearer " + token);
    if (auth.length !== expected.length || !timingSafeEqual(auth, expected))
      return send(403, { error: "Incorrect catalogue key" });
    let length = 0,
      chunks = [];
    for await (const c of req) {
      length += c.length;
      if (length > 8000000)
        return send(413, { error: "Upload smaller batches" });
      chunks.push(c);
    }
    try {
      write(JSON.parse(Buffer.concat(chunks).toString()));
      return send(200, list());
    } catch (e) {
      return send(400, { error: e.message });
    }
  };
}
