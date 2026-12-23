// The live split-pane editor (hosted SITE/edit/): packaging, the strict CSP,
// relative references from the edit/ folder, and the editor behaviour in jsdom
// (debounced auto-render, manual mode for large or slow files, live warnings,
// no script injection, the draft in localStorage).
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { readFileSync, existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { JSDOM, VirtualConsole } from 'jsdom';
import { buildViewer } from '../scripts/build-viewer.js';

const SITE = 'https://vdocmd.com/';
const dist = mkdtempSync(join(tmpdir(), 'vdocmd-editor-test-'));
const plain = mkdtempSync(join(tmpdir(), 'vdocmd-editor-plain-'));
let html = '';

beforeAll(async () => {
  await buildViewer({ quiet: true, siteUrl: SITE, localExtensions: 'opt-in', outDir: dist });
  html = readFileSync(join(dist, 'edit', 'index.html'), 'utf8');
}, 180000);
afterAll(() => {
  rmSync(dist, { recursive: true, force: true });
  rmSync(plain, { recursive: true, force: true });
});

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// opts.storage: localStorage entries before boot; opts.slow: () => extra ms per performance.now call
function open({ storage = {}, now = null, url = SITE + 'edit/' } = {}) {
  const errors = [];
  const vc = new VirtualConsole();
  vc.on('jsdomError', (e) => errors.push(String(e && e.message ? e.message : e)));
  const dom = new JSDOM(html, {
    runScripts: 'dangerously',
    pretendToBeVisual: true,
    url,
    virtualConsole: vc,
    beforeParse(win) {
      for (const [k, v] of Object.entries(storage)) win.localStorage.setItem(k, v);
      if (now) win.performance.now = now(win.performance.now.bind(win.performance));
    },
  });
  const win = dom.window;
  const doc = win.document;
  if (doc.documentElement.getAttribute('data-vd-ready') !== 'true') throw new Error('editor did not boot: ' + errors.join(' | '));
  const ta = doc.getElementById('vd-editor');
  const type = (text) => {
    ta.value = text;
    ta.dispatchEvent(new win.Event('input', { bubbles: true }));
  };
  const preview = () => doc.getElementById('vd-doc');
  return { dom, win, doc, ta, type, preview, errors, $: (id) => doc.getElementById(id) };
}

describe('editor packaging', () => {
  it('the hosted build emits edit/index.html (SITE/edit and SITE/edit/)', () => {
    expect(existsSync(join(dist, 'edit', 'index.html'))).toBe(true);
    expect(html).toContain('data-vd-editor');
    expect(html).toContain('id="vd-editor"');
  });
  it('non-hosted builds have no editor', async () => {
    const out = await buildViewer({ quiet: true, outDir: plain });
    expect(out.some((o) => o.name.startsWith('edit'))).toBe(false);
    expect(existsSync(join(plain, 'edit'))).toBe(false);
  }, 180000);
  it('the service worker does not precache the editor and keeps the 8 lean assets', () => {
    const sw = readFileSync(join(dist, 'sw.js'), 'utf8');
    const precache = JSON.parse(sw.match(/const PRECACHE = (\[[^\]]*\]);/)[1]);
    expect(precache).toHaveLength(8);
    expect(precache.some((p) => /edit/.test(p))).toBe(false);
  });
  it('shared files are referenced one folder up; no manifest link', () => {
    expect(html).toMatch(/id="vdocmd-mermaid" data-src="\.\.\/vdocmd-mermaid\.js" data-integrity="sha256-[A-Za-z0-9+/]{43}="/);
    expect(html).toContain('id="vdocmd-extensions" data-base="../"');
    expect(html).toContain('href="../icons/icon-192.png"');
    expect(html).toContain('href="../"');
    expect(html).not.toContain('<link rel="manifest"');
  });
  it('the CSP is hash-only and every inline script matches a hash', () => {
    const csp = html.match(/Content-Security-Policy" content="([^"]+)"/)[1];
    const scriptSrc = csp.split(';').find((d) => d.trim().startsWith('script-src'));
    expect(scriptSrc).not.toMatch(/unsafe-inline|unsafe-eval/);
    expect(csp).toContain('frame-src ' + SITE + 'vdocmd-ext-frame.html');
    expect(csp).not.toContain('worker-src');
    const inline = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]);
    expect(inline.length).toBeGreaterThan(0);
    for (const s of inline) {
      const h = "'sha256-" + createHash('sha256').update(s, 'utf8').digest('base64') + "'";
      expect(scriptSrc).toContain(h);
    }
  });
});

describe('editor behaviour (jsdom)', () => {
  it('shows the starter on first load with a callout, tabs and board, badges and a chart', () => {
    const v = open();
    expect(v.ta.value).toContain('::: vd-chart');
    const d = v.preview();
    expect(d.hidden).toBe(false);
    expect(d.querySelector('.vd-callout')).not.toBeNull();
    expect(d.querySelector('.vd-tabs, .vd-board, [role="tablist"]')).not.toBeNull();
    expect(d.querySelector('.vd-board')).not.toBeNull();
    expect(d.querySelectorAll('table .vd-span.vd-badge, table .vd-badge').length).toBeGreaterThanOrEqual(3);
    expect(d.querySelector('[data-vd-ext="vd-chart"], .vd-ext')).not.toBeNull();
    expect(v.$('vd-warn').textContent).toBe('0 warnings');
    expect(v.$('vd-ed-dirty').hidden).toBe(true);
  });

  it('typing updates the preview after the debounce, not before', async () => {
    const v = open();
    v.type('# Hello editor\n\nSome text.');
    expect(v.$('vd-ed-dirty').hidden).toBe(false);
    await sleep(60);
    expect(v.preview().textContent).not.toContain('Hello editor');
    await sleep(400);
    expect(v.preview().querySelector('h1').textContent).toBe('Hello editor');
    expect(v.$('vd-ed-dirty').hidden).toBe(true);
  });

  it('a document over 50 KB turns Auto off; Render and Ctrl+Enter render at once', async () => {
    const v = open();
    const big = '# Big\n\n' + 'Lorem ipsum dolor sit amet.\n\n'.repeat(2200);
    expect(big.length).toBeGreaterThan(50 * 1024);
    v.type(big);
    expect(v.$('vd-ed-auto').checked).toBe(false);
    expect(v.$('vd-ed-status').textContent).toMatch(/^Large file \(\d+ KB\): manual Render$/);
    await sleep(400);
    expect(v.preview().querySelector('h1').textContent).not.toBe('Big');
    expect(v.$('vd-ed-render').classList.contains('vd-ed-pending')).toBe(true);
    v.$('vd-ed-render').click();
    expect(v.preview().querySelector('h1').textContent).toBe('Big');
    expect(v.$('vd-ed-dirty').hidden).toBe(true);
    v.type(big.replace('# Big', '# Bigger'));
    expect(v.preview().querySelector('h1').textContent).toBe('Big');
    v.doc.dispatchEvent(new v.win.KeyboardEvent('keydown', { key: 'Enter', ctrlKey: true, bubbles: true }));
    expect(v.preview().querySelector('h1').textContent).toBe('Bigger');
  });

  it('a slow render (over 120 ms) switches to manual Render', async () => {
    let slow = false;
    const v = open({ now: (real) => { let extra = 0; return () => { if (slow) extra += 200; return real() + extra; }; } });
    expect(v.$('vd-ed-auto').checked).toBe(true);
    slow = true;
    v.type('# Slow one');
    await sleep(400);
    slow = false;
    expect(v.preview().querySelector('h1').textContent).toBe('Slow one');
    expect(v.$('vd-ed-auto').checked).toBe(false);
    expect(v.$('vd-ed-status').textContent).toMatch(/^Slow file: manual Render \(\d+ ms\)$/);
    v.type('# Not yet');
    await sleep(400);
    expect(v.preview().querySelector('h1').textContent).toBe('Slow one');
  });

  it('the warnings pill updates live', async () => {
    const v = open();
    expect(v.$('vd-warn').textContent).toBe('0 warnings');
    v.type('# Doc\n\n::: callout\nUnclosed block');
    await sleep(400);
    expect(v.$('vd-warn').textContent).toMatch(/syntax/);
    expect(v.$('vd-lint-list').textContent).toMatch(/Line \d+/);
    v.type('# Doc\n\nFine.');
    await sleep(400);
    expect(v.$('vd-warn').textContent).toBe('0 warnings');
  });

  it('a <script> tag typed in the editor stays text', async () => {
    const v = open();
    const before = v.doc.querySelectorAll('script').length;
    v.type('# X\n\n<script>window.__pwned = 1</script>\n\n<img src=x onerror="window.__pwned=2">');
    await sleep(400);
    expect(v.preview().querySelector('script')).toBeNull();
    expect(v.preview().querySelector('img[onerror]')).toBeNull();
    expect(v.preview().textContent).toContain('<script>');
    expect(v.doc.querySelectorAll('script').length).toBe(before);
    expect(v.win.__pwned).toBeUndefined();
  });

  it('keeps the draft in localStorage and restores it', async () => {
    const v = open();
    v.type('# Draft kept');
    await sleep(400);
    expect(v.win.localStorage.getItem('vdocmd:editor-draft')).toBe('# Draft kept');
    const w = open({ storage: { 'vdocmd:editor-draft': '# Restored', 'vdocmd:editor-name': 'notes.vdocmd' } });
    expect(w.ta.value).toBe('# Restored');
    expect(w.preview().querySelector('h1').textContent).toBe('Restored');
    expect(w.$('vd-filename').textContent).toBe('notes.vdocmd');
  });

  it('Tab indents, Shift+Tab outdents the selected lines', () => {
    const v = open({ storage: { 'vdocmd:editor-draft': 'a\nb\nc' } });
    const tab = (shift) => v.ta.dispatchEvent(new v.win.KeyboardEvent('keydown', { key: 'Tab', shiftKey: shift, bubbles: true, cancelable: true }));
    v.ta.setSelectionRange(1, 1);
    tab(false);
    expect(v.ta.value).toBe('a  \nb\nc');
    v.ta.value = 'a\nb\nc';
    v.ta.setSelectionRange(0, 3);
    tab(false);
    expect(v.ta.value).toBe('  a\n  b\nc');
    tab(true);
    expect(v.ta.value).toBe('a\nb\nc');
  });

  it('the Format guide from Settings is copied into the editor', () => {
    const v = open();
    v.$('vd-guide').click();
    expect(v.ta.value).toMatch(/^# /);
    expect(v.ta.value).toBe(v.win.localStorage.getItem('vdocmd:editor-draft'));
    expect(v.$('vd-ed-dirty').hidden).toBe(true);
  });

  it('the Light/Dark button drives the appearance mode', () => {
    const v = open();
    const before = v.doc.documentElement.getAttribute('data-vd-scheme');
    v.$('vd-ed-mode').click();
    const after = v.doc.documentElement.getAttribute('data-vd-scheme');
    expect(after).not.toBe(before);
    expect(v.doc.querySelector(`#vd-mode input[value="${after}"]`).checked).toBe(true);
  });

  it('the divider clamps, remembers and resets', () => {
    const v = open();
    const d = v.$('vd-ed-divider');
    for (let i = 0; i < 40; i++) d.dispatchEvent(new v.win.KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    expect(d.getAttribute('aria-valuenow')).toBe('80');
    expect(v.win.localStorage.getItem('vdocmd:editor-split')).toBe('80');
    d.dispatchEvent(new v.win.MouseEvent('dblclick', { bubbles: true }));
    expect(d.getAttribute('aria-valuenow')).toBe('50');
  });
});

describe('custom 404 page', () => {
  it('the hosted build emits 404.html with links to the viewer, the editor and GitHub', () => {
    const p = join(dist, '404.html');
    expect(existsSync(p)).toBe(true);
    const page = readFileSync(p, 'utf8');
    expect(page).toContain('<a class="btn primary" href="/">Viewer</a>');
    expect(page).toContain('href="/edit/">Editor</a>');
    expect(page).toContain('href="https://github.com/justengel/vdocmd">GitHub</a>');
    expect(page).toContain('src="/icons/icon-192.png"');
    expect(page).toContain('prefers-color-scheme: dark');
    expect(page).toMatch(/Content-Security-Policy" content="default-src 'none'/);
    expect(page).not.toMatch(/<script\b/i);
    expect(page).not.toMatch(/<(link|img)\b[^>]*(href|src)="https?:/i);
  });
  it('non-hosted builds have no 404.html, and the service worker does not precache it', async () => {
    await buildViewer({ quiet: true, outDir: plain });
    expect(existsSync(join(plain, '404.html'))).toBe(false);
    const sw = readFileSync(join(dist, 'sw.js'), 'utf8');
    const precache = JSON.parse(sw.match(/const PRECACHE = (\[[^\]]*\]);/)[1]);
    expect(precache).toHaveLength(8);
    expect(precache).not.toContain('404.html');
  }, 180000);
});
