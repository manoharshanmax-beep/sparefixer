// A small remote control for Chrome, without a package: used by speed.mjs and robot.mjs.
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { extname, join, normalize } from 'node:path';
import { brotliCompressSync, constants } from 'node:zlib';

export const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
const CHROME = [process.env.CHROME_PATH, '/usr/bin/google-chrome', '/usr/bin/chromium', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'].find((p) => p && existsSync(p));

export async function chrome() {
  if (!CHROME) throw Error('Chrome was not found. Put its path in CHROME_PATH.');
  const run = spawn(CHROME, ['--headless=new', '--remote-debugging-port=0', '--user-data-dir=' + mkdtempSync(join(tmpdir(), 'robot-')), '--no-first-run', '--disable-gpu', ...(process.getuid?.() === 0 ? ['--no-sandbox'] : []), 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
  const address = await new Promise((ok, no) => { let said = ''; run.stderr.on('data', (d) => { said += d; const m = said.match(/ws:\/\/\S+/); if (m) ok(m[0]); }); run.on('exit', () => no(Error('Chrome did not start: ' + said.slice(-300)))); setTimeout(() => no(Error('Chrome did not start in time')), 30000).unref(); });
  const socket = new WebSocket(address), waits = new Map(), hears = []; let n = 0, rate = 0;
  await new Promise((ok, no) => { socket.onopen = ok; socket.onerror = no; });
  socket.onmessage = ({ data }) => { const m = JSON.parse(data); if (m.id) { const w = waits.get(m.id); waits.delete(m.id); if (m.error) w.no(Error(m.error.message)); else w.ok(m.result); } else hears.forEach((f) => f(m)); };
  const ask = (method, params = {}, sessionId) => new Promise((ok, no) => { waits.set(++n, { ok, no }); socket.send(JSON.stringify({ id: n, method, params, sessionId })); });

  // A page in its own private window. `slow` is a cheap phone with ordinary 4G: 4 Mbit/s and 100 ms.
  async function page({ width = 390, height = 844, mobile = true, slow = false, first = '' } = {}) {
    const { browserContextId } = await ask('Target.createBrowserContext'), { targetId } = await ask('Target.createTarget', { url: 'about:blank', browserContextId }), { sessionId } = await ask('Target.attachToTarget', { targetId, flatten: true });
    const send = (method, params) => ask(method, params, sessionId), errors = [], seen = {};
    hears.push((m) => { if (m.sessionId === sessionId && m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text); if (m.sessionId === sessionId && m.method === 'Network.responseReceived' && m.params.type === 'Document') seen.status = m.params.response.status; if (m.sessionId === sessionId && m.method === 'Log.entryAdded' && m.params.entry.source === 'security') errors.push(m.params.entry.text); });
    await Promise.all(['Page', 'Runtime', 'Network', 'Log'].map((x) => send(x + '.enable')));
    await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: mobile ? 2 : 1, mobile }); if (mobile) await send('Emulation.setTouchEmulationEnabled', { enabled: true });
    await send('Network.setBypassServiceWorker', { bypass: true }); if (first) await send('Page.addScriptToEvaluateOnNewDocument', { source: first });
    const run = async (expression) => { const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) throw Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text); return r.result.value; };
    if (slow) {
      // The same sum takes 60 ms on an ordinary computer and 240 ms on a cheap phone. So a fast and a slow computer give the same answer.
      if (!rate) { let best = 1e9; for (let i = 0; i < 6; i++) best = Math.min(best, await run("(() => { const t = performance.now(), o = []; for (let i = 0; i < 4e5; i++) o.push({ k: 'n' + (i % 977), v: i }); o.sort((a, b) => a.k < b.k ? -1 : a.k > b.k ? 1 : a.v - b.v); return performance.now() - t; })()")); rate = Math.max(1, Math.min(10, 240 / best)); }
      await send('Network.emulateNetworkConditions', { offline: false, latency: 100, downloadThroughput: 4e6 / 8, uploadThroughput: 2e6 / 8 }); await send('Emulation.setCPUThrottlingRate', { rate });
    }
    const until = async (what, js, ms = 20000) => { const end = Date.now() + ms; for (;;) { if (await run(js).catch(() => false)) return; if (Date.now() > end) throw Error(`Waited ${ms / 1000} seconds for: ${what}`); await sleep(150); } };
    // Finds a visible button, link or field by its text or label.
    const find = (name) => `[...document.querySelectorAll('button, a, input, label, select, [role=option]')].find((e) => [e.innerText, e.getAttribute('aria-label')].some((t) => t && t.trim().replace(/\\s+/g, ' ').startsWith(${JSON.stringify(name)})) && !e.disabled && e.checkVisibility() && e.getBoundingClientRect().width > 1)`;
    const press = async (name) => {
      await until(`“${name}” to press`, `!!${find(name)}`); await run(`${find(name)}.scrollIntoView({ block: 'center', behavior: 'instant' })`); await sleep(120);
      const at = await run(`(() => { const r = ${find(name)}.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`);
      if (mobile) { await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [at] }); await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await sleep(50); }
      else for (const type of ['mousePressed', 'mouseReleased']) await send('Input.dispatchMouseEvent', { type, ...at, button: 'left', clickCount: 1 });
    };
    const key = async (k, code = 0) => { for (const type of ['keyDown', 'keyUp']) await send('Input.dispatchKeyEvent', { type, key: k, code: k, windowsVirtualKeyCode: code, ...(k === 'Enter' && type === 'keyDown' && { text: '\r' }) }); };
    return { send, run, until, find, press, key, errors, seen, type: (text) => send('Input.insertText', { text }), open: (url) => send('Page.navigate', { url }), shot: async () => Buffer.from((await send('Page.captureScreenshot', { format: 'png' })).data, 'base64'), close: () => ask('Target.disposeBrowserContext', { browserContextId }) };
  }
  return { page, close: async () => { await ask('Browser.close').catch(() => {}); run.kill(); } };
}

// dist/ the way Cloudflare sends it: compressed, with the headers of dist/_headers, and the app for every unknown address. /api goes to `api`, a running server.
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.png': 'image/png', '.woff2': 'font/woff2', '.ico': 'image/x-icon' };
export async function serve(api, port = 0) {
  const dist = new URL('../dist/', import.meta.url).pathname, packed = new Map(), rules = [];
  if (existsSync(dist + '_headers')) for (const line of readFileSync(dist + '_headers', 'utf8').split('\n')) if (/^\//.test(line)) rules.push([RegExp('^' + line.trim().replace(/[.+?^${}()|[\]\\]/g, '\\$&').replaceAll('*', '.*').replace(/:\w+/g, '[^/]+') + '$'), []]); else if (/^\s+\S/.test(line)) { const i = line.indexOf(':'); rules.at(-1)[1].push([line.slice(0, i).trim(), line.slice(i + 1).trim()]); }
  const server = createServer(async (req, res) => {
    const path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (path.startsWith('/api/')) {
      if (!api) { res.writeHead(404).end(); return; }
      const chunks = []; for await (const c of req) chunks.push(c);
      const r = await fetch(api + req.url, { method: req.method, headers: { ...req.headers, host: new URL(api).host, ...(req.headers.origin && { origin: api }) }, body: chunks.length ? Buffer.concat(chunks) : undefined, redirect: 'manual' }).catch(() => null); if (!r) { res.writeHead(502).end(); return; }
      const headers = Object.fromEntries([...r.headers].filter(([k]) => !['content-encoding', 'content-length', 'transfer-encoding', 'set-cookie'].includes(k))); const cookies = r.headers.getSetCookie(); if (cookies.length) headers['set-cookie'] = cookies; res.writeHead(r.status, headers).end(Buffer.from(await r.arrayBuffer())); return;
    }
    let file = join(dist, normalize(path)); if (!extname(file) || !existsSync(file)) file = dist + 'index.html';
    const type = TYPES[extname(file)] || 'application/octet-stream', small = /html|javascript|css|json|svg/.test(type) && /\bbr\b/.test(req.headers['accept-encoding'] || '');
    if (!packed.has(file)) { const b = readFileSync(file); packed.set(file, [b, brotliCompressSync(b, { params: { [constants.BROTLI_PARAM_QUALITY]: 4 } })]); }
    const headers = { 'content-type': type, ...(small && { 'content-encoding': 'br' }) }; for (const [is, list] of rules) if (is.test(path)) for (const [k, v] of list) headers[k] = headers[k] ? [].concat(headers[k], v) : v;
    res.writeHead(200, headers).end(packed.get(file)[small ? 1 : 0]);
  });
  await new Promise((ok) => server.listen(port, '127.0.0.1', ok));
  return { url: `http://127.0.0.1:${server.address().port}`, close: () => server.close() };
}
