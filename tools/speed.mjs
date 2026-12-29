// Google's three measures of a page, on a cheap phone with ordinary 4G (4 Mbit/s, 100 ms):
// the main picture is there within 2.5 seconds (LCP), the page answers a press within 200 ms (INP), and nothing jumps (CLS under 0.1).
// npm run build, then npm run speed. It fails when a page breaks a limit. The middle of three visits counts.
import { chrome, serve, sleep } from './chrome.mjs';

const LIMIT = { lcp: 2500, inp: 200, cls: .1 }, dialog = "!!document.querySelector('dialog[open]')";
const PAGES = [
  ['Homepage', '/', async (p) => { await p.press('Open menu'); await p.until('the menu', dialog); await p.press('Close'); await p.press('Select your vehicle'); await p.until('the vehicle window', dialog); }],
  ['Category', '/categories/brakes', async (p) => { await p.run("document.querySelector('.searchbox input').focus()"); for (const c of 'brake pad') { await p.key(c, c.toUpperCase().charCodeAt(0)); await p.type(c); } await sleep(400); }],
  ['Kind of part', '/part/brake-pads', async (p) => { await p.press('Add to cart'); await sleep(600); }],
  ['Product', '/product/x--ad16818433b2af24', async (p) => { await p.press('Add to cart'); await sleep(600); }],
  ['Search', '/search?q=Engin%20oill', async (p) => { await p.press('Filter'); await sleep(600); }],
  ['Vehicle', '/brands/car/Maruti%20Suzuki/Swift', async (p) => { await p.press('Choose year and engine'); await sleep(1000); }],
];
const WATCH = `window.__v = { lcp: 0, cls: 0, inp: 0 };
  new PerformanceObserver((l) => { for (const e of l.getEntries()) __v.lcp = e.startTime; }).observe({ type: 'largest-contentful-paint', buffered: true });
  new PerformanceObserver((l) => { for (const e of l.getEntries()) if (!e.hadRecentInput) __v.cls += e.value; }).observe({ type: 'layout-shift', buffered: true });
  new PerformanceObserver((l) => { for (const e of l.getEntries()) if (e.interactionId) __v.inp = Math.max(__v.inp, e.duration); }).observe({ type: 'event', durationThreshold: 16, buffered: true });`;
const site = process.argv[2] ? { url: process.argv[2], close() {} } : await serve(), browser = await chrome(); let bad = 0;
for (const [name, path, use] of PAGES) {
  const seen = [];
  for (let i = 0; i < 3; i++) {
    const p = await browser.page({ slow: true, first: WATCH });
    try {
      await p.open(site.url + path); await p.until('the page', "document.readyState === 'complete' && !!document.querySelector('main h1')", 40000); await sleep(3500);
      const { lcp, cls } = await p.run('__v'); await use(p); await sleep(300); seen.push({ lcp, cls, inp: (await p.run('window.__v?.inp')) || 0 });
    } catch (e) { console.log(`${name}: ${e.message}`); bad++; } finally { await p.close(); }
  }
  if (!seen.length) continue;
  const mid = (k) => seen.map((x) => x[k]).sort((a, b) => a - b)[seen.length >> 1], v = { lcp: mid('lcp'), inp: mid('inp'), cls: mid('cls') }, over = Object.keys(LIMIT).filter((k) => v[k] >= LIMIT[k]); bad += over.length;
  console.log(`${over.length ? 'TOO SLOW' : 'ok      '} ${name.padEnd(13)} LCP ${(v.lcp / 1000).toFixed(2)} s   INP ${Math.round(v.inp)} ms   CLS ${v.cls.toFixed(3)}${over.length ? '   over the limit: ' + over.join(', ').toUpperCase() : ''}`);
}
await browser.close(); site.close();
console.log(bad ? 'A page is over its limit. See docs/RUNNING.md, “Speed”.' : 'Every page is within its limits.'); process.exit(bad ? 1 : 0);
