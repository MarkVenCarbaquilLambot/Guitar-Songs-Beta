# Guitar Songs Beta 3.4.2

## Update an existing GitHub Pages site

1. Extract the update ZIP. Open the folder in your repository that already contains the app’s `index.html`. Upload the extracted files there, preserving the `backend/online-index/` folder. Merge folders and replace the matching files. Leave your default songs, artwork and downloads in place. Keep `.nojekyll` in the publishing root.
2. Commit all changes together, including `sw.js`. Wait for the Pages deployment to finish. Visit the same site address online and let the offline copy update. If the previous version still appears, close the app tabs and reopen the page or use **Ctrl+F5**. Avoid clearing site data because it contains your songs and set lists.
3. Check for **3.4.2** in the browser tab title. Open a song and tap **Download MP3**. The new **Download MP3 for local play** field appears above the YouTube controls. Follow [Recordings and offline playback](#recordings-and-offline-playback) below.

The 3.4.2 update ZIP is for an existing 3.4.1 installation. The full ZIP also includes the older 3.4.1 chord search update and the default song catalog.

For a fresh repository use the complete ZIP and follow [GitHub Pages](#github-pages) below. The Windows steps are only for running the separate desktop version.

## Start on Windows

1. Extract the whole ZIP. Keep the backend folder beside index.html. Close any older copy of the local server.
2. With a current 64-bit Python 3 installed, double-click **Start-Guitar-Songs.bat**. On the first run it uses the internet to install the optional YouTube and MP3 tools in a separate environment under `%LOCALAPPDATA%\GuitarSongs\audio-v1`. Subsequent launches reuse it.
3. Leave the terminal open and use [localhost:8000](http://localhost:8000/). Use the same URL and browser profile to retain your edits, settings, set lists and recordings. If an older version appears, reload once after the offline update completes.
4. Open a song. On narrower screens, **•••** reveals editing, printing, lyrics, set lists, YouTube and search. Select **Chords in this song** for the diagram strip.

To run without installing the audio tools, open a terminal in the extracted folder and run `py serve.py`. File import, on-device playback, zoom and both auto-scroll modes work without the extra packages. If the launcher cannot install the tools, it still starts the songbook when the Python environment is available. To update the tools later, run `.\Start-Guitar-Songs.bat update` in PowerShell.

On macOS or Linux you can use the original server alone, or install audio support in a separate environment from the extracted folder.

```sh
python3 -m venv "$HOME/.guitar-songs-audio"
"$HOME/.guitar-songs-audio/bin/python" -m pip install -U -r requirements-audio.txt
"$HOME/.guitar-songs-audio/bin/python" serve.py --open
```

## Find and import chords

1. Type a song title in **Songbook**. If there are no local matches, select **Find chords online**. You can also use the globe beside the search field. A local search stays on this device until you choose online search.
2. Choose **Preview**. Check the artist, title and chord sheet. Edit anything that needs correcting, then choose **Add to songbook**. Leave **Original key** empty if unknown. The app displays a dash at original pitch and a semitone change such as **+2 st** after transposing.
3. To import a collection, open **Settings → Add songs by artist** or use the same option under **Add song**. Type an artist, press **Search** and choose the right name if prompted. Tick songs and select **Add selected**, or use **Add all** for all new listings. Already saved songs, including matches in disabled sets, have an **Open** button. For duplicate listings the importer tries to save one readable chart per artist and title.
4. Keep the window open during a batch. Songs are saved in groups of five and at completion. **Stop** cancels pending work and retains committed songs. You can search again and retry unavailable charts.
5. For a spreadsheet of individual finds, use **Settings → Download Excel → Recently imported songs (online search)**. It includes all retained songs from **Find chords online** in newest-first order, with no time cutoff. It excludes artist batches, manual entries and Excel uploads. Downloading leaves the history intact. Use **All Sets** for a broader backup that includes artist batches and set lists.

### Online search on GitHub Pages

Use the globe in the Songbook or open **Settings → Add songs by artist**. The site runs without a launcher, Python installation or API key. Internet access is required for new searches and previews.

The browser searches an artist and title index for [Chords & Lyrics by jammai](https://huggingface.co/datasets/jammai/chords_and_lyrics) on Hugging Face. The index contains names and row positions from revision `1044afa7`. Each preview or artist batch reads the corresponding rows through the [Dataset Viewer](https://huggingface.co/docs/dataset-viewer/rows). The browser checks each result against the indexed title and artist before importing. No chord sheets from that collection are included in the index. The app converts chord symbols to guitar notation and keeps them above the corresponding lyric lines. Exact syllable positions and the original key may be unavailable. Review the sheet before saving.

Coverage varies, particularly for newer releases. If a song is missing or the chart service is busy, tap **GuitarTabsExplorer** or **Ultimate Guitar** to search in a separate tab. Return to the app and choose **Paste chords**. Paste a sheet you have permission to use into the empty field. The app formats plain chord rows automatically. Check the title and artist, then tap **Add to songbook**.

Search text stays in the browser until you open a search link. Previewing or importing requests row numbers from Hugging Face. The web version saves songs in this browser’s IndexedDB for the current site address. Other visitors do not get your additions. Use **Download Excel** to back up your songs before switching browsers, moving to another URL or clearing site data.

### Online search on the local Python server

The included server sends the requested title or artist to GuitarTabsExplorer and Ultimate Guitar. Results depend on the public pages available from each provider. Only import sheets you have permission to use.

**Storage.** The local Python server stores original online imports in `%LOCALAPPDATA%\GuitarSongs\online-chords.sqlite3` on Windows. On other systems the location is `$XDG_DATA_HOME/GuitarSongs` or `~/.local/share/GuitarSongs`. Back up that database with the server stopped to retain import history when moving computers. A new browser profile on this server picks up the originals. The app also caches imports in the current browser for offline use. Subsequent edits, deletions, set lists and settings are specific to that browser profile and address. Export your edited songs to Excel before clearing browser data. The bundled sets stay unchanged.

## Save a practice key

Open a song, use **−** or **+** to transpose, tap **Add to set list** and create or choose a list. Open the song from that list to restore its saved key. To change it, transpose again and choose the same list. Choosing the original pitch removes the shift. Different lists can remember different keys for one song. The regular Songbook entry keeps the original pitch. Older lists open at original pitch until you save a change.

The app saves a semitone offset for each song in each list. This works even if the original key is unknown. Set list JSON, QR sharing and the **Set Lists** sheet in Excel carry these shifts. For QR or JSON, make sure the receiving songbook contains the same songs.

## Reading and hands-free scrolling

- Tap the two magnifying glasses for 40%–220% zoom. Tap the percentage for 100%. Your regular zoom is remembered across songs.
- **Fit** hides navigation and lays out the whole chord sheet in reading order, down each column from left to right. Very long sheets can become small. Rotate to landscape or use timed scrolling for easier reading. Tap Fit again, press Escape or use a zoom button to leave the overview.
- Go to **Settings → Auto-scroll** or use the sliders next to the speed. **Continuous Scroll** is the default. Choose speed 1–10. Press **Auto-scroll** in the song to start or **Pause** to stop. It stops at the end of the sheet.
- **Song Section Scroll** defaults to five seconds. Choose 1–600 seconds, then tap **Sections**. The outlined section stays still until the timer advances. Long sections move one screen per interval. Press **Pause** and **Resume** to hold your place. **Restart** returns to the first section.
- In Settings, expand **Set times for this song** for different durations, such as 5 seconds for Intro and 20 for Verse 1. An empty value uses the default. The − and + buttons adjust the default before starting and the highlighted section during playback. Timing overrides are stored with the song ID, heading and section position.
- Standalone headings like `{Intro}`, `[Verse 1]`, `Chorus:` and `{Outro}` define the stops. Use braces for custom labels. With no headings, the sheet advances by screen. Add headings in **Edit Song** for exact jumps. Timing is independent of the recording.

## Recordings and offline playback

Open a song and tap **Download MP3** (the MP3 arrow on small screens). Use the manage button if a recording already exists.

### On GitHub Pages

1. In **Download MP3 for local play**, search for the title on Internet Archive, then check the artist and the license on the result. Results can include other artists, covers or spoken audio. Select **Show files**. Tap a file name to listen in a separate tab, or **Download MP3** to save a permitted recording to this song. Some songs have no matching files.
2. Alternatively, paste a direct HTTPS link to an MP3 up to 128 MB into the same field and press **Download**. This requires a public file whose host permits cross-origin browser access. If the host blocks the download, open the original file, save a permitted copy to your device and use **Choose audio file**.
3. After **Saved offline** appears, close the panel and tap **Play local**. To also save a file in Downloads, open the recording manager and select **Save a copy**. A successful import replaces the previous in-app copy for that song. Keep separate backups.
4. To test, wait for the app's offline preparation to finish. Disconnect from the network and open the same song in the same browser and at the same address.

**YouTube** supports video previews on the static site. A YouTube watch URL is a web page. Converting the audio requires a separate service. For private YouTube search and conversion from the GitHub Pages app, follow the [optional hosting instructions](backend/AUDIO-SETUP.md). The ZIP includes the service code. No hosted converter or access token is bundled.

**Privacy** Internet Archive receives title searches and file requests. The direct MP3 host receives requests for its files. The optional converter receives search terms and video IDs. Local playback uses browser storage.

### With the desktop server or a connected private service

The server searches YouTube by song title and artist when you open this panel. Up to eight results show the title, channel, preview and duration when available. Tap a thumbnail to preview or the title to open YouTube. You can edit the query or paste a direct YouTube video link.

Choose **Download MP3** next to a recording you have permission to save. Keep the panel open while the server retrieves and converts it. Each song holds one recording. After a successful save, close the panel and use **Play local**, pause and seek. Tap the adjacent download icon to manage the recording, **Save a copy** as a separate file or remove the app's copy. Original files on your device stay in place.

- On any host you can use **Choose audio file** with an existing MP3, WAV or another playable audio file up to 128 MB. The browser checks the file before replacing a previous recording. Imported files keep their original format.
- On desktop browsers that provide **Connect music folder**, choose a directory containing tracks named `Artist - Title.mp3` or `Title - Artist.mp3`. This read-only lookup checks the selected directory itself when a song opens. An in-app copy takes priority. Allow access again if the browser asks. Folder files remain in that folder and must stay accessible.
- **Storage** uses IndexedDB in the current browser and site. Clearing site data or losing browser storage can remove these recordings. They are separate from song workbooks and set list exports. Keep a separate copy of important files.
- **Internet access** is needed for search, video previews and new downloads. The audio tools run on the selected server and use yt-dlp, Deno and FFmpeg. The server accepts a single video ID and limits retrieval to 30 minutes and 96 MB of source media. Private, unavailable or blocked videos may fail. If YouTube declines a request, try another permitted recording or use **Choose audio file**. If a preview is blocked, the result title opens the video on YouTube.



## Set lists and appearance

On screens at least 820 pixels wide, select a list in the left pane to expand it. Select a song to open its chord sheet. Use + to name a new list. Generate Set List opens online search directly. Click any saved song title in the sidebar or list editor to open its sheet. Use Edit set list to manage songs. On smaller screens use the set list icon in Songbook. Saved lists use the same browser storage as V2.8. Keep the same site address and browser profile when upgrading.

Under Settings → Appearance, choose Clear or Tinted glass and adjust blur, surface opacity or edge highlights. Reduce transparency for stronger contrast. Switch Liquid Glass off for flat panels. Reset appearance restores 22px blur, 7% opacity and 24% highlights.

## Generate a set list online

1. Start the included server for the full search. No additional packages or credentials are needed.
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
The first visit downloads the app and 55,638 songs across Set A and Set B. Browser storage holds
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

Fresh profiles use dark mode, Set B only, sustain and reverb on, and 150% instrument volume. Set B in this distribution includes 7,586 songs. Enable Set A in Settings to browse the complete catalog, or populate Set B with your Set Manager. When updating an existing installation, retain your customized backend/default-songs/set-a and set-b contents and use the new refresh.py to regenerate the offline cache.

## Practice and artist exports

Tools contains the tuner and metronome. Learn contains chord and scale resources. Play offers Chord Quiz, Draw Chord and Chord Ear Training. Each game saves its own stage progress in this browser. Score 10/10 to unlock the next stage.

In Settings, choose Download Excel or Download Word, choose the song set, then search for or select an artist. Collaborations are included. In the Word index, a song title links to its sheet. Word can refresh page references when opening the file.

## Study courses

Open Learn and select a course. Expand a lesson for its explanation, playing exercise and question. A correct answer records completion in this browser. Use Open Lab to try the example on the fretboard or in a game. The Word export uses two columns for the index and song sheets.
