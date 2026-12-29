// Runs after `vite build`: writes the sitemap, a 404.html copy of the app so that
// GitHub Pages can open addresses like /products directly, and the headers Cloudflare sends (dist/_headers).
import { copyFileSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { CATEGORIES, GROUPED } from '../src/data/categories.js';
import { GUIDES } from '../src/data/guides.js';
import { PART_TYPES } from '../src/data/partTypes.js';

const read = (name) => JSON.parse(readFileSync(new URL(`../public/data/${name}.json`, import.meta.url)));
const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const paths = ['', 'parts', 'products', 'brands', 'categories', 'shops', 'mechanics', 'service-centres', 'maps', 'sell', 'about', 'support', 'faq', 'help', 'guides'];
paths.push(...[...GROUPED, ...CATEGORIES].map((c) => `categories/${c.id}`), ...GUIDES.map((g) => `guides/${g.id}`), ...PART_TYPES.map((t) => `part/${t.id}`));
const vehicles = read('vehicles');
for (const type in vehicles) for (const make in vehicles[type]) paths.push(`brands/${type}/${encodeURIComponent(make)}`, ...vehicles[type][make].map((m) => `brands/${type}/${encodeURIComponent(make)}/${encodeURIComponent(m.m)}`));
for (const p of read('parts').items) paths.push(`product/${slug([p.brand, p.name, p.partNo].join(' '))}--${p.id}`);
writeFileSync('dist/sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${paths.map((p) => `<url><loc>https://sparefixer.com/${p}</loc></url>`).join('\n')}\n</urlset>\n`);
copyFileSync('dist/index.html', 'dist/404.html');
console.log(`sitemap.xml: ${paths.length} pages`);

// Tells the browser with the page itself what it needs next, in place of after the app has started: the main picture, the code of that page and the parts.
const files = readdirSync('dist/assets'), chunk = (name) => files.find((f) => f.startsWith(name + '-') && f.endsWith('.js')), first = readFileSync('dist/index.html', 'utf8').match(/assets\/(index-[\w-]+\.js)/)[1];
const imports = (f, all = new Set()) => { if (f !== first && !all.has(f)) { all.add(f); for (const [, x] of readFileSync('dist/assets/' + f, 'utf8').matchAll(/(?:from|import)\s*"\.\/([\w-]+\.js)"/g)) imports(x, all); } return all; };
const code = (name) => [...imports(chunk(name))].map((f) => `</assets/${f}>; rel=modulepreload`);
const hero = '</images/hero/shut-s.webp>; rel=preload; as=image; imagesrcset="/images/hero/shut-s.webp 1200w, /images/hero/shut.webp 2400w"; imagesizes="(max-width: 900px) 150vw, 110vw"; fetchpriority=high', [parts, models] = ['parts', 'vehicles'].map((n) => `</data/${n}.json>; rel=preload; as=fetch; crossorigin`);
const early = [['/', [hero, ...code('Home')]], ['/product/*', [parts, ...code('Product')]], ['/products', [parts, ...code('Catalogue')]], ['/search', [parts, models, ...code('Catalogue')]], ['/part/*', [parts, ...code('Catalogue')]], ['/brands/:type/:make/:model', ['</images/hero/bay.webp>; rel=preload; as=image']], ...['/brands', '/brands/*'].map((p) => [p, [models, ...code('Catalogue')]]), ...['/categories', '/categories/*', '/parts'].map((p) => [p, code('Catalogue')]), ...['/shops', '/shops/*', '/mechanics'].map((p) => [p, code('Shops')])];
// What a page may load and do. Scripts only come from this site and from Razorpay's payment window (and Cloudflare's own visitor counter, if it is ever switched on). “wasm” is the 3D view.
// A new outside script, frame or map has to be added here, or the browser refuses it.
// With the marketplace server its own addresses are set by hand, so any https address is allowed there.
const { VITE_API_URL, VITE_GEOCODER_URL } = process.env, any = (VITE_API_URL ? ' https: wss:' : '') + (VITE_GEOCODER_URL ? ' ' + new URL(VITE_GEOCODER_URL).origin : ''), rules = { 'default-src': "'self'", 'script-src': "'self' 'wasm-unsafe-eval' https://checkout.razorpay.com https://static.cloudflareinsights.com", 'style-src': "'self' 'unsafe-inline'", 'img-src': `'self' data: blob: https://tile.openstreetmap.org https://*.razorpay.com${any}`, 'font-src': "'self' data:", 'connect-src': `'self' blob: data: https://nominatim.openstreetmap.org https://overpass-api.de https://overpass.private.coffee https://router.project-osrm.org https://*.razorpay.com https://cloudflareinsights.com${any}`, 'frame-src': "'self' https://*.razorpay.com", 'worker-src': "'self' blob:", 'object-src': "'none'", 'base-uri': "'self'", 'form-action': "'self' https://*.razorpay.com", 'frame-ancestors': "'self'" };
const safe = ['Content-Security-Policy: ' + Object.entries(rules).map((r) => r.join(' ')).join('; '), 'Strict-Transport-Security: max-age=31536000', 'X-Content-Type-Options: nosniff', 'X-Frame-Options: SAMEORIGIN', 'Referrer-Policy: strict-origin-when-cross-origin', 'Permissions-Policy: camera=(self), geolocation=(self), microphone=()'];
writeFileSync('dist/_headers', [
  ['/*', safe],
  // File names in assets/ change with every build, so they are kept for a year.
  ['/assets/*', ['Cache-Control: public, max-age=31536000, immutable']], ['/images/*', ['Cache-Control: public, max-age=86400']],
  ...early.map(([path, links]) => [path, links.map((l) => 'Link: ' + l)]),
].map(([path, lines]) => [path, ...lines.map((l) => '  ' + l)].join('\n')).join('\n') + '\n');

// What every visitor downloads before the first page shows. A build over the limit fails, so Cloudflare keeps the version that is online. Speed itself is measured by `npm run speed`.
if (!process.env.VITE_API_URL) for (const [what, file, most] of [['code', first, 160], ['styles', files.find((f) => /^index-.*\.css$/.test(f)), 22]]) {
  const kb = gzipSync(readFileSync('dist/assets/' + file)).length / 1024; console.log(`first download, ${what}: ${kb.toFixed(0)} of ${most} KB`);
  if (kb > most) { console.error(`The ${what} of the first page grew over ${most} KB. Load new things later (src/services/later.js), or raise the limit in tools/after-build.mjs on purpose.`); process.exit(1); }
}
