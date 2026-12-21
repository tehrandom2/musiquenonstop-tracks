// The station and standalone renderer share the light, sea state and Canvas projection.
globalThis.NOBODY_VIS = globalThis.NOBODY_VIS || {};
NOBODY_VIS.blackwater = (() => {
  const clamp = (x) => Math.min(1, Math.max(0, x));
  const ease = (x) => {
    x = clamp(x);
    return x * x * (3 - 2 * x);
  };
  const horizon = 0.456;
  const random = (seed) => () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  function weather(t = {}) {
    const seed = Array.from(String(t.seed ?? t.slug ?? 'ocean')).reduce(
      (n, x) => Math.imul(n ^ x.charCodeAt(0), 16777619) >>> 0,
      2166136261
    );
    const r = random(seed),
      n = t.numbers || {};
    return {
      seed,
      sun: 0.28 + 0.44 * r(),
      radius: 0.066 + 0.087 * r(),
      phase: r(),
      hue: Math.floor(360 * r()),
      chop: 0.55 + 0.55 * clamp((n.onsets_per_s ?? 3) / 5) + 0.25 * r(),
      depth: 0.65 + 0.6 * clamp((n.boominess_pct ?? 18) / 50),
      haze: 0.3 + 0.7 * r(),
      sparkle: clamp((n.brightness_pct ?? 3) / 6),
      wind: (r() - 0.5) * 0.9,
      threshold: 0.162 + clamp((n.lufs ?? -16) + 17) * 0.027
    };
  }
  // Weight luminous saturated pixels more than dark background or white lettering.
  function sample(img, fallback) {
    const cv = document.createElement('canvas');
    cv.width = cv.height = 40;
    const g = cv.getContext('2d');
    g.drawImage(img, 0, 0, 40, 40);
    const p = g.getImageData(0, 0, 40, 40).data,
      bins = new Float32Array(36);
    for (let i = 0; i < p.length; i += 4) {
      const a = p[i],
        b = p[i + 1],
        c = p[i + 2],
        v = Math.max(a, b, c),
        d = v - Math.min(a, b, c);
      if (d < 15) continue;
      const angle = v === a ? (b - c) / d : v === b ? 2 + (c - a) / d : 4 + (a - b) / d;
      bins[(36 + Math.round(angle * 6)) % 36] += d * v;
    }
    const max = Math.max(...bins);
    return max ? bins.indexOf(max) * 10 : fallback;
  }
  const tempo = (t) => Math.max(30, Math.min(300, +t.bpm || +t.numbers?.tempo_bpm || 100));
  // A 12 kHz decode lets us see either side of a downbeat before it plays.
  // Keep 10 ms envelopes only. Fold to 1 ms blocks for the five low DFT bins.
  function envelopes(audio) {
    const left = audio.getChannelData(0),
      right = audio.getChannelData(audio.numberOfChannels - 1);
    const size = Math.floor(left.length / 12);
    const mean = new Float32Array(size),
      power = new Float32Array(size),
      edge = new Float32Array(size);
    let prev = 0;
    for (let i = 0, j = 0; i < size; i++) {
      let sum = 0,
        sq = 0,
        hi = 0;
      for (let k = 0; k < 12; k++, j++) {
        const x = (left[j] + right[j]) * 0.5;
        sum += x;
        sq += x * x;
        hi += (x - prev) ** 2;
        prev = x;
      }
      mean[i] = sum / 12;
      power[i] = sq / 12;
      edge[i] = hi / 12;
    }
    const n = Math.floor(size / 10);

    const low = new Float32Array(n),
      deep = new Float32Array(n),
      level = new Float32Array(n),
      bright = new Float32Array(n);
    const win = Float32Array.from({ length: 40 }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * (i + 0.5)) / 40));
    const coeff = [1, 2, 3, 4, 5].map((k) => 2 * Math.cos((k * Math.PI) / 20));
    for (let i = 2; i < n - 2; i++) {
      let total = 0,
        hi = 0,
        bass = 0,
        sub = 0;
      const start = i * 10 - 20;
      for (let j = 0; j < 40; j++) {
        total += power[start + j] * win[j] ** 2;
        hi += edge[start + j] * win[j] ** 2;
      }
      coeff.forEach((c, k) => {
        let a = 0,
          b = 0;
        for (let j = 0; j < 40; j++) {
          const z = mean[start + j] * win[j] + c * a - b;
          b = a;
          a = z;
        }
        const power = a * a + b * b - c * a * b;
        bass += power;
        if (k < 3) sub += power;
      });
      low[i] = Math.sqrt(bass / 300);
      deep[i] = Math.sqrt(sub / 300);
      level[i] = Math.sqrt(total / 15);
      bright[i] = Math.sqrt(hi / 15);
    }
    return { low, deep, level, bright };
  }
  // Thresholds for the drum shape, tuned on rendered tracks (site/tools/motion-replay.mjs).
  const DRUM = { from: 0.35, to: 0.6, decay: 0.7, click: 0.08, strong: 0.5, fresh: 0.5, deep: 0.6, span: 2, company: 2, lockout: 10 };
  function score(audio, track, bands = envelopes(audio)) {
    const { low, deep, level, bright } = bands;
    const n = low.length;
    if (n < 100) return null;
    const peak = (a) => Math.max(0.0001, a.slice().sort()[Math.floor(n * 0.95)]);
    const ref = peak(level),
      air = peak(bright);
    // Find the most persistent attack phase, then choose the strongest of
    // four beat positions. Bright attacks help time a beat but cannot fire it.
    const period = 6000 / tempo(track);
    const phases = new Float32Array(48);
    for (let i = 5; i < n; i++) {
      const attack =
        Math.max(0, (level[i] - level[i - 5]) / ref) + 0.65 * Math.max(0, (bright[i] - bright[i - 5]) / air);
      const phase = Math.round((i / period) * 48) % 48;
      phases[phase] += Math.min(1, attack) ** 2;
    }
    const weights = phases.map((v, i) => v + phases[(i + 47) % 48] + phases[(i + 1) % 48]);
    const offset = (weights.indexOf(Math.max(...weights)) / 48 - 0.02) * period;
    const beats = [],
      meter = [0, 0, 0, 0];
    for (let i = 0; offset + i * period < n; i++) {
      const at = offset + i * period;
      let floor = Infinity,
        top = 0,
        peak = 0,
        hit = 0,
        sub = 0,
        shine = Infinity;
      for (let j = Math.max(0, Math.round(at - 0.29 * period)); j < Math.min(n, at + period); j++) {
        if (j < at - 0.045 * period) {
          floor = Math.min(floor, low[j]);
          shine = Math.min(shine, bright[j]);
        } else if (j < at + 0.3 * period) {
          if (low[j] > top) {
            top = low[j];
            peak = j;
          }
          hit = Math.max(hit, low[j] - (low[j - 5] || 0));
        }
        if (j >= at) sub += low[j] ** 2;
      }
      // Require both a fast transient and a rise above the pre-beat
      // floor. This rejects sustained bass and high-only percussion.
      const kick = at >= 0.3 * period && top > 0.38 * ref && top - floor > 0.24 * ref && hit > 0.12 * ref;
      beats.push({
        time: at / 100,
        kick,
        sub: Math.sqrt(sub / period) / ref
      });
      meter[i % 4] += Number(kick) + Math.min(2, hit / ref);
    }
    // Rings follow drums, found on the 10 ms frames and not on the beat grid, so a syncopated or drifting kick still
    // sends one. A drum onset is a low peak that stands well above its own floor with a broadband click beside it.
    // It either lets go of its low end (decay measured against that floor, so a drone under it does not count) or arrives
    // with a strong click and fresh energy, which keeps a long 808 tail. A lone accent is a note unless the sub leads it.
    const frames = [];
    const tailFrom = Math.round(DRUM.from * period),
      tailTo = Math.round(DRUM.to * period);
    for (let i = 30; i < n - tailTo - 2; i++) {
      let peak = true,
        floor = Infinity,
        shine = Infinity,
        click = 0;
      for (let j = i - 6; j <= i + 6; j++) if (low[j] > low[i] || (j > i && low[j] === low[i])) peak = false;
      if (!peak || low[i] <= 0.38 * ref || low[i] - low[i - 6] <= 0.12 * ref) continue;
      for (let j = i - 30; j <= i - 8; j++) {
        floor = Math.min(floor, low[j]);
        shine = Math.min(shine, bright[j]);
      }
      const rise = low[i] - floor;
      if (rise <= 0.24 * ref) continue;
      for (let j = i - 3; j <= i + 1; j++) click = Math.max(click, bright[j]);
      const edge = (click - shine) / air;
      if (edge <= DRUM.click) continue;
      let tail = 0;
      for (let j = i + tailFrom; j <= i + tailTo; j++) tail += low[j];
      const decay = Math.max(0, tail / (tailTo - tailFrom + 1) - floor) / rise;
      const fresh = edge > DRUM.strong && rise > DRUM.fresh * ref;
      if (decay > DRUM.decay && !fresh) continue;
      frames.push({ i, deep: deep[i] / low[i] });
    }
    const hits = [];
    let previousHit = -Infinity;
    frames.forEach((f, k) => {
      if (f.i - previousHit < DRUM.lockout) return;
      let near = 0;
      for (const g of frames) if (g !== f && Math.abs(g.i - f.i) <= DRUM.span * period) near++;
      if (f.deep >= DRUM.deep || near >= DRUM.company) {
        hits.push((f.i - 5) / 100);
        previousHit = f.i;
      }
    });
    const first = meter.indexOf(Math.max(...meter));
    // Count four-bar groups from the start of each bass passage. A thin
    // bar resets the count, so a break can change where the next one lands.
    const bassBars = [];
    for (let i = first; i + 3 < beats.length; i += 4) {
      const power = beats.slice(i, i + 4).reduce((sum, b) => sum + b.sub ** 2, 0) / 4;
      bassBars.push(power >= 0.3 ** 2);
    }
    const drops = [];
    let start = 0;
    for (let i = 0; i + 1 < bassBars.length; i++) {
      if (!bassBars[i]) {
        start = i + 1;
        continue;
      }
      // The opening kick needs two bars of bass behind it. Skip isolated
      // hits without moving the count to a later beat.
      const downbeat = beats[first + 4 * i];
      if ((i - start) % 4 === 0 && downbeat.kick && bassBars[i + 1]) {
        downbeat.drop = true;
        drops.push(downbeat.time);
      }
    }
    return { origin: offset / 100, first, beats, drops, hits };
  }
  function sea() {
    const s = { time: 0, grab: 0, head: 0.5, hold: 0, fall: 0, touches: 0, calm: true };
    // A new track or a seek leaves these alone: the sea carries what it was doing into the next moment.
    s.power = s.bass = s.high = s.vocal = s.swell = 0;
    let low = 0;
    let previous, lastRing, period, hasVoice, bassFloor, highFloor, trend, armed, strikeLevel, lastStrike, strikes;
    // One group of droplets per treble strike. Each group arcs for about a second, then waits.
    const GROUPS = 8;
    // Groups in flight keep falling through a seek or a new track.
    s.spray = { age: new Float32Array(GROUPS).fill(9), power: new Float32Array(GROUPS), x: new Float32Array(GROUPS) };
    // Places where an input struck the water. Each sends a train of waves out from that point.
    const TOUCHES = 4;
    s.touch = {
      x: new Float32Array(TOUCHES),
      d: new Float32Array(TOUCHES),
      age: new Float32Array(TOUCHES).fill(99),
      power: new Float32Array(TOUCHES),
      size: new Float32Array(TOUCHES).fill(1)
    };
    // How long a touch moves the water, in seconds. The shader uses the same life.
    const life = (size) => 3.2 * Math.sqrt(size);
    // u across the screen, d below the horizon in screen heights, size 1 for a fingertip and 3 for a swell.
    s.disturb = (u, d, power = 1, size = 1) => {
      if (s.reduced || !(power > 0)) return;
      const t = s.touch;
      let k = 0;
      for (let i = 1; i < TOUCHES; i++) if (t.age[i] / life(t.size[i]) > t.age[k] / life(t.size[k])) k = i;
      t.x[k] = clamp(u);
      t.d[k] = Math.max(-0.2, Math.min(0.54, d));
      t.age[k] = 0;
      t.power[k] = Math.min(1.6, power);
      t.size[k] = Math.max(0.5, size);
      s.touches++;
      s.calm = false;
    };
    // The handle's crest is a mass on a spring. Let go, it falls, overshoots into a trough and settles.
    let holdV = 0,
      held = false,
      released = false,
      fallV = 0;
    function settle() {
      // Water the wall was holding up does not vanish with the cue: it falls.
      if (s.wall > s.fall) {
        s.fall = s.wall;
        fallV = 0;
      }
      lastRing = -Infinity;
      s.dropAt = null;
      s.kick = 3;
      s.drop = 9;
      s.wall = s.crash = s.build = 0;
    }
    // A gesture may begin and end between frames. Invalidate the crossing
    // even for a tiny seek where the playhead moves by less than a frame.
    // The levels are not reset: the water they move keeps its momentum and settles by itself.
    s.scrub = () => {
      previous = undefined;
      s.light = s.pulse = 0;
      trend = s.trend = [];
      armed = true;
      strikeLevel = 0;
      lastStrike = -Infinity;
      settle();
    };
    s.track = (t = {}) => {
      s.weather = weather(t);
      s.score = null;
      hasVoice = t.voice !== false;
      period = 60 / tempo(t);
      s.scrub();
      bassFloor = highFloor = s.drops = s.kicks = s.rings = s.strikes = 0;
      strikes = random(s.weather.seed ^ 0x5ca1ab1e);
    };
    s.track();
    // Everything with mass moves on real time, playing or not: struck water, the handle's crest, a falling wall.
    function physics(dt, reduced) {
      const t = s.touch;
      for (let i = 0; i < TOUCHES; i++) t.age[i] = Math.min(99, t.age[i] + dt);
      for (let i = 0; i < GROUPS; i++) s.spray.age[i] = Math.min(9, s.spray.age[i] + dt);
      const before = s.hold;
      if (reduced) {
        s.hold = s.grab;
        holdV = 0;
        s.fall = fallV = 0;
        return;
      }
      // armed once, at the moment of letting go of a raised crest
      if (s.grab) released = false;
      else if (held && s.hold > 0.2) released = true;
      held = !!s.grab;
      // Held, the crest is firm. Let go, it falls under its own weight (a period near 0.9 s), overshoots into a
      // trough and rings down over about three seconds.
      const w = s.grab ? 9 : 7,
        zeta = s.grab ? 0.45 : 0.26,
        n = Math.max(1, Math.ceil(dt * 240)),
        h = dt / n;
      for (let k = 0; k < n; k++) {
        holdV += (w * w * (s.grab - s.hold) - 2 * zeta * w * holdV) * h;
        s.hold += holdV * h;
      }
      // The falling column strikes the level water and sends rings out from under the handle.
      if (released && before > 0 && s.hold <= 0) {
        released = false;
        s.disturb(s.head, 0.042, Math.min(1.3, -holdV * 0.16), 1.1);
      }
      if (!s.grab && Math.abs(s.hold) < 0.004 && Math.abs(holdV) < 0.02) s.hold = holdV = 0;
      if (s.fall > 0) {
        fallV += 3.4 * dt;
        s.fall -= fallV * dt;
        if (s.fall <= 0) {
          // The collapsed wall lands and sends a broad wave out from where it stood.
          s.disturb(0.5, 0.118, Math.min(1.4, 0.45 * fallV), 2.2);
          s.fall = fallV = 0;
        }
      }
    }
    function quiet() {
      let moving = s.power > 0 || s.grab || s.hold !== 0 || s.fall > 0 || s.high > 0;
      for (let i = 0; i < TOUCHES; i++) if (s.touch.age[i] < life(s.touch.size[i])) moving = true;
      for (let i = 0; i < GROUPS; i++) if (s.spray.age[i] < 1.2) moving = true;
      s.calm = !moving;
    }
    s.step = (elapsed, on, bass, voice, high, loud, reduced, position) => {
      // Limit visual integration, never the time available for playback.
      const dt = Math.min(0.12, elapsed);
      const follow = (v, x, k) => v + ((on ? x : 0) - v) * Math.min(1, dt * k);
      const now = Number.isFinite(position) ? position : (previous ?? 0) + (on ? elapsed : 0);
      s.reduced = reduced;
      physics(dt, reduced);
      if (s.grab) {
        // The handle holds the playhead, so no cue fires. The rest of the water keeps its roll and settles.
        s.scrub();
        const fade = (v, k) => v * Math.max(0, 1 - dt * k);
        s.power = fade(s.power, 1.4);
        s.bass = fade(s.bass, 1.4);
        low = fade(low, 1.4);
        s.high = fade(s.high, 5);
        s.vocal = fade(s.vocal, 3);
        s.swell = fade(s.swell, 1.2);
        for (const k of ['power', 'high', 'swell']) if (s[k] < 0.003) s[k] = 0;
        if (!reduced) s.time += dt * (0.16 + 0.84 * s.power);
        quiet();
        return;
      }
      const seek = previous == null || now < previous || now - previous > elapsed + 0.15;
      const playing = on && !reduced && !seek;
      const active = playing && loud > 0.045;
      const map = s.score;
      const beat = (now - (map?.origin ?? 0)) / period;
      const index = Math.floor(beat);
      const phase = beat - index;
      const barBeat = beat - (map?.first ?? 0);
      const barPhase = barBeat % 4;
      s.pulse = active ? 1 - ease(phase / 0.78) : 0;
      s.light = active && barBeat >= 0 ? 1 - ease(barPhase / 1.65) : 0;
      s.build = 0;
      if (!playing) {
        settle();
        bassFloor = bass;
        highFloor = strikeLevel = high;
      } else if (map) {
        // Only forward playback across a scored downbeat starts a wall.
        // The playhead drives the entire envelope, even across a stalled frame.
        // A throttled tab can cross several beats in a single frame.
        const first = Math.floor((previous - map.origin) / period) + 1;
        for (let i = Math.max(0, first); i <= index && i < map.beats.length; i++) {
          const cue = map.beats[i];
          if (!cue.kick) continue;
          s.kicks++;
          if (cue.drop) {
            s.dropAt = cue.time;
            s.drops++;
          }
        }
        // Rings come from the drum list, found apart from the beat grid. The wall still follows kicks.
        for (const time of map.hits) {
          if (time > now) break;
          if (time <= previous) continue;
          // one hit, one ring: the single front would cut the last one short
          if (time - lastRing < 0.25) continue;
          lastRing = time;
          s.rings++;
        }
        const next = map.drops.find((time) => time > now);
        if (next) s.build = ease(1 - (next - now) / (period * 8));
      } else if (
        active &&
        phase < 0.18 &&
        bass > 0.38 &&
        bass - bassFloor > 0.1 &&
        high - highFloor > 0.05 &&
        now - lastRing > period * 0.6
      ) {
        // Until the song is decoded we can verify a kick, but not a drop.
        // Bass alone is a note. A drum brings a bright edge with it.
        lastRing = now - phase * period;
        s.kicks++;
        s.rings++;
      }
      s.kick = Math.min(3, now - lastRing);
      s.drop = s.dropAt == null ? 9 : Math.min(9, now - s.dropAt);

      bassFloor = follow(bassFloor, bass, 9);
      highFloor = follow(highFloor, high, 9);
      low = follow(low, bass, 8);
      // The roll keeps its bass weight but no longer jumps on every beat.
      s.bass = low;
      // The swell follows what the low end holds. The minimum over a third of
      // a second drops every kick spike and keeps a sustained note.
      if (!active) trend.length = 0;
      else if (now > previous) trend.push([now, bass]);
      previous = now;
      while (trend.length > 18 || (trend.length && now - trend[0][0] > 0.3)) trend.shift();
      const held = trend.length ? Math.min(...trend.map((p) => p[1])) : 0;
      s.swell = follow(s.swell, held, held > s.swell ? 1 / 0.4 : 1 / 0.6);
      if (s.swell < 0.002) s.swell = 0;
      // A strike is a bright rise over the recent level, not the level itself.
      strikeLevel = follow(strikeLevel, high, 2);
      const difference = high - strikeLevel;
      const crossing = armed && difference > 0.065;
      if (!playing || difference < 0.03) armed = true;
      else if (crossing) armed = false;
      if (active && crossing && high > 0.1 && now - lastStrike > 0.3) {
        const group = s.strikes++ % GROUPS;
        lastStrike = now;
        s.spray.age[group] = 0;
        s.spray.power[group] = ease((difference - 0.065) / 0.22);
        s.spray.x[group] = 0.1 + 0.8 * strikes();
      }
      // No isolated stems. Gate midrange presence by the catalogue voice
      // flag and suppress bright, percussive material in that same band.
      const presence = ease((voice - 0.36) / 0.29) * ease((voice - high * 0.52 - 0.12) / 0.3);
      s.vocal = follow(s.vocal, hasVoice ? presence : 0, 9);
      s.high = follow(s.high, ease((high - 0.14) / 0.54), high > s.high ? 28 : 14);
      if (s.high < 0.002) s.high = 0;
      // Paused, the sea coasts down over a second or so instead of stopping at once.
      s.power = follow(s.power, ease((loud - s.weather.threshold) / 0.29), on ? (loud > 0.22 ? 4.5 : 5.6) : 1.4);
      if (s.power < 0.003) s.power = 0;
      if (!reduced) s.time += dt * (0.16 + 0.84 * s.power);
      const fall = s.drop - 3.68;
      s.wall = Math.max(0.32 * s.build, (0.32 + 0.68 * ease(s.drop / 0.14)) * (1 - ease(fall / 0.77)));
      s.crash = ease((fall - 0.21) / 0.48) * (1 - ease((fall - 0.69) / 1.28));
      if (reduced) {
        s.power = on ? 0.34 : 0;
        s.bass = 0.2;
        s.swell = 0;
        s.high = s.vocal = 0;
      }
      quiet();
    };
    return s;
  }
  // Paint the environment once per track/resize. Its exact pixels are also
  // the reflection texture, so a perfectly still surface mirrors the sky.
  function sky(cv, w, h, weather, cover) {
    const { seed, sun, radius, phase, hue, haze } = weather;
    const rand = random(seed),
      y = Math.round(h * horizon);
    cv.width = w;
    cv.height = y;
    cv.light = {};
    const g = cv.getContext('2d'),
      x = w * sun,
      R = Math.min(h * radius, w * 0.274),
      cy = y - R - h * (0.018 + 0.058 * phase);
    const tint = (l, a = 1) => 'hsla(' + hue + ',47%,' + l + '%,' + a + ')';
    function gradient(grad, stops) {
      for (const [k, c] of stops) grad.addColorStop(k, c);
      g.fillStyle = grad;
      g.fillRect(0, 0, w, y);
    }
    gradient(g.createLinearGradient(0, 0, 0, y), [
      [0, '#020509'],
      [0.34, tint(6)],
      [0.73, tint(16)],
      [0.92, tint(47)],
      [0.989, tint(88)],
      [1, '#ffffff']
    ]);
    const halo = g.createRadialGradient(x, cy, R * 0.7, x, cy, h * 0.53);
    gradient(halo, [
      [0, tint(95)],
      [0.14, tint(78, 0.78)],
      [0.42, tint(58, 0.23)],
      [1, tint(40, 0)]
    ]);
    for (let i = 0; i < w * 0.82; i++) {
      const sy = rand() * y;
      g.fillStyle = 'rgba(245,249,255,' + rand() * (1 - sy / y) * 0.98 + ')';
      const size = 0.4 + rand() ** 9 * 1.6;
      g.fillRect(rand() * w, sy, size, size);
    }
    // A textured eclipse, edged with a narrow, asymmetric corona.
    g.save();
    g.translate(x, cy);
    g.rotate(phase * 4 - 2);
    g.beginPath();
    g.arc(0, 0, R, 0, Math.PI * 2);
    g.shadowColor = '#fff';
    g.shadowBlur = R * 0.09;
    g.fillStyle = '#f8faff';
    g.fill();
    g.shadowBlur = 0;
    g.clip();
    const sphere = g.createRadialGradient(-R * 0.22, -R * 0.3, R * 0.12, 0, 0, R);
    sphere.addColorStop(0, '#03060a');
    sphere.addColorStop(0.8, tint(5));
    sphere.addColorStop(1, tint(16));
    g.beginPath();
    g.arc(-R * 0.026, -R * 0.026, R * 0.995, 0, Math.PI * 2);
    g.fillStyle = sphere;
    g.fill();
    if (cover) {
      // The song's sleeve lives in the black sun, upright, masked to the disc and held down in the dark so the
      // eclipse still reads as an eclipse. The limb stays black against the corona.
      const iw = cover.naturalWidth || cover.width,
        ih = cover.naturalHeight || cover.height,
        side = Math.min(iw, ih);
      if (side) {
        // inside the dark sphere only, so the thin bright crescent of the corona survives
        g.beginPath();
        g.arc(-R * 0.026, -R * 0.026, R * 0.995, 0, Math.PI * 2);
        g.clip();
        g.save();
        g.rotate(2 - phase * 4);
        g.globalAlpha = 0.72;
        g.drawImage(cover, (iw - side) / 2, (ih - side) / 2, side, side, -R, -R, 2 * R, 2 * R);
        g.restore();
        const shade = g.createRadialGradient(-R * 0.22, -R * 0.3, R * 0.05, 0, 0, R);
        shade.addColorStop(0, 'rgba(3,6,10,0.22)');
        shade.addColorStop(0.62, 'rgba(3,6,10,0.42)');
        shade.addColorStop(0.9, 'rgba(3,6,10,0.8)');
        shade.addColorStop(1, 'rgba(2,4,8,0.97)');
        g.fillStyle = shade;
        g.fillRect(-R, -R, 2 * R, 2 * R);
      }
    }
    g.restore();
    // Long strands of haze. The nearer ranges occlude the reflected light.
    for (let i = 0; i < 155; i++) {
      const sx = rand() * w,
        sy = y * (0.58 + 0.4 * rand()),
        wid = w * (0.025 + rand() * 0.31);
      g.save();
      g.translate(sx, sy);
      g.scale(wid, 1 + rand() * h * 0.009);
      const fog = g.createRadialGradient(0, 0, 0, 0, 0, 1);
      fog.addColorStop(0, tint(rand() < 0.5 ? 14 : 90, 0.12 * haze));
      fog.addColorStop(1, tint(60, 0));
      g.fillStyle = fog;
      g.fillRect(-1, -1, 2, 2);
      g.restore();
    }
    for (let j = 0; j < 4; j++) {
      const a = rand() * 12;
      let slope = 0;
      g.beginPath();
      g.moveTo(0, y);
      for (let i = 0; i <= w; i++) {
        slope = 0.91 * slope + rand() - 0.5;
        const u = i / h;
        const ridge =
          0.56 +
          0.26 * Math.sin(14 * u + a) +
          0.12 * Math.sin(39 * u - a) +
          0.06 * Math.cos(107 * u + a) +
          slope * 0.041;
        const fade = ease(Math.abs(i - x) / (0.54 * h));
        g.lineTo(i, y - ridge * (4 - j) * (0.007 + 0.023 * fade) * h);
      }
      g.lineTo(w, y);
      g.fillStyle = tint(47 - 12 * j, 0.45 + j * 0.15);
      g.fill();
    }
    gradient(g.createLinearGradient(0, y - h * 0.045, 0, y), [
      [0, tint(87, 0)],
      [0.95, tint(90, 0.64)],
      [1, '#fff']
    ]);
  }
  // CPU fallback. Cache the environment pixels and a seamless wave tile.
  // Restrict the inner loop to the water, at most 900 by 440 samples.
  const caches = new WeakMap();
  function rippleMap(env, h) {
    const src = env.getContext('2d').getImageData(0, 0, env.width, env.height).data;
    const cv = document.createElement('canvas');
    cv.width = Math.min(env.width, 900);
    cv.height = Math.min(h - env.height, 440);
    const ctx = cv.getContext('2d'),
      frame = ctx.createImageData(cv.width, cv.height);
    const tile = new Float32Array(65536);
    for (let i = 0; i < 65536; i++) {
      const x = ((i & 255) * Math.PI) / 128,
        z = ((i >> 8) * Math.PI) / 128;
      tile[i] =
        Math.sin(3 * x + 6 * z + Math.cos(4 * z - x)) * 0.43 +
        Math.sin(4 * x - 9 * z) * 0.21 +
        Math.cos(9 * x + 2 * z + Math.sin(6 * x - z)) * 0.24 +
        Math.cos(17 * z - x) * 0.12;
    }
    const cache = { src, cv, ctx, frame, tile, weather: env.light, h };
    caches.set(env, cache);
    return cache;
  }
  function draw2d(g, s, env, cover) {
    const { width: w, height: h } = g.canvas,
      y = env.height,
      t = s.time,
      a = s.power,
      wx = s.weather;
    g.drawImage(env, 0, 0);
    let cache = caches.get(env);
    if (!cache || cache.h !== h || cache.weather !== env.light) cache = rippleMap(env, h);
    const { src, cv, ctx, frame, tile } = cache,
      buf = frame.data;
    const W = cv.width,
      H = cv.height;
    // Two broad masses of near water rise with a held bass note. The same
    // shape as the shader: a product of a column curve and a row curve.
    const bell = (x) => Math.exp(-x * x),
      aspect = w / h,
      body = (a > 0.01 ? ease((s.swell - 0.2) / 0.7) : 0) * ease(a / 0.3) * (1 - ease(s.wall / 0.2)) * (1 - ease(s.crash / 0.25));
    const colA = new Float32Array(W),
      colB = new Float32Array(W);
    for (let f = 0; f < W; f++) {
      const u = f / W;
      colA[f] = bell((u - 0.3 - 0.06 * Math.sin(t * 0.07)) * aspect * 1.7) * 0.82;
      colB[f] = bell((u - 0.73 - 0.05 * Math.sin(t * 0.05 + 2)) * aspect * 1.6) * 0.66;
    }
    for (let i = 0, j = 0; i < H; i++) {
      const d = (i / H) * (1 - horizon),
        z = 1 / (d + 0.035),
        rowA = bell((d - 0.38) * 3.4),
        rowB = bell((d - 0.3) * 3.6),
        amp = h * a * Math.min(1, d * 16) * (0.055 + wx.depth * s.bass * 0.055);
      const r1 = ((48 * z + t * 14) & 255) * 256,
        r2 = ((117 * z - t * 22) & 255) * 256,
        r3 = ((260 * z + t * 31) & 255) * 256;
      const freq = (wx.chop * 38 * z * w) / h;
      for (let f = 0; f < W; f++, j += 4) {
        const u = f / W,
          x = (u - 0.5) * freq + t * wx.wind * 9;
        const v =
          tile[r1 + (x & 255)] +
          0.54 * tile[r2 + ((x * 2.31 + t * 9) & 255)] +
          0.26 * tile[r3 + ((x * 5.4 - t * 17) & 255)];
        const lump = body * (colA[f] * rowA + colB[f] * rowB);
        const k = Math.min(y - 1, Math.abs(d * h + amp * v + lump * h * 0.1) | 0),
          l = Math.min(w - 1, Math.max(0, (u * w + amp * v * 0.42) | 0));
        const offset = 4 * ((y - 1 - k) * w + l);
        const gain =
          (1 + 0.07 * s.light + 0.12 * lump) * (0.98 - d * 0.91) * (1 - a * 0.34 + v * a * 0.36) +
          a * Math.max(0, 1 - k / 18);
        buf[j] = src[offset] * gain;
        buf[j + 1] = src[offset + 1] * gain + 2;
        buf[j + 2] = src[offset + 2] * gain + 5;
        buf[j + 3] = 255;
      }
    }
    ctx.putImageData(frame, 0, 0);
    g.drawImage(cv, 0, y, w, h - y);
    if (s.hold > 0.01) {
      // Stretch the reflected horizon into a crest centred on the handle. It falls back when the handle lets go.
      const center = w * s.head;
      const radius = h / 9;
      for (let x = Math.max(0, Math.floor(center - 2 * radius)); x < Math.min(w, center + 2 * radius); x++) {
        const dx = (x - center) / radius;
        const lift = Math.round(h * 0.08 * s.hold * Math.exp(-dx * dx));
        if (lift) g.drawImage(cv, (x / w) * W, 0, 1, H / 3, x, y - lift, 1, (h - y) / 3 + lift);
      }
    }
    const wall = Math.max(s.wall, s.fall || 0);
    if (wall > 0 && cover) {
      g.save();
      g.globalAlpha = wall * 0.84;
      const size = Math.min(w * 0.84, h * 0.42) * wall;
      for (let i = 0; i < size; i++)
        g.drawImage(
          cover,
          0,
          (i / size) * cover.height,
          cover.width,
          1,
          (w - size) / 2 + Math.sin(t * 6 + i * 0.21) * 5,
          y - size * 0.7 + i,
          size,
          1
        );
      g.restore();
    }
    const ring = (x, k) => {
      if (k >= 1) return;
      g.beginPath();
      g.ellipse(x, y + h * 0.052, k * w * 0.55 + 1, k * h * 0.18 + 1, 0, 0, Math.PI * 2);
      // A soft wide stroke under the line gives its leading edge some light.
      g.strokeStyle = 'rgba(190,228,255,' + (1 - k) * 0.28 + ')';
      g.lineWidth = 5;
      g.stroke();
      g.strokeStyle = 'rgba(232,247,255,' + (1 - k) * 0.9 + ')';
      g.lineWidth = 1;
      g.stroke();
    };
    if (a && s.kick < 0.56) ring(w * wx.sun, s.kick);
    // Struck water: a ring spreading from each place an input touched it.
    const tc = s.touch;
    if (tc)
      for (let i = 0; i < tc.age.length; i++) {
        const life = 3.2 * Math.sqrt(tc.size[i]),
          k = tc.age[i] / life;
        if (k >= 1) continue;
        const r = (0.3 * tc.age[i] * Math.sqrt(tc.size[i])) / 2.5,
          fade = Math.min(1, tc.power[i]) * (1 - k);
        g.beginPath();
        g.ellipse(w * tc.x[i], y + h * Math.max(0, tc.d[i]), r * h * 2.5 + 1, r * h + 1, 0, 0, Math.PI * 2);
        g.strokeStyle = 'rgba(214,240,255,' + 0.7 * fade + ')';
        g.lineWidth = 1.5;
        g.stroke();
      }
  }
  return { sea, score, envelopes, weather, sample, sky, draw2d, clamp, random, horizon };
})();
