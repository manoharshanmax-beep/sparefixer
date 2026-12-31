import { useState } from 'react';
import { Link } from 'react-router-dom';
import { BadgeCheck } from 'lucide-react';
import { useStore } from '../context/Store.jsx';
import { inr, productPath } from '../services/catalogue.js';
import { canBuy, priceFor, stockText } from '../services/fitment.js';
import { distanceText } from '../services/location.js';
import { compareOffers, costOf, kindOf, ORDERS, priceState } from '../services/prices.js';
import { dateText } from '../services/text.js';
import BuyButtons from './BuyButtons.jsx';
import { byDate, daysFor } from './ProductCard.jsx';

// When a price was last set or confirmed, and by whom. A price is never called live: it is as new as this date.
export function PriceAge({ product: p }) {
  const { at, by, state } = priceState(p);
  if (state === 'none') return null;
  return <span className={`small ${state === 'old' ? 'warn-text' : 'faint'}`}>{state === 'new' ? 'Price updated in the last 24 hours' : `Price last updated ${dateText(at)}`}, {by === 'shop' ? 'typed in by the shop' : 'from the shop’s price list'}{state === 'old' && '. The shop has to confirm it first.'}</span>;
}
// Every shop that sells this very part number, side by side. `list` holds only the same number from the same maker.
export default function Offers({ list, vehicle, qty }) {
  const { settings, place, online, live } = useStore(), [by, setBy] = useState('total'), sorts = ORDERS.filter(([k]) => k !== 'near' || place), shown = compareOffers(list, by, settings), open = shown.filter(canBuy);
  const best = !live && open.length > 1 && open.every((o) => priceFor(o, vehicle).amount) && compareOffers(open, 'total', settings)[0];
  return <div className="stack-s">{list.length > 1 && <label className="row-s" style={{ justifySelf: 'start' }}>Sort by<select className="input" style={{ width: 'auto' }} value={by} onChange={(e) => setBy(e.target.value)}>{sorts.map(([k, name]) => <option key={k} value={k}>{name}</option>)}</select></label>}
    <div className="sheet rows" style={{ paddingBlock: 4 }}>{shown.map((o) => { const op = priceFor(o, vehicle), cost = costOf(o, settings), days = canBuy(o) && o.shop.delivers !== false && daysFor(o.shop, settings); return <div key={o.id} className="between offer" style={{ paddingBlock: 14 }}>
      <div className="stack-s" style={{ gap: 4 }}><p className="row-s" style={{ flexWrap: 'wrap' }}><Link className="link" to={`/shops/${o.shop.slug}`}>{o.shop.name}</Link><span className="tag">{kindOf(o)}</span>{o === best && <span className="tag ok">Lowest total</span>}{o.checked && <span className="tag ok"><BadgeCheck size={14} aria-hidden="true" />Checked by Sparefixer</span>}</p>
        <p className="small soft">{o.shop.city}{o.metres != null && `, ${distanceText(o.metres)} straight line`}. {stockText(o)} {online ? '(counted by the shop)' : '(demo stock)'}{live && (o.shop.ratings ? `. Shop rated ${o.shop.rating} out of 5` : '. Not yet rated')}</p>
        {days > 0 && <p className="small soft">Delivery by {byDate(days)}</p>}{!live && op.state === 'price' && <PriceAge product={o} />}</div>
      <div className="row"><div className="price" style={{ textAlign: 'right' }}><b className="num">{op.amount ? inr(op.amount) : op.state === 'locked' ? 'Select vehicle for price' : 'Price unavailable'}</b>{op.state === 'price' && !live && <><br /><small>{op.mrp && <><s>{inr(op.mrp)}</s> MRP, </>}{cost.fee == null ? 'delivery charge agreed by phone' : cost.fee ? `${inr(cost.total)} with delivery` : 'no delivery charge'}</small></>}</div>
        <Link className="link small" to={productPath(o)}>View offer</Link>{op.state !== 'unlisted' && <BuyButtons product={o} qty={qty} />}</div></div>; })}</div>
    {!live && list.length > 0 && <p className="small faint measure">Prices and stock come from the shops and include GST. {list.length > 1 && 'Only shops with exactly this maker and part number are compared.'}</p>}</div>;
}
