import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useStore } from '../context/Store.jsx';
import { canStop, isGone, labelOf, linesOf, nextSteps, orderShops, READY, returnState, stateOf, sumOf } from '../services/orders.js';
import { inr } from '../services/catalogue.js';
import { dateText } from '../services/text.js';
import { owed, rupee, Status, Table, Tell, when } from '../live/parts.jsx';
import { AddressLines } from './AddressForm.jsx';
import { vehicleDetail } from '../services/fitment.js';
import { Dialog, Empty, Field, Stored, useForm } from './ui.jsx';

const TONE = { Delivered: 'delivered', Cancelled: 'cancelled', Declined: 'cancelled', Placed: 'placed' }, BACK = { pending: 'being prepared', processing: 'on its way', processed: 'paid back', failed: 'did not go through' };
export const openReturns = (o) => (o.returns || []).filter((r) => ['requested', 'approved', 'received'].includes(returnState(o, r)));
// One order for the people who handle it: the admin sees all of it, a shop its own parts. Each shop moves its own part along.
export default function OrderWork({ o, shops = orderShops(o) }) {
  const { account, paidBack } = useStore(), [hand, setHand] = useState(null), sum = shops.length < orderShops(o).length ? sumOf(shops.flatMap((id) => linesOf(o, id))) : o.total;
  return <><div className="between"><span><b className="code">{o.id}</b> <span className="small soft">{when(o.at)}, {o.customer}</span></span><b className="num">{owed(sum, shops.flatMap((id) => linesOf(o, id)).filter((l) => !l.price).length)}</b></div>
    {!isGone(o.status) && <AddressLines a={o.address} go />}{o.note && <p className="small">Note: {o.note}</p>}{o.supplier && <p className="small">Comes from: {o.supplier}</p>}
    <p className="small soft">{o.payment === 'cod' ? 'Cash on delivery' : 'Paid online'}{o.unproven && ['Placed', 'Confirmed'].includes(o.status) && <>. <b>The customer’s number was not checked by SMS, so call before you send anything.</b></>}</p>
    {shops.map((id) => <Part key={id} o={o} id={id} name={orderShops(o).length > 1} />)}
    {(o.returns || []).filter((r) => shops.includes(r.shopId)).map((r) => <Back key={r.id} o={o} r={r} />)}
    {o.refunds?.map((r) => <p key={r.id} className="small">Refund of {rupee(r.amount)}{r.why && ` (${r.why})`}: {BACK[r.status]}{r.reference && `, ${r.reference}`}{r.status === 'failed' && account.role === 'admin' && <>. <button className="link" onClick={() => setHand(r)}>I paid it back another way</button></>}</p>)}
    {hand && <Tell title={`Paid back ${rupee(hand.amount)}?`} text="Razorpay could not return this money. Pay it back yourself first, for example by UPI, and write the reference here. The customer sees it." label="Reference" as="input" action="Mark as paid back" onClose={() => setHand(null)} onSend={(v) => paidBack(o, hand.id, v)} />}</>;
}
// What a step is called on its button.
const DO = { Confirmed: 'Accept order', Packed: 'Ready for dispatch', Shipped: 'Send by courier', [READY]: 'Ready for pickup' }, does = (step, pickup) => (pickup ? { Packed: 'Packed', Delivered: 'Picked up' }[step] : '') || DO[step] || step;
const FIT = { confirmed: 'The maker names this exact version', check: 'The customer matched the number with the old part', number: 'The part number still has to be matched for this vehicle', universal: 'Fits every vehicle' };
function Part({ o, id, name }) {
  const { moveOrder } = useStore(), at = stateOf(o, id), steps = nextSteps(o, id), fresh = at === 'Placed', lines = linesOf(o, id), pickup = lines[0].method === 'pickup', sent = o.sent?.[id], [day, setDay] = useState(o.expected?.[id] || ''), [busy, setBusy] = useState(false), [ship, setShip] = useState(false), [price, setPrice] = useState(false), open = lines.some((l) => !l.price);
  const go = async (step, how) => { setBusy(true); try { await moveOrder(o, step, { shop: id, ...(fresh && day && { day }), ...how }); return true; } catch { return false; /* the store has shown why */ } finally { setBusy(false); } };
  const press = (step) => (step === 'Shipped' ? setShip(true) : open ? setPrice(true) : go(step));
  return <div className="stack-s">{name && <b>{lines[0].shop}</b>}
    <div className="rows">{lines.map((l, i) => <div key={i} className="stack-s" style={{ paddingBlock: 10 }}><div className="between"><span>{l.qty} × {l.name} <span className="code soft">{l.partNo}</span><br /><span className="small soft">{l.brand}. {l.shop}</span></span><span className="num">{l.price ? inr(l.price * l.qty) : <span className="small soft">{l.mrp ? `Printed MRP ${inr(l.mrp)}` : 'No price yet'}</span>}</span></div>
      <p className="small"><b>{l.vehicle}</b>{l.car && vehicleDetail(l.car) && `, ${vehicleDetail(l.car)}`}{FIT[l.fit] && <span className="soft">. {FIT[l.fit]}</span>}</p><Photos l={l} /></div>)}</div>
    <div className="row"><Status is={TONE[at] || 'shipped'}>{labelOf(at, lines[0].method)}</Status>{pickup && <span className="tag">The customer picks it up</span>}{isGone(at) ? <span className="small">{o.reasons?.[id] || o.reason}</span> : o.expected?.[id] && !pickup && !fresh && at !== 'Delivered' && <span className="small soft">Expected by {dateText(o.expected[id])}</span>}{sent && <span className="small soft">Sent with {sent.courier}{sent.no && `, ${sent.no}`}</span>}</div>
    {!pickup && canStop(at) && <Rider o={o} id={id} />}
    {canStop(at) && <div className="row" style={{ alignItems: 'end' }}>{fresh && !pickup && <label className="field" style={{ maxWidth: 190 }}><span>Delivery date (optional)</span><input type="date" value={day} min={new Date().toISOString().slice(0, 10)} onChange={(e) => setDay(e.target.value)} /></label>}{steps.map((step, i) => <button key={step} className={`btn sm ${i ? 'line' : ''}`} disabled={busy} onClick={() => press(step)}>{open && fresh ? 'Set price and accept' : does(step, pickup)}</button>)}
      {fresh && <button className="btn line sm" disabled={busy} onClick={() => go('Declined')}>Decline order</button>}<button className="btn bad sm" disabled={busy} onClick={() => go('Cancelled')}>Cancel order</button></div>}
    {fresh && open && <p className="small soft measure">No shop has listed this on the site. Ask a shop for its price, call the customer, then accept.</p>}
    {price && <Prices lines={o.lines} mine={lines} onClose={() => setPrice(false)} onSend={(how) => go(steps[0], how)} />}
    {ship && <Ship onClose={() => setShip(false)} onSend={(how) => go('Shipped', how)} />}</div>;
}
// The customer's vehicle and the old part, to compare with before anything is sent.
function Photos({ l }) {
  const [big, setBig] = useState(null), list = l.photos ? [[l.photos.vehicle, 'Vehicle'], [l.photos.part, 'Old part']] : [];
  return list.length > 0 && <div className="row-s">{list.map(([id, label]) => <button key={id} type="button" className="shot-btn" onClick={() => setBig([id, label])}><span className="photo"><Stored id={id} alt="" /></span><span className="small">{label}</span></button>)}{big && <Dialog className="wide" title={`${big[1]}: ${l.vehicle}`} onClose={() => setBig(null)}><div className="shot-big"><Stored id={big[0]} alt={big[1]} /></div></Dialog>}</div>;
}
// Only the admin has the list of delivery boys.
function Rider({ o, id }) {
  const { account, riders, giveOrder } = useStore(), now = o.riders?.[id], [busy, setBusy] = useState(false);
  if (account.role !== 'admin') return null;
  const free = riders.filter((r) => !r.hidden && (r.available || r.id === now?.id)), pick = async (e) => { setBusy(true); try { await giveOrder(o, free.find((r) => r.id === e.target.value) || null, id); } catch { /* the store has shown why */ } setBusy(false); };
  return free.length || now ? <label className="field" style={{ maxWidth: 320 }}><span>Delivery boy</span><select value={now?.id || ''} disabled={busy} onChange={pick}><option value="">Nobody yet</option>{now && !free.some((r) => r.id === now.id) && <option value={now.id}>{now.name}</option>}{free.map((r) => <option key={r.id} value={r.id}>{r.name}{r.areas && `, ${r.areas}`}</option>)}</select></label>
    : <p className="small soft"><Link className="link" to="/admin/riders">Add a delivery boy</Link> to assign this delivery.</p>;
}
// An order for parts that no shop has listed. The key of a price is the place of its line in the order.
function Prices({ lines, mine, onSend, onClose }) {
  const rows = lines.map((l, i) => [i, l]).filter(([, l]) => mine.includes(l) && !l.price), form = useForm({ supplier: '', ...Object.fromEntries(rows.map(([i]) => ['p' + i, ''])) }, Object.fromEntries(rows.map(([i]) => ['p' + i, (v) => (+v > 0 && +v < 1e7 ? '' : 'Enter the price')]))), [busy, setBusy] = useState(false);
  const send = async (e) => { e.preventDefault(); if (!form.check()) return; setBusy(true); if (await onSend({ prices: Object.fromEntries(rows.map(([i]) => [i, +form.values['p' + i]])), supplier: form.values.supplier })) onClose(); else setBusy(false); };
  return <Dialog title="Set the price" onClose={onClose}><form className="form" noValidate onSubmit={send}><p className="soft">The customer gets a message with this price and the total, and can still cancel. So agree it by phone first.</p>
    {rows.map(([i, l]) => <Field key={i} label={`Price of one ${l.name} (₹)`} name={'p' + i} inputMode="decimal" form={form} hint={`${l.brand} ${l.partNo}, quantity ${l.qty}${l.mrp ? `. Printed MRP ${inr(l.mrp)}` : ''}`} />)}
    <Field label="Shop you get it from (optional)" name="supplier" form={form} hint="Only you see this." /><button className="btn" disabled={busy}>Accept order</button></form></Dialog>;
}
// Who carries it. The customer sees this on the tracking page.
function Ship({ onSend, onClose }) {
  const form = useForm({ courier: '', trackingNo: '', trackingUrl: '' }, { courier: (v, a) => (!v.trim() && (a.trackingNo.trim() || a.trackingUrl.trim()) ? 'Enter the courier' : ''), trackingUrl: (v) => (!v.trim() || /^https?:\/\/\S+$/.test(v.trim()) ? '' : 'The link has to start with https://') }), [busy, setBusy] = useState(false);
  return <Dialog title="How are you sending it?" onClose={onClose}><form className="form" noValidate onSubmit={async (e) => { e.preventDefault(); if (!form.check()) return; setBusy(true); if (await onSend(form.values)) onClose(); else setBusy(false); }}><p className="soft">The customer follows the parcel with this. Leave it empty when you bring the parts yourself.</p>
    <Field label="Courier (optional)" name="courier" form={form} placeholder="DTDC, India Post, Professional" /><Field label="Tracking number (optional)" name="trackingNo" form={form} /><Field label="Tracking link (optional)" name="trackingUrl" type="url" form={form} placeholder="https://" /><button className="btn" disabled={busy}>Mark shipped</button></form></Dialog>;
}
// One return: accept or refuse it, take the part back, then pay back or send another one.
function Back({ o, r }) {
  const { answerReturn } = useStore(), at = returnState(o, r), [ask, setAsk] = useState(''), [again, setAgain] = useState(true), [busy, setBusy] = useState(false), refund = r.want === 'refund';
  const send = (status, more) => answerReturn(o, r.id, { status, ...more }), go = async (...x) => { setBusy(true); try { await send(...x); } catch { /* the store has shown why */ } setBusy(false); };
  return <div className="note"><div className="stack-s" style={{ flex: 1 }}><p><b>{refund ? 'Return' : 'Replacement'}: {r.qty} × {r.name}</b> <span className="code soft">{r.partNo}</span>, {rupee(r.amount)} <Status is={at} /></p><p className="small">{r.reason}.{r.details && ` “${r.details}”`}{r.note && <><br />You wrote: {r.note}</>}</p>
    {at === 'requested' && <div className="row"><button className="btn sm" onClick={() => setAsk('approved')}>Accept return</button><button className="btn line sm" onClick={() => setAsk('rejected')}>Refuse</button></div>}
    {at === 'approved' && <div className="row"><button className="btn sm" disabled={busy} onClick={() => go('received', { again })}>I have the part back</button><label className="check small"><input type="checkbox" checked={again} onChange={(e) => setAgain(e.target.checked)} />It can be sold again</label></div>}
    {at === 'received' && !r.refund && <div className="row">{!refund && <button className="btn sm" onClick={() => setAsk('replaced')}>Replacement sent</button>}<button className={`btn sm ${refund ? '' : 'line'}`} disabled={busy} onClick={() => (o.paid ? go('refunded') : setAsk('refunded'))}>{o.paid ? `Pay back ${rupee(r.amount)}` : `I paid back ${rupee(r.amount)}`}</button></div>}
    {at === 'received' && r.refund && <p className="small soft">Razorpay is paying {rupee(r.amount)} back. This changes by itself once it is done.</p>}</div>
    {ask === 'approved' && <Tell title="Accept this return?" text="Tell the customer how the part gets back to you." label="What should the customer do?" start="Bring it to the shop, or send it by courier." action="Accept return" onClose={() => setAsk('')} onSend={(note) => send('approved', { note })} />}
    {ask === 'rejected' && <Tell title="Refuse this return?" text="The customer reads your reason." label="Reason" action="Refuse return" onClose={() => setAsk('')} onSend={(note) => send('rejected', { note })} />}
    {ask === 'replaced' && <Tell title="Replacement sent?" text="One more leaves your stock." label="How did you send it?" as="input" action="Mark as sent" onClose={() => setAsk('')} onSend={(note) => send('replaced', { note })} />}
    {ask === 'refunded' && <Tell title={`Paid back ${rupee(r.amount)}?`} text="This order was paid in cash. Pay the customer first, then write how. The customer sees it." label="How did you pay it back?" as="input" placeholder="UPI reference, or cash" action="Mark as paid back" onClose={() => setAsk('')} onSend={(reference) => send('refunded', { reference })} />}</div>;
}

// What came in, what is still to be collected and what went back. For one shop, or for the admin all of them.
const paidAs = (o, shops) => { const at = shops.map((id) => stateOf(o, id)), live = shops.filter((id) => !isGone(stateOf(o, id))); return o.payment !== 'cod' ? ['paid', 'Paid online'] : !live.length ? ['cancelled', 'Cancelled'] : at.every((x) => x === 'Delivered' || isGone(x)) ? ['collected', 'Cash collected'] : ['pending', 'Cash to collect']; };
export function Payments({ orders, shop }) {
  if (!orders.length) return <Empty title="No payments yet">Every order is listed here with how it was paid and what was paid back.</Empty>;
  const rows = [...orders].sort((a, b) => b.at - a.at).map((o) => { const shops = shop ? [shop] : orderShops(o), open = shops.filter((id) => !isGone(stateOf(o, id))), [is, text] = paidAs(o, shops), back = (o.refunds || []).reduce((n, r) => n + (r.status === 'processed' ? r.amount : 0), 0); return { o, is, text, back, waits: (o.refunds || []).some((r) => r.status !== 'processed'), sum: shop ? sumOf((open.length ? open : shops).flatMap((id) => linesOf(o, id))) : o.total }; });
  const add = (is) => rows.reduce((n, r) => n + (r.is === is ? r.sum : 0), 0);
  return <><div className="stats"><div><b>{rupee(add('paid'))}</b>Paid online</div><div><b>{rupee(add('collected'))}</b>Cash collected</div><div><b>{rupee(add('pending'))}</b>Cash to collect</div><div><b>{rupee(rows.reduce((n, r) => n + r.back, 0))}</b>Paid back</div></div>
    <Table head={['Order', 'Amount', 'Payment', 'Paid back', 'Customer']}>{rows.map(({ o, is, text, sum, back, waits }) => <tr key={o.id}><td><span className="code">{o.id}</span><br /><span className="small soft">{when(o.at)}</span></td><td className="num">{owed(sum, o.lines.filter((l) => !l.price).length)}</td><td><Status is={is}>{text}</Status></td><td className="num">{back > 0 && rupee(back)}{waits && <span className="tag warn">On its way</span>}</td><td>{o.customer}</td></tr>)}</Table></>;
}
