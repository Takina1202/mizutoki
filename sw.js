/* MIZUTOKI service worker — offline-first, versioned cache.
   Records live in IndexedDB/localStorage and are never touched by updates. */
const CACHE = 'mizutoki-v1.4.0';
const ASSETS = [
  './', './index.html', './manifest.webmanifest',
  './css/style.css',
  './js/core.js', './js/fish.js', './js/aquarium.js', './js/audio.js', './js/app.js',
  './icons/favicon-16x16.png', './icons/favicon-32x32.png',
  './icons/apple-touch-icon.png', './icons/icon-192.png', './icons/icon-512.png',
  './icons/maskable-icon-512.png'
];
self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(ASSETS)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  e.respondWith(
    caches.match(e.request, { ignoreSearch: true }).then((cached) => {
      const network = fetch(e.request).then((res) => {
        if (res.ok && new URL(e.request.url).origin === location.origin) {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(e.request, copy));
        }
        return res;
      }).catch(() => cached);
      // Cache-first for instant offline start; network refreshes in background.
      return cached || network;
    })
  );
});
