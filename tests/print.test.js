// Print front matter, ::: pagebreak, print CSS and the viewer Print / PDF button.
import { describe, it, expect, beforeAll } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { JSDOM, VirtualConsole } from 'jsdom';
import { render, lint, fmt, scan } from '../src/index.js';
import { defaultPrint, pageCss } from '../src/print.js';
import { buildViewer } from '../scripts/build-viewer.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const css = readFileSync(join(root, 'viewer/styles.css'), 'utf8');
const printables = join(root, 'docs/samples/printables');

describe('print: front matter', () => {
  it('defaults when print: is omitted', () => {
    expect(render('# Hi\n').print).toEqual(defaultPrint());
    expect(scan('# Hi\n').frontMatter).toBe(null);
  });
  it('reads size, orientation, margins, page-numbers and theme', () => {
    const src = '---\nprint:\n  size: a4\n  orientation: landscape\n  margins: narrow\n  page-numbers: true\n  theme: light\n---\n\n# Hi\n';
    expect(lint(src)).toEqual([]);
    expect(render(src).print).toEqual({ size: 'a4', orientation: 'landscape', margins: 'narrow', pageNumbers: true, theme: 'light' });
    expect(render(src).html).not.toMatch(/print:|page-numbers/);
  });
  it('warns W218 and keeps defaults for invalid print: values', () => {
    const src = '---\nprint:\n  size: legal\n  paper: glossy\n---\n\n# Hi\n';
    const codes = lint(src).map((w) => w.code);
    expect(codes).toContain('W218');
    expect(render(src).print.size).toBe('letter');
  });
  it('pageCss writes @page size, margin and optional page numbers', () => {
    expect(pageCss(defaultPrint())).toBe('@page{size:letter portrait;margin:0.55in}');
    expect(pageCss({ size: 'a4', orientation: 'landscape', margins: 'wide', pageNumbers: true })).toMatch(/size:a4 landscape/);
    expect(pageCss({ margins: 'narrow', pageNumbers: true })).toMatch(/margin:0.32in/);
    expect(pageCss({ pageNumbers: true })).toMatch(/counter\(page\)/);
  });
});

describe('::: pagebreak', () => {
  it('renders a separator and fmt keeps the closed block', () => {
    const src = 'Before.\n\n::: pagebreak\n:::\n\nAfter.\n';
    expect(lint(src)).toEqual([]);
    const html = render(src).html;
    expect(html).toMatch(/class="vd-pagebreak"/);
    expect(html).toMatch(/Page break/);
    expect(fmt(src)).toBe(src);
  });
  it('accepts :::pagebreak with no space', () => {
    const html = render(':::pagebreak\n:::\n').html;
    expect(html).toMatch(/vd-pagebreak/);
  });
});

describe('print CSS', () => {
  const printCss = [...css.matchAll(/@media print \{[\s\S]*?\n\}/g)].map((m) => m[0]).join('\n');
  it('keeps theme colors and offers an ink-saver light page', () => {
    expect(css).toMatch(/print-color-adjust:\s*exact/);
    expect(css).toMatch(/-webkit-print-color-adjust:\s*exact/);
    expect(css).toMatch(/data-vd-print-theme="light"/);
  });
  it('scales mermaid, charts, images and tables to the page', () => {
    expect(printCss).toMatch(/\.vd-mermaid svg/);
    expect(printCss).toMatch(/max-width:\s*100%/);
    expect(printCss).toMatch(/max-height:\s*9in/);
    expect(printCss).toMatch(/break-inside:\s*avoid/);
  });
  it('avoids breaking after headings and forces a break at .vd-pagebreak', () => {
    expect(printCss).toMatch(/break-after:\s*avoid/);
    expect(printCss).toMatch(/\.vd-pagebreak[\s\S]*break-after:\s*page/);
  });
  it('sets a default letter @page', () => {
    expect(css).toMatch(/@page \{ size: letter portrait; margin: 0\.55in; \}/);
  });
  it('gives plain Markdown tables a block margin so they do not touch the next box', () => {
    expect(css).toMatch(/\.vd-doc > table[\s\S]*margin:\s*0 0 var\(--vd-sy-6/);
  });
});

describe('printable samples', () => {
  const files = readdirSync(printables).filter((f) => f.endsWith('.vdocmd')).sort();
  it('ships the four everyday printables', () => {
    expect(files).toEqual(['chore-chart.vdocmd', 'road-trip.vdocmd', 'sea-otters.vdocmd', 'weekly-schedule.vdocmd']);
  });
  it.each(files)('%s is canonical, lint-clean and sets print: front matter', (name) => {
    const src = readFileSync(join(printables, name), 'utf8');
    expect(fmt(src)).toBe(src);
    expect(lint(src)).toEqual([]);
    expect(render(src).print.size).toBe('letter');
    expect(render(src).print.theme).toBe('keep');
    expect(src).toMatch(/^theme: playful$/m);
    expect(src).not.toMatch(/theme: light/);
    expect(src).not.toMatch(/style\s*=/);
    expect(src).not.toMatch(/<[a-zA-Z]/);
  });
  it('sea-otters.vdocmd uses the local sea-otter.svg', () => {
    const src = readFileSync(join(printables, 'sea-otters.vdocmd'), 'utf8');
    expect(src).toMatch(/!\[[^\]]+\]\(sea-otter\.svg\)/);
    expect(readFileSync(join(printables, 'sea-otter.svg'), 'utf8')).toMatch(/<svg /);
  });
  it('same-origin ?src= resolves a relative image against the document URL', () => {
    const main = readFileSync(join(root, 'viewer/main.js'), 'utf8');
    expect(main).toMatch(/kind: 'src', info, bases: \{ image: info\.url, link: info\.url \}/);
    expect(main).toMatch(/u\.origin === page\.origin/);
  });
  it('road-trip.vdocmd uses a page break and page numbers', () => {
    const src = readFileSync(join(printables, 'road-trip.vdocmd'), 'utf8');
    expect(src).toMatch(/::: pagebreak/);
    expect(render(src).print.pageNumbers).toBe(true);
    expect(render(src).html).toMatch(/vd-pagebreak/);
    expect(render(src).html).toMatch(/vd-task/);
    expect(render(src).html).toMatch(/vd-check/);
    expect(src).not.toMatch(/☐/);
  });
  it('weekly-schedule.vdocmd is landscape with narrow margins', () => {
    const p = render(readFileSync(join(printables, 'weekly-schedule.vdocmd'), 'utf8')).print;
    expect(p).toMatchObject({ orientation: 'landscape', margins: 'narrow' });
  });
});

describe('viewer Print / PDF', () => {
  let pages = null;
  beforeAll(async () => {
    const out = await buildViewer({ quiet: true, write: false });
    pages = Object.fromEntries(out.map((o) => [o.name, o.html]));
  }, 120000);

  function view(name = 'vdocmd-viewer.html') {
    const errors = [];
    const vc = new VirtualConsole();
    vc.on('jsdomError', (e) => errors.push(String(e && e.message ? e.message : e)));
    const html = pages[name] || pages['showcase.html'];
    const dom = new JSDOM(html, {
      runScripts: 'dangerously',
      pretendToBeVisual: true,
      url: 'http://localhost/viewer.html',
      virtualConsole: vc,
    });
    const doc = dom.window.document;
    if (doc.documentElement.getAttribute('data-vd-ready') !== 'true') throw new Error('viewer did not boot: ' + errors.join(' | '));
    return { dom, doc, win: dom.window };
  }

  it('puts Print / PDF on the viewer toolbar and applies document print settings', async () => {
    const { doc, win } = view('showcase.html');
    expect(doc.getElementById('vd-print')).not.toBeNull();
    expect(doc.getElementById('vd-print').textContent).toMatch(/Print/);
    let printed = 0;
    win.print = () => { printed++; };
    doc.getElementById('vd-print').click();
    const start = Date.now();
    while (!printed && Date.now() - start < 3000) await new Promise((r) => setTimeout(r, 20));
    expect(printed).toBe(1);
    expect(doc.documentElement.getAttribute('data-vd-print-size')).toBe('letter');
    expect(doc.getElementById('vd-print-page').textContent).toMatch(/@page/);
  });
});
