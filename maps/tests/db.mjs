import { PGlite } from "@electric-sql/pglite";
import { postgis } from "@electric-sql/pglite-postgis";
import fs from "node:fs";
import assert from "node:assert/strict";
let db = new PGlite({ extensions: { postgis } });
try {
  await db.exec(`create role anon;create role authenticated;create role service_role;create schema auth;create schema storage;create table auth.users(id uuid primary key);create function auth.uid() returns uuid language sql as $$select current_setting('test.uid')::uuid$$;create function auth.jwt() returns jsonb language sql as $$select current_setting('test.jwt')::jsonb$$;grant usage on schema auth to authenticated;
create publication supabase_realtime;create table storage.buckets(id text,name text,public boolean,file_size_limit int,allowed_mime_types text[]);create table storage.objects(bucket_id text,name text);`);
  await db.exec(fs.readFileSync("supabase/001.sql", "utf8"));
  const q = async (s) => (await db.query(s)).rows[0]?.n;
  const count = () => q("select count(*)::int n from listings");
  await db.exec(`insert into auth.users values('10000000-0000-0000-0000-000000000000'),('20000000-0000-0000-0000-000000000000');set role authenticated;set test.uid='10000000-0000-0000-0000-000000000000';set test.jwt='{}';
insert into listings(name,city,address,phone,categories,lat,lon) values('Test','A','abc','1234567890','{Bike}',9,77)`);
  await assert.rejects(q("update listings set approved=true"));
  await assert.rejects(q("delete from directory"));
  await db.exec("set test.uid='20000000-0000-0000-0000-000000000000'");
  assert.equal(await count(), 0);
  await db.exec(
    `update listings set name='bad';set test.jwt='{"app_metadata":{"maps_role":"admin"}}';update listings set approved=true,verified=true;set role anon`,
  );
  assert.equal(
    await q("select nearby(77,9,100)->'shops'->0->>'name' n"),
    "Test",
  );
  assert.equal(
    await q("select nearby(76,9,100)->'shops' n").then((x) => x.length),
    0,
  );
  await assert.rejects(count());
  await db.exec(
    "set role authenticated;set test.jwt='{}';set test.uid='10000000-0000-0000-0000-000000000000'",
  );
  await assert.rejects(q("update listings set name='bypass'"));
  await db.exec("update listings set approved=false,verified=false");
  assert.equal(await q("select count(*)::int n from directory"), 0);
  console.log("PostGIS + RLS passed");
} catch (e) {
  console.log(e.message, e.position, e.where);
  process.exitCode = 1;
} finally {
  await db.close();
}
