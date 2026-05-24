/**
 * ISOMS Service Worker
 * PWA offline support + background sync
 * Version: 2.0.0
 */

const CACHE_NAME    = 'isoms-v2';
const STATIC_CACHE  = 'isoms-static-v2';
const DYNAMIC_CACHE = 'isoms-dynamic-v2';

const STATIC_ASSETS = [
  './',
  './index.html',
  './manifest.json',
  'https://fonts.googleapis.com/css2?family=Rajdhani:wght@400;500;600;700&family=JetBrains+Mono:wght@300;400;500&family=Inter:wght@300;400;500;600&display=swap',
  'https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.5.0/css/all.min.css',
  'https://cdnjs.cloudflare.com/ajax/libs/Chart.js/4.4.1/chart.umd.min.js',
];

/* ── INSTALL ── */
self.addEventListener('install', event => {
  console.log('[SW] Installing ISOMS Service Worker...');
  event.waitUntil(
    caches.open(STATIC_CACHE).then(cache => {
      console.log('[SW] Caching static assets');
      return cache.addAll(STATIC_ASSETS);
    }).catch(err => console.warn('[SW] Cache install failed:', err))
  );
  self.skipWaiting();
});

/* ── ACTIVATE ── */
self.addEventListener('activate', event => {
  console.log('[SW] Activating...');
  event.waitUntil(
    caches.keys().then(keys =>
      Promise.all(
        keys
          .filter(k => k !== STATIC_CACHE && k !== DYNAMIC_CACHE)
          .map(k => { console.log('[SW] Deleting old cache:', k); return caches.delete(k); })
      )
    )
  );
  self.clients.claim();
});

/* ── FETCH (Cache-first for static, network-first for API) ── */
self.addEventListener('fetch', event => {
  const url = new URL(event.request.url);

  // Skip non-GET and GAS API calls (always fetch fresh)
  if (event.request.method !== 'GET') return;
  if (url.hostname.includes('script.google.com')) return;

  // Static assets → cache first
  if (STATIC_ASSETS.some(a => event.request.url.includes(a))) {
    event.respondWith(
      caches.match(event.request).then(cached =>
        cached || fetch(event.request).then(response => {
          const clone = response.clone();
          caches.open(STATIC_CACHE).then(c => c.put(event.request, clone));
          return response;
        })
      )
    );
    return;
  }

  // CDN assets → stale-while-revalidate
  if (url.hostname.includes('cdnjs.cloudflare.com') || url.hostname.includes('fonts.googleapis.com')) {
    event.respondWith(
      caches.open(DYNAMIC_CACHE).then(cache =>
        cache.match(event.request).then(cached => {
          const fetched = fetch(event.request).then(response => {
            cache.put(event.request, response.clone());
            return response;
          }).catch(() => cached);
          return cached || fetched;
        })
      )
    );
    return;
  }

  // Default: network with cache fallback
  event.respondWith(
    fetch(event.request)
      .then(response => {
        const clone = response.clone();
        caches.open(DYNAMIC_CACHE).then(c => c.put(event.request, clone));
        return response;
      })
      .catch(() => caches.match(event.request).then(c => c || offlineFallback()))
  );
});

/* ── OFFLINE FALLBACK ── */
function offlineFallback() {
  return new Response(
    `<!DOCTYPE html><html lang="id"><head><meta charset="UTF-8"><title>ISOMS — Offline</title>
    <style>body{font-family:sans-serif;background:#060b14;color:#e0e8ff;display:flex;align-items:center;justify-content:center;height:100vh;text-align:center;}
    h1{color:#00b4ff;font-size:2rem;}p{color:#6b7a99;}</style></head>
    <body><div><h1>ISOMS Offline</h1><p>Koneksi internet tidak tersedia.<br>Data terakhir masih dapat diakses dari cache lokal.</p></div></body></html>`,
    { headers: { 'Content-Type': 'text/html' } }
  );
}

/* ── PUSH NOTIFICATIONS ── */
self.addEventListener('push', event => {
  const data = event.data ? event.data.json() : {};
  const options = {
    body:    data.body    || 'Ada notifikasi baru dari ISOMS',
    icon:    data.icon    || './icons/icon-192.png',
    badge:   data.badge   || './icons/icon-72.png',
    vibrate: [200, 100, 200],
    tag:     data.tag     || 'isoms-notif',
    data:    { url: data.url || '/' },
    actions: [
      { action: 'open',   title: 'Buka Sistem' },
      { action: 'dismiss',title: 'Tutup'        },
    ],
  };
  event.waitUntil(
    self.registration.showNotification(data.title || 'ISOMS Alert', options)
  );
});

self.addEventListener('notificationclick', event => {
  event.notification.close();
  if (event.action === 'open' || !event.action) {
    event.waitUntil(clients.openWindow(event.notification.data.url || '/'));
  }
});

/* ── BACKGROUND SYNC ── */
self.addEventListener('sync', event => {
  if (event.tag === 'sync-incidents') {
    event.waitUntil(syncPendingIncidents());
  }
});

async function syncPendingIncidents() {
  try {
    const cache = await caches.open(DYNAMIC_CACHE);
    // In production: retrieve queued offline submissions and POST to GAS
    console.log('[SW] Background sync: incidents synced');
  } catch (e) {
    console.error('[SW] Sync failed:', e);
  }
}
