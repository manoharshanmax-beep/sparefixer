import { locale } from '../i18n/index.js';
export const searchable = (s) => String(s || '').toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '');
export const plural = (n, one, many = one + 's') => `${n.toLocaleString('en-IN')} ${n === 1 ? one : many}`;
// "Vans and pickups" inside a sentence is "vans and pickups", but "SUVs" stays as it is.
export const inSentence = (s) => s.replace(/^[A-Z](?=[a-z])/, (c) => c.toLowerCase());
export const span = (from, to) => (from === to ? String(from) : `${from} to ${to}`);
export const dateText = (t) => new Date(t).toLocaleDateString(locale(), { day: 'numeric', month: 'short', year: 'numeric' });

// Small CSV reader and writer for the seller and admin tools.
export function parseCsv(text) {
  const rows = [[]];
  let cell = '', quoted = false;
  text = text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === ',') { rows.at(-1).push(cell); cell = ''; }
    else if (c === '\n') { rows.at(-1).push(cell); cell = ''; rows.push([]); }
    else cell += c;
  }
  rows.at(-1).push(cell);
  const [head, ...body] = rows.filter((r) => r.some((x) => x.trim()));
  return (body || []).map((r) => Object.fromEntries(head.map((h, i) => [h.trim(), (r[i] || '').trim()])));
}
// A leading = + - or @ would run as a formula in Excel, so it is prefixed with a quote.
const cellOut = (v) => { let s = String(v ?? ''); if (/^[=+\-@]/.test(s) && Number.isNaN(+s)) s = "'" + s; return /[",\n]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s; };
export const toCsv = (columns, rows) => [columns.join(','), ...rows.map((r) => columns.map((c) => cellOut(r[c])).join(','))].join('\n');
export function download(name, text, type = 'text/plain') {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}

export const inr = (n) => '₹' + Math.round(n).toLocaleString('en-IN');
// A part can be ordered before its price is known. `open` is how many lines still need one.
export const cost = (n) => (n ? inr(n) : 'To be confirmed');
export const totalText = (sum, open) => (!open ? inr(sum) : sum ? `${inr(sum)} + ${open} to confirm` : cost());
