// Small pieces shared by the pages that ask the marketplace server, or the demo store in its place (`server` in the store).
import { useCallback, useEffect, useState } from 'react';
import { locale } from '../i18n/index.js';
import { useStore } from '../context/Store.jsx';
import { vehicleName } from '../services/fitment.js';
import { Dialog, Empty, Field, Loading, Note, need, useForm } from '../components/ui.jsx';
import { onNews } from '../services/news.js';
import { totalText } from '../services/text.js';

// const { data, error, reload } = useLoad('/orders', ['order']) loads again when the server announces an 'order'.
export function useLoad(path, kinds = '') {
  const [s, set] = useState({}), { server, live, online } = useStore();
  const reload = useCallback(() => (path ? server('GET', path).then((data) => set({ data, path }), (error) => set((x) => (x.path === path ? { ...x, error } : { error, path }))) : Promise.resolve()), [path, server]);
  useEffect(() => { reload(); }, [reload]);
  useEffect(() => { let t; const off = onNews((m) => { if (kinds.split(' ').includes(m.kind) || m.kind === 'again') { clearTimeout(t); t = setTimeout(reload, 300); } }); return () => { off(); clearTimeout(t); }; }, [reload, kinds]);
  // The site's own server does not call out, so an order that is being looked at is asked for again every half minute.
  useEffect(() => { if (live || !online || !path?.startsWith('/orders')) return; const t = setInterval(() => document.hidden || reload(), 3e4); return () => clearInterval(t); }, [live, online, path, reload]);
  return { data: s.path === path ? s.data : undefined, error: s.path === path ? s.error : undefined, reload, show: (data) => set({ data, path }) };
}
export const Show = ({ of: { data, error, reload }, children, rows }) => (data !== undefined ? children(data) : error ? <Empty title="This did not load" action="Try again" onClick={reload}>{error.message}</Empty> : <Loading rows={rows} />);
// A button that waits for the server and shows its answer.
export function Do({ run, done, className = 'btn sm', children, ...rest }) {
  const { toast } = useStore(), [busy, setBusy] = useState(false);
  return <button type="button" className={className} {...rest} disabled={busy || rest.disabled} onClick={async () => { setBusy(true); try { await run(); if (done) toast(done); } catch (e) { toast(e.message); } setBusy(false); }}>{children}</button>;
}
// Asks for one line of text before something is done.
export function Tell({ title, text, label, action, start = '', as = 'textarea', check = need('something here'), onSend, onClose, ...rest }) {
  const form = useForm({ v: start }, { v: check }), [busy, setBusy] = useState(false);
  return <Dialog title={title} onClose={onClose}><form className="form" noValidate onSubmit={async (e) => { e.preventDefault(); if (!form.check()) return; setBusy(true); try { await onSend(form.values.v.trim()); onClose(); } catch (err) { form.setErrors({ v: err.message }); setBusy(false); } }}>{text && <p className="soft">{text}</p>}<Field label={label} name="v" as={as} form={form} {...rest} /><div className="row"><button className="btn" disabled={busy}>{action}</button><button type="button" className="btn line" onClick={onClose}>Close</button></div></form></Dialog>;
}
export const Table = ({ head, children }) => <div className="sheet scroll-x" style={{ padding: 8 }}><table className="table"><thead><tr>{head.map((h) => <th key={h}>{h}</th>)}</tr></thead><tbody>{children}</tbody></table></div>;
export const Lines = ({ children }) => <div className="sheet rows" style={{ paddingBlock: 4 }}>{children}</div>;
export const Line = ({ children }) => <div className="between" style={{ paddingBlock: 14 }}>{children}</div>;
export const Acts = ({ children }) => <div className="row-s" style={{ gap: 16, marginTop: 8, flexWrap: 'wrap' }}>{children}</div>;
export const Tabs = ({ list, at, set, label }) => <div className="chips slide" role="group" aria-label={label}>{list.map(([k, name, n]) => <button key={k} className="chip" aria-pressed={at === k} onClick={() => set(k)}>{name}{n > 0 && <span className="num" style={{ opacity: .7 }}>{n}</span>}</button>)}</div>;
export const Bars = ({ list }) => { const max = Math.max(...list.map((x) => x[1]), 1); return <div className="bars">{list.map(([k, n, text]) => <div key={k}><span>{k}</span><i style={{ width: `${(n / max) * 100}%` }} /><span className="num">{text ?? n}</span></div>)}</div>; };
export const forVehicle = (v) => (v ? vehicleName(v) : 'any vehicle');
export const when = (t) => new Date(t).toLocaleString(locale(), { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
export const rupee = (n) => (n == null ? '' : '₹' + Number(n).toLocaleString('en-IN', { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 }));
// A total in which some prices are still to be agreed by phone.
export const owed = (n, open) => (open ? totalText(n, open) : rupee(n));
// Opens a file from the server, like an invoice, as a download.
export async function save(server, path, name) {
  const blob = await server('GET', path), a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
// The invoice of one shop's part of an order. The site's own server shows it as a page with a button that saves it as a PDF.
export const Invoice = ({ p, className = 'btn line sm' }) => { const { server, live } = useStore(); return !p.invoice ? null : live ? <Do className={className} run={() => save(server, `/invoices/${encodeURIComponent(p.ref)}`, `${p.invoice.replaceAll('/', '-')}.pdf`)}>Download invoice</Do> : <a className={className} href={`/api/bill/${encodeURIComponent(p.ref)}`} target="_blank" rel="noopener">Download invoice</a>; };
const TONE = { delivered: 'ok', completed: 'ok', replaced: 'ok', confirmed: 'ok', approved: 'ok', processed: 'ok', paid: 'ok', captured: 'ok', collected: 'ok', answered: 'ok', cancelled: 'bad', declined: 'bad', rejected: 'bad', failed: 'bad', suspended: 'bad', placed: 'warn', requested: 'warn', payment_pending: 'warn', pending: 'warn', open: 'warn', return_requested: 'warn' };
export const Status = ({ is, children }) => <span className={`tag ${TONE[is] || ''}`}>{children || is[0].toUpperCase() + is.slice(1).replaceAll('_', ' ')}</span>;
// While the shop is not open for real orders, every page about money says so.
export const TestNote = () => { const { site, live, online } = useStore(); if (!live && !online) return <Note kind="warn">This is a demo shop. Orders are kept only in this browser: no one will call, no payment is taken and nothing is delivered.</Note>; return site.ordersOpen === false && <Note kind="warn">Test mode. Sparefixer is not open for real orders yet: your order is saved and the shop sees it, but nothing is delivered{site.online && site.paymentTest ? ' and Razorpay takes no real money' : ' and no money is taken'}.</Note>; };

// Two sides writing to each other: questions to a shop, and support.
export function Talk({ messages, mine, names, onSend, closed, price }) {
  const { toast } = useStore(), [text, setText] = useState(''), [rs, setRs] = useState(''), [busy, setBusy] = useState(false);
  const send = async (e) => { e.preventDefault(); if (!text.trim() || (rs && !(+rs > 0))) return; setBusy(true); try { await onSend(text.trim(), rs ? +rs : null); setText(''); setRs(''); } catch (err) { toast(err.message); } setBusy(false); };
  return <div className="stack-s">{messages.map((m) => <div key={m.id} style={{ marginInlineStart: mine(m) ? 32 : 0, marginInlineEnd: mine(m) ? 0 : 32 }} className="note"><div><p className="small faint">{names(m)}, {when(m.at)}</p><p style={{ whiteSpace: 'pre-wrap' }}>{m.text}</p>{m.price && <b className="num">{rupee(m.price)}</b>}</div></div>)}
    {!closed && <form className="stack-s" onSubmit={send}><textarea className="input" rows={2} value={text} onChange={(e) => setText(e.target.value)} placeholder="Write a message" aria-label="Your answer" /><div className="row">{price && <input className="input" style={{ width: 140 }} inputMode="decimal" value={rs} onChange={(e) => setRs(e.target.value)} placeholder="Price ₹ (optional)" aria-label="Your price" />}<button className="btn sm" disabled={busy || !text.trim()}>Send</button></div></form>}</div>;
}
