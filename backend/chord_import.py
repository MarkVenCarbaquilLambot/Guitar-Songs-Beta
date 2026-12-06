import http.client
from html.parser import HTMLParser
import re
import ipaddress
import json
import socket
import ssl
from urllib.parse import urljoin, urlsplit
MAX_PAGE = 8_000_000
TLS = ssl.create_default_context()


def fetch_page(url):
    for _ in range(5):
        target = urlsplit(url)
        if (target.scheme not in ('http', 'https') or not target.hostname
                or target.username is not None or target.password is not None):
            raise ValueError('Enter a public HTTP or HTTPS page URL.')
        host = target.hostname.encode('idna').decode('ascii')
        port = 443 if target.scheme == 'https' else 80
        if target.port not in (None, port):
            raise ValueError('The page must use the standard HTTP or HTTPS port.')
        addresses = socket.getaddrinfo(host, port, type=socket.SOCK_STREAM, proto=socket.IPPROTO_TCP)
        if not addresses or any(not ipaddress.ip_address(item[4][0]).is_global for item in addresses):
            raise ValueError('The link must point to a public website.')

        # Connect to the checked address and validate TLS against the original hostname.
        address = next((item[4][0] for item in addresses if item[0] == socket.AF_INET), addresses[0][4][0])
        connection = http.client.HTTPConnection(host, port, timeout=8)

        def connect():
            sock = socket.create_connection((address, port), timeout=8)
            if target.scheme == 'https':
                try:
                    return TLS.wrap_socket(sock, server_hostname=host)
                except Exception:
                    sock.close()
                    raise
            return sock

        connection.connect = lambda: setattr(connection, 'sock', connect())
        path = target.path or '/'
        if target.query:
            path += '?' + target.query
        try:
            connection.request('GET', path, headers={
                'User-Agent': 'Songbook Formatter/2.0',
                'Accept': 'text/html, application/xhtml+xml, text/plain',
            })
            response = connection.getresponse()
            if response.status in (301, 302, 303, 307, 308):
                location = response.getheader('Location')
                if not location:
                    raise ValueError('The site returned an incomplete redirect.')
                url = urljoin(url, location)
                continue
            if response.status != 200:
                raise ValueError(f'The site returned HTTP {response.status}. Enter the song manually or try another public chord page.')
            if response.headers.get_content_type() not in ('text/html', 'application/xhtml+xml', 'text/plain'):
                raise ValueError('The link did not return an HTML or plain-text page.')
            data = response.read(MAX_PAGE + 1)
            if len(data) > MAX_PAGE:
                raise ValueError('The page exceeds the 8 MB import limit.')
            encoding = response.headers.get_content_charset() or 'utf-8-sig'
            try:
                return data.decode(encoding, errors='replace')
            except LookupError:
                return data.decode('utf-8-sig', errors='replace')
        finally:
            connection.close()
    raise ValueError('The website redirected too many times.')


CHORD = re.compile(r'[A-G][#b]?(?:maj|min|M|m|dim|aug|sus|add|dom|Δ|°|ø|\+|-|[#b]?\d+|\([#b]?\d+\))*(?:/[A-G][#b]?)?')
SECTION = re.compile(r'\[?(intro|verse|pre[- ]chorus|chorus|bridge|interlude|instrumental|solo|outro|refrain|hook)(\s+\d+)?\]?:?', re.I)
LABEL = re.compile(r'^\s*(song title|title|artist|original key|key of the song|key)\s*:\s*(.+?)\s*$', re.I)


def normalized_key(value):
    match = re.fullmatch(r'([a-g])([#b]?)(?:\s*(major|minor|maj|min|m))?', value.replace('♯', '#').replace('♭', 'b').strip(), re.I)
    if not match:
        return ''
    quality = match[3] or ''
    return match[1].upper() + match[2] + ('m' if quality.lower() in ('m', 'minor', 'min') and quality != 'M' else '')


def group_chord_line(line):
    """Group a standalone sequence of bracketed chords, preserving its indent."""
    if not re.fullmatch(r'\s*(?:<[^<>]+>\s*)+', line):
        return line
    chords = [ch for group in re.findall(r'<([^<>]+)>', line) for ch in group.split()]
    if len(chords) < 2 or not all(CHORD.fullmatch(ch.replace('♯', '#').replace('♭', 'b')) for ch in chords):
        return line
    return line[:len(line) - len(line.lstrip())] + '<' + '    '.join(chords) + '>'


def format_chart(text):
    lines = text.replace('\xa0', ' ').replace('\r\n', '\n').replace('\r', '\n').expandtabs(4)
    lines = re.sub(r'\[/?tab\]', '', lines, flags=re.I)

    out, pending, score = [], [], 0
    for line in lines.split('\n'):
        if LABEL.fullmatch(line):
            continue
        # Explicit angle-bracket rows already specify a standalone progression.
        tagged_row = bool(re.fullmatch(r'\s*(?:<[^<>]+>\s*)+', line))
        line = re.sub(r'\[ch\](.*?)\[/ch\]', r'<\1>', line, flags=re.I)
        line = re.sub(r'\[([^\[\]]+)\]', lambda m: '<'+m[1]+'>' if CHORD.fullmatch(m[1]) else m[0], line)
        # For chord-only rows the brackets are markup, not display columns.
        bare = re.sub(r'<([^<>]+)>', r'\1', line)
        tokens = list(re.finditer(r'[^\s|]+', bare))
        row = bool(tokens) and all(CHORD.fullmatch(t[0]) for t in tokens)
        heading = SECTION.fullmatch(line.strip())
        if pending and (tagged_row or row or not line.strip() or heading or line.strip().startswith('{')):
            out.append(' '.join('<'+ch+'>' for _, ch in pending))
            pending = []
        if tagged_row:
            out.append(line.rstrip())
            score += int(row)
        elif row:
            pending = [(t.start(), t[0]) for t in tokens]
            score += 1
        elif heading:
            out.append('{'+heading[1].title()+(heading[2] or '')+'}')
        else:
            for column, ch in reversed(pending):
                at = min(column, len(line.rstrip()))
                while at < len(line) and line[at].isspace():
                    at += 1
                line = line[:at]+'<'+ch+'>'+line[at:]
            pending = []
            if re.search(r'<[A-G][^<>\n]*>', line):
                score += 1
            out.append(line.rstrip())
    if pending:
        out.append(' '.join('<'+ch+'>' for _, ch in pending))
    return '\n'.join(group_chord_line(line) for line in out).strip(), score


class Page(HTMLParser):
    void = set('area base br col embed hr img input link meta param source track wbr'.split())
    blocks = set('article main p div li tr h1 h2 h3 pre section'.split())

    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.stack, self.candidates, self.visible = [], [], []
        self.info = {}

    def field(self, key, value):
        if isinstance(value, str) and value.strip():
            self.info.setdefault(key, ' '.join(value.split()))

    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        if any(entry[1] == 'skip' for entry in self.stack):
            kind = 'skip'
        elif tag == 'script' and a.get('type') == 'application/ld+json':
            kind = 'structured'
        elif tag in ('script', 'style', 'nav', 'footer', 'noscript', 'iframe') or 'hidden' in a:
            kind = 'skip'
        else:
            kind = ''
            for attr, key in [('data-song-title','title'), ('data-artist','artist'), ('data-key','key')]:
                self.field(key, a.get(attr))
            if a.get('data-content'):
                try:
                    page = json.loads(a['data-content'])['store']['page']['data']
                    tab, view = page['tab'], page['tab_view']
                    self.field('title', tab.get('song_name'))
                    self.field('artist', tab.get('artist_name'))
                    self.field('key', tab.get('tonality_name') or (view.get('meta') or {}).get('tonality'))
                    self.candidates.append((100, view['wiki_tab']['content']))
                except (ValueError, KeyError, TypeError, AttributeError):
                    pass
            if tag == 'meta':
                key = {'og:title':'heading','song-title':'title','music:musician:name':'artist','music:artist':'artist','artist':'artist','key':'key'}.get(a.get('property') or a.get('name'))
                if key:
                    self.field(key, a.get('content'))
            if 'data-chord-sheet' in a or re.search(r'chord-sheet|chordpro', (a.get('class') or '')+' '+(a.get('id') or '')):
                kind = 'chart'
            elif tag in ('pre','main','article','title','h1'):
                kind = tag
            if tag in self.blocks or tag == 'br':
                self.handle_data('\n')
        if tag not in self.void:
            self.stack.append((tag, kind, []))

    def handle_data(self, data):
        if self.stack and self.stack[-1][1] == 'structured':
            self.stack[-1][2].append(data)
        elif not any(entry[1] == 'skip' for entry in self.stack):
            self.visible.append(data)
            for _, kind, chunks in self.stack:
                if kind:
                    chunks.append(data)

    def handle_endtag(self, tag):
        pos = next((i for i in range(len(self.stack)-1,-1,-1) if self.stack[i][0] == tag), None)
        if pos is None:
            return
        while len(self.stack) > pos:
            _, kind, chunks = self.stack.pop()
            text = ''.join(chunks)
            if kind == 'structured':
                try:
                    self.structured(json.loads(text))
                except ValueError:
                    pass
            elif kind in ('pre','chart','article','main'):
                self.candidates.append(({'pre':30,'chart':40,'article':10,'main':5}[kind], text))
            elif kind in ('title','h1'):
                self.field(kind+'Heading', text)
        if tag in self.blocks:
            self.handle_data('\n')

    def structured(self, data):
        items = data if isinstance(data, list) else [data]
        for item in items:
            if not isinstance(item, dict):
                continue
            if isinstance(item.get('@graph'), list):
                self.structured(item['@graph'])
            if re.search(r'Music(?:Recording|Composition)', str(item.get('@type',''))):
                self.field('title', item.get('name'))
                artist = item.get('byArtist') or item.get('performer')
                artists = artist if isinstance(artist,list) else [artist]
                self.field('artist', ', '.join(n for a in artists if isinstance(n := (a.get('name') if isinstance(a,dict) else a),str)))
                self.field('key', item.get('musicalKey'))


def import_song(url):
    return parse_page(fetch_page(url.strip()))


def parse_page(html):
    page = Page()
    if re.search(r'<(?:!doctype|html|head|body|pre|div|main|article|script|h1|meta)\b', html, re.I):
        page.feed(html)
        page.close()
        while page.stack:
            page.handle_endtag(page.stack[-1][0])
        visible = ''.join(page.visible)
    else:
        visible = html
    for line in visible.splitlines():
        label = LABEL.fullmatch(line)
        if label:
            name = label[1].lower()
            page.field('key' if 'key' in name else 'artist' if name == 'artist' else 'title', label[2])
    heading = next((page.info[k] for k in ('h1Heading','heading','titleHeading') if k in page.info), '')
    named = re.match(r'(.+?)\s+(?:chords?|tabs?)\s+by\s+(.+?)(?:\s*[@|–—].*)?$',heading,re.I)
    if named:
        page.field('title', named[1])
        page.field('artist', named[2])
    else:
        page.field('title', re.sub(r'\s+(?:chords?|tabs?)$', '', heading.split('|')[0].strip(), flags=re.I))
    if not page.candidates:
        page.candidates.append((0, visible))
    charts = []
    for priority, raw in page.candidates:
        if isinstance(raw,str):
            sheet, score = format_chart(raw)
            if score:
                charts.append((priority, score, sheet))
    if not charts:
        raise ValueError('No readable chord sheet found. Try another page or enter the song manually.')
    return dict(title=page.info.get('title',''), artist=page.info.get('artist',''),
                key=normalized_key(page.info.get('key','')), sheet=max(charts)[2])
