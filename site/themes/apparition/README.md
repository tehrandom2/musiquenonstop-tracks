# Apparition × Resonance

A dark listening room with a point sculpture and the controls of a turntable.
Choose **THEME → apparition**, run `theme apparition`, or open `?theme=apparition`.
Click or press a key to tune in. The station still chooses the opening track.

## Playing

- Spin the ring to move 60 seconds per revolution. Its narrow outer edge moves
  three seconds per revolution. The mouse wheel works on the ring and waveform.
- Drag the waveform to seek. Pull up while dragging for finer movement. Over
  HTTP the theme decodes a loudness profile once per selection. If decoding is
  unavailable, the analyser fills the profile as the song plays.
- Space plays or pauses. Left and right seek, up and down change volume, and
  N and P step through the station. Swipe across the sculpture to change tracks.
- F enters full screen. Move or touch to reveal the controls. The terminal
  button opens the request form and command prompt. T opens the theme picker.

## Browsing

Press L, swipe up or choose **Browse**. Slash searches titles, lyrics, prompts
and metadata. Expand a sleeve or pin two to compare them. The singles collection
holds tracks outside the station's albums. Missing art gets a seeded line drawing.
Open **Similar** for the nearest 30 songs by tempo, key, voice, mood, model,
lineage and measured timbre. The back arrow restores the previous results.

The map groups enharmonic spellings by pitch class. Circles are minor, diamonds
are major and a separate lane holds missing keys. Closely spaced marks spread
within their lane. Point at a track for the exact tempo. Tap to play, or draw a
route to add distinct picks in order. With the map focused, arrows select,
Enter plays and Q queues. Drag a queue handle or focus it and use up and down.
Moving a station track into the picks makes it yours.

## Rendering and integration (v2, the replicator)

One pool of bits (`scene.js`), 120,000 on desktop and 24,000 on a phone, holds everything on the page: the object the
song is building (`vis/apparition-objects.js`, 27 procedural objects, one per analysed section however long it is), the
interface drawn as bits and the loose matter they form from. `bits-ui.js` reads the live DOM: type and icons (each dot
weighted by its ink, so small type stays clean), every border, every panel fill as a fine screen of faint dots (kept
clear of the letters), the volume rail, the covers sampled into coloured dots and the catalogue map read from its canvas;
the terminal, the request form, track pages, help and the theme picker are drawn the same way. The DOM stays in place,
transparent, for hit testing, keyboard, focus rings and screen readers. The waveform, playhead, wheel and the frame round
the object come from the theme and have a reserve of their own in the pool. While the browser is up no object is built,
and its half of the pool is lent to the page.

`vis/apparition-drive.js` turns the per-track feature file (`docs/features-format.md`) into deposits (v2.1, the reveal,
`docs/apparition-v2.md`), planned in a Web Worker (`vis/apparition-worker.js`) so no frame waits for them. A swarm of the
object's own waiting bits orbits it on a ring that hugs its box: one lap per two bars (nine seconds beatless), exactly,
faster and thicker in a build, slower and thinner in silence, reversed at each phrase boundary, sized by the mix level.
Within a lap it lingers where the next deposits wait. It carries straight on across section boundaries. As it passes,
bits peel off and curl in near its angle: a kick is a large burst, a snare a medium one, a hat a fine trickle, and the
melody and harmony (and bass on a track with a pulse) a steady trickle. Nothing deposits in silence (the mix level at the
deposit's own moment). The object grows as a few separate pieces, one or two at a time, from
blue-noise seeds; the silhouette is held back until 70% of the kept dots are in (the order is `revealOrder`, one
function). Kicks and snares snap white before they lock; `bass.slow` sets
how solid the object is on a track with a pulse; the chord sets the colour; the object completes at its section's end and
then releases back into the swarm. A locked bit never moves, resizes or changes colour. Loose matter streams along a curl-noise field whose speed
follows `mix.level`. The tracker is a field of dots at all times; its played part fills in on kicks and snares, each column deposited from the
swarm, and the playhead is a bright cluster. Play, pause, seeking and the browser switch blow
everything apart and re-form it; the blown-apart matter settles as a faint afterglow cloud, never a black frame. Reduced motion fades in place, nothing flies (Canvas 2D too). Without WebGL the objects
draw on Canvas 2D, batched by colour, the page keeps plain type, and the slow-frame budget sheds bits on both renderers
(on WebGL without making a new renderer), judging the median frame interval, and only at the end of a blow-apart of the
object and the interface together, with the smaller layout prepared ahead, so it never blanks a formed page. A frame gap is not a seek. A section's layout is computed once and reused. Disposal removes every listener, disposes geometry, material and renderer and
releases the WebGL context. Without a feature file the objects follow the section clock and the live analyser sets the
drift speed. Development: `?features=<base url>` reads `<base>/<slug>/features.json`, honoured only when the page is
served from localhost or 127.0.0.1; `tools/apparition-clip.mjs` makes a clip with the feature curves under it,
`tools/apparition-heap.mjs` checks the heap and the browser scope's memory are steady.
