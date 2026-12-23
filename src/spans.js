// Bracketed spans: [text]{.word .word} (SPEC.md §7.2, §7.3, §8.2).
// Pandoc/Djot syntax. Only the built-in class words have an effect in pass 1;
// other `.words` are kept on the token as candidate style or theme class names
// (named styles and theme class words are resolved in pass 2).

import { escapeHtml as esc } from './util.js';
import { ICON_NAMES } from './icons.js';

// Core palette words map to theme tokens; amber is an alias of yellow.
export const CORE_COLORS = {
  red: 'red',
  green: 'green',
  yellow: 'yellow',
  amber: 'yellow',
  blue: 'blue',
  purple: 'purple',
  gray: 'gray',
  grey: 'gray',
};

// The CSS Color Module Level 4 named colors (148 names, including the
// gray/grey spellings). `transparent` and `currentcolor` are not named colors.
export const CSS_NAMED_COLORS = new Set(
  (
    'aliceblue antiquewhite aqua aquamarine azure beige bisque black blanchedalmond blue blueviolet brown burlywood ' +
    'cadetblue chartreuse chocolate coral cornflowerblue cornsilk crimson cyan darkblue darkcyan darkgoldenrod darkgray ' +
    'darkgreen darkgrey darkkhaki darkmagenta darkolivegreen darkorange darkorchid darkred darksalmon darkseagreen ' +
    'darkslateblue darkslategray darkslategrey darkturquoise darkviolet deeppink deepskyblue dimgray dimgrey dodgerblue ' +
    'firebrick floralwhite forestgreen fuchsia gainsboro ghostwhite gold goldenrod gray green greenyellow grey honeydew ' +
    'hotpink indianred indigo ivory khaki lavender lavenderblush lawngreen lemonchiffon lightblue lightcoral lightcyan ' +
    'lightgoldenrodyellow lightgray lightgreen lightgrey lightpink lightsalmon lightseagreen lightskyblue lightslategray ' +
    'lightslategrey lightsteelblue lightyellow lime limegreen linen magenta maroon mediumaquamarine mediumblue ' +
    'mediumorchid mediumpurple mediumseagreen mediumslateblue mediumspringgreen mediumturquoise mediumvioletred ' +
    'midnightblue mintcream mistyrose moccasin navajowhite navy oldlace olive olivedrab orange orangered orchid ' +
    'palegoldenrod palegreen paleturquoise palevioletred papayawhip peachpuff peru pink plum powderblue purple ' +
    'rebeccapurple red rosybrown royalblue saddlebrown salmon sandybrown seagreen seashell sienna silver skyblue ' +
    'slateblue slategray slategrey snow springgreen steelblue tan teal thistle tomato turquoise violet wheat white ' +
    'whitesmoke yellow yellowgreen'
  ).split(' '),
);

export const DIRECTIONS = {
  up: { arrow: '▲', sr: 'up' },
  down: { arrow: '▼', sr: 'down' },
  flat: { arrow: '–', sr: 'no change' },
};

export const BUILTIN_WORDS = new Set(['badge', 'bold', 'highlight', 'line', 'short', 'long', 'fill', 'icon', ...Object.keys(DIRECTIONS)]);

// A word that is built in (never read as a style name, §7.2).
export function isBuiltinWord(w) {
  const lw = String(w).toLowerCase();
  return BUILTIN_WORDS.has(lw) || lw in CORE_COLORS || CSS_NAMED_COLORS.has(lw);
}

// Parse the text between { and }. Returns
//   { badge, bold, highlight, dir, color, names: [...], unknown: [...] }
// names: `.words` that are not built in (candidate style / theme class names).
// unknown: `#id`, key=value and words without a dot (always W209).
export function parseSpanAttrs(text) {
  const out = { badge: false, bold: false, highlight: false, line: false, lineSize: null, fill: false, icon: null, iconFlag: false, dir: null, color: null, classes: [], names: [], unknown: [] };
  for (const tok of String(text).trim().split(/\s+/).filter(Boolean)) {
    if (!/^\.[A-Za-z][\w-]*$/.test(tok)) {
      out.unknown.push(tok);
      continue;
    }
    const w = tok.slice(1);
    const lw = w.toLowerCase();
    if (lw === 'badge') out.badge = true;
    else if (lw === 'bold') out.bold = true;
    else if (lw === 'highlight') out.highlight = true;
    else if (lw === 'line') out.line = true;
    else if (lw === 'short' || lw === 'long') out.lineSize = lw;
    else if (lw === 'fill') out.fill = true;
    else if (lw === 'icon') out.iconFlag = true;
    else if (lw in DIRECTIONS) out.dir = lw; // later word wins
    else if (lw in CORE_COLORS) out.color = CORE_COLORS[lw];
    else if (CSS_NAMED_COLORS.has(lw)) out.color = lw;
    else out.names.push(w);
  }
  finishIcon(out);
  if (!out.line && out.lineSize) {
    out.names.push(out.lineSize);
    out.lineSize = null;
  }
  if (out.iconFlag && !out.icon) out.unknown.push('.icon');
  return out;
}

function finishIcon(out) {
  if (!out.iconFlag) return;
  const hit = out.names.findIndex((n) => ICON_NAMES.has(String(n).toLowerCase()));
  if (hit >= 0) {
    out.icon = String(out.names[hit]).toLowerCase();
    out.names.splice(hit, 1);
  }
}

// Class words from a style value or a theme (bare words, no dots). Built-in
// words are matched case-insensitively (input tolerance); theme class words
// are lowercase. Returns { attrs, unknown: [words] }.
export function wordsToAttrs(words, classWords = new Set()) {
  const a = { badge: false, bold: false, highlight: false, line: false, lineSize: null, fill: false, icon: null, iconFlag: false, dir: null, color: null, classes: [], names: [], unknown: [] };
  const unknown = [];
  for (const w of words) {
    const lw = String(w).toLowerCase();
    if (lw === 'badge') a.badge = true;
    else if (lw === 'bold') a.bold = true;
    else if (lw === 'highlight') a.highlight = true;
    else if (lw === 'line') a.line = true;
    else if (lw === 'short' || lw === 'long') a.lineSize = lw;
    else if (lw === 'fill') a.fill = true;
    else if (lw === 'icon') a.iconFlag = true;
    else if (lw in DIRECTIONS) a.dir = lw;
    else if (lw in CORE_COLORS) a.color = CORE_COLORS[lw];
    else if (CSS_NAMED_COLORS.has(lw)) a.color = lw;
    else if (ICON_NAMES.has(lw) && a.iconFlag) a.icon = lw;
    else if (classWords.has(lw)) {
      if (!a.classes.includes(lw)) a.classes.push(lw);
    } else unknown.push(w);
  }
  if (a.iconFlag && !a.icon) {
    const hit = unknown.findIndex((w) => ICON_NAMES.has(String(w).toLowerCase()));
    if (hit >= 0) a.icon = String(unknown.splice(hit, 1)[0]).toLowerCase();
  }
  if (!a.line && a.lineSize) {
    unknown.push(a.lineSize);
    a.lineSize = null;
  }
  if (a.iconFlag && !a.icon) unknown.push('icon');
  return { attrs: a, unknown };
}

// Combine class words: `over` wins for color and direction; flags and theme
// class words add up.
export function mergeAttrs(base, over) {
  return {
    ...over,
    badge: base.badge || over.badge,
    bold: base.bold || over.bold,
    highlight: base.highlight || over.highlight,
    line: base.line || over.line,
    lineSize: over.lineSize || base.lineSize,
    fill: base.fill || over.fill,
    icon: over.icon || base.icon,
    iconFlag: base.iconFlag || over.iconFlag,
    dir: over.dir || base.dir,
    color: over.color || base.color,
    classes: [...new Set([...(base.classes || []), ...(over.classes || [])])],
  };
}

export function spanOpenHtml(a) {
  if (a.icon) return `<span class="vd-icon" data-icon="${esc(a.icon)}" aria-hidden="true"></span>`;
  if (a.line) {
    const size = a.lineSize === 'short' || a.lineSize === 'long' ? a.lineSize : 'medium';
    return `<span class="vd-span vd-line" data-size="${size}" aria-hidden="true"></span>`;
  }
  const tag = a.highlight || a.fill ? 'mark' : 'span';
  const cls = ['vd-span'];
  if (a.badge) cls.push('vd-badge');
  if (a.bold) cls.push('vd-bold');
  if (a.highlight) cls.push('vd-highlight');
  if (a.fill) cls.push('vd-fill');
  for (const c of a.classes || []) if (/^[a-z][a-z0-9-]*$/.test(c)) cls.push('vd-cw-' + c);
  let attrs = ` class="${cls.join(' ')}"`;
  if (a.color) attrs += ` data-color="${esc(a.color)}"`;
  if (a.color && !(a.color in CORE_COLORS)) attrs += ' data-color-kind="css"';
  if (a.fill && a.color) attrs += ` data-fill="${esc(a.color)}"`;
  if (a.dir) attrs += ` data-dir="${a.dir}"`;
  let html = `<${tag}${attrs}>`;
  if (a.dir) {
    const d = DIRECTIONS[a.dir];
    html += `<span class="vd-arrow" aria-hidden="true">${d.arrow}</span><span class="vd-sr">${d.sr} </span>`;
  }
  return html;
}

export function spanCloseHtml(a) {
  if (a.icon || a.line) return '';
  return a.highlight || a.fill ? '</mark>' : '</span>';
}

// markdown-it inline rule. Placed before `link` so [x]{...} is never a link.
export function spanRule(state, silent) {
  if (state.src.charCodeAt(state.pos) !== 0x5b /* [ */) return false;
  const labelStart = state.pos + 1;
  const labelEnd = state.md.helpers.parseLinkLabel(state, state.pos, false);
  if (labelEnd < 0) return false;
  const brace = labelEnd + 1;
  if (state.src.charCodeAt(brace) !== 0x7b /* { */) return false;
  const close = state.src.indexOf('}', brace + 1);
  if (close < 0) return false;
  const attrText = state.src.slice(brace + 1, close);
  if (/[{\n]/.test(attrText)) return false;
  if (!silent) {
    const attrs = parseSpanAttrs(attrText);
    const oldMax = state.posMax;
    attrs.label = state.src.slice(labelStart, labelEnd);
    const open = state.push('vdocmd_span_open', 'span', 1);
    open.meta = attrs;
    state.pos = labelStart;
    state.posMax = labelEnd;
    state.md.inline.tokenize(state);
    const c = state.push('vdocmd_span_close', 'span', -1);
    c.meta = attrs;
    state.posMax = oldMax;
  }
  state.pos = close + 1;
  return true;
}
