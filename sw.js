'use strict';
const root = new URL('./', self.location.href);
const prefix = 'guitar-songs:' + root.pathname + ':';
const cacheName = prefix + 'bf507c2254b04484a4a0b564628006ac';
const files = ["app.js", "appearance.js", "artwork.js", "backend/artwork/index.json", "backend/default-songs/set-a/manifest.json", "backend/default-songs/set-a/songs-000.gz", "backend/default-songs/set-a/songs-001.gz", "backend/default-songs/set-a/songs-002.gz", "backend/default-songs/set-a/songs-003.gz", "backend/default-songs/set-a/songs-004.gz", "backend/default-songs/set-a/songs-005.gz", "backend/default-songs/set-a/songs-006.gz", "backend/default-songs/set-a/songs-007.gz", "backend/default-songs/set-a/songs-008.gz", "backend/default-songs/set-a/songs-009.gz", "backend/default-songs/set-a/songs-010.gz", "backend/default-songs/set-a/songs-011.gz", "backend/default-songs/set-a/songs-012.gz", "backend/default-songs/set-a/songs-013.gz", "backend/default-songs/set-a/songs-014.gz", "backend/default-songs/set-a/songs-015.gz", "backend/default-songs/set-a/songs-016.gz", "backend/default-songs/set-a/songs-017.gz", "backend/default-songs/set-a/songs-018.gz", "backend/default-songs/set-a/songs-019.gz", "backend/default-songs/set-a/songs-020.gz", "backend/default-songs/set-a/songs-021.gz", "backend/default-songs/set-a/songs-022.gz", "backend/default-songs/set-a/songs-023.gz", "backend/default-songs/set-a/songs-024.gz", "backend/default-songs/set-a/songs-025.gz", "backend/default-songs/set-a/songs-026.gz", "backend/default-songs/set-a/songs-027.gz", "backend/default-songs/set-a/songs-028.gz", "backend/default-songs/set-a/songs-029.gz", "backend/default-songs/set-a/songs-030.gz", "backend/default-songs/set-a/songs-031.gz", "backend/default-songs/set-a/songs-032.gz", "backend/default-songs/set-a/songs-033.gz", "backend/default-songs/set-a/songs-034.gz", "backend/default-songs/set-a/songs-035.gz", "backend/default-songs/set-a/songs-036.gz", "backend/default-songs/set-a/songs-037.gz", "backend/default-songs/set-a/songs-038.gz", "backend/default-songs/set-a/songs-039.gz", "backend/default-songs/set-a/songs-040.gz", "backend/default-songs/set-a/songs-041.gz", "backend/default-songs/set-a/songs-042.gz", "backend/default-songs/set-a/songs-043.gz", "backend/default-songs/set-a/songs-044.gz", "backend/default-songs/set-a/songs-045.gz", "backend/default-songs/set-a/songs-046.gz", "backend/default-songs/set-a/songs-047.gz", "backend/default-songs/set-b/manifest.json", "catalog-database.js", "chords.js", "favicon.svg", "index.html", "legacy-song-ids.json", "link-import.js", "music-tools.js", "neck-wood.webp", "offline.js", "setlists.js", "song-editor.js", "style.css", "workbook.js", "backend/default-songs/set-b/manager-songs.gz"];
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
