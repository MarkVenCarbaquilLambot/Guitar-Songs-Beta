"""Download country-specific Apple Music charts without a developer key."""
import argparse
import json
from email.utils import parsedate_to_datetime
from pathlib import Path
from urllib.error import HTTPError
from time import sleep
from urllib.request import Request, urlopen

COUNTRIES = dict(ph='Philippines',au='Australia',br='Brazil',ca='Canada',fr='France',
                 de='Germany',hk='Hong Kong', **{'in':'India'}, id='Indonesia',it='Italy',
                 jp='Japan',my='Malaysia',mx='Mexico',nz='New Zealand',ng='Nigeria',
                 sa='Saudi Arabia',sg='Singapore',za='South Africa',kr='South Korea',
                 es='Spain',tw='Taiwan',th='Thailand',ae='United Arab Emirates',
                 gb='United Kingdom',us='United States',vn='Vietnam')
FOLDER = Path(__file__).parent

def source(country):
    if country not in COUNTRIES:
        raise ValueError('Unsupported country')
    return f'https://rss.marketingtools.apple.com/api/v2/{country}/music/most-played/100/songs.json'

def normalize(feed,country):
    if feed.get('country','').lower()!=country or len(feed.get('results',[]))!=100:
        raise ValueError('Incomplete or incorrect chart')
    rows = [dict(artist_name=r['artistName'].strip(),song_name=r['name'].strip()) for r in feed['results']]
    if not all(r['artist_name'] and r['song_name'] for r in rows):
        raise ValueError('Invalid track metadata')
    return dict(country=country,source=source(country),
                retrieved=parsedate_to_datetime(feed['updated']).isoformat(),rows=rows)

def fetch_chart(country='ph'):
    req=Request(source(country),headers={'Accept':'application/json','User-Agent':'GuitarSongs/3.2'})
    for attempt in range(2):
        try:
            with urlopen(req,timeout=10) as response:
                return normalize(json.loads(response.read(2000000))['feed'],country)
        except HTTPError as err:
            if attempt or err.code not in (502,503,504) or err.headers.get('Retry-After'):
                raise
        except TimeoutError:
            if attempt:
                raise
        sleep(1)


def save(chart):
    dest=FOLDER/(chart['country']+'.json')
    tmp=dest.with_suffix('.tmp')
    tmp.write_text(json.dumps(chart,ensure_ascii=False),encoding='utf-8')
    tmp.replace(dest)

if __name__=='__main__':
    parser=argparse.ArgumentParser()
    parser.add_argument('country',choices=[*COUNTRIES,'all'],default='ph',nargs='?')
    choice=parser.parse_args().country
    failed=False
    for code in COUNTRIES if choice=='all' else [choice]:
        try:
            save(fetch_chart(code))
            print('Saved',COUNTRIES[code])
        except (ValueError, OSError, KeyError, TypeError, AttributeError) as exc:
            failed=True
            print('Could not refresh',code,exc)
    raise SystemExit(int(failed))
