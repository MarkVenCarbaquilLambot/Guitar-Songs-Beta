'use strict';

const songAudio = (() => {
  const e = elements;
  const dialog = e['audio-dialog'];
  const player = new Audio();
  player.preload = 'metadata';
  let remote = null, archiveTask, connectTask;
  const conversion = () => localChordServer || !!remote;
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
    for (const control of dialog.querySelectorAll('#mp3-form input,#mp3-submit,#mp3-matches button,#host-connect,#host-disconnect')) control.disabled = value;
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
    archiveTask?.abort();
    connectTask?.abort();
    e['host-key'].value = '';
    e['host-connect'].disabled = false;
    searchTask = saveTask = archiveTask = connectTask = null;
    stopPreview();
    busy(false);
  }
  async function api(path, body, signal) {
    if (!conversion()) throw new Error('Connect a conversion service or choose an MP3 file.');
    const headers = {'Content-Type':'application/json', 'X-Songbook':'audio'};
    if (remote) headers.Authorization = 'Bearer ' + remote.token;
    const response = await fetch((remote ? remote.url + '/' : '') + 'api/audio/' + path, {
      method:'POST', cache:'no-store', signal, redirect:'error',
      headers, credentials:'omit', referrerPolicy:'no-referrer', body:JSON.stringify(body)
    });
    if (!response.ok) {
      const detail = await response.json().catch(() => ({}));
      throw new Error(detail.error || 'The conversion service could not process this recording. Try a different recording or a direct MP3 link.');
    }
    if (path === 'search') return response.json();
    if (!response.headers.get('content-type')?.startsWith('audio/mpeg')) throw new Error('No MP3 received. Choose another recording.');
    return response.blob();
  }
  async function save(file, video, link, sourceName) {
    if (saveTask || !song) return;
    const request = saveTask = new AbortController();
    const key = 'song:' + song.id;
    const name = file ? file.name : safeName(sourceName || song.artist + ' - ' + song.title) + '.mp3';
    const current = generation;
    searchTask?.abort();
    stopPreview();
    busy(true);
    archiveTask?.abort();
    archiveTask = null;
    e['mp3-open'].hidden = true;
    message('mp3-message');
    dialog.scrollTop = 0;
    status(file ? 'Checking audio…' : link ? 'Downloading MP3… Keep this window open.' : 'Downloading and converting to MP3… Keep this window open.');
    try {
      const blob = file || (link ? await download(link,request) : await api('mp3', {id:video.id}, request.signal));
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
      if (link && error.name !== 'QuotaExceededError') {
        e['mp3-open'].href = link;
        e['mp3-open'].hidden = false;
      }
      status(error.name === 'QuotaExceededError' ? 'Storage is full. Free space and retry.' :
        error instanceof TypeError ? (link ? 'The site blocked the download or is offline. Open the original file, then use Choose audio file.' : 'Audio service unreachable. Check your connection or choose a file.') :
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
      if (conversion() && video.seconds <= 1800) li.append(get);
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
    if (!conversion()) return hint('YouTube is preview only without a conversion service. For offline audio, use the MP3 field above.');
    if (id) return hint('Linked video');
    hint('Looking for recordings…');
    try {
      const data = await api('search', {query}, request.signal);
      if (request.signal.aborted || !dialog.open) return;
      const count = render([...known, ...(data.videos || [])]);
      hint(!data.encoder ? 'Install the audio requirements to enable MP3 conversion.' :
        count ? count + (count === 1 ? ' recording' : ' recordings') : 'No matches. Try a different title or paste a YouTube link.');
    } catch (error) {
      if (!request.signal.aborted) hint(error instanceof TypeError ? 'The audio service is unavailable. Check the connection and retry.' : error.message);
    }
  }

  const mp3 = e['mp3-query'], matches = e['mp3-matches'];
  const mp3Hint = text => message('mp3-message',text);
  const isLink = text => /^https?:\/\//i.test(text.trim());
  function serviceUI() {
    e['yt-heading'].textContent = conversion() ? 'YouTube recordings' : 'YouTube previews';
    e['recording-search'].querySelector('button').textContent = conversion() ? 'Search' : 'Open';
    e['host-form'].hidden = !!remote;
    e['host-disconnect'].hidden = !remote;
    message('host-info',remote ? 'Connected to ' + remote.url : '');
  }
  e['host-form'].onsubmit = async event => {
    event.preventDefault();
    if (connectTask || saveTask) return;
    const task = connectTask = new AbortController();
    const timer = setTimeout(()=>task.abort(),20000);
    e['host-connect'].disabled = true;
    try {
      const target = new URL(e['host-url'].value.trim());
      if (target.protocol !== 'https:' || target.username || target.password || target.pathname !== '/' || target.search || target.hash)
        throw new Error('Enter the HTTPS origin of your service.');
      const token = e['host-key'].value.trim();
      message('host-info','Checking service…');
      const response = await fetch(target.origin+'/api/audio/health',{method:'POST',signal:task.signal,
        headers:{'Content-Type':'application/json','X-Songbook':'audio',Authorization:'Bearer '+token},
        credentials:'omit',redirect:'error',referrerPolicy:'no-referrer',body:'{}'});
      if (!response.ok || !(await response.json()).ready) throw new Error('Check the service URL, token and audio tools.');
      if (task !== connectTask) return;
      remote = {url:target.origin,token};
      e['host-key'].value = '';
      serviceUI();
      search(true);
    } catch (err) {
      if (task === connectTask) message('host-info',err.name==='Error' ? err.message : 'Connection failed. Check the service URL and allowed site origin.');
    } finally {
      clearTimeout(timer);
      if (task===connectTask) {connectTask=null;e['host-connect'].disabled=!!saveTask;}
    }
  };
  e['host-disconnect'].onclick = () => { remote=null; serviceUI(); search(true); };

  async function download(link,request) {
    const controller = new AbortController();
    const abort = () => controller.abort();
    request.signal.addEventListener('abort',abort,{once:true});
    const timer = setTimeout(abort,150000);
    const limit = 128*1024*1024;
    try {
      const response = await fetch(link,{signal:controller.signal,credentials:'omit',referrerPolicy:'no-referrer',cache:'no-store'});
      if (!response.ok) throw new Error('MP3 server returned HTTP '+response.status+'. Try a different file.');
      if (/text\/|html|json|video\//i.test(response.headers.get('content-type') || ''))
        throw new Error('This link points to a page or video. Enter a direct MP3 file link.');
      const total = Number(response.headers.get('content-length'));
      if (total > limit) throw new Error('Choose an MP3 up to 128 MB.');
      const reader = response.body.getReader(), chunks = [];
      let size=0, last=0;
      for (;;) {
        const {value,done} = await reader.read();
        if (done) break;
        size += value.byteLength;
        if (size > limit) throw new Error('Choose an MP3 up to 128 MB.');
        chunks.push(value);
        if (Date.now()-last>200) {
          status('Downloading MP3… '+(size/1048576).toFixed(1)+' MB'+(total ? ' of '+(total/1048576).toFixed(1)+' MB' : ''));
          last=Date.now();
        }
      }
      const blob = new Blob(chunks,{type:'audio/mpeg'});
      const bytes = new Uint8Array(await blob.slice(0,4).arrayBuffer());
      if (!(bytes[0]===73 && bytes[1]===68 && bytes[2]===51) &&
          !(bytes[0]===255 && (bytes[1]&0xe6)===0xe2))
        throw new Error('No MP3 data found. For another audio format, use Choose audio file.');
      return blob;
    } catch(err) {
      if (controller.signal.aborted) throw new Error('Download timed out. Retry or use Choose audio file.');
      throw err;
    } finally {
      clearTimeout(timer);
      controller.abort();
      request.signal.removeEventListener('abort',abort);
    }
  }

  function external(label,href) {
    const a=element('a','',label);
    a.href=href;
    a.target='_blank';
    a.rel='noopener noreferrer';
    return a;
  }
  function action(label,fn) {
    const button=element('button','',label);
    button.type='button';
    button.onclick=fn;
    return button;
  }
  async function archive(path,callback) {
    archiveTask?.abort();
    const task=archiveTask=new AbortController();
    const timer=setTimeout(()=>task.abort(),30000);
    status();
    e['mp3-open'].hidden=true;
    mp3Hint('Searching Internet Archive…');
    try {
      const res=await fetch('https://archive.org/'+path,{credentials:'omit',referrerPolicy:'no-referrer',signal:task.signal});
      if(!res.ok) throw new Error();
      const data=await res.json();
      if(task===archiveTask && !task.signal.aborted) callback(data);
    } catch {
      if(task===archiveTask && !saveTask) mp3Hint('Internet Archive is unavailable. Retry, paste a direct MP3 link or choose a file.');
    } finally {
      clearTimeout(timer);
      if (task===archiveTask) archiveTask=null;
    }
  }
  function filesFor(id,info) {
    archive('metadata/'+id,data=>{
      const files=(data.files || []).filter(f=>!f.private && /\.mp3$/i.test(f.name) && Number(f.size)>0 && Number(f.size)<=128*1024*1024 &&
        !f.name.split('/').some(part=>!part || part==='.' || part==='..'));
      matches.replaceChildren();
      const back=action('‹ Results',()=>findMP3());
      const li=element('li');
      li.append(info,back); matches.append(li);
      mp3Hint(files.length ? 'Check the recording and its license before saving.' : 'No downloadable MP3 up to 128 MB in this item.');
      let start=0;
      function more() {
        for(const file of files.slice(start,start+30)) {
          const row=element('li'), details=element('div');
          const link='https://archive.org/download/'+id+'/'+file.name.split('/').map(encodeURIComponent).join('/');
          details.append(external(file.title||file.name,link),element('small','muted',(Number(file.size)/1048576).toFixed(1)+' MB · Open to listen'));
          row.append(details,action('Download MP3',()=>save(null,null,link,info.querySelector('small').textContent+' - '+file.name.replace(/\.mp3$/i,''))));
          matches.append(row);
        }
        start+=30;
        if(start<files.length) {
          const next=element('li');
          next.append(action('More files',()=>{next.remove();more();}));matches.append(next);
        }
      }
      more();
    });
  }
  function findMP3() {
    if(saveTask) return;
    const term=mp3.value.trim();
    if(!term) return mp3Hint('Enter a title or direct HTTPS MP3 link.');
    if(!navigator.onLine) return mp3Hint('Offline. You can still choose an audio file from this device.');
    if(isLink(term)) {
      let url;
      try {url=new URL(term);} catch {}
      if (!url || url.protocol!=='https:' || url.username || url.password) return mp3Hint('Use an HTTPS file link without a username or password.');
      if(youtubeVideoId(term)) {
        e['audio-query'].value=term;
        search(false);
        return mp3Hint(conversion() ? 'Select the YouTube recording below.' : 'This is a YouTube video. Use the preview below or connect your conversion service.');
      }
      return save(null,null,url.href);
    }
    const title=term.replace(/[^\p{L}\p{N}]+/gu,' ').trim().slice(0,160);
    if(!title) return mp3Hint('Enter a song title.');
    matches.replaceChildren();
    const q='mediatype:audio AND licenseurl:* AND (format:"VBR MP3" OR format:"MP3") AND title:"'+title+'"';
    const params=new URLSearchParams({q,'fl[]':'identifier,title,creator,licenseurl',rows:12,output:'json'});
    archive('advancedsearch.php?'+params,data=>{
      const docs=data.response.docs;
      const rank=d=>String(d.creator || '').toLowerCase().includes(song.artist.toLowerCase()) ? 0 : 1;
      for(const d of docs.sort((a,b)=>rank(a)-rank(b))) {
        if(!/^[\w.-]+$/.test(d.identifier) || /^\.{1,2}$/.test(d.identifier)) continue;
        const li=element('li'),info=element('div');
        info.append(external(d.title || d.identifier,'https://archive.org/details/'+d.identifier),
          element('small','muted',String(d.creator || 'Unknown artist')));
        if(/^https?:\/\/creativecommons\.org\//i.test(d.licenseurl)) info.append(external('License ↗',String(d.licenseurl).replace(/^http:/,'https:')));
        li.append(info,action('Show files',()=>filesFor(d.identifier,info)));
        matches.append(li);
      }
      mp3Hint(matches.children.length ? 'Title matches may include covers or spoken audio. Check the artist.' : 'No matches. Try a shorter title or paste a direct MP3 link.');
    });
  }
  mp3.oninput=()=>{
    archiveTask?.abort();archiveTask=null;
    matches.replaceChildren();mp3Hint();status();e['mp3-open'].hidden=true;
    e['mp3-submit'].textContent=isLink(mp3.value)?'Download':'Search';
  };
  e['mp3-form'].onsubmit=event=>{event.preventDefault();findMP3();};

  function show() {
    if (!song) return;
    pauseScroll();
    pause();
    resetYouTube();
    status();
    e['mp3-query'].value = song.title;
    e['mp3-submit'].textContent = 'Search';
    e['mp3-matches'].replaceChildren();
    e['mp3-open'].hidden = true;
    message('mp3-message');
    e['audio-host'].hidden = localChordServer;
    e['audio-host'].open = false;
    serviceUI();
    folderUI();
    e['audio-song'].textContent = song.title + ' · ' + songCredit(song);
    e['audio-query'].value = (song.title + ' ' + songCredit(song)).replace(/\s+/g, ' ').slice(0,200);
    dialog.showModal();
    dialog.scrollTop = 0;
    search(true);
  }
  e['recording-search'].onsubmit = event => {
    event.preventDefault();
    search(false);
    if (!conversion() && !youtubeVideoId(e['audio-query'].value.trim()) && navigator.onLine) e['audio-external'].click();
  };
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
