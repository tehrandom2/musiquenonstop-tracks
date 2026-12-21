// The per-track feature file (docs/features-format.md, version 1): an offline analysis of the song made before it
// plays (demucs stems, per-stem envelopes and onsets, chroma, the melody line, the bar and phrase grid, sections).
// Every skin reads it through this loader, so GENEPOOL, APPARITION and BLACKWATER drive the same picture from the same
// numbers. A track without the file resolves to null and the skin falls back to the live analyser.
//
//   const F = await NOBODY_VIS.features.load(url)   // url of tracks/<slug>/features.json, or of the track's mp3
//   F.at('bass.slow', t)      channel value 0..1 at deck time t, linear between frames
//   F.events('kick')          an event list ([t, strength] pairs, or objects with t)
//   F.between('kick', a, b)   events with time in [a, b)
//   F.section(t)              the section in force at t: {t, end, label, energy}
//   F.chord(t)                the chord in force at t: {t, root, quality, conf}
//   F.notes(a, b)             melody notes sounding in [a, b)
//   F.has('drums.level')      whether a channel exists
globalThis.NOBODY_VIS = globalThis.NOBODY_VIS || {};
NOBODY_VIS.features = (() => {
  const cache = new Map();
  const time = (e) => (Array.isArray(e) ? e[0] : typeof e === 'number' ? e : e.t);
  // the first index whose time is >= t (events are sorted by time)
  function lower(list, t) {
    let lo = 0,
      hi = list.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (time(list[mid]) < t) lo = mid + 1;
      else hi = mid;
    }
    return lo;
  }
  function bytes(b64) {
    const s = atob(b64),
      out = new Uint8Array(s.length);
    for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
    return out;
  }
  function wrap(doc) {
    if (!doc || doc.version !== 1 || !doc.channels || !doc.rate) return null;
    const rate = doc.rate,
      channels = {},
      events = doc.events || {};
    for (const name in doc.channels) channels[name] = bytes(doc.channels[name]);
    // the item in force at t: the last one starting at or before t
    const inForce = (list, t) => {
      const i = lower(list, t + 1e-6) - 1;
      return i >= 0 ? list[i] : null;
    };
    return {
      doc,
      slug: doc.slug,
      duration: doc.duration,
      rate,
      tempo: doc.tempo,
      key: doc.key,
      pulse: doc.pulse ?? (doc.events?.beats?.length ? 1 : 0),
      voice: !!doc.voice,
      has: (name) => name in channels,
      at(name, t) {
        const c = channels[name];
        if (!c || !c.length) return 0;
        const x = Math.max(0, Math.min(c.length - 1, t * rate)),
          i = Math.floor(x),
          j = Math.min(c.length - 1, i + 1),
          f = x - i;
        return (c[i] + (c[j] - c[i]) * f) / 255;
      },
      events: (name) => events[name] || [],
      between(name, a, b) {
        const list = events[name] || [];
        return list.slice(lower(list, a), lower(list, b));
      },
      section: (t) => inForce(events.sections || [], t),
      chord: (t) => inForce(events.chords || [], t),
      notes(a, b) {
        const list = events.notes || [];
        // a note sounding in [a, b) started before b and ends after a; notes are short, so look back a few seconds
        const from = lower(list, a - 8);
        const out = [];
        for (let i = from; i < list.length && list[i].t < b; i++) if (list[i].t + list[i].dur > a) out.push(list[i]);
        return out;
      }
    };
  }
  function load(url) {
    if (!url) return Promise.resolve(null);
    let u = String(url).replace(/[^/?#]+\.mp3(?=$|[?#])/, 'features.json');
    // development only: ?features=<base url> looks for <base>/<slug>/features.json instead. It is honoured only when the
    // page itself is served from this machine (localhost or 127.0.0.1); on any other host the parameter is ignored.
    const base = (() => {
      try {
        if (!/^(localhost|127\.0\.0\.1)$/.test(location.hostname)) return null;
        return new URLSearchParams(location.search).get('features');
      } catch {
        return null;
      }
    })();
    if (base) {
      const m = /([^/?#]+)\/features\.json(?:$|[?#])/.exec(u);
      if (m) u = base.replace(/\/?$/, '/') + m[1] + '/features.json';
    }
    if (!/features\.json(?:$|[?#])/.test(u)) return Promise.resolve(null);
    if (cache.has(u)) return cache.get(u);
    const p = fetch(u, { cache: 'force-cache' })
      .then((r) => (r.ok ? r.json() : null))
      .then(wrap)
      .catch(() => null);
    cache.set(u, p);
    // keep a handful: a session moves through many songs
    if (cache.size > 6) cache.delete(cache.keys().next().value);
    return p;
  }
  return { load, wrap };
})();
