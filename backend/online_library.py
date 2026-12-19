"""Persist original online imports outside the web root. Edits remain device-local."""
import json
import os
import re
import sqlite3
import time
import unicodedata
from contextlib import contextmanager
from pathlib import Path
from .online_chords import EXPLORER, TABS, ChordError, valid_path


def db_path():
    base = os.environ.get('LOCALAPPDATA') or os.environ.get('XDG_DATA_HOME') or Path.home() / '.local' / 'share'
    return Path(base) / 'GuitarSongs' / 'online-chords.sqlite3'


@contextmanager
def database():
    path = db_path()
    path.parent.mkdir(parents=True, exist_ok=True)
    db = sqlite3.connect(path, timeout=8)
    try:
        with db:
            db.execute('CREATE TABLE IF NOT EXISTS imports (id TEXT PRIMARY KEY, identity TEXT UNIQUE, song TEXT NOT NULL)')
            yield db
    finally:
        db.close()


def all_songs():
    if not db_path().exists():
        return {'songs': []}
    with database() as db:
        return {'songs': [json.loads(row[0]) for row in db.execute('SELECT song FROM imports ORDER BY rowid')]}


def normalized(text):
    return ' '.join(unicodedata.normalize('NFC', text).casefold().split())


def checked_song(data, origin):
    if not isinstance(data, dict):
        raise ChordError('Invalid song.')
    song = {}
    for field, limit in [('title', 500), ('artist', 500), ('id', 128), ('artistId', 128), ('key', 3),
                         ('sheet', 250000), ('sourceUrl', 650)]:
        value = data.get(field, '')
        if not isinstance(value, str) or len(value) > limit or (not value.strip() and field != 'key'):
            raise ChordError('Check the ' + field + ' field.')
        song[field] = value.strip() if field != 'sheet' else value.strip('\r\n')
    if not all(re.fullmatch('[a-zA-Z0-9_-]+', song[k]) for k in ('id','artistId')):
        raise ChordError('Invalid song or artist ID.')
    if song['key'] and not re.fullmatch('[A-G][#b]?m?', song['key']):
        raise ChordError('Enter a valid key or leave it blank.')
    url = song['sourceUrl']
    if not any(url.startswith(root + '/') and valid_path(provider, url[len(root):])
               for root, provider in [(EXPLORER, 'gte'), (TABS, 'ug')]):
        raise ChordError('Unsupported chart URL.')
    credits = data.get('additionalArtists', [])
    if not isinstance(credits, list) or len(credits) > 100 or not all(isinstance(c, str) and 0 < len(c) <= 500 for c in credits):
        raise ChordError('Check the additional artists.')
    video = data.get('youtubeUrl', '')
    if not isinstance(video, str) or len(video) > 2048:
        raise ChordError('Check the video URL.')
    song.update(additionalArtists=credits, youtubeUrl=video, importOrigin=origin, importedAt=int(time.time() * 1000))
    return song


def save(body):
    rows, origin = body.get('songs'), body.get('origin')
    if origin not in ('search', 'artist') or not isinstance(rows, list) or not 1 <= len(rows) <= 20:
        raise ChordError('Invalid song selection.')
    returned, added = [], 0
    with database() as db:
        for item in rows:
            song = checked_song(item, origin)
            identity = json.dumps([normalized(song['artist']), normalized(song['title'])])
            result = db.execute('INSERT OR IGNORE INTO imports VALUES (?, ?, ?)',
                                (song['id'], identity, json.dumps(song, ensure_ascii=False)))
            if result.rowcount:
                added += 1
                returned.append(song)
            else:
                prior = db.execute('SELECT song FROM imports WHERE identity=?', (identity,)).fetchone()
                if not prior:
                    raise ChordError('A different song already uses that ID.', 409)
                returned.append(json.loads(prior[0]))
    return {'songs': returned, 'added': added}
