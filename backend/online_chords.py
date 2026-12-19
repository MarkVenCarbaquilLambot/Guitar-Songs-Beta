"""Search public chord listings and normalize readable charts for the song editor."""
import html
import json
import re
from concurrent.futures import ThreadPoolExecutor
from html.parser import HTMLParser
from http.client import HTTPException
from urllib.error import HTTPError
from urllib.parse import urlencode, urlsplit
from urllib.request import HTTPRedirectHandler, Request, build_opener

from backend.chord_import import CHORD, LABEL, MAX_PAGE, SECTION, format_chart, normalized_key, parse_page

EXPLORER = 'https://www.guitartabsexplorer.com'
ULTIMATE = 'https://www.ultimate-guitar.com'
TABS = 'https://tabs.ultimate-guitar.com'
ALLOWED = {urlsplit(site).netloc for site in (EXPLORER, ULTIMATE, TABS)}
SOURCES = {'gte': 'GuitarTabsExplorer', 'ug': 'Ultimate Guitar'}
POOL = ThreadPoolExecutor(max_workers=4)


class ChordError(Exception):
    def __init__(self, message, status=400, blocked=False):
        super().__init__(message)
        self.status = status
        self.blocked = blocked


def public_url(url):
    target = urlsplit(url)
    if target.scheme != 'https' or target.netloc not in ALLOWED or '..' in target.path:
        raise ChordError('Unsupported chord source.')
    return target


class PublicRedirect(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        public_url(newurl)
        return super().redirect_request(req, fp, code, msg, headers, newurl)


def page_at(url):
    public_url(url)
    request = Request(url, headers={'User-Agent': 'GuitarSongs/3.4 (public chord search)',
                                    'Accept': 'text/html, application/xhtml+xml'})
    try:
        with build_opener(PublicRedirect).open(request, timeout=12) as response:
            if response.headers.get_content_type() not in ('text/html', 'application/xhtml+xml'):
                raise ChordError('The source did not return a chord page.', 502)
            body = response.read(MAX_PAGE + 1)
            if len(body) > MAX_PAGE:
                raise ChordError('The chord page is too large.', 502)
            return body.decode(response.headers.get_content_charset() or 'utf-8', errors='replace')
    except HTTPError as exc:
        message = 'The source declined this request.' if exc.code in (401, 403, 429) else 'Page unavailable.'
        raise ChordError(f'{message} HTTP {exc.code}', 502, exc.code in (401, 403, 429)) from None
    except (OSError, HTTPException, LookupError, ValueError):
        raise ChordError('The chord site could not be reached. Check your connection and retry.', 502) from None


def clean(value):
    return ' '.join(str(value or '').split())


def clean_title(value):
    title = clean(value).rstrip(' 🎬\ufe0f')
    return re.sub(r'\s*\(?ver(?:sion)?\.?\s*\d+\)?\s*$', '', title, flags=re.I).strip()


def valid_path(provider, path, artist=False):
    if not isinstance(path, str) or len(path) > 550 or '\\' in path or '..' in path:
        return False
    if provider == 'gte':
        if not artist and path.rstrip('/').endswith('-ukulele-chords'):
            return False
        pattern = r"/[\w%&.()'!+,-]+/1/" if artist else r"/[\w%&.()'!+,-]+/[\w%&.()'!+,-]+-chords/?"
    elif provider == 'ug':
        pattern = r'/artist/[\w%.-]+_\d+' if artist else r"/tab/(?:[\w%&.()'!+,-]+/)?[\w%&.()'!+,-]*\d+"
    else:
        return False
    return bool(re.fullmatch(pattern, path))


def link_info(provider, path, title, artist, key=''):
    return dict(provider=provider, path=path, title=clean_title(title), artist=clean(artist),
                key=normalized_key(key or ''), source=SOURCES[provider])


class ExplorerPage(HTMLParser):
    """Parse search tiles and paginated artist listings without loading external scripts."""
    def __init__(self, name=''):
        super().__init__()
        self.name = name
        self.songs, self.artists, self.next_pages = [], [], []
        self.capture = self.end = self.href = self.title = self.artist = ''
        self.buffer = []

    def handle_starttag(self, tag, attrs):
        info = dict(attrs)
        classes = set((info.get('class') or '').split())
        if tag == 'a':
            self.href = info.get('href') or ''
            if 'page-link' in classes:
                num = re.fullmatch(r'/[^/]+/(\d+)/chords/', self.href)
                if num:
                    self.next_pages.append(int(num[1]))
            if 'song-link-btn' in classes and valid_path('gte', self.href) and self.artist and self.title:
                self.songs.append(link_info('gte', self.href, self.title, self.artist))
        if classes.intersection({'song-card-title', 'song-list-title'}):
            self.capture = 'title'
        elif classes.intersection({'song-card-artist', 'song-list-artist'}):
            self.capture = 'artist'
        elif 'artist-name' in classes:
            self.capture = 'artist-name'
        elif 'song-name' in classes:
            self.capture = 'song-name'
        else:
            return
        self.buffer = []
        self.end = tag

    def handle_data(self, value):
        if self.capture:
            self.buffer.append(value)

    def handle_endtag(self, tag):
        if not self.capture or self.end != tag:
            return
        value = clean(''.join(self.buffer))
        if self.capture == 'title':
            self.title = value
        elif self.capture == 'artist':
            self.artist = re.sub(r'^by\s+', '', value, flags=re.I)
        elif self.capture == 'artist-name' and value and valid_path('gte', self.href, True):
            self.artists.append(link_info('gte', self.href, '', value))
        elif self.capture == 'song-name' and self.name and value and valid_path('gte', self.href):
            self.songs.append(link_info('gte', self.href, value, self.name))
        self.capture = ''


def ug_data(raw):
    for match in re.finditer(r'\bdata-content="([^"]+)"', raw):
        try:
            return json.loads(html.unescape(match[1]))['store']['page']['data']
        except (ValueError, TypeError, KeyError):
            continue
    raise ChordError('No readable listing from Ultimate Guitar.', 502)


def ug_entries(entries, artist=False):
    results = []
    for entry in entries:
        if not isinstance(entry, dict) or not entry.get('artist_name'):
            continue
        if not artist and (entry.get('type') != 'Chords' or entry.get('tab_access_type') != 'public'):
            continue
        path = urlsplit(entry.get('artist_url' if artist else 'tab_url') or '').path
        if valid_path('ug', path, artist):
            results.append(link_info('ug', path, entry.get('song_name'), entry['artist_name'], entry.get('tonality_name')))
    return results


def search_site(provider, query, artist):
    if provider == 'gte':
        listing = ExplorerPage()
        listing.feed(page_at(EXPLORER + '/search?' + urlencode({'search': query})))
        return listing.artists if artist else listing.songs
    args = {'search_type': 'band', 'value': query} if artist else {'title': query, 'page': 1, 'type': 300}
    data = ug_data(page_at(ULTIMATE + '/search.php?' + urlencode(args)))
    return ug_entries(data.get('results') or [], artist)


def search(query, artist=False):
    if not isinstance(query, str) or not 1 <= len(query.strip()) <= 160 or not query.isprintable():
        raise ChordError('Enter a song or artist name up to 160 characters.')
    jobs = {source: POOL.submit(search_site, source, query.strip(), artist) for source in SOURCES}
    results, unavailable = [], []
    for provider, job in jobs.items():
        try:
            results.extend(job.result())
        except (ChordError, ValueError, TypeError, KeyError, AttributeError):
            unavailable.append(SOURCES[provider])
    if len(unavailable) == len(jobs):
        raise ChordError('Both chord sites are unavailable. Check your connection and try again.', 503)
    # Some search forms only match titles. Use the title of the best combined match.
    if not artist and results and results[0]['provider'] == 'ug' and SOURCES['gte'] not in unavailable:
        first = results[0]
        if first['title'].casefold() != query.casefold():
            try:
                matches = search_site('gte', first['title'], False)
                results[:0] = [r for r in matches if r['artist'].casefold() == first['artist'].casefold()]
            except ChordError:
                pass
    return {'results': results, 'unavailable': unavailable}


def artist_page(provider, path, name, page):
    if not valid_path(provider, path, True) or not isinstance(name, str) or not 1 <= len(name) <= 300:
        raise ChordError('Choose an artist from the search results.')
    if type(page) is not int or not 1 <= page <= 500:
        raise ChordError('Invalid artist page number.')
    if provider == 'gte':
        listing = ExplorerPage(name)
        listing.feed(page_at(EXPLORER + path[:-2] + str(page) + '/chords/'))
        results = listing.songs
        pages = max([page, *listing.next_pages])
    else:
        args = {'filter': 'chords'}
        if page > 1:
            args['page'] = page
        data = ug_data(page_at(ULTIMATE + path + '?' + urlencode(args)))
        entries = list(data.get('other_tabs') or [])
        for album in data.get('album_tabs') or []:
            if isinstance(album, dict):
                entries.extend(album.get('tabs') or [])
        results = [r for r in ug_entries(entries) if r['artist'].casefold() == name.casefold()]
        pages = max([page, *(int(x['page']) for x in (data.get('pagination') or {}).get('pages', []) if str(x.get('page')).isdigit())])
    return {'results': results, 'more': page < pages, 'pages': pages}


def explorer_chart(raw):
    # The transcription may be divided into several pre elements around an ad.
    blocks = re.findall(r'<pre\b[^>]*\bchord-text\b[^>]*>(.*?)</pre>', raw, re.I | re.S)
    if not blocks:
        raise ChordError('This page has no public chord transcription.', 422)
    marked = '\n'.join(blocks)
    marked = re.sub(r'<br\s*/?>', '\n', marked, flags=re.I)
    marked = re.sub(r'<span\b[^>]*\bdata-chord="([^"]+)"[^>]*>.*?</span>',
                    lambda m: '[ch]' + m[1] + '[/ch]', marked, flags=re.I | re.S)
    marked = html.unescape(re.sub(r'<[^>]*>', '', marked))
    # Preserve tablature string names and remove display decorators around headings.
    marked = re.sub(r'^[ \t]*[♫♬♪🎵🎸🎼🎤🎶🎹🎧🥁️]+[ \t]*', '', marked, flags=re.M)
    marked = re.sub(r'^[ \t]*\(([^()\r\n]+)\)[ \t]*:?[ \t]*\r?$',
                    lambda m: m[1] if SECTION.fullmatch(m[1]) else m[0], marked, flags=re.M)
    marked = re.sub(r'^(\s*)\[ch\]([eEADGB])\[/ch\](?=\s*\|[-0-9])', r'\1\2', marked, flags=re.M)
    marked = re.sub(r'^(intro|chorus|outro|verse\s*\d*)\s*[:–-]+\s*(?=\[ch\])', r'[\1]\n', marked, flags=re.M | re.I)
    key = ''
    for line in marked.splitlines():
        label = LABEL.fullmatch(re.sub(r'\[/?ch\]', '', line))
        if label and 'key' in label[1].lower():
            key = normalized_key(label[2])
            break
    sheet, score = format_chart(marked)
    if not score:
        raise ChordError('The transcription contains no readable chords.', 422)
    return {'sheet': sheet, 'key': key}


def preview(provider, path):
    if not valid_path(provider, path):
        raise ChordError('Choose a public chord listing.')
    url = (EXPLORER if provider == 'gte' else TABS) + path
    raw = page_at(url)
    if provider == 'gte':
        record = explorer_chart(raw)
    else:
        data = ug_data(raw)
        if not ((data.get('tab_view') or {}).get('wiki_tab') or {}).get('content'):
            raise ChordError('No public text chart on this page.', 422)
        record = parse_page(raw)
    if not any(CHORD.fullmatch(token) for group in re.findall(r'<([^<>\n]+)>', record['sheet']) for token in group.split()):
        raise ChordError('No playable chord symbols on this page.', 422)
    return dict(record, sourceUrl=url)


def action(route, body):
    if route == 'search':
        return search(body.get('query'), body.get('kind') == 'artist')
    if route == 'artist':
        return artist_page(body.get('provider'), body.get('path'), body.get('artist'), body.get('page', 1))
    if route == 'preview':
        return preview(body.get('provider'), body.get('path'))
    raise ChordError('Unknown chord operation.', 404)
