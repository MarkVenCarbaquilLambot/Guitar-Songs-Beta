'use strict';

const guitarMidi = [40, 45, 50, 55, 59, 64];
const guitarTuning = guitarMidi.map(note => note % 12);
const chordNotes = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const chordIntervals = {
  '': [0,4,7], m:[0,3,7], '5':[0,7], '6':[0,4,7,9], m6:[0,3,7,9],
  '7':[0,4,7,10], m7:[0,3,7,10], maj7:[0,4,7,11], dim:[0,3,6], dim7:[0,3,6,9],
  aug:[0,4,8], aug7:[0,4,8,10], sus2:[0,2,7], sus4:[0,5,7], '7sus4':[0,5,7,10],
  add9:[0,2,4,7], madd9:[0,2,3,7], '9':[0,2,4,7,10], m9:[0,2,3,7,10],
  maj9:[0,2,4,7,11], m7b5:[0,3,6,10], mMaj7:[0,3,7,11],
  '11':[0,2,4,5,7,10], m11:[0,2,3,5,7,10], maj13:[0,2,4,5,7,9,11],
  '13':[0,2,4,5,7,9,10], '7#5':[0,4,8,10], '7b5':[0,4,6,10],
  '7#9':[0,3,4,7,10], '7b9':[0,1,4,7,10]
};
const chordAliases = { maj:'', M:'', min:'m', minor:'m', '-':'m', M7:'maj7', M9:'maj9',
  min7:'m7', mM7:'mMaj7', sus:'sus4', '+':'aug', '°':'dim', '°7':'dim7', 'ø':'m7b5', 'ø7':'m7b5', '7+':'aug7' };
const chordCache = new Map();
const standardShapes = {
  C:[-1,3,2,0,1,0], D:[-1,-1,0,2,3,2], E:[0,2,2,1,0,0], G:[3,2,0,0,0,3],
  A:[-1,0,2,2,2,0], Am:[-1,0,2,2,1,0], Em:[0,2,2,0,0,0],
  Dm:[-1,-1,0,2,3,1], A7:[-1,0,2,0,2,0], E7:[0,2,0,1,0,0],
  D7:[-1,-1,0,2,1,2], G7:[3,2,0,0,0,1],
  'D/F#':[2,-1,0,2,3,2], Cadd9:[-1,3,2,0,3,3], Em7:[0,2,2,0,3,0]
};

function parseGuitarChord(name) {
  const match = name.match(/^([A-G])([#b♯♭]{0,2})(.*?)(?:\/([A-G])([#b♯♭]{0,2}))?$/);
  if (!match) return null;
  const [, root, accidental, rawQuality, bass, bassAccidental] = match;
  const pitch = (note, marks) => (chordNotes[note] + [...marks].reduce(
    (offset, mark) => offset + ('#♯'.includes(mark) ? 1 : -1), 0) + 12) % 12;
  const rootPitch = pitch(root, accidental);
  const quality = rawQuality.replace(/\s|\(|\)/g, '');
  const canonical = chordAliases[quality] ?? quality;
  const intervals = chordIntervals[canonical];
  if (!Array.isArray(intervals)) return null;
  return { root, rootPitch, rootName: root + accidental + rawQuality, canonical, intervals,
    bassPitch: bass ? pitch(bass, bassAccidental) : rootPitch };
}

const optionalVoicingIntervals = {
  '11':[4,7], m11:[7], maj13:[2,5,7], '13':[2,5,7], '7#9':[7], '7b9':[7]
};

function chordInversions(name) {
  const parsed = parseGuitarChord(name);
  if (!parsed) return [];
  const { root, rootName, rootPitch, canonical, intervals } = parsed;
  const letters = 'CDEFGAB';
  const offsets = { 1:1, 2:1, 3:2, 4:2, 5:3, 6:4, 7:4, 8:4, 9:5, 10:6, 11:6 };
  const names = intervals.map(interval => {
    if (interval === 0) return { name: rootName, label: rootName + ' · Root position' };
    const degree = interval === 9 && canonical === 'dim7' ? 6 :
      interval === 3 && canonical === '7#9' ? 1 : offsets[interval];
    const letter = letters[(letters.indexOf(root) + degree) % letters.length];
    const pitch = (rootPitch + interval) % 12;
    const accidental = (pitch - chordNotes[letter] + 18) % 12 - 6;
    const bass = letter + (accidental < 0 ? 'b'.repeat(-accidental) : '#'.repeat(accidental));
    return { name: rootName + '/' + bass, label: rootName + '/' + bass + ' · Bass ' + bass };
  });
  if (!names.some(option => option.name === name)) names.push({ name, label: name + ' · As written' });
  return names;
}

function guitarShape(name) {
  if (chordCache.has(name)) return chordCache.get(name);
  const known = standardShapes[name];
  if (Array.isArray(known)) return known;
  const parsed = parseGuitarChord(name);
  if (!parsed) return null;
  const shape = findGuitarShape(parsed, 1, 12, true);
  if (chordCache.size >= 256) chordCache.clear();
  chordCache.set(name, shape);
  return shape;
}

function findGuitarShape(parsed, firstFret, lastFret, includeOpen, allowReduced = false) {
  const { rootPitch, bassPitch, intervals, canonical } = parsed;
  const optional = [...(optionalVoicingIntervals[canonical] || [])];
  if (allowReduced && intervals.length >= 5) optional.push(7);
  const required = new Set(intervals.filter(interval => !optional.includes(interval))
    .map(interval => (rootPitch + interval) % 12));
  required.add(bassPitch);
  // The major third and 11th clash in common dominant 11 and 13 guitar shapes.
  const omitted = ['11', '13', 'maj13'].includes(canonical) ? (canonical === '11' ? 4 : 5) : -1;
  const tones = new Set(intervals.filter(interval => interval !== omitted).map(interval => (rootPitch + interval) % 12));
  tones.add(bassPitch);
  let best = null;
  let bestScore = Infinity;
  const shape = [];
  for (let position = firstFret; position <= lastFret; position++) {
    const frets = [-1, position, position + 1, position + 2, position + 3];
    if (includeOpen) frets.splice(1, 0, 0);
    const possibilities = guitarTuning.map(open => frets
      .filter(fret => fret < 0 || tones.has((open + fret) % 12)));
    function visit(index, sounding, handNotes, used) {
      if (index === 6) {
        if ([...required].some(note => !used.has(note)) || sounding < 3 && required.size > 2) return;
        const lowest = Math.min(...shape.map((fret, string) => fret < 0 ? Infinity : guitarMidi[string] + fret));
        if (lowest % 12 !== bassPitch) return;
        const first = shape.findIndex(fret => fret >= 0);
        const last = shape.findLastIndex(fret => fret >= 0);
        const gaps = shape.slice(first, last).filter(fret => fret < 0).length;
        const score = position * 1.6 + handNotes * .7 + gaps * 2 - sounding - used.size * 2;
        if (score < bestScore) {
          best = [...shape];
          bestScore = score;
        }
        return;
      }
      for (const fret of possibilities[index]) {
        const played = fret >= 0;
        const note = (guitarTuning[index] + fret) % 12;
        if (played && !sounding && note !== bassPitch) continue;
        if (handNotes + Number(fret > 0) > 4) continue;
        shape[index] = fret;
        const next = new Set(used);
        if (played) next.add(note);
        visit(index + 1, sounding + Number(played), handNotes + Number(fret > 0), next);
      }
    }
    visit(0, 0, 0, new Set());
  }
  return best;
}

const movableMajorShapes = [
  ['C', 0, standardShapes.C],
  ['A', 9, standardShapes.A],
  ['G', 7, standardShapes.G],
  ['E', 4, standardShapes.E],
  ['D', 2, standardShapes.D]
];

function chordVoicings(name) {
  const parsed = parseGuitarChord(name);
  if (!parsed) return [];
  if (parsed.canonical === '' && parsed.rootPitch === parsed.bassPitch) {
    return movableMajorShapes.map(([label, rootPitch, frets]) => {
      const shift = (parsed.rootPitch - rootPitch + 12) % 12;
      return { label: label + ' shape', shape: frets.map(fret => fret < 0 ? -1 : fret + shift) };
    }).sort((left, right) => Math.max(...left.shape) - Math.max(...right.shape));
  }
  const candidates = [guitarShape(name)];
  for (const start of [1, 4, 7, 10, 13]) {
    candidates.push(findGuitarShape(parsed, start, start + 2, start === 1, true));
  }
  const result = new Map();
  for (const shape of candidates.filter(Boolean)) {
    const first = Math.min(...shape.filter(fret => fret >= 0));
    result.set(shape.join(','), { shape, label: first === 0 ? 'Open position' : 'From fret ' + first });
  }
  return [...result.values()];
}

function chordDiagram(name, { shape = guitarShape(name), label = '', playable = false } = {}) {
  const block = element('figure', 'chord-diagram');
  block.append(element('figcaption', '', label ? name + ' · ' + label : name));
  if (!shape) {
    block.append(element('p', 'muted', 'Diagram unavailable for this chord.'));
    return block;
  }
  const fretStart = Math.max(...shape) <= 4 ? 1 : Math.min(...shape.filter(fret => fret > 0));
  const caption = 'Frets ' + fretStart + ' to ' + (fretStart + 3) +
    '. Low E to high e: ' + shape.map(fret => fret < 0 ? 'muted' : fret === 0 ? 'open' : 'fret ' + fret).join(', ');
  const ns = 'http://www.w3.org/2000/svg';
  function draw(tag, attributes, value) {
    const node = document.createElementNS(ns, tag);
    for (const [key, setting] of Object.entries(attributes)) node.setAttribute(key, setting);
    if (value) node.textContent = value;
    return node;
  }
  const svg = draw('svg', { viewBox:'0 0 150 120', role:'img', 'aria-label':caption });
  for (let index = 0; index < 5; index++) {
    const y = 28 + index * 17;
    svg.append(draw('line', { x1:32, x2:122, y1:y, y2:y, 'stroke-width':index === 0 && fretStart === 1 ? 3 : 1 }));
  }
  for (let index = 0; index < 4; index++) {
    svg.append(draw('text', { x:15, y:40 + index * 17, class:'fret-number' }, String(fretStart + index)));
  }
  shape.forEach((fret, index) => {
    const x = 32 + index * 18;
    svg.append(draw('line', { x1:x, x2:x, y1:28, y2:96 }));
    if (fret > 0) svg.append(draw('circle', { cx:x, cy:36.5 + (fret - fretStart) * 17, r:5.5 }));
    else svg.append(draw('text', { x, y:20 }, fret === 0 ? '○' : '×'));
    svg.append(draw('text', { x, y:112 }, ['E','A','D','G','B','e'][index]));
  });
  block.append(svg);
  const parsed = parseGuitarChord(name);
  if (parsed) {
    const sounded = new Set(shape.flatMap((fret, index) => fret < 0 ? [] : [(guitarTuning[index] + fret) % 12]));
    if (parsed.intervals.some(interval => !sounded.has((parsed.rootPitch + interval) % 12))) {
      block.append(element('p', 'muted voicing-note', 'Reduced guitar voicing'));
    }
  }
  if (playable) {
    const play = element('button', 'play-chord', 'Play');
    play.type = 'button';
    play.setAttribute('aria-label', 'Play ' + name + (label ? ', ' + label : ''));
    play.onclick = () => playChordShape(shape);
    block.append(play);
  }
  return block;
}

const sustain = document.getElementById('sustain');
const volume = document.getElementById('volume');
try {
  sustain.checked = localStorage.getItem('guitar-songs.sustain') !== 'false';
  volume.value = localStorage.getItem('guitar-songs.volume') ?? '150';
} catch {}
function updateInstrumentAudio() {
  document.getElementById('volume-label').textContent = volume.value + '%';
  try {
    localStorage.setItem('guitar-songs.sustain', sustain.checked);
    localStorage.setItem('guitar-songs.volume', volume.value);
  } catch {}
}
sustain.onchange = volume.oninput = updateInstrumentAudio;
updateInstrumentAudio();
let chordAudio;
let chordStrum;
let chordPlayback = 0;
function stopChordSound() {
  chordPlayback++;
  chordStrum?.stop();
  chordStrum = undefined;
  document.getElementById('chord-audio-status').hidden = true;
}

function playChordShape(shape) {
  return playGuitarNotes(shape.flatMap((fret, index) => fret < 0 ? [] : [guitarMidi[index] + fret]));
}

async function playGuitarNotes(notes) {
  stopChordSound();
  const request = chordPlayback;
  const status = document.getElementById('chord-audio-status');
  try {
    const AudioEngine = window.AudioContext || window.webkitAudioContext;
    chordAudio ||= new AudioEngine();
    await chordAudio.resume();
    if (request !== chordPlayback) return;
    const rate = chordAudio.sampleRate;
    const sound = chordAudio.createBuffer(1, Math.ceil(rate * (sustain.checked ? 3.8 : 1.65)), rate);
    const samples = sound.getChannelData(0);
    notes.forEach((note, string) => {
      const angularRate = 2 * Math.PI * 440 * 2 ** ((note - 69) / 12) / rate;
      const start = Math.round(rate * string * 0.038);
      for (let index = start; index < samples.length; index++) {
        const elapsed = (index - start) / rate;
        const phase = angularRate * (index - start);
        const fundamental = Math.sin(phase);
        const overtones = 0.48 * Math.sin(phase * 2) + 0.24 * Math.sin(phase * 3) + 0.12 * Math.sin(phase * 4);
        const envelope = Math.min(1, elapsed / 0.004) * Math.exp(-elapsed * (sustain.checked ? 2.1 : 4.5));
        samples[index] += (fundamental + overtones * Math.exp(-elapsed * 6)) * envelope * 0.68 / notes.length;
      }
    });
    if (sustain.checked) {
      // Short, decaying room reflections mixed into the sustained pluck.
      for (const [seconds, gain] of [[0.043, 0.19], [0.073, 0.13], [0.119, 0.09]]) {
        const delay = Math.round(rate * seconds);
        for (let i = delay; i < samples.length; i++) samples[i] += gain * samples[i - delay];
      }
    }
    const gain = chordAudio.createGain();
    gain.gain.value = Number(volume.value) / 100;
    const limiter = chordAudio.createDynamicsCompressor();
    limiter.threshold.value = -3;
    limiter.ratio.value = 16;
    gain.connect(limiter);
    limiter.connect(chordAudio.destination);
    const source = chordAudio.createBufferSource();
    source.buffer = sound;
    source.connect(gain);
    source.onended = () => {
      source.disconnect();
      gain.disconnect();
      limiter.disconnect();
      if (chordStrum === source) chordStrum = undefined;
    };
    chordStrum = source;
    source.start();
  } catch {
    if (request !== chordPlayback) return;
    status.textContent = 'Chord audio is unavailable in this browser.';
    status.hidden = false;
  }
}

function showChordDiagrams(names, title, lookup = false) {
  pauseScroll();
  document.getElementById('diagram-title').textContent = title;
  document.getElementById('chord-search-form').hidden = !lookup;
  const grid = document.getElementById('diagram-grid');
  const controls = document.getElementById('diagram-inversions');
  controls.replaceChildren();
  stopChordSound();
  function showVoicings(name) {
    const voicings = chordVoicings(name);
    grid.replaceChildren(...(voicings.length
      ? voicings.map(voicing => chordDiagram(name, { ...voicing, playable: true }))
      : [chordDiagram(name)]));
  }
  if (names.length === 1) showVoicings(names[0]);
  else grid.replaceChildren(...names.map(name => chordDiagram(name, { playable: true })));
  const options = names.length === 1 && (lookup || title === 'Guitar chord') ? chordInversions(names[0]) : [];
  if (options.length > 1) {
    const label = element('label', '', 'Bass note / inversion');
    const select = element('select');
    for (const choice of options) {
      const option = element('option', '', choice.label);
      option.value = choice.name;
      select.append(option);
    }
    select.value = names[0];
    select.onchange = () => {
      stopChordSound();
      showVoicings(select.value);
    };
    label.append(select);
    controls.append(label);
  }
  const dialog = document.getElementById('diagram-dialog');
  if (!dialog.open) dialog.showModal();
}

function renderChordReference(names) {
  const section = elements['song-chords'];
  section.hidden = !names.length;
  elements['chord-count'].textContent = names.length;
  const list = elements['song-chord-buttons'];
  list.replaceChildren();
  for (const name of names.slice(0, 5)) list.append(chordDiagram(name));
  elements['all-chords'].onclick = () => showChordDiagrams(names, 'Chords in this song');
}

const chordFamilies = [
  ['Basic Triads & Power Chords', [
    ['Major', '', '1 – 3 – 5', 'Bright and resolved.', 'C'],
    ['Minor', 'm', '1 – ♭3 – 5', 'Moody and introspective.', 'A'],
    ['Power Chord / 5th', '5', '1 – 5 or 1 – 5 – 8', 'Punchy, with no major or minor third. Common in rock and metal.', 'E'],
    ['Suspended 2nd', 'sus2', '1 – 2 – 5', 'An open sound with a second in place of the third.', 'D'],
    ['Suspended 4th', 'sus4', '1 – 4 – 5', 'A suspended sound that often resolves to a major or minor chord.', 'A'],
    ['Diminished', 'dim', '1 – ♭3 – ♭5', 'Unstable color used in passing and leading chords.', 'B'],
    ['Augmented', 'aug', '1 – 3 – ♯5', 'A symmetrical triad with a dreamy or suspenseful sound.', 'C']
  ]],
  ['Seventh Chords', [
    ['Major 7th', 'maj7', '1 – 3 – 5 – 7', 'Smooth, lush, and often heard in jazz.', 'C'],
    ['Minor 7th', 'm7', '1 – ♭3 – 5 – ♭7', 'Mellow and soulful. Common in jazz, R&B, and neo-soul.', 'A'],
    ['Dominant 7th', '7', '1 – 3 – 5 – ♭7', 'Bluesy tension that often resolves to the tonic.', 'G'],
    ['Half-Diminished 7th', 'm7b5', '1 – ♭3 – ♭5 – ♭7', 'Dark color heard in minor progressions and jazz turnarounds.', 'B'],
    ['Diminished 7th', 'dim7', '1 – ♭3 – ♭5 – ♭♭7', 'Symmetrical tension useful for chromatic motion.', 'B'],
    ['Minor-Major 7th', 'mMaj7', '1 – ♭3 – 5 – 7', 'A minor triad with a major seventh and a cinematic quality.', 'A'],
    ['Augmented 7th', 'aug7', '1 – 3 – ♯5 – ♭7', 'An augmented triad with a minor seventh.', 'C'],
    ['Dominant 7sus4', '7sus4', '1 – 4 – 5 – ♭7', 'Floating dominant tension with a fourth in place of the third.', 'G']
  ]],
  ['Extended Chords', [
    ['Add9', 'add9', '1 – 3 – 5 – 9', 'An airy major triad with a ninth and no seventh.', 'C'],
    ['Minor Add9', 'madd9', '1 – ♭3 – 5 – 9', 'A minor triad with a ninth and no seventh.', 'A'],
    ['Major 9th', 'maj9', '1 – 3 – 5 – 7 – 9', 'A warm major seventh chord with added color.', 'C'],
    ['Minor 9th', 'm9', '1 – ♭3 – 5 – ♭7 – 9', 'Smooth and expressive minor seventh color.', 'A'],
    ['Dominant 9th', '9', '1 – 3 – 5 – ♭7 – 9', 'A grooving dominant sound heard in funk and blues.', 'C'],
    ['Dominant 11th', '11', '1 – 3 – 5 – ♭7 – 9 – 11', 'Layered dominant sound. Guitar voicings often leave out the major third.', 'C'],
    ['Minor 11th', 'm11', '1 – ♭3 – 5 – ♭7 – 9 – 11', 'Floating, modal color heard in jazz and R&B.', 'A'],
    ['Major 13th', 'maj13', '1 – 3 – 5 – 7 – 9 – 11 – 13', 'Expansive major sound. Guitar voicings commonly omit the fifth or 11th.', 'C'],
    ['Dominant 13th', '13', '1 – 3 – 5 – ♭7 – 9 – 11 – 13', 'Full dominant color. Guitar voicings commonly omit the fifth or 11th.', 'C']
  ]],
  ['Sixth & Altered Chords', [
    ['Major 6th', '6', '1 – 3 – 5 – 6', 'Sweet vintage color heard in swing, country, and oldies.', 'C'],
    ['Minor 6th', 'm6', '1 – ♭3 – 5 – 6', 'Bittersweet minor color with a major sixth.', 'A'],
    ['Dominant 7 Sharp 5', '7#5', '1 – 3 – ♯5 – ♭7', 'An altered fifth that builds tension before a resolution.', 'C'],
    ['Dominant 7 Flat 5', '7b5', '1 – 3 – ♭5 – ♭7', 'A flattened fifth adds a darker dominant tension.', 'C'],
    ['Dominant 7 Sharp 9', '7#9', '1 – 3 – 5 – ♭7 – ♯9', 'The Hendrix chord pairs the major third with a sharp ninth.', 'E'],
    ['Dominant 7 Flat 9', '7b9', '1 – 3 – 5 – ♭7 – ♭9', 'A close, dissonant dominant tension common before a minor resolution.', 'C']
  ]]
];

function mountChordLibrary(panel) {
  const roots = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];
  const qualities = [
    ['major', ''],
    ['minor', 'm'],
    ['5', '5'],
    ['7', '7'],
    ['m7', 'm7'],
    ['maj7', 'maj7'],
    ['sus2', 'sus2'],
    ['sus4', 'sus4'],
    ['dim', 'dim'],
    ['aug', 'aug'],
    ['add9', 'add9'],
    ['6', '6'],
    ['m6', 'm6'],
    ['9', '9'],
    ['m9', 'm9'],
    ['maj9', 'maj9'],
    ['7sus4', '7sus4'],
    ['dim7', 'dim7'],
    ['m7b5', 'm7b5']
  ];
  let selectedRoot = 'C';
  let selectedQuality = '';
  let voicingIndex = 0;

  const browser = element('div', 'chord-browser-ui');
  const rootStrip = element('div', 'chord-strip chord-root-strip');
  rootStrip.setAttribute('role', 'tablist');
  rootStrip.setAttribute('aria-label', 'Chord root note');

  const qualityStrip = element('div', 'chord-strip chord-quality-strip');
  qualityStrip.setAttribute('role', 'tablist');
  qualityStrip.setAttribute('aria-label', 'Chord quality');

  const stage = element('div', 'chord-browser-stage');
  const diagramWrap = element('div', 'chord-browser-diagram');
  const bottomBar = element('div', 'chord-browser-bottom');

  const speakerBtn = element('button', 'chord-browser-speaker');
  speakerBtn.type = 'button';
  speakerBtn.setAttribute('aria-label', 'Play chord');
  speakerBtn.title = 'Play chord';
  speakerBtn.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><use href="#icon-speaker"/></svg>';

  const pages = element('div', 'voicing-pages');
  pages.setAttribute('role', 'group');
  pages.setAttribute('aria-label', 'Chord voicings');

  const handBtn = element('button', 'chord-browser-hand');
  handBtn.type = 'button';
  handBtn.setAttribute('aria-label', 'View all voicings and inversions');
  handBtn.title = 'View all voicings and inversions';
  handBtn.innerHTML = `<svg viewBox="0 0 36 40" aria-hidden="true">
    <rect x="7" y="4" width="3.5" height="16" rx="1.75" fill="#3b9ae1"/>
    <rect x="12.5" y="1" width="3.5" height="19" rx="1.75" fill="#f5a623"/>
    <rect x="18" y="2.5" width="3.5" height="17.5" rx="1.75" fill="#c86dd7"/>
    <rect x="23.5" y="7" width="3.5" height="14" rx="1.75" fill="#e74c3c"/>
    <path d="M7 18 C7 16 27 16 27 19 L27 28 C27 33 23 36 17 36 C11 36 7 32 7 27 Z" fill="#f5f5f5"/>
    <path d="M7 24 L3.5 20.5 C2.5 19.5 4 17.5 5.5 18.5 L9 22 Z" fill="#f5f5f5"/>
  </svg>`;

  bottomBar.append(speakerBtn, pages, handBtn);
  stage.append(diagramWrap, bottomBar);
  browser.append(rootStrip, qualityStrip, stage);
  panel.append(browser);

  const rootButtons = roots.map(note => {
    const btn = element('button', 'chord-strip-item', note);
    btn.type = 'button';
    btn.setAttribute('role', 'tab');
    btn.onclick = () => {
      selectedRoot = note;
      voicingIndex = 0;
      render();
      btn.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
    };
    rootStrip.append(btn);
    return [note, btn];
  });

  const qualityButtons = qualities.map(([label, suffix]) => {
    const btn = element('button', 'chord-strip-item', label);
    btn.type = 'button';
    btn.setAttribute('role', 'tab');
    btn.onclick = () => {
      selectedQuality = suffix;
      voicingIndex = 0;
      render();
      btn.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
    };
    qualityStrip.append(btn);
    return [suffix, btn];
  });

  function renderBrowserNeck(shape, chordName) {
    const fretted = shape.filter(fret => fret > 0);
    const first = Math.max(...fretted) <= 5 ? 1 : Math.min(...fretted);
    const neck = element('table');
    neck.id = 'browse-board';
    neck.setAttribute('aria-label', chordName + ' fingering, high E to low E');
    renderNeck(neck, Math.max(first + 3, ...fretted), (cell, midi, string, fret) => {
      if (fret === 0 && shape[string] < 0) {
        cell.append(element('span', 'muted-string', '×'));
      } else if (shape[string] === fret) {
        const note = element('button', '', (chordName.includes('b') ? flatNotes : sharpNotes)[midi % 12]);
        note.type = 'button';
        note.setAttribute('aria-label', 'Play ' + tuningNoteName(midi) + ', string ' + (6 - string));
        note.onclick = () => playGuitarNotes([midi]);
        cell.append(note);
      }
    }, first);
    const wrap = element('div','fretboard-scroll browse-neck');
    wrap.append(neck);
    return wrap;
  }

  function render() {
    rootButtons.forEach(([note, btn]) => {
      const active = note === selectedRoot;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-selected', String(active));
    });
    qualityButtons.forEach(([suffix, btn]) => {
      const active = suffix === selectedQuality;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-selected', String(active));
    });

    const chordName = selectedRoot + selectedQuality;
    const voicings = chordVoicings(chordName);
    const fallback = guitarShape(chordName);
    const list = voicings.length ? voicings : (fallback ? [{ shape: fallback, label: 'Standard' }] : []);
    if (voicingIndex >= list.length) voicingIndex = 0;

    diagramWrap.replaceChildren();
    pages.replaceChildren();

    if (!list.length) {
      diagramWrap.append(element('p', 'muted', 'Diagram unavailable for ' + chordName + '.'));
      speakerBtn.disabled = true;
      return;
    }

    const current = list[voicingIndex];
    diagramWrap.append(renderBrowserNeck(current.shape, chordName));
    speakerBtn.disabled = false;
    speakerBtn.onclick = () => playChordShape(current.shape);
    handBtn.onclick = () => showChordDiagrams([chordName], 'Guitar chord');

    function pageButton(label, target, description) {
      const control=element('button','',label);
      control.type='button';
      control.title=description;
      control.setAttribute('aria-label',description);
      control.disabled=target<0 || target>=list.length;
      if(target===voicingIndex) control.setAttribute('aria-current','page');
      control.onclick=()=>{
        voicingIndex=target;
        render();
        pages.querySelector('[aria-current]')?.focus({preventScroll:true});
      };
      pages.append(control);
    }
    pageButton('‹',voicingIndex-1,'Previous voicing');
    list.forEach((v,i)=>pageButton(String(i+1),i,chordName+' voicing '+(i+1)+' · '+v.label));
    pageButton('›',voicingIndex+1,'Next voicing');
  }

  render();
}

document.getElementById('diagram-dialog').addEventListener('close', stopChordSound);

const chordSearchForm = document.getElementById('chord-search-form');
const chordSearchInput = document.getElementById('chord-name');
const chordSearchStatus = document.getElementById('chord-search-status');
const chordLookupTitle = 'Search guitar chords';

function openChordSearch() {
  chordSearchForm.reset();
  chordSearchStatus.hidden = true;
  showChordDiagrams([], chordLookupTitle, true);
  chordSearchInput.focus();
}

chordSearchForm.addEventListener('submit', event => {
  event.preventDefault();
  const name = chordSearchInput.value.trim().replace(/\s+/g, '')
    .replaceAll('♯', '#').replaceAll('♭', 'b')
    .replace(/(^|\/)([a-g])/gi, (_, separator, note) => separator + note.toUpperCase());
  if (!parseGuitarChord(name)) {
    showChordDiagrams([], chordLookupTitle, true);
    chordSearchStatus.textContent = 'Chord not recognized. Try G, F#m, Bbmaj7, or D/F#.';
    chordSearchStatus.hidden = false;
    return;
  }
  chordSearchStatus.hidden = true;
  showChordDiagrams([name], chordLookupTitle, true);
});
