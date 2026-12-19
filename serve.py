"""Serve Guitar Songs locally with local chart, set list and song audio services."""
from http.client import HTTPException
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlsplit
from backend.set_search import search
from backend.audio import AudioError, request_audio
from backend import online_chords, online_library
import sqlite3
import json
from backend.charts.refresh import fetch_chart


class Site(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(Path(__file__).resolve().parent), **kwargs)

    def do_POST(self):
        try:
            self.app_route()
        except (BrokenPipeError, ConnectionResetError):
            return

    def app_route(self):
        chords = self.path.startswith('/api/chords/')
        if not chords and self.path not in ('/api/audio/search', '/api/audio/mp3'):
            return self.send_error(404)
        host = self.headers.get('Host', '').lower()
        port = self.server.server_port
        if (host not in (f'localhost:{port}', f'127.0.0.1:{port}') or
                self.headers.get('Origin') != 'http://' + host or
                self.headers.get('X-Songbook') != ('chords' if chords else 'audio') or
                self.headers.get_content_type() != 'application/json'):
            return self.send_error(403)
        try:
            size = int(self.headers.get('Content-Length', '0'))
            if not 0 < size <= (8000000 if self.path == '/api/chords/save' else 4096):
                raise ValueError()
            body = json.loads(self.rfile.read(size))
        except (ValueError, RecursionError):
            return self.send_error(400)
        if chords:
            route = self.path.split('/')[-1]
            try:
                if not isinstance(body, dict):
                    raise online_chords.ChordError('Invalid request.')
                if route == 'catalog':
                    result = online_library.all_songs()
                elif route == 'save':
                    result = online_library.save(body)
                else:
                    result = online_chords.action(route, body)
                return self.send_json(json.dumps(result, ensure_ascii=False).encode())
            except online_chords.ChordError as error:
                return self.send_json(json.dumps({'error': str(error), 'blocked': error.blocked}).encode(), error.status)
            except (OSError, sqlite3.Error):
                return self.send_json(b'{"error":"Cannot open the online song library. Check disk space and permissions."}', 500)
            except (ValueError, TypeError, KeyError, AttributeError):
                return self.send_json(b'{"error":"This listing could not be read. Try another result."}', 422)
        try:
            result = request_audio(self.path, body)
        except AudioError as error:
            return self.send_json(json.dumps({'error': str(error)}).encode(), error.status)
        except OSError:
            return self.send_json(b'{"error":"Check temporary disk space and audio tools."}', 500)
        if isinstance(result, dict):
            return self.send_json(json.dumps(result).encode())
        self.send_response(200)
        self.send_header('Content-Type', 'audio/mpeg')
        self.send_header('Content-Length', str(len(result)))
        self.send_header('Cache-Control', 'no-store')
        self.send_header('X-Content-Type-Options', 'nosniff')
        self.end_headers()
        self.wfile.write(result)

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

    def send_json(self, data, status=200):
        self.send_response(status)
        self.send_header('Content-Type', 'application/json; charset=utf-8')
        self.send_header('X-Content-Type-Options', 'nosniff')
        self.send_header('Cache-Control', 'no-store')
        self.send_header('Content-Length', str(len(data)))
        self.end_headers()
        self.wfile.write(data)


if __name__ == '__main__':
    with ThreadingHTTPServer(('127.0.0.1', 8000), Site) as server:
        print('Open http://localhost:8000/ in your browser. Press Ctrl+C to stop.', flush=True)
        import sys
        if '--open' in sys.argv:
            import webbrowser
            webbrowser.open('http://localhost:8000/')
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass
