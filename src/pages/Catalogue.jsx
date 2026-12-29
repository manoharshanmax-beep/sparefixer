import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, Navigate, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { MapPin, Store as ShopIcon } from 'lucide-react';
import { useStore } from '../context/Store.jsx';
import { TYPES, typeOf } from '../data/types.js';
import { CATEGORIES, categoryOf, GROUPED, groupOf, kindsIn } from '../data/categories.js';
import { applies, FUEL_NOTE, partType, partTypeByName } from '../data/partTypes.js';
import { loadVehicles, typeItem, useData } from '../services/catalogue.js';
import { canBuy, fitFor, photoOf, sameVehicle, vehicleDetail, vehicleKey, vehicleName } from '../services/fitment.js';
import { correct, searchParts } from '../services/search.js';
import { distanceText, metres } from '../services/location.js';
import { inSentence, plural, searchable, span } from '../services/text.js';
import Listing, { Cards } from '../components/Listing.jsx';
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
  const { published, listed, vehicle } = useStore();
  const [q] = useSearchParams();
  useSeo('All products', 'Browse spare parts by category, maker and vehicle, with part numbers and pictures.');
  const mine = useMemo(() => fitting(listed, vehicle), [listed, vehicle]);
  const forMine = vehicle && q.get('fit') !== '0';
  return (
    <div className="wrap page stack-l"><h1>{forMine ? `Parts for your ${vehicleName(vehicle)}` : 'All products'}</h1>
      {forMine && !mine.length ? <Note><b>No verified compatible part found for your {vehicleName(vehicle)}.</b> The makers’ lists we hold give no part number for it yet. Open a part to see what to match, then take your old one to a shop near you. <Link className="link" to="/products?fit=0">Browse all parts</Link></Note> : <Listing products={published} />}
      {forMine && mine.length < 12 && <section>{mine.length > 0 && <div className="head"><h2>Every kind of part for your {vehicle.model}</h2></div>}<PartsList {...vehicle} parts={mine} /></section>}</div>
  );
}

export function Parts() {
  const { vehicle, listed, pickVehicle, toast } = useStore();
  useSeo('Look for parts', 'Choose your vehicle to see every part it uses.');
  const mine = useMemo(() => fitting(listed, vehicle), [listed, vehicle]);
  if (!vehicle) return <div className="wrap page"><div className="stack-l"><div><h1>Look for parts</h1><p className="soft measure">Answer a few questions about your vehicle to see every part it uses.</p></div><VehiclePicker onDone={(v) => { pickVehicle(v); toast(`Showing parts for your ${vehicleName(v)}`); }} /></div></div>;
  return (
    <div className="wrap page stack-l">
      <MyVehicle vehicle={vehicle}>{mine.length > 0 && <Link className="btn" to="/products">See all {mine.length} parts</Link>}</MyVehicle>
      <h1>Parts for your {vehicleName(vehicle)}</h1>
      <PartsRail parts={mine} vehicle={vehicle} />
      <PartsList {...vehicle} parts={mine} />
    </div>
  );
}

// The vehicle someone is buying for now.
function MyVehicle({ vehicle: v, children }) {
  const { setDialog, clearVehicle } = useStore();
  return (
    <div className="mine"><div className="pic"><VehiclePic type={v.type} photo={v.img} alt={v.exactPhoto ? vehicleName(v) : `${v.make} ${v.model}, another version`} /></div>
      <div className="stack"><Plate vehicle={v} />
        <div><h2>{vehicleName(v)}</h2><p className="soft">{vehicleDetail(v) || 'No engine or variant chosen'}</p>{(!v.img || !v.exactPhoto) && <p className="small faint">{v.img ? 'The photo shows another version.' : `Drawing of a typical ${inSentence(typeOf(v.type).label)}. We have no photo of this model yet.`}</p>}</div>
        <div className="row">{children}<button className="btn line" onClick={() => setDialog({ name: 'vehicle' })}>Change vehicle</button></div>
        <button className="link small" style={{ justifySelf: 'start' }} onClick={clearVehicle}>Start again with another vehicle</button></div></div>
  );
}

export function VehiclePage() {
  const { vehicle, pickVehicle, toast } = useStore();
  const [q] = useSearchParams(), nav = useNavigate();
  const start = useMemo(() => { const s = {}; for (const k of ['type', 'make', 'model']) if (q.get(k)) s[k] = q.get(k); if (q.get('year')) s.year = +q.get('year'); return s; }, [q]);
  useSeo('Choose your vehicle', 'Choose vehicle type, make, model and year to see compatible spare parts.');
  if (sameVehicle(vehicle, start)) return <Navigate to="/parts" replace />; // its year and engine are known already
  return (
    <div className="wrap page stack-l">
      <div><h1>Choose your vehicle</h1><p className="soft">Every page then shows what fits it, until you start again from the homepage.</p></div>
      <VehiclePicker key={q.toString()} start={start} onDone={(v) => { pickVehicle(v); toast(`Showing parts for ${vehicleName(v)}`); nav('/parts'); }} />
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
  const { listed, vehicle } = useStore();
  const m = data?.[type]?.[make]?.find((x) => x.m === model);
  const v = useMemo(() => ({ type, make, model }), [type, make, model]);
  const parts = useMemo(() => fitting(listed, v), [listed, v]);
  useSeo(`${make} ${model} spare parts`, `Every spare part for the ${make} ${model}, with pictures, part numbers and what to match.`);
  if (error) return <div className="wrap page"><LoadError retry={retry} /></div>;
  if (!data) return <div className="wrap page"><Loading /></div>;
  if (vehicle && vehicleKey(vehicle) === vehicleKey(v)) return <Parts />; // this is the vehicle in use, so its year and engine are known
  if (!m) return <NotFound title="We do not have that model" text="Check the spelling, or choose it from the brand page." to="/brands" action="See all brands" />;
  const photo = photoOf(m), q = `?type=${type}&make=${encodeURIComponent(make)}&model=${encodeURIComponent(model)}`;
  return (
    <div className="wrap page stack-l">
      <nav className="small soft row-s" aria-label="Breadcrumb" style={{ flexWrap: 'wrap', marginBottom: -16 }}><Link className="link" to={`/brands?type=${type}`}>{typeOf(type).many}</Link>/<Link className="link" to={`/brands/${type}/${encodeURIComponent(make)}`}>{make}</Link></nav>
      <div className="mine big"><div className="pic"><VehiclePic type={type} photo={photo} alt={`${make} ${model}`} eager /></div>
        <div className="stack"><span className="logo-chip"><MakeLogo make={make} type={type} /></span><div><h1>{make} {model} parts</h1><p className="soft" style={{ marginTop: 6 }}>{[yearsOf(m), m.ev && 'Electric', parts.length && plural(parts.length, 'part number') + ' on file'].filter(Boolean).join(', ') || 'Production years not checked yet'}</p>{m.like && <p className="small faint">The photo shows the {m.like[0]}, its closest relative here.</p>}{!photo && <p className="small faint">Drawing of a typical {inSentence(typeOf(type).label)}. We have no photo of this model yet.</p>}</div>
          <p className="measure">Choose the year and engine to check fit and see prices.</p><div className="row"><Link className="btn" to={`/vehicle${q}`}>Choose year and engine</Link></div></div></div>
      <PartsRail parts={parts} vehicle={v} />
      <PartsList type={type} ev={m.ev ? true : undefined} parts={parts} query={q} />
      <p className="small faint measure">These are the kinds of parts fitted to {inSentence(typeOf(type).many)} of this type. Not every version has every part, so check yours before you buy.</p>
    </div>
  );
}

// One kind of part: what it does, when to change it, what to match, and the numbers on file for a vehicle.
export function PartTypePage() {
  const { id } = useParams(), [q] = useSearchParams();
  const { listed, vehicle, catalogue, productById, live } = useStore();
  const t = partType(id);
  const asked = q.get('model') ? { type: q.get('type'), make: q.get('make'), model: q.get('model') } : null;
  const same = vehicle && (!asked || vehicleKey(vehicle) === vehicleKey(asked));
  const v = same ? vehicle : asked, ok = !v || !partType(id) || applies(partType(id), v.type, v); // is this part used on the vehicle at all
  const all = useMemo(() => listed.filter((p) => p.sub === t?.name), [listed, t]);
  const list = useMemo(() => { const l = v ? fitting(all, v) : all, now = l.filter(canBuy); return [...now, ...l.filter((p) => !canBuy(p))]; }, [all, v]), sale = list.some(canBuy);
  useSeo(t?.name, t && `${t.name}: ${t.does} What to check and what to match when you buy.`);
  if (!t) return <NotFound title="We do not have that part" to="/categories" action="See all parts" />;
  const cat = categoryOf(t.cat), name = v && vehicleName(v), need = `/shops?need=${encodeURIComponent(t.name + (v ? ` for ${name}` : ''))}`, home = same && vehicle ? '/parts' : v && modelPath(v.type, v.make, v.model);
  const near = cat.subs.map(([s]) => partTypeByName(s)).filter((x) => x && x.id !== t.id && (!v || applies(x, v.type, v))).slice(0, 6);
  return (
    <div className="wrap page stack-l" style={{ gap: 48 }}>
      <div className="stack">
        <nav className="small soft row-s" aria-label="Breadcrumb" style={{ flexWrap: 'wrap' }}><Link className="link" to="/categories">Categories</Link>/<Link className="link" to={`/categories/${cat.id}`}>{cat.name}</Link>{v && <>/<Link className="link" to={home}>{v.make} {v.model}</Link></>}</nav>
        <div><h1>{t.name}{v && ok && (same ? ` for your ${[v.model, v.year].filter(Boolean).join(' ')}` : ` for the ${name}`)}</h1><p className="soft" style={{ marginTop: 6 }}>{t.does}{FUEL_NOTE[t.fuel] && <> <span className="tag">{FUEL_NOTE[t.fuel]}</span></>}</p></div>
        {!ok ? <NotApplicable vehicle={v} parts={home} /> : <>
          {catalogue.loading ? <Loading rows={8} /> : list.length ? <>{!sale && <p className="soft">{live ? 'No shop sells one yet. Press Notify me on the part you need, and the message comes as soon as one does.' : 'No shop has one in stock. Order the part you need, and we get it from a shop and confirm the price by phone.'}</p>}<Cards list={list.slice(0, 12)} vehicle={v} model={v?.model} />
            {list.length > 12 && <Link className="btn line" style={{ justifySelf: 'start' }} to={`/categories/${cat.id}?sub=${encodeURIComponent(t.name)}${v && !same ? `&fit=0&make=${encodeURIComponent(v.make)}&model=${encodeURIComponent(v.model)}` : ''}`}>See all {list.length}</Link>}</>
            : <div className="sheet row" style={{ gap: 20 }}><ShopIcon size={28} aria-hidden="true" /><p className="measure" style={{ flex: 1, minWidth: 240 }}>{v ? <><b>Compatible part information is currently unavailable.</b> The makers’ lists we hold do not give a number for this part on the {v.model}.</> : 'No part number on file yet.'} {live ? 'Ask for it, or take your old part to a shop near you.' : `Order it here. We find the right number${v ? ` for your ${v.model}` : ''}, get it from a shop and call you with the price before we send it. If you do not agree, cancel the order.`}</p></div>}
          {!live && list.length > 0 && <p className="soft">Not sure which number is yours? Order the part here and we match it for your vehicle.</p>}
          <div className="row"><div className="buy-bar stick"><span className="what"><b>{t.name}</b><small>{v ? `For ${name}. ` : ''}Number and price confirmed by phone</small></span><BuyButtons product={productById.get('type-' + t.id) || typeItem(t)} wide vehicle={v?.id ? v : null} /></div><Link className="btn line" to={need}><MapPin size={17} />Find shops near me</Link><Link className="btn line" to={need.replace('/shops', '/mechanics')}>Find a mechanic</Link></div></>}
      </div>
      <section className="stack"><h2>About {inSentence(t.name)}</h2>
        <div className="product">
          <div><Turntable key={t.pic} below pic={t.pic} alt={`Typical ${t.name.toLowerCase()}`} /><p className="small faint" style={{ marginTop: 8 }}>The picture shows a typical part. Yours may look different.</p></div>
          <div className="stack-l" style={{ gap: 24 }}>
            <div><h3>Signs it needs replacing</h3><ul className="ticks">{t.signs.map((s) => <li key={s}>{s[0].toUpperCase() + s.slice(1)}</li>)}</ul></div>
            <div><h3>What to match when you buy</h3><p className="measure">{t.match}.</p></div>
          </div>
        </div></section>
      {near.length > 0 && <section><div className="head"><h2>More in {cat.name.toLowerCase()}</h2><Link className="link" to={v ? home : `/categories/${cat.id}`}>{v ? `All ${v.model} parts` : `All ${cat.name.toLowerCase()}`}</Link></div><div className="tiles">{near.map((x) => <PartTile key={x.id} type={x} to={`/part/${x.id}${asked ? '?' + q : ''}`} />)}</div></section>}
    </div>
  );
}

export function Categories() {
  const { listed: published } = useStore(), [at, setAt] = useState(''), [find, setFind] = useState('');
  useSeo('Spare part categories', 'Every spare part by group: body, engine, rear, wheels, brakes, electrical, suspension and interior.');
  const n = useMemo(() => { const m = {}; for (const p of published) m[p.sub] = (m[p.sub] || 0) + 1; return m; }, [published]), q = searchable(find);
  const list = GROUPED.filter((g) => !at || g.id === at).map((g) => [g, kindsIn(g).map(partTypeByName).filter((t) => t && (searchable(t.name).includes(q) || searchable(g.name).includes(q)))]).filter(([, types]) => types.length);
  return (
    <div className="wrap page stack-l" style={{ gap: 48 }}><div className="between"><h1>Categories</h1><input className="input" style={{ maxWidth: 300 }} type="search" value={find} onChange={(e) => setFind(e.target.value)} placeholder="Find a part" aria-label="Find a part" /></div>
      <div className="chips slide" role="group" aria-label="Show one category"><button className="chip" aria-pressed={!at} onClick={() => setAt('')}>All</button>{GROUPED.map((g) => <button key={g.id} className="chip" aria-pressed={at === g.id} onClick={() => setAt(g.id)}>{g.name}</button>)}</div>
      {list.map(([g, types]) => { const all = at || q || types.length <= FEW + 1; return <section key={g.id}><div className="head"><h2><Link to={`/categories/${g.id}`}>{g.name}</Link></h2><Link className="link" to={`/categories/${g.id}`}>View all {types.length}</Link></div><div className="tiles">{types.slice(0, all ? undefined : FEW).map((t) => <PartTile key={t.id} type={t} count={n[t.name]} />)}</div></section>; })}
      {!list.length && <p className="soft">No part matches “{find}”. Try a simpler word, like “brake” or “belt”.</p>}
    </div>
  );
}
const FEW = 6; // of a group, before “View all”
// One group for customers, or one category of the catalogue.
export function Category() {
  const { id } = useParams();
  const { published, listed, vehicle } = useStore();
  const [q] = useSearchParams(), [find, setFind] = useState('');
  const g = groupOf(id), c = g || categoryOf(id);
  const names = useMemo(() => (g ? kindsIn(g) : c?.subs.map(([s]) => s) || []), [g, c]), here = useCallback((p) => (g ? names.includes(p.sub) : p.cat === id), [g, names, id]);
  const all = useMemo(() => published.filter(here), [published, here]), list = useMemo(() => listed.filter(here), [listed, here]);
  const mine = useMemo(() => fitting(list, vehicle), [list, vehicle]);
  const subs = q.getAll('sub'), forMine = vehicle && q.get('fit') !== '0';
  useSeo(c?.name, c && `${c.name}: ${names.slice(0, 6).join(', ')}.`);
  if (!c) return <NotFound title="That category does not exist" to="/categories" action="See all categories" />;
  const fit = names.map(partTypeByName).filter((t) => t && (!vehicle || !forMine || applies(t, vehicle.type, vehicle))), ok = fit.length > 0, types = fit.filter((t) => searchable(t.name).includes(searchable(find)));
  const sale = (forMine ? mine : list).some(canBuy); // something can be bought: that comes first, the pictures of every kind come after it
  const parts = ok && list.length > 0 && !find && <section className="stack">{!subs.length && !sale && <h2>Part numbers</h2>}<Listing products={all} fixed={{ cat: id }} /></section>;
  const tiles = types.length ? <div className="tiles">{types.map((t, i) => <PartTile key={t.id} type={t} eager={i < 2} count={(forMine ? mine : list).filter((p) => p.sub === t.name).length} />)}</div> : <p className="soft">No part here matches “{find}”.</p>;
  return (
    <div className="wrap page stack-l"><div className="head" style={{ marginBottom: 0 }}><div><h1>{subs.length === 1 ? subs[0] : c.name}</h1>{forMine && ok && <p className="soft">For your {vehicleName(vehicle)}</p>}</div><Link className="link" to="/categories">All categories</Link></div>
      {!ok && <NotApplicable vehicle={vehicle} parts="/parts" many><Link className="link" to={`/categories/${id}?fit=0`}>Browse all parts here anyway</Link></NotApplicable>}
      {!subs.length && ok && fit.length > 6 && <input className="input" style={{ maxWidth: 300 }} type="search" value={find} onChange={(e) => setFind(e.target.value)} placeholder={`Find in ${inSentence(c.name)}`} aria-label={`Find in ${inSentence(c.name)}`} />}
      {!subs.length && ok && sale && !find && <KindChips types={types} />}
      {sale && parts}
      {!subs.length && ok && (sale && !find ? <section><div className="head"><h2>Every kind of part here</h2></div>{tiles}</section> : tiles)}
      {!sale && parts}
    </div>
  );
}

// The kinds of part as one short row, where parts to buy come first.
const KindChips = ({ types, at = '' }) => <nav className="chips slide" aria-label="Kinds of part">{types.map((t) => <Link key={t.id} className="chip" to={`/part/${t.id}${at}`}>{t.name}</Link>)}</nav>;

// A vehicle brand someone searched for: its models, for every type of vehicle it makes.
function BrandModels({ make, vehicles, words }) {
  const list = TYPES.flatMap((t) => (vehicles[t.id]?.[make] || []).map((m) => ({ ...m, type: t.id })));
  return <section className="stack"><div className="head" style={{ marginBottom: 0 }}><div className="row" style={{ gap: 16 }}><span className="logo-chip"><MakeLogo make={make} type={list[0].type} /></span><div><h2>{make}</h2><p className="soft">{plural(list.length, 'model')}. Choose yours to see {words?.length ? 'what fits it' : 'every part it uses'}.</p></div></div><Link className="link" to={`/brands/${list[0].type}/${encodeURIComponent(make)}`}>All models</Link></div>
    <div className="models">{list.slice(0, 12).map((m) => <Link key={m.type + m.m} to={modelPath(m.type, make, m.m)}><span className="pic"><VehiclePic type={m.type} photo={photoOf(m)} alt={`${make} ${m.m}`} /></span><span>{m.m}{yearsOf(m) && <small>{yearsOf(m)}</small>}</span></Link>)}</div></section>;
}

// How many of the words start a word of this name, so “air” finds “Air filter” and not “Fairings”.
const hits = (t, words) => words.filter((x) => t.name.toLowerCase().split(/[^a-z0-9]+/).some((n) => n.startsWith(x))).length;
export function SearchPage() {
  const [params] = useSearchParams();
  const typed = (params.get('q') || '').trim(), strict = params.get('exact') === '1';
  const { published, visibleShops, vehicle, place, catalogue } = useStore();
  const { data: vehicles, error } = useData(loadVehicles);
  const meant = useMemo(() => (typed && vehicles && !strict ? correct(typed, { products: published, vehicles, shops: visibleShops }) : { text: typed }), [typed, strict, published, vehicles, visibleShops]), q = meant.text;
  useSeo(q ? `Results for ${q}` : 'Search', '', { index: false });
  useEffect(() => { if (LIVE && q) call('GET', `/products?size=1&q=${encodeURIComponent(q)}`).catch(() => {}); }, [q]); // the server counts what people look for
  const found = useMemo(() => (q && vehicles ? searchParts(q, published, vehicles, strict) : { results: [] }), [q, strict, published, vehicles]);
  const m = found.vehicle;
  const said = m?.model ? { type: m.type, make: m.make, model: m.model.m, year: m.year } : null, same = sameVehicle(vehicle, said);
  // Part types whose name shares a word with the search, for the searched vehicle when there is one.
  const kinds = useMemo(() => { const w = (found.terms || q.split(/\s+/)).map(searchable).filter((x) => x.length > 2).map((x) => x.replace(/s$/, '')); const l = w.length ? CATEGORIES.flatMap((c) => c.subs.map(([s]) => partTypeByName(s))).filter((t, i, a) => t && a.indexOf(t) === i && hits(t, w)).sort((a, b) => hits(b, w) - hits(a, w)) : []; return { all: l, best: l.filter((t) => hits(t, w) === hits(l[0], w)) }; }, [found, q]);
  // What is typed decides the vehicle when it names one, and the chosen vehicle does otherwise. It is never dropped for a search.
  const forV = m?.model ? { type: m.type, make: m.make, model: m.model.m, ev: !!m.model.ev, ...(same && vehicle) } : m ? { type: m.type } : vehicle, fits = (t) => !forV || applies(t, forV.type, forV), used = kinds.all.filter(fits).slice(0, 6), none = !!forV?.model && kinds.best.length > 0 && !kinds.best.some(fits);
  // Local shops stocking a match, and shops whose name or town matches.
  const shops = visibleShops.filter((s) => found.results.some((p) => p.shopId === s.id) || (q.length > 2 && searchable(s.name + s.city).includes(searchable(q)))).map((s) => ({ ...s, metres: place ? metres(place, s.point) : null })).sort((a, b) => (a.metres ?? 1e9) - (b.metres ?? 1e9));
  if (!q) return <div className="wrap page"><Empty top title="What are you looking for?">Type a part, a part number or a vehicle in the search bar. For example, “Swift 2020 brake pads” or “F 002 H23 605”.</Empty></div>;
  // Nothing is shown before the spelling is checked, so the results do not jump.
  if ((!vehicles || catalogue.loading) && !error && !catalogue.error) return <div className="wrap page stack-l"><h1>Results for “{typed}”</h1><Loading rows={8} /></div>;
  const sale = !none && found.results.some((p) => canBuy(p) && (!forV?.model || fitFor(p, same ? vehicle : forV).state !== 'no')); // what can be bought comes before the pictures
  const near = shops.length > 0 && <section><div className="head"><h2>Shops</h2></div><div className="sheet rows" style={{ paddingBlock: 4 }}>{shops.map((s) => <div key={s.id} className="between" style={{ paddingBlock: 12 }}><div><Link className="link" to={`/shops/${s.slug}`}>{s.name}</Link> <span className="soft small">{s.city}{s.metres != null && `, ${distanceText(s.metres)} straight line`}</span></div><Link className="btn line sm" to={`/shops/${s.slug}?q=${encodeURIComponent(found.terms?.join(' ') || '')}`}>View shop</Link></div>)}</div></section>;
  const at = m?.model ? `?type=${m.type}&make=${encodeURIComponent(m.make)}&model=${encodeURIComponent(m.model.m)}` : '';
  return (
    <div className="wrap page stack-l">
      <div><h1>Results for “{q}”</h1>{meant.changed && <p style={{ marginTop: 6 }}>Showing results for <b>{q}</b>. <Link className="link" to={`/search?q=${encodeURIComponent(typed)}&exact=1`}>Search for “{typed}” instead</Link></p>}</div>
      {m && !m.model && !none && <BrandModels make={m.make} vehicles={vehicles} words={found.terms} />}
      {m?.model && !same && <div className="mine" style={{ gridTemplateColumns: 'minmax(120px, 200px) 1fr' }}><div className="pic"><VehiclePic type={m.type} photo={photoOf(m.model)} /></div><div className="stack-s"><h3>{m.make} {m.model.m} {m.year}</h3><p className="soft">{vehicle ? `Your selected vehicle is still the ${vehicleName(vehicle)}, and the part numbers below are for that one.` : 'Confirm this vehicle to see what fits it.'}</p><div className="row"><Link className="btn sm" to={`/vehicle${at}${m.year ? `&year=${m.year}` : ''}`}>Use this vehicle</Link><Link className="btn line sm" to={modelPath(m.type, m.make, m.model.m)}>All {m.model.m} parts</Link></div></div></div>}
      {none && <NotApplicable vehicle={m?.model ? forV : vehicle} parts={m?.model ? modelPath(m.type, m.make, m.model.m) : '/parts'} />}
      {used.length > 0 && (sale ? <KindChips types={used} at={at} /> : <section><div className="tiles">{used.map((t, i) => <PartTile key={t.id} type={t} eager={i < 2} to={`/part/${t.id}${at}`} />)}</div></section>)}
      {!sale && near}
      {!none && <Listing products={found.results} fixed={{ keepOrder: true }} empty={!found.results.length ? <Empty title={`No products found for “${q}”`} action="Browse all categories" to="/categories">{used.length > 0 ? 'No part number is on file for it. Open the kind of part above to order it, and we match the number for your vehicle.' : 'Check the spelling, search by the number printed on your old part, or drop the year.'}</Empty> : undefined} />}
      {sale && near}
    </div>
  );
}
