// vdocmd open: render a .vdocmd file into a self-contained viewer page in the
// OS temp folder and open it in a browser. No server, no new dependencies.
import { readFileSync, writeFileSync, mkdirSync, copyFileSync, existsSync, watch, statSync } from 'node:fs';
import { join, dirname, resolve, basename, extname, sep } from 'node:path';
import { tmpdir } from 'node:os';
import { createHash } from 'node:crypto';
import { spawn } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { buildDocumentPage } from '../scripts/build-viewer.js';

// Browser names accepted by --browser, per platform. Any other value is
// treated as a path or command to run with the page as its argument.
const BROWSERS = {
  win32: {
    brave: ['brave', 'C:\\Program Files\\BraveSoftware\\Brave-Browser\\Application\\brave.exe', 'C:\\Program Files (x86)\\BraveSoftware\\Brave-Browser\\Application\\brave.exe'],
    chrome: ['chrome', 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe', 'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe'],
    edge: ['msedge', 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe', 'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe'],
    firefox: ['firefox', 'C:\\Program Files\\Mozilla Firefox\\firefox.exe'],
  },
  darwin: { brave: ['Brave Browser'], chrome: ['Google Chrome'], edge: ['Microsoft Edge'], firefox: ['Firefox'], safari: ['Safari'] },
  linux: { brave: ['brave-browser', 'brave'], chrome: ['google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser'], edge: ['microsoft-edge', 'microsoft-edge-stable'], firefox: ['firefox'] },
};

// cmd.exe treats & | < > ^ ( ) ! as syntax even inside a URL, so they are
// percent-encoded (the file URL still names the same file). pathToFileURL
// already encodes %, spaces and quotes.
export function cmdSafeUrl(url) {
  return url.replace(/[&|<>^()!]/g, (c) => '%' + c.charCodeAt(0).toString(16).toUpperCase());
}

export function browserCommand(file, browser, platform = process.platform, env = process.env) {
  const url = platform === 'win32' ? cmdSafeUrl(pathToFileURL(file).href) : pathToFileURL(file).href;
  if (!browser) {
    if (platform === 'win32') return { cmd: 'cmd', args: ['/c', 'start', '', url] };
    if (platform === 'darwin') return { cmd: 'open', args: [file] };
    return { cmd: 'xdg-open', args: [file] };
  }
  const key = browser.toLowerCase();
  const table = BROWSERS[platform] || BROWSERS.linux;
  if (platform === 'darwin' && table[key]) return { cmd: 'open', args: ['-a', table[key][0], file] };
  if (table[key]) {
    const candidates = table[key];
    const local = platform === 'win32' && env.LOCALAPPDATA ? [join(env.LOCALAPPDATA, candidates[1] ? candidates[1].split('\\').slice(2).join('\\') : '')] : [];
    const found = [...candidates.slice(1), ...local].find((p) => p && existsSync(p));
    // Not found in the usual places: let the OS look the name up (PATH / App Paths).
    const exe = found || candidates[0];
    if (platform === 'win32') return { cmd: 'cmd', args: ['/c', 'start', '', exe, url] };
    return { cmd: exe, args: [file] };
  }
  if (platform === 'win32') return { cmd: 'cmd', args: ['/c', 'start', '', browser, url] };
  return { cmd: browser, args: [file] };
}

function launch(file, browser) {
  const { cmd, args } = browserCommand(file, browser);
  return new Promise((ok, fail) => {
    const child = spawn(cmd, args, { detached: true, stdio: 'ignore', windowsHide: true });
    child.on('error', fail);
    child.on('spawn', () => { child.unref(); ok(); });
    if (process.platform !== 'win32') setTimeout(() => ok(), 300);
  });
}

// Output folder: <temp>/vdocmd-open/<name>-<hash of full path>/, so two files
// with the same name in different folders never overwrite each other.
export function outputDirFor(docPath) {
  const abs = resolve(docPath);
  const hash = createHash('sha1').update(process.platform === 'win32' ? abs.toLowerCase() : abs).digest('hex').slice(0, 10);
  const stem = basename(abs, extname(abs)).replace(/[^\w.-]+/g, '_') || 'document';
  return join(tmpdir(), 'vdocmd-open', stem + '-' + hash);
}

// Copies local images the document references (relative paths) next to the
// page, so figures still show when the page lives in the temp folder.
function copyLocalImages(docPath, outDir) {
  const src = readFileSync(docPath, 'utf8');
  const dir = dirname(resolve(docPath));
  const refs = new Set();
  for (const m of src.matchAll(/!\[[^\]]*\]\(\s*<?([^)\s>]+)>?/g)) refs.add(m[1]);
  for (const m of src.matchAll(/<img\b[^>]*\bsrc=["']([^"']+)["']/gi)) refs.add(m[1]);
  for (let ref of refs) {
    if (/^[a-z][a-z0-9+.-]*:/i.test(ref) || ref.startsWith('//') || ref.startsWith('/') || ref.startsWith('\\')) continue;
    try { ref = decodeURIComponent(ref); } catch { /* keep as written */ }
    const from = resolve(dir, ref);
    if (!from.startsWith(dir + sep) || !existsSync(from) || !statSync(from).isFile()) continue;
    const to = resolve(outDir, ref);
    mkdirSync(dirname(to), { recursive: true });
    copyFileSync(from, to);
  }
}

const WATCH_HEAD = '<meta http-equiv="refresh" content="2">';

export async function renderToTemp(docPath, { watch: watching = false, fonts = [] } = {}) {
  const outDir = outputDirFor(docPath);
  mkdirSync(outDir, { recursive: true });
  const html = await buildDocumentPage(docPath, { head: watching ? WATCH_HEAD : '', local: true, fonts });
  // same safe name as the Windows and Unix launchers: letters, digits, _ . -
  const out = join(outDir, (basename(docPath).replace(/\.[^.]+$/, '').replace(/[^\w.-]+/g, '_') || 'document') + '.html');
  writeFileSync(out, html);
  copyLocalImages(docPath, outDir);
  return out;
}

export async function openDocument(docPath, { browser = null, watch: watching = false, launchBrowser = true, log = console.log, fonts = [] } = {}) {
  let out = await renderToTemp(docPath, { watch: watching, fonts });
  if (launchBrowser) await launch(out, browser);
  log(out);
  if (!watching) return out;
  log('watching ' + docPath + ' (the page reloads every 2 seconds; press Ctrl+C to stop)');
  let timer = null;
  const rerender = () => {
    clearTimeout(timer);
    timer = setTimeout(async () => {
      try {
        out = await renderToTemp(docPath, { watch: true });
      } catch (e) {
        // Editors often save by replacing the file; a half-written read is retried on the next change.
        process.stderr.write('vdocmd: ' + e.message + '\n');
      }
    }, 150);
  };
  watch(dirname(resolve(docPath)), (_event, name) => {
    if (!name || name === basename(docPath) || /\.theme\.json$/i.test(name)) rerender();
  });
  await new Promise(() => {});
  return out;
}
