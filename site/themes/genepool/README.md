# Genepool

Choose **THEME → genepool**, run `theme genepool` or open `?theme=genepool`.
Press a key or tap to tune in. The station owns playback, the queue,
Media Session and crossfades.

## Explore

- **Family tree** or L opens the current recording. Solid lines trace
  recorded parents, remixes and siblings. Dotted lines lead to **Related**
  suggestions. Their labels name shared traits. Use the branch button to
  explore a recording without starting it. Up and down move between tracks,
  right follows a branch, Enter plays and Escape or left goes back.
- **Search** or / matches all words across titles, prompts, lyrics, slugs
  and albums. Filter by project, model, mood or vocals. Similarity is scored
  against the current track. The score combines shared prompt words (34%),
  album (24%), key (12%), tempo (15%) and the distance in LUFS, brightness,
  boominess and onset rate (15%). Missing traits earn no points.
- Tap a recording to play it. Hold or choose the opposing arrows to compare
  recipes. The old values are struck through. The playing title opens its
  recipe and the full notes are available at the bottom.
- Swipe sideways or choose + to queue a recording. **Group related**
  puts picks from the same founding album or family together, in order of
  first appearance. This also changes their playback order. The station
  rotation follows your picks.
- Drag the waveform to seek. Gaps mark changes in the music. Bookmark
  the current time with the ribbon, tap a bookmark to return, drag it to
  move it, or press the ribbon again within one second to remove it.
  Bookmarks are saved in this browser. Space, N, P, five-second left/right
  seeks, M and the volume keys use the station controls. F toggles full screen.

## What moves

A short double helix grows from a fixed root. Each point on the trunk, forks
and leaves has a birth time and a distance along its vein. The deck position
reveals progressively more of these paths. Seeking backward hides the newer
growth, and returning to the same position restores it.

The founder’s seed, prompt and slug determine the trunk, lean and branching
pattern. Album and onset density affect the turns and rungs. Boominess
affects leaf width. Brightness, loudness and cover colours affect the light.
During the first 4.35 seconds of a recorded child, the parent strand divides.
The child inherits its scaffold and changes curvature, reach and colour.

On HTTP the theme decodes the current track at 12 kHz and reads Blackwater’s
10 ms envelopes and off-grid kick times.

- The trunk extends with elapsed track time. New limbs start at detected
  drops and changes in bass, level, treble or vocal range between adjacent
  pairs of bars. Sparse passages also grow shoots at intervals.
- Kicks launch packets of cells from the seed. Each packet moves along both
  sides of the helix and splits into the emerging branches. A second packet
  can follow the first on close hits.
- Low frequencies bend the stem and branches. The first 110 ms of drum
  spikes are suppressed in this signal.
- Sustained midrange energy opens leaf membranes on vocal recordings.
  Instruments can contribute in this band. Treble attacks spark at the tips.
- The waveform shows RMS energy. Scrubbing samples the same envelopes, pulse
  positions and branch ages at the target time.

With data saving, file URLs or a failed decode, a ruler replaces the waveform.
The live analyser can still drive the body and detect attacks when available.
Reduced motion suppresses travel and division. The renderer reduces resolution
and mesh density on slow frames. Phones use two levels of forks instead of
three. Canvas draws a vector projection on WebGL loss or without Three.js.
The standalone visualizer uses the same vector skeleton and incoming bytes.

The fonts are the station's local Space Grotesk and JetBrains Mono subsets.
See the [font licences](../../vendor/LICENSES.md).

Run `node site/tools/check-genepool.mjs` for timing and genealogy tests.
With the four-track fixture and server in the site README, run
`node site/tools/shoot.mjs --themes genepool --only picker,genepool,vis`
with the local Chrome path. The browser checks are muted.
