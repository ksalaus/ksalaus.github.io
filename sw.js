// Offline support: cache the app shell so Spotter opens in a gym with no signal.
const CACHE = 'spotter-v2';
const FILES = ['./', './index.html', './styles.css', './manifest.webmanifest', './js/app.js', './js/player.js', './js/store.js',
  './js/engine.js', './js/ui.js', './js/exercises.js', './js/content.js', './js/cloud.js', './js/config.js', './js/mates.js', './icons/icon-192.png', './icons/apple-touch-icon.png'];
self.addEventListener('install', (e) => { e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES))); self.skipWaiting(); });
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))));
  self.clients.claim();
});
// Network first (so updates arrive), falling back to the cache when offline.
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(fetch(e.request).then((r) => { const copy = r.clone(); caches.open(CACHE).then((c) => c.put(e.request, copy)); return r; })
    .catch(() => caches.match(e.request).then((r) => r || caches.match('./index.html'))));
});
