'use strict';

const songAudio = (() => {
  const e = elements;
  const dialog = e['audio-dialog'];
  const player = new Audio();
  player.preload = 'metadata';
  const localServer = ['localhost', '127.0.0.1'].includes(location.hostname) && location.protocol === 'http:';
  let database, song, recording, objectURL, folder, searchTask, saveTask;
  let generation = 0;
  const clock = seconds => {
    const time = Math.max(0, Math.floor(seconds) || 0);
    return Math.floor(time / 60) + ':' + String(time % 60).padStart(2, '0');
  };
  const message = (id, text = '') => {
    e[id].textContent = text;
    e[id].hidden = !text;
  };
  const status = text => message('audio-status', text);
  const hint = text => message('audio-hint', text);
  const notice = text => message('audio-notice', text);
  const allowed = /\.(mp3|wav|m4a|ogg|opus|flac|aac|webm)$/i;
  const safeName = str => str.replace(/[<>:"/\\|?*\x00-\x1f]/g, '_').slice(0, 160).trim();

  // Keep large Blobs independent of both the catalog and the service worker.
  async function storage(key, action = 'get', value) {
    if (!database) database = new Promise((resolve, reject) => {
      const request = indexedDB.open('guitar-songs.audio:' + catalogRoot.pathname, 1);
      request.onupgradeneeded = () => request.result.createObjectStore('files');
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const db = await database;
    return new Promise((resolve, reject) => {
      const tx = db.transaction('files', action === 'get' ? 'readonly' : 'readwrite');
      const files = tx.objectStore('files');
      const req = action === 'put' ? files.put(value, key) : files[action](key);
      tx.oncomplete = () => resolve(req.result);
      tx.onabort = () => reject(tx.error);
    });
  }
  function playLabel(playing) {
    const label = playing ? 'Pause local' : 'Play local';
    const button = e['audio-play'];
    button.querySelector('span').textContent = label;
    button.querySelector('use').setAttribute('href', playing ? '#icon-pause' : '#icon-listen');
    button.title = label;
    button.setAttribute('aria-label', label);
  }
  function position() {
    const end = Number.isFinite(player.duration) ? player.duration : 0;
    e['audio-duration'].textContent = clock(end);
    e['audio-elapsed'].textContent = clock(player.currentTime);
    e['audio-seek'].max = end || 1;
    e['audio-seek'].value = player.currentTime;
    e['audio-seek'].disabled = !end;
  }
  function attach(item) {
    player.pause();
    player.removeAttribute('src');
    player.load();
    if (objectURL) URL.revokeObjectURL(objectURL);
    objectURL = null;
    recording = item;
    playLabel(false);
    notice();
    e['audio-transport'].hidden = true;
    e['audio-download'].hidden = !!item || !song;
    e['audio-play'].hidden = e['audio-manage'].hidden = e['audio-local'].hidden = !item;
    e['audio-export'].removeAttribute('href');
    if (!item) return;
    objectURL = URL.createObjectURL(item.blob);
    player.src = objectURL;
    e['recording-name'].textContent = item.name + (item.linked ? ' · Music folder' : ' · Saved offline');
    e['audio-export'].href = objectURL;
    e['audio-export'].download = safeName(item.name);
    e['audio-remove'].hidden = !!item.linked;
  }
  function pause() { player.pause(); }
  player.onplay = () => {
    playLabel(true);
    position();
    e['audio-transport'].hidden = false;
  };
  player.onpause = player.onended = () => playLabel(false);
  player.onloadedmetadata = player.ontimeupdate = position;
  player.onerror = () => {
    if (recording && player.error) {
      playLabel(false);
      notice('Can’t play this recording. Open Manage offline audio and choose another file.');
    }
  };
  e['audio-seek'].oninput = event => { if (player.duration) player.currentTime = event.target.valueAsNumber; };
  e['audio-play'].onclick = async () => {
    if (!recording) return;
    if (!player.paused) return pause();
    const current = generation;
    resetYouTube();
    notice();
    try { await player.play(); }
    catch (error) {
      if (current === generation && error.name !== 'AbortError') notice('Could not start local playback. Try another audio file.');
    }
  };

  function checkAudio(blob) {
    if (!blob.size || blob.size > 128 * 1024 * 1024) throw new Error('Select a nonempty audio file up to 128 MB.');
    return new Promise((resolve, reject) => {
      const test = new Audio();
      const url = URL.createObjectURL(blob);
      const done = ok => {
        clearTimeout(timer);
        test.onloadedmetadata = test.onerror = null;
        test.removeAttribute('src');
        test.load();
        URL.revokeObjectURL(url);
        if (ok) resolve();
        else reject(new Error('This browser could not read the audio. Try a playable MP3 or WAV file.'));
      };
      const timer = setTimeout(() => done(false), 15000);
      test.onloadedmetadata = () => done(true);
      test.onerror = () => done(false);
      test.preload = 'metadata';
      test.src = url;
    });
  }
  async function linkedFile(current) {
    if (!folder || !song || current !== generation) return;
    if (await folder.queryPermission({mode:'read'}) !== 'granted') {
      message('folder-status', 'Reconnect your music folder to allow access for this session.');
      return;
    }
    const targets = [song.artist + ' ' + song.title, song.title + ' ' + song.artist].map(artKey);
    for await (const handle of folder.values()) {
      if (current !== generation) return;
      if (handle.kind !== 'file' || !allowed.test(handle.name)) continue;
      if (targets.includes(artKey(handle.name.replace(allowed, '')))) {
        const blob = await handle.getFile();
        await checkAudio(blob);
        if (current === generation && !recording) attach({name:handle.name, blob, linked:true});
        return;
      }
    }
  }
  async function getRecording(current) {
    try {
      const [item, dir] = await Promise.all([storage('song:' + song.id), storage('folder')]);
      if (current !== generation) return;
      folder = dir;
      if (item?.blob instanceof Blob && item.blob.size) attach(item);
      else {
        attach(null);
        await linkedFile(current);
      }
    } catch {
      if (current === generation && !recording) {
        attach(null);
        message('folder-status', 'Could not read device storage. Reconnect your folder or import an audio file.');
      }
    }
  }
  function folderUI() {
    e['music-folder'].hidden = !window.showDirectoryPicker;
    e['music-folder'].textContent = folder ? 'Reconnect folder' : 'Connect music folder';
    e['unlink-folder'].hidden = !folder;
    if (folder && !e['folder-status'].textContent) {
      message('folder-status', 'Connected to ' + folder.name + '. Files named Artist - Title.mp3 are matched in this folder.');
    }
  }
  e['music-folder'].onclick = async () => {
    const current = generation;
    try {
      const dir = await window.showDirectoryPicker({id:'guitar-songs-music', mode:'read'});
      if (current !== generation) return;
      await storage('folder', 'put', dir);
      if (current !== generation) return;
      folder = dir;
      if (recording?.linked) attach(null);
      message('folder-status');
      folderUI();
      if (!recording) await linkedFile(current);
    } catch (error) {
      if (error.name !== 'AbortError' && generation === current) status('Folder unavailable. Choose an audio file instead.');
    }
  };
  e['unlink-folder'].onclick = async () => {
    try {
      await storage('folder','delete');
      folder = null;
      if (recording?.linked) attach(null);
      message('folder-status');
      folderUI();
    } catch { status('Could not disconnect the folder.'); }
  };

  function busy(value) {
    dialog.classList.toggle('saving-audio', value);
    for (const button of dialog.querySelectorAll('#audio-browse,#audio-remove,#music-folder,#unlink-folder,.download-recording,#recording-search button')) {
      button.disabled = value;
    }
  }
  function stopPreview() {
    e['audio-preview'].replaceChildren();
    e['audio-preview'].hidden = true;
  }
  function cancelRequests() {
    searchTask?.abort();
    saveTask?.abort();
    searchTask = saveTask = null;
    stopPreview();
    busy(false);
  }
  async function api(path, body, signal) {
    const response = await fetch('api/audio/' + path, {
      method:'POST', cache:'no-store', signal, redirect:'error',
      headers:{'Content-Type':'application/json', 'X-Songbook':'audio'}, body:JSON.stringify(body)
    });
    if (!response.ok) {
      const detail = await response.json().catch(() => ({}));
      throw new Error(detail.error || 'Start the app with Start-Guitar-Songs.bat or serve.py for YouTube access.');
    }
    if (path === 'search') return response.json();
    if (!response.headers.get('content-type')?.startsWith('audio/mpeg')) throw new Error('No MP3 received. Choose another recording.');
    return response.blob();
  }
  async function save(file, video) {
    if (saveTask || !song) return;
    const request = saveTask = new AbortController();
    const key = 'song:' + song.id;
    const name = file ? file.name : safeName(song.artist + ' - ' + song.title) + '.mp3';
    const current = generation;
    searchTask?.abort();
    stopPreview();
    busy(true);
    status(file ? 'Checking audio…' : 'Downloading and converting to MP3… Keep this window open.');
    try {
      const blob = file || await api('mp3', {id:video.id}, request.signal);
      await checkAudio(blob);
      if (request.signal.aborted || generation !== current) return;
      const item = {blob, name, video:video || null};
      await storage(key, 'put', item);
      if (generation !== current) return;
      attach(item);
      status('Saved offline. Close this panel and tap Play local, or save a copy to your device.');
      dialog.scrollTop = 0;
    } catch (error) {
      if (request.signal.aborted || current !== generation) return;
      status(error.name === 'QuotaExceededError' ? 'Storage is full. Free space and retry.' :
        error instanceof TypeError ? 'Audio service unavailable. Check your connection and restart the local server.' :
        error.message || 'Could not save this recording.');
      dialog.scrollTop = 0;
    } finally {
      if (saveTask === request) { saveTask = null; busy(false); }
    }
  }
  e['audio-browse'].onclick = () => e['audio-file'].click();
  e['audio-file'].onchange = event => {
    const file = event.target.files[0];
    event.target.value = '';
    if (file) save(file);
  };
  e['audio-remove'].onclick = async () => {
    if (!song || !confirm('Remove the offline copy for this song? Your original file stays on your device.')) return;
    const current = generation;
    try {
      await storage('song:' + song.id, 'delete');
      if (current !== generation) return;
      attach(null);
      status('Offline copy removed.');
      await linkedFile(current);
    } catch { status('Could not update offline audio.'); }
  };

  function watch(video) {
    stopPreview();
    pause();
    const frame = element('iframe');
    frame.title = 'Preview ' + video.title;
    frame.allow = 'autoplay; encrypted-media; picture-in-picture';
    frame.referrerPolicy = 'strict-origin-when-cross-origin';
    frame.allowFullscreen = true;
    frame.src = 'https://www.youtube-nocookie.com/embed/' + video.id + '?playsinline=1&autoplay=1';
    const close = element('button', '', 'Close preview');
    close.onclick = stopPreview;
    const panel = e['audio-preview'];
    panel.append(frame, close);
    panel.hidden = false;
    panel.scrollIntoView({block:'nearest'});
  }
  function render(videos) {
    const results = e['audio-results'];
    results.replaceChildren();
    const seen = new Set();
    for (const video of videos) {
      if (!video || !/^[a-zA-Z0-9_-]{11}$/.test(video.id) || seen.has(video.id)) continue;
      seen.add(video.id);
      const li = element('li');
      const thumb = element('button', 'recording-image');
      thumb.setAttribute('aria-label', 'Preview ' + video.title);
      const img = element('img');
      img.src = 'https://i.ytimg.com/vi/' + video.id + '/mqdefault.jpg';
      img.alt = '';
      img.referrerPolicy = 'no-referrer';
      img.onerror = () => img.remove();
      thumb.append(img);
      thumb.onclick = () => watch(video);
      const info = element('div');
      const link = element('a', '', video.title);
      link.href = 'https://www.youtube.com/watch?v=' + video.id;
      link.rel = 'noopener noreferrer';
      link.target = '_blank';
      info.append(link, element('small', 'muted', [video.channel, video.seconds ? clock(video.seconds) : ''].filter(Boolean).join(' · ')));
      const get = element('button','download-recording','Download MP3');
      get.onclick = () => save(null, video);
      get.disabled = !!saveTask;
      li.append(thumb, info);
      if (localServer && video.seconds <= 1800) li.append(get);
      else if (video.seconds > 1800) li.append(element('small', 'muted', 'Preview only · over 30 min'));
      results.append(li);
    }
    return seen.size;
  }
  async function search(original) {
    if (saveTask || !song) return;
    const query = e['audio-query'].value.trim();
    if (!query) return;
    searchTask?.abort();
    stopPreview();
    const request = searchTask = new AbortController();
    const id = youtubeVideoId(query);
    const known = [];
    if (id) known.push({id, title:'Linked recording', channel:'YouTube', seconds:0});
    if (original) {
      const saved = youtubeVideoId(song.youtubeUrl);
      if (saved) known.push({id:saved, title:song.title, channel:song.artist, seconds:0});
      if (recording?.video) known.push(recording.video);
    }
    e['audio-external'].href = id ? 'https://www.youtube.com/watch?v=' + id :
      'https://www.youtube.com/results?search_query=' + encodeURIComponent(query);
    render(known);
    if (!navigator.onLine) return hint('Offline. You can still choose a file from this device.');
    if (!localServer) return hint('Use the Python server for search and MP3 downloads. Paste a link here to preview.');
    if (id) return hint('Linked video');
    hint('Looking for recordings…');
    try {
      const data = await api('search', {query}, request.signal);
      if (request.signal.aborted || !dialog.open) return;
      const count = render([...known, ...(data.videos || [])]);
      hint(!data.encoder ? 'Install the audio requirements to enable MP3 conversion.' :
        count ? count + (count === 1 ? ' recording' : ' recordings') : 'No matches. Try a different title or paste a YouTube link.');
    } catch (error) {
      if (!request.signal.aborted) hint(error instanceof TypeError ? 'Start the local Python server to search YouTube.' : error.message);
    }
  }

  function show() {
    if (!song) return;
    pauseScroll();
    pause();
    resetYouTube();
    status();
    folderUI();
    e['audio-song'].textContent = song.title + ' · ' + songCredit(song);
    e['audio-query'].value = (song.title + ' ' + songCredit(song)).replace(/\s+/g, ' ').slice(0,200);
    dialog.showModal();
    dialog.scrollTop = 0;
    search(true);
  }
  e['recording-search'].onsubmit = event => { event.preventDefault(); search(false); };
  e['audio-download'].onclick = e['audio-manage'].onclick = show;
  dialog.addEventListener('close', cancelRequests);
  function close() {
    ++generation;
    if (dialog.open) dialog.close();
    cancelRequests();
    song = null;
    attach(null);
    message('folder-status');
  }
  function open(next) {
    close();
    song = next;
    getRecording(generation);
  }
  window.addEventListener('pagehide', pause);
  return {open, close, pause};
})();
