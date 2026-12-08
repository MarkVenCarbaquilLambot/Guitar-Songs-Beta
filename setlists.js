'use strict';

const setListsKey = 'guitar-songs.guest-setlists';

function readLocalSetLists() {
  return JSON.parse(localStorage.getItem(setListsKey) || '[]');
}

function changeSetList(data, owner, input, secret, fail) {
  const name = typeof input.name === 'string' ? input.name.trim() : '';
  const song = data.catalog.songs.find(item => item.id === input.songId);
  let list = data.setLists.find(item => item.id === input.id && item.owner === owner);
  if (input.action === 'create') {
    if (!name || name.length > 80) fail(400, 'Enter a set list name up to 80 characters.');
    if (input.songId && !song) fail(404, 'That song is unavailable.');
    list = { id: secret(), owner, name, songIds: song ? [song.id] : [] };
    data.setLists.push(list);
  } else {
    if (!list) fail(404, 'Set list not found.');
    const position = list.songIds.indexOf(input.songId);
    switch (input.action) {
      case 'rename':
        if (!name || name.length > 80) fail(400, 'Enter a set list name up to 80 characters.');
        list.name = name;
        break;
      case 'delete':
        data.setLists = data.setLists.filter(item => item.id !== list.id);
        break;
      case 'add':
        if (!song) fail(404, 'That song is unavailable.');
        if (position < 0) list.songIds.push(song.id);
        break;
      case 'remove':
        if (position >= 0) list.songIds.splice(position, 1);
        break;
      case 'replace-songs':
        if (!Array.isArray(input.songIds)) fail(400, 'Invalid song list.');
        list.songIds = input.songIds.filter(id => data.catalog.songs.some(s => s.id === id));
        break;
      case 'move': {
        const direction = input.direction;
        if (direction !== -1 && direction !== 1) fail(400, 'Invalid move direction.');
        const target = position + direction;
        if (position >= 0 && target >= 0 && target < list.songIds.length) {
          [list.songIds[position], list.songIds[target]] = [list.songIds[target], list.songIds[position]];
        }
        break;
      }
      default:
        fail(400, 'Invalid set list action.');
    }
  }
  return list;
}

{
  const songAdd = elements['song-add-setlist'];
  const songPicker = elements['song-setlist-picker'];
  const songStatus = elements['song-setlist-status'];
  const guestDialog = elements['guest-setlist-dialog'];
  const guestStatus = elements['guest-setlist-status'];

  const DEFAULT_GENRES = [
    'OPM Love Songs',
    'OPM Broken Hearted Songs',
    'OPM Serenade Songs'
  ];

  const GENRE_SEARCH_QUERIES = {
    'opm love songs': ['OPM love songs', 'Tagalog love song', 'OPM romantic harana', 'OPM kilig songs'],
    'opm broken hearted songs': ['OPM broken hearted songs', 'OPM hugot songs', 'OPM sad love songs', 'Tagalog heartbreak'],
    'opm serenade songs': ['OPM serenade songs', 'OPM harana acoustic', 'OPM acoustic love', 'Harana Tagalog']
  };

  function randomId() {
    return Array.from(crypto.getRandomValues(new Uint32Array(4)), value => value.toString(16).padStart(8, '0')).join('');
  }

  function button(label, run) {
    const control = element('button', '', label);
    control.type = 'button';
    control.onclick = () => perform(control, run);
    return control;
  }

  function iconButton(iconId, label, run, extraClass = '') {
    const control = element('button', 'icon-button' + (extraClass ? ' ' + extraClass : ''));
    control.type = 'button';
    control.setAttribute('aria-label', label);
    control.title = label;
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('aria-hidden', 'true');
    const use = document.createElementNS('http://www.w3.org/2000/svg', 'use');
    use.setAttribute('href', '#' + iconId);
    svg.append(use);
    control.append(svg);
    control.onclick = () => perform(control, run);
    return control;
  }

  async function perform(control, run) {
    control.disabled = true;
    guestStatus.textContent = '';
    try { await run(); }
    catch (error) {
      const feedback = guestDialog.open ? guestStatus : songStatus;
      feedback.textContent = error.message;
      feedback.hidden = false;
    } finally { control.disabled = false; }
  }

  function form(parent, [[name, label, type, options]], action, submit) {
    const node = element('form', 'account-form');
    const wrapper = element('label', '', label);
    const field = element('input');
    field.type = type;
    field.name = name;
    field.required = true;
    field.value = options.value || '';
    field.maxLength = options.max;
    wrapper.append(field);
    node.append(wrapper);
    const save = element('button', 'accent', action);
    save.type = 'submit';
    node.append(save);
    node.onsubmit = event => {
      event.preventDefault();
      const values = Object.fromEntries(new FormData(node));
      perform(save, () => submit(values));
    };
    parent.append(node);
    return node;
  }

  function guestLists(input) {
    const data = { catalog, setLists: readLocalSetLists() };
    if (!input) return { lists: data.setLists, songs: catalog.songs };
    const list = changeSetList(data, 'guest', input, randomId,
      (status, message) => { throw Object.assign(new Error(message), { status }); });
    localStorage.setItem(setListsKey, JSON.stringify(data.setLists));
    return { list };
  }

  function row(parent, label) {
    const entry = element('div', 'account-row');
    entry.append(element('strong', '', label));
    parent.append(entry);
    return entry;
  }

  function cleanTrackText(text) {
    return normalizeSearch(text || '')
      .replace(/\([^)]*\)|\[[^\]]*\]/g, ' ')
      .replace(/\b(feat\.?|ft\.?|remastered|acoustic|live|version|radio edit)\b.*/g, ' ')
      .replace(/[^\p{L}\p{N}\s]/gu, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function shuffleArray(arr) {
    const copy = arr.slice();
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
  }

  async function searchInternetForGenre(genre, attempt = 0) {
    if (!navigator.onLine) {
      throw new Error('Internet connection required to search for "' + genre + '".');
    }
    const key = normalizeSearch(genre);
    const baseQueries = GENRE_SEARCH_QUERIES[key] || [genre, genre + ' hits', genre + ' songs'];
    const isOpm = /\bopm\b|\btagalog\b|\bpinoy\b|\bharana\b/i.test(genre);
    const rotated = baseQueries.map((_, i) => baseQueries[(i + attempt) % baseQueries.length]);
    const candidates = [];
    const seen = new Set();

    for (const q of rotated.slice(0, 3)) {
      const url = 'https://itunes.apple.com/search?term=' + encodeURIComponent(q) +
        '&entity=song&limit=100' + (isOpm ? '&country=PH' : '');
      try {
        const res = await fetch(url);
        if (!res.ok) continue;
        const data = await res.json();
        for (const item of data.results || []) {
          if (!item.trackName || !item.artistName) continue;
          const sig = cleanTrackText(item.trackName) + '::' + cleanTrackText(item.artistName);
          if (seen.has(sig)) continue;
          seen.add(sig);
          candidates.push({ title: item.trackName, artist: item.artistName });
        }
      } catch {}
    }
    if (!candidates.length) {
      throw new Error('Could not find internet results for "' + genre + '". Try a different genre or check your connection.');
    }
    return shuffleArray(candidates);
  }

  function matchCandidatesToDatabase(candidates, maxCount = 15) {
    const dbSongs = typeof browsableSongs === 'function' ? browsableSongs() : (catalog.songs || []);
    const titleIndex = new Map();
    for (const song of dbSongs) {
      const t = cleanTrackText(song.title);
      if (!t) continue;
      if (!titleIndex.has(t)) titleIndex.set(t, []);
      titleIndex.get(t).push(song);
    }

    const matched = [];
    const usedIds = new Set();
    let skipped = 0;

    for (const cand of candidates) {
      if (matched.length >= maxCount) break;
      const candTitle = cleanTrackText(cand.title);
      const candArtist = cleanTrackText(cand.artist);
      if (!candTitle) { skipped++; continue; }

      const pool = titleIndex.get(candTitle);
      if (!pool || !pool.length) {
        skipped++;
        continue;
      }

      let hit = pool.find(song => {
        if (usedIds.has(song.id)) return false;
        const artists = songArtists(song).map(cleanTrackText);
        return artists.some(a => a && (a === candArtist || a.includes(candArtist) || candArtist.includes(a)));
      });

      if (!hit) {
        hit = pool.find(song => !usedIds.has(song.id));
      }

      if (hit) {
        usedIds.add(hit.id);
        matched.push(hit);
      } else {
        skipped++;
      }
    }

    return { matched, skipped };
  }

  function renderGenerateSetList(parent, initialGenre = '', existingListId = null, attempt = 0) {
    parent.replaceChildren();
    const title = elements['guest-setlist-title'];
    title.textContent = 'Generate Set List';
    const head = title.parentElement;
    head.querySelector('.list-back')?.remove();

    const back = button('↶', () => renderSetLists(parent));
    back.setAttribute('aria-label', 'Back to My Set List');
    back.title = 'Back to My Set List';
    back.className = 'list-back';
    head.insertBefore(back, head.querySelector('form'));

    const wrap = element('div', 'generate-setlist-panel');
    wrap.append(element('p', 'muted', 'Choose a preset genre or type your own. We will search the internet and add up to 15 matching songs found in your database.'));

    const genreForm = element('form', 'account-form');
    const genreLabel = element('label', '', 'Genre');
    const genreInput = element('input');
    genreInput.type = 'text';
    genreInput.required = true;
    genreInput.maxLength = 80;
    genreInput.placeholder = 'Type a genre (e.g. OPM Love Songs, 90s Acoustic)';
    genreInput.value = initialGenre;
    genreLabel.append(genreInput);
    const submitBtn = element('button', 'accent', 'Generate 15-Song Set List');
    submitBtn.type = 'submit';
    genreForm.append(genreLabel, submitBtn);
    wrap.append(genreForm);

    const presetsWrap = element('div', 'genre-presets');
    presetsWrap.append(element('span', 'muted', 'Default genres:'));
    const presetRow = element('div', 'genre-preset-chips');
    for (const g of DEFAULT_GENRES) {
      const chip = element('button', 'genre-chip', g);
      chip.type = 'button';
      chip.onclick = () => {
        genreInput.value = g;
        runGeneration(g, 0);
      };
      presetRow.append(chip);
    }
    presetsWrap.append(presetRow);
    wrap.append(presetsWrap);

    const resultBox = element('div', 'generate-result-box');
    wrap.append(resultBox);
    parent.append(wrap);

    let currentAttempt = attempt;
    let activeListId = existingListId;

    async function runGeneration(genreName, nextAttempt) {
      const cleanGenre = genreName.trim();
      if (!cleanGenre) return;
      currentAttempt = nextAttempt;
      guestStatus.textContent = '';
      resultBox.replaceChildren(element('p', 'muted', 'Searching the internet for "' + cleanGenre + '"…'));
      submitBtn.disabled = true;
      for (const b of presetRow.querySelectorAll('button')) b.disabled = true;

      try {
        const candidates = await searchInternetForGenre(cleanGenre, currentAttempt);
        const { matched, skipped } = matchCandidatesToDatabase(candidates, 15);
        if (!matched.length) {
          resultBox.replaceChildren(element('p', 'muted', 'None of the internet results for "' + cleanGenre + '" were found in your songbook database. Try another genre or regenerate.'));
          const retry = button('Regenerate Set List', () => runGeneration(cleanGenre, currentAttempt + 1));
          retry.classList.add('accent');
          resultBox.append(retry);
          return;
        }

        const songIds = matched.map(s => s.id);
        resultBox.replaceChildren();
        const summary = element('p', 'widget-message',
          'Preview for "' + cleanGenre + '": found ' + matched.length + ' song' + (matched.length === 1 ? '' : 's') +
          ' in your selected catalog' +
          (skipped ? ' (skipped ' + skipped + ' not in selected catalog).' : '.'));
        resultBox.append(summary);

        const listEl = element('div', 'list-detail');
        matched.forEach((song, idx) => {
          const entry = row(listEl, (idx + 1) + '. ' + song.title + ' · ' + songCredit(song));
          entry.append(iconButton('icon-open', 'Open ' + song.title, () => {
            parent.closest('dialog')?.close();
            openSong(song);
          }));
        });
        resultBox.append(listEl);

        const actionBar = element('div', 'settings-song-actions');
        const saveBtn = button('Save Set List', async () => {
          const { list } = guestLists({ action: 'create', name: cleanGenre });
          guestLists({ action: 'replace-songs', id: list.id, songIds });
          await renderSetLists(parent, list.id);
        });
        saveBtn.classList.add('accent');
        const regenBtn = button('Regenerate Set List', () => runGeneration(cleanGenre, currentAttempt + 1));
        const cancelBtn = button('Cancel', () => renderSetLists(parent));
        cancelBtn.classList.add('danger-button');
        actionBar.append(saveBtn, regenBtn, cancelBtn);
        resultBox.append(actionBar);
      } catch (err) {
        resultBox.replaceChildren(element('p', 'muted', err.message));
      } finally {
        submitBtn.disabled = false;
        for (const b of presetRow.querySelectorAll('button')) b.disabled = false;
      }
    }

    genreForm.onsubmit = event => {
      event.preventDefault();
      runGeneration(genreInput.value, currentAttempt + 1);
    };
  }

  const setListName = ['name', 'Set list name', 'text', { max: 80 }];

  async function renderSetLists(parent, selectedId, query = '') {
    const { lists, songs } = guestLists();
    parent.replaceChildren();
    const title = elements['guest-setlist-title'];
    const list = lists.find(item => item.id === selectedId);
    title.textContent = list ? list.name : 'My Set List';
    const head = title.parentElement;
    head.querySelector('.list-back')?.remove();
    if (!list) {
      const create = form(parent, [setListName], '+', async values => {
        const { list } = guestLists({ ...values, action: 'create' });
        await renderSetLists(parent, list.id);
      });
      create.classList.add('create-list');
      create.elements.name.placeholder = 'New set list name';
      create.querySelector('button').setAttribute('aria-label', 'Create set list');

      const genBtn = button('Generate Set List', () => renderGenerateSetList(parent));
      genBtn.className = 'accent generate-setlist-btn';
      parent.append(genBtn);

      const menu = element('div', 'list-directory');
      for (const item of lists) menu.append(button(item.name + ' (' + item.songIds.length + ')', () => renderSetLists(parent, item.id)));
      parent.append(menu);
      return;
    }
    const back = button('↶', () => renderSetLists(parent));
    back.setAttribute('aria-label', 'Back to My Set List');
    back.title = 'Back to My Set List';
    back.className = 'list-back';
    head.insertBefore(back, head.querySelector('form'));
    const editor = element('div', 'list-detail');
    parent.append(editor);

    function editList(searchText = '') {
      editor.replaceChildren();
      async function change(action, options = {}) {
        guestLists({ action, id: list.id, ...options });
        await renderSetLists(parent, list.id, search.value);
      }
      const options = element('details', 'list-options');
      options.append(element('summary', '', 'Manage set list'));
      form(options, [['name', 'Rename set list', 'text', { max: 80, value: list.name }]],
        'Save name', values => change('rename', values));
      const removeList = button('Delete set list', () => {
        if (window.confirm('Delete the set list “' + list.name + '”?')) return change('delete');
      });
      options.append(removeList);
      if (!list.songIds.length) editor.append(element('p', 'muted', 'This set list is empty.'));
      list.songIds.forEach((id, index) => {
        const song = songs.find(entry => entry.id === id);
        const entry = row(editor, (index + 1) + '. ' + (song ? song.title + ' · ' + songCredit(song) : 'Unavailable song'));
        if (song) entry.append(iconButton('icon-open', 'Open ' + song.title, () => {
          parent.closest('dialog')?.close();
          openSong(song);
        }));
        const up = button('↑', () => change('move', { songId: id, direction: -1 }));
        const down = button('↓', () => change('move', { songId: id, direction: 1 }));
        up.setAttribute('aria-label', 'Move ' + (song?.title || 'song') + ' up');
        down.setAttribute('aria-label', 'Move ' + (song?.title || 'song') + ' down');
        up.disabled = index === 0;
        down.disabled = index === list.songIds.length - 1;
        entry.append(up, down, iconButton('icon-delete', 'Remove ' + (song?.title || 'song') + ' from set list', () => change('remove', { songId: id }), 'danger-button'));
      });
      const search = element('input');
      search.type = 'search';
      search.placeholder = 'Search by song title or artist';
      search.value = searchText;
      const searchLabel = element('label', '', 'Find a song to add');
      searchLabel.append(search);
      const searchBody = element('div', 'account-form');
      searchBody.append(searchLabel);
      const matches = element('div');
      editor.prepend(searchBody, matches);
      editor.append(options);
      function showMatches() {
        matches.replaceChildren();
        const term = normalizeSearch(search.value);
        if (!term) return;
        const found = songs.filter(song => !list.songIds.includes(song.id) &&
          (normalizeSearch(song.title).includes(term) || songArtists(song).some(name => normalizeSearch(name).includes(term))))
          .sort((left, right) => songOrder.compare(left.title, right.title));
        if (!found.length) matches.append(element('p', 'muted', 'No available songs match.'));
        for (const song of found) {
          row(matches, song.title + ' · ' + songCredit(song))
            .append(button('Add', () => change('add', { songId: song.id })));
        }
      }
      search.addEventListener('input', showMatches);
      showMatches();
    }
    editList(query);
  }

  async function showSongPicker() {
    if (!songPicker.hidden) {
      songPicker.hidden = true;
      songAdd.setAttribute('aria-expanded', 'false');
      return;
    }
    const songId = currentSong.id;
    const { lists } = guestLists();
    if (songId !== currentSong.id || elements.song.hidden) return;
    songPicker.replaceChildren();
    songStatus.hidden = true;
    songPicker.hidden = false;
    songAdd.setAttribute('aria-expanded', 'true');
    const requestAdd = async values => {
      try {
        const { list } = guestLists({ ...values, songId });
        if (songId !== currentSong.id || elements.song.hidden) return;
        songPicker.hidden = true;
        songAdd.setAttribute('aria-expanded', 'false');
        songStatus.textContent = 'Added to ' + list.name + '.';
      } catch (error) {
        songStatus.textContent = error.message;
      }
      songStatus.hidden = false;
    };
    const picker = form(songPicker, [setListName], 'Add song', values => {
      const existing = guestLists().lists.find(list => normalizeSearch(list.name) === normalizeSearch(values.name));
      return requestAdd(existing ? { action: 'add', id: existing.id } : { ...values, action: 'create' });
    });
    const input = picker.elements.name;
    input.placeholder = lists.length ? 'Find or create a set list' : 'Name your first set list';
    const suggestions = element('div', 'setlist-matches');
    songPicker.append(suggestions);
    function refresh() {
      suggestions.replaceChildren();
      for (const list of lists.filter(item => normalizeSearch(item.name).includes(normalizeSearch(input.value)))) {
        const added = list.songIds.includes(songId);
        const choice = button(list.name + (added ? ' · Added' : ''), () => requestAdd({ action: 'add', id: list.id }));
        choice.disabled = added;
        suggestions.append(choice);
      }
      const existing = lists.some(item => normalizeSearch(item.name) === normalizeSearch(input.value));
      picker.querySelector('button').textContent = existing ? 'Add to set list' : 'Create set list and add song';
    }
    input.oninput = refresh;
    refresh();
    input.focus();
  }

  async function openSetLists() {
    pauseScroll();
    guestStatus.textContent = '';
    guestDialog.showModal();
    try { await renderSetLists(elements['guest-setlist-editor']); }
    catch (error) { guestStatus.textContent = error.message; }
  }
  elements['guest-setlists'].onclick = openSetLists;
  elements['song-view-setlist'].onclick = openSetLists;
  songAdd.onclick = () => perform(songAdd, showSongPicker);

  // === Set List Transfer: Download / Upload (.json) + QR Code Share & Scan ===
  function encodeSharePayload(lists) {
    const compact = {
      v: 1,
      l: lists.map(l => ({ n: l.name, s: l.songIds }))
    };
    const json = JSON.stringify(compact);
    const bytes = new TextEncoder().encode(json);
    let bin = '';
    for (const b of bytes) bin += String.fromCharCode(b);
    return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }

  function decodeSharePayload(raw) {
    let text = (raw || '').trim();
    const hashIdx = text.indexOf('#import-setlist=');
    if (hashIdx >= 0) text = text.slice(hashIdx + '#import-setlist='.length);
    if (text.startsWith('{')) return JSON.parse(text);
    const b64 = text.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((text.length + 3) % 4);
    const bin = atob(b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return JSON.parse(new TextDecoder().decode(bytes));
  }

  function importSetListData(parsed) {
    let incoming = [];
    if (parsed && Array.isArray(parsed.setLists)) {
      incoming = parsed.setLists.map(l => ({
        name: String(l.name || 'Imported Set List').slice(0, 80),
        songIds: Array.isArray(l.songIds) ? l.songIds : [],
        songs: Array.isArray(l.songs) ? l.songs : []
      }));
    } else if (parsed && Array.isArray(parsed.l)) {
      incoming = parsed.l.map(l => ({
        name: String(l.n || 'Imported Set List').slice(0, 80),
        songIds: Array.isArray(l.s) ? l.s : [],
        songs: []
      }));
    } else {
      throw new Error('Unrecognized set list transfer format.');
    }

    const existing = readLocalSetLists();
    const dbSongs = catalog.songs || [];
    let addedLists = 0;
    let addedSongs = 0;

    for (const item of incoming) {
      const resolvedIds = [];
      const seen = new Set();
      for (let i = 0; i < item.songIds.length; i++) {
        const id = item.songIds[i];
        let match = dbSongs.find(s => s.id === id);
        if (!match && item.songs[i]) {
          const meta = item.songs[i];
          const t = cleanTrackText(meta.title);
          const a = cleanTrackText(meta.artist);
          match = dbSongs.find(s => cleanTrackText(s.title) === t && cleanTrackText(s.artist) === a) ||
            dbSongs.find(s => cleanTrackText(s.title) === t);
        }
        if (match && !seen.has(match.id)) {
          seen.add(match.id);
          resolvedIds.push(match.id);
        }
      }
      const dup = existing.find(e => normalizeSearch(e.name) === normalizeSearch(item.name) &&
        e.songIds.length === resolvedIds.length && e.songIds.every((id, idx) => id === resolvedIds[idx]));
      if (dup) continue;
      existing.push({ id: randomId(), owner: 'guest', name: item.name, songIds: resolvedIds });
      addedLists++;
      addedSongs += resolvedIds.length;
    }

    localStorage.setItem(setListsKey, JSON.stringify(existing));
    return { addedLists, addedSongs };
  }

  function showTransferStatus(msg) {
    const status = elements['setlist-transfer-status'];
    if (status) {
      status.textContent = msg;
      status.hidden = false;
    }
  }

  const downloadSetlistsBtn = elements['download-setlists'];
  const uploadSetlistsBtn = elements['upload-setlists'];
  const setlistFileInput = elements['setlist-import-file'];
  const shareQrBtn = elements['share-setlist-qr'];
  const scanQrBtn = elements['scan-setlist-qr'];
  const qrDialog = elements['setlist-qr-dialog'];
  const qrBody = elements['setlist-qr-body'];
  const qrTitle = elements['setlist-qr-title'];

  if (downloadSetlistsBtn) {
    downloadSetlistsBtn.onclick = () => {
      const lists = readLocalSetLists();
      if (!lists.length) {
        showTransferStatus('You have no set lists to download yet.');
        return;
      }
      const payload = {
        version: 1,
        exportedAt: new Date().toISOString(),
        setLists: lists.map(l => ({
          id: l.id,
          name: l.name,
          songIds: l.songIds,
          songs: l.songIds.map(id => {
            const s = (catalog.songs || []).find(x => x.id === id);
            return s ? { id: s.id, title: s.title, artist: s.artist } : { id };
          })
        }))
      };
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'guitar-songs-setlists.json';
      a.click();
      URL.revokeObjectURL(url);
      showTransferStatus('Downloaded ' + lists.length + ' set list' + (lists.length === 1 ? '' : 's') + '.');
    };
  }

  if (uploadSetlistsBtn && setlistFileInput) {
    uploadSetlistsBtn.onclick = () => setlistFileInput.click();
    setlistFileInput.onchange = async () => {
      const file = setlistFileInput.files?.[0];
      setlistFileInput.value = '';
      if (!file) return;
      try {
        const text = await file.text();
        const { addedLists, addedSongs } = importSetListData(JSON.parse(text));
        showTransferStatus('Imported ' + addedLists + ' set list' + (addedLists === 1 ? '' : 's') + ' (' + addedSongs + ' songs).');
      } catch (err) {
        showTransferStatus('Import failed: ' + err.message);
      }
    };
  }

  if (shareQrBtn && qrDialog) {
    shareQrBtn.onclick = () => {
      const lists = readLocalSetLists();
      if (!lists.length) {
        showTransferStatus('Create a set list first before sharing via QR code.');
        return;
      }
      qrTitle.textContent = 'Share Set List QR Code';
      qrBody.replaceChildren();

      const selectLabel = element('label', '', 'Choose set list to share');
      const select = element('select');
      const allOpt = element('option', '', 'All Set Lists (' + lists.length + ')');
      allOpt.value = '__all__';
      select.append(allOpt);
      for (const l of lists) {
        const opt = element('option', '', l.name + ' (' + l.songIds.length + ' songs)');
        opt.value = l.id;
        select.append(opt);
      }
      selectLabel.append(select);
      qrBody.append(selectLabel);

      const canvasWrap = element('div', 'donate-qr-wrap');
      const canvas = element('canvas');
      canvasWrap.append(canvas);
      qrBody.append(canvasWrap);

      const qrStatus = element('p', 'muted');
      qrBody.append(qrStatus);

      const actions = element('div', 'settings-song-actions');
      const dlBtn = element('button', 'accent', 'Download QR (.png)');
      dlBtn.type = 'button';
      const copyBtn = element('button', '', 'Copy Share Link');
      copyBtn.type = 'button';
      actions.append(dlBtn, copyBtn);
      qrBody.append(actions);

      let currentUrl = '';
      function updateQr() {
        const chosen = select.value === '__all__' ? lists : lists.filter(l => l.id === select.value);
        try {
          const encoded = encodeSharePayload(chosen);
          currentUrl = location.origin + location.pathname + '#import-setlist=' + encoded;
          window.GuitarSongsQR.renderQrCanvas(canvas, currentUrl, 280);
          canvas.hidden = false;
          qrStatus.textContent = 'Scan this QR code on Device B to transfer ' + chosen.length + ' set list' + (chosen.length === 1 ? '' : 's') + '.';
          dlBtn.disabled = false;
          copyBtn.disabled = false;
        } catch (err) {
          canvas.hidden = true;
          qrStatus.textContent = err.message;
          dlBtn.disabled = true;
          copyBtn.disabled = false;
        }
      }

      dlBtn.onclick = () => {
        const link = document.createElement('a');
        link.download = 'setlist-qr.png';
        link.href = canvas.toDataURL('image/png');
        link.click();
      };
      copyBtn.onclick = async () => {
        try {
          await navigator.clipboard.writeText(currentUrl);
          qrStatus.textContent = 'Share link copied! Open it on Device B to import.';
        } catch {
          qrStatus.textContent = currentUrl;
        }
      };

      select.onchange = updateQr;
      updateQr();
      qrDialog.showModal();
    };
  }

  if (scanQrBtn && qrDialog) {
    scanQrBtn.onclick = () => {
      qrTitle.textContent = 'Scan / Import Set List QR';
      qrBody.replaceChildren();
      let stream = null;

      function stopCam() {
        if (stream) {
          stream.getTracks().forEach(t => t.stop());
          stream = null;
        }
      }
      qrDialog.addEventListener('close', stopCam, { once: true });

      const status = element('p', 'muted', 'Scan a Guitar Songs QR code with your camera, upload a QR image, or paste a share link.');
      const camBtn = element('button', 'accent', 'Scan with Camera');
      camBtn.type = 'button';
      const imgBtn = element('button', '', 'Upload QR Image');
      imgBtn.type = 'button';
      const imgInput = element('input');
      imgInput.type = 'file';
      imgInput.accept = 'image/*';
      imgInput.hidden = true;

      const btnRow = element('div', 'settings-song-actions');
      btnRow.append(camBtn, imgBtn, imgInput);

      const video = element('video');
      video.playsInline = true;
      video.muted = true;
      video.hidden = true;
      video.style.width = '100%';
      video.style.borderRadius = '12px';

      const pasteLabel = element('label', '', 'Or paste share link / JSON');
      const pasteInput = element('textarea');
      pasteInput.rows = 3;
      pasteInput.placeholder = 'Paste #import-setlist=... link or JSON';
      pasteLabel.append(pasteInput);
      const importBtn = element('button', '', 'Import Pasted Data');
      importBtn.type = 'button';

      qrBody.append(status, btnRow, video, pasteLabel, importBtn);

      function handleDecoded(rawValue) {
        stopCam();
        video.hidden = true;
        const parsed = decodeSharePayload(rawValue);
        const { addedLists, addedSongs } = importSetListData(parsed);
        status.textContent = 'Imported ' + addedLists + ' set list' + (addedLists === 1 ? '' : 's') + ' (' + addedSongs + ' songs)!';
        showTransferStatus(status.textContent);
      }

      camBtn.onclick = async () => {
        if (!('BarcodeDetector' in window)) {
          status.textContent = 'In-browser camera QR scanning is not supported on this browser. Use your phone Camera app to scan the QR code, or paste the share link below.';
          return;
        }
        try {
          const detector = new BarcodeDetector({ formats: ['qr_code'] });
          stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
          video.srcObject = stream;
          video.hidden = false;
          await video.play();
          status.textContent = 'Point your camera at the set list QR code…';
          const tick = async () => {
            if (!stream) return;
            try {
              const codes = await detector.detect(video);
              if (codes.length && codes[0].rawValue) {
                handleDecoded(codes[0].rawValue);
                return;
              }
            } catch {}
            requestAnimationFrame(tick);
          };
          requestAnimationFrame(tick);
        } catch (err) {
          status.textContent = 'Camera error: ' + err.message;
        }
      };

      imgBtn.onclick = () => imgInput.click();
      imgInput.onchange = async () => {
        const file = imgInput.files?.[0];
        imgInput.value = '';
        if (!file) return;
        if (!('BarcodeDetector' in window)) {
          status.textContent = 'Image QR decoding is not supported on this browser. Use your phone Camera app or paste the share link below.';
          return;
        }
        try {
          const detector = new BarcodeDetector({ formats: ['qr_code'] });
          const bmp = await createImageBitmap(file);
          const codes = await detector.detect(bmp);
          if (!codes.length) throw new Error('No QR code found in image.');
          handleDecoded(codes[0].rawValue);
        } catch (err) {
          status.textContent = 'Could not read QR image: ' + err.message;
        }
      };

      importBtn.onclick = () => {
        try {
          handleDecoded(pasteInput.value);
        } catch (err) {
          status.textContent = 'Import error: ' + err.message;
        }
      };

      qrDialog.showModal();
    };
  }

  async function checkHashImport() {
    if (!location.hash.startsWith('#import-setlist=')) return;
    const raw = location.hash;
    history.replaceState(null, '', location.pathname + location.search);
    try {
      await catalogReady;
      const parsed = decodeSharePayload(raw);
      const { addedLists, addedSongs } = importSetListData(parsed);
      guestStatus.textContent = 'Imported ' + addedLists + ' set list' + (addedLists === 1 ? '' : 's') + ' (' + addedSongs + ' songs) from QR/link!';
      guestDialog.showModal();
      await renderSetLists(elements['guest-setlist-editor']);
    } catch (err) {
      guestStatus.textContent = 'Could not import set list from link: ' + err.message;
      guestDialog.showModal();
    }
  }
  window.addEventListener('hashchange', checkHashImport);
  checkHashImport();
}
