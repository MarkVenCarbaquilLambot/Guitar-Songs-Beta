"""Serve Guitar Songs and its public chord-page import endpoint locally."""
import json
import os
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit
from backend.chord_import import import_song

class Site(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(Path(__file__).resolve().parent), **kwargs)

    def end_headers(self):
        allowed = os.environ.get('GUITAR_SONGS_ORIGIN')
        if allowed and self.headers.get('Origin') == allowed:
            self.send_header('Access-Control-Allow-Origin', allowed)
            self.send_header('Vary', 'Origin')
        super().end_headers()

    def do_OPTIONS(self):
        self.send_response(204)
        self.send_header('Access-Control-Allow-Methods', 'POST')
        self.send_header('Access-Control-Allow-Headers', 'Content-Type')
        self.end_headers()

    def do_POST(self):
        if self.path != '/api/import-song':
            return self.send_error(404)
        origin = self.headers.get('Origin')
        if origin and origin != os.environ.get('GUITAR_SONGS_ORIGIN') and urlsplit(origin).netloc != self.headers.get('Host'):
            return self.send_error(403)
        try:
            size = int(self.headers.get('Content-Length', 0))
            if not 0 < size <= 16384:
                raise ValueError('Enter a shorter page URL.')
            song = import_song(json.loads(self.rfile.read(size))['url'])
            code = 200
        except Exception as error:
            code, song = 400, {'error': str(error)}
        data = json.dumps(song).encode()
        self.send_response(code)
        self.send_header('Content-Type', 'application/json')
        self.send_header('Content-Length', str(len(data)))
        self.end_headers()
        self.wfile.write(data)

if __name__ == '__main__':
    with ThreadingHTTPServer(('127.0.0.1', 8000), Site) as server:
        print('Open http://localhost:8000/ in your browser. Press Ctrl+C to stop.', flush=True)
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass
