import { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { MarkerClusterGroup } from 'leaflet.markercluster';
import { LocateFixed, Maximize, Search } from 'lucide-react';
import wrench from 'lucide-static/icons/wrench.svg?raw';
import bike from 'lucide-static/icons/motorbike.svg?raw';
import cog from 'lucide-static/icons/cog.svg?raw';
import building from 'lucide-static/icons/warehouse.svg?raw';
import tyre from 'lucide-static/icons/life-buoy.svg?raw';
import patch from 'lucide-static/icons/circle-dot.svg?raw';
import battery from 'lucide-static/icons/battery-charging.svg?raw';
import zap from 'lucide-static/icons/zap.svg?raw';
import siren from 'lucide-static/icons/siren.svg?raw';

const ICONS = { parts: cog, mechanic: wrench, bike, service: building, tyres: tyre, puncture: patch, battery, electrical: zap, emergency: siren };
function iconFor(s) {
  if (s.kinds?.some((k) => /bike|scooter/.test(k)) || (s.groups[0] === 'mechanic' && /bike|two.?wheel|motor ?cycle|scooter/i.test(s.name))) return ICONS.bike;
  if (s.kinds?.includes('puncture') || (s.groups[0] === 'tyres' && /puncture/i.test(s.name))) return ICONS.puncture;
  return ICONS[s.groups[0]] || cog;
}
const pinIcon = (s, on) => { const n = s.listing ? 32 : 38; return L.divIcon({ className: '', html: `<span class="pin ${s.listing ? '' : 'ours'} ${on ? 'on' : ''}">${iconFor(s)}</span>`, iconSize: [n, n], iconAnchor: [n / 2, n + 5] }); };
export default function MapView({ center, zoom = 13, me, shops = [], selected, onOpen, pinAt, onArea, onLocate, pin, onPin, pickable, route }) {
  const box = useRef(null), map = useRef(null), layers = useRef({}), marks = useRef(new Map()), quiet = useRef(true), call = useRef({});
  const [moved, setMoved] = useState(false), [tilesDown, setTilesDown] = useState(false);
  call.current = { onOpen, onPin, onArea };
  useEffect(() => {
    const m = map.current = L.map(box.current, { zoomControl: false }).setView(center, zoom);
    L.control.zoom({ position: 'bottomright' }).addTo(m);
    let failed = 0;
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors' }).on('tileerror', () => { if (++failed > 3) setTilesDown(true); }).on('tileload', () => { failed = 0; setTilesDown(false); }).addTo(m);
    layers.current.shops = new MarkerClusterGroup({ maxClusterRadius: 46, showCoverageOnHover: false, iconCreateFunction: (c) => L.divIcon({ className: '', html: `<span class="cluster">${c.getChildCount()}</span>`, iconSize: [40, 40] }) }).addTo(m);
    layers.current.over = L.layerGroup().addTo(m);
    m.on('moveend', () => { if (quiet.current) { quiet.current = false; return; } setMoved(true); });
    m.on('click', (e) => pickable && call.current.onPin?.({ lat: e.latlng.lat, lng: e.latlng.lng }));
    const watch = new ResizeObserver(() => m.invalidateSize()); watch.observe(box.current);
    setTimeout(() => { quiet.current = false; }, 400);
    return () => { watch.disconnect(); m.remove(); };
  }, []); // eslint-disable-line
  useEffect(() => { quiet.current = true; map.current.setView(center, Math.max(map.current.getZoom(), pickable ? 7 : zoom)); setMoved(false); setTimeout(() => { quiet.current = false; }, 400); }, [center?.lat, center?.lng, zoom]); // eslint-disable-line
  useEffect(() => {
    const g = layers.current.shops; g.clearLayers(); marks.current.clear();
    const list = shops.map((s) => { const k = L.marker(s.point, { icon: pinIcon(s, false), title: s.name, alt: s.name, keyboard: true }); k.on('click', () => call.current.onOpen?.(s)); marks.current.set(s.id, k); return k; });
    g.addLayers(list);
  }, [shops]);
  // `pinAt` marks a spot whose shop details are missing.
  useEffect(() => { if (!pinAt) return; const k = L.marker(pinAt, { icon: pinIcon({ groups: ['parts'], name: '', listing: 1 }, true) }).addTo(map.current); return () => k.remove(); }, [pinAt?.lat, pinAt?.lng]); // eslint-disable-line
  useEffect(() => {
    if (!selected) return;
    const k = marks.current.get(selected.id);
    if (!k) return;
    k.setIcon(pinIcon(selected, true)); quiet.current = true;
    layers.current.shops.zoomToShowLayer(k, () => setTimeout(() => { quiet.current = false; }, 500));
    // The name is a text node, because listing names come from public sources.
    k.bindTooltip(document.createTextNode(selected.name), { permanent: true, direction: 'top', offset: [0, -52], className: 'pin-name' });
    return () => { k.unbindTooltip(); k.setIcon(pinIcon(selected, false)); };
  }, [selected?.id, shops]); // eslint-disable-line
  useEffect(() => {
    const g = layers.current.over; g.clearLayers();
    if (me) { if (me.accuracy) L.circle(me, { radius: me.accuracy, color: '#1a66ff', weight: 1, fillOpacity: 0.1, interactive: false }).addTo(g); L.marker(me, { icon: L.divIcon({ className: '', html: '<span class="me" style="display:block"></span>', iconSize: [18, 18] }), title: 'Your location', interactive: false }).addTo(g); }
    if (pin) { const k = L.marker(pin, { draggable: !!onPin, autoPan: true, title: 'Shop location. Drag to adjust', icon: L.divIcon({ className: '', html: `<span class="pin ours">${cog}</span>`, iconSize: [38, 38], iconAnchor: [19, 43] }) }).addTo(g); k.on('dragend', () => { const p = k.getLatLng(); quiet.current = true; call.current.onPin?.({ lat: p.lat, lng: p.lng }); }); }
    if (route) { const line = L.polyline(route.line, { color: '#1a66ff', weight: 5, opacity: 0.85 }).addTo(g); quiet.current = true; map.current.fitBounds(line.getBounds(), { padding: [40, 40] }); setTimeout(() => { quiet.current = false; }, 600); }
  }, [me, pin, route]); // eslint-disable-line
  const searchHere = () => { const b = map.current.getBounds(), c = map.current.getCenter(); setMoved(false); onArea({ lat: c.lat, lng: c.lng }, Math.min(50000, Math.max(1000, Math.round(c.distanceTo(b.getNorthEast()))))); };
  return (
    <div className="map">
      <div ref={box} role="application" aria-label="Map" />
      {onArea && moved && <div className="map-area"><button className="btn sm" onClick={searchHere}><Search size={16} />Search this area</button></div>}
      <div className="map-tools">{onLocate && <button className="btn sm" onClick={onLocate}><LocateFixed size={16} />Locate me</button>}
        {onArea && document.fullscreenEnabled && <button className="btn sm" aria-label="Full screen map" onClick={(e) => (document.fullscreenElement ? document.exitFullscreen() : e.currentTarget.closest('.map').requestFullscreen())}><Maximize size={16} /></button>}</div>
      {tilesDown && <p className="note" style={{ position: 'absolute', zIndex: 500, left: 12, bottom: 30, right: 60 }}>Street map images are not loading. Shop positions are still correct.</p>}
    </div>
  );
}
