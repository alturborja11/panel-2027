// Guarda solo la entrada de la app y las fuentes. Los datos personales nunca pasan por aquí.
const C = 'panel-v1', F = ['./', 'config.js', 'app.js', 'manifest.webmanifest', 'icon-180.png', 'icon-192.png'];
self.addEventListener('install', e => e.waitUntil(caches.open(C).then(c => c.addAll(F)).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x != C).map(x => caches.delete(x)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url), own = u.origin == location.origin, font = /^fonts\.(googleapis|gstatic)\.com$/.test(u.hostname);
  if (e.request.method != 'GET' || !(own || font)) return;
  const req = e.request.mode == 'navigate' ? './' : e.request;
  const net = () => fetch(e.request).then(r => { if (r.ok) { const k = r.clone(); caches.open(C).then(c => c.put(req, k)); } return r; });
  e.respondWith(font ? caches.match(req).then(r => r || net()) : net().catch(() => caches.match(req)));
});
