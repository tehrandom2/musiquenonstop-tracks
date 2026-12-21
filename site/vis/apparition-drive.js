// APPARITION v2: what the music decides. Pure functions of a track's feature file (docs/features-format.md): which object
// each section builds, when every bit of it locks into place, and what colour the matter is. No DOM, no clock: the same
// file always gives the same plan, so a seek just asks again.
//
//   const D = NOBODY_VIS.apparitionDrive;
//   const plan = D.plan(F, meta)                    sections [{i, t, end, label, object, stats}], base hue, whether it has a pulse
//   const lay  = D.layout(F, plan, sectionIndex, built)
//        lay.n          bits in the object (the ones the density rule kept)
//        lay.point[k]   which sampled point slot k shows (slots are in lock order: the layered part first, then the drum shell)
//        lay.lockT[k]   deck time at which slot k locks, non-decreasing inside the layered part and inside the shell
//        lay.hue[k], lay.tone[k]   matter colour at that moment (chord and quality)
//        lay.nR         how many slots are the layered part; the rest are the drum shell
globalThis.NOBODY_VIS = globalThis.NOBODY_VIS || {};
NOBODY_VIS.apparitionDrive = (() => {
  const { min, max, abs, floor, ceil, round } = Math;
  const clamp = (x, a = 0, b = 1) => min(b, max(a, x));
  const smooth = (x) => ((x = clamp(x)), x * x * (3 - 2 * x));
  const O = () => NOBODY_VIS.apparitionObjects;
  const MIN_SECTION = 6; // seconds: shorter ones merge into a neighbour, so a half is always free by the time it is reused
  const SILENT = 0.12; // mix.level under this (about -53 dB) is silence: nothing builds while it lasts

  function meanChannel(F, name, a, b) {
    if (!F.has(name)) return 0.5;
    let s = 0,
      n = 0;
    for (let t = a; t < b; t += 0.1) (s += F.at(name, t)), n++;
    return n ? s / n : 0.5;
  }
  // drum events: the analysis lists, else peaks of the drum onset channel
  function drumEvents(F) {
    if (F._drums) return F._drums;
    const out = [];
    for (const [name, w] of [['kick', 1], ['snare', 0.85], ['hat', 0.3]]) for (const e of F.events(name)) out.push([e[0], (e[1] ?? 0.6) * w]);
    out.sort((a, b) => a[0] - b[0]);
    return (F._drums = out);
  }

  // sections: the analysis' own, merged so none is shorter than MIN_SECTION; or equal slices of the song when there are none.
  // One analysed section is one object, however long it is: a long section builds its object slowly, it is never cut up.
  function sectionList(F, meta) {
    const dur = (F && F.duration) || meta.duration || 180;
    let list = F?.events('sections')?.map((s) => ({ t: s.t, end: s.end, label: s.label, energy: s.energy })) || [];
    if (!list.length) {
      const bar = (4 * 60) / (meta.bpm || 100),
        len = max(14, min(32, bar * 8));
      for (let t = 0; t < dur - 1; t += len) list.push({ t, end: min(dur, t + len), label: 'part', energy: 0.5 });
    }
    list[0].t = 0;
    list[list.length - 1].end = max(list[list.length - 1].end, dur);
    for (let i = 0; i < list.length; ) {
      if (list.length > 1 && list[i].end - list[i].t < MIN_SECTION) {
        if (i > 0) list[i - 1].end = list[i].end;
        else list[1].t = list[0].t;
        list.splice(i, 1);
      } else i++;
    }
    return list.map((s, i) => ({ ...s, i }));
  }

  const hashStr = (s) => O().hash(s);
  function hashNum(slug, i, name) {
    let h = hashStr(slug + '|' + i + '|' + name);
    h = Math.imul(h ^ (h >>> 16), 2246822507) >>> 0;
    h = Math.imul(h ^ (h >>> 13), 3266489909) >>> 0;
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  }
  function choose(slug, i, st, used) {
    let best,
      top = -Infinity;
    for (const name of O().names) {
      if (used.has(name)) continue;
      const t = O().tags(name);
      let score = 1 - abs(t.heavy - (0.12 + 0.8 * st.bass));
      score += 1 - abs(t.bright - clamp(0.2 + 0.65 * st.bright - (st.minor ? 0.2 : 0))) * 0.9;
      score += (1 - abs(t.round - (1 - 0.7 * st.energy))) * 0.45;
      score += hashNum(slug, i, name) * 1.15;
      if (score > top) (top = score), (best = name);
    }
    return best;
  }

  function plan(F, meta) {
    const slug = meta.slug || F?.slug || 'x',
      list = sectionList(F, meta),
      key = F?.key;
    for (const s of list) {
      s.bass = F ? meanChannel(F, 'bass.slow', s.t, s.end) : 0.5;
      s.bright = F ? meanChannel(F, F.has('other.centroid') ? 'other.centroid' : 'mix.centroid', s.t, s.end) : 0.5;
      s.mixLevel = F ? meanChannel(F, 'mix.slow', s.t, s.end) : 0.5;
      let minor = 0,
        total = 0;
      if (F) for (const c of F.events('chords')) if (c.t >= s.t && c.t < s.end) (total++, (minor += c.quality === 'min'));
      s.minor = total ? minor / total > 0.5 : key?.mode === 'minor';
    }
    const norm = (k) => {
      const lo = min(...list.map((s) => s[k])),
        hi = max(...list.map((s) => s[k]));
      return (s) => (hi - lo > 1e-3 ? (s[k] - lo) / (hi - lo) : 0.5);
    };
    const nb = norm('bass'),
      nr = norm('bright'),
      ne = norm('mixLevel');
    const used = new Set();
    for (const s of list) {
      s.object = choose(slug, s.i, { bass: nb(s), bright: nr(s), energy: ne(s), minor: s.minor }, used);
      used.add(s.object);
      if (used.size >= O().names.length - 3) used.clear();
    }
    // a beatless track gets no drum shell and no drum-driven anything
    const drums = F && (F.pulse ?? 1) >= 0.35 ? drumEvents(F) : [];
    return {
      slug,
      sections: list,
      base: hashStr(slug) % 360,
      tonic: key?.tonic ?? 0,
      pulse: drums.length > 8,
      // beatless (the analysis' pulse under 0.35): timing from melody and harmony alone
      beatless: !F || (F.pulse ?? 1) < 0.35,
      drums,
      features: !!F
    };
  }
  const sectionAt = (p, t) => {
    const s = p.sections;
    for (let i = s.length - 1; i >= 0; i--) if (t >= s[i].t) return s[i];
    return s[0];
  };

  // matter colour: relative to the key, so a song's chords stay a family
  function matter(p, chord) {
    if (!chord) return [p.base + 10, 0.55];
    const rel = (chord.root - p.tonic + 12) % 12,
      step = (rel * 7) % 12, // position round the circle of fifths
      off = (step > 6 ? step - 12 : step) * 22;
    const q = chord.quality;
    return [(p.base + off + 360) % 360, q === 'min' ? 0.3 : q === 'maj' ? 0.75 : 0.5];
  }

  // cumulative activity of a section, 0..1 by its last sounding moment. Silence holds it: a sample where the mix is
  // silent adds nothing, and there is no clock term. Sample i is the moment sec.t + i / rate, always before the section's
  // end (a lock is never taken from the next section's sound), and the gate is read at that same moment. Activity:
  //   a track with a pulse: melody notes, bass energy and harmony (chord changes and chroma movement)
  //   a beatless track (pulse < 0.35): melody notes and harmony only; the bass never touches the timing
  // plus, in proportion to how sparse those events are, the time the melody is sounding: a held note keeps building
  // through the section instead of finishing at its first onset (and still adds nothing while it is silent).
  // The bass still sets how dense the object is, in layout. A section with no activity at all builds nothing.
  function activity(F, p, sec) {
    const rate = F.rate,
      t0 = sec.t,
      m = max(1, ceil((sec.end - t0) * rate - 1e-6));
    const at = (name, i) => F.at(name, t0 + i / rate);
    const idx = (t) => min(m - 1, max(0, round((t - t0) * rate)));
    const sound = new Uint8Array(m);
    const hasMix = F.has('mix.level');
    for (let i = 0; i < m; i++) sound[i] = !hasMix || at('mix.level', i) >= SILENT ? 1 : 0;
    const source = () => ({ v: new Float64Array(m), sum: 0 });
    const add = (src, i, w) => {
      if (!sound[i] || !(w > 0)) return;
      src.v[i] += w;
      src.sum += w;
    };
    const melody = source(),
      changes = source(),
      flux = source(),
      bass = source(),
      level = source();
    for (const n of F.events('notes')) if (n.t >= sec.t && n.t < sec.end) add(melody, idx(n.t), 0.5 + 0.5 * (n.vel ?? 0.7));
    for (const c of F.events('chords')) if (c.t >= sec.t && c.t < sec.end) add(changes, idx(c.t), 0.5 + 0.5 * (c.conf ?? 0.5));
    if (F.has('chroma.0')) {
      let prev = null;
      for (let i = 0; i < m; i++) {
        const cur = new Float32Array(12);
        let f = 0;
        for (let k = 0; k < 12; k++) {
          cur[k] = at('chroma.' + k, i);
          if (prev) f += max(0, cur[k] - prev[k]);
        }
        add(flux, i, f);
        prev = cur;
      }
    }
    const beatless = p.beatless;
    if (!beatless && F.has('bass.slow')) for (let i = 0; i < m; i++) add(bass, i, at('bass.slow', i));
    // the melody sounding: the melodic stems where the analysis has them (never the bass), else the mix
    const held = source(),
      stems = ['vocals.level', 'other.level'].filter((n) => F.has(n));
    for (let i = 0; i < m; i++) add(held, i, !stems.length || stems.some((n) => at(n, i) >= SILENT) ? 1 : 0);
    const sounding = held.sum / rate,
      events = melody.v.reduce((a, v) => a + (v > 0), 0) + changes.v.reduce((a, v) => a + (v > 0), 0);
    const sparse = sounding > 0 ? 1 - min(1, events / sounding / 2) : 0; // 2 or more events a second: not sparse
    // harmony is the chord changes and the chroma movement, half each when both are there
    const harmony = source();
    for (const [src, w] of [[changes, 0.5], [flux, 0.5]]) {
      if (src.sum <= 1e-9) continue;
      const share = changes.sum > 1e-9 && flux.sum > 1e-9 ? w : 1;
      for (let i = 0; i < m; i++) harmony.v[i] += (src.v[i] / src.sum) * share;
      harmony.sum += share;
    }
    const hold = 0.12 + 0.73 * sparse;
    let parts = beatless ? [[melody, 0.6], [harmony, 0.4]] : [[melody, 0.45], [bass, 0.3], [harmony, 0.25]];
    parts = parts.filter(([src]) => src.sum > 1e-9).map(([src, w]) => [src, w * (1 - hold)]);
    if (parts.length && held.sum > 0) parts.push([held, hold]);
    if (!parts.length && hasMix) {
      // no notes, no harmony (and no bass on a pulse track): the loudness itself, still nothing in silence
      for (let i = 0; i < m; i++) add(level, i, at('mix.level', i));
      if (level.sum > 1e-9) parts = [[level, 1]];
    }
    const weight = parts.reduce((a, [, w]) => a + w, 0);
    const step = new Float64Array(m);
    for (const [src, w] of parts) for (let i = 0; i < m; i++) step[i] += (src.v[i] / src.sum) * (w / weight);
    const none = !parts.length;
    // the running total; from the last sample that added anything it is exactly 1 (so rounding never moves a lock into
    // the silence after it)
    const total = (steps) => {
      const out = new Float32Array(m);
      let c = 0,
        lastOn = -1;
      for (let i = 0; i < m; i++) {
        out[i] = c += steps[i];
        if (steps[i] > 0) lastOn = i;
      }
      if (lastOn >= 0) for (let i = lastOn; i < m; i++) out[i] = 1;
      return out;
    };
    const A = total(step);
    // drums: only hits that sound (the mix gate at the hit) count, before the shell's share is set and normalised
    let D = null;
    if (p.pulse) {
      const ev = p.drums.filter((e) => e[0] >= sec.t && e[0] < sec.end && sound[idx(e[0])]);
      let sum = 0;
      const ds = new Float64Array(m);
      for (const [t, w] of ev) (ds[idx(t)] += w), (sum += w);
      if (ev.length >= 4 && sum > 1e-6) {
        for (let i = 0; i < m; i++) ds[i] /= sum;
        D = total(ds);
      }
    }
    return { A, D, rate, t0, m, none };
  }
  const crossing = (arr, level, from = 0) => {
    // first index with arr[i] >= level; the search resumes from the last answer because levels only rise
    let i = from;
    while (i < arr.length - 1 && arr[i] < level - 1e-9) i++;
    return i;
  };

  // the full lock schedule of one section's object
  function layout(F, p, si, built) {
    const sec = p.sections[si],
      n = built.n,
      slug = p.slug;
    const uni = (k, salt) => hashNum(slug, sec.i * 100003 + k, salt);
    let act = null;
    if (F) act = activity(F, p, sec);
    const shellShare = act?.D ? 0.28 : 0;
    const shell = [],
      layered = [];
    for (let k = 0; k < n; k++) (uni(k, 's') < shellShare ? shell : layered).push(k);
    // shell bits lock in a scattered order, layered bits bottom to top (the points arrive sorted by height)
    shell.sort((a, b) => uni(a, 'o') - uni(b, 'o'));
    const point = [],
      lockT = [],
      hue = [],
      tone = [];
    const addTo = (list, arr, nominal) => {
      let at = 0;
      const total = list.length;
      for (let j = 0; j < total; j++) {
        const ratio = (j + 1) / total;
        let i;
        if (act) {
          i = crossing(arr, ratio, at);
          at = i;
        }
        // a section with no activity at all never locks a bit: its object stays unbuilt
        const t = act ? (act.none && arr === act.A ? Infinity : act.t0 + i / act.rate) : sec.t + ratio * (sec.end - sec.t) * 0.995;
        const tc = Number.isFinite(t) ? t : sec.t;
        const k = list[j],
          body = F ? max(F.at('bass.slow', tc), 0.6 * F.at('mix.slow', tc)) : 0.6,
          dens = 0.5 + 0.5 * smooth(body ** 0.85);
        if (uni(k, 'd') > dens) continue;
        const [h, s] = matter(p, F?.chord(tc));
        point.push(k);
        // a sample's moment is before the section's end (kept there in float32 too); a silent bit stays at Infinity, never locks
        lockT.push(Number.isFinite(t) ? min(t, sec.end - 1e-3) : Infinity);
        hue.push(h);
        tone.push(s);
      }
    };
    addTo(layered, act?.A);
    const nR = point.length;
    addTo(shell, act?.D);
    return {
      n: point.length,
      nR,
      point: Int32Array.from(point),
      lockT: Float32Array.from(lockT),
      hue: Float32Array.from(hue),
      tone: Float32Array.from(tone),
      section: sec
    };
  }
  // how many slots of a layout are locked at deck time t (the layered part and the shell count separately)
  function lockedAt(lay, t) {
    const upper = (a, b) => {
      let lo = a,
        hi = b;
      while (lo < hi) {
        const mid = (lo + hi) >> 1;
        if (lay.lockT[mid] <= t) lo = mid + 1;
        else hi = mid;
      }
      return lo;
    };
    return [upper(0, lay.nR), upper(lay.nR, lay.n)];
  }
  return { plan, layout, lockedAt, sectionAt, drumEvents, matter, MIN_SECTION };
})();
