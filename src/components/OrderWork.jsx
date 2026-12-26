import { useState } from 'react';
import { useStore } from '../context/Store.jsx';
import { canStillCancel, linesOf, orderShops, stateOf, STATUSES, sumOf } from '../services/orders.js';
import { inr } from '../services/catalogue.js';
import { dateText } from '../services/text.js';
import { rupee, Status, Tell, when } from '../live/parts.jsx';
import { AddressLines } from './AddressForm.jsx';

const TONE = { Delivered: 'delivered', Cancelled: 'cancelled', Placed: 'placed' }, BACK = { pending: 'being prepared', processing: 'on its way', processed: 'paid back', failed: 'did not go through, pay it back in Razorpay' };
// One order for the people who handle it: the admin sees all of it, a shop its own parts. Each shop moves its own part along.
export default function OrderWork({ o, shops = orderShops(o) }) {
  const sum = shops.length < orderShops(o).length ? sumOf(shops.flatMap((id) => linesOf(o, id))) : o.total;
  return <><div className="between"><span><b className="code">{o.id}</b> <span className="small soft">{when(o.at)}, {o.customer}</span></span><b className="num">{rupee(sum)}</b></div>
    {o.status !== 'Cancelled' && <AddressLines a={o.address} go />}{o.note && <p className="small">Note: {o.note}</p>}
    <p className="small soft">{o.payment === 'cod' ? 'Cash on delivery' : 'Paid online'}{o.unproven && ['Placed', 'Confirmed'].includes(o.status) && <>. <b>The customer’s number was not checked by SMS, so call before you send anything.</b></>}</p>
    {shops.map((id) => <Part key={id} o={o} id={id} name={orderShops(o).length > 1} />)}
    {o.refunds?.map((r) => <p key={r.id} className="small">Refund of {rupee(r.amount)}: {BACK[r.status]}</p>)}</>;
}
function Part({ o, id, name }) {
  const { moveOrder } = useStore(), at = stateOf(o, id), next = STATUSES[STATUSES.indexOf(at) + 1], fresh = at === 'Placed', [day, setDay] = useState(o.expected?.[id] || ''), [busy, setBusy] = useState(false), [decline, setDecline] = useState(false), lines = linesOf(o, id);
  const go = async () => { setBusy(true); try { await moveOrder(o, next, { shop: id, ...(fresh && day && { day }) }); } catch { /* the store has shown why */ } setBusy(false); };
  return <div className="stack-s">{name && <b>{lines[0].shop}</b>}
    <div className="rows">{lines.map((l, i) => <div key={i} className="between" style={{ paddingBlock: 10 }}><span>{l.qty} × {l.name} <span className="code soft">{l.partNo}</span><br /><span className="small soft">{l.brand}, for {l.vehicle}. {l.shop}{l.fit === 'check' && '. The customer matched the number with the old part'}</span></span><span className="num">{l.price ? inr(l.price * l.qty) : ''}</span></div>)}</div>
    <div className="row"><Status is={TONE[at] || 'shipped'}>{at}</Status>{at === 'Cancelled' ? <span className="small">{o.reasons?.[id] || o.reason}</span> : o.expected?.[id] && !fresh && at !== 'Delivered' && <span className="small soft">Expected by {dateText(o.expected[id])}</span>}</div>
    {next && at !== 'Cancelled' && <div className="row" style={{ alignItems: 'end' }}>{fresh && <label className="field" style={{ maxWidth: 190 }}><span>Delivery date (optional)</span><input type="date" value={day} min={new Date().toISOString().slice(0, 10)} onChange={(e) => setDay(e.target.value)} /></label>}<button className="btn sm" disabled={busy} onClick={go}>{fresh ? 'Confirm order' : `Mark ${next.toLowerCase()}`}</button>{canStillCancel(at) && <button className="btn line sm" disabled={busy} onClick={() => setDecline(true)}>{fresh ? 'Decline order' : 'Cancel order'}</button>}</div>}
    {decline && <Tell title={`Cancel order ${o.id}?`} text="The parts go back into stock and the customer reads your reason." label="Reason" action="Cancel this order" onClose={() => setDecline(false)} onSend={(reason) => moveOrder(o, 'Cancelled', { shop: id, reason })} />}</div>;
}
