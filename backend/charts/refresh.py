"""Save Ultimate Guitar's daily chord chart for browsers on static hosting."""
import json
from datetime import datetime, timezone
from html.parser import HTMLParser
from pathlib import Path
from urllib.request import Request, urlopen

SOURCE = 'https://www.ultimate-guitar.com/top/tabs?order=hitsdailygroup_desc&type=chords'
SNAPSHOT = Path(__file__).with_name('top-chords.json')


class ChartPage(HTMLParser):
    def __init__(self):
        super().__init__()
        self.rows = []

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if 'js-store' not in attrs.get('class', '').split() or 'data-content' not in attrs:
            return
        data = json.loads(attrs['data-content']).get('store', {}).get('page', {}).get('data', {})
        while isinstance(data, dict):
            data = next((data[k] for k in ('tabs', 'data', 'top_tabs') if k in data), [])
        for row in data if isinstance(data, list) else []:
            if isinstance(row, dict):
                row = row.get('tab', row)
            if isinstance(row, dict) and all(isinstance(row.get(k), str) and row[k].strip() for k in ('artist_name', 'song_name')):
                self.rows.append({k: row[k].strip() for k in ('artist_name', 'song_name')})


def fetch_chart():
    req = Request(SOURCE, headers={'User-Agent': 'GuitarSongs/1.0', 'Accept': 'text/html'})
    with urlopen(req, timeout=6) as response:
        raw = response.read(4_000_001)
    if len(raw) > 4_000_000:
        raise ValueError('Unexpected chart size.')
    page = ChartPage()
    page.feed(raw.decode('utf-8'))
    if not page.rows:
        raise ValueError('The source did not return ranked songs.')
    return dict(source=SOURCE, retrieved=datetime.now(timezone.utc).isoformat(), rows=page.rows[:100])


if __name__ == '__main__':
    try:
        chart = fetch_chart()
    except (ValueError, OSError) as err:
        raise SystemExit(f'Chart refresh failed: {err}')
    staged = SNAPSHOT.with_suffix('.tmp')
    staged.write_text(json.dumps(chart, ensure_ascii=False), encoding='utf-8')
    staged.replace(SNAPSHOT)
    print(f'Saved {len(chart["rows"])} ranked songs.')
