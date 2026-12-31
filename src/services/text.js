import { locale } from '../i18n/index.js';
export const searchable = (s) => String(s || '').toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '');
export const plural = (n, one, many = one + 's') => `${n.toLocaleString('en-IN')} ${n === 1 ? one : many}`;
export { inSentence } from '../data/types.js';
export const span = (from, to) => (from === to ? String(from) : `${from} to ${to}`);
export const dateText = (t) => new Date(t).toLocaleDateString(locale(), { day: 'numeric', month: 'short', year: 'numeric' });

// Small CSV reader and writer for the seller and admin tools.
export { parseCsv } from './csv.js';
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
