// ?src= for documents on other sites (GitHub, gists, any public https://
// address), the external-document banner, the confirmation card, relative
// images, ?src= over the page's own document, the Share button, and the
// samples rendering without W217.
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { readFileSync, readdirSync, mkdtempSync, rmSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { webcrypto } from 'node:crypto';
import { JSDOM, VirtualConsole } from 'jsdom';
import { classifySrc, shareLink, shareSrcValue, blockedHostReason, allowedSrcUrl } from '../src/src-param.js';
import { lint, render } from '../src/index.js';
import { fileThemeResolver } from '../src/themes-node.js';
import { builtinThemeName } from '../src/themes.js';
import { buildViewer } from '../scripts/build-viewer.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const SITE = 'https://vdocmd.com/';
const PAGE = SITE + 'vdocmd-viewer.html';

// ---------------------------------------------------------------------------
// URL rules (pure)

describe('classifySrc: GitHub, gists and other https:// links', () => {
  it('rewrites github.com blob links (with or without https://) to raw.githubusercontent.com', () => {
    for (const s of ['github.com/justengel/vdocmd/blob/main/README.md', 'https://github.com/justengel/vdocmd/blob/main/README.md', 'https://www.github.com/justengel/vdocmd/blob/main/README.md?plain=1#L4']) {
      const r = classifySrc(s, PAGE);
      expect(r.kind, s).toBe('trusted');
      expect(r.url).toBe('https://raw.githubusercontent.com/justengel/vdocmd/main/README.md');
      expect(r.source).toBe('https://github.com/justengel/vdocmd/blob/main/README.md');
      expect(r.label).toBe('github.com/justengel/vdocmd');
    }
    expect(classifySrc('github.com/o/r/blob/v1.2/docs/a/b.vdocmd', PAGE).url).toBe('https://raw.githubusercontent.com/o/r/v1.2/docs/a/b.vdocmd');
    expect(classifySrc('github.com/o/r/raw/main/x.md', PAGE).url).toBe('https://raw.githubusercontent.com/o/r/main/x.md');
  });
  it('loads raw.githubusercontent.com and gist links without a click', () => {
    const raw = classifySrc('https://raw.githubusercontent.com/o/r/main/x.vdocmd?token=SECRET', PAGE);
    expect(raw).toMatchObject({ kind: 'trusted', url: 'https://raw.githubusercontent.com/o/r/main/x.vdocmd', label: 'github.com/o/r' });
    expect(raw.url).not.toContain('SECRET');
    expect(classifySrc('raw.githubusercontent.com/o/r/main/x.vdocmd', PAGE).kind).toBe('trusted');
    const gist = classifySrc('https://gist.github.com/someone/0123abcdef', PAGE);
    expect(gist).toMatchObject({ kind: 'trusted', url: 'https://gist.githubusercontent.com/someone/0123abcdef/raw', source: 'https://gist.github.com/someone/0123abcdef' });
    expect(classifySrc('gist.github.com/someone/0123abcdef/', PAGE).kind).toBe('trusted');
    expect(classifySrc('https://gist.githubusercontent.com/someone/0123abcdef/raw/abc/notes.vdocmd', PAGE).kind).toBe('trusted');
  });
  it('refuses GitHub and gist links that are not a file', () => {
    for (const s of ['github.com/o/r', 'https://github.com/o/r/tree/main/docs', 'github.com/o/r/blob/main', 'gist.github.com/0123abcdef', 'https://gist.github.com/someone/not-a-gist-id', 'https://gist.github.com/someone/0123abcdef/revisions']) {
      expect(classifySrc(s, PAGE).kind, s).toBe('blocked');
    }
  });
  it('asks before loading any other https:// address', () => {
    const r = classifySrc('https://example.com/docs/plan.vdocmd?v=2#top', PAGE);
    expect(r).toMatchObject({ kind: 'confirm', url: 'https://example.com/docs/plan.vdocmd?v=2', hostname: 'example.com' });
    expect(classifySrc('https://www.vdocmd.com/x.vdocmd', PAGE).kind).toBe('confirm');
    expect(classifySrc('https://vdocmd.com.evil.example/x.vdocmd', PAGE).kind).toBe('confirm');
    expect(classifySrc('https://8.8.8.8/x.md', PAGE).kind).toBe('confirm');
  });
  it('keeps same-site documents inside the viewer folder (no banner)', () => {
    expect(classifySrc('docs/samples/showcase.vdocmd', PAGE)).toMatchObject({ kind: 'local', url: 'https://vdocmd.com/docs/samples/showcase.vdocmd' });
    expect(classifySrc('https://vdocmd.com/x.vdocmd', PAGE).kind).toBe('local');
    expect(classifySrc('../secret.vdocmd', 'file:///C:/vdocmd/dist/vdocmd-viewer.html').kind).toBe('blocked');
    expect(classifySrc('/a/..%2fother/x.vdocmd', PAGE).kind).toBe('blocked');
  });
  it('blocks other schemes, credentials, local names and private or reserved addresses', () => {
    const blocked = [
      'http://example.com/x.vdocmd', 'http://vdocmd.com/x.vdocmd', 'javascript:alert(1)', 'data:text/plain,# hi', 'file:///etc/passwd', 'blob:https://vdocmd.com/1', 'ftp://example.com/x.md', 'ws://example.com/x',
      'https://user:pw@example.com/x.vdocmd', 'https://user@example.com/x.vdocmd',
      'https://localhost/x', 'https://localhost./x', 'https://app.localhost/x', 'https://printer.local/x', 'https://intranet/x',
      'https://127.0.0.1/x', 'https://127.8.9.10/x', 'https://0.0.0.0/x', 'https://10.0.0.1/x', 'https://10.255.255.255/x',
      'https://172.16.0.1/x', 'https://172.31.255.255/x', 'https://192.168.1.1/x', 'https://169.254.169.254/latest/meta-data',
      'https://[::1]/x', 'https://[::]/x', 'https://[::ffff:127.0.0.1]/x', 'https://[::ffff:10.0.0.1]/x', 'https://[::ffff:7f00:1]/x',
      'https://[fc00::1]/x', 'https://[fd12:3456::1]/x', 'https://[fe80::1]/x', 'https://[febf::1]/x',
      // numeric, hex and octal IPv4 forms the URL parser turns into 127.0.0.1 / 10.0.0.1
      'https://2130706433/x', 'https://0x7f000001/x', 'https://0x7f.1/x', 'https://0177.0.0.1/x', 'https://127.1/x', 'https://012.0.0.1/x', 'https://167772161/x',
      'https://example.com:8443/x', '', '   ', '//evil.example/x\\y',
    ];
    for (const s of blocked) {
      const r = classifySrc(s, PAGE);
      expect(r.kind, s).toBe('blocked');
      expect(typeof r.reason).toBe('string');
    }
    expect(classifySrc('https://172.32.0.1/x', PAGE).kind).toBe('confirm');
    expect(blockedHostReason('192.168.0.10')).toMatch(/private/);
    expect(blockedHostReason('example.org')).toBe(null);
  });
  it('the same-origin rule is unchanged (allowedSrcUrl)', () => {
    expect(allowedSrcUrl('https://raw.githubusercontent.com/a/b/main/x.vdocmd', PAGE)).toBe(null);
    expect(allowedSrcUrl('showcase.vdocmd', PAGE).href).toBe('https://vdocmd.com/showcase.vdocmd');
  });
  it('shared links are readable and keep the github.com form', () => {
    expect(shareLink(SITE, 'https://github.com/o/r/blob/main/README.md')).toBe('https://vdocmd.com/?src=github.com/o/r/blob/main/README.md');
    expect(shareLink(SITE, 'https://example.com/a b.md?x=1&y=2')).toBe('https://vdocmd.com/?src=https://example.com/a%20b.md%3Fx%3D1%26y%3D2');
    expect(new URL(shareLink(SITE, 'https://example.com/a b.md?x=1&y=2')).searchParams.get('src')).toBe('https://example.com/a b.md?x=1&y=2');
    expect(shareSrcValue('https://gist.github.com/u/0123abcdef')).toBe('gist.github.com/u/0123abcdef');
  });
});

// ---------------------------------------------------------------------------
// viewer pages (jsdom): the single-file viewer and the hosted homepage

const dist = mkdtempSync(join(tmpdir(), 'vdocmd-ext-src-test-'));
let single = '';
let hostedIndex = '';
let hostedViewer = '';
const doms = [];
beforeAll(async () => {
  single = (await buildViewer({ quiet: true, write: false })).find((o) => o.name === 'vdocmd-viewer.html').html;
  await buildViewer({ quiet: true, siteUrl: SITE, localExtensions: 'opt-in', outDir: dist });
  hostedIndex = readFileSync(join(dist, 'index.html'), 'utf8');
  hostedViewer = readFileSync(join(dist, 'vdocmd-viewer.html'), 'utf8');
}, 180000);
afterAll(() => {
  for (const d of doms) d.window.close();
  rmSync(dist, { recursive: true, force: true });
});

const README = '# Remote README\n\n![Diagram](docs/images/x.png)\n\n![Abs](https://example.org/a.png)\n\n[Other doc](docs/other.md) and [anchor](#remote-readme)\n\n::: not-an-extension\nbody\n:::\n';

function boot(html, url, { body = README, type = 'text/plain', share = false } = {}) {
  const calls = [];
  const copied = [];
  const shared = [];
  const vc = new VirtualConsole();
  const dom = new JSDOM(html, {
    runScripts: 'dangerously',
    pretendToBeVisual: true,
    url,
    virtualConsole: vc,
    beforeParse(win) {
      Object.defineProperty(win.crypto, 'subtle', { value: webcrypto.subtle, configurable: true });
      win.fetch = (u, opts) => {
        calls.push({ url: String(u), opts });
        return Promise.resolve({ ok: true, status: 200, redirected: false, url: String(u), headers: { get: (h) => (/content-type/i.test(h) ? type : null) }, text: () => Promise.resolve(body), json: () => Promise.resolve({}) });
      };
      Object.defineProperty(win.navigator, 'clipboard', { configurable: true, value: { writeText: (t) => { copied.push(t); return Promise.resolve(); } } });
      if (share) Object.defineProperty(win.navigator, 'share', { configurable: true, value: (d) => { shared.push(d); return Promise.resolve(); } });
    },
  });
  doms.push(dom);
  return { dom, win: dom.window, doc: dom.window.document, calls, copied, shared };
}
const settle = () => new Promise((r) => setTimeout(r, 150));
const docText = (d) => d.getElementById('vd-doc').textContent;
const q = (src) => '?src=' + encodeURIComponent(src);

describe('viewer: trusted code hosts load at once under an external banner', () => {
  it('a github.com blob link fetches raw.githubusercontent.com and shows the clean GitHub link', async () => {
    const v = boot(single, PAGE + '?src=github.com/owner/repo/blob/main/README.md');
    await settle();
    expect(v.calls.map((c) => c.url)).toEqual(['https://raw.githubusercontent.com/owner/repo/main/README.md']);
    expect(v.calls[0].opts).toMatchObject({ credentials: 'omit' });
    expect(docText(v.doc)).toContain('Remote README');
    const bar = v.doc.getElementById('vd-external');
    expect(bar).not.toBeNull();
    expect(bar.textContent).toMatch(/External document from github\.com\/owner\/repo — not hosted by vdocmd\.com/);
    const a = bar.querySelector('a');
    expect(a.getAttribute('href')).toBe('https://github.com/owner/repo/blob/main/README.md');
    expect(a.getAttribute('rel')).toBe('noopener noreferrer');
    // the banner sits above the document
    expect(bar.compareDocumentPosition(v.doc.getElementById('vd-doc')) & v.win.Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('relative images load from the raw file\'s folder; relative links open on GitHub', async () => {
    const v = boot(single, PAGE + '?src=github.com/owner/repo/blob/main/README.md');
    await settle();
    const doc = v.doc.getElementById('vd-doc');
    const imgs = [...doc.querySelectorAll('img')];
    expect(imgs.map((i) => i.getAttribute('src'))).toEqual([null, null]);
    expect(imgs.map((i) => i.getAttribute('data-vd-remote'))).toEqual([
      'https://raw.githubusercontent.com/owner/repo/main/docs/images/x.png',
      'https://example.org/a.png',
    ]);
    expect(v.doc.getElementById('vd-safety').hidden).toBe(false);
    const hrefs = [...doc.querySelectorAll('a')].map((a) => a.getAttribute('href'));
    expect(hrefs).toContain('https://github.com/owner/repo/blob/main/docs/other.md');
    expect(hrefs).toContain('#remote-readme');
  });

  it('an external document never loads extension code or scripts', async () => {
    const v = boot(single, PAGE + '?src=github.com/owner/repo/blob/main/README.md');
    const scriptsBefore = v.doc.querySelectorAll('script').length;
    await settle();
    expect(v.calls).toHaveLength(1);
    expect(v.doc.querySelectorAll('script').length).toBe(scriptsBefore);
    expect(v.doc.querySelectorAll('#vd-doc script, #vd-doc iframe, #vd-doc style').length).toBe(0);
  });

  it('a web page (text/html) is refused as not a document', async () => {
    const v = boot(single, PAGE + '?src=github.com/owner/repo/blob/main/README.md', { type: 'text/html; charset=utf-8', body: '<html><script>x</script></html>' });
    await settle();
    expect(v.doc.getElementById('vd-message').textContent).toMatch(/web page, not a \.vdocmd/);
    expect(v.doc.getElementById('vd-doc').hidden).toBe(true);
    expect(v.doc.getElementById('vd-external')).toBeNull();
  });
});

describe('viewer: other https:// addresses need one click', () => {
  it('shows a confirmation card and fetches nothing until Load document', async () => {
    const v = boot(single, PAGE + q('https://example.com/docs/plan.vdocmd'));
    await settle();
    expect(v.calls).toEqual([]);
    const card = v.doc.getElementById('vd-src-confirm');
    expect(card).not.toBeNull();
    expect(card.querySelector('h2').textContent).toBe('Open external document from example.com?');
    expect(card.textContent).toContain('https://example.com/docs/plan.vdocmd');
    expect(card.textContent).toMatch(/nothing is uploaded/i);
    expect(card.textContent).toMatch(/scripts and HTML in it stay disabled/);
    expect(v.doc.getElementById('vd-doc').hidden).toBe(true);
    v.doc.getElementById('vd-src-load').click();
    await settle();
    expect(v.calls.map((c) => c.url)).toEqual(['https://example.com/docs/plan.vdocmd']);
    expect(v.doc.getElementById('vd-src-confirm')).toBeNull();
    expect(docText(v.doc)).toContain('Remote README');
    expect(v.doc.getElementById('vd-external').textContent).toMatch(/External document from example\.com — not hosted by vdocmd\.com/);
    // relative images resolve against the fetched file
    expect([...v.doc.querySelectorAll('#vd-doc img')].map((i) => i.getAttribute('data-vd-remote'))).toContain('https://example.com/docs/docs/images/x.png');
    expect([...v.doc.querySelectorAll('#vd-doc img')].every((i) => !i.getAttribute('src'))).toBe(true);
  });
});

describe('viewer: blocked links show why and fetch nothing', () => {
  const cases = ['http://example.com/x.vdocmd', 'https://10.0.0.5/x.vdocmd', 'https://192.168.1.1/x', 'https://172.20.0.1/x', 'https://169.254.169.254/x', 'https://127.0.0.1/x', 'https://[::1]/x', 'https://[::ffff:127.0.0.1]/x', 'https://[fc00::1]/x', 'https://[fe80::1]/x', 'https://localhost/x', 'https://nas.local/x', 'javascript:alert(1)', 'data:text/plain,# hi', 'file:///etc/passwd', 'https://u:p@example.com/x'];
  it.each(cases)('%s', async (s) => {
    const v = boot(single, PAGE + q(s));
    await settle();
    expect(v.calls).toEqual([]);
    const msg = v.doc.getElementById('vd-message');
    expect(msg.hidden).toBe(false);
    expect(msg.textContent).toMatch(/This link was not opened/);
    expect(msg.textContent).toContain(s);
    expect(v.doc.getElementById('vd-src-confirm')).toBeNull();
    expect(v.doc.getElementById('vd-doc').hidden).toBe(true);
  });
});

describe('?src= wins over the page\'s own document', () => {
  it('https://vdocmd.com/?src=... on the homepage shows the linked document', async () => {
    const v = boot(hostedIndex, SITE + '?src=github.com/owner/repo/blob/main/README.md');
    await settle();
    expect(v.calls.map((c) => c.url)).toContain('https://raw.githubusercontent.com/owner/repo/main/README.md');
    expect(docText(v.doc)).toContain('Remote README');
    expect(v.doc.getElementById('vd-view-source').hidden).toBe(true);
  });
  it('without ?src= the homepage shows itself', async () => {
    const v = boot(hostedIndex, SITE);
    await settle();
    expect(v.calls.filter((c) => /README/.test(c.url))).toEqual([]);
    expect(docText(v.doc)).not.toContain('Remote README');
    expect(v.doc.getElementById('vd-external')).toBeNull();
  });
});

describe('hosted CSP and service worker allow external https fetches safely', () => {
  it('connect-src allows https: and scripts stay hash-only', () => {
    for (const html of [hostedIndex, hostedViewer]) {
      const csp = /http-equiv="Content-Security-Policy" content="([^"]+)"/.exec(html)[1];
      const connect = /connect-src ([^;]+)/.exec(csp)[1].split(/\s+/);
      expect(connect.some((s) => s === '*' || s === 'https:')).toBe(true);
      for (const tok of /script-src ([^;]+)/.exec(csp)[1].trim().split(/\s+/)) expect(tok, tok).toMatch(/^'sha256-[^']+'$|^https:\/\/vdocmd\.com\/[\w./-]+\.js$/);
    }
    expect(hostedIndex).toContain('<meta name="vdocmd-site-url" content="https://vdocmd.com/">');
  });
  it('the service worker leaves cross-origin requests alone', () => {
    const sw = readFileSync(join(dist, 'sw.js'), 'utf8');
    expect(sw).toMatch(/if \(url\.origin !== self\.location\.origin\) return;/);
  });
});

// ---------------------------------------------------------------------------
// Share

describe('Share button', () => {
  const open = (v) => {
    v.doc.getElementById('vd-share').click();
    return v.doc.getElementById('vd-share-dialog');
  };
  const isOpen = (dlg) => dlg.open || dlg.hasAttribute('open');

  it('is in the toolbar with an accessible name and an icon-only phone layout', () => {
    const v = boot(single, PAGE);
    const btn = v.doc.getElementById('vd-share');
    expect(v.doc.querySelector('.vd-toolbar').contains(btn)).toBe(true);
    expect(btn.getAttribute('aria-label')).toBe('Share');
    expect(btn.getAttribute('aria-haspopup')).toBe('dialog');
    const css = readFileSync(join(root, 'viewer', 'styles.css'), 'utf8');
    const phone = css.slice(css.indexOf('@media (max-width: 640px) {\n  .vd-toolbar'));
    expect(phone.slice(0, phone.indexOf('\n}\n'))).toMatch(/#vd-share \.vd-share-label \{ display: none; \}/);
  });

  it('an external document: the vdocmd.com ?src= link with the clean GitHub form, Copy link and Share…', async () => {
    const v = boot(single, PAGE + '?src=https://github.com/owner/repo/blob/main/README.md', { share: true });
    await settle();
    const dlg = open(v);
    expect(isOpen(dlg)).toBe(true);
    expect(v.doc.getElementById('vd-share-online').hidden).toBe(false);
    expect(v.doc.getElementById('vd-share-local').hidden).toBe(true);
    expect(v.doc.getElementById('vd-share-url').value).toBe('https://vdocmd.com/?src=github.com/owner/repo/blob/main/README.md');
    v.doc.getElementById('vd-share-copy').click();
    await settle();
    expect(v.copied).toEqual(['https://vdocmd.com/?src=github.com/owner/repo/blob/main/README.md']);
    expect(v.doc.getElementById('vd-share-copy').textContent).toBe('Copied!');
    const native = v.doc.getElementById('vd-share-native');
    expect(native.hidden).toBe(false);
    native.click();
    await settle();
    expect(v.shared[0].url).toBe('https://vdocmd.com/?src=github.com/owner/repo/blob/main/README.md');
  });

  it('Share… is hidden where navigator.share is missing; Escape closes and focus returns', async () => {
    const v = boot(hostedIndex, SITE);
    await settle();
    const dlg = open(v);
    expect(v.doc.getElementById('vd-share-url').value).toBe('https://vdocmd.com/');
    expect(v.doc.getElementById('vd-share-native').hidden).toBe(true);
    dlg.dispatchEvent(new v.win.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(isOpen(dlg)).toBe(false);
    expect(v.doc.activeElement).toBe(v.doc.getElementById('vd-share'));
  });

  it('a local file: explains nothing is uploaded and builds a link from a pasted public URL', async () => {
    const v = boot(single, PAGE);
    await settle();
    const input = v.doc.getElementById('vd-file');
    Object.defineProperty(input, 'files', { configurable: true, value: [new v.win.File(['# Mine\n'], 'mine.vdocmd')] });
    input.dispatchEvent(new v.win.Event('change'));
    await settle();
    expect(docText(v.doc)).toContain('Mine');
    open(v);
    expect(v.doc.getElementById('vd-share-online').hidden).toBe(true);
    const local = v.doc.getElementById('vd-share-local');
    expect(local.hidden).toBe(false);
    expect(local.textContent).toMatch(/stays on this device/);
    expect(local.textContent).toMatch(/never uploads/);
    expect(local.textContent).toMatch(/Send the file itself/);
    expect(local.textContent).toContain('vdocmd.com');
    const field = v.doc.getElementById('vd-share-input');
    field.value = 'github.com/me/notes/blob/main/plan.vdocmd';
    field.dispatchEvent(new v.win.Event('input'));
    expect(v.doc.getElementById('vd-share-built-url').value).toBe('https://vdocmd.com/?src=github.com/me/notes/blob/main/plan.vdocmd');
    expect(v.doc.getElementById('vd-share-built-copy').disabled).toBe(false);
    field.value = 'https://192.168.1.4/plan.vdocmd';
    field.dispatchEvent(new v.win.Event('input'));
    expect(v.doc.getElementById('vd-share-built-url').value).toBe('');
    expect(v.doc.getElementById('vd-share-built-copy').disabled).toBe(true);
    expect(v.doc.getElementById('vd-share-built-status').textContent).toMatch(/Can’t make a link: it points to a private or local network address/);
    field.value = 'https://example.com/plan.vdocmd';
    field.dispatchEvent(new v.win.Event('input'));
    expect(v.doc.getElementById('vd-share-built-url').value).toBe('https://vdocmd.com/?src=https://example.com/plan.vdocmd');
    expect(v.doc.getElementById('vd-share-built-status').textContent).toMatch(/confirm once/);
    // opening a local file after an external one drops the banner
    expect(v.doc.getElementById('vd-external')).toBeNull();
  });

  it('the empty viewer offers the link builder', async () => {
    const v = boot(single, PAGE);
    await settle();
    expect(v.doc.getElementById('vd-empty').hidden).toBe(false);
    const dlg = open(v);
    expect(dlg.getAttribute('data-mode')).toBe('empty');
    expect(v.doc.getElementById('vd-share-online').hidden).toBe(true);
    expect(v.doc.getElementById('vd-share-local').hidden).toBe(true);
    expect(v.doc.activeElement).toBe(v.doc.getElementById('vd-share-input'));
  });

  it('a single-file page opened from disk counts as a local file', async () => {
    const embedded = (await buildViewer({ quiet: true, write: false })).find((o) => o.name === 'showcase.html').html;
    const w = boot(embedded, 'file:///C:/docs/showcase.html');
    await settle();
    open(w);
    expect(w.doc.getElementById('vd-share-local').hidden).toBe(false);
  }, 120000);
});

// ---------------------------------------------------------------------------
// W217: every hosted sample and page renders without a missing theme

describe('samples and pages: no W217', () => {
  const files = [
    ...readdirSync(join(root, 'docs', 'samples')).filter((f) => f.endsWith('.vdocmd')).map((f) => join(root, 'docs', 'samples', f)),
    ...readdirSync(join(root, 'pages')).filter((f) => f.endsWith('.vdocmd')).map((f) => join(root, 'pages', f)),
  ];
  it.each(files.map((f) => [f.slice(root.length + 1).replace(/\\/g, '/'), f]))('%s (vdocmd check)', (_, f) => {
    const codes = lint(readFileSync(f, 'utf8'), { themes: fileThemeResolver(f) }).map((w) => w.code);
    expect(codes).not.toContain('W217');
  });
  it('the hosted build embeds every theme file a sample or the homepage names', () => {
    const pages = { 'showcase.html': 'docs/samples/showcase.vdocmd', 'cheat-sheet.html': 'docs/samples/cheat-sheet.vdocmd', 'design-review.html': 'docs/samples/design-review.vdocmd', 'extensions.html': 'docs/samples/extensions.vdocmd', 'index.html': 'pages/index.vdocmd' };
    for (const [page, rel] of Object.entries(pages)) {
      const html = readFileSync(join(dist, page), 'utf8');
      const res = render(readFileSync(join(root, rel), 'utf8'), { sanitize: false, themes: fileThemeResolver(join(root, rel)) });
      for (const t of res.themes) {
        expect(t.origin, `${rel}: ${t.ref}`).not.toBe('missing');
        if (t.origin === 'file') expect(html, `${page} embeds ${t.ref}`).toContain(`data-vd-theme-ref="${t.ref}"`);
      }
    }
  });
  it('showcase.vdocmd (linked from the README via ?src=) uses only built-in themes, so it needs no file next to it', () => {
    const src = readFileSync(join(root, 'docs', 'samples', 'showcase.vdocmd'), 'utf8');
    const res = render(src, { sanitize: false, themes: () => null });
    for (const t of res.themes) expect(builtinThemeName(t.ref), t.ref).not.toBe(null);
    expect(lint(src, { themes: () => null }).map((w) => w.code)).not.toContain('W217');
  });
});
