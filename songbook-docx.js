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

const bookStyles = {
  title:['Helvetica',44,'191E24',true], credit:['Helvetica',22,'646E78'],
  artist:['Helvetica',21,'6366F1',true], section:['Helvetica',19,'6366F1',true],
  caption:['Helvetica',18,'78828C',true], index:['Helvetica',19,'191E24'],
  chord:['Consolas',19,'0F766E',true], lyric:['Consolas',19,'191E24']
};
function bookRun(text,style) {
  const [font,size,color,bold] = bookStyles[style];
  return wordRun(text,'<w:rFonts w:ascii="'+font+'" w:hAnsi="'+font+'"/>'+(bold?'<w:b/>':'')+
    '<w:color w:val="'+color+'"/><w:sz w:val="'+size+'"/>');
}
function bookParagraph(content,after=40,before=0,keep=false) {
  return '<w:p><w:pPr>'+(keep?'<w:keepNext/>':'')+'<w:spacing w:after="'+after+'" w:before="'+before+'"/></w:pPr>'+content+'</w:p>';
}
function bookTable(widths) {
  return '<w:tbl><w:tblPr><w:tblW w:type="dxa" w:w="4800"/></w:tblPr><w:tblGrid>'+
    widths.map(w=>'<w:gridCol w:w="'+w+'"/>').join('')+'</w:tblGrid>';
}
function bookCell(content,width,fill='FFFFFF') {
  return '<w:tc><w:tcPr><w:tcW w:type="dxa" w:w="'+width+'"/><w:shd w:fill="'+fill+'"/></w:tcPr>'+content+'</w:tc>';
}
// Keep the chord and its syllable on the same visual line in a narrow column.
function* bookLineGroups(rows) {
  const expanded = rows.map(row => row.replace(/\t/g, '    '));
  const length = Math.max(...expanded.map(row => row.length));
  if (!length) { yield expanded; return; }
  for (let start = 0; start < length;) {
    let end = Math.min(start + 36, length);
    if (end < length) {
      let split = end;
      while (split > start && !expanded.every(row => !row[split] || /\s/.test(row[split-1] || ' ') || /\s/.test(row[split]))) split--;
      if (split > start) end = split;
    }
    yield expanded.map(row => row.slice(start, end).trimEnd());
    start = end;
  }
}
function* wordBookXml(songs,onProgress) {
  yield '<w:document xmlns:w="'+wordNs+'"><w:body>'+bookParagraph(bookRun('SONGBOOK INDEX','title'))+
    bookParagraph(bookRun('Guitar Repertoire & Song Directory','credit'),160);
  let artistKey;
  for (const [i,song] of songs.entries()) {
    const key = songIdentity(song.artist);
    if (artistKey !== key) {
      if (i) yield '</w:tbl>';
      artistKey = key;
      yield bookParagraph(bookRun(song.artist.toUpperCase(),'artist'),50,160,true)+bookTable([2360,1850,590]);
    }
    const extra = ['Capo','Tuning'].map(label => {
      const value = song[label.toLowerCase()] || song.sheet.match(new RegExp('^'+label+'\\s*:\\s*(.+)$','im'))?.[1];
      return value ? label+' '+value : '';
    }).filter(Boolean);
    const meta = [song.key && 'Key '+song.key,...extra].filter(Boolean).join('  •  ');
    yield '<w:tr>'+bookCell(bookParagraph('<w:hyperlink w:anchor="Song_'+i+'">'+bookRun(song.title,'index')+'</w:hyperlink>'),2360)+
      bookCell(bookParagraph(bookRun(meta,'index')),1850)+bookCell(bookParagraph('<w:fldSimple w:instr=" PAGEREF Song_'+i+' \\h " w:dirty="true">'+wordRun('↗')+'</w:fldSimple>'),590)+'</w:tr>';
  }
  if (songs.length) yield '</w:tbl>';
  const fingerings = new Map();
  for (const [i,song] of songs.entries()) {
    if (i % 50 === 0) onProgress((i+1)+' / '+songs.length);
    yield '<w:p><w:pPr><w:keepNext/>'+(i===0?'<w:pageBreakBefore/>':'')+'</w:pPr>'+(i?'<w:r><w:br w:type="column"/></w:r>':'')+'<w:bookmarkStart w:id="'+i+'" w:name="Song_'+i+'"/>'+
      bookRun(song.title,'title')+'<w:bookmarkEnd w:id="'+i+'"/></w:p>'+bookParagraph(bookRun(songCredit(song),'credit'),140);
    const lines = song.sheet.split(/\r\n?|\n/);
    const names = new Set();
    for (const line of lines) {
      if (sectionHeading(line)) continue;
      const row = prefixedChordRow(line);
      const chunks = row === undefined ? chordMarkers(line).map(m=>m[1] ?? m[2]) : [row];
      for (const chunk of chunks) for (const token of chunk.trim().split(/\s+/))
        if (/^[A-G][^\s]{0,18}$/.test(token)) names.add(token);
    }
    if (names.size) {
      yield bookParagraph(bookRun('CHORD REFERENCE','caption'),60,80,true)+bookTable(Array(3).fill(1600));
      const chords = [...names];
      for (let j=0;j<chords.length;j+=3) {
        let row='<w:tr>';
        for(let k=0;k<3;k++) {
          const name=chords[j+k];
          if(name && !fingerings.has(name)) {
            const shape=guitarShape(name);
            fingerings.set(name,shape ? shape.map(f=>f<0?'x':f).join(shape.some(f=>f>9)?' ':'') : '—');
          }
          row+=bookCell(bookParagraph(bookRun(name || '','index'))+bookParagraph(bookRun(fingerings.get(name)||'','chord')),1600,'FAFAFC');
        }
        yield row+'</w:tr>';
      }
      yield '</w:tbl>';
    }
    for (const line of lines) {
      const section = sectionHeading(line);
      if(section) { yield bookParagraph(bookRun('['+section[1].toUpperCase()+']','section'),40,140,true); continue; }
      const rows=wordSheetLines(line);
      const chordLine=chordMarkers(line).length || prefixedChordRow(line)!==undefined;
      for (const group of bookLineGroups(rows)) {
        for (const [n,row] of group.entries()) {
          const isChord = n === 0 && chordLine;
          yield bookParagraph(bookRun(row,isChord?'chord':'lyric'),0,0,isChord && group.length > 1);
        }
      }
    }
  }
  yield '<w:sectPr><w:pgSz w:w="12240" w:h="15840"/><w:pgMar w:top="1080" w:bottom="1080" w:left="1080" w:right="1080"/><w:cols w:num="2" w:space="480" w:equalWidth="1"/></w:sectPr></w:body></w:document>';
}

async function makeWordSongbook(selection, onProgress = () => {}) {
  const songs = [...selection].sort((a,b) => songOrder.compare(songIdentity(a.artist),songIdentity(b.artist)) || songOrder.compare(a.title,b.title));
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
    '[Content_Types].xml': '<Types xmlns="' + ns + 'package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Override PartName="/word/settings.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.settings+xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>',
    '_rels/.rels': '<Relationships xmlns="' + ns + 'package/2006/relationships"><Relationship Id="rId1" Type="' + ns + 'officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>',
    'word/settings.xml': '<w:settings xmlns:w="'+wordNs+'"><w:updateFields w:val="true"/></w:settings>',
    'word/_rels/document.xml.rels': '<Relationships xmlns="'+ns+'package/2006/relationships"><Relationship Id="rSettings" Type="'+ns+'officeDocument/2006/relationships/settings" Target="settings.xml"/></Relationships>',
    'word/document.xml': {data, originalSize, method:compression ? 8 : 0, crc:crc ^ 0xffffffff}
  }, wordMime);
}
