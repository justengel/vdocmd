
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { readFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import { buildViewer } from '../scripts/build-viewer.js';
import { JSDOM, VirtualConsole } from 'jsdom';
import { createHash } from 'node:crypto';
import { siblingReferences, handleLaunch, openHandle, createWatcher, initPwa, LS_INSTALL_DISMISSED } from '../viewer/pwa.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
// own output folder: other test files rebuild dist/ in parallel
const dist = mkdtempSync(join(tmpdir(), 'vdocmd-pwa-test-'));
let hosted;

afterAll(() => { rmSync(dist, { recursive: true, force: true }); });
beforeAll(async () => {
  const out = await buildViewer({ quiet: true, siteUrl: 'https://vdocmd.com/', localExtensions: 'opt-in', outDir: dist });
  hosted = { html: readFileSync(join(dist, 'vdocmd-viewer.html'), 'utf8') };
  void out;
}, 120000);

function pngSize(file) {
  const b = readFileSync(file);
  expect(b.subarray(1, 4).toString('ascii')).toBe('PNG');
  return [b.readUInt32BE(16), b.readUInt32BE(20)];
}

describe('hosted web app manifest', () => {
  const manifest = () => JSON.parse(readFileSync(join(dist, 'manifest.webmanifest'), 'utf8'));
  it('has the app identity, root scope and standalone display', () => {
    const m = manifest();
    expect(m.name).toBe('vdoc Markdown');
    expect(m.short_name).toBe('vdoc md');
    expect(m.start_url).toBe('./vdocmd-viewer.html');
    expect(m.id).toBe('./');
    expect(m.scope).toBe('./');
    expect(m.display).toBe('standalone');
    expect(m.theme_color).toMatch(/^#[0-9a-f]{6}$/i);
  });
  it('does not register file handlers on the regular site install', () => {
    expect(manifest().file_handlers).toBeUndefined();
    expect(manifest().launch_handler).toBeUndefined();
  });
  it('registers .md and .vdocmd only on the opt-in app manifest', () => {
    const app = JSON.parse(readFileSync(join(dist, 'app/manifest.webmanifest'), 'utf8'));
    expect(app.id).toBe('./');
    expect(app.scope).toBe('./');
    expect(app.file_handlers).toEqual([{
      action: './',
      accept: { 'text/markdown': ['.md', '.markdown'], 'text/x-vdocmd': ['.vdocmd'] },
    }]);
    expect(app.launch_handler.client_mode).toBe('navigate-new');
    const html = readFileSync(join(dist, 'app/index.html'), 'utf8');
    expect(html).toContain('<link rel="manifest" href="manifest.webmanifest">');
    expect(html).toContain('id="vd-app-install"');
    expect(html).toContain('does <strong>not</strong> become the default');
  });
  it('ships 192 and 512 icons, including maskable', () => {
    const icons = manifest().icons;
    for (const size of [192, 512]) {
      for (const purpose of ['any', 'maskable']) {
        const icon = icons.find((i) => i.sizes === size + 'x' + size && i.purpose === purpose);
        expect(icon, size + ' ' + purpose).toBeTruthy();
        expect(pngSize(join(dist, icon.src.replace(/^\.\//, '')))).toEqual([size, size]);
      }
    }
  });
  it('is linked from the hosted viewer and allowed by its CSP, with the service worker', () => {
    const html = hosted.html;
    expect(html).toContain('<link rel="manifest" href="manifest.webmanifest">');
    const csp = html.match(/Content-Security-Policy" content="([^"]+)"/)[1];
    expect(csp).toContain("worker-src 'self'");
    expect(csp).toContain("manifest-src 'self'");
    expect(readFileSync(join(dist, 'index.html'), 'utf8')).toContain('<link rel="manifest" href="manifest.webmanifest">');
    expect(html).toContain('+ Open');
    expect(html).toContain('id="vd-install-hint"');
  });
  it('is not added to the single-file viewer', async () => {
    const out = await buildViewer({ quiet: true, write: false });
    const viewer = out.find((o) => o.name === 'vdocmd-viewer.html');
    expect(viewer.html).not.toContain('<link rel="manifest"');
  });
});

// Load dist/sw.js in a fake ServiceWorkerGlobalScope and drive its fetch handler.
async function loadSw() {
  const listeners = {};
  const stores = new Map();
  const puts = [];
  const fetched = [];
  const keyOf = (r) => (typeof r === 'string' ? new URL(r, 'https://vdocmd.com/').href : r.url);
  const caches = {
    async open(name) {
      if (!stores.has(name)) stores.set(name, new Map());
      const s = stores.get(name);
      return {
        async addAll(reqs) { for (const r of reqs) s.set(keyOf(r), new Response('cached ' + keyOf(r))); },
        async put(r, res) { puts.push(keyOf(r)); s.set(keyOf(r), res); },
        async match(r) { const hit = s.get(keyOf(r)); return hit ? hit.clone() : undefined; },
        async keys() { return [...s.keys()].map((u) => ({ url: u })); },
      };
    },
    async keys() { return [...stores.keys()]; },
    async delete(k) { return stores.delete(k); },
  };
  const self = {
    registration: { scope: 'https://vdocmd.com/' },
    location: new URL('https://vdocmd.com/sw.js'),
    clients: { claim: async () => {} },
    skipWaiting: async () => {},
    addEventListener: (t, f) => { listeners[t] = f; },
  };
  const fetch = async (r) => { fetched.push(keyOf(r)); const res = new Response('net ' + keyOf(r)); Object.defineProperty(res, 'type', { value: 'basic' }); return res; };
  class ScopedRequest extends Request { constructor(u, o) { super(new URL(u, self.registration.scope).href, o); } }
  vm.runInNewContext(readFileSync(join(dist, 'sw.js'), 'utf8'), { self, caches, fetch, URL, Request: ScopedRequest, Response, Promise, JSON });
  const lifecycle = async (t) => { const ps = []; listeners[t]({ waitUntil: (p) => ps.push(p) }); await Promise.all(ps); };
  const request = (url, { method = 'GET', mode = 'cors' } = {}) => ({ url, method, mode, clone() { return this; } });
  const dispatch = (req) => {
    let responded = null;
    listeners.fetch({ request: req, respondWith: (p) => { responded = p; } });
    return responded;
  };
  return { lifecycle, request, dispatch, stores, puts, fetched, caches };
}

describe('hosted service worker', () => {
  it('precaches the viewer, manifest and icons in a versioned cache', async () => {
    const sw = await loadSw();
    await sw.lifecycle('install');
    const names = [...sw.stores.keys()];
    expect(names).toHaveLength(1);
    expect(names[0]).toMatch(/^vdocmd-site-0\.4\.0-[0-9a-f]{12}$/);
    const keys = [...sw.stores.get(names[0]).keys()].map((u) => new URL(u).pathname);
    expect(keys).toEqual(expect.arrayContaining(['/vdocmd-viewer.html', '/manifest.webmanifest', '/icons/icon-192.png', '/icons/icon-512.png']));
  });
  it('precaches only the lean viewer assets, not the homepage, samples or agent docs', async () => {
    const sw = await loadSw();
    await sw.lifecycle('install');
    const [name] = [...sw.stores.keys()];
    const keys = [...sw.stores.get(name).keys()].map((u) => new URL(u).pathname.slice(1)).sort();
    expect(keys).toEqual([
      'app/index.html',
      'app/manifest.webmanifest',
      'ext/vdocmd-ext-vd-chart.js',
      'icons/icon-192.png',
      'icons/icon-512.png',
      'icons/icon-maskable-192.png',
      'icons/icon-maskable-512.png',
      'manifest.webmanifest',
      'vdocmd-ext-frame.html',
      'vdocmd-viewer.html',
    ]);
    const text = readFileSync(join(dist, 'sw.js'), 'utf8');
    expect(text).toMatch(/const LAZY = \["vdocmd-mermaid\.js"\];/);
    expect(keys).not.toContain('vdocmd-mermaid.js');
  });
  it('leaves the homepage, sample pages and agent docs to the network', async () => {
    const sw = await loadSw();
    await sw.lifecycle('install');
    for (const f of ['', 'index.html', 'design-review.html', 'sloppy-ai.html', 'showcase.html', 'cheat-sheet.html', 'extensions.html', 'llms.txt', 'vdocmd-for-agents.md']) {
      expect(sw.dispatch(sw.request('https://vdocmd.com/' + f, { mode: f.endsWith('.txt') || f.endsWith('.md') ? 'cors' : 'navigate' })), f).toBeNull();
    }
  });
  it('removes old vdocmd caches on activate', async () => {
    const sw = await loadSw();
    await sw.caches.open('vdocmd-site-0.1.0-old');
    await sw.caches.open('other-cache');
    await sw.lifecycle('install');
    await sw.lifecycle('activate');
    expect([...sw.stores.keys()].sort()).toEqual(['other-cache', [...sw.stores.keys()].find((k) => /^vdocmd-site-0\.4\.0-/.test(k))].sort());
  });
  it('never handles documents, cross-origin requests or non-GET requests', async () => {
    const sw = await loadSw();
    await sw.lifecycle('install');
    expect(sw.dispatch(sw.request('https://vdocmd.com/docs/samples/showcase.vdocmd'))).toBeNull();
    expect(sw.dispatch(sw.request('https://vdocmd.com/my-notes.vdocmd'))).toBeNull();
    expect(sw.dispatch(sw.request('https://example.com/vdocmd-viewer.html'))).toBeNull();
    expect(sw.dispatch(sw.request('https://vdocmd.com/manifest.webmanifest', { method: 'POST' }))).toBeNull();
    expect(sw.dispatch(sw.request('https://vdocmd.com/sw.js'))).toBeNull();
  });
  it('serves site assets and caches Mermaid on first use only', async () => {
    const sw = await loadSw();
    await sw.lifecycle('install');
    const icon = sw.dispatch(sw.request('https://vdocmd.com/icons/icon-192.png'));
    expect(icon).not.toBeNull();
    await icon;
    const m = sw.dispatch(sw.request('https://vdocmd.com/vdocmd-mermaid.js'));
    expect(m).not.toBeNull();
    expect(await (await m).text()).toBe('net https://vdocmd.com/vdocmd-mermaid.js');
    expect(sw.puts).toContain('https://vdocmd.com/vdocmd-mermaid.js');
    const nav = sw.dispatch(sw.request('https://vdocmd.com/vdocmd-viewer.html', { mode: 'navigate' }));
    expect(nav).not.toBeNull();
    expect(await (await nav).text()).toBe('net https://vdocmd.com/vdocmd-viewer.html');
  });
});

describe('opt-in app page', () => {
  it('renders a file delivered through launchQueue and does not prompt to install on load', async () => {
    const html = readFileSync(join(dist, 'app/index.html'), 'utf8');
    let consumer = null;
    let prompted = 0;
    const errors = [];
    const vc = new VirtualConsole();
    vc.on('jsdomError', (e) => errors.push(String(e && e.message ? e.message : e)));
    const dom = new JSDOM(html, {
      runScripts: 'dangerously',
      pretendToBeVisual: true,
      url: 'https://vdocmd.com/app/',
      virtualConsole: vc,
      beforeParse(win) {
        win.launchQueue = { setConsumer(fn) { consumer = fn; } };
        win.addEventListener('beforeinstallprompt', (e) => {
          const orig = e.prompt;
          e.prompt = () => { prompted++; if (orig) orig.call(e); };
        });
      },
    });
    const doc = dom.window.document;
    await new Promise((r) => setTimeout(r, 40));
    expect(typeof consumer, errors.join(' | ')).toBe('function');
    const event = new dom.window.Event('beforeinstallprompt');
    event.prompt = () => { prompted++; };
    event.preventDefault = () => {};
    dom.window.dispatchEvent(event);
    expect(prompted).toBe(0);
    await consumer({
      files: [{
        kind: 'file',
        name: 'notes.md',
        getFile: async () => ({ name: 'notes.md', lastModified: 1, text: async () => '# Launched notes\n\nHello from the file.' }),
      }],
    });
    await new Promise((r) => setTimeout(r, 30));
    expect(doc.getElementById('vd-doc').textContent).toContain('Launched notes');
    expect(doc.getElementById('vd-doc').textContent).toContain('Hello from the file.');
    dom.window.close();
  });
});

describe('launchQueue consumer', () => {
  it('reads the launched file through its handle and passes it on', async () => {
    const calls = [];
    const handle = { kind: 'file', name: 'todo.vdocmd', getFile: async () => ({ name: 'todo.vdocmd', lastModified: 5, text: async () => '# Todo' }) };
    const ok = await handleLaunch({ files: [handle] }, async (file, h) => { calls.push([file.name, await file.text(), h === handle]); });
    expect(ok).toBe(true);
    expect(calls).toEqual([['todo.vdocmd', '# Todo', true]]);
  });
  it('does nothing for a launch without files, and ignores directories', async () => {
    expect(await handleLaunch({ files: [] }, async () => { throw new Error('no'); })).toBe(false);
    expect(await handleLaunch({}, async () => { throw new Error('no'); })).toBe(false);
    expect(await openHandle({ kind: 'directory' }, async () => {})).toBe(false);
  });
});

describe('sibling file notice', () => {
  it('finds relative images and theme files, not URLs', () => {
    expect(siblingReferences('![a](img/a.png) ![b](https://x/b.png) ![c](data:image/png;base64,AA)\n<img src="./d.png">')).toEqual(['img/a.png', './d.png']);
    expect(siblingReferences('---\ntheme: ./ocean.theme.json\n---\n')).toEqual(['./ocean.theme.json']);
    expect(siblingReferences('# Plain\n\nNo files.')).toEqual([]);
  });
});

describe('live reload watcher', () => {
  it('re-reads only when lastModified changes and only while visible', async () => {
    let modified = 1;
    const handle = { kind: 'file', name: 'a.vdocmd', getFile: async () => ({ name: 'a.vdocmd', lastModified: modified }) };
    const changes = [];
    const listeners = {};
    const doc = { visibilityState: 'visible', addEventListener: (t, f) => { listeners[t] = f; } };
    const win = { setInterval: () => 1, clearInterval: () => {} };
    const w = createWatcher({ doc, win, onChange: (f) => { changes.push(f.lastModified); } });
    await w.watch(handle, { lastModified: 1 });
    await w.check();
    expect(changes).toEqual([]);
    modified = 2;
    doc.visibilityState = 'hidden';
    await w.check();
    expect(changes).toEqual([]);
    doc.visibilityState = 'visible';
    await w.check();
    expect(changes).toEqual([2]);
    w.stop();
  });
});


// Fake hosted page for initPwa: records window listeners and the launchQueue consumer.
function fakeHostedPage(stored = {}) {
  const listeners = {};
  const store = { ...stored };
  const hint = { hidden: true, querySelector: () => null };
  const doc = {
    visibilityState: 'visible',
    querySelector: (sel) => (sel === 'link[rel="manifest"]' ? { getAttribute: () => 'manifest.webmanifest' } : null),
    getElementById: (id) => (id === 'vd-install-hint' ? hint : null),
    addEventListener: () => {},
  };
  let consumer = null;
  const win = {
    location: { protocol: 'https:', href: 'https://vdocmd.com/vdocmd-viewer.html' },
    navigator: {},
    addEventListener: (t, f) => { (listeners[t] ||= []).push(f); },
    launchQueue: { setConsumer: (fn) => { consumer = fn; } },
    matchMedia: () => ({ matches: false }),
    setInterval: () => 1,
    clearInterval: () => {},
  };
  const shown = [];
  initPwa({
    showFile: async (file) => { shown.push(file.name); },
    lsGet: (k) => (k in store ? store[k] : null),
    lsSet: (k, v) => { if (v === null) delete store[k]; else store[k] = v; },
    doc, win,
  });
  const fire = (t, e = {}) => { for (const f of listeners[t] || []) f(e); };
  const offerInstall = () => fire('beforeinstallprompt', { preventDefault() {} });
  return { hint, store, shown, fire, offerInstall, launch: (params) => consumer(params) };
}

describe('install hint stays hidden once the web app is installed', () => {
  const handle = { kind: 'file', name: 'todo.vdocmd', getFile: async () => ({ name: 'todo.vdocmd', lastModified: 5 }) };
  const tick = () => new Promise((r) => setTimeout(r, 0));

  it('shows the hint when the browser offers installation and nothing is remembered', () => {
    const p = fakeHostedPage();
    p.offerInstall();
    expect(p.hint.hidden).toBe(false);
  });
  it('remembers appinstalled in localStorage, so a later offer (e.g. in browser-tab mode) does not show the hint', () => {
    const p = fakeHostedPage();
    p.offerInstall();
    p.fire('appinstalled');
    expect(p.hint.hidden).toBe(true);
    expect(p.store[LS_INSTALL_DISMISSED]).toBe('1');
    p.offerInstall();
    expect(p.hint.hidden).toBe(true);
    const again = fakeHostedPage(p.store);
    again.offerInstall();
    expect(again.hint.hidden).toBe(true);
  });
  it('treats a file launched through launchQueue as installed: hides the hint and remembers it', async () => {
    const p = fakeHostedPage();
    p.offerInstall();
    expect(p.hint.hidden).toBe(false);
    await p.launch({ files: [handle] });
    await tick();
    expect(p.shown).toEqual(['todo.vdocmd']);
    expect(p.hint.hidden).toBe(true);
    expect(p.store[LS_INSTALL_DISMISSED]).toBe('1');
    // browser-tab mode: the browser offers installation again later
    p.offerInstall();
    expect(p.hint.hidden).toBe(true);
    const again = fakeHostedPage(p.store);
    again.offerInstall();
    expect(again.hint.hidden).toBe(true);
  });
  it('does not call the install prompt when the page loads', () => {
    let prompted = 0;
    const p = fakeHostedPage();
    p.fire('beforeinstallprompt', { preventDefault() {}, prompt() { prompted++; } });
    expect(prompted).toBe(0);
  });
  it('does not remember a launch without files', async () => {
    const p = fakeHostedPage();
    await p.launch({ files: [] });
    await p.launch({});
    expect(p.store[LS_INSTALL_DISMISSED]).toBeUndefined();
    p.offerInstall();
    expect(p.hint.hidden).toBe(false);
  });
});
