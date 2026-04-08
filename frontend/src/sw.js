// src/sw.js — Service Worker kaynağı (vite-plugin-pwa tarafından işlenir)
import { precacheAndRoute, cleanupOutdatedCaches } from 'workbox-precaching';

// Workbox pre-cache manifest (vite-plugin-pwa tarafından enjekte edilir)
precacheAndRoute(self.__WB_MANIFEST);
cleanupOutdatedCaches();

// Yeni SW hemen devreye girsin — bekleme durumunda kalmaz
self.skipWaiting();

// Aktivasyon sonrası mevcut sekmeleri de yeni SW'ye bağla
self.addEventListener('activate', (event) => {
  event.waitUntil(clients.claim());
});

// ─── Web Push Bildirimleri ────────────────────────────────────────────────────

self.addEventListener('push', (event) => {
  let data = {};
  try {
    data = event.data?.json() ?? {};
  } catch {
    data = { title: 'Yeni mesaj', body: event.data?.text() ?? '' };
  }

  const title = data.title || 'Yeni mesaj';
  const options = {
    body: data.body || '',
    icon: '/favicon-48x48.png',
    badge: '/favicon-48x48.png',
    tag: data.tag || `msg-${Date.now()}`,
    renotify: true,
    silent: false,
    vibrate: [200, 100, 200],
    data: { url: data.url || '/' },
  };

  event.waitUntil(
    self.registration.showNotification(title, options)
  );
});

// Bildirime tıklandığında uygulamayı ön plana getir
self.addEventListener('notificationclick', (event) => {
  event.notification.close();

  event.waitUntil(
    clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
      const target = event.notification.data?.url || '/';
      // Zaten açık bir sekme varsa focus yap
      for (const client of list) {
        if (client.url.includes(self.location.origin) && 'focus' in client) {
          return client.focus();
        }
      }
      // Yoksa yeni sekme aç
      if (clients.openWindow) {
        return clients.openWindow(target);
      }
    })
  );
});
