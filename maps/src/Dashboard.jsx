import React, { useEffect, useState as S } from "react";
import Papa from "papaparse";
import { MapView, Brand, db } from "./shared";
import { cats } from "./core";
const fields = [
  "name",
  "city",
  "address",
  "phone",
  "whatsapp",
  "hours",
  "services",
  "vehicles",
  "lat",
  "lon",
];
const empty = () => ({
  ...Object.fromEntries(fields.map((k) => [k, ""])),
  categories: [],
  photos: [],
  approved: false,
  verified: false,
  enabled: true,
});
const check = (r) => {
  if (r.error) throw r.error;
  return r.data;
};
export default function Dashboard({ admin }) {
  let [user, U] = S(),
    [msg, T] = S(""),
    [items, R] = S([]),
    [zones, A] = S([]),
    [stats, N] = S([]),
    [b, B] = S(empty),
    [busy, L] = S(false),
    [zone, Z] = S(false),
    [files, F] = S([]),
    [email, E] = S(""),
    [pass, P] = S("");
  let allowed = !admin || user?.app_metadata?.maps_role === "admin";
  function select(o = empty(), z = false) {
    B(o);
    Z(z);
    F([]);
    T("");
  }
  async function run(fn) {
    L(true);
    T("");
    try {
      await fn();
    } catch (e) {
      T(e.message);
    } finally {
      L(false);
    }
  }
  async function load() {
    let all = [],
      offset = 0;
    for (;;) {
      let page = check(
        await db
          .from("listings")
          .select("*")
          .order("id")
          .range(offset, offset + 499),
      );
      all.push(...page);
      if (page.length < 500) break;
      offset += 500;
    }
    R(all);
    if (admin) {
      A(check(await db.from("zones").select("*")));
      N(
        check(
          await db
            .from("counts")
            .select("*")
            .order("day", { ascending: false }),
        ),
      );
    }
  }
  useEffect(() => {
    if (!db) return;
    let { data } = db.auth.onAuthStateChange((_, s) => U(s?.user));
    return () => data.subscription.unsubscribe();
  }, []);
  useEffect(() => {
    if (user && allowed) run(load);
  }, [user]);
  let set = (d) => B((x) => ({ ...x, ...d }));
  let point = React.useMemo(
    () =>
      b.lat !== "" &&
      b.lon !== "" &&
      b.lat != null &&
      b.lon != null &&
      Math.abs(b.lat) <= 90 &&
      Math.abs(b.lon) <= 180
        ? { lat: +b.lat, lon: +b.lon }
        : null,
    [b.lat, b.lon],
  );
  let table = zone ? "zones" : "listings";
  function save(e) {
    e.preventDefault();
    run(async () => {
      if (!point) throw Error("Choose a valid point");
      let record = { ...b, ...point };
      delete record.id;
      if (!zone) {
        if (!b.categories.length) throw Error("Choose at least one service");
        if (!admin) Object.assign(record, { approved: false, verified: false });
        record.photos = [...b.photos];
        if (files.length + record.photos.length > 6)
          throw Error("Maximum six photos");
        for (let f of files) {
          let key = user.id + "/" + crypto.randomUUID();
          check(await db.storage.from("shop-images").upload(key, f));
          record.photos.push(key);
        }
      }
      check(
        await (
          b.id
            ? db.from(table).update(record).eq("id", b.id)
            : db.from(table).insert(record)
        )
          .select()
          .single(),
      );
      select();
      await load();
      T(admin ? "Saved" : "Submitted for review");
    });
  }
  function csv(f) {
    if (!f) return;
    run(async () => {
      let { data, errors } = Papa.parse(await f.text(), {
        header: true,
        skipEmptyLines: "greedy",
      });
      if (errors.length || !data.length || data.length > 500)
        throw Error("Check CSV headers and rows. Maximum 500.");
      let rows = data.map((r, i) => {
        if (!r.lat?.trim() || !r.lon?.trim() || !r.categories)
          throw Error("Missing coordinates or category on line " + (i + 2));
        return {
          ...empty(),
          ...Object.fromEntries(fields.map((k) => [k, r[k]?.trim() || ""])),
          categories: r.categories.split("|").map((s) => s.trim()),
        };
      });
      check(await db.from("listings").insert(rows));
      await load();
      T(rows.length + " pending review");
    });
  }
  return (
    <main className="dash">
      <header>
        <Brand />
        <a href="/">Back to map</a>
        {user && (
          <button
            onClick={() => {
              select();
              R([]);
              A([]);
              N([]);
              db.auth.signOut();
            }}
          >
            Sign out
          </button>
        )}
      </header>
      <article>
        <h1>{admin ? "Map administration" : "Business owner"}</h1>
        {!db ? (
          <p>Connect Supabase to enable registration and secure access.</p>
        ) : !user ? (
          <form
            className="panel"
            onSubmit={(e) => {
              e.preventDefault();
              run(async () =>
                check(
                  await db.auth.signInWithPassword({ email, password: pass }),
                ),
              );
            }}
          >
            <label>
              Email
              <input
                type="email"
                required
                onChange={(e) => E(e.target.value)}
              />
            </label>
            <label>
              Password
              <input
                required
                type="password"
                onChange={(e) => P(e.target.value)}
              />
            </label>
            <button className="primary">Sign in</button>
            {!admin && (
              <button
                type="button"
                onClick={() =>
                  run(async () => {
                    check(await db.auth.signUp({ email, password: pass }));
                    T("Check your email to confirm registration.");
                  })
                }
              >
                Create owner account
              </button>
            )}
          </form>
        ) : !allowed ? (
          <p>Administrator access required.</p>
        ) : (
          <div className="grid">
            <div className="panel">
              <button className="primary" onClick={() => select()}>
                + New business
              </button>
              {items.map((x) => (
                <button className="item" key={x.id} onClick={() => select(x)}>
                  {x.name} · {x.city}
                  <small>
                    {!x.enabled
                      ? "Disabled"
                      : x.approved
                        ? "Published"
                        : "Pending approval"}
                  </small>
                </button>
              ))}
              {admin && (
                <>
                  <h3>Import CSV</h3>
                  <input
                    type="file"
                    accept=".csv"
                    onChange={(e) => csv(e.target.files[0])}
                  />
                  <h3>Service zones</h3>
                  <button
                    onClick={() =>
                      select(
                        {
                          lat: "",
                          lon: "",
                          kind: "Partner offer",
                          km: 5,
                          title: "",
                          expires: "",
                        },
                        true,
                      )
                    }
                  >
                    + New campaign
                  </button>
                  {zones.map((z) => (
                    <button
                      key={z.id}
                      className="item"
                      onClick={() => select(z, true)}
                    >
                      {z.title} · {z.km} km
                    </button>
                  ))}
                  <h3>Daily activity</h3>
                  {stats.map((s) => (
                    <p key={s.day + s.event}>
                      {s.day} · {s.event} · {s.total}
                    </p>
                  ))}
                </>
              )}
            </div>
            <form className="panel" key={b.id || String(zone)} onSubmit={save}>
              <h2>
                {zone ? "Campaign" : b.id ? "Edit shop" : "Register shop"}
              </h2>
              <p>
                Click the map or drag the pin. Coordinates use decimal degrees.
              </p>
              <MapView
                focus={point}
                items={point ? [{ ...b, ...point }] : []}
                edit
                onPick={set}
              />
              <button
                type="button"
                onClick={() =>
                  navigator.geolocation
                    ? navigator.geolocation.getCurrentPosition(
                        (p) =>
                          set({
                            lat: p.coords.latitude,
                            lon: p.coords.longitude,
                          }),
                        (e) => T(e.message),
                        { enableHighAccuracy: true, timeout: 18000 },
                      )
                    : T("GPS unavailable")
                }
              >
                Use current GPS
              </button>
              <div className="fields">
                {(zone ? ["title", "km", "expires", "lat", "lon"] : fields).map(
                  (k) => (
                    <label key={k}>
                      {{
                        lat: "Latitude",
                        lon: "Longitude",
                        hours: "Hours · Mo-Sa 09:00-18:00",
                        whatsapp: "WhatsApp · country code + digits only",
                        vehicles: "Vehicle specializations",
                        km: "Radius in km",
                      }[k] || k}
                      <input
                        required={
                          ![
                            "whatsapp",
                            "vehicles",
                            "services",
                            "hours",
                          ].includes(k)
                        }
                        type={
                          ["lat", "lon", "km"].includes(k)
                            ? "number"
                            : k === "expires"
                              ? "date"
                              : "text"
                        }
                        step="any"
                        value={b[k] ?? ""}
                        onChange={(e) => set({ [k]: e.target.value })}
                      />
                    </label>
                  ),
                )}
              </div>
              {zone ? (
                <select
                  value={b.kind}
                  onChange={(e) => set({ kind: e.target.value })}
                >
                  {["Partner offer", "Parts offer", "Service availability"].map(
                    (s) => (
                      <option key={s}>{s}</option>
                    ),
                  )}
                </select>
              ) : (
                <>
                  <div className="actions">
                    {cats.map((c) => (
                      <label key={c}>
                        <input
                          type="checkbox"
                          checked={b.categories.includes(c)}
                          onChange={(e) =>
                            set({
                              categories: e.target.checked
                                ? [...b.categories, c]
                                : b.categories.filter((x) => x !== c),
                            })
                          }
                        />
                        {c}
                      </label>
                    ))}
                  </div>
                  <p>
                    Public shop photos · JPEG, PNG or WebP up to 3 MB each.
                    Remove private details and location metadata first.
                  </p>
                  {b.photos.map((x) => (
                    <button
                      type="button"
                      key={x}
                      onClick={() =>
                        set({ photos: b.photos.filter((v) => v !== x) })
                      }
                    >
                      <img
                        src={
                          db.storage.from("shop-images").getPublicUrl(x).data
                            .publicUrl
                        }
                      />
                      Remove
                    </button>
                  ))}
                  <input
                    type="file"
                    multiple
                    accept="image/png,image/jpeg,image/webp"
                    onChange={(e) => F([...e.target.files])}
                  />
                  {admin ? (
                    <div className="actions">
                      {["approved", "verified", "enabled"].map((k) => (
                        <label key={k}>
                          <input
                            type="checkbox"
                            checked={b[k]}
                            onChange={(e) => set({ [k]: e.target.checked })}
                          />
                          {k}
                        </label>
                      ))}
                    </div>
                  ) : (
                    <p>
                      Saving submits this listing for review. Published listings
                      are hidden during review. Disabled listings require admin
                      help.
                    </p>
                  )}
                </>
              )}
              <button className="primary" disabled={busy}>
                {admin ? "Save" : "Submit for review"}
              </button>
              {admin && b.id && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    confirm("Delete this record?") &&
                    run(async () => {
                      check(await db.from(table).delete().eq("id", b.id));
                      select();
                      await load();
                    })
                  }
                >
                  Delete
                </button>
              )}
            </form>
          </div>
        )}
        {(msg || busy) && (
          <div className="toast" role="status">
            {busy ? "Working…" : msg}
          </div>
        )}
      </article>
    </main>
  );
}
