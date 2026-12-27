// Service worker opcional: deja la app disponible sin conexión.
// Navegación / HTML: red primero (así el móvil recibe cada versión nueva al abrir) y caché si no hay conexión.
// Resto de archivos: caché primero y actualiza en segundo plano.
// Los modelos 3D no bloquean la instalación: se precargan en segundo plano tras activar.
const CACHE = 'entreno-v9';
const FILES = ['./', './index.html', './manifest.json', './icon-192.png', './icon-512.png', './icon.svg', './apple-touch-icon.png',
  './js/exercise-map.js', './js/warmup.js', './js/viewer3d.js', './js/precache-3d.json',
  './vendor/exercise-player.js',
  './licenses/talktofit-3d-exercises-LICENSE.txt', './licenses/gym3d-LICENSE.txt'];

function precache3d() {
  return fetch('./js/precache-3d.json').then(r => r.ok ? r.json() : []).then(list => {
    if (!list.length) return;
    return caches.open(CACHE).then(c => Promise.all(list.map(url => c.match(url).then(hit => hit || fetch(url).then(res => { if (res && res.ok) return c.put(url, res); }).catch(() => {})))));
  }).catch(() => {});
}

self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()).then(() => { precache3d(); }));
});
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
