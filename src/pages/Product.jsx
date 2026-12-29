import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ExternalLink, Flag, GitCompareArrows, Heart } from 'lucide-react';
import { useStore } from '../context/Store.jsx';
import { AREA, delivers } from '../data/delivery.js';
import { load, save } from '../services/storage.js';
import { categoryOf } from '../data/categories.js';
import { partTypeByName } from '../data/partTypes.js';
import { inr, productPath, samePart } from '../services/catalogue.js';
import { canBuy, fitFor, LACKS, lacks, priceFor, stockText, vehicleName } from '../services/fitment.js';
import { directionsUrl, distanceText, metres } from '../services/location.js';
import { dateText } from '../services/text.js';
import BuyButtons, { Instead, sellersOf, toBuy } from '../components/BuyButtons.jsx';
import { Cards } from '../components/Listing.jsx';
import { asSold, byDate, daysFor, Fit, Price, useCompare } from '../components/ProductCard.jsx';
import { logoFile } from '../data/types.js';
import { Dialog, Loading, LoadError, MakeLogo, Note, ProductPhoto, Qty, shotsOf, Stars, useSeo, STAGE } from '../components/ui.jsx';
import ReportForm from '../components/ReportForm.jsx';
import { useLoad } from '../live/parts.jsx';
import Turntable from '../components/Turntable.jsx';
import NotFound from './NotFound.jsx';

export default function Product() {
  const { slug } = useParams();
  const s = useStore();
  const { productById, catalogue, ready, viewed } = s;
  const p = productById.get(slug.split('--').pop());
  useEffect(() => { if (p) viewed(p.id); }, [p?.id]); // eslint-disable-line
  if (!p) {
    if (catalogue.error) return <div className="wrap page"><LoadError retry={catalogue.retry} /></div>;
    if (catalogue.loading || !ready) return <div className="wrap page"><Loading /></div>;
    return <NotFound title="We could not find that part" text="It may have been removed by the seller." to="/products" action="Browse all products" />;
  }
  return <Detail key={p.id} p={p} s={s} />;
}

// The PIN code is remembered and filled in at checkout.
function PinCheck({ days, method, cash }) {
  const { data, site } = useStore(), [pin, setPin] = useState(() => load('pin', '') || (data.addresses.find((a) => a.isDefault) || data.addresses[0])?.pin || ''), full = pin.length === 6;
  const type = (e) => { const v = e.target.value.replace(/\D/g, '').slice(0, 6); setPin(v); if (v.length === 6) save('pin', v); };
  const by = days != null && byDate(days); // only when the shop itself says how long it needs
  if (method === 'pickup') return null;
  return <div className="stack-s"><label className="row-s">Deliver to<input className="input" style={{ width: 130 }} inputMode="numeric" autoComplete="postal-code" placeholder="PIN code" aria-label="PIN code" value={pin} onChange={type} /></label>
    <p className="small soft measure" role="status">{!full ? `Cash on delivery in the ${AREA} area.` : delivers(pin) ? <b>{pin} is in our delivery area. Pay cash on delivery{site.online && !cash && ', or online'}.</b> : <><b>We do not deliver to {pin} yet.</b> <Link className="link" to="/shops">Find a parts shop near you</Link></>}</p>{full && delivers(pin) && <p className="small soft">{by ? <>Order today and it should arrive by <b>{by}</b>.</> : cash ? 'We tell you the delivery date when we call.' : 'The shop gives you a delivery date after it accepts the order.'}</p>}</div>;
}

function Detail({ p, s }) {
  const { published, listed, vehicle, setDialog, data, toggle, toast, place, shopById, reviews, productById } = s, [how, setHow] = useState('');
  const best = s.bestOffer(p);
  useEffect(() => { s.loadReviews?.({ product: p.from || p.id }); }, [p.id]); // eslint-disable-line
  const [qty, setQty] = useState(1), [shot, setShot] = useState(0), [zoom, setZoom] = useState(null), [report, setReport] = useState(false);
  const compare = useCompare(), pairs = useLoad(s.live ? `/products/${encodeURIComponent(p.from || p.id)}/together` : null), together = (pairs.data || []).map((x) => productById.get(x.id)).filter((x) => x && (!vehicle || fitFor(x, vehicle).state !== 'no'));
  const price = priceFor(asSold(p, best), vehicle), fit = fitFor(p, vehicle), cat = categoryOf(p.cat);
  const saved = data.wishlist.includes(p.id), mine = reviews.filter((r) => r.productId === p.id || (p.from && r.productId === p.from));
  const shop = shopById.get(p.shopId) || best?.shop;
  const offers = published.filter((x) => x.id !== p.id && x.shop && samePart(x, p)).map((x) => ({ ...x, metres: place && x.shop.point ? metres(place, x.shop.point) : null })).sort((a, b) => (a.metres ?? 1e9) - (b.metres ?? 1e9));
  const related = listed.filter((x) => x.id !== p.id && x.cat === p.cat && !samePart(x, p) && (!vehicle || fitFor(x, vehicle).state !== 'no')).sort((a, b) => canBuy(b) - canBuy(a) || (b.sub === p.sub) - (a.sub === p.sub)).slice(0, 5);
  const fits = [...new Map((p.rules || []).map((r) => [r.k + (r.d || '') + (r.y0 || ''), r])).values()];
  const shots = shotsOf(p), kind = shots[shot]?.kind, t = partTypeByName(p.sub), usable = fit.state !== 'no', item = usable && toBuy(s, p, vehicle), sellable = !!item, request = sellable && !item.shopId; // `request`: no shop has listed it, Sparefixer gets it from one
  // The shop that “Buy now” orders from.
  const from = p.shopId ? p.shop : sellersOf(s, p, vehicle)[0]?.shop, both = from?.pickup && from?.delivers !== false, off = price.amount && price.mrp > price.amount ? price.mrp - price.amount : 0;
  useSeo(`${p.brand} ${p.name} ${p.partNo}`, `${p.name} by ${p.brand}, part number ${p.partNo}. Check whether it fits your vehicle.`, {
    schema: { '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: [['Products', '/products'], [cat.name, `/categories/${cat.id}`], [p.name, productPath(p)]].map(([name, url], i) => ({ '@type': 'ListItem', position: i + 1, name, item: 'https://sparefixer.com' + url })) },
  });
  const specs = [['Part number', <span className="code">{p.partNo}</span>], ['OEM reference', p.oem && <span className="code">{p.oem}</span>], ['Maker', p.brand], ['Type', p.kind === 'OEM' ? 'Genuine OEM part' : 'Aftermarket part'], ['Category', [cat.name, p.sub].filter(Boolean).join(', ')], ...(p.specs || []), ['Warranty', p.warranty], ['In the box', p.contents], ['Fitting notes', p.fitting]].filter((x) => x[1]);
  return (
    <div className="wrap page stack-l" style={{ gap: 56 }}>
      <div className="stack">
        <nav className="small soft row-s" aria-label="Breadcrumb" style={{ flexWrap: 'wrap' }}><Link className="link" to="/products">Products</Link>/<Link className="link" to={`/categories/${cat.id}`}>{cat.name}</Link>{p.sub && <>/<Link className="link" to={`/categories/${cat.id}?sub=${encodeURIComponent(p.sub)}`}>{p.sub}</Link></>}</nav>
        <div className="product">
          <div className="gallery">
            {kind === 'type' ? <Turntable key={p.pic} pic={p.pic} alt={`Typical ${p.name.toLowerCase()}`} /> : <button className={`main ${zoom ? 'zoom' : ''}`} aria-label={zoom ? 'Zoom out' : 'Zoom in on photo'} onClick={(e) => { if (zoom) return setZoom(null); const r = e.currentTarget.getBoundingClientRect(); setZoom(e.detail ? `${((e.clientX - r.left) / r.width) * 100}% ${((e.clientY - r.top) / r.height) * 100}%` : '50% 50%'); }}
              onPointerMove={(e) => { if (!zoom) return; const r = e.currentTarget.getBoundingClientRect(); setZoom(`${((e.clientX - r.left) / r.width) * 100}% ${((e.clientY - r.top) / r.height) * 100}%`); }}>
              <span style={{ display: 'grid', width: '100%', height: '100%', minHeight: 0, transform: zoom ? 'scale(2.4)' : 'none', transformOrigin: zoom || 'center', transition: 'transform .2s' }}><ProductPhoto product={p} index={shot} eager sizes={STAGE} /></span>
            </button>}
            {shots.length > 1 && <div className="thumbs">{shots.map((x, i) => <button key={x.id || x.src} aria-current={i === shot || undefined} aria-label={`Photo ${i + 1}`} onClick={() => { setShot(i); setZoom(null); }}><ProductPhoto product={p} index={i} /></button>)}</div>}
            <p className="small faint" style={{ marginTop: 8 }}>{{ seller: 'Photo added by the seller.', drawing: 'Drawing from the maker’s parts listing.', maker: 'Photo from the maker’s catalogue. The part you receive may be marked differently.' }[kind] || `Picture of a typical part, not of this exact number.${shots.some((x) => x.kind === 'maker') ? ' The maker’s own photo is the next one.' : ''}`}</p>
          </div>
          <div className="stack">
            <div><h1>{p.name}</h1><p className="row" style={{ marginTop: 8 }}>{logoFile(p.brand) && <span className="maker"><MakeLogo make={p.brand} /></span>}<span>{p.brand}</span><span className="code" style={{ fontSize: 17 }}>{p.partNo}</span><span className="tag">{p.kind === 'OEM' ? 'Genuine OEM' : 'Aftermarket'}</span></p></div>
            <div className="row"><Price product={p} vehicle={vehicle} big />{off > 0 && <span className="tag ok">{inr(off)} below MRP, {Math.round((off / price.mrp) * 100)}%</span>}</div>
            {best?.shop ? price.state !== 'unlisted' && <p>Sold by <Link className="link" to={`/shops/${best.shop.slug}`}>{best.shop.name}</Link>, {best.shop.city}. {stockText(best)}{offers.length > (p.shopId ? 0 : 1) && <>. <a className="link small" href="#offers">Compare {offers.length + (p.shopId ? 1 : 0)} shops</a></>}</p> : <p>{request ? 'Sold by Sparefixer. We get it from a shop for you.' : stockText(p)}</p>}
            {fit.state === 'no' && <Note kind="bad"><b>Not compatible with your vehicle.</b> Do not order this for your {vehicleName(vehicle)}. The maker’s records we hold do not name it.</Note>}
            <div className="sheet stack-s"><Fit product={p} vehicle={vehicle} long />{!p.universal && <button className="link small" style={{ justifySelf: 'start' }} onClick={() => setDialog({ name: 'vehicle' })}>{vehicle ? 'Check another vehicle' : 'Check if it fits your vehicle'}</button>}</div>
            {sellable && both && <div className="chips" role="radiogroup" aria-label="How to get it">{[['delivery', 'Home delivery'], ['pickup', `Pick up at ${from.name}`]].map(([k, label]) => <label key={k} className="chip"><input type="radio" name="how" checked={(how || 'delivery') === k} onChange={() => setHow(k)} />{label}</label>)}</div>}
            {usable ? <div className="row buy-row">{sellable && <Qty value={qty} max={Math.min(99, best?.stock ?? 99)} onChange={setQty} />}<div className="buy-bar stick"><span className="what"><b>{p.name}</b><small>{p.brand} {p.partNo}{price.amount > 0 && `, ${price.state === 'mrp' ? 'printed MRP ' : ''}${inr(price.amount)}`}</small></span><BuyButtons product={p} qty={qty} wide how={both ? how || 'delivery' : ''} /></div></div>
              : <div className="row">{t && <Link className="btn" to={`/part/${t.id}`}>{t.name} for my {vehicle.model}</Link>}<button className="btn line" onClick={() => setDialog({ name: 'vehicle' })}>Change vehicle</button></div>}
            {usable && !sellable && <p className="small soft measure">{LACKS[lacks(s.everyOffer(p))]} We watch it for you: press Notify me once, and the message comes as soon as it can be bought. <Link className="link" to={`/shops?need=${encodeURIComponent(`${p.brand} ${p.partNo}`)}`}>Find shops near me</Link></p>}
            {request && <Note><b>Order now, pay on delivery.</b> We call you with the price and the delivery date before we send it. If you do not agree, cancel the order. It costs you nothing.</Note>}
            {(!sellable || request) && <Instead product={p} vehicle={vehicle} />}
            {price.state === 'mrp' && <p className="small soft measure">This is the MRP printed in the maker’s list, not the final price. {['Bosch', 'SKF'].includes(p.brand) ? 'The list is from an earlier year, so the current MRP may differ.' : 'Confirm it on the box.'}</p>}
            {s.account && s.account.role !== 'customer' && (!p.shopId || p.sellerId === s.account.id || s.account.role === 'admin') && !p.asType && <p><Link className="link" to={p.shopId ? `/seller/products/${p.id}` : `${s.account.role === 'admin' && !s.live ? '/admin/stock' : '/seller/products/quick'}?find=${encodeURIComponent(p.partNo)}`}>{p.shopId ? 'Change price and stock' : 'Sell this part: set your price and stock'}</Link></p>}
            {sellable && <PinCheck days={request ? null : daysFor(from, s.settings)} method={how} cash={request} />}
            <p className="small soft measure">{p.returnable === false ? 'The shop does not take this part back. If it is wrong or damaged, tell us.' : s.site.returnDays > 0 ? `You can return it within ${s.site.returnDays} days after delivery.` : 'If it does not fit, tell us.'} <Link className="link" to="/returns">About returns</Link></p>
            <div className="row" style={{ gap: 4, marginLeft: -10 }}><button className="btn quiet sm" aria-pressed={saved} onClick={() => toast(toggle('wishlist', p.id) === 'added' ? 'Saved to wishlist' : 'Removed from wishlist')}><Heart size={17} fill={saved ? 'currentColor' : 'none'} />{saved ? 'Saved' : 'Save to wishlist'}</button><button className="btn quiet sm" onClick={() => compare(p.id)}><GitCompareArrows size={17} />{data.compare.includes(p.id) ? 'Remove from compare' : 'Compare'}</button><button className="btn quiet sm" onClick={() => setReport(true)}><Flag size={17} />Report</button></div>
            <div className="sheet stack-s"><h3>Sold by</h3>{shop ? <><p><Link className="link" to={`/shops/${shop.slug}`}>{shop.name}</Link>, {shop.city}{place && shop.point && `, ${distanceText(metres(place, shop.point))} straight line`}</p><p className="row small">{shop.point && <a className="link" href={directionsUrl(shop.point)} target="_blank" rel="noopener noreferrer">Get directions</a>}<a className="link" href={`tel:${shop.phone}`}>Call shop</a></p></> : <p className="soft">{offers.length ? `${offers.length} ${offers.length > 1 ? 'shops sell' : 'shop sells'} this part. See their prices below.` : s.live ? 'No shop on Sparefixer has listed this part yet. Ask, and we will look for it.' : request ? 'Sparefixer. No shop has listed it here yet, so we get it from one for you.' : 'No shop has listed this part yet.'}</p>}</div>
          </div>
        </div>
      </div>
      <div className="cols" style={{ gap: 40, gridTemplateColumns: 'repeat(auto-fit, minmax(min(380px, 100%), 1fr))' }}>
        <section className="stack"><h2>Details</h2><p className="measure">{t?.does || p.about}</p><dl className="dl">{specs.map(([k, v]) => [<dt key={k}>{k}</dt>, <dd key={k + 'v'}>{v}</dd>])}</dl>{p.source && <a className="link small row-s" href={p.source} target="_blank" rel="noopener noreferrer">See the maker’s source<ExternalLink size={14} /></a>}</section>
        {t && <section className="stack"><h2>Before you buy</h2><div><h3>Signs the old one is worn</h3><ul className="ticks">{t.signs.map((x) => <li key={x}>{x[0].toUpperCase() + x.slice(1)}</li>)}</ul></div><div><h3>What to match</h3><p className="measure">{t.match}.</p></div><Link className="link" style={{ justifySelf: 'start' }} to={`/part/${t.id}`}>More about {t.name.toLowerCase()}</Link></section>}
        <section className="stack"><h2>Vehicles it is listed for</h2>{p.universal ? <p className="soft">Universal. It is not tied to one vehicle.</p> : fits.length ? <div className="scroll-x" style={{ maxHeight: 420, overflow: 'auto' }}><table className="table"><thead><tr><th>Vehicle</th><th>Maker’s wording</th><th>Fit</th></tr></thead><tbody>{fits.map((r, i) => <tr key={i}><td>{r.k.split('|').slice(1).join(' ')}{(r.y0 || r.y1) && <span className="small soft"><br />{r.y0 || ''} to {r.y1 || 'now'}</span>}</td><td className="small">{r.d || 'Model listed'}{r.variant && `, ${r.variant}`}</td><td>{r.ok ? <span className="tag ok">Verified</span> : <span className="tag warn">Needs checking</span>}</td></tr>)}</tbody></table></div> : <p className="soft">The seller has not listed any vehicles.</p>}</section>
      </div>
      <section className="stack" id="offers"><h2>Shops offering this part</h2>
        {offers.length ? <div className="sheet rows" style={{ paddingBlock: 4 }}>{offers.map((o) => { const op = priceFor(o, vehicle); return <div key={o.id} className="between" style={{ paddingBlock: 14 }}><div><Link className="link" to={`/shops/${o.shop.slug}`}>{o.shop.name}</Link><p className="small soft">{o.shop.city}{o.metres != null && `, ${distanceText(o.metres)} straight line`}. {stockText(o)} {s.online ? '(counted by the shop)' : '(demo stock)'}{s.live && (o.shop.ratings ? `. Shop rated ${o.shop.rating} out of 5` : '. Not yet rated')}</p></div><div className="row"><b className="num">{op.amount ? inr(op.amount) : op.state === 'locked' ? 'Select vehicle for price' : 'No price yet'}</b><Link className="link small" to={productPath(o)}>View offer</Link>{op.state !== 'unlisted' && <BuyButtons product={o} qty={qty} />}</div></div>; })}</div>
          : <p className="soft measure">{sellable && !request ? 'No other shop' : 'No registered shop'} stocks this number yet. <Link className="link" to="/shops">Find parts shops near you</Link> and quote {p.partNo}.</p>}</section>
      <section className="stack"><h2>Customer reviews</h2>{mine.length ? <div className="sheet rows">{mine.map((r) => <div key={r.id} style={{ paddingBlock: 12 }}><div className="row"><Stars value={r.stars} /><b>{r.name}</b><span className="small faint">{dateText(r.at)}</span></div><p>{r.text}</p>{r.reply && <p className="small soft">The shop answered: {r.reply}</p>}</div>)}</div> : <p className="soft">Not yet rated. Customers can review a part once their order is marked delivered.</p>}</section>
      {together.length > 0 && <section><div className="head"><h2>Often bought together</h2><span className="soft">Counted from real orders</span></div><Cards list={together} vehicle={vehicle} className="grid five" /></section>}
      {related.length > 0 && <section><div className="head"><h2>Related parts</h2></div><Cards list={related} vehicle={vehicle} className="grid five" /></section>}
      {report && <Dialog title="Report this part" onClose={() => setReport(false)}><ReportForm about={{ kind: 'product', ref: p.id, label: `${p.brand} ${p.name} ${p.partNo}` }} onDone={() => setReport(false)} /></Dialog>}
    </div>
  );
}
