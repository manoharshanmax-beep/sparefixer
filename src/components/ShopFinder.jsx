import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowLeft, Bookmark, Map as MapIcon, MapPin, Navigation, Phone, Route, Search } from 'lucide-react';
import { useStore } from '../context/Store.jsx';
import { GROUPS } from '../data/categories.js';
import { isOpen } from '../services/hours.js';
import { directionsUrl, distanceText, drivingRoute, gps, metres, publicListings } from '../services/location.js';
import { plural, searchable } from '../services/text.js';
import { LIVE } from '../services/live.js';
import { call } from '../live/api.js';
import { kindLabel, mapPath, OpenState, ShopCard, ShopFront, ShopRow, RemoveShop, telOf, useSaveShop, withoutRemoved } from './Shops.jsx';
import PlacePicker from './PlacePicker.jsx';
import { Dialog, Loading, Note } from './ui.jsx';
const MapView = lazy(() => import('./MapView.jsx'));

const RADII = [1, 5, 10, 25, 50];
// Everything near a point: registered shops and public listings, nearest first.
// `own` lists registered shops before a location is known: 'far' for those in these groups, 'all' for every kind of business.
// Once there is a location, nothing outside the chosen distance is shown, whoever it belongs to.
function useNearby(groups, at, own) {
  const { place, setPlace, visibleShops, overrides } = useStore();
  const [finding, setFinding] = useState(false), [problem, setProblem] = useState('');
  const [km, setKm] = useState(10), [only, setOnly] = useState([]), [openNow, setOpenNow] = useState(false);
  const [area, setArea] = useState(null); // a map area being searched instead of `place`
  const [raw, setFound] = useState(null), found = useMemo(() => raw && { ...raw, list: withoutRemoved(raw.list, overrides) }, [raw, overrides]);
  const point = at?.point || area?.point || place, radius = at?.radius || area?.radius || km * 1000;
  const locate = useCallback(async () => { setFinding(true); setProblem(''); try { setArea(null); setPlace(await gps(5000)); } catch (e) { setProblem(e.message); } setFinding(false); }, [setPlace]);
  const asked = useRef(false);
  // Opening a list or the map asks for GPS, unless the visitor already chose a place by hand or opened one exact shop.
  useEffect(() => { if (!asked.current && !at) { asked.current = true; if (place?.source !== 'manual') locate(); } }, []); // eslint-disable-line
  // While GPS is in use, follow the visitor and refresh after 300 m of movement.
  useEffect(() => {
    if (place?.source !== 'gps' || !navigator.geolocation) return;
    const id = navigator.geolocation.watchPosition((p) => { const n = { lat: p.coords.latitude, lng: p.coords.longitude }; if (metres(n, place) > 300) setPlace({ ...n, accuracy: p.coords.accuracy, source: 'gps', label: 'Your location' }); }, () => {}, { enableHighAccuracy: true, maximumAge: 15000 });
    return () => navigator.geolocation.clearWatch(id);
  }, [place, setPlace]);
  useEffect(() => {
    if (!point) return;
    let on = true; setFound(null);
    publicListings(point, radius, (r) => on && setFound(r));
    return () => { on = false; };
  }, [point?.lat, point?.lng, radius]); // eslint-disable-line
  // With the marketplace server, the database itself measures which registered shops are inside the circle.
  const [near, setNear] = useState(null);
  useEffect(() => {
    if (!LIVE || !point) return;
    let on = true;
    call('GET', `/shops/near?lat=${point.lat}&lng=${point.lng}&km=${Math.min(100, radius / 1000)}`).then((l) => on && setNear(l), () => on && setNear(null));
    return () => { on = false; };
  }, [point?.lat, point?.lng, radius, visibleShops]); // eslint-disable-line
  const from = place || point;
  const all = useMemo(() => {
    const ours = (near || visibleShops).filter((s) => (point ? metres(point, s.point) <= radius * 1.005 && (near || metres(point, s.point) <= radius) : own));
    return [...ours, ...((point && found?.list) || [])].filter((s) => (own === 'all' && !s.listing) || s.groups.some((g) => groups.includes(g))).map((s) => ({ ...s, metres: from ? metres(from, s.point) : null })).sort((a, b) => a.metres - b.metres);
  }, [visibleShops, near, found, point, radius, from, groups, own]);
  const list = useMemo(() => all.filter((s) => (!only.length || s.groups.some((g) => only.includes(g))) && (!openNow || isOpen(s) === true)), [all, only, openNow]);
  return { place, point, radius, from, all, list, found, km, setKm, only, setOnly, openNow, setOpenNow, area, setArea, finding, problem, setProblem, locate, groups };
}

function Ask({ n, noun }) {
  return <div className="sheet stack" style={{ maxWidth: 620 }}><h2>{n.finding ? 'Finding your location' : 'Where should we look?'}</h2>
    {n.finding ? <><p className="soft">Allow location when your browser asks. We use it only to sort {noun} by distance.</p><Loading rows={2} /></> : <PlacePicker problem={n.problem} />}</div>;
}
function Bar({ n, children }) {
  const [ask, setAsk] = useState(false);
  return <><div className="between near-bar">
    <button className="btn line sm" onClick={() => setAsk(true)}><MapPin size={16} />{n.area ? 'Map area' : n.place.label}, change</button>
    <div className="row"><label className="row-s small"><span>Within</span><select className="input" style={{ width: 'auto', minHeight: 36, padding: '4px 8px', fontSize: 14 }} value={n.area ? '' : n.km} onChange={(e) => { n.setArea(null); n.setKm(+e.target.value); }}>{n.area && <option value="">Map area</option>}{RADII.map((r) => <option key={r} value={r}>{r} km</option>)}</select></label>{children}</div></div>
    <div className="chips slide" role="group" aria-label="Filter">{n.groups.length > 1 && n.groups.map((g) => { const c = n.all.filter((s) => s.groups.includes(g)).length; return <button key={g} className="chip" aria-pressed={n.only.includes(g)} onClick={() => n.setOnly((o) => (o.includes(g) ? o.filter((x) => x !== g) : [...o, g]))}>{GROUPS[g]}<span className="num" style={{ opacity: .7 }}>{c}</span></button>; })}<button className="chip" aria-pressed={n.openNow} onClick={() => n.setOpenNow(!n.openNow)}>Open now</button></div>
    {n.problem && <Note kind="warn">{n.problem} Showing results around {n.place.label.toLowerCase()} instead.</Note>}
    {ask && <Dialog title="Where are you?" onClose={() => setAsk(false)}><PlacePicker onDone={() => { n.setArea(null); n.setProblem(''); setAsk(false); }} /></Dialog>}</>;
}
const None = ({ n, noun }) => <div className="empty"><h2>{n.openNow ? 'Nothing here says it is open now' : `No ${noun} listed here`}</h2><p>{n.found?.warning || (n.openNow ? 'Many listings do not give their hours. Turn off “Open now” to see them.' : 'Try a wider distance or another place.')}</p>{!n.openNow && n.km < 50 && <button className="btn line" onClick={() => { n.setArea(null); n.setKm(RADII[RADII.indexOf(n.km) + 1]); }}>Search within {RADII[RADII.indexOf(n.km) + 1]} km</button>}</div>;

// The Shops, Mechanics and Service centres pages: a plain list. Choosing one opens the map at its exact spot.
let last = null; // the row that was opened, so Back returns to it
export function NearList({ groups, noun, from }) {
  const n = useNearby(groups, null, from === 'shops' ? 'all' : 'far'), [params, setParams] = useSearchParams(), [shown, setShown] = useState(40), [name, setName] = useState('');
  const need = params.get('need'), list = useMemo(() => (name ? n.list.filter((s) => searchable(s.name).includes(searchable(name))) : n.list), [n.list, name]);
  useEffect(() => { if (!last || !n.found) return; const i = list.findIndex((s) => s.id === last); last = null; if (i < 0) return; if (i >= shown) setShown(i + 10); const id = list[i].id; setTimeout(() => document.getElementById('row-' + id)?.scrollIntoView({ block: 'center', behavior: 'instant' }), 60); }, [n.found]); // eslint-disable-line
  const ours = list.filter((s) => !s.listing), others = list.filter((s) => s.listing);
  const registered = ours.length > 0 && <section><h2 className="h3" style={{ marginBottom: 10 }}>On Sparefixer</h2><div className="shop-cards">{ours.map((s) => <ShopCard key={s.id} shop={s} to={mapPath(s, from)} onOpen={() => { last = s.id; }} />)}</div></section>;
  if (!n.point) return <div className="stack-l"><Ask n={n} noun={noun} />{registered}</div>;
  const row = (s) => <ShopRow key={s.id} shop={s} to={mapPath(s, from)} onOpen={() => { last = s.id; }} />;
  return (
    <div className="stack">
      {need && <Note>Looking for <b>{need}</b>. Call before you travel, and quote the number on your old part. <button className="link" onClick={() => setParams({}, { replace: true })}>Clear</button></Note>}
      <Bar n={n}><Link className="btn line sm" to="/maps"><MapIcon size={16} />See all on the map</Link></Bar>
      <div className="between"><p className="soft" aria-live="polite">{n.found || ours.length ? `${plural(list.length, noun.replace(/s$/, ''))} found, nearest first` : `Looking for ${noun}`}</p><label className="find"><Search size={16} aria-hidden="true" /><input type="search" value={name} onChange={(e) => setName(e.target.value)} placeholder="Find by name" aria-label={`Find ${noun} by name`} /></label></div>
      {registered}
      {!n.found && !list.length ? <Loading rows={5} /> : others.length ? <section>{ours.length > 0 && <h2 className="h3" style={{ marginBottom: 10 }}>More {noun} nearby</h2>}<div className="near">{others.slice(0, shown).map(row)}</div>{others.length > shown && <button className="btn line" style={{ marginTop: 16 }} onClick={() => setShown(shown + 40)}>Show more</button>}</section> : !ours.length && <None n={n} noun={noun} />}
      <p className="small faint measure">Distances are straight line. {noun[0].toUpperCase() + noun.slice(1)} marked “public listing” come from open map data and are not Sparefixer sellers, so call before you travel.</p>
    </div>
  );
}

const ALL = Object.keys(GROUPS);
export default function MapPage() {
  const [q] = useSearchParams(), id = q.get('shop'), lat = +q.get('lat'), lng = +q.get('lng');
  return id && lat && lng ? <MapFocus key={id} id={id} point={{ lat, lng }} from={q.get('from')} /> : <MapAll />;
}

// The full map, with the list beside it.
function MapAll() {
  const n = useNearby(ALL), nav = useNavigate(), [shown, setShown] = useState(40);
  const onMap = useMemo(() => n.list.slice(0, 1500), [n.list]);
  if (!n.point) return <Ask n={n} noun="places" />;
  return (
    <div className="stack"><Bar n={n} />
      <div className="finder"><div className="list">{!n.found && !n.all.length ? <div style={{ padding: 16 }}><Loading rows={5} /></div> : n.list.length ? <>{n.list.slice(0, shown).map((s) => <ShopRow key={s.id} shop={s} to={mapPath(s)} />)}{n.list.length > shown && <div style={{ padding: 16 }}><button className="btn line full" onClick={() => setShown(shown + 40)}>Show more</button></div>}</> : <None n={n} noun="places" />}</div>
        <Suspense fallback={<div className="map" />}><MapView center={n.point} me={n.place?.source === 'gps' ? n.place : null} shops={onMap} onOpen={(s) => nav(mapPath(s))} onArea={(p, r) => n.setArea({ point: p, radius: r })} onLocate={n.locate} /></Suspense></div>
      <p className="small faint" aria-live="polite">{n.found ? `${plural(n.list.length, 'place')} found.` : 'Looking for places.'} Distances are straight line. Public listings are not Sparefixer sellers.</p></div>
  );
}

// One shop at its exact position, with its details and what is around it.
const BACK = { shops: ['/shops', 'All shops'], mechanics: ['/mechanics', 'All mechanics'], centres: ['/service-centres', 'All service centres'] };
function MapFocus({ id, point, from }) {
  const { state } = useLocation(), nav = useNavigate(), { place, shops, online } = useStore(), save = useSaveShop();
  const at = useMemo(() => ({ point, radius: 1500 }), [point.lat, point.lng]); // eslint-disable-line
  const n = useNearby(ALL, at), [route, setRoute] = useState(null);
  const shop = shops.find((s) => s.id === id) || n.found?.list.find((s) => s.id === id) || state?.shop;
  const others = useMemo(() => n.all.filter((s) => s.id !== id).map((s) => ({ ...s, metres: metres(point, s.point) })).sort((a, b) => a.metres - b.metres), [n.all, id]); // eslint-disable-line
  const onMap = useMemo(() => (shop ? [shop, ...others] : others), [shop?.id, others]); // eslint-disable-line
  const [to, label] = BACK[from] || ['/maps', 'Whole map'];
  const showRoute = async () => { setRoute({ busy: true }); try { setRoute(await drivingRoute(place, shop.point)); } catch { setRoute({ error: true }); } };
  const back = <button className="btn quiet sm" style={{ justifySelf: 'start', marginLeft: -10 }} onClick={() => (state?.shop && from ? nav(-1) : nav(to))}><ArrowLeft size={17} />{label}</button>;
  return (
    <div className="focus">
      <div className="focus-side">
        {back}
        {!shop ? n.found ? <div className="stack-s"><h1>That place is no longer listed</h1><p className="soft">The pin shows where it was.</p></div> : <Loading rows={2} /> : <>
          {shop.cover && <div className="photo cover" style={{ aspectRatio: 2, borderRadius: 14 }}><ShopFront shop={shop} /></div>}
          <div><h1>{shop.name}</h1><p className="soft">{kindLabel(shop)}</p></div>
          <div className="row">{place && <span className="tag" title="Straight-line distance">{distanceText(metres(place, shop.point))} away</span>}{!shop.listing || shop.hours ? <OpenState shop={shop} /> : null}<span className="tag">{shop.listing ? `Public listing, ${shop.listing}` : online ? 'On Sparefixer' : 'Sparefixer demo shop'}</span></div>
          {(shop.address || shop.city) && <p>{[shop.address, shop.landmark, shop.city, shop.pin].filter(Boolean).join(', ')}</p>}
          <div className="focus-acts">{!shop.listing && <Link className="btn" to={`/shops/${shop.slug}`}>Visit shop page</Link>}<a className={`btn ${shop.listing ? '' : 'line'}`} href={directionsUrl(shop.point)} target="_blank" rel="noopener noreferrer"><Navigation size={17} />Directions</a>{shop.phone && <a className="btn line" href={telOf(shop.phone)}><Phone size={17} />Call {shop.phone.split(/[;,]/)[0]}</a>}{place && <button className="btn line" onClick={showRoute} disabled={route?.busy}><Route size={17} />Show route</button>}<button className="btn line" aria-pressed={save.isSaved(shop.id)} onClick={() => save.flip(shop)}><Bookmark size={17} fill={save.isSaved(shop.id) ? 'currentColor' : 'none'} />{save.isSaved(shop.id) ? 'Saved' : 'Save'}</button><RemoveShop shop={shop} className="btn line" onDone={() => nav(to)} /></div>
          {route && <Note kind={route.error ? 'warn' : ''}>{route.busy ? 'Finding a driving route' : route.error ? 'The route service is not answering. Use Directions to open it in Google Maps.' : <><b>{distanceText(route.metres)} by road</b>, about {route.minutes} minutes without traffic.</>}</Note>}
        </>}
        {others.length > 0 && <section><h2 className="h3">Close by</h2><div className="rows">{others.slice(0, 5).map((s) => <Link key={s.id} className="close-by" to={mapPath(s, from)} state={{ shop: s }}><span>{s.name}<small>{kindLabel(s)}</small></span><span className="num small">{distanceText(s.metres)}</span></Link>)}</div></section>}
      </div>
      <Suspense fallback={<div className="map" />}><MapView center={point} zoom={17} me={place} shops={onMap} selected={shop} onOpen={(s) => s.id !== id && nav(mapPath(s, from), { state: { shop: s } })} pinAt={shop ? null : point} route={route?.line ? route : null} /></Suspense>
    </div>
  );
}
