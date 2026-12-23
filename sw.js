'use strict';
const root = new URL('./', self.location.href);
const prefix = 'guitar-songs:' + root.pathname + ':';
const cacheName = prefix + '88822e4992b14abfb523cad99f6ffcab';
const files = ["app.js", "appearance.js", "artwork.js", "backend/artist-folder/_NSYNC.png", "backend/artist-folder/index.json", "backend/artwork/index.json", "backend/charts/ae.json", "backend/charts/au.json", "backend/charts/br.json", "backend/charts/ca.json", "backend/charts/de.json", "backend/charts/es.json", "backend/charts/fr.json", "backend/charts/gb.json", "backend/charts/hk.json", "backend/charts/id.json", "backend/charts/in.json", "backend/charts/it.json", "backend/charts/jp.json", "backend/charts/kr.json", "backend/charts/mx.json", "backend/charts/my.json", "backend/charts/ng.json", "backend/charts/nz.json", "backend/charts/ph.json", "backend/charts/sa.json", "backend/charts/sg.json", "backend/charts/th.json", "backend/charts/tw.json", "backend/charts/us.json", "backend/charts/vn.json", "backend/charts/za.json", "backend/default-songs/set-a/manifest.json", "backend/default-songs/set-a/songs-000.gz", "backend/default-songs/set-a/songs-001.gz", "backend/default-songs/set-a/songs-002.gz", "backend/default-songs/set-a/songs-003.gz", "backend/default-songs/set-a/songs-004.gz", "backend/default-songs/set-a/songs-005.gz", "backend/default-songs/set-a/songs-006.gz", "backend/default-songs/set-a/songs-007.gz", "backend/default-songs/set-a/songs-008.gz", "backend/default-songs/set-a/songs-009.gz", "backend/default-songs/set-a/songs-010.gz", "backend/default-songs/set-a/songs-011.gz", "backend/default-songs/set-a/songs-012.gz", "backend/default-songs/set-a/songs-013.gz", "backend/default-songs/set-a/songs-014.gz", "backend/default-songs/set-a/songs-015.gz", "backend/default-songs/set-a/songs-016.gz", "backend/default-songs/set-a/songs-017.gz", "backend/default-songs/set-a/songs-018.gz", "backend/default-songs/set-a/songs-019.gz", "backend/default-songs/set-a/songs-020.gz", "backend/default-songs/set-a/songs-021.gz", "backend/default-songs/set-a/songs-022.gz", "backend/default-songs/set-a/songs-023.gz", "backend/default-songs/set-a/songs-024.gz", "backend/default-songs/set-a/songs-025.gz", "backend/default-songs/set-a/songs-026.gz", "backend/default-songs/set-a/songs-027.gz", "backend/default-songs/set-a/songs-028.gz", "backend/default-songs/set-a/songs-029.gz", "backend/default-songs/set-a/songs-030.gz", "backend/default-songs/set-a/songs-031.gz", "backend/default-songs/set-a/songs-032.gz", "backend/default-songs/set-a/songs-033.gz", "backend/default-songs/set-a/songs-034.gz", "backend/default-songs/set-a/songs-035.gz", "backend/default-songs/set-a/songs-036.gz", "backend/default-songs/set-a/songs-037.gz", "backend/default-songs/set-a/songs-038.gz", "backend/default-songs/set-a/songs-039.gz", "backend/default-songs/set-a/songs-040.gz", "backend/default-songs/set-a/songs-041.gz", "backend/default-songs/set-a/songs-042.gz", "backend/default-songs/set-a/songs-043.gz", "backend/default-songs/set-a/songs-044.gz", "backend/default-songs/set-a/songs-045.gz", "backend/default-songs/set-a/songs-046.gz", "backend/default-songs/set-a/songs-047.gz", "backend/default-songs/set-b/manager-songs.gz", "backend/default-songs/set-b/manifest.json", "catalog-database.js", "chords.js", "favicon.svg", "finder.css", "finder.js", "glass.css", "index.html", "legacy-song-ids.json", "link-import.js", "music-tools.js", "neck-wood.webp", "offline.js", "page-chords.js", "practice.js", "qr.js", "reader.js", "setlists.js", "song-audio.js", "song-editor.js", "songbook-docx.js", "study.css", "study.js", "style.css", "workbook.js"];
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
  if (url.href.startsWith(new URL('backend/charts/',root).href)) {
    event.respondWith((async()=>{
      const cache=await caches.open(cacheName);
      try {
        const res=await fetch(event.request,{cache:'no-store'});
        if(res.ok && (await res.clone().json()).rows?.length===100) {
          await cache.put(url.href,res.clone());
          return res;
        }
      } catch {}
      return (await cache.match(url.href)) || Response.error();
    })());
    return;
  }
  event.respondWith((async () => (await (await caches.open(cacheName)).match(url.href)) || fetch(event.request))());
});
