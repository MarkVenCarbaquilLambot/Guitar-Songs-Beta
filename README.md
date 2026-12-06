# Guitar Songs Beta V2.3

## Local test

Extract the ZIP, open a terminal in the directory containing index.html, then run
`py serve.py` on Windows or `python3 serve.py` on macOS/Linux. Open
http://localhost:8000/ in a current Chrome, Edge, Firefox or Safari browser.
Use the same address and browser profile on later visits.

## GitHub Pages

Upload the extracted contents, including the backend directory and .nojekyll,
to the root of your repository. Under Settings → Pages select Deploy from a
branch, select the branch and /(root), then save. Open the published HTTPS URL.
The published site runs in the browser. Direct link imports depend on the source website allowing browser requests.

## Offline use

Wait for **Ready offline** before disconnecting. Reload the same URL to test it.
The first visit downloads the app and 48,052 songs. Browser storage holds
offline files, edits, and set lists for that browser and site. Clearing site
data removes them. Localhost and the published site have separate storage.
YouTube playback needs an internet connection. Microphone tuning needs
microphone permission. Large Excel exports depend on available device memory.

## Chord page imports

In Settings → Add song, expand **Import from a link or Excel URL list**. Paste a public chord page URL to fill the title, artist, original key and formatted chart. Review missing fields before saving. For bulk import, choose an .xlsx file with a **URL** column. Optional **Artist**, **Song Title** and **Original Key** columns supply missing metadata. Review the counts of new and matching songs before saving. The bulk importer skips unreadable rows and identifies them in the preview.

The included Python server can read public sites that block direct cross-origin browser requests. Static hosting such as GitHub Pages can read CORS-enabled chord sites directly. To use the same server-side importer from a published site, host the Python service behind HTTPS, set the environment variable `GUITAR_SONGS_ORIGIN` to your site's exact origin (such as `https://username.github.io`), and put the HTTPS URL of its `/api/import-song` endpoint in the `song-import-endpoint` meta tag in index.html. Restrict access and rate-limit the endpoint at your hosting proxy when exposing it publicly. Sites that require login or build their chart only after JavaScript runs may require manual entry.

See [Managing the default songs](backend/default-songs/README.md) for Set A, Set B and offline catalog updates.

## Artwork and first-run settings

Tiles and the song toolbar automatically match local artwork by artist and song title, then by artist alone. Add images in `backend/artwork/` and run `py backend/default-songs/refresh.py` before deploying. Local artwork works offline. When online, the app can look for a free artist portrait on Wikipedia and Wikimedia Commons. An image credit appears on the song page when a portrait loads.

Fresh profiles use dark mode, Set B only, sustain and reverb on, and 150% instrument volume. Set B in this distribution is empty. Enable Set A in Settings to browse the included catalog, or populate Set B with your Set Manager. When updating an existing installation, retain your customized backend/default-songs/set-a and set-b contents and use the new refresh.py to regenerate the offline cache.
