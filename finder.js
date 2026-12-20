'use strict';

const onlineFinder = (() => {
  const e = elements, dialog = e['chord-finder'], query = e['finder-query'];
  const results = e['finder-results'], choices = e['artist-choices'], status = e['finder-status'];
  const progress = e['finder-progress'], bulk = e['bulk-actions'], mark = e['mark-all'];
  const selected = e['add-selected'], all = e['add-all'];
  let artistMode = false, job, rows = [], existing, selectedArtistName = '', draft;
  const norm = value => normalizeSearch(value).replace(/&/g, 'and').replace(/[^\p{L}\p{N}]/gu,'');
  const identity = song => JSON.stringify([norm(song.artist),norm(song.title)]);
  const pending = () => rows.filter(row => !row.local);
  const button = (label, onClick) => {
    const b = element('button', '', label);
    b.type = 'button';
    b.onclick = onClick;
    return b;
  };

  function webOptions() {
    const term = query.value.trim();
    e['finder-web'].hidden = localChordServer || !term;
    if (e['finder-web'].hidden) return;
    const ug = artistMode ? {search_type:'band',value:term} : {title:term,page:1,type:300};
    e['finder-gte'].href = 'https://www.guitartabsexplorer.com/search?' + new URLSearchParams({search:term});
    e['finder-ug'].href = 'https://www.ultimate-guitar.com/search.php?' + new URLSearchParams(ug);
  }
  query.addEventListener('input',webOptions);
  e['finder-paste'].onclick = () => {
    if (job || localChordServer) return;
    const term = query.value.trim();
    const artist = artistMode ? term : editor.open ? editorArtist.value : '';
    if (editor.open) editor.close();
    openSongEditor(undefined,{artist, title:artistMode ? '' : term, sheet:'', source:'Pasted chart',
      sourceUrl:'', origin:artistMode ? 'artist' : 'search', paste:true});
    e['song-editor-title'].textContent = 'Paste chords';
    e['editor-source-info'].textContent = 'Paste the sheet below and check the artist and title. Plain chord lines are formatted automatically.';
    editorSheet.focus();
  };
  editorSheet.addEventListener('paste', event => {
    if (!editorImport?.paste || !event.clipboardData || editorSheet.value) return;
    const text = event.clipboardData.getData('text/plain');
    const sheet = pageChords.formatPaste(text);
    if (sheet.length > editorSheet.maxLength) {
      event.preventDefault();
      editorStatus.hidden = false;
      editorStatus.textContent = 'Paste a shorter sheet (up to 32,767 characters).';
      return;
    }
    event.preventDefault();
    editorSheet.value = sheet;
    editorStatus.hidden = true;
  });

  function toolbar() {
    const open = pending();
    const checked = open.filter(row => row.checked).length;
    bulk.hidden = !artistMode || !open.length;
    mark.indeterminate = checked > 0 && checked !== open.length;
    mark.checked = !!checked && checked === open.length;
    selected.textContent = 'Add selected (' + checked + ')';
    all.textContent = 'Add all (' + open.length + ')';
    selected.disabled = !!job || !checked;
    all.disabled = mark.disabled = !!job || !open.length;
  }
  function busy(value) {
    dialog.classList.toggle('finding',value);
    e['finder-cancel'].hidden = !value;
    query.disabled = e['finder-submit'].disabled = e['finder-paste'].disabled = value;
    results.inert = choices.inert = value;
    progress.hidden = !value;
    progress.removeAttribute('value');
    toolbar();
  }
  function stop() {
    job?.abort();
    job = null;
    busy(false);
  }
  async function run(fn) {
    if (job) return;
    const task = job = new AbortController();
    busy(true);
    try { await fn(task.signal); }
    catch (err) {
      if (!task.signal.aborted) status.textContent = err.message;
    } finally {
      if (task === job) {
        job = null;
        busy(false);
      }
    }
  }
  function finish() {
    stop();
    if (dialog.open) dialog.close();
    if (draft && editor.open) editor.close();
    draft = null;
  }
  function reset() {
    rows = [];
    selectedArtistName = '';
    results.replaceChildren();
    choices.replaceChildren();
    choices.hidden = true;
    bulk.hidden = true;
  }
  function group(items, byArtist) {
    const grouped = new Map();
    for (const item of items) {
      const k = byArtist ? norm(item.artist) : identity(item);
      if (!k) continue;
      if (!grouped.has(k)) grouped.set(k,{...item, variants:[], checked:false, local:byArtist ? null : existing.get(k)});
      const row = grouped.get(k);
      if (!row.variants.some(v => v.provider === item.provider && v.path === item.path)) row.variants.push(item);
    }
    return [...grouped.values()];
  }
  function draw() {
    const frag = document.createDocumentFragment();
    for (const row of rows) {
      const item = element('li', 'finder-row');
      if (artistMode) {
        const check = element('input');
        check.type = 'checkbox';
        check.disabled = !!row.local;
        check.checked = !row.local && row.checked;
        check.setAttribute('aria-label', 'Select ' + row.title);
        check.onchange = () => { row.checked = check.checked; toolbar(); };
        item.append(check);
      }
      const info = element('div','finder-track');
      const sources = [...new Set(row.variants.map(v => v.source))].join(' / ');
      info.append(element('strong','',row.title), element('small','',row.artist + ' · ' + sources));
      const note = element('small','finder-note',row.error || (row.local ?
        row.added ? 'Added to songbook' : row.local.defaultSet ? 'In Set ' + row.local.defaultSet : 'In songbook' : ''));
      if (row.error) note.classList.add('error');
      info.append(note);
      row.note = note;
      const action = button(row.local ? 'Open' : 'Preview', () => {
        if (row.local) { finish(); openSong(row.local); }
        else run(signal => preview(row, signal));
      });
      action.title = (row.local ? 'Open ' : 'Preview ') + row.title;
      item.append(info, action);
      frag.append(item);
    }
    results.replaceChildren(frag);
    toolbar();
  }
  async function chooseArtist(artist, signal) {
    dialog.scrollTop = 0;
    selectedArtistName = artist.artist;
    query.value = artist.artist;
    webOptions();
    rows = [];
    results.replaceChildren();
    for (const btn of choices.children) btn.setAttribute('aria-pressed',String(btn.textContent === selectedArtistName));
    const inputs = [], warnings = [];
    const listings = artist.variants.map(async variant => {
      for (let page = 1; ; page++) {
        signal.throwIfAborted();
        status.textContent = 'Checking ' + artist.artist + ' · ' + variant.source + ' · page ' + page + '…';
        try {
          const data = await chordRequest('artist', {...variant, page}, signal);
          signal.throwIfAborted();
          inputs.push(...data.results);
          if (!data.more) break;
        } catch (err) {
          signal.throwIfAborted();
          warnings.push(variant.source);
          break;
        }
      }
    });
    await Promise.all(listings);
    signal.throwIfAborted();
    // Prefer guitar versions from the first source, independent of response order.
    inputs.sort((a,b) => songOrder.compare(a.title,b.title) || a.provider.localeCompare(b.provider));
    rows = group(inputs,false).sort((a,b) => Number(!!a.local)-Number(!!b.local) || songOrder.compare(a.title,b.title));
    draw();
    status.textContent = (rows.length ? pending().length + ' new · ' + (rows.length - pending().length) + ' already saved' :
      'No new chord listings found for ' + artist.artist + '.') +
      (warnings.length ? ' Partial results. Could not load ' + warnings.join(', ') + '.' : '');
  }
  async function find(signal) {
    const term = query.value.trim();
    if (!term) return;
    reset();
    dialog.scrollTop = 0;
    webOptions();
    status.textContent = artistMode ? 'Finding artists…' : 'Looking for chord sheets…';
    if (!await catalogReady) throw new Error('Wait for the local songbook to load and try again.');
    signal.throwIfAborted();
    webOptions();
    if (!navigator.onLine) throw new Error('Go online to search for chords. Saved songs still work offline.');
    const response = await chordRequest('search',{kind:artistMode ? 'artist' : 'song', query:term},signal);
    signal.throwIfAborted();
    existing = new Map(catalog.songs.map(song => [identity(song),song]));
    const items = group(response.results,artistMode);
    const warning = response.limited ? ' Showing the closest matches. Narrow your search for more.' :
      response.unavailable?.length ? ' Unavailable · ' + response.unavailable.join(', ') + '.' : '';
    if (!items.length) {
      status.textContent = localChordServer
        ? (artistMode ? 'No artist found. Try a shorter name.' : 'No chord matches. Try the song title without the artist.') + warning
        : 'No match in this collection. Try a shorter name or open one of the sites below and paste a chart here.';
      return;
    }
    if (artistMode) {
      for (const artist of items) {
        choices.append(button(artist.artist,() => run(s => chooseArtist(artist,s))));
      }
      choices.hidden = items.length < 2;
      const exact = items.find(item => norm(item.artist) === norm(term));
      if (exact || items.length === 1) {
        await chooseArtist(exact || items[0], signal);
        signal.throwIfAborted();
        status.textContent += warning;
      } else status.textContent = 'Choose an artist to see their chord sheets.' + warning;
    } else {
      const rank = row => norm(term) === norm(row.artist + row.title) || norm(term) === norm(row.title + row.artist) ? 0 :
        norm(term) === norm(row.title) ? 1 : 2;
      rows = items.sort((a,b) => rank(a)-rank(b));
      status.textContent = rows.length + (rows.length === 1 ? ' match' : ' matches') +
        (pending().length ? ' · Preview a chart to add it.' : ' · Already in your songbook.') + warning;
      draw();
    }
  }

  async function readRow(row,signal,blocked) {
    let problem;
    const attempts = new Map();
    for (const variant of row.variants) {
      const count = attempts.get(variant.provider) || 0;
      if (blocked.has(variant.provider) || count >= 2) continue;
      attempts.set(variant.provider,count + 1);
      try {
        const chart = await chordRequest('preview', {provider:variant.provider,path:variant.path}, signal);
        signal.throwIfAborted();
        if (!chart.sheet?.trim()) throw new Error('No readable chords.');
        return {
          artist:variant.artist, title:variant.title, key:chart.key || variant.key || '',
          sheet:chart.sheet, sourceUrl:chart.sourceUrl, source:variant.source,
          origin:artistMode ? 'artist' : 'search'
        };
      } catch (error) {
        signal.throwIfAborted();
        problem = error;
        if (error.blocked) blocked.add(variant.provider);
      }
    }
    throw problem || new Error('Source unavailable in this batch. Retry later.');
  }
  async function preview(row,signal) {
    status.textContent = 'Reading ' + row.title + '…';
    try {
      const record = await readRow(row,signal,new Set());
      signal.throwIfAborted();
      if (editor.open) editor.close();
      openSongEditor(undefined,record);
      status.textContent = 'Select another chart or edit your search.';
    } catch (error) {
      if (!signal.aborted) {
        row.error = error.message;
        row.note.textContent = row.error;
        row.note.classList.add('error');
      }
      throw error;
    }
  }

  async function save(songs, origin) {
    if (!localChordServer) {
      // On a static site IndexedDB is the only copy. Only report success after commit.
      const importedAt = Date.now();
      const records = songs.map(song => ({additionalArtists:[],youtubeUrl:'',...song,importOrigin:origin,importedAt}));
      const ids = new Set(records.map(song => song.id));
      if (ids.size !== records.length || catalog.songs.some(song => ids.has(song.id))) {
        throw new Error('An existing song uses this ID. Search again before adding it.');
      }
      try { await persistSongs(records); }
      catch (error) {
        if (error.name !== 'QuotaExceededError') throw error;
        throw new Error('Browser storage is full. Free some space and try saving again.');
      }
      showCatalogStatus();
      renderSongSearch();
      return {songs:records,added:records.length};
    }
    const result = await chordRequest('save', {songs, origin});
    try { await persistSongs(result.songs); }
    catch {
      // A committed backend record is still available even if this browser ran out of space.
      catalog = mergeSongCatalog(catalog,result);
      window.dispatchEvent(new Event('catalog-loaded'));
      renderSearch();
      result.cacheWarning = true;
    }
    showCatalogStatus();
    renderSongSearch();
    return result;
  }
  async function importBatch(includeAll,signal) {
    const wanted = pending().filter(row => includeAll || row.checked);
    if (!wanted.length) return;
    if (!localChordServer) pageChords.batch(wanted,signal);
    dialog.scrollTop = 0;
    const blocked = new Set();
    let saved = 0, failed = 0, warning = false;
    const batch = [];
    progress.max = wanted.length;
    progress.value = 0;
    const artistIds = new Map(catalog.songs.map(song => [songIdentity(song.artist),song.artistId]));
    const known = new Map(catalog.songs.map(song => [identity(song),song]));
    const flush = async () => {
      if (!batch.length) return;
      const result = await save(batch.map(item => item.song),'artist');
      warning ||= result.cacheWarning;
      result.songs.forEach((song,index) => {
        const row = batch[index].row;
        row.local = song;
        row.checked = false;
        row.added = true;
        row.note.textContent = 'Added to songbook';
        known.set(identity(song), song);
      });
      saved += result.added;
      batch.length = 0;
    };
    try {
      for (const [index,row] of wanted.entries()) {
        signal.throwIfAborted();
        status.textContent = (index+1) + ' / ' + wanted.length + ' · ' + row.title;
        row.error = '';
        row.note.classList.remove('error');
        if (known.has(identity(row))) { row.local = known.get(identity(row)); continue; }
        try {
          const record = await readRow(row,signal,blocked);
          const name = songIdentity(record.artist);
          if (!artistIds.has(name)) artistIds.set(name,await workbookId(name));
          let id = await workbookId(name,songIdentity(record.title));
          if (!localChordServer && catalog.songs.some(song => song.id === id)) id = crypto.randomUUID();
          const song = {...record,artistId:artistIds.get(name),id};
          batch.push({song,row});
          row.note.textContent = 'Ready to save';
        } catch (err) {
          signal.throwIfAborted();
          row.error = err.message;
          row.note.textContent = row.error;
          row.note.classList.add('error');
          failed++;
        }
        if (batch.length === 5) await flush();
        progress.value = index + 1;
        if (localChordServer && index < wanted.length - 1) await new Promise(resolve => setTimeout(resolve,180));
      }
      await flush();
    } finally {
      if (dialog.open && !signal.aborted) draw();
    }
    signal.throwIfAborted();
    status.textContent = saved + ' added · ' + (wanted.length - failed - saved) + ' already saved · ' + failed + ' unavailable.' +
      (warning ? ' Some songs could not be cached offline.' : '') + (failed ? ' You can retry the remaining songs.' : '');
  }

  function show(mode, value='') {
    pauseScroll();
    e['appearance-dialog'].close();
    stop();
    reset();
    draft = editor.open ? [...editorForm.querySelectorAll('input,textarea')].map(field => [field,field.value]) : null;
    artistMode = mode === 'artist';
    e['finder-title'].textContent = artistMode ? 'Add songs by artist' : 'Find chords online';
    query.placeholder = artistMode ? 'Artist or band name' : 'Song title or title and artist';
    query.value = value.trim().slice(0,160);
    webOptions();
    status.textContent = artistMode ? 'Find an artist, then choose individual songs or add all.' : 'Search for a chord sheet and review it here.';
    dialog.showModal();
    dialog.scrollTop = 0;
    if (query.value) run(find);
    else query.focus();
  }
  e['finder-form'].onsubmit = event => { event.preventDefault(); run(find); };
  mark.onchange = () => { pending().forEach(row => row.checked = mark.checked); draw(); };
  all.onclick = () => run(signal => importBatch(true,signal));
  selected.onclick = () => run(signal => importBatch(false,signal));
  e['finder-cancel'].onclick = () => {
    stop();
    draw();
    status.textContent = 'Stopped. Songs already saved are in your songbook.';
  };
  dialog.addEventListener('close', () => {
    if (dialog.open) return;
    stop();
    reset();
    existing = null;
    if (draft && !editor.open) {
      openSongEditor();
      for (const [field,value] of draft) field.value = value;
    }
    draft = null;
  });
  e['find-desktop'].onclick = () => show('search', e['desktop-search'].value);
  e['find-mobile'].onclick = e['find-from-empty'].onclick = () => show('search', e.search.value);
  e['add-artist-songs'].onclick = () => show('artist');
  e['editor-artist'].onclick = () => show('artist',editorArtist.value);
  e['editor-online'].onclick = () => show('search',editorName.value);
  return {show,save,finish};
})();
