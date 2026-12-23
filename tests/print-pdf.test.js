// Headless Chromium print-to-PDF: printable samples keep their page counts,
// and a wide/tall Mermaid diagram stays inside the printed page.
import { describe, it, expect, beforeAll } from 'vitest';
import { spawn, spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, readFileSync, existsSync, mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createServer } from 'node:net';
import { renderToTemp } from '../src/open-node.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const printables = join(root, 'docs/samples/printables');

function findChrome() {
  const named = ['google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser', 'chrome'];
  for (const n of named) {
    const r = spawnSync(n, ['--version'], { encoding: 'utf8' });
    if (r.status === 0) return n;
  }
  for (const p of ['/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium', '/usr/bin/chromium-browser']) {
    if (existsSync(p)) return p;
  }
  return null;
}

const CHROME = findChrome();

function pdfInfo(buf) {
  const s = buf.toString('latin1');
  const pages = [...s.matchAll(/\/Type\s*\/Page(?!s)\b/g)].length;
  const box = /\/MediaBox\s*\[\s*([\d.]+)\s+([\d.]+)\s+([\d.]+)\s+([\d.]+)\s*\]/.exec(s);
  const width = box ? Number(box[3]) - Number(box[1]) : 0;
  const height = box ? Number(box[4]) - Number(box[2]) : 0;
  return { pages, width, height };
}

function printPdf(htmlPath, pdfPath) {
  if (existsSync(pdfPath)) writeFileSync(pdfPath, '');
  const dir = mkdtempSync(join(tmpdir(), 'vdocmd-print-chrome-'));
  const chrome = spawn(CHROME, [
    '--headless=new',
    '--disable-gpu',
    '--no-sandbox',
    '--disable-dev-shm-usage',
    '--no-first-run',
    `--user-data-dir=${dir}`,
    '--no-pdf-header-footer',
    `--print-to-pdf=${pdfPath}`,
    pathToFileURL(htmlPath).href,
  ], { stdio: 'ignore' });
  const started = Date.now();
  let last = -1;
  let stable = 0;
  while (Date.now() - started < 25000) {
    if (existsSync(pdfPath)) {
      const size = readFileSync(pdfPath).length;
      if (size > 1000 && size === last) {
        stable++;
        if (stable >= 3) break;
      } else stable = 0;
      last = size;
    }
    const pause = Date.now();
    while (Date.now() - pause < 250) { /* wait for chrome to finish writing */ }
  }
  try { chrome.kill('SIGKILL'); } catch { /* already gone */ }
  if (!existsSync(pdfPath) || readFileSync(pdfPath).length < 1000) {
    throw new Error('chrome print-to-pdf did not write ' + pdfPath);
  }
  return pdfInfo(readFileSync(pdfPath));
}

function freePort() {
  return new Promise((resolve, reject) => {
    const s = createServer();
    s.listen(0, '127.0.0.1', () => {
      const { port } = s.address();
      s.close((err) => (err ? reject(err) : resolve(port)));
    });
    s.on('error', reject);
  });
}

async function waitJson(url, tries = 100) {
  for (let i = 0; i < tries; i++) {
    try {
      const r = await fetch(url);
      if (r.ok) return await r.json();
    } catch { /* chrome is still starting */ }
    await new Promise((r) => setTimeout(r, 150));
  }
  throw new Error('chrome debugging endpoint did not start');
}

async function withChromePage(htmlPath, fn, opts = {}) {
  const waitForMermaid = opts.waitForMermaid !== false;
  const port = await freePort();
  const dir = mkdtempSync(join(tmpdir(), 'vdocmd-chrome-'));
  const chrome = spawn(CHROME, [
    '--headless=new',
    '--disable-gpu',
    '--no-sandbox',
    '--disable-dev-shm-usage',
    '--no-first-run',
    `--remote-debugging-port=${port}`,
    `--user-data-dir=${dir}`,
    'about:blank',
  ], { stdio: 'ignore' });
  try {
    const version = await waitJson(`http://127.0.0.1:${port}/json/version`);
    const wsUrl = version.webSocketDebuggerUrl;
    const ws = new WebSocket(wsUrl);
    await new Promise((ok, bad) => { ws.addEventListener('open', ok); ws.addEventListener('error', bad); });
    let next = 0;
    const pending = new Map();
    ws.addEventListener('message', (ev) => {
      const msg = JSON.parse(String(ev.data));
      if (msg.id && pending.has(msg.id)) {
        const { ok, bad } = pending.get(msg.id);
        pending.delete(msg.id);
        if (msg.error) bad(new Error(msg.error.message));
        else ok(msg.result);
      }
    });
    const send = (method, params = {}, sessionId) => new Promise((ok, bad) => {
      const id = ++next;
      pending.set(id, { ok, bad });
      ws.send(JSON.stringify({ id, method, params, sessionId }));
    });
    const { targetId } = await send('Target.createTarget', { url: pathToFileURL(htmlPath).href });
    const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
    await send('Page.enable', {}, sessionId);
    await send('Runtime.enable', {}, sessionId);
    const started = Date.now();
    while (Date.now() - started < 20000) {
      const ready = await send('Runtime.evaluate', { expression: 'document.documentElement.getAttribute("data-vd-ready")', returnByValue: true }, sessionId);
      const svg = await send('Runtime.evaluate', { expression: '!!document.querySelector(".vd-mermaid svg, .vd-mermaid-svg svg")', returnByValue: true }, sessionId);
      if (ready.result.value === 'true' && (!waitForMermaid || svg.result.value)) break;
      await new Promise((r) => setTimeout(r, 200));
    }
    const result = await fn({ send, sessionId });
    ws.close();
    return result;
  } finally {
    chrome.kill('SIGKILL');
  }
}

describe.skipIf(!CHROME)('headless Chromium print-to-PDF', () => {
  const out = mkdtempSync(join(tmpdir(), 'vdocmd-print-'));
  const pages = {};

  beforeAll(async () => {
    mkdirSync(out, { recursive: true });
    for (const name of ['chore-chart', 'weekly-schedule', 'sea-otters', 'road-trip']) {
      const html = await renderToTemp(join(printables, name + '.vdocmd'));
      pages[name] = printPdf(html, join(out, name + '.pdf'));
    }
  }, 180000);

  it('keeps a clear gap between consecutive boxes in every printable sample', async () => {
    for (const name of ['chore-chart', 'weekly-schedule', 'sea-otters', 'road-trip']) {
      const html = await renderToTemp(join(printables, name + '.vdocmd'));
      const measured = await withChromePage(html, async ({ send, sessionId }) => {
        const gaps = {};
        for (const media of ['screen', 'print']) {
          await send('Emulation.setEmulatedMedia', { media }, sessionId);
          const r = await send('Runtime.evaluate', {
            expression: `(() => {
              const doc = document.querySelector('.vd-doc');
              const boxes = [...doc.children].filter((el) => {
                if (el.classList.contains('vd-pagebreak')) return false;
                const s = getComputedStyle(el);
                return s.display !== 'none' && el.getBoundingClientRect().height > 0;
              });
              const out = [];
              for (let i = 0; i < boxes.length - 1; i++) {
                const a = boxes[i].getBoundingClientRect();
                const b = boxes[i + 1].getBoundingClientRect();
                const boxed = (el) => el.matches('table, .vd-block, .vd-callout, .vd-cards, .vd-section, .vd-figure');
                if (!boxed(boxes[i]) && !boxed(boxes[i + 1])) continue;
                out.push({ a: boxes[i].className || boxes[i].tagName, b: boxes[i + 1].className || boxes[i + 1].tagName, gap: b.top - a.bottom });
              }
              return out;
            })()`,
            returnByValue: true,
          }, sessionId);
          gaps[media] = r.result.value;
        }
        return gaps;
      }, { waitForMermaid: false });
      for (const media of ['screen', 'print']) {
        expect(measured[media].length, name + ' ' + media).toBeGreaterThan(0);
        for (const g of measured[media]) {
          expect(g.gap, `${name} ${media}: ${g.a} -> ${g.b}`).toBeGreaterThanOrEqual(12);
        }
      }
    }
  }, 120000);

  it('prints the chore chart as 1 portrait US Letter page', () => {
    expect(pages['chore-chart'].pages).toBe(1);
    expect(pages['chore-chart'].width).toBeGreaterThan(600);
    expect(pages['chore-chart'].width).toBeLessThan(630);
    expect(pages['chore-chart'].height).toBeGreaterThan(780);
  });
  it('prints the weekly schedule as 1 landscape US Letter page', () => {
    expect(pages['weekly-schedule'].pages).toBe(1);
    expect(pages['weekly-schedule'].width).toBeGreaterThan(780);
    expect(pages['weekly-schedule'].height).toBeGreaterThan(600);
    expect(pages['weekly-schedule'].height).toBeLessThan(630);
  });
  it('prints the sea otter sheet as 1 portrait US Letter page', () => {
    expect(pages['sea-otters'].pages).toBe(1);
    expect(pages['sea-otters'].width).toBeLessThan(630);
  });
  it('prints the road trip checklist as 2 portrait US Letter pages', () => {
    expect(pages['road-trip'].pages).toBe(2);
    expect(pages['road-trip'].width).toBeLessThan(630);
  });

  it('keeps dark theme colors when printing by default, and Ink-saver switches to light', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'vdocmd-dark-print-'));
    const src = join(dir, 'dark-print.vdocmd');
    writeFileSync(src, '---\ntheme: dark\nprint:\n  theme: keep\n---\n\n# Night notes\n\nDark paper by default.\n');
    const html = await renderToTemp(src);
    const measured = await withChromePage(html, async ({ send, sessionId }) => {
      await send('Emulation.setEmulatedMedia', { media: 'print' }, sessionId);
      const read = async () => {
        const r = await send('Runtime.evaluate', {
          expression: `(() => {
            const bg = getComputedStyle(document.body).backgroundColor;
            const theme = document.documentElement.getAttribute('data-vd-print-theme');
            return { bg, theme };
          })()`,
          returnByValue: true,
        }, sessionId);
        return r.result.value;
      };
      const kept = await read();
      await send('Runtime.evaluate', {
        expression: `document.documentElement.setAttribute('data-vd-print-theme', 'light')`,
      }, sessionId);
      const saved = await read();
      return { kept, saved };
    }, { waitForMermaid: false });
    expect(measured.kept.theme).toBe('keep');
    const dark = measured.kept.bg.match(/\d+/g).map(Number);
    expect(dark[0] + dark[1] + dark[2]).toBeLessThan(120);
    const light = measured.saved.bg.match(/\d+/g).map(Number);
    expect(light[0] + light[1] + light[2]).toBeGreaterThan(700);
  }, 60000);

  it('keeps a wide and tall Mermaid diagram inside the printed page', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'vdocmd-mmd-'));
    const src = join(dir, 'wide-mermaid.vdocmd');
    writeFileSync(src, [
      '---',
      'print:',
      '  size: letter',
      '  orientation: portrait',
      '  margins: normal',
      '---',
      '',
      '# Wide diagram',
      '',
      '```mermaid',
      'flowchart LR',
      '  A[Start of a very wide printable flowchart] --> B[Second long step in the same row]',
      '  B --> C[Third long step still on the same row]',
      '  C --> D[Fourth long step that would overflow a page]',
      '  D --> E[Fifth long step far to the right]',
      '  E --> F[Sixth long step even farther right]',
      '```',
      '',
      '```mermaid',
      'flowchart TD',
      ...Array.from({ length: 18 }, (_, i) => `  N${i}[Tall step ${i + 1} with a long label] --> N${i + 1}[Tall step ${i + 2} with a long label]`),
      '```',
      '',
    ].join('\n'));
    const html = await renderToTemp(src);
    const measured = await withChromePage(html, async ({ send, sessionId }) => {
      await send('Emulation.setEmulatedMedia', { media: 'print' }, sessionId);
      const r = await send('Runtime.evaluate', {
        expression: `(() => {
          const page = document.querySelector('.vd-doc').getBoundingClientRect();
          const boxes = [...document.querySelectorAll('.vd-mermaid svg, .vd-mermaid-svg svg, .mermaid svg')].map((el) => {
            const b = el.getBoundingClientRect();
            return { width: b.width, height: b.height, right: b.right, left: b.left };
          });
          return { pageWidth: page.width, boxes };
        })()`,
        returnByValue: true,
      }, sessionId);
      return r.result.value;
    });
    expect(measured.boxes.length).toBeGreaterThanOrEqual(1);
    for (const b of measured.boxes) {
      expect(b.width).toBeLessThanOrEqual(measured.pageWidth + 1);
      expect(b.height).toBeLessThanOrEqual(9 * 96 + 2);
    }
    const pdf = printPdf(html, join(out, 'wide-mermaid.pdf'));
    expect(pdf.pages).toBeGreaterThanOrEqual(1);
    expect(pdf.width).toBeLessThan(630);
  }, 60000);
});
