'use strict';

const elements = Object.fromEntries([...document.querySelectorAll('[id]')].map(element => [element.id, element]));
const naturalNotes = { A: 9, B: 11, C: 0, D: 2, E: 4, F: 5, G: 7 };
const sharpNotes = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const flatNotes = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];
const keyPattern = /^[A-G][#b]?m?$/;
let catalog = { songs: [] };
let currentSong;
let lyricsOnly = false;
let browseByArtist = false;
const songOrder = new Intl.Collator(undefined, { sensitivity: 'base', numeric: true });
let semitones = 0;
let frameId = 0;
let previousTime;
let scrollPosition = 0;

function parseCatalog(raw) {
  const data = JSON.parse(raw);
  const ids = new Set();
  if (!Array.isArray(data?.songs)) {
    throw new Error('Invalid catalog format.');
  }
  for (const song of data.songs) {
    if (!song || !['id', 'title', 'artistId', 'artist', 'key', 'sheet'].every(
      field => typeof song[field] === 'string' && song[field].trim()
    ) || !keyPattern.test(song.key) || ids.has(song.id) ||
      (song.additionalArtists !== undefined && (!Array.isArray(song.additionalArtists) ||
        song.additionalArtists.some(name => typeof name !== 'string' || !name.trim()))) ||
      (song.youtubeUrl !== undefined && (typeof song.youtubeUrl !== 'string' ||
        (song.youtubeUrl && !youtubeVideoId(song.youtubeUrl))))) {
      throw new Error('Invalid or duplicate song in the catalog.');
    }
    ids.add(song.id);
  }
  return data;
}

function transposeNote(note, offset, notes) {
  const accidental = note[1] === '#' ? 1 : note[1] === 'b' ? -1 : 0;
  const pitch = naturalNotes[note[0]] + accidental + offset;
  return notes[((pitch % 12) + 12) % 12];
}

function transposeChord(chord) {
  const offset = semitones % 12;
  if (!offset || chord === 'N.C.') return chord;
  const match = chord.match(/^([A-G][#b]?)(.*?)(?:\/([A-G][#b]?))?$/);
  if (!match) return chord;
  const [, root, quality, bass] = match;
  const target = transposeNote(currentSong.key, offset, sharpNotes);
  const flatKeys = currentSong.key.endsWith('m') ? ['D#', 'G#', 'A#'] : ['F', 'A#', 'D#', 'G#'];
  const notes = currentSong.key.includes('b') || flatKeys.includes(target) ? flatNotes : sharpNotes;
  return transposeNote(root, offset, notes) + quality + (bass ? '/' + transposeNote(bass, offset, notes) : '');
}

function element(tag, className, value) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (value !== undefined) node.textContent = value;
  return node;
}

function songArtists(song) {
  return [song.artist, ...(song.additionalArtists || [])];
}

function songCredit(song) {
  return songArtists(song).join(', ');
}

function renderList(list, songs) {
  list.querySelectorAll('.song-cover').forEach(cover => coverObserver.unobserve(cover));
  list.replaceChildren();
  for (const song of songs) {
    const item = element('li');
    const button = element('button', 'song-link');
    button.type = 'button';
    const info = element('span');
    info.append(element('span', 'song-name', song.title), element('span', 'song-meta', songCredit(song)));
    if (list === elements.results) {
      const cover = element('span', 'song-cover');
      cover.setAttribute('aria-hidden', 'true');
      let hash = 0;
      for (const char of song.artist + song.title) hash = (Math.imul(31, hash) + char.charCodeAt(0)) >>> 0;
      cover.style.setProperty('--hue', hash % 360);
      cover.dataset.pattern = hash % 4;
      attachSongArtwork(cover, song);
      button.append(cover);
    }
    button.append(info, element('span', 'song-key', song.key));
    button.addEventListener('click', () => openSong(song));
    item.append(button);
    list.append(item);
  }
}

function normalizeSearch(value) {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
}

const includeDefault = elements['include-default'];
const scopeKey = 'guitar-songs.include-default:' + catalogRoot.pathname;
const includeB = elements['include-b'];
try {
  includeDefault.checked = localStorage.getItem(scopeKey) === 'true';
  includeB.checked = localStorage.getItem(scopeKey + ':B') !== 'false';
} catch {}
function browsableSongs() {
  return catalog.songs.filter(song => song.defaultSet === 'A' ? includeDefault.checked :
    song.defaultSet === 'B' ? includeB.checked : true);
}
includeB.onchange = includeDefault.onchange = () => {
  try {
    localStorage.setItem(scopeKey, includeDefault.checked);
    localStorage.setItem(scopeKey + ':B', includeB.checked);
  } catch {}
  lyricResults = undefined;
  renderSearch();
  renderSongSearch();
  if (currentSong) renderRecommendations(currentSong);
  showCatalogStatus();
};

function findSongs(query) {
  return browsableSongs().filter(song =>
    normalizeSearch(song.title).includes(query) || songArtists(song).some(artist => normalizeSearch(artist).includes(query)))
    .sort((left, right) => songOrder.compare(left.title, right.title) ||
      songOrder.compare(left.artist, right.artist));
}

function renderSongSearch() {
  const query = normalizeSearch(elements['song-search'].value);
  const list = elements['song-search-results'];
  list.hidden = !query;
  const matches = query ? findSongs(query).slice(0, 20) : [];
  renderList(list, matches);
  if (query && !matches.length) list.append(element('li', 'muted', 'No songs match your search.'));
}

let searchGeneration = 0;
let lyricResults;

async function renderSearch(page = 0) {
  const generation = ++searchGeneration;
  const query = normalizeSearch(elements.search.value);
  let matches;
  if (elements['search-lyrics'].checked && query) {
    const phrase = query.replace(/\s+/g, ' ');
    if (lyricResults?.phrase !== phrase || lyricResults.catalog !== catalog) {
      elements.results.replaceChildren(element('li', 'muted', 'Searching lyrics…'));
      elements['catalog-pagination'].hidden = true;
      const found = [];
      const songs = browsableSongs();
      for (let i = 0; i < songs.length; i++) {
        if (i % 300 === 0) {
          await new Promise(resolve => setTimeout(resolve, 0));
          if (generation !== searchGeneration) return;
        }
        const lyrics = songs[i].sheet.replace(/^\s*>[^\n]*/gm, '')
          .replace(/<[^<>\n]*>|\[[^\]\n]*\]|\{[^{}\n]*\}/g, '');
        if (normalizeSearch(lyrics).replace(/\s+/g, ' ').includes(phrase)) found.push(songs[i]);
      }
      found.sort((l, r) => songOrder.compare(l.title, r.title) || songOrder.compare(l.artist, r.artist));
      lyricResults = { phrase, catalog, found };
    }
    matches = lyricResults.found;
  } else {
    matches = findSongs(query);
  }
  const pageSize = 100;
  const total = browseByArtist ? renderArtists(matches, Boolean(query), page, pageSize) : matches.length;
  if (!browseByArtist) {
    renderList(elements.results, matches.slice(page * pageSize, (page + 1) * pageSize));
  }
  elements['catalog-pagination'].hidden = total <= pageSize;
  elements['catalog-previous'].disabled = page === 0;
  elements['catalog-next'].disabled = (page + 1) * pageSize >= total;
  elements['catalog-page'].textContent = (page + 1) + ' / ' + Math.max(1, Math.ceil(total / pageSize));
  elements['catalog-previous'].onclick = () => renderSearch(page - 1);
  elements['catalog-next'].onclick = () => renderSearch(page + 1);
  if (!matches.length) {
    const message = query ? 'No songs match your search.' : 'No songs in the selected catalog. Enable a default set or add songs in Settings.';
    elements.results.append(element('li', 'muted', message));
  }
}

function renderArtists(songs, expand, page, pageSize) {
  const groups = new Map();
  for (const song of songs) {
    for (const name of songArtists(song)) {
      const key = songIdentity(name);
      if (!groups.has(key)) groups.set(key, { name, songs: [] });
      const group = groups.get(key);
      if (!group.songs.includes(song)) group.songs.push(song);
    }
  }
  const sorted = [...groups.values()].sort((left, right) => songOrder.compare(left.name, right.name));
  elements.results.replaceChildren();
  for (const group of sorted.slice(page * pageSize, (page + 1) * pageSize)) {
    const item = element('li');
    const artist = element('details', 'artist-group');
    artist.open = expand;
    const label = element('summary', '', group.name);
    const list = element('ul', 'song-list');
    if (expand) renderList(list, group.songs);
    else artist.addEventListener('toggle', () => renderList(list, group.songs), { once: true });
    artist.append(label, list);
    item.append(artist);
    elements.results.append(item);
  }
  return sorted.length;
}

function setBrowseMode(byArtist) {
  browseByArtist = byArtist;
  elements['sort-song'].setAttribute('aria-pressed', String(!byArtist));
  elements['sort-artist'].setAttribute('aria-pressed', String(byArtist));
  renderSearch();
}

function chordControl(chord, interactive) {
  interactive = interactive && chord !== 'N.C.';
  const label = element(interactive && chord ? 'button' : 'span', 'chord-label', chord);
  if (interactive && chord) {
    label.type = 'button';
    label.setAttribute('aria-label', 'Show guitar chord ' + chord);
    label.onclick = () => showChordDiagrams([chord], 'Guitar chord');
  }
  return label;
}

function chordMarkers(line) {
  return [...line.matchAll(/\[([^\[\]\r\n]+)\]|<([^<>\r\n]+)>/g)];
}

function prefixedChordRow(line) {
  return line.match(/^\s*>[ \t]?(.*)$/)?.[1];
}

function addSegment(line, label, lyric) {
  const segment = element('span', 'chord-segment');
  segment.append(label, element('span', 'chord-lyric', lyric));
  line.append(segment);
}

function angleChords(source, transform, interactive) {
  const row = element('span', 'angle-chords');
  for (const part of source.match(/\s+|\S+/g) || []) {
    row.append(part.trim() ? chordControl(transform(part), interactive) : document.createTextNode(part));
  }
  return row;
}

function sectionHeading(line) {
  const text = line.trim();
  return text.match(/^\{([^{}]+)\}$/) ||
    text.match(/^\[((?:intro|verse|pre[- ]chorus|chorus|chrous|post[- ]chorus|bridge|outro|instrumental(?: break)?|pre[- ]refrain|refrain|interlude|solos?|break|link)(?: \d+)?)\]$/i);
}

function makeChordSheet(source, transformChord = value => value, interactive = false, hideChords = false) {
  const sheet = document.createDocumentFragment();
  for (const text of source.split(/\r?\n/)) {
    const heading = sectionHeading(text);
    if (heading) {
      sheet.append(element('h2', '', heading[1]));
      continue;
    }
    if (!text.trim()) {
      sheet.append(element('div', 'chord-space'));
      continue;
    }
    const chordRow = prefixedChordRow(text);
    if (chordRow !== undefined) {
      if (!hideChords && chordRow.trim()) {
        const line = element('div', 'chord-line angle-row');
        line.append(angleChords(chordRow, transformChord, interactive));
        sheet.append(line);
      }
      continue;
    }
    const markers = chordMarkers(text);
    const angleRow = /^\s*(?:<[^<>]+>\s*)+$/.test(text);
    const line = element('div', angleRow ? 'chord-line angle-row' : 'chord-line');
    if (hideChords || !markers.length) {
      let lyric = text;
      for (const match of hideChords ? [...markers].reverse() : []) {
        lyric = lyric.slice(0, match.index) + lyric.slice(match.index + match[0].length);
      }
      if (!lyric.trim()) continue;
      line.append(element('span', 'chord-lyric', lyric));
    } else {
      if (markers[0].index > 0) addSegment(line, chordControl('', false), text.slice(0, markers[0].index));
      markers.forEach((match, index) => {
        const end = markers[index + 1]?.index ?? text.length;
        const label = match[2] !== undefined
          ? angleChords(match[2], transformChord, interactive)
          : chordControl(transformChord(match[1]), interactive);
        addSegment(line, label, text.slice(match.index + match[0].length, end));
      });
    }
    sheet.append(line);
  }
  return sheet;
}

function renderSheet() {
  elements.key.value = transposeChord(currentSong.key);
  elements.reset.disabled = semitones === 0;
  elements.sheet.replaceChildren(makeChordSheet(currentSong.sheet, transposeChord, !lyricsOnly, lyricsOnly));
  const names = [...new Set(currentSong.sheet.split(/\r?\n/).flatMap(line => {
    const chordRow = prefixedChordRow(line);
    if (chordRow !== undefined) return chordRow.match(/\S+/g) || [];
    if (sectionHeading(line)) return [];
    return chordMarkers(line).flatMap(mark => mark[2] === undefined ? [mark[1]] : mark[2].trim().split(/\s+/).filter(Boolean));
  }).filter(chord => chord !== 'N.C.').map(transposeChord))];
  if (typeof renderChordReference === 'function') renderChordReference(lyricsOnly ? [] : names);
}

function renderRecommendations(song) {
  const artistNames = new Set(songArtists(song).map(songIdentity));
  const similar = browsableSongs().filter(other => other.id !== song.id &&
    songArtists(other).some(name => artistNames.has(songIdentity(name))));
  renderList(elements.recommendations, similar);
  elements['no-recommendations'].hidden = similar.length > 0;
}

function openSong(song) {
  showTool('book');
  pauseScroll();
  currentSong = song;
  elements['art-credit'].hidden = true;
  attachSongArtwork(elements['current-art'], song, elements['art-credit']);
  elements['song-search'].value = '';
  renderSongSearch();
  lyricsOnly = false;
  elements['song-lyrics'].setAttribute('aria-pressed', 'false');
  elements['song-setlist-picker'].hidden = true;
  elements['song-add-setlist'].setAttribute('aria-expanded', 'false');
  elements['song-setlist-status'].hidden = true;
  semitones = 0;
  elements.title.textContent = song.title;
  elements.artist.textContent = songCredit(song);
  elements["original-key"].textContent = song.key;
  renderSheet();
  renderRecommendations(song);
  elements.library.hidden = true;
  elements.song.hidden = false;
  resetYouTube();
  window.scrollTo(0, 0);
  elements.title.focus({ preventScroll: true });
}

function pauseScroll() {
  cancelAnimationFrame(frameId);
  frameId = 0;
  previousTime = undefined;
  elements.scroll.textContent = 'Auto-scroll';
}

function scrollFrame(time) {
  const maxScroll = document.documentElement.scrollHeight - window.innerHeight;
  if (window.scrollY >= maxScroll - 1) {
    pauseScroll();
    return;
  }
  // Preserve fractional movement at slow speeds while allowing manual scrolling.
  if (Math.abs(window.scrollY - scrollPosition) >= 2) scrollPosition = window.scrollY;
  const elapsed = Math.min(time - (previousTime ?? time), 50);
  scrollPosition += elapsed * scrollSpeed * 0.009;
  previousTime = time;
  window.scrollTo(0, scrollPosition);
  frameId = requestAnimationFrame(scrollFrame);
}

function mergeSongCatalog(base, changes) {
  const songs = new Map(base.songs.map(song => [song.id, song]));
  for (const song of changes.songs) songs.set(song.id, song);
  return { songs: [...songs.values()] };
}

function showCatalogStatus(message = '') {
  elements.status.textContent = [browsableSongs().length + ' songs', message].filter(Boolean).join(' · ');
}

async function loadCatalog() {
  elements.status.textContent = 'Loading song catalog…';
  try {
    catalog = { songs: await loadBrowserCatalog() };
    showCatalogStatus();
    renderSearch();
    return true;
  } catch (error) {
    elements.status.textContent = 'Could not load the song catalog. ' + error.message;
    return false;
  }
}

elements['open-manual'].addEventListener('click', () => {
  pauseScroll();
  elements['manual-dialog'].showModal();
});

elements['search-lyrics'].addEventListener('change', () => {
  const hint = elements['search-lyrics'].checked ? 'Search by lyric phrase' : 'Search by song title or artist';
  elements.search.placeholder = hint;
  elements.search.setAttribute('aria-label', hint);
  renderSearch();
});
elements.search.addEventListener('input', () => renderSearch());
elements['song-search'].addEventListener('input', renderSongSearch);
elements['song-search'].addEventListener('keydown', event => {
  if (event.key === 'Enter') elements['song-search-results'].querySelector('button')?.click();
  if (event.key === 'Escape') {
    elements['song-search'].value = '';
    renderSongSearch();
  }
});
function returnToLibrary() {
  pauseScroll();
  elements.song.hidden = true;
  resetYouTube();
  elements.library.hidden = false;
  elements.search.focus();
  window.scrollTo(0, 0);
}
for (const [id, bottom] of [['song-top', false], ['song-bottom', true]]) {
  elements[id].onclick = () => {
    pauseScroll();
    window.scrollTo(0, bottom ? document.documentElement.scrollHeight : 0);
  };
}
elements['song-print'].addEventListener('click', () => {
  pauseScroll();
  if (window.GuitarSongsAndroid) window.GuitarSongsAndroid.postMessage(JSON.stringify({ action: 'print' }));
  else window.print();
});
elements['song-lyrics'].addEventListener('click', () => {
  lyricsOnly = !lyricsOnly;
  elements['song-lyrics'].setAttribute('aria-pressed', String(lyricsOnly));
  renderSheet();
});
elements.down.addEventListener('click', () => { semitones--; renderSheet(); });
elements.up.addEventListener('click', () => { semitones++; renderSheet(); });
elements.reset.addEventListener('click', () => { semitones = 0; renderSheet(); });
let scrollSpeed = 3;
function changeSpeed(delta) {
  scrollSpeed = Math.max(1, Math.min(10, scrollSpeed + delta));
  elements['speed-value'].value = scrollSpeed;
  elements['speed-down'].disabled = scrollSpeed === 1;
  elements['speed-up'].disabled = scrollSpeed === 10;
}
elements['speed-down'].onclick = () => changeSpeed(-1);
elements['speed-up'].onclick = () => changeSpeed(1);
elements.scroll.addEventListener('click', () => {
  if (frameId) {
    pauseScroll();
  } else if (window.scrollY < document.documentElement.scrollHeight - window.innerHeight - 1) {
    scrollPosition = window.scrollY;
    elements.scroll.textContent = 'Pause';
    frameId = requestAnimationFrame(scrollFrame);
  }
});
document.addEventListener('visibilitychange', () => {
  if (document.hidden) pauseScroll();
});

function resetYouTube() {
  elements['youtube-frame'].replaceChildren();
  elements['song-youtube'].hidden = true;
  const videoId = !elements.song.hidden && navigator.onLine && youtubeVideoId(currentSong?.youtubeUrl);
  elements['youtube-load'].hidden = !videoId;
  elements['youtube-link'].hidden = !videoId;
  for (const id of ['youtube-link', 'youtube-fallback']) {
    if (videoId) elements[id].href = 'https://www.youtube.com/watch?v=' + videoId;
    else elements[id].removeAttribute('href');
  }
}

elements['youtube-load'].onclick = () => {
  const videoId = youtubeVideoId(currentSong?.youtubeUrl);
  if (!videoId || !navigator.onLine || elements.song.hidden) return;
  const section = elements['song-youtube'];
  if (section.hidden) {
    const iframe = element('iframe');
    iframe.title = 'YouTube video for ' + currentSong.title;
    iframe.allow = 'autoplay; encrypted-media; picture-in-picture';
    iframe.allowFullscreen = true;
    iframe.referrerPolicy = 'strict-origin-when-cross-origin';
    iframe.src = 'https://www.youtube.com/embed/' + videoId + '?controls=1&playsinline=1';
    elements['youtube-frame'].replaceChildren(iframe);
    section.hidden = false;
  }
  pauseScroll();
  elements['youtube-title'].focus({ preventScroll: true });
  section.scrollIntoView({ block: 'start' });
};

window.addEventListener('online', resetYouTube);
window.addEventListener('offline', resetYouTube);

renderSearch();
const catalogReady = loadCatalog();

new ResizeObserver(entries => {
  document.documentElement.style.setProperty('--header-height', entries[0].target.offsetHeight + 'px');
}).observe(document.querySelector('.site-header'));
