// The title and the text of every public page. The pages use them, and tools/after-build.mjs writes them down for whoever reads a page without running the app:
// WhatsApp, Facebook and some search engines. worker/page.js puts them into the page that is sent.
import { inSentence, slug, typeOf } from '../data/types.js';

export const brandsHead = (type) => [`${typeOf(type).label} brands`, `Spare parts by ${inSentence(typeOf(type).label)} brand and model.`];
export const HEAD = {
  parts: ['Look for parts', 'Choose your vehicle to see every part it uses.'],
  products: ['All products', 'Browse spare parts by category, maker and vehicle, with part numbers and pictures.'],
  brands: brandsHead('car'),
  categories: ['Spare part categories', 'Every spare part by group: body, engine, rear, wheels, brakes, electrical, suspension and interior.'],
  shops: ['Automobile shops near you', 'Find spare parts, tyre, battery and electrical shops near you, sorted by distance.'],
  mechanics: ['Mechanics near you', 'Find car, bike and truck mechanics and service centres near you.'],
  'service-centres': ['Service centres near you', 'Find automobile service centres near you.'],
  maps: ['Sparefixer Maps', 'A map of parts shops, mechanics, tyre shops and service centres near you.'],
  sell: ['Sell on Sparefixer', 'Register your spare parts shop or garage on Sparefixer.'],
  about: ['About Sparefixer', 'Sparefixer helps vehicle owners in India find the right spare part by vehicle and part number.'],
  support: ['Customer service', 'Call, email or message Sparefixer about an order, a product, a delivery or a payment.'],
  'request-part': ['Ask all shops for a part', 'A spare part you cannot find? Describe it once, and every shop on Sparefixer can answer with its price.'],
  faq: ['Common questions', 'Answers about fit, prices, orders and shops on Sparefixer.'],
  help: ['Help centre', 'Help with finding parts, orders and selling on Sparefixer.'],
  guides: ['Guides', 'Short guides on choosing, checking and fitting spare parts.'],
};
export const productHead = (p) => [`${p.brand} ${p.name} ${p.partNo}`, `${p.name} by ${p.brand}, part number ${p.partNo}. Check whether it fits your vehicle.`];
export const typeHead = (t) => [t.name, `${t.name}: ${t.does} What to check and what to match when you buy.`];
export const groupHead = (c, names) => [c.name, `${c.name}: ${names.slice(0, 6).join(', ')}.`];
export const makeHead = (type, make) => [`${make} ${typeOf(type)?.many || ''} spare parts`, `Choose your ${make} model to see its spare parts.`];
export const modelHead = (make, model) => [`${make} ${model} spare parts`, `Every spare part for the ${make} ${model}, with pictures, part numbers and what to match.`];

// Where the build keeps the words of a page: one small file for each, so the server reads only the one it needs.
export const headFile = (path) => `/heads/${slug(decodeURIComponent(path).replaceAll('+', ' plus'))}.json`;
const SITE = 'https://sparefixer.com', esc = (s) => String(s).replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
// The same page with other words at the top. `pic` is a JPEG of 800 x 420, because not every app shows a WebP in a chat.
export function fill(html, [title, text, pic], path) {
  const full = `${title} | Sparefixer`, put = (page, start, value) => page.replace(RegExp(`(<${start}")[^"]*"`), (_, a) => `${a}${esc(value)}"`);
  return [['meta name="description" content=', text], ['link rel="canonical" href=', SITE + path], ['meta property="og:title" content=', full], ['meta property="og:description" content=', text], ['meta property="og:url" content=', SITE + path], ...(pic ? [['meta property="og:image" content=', SITE + pic]] : [])]
    .reduce((page, [start, value]) => put(page, start, value), html.replace(/<title>[^<]*/, () => '<title>' + esc(full)));
}
