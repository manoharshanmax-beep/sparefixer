// The site in English, Tamil and Hindi.
// English is written in the pages themselves. ta.json and hi.json hold the translation of each sentence, with the English one as its key:
//   "Add to cart": "…"                              the same words everywhere, with or without a full stop
//   "Call {0}": "…", "# parts": "…"                 something that changes: {0}, {1} … any text, # a number
//   "Order <0> is waiting for your payment.": "…"   <0>, <1> … are the bold words, links and buttons inside a sentence, which can move
// jsx-runtime.js passes every text of every page through here, so a page needs nothing special to be translated. What has no translation
// stays English. To collect what is missing, set `window.__miss = new Set()` before the page loads. Covered by `npm test`.
export const LANGS = { en: 'English', ta: 'தமிழ்', hi: 'हिन्दी' };
const HOLE = /#|\{\d\}/g, ANY = '((?:(?![.?!”] [A-Z<“]).)+?)'; // what changes in a text stays inside one sentence
const FILES = { ta: () => import('./ta.json'), hi: () => import('./hi.json') }, ATTRS = ['placeholder', 'title', 'alt'], listeners = new Set();
let lang = 'en', exact = null, low = new Map(), patterns = [], done = new Map();

export const language = () => lang;
export const locale = () => `${lang}-IN`; // for dates
export const onLanguage = (f) => { listeners.add(f); return () => listeners.delete(f); };
export function setWords(words) { // the words of one language, or null for English
  exact = words; done = new Map(); low = new Map(); patterns = [];
  for (const [key, to] of Object.entries(words || {})) {
    low.set(key.toLowerCase(), to);
    const open = key.match(HOLE); if (!open) continue;
    let n = 0; const out = to.replace(/#/g, () => `{#${n++}}`); n = 0;
    patterns.push({ size: key.replace(HOLE, '').length, order: open.map((h) => (h === '#' ? `#${n++}` : h[1])), to: out, is: new RegExp(`^${key.split(/(#|\{\d\})/).map((x, i) => (x === '#' ? '([\\d.,]+)' : i % 2 ? ANY : x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))).join('')}$`, 's') });
  }
  patterns.sort((a, b) => b.size - a.size); // the most exact one first
}
export async function setLanguage(next) {
  if (!LANGS[next] || next === lang) return;
  const words = next === 'en' ? null : (await FILES[next]()).default;
  setWords(words); lang = next;
  if (typeof document !== 'undefined') document.documentElement.lang = next;
  listeners.forEach((f) => f());
}

// One text. The space around it stays, like an icon right before or after it. What a pattern leaves open is looked up as well, so
// “Brake pads for Swift” gets both halves. A text of several sentences, or a list with commas, is put together from its parts.
export function tr(text) {
  if (!exact || typeof text !== 'string' || !/[a-z]{2}|[A-Z][a-z]/.test(text)) return text;
  const known = done.get(text); if (known !== undefined) return known;
  const [, before, key, after] = text.match(/^((?:\s|<\d>(?! |$)|<\d> (?=[A-Z]))*)(.*?)((?:\s|(?<! )<\d>)*)$/s), found = find(key), result = found === undefined ? text : before + found + after;
  if (done.size > 6000) done.clear();
  done.set(text, result);
  return result;
}
function find(key) {
  const same = exact[key] ?? low.get(key.toLowerCase()); if (same !== undefined) return same; // “About brake pads” finds “Brake pads”
  if (key.endsWith('.')) { const open = exact[key.slice(0, -1)] ?? low.get(key.slice(0, -1).toLowerCase()); if (open !== undefined) return open + exact['.']; }
  for (const p of patterns) { const m = key.match(p.is); if (m) return p.to.replace(/\{(#?\d)\}/g, (_, n) => tr(m[p.order.indexOf(n) + 1] ?? '')); }
  for (const [at, glue] of [[/(?<=[.?!”])\s+(?=[A-Z<“])/, ' '], [/, /, ', ']]) { const parts = key.split(at); if (parts.length > 1) { const all = parts.map(glue === ' ' ? tr : quiet), out = all.join(glue); if (out !== key || glue === ' ') return out; } }
  globalThis.__miss?.add(key);
}
// Looks up one word of a list without asking for its translation: most lists with commas are names and addresses.
const quiet = (part) => exact[part] ?? part;
// The text between two tags. Words and numbers next to each other are one sentence, also when something bold or a link stands in the middle.
export function inside(children) {
  if (typeof children === 'string') return tr(children);
  if (!Array.isArray(children)) return children;
  const others = []; let text = '';
  for (const c of children) { if (c == null || typeof c === 'boolean') continue; if (typeof c === 'string' || typeof c === 'number') text += c; else { text += `<${others.length}>`; others.push(c); } }
  const out = others.length < 10 ? tr(text) : text;
  if (out === text) return children;
  const parts = out.split(/<(\d)>/).map((x, i) => (i % 2 ? others[x] : x)).filter((x) => x !== '');
  return parts.length === 1 ? parts[0] : parts;
}
// What an element shows: its text and the attributes that people read or hear.
export function shown(type, props) {
  if (!exact || !props) return props;
  const out = { ...props };
  if (type === 'option' && out.value === undefined && typeof out.children === 'string') out.value = out.children; // the answer that is saved stays the same
  if (out.children) out.children = inside(out.children);
  if (out['aria-label']) out['aria-label'] = tr(out['aria-label']);
  if (typeof type === 'string') for (const a of ATTRS) if (out[a]) out[a] = tr(out[a]);
  return out;
}
