// Service Worker v10: caches M2B Viewdwg obfuscated bundles, bundled SHX/BigFont, icons + LibreDWG WASM for 100% offline mobile use.
const CACHE_NAME = 'm2b-viewdwg-v10';
const CORE_ASSETS = [
  './',
  './index.html',
  './styles.css',
  './manifest.webmanifest',
  './dist/app.bundle.js',
  './dist/worker.bundle.js',
  './lib/dist/libredwg-web.js',
  './lib/wasm/libredwg-web.js',
  './lib/wasm/libredwg-web.wasm',
  './assets/icon-180.png?v=8',
  './assets/icon-192.png?v=8',
  './assets/icon-512.png?v=8',
  './assets/icon-512-maskable.png?v=8',
  './fonts/roman.shx',
  './fonts/romans.shx',
  './fonts/vns.shx',
  './fonts/simplex.shx',
  './fonts/txt.shx',
  './fonts/vnsimli.shx',
  './fonts/vnsimple.shx',
  './fonts/vnromans.shx',
  './fonts/vntxt.shx',
  './fonts/vni-roma.shx',
  './fonts/abcroman.shx',
  './fonts/art-unicode.shx',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => cache.addAll(CORE_ASSETS))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return;

  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req)
        .then((res) => {
          const clone = res.clone();
          caches.open(CACHE_NAME).then((c) => c.put('./index.html', clone));
          return res;
        })
        .catch(() => caches.match('./index.html'))
    );
    return;
  }

  event.respondWith(
    caches.match(req).then((cached) => {
      if (cached) return cached;
      return fetch(req).then((res) => {
        if (res.ok) {
          const clone = res.clone();
          caches.open(CACHE_NAME).then((c) => c.put(req, clone));
        }
        return res;
      });
    })
  );
});
