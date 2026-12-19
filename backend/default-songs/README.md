# Managing the default songs

The original 48,052 songs are in `set-a/`. This package includes 7,586 songs in Set B. The two checkboxes in Settings control which default songs appear in browse, artist, lyric search and recommendations. Personal songs appear with either set disabled. Existing set lists retain their song IDs and open independently of the browse settings.

1. Place a song catalog workbook in `set-a/` or `set-b/`. Use an .xlsx workbook with a **Songs** sheet and the headers **Artist**, **Song Title** and **Chord Sheet**. Optional columns are **Original Key**, **Song ID**, **YouTube URL**, and **Additional Artists**. Use the app's Excel export as a template. To find charts inside the app, start the included server and use the globe in Songbook or Settings → Add songs by artist.
2. Give each song a unique ID and artist/title combination across both sets. Preserve IDs when updating songs or moving them between sets. To replace a workbook, overwrite its file. The original Set A uses compressed JSON parts. Remove the corresponding original parts before putting an Excel export of those same songs back in a default set.
3. From the extracted project folder run `py backend/default-songs/refresh.py` on Windows or `python3 backend/default-songs/refresh.py` on macOS/Linux. This rebuilds both manifests and the offline file list.
4. Publish the updated folders and `sw.js` together. Open the app online, wait for the offline preparation message to disappear, then reload it. Saved edits on a device take precedence over defaults with the same ID.

**Download Excel** lets you choose Set A, Set B, All Sets (including personal songs), your latest confirmed workbook import, or songs imported through individual online searches. Visibility settings do not limit exports. Online imports are stored separately from these default set files. See the main README for storage and backup instructions.
