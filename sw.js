'use strict';
const root = new URL('./', self.location.href);
const prefix = 'guitar-songs:' + root.pathname + ':';
const cacheName = prefix + 'e03f7ff6a15b435cbb510151f9e78af1';
const files = ["app.js", "appearance.js", "catalog/manifest.json", "catalog/songs-000.gz", "catalog/songs-001.gz", "catalog/songs-002.gz", "catalog/songs-003.gz", "catalog/songs-004.gz", "catalog/songs-005.gz", "catalog/songs-006.gz", "catalog/songs-007.gz", "catalog/songs-008.gz", "catalog/songs-009.gz", "catalog/songs-010.gz", "catalog/songs-011.gz", "catalog/songs-012.gz", "catalog/songs-013.gz", "catalog/songs-014.gz", "catalog/songs-015.gz", "catalog/songs-016.gz", "catalog/songs-017.gz", "catalog/songs-018.gz", "catalog/songs-019.gz", "catalog/songs-020.gz", "catalog/songs-021.gz", "catalog/songs-022.gz", "catalog/songs-023.gz", "catalog/songs-024.gz", "catalog/songs-025.gz", "catalog/songs-026.gz", "catalog/songs-027.gz", "catalog/songs-028.gz", "catalog/songs-029.gz", "catalog/songs-030.gz", "catalog/songs-031.gz", "catalog/songs-032.gz", "catalog/songs-033.gz", "catalog/songs-034.gz", "catalog/songs-035.gz", "catalog/songs-036.gz", "catalog/songs-037.gz", "catalog/songs-038.gz", "catalog/songs-039.gz", "catalog/songs-040.gz", "catalog/songs-041.gz", "catalog/songs-042.gz", "catalog/songs-043.gz", "catalog/songs-044.gz", "catalog/songs-045.gz", "catalog/songs-046.gz", "catalog/songs-047.gz", "catalog-database.js", "chords.js", "favicon.svg", "index.html", "legacy-song-ids.json", "music-tools.js", "offline.js", "setlists.js", "song-editor.js", "style.css", "workbook.js"];
const urls = new Set(files.map(file => new URL(file, root).href));
self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(cacheName);
    for (let i = 0; i < files.length; i += 4) {
      await cache.addAll(files.slice(i, i + 4).map(file => new Request(new URL(file, root), {cache: 'reload'})));
    }
    await self.skipWaiting();
  })());
});
self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) {
      if (key.startsWith(prefix) && key !== cacheName) await caches.delete(key);
    }
    await self.clients.claim();
  })());
});
self.addEventListener('fetch', event => {
  if (event.request.method !== 'GET') return;
  const url = new URL(event.request.url);
  url.search = '';
  if (url.href === root.href) url.pathname += 'index.html';
  if (!urls.has(url.href)) return;
  event.respondWith((async () => (await (await caches.open(cacheName)).match(url.href)) || fetch(event.request))());
});
