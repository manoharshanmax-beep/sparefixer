import { useState } from 'react';
import { TYPES, typeOf } from '../data/types.js';
import { loadVehicles, useData } from '../services/catalogue.js';

// Edits the list of vehicles a seller's part fits.
export default function FitEditor({ rules, onChange }) {
  const { data } = useData(loadVehicles);
  const [v, setV] = useState({ type: 'car', make: '', model: '', y0: '', y1: '', d: '' }), [error, setError] = useState('');
  const makes = data?.[v.type] ? Object.keys(data[v.type]).sort() : [], models = data?.[v.type]?.[v.make] || [];
  const m = models.find((x) => x.m === v.model), lo = m ? Math.min(...m.g.map((g) => g[1])) : 2000, hi = m ? Math.max(...m.g.map((g) => g[2])) : 2026;
  const years = Array.from({ length: hi - lo + 1 }, (_, i) => hi - i);
  const add = () => {
    if (!v.make || !v.model) return setError('Choose a make and model.');
    const y0 = +v.y0 || lo, y1 = +v.y1 || hi;
    if (y0 > y1) return setError('The first year is after the last year.');
    const k = [v.type, v.make, v.model].join('|');
    if (rules.some((r) => r.k === k && r.y0 === y0 && r.y1 === y1)) return setError('That vehicle is already in the list.');
    setError(''); onChange([...rules, { k, y0, y1, d: v.d.trim() || `Listed by the seller for ${v.model}` }]); setV({ ...v, model: '', y0: '', y1: '', d: '' });
  };
  const sel = (name, label, options, extra = {}) => <label className="field"><span>{label}</span><select value={v[name]} onChange={(e) => setV({ ...v, [name]: e.target.value, ...extra })}>{options}</select></label>;
  return (
    <div className="stack-s">
      {rules.length > 0 && <div className="rows">{rules.map((r, i) => <div key={i} className="between" style={{ paddingBlock: 8 }}><span>{r.k.split('|').slice(1).join(' ')}{(r.y0 || r.y1) && `, ${r.y0 || ''} to ${r.y1 || 'now'}`} <span className="small faint">{typeOf(r.k.split('|')[0])?.label}{r.d && `. ${r.d}`}</span></span><button type="button" className="link small" onClick={() => onChange(rules.filter((_, j) => j !== i))}>Remove</button></div>)}</div>}
      <div className="cols">{sel('type', 'Vehicle type', TYPES.map((t) => <option key={t.id} value={t.id}>{t.label}</option>), { make: '', model: '' })}{sel('make', 'Make', [<option key="" value="">Choose</option>, ...makes.map((x) => <option key={x}>{x}</option>)], { model: '' })}{sel('model', 'Model', [<option key="" value="">Choose</option>, ...models.map((x) => <option key={x.m}>{x.m}</option>)])}</div>
      <div className="cols">{sel('y0', 'From year', [<option key="" value="">First year</option>, ...years.map((y) => <option key={y}>{y}</option>)])}{sel('y1', 'To year', [<option key="" value="">Last year</option>, ...years.map((y) => <option key={y}>{y}</option>)])}<label className="field"><span>Engine or variant note</span><input value={v.d} placeholder="1.2 petrol, VXI" onChange={(e) => setV({ ...v, d: e.target.value })} /></label></div>
      {error && <p className="err" role="alert">{error}</p>}
      <button type="button" className="btn line sm" style={{ justifySelf: 'start' }} onClick={add}>Add this vehicle</button>
    </div>
  );
}
