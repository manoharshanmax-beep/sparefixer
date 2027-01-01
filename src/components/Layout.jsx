import { lazy, Suspense, useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { Bell, Bike, CalendarClock, Car, ChevronDown, Headset, GitCompareArrows, Heart, House, LayoutDashboard, LogOut, MapPin, Menu, Moon, Package, Plus, Search as Glass, ShoppingCart, Store as Shop, Sun, User, X } from 'lucide-react';
import { useStore } from '../context/Store.jsx';
import { MARK, WORD } from '../data/logo.js';
import { vehicleName } from '../services/fitment.js';
import { pageArrived, startGlide } from '../services/glide.js';
import { startLean } from '../services/lean.js';
import { AskStock } from './BuyButtons.jsx';
import { Dialog, Loading, Plate } from './ui.jsx';
import Language from './Language.jsx';
import Search from './Search.jsx';
import { looking, modelInAddress } from '../services/looking.js';
import { isSeller, missing, ROLES } from '../services/account.js';
import { AREA } from '../data/delivery.js';
import { later } from '../services/later.js';
import { LIVE } from '../services/live.js';

// Windows most visits never open. They are fetched right after the page itself, so they still open at once.
const LoginDialog = later(() => import('./LoginDialog.jsx')), VehiclePicker = later(() => import('./VehiclePicker.jsx')), PlacePicker = later(() => import('./PlacePicker.jsx')), ProfileDialog = later(() => import('./ProfileDialog.jsx'));
const Ask = LIVE ? lazy(() => import('../live/Dialogs.jsx').then((m) => ({ default: m.Ask }))) : null, Book = LIVE ? lazy(() => import('../live/Dialogs.jsx').then((m) => ({ default: m.Book }))) : null;

const Shapes = ({ of: [steel, red], view }) => <svg viewBox={view} aria-hidden="true"><path fill="currentColor" d={steel} /><path fill="var(--red)" d={red} /></svg>;
export const Logo = () => <Link to="/" className="logo" aria-label="Sparefixer home"><Shapes of={MARK} view="188 3 246 174" /><Shapes of={WORD} view="0 181 525 58" /></Link>;
const NAV = [['/parts', 'Look for parts'], ['/products', 'All products'], ['/brands', 'Vehicle brands'], ['/categories', 'Categories'], ['/shops', 'Shops'], ['/mechanics', 'Mechanics'], ['/maps', 'Maps']];

function AccountMenu({ close }) {
  const { account, signOut, notices, real } = useStore();
  const nav = useNavigate();
  const unread = notices.filter((n) => n.to === account.id && !n.read).length;
  const items = account.role === 'admin' ? [['/admin', LayoutDashboard, 'Admin dashboard']]
    : [...(isSeller(account) ? [['/seller', LayoutDashboard, 'Seller dashboard'], ['/seller/shops/new', Plus, 'Add my shop']] : []), ['/account', User, 'My account'], ['/account/orders', Package, 'My orders'], ...(LIVE ? [['/account/bookings', CalendarClock, 'Workshop bookings']] : []), ['/account/shops', Shop, 'Saved shops'], ...(account.roles?.includes('delivery_partner') ? [['/delivery', Bike, 'My deliveries']] : [])];
  return (
    <div className="menu" onClick={close}>
      <p className="small soft" style={{ padding: '8px 10px' }}>{account.name}<br />{real ? ROLES[account.role] : 'Demo account'}</p><hr />
      {items.map(([to, I, label]) => <Link key={to} to={to}><I size={17} />{label}</Link>)}
      <Link to="/notifications"><Bell size={17} />Notifications{unread > 0 && ` (${unread})`}</Link><hr />
      <button onClick={() => { signOut(); nav('/'); }}><LogOut size={17} />Sign out</button>
    </div>
  );
}

function Drawer({ close }) {
  const { account, theme, setTheme, setDialog } = useStore();
  return (
    <Dialog title="Menu" className="drawer" onClose={close}>
      <nav onClick={(e) => e.target.closest('a') && close()}>
        {NAV.map(([to, label]) => <Link key={to} to={to}>{label}</Link>)}<Link to="/service-centres">Service centres</Link><Link to="/support"><Headset size={18} aria-hidden="true" />Customer service</Link>
        <h2>Your account</h2>
        {account ? <Link to="/account">My account</Link> : <button onClick={() => { close(); setDialog({ name: 'login' }); }}>Sign in</button>}<Link to="/wishlist">Wishlist</Link><Link to="/compare">Compare</Link><Link to="/account/orders">My orders</Link>{!LIVE && <Link to="/request-part">Ask all shops for a part</Link>}
        <h2>Sparefixer</h2>
        <Link to={isSeller(account) ? '/seller' : '/sell'}>{isSeller(account) ? 'Seller dashboard' : 'Sell on Sparefixer'}</Link><Link to="/guides">Guides</Link><Link to="/help">Help centre</Link>
        <button onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}>{theme === 'dark' ? <Sun size={18} /> : <Moon size={18} />}{theme === 'dark' ? 'Light theme' : 'Dark theme'}</button>
      </nav><h2 className="h3" style={{ margin: '18px 0 10px' }}>Language</h2><Language />
    </Dialog>
  );
}

// The phone's menu, under the thumb. Not in the checkout, where only the next step matters.
function Tabs({ cartCount, menu, setMenu }) {
  const { account, notices, setDialog } = useStore(), { pathname } = useLocation();
  if (/^\/(checkout|payment)\b/.test(pathname)) return null;
  return (
    <nav className="tabs" aria-label="Quick menu">
      <NavLink to="/" end aria-label="Home"><House size={25} /></NavLink>
      <NavLink to="/parts" aria-label="Look for parts"><Glass size={25} /></NavLink>
      <NavLink to="/cart" aria-label={`Cart, ${cartCount} items`}><ShoppingCart size={25} />{cartCount > 0 && <span className="count" aria-hidden="true" key={cartCount}>{cartCount}</span>}</NavLink>
      <button aria-label="Open menu" onClick={() => setMenu('drawer')}><Menu size={26} /></button>
      {account ? <div className="account-wrap"><button aria-label={`Account menu for ${account.name}`} aria-expanded={menu === 'account'} onClick={() => setMenu(menu ? '' : 'account')}><span className="face">{account.name[0]?.toUpperCase() || <User size={18} />}</span>{notices.some((n) => n.to === account.id && !n.read) && <span className="dot" />}</button>{menu === 'account' && <AccountMenu close={() => setMenu('')} />}</div>
        : <button aria-label="Sign in" onClick={() => setDialog({ name: 'login' })}><User size={25} /></button>}
    </nav>
  );
}

function CompareTray() {
  const { data, update } = useStore();
  const { pathname } = useLocation();
  if (!data.compare.length || /^\/(compare|checkout|seller|admin|cart|payment|orders?|track-order|delivery|account)\b/.test(pathname)) return null;
  return <div className="tray"><span>{data.compare.length} of 4 to compare</span><span className="row-s"><Link className="btn sm" to="/compare">Compare</Link><button className="icon-btn" aria-label="Clear compare" onClick={() => update({ compare: [] })}><X size={18} /></button></span></div>;
}

export default function Layout() {
  const s = useStore();
  const nav = useNavigate();
  const { account, vehicle, clearVehicle, data, dialog, setDialog, place, theme, setTheme, toasts } = s;
  const [menu, setMenu] = useState(''); // 'account', 'drawer', 'place'
  const { pathname, search } = useLocation(), at = modelInAddress({ pathname, search });
  // Home and the list of brands start over; every other page keeps the last model looked at, and the vehicle someone is buying for.
  useEffect(() => { if (pathname === '/') clearVehicle(); }, [pathname, clearVehicle]);
  useEffect(() => { if (at || ['/', '/brands'].includes(pathname)) looking.at = at; }, [pathname, search]); // eslint-disable-line
  const [offline, setOffline] = useState(!navigator.onLine);
  useEffect(() => { window.scrollTo({ top: 0, behavior: 'instant' }); setMenu(''); }, [pathname]);
  useEffect(() => { const f = () => setOffline(!navigator.onLine); addEventListener('online', f); addEventListener('offline', f); return () => { removeEventListener('online', f); removeEventListener('offline', f); }; }, []);
  useEffect(() => { if (menu !== 'account') return; const f = (e) => !e.target.closest?.('.account-wrap') && setMenu(''); document.addEventListener('pointerdown', f); return () => document.removeEventListener('pointerdown', f); }, [menu]);
  const go = useNavigate();
  useEffect(startLean, []);
  useEffect(() => { const get = () => setTimeout(() => [LoginDialog, VehiclePicker, PlacePicker, ProfileDialog].forEach((w) => w.fetch()), 800); if (document.readyState === 'complete') get(); else addEventListener('load', get, { once: true }); }, []);
  useEffect(() => startGlide(go), [go]);
  useEffect(pageArrived, [pathname, search]);
  const cartCount = data.cart.reduce((n, l) => n + l.qty, 0);
  const query = pathname === '/search' ? new URLSearchParams(search).get('q') || '' : '';
  return (
    <>
      <a className="skip" href="#main">Skip to content</a>
      <div className="bar"><div className="wrap">{offline ? 'You are offline. Saved pages still work, but maps and new photos may not load.' : s.settings.notice || s.site.ordersOpen ? s.settings.notice || `Delivery in the ${AREA} area.${s.live ? ' Pick up at the shop anywhere.' : ''}` : s.live || s.online || !s.ready ? 'Test mode: Sparefixer is not open for real orders yet. Part numbers and printed MRPs come from makers’ lists.' : 'Demo store: orders and payments are not real yet. Part numbers and printed MRPs come from makers’ lists.'}</div></div>
      <header className="top">
        <div className="wrap">
          <div className="top-1">
            <button className="icon-btn burger" aria-label="Open menu" onClick={() => setMenu('drawer')}><Menu size={22} /></button>
            <Logo />
            <Search initial={query} />
            <div className="top-tools">
              <button className="my-vehicle" onClick={() => setDialog({ name: 'vehicle' })} aria-label={vehicle ? `Parts are shown for ${vehicleName(vehicle)}. Change` : at ? `${at.make} ${at.model}. Choose its year and engine` : 'Select your vehicle'}>{vehicle ? <Plate vehicle={vehicle} /> : <><Car size={20} /><span>{at ? `${at.make} ${at.model}` : 'Select your vehicle'}</span></>}</button>
              <Link className="icon-btn wish" to="/wishlist" aria-label={`Wishlist, ${data.wishlist.length} saved`}><Heart size={21} />{data.wishlist.length > 0 && <span className="count" aria-hidden="true">{data.wishlist.length}</span>}</Link>
              <Link className="icon-btn wish" to="/compare" aria-label={`Compare, ${data.compare.length} parts`}><GitCompareArrows size={21} />{data.compare.length > 0 && <span className="count" aria-hidden="true">{data.compare.length}</span>}</Link>
              <Link className="icon-btn" to="/cart" aria-label={`Cart, ${cartCount} items`}><ShoppingCart size={21} />{cartCount > 0 && <span className="count" aria-hidden="true" key={cartCount}>{cartCount}</span>}</Link>
              {account ? <div className="account-wrap" style={{ position: 'relative' }}><button className="icon-btn" aria-label={`Account menu for ${account.name}`} aria-expanded={menu === 'account'} onClick={() => setMenu(menu ? '' : 'account')}><User size={21} /></button>{menu === 'account' && <AccountMenu close={() => setMenu('')} />}</div>
                : <button className="icon-btn" onClick={() => setDialog({ name: 'login' })} aria-label="Sign in"><User size={21} /></button>}
            </div>
          </div>
          <nav className="nav" aria-label="Main">
            {NAV.map(([to, label]) => <NavLink key={to} to={to}>{label}</NavLink>)}
            <NavLink className="push row-s" to="/support"><Headset size={16} aria-hidden="true" />Customer service</NavLink>
            <button className="row-s" onClick={() => setMenu('place')}><MapPin size={16} />{place ? place.label : 'Set your location'}<ChevronDown size={14} /></button>
            <button aria-label={theme === 'dark' ? 'Use light theme' : 'Use dark theme'} onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}>{theme === 'dark' ? <Sun size={17} /> : <Moon size={17} />}</button>
            {account?.role === 'admin' ? <NavLink to="/admin">Admin dashboard</NavLink> : !isSeller(account) ? <NavLink to="/sell">Become a seller</NavLink> : <NavLink to="/seller">Seller dashboard</NavLink>}
          </nav>
        </div>
      </header>
      <main id="main" tabIndex={-1} style={{ outline: 'none' }}>{LIVE && pathname === '/' && s.site.banners?.length > 0 && <div className="wrap stack-s" style={{ paddingTop: 16 }}>{s.site.banners.map((b) => <Banner key={b.id} b={b} />)}</div>}<Suspense fallback={<div className="wrap page"><Loading /></div>}><Outlet /></Suspense></main>
      <Footer />
      <CompareTray />
      <Tabs cartCount={cartCount} menu={menu} setMenu={setMenu} />
      {menu === 'drawer' && <Drawer close={() => setMenu('')} />}
      <Suspense fallback={null}>
      {menu === 'place' && <Dialog title="Where are you?" onClose={() => setMenu('')}><PlacePicker onDone={() => setMenu('')} /></Dialog>}
      {s.ready && account && !dialog && !/^\/(sell|checkout|payment|order\/)/.test(pathname) && missing(account).length > 0 && <ProfileDialog key={account.id} />}
      {dialog?.name === 'vehicle' && <VehicleDialog />}
      {dialog?.name === 'login' && <LoginDialog reason={dialog.reason} step={dialog.step} start={dialog.who} forgot={dialog.forgot} onClose={() => { setDialog(null); dialog.onCancel?.(); }} onDone={(a) => { setDialog(dialog.then || null); if (dialog.next) nav(dialog.next); else if (!dialog.reason && a.role !== 'customer') nav(a.role === 'admin' ? '/admin' : '/seller'); }} />}
      </Suspense>
      {!LIVE && dialog?.name === 'ask' && <AskStock product={dialog.product} vehicle={dialog.vehicle} about={dialog.about} onClose={() => setDialog(null)} />}
      {LIVE && dialog?.name === 'ask' && <Suspense fallback={null}><Ask product={dialog.product} shop={dialog.shop} vehicle={dialog.vehicle} about={dialog.about === 'quote' || dialog.about === 'price' ? 'quote' : 'stock'} onClose={() => setDialog(null)} /></Suspense>}
      {LIVE && dialog?.name === 'book' && <Suspense fallback={null}><Book shop={dialog.shop} onClose={() => setDialog(null)} /></Suspense>}
      <div className="toasts" role="status" aria-live="polite">{toasts.map((t) => <div key={t.id} className="toast"><span>{t.text}</span>{t.action && <Link to={t.action.to}>{t.action.label}</Link>}</div>)}</div>
    </>
  );
}

const Banner = ({ b }) => <section className="sheet row" style={{ flexWrap: 'nowrap', gap: 16 }}>{b.image && <span className="photo" style={{ width: 96, height: 72, flex: 'none' }}><img src={b.image} alt="" /></span>}<div><h2 className="h3">{b.title}</h2>{b.text && <p className="soft">{b.text}</p>}{b.link && <Link className="link" to={b.link}>See more</Link>}</div></section>;
function VehicleDialog() {
  const { vehicle, dialog, setDialog, pickVehicle, clearVehicle, toast } = useStore(), nav = useNavigate(), { pathname } = useLocation();
  // Opened for a model: only what is still missing is asked, not its type, make and name again.
  const [start] = useState(() => dialog.start || looking.at);
  const done = (v) => { const then = dialog.then; looking.at = null; setDialog(null); pickVehicle(v); if (then) then(v); else if (pathname === '/') nav('/parts'); else toast(`Showing parts for ${vehicleName(v)}`, { label: 'See parts', to: '/parts' }); };
  return (
    <Dialog className="wide" title={start ? `${start.make} ${start.model}` : vehicle ? 'Change vehicle' : 'Select your vehicle'} onClose={() => setDialog(null)}>
      <div className="stack">{vehicle && !dialog.then && <div className="between"><Plate vehicle={vehicle} /><button className="btn line sm" onClick={() => { clearVehicle(); setDialog(null); toast('Parts for every vehicle are shown.'); }}>Show all vehicles</button></div>}
        <VehiclePicker start={start || undefined} quick={dialog.quick} onDone={done} /></div>
    </Dialog>
  );
}

function Footer() {
  const { account, online } = useStore();
  const col = (title, links) => <div><h2>{title}</h2><ul>{links.map(([to, label]) => <li key={to}><Link to={to}>{label}</Link></li>)}</ul></div>;
  return (
    <footer className="foot"><div className="wrap">
      <div className="foot-cols">
        <div><Logo /><p className="measure" style={{ maxWidth: '34ch' }}>Find the right part. Fix it right. Spare parts, shops and mechanics for vehicles on Indian roads.</p></div>
        {col('Find parts', [['/parts', 'Look for parts'], ['/products', 'All products'], ['/brands', 'Vehicle brands'], ['/categories', 'Categories'], ...(LIVE ? [] : [['/request-part', 'Ask all shops for a part']]), ['/guides', 'Guides']])}
        {col('Near you', [['/shops', 'Shops'], ['/mechanics', 'Mechanics'], ['/service-centres', 'Service centres'], ['/maps', 'Sparefixer Maps']])}
        {col('Company', [['/about', 'About us'], [isSeller(account) ? '/seller' : '/sell', 'Sell on Sparefixer'], ['/admin', online ? 'Admin' : 'Admin demo']])}
        {col('Help', [['/support', 'Customer service'], ['/help', 'Help centre'], ['/faq', 'Common questions'], ['/account/orders', 'Track an order'], ['/shipping', 'Shipping and delivery'], ['/returns', 'Returns and refunds']])}
      </div>
      <div className="foot-lang"><Language /></div>
      <div className="foot-end"><span>© {new Date().getFullYear()} Sparefixer. Maker names and logos belong to their owners and are used to identify vehicles and parts.</span><span className="row"><Link to="/privacy">Privacy</Link><Link to="/terms">Terms</Link><a href="https://www.instagram.com/sparefixer/" rel="noopener">Instagram</a></span></div>
    </div></footer>
  );
}
