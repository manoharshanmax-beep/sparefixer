// Price lists that a shop or supplier keeps on the internet, where every price came from, and the outside price services.
import { useCallback, useState } from 'react';
import { useStore } from '../context/Store.jsx';
import { inr, useData } from '../services/catalogue.js';
import { api, newId } from '../services/storage.js';
import { plural } from '../services/text.js';
import { Confirm, Dialog, Empty, Field, Loading, need, Note, useForm } from '../components/ui.jsx';

const when = (t) => (t ? new Date(t).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' }) : 'Never');
// How a list is doing, from its last tries.
export function health(f, now = Date.now()) {
  if (!f.on) return f.fails >= 10 ? ['bad', 'Stopped after 10 errors'] : ['', 'Off'];
  if (f.fails) return ['bad', plural(f.fails, 'error') + ' in a row'];
  if (!f.okAt) return ['warn', 'Not read yet'];
  return now - f.okAt > (f.every + 2) * 36e5 ? ['warn', 'Late'] : ['ok', 'Working'];
}
const said = (r) => (r.error ? r.error : r.unchanged ? `Nothing changed at the supplier. ${plural(r.same, 'price')} confirmed` : [`${r.changed} changed`, `${r.same} the same`, r.unknown > 0 && `${r.unknown} not sold at this shop`, r.bad > 0 && `${r.bad} not taken over`].filter(Boolean).join(', '));

export function Feeds({ shops }) {
  const { toast, refresh, account } = useStore(), { data, error, retry } = useData(useCallback(() => api('GET', 'feeds'), [])), [edit, setEdit] = useState(null), [look, setLook] = useState(null), [ask, setAsk] = useState(null), [busy, setBusy] = useState('');
  if (error) return <Note kind="bad">{error.message}</Note>;
  if (!data) return <Loading />;
  const read = async (f) => { setBusy(f.id); try { const r = await api('POST', `feeds/${f.id}/run`); toast(said(r.feed.runs[0])); await refresh(true); } catch (e) { toast(e.message); } setBusy(''); retry(); }, now = look && data.feeds.find((f) => f.id === look);
  return <section className="stack"><div className="between"><h2>Price lists on the internet</h2>{shops.length > 0 && <button className="btn sm" onClick={() => setEdit({})}>Add a price list</button>}</div>
    <p className="soft measure">A CSV or JSON file with part number, maker, price, MRP and stock, at a fixed address. A Google Sheet published as CSV works too. We read it every 6, 12 or 24 hours and update the parts this shop already sells. A price that doubled or halved is not taken over: you check it first.</p>
    {data.feeds.length ? <div className="sheet rows" style={{ paddingBlock: 4 }}>{data.feeds.map((f) => { const [kind, name] = health(f), shop = shops.find((s) => s.id === f.shopId), last = f.runs[0]; return <div key={f.id} className="between" style={{ paddingBlock: 14 }}><div style={{ minWidth: 0 }}><b>{f.name}</b> <span className={`tag ${kind}`}>{name}</span><p className="small soft">{shop?.name}, every {f.every} hours{f.next && `, next ${when(f.next)}`}</p><p className="small soft">Last good read: {when(f.okAt)}{last && `. ${said(last)}`}</p></div>
      <div className="row"><button className="btn sm" disabled={!!busy} onClick={() => read(f)}>{busy === f.id ? 'Reading' : 'Read now'}</button><button className="link small" onClick={() => setLook(f.id)}>Log</button><button className="link small" onClick={() => setEdit(f)}>Edit</button><button className="link small" onClick={() => setAsk(f)}>Delete</button></div></div>; })}</div> : <Empty title="No price list yet">Without one, prices and stock are typed in by hand or uploaded as a file.</Empty>}
    {edit && <Dialog title={edit.id ? 'Edit price list' : 'Add a price list'} onClose={() => setEdit(null)}><FeedForm f={edit} shops={shops} boss={account.role === 'admin'} onDone={() => { setEdit(null); retry(); }} /></Dialog>}
    {now && <Dialog title={`Log of ${now.name}`} onClose={() => setLook(null)}><div className="rows">{now.runs.map((r) => <div key={r.at} style={{ paddingBlock: 10 }}><b>{when(r.at)}</b> <span className="small faint">{r.by === 'timer' ? 'by itself' : r.by}, {(r.ms / 1000).toFixed(1)} s</span><p className={r.error ? 'err' : ''}>{said(r)}</p>{r.strange?.map((x) => <p key={x.partNo + x.says} className="small"><span className="code">{x.partNo}</span>: {x.why}{x.says != null && `, the list says ${inr(x.says)}`}{x.was != null && `, your price is ${inr(x.was)}`}</p>)}{r.names?.length > 0 && <p className="small faint">Not sold at this shop: {r.names.join(', ')}{r.unknown > r.names.length && ` and ${r.unknown - r.names.length} more`}</p>}</div>)}{!now.runs.length && <p className="soft">Not read yet.</p>}</div></Dialog>}
    {ask && <Confirm title={`Delete ${ask.name}?`} text="The prices and stock it has set stay as they are, and nobody updates them any more." action="Delete price list" onClose={() => setAsk(null)} onYes={() => api('DELETE', 'feeds/' + ask.id).then(() => { toast('Price list deleted'); retry(); }, (e) => toast(e.message))} />}</section>;
}
function FeedForm({ f, shops, boss, onDone }) {
  const [busy, setBusy] = useState(false), [problem, setProblem] = useState(''), form = useForm({ name: f.name || '', shopId: f.shopId || shops[0].id, url: f.url || '', every: String(f.every || 24), on: f.id ? !!f.on : true }, { name: need('a name'), url: (v) => (/^https:\/\/\S+\.\S+/.test(v.trim()) ? '' : 'Enter the full address, starting with https://') });
  const send = async (e) => { e.preventDefault(); if (!form.check()) return; setBusy(true); setProblem(''); const v = form.values; try { await api('PUT', 'feeds/' + (f.id || newId('feed')), { ...v, every: +v.every }); onDone(); } catch (err) { setProblem(err.message); setBusy(false); } };
  return <form className="form" onSubmit={send} noValidate><Field label="Name" name="name" form={form} placeholder="Main supplier" />{shops.length > 1 && <Field label="Shop" name="shopId" as="select" form={form}>{shops.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</Field>}<Field label="Address of the list" name="url" type="url" form={form} placeholder="https://" hint="Only use a list you are allowed to use." /><Field label="Read it" name="every" as="select" form={form}>{[6, 12, 24].map((h) => <option key={h} value={h}>Every {h} hours</option>)}</Field>
    <label className="check"><input type="checkbox" checked={form.values.on} onChange={(e) => form.set('on', e.target.checked)} />Read it by itself</label>
    {f.id && boss && <Note kind={f.keySet ? 'ok' : ''}>{f.keySet ? 'A key for this list is set in Cloudflare and is sent along.' : <>If the supplier gave you a key, save it in Cloudflare as a secret named <span className="code">{f.key}</span>. It is never shown here.</>}</Note>}
    {problem && <Note kind="bad">{problem}</Note>}<button className="btn" disabled={busy}>{busy ? 'Saving' : 'Save price list'}</button></form>;
}

// The newest price changes. The admin sees every shop, a shop only its own.
export function PriceChanges() {
  const { data, error } = useData(useCallback(() => api('GET', 'prices'), []));
  if (error) return <Note kind="bad">{error.message}</Note>;
  if (!data) return <Loading />;
  return <section className="stack"><h2>Price changes</h2>{data.changes.length ? <div className="sheet scroll-x" style={{ padding: 8, maxHeight: 520, overflow: 'auto' }}><table className="table"><thead><tr><th>When</th><th>Part</th><th>Before</th><th>Now</th><th>From</th></tr></thead><tbody>{data.changes.map((c, i) => <tr key={c.id + c.at + i}><td className="num">{when(c.at)}</td><td>{c.name}<br /><span className="code small">{c.partNo}</span></td><td className="num">{c.was ? inr(c.was) : 'None'}</td><td className="num">{c.price ? inr(c.price) : 'Removed'}</td><td>{c.by === 'shop' ? 'Typed in' : 'Price list'}</td></tr>)}</tbody></table></div> : <p className="soft">No price has changed yet.</p>}</section>;
}
export function PriceHistory({ id }) {
  const { data } = useData(useCallback(() => api('GET', 'prices/' + id), [id]));
  return data?.list.length > 0 && <div className="sheet stack-s"><h2>Price history</h2><div className="rows">{[...data.list].reverse().map((x) => <p key={x.at} className="between" style={{ paddingBlock: 8 }}><span>{when(x.at)}, {x.by === 'shop' ? 'typed in' : 'price list'}</span><b className="num">{x.price ? inr(x.price) : 'Removed'}</b></p>)}</div></div>;
}

// Services that sell part and price data in India. What is not connected says so, and why.
const SERVICES = [
  ['Autorox', 'https://autorox.ai/developers-api', 'Part numbers, prices and fitment for passenger cars. Access only after you ask them for a demo and sign up. Their technical papers are not public, so nothing can be connected before that.'],
  ['TecAlliance (TecDoc)', 'https://www.tecalliance.net', 'Part numbers and fitment of about 100 makers in India, without selling prices. Needs a paid licence, their office is in Chennai.'],
  ['boodmo', 'https://boodmo.com', 'No public service for other websites, and their terms do not allow copying. Not used.'],
];
export function Suppliers() {
  const { online, shops } = useStore();
  if (!online) return <Note>This copy of the site has no server, so nothing can be connected.</Note>;
  return <><Feeds shops={shops} /><Services /><PriceChanges /></>;
}
function Services() {
  const { data, error, retry } = useData(useCallback(() => api('GET', 'market'), [])), [r, setR] = useState(null), [busy, setBusy] = useState(false), form = useForm({ partNo: '', brand: '' }, { partNo: need('a part number') }), isr = data?.isr;
  const send = async (e) => { e.preventDefault(); if (!form.check()) return; setBusy(true); setR(null); try { setR(await api('GET', `market/${encodeURIComponent(form.values.partNo.trim())}${form.values.brand.trim() ? '?brand=' + encodeURIComponent(form.values.brand.trim()) : ''}`)); } catch (err) { setR({ error: err.message }); } setBusy(false); retry(); };
  return <section className="stack"><h2>Price services</h2>{error && <Note kind="bad">{error.message}</Note>}<div className="sheet rows" style={{ paddingBlock: 4 }}>
    <div className="stack-s" style={{ paddingBlock: 14 }}><p><a className="link" href="https://indiaskuregister.com" target="_blank" rel="noopener noreferrer">India SKU Register</a> {isr && <span className={`tag ${isr.error ? 'bad' : isr.okAt ? 'ok' : 'warn'}`}>{!isr.set ? 'Waiting for your key' : isr.error ? 'Last try failed' : isr.okAt ? 'Working' : 'Key set, not tried yet'}</span>}</p>
      <p className="soft measure">Shows what other sellers in India ask for a part number, to help you set your own price. About ₹0.50 for each answer. Get a key there and save it in Cloudflare as the secret <span className="code">ISR_API_KEY</span>.</p>{isr?.set && <p className="small soft">{plural(isr.calls, 'question')} so far. Last answer: {when(isr.okAt)}{isr.error && `. Last error: ${isr.error}, ${when(isr.failAt)}`}</p>}
      {isr?.set && <form className="row" style={{ alignItems: 'end' }} onSubmit={send} noValidate><Field label="Part number" name="partNo" form={form} /><Field label="Maker (optional)" name="brand" form={form} /><button className="btn" disabled={busy}>{busy ? 'Asking' : 'Look up'}</button></form>}
      {r?.error ? <Note kind="bad">{r.error}</Note> : r && <div className="stack-s"><p className="small soft">Answer from India SKU Register, {when(r.at)}. Prices are as they found them and can be old. Nothing is copied to your shop.</p>{r.data ? <pre className="small scroll-x" style={{ maxHeight: 360, overflow: 'auto', margin: 0 }}>{JSON.stringify(r.data, null, 2)}</pre> : <p>They do not know this number.</p>}</div>}</div>
    {SERVICES.map(([name, url, text]) => <div key={name} className="stack-s" style={{ paddingBlock: 14 }}><p><a className="link" href={url} target="_blank" rel="noopener noreferrer">{name}</a> <span className="tag">Not connected</span></p><p className="soft measure">{text}</p></div>)}</div></section>;
}
