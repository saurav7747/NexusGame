/* ═══════════════════════════════════════════════════
   NEXUSSAURAV — service-worker.js
   Cache-first strategy | Offline support
   Version: bump CACHE_NAME to force refresh
═══════════════════════════════════════════════════ */

const CACHE_NAME    = 'nexussaurav-v1.0.0';
const RUNTIME_CACHE = 'nexussaurav-runtime-v1';

// Core files to pre-cache on install
const PRECACHE_URLS = [
  './index.html',
  './style.css',
  './script.js',
  './manifest.json',
  './icons/icon-72.png',
  './icons/icon-96.png',
  './icons/icon-128.png',
  './icons/icon-144.png',
  './icons/icon-152.png',
  './icons/icon-192.png',
  './icons/icon-384.png',
  './icons/icon-512.png'
];

// External resources to cache when fetched (fonts, Firebase SDK)
const RUNTIME_ORIGINS = [
  'https://fonts.googleapis.com',
  'https://fonts.gstatic.com',
  'https://www.gstatic.com'
];

// ── INSTALL: Pre-cache all core assets ──────────────
self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then(cache => {
        console.log('[SW] Pre-caching app shell...');
        return cache.addAll(PRECACHE_URLS);
      })
      .then(() => {
        console.log('[SW] Install complete');
        return self.skipWaiting(); // Activate immediately
      })
      .catch(err => console.warn('[SW] Pre-cache failed (some files may be missing):', err))
  );
});

// ── ACTIVATE: Clean up old caches ───────────────────
self.addEventListener('activate', event => {
  const validCaches = [CACHE_NAME, RUNTIME_CACHE];
  event.waitUntil(
    caches.keys().then(cacheNames => {
      return Promise.all(
        cacheNames
          .filter(name => !validCaches.includes(name))
          .map(name => {
            console.log('[SW] Deleting old cache:', name);
            return caches.delete(name);
          })
      );
    }).then(() => {
      console.log('[SW] Activated — claiming clients');
      return self.clients.claim();
    })
  );
});

// ── FETCH: Cache-first with network fallback ─────────
self.addEventListener('fetch', event => {
  const { request } = event;
  const url = new URL(request.url);

  // Skip non-GET and non-http(s) requests
  if (request.method !== 'GET') return;
  if (!['http:', 'https:'].includes(url.protocol)) return;

  // Skip Firebase Realtime Database / Auth API calls (always need network)
  if (
    url.hostname.includes('firebasedatabase.app') ||
    url.hostname.includes('firebaseio.com') ||
    url.hostname.includes('identitytoolkit') ||
    url.hostname.includes('googleapis.com') && url.pathname.includes('/identitytoolkit')
  ) {
    event.respondWith(fetch(request).catch(() => new Response('', { status: 503 })));
    return;
  }

  // Runtime caching for fonts and Firebase SDK
  const isRuntimeOrigin = RUNTIME_ORIGINS.some(o => request.url.startsWith(o));
  if (isRuntimeOrigin) {
    event.respondWith(runtimeCacheFirst(request));
    return;
  }

  // Core app files: Cache-first
  event.respondWith(appCacheFirst(request));
});

// Cache-first for app shell
async function appCacheFirst(request) {
  const cached = await caches.match(request);
  if (cached) return cached;

  try {
    const response = await fetch(request);
    if (response && response.status === 200) {
      const cache = await caches.open(CACHE_NAME);
      cache.put(request, response.clone());
    }
    return response;
  } catch (_) {
    // Offline fallback
    const fallback = await caches.match('./index.html');
    return fallback || new Response('Offline — please check your connection', {
      status: 503,
      headers: { 'Content-Type': 'text/plain' }
    });
  }
}

// Stale-while-revalidate for runtime (fonts, CDN)
async function runtimeCacheFirst(request) {
  const cached = await caches.match(request);
  const fetchPromise = fetch(request).then(response => {
    if (response && response.status === 200) {
      caches.open(RUNTIME_CACHE).then(cache => cache.put(request, response.clone()));
    }
    return response;
  }).catch(() => null);

  return cached || fetchPromise || new Response('', { status: 503 });
}

// ── MESSAGE: Force update from app ──────────────────
self.addEventListener('message', event => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
  if (event.data && event.data.type === 'GET_VERSION') {
    event.ports[0].postMessage({ version: CACHE_NAME });
  }
});
