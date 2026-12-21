// APPARITION v2: what the music decides. Pure functions of a track's feature file (docs/features-format.md): which object
// each section builds, when every bit of it locks into place, and what colour the matter is. No DOM, no clock: the same
// file always gives the same plan, so a seek just asks again.
//
//   const D = NOBODY_VIS.apparitionDrive;
//   const plan = D.plan(F, meta)                    sections [{i, t, end, label, object, stats}], base hue, whether it has a pulse
//   const lay  = D.layout(F, plan, sectionIndex, built)
//        lay.n          bits in the object (the ones the density rule kept)
//        lay.point[k]   which sampled point slot k shows; slots are in deposit order (lock time, non-decreasing)
//        lay.lockT[k]   deck time at which slot k locks
//        lay.kind[k]    what deposited it: 0 the melody's trickle, 1 a kick, 2 a snare, 3 a hat
//        lay.edge[k]    1 when the point is on the silhouette (deposited last, so the shape stays a mystery)
//        lay.hue[k], lay.tone[k]   matter colour at that moment (chord and quality)
//        lay.nR         equals n (one list; kept for callers that split it)
//   D.orbitAt(plan, t)  where the swarm is at deck time t: {phase (radians round the arena), tilt, dir}
//
// v2.1, the reveal: a swarm of free dots orbits the object round the build arena. Its speed comes from the tempo (a lap
// every two bars), a build speeds it up, silence slows it, a phrase boundary reverses it and changes its tilt. As it
// passes it deposits dots into the object from wherever it is: kicks are large peel-off bursts, snares seed a new region,
// hats are a fine trickle, the melody and harmony a steady one. Targets are taken near the swarm's angle, interior first and
// scattered, silhouette points last, so the shape cannot be named until late. Nothing deposits in silence. Which point a
// deposit takes is revealOrder's alone: replace that function to change how an object reveals itself.
globalThis.NOBODY_VIS = globalThis.NOBODY_VIS || {};
NOBODY_VIS.apparitionDrive = (() => {
  const { min, max, abs, floor, ceil, round } = Math;
  const clamp = (x, a = 0, b = 1) => min(b, max(a, x));
  const smooth = (x) => ((x = clamp(x)), x * x * (3 - 2 * x));
  const O = () => NOBODY_VIS.apparitionObjects;
  const MIN_SECTION = 6; // seconds: shorter ones merge into a neighbour, so a half is always free by the time it is reused
  const SILENT = 0.12; // mix.level under this (about -53 dB) is silence: nothing builds while it lasts
  // a deposit needs a little more than that, read at the moment the lock is stored (float32): a sound right at the
  // threshold never rounds into silence
  const SOUNDING = SILENT + 0.005;
  const audible = (F, t) => F.at('mix.level', t) >= SOUNDING && F.at('mix.level', Math.fround(t)) >= SOUNDING;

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
    for (const [name, w, kind] of [['kick', 1, 1], ['snare', 0.85, 2], ['hat', 0.3, 3]]) for (const e of F.events(name)) out.push([e[0], (e[1] ?? 0.6) * w, kind]);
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

  // the swarm's path, sampled at 20 Hz over the song: phase (radians, cumulative), tilt (radians) and direction
  const ORATE = 20;
  function orbit(F, sections, dur, meta) {
    const m = ceil(dur * ORATE) + 2,
      phase = new Float32Array(m),
      tilt = new Float32Array(m),
      dir = new Int8Array(m);
    const tempo = F?.tempo || (F ? null : meta.bpm) || null;
    const lap = tempo ? (2 * 4 * 60) / tempo : 9; // one lap every two bars; a beatless song circles every nine seconds
    const phrases = (F?.events('phrases') || []).map((x) => (Array.isArray(x) ? x[0] : x));
    let ph = 0,
      tl = 0,
      pi = 0,
      si = 0;
    for (let i = 0; i < m; i++) {
      const t = i / ORATE;
      while (pi < phrases.length && phrases[pi] <= t) pi++;
      while (si < sections.length - 1 && sections[si].end <= t) si++;
      // a phrase boundary (or, without a grid, a section) reverses the swarm and sets a new tilt
      const turn = phrases.length ? pi : si;
      const d = turn % 2 ? -1 : 1;
      const want = (hashNum(meta.slug || F?.slug || 'x', turn, 'tilt') - 0.5) * 0.5; // the ring's roll, -0.25..0.25 rad
      tl += (want - tl) * 0.04;
      const sec = sections[si],
        build = sec && sec.label === 'build' ? (t - sec.t) / max(1, sec.end - sec.t) : 0;
      const level = F && F.has('mix.level') ? F.at('mix.level', t) : 0.6;
      const speed = (1 + 1.2 * build) * (level < SILENT ? 0.25 : 1); // silence slows it; any audible passage runs at tempo
      ph += (d * speed * 2 * Math.PI) / lap / ORATE;
      phase[i] = ph;
      tilt[i] = tl;
      dir[i] = d;
    }
    const zero = F && F.events('beats').length ? (Array.isArray(F.events('beats')[0]) ? F.events('beats')[0][0] : F.events('beats')[0]) : 0;
    return { phase, tilt, dir, lap, zero };
  }
  function orbitAt(p, t) {
    const o = p.orbit,
      x = clamp(t * ORATE, 0, o.phase.length - 1),
      i = floor(x),
      j = min(o.phase.length - 1, i + 1),
      f = x - i;
    return { phase: o.phase[i] + (o.phase[j] - o.phase[i]) * f, tilt: o.tilt[i] + (o.tilt[j] - o.tilt[i]) * f, dir: o.dir[i] };
  }
  // the swarm's ring round one object, in the object's own units (the scene multiplies by the same scale it draws the
  // object with, so one screen-space angle serves both the swarm and the choice of targets). The ring hugs the object's
  // box: a tall object gets a tall ring, a wide one a wide ring; it is rolled a little, and its lower half is the near side.
  function ringOf(built) {
    const m = max(built.w, built.h);
    return { rx: 0.62 * built.w + 0.12 * m, ry: 0.58 * built.h + 0.12 * m };
  }
  // an object's ring shape (ry / rx) from a small build of it: the shape does not depend on how many points it has
  const aspects = new Map();
  function aspectOf(name) {
    if (!aspects.has(name)) {
      const r = ringOf(O().build(name, 1500));
      aspects.set(name, r.ry / r.rx);
    }
    return aspects.get(name);
  }
  // a point on the ring at screen angle theta: the ring hugs the object's box; a phrase's "tilt" stretches it one way or
  // the other; positive y is the near side
  function ringAt(theta, tilt, ring) {
    const rx = ring.rx * (1 + tilt),
      ry = ring.ry * (1 - tilt),
      c = Math.cos(theta),
      s = Math.sin(theta),
      r = 1 / Math.sqrt((c * c) / (rx * rx) + (s * s) / (ry * ry));
    return [c * r, s * r];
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
    const dur = (F && F.duration) || meta.duration || 180;
    return {
      orbit: orbit(F, list, dur, meta),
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
    for (let i = 0; i < m; i++) sound[i] = !hasMix || audible(F, t0 + i / rate) ? 1 : 0;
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
    return { A, D, rate, t0, m, none, sound };
  }
  const crossing = (arr, level, from = 0) => {
    // first index with arr[i] >= level; the search resumes from the last answer because levels only rise
    let i = from;
    while (i < arr.length - 1 && arr[i] < level - 1e-9) i++;
    return i;
  };

  // an object as it faces the viewer: its silhouette band, and scattered clumps that cover the rest of it.
  //   edge[k]   1 for the silhouette band. The band is found on a grid fine enough that it holds at most 28% of the points
  //             (thin shapes get a finer grid; if even that is not enough, the most exposed band points are kept as edge)
  //   clump[k]  which clump an interior point belongs to (-1 for an edge point): clumps are Voronoi patches round
  //             blue-noise seeds, so they sit at every depth and all over the object, not in its core
  //   dist[k]   distance from its clump's seed (a clump grows locally, from its seed outwards)
  //   angle[k]  screen angle round the object's centre (y down), the same space as the swarm's
  //   seedAngle[c], seeds   each clump's seed angle, and how many clumps
  function shapeOf(built) {
    if (built._shape) return built._shape;
    const n = built.n,
      pos = built.pos,
      W = max(1e-6, built.w),
      Hh = max(1e-6, built.h);
    const px = (k) => pos[k * 3],
      py = (k) => -pos[k * 3 + 1];
    let edge = null,
      exposure = null;
    for (let G = 44; ; G = round(G * 1.3)) {
      const size = max(W, Hh) / G,
        gx = (k) => floor((px(k) + W / 2) / size),
        gy = (k) => floor((py(k) + Hh / 2) / size);
      let occ = new Set();
      for (let k = 0; k < n; k++) occ.add(gx(k) * 8192 + gy(k));
      // close pinholes that sparse sampling leaves inside a surface
      const filled = new Set(occ);
      for (const c of occ) {
        const x = Math.floor(c / 8192),
          y = c % 8192;
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const nc = (x + dx) * 8192 + (y + dy);
          if (filled.has(nc)) continue;
          let around = 0;
          for (let ey = -1; ey <= 1; ey++) for (let ex = -1; ex <= 1; ex++) if (occ.has((x + dx + ex) * 8192 + (y + dy + ey))) around++;
          if (around >= 6) filled.add(nc);
        }
      }
      occ = filled;
      const e = new Uint8Array(n),
        ex = new Uint8Array(n);
      let count = 0;
      for (let k = 0; k < n; k++) {
        const x = gx(k),
          y = gy(k);
        let open = 0;
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (!occ.has((x + dx) * 8192 + (y + dy))) open++;
        ex[k] = open;
        if (open) (e[k] = 1), count++;
      }
      edge = e;
      exposure = ex;
      if (count <= 0.28 * n || G > 150) break;
    }
    let edges = 0;
    for (let k = 0; k < n; k++) edges += edge[k];
    if (edges > 0.28 * n) {
      // still too many (a very thin object): only the most exposed band points stay edge
      const band = [];
      for (let k = 0; k < n; k++) if (edge[k]) band.push(k);
      const tie = (k) => (Math.imul(k + 1, 2654435761) >>> 0) / 4294967296;
      band.sort((a, b) => exposure[b] - exposure[a] || tie(a) - tie(b));
      const keep = floor(0.28 * n);
      for (let j = keep; j < band.length; j++) edge[band[j]] = 0;
    }
    const angle = new Float32Array(n);
    for (let k = 0; k < n; k++) angle[k] = Math.atan2(py(k), px(k));
    // blue-noise seeds over the interior: dart throwing in a fixed hashed order with a minimum spacing
    const inner = [];
    for (let k = 0; k < n; k++) if (!edge[k]) inner.push(k);
    // few, large clumps: a handful of separate pieces at a time says little about the whole (and on a thin shape many small
    // ones would trace its skeleton early)
    const M = min(24, max(8, round(inner.length / 1500)));
    const rmin = Math.sqrt((W * Hh) / M) * 0.62;
    const order = (k) => (Math.imul(k + 7, 2246822519) >>> 0) / 4294967296;
    const trial = inner.slice().sort((a, b) => order(a) - order(b));
    const seeds = [];
    for (let pass = 0; pass < 4 && seeds.length < M; pass++) {
      const r2 = (rmin * (1 - pass * 0.25)) ** 2;
      for (const k of trial) {
        if (seeds.length >= M) break;
        let ok = true;
        for (const q of seeds) if ((px(q) - px(k)) ** 2 + (py(q) - py(k)) ** 2 < r2) (ok = false);
        if (ok && !seeds.includes(k)) seeds.push(k);
      }
    }
    const clump = new Int16Array(n).fill(-1),
      dist = new Float32Array(n);
    for (const k of inner) {
      let best = 0,
        bd = Infinity;
      for (let c = 0; c < seeds.length; c++) {
        const d = (px(seeds[c]) - px(k)) ** 2 + (py(seeds[c]) - py(k)) ** 2;
        if (d < bd) (bd = d), (best = c);
      }
      clump[k] = best;
      dist[k] = Math.sqrt(bd);
    }
    const seedAngle = Float32Array.from(seeds, (k) => angle[k]);
    const seedXY = Float32Array.from(seeds.flatMap((k) => [px(k) / max(W, Hh), py(k) / max(W, Hh)]));
    return (built._shape = { edge, clump, dist, angle, seedAngle, seedXY, seeds: seeds.length });
  }

  // THE REVEAL ORDER: which point the next deposit takes. This is the one piece to replace to change how an object
  // reveals itself; everything else in layout (which dots are kept, when deposits happen, where the swarm is, how long a
  // deposit may wait for it) does not depend on it. revealOrder(built, keep, isEdge, sec) returns
  //   interior(theta, kind, q, strict)  the next interior point for the swarm at screen angle theta; kind is the event's
  //                                     (0 trickle, 1 kick, 2 snare, 3 hat), q the dot's index within the event.
  //                                     -2: nothing faces the swarm and strict was asked (the deposit waits), -1: none left
  //   outline(theta, strict)            the same for the outline, which layout asks for only once 70% of the kept dots
  //                                     are in
  //   waiting(outlineNow)               Float32Array(32): how much is left by angle (bin b covers -pi + b * 2pi/32), so
  //                                     the swarm lingers where the next deposits are
  // This one (loop 2): the interior grows as scattered clumps, one or two pieces at a time near the swarm, each from its
  // seed outwards; the outline last.
  function revealOrder(built, keep, isEdge, sec) {
    const n = built.n,
      { clump, dist, angle, seedAngle, seedXY, seeds } = shapeOf(built);
    const C = seeds,
      pool = Array.from({ length: C }, () => []),
      rim = [];
    const off = (a, b) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));
    for (let k = 0; k < n; k++) {
      if (!keep[k]) continue;
      if (isEdge[k]) rim.push(k);
      else if (clump[k] >= 0) pool[clump[k]].push(k);
    }
    const jit = new Float32Array(n);
    for (let k = 0; k < n; k++) if (keep[k]) jit[k] = 1 + 0.15 * (((Math.imul(k + sec.i * 977 + 13, 2654435761) >>> 0) % 10007) / 10007);
    for (const q of pool) q.sort((a, b) => dist[b] * jit[b] - dist[a] * jit[a]);
    for (let k = 0; k < n; k++) {
      if (!keep[k] || isEdge[k] || clump[k] >= 0) continue;
      // a band point over the cap: it waits at the far end of the clump whose seed is nearest it in angle
      let best = 0,
        bd = Infinity;
      for (let c = 0; c < C; c++) {
        const d = off(angle[k], seedAngle[c]);
        if (d < bd) (bd = d), (best = c);
      }
      pool[best].unshift(k);
    }
    // where each clump's remaining points lie round the centre (16 bins), kept up to date as points are taken
    const AB = 16,
      abin = (a) => (((floor(((a + Math.PI) / (2 * Math.PI)) * AB) % AB) + AB) % AB),
      binMid = Float32Array.from({ length: AB }, (_, b) => -Math.PI + ((b + 0.5) / AB) * 2 * Math.PI),
      spread = Array.from({ length: C }, () => new Float32Array(AB));
    for (let c = 0; c < C; c++) for (const k of pool[c]) spread[c][abin(angle[k])]++;
    // how far, on average, a clump's remaining points are from the swarm's angle
    const away = (c, theta) => {
      let sum = 0,
        cnt = 0;
      for (let b = 0; b < AB; b++) if (spread[c][b]) (sum += spread[c][b] * off(binMid[b], theta)), (cnt += spread[c][b]);
      return cnt ? sum / cnt : Infinity;
    };
    const started = new Uint8Array(C);
    let current = -1,
      salt = 0,
      c = -1;
    // how far a clump's seed is from every clump already started (a new piece opens away from the others)
    const apart = (c) => {
      let m = Infinity;
      for (let o = 0; o < C; o++) if (started[o]) m = Math.min(m, Math.hypot(seedXY[c * 2] - seedXY[o * 2], seedXY[c * 2 + 1] - seedXY[o * 2 + 1]));
      return m === Infinity ? 1 : m;
    };
    const openNow = () => {
      let n2 = 0;
      for (let c = 0; c < C; c++) if (started[c] && pool[c].length) n2++;
      return n2;
    };
    // the clump to deposit into. Pieces grow one or two at a time: an open clump near the swarm takes the deposit; a new
    // clump opens only when none of the open ones is near the swarm (or a snare asks for a new region and fewer than three
    // are open), and it opens as far as it can from the pieces already there. Always near the swarm's angle, widening
    // only when nothing is left there.
    const chooseClump = (theta, kind, salt) => {
      const wantNew = kind === 2 && openNow() < 3;
      for (let w = 0.61; w <= Math.PI + 0.3; w += 0.26) {
        let best = -1,
          score = Infinity;
        for (let c = 0; c < C; c++) {
          if (!pool[c].length || !started[c] || wantNew) continue;
          const d = away(c, theta);
          if (d > w) continue;
          const sc = d + (c === current ? -0.2 : 0);
          if (sc < score) (score = sc), (best = c);
        }
        if (best >= 0) return best;
        // no open piece near the swarm: a new one opens near it rather than a far piece taking the deposit
        if (openNow() < 4 || wantNew || w <= 0.9) {
          for (let c = 0; c < C; c++) {
            if (!pool[c].length || started[c]) continue;
            const d = away(c, theta);
            if (d > w) continue;
            const rnd = ((Math.imul((c + 1) * 40503 + salt * 2654435761 + sec.i * 977, 2246822519) >>> 0) % 10007) / 10007;
            const sc = d - 1.2 * apart(c) + 0.2 * rnd;
            if (sc < score) (score = sc), (best = c);
          }
          if (best >= 0) return best;
        }
      }
      // nothing near: the nearest clump with anything left
      let best = -1,
        bd = Infinity;
      for (let c = 0; c < C; c++) if (pool[c].length && away(c, theta) < bd) (bd = away(c, theta)), (best = c);
      return best;
    };
    // what is left by angle, for the swarm's lingering (32 bins)
    const TB = 32,
      tbin = (a) => (((floor(((a + Math.PI) / (2 * Math.PI)) * TB) % TB) + TB) % TB),
      remI = new Float32Array(TB),
      remR = new Float32Array(TB);
    for (let c = 0; c < C; c++) for (const k of pool[c]) remI[tbin(angle[k])]++;
    for (const k of rim) remR[tbin(angle[k])]++;
    const interior = (theta, kind, q, strict) => {
      // a hat sprinkles: each of its dots may land in a different clump near the swarm
      if (q === 0 || c < 0 || !pool[c].length || kind === 3) c = chooseClump(theta, q === 0 ? kind : kind === 3 ? 3 : 0, salt++);
      if (c < 0) return -1;
      // the clump grows from its seed outwards, leaning towards the swarm: of the next 64 points out from the seed, the
      // one nearest the swarm's angle
      const pl = pool[c],
        lo = Math.max(0, pl.length - 64);
      let bi = pl.length - 1,
        bd = Infinity;
      for (let j = pl.length - 1; j >= lo; j--) {
        const d = off(angle[pl[j]], theta);
        if (d < bd) (bd = d), (bi = j);
      }
      if (strict && bd > Math.PI / 2) return -2;
      const k = pl[bi];
      pl[bi] = pl[pl.length - 1];
      pl.pop();
      spread[c][abin(angle[k])]--;
      remI[tbin(angle[k])]--;
      started[c] = 1;
      if (kind === 0) current = c;
      return k;
    };
    // the outline in 64 angle buckets, each in a shuffled order; a pick takes from the bucket nearest the swarm
    const RB = 64,
      rims = Array.from({ length: RB }, () => []);
    const bucket = (a) => (((floor(((a + Math.PI) / (2 * Math.PI)) * RB) % RB) + RB) % RB);
    const jitOf = (k) => (Math.imul(k + 31, 2246822519) >>> 0) / 4294967296;
    for (const k of rim) rims[bucket(angle[k])].push(k);
    for (const r of rims) r.sort((a, b) => jitOf(a) - jitOf(b));
    const outline = (theta, strict) => {
      const b0 = bucket(theta);
      for (let r = 0; r <= RB / 2; r++) {
        // the same wait as the inside: nothing of the outline within a quarter turn of the swarm
        if (strict && r > RB / 4) return -2;
        for (const sg of r ? [1, -1] : [1]) {
          const q = rims[(b0 + sg * r + RB) % RB];
          if (q.length) {
            const k = q.pop();
            remR[tbin(angle[k])]--;
            return k;
          }
        }
      }
      return -1;
    };
    const waiting = (outlineNow) => Float32Array.from(outlineNow ? remR : remI, (v) => max(0, v));
    return { interior, outline, waiting };
  }

  // the deposits of one section's object, in time order
  function layout(F, p, si, built) {
    const sec = p.sections[si],
      n = built.n,
      slug = p.slug;
    const uni = (k, salt) => hashNum(slug, sec.i * 100003 + k, salt);
    const act = F ? activity(F, p, sec) : null;
    const { edge } = shapeOf(built);
    // which points this object keeps is decided first, so every limit below counts kept dots. On a track with a pulse
    // bass.slow sets how solid the object is; a beatless one takes it from the mix (the bass stays out of it)
    const body = !F
      ? 0.6
      : p.beatless
        ? 0.6 * meanChannel(F, 'mix.slow', sec.t, sec.end) + 0.2
        : max(meanChannel(F, 'bass.slow', sec.t, sec.end), 0.6 * meanChannel(F, 'mix.slow', sec.t, sec.end));
    const dens = 0.5 + 0.5 * smooth(body ** 0.85);
    const keep = new Uint8Array(n);
    let total = 0;
    for (let k = 0; k < n; k++) if (uni(k, 'd') <= dens) (keep[k] = 1), total++;
    // the outline is at most 30% of the kept dots (a random cull can push it over: the surplus goes in with the interior)
    const isEdge = new Uint8Array(n),
      edgeCap = floor(total * 0.3);
    let marked = 0;
    for (let k = 0; k < n; k++) if (keep[k] && edge[k] && marked < edgeCap) (isEdge[k] = 1), marked++;
    const interiorTotal = total - marked;
    // the hits: drums that sound at their own moment (mix.level at the hit itself, not at a rounded sample)
    const hits = [];
    if (act && p.pulse && F.has('mix.level'))
      for (const e of p.drums) if (e[0] >= sec.t && e[0] < sec.end && audible(F, min(e[0], sec.end - 1e-3))) hits.push(e);
    const hitShare = hits.length >= 4 ? 0.34 : 0;
    const byHits = round(total * hitShare),
      trickle = total - byHits;
    const events = [];
    let at = 0;
    for (let j = 0; j < trickle; j++) {
      const ratio = (j + 1) / trickle;
      let t;
      if (!act) t = sec.t + ratio * (sec.end - sec.t) * 0.995;
      else if (act.none) t = Infinity;
      else {
        at = crossing(act.A, ratio, at);
        t = act.t0 + at / act.rate;
      }
      events.push([t, 0, 1]);
    }
    if (byHits) {
      const wsum = hits.reduce((a, e) => a + e[1], 0);
      let acc = 0,
        given = 0;
      for (const e of hits) {
        acc += e[1];
        const upto = round((byHits * acc) / wsum),
          count = upto - given;
        given = upto;
        if (count > 0) events.push([e[0], e[2], count]);
      }
    }
    events.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    // which point each deposit takes: see revealOrder
    const order = revealOrder(built, keep, isEdge, sec);
    const point = [],
      lockT = [],
      hue = [],
      tone = [],
      kinds = [],
      edges = [];
    let done = 0,
      owed = 0,
      lastT = sec.t;
    // the swarm's track through the section, worked out with the deposits. Every window (a lap: two bars, or nine seconds
    // on a beatless song, cut where the swarm reverses and at the section's ends) starts and ends at the orbit's plain
    // phase, so the lap time holds and the track joins the next section's without a jump; inside a window the swarm
    // lingers where the next deposits are waiting. theta[i] is its screen angle at sec.t + i / 20 s; the scene draws it.
    const RATE = 20,
      steps = max(2, ceil((sec.end - sec.t) * RATE) + 1),
      theta = new Float32Array(steps),
      TB = 32,
      tbin = (a) => (((floor(((a + Math.PI) / (2 * Math.PI)) * TB) % TB) + TB) % TB);
    let th = 0,
      ei = 0;
    // a deposit the swarm cannot make from where it is (nothing left faces it) is owed, and paid on the next
    // hits once it faces the rest again: a few extra a hit, and never less than its share of the time left, so the object
    // still fills on the music and on time, with no burst
    const deposit = (t, kind, count, last) => {
      const [h, sat] = matter(p, F?.chord(t));
      const pay = last ? owed : Math.min(owed, max(2, 2 * count, ceil((owed * max(0, t - lastT)) / max(1e-3, sec.end - t))));
      lastT = t;
      count += pay;
      owed -= pay;
      // in the section's last half lap the swarm will not come round again: what is owed is paid from where it is
      const wait = !last && t < sec.end - 0.5 * p.orbit.lap;
      for (let q = 0; q < count; q++) {
        // the interior first; the outline only once 70% or more of the kept dots are in
        const k = done < interiorTotal ? order.interior(th, kind, q, wait) : order.outline(th, wait);
        if (k === -2) {
          owed += count - q;
          break;
        }
        if (k < 0) break;
        done++;
        point.push(k);
        lockT.push(min(t, sec.end - 1e-3));
        hue.push(h);
        tone.push(sat);
        kinds.push(kind);
        edges.push(isEdge[k]);
      }
    };
    // the nominal track: the orbit's phase projected onto this object's ring (a tall ring spends its time near the top and
    // bottom, where a tall object's matter is). Over the section's first lap the ring's shape blends in from the previous
    // object's, so the angle carries straight on across the boundary.
    const ringNow = ringOf(built),
      aspectHere = ringNow.ry / ringNow.rx,
      aspectBefore = si > 0 ? aspectOf(p.sections[si - 1].object) : aspectHere;
    const barLen = p.orbit.lap,
      phaseAt = (t) => {
        const o = orbitAt(p, t),
          s2 = Math.min(1, Math.max(0, (t - sec.t) / p.orbit.lap)),
          a = (aspectBefore * (1 - s2) + aspectHere * s2) * ((1 - o.tilt) / (1 + o.tilt));
        let d = Math.atan2(a * Math.sin(o.phase), Math.cos(o.phase)) - Math.atan2(Math.sin(o.phase), Math.cos(o.phase));
        if (d > Math.PI) d -= 2 * Math.PI;
        if (d < -Math.PI) d += 2 * Math.PI;
        return o.phase + d;
      };
    const marks = [0];
    for (let i = 1; i < steps - 1; i++) {
      const t = sec.t + i / RATE;
      const crossBar = Math.floor((t - p.orbit.zero) / barLen) !== Math.floor((t - 1 / RATE - p.orbit.zero) / barLen);
      const turn = orbitAt(p, t).dir !== orbitAt(p, t - 1 / RATE).dir;
      if (crossBar || turn) marks.push(i);
    }
    marks.push(steps - 1);
    // where the next deposits wait, by angle
    const weights = () => order.waiting(done >= interiorTotal);
    const K = 48,
      cum = new Float64Array(K + 1);
    for (let w = 0; w + 1 < marks.length; w++) {
      const a = marks[w],
        b = marks[w + 1],
        end = phaseAt(sec.t + b / RATE);
      th = phaseAt(sec.t + a / RATE);
      for (let i = a; i < b; i++) {
        const t = sec.t + i / RATE;
        theta[i] = th;
        while (ei < events.length && events[ei][0] < t + 1 / RATE) {
          const [et, kind, count] = events[ei++];
          if (Number.isFinite(et)) deposit(et, kind, count);
        }
        // the rest of the window's travel, re-planned every step: the share of the remaining time this step stands for is
        // spent along the remaining arc in proportion to what is waiting there
        const rest = end - th,
          nominalLeft = end - phaseAt(t);
        const share = Math.abs(nominalLeft) > 1e-9 ? Math.min(1, Math.max(0, (phaseAt(t + 1 / RATE) - phaseAt(t)) / nominalLeft)) : 1;
        if (Math.abs(rest) < 1e-9) continue;
        const wq = weights();
        let all = 0;
        for (let q = 0; q < TB; q++) all += wq[q];
        const mean = all / TB || 1;
        for (let q = 0; q < K; q++) cum[q + 1] = cum[q] + Math.min(20, Math.max(0.06, wq[tbin(th + (rest * (q + 0.5)) / K)] / mean));
        const want = share * cum[K];
        let q = 0;
        while (q < K - 1 && cum[q + 1] < want) q++;
        const f = (want - cum[q]) / Math.max(1e-9, cum[q + 1] - cum[q]);
        // never more than 30 degrees a step (600 a second) while the window has time left: it hurries, it does not jump
        const move = (rest * (q + Math.min(1, Math.max(0, f)))) / K,
          slack = 0.52 * (b - i - 1);
        th = Math.max(end - slack, Math.min(end + slack, th + Math.max(-0.52, Math.min(0.52, move))));
      }
    }
    theta[steps - 1] = phaseAt(sec.t + (steps - 1) / RATE);
    while (ei < events.length) {
      const [et, kind, count] = events[ei++];
      if (Number.isFinite(et)) deposit(et, kind, count);
    }
    // whatever is still owed goes in on the last deposit's moment (it was sounding)
    if (owed > 0) deposit(lastT, 0, 0, true);
    return {
      n: point.length,
      nR: point.length,
      point: Int32Array.from(point),
      lockT: Float32Array.from(lockT),
      kind: Uint8Array.from(kinds),
      edge: Uint8Array.from(edges),
      hue: Float32Array.from(hue),
      tone: Float32Array.from(tone),
      theta,
      thetaRate: RATE,
      section: sec
    };
  }
  // the swarm's screen angle at deck time t, from a layout's track (held at its ends)
  function thetaAt(lay, t) {
    const x = (t - lay.section.t) * lay.thetaRate,
      i = Math.max(0, Math.min(lay.theta.length - 2, Math.floor(x))),
      f = Math.max(0, Math.min(1, x - i));
    return lay.theta[i] + (lay.theta[i + 1] - lay.theta[i]) * f;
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
  return { plan, layout, lockedAt, sectionAt, drumEvents, matter, orbitAt, ringOf, ringAt, thetaAt, shapeOf, MIN_SECTION };
})();
