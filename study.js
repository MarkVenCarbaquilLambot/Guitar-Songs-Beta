'use strict';

// Each lesson pairs a playable example with a short exercise and a knowledge check.
const courses = [
  {id:'foundations',title:'Fretboard Foundations',level:'Beginner',summary:'Master open chords, major scales, and clean strumming.',lessons:[
    {title:'C Major Scale Across the Neck',min:8,lab:'scale',scale:['C','Major'],lead:'Find every C, then connect the seven natural notes.',
     text:'C major uses C D E F G A B. On one string, move two frets for a whole step and one for a half step. E to F and B to C are the two half steps. The same note name returns twelve frets higher.',
     steps:['On the A string, play frets 3, 5 and 7 for C, D and E. Continue on the D string at 3, 5 and 7 for F, G and A. Finish on the G string at 4 and 5 for B and C.','Play up and back at 60 BPM, one note per click. Sing the next note before you touch it. Repeat twice without pausing at a string change.'],q:'Starting on E, how far is F on the same string?',a:['One fret','Two frets','Three frets'],why:'E and F are a half step apart.'},
    {title:'Essential Open Chords (C, G, D)',min:10,lab:'browse',chords:['C','G','D'],lead:'Build clean open voicings and change on the beat.',
     text:'Read a grip from low E to high e. X means skip that string, and 0 means let it ring open. For C (x32010), begin the strum on the A string. For D (xx0232), begin on the D string.',
     steps:['Fret C just behind each fret wire. Pick one string at a time, listening for a clear attack. If a neighbor buzzes, curve the fingertip and try again.','At 60 BPM, play one bar each of C, G, D and G. Strum beat one, then use beats two through four to prepare the change. Repeat with a downstroke on every beat.'],q:'Which is the lowest sounding string in xx0232?',a:['A','D','Low E'],correct:1,why:'The two X marks mute low E and A. Open D is the bass.'},
    {title:'Minor & Dominant 7th Colors',min:9,lab:'browse',chords:['E','Em','E7','A'],lead:'Hear how changing one note changes the chord.',
     text:'E major contains E, G♯ and B. Lower G♯ to G for E minor. E7 keeps the major third G♯ and adds D, a minor seventh above E. Try resolving E7 to A and listen to the pull.',
     steps:['Alternate E (022100) with Em (022000). Pick the G string by itself each time to isolate the changing note.','Alternate E with E7 (020100), then play E7 for four beats and A for four. Hum G♯ as it moves up to A.'],q:'Which note turns an E major triad into E7?',a:['D♯','G','D'],correct:2,why:'D is ten semitones above E, the minor seventh.'},
    {title:'Reverse-Engineering Chord Shapes',min:8,lab:'reverse',shape:[-1,3,2,0,1,0],lead:'Identify the bass and chord tones of a familiar grip.',
     text:'A chord can double the same note on several strings. In x32010 the pitches are C, E, G, C and E. Remove duplicates and you have the C major triad. The lowest sounding note tells you whether the voicing is inverted.',
     steps:['Open Reverse Lookup with x32010 and strum it. Read the result, then mute the high e. The remaining strings still contain C, E and G.','Change the low E string from X to 0. Strum again. The notes still spell C major, but E is now in the bass: C/E.'],q:'What does the E after the slash in C/E identify?',a:['The bass note','The melody note','A new tuning'],why:'Slash notation names the bass after the chord symbol.'},
    {title:'Checkpoint: Open Chord Quiz',min:10,lab:'quiz',chords:['Am','D7','G'],lead:'Read each diagram before you hear the chord.',
     text:'Start at the nut. Name the open and muted strings, locate the bass, then check the notes that distinguish similar shapes. D and D7 share a D bass, but their notes on the B string differ.',
     steps:['Compare D (xx0232) and D7 (xx0212). On the B string, fret 3 gives D and fret 1 gives C. Play both slowly.','Open Chord Quiz and play Stage 1. For each diagram, name the bass before selecting an answer. Revisit a missed shape in Browse Chords.'],q:'Which grip spells D7?',a:['xx0232','xx0212','x02210'],correct:1,why:'xx0212 sounds D, A, C and F♯, including the minor seventh C.'}
  ]},
  {id:'caged',title:'CAGED & Movable Shapes',level:'Intermediate',summary:'Connect five chord families and find each shape in a new position.',lessons:[
    {title:'Move an E Shape to F',min:15,lab:'browse',chords:['E','F'],lead:'Use a barre as a movable nut.',
     text:'Move every sounding note of open E up one fret and the result is F major. The open strings must move too. An index-finger barre replaces the nut in 133211. The root on the low E string names this shape.',
     steps:['Play E, then form F at fret 1. Check the two highest strings separately. Release excess pressure between attempts.','Move the whole F grip two frets higher to 355433. Play F for four clicks, then G for four. Keep the distances between fingers fixed.'],q:'An E-family major shape rooted at low-E fret 3 is which chord?',a:['A','F','G'],correct:2,why:'The low E string at fret 3 is G.'},
    {title:'Anchor the A Shape',min:15,lab:'reverse',shape:[-1,3,5,5,5,3],lead:'Find roots on the fifth string and mute the sixth.',
     text:'Open A is x02220. Moving every sounding note up three frets gives x35553, a C major chord. The root is on the A string. Keep the low E string quiet so C stays in the bass.',
     steps:['Enter x35553 in Reverse Lookup. Pluck the fifth string, then strum the chord. Compare its sound with open C.','Slide the grip two frets higher to x57775. Alternate the two shapes at 64 BPM. Say the bass note before each change.'],q:'Which note is the bass of x57775?',a:['D','G','C'],why:'A-string fret 5 is D.'},
    {title:'Connect the Five CAGED Families',min:15,lab:'browse',chords:['C'],lead:'Trace C major through C, A, G, E and D shapes.',
     text:'CAGED names five overlapping chord families. For C major, follow these roots: A-string fret 3 in the open C and A families, low-E fret 8 in the G and E families, then D-string fret 10 in the D family. The harmony stays C major while the register changes.',
     steps:['Play open C, then the top three strings of its A-shape voicing at 5–5–3 (G–B–e strings). Name C, E and G as you pick them.','For the G family, pick D–G–B at 5–5–5 (G–C–E) and locate the C root on low-E fret 8. Return to G–B–e for the E family at 9–8–8 and the D family at 12–13–12. Play these small triads instead of stretching for every full grip.'],q:'When you change CAGED positions for C major, which stays the same?',a:['The lowest string','The chord tones C, E and G','The fret numbers'],correct:1,why:'Each shape rearranges the same triad across the strings.'},
    {title:'Voice-Lead a Three-Chord Progression',min:15,lab:'reverse',shape:[-1,-1,-1,5,5,3],lead:'Move between triads with small changes.',
     text:'Voice leading follows individual notes as harmony changes. Use only G, B and high e. Play C at 5–5–3 (C E G), F at 5–6–5 (C F A), then G at 4–3–3 (B D G).',
     steps:['At 55 BPM, hold each triad for four beats. Notice the G string stays at fret 5 when moving from C to F.','Return from G to C, keeping high e at fret 3. Play the sequence twice, first as block chords, then picking each voice separately.'],q:'Which note can remain on the G string as C moves to F here?',a:['E','B','C'],correct:2,why:'G-string fret 5 is C, shared by both triads.'}
  ]},
  {id:'blues',title:'Blues Scales & Ear Training',level:'Intermediate',summary:'Connect minor pentatonic phrases with dominant seventh harmony.',lessons:[
    {title:'Phrase with A Minor Pentatonic',min:12,lab:'scale',scale:['A','Minor pentatonic'],lead:'Build a short call and answer around the root.',
     text:'A minor pentatonic uses A C D E G. In fifth position the low-E frets are 5 and 8, the A-string frets are 5 and 7, and the D-string frets are 5 and 7. Two strings can supply an entire phrase.',
     steps:['Play low-E 5–8, A-string 5–7, D-string 5–7. Sing the final A and descend in reverse.','Over a slow four-beat pulse, play A–C–D, leave one beat of silence, then answer D–C–A. Change the rhythm while keeping the same notes.'],q:'Which pitch is outside A minor pentatonic?',a:['G','F','C'],correct:1,why:'The five notes are A, C, D, E and G.'},
    {title:'Use the Blue Note',min:13,lab:'scale',scale:['A','Blues'],lead:'Hear the tension between the fourth and fifth.',
     text:'The minor blues scale adds a flattened fifth to the minor pentatonic. In A this is E♭, between D and E. A short passing note gives a phrase tension; holding it makes the tension more pronounced.',
     steps:['On the A string, play frets 5–6–7 (D–E♭–E). Hold the E, then play the line backward.','Open the A blues map and find the same passing note on another string. Play a two-bar phrase that resolves to A, first without E♭, then with it.'],q:'Which pitch does the A blues scale add to minor pentatonic?',a:['B','F♯','E♭'],correct:2,why:'E♭ is the flattened fifth of A.'},
    {title:'Hear the Twelve-Bar Turnaround',min:15,lab:'ear',chords:['A7','D7','E7'],lead:'Track I7, IV7 and V7 by listening to the bass.',
     text:'A basic twelve-bar blues in A uses four bars of A7, two of D7, two of A7, then E7, D7, A7 and E7. Count four beats per bar. The final E7 leads back to A7 at the start of the next chorus.',
     steps:['Strum the twelve bars at 60 BPM, calling each chord before the downbeat. On a second pass, play only the bass note on beat one and strum on beat three.','Play the three audio examples and sing A, D and E before each chord. Open Ear Training for a ten-round listening drill, then play the last four bars from memory.'],q:'In this twelve-bar form, which chord on bar 12 leads back to A7?',a:['E7','D7','Am'],why:'E7 is the V7 chord in A.'}
  ]}
];

let learned = new Set();
try { const ids = JSON.parse(localStorage.getItem('guitar-songs.lessons.v1')); if(Array.isArray(ids)) learned=new Set(ids); } catch {}
let currentCourse, activeLesson;
const courseArea=elements.courses;
const labNames={scale:'Scale Lab',reverse:'Lookup Lab',browse:'Chord Lab',quiz:'Chord Quiz',ear:'Ear Training'};
function selectLab(tab,scroll=false) {
  for(const b of document.querySelectorAll('[data-lab]')){
    const chosen=b.dataset.lab===tab;
    b.setAttribute('aria-pressed',String(chosen));
    elements[b.dataset.lab+'-lab'].hidden=!chosen;
  }
  if(scroll) elements['lab-heading'].scrollIntoView({block:'start'});
}
for(const b of document.querySelectorAll('[data-lab]')) b.onclick=()=>selectLab(b.dataset.lab);
elements['jump-lab'].onclick=()=>elements['lab-heading'].scrollIntoView();
elements['reset-reverse'].onclick=()=>{fretInputs.forEach(input=>input.value='X');updateReverseLookup()};
selectLab('scale');
function launchLessonLab(lesson){
  if(lesson.lab==='quiz'||lesson.lab==='ear'){practiceMenu(lesson.lab);return}
  if(lesson.scale){[scaleRoot.value,scaleType.value]=lesson.scale;renderScale()}
  if(lesson.shape){fretInputs.forEach((input,i)=>input.value=lesson.shape[i]<0?'X':lesson.shape[i]);updateReverseLookup()}
  if(lesson.lab==='browse' && lesson.chords){
    const chord=parseGuitarChord(lesson.chords[0]);
    const root=lesson.chords[0].match(/^[A-G][#b]?/)[0];
    const pick=(selector,label)=>[...elements['chord-browser'].querySelectorAll(selector)].find(b=>b.textContent===label)?.click();
    pick('.chord-root-strip button',root);pick('.chord-quality-strip button',chord.canonical||'major');
  }
  selectLab(lesson.lab,true);
}
function progressInfo(course){
  const count=course.lessons.filter((_,i)=>learned.has(course.id+'/'+i)).length;
  const block=element('div','course-progress');
  const bar=element('progress');bar.max=course.lessons.length;bar.value=count;bar.setAttribute('aria-label',course.title+' progress');
  block.append(element('small','',count+'/'+bar.max+' completed · '+Math.round(100*count/bar.max)+'%'),bar);return block;
}
function renderCourses(){
  courseArea.replaceChildren();
  elements['all-courses'].hidden=!currentCourse;
  const grid=element('div',currentCourse?'course-detail':'course-grid');
  for(const course of currentCourse?[currentCourse]:courses){
    const card=element('article','study-card');
    const meta=element('div','page-line');meta.append(element('span','level',course.level),element('small','muted',course.lessons.length+' lessons · '+course.lessons.reduce((s,l)=>s+l.min,0)+' min'));
    card.append(meta,element('h3','',course.title),element('p','muted',course.summary),progressInfo(course));
    if(!currentCourse){
      const opened=course.lessons.some((_,i)=>learned.has(course.id+'/'+i));
      card.append(practiceButton(opened?'Continue course →':'Start course →',()=>{currentCourse=course;activeLesson=null;renderCourses()}));
    }else course.lessons.forEach((l,i)=>{
      const key=course.id+'/'+i,done=learned.has(key),row=element('section','lesson');
      const toggle=practiceButton('',()=>{activeLesson=activeLesson===i?null:i;renderCourses();document.getElementById('lesson-'+i).focus({preventScroll:true})});
      toggle.className='lesson-toggle';toggle.id='lesson-'+i;toggle.setAttribute('aria-expanded',String(activeLesson===i));
      const copy=element('span');copy.append(element('strong','',l.title),element('small','muted',labNames[l.lab]+' · '+l.min+' min'),element('span','muted',l.lead));
      toggle.append(element('b',done?'lesson-number done':'lesson-number',done?'✓':i+1),copy,element('span','lesson-action',activeLesson===i?'Close':'Study →'));row.append(toggle);
      if(activeLesson===i){
        const body=element('div','lesson-body');body.append(element('p','',l.text));
        if(l.chords){const examples=element('div','lesson-examples');for(const name of l.chords)examples.append(chordDiagram(name,{playable:true}));body.append(examples)}
        const steps=element('ol');for(const step of l.steps)steps.append(element('li','',step));body.append(steps,practiceButton('Open '+labNames[l.lab]+' →',()=>launchLessonLab(l)),element('h4','','Check your understanding'),element('p','',l.q));
        const answers=element('div','check-options'),feedback=element('p','');feedback.setAttribute('role','status');
        l.a.forEach((answer,j)=>answers.append(practiceButton(answer,()=>{
          if(j!==(l.correct||0)){feedback.textContent='Try again. Revisit the example above and listen for the difference.';return}
          learned.add(key);let saved=true;try{localStorage.setItem('guitar-songs.lessons.v1',JSON.stringify([...learned]))}catch{saved=false}
          renderCourses();const status=courseArea.querySelector('.lesson-body [role=status]');status.textContent='Correct. '+l.why+(saved?'':' Progress is saved for this session only.');
        })));
        if(done)feedback.textContent='Completed. '+l.why;
        body.append(answers,feedback);
        if(done && i+1<course.lessons.length)body.append(practiceButton('Next lesson →',()=>{activeLesson=i+1;renderCourses();document.getElementById('lesson-'+activeLesson).scrollIntoView({block:'center'})}));
        row.append(body);
      }
      card.append(row);
    });
    grid.append(card);
  }
  courseArea.append(grid);
}
elements['all-courses'].onclick=()=>{currentCourse=null;activeLesson=null;renderCourses()};
renderCourses();

updateReverseLookup();
