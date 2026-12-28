// Every docs/samples document that declares a theme applies it on screen and in print.
import { describe, it, expect } from 'vitest';
import { spawn, spawnSync } from 'node:child_process';
import { mkdtempSync, existsSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createServer } from 'node:net';
import { buildDocumentPage } from '../scripts/build-viewer.js';
import { scan } from '../src/index.js';
import { builtinThemeName } from '../src/themes.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const samplesRoot = join(root, 'docs/samples');

function walk(dir) {
  const out = [];
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) out.push(...walk(p));
    else if (name.endsWith('.vdocmd')) out.push(p);
  }
  return out;
}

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

const THEME_BG = {
  playful: '#fff7fb',
  slate: '#f3f5f8',
  dark: '#0f1217',
  brand: null,
  ocean: '#f4f8fb',
  clean: '#ffffff',
  default: '#ffffff',
};

async function openSample(file) {
  // Keep this page off the shared vdocmd-open output path. Other tests rewrite
  // those files; a concurrent truncate leaves the shell default theme "clean"
  // and never sets data-vd-ready.
  const dir = mkdtempSync(join(tmpdir(), 'vdocmd-theme-'));
  const html = join(dir, 'page.html');
  writeFileSync(html, await buildDocumentPage(file, { local: true }));
  const port = await freePort();
  const chrome = spawn(CHROME, [
    '--headless=new', '--disable-gpu', '--no-sandbox', '--disable-dev-shm-usage', '--no-first-run',
    `--remote-debugging-port=${port}`, `--user-data-dir=${join(dir, 'chrome')}`, 'about:blank',
  ], { stdio: 'ignore' });
  const version = await waitJson(`http://127.0.0.1:${port}/json/version`);
  const ws = new WebSocket(version.webSocketDebuggerUrl);
  await new Promise((ok, bad) => { ws.addEventListener('open', ok); ws.addEventListener('error', bad); });
  let next = 0;
  const pending = new Map();
  ws.addEventListener('message', (ev) => {
    const msg = JSON.parse(String(ev.data));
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
  const { targetId } = await send('Target.createTarget', { url: pathToFileURL(html).href });
  const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
  await send('Runtime.enable', {}, sessionId);
  const started = Date.now();
  let booted = false;
  while (Date.now() - started < 20000) {
    const ready = await send('Runtime.evaluate', { expression: 'document.documentElement.getAttribute("data-vd-ready")', returnByValue: true }, sessionId);
    if (ready.result && ready.result.value === 'true') { booted = true; break; }
    await new Promise((r) => setTimeout(r, 150));
  }
  if (!booted) {
    try { ws.close(); } catch { /* already closed */ }
    chrome.kill('SIGKILL');
    throw new Error('viewer did not finish loading ' + file);
  }
  const read = async (media) => {
    await send('Emulation.setEmulatedMedia', { media }, sessionId);
    const r = await send('Runtime.evaluate', {
      returnByValue: true,
      expression: `(() => {
        const h1 = document.querySelector('#vd-doc h1');
        return {
          theme: document.documentElement.getAttribute('data-vd-theme'),
          bgToken: getComputedStyle(document.documentElement).getPropertyValue('--vd-bg').trim(),
          h1Font: h1 ? getComputedStyle(h1).fontFamily : ''
        };
      })()`,
    }, sessionId);
    return r.result.value;
  };
  return {
    read,
    close() {
      try { ws.close(); } catch { /* already closed */ }
      chrome.kill('SIGKILL');
    },
  };
}

const files = walk(samplesRoot).filter((f) => scan(readFileSync(f, 'utf8')).theme);

describe.skipIf(!CHROME)('sample themes on screen and in print', () => {
  it.each(files.map((f) => [f.slice(root.length + 1), f]))('%s applies its declared theme', async (_rel, file) => {
    const declared = scan(readFileSync(file, 'utf8')).theme;
    const id = builtinThemeName(declared) || declared;
    const page = await openSample(file);
    try {
      for (const media of ['screen', 'print']) {
        const got = await page.read(media);
        expect(got.theme, media + ' theme').toBe(declared === 'default' ? 'clean' : id);
        if (declared === 'playful') expect(got.h1Font, media + ' heading font').toMatch(/Fredoka/i);
        else if (THEME_BG[declared] || THEME_BG[id]) expect(got.bgToken, media + ' --vd-bg').toBe(THEME_BG[declared] || THEME_BG[id]);
        else expect(got.bgToken, media + ' --vd-bg').toBeTruthy();
      }
    } finally {
      page.close();
    }
  }, 60000);
});
