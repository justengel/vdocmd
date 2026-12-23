// V1.3 rev6 pass 4: one behaviour test group per row of the "Decided" table
// in SPEC.md (SPEC.md, revision 6). Each group renders,
// lints or formats real input and checks what the decision promises, so a
// regression to the rejected alternative fails here.
import { describe, it, expect } from 'vitest';
import { readFileSync, existsSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { render, lint, fmt, fileThemeResolver, validateTheme } from '../src/index.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const fx = join(root, 'tests', 'fixtures', 'theme-doc');
const themes = fileThemeResolver(join(fx, 'report.vdocmd'));
const out = (src, opts = {}) => render(src, { sanitize: true, ...opts });
const html = (src, opts) => out(src, opts).html;
const codes = (src, opts) => lint(src, opts).map((w) => w.code);
const spans = (h) => [...h.matchAll(/<(span|mark) class="vd-span[^"]*"[^>]*>/g)].map((m) => m[0]);

const STYLES = `---
styles:
  status:
    Done: badge green
    Blocked: badge red
    On hold: badge yellow
  risk:
    High: red bold
    Blocked: gray
---

`;
const table = (opener, header, rows) =>
  `${opener}\n| Task | ${header} |\n|---|---|\n${rows.map((r) => `| t | ${r} |`).join('\n')}\n\n:::\n`;
const cells = (h) => [...h.matchAll(/<td>t<\/td>\n<td>(.*?)<\/td>/g)].map((m) => m[1]);

describe('Decided #6: the properties block is named props', () => {
  it('::: props renders a <dl> of key/value pairs with verbatim values', () => {
    const h = html('::: props\n- Owner: Platform team\n- Decision due: 2027-01-15\n:::\n');
    expect(h).toContain('<dl class="vd-props">');
    expect(h).toContain('<dt>Owner</dt><dd>Platform team</dd>');
    expect(h).toContain('<dd>2027-01-15</dd>');
  });
  it('properties and meta are not aliases (unknown block, W201)', () => {
    for (const name of ['properties', 'meta']) {
      expect(html(`::: ${name}\n- Owner: Ops\n:::\n`)).toContain('vd-unknown');
      expect(codes(`::: ${name}\n- Owner: Ops\n:::\n`)).toContain('W201');
    }
  });
  it('a Key: Value paragraph outside props stays a paragraph', () => {
    const h = html('Owner: Ops\nDue: 2026-12-20\n');
    expect(h).toBe('<p>Owner: Ops\nDue: 2026-12-20</p>\n');
  });
});

describe('Decided #10: an unclosed block runs to its parent closer or EOF, with W101 and a banner', () => {
  it('runs to EOF: a later ## heading stays inside the callout', () => {
    const h = html('::: callout\n### Title\nbody\n\n## Next\nmore\n');
    expect(h.startsWith('<div class="vd-banner')).toBe(true);
    expect(h).toMatch(/role="alert"/);
    expect(h).toMatch(/1 block is not closed: line 1/);
    expect(h).toMatch(/<h2>Next<\/h2>\n<p>more<\/p>\n<\/div><\/aside>$/);
    expect(codes('::: callout\nbody\n\n## Next\n')).toEqual(['W101']);
  });
  it("an inner unclosed block ends at its parent's closer", () => {
    const h = html('::: cards\n### A\n::: callout\ninner\n### B\nb\n:::\n\nafter\n');
    expect(h).toMatch(/<\/section><p>after<\/p>/);
    expect(codes('::: cards\n### A\n::: callout\ninner\n### B\nb\n:::\n\nafter\n')).toContain('W101');
  });
  it('a closed document has no banner', () => {
    expect(html('::: callout\nx\n:::\n')).not.toContain('vd-banner');
  });
});

describe('Decided #11: +++ is the child marker', () => {
  it('+++ Label starts a child', () => {
    const h = html('::: cards\n+++ Build\nb\n\n+++ QA\nq\n:::\n');
    expect(h.match(/<article class="vd-child"/g)).toHaveLength(2);
    expect(h).toContain('data-label="QA"');
  });
  it('V1 --- Label renders as text with W303, and fmt rewrites it to +++', () => {
    const src = '::: cards\n+++ Build\nb\n\n--- QA\nq\n:::\n';
    expect(html(src).match(/<article class="vd-child"/g)).toHaveLength(1);
    expect(html(src)).toContain('QA');
    expect(codes(src)).toContain('W303');
    expect(fmt(src)).toContain('+++ QA');
  });
});

describe('Decided #12: block is the implicit first key', () => {
  it('::: block=cards is exactly ::: cards', () => {
    const body = '\n### A\nx\n\n### B\ny\n:::\n';
    expect(html('::: block=cards' + body)).toBe(html('::: cards' + body));
    expect(codes('::: block=cards' + body)).toEqual([]);
  });
});

describe('Decided #13: pre-release, no migration paths; fmt keeps only trivial rewrites', () => {
  it('exclude= is an unknown option (W202) and the column still shows', () => {
    const src = '::: table exclude=Notes\n| A | Notes |\n|---|---|\n| 1 | n |\n\n:::\n';
    expect(codes(src)).toEqual(['W202']);
    expect(html(src)).toContain('<th>Notes</th>');
    expect(html(src)).not.toContain('data-exclude');
  });
  it('uses: on line 1 is not read (W105); fmt rewrites it to front matter', () => {
    const src = 'uses: theme=warm\n\n# Doc\n';
    expect(out(src).theme).toBeFalsy();
    expect(codes(src)).toContain('W105');
    expect(fmt(src)).toBe('---\ntheme: warm\n---\n\n# Doc\n');
  });
  it('an opener title is not rendered (W206); fmt moves it into the body', () => {
    const src = '::: callout warning Freeze window\nbody\n:::\n';
    expect(html(src)).not.toContain('Freeze');
    expect(codes(src)).toContain('W206');
    expect(fmt(src)).toBe('::: callout warning\n### Freeze window\nbody\n:::\n');
  });
});

describe('Decided #14: token themes, not CSS packs; one NAME.theme.json next to the document', () => {
  it('a bare theme name finds NAME.theme.json in the document folder', () => {
    const r = out('---\ntheme: brand\n---\n\nx\n', { themes });
    expect(r.themes[0]).toMatchObject({ ref: 'brand', origin: 'file' });
    expect(r.css).toContain('[data-vd-theme="brand"]');
    expect(r.css).toContain('--vd-accent:#0b6bcb');
  });
  it('documents cannot carry CSS: raw <style>, style= and css= do nothing', () => {
    const h = html('<style>body{color:red}</style>\n\n::: callout css=x.css\nx\n:::\n');
    expect(h).not.toMatch(/<style/i);
    expect(h).not.toMatch(/ style="/);
    expect(codes('::: callout css=x.css\nx\n:::\n')).toContain('W202');
  });
  it('theme values are validated: unknown tokens and non-color values are dropped', () => {
    const v = validateTheme({ 'font-size': '30px', accent: 'url(http://x)', green: '#1a7f37' });
    expect(v.tokens.green).toBeDefined();
    expect(v.tokens.accent).toBeUndefined();
    expect(v.warnings.join(' ')).toMatch(/font-size/);
  });
});

describe('Decided #15: adopt pinned-decision-tests', () => {
  it('decision records live in decisions/*.toml with a pdt config', () => {
    const dir = join(root, 'decisions');
    expect(existsSync(join(dir, 'config.toml'))).toBe(true);
    const records = readdirSync(dir).filter((f) => f.endsWith('.toml') && f !== 'config.toml');
    expect(records.length).toBeGreaterThan(0);
  });
});

describe('Decided (rev 2): the callout tone is optional; the bare tone is canonical', () => {
  it('::: callout with no tone is a plain note (no data-tone)', () => {
    const h = html('::: callout\nA plain note.\n:::\n');
    expect(h).toContain('vd-callout');
    expect(h).not.toContain('data-tone');
  });
  it('bare tone, tone= and the ::: warning alias render the same; fmt writes the bare tone', () => {
    const a = html('::: callout warning\nx\n:::\n');
    expect(a).toContain('data-tone="warning"');
    expect(html('::: callout tone=warning\nx\n:::\n')).toBe(a);
    expect(html('::: warning\nx\n:::\n')).toBe(a);
    expect(fmt('::: callout tone=warning\nx\n:::\n')).toBe('::: callout warning\nx\n:::\n');
    expect(fmt('::: warning\nx\n:::\n')).toBe('::: callout warning\nx\n:::\n');
  });
});

describe('Decided (rev 3): a badge is its own line; .badge is a pill whose look comes from theme tokens', () => {
  it('[Done]{.badge .green} on its own line renders a badge span, no label', () => {
    const h = html('::: cards\n### Build\n[Done]{.badge .green}\n\nAll services compile.\n:::\n');
    expect(h).toContain('<p><span class="vd-span vd-badge" data-color="green">Done</span></p>');
  });
  it('[Draft]{.badge} with no color word carries no color (neutral gray by CSS)', () => {
    expect(html('[Draft]{.badge}\n')).toBe('<p><span class="vd-span vd-badge">Draft</span></p>\n');
  });
  it('the badge look is set by theme tokens, not by the document', () => {
    const r = out('---\ntheme: brand\n---\n\n[Done]{.badge .green}\n', { themes });
    expect(r.css).toMatch(/\[data-vd-theme="brand"\] \.vd-badge/);
    expect(validateTheme({ 'badge-style': 'neon' }).warnings.length).toBeGreaterThan(0);
    expect(validateTheme({ 'badge-shape': 'square', 'badge-size': 'md', 'badge-case': 'upper' }).warnings).toEqual([]);
  });
});

describe('Decided (rev 3): highlight= is dropped; value styling leaves the opener and the cells', () => {
  it('highlight= on a table opener is W202 and styles nothing', () => {
    const src = '::: table highlight=Done:green\n| A |\n|---|\n| Done |\n\n:::\n';
    expect(codes(src)).toEqual(['W202']);
    expect(html(src)).toContain('<td>Done</td>');
  });
});

describe('Decided (rev 4): named styles in YAML front matter, applied with style= and [x]{.name}', () => {
  it('a listed value renders as a pill; an unlisted value stays plain', () => {
    const h = html(STYLES + table('::: table style=status', 'Status', ['Done', 'Open']));
    expect(cells(h)).toEqual(['<span class="vd-span vd-badge" data-color="green">Done</span>', 'Open']);
  });
  it('a style applies only where named', () => {
    const h = html(STYLES + table('::: table', 'Status', ['Done']));
    expect(cells(h)).toEqual(['Done']);
  });
  it('style=status,risk: the later style wins a shared value', () => {
    const h = html(STYLES + table('::: table style=status,risk', 'Status', ['Blocked', 'High', 'Done']));
    expect(cells(h)).toEqual([
      '<span class="vd-span" data-color="gray">Blocked</span>',
      '<span class="vd-span vd-bold" data-color="red">High</span>',
      '<span class="vd-span vd-badge" data-color="green">Done</span>',
    ]);
  });
  it('front matter is not rendered', () => {
    expect(html(STYLES + 'x\n')).toBe('<p>x</p>\n');
  });
});

describe('Decided (rev 4): a style fence inside a block is a flat map, automatic, and wins conflicts', () => {
  it('styles matching cells with no style= on the opener', () => {
    const h = html(table('::: table\n```style\nLate: badge red\n```\n', 'State', ['Late', 'Done']));
    expect(cells(h)).toEqual(['<span class="vd-span vd-badge" data-color="red">Late</span>', 'Done']);
  });
  it('wins over the named styles on the opener', () => {
    const h = html(STYLES + table('::: table style=status\n```style\nDone: badge blue\n```\n', 'State', ['Done', 'Blocked']));
    expect(cells(h)).toEqual([
      '<span class="vd-span vd-badge" data-color="blue">Done</span>',
      '<span class="vd-span vd-badge" data-color="red">Blocked</span>',
    ]);
  });
  it('applies only to its own block, and its lines are not rendered', () => {
    const src = table('::: table\n```style\nLate: badge red\n```\n', 'State', ['Late']) + '\n' + table('::: table', 'State', ['Late']);
    const h = html(src);
    expect(cells(h)).toEqual(['<span class="vd-span vd-badge" data-color="red">Late</span>', 'Late']);
    expect(h).not.toContain('Late: badge');
  });
});

describe('Decided (rev 5): style values list only built-in (or theme) class words', () => {
  it('icon: and other words are ignored with W214', () => {
    const src = '---\nstyles:\n  s:\n    Odd: sparkle star\n    Ok: badge\n---\n\n' + table('::: table style=s', 'S', ['Odd', 'Ok']);
    expect(cells(html(src))).toEqual(['<span class="vd-span">Odd</span>', '<span class="vd-span vd-badge">Ok</span>']);
    expect(lint(src).filter((w) => w.code === 'W214').map((w) => w.message).join(' ')).toMatch(/sparkle/);
  });
});

describe('Decided (rev 5): matching is table cells only, whole text, exact, case-sensitive, trimmed', () => {
  it('case and partial text do not match; surrounding spaces do', () => {
    const h = html(STYLES + table('::: table style=status', 'S', ['done', 'Done soon', '  Done  ']));
    expect(cells(h)).toEqual(['done', 'Done soon', '<span class="vd-span vd-badge" data-color="green">Done</span>']);
  });
  it('prose is never matched, even inside a block with style=', () => {
    const h = html(STYLES + '::: section style=status\nThe build is Done.\n\n- Done\n:::\n');
    expect(spans(h)).toEqual([]);
  });
});

describe('Decided (rev 5): inline [x]{.name} is an explicit lookup', () => {
  it('looks up the span text in the named style', () => {
    const h = html(STYLES + 'The KMS quota is [Blocked]{.status} until January.\n');
    expect(h).toContain('<span class="vd-span vd-badge" data-color="red">Blocked</span>');
  });
  it('text with no entry stays plain with W216', () => {
    const src = STYLES + '[Nope]{.status}\n';
    expect(html(src)).toContain('<span class="vd-span">Nope</span>');
    expect(codes(src)).toContain('W216');
  });
  it('a built-in word is never read as a style name', () => {
    const src = '---\nstyles:\n  green:\n    Go: badge red\n---\n\n[Go]{.green}\n';
    expect(html(src)).toContain('<span class="vd-span" data-color="green">Go</span>');
    expect(codes(src)).toContain('W214');
  });
});

describe('Decided (rev 5): the column filter style=name:Column is optional with an exact header', () => {
  it('limits the style to the named column', () => {
    const src = STYLES + '::: table style=status:Status\n| Status | Other |\n|---|---|\n| Done | Done |\n\n:::\n';
    expect(html(src)).toMatch(/<td><span class="vd-span vd-badge" data-color="green">Done<\/span><\/td>\n<td>Done<\/td>/);
  });
  it('a header that differs in case matches nothing (W214)', () => {
    const src = STYLES + '::: table style=status:status\n| Status |\n|---|\n| Done |\n\n:::\n';
    expect(html(src)).toContain('<td>Done</td>');
    expect(codes(src)).toContain('W214');
  });
});

describe('Decided (rev 5): styles cannot reference other styles; one value may list several words', () => {
  it('a style name used as a value word is unknown (W214), not a reference', () => {
    const src = STYLES.replace('    On hold: badge yellow\n', '    On hold: risk\n') + table('::: table style=status', 'S', ['On hold']);
    expect(cells(html(src))).toEqual(['<span class="vd-span">On hold</span>']);
    expect(lint(src).some((w) => w.code === 'W214' && /risk/.test(w.message))).toBe(true);
  });
  it('several words on one value all apply', () => {
    const h = html(STYLES + table('::: table style=risk', 'S', ['High']));
    expect(cells(h)).toEqual(['<span class="vd-span vd-bold" data-color="red">High</span>']);
  });
});

describe('Decided (rev 3): blank-line style is per component; callouts are compact', () => {
  const cases = [
    ['callout', '::: callout warning\n\n### Freeze\n\nBody.\n\n:::\n', '::: callout warning\n### Freeze\nBody.\n:::\n'],
    ['props', '::: props\n\n- Owner: Ops\n\n:::\n', '::: props\n- Owner: Ops\n:::\n'],
    ['cards', '::: cards\n\n### A\nx\n### B\ny\n\n:::\n', '::: cards\n### A\nx\n\n### B\ny\n:::\n'],
    ['table', '::: table\n### T\n| A |\n|---|\n| 1 |\n:::\n', '::: table\n### T\n\n| A |\n|---|\n| 1 |\n\n:::\n'],
  ];
  for (const [name, src, want] of cases) {
    it(`${name}: fmt writes the canonical spacing, keeps the HTML, and is idempotent`, () => {
      const f = fmt(src);
      expect(f).toBe(want);
      expect(html(f)).toBe(html(src));
      expect(fmt(f)).toBe(f);
    });
  }
});

describe('Decided (rev 3): a metrics block on spans, with no change=, trend= or good=', () => {
  it('the value is verbatim and the delta is a span', () => {
    const h = html('::: metrics\n- Revenue: 1250000 (+8%)\n- Churn: 2.1% [-0.4%]{.down .green} vs Q3\n:::\n');
    expect(h).toContain('<div class="vd-metric-value">1250000 (+8%)</div>');
    expect(h).toContain('<div class="vd-metric-value">2.1%</div>');
    expect(h).toMatch(/vd-metric-detail"><span class="vd-span" data-color="green" data-dir="down">.*-0.4%<\/span> vs Q3/);
  });
  it('good=, change= and trend= are unknown options (W202)', () => {
    expect(codes('::: metrics good=up change=x trend=up\n- A: 1\n:::\n')).toEqual(['W202', 'W202', 'W202']);
  });
});

describe('Decided (rev 3): the format is called vdocmd; files keep .vdocmd', () => {
  it('SPEC.md and README.md use the new name', () => {
    expect(readFileSync(join(root, 'SPEC.md'), 'utf8')).toMatch(/^# vdoc Markdown V1\.3/);
    expect(readFileSync(join(root, 'README.md'), 'utf8')).toMatch(/^# vdoc Markdown/);
  });
  it('samples keep the .vdocmd extension', () => {
    expect(readdirSync(join(root, 'docs', 'samples')).filter((f) => f.endsWith('.vdocmd')).length).toBeGreaterThan(0);
  });
});

describe('Decided (rev 6) 1: badge and color syntax is the bracketed span', () => {
  it('[Done]{.badge .green} and [text]{.red} render spans', () => {
    expect(html('[Done]{.badge .green} [over budget]{.red}\n')).toBe(
      '<p><span class="vd-span vd-badge" data-color="green">Done</span> <span class="vd-span" data-color="red">over budget</span></p>\n'
    );
  });
  it('the rejected forms stay text: [[x]], $$$x$$$, an inline :::badge', () => {
    const h = html('[[Done]] $$$Done$$$ x :::badge text=Done:::\n');
    expect(spans(h)).toEqual([]);
    expect(h).toContain('[[Done]]');
    expect(h).toContain('$$$Done$$$');
  });
});

describe('Decided (rev 6) 2: highlight is [text]{.highlight}; ==text== is rejected', () => {
  it('[text]{.highlight} is a <mark>', () => {
    expect(html('[finance must sign off]{.highlight}\n')).toBe('<p><mark class="vd-span vd-highlight">finance must sign off</mark></p>\n');
  });
  it('==text== stays literal, and {.mark} is not read (W209)', () => {
    expect(html('==text==\n')).toBe('<p>==text==</p>\n');
    expect(html('[x]{.mark}\n')).toBe('<p><span class="vd-span">x</span></p>\n');
    expect(codes('[x]{.mark}\n')).toEqual(['W209']);
  });
});

describe('Decided (rev 6) 3: any CSS named color; core six are theme tokens; no hex in documents', () => {
  it('core words map to tokens; amber is yellow', () => {
    for (const c of ['red', 'green', 'yellow', 'blue', 'purple', 'gray']) {
      expect(html(`[x]{.${c}}\n`)).toBe(`<p><span class="vd-span" data-color="${c}">x</span></p>\n`);
    }
    expect(html('[x]{.amber}\n')).toBe(html('[x]{.yellow}\n'));
  });
  it('other CSS names pass through as literal colors', () => {
    expect(html('[x]{.tomato} [y]{.teal}\n')).toBe(
      '<p><span class="vd-span" data-color="tomato" data-color-kind="css">x</span> <span class="vd-span" data-color="teal" data-color-kind="css">y</span></p>\n'
    );
    expect(codes('[x]{.tomato}\n')).toEqual([]);
  });
  it('hex in a span is ignored with W209; a theme class word may carry hex', () => {
    for (const w of ['#ff0000', '.ff0000', 'color=#ff0000']) {
      expect(html(`[x]{${w}}\n`)).toBe('<p><span class="vd-span">x</span></p>\n');
      expect(codes(`[x]{${w}}\n`)).toEqual(['W209']);
    }
    const r = out('---\ntheme: brand\n---\n\n[x]{.brand}\n', { themes });
    expect(r.html).toContain('vd-cw-brand');
    expect(r.css).toMatch(/#0b6bcb/);
  });
});

describe('Decided (rev 6) 4: delta words are .up, .down and .flat', () => {
  it('each puts a decorative arrow and screen-reader text before the text', () => {
    expect(html('[+8%]{.up}\n')).toContain('<span class="vd-arrow" aria-hidden="true">▲</span><span class="vd-sr">up </span>+8%');
    expect(html('[-1%]{.down}\n')).toContain('<span class="vd-arrow" aria-hidden="true">▼</span><span class="vd-sr">down </span>-1%');
    expect(html('[0%]{.flat}\n')).toContain('<span class="vd-arrow" aria-hidden="true">–</span><span class="vd-sr">no change </span>0%');
  });
  it('the rejected trend words are unknown (W209, no arrow)', () => {
    for (const w of ['trend-up', 'increase', 'pos']) {
      expect(html(`[+8%]{.${w}}\n`)).not.toContain('vd-arrow');
      expect(codes(`[+8%]{.${w}}\n`)).toEqual(['W209']);
    }
  });
  it('direction never sets a color', () => {
    expect(html('[+8%]{.up}\n')).not.toContain('data-color');
  });
});

describe('Decided (rev 6) 5: the arrow is not derived from the +/- sign', () => {
  it('a signed value with no direction word has no arrow', () => {
    expect(html('[+8%]{.green} [-3%]{.red}\n')).not.toContain('vd-arrow');
  });
  it('the written direction wins over the sign', () => {
    expect(html('[-3%]{.up}\n')).toContain('data-dir="up"');
    expect(html('[+3%]{.down}\n')).toContain('data-dir="down"');
  });
  it('metric items get no arrow from the sign either', () => {
    expect(html('::: metrics\n- Revenue: $1.25M +8% vs Q3\n:::\n')).not.toContain('vd-arrow');
  });
});

describe('Decided (rev 6) 6: an undefined style name is ignored with a lint warning', () => {
  it('style=nope on an opener: the table renders plain, W214', () => {
    const src = STYLES + table('::: table style=nope', 'S', ['Done']);
    expect(cells(html(src))).toEqual(['Done']);
    expect(codes(src)).toEqual(expect.arrayContaining(['W214']));
    expect(html(src)).not.toContain('vd-banner');
  });
  it('[x]{.nope} inline: plain text, W209', () => {
    expect(html('[Done]{.nope}\n')).toBe('<p><span class="vd-span">Done</span></p>\n');
    expect(codes('[Done]{.nope}\n')).toEqual(['W209']);
  });
});

describe('Decided (rev 6) 7: theme class words and theme inclusion in front matter', () => {
  it('a theme class word works in spans and in style values', () => {
    const src = '---\ntheme: brand\nstyles:\n  s:\n    Launch: badge brand\n---\n\n[New]{.brand}\n\n' + table('::: table style=s', 'S', ['Launch']);
    const r = out(src, { themes });
    expect(r.html).toContain('<span class="vd-span vd-cw-brand">New</span>');
    expect(cells(r.html)).toEqual(['<span class="vd-span vd-badge vd-cw-brand">Launch</span>']);
    expect(lint(src, { themes })).toEqual([]);
  });
  it('class words take only the fixed property set; no raw CSS', () => {
    const v = validateTheme({ classes: { x: { color: '#1a1a1a', css: 'display:none', 'font-size': '40px', weight: '600' } } });
    expect(Object.keys(v.classes.x).sort()).toEqual(['color', 'weight']);
    expect(v.warnings.join(' ')).toMatch(/"css" is not allowed/);
  });
  it('theme: ./themes/night resolves a relative path inside the folder', () => {
    const r = out('---\ntheme: ./themes/night\n---\n\nx\n', { themes });
    expect(r.themes[0]).toMatchObject({ origin: 'file', id: 'themes/night' });
  });
  it('a bare name falls back to the built-in themes; a local file wins', () => {
    expect(out('---\ntheme: warm\n---\n\nx\n', { themes }).themes[0].origin).toBe('builtin');
    expect(out('---\ntheme: brand\n---\n\nx\n', { themes }).themes[0].origin).toBe('file');
  });
  it('a missing theme or a path outside the folder falls back to the default with W217', () => {
    for (const ref of ['missing', '../outside', 'https://example.com/t']) {
      const src = `---\ntheme: ${ref}\n---\n\nx\n`;
      const r = out(src, { themes });
      expect(r.css || '').toBe('');
      expect(r.html).toBe('<p>x</p>\n');
      expect(codes(src, { themes })).toContain('W217');
    }
  });
  it('an unknown class word renders plain with a lint warning', () => {
    const src = '---\ntheme: brand\n---\n\n[x]{.notdefined}\n';
    expect(html(src, { themes })).toBe('<p><span class="vd-span">x</span></p>\n');
    expect(codes(src, { themes })).toEqual(['W209']);
  });
  it('::: theme is rejected: it is an unknown block', () => {
    const src = '::: theme\nname: brand\n:::\n';
    expect(out(src, { themes }).themes).toEqual([]);
    expect(codes(src)).toEqual(['W201']);
  });
});

describe('Decided (rev 6) 8: definition lists are ::: props only', () => {
  it('Term / : definition stays plain text', () => {
    const h = html('Term\n: definition\n');
    expect(h).toBe('<p>Term\n: definition</p>\n');
    expect(h).not.toMatch(/<dl|<dt|<dd/);
  });
});

describe('Decided (rev 6) 9: each source line of a metric tile is its own row', () => {
  it('value line, then one detail row per line', () => {
    const h = html('::: metrics cols=3\n+++ Revenue\n$1.25M\n[+8%]{.up .green} vs Q3\nTarget was $1.2M\n:::\n');
    expect(h).toContain('<div class="vd-metric-value">$1.25M</div>');
    const rows = [...h.matchAll(/<div class="vd-metric-detail">(.*?)<\/div>/g)].map((m) => m[1]);
    expect(rows).toHaveLength(2);
    expect(rows[1]).toBe('Target was $1.2M');
  });
  it('no blank line is needed between the value and the details', () => {
    const compact = html('::: metrics\n+++ A\n1\nx\ny\n:::\n');
    const spaced = html('::: metrics\n+++ A\n1\n\nx\n\ny\n:::\n');
    expect(compact).toBe(spaced);
  });
});

describe('Decided (rev 6) 10: content before the first child is an intro above the children', () => {
  it('cards: the intro renders before the first child, not as an untitled child', () => {
    const h = html('::: cards\nSome intro.\n\n### A\nx\n\n### B\ny\n:::\n');
    expect(h).toMatch(/<div class="vd-intro"><p>Some intro.<\/p>\n<\/div><article class="vd-child" data-label="A"/);
    expect(h.match(/<article class="vd-child"/g)).toHaveLength(2);
  });
  it('metrics tiles: a heading before the first +++ is the intro', () => {
    const h = html('::: metrics\n### Quarter\n+++ Revenue\n$1\n:::\n');
    expect(h).toMatch(/vd-intro.*Quarter/s);
    expect(h.match(/class="vd-metric"/g)).toHaveLength(1);
  });
});

describe('docs/samples/cheat-sheet.vdocmd shows every SPEC cheat-sheet example', () => {
  const path = join(root, 'docs', 'samples', 'cheat-sheet.vdocmd');
  const sheet = readFileSync(path, 'utf8').replace(/\r\n/g, '\n');
  const spec = readFileSync(join(root, 'SPEC.md'), 'utf8').replace(/\r\n/g, '\n');
  const samples = [...spec.matchAll(/<!-- sample: ([\w-]+) -->\n(`{3,4})text\n([\s\S]*?)\n\2\n<!-- end -->/g)].map((m) => [m[1], m[3]]);

  it('finds the spec samples', () => {
    expect(samples.length).toBeGreaterThanOrEqual(20);
  });
  for (const [name, body] of samples) {
    it(`contains the ${name} example`, () => {
      // front matter is merged into the sheet's single front matter, and the
      // theme-selection sample's explanatory prose is not repeated
      const lines = body.replace(/^---\n[\s\S]*?\n---\n/, '').split('\n').filter((l) => l.trim() && !/^(# Q4 Launch|Decided:|same folder|\.\/themes|supported|lint warning)/.test(l));
      const sheetLines = new Set(sheet.split('\n'));
      for (const l of lines) {
        const ok = sheetLines.has(l) || sheet.includes(l);
        expect(ok, `${name}: ${l}`).toBe(true);
      }
    });
  }
  it('is lint-clean with its local theme, fmt-stable, and uses the brand class word', () => {
    const t = fileThemeResolver(path);
    expect(lint(sheet, { themes: t })).toEqual([]);
    expect(fmt(sheet)).toBe(sheet);
    const r = render(sheet, { sanitize: true, themes: t });
    expect(r.themes[0]).toMatchObject({ ref: 'brand', origin: 'file' });
    expect(r.html).toContain('vd-cw-brand');
    expect(r.html).toContain('<mark class="vd-span vd-highlight">');
    expect(r.html).toContain('data-color-kind="css"');
    expect(r.html).not.toContain('vd-banner');
  });
});
