// Headless Chromium: the unsafe-gate samples show or hide the warning bar,
// and no remote image is fetched before the reader approves it.
import { describe, it, expect } from 'vitest';
import { spawn, spawnSync } from 'node:child_process';
import { mkdtempSync, existsSync, readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createServer } from 'node:net';
import { renderToTemp } from '../src/open-node.js';
import { lint, fmt } from '../src/index.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const samples = join(root, 'docs/samples/unsafe-gate');
const REMOTE = [
  'https://vdocmd.com/icons/icon-192.png',
  'https://vdocmd.com/icons/icon-512.png',
  'https://upload.wikimedia.org/wikipedia/commons/4/47/PNG_transparency_demonstration_1.png',
];

function findChrome() {
  const named = ['google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser', 'chrome'];
  for (const n of named) {
    const r = spawnSync(n, ['--version'], { encoding: 'utf8' });
    if (r.status === 0) return n;
  }
  for (const p of ['/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium', '/usr/bin/chromium-browser']) {
    if (existsSync(p)) return p;
  }
  return null;
}

const CHROME = findChrome();

function freePort() {
  return new Promise((resolve, reject) => {
    const s = createServer();
    s.listen(0, '127.0.0.1', () => {
      const { port } = s.address();
      s.close((err) => (err ? reject(err) : resolve(port)));
    });
    s.on('error', reject);
  });
}

async function waitJson(url, tries = 40) {
  for (let i = 0; i < tries; i++) {
    try {
      const r = await fetch(url);
      if (r.ok) return await r.json();
    } catch { /* chrome is still starting */ }
    await new Promise((r) => setTimeout(r, 150));
  }
  throw new Error('chrome debugging endpoint did not start');
}

async function openSample(name) {
  const html = await renderToTemp(join(samples, name));
  const port = await freePort();
  const dir = mkdtempSync(join(tmpdir(), 'vdocmd-unsafe-'));
  const chrome = spawn(CHROME, [
    '--headless=new',
    '--disable-gpu',
    '--no-sandbox',
    '--disable-dev-shm-usage',
    '--no-first-run',
    `--remote-debugging-port=${port}`,
    `--user-data-dir=${dir}`,
    'about:blank',
  ], { stdio: 'ignore' });
  const version = await waitJson(`http://127.0.0.1:${port}/json/version`);
  const ws = new WebSocket(version.webSocketDebuggerUrl);
  await new Promise((ok, bad) => { ws.addEventListener('open', ok); ws.addEventListener('error', bad); });
  let next = 0;
  const pending = new Map();
  const requests = [];
  ws.addEventListener('message', (ev) => {
    const msg = JSON.parse(String(ev.data));
    if (msg.method === 'Network.requestWillBeSent' && msg.params && msg.params.request) {
      requests.push(msg.params.request.url);
    }
    if (msg.id && pending.has(msg.id)) {
      const { ok, bad } = pending.get(msg.id);
      pending.delete(msg.id);
      if (msg.error) bad(new Error(msg.error.message));
      else ok(msg.result);
    }
  });
  const send = (method, params = {}, sessionId) => new Promise((ok, bad) => {
    const id = ++next;
    pending.set(id, { ok, bad });
    ws.send(JSON.stringify({ id, method, params, sessionId }));
  });
  const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
  const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
  await send('Network.enable', {}, sessionId);
  await send('Page.enable', {}, sessionId);
  await send('Runtime.enable', {}, sessionId);
  await send('Page.navigate', { url: pathToFileURL(html).href }, sessionId);
  const started = Date.now();
  while (Date.now() - started < 20000) {
    const ready = await send('Runtime.evaluate', { expression: 'document.documentElement.getAttribute("data-vd-ready")', returnByValue: true }, sessionId);
    if (ready.result && ready.result.value === 'true') break;
    await new Promise((r) => setTimeout(r, 200));
  }
  await new Promise((r) => setTimeout(r, 400));
  const snap = await send('Runtime.evaluate', {
    returnByValue: true,
    expression: `(() => {
      const bar = document.getElementById('vd-unsafe');
      const imgs = [...document.querySelectorAll('#vd-doc img')].map((img) => ({
        src: img.getAttribute('src'),
        remote: img.getAttribute('data-vd-remote'),
      }));
      return {
        hidden: !bar || bar.hidden,
        text: bar ? bar.textContent : '',
        buttons: bar ? [...bar.querySelectorAll('button')].map((b) => b.textContent) : [],
        imgs,
      };
    })()`,
  }, sessionId);
  return {
    snap: snap.result.value,
    requests,
    close() {
      try { ws.close(); } catch { /* already closed */ }
      chrome.kill('SIGKILL');
    },
  };
}

describe('unsafe-gate samples', () => {
  it.each(['with-declaration.vdocmd', 'without-declaration.vdocmd'])('%s is canonical and lint-clean', (name) => {
    const src = readFileSync(join(samples, name), 'utf8');
    expect(fmt(src)).toBe(src);
    expect(lint(src)).toEqual([]);
    for (const url of REMOTE) expect(src).toContain(url);
  });
});

describe.skipIf(!CHROME)('headless unsafe gate', () => {
  it('shows the warning bar for the declared sample and fetches nothing before approval', async () => {
    const page = await openSample('with-declaration.vdocmd');
    try {
      expect(page.snap.hidden).toBe(false);
      expect(page.snap.text).toMatch(/Load this one/);
      expect(page.snap.text).toMatch(/Allow all for this doc/);
      expect(page.snap.buttons.filter((t) => t === 'Load this one')).toHaveLength(3);
      expect(page.snap.imgs).toHaveLength(3);
      for (const img of page.snap.imgs) {
        expect(img.src).toBeNull();
        expect(REMOTE).toContain(img.remote);
      }
      for (const url of REMOTE) expect(page.requests, url).not.toContain(url);
    } finally {
      page.close();
    }
  }, 60000);

  it('offers nothing and fetches nothing when the declaration is missing', async () => {
    const page = await openSample('without-declaration.vdocmd');
    try {
      expect(page.snap.hidden).toBe(true);
      expect(page.snap.text).toBe('');
      expect(page.snap.buttons).toEqual([]);
      expect(page.snap.imgs).toHaveLength(3);
      for (const img of page.snap.imgs) {
        expect(img.src).toBeNull();
        expect(REMOTE).toContain(img.remote);
      }
      for (const url of REMOTE) expect(page.requests, url).not.toContain(url);
    } finally {
      page.close();
    }
  }, 60000);
});
