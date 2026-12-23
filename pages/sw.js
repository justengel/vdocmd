// vdocmd service worker for the hosted site (offline use). Generated into
// dist/sw.js by scripts/build-viewer.js, which fills in the version and the
// precache list. It only ever caches the site's own static files. Documents a
// person opens (dropped, picked, launched or ?src=) are never requested through
// it and never cached: only GET requests for the known asset paths below are
// handled, everything else goes straight to the network untouched.
'use strict';

const VERSION = '__VDOCMD_SW_VERSION__';
const PREFIX = 'vdocmd-site-';
const CACHE = PREFIX + VERSION;
const PRECACHE = __VDOCMD_SW_PRECACHE__;
// Mermaid is large and loaded lazily: cached the first time a page asks for it.
const LAZY = __VDOCMD_SW_LAZY__;

const scopePath = new URL(self.registration.scope).pathname;
function assetKey(url) {
  // path relative to the scope, without query or hash
  let p = url.pathname;
  if (!p.startsWith(scopePath)) return null;
  p = p.slice(scopePath.length);
  if (p === '' ) return 'index.html';
  if (p === 'app' || p === 'app/') return 'app/index.html';
  return p;
}
function isHtml(key) {
  return key === 'index.html' || /\.html$/.test(key);
}

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(PRECACHE.map((p) => new Request(p, { cache: 'reload' })))).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => k.startsWith(PREFIX) && k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  let url;
  try { url = new URL(req.url); } catch { return; }
  if (url.origin !== self.location.origin) return;
  const key = assetKey(url);
  if (key === null) return;
  const lazy = LAZY.includes(key);
  if (!PRECACHE.includes(key) && !lazy) return; // not a site asset (e.g. a .vdocmd document): untouched

  if (req.mode === 'navigate' || isHtml(key)) {
    // network-first for pages, so updates show up right away; cache when offline
    event.respondWith(fetch(req).then((res) => {
      if (res && res.ok && res.type === 'basic' && !url.search) {
        const copy = res.clone();
        caches.open(CACHE).then((c) => c.put(key, copy)).catch(() => {});
      }
      return res;
    }).catch(() => caches.open(CACHE).then((c) => c.match(key)).then((hit) => hit || Response.error())));
    return;
  }
  // cache-first for the static assets of this build (the cache name changes every build)
  event.respondWith(caches.open(CACHE).then((c) => c.match(key).then((hit) => hit || fetch(req).then((res) => {
    if (res && res.ok && res.type === 'basic') {
      const copy = res.clone();
      c.put(key, copy).catch(() => {});
    }
    return res;
  }))));
});
