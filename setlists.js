'use strict';

const setListsKey = 'guitar-songs.guest-setlists';

function readLocalSetLists() {
  return JSON.parse(localStorage.getItem(setListsKey) || '[]');
}

function changeSetList(data, owner, input, secret, fail) {
  const name = typeof input.name === 'string' ? input.name.trim() : '';
  const song = data.catalog.songs.find(item => item.id === input.songId);
  let list = data.setLists.find(item => item.id === input.id && item.owner === owner);
  if (input.action === 'create') {
    if (!name || name.length > 80) fail(400, 'Enter a set list name up to 80 characters.');
    if (input.songId && !song) fail(404, 'That song is unavailable.');
    list = { id: secret(), owner, name, songIds: song ? [song.id] : [] };
    data.setLists.push(list);
  } else {
    if (!list) fail(404, 'Set list not found.');
    const position = list.songIds.indexOf(input.songId);
    switch (input.action) {
      case 'rename':
        if (!name || name.length > 80) fail(400, 'Enter a set list name up to 80 characters.');
        list.name = name;
        break;
      case 'delete':
        data.setLists = data.setLists.filter(item => item.id !== list.id);
        break;
      case 'add':
        if (!song) fail(404, 'That song is unavailable.');
        if (position < 0) list.songIds.push(song.id);
        break;
      case 'remove':
        if (position >= 0) list.songIds.splice(position, 1);
        break;
      case 'move': {
        const direction = input.direction;
        if (direction !== -1 && direction !== 1) fail(400, 'Invalid move direction.');
        const target = position + direction;
        if (position >= 0 && target >= 0 && target < list.songIds.length) {
          [list.songIds[position], list.songIds[target]] = [list.songIds[target], list.songIds[position]];
        }
        break;
      }
      default:
        fail(400, 'Invalid set list action.');
    }
  }
  return list;
}

{
  const songAdd = elements['song-add-setlist'];
  const songPicker = elements['song-setlist-picker'];
  const songStatus = elements['song-setlist-status'];
  const guestDialog = elements['guest-setlist-dialog'];
  const guestStatus = elements['guest-setlist-status'];

  function button(label, run) {
    const control = element('button', '', label);
    control.type = 'button';
    control.onclick = () => perform(control, run);
    return control;
  }

  function iconButton(iconId, label, run, extraClass = '') {
    const control = element('button', 'icon-button' + (extraClass ? ' ' + extraClass : ''));
    control.type = 'button';
    control.setAttribute('aria-label', label);
    control.title = label;
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('aria-hidden', 'true');
    const use = document.createElementNS('http://www.w3.org/2000/svg', 'use');
    use.setAttribute('href', '#' + iconId);
    svg.append(use);
    control.append(svg);
    control.onclick = () => perform(control, run);
    return control;
  }

  async function perform(control, run) {
    control.disabled = true;
    guestStatus.textContent = '';
    try { await run(); }
    catch (error) {
      const feedback = guestDialog.open ? guestStatus : songStatus;
      feedback.textContent = error.message;
      feedback.hidden = false;
    } finally { control.disabled = false; }
  }

  function form(parent, [[name, label, type, options]], action, submit) {
    const node = element('form', 'account-form');
    const wrapper = element('label', '', label);
    const field = element('input');
    field.type = type;
    field.name = name;
    field.required = true;
    field.value = options.value || '';
    field.maxLength = options.max;
    wrapper.append(field);
    node.append(wrapper);
    const save = element('button', 'accent', action);
    save.type = 'submit';
    node.append(save);
    node.onsubmit = event => {
      event.preventDefault();
      const values = Object.fromEntries(new FormData(node));
      perform(save, () => submit(values));
    };
    parent.append(node);
    return node;
  }

  function guestLists(input) {
    const data = { catalog, setLists: readLocalSetLists() };
    if (!input) return { lists: data.setLists, songs: catalog.songs };
    const list = changeSetList(data, 'guest', input, () => Array.from(crypto.getRandomValues(new Uint32Array(4)), value => value.toString(16).padStart(8, '0')).join(''),
      (status, message) => { throw Object.assign(new Error(message), { status }); });
    localStorage.setItem(setListsKey, JSON.stringify(data.setLists));
    return { list };
  }

  function row(parent, label) {
    const entry = element('div', 'account-row');
    entry.append(element('strong', '', label));
    parent.append(entry);
    return entry;
  }
  const setListName = ['name', 'Set list name', 'text', { max: 80 }];

  async function renderSetLists(parent, selectedId, query = '') {
    const { lists, songs } = guestLists();
    parent.replaceChildren();
    form(parent, [setListName], 'Create set list', async values => {
      const { list } = guestLists({ ...values, action: 'create' });
      await renderSetLists(parent, list.id, '');
    });
    if (!lists.length) {
      parent.append(element('p', 'muted', 'You have no set lists yet.'));
      return;
    }
    const selector = element('select');
    const label = element('label', '', 'Choose a set list');
    label.append(selector);
    const selectorBody = element('div', 'account-form');
    selectorBody.append(label);
    parent.append(selectorBody);
    for (const list of lists) {
      const option = element('option', '', list.name);
      option.value = list.id;
      selector.append(option);
    }
    if (lists.some(list => list.id === selectedId)) selector.value = selectedId;
    const editor = element('div');
    parent.append(editor);

    function editList(searchText = '') {
      editor.replaceChildren();
      const list = lists.find(item => item.id === selector.value);
      if (!list) return;
      async function change(action, options = {}) {
        guestLists({ action, id: list.id, ...options });
        await renderSetLists(parent, list.id, search.value);
      }
      form(editor, [['name', 'Rename set list', 'text', { max: 80, value: list.name }]],
        'Save name', values => change('rename', values));
      const removeList = button('Delete set list', () => {
        if (window.confirm('Delete the set list “' + list.name + '”?')) return change('delete');
      });
      editor.append(removeList, element('h2', '', 'Set order'));
      if (!list.songIds.length) editor.append(element('p', 'muted', 'This set list is empty.'));
      list.songIds.forEach((id, index) => {
        const song = songs.find(entry => entry.id === id);
        const entry = row(editor, (index + 1) + '. ' + (song ? song.title + ' · ' + songCredit(song) : 'Unavailable song'));
        if (song) entry.append(iconButton('icon-open', 'Open ' + song.title, () => {
          parent.closest('dialog')?.close();
          openSong(song);
        }));
        const up = button('↑', () => change('move', { songId: id, direction: -1 }));
        const down = button('↓', () => change('move', { songId: id, direction: 1 }));
        up.setAttribute('aria-label', 'Move ' + (song?.title || 'song') + ' up');
        down.setAttribute('aria-label', 'Move ' + (song?.title || 'song') + ' down');
        up.disabled = index === 0;
        down.disabled = index === list.songIds.length - 1;
        entry.append(up, down, iconButton('icon-delete', 'Remove ' + (song?.title || 'song') + ' from set list', () => change('remove', { songId: id }), 'danger-button'));
      });
      const search = element('input');
      search.type = 'search';
      search.placeholder = 'Search by song title or artist';
      search.value = searchText;
      const searchLabel = element('label', '', 'Find a song to add');
      searchLabel.append(search);
      const searchBody = element('div', 'account-form');
      searchBody.append(searchLabel);
      const matches = element('div');
      editor.append(searchBody, matches);
      function showMatches() {
        matches.replaceChildren();
        const term = normalizeSearch(search.value);
        if (!term) return;
        const found = songs.filter(song => !list.songIds.includes(song.id) &&
          (normalizeSearch(song.title).includes(term) || songArtists(song).some(name => normalizeSearch(name).includes(term))))
          .sort((left, right) => songOrder.compare(left.title, right.title));
        if (!found.length) matches.append(element('p', 'muted', 'No available songs match.'));
        for (const song of found) {
          row(matches, song.title + ' · ' + songCredit(song))
            .append(button('Add', () => change('add', { songId: song.id })));
        }
      }
      search.addEventListener('input', showMatches);
      showMatches();
    }
    selector.onchange = () => editList();
    editList(query);
  }

  async function showSongPicker() {
    if (!songPicker.hidden) {
      songPicker.hidden = true;
      songAdd.setAttribute('aria-expanded', 'false');
      return;
    }
    const songId = currentSong.id;
    const { lists } = guestLists();
    if (songId !== currentSong.id || elements.song.hidden) return;
    songPicker.replaceChildren();
    songStatus.hidden = true;
    songPicker.hidden = false;
    songAdd.setAttribute('aria-expanded', 'true');
    const requestAdd = async values => {
      try {
        const { list } = guestLists({ ...values, songId });
        if (songId !== currentSong.id || elements.song.hidden) return;
        songPicker.hidden = true;
        songAdd.setAttribute('aria-expanded', 'false');
        songStatus.textContent = 'Added to ' + list.name + '.';
      } catch (error) {
        songStatus.textContent = error.message;
      }
      songStatus.hidden = false;
    };
    for (const list of lists) {
      const added = list.songIds.includes(songId);
      const choice = button(list.name + (added ? ' · Added' : ''),
        () => requestAdd({ action: 'add', id: list.id }));
      choice.disabled = added;
      songPicker.append(choice);
    }
    form(songPicker, [setListName], 'Create set list and add song',
      values => requestAdd({ ...values, action: 'create' }));
  }

  async function openSetLists() {
    pauseScroll();
    guestStatus.textContent = '';
    guestDialog.showModal();
    try { await renderSetLists(elements['guest-setlist-editor']); }
    catch (error) { guestStatus.textContent = error.message; }
  }
  elements['guest-setlists'].onclick = openSetLists;
  elements['song-view-setlist'].onclick = openSetLists;
  songAdd.onclick = () => perform(songAdd, showSongPicker);
}
