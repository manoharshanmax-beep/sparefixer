/* SpareFixer SEO - shared helpers (browser + Node).
   One source of truth for URL slugs, per-route titles, descriptions and indexability,
   so the server-rendered <head> and client-side navigation always agree. */
(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.SFShared = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const slugify = (s) => String(s || '').toLowerCase().replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  const productSlug = (p) => slugify(p.brand + ' ' + p.name) + '-' + p.id;
  const productPath = (p) => '/product/' + productSlug(p);
  const categoryPath = (c) => '/category/' + (c.id || c);
  /* ids never contain '-', so the id is whatever follows the last hyphen */
  const idFromSlug = (slug) => String(slug || '').slice(String(slug || '').lastIndexOf('-') + 1);

  const MONTHS = { jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11 };
  function isoDate(s) {
    const m = /^(\d{1,2})\s+([A-Za-z]{3})[a-z]*\s+(\d{4})$/.exec(String(s || '').trim());
    if (!m || !(m[2].toLowerCase() in MONTHS)) return '';
    return new Date(Date.UTC(+m[3], MONTHS[m[2].toLowerCase()], +m[1])).toISOString().slice(0, 10);
  }

  function clip(s, n) {
    s = String(s || '').replace(/\s+/g, ' ').trim();
    if (s.length <= n) return s;
    const cut = s.slice(0, n - 1);
    return cut.slice(0, Math.max(cut.lastIndexOf(' '), n - 25)).replace(/[,;:.\-\s]+$/, '') + '…';
  }

  /* 'Make|Model,Model|from-to|fuel' -> readable fitment summary */
  function fitSummary(p, max) {
    if (p.universal) return '';
    const parts = (p.fits || []).map((r) => {
      const [mk, md, yrs] = r.split('|');
      return mk + ' ' + md.split(',').join(', ') + (yrs && yrs !== '*' ? ' (' + yrs.replace('-', '–') + ')' : '');
    });
    return clip(parts.join('; '), max || 110);
  }

  const PRIVATE_ROUTES = ['wishlist', 'checkout', 'track', 'seller-dashboard', 'admin'];
  const NOINDEX_ALL = 'noindex,nofollow';
  const NOINDEX = 'noindex,follow';
  const INDEX = 'index,follow,max-image-preview:large,max-snippet:-1';

  /* Resolve a URL path to its SEO identity. cfg.catalog is 'demo' | 'live'. */
  function resolve(pathname, DATA, cfg) {
    const live = cfg && cfg.catalog === 'live';
    const path = ('/' + String(pathname || '/').split('?')[0].split('#')[0].replace(/\/{2,}/g, '/')).replace(/^\/\//, '/');
    const trimmed = path.length > 1 ? path.replace(/\/+$/, '') : path;
    const parts = trimmed.split('/').filter(Boolean);
    const [seg, param] = parts;
    const base = (type, o) => Object.assign({ type, status: 200, path: trimmed, canonical: trimmed, robots: INDEX, ogType: 'website' }, o);
    const demoRobots = live ? INDEX : NOINDEX;

    if (parts.length === 0) return base('home', {
      title: 'Car & Bike Spare Parts Online in India | SpareFixer',
      description: 'Find spare parts that fit your exact car, SUV, bike or scooter. Check fitment by model and year and locate parts shops and mechanics near you in Tamil Nadu.'
    });
    if (parts.length === 1 && seg === 'shop') return base('shop', {
      title: 'Shop Car & Bike Spare Parts Online | SpareFixer',
      description: 'Browse brake, engine, filter, battery, suspension and electrical spare parts for cars, SUVs, bikes and scooters, with fitment checked against your vehicle.',
      robots: demoRobots
    });
    if (parts.length === 2 && seg === 'category') {
      const c = DATA.categories.find((x) => x.id === param);
      if (!c) return base('notfound', { status: 404, robots: NOINDEX_ALL, title: 'Page not found | SpareFixer', description: 'This page could not be found.' });
      return base('category', {
        entity: c,
        title: c.name + ' Spare Parts for Cars & Bikes | SpareFixer',
        description: clip('Browse ' + c.name.toLowerCase() + ' spare parts (' + c.blurb.toLowerCase() + ') for cars, SUVs, bikes and scooters. Check fitment for your exact vehicle before you buy.', 158),
        robots: demoRobots
      });
    }
    if (parts.length === 2 && seg === 'product') {
      const id = idFromSlug(param);
      const p = DATA.products.find((x) => x.id === id);
      if (!p) return base('notfound', { status: 404, robots: NOINDEX_ALL, title: 'Page not found | SpareFixer', description: 'This page could not be found.' });
      const canonical = productPath(p);
      const cat = DATA.categories.find((x) => x.id === p.cat);
      const fit = fitSummary(p, 70);
      return base('product', {
        entity: p, category: cat, canonical, ogType: 'product',
        redirect: canonical !== trimmed ? canonical : undefined,
        title: (function () { const full = p.brand + ' ' + p.name + ' – ' + p.partNo + ' | SpareFixer'; return full.length <= 60 ? full : clip(p.brand + ' ' + p.name, 47) + ' | SpareFixer'; })(),
        description: clip(p.about + (fit ? ' Fits ' + fit + '.' : ' Universal fitment – confirm the spec for your vehicle.') + ' Part no. ' + p.partNo + '.', 158),
        robots: demoRobots
      });
    }
    if (parts.length === 1 && seg === 'sellers') return base('sellers', {
      title: 'Spare Parts Sellers in India | SpareFixer',
      description: 'Meet the auto parts sellers listing on SpareFixer, with their city, specialities and typical response times.',
      robots: demoRobots
    });
    if (parts.length === 2 && seg === 'seller') {
      const s = DATA.sellers.find((x) => x.id === param);
      if (!s) return base('notfound', { status: 404, robots: NOINDEX_ALL, title: 'Page not found | SpareFixer', description: 'This page could not be found.' });
      return base('seller', {
        entity: s,
        title: clip(s.name + ' – ' + s.city + ' Auto Parts Seller', 47) + ' | SpareFixer',
        description: clip(s.name + ' in ' + s.city + ': ' + s.focus + '. ' + s.about, 158),
        robots: demoRobots
      });
    }
    if (parts.length === 1 && seg === 'workshops') return base('workshops', {
      title: 'Auto Spare Parts Shops & Mechanics Near You | SpareFixer',
      description: 'Use your location to find auto spare parts shops, garages and mechanics nearby, see them on a map and get driving directions across Tamil Nadu.'
    });
    if (parts.length === 1 && seg === 'blog') return base('blog', {
      title: 'Car & Bike Parts Guides and Tips | SpareFixer Garage',
      description: 'Practical guides on choosing spare parts, checking fitment and maintaining your car or bike, written for owners and workshops in India.'
    });
    if (parts.length === 2 && seg === 'blog') {
      const a = DATA.blog.find((x) => x.id === param);
      if (!a) return base('notfound', { status: 404, robots: NOINDEX_ALL, title: 'Page not found | SpareFixer', description: 'This page could not be found.' });
      return base('article', {
        entity: a, ogType: 'article',
        title: clip(a.title, 46) + ' | SpareFixer',
        description: clip(a.excerpt, 158)
      });
    }
    if (parts.length === 1 && seg === 'about') return base('about', {
      title: 'About SpareFixer | Fitment-First Auto Parts Marketplace',
      description: 'SpareFixer helps Indian vehicle owners and workshops find spare parts built around their exact make, model, year and variant.'
    });
    if (parts.length === 1 && seg === 'sell') return base('sell', { robots: demoRobots,
      title: 'Sell Auto Spare Parts Online in India | SpareFixer',
      description: 'List your spare parts on SpareFixer and reach buyers who already know their vehicle. Create a seller account and add products with fitment details.'
    });
    if (parts.length >= 1 && PRIVATE_ROUTES.includes(seg) && parts.length <= 2) return base(seg, {
      robots: NOINDEX_ALL,
      title: { wishlist: 'Your Wishlist', checkout: 'Checkout', track: 'Track Your Order', 'seller-dashboard': 'Seller Dashboard', admin: 'Admin' }[seg] + ' | SpareFixer',
      description: 'Private SpareFixer page.'
    });
    return base('notfound', { status: 404, robots: NOINDEX_ALL, title: 'Page not found | SpareFixer', description: 'This page could not be found.' });
  }

  return { slugify, productSlug, productPath, categoryPath, idFromSlug, isoDate, clip, fitSummary, resolve, PRIVATE_ROUTES };
});
