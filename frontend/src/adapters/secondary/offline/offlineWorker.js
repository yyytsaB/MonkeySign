/* global self, caches, fetch, URL, Response */
// MonkeySign offline worker. The handson-offline Vite plugin (vite.config.ts) writes it into production builds as /sw.js,
// filling in BUILD and FILES; main.tsx registers it. It only ever keeps the site's own public files: nothing personal.
const BUILD = 'HANDSON_BUILD';
const FILES = ['HANDSON_FILES']; // the app shell (page, JS, CSS) and the reference media
const MARK = 'HANDSON_OFFLINE_MARK'; // offlineMark.ts: tells the app a page came from the cache
const CACHE = `handson-${BUILD}`; // one cache per build, so a new build never mixes with an old one

// Install: download this build's files. No skipWaiting: a new build waits until every tab of the old one is closed,
// so an open tab never loses the files it was built with.
self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(FILES)));
});

// Activate: delete the older builds' caches, and take over pages opened before the first install.
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((key) => key.startsWith('handson-') && key !== CACHE).map((key) => caches.delete(key))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET' || new URL(request.url).origin !== self.location.origin) return;
  // Pages: network first, so a new deploy shows on the next visit with internet; offline, the cached page, marked so
  // the app says it is offline even when the browser still believes it is online (e.g. a VPN or WSL adapter is up).
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request).catch(() =>
        caches
          .match('/', { cacheName: CACHE, ignoreVary: true })
          .then((page) => page.text())
          .then((html) => new Response(html.replace('<head>', `<head><meta name="${MARK}">`), { headers: { 'Content-Type': 'text/html' } })),
      ),
    );
    return;
  }
  // Files: cache first, matched by address only (a server's Vary header must not hide a cached copy). Anything not
  // cached yet (the hand tracker, used only with the camera) is kept once it downloads.
  event.respondWith(
    caches.match(request, { cacheName: CACHE, ignoreVary: true }).then(
      (cached) =>
        cached ??
        fetch(request).then((response) => {
          // A video's partial (range) response cannot be cached; the whole file already is, from the install.
          if (response.status === 200) {
            const copy = response.clone();
            caches.open(CACHE).then((cache) => cache.put(request, copy));
          }
          return response;
        }),
    ),
  );
});
