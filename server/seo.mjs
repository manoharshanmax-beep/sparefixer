import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';

const require = createRequire(import.meta.url);
const S = require('../seo-shared.js');
const DATA = require('../data.js');
export const config = JSON.parse(readFileSync(new URL('../seo.config.json', import.meta.url), 'utf8'));
if (process.env.SEO_CATALOG) config.catalog = process.env.SEO_CATALOG; /* 'live' | 'demo' - overrides seo.config.json (used by tests) */

const SITE = (process.env.SITE_URL || config.siteUrl).replace(/\/+$/, '');
const live = config.catalog === 'live';
const abs = (p) => (/^https?:\/\//.test(p) ? p : SITE + (p.startsWith('/') ? p : '/' + p));
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const jsonLd = (o) => `<script type="application/ld+json">${JSON.stringify(o).replace(/</g, '\\u003c')}</script>`;
const compact = (o) => JSON.parse(JSON.stringify(o, (k, v) => (v === '' || v == null || (Array.isArray(v) && !v.length) ? undefined : v)));

export const siteUrl = SITE;
export const resolve = (pathname) => S.resolve(pathname, DATA, config);

/* ----------------------------- structured data ----------------------------- */
function organization() {
  const o = config.organization || {};
  return compact({
    '@type': 'Organization',
    '@id': SITE + '/#organization',
    name: config.siteName,
    legalName: o.legalName,
    url: SITE + '/',
    logo: abs('/assets/icons/logo-mark.svg'),
    foundingDate: o.foundingYear,
    sameAs: o.sameAs,
    areaServed: (o.areaServed || []).map((a) => ({ '@type': a === 'India' ? 'Country' : 'AdministrativeArea', name: a })),
    contactPoint: o.phone || o.email ? [{ '@type': 'ContactPoint', contactType: 'customer support', telephone: o.phone, email: o.email, areaServed: 'IN', availableLanguage: ['English', 'Tamil'] }] : undefined
  });
}
const website = () => ({ '@type': 'WebSite', '@id': SITE + '/#website', url: SITE + '/', name: config.siteName, inLanguage: 'en-IN', publisher: { '@id': SITE + '/#organization' } });

function breadcrumb(route) {
  const crumbs = [{ name: 'Home', path: '/' }];
  if (route.type === 'category') crumbs.push({ name: 'Shop', path: '/shop' }, { name: route.entity.name, path: route.canonical });
  else if (route.type === 'product') {
    crumbs.push({ name: 'Shop', path: '/shop' });
    if (route.category) crumbs.push({ name: route.category.name, path: S.categoryPath(route.category) });
    crumbs.push({ name: route.entity.brand + ' ' + route.entity.name, path: route.canonical });
  } else if (route.type === 'article') crumbs.push({ name: 'Garage guides', path: '/blog' }, { name: route.entity.title, path: route.canonical });
  else if (route.type === 'seller') crumbs.push({ name: 'Sellers', path: '/sellers' }, { name: route.entity.name, path: route.canonical });
  else if (route.type !== 'home') crumbs.push({ name: route.title.split(' | ')[0], path: route.canonical });
  if (crumbs.length < 2) return null;
  return { '@type': 'BreadcrumbList', itemListElement: crumbs.map((c, i) => ({ '@type': 'ListItem', position: i + 1, name: c.name, item: abs(c.path) })) };
}

export const productImageUrl = (p) => abs(p.image || `/assets/images/products/${p.id}-1.svg`);

function productSchema(p, route) {
  const seller = DATA.sellers.find((s) => s.id === p.seller);
  const offer = {
    '@type': 'Offer', url: abs(route.canonical), priceCurrency: config.merchant.currency, price: Number(p.price).toFixed(2),
    itemCondition: 'https://schema.org/NewCondition',
    availability: p.stock > 0 ? 'https://schema.org/InStock' : 'https://schema.org/OutOfStock',
    seller: seller ? { '@type': 'Organization', name: seller.name } : undefined
  };
  const o = {
    '@type': 'Product', '@id': abs(route.canonical) + '#product', name: p.brand + ' ' + p.name, description: p.about,
    sku: p.partNo, mpn: p.partNo, gtin: p.gtin, image: [productImageUrl(p)], brand: { '@type': 'Brand', name: p.brand },
    category: route.category && route.category.name, offers: offer
  };
  /* Ratings are emitted ONLY when explicitly enabled in seo.config.json (schema.emitRatings) because they must come from real, verifiable customer reviews. */
  if (config.schema && config.schema.emitRatings && p.rating && p.count) o.aggregateRating = { '@type': 'AggregateRating', ratingValue: p.rating, reviewCount: p.count };
  return compact(o);
}

function schemaFor(route) {
  const graph = [organization(), website()];
  const b = breadcrumb(route);
  if (b) graph.push(b);
  if (route.type === 'article') {
    const a = route.entity;
    graph.push(compact({
      '@type': 'Article', '@id': abs(route.canonical) + '#article', headline: a.title, description: a.excerpt, inLanguage: 'en-IN',
      datePublished: S.isoDate(a.date), image: [abs(`/assets/images/blog/${a.id}.svg`)], mainEntityOfPage: abs(route.canonical),
      author: { '@id': SITE + '/#organization' }, publisher: { '@id': SITE + '/#organization' }
    }));
  }
  if (live && route.type === 'product') graph.push(productSchema(route.entity, route));
  if (live && route.type === 'category') {
    graph.push({
      '@type': 'CollectionPage', '@id': abs(route.canonical) + '#collection', name: route.entity.name + ' spare parts', url: abs(route.canonical),
      mainEntity: { '@type': 'ItemList', itemListElement: DATA.products.filter((p) => p.cat === route.entity.id).map((p, i) => ({ '@type': 'ListItem', position: i + 1, url: abs(S.productPath(p)) })) }
    });
  }
  return jsonLd({ '@context': 'https://schema.org', '@graph': graph });
}

/* ----------------------------- crawlable fallback content ----------------------------- */
const link = (path, text) => `<a href="${esc(path)}">${esc(text)}</a>`;
const inr = (n) => '₹' + Number(n).toLocaleString('en-IN');

function prerender(route) {
  const t = route.type;
  const cats = DATA.categories;
  const nav = `<nav aria-label="Site sections"><ul>${[['/shop', 'Shop spare parts'], ['/workshops', 'Find shops and mechanics near you'], ['/blog', 'Garage guides'], ['/about', 'About SpareFixer'], ['/sell', 'Sell on SpareFixer']].map(([p, x]) => `<li>${link(p, x)}</li>`).join('')}</ul></nav>`;
  const catList = `<ul>${cats.map((c) => `<li>${link(S.categoryPath(c), c.name + ' parts')} – ${esc(c.blurb)}</li>`).join('')}</ul>`;
  const prodList = (list) => `<ul>${list.map((p) => `<li>${link(S.productPath(p), p.brand + ' ' + p.name)} – ${inr(p.price)}</li>`).join('')}</ul>`;
  let h1 = route.title.split(' | ')[0];
  let body = '';
  if (t === 'home') {
    h1 = 'Car & bike spare parts online in India';
    body = `<p>${esc(route.description)}</p><h2>Shop by system</h2>${catList}<h2>Guides</h2><ul>${DATA.blog.map((a) => `<li>${link('/blog/' + a.id, a.title)}</li>`).join('')}</ul>${nav}`;
  } else if (t === 'shop') body = `<p>${esc(route.description)}</p>${catList}${live ? prodList(DATA.products) : ''}`;
  else if (t === 'category') body = `<p>${esc(route.description)}</p>${live ? prodList(DATA.products.filter((p) => p.cat === route.entity.id)) : ''}<p>${link('/shop', 'All spare parts')}</p>`;
  else if (t === 'product') {
    const p = route.entity;
    h1 = p.brand + ' ' + p.name;
    body = `<p>${esc(p.about)}</p><p>Part number: ${esc(p.partNo)}${p.oem ? ' · OEM reference: ' + esc(p.oem) : ''} · Warranty: ${esc(p.warranty)}</p>` +
      `<h2>Specifications</h2><ul>${p.specs.map(([k, v]) => `<li>${esc(k)}: ${esc(v)}</li>`).join('')}</ul>` +
      `<h2>Compatible vehicles</h2><p>${esc(S.fitSummary(p, 400) || 'Universal fitment – confirm the specification for your vehicle.')}</p>` +
      (live ? `<p>Price: ${inr(p.price)}</p>` : '') + `<p>${link(S.categoryPath(route.category || { id: p.cat }), (route.category ? route.category.name : 'All') + ' parts')}</p>`;
  } else if (t === 'article') body = route.entity.body.map((x) => `<p>${esc(x)}</p>`).join('') + `<p>${link('/blog', 'More garage guides')}</p>`;
  else if (t === 'blog') { h1 = 'Guides on parts, fitment and upkeep'; body = `<p>${esc(route.description)}</p><ul>${DATA.blog.map((a) => `<li>${link('/blog/' + a.id, a.title)} – ${esc(a.excerpt)}</li>`).join('')}</ul>`; }
  else if (t === 'workshops') { h1 = 'Mechanic & parts locator'; body = `<p>${esc(route.description)}</p><p>Allow location access in your browser to see nearby auto parts shops and mechanics on a map, or search an area or PIN code. Business hours and availability should be confirmed with each shop.</p>`; }
  else body = `<p>${esc(route.description)}</p>${nav}`;
  return `<div id="seo-prerender" class="seo-prerender"><h1>${esc(h1)}</h1>${body}</div>`;
}

/* ----------------------------- head + page assembly ----------------------------- */
function headTags(route) {
  const cfg = config;
  const url = abs(route.canonical);
  const img = abs(route.type === 'article' ? `/assets/images/blog/${route.entity.id}.svg` : cfg.social.defaultImage);
  const ogImg = abs(cfg.social.defaultImage); /* social networks need a raster image; SVG covers are not accepted */
  const m = [];
  m.push(`<meta name="robots" content="${route.robots}">`);
  if (route.status === 200) {
    m.push(`<link rel="canonical" href="${esc(url)}">`);
    m.push(`<link rel="alternate" hreflang="en-IN" href="${esc(url)}">`, `<link rel="alternate" hreflang="x-default" href="${esc(url)}">`);
  }
  m.push(`<meta property="og:site_name" content="${esc(cfg.siteName)}">`, `<meta property="og:locale" content="en_IN">`, `<meta property="og:type" content="${route.ogType}">`,
    `<meta property="og:title" content="${esc(route.title)}">`, `<meta property="og:description" content="${esc(route.description)}">`, `<meta property="og:url" content="${esc(url)}">`,
    `<meta property="og:image" content="${esc(ogImg)}">`, `<meta property="og:image:width" content="1200">`, `<meta property="og:image:height" content="630">`, `<meta property="og:image:alt" content="${esc(cfg.siteName)} – car and bike spare parts">`,
    `<meta name="twitter:card" content="summary_large_image">`, `<meta name="twitter:title" content="${esc(route.title)}">`, `<meta name="twitter:description" content="${esc(route.description)}">`, `<meta name="twitter:image" content="${esc(ogImg)}">`);
  if (cfg.social.twitterHandle) m.push(`<meta name="twitter:site" content="${esc(cfg.social.twitterHandle)}">`);
  const a = cfg.analytics || {};
  if (a.searchConsoleVerification) m.push(`<meta name="google-site-verification" content="${esc(a.searchConsoleVerification)}">`);
  if (a.bingVerification) m.push(`<meta name="msvalidate.01" content="${esc(a.bingVerification)}">`);
  if (route.status === 200) m.push(schemaFor(route));
  void img;
  return m.join('\n');
}

/* GA4 loads after the page's load event so it never competes with LCP. Only emitted when an ID is configured. */
function analyticsSnippet() {
  const id = (config.analytics || {}).gaMeasurementId;
  if (!/^G-[A-Z0-9]{4,}$/.test(id || '')) return '';
  return `<script>window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments)}gtag('js',new Date());gtag('config','${id}',{anonymize_ip:true});` +
    `addEventListener('load',function(){(window.requestIdleCallback||setTimeout)(function(){var s=document.createElement('script');s.async=1;s.src='https://www.googletagmanager.com/gtag/js?id=${id}';document.head.appendChild(s)})});</script>`;
}

export function renderPage(template, route) {
  let html = template;
  /* Path mode: make every internal URL root-relative so deep URLs like /product/x resolve correctly. */
  html = html.replace(/href="#\//g, 'href="/')
    .replace(/(href|src)="(assets\/|style\.css|mechanics\.css|mechanics\.js|data\.js|script\.js|seo-shared\.js)/g, '$1="/$2')
    .replace('<html lang="en">', '<html lang="en-IN">')
    .replace(/<title>[\s\S]*?<\/title>/, `<title>${esc(route.title)}</title>`)
    .replace(/<meta name="description"[^>]*>/, `<meta name="description" content="${esc(route.description)}">`);
  const boot = `<script>window.SF_PATH_MODE=true;window.SF_BASE='/';window.SF_SEO=${JSON.stringify({ siteUrl: SITE, catalog: config.catalog, siteName: config.siteName }).replace(/</g, '\\u003c')};</script>`;
  html = html.replace('</title>', '</title>\n' + boot);
  html = html.replace('</head>', headTags(route) + '\n' + analyticsSnippet() + '\n</head>');
  html = html.replace('<main id="main">', '<main id="main">\n' + prerender(route));
  return html;
}

export const etag = (s) => '"' + createHash('sha1').update(s).digest('base64url').slice(0, 20) + '"';

/* ----------------------------- sitemap / robots / feed ----------------------------- */
export function indexablePaths() {
  const all = ['/', '/workshops', '/blog', '/about', ...(live ? ['/sell'] : []), ...DATA.blog.map((a) => '/blog/' + a.id)];
  if (live) {
    all.push('/shop', ...DATA.categories.map(S.categoryPath), ...DATA.products.map(S.productPath));
    if (config.indexSellerPages) all.push('/sellers', ...DATA.sellers.map((s) => '/seller/' + s.id));
  }
  return all;
}

export function sitemapXml() {
  const rows = indexablePaths().map((p) => {
    const art = p.startsWith('/blog/') ? DATA.blog.find((a) => '/blog/' + a.id === p) : null;
    const lastmod = art ? S.isoDate(art.date) : '';
    return `  <url><loc>${esc(abs(p))}</loc>${lastmod ? `<lastmod>${lastmod}</lastmod>` : ''}</url>`;
  });
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${rows.join('\n')}\n</urlset>\n`;
}

export function robotsTxt() {
  return ['User-agent: *', 'Allow: /', 'Disallow: /admin', 'Disallow: /seller-dashboard', 'Disallow: /checkout', 'Disallow: /wishlist', 'Disallow: /track', 'Disallow: /api/', '', `Sitemap: ${SITE}/sitemap.xml`, ''].join('\n');
}

const RASTER = /\.(jpe?g|png|gif|webp)(\?|$)/i;
/* Google Merchant Center RSS 2.0 feed. Empty unless catalog is 'live'. Items without a raster photo (p.image) are skipped because Merchant Center does not accept SVG product images. */
export function merchantFeed() {
  if (!live) return null;
  const items = [];
  let skipped = 0;
  for (const p of DATA.products) {
    const cat = DATA.categories.find((c) => c.id === p.cat);
    if (!p.image || !RASTER.test(p.image)) { skipped++; continue; }
    const price = (n) => Number(n).toFixed(2) + ' ' + config.merchant.currency;
    const sale = p.mrp > p.price;
    items.push(`    <item>
      <g:id>${esc(p.id)}</g:id>
      <g:title>${esc(S.clip(p.brand + ' ' + p.name, 150))}</g:title>
      <g:description>${esc(S.clip(p.about, 4900))}</g:description>
      <g:link>${esc(abs(S.productPath(p)))}</g:link>
      <g:image_link>${esc(abs(p.image))}</g:image_link>
      <g:availability>${p.stock > 0 ? 'in_stock' : 'out_of_stock'}</g:availability>
      <g:price>${price(sale ? p.mrp : p.price)}</g:price>${sale ? `\n      <g:sale_price>${price(p.price)}</g:sale_price>` : ''}
      <g:condition>new</g:condition>
      <g:brand>${esc(p.brand)}</g:brand>
      <g:mpn>${esc(p.partNo)}</g:mpn>${p.gtin ? `\n      <g:gtin>${esc(p.gtin)}</g:gtin>` : '\n      <g:identifier_exists>no</g:identifier_exists>'}
      <g:google_product_category>Vehicles &amp; Parts &gt; Vehicle Parts &amp; Accessories</g:google_product_category>
      <g:product_type>${esc(cat ? cat.name : 'Spare parts')}</g:product_type>
    </item>`);
  }
  return `<?xml version="1.0" encoding="UTF-8"?>\n<rss version="2.0" xmlns:g="http://base.google.com/ns/1.0">\n  <channel>\n    <title>${esc(config.siteName)}</title>\n    <link>${SITE}/</link>\n    <description>${esc(config.siteName)} product feed</description>\n    <!-- ${items.length} products included, ${skipped} skipped (no raster p.image) -->\n${items.join('\n')}\n  </channel>\n</rss>\n`;
}

export const notFoundHtml = (route) => `<!doctype html><html lang="en-IN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(route.title)}</title><meta name="robots" content="noindex,nofollow"><meta name="theme-color" content="#0e1114"><style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#0e1114;color:#eef0f2;font:16px/1.6 system-ui,sans-serif;text-align:center;padding:24px}a{color:#ff5a1f}h1{font-size:2rem;margin:0 0 8px}ul{list-style:none;padding:0;display:flex;gap:16px;justify-content:center;flex-wrap:wrap}</style></head><body><main><h1>Page not found</h1><p>The page you are looking for does not exist or has moved.</p><ul><li><a href="/">Home</a></li><li><a href="/shop">Shop parts</a></li><li><a href="/workshops">Find shops near you</a></li><li><a href="/blog">Garage guides</a></li></ul></main></body></html>`;
