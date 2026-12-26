/* Vectra Driver-first PWA Service Worker (MVP-PWA-01).
 * Security invariant: NEVER cache /api/*, /uploads/*, non-GET requests,
 * or requests carrying Authorization headers. Purge all caches on logout. */

const SHELL_CACHE = 'vectra-driver-shell-v2';
const STATIC_ASSETS = [
  '/manifest.webmanifest',
  '/pwa-icon-192.png',
  '/pwa-icon-512.png',
  '/brand/vectra-wordmark.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(SHELL_CACHE)
      .then((cache) => cache.addAll(STATIC_ASSETS))
      .catch(() => undefined)
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key !== SHELL_CACHE)
            .map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('message', (event) => {
  const data = event.data;
  if (!data || typeof data !== 'object') return;
  if (data.type === 'SKIP_WAITING') {
    self.skipWaiting();
    return;
  }
  if (data.type === 'VECTRA_CLEAR_CACHE') {
    event.waitUntil(
      caches
        .keys()
        .then((keys) => Promise.all(keys.map((key) => caches.delete(key))))
        .catch(() => undefined),
    );
  }
});

function isCacheableStaticPath(pathname) {
  return (
    pathname.startsWith('/_next/static/') ||
    pathname === '/manifest.webmanifest' ||
    pathname === '/pwa-icon-192.png' ||
    pathname === '/pwa-icon-512.png' ||
    pathname.startsWith('/brand/')
  );
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (request.headers.has('authorization')) return;
  if (url.pathname.startsWith('/api/') || url.pathname.startsWith('/uploads/')) return;

  if (isCacheableStaticPath(url.pathname)) {
    event.respondWith(
      caches.open(SHELL_CACHE).then(async (cache) => {
        const cached = await cache.match(request);
        const networkPromise = fetch(request)
          .then((response) => {
            if (response && response.ok && response.type === 'basic') {
              cache.put(request, response.clone()).catch(() => undefined);
            }
            return response;
          })
          .catch(() => undefined);
        // Prefer fresh network assets for unhashed dev bundles, while keeping offline cache fallback.
        if (url.pathname.startsWith('/_next/static/')) {
          return (await networkPromise) || cached || Response.error();
        }
        return cached || (await networkPromise) || Response.error();
      }),
    );
    return;
  }

  if (request.mode === 'navigate' && (url.pathname === '/driver' || /\/w\/[^/]+\/driver$/.test(url.pathname))) {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response && response.ok && response.type === 'basic') {
            const copy = response.clone();
            caches.open(SHELL_CACHE).then((cache) => cache.put(request, copy)).catch(() => undefined);
          }
          return response;
        })
        .catch(async () => {
          const cached = await caches.match(request);
          if (cached) return cached;
          return new Response(
            '<!doctype html><html lang="sl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Vectra Voznik — Brez povezave</title><style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#0E1726;color:#F5F6F8;font-family:system-ui,-apple-system,sans-serif;padding:24px;text-align:center}.card{max-width:360px;background:#172030;border:1px solid #252D3C;border-radius:16px;padding:24px}h1{font-size:18px;margin:0 0 8px}p{font-size:14px;color:#A3A7AF;line-height:1.5;margin:0 0 16px}button{min-height:48px;width:100%;border:0;border-radius:10px;background:#FD8358;color:#0E1726;font-weight:700;font-size:14px;cursor:pointer}</style></head><body><div class="card"><h1>Trenutno ste brez povezave</h1><p>Stran še ni shranjena v predpomnilniku naprave. Preverite signal in poskusite znova.</p><button onclick="location.reload()">Poskusi ponovno</button></div></body></html>',
            { status: 503, headers: { 'Content-Type': 'text/html; charset=utf-8' } },
          );
        }),
    );
  }
});
