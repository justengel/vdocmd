import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { validateTheme, compileThemeCss, checkThemeImport, parseStyleSelector } from '../src/themes.js';

const cssOf = (json, id = 'mine') => compileThemeCss(id, validateTheme(json));
const styleLines = (css) => css.split('\n').filter((l) => l.includes('.vd-doc'));
const G = (id = 'mine') => `:not(:where([data-vd-theme]:not([data-vd-theme="${id}"])),:where([data-vd-theme]:not([data-vd-theme="${id}"]) *))`;
// expected compiled rule for one target selector
const RULE = (sel, body, id = 'mine', P = '') => {
  const m = /^(.*?)(::(?:before|after))$/.exec(sel);
  const g = m ? m[1] + G(id) + m[2] : sel + G(id);
  return sel === ''
    ? `${P}html[data-vd-theme="${id}"] .vd-doc,${P}.vd-doc [data-vd-theme="${id}"]${G(id)}{${body}}`
    : `${P}html[data-vd-theme="${id}"] .vd-doc ${g},${P}.vd-doc [data-vd-theme="${id}"] ${g}{${body}}`;
};

describe('theme "styles" overrides: valid use', () => {
  it('drops the callout left bar', () => {
    const t = validateTheme({ styles: { '.vd-callout': { 'border-left': '1px solid var(--tone)' } } });
    expect(t.warnings).toEqual([]);
    expect(styleLines(cssOf({ styles: { '.vd-callout': { 'border-left': '1px solid var(--tone)' } } }))).toEqual([RULE('.vd-callout', 'border-left:1px solid var(--tone)')]);
  });

  it('callout-style token: outline and soft are one-liners, stripe is the default', () => {
    expect(styleLines(cssOf({ 'callout-style': 'outline' }))).toEqual([RULE('.vd-callout', 'border-left-width:1px;border-left-color:color-mix(in srgb, var(--tone) 25%, transparent)')]);
    expect(styleLines(cssOf({ 'callout-style': 'soft' }))).toEqual([RULE('.vd-callout', 'border-color:transparent')]);
    expect(styleLines(cssOf({ 'callout-style': 'stripe' }))).toEqual([]);
    const bad = validateTheme({ 'callout-style': 'flat' });
    expect(bad.warnings.join(' ')).toMatch(/callout-style/);
    expect(bad.calloutStyle).toBe(null);
  });

  it('changes a callout icon with content on ::before (re-emitted as CSS escapes)', () => {
    const css = cssOf({ styles: { '.vd-callout[data-tone="danger"] > .vd-title::before': { content: '"!!"', color: 'var(--vd-danger)' } } });
    expect(styleLines(css)).toEqual([RULE('.vd-callout[data-tone="danger"] > .vd-title::before', 'content:"\\21 \\21 ";color:var(--vd-danger)')]);
    expect(cssOf({ styles: { '.vd-callout > .vd-title::before': { content: '★' } } })).toContain('content:"\\2605 "');
    expect(cssOf({ styles: { '.vd-callout > .vd-title::before': { display: 'none' } } })).toContain('::before{display:none}');
  });

  it('styles cards, tables, headings, blockquotes and the document root', () => {
    const css = cssOf({
      styles: {
        '.vd-doc': { 'font-size': '17px' },
        '.vd-child': { 'border-radius': '12px', 'box-shadow': '0 1px 3px rgba(0,0,0,.12)', padding: '12px 16px' },
        '.vd-table th': { 'text-transform': 'uppercase', 'letter-spacing': '.04em', background: 'var(--vd-surface-2)' },
        h2: { 'border-bottom': 'none', 'font-weight': '800' },
        blockquote: { 'border-left': 'none', 'font-style': 'italic' },
        '.vd-cards > .vd-child:first-child': { background: 'linear-gradient(to bottom, var(--vd-accent-soft), transparent)' },
      },
    });
    const lines = styleLines(css);
    expect(validateTheme({ styles: { '.vd-doc': { 'font-size': '17px' } } }).warnings).toEqual([]);
    expect(lines[0]).toBe(RULE('', 'font-size:17px'));
    const all = lines.join('\n');
    expect(all).toContain(RULE('.vd-child', 'border-radius:12px;box-shadow:0 1px 3px rgba(0,0,0,.12);padding:12px 16px'));
    expect(all).toContain(RULE('.vd-table th', 'text-transform:uppercase;letter-spacing:.04em;background:var(--vd-surface-2)'));
    expect(all).toContain(RULE('h2', 'border-bottom:none;font-weight:800'));
    expect(all).toContain(RULE('blockquote', 'border-left:none;font-style:italic'));
    expect(all).toContain(RULE('.vd-cards > .vd-child:first-child', 'background:linear-gradient(to bottom, var(--vd-accent-soft), transparent)'));
  });

  it('light and dark sections may carry their own styles and callout-style', () => {
    const css = cssOf({
      styles: { '.vd-child': { background: '#ffffff' } },
      dark: { 'callout-style': 'soft', styles: { '.vd-child': { background: '#111111' } } },
    });
    expect(css).toContain(RULE('.vd-child', 'background:#ffffff'));
    expect(css).toContain(RULE('.vd-child', 'background:#111111', 'mine', ':root[data-vd-scheme="dark"] '));
    expect(css).toContain(RULE('.vd-callout', 'border-color:transparent', 'mine', ':root[data-vd-scheme="dark"] '));
  });

  it('a styles-only theme can be imported in the viewer', () => {
    expect(checkThemeImport('flat.theme.json', JSON.stringify({ 'callout-style': 'outline' })).name).toBe('flat');
    expect(checkThemeImport('flat.theme.json', JSON.stringify({ styles: { '.vd-child': { border: 'none' } } })).name).toBe('flat');
    expect(() => checkThemeImport('bad.theme.json', JSON.stringify({ styles: { '.vd-child': { position: 'fixed' } } }))).toThrow(/position/);
  });

  it('every compiled selector stays inside the themed .vd-doc or a themed section', () => {
    const id = 'themes/brand';
    const css = cssOf({ styles: { '.vd-callout, .vd-child, h1': { color: 'var(--vd-text)' } } }, id);
    const lines = styleLines(css);
    expect(lines).toHaveLength(1);
    expect(lines[0]).toBe(['.vd-callout', '.vd-child', 'h1'].map((x) => RULE(x, 'color:var(--vd-text)', id).replace('{color:var(--vd-text)}', '')).join(',') + '{color:var(--vd-text)}');
  });

  it('a document theme does not restyle a section that uses another theme', () => {
    const css = cssOf({ 'callout-style': 'soft' });
    expect(css).toContain('html[data-vd-theme="mine"] .vd-doc .vd-callout:not(:where([data-vd-theme]:not([data-vd-theme="mine"]))');
  });
});

describe('theme "styles" overrides: adversarial input is rejected', () => {
  const attacks = {
    'url() in background': { '.vd-callout': { background: 'url(https://evil.example/x.png)' } },
    'url() in border': { '.vd-callout': { border: 'url(x)' } },
    'image-set': { '.vd-child': { background: 'image-set("a.png" 1x)' } },
    'cross-fade': { '.vd-child': { background: 'cross-fade(url(a), red)' } },
    '@import value': { '.vd-child': { background: '@import "x.css"' } },
    'expression()': { '.vd-child': { color: 'expression(alert(1))' } },
    'breakout with ; }': { '.vd-callout': { color: 'red; } body { display: none } .x {' } },
    'breakout </style>': { '.vd-callout': { color: 'red</style><script>alert(1)</script>' } },
    'backslash escape': { '.vd-callout': { color: '\\75 rl(x)' } },
    comment: { '.vd-callout': { color: 'red/*x*/' } },
    position: { '.vd-callout': { position: 'fixed' } },
    'z-index': { '.vd-callout': { 'z-index': '9999' } },
    inset: { '.vd-callout': { inset: '0' } },
    top: { '.vd-callout': { top: '0' } },
    'pointer-events': { '.vd-callout': { 'pointer-events': 'none' } },
    cursor: { a: { cursor: 'pointer' } },
    filter: { '.vd-child': { filter: 'opacity(0)' } },
    transform: { '.vd-child': { transform: 'scale(50)' } },
    'clip-path': { '.vd-child': { 'clip-path': 'inset(50%)' } },
    'opacity (hide text)': { '.vd-child': { opacity: '0' } },
    'opacity below the floor': { '.vd-child': { opacity: '0.2' } },
    visibility: { '.vd-child': { visibility: 'hidden' } },
    'custom property write': { '.vd-doc': { '--vd-bg': 'red' } },
    'display none on an element (hide text)': { '.vd-callout': { display: 'none' } },
    'font-size 0 (hide text)': { p: { 'font-size': '0' } },
    'font-size tiny': { p: { 'font-size': '1px' } },
    'negative huge margin': { '.vd-child': { 'margin-top': '-9999px' } },
    'huge padding': { '.vd-child': { padding: '99999px' } },
    'huge shadow covering the page': { '.vd-child': { 'box-shadow': '0 0 0 9999px red' } },
    'attr() content': { '.vd-callout::before': { content: 'attr(data-tone)' } },
    'url() content': { '.vd-callout::before': { content: 'url(https://evil.example/x)' } },
    'content on an element': { '.vd-callout': { content: '"x"' } },
    'content with markup': { '.vd-callout::before': { content: '"<b>"' } },
    'content too long (overlay text)': { '.vd-callout::before': { content: '"Settings: enter password"' } },
    'var() to unknown variable': { '.vd-callout': { color: 'var(--secret)' } },
    'gradient with url': { '.vd-child': { background: 'linear-gradient(red, url(x))' } },
  };
  for (const [name, styles] of Object.entries(attacks)) {
    it(`rejects ${name}`, () => {
      const t = validateTheme({ styles });
      const css = compileThemeCss('mine', t);
      expect(styleLines(css)).toEqual([]);
      expect(t.warnings.length).toBeGreaterThan(0);
      expect(css).not.toMatch(/url\(|expression|evil|<\/style|position|z-index|9999|99999/i);
    });
  }

  const badSelectors = [
    '.vd-toolbar', '.vd-settings', 'dialog', '.vd-dialog', '.vd-external', '.vd-banner', '.vd-unknown', 'body', 'html', '*',
    '.vd-callout, .vd-toolbar', '.vd-doc ~ .vd-toolbar', '.vd-callout + .vd-toolbar',
    '.vd-callout[data-tone^="d"]', '.vd-callout[data-tone*="d"]', '.vd-callout[data-tone$="r"]',
    '.vd-callout:has(.vd-title)', '.vd-callout:not(.vd-x)', ':is(.vd-toolbar)', '.vd-callout:nth-child(2n+1 of .x)', '#vd-doc',
    '.vd-callout { } body', '.vd-callout {}', '.vd-callout\\', '.vd-callout/*x*/', '.VD-CALLOUT', '.vd-callout > > .vd-title',
    '.vd-callout::before .vd-title', '.vd-callout::first-line', '[data-tone="danger"] , body .x', '.' + 'a'.repeat(400),
  ];
  for (const sel of badSelectors) {
    it(`rejects selector ${JSON.stringify(sel.slice(0, 40))}`, () => {
      const t = validateTheme({ styles: { [sel]: { color: 'red' } } });
      expect(styleLines(compileThemeCss('mine', t))).toEqual([]);
      expect(t.warnings.join(' ')).toMatch(/ignored/);
      expect(parseStyleSelector(sel).error).toBeTruthy();
    });
  }

  it('rejects non-object styles and non-string values', () => {
    expect(validateTheme({ styles: 'body{}' }).warnings.join(' ')).toMatch(/"styles" must be an object/);
    expect(validateTheme({ styles: [] }).warnings.join(' ')).toMatch(/"styles" must be an object/);
    expect(styleLines(cssOf({ styles: { '.vd-child': 'color:red' } }))).toEqual([]);
    expect(styleLines(cssOf({ styles: { '.vd-child': { color: { a: 1 } } } }))).toEqual([]);
    expect(styleLines(cssOf({ styles: { '.vd-child': { color: ['red'] } } }))).toEqual([]);
  });

  it('limits the number of selectors and the size of values', () => {
    const many = {};
    const tags = ['h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'p', 'a', 'li', 'td', 'th', 'code', 'pre'];
    for (const a of tags) for (const b of tags) many[`${a} ${b}`] = { color: 'red' };
    const t = validateTheme({ styles: many });
    expect(t.styles.length).toBeLessThanOrEqual(100);
    expect(t.warnings.join(' ')).toMatch(/more than 100 selectors/);
    const big = validateTheme({ styles: { '.vd-child': { background: 'linear-gradient(' + 'red,'.repeat(200) + 'red)' } } });
    expect(big.styles).toEqual([]);
  });

  it('prototype keys cannot reach the output', () => {
    const json = JSON.parse('{"styles": {"__proto__": {"color": "red"}, "constructor": {"color": "red"}, ".vd-child": {"__proto__": "x", "constructor": "x", "toString": "x"}}}');
    expect(styleLines(compileThemeCss('mine', validateTheme(json)))).toEqual([]);
    expect({}.color).toBeUndefined();
  });

  it('a valid rule next to an invalid one is kept, and the invalid one is reported', () => {
    const t = validateTheme({ styles: { '.vd-callout': { 'border-left-width': '1px', position: 'fixed' } } });
    expect(styleLines(compileThemeCss('mine', t))).toEqual([RULE('.vd-callout', 'border-left-width:1px')]);
    expect(t.warnings.join(' ')).toMatch(/"position" is not allowed/);
  });

  it('existing themes without styles compile exactly as before', () => {
    expect(cssOf({ accent: '#0b6bcb' })).not.toContain('.vd-doc');
  });

  it('accepts the new bounded style properties and a print section', () => {
    const t = validateTheme({
      'check-shape': 'circle',
      styles: {
        '.vd-check': { width: '1.2em', height: '1.2em', 'border-radius': '999px', opacity: '0.85' },
        'td': { 'text-align': 'center', 'vertical-align': 'middle' },
        'li::marker': { color: 'var(--vd-accent)', content: '"•"' },
      },
      print: { styles: { '.vd-child': { 'break-inside': 'avoid' } } },
    });
    expect(t.warnings).toEqual([]);
    const css = compileThemeCss('mine', t);
    expect(css).toContain('opacity:0.85');
    expect(css).toContain('::marker');
    expect(css).toMatch(/@media print\{[\s\S]*break-inside:avoid/);
  });
});

// ---- extra security regressions ---------------------------------------------

import { mkdtempSync, rmSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { webcrypto } from 'node:crypto';
import { JSDOM, VirtualConsole } from 'jsdom';
import { buildViewer } from '../scripts/build-viewer.js';

describe('theme "styles": escape tricks, var()/calc() abuse', () => {
  const kept = (value) => {
    const json = JSON.parse(JSON.stringify({ styles: { '.vd-callout': { background: value, color: value }, '.vd-callout::before': { content: value } } }));
    const t = validateTheme(json);
    return { n: t.styles.reduce((k, r) => k + r.decls.length, 0), css: compileThemeCss('mine', t), warnings: t.warnings };
  };
  const cssEscapes = [
    '\\75 rl(https://evil.example/x)', '\\000075rl(https://evil.example/x)', 'u\\72 l(x)', '\\75\trl(x)',
    '\\40 import "https://evil.example/x.css"', '@\\69 mport "x"',
    '\\65 xpression(alert(1))', 'e\\78 pression(1)',
    '\\3c /style\\3e',
  ];
  for (const v of cssEscapes) {
    it('rejects CSS escape trick ' + JSON.stringify(v), () => {
      const r = kept(v);
      expect(r.n).toBe(0);
      expect(r.warnings.length).toBeGreaterThan(0);
      expect(r.css).not.toMatch(/url\(|@import|expression/i);
    });
  }
  const jsonEscapes = ['"\\u0075rl(https://evil.example/x)"', '"\\u0040import"', '"\\u0065xpression(1)"', '"\\u005c75 rl(x)"', '"\\u0075\\u0072\\u006c(x)"'];
  for (const lit of jsonEscapes) {
    it('rejects JSON unicode escape trick ' + lit, () => {
      const r = kept(JSON.parse(lit));
      expect(r.n).toBe(0);
      expect(r.css).not.toMatch(/url\(|@import|expression/i);
    });
  }
  const fnAbuse = [
    'var(--vd-accent, url(https://evil.example/x))', 'var(--vd-accent, var(--vd-danger))', 'var(--tone, red)', 'var( --vd-accent )',
    'var(--vd-accent) url(x)', 'calc(1px + 2px)', 'calc(100vw)', 'calc(var(--vd-radius) * 2)', 'min(1px, 2px)', 'clamp(1px, 2px, 3px)',
    'color-mix(in srgb, var(--tone) 20%, transparent)', 'light-dark(red, blue)',
  ];
  for (const v of fnAbuse) {
    it('rejects function abuse ' + JSON.stringify(v), () => {
      for (const prop of ['background', 'color', 'border', 'padding', 'margin']) {
        const t = validateTheme({ styles: { '.vd-child': { [prop]: v } } });
        expect(t.styles, prop).toEqual([]);
      }
    });
  }
  it('plain var() references to theme color tokens still work', () => {
    const t = validateTheme({ styles: { '.vd-child': { color: 'var(--vd-accent)', background: 'var(--tone-bg)', 'border-color': 'var(--tone)' } } });
    expect(t.warnings).toEqual([]);
    expect(t.styles[0].decls).toHaveLength(3);
  });
});

describe('external ?src= documents cannot auto-load external theme files', () => {
  const SITE = 'https://vdocmd.com/';
  let hosted = '';
  let dist = '';
  const doms = [];
  beforeAll(async () => {
    dist = mkdtempSync(join(tmpdir(), 'vdocmd-theme-styles-'));
    await buildViewer({ quiet: true, siteUrl: SITE, localExtensions: 'opt-in', outDir: dist });
    hosted = readFileSync(join(dist, 'vdocmd-viewer.html'), 'utf8');
  }, 180000);
  afterAll(() => {
    for (const d of doms) d.window.close();
    rmSync(dist, { recursive: true, force: true });
  });
  const DOC = '---\ntheme: fancy\n---\n\n::: danger\n### Stop\nText.\n:::\n';
  function boot(url) {
    const calls = [];
    const dom = new JSDOM(hosted, {
      runScripts: 'dangerously',
      pretendToBeVisual: true,
      url,
      virtualConsole: new VirtualConsole(),
      beforeParse(win) {
        Object.defineProperty(win.crypto, 'subtle', { value: webcrypto.subtle, configurable: true });
        win.fetch = (u) => {
          calls.push(String(u));
          const isTheme = /\.theme\.json/.test(String(u));
          return Promise.resolve({
            ok: true, status: 200, redirected: false, url: String(u), headers: { get: () => 'text/plain' },
            text: () => Promise.resolve(isTheme ? JSON.stringify({ 'callout-style': 'soft' }) : DOC),
            json: () => Promise.resolve({ 'callout-style': 'soft' }),
          });
        };
      },
    });
    doms.push(dom);
    return { doc: dom.window.document, calls };
  }
  const settle = () => new Promise((r) => setTimeout(r, 500));

  it('an external document naming a theme file triggers no theme fetch', async () => {
    const v = boot(SITE + 'vdocmd-viewer.html?src=' + encodeURIComponent('github.com/owner/repo/blob/main/doc.vdocmd'));
    await settle();
    expect(v.calls.length).toBeGreaterThan(0);
    expect(v.calls.filter((u) => /\.theme\.json/.test(u))).toEqual([]);
  });

  it('a same-site ?src= document may load a theme file next to it (same origin only)', async () => {
    const v = boot(SITE + 'vdocmd-viewer.html?src=' + encodeURIComponent('docs/doc.vdocmd'));
    await settle();
    const themes = v.calls.filter((u) => /\.theme\.json/.test(u));
    expect(themes.length).toBeGreaterThan(0);
    for (const u of themes) expect(new URL(u, SITE).origin).toBe('https://vdocmd.com');
  });
});
