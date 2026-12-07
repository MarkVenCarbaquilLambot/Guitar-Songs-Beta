'use strict';

const practiceTitles = {quiz:'Chord Quiz', draw:'Draw Chord', ear:'Chord Ear Training'};
const practiceRoots = ['C','Db','D','Eb','E','F','F#','G','Ab','A','Bb','B'];
const practiceStages = [
  ['Open chords', 'C D E G A Am Em Dm A7 E7 D7 G7'.split(' ')],
  ['Major chords',['']], ['Minor chords',['m']], ['Power chords',['5']],
  ['Suspended seconds',['sus2']], ['Suspended fourths',['sus4']],
  ['Dominant sevenths',['7']], ['Minor sevenths',['m7']], ['Major sevenths',['maj7']],
  ['Major sixths',['6']], ['Minor sixths',['m6']], ['Added ninths',['add9','madd9']],
  ['Suspended sevenths',['7sus4']], ['Half-diminished sevenths',['m7b5']],
  ['Diminished sevenths',['dim7']], ['Minor-major sevenths',['mMaj7']],
  ['Ninth chords',['9','m9','maj9']], ['Altered fifths',['7b5','7#5']],
  ['Altered ninths',['7b9','7#9']], ['Extended harmony',['m11','13','maj13']]
];
const practicePanel = elements['practice-panel'];
const practiceProgress = {};
let practiceMode, practiceRun, advanceTimer;
try { Object.assign(practiceProgress, JSON.parse(localStorage.getItem('guitar-songs.practice.v1'))); } catch {}
function shuffled(items) {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i],copy[j]] = [copy[j],copy[i]];
  }
  return copy;
}
function leavePractice() {
  clearTimeout(advanceTimer);
  stopChordSound();
  practiceRun = null;
}
function practiceButton(label, action) {
  const button = element('button','',label);
  button.type = 'button';
  button.onclick = action;
  return button;
}
const stageHints = ['Essential open and campfire shapes','Major triads across the neck','Find the lowered third','Root and fifth together','Replace the third with a second','Replace the third with a fourth','Hear the pull of the flat seventh','Add a flat seventh to a minor triad','Find the major seventh','Add the sixth to a major triad','Add the sixth to a minor triad','Add color above the octave','Combine suspension and a flat seventh','Locate a diminished fifth','Stack minor thirds','Combine a minor third and major seventh','Compare three families of ninths','Raise or lower the fifth','Raise or lower the ninth','Explore elevenths and thirteenths'];
let activity={};
try { activity=JSON.parse(localStorage.getItem('guitar-songs.activity.v1'))||{} } catch {}
function dayNumber(){
  const now=new Date();
  return Date.UTC(now.getFullYear(),now.getMonth(),now.getDate())/86400000;
}
function recordPractice(){
  const today=dayNumber();
  if(activity.day===today)return;
  activity={day:today,count:activity.day===today-1?activity.count+1:1};
  try{localStorage.setItem('guitar-songs.activity.v1',JSON.stringify(activity))}catch{}
}
function refreshHubCards(){
  elements['tuner-badge'].textContent=elements['tuning-preset'].selectedOptions[0].textContent+' · '+tuningTargets.map(tuningNoteLetter).join('');
  elements['metronome-badge'].textContent=elements.tempo.value+' BPM · '+beatsPerBar.value+'/4';
  let unlocked=0;
  for(const mode of Object.keys(practiceTitles)){
    const stage=Math.min(19,Number(practiceProgress[mode])||0);unlocked+=stage+1;
    elements[mode+'-stage'].textContent='Stage '+(stage+1)+' · '+practiceStages[stage][0];
  }
  const days=activity.day>=dayNumber()-1?activity.count:0;
  elements['play-stats'].replaceChildren(element('span','badge',(days||0)+' day streak'),element('span','badge',unlocked+' of 60 stages unlocked'));
}
function roundHeader(run){
  const track=elements['round-track'];track.replaceChildren();
  elements['round-score'].replaceChildren();
  elements['round-meta'].textContent='';
  elements['stage-help'].hidden=Boolean(run);
  if(!run)return;
  elements['round-score'].append(element('span','badge','Score '+run.score+'/10'),element('span','level',run.streak+' streak'));
  elements['round-meta'].textContent='Stage '+(run.stage+1)+' · Round '+Math.min(10,run.round+1)+' of 10';
  for(let i=0;i<10;i++)track.append(element('i',i<=run.round?'lit':''));
}
function practiceMenu(mode) {
  leavePractice();
  practiceMode = mode;
  elements['practice-heading'].textContent = practiceTitles[mode];
  showTool('practice');roundHeader(null);
  const completed=Number(practiceProgress[mode])||0;
  let selected=Math.min(19,completed);
  const list=element('div','stage-list');
  const start=practiceButton('',()=>startPractice(selected));start.className='accent stage-start';
  const rows=practiceStages.map(([title],i)=>{
    const b=practiceButton('',()=>{selected=i;paint()});b.className='stage-row';b.disabled=i>completed;
    const words=element('span');words.append(element('strong','',(i+1)+' · '+title),element('small','muted',stageHints[i]));
    b.append(element('b','lesson-number',b.disabled?'🔒':i+1),words,element('small','stage-state'));list.append(b);return b;
  });
  function paint(){
    rows.forEach((b,i)=>{b.setAttribute('aria-pressed',String(selected===i));b.lastChild.textContent=selected===i?'Selected':b.disabled?'Locked':i<completed?'Completed':''});
    start.textContent='▶  Start stage '+(selected+1);
  }
  const header=element('div','page-line');header.append(element('h2','','Choose a stage'),element('small','muted','20 stages total'));
  paint();practicePanel.replaceChildren(header,list,start);
  list.scrollTop=Math.max(0,rows[selected].offsetTop-rows[0].offsetTop);
}
for (const button of document.querySelectorAll('[data-open]')) button.onclick = () => {
  const page = button.dataset.open;
  if (practiceTitles[page]) practiceMenu(page);
  else if (previousTools.at(-1) === page) showTool(previousTools.pop(),false);
  else showTool(page);
};
function startPractice(stage) {
  const qualities = practiceStages[stage][1];
  const names = stage === 0 ? qualities : qualities.flatMap(q => practiceRoots.map(root => root + q));
  const pool = shuffled(names).filter(name => guitarShape(name));
  practiceRun = {stage,pool,questions:pool.slice(0,10),round:0,score:0,streak:0};
  practiceRound();
}
function buildDrawGrid(shape, selection) {
  const grid = element('div','practice-neck');
  const strings = ['E','A','D','G','B','e'];
  grid.append(element('span','','Fret'),...strings.map(s => element('strong','',s)));
  const start = Math.max(...shape) <= 4 ? 1 : Math.min(...shape.filter(fret => fret > 0));
  const rows = [0,start,start+1,start+2,start+3];
  for (const fret of rows) {
    grid.append(element('span','',fret || 'Open'));
    strings.forEach((s,i) => {
      const button = practiceButton(fret===0?'×':'·',() => {
        selection[i] = selection[i] === fret ? -1 : fret;
        for (const cell of grid.querySelectorAll('[data-string="'+i+'"]')) {
          const on = Number(cell.dataset.fret) === selection[i];
          cell.setAttribute('aria-pressed',String(on));
          cell.textContent = on ? '●' : Number(cell.dataset.fret)===0 ? '×' : '·';
        }
      });
      button.dataset.string = i; button.dataset.fret = fret;
      button.setAttribute('aria-pressed','false');
      button.setAttribute('aria-label','String ' + (6-i) + ', ' + s + ', ' + (fret ? 'fret ' + fret : 'open'));
      grid.append(button);
    });
  }
  return grid;
}
function matchesDraw(name, frets) {
  const chord = parseGuitarChord(name);
  const notes = frets.flatMap((f,i) => f < 0 ? [] : [guitarMidi[i]+f]);
  if (!notes.length || Math.min(...notes)%12 !== chord.bassPitch) return false;
  const played = new Set(notes.map(n => (n-chord.rootPitch+12)%12));
  const optional = optionalVoicingIntervals[chord.canonical] || [];
  return [...played].every(n => chord.intervals.includes(n)) &&
    chord.intervals.every(n => optional.includes(n) || played.has(n));
}
function practiceRound() {
  const run = practiceRun;
  const name = run.questions[run.round], shape = guitarShape(name);
  const prompt = practiceMode === 'draw' ? 'Draw ' + name : practiceMode === 'ear' ? 'Which chord do you hear?' : 'Which chord is shown?';
  roundHeader(run);
  const header=element('div','page-line');header.append(element('h2','',prompt));
  practicePanel.replaceChildren(header);
  const feedback = element('p','practice-feedback');
  feedback.setAttribute('role','status');
  let answered = false;
  function answer(correct) {
    if (answered) return;
    answered = true;
    recordPractice();
    run.streak=correct?run.streak+1:0;
    for (const b of practicePanel.querySelectorAll('button')) b.disabled = true;
    if (correct) {
      run.score++;
      feedback.classList.add('win');
      feedback.textContent = '✓ Correct!  ' + name;
      playGuitarNotes([72,76,79,84]);
    } else {
      feedback.textContent = 'Answer: ' + name + (practiceMode === 'draw' ? ' · ' + shape.map(f => f < 0 ? '×' : f).join(' – ') : '');
    }
    roundHeader(run);
    const next = () => {
      if (practiceRun !== run) return;
      if (++run.round < 10) practiceRound();
      else finishPractice(run);
    };
    if (correct) advanceTimer = setTimeout(next,900);
    else practicePanel.append(practiceButton('Continue',next));
  }
  if (practiceMode === 'draw') {
    const selection = Array(6).fill(-1);
    let grid=buildDrawGrid(shape,selection);
    const strum=practiceButton('▶ Strum my chord',()=>{if(selection.some(f=>f>=0))playChordShape(selection)});
    header.append(strum);
    const actions=element('div','page-line draw-actions');
    actions.append(practiceButton('Clear',()=>{selection.fill(-1);const fresh=buildDrawGrid(shape,selection);grid.replaceWith(fresh);grid=fresh}),practiceButton('Check chord',()=>answer(matchesDraw(name,selection))));
    practicePanel.append(element('p','','Tap one note per string, low E to high e. Leave muted strings blank and use the root as the lowest note.'),
      grid,actions);
  } else {
    if (practiceMode === 'quiz') { header.append(practiceButton('▶ Hear shape',()=>playChordShape(shape)));practicePanel.append(chordDiagram('',{shape})); }
    else {
      const replay = () => playChordShape(shape);
      const player=practiceButton('',replay);player.className='ear-player';
      const label=element('span');label.append(element('strong','','Mystery Chord · Round '+(run.round+1)),element('small','','Play the chord again'));
      player.append(element('b','','▶'),label,element('span','sound-bars','▂▅▃▆▂'));practicePanel.append(player);
      replay();
    }
    const choices = element('div','practice-choices');
    for (const choice of shuffled([name,...shuffled(run.pool.filter(c => c !== name)).slice(0,3)]))
      choices.append(practiceButton(choice,() => answer(choice === name)));
    practicePanel.append(choices);
  }
  practicePanel.append(feedback);
}
function finishPractice(run) {
  const passed = run.score === 10;
  let storageMessage = '';
  if (passed) {
    practiceProgress[practiceMode] = Math.max(practiceProgress[practiceMode] || 0,run.stage+1);
    try { localStorage.setItem('guitar-songs.practice.v1',JSON.stringify(practiceProgress)); }
    catch { storageMessage = ' Progress is available for this session only.'; }
  }
  practicePanel.replaceChildren(element('h2','',run.score + ' / 10'),element('p','',
    (passed ? run.stage === 19 ? 'Congratulations! You completed all 20 stages.' : 'Stage '+(run.stage+2)+' unlocked!' :
      'Try again for a perfect score to unlock the next stage.') + storageMessage),
    practiceButton('Retry stage',() => startPractice(run.stage)));
  if (passed && run.stage < 19) practicePanel.append(practiceButton('Next stage',() => startPractice(run.stage+1)));
  practicePanel.append(practiceButton('Choose stage',() => practiceMenu(practiceMode)));
}

refreshHubCards();
