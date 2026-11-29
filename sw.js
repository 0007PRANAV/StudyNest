// StudyNest service worker: the app opens offline. Network first so you always get the newest version when online.
const CACHE = 'studynest-v2';
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(['/', '/manifest.webmanifest', '/icon-192.png'])).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin || u.pathname.startsWith('/api/')) return;   // never cache the AI
  e.respondWith(fetch(e.request).then(r => { if (r.ok) { const cp = r.clone(); caches.open(CACHE).then(c => c.put(e.request, cp)); } return r; })
    .catch(() => caches.match(e.request).then(m => m || caches.match('/'))));
});

// Web Push: alerts arrive even when the app is closed. The payload is display-only;
// tapping the notification opens StudyNest on the same origin (never a foreign URL).
self.addEventListener('push', e => {
  let data = {};
  try { data = e.data ? e.data.json() : {}; } catch (err) { data = { body: e.data ? e.data.text() : '' }; }
  const title = String(data.title || 'StudyNest').slice(0, 120);
  const body = String(data.body || data.message || 'You have a new StudyNest alert.').slice(0, 500);
  let url = '/';
  try {
    const candidate = new URL(String(data.url || '/'), location.origin);
    if (candidate.origin === location.origin) url = candidate.pathname + candidate.search + candidate.hash;
  } catch (err) {}
  e.waitUntil(self.registration.showNotification(title, {
    body, icon: '/icon-192.png', badge: '/icon-192.png', tag: 'studynest-alert',
    data: { url }, timestamp: Date.now()
  }));
});

self.addEventListener('notificationclick', e => {
  e.notification.close();
  const target = new URL((e.notification.data && e.notification.data.url) || '/', location.origin);
  if (target.origin !== location.origin) target.pathname = '/';
  const href = target.pathname + target.search + target.hash;
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(list => {
    for (const client of list) {
      if (new URL(client.url).origin === location.origin && 'focus' in client) {
        try { client.navigate(href); } catch (err) {}
        return client.focus();
      }
    }
    return self.clients.openWindow(href);
  }));
});
