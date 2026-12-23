// Print settings from optional front matter `print:` (SPEC.md).
// Documents never supply CSS: names such as letter, landscape and narrow
// compile to @page rules in the viewer. Unknown or invalid values warn W218
// and the default is used.

import { mapGet } from './yaml-lite.js';

export const PRINT_DEFAULTS = Object.freeze({
  size: 'letter',
  orientation: 'portrait',
  margins: 'normal',
  pageNumbers: false,
  theme: 'keep',
});

export const PRINT_SIZES = ['letter', 'a4'];
export const PRINT_ORIENTATIONS = ['portrait', 'landscape'];
export const PRINT_MARGINS = ['normal', 'narrow', 'wide'];
export const PRINT_THEMES = ['keep', 'light'];

// Inches written into @page margin. normal sits in the 0.5–0.6in band.
export const MARGIN_IN = { normal: '0.55in', narrow: '0.32in', wide: '0.85in' };

export function defaultPrint() {
  return { ...PRINT_DEFAULTS };
}

function boolVal(s) {
  const v = String(s).trim().toLowerCase();
  if (v === 'true' || v === 'yes' || v === 'on') return true;
  if (v === 'false' || v === 'no' || v === 'off') return false;
  return null;
}

// entry: the `print:` map entry from front matter, or null.
export function readPrint(entry, warn) {
  const out = defaultPrint();
  if (!entry) return out;
  const node = entry.value;
  if (!node || (node.type === 'scalar' && node.value === '')) return out;
  if (node.type !== 'map') {
    warn('W218', entry.line, '"print:" must be a map of size, orientation, margins, page-numbers and theme');
    return out;
  }
  const seen = new Set();
  for (const e of node.entries) {
    const key = e.key;
    if (seen.has(key)) warn('W218', e.line, `print: "${key}" is listed twice; the later value is used`);
    seen.add(key);
    if (!e.value || e.value.type !== 'scalar') {
      warn('W218', e.line, `print: "${key}" must be a single value`);
      continue;
    }
    const raw = String(e.value.value).trim();
    const low = raw.toLowerCase();
    if (key === 'size') {
      if (PRINT_SIZES.includes(low)) out.size = low;
      else warn('W218', e.line, `print: size "${raw}" is not letter or a4; letter is used`);
    } else if (key === 'orientation') {
      if (PRINT_ORIENTATIONS.includes(low)) out.orientation = low;
      else warn('W218', e.line, `print: orientation "${raw}" is not portrait or landscape; portrait is used`);
    } else if (key === 'margins') {
      if (PRINT_MARGINS.includes(low)) out.margins = low;
      else warn('W218', e.line, `print: margins "${raw}" is not normal, narrow or wide; normal is used`);
    } else if (key === 'page-numbers') {
      const b = boolVal(raw);
      if (b === null) warn('W218', e.line, `print: page-numbers "${raw}" is not true or false; false is used`);
      else out.pageNumbers = b;
    } else if (key === 'theme') {
      if (PRINT_THEMES.includes(low)) out.theme = low;
      else warn('W218', e.line, `print: theme "${raw}" is not keep or light; keep is used`);
    } else {
      warn('W218', e.line, `print: unknown key "${key}" ignored`);
    }
  }
  return out;
}

export function printFromFrontMatter(root, warn) {
  return readPrint(mapGet(root, 'print') || null, warn);
}

// CSS for a <style> tag the viewer owns (never document-supplied).
export function pageCss(print) {
  const p = { ...PRINT_DEFAULTS, ...(print || {}) };
  const size = PRINT_SIZES.includes(p.size) ? p.size : PRINT_DEFAULTS.size;
  const orientation = PRINT_ORIENTATIONS.includes(p.orientation) ? p.orientation : PRINT_DEFAULTS.orientation;
  const margin = MARGIN_IN[p.margins] || MARGIN_IN.normal;
  let css = `@page{size:${size} ${orientation};margin:${margin}`;
  if (p.pageNumbers) css += ';@bottom-center{content:counter(page);font-size:9pt;color:#59636e}';
  css += '}';
  return css;
}
