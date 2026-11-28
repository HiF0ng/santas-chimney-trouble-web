const VERSION = 'santa-chimney-v7';
const ASSETS = ['./','index.html','app.css','app.js','game.swf','manifest.webmanifest',
  'icon-192.png','icon-512.png','vendor/package/ruffle.js',
  'vendor/package/ruffle_web_bg.QDRSAAAZ.wasm','vendor/package/ruffle_web-wasm_mvp_bg.UMWKJ7EM.wasm'];
const allowed = new Set(ASSETS.map(path => new URL(path, self.registration.scope).href));
self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(VERSION);
    await cache.addAll(ASSETS);
    await self.skipWaiting();
  })());
});
self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) {
      if (key.startsWith('santa-chimney-') && key !== VERSION) await caches.delete(key);
    }
    await self.clients.claim();
  })());
});
self.addEventListener('fetch', event => {
  if (event.request.method !== 'GET' || !allowed.has(event.request.url)) return;
  event.respondWith(caches.open(VERSION).then(async cache => (await cache.match(event.request)) || fetch(event.request)));
});
