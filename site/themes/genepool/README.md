# Genepool

Choose **THEME → genepool**, run `theme genepool` or open `?theme=genepool`.
Press a key or tap to tune in. The station owns playback, the queue,
Media Session and crossfades.

## Explore

- **Menagerie** opens on **All life**, a cross-section of recordings.
  Choose **View lineage** to explore the centre specimen’s family.
  Volumes in a collection share one browsing group. Solid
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

## Reading a family

A family shares a body plan, a resting pose and six attachment sites.
They run along the spine, around the bell or shell, or out from the nucleus.
The first sixth of the recording controls the first site, and so on.
Each site grows its strongest feature, leaving quiet sites bare. A change
in a single interval can replace that one branch. Strength sets size.
Remixes inherit the trunk and pigments, then blend branch sizes with the
parent's at corresponding sites.

| Part | Signal within that sixth |
| --- | --- |
| Gas bladder | Sustained bass inflates three chambers |
| Gill comb | Strength-weighted hi-hat rate adds lamellae |
| Coral | Chord changes per second grow a branching crown |
| Lantern | Sustained vocal level opens a luminous capsule |
| Sail | Sustained accompaniment spreads a ribbed membrane |
| Fork | Leaps of seven or more semitones split a feeler |
| Plates | Strength-weighted snare rate forms overlapping armour |
| Coil | Time in notes longer than 450 ms winds a spiral |

The tonic's half of the circle of fifths and the mode choose a pair
of palettes. A darker or brighter spectrum selects between them using
55% accompaniment centroid and 45% mix centroid. The four pairs are
Kelp and Pearl, Fjord and Ice, Clay and Rose, and Slate and Iris.
The opener's key tints the interior. Chord changes stay within the
chosen tissue and organ colours.

## What moves

The bright strand shows the latest six codons folding into tissue. Each bead
represents one melody note. Pitch class, octave and a three-way duration
bucket choose one of twenty amino acid letters. This is a visual encoding.
Three notes form a codon. Runs of at least 3.2 notes per second form
helices, slower lines form sheets and gaps over 520 ms create loops.
The root and chord quality determine turn, colour and pairing. Completed
codons leave ribs behind even after they leave the visible strand.

- The recording competes across twelve body plans. Dense drum attacks
  favour armour. Sustained pads favour bells or fungal nets, bass favours
  colonies and hydras, and a strong vocal favours wings or tentacles.
  Chord turnover, note density and interval leaps distinguish the other plans.
- Bar and phrase counts set segmentation, meter sets radial symmetry and
  drum density sets limb count. Vocal phrases add eyes. Pitch range sets
  feeler length and the melody shapes the spine and curl. Key and mode
  colour the body. The album opener's key supplies a shared accent.
  Remixes inherit their parent's skeleton and blend each measured trait
  with the parent's value, generation by generation.
- The menagerie starts with catalogue estimates and requests analyses
  only for the displayed creatures. It retains compact measurements for reuse.
- A single cell divides as notes and sustained energy accumulate. When
  both signals are available, 48% of growth comes from notes weighted
  by velocity and duration. The rest follows the integrated mix and
  melodic stem, so an instrumental ending can continue to build tissue.
  Phrases leave chambers along the body. Where the analysis has no
  phrase grid, rests and groups of four codons mark these sites. A build
  lays down shell plates. Drops add claws, breaks add eyes on membranes
  and vocal phrases grow ciliated tendrils. Section energy sets reach.
- Sustained bass contracts the segments. A wave travels along the body
  every four bars. Pitch steers the leading edge. Melody level
  extends tendrils and spectral brightness picks out membrane details.
  Integrated signal energy carries the viewpoint around a projected
  skeleton as it coils. The view pulls back as the cell grows.
- Each kick, snare and hat sends one packet from the nucleus along the
  tether and the full folded strand to its growing tip. The journeys take
  610, 460 and 320 ms respectively. Before the first residue appears,
  packets follow the cell's nerves. Below 0.35 pulse confidence there
  are no packets. Melody and harmony carry beatless passages.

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
