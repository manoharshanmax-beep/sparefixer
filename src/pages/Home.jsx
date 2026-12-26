import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { useStore } from '../context/Store.jsx';
import { TYPES } from '../data/types.js';
import { CATEGORIES } from '../data/categories.js';
import { onePerPart, samePart } from '../services/catalogue.js';
import { canBuy, fitFor, sure, vehicleDetail, vehicleName } from '../services/fitment.js';
import { GUIDES } from '../data/guides.js';
import ProductCard from '../components/ProductCard.jsx';
import { Cards, fitTally } from '../components/Listing.jsx';
import { GuideCards, LoadError, Loading, MakeLogo, PartPic, Plate, ShopScene, useSeo, VehiclePic } from '../components/ui.jsx';
import HeroScene from '../components/HeroScene.jsx';
import NearbyStrip from '../components/NearbyStrip.jsx';
import SeeThrough from '../components/SeeThrough.jsx';

const MAKES = [['Maruti Suzuki', 'car'], ['Hyundai', 'car'], ['Tata', 'car'], ['Mahindra', 'suv'], ['Toyota', 'car'], ['Honda', 'car'], ['Kia', 'suv'], ['Hero', 'bike'], ['Honda', 'bike', 'Honda two-wheelers'], ['TVS', 'bike'], ['Bajaj', 'bike'], ['Royal Enfield', 'bike'], ['Yamaha', 'bike'], ['Ashok Leyland', 'truck']];

function Hero() {
  const { vehicle, setDialog, listed: published } = useStore();
  const count = useMemo(() => (vehicle ? fitTally(published.filter((p) => fitFor(p, vehicle).state !== 'no'), vehicle) : ''), [published, vehicle]);
  if (vehicle) return (
    <section className="hero garage"><div className="wrap hero-mine">
      <div><Plate vehicle={vehicle} /><h1>Parts for your {vehicle.model}</h1><p>{vehicleDetail(vehicle) || vehicle.make}{count && `. ${count}.`}</p>
        <div className="row"><Link className="btn" to="/parts">See every part</Link><button className="btn line" onClick={() => setDialog({ name: 'vehicle' })}>Change vehicle</button></div></div>
      <VehiclePic type={vehicle.type} photo={vehicle.img} alt={vehicleName(vehicle)} eager />
    </div></section>
  );
  return (
    <section className="hero"><HeroScene />
      <div className="wrap hero-copy"><h1><span>Find the</span><span>right part.</span><span>Fix it right.</span></h1>
        <p>Choose your vehicle to see every part it uses, the maker’s part numbers, and the shops near you.</p>
        <div className="row"><button className="btn" onClick={() => setDialog({ name: 'vehicle' })}>Choose my vehicle</button><Link className="btn line" to="/categories">Browse parts</Link></div></div>
    </section>
  );
}

export default function Home() {
  const { listed, vehicle, data, productById, catalogue, online } = useStore();
  useSeo('', '', { schema: { '@context': 'https://schema.org', '@graph': [{ '@type': 'Organization', name: 'Sparefixer', url: 'https://sparefixer.com', email: 'manohar@sparefixer.com', telephone: '+919626750414', sameAs: ['https://www.instagram.com/sparefixer/'] }, { '@type': 'WebSite', name: 'Sparefixer', url: 'https://sparefixer.com', potentialAction: { '@type': 'SearchAction', target: 'https://sparefixer.com/search?q={q}', 'query-input': 'required name=q' } }] } });
  // What can be bought now. When nothing can, one part from each category, so the row shows a real spread.
  const shelf = useMemo(() => {
    const pool = (vehicle ? listed.filter((p) => fitFor(p, vehicle).state !== 'no') : listed).slice().sort((a, b) => (vehicle ? sure(fitFor(b, vehicle).state) - sure(fitFor(a, vehicle).state) : 0));
    const now = pool.filter(canBuy); if (now.length) return now.slice(0, 5);
    const seen = new Set(), first = pool.filter((p) => !seen.has(p.cat) && seen.add(p.cat));
    return [...first, ...pool.filter((p) => !first.includes(p))].slice(0, 5);
  }, [listed, vehicle]), sale = shelf.some(canBuy);
  const recent = onePerPart(data.recent.map((id) => productById.get(id)).filter((p) => p && !shelf.some((x) => samePart(x, p))), vehicle).slice(0, 5);
  const drive = <section className="bays wrap"><div><h2>{vehicle ? 'Parts for another vehicle' : 'What do you drive?'}</h2>
          <div className="drive">{TYPES.map((t) => <Link key={t.id} to={`/brands?type=${t.id}`}><VehiclePic type={t.id} photo={t.photo} /><span>{t.label}</span></Link>)}</div></div></section>;
  const forYou = <section className="wrap"><div className="head"><h2>{sale ? 'Ready to buy' : vehicle ? 'For' : 'From the catalogue'}{vehicle && `${sale ? ' for' : ''} your ${vehicleName(vehicle)}`}</h2><Link className="link" to="/products">See all</Link></div>
          {catalogue.error ? <LoadError retry={catalogue.retry} /> : catalogue.loading ? <Loading rows={2} /> : sale ? <div className="grid five">{shelf.map((p) => <ProductCard key={p.id} product={p} />)}</div> : shelf.length ? <Cards list={shelf} vehicle={vehicle} className="grid five" /> : <p className="soft">No verified compatible part found for this vehicle yet. <Link className="link" to="/parts">See every kind of part it uses</Link></p>}</section>;
  return (
    <>
      <Hero />
      <div className="floors">
        {!vehicle && drive}
        {sale && forYou}
        <section className="wrap home-cats"><div className="head"><h2>Shop by part</h2><Link className="link" to="/categories">Every part</Link></div>
          <div className="tiles">{CATEGORIES.filter((c) => !c.hidden).slice(0, 18).map((c) => <Link key={c.id} className="tile" to={`/categories/${c.id}`}><span className="tile-pic"><PartPic pic={c.pic} /></span><span className="tile-name">{c.name}<small>{c.subs.slice(0, 2).map(([s]) => s).join(', ')}</small></span></Link>)}</div></section>
        <SeeThrough />
        <div className="wrap"><NearbyStrip /></div>
        {vehicle && drive}
        <section className="trench"><div className="wrap"><div className="head"><h2>Vehicle brands</h2><Link className="link" to="/brands">All brands</Link></div>
          <div className="brands seven">{MAKES.map(([m, t, label]) => <Link key={m + t} to={`/brands/${t}/${encodeURIComponent(m)}`}><MakeLogo make={m} type={t} /><span>{label || m}</span></Link>)}</div></div></section>
        {!sale && forYou}
        <div className="wrap"><section className="sell"><div><h2>Give your shop its own page</h2>
          <ol className="how"><li><h3>{online ? 'Ask for an account' : 'Create a seller account'}</h3><p className="soft">For parts shops, mechanics, tyre and battery shops, and service centres.</p></li><li><h3>Add your shop</h3><p className="soft">Photos, hours and the exact spot. It shows on the Shops page and on the map.</p></li><li><h3>List your parts</h3><p className="soft">Pick them from the catalogue and set your own price and stock.</p></li></ol>
          <Link className="btn" to="/sell">Add my shop</Link></div><ShopScene /></section></div>
        {recent.length > 0 && <section className="wrap"><div className="head"><h2>Recently viewed</h2></div><div className="grid five">{recent.map((p) => <ProductCard key={p.id} product={p} />)}</div></section>}
        <section className="wrap"><div className="head"><h2>Guides</h2><Link className="link" to="/guides">All guides</Link></div><GuideCards list={GUIDES.slice(0, 3)} /></section>
      </div>
    </>
  );
}
