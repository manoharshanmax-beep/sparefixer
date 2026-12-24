import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { CATEGORIES } from '../data/categories.js';
import { applies, FUEL_NOTE, partTypeByName } from '../data/partTypes.js';
import { plural, searchable } from '../services/text.js';
import { mixed } from './Listing.jsx';
import ProductCard from './ProductCard.jsx';
import { PartPic } from './ui.jsx';

export const PartTile = ({ type: t, count, to = `/part/${t.id}` }) => (
  <Link className="tile" to={to}><span className="tile-pic"><PartPic pic={t.pic} /></span>
    <span className="tile-name">{t.name}<small>{count ? plural(count, 'part number') : FUEL_NOTE[t.fuel]}</small></span></Link>
);

// The listed products for a vehicle, side by side. The full list of parts below shows where the rest are.
const RAIL = 24;
export const PartsRail = ({ parts, model }) => parts.length > 0 && (
  <section><div className="head"><h2>Part numbers we have</h2><span className="soft">{plural(parts.length, 'number')}{parts.length > RAIL && `, first ${RAIL} shown`}</span></div>
    <div className="rail">{mixed(parts).slice(0, RAIL).map((p) => <ProductCard key={p.id} product={p} model={model} />)}</div></section>
);

// Every kind of part a vehicle uses, grouped by category. `parts` are the listed products that fit it.
export default function PartsList({ type, ev, fuel, parts = [], query = '', limit }) {
  const [find, setFind] = useState('');
  const counts = useMemo(() => { const m = new Map(); for (const p of parts) m.set(p.sub, (m.get(p.sub) || 0) + 1); return m; }, [parts]);
  const groups = useMemo(() => {
    const seen = new Set(), q = searchable(find);
    return CATEGORIES.filter((c) => !c.hidden).map((c) => [c, c.subs.map(([s]) => partTypeByName(s)).filter((t) => t && !seen.has(t.id) && (counts.has(t.name) || applies(t, type, { ev, fuel })) && seen.add(t.id))
      .filter((t) => searchable(t.name).includes(q) || searchable(c.name).includes(q)).sort((a, b) => !!counts.get(b.name) - !!counts.get(a.name))]).filter(([, l]) => l.length);
  }, [type, ev, fuel, find, counts]);
  const total = groups.reduce((n, [, l]) => n + l.length, 0);
  return (
    <div className="stack-l parts-list">
      <div className="between"><p className="soft" aria-live="polite">{plural(total, 'kind')} of part</p><input className="input" style={{ maxWidth: 300 }} type="search" value={find} onChange={(e) => setFind(e.target.value)} placeholder="Find a part" aria-label="Find a part" /></div>
      {!find && <nav className="chips slide" aria-label="Part categories">{groups.map(([c]) => <a key={c.id} className="chip" href={`#cat-${c.id}`} onClick={(e) => { e.preventDefault(); document.getElementById('cat-' + c.id)?.scrollIntoView(); }}>{c.name}</a>)}</nav>}
      {groups.map(([c, list]) => <section key={c.id} id={'cat-' + c.id} style={{ scrollMarginTop: 140 }}><div className="head"><h2>{c.name}</h2></div><div className="tiles">{list.slice(0, limit).map((t) => <PartTile key={t.id} type={t} count={counts.get(t.name)} to={`/part/${t.id}${query}`} />)}</div></section>)}
      {!groups.length && <p className="soft">No part matches “{find}”. Try a simpler word, like “brake” or “belt”.</p>}
    </div>
  );
}
