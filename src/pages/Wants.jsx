// “Ask all shops”: a customer describes a part that is not listed, the shops answer with a price, and the answer can be bought.
import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useStore } from '../context/Store.jsx';
import { CATEGORIES, categoryOf, PART_MAKERS } from '../data/categories.js';
import { PART_TYPES, partTypeByName } from '../data/partTypes.js';
import { inr, productPath } from '../services/catalogue.js';
import { canBuy, plain, vehicleDetail, vehicleName, withId } from '../services/fitment.js';
import { HEAD } from '../services/head.js';
import { KIND, kindOf } from '../services/prices.js';
import { load, save } from '../services/storage.js';
import { dateText, plural } from '../services/text.js';
import { byDate } from '../components/ProductCard.jsx';
import OrderPhoto from '../components/OrderPhoto.jsx';
import { Dialog, Empty, Field, isPhone, isPin, Loading, need, Note, priceOk, Stored, useForm, useSeo } from '../components/ui.jsx';
import { NeedAccount } from './Account.jsx';

const NoServer = () => <Note>This copy of the site has no server, so it cannot reach any shop. Use sparefixer.com for this.</Note>;

export function AskPart() {
  const { online, ready, account, setDialog } = useStore();
  useSeo(...HEAD['request-part']);
  return <div className="wrap page stack" style={{ maxWidth: 820 }}><div><h1>Ask all shops for a part</h1><p className="soft measure">Cannot find it here? Describe it once. Every shop on Sparefixer sees your request and can answer with its price. You decide if you buy.</p></div>
    {!ready ? <Loading /> : !online ? <NoServer /> : !account ? <Empty title="Sign in first" action="Sign in" onClick={() => setDialog({ name: 'login' })}>The answers of the shops come to your account, and nobody else sees them.</Empty> : <AskForm key={account.id} />}</div>;
}
function AskForm() {
  const { account, vehicle, setDialog, data, askShops } = useStore(), [q] = useSearchParams(), nav = useNavigate(), home = data.addresses.find((a) => a.isDefault);
  const [other, setOther] = useState(false), [photo, setPhoto] = useState(''), [problem, setProblem] = useState(''), [busy, setBusy] = useState(false);
  const form = useForm({ part: q.get('part') || '', partNo: q.get('no') || '', car: '', qty: '1', city: home?.city || '', pin: home?.pin || load('pin', ''), note: '', phone: account.phone || '' }, { part: need('the name of the part'), car: (v) => (other && v.trim().length < 4 ? 'Write the make, the model and the year' : ''), qty: (v) => (Number.isInteger(+v) && +v > 0 && +v < 100 ? '' : 'Enter a number from 1 to 99'), city: need('your town'), pin: isPin, phone: isPhone });
  const send = async (e) => {
    e.preventDefault(); const good = form.check(), car = other || vehicle; setProblem(car ? '' : 'Choose the vehicle this part is for.'); if (!good || !car) return;
    setBusy(true); save('pin', form.values.pin);
    try { await askShops('', { ...form.values, qty: +form.values.qty, photo, vehicle: other ? null : plain(vehicle) }); nav('/account/requests?sent=1'); } catch (err) { setProblem(err.message); setBusy(false); }
  };
  return <form className="stack" onSubmit={send} noValidate>
    <section className="sheet stack-s"><h2>Your vehicle</h2>{other ? <Field label="Make, model and year" name="car" form={form} placeholder="Tata LPT 1613, 2015, diesel" /> : vehicle ? <p><b>{vehicleName(vehicle)}</b><br /><span className="small soft">{vehicleDetail(vehicle)}</span></p> : <p className="soft">Shops need it to find the right number.</p>}
      <div className="row">{!other && <button type="button" className={`btn sm ${vehicle ? 'line' : ''}`} onClick={() => setDialog({ name: 'vehicle', then: () => setProblem('') })}>{vehicle ? 'Change vehicle' : 'Choose your vehicle'}</button>}<button type="button" className="link small" onClick={() => setOther(!other)}>{other ? 'Choose it from the list' : 'My vehicle is not in the list'}</button></div></section>
    <section className="sheet form"><h2>The part</h2><div className="cols"><Field label="Name of the part" name="part" form={form} list="kinds" placeholder="Rocker arm" /><Field label="Part number (optional)" name="partNo" form={form} autoCapitalize="characters" hint="It is printed on the old part or its box." /><Field label="Quantity" name="qty" form={form} inputMode="numeric" /></div><datalist id="kinds">{PART_TYPES.map((t) => <option key={t.id} value={t.name} />)}</datalist>
      <OrderPhoto kind="part" label="Photo of the old part (optional)" hint="A clear photo of the part and its number gets the quickest answer." value={photo} onChange={setPhoto} /><Field label="Anything else (optional)" name="note" as="textarea" form={form} maxLength={500} placeholder="Front left side, for the model with ABS" /></section>
    <section className="sheet form"><h2>Where you are</h2><div className="cols"><Field label="Town or city" name="city" form={form} autoComplete="address-level2" /><Field label="PIN code" name="pin" form={form} inputMode="numeric" maxLength={6} autoComplete="postal-code" /><Field label="Mobile number" name="phone" type="tel" form={form} autoComplete="tel" hint="Only Sparefixer sees it, not the shops." /></div></section>
    {problem && <Note kind="bad">{problem}</Note>}<button className="btn" style={{ justifySelf: 'start' }} disabled={busy}>{busy ? 'Sending' : 'Ask all shops'}</button></form>;
}

const STATE = { open: ['warn', 'Waiting for an answer'], answered: ['ok', 'Answered'], closed: ['', 'Closed'] };
// What was asked for: the same lines for the customer, a shop and the admin.
function Asked({ w }) {
  const [big, setBig] = useState(false), v = w.vehicle;
  return <div className="row" style={{ alignItems: 'start', flexWrap: 'nowrap' }}>{w.photo && <button type="button" className="photo" style={{ width: 88, height: 88, flex: 'none' }} aria-label="Enlarge the photo" onClick={() => setBig(true)}><Stored id={w.photo} alt="The old part" /></button>}
    <div style={{ minWidth: 0 }}><h2 className="h3">{w.part}{w.qty > 1 && `, ${plural(w.qty, 'piece')}`}</h2><p>{v ? <>{vehicleName(v)}{vehicleDetail(v) && <span className="soft">, {vehicleDetail(v)}</span>}</> : w.car}</p>{w.partNo && <p className="code">{w.partNo}</p>}{w.note && <p className="soft" style={{ overflowWrap: 'anywhere' }}>{w.note}</p>}<p className="small faint">{w.city} {w.pin}, {dateText(w.at)}</p></div>
    {big && <Dialog title={w.part} onClose={() => setBig(false)}><Stored id={w.photo} alt="The old part" /></Dialog>}</div>;
}

export function MyRequests() {
  const { wants, online, askShops, pickVehicle, productById, toast } = useStore(), [q] = useSearchParams(), nav = useNavigate();
  useSeo('My part requests', '', { index: false });
  const see = (w, p) => { if (w.vehicle) pickVehicle(withId(w.vehicle)); nav(productPath(p)); };
  return <NeedAccount><div className="stack"><div className="between"><h1>My part requests</h1><Link className="btn" to="/request-part">Ask for a part</Link></div>
    {!online && <NoServer />}{q.get('sent') && <Note kind="ok"><b>Your request is with the shops.</b> We tell you under Notifications when one answers.</Note>}
    {wants.map((w) => { const [look, name] = STATE[w.status]; return <section key={w.id} className="sheet stack-s"><div className="between" style={{ alignItems: 'start' }}><Asked w={w} /><span className={`tag ${look}`}>{name}</span></div>
      {w.answers.length > 0 && <div className="rows">{[...w.answers].sort((a, b) => a.price - b.price).map((a) => { const p = productById.get(a.productId), now = p && canBuy(p) ? p.price : null; return <div key={a.id} className="between" style={{ paddingBlock: 12 }}><div><b>{a.shop}</b>, {a.city}<p>{a.brand} <span className="code">{a.partNo}</span> <span className="tag">{kindOf(a)}</span></p>{a.note && <p className="soft">{a.note}</p>}<p className="small soft">{a.days != null && `Delivery by ${byDate(a.days)}. `}Answered {dateText(a.at)}</p></div>
        <div className="row"><b className="num" style={{ fontSize: 20 }}>{inr(now ?? a.price)}</b>{now && w.vehicle ? <button className="btn sm" onClick={() => see(w, p)}>View and buy</button> : now ? <a className="btn sm" href={`tel:${a.phone}`}>Call shop</a> : <span className="tag">Not on sale any more</span>}</div></div>; })}</div>}
      {w.status !== 'closed' && <button className="link small" style={{ justifySelf: 'start' }} onClick={() => askShops(w.id + '/close').then(() => toast('Request closed'), () => {})}>I do not need it any more</button>}</section>; })}
    {online && !wants.length && <Empty title="No requests yet" action="Ask for a part" to="/request-part">When a part is not on Sparefixer, ask all shops at once. Their answers appear here.</Empty>}</div></NeedAccount>;
}

// For a shop and for the admin, who also sees who asks. `shops` are those that can answer.
export function Requests({ shops }) {
  const { wants, online, account, askShops, toast } = useStore(), [show, setShow] = useState('open'), [edit, setEdit] = useState(null), boss = account.role === 'admin';
  if (!online) return <NoServer />;
  const open = wants.filter((w) => (boss ? w.status === 'open' : w.status !== 'closed' && !w.answers.length)), list = show === 'open' ? open : wants.filter((w) => !open.includes(w));
  return <><p className="soft measure">{boss ? 'Parts that customers did not find. Every shop with an account sees them and can answer.' : 'Customers ask for these parts. Answer with your price, and the part goes on sale at your shop for that vehicle.'}</p>
    <div className="chips" role="group" aria-label="Show">{[['open', `Waiting (${open.length})`], ['done', `Answered or closed (${wants.length - open.length})`]].map(([k, name]) => <button key={k} className="chip" aria-pressed={show === k} onClick={() => setShow(k)}>{name}</button>)}</div>
    {list.map((w) => <section key={w.id} className="sheet stack-s"><div className="between" style={{ alignItems: 'start' }}><Asked w={w} /><span className={`tag ${STATE[w.status][0]}`}>{STATE[w.status][1]}</span></div>{w.phone && <p>{w.name}, <a className="link" href={`tel:${w.phone}`}>{w.phone}</a></p>}
      {w.answers.map((a) => <p key={a.id} className="small soft">{a.shop}: {a.brand} <span className="code">{a.partNo}</span>, {inr(a.price)}, {dateText(a.at)}</p>)}
      {w.status !== 'closed' && <div className="row">{shops.length > 0 && <button className="btn sm" onClick={() => setEdit(w)}>{w.answers.length && !boss ? 'Change my answer' : 'Answer with a price'}</button>}{boss && <button className="btn line sm" onClick={() => askShops(w.id + '/close').then(() => toast('Request closed'), () => {})}>Close request</button>}</div>}</section>)}
    {!list.length && <Empty title={show === 'open' ? 'Nothing is waiting' : 'Nothing here yet'}>{show === 'open' ? 'New requests appear here, and you get a notification.' : 'Requests you have answered appear here.'}</Empty>}
    {edit && <Dialog title={`Your price for ${edit.part}`} onClose={() => setEdit(null)}><AnswerForm w={edit} shops={shops} onDone={() => setEdit(null)} /></Dialog>}</>;
}
function AnswerForm({ w, shops, onDone }) {
  const { askShops, toast } = useStore(), t = partTypeByName(w.part), had = w.answers.find((a) => shops.some((s) => s.id === a.shopId)), [busy, setBusy] = useState(false), [problem, setProblem] = useState('');
  const form = useForm({ shopId: had?.shopId || shops[0].id, name: w.part, brand: had?.brand || '', partNo: had?.partNo || w.partNo, kind: had?.kind || 'Aftermarket', cat: t?.cat || 'brakes', sub: t?.name || '', price: had?.price ?? '', mrp: '', stock: String(w.qty), days: had?.days ?? '', note: had?.note || '' }, { brand: need('the maker'), partNo: need('the number printed on the box'), price: (v) => priceOk(v) || need('your price')(v), mrp: priceOk, stock: (v) => (Number.isInteger(+v) && +v > 0 ? '' : 'Enter how many pieces you have'), days: (v) => (v === '' || (Number.isInteger(+v) && +v >= 0 && +v <= 60) ? '' : 'Enter whole days, or leave it empty') });
  const send = async (e) => { e.preventDefault(); if (!form.check()) return; setBusy(true); setProblem(''); try { await askShops(w.id + '/answer', { ...form.values, price: +form.values.price, mrp: +form.values.mrp || null, stock: +form.values.stock }, true); toast('Your price is with the customer'); onDone(); } catch (err) { setProblem(err.message); setBusy(false); } };
  return <form className="form" onSubmit={send} noValidate><p className="soft">For {w.vehicle ? vehicleName(w.vehicle) : w.car}. Answer only for a part that you have and that fits.</p>
    {shops.length > 1 && <Field label="Shop" name="shopId" as="select" form={form}>{shops.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</Field>}
    <div className="cols"><Field label="Maker" name="brand" form={form} list="makers" /><Field label="Part number" name="partNo" form={form} /></div><datalist id="makers">{PART_MAKERS.map((m) => <option key={m} value={m} />)}</datalist>
    <Field label="Genuine or aftermarket" name="kind" as="select" form={form}>{Object.entries(KIND).map(([k, name]) => <option key={k} value={k}>{name}</option>)}</Field>
    {!t && <div className="cols"><Field label="Category" name="cat" as="select" form={form} onChange={(e) => form.setValues((s) => ({ ...s, cat: e.target.value, sub: '' }))}>{CATEGORIES.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Field><Field label="Part type" name="sub" as="select" form={form}><option value="">Choose</option>{categoryOf(form.values.cat).subs.map(([s]) => <option key={s}>{s}</option>)}</Field></div>}
    <div className="cols"><Field label="Selling price (₹)" name="price" form={form} inputMode="decimal" /><Field label="MRP on the box (₹)" name="mrp" form={form} inputMode="decimal" /><Field label="Quantity in stock" name="stock" form={form} inputMode="numeric" /><Field label="Delivery takes (days)" name="days" form={form} inputMode="numeric" /></div><Field label="Note for the customer (optional)" name="note" form={form} maxLength={300} />
    {problem && <Note kind="bad">{problem}</Note>}<button className="btn" disabled={busy}>{busy ? 'Sending' : 'Send my price'}</button></form>;
}
