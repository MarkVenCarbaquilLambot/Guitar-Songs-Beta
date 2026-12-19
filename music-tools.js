'use strict';

const toolTabs = [...document.querySelectorAll('.bottom-nav button[data-page], .desktop-nav-card button[data-page]')];
let activeTool = 'book';
const previousTools = [];
function showTool(page, remember = true) {
  if (page === activeTool) return;
  if (page === 'book') previousTools.length = 0;
  else if (remember) previousTools.push(activeTool);
  if (activeTool === 'tuner') stopTuner();
  if (activeTool === 'metronome') stopMetronome();
  if (activeTool === 'book') { pauseScroll(); songAudio.pause(); resetYouTube(); }
  if (activeTool === 'practice') leavePractice();
  elements[activeTool + '-page'].hidden = true;
  activeTool = page;
  elements[page + '-page'].hidden = false;
  const parent = ['tuner','metronome'].includes(page) ? 'tools' : page === 'practice' ? 'play' : page;
  for (const tab of toolTabs) {
    const selected = tab.dataset.page === parent;
    if (selected) tab.setAttribute('aria-current', 'page');
    else tab.removeAttribute('aria-current');
  }
  if (page === 'tools' || page === 'play') refreshHubCards();
  window.scrollTo(0, 0);
  (elements[page + '-heading'] || elements[elements.song.hidden ? 'search' : 'title'])
    .focus({ preventScroll: true });
}

function openSongbook() {
  showTool('book');
  returnToLibrary();
}
elements['brand-home'].onclick = openSongbook;
for (const tab of toolTabs) tab.onclick = tab.dataset.page === 'book' ? openSongbook : () => showTool(tab.dataset.page);
elements['search-chord-name'].onclick = openChordSearch;

// Donate & App Download modal
(() => {
  const donateBtn = elements['open-donate'];
  const donateDialog = elements['donate-dialog'];
  const qrImg = elements['donate-qr-img'];
  const qrPlaceholder = elements['donate-qr-placeholder'];
  const downloadStatus = elements['donate-download-status'];
  if (!donateBtn || !donateDialog) return;

  const qrCandidates = [
    'backend/gcash-qr/gcash-qr.png',
    'backend/gcash-qr/gcash-qr.jpg',
    'backend/gcash-qr/gcash-qr.jpeg',
    'backend/gcash-qr/gcash-qr.webp'
  ];

  async function resolveQrImage() {
    for (const src of qrCandidates) {
      try {
        const res = await fetch(src, { method: 'HEAD', cache: 'no-store' });
        if (res.ok) {
          qrImg.src = src;
          qrImg.hidden = false;
          qrPlaceholder.hidden = true;
          return;
        }
      } catch {}
    }
    qrImg.hidden = true;
    qrPlaceholder.hidden = false;
  }

  donateBtn.onclick = () => {
    pauseScroll();
    downloadStatus.hidden = true;
    downloadStatus.textContent = '';
    resolveQrImage();
    donateDialog.showModal();
  };

  for (const id of ['download-android', 'download-windows']) {
    const link = elements[id];
    if (!link) continue;
    link.addEventListener('click', async event => {
      downloadStatus.hidden = true;
      try {
        const res = await fetch(link.getAttribute('href'), { method: 'HEAD', cache: 'no-store' });
        if (!res.ok) {
          event.preventDefault();
          downloadStatus.textContent = 'Installer file not yet uploaded to ' + link.getAttribute('href') + '.';
          downloadStatus.hidden = false;
        }
      } catch {
        // Allow native download attempt if HEAD is blocked
      }
    });
  }
})();

// Guitar Tuner
const tuningPresets = {
  standard: guitarMidi,
  dropD: [38, 45, 50, 55, 59, 64],
  halfDown: guitarMidi.map(note => note - 1)
};
let tuningMode = 'standard';
let tuningTargets = [...guitarMidi];
let selectedString = 0;
const minTuningNote = 28;
const maxTuningNote = 76;
const tuningKey = 'guitar-songs.tuner';
try {
  const saved = JSON.parse(localStorage.getItem(tuningKey));
  if (Object.hasOwn(tuningPresets, saved?.mode)) {
    tuningMode = saved.mode;
    tuningTargets = [...tuningPresets[tuningMode]];
  } else if (saved?.mode === 'custom' && saved.targets?.length === 6 &&
      saved.targets.every(note => Number.isInteger(note) && note >= minTuningNote && note <= maxTuningNote)) {
    tuningMode = saved.mode;
    tuningTargets = saved.targets;
  }
} catch {}

function tuningNoteName(note) {
  return sharpNotes[((note % 12) + 12) % 12] + (Math.floor(note / 12) - 1);
}

function tuningNoteLetter(note) {
  return sharpNotes[((note % 12) + 12) % 12];
}

function selectOption(label, value) {
  const option = element('option', '', label);
  option.value = value;
  return option;
}

const stringButtons = guitarMidi.map((_, index) => {
  const button = element('button', 'tuner-string-btn');
  button.type = 'button';
  button.onclick = () => {
    selectedString = index;
    playGuitarNotes([tuningTargets[index]]);
    renderTuningTargets();
    resetTunerReadout();
  };
  return button;
});

// Left column (top to bottom): D (2), A (1), E (0)
elements['tuning-strings-left'].append(stringButtons[2], stringButtons[1], stringButtons[0]);
// Right column (top to bottom): G (3), B (4), e (5)
elements['tuning-strings-right'].append(stringButtons[3], stringButtons[4], stringButtons[5]);

const targetNoteInput = elements['target-note'];
for (let note = minTuningNote; note <= maxTuningNote; note++) {
  targetNoteInput.append(selectOption(tuningNoteName(note), note));
}

function renderTuningTargets() {
  elements['tuning-preset'].value = tuningMode;
  targetNoteInput.value = tuningTargets[selectedString];
  elements['tuner-custom-wrap'].hidden = tuningMode !== 'custom';
  stringButtons.forEach((button, index) => {
    const fullNote = tuningNoteName(tuningTargets[index]);
    button.textContent = tuningNoteLetter(tuningTargets[index]);
    button.setAttribute('aria-label', 'String ' + (6 - index) + ', ' + fullNote);
    button.setAttribute('aria-pressed', String(selectedString === index));
    const peg = document.getElementById('peg-' + index);
    if (peg) peg.classList.toggle('active', selectedString === index);
  });
  if (!elements['pitch-scale'].hasAttribute('data-signal')) {
    elements['tuner-note-badge'].textContent = tuningNoteLetter(tuningTargets[selectedString]);
  }
}
renderTuningTargets();

function saveTuning() {
  try { localStorage.setItem(tuningKey, JSON.stringify({ mode: tuningMode, targets: tuningTargets })); } catch {}
  renderTuningTargets();
  resetTunerReadout();
}

elements['tuning-preset'].onchange = event => {
  tuningMode = event.target.value;
  if (tuningMode !== 'custom') tuningTargets = [...tuningPresets[tuningMode]];
  saveTuning();
};
targetNoteInput.onchange = () => {
  tuningTargets[selectedString] = Number(targetNoteInput.value);
  tuningMode = 'custom';
  saveTuning();
};

const AudioEngine = window.AudioContext || window.webkitAudioContext;
const tunerButton = elements['tuner-toggle'];
let microphone;
let tunerContext;
let tunerFrame = 0;
let tunerRequest = 0;
let tunerPending = false;
let wasInTune = false;
let lastChimeTime = 0;
let wavePhase = 0;

function playInTuneChime() {
  const nowMs = performance.now();
  if (nowMs - lastChimeTime < 2200) return;
  lastChimeTime = nowMs;
  try {
    const ctx = tunerContext || new AudioEngine();
    const now = ctx.currentTime;
    const notes = [880, 1318.51]; // A5 -> E6 pleasant confirmation chime
    notes.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + i * 0.08);
      gain.gain.setValueAtTime(0.001, now + i * 0.08);
      gain.gain.linearRampToValueAtTime(0.14, now + i * 0.08 + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.08 + 0.32);
      osc.connect(gain).connect(ctx.destination);
      osc.start(now + i * 0.08);
      osc.stop(now + i * 0.08 + 0.34);
    });
  } catch {}
}

function updateTunerWave(cents, active) {
  const path = elements['tuner-wave-path'];
  if (!path) return;
  if (!active) {
    path.setAttribute('d', 'M 160 0 L 160 200');
    return;
  }
  wavePhase += 0.35;
  const clamped = Math.max(-50, Math.min(50, cents));
  const xCenter = 160 + clamped * 2.2;
  const inTune = Math.abs(cents) <= 5;
  const amp = inTune ? 3 : Math.min(18, 5 + Math.abs(cents) * 0.3);
  let d = `M ${xCenter.toFixed(1)} 0`;
  for (let y = 10; y <= 200; y += 10) {
    const envelope = Math.sin((y / 200) * Math.PI);
    const x = xCenter + Math.sin(wavePhase + y * 0.14) * amp * envelope;
    d += ` L ${x.toFixed(1)} ${y}`;
  }
  path.setAttribute('d', d);
}

function tunerStatus(message) {
  if (elements['tuner-status'].textContent !== message) elements['tuner-status'].textContent = message;
}

function resetTunerReadout() {
  wasInTune = false;
  elements['detected-pitch'].textContent = '—';
  elements['pitch-scale'].removeAttribute('data-signal');
  elements['pitch-scale'].removeAttribute('data-in-tune');
  elements['pitch-scale'].removeAttribute('data-state');
  elements['pitch-scale'].style.setProperty('--pitch-offset', '0%');
  elements['tuner-note-badge'].textContent = tuningNoteLetter(tuningTargets[selectedString]);
  elements['tuner-direction'].textContent = microphone ? 'Listening…' : 'Ready';
  updateTunerWave(0, false);
  tunerStatus(tunerPending ? 'Waiting for microphone permission…' : microphone
    ? 'Pluck string ' + (6 - selectedString) + ' (' + tuningNoteName(tuningTargets[selectedString]) + ').'
    : 'Select a string and start the microphone.');
}

function stopTuner() {
  tunerRequest++;
  tunerPending = false;
  cancelAnimationFrame(tunerFrame);
  microphone?.getTracks().forEach(track => track.stop());
  microphone = undefined;
  tunerContext?.close().catch(() => {});
  tunerContext = undefined;
  tunerButton.textContent = 'Start microphone';
  resetTunerReadout();
}

// Use the normalized squared difference between a waveform and delayed copies of it.
function detectGuitarPitch(samples, rate, differences) {
  let energy = 0;
  for (const sample of samples) energy += sample * sample;
  if (energy / samples.length < 0.00001) return null;
  const minLag = Math.floor(rate / 1000);
  const maxLag = Math.min(differences.length - 1, Math.ceil(rate / 32));
  const windowSize = samples.length - maxLag;
  let total = 0;
  differences[0] = 1;
  for (let lag = 1; lag <= maxLag; lag++) {
    let difference = 0;
    for (let index = 0; index < windowSize; index++) {
      const delta = samples[index] - samples[index + lag];
      difference += delta * delta;
    }
    total += difference;
    differences[lag] = total ? difference * lag / total : 1;
    if (lag > minLag && differences[lag - 1] < 0.15 &&
        differences[lag] >= differences[lag - 1]) {
      const left = differences[lag - 2];
      const center = differences[lag - 1];
      const right = differences[lag];
      const offset = (left - right) / (2 * (left + right - 2 * center));
      return rate / (lag - 1 + (Number.isFinite(offset) ? offset : 0));
    }
  }
  return null;
}

function displayTunerPitch(hz) {
  const target = 440 * 2 ** ((tuningTargets[selectedString] - 69) / 12);
  const cents = Math.round(1200 * Math.log2(hz / target));
  const detected = tuningNoteLetter(Math.round(69 + 12 * Math.log2(hz / 440)));
  const scale = elements['pitch-scale'];
  const inTune = Math.abs(cents) <= 5;
  const clampedOffset = Math.max(-42, Math.min(42, cents * 0.85));

  scale.style.setProperty('--pitch-offset', clampedOffset + '%');
  scale.setAttribute('data-signal', '');
  scale.toggleAttribute('data-in-tune', inTune);
  scale.setAttribute('data-state', inTune ? 'in-tune' : cents < 0 ? 'flat' : 'sharp');

  elements['tuner-note-badge'].textContent = detected;
  elements['detected-pitch'].textContent = hz.toFixed(1) + ' Hz · ' + (cents > 0 ? '+' : '') + cents + '¢';
  elements['tuner-direction'].textContent = inTune
    ? '✓ In tune'
    : cents < 0 ? '↑ Tune up' : '↓ Tune down';

  updateTunerWave(cents, true);
  tunerStatus(inTune ? 'In tune!' : cents < 0 ? 'Too low — tune up' : 'Too high — tune down');

  if (inTune && !wasInTune) {
    playInTuneChime();
  }
  wasInTune = inTune;
}

elements['tuner-reset'].onclick = () => {
  lastChimeTime = 0;
  resetTunerReadout();
};

tunerButton.onclick = async () => {
  if (microphone || tunerPending) {
    stopTuner();
    return;
  }
  if (!navigator.mediaDevices?.getUserMedia || !AudioEngine) {
    tunerStatus('Microphone capture is unavailable. Open the Songbook in a compatible browser over HTTPS or localhost.');
    return;
  }
  const request = ++tunerRequest;
  tunerPending = true;
  tunerButton.textContent = 'Cancel microphone';
  resetTunerReadout();
  try {
    const context = new AudioEngine();
    tunerContext = context;
    await context.resume();
    if (request !== tunerRequest) return;
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false }
    });
    if (request !== tunerRequest) {
      stream.getTracks().forEach(track => track.stop());
      return;
    }
    microphone = stream;
    tunerPending = false;
    tunerButton.textContent = 'Stop microphone';
    for (const track of stream.getAudioTracks()) track.addEventListener('ended', () => {
      if (microphone === stream) {
        stopTuner();
        tunerStatus('The microphone was disconnected.');
      }
    });
    const analyser = context.createAnalyser();
    analyser.fftSize = Math.max(4096, 2 ** Math.ceil(Math.log2(2 * context.sampleRate / 32)));
    context.createMediaStreamSource(stream).connect(analyser);
    const samples = new Float32Array(analyser.fftSize);
    const differences = new Float32Array(Math.ceil(context.sampleRate / 32) + 1);
    let lastRead = -Infinity;
    function readPitch(time) {
      if (time - lastRead >= 60) {
        analyser.getFloatTimeDomainData(samples);
        const hz = detectGuitarPitch(samples, context.sampleRate, differences);
        if (hz) displayTunerPitch(hz);
        else resetTunerReadout();
        lastRead = time;
      }
      tunerFrame = requestAnimationFrame(readPitch);
    }
    tunerFrame = requestAnimationFrame(readPitch);
  } catch (error) {
    if (request !== tunerRequest) return;
    stopTuner();
    tunerStatus(error.name === 'NotAllowedError'
      ? 'Microphone access was denied. Allow it in the browser or app settings and try again.'
      : 'Could not start the microphone. Check that it is connected and available.');
  }
};

// Scales
const scaleTypes = {
  Major: [[0, 2, 4, 5, 7, 9, 11], '1234567'],
  'Natural minor': [[0, 2, 3, 5, 7, 8, 10], '1234567'],
  'Harmonic minor': [[0, 2, 3, 5, 7, 8, 11], '1234567'],
  'Melodic minor (ascending)': [[0, 2, 3, 5, 7, 9, 11], '1234567'],
  'Major pentatonic': [[0, 2, 4, 7, 9], '12356'],
  'Minor pentatonic': [[0, 3, 5, 7, 10], '13457'],
  Blues: [[0, 3, 5, 6, 7, 10], '134557'],
  Dorian: [[0, 2, 3, 5, 7, 9, 10], '1234567'],
  Phrygian: [[0, 1, 3, 5, 7, 8, 10], '1234567'],
  Lydian: [[0, 2, 4, 6, 7, 9, 11], '1234567'],
  Mixolydian: [[0, 2, 4, 5, 7, 9, 10], '1234567'],
  Locrian: [[0, 1, 3, 5, 6, 8, 10], '1234567']
};
const scaleRoot = elements['scale-root'];
const scaleType = elements['scale-type'];
const scaleRoots = [...new Set(flatNotes.flatMap((note, index) => [sharpNotes[index], note]))];
scaleRoot.append(...scaleRoots.map(note => selectOption(note, note)));
scaleType.append(...Object.keys(scaleTypes).map(type => selectOption(type, type)));

function scalePitches(root, type) {
  const rootPitch = parseGuitarChord(root).rootPitch;
  const [intervals, degrees] = scaleTypes[type];
  const letters = 'CDEFGAB';
  return new Map(intervals.map((interval, index) => {
    const pitch = (rootPitch + interval) % 12;
    const letter = letters[(letters.indexOf(root[0]) + Number(degrees[index]) - 1) % 7];
    const accidental = (pitch - chordNotes[letter] + 18) % 12 - 6;
    return [pitch, letter + (accidental < 0 ? '♭'.repeat(-accidental) : '♯'.repeat(accidental))];
  }));
}

function renderNeck(table, lastFret, addNote, firstFret = 1) {
  table.replaceChildren();
  const frets = [0];
  for (let fret = firstFret; fret <= lastFret; fret++) frets.push(fret);
  table.style.setProperty('--neck-columns', frets.length + 1);
  const body = table.createTBody();
  for (let string = guitarMidi.length - 1; string >= 0; string--) {
    const row = body.insertRow();
    const label = element('th', '', ['E','A','D','G','B','e'][string]);
    label.scope = 'row';
    row.append(label);
    for (const fret of frets) {
      const cell = row.insertCell();
      cell.style.setProperty('--wire', (1 + (5 - string) * .28) + 'px');
      addNote(cell, guitarMidi[string] + fret, string, fret);
    }
  }
  const labels = table.createTFoot().insertRow();
  labels.append(element('th'));
  for (const fret of frets) {
    const label = element('th', '', fret === 0 ? 'Open' : String(fret));
    label.scope = 'col';
    labels.append(label);
  }
}
function renderScale() {
  const table = elements['scale-fretboard'];
  const notes = scalePitches(scaleRoot.value, scaleType.value);
  const root = notes.keys().next().value;
  elements['scale-notes'].replaceChildren(...[...notes.values()].map(note => element('span','badge',note)));
  table.setAttribute('aria-label', scaleRoot.value + ' ' + scaleType.value + ' on guitar');
  renderNeck(table, 24, (cell, midi, string, fret) => {
    if (!notes.has(midi % 12)) return;
    const button = element('button', '', notes.get(midi % 12));
    button.type = 'button';
    button.setAttribute('aria-label', 'Play ' + tuningNoteName(midi) + ', string ' + (6 - string) + ', fret ' + fret);
    button.onclick = () => playGuitarNotes([midi]);
    cell.classList.toggle('scale-root', midi % 12 === root);
    cell.append(button);
  });
}
scaleRoot.onchange = renderScale;
scaleType.onchange = renderScale;
renderScale();

mountChordLibrary(elements['chord-browser']);
const fretInputs = ['Low E', 'A', 'D', 'G', 'B', 'High e'].map(string => {
  const label = element('label', '', string);
  const input = element('input');
  input.type = 'text';
  input.maxLength = 2;
  input.placeholder = 'X';
  label.append(input);
  elements['reverse-frets'].append(label);
  return input;
});

function reverseChordNames(frets) {
  const pitches = frets.flatMap((fret, index) => fret < 0 ? [] : [guitarMidi[index] + fret]);
  const tones = new Set(pitches.map(pitch => pitch % 12));
  if (tones.size < 2) return [];
  const bass = Math.min(...pitches) % 12;
  const matches = [];
  for (const [root, name] of flatNotes.entries()) {
    for (const [suffix, intervals] of Object.entries(chordIntervals)) {
      if (intervals.length !== tones.size || !intervals.every(interval => tones.has((root + interval) % 12))) continue;
      const base = name + suffix;
      const chord = root === bass ? base : chordInversions(base)
        .find(option => parseGuitarChord(option.name)?.bassPitch === bass).name;
      matches.push({ chord, rootPosition: root === bass });
    }
  }
  return matches.sort((a, b) => Number(b.rootPosition) - Number(a.rootPosition))
    .map(match => match.chord);
}

const reverseBoard = elements['reverse-board'];
const reverseButtons = guitarMidi.map(() => []);
renderNeck(reverseBoard, 24, (cell, midi, string, fret) => {
  const note = flatNotes[midi % 12];
  const button = element('button');
  button.type = 'button';
  button.dataset.note = note;
  button.setAttribute('aria-label', tuningNoteName(guitarMidi[string]) + ', fret ' + fret + ', ' + note);
  button.setAttribute('aria-pressed', 'false');
  button.onclick = () => {
    const selected = button.getAttribute('aria-pressed') !== 'true';
    fretInputs[string].value = selected ? String(fret) : 'X';
    if (selected) playGuitarNotes([midi]);
    updateReverseLookup();
  };
  cell.append(button);
  reverseButtons[string].push(button);
});

function updateReverseLookup() {
  const status = elements['reverse-status'];
  const results = elements['reverse-results'];
  results.replaceChildren();
  status.hidden = false;
  const values = fretInputs.map(input => input.value.trim());
  values.forEach((value, string) => {
    reverseButtons[string].forEach((button, fret) => {
      const selected = value === String(fret);
      button.textContent = selected ? button.dataset.note : '';
      button.setAttribute('aria-pressed', String(selected));
    });
  });
  const invalid = values.findIndex(value => !/^(?:x|[0-9]|1[0-9]|2[0-4])?$/i.test(value));
  elements['play-reverse'].disabled = invalid >= 0 || !values.some(value => /^\d+$/.test(value));
  if (invalid >= 0) {
    status.textContent = 'Enter a fret from 0 to 24 or X for muted.';
    return;
  }
  const frets = values.map(value => !value || /^x$/i.test(value) ? -1 : Number(value));
  const tones = new Set(frets.flatMap((fret, i) => fret < 0 ? [] : [sharpNotes[(guitarMidi[i] + fret) % 12]]));
  if (tones.size < 2) {
    status.textContent = tones.size ? 'Selected note: ' + [...tones][0] + '. Add another note to identify a chord.' : 'No notes selected';
    return;
  }
  const names = reverseChordNames(frets);
  status.textContent = names.length ? 'Matching chord names' : 'No exact chord match. Check your fret positions.';
  for (const name of names) {
    const button = element('button', '', name);
    button.type = 'button';
    button.onclick = () => showChordDiagrams([name], 'Guitar chord');
    results.append(button);
  }
}
for (const input of fretInputs) input.oninput = updateReverseLookup;
elements['reverse-chord-form'].onsubmit = event => {
  event.preventDefault();
  updateReverseLookup();
  if (!elements['play-reverse'].disabled) {
    playChordShape(fretInputs.map(input => /^\d+$/.test(input.value.trim()) ? Number(input.value.trim()) : -1));
  }
};

// Metronome
const tempo = elements.tempo;
const tempoSlider = elements['tempo-slider'];
const beatsPerBar = elements['beats-per-bar'];
const clickToggle = elements['metronome-toggle'];
const clickStatus = elements['metronome-status'];
const dialSvg = elements['metronome-dial'];
const dialTicks = elements['metronome-ticks'];
const dialThumb = elements['metronome-thumb'];
const timeSigBtn = elements['time-sig-btn'];
const playIcon = elements['metronome-play-icon'];

const minBpm = 30;
const maxBpm = 240;
let clickContext;
let clickTimer;
let clickRun = 0;
let beatIndex = 0;
let nextBeatTime;
const queuedClicks = new Set();
const queuedLights = new Set();

for (let beats = 1; beats <= 12; beats++) beatsPerBar.append(selectOption(beats, beats));
beatsPerBar.value = 4;

// Build radial ticks around the 30..240 BPM arc (135 deg to 405 deg)
(() => {
  const ns = 'http://www.w3.org/2000/svg';
  const cx = 160, cy = 160;
  const totalTicks = 96;
  for (let i = 0; i <= totalTicks; i++) {
    const frac = i / totalTicks;
    const deg = 135 + frac * 270;
    const rad = (deg * Math.PI) / 180;
    const r1 = 112;
    const r2 = i % 4 === 0 ? 132 : 128;
    const line = document.createElementNS(ns, 'line');
    line.setAttribute('x1', (cx + Math.cos(rad) * r1).toFixed(2));
    line.setAttribute('y1', (cy + Math.sin(rad) * r1).toFixed(2));
    line.setAttribute('x2', (cx + Math.cos(rad) * r2).toFixed(2));
    line.setAttribute('y2', (cy + Math.sin(rad) * r2).toFixed(2));
    line.setAttribute('class', 'dial-tick');
    dialTicks.append(line);
  }
})();

function updateDialThumb(bpm) {
  const clamped = Math.max(minBpm, Math.min(maxBpm, bpm));
  const frac = (clamped - minBpm) / (maxBpm - minBpm);
  const deg = 135 + frac * 270;
  const rad = (deg * Math.PI) / 180;
  const r = 122;
  dialThumb.setAttribute('cx', (160 + Math.cos(rad) * r).toFixed(2));
  dialThumb.setAttribute('cy', (160 + Math.sin(rad) * r).toFixed(2));
  dialSvg.setAttribute('aria-valuenow', String(clamped));
}

function setMetronomeIcon(running) {
  if (!playIcon) return;
  playIcon.innerHTML = running
    ? '<rect x="6.5" y="5" width="4" height="14" rx="1" fill="currentColor" stroke="none"/><rect x="13.5" y="5" width="4" height="14" rx="1" fill="currentColor" stroke="none"/>'
    : '<path d="M8 5.5v13l11-6.5-11-6.5Z" fill="currentColor" stroke="none"/>';
  clickToggle.setAttribute('aria-label', running ? 'Pause metronome' : 'Start metronome');
}

function renderBeatLights() {
  const count = Number(beatsPerBar.value);
  elements['metronome-beats'].replaceChildren(...Array.from({ length: count }, () => element('span', 'metronome-dot')));
  if (timeSigBtn) timeSigBtn.textContent = count + '/4';
}
renderBeatLights();

function clearQueuedBeats() {
  clearInterval(clickTimer);
  clickTimer = undefined;
  for (const id of queuedLights) clearTimeout(id);
  queuedLights.clear();
  for (const oscillator of queuedClicks) oscillator.stop();
  queuedClicks.clear();
}

function stopMetronome() {
  clickRun++;
  clearQueuedBeats();
  clickContext?.close().catch(() => {});
  clickContext = undefined;
  setMetronomeIcon(false);
  renderBeatLights();
}

function scheduleBeats() {
  const now = clickContext.currentTime;
  const period = 60 / Number(tempoSlider.value);
  if (nextBeatTime < now) {
    const skipped = Math.ceil((now - nextBeatTime) / period);
    nextBeatTime += skipped * period;
    beatIndex = (beatIndex + skipped) % Number(beatsPerBar.value);
  }
  while (nextBeatTime < now + 0.12) {
    const oscillator = clickContext.createOscillator();
    const volume = clickContext.createGain();
    oscillator.frequency.value = beatIndex === 0 ? 1400 : 920;
    volume.gain.setValueAtTime(0.25, nextBeatTime);
    volume.gain.exponentialRampToValueAtTime(0.001, nextBeatTime + 0.045);
    oscillator.connect(volume).connect(clickContext.destination);
    oscillator.start(nextBeatTime);
    oscillator.stop(nextBeatTime + 0.05);
    queuedClicks.add(oscillator);
    oscillator.onended = () => {
      queuedClicks.delete(oscillator);
      oscillator.disconnect();
      volume.disconnect();
    };
    const beat = beatIndex;
    const id = setTimeout(() => {
      queuedLights.delete(id);
      [...elements['metronome-beats'].children].forEach((light, index) =>
        light.classList.toggle('active', index === beat));
    }, Math.max(0, (nextBeatTime - now) * 1000));
    queuedLights.add(id);
    nextBeatTime += period;
    beatIndex = (beatIndex + 1) % Number(beatsPerBar.value);
  }
}

function beginBeatSchedule() {
  clearQueuedBeats();
  renderBeatLights();
  beatIndex = 0;
  nextBeatTime = clickContext.currentTime + 0.05;
  scheduleBeats();
  clickTimer = setInterval(scheduleBeats, 25);
}

clickToggle.onclick = async () => {
  clickStatus.hidden = true;
  if (clickContext) {
    stopMetronome();
    return;
  }
  const run = ++clickRun;
  try {
    if (!AudioEngine) throw new Error('Web Audio unavailable');
    clickContext = new AudioEngine();
    setMetronomeIcon(true);
    await clickContext.resume();
    if (run === clickRun) beginBeatSchedule();
  } catch {
    if (run !== clickRun) return;
    stopMetronome();
    clickStatus.textContent = 'Audio is unavailable in this browser.';
    clickStatus.hidden = false;
  }
};

function setTempo(value) {
  const clamped = Math.max(minBpm, Math.min(maxBpm, Math.round(Number(value) || 120)));
  tempoSlider.value = clamped;
  tempo.value = clamped;
  updateDialThumb(clamped);
}
setTempo(120);

tempo.oninput = () => {
  const val = Number(tempo.value);
  if (tempo.value && val >= minBpm && val <= maxBpm) {
    tempoSlider.value = val;
    updateDialThumb(val);
  }
};
tempo.onchange = () => setTempo(tempo.value ? Number(tempo.value) : tempoSlider.value);
tempoSlider.oninput = () => setTempo(tempoSlider.value);
elements['tempo-down'].onclick = () => setTempo(Number(tempoSlider.value) - 1);
elements['tempo-up'].onclick = () => setTempo(Number(tempoSlider.value) + 1);

// Dial drag/click interaction
(() => {
  let dragging = false;
  function bpmFromPointer(event) {
    const rect = dialSvg.getBoundingClientRect();
    const x = event.clientX - (rect.left + rect.width / 2);
    const y = event.clientY - (rect.top + rect.height / 2);
    let deg = (Math.atan2(y, x) * 180) / Math.PI;
    if (deg < 0) deg += 360;
    // Arc starts at 135 deg and sweeps 270 deg clockwise to 45 deg (405)
    let rel = deg - 135;
    if (rel < 0) rel += 360;
    if (rel > 270) {
      rel = rel > 315 ? 0 : 270;
    }
    const bpm = minBpm + (rel / 270) * (maxBpm - minBpm);
    setTempo(bpm);
  }
  dialSvg.addEventListener('pointerdown', event => {
    dragging = true;
    dialSvg.setPointerCapture(event.pointerId);
    bpmFromPointer(event);
  });
  dialSvg.addEventListener('pointermove', event => {
    if (dragging) bpmFromPointer(event);
  });
  dialSvg.addEventListener('pointerup', () => { dragging = false; });
  dialSvg.addEventListener('pointercancel', () => { dragging = false; });
  dialSvg.addEventListener('keydown', event => {
    if (event.key === 'ArrowRight' || event.key === 'ArrowUp') {
      event.preventDefault();
      setTempo(Number(tempoSlider.value) + 1);
    } else if (event.key === 'ArrowLeft' || event.key === 'ArrowDown') {
      event.preventDefault();
      setTempo(Number(tempoSlider.value) - 1);
    }
  });
})();

// Tap tempo
(() => {
  const taps = [];
  elements['metronome-tap'].onclick = () => {
    const now = performance.now();
    if (taps.length && now - taps[taps.length - 1] > 2000) taps.length = 0;
    taps.push(now);
    if (taps.length > 5) taps.shift();
    if (taps.length >= 2) {
      const intervals = [];
      for (let i = 1; i < taps.length; i++) intervals.push(taps[i] - taps[i - 1]);
      const avgMs = intervals.reduce((a, b) => a + b, 0) / intervals.length;
      setTempo(60000 / avgMs);
    }
  };
})();

timeSigBtn.onclick = () => {
  const common = [2, 3, 4, 5, 6, 7, 8];
  const current = Number(beatsPerBar.value);
  const next = common[(common.indexOf(current) + 1) % common.length];
  beatsPerBar.value = next;
  if (clickTimer && clickContext) beginBeatSchedule();
  else renderBeatLights();
};

beatsPerBar.onchange = () => {
  if (clickTimer && clickContext) beginBeatSchedule();
  else renderBeatLights();
};

document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    if (microphone || tunerPending) stopTuner();
    if (clickContext) stopMetronome();
  }
});
window.addEventListener('pagehide', () => {
  if (microphone || tunerPending) stopTuner();
  if (clickContext) stopMetronome();
});

function handleAndroidBack() {
  const dialogs = [...document.querySelectorAll('dialog[open]')];
  const dialog = document.activeElement?.closest('dialog[open]') || dialogs.at(-1);
  if (dialog) {
    if (dialog.dispatchEvent(new Event('cancel', { cancelable: true }))) dialog.close('cancel');
  } else if (activeTool !== 'book') {
    showTool(previousTools.pop() || 'book', false);
  } else if (!elements.song.hidden) {
    returnToLibrary();
  } else if (selectedArtist) {
    setBrowseMode(true);
  } else {
    return false;
  }
  return true;
}

// Swipe between the four primary mobile tabs. Native horizontal controls own their gestures.
(()=>{
  const tabs=['book','tools','chords','play'];
  const mobile=matchMedia('(max-width:819px)');
  const reduced=matchMedia('(prefers-reduced-motion:reduce)');
  const ignored='input,textarea,select,[contenteditable=true],[role=slider],dialog,.fretboard-scroll,.chord-strip,.voicing-pages,#song-chord-buttons,.song-dock,.practice-neck,.stage-list,.metronome-dial,.lab-tabs,.tab-lines,.bottom-nav,iframe';
  let start;
  document.addEventListener('touchstart',e=>{
    start=null;
    if(!mobile.matches || e.touches.length!==1 || !tabs.includes(activeTool) ||
       document.querySelector('dialog[open]') || e.target.closest(ignored) ||
       window.visualViewport?.scale>1 || !window.getSelection()?.isCollapsed) return;
    const t=e.touches[0];
    if(t.clientX<18 || t.clientX>innerWidth-18) return;
    for(let node=e.target;node && node!==document.body;node=node.parentElement) {
      if(node.scrollWidth>node.clientWidth+3 && /auto|scroll/.test(getComputedStyle(node).overflowX)) return;
    }
    start={x:t.clientX,y:t.clientY,id:t.identifier,page:activeTool};
  },{passive:true});
  document.addEventListener('touchmove',e=>{
    if(!start) return;
    const t=e.touches[0];
    if(e.touches.length!==1 || Math.abs(t.clientY-start.y)>Math.max(16,Math.abs(t.clientX-start.x)*.7)) start=null;
  },{passive:true});
  document.addEventListener('touchcancel',()=>{start=null},{passive:true});
  document.addEventListener('touchend',e=>{
    const from=start;
    start=null;
    const t=e.changedTouches[0];
    if(!from || !t || from.id!==t.identifier || from.page!==activeTool ||
       document.querySelector('dialog[open]')) return;
    const dx=t.clientX-from.x,dy=t.clientY-from.y;
    if(Math.abs(dx)<Math.max(55,innerWidth*.15) || Math.abs(dx)<Math.abs(dy)*1.8) return;
    const direction=dx<0?1:-1;
    const next=tabs[tabs.indexOf(activeTool)+direction];
    if(!next) return;
    if(e.cancelable) e.preventDefault();
    if(next==='book') openSongbook();
    else showTool(next);
    if(!reduced.matches) elements[next+'-page'].animate([
      {transform:'translate3d('+direction*18+'%,0,0)',opacity:.32},
      {transform:'translate3d(0,0,0)',opacity:1}
    ],{duration:260,easing:'cubic-bezier(.2,.7,.25,1)'});
  },{passive:false});
})();
