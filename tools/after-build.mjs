// Runs after `vite build`: writes the sitemap, and a 404.html copy of the app so that
// GitHub Pages can open addresses like /products directly.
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

const files = readdirSync('dist/assets'), first = readFileSync('dist/index.html', 'utf8').match(/assets\/(index-[\w-]+\.js)/)[1];
// What every visitor downloads before the first page shows. A build over the limit fails, so Cloudflare keeps the version that is online. Speed itself is measured by `npm run speed`.
if (!process.env.VITE_API_URL) for (const [what, file, most] of [['code', first, 160], ['styles', files.find((f) => /^index-.*\.css$/.test(f)), 22]]) {
  const kb = gzipSync(readFileSync('dist/assets/' + file)).length / 1024; console.log(`first download, ${what}: ${kb.toFixed(0)} of ${most} KB`);
  if (kb > most) { console.error(`The ${what} of the first page grew over ${most} KB. Load new things later (src/services/later.js), or raise the limit in tools/after-build.mjs on purpose.`); process.exit(1); }
}
