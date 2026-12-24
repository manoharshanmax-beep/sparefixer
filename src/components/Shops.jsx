import { useState } from 'react';
import { Link } from 'react-router-dom';
import { BatteryCharging, Bookmark, Cog, LifeBuoy, Navigation, Phone, Siren, Trash2, Warehouse, Wrench, Zap } from 'lucide-react';
import { useStore } from '../context/Store.jsx';
import { GROUPS, SHOP_KINDS } from '../data/categories.js';
import { clock, isOpen } from '../services/hours.js';
import { directionsUrl, distanceText, metres } from '../services/location.js';
import { plural } from '../services/text.js';
import { Confirm, PartPic, Stars, Stored } from './ui.jsx';

export const kindLabel = (s) => (s.kinds ? s.kinds.map((k) => SHOP_KINDS.find((x) => x.id === k)?.label).filter(Boolean).join(', ') : s.groups.map((g) => GROUPS[g]).join(', '));
// The marketplace server sends the rating with the shop.
export const ratingOf = (reviews, id, shop) => { if (shop?.ratings != null) return shop.ratings ? { value: +shop.rating, count: shop.ratings } : null; const r = reviews.filter((x) => x.shopId === id); return r.length ? { value: Math.round((r.reduce((n, x) => n + x.stars, 0) / r.length) * 10) / 10, count: r.length } : null; };
export function OpenState({ shop }) {
  if (shop.closed) return <span className="tag bad">Temporarily closed</span>;
  const o = isOpen(shop);
  if (o == null) return <span className="small faint">Hours not listed</span>;
  return <span className={`tag ${o ? 'ok' : ''}`}>{o ? 'Open now' : 'Closed now'}{shop.opens && (o ? ` until ${clock(shop.closes)}` : `, opens ${clock(shop.opens)}`)}</span>;
}
// Registered shops are saved by id. Public listings are saved whole, since they are not in our records.
export function useSaveShop() {
  const { data, update, toast } = useStore();
  const same = (s, id) => (typeof s === 'string' ? s : s.id) === id;
  return { isSaved: (id) => data.savedShops.some((s) => same(s, id)), flip(shop) {
    const had = data.savedShops.some((s) => same(s, shop.id));
    const { metres, ...plain } = shop;
    update((d) => ({ savedShops: had ? d.savedShops.filter((s) => !same(s, shop.id)) : [shop.listing ? plain : shop.id, ...d.savedShops] }));
    toast(had ? 'Shop removed from saved' : 'Shop saved', had ? null : { label: 'Saved shops', to: '/account/shops' });
  } };
}

export const telOf = (phone) => `tel:${phone.split(/[;,]/)[0].replace(/\s/g, '')}`;
// The map, opened at this shop's exact position.
export const mapPath = (s, from) => `/maps?shop=${encodeURIComponent(s.id)}&lat=${s.point.lat}&lng=${s.point.lng}${from ? `&from=${from}` : ''}`;
const ICON = { parts: Cog, mechanic: Wrench, service: Warehouse, tyres: LifeBuoy, battery: BatteryCharging, electrical: Zap, emergency: Siren };

// Public listings the admin removed. The same place can come from a second map source, so name and position count too.
const placeId = (s) => 'place:' + s.id.replace(/[^\w.-]/g, '-');
export const withoutRemoved = (list, overrides) => { const gone = overrides.filter((o) => o.place); return gone.length ? list.filter((s) => !gone.some((g) => g.id === placeId(s) || (g.name === s.name && s.name !== 'Unnamed listing' && metres(g.point, s.point) < 120))) : list; };
// Only the admin sees this button. A shop on Sparefixer is deleted; a public listing is taken off our lists and map.
export function RemoveShop({ shop: s, className = 'link', onDone }) {
  const { account, online, products, put, drop, toast } = useStore(), [ask, setAsk] = useState(false);
  if (account?.role !== 'admin') return null;
  const parts = products.filter((p) => p.shopId === s.id);
  const go = async () => {
    try {
      if (s.listing) await put('overrides', { id: placeId(s), place: true, name: s.name, address: s.address || '', point: s.point });
      else { if (!online) for (const p of parts) await drop('products', p.id); await drop('shops', s.id); }
      toast(`${s.name} removed`); onDone?.();
    } catch { /* the store has shown why */ }
  };
  return <><button className={className} style={{ color: 'var(--bad)', display: 'inline-flex', alignItems: 'center', gap: 5 }} onClick={() => setAsk(true)}><Trash2 size={15} />Remove</button>
    {ask && <Confirm title={`Remove ${s.name}?`} text={s.listing ? 'It disappears from the shop lists and the map for everyone. You can put it back from Admin, Shops.' : `Its page, map pin and ${plural(parts.length, 'part')} will be deleted for everyone. This cannot be undone. To take it off the site for a while, use Hide in Admin, Shops.`} action="Remove shop" onClose={() => setAsk(false)} onYes={go} />}</>;
}

// One place in a list. The whole row opens the map; the buttons beside it do not.
export function ShopRow({ shop: s, to, onOpen }) {
  const save = useSaveShop(), { online } = useStore(), I = ICON[s.groups[0]] || Cog;
  return (
    <article className="shop-row" id={'row-' + s.id}>
      <span className={`shop-ico ${s.listing ? '' : 'ours'}`}>{s.cover ? <Stored id={s.cover} alt="" missing={<I size={22} aria-hidden="true" />} /> : <I size={22} aria-hidden="true" />}</span>
      <div className="shop-text"><h3><Link className="cover-link" to={to} state={{ shop: s }} onClick={onOpen}>{s.name}<span className="sr">, show on map</span></Link></h3>
        <p className="small soft">{kindLabel(s)}</p>{(s.address || s.city) && <p className="small soft">{[s.address, s.city].filter(Boolean).join(', ')}</p>}
        <p className="row-s small" style={{ flexWrap: 'wrap', marginTop: 6 }}>{s.listing ? <span className="faint">Public listing</span> : online ? <span className="tag ok">On Sparefixer</span> : <span className="tag warn">Sparefixer demo shop</span>}{!s.listing || s.hours ? <OpenState shop={s} /> : null}</p>
        <div className="acts">{!s.listing && <Link className="link" to={`/shops/${s.slug}`}>Visit shop page</Link>}{s.phone && <a className="link" href={telOf(s.phone)}><Phone size={15} />Call</a>}<a className="link" href={directionsUrl(s.point)} target="_blank" rel="noopener noreferrer"><Navigation size={15} />Directions</a><button className="link" aria-pressed={save.isSaved(s.id)} onClick={() => save.flip(s)}><Bookmark size={15} fill={save.isSaved(s.id) ? 'currentColor' : 'none'} />{save.isSaved(s.id) ? 'Saved' : 'Save'}</button><RemoveShop shop={s} /></div></div>
      {s.metres != null && <span className="shop-km num" title="Straight-line distance">{distanceText(s.metres)}</span>}
    </article>
  );
}

export const SELLS = ['parts', 'tyres', 'battery', 'electrical']; // the groups on the Shops page
// Stands in for the shop front until the owner adds a photo.
const SHOP_PIC = { parts: 'brake-disc', mechanic: 'gearbox', service: 'maintenance-kit', tyres: 'tyre', battery: 'car-battery', electrical: 'alternator', emergency: 'battery-charger' };
export function ShopFront({ shop: s }) {
  const plain = <span className="front"><PartPic pic={SHOP_PIC[s.groups[0]]} /></span>;
  return s.cover ? <Stored id={s.cover} alt={`${s.name} shop front`} missing={plain} /> : plain;
}

// A registered shop on the Shops page.
export function ShopCard({ shop: s, to, onOpen }) {
  const { reviews, published } = useStore(), r = ratingOf(reviews, s.id, s), n = published.filter((p) => p.shopId === s.id).length;
  return (
    <article className="shop-card" id={'row-' + s.id}>
      <div className="photo cover"><ShopFront shop={s} /></div>
      <div className="body"><div className="between" style={{ flexWrap: 'nowrap', alignItems: 'start' }}><h3><Link className="cover-link" to={to} state={{ shop: s }} onClick={onOpen}>{s.name}<span className="sr">, show on map</span></Link></h3>{s.metres != null && <span className="shop-km num" title="Straight-line distance">{distanceText(s.metres)}</span>}</div>
        <p className="small soft">{kindLabel(s)}<br />{[s.address, s.city].filter(Boolean).join(', ')}</p>
        <p className="row-s small" style={{ flexWrap: 'wrap' }}><OpenState shop={s} />{r ? <span className="row-s"><Stars value={r.value} />{r.value} from {r.count}</span> : <span className="faint">Not yet rated</span>}{n > 0 && <span className="soft">{plural(n, 'part')} listed</span>}</p>
        <div className="row acts"><Link className="btn sm" to={`/shops/${s.slug}`}>Visit shop page</Link><a className="btn line sm" href={telOf(s.phone)}><Phone size={15} />Call</a><RemoveShop shop={s} className="btn quiet sm" /></div></div>
    </article>
  );
}
