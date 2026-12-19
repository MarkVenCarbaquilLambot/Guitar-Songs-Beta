'use strict';

const editor = elements['song-editor'];
const editorForm = elements['song-editor-form'];
const editorStatus = elements['song-editor-status'];
const editorArtist = elements['song-editor-artist'];
const editorAdditionalArtists = elements['song-editor-additional-artists'];
const artistSuggestions = elements['artist-suggestions'];
const editorName = elements['song-editor-name'];
const editorKey = elements['song-editor-key'];
const editorYoutube = elements['song-editor-youtube'];
const editorSheet = elements['song-editor-sheet'];
const importDialog = elements['workbook-import'];
const importSummary = elements['workbook-import-summary'];
const workbookInput = elements['song-workbook-file'];
let editedSong, editorImport;
let importedSongs = [];
let pendingUpload;
let importedLists = [];

let savingSongs = false;

async function persistSongs(songs, upload) {
  if (savingSongs) throw new Error('Another song change is being saved.');
  savingSongs = true;
  try {
    await writeDatabaseSongs(songs, upload);
    if (upload) latestUpload = upload;
    catalog = mergeSongCatalog(catalog, { songs });
  } finally {
    savingSongs = false;
  }
  window.dispatchEvent(new Event('catalog-loaded'));
  renderSearch();
}

function openSongEditor(song, online) {
  pauseScroll();
  editedSong = song;
  editorImport = online;
  elements['editor-sources'].hidden = !!(song || online);
  elements['editor-source-info'].hidden = !online;
  elements['editor-source-info'].textContent = online ? 'From ' + online.source + ' · Review the chart before adding it. The key can stay blank.' : '';
  elements['song-editor-save'].textContent = online ? 'Add to songbook' : 'Save song';
  editorForm.reset();
  editorStatus.hidden = true;
  elements['song-editor-title'].textContent = song ? 'Edit Song' : 'Add song';
  editorArtist.value = song?.artist || '';
  editorAdditionalArtists.value = (song?.additionalArtists || []).join('\n');
  editorName.value = song?.title || '';
  editorKey.value = song?.key || '';
  editorYoutube.value = song?.youtubeUrl || '';
  artistSuggestions.hidden = true;
  artistSuggestions.replaceChildren();
  editorSheet.value = song?.sheet || '';
  if (online) {
    elements['song-editor-title'].textContent = 'Preview chords';
    editorArtist.value = online.artist;
    editorName.value = online.title;
    editorKey.value = online.key || '';
    editorSheet.value = online.sheet;
  }
  editor.showModal();
  editor.scrollTop = 0;
  if (!online) editorArtist.focus();
}

function showArtistSuggestions() {
  const query = songIdentity(editorArtist.value);
  const artists = new Map();
  for (const song of catalog.songs) {
    for (const artist of songArtists(song)) artists.set(songIdentity(artist), artist);
  }
  const matches = query ? [...artists]
    .filter(([name]) => name.includes(query))
    .sort(([a], [b]) => Number(b.startsWith(query)) - Number(a.startsWith(query)) || songOrder.compare(a, b))
    .slice(0, 8) : [];
  artistSuggestions.replaceChildren();
  for (const [, artist] of matches) {
    const item = element('li');
    const button = element('button', '', artist);
    button.type = 'button';
    button.onclick = () => {
      editorArtist.value = artist;
      artistSuggestions.hidden = true;
      editorName.focus();
    };
    item.append(button);
    artistSuggestions.append(item);
  }
  artistSuggestions.hidden = !matches.length;
}

editorArtist.addEventListener('input', showArtistSuggestions);
editorArtist.addEventListener('keydown', event => {
  if (artistSuggestions.hidden) return;
  if (event.key === 'ArrowDown') {
    event.preventDefault();
    artistSuggestions.querySelector('button')?.focus();
  } else if (event.key === 'Escape') {
    event.preventDefault();
    artistSuggestions.hidden = true;
  }
});

async function songFromForm(sheet) {
  const artist = editorArtist.value.trim();
  const title = editorName.value.trim();
  const key = editorKey.value.trim().replaceAll('♯', '#').replaceAll('♭', 'b');
  if (!artist || !title) throw new Error('Enter an artist and song title.');
  if (key && !keyPattern.test(key)) throw new Error('Enter a key such as G, Bb, or F#m.');
  const youtubeUrl = editorYoutube.value.trim();
  if (youtubeUrl && !youtubeVideoId(youtubeUrl)) throw new Error('Enter a valid YouTube video URL.');
  const artistName = songIdentity(artist);
  const titleName = songIdentity(title);
  const sameArtist = catalog.songs.find(song => song.id !== editedSong?.id && songIdentity(song.artist) === artistName);
  if (catalog.songs.some(song => song.id !== editedSong?.id && songIdentity(song.artist) === artistName && songIdentity(song.title) === titleName)) {
    throw new Error('This artist and song title are already in the songbook.');
  }
  let id = editedSong?.id || await workbookId(artistName, titleName);
  if (!editedSong && catalog.songs.some(song => song.id === id)) id = crypto.randomUUID();
  return {
    ...editedSong, id, defaultSet: editedSong?.defaultSet, uploaded: Boolean(editedSong?.uploaded),
    artistId: sameArtist?.artistId || await workbookId(artistName),
    artist, additionalArtists: parseAdditionalArtists(artist, editorAdditionalArtists.value),
    title, key, sheet, youtubeUrl
  };
}

editorForm.addEventListener('submit', async event => {
  event.preventDefault();
  const submit = elements['song-editor-save'];
  const sheet = editorSheet.value.replace(/^\n+|\n+$/g, '');
  editorStatus.hidden = true;
  submit.disabled = true;
  try {
    if (!sheet.trim()) throw new Error('Enter chords or lyrics.');
    let song = await songFromForm(sheet);
    let offlineWarning = false;
    if (editorImport) {
      const saved = await onlineFinder.save([{...song, sourceUrl:editorImport.sourceUrl}], editorImport.origin);
      song = saved.songs[0];
      offlineWarning = saved.cacheWarning;
      onlineFinder.finish();
    } else await persistSongs([song]);
    editor.close();
    showCatalogStatus('Saved ' + song.title + '.');
    openSong(song);
    if (offlineWarning) {
      elements['song-setlist-status'].textContent = 'Saved on this computer. Free browser storage and reload to keep an offline copy.';
      elements['song-setlist-status'].hidden = false;
    }
  } catch (error) {
    editorStatus.textContent = 'Could not save song. ' + error.message;
    editorStatus.hidden = false;
    editorStatus.scrollIntoView({block:'nearest'});
  } finally {
    submit.disabled = false;
  }
});

elements['add-song'].addEventListener('click', () => { elements['appearance-dialog']?.close(); openSongEditor(); });
elements['edit-song'].addEventListener('click', () => openSongEditor(currentSong));
elements['delete-song'].addEventListener('click', async () => {
  const song = currentSong;
  if (!song || savingSongs) return;
  pauseScroll();
  const banner = elements['delete-banner'];
  elements['delete-question'].textContent = 'Delete “' + song.title + '” by ' + song.artist + ' from this device?';
  banner.returnValue = 'cancel';
  banner.showModal();
  await new Promise(resolve => banner.addEventListener('close', resolve, { once: true }));
  if (banner.returnValue !== 'delete' || currentSong !== song || savingSongs) return;
  const button = elements['delete-song'];
  const feedback = elements['song-setlist-status'];
  savingSongs = true;
  button.disabled = true;
  try {
    await deleteDatabaseSong(song.id);
    catalog = { songs: catalog.songs.filter(item => item.id !== song.id) };
    if (currentSong?.id === song.id) {
      returnToLibrary();
      currentSong = undefined;
    }
    window.dispatchEvent(new Event('catalog-loaded'));
    renderSearch();
    renderSongSearch();
    showCatalogStatus('Deleted ' + song.title + '.');
  } catch (error) {
    feedback.textContent = error.message;
    feedback.hidden = false;
  } finally {
    savingSongs = false;
    button.disabled = false;
  }
});
elements['upload-songs'].addEventListener('click', () => { elements['appearance-dialog']?.close(); workbookInput.click(); });

async function previewWorkbookImport(file, scannedWorkbook) {
  const upload = elements['upload-songs'];
  upload.disabled = true;
  showCatalogStatus('Reading workbook…');
  try {
    const workbook = scannedWorkbook || await readSongWorkbook(file);
    const data = parseCatalog(JSON.stringify(workbook));
    const identityOf = song => JSON.stringify([songIdentity(song.artist), songIdentity(song.title)]);
    const existingByName = new Map(catalog.songs.map(song => [identityOf(song), song]));
    const existingById = new Map(catalog.songs.map(song => [song.id, song]));
    const artists = new Map(catalog.songs.map(song => [songIdentity(song.artist), song]));
    const ids = new Map();
    const claimed = new Set();
    importedSongs = [];
    let added = 0;
    let updated = 0;
    for (const song of data.songs) {
      const artist = artists.get(songIdentity(song.artist));
      const sameName = existingByName.get(identityOf(song));
      const current = (workbook.explicitSongIds.has(song.id) && existingById.get(song.id)) ||
        (sameName && !workbook.explicitSongIds.has(sameName.id) ? sameName : undefined);
      const id = current?.id || (existingById.has(song.id) ? crypto.randomUUID() : song.id);
      if (claimed.has(id)) throw new Error('Multiple workbook rows match the same saved song.');
      claimed.add(id);
      ids.set(song.id, id);
      const next = {
        ...current, ...song, id, defaultSet: current?.defaultSet, uploaded: true, artistId: artist?.artistId || song.artistId,
        youtubeUrl: song.youtubeUrl ?? current?.youtubeUrl ?? '',
        additionalArtists: song.additionalArtists ?? current?.additionalArtists ?? []
      };
      if (current?.uploaded && ['artist', 'title', 'key', 'sheet'].every(field => current[field] === next[field]) &&
          (current.youtubeUrl || '') === next.youtubeUrl &&
          JSON.stringify(current.additionalArtists || []) === JSON.stringify(next.additionalArtists)) continue;
      if (current) updated++;
      else added++;
      importedSongs.push(next);
    }
    // Sets A and B may already contain two arrangements with the same name.
    const editedIds = new Set(importedSongs.map(song => song.id));
    const untouched = new Set(catalog.songs.filter(song => !editedIds.has(song.id)).map(identityOf));
    for (const song of importedSongs) {
      const name = identityOf(song);
      const previous = existingById.get(song.id);
      if (untouched.has(name) && (!previous || identityOf(previous) !== name)) {
        throw new Error('The workbook would create a duplicate artist and title.');
      }
      untouched.add(name);
    }

    const localLists = new Map(readLocalSetLists().map(list => [list.id, list]));
    importedLists = workbook.setLists.map(list => ({
      ...list, songIds: list.songIds.map(id => ids.get(id)),
      shifts: Object.fromEntries(list.songIds.filter(id => savedShift(list,id)).map(id => [ids.get(id),savedShift(list,id)]))
    })).filter(list => {
      const previous = localLists.get(list.id);
      return !previous || list.name !== previous.name ||
        JSON.stringify(list.songIds) !== JSON.stringify(previous.songIds) ||
        list.songIds.some(id => savedShift(list,id) !== savedShift(previous,id));
    });
    pendingUpload = { name: file.name, ids: [...claimed], listIds: workbook.setLists.map(list => list.id) };
    importSummary.textContent = 'Add ' + added + ' songs, update ' + updated + ' songs, and import '
      + importedLists.length + ' set lists. Matching set lists are updated in workbook order.';
    importDialog.showModal();
    showCatalogStatus();
  } catch (error) {
    showCatalogStatus('Could not read workbook. ' + error.message);
  } finally {
    upload.disabled = false;
  }
}

workbookInput.addEventListener('change', () => {
  const [file] = workbookInput.files;
  workbookInput.value = '';
  if (file) previewWorkbookImport(file);
});

const importSave = elements['workbook-import-save'];
const importCancel = importDialog.querySelector('form button');
importDialog.addEventListener('cancel', event => {
  if (importSave.disabled) event.preventDefault();
});

importSave.addEventListener('click', async () => {
  importSave.disabled = true;
  importCancel.disabled = true;
  const summary = importSummary.textContent;
  importSummary.textContent = 'Saving workbook changes…';
  try {
    const previousLists = localStorage.getItem(setListsKey);
    if (importedLists.length) {
      const lists = new Map(readLocalSetLists().map(list => [list.id, list]));
      for (const list of importedLists) lists.set(list.id, list);
      localStorage.setItem(setListsKey, JSON.stringify([...lists.values()]));
    }
    try {
      await persistSongs(importedSongs, pendingUpload);
    } catch (error) {
      if (importedLists.length) {
        if (previousLists === null) localStorage.removeItem(setListsKey);
        else localStorage.setItem(setListsKey, previousLists);
      }
      throw error;
    }
    importDialog.close();
    showCatalogStatus('Imported ' + importedSongs.length + ' song changes and ' + importedLists.length + ' set lists.');
  } catch (error) {
    importSummary.textContent = 'Could not save imported songs. ' + error.message + ' ' + summary;
  } finally {
    importSave.disabled = false;
    importCancel.disabled = false;
  }
});

const exportScope = elements['export-scope'];
let exportWord = false;
let exportGroups = [];
function scopedExportSongs() {
  const scope = exportScope.value;
  if (scope === 'recent-online') {
    return catalog.songs.filter(song => song.importOrigin === 'search').sort((a,b) => b.importedAt - a.importedAt);
  }
  if (scope === 'latest') {
    const ids = new Set(latestUpload?.ids || []);
    return catalog.songs.filter(song => ids.has(song.id));
  }
  return catalog.songs.filter(song => scope === 'all' || song.defaultSet === scope);
}
function showExportArtists() {
  const select = elements['export-artist'];
  const query = normalizeSearch(elements['export-artist-search'].value);
  const matches = exportGroups.filter(group => normalizeSearch(group.name).includes(query));
  select.replaceChildren(...(query ? [] : [new Option('All artists','')]));
  for (const group of matches) select.add(new Option(group.name + ' (' + group.count + ')',songIdentity(group.name)));
  elements['export-confirm'].disabled = !matches.length;
  elements['export-hint'].textContent = exportScope.value === 'recent-online'
    ? (exportGroups.length ? 'Songs added through Find chords online, newest first. Artist batches and workbook uploads are excluded.' : 'Use Find chords online to add a song first.')
    : exportScope.value === 'latest' ? 'Latest upload · ' + (latestUpload?.name || '') : !matches.length ? 'No artists in this selection.' : '';
}
function refreshExportArtists() {
  exportGroups = artistGroups(scopedExportSongs(), '');
  elements['export-artist-search'].value = '';
  showExportArtists();
}
exportScope.onchange = refreshExportArtists;
elements['export-artist-search'].oninput = showExportArtists;
function openExport(word) {
  exportWord = word;
  elements['export-title'].textContent = word ? 'Download Word songbook' : 'Download Excel';
  elements['export-confirm'].textContent = word ? 'Download songbook (.docx)' : 'Download workbook';
  elements['appearance-dialog']?.close();
  const latestOption = exportScope.querySelector('[value="latest"]');
  latestOption.disabled = !latestUpload;
  exportScope.querySelector('[value=recent-online]').hidden = word;
  exportScope.value = 'all';
  refreshExportArtists();
  elements['export-hint'].textContent = latestUpload ? 'Latest upload: ' + latestUpload.name :
    'Import a workbook to enable the latest-upload option.';
  elements['workbook-export'].showModal();
}
elements['download-songs'].onclick = () => openExport(false);
elements['download-word'].onclick = () => openExport(true);
elements['export-confirm'].addEventListener('click', async () => {
  const word = exportWord;
  const scope = exportScope.value;
  const confirm = elements['export-confirm'];
  confirm.disabled = true;
  for (const control of [exportScope,elements['export-artist'],elements['export-artist-search']]) control.disabled = true;
  try {
    const latestOnly = exportScope.value === 'latest';
    const artist = elements['export-artist'].value;
    const songs = scopedExportSongs().filter(song => !artist || songArtists(song).some(name => songIdentity(name) === artist));
    if (word && !songs.length) throw new Error('No songs in this selection.');
    const ids = new Set(songs.map(song => song.id));
    const lists = word || scope === 'recent-online' ? [] : readLocalSetLists().filter(list => (!latestOnly || latestUpload.listIds.includes(list.id)) &&
      (!artist || list.songIds.some(id => ids.has(id))));
    let blob;
    if (word) {
      blob = await makeWordSongbook(songs, progress => {
        elements['export-hint'].textContent = 'Preparing songbook · ' + progress;
      });
    } else blob = makeSongWorkbook(songs, lists);
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = (scope === 'recent-online' ? 'recently-imported-songs' : latestOnly ? 'latest-upload' : (word ? 'guitar-songbook-' : 'song-catalog-') + scope) + (artist ? '-' + artist.replace(/[^\p{L}\p{N}]+/gu, '-').slice(0,80) : '') + (word ? '.docx' : '.xlsx');
    link.click();
    elements['workbook-export'].close();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  } catch (error) {
    elements['export-hint'].textContent = 'Could not export ' + (word ? 'songbook' : 'workbook') + '. ' + error.message;
  } finally {
    confirm.disabled = false;
    for (const control of [exportScope,elements['export-artist'],elements['export-artist-search']]) control.disabled = false;
  }
});

catalogReady.then(loaded => {
  if (!loaded) return;
  for (const id of ['add-song', 'add-artist-songs', 'edit-song', 'delete-song', 'upload-songs', 'download-songs', 'download-word']) {
    elements[id].disabled = false;
  }
});
