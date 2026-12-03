/* MoodSync X AI service worker — makes the site installable + opens offline. */
const CACHE = 'moodsync-pwa-v2';

const CORE = [
  '/',
  '/index.html',
  '/manifest.json',
  '/favicon.svg',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
  '/icons/maskable-512.png',
  '/icons/apple-touch-icon.png',
];

/* Paths that are safe to serve cache-first (static, fingerprinted or rarely changing). */
const CACHE_FIRST_PREFIXES = ['/icons/', '/face-models/', '/assets/'];
const CACHE_FIRST_FILES = ['/favicon.svg', '/manifest.json'];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE).then((cache) => cache.addAll(CORE)).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);

  /* Never cache API / uploads / audio range streams — always live network. */
  if (url.pathname.startsWith('/api/') || url.pathname.startsWith('/uploads/')) return;
  if (request.headers.has('range')) return;

  /* Page navigations: network first, fall back to the cached app shell offline. */
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((response) => {
          const copy = response.clone();
          caches.open(CACHE).then((cache) => cache.put('/index.html', copy));
          return response;
        })
        .catch(() => caches.match('/index.html'))
    );
    return;
  }

  /* Static assets: cache first, refresh in the background. */
  const isStatic =
    url.origin === self.location.origin &&
    (CACHE_FIRST_FILES.includes(url.pathname) ||
      CACHE_FIRST_PREFIXES.some((p) => url.pathname.startsWith(p)));

  if (isStatic) {
    event.respondWith(
      caches.match(request).then((cached) => {
        const refresh = fetch(request)
          .then((response) => {
            if (response.ok) {
              const copy = response.clone();
              caches.open(CACHE).then((cache) => cache.put(request, copy));
            }
            return response;
          })
          .catch(() => cached);
        return cached || refresh;
      })
    );
  }
  /* Everything else (dev modules, fonts, posters, streams) goes straight to network. */
});
