// Named styles (SPEC.md §10.2) and the block-local style
// fence (§10.3).
//
// A style maps a value (the whole text of a table cell, exact and
// case-sensitive, trimmed) to class words. Class words are the built-in words
// (badge, color names, bold, highlight, up, down, flat) or words defined by the
// theme (§9.3). Nothing is styled unless a block opts in with style= (or has a
// style fence), or a span names the style inline.

import { parseYaml, mapGet } from './yaml-lite.js';
import { isBuiltinWord } from './spans.js';
import { defaultPrint, printFromFrontMatter } from './print.js';

export const STYLE_NAME_RE = /^[A-Za-z][\w-]*$/;

// Turn a front-matter `styles:` node into
//   Map name -> { name, line, values: Map value -> { words: [..], line } }
export function readStyles(node, warn) {
  const styles = new Map();
  if (!node) return styles;
  if (node.type !== 'map') {
    warn('W214', node.line, '"styles:" must be a map of style names');
    return styles;
  }
  for (const e of node.entries) {
    const name = e.key;
    if (!STYLE_NAME_RE.test(name)) {
      warn('W214', e.line, `style name "${name}" ignored; use letters, digits, - and _`);
      continue;
    }
    if (isBuiltinWord(name)) {
      warn('W214', e.line, `style name "${name}" is a built-in class word and is never read as a style; rename it`);
      continue;
    }
    if (styles.has(name)) warn('W214', e.line, `style "${name}" is defined twice; the later definition is used`);
    if (!e.value || e.value.type !== 'map') {
      warn('W214', e.line, `style "${name}" must be a map of "Value: class words" lines`);
      continue;
    }
    styles.set(name, { name, line: e.line, values: readValueMap(e.value, warn, `style "${name}"`) });
  }
  return styles;
}

// A flat `Value: class words` map (the body of a named style, or a style fence).
export function readValueMap(node, warn, what) {
  const values = new Map();
  if (!node || node.type !== 'map') return values;
  for (const v of node.entries) {
    if (!v.value || v.value.type !== 'scalar') {
      warn('W214', v.line, `${what}: "${v.key}" must be followed by class words on the same line (styles cannot nest or reference other styles)`);
      continue;
    }
    const key = String(v.key).trim();
    if (values.has(key)) warn('W214', v.line, `${what}: value "${key}" is listed twice; the later one is used`);
    // input tolerance: `.badge .green` means `badge green`
    const words = v.value.value.split(/[\s,]+/).filter(Boolean).map((w) => w.replace(/^\./, ''));
    if (!words.length) warn('W214', v.line, `${what}: value "${key}" lists no class words`);
    values.set(key, { key, words, line: v.line, used: false });
  }
  return values;
}

// The front matter: theme, styles and print.
export function readFrontMatter(bodyLines, firstLine, warn) {
  const { root, errors } = parseYaml(bodyLines, firstLine);
  const stylesEntry = mapGet(root, 'styles');
  const printEntry = mapGet(root, 'print');
  // YAML errors only matter where vdocmd reads the front matter
  const stylesRange = stylesEntry ? styleLineRange(root, stylesEntry) : null;
  const printRange = printEntry ? styleLineRange(root, printEntry) : null;
  for (const e of errors) {
    if (stylesRange && e.line >= stylesRange[0] && e.line < stylesRange[1]) warn('W214', e.line, `bad YAML under "styles:": ${e.message}`);
    else if (printRange && e.line >= printRange[0] && e.line < printRange[1]) warn('W218', e.line, `bad YAML under "print:": ${e.message}`);
  }
  const themeEntry = mapGet(root, 'theme');
  let theme = null;
  if (themeEntry && themeEntry.value.type === 'scalar' && themeEntry.value.value !== '') theme = themeEntry.value.value.trim();
  const styles = stylesEntry ? readStyles(stylesEntry.value.type === 'scalar' && stylesEntry.value.value === '' ? null : stylesEntry.value, warn) : new Map();
  const print = root ? printFromFrontMatter(root, warn) : defaultPrint();
  const unsafeEntry = mapGet(root, 'allow-unsafe');
  let allowUnsafe = false;
  if (unsafeEntry) {
    const raw = unsafeEntry.value && unsafeEntry.value.type === 'scalar' ? String(unsafeEntry.value.value).trim().toLowerCase() : '';
    if (raw === 'true' || raw === 'yes') allowUnsafe = true;
    else if (raw !== 'false' && raw !== 'no' && raw !== '') warn('W219', unsafeEntry.line, 'allow-unsafe must be true or false');
  }
  return { root, theme, themeLine: themeEntry ? themeEntry.line : null, styles, print, printLine: printEntry ? printEntry.line : null, allowUnsafe };
}

function styleLineRange(root, entry) {
  const i = root.entries.indexOf(entry);
  const next = root.entries.slice(i + 1).find((e) => e.line > entry.line);
  return [entry.line, next ? next.line : Infinity];
}

// The body of a ```style fence: a flat value map (§10.3).
export function readFenceMap(lines, firstLine, warn) {
  const { root, errors } = parseYaml(lines, firstLine);
  for (const e of errors) warn('W214', e.line, `bad YAML in the style fence: ${e.message}`);
  if (!root) return new Map();
  if (root.type !== 'map') {
    warn('W214', root.line, 'a style fence is a flat map of "Value: class words" lines');
    return new Map();
  }
  return readValueMap(root, warn, 'style fence');
}
