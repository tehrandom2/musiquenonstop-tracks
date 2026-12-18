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

## Rendering and integration

`vis/apparition-core.js` generates a pair of seeded surfaces over stable particle
indices. The scene uses the station's pinned Three.js shader pipeline, or draws
the same surface on Canvas 2D. The desktop budget starts at 100,000 particles,
the narrow layout at 24,000. Sustained slow frames reduce the draw range down
to 8,000. The Canvas budgets are 18,000 and 8,000. Reduced motion suppresses
rotation and transitions. The embeddable `vis/apparition.js` uses the software
projection with the caller's frequency bytes and clock.

The deck clock and track BPM keep the pulse going between kicks. Repeated bass
and loudness attacks gradually align the beat. Each beat lifts the surface and
nudges the turn, with a stronger nudge every four beats. The turn builds with
intensity and settles on pause. The outward ring never follows the clock: it
leaves only on a thump, a fast rise in bass over the bass floor of the quarter
second before, above a level gate and a short lockout. Threads need the
catalogue's voice flag and sustained midrange with percussion discounted. A
few fixed roots on the surface pay out strands of particles that retract
between phrases, and an instrumental never shows one. Run
`node site/tools/check-apparition-pulse.mjs` to check timing, thumps, threads,
silence, seeking and reduced motion without audio.
`node site/tools/motion-replay.mjs` replays a song through both cores and scores
rings, droplets, swells and threads against events found in the audio.
`node site/tools/motion-strips.mjs` captures before and after frame strips in
muted headless Chromium.

The station supplies the analyser, cover URLs, queue, playback and Media Session.
The theme receives a fraction-based seek, a batch queue action, and the optional
home search shortcut. The existing volume rail supports vertical hit testing.
The contract additions are in design section 12.0.

Space Grotesk, JetBrains Mono and Unbounded use the station's local OFL 1.1
subsets. See [font licences](../../vendor/LICENSES.md).

With the four-track test catalogue and local server from the site README, run
`node site/tools/shoot.mjs --themes apparition --only apparition,vis` with the
appropriate Chrome path. The checks cover both sizes, a lyrics-only match, a
map stroke, related tracks and switching away and back with picks intact.
