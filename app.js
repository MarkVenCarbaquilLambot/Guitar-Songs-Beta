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
function parseCatalog(raw) {
  const data = JSON.parse(raw);
  const ids = new Set();
  if (!Array.isArray(data?.songs)) {
    throw new Error('Invalid catalog format.');
  }
  for (const song of data.songs) {
    if (!song || !['id', 'title', 'artistId', 'artist', 'sheet'].every(
      field => typeof song[field] === 'string' && song[field].trim()
    ) || (song.key !== '' && !keyPattern.test(song.key)) || ids.has(song.id) ||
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

function savedShift(list, id) {
  const n = list?.shifts?.[id];
  return Number.isInteger(n) && Math.abs(n) < 12 ? n : 0;
}

function displayKey(song, shift = 0) {
  const step = shift % 12;
  if (song.key) return transposeChord(song.key, step, song.key);
  return step ? (step > 0 ? '+' : '−') + Math.abs(step) + ' st' : '—';
}

function transposeChord(chord, shift = semitones, key = currentSong.key || '') {
  const offset = shift % 12;
  if (!offset || chord === 'N.C.') return chord;
  const match = chord.match(/^([A-G][#b]?)(.*?)(?:\/([A-G][#b]?))?$/);
  if (!match) return chord;
  const [, root, quality, bass] = match;
  const target = transposeNote(key || root, offset, sharpNotes);
  const flatKeys = key.endsWith('m') ? ['D#', 'G#', 'A#'] : ['F', 'A#', 'D#', 'G#'];
  const notes = (key || root).includes('b') || flatKeys.includes(target) ? flatNotes : sharpNotes;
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
    if (list===elements.results && topList && !selectedArtist && !elements.search.value.trim() && songRanks.has(song))
      button.dataset.rank=songRanks.get(song);
    const info = element('span');
    info.append(element('span', 'song-name', song.title), element('span', 'song-meta', songCredit(song)));
    if (list === elements.results || list === elements.recommendations) {
      const cover = element('span', 'song-cover');
      cover.setAttribute('aria-hidden', 'true');
      let hash = 0;
      for (const char of song.artist + song.title) hash = (Math.imul(31, hash) + char.charCodeAt(0)) >>> 0;
      cover.style.setProperty('--hue', hash % 360);
      cover.dataset.pattern = hash % 4;
      attachSongArtwork(cover, song);
      button.append(cover);
    }
    button.append(info, element('span', 'song-key', song.key || '—'));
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
  if (query && !matches.length) {
    const row = element('li', 'no-chord-hit');
    const button = element('button', 'find-missing', 'Find chords online');
    button.type = 'button';
    button.onclick = () => onlineFinder.show('search', elements['song-search'].value);
    row.append(element('span', 'muted', 'No matching songs.'), button);
    list.append(row);
  }
}

let searchGeneration = 0;
let lyricResults;

async function renderSearch(page = 0) {
  const generation = ++searchGeneration;
  const query = normalizeSearch(elements.search.value);
  updateBrowseControls(query);
  const webAction = elements['find-missing'];
  webAction.hidden = true;
  for (const id of ['find-desktop', 'find-mobile']) elements[id].hidden = !query;
  if (!query && elements['desktop-search'].value) elements['desktop-search'].value = '';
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
  const artists = browseByArtist && !selectedArtist;
  if (selectedArtist) matches = matches.filter(song => songArtists(song).some(name => songIdentity(name) === songIdentity(selectedArtist)));
  let rows = artists ? artistGroups(matches, query) : matches;
  if (!query && !selectedArtist) {
    if (recentList) {
      const byId = new Map(matches.map(song => [song.id, song]));
      const viewed = recentIds.map(id => byId.get(id)).filter(Boolean);
      rows = artists ? artistGroups(viewed, '', true, rows) : viewed;
    } else if (topList) {
      rows = matchChart(rows, artists);
    }
  }
  const pageSize = 100;
  const total = rows.length;
  const visible = rows.slice(page * pageSize, (page + 1) * pageSize);
  elements.results.style.counterReset = 'row ' + page * pageSize;
  elements.results.style.setProperty('--rows-3', Math.ceil(visible.length / 3));
  elements.results.style.setProperty('--rows-2', Math.ceil(visible.length / 2));
  if (artists) renderArtistRows(visible);
  else renderList(elements.results, visible);
  elements['catalog-pagination'].hidden = total <= pageSize;
  elements['catalog-previous'].disabled = page === 0;
  elements['catalog-next'].disabled = (page + 1) * pageSize >= total;
  elements['catalog-page'].textContent = (page + 1) + ' / ' + Math.max(1, Math.ceil(total / pageSize));
  elements['catalog-previous'].onclick = () => renderSearch(page - 1);
  elements['catalog-next'].onclick = () => renderSearch(page + 1);
  if (query && !total) {
    webAction.hidden = false;
    elements['missing-query'].textContent = 'No local matches for “' + elements.search.value.trim().slice(0, 100) + '”';
    return;
  }
  if (!total && !(topList && !query && !selectedArtist && !chart.length)) {
    const message = query ? 'No matches for this search.' : recentList && !selectedArtist ? 'Open a song to see it here.' : topList && chart.length && !selectedArtist ? 'No chart matches in the selected catalog.' : 'No songs in the selected catalog. Enable a default set or add songs in Settings.';
    elements.results.append(element('li', 'muted', message));
  }
}

let selectedArtist = '';
let recentList = false;
let topList = true;
let listChosen = false;
let chartLoading = true;
let chartFresh = false;
let lastChartCheck = 0;
let chartDate = '';
let chart = [];
const recentKey = 'guitar-songs.recent:' + catalogRoot.pathname;
let recentIds = [];
try {
  const stored = JSON.parse(localStorage.getItem(recentKey));
  if (Array.isArray(stored)) recentIds = stored.filter(id => typeof id === 'string');
} catch {}

function rememberSong(id) {
  recentIds = [id, ...recentIds.filter(other => other !== id)].slice(0, 500);
  try { localStorage.setItem(recentKey, JSON.stringify(recentIds)); } catch {}
}

function artistGroups(songs, query, inViewOrder = false, allGroups = []) {
  const groups = new Map();
  for (const song of songs) {
    for (const name of new Set(songArtists(song))) {
      if (query && !elements['search-lyrics'].checked && !normalizeSearch(name).includes(query)) continue;
      const key = songIdentity(name);
      if (!groups.has(key)) groups.set(key, {name, count: 0});
      groups.get(key).count++;
    }
  }
  if (inViewOrder) {
    const all = new Map(allGroups.map(group => [songIdentity(group.name), group]));
    return [...groups.keys()].map(key => all.get(key));
  }
  return [...groups.values()].sort((a,b) => songOrder.compare(a.name,b.name));
}

function artistInitials(name) {
  return name.trim().split(/\s+/).slice(0, 2).map(word => Array.from(word)[0]).join('').toUpperCase();
}

function renderArtistRows(groups) {
  renderList(elements.results, []);
  for (const group of groups) {
    const item = element('li');
    const button = element('button','song-link');
    const cover = element('span','song-cover artist-cover');
    cover.dataset.initial = artistInitials(group.name);
    cover.style.setProperty('--avatar-hue', [...group.name].reduce((sum, char) => sum + char.codePointAt(0), 0) % 360);
    attachSongArtwork(cover, {artist:group.name,title:''});
    const info = element('span');
    info.append(element('span','song-name',group.name),element('span','song-meta', group.count + (group.count === 1 ? ' song' : ' songs')));
    button.append(cover, info);
    button.onclick = () => openArtist(group.name);
    item.append(button);
    elements.results.append(item);
  }
}

function updateBrowseControls(query) {
  const label = browseByArtist ? 'Artists' : 'Songs';
  elements.results.setAttribute('aria-label', selectedArtist ? selectedArtist + ' songs' : label);
  elements['primary-list'].textContent = 'All ' + label;
  elements['top-list'].textContent = 'Top 100 ' + label;
  elements['top-list'].hidden = !!selectedArtist;
  elements['top-list'].setAttribute('aria-pressed', !query && topList);
  const note = elements['chart-note'];
  elements['chart-info'].hidden = !topList || !!selectedArtist || !!query;
  elements['chart-refresh'].disabled = chartLoading;
  elements['full-chart'].hidden = !chart.length;
  note.title = 'Apple Music · '+chartCountryName()+' · Chart update date';
  const date = chartDate && new Date(chartDate).toLocaleDateString('en-US',{month:'short',day:'numeric',year:'numeric'});
  note.textContent = chartCountryName()+' · '+(chart.length ?
    (chartLoading?'Checking · ':chartFresh?'':'Saved · ')+date :
    chartLoading?'Checking chart…':'Chart unavailable. Try again online.');
  elements['primary-list'].hidden = elements['recent-list'].hidden = !!selectedArtist;
  elements['recent-list'].setAttribute('aria-pressed', !query && recentList);
  elements['primary-list'].setAttribute('aria-pressed', !query && !recentList && !topList);
  elements['sort-artist'].setAttribute('aria-pressed',browseByArtist);
  elements['sort-song'].setAttribute('aria-pressed',!browseByArtist);
  elements['artist-heading'].hidden = elements['artist-songs-heading'].hidden = !selectedArtist;
  elements['sort-song'].closest('.catalog-modes').hidden = !!selectedArtist;
  elements.library.classList.toggle('artist-grid', browseByArtist && !selectedArtist);
  const avatar = elements['artist-avatar'];
  if (avatar.dataset.artist !== selectedArtist) {
    avatar.dataset.artist = selectedArtist;
    avatar.dataset.initial = artistInitials(selectedArtist);
    if (selectedArtist) attachSongArtwork(avatar, {artist:selectedArtist,title:''});
  }
  elements['artist-name'].textContent = selectedArtist;
  elements['artist-songs-heading'].textContent = selectedArtist + ' Songs';
  elements.library.classList.toggle('artist-page', Boolean(selectedArtist));
  const hint = elements['search-lyrics'].checked ? 'Search by lyric phrase' : selectedArtist ? 'Search artist songs' : browseByArtist ? 'Search artists' : 'Search by song title or artist';
  elements.search.placeholder = hint;
  elements.search.setAttribute('aria-label', hint);
}

function setBrowseMode(artists) {
  selectedArtist = '';
  browseByArtist = artists;
  recentList = false;
  topList = true;
  listChosen = false;
  elements.search.value = '';
  renderSearch();
}
function openArtist(name) {
  selectedArtist = name;
  browseByArtist = true;
  elements.search.value = '';
  returnToLibrary();
  elements['artist-name'].focus({preventScroll:true});
}
elements['sort-song'].onclick = () => setBrowseMode(false);
elements['sort-artist'].onclick = elements['artists-back'].onclick = () => setBrowseMode(true);
for (const id of ['top-list','primary-list','recent-list']) elements[id].onclick = () => {
  listChosen = true;
  recentList = id === 'recent-list';
  topList = id === 'top-list';
  if (topList && !chartLoading && (!chartFresh || Date.now()-lastChartCheck>3600000)) refreshChart();
  elements.search.value = '';
  renderSearch();
};

function chartKey(value) {
  return normalizeSearch(value).replace(/[^\p{L}\p{N}]/gu, '');
}
function chartIndex(rows, artists) {
  const index = new Map();
  for (const row of rows) {
    const names = artists ? [row.name] : songArtists(row);
    for (const name of names) {
      const key = artists ? chartKey(name) : chartKey(name) + '/' + chartKey(row.title);
      if (!index.has(key)) index.set(key,row);
    }
  }
  return index;
}
const songRanks = new WeakMap();
function matchChart(rows, artists) {
  const index=chartIndex(rows,artists);
  const hits = new Set();
  for (const [i,entry] of chart.entries()) {
    const key = chartKey(entry.artist_name) + (artists ? '' : '/' + chartKey(entry.song_name));
    const hit=index.get(key);
    if(hit && !hits.has(hit)) {
      if(!artists) songRanks.set(hit,i+1);
      hits.add(hit);
    }
  }
  return [...hits];
}

const countrySelect=elements['chart-country'];
const countryKey='guitar-songs.chart-country:'+catalogRoot.pathname;
try {countrySelect.value=localStorage.getItem(countryKey)||'ph'} catch {}
if(!countrySelect.value) countrySelect.value='ph';
const chartCountryName=()=>countrySelect.selectedOptions[0].textContent;
const chartUrl=()=> 'https://rss.marketingtools.apple.com/api/v2/'+countrySelect.value+'/music/most-played/100/songs.json';
const chartCache=()=>countryKey+':'+countrySelect.value;
function parseChart(data) {
  const feed=data.feed;
  return {source:chartUrl(),country:feed.country.toLowerCase(),retrieved:new Date(feed.updated).toISOString(),
    rows:feed.results.map(r=>({artist_name:r.artistName,song_name:r.name}))};
}
function validChart(value) {
  return value?.source === chartUrl() && value.country===countrySelect.value && Number.isFinite(Date.parse(value.retrieved)) &&
    Array.isArray(value.rows) && value.rows.length === 100 &&
    value.rows.every(row => typeof row?.artist_name === 'string' && row.artist_name.trim() &&
      typeof row.song_name === 'string' && row.song_name.trim());
}
function adoptChart(value) {
  if (!validChart(value) || (chartDate && Date.parse(value.retrieved) < Date.parse(chartDate))) return;
  chart = value.rows;
  chartDate = value.retrieved;
}
function restoreChart(){
  chartDate='';
  chart=[];
  try {adoptChart(JSON.parse(localStorage.getItem(chartCache())))} catch {}
}
restoreChart();
countrySelect.onchange=()=>{
  try {localStorage.setItem(countryKey,countrySelect.value)} catch {}
  restoreChart();
  if(!listChosen) topList=true;
  refreshChart();
  renderSearch();
};
let chartGeneration = 0;
async function refreshChart() {
  const generation = ++chartGeneration;
  chartLoading = true;
  chartFresh = false;
  lastChartCheck = Date.now();
  updateBrowseControls(normalizeSearch(elements.search.value));
  const country=countrySelect.value;
  const live=chartUrl();
  const snapshot='backend/charts/'+country+'.json';
  async function readChart(url) {
    try {
      const res=await fetch(url,{cache:'no-store',credentials:'omit',signal:AbortSignal.timeout(url===snapshot?6000:25000)});
      if (!res.ok) return false;
      const value=url===live ? parseChart(await res.json()) : await res.json();
      if (generation!==chartGeneration || !validChart(value)) return false;
      const old=chartDate;
      adoptChart(value);
      if(chartDate!==value.retrieved) return false;
      if (url!==snapshot) chartFresh=navigator.onLine;
      try { localStorage.setItem(chartCache(),JSON.stringify(value)); } catch {}
      if (old!==chartDate && topList && !elements.search.value && !selectedArtist) renderSearch();
      return true;
    } catch {return false;}
  }
  const saved=readChart(snapshot);
  if (navigator.onLine && !(await readChart('api/top-chords?country='+country)) && generation===chartGeneration && navigator.onLine)
    await readChart(live);
  await saved;
  if (generation !== chartGeneration) return;
  chartLoading = false;
  if (!listChosen) topList = true;
  if(!elements.search.value && !selectedArtist && topList) renderSearch();
  else updateBrowseControls(normalizeSearch(elements.search.value));
}
elements['full-chart'].onclick=()=>{
  elements['chart-heading'].textContent='Top 100 · '+chartCountryName();
  const index=chartIndex(browsableSongs(),false);
  const rows=elements['chart-rows'];
  rows.replaceChildren();
  const dialog=elements['chart-dialog'];
  let count=0;
  for(const entry of chart) {
    const song=index.get(chartKey(entry.artist_name)+'/'+chartKey(entry.song_name));
    const li=element('li');
    const label=element(song?'button':'span','chart-track',entry.song_name+' · '+entry.artist_name);
    if(song) {
      count++;
      label.onclick=()=>{dialog.close();openSong(song)};
    } else label.append(element('small','muted','Outside selected catalog'));
    li.append(label);
    rows.append(li);
  }
  elements['chart-summary'].textContent='Apple Music · '+new Date(chartDate).toLocaleDateString('en-US',{dateStyle:'medium'})+
    ' · '+count+' of '+chart.length+' entries available in the selected catalog. Artists are ordered by first appearance.';
  dialog.showModal();
  dialog.scrollTop=0;
};
elements['chart-refresh'].onclick=refreshChart;
function checkChartAge() {
  if(!document.hidden && !chartLoading && navigator.onLine &&
    (Date.now()-lastChartCheck>=3600000 || new Date(lastChartCheck).toDateString()!==new Date().toDateString())) refreshChart();
}
document.addEventListener('visibilitychange',checkChartAge);
setInterval(checkChartAge,60000);
window.addEventListener('online', refreshChart);
window.addEventListener('offline', refreshChart);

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
  segment.append(label, element('span', lyric.trim() ? 'chord-lyric' : 'chord-lyric blank', lyric));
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
  const custom = text.match(/^\{([^{}]+)\}$/);
  if (custom) return custom;
  // Standalone headings only. A chord such as [C] must remain a chord.
  const name = text.replace(/\s*[:;|–-]$/, '').replace(/^\[([^\[\]]+)\]$/, '$1').trim();
  return name.match(/^((?:intro(?:duction)?|verse|(?:pre|post)[- ]?chorus|chorus|chrous|bridge|outro|instrumental(?: break)?|pre[- ]?refrain|refrain|interlude|(?:guitar |piano |drum |bass )?solos?|break(?:down)?|link|tag|coda|hook|theme|ad[- ]?lib|ending|rap)(?:\s*(?:\d+|i{1,3}|iv|vi{0,3}|ix|x))?(?:\s+x\d+)?)$/i);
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
  elements.key.value = displayKey(currentSong, semitones);
  elements.key.title = currentSong.key ? 'Current key' : 'Unknown original key. Transposition is shown in semitones.';
  elements['card-key'].title = elements.key.title;
  elements['card-key'].textContent = elements.key.value;
  elements.reset.disabled = semitones === 0;
  const content = makeChordSheet(currentSong.sheet, transposeChord, !lyricsOnly, lyricsOnly);
  const sections = document.createDocumentFragment();
  let card, tabLines;
  for (const line of [...content.children]) {
    if (!card && line.classList.contains('chord-space')) continue;
    if (!card || line.tagName === 'H2') {
      card = element('div', 'sheet-section');
      sections.append(card);
    }
    if (line.classList.contains('chord-line') && /^\s*[eEADGB]\s*\|[-|0-9xXhHpPbBrR/\\~ ]+/.test(line.textContent)) {
      if (!tabLines) {
        tabLines = element('pre', 'tab-lines');
        card.append(tabLines);
      }
      tabLines.append(document.createTextNode(line.textContent + '\n'));
    } else {
      tabLines = undefined;
      card.append(line);
    }
  }
  elements.sheet.replaceChildren(sections);
  songReader.sheetChanged();
  const names = [...new Set(currentSong.sheet.split(/\r?\n/).flatMap(line => {
    const chordRow = prefixedChordRow(line);
    if (chordRow !== undefined) return chordRow.match(/\S+/g) || [];
    if (sectionHeading(line)) return [];
    return chordMarkers(line).flatMap(mark => mark[2] === undefined ? [mark[1]] : mark[2].trim().split(/\s+/).filter(Boolean));
  }).filter(chord => chord !== 'N.C.').map(name => transposeChord(name)))];
  if (typeof renderChordReference === 'function') renderChordReference(lyricsOnly ? [] : names);
}

function renderRecommendations(song) {
  const artistNames = new Set(songArtists(song).map(songIdentity));
  const similar = browsableSongs().filter(other => other.id !== song.id &&
    songArtists(other).some(name => artistNames.has(songIdentity(name))));
  renderList(elements.recommendations, similar);
  elements['no-recommendations'].hidden = similar.length > 0;
}

function openSong(song, shift = 0) {
  showTool('book');
  pauseScroll();
  currentSong = song;
  songReader.open(song);
  songAudio.open(song);
  const art = elements['current-art'];
  attachSongArtwork(art, {artist:song.artist, title:''});
  let hue = 2166136261;
  for (const char of String(song.id || song.artist + song.title)) hue = Math.imul(hue ^ char.charCodeAt(0), 16777619);
  art.parentElement.style.setProperty('--song-hue', String((hue >>> 0) % 360));
  elements['song-search'].value = '';
  renderSongSearch();
  lyricsOnly = false;
  elements['song-lyrics'].setAttribute('aria-pressed', 'false');
  elements['song-setlist-picker'].hidden = true;
  elements['song-add-setlist'].setAttribute('aria-expanded', 'false');
  elements['song-setlist-status'].hidden = true;
  semitones = Number.isInteger(shift) ? shift % 12 : 0;
  elements.title.textContent = song.title;
  elements.title.title = song.title;
  elements.artist.replaceChildren();
  songArtists(song).forEach((name, index) => {
    if (index) elements.artist.append(', ');
    const link = element('button', 'artist-link', name);
    link.onclick = () => openArtist(name);
    elements.artist.append(link);
  });
  rememberSong(song.id);
  elements["original-key"].textContent = song.key || 'Unknown';
  renderSheet();
  renderRecommendations(song);
  elements.library.hidden = true;
  elements.song.hidden = false;
  resetYouTube();
  window.scrollTo(0, 0);
  elements.title.focus({ preventScroll: true });
}

function pauseScroll() {
  songReader.pause();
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
    window.dispatchEvent(new Event('catalog-loaded'));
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
  songAudio.close();
  songReader.close();
  resetYouTube();
  elements.library.hidden = false;
  renderSearch();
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
function youtubeSearchUrlForSong(song) {
  return 'https://www.youtube.com/results?search_query=' + encodeURIComponent(song.title + ' ' + songCredit(song));
}

async function openYouTubeInBrave(searchUrl, songLabel) {
  let isBrave = false;
  try {
    if (navigator.brave && typeof navigator.brave.isBrave === 'function') {
      isBrave = await navigator.brave.isBrave();
    }
  } catch {}
  if (isBrave) {
    window.open(searchUrl, '_blank', 'noopener,noreferrer');
    return;
  }
  const ua = navigator.userAgent || '';
  const isAndroid = /Android/i.test(ua);
  const isIOS = /iPad|iPhone|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const braveOpenUrl = 'brave://open-url?url=' + encodeURIComponent(searchUrl);

  if (isAndroid) {
    const intentUrl = 'intent://' + searchUrl.replace(/^https?:\/\//, '') +
      '#Intent;scheme=https;package=com.brave.browser;S.browser_fallback_url=' +
      encodeURIComponent('https://play.google.com/store/apps/details?id=com.brave.browser') + ';end';
    window.location.href = intentUrl;
    return;
  }

  const dialog = elements['brave-required-dialog'];
  const openBtn = elements['brave-open-intent'];
  const copyBtn = elements['brave-copy-link'];
  const downloadBtn = elements['brave-download-link'];
  const copyStatus = elements['brave-copy-status'];
  elements['brave-song-label'].textContent = songLabel;
  openBtn.href = braveOpenUrl;
  downloadBtn.href = isIOS ? 'https://apps.apple.com/app/brave-private-web-browser/id1052879175' : 'https://brave.com/download/';
  copyStatus.hidden = true;
  copyBtn.onclick = async () => {
    try {
      await navigator.clipboard.writeText(searchUrl);
      copyStatus.textContent = 'YouTube search link copied. Paste it in Brave Browser.';
    } catch {
      copyStatus.textContent = searchUrl;
    }
    copyStatus.hidden = false;
  };

  if (isIOS) {
    window.location.href = braveOpenUrl;
    setTimeout(() => {
      if (!document.hidden && dialog && !dialog.open) dialog.showModal();
    }, 1400);
    return;
  }
  if (dialog) dialog.showModal();
}

function resetYouTube() {
  elements['youtube-frame'].replaceChildren();
  elements['song-youtube'].hidden = true;
  const videoId = !elements.song.hidden && youtubeVideoId(currentSong?.youtubeUrl);
  elements['youtube-load'].hidden = !videoId || !navigator.onLine;
  const link = elements['youtube-link'];
  link.hidden = elements.song.hidden || !currentSong;
  link.target = '_blank';
  link.title = 'Search YouTube in Brave';
  link.setAttribute('aria-label', link.title);
  if (currentSong) link.href = youtubeSearchUrlForSong(currentSong);
  else link.removeAttribute('href');
  if (videoId) elements['youtube-fallback'].href = 'https://www.youtube.com/watch?v=' + videoId;
  else elements['youtube-fallback'].removeAttribute('href');
}

elements['youtube-link'].addEventListener('click', event => {
  if (!currentSong) return;
  event.preventDefault();
  openYouTubeInBrave(youtubeSearchUrlForSong(currentSong), currentSong.title + ' — ' + songCredit(currentSong));
});

elements['youtube-load'].onclick = () => {
  const videoId = youtubeVideoId(currentSong?.youtubeUrl);
  if (!videoId || !navigator.onLine || elements.song.hidden) return;
  songAudio.pause();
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
refreshChart();

new ResizeObserver(entries => {
  document.documentElement.style.setProperty('--header-height', entries[0].target.offsetHeight + 'px');
}).observe(document.querySelector('.site-header'));

// Sync desktop header search bar with library search controls
(() => {
  const dSearch = elements['desktop-search'];
  const dLyrics = elements['desktop-search-lyrics'];
  const dSetlists = elements['desktop-guest-setlists'];
  if (!dSearch || !dLyrics || !dSetlists) return;

  dSearch.value = elements.search.value;
  dLyrics.checked = elements['search-lyrics'].checked;

  dSearch.addEventListener('input', () => {
    elements.search.value = dSearch.value;
    if (typeof showTool === 'function' && activeTool !== 'book') showTool('book');
    if (!elements.song.hidden) returnToLibrary();
    renderSearch();
    dSearch.focus({ preventScroll: true });
  });
  elements.search.addEventListener('input', () => {
    if (dSearch.value !== elements.search.value) dSearch.value = elements.search.value;
  });

  dLyrics.addEventListener('change', () => {
    elements['search-lyrics'].checked = dLyrics.checked;
    elements['search-lyrics'].dispatchEvent(new Event('change'));
    if (typeof showTool === 'function' && activeTool !== 'book') showTool('book');
    if (!elements.song.hidden) returnToLibrary();
  });
  elements['search-lyrics'].addEventListener('change', () => {
    if (dLyrics.checked !== elements['search-lyrics'].checked) dLyrics.checked = elements['search-lyrics'].checked;
  });

  dSetlists.addEventListener('click', () => elements['guest-setlists'].click());
})();
