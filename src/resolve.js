// Theme resolution (§9.3) and style application (§10.2, §10.3) on top of the
// scanner's result. Runs inside the markdown-it core chain, so render() and
// lint() agree.

import { resolveThemeRef, compileThemeCss } from './themes.js';
import { isRelativeThemePath } from './schema.js';
import { wordsToAttrs, mergeAttrs } from './spans.js';
import { getDefaultExtensions, validateProps, conflictMessage } from './extensions.js';

const BARE_THEME_RE = /^[A-Za-z0-9][\w-]*$/;

// opts.themes: resolver(ref) -> parsed NAME.theme.json | null, or an object map
// opts.theme:  a theme reference that overrides the document's `theme:`
export function resolveDocument(sc, opts = {}) {
  const warn = (code, line, message) => sc.warnings.push({ code, line: line + 1, message });
  const resolved = new Map();
  const resolveAt = (ref, line, where) => {
    if (!BARE_THEME_RE.test(ref) && !isRelativeThemePath(ref)) {
      warn('W217', line, `${where} theme "${ref}" is not a name or a ./relative path inside the document's folder; the default theme is used`);
      return null;
    }
    const key = BARE_THEME_RE.test(ref) ? ref.toLowerCase() : ref;
    if (!resolved.has(key)) {
      const r = resolveThemeRef(key, opts.themes);
      resolved.set(key, r);
      if (r.origin === 'missing') {
        warn('W217', line, r.error ? `${where} theme "${ref}" could not be loaded (${r.error}); the default theme is used` : `${where} theme "${ref}" was not found (no ${key}.theme.json next to the document and no built-in theme of that name); the default theme is used`);
      } else if (r.theme) {
        for (const m of r.theme.warnings) warn('W217', line, `theme "${ref}": ${m}`);
      }
    }
    return resolved.get(key);
  };

  const fm = sc.frontMatter;
  const docRef = opts.theme || (fm && fm.theme) || null;
  sc.theme = docRef ? (BARE_THEME_RE.test(docRef) ? docRef.toLowerCase() : docRef) : null;
  sc.docTheme = docRef ? resolveAt(docRef, opts.theme ? 0 : fm.themeLine ?? 0, 'document') : null;
  for (const b of sc.blocks) {
    if (b.known && b.type === 'section' && b.opts && b.opts.theme) b.theme = resolveAt(b.opts.theme, b.line, 'section');
  }
  sc.themes = [...resolved.values()];
  sc.classWords = new Set();
  for (const r of sc.themes) if (r.theme) for (const n of Object.keys(r.theme.classes)) sc.classWords.add(n);
  sc.themeCss = sc.themes
    .filter((r) => r.origin === 'file' && r.id)
    .map((r) => compileThemeCss(r.id, r.theme))
    .join('');

  // style values: built-in or theme class words only (§10.2)
  const styles = fm ? fm.styles : new Map();
  sc.styles = styles;
  const checkMap = (map, what) => {
    for (const e of map.values()) {
      const { attrs, unknown } = wordsToAttrs(e.words, sc.classWords);
      e.attrs = attrs;
      if (unknown.length) {
        warn('W214', e.line, `${what}: unknown class word${unknown.length > 1 ? 's' : ''} ${unknown.map((w) => `"${w}"`).join(', ')} for "${e.key}" ignored (built-in words or theme class words only)`);
      }
    }
  };
  for (const s of styles.values()) checkMap(s.values, `style "${s.name}"`);
  for (const b of sc.blocks) {
    if (b.styleFence) checkMap(b.styleFence.map, 'style fence');
    b.styleRefs = [];
    for (const ref of (b.opts && b.opts.style) || []) {
      if (!styles.has(ref.name)) {
        warn('W214', b.line, `style "${ref.name}" is not defined under "styles:" in front matter; ignored`);
        continue;
      }
      b.styleRefs.push({ name: ref.name, column: ref.column || null, columnSeen: false, applied: false });
    }
  }
}

// Rules in force for tables inside the given blocks (outermost first). Each
// block contributes its style= list in order, then its style fence, so later
// rules win (§10.2 "later wins", §10.3 "wins conflicts").
function rulesFor(stack, styles) {
  const rules = [];
  for (const b of stack) {
    for (const r of b.styleRefs || []) rules.push({ map: styles.get(r.name).values, column: r.column, ref: r });
    if (b.styleFence) rules.push({ map: b.styleFence.map, column: null, ref: null });
  }
  return rules;
}

export function applyStyles(state, sc) {
  const warn = (code, line, message) => sc.warnings.push({ code, line, message });
  const toks = state.tokens;
  const stack = [];
  let table = null;
  for (let i = 0; i < toks.length; i++) {
    const t = toks[i];
    if (t.type === 'vdocmd_block_open' && t.meta && t.meta.block) {
      stack.push(t.meta.block);
      continue;
    }
    if (t.type === 'vdocmd_block_close') {
      stack.pop();
      continue;
    }
    if (t.type === 'table_open') {
      table = { headers: [], col: 0, body: false, rules: rulesFor(stack, sc.styles) };
      for (const r of table.rules) if (r.ref) r.ref.applied = true;
      continue;
    }
    if (!table) {
      if (t.type === 'inline') inlineLookups(t, sc, warn);
      continue;
    }
    switch (t.type) {
      case 'table_close':
        table = null;
        break;
      case 'tbody_open':
        table.body = true;
        break;
      case 'tr_open':
        table.col = 0;
        break;
      case 'th_close':
      case 'td_close':
        table.col++;
        break;
      case 'inline': {
        inlineLookups(t, sc, warn);
        if (!table.body) {
          table.headers[table.col] = t.content.trim();
          for (const r of table.rules) if (r.ref && r.column && r.column === table.headers[table.col]) r.ref.columnSeen = true;
          break;
        }
        if (!table.rules.length) break;
        const text = t.content.trim();
        const header = table.headers[table.col];
        let hit = null;
        for (const r of table.rules) {
          if (r.column && r.column !== header) continue;
          const e = r.map.get(text);
          if (e) hit = e; // later wins
        }
        if (hit) {
          hit.used = true;
          const meta = { ...hit.attrs, label: text, names: [], unknown: [], fromStyle: true };
          const open = new state.Token('vdocmd_span_open', 'span', 1);
          open.meta = meta;
          const close = new state.Token('vdocmd_span_close', 'span', -1);
          close.meta = meta;
          t.children = [open, ...(t.children || []), close];
        }
        break;
      }
      default:
    }
  }

  // W215: a value rule that matches no cell in its scope (typos such as Blokced)
  const checked = new Set();
  for (const b of sc.blocks) {
    for (const r of b.styleRefs || []) {
      if (r.column && r.applied && !r.columnSeen) warn('W214', b.line + 1, `style=${r.name}:${r.column}: no table here has a column headed exactly "${r.column}"`);
      if (!r.applied || checked.has(r.name)) continue;
      checked.add(r.name);
    }
    if (b.styleFence) {
      for (const e of b.styleFence.map.values()) if (!e.used) warn('W215', e.line + 1, `style fence value "${e.key}" matches no table cell in ::: ${b.name}`);
    }
  }
  for (const name of checked) {
    for (const e of sc.styles.get(name).values.values()) {
      if (!e.used) warn('W215', e.line + 1, `style "${name}" value "${e.key}" matches no table cell where the style is applied`);
    }
  }
}

// [Blocked]{.status}: an explicit lookup of the span's text in the named
// style (§7.2, §10.2); theme class words add their class; anything else is W209.
function inlineLookups(t, sc, warn) {
  if (!t.children) return;
  let breaks = 0;
  for (const c of t.children) {
    if (c.type === 'softbreak' || c.type === 'hardbreak') breaks++;
    if (c.type !== 'vdocmd_span_open' || c.meta.fromStyle || c.meta.resolved) continue;
    const m = c.meta;
    m.resolved = true;
    const line = t.map ? t.map[0] + breaks + 1 : 0;
    let acc = { badge: false, bold: false, highlight: false, line: false, lineSize: null, fill: false, icon: null, iconFlag: false, dir: null, color: null, classes: [] };
    const unknown = [...m.unknown];
    for (const name of m.names) {
      const style = sc.styles.get(name);
      if (style) {
        const text = String(m.label || '').trim();
        const e = style.values.get(text);
        if (e) {
          e.used = true;
          acc = mergeAttrs(acc, e.attrs);
        } else warn('W216', line, `style "${name}" has no entry for "${text}"; the text stays plain`);
      } else if (sc.classWords.has(name.toLowerCase())) {
        acc.classes = [...new Set([...acc.classes, name.toLowerCase()])];
      } else unknown.push('.' + name);
    }
    if (unknown.length && line) {
      warn('W209', line, `unknown span word${unknown.length > 1 ? 's' : ''} ${unknown.map((w) => `"${w}"`).join(', ')} ignored (not a built-in word, a theme class word or a style in front matter)`);
    }
    // words written on the span win over the style's words
    Object.assign(m, mergeAttrs(acc, m));
  }
}


// Extension blocks (V2, SPEC §14): look each hyphenated block up in the
// page's registry, check its props against the declared schema (before any
// extension code exists on the page), and collect the plain data the viewer
// hands to the extension. Nothing here runs extension code.
// opts.extensions: a registry from createRegistry(), null (none installed) or
// undefined (the default registry: the built-ins in Node).
export function resolveExtensions(sc, opts = {}) {
  const reg = opts.extensions !== undefined ? opts.extensions : getDefaultExtensions();
  sc.extBlocks = [];
  for (const b of sc.blocks) {
    if (!b.ext || b.overNested) continue;
    const warn = (code, message) => sc.warnings.push({ code, line: b.line + 1, message });
    const r = reg ? reg.resolve(b.name) : { state: 'missing', code: 'W601', message: b.name + ' is not installed; shown as plain content', entry: null, conflict: false };
    if (r.conflict && r.entry) warn('W607', conflictMessage(b.name, r.conflict));
    let props = {};
    if (r.state === 'ready') {
      const v = validateProps(r.entry.manifest, b.extOpts, b.extWords, warn);
      props = v.props;
      if (v.extraWords.length) warn('W206', 'words on the opener are not read: "' + v.extraWords.join(' ') + '"; put a title heading in the body');
    } else warn(r.code, r.message);
    // title: a heading as the first body line (like every other block)
    let f = b.bodyStart;
    while (f < b.contentEnd && sc.info[f] && sc.info[f].kind === 'blank') f++;
    const tl = f < b.contentEnd && sc.info[f] && sc.info[f].owner === b && sc.info[f].kind === 'heading' ? f : null;
    // children: +++ markers directly inside this block
    const marks = [];
    for (let i = b.bodyStart; i < b.contentEnd; i++) if (sc.info[i] && sc.info[i].owner === b && sc.info[i].kind === 'marker') marks.push(i);
    const children = marks.map((m, k) => ({ title: sc.info[m].label, text: sc.lines.slice(m + 1, k + 1 < marks.length ? marks[k + 1] : b.contentEnd).join('\n').trim() }));
    b.extInfo = {
      id: sc.extBlocks.length,
      state: r.state,
      code: r.code,
      manifest: r.state === 'ready' ? r.entry.manifest : null,
      props,
      title: tl != null ? sc.info[tl].text : null,
      titleLine: tl,
      children,
    };
    sc.extBlocks.push(b);
  }
}

