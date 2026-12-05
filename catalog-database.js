'use strict';

const catalogRoot = new URL('.', document.baseURI);
let latestUpload;
const editsDatabase = new Promise((resolve, reject) => {
  const request = indexedDB.open('guitar-songs:' + catalogRoot.pathname, 2);
  request.onupgradeneeded = event => {
    if (event.oldVersion < 1) request.result.createObjectStore('changes', {keyPath: 'id'});
    request.result.createObjectStore('metadata');
  };
  request.onsuccess = () => resolve(request.result);
  request.onerror = () => reject(request.error);
});

async function saveChanges(records, upload) {
  const db = await editsDatabase;
  return new Promise((resolve, reject) => {
    const tx = db.transaction(upload ? ['changes', 'metadata'] : ['changes'], 'readwrite');
    tx.oncomplete = resolve;
    tx.onabort = () => reject(tx.error || new Error('Song changes could not be saved.'));
    const changes = tx.objectStore('changes');
    if (upload) tx.objectStore('metadata').put(upload, 'latestUpload');
    for (const record of records) changes.put(record);
  });
}

function writeDatabaseSongs(songs, upload) { return saveChanges(songs, upload); }
function deleteDatabaseSong(id) { return saveChanges([{id, deleted: true}]); }

async function loadBrowserCatalog() {
  const response = await fetch('catalog/manifest.json');
  if (!response.ok) throw new Error('Catalog manifest unavailable.');
  const { parts, count } = await response.json();
  const songs = new Map();
  for (const part of parts) {
    const chunk = await fetch('catalog/' + part);
    if (!chunk.ok) throw new Error('Catalog download incomplete. Reload to retry.');
    const stream = chunk.body.pipeThrough(new DecompressionStream('gzip'));
    for (const song of await new Response(stream).json()) songs.set(song.id, song);
    elements.status.textContent = 'Loading songs… ' + songs.size.toLocaleString() + ' / ' + count.toLocaleString();
  }
  if (songs.size !== count) throw new Error('Catalog count mismatch.');
  const db = await editsDatabase;
  const changes = await new Promise((resolve, reject) => {
    const request = db.transaction('changes').objectStore('changes').getAll();
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  latestUpload = await new Promise((resolve, reject) => {
    const request = db.transaction('metadata').objectStore('metadata').get('latestUpload');
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  for (const song of changes) {
    if (song.deleted) songs.delete(song.id);
    else songs.set(song.id, song);
  }
  return [...songs.values()];
}
