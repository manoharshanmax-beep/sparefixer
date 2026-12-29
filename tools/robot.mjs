// A robot customer on a phone: finds a part for a car and goes to the checkout, up to the sign-in. It stops there, so it never makes an order or an account.
// npm run robot, or: node tools/robot.mjs http://127.0.0.1:8787
import { chrome, sleep } from './chrome.mjs';

const site = (process.argv[2] || 'https://sparefixer.com').replace(/\/$/, ''), browser = await chrome(), p = await browser.page(), began = Date.now();
let step = '';
const does = async (name, work) => { step = name; const t = Date.now(); await work(); console.log(`ok  ${name} (${((Date.now() - t) / 1000).toFixed(1)} s)`); };
try {
  await does('the homepage opens', async () => { await p.open(site + '/'); await p.until('the homepage', "!!document.querySelector('main h1')"); });
  await does('the server and its database answer', async () => { const d = await p.run("fetch('/api/data').then(async (r) => ({ status: r.status, app: (await r.json()).app }))"); if (d.status !== 200 || d.app !== 'sparefixer') throw Error(`The server answered ${d.status}`); });
  await does('the search finds brake pads for a Swift', async () => { await p.run("document.querySelector('.searchbox input').focus()"); await p.type('swift brake pads'); await p.key('Enter', 13); await p.until('results with a part', "/^Results for/.test(document.querySelector('main h1')?.innerText) && !!document.querySelector('main .card a[href*=\"/product/\"]')"); });
  await does('a product opens', async () => { await p.run("document.querySelector('main .card a[href*=\"/product/\"]').click()"); await p.until('the product', "location.pathname.startsWith('/product/') && !!document.querySelector('main h1') && /\\d/.test(document.querySelector('main .code')?.textContent)"); });
  await does('Buy now asks for the vehicle and goes on to the sign-in', async () => {
    await sleep(1500); await p.press('Buy now'); // one page flows into the next first
    const signIn = "/Who is signing in|Mobile number/.test(document.querySelector('dialog[open]')?.innerText)", choices = "[...document.querySelectorAll('dialog[open] .dialog-body button:not(.trail *)')].filter((b) => b.checkVisibility() && !b.disabled)";
    for (let i = 0; i < 12 && !(await p.run(signIn)); i++) {
      await p.until('a question or the sign-in', `${signIn} || ${choices}.length > 0`); if (await p.run(signIn)) break;
      const before = await p.run("document.querySelector('dialog[open]')?.innerText"); await p.run(`(${choices}.find((b) => /^(Car|Maruti Suzuki|Swift|2022|Not sure)\\b/.test(b.innerText.trim())) || ${choices}[0]).click()`); await p.until('the next question', `document.querySelector('dialog[open]')?.innerText !== ${JSON.stringify(before)}`, 10000); await sleep(200);
    }
    await p.until('the sign-in', signIn);
  });
  step = 'no page has a fault'; if (p.errors.length) throw Error(p.errors[0].slice(0, 300));
  console.log(`${site} works. ${((Date.now() - began) / 1000).toFixed(0)} seconds.`);
} catch (e) {
  // What the page really was: the site, an error page, or a check for robots by Cloudflare.
  const page = await p.run("({ at: location.href, title: document.title, text: (document.querySelector('dialog[open]') || document.querySelector('main') || document.body)?.innerText.replace(/\\s+/g, ' ').slice(0, 300) })").catch(() => ({}));
  if (/^Just a moment/.test(page.title)) { console.log('NOT CHECKED: Cloudflare asked the robot to prove that it is a person, and it does not try to get around that. This says nothing about the site. How to let it in: docs/RUNNING.md, “The robot customer”.'); await browser.close(); process.exit(3); }
  console.log(`FAILED at: ${step}\n${e.message}\nThe page was ${page.at}, answer ${p.seen.status}, title “${page.title}”\nIt said: ${page.text}${p.errors.length ? '\nFaults: ' + p.errors.join(' | ').slice(0, 600) : ''}`); process.exitCode = 1;
}
await browser.close(); process.exit();
