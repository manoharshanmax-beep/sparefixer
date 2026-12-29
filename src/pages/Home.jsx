import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { useStore } from '../context/Store.jsx';
import { TYPES } from '../data/types.js';
import { GROUPED, kindsIn, MAIN } from '../data/categories.js';
import { onePerPart, samePart } from '../services/catalogue.js';
import { canBuy } from '../services/fitment.js';
import { EMAIL, PHONE } from '../data/contact.js';
import { GUIDES } from '../data/guides.js';
import ProductCard from '../components/ProductCard.jsx';
import { Cards } from '../components/Listing.jsx';
import { GuideCards, LoadError, Loading, MakeLogo, PartPic, ShopScene, useSeo, VehiclePic } from '../components/ui.jsx';
import HeroScene from '../components/HeroScene.jsx';
import NearbyStrip from '../components/NearbyStrip.jsx';
import SeeThrough from '../components/SeeThrough.jsx';

const MAKES = [['Maruti Suzuki', 'car'], ['Hyundai', 'car'], ['Tata', 'car'], ['Mahindra', 'suv'], ['Toyota', 'car'], ['Honda', 'car'], ['Kia', 'suv'], ['Hero', 'bike'], ['Honda', 'bike', 'Honda two-wheelers'], ['TVS', 'bike'], ['Bajaj', 'bike'], ['Royal Enfield', 'bike'], ['Yamaha', 'bike'], ['Ashok Leyland', 'truck']];

function Hero() {
  const { setDialog } = useStore();
  return (
    <section className="hero"><HeroScene />
      <div className="wrap hero-copy"><h1><span>Find the</span><span>right part.</span><span>Fix it right.</span></h1>
        <p>Choose your vehicle to see every part it uses, the maker’s part numbers, and the shops near you.</p>
        <div className="row"><button className="btn" onClick={() => setDialog({ name: 'vehicle' })}>Choose my vehicle</button><Link className="btn line" to="/categories">Browse parts</Link></div></div>
    </section>
  );
}

export default function Home() {
  const { listed, data, productById, catalogue, online } = useStore();
  useSeo('', '', { schema: { '@context': 'https://schema.org', '@graph': [{ '@type': 'Organization', name: 'Sparefixer', url: 'https://sparefixer.com', email: EMAIL, telephone: PHONE, sameAs: ['https://www.instagram.com/sparefixer/'] }, { '@type': 'WebSite', name: 'Sparefixer', url: 'https://sparefixer.com', potentialAction: { '@type': 'SearchAction', target: 'https://sparefixer.com/search?q={q}', 'query-input': 'required name=q' } }] } });
  // What can be bought now. When nothing can, one part from each category, so the row shows a real spread.
  const shelf = useMemo(() => {
    const now = listed.filter(canBuy); if (now.length) return now.slice(0, 5);
    const seen = new Set(), first = listed.filter((p) => !seen.has(p.cat) && seen.add(p.cat));
    return [...first, ...listed.filter((p) => !first.includes(p))].slice(0, 5);
  }, [listed]), sale = shelf.some(canBuy);
  const recent = onePerPart(data.recent.map((id) => productById.get(id)).filter((p) => p && !shelf.some((x) => samePart(x, p)))).slice(0, 5);
  const drive = <section className="bays wrap"><div><h2>What do you drive?</h2>
          <div className="drive">{TYPES.map((t) => <Link key={t.id} to={`/brands?type=${t.id}`}><VehiclePic type={t.id} photo={t.photo} /><span>{t.label}</span></Link>)}</div></div></section>;
  const forYou = <section className="wrap"><div className="head"><h2>{sale ? 'Ready to buy' : 'From the catalogue'}</h2><Link className="link" to="/products">See all</Link></div>
          {catalogue.error ? <LoadError retry={catalogue.retry} /> : catalogue.loading ? <Loading rows={2} /> : sale ? <div className="grid five">{shelf.map((p) => <ProductCard key={p.id} product={p} />)}</div> : <Cards list={shelf} className="grid five" />}</section>;
  return (
    <>
      <Hero />
      <div className="floors">
        {drive}
        {sale && forYou}
        <section className="wrap home-cats"><div className="head"><h2>Shop by part</h2><Link className="link" to="/categories">Every part</Link></div>
          <div className="tiles">{GROUPED.slice(0, MAIN).map((g) => [g, kindsIn(g)]).filter(([, kinds]) => kinds.length).map(([g, kinds]) => <Link key={g.id} className="tile" to={`/categories/${g.id}`}><span className="tile-pic"><PartPic pic={g.pic} /></span><span className="tile-name">{g.name}<small>{kinds.slice(0, 3).join(', ')}</small></span></Link>)}</div></section>
        <SeeThrough />
        <div className="wrap"><NearbyStrip /></div>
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
