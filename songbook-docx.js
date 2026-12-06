'use strict';

const wordMime = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
const wordNs = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';

function wordText(text) {
  return text.replace(/[^\u0009\u000A\u000D\u0020-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/gu, '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function wordRun(value, properties = '') {
  const text = wordText(value).split('\t').map(part => '<w:t xml:space="preserve">' + part + '</w:t>').join('<w:tab/>');
  return '<w:r>' + (properties ? '<w:rPr>' + properties + '</w:rPr>' : '') + text + '</w:r>';
}

// Lay out inline chord symbols above their syllables, using the same marker
// syntax as the reader. An all-chord row retains its original spacing.
function wordSheetLines(source) {
  const heading = sectionHeading(source);
  if (heading) return [heading[1]];
  const prefixed = prefixedChordRow(source);
  if (prefixed !== undefined) return [prefixed];
  const markers = chordMarkers(source);
  if (!markers.length) return [source];
  if (!source.replace(/<[^<>\n]+>|\[[^\[\]\n]+\]/g, '').trim()) {
    return [source.replace(/<([^<>\n]+)>|\[([^\[\]\n]+)\]/g, (_, a, b) => a ?? b)];
  }
  let lyric = source.slice(0, markers[0].index), chords = '';
  for (let i = 0; i < markers.length; i++) {
    const mark = markers[i];
    const offset = Math.max(lyric.length, chords.length ? chords.length + 1 : 0);
    chords = chords.padEnd(offset) + (mark[1] ?? mark[2]);
    lyric = lyric.padEnd(offset) + source.slice(mark.index + mark[0].length, markers[i + 1]?.index ?? source.length);
  }
  return [chords, lyric];
}

function* wordBookXml(songs, onProgress) {
  const heading = '<w:b/><w:sz w:val="36"/>';
  yield '<w:document xmlns:w="' + wordNs + '"><w:body><w:p>' + wordRun('Guitar Songbook', heading) + '</w:p><w:p>' +
    wordRun('Song index · ' + songs.length.toLocaleString() + ' songs') + '</w:p>';
  for (const [i, song] of songs.entries()) {
    yield '<w:p><w:pPr><w:spacing w:after="40"/></w:pPr><w:hyperlink w:anchor="Song_' + i + '">' +
      wordRun((i + 1) + '. ' + song.title, '<w:b/>') + '</w:hyperlink>' +
      wordRun('  —  ' + songCredit(song) + '  ·  Key: ' + song.key) + '</w:p>';
  }
  for (const [i, song] of songs.entries()) {
    if (i % 50 === 0) onProgress((i + 1) + ' / ' + songs.length);
    yield '<w:p><w:pPr><w:keepNext/><w:pageBreakBefore/></w:pPr><w:bookmarkStart w:id="' + i +
      '" w:name="Song_' + i + '"/>' + wordRun(song.title, heading) + '<w:bookmarkEnd w:id="' + i + '"/></w:p><w:p>' +
      wordRun(songCredit(song) + '  ·  Key: ' + song.key, '<w:i/>') + '</w:p>';
    // Group lines into short paragraphs so long songs can flow across pages.
    const mono = '<w:rPr><w:rFonts w:ascii="Courier New" w:hAnsi="Courier New"/><w:sz w:val="20"/></w:rPr>';
    const lines = song.sheet.split(/\r\n?|\n/);
    for (let j = 0; j < lines.length; j += 20) {
      const block = lines.slice(j, j + 20).flatMap(wordSheetLines);
      const text = block.map(line => '<w:t xml:space="preserve">' + wordText(line).replace(/\t/g, '</w:t><w:tab/><w:t xml:space="preserve">') + '</w:t>').join('<w:br/>');
      yield '<w:p><w:pPr><w:widowControl w:val="0"/><w:spacing w:after="0"/></w:pPr><w:r>' + mono + text + '</w:r></w:p>';
    }
  }
  yield '<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="960" w:bottom="960" w:left="1000" w:right="1000"/></w:sectPr></w:body></w:document>';
}

async function makeWordSongbook(selection, onProgress = () => {}) {
  const songs = [...selection].sort((a,b) => songOrder.compare(a.title,b.title) || songOrder.compare(a.artist,b.artist));
  const xml = wordBookXml(songs, onProgress);
  const encoder = new TextEncoder();
  let crc = 0xffffffff, originalSize = 0, chunks = 0;
  const stream = new ReadableStream({
    async pull(controller) {
      try {
        let block = '', item;
        while (block.length < 128 * 1024 && !(item = xml.next()).done) block += item.value;
        if (block) {
          const bytes = encoder.encode(block);
          for (const byte of bytes) crc = (crc >>> 8) ^ workbookCrcTable[(crc ^ byte) & 255];
          originalSize += bytes.length;
          controller.enqueue(bytes);
        }
        if (item?.done) controller.close();
        if (++chunks % 16 === 0) await new Promise(resolve => setTimeout(resolve, 0));
      } catch (error) { controller.error(error); }
    }
  });
  let compression;
  try { compression = new CompressionStream('deflate-raw'); } catch {}
  const data = await new Response(compression ? stream.pipeThrough(compression) : stream).blob();
  const ns = 'http://schemas.openxmlformats.org/';
  return makeWorkbookZip({
    '[Content_Types].xml': '<Types xmlns="' + ns + 'package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>',
    '_rels/.rels': '<Relationships xmlns="' + ns + 'package/2006/relationships"><Relationship Id="rId1" Type="' + ns + 'officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>',
    'word/document.xml': {data, originalSize, method:compression ? 8 : 0, crc:crc ^ 0xffffffff}
  }, wordMime);
}
