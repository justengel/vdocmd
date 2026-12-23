// Block and option schema for vdocmd V1.3 (SPEC.md §2, §13).
// Option spec types:
//   enum    { values: [...] }   first value is the default unless `default` given
//   flag    {}                  bare word, e.g. `collapse`
//   cols    { min, max }        'auto' or an integer, clamped to [min,max]
//                               (default 'auto' unless `default` given)
//   columns {}                  comma list of table column names
//   filter  {}                  comma list of Col or Col:Value|Value
//   sort    {}                  Col or Col:asc|desc
//   int     { min }             positive integer
//   name    {}                  theme name (identifier) or relative path
//   styles  {}                  style=name, style=a,b, style=name:Column (resolved in pass 2)

export const CHILD_BLOCKS = new Set(['cards', 'tabs', 'compare', 'board']);

// Callout tones (§6). No tone = a plain note.
export const TONES = ['note', 'info', 'tip', 'success', 'warning', 'danger'];

// ::: note|info|tip|success|warning|danger = callout X; alert|admonition = callout;
// error|critical = callout danger (Justin's decision, Dec 17, 2026).
export const ALIASES = {
  note: 'note',
  info: 'info',
  tip: 'tip',
  success: 'success',
  warning: 'warning',
  danger: 'danger',
  error: 'danger',
  critical: 'danger',
  alert: null,
  admonition: null,
};

const STYLE = { type: 'styles' };

export const BLOCKS = {
  callout: {
    tone: { type: 'enum', values: TONES, default: null },
    collapse: { type: 'flag' },
    style: STYLE,
  },
  cards: {
    cols: { type: 'cols', min: 1, max: 4 },
    mobile: { type: 'enum', values: ['stack', 'carousel', 'scroll'] },
    style: STYLE,
  },
  tabs: {
    mobile: { type: 'enum', values: ['accordion', 'tabs'] },
    style: STYLE,
  },
  compare: {
    mobile: { type: 'enum', values: ['stack', 'tabs'] },
    style: STYLE,
  },
  board: {
    mobile: { type: 'enum', values: ['scroll', 'stack'] },
    style: STYLE,
  },
  metrics: {
    cols: { type: 'cols', min: 2, max: 4 },
    // default null: metrics without mobile= keep their HTML (no data-mobile)
    mobile: { type: 'enum', values: ['stack', 'scroll'], default: null },
    style: STYLE,
  },
  progress: { style: STYLE },
  timeline: {
    dir: { type: 'enum', values: ['down', 'across'] },
    style: STYLE,
  },
  props: { style: STYLE },
  steps: { style: STYLE },
  tree: {
    collapse: { type: 'flag' },
    style: STYLE,
  },
  table: {
    search: { type: 'flag' },
    filter: { type: 'filter' },
    sort: { type: 'sort' },
    hide: { type: 'columns' },
    limit: { type: 'int', min: 1 },
    mobile: { type: 'enum', values: ['scroll', 'cards'] },
    style: STYLE,
  },
  details: {
    open: { type: 'flag' },
    style: STYLE,
  },
  figure: {
    width: { type: 'enum', values: ['normal', 'wide', 'full'] },
    style: STYLE,
  },
  section: {
    // default null: a section without cols= keeps its HTML (no data-cols)
    cols: { type: 'cols', min: 1, max: 4, default: null },
    theme: { type: 'name' },
    // default null: a section without density= emits no data-density, so it
    // follows the document/theme density or the viewer Settings density
    density: { type: 'enum', values: ['compact', 'comfortable', 'spacious'], default: null },
    style: STYLE,
  },
  pagebreak: {},
  lines: {
    rows: { type: 'int', min: 1, max: 12, default: 3 },
    style: STYLE,
  },
};

// Every option key known to any block, plus the implicit first key `block`.
// `key: value` is only read as key=value for these keys.
export const ALL_OPTION_KEYS = [...new Set(['block', ...Object.values(BLOCKS).flatMap((s) => Object.keys(s))])];

// Spacing style per block (§3.1), used by fmt.
export function spacingOf(b) {
  if (!b.known) return 'keep';
  if (b.type === 'section') return 'section';
  if (b.type === 'table') return 'table';
  if (b.childBlock) return 'children';
  return 'compact';
}

// Tone words that mean another tone: error and critical are danger.
export const TONE_ALIASES = { error: 'danger', critical: 'danger' };
const canonTone = (v) => (Object.hasOwn(TONE_ALIASES, v) ? TONE_ALIASES[v] : v);
const isToneWord = (v) => TONES.includes(v) || Object.hasOwn(TONE_ALIASES, v);

export function blockType(name) {
  if (BLOCKS[name]) return { type: name, aliasTone: null, known: true, alias: false };
  if (name in ALIASES) return { type: 'callout', aliasTone: ALIASES[name], known: true, alias: true };
  return { type: name, aliasTone: null, known: false, alias: false };
}

export function flagsFor(type) {
  const s = BLOCKS[type];
  if (!s) return new Set();
  return new Set(Object.keys(s).filter((k) => s[k].type === 'flag'));
}

// Options that would accept a bare word as their value (for W208 and fmt).
export function optionsAccepting(type, word) {
  const s = BLOCKS[type] || {};
  const w = String(word).toLowerCase();
  const out = [];
  for (const [k, spec] of Object.entries(s)) {
    if (spec.type === 'enum' && spec.values.includes(w)) out.push(k);
    else if (spec.type === 'cols' && (w === 'auto' || /^\d+$/.test(w))) out.push(k);
  }
  return out;
}

export function autoCols(n) {
  if (n <= 1) return 1;
  if (n <= 3) return n;
  if (n === 4) return 2;
  if (n <= 6) return 3;
  return 4;
}

// ---- opener tokenizer ------------------------------------------------------

const KEY_COLON_RE = new RegExp(`(^|\\s)(${ALL_OPTION_KEYS.join('|')})[ \\t]*:[ \\t]*(?=\\S)`, 'gi');

// Split on whitespace outside double quotes.
function tokenize(s) {
  const toks = [];
  let cur = '';
  let q = false;
  for (const ch of s) {
    if (ch === '"') q = !q;
    if (!q && /\s/.test(ch)) {
      if (cur) toks.push(cur);
      cur = '';
    } else cur += ch;
  }
  if (cur) toks.push(cur);
  return toks;
}

// Drop spaces after an unquoted comma inside a key=value token.
function joinListSpaces(s) {
  let out = '';
  let q = false;
  let inValue = false;
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (ch === '"') q = !q;
    if (!q && /\s/.test(ch)) inValue = false;
    else if (!q && ch === '=') inValue = true;
    out += ch;
    if (!q && inValue && ch === ',') {
      let j = i + 1;
      while (j < s.length && (s[j] === ' ' || s[j] === '\t')) j++;
      if (j < s.length) i = j - 1;
    }
  }
  return out;
}

// Split a comma list, respecting double quotes; quotes are removed.
export function splitList(v) {
  const out = [];
  let cur = '';
  let q = false;
  for (const ch of String(v)) {
    if (ch === '"') {
      q = !q;
      continue;
    }
    if (ch === ',' && !q) {
      out.push(cur.trim());
      cur = '';
    } else cur += ch;
  }
  out.push(cur.trim());
  return out.filter(Boolean);
}

export function quoteItem(s) {
  return /[\s,"]/.test(s) ? `"${s.replace(/"/g, '')}"` : s;
}

// theme: ./themes/brand - a relative path that stays inside the document's
// folder tree (§9.3): starts with ./, no .. segments, no scheme.
export function isRelativeThemePath(v) {
  const s = String(v);
  return /^\.\/[\w./-]*[\w-]$/.test(s) && !s.split('/').some((p) => p === '..');
}

const unquote = (s) => String(s).replace(/^"(.*)"$/, '$1');

// Parse the text after `:::`. Returns { name, braced, toks } where toks are
// { key, value } (key=value) or { bare } (a bare word), in source order.
// The first bare word is the block (§2.2 rule 1) unless block= is given.
export function parseOpener(rest) {
  let s = String(rest || '').trim();
  let braced = false;
  let name = null;
  const bm = /^\{[ \t]*([A-Za-z][\w-]*)[ \t]*\}/.exec(s);
  if (bm) {
    braced = true;
    name = bm[1];
    s = s.slice(bm[0].length);
  }
  s = s.replace(/[ \t]*=[ \t]*/g, '=');
  s = s.replace(KEY_COLON_RE, (m, pre, k) => `${pre}${k}=`);
  // `filter=A, B` -> `filter=A,B` (outside double quotes only, so a quoted
  // value such as "Sea, port" keeps its space)
  s = joinListSpaces(s);
  const toks = [];
  for (const t of tokenize(s)) {
    const m = /^([A-Za-z][\w-]*)=(.*)$/.exec(t);
    if (m && m[2] !== '') toks.push({ key: m[1].toLowerCase(), value: m[2] });
    else toks.push({ bare: unquote(t) });
  }
  const bi = toks.findIndex((t) => t.key === 'block');
  if (!name && bi >= 0) {
    name = unquote(toks[bi].value);
    toks.splice(bi, 1);
  } else if (!name) {
    const fi = toks.findIndex((t) => t.bare !== undefined);
    if (fi >= 0) {
      name = toks[fi].bare;
      toks.splice(fi, 1);
    }
  }
  return { name: name ? name.toLowerCase() : '', braced, toks };
}

// Classify opener tokens for a block type. Returns
//   { opts: [{key,value,flag}], titleWords: [...], bareValues: [{word, keys}] }
export function classifyTokens(type, known, toks) {
  const flags = flagsFor(type);
  const opts = [];
  const titleWords = [];
  const bareValues = [];
  for (const t of toks) {
    if (t.key !== undefined) {
      opts.push({ key: t.key, value: t.value, flag: false });
      continue;
    }
    const w = t.bare;
    const lw = w.toLowerCase();
    if (!known) {
      titleWords.push(w);
      continue;
    }
    if (flags.has(lw)) opts.push({ key: lw, value: true, flag: true });
    else if (type === 'callout' && isToneWord(lw)) opts.push({ key: 'tone', value: canonTone(lw), flag: false, bareTone: true });
    else {
      const keys = optionsAccepting(type, w);
      if (keys.length) bareValues.push({ word: w, keys });
      else titleWords.push(w);
    }
  }
  return { opts, titleWords, bareValues };
}

function fmtColumns(list) {
  return list.map(quoteItem).join(',');
}

// Validate options. Returns { resolved, canonical } where canonical is the
// list of option strings fmt writes back. Unknown and invalid options are kept
// in canonical so lint can still report them (fmt never deletes text).
export function validateOptions(type, known, aliasTone, opts, warn) {
  const schema = BLOCKS[type] || {};
  const resolved = {};
  for (const [k, spec] of Object.entries(schema)) {
    if (spec.type === 'enum') resolved[k] = 'default' in spec ? spec.default : spec.values[0];
    else if (spec.type === 'flag') resolved[k] = false;
    else if (spec.type === 'cols') resolved[k] = 'default' in spec ? spec.default : 'auto';
    else if (spec.type === 'columns' || spec.type === 'filter' || spec.type === 'styles') resolved[k] = [];
    else resolved[k] = null;
  }
  if (type === 'callout' && aliasTone) resolved.tone = aliasTone;
  const canonical = [];
  let toneCanon = null;
  for (const o of opts) {
    if (!known) {
      canonical.push(o.flag ? o.key : `${o.key}=${o.value}`);
      continue;
    }
    const spec = schema[o.key];
    if (!spec) {
      warn('W202', `unknown option "${o.key}" for ${type} dropped`);
      canonical.push(o.flag ? o.key : `${o.key}=${o.value}`);
      continue;
    }
    const raw = unquote(o.value);
    switch (spec.type) {
      case 'flag': {
        const v = o.flag ? 'true' : String(raw).toLowerCase();
        if (/^(true|yes|on)$/.test(v)) {
          resolved[o.key] = true;
          canonical.push(o.key);
        } else if (/^(false|no|off)$/.test(v)) {
          resolved[o.key] = false;
        } else {
          warn('W204', `invalid value "${raw}" for ${o.key}; default used`);
          canonical.push(`${o.key}=${v}`);
        }
        break;
      }
      case 'enum': {
        let v = String(raw).toLowerCase();
        // tone=error and tone=critical mean danger
        if (type === 'callout' && o.key === 'tone') v = canonTone(v);
        if (spec.values.includes(v)) resolved[o.key] = v;
        else warn('W204', `invalid value "${raw}" for ${o.key} (expected ${spec.values.join('|')}); default used`);
        // the callout tone is canonical as a bare word right after the name
        if (type === 'callout' && o.key === 'tone' && spec.values.includes(v)) toneCanon = v;
        else canonical.push(`${o.key}=${v}`);
        break;
      }
      case 'cols': {
        const v = String(raw).toLowerCase();
        if (v === 'auto') resolved[o.key] = 'auto';
        else if (/^\d+$/.test(v)) {
          const n = parseInt(v, 10);
          const c = Math.min(spec.max, Math.max(spec.min, n));
          if (c !== n) warn('W203', `${o.key}=${n} out of range, clamped to ${c}`);
          resolved[o.key] = c;
        } else warn('W204', `invalid value "${raw}" for ${o.key}; default used`);
        canonical.push(`${o.key}=${v}`);
        break;
      }
      case 'int': {
        const v = String(raw);
        if (/^\d+$/.test(v) && parseInt(v, 10) >= spec.min && (spec.max == null || parseInt(v, 10) <= spec.max)) resolved[o.key] = parseInt(v, 10);
        else warn('W204', `invalid value "${raw}" for ${o.key} (expected a whole number${spec.max != null ? ' from ' + spec.min + ' to ' + spec.max : ''}); ignored`);
        canonical.push(`${o.key}=${v}`);
        break;
      }
      case 'columns': {
        const list = splitList(o.value);
        resolved[o.key] = list;
        canonical.push(`${o.key}=${fmtColumns(list)}`);
        break;
      }
      case 'filter': {
        const list = splitList(o.value).map((item) => {
          const i = item.indexOf(':');
          if (i < 0) return { col: item, values: [] };
          return {
            col: item.slice(0, i).trim(),
            values: item
              .slice(i + 1)
              .split('|')
              .map((x) => x.trim())
              .filter(Boolean),
          };
        });
        resolved[o.key] = list;
        canonical.push(`${o.key}=${list.map((f) => quoteItem(f.values.length ? `${f.col}:${f.values.join('|')}` : f.col)).join(',')}`);
        break;
      }
      case 'sort': {
        const m = /^(.+?)(?::(\w+))?$/.exec(String(raw).trim());
        const col = unquote(m ? m[1] : String(raw));
        let dir = m && m[2] ? m[2].toLowerCase() : 'asc';
        if (dir !== 'asc' && dir !== 'desc') {
          warn('W204', `invalid sort direction "${m[2]}"; asc used`);
          dir = 'asc';
        }
        resolved[o.key] = { col, dir };
        canonical.push(m && m[2] ? `${o.key}=${quoteItem(col)}:${m[2].toLowerCase()}` : `${o.key}=${quoteItem(col)}`);
        break;
      }
      case 'name': {
        const v = String(raw);
        if (/^[A-Za-z0-9][\w-]*$/.test(v)) resolved[o.key] = v.toLowerCase();
        else if (isRelativeThemePath(v)) resolved[o.key] = v;
        else warn('W204', `invalid ${o.key} name "${raw}"; ignored`);
        canonical.push(`${o.key}=${/^[A-Za-z0-9][\w-]*$/.test(v) ? v.toLowerCase() : v}`);
        break;
      }
      case 'styles': {
        const list = splitList(o.value).map((item) => {
          const i = item.indexOf(':');
          return i < 0 ? { name: item, column: null } : { name: item.slice(0, i).trim(), column: item.slice(i + 1).trim() };
        });
        resolved[o.key] = list;
        canonical.push(`${o.key}=${list.map((s) => quoteItem(s.column ? `${s.name}:${s.column}` : s.name)).join(',')}`);
        break;
      }
      default:
        canonical.push(`${o.key}=${o.value}`);
    }
  }
  if (!toneCanon && type === 'callout' && aliasTone && resolved.tone === aliasTone) toneCanon = aliasTone;
  if (toneCanon) canonical.unshift(toneCanon);
  return { resolved, canonical };
}
