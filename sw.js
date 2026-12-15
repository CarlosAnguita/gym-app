// Service worker opcional: deja la app disponible sin conexión.
// Navegación / HTML: red primero (así el móvil recibe cada versión nueva al abrir) y caché si no hay conexión.
// Resto de archivos: caché primero y actualiza en segundo plano.
const CACHE = 'entreno-v6';
const FILES = ['./', './index.html', './manifest.json', './icon-192.png', './icon-512.png', './icon.svg', './apple-touch-icon.png'];
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  const isDoc = e.request.mode === 'navigate' || (e.request.headers.get('accept') || '').includes('text/html');
  if (isDoc) {
    e.respondWith(fetch(e.request, { cache: 'no-cache' }).then(res => { if (res && res.ok) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)); } return res; }).catch(() => caches.match(e.request).then(h => h || caches.match('./index.html'))));
    return;
  }
  e.respondWith(caches.match(e.request).then(hit => {
    const net = fetch(e.request).then(res => { if (res && res.ok) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)); } return res; }).catch(() => hit);
    return hit || net;
  }));
});
