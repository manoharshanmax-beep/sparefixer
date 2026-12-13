import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const DATA = require('../data.js');
const S = require('../seo-shared.js');

function start(port, catalog) {
  const child = spawn(process.execPath, ['server/start.mjs'], { env: { ...process.env, PORT: String(port), SEO_CATALOG: catalog, NODE_ENV: 'development' }, stdio: 'pipe' });
  return new Promise((ok, bad) => { child.stdout.on('data', (d) => /listening/.test(String(d)) && ok(child)); child.on('error', bad); setTimeout(() => bad(new Error('server start timeout')), 8000); });
}
const get = (port, path, opts = {}) => fetch(`http://127.0.0.1:${port}${path}`, { redirect: 'manual', ...opts });
const meta = (html, re) => ((re.exec(html) || [])[1] || '').replace(/&amp;/g, '&');
const ldBlocks = (html) => [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((m) => JSON.parse(m[1]));
const graphTypes = (html) => ldBlocks(html).flatMap((b) => b['@graph'].map((n) => n['@type']));

for (const [mode, port] of [['demo', 18771], ['live', 18772]]) {
  let srv;
  before(async () => { srv = srv || (await start(port, mode)); });
  after(() => srv && srv.kill());

  test(`[${mode}] home page has unique head, canonical and Organization/WebSite/ JSON-LD`, async () => {
    const html = await (await get(port, '/')).text();
    assert.match(html, /<link rel="canonical" href="https:\/\/sparefixer\.com\/">/);
    assert.match(html, /<meta name="robots" content="index,follow/);
    assert.match(html, /<html lang="en-IN">/);
    assert.deepEqual(graphTypes(html).sort(), ['Organization', 'WebSite']);
    assert.equal((html.match(/<h1[ >]/g) || []).length >= 1, true);
    assert.match(html, /rel="alternate" hreflang="en-IN"/);
  });

  test(`[${mode}] every indexable route has a unique <title> and <meta description> within limits`, async () => {
    const paths = ['/', '/workshops', '/blog', '/about', '/sell', ...DATA.blog.map((a) => '/blog/' + a.id), '/shop', ...DATA.categories.map(S.categoryPath), ...DATA.products.map(S.productPath)];
    const titles = new Set(), descs = new Set();
    for (const p of paths) {
      const html = await (await get(port, p)).text();
      const title = meta(html, /<title>([\s\S]*?)<\/title>/), desc = meta(html, /<meta name="description" content="([^"]*)"/);
      assert.ok(title && title.length <= 62, `${p} title length ${title && title.length}: ${title}`);
      assert.ok(desc && desc.length >= 70 && desc.length <= 160, `${p} description length ${desc && desc.length}`);
      assert.ok(!titles.has(title), `duplicate title on ${p}: ${title}`);
      assert.ok(!descs.has(desc), `duplicate description on ${p}`);
      titles.add(title); descs.add(desc);
      assert.equal(ldBlocks(html).length, 1, `${p} JSON-LD parses`);
    }
  });

  test(`[${mode}] sitemap lists only 200 + indexable URLs; robots.txt points at it`, async () => {
    const xml = await (await get(port, '/sitemap.xml')).text();
    const urls = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => new URL(m[1]).pathname);
    assert.ok(urls.includes('/') && urls.includes('/blog/b1'));
    for (const u of urls) {
      const r = await get(port, u); const html = await r.text();
      assert.equal(r.status, 200, u);
      assert.match(html, /<meta name="robots" content="index,/, `${u} must be indexable`);
    }
    const robots = await (await get(port, '/robots.txt')).text();
    assert.match(robots, /Sitemap: https:\/\/sparefixer\.com\/sitemap\.xml/);
    assert.match(robots, /Disallow: \/admin/);
    assert.equal(urls.some((u) => u.startsWith('/product/')), mode === 'live');
    assert.equal(urls.includes('/shop'), mode === 'live');
  });

  test(`[${mode}] product page: breadcrumb always, Product schema + indexing only when catalog is live`, async () => {
    const p = DATA.products[0];
    const html = await (await get(port, S.productPath(p))).text();
    const types = graphTypes(html);
    assert.ok(types.includes('BreadcrumbList'));
    if (mode === 'live') {
      assert.ok(types.includes('Product'));
      const prod = ldBlocks(html)[0]['@graph'].find((n) => n['@type'] === 'Product');
      assert.equal(prod.offers.price, Number(p.price).toFixed(2));
      assert.equal(prod.offers.priceCurrency, 'INR');
      assert.equal(prod.aggregateRating, undefined, 'ratings are never emitted unless explicitly enabled');
      assert.equal(prod.review, undefined);
      assert.match(html, /<meta name="robots" content="index,/);
    } else {
      assert.ok(!types.includes('Product'), 'no Product schema for demo data');
      assert.match(html, /<meta name="robots" content="noindex,follow"/);
    }
  });

  test(`[${mode}] redirects, 404s and private pages`, async () => {
    const p = DATA.products[0];
    const bad = await get(port, '/product/totally-wrong-' + p.id);
    assert.equal(bad.status, 301); assert.equal(new URL(bad.headers.get('location'), 'http://x').pathname, S.productPath(p));
    assert.equal((await get(port, '/index.html')).status, 301);
    assert.equal((await get(port, '/blog/')).status, 301);
    assert.equal((await get(port, '/product/nothing-p999')).status, 404);
    assert.equal((await get(port, '/category/nothing')).status, 404);
    const nf = await get(port, '/does-not-exist'); assert.equal(nf.status, 404);
    assert.match(await nf.text(), /noindex/);
    for (const priv of ['/admin', '/checkout', '/wishlist', '/seller-dashboard', '/track/ORD1']) {
      const html = await (await get(port, priv)).text();
      assert.match(html, /<meta name="robots" content="noindex,nofollow"/, priv);
    }
  });

  test(`[${mode}] Merchant Center feed`, async () => {
    const r = await get(port, '/feeds/google-merchant.xml');
    if (mode === 'demo') return assert.equal(r.status, 404);
    const xml = await r.text();
    assert.equal(r.status, 200);
    assert.match(xml, /xmlns:g="http:\/\/base\.google\.com\/ns\/1\.0"/);
    assert.doesNotMatch(xml, /\.svg/, 'SVG images are not accepted by Merchant Center');
  });

  test(`[${mode}] static assets: compression + caching headers, root-absolute URLs`, async () => {
    const r = await get(port, '/script.js', { headers: { 'accept-encoding': 'br' } });
    assert.equal(r.headers.get('content-encoding'), 'br');
    const home = await (await get(port, '/product/' + S.productSlug(DATA.products[0]))).text();
    assert.match(home, /<script src="\/script\.js" defer>/);
    assert.match(home, /<link rel="stylesheet" href="\/style\.css">/);
    assert.doesNotMatch(home, /href="#\/shop"/);
    const img = await get(port, '/assets/images/og-default.png');
    assert.match(img.headers.get('cache-control'), /max-age=604800/);
  });
}
