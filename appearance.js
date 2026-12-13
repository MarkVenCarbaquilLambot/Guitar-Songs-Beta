'use strict';

(() => {
  const root = document.documentElement;
  const dialog = document.getElementById('appearance-dialog');
  const mode = document.getElementById('display-mode');
  const style = document.getElementById('accent-style');
  const color = document.getElementById('accent-color');
  const gradient = document.getElementById('gradient-color');
  const defaults = { mode: 'dark', style: 'solid', color: '#32e271', gradient: '#22cda6' };
  const glass = document.getElementById('glass');
  const sliders = ['blur','opacity','edge'].map(id=>document.getElementById(id));
  const tint = document.getElementById('glass-tint');
  const reduce = document.getElementById('reduce-glass');
  try { sessionStorage.removeItem('gs.youtube'); } catch {}
  let saved = {};
  try {
    const value = JSON.parse(localStorage.getItem('guitar-songs.appearance'));
    saved = value || { mode: localStorage.getItem('guitar-songs.theme') };
  } catch {}
  const validColor = value => /^#[\da-f]{6}$/i.test(value || '');
  function populate(settings) {
    glass.value = settings.glass === 'off' ? 'off' : 'on';
    tint.value = settings.tint === 'tinted' ? 'tinted' : 'clear';
    reduce.checked = settings.reduce === true;
    for(const slider of sliders) slider.value = settings[slider.id] ?? slider.defaultValue;
    if(settings.intensity && settings.intensity!==48 && !settings.blur)
      sliders[0].value=Math.round(4+settings.intensity*.32);
    mode.value = ['light', 'dark'].includes(settings.mode) ? settings.mode : defaults.mode;
    style.value = settings.style === 'gradient' ? 'gradient' : 'solid';
    color.value = validColor(settings.color) ? settings.color : defaults.color;
    gradient.value = validColor(settings.gradient) ? settings.gradient : defaults.gradient;
  }
  function apply() {
    root.dataset.glass = glass.value;
    root.dataset.tint = tint.value;
    root.dataset.reduce = String(reduce.checked);
    document.getElementById('glass-options').hidden = glass.value==='off';
    const settings = {glass:glass.value,tint:tint.value,reduce:reduce.checked,mode:mode.value,style:style.value,color:color.value,gradient:gradient.value};
    for(const slider of sliders) {
      const n=Number(slider.value);
      settings[slider.id]=n;
      root.style.setProperty('--glass-'+slider.id,slider.id==='blur'?n+'px':String(n/100));
      document.getElementById(slider.id+'-value').textContent=n+(slider.id==='blur'?'px':'%');
    }
    root.dataset.theme = settings.mode;
    root.dataset.accentStyle = settings.style;
    document.querySelector('meta[name="theme-color"]').content = settings.mode === 'dark' ? '#121212' : '#ffffff';
    root.style.setProperty('--user-accent', settings.color);
    root.style.setProperty('--user-gradient', settings.style === 'gradient' ? settings.gradient : settings.color);
    document.getElementById('gradient-setting').hidden = settings.style !== 'gradient';
    try { localStorage.setItem('guitar-songs.appearance', JSON.stringify(settings)); } catch {}
  }
  document.addEventListener('pointermove',event=>{
    if(root.dataset.glass!=='on' || event.pointerType!=='mouse') return;
    const tile=event.target.closest('#results > li,.pane-toggle,.desktop-nav-card button,.hub-card,.study-card');
    if(!tile) return;
    const r=tile.getBoundingClientRect();
    tile.style.setProperty('--mx',event.clientX-r.left+'px');
    tile.style.setProperty('--my',event.clientY-r.top+'px');
  },{passive:true});
  populate(saved);
  apply();
  for (const control of [mode, style, color, gradient, glass, tint, reduce, ...sliders]) control.addEventListener('input', apply);
  document.getElementById('theme').onclick = () => dialog.showModal();
  document.getElementById('reset-theme').onclick = () => {
    populate(defaults);
    apply();
  };
})();
