// Builds the single-file viewer and the sample pages.
//   npm run build
// Outputs (everything inlined; no network at view time):
//   dist/vdocmd-viewer.html   empty viewer (drag-drop / Open / ?src=)
//   dist/vdocmd-viewer-lite.html  the same without Mermaid (diagrams show as code, W503)
//   dist/design-review.html viewer + docs/samples/design-review.vdocmd embedded
//   dist/sloppy-ai.html     viewer + docs/samples/sloppy-ai.vdocmd embedded (unclosed-block banner)
//   dist/showcase.html      viewer + docs/samples/showcase.vdocmd embedded (every V1.3 component)
//   dist/cheat-sheet.html   viewer + docs/samples/cheat-sheet.vdocmd embedded (the SPEC cheat sheet)
//   dist/extensions.html    viewer + docs/samples/extensions.vdocmd (the built-in vd-chart extension)
//   dist/ext/               built-in extensions as separate files (hosted and split builds)
//   dist/index.html         hosted builds only: viewer + pages/index.vdocmd (the homepage)
//   dist/edit/index.html    hosted builds only: the live split-pane editor (SITE/edit)
//
//   node scripts/build-viewer.js --theme ./ocean.theme.json [--theme ...]
// inlines theme files into every page, so the themes travel with the HTML
// file (§9.2). Sample pages also embed the theme files their document names
// (NAME.theme.json next to the sample).
import { build, transform } from 'esbuild';
import { readFileSync, writeFileSync, mkdirSync, statSync, cpSync, existsSync, readdirSync, renameSync, rmSync } from 'node:fs';
import { join, dirname, resolve, basename } from 'node:path';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { CSS_NAMED_COLORS, CORE_COLORS } from '../src/spans.js';
import { SITE_URL } from '../src/site.js';
import { readThemeFile, fileThemeResolver } from '../src/themes-node.js';
import { render } from '../src/index.js';
import { readBuiltinExtensions, readExtensionDir } from '../src/extensions-node.js';
import { FRAME_BOOT, FRAME_LOADER, USER_FRAME_FILE, userFramePage } from '../src/ext-frame.js';
import { createRegistry } from '../src/extensions.js';

// The hosted format guide (published by the Pages workflow from this build).
import { GUIDE_URL } from '../src/site.js';
export { GUIDE_URL };

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
let dist = join(root, 'dist');
const VERSION = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).version;

// Text placed inside <script> must not contain "</script" or "<!--" (which
// would end or confuse the HTML script-data state). We insert a private-use
// marker after "<" that the viewer removes again (see unescapeEmbedded in
// viewer/main.js). The marker never occurs in our inputs (checked below).
const MARK = '';
export function escapeEmbedded(text) {
  return String(text).replace(/<(\/script|!--)/gi, `<${MARK}$1`);
}

// JavaScript inlined as a *running* script: "<\/script" is equivalent inside
// strings/regexes/comments, which is the only place minified code contains it.
function escapeInlineJs(js) {
  return js.replace(/<\/(script)/gi, '<\\/$1').replace(/<!--/g, '<\\!--');
}

const SAMPLES = [
  ['design-review.html', 'docs/samples/design-review.vdocmd'],
  ['sloppy-ai.html', 'docs/samples/sloppy-ai.vdocmd'],
  ['showcase.html', 'docs/samples/showcase.vdocmd'],
  ['cheat-sheet.html', 'docs/samples/cheat-sheet.vdocmd'],
  ['extensions.html', 'docs/samples/extensions.vdocmd'],
];

// <script type="application/json" data-vd-theme-ref="REF"> holding a theme file.
function themeTag(ref, json) {
  const text = JSON.stringify(json);
  if (text.includes(MARK)) throw new Error(`theme ${ref} contains U+E000`);
  return `<script type="application/json" data-vd-theme-ref="${String(ref).replace(/[^\w./-]/g, '')}">${escapeEmbedded(text)}</script>`;
}

// Theme files a document names that exist next to it (document and sections).
function documentThemes(docPath, src) {
  const resolver = fileThemeResolver(docPath);
  const out = [];
  const res = render(src, { sanitize: false, themes: resolver });
  for (const r of res.themes) if (r.origin === 'file') out.push([r.ref, resolver(r.ref)]);
  return out;
}


// Content Security Policy: the template allows inline scripts only so the build
// can inline them; the built page allows exactly its own inline scripts (by
// SHA-256 hash) plus the mermaid bundle that the viewer runs on demand, and
// no eval. Anything a document could smuggle in has no matching hash.
const CSP_LOOSE = "script-src 'unsafe-inline' 'unsafe-eval'";
const sha256 = (text) => "'sha256-" + createHash('sha256').update(text, 'utf8').digest('base64') + "'";
export function strictCsp(html, extraScripts = [], extraSources = []) {
  if (!html.includes(CSP_LOOSE)) throw new Error('viewer template: CSP script-src not found');
  const inline = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]);
  const hashes = [...new Set([...inline, ...extraScripts].map(sha256))];
  for (const s of extraSources) if (!/^https?:\/\/[^\s;,'"]+$/.test(s)) throw new Error('CSP source not allowed: ' + s);
  return html.replace(CSP_LOOSE, "script-src " + [...hashes, ...extraSources].join(' '));
}

// The page template for the split viewer. __VDOCMD_BASE__ is the file: URL of
// the folder that holds vdocmd-viewer.js, vdocmd-viewer.css and vdocmd-mermaid.js.
export function litePage(template, version, ext = null) {
  let t = template;
  if (ext) t = t.replace('</head>', () => ext.headTags('__VDOCMD_BASE__', true) + '\n</head>');
  const out = t
    .replace(CSP_LOOSE, 'script-src file: ' + sha256(FRAME_BOOT))
    .replace("style-src 'unsafe-inline'", "style-src 'unsafe-inline' file:")
    .replace(/<style>\s*\/\*VDOCMD_CSS\*\/\s*<\/style>/, '<link rel="stylesheet" href="__VDOCMD_BASE__vdocmd-viewer.css">')
    .replace('<!--VDOCMD_MERMAID-->', '<script type="text/plain" id="vdocmd-mermaid" data-src="__VDOCMD_BASE__vdocmd-mermaid.js"><\/script>')
    .replace(/<script>\s*\/\*VDOCMD_JS\*\/\s*<\/script>/, '<script src="__VDOCMD_BASE__vdocmd-viewer.js"><\/script>')
    .replaceAll('<!--VDOCMD_VERSION-->', version);
  if (/VDOCMD_(CSS|JS|MERMAID)/.test(out)) throw new Error('lite page template: a placeholder was not replaced');
  return out;
}

// ---- extensions (V2 stage 1, SPEC §14) -------------------------------------
// Built-ins (extensions/*) plus operator folders (--extension DIR). Each is
// bundled into one classic script that registers itself with the viewer. The
// single-file page stores it as inert text (allowed by SHA-256 when the
// viewer evaluates it on demand); hosted and split builds write it to
// ext/vdocmd-ext-NAME.js next to the viewer (allowed by exact URL / file:).
const SITE_URL_RE = /^https?:\/\/[A-Za-z0-9.-]+(?::\d+)?(?:\/[A-Za-z0-9._~-]+)*\/$/;
const LOCAL_EXT = ['opt-in', 'off', 'on'];

export async function bundleExtension(e) {
  const r = await build({
    entryPoints: [e.entryPath],
    bundle: true,
    format: 'iife',
    globalName: '__vdocmdExtModule',
    platform: 'browser',
    target: ['es2020'],
    minify: true,
    legalComments: 'none',
    write: false,
    logLevel: 'error',
  });
  const name = e.manifest.name;
  const code = '(function(){' + r.outputFiles[0].text + ';(globalThis.__vdocmdExtDefine||function(){})(' + JSON.stringify(name) + ',__vdocmdExtModule);})();';
  if (/<\/script|<!--/i.test(code) || code.includes(MARK)) throw new Error(name + ': bundled code contains "<\/script", "<!--" or U+E000');
  if (/\beval\s*\(|\bnew\s+Function\s*\(/.test(code)) throw new Error(name + ': extensions may not use eval or new Function');
  return code;
}

export async function prepareExtensions({ dirs = [], exclude = [], enable = [], siteUrl = null, localThemes = null, localExtensions = null } = {}) {
  if (siteUrl !== null && !SITE_URL_RE.test(siteUrl)) throw new Error('--site-url must be an http(s) URL of the viewer folder ending in /');
  if (localExtensions !== null && !LOCAL_EXT.includes(localExtensions)) throw new Error('--local-extensions must be opt-in, off or on');
  if (localThemes !== null && !['on', 'off'].includes(localThemes)) throw new Error('--local-themes must be on or off');
  const list = readBuiltinExtensions().filter((e) => !exclude.includes(e.manifest.name));
  for (const d of dirs) {
    const e = readExtensionDir(d, { source: 'operator' });
    if (list.some((x) => x.manifest.name === e.manifest.name)) throw new Error('two extensions named ' + e.manifest.name);
    list.push(e);
  }
  for (const e of list) {
    e.code = await bundleExtension(e);
    e.hash = 'sha256-' + createHash('sha256').update(e.code, 'utf8').digest('base64');
    e.file = 'ext/vdocmd-ext-' + e.manifest.name + '.js';
    e.enabled = e.manifest.status !== 'incubating' || enable.includes(e.manifest.name);
  }
  const registry = (base, files) => {
    const data = {
      api: 2,
      frameBoot: FRAME_BOOT,
      frameBootHash: sha256(FRAME_BOOT),
      // hosted: the static frame page that extensions the person installed in
      // Settings run in (src/ext-frame.js); no other build has one
      ...(siteUrl ? { userFrame: USER_FRAME_FILE } : {}),
      extensions: list.map((e) => ({ manifest: e.manifest, source: e.source, enabled: e.enabled, css: e.css, hash: e.hash, ...(files ? { file: e.file } : {}) })),
    };
    const text = JSON.stringify(data);
    if (text.includes(MARK)) throw new Error('extension registry contains U+E000');
    return '<script type="application/json" id="vdocmd-extensions"' + (base ? ' data-base="' + base + '"' : '') + '>' + escapeEmbedded(text) + '<\/script>';
  };
  const metas = () =>
    (localThemes ? '<meta name="vdocmd-local-themes" content="' + localThemes + '">\n' : '') +
    (localExtensions ? '<meta name="vdocmd-local-extensions" content="' + localExtensions + '">\n' : '');
  return {
    list,
    hosted: !!siteUrl,
    siteUrl,
    // tags for <head>: settings and the registry (data only, never run)
    headTags: (base, files) => metas() + registry(base, files),
    // inert code holders for the single-file page
    codeTags: () => list.map((e) => '<script type="text/plain" id="vdocmd-ext-code-' + e.manifest.name + '">' + escapeEmbedded(e.code) + '<\/script>').join('\n'),
    scripts: () => [FRAME_BOOT, ...list.map((e) => e.code)],
    sources: () => (siteUrl ? list.map((e) => siteUrl + e.file) : []),
  };
}

// write: false returns the pages in memory ({ name, html }) without touching dist/.
function fontMime(file) {
  const ext = file.toLowerCase().split('.').pop();
  if (ext === 'woff2') return 'font/woff2';
  if (ext === 'woff') return 'font/woff';
  if (ext === 'ttf') return 'font/ttf';
  if (ext === 'otf') return 'font/otf';
  return null;
}

function face(family, file, weight) {
  const mime = fontMime(file);
  if (!mime) throw new Error('font file must be .woff2, .woff, .ttf or .otf: ' + file);
  const buf = readFileSync(file);
  if (buf.length > 400000) throw new Error('font file is larger than 400 KB: ' + file);
  return `@font-face{font-family:"${family}";src:url(data:${mime};base64,${buf.toString('base64')}) format("${mime === 'font/woff2' ? 'woff2' : mime === 'font/woff' ? 'woff' : mime === 'font/ttf' ? 'truetype' : 'opentype'}");font-weight:${weight};font-style:normal;font-display:swap}`;
}

function fontFaceCss(extra = []) {
  const bundled = [
    face('Fredoka', join(root, 'assets/fonts/fredoka-latin-600.woff2'), '600'),
    face('Nunito', join(root, 'assets/fonts/nunito-latin-400.woff2'), '400'),
    face('Nunito', join(root, 'assets/fonts/nunito-latin-700.woff2'), '700'),
  ];
  for (const file of extra) {
    const family = basename(file).replace(/\.[^.]+$/, '').replace(/[^A-Za-z0-9 -]+/g, ' ').trim() || 'Embedded';
    bundled.push(face(family, resolve(file), '400'));
  }
  return bundled.join('\n');
}

export async function buildViewer({ quiet = false, themes = [], fonts = [], write: toDisk = true, documents = null, outDir = null, capture = null, extensions = [], excludeExtensions = [], enableExtensions = [], siteUrl = null, localThemes = null, localExtensions = null } = {}) {
  const oFonts = fonts;
  const log = quiet ? () => {} : (...a) => console.log(...a);
  const ext = await prepareExtensions({ dirs: extensions, exclude: excludeExtensions, enable: enableExtensions, siteUrl, localThemes, localExtensions });
  const hosted = ext.hosted;
  dist = outDir ? resolve(outDir) : join(root, 'dist');
  if (toDisk) mkdirSync(dist, { recursive: true });
  // Sample images sit next to the built pages, so relative image paths resolve.
  if (toDisk && existsSync(join(root, 'docs/samples/images'))) cpSync(join(root, 'docs/samples/images'), join(dist, 'images'), { recursive: true });
  if (toDisk && existsSync(join(root, 'docs/samples/printables'))) {
    cpSync(join(root, 'docs/samples/printables'), join(dist, 'printables'), { recursive: true });
    if (existsSync(join(root, 'docs/samples/printables/sea-otter.svg'))) cpSync(join(root, 'docs/samples/printables/sea-otter.svg'), join(dist, 'sea-otter.svg'));
  }

  const bundle = (entry) => build({
    entryPoints: [join(root, entry)],
    bundle: true,
    format: 'iife',
    platform: 'browser',
    target: ['es2020'],
    minify: true,
    legalComments: 'none',
    write: false,
    logLevel: 'warning',
  });
  const js = await bundle('viewer/main.js');
  const jsText = escapeInlineJs(js.outputFiles[0].text);

  // Literal CSS named colors for spans (§7.2): generated rules, never inline styles.
  const colorCss = [...CSS_NAMED_COLORS]
    .filter((c) => !(c in CORE_COLORS))
    .map((c) => `.vd-span[data-color="${c}"]{--vd-span-color:${c}}`)
    .join('\n');
  const css = await transform(fontFaceCss(oFonts) + '\n' + readFileSync(join(root, 'viewer/styles.css'), 'utf8') + '\n' + colorCss, { loader: 'css', minify: true });

  const mermaidPath = require.resolve('mermaid/dist/mermaid.min.js');
  const mermaidJs = readFileSync(mermaidPath, 'utf8');
  if (mermaidJs.includes(MARK)) throw new Error('mermaid bundle contains the escape marker U+E000');
  const mermaidHash = 'sha256-' + createHash('sha256').update(mermaidJs, 'utf8').digest('base64');
  // Hosted pages fetch vdocmd-mermaid.js from the viewer's own folder the first
  // time a document has a diagram (exact URL in the CSP, Subresource
  // Integrity on the request). Single-file pages carry it as inert text; the
  // lite single-file viewer leaves it out (diagrams show as code, W503).
  const mermaidTag = hosted
    ? `<script type="text/plain" id="vdocmd-mermaid" data-src="${siteUrl}vdocmd-mermaid.js" data-integrity="${mermaidHash}"></script>`
    : `<script type="text/plain" id="vdocmd-mermaid">${escapeEmbedded(mermaidJs)}</script>`;

  const template = readFileSync(join(root, 'viewer/index.html'), 'utf8');
  const globalThemes = themes.map((f) => [basename(f).replace(/(\.theme)?\.json$/i, '').toLowerCase(), readThemeFile(f)]);
  // CSP hashes are taken from the page before any document is embedded, so
  // nothing a document contains can ever be counted as an allowed script.
  // Extensions: the registry and settings go in <head>; single-file pages
  // carry each extension's code as inert text, hosted pages point at
  // ext/vdocmd-ext-NAME.js in the viewer's own folder (exact URL in the CSP).
  // Static self-description for tools that only download the file (no JS):
  // <link rel="help"> to the hosted guide and the base description as JSON.
  const { describeFormat } = await import('../src/describe.js');
  const describeRegistry = createRegistry(ext.list.map((e) => ({ manifest: e.manifest, source: e.source, enabled: e.enabled })), {});
  // hosted builds name their site, so Share links point at it (others use src/site.js)
  const describeTag = (hosted ? '<meta name="vdocmd-site-url" content="' + siteUrl + '">\n' : '') + '<link rel="help" href="' + (hosted ? siteUrl + 'vdocmd-for-agents.md' : GUIDE_URL) + '">\n<script type="application/json" id="vdocmd-describe">' +
    escapeEmbedded(JSON.stringify(describeFormat({ registry: describeRegistry, viewer: 'vdocmd ' + VERSION })).replace(/</g, '\\u003c')) + '</script>';
  // tpl / script / mermaid / base: the editor page (hosted) uses its own
  // template and bundle, and refers to the shared files one folder up.
  const makeShell = (withMermaid, { tpl = template, script = jsText, mermaid = mermaidTag, base = hosted ? siteUrl : null } = {}) => strictCsp(tpl
      .replace('</head>', () => ext.headTags(base, hosted) + '\n' + describeTag + '\n</head>')
      .replace('/*VDOCMD_CSS*/', () => css.code)
      .replace('<!--VDOCMD_MERMAID-->', () => (withMermaid ? mermaid : '') + (hosted || !ext.list.length ? '' : '\n' + ext.codeTags()))
      .replace('/*VDOCMD_JS*/', () => script)
      .replaceAll('<!--VDOCMD_VERSION-->', () => VERSION),
    hosted ? [FRAME_BOOT] : [...(withMermaid ? [mermaidJs] : []), ...ext.scripts()],
    [...ext.sources(), ...(hosted && withMermaid ? [siteUrl + 'vdocmd-mermaid.js'] : [])]);
  const shell = makeShell(true).replace('href="app/"', () => (hosted ? 'href="app/"' : 'href="' + SITE_URL + 'app/"'));
  // Hosted site as an installable web app (PWA): link the manifest, allow the
  // service worker and the manifest in the CSP (default-src 'none' blocks both).
  let hostedShell = shell;
  if (hosted) {
    hostedShell = shell
      .replace('</head>', () => '<link rel="manifest" href="manifest.webmanifest">\n<link rel="icon" type="image/png" sizes="192x192" href="icons/icon-192.png">\n</head>')
      .replace("object-src 'none'\"", () => "object-src 'none'; worker-src 'self'; manifest-src 'self'; frame-src " + siteUrl + USER_FRAME_FILE + '"');
    if (!hostedShell.includes('rel="manifest"') || !hostedShell.includes("worker-src 'self'")) throw new Error('hosted page: PWA tags were not inserted');
  }
  const liteShell = hosted ? null : makeShell(false);
  // demo: hosted homepage and sample pages only; adds the top-bar View source button.
  const page = (sourceTag, docThemes = [], demo = false) =>
    (demo && hosted ? hostedShell.replace('</head>', () => '<meta name="vdocmd-demo-source" content="1">\n</head>') : hostedShell).replace('<!--VDOCMD_SOURCE-->', () => [...globalThemes, ...docThemes].map(([r, j]) => themeTag(r, j) + '\n').join('') + sourceTag);

  // Hosted: the editor page (SITE/edit/), the same shell around the editor
  // bundle. It lives one folder down, so the shared files are "../" (the CSP
  // still names their exact URLs). No manifest and no service worker: it is
  // not the installable viewer and is not precached.
  let editorShell = null;
  if (hosted) {
    const edJs = await bundle('viewer/editor-entry.js');
    editorShell = makeShell(true, {
      tpl: readFileSync(join(root, 'viewer/edit.html'), 'utf8'),
      script: escapeInlineJs(edJs.outputFiles[0].text),
      mermaid: mermaidTag.replace(`data-src="${siteUrl}vdocmd-mermaid.js"`, 'data-src="../vdocmd-mermaid.js"'),
      base: '../',
    })
      .replace('</head>', () => '<link rel="icon" type="image/png" sizes="192x192" href="../icons/icon-192.png">\n</head>')
      .replace("object-src 'none'\"", () => "object-src 'none'; frame-src " + siteUrl + USER_FRAME_FILE + '"');
    if (!editorShell.includes('data-src="../vdocmd-mermaid.js"') || !editorShell.includes('data-base="../"') || !editorShell.includes('frame-src ')) throw new Error('editor page: relative references were not inserted');
    if (/VDOCMD_(CSS|JS|MERMAID)/.test(editorShell.replace('<!--VDOCMD_SOURCE-->', ''))) throw new Error('editor page template: a placeholder was not replaced');
  }
  const outputs = [];
  const write = (name, html) => {
    if (!toDisk) {
      outputs.push({ name, bytes: html.length, html });
      return;
    }
    const p = join(dist, name);
    writeAtomic(p, html);
    outputs.push({ name, bytes: statSync(p).size });
  };

  if (documents) {
    for (const d of documents) {
      let html = page(`<script type="text/vdocmd" id="vdocmd-src" data-name="${basename(d.path).replace(/["<>]/g, '')}">
${escapeEmbedded(d.src)}</script>`, documentThemes(d.path, d.src));
      if (d.head) html = html.replace('</head>', () => d.head + String.fromCharCode(10) + '</head>');
      capture(html);
    }
    return outputs;
  }
  write('vdocmd-viewer.html', page(''));
  // agent-facing docs at stable URLs next to the viewer (Pages: /llms.txt, /vdocmd-for-agents.md)
  if (toDisk) for (const f of ['vdocmd-for-agents.md']) cpSync(join(root, 'docs', f), join(dist, f));
  if (toDisk) cpSync(join(root, 'llms.txt'), join(dist, 'llms.txt'));
  // lite single-file viewer: everything except Mermaid (diagrams show as code)
  if (liteShell) write('vdocmd-viewer-lite.html', liteShell.replace('<!--VDOCMD_SOURCE-->', () => globalThemes.map(([r, j]) => themeTag(r, j) + '\n').join('')));
  // Split viewer for the fast Windows launcher (vdocmd-open.exe): static script,
  // styles and mermaid files that stay in the install folder, plus a small page
  // template that the launcher fills with one document. Only the small page is
  // written per open, so nothing large is rewritten (or rescanned) each time.
  if (toDisk) {
    writeAtomic(join(dist, 'vdocmd-viewer.js'), js.outputFiles[0].text);
    writeAtomic(join(dist, 'vdocmd-viewer.css'), css.code);
    writeAtomic(join(dist, 'vdocmd-mermaid.js'), mermaidJs);
    writeAtomic(join(dist, 'vdocmd-page.html'), litePage(template, VERSION, ext));
    mkdirSync(join(dist, 'ext'), { recursive: true });
    for (const e of ext.list) writeAtomic(join(dist, e.file), e.code);
  }
  for (const [name, rel] of SAMPLES) {
    const src = readFileSync(join(root, rel), 'utf8');
    if (src.includes(MARK)) throw new Error(`${rel} contains U+E000`);
    const file = rel.split('/').pop();
    write(name, page(`<script type="text/vdocmd" id="vdocmd-src" data-name="${file}">\n${escapeEmbedded(src)}</script>`, documentThemes(join(root, rel), src), true));
  }
  // Hosted: the homepage (dist/index.html) is itself a vdocmd document,
  // pages/index.vdocmd, built exactly like a sample page.
  if (hosted) {
    const rel = 'pages/index.vdocmd';
    const src = readFileSync(join(root, rel), 'utf8');
    if (src.includes(MARK)) throw new Error(`${rel} contains U+E000`);
    write('index.html', page(`<script type="text/vdocmd" id="vdocmd-src" data-name="index.vdocmd">\n${escapeEmbedded(src)}</script>`, documentThemes(join(root, rel), src), true));
    if (toDisk) mkdirSync(join(dist, 'edit'), { recursive: true });
    write('edit/index.html', editorShell.replace('<!--VDOCMD_SOURCE-->', () => globalThemes.map(([r, j]) => themeTag(r, j) + '\n').join('')));
  }
  // Hosted: the frame page for extensions installed in Settings (its own
  // strict CSP; the viewer page only allows framing it, by exact URL).
  // Hosted: the custom 404 page GitHub Pages serves for unknown addresses.
  // Static, no scripts, not precached by the service worker.
  if (toDisk && hosted) cpSync(join(root, 'pages/404.html'), join(dist, '404.html'));
  if (toDisk && hosted) writeFileSync(join(dist, USER_FRAME_FILE), userFramePage(sha256(FRAME_LOADER), sha256(FRAME_BOOT)));
  if (toDisk && hosted) {
    writeAppPage(hostedShell);
    writePwa();
  }
  for (const o of outputs) log(`dist/${o.name}  ${(o.bytes / 1024).toFixed(0)} KB`);
  log(`  (viewer JS ${(jsText.length / 1024).toFixed(0)} KB, CSS ${(css.code.length / 1024).toFixed(0)} KB, mermaid ${(mermaidJs.length / 1024).toFixed(0)} KB)`);
  for (const e of ext.list) log(`  extension ${e.manifest.name} ${e.manifest.version} (${e.source}${e.enabled ? '' : ', off'}): ${(e.code.length / 1024).toFixed(1)} KB${hosted ? ' -> ' + e.file : ' inline'}`);
  return outputs;
}

// Hosted site PWA files: manifest, icons and the service worker. The service
// worker's cache name carries the package version plus a hash of everything it
// precaches, so every changed build gets a new cache and old ones are removed.
function writeAppPage(hostedShell) {
  mkdirSync(join(dist, 'app'), { recursive: true });
  const explain = `<section class="vd-app-install" id="vd-app-page">
    <h1>Install as a .md app (optional)</h1>
    <p>This is optional. Installing adds vdoc Markdown to the operating system's <strong>Open with</strong> list for .md, .markdown and .vdocmd files. It does <strong>not</strong> become the default app unless you pick it yourself.</p>
    <p>Opened files are read on this computer only and never uploaded. They use the same parser, sanitizer and safety warnings as every other document.</p>
    <p>To undo it: uninstall the app from Chrome or Edge app settings, and if you chose it as the default for .md, pick another app in Windows <strong>Choose default app</strong> or Settings &gt; Apps &gt; Default apps.</p>
    <p><button type="button" class="vd-btn" id="vd-app-install">Install</button></p>
    <p class="vd-muted" id="vd-app-install-status">If the Install button does nothing, use the browser menu: Install app, or Apps &gt; Install this site as an app.</p>
  </section>`;
  const html = hostedShell
    .replace('<link rel="manifest" href="manifest.webmanifest">', '<link rel="manifest" href="manifest.webmanifest">')
    .replace('href="icons/icon-192.png"', 'href="../icons/icon-192.png"')
    .replace('<div class="vd-install-hint" id="vd-install-hint"', '<div class="vd-install-hint" id="vd-install-hint" hidden')
    .replace('<section class="vd-empty" id="vd-empty" hidden>', explain + '\n  <section class="vd-empty" id="vd-empty" hidden>')
    .replace('href="app/"', 'href="./"');
  if (!html.includes('id="vd-app-install"') || !html.includes('rel="manifest"')) throw new Error('app page: install UI or manifest link missing');
  writeFileSync(join(dist, 'app/index.html'), html);
  writeFileSync(join(dist, 'app/manifest.webmanifest'), readFileSync(join(root, 'pages/app-manifest.webmanifest'), 'utf8'));
}

function writePwa() {
  const manifestText = readFileSync(join(root, 'pages/manifest.webmanifest'), 'utf8');
  const manifest = JSON.parse(manifestText);
  if (manifest.file_handlers) throw new Error('main manifest must not declare file_handlers');
  writeFileSync(join(dist, 'manifest.webmanifest'), manifestText);
  const appManifest = readFileSync(join(root, 'pages/app-manifest.webmanifest'), 'utf8');
  mkdirSync(join(dist, 'app'), { recursive: true });
  writeFileSync(join(dist, 'app/manifest.webmanifest'), appManifest);
  mkdirSync(join(dist, 'icons'), { recursive: true });
  const icons = [];
  for (const icon of manifest.icons || []) {
    const rel = String(icon.src).replace(/^\.\//, '');
    cpSync(join(root, 'assets/pwa', basename(rel)), join(dist, rel));
    icons.push(rel);
  }
  // Lean precache: only the clean viewer and what it needs. The marketing homepage
  // (index.html), the sample pages, llms.txt and vdocmd-for-agents.md are not
  // precached; the service worker leaves them to the network.
  const precache = ['vdocmd-viewer.html', 'app/index.html', 'app/manifest.webmanifest', USER_FRAME_FILE, 'manifest.webmanifest', ...icons, ...readdirSafe(join(dist, 'ext')).map((f) => 'ext/' + f)];
  const hash = createHash('sha256');
  for (const p of precache) {
    hash.update(p + '\0');
    hash.update(readFileSync(join(dist, p)));
    hash.update('\0');
  }
  const lazy = ['vdocmd-mermaid.js'];
  hash.update(readFileSync(join(dist, 'vdocmd-mermaid.js')));
  const template = readFileSync(join(root, 'pages/sw.js'), 'utf8');
  hash.update(template);
  const version = VERSION + '-' + hash.digest('hex').slice(0, 12);
  const sw = template
    .replace('__VDOCMD_SW_VERSION__', version)
    .replace('__VDOCMD_SW_PRECACHE__', JSON.stringify(precache))
    .replace('__VDOCMD_SW_LAZY__', JSON.stringify(lazy));
  if (/__VDOCMD_SW_/.test(sw)) throw new Error('service worker template: a placeholder was not replaced');
  writeFileSync(join(dist, 'sw.js'), sw);
}
// A page is written to a temporary file and renamed into place, so a reader
// (another build or test reading dist/) never sees a half-written page.
// Windows can refuse the rename briefly while the old file is open.
function writeAtomic(p, text) {
  const tmp = p + '.' + process.pid + '.tmp';
  writeFileSync(tmp, text);
  for (let i = 0; ; i++) {
    try {
      renameSync(tmp, p);
      return;
    } catch (e) {
      if (i >= 50 || !['EPERM', 'EBUSY', 'EACCES'].includes(e.code)) {
        rmSync(tmp, { force: true });
        throw e;
      }
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 20);
    }
  }
}
function readdirSafe(dir) {
  try { return readdirSync(dir).filter((f) => f.endsWith('.js')).sort(); } catch { return []; }
}

// Builds one self-contained page for a single document, the same way the
// sample pages are built: the viewer with the document embedded, plus the
// theme files the document names (read from next to the document).
// `head` is inserted before </head> (used by `vdocmd open --watch`).
// local: also embed the person's local extensions the document names
// (src/local-extensions-node.js), each allowed by its recorded SHA-256.
export async function buildDocumentPage(docPath, { head = '', local = false, localDir = undefined, fonts = [] } = {}) {
  const abs = resolve(docPath);
  const src = readFileSync(abs, 'utf8');
  if (src.includes(MARK)) throw new Error(`${docPath} contains U+E000`);
  let pageHtml = '';
  await buildViewer({
    quiet: true,
    write: false,
    documents: [{ name: 'page.html', path: abs, src, head }],
    fonts,
    capture: (html) => { pageHtml = html; },
  });
  if (local) {
    const { localPageParts } = await import('../src/local-extensions-node.js');
    const parts = localPageParts(src, localDir ? { dir: localDir } : {});
    if (parts) {
      if (!pageHtml.includes('script-src ')) throw new Error('viewer page: CSP script-src not found');
      pageHtml = pageHtml.replace('script-src ', () => 'script-src ' + parts.hashes.map((h) => h + ' ').join('')).replace('</head>', () => parts.head + '\n</head>');
    }
  }
  return pageHtml;
}

const isMain = process.argv[1] && resolve(fileURLToPath(import.meta.url)).toLowerCase() === resolve(process.argv[1]).toLowerCase();
if (isMain) {
  // node scripts/build-viewer.js [--theme FILE] [--extension DIR]
  //   [--exclude-extension NAME] [--enable-extension NAME] [--site-url URL]
  //   [--local-themes on|off] [--local-extensions opt-in|off|on] [--config FILE]
  const args = process.argv.slice(2);
  const o = { themes: [], fonts: [], extensions: [], excludeExtensions: [], enableExtensions: [], siteUrl: null, localThemes: null, localExtensions: null };
  const flags = { '--theme': 'themes', '--font': 'fonts', '--extension': 'extensions', '--exclude-extension': 'excludeExtensions', '--enable-extension': 'enableExtensions' };
  const single = { '--site-url': 'siteUrl', '--local-themes': 'localThemes', '--local-extensions': 'localExtensions' };
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (flags[a] && args[i + 1]) o[flags[a]].push(args[++i]);
    else if (single[a] && args[i + 1]) o[single[a]] = args[++i];
    else if (a === '--config' && args[i + 1]) {
      const file = resolve(args[++i]);
      const c = JSON.parse(readFileSync(file, 'utf8'));
      const rel = (p) => resolve(dirname(file), p);
      for (const t of c.themes || []) o.themes.push(rel(t));
      for (const d of c.extensions || []) o.extensions.push(rel(d));
      for (const n of c.excludeExtensions || []) o.excludeExtensions.push(n);
      for (const n of c.enableExtensions || []) o.enableExtensions.push(n);
      if (c.siteUrl) o.siteUrl = c.siteUrl;
      if (c.allowLocalThemes !== undefined) o.localThemes = c.allowLocalThemes ? 'on' : 'off';
      if (c.allowLocalExtensions !== undefined) o.localExtensions = c.allowLocalExtensions;
    } else {
      console.error('unknown or incomplete option: ' + a);
      process.exit(2);
    }
  }
  buildViewer(o).catch((e) => {
    console.error(e);
    process.exitCode = 1;
  });
}
