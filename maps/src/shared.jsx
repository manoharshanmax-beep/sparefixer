import React, { useEffect, useRef } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import "leaflet.markercluster";
import "leaflet.markercluster/dist/MarkerCluster.css";
import { createClient } from "@supabase/supabase-js";
import { renderToStaticMarkup } from "react-dom/server";
import {
  Wrench,
  Car,
  Bike,
  Cog,
  CircleDot,
  BatteryCharging,
  Zap,
  Truck,
  LifeBuoy,
  MapPin,
} from "lucide-react";
import { cats } from "./core";
export const icons = [
  Car,
  Bike,
  Cog,
  CircleDot,
  BatteryCharging,
  Zap,
  Wrench,
  Truck,
  LifeBuoy,
];
export let cfg = {},
  db;
export async function init() {
  cfg = await (await fetch("/api/config")).json();
  if (cfg.url && cfg.key) db = createClient(cfg.url, cfg.key);
}
let cache = new Map();
export async function api(path, data, ttl = 0) {
  let body = JSON.stringify(data),
    key = path + body;
  if (cache.get(key)?.until > Date.now()) return cache.get(key).data;
  let res = await fetch("/api/" + path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body,
    signal: AbortSignal.timeout(26000),
  });
  if (!res.ok)
    throw Error(
      res.status === 429
        ? "Too many requests. Try again in a minute."
        : path + " unavailable",
    );
  let out = await res.json();
  if (ttl) {
    if (cache.size > 32) cache.clear();
    cache.set(key, { until: Date.now() + ttl, data: out });
  }
  return out;
}
export const track = (kind) => api("event", { kind }).catch(() => {});
export function Brand() {
  return (
    <a className="brand" href="/">
      <i>
        <MapPin size={21} strokeWidth={3} />
      </i>
      Sparefixer <span>Maps</span>
    </a>
  );
}
const xy = (p) => [p.lat, p.lon];
export function MapView({
  focus,
  gps,
  items = [],
  onPick,
  onSelect,
  route,
  edit,
  selected,
}) {
  const root = useRef(),
    map = useRef(),
    latest = useRef();
  latest.current = { onPick, onSelect };
  useEffect(() => {
    let m = (map.current = L.map(root.current, {
      zoomControl: false,
      maxZoom: 19,
      worldCopyJump: true,
    }).fitWorld());
    L.tileLayer(cfg.tiles || "https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution:
        '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> ' +
        (cfg.credit || ""),
      maxZoom: 19,
    }).addTo(m);
    L.control.zoom({ position: "topright" }).addTo(m);
    m.on("click", (e) =>
      latest.current.onPick?.({ lat: e.latlng.lat, lon: e.latlng.lng }),
    );
    let obs = new ResizeObserver(() => m.invalidateSize());
    obs.observe(root.current);
    return () => {
      obs.disconnect();
      m.remove();
    };
  }, []);
  useEffect(() => {
    if (focus) map.current.setView(xy(focus), focus.zoom || 15);
  }, [focus]);
  useEffect(() => {
    let group = L.layerGroup().addTo(map.current);
    if (gps) {
      if (gps.accuracy)
        L.circle(xy(gps), {
          radius: gps.accuracy,
          color: "#2685ff",
          weight: 1,
        }).addTo(group);
      L.circleMarker(xy(gps), {
        radius: 9,
        weight: 3,
        color: "white",
        fillOpacity: 1,
        fillColor: gps.accuracy ? "#1575ff" : "#ff5a1f",
      }).addTo(group);
    }
    return () => group.remove();
  }, [gps]);
  useEffect(() => {
    let m = map.current,
      g = L.markerClusterGroup({
        maxClusterRadius: 42,
        disableClusteringAtZoom: 18,
        iconCreateFunction: (c) =>
          L.divIcon({
            className: "cluster",
            iconSize: [36, 36],
            html: String(c.getChildCount()),
          }),
      }).addTo(m);
    for (let b of items) {
      let Icon = icons[cats.indexOf(b.categories?.[0])] || Wrench;
      let marker = L.marker(xy(b), {
        draggable: edit,
        title: b.name,
        icon: L.divIcon({
          className: "pin " + (selected === b.id ? "chosen" : ""),
          iconSize: [34, 34],
          html: renderToStaticMarkup(<Icon size={18} />),
        }),
      });
      marker.on("click", () => latest.current.onSelect?.(b));
      if (edit)
        marker.on("dragend", () => {
          let p = marker.getLatLng();
          latest.current.onPick({ lat: p.lat, lon: p.lng });
        });
      g.addLayer(marker);
    }
    return () => g.remove();
  }, [items, selected, edit]);
  useEffect(() => {
    if (!route) return;
    let line = L.geoJSON(route.geometry, {
      style: { color: "#2563eb", weight: 6 },
    }).addTo(map.current);
    map.current.fitBounds(line.getBounds(), { padding: [45, 45], maxZoom: 17 });
    return () => line.remove();
  }, [route]);
  return <div className="canvas" ref={root} />;
}
