// Headless Chromium: remote images stay blocked until approval, the Safety
// panel reports them, and remembered / always-allow settings behave as specified.
import { describe, it, expect } from 'vitest';
import { spawn, spawnSync } from 'node:child_process';
import { mkdtempSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createServer } from 'node:net';
import { createServer as createHttpServer } from 'node:http';
import { renderToTemp } from '../src/open-node.js';
import { lint, fmt } from '../src/index.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const sample = join(root, 'docs/samples/unsafe-gate/remote-images.vdocmd');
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

async function waitJson(url, tries = 100) {
  for (let i = 0; i < tries; i++) {
    try {
      const r = await fetch(url);
      if (r.ok) return await r.json();
    } catch { /* chrome is still starting */ }
    await new Promise((r) => setTimeout(r, 150));
  }
  throw new Error('chrome debugging endpoint did not start');
}

function serveFile(html, port = 0) {
  const state = { html };
  return new Promise((resolve, reject) => {
    const server = createHttpServer((req, res) => {
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
      res.end(readFileSync(state.html));
    });
    server.listen(port, '127.0.0.1', () => {
      const bound = server.address().port;
      resolve({ server, url: `http://127.0.0.1:${bound}/`, port: bound, state });
    });
    server.on('error', reject);
  });
}

async function openPage(html, profile, port = 0) {
  const hosted = await serveFile(html, port);
  const debugPort = await freePort();
  const dir = profile || mkdtempSync(join(tmpdir(), 'vdocmd-unsafe-'));
  const launch = () => spawn(CHROME, [
    '--headless=new', '--disable-gpu', '--no-sandbox', '--disable-dev-shm-usage', '--no-first-run',
    `--remote-debugging-port=${debugPort}`, `--user-data-dir=${dir}`, 'about:blank',
  ], { stdio: 'ignore' });
  let chrome = launch();
  let version;
  try {
    version = await waitJson(`http://127.0.0.1:${debugPort}/json/version`);
  } catch {
    chrome.kill('SIGKILL');
    await new Promise((r) => setTimeout(r, 300));
    chrome = launch();
    version = await waitJson(`http://127.0.0.1:${debugPort}/json/version`);
  }
  const ws = new WebSocket(version.webSocketDebuggerUrl);
  await new Promise((ok, bad) => { ws.addEventListener('open', ok); ws.addEventListener('error', bad); });
  let next = 0;
  const pending = new Map();
  const requests = [];
  ws.addEventListener('message', (ev) => {
    const msg = JSON.parse(String(ev.data));
    if (msg.method === 'Network.requestWillBeSent' && msg.params && msg.params.request) requests.push(msg.params.request.url);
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
  await send('Page.navigate', { url: hosted.url }, sessionId);
  const started = Date.now();
  while (Date.now() - started < 20000) {
    const ready = await send('Runtime.evaluate', { expression: 'document.documentElement.getAttribute("data-vd-ready")', returnByValue: true }, sessionId);
    if (ready.result && ready.result.value === 'true') break;
    await new Promise((r) => setTimeout(r, 200));
  }
  await new Promise((r) => setTimeout(r, 400));
  const evaluate = async (expression) => {
    const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true }, sessionId);
    return r.result.value;
  };
  const reload = async () => {
    requests.length = 0;
    await send('Page.navigate', { url: hosted.url }, sessionId);
    const again = Date.now();
    while (Date.now() - again < 20000) {
      const ready = await send('Runtime.evaluate', { expression: 'document.documentElement.getAttribute("data-vd-ready")', returnByValue: true }, sessionId);
      if (ready.result && ready.result.value === 'true') break;
      await new Promise((r) => setTimeout(r, 200));
    }
    await new Promise((r) => setTimeout(r, 400));
  };
  return {
    requests,
    evaluate,
    reload,
    setHtml(path) { hosted.state.html = path; },
    dir,
    port: hosted.port,
    close() {
      try { ws.close(); } catch { /* already closed */ }
      chrome.kill('SIGKILL');
      hosted.server.close();
    },
  };
}

const SNAP = `(() => {
  const panel = document.getElementById('vd-lint');
  const safety = document.getElementById('vd-safety');
  return {
    panelHidden: !panel || panel.hidden,
    safetyHidden: !safety || safety.hidden,
    warn: (document.getElementById('vd-warn') || {}).textContent || '',
    safetyText: safety ? safety.textContent : '',
    imgs: [...document.querySelectorAll('#vd-doc img')].map((img) => ({ src: img.getAttribute('src'), remote: img.getAttribute('data-vd-remote') })),
  };
})()`;

describe('remote-image sample', () => {
  it('is canonical and lint-clean', () => {
    const src = readFileSync(sample, 'utf8');
    expect(fmt(src)).toBe(src);
    expect(lint(src)).toEqual([]);
    for (const url of REMOTE) expect(src).toContain(url);
  });
  it('warns that allow-unsafe is obsolete', () => {
    expect(lint('---\nallow-unsafe: true\n---\n\n# Hi\n').map((w) => w.code)).toContain('W219');
  });
});

describe.skipIf(!CHROME)('headless remote resource gate', () => {
  it('blocks every remote image, fetches nothing, and auto-expands Safety', async () => {
    const html = await renderToTemp(sample);
    const page = await openPage(html);
    try {
      const snap = await page.evaluate(SNAP);
      expect(snap.panelHidden).toBe(false);
      expect(snap.safetyHidden).toBe(false);
      expect(snap.warn).toMatch(/3 safety/);
      expect(snap.safetyText).toMatch(/Load this one/);
      expect(snap.safetyText).toMatch(/Load all/);
      expect(snap.safetyText).toMatch(/Ignore all/);
      expect(snap.imgs).toHaveLength(3);
      for (const img of snap.imgs) {
        expect(img.src).toBeNull();
        expect(REMOTE).toContain(img.remote);
      }
      for (const url of REMOTE) expect(page.requests, url).not.toContain(url);
    } finally {
      page.close();
    }
  }, 60000);

  it('keeps the panel collapsed when there are only syntax warnings', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'vdocmd-syntax-'));
    const file = join(dir, 'syntax.vdocmd');
    writeFileSync(file, '::: callout bogus=1\nText\n:::\n');
    const html = await renderToTemp(file);
    const page = await openPage(html);
    try {
      const snap = await page.evaluate(SNAP);
      expect(snap.panelHidden).toBe(true);
      expect(snap.warn).toMatch(/syntax/);
      expect(snap.warn).not.toMatch(/[1-9] safety/);
    } finally {
      page.close();
    }
  }, 60000);

  it('Load this one fetches only that URL', async () => {
    const html = await renderToTemp(sample);
    const page = await openPage(html);
    try {
      await page.evaluate(`document.querySelector('[data-vd-load="${REMOTE[0]}"]').click()`);
      await new Promise((r) => setTimeout(r, 800));
      const snap = await page.evaluate(SNAP);
      const loaded = snap.imgs.filter((img) => img.src);
      expect(loaded).toHaveLength(1);
      expect(loaded[0].src).toBe(REMOTE[0]);
      expect(page.requests).toContain(REMOTE[0]);
      expect(page.requests).not.toContain(REMOTE[1]);
      expect(page.requests).not.toContain(REMOTE[2]);
    } finally {
      page.close();
    }
  }, 60000);

  it('reloads a remembered approval and asks again when the URL set changes', async () => {
    const html = await renderToTemp(sample);
    const page = await openPage(html);
    try {
      await page.evaluate(`document.getElementById('vd-safety-remember').checked = true; document.getElementById('vd-safety-load-all').click()`);
      await new Promise((r) => setTimeout(r, 800));
      expect(await page.evaluate(`localStorage.getItem('vdocmd:remote-ok')`)).toBeTruthy();
      await page.reload();
      const snap = await page.evaluate(SNAP);
      expect(snap.imgs.every((img) => img.src)).toBe(true);
      expect(page.requests.some((u) => REMOTE.includes(u))).toBe(true);
      const changed = mkdtempSync(join(tmpdir(), 'vdocmd-changed-'));
      const file = join(changed, 'remote-images.vdocmd');
      writeFileSync(file, readFileSync(sample, 'utf8') + '\n![extra](https://vdocmd.com/icons/icon-maskable-192.png)\n');
      page.setHtml(await renderToTemp(file));
      await page.reload();
      const next = await page.evaluate(SNAP);
      expect(next.imgs.some((img) => !img.src)).toBe(true);
      expect(page.requests).not.toContain('https://vdocmd.com/icons/icon-maskable-192.png');
    } finally {
      page.close();
    }
  }, 90000);

  it('Always allow loads remote images and does not auto-expand the panel', async () => {
    const html = await renderToTemp(sample);
    const page = await openPage(html);
    try {
      await page.evaluate(`localStorage.setItem('vdocmd:remote-always', '1')`);
      await page.reload();
      const snap = await page.evaluate(SNAP);
      expect(snap.imgs.every((img) => img.src)).toBe(true);
      expect(snap.panelHidden).toBe(true);
      expect(snap.warn).toMatch(/3 safety/);
      expect(page.requests.some((u) => REMOTE.includes(u))).toBe(true);
    } finally {
      page.close();
    }
  }, 60000);
});
