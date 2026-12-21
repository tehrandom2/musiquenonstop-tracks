// nobody fm: the one place the station is pointed at things.
// tracksBase: where tracks/index.json (or index.js from a file URL) lives, relative to this page or absolute.
// backend:    the Worker URL for the visitor counter and the guestbook; null means local mode ("not yet on the wire").
// requestLine: the Discord channel link the remix button opens; null means the request line is not open yet.
// requestApi:  the station API's address (api/README.md), e.g. "https://api.example.org"; null means `request <words>` points at
//              requestLine instead. requestKey is that API's public requester key (pinned to a project, rate limited, CORS for this
//              origin); it goes in a header, so treat it as public. null sends none.
// turnstileSiteKey: the Cloudflare Turnstile site key when the request line checks for a human (the Worker's TURNSTILE_SECRET);
//              public by design. null sends no token.
// defaultTheme: the look a first visit gets (design 12.0): "phosphor" (the green CRT), "city" (the city at night),
//              "tapedeck" (a cassette on a painting desk), "arena" (a dark stage that takes the colour of the track) or
//              "campfire" (a fire on a small planet, a sky of signals, a scope and marshmallows), "apparition" (a particle
//              sculpture, a jog wheel and a tempo and key map), "blackwater" (a chrome ocean, horizon seek, a record collection),
//              or "genepool" (growing organisms, family trees and waveform bookmarks).
//              `theme <name>` in the terminal changes it for that browser; ?theme=<name> for one visit.
// themeOrder: the current generation, listed first in the picker and by `theme`, in this order; every other theme follows
//              under a "last gen" heading in the order it registered.
// themeStart: a theme's opening track, by slug. A visit with no track or album link starts there, and that track's album
//              plays on from it before the rest of the catalogue.
// crossfade:  seconds the end of one track and the start of the next overlap (issue #87; 0 is a gapless join, the default
//              since 12-20: the owner wants the next song to start as this one ends). `xfade <s>` in the terminal opts in for
//              that browser; ?xfade=<s> for one visit. a jump by hand always tunes. with a crossfade on, the picture still
//              stays on the ending song until its last sound.
// hubUrl:     the music hub this station belongs to (songs, videos, the rest of the music). Shown as "music" in the
//              header of the themes that have no footer (desktop widths), in the footer of the rest, under the theme picker's list, and as `music` in the terminal; it
//              opens in a new tab so the station keeps playing. null shows none.
// A ?tracks=<base> query on the page URL overrides tracksBase for that visit (used by the test catalogue).
window.NOBODY_CONFIG = {
  tracksBase: "../tracks/",
  backend: null,
  requestLine: null,
  requestApi: "https://wire.advancedstudios.net",
  requestKey: "station-ylDR7DWlQkIi4dhejPsGMc_s",
  turnstileSiteKey: "0x4AAAAAAFXNXIKKfqo-zOEX",
  defaultTheme: "blackwater",
  themeOrder: ["blackwater", "apparition", "genepool"],
  themeStart: { campfire: "the-long-way-up" },
  crossfade: 0,
  source: "https://github.com/tehrandom2/nobody-fm",
  hubUrl: "https://advancedstudios.net/music/"
};
