// Service Worker for CrisisNet Push Notifications

const CACHE_VERSION = 'v1';
const API_CACHE = `crisisnet-api-${CACHE_VERSION}`;
const TILE_CACHE = `crisisnet-tiles-${CACHE_VERSION}`;

function isTileRequest(url) {
  return (
    url.hostname.includes('basemaps.cartocdn.com') ||
    url.hostname.includes('tile.openstreetmap.org')
  );
}

function isAlertsRequest(url) {
  return url.pathname.endsWith('/api/alerts');
}

self.addEventListener('install', (event) => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(clients.claim());
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);

  if (isAlertsRequest(url)) {
    event.respondWith((async () => {
      const cache = await caches.open(API_CACHE);
      try {
        const networkResponse = await fetch(request);
        if (networkResponse && networkResponse.ok) {
          cache.put(request, networkResponse.clone());
        }
        return networkResponse;
      } catch (err) {
        const cached = await cache.match(request);
        if (cached) return cached;
        throw err;
      }
    })());
    return;
  }

  if (isTileRequest(url)) {
    event.respondWith((async () => {
      const cache = await caches.open(TILE_CACHE);
      const cached = await cache.match(request);
      if (cached) return cached;
      const response = await fetch(request);
      if (response && response.ok) {
        cache.put(request, response.clone());
      }
      return response;
    })());
  }
});

self.addEventListener('push', function (event) {
  if (!event.data) return;

  let data = {};
  try {
    data = event.data.json();
  } catch (e) {
    data = { title: 'CrisisNet Alert', body: event.data.text() };
  }

  const severity = data.severity || 'advisory';
  const iconMap = {
    critical: '/icons/icon-critical.png',
    warning: '/icons/icon-warning.png',
    advisory: '/icons/icon-advisory.png',
  };

  event.waitUntil(
    self.registration.showNotification(data.title || 'CrisisNet Alert', {
      body: data.body || 'A new disaster alert has been issued.',
      icon: iconMap[severity] || '/favicon.ico',
      badge: '/favicon.ico',
      vibrate: [200, 100, 200, 100, 200],
      tag: data.id || 'disaster-alert',
      renotify: true,
      requireInteraction: severity === 'critical',
      data: { url: data.url || '/' },
      actions: [
        { action: 'view', title: '👁 View Alert' },
        { action: 'dismiss', title: 'Dismiss' },
      ],
    })
  );
});

self.addEventListener('notificationclick', function (event) {
  event.notification.close();
  if (event.action === 'dismiss') return;

  const urlToOpen = event.notification.data?.url || '/';

  event.waitUntil(
    clients.matchAll({ type: 'window', includeUncontrolled: true }).then((windowClients) => {
      for (const client of windowClients) {
        if (client.url.includes(self.location.origin) && 'focus' in client) {
          client.navigate(urlToOpen);
          return client.focus();
        }
      }
      if (clients.openWindow) {
        return clients.openWindow(urlToOpen);
      }
    })
  );
});
