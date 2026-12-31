import { locale } from '../i18n/index.js';
import { Link } from 'react-router-dom';
import { CircleAlert, CircleCheck, CircleX, GitCompareArrows, Heart, LockKeyhole } from 'lucide-react';
import { useStore } from '../context/Store.jsx';
import { inr, productPath } from '../services/catalogue.js';
import { canBuy, fitFor, priceFor, stockText, vehicleName } from '../services/fitment.js';
import BuyButtons, { insteadOf, toBuy } from './BuyButtons.jsx';
import { ProductPhoto } from './ui.jsx';

// `model` is the model whose page the card is on, so it is the one named first.
export function Fit({ product, vehicle, long, model }) {
  const fit = fitFor(product, vehicle);
  const name = vehicleName(vehicle);
  const says = {
    yes: ['yes', CircleCheck, `Verified fit for your ${name}`],
    any: ['any', CircleCheck, 'Universal, fits all vehicles'],
    maybe: ['maybe', CircleAlert, product.asType ? `The number for your ${name} still has to be matched` : long ? `Compatibility not verified. Please confirm with the seller. The list says ${vehicle?.model} (“${fit.rule?.d || 'model listed'}”), but not your exact version, so match the number on your old part.` : `Compatibility not verified: listed for ${vehicle?.model}, match the number`],
    no: ['', CircleX, `Not compatible with your ${name}`],
    none: ['', CircleAlert, listed(product, model)],
  }[fit.state];
  const I = says[1];
  return <p className={`fit ${says[0]}`}><I size={16} aria-hidden="true" /><span>{says[2]}</span></p>;
}
function listed(p, model) {
  const names = [...new Set([model, ...(p.rules || []).map((r) => r.k.split('|')[2])].filter(Boolean))];
  return names.length ? `For ${names.slice(0, 2).join(', ')}${names.length > 2 ? ` and ${names.length - 2} more` : ''}` : 'Compatibility not verified. Please confirm with the seller.';
}

// A catalogue part that a shop sells shows that shop's price instead of the printed MRP.
export const asSold = (p, best) => (best && !p.shopId ? { ...p, price: best.price, mrp: best.mrp || p.mrp } : p);
export function Price({ product, vehicle, big }) {
  const { setDialog, bestOffer } = useStore();
  const p = priceFor(asSold(product, bestOffer?.(product)), vehicle);
  const cls = `price ${big ? 'big' : ''}`;
  if (p.state === 'locked') return <div className={cls}><button className="row-s small link" style={{ alignItems: 'start' }} onClick={() => setDialog({ name: 'vehicle' })}><LockKeyhole size={15} style={{ flex: 'none', marginTop: 2 }} aria-hidden="true" />Select your vehicle to check compatibility and price</button></div>;
  if (p.state === 'unlisted') return <div className={cls}><small>No price, because it is not compatible</small></div>;
  if (p.state === 'unavailable') return <div className={cls}><small>Price unavailable</small></div>;
  return (
    <div className={cls}><b>{inr(p.amount)}</b><br />
      <small>{p.state === 'mrp' ? 'Printed MRP, not a selling price' : p.mrp ? <><s>{inr(p.mrp)}</s> MRP{!big && p.mrp > p.amount && <b className="cut">{Math.round((1 - p.amount / p.mrp) * 100)}% off</b>}</> : 'Seller price'}</small>
    </div>
  );
}

export function useCompare() {
  const { toggle, toast } = useStore();
  return (id) => { const r = toggle('compare', id, 4); toast(r === 'full' ? 'You can compare four parts at a time. Remove one first.' : r === 'added' ? 'Added to compare' : 'Removed from compare', r === 'removed' ? null : { label: 'Compare', to: '/compare' }); };
}

// How long delivery takes: what the shop says, or else what the admin set for the whole site. Nothing is guessed.
// The day a delivery ordered now is expected.
export const byDate = (days) => new Date(Date.now() + days * 864e5).toLocaleDateString(locale(), { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'Asia/Kolkata' });
export const daysFor = (shop, settings) => shop?.deliveryDays ?? (+settings.deliveryDays || null);
export default function ProductCard({ product: p, model, eager }) {
  const s = useStore(), { vehicle, data, toggle, toast, bestOffer } = s, offer = bestOffer?.(p), at = offer?.shop, days = offer && canBuy(offer) && at?.delivers !== false && daysFor(at, s.settings);
  const compare = useCompare();
  const saved = data.wishlist.includes(p.id), comparing = data.compare.includes(p.id);
  const price = priceFor(p, vehicle), to = productPath(p), other = price.state !== 'unlisted' && !(offer && canBuy(offer)) && insteadOf(s, p, vehicle)[0];
  return (
    <article className="card">
      <div className="card-tools">
        <button className="icon-btn" aria-pressed={saved} aria-label={`${saved ? 'Remove' : 'Save'} ${p.name} ${saved ? 'from' : 'to'} wishlist`} onClick={() => toast(toggle('wishlist', p.id) === 'added' ? 'Saved to wishlist' : 'Removed from wishlist')}><Heart size={18} /></button>
        <button className="icon-btn cmp" aria-pressed={comparing} aria-label={`${comparing ? 'Remove' : 'Add'} ${p.name} ${comparing ? 'from' : 'to'} compare`} onClick={() => compare(p.id)}><GitCompareArrows size={18} /></button>
      </div>
      <Link to={to} className="tile-pic" tabIndex={-1} aria-hidden="true"><ProductPhoto product={p} eager={eager} /></Link>
      <div><h3><Link to={to}>{p.name}</Link></h3><p className="meta">{p.brand} <span className="code">{p.partNo}</span></p></div>
      <Fit product={p} vehicle={vehicle} model={model} />
      <div className="buy"><Price product={p} vehicle={vehicle} /></div>
      {!p.shop && offer && <p className="small soft">{price.state !== 'locked' && price.state !== 'unlisted' && `${inr(offer.price)} `}at {offer.shop.name}, {offer.shop.city}</p>}
      {p.shop && <p className="small soft">{stockText(p)} at {p.shop.name}, {p.shop.city}</p>}{days > 0 && <p className="small soft">Delivery by {byDate(days)}</p>}
      {!offer && price.state !== 'unlisted' && (toBuy(s, p, vehicle) ? <p className="small soft">We get it from a shop and confirm the price by phone</p> : price.state !== 'unavailable' && <p className="small soft">No shop sells it yet</p>)}
      {other && <Link className="link small" to={productPath(other)}>In stock instead: {other.brand}{vehicle && `, ${inr(other.price)}`}</Link>}
      <div className="card-buy"><BuyButtons product={p} /></div>
    </article>
  );
}
