// Viewer Settings menu: appearance mode (Auto / Light / Dark) applies at once
// and is remembered, density, text size, toolbar contents, and the version.
import { describe, it, expect, beforeAll } from 'vitest';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { JSDOM, VirtualConsole } from 'jsdom';
import { buildViewer } from '../scripts/build-viewer.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const VERSION = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).version;
let pages = null;
beforeAll(async () => {
  const out = await buildViewer({ quiet: true, write: false });
  pages = Object.fromEntries(out.map((o) => [o.name, o.html]));
}, 120000);

function view(name = 'showcase.html', stored = {}, opts = {}) {
  const errors = [];
  const vc = new VirtualConsole();
  vc.on('jsdomError', (e) => errors.push(String(e && e.message ? e.message : e)));
  const dom = new JSDOM(pages[name], {
    runScripts: 'dangerously',
    pretendToBeVisual: true,
    url: 'http://localhost/viewer.html',
    virtualConsole: vc,
    beforeParse(win) {
      for (const [k, v] of Object.entries(stored)) win.localStorage.setItem(k, v);
      if (opts.systemDark !== undefined) win.matchMedia = (q) => ({ matches: !!opts.systemDark && /dark/.test(q), addEventListener() {}, removeEventListener() {} });
    },
  });
  const doc = dom.window.document;
  if (doc.documentElement.getAttribute('data-vd-ready') !== 'true') throw new Error('viewer did not boot: ' + errors.join(' | '));
  return { dom, doc, win: dom.window };
}
const pick = (doc, win, name, value) => {
  const r = doc.querySelector(`input[name="${name}"][value="${value}"]`);
  r.checked = true;
  r.dispatchEvent(new win.Event('change'));
};
const theme = (doc) => doc.documentElement.getAttribute('data-vd-theme');

describe('viewer Settings menu', () => {
  it('toolbar keeps only the essentials; the rest is in Settings', () => {
    const { doc } = view();
    const bar = doc.querySelector('.vd-toolbar');
    const menu = doc.getElementById('vd-settings');
    expect(menu).not.toBeNull();
    for (const id of ['vd-theme', 'vd-mode', 'vd-density', 'vd-fontsize', 'vd-source-setting', 'vd-add-theme', 'vd-about', 'vd-print-theme']) {
      expect(menu.contains(doc.getElementById(id)), id).toBe(true);
    }
    expect(doc.getElementById('vd-lock')).toBeNull();
    expect(bar.contains(doc.getElementById('vd-open'))).toBe(true);
    expect(bar.contains(doc.getElementById('vd-print'))).toBe(true);
    expect([...menu.querySelectorAll('input[name="vd-print-theme"]')].map((i) => i.value)).toEqual(['keep', 'light']);
    expect([...menu.querySelectorAll('input[name="vd-print-orient"]')].map((i) => i.value)).toEqual(['auto', 'portrait', 'landscape']);
    expect([...menu.querySelectorAll('input[name="vd-mode"]')].map((i) => i.value)).toEqual(['auto', 'light', 'dark']);
    expect([...menu.querySelectorAll('input[name="vd-density"]')].map((i) => i.value)).toEqual(['compact', 'comfortable', 'spacious']);
  });

  it('shows the vdocmd version and writes it to the generator meta tag', () => {
    const { doc } = view();
    expect(doc.getElementById('vd-about').textContent.trim()).toBe(`About: vdoc Markdown v${VERSION}`);
    expect(doc.querySelector('meta[name="generator"]').getAttribute('content')).toBe(`vdocmd ${VERSION}`);
    for (const html of Object.values(pages)) expect(html).toContain(`<meta name="generator" content="vdocmd ${VERSION}">`);
  });

  it('Dark applies immediately on a document with its own theme, and is remembered', () => {
    const { doc, win } = view('design-review.html');
    const before = theme(doc);
    expect(before).not.toBe('dark');
    pick(doc, win, 'vd-mode', 'dark');
    expect(theme(doc)).toBe(before);
    expect(doc.documentElement.getAttribute('data-vd-scheme')).toBe('dark');
    expect(win.localStorage.getItem('vdocmd:mode')).toBe('dark');
    const again = view('design-review.html', { 'vdocmd:mode': 'dark' });
    expect(theme(again.doc)).toBe(before);
    expect(again.doc.documentElement.getAttribute('data-vd-scheme')).toBe('dark');
    expect(again.doc.querySelector('input[name="vd-mode"][value="dark"]').checked).toBe(true);
  });

  it('Light leaves dark and restores a light theme; Auto returns to the document theme', () => {
    const { doc, win } = view('design-review.html');
    pick(doc, win, 'vd-mode', 'dark');
    pick(doc, win, 'vd-mode', 'light');
    expect(theme(doc)).not.toBe('dark');
    expect(win.localStorage.getItem('vdocmd:mode')).toBe('light');
    pick(doc, win, 'vd-mode', 'auto');
    expect(theme(doc)).toBe('slate');
    expect(win.localStorage.getItem('vdocmd:mode')).toBeNull();
  });

  it('sections that name their own theme keep it in Dark and Light mode', () => {
    const { doc, win } = view('design-review.html');
    expect(doc.querySelector('.vd-section[data-vd-theme]')).not.toBeNull();
    pick(doc, win, 'vd-mode', 'dark');
    expect(doc.querySelector('.vd-section[data-vd-theme]')).not.toBeNull();
    pick(doc, win, 'vd-mode', 'light');
    expect(doc.querySelector('.vd-section[data-vd-theme]')).not.toBeNull();
  });

  it('density and text size apply and are remembered', () => {
    const { doc, win } = view();
    expect(doc.documentElement.getAttribute('data-vd-density')).toBe('comfortable');
    pick(doc, win, 'vd-density', 'compact');
    expect(doc.documentElement.getAttribute('data-vd-density')).toBe('compact');
    expect(win.localStorage.getItem('vdocmd:density')).toBe('compact');
    pick(doc, win, 'vd-fontsize', 'large');
    expect(doc.documentElement.getAttribute('data-vd-font')).toBe('large');
    const again = view('showcase.html', { 'vdocmd:density': 'spacious', 'vdocmd:font-size': 'small' });
    expect(again.doc.documentElement.getAttribute('data-vd-density')).toBe('spacious');
    expect(again.doc.documentElement.getAttribute('data-vd-font')).toBe('small');
  });
});

describe('Auto shows the active theme as designed', () => {
  const scheme = (doc) => doc.documentElement.getAttribute('data-vd-scheme');
  const note = (doc) => doc.getElementById('vd-theme-note').textContent;
  it('a theme the reader picked keeps its own scheme under Auto on a dark system', () => {
    const { doc } = view('showcase.html', { 'vdocmd:theme': 'clean' }, { systemDark: true });
    expect(doc.documentElement.getAttribute('data-vd-theme')).toBe('clean');
    expect(scheme(doc)).toBe('light');
    expect(note(doc)).toBe("Theme: Clean (you picked) · Light (the theme's own)");
    const d = view('showcase.html', { 'vdocmd:theme': 'dark' }, { systemDark: false });
    expect(scheme(d.doc)).toBe('dark');
  });
  it('a document theme also keeps its own scheme under Auto', () => {
    const { doc } = view('design-review.html', {}, { systemDark: true });
    expect(scheme(doc)).toBe('light');
    expect(note(doc)).toContain('(from the document)');
  });
  it('with no theme anywhere, Auto follows the system', () => {
    const { doc } = view('showcase.html', {}, { systemDark: true }); // theme: default picks no theme
    expect(scheme(doc)).toBe('dark');
    expect(note(doc)).toBe('Theme: Clean (default) · Dark (from your system)');
  });
  it('Light and Dark force that variant of the active theme, sections included', () => {
    const { doc, win } = view('showcase.html', { 'vdocmd:theme': 'clean' }, { systemDark: false });
    pick(doc, win, 'vd-mode', 'dark');
    expect(scheme(doc)).toBe('dark');
    expect(note(doc)).toBe('Theme: Clean (you picked) · Dark (you picked)');
  });
  it('the status line sits in the Settings menu, so phones show it too', () => {
    const { doc } = view();
    expect(doc.getElementById('vd-settings').contains(doc.getElementById('vd-theme-note'))).toBe(true);
    const css = readFileSync(join(root, 'viewer', 'styles.css'), 'utf8');
    expect(css).not.toMatch(/\.vd-theme-note\s*\{\s*display:\s*none/);
  });
});
