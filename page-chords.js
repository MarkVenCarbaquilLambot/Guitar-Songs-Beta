'use strict';

// Static hosting. Only the artist/title index ships with the app. A preview
// retrieves its numbered chart directly from the dataset viewer, without a proxy.
const pageChords = (() => {
  const dataset = 'jammai/chords_and_lyrics';
  const source = 'Chords & Lyrics on Hugging Face';
  const provider = 'jammai';
  const indexFile = 'backend/online-index/titles-1044afa7.json';
  let index;
  const key = s => normalizeSearch(s).replace(/&/g, 'and').replace(/[^\p{L}\p{N}]/gu, '');
  const cleanTitle = title => title.replace(/\s*\(ver\.\s*\d+\)\s*$/i, '').trim() || title.trim();

  async function load(signal) {
    if (index) return index;
    try {
      const res = await fetch(indexFile, {signal});
      if (!res.ok) throw new Error();
      const entries = await res.json();
      signal.throwIfAborted();
      // Each run stores the first row number, artist and successive titles.
      // A null holds the place of a row that has no playable chord symbols.
      index = entries.map(([first, artist, titles]) => ({
        first, artist, name:key(artist), titles, keys:titles.map(t => t && key(cleanTitle(t)))
      }));
      return index;
    } catch (err) {
      signal.throwIfAborted();
      throw new Error('Cannot load the online song index. Check your connection or use a chord site below.');
    }
  }

  function track(entry, i) {
    return {source, provider, artist:entry.artist, title:cleanTitle(entry.titles[i]), path:entry.first + i};
  }

  async function search({kind, query}, signal) {
    const term = key(query);
    if (!term) throw new Error('Enter a song title or artist name.');
    const artists = await load(signal);
    const matches = [];
    for (const [path, entry] of artists.entries()) {
      const {artist, name, keys} = entry;
      if (kind === 'artist') {
        if (name.includes(term) && keys.some(Boolean)) {
          matches.push({artist, source, provider, path, score:name === term ? 0 : name.startsWith(term) ? 1 : 2});
        }
        continue;
      }
      const byArtist = name.includes(term);
      const combined = term.length > name.length && (term.startsWith(name) || term.endsWith(name));
      for (let i = 0; i < keys.length; i++) {
        const title = keys[i];
        if (!title) continue;
        let score;
        if (title === term || (combined && (term === name+title || term === title+name || term === title+'by'+name))) score = 0;
        else if (title.startsWith(term)) score = 1;
        else if (title.includes(term)) score = 2;
        else if (byArtist) score = name === term ? 3 : 5;
        else if (combined && ((title+name).includes(term) || (name+title).includes(term))) score = 4;
        else continue;
        matches.push({...track(entry,i),score});
      }
    }
    matches.sort((a,b) => a.score-b.score);
    return {results:matches.slice(0,100), limited:matches.length > 100};
  }

  // The two line maps are strings containing Python literals. Read only the
  // allowed integer keys, quoted strings and lists. Never run remote code.
  function lineMap(raw, chords) {
    if (typeof raw !== 'string' || raw.length > 100000) throw new Error('Invalid line data.');
    const token = /\s*(\d+|[{}\[\],:]|'(?:[^'\\]|\\.)*'|"(?:[^"\\]|\\.)*")/gy;
    let next;
    function advance() { next = token.exec(raw)?.[1]; }
    function take(value) {
      if (next !== value) throw new Error('Incomplete chart.');
      advance();
    }
    function string() {
      if (!next || !/^['"]/.test(next)) throw new Error('Expected chart text.');
      const value = next.slice(1,-1).replace(/\\(x[\da-f]{2}|u[\da-f]{4}|U[\da-f]{8}|.)/gi, (_, esc) =>
        esc.length > 1 ? String.fromCodePoint(parseInt(esc.slice(1),16)) : ({n:'\n',r:'\r',t:'\t'}[esc] ?? esc));
      advance();
      return value;
    }
    const lines = new Map();
    advance();
    take('{');
    while (next !== '}') {
      if (!/^\d+$/.test(next)) throw new Error('Missing line number.');
      const n = Number(next);
      advance();
      take(':');
      if (chords) {
        const row = [];
        take('[');
        while (next !== ']') {
          row.push(string());
          if (next !== ']') take(',');
        }
        take(']');
        lines.set(n,row);
      } else lines.set(n,string());
      if (next !== '}') take(',');
    }
    if (raw.slice(token.lastIndex).trim()) throw new Error('Unexpected chart data.');
    return lines;
  }

  // Convert Harte qualities and scale-degree basses to the reader's notation.
  const qualities = new Map(Object.entries({
    maj:'', min:'m', minmaj7:'mMaj7', maj6:'6', min6:'m6', min7:'m7', min9:'m9',
    hdim7:'m7b5', 'maj(9)':'add9', 'min(9)':'madd9', 'maj(4)':'add4', 'maj(2)':'add2',
    '(2,5)':'sus2', '(*3,5)':'5', '(*3,*5)':'(no3,no5)', 'sus4(b7)':'7sus4',
    'aug(b7)':'7#5', '9(11)':'11', '9(11,13)':'13', 'min9(11)':'m11', 'maj6(9)':'6/9'
  }));
  const steps = [0,2,4,5,7,9,11];
  const accidentals = s => [...s].reduce((v,c) => v + (c === '#' ? 1 : -1),0);
  function chordOf(token) {
    if (token === 'N') return 'N.C.';
    const parsed = /^([A-G])([b#]*):([a-zA-Z0-9*(),#b]+)(?:\/([b#]*)(\d+))?$/.exec(token);
    if (!parsed) throw new Error('Unknown chord.');
    const [,note,acc,quality,alter,degree] = parsed;
    const pitch = naturalNotes[note] + accidentals(acc);
    const spelling = acc.includes('b') ? flatNotes : sharpNotes;
    const root = acc.length > 1 ? spelling[(pitch+12)%12] : note + acc;
    let symbol = root + (qualities.get(quality) ?? quality.replace(/^min/,'m').replace(/^maj\(/,'('));
    if (degree) {
      const bass = (pitch + steps[(Number(degree)-1)%7] + accidentals(alter) + 24)%12;
      const letter = 'CDEFGAB'[('CDEFGAB'.indexOf(note)+Number(degree)-1)%7];
      const delta = (bass - naturalNotes[letter] + 12)%12;
      symbol += '/' + (delta === 0 ? letter : delta === 1 ? letter+'#' : delta === 11 ? letter+'b' : spelling[bass]);
    }
    return symbol;
  }

  function chartText(row) {
    const chords = lineMap(row.verse_to_harte_chords,true);
    const lyrics = lineMap(row.verse_to_lyrics,false);
    const numbers = new Set([...chords.keys(), ...lyrics.keys()]);
    const out = [];
    let playable = false;
    for (const n of [...numbers].sort((a,b) => a-b)) {
      if (chords.has(n)) {
        const line = chords.get(n).map(chordOf);
        if (line.some(c => c !== 'N.C.')) playable = true;
        if (line.length) out.push('<' + line.join('    ') + '>');
      }
      if (lyrics.has(n)) {
        const text = lyrics.get(n).trim();
        const heading = sectionHeading(text);
        out.push(heading ? '{' + heading[1] + '}' : text);
      }
    }
    const sheet = out.join('\n').replace(/\n{3,}/g,'\n\n').trim();
    if (!playable || sheet.length > 32767) throw new Error('Chart unavailable.');
    return sheet;
  }

  async function getRows(start, count, signal) {
    const params = new URLSearchParams({dataset,config:'default',split:'train',offset:start,length:count});
    const controller = new AbortController();
    const cancel = () => controller.abort();
    signal.throwIfAborted();
    signal.addEventListener('abort',cancel,{once:true});
    const timer = setTimeout(cancel,18000);
    try {
      const res = await fetch('https://datasets-server.huggingface.co/rows?' + params, {
        signal:controller.signal, credentials:'omit', referrerPolicy:'no-referrer'
      });
      if (!res.ok) throw new Error();
      const {rows} = await res.json();
      return new Map(rows.map(item => [item.row_idx,item]));
    } catch {
      signal.throwIfAborted();
      throw Object.assign(new Error('The chart service is unavailable. Retry later or use a chord site below.'),{blocked:true});
    } finally {
      clearTimeout(timer);
      signal.removeEventListener('abort',cancel);
    }
  }

  // Group adjacent rows in an artist batch. Keep fetched pages only for that job.
  const batches = new WeakMap();
  function batch(rows, signal) {
    const paths = rows.flatMap(row => row.variants.map(v => v.path)).sort((a,b) => a-b);
    const pages = new Map();
    let page;
    for (const path of paths) {
      if (!page || path-page.first >= 50 || path-page.last > 3) page = {first:path};
      page.last = path;
      pages.set(path,page);
    }
    batches.set(signal,pages);
  }
  async function preview({path},signal) {
    if (!navigator.onLine) throw Object.assign(new Error('Go online to load this chart.'),{blocked:true});
    const page = batches.get(signal)?.get(path) || {first:path,last:path};
    page.data ||= getRows(page.first,page.last-page.first+1,signal);
    const item = (await page.data).get(path);
    signal.throwIfAborted();
    const entry = index.find(a => path >= a.first && path < a.first+a.titles.length);
    if (!entry || !item || item.truncated_cells?.length || item.row.artist_name !== entry.artist ||
        item.row.song_name !== entry.titles[path-entry.first]) {
      throw new Error('This chart has changed or is incomplete. Try a chord site below.');
    }
    try {
      return {sheet:chartText(item.row), sourceUrl:'https://huggingface.co/datasets/'+dataset+'/viewer/default/train?row='+path};
    } catch {
      throw new Error('This chart could not be read. Try another listing or paste chords.');
    }
  }

  async function request(route,data,signal) {
    if (route === 'search') return search(data,signal);
    if (route === 'artist') {
      const entry = index[data.path];
      return {results:entry.titles.flatMap((t,i) => t ? [track(entry,i)] : []),more:false};
    }
    if (route === 'preview') return preview(data,signal);
    throw new Error('Unknown chord request.');
  }
  // Keep the source's line order rather than guessing where syllables begin.
  function formatPaste(text) {
    const chord = /^(?:N\.C\.|[A-G][#b]?(?:maj|min|m|M|sus|dim|aug|add|dom|[-+°Δø]|[#b]?\d|\([#b]?\d+\))*(?:\/[A-G][#b]?)?)$/;
    return text.replace(/\r\n?/g,'\n').replace(/\[\/?tab\]/gi,'').replace(/\[ch\](.*?)\[\/ch\]/gi,'<$1>')
      .split('\n').map(line => {
        const heading = sectionHeading(line);
        if (heading) return '{' + heading[1] + '}';
        const parts = line.trim().replace(/[♯♭]/g,c => c === '♯' ? '#' : 'b')
          .replace(/\[([^\]]+)\]|<([^>]+)>/g,' $1$2 ').split(/[\s|]+/).filter(Boolean);
        return parts.length && parts.every(part => chord.test(part)) ? '<' + parts.join('    ') + '>' : line.trimEnd();
      }).join('\n').trim();
  }
  return {request,batch,formatPaste};
})();
