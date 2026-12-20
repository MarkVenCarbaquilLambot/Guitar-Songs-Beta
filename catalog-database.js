'use strict';

const catalogRoot = new URL('.', document.baseURI);
let latestUpload;
const checkLocalServer = ['localhost', '127.0.0.1'].includes(location.hostname) && location.protocol === 'http:';
// Only use the Python routes after the startup catalog request identifies the local API.
// A static server on localhost should behave exactly like GitHub Pages.
let localChordServer = false;
async function chordRequest(route, data, signal) {
  if (route !== 'catalog' && !localChordServer) return pageChords.request(route, data, signal);
  let response;
  try {
    response = await fetch('api/chords/' + route, {
      method: 'POST', headers: {'Content-Type': 'application/json', 'X-Songbook': 'chords'},
      cache: 'no-store', redirect: 'error', signal, body: JSON.stringify(data)
    });
  } catch (error) {
    if (signal?.aborted) throw error;
    throw new Error('The local chord service is unavailable. Reconnect and retry.');
  }
  if (!response.headers.get('content-type')?.includes('application/json')) throw new Error('The local chord service did not return JSON.');
  const result = await response.json();
  if (!response.ok) throw Object.assign(new Error(result.error || 'Online search failed.'), {blocked:result.blocked});
  if (route === 'catalog') localChordServer = Array.isArray(result.songs);
  return result;
}

function songPair(song) {
  return JSON.stringify([songIdentity(song.artist), songIdentity(song.title)]);
}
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
  // The optional server stores originals. Device edits and deletions always win.
  const online = checkLocalServer ? chordRequest('catalog', {}, AbortSignal.timeout?.(8000)).catch(() => null) : null;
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
  const snapshot = await online;
  if (snapshot?.songs?.length) {
    const seen = new Set([...songs.values()].map(songPair));
    const changed = new Set(changes.map(s => s.id));
    const additions = [];
    for (const song of snapshot.songs) {
      if (changed.has(song.id) || songs.has(song.id) || seen.has(songPair(song))) continue;
      songs.set(song.id, song);
      seen.add(songPair(song));
      additions.push(song);
    }
    if (additions.length) {
      try { await writeDatabaseSongs(additions); }
      catch { console.warn('Online songs could not be cached for offline use.'); }
    }
  }
  return [...songs.values()];
}
