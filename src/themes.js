// Token themes (SPEC.md §9). Browser-safe: no fs.
//
// A theme is NAME.theme.json: a flat object of token values plus an optional
// "classes" object of theme-defined class words (§9.3). Documents only name a
// theme; they never supply CSS. Every value is validated (colors, lengths,
// font names, enum words) and compiled to CSS custom properties scoped to
// [data-vd-theme="ID"]. There is no raw CSS anywhere in a theme. An optional
// "styles" map adds allowlisted visual overrides, parsed and rebuilt, never
// passed through (see "safe style overrides" below).
//
//   validateTheme(json)            -> { tokens, classes, warnings }
//   compileThemeCss(id, theme)     -> css string (theme = validateTheme result)
//   resolveThemeRef(ref, resolver) -> { ref, id, origin: 'file'|'builtin'|'missing', theme }
//   BUILTIN_THEMES, BUILTIN_ALIASES, THEME_ICONS, TOKEN_NAMES

import { BUILTIN_WORDS, CORE_COLORS, CSS_NAMED_COLORS } from './spans.js';

// Built-in themes. These values mirror viewer/styles.css (a test keeps them
// in sync); file themes start from `clean`, or from `dark` when "dark": true.
const T = (o) => o;
export const BUILTIN_THEMES = {
  clean: T({
    bg: '#ffffff', surface: '#f7f8fa', 'surface-2': '#eef1f5', text: '#1f2328', muted: '#59636e', border: '#d8dee4',
    accent: '#0b5cc7', 'accent-soft': '#e7f0fd', 'on-accent': '#ffffff',
    info: '#0b5cc7', 'info-bg': '#eaf2fd', tip: '#6a3fc0', 'tip-bg': '#f3eefc',
    success: '#1a7f37', 'success-bg': '#e7f5eb', warning: '#8a5a00', 'warning-bg': '#fff5d9',
    danger: '#c4202c', 'danger-bg': '#fdecec', neutral: '#57606a', 'neutral-bg': '#eef1f5',
    dark: false,
  }),
  slate: T({
    bg: '#f3f5f8', surface: '#ffffff', 'surface-2': '#e7ebf0', text: '#1b2633', muted: '#4f5d6d', border: '#cdd5df',
    accent: '#2b5a8c', 'accent-soft': '#e3ebf5', 'on-accent': '#ffffff',
    info: '#2b5a8c', 'info-bg': '#e3ebf5', tip: '#5b47a8', 'tip-bg': '#ece9f7',
    success: '#24704a', 'success-bg': '#e2f1e9', warning: '#855b06', 'warning-bg': '#f8efd9',
    danger: '#b42335', 'danger-bg': '#f8e5e8', neutral: '#4f5d6d', 'neutral-bg': '#e7ebf0',
    dark: false,
  }),
  warm: T({
    bg: '#fbf7f0', surface: '#fffdf9', 'surface-2': '#f3eadc', text: '#2b2118', muted: '#67543f', border: '#e3d5c1',
    accent: '#a8431a', 'accent-soft': '#f8e6da', 'on-accent': '#ffffff',
    info: '#2f5f8a', 'info-bg': '#e9eff4', tip: '#7a3f8f', 'tip-bg': '#f4e9f3',
    success: '#3d6b21', 'success-bg': '#ecf2df', warning: '#8a5300', 'warning-bg': '#fbecd0',
    danger: '#b0281d', 'danger-bg': '#f9e3dd', neutral: '#67543f', 'neutral-bg': '#f1e8da',
    dark: false,
  }),
  dark: T({
    bg: '#0f1217', surface: '#171b22', 'surface-2': '#212833', text: '#e6e9ee', muted: '#a3adbb', border: '#2f3844',
    accent: '#78b6ff', 'accent-soft': '#15263c', 'on-accent': '#0f1217',
    info: '#78b6ff', 'info-bg': '#132339', tip: '#c0a8ff', 'tip-bg': '#221a3a',
    success: '#5ccf86', 'success-bg': '#11291b', warning: '#ecc057', 'warning-bg': '#2c2410',
    danger: '#ff8a80', 'danger-bg': '#351816', neutral: '#b3bcc8', 'neutral-bg': '#232a34',
    dark: true,
  }),
  playful: T({
    bg: '#fff7fb', surface: '#ffffff', 'surface-2': '#ffe8f2', text: '#3b2a36', muted: '#7a5d6c', border: '#f0c9da',
    accent: '#ab296a', 'accent-soft': '#ffe0ef', 'on-accent': '#ffffff',
    info: '#0b6bcb', 'info-bg': '#e7f2ff', tip: '#7a3fb0', 'tip-bg': '#f4e9ff',
    success: '#196e3d', 'success-bg': '#e5f7ec', warning: '#9a5b00', 'warning-bg': '#fff3d6',
    danger: '#c4202c', 'danger-bg': '#fdecee', neutral: '#7a5d6c', 'neutral-bg': '#f8eaf1',
    dark: false,
  }),
};
export const BUILTIN_ALIASES = { default: 'clean', light: 'clean' };

// Built-in printable theme: tokens plus allowlisted styles. Compiled like a
// file theme so the playful look never depends on document CSS.
export const BUILTIN_THEME_JSON = {
  playful: {
    bg: '#fff7fb', surface: '#ffffff', 'surface-2': '#ffe8f2', text: '#3b2a36', muted: '#7a5d6c', border: '#f0c9da',
    accent: '#ab296a', 'accent-soft': '#ffe0ef', 'on-accent': '#ffffff',
    info: '#0b6bcb', 'info-bg': '#e7f2ff', tip: '#7a3fb0', 'tip-bg': '#f4e9ff',
    success: '#196e3d', 'success-bg': '#e5f7ec', warning: '#9a5b00', 'warning-bg': '#fff3d6',
    danger: '#c4202c', 'danger-bg': '#fdecee', neutral: '#7a5d6c', 'neutral-bg': '#f8eaf1',
    radius: '18px', 'check-shape': 'circle', 'check-size': '1.15em',
    'heading-font': 'rounded', font: 'friendly',
    'heading-weight': '800', 'base-size': '16px', 'line-height': '1.55', 'content-width': '980px',
    density: 'comfortable',
    'callout-style': 'soft',
    styles: {
      '.vd-doc h1': { 'letter-spacing': '-0.02em', 'margin-bottom': '0.35em' },
      '.vd-child, .vd-callout, .vd-figure, .vd-table, .vd-section': { 'border-radius': '18px' },
      '.vd-child': { background: 'var(--vd-surface)', border: '1px solid var(--vd-border)', padding: '0 0 12px', 'box-shadow': '0 6px 18px rgba(214,51,132,.08)', overflow: 'hidden' },
      '.vd-label': { background: 'var(--vd-accent-soft)', color: 'var(--vd-accent)', padding: '8px 14px', margin: '0 0 10px', 'font-weight': '800' },
      '.vd-child-body': { padding: '0 14px' },
      '.vd-cards .vd-child ul': { columns: '2' },
      '.vd-callout': { padding: '12px 16px', 'border-radius': '18px' },
      '.vd-callout ul': { columns: '2' },
      '.vd-table th, th': { background: 'var(--vd-accent-soft)', color: 'var(--vd-accent)', 'text-align': 'center', 'font-weight': '800' },
      '.vd-table td, td': { 'text-align': 'center', 'vertical-align': 'middle' },
      '.vd-table td:first-child, td:first-child': { 'text-align': 'left', 'font-weight': '700' },
      'li.vd-task': { 'margin-bottom': '0.28em' },
      '.vd-check': { width: '1.25em', height: '1.25em', 'border-radius': '999px', 'border-width': '2px', 'border-color': 'var(--vd-accent)' },
      '.vd-check-cell': { width: '1.45em', height: '1.45em' },
      '.vd-check[data-checked="true"]': { background: 'var(--vd-accent)' },
      '.vd-icon': { color: 'var(--vd-accent)', width: '1.15em', height: '1.15em' },
    },
    dark: {
      bg: '#1b1420', surface: '#261c2c', 'surface-2': '#332438', text: '#f8eef4', muted: '#d2b8c6', border: '#5a3d4e',
      accent: '#ff8dc4', 'accent-soft': '#3a2434', 'on-accent': '#1b1420',
      info: '#8ec5ff', 'info-bg': '#1c2c40', tip: '#d7b6ff', 'tip-bg': '#2c2140',
      success: '#7ddea4', 'success-bg': '#1b3326', warning: '#f0c36a', 'warning-bg': '#3a2e16',
      danger: '#ff9aa2', 'danger-bg': '#3a1d24', neutral: '#d2b8c6', 'neutral-bg': '#332438',
      styles: {
        '.vd-child': { 'box-shadow': '0 6px 18px rgba(0,0,0,.28)' },
      },
    },
    print: {
      'base-size': '14px',
      'line-height': '1.35',
      styles: {
        '.vd-child': { 'break-inside': 'avoid', padding: '0 0 8px' },
        '.vd-label': { padding: '6px 12px', margin: '0 0 6px' },
        '.vd-callout': { padding: '8px 12px' },
        '.vd-lines': { 'break-inside': 'avoid' },
        h1: { 'margin-bottom': '0.2em' },
      },
    },
  },
};

export function builtinThemeName(name) {
  const n = String(name || '').toLowerCase();
  if (n in BUILTIN_THEMES) return n;
  if (n in BUILTIN_ALIASES) return BUILTIN_ALIASES[n];
  return null;
}

// Badge defaults (§7.2) shared by every built-in theme.
export const BADGE_DEFAULTS = { 'badge-shape': 'pill', 'badge-style': 'outline', 'badge-size': 'sm', 'badge-weight': '600', 'badge-case': 'none' };

// ---- token table (§9.2) -----------------------------------------------------

const SEMANTIC = ['info', 'tip', 'success', 'warning', 'danger', 'neutral'];
const PALETTE = ['red', 'green', 'yellow', 'blue', 'purple', 'gray'];
const COLOR_TOKENS = ['bg', 'surface', 'surface-2', 'text', 'muted', 'border', 'accent', 'accent-soft', 'on-accent'];
for (const n of [...SEMANTIC, ...PALETTE]) COLOR_TOKENS.push(n, `${n}-bg`);
// Foreground tokens held to the contrast floor against bg and surface.
const FG_TOKENS = ['text', 'muted', 'accent', ...SEMANTIC, ...PALETTE];

const ENUMS = {
  density: ['compact', 'comfortable', 'spacious'],
  'badge-shape': ['pill', 'rounded', 'square'],
  'badge-style': ['outline', 'soft', 'solid'],
  'badge-size': ['xs', 'sm', 'md'],
  'badge-case': ['none', 'upper'],
  'check-shape': ['circle', 'rounded', 'square'],
};

export const TOKEN_NAMES = [...COLOR_TOKENS, 'font', 'mono-font', 'radius', 'density', 'dark', 'badge-shape', 'badge-style', 'badge-size', 'badge-weight', 'badge-case', 'check-shape', 'check-size', 'heading-font', 'heading-weight', 'base-size', 'line-height', 'content-width'];
export const CHECK_RADIUS = { circle: '999px', rounded: '6px', square: '0' };

// Metadata keys a theme file may carry; they have no effect.
const META_KEYS = new Set(['$schema', 'name', 'description']);

// Built-in icon set for theme class words (§9.3 `icon`). Names map to plain
// Unicode symbols, so no fonts or images are fetched.
export const THEME_ICONS = {
  check: '✓', cross: '✗', x: '✗', warning: '⚠', info: 'ℹ', star: '★', flag: '⚑', dot: '●', circle: '○',
  square: '■', diamond: '◆', heart: '♥', bolt: 'ϟ', clock: '◷', lock: '⚿', 'arrow-up': '↑', 'arrow-down': '↓',
  'arrow-right': '→', plus: '+', minus: '−', question: '?', pin: '⚲',
};

export const CLASS_PROPS = ['color', 'background', 'border', 'radius', 'icon', 'weight'];

// ---- value validation ---------------------------------------------------------

// Colors are #rgb, #rrggbb or rgb(r, g, b). CSS color names are document
// words (§7.2); theme files use exact values so contrast can be checked.
export function parseColor(v) {
  const s = String(v).trim();
  let m = /^#([0-9a-f]{3})$/i.exec(s);
  if (m) return m[1].split('').map((c) => parseInt(c + c, 16));
  m = /^#([0-9a-f]{6})$/i.exec(s);
  if (m) return [0, 2, 4].map((i) => parseInt(m[1].slice(i, i + 2), 16));
  m = /^rgb\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})\s*\)$/i.exec(s);
  if (m && [m[1], m[2], m[3]].every((x) => +x <= 255)) return [+m[1], +m[2], +m[3]];
  return null;
}
const hex = (c) => '#' + c.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('');

function lum([r, g, b]) {
  const f = (v) => {
    v /= 255;
    return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
}
export function contrastRatio(a, b) {
  const la = lum(a);
  const lb = lum(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}
export const CONTRAST_FLOOR = 4.5; // WCAG AA for body text

// Move fg toward black or white until it meets the floor against every bg.
// Both directions are tried; the one that meets the floor in fewer steps
// wins (for a mid-gray background only one direction can reach 4.5:1).
export function meetFloor(fg, bgs) {
  const worst = (c) => Math.min(...bgs.map((b) => contrastRatio(c, b)));
  const walk = (target) => {
    let c = fg;
    let k = 0;
    for (; k < 30 && worst(c) < CONTRAST_FLOOR; k++) c = c.map((v, i) => v + (target[i] - v) * 0.2);
    c = c.map((v) => Math.round(v));
    return { c, ok: worst(c) >= CONTRAST_FLOOR, k };
  };
  const [a, b] = lum(bgs[0]) < 0.5 ? [walk([255, 255, 255]), walk([0, 0, 0])] : [walk([0, 0, 0]), walk([255, 255, 255])];
  if (a.ok && (!b.ok || a.k <= b.k)) return a.c;
  if (b.ok) return b.c;
  return worst(a.c) >= worst(b.c) ? a.c : b.c;
}

const LENGTH_RE = /^(0|\d{1,3}(\.\d{1,3})?(px|em|rem))$/;
const GENERIC_FONTS = new Set(['serif', 'sans-serif', 'monospace', 'cursive', 'fantasy', 'system-ui', 'ui-serif', 'ui-sans-serif', 'ui-monospace', 'ui-rounded', 'emoji', 'math']);

// Font family list: names of letters, digits, spaces and hyphens, separated by
// commas. Re-emitted with our own quoting, so a value can never break out.
// Bundled OFL faces. Themes may name these aliases instead of a family list.
export const FONT_ALIASES = {
  rounded: '"Fredoka", "Nunito", sans-serif',
  friendly: '"Nunito", sans-serif',
};

export function parseFontList(v) {
  if (typeof v !== 'string' || v.length > 300) return null;
  const fams = v.split(',').map((f) => f.trim().replace(/^(["'])(.*)\1$/, '$2').trim());
  if (!fams.length || fams.some((f) => !/^[A-Za-z0-9][A-Za-z0-9 -]{0,63}$/.test(f))) return null;
  return fams.map((f) => (GENERIC_FONTS.has(f.toLowerCase()) ? f.toLowerCase() : `"${f}"`)).join(', ');
}

function parseWeight(v) {
  const s = String(v).trim().toLowerCase();
  if (s === 'normal' || s === 'bold') return s;
  if (/^[1-9]00$/.test(s)) return s;
  return null;
}

// border: "1px #0b6bcb", "#0b6bcb" (1px) or "2px solid #0b6bcb".
function parseBorder(v) {
  const parts = String(v).trim().split(/\s+/);
  let width = '1px';
  let color = null;
  for (const p of parts) {
    if (LENGTH_RE.test(p)) width = p;
    else if (p === 'solid') continue;
    else if (parseColor(p)) color = parseColor(p);
    else return null;
  }
  return color ? { width, color } : null;
}

// A theme class word: lowercase letters, digits and hyphens, not a built-in
// word or a CSS color name (those always keep their built-in meaning).
export function isClassWordName(n) {
  return /^[a-z][a-z0-9-]{0,31}$/.test(n) && !BUILTIN_WORDS.has(n) && !(n in CORE_COLORS) && !CSS_NAMED_COLORS.has(n);
}

// ---- validateTheme -------------------------------------------------------------

export function validateTheme(json) {
  const warnings = [];
  const tokens = {};
  const classes = {};
  const warn = (m) => warnings.push(m);
  if (!json || typeof json !== 'object' || Array.isArray(json)) {
    warn('a theme file must be a JSON object of tokens');
    return { tokens, classes, warnings, styles: [], calloutStyle: null };
  }
  const modes = {};
  for (const m of ['light', 'dark']) {
    if (json[m] === undefined) continue;
    // "dark": true / false is the older token saying the theme's colors are dark.
    if (m === 'dark' && typeof json[m] === 'boolean') continue;
    if (!json[m] || typeof json[m] !== 'object' || Array.isArray(json[m])) {
      warn('"' + m + '" must be an object of tokens (and optional "classes") for ' + m + ' mode; ignored');
      continue;
    }
    const sub = { ...json[m] };
    delete sub.light;
    delete sub.dark;
    const v = validateTheme(sub);
    for (const w of v.warnings) warn('"' + m + '": ' + w);
    modes[m] = v;
  }
  for (const [k, raw] of Object.entries(json)) {
    if (META_KEYS.has(k)) continue;
    if (k === 'classes' || k === 'light' || k === 'print' || (k === 'dark' && typeof raw !== 'boolean')) continue;
    if (k === 'styles' || k === 'callout-style') continue;
    if (!TOKEN_NAMES.includes(k)) {
      warn(`unknown token "${k}" ignored`);
      continue;
    }
    if (COLOR_TOKENS.includes(k)) {
      const c = typeof raw === 'string' ? parseColor(raw) : null;
      if (!c) warn(`token "${k}": "${raw}" is not a color (#rgb, #rrggbb or rgb(r, g, b)); ignored`);
      else tokens[k] = hex(c);
    } else if (k === 'font' || k === 'mono-font' || k === 'heading-font') {
      const alias = typeof raw === 'string' ? FONT_ALIASES[raw.trim().toLowerCase()] : null;
      const f = alias || parseFontList(raw);
      if (!f) warn(`token "${k}": "${raw}" is not a list of font names; ignored`);
      else tokens[k] = f;
    } else if (k === 'radius' || k === 'check-size') {
      if (typeof raw === 'string' && LENGTH_RE.test(raw.trim())) {
        const n = parseFloat(raw);
        if (k === 'check-size' && n > 48) warn(`token "check-size": "${raw}" is larger than 48px; ignored`);
        else tokens[k] = raw.trim();
      } else warn(`token "${k}": "${raw}" is not a length (px, em or rem); ignored`);
    } else if (k === 'base-size') {
      if (typeof raw === 'string' && LENGTH_RE.test(raw.trim()) && parseFloat(raw) >= 14) tokens[k] = raw.trim();
      else warn(`token "base-size": "${raw}" must be a length of at least 14px; ignored`);
    } else if (k === 'content-width') {
      if (typeof raw === 'string' && /^(0|\d{1,4}(\.\d{1,3})?(px|em|rem))$/.test(raw.trim()) && parseFloat(raw) <= 1400 && parseFloat(raw) >= 320) tokens[k] = raw.trim();
      else warn(`token "content-width": "${raw}" must be a length from 320px to 1400px; ignored`);
    } else if (k === 'line-height') {
      const n = Number(raw);
      if (Number.isFinite(n) && n >= 1.2 && n <= 2) tokens[k] = String(n);
      else warn(`token "line-height": "${raw}" must be a number from 1.2 to 2; ignored`);
    } else if (k === 'heading-weight') {
      const w = parseWeight(raw);
      if (!w) warn(`token "heading-weight": "${raw}" is not a font weight; ignored`);
      else tokens[k] = w;
    } else if (k === 'dark') {
      if (typeof raw === 'boolean') tokens.dark = raw;
      else warn('token "dark" must be true or false; ignored');
    } else if (k === 'badge-weight') {
      const w = parseWeight(raw);
      if (!w) warn(`token "badge-weight": "${raw}" is not a font weight; ignored`);
      else tokens[k] = w;
    } else if (ENUMS[k]) {
      const s = String(raw).toLowerCase();
      if (!ENUMS[k].includes(s)) warn(`token "${k}": "${raw}" must be one of ${ENUMS[k].join(', ')}; ignored`);
      else tokens[k] = s;
    }
  }
  const cls = json.classes;
  if (cls !== undefined) {
    if (!cls || typeof cls !== 'object' || Array.isArray(cls)) warn('"classes" must be an object of class words');
    else {
      for (const [name, def] of Object.entries(cls)) {
        const n = name.toLowerCase();
        if (!isClassWordName(n)) {
          warn(`class word "${name}" ignored: use lowercase letters, digits and hyphens, and not a built-in word or CSS color name`);
          continue;
        }
        if (!def || typeof def !== 'object' || Array.isArray(def)) {
          warn(`class word "${name}" must be an object of properties`);
          continue;
        }
        const out = {};
        for (const [p, v] of Object.entries(def)) {
          if (!CLASS_PROPS.includes(p)) {
            warn(`class word "${name}": property "${p}" is not allowed (${CLASS_PROPS.join(', ')}); ignored`);
            continue;
          }
          if (p === 'color' || p === 'background') {
            const c = typeof v === 'string' ? parseColor(v) : null;
            if (c) out[p] = c;
            else warn(`class word "${name}": ${p} "${v}" is not a color; ignored`);
          } else if (p === 'border') {
            const b = parseBorder(v);
            if (b) out.border = b;
            else warn(`class word "${name}": border "${v}" must be "[width] color"; ignored`);
          } else if (p === 'radius') {
            if (typeof v === 'string' && LENGTH_RE.test(v.trim())) out.radius = v.trim();
            else warn(`class word "${name}": radius "${v}" is not a length; ignored`);
          } else if (p === 'icon') {
            const i = String(v).toLowerCase();
            if (i in THEME_ICONS) out.icon = i;
            else warn(`class word "${name}": unknown icon "${v}" (${Object.keys(THEME_ICONS).join(', ')}); ignored`);
          } else if (p === 'weight') {
            const w = parseWeight(v);
            if (w) out.weight = w;
            else warn(`class word "${name}": weight "${v}" is not a font weight; ignored`);
          }
        }
        classes[n] = out;
      }
    }
  }
  const styles = json.styles !== undefined ? validateStyles(json.styles, warn) : [];
  let calloutStyle = null;
  if (json['callout-style'] !== undefined) {
    const cs = String(json['callout-style']).toLowerCase();
    if (CALLOUT_STYLES.includes(cs)) calloutStyle = cs;
    else warn(`token "callout-style": "${json['callout-style']}" must be one of ${CALLOUT_STYLES.join(', ')}; ignored`);
  }
  for (const m of ['light', 'dark']) {
  }

  // Contrast floor (§9.1): foreground tokens against bg and surface; class
  // word colors against their own background, or the page background.
  const base = BUILTIN_THEMES[tokens.dark || (tokens.bg && lum(parseColor(tokens.bg)) < 0.5) ? 'dark' : 'clean'];
  const bg = parseColor(tokens.bg || base.bg);
  const surface = parseColor(tokens.surface || base.surface);
  for (const k of FG_TOKENS) {
    if (!tokens[k]) continue;
    const c = parseColor(tokens[k]);
    if (Math.min(contrastRatio(c, bg), contrastRatio(c, surface)) < CONTRAST_FLOOR) {
      const fixed = hex(meetFloor(c, [bg, surface]));
      warn(`token "${k}" ${tokens[k]} is below the ${CONTRAST_FLOOR}:1 contrast floor; adjusted to ${fixed}`);
      tokens[k] = fixed;
    }
  }
  for (const [n, d] of Object.entries(classes)) {
    if (!d.color) continue;
    const against = d.background ? [d.background] : [bg, surface];
    if (Math.min(...against.map((b) => contrastRatio(d.color, b))) < CONTRAST_FLOOR) {
      const fixed = meetFloor(d.color, against);
      warn(`class word "${n}": color ${hex(d.color)} is below the ${CONTRAST_FLOOR}:1 contrast floor; adjusted to ${hex(fixed)}`);
      d.color = fixed;
    }
  }
  const result = { tokens, classes, warnings, styles, calloutStyle };
  result.modeStyles = {
    light: modes.light ? { styles: modes.light.styles || [], calloutStyle: modes.light.calloutStyle || null } : null,
    dark: modes.dark ? { styles: modes.dark.styles || [], calloutStyle: modes.dark.calloutStyle || null } : null,
  };
  result.modes = resolveModes(result, modes);
  result.print = null;
  if (json.print !== undefined) {
    if (!json.print || typeof json.print !== 'object' || Array.isArray(json.print)) warn('"print" must be an object of tokens and optional styles; ignored');
    else {
      const sub = { ...json.print };
      delete sub.light;
      delete sub.dark;
      delete sub.print;
      const v = validateTheme(sub);
      for (const w of v.warnings) warn('"print": ' + w);
      result.print = v;
    }
  }
  return result;
}


// ---- light and dark variants ------------------------------------------------
// Mode (Auto / Light / Dark) is the reader's choice; a theme supplies colors for
// both modes. A theme may give "light" and "dark" sections. A missing variant is
// derived from the built-in palette: neutral surfaces and text come from the
// base palette of that mode, and accent, semantic and palette colors keep their
// hue but move to a tone that reads on that mode's background.

const HUE_KEYS = ['accent', 'accent-soft', ...SEMANTIC, ...SEMANTIC.map((n) => n + '-bg'), ...PALETTE, ...PALETTE.map((n) => n + '-bg')];

function rgbToHsl([r, g, b]) {
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const sat = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h;
  if (max === r) h = (g - b) / d + (g < b ? 6 : 0);
  else if (max === g) h = (b - r) / d + 2;
  else h = (r - g) / d + 4;
  return [h / 6, sat, l];
}
function hslToRgb([h, sat, l]) {
  if (sat === 0) return [l * 255, l * 255, l * 255].map(Math.round);
  const q = l < 0.5 ? l * (1 + sat) : l + sat - l * sat;
  const p = 2 * l - q;
  const f = (t) => {
    if (t < 0) t += 1;
    if (t > 1) t -= 1;
    if (t < 1 / 6) return p + (q - p) * 6 * t;
    if (t < 1 / 2) return q;
    if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
    return p;
  };
  return [f(h + 1 / 3), f(h), f(h - 1 / 3)].map((v) => Math.round(v * 255));
}
function mixRgb(a, b, t) {
  return a.map((v, i) => Math.round(v + (b[i] - v) * t));
}
function fgTone(c, mode) {
  const [h, sat, l] = rgbToHsl(c);
  const nl = mode === 'dark' ? Math.max(l, 0.72) : Math.min(l, 0.36);
  return hslToRgb([h, sat, nl]);
}
function bgTone(c, mode, pageBg) {
  return mixRgb(pageBg, fgTone(c, mode), mode === 'dark' ? 0.16 : 0.12);
}
function isBgKey(k) {
  return k.endsWith('-bg') || k === 'accent-soft';
}

function fullTokens(partial, baseName) {
  const base = BUILTIN_THEMES[baseName];
  const out = {};
  for (const [k, v] of Object.entries(base)) if (k !== 'dark') out[k] = v;
  for (const k of COLOR_TOKENS) if (partial[k]) out[k] = partial[k];
  if (partial.accent && !partial['accent-soft']) out['accent-soft'] = hex(mixRgb(parseColor(out.bg), parseColor(partial.accent), 0.12));
  return out;
}

function floor(c, against) {
  return Math.min(...against.map((b) => contrastRatio(c, b))) < CONTRAST_FLOOR ? meetFloor(c, against) : c;
}

function deriveVariant(src, classes, mode) {
  const baseName = mode === 'dark' ? 'dark' : 'clean';
  const base = BUILTIN_THEMES[baseName];
  const out = {};
  for (const [k, v] of Object.entries(base)) if (k !== 'dark') out[k] = v;
  const pageBg = parseColor(base.bg);
  const surface = parseColor(base.surface);
  for (const k of HUE_KEYS) {
    if (!src[k]) continue;
    // A soft background takes its hue from its foreground partner (accent,
    // info, red, ...), because authored soft backgrounds are often near-white.
    const partner = k === 'accent-soft' ? 'accent' : k.endsWith('-bg') ? k.slice(0, -3) : null;
    const c = parseColor(partner && src[partner] ? src[partner] : src[k]);
    out[k] = hex(isBgKey(k) ? bgTone(c, mode, pageBg) : fgTone(c, mode));
  }
  if (src.accent && !src['accent-soft']) out['accent-soft'] = hex(bgTone(parseColor(src.accent), mode, pageBg));
  // A theme that sets its own page background keeps a hint of its color in the
  // other mode: the base surfaces are tinted with the theme's accent (or its
  // background hue), so a themed section stays distinct from the page.
  const other = BUILTIN_THEMES[mode === 'dark' ? 'clean' : 'dark'];
  if (src.bg && src.bg !== other.bg) {
    const tint = fgTone(parseColor(src.accent || src.bg), mode);
    const k = mode === 'dark' ? 0.1 : 0.06;
    out.bg = hex(mixRgb(pageBg, tint, k));
    out.surface = hex(mixRgb(parseColor(base.surface), tint, k));
    out['surface-2'] = hex(mixRgb(parseColor(base['surface-2']), tint, k));
    out.border = hex(mixRgb(parseColor(base.border), tint, k * 2));
  }
  for (const k of FG_TOKENS) if (out[k]) out[k] = hex(floor(parseColor(out[k]), [parseColor(out.bg), parseColor(out.surface)]));
  const cls = {};
  for (const [n, d] of Object.entries(classes || {})) {
    const o = { ...d };
    if (d.background) o.background = bgTone(d.background, mode, pageBg);
    if (d.color) {
      let c = fgTone(d.color, mode);
      if (d.background && contrastRatio(d.color, d.background) >= CONTRAST_FLOOR && lum(d.color) > 0.6 && mode === 'dark') {
        c = o.background && lum(o.background) < 0.4 ? d.color : parseColor(base.text);
      }
      o.color = floor(c, o.background ? [o.background] : [pageBg, surface]);
    }
    if (d.border) o.border = { ...d.border, color: fgTone(d.border.color, mode) };
    cls[n] = o;
  }
  return { tokens: out, classes: cls };
}

function looksDark(t) {
  return t.dark === true || (!!t.bg && lum(parseColor(t.bg)) < 0.5);
}

function explicitVariant(merged, classes) {
  return { tokens: fullTokens(merged, looksDark(merged) ? 'dark' : 'clean'), classes };
}

function resolveModes(result, modes) {
  const top = result.tokens;
  const out = {};
  for (const mode of ['light', 'dark']) {
    const other = mode === 'dark' ? 'light' : 'dark';
    if (modes[mode]) {
      out[mode] = explicitVariant({ ...top, ...modes[mode].tokens }, { ...result.classes, ...modes[mode].classes });
      continue;
    }
    // Top-level colors already belong to this mode: keep them even when the
    // other mode has its own section. A theme with no top-level colors still
    // derives the missing mode from the section that was written.
    if (COLOR_TOKENS.some((k) => top[k]) && looksDark(top) === (mode === 'dark')) {
      out[mode] = explicitVariant(top, result.classes);
      continue;
    }
    if (modes[other]) {
      const src = { ...top, ...modes[other].tokens };
      const cls = { ...result.classes, ...modes[other].classes };
      if (looksDark(src) === (mode === 'dark')) out[mode] = explicitVariant(src, cls);
      else out[mode] = deriveVariant(src, cls, mode);
      continue;
    }
    if (looksDark(top) === (mode === 'dark')) out[mode] = explicitVariant(top, result.classes);
    else out[mode] = deriveVariant(top, result.classes, mode);
  }
  return out;
}

// ---- CSS ---------------------------------------------------------------------

const BADGE_RADIUS = { pill: '999px', rounded: '4px', square: '0' };
const BADGE_SIZE = { xs: '.7em', sm: '.8em', md: '.9em' };

const cssString = (s) => '"' + [...s].map((ch) => '\\' + ch.codePointAt(0).toString(16) + ' ').join('') + '"';

// Theme ids are bare names or relative paths ([\w./-]); they go inside a
// quoted attribute selector, so only those characters are allowed.
export function themeIdOf(ref) {
  const s = String(ref || '').replace(/^\.\//, '');
  return /^[\w./-]+$/.test(s) ? s.toLowerCase() : null;
}

const DENSITY_SCALE = {
  compact: '--vd-sy-1:2px;--vd-sy-2:4px;--vd-sy-3:8px;--vd-sy-4:12px;--vd-sy-5:16px;--vd-sy-6:16px;--vd-sy-8:24px;--vd-sx-2:6px;--vd-sx-3:8px;--vd-sx-4:12px;--vd-sx-5:16px;--vd-sx-6:20px;--vd-page-x:12px;--vd-page-y:20px;--vd-lh:1.45;--vd-gap:12px',
  comfortable: '--vd-sy-1:4px;--vd-sy-2:8px;--vd-sy-3:12px;--vd-sy-4:16px;--vd-sy-5:20px;--vd-sy-6:24px;--vd-sy-8:32px;--vd-sx-2:8px;--vd-sx-3:12px;--vd-sx-4:16px;--vd-sx-5:20px;--vd-sx-6:24px;--vd-page-x:24px;--vd-page-y:32px;--vd-lh:1.6;--vd-gap:16px',
  spacious: '--vd-sy-1:6px;--vd-sy-2:12px;--vd-sy-3:16px;--vd-sy-4:20px;--vd-sy-5:24px;--vd-sy-6:32px;--vd-sy-8:40px;--vd-sx-2:10px;--vd-sx-3:16px;--vd-sx-4:20px;--vd-sx-5:24px;--vd-sx-6:32px;--vd-page-x:32px;--vd-page-y:40px;--vd-lh:1.75;--vd-gap:24px',
};
const decl = (vars) => Object.entries(vars).map(([k, v]) => `${k}:${v}`).join(';');

function themeVars(t, classes) {
  const vars = {};
  for (const [k, v] of Object.entries(t)) if (k !== 'dark') vars[`--vd-${k}`] = v;
  for (const [n, d] of Object.entries(classes || {})) {
    if (d.color) vars[`--vd-cw-${n}-color`] = hex(d.color);
    if (d.background) vars[`--vd-cw-${n}-bg`] = hex(d.background);
    if (d.border) vars[`--vd-cw-${n}-border`] = `${d.border.width} solid ${hex(d.border.color)}`;
    if (d.radius) vars[`--vd-cw-${n}-radius`] = d.radius;
    if (d.weight) vars[`--vd-cw-${n}-weight`] = d.weight;
    if (d.icon) vars[`--vd-cw-${n}-icon`] = cssString(THEME_ICONS[d.icon] + ' ');
    if (d.background || d.border) vars[`--vd-cw-${n}-pad`] = '0 .35em';
  }
  return vars;
}

// A theme compiles to a light block and a dark block. The dark block applies
// when the resolved appearance (data-vd-scheme on <html>) is dark.
export function compileThemeCss(id, theme) {
  if (!/^[\w./-]+$/.test(id)) throw new Error(`invalid theme id ${id}`);
  const t = theme.tokens || {};
  const modes = theme.modes || resolveModes({ tokens: t, classes: theme.classes || {} }, {});
  const vars = themeVars(modes.light.tokens, modes.light.classes);
  if (t.font) vars['--vd-font'] = t.font;
  if (t['mono-font']) vars['--vd-mono'] = t['mono-font'];
  if (t.radius) vars['--vd-radius'] = t.radius;
  if (t['heading-font']) vars['--vd-heading-font'] = t['heading-font'];
  if (t['heading-weight']) vars['--vd-heading-weight'] = t['heading-weight'];
  if (t['base-size']) vars['--vd-base-size'] = t['base-size'];
  if (t['line-height']) vars['--vd-line-height'] = t['line-height'];
  if (t['content-width']) vars['--vd-content-width'] = t['content-width'];
  if (t['check-size']) vars['--vd-check-size'] = t['check-size'];
  if (t['check-shape'] && CHECK_RADIUS[t['check-shape']]) vars['--vd-check-radius'] = CHECK_RADIUS[t['check-shape']];
  const b = { ...BADGE_DEFAULTS, ...pick(t, Object.keys(BADGE_DEFAULTS)) };
  vars['--vd-badge-radius'] = BADGE_RADIUS[b['badge-shape']];
  vars['--vd-badge-size'] = BADGE_SIZE[b['badge-size']];
  vars['--vd-badge-weight'] = b['badge-weight'];
  vars['--vd-badge-case'] = b['badge-case'] === 'upper' ? 'uppercase' : 'none';
  const sel = `[data-vd-theme="${id}"]`;
  let css = `${sel}{${decl(vars)};color-scheme:light}\n`;
  const dvars = themeVars(modes.dark.tokens, modes.dark.classes);
  const dsel = `:root[data-vd-scheme="dark"] ${sel},:root[data-vd-scheme="dark"]${sel}`;
  css += `${dsel}{${decl(dvars)};color-scheme:dark}\n`;
  if (t.density && DENSITY_SCALE[t.density]) css += `${sel}{${DENSITY_SCALE[t.density]}}\n`;
  // badge look (§7.2); outline is the default in viewer/styles.css
  if (b['badge-style'] === 'soft') css += `${sel} .vd-badge{border-color:transparent}\n`;
  if (b['badge-style'] === 'solid') css += `${sel} .vd-badge{background:var(--vd-span-color);color:var(--vd-bg)}\n`;
  if (b['badge-style'] === 'outline') css += `${sel} .vd-badge{background:var(--vd-span-bg);border-color:var(--vd-span-color);color:var(--vd-span-color)}\n`;
  css += classWordCss(Object.keys(theme.classes || {}));
  css += styleOverrideCss(id, theme);
  if (theme.print) css += compilePrintCss(id, theme.print);
  return css;
}

function compilePrintCss(id, printed) {
  const sel = `[data-vd-theme="${id}"]`;
  const vars = themeVars(printed.modes ? printed.modes.light.tokens : printed.tokens || {}, printed.classes || {});
  if (printed.tokens) {
    const t = printed.tokens;
    if (t.font) vars['--vd-font'] = t.font;
    if (t.radius) vars['--vd-radius'] = t.radius;
    if (t['check-shape'] && CHECK_RADIUS[t['check-shape']]) vars['--vd-check-radius'] = CHECK_RADIUS[t['check-shape']];
    if (t['check-size']) vars['--vd-check-size'] = t['check-size'];
  }
  let inner = Object.keys(vars).length ? `${sel}{${decl(vars)}}\n` : '';
  inner += styleOverrideCss(id, printed);
  return inner ? `@media print{\n${inner}}\n` : '';
}

// Scope: rules apply inside the themed document, or inside a section that names
// this theme, but never inside a nested section that uses a different theme.
function notOtherTheme(id) {
  const other = `[data-vd-theme]:not([data-vd-theme="${id}"])`;
  return `:not(:where(${other}),:where(${other} *))`;
}
function docScope(id) {
  return `html[data-vd-theme="${id}"] .vd-doc`;
}
function sectionScope(id) {
  return `.vd-doc [data-vd-theme="${id}"]`;
}
function withGuard(sel, guard) {
  const m = /^(.*?)(::(?:before|after|marker))$/.exec(sel);
  return m ? m[1] + guard + m[2] : sel + guard;
}

function rulesCss(id, rules, prefix) {
  const guard = notOtherTheme(id);
  let css = '';
  for (const r of rules || []) {
    const sels = [];
    for (const t of r.targets) {
      if (t.root) {
        sels.push(`${prefix}${docScope(id)}`, `${prefix}${sectionScope(id)}${guard}`);
      } else {
        sels.push(`${prefix}${docScope(id)} ${withGuard(t.sel, guard)}`, `${prefix}${sectionScope(id)} ${withGuard(t.sel, guard)}`);
      }
    }
    css += `${sels.join(',')}{${r.decls.map(([k, v]) => `${k}:${v}`).join(';')}}\n`;
  }
  return css;
}

function calloutCss(id, kind, prefix) {
  if (!kind || kind === 'stripe') return '';
  const guard = notOtherTheme(id);
  const sel = `${prefix}${docScope(id)} .vd-callout${guard},${prefix}${sectionScope(id)} .vd-callout${guard}`;
  if (kind === 'outline') return `${sel}{border-left-width:1px;border-left-color:color-mix(in srgb, var(--tone) 25%, transparent)}\n`;
  if (kind === 'soft') return `${sel}{border-color:transparent}\n`;
  return '';
}

function styleOverrideCss(id, theme) {
  let css = calloutCss(id, theme.calloutStyle, '') + rulesCss(id, theme.styles, '');
  const ms = theme.modeStyles || {};
  for (const mode of ['light', 'dark']) {
    const m = ms[mode];
    if (!m) continue;
    const prefix = `:root[data-vd-scheme="${mode}"] `;
    css += calloutCss(id, m.calloutStyle, prefix) + rulesCss(id, m.styles, prefix);
  }
  return css;
}

// One rule per class word name; values come from the theme scope's custom
// properties (unset properties leave the text plain).
export function classWordCss(names) {
  let css = '';
  for (const n of names) {
    if (!isClassWordName(n)) continue;
    css +=
      `.vd-cw-${n}{color:var(--vd-cw-${n}-color);background:var(--vd-cw-${n}-bg);border:var(--vd-cw-${n}-border);` +
      `border-radius:var(--vd-cw-${n}-radius);font-weight:var(--vd-cw-${n}-weight);padding:var(--vd-cw-${n}-pad)}\n` +
      `.vd-cw-${n}::before{content:var(--vd-cw-${n}-icon)}\n`;
  }
  return css;
}

function pick(o, keys) {
  const r = {};
  for (const k of keys) if (o[k] !== undefined) r[k] = o[k];
  return r;
}

// ---- importing a theme file into a viewer (Settings > Import theme) ------------
//
// The theme file format is the one documents use (NAME.theme.json, §9.2). An
// imported theme goes through validateTheme like every other theme file, and
// is refused (not partly kept) when validateTheme had to ignore anything:
// unknown keys or values that are not a color, length, font list or listed
// word. Contrast adjustments are not errors. The name comes from the file
// name and may not be a built-in theme name (or alias).
export const THEME_NAME_RE = /^[a-z0-9][\w-]*$/;
export function checkThemeImport(fileName, text) {
  const m = /^(.+?)(\.theme)?\.json$/i.exec(String(fileName || ''));
  const name = m ? m[1].toLowerCase() : '';
  if (!THEME_NAME_RE.test(name)) throw new Error('not a theme file name (use NAME.theme.json with letters, digits, - or _)');
  if (builtinThemeName(name)) throw new Error('"' + name + '" is a built-in theme name; rename the file (for example ' + name + '-custom.theme.json)');
  let json;
  try {
    json = typeof text === 'string' ? JSON.parse(text) : text;
  } catch (e) {
    throw new Error('not valid JSON: ' + e.message);
  }
  if (!json || typeof json !== 'object' || Array.isArray(json)) throw new Error('a theme file must be a JSON object of tokens');
  const v = validateTheme(json);
  const errors = v.warnings.filter((w) => !/contrast floor; adjusted/.test(w));
  if (errors.length) throw new Error(errors.join('; '));
  const modes = ['light', 'dark'].some((k) => json[k] && typeof json[k] === 'object');
  const hasStyles = (v.styles && v.styles.length) || v.calloutStyle || ['light', 'dark'].some((m) => v.modeStyles && v.modeStyles[m] && (v.modeStyles[m].styles.length || v.modeStyles[m].calloutStyle));
  if (!Object.keys(v.tokens).length && !Object.keys(v.classes).length && !modes && !hasStyles) throw new Error('the theme has no tokens');
  return { name, json, warnings: v.warnings };
}

// ---- safe style overrides ("styles", "callout-style") -------------------------
//
// A theme may add a "styles" map: { "<selector>": { "<property>": "<value>" } }.
// Nothing in it is passed through: every selector is parsed into a fixed
// grammar and rebuilt, and every value is parsed into a fixed grammar for its
// property and re-emitted from the parsed parts. Compiled rules are scoped to
// the themed document (or the themed section) inside .vd-doc, so they can
// never reach the toolbar, dialogs, banners outside the document, or anything
// else outside .vd-doc. There are no URLs, no at-rules, no positioning, and
// no way to hide document content (display:none only on ::before/::after).

export const CALLOUT_STYLES = ['stripe', 'outline', 'soft'];

const STYLE_LIMITS = { selectors: 100, selectorLen: 200, decls: 40, valueLen: 200 };

// Classes that are document content. Viewer chrome (.vd-toolbar, .vd-dialog,
// .vd-settings, .vd-external, ...) and in-document notices (.vd-banner,
// .vd-unknown, .vd-ext-conflict, .vd-img-missing-box, .vd-src-btn) are not listed.
const STYLE_CLASSES = new Set([
  'vd-block', 'vd-section', 'vd-intro', 'vd-title', 'vd-body', 'vd-label', 'vd-child', 'vd-child-body', 'vd-items', 'vd-column',
  'vd-callout', 'vd-cards', 'vd-metrics', 'vd-metric-grid', 'vd-metric', 'vd-metric-label', 'vd-metric-value', 'vd-metric-detail',
  'vd-progress', 'vd-progress-list', 'vd-progress-item', 'vd-progress-label', 'vd-progress-value', 'vd-bar',
  'vd-table', 'vd-table-scroll', 'vd-tabs', 'vd-tablist', 'vd-tab', 'vd-board', 'vd-compare', 'vd-timeline', 'vd-timeline-list',
  'vd-event', 'vd-when', 'vd-what', 'vd-steps', 'vd-tree', 'vd-props', 'vd-prop', 'vd-details', 'vd-figure', 'vd-caption',
  'vd-badge', 'vd-span', 'vd-highlight', 'vd-bold', 'vd-tip', 'vd-mermaid',
  'vd-task', 'vd-check', 'vd-check-cell', 'vd-pagebreak', 'vd-line', 'vd-lines', 'vd-line-row', 'vd-icon', 'vd-fill', 'vd-fill-col', 'vd-fill-cell',
]);
const STYLE_TAGS = new Set(['h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'p', 'a', 'strong', 'em', 'b', 'i', 'del', 'mark', 'code', 'pre', 'kbd',
  'blockquote', 'hr', 'ul', 'ol', 'li', 'dl', 'dt', 'dd', 'table', 'thead', 'tbody', 'tr', 'th', 'td', 'img', 'figure', 'figcaption',
  'details', 'summary', 'sup', 'sub']);
// Exact-match attribute selectors only (never ^=, *=, $=, ~=, |=).
const STYLE_ATTRS = {
  'data-tone': ['note', 'info', 'tip', 'success', 'warning', 'danger'],
  'data-block': null, // any lowercase word
  'data-collapse': ['true', 'false'],
  'data-checked': ['true', 'false'],
  open: null,
};
const STYLE_PSEUDO_CLASSES = new Set(['first-child', 'last-child', 'only-child', 'hover', 'focus', 'focus-visible', 'nth-child(odd)', 'nth-child(even)']);

const STYLE_VARS = new Set([
  ...COLOR_TOKENS.map((k) => '--vd-' + k),
  '--vd-shadow',
  '--tone', '--tone-bg',
]);
const VAR_RE = /^var\((--[a-z0-9-]+)\)$/;

function styleColor(v, { vars = true } = {}) {
  const s = String(v).trim();
  const low = s.toLowerCase();
  if (low === 'transparent' || low === 'currentcolor') return low;
  const m = VAR_RE.exec(low);
  if (m) return vars && STYLE_VARS.has(m[1]) && m[1] !== '--vd-shadow' ? `var(${m[1]})` : null;
  if (/^#[0-9a-f]{8}$/i.test(s) || /^#[0-9a-f]{4}$/i.test(s)) return low;
  if (/^rgba?\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}\s*(,\s*(0|1|0?\.\d{1,3}|\d{1,3}%)\s*)?\)$/i.test(s)) {
    const nums = s.match(/\d{1,3}(?=[\s,)])/g).slice(0, 3);
    if (nums.every((x) => +x <= 255)) return s.replace(/\s+/g, ' ');
  }
  const c = parseColor(s);
  if (c) return hex(c);
  if (CSS_NAMED_COLORS.has(low)) return low;
  return null;
}

const STYLE_LENGTH_RE = /^(-?)(\d{1,4}(?:\.\d{1,3})?|\.\d{1,3})(px|em|rem|%|ch|vh|vw)?$/;
function styleLength(v, { negative = false, max = 400, pct = true } = {}) {
  const s = String(v).trim().toLowerCase();
  if (s === 'auto' ) return null;
  const m = STYLE_LENGTH_RE.exec(s);
  if (!m) return null;
  const n = parseFloat(m[2]);
  const unit = m[3];
  if (n !== 0 && !unit) return null;
  if (m[1] && !negative) return null;
  if (unit === '%' && !pct) return null;
  const cap = unit === 'px' || !unit ? max : unit === '%' || unit === 'vw' || unit === 'vh' ? Math.min(100, max) : max / 16;
  if (n > cap) return null;
  return (m[1] ? '-' : '') + m[2] + (unit || '');
}

// Split a value on spaces outside parentheses.
function splitTop(s) {
  const out = [];
  let depth = 0;
  let cur = '';
  for (const ch of s) {
    if (ch === '(') depth++;
    if (ch === ')') depth--;
    if (depth < 0) return null;
    if (/\s/.test(ch) && depth === 0) {
      if (cur) out.push(cur);
      cur = '';
    } else cur += ch;
  }
  if (depth !== 0) return null;
  if (cur) out.push(cur);
  return out;
}
function splitCommas(s) {
  const out = [];
  let depth = 0;
  let cur = '';
  for (const ch of s) {
    if (ch === '(') depth++;
    if (ch === ')') depth--;
    if (ch === ',' && depth === 0) {
      out.push(cur.trim());
      cur = '';
    } else cur += ch;
  }
  out.push(cur.trim());
  return out;
}

function gradient(s) {
  const m = /^(linear|radial)-gradient\((.*)\)$/i.exec(s.trim());
  if (!m) return null;
  const args = splitCommas(m[2]);
  if (args.length < 2 || args.length > 6 || args.some((a) => !a)) return null;
  const out = [];
  let i = 0;
  if (m[1].toLowerCase() === 'linear' && /^(to (top|bottom|left|right)( (top|bottom|left|right))?|-?\d{1,3}(\.\d+)?deg)$/i.test(args[0])) {
    out.push(args[0].toLowerCase().replace(/\s+/g, ' '));
    i = 1;
  }
  if (args.length - i < 2) return null;
  for (; i < args.length; i++) {
    const parts = splitTop(args[i]);
    if (!parts || parts.length > 2) return null;
    const c = styleColor(parts[0]);
    if (!c) return null;
    let stop = '';
    if (parts[1]) {
      const l = styleLength(parts[1]);
      if (l === null || !/%$/.test(l)) return null;
      stop = ' ' + l;
    }
    out.push(c + stop);
  }
  return `${m[1].toLowerCase()}-gradient(${out.join(', ')})`;
}

function shadow(s) {
  if (s.trim().toLowerCase() === 'none') return 'none';
  if (/^var\(--vd-shadow\)$/i.test(s.trim())) return 'var(--vd-shadow)';
  const list = splitCommas(s);
  if (list.length > 3) return null;
  const out = [];
  for (const item of list) {
    const parts = splitTop(item);
    if (!parts) return null;
    let inset = false;
    if (parts[0] && parts[0].toLowerCase() === 'inset') {
      inset = true;
      parts.shift();
    }
    const color = parts.length ? styleColor(parts[parts.length - 1]) : null;
    if (!color) return null;
    const lens = parts.slice(0, -1);
    if (lens.length < 2 || lens.length > 4) return null;
    const ls = lens.map((l, k) => styleLength(l, { negative: k !== 2, max: 48, pct: false }));
    if (ls.some((l) => l === null)) return null;
    out.push((inset ? 'inset ' : '') + ls.join(' ') + ' ' + color);
  }
  return out.join(', ');
}

const BORDER_STYLES = ['solid', 'dashed', 'dotted', 'double', 'none'];
function borderShort(s) {
  const low = s.trim().toLowerCase();
  if (low === 'none' || low === '0') return 'none';
  const parts = splitTop(s);
  if (!parts || parts.length > 3) return null;
  let width = null;
  let style = null;
  let color = null;
  for (const p of parts) {
    const l = styleLength(p, { max: 16, pct: false });
    if (l !== null && width === null) width = l;
    else if (BORDER_STYLES.includes(p.toLowerCase()) && style === null) style = p.toLowerCase();
    else if (styleColor(p) && color === null) color = styleColor(p);
    else return null;
  }
  if (!width && !style && !color) return null;
  return [width || '1px', style || 'solid', color || 'currentcolor'].join(' ');
}

function boxList(s, { negative = false, auto = false, max = 200 } = {}) {
  const parts = splitTop(s);
  if (!parts || !parts.length || parts.length > 4) return null;
  const out = [];
  for (const p of parts) {
    if (auto && p.toLowerCase() === 'auto') {
      out.push('auto');
      continue;
    }
    const l = styleLength(p, { negative, max });
    if (l === null) return null;
    out.push(l);
  }
  return out.join(' ');
}

function keyword(list) {
  return (s) => (list.includes(s.trim().toLowerCase()) ? s.trim().toLowerCase() : null);
}

// property -> { check(value, ctx) -> normalized | null, pseudoOnly? }
const STYLE_PROPS = {
  color: { check: (v) => styleColor(v) },
  'background-color': { check: (v) => styleColor(v) },
  background: { check: (v) => (v.trim().toLowerCase() === 'none' ? 'none' : styleColor(v) || gradient(v)) },
  border: { check: borderShort },
  'border-top': { check: borderShort },
  'border-right': { check: borderShort },
  'border-bottom': { check: borderShort },
  'border-left': { check: borderShort },
  'border-width': { check: (v) => boxList(v, { max: 16 }) },
  'border-top-width': { check: (v) => styleLength(v, { max: 16, pct: false }) },
  'border-right-width': { check: (v) => styleLength(v, { max: 16, pct: false }) },
  'border-bottom-width': { check: (v) => styleLength(v, { max: 16, pct: false }) },
  'border-left-width': { check: (v) => styleLength(v, { max: 16, pct: false }) },
  'border-style': { check: (v) => { const p = splitTop(v); return p && p.length <= 4 && p.every((x) => BORDER_STYLES.includes(x.toLowerCase())) ? p.map((x) => x.toLowerCase()).join(' ') : null; } },
  'border-color': { check: (v) => { const p = splitTop(v); const c = p && p.length <= 4 ? p.map((x) => styleColor(x)) : [null]; return c.every(Boolean) ? c.join(' ') : null; } },
  'border-radius': { check: (v) => boxList(v, { max: 999 }) },
  'box-shadow': { check: shadow },
  padding: { check: (v) => boxList(v) },
  margin: { check: (v) => boxList(v, { negative: true, auto: true, max: 160 }) },
  gap: { check: (v) => boxList(v, { max: 160 }) },
  'row-gap': { check: (v) => styleLength(v, { max: 160 }) },
  'column-gap': { check: (v) => styleLength(v, { max: 160 }) },
  'font-family': { check: (v) => parseFontList(v) },
  'font-size': {
    check: (v) => {
      const k = keyword(['smaller', 'larger', 'small', 'medium', 'large'])(v);
      if (k) return k;
      const l = styleLength(v, { pct: true, max: 96 });
      if (l === null) return null;
      // never let a theme shrink text to nothing
      const n = parseFloat(l);
      const u = l.replace(/^[\d.]+/, '');
      const min = u === 'px' ? 9 : u === '%' ? 60 : 0.6;
      return n >= min ? l : null;
    },
  },
  'font-weight': { check: (v) => parseWeight(v) },
  'font-style': { check: keyword(['normal', 'italic']) },
  'line-height': { check: (v) => (/^(normal|1(\.\d{1,2})?|2(\.0{1,2})?|[01]\.\d{1,2})$/.test(v.trim()) && parseFloat(v) >= 1 ? v.trim() : v.trim() === 'normal' ? 'normal' : null) },
  'letter-spacing': { check: (v) => (v.trim().toLowerCase() === 'normal' ? 'normal' : styleLength(v, { negative: true, max: 8, pct: false })) },
  'text-transform': { check: keyword(['none', 'uppercase', 'lowercase', 'capitalize']) },
  'text-decoration': { check: keyword(['none', 'underline', 'line-through', 'underline dotted', 'underline dashed']) },
  'text-align': { check: keyword(['left', 'right', 'center', 'justify', 'start', 'end']) },
  'max-width': { check: (v) => (v.trim().toLowerCase() === 'none' ? 'none' : styleLength(v, { max: 2400 })) },
  width: { check: (v) => (v.trim().toLowerCase() === 'auto' ? 'auto' : styleLength(v, { max: 1400 })) },
  'min-width': { check: (v) => styleLength(v, { max: 1400 }) },
  height: { check: (v) => (v.trim().toLowerCase() === 'auto' ? 'auto' : styleLength(v, { max: 1400 })) },
  'min-height': { check: (v) => styleLength(v, { max: 1400 }) },
  'aspect-ratio': { check: (v) => (/^(auto|\d{1,3}(\.\d{1,2})?\s*\/\s*\d{1,3}(\.\d{1,2})?)$/.test(v.trim()) ? v.trim().replace(/\s+/g, '') : null) },
  'vertical-align': { check: keyword(['baseline', 'top', 'middle', 'bottom', 'text-top', 'text-bottom', 'sub', 'super']) },
  'white-space': { check: keyword(['normal', 'nowrap', 'pre', 'pre-wrap', 'pre-line']) },
  'text-wrap': { check: keyword(['wrap', 'nowrap', 'balance', 'pretty']) },
  'text-indent': { check: (v) => styleLength(v, { negative: true, max: 80 }) },
  hyphens: { check: keyword(['none', 'manual', 'auto']) },
  'font-variant-numeric': { check: keyword(['normal', 'tabular-nums', 'oldstyle-nums', 'lining-nums']) },
  'text-decoration-color': { check: (v) => styleColor(v) },
  'text-shadow': { check: (v) => (v.trim().toLowerCase() === 'none' ? 'none' : shadow(v.replace(/\binset\b/gi, ''))) },
  'list-style-type': { check: keyword(['none', 'disc', 'circle', 'square', 'decimal', 'decimal-leading-zero', 'lower-alpha', 'upper-alpha', 'lower-roman', 'upper-roman']) },
  'list-style-position': { check: keyword(['inside', 'outside']) },
  'border-collapse': { check: keyword(['collapse', 'separate']) },
  'border-spacing': { check: (v) => boxList(v, { max: 48 }) },
  'table-layout': { check: keyword(['auto', 'fixed']) },
  outline: { check: borderShort },
  'outline-offset': { check: (v) => styleLength(v, { negative: true, max: 16, pct: false }) },
  'accent-color': { check: (v) => styleColor(v) },
  'object-fit': { check: keyword(['fill', 'contain', 'cover', 'none', 'scale-down']) },
  opacity: { check: (v) => { const n = Number(v); return Number.isFinite(n) && n >= 0.4 && n <= 1 ? String(n) : null; } },
  'break-before': { check: keyword(['auto', 'avoid', 'page', 'left', 'right']) },
  'break-after': { check: keyword(['auto', 'avoid', 'page', 'left', 'right']) },
  'break-inside': { check: keyword(['auto', 'avoid']) },
  orphans: { check: (v) => (/^[1-9]$|^10$/.test(String(v).trim()) ? String(v).trim() : null) },
  widows: { check: (v) => (/^[1-9]$|^10$/.test(String(v).trim()) ? String(v).trim() : null) },
  columns: { check: (v) => (/^[1-4]$/.test(String(v).trim()) || String(v).trim() === 'auto' ? String(v).trim() : null) },
  overflow: { check: (v) => (['visible', 'hidden', 'clip'].includes(String(v).trim()) ? String(v).trim() : null) },
  // display:none is allowed only on ::before / ::after (to drop a decoration such as an icon).
  display: { check: (v, ctx) => { const k = v.trim().toLowerCase(); return ctx.pseudo ? (['none', 'inline', 'inline-block', 'block'].includes(k) ? k : null) : null; } },
  // content: a short plain string (quotes optional in JSON), only on ::before / ::after. No attr(), url(), counters.
  content: {
    pseudoOnly: true,
    check: (v, ctx) => {
      if (!ctx.pseudo) return null;
      let s = v.trim();
      if (s.toLowerCase() === 'none' || s === '""' || s === "''") return s.toLowerCase() === 'none' ? 'none' : '""';
      const q = /^"([^"]*)"$/.exec(s) || /^'([^']*)'$/.exec(s);
      if (q) s = q[1];
      if (!s || [...s].length > 8) return null;
      // letters, digits, spaces, punctuation and symbols; never CSS syntax characters
      if (!/^[\p{L}\p{N}\p{P}\p{S} ]+$/u.test(s) || /[\\"'<>{};@\/]/.test(s)) return null;
      return cssString(s);
    },
  },
};
for (const side of ['top', 'right', 'bottom', 'left']) {
  STYLE_PROPS['padding-' + side] = { check: (v) => styleLength(v, { max: 200 }) };
  STYLE_PROPS['margin-' + side] = { check: (v) => (v.trim().toLowerCase() === 'auto' ? 'auto' : styleLength(v, { negative: true, max: 160 })) };
}
export const STYLE_PROPERTIES = Object.keys(STYLE_PROPS);

// Parse one compound selector (e.g. .vd-callout[data-tone="danger"]) and rebuild it.
function parseCompound(src) {
  let s = src;
  let out = '';
  let pseudo = null;
  const tag = /^[a-z][a-z0-9]*/.exec(s);
  if (tag) {
    if (!STYLE_TAGS.has(tag[0])) return { error: `element "${tag[0]}" is not a document element` };
    out += tag[0];
    s = s.slice(tag[0].length);
  }
  let any = !!tag;
  while (s) {
    let m;
    if ((m = /^\.([A-Za-z][\w-]*)/.exec(s))) {
      const c = m[1];
      if (!STYLE_CLASSES.has(c) && !/^vd-cw-[a-z][a-z0-9-]{0,31}$/.test(c)) return { error: `class ".${c}" is not a document block class` };
      out += '.' + c;
    } else if ((m = /^\[([a-z-]+)(?:="([\w-]+)")?\]/.exec(s))) {
      const name = m[1];
      if (!(name in STYLE_ATTRS)) return { error: `attribute [${name}] is not allowed` };
      const allowed = STYLE_ATTRS[name];
      if (name === 'open') {
        if (m[2] !== undefined) return { error: '[open] takes no value' };
        out += '[open]';
      } else {
        if (m[2] === undefined) return { error: `[${name}] needs an exact value, [${name}="..."]` };
        if (allowed ? !allowed.includes(m[2]) : !/^[a-z][a-z0-9-]{0,31}$/.test(m[2])) return { error: `[${name}="${m[2]}"] is not an allowed value` };
        out += `[${name}="${m[2]}"]`;
      }
    } else if ((m = /^::(before|after|marker)/.exec(s))) {
      pseudo = m[1];
      out += '::' + pseudo;
      s = s.slice(m[0].length);
      if (s) return { error: 'nothing may follow ::before, ::after or ::marker' };
      break;
    } else if ((m = /^:([a-z-]+(?:\((?:odd|even)\))?)/.exec(s))) {
      if (!STYLE_PSEUDO_CLASSES.has(m[1])) return { error: `pseudo-class ":${m[1]}" is not allowed` };
      out += ':' + m[1];
    } else {
      return { error: `unexpected "${s.slice(0, 12)}"` };
    }
    any = true;
    s = s.slice(m[0].length);
  }
  if (!any) return { error: 'empty selector' };
  return { out, pseudo };
}

// Parse a selector list; returns rebuilt selectors with a flag for the root
// (.vd-doc on its own) and whether the target is a pseudo-element.
export function parseStyleSelector(sel) {
  if (typeof sel !== 'string') return { error: 'selector must be a string' };
  const s = sel.trim().replace(/\s+/g, ' ');
  if (!s || s.length > STYLE_LIMITS.selectorLen) return { error: 'selector is empty or too long' };
  if (/[^A-Za-z0-9 ._#>:,\[\]="()-]/.test(s)) return { error: 'selector has characters that are not allowed' };
  const list = s.split(',').map((x) => x.trim());
  if (list.length > 6 || list.some((x) => !x)) return { error: 'bad selector list' };
  const out = [];
  for (const one of list) {
    if (one === '.vd-doc' || one === ':root') {
      out.push({ root: true, sel: '', pseudo: null });
      continue;
    }
    const pieces = one.replace(/\s*>\s*/g, ' > ').split(' ').filter((x) => x !== '');
    const rebuilt = [];
    let pseudo = null;
    for (let i = 0; i < pieces.length; i++) {
      const p = pieces[i];
      if (p === '>' ) {
        if (i === 0 || i === pieces.length - 1 || pieces[i - 1] === '>') return { error: 'bad child combinator' };
        rebuilt.push('>');
        continue;
      }
      if (p === '.vd-doc' && i === 0) continue; // ".vd-doc .x" is the same as ".x"
      const c = parseCompound(p);
      if (c.error) return { error: c.error };
      if (c.pseudo && i !== pieces.length - 1) return { error: '::before, ::after or ::marker must be last' };
      pseudo = c.pseudo;
      rebuilt.push(c.out);
    }
    if (!rebuilt.length) return { error: 'empty selector' };
    out.push({ root: false, sel: rebuilt.join(' '), pseudo });
  }
  const pseudo = out[0].pseudo;
  if (out.some((o) => !!o.pseudo !== !!pseudo || o.root !== out[0].root)) return { error: 'a selector list must target the same kind of thing' };
  return { list: out, pseudo: !!pseudo };
}

function validateStyles(raw, warn) {
  const rules = [];
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    warn(`"styles" must be an object of selectors`);
    return rules;
  }
  const entries = Object.entries(raw);
  if (entries.length > STYLE_LIMITS.selectors) warn(`"styles": more than ${STYLE_LIMITS.selectors} selectors; the extra ones are ignored`);
  for (const [sel, decls] of entries.slice(0, STYLE_LIMITS.selectors)) {
    const p = parseStyleSelector(sel);
    if (p.error) {
      warn(`styles selector "${sel.slice(0, 80)}" ignored: ${p.error}`);
      continue;
    }
    if (!decls || typeof decls !== 'object' || Array.isArray(decls)) {
      warn(`styles "${sel}": must be an object of properties; ignored`);
      continue;
    }
    const out = [];
    const dentries = Object.entries(decls);
    if (dentries.length > STYLE_LIMITS.decls) warn(`styles "${sel}": more than ${STYLE_LIMITS.decls} properties; the extra ones are ignored`);
    for (const [prop, val] of dentries.slice(0, STYLE_LIMITS.decls)) {
      const name = prop.toLowerCase();
      const def = Object.prototype.hasOwnProperty.call(STYLE_PROPS, name) ? STYLE_PROPS[name] : null;
      if (!def) {
        warn(`styles "${sel}": property "${prop.slice(0, 40)}" is not allowed; ignored`);
        continue;
      }
      if (typeof val !== 'string' && typeof val !== 'number') {
        warn(`styles "${sel}": ${name} must be a string; ignored`);
        continue;
      }
      const v = String(val);
      if (v.length > STYLE_LIMITS.valueLen || /[;{}\\<>@]|\/\*|\*\/|url\s*\(|image|expression|attr\s*\(|element\s*\(|javascript/i.test(v)) {
        warn(`styles "${sel}": ${name} "${v.slice(0, 60)}" is not allowed; ignored`);
        continue;
      }
      if (name === 'content' && !p.list.every((o) => o.pseudo)) {
        warn(`styles "${sel}": content is only allowed on ::before, ::after or ::marker; ignored`);
        continue;
      }
      const norm = p.list.every((o) => def.check(v, { pseudo: !!o.pseudo }) !== null) ? def.check(v, { pseudo: p.pseudo }) : null;
      if (norm === null || norm === undefined) {
        warn(`styles "${sel}": ${name} "${v.slice(0, 60)}" is not an allowed value${name === 'display' && !p.pseudo ? ' (display is only allowed on ::before or ::after)' : ''}; ignored`);
        continue;
      }
      out.push([name, norm]);
    }
    if (out.length) rules.push({ selector: sel, targets: p.list, decls: out });
  }
  return rules;
}

// ---- resolution (§9.3) ---------------------------------------------------------
//
// resolver(ref) returns the parsed JSON of the theme file the reference names
// (NAME.theme.json next to the document, or ./path/NAME.theme.json), or
// null/undefined if there is none. `theme: brand` resolves the local file
// first, then the built-in themes. A missing theme falls back to the default.

export function resolveThemeRef(ref, resolver) {
  const r = String(ref || '');
  let json = null;
  let error = null;
  if (typeof resolver === 'function') {
    try {
      json = resolver(r);
    } catch (e) {
      error = e && e.message ? e.message : String(e);
    }
  } else if (resolver && typeof resolver === 'object') json = resolver[r] ?? null;
  if (json !== null && json !== undefined) {
    const theme = validateTheme(json);
    return { ref: r, id: themeIdOf(r), origin: 'file', theme };
  }
  const b = r.startsWith('./') ? null : builtinThemeName(r);
  if (b) return { ref: r, id: b, origin: 'builtin', theme: null };
  return { ref: r, id: null, origin: 'missing', theme: null, error };
}
