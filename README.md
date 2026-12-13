# Guitar Songs Beta 3.2

## Set lists and appearance

On screens at least 820 pixels wide, select a list in the left pane to expand it. Select a song to open its chord sheet. Use + to name a new list. Generate Set List opens online search directly. Click any saved song title in the sidebar or list editor to open its sheet. Use Edit set list to manage songs. On smaller screens use the heart in Songbook. Saved lists use the same browser storage as V2.8. Keep the same site address and browser profile when upgrading.

Under Settings → Appearance, choose Clear or Tinted glass and adjust blur, surface opacity or edge highlights. Reduce transparency for stronger contrast. Switch Liquid Glass off for flat panels. Reset appearance restores 22px blur, 7% opacity and 24% highlights.

## Generate a set list without a key

1. Run the included server as described below for the full search. No additional packages or credentials are needed.
2. Select Generate Set List in the sidebar or open My Set List on mobile. Enter a phrase such as Tiny Desk, Eraserheads reunion or OPM love songs.
3. Open Online sources to inspect the lists. Select Source beside a song to see where it appeared. Save Set List creates an editable local copy. When there are more than 15 matches, Regenerate selects another mix.

The server searches DuckDuckGo for concert pages on setlist.fm, tries setlist.fm directly when needed, and searches public Deezer playlists. It checks up to four concert pages and five playlists, with up to 100 tracks per playlist. Static hosts including GitHub Pages use the public Deezer playlist fallback only. The fallback runs inside a sandboxed frame. Browser privacy settings or provider restrictions can prevent results.

Search requires internet access. Search phrases are sent to public providers. Catalog matching runs locally. The initial results favor songs on multiple lists, then earlier tracks. Only enabled catalog entries matching title and artist are included, so fewer than 15 may appear. Try another phrase or enable additional catalog sets. Saved lists work offline after caching. YouTube playback on individual songs is independent from set list generation.

## Local test

Extract the ZIP, open a terminal in the directory containing index.html, then run
`py serve.py` on Windows or `python3 serve.py` on macOS/Linux. Open
http://localhost:8000/ in a current Chrome, Edge, Firefox or Safari browser.
Use the same address and browser profile on later visits.

## GitHub Pages

Upload the extracted contents, including the backend directory and .nojekyll,
to the root of your repository. Under Settings → Pages select Deploy from a
branch, select the branch and /(root), then save. Open the published HTTPS URL.
The published site runs in the browser. Static hosts use country snapshots if Apple Music blocks direct cross-origin requests. Use the included Python server for live chart refreshes. To update snapshots before publishing, run these commands from the extracted folder.

```
py backend/charts/refresh.py all
py backend/default-songs/refresh.py
```

Use a country code such as ph in place of all to update just one country. Failed requests leave the last successful file intact. Upload the revised backend/charts folder and sw.js along with the site.

## Offline use

Wait for the offline preparation message to disappear before disconnecting. Reload the same URL to test it.
The first visit downloads the app and 48,052 songs. Browser storage holds
offline files, edits, and set lists for that browser and site. Clearing site
data removes them. Localhost and the published site have separate storage.
YouTube playback needs an internet connection. Microphone tuning needs
microphone permission. Large Excel exports depend on available device memory.

## Songbook browsing

Choose Settings → Top 100 → Chart country. The default is the Philippines. The 26 available charts come from Apple Music’s most-played songs by country. Artists are ordered by their first appearance on the selected Top 100 and may number fewer than 100. These are country listening charts, so international tracks can appear.

The main grid shows playable matches in enabled sets. Numbers preserve their source ranks. Full chart lists every entry for that country, including tracks outside the catalog. The displayed date is the feed’s update time in your local time zone. The app checks for changes on launch, hourly while visible and on reconnect. Use the refresh arrow to check manually. A Saved label indicates a cached chart. Each country has a separate cache. All Songs and Most Recent remain independent of these rankings.

## Mobile and practice controls

Swipe left through Songbook, Tools, Learn and Play. Swipe right to go back through those tabs. Start away from screen edges, scrollable chord strips, fretboards, sliders and form fields. The active game, tuner and metronome keep their own controls. Reduced motion follows the device setting.

In Play, tap Start Stage on any unlocked row. Completed stages can be replayed. In Learn → Browse Chords, select a numbered voicing or use the arrows. The speaker plays the displayed fingering.

Every song has a YouTube link. A saved video opens directly. Otherwise the link searches YouTube for the song title and credited artists.

See [Managing the default songs](backend/default-songs/README.md) for Set A, Set B and offline catalog updates.

## Artwork and first-run settings

Portraits in backend/artist-folder take priority in artist pages, song lists and the song toolbar. Name a file for the artist, such as Olivia Rodrigo.jpg. Run py backend/default-songs/refresh.py after changing images. The existing artwork directory supplies song-specific or artist images when the new folder has no match. Add images in `backend/artwork/` and run `py backend/default-songs/refresh.py` before deploying. Local artwork works offline. When online, the app can look for a free artist portrait on Wikipedia and Wikimedia Commons. Online portraits include source and credit in their image tooltip.

Fresh profiles use dark mode, Set B only, sustain and reverb on, and 150% instrument volume. Set B in this distribution includes 7,586 songs. Enable Set A in Settings to browse the included catalog, or populate Set B with your Set Manager. When updating an existing installation, retain your customized backend/default-songs/set-a and set-b contents and use the new refresh.py to regenerate the offline cache.

## Practice and artist exports

Tools contains the tuner and metronome. Learn contains chord and scale resources. Play offers Chord Quiz, Draw Chord and Chord Ear Training. Each game saves its own stage progress in this browser. Score 10/10 to unlock the next stage.

In Settings, choose Download Excel or Download Word, choose the song set, then search for or select an artist. Collaborations are included. In the Word index, a song title links to its sheet. Word can refresh page references when opening the file.

## Study courses

Open Learn and select a course. Expand a lesson for its explanation, playing exercise and question. A correct answer records completion in this browser. Use Open Lab to try the example on the fretboard or in a game. The Word export uses two columns for the index and song sheets.
