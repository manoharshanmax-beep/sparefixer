import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { LoaderCircle, LocateFixed, MapPin } from 'lucide-react';
import { useStore } from '../context/Store.jsx';
import { NO_STREET } from '../services/address.js';
import { distanceText, findPlaces, gps, reverse } from '../services/location.js';
import { Note } from './ui.jsx';
const MapView = lazy(() => import('./MapView.jsx'));

const MADURAI = { lat: 9.9252, lng: 78.1198 };
const same = (a, b) => a && b && a.lat === b.lat && a.lng === b.lng;

// One exact spot: by GPS, by search, or by moving the pin. Every move asks for the address of the new spot, and only the newest answer counts.
// `value` is { point, accuracy }. `onSpot({ point, accuracy, source })` says where the pin is now, `onPlace(place, point)` what is there,
// or null when nobody can say. A GPS position is only taken when someone asks for it, so it never moves a pin that was set by hand.
export default function SpotPicker({ value, onSpot, onPlace, auto, children }) {
  const { place } = useStore(), { point, accuracy } = value;
  const [busy, setBusy] = useState(''), [problem, setProblem] = useState(''), [found, setFound] = useState(null), [here, setHere] = useState(null), [text, setText] = useState(''), [list, setList] = useState(null), turn = useRef(0), started = useRef(false);
  const look = async (p) => {
    const mine = ++turn.current, ours = () => mine === turn.current;
    setFound(null); setBusy('address');
    await new Promise((r) => setTimeout(r, 450)); // the pin may still be moving
    if (!ours()) return;
    let got = null;
    try { got = await reverse(p); } catch { /* the pin itself is enough */ }
    if (ours()) { setFound(got || { text: '', known: false }); onPlace?.(got, p); setBusy(''); }
  };
  const put = (p, more = {}) => { setProblem(''); onSpot({ point: p, accuracy: null, source: 'manual', ...more }); return look(p); };
  const locate = async () => {
    const mine = ++turn.current; setBusy('gps'); setProblem('');
    try { const p = await gps(6000); if (mine !== turn.current) return; const at = { lat: p.lat, lng: p.lng }; setHere({ ...at, accuracy: p.accuracy }); setList(null); await put(at, { accuracy: p.accuracy, source: 'gps' }); } catch (e) { if (mine === turn.current) { setProblem(e.message.replace('choose your area below', 'search for the place or move the pin').replace('Choose your area below', 'Search for the place or move the pin')); setBusy(''); } }
  };
  useEffect(() => { if (started.current) return; started.current = true; if (point) look(point); else if (auto) locate(); }, []); // eslint-disable-line
  const search = async () => { if (!text.trim()) return; setBusy('find'); setProblem(''); try { setList(await findPlaces(text, point || here || place)); } catch (e) { setProblem(e.message); } setBusy((b) => (b === 'find' ? '' : b)); };
  return (
    <div className="stack-s">
      <button type="button" className="pick" disabled={busy === 'gps'} onClick={locate}>{busy === 'gps' ? <LoaderCircle size={22} className="wheel" aria-hidden="true" /> : <LocateFixed size={22} aria-hidden="true" style={{ color: 'var(--orange-text)' }} />}<span><b>{busy === 'gps' ? 'Finding your exact position' : here || problem ? 'Try GPS again' : 'Locate me'}</b><br /><span className="small soft">{busy === 'gps' ? 'This takes a few seconds. Stand in the open if you can.' : 'Uses the GPS of this phone or computer'}</span></span></button>
      {problem && <Note kind="warn">{problem}</Note>}
      <div className="row-s" role="search"><input className="input" value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); search(); } }} placeholder="Search a street, landmark or town" aria-label="Search location" /><button type="button" className="btn line" disabled={busy === 'find'} onClick={search}>{busy === 'find' ? 'Looking' : 'Search'}</button></div>
      {list && <Places list={list} onPick={(p) => { setList(null); setText(''); put({ lat: p.lat, lng: p.lng }); }} />}
      <div style={{ height: 320, borderRadius: 10, overflow: 'hidden' }}><Suspense fallback={<div className="map" />}><MapView center={point || (place?.lat ? place : MADURAI)} zoom={point ? 17 : 12} pickable me={here} pin={point} onPin={(p) => put(p)} /></Suspense></div>
      <div aria-live="polite">{!point ? <p className="small soft">Tap the map to place the pin.</p> : busy === 'address' ? <p className="small soft row-s"><LoaderCircle size={15} className="wheel" aria-hidden="true" />Reading the address of this spot</p>
        : found && <><p>{found.text && <b>{found.text}</b>}{found.landmark && <><br /><span className="small soft">Near {found.landmark}</span></>}</p>{!found.known && <p className="small soft">{NO_STREET}</p>}</>}
        {point && <p className="small faint"><span className="num">{point.lat.toFixed(5)}, {point.lng.toFixed(5)}</span>. {same(point, here) && accuracy ? `GPS is accurate to about ${distanceText(Math.max(10, accuracy))}, the blue circle.${accuracy > 100 ? ' That is rough, so move the pin to the exact spot.' : ''}` : 'Set by hand.'} Drag the pin, or tap the map, to move it.</p>}</div>
      {children}
    </div>
  );
}
export const Places = ({ list, onPick }) => (list.length ? <div className="stack-s">{list.map((f) => <button key={f.id} type="button" className="pick" onClick={() => onPick(f)}><MapPin size={18} aria-hidden="true" style={{ flex: 'none' }} /><span>{f.label}<br /><small className="faint">{f.note}{f.metres != null && `. ${distanceText(f.metres)} away`}</small></span></button>)}</div> : <p className="soft">No place found. Try a nearby town, or place the pin on the map.</p>);
