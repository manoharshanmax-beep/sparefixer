// A page that is opened by its address or shared as a link: the same app, with that page's own title, text and picture already in it.
// WhatsApp, Facebook and some search engines read only this. The words of the catalogue come from the build (dist/heads), those of a shop and its parts from the database.
import { fill, headFile, productHead } from '../src/services/head.js';
import { problem } from './log.js';

export async function page(request, env, ask) {
  const plain = () => env.ASSETS.fetch(request);
  if (request.method !== 'GET') return plain();
  try {
    const { pathname } = new URL(request.url), file = await env.ASSETS.fetch(new URL(headFile(pathname), request.url));
    const words = /json/.test(file.headers.get('content-type')) ? await file.json() : /^\/(shops|product)\/./.test(pathname) && (await ask(pathname));
    if (!words) return plain();
    const app = await env.ASSETS.fetch(new Request(request.url)), headers = new Headers(app.headers); headers.delete('etag'); // it belongs to the page without these words
    return new Response(fill(await app.text(), words, pathname), { status: app.status, headers });
  } catch (e) { problem(e); return plain(); } // the page itself always comes
}
const photo = (id) => (id ? '/api/photos/' + id : '');
export function wordsOf(site, path) {
  const [, area, rest] = path.split('/'), open = (s) => s && !s.hidden;
  if (area === 'shops') { const s = site.list('shops').find((x) => x.slug === rest); return open(s) ? [s.name, `${s.name} in ${s.city}. See its parts and prices, opening hours, phone number and the way there.`, photo(s.cover || s.photos?.[0])] : null; }
  const p = site.read('products', rest.split('--').pop()), s = p && !p.hidden && site.read('shops', p.shopId);
  return open(s) ? [productHead(p)[0], `${p.price > 0 ? `₹${p.price.toLocaleString('en-IN')} at ${s.name}` : `Sold by ${s.name}`}, ${s.city}. ${productHead(p)[1]}`, photo(p.photos?.[0])] : null;
}
