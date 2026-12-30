// Scope cache names so installing a second copy under another folder is safe.
const prefix = 'turbo-saw-gyro:' + self.registration.scope + ':';
const cacheName = prefix + '92f5c45fb4c25969';
// Pages redirects index.html to the directory. A redirected response cannot
// satisfy a browser navigation intercepted by the service worker.
const indexUrl = new URL('index.html', self.registration.scope).href;
const assets = ['./', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png']
  .map(name => new URL(name, self.registration.scope).href);

self.addEventListener('install', event => {
  event.waitUntil(caches.open(cacheName).then(cache =>
    cache.addAll(assets.map(url => new Request(url, { cache: 'reload' })))
  ).then(() => self.skipWaiting()));
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    const staleKeys = keys.filter(key => key.startsWith(prefix) && key !== cacheName);
    await Promise.all(staleKeys.map(key => caches.delete(key)));
    await self.clients.claim();
    // Force-refresh open tabs that were served stale HTML by a previous Service Worker version
    if (staleKeys.length > 0) {
      const clients = await self.clients.matchAll({ type: 'window', includeUncontrolled: false });
      await Promise.all(clients.map(client => {
        try {
          return client.navigate ? client.navigate(client.url) : null;
        } catch (_) {
          return null;
        }
      }));
    }
  })());
});

self.addEventListener('fetch', event => {
  if (event.request.method !== 'GET') return;
  const url = new URL(event.request.url);
  url.search = '';
  const key = url.href === indexUrl ? assets[0] : url.href;
  if (!assets.includes(key)) return;

  // Network-first for HTML entry so online visits always load the latest release immediately,
  // with seamless offline cache fallback when disconnected.
  if (key === assets[0] || event.request.mode === 'navigate') {
    event.respondWith((async () => {
      const cache = await caches.open(cacheName);
      try {
        const fresh = await fetch(new Request(key, { cache: 'no-cache' }));
        if (fresh && fresh.ok) {
          await cache.put(key, fresh.clone());
          return fresh;
        }
      } catch (_) {}
      const cached = await cache.match(key);
      return cached || fetch(event.request);
    })());
    return;
  }

  event.respondWith(caches.open(cacheName).then(cache => cache.match(key))
    .then(hit => hit || fetch(event.request)));
});
