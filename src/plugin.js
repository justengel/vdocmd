// markdown-it plugin implementing the vdocmd V1.3 block grammar and spans.
// Structure comes from scan.js (shared with lint/fmt); this file turns it into
// tokens. All generated markup is escaped; documents can never inject HTML,
// inline scripts or style attributes. Nothing is inferred: values, numbers and
// dates are shown as written (SPEC-v1.3 §1).

import { scan, startsTable } from './scan.js';
import { autoCols } from './schema.js';
import { escapeHtml as esc } from './util.js';
import { spanRule, spanOpenHtml, spanCloseHtml } from './spans.js';
import { resolveDocument, applyStyles, resolveExtensions } from './resolve.js';

function pushHtml(state, html) {
  const t = state.push('vdocmd_html', '', 0);
  t.content = html;
  t.block = true;
  return t;
}

function pushInline(state, text, line) {
  const t = state.push('inline', '', 0);
  t.content = text;
  t.map = [line, line + 1];
  t.children = [];
  return t;
}

function tokenizeRange(state, start, end) {
  if (start >= end) return;
  const oldMax = state.lineMax;
  const oldParent = state.parentType;
  state.lineMax = end;
  state.parentType = 'vdocmd';
  state.md.block.tokenize(state, start, end);
  state.lineMax = oldMax;
  state.parentType = oldParent;
}

// Tokenize [start, end) leaving out the given structural lines.
function tokenizeSkipping(state, start, end, skip) {
  let s = start;
  for (const k of [...skip].filter((x) => x >= start && x < end).sort((a, b) => a - b)) {
    tokenizeRange(state, s, k);
    s = k + 1;
  }
  tokenizeRange(state, s, end);
}

function hasContent(lines, start, end) {
  for (let i = start; i < end; i++) if (lines[i].trim() !== '') return true;
  return false;
}

function attrs(obj) {
  let s = '';
  for (const [k, v] of Object.entries(obj)) {
    if (v === null || v === undefined || v === false || v === '') continue;
    s += ` ${k}="${esc(v === true ? 'true' : v)}"`;
  }
  return s;
}

function pushTitle(state, b, tag = 'div') {
  if (!b.title || !b.title.text) return;
  pushHtml(state, `<${tag} class="vd-title"${attrs({ 'data-level': b.title.level ? String(b.title.level) : null })}>`);
  pushInline(state, b.title.text, b.title.line);
  pushHtml(state, `</${tag}>`);
}

// Panel body: everything except the title line.
function panelBody(state, b) {
  const skip = b.title ? [b.title.line] : [];
  tokenizeSkipping(state, b.bodyStart, b.contentEnd, skip);
}

// ---- source line ranges (opt-in: render(src, { sourceMap: true })) ---------
// data-vd-src="START-END" is 1-based and inclusive, over the normalized source
// lines. The viewer's hidden "Show source toggles" setting reads it. Off by
// default, so the CLI output and the golden HTML stay byte-identical.

// 1-based number of the last non-blank line in [start, end) (0-based), or start + 1.
function lastLine(lines, start, end) {
  for (let k = end - 1; k > start; k--) if (lines[k] !== undefined && lines[k].trim() !== '') return k + 1;
  return start + 1;
}

function srcRange(state, start, end) {
  const sc = state.env.vdocmd;
  if (!sc || !sc.sourceMap) return null;
  return `${start + 1}-${lastLine(sc.lines, start, end)}`;
}

function blockSrc(state, b) {
  return srcRange(state, b.line, b.closeLine != null ? b.closeLine + 1 : b.contentEnd);
}

function renderChildren(state, b, lines, childClass) {
  const start = b.bodyStart;
  const end = b.contentEnd;
  if (b.mode === 'none') {
    pushHtml(state, `<article class="vd-child vd-untitled${childClass ? ' ' + childClass : ''}" data-index="0"${attrs({ 'data-vd-src': srcRange(state, start, end) })}><div class="vd-child-body">`);
    tokenizeRange(state, start, end);
    pushHtml(state, '</div></article>');
    return;
  }
  const first = b.parts[0].line;
  if (hasContent(lines, start, first)) {
    pushHtml(state, '<div class="vd-intro">');
    tokenizeRange(state, start, first);
    pushHtml(state, '</div>');
  }
  b.parts.forEach((p, k) => {
    const cEnd = k + 1 < b.parts.length ? b.parts[k + 1].line : end;
    const cls = `vd-child${p.label ? '' : ' vd-untitled'}${childClass ? ' ' + childClass : ''}`;
    pushHtml(state, `<article class="${cls}"${attrs({ 'data-label': p.label, 'data-index': String(k), 'data-vd-src': srcRange(state, p.line, cEnd) })}>`);
    if (p.label) {
      pushHtml(state, '<div class="vd-label">');
      pushInline(state, p.label, p.line);
      pushHtml(state, '</div>');
    }
    pushHtml(state, '<div class="vd-child-body">');
    tokenizeRange(state, p.line + 1, cEnd);
    pushHtml(state, '</div></article>');
  });
}

function metricTile(state, label, labelLine, valueText, valueLine, details) {
  pushHtml(state, '<div class="vd-metric">');
  if (label) {
    pushHtml(state, '<div class="vd-metric-label">');
    pushInline(state, label, labelLine);
    pushHtml(state, '</div>');
  }
  pushHtml(state, '<div class="vd-metric-value">');
  if (valueText) pushInline(state, valueText, valueLine);
  pushHtml(state, '</div>');
  for (const d of details) {
    pushHtml(state, '<div class="vd-metric-detail">');
    pushInline(state, d.text, d.line);
    pushHtml(state, '</div>');
  }
  pushHtml(state, '</div>');
}

function renderMetricsList(state, b) {
  const items = b.items;
  const cols = b.opts.cols === 'auto' ? autoCols(items.length) : b.opts.cols;
  pushHtml(state, `<div class="vd-metric-grid"${attrs({ 'data-cols': String(cols) })}>`);
  for (const it of items) {
    metricTile(state, it.label, it.line, it.main, it.line, it.detail ? [{ text: it.detail, line: it.line }] : []);
  }
  pushHtml(state, '</div>');
}

function renderMetricsTiles(state, b, lines) {
  const start = b.bodyStart;
  const first = b.parts[0].line;
  if (hasContent(lines, start, first)) {
    pushHtml(state, '<div class="vd-intro">');
    tokenizeRange(state, start, first);
    pushHtml(state, '</div>');
  }
  const cols = b.opts.cols === 'auto' ? autoCols(b.parts.length) : b.opts.cols;
  pushHtml(state, `<div class="vd-metric-grid"${attrs({ 'data-cols': String(cols) })}>`);
  for (const p of b.parts) {
    const [v, ...rest] = p.rows;
    metricTile(
      state,
      p.label,
      p.line,
      v !== undefined ? lines[v].trim() : '',
      v,
      rest.map((i) => ({ text: lines[i].trim(), line: i })),
    );
  }
  pushHtml(state, '</div>');
}

function renderProgress(state, items) {
  pushHtml(state, '<ul class="vd-progress-list">');
  for (const it of items) {
    const ok = it.pct !== null;
    const pct = ok ? Math.max(0, Math.min(100, Math.round(it.pct))) : null;
    pushHtml(state, `<li class="vd-progress-item"${attrs({ 'data-value': ok ? String(pct) : null })}><span class="vd-progress-label">`);
    pushInline(state, it.label, it.line);
    pushHtml(state, '</span>');
    if (ok) pushHtml(state, `<progress class="vd-bar" max="100" value="${pct}">${pct}%</progress>`);
    pushHtml(state, `<span class="vd-progress-value">${esc(it.value)}</span></li>`);
  }
  pushHtml(state, '</ul>');
}

function renderTimeline(state, items) {
  pushHtml(state, '<ol class="vd-timeline-list">');
  for (const it of items) {
    // <time datetime> is invisible standard HTML; the label is shown verbatim (A4)
    const iso = /^\d{4}(-\d{2}){0,2}$/.test(it.label) ? it.label : null;
    pushHtml(state, `<li class="vd-event"><time class="vd-when"${attrs({ datetime: iso })}>`);
    pushInline(state, it.label, it.line);
    pushHtml(state, '</time><div class="vd-what">');
    pushInline(state, it.value, it.line);
    pushHtml(state, '</div></li>');
  }
  pushHtml(state, '</ol>');
}

function renderProps(state, items) {
  pushHtml(state, '<dl class="vd-props">');
  for (const it of items) {
    pushHtml(state, '<div class="vd-prop"><dt>');
    pushInline(state, it.label, it.line);
    pushHtml(state, '</dt><dd>');
    pushInline(state, it.value, it.line);
    pushHtml(state, '</dd></div>');
  }
  pushHtml(state, '</dl>');
}

// steps: a `-` list is numbered (A11)
function numberLists(state, from, level) {
  const stack = [];
  for (let i = from; i < state.tokens.length; i++) {
    const t = state.tokens[i];
    if (t.type === 'bullet_list_open') {
      const top = t.level === level;
      stack.push(top);
      if (top) {
        t.type = 'ordered_list_open';
        t.tag = 'ol';
      }
    } else if (t.type === 'bullet_list_close') {
      if (stack.pop()) {
        t.type = 'ordered_list_close';
        t.tag = 'ol';
      }
    }
  }
}

function renderBlock(state, b) {
  const lines = state.env.vdocmd.lines;
  const start = b.bodyStart;
  const end = b.contentEnd;
  const o = b.opts;
  // data-unclosed="LINE" lets the viewer's banner link to the unclosed block (§4.5)
  const base = (extra) => attrs({ 'data-block': b.name, ...extra, 'data-unclosed': b.autoClosed ? String(b.line + 1) : null, 'data-vd-src': blockSrc(state, b) });
  const styleAttr = o && o.style && o.style.length ? o.style.map((s) => (s.column ? `${s.name}:${s.column}` : s.name)).join(',') : null;

  if (b.ext && !b.overNested && b.extInfo) {
    // Extension block (V2, SPEC §14). The core always renders the body as
    // ordinary sanitized Markdown: that is the placeholder card when the
    // extension is missing, and the no-JS fallback when it is installed. The
    // viewer replaces the body with the extension's output only after the
    // extension has rendered successfully.
    const x = b.extInfo;
    pushHtml(state, `<div class="vd-block vd-ext"${base({ 'data-ext': b.name, 'data-ext-id': String(x.id), 'data-ext-state': x.state === 'ready' ? 'pending' : 'placeholder', 'data-ext-code': x.code })}>`);
    if (x.state !== 'ready') pushHtml(state, `<span class="vd-chip vd-ext-chip">${esc(b.name)}: ${esc(x.code === 'W604' ? 'needs a different vdocmd version' : x.code === 'W605' ? 'local extensions are off here' : 'extension not installed')}</span>`);
    let from = start;
    if (x.titleLine != null) {
      pushHtml(state, '<div class="vd-ext-title">');
      tokenizeRange(state, x.titleLine, x.titleLine + 1);
      pushHtml(state, '</div>');
      from = x.titleLine + 1;
    }
    const bo = state.push('vdocmd_ext_body_open', '', 0);
    bo.block = true;
    bo.meta = { block: b };
    tokenizeRange(state, from, end);
    const bc = state.push('vdocmd_ext_body_close', '', 0);
    bc.block = true;
    bc.meta = { block: b };
    pushHtml(state, '</div>');
    return;
  }

  if (b.overNested || !b.known) {
    const cls = b.overNested ? 'vd-overnested' : 'vd-unknown';
    pushHtml(state, `<div class="vd-block ${cls}"${base({})}>`);
    if (!b.known) pushHtml(state, `<span class="vd-chip vd-unknown-chip">unknown block: ${esc(b.name)}</span>`);
    pushHtml(state, '<div class="vd-body">');
    tokenizeRange(state, start, end);
    pushHtml(state, '</div></div>');
    return;
  }

  switch (b.type) {
    case 'callout': {
      const tone = o.tone || null;
      const common = { 'data-tone': tone, 'data-style': styleAttr };
      if (o.collapse) {
        pushHtml(state, `<details class="vd-block vd-callout"${base({ ...common, 'data-collapse': 'true' })}><summary class="vd-title">`);
        if (b.title && b.title.text) pushInline(state, b.title.text, b.title.line);
        else pushHtml(state, esc(tone ? tone.charAt(0).toUpperCase() + tone.slice(1) : 'Note'));
        pushHtml(state, '</summary><div class="vd-body">');
        panelBody(state, b);
        pushHtml(state, '</div></details>');
      } else {
        pushHtml(state, `<aside class="vd-block vd-callout"${base({ ...common, role: 'note' })}>`);
        pushTitle(state, b);
        pushHtml(state, '<div class="vd-body">');
        panelBody(state, b);
        pushHtml(state, '</div></aside>');
      }
      return;
    }
    case 'cards':
    case 'tabs':
    case 'compare':
    case 'board': {
      const n = b.mode === 'none' ? 1 : b.parts.length;
      const extra = { 'data-mobile': o.mobile, 'data-count': String(n), 'data-style': styleAttr };
      if (b.type === 'cards') extra['data-cols'] = String(o.cols === 'auto' ? autoCols(n) : o.cols);
      pushHtml(state, `<section class="vd-block vd-${b.type}"${base(extra)}>`);
      renderChildren(state, b, lines, b.type === 'board' ? 'vd-column' : '');
      pushHtml(state, '</section>');
      return;
    }
    case 'metrics': {
      if (b.childBlock) {
        pushHtml(state, `<section class="vd-block vd-metrics"${base({ 'data-form': 'tiles', 'data-mobile': o.mobile, 'data-style': styleAttr })}>`);
        renderMetricsTiles(state, b, lines);
        pushHtml(state, '</section>');
        return;
      }
      pushHtml(state, `<section class="vd-block vd-metrics"${base({ 'data-form': 'list', 'data-mobile': o.mobile, 'data-style': styleAttr })}>`);
      pushTitle(state, b);
      if (b.items) renderMetricsList(state, b);
      else {
        pushHtml(state, '<div class="vd-body">');
        panelBody(state, b);
        pushHtml(state, '</div>');
      }
      pushHtml(state, '</section>');
      return;
    }
    case 'progress':
    case 'timeline':
    case 'props': {
      const extra = { 'data-style': styleAttr };
      if (b.type === 'timeline') extra['data-dir'] = o.dir;
      pushHtml(state, `<section class="vd-block vd-${b.type}"${base(extra)}>`);
      pushTitle(state, b);
      if (!b.items) {
        pushHtml(state, '<div class="vd-body">');
        panelBody(state, b);
        pushHtml(state, '</div>');
      } else if (b.type === 'progress') renderProgress(state, b.items);
      else if (b.type === 'timeline') renderTimeline(state, b.items);
      else renderProps(state, b.items);
      pushHtml(state, '</section>');
      return;
    }
    case 'table': {
      const extra = {
        'data-search': o.search ? 'true' : null,
        'data-filter': o.filter.map((f) => f.col).join(','),
        // JSON, because column names and preset values may contain commas
        'data-filter-preset': o.filter.some((f) => f.values.length)
          ? JSON.stringify(Object.fromEntries(o.filter.filter((f) => f.values.length).map((f) => [f.col, f.values])))
          : null,
        'data-sort': o.sort ? o.sort.col : null,
        'data-sort-dir': o.sort ? o.sort.dir : null,
        'data-hide': o.hide.join(','),
        'data-limit': o.limit ? String(o.limit) : null,
        'data-mobile': o.mobile,
        'data-style': styleAttr,
      };
      pushHtml(state, `<section class="vd-block vd-table"${base(extra)}>`);
      pushTitle(state, b);
      pushHtml(state, '<div class="vd-body">');
      panelBody(state, b);
      pushHtml(state, '</div></section>');
      return;
    }
    case 'details': {
      pushHtml(state, `<details class="vd-block vd-details"${base({ 'data-style': styleAttr })}${o.open ? ' open' : ''}><summary class="vd-title">`);
      if (b.title && b.title.text) pushInline(state, b.title.text, b.title.line);
      else pushHtml(state, 'Details');
      pushHtml(state, '</summary><div class="vd-body">');
      panelBody(state, b);
      pushHtml(state, '</div></details>');
      return;
    }
    case 'figure': {
      pushHtml(state, `<figure class="vd-block vd-figure"${base({ 'data-width': o.width, 'data-style': styleAttr })}>`);
      pushTitle(state, b);
      // first paragraph (after the title) = media, the rest = caption
      let i = b.title ? b.title.line + 1 : start;
      while (i < end && lines[i].trim() === '') i++;
      let j = i;
      while (j < end && lines[j].trim() !== '') j++;
      // an image line followed directly by text: the image is the media, the
      // text the caption (compact figure, §3.1)
      if (j > i + 1 && /^\s*!\[/.test(lines[i])) j = i + 1;
      tokenizeRange(state, i, j);
      if (hasContent(lines, j, end)) {
        pushHtml(state, '<figcaption class="vd-caption">');
        tokenizeRange(state, j, end);
        pushHtml(state, '</figcaption>');
      }
      pushHtml(state, '</figure>');
      return;
    }
    case 'pagebreak': {
      pushHtml(state, `<div class="vd-pagebreak"${base({ role: 'separator', 'aria-label': 'Page break' })}></div>`);
      if (hasContent(lines, start, end)) tokenizeRange(state, start, end);
      return;
    }
    case 'lines': {
      const rows = Math.min(12, Math.max(1, Number(o.rows) || 3));
      pushHtml(state, `<div class="vd-block vd-lines"${base({ 'data-rows': String(rows), 'data-style': styleAttr, role: 'img', 'aria-label': rows + ' writing lines' })}>`);
      if (hasContent(lines, start, end)) {
        pushHtml(state, '<div class="vd-lines-label">');
        tokenizeRange(state, start, end);
        pushHtml(state, '</div>');
      }
      for (let i = 0; i < rows; i++) pushHtml(state, '<div class="vd-line-row" aria-hidden="true"></div>');
      pushHtml(state, '</div>');
      return;
    }
    case 'section': {
      // cols=N puts the section's direct children side by side (the title
      // spans every column); cols=auto fits as many columns as the width allows
      const cols = o.cols == null ? null : String(o.cols);
      pushHtml(state, `<section class="vd-block vd-section"${base({ 'data-theme': o.theme, 'data-density': o.density, 'data-cols': cols, 'data-style': styleAttr })}>`);
      pushTitle(state, b);
      panelBody(state, b);
      pushHtml(state, '</section>');
      return;
    }
    case 'steps': {
      pushHtml(state, `<section class="vd-block vd-steps"${base({ 'data-style': styleAttr })}>`);
      pushTitle(state, b);
      pushHtml(state, '<div class="vd-body">');
      const from = state.tokens.length;
      const level = state.level;
      panelBody(state, b);
      numberLists(state, from, level);
      pushHtml(state, '</div></section>');
      return;
    }
    default: {
      // tree and anything else rendered as a container of Markdown
      const extra = b.type === 'tree' ? { 'data-collapse': o.collapse ? 'true' : null } : {};
      pushHtml(state, `<section class="vd-block vd-${b.type}"${base({ ...extra, 'data-style': styleAttr })}>`);
      pushTitle(state, b);
      pushHtml(state, '<div class="vd-body">');
      panelBody(state, b);
      pushHtml(state, '</div></section>');
    }
  }
}

function vdocmdBlock(state, startLine, endLine, silent) {
  const sc = state.env && state.env.vdocmd;
  if (!sc) return false;
  const li = sc.info[startLine];
  if (!li) return false;
  if (li.kind === 'header') {
    // the hidden <!-- vdocmd: ... --> first line, plus any front matter after it
    if (startLine !== 0) return false;
    if (silent) return true;
    state.line = sc.frontMatter ? sc.frontMatter.end : 1;
    return true;
  }
  if (li.kind === 'frontmatter') {
    if (!sc.frontMatter || startLine !== sc.frontMatter.start) return false;
    if (silent) return true;
    state.line = sc.frontMatter.end;
    return true;
  }
  if (li.kind !== 'open') return false;
  if (state.sCount[startLine] - state.blkIndent >= 4) return false;
  const b = li.block;
  const after = b.closeLine != null ? b.closeLine + 1 : b.contentEnd;
  if (after > endLine) return false;
  if (silent) return true;
  const open = state.push('vdocmd_block_open', '', 0);
  open.map = [startLine, after];
  open.hidden = true;
  open.meta = { block: b };
  renderBlock(state, b);
  const close = state.push('vdocmd_block_close', '', 0);
  close.hidden = true;
  close.meta = { block: b };
  state.line = after;
  return true;
}

// ---- core pass (after inline parsing) ---------------------------------------

function bannerHtml(unclosed) {
  const n = unclosed.length;
  const ls = unclosed.map((w) => w.line);
  const what = n === 1 ? '1 block is not closed' : `${n} blocks are not closed`;
  return (
    `<div class="vd-banner vd-banner-unclosed" role="alert"${attrs({ 'data-lines': ls.join(',') })}>` +
    `${esc(what)}: line${n === 1 ? '' : 's'} ${esc(ls.join(', '))}</div>\n`
  );
}

// Top-level Markdown chunks (outside ::: blocks) get data-vd-src; a top-level
// heading also gets data-vd-section: the heading plus everything up to the
// next top-level heading of the same or a higher level (or the end).
const headingLevel = (t) => +t.tag.slice(1);
function markTopLevel(state, sc) {
  const top = [];
  let depth = 0;
  for (const t of state.tokens) {
    if (t.type === 'vdocmd_block_open') depth++;
    else if (t.type === 'vdocmd_block_close') depth--;
    else if (depth === 0 && t.level === 0 && t.block && t.map && t.nesting >= 0 && t.type !== 'inline') top.push(t);
  }
  const heads = top.filter((t) => t.type === 'heading_open');
  for (const t of top) {
    t.attrSet('data-vd-src', `${t.map[0] + 1}-${lastLine(sc.lines, t.map[0], t.map[1])}`);
    if (t.type !== 'heading_open') continue;
    const lv = headingLevel(t);
    const next = heads.find((h) => h.map[0] > t.map[0] && headingLevel(h) <= lv);
    t.attrSet('data-vd-section', `${t.map[0] + 1}-${lastLine(sc.lines, t.map[0], next ? next.map[0] : sc.lines.length)}`);
  }
}

// Plain data for extension blocks that are ready (SPEC §14.4): the first
// table and the first list of the body as cell / item text, plus the token
// range of the body so render() can give the extension the sanitized HTML.
function inlineText(tok) {
  if (!tok || !tok.children) return tok ? String(tok.content || '') : '';
  let s = '';
  for (const c of tok.children) {
    if (c.type === 'text' || c.type === 'code_inline') s += c.content;
    else if (c.type === 'softbreak' || c.type === 'hardbreak') s += ' ';
  }
  return s.trim();
}
const MAX_ROWS = 2000;
const MAX_COLS = 64;
export function extensionData(tokens) {
  const out = [];
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i];
    if (t.type !== 'vdocmd_ext_body_open') continue;
    const b = t.meta.block;
    let j = i + 1;
    while (j < tokens.length && !(tokens[j].type === 'vdocmd_ext_body_close' && tokens[j].meta.block === b)) j++;
    let table = null;
    let list = null;
    for (let k = i + 1; k < j; k++) {
      const s = tokens[k];
      if (!table && s.type === 'table_open') {
        table = { head: [], rows: [] };
        let row = null;
        let inHead = false;
        for (k++; k < j && tokens[k].type !== 'table_close'; k++) {
          const c = tokens[k];
          if (c.type === 'thead_open') inHead = true;
          else if (c.type === 'thead_close') inHead = false;
          else if (c.type === 'tr_open') row = [];
          else if (c.type === 'tr_close') {
            if (inHead && !table.head.length) table.head = row;
            else if (table.rows.length < MAX_ROWS) table.rows.push(row);
          } else if (c.type === 'inline' && row && row.length < MAX_COLS) row.push(inlineText(c));
        }
      } else if (!list && (s.type === 'bullet_list_open' || s.type === 'ordered_list_open')) {
        list = [];
        const lv = s.level;
        for (k++; k < j && !(tokens[k].level === lv && /_list_close$/.test(tokens[k].type)); k++) {
          const c = tokens[k];
          if (c.type === 'list_item_open' && c.level === lv + 1 && list.length < MAX_ROWS) {
            let m = k + 1;
            while (m < j && tokens[m].type !== 'inline' && tokens[m].type !== 'list_item_close') m++;
            list.push(m < j && tokens[m].type === 'inline' ? inlineText(tokens[m]) : '');
          }
        }
      }
    }
    out.push({ block: b, table, list, start: i + 1, end: j });
  }
  return out;
}

// .fill in a header cell tints the whole column; in a body cell tints that cell.
function fillOf(inline) {
  if (!inline || !inline.children) return null;
  for (const c of inline.children) {
    if (c.type === 'vdocmd_span_open' && c.meta && c.meta.fill) return c.meta.color || 'yellow';
  }
  return null;
}

function applyFill(state) {
  const toks = state.tokens;
  let table = null;
  for (let i = 0; i < toks.length; i++) {
    const t = toks[i];
    if (t.type === 'table_open') {
      table = { col: 0, body: false, cols: {} };
      continue;
    }
    if (!table) continue;
    if (t.type === 'table_close') {
      table = null;
      continue;
    }
    if (t.type === 'tbody_open') table.body = true;
    if (t.type === 'tr_open') table.col = 0;
    if (t.type === 'th_close' || t.type === 'td_close') table.col++;
    if (t.type !== 'inline' || i === 0) continue;
    const prev = toks[i - 1];
    if (prev.type !== 'th_open' && prev.type !== 'td_open') continue;
    const color = fillOf(t);
    if (!table.body && color) table.cols[table.col] = color;
    const colColor = table.cols[table.col];
    if (colColor) {
      prev.attrJoin('class', 'vd-fill-col');
      prev.attrSet('data-fill', colColor);
    }
    if (table.body && color) {
      prev.attrJoin('class', 'vd-fill-cell');
      prev.attrSet('data-fill', color);
    }
  }
}

function postRule(state) {
  const sc = state.env.vdocmd;
  const toks = state.tokens;
  if (sc.sourceMap) markTopLevel(state, sc);
  // named styles, style fences, inline lookups, theme class words, W209
  applyStyles(state, sc);
  applyFill(state);
  for (const t of toks) {
    if (t.type !== 'inline' || !t.children) continue;
    const ch = t.children;
    for (let k = 0; k < ch.length; k++) {
      const c = ch[k];
      // tooltip: [term](# "definition") - the standard link title (A29)
      if (c.type === 'link_open' && c.attrGet('href') === '#' && c.attrGet('title')) {
        c.type = 'vdocmd_tip_open';
        c.meta = { tip: c.attrGet('title') };
        let depth = 0;
        for (let j = k + 1; j < ch.length; j++) {
          if (ch[j].type === 'link_open') depth++;
          if (ch[j].type === 'link_close') {
            if (depth === 0) {
              ch[j].type = 'vdocmd_tip_close';
              break;
            }
            depth--;
          }
        }
      }
    }
  }
  const unclosed = sc.warnings.filter((w) => w.code === 'W101');
  if (unclosed.length) {
    const t = new state.Token('vdocmd_html', '', 0);
    t.block = true;
    t.content = bannerHtml(unclosed);
    toks.unshift(t);
  }
  sc.warnings.sort((a, b) => a.line - b.line || a.code.localeCompare(b.code));
}

// GFM task lists: "- [ ]" / "- [x]" become li.vd-task with a decorative
// .vd-check span. No form input is emitted, so documents still cannot run code.
const TASK_RE = /^\[([ xX])\](?:[ \t]+|$)/;
function taskListRule(state) {
  const tokens = state.tokens;
  for (let i = 0; i < tokens.length; i++) {
    if (tokens[i].type !== 'list_item_open') continue;
    let inline = null;
    for (let j = i + 1; j < tokens.length; j++) {
      if (tokens[j].type === 'list_item_close' && tokens[j].level === tokens[i].level) break;
      if (tokens[j].type === 'inline') {
        inline = tokens[j];
        break;
      }
    }
    if (!inline) continue;
    const m = TASK_RE.exec(inline.content);
    if (!m) continue;
    const checked = m[1] !== ' ';
    tokens[i].attrJoin('class', 'vd-task');
    tokens[i].attrSet('data-checked', checked ? 'true' : 'false');
    inline.content = inline.content.slice(m[0].length);
    if (inline.children && inline.children.length) {
      const first = inline.children[0];
      if (first.type === 'text') first.content = first.content.replace(TASK_RE, '');
      else if (first.type === 'softbreak' || first.type === 'hardbreak') {
        /* leave */
      }
    }
    const mark = new state.Token('vdocmd_check', '', 0);
    mark.content = `<span class="vd-check" data-checked="${checked ? 'true' : 'false'}" aria-hidden="true"></span>`;
    tokens.splice(i + 1, 0, mark);
  }
  // A table cell whose whole text is [ ] or [x] becomes the same decorative check.
  for (let i = 0; i < tokens.length; i++) {
    if (tokens[i].type !== 'inline' || i === 0) continue;
    const prev = tokens[i - 1];
    if (prev.type !== 'td_open' && prev.type !== 'th_open') continue;
    const m = /^\[([ xX])\]$/.exec(tokens[i].content.trim());
    if (!m) continue;
    const checked = m[1] !== ' ';
    tokens[i].content = '';
    tokens[i].children = [];
    const mark = new state.Token('vdocmd_check', '', 0);
    mark.content = `<span class="vd-check vd-check-cell" data-checked="${checked ? 'true' : 'false'}" aria-hidden="true"></span>`;
    tokens.splice(i, 0, mark);
    i++;
  }
}

export default function vdocmdPlugin(md) {
  md.core.ruler.after('normalize', 'vdocmd_scan', (state) => {
    if (state.inlineMode) return;
    state.env.vdocmd = scan(state.src);
    state.env.vdocmd.sourceMap = !!(state.env.vdocmdOptions && state.env.vdocmdOptions.sourceMap);
    resolveDocument(state.env.vdocmd, state.env.vdocmdOptions || {});
    resolveExtensions(state.env.vdocmd, state.env.vdocmdOptions || {});
  });
  md.block.ruler.before('table', 'vdocmd_block', vdocmdBlock, {
    alt: ['paragraph', 'reference', 'blockquote', 'list'],
  });
  md.inline.ruler.before('link', 'vdocmd_span', spanRule);
  md.core.ruler.push('vdocmd_post', (state) => {
    if (state.inlineMode) return;
    postRule(state);
  });
  md.core.ruler.after('inline', 'vdocmd_tasks', (state) => {
    if (state.inlineMode) return;
    taskListRule(state);
  });
  md.renderer.rules.vdocmd_check = (tokens, idx) => tokens[idx].content;

  md.renderer.rules.vdocmd_html = (tokens, idx) => tokens[idx].content;
  md.renderer.rules.vdocmd_block_open = () => '';
  md.renderer.rules.vdocmd_ext_body_open = () => '<div class="vd-body">';
  md.renderer.rules.vdocmd_ext_body_close = () => '</div>';
  md.renderer.rules.vdocmd_block_close = () => '';
  md.renderer.rules.vdocmd_span_open = (tokens, idx) => spanOpenHtml(tokens[idx].meta);
  md.renderer.rules.vdocmd_span_close = (tokens, idx) => spanCloseHtml(tokens[idx].meta);
  md.renderer.rules.vdocmd_tip_open = (tokens, idx) =>
    `<span class="vd-tip" tabindex="0" data-tip="${esc(tokens[idx].meta.tip)}">`;
  md.renderer.rules.vdocmd_tip_close = () => '</span>';

  const defaultFence = md.renderer.rules.fence;
  md.renderer.rules.fence = (tokens, idx, options, env, self) => {
    const t = tokens[idx];
    const lang = (t.info || '').trim().split(/\s+/)[0].toLowerCase();
    // data-vd-src goes on the <pre> (the default renderer puts attrs on <code>)
    const src = t.attrGet('data-vd-src');
    const srcAttr = src ? ` data-vd-src="${esc(src)}"` : '';
    if (lang === 'mermaid') return `<pre class="mermaid"${srcAttr}>${esc(t.content)}</pre>\n`;
    if (!src) return defaultFence(tokens, idx, options, env, self);
    t.attrs = t.attrs.filter(([k]) => k !== 'data-vd-src');
    const out = defaultFence(tokens, idx, options, env, self);
    t.attrSet('data-vd-src', src);
    return out.replace(/^<pre/, `<pre${srcAttr}`);
  };
}


