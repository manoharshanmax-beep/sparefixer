import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { History, Search as SearchIcon, X } from 'lucide-react';
import { useStore } from '../context/Store.jsx';
import { loadVehicles, productPath } from '../services/catalogue.js';
import { likeness, suggest, words } from '../services/search.js';
import { LIVE } from '../services/live.js';
import { call } from '../live/api.js';
import { tr } from '../i18n/index.js';
import { ProductPhoto } from './ui.jsx';

function Mark({ text, query }) {
  const q = words(query);
  return text.split(/(\s+)/).map((w, i) => (q.some((t) => words(w).some((x) => likeness(t, x) >= 0.85)) ? <mark key={i}>{w}</mark> : w));
}

export default function Search({ initial = '' }) {
  const { listed: published, visibleShops, data, searched, update, vehicle } = useStore();
  const [text, setText] = useState(initial);
  const [settled, setSettled] = useState(''); // text after typing pauses
  const [open, setOpen] = useState(false);
  const [at, setAt] = useState(-1);
  const [vehicles, setVehicles] = useState(null), [popular, setPopular] = useState([]);
  const box = useRef(null), input = useRef(null), id = useId(), nav = useNavigate();
  useEffect(() => setText(initial), [initial]);
  useEffect(() => { const t = setTimeout(() => setSettled(text.trim()), 160); return () => clearTimeout(t); }, [text]);
  useEffect(() => {
    const away = (e) => !box.current?.contains(e.target) && setOpen(false);
    document.addEventListener('pointerdown', away);
    return () => document.removeEventListener('pointerdown', away);
  }, []);
  const items = useMemo(() => {
    if (!open) return [];
    if (!settled) return (data.searches.length ? data.searches : popular).map((s) => ({ kind: 'recent', label: s, to: `/search?q=${encodeURIComponent(s)}` }));
    return suggest(settled, { products: published, vehicles, shops: visibleShops, mine: vehicle });
  }, [open, settled, published, vehicles, visibleShops, data.searches, popular, vehicle]);

  const go = (item) => { setOpen(false); setAt(-1); input.current?.blur(); nav(item.product ? productPath(item.product) : item.to); };
  const submit = (e) => {
    e.preventDefault();
    if (at >= 0 && items[at]) return go(items[at]);
    const q = text.trim();
    if (!q) return input.current.focus();
    searched(q); setOpen(false); input.current.blur();
    nav(/^(mechanics?|garages?|workshops?)( near me)?$/i.test(q) ? '/mechanics' : `/search?q=${encodeURIComponent(q)}`);
  };
  const keys = (e) => {
    if (e.key === 'Escape') setOpen(false);
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); setOpen(true); setAt((n) => (items.length ? (n + (e.key === 'ArrowDown' ? 1 : n < 0 ? 0 : -1) + items.length) % items.length : -1)); }
  };
  return (
    <div className="searchbox" ref={box} role="search">
      <form onSubmit={submit}>
        <input ref={input} type="search" value={text} placeholder="Part, part number or vehicle" aria-label="Search parts, part numbers, vehicles and shops" role="combobox" aria-expanded={open && items.length > 0} aria-controls={id} aria-autocomplete="list" aria-activedescendant={at >= 0 ? `${id}-${at}` : undefined} autoComplete="off"
          onFocus={() => { setOpen(true); if (LIVE && !popular.length) call('GET', '/popular').then((l) => setPopular(l.map((x) => x.query)), () => {}); if (!vehicles) loadVehicles().then(setVehicles, () => {}); }} onChange={(e) => { setText(e.target.value); setOpen(true); setAt(-1); }} onKeyDown={keys} />
        {text && <button type="button" className="clear" aria-label="Clear search" onClick={() => { setText(''); input.current.focus(); }}><X size={18} /></button>}
        <button className="go" aria-label="Search"><SearchIcon size={20} /></button>
      </form>
      {open && items.length > 0 && (
        <div className="suggest">
          {!settled && <div className="between"><p>{data.searches.length ? 'Recent searches' : 'Popular searches'}</p>{data.searches.length > 0 && <button className="btn quiet sm" onClick={() => update({ searches: [] })}>Clear</button>}</div>}
          <div id={id} role="listbox" aria-label="Suggestions">
            {items.map((x, i) => (
              <div key={i} id={`${id}-${i}`} role="option" aria-selected={i === at} onPointerEnter={() => setAt(i)} onClick={() => go(x)}>
                {x.product ? <span className="photo"><ProductPhoto product={x.product} /></span> : x.kind === 'recent' ? <History size={16} /> : <SearchIcon size={16} />}
                <span><Mark text={x.kind === 'recent' ? x.label : tr(x.label)} query={settled} />{x.note && <span className="small faint code"> {x.note}</span>}</span>
                {x.kind !== 'recent' && <span className="kind">{x.kind}</span>}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
