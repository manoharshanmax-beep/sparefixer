// Loads the bundled catalogue on demand. Nothing here is fetched until a page needs it.
import { useEffect, useState } from 'react';
import { subOf } from '../data/categories.js';
import { partTypeByName } from '../data/partTypes.js';
import { all } from './storage.js';
import { API, LIVE } from './live.js';

export const asset = (path) => import.meta.env.BASE_URL + path;
const cache = {};
export function fetchData(name) {
  // With the marketplace server these two come from its database.
  const url = LIVE && name === 'parts' ? API + '/v1/catalogue' : LIVE && name === 'vehicles' ? API + '/v1/vehicles' : asset(`data/${name}.json`);
  return (cache[name] ||= fetch(url).then((r) => {
    if (!r.ok) throw Error('Data unavailable');
    return r.json();
  }).catch((e) => { delete cache[name]; throw e; }));
}

// Parts that fit the most vehicles come first in every list that has no order of its own.
const expand = ({ sources, items }) => items.sort((a, b) => b.rules.length - a.rules.length).map((p) => { const sub = subOf(p); return { ...p, source: sources[p.src], sub, pic: partTypeByName(sub)?.pic, rules: p.rules.map((r) => ({ ...r, source: sources[r.s] })) }; });
let parts;
export const loadParts = () => (parts ||= fetchData('parts').then(expand).catch((e) => { parts = null; throw e; }));
loadParts.again = () => { parts = null; delete cache.parts; };

// Models added in the admin dashboard are merged into the bundled list.
export function addModel(data, { type, make, m, y0, y1 }) {
  const list = ((data[type] ||= {})[make] ||= []);
  if (!list.some((x) => x.m === m)) list.push({ m, g: [[m, y0, y1, '']], added: 1 });
}
let vehicles;
export const loadVehicles = () => (vehicles ||= Promise.all([fetchData('vehicles'), LIVE ? [] : all('overrides').catch(() => [])]).then(([data, overrides]) => {
  overrides.forEach((o) => o.vehicle && addModel(data, o.vehicle));
  return data;
}).catch((e) => { vehicles = null; throw e; }));

// const { data, error, retry } = useData(loadParts)
export function useData(loader) {
  const [state, set] = useState({});
  const [tries, setTries] = useState(0);
  useEffect(() => {
    let live = true;
    loader().then((data) => live && set({ data }), (error) => live && set({ error }));
    return () => { live = false; };
  }, [loader, tries]);
  return { ...state, loading: !state.data && !state.error, retry: () => { set({}); setTries((n) => n + 1); } };
}

export { inr } from './text.js';
// A kind of part, ordered without a part number. Which one fits, and its price, are agreed by phone before anything is sent.
// shortcut: the demo store only, add it to backend/ before orders by kind are wanted with the marketplace server.
export const typeItem = (t) => ({ id: 'type-' + t.id, asType: t, name: t.name, brand: 'Exact part number confirmed by phone', partNo: '', cat: t.cat, sub: t.name, pic: t.pic, about: t.does });
export const productPath = (p) => p.asType ? `/part/${p.asType.id}` : `/product/${[p.brand, p.name, p.partNo].join(' ').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}--${p.id}`;
export const normPart = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '');
export const partKey = (p) => `${normPart(p.brand)}|${normPart(p.partNo)}`;
export const samePart = (a, b) => normPart(a.brand) === normPart(b.brand) && normPart(a.partNo) && normPart(a.partNo) === normPart(b.partNo);
