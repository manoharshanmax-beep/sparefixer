import { useEffect, useRef, useState } from 'react';
import { TYPES, typeOf } from '../data/types.js';
import { loadVehicles, useData } from '../services/catalogue.js';
import { finishVehicle, nextQuestion, photoOf, transLabel } from '../services/fitment.js';
import { searchable, span } from '../services/text.js';
import { LoadError, Loading, MakeLogo, VehiclePic } from './ui.jsx';

const ASK = {
  type: 'What do you drive?', make: 'Who makes it?', model: 'Which model?', year: 'Which year was it made?', gen: 'Which generation is it?',
  generation: 'Which series is it?', fuel: 'What fuel does it use?', engine: 'Which engine?', trans: 'Which gearbox?', variant: 'Which variant?',
};
const SHORT = { type: 'Type', make: 'Make', model: 'Model', year: 'Year', gen: 'Generation', fuel: 'Fuel', engine: 'Engine', trans: 'Gearbox', variant: 'Variant', generation: 'Series' };
const genYears = (model, name) => { const g = model?.g.find((x) => x[0] === name); return g ? span(g[1], g[2]) : name; };

const DETAIL = ['generation', 'fuel', 'engine', 'trans', 'variant'];
// Asks one question at a time and skips any that do not apply to the vehicle. `quick` stops after the year: the rest is asked on the phone.
export default function VehiclePicker({ start = {}, quick, onDone }) {
  const { data, error, retry } = useData(loadVehicles);
  const [a, setA] = useState(start); // answers so far
  const [filter, setFilter] = useState('');
  const title = useRef(null), first = useRef(true);
  const model = data && a.model && data[a.type]?.[a.make]?.find((m) => m.m === a.model);

  let step = 'type', options = [], values = {};
  if (a.type && data?.[a.type]) step = 'make';
  if (step === 'make' && data[a.type][a.make]) step = 'model';
  if (model) {
    const { type, make, model: _, ...rest } = a;
    let next = nextQuestion(model, a.type, rest);
    while (quick && DETAIL.includes(next.ask)) next = nextQuestion(model, a.type, { ...next.values, [next.ask]: '' });
    step = next.done ? 'done' : next.ask; options = next.options || []; values = next.values;
  }
  useEffect(() => { if (step === 'done') onDone(finishVehicle(a.type, a.make, model, values)); }, [step]); // eslint-disable-line
  useEffect(() => { setFilter(''); if (first.current) first.current = false; else title.current?.focus({ preventScroll: true }); }, [step]);

  if (error) return <LoadError retry={retry} />;
  if (!data) return <Loading rows={2} label="Loading vehicles" />;
  const order = ['type', 'make', 'model', 'year', 'gen', 'generation', 'fuel', 'engine', 'trans', 'variant'];
  const show = (k) => (k === 'type' ? typeOf(a.type)?.label : k === 'trans' ? transLabel(a[k]) : k === 'variant' ? a[k]?.split(':').pop() : k === 'gen' ? genYears(model, a[k]) : a[k]);
  const back = (k) => setA(Object.fromEntries(order.slice(0, order.indexOf(k)).filter((x) => a[x] !== undefined).map((x) => [x, a[x]])));
  const pick = (value) => setA({ ...a, [step]: value });
  const match = (s) => searchable(s).includes(searchable(filter));
  const makes = step === 'make' ? Object.keys(data[a.type]).sort((x, y) => x.localeCompare(y)).filter(match) : [];
  const models = step === 'model' ? data[a.type][a.make].filter((m) => match(m.m)) : [];

  return (
    <div className="picker">
      {a.type && <div className="trail" aria-label="Your answers">{order.filter((k) => a[k] !== undefined && k !== step).map((k) => <button key={k} onClick={() => back(k)}><small>{SHORT[k]}</small>{show(k) || 'Not sure'}<span className="sr">, change</span></button>)}</div>}
      <div className="between">
        <h2 ref={title} tabIndex={-1} style={{ outline: 'none' }}>{ASK[step] || 'Saving your vehicle'}</h2>
        {(step === 'make' || step === 'model') && <input className="input" style={{ maxWidth: 260 }} type="search" placeholder={step === 'make' ? 'Find a make' : 'Find a model'} aria-label={step === 'make' ? 'Find a make' : 'Find a model'} value={filter} onChange={(e) => setFilter(e.target.value)} />}
      </div>
      {step === 'type' && <div className="types">{TYPES.map((t) => <button key={t.id} onClick={() => pick(t.id)}><VehiclePic type={t.id} photo={t.photo} />{t.label}</button>)}</div>}
      {step === 'make' && <div className="brands">{makes.map((m) => <button key={m} onClick={() => pick(m)}><MakeLogo make={m} type={a.type} /><span>{m}</span></button>)}</div>}
      {step === 'model' && <div className="models">{models.map((m) => <button key={m.m} onClick={() => pick(m.m)}><span className="pic"><VehiclePic type={a.type} photo={photoOf(m)} /></span><span>{m.m}{!m.un && <small>{Math.min(...m.g.map((g) => g[1]))} to {Math.max(...m.g.map((g) => g[2]))}</small>}</span></button>)}</div>}
      {(step === 'make' && !makes.length) || (step === 'model' && !models.length) ? <p className="soft">Nothing matches “{filter}”. Check the spelling or go back a step.</p> : null}
      {options.length > 0 && step !== 'gen' && (
        <div className={`answers ${step === 'year' ? 'years' : ''}`}>
          {options.map((o) => <button key={o} onClick={() => pick(o)}>{step === 'trans' ? transLabel(o) : step === 'variant' ? o.split(':').pop() : o}</button>)}
          {step !== 'year' && <button className="unsure" onClick={() => pick('')}>Not sure</button>}
        </div>
      )}
      {step === 'gen' && <div className="models few">{options.map((o) => { const g = model.g.find((x) => x[0] === o); return <button key={o} onClick={() => pick(o)}><span className="pic"><VehiclePic type={a.type} photo={g[3] || photoOf(model)} /></span><span>{g[1]} to {g[2]}<small>{a.model}</small></span></button>; })}</div>}
      {step === 'year' && model.un && <p className="small faint">Production years for this model have not been checked yet.</p>}
      {options.length > 0 && !['year', 'gen'].includes(step) && <p className="small faint">Your registration card (RC) shows the fuel and engine. Choose “Not sure” if you do not have it.</p>}
    </div>
  );
}
