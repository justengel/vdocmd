// Agent-facing docs stay in sync with the real parser, schema and warnings:
// docs/vdocmd-for-agents.md, AGENTS.md, llms.txt, describe(), vdocmd check/help/init.
import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync, statSync, mkdtempSync, writeFileSync, existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { execFileSync, spawnSync } from 'node:child_process';
import { lint, render } from '../src/index.js';
import { BLOCKS } from '../src/schema.js';
import { createRegistry } from '../src/extensions.js';
import { builtinRegistry } from '../src/extensions-node.js';
import { describeFormat, describeMarkdown, WARNINGS, FIXES, mdText, updateAgentsMd, agentsSection, AGENTS_END } from '../src/describe.js';
import { agentFiles, GUIDE_URL } from '../scripts/build-agent-docs.js';

const root = resolve(__dirname, '..');
const read = (f) => readFileSync(join(root, f), 'utf8');
const BIN = join(root, 'bin', 'vdocmd.js');

function sourceFiles(dir) {
  const out = [];
  for (const f of readdirSync(join(root, dir))) {
    const p = join(dir, f);
    if (statSync(join(root, p)).isDirectory()) out.push(...sourceFiles(p));
    else if (/\.js$/.test(f)) out.push(p);
  }
  return out;
}

describe('generated agent docs', () => {
  it('docs/vdocmd-for-agents.md and AGENTS.md match scripts/build-agent-docs.js', () => {
    for (const [f, text] of Object.entries(agentFiles())) expect(read(f), f + ' is stale: run node scripts/build-agent-docs.js').toBe(text);
  });
  it('the guide is short enough to paste into a prompt and covers every block, extension kind and code', () => {
    const g = read('docs/vdocmd-for-agents.md');
    expect(g.length).toBeLessThan(20000);
    for (const b of Object.keys(BLOCKS)) expect(g).toContain('### ' + b + '\n');
    for (const k of ['bar', 'line', 'area', 'scatter', 'stacked', 'pie']) expect(g).toContain(k);
    for (const c of Object.keys(WARNINGS)) expect(g).toContain('- ' + c + ': ');
    expect(g).toContain('vdocmd check');
    expect(g).toContain('<!-- vdocmd: ' + GUIDE_URL + ' -->');
  });
  it('llms.txt links to the guide and SPEC.md; AGENTS.md has the managed section', () => {
    const l = read('llms.txt');
    expect(l.startsWith('# vdoc Markdown\n\n> ')).toBe(true);
    expect(l).toContain('(' + GUIDE_URL + ')');
    expect(l).toContain('SPEC.md');
    expect(read('AGENTS.md')).toContain(agentsSection(GUIDE_URL));
  });
});

describe('describe() matches the code', () => {
  const d = describeFormat({ registry: builtinRegistry() });
  it('lists every block and option from the live schema', () => {
    expect(d.blocks.map((b) => b.name)).toEqual(Object.keys(BLOCKS));
    for (const b of d.blocks) expect(b.options.map((o) => o.name)).toEqual(Object.keys(BLOCKS[b.name]));
  });
  it('every block example and the vd-chart example lint clean with the real parser', () => {
    for (const b of d.blocks) expect(lint(b.example), b.name).toEqual([]);
    for (const e of d.extensions) expect(lint(e.example, { extensions: builtinRegistry() }), e.name).toEqual([]);
    for (const x of d.inline) if (x.name !== 'theme') expect(lint('Text ' + x.example + '\n'), x.name).toEqual([]);
    expect(lint(d.header.example + '\n---\ntheme: slate\n---\n\n# Hi\n')).toEqual([]);
  });
  it('every warning code the tools emit is listed with a fix, and every listed code is emitted', () => {
    const emitted = new Set();
    for (const f of [...sourceFiles('src'), ...sourceFiles('viewer'), 'bin/vdocmd.js']) {
      if (f.endsWith('describe.js')) continue;
      for (const m of read(f).matchAll(/'(W\d{3})'/g)) emitted.add(m[1]);
    }
    for (const c of emitted) expect(WARNINGS, c).toHaveProperty(c);
    for (const c of Object.keys(WARNINGS)) if (c !== 'W608') expect(emitted.has(c), c + ' is listed but never emitted').toBe(true);
    expect(Object.keys(FIXES).sort()).toEqual(Object.keys(WARNINGS).sort());
  });
  it('a manifest without description or example gets W608 notes, not a failure', () => {
    const reg = createRegistry([{ manifest: { name: 'acme-bare', version: '1.0.0', vdocmdApi: 2, props: {}, body: [] }, source: 'local' }]);
    const x = describeFormat({ registry: reg }).extensions[0];
    expect(x.source).toBe('local');
    expect(x.notes.map((n) => n.code)).toEqual(['W608', 'W608']);
  });
});

describe('hostile manifest and theme text stays text', () => {
  const evil = '<img src=x onerror=alert(1)> [x](javascript:alert(1)) ![i](http://e.example/a.png) *b* §c§ {.red} <script>alert(1)<\/script>'.replace(/§/g, String.fromCharCode(96));
  const reg = createRegistry([{ manifest: { name: 'acme-evil', version: '1.0.0', vdocmdApi: 2, description: evil.slice(0, 290), example: '~~~~\n' + evil + '\n~~~~~\n<b>x</b>', props: { kind: { type: 'enum', values: ['a<b>', 'c'], description: evil.slice(0, 280) } }, body: [] }, source: 'operator' }]);
  const md = describeMarkdown(describeFormat({ registry: reg, themes: { 'evil': { description: evil, tokens: { bg: '#fff' } } } }));
  const { html } = render(md);
  it('renders no element, link, image, span or script from manifest text', () => {
    expect(html).not.toMatch(/<img|<script|<a\b|href=|src="|data-color|<em>|<b>|<code>[^<]*alert/i);
    expect(html).toContain('&lt;img src=x onerror=alert(1)&gt;');
  });
  it('a hostile example cannot close its fence', () => {
    expect(md).toMatch(/~{6}text\n~~~~\n/);
  });
  it('mdText escapes Markdown and HTML syntax', () => {
    expect(mdText('<a> [x] *y* _z_ | &')).toBe('&lt;a&gt; \\[x\\] \\*y\\* \\_z\\_ \\| &amp;');
  });
});

describe('vdocmd init / help / check', () => {
  it('updateAgentsMd is idempotent and keeps other content', () => {
    const a = updateAgentsMd('# Project\n\nKeep this.\n', 'U');
    expect(a).toContain('Keep this.');
    expect(updateAgentsMd(a, 'U')).toBe(a);
    const old = a.replace('Full guide: U', 'Full guide: OLD') + '\nAfter.\n';
    const b = updateAgentsMd(old, 'U');
    expect(b).toContain('Full guide: U');
    expect(b).toContain('After.');
    expect(b.split(AGENTS_END).length).toBe(2);
    expect(updateAgentsMd('', 'U').startsWith('# AGENTS.md')).toBe(true);
  });
  it('vdocmd init creates, then leaves AGENTS.md alone', () => {
    const dir = mkdtempSync(join(tmpdir(), 'vdocmd-init-'));
    writeFileSync(join(dir, 'AGENTS.md'), '# Mine\n\nRules.\n');
    execFileSync(process.execPath, [BIN, 'init'], { cwd: dir });
    const once = readFileSync(join(dir, 'AGENTS.md'), 'utf8');
    expect(once.startsWith('# Mine\n\nRules.\n')).toBe(true);
    expect(once).toContain(GUIDE_URL);
    execFileSync(process.execPath, [BIN, 'init'], { cwd: dir });
    expect(readFileSync(join(dir, 'AGENTS.md'), 'utf8')).toBe(once);
  });
  it('vdocmd check prints codes, lines and fixes; --json; exit codes', { timeout: 15000 }, () => {
    const dir = mkdtempSync(join(tmpdir(), 'vdocmd-check-'));
    const env = { ...process.env, VDOCMD_EXTENSIONS_DIR: join(dir, 'ext') };
    writeFileSync(join(dir, 'ok.vdocmd'), '# Fine\n\n::: props\n- Owner: me\n:::\n');
    writeFileSync(join(dir, 'bad.vdocmd'), '::: callout bogus=1\nText\n');
    const ok = spawnSync(process.execPath, [BIN, 'check', join(dir, 'ok.vdocmd')], { env, encoding: 'utf8' });
    expect(ok.status).toBe(0);
    expect(ok.stdout).toContain('no warnings');
    const bad = spawnSync(process.execPath, [BIN, 'check', join(dir, 'bad.vdocmd'), '--json'], { env, encoding: 'utf8' });
    expect(bad.status).toBe(1);
    const j = JSON.parse(bad.stdout);
    expect(j.warnings.map((w) => w.code)).toEqual(['W101', 'W202']);
    expect(j.warnings[0]).toMatchObject({ line: 1, error: true, fix: FIXES.W101 });
    const txt = spawnSync(process.execPath, [BIN, 'check', join(dir, 'bad.vdocmd')], { env, encoding: 'utf8' });
    expect(txt.stdout).toMatch(/bad\.vdocmd:1 W101 .*\n {2}fix: /);
    expect(spawnSync(process.execPath, [BIN, 'check'], { env, encoding: 'utf8' }).status).toBe(2);
  });
  it('vdocmd help prints the guide; --json the data', () => {
    const env = { ...process.env, VDOCMD_EXTENSIONS_DIR: join(tmpdir(), 'vdocmd-none-' + Date.now()) };
    const t = execFileSync(process.execPath, [BIN, 'help'], { env, encoding: 'utf8' });
    expect(t).toContain('# vdoc Markdown format guide');
    expect(t).toContain('### vd-chart');
    const j = JSON.parse(execFileSync(process.execPath, [BIN, 'help', '--json'], { env, encoding: 'utf8' }));
    expect(j.format).toBe('vdocmd');
    expect(j.extensions.map((e) => e.name)).toContain('vd-chart');
    expect(j.themes.map((x) => x.name)).toContain('slate');
  });
});
