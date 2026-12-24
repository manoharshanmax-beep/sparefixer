import { AREA } from '../data/delivery.js';
import { Link, useParams } from 'react-router-dom';
import { GUIDES } from '../data/guides.js';
import { GuideCards, Note, PartPic, useSeo } from '../components/ui.jsx';
import NotFound from './NotFound.jsx';

const Page = ({ title, children, seo }) => { useSeo(title, seo || ''); return <div className="wrap page"><div className="prose"><h1>{title}</h1>{children}</div></div>; };
const Draft = () => <Note kind="warn">Draft. Sparefixer has not published this policy yet. The points marked “to confirm” must be filled in and checked before real orders open.</Note>;

export const About = () => <Page title="About Sparefixer" seo="Sparefixer helps vehicle owners in India find the right spare part by vehicle and part number.">
  <p>Sparefixer helps vehicle owners in India find the right spare part. You choose the vehicle, we show the part numbers that makers list for it, and you decide whether to buy it here or take the number to a shop near you.</p>
  <h2>How we show fit</h2><p>A green tick means the maker’s own record names your exact variant. An amber note means the maker lists your model, but the number on your old part still needs checking. If no record names your vehicle, we say so and hide the price.</p>
  <h2>Where the information comes from</h2><p>Part numbers and printed MRPs come from lists published by Maruti Suzuki, Bosch, SKF and NGK. Each part page links to its source. Shops on the map come from OpenStreetMap and Overture Maps, which are public listings and not Sparefixer sellers.</p>
  <h2>What is still a demo</h2><p>Accounts, orders and payments are demonstrations stored in your browser. No money is taken and nothing is delivered.</p><p><Link className="link" to="/contact">Contact us</Link></p></Page>;
export const Contact = () => <Page title="Contact us" seo="Email, phone and Instagram contacts for Sparefixer.">
  <p>Questions about a part, a listing or selling on Sparefixer.</p><dl className="dl" style={{ fontSize: 16 }}><dt>Email</dt><dd><a className="link" href="mailto:manohar@sparefixer.com">manohar@sparefixer.com</a></dd><dt>Phone</dt><dd><a className="link" href="tel:+919626750414">+91 96267 50414</a></dd><dt>WhatsApp</dt><dd><a className="link" href="https://wa.me/919626750414" target="_blank" rel="noopener noreferrer">Message this number</a></dd><dt>Instagram</dt><dd><a className="link" href="https://www.instagram.com/sparefixer/" target="_blank" rel="noopener noreferrer">@sparefixer</a></dd></dl>
  <p className="soft">When you ask about a part, include your vehicle’s model, year and engine, and the number printed on the old part.</p></Page>;
const QA = [
  ['Why can I not see prices?', 'Prices appear after you choose your vehicle, and only for parts listed for it. This stops people buying a part that does not fit.'],
  ['What does “check the part number” mean?', 'The maker lists the part for your model, but the same model can use different parts by engine, gearbox or production month. Compare the number with the one on your old part before you buy.'],
  ['Is the price shown what I will pay?', 'Most catalogue parts show the MRP printed in the maker’s list, and some of those lists are from an earlier year. Shops set their own selling price, which is labelled “Seller price”. Every price is confirmed by phone before a part is sent.'],
  ['Can I buy a part that has no price?', 'Yes. Add it to your cart like any other part. Its price is confirmed by phone before anything is sent, and you can cancel.'],
  ['How do I pay, and where do you deliver?', `Cash on delivery, in the ${AREA} area.`],
  ['Are orders real?', 'Not yet. Checkout is a demonstration. No payment is taken and nothing is delivered.'],
  ['Are the pictures real photos?', 'The large pictures are our own 3D pictures of a typical part of that kind, so yours may look different. When we hold the maker’s photo of that exact number, it is the second picture on the product page. Photos added by a shop come first.'],
  ['Why does my vehicle have only a few part numbers?', 'Every vehicle here lists the kinds of parts it uses. A part number appears only when a maker’s own list names your model. For the rest, take your old part to a shop and match its number.'],
  ['Are the shops on the map checked by Sparefixer?', 'No. Public listings come from OpenStreetMap and Overture Maps. Call before you travel. On the whole map, orange pins are demo shops registered in this browser.'],
  ['Can other people see the shop I registered?', 'Not yet. It is saved in your browser and visible to every demo account there. It will be visible on other devices once the backend is added.'],
  ['How do I remove my data?', 'Open your profile and delete the demo account, or clear this site’s data in your browser settings.'],
];
export const Faq = () => <Page title="Common questions" seo="Answers about fit, prices, orders and shops on Sparefixer."><div className="faq">{QA.map(([q, a]) => <details key={q}><summary>{q}</summary><p>{a}</p></details>)}</div></Page>;
export const Help = () => <Page title="Help centre" seo="Help with finding parts, orders and selling on Sparefixer.">
  <h2>Finding a part</h2><ul className="stack-s"><li><Link className="link" to="/vehicle">Choose or change your vehicle</Link></li><li><Link className="link" to="/guides/find-the-right-part">How to find the right part</Link></li><li><Link className="link" to="/guides/oem-or-aftermarket">Genuine or aftermarket</Link></li></ul>
  <h2>Orders</h2><ul className="stack-s"><li><Link className="link" to="/account/orders">Track or cancel a demo order</Link></li><li><Link className="link" to="/shipping">Shipping and delivery</Link></li><li><Link className="link" to="/returns">Returns and refunds</Link></li></ul>
  <h2>Shops and mechanics</h2><ul className="stack-s"><li><Link className="link" to="/shops">Find a shop near you</Link></li><li><Link className="link" to="/sell">Add your own shop</Link></li></ul>
  <h2>If location does not work</h2><p>Allow location for this site from the icon beside the address bar, and turn on location on your phone. You can also type a town or pick a point on the map.</p>
  <p>Still stuck? <Link className="link" to="/contact">Contact us</Link> or read the <Link className="link" to="/faq">common questions</Link>.</p></Page>;
export const Privacy = () => <Page title="Privacy"><Draft />
  <h2>What this preview stores</h2><p>Your vehicles, cart, wishlist, addresses, demo accounts, orders, shops and photos are stored in your own browser. This version has no Sparefixer server that receives them. We do not ask for passwords or card details.</p>
  <h2>Location</h2><p>Your browser asks before sharing your location. We use it to sort shops by distance and keep the last place you used in your browser. When you use the map, your area is sent to map services to fetch listings, addresses, routes and map images.</p>
  <h2>Outside services</h2><p>Map images, place search and live listings come from OpenStreetMap services. Driving routes come from the OSRM demo service. Directions open Google Maps. Each has its own privacy policy.</p>
  <h2>To confirm</h2><p>Legal name and address of the business, data retention periods, grievance officer, and how to request deletion once accounts move to a server.</p></Page>;
export const Terms = () => <Page title="Terms and conditions"><Draft />
  <h2>Using this preview</h2><p>This version is a demonstration. Orders placed here are not contracts of sale, no payment is taken, and nothing is delivered.</p>
  <h2>Fitment information</h2><p>Fit details are copied from makers’ published lists and can contain errors or be out of date. Always match the part number and check with a qualified mechanic before fitting safety parts such as brakes and steering.</p>
  <h2>Names and logos</h2><p>Vehicle and part makers’ names and logos belong to their owners and are used to identify products. Their use does not mean they endorse Sparefixer.</p>
  <h2>To confirm</h2><p>Seller agreement, commission, liability, governing law and dispute process.</p></Page>;
export const Shipping = () => <Page title="Shipping and delivery"><Draft /><p>Sparefixer is set up to deliver in the {AREA} area, with cash on delivery. The shop is still a demo, so orders placed now do not ship.</p><h2>To confirm</h2><p>Delivery times, charges, who ships the part (Sparefixer or the shop), and what happens when a delivery fails.</p><p>To get a part today, <Link className="link" to="/shops">find a parts shop near you</Link>.</p></Page>;
export const Returns = () => <Page title="Returns and refunds"><Draft /><p>Demo orders take no payment, so there is nothing to refund. You can cancel a demo order from <Link className="link" to="/account/orders">My orders</Link> before it ships.</p><h2>To confirm</h2><p>Return window, condition of returned parts, parts that cannot be returned (for example fitted electrical parts), who pays return shipping, and refund times.</p></Page>;
export function Guides() { useSeo('Guides', 'Short guides on choosing, checking and fitting spare parts.'); return <div className="wrap page stack-l"><h1>Guides</h1><GuideCards list={GUIDES} /></div>; }
export function Guide() { const g = GUIDES.find((x) => x.id === useParams().id); if (!g) return <NotFound title="We could not find that guide" to="/guides" action="All guides" />; return <Page title={g.title} seo={g.excerpt}><p style={{ fontSize: 18 }}>{g.excerpt}</p><div className="stage guide-pic"><PartPic pic={g.pic} eager /></div>{g.body.map((b) => <p key={b}>{b}</p>)}<p><Link className="link" to="/parts">Look for parts for your vehicle</Link></p></Page>; }
