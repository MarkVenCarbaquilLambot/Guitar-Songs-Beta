"""Refresh the set manifests and service worker after changing default songs."""
from pathlib import Path
import gzip
import hashlib
import json
import re

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
files = [p.name for p in ROOT.iterdir() if p.suffix in {'.js', '.html', '.css', '.svg', '.json', '.webp'} and p.name != 'sw.js']
ids = set()
for folder in (HERE / 'set-a', HERE / 'set-b'):
    parts = sorted(folder.glob('*.gz'))
    count = 0
    for part in parts:
        with gzip.open(part, 'rt', encoding='utf-8') as stream:
            records = json.load(stream)
        for song in records:
            if song['id'] in ids:
                raise ValueError('Duplicate ID in ' + part.name + ': ' + song['id'])
            ids.add(song['id'])
        count += len(records)
    books = sorted(p for p in folder.iterdir() if p.suffix.lower() == '.xlsx' and not p.name.startswith('~$'))
    manifest = folder / 'manifest.json'
    manifest.write_text(json.dumps(dict(count=count, parts=[p.name for p in parts],
                                       workbooks=[p.name for p in books]), indent=2) + '\n', encoding='utf-8')
    files.extend(p.relative_to(ROOT).as_posix() for p in [manifest, *parts, *books])
for folder_name in ('artwork', 'artist-folder'):
    art = ROOT / 'backend' / folder_name
    assets = sorted(p for p in art.iterdir() if p.is_file() and p.suffix.lower() in {'.jpg','.jpeg','.png','.webp'})
    index = art / 'index.json'
    index.write_text(json.dumps([p.name for p in assets], ensure_ascii=False), encoding='utf-8')
    files.extend(p.relative_to(ROOT).as_posix() for p in [index, *assets])
snapshot = ROOT / 'backend/charts/top-chords.json'
if snapshot.exists():
    files.append(snapshot.relative_to(ROOT).as_posix())
digest = hashlib.sha256()
for name in sorted(files):
    digest.update(name.encode())
    digest.update(hashlib.sha256((ROOT / name).read_bytes()).digest())
worker = ROOT / 'sw.js'
source = worker.read_text(encoding='utf-8')
source = re.sub(r'^const cacheName = .*?;$', "const cacheName = prefix + '" + digest.hexdigest()[:24] + "';", source, flags=re.M)
source = re.sub(r'^const files = .*?;$', lambda _: 'const files = ' + json.dumps(sorted(files)) + ';', source, flags=re.M)
worker.write_text(source, encoding='utf-8')
print('Updated Set A, Set B and sw.js.')
