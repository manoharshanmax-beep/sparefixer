import { Component, StrictMode, useSyncExternalStore } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import '@fontsource-variable/archivo/wdth.css';
import './styles/fonts.css';
import './styles/app.css';
import { StoreProvider } from './context/Store.jsx';
import { LiveStoreProvider } from './live/LiveStore.jsx';
import { LIVE } from './services/live.js';
import { load } from './services/storage.js';
import { language, onLanguage, setLanguage } from './i18n/index.js';
import App, { firstPage } from './App.jsx';

// Accounts and sign-in belong to one address. Cloudflare also runs this project at two addresses of its own, and sparefixer-web has a database
// of its own: nobody's password works there.
if (/^(www\.sparefixer\.com|sparefixer-web(site)?\.[\w-]+\.workers\.dev)$/.test(location.hostname)) location.replace('https://sparefixer.com' + location.pathname + location.search + location.hash);

// Links from the old site used #/shop style addresses.
const OLD = { shop: '/products', sellers: '/shops', workshops: '/mechanics', blog: '/guides', sell: '/sell', wishlist: '/wishlist', about: '/about', track: '/account/orders', cart: '/cart', compare: '/compare', admin: '/admin', seller: '/seller', account: '/account' };
const old = location.hash.match(/^#\/([a-z]+)/);
if (old && OLD[old[1]]) history.replaceState(null, '', import.meta.env.BASE_URL.replace(/\/$/, '') + OLD[old[1]]);

const Provider = LIVE ? LiveStoreProvider : StoreProvider;

class Guard extends Component {
  state = {};
  static getDerivedStateFromError(error) { return { error }; }
  render() {
    if (!this.state.error) return this.props.children;
    return <div className="wrap page"><div className="empty"><h1>This page stopped working</h1><p>Reload to try again. Your cart and shops are safe in this browser.</p><button className="btn" onClick={() => location.reload()}>Reload the page</button><a className="link" href={import.meta.env.BASE_URL}>Go to the homepage</a></div></div>;
  }
}
// Another language builds the pages again, while the store keeps the cart, the sign-in and the open window.
const Pages = () => <App key={useSyncExternalStore(onLanguage, language)} />;
// The chosen language comes first, so no page starts in English and changes.
Promise.all([setLanguage(load('lang', 'en')).catch(() => {}), Promise.race([firstPage(), new Promise((ok) => setTimeout(ok, 2000))])]).finally(() => createRoot(document.getElementById('root')).render(
  <StrictMode><Guard><BrowserRouter basename={import.meta.env.BASE_URL}><Provider><Pages /></Provider></BrowserRouter></Guard></StrictMode>,
));
if (import.meta.env.PROD && 'serviceWorker' in navigator) addEventListener('load', () => navigator.serviceWorker.register(import.meta.env.BASE_URL + 'sw.js').catch(() => {}));
