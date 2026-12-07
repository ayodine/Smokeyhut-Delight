const CACHE_VERSION = '__SW_CACHE_VERSION__';
const PRECACHE_URLS = [
  '/manifest.webmanifest',
  '/favicon.svg',
  '/icons/icon-180.png',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
  '/icons/icon-512-maskable.png',
  '/HERO.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_VERSION)
      .then((cache) => cache.addAll(PRECACHE_URLS).catch(() => {}))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE_VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('message', (event) => {
  if (event.data?.type === 'SKIP_WAITING') {
    self.skipWaiting();
  } else if (event.data?.type === 'PURGE_CACHE') {
    event.waitUntil(
      caches.keys().then((keys) => Promise.all(keys.map((k) => caches.delete(k))))
    );
  }
});

function isHtmlResponse(response) {
  const ct = (response?.headers?.get('content-type') || '').toLowerCase();
  return ct.includes('text/html');
}

function shouldBypassCache(url, request) {
  if (request.method !== 'GET') return true;
  if (!url.protocol.startsWith('http')) return true;
  // Never intercept SW script, version metadata, API functions, Supabase API, Paystack, or analytics
  if (
    url.pathname === '/version.json' ||
    url.pathname === '/sw.js' ||
    url.pathname.startsWith('/api/') ||
    url.pathname.includes('/rest/v1/') ||
    url.pathname.includes('/auth/v1/') ||
    url.pathname.includes('/functions/v1/') ||
    url.pathname.includes('/realtime/') ||
    url.hostname.includes('paystack') ||
    url.hostname.includes('googletagmanager') ||
    url.hostname.includes('facebook')
  ) {
    return true;
  }
  return false;
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (shouldBypassCache(url, request)) return;

  // 1. Navigation requests (HTML): strict network-first so fresh bundle hashes always load
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(new Request(request.url, { cache: 'no-store', credentials: 'same-origin' }))
        .then((response) => {
          if (
            response &&
            response.ok &&
            isHtmlResponse(response) &&
            url.origin === self.location.origin
          ) {
            const clone = response.clone();
            caches.open(CACHE_VERSION).then((c) => c.put('/', clone)).catch(() => {});
          }
          return response;
        })
        .catch(() => caches.match('/'))
    );
    return;
  }

  // 2. Content-hashed Vite JS/CSS bundles: cache-first with strict non-HTML MIME guard
  if (url.origin === self.location.origin && url.pathname.startsWith('/assets/')) {
    event.respondWith(
      caches.open(CACHE_VERSION).then(async (cache) => {
        const cached = await cache.match(request);
        if (cached && !isHtmlResponse(cached)) return cached;
        if (cached) {
          await cache.delete(request).catch(() => {});
        }
        const networkResponse = await fetch(request);
        if (!networkResponse || !networkResponse.ok || isHtmlResponse(networkResponse)) {
          cache.delete('/').catch(() => {});
          if (networkResponse && isHtmlResponse(networkResponse)) {
            return new Response('Stale asset', {
              status: 404,
              headers: {
                'content-type': 'text/plain; charset=utf-8',
                'cache-control': 'no-store',
              },
            });
          }
          return networkResponse;
        }
        cache.put(request, networkResponse.clone()).catch(() => {});
        return networkResponse;
      })
    );
    return;
  }

  // 3. Unhashed local assets (/figma-home/*, /icons/*, fonts, stylesheets): network-first
  if (
    url.origin === self.location.origin &&
    ['image', 'style', 'script', 'font'].includes(request.destination)
  ) {
    event.respondWith(
      caches.open(CACHE_VERSION).then(async (cache) => {
        try {
          const networkResponse = await fetch(request, { cache: 'no-cache' });
          if (networkResponse && networkResponse.ok && !isHtmlResponse(networkResponse)) {
            cache.put(request, networkResponse.clone()).catch(() => {});
          }
          return networkResponse;
        } catch {
          const fallback = await cache.match(request);
          if (fallback && isHtmlResponse(fallback)) {
            await cache.delete(request).catch(() => {});
            return undefined;
          }
          return fallback;
        }
      })
    );
    return;
  }

  // 4. Remote Supabase storage product images: stale-while-revalidate
  if (
    url.pathname.includes('/storage/v1/object/public/product-images/') &&
    ['image', 'style', 'script', 'font'].includes(request.destination)
  ) {
    event.respondWith(
      caches.open(CACHE_VERSION).then(async (cache) => {
        const cached = await cache.match(request);
        const fetchPromise = fetch(request)
          .then((networkResponse) => {
            if (networkResponse && networkResponse.ok) {
              cache.put(request, networkResponse.clone()).catch(() => {});
            }
            return networkResponse;
          })
          .catch(() => cached);
        return cached || fetchPromise;
      })
    );
  }
});

// ── Real-Time Web Push Notifications ────────────────────────────────────────
self.addEventListener('push', (event) => {
  let payload = {};
  if (event.data) {
    try {
      payload = event.data.json();
    } catch {
      payload = { body: event.data.text() };
    }
  }

  const title = payload.title || 'Smokeyhut Delight';
  const orderId = payload.orderId || null;
  const targetUrl = payload.url || (orderId ? `/orders/${encodeURIComponent(orderId)}` : '/');

  const options = {
    body: payload.body || 'You have a new update from Smokeyhut Delight.',
    icon: payload.icon || '/icons/icon-192.png',
    badge: payload.badge || '/icons/icon-192.png',
    tag: payload.tag || (orderId ? `order-${orderId}` : 'smokeyhut-alert'),
    renotify: true,
    vibrate: [150, 75, 150],
    data: {
      url: targetUrl,
      orderId,
    },
  };

  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const rawUrl = event.notification?.data?.url || '/';
  const targetUrl = new URL(rawUrl, self.location.origin).href;

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((windowClients) => {
      for (const client of windowClients) {
        if (client.url.startsWith(self.location.origin) && 'focus' in client) {
          if ('navigate' in client) {
            return client.navigate(targetUrl)
              .then((navigated) => (navigated || client).focus())
              .catch(() => (self.clients.openWindow ? self.clients.openWindow(targetUrl) : undefined));
          }
          return client.focus();
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }
      return undefined;
    })
  );
});
