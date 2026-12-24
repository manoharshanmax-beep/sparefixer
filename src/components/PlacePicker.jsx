import { lazy, Suspense, useState } from 'react';
import { LocateFixed, MapPin } from 'lucide-react';
import { useStore } from '../context/Store.jsx';
import { findPlaces, gps } from '../services/location.js';
import { Loading, Note } from './ui.jsx';
const MapView = lazy(() => import('./MapView.jsx'));

const CITIES = [['Chennai', 13.0827, 80.2707], ['Madurai', 9.9252, 78.1198], ['Coimbatore', 11.0168, 76.9558], ['Tiruchirappalli', 10.7905, 78.7047], ['Bengaluru', 12.9716, 77.5946], ['Hyderabad', 17.385, 78.4867], ['Kochi', 9.9312, 76.2673], ['Mumbai', 19.076, 72.8777], ['Delhi', 28.6139, 77.209], ['Pune', 18.5204, 73.8567], ['Kolkata', 22.5726, 88.3639], ['Ahmedabad', 23.0225, 72.5714]];

export default function PlacePicker({ onDone, problem }) {
  const { setPlace } = useStore();
  const [busy, setBusy] = useState(''), [error, setError] = useState(problem || ''), [text, setText] = useState(''), [found, setFound] = useState(null), [map, setMap] = useState(false), [pin, setPin] = useState(null);
  const choose = (p) => { setPlace(p); onDone?.(p); };
  const locate = async () => { setBusy('gps'); setError(''); try { choose(await gps()); } catch (e) { setError(e.message); } setBusy(''); };
  const look = async (e) => { e.preventDefault(); if (!text.trim()) return; setBusy('find'); setError(''); try { setFound(await findPlaces(text)); } catch (err) { setError(err.message); } setBusy(''); };
  return (
    <div className="stack">
      {error && <Note kind="warn">{error}</Note>}
      <button className="btn" onClick={locate} disabled={busy === 'gps'}><LocateFixed size={18} />{busy === 'gps' ? 'Finding you' : 'Use my current location'}</button>
      <form className="row-s" onSubmit={look}><input className="input" value={text} onChange={(e) => setText(e.target.value)} placeholder="Town, area or address" aria-label="Town, area or address" /><button className="btn line" disabled={busy === 'find'}>{busy === 'find' ? 'Looking' : 'Find'}</button></form>
      {found && (found.length ? <div className="stack-s">{found.map((f, i) => <button key={i} className="pick" onClick={() => choose(f)}><MapPin size={18} /><span>{f.label}<br /><small className="faint">{f.note}</small></span></button>)}</div> : <p className="soft">No place found. Try a nearby town or pick a point on the map.</p>)}
      <div className="chips" role="group" aria-label="Cities">{CITIES.map(([label, lat, lng]) => <button key={label} className="chip" onClick={() => choose({ label, lat, lng, source: 'manual' })}>{label}</button>)}</div>
      {!map ? <button className="btn quiet" onClick={() => setMap(true)}>Pick a point on the map</button> : <>
        <div style={{ height: 300, borderRadius: 6, overflow: 'hidden' }}><Suspense fallback={<Loading rows={1} />}><MapView center={pin || { lat: 11.1, lng: 78.4 }} zoom={7} pin={pin} onPin={setPin} pickable /></Suspense></div>
        <button className="btn" disabled={!pin} onClick={() => choose({ ...pin, label: 'Chosen point', source: 'manual' })}>{pin ? 'Use this point' : 'Tap the map to place a pin'}</button></>}
    </div>
  );
}
