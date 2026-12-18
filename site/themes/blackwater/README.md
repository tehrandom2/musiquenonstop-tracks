# Blackwater

Choose **THEME → blackwater**, enter `theme blackwater` at the terminal, or open
`?theme=blackwater` for one visit. Tap the opening screen or press Space.

## Listen

- Drag along the horizon to seek. A local crest follows your finger while the
  rest of the water settles. Release before a wall to see it again on the same downbeat.
  Left and right jump five seconds. Swipe left or right across the water to change tracks.
- Space toggles playback. N and P step forward and back. Use the dial, wheel,
  or up and down arrows for volume. On desktop the speaker toggles mute.
- Queue opens a horizontal strip of sleeves. Select a cover to play, press +
  on a station track to make it next or × on a pick to remove it.
- F toggles browser full screen. The terminal icon opens commands and requests.
  The station supplies playback, crossfades, Media Session and queue order.

## Browse

Choose Collection, swipe up or press L. Scroll sideways through the sleeves
and down through the songs. The album index stays on the left on wide screens.
On a phone the list button opens it. Each view keeps its own position and
filters. Escape returns from an album, dismisses the index or closes the player’s
open panel. Slash focuses title, prompt and lyrics search in the current view.

Release shows newest first across the collection and track order inside an
album. Tempo and Energy sort from high to low. Energy is a 0–100 estimate.
It combines onsets per second (42%), boominess (28%), brightness (18%) and
integrated loudness (12%). B-sides stay out of automatic rotation. Albums
without cover art and the singles collection get a seeded eclipse.

## Rendering

The track seed sets the eclipse, mountain ranges and wind. A small sample
of the sleeve sets the hue. Onsets, bass content, brightness and LUFS affect
surface chop, swells, highlights and the threshold for stillness.

Three.js renders a projected 228 × 144 grid, or 112 × 96 below 700 CSS pixels.
The grid samples a tile of wave slopes and the sky texture. A held bass note
lifts two broad masses of the near water and keeps them up until the note
ends: the swell follows the low end over several beats with kick spikes
removed. The clock rolls the rest of the sea. A sudden rise in treble over its
recent level throws one group of droplets that arcs for about a second and
falls. Hiss and steady hats throw nothing. Sustained vocal-range energy lights
veins on tracks marked as vocal. Each bar catches more light.

On HTTP, the player decodes the current track at 12 kHz to locate attacks
against its BPM. A low-frequency attack on a beat that dies away and clicks
like a drum sends out a ring, so a bass note or a soft accent sends none. Count
four bars at a time from the start of a bass passage. A kick on the first
beat of each group lifts the wall if the bass carries through the first two
bars. A thin bar resets the count. The water gathers over two bars and the
crest reflects the sleeve at full height for 3.54 seconds before breaking. Seeking
skips past events. With data saving enabled or decoding unavailable, the
live analyser still checks kicks against the tempo and asks for a bright rise
beside the bass. The wall stays down
until the player can verify the downbeat from the track.

Loudness fades to a mirror, and reduced motion suppresses
the waves' travel and the drop. The renderer lowers the drawing buffer
resolution on slow frames. Canvas 2D reflects the same sky through a smaller
ripple buffer and also powers the standalone visualizer.

Fonts use the station’s local Space Grotesk and JetBrains Mono subsets and
the system serif face. See the [font licences](../../vendor/LICENSES.md).

Run `node site/tools/check-blackwater-sync.mjs` for timing checks without audio.
With the four-track test fixture and server described in the site README,
run `node site/tools/shoot.mjs --themes blackwater --only blackwater,picker,vis`
with the local Chrome path. The picker scenario can also run across all themes.
