const CACHE_NAME = 'voxtruth-shell-v3';
const SHARED_CACHE_NAME = 'voxtruth-shared-v1';
const SHARED_AUDIO_KEY = '/__shared_audio__';
const STATIC_ASSETS = [
  '/',
  '/manifest.webmanifest',
  '/logo.webp',
  '/badge-96.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(STATIC_ASSETS)).catch(() => {}),
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((key) => key !== CACHE_NAME && key !== SHARED_CACHE_NAME)
          .map((key) => caches.delete(key)),
      ),
    ),
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);

  // Android Web Share Target API: receive audio shared from WhatsApp
  if (request.method === 'POST' && url.pathname === '/share-target') {
    event.respondWith(
      (async () => {
        try {
          const formData = await request.formData();
          const audioFile = formData.get('audio');
          if (audioFile && typeof audioFile !== 'string') {
            const cache = await caches.open(SHARED_CACHE_NAME);
            const headers = new Headers({
              'Content-Type': audioFile.type || 'audio/ogg',
              'X-Shared-Filename': encodeURIComponent(audioFile.name || 'audio-whatsapp.ogg'),
            });
            await cache.put(SHARED_AUDIO_KEY, new Response(audioFile, { headers }));
            return Response.redirect('/?shared=1', 303);
          }
        } catch {
          // fall through to safe redirect
        }
        return Response.redirect('/', 303);
      })(),
    );
    return;
  }

  if (request.method !== 'GET') return;

  // CRITICAL SECURITY: NEVER cache API responses or user-specific data!
  if (url.pathname.startsWith('/api/')) {
    event.respondWith(fetch(request, { cache: 'no-store' }));
    return;
  }

  // Network-first for HTML navigation so updates land immediately
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request).catch(() => caches.match('/')),
    );
    return;
  }

  // Cache-first for static assets only
  if (url.origin === self.location.origin) {
    event.respondWith(
      caches.match(request).then((cached) => {
        if (cached) return cached;
        return fetch(request).then((response) => {
          if (
            response.ok &&
            (url.pathname.startsWith('/assets/') ||
              url.pathname.endsWith('.webp') ||
              url.pathname.endsWith('.png'))
          ) {
            const clone = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(request, clone));
          }
          return response;
        });
      }),
    );
  }
});

// Web Push periodic reminders
self.addEventListener('push', (event) => {
  let data = {
    title: 'VoxTruth',
    body: 'Recebeu algum áudio suspeito hoje? Abra o app para analisar.',
    url: '/',
    tag: 'voxtruth-reminder',
  };

  if (event.data) {
    try {
      const parsed = event.data.json();
      data = { ...data, ...parsed };
    } catch {
      data.body = event.data.text() || data.body;
    }
  }

  event.waitUntil(
    self.registration.showNotification(data.title, {
      body: data.body,
      icon: '/logo.webp',
      badge: '/badge-96.png',
      tag: data.tag,
      renotify: false,
      vibrate: [120, 60, 120],
      data: { url: data.url || '/' },
    }),
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const targetUrl = event.notification?.data?.url || '/';

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clients) => {
      for (const client of clients) {
        if (client.url.includes(self.location.origin) && 'focus' in client) {
          return client.focus();
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }
    }),
  );
});
