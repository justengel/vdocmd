// Fast Windows double-click path: vdocmd-open.exe fills vdocmd-page.html (a small
// page) with one document; the viewer script, styles and mermaid stay as static
// files in the install folder.
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { readFileSync, existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { JSDOM, VirtualConsole } from 'jsdom';
import { buildViewer, litePage } from '../scripts/build-viewer.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
// its own output folder: other test files build in parallel
const dist = mkdtempSync(join(tmpdir(), 'vdocmd-launcher-test-'));
afterAll(() => rmSync(dist, { recursive: true, force: true }));
const cs = readFileSync(join(root, 'launcher', 'windows', 'vdocmd-open.cs'), 'utf8');
const install = readFileSync(join(root, 'launcher', 'windows', 'install.ps1'), 'utf8');

beforeAll(async () => { await buildViewer({ quiet: true, outDir: dist }); }, 120000);

describe('split viewer for vdocmd-open.exe', () => {
  it('vdocmd-page.html is small and references the static viewer files', () => {
    const page = readFileSync(join(dist, 'vdocmd-page.html'), 'utf8');
    expect(page.length).toBeLessThan(17000);
    for (const f of ['vdocmd-viewer.js', 'vdocmd-viewer.css', 'vdocmd-mermaid.js']) {
      expect(page).toContain('__VDOCMD_BASE__' + f);
      expect(existsSync(join(dist, f))).toBe(true);
    }
    expect(page).toContain('<!--VDOCMD_SOURCE-->');
    expect(page).not.toMatch(/VDOCMD_(CSS|JS|MERMAID)/);
    expect(page).toMatch(/script-src [^;]*file:/);
  });

  it('a filled page boots the viewer from the static files', async () => {
    const tpl = readFileSync(join(dist, 'vdocmd-page.html'), 'utf8');
    const base = pathToFileURL(dist + '/').href;
    const src = '# Hello\n\n::: callout tip\nFast.\n:::\n';
    const html = tpl.replace('__VDOCMD_BASE__', base).replaceAll('__VDOCMD_BASE__', base)
      .replace('<!--VDOCMD_SOURCE-->', '<script type="text/vdocmd" id="vdocmd-src" data-name="a.vdocmd">\n' + src + '</' + 'script>');
    const vc = new VirtualConsole();
    const dom = new JSDOM(html, { runScripts: 'dangerously', resources: 'usable', pretendToBeVisual: true, url: base + 'page.html', virtualConsole: vc });
    await new Promise((ok) => dom.window.addEventListener('load', ok));
    const doc = dom.window.document;
    expect(doc.documentElement.getAttribute('data-vd-ready')).toBe('true');
    expect(doc.querySelector('#vd-doc h1').textContent).toBe('Hello');
  });

  it('litePage refuses a template it cannot convert', () => {
    expect(() => litePage('<html><style>/*VDOCMD_CSS*/ x</style></html>', '0')).toThrow();
  });

  it('vdocmd-open.cs skips unchanged writes and repeat opens, and is compiled at install time', () => {
    expect(cs).toContain('WriteIfChanged');
    expect(cs).toContain('RepeatWindowMs');
    expect(cs).toContain('Local\\vdocmd-open-');
    expect(cs).not.toContain('<\\/script');
    expect(install).toContain('csc.exe');
    expect(install).toContain('/target:winexe');
    expect(install).toContain('vdocmd-open.vbs'); // fallback shim stays
  });
});
