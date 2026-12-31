// Service worker: shell offline + caché 3D estable y cache-first estricto.
// Navegación / HTML: red primero (el móvil recibe cada versión nueva al abrir) y caché si no hay conexión.
// Assets del shell: caché primero y actualiza en segundo plano.
// Assets 3D (/data/...): si están en caché se devuelven sin red ni reescritura.
// La precarga 3D no ocurre al activar: la app pide solo la sesión activa (o «descargar todos»).
const SHELL = 'entreno-v11';
const CACHE_3D = 'entreno-3d-v1';
const FILES = ['./', './index.html', './manifest.json', './icon-192.png', './icon-512.png', './icon.svg', './apple-touch-icon.png',
  './js/exercise-map.js', './js/warmup.js', './js/viewer3d.js', './js/precache3d.js', './js/precache-3d.json',
  './vendor/exercise-player.js',
  './licenses/talktofit-3d-exercises-LICENSE.txt', './licenses/gym3d-LICENSE.txt'];

const pending3d = new Map();

function sameOrigin(request) {
  try { return new URL(request.url).origin === self.location.origin; }
  catch (e) { return false; }
}

function is3d(request) {
  try { return new URL(request.url).pathname.indexOf('/data/') !== -1; }
  catch (e) { return false; }
}

function putSafe(cacheName, request, response) {
  return caches.open(cacheName).then(c => c.put(request, response)).catch(() => {});
}

async function migrate3d(oldKeys) {
  const dest = await caches.open(CACHE_3D);
  for (const name of oldKeys) {
    if (name === SHELL || name === CACHE_3D) continue;
    const src = await caches.open(name);
    const reqs = await src.keys();
    for (const req of reqs) {
      if (!is3d(req)) continue;
      if (await dest.match(req)) continue;
      const res = await src.match(req);
      if (res) {
        try { await dest.put(req, res); } catch (e) {}
      }
    }
  }
}

async function cacheFirst3d(request) {
  const cache = await caches.open(CACHE_3D);
  const hit = await cache.match(request);
  if (hit) return hit;
  const key = request.url;
  let pending = pending3d.get(key);
  if (!pending) {
    pending = fetch(request).then(async res => {
      if (res && res.ok) {
        try { await cache.put(request, res.clone()); } catch (e) {}
      }
      return res;
    }).finally(() => pending3d.delete(key));
    pending3d.set(key, pending);
  }
  const res = await pending;
  return res.clone();
}

self.addEventListener('install', e => {
  e.waitUntil(caches.open(SHELL).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil((async () => {
    const keys = await caches.keys();
    await migrate3d(keys);
    await Promise.all(keys.filter(k => k !== SHELL && k !== CACHE_3D).map(k => caches.delete(k)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  if (!sameOrigin(e.request)) return;

  if (is3d(e.request)) {
    e.respondWith(cacheFirst3d(e.request));
    return;
  }

  const isDoc = e.request.mode === 'navigate' || (e.request.headers.get('accept') || '').includes('text/html');
  if (isDoc) {
    const network = fetch(e.request, { cache: 'no-cache' });
    e.waitUntil(network.then(res => {
      if (res && res.ok) return putSafe(SHELL, e.request, res.clone());
    }).catch(() => {}));
    e.respondWith(network.catch(() => caches.match(e.request).then(h => h || caches.match('./index.html'))));
    return;
  }

  e.respondWith(caches.match(e.request).then(hit => {
    const net = fetch(e.request).then(res => {
      if (res && res.ok) {
        const copy = res.clone();
        e.waitUntil(putSafe(SHELL, e.request, copy));
      }
      return res;
    }).catch(() => hit);
    return hit || net;
  }));
});
