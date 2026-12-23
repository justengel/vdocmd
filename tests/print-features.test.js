// Fill-in lines, .fill, icons, bundled fonts and the allow-unsafe gate.
import { describe, it, expect, beforeAll } from 'vitest';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { JSDOM, VirtualConsole } from 'jsdom';
import { render, lint } from '../src/index.js';
import { ICON_NAMES } from '../src/icons.js';
import { FONT_ALIASES } from '../src/themes.js';
import { buildViewer } from '../scripts/build-viewer.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

describe('fill-in lines', () => {
  it('renders []{.line} with short and long sizes', () => {
    const html = render('Name: []{.line} []{.line .short} []{.line .long}\n').html;
    expect(html).toMatch(/class="vd-span vd-line" data-size="medium"/);
    expect(html).toMatch(/data-size="short"/);
    expect(html).toMatch(/data-size="long"/);
    expect(lint('Name: []{.line .long}\n')).toEqual([]);
  });
  it('renders ::: lines rows=N as a ruled writing box', () => {
    const html = render('::: lines rows=3\n:::\n').html;
    expect(html).toMatch(/class="vd-block vd-lines"/);
    expect(html).toMatch(/data-rows="3"/);
    expect([...html.matchAll(/vd-line-row/g)]).toHaveLength(3);
    expect(lint('::: lines rows=3\n:::\n')).toEqual([]);
  });
});

describe('.fill', () => {
  it('tints a whole column from a header fill and a single body cell', () => {
    const html = render('| Day | [Sat]{.fill .yellow} |\n|---|---|\n| a | b |\n| c | [x]{.fill .green} |\n').html;
    expect(html).toMatch(/<th class="vd-fill-col" data-fill="yellow">/);
    expect(html).toMatch(/<td class="vd-fill-col" data-fill="yellow">b<\/td>/);
    expect(html).toMatch(/vd-fill-cell/);
    expect(html).toMatch(/data-fill="green"/);
  });
  it('is a colored highlight in prose and works from a named style', () => {
    expect(render('See [weekend]{.fill .yellow}.\n').html).toMatch(/<mark class="vd-span vd-fill"/);
    const src = '---\nstyles:\n  day:\n    Sat: fill yellow\n---\n\n::: table style=day\n| Day |\n|---|\n| Sat |\n:::\n';
    expect(lint(src)).toEqual([]);
    expect(render(src).html).toMatch(/vd-fill/);
  });
});

describe('icons', () => {
  it('renders a decorative built-in icon and records the Lucide license', () => {
    const html = render('[]{.icon .sun} Morning\n').html;
    expect(html).toMatch(/class="vd-icon" data-icon="sun" aria-hidden="true"/);
    expect(html).toMatch(/<svg class="vd-icon-svg"/);
    expect(ICON_NAMES.has('sun')).toBe(true);
    expect(readFileSync(join(root, 'assets/icons/LICENSE-Lucide.txt'), 'utf8')).toMatch(/ISC License/);
    expect(lint('[]{.icon .sun}\n')).toEqual([]);
  });
  it('warns W209 for an unknown icon name', () => {
    expect(lint('[]{.icon .not-an-icon}\n').map((w) => w.code)).toContain('W209');
  });
});

describe('fonts and allow-unsafe', () => {
  it('maps heading-font rounded to the bundled OFL faces', () => {
    expect(FONT_ALIASES.rounded).toMatch(/Fredoka/);
    expect(readFileSync(join(root, 'assets/fonts/OFL-Fredoka.txt'), 'utf8')).toMatch(/SIL OPEN FONT LICENSE/);
    expect(readFileSync(join(root, 'assets/fonts/OFL-Nunito.txt'), 'utf8')).toMatch(/SIL OPEN FONT LICENSE/);
  });
  it('reads allow-unsafe and warns W219 for a bad value', () => {
    expect(render('---\nallow-unsafe: true\n---\n\n# Hi\n').allowUnsafe).toBe(true);
    expect(render('# Hi\n').allowUnsafe).toBe(false);
    expect(lint('---\nallow-unsafe: maybe\n---\n\n# Hi\n').map((w) => w.code)).toContain('W219');
  });
});

describe('viewer remote resource gate', () => {
  let pages = null;
  beforeAll(async () => {
    const out = await buildViewer({ quiet: true, write: false });
    pages = Object.fromEntries(out.map((o) => [o.name, o.html]));
  }, 120000);

  function view(src) {
    const errors = [];
    const vc = new VirtualConsole();
    vc.on('jsdomError', (e) => errors.push(String(e && e.message ? e.message : e)));
    const tag = `<script type="text/vdocmd" id="vdocmd-src" data-name="t.vdocmd">\n${src.replace(/<(\/script|!--)/gi, '<\uE000$1')}</script>`;
    const html = pages['vdocmd-viewer.html'].replace('<script type="text/plain" id="vdocmd-mermaid">', () => `${tag}\n<script type="text/plain" id="vdocmd-mermaid">`);
    const dom = new JSDOM(html, { runScripts: 'dangerously', pretendToBeVisual: true, url: 'http://localhost/viewer.html', virtualConsole: vc });
    const doc = dom.window.document;
    if (doc.documentElement.getAttribute('data-vd-ready') !== 'true') throw new Error('viewer did not boot: ' + errors.join(' | '));
    return { doc, win: dom.window };
  }

  it('embeds the bundled fonts in viewer CSS', () => {
    expect(pages['vdocmd-viewer.html']).toMatch(/font-family:Fredoka/);
    expect(pages['vdocmd-viewer.html']).toMatch(/font-family:Nunito/);
    expect(pages['vdocmd-viewer-lite.html']).toMatch(/font-family:Fredoka/);
  });

  it('never loads a remote image when allow-unsafe is not declared', () => {
    const { doc } = view('# Hi\n\n![x](https://example.com/x.png)\n');
    const img = doc.querySelector('#vd-doc img');
    expect(img).not.toBeNull();
    expect(img.getAttribute('src')).toBeNull();
    expect(img.getAttribute('data-vd-remote')).toBe('https://example.com/x.png');
    expect(doc.getElementById('vd-unsafe').hidden).toBe(true);
  });

  it('offers Load this one only when allow-unsafe is true, and does not persist approval', () => {
    const src = '---\nallow-unsafe: true\n---\n\n# Hi\n\n![x](https://example.com/x.png)\n';
    const { doc } = view(src);
    const bar = doc.getElementById('vd-unsafe');
    expect(bar.hidden).toBe(false);
    expect(bar.textContent).toMatch(/Load this one/);
    expect(bar.textContent).toMatch(/Allow all for this doc/);
    expect(doc.querySelector('#vd-doc img').getAttribute('src')).toBeNull();
    bar.querySelector('[data-vd-load]').click();
    expect(doc.querySelector('#vd-doc img').getAttribute('src')).toBe('https://example.com/x.png');
    expect(doc.getElementById('vd-unsafe').hidden).toBe(true);
  });
});
