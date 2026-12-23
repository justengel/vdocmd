// Browser-safe renderer. Does not import jsdom: the sanitizer is injected.
//   render(src, { sanitize })
//     sanitize: function(html) -> html | a DOMPurify instance | false (skip)
//     default: the sanitizer registered with setDefaultSanitizer() (src/index.js
//     registers a jsdom-backed DOMPurify in Node) or globalThis.DOMPurify.

import MarkdownIt from 'markdown-it';
import footnote from 'markdown-it-footnote';
import vdocmdPlugin, { extensionData } from './plugin.js';
import { mountIcons } from './icons.js';

// markdown-it runs with html:false, so documents cannot write tags; this is the
// second line of defence. Markdown and the vdocmd plugin never emit SVG, MathML,
// templates or frames, so those are refused outright as well.
export const PURIFY_CONFIG = {
  FORBID_TAGS: ['style', 'script', 'iframe', 'frame', 'frameset', 'object', 'embed', 'form', 'input', 'button', 'textarea', 'select', 'link', 'meta', 'base', 'svg', 'math', 'template', 'noscript', 'portal'],
  FORBID_ATTR: ['style', 'srcdoc', 'formaction', 'action'],
  ALLOW_DATA_ATTR: true,
  ALLOW_UNKNOWN_PROTOCOLS: false,
};

// Link and image URLs: only http(s), mailto, tel, in-page (#) and relative.
// markdown-it and DOMPurify already refuse script URLs; this is an explicit
// allow-list on top of them (control characters and whitespace removed first,
// the way browsers read a URL).
const SAFE_URL = /^(?:https?:|mailto:|tel:|#|[^a-z]|[a-z][a-z0-9+.-]*(?:[^a-z0-9+.\-:]|$))/i;
const SAFE_IMG = /^(?:https?:|data:image\/(?:png|gif|jpe?g|webp|avif);|[^a-z]|[a-z][a-z0-9+.-]*(?:[^a-z0-9+.\-:]|$))/i;
export function safeUrl(value, image = false) {
  const v = String(value ?? '').replace(/[\u0000-\u0020\u007f-\u00a0\u1680\u180e\u2000-\u2029\u205f\u3000\ufeff]/g, '');
  return (image ? SAFE_IMG : SAFE_URL).test(v);
}

const hooked = new WeakSet();
function addHooks(purify) {
  if (hooked.has(purify) || typeof purify.addHook !== 'function') return;
  hooked.add(purify);
  purify.addHook('afterSanitizeAttributes', (node) => {
    for (const name of ['href', 'xlink:href', 'src']) {
      if (node.hasAttribute && node.hasAttribute(name) && !safeUrl(node.getAttribute(name), name === 'src')) node.removeAttribute(name);
    }
    // a link that opens elsewhere never gets a handle on this page
    if (node.hasAttribute && node.hasAttribute('target')) node.setAttribute('rel', 'noopener noreferrer');
  });
}

export function makeSanitizer(purify) {
  addHooks(purify);
  return (html) => purify.sanitize(html, PURIFY_CONFIG);
}

let defaultSanitizer = null;
export function setDefaultSanitizer(fn) {
  defaultSanitizer = fn && typeof fn.sanitize === 'function' ? makeSanitizer(fn) : fn;
}

export function createMarkdown() {
  return new MarkdownIt({ html: false, linkify: true, typographer: false }).use(footnote).use(vdocmdPlugin);
}

let md = null;

function resolveSanitizer(s) {
  if (s === false) return (h) => h;
  if (typeof s === 'function') return s;
  if (s && typeof s.sanitize === 'function') return makeSanitizer(s);
  if (defaultSanitizer) return defaultSanitizer;
  const g = globalThis.DOMPurify || (globalThis.window && globalThis.window.DOMPurify);
  if (g && typeof g.sanitize === 'function') return makeSanitizer(g);
  throw new Error('vdocmd render: no sanitizer available (pass {sanitize} or import src/index.js in Node)');
}

// opts.themes: resolver(ref) -> parsed NAME.theme.json | null (or an object
//   map of ref -> JSON). The CLI resolves files next to the document; the
//   viewer resolves embedded, stored and same-origin themes (§9.3).
// opts.theme: a theme reference that overrides the document's `theme:`.
// opts.sourceMap: add data-vd-src="START-END" (1-based, inclusive source
//   lines) to ::: blocks, their children and top-level Markdown chunks, and
//   data-vd-section to top-level headings. Off by default, so CLI output and
//   golden HTML are unchanged; the viewer turns it on for its source toggles.
// Returns { html, warnings, theme, themes, css, print }: theme is the document's theme
// reference, themes the resolved references ({ ref, id, origin, classes }),
// css the compiled CSS of the file themes used (validated tokens only),
// print the resolved print: front matter (defaults when omitted).
export function render(src, opts = {}) {
  if (!md) md = createMarkdown();
  const sanitize = resolveSanitizer(opts.sanitize);
  const env = { vdocmdOptions: { themes: opts.themes, theme: opts.theme, sourceMap: !!opts.sourceMap, extensions: opts.extensions } };
  const tokens = md.parse(String(src ?? ''), env);
  const raw = md.renderer.render(tokens, md.options, env);
  const sc = env.vdocmd;
  return {
    html: mountIcons(sanitize(raw)),
    warnings: sc ? sc.warnings : [],
    theme: sc ? sc.theme : null,
    themes: sc ? sc.themes.map((r) => ({ ref: r.ref, id: r.id, origin: r.origin, classes: r.theme ? Object.keys(r.theme.classes) : [] })) : [],
    css: sc ? sc.themeCss : '',
    print: sc && sc.frontMatter && sc.frontMatter.print ? sc.frontMatter.print : { size: 'letter', orientation: 'portrait', margins: 'normal', pageNumbers: false, theme: 'keep' },
    allowUnsafe: !!(sc && sc.frontMatter && sc.frontMatter.allowUnsafe),
    extensions: sc ? extensionBlocks(tokens, env, sanitize) : [],
  };
}

// Plain data for each ready extension block, in document order. Only the body
// parts the extension's manifest asks for are included (SPEC §14.4). Values
// are strings, numbers and booleans only; markdown is sanitized HTML.
function extensionBlocks(tokens, env, sanitize) {
  const out = [];
  for (const d of extensionData(tokens)) {
    const x = d.block.extInfo;
    if (!x || x.state !== 'ready') continue;
    const want = new Set(x.manifest.body);
    const block = { id: x.id, name: d.block.name, line: d.block.line + 1, props: { ...x.props } };
    if (want.has('title')) block.title = x.title;
    if (want.has('table')) block.table = d.table;
    if (want.has('list')) block.list = d.list;
    if (want.has('children')) block.children = x.children;
    if (want.has('markdown')) block.markdown = sanitize(md.renderer.render(tokens.slice(d.start, d.end), md.options, env));
    out.push(block);
  }
  return out;
}
