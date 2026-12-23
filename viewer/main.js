// vdocmd single-file viewer (browser entry, bundled by scripts/build-viewer.js).
//
// Load order: ?src= (fetch; see src/src-param.js) > embedded
// <script type="text/vdocmd" id="vdocmd-src"> > drag-and-drop / Open file. Documents are rendered with markdown-it
// (html:false) + the vdocmd plugin and passed through DOMPurify; everything
// interactive below is added by this script AFTER sanitising, so a document can
// never inject scripts, styles or controls of its own.

import DOMPurify from 'dompurify';
import { render, makeSanitizer } from '../src/render.js';
import { resolveThemeRef, validateTheme, compileThemeCss, themeIdOf, builtinThemeName, checkThemeImport, BUILTIN_THEME_JSON } from '../src/themes.js';
import { classifySrc, shareLink } from '../src/src-param.js';
import { safeUrl } from '../src/render.js';
import { SITE_URL } from '../src/site.js';
import { pageExtensions, pageSettings, mountExtensions, refreshExtensionTheme, installSupported, installedExtensions, checkInstall, installExtension, setInstalledEnabled, removeInstalled } from './extensions.js';
import { describeFormat, describeMarkdown } from '../src/describe.js';
import { initPwa, siblingReferences } from './pwa.js';
import { initAutoHideToolbar } from './toolbar.js';
import { BUILTIN_THEMES } from '../src/themes.js';
import { defaultPrint, pageCss, PRINT_THEMES } from '../src/print.js';

// Operator settings fixed in the page's <head> by the build (§8 of the V2
// proposal): a document or a URL can't change them.
const SETTINGS = pageSettings();
// The editor page (viewer/edit.html, hosted /edit/): the editor owns Open and
// drag and drop, and hears about every document shown (vdocmd:shown).
const EDITOR = !!(document.body && document.body.hasAttribute('data-vd-editor'));

const LS_THEME = 'vdocmd:theme';
const LS_LIGHT_THEME = 'vdocmd:light-theme'; // last light theme, restored when leaving dark
const LS_MODE = 'vdocmd:mode'; // auto | light | dark
const LS_DENSITY = 'vdocmd:density'; // compact | comfortable | spacious
const LS_FONT = 'vdocmd:font-size'; // small | medium | large
const LS_FILE_THEMES = 'vdocmd:themes';
const LS_SOURCE = 'vdocmd:source-toggles';
const LS_PRINT_THEME = 'vdocmd:print-theme'; // keep | light; unset = follow the document
const LS_PRINT_ORIENT = 'vdocmd:print-orient'; // auto | portrait | landscape
const LS_REMOTE_ALWAYS = 'vdocmd:remote-always'; // '1' when Always allow remote resources is on
const LS_REMOTE_OK = 'vdocmd:remote-ok'; // remembered per-document URL approvals
const BARE_THEME_RE = /^[a-z0-9][\w-]*$/;

const sanitize = makeSanitizer(DOMPurify);
const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

let uid = 0;
const nextId = (p) => `vd-${p}-${++uid}`;

const state = {
  src: '',
  name: '',
  docTheme: null,
  warnings: [],
  notes: [],
  srcUrl: null,
  // where the shown document came from: { kind: 'embedded' | 'src' | 'external'
  // | 'file' | 'guide', info, bases } (bases: external documents only, for
  // relative images and links). Kept across re-renders of the same document.
  context: { kind: null },
  // token themes from files (§9.2, §9.3): key (bare name or ./path) -> JSON.
  // Sources: embedded in the page by the build, added with "Add theme" or by
  // dropping NAME.theme.json (stored in this browser), or fetched next to a
  // ?src= document on the same origin.
  fileThemes: new Map(),
  // names in fileThemes that came from this browser's storage (imported)
  storedThemeNames: new Set(),
  docCss: '',
  docPrint: defaultPrint(),
  unsafeAll: false,
  unsafeUrls: new Set(),
  unsafeDoc: null,
  safetyIgnored: false,
  safetyItems: [],
};

// ---------------------------------------------------------------------------
// storage (localStorage can throw on file:// in some browsers / privacy modes)

// In-memory fallback so the toolbar still works for this session when storage
// is unavailable.
const memStore = new Map();
function lsGet(k) {
  try {
    const v = window.localStorage.getItem(k);
    if (v !== null) return v;
  } catch {
    /* fall through */
  }
  return memStore.has(k) ? memStore.get(k) : null;
}
function lsSet(k, v) {
  if (v === null) memStore.delete(k);
  else memStore.set(k, v);
  try {
    if (v === null) window.localStorage.removeItem(k);
    else window.localStorage.setItem(k, v);
  } catch {
    /* ignore */
  }
}

// A theme name the toolbar or the cascade can use: a built-in theme, or a
// stored/embedded theme file by its bare name.
export function resolveTheme(name) {
  if (!name) return null;
  const n = String(name).toLowerCase();
  const b = builtinThemeName(n);
  if (state.fileThemes.has(n) && BARE_THEME_RE.test(n)) return n;
  return b;
}

// resolver for render(): `theme: brand` -> brand.theme.json; a ./path also
// matches a stored theme of the same base name, since a single-file viewer
// has no folder to look in.
export function themeResolver(ref) {
  const r = String(ref);
  if (state.fileThemes.has(r)) return state.fileThemes.get(r);
  if (r.startsWith('./')) {
    const base = r.split('/').pop().toLowerCase();
    if (state.fileThemes.has(base)) return state.fileThemes.get(base);
  }
  return null;
}

function themeIdFor(ref) {
  if (!ref) return null;
  const r = resolveThemeRef(BARE_THEME_RE.test(String(ref).toLowerCase()) ? String(ref).toLowerCase() : ref, themeResolver);
  return r.origin === 'missing' ? null : r.id;
}

function loadEmbeddedThemes() {
  for (const el of $$('script[type="application/json"][data-vd-theme-ref]')) {
    try {
      state.fileThemes.set(el.getAttribute('data-vd-theme-ref'), JSON.parse(unescapeEmbedded(el.textContent)));
    } catch {
      /* a broken embedded theme is ignored; the document reports W217 */
    }
  }
}

function storedThemes() {
  if (!SETTINGS.allowLocalThemes) return {};
  try {
    const o = JSON.parse(lsGet(LS_FILE_THEMES) || '{}');
    return o && typeof o === 'object' ? o : {};
  } catch {
    return {};
  }
}

// Imported themes (Settings > Import theme) live in this browser; built-in
// names are never stored or used from storage.
function loadStoredThemes() {
  for (const [k, v] of Object.entries(storedThemes())) {
    if (BARE_THEME_RE.test(k) && !builtinThemeName(k) && !state.fileThemes.has(k)) {
      state.fileThemes.set(k, v);
      state.storedThemeNames.add(k);
    }
  }
}

// Compiled CSS of every known theme file plus the document's own references.
// Only validated token values reach CSS (src/themes.js); no theme supplies raw CSS.
function refreshThemeCss() {
  let el = document.getElementById('vd-file-themes');
  if (!el) {
    el = document.createElement('style');
    el.id = 'vd-file-themes';
    document.head.append(el);
  }
  let css = '';
  for (const [k, json] of Object.entries(BUILTIN_THEME_JSON)) css += compileThemeCss(k, validateTheme(json));
  for (const [k, json] of state.fileThemes) {
    const id = themeIdOf(k);
    if (id && BARE_THEME_RE.test(k)) css += compileThemeCss(id, validateTheme(json));
  }
  el.textContent = css + state.docCss;
}

function refreshThemeOptions() {
  const sel = $('#vd-theme');
  if (!sel) return;
  for (const o of $$('option[data-vd-file]', sel)) if (!state.fileThemes.has(o.value)) o.remove();
  const have = new Set($$('option', sel).map((o) => o.value));
  for (const k of [...state.fileThemes.keys()].sort()) {
    if (!BARE_THEME_RE.test(k) || have.has(k) || builtinThemeName(k) === k) continue;
    const o = document.createElement('option');
    o.value = k;
    o.setAttribute('data-vd-file', '');
    o.textContent = `${k} (file)`;
    sel.append(o);
  }
  sel.value = userTheme() || '';
  refreshThemeList();
}

// Settings: the imported themes, each with a Remove button.
function refreshThemeList() {
  const ul = $('#vd-theme-list');
  if (!ul) return;
  ul.replaceChildren();
  for (const name of [...state.storedThemeNames].sort()) {
    const li = document.createElement('li');
    const label = document.createElement('span');
    label.className = 'vd-set-name';
    label.textContent = name;
    const rm = document.createElement('button');
    rm.type = 'button';
    rm.className = 'vd-btn vd-mini-btn';
    rm.textContent = 'Remove';
    rm.setAttribute('aria-label', `Remove theme ${name}`);
    rm.addEventListener('click', () => removeThemeFile(name));
    li.append(label, rm);
    ul.append(li);
  }
  ul.hidden = !ul.children.length;
}

function themesChanged() {
  refreshThemeOptions();
  if (state.src) showDocument(state.src, state.name);
  else {
    refreshThemeCss();
    applyTheme();
  }
}

// Import NAME.theme.json files (Settings > Import theme, or dropped): checked
// with the same theme validator as every theme file (checkThemeImport refuses
// any file validateTheme had to ignore something in, and built-in names),
// then stored in this browser, so every document that names NAME uses them.
export async function addThemeFiles(files) {
  const added = [];
  if (!SETTINGS.allowLocalThemes) {
    if (files.length) showMessage(document.createTextNode('This viewer doesn’t allow local theme files.'));
    return added;
  }
  const stored = storedThemes();
  const problems = [];
  for (const f of files) {
    let t;
    try {
      t = checkThemeImport(f.name, await f.text());
    } catch (e) {
      problems.push(`“${f.name}” was not imported: ${e.message}.`);
      continue;
    }
    state.fileThemes.set(t.name, t.json);
    state.storedThemeNames.add(t.name);
    stored[t.name] = t.json;
    added.push(t.name);
  }
  showMessage(problems.length ? document.createTextNode(problems.join(' ')) : null);
  if (added.length) {
    lsSet(LS_FILE_THEMES, JSON.stringify(stored));
    themesChanged();
  }
  return added;
}

export function removeThemeFile(name) {
  const stored = storedThemes();
  if (!state.storedThemeNames.has(name)) return false;
  delete stored[name];
  lsSet(LS_FILE_THEMES, Object.keys(stored).length ? JSON.stringify(stored) : null);
  state.storedThemeNames.delete(name);
  state.fileThemes.delete(name);
  // an embedded theme of the same name (from the page's build) comes back
  loadEmbeddedThemes();
  if (lsGet(LS_THEME) === name && !state.fileThemes.has(name)) lsSet(LS_THEME, null);
  if (lsGet(LS_LIGHT_THEME) === name && !state.fileThemes.has(name)) lsSet(LS_LIGHT_THEME, null);
  themesChanged();
  return true;
}

// ?src= over http(s): look for missing theme files next to the document, on
// the same origin and inside the document's folder. Nothing is fetched
// cross-origin, and pages opened from disk (file://) cannot fetch at all.
async function fetchMissingThemes(res) {
  if (!state.srcUrl) return false;
  let base;
  try {
    base = new URL(state.srcUrl, window.location.href);
  } catch {
    return false;
  }
  if (!/^https?:$/.test(base.protocol) || base.origin !== window.location.origin) return false;
  const folder = base.pathname.replace(/[^/]*$/, '');
  let got = false;
  for (const r of res.themes || []) {
    if (r.origin !== 'missing' || state.fileThemes.has(r.ref)) continue;
    const rel = r.ref.startsWith('./') ? r.ref : `./${r.ref}`;
    const url = new URL(`${rel}.theme.json`, base);
    if (url.origin !== base.origin || !url.pathname.startsWith(folder)) continue;
    try {
      const resp = await fetch(url.href);
      if (!resp.ok) continue;
      state.fileThemes.set(r.ref, await resp.json());
      got = true;
    } catch {
      /* missing or invalid: the document keeps W217 and the default theme */
    }
  }
  return got;
}

// ---------------------------------------------------------------------------
// embedded-source escaping (mirrors scripts/build-viewer.js)

const ESC_MARK = '';
export function unescapeEmbedded(s) {
  return String(s).replace(new RegExp(`<${ESC_MARK}(/script|!--)`, 'gi'), '<$1');
}

// ---------------------------------------------------------------------------
// theme cascade: a theme the reader picked in Settings wins and is remembered;
// otherwise the document's theme, otherwise built-in clean. Then the
// appearance mode (Auto / Light / Dark) is applied on top, and the contrast floor.

function userTheme() {
  return resolveTheme(lsGet(LS_THEME));
}

export function cascade({ user, doc }) {
  if (user) return { theme: user, source: 'your choice' };
  if (doc) return { theme: doc, source: 'document' };
  return { theme: 'clean', source: 'built-in' };
}

const MODES = ['auto', 'light', 'dark'];
function currentMode() {
  const m = lsGet(LS_MODE);
  return MODES.includes(m) ? m : 'auto';
}
function systemDark() {
  try { return !!(window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches); } catch { return false; }
}
function isDarkTheme(id) {
  if (id === 'dark') return true;
  const t = state.fileThemes.get(id);
  if (!t || typeof t !== 'object') return false;
  if (t.dark === true || t.dark === 'true') return true;
  const bg = parseColor(t.bg);
  return !!bg && lum(bg) < 0.5;
}

// Returns the theme to show for a base theme under a mode.
export function applyMode(base, mode, prefersDark) {
  if (mode === 'dark') return isDarkTheme(base) ? base : 'dark';
  if (mode === 'light') {
    if (!isDarkTheme(base)) return base;
    const last = resolveTheme(lsGet(LS_LIGHT_THEME));
    return last && !isDarkTheme(last) ? last : 'clean';
  }
  if (prefersDark) return isDarkTheme(base) ? base : 'dark';
  return base;
}

// Resolved light/dark scheme. native: the active theme's own scheme when a
// theme was picked (by the reader or the document), else null.
export function themeScheme(mode, native, prefersDark) {
  if (mode === 'light' || mode === 'dark') return mode;
  if (native) return native;
  return prefersDark ? 'dark' : 'light';
}

const cap = (s) => String(s).charAt(0).toUpperCase() + String(s).slice(1);
// Plain-words status for the Settings menu, e.g.
// "Theme: Clean (you picked) · Light (the theme's own)".
export function themeStatus({ theme, source, mode, scheme, picked }) {
  const who = source === 'your choice' ? 'you picked' : source === 'document' && picked ? 'from the document' : 'default';
  const how = mode !== 'auto' ? 'you picked' : picked ? "the theme's own" : 'from your system';
  return `Theme: ${cap(theme)} (${who}) · ${cap(scheme)} (${how})`;
}

function applyTheme() {
  const html = document.documentElement;
  const chosen = userTheme();
  const { theme: base, source } = cascade({ user: chosen, doc: state.docTheme });
  const mode = currentMode();
  // The theme always applies. Appearance only picks which of the theme's two
  // variants (light or dark) is shown; Auto follows the system.
  const theme = base;
  // Auto shows the active theme as it was designed: a theme the reader or the
  // document picked uses its own scheme (clean = light, dark = dark). Only when
  // no theme is picked anywhere does Auto follow the system. Light and Dark
  // force that variant of the active theme.
  const picked = !!chosen || !!state.docPicked;
  const scheme = themeScheme(mode, picked ? (isDarkTheme(base) ? 'dark' : 'light') : null, systemDark());
  html.setAttribute('data-vd-scheme', scheme);
  html.setAttribute('data-vd-theme', theme);
  html.setAttribute('data-vd-mode', mode);
  const note = $('#vd-theme-note');
  if (note) note.textContent = themeStatus({ theme, source, mode, scheme, picked });
  // A reader choice or an explicit Light/Dark mode also applies inside sections
  // that name their own theme, so the whole page follows the reader.
  // Sections that name a theme keep it in Light, Dark and Auto. Only a theme the
  // reader picked in Settings replaces section themes across the whole page.
  const overrideSections = !!chosen;
  for (const sec of $$('#vd-doc .vd-section')) {
    const t = themeIdFor(sec.getAttribute('data-theme'));
    if (t && !overrideSections) sec.setAttribute('data-vd-theme', t);
    else sec.removeAttribute('data-vd-theme');
  }
  enforceContrast(html);
  for (const sec of $$('#vd-doc [data-vd-theme]')) enforceContrast(sec);
  rerenderMermaid();
  refreshExtensionTheme(document.documentElement.getAttribute('data-vd-scheme'));
}

// ---- contrast floor (WCAG AA 4.5:1 for text tokens against the background) --

function parseColor(s) {
  s = String(s || '').trim();
  let m = /^#([0-9a-f]{3})$/i.exec(s);
  if (m) return m[1].split('').map((c) => parseInt(c + c, 16));
  m = /^#([0-9a-f]{6})$/i.exec(s);
  if (m) return [0, 2, 4].map((i) => parseInt(m[1].slice(i, i + 2), 16));
  m = /^rgba?\(\s*(\d+)[\s,]+(\d+)[\s,]+(\d+)/i.exec(s);
  if (m) return [+m[1], +m[2], +m[3]];
  return null;
}
function lum([r, g, b]) {
  const f = (v) => {
    v /= 255;
    return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
}
export function contrast(a, b) {
  const la = lum(a);
  const lb = lum(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}
const hex = (c) => '#' + c.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('');

const FLOOR_TOKENS = ['--vd-text', '--vd-muted', '--vd-accent'];

function enforceContrast(el) {
  try {
    for (const t of FLOOR_TOKENS) el.style.removeProperty(t);
    const cs = getComputedStyle(el);
    const bg = parseColor(cs.getPropertyValue('--vd-bg'));
    const surface = parseColor(cs.getPropertyValue('--vd-surface')) || bg;
    if (!bg) return;
    const darkBg = lum(bg) < 0.5;
    const target = darkBg ? [255, 255, 255] : [0, 0, 0];
    for (const t of FLOOR_TOKENS) {
      let c = parseColor(cs.getPropertyValue(t));
      if (!c) continue;
      let changed = false;
      for (let k = 0; k < 10 && Math.min(contrast(c, bg), contrast(c, surface)) < 4.5; k++) {
        c = c.map((v, i) => v + (target[i] - v) * 0.25);
        changed = true;
      }
      if (changed) el.style.setProperty(t, hex(c));
    }
  } catch {
    /* getComputedStyle may not resolve custom properties (e.g. jsdom) */
  }
}

// ---------------------------------------------------------------------------
// popover shared by tooltips and footnote previews

let pop = null;
let popOwner = null;
let popPinned = false;

function popover() {
  if (!pop) {
    pop = document.createElement('div');
    pop.id = 'vd-pop';
    pop.className = 'vd-pop';
    pop.setAttribute('role', 'tooltip');
    pop.hidden = true;
    document.body.appendChild(pop);
  }
  return pop;
}

function showPop(owner, content, pinned = false) {
  const p = popover();
  p.replaceChildren(content);
  p.hidden = false;
  popOwner = owner;
  popPinned = pinned;
  owner.setAttribute('aria-describedby', p.id);
  const r = owner.getBoundingClientRect();
  const sx = window.scrollX || 0;
  const sy = window.scrollY || 0;
  const vw = document.documentElement.clientWidth || window.innerWidth || 800;
  const w = Math.min(320, vw - 24);
  p.style.maxWidth = w + 'px';
  let left = r.left + sx + r.width / 2 - w / 2;
  left = Math.max(sx + 12, Math.min(left, sx + vw - w - 12));
  p.style.left = left + 'px';
  const ph = p.offsetHeight || 0;
  const below = r.bottom + sy + 8;
  const above = r.top + sy - ph - 8;
  p.style.top = (r.top - ph - 8 > 0 && r.bottom + ph + 8 > (window.innerHeight || 0) ? above : below) + 'px';
}

function hidePop(force = false) {
  if (!pop || pop.hidden) return;
  if (popPinned && !force) return;
  pop.hidden = true;
  if (popOwner) popOwner.removeAttribute('aria-describedby');
  popOwner = null;
  popPinned = false;
}

let lastPointer = 'mouse';
document.addEventListener('pointerdown', (e) => {
  lastPointer = e.pointerType || 'mouse';
  if (pop && !pop.hidden && !pop.contains(e.target) && popOwner && !popOwner.contains(e.target)) hidePop(true);
}, true);
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    if (pop && !pop.hidden) {
      const o = popOwner;
      const focusInPop = pop.contains(document.activeElement);
      hidePop(true);
      if (focusInPop && o && typeof o.focus === 'function') o.focus();
    } else closeLint();
  }
});

function tipContent(text) {
  const d = document.createElement('div');
  d.textContent = text;
  return d;
}

function enhanceTooltips(root) {
  for (const el of $$('.vd-tip', root)) {
    const text = el.getAttribute('data-tip') || '';
    el.setAttribute('role', 'button');
    el.setAttribute('aria-label', `${el.textContent}: ${text}`);
    el.addEventListener('mouseenter', () => showPop(el, tipContent(text)));
    el.addEventListener('mouseleave', () => hidePop());
    el.addEventListener('focus', () => showPop(el, tipContent(text)));
    el.addEventListener('blur', () => hidePop(true));
    el.addEventListener('click', (e) => {
      e.preventDefault();
      if (popOwner === el && popPinned) hidePop(true);
      else showPop(el, tipContent(text), true);
    });
    el.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        showPop(el, tipContent(text), true);
      }
    });
  }
}

// ---------------------------------------------------------------------------
// footnotes: superscript number, hover/focus/tap preview, jump + back

function flash(el) {
  el.classList.remove('vd-flash');
  void el.offsetWidth;
  el.classList.add('vd-flash');
}

function enhanceFootnotes(root) {
  for (const a of $$('sup.footnote-ref > a', root)) {
    a.textContent = a.textContent.replace(/^\[(.+)\]$/, '$1');
    const id = (a.getAttribute('href') || '').slice(1);
    const note = id && Array.from(root.querySelectorAll('[id]')).find((el) => el.id === id);
    if (!note) continue;
    a.setAttribute('aria-label', `Footnote ${a.textContent}`);
    const preview = () => {
      const c = document.createElement('div');
      c.className = 'vd-fn-preview';
      const clone = note.cloneNode(true);
      for (const b of $$('.footnote-backref', clone)) b.remove();
      clone.removeAttribute('id');
      for (const x of $$('[id]', clone)) x.removeAttribute('id');
      c.append(...clone.childNodes);
      const jump = document.createElement('a');
      jump.href = '#' + id;
      jump.className = 'vd-fn-jump';
      jump.textContent = 'Jump to note ↓';
      jump.addEventListener('click', (e) => {
        e.preventDefault();
        hidePop(true);
        goTo(note);
      });
      c.append(jump);
      return c;
    };
    a.addEventListener('mouseenter', () => showPop(a, preview()));
    a.addEventListener('mouseleave', () => hidePop());
    a.addEventListener('focus', () => showPop(a, preview()));
    a.addEventListener('click', (e) => {
      if (lastPointer === 'touch' && !(popOwner === a && !pop.hidden)) {
        e.preventDefault();
        showPop(a, preview(), true);
        return;
      }
      e.preventDefault();
      hidePop(true);
      goTo(note);
    });
  }
  for (const b of $$('a.footnote-backref', root)) {
    b.setAttribute('aria-label', 'Back to text');
    b.addEventListener('click', (e) => {
      const want = (b.getAttribute('href') || '').slice(1);
      const t = Array.from(root.querySelectorAll('[id]')).find((el) => el.id === want);
      if (!t) return;
      e.preventDefault();
      goTo(t);
    });
  }
}

function goTo(el) {
  if (el.scrollIntoView) el.scrollIntoView({ behavior: 'smooth', block: 'center' });
  if (!el.hasAttribute('tabindex')) el.setAttribute('tabindex', '-1');
  el.focus({ preventScroll: true });
  flash(el);
}

// ---------------------------------------------------------------------------
// child blocks: cards, tabs, compare, board

function wrapItems(block) {
  const kids = $$(':scope > .vd-child', block);
  if (!kids.length) return null;
  const wrap = document.createElement('div');
  wrap.className = 'vd-items';
  kids[0].before(wrap);
  wrap.append(...kids);
  return { wrap, kids };
}

function enhanceTabbed(block, kids, accordion = true) {
  // tab strip (tabs always; compare uses it only on narrow + mobile=tabs)
  const list = document.createElement('div');
  list.className = 'vd-tablist';
  list.setAttribute('role', 'tablist');
  const label = $(':scope > .vd-title', block);
  if (label) {
    if (!label.id) label.id = nextId('title');
    list.setAttribute('aria-labelledby', label.id);
  }
  const tabs = kids.map((kid, i) => {
    const tab = document.createElement('button');
    tab.type = 'button';
    tab.className = 'vd-tab';
    tab.setAttribute('role', 'tab');
    tab.id = nextId('tab');
    const panelId = (kid.id = kid.id || nextId('panel'));
    tab.setAttribute('aria-controls', panelId);
    const lab = $(':scope > .vd-label', kid);
    // copy the (already sanitised) label nodes; never re-parse HTML
    if (lab) tab.replaceChildren(...Array.from(lab.childNodes, (c) => c.cloneNode(true)));
    else tab.textContent = `Tab ${i + 1}`;
    for (const x of $$('[tabindex],a', tab)) {
      x.removeAttribute('tabindex');
      if (x.tagName === 'A') x.replaceWith(...x.childNodes);
    }
    kid.setAttribute('role', 'tabpanel');
    kid.setAttribute('aria-labelledby', tab.id);
    // accordion header (shown by CSS on narrow containers)
    if (lab && accordion) {
      lab.setAttribute('role', 'button');
      lab.setAttribute('tabindex', '0');
      lab.classList.add('vd-acc-head');
      const toggle = () => {
        const open = !kid.classList.contains('is-open');
        kid.classList.toggle('is-open', open);
        lab.setAttribute('aria-expanded', String(open));
        if (open) select(i, false);
      };
      lab.addEventListener('click', toggle);
      lab.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          toggle();
        }
      });
    }
    tab.addEventListener('click', () => select(i, true));
    list.append(tab);
    return tab;
  });
  function select(i, focus) {
    tabs.forEach((t, k) => {
      const on = k === i;
      t.setAttribute('aria-selected', String(on));
      t.tabIndex = on ? 0 : -1;
      kids[k].classList.toggle('is-active', on);
    });
    if (focus) tabs[i].focus();
  }
  list.addEventListener('keydown', (e) => {
    const cur = tabs.indexOf(document.activeElement);
    if (cur < 0) return;
    let n = null;
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') n = (cur + 1) % tabs.length;
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') n = (cur - 1 + tabs.length) % tabs.length;
    else if (e.key === 'Home') n = 0;
    else if (e.key === 'End') n = tabs.length - 1;
    if (n !== null) {
      e.preventDefault();
      select(n, true);
    }
  });
  kids.forEach((k, i) => {
    k.classList.toggle('is-open', i === 0);
    const lab = $(':scope > .vd-label', k);
    if (lab && accordion) lab.setAttribute('aria-expanded', String(i === 0));
  });
  select(0, false);
  block.querySelector(':scope > .vd-items').before(list);
}

function enhanceChildBlocks(root) {
  for (const block of $$('.vd-cards, .vd-tabs, .vd-compare, .vd-board', root)) {
    const r = wrapItems(block);
    if (!r) continue;
    if (block.classList.contains('vd-tabs')) enhanceTabbed(block, r.kids);
    else if (block.classList.contains('vd-compare') && block.getAttribute('data-mobile') === 'tabs') enhanceTabbed(block, r.kids, false);
    // scrollable strips need keyboard focus (board; cards mobile=carousel|scroll)
    const strip = ['carousel', 'scroll'].includes(block.getAttribute('data-mobile'));
    if (block.classList.contains('vd-board') || (block.classList.contains('vd-cards') && strip)) {
      r.wrap.setAttribute('tabindex', '0');
      r.wrap.setAttribute('role', 'region');
      r.wrap.setAttribute('aria-label', 'Scrollable ' + (block.classList.contains('vd-board') ? 'board' : 'cards'));
    }
  }
  // metrics mobile=scroll: the tile row scrolls sideways on phones
  for (const grid of $$('.vd-metrics[data-mobile="scroll"] > .vd-metric-grid', root)) {
    grid.setAttribute('tabindex', '0');
    grid.setAttribute('role', 'region');
    grid.setAttribute('aria-label', 'Scrollable metrics');
  }
}

// ---------------------------------------------------------------------------
// tree: collapsible nodes + expand/collapse all

function enhanceTrees(root) {
  for (const tree of $$('.vd-tree', root)) {
    const body = $(':scope > .vd-body', tree);
    if (!body) continue;
    const nodes = $$('li', body).filter((li) => $(':scope > ul, :scope > ol', li));
    if (!nodes.length) continue;
    const startCollapsed = tree.getAttribute('data-collapse') === 'true';
    const setNode = (li, open) => {
      li.classList.toggle('is-collapsed', !open);
      const b = $(':scope > .vd-twisty', li);
      if (b) b.setAttribute('aria-expanded', String(open));
    };
    for (const li of nodes) {
      li.classList.add('vd-has-kids');
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'vd-twisty';
      const sub = $(':scope > ul, :scope > ol', li);
      sub.id = sub.id || nextId('tree');
      b.setAttribute('aria-controls', sub.id);
      const labelText = (li.firstChild && li.firstChild.textContent ? li.firstChild.textContent : li.textContent).trim().split('\n')[0];
      b.setAttribute('aria-label', `Toggle ${labelText}`);
      b.addEventListener('click', () => setNode(li, li.classList.contains('is-collapsed')));
      li.prepend(b);
      setNode(li, !startCollapsed);
    }
    const bar = document.createElement('div');
    bar.className = 'vd-tree-tools';
    for (const [txt, open] of [
      ['Expand all', true],
      ['Collapse all', false],
    ]) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'vd-mini';
      b.textContent = txt;
      b.addEventListener('click', () => nodes.forEach((li) => setNode(li, open)));
      bar.append(b);
    }
    body.before(bar);
  }
}

// ---------------------------------------------------------------------------
// filter tables

const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });
const NUM_RE = /^[-+]?[$€£¥]?\d[\d,]*(\.\d+)?\s*%?$/;
const toNum = (s) => parseFloat(String(s).replace(/[^\d.+-]/g, ''));
const cellText = (td) => (td ? td.textContent.replace(/\s+/g, ' ').trim() : '');

export function compareValues(a, b) {
  if (a === b) return 0;
  if (a === '') return 1;
  if (b === '') return -1;
  if (NUM_RE.test(a) && NUM_RE.test(b)) return toNum(a) - toNum(b);
  return collator.compare(a, b);
}

// Filter tables (§10.1): search over the visible columns, one dropdown per
// filter= column (a preset starts selected and can be cleared), sortable
// headers, hide= columns behind a reveal toggle, limit= with "Show all M".
// Rows are never permanently hidden: whenever a filter or search exists the
// toolbar shows "N of M · Clear".
const PRESET = '\u0000preset';

function parsePreset(block) {
  try {
    const p = JSON.parse(block.getAttribute('data-filter-preset') || '{}');
    return p && typeof p === 'object' ? p : {};
  } catch {
    return {};
  }
}

function enhanceTables(root) {
  for (const block of $$('.vd-table', root)) {
    const table = $('table', block);
    if (!table || !table.tHead || !table.tBodies[0]) continue;
    const body = table.tBodies[0];
    const heads = Array.from(table.tHead.rows[0].cells);
    const names = heads.map(cellText);
    const findCol = (n) => names.findIndex((h) => h.toLowerCase() === String(n).trim().toLowerCase());
    const list = (attr) =>
      (block.getAttribute(attr) || '')
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
    const hidden = new Set(list('data-hide').map(findCol).filter((i) => i >= 0));
    const filterCols = [...new Set(list('data-filter').map(findCol).filter((i) => i >= 0))];
    const presets = new Map();
    for (const [col, vals] of Object.entries(parsePreset(block))) {
      const c = findCol(col);
      if (c >= 0 && Array.isArray(vals) && vals.length) presets.set(c, new Set(vals.map(String)));
    }
    const hasSearch = block.getAttribute('data-search') === 'true';
    const limit = parseInt(block.getAttribute('data-limit') || '', 10) || 0;
    const rows = Array.from(body.rows);
    const total = rows.length;

    // labels for the stacked-card mobile layout; hidden-column marks
    for (const r of rows) {
      Array.from(r.cells).forEach((td, i) => {
        td.setAttribute('data-label', names[i] || '');
        if (hidden.has(i)) td.classList.add('vd-col-hidden');
      });
    }
    heads.forEach((th, i) => hidden.has(i) && th.classList.add('vd-col-hidden'));

    // scroll wrapper
    const scroller = document.createElement('div');
    scroller.className = 'vd-table-scroll';
    scroller.setAttribute('tabindex', '0');
    scroller.setAttribute('role', 'region');
    scroller.setAttribute('aria-label', ($(':scope > .vd-title', block) || {}).textContent || 'Table');
    table.before(scroller);
    scroller.append(table);

    // filters: column -> Set of accepted values (a preset may hold several)
    const st = { q: '', filters: new Map(presets), sortCol: -1, sortDir: null, revealed: false, all: false };
    const initialSort = block.getAttribute('data-sort');
    if (initialSort) {
      const c = findCol(initialSort);
      if (c >= 0) {
        st.sortCol = c;
        st.sortDir = block.getAttribute('data-sort-dir') === 'desc' ? 'desc' : 'asc';
      }
    }

    let countEl = null;
    let searchEl = null;
    const selects = [];
    const bar = document.createElement('div');
    bar.className = 'vd-table-tools';
    bar.setAttribute('role', 'group');
    bar.setAttribute('aria-label', 'Table filters');
    if (hasSearch) {
      searchEl = document.createElement('input');
      searchEl.type = 'search';
      searchEl.className = 'vd-search';
      searchEl.placeholder = 'Search…';
      searchEl.setAttribute('aria-label', 'Search table');
      searchEl.addEventListener('input', () => {
        st.q = searchEl.value.trim().toLowerCase();
        st.all = false;
        update();
      });
      bar.append(searchEl);
    }
    const setSelect = (sel, c) => {
      const f = st.filters.get(c);
      if (!f) sel.value = '';
      else if (f.size === 1) sel.value = [...f][0];
      else sel.value = PRESET;
    };
    for (const c of filterCols) {
      const sel = document.createElement('select');
      sel.className = 'vd-filter';
      sel.setAttribute('aria-label', `Filter by ${names[c]}`);
      const add = (value, text) => {
        const o = document.createElement('option');
        o.value = value;
        o.textContent = text;
        sel.append(o);
      };
      add('', `${names[c]}: All`);
      const preset = presets.get(c);
      if (preset && preset.size > 1) add(PRESET, `${names[c]}: ${[...preset].join(' or ')}`);
      const vals = new Set(rows.map((r) => cellText(r.cells[c])).filter(Boolean));
      if (preset && preset.size === 1) vals.add([...preset][0]);
      for (const v of [...vals].sort(compareValues)) add(v, v);
      sel.addEventListener('change', () => {
        if (sel.value === PRESET) st.filters.set(c, new Set(preset));
        else if (sel.value) st.filters.set(c, new Set([sel.value]));
        else st.filters.delete(c);
        st.all = false;
        update();
      });
      setSelect(sel, c);
      selects.push([sel, c]);
      bar.append(sel);
    }
    if (hasSearch || filterCols.length) {
      const meta = document.createElement('span');
      meta.className = 'vd-count';
      countEl = document.createElement('span');
      countEl.setAttribute('aria-live', 'polite');
      const clear = document.createElement('button');
      clear.type = 'button';
      clear.className = 'vd-link-btn';
      clear.textContent = 'Clear';
      clear.addEventListener('click', () => {
        st.q = '';
        st.filters.clear();
        if (searchEl) searchEl.value = '';
        selects.forEach(([s, c]) => setSelect(s, c));
        update();
      });
      meta.append(countEl, document.createTextNode(' · '), clear);
      bar.append(meta);
    }
    if (hidden.size) {
      const n = hidden.size;
      const reveal = document.createElement('button');
      reveal.type = 'button';
      reveal.className = 'vd-mini vd-reveal';
      reveal.setAttribute('aria-pressed', 'false');
      reveal.title = [...hidden].map((i) => names[i]).join(', ');
      const label = () => {
        reveal.textContent = st.revealed ? `Hide ${n === 1 ? 'column' : `${n} columns`}` : `${n} hidden column${n === 1 ? '' : 's'}`;
      };
      label();
      reveal.addEventListener('click', () => {
        st.revealed = !st.revealed;
        block.classList.toggle('is-revealed', st.revealed);
        reveal.setAttribute('aria-pressed', String(st.revealed));
        label();
        update();
      });
      bar.append(reveal);
    }
    if (bar.childNodes.length) scroller.before(bar);

    // limit=N: the first N matching rows, then "Show all M"
    let more = null;
    if (limit) {
      more = document.createElement('button');
      more.type = 'button';
      more.className = 'vd-mini vd-show-all';
      more.addEventListener('click', () => {
        st.all = true;
        update();
      });
      scroller.after(more);
    }

    // sortable headers (hidden columns too, so they sort once revealed)
    const sortBtns = [];
    heads.forEach((th, i) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'vd-sort';
      b.append(...th.childNodes);
      const ind = document.createElement('span');
      ind.className = 'vd-sort-ind';
      ind.setAttribute('aria-hidden', 'true');
      b.append(ind);
      th.append(b);
      b.addEventListener('click', () => {
        if (st.sortCol !== i) {
          st.sortCol = i;
          st.sortDir = 'asc';
        } else if (st.sortDir === 'asc') st.sortDir = 'desc';
        else {
          st.sortCol = -1;
          st.sortDir = null;
        }
        update();
      });
      sortBtns[i] = { th, ind };
    });

    function update() {
      let matched = 0;
      let shown = 0;
      const order = rows.slice();
      if (st.sortCol >= 0) {
        const c = st.sortCol;
        const m = st.sortDir === 'desc' ? -1 : 1;
        order.sort((a, b) => m * compareValues(cellText(a.cells[c]), cellText(b.cells[c])) || rows.indexOf(a) - rows.indexOf(b));
      }
      for (const r of order) {
        let ok = true;
        for (const [c, set] of st.filters) if (!set.has(cellText(r.cells[c]))) ok = false;
        if (ok && st.q) {
          ok = Array.from(r.cells).some((td, i) => (st.revealed || !hidden.has(i)) && cellText(td).toLowerCase().includes(st.q));
        }
        if (ok) matched++;
        const show = ok && (st.all || !limit || shown < limit);
        if (show) shown++;
        r.hidden = !show;
        body.append(r);
      }
      sortBtns.forEach((s, i) => {
        const on = i === st.sortCol;
        s.th.setAttribute('aria-sort', on ? (st.sortDir === 'desc' ? 'descending' : 'ascending') : 'none');
        s.ind.textContent = on ? (st.sortDir === 'desc' ? '↓' : '↑') : '↕';
        s.th.classList.toggle('is-sorted', on);
      });
      if (countEl) countEl.textContent = `${matched} of ${total}`;
      if (more) {
        more.hidden = shown >= matched;
        more.textContent = `Show all ${matched}`;
      }
    }
    update();
  }
}


// ---------------------------------------------------------------------------
// mermaid (inlined, evaluated lazily and only when the document has a diagram)

let mermaidApi = null;
// Where a separate vdocmd-mermaid.js may come from: the page's own origin
// (hosted builds; exact URL in the CSP plus Subresource Integrity) or a file:
// URL next to a local split page (vdocmd-open.exe). Anything else is refused.
export function mermaidFileUrl(src, loc = window.location) {
  let u;
  try {
    u = new URL(src, loc.href);
  } catch {
    return null;
  }
  if (u.protocol === 'file:') return loc.protocol === 'file:' ? u : null;
  if (!/^https?:$/.test(u.protocol) || u.origin !== loc.origin || u.search || u.hash) return null;
  return /\/vdocmd-mermaid\.js$/.test(u.pathname) ? u : null;
}
// true when this build carries no Mermaid at all (the lite single-file viewer)
export const mermaidIncluded = () => !!(window.mermaid || document.getElementById('vdocmd-mermaid'));
function loadMermaid() {
  if (mermaidApi) return mermaidApi;
  if (window.mermaid) return (mermaidApi = window.mermaid);
  const holder = document.getElementById('vdocmd-mermaid');
  if (!holder) return null;
  // Hosted and split builds: mermaid is a separate file, fetched the first
  // time a document has a diagram.
  if (holder.dataset.src) {
    const url = mermaidFileUrl(holder.dataset.src);
    if (!url) return null;
    return (mermaidApi = new Promise((ok) => {
      const s = document.createElement('script');
      const sri = holder.dataset.integrity;
      if (url.protocol !== 'file:' && sri && /^sha256-[A-Za-z0-9+/]{43}=$/.test(sri)) s.integrity = sri;
      s.src = url.href;
      s.onload = () => ok((mermaidApi = window.mermaid || null));
      s.onerror = () => ok((mermaidApi = null));
      document.head.appendChild(s);
    }));
  }
  const s = document.createElement('script');
  s.textContent = unescapeEmbedded(holder.textContent);
  document.head.appendChild(s);
  s.remove();
  mermaidApi = window.mermaid || null;
  return mermaidApi;
}

const SVG_PURIFY = { USE_PROFILES: { svg: true, svgFilters: true }, FORBID_TAGS: ['foreignObject', 'script', 'iframe', 'object', 'embed', 'image', 'use', 'animate', 'set', 'animateMotion', 'animateTransform'], FORBID_ATTR: ['onload', 'onerror'] };

// Mermaid's own <style> in a diagram: keep it only when it loads nothing
// (no @import, no url() other than #fragment references to the diagram's own
// gradients and markers). A diagram directive cannot fetch or inject CSS.
const UNSAFE_CSS = /@import|url\(\s*['"]?(?!#)|expression\s*\(|javascript:|behavior\s*:|-moz-binding/i;
DOMPurify.addHook('uponSanitizeElement', (node, data) => {
  if (data.tagName === 'style' && UNSAFE_CSS.test(node.textContent || '')) node.textContent = '';
});
DOMPurify.addHook('afterSanitizeAttributes', (node) => {
  if (node.hasAttribute && node.hasAttribute('style') && UNSAFE_CSS.test(node.getAttribute('style'))) node.removeAttribute('style');
});

// Config keys a diagram's %%{init}%% directive or front matter may not change.
const MERMAID_SECURE = ['secure', 'securityLevel', 'startOnLoad', 'maxTextSize', 'maxEdges', 'suppressErrorRendering', 'htmlLabels', 'dompurifyConfig', 'themeCSS', 'fontFamily', 'altFontFamily'];

async function renderMermaid(root) {
  const blocks = $$('pre.mermaid', root);
  if (!blocks.length) return;
  let m;
  try {
    m = await loadMermaid();
  } catch (e) {
    m = null;
  }
  for (const pre of blocks) {
    const fig = document.createElement('figure');
    fig.className = 'vd-mermaid';
    fig.setAttribute('data-code', pre.textContent);
    // the figure replaces the <pre>, so it carries the source line range
    if (pre.hasAttribute('data-vd-src')) {
      fig.setAttribute('data-vd-src', pre.getAttribute('data-vd-src'));
      pre.removeAttribute('data-vd-src');
    }
    pre.replaceWith(fig);
    fig.append(pre);
  }
  if (!m) {
    const missing = !mermaidIncluded();
    let line = null;
    for (const f of $$('figure.vd-mermaid', root)) {
      f.classList.add('vd-mermaid-failed');
      if (missing) {
        const note = document.createElement('figcaption');
        note.className = 'vd-caption';
        note.textContent = 'Diagram support is not included in this viewer build; showing the diagram code.';
        f.append(note);
        const r = /^(\d+)-/.exec(f.getAttribute('data-vd-src') || '');
        if (r && line === null) line = Number(r[1]);
      }
    }
    return missing ? { missing: true, line, count: $$('figure.vd-mermaid', root).length } : null;
  }
  await drawMermaid(root, m);
  return null;
}

async function drawMermaid(root, m) {
  const dark = document.documentElement.getAttribute('data-vd-scheme') === 'dark';
  try {
    m.initialize({
      startOnLoad: false,
      securityLevel: 'strict',
      secure: MERMAID_SECURE,
      theme: dark ? 'dark' : 'neutral',
      htmlLabels: false,
      flowchart: { htmlLabels: false },
      fontFamily: 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif',
    });
  } catch {
    return;
  }
  for (const fig of $$('figure.vd-mermaid', root)) {
    const code = fig.getAttribute('data-code') || '';
    try {
      const { svg } = await m.render(nextId('mmd'), code);
      const clean = DOMPurify.sanitize(svg, SVG_PURIFY);
      const holder = document.createElement('div');
      holder.className = 'vd-mermaid-svg';
      holder.setAttribute('role', 'img');
      holder.setAttribute('aria-label', 'Diagram');
      holder.innerHTML = clean;
      fig.replaceChildren(holder);
      fig.classList.remove('vd-mermaid-failed');
    } catch (e) {
      const pre = document.createElement('pre');
      pre.className = 'mermaid';
      pre.textContent = code;
      const note = document.createElement('figcaption');
      note.className = 'vd-caption';
      note.textContent = 'Diagram could not be drawn; showing its source.';
      fig.replaceChildren(pre, note);
      fig.classList.add('vd-mermaid-failed');
    }
  }
}

function rerenderMermaid() {
  const doc = $('#vd-doc');
  if (mermaidApi && doc && $('figure.vd-mermaid', doc)) drawMermaid(doc, mermaidApi);
}

// ---------------------------------------------------------------------------
// lint panel

function syntaxWarnings() {
  return [...state.warnings, ...state.notes];
}

function warnLabel(safety, syntax) {
  if (!safety && !syntax) return '0 warnings';
  return `${safety} safety · ${syntax} syntax`;
}

function updateWarnings() {
  const btn = $('#vd-warn');
  const panel = $('#vd-lint');
  if (!btn || !panel) return;
  const syntax = syntaxWarnings();
  const safety = state.safetyItems || [];
  const n = syntax.length + safety.length;
  btn.textContent = warnLabel(safety.length, syntax.length);
  btn.setAttribute('data-count', String(n));
  btn.setAttribute('data-safety', String(safety.length));
  btn.setAttribute('data-syntax', String(syntax.length));
  btn.classList.toggle('has-warnings', syntax.length > 0);
  btn.classList.toggle('has-safety', safety.length > 0 && !state.safetyIgnored);
  btn.classList.toggle('safety-ignored', safety.length > 0 && state.safetyIgnored);
  const safetyBox = $('#vd-safety', panel);
  const safetyList = $('#vd-safety-list', panel);
  if (safetyBox && safetyList) {
    safetyBox.hidden = safety.length === 0;
    safetyList.replaceChildren();
    for (const item of safety) {
      const li = document.createElement('li');
      const url = document.createElement('code');
      url.textContent = item.url;
      li.append(url);
      if (item.loaded) {
        const loaded = document.createElement('span');
        loaded.className = 'vd-safety-loaded';
        loaded.textContent = 'Loaded';
        li.append(loaded);
      } else {
        const btnLoad = document.createElement('button');
        btnLoad.type = 'button';
        btnLoad.className = 'vd-btn';
        btnLoad.textContent = 'Load this one';
        btnLoad.setAttribute('data-vd-load', item.url);
        btnLoad.addEventListener('click', () => approveRemote([item.url]));
        li.append(btnLoad);
      }
      safetyList.append(li);
    }
  }
  const listEl = $('#vd-lint-list', panel);
  listEl.replaceChildren();
  if (!syntax.length) {
    const li = document.createElement('li');
    li.className = 'vd-lint-ok';
    li.textContent = 'No syntax warnings.';
    listEl.append(li);
  }
  for (const w of syntax) {
    const li = document.createElement('li');
    const ln = document.createElement('span');
    ln.className = 'vd-lint-line';
    ln.textContent = w.line ? `Line ${w.line}` : 'Viewer';
    const code = document.createElement('code');
    code.textContent = w.code || 'note';
    const msg = document.createElement('span');
    msg.textContent = w.message;
    li.append(ln, ' ', code, ' ', msg);
    listEl.append(li);
  }
}

function openLint(opts = {}) {
  const panel = $('#vd-lint');
  panel.hidden = false;
  $('#vd-warn').setAttribute('aria-expanded', 'true');
  if (opts.focus !== false) $('#vd-lint-close').focus();
}
function closeLint() {
  const panel = $('#vd-lint');
  if (!panel || panel.hidden) return;
  panel.hidden = true;
  $('#vd-warn').setAttribute('aria-expanded', 'false');
}

// ---------------------------------------------------------------------------
// show a document


// A missing image shows a clear placeholder instead of a tiny broken-image icon.
function markMissingImages(root) {
  // A page opened from disk resolves "//host/x.png" to file://host/x.png, a
  // network share (on Windows that sends the user's sign-in to that host).
  if (window.location.protocol === 'file:') {
    for (const img of $$('img', root)) if (/^\s*(\/\/|\\)/.test(img.getAttribute('src') || '')) img.setAttribute('src', 'about:blank#blocked-network-path');
  }
  for (const img of $$('img', root)) {
    const fail = () => {
      if (img.classList.contains('vd-img-missing')) return;
      img.classList.add('vd-img-missing');
      const box = document.createElement('span');
      box.className = 'vd-img-missing-box';
      box.setAttribute('role', 'img');
      const alt = img.getAttribute('alt') || '';
      const src = img.getAttribute('src') || '';
      box.setAttribute('aria-label', `Image not found: ${alt || src}`);
      const t = document.createElement('strong');
      t.textContent = 'Image not found';
      const d = document.createElement('span');
      d.textContent = (alt ? alt + ' — ' : '') + src;
      box.append(t, d);
      img.replaceWith(box);
    };
    img.addEventListener('error', fail);
    if (img.complete && img.naturalWidth === 0 && img.getAttribute('src')) fail();
  }
}

// Unclosed-block banner (§4.5): the renderer writes it as the first element;
// the viewer turns each line number into a link to that block and adds a
// button that opens the warnings panel (W101).
function enhanceBanner(root) {
  const banner = $(':scope > .vd-banner-unclosed', root);
  if (!banner) return;
  const lines = (banner.getAttribute('data-lines') || '').split(',').filter(Boolean);
  const n = lines.length;
  banner.replaceChildren(document.createTextNode(`${n === 1 ? '1 block is' : `${n} blocks are`} not closed: line${n === 1 ? '' : 's'} `));
  lines.forEach((ln, i) => {
    if (i) banner.append(', ');
    const target = $(`[data-unclosed="${ln.replace(/\D/g, '')}"]`, root);
    if (!target) {
      banner.append(ln);
      return;
    }
    if (!target.id) target.id = nextId('unclosed');
    const a = document.createElement('a');
    a.href = '#' + target.id;
    a.textContent = ln;
    a.setAttribute('aria-label', `Go to the block that starts on line ${ln}`);
    a.addEventListener('click', (e) => {
      e.preventDefault();
      goTo(target);
    });
    banner.append(a);
  });
  banner.append('. ');
  const hint = document.createElement('span');
  hint.className = 'vd-banner-hint';
  hint.textContent = 'Each runs to its parent’s closer or the end of the file. ';
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'vd-link-btn';
  btn.textContent = 'Show warnings';
  btn.addEventListener('click', () => openLint());
  banner.append(hint, btn);
}

function enhance(root) {
  enhanceBanner(root);
  enhanceChildBlocks(root);
  enhanceTables(root);
  enhanceTrees(root);
  enhanceTooltips(root);
  enhanceFootnotes(root);
  for (const a of $$('a[href]', root)) {
    const h = a.getAttribute('href') || '';
    if (!h.startsWith('#')) {
      a.setAttribute('target', '_blank');
      a.setAttribute('rel', 'noopener noreferrer');
    }
  }
}

// origin: 'editor' when the editor page renders its own text; anything the
// viewer shows by itself (Format guide, ?src=) is 'viewer'.
export function showDocument(src, name, origin = 'viewer') {
  state.src = String(src ?? '');
  state.name = name || '';
  const res = render(state.src, { sanitize, themes: themeResolver, sourceMap: true, extensions: pageExtensions() });
  state.lastRender = res;
  state.warnings = res.warnings || [];
  state.notes = [];
  // a missing theme falls back to the default (W217 in the warnings panel)
  state.docTheme = themeIdFor(res.theme);
  // theme: default (or no theme) does not pick a theme, so Auto follows the system
  state.docPicked = !!state.docTheme && !['default'].includes(String(res.theme || '').toLowerCase());
  state.docCss = res.css || '';
  state.docPrint = res.print || defaultPrint();
  if (state.unsafeDoc !== state.src) {
    state.unsafeAll = false;
    state.unsafeUrls = new Set();
    state.unsafeDoc = state.src;
    state.safetyIgnored = false;
  }
  refreshThemeCss();
  applyPrintSettings();
  const doc = $('#vd-doc');
  // Strip remote image URLs before the HTML is parsed, so the browser never
  // starts a fetch that the gate would then have to undo.
  doc.innerHTML = holdRemoteImages(res.html);
  resolveRelativeUrls(doc, state.context.bases);
  gateRemoteResources(doc);
  markMissingImages(doc);
  enhance(doc);
  $('#vd-empty').hidden = true;
  const appPage = $('#vd-app-page');
  if (appPage) appPage.hidden = true;
  doc.hidden = false;
  const h1 = $('h1', doc);
  document.title = (h1 ? h1.textContent.trim() : name) || 'vdoc Markdown viewer';
  const fn = $('#vd-filename');
  if (fn) fn.textContent = name || '';
  applyTheme();
  updateWarnings();
  maybeExpandSafety();
  // renderMermaid swaps each diagram <pre> for a <figure> synchronously before
  // it first awaits, so the source toggles are added after that swap.
  const drawn = renderMermaid(doc).then((r) => {
    if (!r || !r.missing || state.lastRender !== res) return;
    state.notes.push({ code: 'W503', line: r.line, message: r.count + (r.count === 1 ? ' diagram is' : ' diagrams are') + ' shown as code: diagram support is not included in this viewer build (use the full viewer)' });
    updateWarnings();
  }).catch(() => {});
  // extension blocks: code runs only for blocks this document uses (lazy)
  const scheme = document.documentElement.getAttribute('data-vd-scheme') === 'dark' ? 'dark' : 'light';
  const exts = mountExtensions(doc, res.extensions, {
    mode: scheme,
    theme: state.docTheme || null,
    enhanceTable: (wrap) => enhanceTables(wrap),
    onWarn: (w) => {
      if (state.lastRender !== res) return;
      state.notes.push(w);
      updateWarnings();
    },
  }).catch(() => {});
  srcState.units = [];
  srcState.active = [];
  if (srcState.on) addSourceToggles(doc);
  syncDemoSource();
  document.documentElement.setAttribute('data-vd-ready', 'true');
  if (EDITOR) document.dispatchEvent(new CustomEvent('vdocmd:shown', { detail: { src: state.src, name: state.name, origin: origin === 'editor' ? 'editor' : 'viewer' } }));
  return Promise.all([drawn, exts]);
}

// ---------------------------------------------------------------------------
// external documents (?src= to GitHub, gists or another https:// address)

// Relative images and links resolve against where the document came from:
// images against the fetched file, links against its source page (for GitHub,
// the github.com page). Same-origin ?src= documents use the same rule. The
// results go through the same safeUrl allow-list as every document URL;
// anything else is removed. https is always allowed; http and file only when
// they stay on the viewer's own origin (local preview).
function resolveRelativeUrls(root, bases) {
  if (!bases) return;
  const allowedResolved = (href) => {
    if (!href || !safeUrl(href, true) && !safeUrl(href, false)) return false;
    if (/^https:/i.test(href)) return true;
    try {
      const u = new URL(href);
      const page = new URL(window.location.href);
      if (u.protocol === 'file:' && page.protocol === 'file:') return u.host === page.host;
      return u.origin === page.origin && /^(https?|file):$/.test(u.protocol);
    } catch {
      return false;
    }
  };
  const fix = (el, attr, base, image) => {
    const v = (el.getAttribute(attr) || '').trim();
    if (!v || v.startsWith('#') || /^[a-z][a-z0-9+.-]*:/i.test(v) || v.startsWith('//')) return;
    let out = null;
    try {
      out = new URL(v, base).href;
    } catch {
      /* not resolvable: removed below */
    }
    if (out && allowedResolved(out) && safeUrl(out, image)) el.setAttribute(attr, out);
    else el.removeAttribute(attr);
  };
  for (const img of $$('img[src]', root)) fix(img, 'src', bases.image, true);
  for (const a of $$('a[href]', root)) fix(a, 'href', bases.link, false);
}

// The site that shared links point at: the hosted build's --site-url, or the
// one constant in src/site.js (single-file and local builds).
export function siteUrl() {
  const m = document.querySelector('meta[name="vdocmd-site-url"]');
  const v = m && m.getAttribute('content');
  return v && /^https?:\/\/[^\s"'<>]+\/$/.test(v) ? v : SITE_URL;
}
const siteHost = () => {
  try {
    return new URL(siteUrl()).host;
  } catch {
    return new URL(SITE_URL).host;
  }
};

// Where the shown document came from; the banner and Share follow it.
function setContext(ctx) {
  state.context = ctx && ctx.kind ? ctx : { kind: null };
  if (state.context.kind !== 'src' && state.context.kind !== 'external') state.srcUrl = null;
  const card = document.getElementById('vd-src-confirm');
  if (card) card.remove();
  const old = document.getElementById('vd-external');
  if (old) old.remove();
  if (state.context.kind !== 'external') return;
  const info = state.context.info;
  const bar = document.createElement('div');
  bar.id = 'vd-external';
  bar.className = 'vd-external';
  bar.setAttribute('role', 'note');
  const strong = document.createElement('strong');
  strong.textContent = 'External document';
  const a = document.createElement('a');
  a.href = info.source;
  a.target = '_blank';
  a.rel = 'noopener noreferrer';
  a.textContent = info.label;
  a.title = info.source;
  bar.append(strong, ' from ', a, ' \u2014 not hosted by ' + siteHost() + '. ');
  const hint = document.createElement('span');
  hint.className = 'vd-external-hint';
  hint.textContent = 'Shown as text only: no scripts or HTML run.';
  bar.append(hint);
  const doc = $('#vd-doc');
  doc.parentNode.insertBefore(bar, doc);
}

function blockedMessage(src, reason) {
  const p = document.createElement('div');
  const strong = document.createElement('strong');
  strong.textContent = 'This link was not opened. ';
  p.append(strong, `“${src}” can’t be loaded: ${reason}. Nothing was fetched. Download the file and drag it onto this page, or use Open.`);
  return p;
}

function loadFailedMessage(src, e) {
  const p = document.createElement('div');
  const strong = document.createElement('strong');
  strong.textContent = `Couldn’t load “${src}”. `;
  p.append(strong);
  p.append(
    window.location.protocol === 'file:' && !/^https:/.test(String(src))
      ? 'Browsers such as Chrome block fetch() for pages opened from your disk (file://). Drag the file onto this page or use Open instead.'
      : `(${e.message}). Drag the file onto this page or use Open instead.`,
  );
  return p;
}

const MAX_EXTERNAL_CHARS = 5 * 1024 * 1024;
const docName = (href) => {
  try {
    return decodeURIComponent(new URL(href).pathname.split('/').filter(Boolean).pop() || 'document.vdocmd');
  } catch {
    return 'document.vdocmd';
  }
};

// Fetches and shows an external document (trusted host, or after the
// confirmation click). No cookies are sent; a redirect into a blocked address
// is refused; web pages (text/html) are refused as not a document.
export async function loadExternal(info) {
  showMessage(null);
  try {
    const res = await fetch(info.url, { credentials: 'omit', referrerPolicy: 'no-referrer' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    if (res.redirected && res.url && classifySrc(res.url, null).kind === 'blocked') throw new Error('it redirected to an address that is not allowed');
    const type = res.headers && typeof res.headers.get === 'function' ? res.headers.get('content-type') || '' : '';
    if (/text\/html|application\/xhtml/i.test(type)) throw new Error('the address returned a web page, not a .vdocmd or .md file');
    const text = await res.text();
    if (text.length > MAX_EXTERNAL_CHARS) throw new Error('the file is larger than 5 MB');
    setContext({ kind: 'external', info, bases: { image: info.url, link: info.source } });
    state.srcUrl = info.url;
    await showDocument(text, docName(info.source));
    return true;
  } catch (e) {
    setContext(null);
    showMessage(loadFailedMessage(info.input || info.source, e));
    $('#vd-empty').hidden = !$('#vd-doc').hidden;
    const appPage = $('#vd-app-page');
    if (appPage) appPage.hidden = !$('#vd-doc').hidden;
    return false;
  }
}

// Any other https:// address: nothing is fetched until the reader clicks.
function showConfirmCard(info) {
  const card = document.createElement('section');
  card.id = 'vd-src-confirm';
  card.className = 'vd-confirm';
  card.setAttribute('aria-labelledby', 'vd-src-confirm-title');
  const h = document.createElement('h2');
  h.id = 'vd-src-confirm-title';
  h.textContent = `Open external document from ${info.hostname}?`;
  const url = document.createElement('p');
  url.className = 'vd-confirm-url';
  const code = document.createElement('code');
  code.textContent = info.url;
  url.append(code);
  const note = document.createElement('p');
  note.className = 'vd-muted';
  note.textContent = `This file is not hosted by ${siteHost()}. Your browser downloads it and shows it as a document: nothing is uploaded, and scripts and HTML in it stay disabled.`;
  const actions = document.createElement('div');
  actions.className = 'vd-dialog-actions';
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'vd-btn vd-btn-primary';
  btn.id = 'vd-src-load';
  btn.textContent = 'Load document';
  btn.addEventListener('click', async () => {
    btn.disabled = true;
    card.remove();
    await loadExternal(info);
  });
  actions.append(btn);
  card.append(h, url, note, actions);
  const doc = $('#vd-doc');
  doc.parentNode.insertBefore(card, doc);
  $('#vd-empty').hidden = true;
  const appPage = $('#vd-app-page');
  if (appPage) appPage.hidden = true;
  try {
    btn.focus();
  } catch { /* not focusable yet */ }
}

// ?src=: decided before any request (src/src-param.js classifySrc).
async function openSrcParam(src) {
  const info = classifySrc(src, window.location.href);
  if (info.kind === 'blocked') {
    showMessage(blockedMessage(src, info.reason));
    return false;
  }
  if (info.kind === 'confirm') {
    showConfirmCard(info);
    updateWarnings();
    return true;
  }
  if (info.kind === 'trusted') return loadExternal(info);
  try {
    const res = await fetch(info.url);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const text = await res.text();
    setContext({ kind: 'src', info, bases: { image: info.url, link: info.url } });
    state.srcUrl = info.url;
    const name = docName(info.url);
    await showDocument(text, name);
    if (await fetchMissingThemes(state.lastRender || {})) await showDocument(text, name);
    return true;
  } catch (e) {
    showMessage(loadFailedMessage(src, e));
    return false;
  }
}

// ---------------------------------------------------------------------------
// Share (toolbar): a link to a document that is already on the web, or, for a
// file from this computer, how to share it without uploading anything, plus a
// link builder for a public copy (GitHub or any https:// address).

export function shareTarget() {
  const c = state.context || {};
  const shown = !!state.src && !$('#vd-doc').hidden;
  if (shown && c.kind === 'external') return { mode: 'link', url: shareLink(siteUrl(), c.info.source) };
  if (!shown || c.kind === 'guide' || !c.kind) return { mode: 'empty' };
  if (c.kind === 'file') return { mode: 'local' };
  // the hosted homepage, a sample page or a same-site ?src= document
  if (/^https?:$/.test(window.location.protocol)) {
    const u = new URL(window.location.href);
    u.hash = '';
    if (/\/index\.html$/.test(u.pathname)) u.pathname = u.pathname.replace(/index\.html$/, '');
    const site = siteUrl();
    return { mode: 'link', url: u.href === new URL(site).href.replace(/\/$/, '/') ? site : u.href };
  }
  return { mode: 'local' };
}

// The ?src= link for a pasted file link, or the reason it can't be shared.
export function buildShareLink(value) {
  const v = String(value || '').trim();
  if (!v) return { url: '', error: '' };
  const info = classifySrc(v, null);
  if (info.kind === 'blocked') return { url: '', error: `Can’t make a link: ${info.reason}.` };
  return { url: shareLink(siteUrl(), info.source), info };
}

async function copyText(text, field) {
  try {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch { /* denied: fall back to selecting the field */ }
  try {
    if (field) {
      field.focus();
      field.select();
    }
    return typeof document.execCommand === 'function' && document.execCommand('copy') === true;
  } catch {
    return false;
  }
}

// A link row: read-only field, Copy link (with "Copied!") and Share... (only
// where navigator.share exists).
function wireLinkRow(prefix) {
  const field = $('#' + prefix + '-url');
  const copy = $('#' + prefix + '-copy');
  const native = $('#' + prefix + '-native');
  const status = $('#' + prefix + '-status');
  const canShare = typeof navigator.share === 'function';
  let timer = null;
  copy.addEventListener('click', async () => {
    if (!field.value) return;
    const ok = await copyText(field.value, field);
    copy.textContent = ok ? 'Copied!' : 'Copy link';
    if (status) status.textContent = ok ? 'Link copied.' : 'Select the link and copy it (Ctrl+C or ⌘C).';
    if (!ok) {
      field.focus();
      field.select();
    }
    clearTimeout(timer);
    timer = setTimeout(() => { copy.textContent = 'Copy link'; }, 1600);
  });
  native.addEventListener('click', async () => {
    if (!field.value || !canShare) return;
    try {
      await navigator.share({ title: document.title, url: field.value });
    } catch { /* cancelled */ }
  });
  return (url) => {
    field.value = url || '';
    copy.disabled = !url;
    copy.textContent = 'Copy link';
    native.hidden = !canShare;
    native.disabled = !url;
  };
}

// The dialog is built here rather than in the page template, so the small
// per-document page of the fast launcher stays small. Constant markup only.
const SHARE_DIALOG = `  <div class="vd-share-head"><h2 id="vd-share-title">Share</h2><button type="button" class="vd-btn vd-mini-btn" id="vd-share-close">Close</button></div>
  <div id="vd-share-online" hidden>
    <p class="vd-share-lead">Anyone with this link sees this document in vdoc Markdown.</p>
    <div class="vd-share-row">
      <input type="text" class="vd-search vd-share-url" id="vd-share-url" readonly aria-label="Link to this document">
      <button type="button" class="vd-btn" id="vd-share-copy">Copy link</button>
      <button type="button" class="vd-btn" id="vd-share-native" hidden>Share…</button>
    </div>
    <p class="vd-share-status" id="vd-share-status" aria-live="polite"></p>
  </div>
  <div id="vd-share-local" hidden>
    <p class="vd-share-lead"><strong>This file stays on this device.</strong> vdoc Markdown never uploads it, so there is no link to it.</p>
    <ol class="vd-share-steps">
      <li><strong>Send the file itself</strong> (email, chat, shared drive). The recipient double-clicks it if vdoc Markdown is installed, or opens or drops it at <span data-vd-site-host></span>.</li>
      <li><strong>Link to a public copy.</strong> See below.</li>
    </ol>
  </div>
  <div class="vd-share-builder" id="vd-share-builder">
    <label for="vd-share-input" id="vd-share-builder-intro">Paste the link to a .vdocmd or .md file on GitHub or any public https:// address:</label>
    <input type="url" class="vd-search vd-share-input" id="vd-share-input" placeholder="https://github.com/owner/repo/blob/main/doc.vdocmd" autocomplete="off" spellcheck="false" inputmode="url">
    <div class="vd-share-row">
      <input type="text" class="vd-search vd-share-url" id="vd-share-built-url" readonly aria-label="vdoc Markdown link for that file">
      <button type="button" class="vd-btn" id="vd-share-built-copy" disabled>Copy link</button>
      <button type="button" class="vd-btn" id="vd-share-built-native" hidden>Share…</button>
    </div>
    <p class="vd-share-status" id="vd-share-built-status" aria-live="polite"></p>
  </div>
`;

function initShare() {
  const btn = $('#vd-share');
  if (!btn) return;
  const dlg = document.createElement('dialog');
  dlg.className = 'vd-dialog vd-share-dialog';
  dlg.id = 'vd-share-dialog';
  dlg.setAttribute('aria-labelledby', 'vd-share-title');
  dlg.innerHTML = SHARE_DIALOG;
  document.body.append(dlg);
  const setLink = wireLinkRow('vd-share');
  const setBuilt = wireLinkRow('vd-share-built');
  const input = $('#vd-share-input');
  const builtStatus = $('#vd-share-built-status');
  for (const el of $$('[data-vd-site-host]', dlg)) el.textContent = siteHost();
  const update = () => {
    const r = buildShareLink(input.value);
    setBuilt(r.url);
    builtStatus.textContent = r.error || (r.url ? (r.info.kind === 'confirm' ? `Readers confirm once before a file from ${r.info.hostname} loads.` : '') : '');
    builtStatus.classList.toggle('vd-share-error', !!r.error);
  };
  input.addEventListener('input', update);
  const close = () => {
    if (typeof dlg.close === 'function' && dlg.open) dlg.close();
    dlg.removeAttribute('open');
  };
  dlg.addEventListener('close', () => btn.focus());
  dlg.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      close();
      btn.focus();
    }
  });
  $('#vd-share-close').addEventListener('click', close);
  btn.addEventListener('click', () => {
    const t = shareTarget();
    dlg.setAttribute('data-mode', t.mode);
    $('#vd-share-online').hidden = t.mode !== 'link';
    $('#vd-share-local').hidden = t.mode !== 'local';
    $('#vd-share-builder-intro').textContent = t.mode === 'local'
      ? 'If this file is also on GitHub or another public https:// address, paste that link:'
      : t.mode === 'link'
        ? 'Or share another file that is on GitHub or a public https:// address:'
        : 'Paste the link to a .vdocmd or .md file on GitHub or any public https:// address:';
    setLink(t.mode === 'link' ? t.url : '');
    for (const s of $$('.vd-share-status', dlg)) s.textContent = '';
    update();
    if (typeof dlg.showModal === 'function') {
      try {
        dlg.showModal();
      } catch {
        dlg.setAttribute('open', '');
      }
    } else dlg.setAttribute('open', '');
    const first = t.mode === 'link' ? $('#vd-share-copy') : input;
    try {
      first.focus();
    } catch { /* jsdom */ }
  });
}

// Whole-page "View source" button for the hosted demo pages only: the build
// marks the homepage and the sample pages with <meta name="vdocmd-demo-source">.
// The blank viewer and the single-file viewer never get
// the mark, so they never show the button. On a demo page the button shows only
// while the built-in demo document is displayed; once the visitor opens their
// own file (drop, + Open, launch) it hides again.
const demoSource = { demo: null, on: false, pre: null };

function demoShowing() {
  return demoSource.demo !== null && state.src === demoSource.demo && !$('#vd-doc').hidden;
}

function setDemoSource(on) {
  const doc = $('#vd-doc');
  demoSource.on = !!on && demoSource.demo !== null && state.src === demoSource.demo;
  if (demoSource.on) {
    if (!demoSource.pre) {
      demoSource.pre = document.createElement('pre');
      demoSource.pre.className = 'vd-demo-source';
      demoSource.pre.id = 'vd-demo-source';
      demoSource.pre.setAttribute('aria-label', 'Source of this page');
      doc.parentNode.insertBefore(demoSource.pre, doc.nextSibling);
    }
    demoSource.pre.textContent = state.src.replace(/\r\n?/g, '\n');
    demoSource.pre.hidden = false;
    doc.hidden = true;
  } else {
    if (demoSource.pre) demoSource.pre.hidden = true;
    if (state.src) doc.hidden = false;
  }
  const btn = $('#vd-view-source');
  if (btn) {
    btn.setAttribute('aria-pressed', String(demoSource.on));
    btn.textContent = demoSource.on ? 'View rendered' : 'View source';
  }
}

function syncDemoSource() {
  const btn = $('#vd-view-source');
  if (!btn || demoSource.demo === null) return;
  // a re-render of the same demo (theme change) keeps the source view
  if (demoSource.on && state.src === demoSource.demo) setDemoSource(true);
  else if (demoSource.on) setDemoSource(false);
  btn.hidden = !(demoShowing() || demoSource.on);
}

function initDemoSource() {
  const btn = $('#vd-view-source');
  const embedded = document.getElementById('vdocmd-src');
  if (!btn || !document.querySelector('meta[name="vdocmd-demo-source"]') || !embedded) return;
  demoSource.demo = unescapeEmbedded(embedded.textContent).replace(/^\n/, '');
  btn.addEventListener('click', () => setDemoSource(!demoSource.on));
  syncDemoSource();
}


// ---------------------------------------------------------------------------
// source toggles: a hidden viewer setting ("Settings > Show source toggles"),
// off by default, remembered in this browser; ?source or #source turns it on
// for one page load. Not document syntax: documents cannot turn it on.
//
// Units: every ::: block (data-block) and every top-level chunk of #vd-doc.
// A top-level heading's unit is its whole section (data-vd-section): the
// heading and everything up to the next heading of the same or a higher
// level. The source shown is the exact lines of state.src named by the
// renderer's data-vd-src / data-vd-section ranges (1-based, inclusive).
// Front matter is never a unit (it renders nothing).

const srcState = { on: false, units: [], active: [] };

export function sourceFlagFromUrl(loc = window.location) {
  const q = new URLSearchParams(loc.search || '');
  if (q.has('source') && !/^(0|false|off|no)$/i.test(q.get('source'))) return true;
  return /^#source$/i.test(loc.hash || '');
}

export function sourceSlice(src, range) {
  const m = /^(\d+)-(\d+)$/.exec(range || '');
  if (!m) return null;
  const lines = String(src ?? '').replace(/\r\n?/g, '\n').replace(/\u0000/g, '�').split('\n');
  return lines.slice(+m[1] - 1, +m[2]).join('\n');
}

const UNIT_NAMES = { p: 'paragraph', ul: 'list', ol: 'list', table: 'table', pre: 'code block', blockquote: 'quote', hr: 'rule', figure: 'diagram', dl: 'list' };
const HEADING_TAG = /^H([1-6])$/;

function unitName(el, section) {
  const text = (n) => (n ? n.textContent.replace(/\s+/g, ' ').trim() : '');
  if (section) return `section “${text(el)}”`;
  const block = el.getAttribute('data-block');
  if (block) {
    const name = block.charAt(0).toUpperCase() + block.slice(1);
    const title = text($(':scope > .vd-title', el));
    return title ? `${name} “${title}”` : name;
  }
  return UNIT_NAMES[el.tagName.toLowerCase()] || 'block';
}

// ::: section cols=2|3|4|auto lays its direct children out as grid columns
function isColumnSection(el) {
  return !!el && el.classList.contains('vd-section') && /^(2|3|4|auto)$/.test(el.getAttribute('data-cols') || '');
}

function addSourceToggles(root) {
  removeSourceToggles(root);
  const owner = new Map(); // inserted bar/pre -> unit
  for (const el of $$('[data-vd-src], [data-vd-section]', root)) {
    const top = el.parentElement === root;
    if (!top && !el.hasAttribute('data-block')) continue;
    const section = top && HEADING_TAG.test(el.tagName) && el.hasAttribute('data-vd-section');
    const range = section ? el.getAttribute('data-vd-section') : el.getAttribute('data-vd-src');
    const text = sourceSlice(state.src, range);
    if (text === null) continue;
    const [a, b] = range.split('-');
    const name = unitName(el, section);
    const bar = document.createElement('div');
    bar.className = 'vd-src-bar' + (section ? ' is-section' : '');
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'vd-src-btn';
    btn.textContent = 'Source';
    btn.setAttribute('aria-pressed', 'false');
    btn.setAttribute('aria-label', `Source of: ${name}`);
    btn.title = a === b ? `Line ${a}` : `Lines ${a}–${b}`;
    bar.append(btn);
    const pre = document.createElement('pre');
    pre.className = 'vd-src';
    pre.hidden = true;
    pre.setAttribute('data-vd-src-range', range);
    const code = document.createElement('code');
    code.textContent = text;
    pre.append(code);
    // in a section cols=N the bar and source text stay with their block: all
    // three go in one cell, so the block keeps its column
    let cell = null;
    if (!top && isColumnSection(el.parentElement)) {
      cell = document.createElement('div');
      cell.className = 'vd-src-cell';
      el.before(cell);
      cell.append(bar, pre, el);
    } else el.before(bar, pre);
    const u = { el, bar, pre, btn, cell, section, top, on: false, saved: null, level: section ? +HEADING_TAG.exec(el.tagName)[1] : 0 };
    owner.set(bar, u);
    owner.set(pre, u);
    btn.addEventListener('click', () => setUnit(u, !u.on));
    srcState.units.push(u);
  }
  // a section's nodes: the heading and its following siblings up to the next
  // section of the same or a higher level (or the footnotes)
  for (const u of srcState.units) {
    if (!u.section) {
      u.nodes = () => [u.el];
      continue;
    }
    u.nodes = () => {
      const out = [u.el];
      for (let n = u.el.nextElementSibling; n; n = n.nextElementSibling) {
        if (n.classList.contains('footnotes-sep') || n.classList.contains('footnotes')) break;
        const o = owner.get(n);
        if (o && o.section && o.level <= u.level) break;
        out.push(n);
      }
      return out;
    };
  }
  const all = $('#vd-source-all');
  if (all && all.checked) showAllSource(true);
}

function setUnit(u, on) {
  if (u.on === on) return;
  u.on = on;
  if (on) {
    u.saved = u.nodes().map((n) => [n, n.hidden]);
    for (const [n] of u.saved) n.hidden = true;
    u.pre.hidden = false;
    srcState.active.push(u);
  } else {
    for (const [n, h] of u.saved || []) n.hidden = h;
    u.saved = null;
    u.pre.hidden = true;
    srcState.active = srcState.active.filter((x) => x !== u);
  }
  u.btn.setAttribute('aria-pressed', String(on));
}

// Show all: every outermost top-level unit (a section covers the units inside it).
function showAllSource(on) {
  if (!on) {
    for (const u of [...srcState.active].reverse()) setUnit(u, false);
    return;
  }
  const covered = new Set();
  for (const u of srcState.units) {
    if (!u.top || covered.has(u.el)) continue;
    setUnit(u, true);
    for (const [n] of u.saved) covered.add(n);
  }
}

function removeSourceToggles(root) {
  for (const u of [...srcState.active].reverse()) setUnit(u, false);
  for (const u of srcState.units) {
    u.bar.remove();
    u.pre.remove();
    if (u.cell) {
      u.cell.before(u.el);
      u.cell.remove();
    }
  }
  srcState.units = [];
  srcState.active = [];
  if (root) {
    for (const x of $$('.vd-src-bar, pre.vd-src', root)) x.remove();
    for (const c of $$('.vd-src-cell', root)) c.replaceWith(...c.childNodes);
  }
}

function setSourceToggles(on) {
  srcState.on = on;
  const wrap = $('#vd-source-all-wrap');
  const all = $('#vd-source-all');
  if (wrap) wrap.hidden = !on;
  if (all && !on) all.checked = false;
  const doc = $('#vd-doc');
  if (!doc) return;
  if (on && state.src && !doc.hidden) addSourceToggles(doc);
  else if (!on) removeSourceToggles(doc);
}

function initSettings() {
  const box = $('#vd-source-setting');
  const all = $('#vd-source-all');
  const menu = $('#vd-settings');
  if (!box) return;
  // saved setting, or the ?source / #source flag for this page load only
  const on = lsGet(LS_SOURCE) === '1' || sourceFlagFromUrl();
  box.checked = on;
  setSourceToggles(on);
  box.addEventListener('change', () => {
    lsSet(LS_SOURCE, box.checked ? '1' : null);
    setSourceToggles(box.checked);
  });
  if (all) all.addEventListener('change', () => showAllSource(all.checked));
  if (menu) {
    const summary = $('summary', menu);
    const sync = () => summary && summary.setAttribute('aria-expanded', String(menu.open));
    sync();
    menu.addEventListener('toggle', sync);
    document.addEventListener('pointerdown', (e) => {
      if (menu.open && !menu.contains(e.target) && !(e.target && e.target.closest && e.target.closest('dialog'))) menu.open = false;
    });
    menu.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && menu.open) {
        e.stopPropagation();
        menu.open = false;
        if (summary) summary.focus();
      }
    });
  }
}

function showMessage(html) {
  const msg = $('#vd-message');
  if (!msg) return;
  msg.replaceChildren();
  if (html) {
    msg.append(html);
    msg.hidden = false;
  } else msg.hidden = true;
}

// Open dropped or chosen files: NAME.theme.json files are added as themes
// first, then the first document is shown.
// Extension packages are never installed this way (only Settings > Install
// extension, after the warning), so a dropped one is refused with a note.
export const EXT_PACKAGE_RE = /\.vdocmd-ext\.json$/i;
async function readFiles(list) {
  const files = Array.from(list || []);
  const pkgs = files.filter((f) => EXT_PACKAGE_RE.test(f.name));
  const themes = files.filter((f) => /\.json$/i.test(f.name) && !EXT_PACKAGE_RE.test(f.name));
  if (themes.length) await addThemeFiles(themes);
  if (pkgs.length) showMessage(document.createTextNode(`“${pkgs[0].name}” is an extension package. Extensions are only installed from Settings > Install extension, never by opening or dropping a file; nothing was installed.`));
  const docFile = files.find((f) => !/\.json$/i.test(f.name));
  if (docFile) await readFile(docFile);
}

async function readFile(file) {
  if (!file) return;
  if (!/\.(vdocmd|md|markdown|txt)$/i.test(file.name)) {
    showMessage(document.createTextNode(`“${file.name}” is not a .vdocmd or .md file.`));
    return;
  }
  const text = await file.text();
  showMessage(null);
  setContext({ kind: 'file' });
  await showDocument(text, file.name);
  const handle = pwa && pwa.takeDropHandle ? await pwa.takeDropHandle(file.name) : null;
  localFileShown(file.name, text, handle);
}

// Files opened from this computer (Open, drop, or double-click through the
// installed web app): the tab title is the file name. On the hosted site,
// images and theme files next to the document can't be read, so say so.
function localFileShown(name, text, handle = null, opts = {}) {
  if (name) document.title = name;
  const old = document.getElementById('vd-local-note');
  if (old) old.remove();
  const refs = siblingReferences(text);
  if (refs.length && /^https?:$/.test(window.location.protocol)) {
    const note = document.createElement('p');
    note.id = 'vd-local-note';
    note.className = 'vd-local-note';
    note.setAttribute('role', 'note');
    note.textContent = 'This document refers to files next to it (' + refs.slice(0, 3).join(', ') + (refs.length > 3 ? ', …' : '') + '). A browser page can’t read that folder, so they don’t load here; the local vdoc Markdown opener shows them.';
    const doc = $('#vd-doc');
    doc.parentNode.insertBefore(note, doc);
  }
  if (pwa && handle && !opts.reload) pwa.watcher.watch(handle, null);
  else if (pwa && !handle && !opts.reload) pwa.watcher.stop();
}

let pwa = null;

// Show a File from a handle (launch, picker) through the same path as Open.
async function showHandleFile(file, handle, name, opts = {}) {
  if (!/\.(vdocmd|md|markdown|txt)$/i.test(file.name)) {
    showMessage(document.createTextNode('“' + file.name + '” is not a .vdocmd or .md file.'));
    return;
  }
  const text = await file.text();
  if (opts.reload && text === state.src && file.name === state.name) return;
  showMessage(null);
  setContext({ kind: 'file' });
  await showDocument(text, file.name);
  localFileShown(file.name, text, handle, opts);
}

// ---------------------------------------------------------------------------
// boot

function setRadio(name, value) {
  for (const r of $$(`input[name="${name}"]`)) r.checked = r.value === value;
}
function onRadio(name, fn) {
  for (const r of $$(`input[name="${name}"]`)) r.addEventListener('change', () => { if (r.checked) fn(r.value); });
}

const DENSITIES = ['compact', 'comfortable', 'spacious'];
const FONT_SIZES = ['small', 'medium', 'large'];
function applyDensity() {
  const d = lsGet(LS_DENSITY);
  const v = DENSITIES.includes(d) ? d : 'comfortable';
  document.documentElement.setAttribute('data-vd-density', v);
  setRadio('vd-density', v);
}
function applyFontSize() {
  const f = lsGet(LS_FONT);
  const v = FONT_SIZES.includes(f) ? f : 'medium';
  document.documentElement.setAttribute('data-vd-font', v);
  setRadio('vd-fontsize', v);
}

function readerPrintTheme() {
  const v = lsGet(LS_PRINT_THEME);
  return PRINT_THEMES.includes(v) ? v : null;
}

function resolvedPrintTheme() {
  return readerPrintTheme() || (state.docPrint && state.docPrint.theme) || 'keep';
}
function readerPrintOrient() {
  const v = lsGet(LS_PRINT_ORIENT);
  return v === 'portrait' || v === 'landscape' ? v : 'auto';
}
function resolvedPrintOrient() {
  const reader = readerPrintOrient();
  if (reader !== 'auto') return reader;
  return (state.docPrint && state.docPrint.orientation) || 'portrait';
}

function applyPrintSettings() {
  const html = document.documentElement;
  const p = state.docPrint || defaultPrint();
  html.setAttribute('data-vd-print-size', p.size);
  const orientation = resolvedPrintOrient();
  html.setAttribute('data-vd-print-orientation', orientation);
  setRadio('vd-print-orient', readerPrintOrient());
  html.setAttribute('data-vd-print-margins', p.margins);
  html.setAttribute('data-vd-print-pages', p.pageNumbers ? 'true' : 'false');
  const theme = resolvedPrintTheme();
  html.setAttribute('data-vd-print-theme', theme);
  setRadio('vd-print-theme', theme);
  let tag = document.getElementById('vd-print-page');
  if (!tag) {
    tag = document.createElement('style');
    tag.id = 'vd-print-page';
    document.head.appendChild(tag);
  }
  tag.textContent = pageCss({ ...p, orientation });
}

async function printDocument() {
  applyPrintSettings();
  const doc = $('#vd-doc');
  if (doc && !doc.hidden && $$('pre.mermaid, figure.vd-mermaid', doc).length) {
    try { await renderMermaid(doc); } catch { /* print the fallback */ }
  }
  window.print();
}

function remoteAlways() {
  return lsGet(LS_REMOTE_ALWAYS) === '1';
}

function docIdentity() {
  return state.srcUrl || state.name || 'document';
}

function urlSetHash(urls) {
  const s = [...new Set(urls)].sort().join('\n');
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return (h >>> 0).toString(16);
}

function rememberedApprovals(urls) {
  try {
    const all = JSON.parse(lsGet(LS_REMOTE_OK) || '{}');
    const rec = all[docIdentity()];
    if (!rec || rec.setHash !== urlSetHash(urls)) return [];
    return Array.isArray(rec.urls) ? rec.urls : [];
  } catch {
    return [];
  }
}

function saveRememberedApprovals(allUrls, approved) {
  let all = {};
  try { all = JSON.parse(lsGet(LS_REMOTE_OK) || '{}'); } catch { all = {}; }
  all[docIdentity()] = { setHash: urlSetHash(allUrls), urls: [...new Set(approved)].sort() };
  lsSet(LS_REMOTE_OK, JSON.stringify(all));
}

function remoteAllowed(url, allUrls) {
  if (remoteAlways()) return true;
  if (state.unsafeAll || state.unsafeUrls.has(url)) return true;
  return rememberedApprovals(allUrls).includes(url);
}

function approveRemote(urls) {
  for (const url of urls) state.unsafeUrls.add(url);
  const remember = $('#vd-safety-remember');
  if (remember && remember.checked) {
    const allUrls = (state.safetyItems || []).map((x) => x.url);
    const approved = [...new Set([...(rememberedApprovals(allUrls)), ...state.unsafeUrls, ...(state.unsafeAll ? allUrls : [])])];
    saveRememberedApprovals(allUrls, approved);
  }
  showDocument(state.src, state.name);
}

function maybeExpandSafety() {
  if (!(state.safetyItems || []).length) return;
  if (remoteAlways() || state.safetyIgnored) return;
  if (state.safetyItems.every((x) => x.loaded)) return;
  openLint({ focus: false });
}

function holdRemoteImages(html) {
  return String(html ?? '').replace(/<img\b[^>]*>/gi, (tag) => {
    const m = /\ssrc="([^"]*)"/i.exec(tag);
    if (!m || !isRemoteResource(m[1])) return tag;
    return tag.replace(/\ssrc="[^"]*"/i, ` data-vd-remote="${m[1].replace(/"/g, '')}"`);
  });
}

function isRemoteResource(src) {
  if (!/^https?:/i.test(src || '')) return false;
  try {
    return new URL(src).origin !== new URL(window.location.href).origin;
  } catch {
    return true;
  }
}

// Every remote image is blocked until the reader allows it, unless Always
// allow or a remembered approval for this document's current URL set applies.
// Blocked and loaded remote URLs are always listed in the Safety panel.
function gateRemoteResources(root) {
  const found = [];
  for (const img of $$('img', root)) {
    const src = (img.getAttribute('src') || img.getAttribute('data-vd-remote') || '').trim();
    if (!isRemoteResource(src)) continue;
    if (!found.includes(src)) found.push(src);
  }
  const items = [];
  for (const img of $$('img', root)) {
    const src = (img.getAttribute('src') || img.getAttribute('data-vd-remote') || '').trim();
    if (!isRemoteResource(src)) continue;
    const loaded = remoteAllowed(src, found);
    img.setAttribute('data-vd-remote', src);
    if (loaded) {
      img.setAttribute('src', src);
      img.classList.remove('vd-img-blocked');
    } else {
      img.removeAttribute('src');
      img.classList.add('vd-img-blocked');
    }
  }
  for (const url of found) items.push({ url, loaded: remoteAllowed(url, found) });
  state.safetyItems = items;
}

function initPrint() {
  applyPrintSettings();
  const btn = $('#vd-print');
  if (btn) btn.addEventListener('click', () => { printDocument(); });
  onRadio('vd-print-theme', (v) => {
    lsSet(LS_PRINT_THEME, PRINT_THEMES.includes(v) ? v : null);
    applyPrintSettings();
  });
  onRadio('vd-print-orient', (v) => {
    lsSet(LS_PRINT_ORIENT, v === 'portrait' || v === 'landscape' ? v : null);
    applyPrintSettings();
  });
  window.addEventListener('beforeprint', () => {
    applyPrintSettings();
    document.documentElement.setAttribute('data-vd-printing', 'true');
  });
  window.addEventListener('afterprint', () => {
    document.documentElement.removeAttribute('data-vd-printing');
  });
}

function initToolbar() {
  const sel = $('#vd-theme');
  sel.value = userTheme() || '';
  sel.addEventListener('change', () => {
    lsSet(LS_THEME, sel.value || null);
    if (sel.value && !isDarkTheme(sel.value)) lsSet(LS_LIGHT_THEME, sel.value);
    showMessage(null);
    applyTheme();
  });
  setRadio('vd-mode', currentMode());
  onRadio('vd-mode', (v) => {
    lsSet(LS_MODE, v === 'auto' ? null : v);
    applyTheme();
  });
  onRadio('vd-density', (v) => { lsSet(LS_DENSITY, v === 'comfortable' ? null : v); applyDensity(); });
  onRadio('vd-fontsize', (v) => { lsSet(LS_FONT, v === 'medium' ? null : v); applyFontSize(); });
  applyDensity();
  applyFontSize();
  try {
    const mq = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)');
    if (mq && mq.addEventListener) mq.addEventListener('change', () => { if (currentMode() === 'auto') applyTheme(); });
  } catch { /* no matchMedia */ }
  const input = $('#vd-file');
  if (!EDITOR) {
    $('#vd-open').addEventListener('click', () => input.click());
    input.addEventListener('change', () => readFiles(input.files));
  }
  const themeInput = $('#vd-theme-file');
  const addBtn = $('#vd-add-theme');
  if (addBtn && !SETTINGS.allowLocalThemes) addBtn.hidden = true;
  if (themeInput && addBtn && SETTINGS.allowLocalThemes) {
    addBtn.addEventListener('click', () => themeInput.click());
    themeInput.addEventListener('change', async () => {
      const files = Array.from(themeInput.files || []);
      await addThemeFiles(files);
      try { themeInput.value = ''; } catch { /* read-only in some browsers */ }
    });
  }
  $('#vd-warn').addEventListener('click', () => ($('#vd-lint').hidden ? openLint() : closeLint()));
  const loadAll = $('#vd-safety-load-all');
  if (loadAll) loadAll.addEventListener('click', () => {
    state.unsafeAll = true;
    approveRemote((state.safetyItems || []).map((x) => x.url));
  });
  const ignoreAll = $('#vd-safety-ignore-all');
  if (ignoreAll) ignoreAll.addEventListener('click', () => {
    state.safetyIgnored = true;
    closeLint();
    updateWarnings();
  });
  const always = $('#vd-remote-always');
  if (always) {
    always.checked = remoteAlways();
    always.addEventListener('change', () => {
      lsSet(LS_REMOTE_ALWAYS, always.checked ? '1' : null);
      if (state.src) showDocument(state.src, state.name);
    });
  }
  const clearRemote = $('#vd-remote-clear');
  if (clearRemote) clearRemote.addEventListener('click', () => {
    lsSet(LS_REMOTE_OK, null);
    state.unsafeAll = false;
    state.unsafeUrls = new Set();
    if (state.src) showDocument(state.src, state.name);
  });
  $('#vd-lint-close').addEventListener('click', () => {
    closeLint();
    $('#vd-warn').focus();
  });

  if (EDITOR) return;
  let depth = 0;
  window.addEventListener('dragenter', (e) => {
    e.preventDefault();
    depth++;
    document.body.classList.add('vd-dragging');
  });
  window.addEventListener('dragleave', () => {
    if (--depth <= 0) {
      depth = 0;
      document.body.classList.remove('vd-dragging');
    }
  });
  window.addEventListener('dragover', (e) => e.preventDefault());
  window.addEventListener('drop', (e) => {
    e.preventDefault();
    depth = 0;
    document.body.classList.remove('vd-dragging');
    readFiles(e.dataTransfer && e.dataTransfer.files);
  });
}

// ---------------------------------------------------------------------------
// Settings > Extensions (hosted viewer; decision settings-installed-extensions)
// The person picks a NAME.vdocmd-ext.json package. It is checked (never run),
// then a warning dialog names the extension and its blocks; only the Install
// button in that dialog stores it. Cancel, Escape or closing stores nothing.

function extMessage(text) {
  showMessage(text ? document.createTextNode(text) : null);
}

function refreshExtensionList() {
  const ul = $('#vd-ext-list');
  if (!ul) return;
  ul.replaceChildren();
  for (const e of installedExtensions()) {
    const name = String(e.manifest.name);
    const li = document.createElement('li');
    const label = document.createElement('label');
    label.className = 'vd-switch vd-set-name';
    const box = document.createElement('input');
    box.type = 'checkbox';
    box.checked = e.enabled !== false;
    box.setAttribute('data-vd-ext', name);
    box.addEventListener('change', () => {
      setInstalledEnabled(name, box.checked);
      extensionsChanged();
    });
    const text = document.createElement('span');
    text.textContent = name + ' ' + String(e.manifest.version || '');
    label.append(box, text);
    const rm = document.createElement('button');
    rm.type = 'button';
    rm.className = 'vd-btn vd-mini-btn';
    rm.textContent = 'Remove';
    rm.setAttribute('aria-label', `Remove extension ${name}`);
    rm.addEventListener('click', () => {
      removeInstalled(name);
      extensionsChanged();
      extMessage(`Removed the extension ${name}.`);
    });
    li.append(label, rm);
    ul.append(li);
  }
  if (!ul.children.length) {
    const li = document.createElement('li');
    li.className = 'vd-muted';
    li.textContent = 'No extensions installed.';
    ul.append(li);
  }
}

function extensionsChanged() {
  refreshExtensionList();
  if (state.src) showDocument(state.src, state.name);
}

// Shows the warning dialog; resolves true only when Install is clicked.
export function confirmInstall(checked, fileName) {
  const dlg = $('#vd-ext-confirm');
  if (!dlg) return Promise.resolve(false);
  $('#vd-ext-confirm-name').textContent = `${checked.manifest.name} ${checked.manifest.version}` + (checked.manifest.description ? ` — ${checked.manifest.description}` : '');
  $('#vd-ext-confirm-blocks').textContent = checked.blocks.map((b) => `::: ${b}`).join(', ');
  $('#vd-ext-confirm-file').textContent = fileName || '';
  return new Promise((resolve) => {
    const ok = $('#vd-ext-install');
    const cancel = $('#vd-ext-cancel');
    let settled = false;
    const finish = (v) => {
      if (settled) return;
      settled = true;
      ok.removeEventListener('click', onOk);
      cancel.removeEventListener('click', onCancel);
      dlg.removeEventListener('close', onCancel);
      dlg.removeEventListener('cancel', onCancel);
      if (typeof dlg.close === 'function' && dlg.open) dlg.close();
      dlg.removeAttribute('open');
      resolve(v);
    };
    const onOk = () => finish(true);
    const onCancel = () => finish(false);
    ok.addEventListener('click', onOk);
    cancel.addEventListener('click', onCancel);
    dlg.addEventListener('close', onCancel);
    dlg.addEventListener('cancel', onCancel);
    if (typeof dlg.showModal === 'function') {
      try {
        dlg.showModal();
      } catch {
        dlg.setAttribute('open', '');
      }
    } else dlg.setAttribute('open', '');
    cancel.focus();
  });
}

// One picked file: check, confirm, store. Returns the name or null.
export async function installExtensionFile(file) {
  if (!file) return null;
  let checked;
  try {
    checked = checkInstall(await file.text());
  } catch (e) {
    extMessage(`“${file.name}” was not installed: ${e.message}`);
    return null;
  }
  if (!(await confirmInstall(checked, file.name))) {
    extMessage(`${checked.manifest.name} was not installed.`);
    return null;
  }
  try {
    const r = await installExtension(checked);
    extensionsChanged();
    extMessage(`Installed ${r.name} ${r.version}. Its ::: ${r.name} blocks now render in a sandboxed frame in this browser.`);
    return r.name;
  } catch (e) {
    extMessage(`“${file.name}” was not installed: ${e.message}`);
    return null;
  }
}

function initExtensionSettings() {
  const group = $('#vd-ext-group');
  if (!group || !installSupported()) return;
  group.hidden = false;
  const input = $('#vd-ext-file');
  $('#vd-install-ext').addEventListener('click', () => input.click());
  input.addEventListener('change', async () => {
    const f = input.files && input.files[0];
    input.value = '';
    await installExtensionFile(f);
  });
  refreshExtensionList();
}

// Self-description (vdocmd describe): what this viewer actually has. Built
// from the live registry and theme list; plain data, shown as text only.
function currentDescription() {
  const themes = {};
  for (const [k, t] of Object.entries(BUILTIN_THEMES)) themes[k] = { description: 'built-in theme', tokens: t.tokens || t };
  for (const [k, t] of state.fileThemes) {
    if (!BARE_THEME_RE.test(k) || !t || typeof t !== 'object') continue;
    themes[k] = { description: typeof t.description === 'string' ? t.description : 'theme file', tokens: t.tokens && typeof t.tokens === 'object' ? t.tokens : {} };
  }
  const gen = document.querySelector('meta[name="generator"]');
  return describeFormat({ registry: pageExtensions(), themes, viewer: gen ? gen.getAttribute('content') : '' });
}
export function showGuide() {
  setContext({ kind: 'guide' });
  return showDocument(describeMarkdown(currentDescription()), 'vdoc Markdown format guide');
}
export function helpRequested(loc = window.location) {
  return new URLSearchParams(loc.search).has('help') || loc.hash === '#help';
}
function initDescribe() {
  try {
    Object.defineProperty(window, 'vdocmd', { value: Object.freeze({ describe: () => JSON.parse(JSON.stringify(currentDescription())), guide: () => describeMarkdown(currentDescription()) }), configurable: false });
    console.info('vdocmd: window.vdocmd.describe() returns the format guide of this viewer as JSON (blocks, options, warning codes, themes, extensions); add ?help to the address to read it.');
  } catch { /* already defined */ }
  const btn = $('#vd-guide');
  if (btn) btn.addEventListener('click', () => { const m = $('#vd-settings'); if (m) m.open = false; showGuide(); });
  window.addEventListener('hashchange', () => { if (window.location.hash === '#help') showGuide(); });
}

async function boot() {
  loadEmbeddedThemes();
  loadStoredThemes();
  refreshThemeOptions();
  refreshThemeCss();
  initToolbar();
  initPrint();
  initDemoSource();
  initSettings();
  initExtensionSettings();
  initDescribe();
  initShare();
  initAutoHideToolbar(window);
  applyTheme();
  if (helpRequested()) return showGuide();
  // ?src= wins over the page's own document, so SITE/?src=...
  // works on the homepage as well as on vdocmd-viewer.html
  const src = new URLSearchParams(window.location.search).get('src');
  if (src !== null) {
    if (await openSrcParam(src)) return;
  } else {
    const embedded = document.getElementById('vdocmd-src');
    if (embedded && embedded.textContent.trim()) {
      setContext({ kind: 'embedded' });
      return showDocument(unescapeEmbedded(embedded.textContent).replace(/^\n/, ''), embedded.getAttribute('data-name') || '');
    }
  }
  // a file launched by the installed web app may already be shown
  if ($('#vd-doc').hidden) {
    $('#vd-empty').hidden = false;
    const appPage = $('#vd-app-page');
    if (appPage) appPage.hidden = false;
  }
  updateWarnings();
}

pwa = initPwa({ showFile: showHandleFile, lsGet, lsSet });

boot();
