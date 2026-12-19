"""On-demand YouTube search and conversion for the loopback songbook server."""
import importlib.util
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys
import tempfile
import threading


VIDEO_ID = re.compile(r'[A-Za-z0-9_-]{11}')
MAX_BYTES = 96 * 1024 * 1024
_workers = threading.BoundedSemaphore(2)


class AudioError(Exception):
    def __init__(self, message, status=502):
        self.status = status
        super().__init__(message)


def encoder():
    binary = shutil.which('ffmpeg')
    if binary:
        return binary
    try:
        from imageio_ffmpeg import get_ffmpeg_exe
        return get_ffmpeg_exe()
    except (ImportError, RuntimeError, OSError):
        return None


def execute(command, timeout, failure):
    try:
        env = os.environ.copy()
        # A pip-installed Deno may live beside the virtual environment's Python.
        env['PATH'] = str(Path(sys.executable).parent) + os.pathsep + env.get('PATH', '')
        proc = subprocess.run(command, stdin=subprocess.DEVNULL, capture_output=True,
                              timeout=timeout, env=env, check=False)
    except subprocess.TimeoutExpired:
        raise AudioError('The request timed out. Check your connection and retry.', 504) from None
    except OSError:
        raise AudioError('Audio tools unavailable. Run the audio setup again.', 503) from None
    if proc.returncode:
        msg = proc.stderr.decode('utf-8', 'replace').lower()
        if any(term in msg for term in ('network is unreachable', 'getaddrinfo', 'name resolution', 'unable to resolve')):
            raise AudioError('Cannot reach YouTube. Check your connection and retry.')
        if any(term in msg for term in ('sign in', 'private video', 'age-restricted', 'restricted video', 'not available in your country')):
            raise AudioError('YouTube restricted this video or request. Choose another source or import audio.')
        if 'http error 403' in msg or 'this video is unavailable' in msg:
            raise AudioError('YouTube denied this request. Try a different recording or choose a local file.')
        if 'certificate_verify_failed' in msg or 'certificate verify failed' in msg:
            raise AudioError('Could not verify the YouTube connection. Check the device clock and trusted certificates.')
        raise AudioError(failure)
    return proc.stdout


def youtube(options, target, timeout, failure):
    if importlib.util.find_spec('yt_dlp') is None:
        raise AudioError('Run Start-Guitar-Songs.bat or install the audio requirements, then restart the server.', 503)
    command = [sys.executable, '-m', 'yt_dlp', '--ignore-config', '--no-plugin-dirs',
               '--no-progress', '--no-warnings', '--encoding', 'utf-8',
               '--compat-options', 'no-certifi',  # Verify HTTPS against the OS trust store.
               '--socket-timeout', '12', '--retries', '1', '--extractor-retries', '1']
    return execute([*command, *options, '--', target], timeout, failure)


def search_videos(query):
    if not isinstance(query, str) or not 1 <= len(query.strip()) <= 200 or not query.isprintable():
        raise AudioError('Enter a song or artist name up to 200 characters.', 400)
    result = youtube(['--flat-playlist', '--dump-single-json', '--playlist-end', '8'],
                     'ytsearch8:' + query.strip(), 40, 'YouTube search unavailable. Retry or paste a video link.')
    try:
        found = json.loads(result)
        entries = found.get('entries') or []
    except (ValueError, AttributeError):
        raise AudioError('Unexpected YouTube search response. Try a video link.') from None
    videos = {}
    for item in entries:
        if not isinstance(item, dict):
            continue
        key = str(item.get('id', ''))
        if not VIDEO_ID.fullmatch(key) or item.get('live_status') in ('is_live', 'is_upcoming'):
            continue
        length = item.get('duration')
        videos[key] = dict(id=key, title=str(item.get('title') or 'YouTube video')[:250],
                           channel=str(item.get('channel') or item.get('uploader') or 'YouTube')[:130],
                           seconds=int(length) if isinstance(length, (int, float)) and 0 < length < 864000 else 0)
    return {'videos': list(videos.values())[:8], 'encoder': bool(encoder())}


def make_mp3(video_id):
    if not isinstance(video_id, str) or not VIDEO_ID.fullmatch(video_id):
        raise AudioError('Choose a valid YouTube video.', 400)
    ffmpeg = encoder()
    if not ffmpeg:
        raise AudioError('MP3 encoder missing. Install the audio requirements and restart.', 503)
    # Only fixed YouTube watch URLs and local, generated filenames reach either tool.
    with tempfile.TemporaryDirectory(prefix='gs-audio-') as folder:
        source = Path(folder) / 'recording.media'
        output = Path(folder) / 'recording.mp3'
        youtube(['--no-playlist', '--max-filesize', str(MAX_BYTES),
                 '--match-filter', '!is_live & duration <= 1800', '--abort-on-unavailable-fragments',
                 '--format', 'bestaudio[audio_channels<=?2]/bestaudio/best', '--fixup', 'never', '-o', str(source)],
                'https://www.youtube.com/watch?v=' + video_id, 180,
                'Could not retrieve the audio. Try another video or update the audio tools.')
        if not source.is_file() or not 0 < source.stat().st_size <= MAX_BYTES:
            raise AudioError('Choose a recorded video up to 30 minutes and 96 MB.')
        execute([ffmpeg, '-nostdin', '-v', 'error', '-protocol_whitelist', 'file',
                 '-i', str(source), '-t', '1800', '-map', '0:a:0', '-vn', '-map_metadata', '-1',
                 '-ac', '2', '-codec:a', 'libmp3lame', '-b:a', '192k', str(output)],
                120, 'The source could not be converted to MP3. Choose another recording.')
        if not output.is_file() or not 0 < output.stat().st_size <= MAX_BYTES:
            raise AudioError('No playable audio was returned.')
        return output.read_bytes()


def request_audio(route, payload):
    if not isinstance(payload, dict):
        raise AudioError('Invalid audio request.', 400)
    if not _workers.acquire(blocking=False):
        raise AudioError('Other audio requests are running. Please retry shortly.', 429)
    try:
        if route == '/api/audio/search':
            return search_videos(payload.get('query'))
        if route == '/api/audio/mp3':
            return make_mp3(payload.get('id'))
        raise AudioError('Unknown audio request.', 404)
    finally:
        _workers.release()
