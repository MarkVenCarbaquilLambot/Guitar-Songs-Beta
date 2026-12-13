"""Key-free public set-list discovery. Only fetch from fixed public hosts."""
import json
import re
from concurrent.futures import ThreadPoolExecutor
from html.parser import HTMLParser
from urllib.parse import urlencode, urlsplit, parse_qs
from urllib.request import Request, urlopen
from urllib.error import URLError
from http.client import HTTPException

POOL = ThreadPoolExecutor(max_workers=8)
ERRORS = (OSError, ValueError, TypeError, KeyError, HTTPException, URLError, AttributeError)

def read(url):
    req = Request(url, headers={'User-Agent': 'GuitarSongs/3.0 (public music set list search)'})
    with urlopen(req, timeout=6) as response:
        return response.read(3000000).decode('utf-8', 'replace')

class ConcertPage(HTMLParser):
    def __init__(self, local=False):
        super().__init__()
        self.links = []
        self.songs = []
        self.local = local
        self.title = ''
        self.capture = None

    def handle_starttag(self, tag, pairs):
        attrs = dict(pairs)
        if tag == 'title':
            self.capture = 'title'
        if tag == 'meta' and attrs.get('property') == 'og:title':
            self.og = attrs.get('content', '')
        if tag != 'a':
            return
        href = attrs.get('href','')
        url = urlsplit(href)
        if url.path.rstrip('/') == '/l':
            url = urlsplit(parse_qs(url.query).get('uddg',[''])[0])
        if self.local and not url.netloc and href.startswith('setlist/'):
            url = urlsplit('https://www.setlist.fm/'+href)
        elif self.local and href.startswith('/setlist/'):
            url = urlsplit('https://www.setlist.fm'+href)
        if url.hostname in ('www.setlist.fm','setlist.fm') and re.fullmatch(r'/setlist/[\w%./-]+\.html',url.path) and '..' not in url.path:
            self.links.append('https://www.setlist.fm'+url.path)
        if 'songLabel' in attrs.get('class','').split():
            self.capture = 'song'
            self.songs.append('')

    def handle_data(self, data):
        if self.capture == 'song':
            self.songs[-1] += data
        elif self.capture == 'title':
            self.title += data

    def handle_endtag(self, tag):
        if tag in ('a','title'):
            self.capture = None

def concert(url):
    page = ConcertPage()
    page.feed(read(url))
    title = getattr(page, 'og', '') or page.title.split('|')[0].strip()
    artist = re.split(r'\s+(?:Concert )?Setlist\b', title, flags=re.I)[0].strip()
    return dict(url=url,title=title,tracks=[dict(title=t.strip(),artist=artist) for t in page.songs if t.strip()])

def discover(query):
    for local, url in [
        (False, 'https://html.duckduckgo.com/html/?'+urlencode({'q':'site:setlist.fm/setlist/ '+query+' setlist'})),
        (True, 'https://www.setlist.fm/search?'+urlencode({'query':query})),
    ]:
        page = ConcertPage(local)
        try:
            page.feed(read(url))
        except ERRORS:
            continue
        if page.links:
            return list(dict.fromkeys(page.links))[:4]
    return []

def deezer(path, **params):
    result = json.loads(read('https://api.deezer.com/'+path+'?'+urlencode(params)))
    return result['data']

def playlist(item):
    number = int(item['id'])
    rows = deezer('playlist/%d/tracks'%number,limit=100)
    return dict(title=item['title'],url='https://www.deezer.com/playlist/'+str(number),
                tracks=[dict(title=t['title'],artist=t['artist']['name']) for t in rows])

def search(query):
    jobs = [POOL.submit(discover,query),POOL.submit(deezer,'search/playlist',q=query,limit=5)]
    pending = []
    reached = False
    for job,fn in zip(jobs,(concert,playlist)):
        try:
            records = job.result()
            reached = reached or fn is playlist or bool(records)
            pending.extend(POOL.submit(fn,row) for row in records[:5])
        except ERRORS:
            continue
    sources = []
    for job in pending:
        try:
            item = job.result()
            if item['tracks']:
                sources.append(item)
        except ERRORS:
            continue
    return {'sources':sources,'available':reached and (not pending or bool(sources))}
