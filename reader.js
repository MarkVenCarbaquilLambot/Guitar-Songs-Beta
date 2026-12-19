'use strict';

// Shared by the normal song view, set lists and search results.
const songReader = (() => {
  const e = elements;
  const sheet = e.sheet;
  const dock = e.song.querySelector('.song-dock');
  const nav = document.querySelector('.bottom-nav');
  const header = document.querySelector('.site-header');
  const prefs = 'guitar-songs.reader:' + catalogRoot.pathname;
  const read = key => {
    try { return JSON.parse(localStorage.getItem(key)) || {}; } catch { return {}; }
  };
  function write(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); } catch {}
  }
  function clamp(value, min, max, fallback) {
    return Number.isFinite(value) ? Math.max(min, Math.min(max, Math.round(value))) : fallback;
  }
  const saved = read(prefs);
  const settings = {
    mode: saved.mode === 'section' ? 'section' : 'continuous',
    speed: clamp(saved.speed, 1, 10, 3),
    seconds: clamp(saved.seconds, 1, 600, 5),
    zoom: clamp(saved.zoom, 40, 220, 100)
  };
  let timingKey, overrides = {}, cards = [];
  let fit = false, scale = settings.zoom, resizing = 0;
  let running = false, frame = 0, last = 0, position = 0;
  let active = -1, elapsed = 0, stoppedAt = null, finished = false;
  const isSection = () => settings.mode === 'section';
  const heading = card => card.querySelector('h2')?.textContent || 'Song';
  const slot = index => index + '-' + heading(cards[index]);
  const duration = index => index < 0 ? settings.seconds :
    clamp(overrides[slot(index)], 1, 600, settings.seconds);
  const top = () => header.offsetHeight + dock.offsetHeight + 10;
  const floor = () => innerHeight - nav.offsetHeight - 12;
  const available = () => Math.max(40, floor() - top());
  const y = node => node.getBoundingClientRect().top + scrollY;
  const move = value => window.scrollTo({top: Math.max(0, value), behavior: 'instant'});
  const meter = e['scroll-meter'];
  const sectionLabel = () => active >= 0 ? heading(cards[active]) + ' · ' + (active + 1) + '/' + cards.length : 'Seconds per section';

  function sync() {
    e['mode-section'].checked = isSection();
    e['mode-continuous'].checked = !isSection();
    e['section-options'].hidden = !isSection();
    e['continuous-options'].hidden = isSection();
    e['scroll-speed'].value = settings.speed;
    e['speed-setting'].value = settings.speed + ' / 10';
    e['section-seconds'].value = settings.seconds;
    const current = isSection() ? duration(active) : settings.speed;
    const period = isSection() ? (active >= 0 ? 'time for this section' : 'seconds per section') : 'scroll speed';
    e['speed-value'].value = current + (isSection() ? 's' : '');
    e['speed-value'].setAttribute('aria-label', period);
    e['speed-down'].disabled = current <= 1;
    e['speed-up'].disabled = current >= (isSection() ? 600 : 10);
    for (const [id, label] of [['speed-down', 'Decrease'], ['speed-up', 'Increase']]) {
      e[id].title = label + ' ' + period;
      e[id].setAttribute('aria-label', e[id].title);
    }
    e['scroll-caption'].textContent = isSection() ? sectionLabel() : 'Scroll speed';
    e.scroll.querySelector('span').textContent = running ? 'Pause' : finished ? 'Restart' :
      stoppedAt !== null && isSection() ? 'Resume' : isSection() ? 'Sections' : 'Auto-scroll';
    e.scroll.querySelector('use').setAttribute('href', running ? '#icon-pause' : '#icon-listen');
    e.scroll.setAttribute('aria-pressed', String(running));
    e.scroll.title = isSection() ? 'Song Section Scroll' : 'Continuous Scroll';
    meter.hidden = !running;
    e.song.classList.toggle('following', isSection() && (active >= 0 || finished));
  }

  function updateTimings() {
    const box = e['section-times'];
    box.replaceChildren();
    e['custom-timing'].hidden = !cards.length || e.song.hidden || e['book-page'].hidden;
    if (e['custom-timing'].hidden) return;
    cards.forEach((card, index) => {
      const row = element('label');
      row.append(element('span', '', (index + 1) + '. ' + heading(card)));
      const input = element('input');
      input.type = 'number';
      input.inputMode = 'numeric';
      input.min = '1';
      input.max = '600';
      input.placeholder = settings.seconds;
      const key = slot(index);
      input.value = overrides[key] || '';
      input.onchange = () => {
        if (input.value === '') delete overrides[key];
        else input.value = overrides[key] = clamp(input.valueAsNumber, 1, 600, settings.seconds);
        write(timingKey, overrides);
        if (active === index) elapsed = 0;
        sync();
      };
      row.append(input);
      box.append(row);
    });
  }

  function select(index) {
    cards[active]?.classList.remove('playing-section');
    active = index;
    cards[index]?.classList.add('playing-section');
    elapsed = 0;
    meter.firstElementChild.style.transform = 'scaleX(0)';
  }
  function pause(reset = false) {
    cancelAnimationFrame(frame);
    if (running && isSection()) stoppedAt = scrollY;
    running = false;
    if (reset) {
      stoppedAt = null;
      finished = false;
      select(-1);
    }
    sync();
  }
  function complete() {
    finished = true;
    running = false;
    stoppedAt = null;
    select(-1);
    sync();
  }

  function setZoom(value) {
    scale = value;
    sheet.style.setProperty('--sheet-size', (value / 100) + 'rem');
    e['zoom-value'].textContent = value + '%';
    e['zoom-fit'].setAttribute('aria-pressed', String(fit));
    e['zoom-in'].disabled = !fit && value >= 220;
    e['zoom-out'].disabled = value <= 40;
    e['zoom-fit'].title = fit ? 'Exit fit view' : 'Fit whole song';
    e['zoom-fit'].setAttribute('aria-label', e['zoom-fit'].title);
  }

  function fitSheet() {
    if (!fit || !sheet.offsetWidth) return;
    move(0);
    const space = Math.floor(floor() - sheet.getBoundingClientRect().top - 10);
    if (space < 20) return;
    // Measure the actual laid-out lyrics, including wraps, tabs and repeated choruses.
    let best = 1, columns = 1;
    const limit = Math.min(5, Math.max(2, Math.floor(sheet.offsetWidth / 215) + 1));
    for (let n = 1; n <= limit; n++) {
      sheet.style.setProperty('--columns', n);
      // Leave enough room for each line before adding another column.
      const cap = n > 2 ? Math.floor(sheet.clientWidth / (n * 2.9)) : 120;
      let low = best + 1, high = Math.min(120, cap);
      while (low <= high) {
        const size = (low + high) >> 1;
        sheet.style.setProperty('--sheet-size', size / 100 + 'rem');
        if (sheet.offsetHeight <= space && sheet.scrollWidth <= sheet.clientWidth + 1) {
          best = size;
          columns = n;
          low = size + 1;
        } else high = size - 1;
      }
      if (best === 120) break;
    }
    sheet.style.setProperty('--columns', columns);
    setZoom(best);
  }

  function zoomTo(value) {
    const anchor = !fit && cards.find(card => card.getBoundingClientRect().bottom > top());
    const rect = anchor && anchor.getBoundingClientRect();
    const offset = rect && rect.top <= top() ? (top() - rect.top) / rect.height : null;
    fit = false;
    e.song.classList.remove('fit-sheet');
    settings.zoom = clamp(value, 40, 220, 100);
    setZoom(settings.zoom);
    write(prefs, settings);
    if (offset !== null) move(y(anchor) - top() + offset * anchor.offsetHeight);
    if (stoppedAt !== null) stoppedAt = scrollY;
  }

  function tools(show) {
    dock.classList.toggle('show-tools', show);
    e['song-more'].setAttribute('aria-expanded', String(show));
    if (!show) {
      e['song-search'].value = '';
      e['song-search-results'].hidden = true;
      e['song-setlist-picker'].hidden = true;
      e['song-add-setlist'].setAttribute('aria-expanded', 'false');
    }
  }
  e['song-more'].onclick = () => { pause(); tools(!dock.classList.contains('show-tools')); };
  e['show-chords'].onclick = () => {
    const rows = e['song-chord-buttons'];
    rows.hidden = !rows.hidden;
    e['show-chords'].setAttribute('aria-expanded', String(!rows.hidden));
  };
  e['zoom-in'].onclick = () => zoomTo(scale + 10);
  e['zoom-out'].onclick = () => zoomTo(scale - 10);
  e['zoom-value'].onclick = () => zoomTo(100);
  e['zoom-fit'].onclick = () => {
    if (fit) return zoomTo(settings.zoom);
    pause(true);
    tools(false);
    fit = true;
    e.song.classList.add('fit-sheet');
    fitSheet();
  };
  document.addEventListener('keydown', event => {
    if (fit && event.key === 'Escape' && !document.querySelector('dialog[open]')) zoomTo(settings.zoom);
  });
  function layoutChanged() {
    if (!fit) return;
    cancelAnimationFrame(resizing);
    resizing = requestAnimationFrame(fitSheet);
  }
  const observer = new ResizeObserver(layoutChanged);
  for (const part of [header, dock, nav]) observer.observe(part);
  window.addEventListener('resize', layoutChanged);

  function goToCard(index) {
    select(index);
    move(y(cards[index]) - top());
    sync();
  }
  function advance() {
    const card = cards[active];
    const lines = [...card.children].filter(row => !row.classList.contains('chord-space'));
    const rect = (lines[lines.length - 1] || card).getBoundingClientRect();
    // Avoid cutting off long sections on phones. Prefer a whole row at the page boundary.
    if (rect.bottom > floor() + 4 && scrollY + innerHeight < document.documentElement.scrollHeight - 1) {
      const line = lines.find(row => row.getBoundingClientRect().bottom > floor());
      const target = line && line.getBoundingClientRect().top - top();
      const step = target > available() * .35 ? target : available() * .92;
      move(scrollY + step);
      elapsed = 0;
    } else if (active + 1 < cards.length) goToCard(active + 1);
    else complete();
  }
  const endOfSheet = () => Math.min(document.documentElement.scrollHeight - innerHeight,
    y(sheet) + sheet.offsetHeight - floor());
  function step(now) {
    if (!running) return;
    const passed = Math.max(0, now - last);
    last = now;
    if (isSection()) {
      elapsed += passed;
      const ratio = elapsed / (duration(active) * 1000);
      if (ratio >= 1) advance();
      meter.firstElementChild.style.transform = 'scaleX(' + elapsed / (duration(active) * 1000) + ')';
    } else {
      const end = endOfSheet();
      if (end <= scrollY + .5) return complete();
      if (Math.abs(scrollY - position) >= 2) position = scrollY;
      position += Math.min(60, passed) * settings.speed * .009;
      move(Math.min(end, position));
      const start = y(sheet) - top();
      const fraction = (position - start) / Math.max(1, end - start);
      meter.firstElementChild.style.transform = 'scaleX(' + Math.min(1, Math.max(0, fraction)) + ')';
    }
    if (running) frame = requestAnimationFrame(step);
  }

  function start() {
    if (!cards.length) return;
    if (fit) zoomTo(settings.zoom);
    tools(false);
    running = true;
    meter.hidden = false;
    if (isSection()) {
      e.song.classList.add('following');
      const resume = stoppedAt !== null && active >= 0 && Math.abs(stoppedAt - scrollY) < 3;
      if (!resume) {
        let index = 0;
        if (!finished && scrollY > 1) {
          cards.forEach((card, i) => { if (card.getBoundingClientRect().top <= top() + 3) index = i; });
        }
        goToCard(index);
      }
    } else {
      if (scrollY >= endOfSheet() - 1) move(Math.min(y(sheet) - top(), Math.max(0, endOfSheet())));
      position = scrollY;
      if (position >= endOfSheet() - .5) return complete();
    }
    finished = false;
    stoppedAt = null;
    sync();
    last = performance.now();
    frame = requestAnimationFrame(step);
  }
  e.scroll.onclick = () => running ? pause() : start();
  for (const id of ['mode-continuous', 'mode-section']) {
    e[id].onchange = () => {
      settings.mode = e[id].value;
      pause(true);
      write(prefs, settings);
      updateTimings();
    };
  }
  function setDefault(value) {
    if (isSection()) {
      settings.seconds = clamp(value, 1, 600, settings.seconds);
      e['section-times'].querySelectorAll('input').forEach(input => input.placeholder = settings.seconds);
    } else settings.speed = clamp(value, 1, 10, settings.speed);
    write(prefs, settings);
    sync();
  }
  e['scroll-speed'].oninput = event => setDefault(event.target.valueAsNumber);
  e['section-seconds'].onchange = event => setDefault(event.target.valueAsNumber);
  function adjust(delta) {
    if (isSection() && active >= 0) {
      overrides[slot(active)] = clamp(duration(active) + delta, 1, 600, settings.seconds);
      write(timingKey, overrides);
      elapsed = 0;
      sync();
    } else setDefault((isSection() ? settings.seconds : settings.speed) + delta);
  }
  e['reset-times'].onclick = () => {
    overrides = {};
    write(timingKey, overrides);
    updateTimings();
    sync();
  };
  e['speed-down'].onclick = () => adjust(-1);
  e['speed-up'].onclick = () => adjust(1);
  e.theme.addEventListener('click', () => {
    pause();
    updateTimings();
    e['appearance-dialog'].scrollTop = 0;
  });
  e['scroll-settings'].onclick = () => e.theme.click();
  for (const id of ['song-top','song-bottom']) e[id].addEventListener('click', () => pause(true));
  document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); });
  window.addEventListener('pagehide', () => pause());
  function close() {
    pause(true);
    fit = false;
    e.song.classList.remove('fit-sheet');
    cards = [];
    tools(false);
    e['custom-timing'].open = false;
  }
  function open(song) {
    close();
    timingKey = prefs + ':section:' + song.id;
    overrides = read(timingKey);
    e['song-chord-buttons'].hidden = true;
    e['show-chords'].setAttribute('aria-expanded', 'false');
    setZoom(settings.zoom);
  }
  function sheetChanged() {
    cards = [...sheet.children].filter(card => card.textContent.trim());
    // A block of source credits or tuning notes before Intro isn't a musical section.
    if (cards.length > 1 && !cards[0].querySelector('h2, .chord-label, .tab-lines') &&
        /^intro/i.test(heading(cards[1]))) cards.shift().classList.add('song-notes');
    cards.forEach((card, i) => {
      if (card.querySelector('h2')) card.querySelector('h2').dataset.part = String(i + 1).padStart(2, '0');
    });
    if (active >= cards.length) pause(true);
    if (active >= 0) {
      cards[active].classList.add('playing-section');
      if (running) requestAnimationFrame(() => {
        if (running && cards[active]) move(y(cards[active]) - top());
      });
    }
    e.scroll.disabled = !cards.length;
    sync();
    layoutChanged();
  }
  sync();
  return { open, close, pause, sheetChanged };
})();
