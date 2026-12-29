import { Suspense, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useStore } from '../context/Store.jsx';
import { later } from '../services/later.js';
import { metres, publicListings } from '../services/location.js';
import { mapPath, SELLS, ShopRow, withoutRemoved } from './Shops.jsx';
import { Dialog, Loading, MapScene } from './ui.jsx';

const PlacePicker = later(() => import('./PlacePicker.jsx'));
// Homepage preview. It uses a saved location only, so the browser is not asked for GPS here.
export default function NearbyStrip() {
  const { place, visibleShops, overrides } = useStore();
  const [found, setFound] = useState(null), [ask, setAsk] = useState(false);
  useEffect(() => { let on = true; setFound(null); if (place) publicListings(place, 10000, (r) => on && setFound(r.list)); return () => { on = false; }; }, [place]);
  const ours = place ? visibleShops.map((s) => ({ ...s, metres: metres(place, s.point) })).filter((s) => s.metres < 10000).sort((a, b) => a.metres - b.metres) : [];
  const pick = (groups) => [...ours, ...withoutRemoved(found || [], overrides)].filter((s) => s.groups.some((g) => groups.includes(g))).slice(0, 3);
  const column = (title, to, groups) => <div><div className="head" style={{ marginBottom: 8 }}><h3>{title}</h3><Link className="link small" to={to}>See all</Link></div><div className="sheet" style={{ padding: 0, overflow: 'hidden' }}>{found ? pick(groups).map((s) => <ShopRow key={s.id} shop={s} to={mapPath(s, to.slice(1))} />) : <Loading rows={2} />}{found && !pick(groups).length && <p className="soft" style={{ padding: 20 }}>None listed within 10 km.</p>}</div></div>;
  const dialog = ask && <Dialog title="Where are you?" onClose={() => setAsk(false)}><Suspense fallback={<Loading rows={1} />}><PlacePicker onDone={() => setAsk(false)} /></Suspense></Dialog>;
  if (!place) return <section className="near-panel"><div><h2>Shops and mechanics near you</h2><p className="soft">Set your location to see parts shops, garages and tyre shops around you, with distance and phone number where listed.</p><button className="btn" onClick={() => setAsk(true)}>Set my location</button></div><MapScene />{dialog}</section>;
  return (
    <section>
      <div className="head"><h2>Near {place.source === 'gps' ? 'you' : place.label}</h2><button className="link" onClick={() => setAsk(true)}>Change location</button></div>
      <div className="cols" style={{ gap: 24, gridTemplateColumns: 'repeat(auto-fit, minmax(min(320px, 100%), 1fr))' }}>{column('Shops', '/shops', SELLS)}{column('Mechanics', '/mechanics', ['mechanic', 'service'])}</div>
      {dialog}
    </section>
  );
}
