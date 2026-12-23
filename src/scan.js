// Line scanner: the single source of truth for vdocmd block structure
// (SPEC.md §2-§5, §13). Used by the markdown-it plugin
// (render), the linter and the formatter so all three agree on openers,
// closers, titles, children and unclosed blocks.

import { readFrontMatter, readFenceMap } from './styles.js';
import { isExtensionName } from './extensions.js';
import { CHILD_BLOCKS, blockType, parseOpener, classifyTokens, validateOptions, isRelativeThemePath } from './schema.js';

const FENCE_RE = /^ {0,3}(`{3,}|~{3,})(.*)$/;
const OPEN_RE = /^ {0,3}:::(?!:)[ \t]*(?=[{A-Za-z])(.*)$/;
const CLOSE_RE = /^ {0,3}:::[ \t]*$/;
const MARKER_RE = /^ {0,3}\+\+\+(?:[ \t]+(.*?))?[ \t]*$/;
const V1_CHILD_RE = /^ {0,3}---[ \t]+(\S.*?)[ \t]*$/;
const HEADING_RE = /^ {0,3}(#{1,6})(?:[ \t]+(.*?))?[ \t]*$/;
const HR_RE = /^ {0,3}([-*_])(?:[ \t]*\1){2,}[ \t]*$/;
const SETEXT_RE = /^ {0,3}(=+|-+)[ \t]*$/;
const LIST_RE = /^( {0,3})([-*+]|\d{1,9}[.)])([ \t]+|$)/;
const USES_RE = /^[ \t]*uses[ \t]*:[ \t]*theme[ \t]*[=:][ \t]*(\S+)[ \t]*$/i;
const BOLD_LINE_RE = /^\s*(\*\*|__)(?=\S)(.+?)\1\s*$/;
const HTML_RE = /<\/?[A-Za-z][A-Za-z0-9-]*(?:\s[^<>]*)?\/?>|<!--/;
const SPAN_RE = /\[((?:[^\[\]\\]|\\.)*)\]\{([^{}\n]*)\}/;

// `- Label: value` or bare `Label: value`; the label is the text before the
// first ": " (§7.5, §8.3).
const ITEM_RE = /^ {0,3}(?:(?:[-*+]|\d{1,9}[.)])[ \t]+)?(\S.*?):[ \t]+(.*?)[ \t]*$/;

export const LIST_BLOCKS = new Set(['metrics', 'progress', 'timeline', 'props']);

export function normalizeSrc(src) {
  return String(src ?? '')
    .replace(/\r\n?/g, '\n')
    .replace(/\u0000/g, '�');
}

// Same line model as markdown-it's StateBlock: a trailing newline does not
// create an extra empty line.
export function splitLines(src) {
  const lines = src.split('\n');
  if (lines.length && lines[lines.length - 1] === '') lines.pop();
  return lines;
}

export function headingText(line) {
  const m = HEADING_RE.exec(line);
  if (!m) return null;
  return (m[2] || '').replace(/(^|[ \t]+)#+$/, '').trim();
}

export function isTableDelimiter(line) {
  return /^\s*\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)*\|?\s*$/.test(line) && line.includes('-') && (line.includes('|') || /-\s*:?$/.test(line));
}

// Line i starts a GFM table (header row followed by a delimiter row).
export function startsTable(lines, i) {
  return i + 1 < lines.length && lines[i].includes('|') && /\|/.test(lines[i + 1]) && isTableDelimiter(lines[i + 1]);
}

// Line i is part of a table (walks back over contiguous piped lines to a delimiter row).
export function inTable(lines, i) {
  for (let k = i; k >= 0 && lines[k].trim() !== '' && lines[k].includes('|'); k--) {
    if (isTableDelimiter(lines[k]) && k > 0 && lines[k - 1].includes('|')) return true;
  }
  return false;
}

function closesFence(line, fence) {
  const m = /^ {0,3}(`+|~+)[ \t]*$/.exec(line);
  return !!m && m[1][0] === fence.ch && m[1].length >= fence.len;
}

function splitRow(line) {
  let s = line.trim();
  if (s.startsWith('|')) s = s.slice(1);
  if (s.endsWith('|') && !s.endsWith('\\|')) s = s.slice(0, -1);
  return s.split(/(?<!\\)\|/).map((c) => c.trim());
}

function indentOf(line) {
  let n = 0;
  for (const ch of line) {
    if (ch === ' ') n++;
    else if (ch === '\t') n += 4 - (n % 4);
    else break;
  }
  return n;
}

export function splitItem(line) {
  const m = ITEM_RE.exec(line);
  if (!m) return null;
  return { label: m[1].trim(), value: m[2] };
}

// Find the first bracketed span in raw text: { index, length } or null.
export function findSpan(text) {
  const m = SPAN_RE.exec(text);
  return m ? { index: m.index, length: m[0].length } : null;
}

export function progressValue(v) {
  let m;
  const s = String(v).trim();
  if ((m = /^(\d+(?:\.\d+)?)\s*%$/.exec(s))) return +m[1];
  if ((m = /^(\d+(?:\.\d+)?)\s*\/\s*(\d+(?:\.\d+)?)$/.exec(s))) return +m[2] ? (100 * +m[1]) / +m[2] : 0;
  return null;
}

// Pairing pre-pass. excess[i] = number of ::: closers after line i that are not
// matched by an opener after line i (code fences ignored). Those closers belong
// to blocks already open at line i, so at line i that many of the open blocks
// (the outermost ones) are known to be closed later; the rest are genuinely
// unclosed. Missing closers are always attributed to the innermost blocks, so
// an unclosed block runs to its parent's closer or to the end of the file.
function closerExcess(lines, skip) {
  const kind = new Array(lines.length).fill(null);
  let fence = null;
  for (let i = skip; i < lines.length; i++) {
    const line = lines[i];
    let m;
    if (fence) {
      if (closesFence(line, fence)) fence = null;
      continue;
    }
    if ((m = FENCE_RE.exec(line)) && !(m[1][0] === '`' && m[2].includes('`'))) {
      fence = { ch: m[1][0], len: m[1].length };
      continue;
    }
    if (OPEN_RE.test(line)) kind[i] = 'open';
    else if (CLOSE_RE.test(line)) kind[i] = 'close';
  }
  const excess = new Array(lines.length).fill(0);
  let pending = 0;
  for (let i = lines.length - 1; i >= 0; i--) {
    excess[i] = pending;
    if (kind[i] === 'close') pending++;
    else if (kind[i] === 'open' && pending > 0) pending--;
  }
  return excess;
}

// Standard front matter: `---` and a closing `---` or `...` line, after an
// optional hidden header and blank lines. `theme:`, `styles:` and `print:`
// are read by readFrontMatter (src/styles.js).
function frontMatter(lines, start = 0) {
  if (lines.length <= start || lines[start].trimEnd() !== '---') return null;
  for (let i = start + 1; i < lines.length; i++) {
    const t = lines[i].trimEnd();
    if (t === '---' || t === '...') {
      const body = lines.slice(start + 1, i);
      // Only YAML-looking content is front matter; a leading --- hr followed by
      // prose is not hidden (T4).
      const yamlish = (l) => l.trim() === '' || /^\s*#/.test(l) || /^[ \t]+\S/.test(l) || /^- /.test(l) || /^[\w"'][^:]*:([ \t]|$)/.test(l);
      if (!body.every(yamlish)) return null;
      return { start, end: i + 1, lines: body, theme: null, styles: new Map(), print: null };
    }
  }
  return null;
}

// Optional hidden header (decided by Justin, Dec 15, 2026): exactly
// "<!-- vdocmd: VALUE -->" as the first non-blank line, usually the format
// guide's URL, so an agent that reads the raw file knows where the format is
// described. An HTML comment, like markdownlint's and prettier's directive
// comments, so GitHub and the viewer both hide it. Only this exact form is
// read, as metadata; it is never output, and any other HTML is still escaped
// (W501). Blank lines may sit before the header and between the header and
// front matter.
export const HEADER_RE = /^<!-- vdocmd: ([^\s<>"'`]{1,300}) -->[ 	]*$/;

function firstNonBlank(lines, start = 0) {
  let i = start;
  while (i < lines.length && lines[i].trim() === '') i++;
  return i;
}

export function scan(input) {
  const src = normalizeSrc(input);
  const lines = splitLines(src);
  const headerAt = firstNonBlank(lines, 0);
  const hm = headerAt < lines.length ? HEADER_RE.exec(lines[headerAt]) : null;
  const header = hm ? { line: headerAt + 1, value: hm[1] } : null;
  const fmAt = firstNonBlank(lines, header ? headerAt + 1 : 0);
  const fm = frontMatter(lines, fmAt);
  const skip = fm ? fm.end : header ? headerAt + 1 : 0;
  const excess = closerExcess(lines, skip);
  const info = new Array(lines.length);
  const warnings = [];
  const blocks = [];
  const stack = [];
  let fence = null;

  const warn = (code, line, message) => warnings.push({ code, line: line + 1, message });
  if (fm) Object.assign(fm, readFrontMatter(fm.lines, fm.start + 1, warn));

  const closeAs = (b, lineIdx, closeLine) => {
    b.contentEnd = lineIdx;
    b.closeLine = closeLine;
    b.autoClosed = closeLine === null;
    if (b.autoClosed) {
      const where = lineIdx >= lines.length ? 'the end of the file' : `its parent's closer on line ${lineIdx + 1}`;
      warn('W101', b.line, `::: ${b.name} is not closed; it runs to ${where}`);
    }
  };

  // Auto-close the innermost blocks so that at most `keep` remain open.
  const autoClose = (lineIdx, keep = 0) => {
    const closed = [];
    while (stack.length > keep) {
      const b = stack.pop();
      closeAs(b, lineIdx, null);
      closed.push(b);
    }
    return closed;
  };

  for (let i = 0; i < skip; i++) {
    if (header && i === header.line - 1) info[i] = { kind: 'header', owner: null };
    else if (lines[i].trim() === '') info[i] = { kind: 'blank', owner: null };
    else info[i] = { kind: 'frontmatter', owner: null };
  }

  for (let i = skip; i < lines.length; i++) {
    const line = lines[i];
    const owner = stack[stack.length - 1] || null;
    let m;
    if (fence) {
      if (closesFence(line, fence)) {
        fence = null;
        info[i] = { kind: 'fence', owner };
      } else info[i] = { kind: 'code', owner };
      continue;
    }
    if ((m = FENCE_RE.exec(line)) && !(m[1][0] === '`' && m[2].includes('`'))) {
      fence = { ch: m[1][0], len: m[1].length };
      info[i] = { kind: 'fence', open: true, lang: m[2].trim().split(/\s+/)[0].toLowerCase(), owner };
      continue;
    }
    if (i === skip && i === 0 && (m = USES_RE.exec(line))) {
      warn('W105', i, `"uses:" is not read; write front matter "theme: ${m[1].toLowerCase()}" (vdocmd fmt rewrites it)`);
      info[i] = { kind: 'text', uses: m[1].toLowerCase(), owner };
      continue;
    }
    if ((m = OPEN_RE.exec(line))) {
      const p = parseOpener(m[1]);
      const name = p.name;
      const { type, aliasTone, known, alias } = blockType(name);
      const depth = stack.length + 1;
      const cls = classifyTokens(type, known, p.toks);
      const v = validateOptions(type, known, aliasTone, cls.opts, (code, msg) => warn(code, i, msg));
      // a hyphenated name is an extension block (V2, SPEC §14); resolve.js
      // decides whether it is installed (W601-W605)
      const ext = !known && isExtensionName(name);
      if (!known && !ext) warn('W201', i, `unknown block name "${name}" (rendered as a plain container)`);
      if (known && cls.titleWords.length) {
        warn('W206', i, `words on the opener are not rendered: "${cls.titleWords.join(' ')}"; put a title heading in the body (vdocmd fmt moves it)`);
      }
      for (const bv of cls.bareValues) {
        warn('W208', i, `bare value "${bv.word}" ignored; write key=value (${bv.keys.map((k) => `${k}=${bv.word.toLowerCase()}`).join(' or ')})`);
      }
      if (depth > 2) warn('W301', i, `::: ${name} nested ${depth} levels deep (max 2)`);
      const canonName = known ? type : name;
      const extra = known ? cls.bareValues.map((bv) => bv.word) : cls.titleWords;
      const b = {
        name: canonName,
        srcName: name,
        type,
        known,
        ext,
        extOpts: ext ? cls.opts : null,
        extWords: ext ? cls.titleWords : null,
        alias,
        aliasTone,
        opts: v.resolved,
        canonicalOpts: v.canonical,
        titleWords: known ? cls.titleWords : [],
        bareValues: cls.bareValues,
        unknownWords: known ? [] : extra,
        line: i,
        depth,
        overNested: depth > 2,
        childBlock: false,
        mode: null,
        parts: [],
        title: null,
        items: null,
        parent: stack[stack.length - 1] || null,
        closeLine: null,
        contentEnd: null,
        autoClosed: false,
      };
      blocks.push(b);
      stack.push(b);
      info[i] = { kind: 'open', block: b, owner: b.parent };
      continue;
    }
    if (CLOSE_RE.test(line)) {
      if (!stack.length) {
        warn('W102', i, 'stray ::: closer with no open block (shown as text)');
        info[i] = { kind: 'stray', owner: null };
        continue;
      }
      // This closer and the excess ones after it close the outermost open
      // blocks; unclosed inner blocks end here, at the outer block's closer.
      if (stack.length > 1 + excess[i]) autoClose(i, 1 + excess[i]);
      const b = stack.pop();
      closeAs(b, i, i);
      info[i] = { kind: 'close', block: b, owner: b.parent };
      continue;
    }
    const isBlank = line.trim() === '';
    if (isBlank) {
      info[i] = { kind: 'blank', owner };
      continue;
    }
    if ((m = MARKER_RE.exec(line))) {
      info[i] = { kind: 'marker', label: (m[1] || '').trim(), owner };
      continue;
    }
    if ((m = HEADING_RE.exec(line))) {
      info[i] = { kind: 'heading', level: m[1].length, text: headingText(line), owner };
      continue;
    }
    if (!HR_RE.test(line) && (m = V1_CHILD_RE.exec(line))) {
      info[i] = { kind: 'text', v1Label: m[1], owner };
      continue;
    }
    if (HTML_RE.test(line.replace(/`[^`]*`/g, ''))) warn('W501', i, 'raw HTML is escaped, not rendered');
    info[i] = { kind: 'text', owner };
  }
  const eofClosed = autoClose(lines.length);
  for (const b of blocks) {
    b.bodyStart = b.line + 1;
    findStyleFence(b, lines, info, warn);
  }
  for (const b of blocks) analyze(b, lines, info, warn);
  // A style fence anywhere else has no effect (§10.3): it renders as code.
  for (let i = 0; i < lines.length; i++) {
    const li = info[i];
    if (li && li.kind === 'fence' && li.open && li.lang === 'style' && !li.styleFence) {
      warn('W214', i, li.owner ? 'a style fence applies only as the first thing inside a block; this one is shown as code' : 'a style fence outside a block has no effect; use "styles:" in front matter (shown as code)');
    }
  }
  warnIgnoredFrontMatter(lines, info, skip, warn);
  warnings.sort((a, b) => a.line - b.line || a.code.localeCompare(b.code));
  return {
    src,
    lines,
    info,
    blocks,
    warnings,
    eofClosed,
    frontMatter: fm,
    header,
    preambleEnd: skip,
    theme: fm && fm.theme ? (isRelativeThemePath(fm.theme) ? fm.theme : fm.theme.toLowerCase()) : null,
    openFence: fence,
  };
}

// Front matter is read only at the top (after the optional header and blank
// lines). A later --- block that looks like theme/print/styles is ignored.
function warnIgnoredFrontMatter(lines, info, skip, warn) {
  const KEY = /^(theme|styles|print|allow-unsafe)\s*:/;
  for (let i = skip; i < lines.length; i++) {
    const li = info[i];
    if (!li || li.owner || li.kind === 'fence' || li.kind === 'code') continue;
    if (lines[i].trimEnd() !== '---') continue;
    let keys = 0;
    let end = -1;
    for (let j = i + 1; j < lines.length; j++) {
      const t = lines[j].trimEnd();
      if (t === '---' || t === '...') {
        end = j;
        break;
      }
      if (KEY.test(t.trim())) keys++;
      else if (t.trim() !== '' && !/^\s/.test(lines[j]) && !/^[\w"'][^:]*:([ \t]|$)/.test(t) && !/^\s*#/.test(lines[j])) break;
    }
    if (keys && end > i) {
      warn('W220', i, 'front matter after other content is ignored; put the --- block at the top of the file');
      i = end;
    }
  }
}

// ---- per-block analysis -----------------------------------------------------

// A ```style fence as the first thing inside a block is that block's local
// style map (§10.3). Its lines are not content; the body starts after it.
function findStyleFence(b, lines, info, warn) {
  if (!b.known || b.overNested) return;
  let f = b.line + 1;
  while (f < b.contentEnd && info[f].kind === 'blank') f++;
  if (f >= b.contentEnd) return;
  const li = info[f];
  if (!(li.kind === 'fence' && li.open && li.lang === 'style' && li.owner === b)) return;
  let j = f + 1;
  while (j < b.contentEnd && info[j].kind === 'code') j++;
  const closed = j < b.contentEnd && info[j].kind === 'fence' && !info[j].open;
  const last = closed ? j : j - 1;
  for (let k = f; k <= last; k++) info[k].styleFence = b;
  b.styleFence = { line: f, end: last, map: readFenceMap(lines.slice(f + 1, closed ? j : j), f + 1, warn) };
  b.bodyStart = last + 1;
}

// Walk a block's own top-level lines: skip nested blocks, fenced code, list
// item content and blockquotes (§4.2 rule 1). Calls visit(i, li, top) for
// every own line; top is false inside lists/blockquotes.
function walkOwn(b, lines, info, visit) {
  let list = null; // { contentIndent }
  let blankSeen = false;
  let para = false; // previous own line was top-level paragraph text
  for (let i = b.line + 1; i < b.contentEnd; i++) {
    const li = info[i];
    if (li.owner !== b) {
      // nested block (its opener, body and closer): ends lists and paragraphs
      list = null;
      para = false;
      continue;
    }
    if (li.kind === 'code' || li.styleFence) continue;
    const line = lines[i];
    if (li.kind === 'blank') {
      blankSeen = true;
      para = false;
      visit(i, li, true, false);
      continue;
    }
    const ind = indentOf(line);
    let top = true;
    if (list && ind >= list.contentIndent) top = false;
    else if (list && !blankSeen && li.kind === 'text' && !LIST_RE.test(line) && !/^ {0,3}>/.test(line) && !HR_RE.test(line)) top = false; // lazy continuation
    else list = null;
    let m;
    if (top && li.kind === 'text' && !HR_RE.test(line) && (m = LIST_RE.exec(line))) {
      const rest = line.slice(m[0].length);
      const contentIndent = m[1].length + m[2].length + (rest.trim() === '' ? 1 : Math.min(4, Math.max(1, m[3].length)));
      list = { contentIndent };
      top = false;
    }
    if (top && /^ {0,3}>/.test(line)) top = false;
    blankSeen = false;
    const wasPara = para;
    para = top && li.kind === 'text' && !HR_RE.test(line) && !startsTable(lines, i) && !line.includes('|');
    visit(i, li, top, wasPara);
  }
}

function analyze(b, lines, info, warn) {
  if (!b.known || b.overNested) return;
  // A page break has no title: leftover body lines stay content after the divider.
  if (b.type === 'pagebreak' || b.type === 'lines') return;
  const own = []; // { i, li } top-level non-blank own lines
  const setext = [];
  walkOwn(b, lines, info, (i, li, top, prevPara) => {
    if (li.kind === 'blank' || !top) return;
    if (prevPara && SETEXT_RE.test(lines[i]) && !(li.kind === 'heading')) setext.push(i);
    own.push({ i, li });
  });
  // nested block openers count as content for "first line" purposes
  const firstContent = (from) => {
    for (let i = from; i < b.contentEnd; i++) {
      const li = info[i];
      if (li.kind === 'blank') continue;
      return i;
    }
    return -1;
  };
  for (const i of setext) warn('W403', i, 'setext heading inside a block is never a title; use ### Title');

  const markers = own.filter((o) => o.li.kind === 'marker');
  const headings = own.filter((o) => o.li.kind === 'heading');
  const canHaveChildren = CHILD_BLOCKS.has(b.type) || (b.type === 'metrics' && markers.length > 0);

  if (CHILD_BLOCKS.has(b.type) || b.type === 'metrics') {
    for (const o of own) {
      if (o.li.v1Label) {
        o.li.v1Child = true;
        warn('W303', o.i, `"--- ${o.li.v1Label}" is not a child marker (shown as text); write "+++ ${o.li.v1Label}" (vdocmd fmt rewrites it)`);
      }
    }
  }

  if (canHaveChildren) {
    b.childBlock = true;
    if (markers.length) {
      b.mode = 'marker';
      b.parts = markers.map((o) => ({ label: o.li.label, line: o.i, kind: 'marker' }));
    } else if (headings.length) {
      b.mode = 'heading';
      const level = headings[0].li.level;
      b.childLevel = level;
      let started = false;
      for (const o of headings) {
        if (o.li.level === level) {
          b.parts.push({ label: o.li.text, line: o.i, kind: 'heading', level });
          started = true;
        } else if (o.li.level < level && started) {
          warn('W402', o.i, `heading level ${o.li.level} is larger than the child level ${level}; it is content`);
        }
      }
    } else {
      b.mode = 'none';
      warn('W404', b.line, `::: ${b.name} has no child titles; it renders as one untitled child (use ### Title or +++ Title)`);
    }
    for (const p of b.parts) {
      info[p.line].role = 'child';
      // W401 only where there is no title: a bold line under a titled child is content (§8.4)
      info[p.line].block = b;
      const f = firstContent(p.line + 1);
      if (!p.label && f >= 0 && info[f].owner === b && BOLD_LINE_RE.test(lines[f])) boldWarn(warn, f, lines[f]);
    }
    if (b.mode === 'none') {
      const f = firstContent(b.bodyStart);
      if (f >= 0 && info[f].owner === b && BOLD_LINE_RE.test(lines[f])) boldWarn(warn, f, lines[f]);
    }
  } else {
    // panel block: a heading or +++ Label on the first body line is the title
    // (a leading ```style fence is skipped, §10.3)
    const f = firstContent(b.bodyStart);
    if (f >= 0 && info[f].owner === b && (info[f].kind === 'heading' || info[f].kind === 'marker')) {
      const li = info[f];
      b.title = { line: f, text: li.kind === 'heading' ? li.text : li.label, kind: li.kind, level: li.level || null };
      li.role = 'title';
      li.block = b;
    } else if (f >= 0 && info[f].owner === b && BOLD_LINE_RE.test(lines[f])) boldWarn(warn, f, lines[f]);
    for (const o of markers) {
      if (b.title && o.i === b.title.line) continue;
      o.li.role = 'literal';
      warn('W302', o.i, `"+++" in ::: ${b.name} is not a title or child marker (shown as text); only the first body line can be a +++ title`);
    }
    if (LIST_BLOCKS.has(b.type)) b.items = parseItems(b, lines, info, warn);
  }

  if (b.type === 'metrics' && b.childBlock) {
    for (let k = 0; k < b.parts.length; k++) {
      const p = b.parts[k];
      const end = k + 1 < b.parts.length ? b.parts[k + 1].line : b.contentEnd;
      p.rows = [];
      for (let i = p.line + 1; i < end; i++) if (info[i].owner === b && info[i].kind !== 'blank') p.rows.push(i);
    }
  }

  if (b.type === 'table') tableColumns(b, lines, info, warn);
}

function boldWarn(warn, i, line) {
  const t = line.trim().replace(/^(\*\*|__)|(\*\*|__)$/g, '');
  warn('W401', i, `bold first line "${t}" is not a title; use ### ${t} or +++ ${t}`);
}

// Items of a list block (metrics list form, progress, timeline, props).
// Returns null if any own content line is not an item (the body then renders
// as plain Markdown).
function parseItems(b, lines, info, warn) {
  const items = [];
  const titleLine = b.title ? b.title.line : -1;
  let ok = true;
  for (let i = b.bodyStart; i < b.contentEnd; i++) {
    const li = info[i];
    if (li.owner !== b || li.kind === 'blank' || i === titleLine) continue;
    if (li.kind !== 'text') {
      ok = false;
      continue;
    }
    const it = splitItem(lines[i]);
    if (!it) {
      ok = false;
      continue;
    }
    it.line = i;
    items.push(it);
  }
  if (!ok || !items.length) return null;
  for (const it of items) {
    if (b.type === 'metrics') {
      const sp = findSpan(it.value);
      if (sp) {
        it.main = it.value.slice(0, sp.index).trim();
        it.detail = it.value.slice(sp.index).trim();
      } else {
        it.main = it.value.trim();
        it.detail = '';
      }
      if (sp && it.main === '') {
        warn('W213', it.line, `metric "${it.label}" has an empty value (a span straight after ": "); use the +++ ${it.label} tile form to make the span the value`);
      }
    }
    if (b.type === 'progress') {
      it.pct = progressValue(it.value);
      if (it.pct === null) warn('W211', it.line, `progress value "${it.value}" is not N% or a/b; shown as text with no bar`);
    }
  }
  return items;
}

function tableColumns(b, lines, info, warn) {
  let header = null;
  for (let i = b.bodyStart; i + 1 < b.contentEnd; i++) {
    if (info[i].owner === b && info[i].kind === 'text' && startsTable(lines, i)) {
      header = splitRow(lines[i]);
      break;
    }
  }
  const o = b.opts;
  const fix = (name) => {
    if (!header) return name;
    const hit = header.find((h) => h.toLowerCase() === name.toLowerCase());
    if (!hit) warn('W204', b.line, `table column "${name}" not found; ignored`);
    return hit || null;
  };
  o.filter = o.filter.map((f) => ({ ...f, col: fix(f.col) })).filter((f) => f.col);
  o.hide = o.hide.map(fix).filter(Boolean);
  if (o.sort) {
    const c = fix(o.sort.col);
    o.sort = c ? { col: c, dir: o.sort.dir } : null;
  }
  b.tableHeader = header;
}

// Own top-level line indices of a block (outside nested blocks, fences, lists
// and blockquotes). Used by fmt to propose closers.
export function ownTopLines(sc, b) {
  const out = [];
  walkOwn(b, sc.lines, sc.info, (i, li, top) => {
    if (top && li.kind !== 'blank') out.push(i);
  });
  return out;
}
