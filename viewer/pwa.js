// vdocmd web app (PWA) support for the hosted viewer.
//
// - Registers the site's service worker (offline use) on hosted http(s) pages.
// - Receives files opened by double-click through the installed web app
//   (File Handling API: window.launchQueue gives FileSystemFileHandle objects).
// - Opens files with showOpenFilePicker when the browser has it, so the page
//   keeps a handle and can re-read the file when it changes on disk.
// - Shows a small, dismissible "Install vdocmd" hint when the browser offers
//   installation (beforeinstallprompt).
//
// Everything stays in the browser: a file is read with handle.getFile() and
// rendered by the existing pipeline. Nothing is uploaded. A file opened this
// way is a user-opened document like a dropped file, so it never brings
// extension code with it (local extensions only ever come from a launcher page).

export const LS_INSTALL_DISMISSED = 'vdocmd:install-hint-dismissed';
export const POLL_MS = 1000;
const DOC_RE = /\.(vdocmd|md|markdown|txt)$/i;

export function isHostedPage(doc = document, loc = window.location) {
  return /^https?:$/.test(loc.protocol) && !!doc.querySelector('link[rel="manifest"]');
}

export function isStandalone(win = window) {
  try {
    return !!(win.matchMedia && (win.matchMedia('(display-mode: standalone)').matches || win.matchMedia('(display-mode: window-controls-overlay)').matches)) || win.navigator.standalone === true;
  } catch {
    return false;
  }
}

// Relative references to images or theme files next to the document. The
// hosted page cannot read the folder a local file is in, so those won't load.
export function siblingReferences(src) {
  const text = String(src || '');
  const out = new Set();
  const local = (u) => {
    u = String(u || '').trim().replace(/^<|>$/g, '');
    if (!u || /^(?:[a-z][a-z0-9+.-]*:|\/\/|#)/i.test(u)) return false;
    return true;
  };
  for (const m of text.matchAll(/!\[[^\]]*\]\(\s*(<[^>]*>|[^\s)]+)/g)) if (local(m[1])) out.add(m[1]);
  for (const m of text.matchAll(/<img\b[^>]*\bsrc\s*=\s*["']?([^\s"'>]+)/gi)) if (local(m[1])) out.add(m[1]);
  for (const m of text.matchAll(/^\s*theme\s*:\s*["']?(\.\.?\/[^\s"']+)/gim)) out.add(m[1]);
  return [...out];
}

// Watches one FileSystemFileHandle and calls onChange(file) when its
// lastModified changes. Polls only while the page is visible.
export function createWatcher({ onChange, onError = () => {}, interval = POLL_MS, doc = document, win = window }) {
  let handle = null;
  let lastModified = null;
  let timer = null;
  let busy = false;
  async function check() {
    if (!handle || busy || doc.visibilityState === 'hidden') return;
    busy = true;
    try {
      const file = await handle.getFile();
      if (lastModified !== null && file.lastModified !== lastModified) {
        lastModified = file.lastModified;
        await onChange(file, handle);
      } else {
        lastModified = file.lastModified;
      }
    } catch (e) {
      onError(e, handle);
    } finally {
      busy = false;
    }
  }
  function stop() {
    if (timer !== null) win.clearInterval(timer);
    timer = null;
  }
  function start() {
    stop();
    if (handle) timer = win.setInterval(check, interval);
  }
  doc.addEventListener('visibilitychange', () => { if (doc.visibilityState === 'visible') check(); });
  return {
    async watch(h, file) {
      handle = h || null;
      lastModified = file ? file.lastModified : null;
      if (handle && lastModified === null) {
        try { lastModified = (await handle.getFile()).lastModified; } catch { /* checked later */ }
      }
      start();
    },
    stop() { handle = null; stop(); },
    check,
    get handle() { return handle; },
  };
}

// Opens a handle: reads the file and hands it to showFile(file, handle, name).
export async function openHandle(handle, showFile) {
  if (!handle || handle.kind === 'directory') return false;
  const file = await handle.getFile();
  await showFile(file, handle, file.name || handle.name || '');
  return true;
}

// launchQueue consumer: the last launched file wins.
export async function handleLaunch(launchParams, showFile) {
  const files = launchParams && launchParams.files ? Array.from(launchParams.files) : [];
  if (!files.length) return false;
  return openHandle(files[files.length - 1], showFile);
}

export function initPwa({ showFile, lsGet, lsSet, doc = document, win = window }) {
  if (!isHostedPage(doc, win.location)) return null;

  // offline: the service worker lives at the site root next to the manifest
  if ('serviceWorker' in win.navigator) {
    const link = doc.querySelector('link[rel="manifest"]');
    let swUrl = 'sw.js';
    try {
      const manifestUrl = new URL(link.getAttribute('href'), win.location.href);
      // The opt-in file app lives in /app/; the service worker stays at the site root.
      swUrl = /\/app\/manifest\.webmanifest$/.test(manifestUrl.pathname)
        ? new URL('../sw.js', manifestUrl).href
        : new URL('sw.js', manifestUrl).href;
    } catch { /* relative */ }
    win.addEventListener('load', () => { win.navigator.serviceWorker.register(swUrl).catch(() => {}); });
  }

  const watcher = createWatcher({
    doc, win,
    onChange: async (file, handle) => {
      const y = win.scrollY;
      await showFile(file, handle, file.name, { reload: true });
      win.scrollTo(0, y);
      win.requestAnimationFrame(() => win.scrollTo(0, y));
    },
    onError: () => {
      watcher.stop();
      showNotice('Live reload stopped: this file can no longer be read (it may have been moved, deleted, or access was removed).');
    },
  });

  function showNotice(text) {
    const msg = doc.getElementById('vd-message');
    if (!msg) return;
    msg.textContent = text;
    msg.hidden = false;
  }

  // called by main.js after a local file was shown
  async function opened(file, handle, opts = {}) {
    if (opts.reload) return;
    if (handle) await watcher.watch(handle, file);
    else watcher.stop();
  }

  // Remember that the web app is installed, so the install hint never comes
  // back. Switching the installed app to open in browser tabs can make the
  // browser offer installation again, and then the hint would reappear.
  function markInstalled() {
    lsSet(LS_INSTALL_DISMISSED, '1');
    const h = doc.getElementById('vd-install-hint');
    if (h) h.hidden = true;
  }

  // double-click / "Open with" through the installed web app. A launched file
  // means the app is installed, even when it opens in a browser tab.
  if (win.launchQueue && typeof win.launchQueue.setConsumer === 'function') {
    win.launchQueue.setConsumer((params) => {
      if (params && params.files && params.files.length) markInstalled();
      return handleLaunch(params, async (file, handle) => {
        await showFile(file, handle, file.name, { launched: true });
      }).catch(() => showNotice('Could not read the file that was opened.'));
    });
  }

  // Open button: keep a handle when the browser supports it
  const openBtn = doc.getElementById('vd-open');
  const picker = typeof win.showOpenFilePicker === 'function';
  if (openBtn && picker) {
    openBtn.addEventListener('click', async (e) => {
      e.stopImmediatePropagation();
      try {
        const [h] = await win.showOpenFilePicker({
          multiple: false,
          types: [{ description: 'vdoc Markdown document', accept: { 'text/plain': ['.vdocmd', '.md', '.markdown', '.txt'] } }],
        });
        if (h) await openHandle(h, showFile);
      } catch (err) {
        if (err && err.name === 'AbortError') return;
        const input = doc.getElementById('vd-file');
        if (input) input.click();
      }
    }, true);
  }

  // drag and drop: remember the handle (asked for during the event); main.js
  // picks it up once it has rendered the dropped file (takeDropHandle).
  let dropped = null;
  win.addEventListener('drop', (e) => {
    dropped = null;
    const items = e.dataTransfer && e.dataTransfer.items ? Array.from(e.dataTransfer.items) : [];
    const item = items.find((i) => i.kind === 'file');
    if (!item || typeof item.getAsFileSystemHandle !== 'function') return;
    try { dropped = Promise.resolve(item.getAsFileSystemHandle()).catch(() => null); } catch { dropped = null; }
  });
  async function takeDropHandle(name) {
    const p = dropped;
    dropped = null;
    if (!p) return null;
    const h = await p;
    return h && h.kind === 'file' && h.name === name ? h : null;
  }

  // Optional file-app install page: the prompt runs only when the reader clicks Install.
  const appInstall = doc.getElementById('vd-app-install');
  let appPrompt = null;
  if (appInstall) {
    const status = doc.getElementById('vd-app-install-status');
    win.addEventListener('beforeinstallprompt', (e) => {
      e.preventDefault();
      appPrompt = e;
      if (status) status.textContent = 'This browser can install the app from the button below.';
    });
    appInstall.addEventListener('click', async () => {
      if (!appPrompt) {
        if (status) status.textContent = 'This browser did not offer an install button. Use the browser menu: Install app, or Apps > Install this site as an app.';
        return;
      }
      try { appPrompt.prompt(); await appPrompt.userChoice; } catch { /* dismissed */ }
      appPrompt = null;
    });
  }

  // install hint
  let deferred = null;
  const hint = doc.getElementById('vd-install-hint');
  win.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferred = e;
    if (!hint || appInstall || isStandalone(win) || lsGet(LS_INSTALL_DISMISSED)) return;
    hint.hidden = false;
  });
  win.addEventListener('appinstalled', () => { deferred = null; markInstalled(); });
  if (hint) {
    const installBtn = hint.querySelector('[data-vd-install]');
    const closeBtn = hint.querySelector('[data-vd-install-dismiss]');
    if (installBtn) installBtn.addEventListener('click', async () => {
      if (!deferred) return;
      hint.hidden = true;
      try { deferred.prompt(); await deferred.userChoice; } catch { /* dismissed */ }
      deferred = null;
    });
    if (closeBtn) closeBtn.addEventListener('click', () => {
      hint.hidden = true;
      lsSet(LS_INSTALL_DISMISSED, '1');
    });
  }

  return { opened, watcher, takeDropHandle };
}
