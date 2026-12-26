import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { MapPin, Store as ShopIcon } from 'lucide-react';
import { useStore } from '../context/Store.jsx';
import { TYPES, typeOf } from '../data/types.js';
import { CATEGORIES, categoryOf } from '../data/categories.js';
import { applies, FUEL_NOTE, partType, partTypeByName } from '../data/partTypes.js';
import { loadVehicles, typeItem, useData } from '../services/catalogue.js';
import { fitFor, photoOf, soldOut, vehicleDetail, vehicleName } from '../services/fitment.js';
import { searchParts } from '../services/search.js';
import { distanceText, metres } from '../services/location.js';
import { inSentence, plural, searchable, span } from '../services/text.js';
import Listing, { Cards, fitTally } from '../components/Listing.jsx';
import PartsList, { NotApplicable, PartsRail, PartTile } from '../components/PartsList.jsx';
import Turntable from '../components/Turntable.jsx';
import BuyButtons from '../components/BuyButtons.jsx';
import VehiclePicker from '../components/VehiclePicker.jsx';
import { Empty, LoadError, Loading, MakeLogo, Note, Plate, useSeo, VehiclePic } from '../components/ui.jsx';
import { LIVE } from '../services/live.js';
import { call } from '../live/api.js';
import NotFound from './NotFound.jsx';

const fitting = (list, v) => (v ? list.filter((p) => fitFor(p, v).state !== 'no') : []);

export function Products() {
  const { published, vehicle } = useStore();
  const [q] = useSearchParams();
  useSeo('All products', 'Browse spare parts by category, maker and vehicle, with part numbers and pictures.');
  const mine = useMemo(() => fitting(published, vehicle), [published, vehicle]);
  const forMine = vehicle && q.get('fit') !== '0';
  return (
    <div className="wrap page stack-l"><h1>{forMine ? `Parts for your ${vehicleName(vehicle)}` : 'All products'}</h1>
      {forMine && !mine.length ? <Note><b>No verified compatible part found for your {vehicleName(vehicle)}.</b> The makers’ lists we hold give no part number for it yet. Open a part to see what to match, then take your old one to a shop near you. <Link className="link" to="/products?fit=0">Browse all parts</Link></Note> : <Listing products={published} />}
      {forMine && mine.length < 12 && <section>{mine.length > 0 && <div className="head"><h2>Every part your {vehicle.model} uses</h2></div>}<PartsList {...vehicle} parts={mine} /></section>}</div>
  );
}

export function Parts() {
  const { vehicle, published, setDialog, pickVehicle, toast } = useStore();
  useSeo('Look for parts', 'Choose your vehicle to see every part it uses.');
  const mine = useMemo(() => fitting(published, vehicle), [published, vehicle]);
  if (!vehicle) return <div className="wrap page"><div className="stack-l"><div><h1>Look for parts</h1><p className="soft measure">Answer a few questions about your vehicle to see every part it uses.</p></div><VehiclePicker onDone={(v) => { pickVehicle(v); toast(`Showing parts for your ${vehicleName(v)}`); }} /></div></div>;
  return (
    <div className="wrap page stack-l">
      <MyVehicle vehicle={vehicle}>{mine.length > 0 && <Link className="btn" to="/products">See {fitTally(mine, vehicle)}</Link>}<button className="btn line" onClick={() => setDialog({ name: 'vehicle' })}>Change vehicle</button></MyVehicle>
      <h1>Which part do you need?</h1>
      <PartsRail parts={mine} vehicle={vehicle} />
      <PartsList {...vehicle} parts={mine} />
    </div>
  );
}

export function MyVehicle({ vehicle: v, children }) {
  return (
    <div className="mine"><div className="pic"><VehiclePic type={v.type} photo={v.img} alt={v.exactPhoto ? vehicleName(v) : `${v.make} ${v.model}, another version`} /></div>
      <div className="stack"><Plate vehicle={v} />
        <div><h2>{vehicleName(v)}</h2><p className="soft">{vehicleDetail(v) || 'No engine or variant chosen'}</p>{(!v.img || !v.exactPhoto) && <p className="small faint">{v.img ? 'The photo shows another version.' : `Drawing of a typical ${inSentence(typeOf(v.type).label)}. We have no photo of this model yet.`}</p>}</div><div className="row">{children}</div></div></div>
  );
}

export function VehiclePage() {
  const { vehicle, pickVehicle, toast, setDialog } = useStore();
  const [q] = useSearchParams(), nav = useNavigate();
  const start = useMemo(() => { const s = {}; for (const k of ['type', 'make', 'model']) if (q.get(k)) s[k] = q.get(k); if (q.get('year')) s.year = +q.get('year'); return s; }, [q]);
  const [change, setChange] = useState(false);
  useSeo('Choose your vehicle', 'Choose vehicle type, make, model and year to see compatible spare parts.');
  const asking = !vehicle || change || q.get('type') || q.get('new');
  return (
    <div className="wrap page stack-l">
      <div><h1>{asking ? 'Choose your vehicle' : 'Your vehicle'}</h1>{asking && <p className="soft">It stays saved on this device so you only do this once.</p>}</div>
      {asking ? <VehiclePicker key={q.toString()} start={start} onDone={(v) => { pickVehicle(v); toast(`Showing parts for your ${vehicleName(v)}`); nav('/parts'); }} />
        : <MyVehicle vehicle={vehicle}><Link className="btn" to="/parts">See its parts</Link><button className="btn line" onClick={() => setChange(true)}>Add another</button><button className="btn quiet" onClick={() => setDialog({ name: 'vehicle' })}>Switch vehicle</button></MyVehicle>}
    </div>
  );
}

export function Brands() {
  const { data, error, retry } = useData(loadVehicles);
  const [q, setQ] = useSearchParams();
  const [find, setFind] = useState('');
  const type = typeOf(q.get('type')) ? q.get('type') : 'car';
  useSeo(`${typeOf(type).label} brands`, `Spare parts by ${inSentence(typeOf(type).label)} brand and model.`);
  return (
    <div className="wrap page stack">
      <h1>Vehicle brands</h1>
      <div className="between"><div className="chips slide" role="group" aria-label="Vehicle type" style={{ minWidth: 0 }}>{TYPES.map((t) => <button key={t.id} className="chip" aria-pressed={t.id === type} onClick={() => setQ({ type: t.id })}>{t.many}</button>)}</div>
        <input className="input" style={{ maxWidth: 260 }} type="search" value={find} onChange={(e) => setFind(e.target.value)} placeholder="Find a brand" aria-label="Find a brand" /></div>
      {error ? <LoadError retry={retry} /> : !data ? <Loading /> : <div className="brands">{Object.keys(data[type]).sort().filter((m) => searchable(m).includes(searchable(find))).map((m) => <Link key={m} to={`/brands/${type}/${encodeURIComponent(m)}`}><MakeLogo make={m} type={type} /><span>{m}<br /><small>{plural(data[type][m].length, 'model')}</small></span></Link>)}</div>}
      {typeOf(type).pic && <p className="small faint">This list is short. Model photos and production years for these vehicles still need a verified source.</p>}
    </div>
  );
}

const yearsOf = (m) => (m.un ? '' : span(Math.min(...m.g.map((g) => g[1])), Math.max(...m.g.map((g) => g[2]))));
export const modelPath = (type, make, model) => `/brands/${type}/${encodeURIComponent(make)}/${encodeURIComponent(model)}`;
export function Models() {
  const { type, make } = useParams();
  const { data, error, retry } = useData(loadVehicles);
  const [find, setFind] = useState('');
  const list = data?.[type]?.[make];
  useSeo(`${make} ${typeOf(type)?.many || ''} spare parts`, `Choose your ${make} model to see its spare parts.`);
  if (error) return <div className="wrap page"><LoadError retry={retry} /></div>;
  if (!data) return <div className="wrap page"><Loading /></div>;
  if (!list) return <NotFound title="We do not have that vehicle brand" text="It may be listed under another vehicle type." to="/brands" action="See all brands" />;
  const others = TYPES.filter((t) => t.id !== type && data[t.id]?.[make]);
  return (
    <div className="wrap page stack">
      <div className="between"><div className="row" style={{ gap: 20 }}><span className="logo-chip"><MakeLogo make={make} type={type} /></span><div><h1>{make} {inSentence(typeOf(type).many)}</h1><p className="soft">{plural(list.length, 'model')}. Choose yours to see every part it uses.</p></div></div>
        <input className="input" style={{ maxWidth: 260 }} type="search" value={find} onChange={(e) => setFind(e.target.value)} placeholder="Find a model" aria-label="Find a model" /></div>
      {others.length > 0 && <div className="chips slide">{others.map((t) => <Link key={t.id} className="chip" to={`/brands/${t.id}/${encodeURIComponent(make)}`}>{make} {inSentence(t.many)}</Link>)}</div>}
      <div className="models">{list.filter((m) => searchable(m.m).includes(searchable(find))).map((m) => <Link key={m.m} to={modelPath(type, make, m.m)}><span className="pic"><VehiclePic type={type} photo={photoOf(m)} alt={`${make} ${m.m}`} /></span><span>{m.m}{yearsOf(m) && <small>{yearsOf(m)}</small>}</span></Link>)}</div>
    </div>
  );
}

// Every part one model uses, before any year or engine is chosen.
export function ModelPage() {
  const { type, make, model } = useParams();
  const { data, error, retry } = useData(loadVehicles);
  const { published } = useStore();
  const m = data?.[type]?.[make]?.find((x) => x.m === model);
  const v = useMemo(() => ({ type, make, model }), [type, make, model]);
  const parts = useMemo(() => fitting(published, v), [published, v]);
  useSeo(`${make} ${model} spare parts`, `Every spare part for the ${make} ${model}, with pictures, part numbers and what to match.`);
  if (error) return <div className="wrap page"><LoadError retry={retry} /></div>;
  if (!data) return <div className="wrap page"><Loading /></div>;
  if (!m) return <NotFound title="We do not have that model" text="Check the spelling, or choose it from the brand page." to="/brands" action="See all brands" />;
  const photo = photoOf(m), q = `?type=${type}&make=${encodeURIComponent(make)}&model=${encodeURIComponent(model)}`;
  return (
    <div className="wrap page stack-l">
      <nav className="small soft row-s" aria-label="Breadcrumb" style={{ flexWrap: 'wrap', marginBottom: -16 }}><Link className="link" to={`/brands?type=${type}`}>{typeOf(type).many}</Link>/<Link className="link" to={`/brands/${type}/${encodeURIComponent(make)}`}>{make}</Link></nav>
      <div className="mine big"><div className="pic"><VehiclePic type={type} photo={photo} alt={`${make} ${model}`} eager /></div>
        <div className="stack"><span className="logo-chip"><MakeLogo make={make} type={type} /></span><div><h1>{make} {model} parts</h1><p className="soft" style={{ marginTop: 6 }}>{[yearsOf(m), m.ev && 'Electric', parts.length && plural(parts.length, 'part number') + ' on file'].filter(Boolean).join(', ') || 'Production years not checked yet'}</p>{m.like && <p className="small faint">The photo shows the {m.like[0]}, its closest relative here.</p>}{!photo && <p className="small faint">Drawing of a typical {inSentence(typeOf(type).label)}. We have no photo of this model yet.</p>}</div>
          <p className="measure">Choose the year and engine to check fit and see prices.</p><div className="row"><Link className="btn" to={`/vehicle${q}`}>This is my vehicle</Link></div></div></div>
      <PartsRail parts={parts} vehicle={v} />
      <PartsList type={type} ev={m.ev ? true : undefined} parts={parts} query={q} />
      <p className="small faint measure">These are the kinds of parts fitted to {inSentence(typeOf(type).many)} of this type. Not every version has every part, so check yours before you buy.</p>
    </div>
  );
}

// One kind of part: what it does, when to change it, what to match, and the numbers on file for a vehicle.
export function PartTypePage() {
  const { id } = useParams(), [q] = useSearchParams();
  const { published, vehicle, catalogue, productById } = useStore();
  const t = partType(id);
  const asked = q.get('model') ? { type: q.get('type'), make: q.get('make'), model: q.get('model') } : null;
  const same = vehicle && (!asked || (vehicle.make === asked.make && vehicle.model === asked.model));
  const v = same ? vehicle : asked, ok = !v || !partType(id) || applies(partType(id), v.type, v); // is this part used on the vehicle at all
  const all = useMemo(() => published.filter((p) => p.sub === t?.name), [published, t]);
  const mine = useMemo(() => fitting(all, v), [all, v]);
  const list = v ? mine : all;
  useSeo(t?.name, t && `${t.name}: ${t.does} What to check and what to match when you buy.`);
  if (!t) return <NotFound title="We do not have that part" to="/categories" action="See all parts" />;
  const cat = categoryOf(t.cat), name = v && vehicleName(v), need = `/shops?need=${encodeURIComponent(t.name + (v ? ` for ${name}` : ''))}`;
  const near = cat.subs.map(([s]) => partTypeByName(s)).filter((x) => x && x.id !== t.id && (!v || applies(x, v.type, v))).slice(0, 6);
  return (
    <div className="wrap page stack-l" style={{ gap: 56 }}>
      <div className="stack">
        <nav className="small soft row-s" aria-label="Breadcrumb" style={{ flexWrap: 'wrap' }}><Link className="link" to="/categories">Categories</Link>/<Link className="link" to={`/categories/${cat.id}`}>{cat.name}</Link>{v && <>/<Link className="link" to={modelPath(v.type, v.make, v.model)}>{v.make} {v.model}</Link></>}</nav>
        <div className="product">
          <Turntable key={t.pic} pic={t.pic} alt={`Typical ${t.name.toLowerCase()}`} />
          <div className="stack-l" style={{ gap: 24 }}>
            <div><h1>{t.name}{v && ok && ` for ${name}`}</h1><p style={{ fontSize: 18, marginTop: 8 }}>{t.does}</p>{FUEL_NOTE[t.fuel] && <p style={{ marginTop: 10 }}><span className="tag">{FUEL_NOTE[t.fuel]}</span></p>}</div>
            {!ok && <NotApplicable vehicle={v} parts={v === vehicle ? '/parts' : modelPath(v.type, v.make, v.model)} />}
            <div><h2 className="h3">Signs it needs replacing</h2><ul className="ticks">{t.signs.map((s) => <li key={s}>{s[0].toUpperCase() + s.slice(1)}</li>)}</ul></div>
            <div><h2 className="h3">What to match when you buy</h2><p className="measure">{t.match}.</p></div>
            {ok && <><div className="stack-s"><div className="row buy-row"><div className="buy-bar"><BuyButtons product={productById.get('type-' + t.id) || typeItem(t)} wide vehicle={same ? vehicle : null} /></div></div><p className="small soft measure">Tell us which one you need. A part can be ordered online once a shop has given its price and stock.</p></div>
              <div className="row"><Link className="btn line" to={need}><MapPin size={17} />Find shops near me</Link><Link className="btn line" to={need.replace('/shops', '/mechanics')}>Find a mechanic</Link></div></>}
          </div>
        </div>
        <p className="small faint">The picture shows a typical part. Yours may look different.</p>
      </div>
      {ok && <section><div className="head"><div><h2>{v ? `Part numbers for the ${name}` : 'Part numbers on file'}</h2></div>{list.length > 8 && <Link className="link" to={`/categories/${cat.id}?sub=${encodeURIComponent(t.name)}${v && !same ? `&fit=0&make=${encodeURIComponent(v.make)}&model=${encodeURIComponent(v.model)}` : ''}`}>See all {list.length}</Link>}</div>
        {catalogue.loading ? <Loading rows={2} /> : list.length ? <>{v && list.every((p) => p.shopId && soldOut(p)) && <Note kind="warn">Compatible products are temporarily out of stock.</Note>}<Cards list={list.slice(0, 8)} vehicle={v} model={v?.model} /></>
          : <div className="sheet row" style={{ gap: 20 }}><ShopIcon size={28} aria-hidden="true" /><p className="measure" style={{ flex: 1, minWidth: 240 }}>{v ? <><b>Compatible part information is currently unavailable.</b> The makers’ lists we hold do not give a number for this part on the {v.model}.</> : 'No part number on file yet.'} Request a quote above, or take your old part to a shop near you.</p><Link className="btn line" to={need}>Find shops near me</Link></div>}</section>}
      {near.length > 0 && <section><div className="head"><h2>More {cat.name.toLowerCase()} parts</h2><Link className="link" to={v ? modelPath(v.type, v.make, v.model) : `/categories/${cat.id}`}>{v ? `All ${v.model} parts` : `All ${cat.name.toLowerCase()}`}</Link></div><div className="tiles">{near.map((x) => <PartTile key={x.id} type={x} to={`/part/${x.id}${asked ? '?' + q : ''}`} />)}</div></section>}
    </div>
  );
}

export function Categories() {
  const { published } = useStore();
  useSeo('Spare part categories', 'Every spare part category, from brakes and filters to electric vehicle parts.');
  const n = useMemo(() => { const m = {}; for (const p of published) m[p.sub] = (m[p.sub] || 0) + 1; return m; }, [published]);
  const list = CATEGORIES.filter((c) => !c.hidden);
  return (
    <div className="wrap page stack-l" style={{ gap: 48 }}><h1>Categories</h1>
      <nav className="chips slide" aria-label="Categories">{list.map((c) => <a key={c.id} className="chip" href={`#cat-${c.id}`} onClick={(e) => { e.preventDefault(); document.getElementById('cat-' + c.id)?.scrollIntoView(); }}>{c.name}</a>)}</nav>
      {list.map((c) => <section key={c.id} id={'cat-' + c.id} style={{ scrollMarginTop: 140 }}><div className="head"><h2><Link to={`/categories/${c.id}`}>{c.name}</Link></h2><Link className="link" to={`/categories/${c.id}`}>Part numbers</Link></div><div className="tiles">{c.subs.map(([s]) => partTypeByName(s)).filter(Boolean).map((t) => <PartTile key={t.id} type={t} count={n[t.name]} />)}</div></section>)}
    </div>
  );
}
export function Category() {
  const { id } = useParams();
  const { published, vehicle } = useStore();
  const [q] = useSearchParams();
  const c = categoryOf(id);
  const list = useMemo(() => published.filter((p) => p.cat === id), [published, id]);
  const mine = useMemo(() => fitting(list, vehicle), [list, vehicle]);
  const subs = q.getAll('sub'), forMine = vehicle && q.get('fit') !== '0';
  useSeo(c?.name, c && `${c.name}: ${c.subs.slice(0, 6).map((s) => s[0]).join(', ')}.`);
  if (!c) return <NotFound title="That category does not exist" to="/categories" action="See all categories" />;
  const types = c.subs.map(([s]) => partTypeByName(s)).filter((t) => t && (!vehicle || !forMine || applies(t, vehicle.type, vehicle))), ok = types.length > 0;
  const tiles = <div className="tiles">{types.map((t) => <PartTile key={t.id} type={t} count={(forMine ? mine : list).filter((p) => p.sub === t.name).length} />)}</div>;
  return (
    <div className="wrap page stack-l"><div className="head" style={{ marginBottom: 0 }}><div><h1>{subs.length === 1 ? subs[0] : c.name}</h1>{forMine && ok && <p className="soft">For your {vehicleName(vehicle)}</p>}</div><Link className="link" to="/categories">All categories</Link></div>
      {!ok && <NotApplicable vehicle={vehicle} parts="/parts" many><Link className="link" to={`/categories/${id}?fit=0`}>Browse all parts here anyway</Link></NotApplicable>}
      {!subs.length && ok && tiles}
      {ok && list.length > 0 && <section className="stack">{!subs.length && <h2>Part numbers</h2>}<Listing products={list} fixed={{ cat: id }} /></section>}
    </div>
  );
}

// How many of the words start a word of this name, so “air” finds “Air filter” and not “Fairings”.
const hits = (t, words) => words.filter((x) => t.name.toLowerCase().split(/[^a-z0-9]+/).some((n) => n.startsWith(x))).length;
export function SearchPage() {
  const [params] = useSearchParams();
  const q = (params.get('q') || '').trim();
  const { published, visibleShops, vehicle, place, catalogue } = useStore();
  const { data: vehicles } = useData(loadVehicles);
  useSeo(q ? `Results for ${q}` : 'Search', '', { index: false });
  useEffect(() => { if (LIVE && q) call('GET', `/products?size=1&q=${encodeURIComponent(q)}`).catch(() => {}); }, [q]); // the server counts what people look for
  const found = useMemo(() => (q && vehicles ? searchParts(q, published, vehicles) : { results: [] }), [q, published, vehicles]);
  const m = found.vehicle;
  const same = vehicle && m?.model && vehicle.make === m.make && vehicle.model === m.model.m && (!m.year || m.year === vehicle.year);
  // Part types whose name shares a word with the search, for the searched vehicle when there is one.
  const kinds = useMemo(() => { const w = (found.terms || q.split(/\s+/)).map(searchable).filter((x) => x.length > 2).map((x) => x.replace(/s$/, '')); const l = w.length ? CATEGORIES.flatMap((c) => c.subs.map(([s]) => partTypeByName(s))).filter((t, i, a) => t && a.indexOf(t) === i && hits(t, w)).sort((a, b) => hits(b, w) - hits(a, w)) : []; return { all: l, best: l.filter((t) => hits(t, w) === hits(l[0], w)) }; }, [found, q]);
  // What is typed decides the vehicle when it names one, and the chosen vehicle does otherwise. It is never dropped for a search.
  const forV = m?.model ? { type: m.type, make: m.make, model: m.model.m, ev: !!m.model.ev, ...(same && vehicle) } : m ? { type: m.type } : vehicle, fits = (t) => !forV || applies(t, forV.type, forV), used = kinds.all.filter(fits).slice(0, 6), none = !!forV?.model && kinds.best.length > 0 && !kinds.best.some(fits);
  // Local shops stocking a match, and shops whose name or town matches.
  const shops = visibleShops.filter((s) => found.results.some((p) => p.shopId === s.id) || (q.length > 2 && searchable(s.name + s.city).includes(searchable(q)))).map((s) => ({ ...s, metres: place ? metres(place, s.point) : null })).sort((a, b) => (a.metres ?? 1e9) - (b.metres ?? 1e9));
  if (!q) return <div className="wrap page"><Empty top title="What are you looking for?">Type a part, a part number or a vehicle in the search bar. For example, “Swift 2020 brake pads” or “F 002 H23 605”.</Empty></div>;
  const at = m?.model ? `?type=${m.type}&make=${encodeURIComponent(m.make)}&model=${encodeURIComponent(m.model.m)}` : '';
  return (
    <div className="wrap page stack-l">
      <h1>Results for “{q}”</h1>
      {m?.model && !same && <div className="mine" style={{ gridTemplateColumns: 'minmax(120px, 200px) 1fr' }}><div className="pic"><VehiclePic type={m.type} photo={photoOf(m.model)} /></div><div className="stack-s"><h3>{m.make} {m.model.m} {m.year}</h3><p className="soft">{vehicle ? `Your selected vehicle is still the ${vehicleName(vehicle)}, and the part numbers below are for that one.` : 'Confirm this vehicle to see what fits it.'}</p><div className="row"><Link className="btn sm" to={`/vehicle${at}${m.year ? `&year=${m.year}` : ''}`}>Use this vehicle</Link><Link className="btn line sm" to={modelPath(m.type, m.make, m.model.m)}>All {m.model.m} parts</Link></div></div></div>}
      {none && <NotApplicable vehicle={m?.model ? forV : vehicle} parts={m?.model ? modelPath(m.type, m.make, m.model.m) : '/parts'} />}
      {used.length > 0 && <section><div className="tiles">{used.map((t) => <PartTile key={t.id} type={t} to={`/part/${t.id}${at}`} />)}</div></section>}
      {shops.length > 0 && <section><div className="head"><h2>Shops</h2></div><div className="sheet rows" style={{ paddingBlock: 4 }}>{shops.map((s) => <div key={s.id} className="between" style={{ paddingBlock: 12 }}><div><Link className="link" to={`/shops/${s.slug}`}>{s.name}</Link> <span className="soft small">{s.city}{s.metres != null && `, ${distanceText(s.metres)} straight line`}</span></div><Link className="btn line sm" to={`/shops/${s.slug}?q=${encodeURIComponent(found.terms?.join(' ') || '')}`}>View shop</Link></div>)}</div></section>}
      {!vehicles && !catalogue.error ? <Loading /> : !none && <Listing products={found.results} fixed={{ keepOrder: true }} empty={!found.results.length ? <Empty title={`No part number matches “${q}”`} action="Browse all categories" to="/categories">Check the spelling, search by the number printed on your old part, or drop the year.</Empty> : undefined} />}
    </div>
  );
}
