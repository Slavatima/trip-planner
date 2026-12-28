const APP = 'app-v5', TILES = 'tiles-v1';
const SHELL = ['./', 'index.html', 'style.css', 'store.js', 'sync.js', 'app.js', 'manifest.webmanifest',
  'vendor/leaflet.js', 'vendor/leaflet.css', 'vendor/images/marker-icon.png', 'vendor/images/marker-icon-2x.png',
  'vendor/images/marker-shadow.png', 'icons/180.png', 'icons/192.png', 'icons/512.png'];
self.addEventListener('install', e => e.waitUntil(caches.open(APP).then(c => c.addAll(SHELL)).then(() => skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(clients.claim()));
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (url.hostname === 'tile.openstreetmap.org') {
    // переглянуті ділянки карти лишаються доступними без інтернету
    e.respondWith(caches.open(TILES).then(async c => {
      const hit = await c.match(e.request);
      if (hit) return hit;
      const res = await fetch(e.request);
      if (res.ok) {
        await c.put(e.request, res.clone());
        const keys = await c.keys();
        if (keys.length > 800) await c.delete(keys[0]);
      }
      return res;
    }));
  } else if (url.origin === location.origin) {
    // одразу з кешу, а свіжу версію довантажуємо на наступний запуск
    e.respondWith(caches.open(APP).then(async c => {
      const hit = await c.match(e.request, {ignoreSearch: true});
      const fresh = fetch(e.request).then(res => { if (res.ok) c.put(e.request, res.clone()); return res; });
      if (!hit) return fresh;
      e.waitUntil(fresh.catch(() => {}));
      return hit;
    }));
  }
});
