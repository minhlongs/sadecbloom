const CACHE_NAME = 'sadecbloom-shell-v2';
const SHELL_ASSETS = ['/', '/manifest.webmanifest'];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(SHELL_ASSETS)).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((k) => k.startsWith('sadecbloom-shell-') && k !== CACHE_NAME)
            .map((k) => caches.delete(k))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);
  if (
    url.origin !== self.location.origin ||
    url.pathname.startsWith('/api/') ||
    url.pathname.startsWith('/cdn-cgi/')
  ) {
    return; // Never cache authenticated API, Cloudflare Access, or cross-origin responses
  }
  event.respondWith(
    fetch(event.request)
      .then((res) => {
        const isSameOriginResponse =
          Boolean(res.url) && new URL(res.url).origin === self.location.origin;
        if (
          event.request.method === 'GET' &&
          res.ok &&
          !res.redirected &&
          isSameOriginResponse
        ) {
          const clone = res.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(event.request, clone));
        }
        return res;
      })
      .catch(() =>
        caches.match(event.request).then((cached) => {
          if (cached) {
            return cached;
          }
          if (event.request.mode === 'navigate') {
            return caches.match('/');
          }
          return Response.error();
        })
      )
  );
});
