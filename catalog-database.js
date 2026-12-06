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
  const songs = new Map();
  for (const group of ['A', 'B']) {
    const folder = 'backend/default-songs/set-' + group.toLowerCase() + '/';
    const manifest = await fetch(folder + 'manifest.json');
    if (!manifest.ok) throw new Error('Cannot load Set ' + group + ' manifest.');
    const {parts, count, workbooks = []} = await manifest.json();
    let total = 0;
    for (const name of [...parts, ...workbooks]) {
      const response = await fetch(folder + name);
      if (!response.ok) throw new Error('Cannot load Set ' + group + ' file ' + name);
      const records = workbooks.includes(name) ? (await readSongWorkbook(await response.blob())).songs :
        await new Response(response.body.pipeThrough(new DecompressionStream('gzip'))).json();
      if (!workbooks.includes(name)) total += records.length;
      for (const song of records) {
        if (songs.has(song.id)) throw new Error('Duplicate song ID in ' + name + ': ' + song.id);
        song.defaultSet = group;
        songs.set(song.id, song);
      }
      elements.status.textContent = 'Loading Set ' + group + '… ' + songs.size.toLocaleString() + ' songs';
    }
    if (total !== count) throw new Error('Set ' + group + ' catalog count mismatch.');
  }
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
    else songs.set(song.id, {...song, defaultSet: songs.get(song.id)?.defaultSet});
  }
  return [...songs.values()];
}
