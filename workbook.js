'use strict';

// XLSX is a ZIP archive. Use its central directory so files written with
// data descriptors and entries compressed by Excel both work.
function openWorkbookArchive(buffer) {
  const view = new DataView(buffer);
  let end = view.byteLength - 22;
  while (end >= Math.max(0, view.byteLength - 65557)) {
    if (view.getUint32(end, true) === 0x06054b50 &&
        end + 22 + view.getUint16(end + 20, true) === view.byteLength) break;
    end--;
  }
  if (end < Math.max(0, view.byteLength - 65557)) {
    throw new Error('The file is not a valid XLSX workbook.');
  }

  const decoder = new TextDecoder();
  const entries = new Map();
  let offset = view.getUint32(end + 16, true);
  for (let index = 0; index < view.getUint16(end + 10, true); index++) {
    if (view.getUint32(offset, true) !== 0x02014b50) {
      throw new Error('The workbook archive is damaged.');
    }
    const nameLength = view.getUint16(offset + 28, true);
    const name = decoder.decode(new Uint8Array(buffer, offset + 46, nameLength));
    entries.set(name, {
      method: view.getUint16(offset + 10, true),
      size: view.getUint32(offset + 20, true),
      header: view.getUint32(offset + 42, true)
    });
    offset += 46 + nameLength + view.getUint16(offset + 30, true) + view.getUint16(offset + 32, true);
  }

  return {
    has: name => entries.has(name),
    async xml(name) {
      const entry = entries.get(name);
      if (!entry) throw new Error('Workbook entry missing: ' + name);
      const { method, size, header } = entry;
      const start = header + 30 + view.getUint16(header + 26, true) + view.getUint16(header + 28, true);
      let bytes = new Uint8Array(buffer, start, size);
      if (method === 8) {
        let inflate;
        try {
          inflate = new DecompressionStream('deflate-raw');
        } catch {
          throw new Error('Update your browser to read compressed Excel files.');
        }
        bytes = await new Response(new Blob([bytes]).stream().pipeThrough(inflate)).arrayBuffer();
      } else if (method !== 0) {
        throw new Error('Unsupported workbook compression.');
      }
      const xml = new DOMParser().parseFromString(decoder.decode(bytes), 'application/xml');
      if (xml.querySelector('parsererror')) throw new Error('Invalid workbook XML.');
      return xml;
    }
  };
}

function workbookString(node) {
  return [...(node?.children || [])]
    .filter(child => child.localName === 't' || child.localName === 'r')
    .map(child => child.localName === 't' ? child.textContent : child.querySelector('t')?.textContent || '')
    .join('')
    .replace(/_x([0-9a-f]{4})_/gi, (_, hex) => String.fromCharCode(parseInt(hex, 16)));
}

const workbookMime = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const workbookHeaders = ['Artist', 'Song Title', 'Original Key', 'Chord Sheet', 'YouTube URL', 'Song ID', 'Additional Artists'];
const setListHeaders = ['Set List ID', 'Set List Name', 'Song ID', 'Transpose (semitones)'];
const portableId = /^[a-zA-Z0-9_-]{1,128}$/;

function youtubeVideoId(value) {
  try {
    const url = new URL(value);
    if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password || url.port) return '';
    let id;
    if (url.hostname === 'youtu.be') {
      id = url.pathname.slice(1);
    } else if (['youtube.com', 'www.youtube.com', 'm.youtube.com', 'music.youtube.com'].includes(url.hostname)) {
      id = url.pathname === '/watch' ? url.searchParams.get('v') : url.pathname.match(/^\/(?:shorts|embed|live)\/([^/]+)\/?$/)?.[1];
    }
    return /^[A-Za-z0-9_-]{11}$/.test(id || '') ? id : '';
  } catch {
    return '';
  }
}

async function readSongWorkbook(file) {
  const [buffer, legacyResponse] = await Promise.all([
    file ? file.arrayBuffer() : fetch('song-catalog.xlsx', { cache: 'no-store' }).then(response => {
      if (!response.ok) throw new Error('Check the uploaded WebViewer assets.');
      return response.arrayBuffer();
    }),
    fetch('legacy-song-ids.json')
  ]);
  if (!legacyResponse.ok) throw new Error('Could not load legacy-song-ids.json.');
  const archive = openWorkbookArchive(buffer);
  const legacy = await legacyResponse.json();
  const [book, relations] = await Promise.all([
    archive.xml('xl/workbook.xml'),
    archive.xml('xl/_rels/workbook.xml.rels')
  ]);
  const sheets = [...book.getElementsByTagNameNS('*', 'sheet')];
  const selected = sheets.find(sheet => sheet.getAttribute('name') === 'Songs') || sheets[0];
  const relationId = [...(selected?.attributes || [])].find(attribute => attribute.localName === 'id')?.value;
  const links = [...relations.getElementsByTagNameNS('*', 'Relationship')];
  const worksheet = links.find(link => link.getAttribute('Id') === relationId);
  if (!worksheet) throw new Error('No song worksheet found.');
  const part = link => new URL(link.getAttribute('Target'), 'https://workbook.invalid/xl/workbook.xml').pathname.slice(1);
  const sheet = await archive.xml(part(worksheet));
  const stringLink = links.find(link => link.getAttribute('Type').endsWith('/sharedStrings'));
  const stringPart = stringLink ? part(stringLink) : 'xl/sharedStrings.xml';
  const strings = archive.has(stringPart)
    ? [...(await archive.xml(stringPart)).getElementsByTagNameNS('*', 'si')].map(workbookString)
    : [];

  const rows = [...sheet.getElementsByTagNameNS('*', 'row')];
  function cells(row, numberColumn) {
    const result = new Map();
    for (const cell of row.getElementsByTagNameNS('*', 'c')) {
      const column = cell.getAttribute('r')?.match(/^[A-Z]+/)?.[0];
      const value = cell.getElementsByTagNameNS('*', 'v')[0]?.textContent;
      const type = cell.getAttribute('t');
      const inline = cell.getElementsByTagNameNS('*', 'is')[0];
      if (!column) continue;
      if (type === 'inlineStr') result.set(column, workbookString(inline));
      else if (type === 's') result.set(column, strings[Number(value)]);
      else if (type === 'str') result.set(column, value);
      else if (value !== undefined) result.set(column, column === numberColumn && (!type || type === 'n') ? Number(value) : Number.NaN);
    }
    return result;
  }

  const firstRow = rows.shift();
  const headerCells = firstRow && (!firstRow.hasAttribute('r') || firstRow.getAttribute('r') === '1')
    ? [...cells(firstRow)] : [];
  const columns = workbookHeaders.map((header, index) => {
    const matches = headerCells.filter(([, value]) => typeof value === 'string' && value.trim() === header);
    if (matches.length > 1 || (!matches.length && index < 4 && index !== 2)) throw new Error('Expected one column named ' + header + ' in row 1.');
    return matches[0]?.[0];
  });

  const continuations = workbookHeaders.map(header => {
    const prefix = header + ' (part ';
    const parts = headerCells.filter(([, label]) => typeof label === 'string' && label.startsWith(prefix) &&
      /^\d+\)$/.test(label.slice(prefix.length))).map(([column, label]) =>
      ({column, number: Number(label.slice(prefix.length, -1))})).sort((a, b) => a.number - b.number);
    if (parts.some((part, i) => part.number !== i + 2)) throw new Error('Missing or duplicate continuation column for ' + header + '.');
    return parts;
  });
  const songs = [];
  const artists = new Map();
  const identities = new Map();
  let knownIdentities;
  const songIds = new Set();
  const explicitSongIds = new Set();
  const legacyIds = new Map();
  for (const [artist, titles] of Object.entries(legacy)) {
    for (const [title, id] of Object.entries(titles)) {
      legacyIds.set(JSON.stringify([songIdentity(artist), songIdentity(title)]), id);
    }
  }

  for (const row of rows) {
    const values = cells(row);
    const fields = columns.map((column, index) => {
      const extra = continuations[index].map(part => values.get(part.column) ?? '');
      if (!extra.length) return values.get(column);
      const chunks = [values.get(column) ?? '', ...extra];
      if (chunks.some(chunk => typeof chunk !== 'string')) throw new Error('Invalid continuation in row ' + row.getAttribute('r') + '.');
      return chunks.join('');
    });
    if (fields.every(value => value === undefined || (typeof value === 'string' && !value.trim()))) continue;
    const number = row.getAttribute('r');
    if (![fields[0],fields[1],fields[3]].every(value => typeof value === 'string' && value.trim())) {
      throw new Error('Row ' + number + ' must contain an artist, song title and chord sheet.');
    }
    const [artist, title, originalKey = '', chords, url = '', savedId = '', credits = ''] = fields;
    if (typeof url !== 'string' || (url.trim() && !youtubeVideoId(url.trim()))) {
      throw new Error('Invalid YouTube video URL in row ' + number + '.');
    }
    if (typeof savedId !== 'string' || (savedId.trim() && !portableId.test(savedId.trim()))) {
      throw new Error('Invalid Song ID in row ' + number + '.');
    }
    if (typeof credits !== 'string') throw new Error('Invalid Additional Artists in row ' + number + '.');
    if (typeof originalKey !== 'string') throw new Error('Invalid key in row ' + number + '.');
    const key = originalKey.trim().replaceAll('♯', '#').replaceAll('♭', 'b');
    if (key && !/^[A-G][#b]?m?$/.test(key)) throw new Error('Invalid key in row ' + number + '.');
    const artistName = songIdentity(artist);
    const songTitle = songIdentity(title);
    const identity = JSON.stringify([artistName, songTitle]);
    // A backup can contain two existing arrangements from the default sets.
    // Only accept duplicated names if distinct, explicit IDs identify those originals.
    if (identities.has(identity)) {
      knownIdentities ||= new Map(catalog.songs.map(s => [s.id,songPair(s)]));
      const previous = identities.get(identity);
      const matches = id => id && knownIdentities.get(id) === identity;
      if (!matches(previous) || !matches(savedId.trim())) throw new Error('Duplicate song in row ' + number + '.');
    }
    identities.set(identity, savedId.trim());
    if (!artists.has(artistName)) {
      artists.set(artistName, await workbookId(artistName));
    }
    const id = savedId.trim() || legacyIds.get(identity) || await workbookId(artistName, songTitle);
    if (songIds.has(id)) throw new Error('Duplicate Song ID in row ' + number + '.');
    songIds.add(id);
    if (savedId.trim()) explicitSongIds.add(id);
    songs.push({
      id,
      artistId: artists.get(artistName),
      artist: artist.trim(),
      title: title.trim(),
      key,
      ...(columns[4] ? { youtubeUrl: url.trim() } : {}),
      ...(columns[6] ? { additionalArtists: parseAdditionalArtists(artist, credits) } : {}),
      sheet: chords.replace(/\r\n?/g, '\n').replace(/^\n+|\n+$/g, '')
    });
  }
  const setLists = new Map();
  const listSheet = sheets.find(item => item.getAttribute('name') === 'Set Lists');
  if (file && listSheet) {
    const listRelationId = [...listSheet.attributes].find(attribute => attribute.localName === 'id')?.value;
    const link = links.find(item => item.getAttribute('Id') === listRelationId);
    if (!link) throw new Error('The Set Lists worksheet is missing.');
    const listXml = await archive.xml(part(link));
    const [head, ...entries] = listXml.getElementsByTagNameNS('*', 'row');
    const headers = head ? [...cells(head)] : [];
    const fields = setListHeaders.map((header, index) => {
      const matches = headers.filter(([, value]) => value === header);
      if (!matches.length && index === 3) return null;
      if (matches.length !== 1) throw new Error('Expected one Set Lists column named ' + header + '.');
      return matches[0][0];
    });
    for (const entry of entries) {
      const values = cells(entry, fields[3]);
      const [id = '', name = '', songId = '', shift = ''] = fields.map(column => values.get(column));
      if (id === '' && name === '' && songId === '') continue;
      if (typeof id !== 'string' || !portableId.test(id) || typeof name !== 'string' ||
          !name.trim() || name.trim().length > 80 || (songId !== '' && !songIds.has(songId))) {
        throw new Error('Invalid set list entry in row ' + entry.getAttribute('r') + '.');
      }
      if (!setLists.has(id)) setLists.set(id, { id, owner: 'guest', name: name.trim(), songIds: [] });
      const list = setLists.get(id);
      if (list.name !== name.trim()) throw new Error('Conflicting names for the same set list.');
      if (songId && !list.songIds.includes(songId)) list.songIds.push(songId);
      if (songId && shift !== '') {
        const n = Number(shift);
        if (!Number.isInteger(n) || Math.abs(n) >= 12) throw new Error('Invalid transpose value for ' + name);
        if (n) (list.shifts ||= {})[songId] = n;
      }
    }
  }
  return { songs, setLists: [...setLists.values()], explicitSongIds };
}

function songIdentity(value) {
  return value.trim().replace(/\s+/g, ' ').toLowerCase().normalize('NFC');
}

function parseAdditionalArtists(artist, credits) {
  const names = new Map();
  const primary = songIdentity(artist);
  for (const line of credits.split(/\r\n|\r|\n/)) {
    const name = line.trim();
    const identity = songIdentity(name);
    if (identity && identity !== primary && !names.has(identity)) names.set(identity, name);
  }
  return [...names.values()];
}

async function workbookId(...parts) {
  // Match the ID generated by the Python catalog so saved set lists still open.
  const json = '[' + parts.map(part => JSON.stringify(part)).join(', ') + ']';
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(json));
  return [...new Uint8Array(bytes)].map(byte => byte.toString(16).padStart(2, '0')).join('');
}

function excelText(value) {
  return value.replace(/_x[0-9a-f]{4}_|[\u0000-\u0008\u000b\u000c\u000d\u000e-\u001f\ufffe\uffff]|[&<>]/gi, match => {
    if (match.length > 1) return '_x005F_' + match.slice(1);
    const entities = { '&': '&amp;', '<': '&lt;', '>': '&gt;' };
    return entities[match] || '_x' + match.charCodeAt(0).toString(16).padStart(4, '0') + '_';
  });
}

const workbookCrcTable = Uint32Array.from({ length: 256 }, (_, value) => {
  for (let bit = 0; bit < 8; bit++) {
    value = (value >>> 1) ^ (value & 1 ? 0xedb88320 : 0);
  }
  return value;
});

function makeWorkbookZip(parts, mime = workbookMime) {
  const encoder = new TextEncoder();
  const files = [];
  const directory = [];
  let offset = 0;
  let directorySize = 0;
  for (const [path, xml] of Object.entries(parts)) {
    const name = encoder.encode(path);
    const data = typeof xml === 'string' ? encoder.encode(xml) : xml.data;
    let crc = 0xffffffff;
    if (typeof xml === 'string') {
      for (const byte of data) crc = (crc >>> 8) ^ workbookCrcTable[(crc ^ byte) & 255];
      crc ^= 0xffffffff;
    } else crc = xml.crc;
    const size = data.size ?? data.length;

    // The two ZIP headers share method, date, CRC, sizes, and filename length.
    const local = new DataView(new ArrayBuffer(30));
    local.setUint32(0, 0x04034b50, true);
    local.setUint16(4, 20, true);
    local.setUint16(8, xml.method || 0, true);
    local.setUint16(12, 33, true); // January 1, 1980, the earliest ZIP date.
    local.setUint32(14, crc, true);
    local.setUint32(18, size, true);
    local.setUint32(22, xml.originalSize ?? size, true);
    local.setUint16(26, name.length, true);

    const central = new DataView(new ArrayBuffer(46));
    central.setUint32(0, 0x02014b50, true);
    central.setUint16(4, 20, true);
    new Uint8Array(central.buffer).set(new Uint8Array(local.buffer, 4, 26), 6);
    central.setUint32(42, offset, true);

    files.push(local.buffer, name, data);
    directory.push(central.buffer, name);
    offset += local.byteLength + name.length + size;
    directorySize += central.byteLength + name.length;
  }
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, directory.length / 2, true);
  end.setUint16(10, directory.length / 2, true);
  end.setUint32(12, directorySize, true);
  end.setUint32(16, offset, true);
  return new Blob([...files, ...directory, end.buffer], { type: mime });
}

function excelColumnName(index) {
  let name = '';
  for (let n = index + 1; n > 0; n = Math.floor((n - 1) / 26)) name = String.fromCharCode(65 + (n - 1) % 26) + name;
  return name;
}

function excelChunks(text) {
  const chunks = [];
  for (let start = 0; start < text.length;) {
    let end = Math.min(start + 32767, text.length);
    if (end < text.length && /[\uD800-\uDBFF]/.test(text[end - 1])) end--;
    let pos = text.indexOf('\n', start);
    for (let count = 1; pos !== -1 && pos < end; count++) {
      if (count === 254) { end = pos; break; }
      pos = text.indexOf('\n', pos + 1);
    }
    chunks.push(text.slice(start, end));
    start = end;
  }
  return chunks;
}

function makeWorksheet(rows) {
  if (rows.length > 1048576) throw new Error('The catalog exceeds the Excel row limit.');
  const sheetRows = rows.map((row, index) => {
    const number = index + 1;
    const cells = row.map((value, column) => {
      if (value.length > 32767) throw new Error('A cell in row ' + number + ' exceeds the Excel text limit.');
      return '<c r="' + excelColumnName(column) + number + '" t="inlineStr"><is><t xml:space="preserve">'
        + excelText(value) + '</t></is></c>';
    });
    return '<row r="' + number + '">' + cells.join('') + '</row>';
  });
  return sheetRows.join('');
}

function makeSongWorkbook(songs, setLists = []) {
  const headers = [...workbookHeaders];
  const extraColumns = new Map();
  const songRows = songs.map(song => {
    const fields = [song.artist, song.title, song.key || '', song.sheet, song.youtubeUrl || '', song.id, (song.additionalArtists || []).join('\n')];
    const row = [];
    fields.forEach((value, field) => {
      const [first = '', ...rest] = excelChunks(value);
      row[field] = first;
      rest.forEach((chunk, index) => {
        const name = workbookHeaders[field] + ' (part ' + (index + 2) + ')';
        if (!extraColumns.has(name)) extraColumns.set(name, headers.push(name) - 1);
        row[extraColumns.get(name)] = chunk;
      });
    });
    return row;
  });
  if (headers.length > 16384) throw new Error('The catalog exceeds the Excel column limit.');
  const sheets = [['Songs', [headers, ...songRows]]];
  if (setLists.length) {
    const available = new Set(songs.map(song => song.id));
    sheets.push(['Set Lists', [setListHeaders, ...setLists.flatMap(list => {
      const ids = list.songIds.filter(id => available.has(id));
      return (ids.length ? ids : ['']).map(id => [list.id, list.name, id, String(savedShift(list,id) || '')]);
    })]]);
  }

  const ns = 'http://schemas.openxmlformats.org';
  const sheetNs = ns + '/spreadsheetml/2006/main';
  const relNs = ns + '/officeDocument/2006/relationships';
  const relations = entries => '<Relationships xmlns="' + ns + '/package/2006/relationships">'
    + entries.map(([type, target], index) => '<Relationship Id="rId' + (index + 1)
      + '" Type="' + relNs + '/' + type + '" Target="' + target + '"/>').join('') + '</Relationships>';
  const worksheetPath = index => 'worksheets/sheet' + (index + 1) + '.xml';
  const parts = {
    '[Content_Types].xml': '<Types xmlns="' + ns + '/package/2006/content-types">'
      + '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
      + '<Default Extension="xml" ContentType="application/xml"/>'
      + '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>'
      + sheets.map((_, index) => '<Override PartName="/xl/' + worksheetPath(index)
        + '" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>').join('')
      + '</Types>',
    '_rels/.rels': relations([['officeDocument', 'xl/workbook.xml']]),
    'xl/workbook.xml': '<workbook xmlns="' + sheetNs + '" xmlns:r="' + relNs + '"><sheets>'
      + sheets.map(([name], index) => '<sheet name="' + name + '" sheetId="' + (index + 1)
        + '" r:id="rId' + (index + 1) + '"/>').join('') + '</sheets></workbook>',
    'xl/_rels/workbook.xml.rels': relations(sheets.map((_, index) => ['worksheet', worksheetPath(index)]))
  };
  sheets.forEach(([, rows], index) => {
    parts['xl/' + worksheetPath(index)] = '<worksheet xmlns="' + sheetNs + '"><sheetData>'
      + makeWorksheet(rows) + '</sheetData></worksheet>';
  });
  return makeWorkbookZip(parts);
}
