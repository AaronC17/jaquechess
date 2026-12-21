// JaqueChess: build.py pone la versión. La raíz y los enlaces con parámetros comparten un solo HTML;
// la versión en inglés (en/) se guarda la primera vez que se abre. Las secciones (/ejercicios/,
// /en/puzzles/…) son la misma app con otra cabecera: se piden a la red y, sin conexión, se abre la
// copia guardada de su idioma (la app saca la vista de la dirección).
const SCOPE = new URL(self.registration.scope).pathname;
const PREFIX = SCOPE === '/' ? 'jaquechess-' : 'jaquechess:' + SCOPE + ':';
const VERSION = PREFIX + 'af5eafe96b90';
const MOTOR = PREFIX + 'motor';
const INDEX = SCOPE + 'index.html', INDEX_EN = SCOPE + 'en/index.html';
const SHELL = ['index.html', 'manifest.webmanifest', 'iconos/icono.svg', 'iconos/icono-192.png', 'iconos/icono-512.png', 'iconos/icono-maskable-512.png', 'iconos/apple-touch-icon.png'];

self.addEventListener('install', e => {
  const files = SHELL.map(name => new Request(new URL(name, self.registration.scope), { cache: 'no-cache' }));
  e.waitUntil(caches.open(VERSION).then(c => c.addAll(files)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => (k.startsWith(PREFIX) || (SCOPE === '/' && k.startsWith('casilla-'))) && k !== VERSION && k !== MOTOR).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});
// La página pregunta la versión al cambiar de service worker: si ya es la suya, no avisa de recargar.
self.addEventListener('message', e => { if (e.data === 'version' && e.ports[0]) e.ports[0].postMessage(VERSION); });

async function serve(e, store, key, navigation) {
  let cache, hit;
  try {
    cache = await caches.open(store);
    hit = await cache.match(key);
  } catch (_) { /* Si el almacenamiento no está disponible, queda la red. */ }
  if (hit && !navigation) return hit;

  // Revalidar al abrir la app permite ver una actualización en la primera recarga.
  // Con una copia local no esperamos indefinidamente a un servidor sin conexión.
  const controller = hit && new AbortController();
  const timer = controller && setTimeout(() => controller.abort(), 3000);
  try {
    const res = await fetch(e.request, navigation ? { cache: 'no-cache', signal: controller?.signal } : undefined);
    if (hit && res.status >= 500) return hit;
    const etag = res.headers.get('etag');
    const unchanged = hit && etag && hit.headers.get('etag') === etag;
    // Algunos alojamientos devuelven la página de inicio incluso si falta el motor.
    const html = /^text\/html\b/i.test(res.headers.get('content-type'));
    if (cache && res.status === 200 && !res.redirected && !unchanged && html === (key === INDEX || key === INDEX_EN) &&
        !/\bno-store\b/i.test(res.headers.get('cache-control'))) {
      // No retrasar la respuesta ni perderla si se agota la cuota al guardar Stockfish.
      e.waitUntil(cache.put(key, res.clone()).catch(() => {}));
    }
    return res;
  } catch (err) {
    if (hit) return hit;
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

async function section(e, shell) {
  let hit;
  try { hit = await caches.match(shell); } catch (_) { /* Sin almacenamiento, queda la red. */ }
  const controller = hit && new AbortController();
  const timer = controller && setTimeout(() => controller.abort(), 3000);
  try {
    const res = await fetch(e.request, { cache: 'no-cache', signal: controller?.signal });
    return hit && res.status >= 500 ? hit : res;
  } catch (err) {
    if (hit) return hit;
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

self.addEventListener('fetch', e => {
  const req = e.request, url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== self.location.origin || !url.pathname.startsWith(SCOPE) || req.headers.has('range')) return;
  const name = url.pathname.slice(SCOPE.length);
  // Solo la app y Stockfish: /api, /ws y /datos siempre van directamente a la red.
  if (req.mode === 'navigate' && (!name || name === 'index.html')) {
    e.respondWith(serve(e, VERSION, INDEX, true));
  } else if (req.mode === 'navigate' && (name === 'en/' || name === 'en/index.html')) {
    e.respondWith(serve(e, VERSION, INDEX_EN, true));
  } else if (req.mode === 'navigate' && /^(?:en\/)?[a-z]+\/?$/.test(name) && !/^(?:api|datos|ws|iconos|stockfish|codigo-fuente)\b/.test(name)) {
    e.respondWith(section(e, name.startsWith('en/') ? INDEX_EN : INDEX));
  } else if (name === 'en/manifest.webmanifest') {
    e.respondWith(serve(e, VERSION, url.pathname, false));
  } else if (name.startsWith('stockfish/')) {
    e.respondWith(serve(e, MOTOR, req, false));
  } else if (SHELL.includes(name)) {
    e.respondWith(serve(e, VERSION, url.pathname, false));
  }
});
