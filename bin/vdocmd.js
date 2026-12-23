#!/usr/bin/env node
// vdocmd CLI
//   vdocmd fmt <file> [--write]
//   vdocmd lint <file> [--theme FILE]
//   vdocmd lint <NAME.theme.json>          check a theme file (§9.2)
//   vdocmd render <file> [--theme FILE] [-o out.html]
//   vdocmd register | vdocmd unregister
//   vdocmd open <file> [--browser brave|chrome|edge|firefox|<path>] [--watch] [--no-open]
//   vdocmd ext pack <folder> | ext add <folder|NAME.vdocmd-ext.json> | ext list | ext remove <name>
//   vdocmd check <file> [--json] | vdocmd help [--json] | vdocmd init
// Themes named in front matter are read from NAME.theme.json next to the
// document (or a ./relative path inside its folder); --theme names a file
// directly and overrides the document's `theme:`.
import { readFileSync, writeFileSync, existsSync, statSync } from 'node:fs';
import { basename, dirname, resolve } from 'node:path';
import { fmt, lint, render } from '../src/index.js';
import { isError } from '../src/lint.js';
import { fileThemeResolver, readThemeFile } from '../src/themes-node.js';
import { validateTheme } from '../src/themes.js';

const USAGE = `usage:
  vdocmd check <file> [--json]   warnings with codes, lines and a fix each (for agents)
  vdocmd help [--json]           the format guide, with the themes and extensions on this machine
  vdocmd init                    add or update the vdocmd section in ./AGENTS.md
  vdocmd fmt <file> [--write]
  vdocmd lint <file> [--theme FILE]
  vdocmd lint <NAME.theme.json>
  vdocmd render <file> [--theme FILE] [-o out.html]
  vdocmd open <file> [--browser brave|chrome|edge|firefox|<path>] [--watch] [--no-open] [--font FILE]
  vdocmd register | vdocmd unregister   (.vdocmd file association for this user; Windows, Linux)
  vdocmd ext pack <folder> [-o NAME.vdocmd-ext.json]
  vdocmd ext add <folder | NAME.vdocmd-ext.json> [--replace]
  vdocmd ext list | vdocmd ext remove <name>   (local extensions for vdocmd open)
open writes a self-contained viewer page to the OS temp folder and opens it
in the default browser (or the browser named by --browser). --watch re-renders
on save; the page reloads itself every 2 seconds. --no-open only writes the page.`;

async function openMain(rest) {
  let browser = null;
  let watching = false;
  let launchBrowser = true;
  const fonts = [];
  const files = [];
  for (let i = 0; i < rest.length; i++) {
    const a = rest[i];
    if (a === '--browser') browser = rest[++i];
    else if (a.startsWith('--browser=')) browser = a.slice('--browser='.length);
    else if (a === '--font' && rest[i + 1]) fonts.push(rest[++i]);
    else if (a === '--watch') watching = true;
    else if (a === '--no-open') launchBrowser = false;
    else if (a.startsWith('-')) { process.stderr.write(`vdocmd open: unknown option ${a}\n` + USAGE + '\n'); return 2; }
    else files.push(a);
  }
  if (files.length !== 1 || (rest.includes('--browser') && !browser)) {
    process.stderr.write(USAGE + '\n');
    return 2;
  }
  if (!existsSync(files[0])) {
    process.stderr.write(`vdocmd: cannot read ${files[0]}\n`);
    return 2;
  }
  const { openDocument } = await import('../src/open-node.js');
  try {
    await openDocument(files[0], { browser, watch: watching, launchBrowser, fonts, log: (m) => process.stdout.write(m + '\n') });
  } catch (e) {
    process.stderr.write(`vdocmd: ${e.message}\n`);
    return 1;
  }
  return 0;
}


// W502: a local image the document references (Markdown image or figure) is not
// in the document's folder. Remote URLs and data: images are not checked.
function missingLocalImages(src, file) {
  const dir = dirname(resolve(file));
  const out = [];
  const lines = String(src).split(/\r?\n/);
  let fence = null;
  lines.forEach((line, i) => {
    const f = /^\s{0,3}(`{3,}|~{3,})/.exec(line);
    if (fence) {
      if (f && f[1][0] === fence[0] && f[1].length >= fence.length) fence = null;
      return;
    }
    if (f) { fence = f[1]; return; }
    line = line.replace(/`[^`]*`/g, '');
    for (const m of line.matchAll(/!\[[^\]]*\]\(\s*<?([^)\s>]+)>?/g)) {
      let ref = m[1];
      if (/^[a-z][a-z0-9+.-]*:/i.test(ref) || ref.startsWith('//') || ref.startsWith('/') || ref.startsWith('\\')) continue;
      if (!/\.[a-z0-9]{2,5}$/i.test(ref.split(/[?#]/)[0])) continue;
      try { ref = decodeURIComponent(ref); } catch { /* keep */ }
      const target = resolve(dir, ref);
      if (!existsSync(target) || !statSync(target).isFile()) out.push({ code: 'W502', line: i + 1, message: `image file not found: ${m[1]}` });
    }
  });
  return out;
}

async function extMain(rest) {
  const [sub, arg, ...more] = rest;
  const L = await import('../src/local-extensions-node.js');
  try {
    if (sub === 'list' && !arg) {
      const list = L.listExtensions();
      if (!list.length) process.stdout.write('no local extensions in ' + L.extensionsDir() + '\n');
      for (const e of list) process.stdout.write(e.name + ' ' + e.version + (e.changed ? '  (changed since it was added; run vdocmd ext add again)' : '') + '\n');
      return 0;
    }
    if (sub === 'add' && arg) {
      const args = [arg, ...more];
      const replace = args.includes('--replace');
      const paths = args.filter((a) => a !== '--replace');
      if (paths.length !== 1 || paths[0].startsWith('-')) { process.stderr.write(USAGE + '\n'); return 2; }
      const r = L.addExtension(paths[0], { replace });
      const done = await r;
      process.stdout.write('added ' + done.name + ' ' + done.version + ' (' + done.hash + ') to ' + done.dir + '\n');
      return 0;
    }
    if (sub === 'remove' && arg && !more.length) {
      L.removeExtension(arg);
      process.stdout.write('removed ' + arg + '\n');
      return 0;
    }
    if (sub === 'pack' && arg) {
      const pkg = await L.packExtension(arg);
      const out = more[0] === '-o' && more[1] ? more[1] : pkg.manifest.name + '.vdocmd-ext.json';
      writeFileSync(out, JSON.stringify(pkg, null, 1) + '\n');
      process.stdout.write(out + '\n');
      return 0;
    }
  } catch (e) {
    process.stderr.write('vdocmd ext: ' + e.message + '\n');
    return 1;
  }
  process.stderr.write(USAGE + '\n');
  return 2;
}

// Registry for check/help: built-ins plus the local extensions installed here.
async function machineRegistry() {
  const { readBuiltinExtensions } = await import('../src/extensions-node.js');
  const { createRegistry } = await import('../src/extensions.js');
  const L = await import('../src/local-extensions-node.js');
  const entries = readBuiltinExtensions().map((e) => ({ manifest: e.manifest, source: 'builtin', enabled: e.enabled, css: e.css, hash: e.hash }));
  for (const x of L.listExtensions()) {
    const r = L.readInstalled(x.name);
    if (r.entry) entries.push({ ...r.entry, source: 'local', enabled: true, changed: r.changed });
  }
  return createRegistry(entries, { allowLocalExtensions: 'on' });
}

async function describeMain(cmd, rest) {
  const D = await import('../src/describe.js');
  const { GUIDE_URL } = await import('../src/site.js');
  if (cmd === 'init') {
    if (rest.length) { process.stderr.write(USAGE + '\n'); return 2; }
    const path = resolve('AGENTS.md');
    const before = existsSync(path) ? readFileSync(path, 'utf8') : '';
    const after = D.updateAgentsMd(before, GUIDE_URL);
    if (after !== before) writeFileSync(path, after);
    process.stdout.write((before ? (after === before ? 'AGENTS.md is up to date' : 'updated the vdocmd section in AGENTS.md') : 'created AGENTS.md') + '\n');
    return 0;
  }
  const json = rest.includes('--json');
  const files = rest.filter((a) => !a.startsWith('-'));
  if (rest.some((a) => a.startsWith('-') && a !== '--json')) { process.stderr.write(USAGE + '\n'); return 2; }
  const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
  const registry = await machineRegistry();
  if (cmd === 'help') {
    if (files.length) { process.stderr.write(USAGE + '\n'); return 2; }
    const { BUILTIN_THEMES } = await import('../src/themes.js');
    const themes = Object.fromEntries(Object.entries(BUILTIN_THEMES).map(([k, t]) => [k, { description: 'built-in theme', tokens: t.tokens || t }]));
    const d = D.describeFormat({ registry, themes, viewer: 'vdocmd ' + pkg.version });
    process.stdout.write(json ? JSON.stringify(d, null, 1) + '\n' : D.describeMarkdown(d) + '\nHosted guide: ' + GUIDE_URL + '\n');
    return 0;
  }
  // check
  if (files.length !== 1) { process.stderr.write(USAGE + '\n'); return 2; }
  const file = files[0];
  let src;
  try {
    src = readFileSync(file, 'utf8');
  } catch (e) {
    process.stderr.write('vdocmd: cannot read ' + file + ': ' + e.message + '\n');
    return 2;
  }
  const ws = lint(src, { themes: fileThemeResolver(file), extensions: registry });
  ws.push(...missingLocalImages(src, file));
  ws.sort((a, b) => a.line - b.line);
  const out = ws.map((w) => ({ line: w.line, code: w.code, message: w.message, fix: D.FIXES[w.code] || '', error: isError(w) }));
  const failed = out.some((w) => w.error);
  if (json) process.stdout.write(JSON.stringify({ file, ok: !out.length, errors: out.filter((w) => w.error).length, warnings: out }, null, 1) + '\n');
  else if (!out.length) process.stdout.write(file + ': no warnings\n');
  else for (const w of out) process.stdout.write(file + ':' + w.line + ' ' + w.code + ' ' + w.message + (w.fix ? '\n  fix: ' + w.fix : '') + '\n');
  return failed ? 1 : 0;
}

async function main(argv) {
  const [cmd, ...rest] = argv;
  if (cmd === 'register' || cmd === 'unregister') {
    const { registerCommand } = await import('../src/register-node.js');
    try {
      await registerCommand(cmd);
    } catch (e) {
      process.stderr.write('vdocmd: ' + e.message + '\n');
      return 1;
    }
    return 0;
  }
  if (cmd === 'open') return openMain(rest);
  if (cmd === 'ext') return extMain(rest);
  if (cmd === 'check' || cmd === 'help' || cmd === 'init') return describeMain(cmd, rest);
  const flags = new Set();
  let out = null;
  let themeFile = null;
  const files = [];
  for (let i = 0; i < rest.length; i++) {
    if (rest[i] === '-o' || rest[i] === '--out') out = rest[++i];
    else if (rest[i] === '--theme') themeFile = rest[++i];
    else if (rest[i].startsWith('-')) flags.add(rest[i]);
    else files.push(rest[i]);
  }
  const file = files[0];
  if (!cmd || !file || !['fmt', 'lint', 'render'].includes(cmd) || (rest.includes('--theme') && !themeFile)) {
    process.stderr.write(USAGE + '\n');
    return 2;
  }
  if (cmd === 'lint' && /\.theme\.json$/i.test(file)) {
    let json;
    try {
      json = readThemeFile(file);
    } catch (e) {
      process.stdout.write(`${file}: W217 ${e.message}\n`);
      return 1;
    }
    const { warnings } = validateTheme(json);
    for (const m of warnings) process.stdout.write(`${file}: W217 ${m}\n`);
    return 0;
  }
  let src;
  try {
    src = readFileSync(file, 'utf8');
  } catch (e) {
    process.stderr.write(`vdocmd: cannot read ${file}: ${e.message}\n`);
    return 2;
  }
  if (cmd === 'fmt') {
    const res = fmt(src);
    if (flags.has('--write')) {
      if (res !== src) writeFileSync(file, res);
    } else process.stdout.write(res);
    return 0;
  }
  const opts = { themes: fileThemeResolver(file) };
  if (themeFile) {
    let json;
    try {
      json = readThemeFile(themeFile);
    } catch (e) {
      process.stderr.write(`vdocmd: ${e.message}\n`);
      return 2;
    }
    const ref = basename(themeFile).replace(/\.theme\.json$/i, '').replace(/\.json$/i, '').toLowerCase().replace(/[^\w-]/g, '-') || 'theme';
    const near = opts.themes;
    opts.theme = ref;
    opts.themes = (r) => (r === ref ? json : near(r));
  }
  if (cmd === 'lint') {
    const ws = lint(src, opts);
    ws.push(...missingLocalImages(src, file));
    ws.sort((a, b) => a.line - b.line);
    for (const w of ws) process.stdout.write(`${file}:${w.line} ${w.code} ${w.message}\n`);
    return ws.some(isError) ? 1 : 0;
  }
  const { html } = render(src, opts);
  if (out) writeFileSync(out, html);
  else process.stdout.write(html);
  return 0;
}

main(process.argv.slice(2)).then((code) => { process.exitCode = code; });
