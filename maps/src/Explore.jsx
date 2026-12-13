import React, { useState as S, useRef, useEffect as E } from "react";
let Hours;
import { Brand, MapView, api, cfg, db, icons, track } from "./shared";
import {
  parse,
  cats,
  osm,
  distance,
  shortlist,
  rank,
  watch,
  offRoute,
} from "./core";
import {
  Search,
  Mic,
  LocateFixed,
  Sun,
  Moon,
  MapPin,
  Navigation,
  Phone,
  MessageCircle,
  X,
  BadgeCheck,
  ArrowUpRight,
  ChevronDown,
} from "lucide-react";
const fmt = (m) =>
  m < 1000 ? Math.round(m) + " m" : (m / 1000).toFixed(1) + " km";
const eta = (s) => Math.max(1, Math.round(s / 60)) + " min";
function isOpen(s) {
  if (!s || !Intl.DateTimeFormat().resolvedOptions().timeZone) return false;
  try {
    return new Hours(s).getState();
  } catch {
    return false;
  }
}
const digits = (s) => String(s || "").replace(/\D/g, "");
const speech = window.SpeechRecognition || window.webkitSpeechRecognition;
const modeName = {
  drive: "Driving",
  walk: "Walking",
  motorcycle: "Motorcycle",
};
const initialId = new URLSearchParams(location.search).get("shop");
export default function Explore() {
  const [gps, G] = S(),
    [origin, O] = S(),
    [focus, F] = S(),
    [manual, M] = S(false),
    [pick, P] = S(false),
    [err, H] = S("Waiting for location permission…"),
    [dark, D] = S(false),
    [km, K] = S(5),
    [query, Q] = S(""),
    [intent, I] = S({}),
    [mode, B] = S(cfg.modes[0] || "drive"),
    [rows, R] = S([]),
    [offers, A] = S([]),
    [message, T] = S(""),
    [busy, L] = S(false),
    [chosen, C] = S(),
    [route, U] = S(),
    [routeMsg, V] = S(""),
    [lang, Y] = S("en-IN"),
    [rev, W] = S(0),
    [fold, Z] = S(false),
    [voice, J] = S(""),
    [retry, restart] = S(0);
  const [places, setPlaces] = S([]),
    searchId = useRef(0);
  const first = useRef(true),
    seq = useRef(0),
    last = useRef(0),
    deep = useRef(initialId);
  function stop() {
    seq.current++;
    U(null);
    V("");
  }
  function choose(b) {
    deep.current = null;
    stop();
    C(b);
    Z(false);
    if (b) F({ ...b, zoom: 18 });
  }
  function reset() {
    searchId.current++;
    setPlaces([]);
    stop();
    C(null);
    Z(false);
  }
  E(() => {
    if (manual) return;
    return watch(
      navigator.geolocation,
      (p) => {
        G(p);
        H(
          p.accuracy > 500
            ? "GPS accuracy ±" + fmt(p.accuracy) + ". Refine with a pin."
            : "",
        );
        if (first.current) {
          first.current = false;
          F(p);
        }
        if (p.accuracy <= 2000)
          O((old) =>
            !old || distance(old, p) > 220 || old.accuracy > p.accuracy * 3
              ? p
              : old,
          );
      },
      (s) => {
        H(s);
        P(true);
      },
    );
  }, [manual, retry]);
  E(() => {
    if (!db) return;
    let sub = db
      .channel("maps")
      .on(
        "postgres_changes",
        { event: "UPDATE", schema: "public", table: "revision" },
        () => W((v) => v + 1),
      )
      .subscribe();
    if (initialId)
      db.from("directory")
        .select("data")
        .eq("id", initialId)
        .maybeSingle()
        .then(({ data }) => {
          if (data && deep.current) {
            choose(data.data);
            deep.current = initialId;
          }
        });
    return () => db.removeChannel(sub);
  }, []);
  function locate() {
    reset();
    M(false);
    P(false);
    first.current = true;
    H("Locating…");
    restart((v) => v + 1);
    if (gps && gps.accuracy <= 2000) {
      F({ ...gps });
      O(gps);
    } else O(null);
  }
  function pin(p) {
    J("");
    reset();
    M(true);
    P(false);
    O(p);
    F(p);
    H("Using selected location");
  }
  async function search(raw) {
    let id = ++searchId.current;
    setPlaces([]);
    Z(false);
    Q(raw);
    let a = parse(raw);
    J("");
    if (a.place) {
      try {
        J("Looking up places…");
        let matches = await api("place", { query: a.place }, 3600000);
        if (id !== searchId.current) return;
        if (!matches.length) throw Error();
        J("Choose the correct area");
        setPlaces(matches.map((p) => ({ ...p, intent: a })));
        return;
      } catch {
        if (id !== searchId.current) return;
        I(a);
        J("Place unavailable. Drop a pin to search this area.");
        P(true);
        return;
      }
    } else if (manual && /near me|nearby|அருகில்/.test(raw.toLowerCase()) && gps)
      locate();
    if (a.km) K(a.km);
    reset();
    I(a);
  }
  function listen() {
    let r = new speech();
    r.lang = lang;
    J("Listening…");
    r.onresult = (e) => search(e.results[0][0].transcript);
    r.onerror = () => J("Voice unavailable. Type your request.");
    r.start();
  }
  E(() => {
    if (!db || !chosen || chosen.source || !rev) return;
    let current = true;
    db.from("directory")
      .select("data")
      .eq("id", chosen.id)
      .maybeSingle()
      .then(({ data, error }) => {
        if (!current || error) return;
        if (!data) {
          reset();
          deep.current = null;
        } else C(data.data);
      });
    return () => {
      current = false;
    };
  }, [rev, chosen?.id]);
  E(() => {
    if (!origin) {
      L(false);
      R([]);
      A([]);
      return;
    }
    let live = true;
    L(true);
    R([]);
    A([]);
    T("");
    let timer = setTimeout(async () => {
      let warnings = [],
        all = [];
      if (intent.open && !Hours)
        try {
          Hours = (await import("opening_hours")).default;
        } catch {
          warnings.push("Hours checker unavailable");
        }
      const p = { lat: origin.lat, lon: origin.lon };
      let local = db
        ? db
            .rpc("nearby", { x: p.lon, y: p.lat, r: km * 1000 })
            .abortSignal(AbortSignal.timeout(12000))
            .then(({ data, error }) => {
              if (error) throw error;
              return data;
            })
        : Promise.reject();
      let osmData = api(
        "shops",
        { p: { lat: +p.lat.toFixed(2), lon: +p.lon.toFixed(2) }, km: km + 0.8 },
        180000,
      );
      let publish = (list, note) => {
        if (!live) return;
        R(list);
        T([note, ...warnings].filter(Boolean).join(" · "));
      };
      await Promise.allSettled([
        local.then((data) => {
          if (!live) return;
          A(data.offers);
          all.push(...data.shops);
          publish(
            shortlist(all, origin, intent, km, isOpen),
            "Checking OpenStreetMap…",
          );
        }),
        osmData.then((data) => {
          all.push(...data.elements.map(osm));
          publish(
            shortlist(all, origin, intent, km, isOpen),
            "Checking local partners…",
          );
          if (data.elements.length === 2500)
            warnings.push("OSM limit reached. Narrow radius.");
        }),
      ]).then(([a, b]) => {
        if (a.status === "rejected")
          warnings.push(
            db
              ? "Partner directory offline"
              : "Partner directory not configured",
          );
        if (b.status === "rejected")
          warnings.push("OpenStreetMap search unavailable");
      });
      if (!live) return;
      let list = shortlist(all, origin, intent, km, isOpen);
      if (list.length) {
        track("discovery");
        publish(list, "Checking roads…");
        try {
          let top = list.slice(0, 12);
          let matrix = await api(
            "table",
            { mode, points: [p, ...top.map(({ lat, lon }) => ({ lat, lon }))] },
            60000,
          );
          list = [...rank(top, matrix), ...list.slice(12)];
          publish(list, "Road ranking · " + top.length + " closest by air");
        } catch {
          publish(list, "Road data unavailable · straight-line distances");
        }
      } else
        publish(
          [],
          warnings.length === 2
            ? "Could not load shops"
            : "No matches. Try a wider radius.",
        );
      if (live) {
        L(false);
        C((old) => old && (list.find((x) => x.id === old.id) || old));
      }
    }, 420);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [origin, intent, km, mode, rev]);
  async function start(b, reroute = false) {
    let id = ++seq.current;
    let from = manual ? origin : gps || origin;
    if (!from) return;
    if (!manual && from.accuracy > 500) {
      V("Location accuracy is low. Select a starting pin before navigating.");
      return;
    }
    V("Calculating route…");
    last.current = Date.now();
    try {
      let data = await api("route", {
        mode,
        points: [
          { lat: from.lat, lon: from.lon },
          { lat: b.lat, lon: b.lon },
        ],
      });
      if (id !== seq.current) return;
      let r = data.routes[0];
      if (!r) throw Error();
      U(r);
      V("");
      if (!reroute) track("navigation");
    } catch {
      if (id === seq.current) {
        U(null);
        V("No route available. Try Google Maps.");
      }
    }
  }
  E(() => {
    if (
      !route ||
      !gps ||
      manual ||
      !chosen ||
      gps.accuracy > 90 ||
      Date.now() - last.current < 20000
    )
      return;
    if (offRoute(gps, route.geometry.coordinates)) start(chosen, true);
  }, [gps]);
  let b = chosen,
    point = manual ? origin : gps;
  return (
    <main className={dark ? "dark" : ""}>
      <header>
        <Brand />
        <nav>
          <a href="https://sparefixer.com/#/shop">
            Shop parts <ArrowUpRight size={15} />
          </a>
          <a href="/owner">List your shop</a>
          <button title="Toggle theme" onClick={() => D(!dark)}>
            {dark ? <Sun /> : <Moon />}
          </button>
        </nav>
      </header>
      <div className="map">
        <MapView
          focus={focus}
          gps={point}
          items={b && !rows.some((x) => x.id === b.id) ? [b, ...rows] : rows}
          onSelect={choose}
          selected={b?.id}
          route={route}
          onPick={pick ? pin : null}
        />
        <div className="tools">
          <button
            className={pick ? "active" : ""}
            title="Choose a point"
            onClick={() => {
              P(!pick);
              Z(true);
            }}
          >
            <MapPin />
          </button>
          <button title="Locate Me" onClick={locate}>
            <LocateFixed />
          </button>
        </div>
        {pick && <div className="hint">Tap the map to set your location</div>}
      </div>
      <section className="finder">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            search(query);
          }}
        >
          <button title="Search">
            <Search />
          </button>
          <input
            value={query}
            onChange={(e) => Q(e.target.value)}
            placeholder="Ask Sparefixer AI or search shops"
            aria-label="Search"
          />
          {query && (
            <button type="button" title="Clear" onClick={() => search("")}>
              <X />
            </button>
          )}
          {speech && (
            <>
              <select
                aria-label="Voice language"
                value={lang}
                onChange={(e) => Y(e.target.value)}
              >
                <option value="en-IN">EN</option>
                <option value="ta-IN">தமிழ்</option>
              </select>
              <button title="Speak" type="button" onClick={listen}>
                <Mic />
              </button>
            </>
          )}
        </form>
        <div className="chips">
          {["All", ...cats].map((c, i) => {
            let Icon = icons[i - 1];
            return (
              <button
                key={c}
                className={(intent.cat || "All") === c ? "active" : ""}
                onClick={() => {
                  reset();
                  Q("");
                  I({ cat: i ? c : "" });
                }}
              >
                {Icon && <Icon size={16} />}
                {c}
              </button>
            );
          })}
        </div>
      </section>
      <aside className={fold ? "fold" : ""}>
        <div className="row">
          <strong>
            {b ? "Shop details" : intent.cat || "Nearby services"}
          </strong>
          {!b && (
            <select
              aria-label="Search radius"
              value={km}
              onChange={(e) => {
                reset();
                K(+e.target.value);
              }}
            >
              {[...new Set([1, 2, 5, 10, 20, 50, km])].map((v) => (
                <option value={v} key={v}>
                  {v} km
                </option>
              ))}
            </select>
          )}
          <select
            aria-label="Travel mode"
            value={mode}
            onChange={(e) => {
              stop();
              B(e.target.value);
            }}
          >
            {cfg.modes.map((m) => (
              <option key={m} value={m}>
                {modeName[m]}
              </option>
            ))}
          </select>
          {b && (
            <button
              title="Close"
              onClick={() => {
                deep.current = null;
                reset();
              }}
            >
              <X />
            </button>
          )}
          <button title="Toggle list" onClick={() => Z(!fold)}>
            <ChevronDown />
          </button>
        </div>
        {!fold && (
          <div className="scroll">
            {(voice || err) && <p role="status">{voice || err}</p>}
            {places.map((p, i) => (
              <button
                className="item"
                key={i}
                onClick={() => {
                  pin({ lat: p.lat, lon: p.lon, zoom: 13 });
                  J("");
                  I(p.intent);
                  if (p.intent.km) K(p.intent.km);
                }}
              >
                {p.label}
              </button>
            ))}
            {!origin && (
              <>
                <h2>Where do you need help?</h2>
                <p>
                  Allow GPS to see nearby services, or choose a starting point.
                  Search shares your location with Supabase, Overpass and
                  routing providers. The tile provider sees your map area. We
                  don’t save a GPS history.
                </p>
                <button
                  className="primary"
                  onClick={() => {
                    P(true);
                    Z(true);
                  }}
                >
                  Choose on map
                </button>
              </>
            )}
            {offers.map((o, i) => (
              <p className="offer" key={i}>
                {o.kind} · {o.title}
              </p>
            ))}
            {!b && (
              <>
                <p aria-live="polite">
                  {busy && !rows.length ? "Finding services…" : message}{" "}
                  {intent.open && " • Known hours only, device time"}
                </p>
                {origin && !busy && (
                  <button className="link" onClick={() => W((v) => v + 1)}>
                    Refresh results
                  </button>
                )}
                {rows.map((x, i) => (
                  <button key={x.id} className="shop" onClick={() => choose(x)}>
                    <div>
                      <small>
                        {!i && x.meters != null ? "CLOSEST BY ROAD · " : ""}
                        {x.categories.join(" · ")}
                      </small>
                      <h3>
                        {x.name} {x.verified && <BadgeCheck />}
                      </h3>
                      <span>{x.address || x.source}</span>
                    </div>
                    <div>
                      {x.meters != null ? (
                        <>
                          {fmt(x.meters)}
                          <br />
                          {eta(x.seconds)}
                        </>
                      ) : x.meters === null ? (
                        "No route"
                      ) : (
                        fmt(x.direct) + " direct"
                      )}
                    </div>
                  </button>
                ))}
              </>
            )}
            {b && (
              <>
                <h2>{b.name}</h2>
                <small>
                  {b.verified ? "✓ Verified partner" : b.source || "Sparefixer"}{" "}
                  · {b.categories.join(" · ")}
                </small>
                <p>
                  {b.address} {b.city}
                </p>
                <p>
                  {b.services} {b.vehicles}
                </p>
                <p>{b.hours || "Hours unknown"}</p>
                {b.photos?.map((f) => (
                  <img
                    key={f}
                    src={
                      db.storage.from("shop-images").getPublicUrl(f).data
                        .publicUrl
                    }
                  />
                ))}
                <div className="actions">
                  {digits(b.phone) && (
                    <a
                      href={
                        "tel:" + b.phone.split(";")[0].replace(/[^\d+]/g, "")
                      }
                    >
                      <Phone /> Call
                    </a>
                  )}
                  {digits(b.whatsapp) && (
                    <a href={"https://wa.me/" + digits(b.whatsapp)}>
                      <MessageCircle /> WhatsApp
                    </a>
                  )}
                </div>
                {origin && (
                  <button
                    className="primary"
                    onClick={() => (route ? stop() : start(b))}
                  >
                    <Navigation /> {route ? "End route" : "Start Navigation"}
                  </button>
                )}
                <p>{routeMsg}</p>
                {route && (
                  <>
                    <h3>
                      {fmt(route.distance)} · {eta(route.duration)}
                    </h3>
                    <ol>
                      {route.legs[0].steps.map((s, i) => (
                        <li key={i}>
                          {s.maneuver.type} {s.maneuver.modifier}{" "}
                          {s.maneuver.exit && "exit " + s.maneuver.exit}{" "}
                          {s.name} · {fmt(s.distance)}
                        </li>
                      ))}
                    </ol>
                  </>
                )}
                <a
                  className="link"
                  href={
                    "https://www.google.com/maps/dir/?api=1&destination=" +
                    b.lat +
                    "," +
                    b.lon +
                    "&travelmode=" +
                    {
                      walk: "walking",
                      drive: "driving",
                      motorcycle: "two-wheeler",
                    }[mode]
                  }
                  target="_blank"
                  rel="noreferrer"
                >
                  Open in Google Maps ↗
                </a>
              </>
            )}
            <footer>
              ©{" "}
              <a href="https://www.openstreetmap.org/copyright">
                OpenStreetMap contributors
              </a>{" "}
              · <a href="https://project-osrm.org/">OSRM</a> ·{" "}
              <a href="/admin">Admin</a>
            </footer>
          </div>
        )}
      </aside>
    </main>
  );
}
