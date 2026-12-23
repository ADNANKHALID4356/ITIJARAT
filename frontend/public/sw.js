/**
 * International Tijarat service worker
 *
 * Strategy (deliberately conservative - correctness over cleverness):
 *  - /api/*            never intercepted. The backend sets per-route
 *                      Cache-Control (private/no-store for user data, short
 *                      public caching for catalogue data) and purges
 *                      Cloudflare when admins edit content. A SW cache here
 *                      would serve stale prices/stock and could leak one
 *                      user's cart or orders to the next user of a browser.
 *  - /assets/*         hashed + immutable build files: cache-first.
 *  - images/uploads    stale-while-revalidate (instant repeat views; uploads
 *                      get unique file names so they never go stale).
 *  - page navigations  network-first; the cached app shell is used only when
 *                      the network fails (offline). It is never used just
 *                      because the network is slow: after a deploy the
 *                      cached shell points at the previous build, which is
 *                      how visitors ended up on an old version of the site.
 *
 * Bump VERSION (and SW_VERSION in src/main.jsx) to force every client to drop
 * all old caches. The registration URL carries the version, so a stale copy of
 * an older sw.js in a CDN or browser cache can never be installed again.
 */

const VERSION = 'v5';
const ASSET_CACHE = `it-assets-${VERSION}`;
const MEDIA_CACHE = `it-media-${VERSION}`;
const PAGE_CACHE = `it-pages-${VERSION}`;
const CURRENT_CACHES = [ASSET_CACHE, MEDIA_CACHE, PAGE_CACHE];

const MAX_ASSET_ENTRIES = 150;
const MAX_MEDIA_ENTRIES = 250;
const APP_SHELL = '/';

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(PAGE_CACHE)
      .then((cache) => cache.add(new Request(APP_SHELL, { cache: 'reload' })))
      .catch(() => { /* offline install - shell is cached on first navigation */ })
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((names) => Promise.all(
        names.filter((n) => !CURRENT_CACHES.includes(n)).map((n) => caches.delete(n))
      ))
      .then(() => self.clients.claim())
  );
});

// Keep caches bounded so the browser never evicts the whole origin.
async function trimCache(cacheName, maxEntries) {
  const cache = await caches.open(cacheName);
  const keys = await cache.keys();
  if (keys.length > maxEntries) {
    await Promise.all(keys.slice(0, keys.length - maxEntries).map((k) => cache.delete(k)));
  }
}

const isCacheable = (response) => response && response.status === 200 && response.type === 'basic';

async function cacheFirst(request) {
  const cache = await caches.open(ASSET_CACHE);
  const cached = await cache.match(request);
  if (cached) return cached;

  const response = await fetch(request);
  if (isCacheable(response)) {
    cache.put(request, response.clone()).then(() => trimCache(ASSET_CACHE, MAX_ASSET_ENTRIES));
  }
  return response;
}

async function staleWhileRevalidate(request, event) {
  const cache = await caches.open(MEDIA_CACHE);
  const cached = await cache.match(request);

  const network = fetch(request)
    .then((response) => {
      if (isCacheable(response)) {
        cache.put(request, response.clone()).then(() => trimCache(MEDIA_CACHE, MAX_MEDIA_ENTRIES));
      }
      return response;
    })
    .catch(() => cached || Response.error());

  if (cached) {
    event.waitUntil(network.catch(() => {}));
    return cached;
  }
  return network;
}

async function networkFirstPage(request) {
  const cache = await caches.open(PAGE_CACHE);
  try {
    const response = await fetch(request);
    if (isCacheable(response)) cache.put(APP_SHELL, response.clone());
    return response;
  } catch {
    // Offline: the last shell we saw is better than the browser's error page.
    return (await cache.match(APP_SHELL)) || Response.error();
  }
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return; // analytics, fonts, CDNs
  if (url.pathname.startsWith('/api/')) return;     // see header comment

  if (request.mode === 'navigate') {
    event.respondWith(networkFirstPage(request));
    return;
  }

  if (url.pathname.startsWith('/assets/')) {
    event.respondWith(cacheFirst(request));
    return;
  }

  if (url.pathname.startsWith('/uploads/') || /\.(png|jpe?g|webp|avif|gif|svg|ico)$/i.test(url.pathname)) {
    event.respondWith(staleWhileRevalidate(request, event));
  }
  // Everything else: default browser behaviour.
});

self.addEventListener('message', (event) => {
  if (event.data?.type === 'SKIP_WAITING') self.skipWaiting();
  if (event.data?.type === 'CLEAR_CACHE') {
    event.waitUntil(caches.keys().then((names) => Promise.all(names.map((n) => caches.delete(n)))));
  }
});
