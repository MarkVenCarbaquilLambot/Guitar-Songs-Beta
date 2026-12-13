"""Serve Guitar Songs locally with a same-origin country music charts."""
from http.client import HTTPException
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlsplit
from backend.set_search import search
import json
from backend.charts.refresh import fetch_chart


class Site(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(Path(__file__).resolve().parent), **kwargs)

    def do_GET(self):
        try:
            self.serve_route()
        except (BrokenPipeError, ConnectionResetError):
            # Navigation or a cancelled request closed the client socket.
            return

    def serve_route(self):
        url = urlsplit(self.path)
        if url.path == '/api/set-lists':
            query = parse_qs(url.query).get('q',[''])[0].strip()
            if not 1 <= len(query) <= 160:
                return self.send_error(400, 'Enter a search up to 160 characters.')
            return self.send_json(json.dumps(search(query)).encode('utf-8'))
        if url.path != '/api/top-chords':
            return super().do_GET()
        try:
            data = json.dumps(fetch_chart(parse_qs(url.query).get('country',['ph'])[0])).encode('utf-8')
        except (OSError, HTTPException, ValueError, KeyError, TypeError, AttributeError):
            return self.send_error(503, 'Chart unavailable')
        self.send_json(data)

    def send_json(self, data):
        self.send_response(200)
        self.send_header('Content-Type', 'application/json; charset=utf-8')
        self.send_header('X-Content-Type-Options', 'nosniff')
        self.send_header('Cache-Control', 'no-store')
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
