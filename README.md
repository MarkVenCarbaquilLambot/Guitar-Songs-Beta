# Guitar Songs Beta 2.4

## Local test

Extract the ZIP, open a terminal in the directory containing index.html, then run
`py serve.py` on Windows or `python3 serve.py` on macOS/Linux. Open
http://localhost:8000/ in a current Chrome, Edge, Firefox or Safari browser.
Use the same address and browser profile on later visits.

## GitHub Pages

Upload the extracted contents, including the backend directory and .nojekyll,
to the root of your repository. Under Settings → Pages select Deploy from a
branch, select the branch and /(root), then save. Open the published HTTPS URL.
The published site runs in the browser. The live chart on static hosting depends on Ultimate Guitar allowing cross-origin requests.

To include real Top 100 rankings on GitHub Pages, run the following from the extracted project before publishing. Refresh again whenever you want a newer snapshot. A failed fetch preserves the previous file.

```
py backend/charts/refresh.py
py backend/default-songs/refresh.py
```

Upload the generated backend/charts/top-chords.json and sw.js with the site. The local server can also retrieve the chart directly.

## Offline use

Wait for the offline preparation message to disappear before disconnecting. Reload the same URL to test it.
The first visit downloads the app and 48,052 songs. Browser storage holds
offline files, edits, and set lists for that browser and site. Clearing site
data removes them. Localhost and the published site have separate storage.
YouTube playback needs an internet connection. Microphone tuning needs
microphone permission. Large Excel exports depend on available device memory.

## Songbook browsing

Songs and Artists match the daily Ultimate Guitar chords chart against the enabled catalog sets. Artists follow their first appearance on the chart. The local Python server retrieves the chart for the browser. Top 100, All and Most Recent are separate tabs. The last successfully retrieved chart is saved for offline use. If there is no saved chart, All Songs and All Artists still work. Search covers the enabled catalog. Most Recent reflects songs opened in this browser. Select an artist in the catalog or on a song to see their songs, including collaborations.

Every song has a YouTube link. A saved video opens directly. Otherwise the link searches YouTube for the song title and credited artists.

See [Managing the default songs](backend/default-songs/README.md) for Set A, Set B and offline catalog updates.

## Artwork and first-run settings

Portraits in backend/artist-folder take priority in artist pages, song lists and the song toolbar. Name a file for the artist, such as Olivia Rodrigo.jpg. Run py backend/default-songs/refresh.py after changing images. The existing artwork directory supplies song-specific or artist images when the new folder has no match. Add images in `backend/artwork/` and run `py backend/default-songs/refresh.py` before deploying. Local artwork works offline. When online, the app can look for a free artist portrait on Wikipedia and Wikimedia Commons. Online portraits include source and credit in their image tooltip.

Fresh profiles use dark mode, Set B only, sustain and reverb on, and 150% instrument volume. Set B in this distribution includes 2,933 songs. Enable Set A in Settings to browse the included catalog, or populate Set B with your Set Manager. When updating an existing installation, retain your customized backend/default-songs/set-a and set-b contents and use the new refresh.py to regenerate the offline cache.

## Practice and artist exports

Tools contains the tuner and metronome. Learn contains chord and scale resources. Play offers Chord Quiz, Draw Chord and Chord Ear Training. Each game saves its own stage progress in this browser. Score 10/10 to unlock the next stage.

In Settings, choose Download Excel or Download Word, choose the song set, then search for or select an artist. Collaborations are included. In the Word index, a song title links to its sheet. Word can refresh page references when opening the file.

## Study courses

Open Learn and select a course. Expand a lesson for its explanation, playing exercise and question. A correct answer records completion in this browser. Use Open Lab to try the example on the fretboard or in a game. The Word export uses two columns for the index and song sheets.
