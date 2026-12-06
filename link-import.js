'use strict';

// Static hosts can read pages that permit browser requests. The local server
// also supports public sites that only allow a server-side request.
function formatWebChart(raw) {
  const chord = /^[A-G][#b]?(?:maj|min|M|m|dim|aug|sus|add|dom|Δ|°|ø|\+|-|[#b]?\d+|\([#b]?\d+\))*(?:\/[A-G][#b]?)?$/;
  const lines = raw.replace(/\r\n?/g, '\n').replace(/\u00a0/g, ' ').replace(/\t/g, '    ')
    .replace(/\[\/?tab\]/gi, '').split('\n');
  const output = [];
  let pending = [], score = 0;
  function flush() {
    if (pending.length) output.push(pending.map(m => '<' + m[0] + '>').join(' '));
    pending = [];
  }
  for (let line of lines) {
    if (/^\s*(song title|title|artist|key of the song|original key|key)\s*:/i.test(line)) continue;
    const explicit = /^\s*(?:<[^<>]+>\s*)+$/.test(line);
    line = line.replace(/\[ch\](.*?)\[\/ch\]/gi, '<$1>').replace(/\[([^\[\]]+)\]/g, (tag, name) => chord.test(name) ? '<' + name + '>' : tag);
    const tokens = [...line.replace(/<([^<>]+)>/g,'$1').matchAll(/[^\s|]+/g)];
    const row = tokens.length && tokens.every(m => chord.test(m[0]));
    const heading = line.trim().match(/^[\[{]?(intro|verse|pre[- ]chorus|chorus|bridge|interlude|instrumental|solo|outro|refrain|hook)(\s+\d+)?[\]}]?:?$/i);
    if (row || !line.trim() || heading) flush();
    if (row) {
      score++;
      pending = tokens;
      if (explicit) flush();
    } else if (heading) output.push('{' + heading[1] + (heading[2] || '') + '}');
    else {
      for (const m of pending.reverse()) {
        let i = Math.min(m.index, line.trimEnd().length);
        while (i < line.length && /\s/.test(line[i])) i++;
        line = line.slice(0,i) + '<' + m[0] + '>' + line.slice(i);
      }
      pending = [];
      if ([...line.matchAll(/<([^<>]+)>/g)].some(m => chord.test(m[1]))) score++;
      output.push(line.trimEnd());
    }
  }
  flush();
  return score ? output.join('\n').trim() : '';
}

function extractWebSong(raw) {
  const doc = new DOMParser().parseFromString(raw, 'text/html');
  const ug = doc.querySelector('[data-content]');
  let data;
  try { data = JSON.parse(ug?.dataset.content).store.page.data; } catch {}
  const textOf = node => {
    const clone = node.cloneNode(true);
    clone.querySelectorAll('script,style,nav,footer,iframe').forEach(n => n.remove());
    clone.querySelectorAll('br').forEach(n => n.replaceWith('\n'));
    clone.querySelectorAll('p,div,section').forEach(n => n.append('\n'));
    return clone.textContent;
  };
  const plain = !/<(?:!doctype|html|pre|head|body|div|main|article|h1|meta|script)\b/i.test(raw);
  const text = plain ? raw : textOf(doc.body);
  const attr = (selector, name) => doc.querySelector(selector)?.getAttribute(name) || '';
  const heading = doc.querySelector('h1')?.textContent || attr('[property="og:title"]','content') || doc.title;
  const match = heading?.match(/^(.+?)\s+(?:chords?|tabs?)\s+by\s+(.+?)(?:\s*[@|–—].*)?$/i);
  const label = pattern => text.match(new RegExp('^\\s*(?:' + pattern + ')\\s*:\\s*(.+)$','im'))?.[1]?.trim();
  const candidates = [data?.tab_view?.wiki_tab?.content, ...Array.from(doc.querySelectorAll('[data-chord-sheet],.chord-sheet,.chordpro,pre,article,main'),textOf),text];
  const sheet = candidates.filter(Boolean).map(formatWebChart).find(Boolean);
  if (!sheet) throw new Error('No readable chord chart found on this page.');
  const key = data?.tab?.tonality_name || data?.tab_view?.meta?.tonality || attr('[data-key]','data-key') || label('original key|key of the song|key') || '';
  return {sheet, title:data?.tab?.song_name || attr('[data-song-title]','data-song-title') || label('song title|title') || match?.[1] || heading.split('|')[0].trim(),
    artist:data?.tab?.artist_name || attr('[data-artist]','data-artist') || attr('meta[name="artist"]','content') || label('artist') || match?.[2] || '',
    key:key.trim().replace(/\s*(minor|min)$/i,'m').replace(/\s*(major|maj)$/i,'')};
}

let serverImportAvailable = true;
async function scanChordUrl(value, signal) {
  const url = new URL(value);
  if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password) throw new Error('Enter a public chord page URL.');
  if (serverImportAvailable) {
    const response = await fetch(document.querySelector('meta[name="song-import-endpoint"]').content || 'api/import-song', {method:'POST', headers:{'Content-Type':'application/json'},body:JSON.stringify({url:url.href}),signal});
    if (response.headers.get('content-type')?.includes('application/json')) {
      const song = await response.json();
      if (!response.ok) throw new Error(song.error || 'Page import failed.');
      return song;
    }
    serverImportAvailable = false;
  }
  let response;
  try { response = await fetch(url, {signal, credentials:'omit',referrerPolicy:'no-referrer'}); }
  catch (error) {
    if (signal.aborted) throw error;
    throw new Error('This site blocks direct browser imports or is unreachable. Use the included Python server for this link.');
  }
  if (!response.ok) throw new Error('Chord site returned HTTP ' + response.status);
  return extractWebSong(await response.text());
}

async function workbookLinks(file) {
  const archive = openWorkbookArchive(await file.arrayBuffer());
  const bookLinks = await archive.xml('xl/_rels/workbook.xml.rels');
  const parts = Array.from(bookLinks.getElementsByTagNameNS('*','Relationship'));
  const pathOf = part => new URL(part.getAttribute('Target'),'https://xlsx.invalid/xl/workbook.xml').pathname.slice(1);
  const shared = parts.find(p => p.getAttribute('Type').endsWith('/sharedStrings'));
  const strings = shared ? Array.from((await archive.xml(pathOf(shared))).getElementsByTagNameNS('*','si'),workbookString) : [];
  const entries = new Map();
  for (const part of parts.filter(p => p.getAttribute('Type').endsWith('/worksheet'))) {
    const path = pathOf(part);
    const xml = await archive.xml(path);
    const relPath = path.replace(/([^/]+)$/, '_rels/$1.rels');
    const targets = new Map();
    if (archive.has(relPath)) {
      const rels = await archive.xml(relPath);
      for (const r of rels.getElementsByTagNameNS('*','Relationship')) targets.set(r.getAttribute('Id'),r.getAttribute('Target'));
    }
    const links = new Map();
    for (const link of xml.getElementsByTagNameNS('*','hyperlink')) {
      const id = Array.from(link.attributes).find(a => a.localName === 'id')?.value;
      links.set(link.getAttribute('ref'),targets.get(id));
    }
    let headers;
    for (const row of xml.getElementsByTagNameNS('*','row')) {
      const cells = new Map(), urls = new Map();
      for (const cell of row.getElementsByTagNameNS('*','c')) {
        const ref = cell.getAttribute('r'), col = ref?.replace(/\d+$/,'');
        const v = cell.querySelector('v')?.textContent || '';
        const val = (cell.getAttribute('t') === 's' ? strings[Number(v)] : cell.querySelector('is') ? workbookString(cell.querySelector('is')) : v) || '';
        cells.set(col,val.trim());
        const target = links.get(ref) || cell.querySelector('f')?.textContent.match(/^=?HYPERLINK\(\s*"([^"]+)"/i)?.[1] || val.trim();
        if (/^https?:\/\/\S+$/i.test(target)) urls.set(col,target);
      }
      if (!headers && cells.size) headers = new Map([...cells].map(([k,v])=>[v.toLowerCase(),k]));
      const urlCol = [...(headers || [])].find(([name])=>/^(?:(?:page|chord page|chord sheet|chord|lyrics|source|song) )?(?:urls?|links?)$/.test(name))?.[1];
      for (const [col,url] of urls) {
        if ((urlCol && col !== urlCol) || col === headers?.get('youtube url') || entries.has(url)) continue;
        const hint = name => cells.get(headers.get(name)) || '';
        entries.set(url,{url,title:hint('song title'),artist:hint('artist'),key:hint('original key')});
      }
    }
  }
  if (!entries.size) throw new Error('No chord page URLs found. Use a URL column in an .xlsx workbook.');
  return [...entries.values()];
}

const scanButton = elements['scan-url'], urlFile = elements['url-workbook'], linkStatus = elements['link-status'];
let activeScan;
editor.addEventListener('close', () => activeScan?.abort());
async function importLinks(file) {
  if (activeScan) return;
  const controller = new AbortController();
  activeScan = controller;
  scanButton.disabled = urlFile.disabled = elements['song-editor-save'].disabled = true;
  try {
    if (!file) {
      linkStatus.textContent = 'Reading chord page…';
      const song = await scanChordUrl(elements['chart-url'].value.trim(),controller.signal);
      editorName.value = song.title;
      editorArtist.value = song.artist;
      editorKey.value = song.key;
      editorSheet.value = song.sheet;
      linkStatus.textContent = 'Chart formatted. Review the fields and fill any missing details before saving.';
      return;
    }
    const entries = await workbookLinks(file), songs = new Map(), errors = [];
    for (const [index, hint] of entries.entries()) {
      controller.signal.throwIfAborted();
      linkStatus.textContent = 'Scanning ' + (index + 1) + ' of ' + entries.length + '…';
      try {
        const song = await scanChordUrl(hint.url,controller.signal);
        for (const key of ['title','artist','key']) song[key] ||= hint[key];
        if (!song.title || !song.artist || !keyPattern.test(song.key)) throw new Error('Missing title, artist, or key. Add workbook hints or import individually.');
        song.artistId = await workbookId(songIdentity(song.artist));
        song.id = await workbookId(songIdentity(song.artist),songIdentity(song.title));
        songs.set(song.id,song);
      } catch (error) { errors.push(hint.url + ' — ' + error.message); }
    }
    controller.signal.throwIfAborted();
    const report = errors.length ? '\nSkipped ' + errors.length + ' page(s):\n' + errors.join('\n') : '';
    if (!songs.size) throw new Error('No songs ready to import.' + report);
    await previewWorkbookImport(file,{songs:[...songs.values()],setLists:[],explicitSongIds:new Set()});
    if (importDialog.open) {
      importSummary.textContent += report;
      editor.close();
    } else linkStatus.textContent = elements.status.textContent;
  } catch (error) {
    if (!controller.signal.aborted) linkStatus.textContent = error.message;
  } finally {
    activeScan = undefined;
    scanButton.disabled = urlFile.disabled = elements['song-editor-save'].disabled = false;
  }
}
scanButton.onclick = () => importLinks();
urlFile.onchange = () => {
  const file = urlFile.files[0];
  urlFile.value = '';
  if (file) importLinks(file);
};
