'use strict';

window.onlineChords = (() => {
  const EXPLORER = 'https://www.guitartabsexplorer.com';
  const ULTIMATE = 'https://www.ultimate-guitar.com';
  const TABS = 'https://tabs.ultimate-guitar.com';
  const ALLOWED_HOSTS = new Set([
    new URL(EXPLORER).hostname,
    new URL(ULTIMATE).hostname,
    new URL(TABS).hostname,
    'html.duckduckgo.com',
    'www.setlist.fm',
    'setlist.fm'
  ]);
  const SOURCES = { gte: 'GuitarTabsExplorer', ug: 'Ultimate Guitar' };
  const MAX_PAGE = 8_000_000;

  const PROXY_BUILDERS = [
    url => 'https://api.allorigins.win/raw?url=' + encodeURIComponent(url),
    url => 'https://corsproxy.io/?url=' + encodeURIComponent(url),
    url => 'https://api.codetabs.com/v1/proxy?quest=' + encodeURIComponent(url)
  ];

  const CHORD_SRC = "[A-G][#b]?(?:maj|min|M|m|dim|aug|sus|add|dom|Δ|°|ø|\\+|-|[#b]?\\d+|\\([#b]?\\d+\\))*(?:/[A-G][#b]?)?";
  const CHORD = new RegExp('^' + CHORD_SRC + '$');
  const CHORD_EXACT = new RegExp('^' + CHORD_SRC + '$');
  const SECTION = /^\[?(intro|verse|pre[- ]chorus|chorus|bridge|interlude|instrumental|solo|outro|refrain|hook)(\s+\d+)?\]?:?$/i;
  const LABEL = /^\s*(song title|title|artist|original key|key of the song|key)\s*:\s*(.+?)\s*$/i;

  function makeError(message, status = 400, blocked = false) {
    return Object.assign(new Error(message), { status, blocked });
  }

  function clean(value) {
    return String(value || '').replace(/\s+/g, ' ').trim();
  }

  function cleanTitle(value) {
    return clean(value)
      .replace(/[\s\u{1F3AC}\uFE0F]+$/u, '')
      .replace(/\s*\(?ver(?:sion)?\.?\s*\d+\)?\s*$/i, '')
      .trim();
  }

  function normalizedKey(value) {
    const raw = String(value || '').replace(/♯/g, '#').replace(/♭/g, 'b').trim();
    const match = raw.match(/^([a-g])([#b]?)(?:\s*(major|minor|maj|min|m))?$/i);
    if (!match) return '';
    const quality = match[3] || '';
    const minor = ['m', 'minor', 'min'].includes(quality.toLowerCase()) && quality !== 'M';
    return match[1].toUpperCase() + match[2] + (minor ? 'm' : '');
  }

  function decodeHtmlEntities(str) {
    const textarea = document.createElement('textarea');
    textarea.innerHTML = str;
    return textarea.value;
  }

  function expandTabs(str, width = 4) {
    return str.replace(/[^\n]*/g, line => {
      let col = 0;
      let out = '';
      for (const ch of line) {
        if (ch === '\t') {
          const spaces = width - (col % width);
          out += ' '.repeat(spaces);
          col += spaces;
        } else {
          out += ch;
          col++;
        }
      }
      return out;
    });
  }

  function groupChordLine(line) {
    if (!/^\s*(?:<[^<>]+>\s*)+$/.test(line)) return line;
    const chords = [];
    for (const m of line.matchAll(/<([^<>]+)>/g)) {
      for (const token of m[1].trim().split(/\s+/)) {
        if (token) chords.push(token);
      }
    }
    if (chords.length < 2) return line;
    if (!chords.every(ch => CHORD_EXACT.test(ch.replace(/♯/g, '#').replace(/♭/g, 'b')))) return line;
    const indent = line.slice(0, line.length - line.trimStart().length);
    return indent + '<' + chords.join('    ') + '>';
  }

  function formatChart(text) {
    let normalized = String(text || '')
      .replace(/\u00a0/g, ' ')
      .replace(/\r\n/g, '\n')
      .replace(/\r/g, '\n');
    normalized = expandTabs(normalized, 4).replace(/\[\/?tab\]/gi, '');

    const out = [];
    let pending = [];
    let score = 0;

    for (let line of normalized.split('\n')) {
      if (LABEL.test(line)) continue;
      const taggedRow = /^\s*(?:<[^<>]+>\s*)+$/.test(line);
      line = line.replace(/\[ch\](.*?)\[\/ch\]/gi, '<$1>');
      line = line.replace(/\[([^\[\]]+)\]/g, (m, inner) => (CHORD_EXACT.test(inner) ? '<' + inner + '>' : m));
      const bare = line.replace(/<([^<>]+)>/g, '$1');
      const tokens = [...bare.matchAll(/[^\s|]+/g)];
      const row = tokens.length > 0 && tokens.every(t => CHORD_EXACT.test(t[0]));
      const heading = line.trim().match(SECTION);

      if (pending.length && (taggedRow || row || !line.trim() || heading || line.trim().startsWith('{'))) {
        out.push(pending.map(([, ch]) => '<' + ch + '>').join(' '));
        pending = [];
      }

      if (taggedRow) {
        out.push(line.replace(/\s+$/, ''));
        if (row) score += 1;
      } else if (row) {
        pending = tokens.map(t => [t.index, t[0]]);
        score += 1;
      } else if (heading) {
        const label = heading[1].replace(/\b\w/g, c => c.toUpperCase()) + (heading[2] || '');
        out.push('{' + label + '}');
      } else {
        for (let i = pending.length - 1; i >= 0; i--) {
          const [column, ch] = pending[i];
          const trimmedLen = line.replace(/\s+$/, '').length;
          let at = Math.min(column, trimmedLen);
          while (at < line.length && /\s/.test(line[at])) at++;
          line = line.slice(0, at) + '<' + ch + '>' + line.slice(at);
        }
        pending = [];
        if (/<[A-G][^<>\n]*>/.test(line)) score += 1;
        out.push(line.replace(/\s+$/, ''));
      }
    }

    if (pending.length) {
      out.push(pending.map(([, ch]) => '<' + ch + '>').join(' '));
    }

    return {
      sheet: out.map(groupChordLine).join('\n').trim(),
      score
    };
  }

  function validPath(provider, path, artist = false) {
    if (typeof path !== 'string' || path.length > 550 || path.includes('\\') || path.includes('..')) {
      return false;
    }
    if (provider === 'gte') {
      if (!artist && path.replace(/\/+$/, '').endsWith('-ukulele-chords')) return false;
      const pattern = artist
        ? /^\/[\w%&.()'!+,-]+\/1\/$/
        : /^\/[\w%&.()'!+,-]+\/[\w%&.()'!+,-]+-chords\/?$/;
      return pattern.test(path);
    }
    if (provider === 'ug') {
      const pattern = artist
        ? /^\/artist\/[\w%.-]+_\d+$/
        : /^\/tab\/(?:[\w%&.()'!+,-]+\/)?[\w%&.()'!+,-]*\d+$/;
      return pattern.test(path);
    }
    return false;
  }

  function linkInfo(provider, path, title, artist, key = '') {
    return {
      provider,
      path,
      title: cleanTitle(title),
      artist: clean(artist),
      key: normalizedKey(key || ''),
      source: SOURCES[provider]
    };
  }

  function validateUrl(url) {
    let target;
    try {
      target = new URL(url);
    } catch {
      throw makeError('Unsupported chord source.');
    }
    if (target.protocol !== 'https:' || !ALLOWED_HOSTS.has(target.hostname) || target.pathname.includes('..')) {
      throw makeError('Unsupported chord source.');
    }
    return target;
  }

  function combineSignals(parentSignal, timeoutMs) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(new DOMException('Timeout', 'TimeoutError')), timeoutMs);
    const onAbort = () => controller.abort(parentSignal.reason);
    if (parentSignal) {
      if (parentSignal.aborted) {
        clearTimeout(timer);
        controller.abort(parentSignal.reason);
      } else {
        parentSignal.addEventListener('abort', onAbort, { once: true });
      }
    }
    return {
      signal: controller.signal,
      cleanup: () => {
        clearTimeout(timer);
        parentSignal?.removeEventListener('abort', onAbort);
      }
    };
  }

  async function fetchText(url, { signal, timeoutMs = 12000 } = {}) {
    validateUrl(url);
    let lastError = null;
    let sawBlocked = false;

    for (const buildProxy of PROXY_BUILDERS) {
      if (signal?.aborted) throw signal.reason || new DOMException('Aborted', 'AbortError');
      const proxyUrl = buildProxy(url);
      const { signal: reqSignal, cleanup } = combineSignals(signal, timeoutMs);
      try {
        const res = await fetch(proxyUrl, {
          signal: reqSignal,
          cache: 'no-store',
          credentials: 'omit',
          referrerPolicy: 'no-referrer'
        });
        if (!res.ok) {
          if ([401, 403, 429].includes(res.status)) sawBlocked = true;
          lastError = makeError(`Source declined this request (HTTP ${res.status}).`, 502, [401, 403, 429].includes(res.status));
          continue;
        }
        const text = await res.text();
        if (!text || text.length > MAX_PAGE) {
          lastError = makeError('The source returned an empty or oversized page.', 502);
          continue;
        }
        return text;
      } catch (err) {
        if (signal?.aborted) throw err;
        lastError = err;
      } finally {
        cleanup();
      }
    }

    if (sawBlocked) {
      throw makeError('The chord site declined the browser proxy request. Try again later or use a different chart.', 502, true);
    }
    throw lastError instanceof Error && lastError.status
      ? lastError
      : makeError('Could not reach the online chord site from the browser. Check your connection and retry.', 502);
  }

  function parseExplorerPage(raw, artistName = '') {
    const doc = new DOMParser().parseFromString(raw, 'text/html');
    const songs = [];
    const artists = [];
    const nextPages = [];

    for (const a of doc.querySelectorAll('a.page-link[href]')) {
      const href = a.getAttribute('href') || '';
      const num = href.match(/^\/[^/]+\/(\d+)\/chords\/$/);
      if (num) nextPages.push(Number(num[1]));
    }

    // Search result cards
    for (const card of doc.querySelectorAll('.song-card, .song-list-item, .search-result-item, li, div')) {
      const link = card.querySelector(':scope > a.song-link-btn[href], a.song-link-btn[href]');
      if (!link) continue;
      if (card.querySelectorAll('a.song-link-btn[href]').length !== 1) continue;
      const href = link.getAttribute('href') || '';
      const titleEl = card.querySelector('.song-card-title, .song-list-title');
      const artistEl = card.querySelector('.song-card-artist, .song-list-artist');
      const title = clean(titleEl?.textContent || '');
      const artist = clean(artistEl?.textContent || '').replace(/^by\s+/i, '');
      if (title && artist && validPath('gte', href)) {
        songs.push(linkInfo('gte', href, title, artist));
      }
    }

    // Fallback flat traversal if cards weren't structured as expected
    if (!songs.length) {
      let lastTitle = '';
      let lastArtist = '';
      for (const el of doc.querySelectorAll('.song-card-title, .song-list-title, .song-card-artist, .song-list-artist, a.song-link-btn[href]')) {
        if (el.matches('.song-card-title, .song-list-title')) {
          lastTitle = clean(el.textContent);
        } else if (el.matches('.song-card-artist, .song-list-artist')) {
          lastArtist = clean(el.textContent).replace(/^by\s+/i, '');
        } else if (el.matches('a.song-link-btn[href]')) {
          const href = el.getAttribute('href') || '';
          if (validPath('gte', href) && lastTitle && lastArtist) {
            songs.push(linkInfo('gte', href, lastTitle, lastArtist));
          }
        }
      }
    }

    // Artist links
    for (const el of doc.querySelectorAll('.artist-name')) {
      const link = el.closest('a[href]');
      const href = link?.getAttribute('href') || '';
      const name = clean(el.textContent);
      if (name && validPath('gte', href, true)) {
        artists.push(linkInfo('gte', href, '', name));
      }
    }

    // Artist song listings
    if (artistName) {
      for (const el of doc.querySelectorAll('.song-name')) {
        const link = el.closest('a[href]');
        const href = link?.getAttribute('href') || '';
        const title = clean(el.textContent);
        if (title && validPath('gte', href)) {
          songs.push(linkInfo('gte', href, title, artistName));
        }
      }
    }

    return { songs, artists, nextPages };
  }

  function ugData(raw) {
    const regex = /\bdata-content="([^"]+)"/g;
    let match;
    while ((match = regex.exec(raw)) !== null) {
      try {
        const parsed = JSON.parse(decodeHtmlEntities(match[1]));
        const data = parsed?.store?.page?.data;
        if (data) return data;
      } catch {
        // continue scanning other data-content attributes
      }
    }
    throw makeError('No readable listing from Ultimate Guitar.', 502);
  }

  function ugEntries(entries, artist = false) {
    const results = [];
    for (const entry of entries || []) {
      if (!entry || typeof entry !== 'object' || !entry.artist_name) continue;
      if (!artist && (entry.type !== 'Chords' || entry.tab_access_type !== 'public')) continue;
      let path = '';
      try {
        path = new URL(entry[artist ? 'artist_url' : 'tab_url'] || '', ULTIMATE).pathname;
      } catch {
        continue;
      }
      if (validPath('ug', path, artist)) {
        results.push(linkInfo('ug', path, entry.song_name, entry.artist_name, entry.tonality_name));
      }
    }
    return results;
  }

  function parseExplorerChart(raw) {
    const blocks = [];
    const preRegex = /<pre\b[^>]*\bchord-text\b[^>]*>([\s\S]*?)<\/pre>/gi;
    let m;
    while ((m = preRegex.exec(raw)) !== null) blocks.push(m[1]);
    if (!blocks.length) {
      throw makeError('This page has no public chord transcription.', 422);
    }

    let marked = blocks.join('\n')
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<span\b[^>]*\bdata-chord="([^"]+)"[^>]*>[\s\S]*?<\/span>/gi, (_, chord) => '[ch]' + chord + '[/ch]');
    marked = decodeHtmlEntities(marked.replace(/<[^>]*>/g, ''));
    marked = marked
      .replace(/^[ \t]*[♫♬♪🎵🎸🎼🎤🎶🎹🎧🥁️]+[ \t]*/gmu, '')
      .replace(/^[ \t]*\(([^()\r\n]+)\)[ \t]*:?[ \t]*\r?$/gm, (full, inner) => (SECTION.test(inner) ? inner : full))
      .replace(/^(\s*)\[ch\]([eEADGB])\[\/ch\](?=\s*\|[-0-9])/gm, '$1$2')
      .replace(/^(intro|chorus|outro|verse\s*\d*)\s*[:–-]+\s*(?=\[ch\])/gim, '[$1]\n');

    let key = '';
    for (const line of marked.split('\n')) {
      const stripped = line.replace(/\[\/?ch\]/g, '');
      const label = stripped.match(LABEL);
      if (label && label[1].toLowerCase().includes('key')) {
        key = normalizedKey(label[2]);
        break;
      }
    }

    const { sheet, score } = formatChart(marked);
    if (!score) throw makeError('The transcription contains no readable chords.', 422);
    return { sheet, key };
  }

  function parseGenericPage(raw) {
    const doc = new DOMParser().parseFromString(raw, 'text/html');
    const info = {};
    const candidates = [];

    const setField = (key, value) => {
      if (typeof value === 'string' && value.trim() && !info[key]) {
        info[key] = clean(value);
      }
    };

    for (const el of doc.querySelectorAll('[data-content]')) {
      try {
        const page = JSON.parse(el.getAttribute('data-content'))?.store?.page?.data;
        const tab = page?.tab;
        const view = page?.tab_view;
        if (tab && view?.wiki_tab?.content) {
          setField('title', tab.song_name);
          setField('artist', tab.artist_name);
          setField('key', tab.tonality_name || view.meta?.tonality);
          candidates.push([100, view.wiki_tab.content]);
        }
      } catch {
        // ignore invalid json
      }
    }

    for (const el of doc.querySelectorAll('meta')) {
      const prop = el.getAttribute('property') || el.getAttribute('name');
      const map = {
        'og:title': 'heading',
        'song-title': 'title',
        'music:musician:name': 'artist',
        'music:artist': 'artist',
        artist: 'artist',
        key: 'key'
      };
      if (prop && map[prop]) setField(map[prop], el.getAttribute('content'));
    }

    const h1 = doc.querySelector('h1');
    if (h1) setField('h1Heading', h1.textContent);
    if (doc.title) setField('titleHeading', doc.title);

    for (const el of doc.querySelectorAll('pre, [data-chord-sheet], .chord-sheet, .chordpro')) {
      candidates.push([el.matches('pre') ? 30 : 40, el.textContent || '']);
    }

    const heading = info.h1Heading || info.heading || info.titleHeading || '';
    const named = heading.match(/^(.+?)\s+(?:chords?|tabs?)\s+by\s+(.+?)(?:\s*[@|–—].*)?$/i);
    if (named) {
      setField('title', named[1]);
      setField('artist', named[2]);
    } else {
      setField('title', heading.split('|')[0].trim().replace(/\s+(?:chords?|tabs?)$/i, ''));
    }

    const charts = [];
    for (const [priority, text] of candidates) {
      if (typeof text !== 'string') continue;
      const { sheet, score } = formatChart(text);
      if (score) charts.push({ priority, score, sheet });
    }
    if (!charts.length) {
      throw makeError('No readable chord sheet found. Try another page or enter the song manually.', 422);
    }
    charts.sort((a, b) => b.priority - a.priority || b.score - a.score);
    return {
      title: info.title || '',
      artist: info.artist || '',
      key: normalizedKey(info.key || ''),
      sheet: charts[0].sheet
    };
  }

  async function searchSite(provider, query, artist, signal) {
    if (provider === 'gte') {
      const url = EXPLORER + '/search?' + new URLSearchParams({ search: query });
      const listing = parseExplorerPage(await fetchText(url, { signal }));
      return artist ? listing.artists : listing.songs;
    }
    const params = artist
      ? new URLSearchParams({ search_type: 'band', value: query })
      : new URLSearchParams({ title: query, page: '1', type: '300' });
    const data = ugData(await fetchText(ULTIMATE + '/search.php?' + params, { signal }));
    return ugEntries(data.results || [], artist);
  }

  async function search(query, artist = false, signal) {
    if (typeof query !== 'string' || !query.trim() || query.trim().length > 160) {
      throw makeError('Enter a song or artist name up to 160 characters.');
    }
    const q = query.trim();
    const providers = Object.keys(SOURCES);
    const settled = await Promise.allSettled(
      providers.map(provider => searchSite(provider, q, artist, signal))
    );
    if (signal?.aborted) throw signal.reason || new DOMException('Aborted', 'AbortError');

    const results = [];
    const unavailable = [];
    settled.forEach((item, idx) => {
      const provider = providers[idx];
      if (item.status === 'fulfilled') results.push(...item.value);
      else unavailable.push(SOURCES[provider]);
    });

    if (unavailable.length === providers.length) {
      throw makeError('Both online chord sites could not be reached right now. Check your connection and retry.', 503);
    }

    if (!artist && results.length && results[0].provider === 'ug' && !unavailable.includes(SOURCES.gte)) {
      const first = results[0];
      if (first.title.toLowerCase() !== q.toLowerCase()) {
        try {
          const matches = await searchSite('gte', first.title, false, signal);
          const same = matches.filter(r => r.artist.toLowerCase() === first.artist.toLowerCase());
          results.unshift(...same);
        } catch {
          // ignore supplementary lookup errors
        }
      }
    }
    return { results, unavailable };
  }

  async function artistPage(provider, path, name, page = 1, signal) {
    if (!validPath(provider, path, true) || typeof name !== 'string' || !name.trim() || name.length > 300) {
      throw makeError('Choose an artist from the search results.');
    }
    if (!Number.isInteger(page) || page < 1 || page > 500) {
      throw makeError('Invalid artist page number.');
    }

    if (provider === 'gte') {
      const url = EXPLORER + path.slice(0, -2) + page + '/chords/';
      const listing = parseExplorerPage(await fetchText(url, { signal }), name);
      const pages = Math.max(page, ...listing.nextPages);
      return { results: listing.songs, more: page < pages, pages };
    }

    const params = new URLSearchParams({ filter: 'chords' });
    if (page > 1) params.set('page', String(page));
    const data = ugData(await fetchText(ULTIMATE + path + '?' + params, { signal }));
    const entries = [...(data.other_tabs || [])];
    for (const album of data.album_tabs || []) {
      if (album && typeof album === 'object') entries.push(...(album.tabs || []));
    }
    const results = ugEntries(entries).filter(r => r.artist.toLowerCase() === name.toLowerCase());
    const pageNums = (data.pagination?.pages || [])
      .map(x => Number(x?.page))
      .filter(Number.isFinite);
    const pages = Math.max(page, ...pageNums);
    return { results, more: page < pages, pages };
  }

  async function preview(provider, path, signal) {
    if (!validPath(provider, path)) throw makeError('Choose a public chord listing.');
    const url = (provider === 'gte' ? EXPLORER : TABS) + path;
    const raw = await fetchText(url, { signal });
    let record;
    if (provider === 'gte') {
      record = parseExplorerChart(raw);
    } else {
      const data = ugData(raw);
      if (!data?.tab_view?.wiki_tab?.content) {
        throw makeError('No public text chart on this page.', 422);
      }
      record = parseGenericPage(raw);
    }
    const hasChord = [...record.sheet.matchAll(/<([^<>\n]+)>/g)].some(m =>
      m[1].split(/\s+/).some(token => CHORD_EXACT.test(token))
    );
    if (!hasChord) throw makeError('No playable chord symbols on this page.', 422);
    return { ...record, sourceUrl: url };
  }

  function saveBrowserSongs(body) {
    const incoming = Array.isArray(body?.songs) ? body.songs : [];
    const origin = body?.origin === 'artist' ? 'artist' : 'search';
    const now = Date.now();
    const existingPairs = new Set(
      (typeof catalog !== 'undefined' && Array.isArray(catalog?.songs) ? catalog.songs : [])
        .map(s => JSON.stringify([songIdentity(s.artist), songIdentity(s.title)]))
    );
    const saved = [];
    let added = 0;

    for (const raw of incoming) {
      if (!raw || typeof raw !== 'object') continue;
      const artist = clean(raw.artist);
      const title = clean(raw.title);
      const sheet = String(raw.sheet || '').trim();
      if (!artist || !title || !sheet) continue;

      const pair = JSON.stringify([songIdentity(artist), songIdentity(title)]);
      const credits = Array.isArray(raw.additionalArtists)
        ? raw.additionalArtists.map(clean).filter(Boolean)
        : [];
      const song = {
        ...raw,
        artist,
        title,
        key: normalizedKey(raw.key || ''),
        sheet,
        additionalArtists: credits,
        youtubeUrl: typeof raw.youtubeUrl === 'string' ? raw.youtubeUrl.trim() : '',
        importOrigin: origin,
        importedAt: now
      };
      if (!existingPairs.has(pair)) {
        existingPairs.add(pair);
        added++;
      }
      saved.push(song);
    }

    return { songs: saved, added };
  }

  async function action(route, body = {}, signal) {
    if (route === 'catalog') return { songs: [] };
    if (route === 'search') return search(body.query, body.kind === 'artist', signal);
    if (route === 'artist') return artistPage(body.provider, body.path, body.artist, body.page || 1, signal);
    if (route === 'preview') return preview(body.provider, body.path, signal);
    if (route === 'save') return saveBrowserSongs(body);
    throw makeError('Unknown chord operation.', 404);
  }

  return { action, fetchText, formatChart, parseExplorerChart, parseGenericPage, normalizedKey, validPath };
})();
