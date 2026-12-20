# Genepool

Choose **THEME → genepool**, run `theme genepool` or open `?theme=genepool`.
Press a key or tap to tune in. The station owns playback, the queue,
Media Session and crossfades.

## Explore

- **Menagerie** opens on **All life**, with one recording per body plan.
  Choose **View lineage** to explore the centre specimen’s family.
  Each album has its own genome. Volumes in a collection share one
  browsing group and retain their individual genomes. Solid
  links connect remixes to parents. Dotted links show album kin. Singles
  without a family live alone. Hover, focus or hold to see a label.
- Swipe, scroll or press left and right to move through groups. The outer
  skip buttons jump a whole lineage. Up and down select a creature. Click,
  tap or press Enter to play in album or collection order. Escape returns to
  the player. The menagerie draws at most nine creatures, five on phones.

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
- In the lists, swipe sideways or choose + to queue a recording. **Group related**
  puts picks from the same founding album or family together, in order of
  first appearance. This also changes their playback order. The station
  rotation follows your picks.
- Drag the waveform to seek. Gaps mark changes in the music. Bookmark
  the current time with the ribbon, tap a bookmark to return, drag it to
  move it, or press the ribbon again within one second to remove it.
  Bookmarks are saved in this browser. Space, N, P, five-second left/right
  seeks, M and the volume keys use the station controls. F toggles full screen.

## What moves

The bright strand shows the latest six codons folding into tissue. Each bead
represents one melody note. Pitch class, octave and a three-way duration
bucket choose one of twenty amino acid letters. This is a visual encoding.
Three notes form a codon. Runs of at least 3.2 notes per second form
helices, slower lines form sheets and gaps over 520 ms create loops.
The root and chord quality determine turn, colour and pairing. Completed
codons leave ribs behind even after they leave the visible strand.

- The album selects an annelid, arthropod, colony, many-headed hydra,
  medusa, nautilus, cephalopod, winged animal, mycelial network or
  chimera. Each recording has its own curvature, eyes and frill.
  Remixes inherit successive changes to the founder, including mutations
  seeded by the recipe edit. Menagerie previews show the mature plan
  without fetching other recordings’ analyses.
- A single cell divides as notes and sustained energy accumulate. When
  both signals are available, 48% of growth comes from notes weighted
  by velocity and duration. The rest follows the integrated mix and
  melodic stem, so an instrumental ending can continue to build tissue.
  Phrases leave chambers along the body. Where the analysis has no
  phrase grid, rests and groups of four codons mark these sites. A build
  lays down shell plates. Drops add claws, breaks add eyes on membranes
  and vocal phrases grow ciliated tendrils. Section energy sets reach.
- Sustained bass contracts the segments. A wave travels along the body
  every sixteen beats. Pitch steers the leading edge. Melody level
  extends tendrils and spectral brightness picks out membrane details.
  Integrated signal energy carries the viewpoint around a projected
  skeleton as it coils. The view pulls back as the cell grows.
- Kick, snare and hat events send light along different nerves. Below
  0.35 pulse confidence there are no packets. Melody and harmony carry
  the motion through beatless passages.

The theme compiles the shared feature file once per track. The canvas
reads the resulting envelopes and event history at the deck position.
The waveform uses the mix level with gaps at section boundaries.
Reduced motion suppresses steering, contractions and traveling impulses.

With data saving, file URLs or missing analysis, a ruler replaces the
waveform. The live analyser drives a simpler creature when a signal is
available. Only recordings with features support exact visual replay.
The standalone visualizer uses the same canvas renderer and live bands.

The fonts are the station's local Space Grotesk and JetBrains Mono subsets.
See the [font licences](../../vendor/LICENSES.md).

Run `node site/tools/check-genepool.mjs` for timing and genealogy tests.
With the four-track fixture and server in the site README, run
`node site/tools/shoot.mjs --themes genepool --only picker,genepool,vis`
with the local Chrome path. The browser checks are muted.
