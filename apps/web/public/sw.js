const CACHE_NAME = 'vito-iptv-shell-r09';
const SHELL_ASSETS = ['./', './index.html', './manifest.webmanifest'];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(SHELL_ASSETS.map((url) => new Request(url, { cache: 'reload' })))).then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k.startsWith('vito-iptv-shell-') && k !== CACHE_NAME).map((k) => caches.delete(k))),
    ).then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);
  // Streams permanecem na origem autorizada. O SW não deve interceptar nem tentar
  // servir via cache manifests, segmentos, addons ou outros recursos de outra origem.
  if (url.origin !== self.location.origin) return;
  // Nunca fazer cache de playlists, segmentos ou vídeos diretos no app.
  if (/\.(m3u8|ts|mp4|webm)$/i.test(url.pathname)) return;
  if (event.request.method !== 'GET') return;

  event.respondWith(
    fetch(event.request).catch(() => caches.match(event.request)),
  );
});
