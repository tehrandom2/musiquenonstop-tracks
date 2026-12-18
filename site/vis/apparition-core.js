// One stable particle index across all the forms. The page and the embedded 2D player
// share the surface sampler, the envelope follower and the software projection.
globalThis.NOBODY_VIS = globalThis.NOBODY_VIS || {};
NOBODY_VIS.apparition = (() => {
  const { sin, cos, PI, min, max, sqrt } = Math,
    tau = 2 * PI;
  const clamp = (x) => min(1, max(0, x));
  const smooth = (x) => ((x = clamp(x)), x * x * (3 - 2 * x));
  const hash = (str) =>
    Array.from(String(str)).reduce((s, c) => Math.imul(s ^ c.charCodeAt(0), 16777619) >>> 0, 2166136261);
  function random(seed) {
    return () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296;
  }
  // A pleated, thin sheet wrapped around a space curve. Bias the samples to the
  // crests, leaving transparent folds and fine, coherent filaments in the valleys.
  function surface(seed, count) {
    const points = new Float32Array(count * 3),
      rand = random(71);
    const kind = seed % 5,
      phase = (seed * 0.037) % tau,
      folds = 3 + (seed % 4);
    for (let i = 0; i < count; i++) {
      const u = tau * rand(),
        s = rand(),
        v = tau * (i % 4 ? s : Math.floor(s * 32) / 32);
      const dust = rand() ** 12,
        spread = (rand() - 0.5) * (0.008 + dust * 0.49);
      const pleat = sin(5 * v + 3 * u + phase) * 0.035 + spread;
      let a = u,
        r,
        z;
      switch (kind) {
        case 0: {
          // twisted torus
          const b = v + 2 * u + phase,
            width = 0.24 + 0.13 * cos(folds * u + phase) + pleat;
          r = 0.65 + width * cos(b);
          z = 0.33 * sin(3 * u) + width * sin(b);
          break;
        }
        case 1: {
          // trefoil
          a = 2 * u;
          const b = 3 * u + phase + 0.32 * sin(v);
          r = 0.625 + (0.245 + pleat) * cos(b) + 0.14 * cos(v);
          z = 0.39 * sin(b) + (0.17 + pleat) * sin(v);
          break;
        }
        case 2: {
          // corolla
          const lobe = folds * u + 1.65 * sin(v) + phase;
          r = 0.555 + 0.26 * cos(lobe) + (0.17 + pleat) * cos(v);
          z = 0.36 * sin(lobe) + 0.29 * sin(v);
          break;
        }
        case 3: {
          // fluted shell
          const b = (s - 0.5) * PI;
          a += 1.25 * b;
          r = cos(b) * (0.75 + 0.16 * cos(folds * u + phase) + pleat);
          z = 0.86 * sin(b) + 0.14 * cos(b) * sin(folds * u + phase);
          break;
        }
        default: {
          // folded infinity
          const b = 2 * u + phase;
          r = 0.54 + 0.31 * sin(b) + (0.15 + pleat) * cos(v);
          a += 0.32 * sin(v);
          z = 0.4 * cos(b) + 0.19 * sin(v);
        }
      }
      const j = i * 3;
      points[j] = r * cos(a);
      points[j + 1] = r * sin(a);
      points[j + 2] = z + spread;
    }
    return points;
  }

  // The deck clock carries the beat through sparse sections. Average attack
  // phases on a circle so an onset just before the beat agrees with one just
  // after it. Limit corrections so a syncopation never reverses the turn.
  const THUMP = { gate: 0.07, soft: 0.012, rise: 0.01, ratio: 2, lockout: 0.18 };
  function rhythm(track) {
    const rate = (Number(track.bpm) || Number(track.numbers?.tempo_bpm) || 100) / 60;
    let seconds = 0,
      x = 0,
      y = 0,
      offset = 0,
      lastBeat,
      lastBass = 0,
      lastLoud = 0;
    let intensity = 0,
      accent = 0,
      supported = false;
    // A thump is a physical low-frequency hit, read from the unsmoothed time-domain low end (A.low in visuals.js): a fast
    // rise over the floor of the quarter second before, at least double it, over a level gate. Then a lockout against double hits.
    // Only a thump sends the ring. The clock never does.
    let recent = [],
      pulse = [],
      pending,
      lastStrong = -Infinity,
      lastThump = -Infinity;
    const waveSpeed = Math.min(4.5, Math.max(2.6, 2 * rate));
    function thumped(now, level, high, seek) {
      recent.push([now, level, high]);
      while (recent.length > 1 && now - recent[0][0] > 0.3) recent.shift();
      // A reopened sub gate can rise as fast as a drum. Look for a bright
      // attack beside it or a sharp peak that immediately falls away.
      const click = recent.some(([t, , h]) => now - t <= 0.06 && high - h > 0.08);
      if (pending) {
        if (now - pending.time > 0.08) pending = null;
        else if (click || level < pending.peak * 0.86) {
          pending = null;
          return true;
        } else pending.peak = max(pending.peak, level);
      }
      let floor = Infinity,
        ago;
      for (const [t, b] of recent)
        if (now - t >= 0.05 && now - t <= 0.25) {
          floor = Math.min(floor, b);
          ago = b;
        }
      if (ago === undefined || seek) return false;
      if (level < THUMP.soft || level - floor < THUMP.rise || level < THUMP.ratio * floor || level - ago < 0.6 * THUMP.rise) return false;
      if (now - lastThump < THUMP.lockout) return false;
      lastThump = now;
      // A loud thump rings alone. A quiet one rings only as part of a pulse: three more in the last second and a half,
      // so a lone soft accent in an ambient piece stays quiet and a thin kick pattern still reads.
      while (pulse.length && now - pulse[0] > 1.5) pulse.shift();
      const company = pulse.length;
      pulse.push(now);
      if (level < THUMP.gate) return company >= 3;
      const repeat = now - lastStrong < 1.5;
      lastStrong = now;
      if (!repeat || click) return true;
      pending = { time: now, peak: level };
      return false;
    }
    return (e, dt, playing, bass, loud, position, low, high) => {
      const now = Number.isFinite(position) ? position : seconds + (playing ? dt : 0);
      const seek = now < seconds || Math.abs(now - seconds - dt) > 0.2;
      if (seek) {
        recent = [];
        pulse = [];
        pending = null;
        lastStrong = lastThump = -Infinity;
        e.wave = 2;
      }
      seconds = now;
      const active = playing && (loud > 0.045 || bass > 0.13);
      if (!active) {
        recent = [];
        e.wave = min(2, e.wave + dt * 3);
        e.pulse *= Math.exp(-dt * 13);
        if (e.pulse < 0.001) e.pulse = 0;
        e.rotation += dt * rate * 0.024 * e.speed;
        lastBass = lastLoud = e.hit = 0;
        if (!playing) return;
      }
      const beat = now * rate;
      const rise = max(0, bass - lastBass, (loud - lastLoud) * 2);
      const attack = lastLoud && !seek ? clamp((rise - 0.005) * 17) : 0;
      lastBass = bass;
      lastLoud = loud;
      e.hit = max(attack, e.hit * Math.exp(-dt * 18));
      const decay = Math.exp((-dt * rate) / 4);
      x = x * decay + attack * attack * cos(tau * beat);
      y = y * decay + attack * attack * sin(tau * beat);
      if (x * x + y * y > 0.16) {
        const delta = Math.atan2(y, x) / tau - offset;
        const limit = dt * rate * 0.09;
        offset += max(-limit, min(limit, delta - Math.round(delta)));
      }
      const index = Math.floor(beat - offset);
      e.phase = beat - offset - index;
      if (!active) {
        lastBeat = index;
        return;
      }
      if (index !== lastBeat || seek) {
        accent = e.hit;
        supported = false;
        if (!seek) e.beats++;
        lastBeat = index;
      }
      if (e.phase < 0.14) {
        accent = max(accent, e.hit);
        if (!supported && accent > 0.32) {
          supported = true;
          e.attacks++;
        }
      }
      // Short attack, rounded release. Even a predicted beat carries some
      // weight. An actual kick and the first beat of each four get more.
      const down = index % 4 === 0;
      const envelope = smooth(e.phase / 0.115) * (1 - smooth((e.phase - 0.1) / 0.63)) ** 2;
      e.pulse = envelope * (0.72 + 0.21 * accent + (down ? 0.07 : 0));
      if (thumped(now, low, high, seek)) {
        e.wave = 0;
        e.kicks++;
      } else e.wave = min(2, e.wave + dt * waveSpeed);
      intensity += (smooth((loud - 0.2) / 0.45) - intensity) * min(1, dt * 2.5);
      const push = smooth(e.phase / 0.16) * (1 - smooth((e.phase - 0.16) / 0.53));
      const turn = 0.025 + 0.024 * intensity + push * (down ? 0.084 : 0.057);
      e.rotation += dt * rate * turn * e.speed;
    };
  }

  // A strand leaves its root along the outward direction on a smooth curl.
  // t runs 0 at the root to 1 at the tip. The shader repeats this arithmetic.
  const STRAND_LENGTH = 0.95;
  function strandAt(root, k, t, time, out) {
    const len = sqrt(root[0] ** 2 + root[1] ** 2 + root[2] ** 2) || 1;
    const nx = root[0] / len,
      ny = root[1] / len,
      nz = root[2] / len;
    // b1 is perpendicular to the outward direction, b2 completes the frame
    let bx = ny * 0.5 - nz * 0.8,
      by = nz * 0.3 - nx * 0.5,
      bz = nx * 0.8 - ny * 0.3;
    const bl = sqrt(bx * bx + by * by + bz * bz) || 1;
    bx /= bl;
    by /= bl;
    bz /= bl;
    const cx = ny * bz - nz * by,
      cy = nz * bx - nx * bz,
      cz = nx * by - ny * bx;
    const a = sin(t * 4 + k * 1.7 + time * 0.45),
      b = sin(t * 3.1 + k * 2.9 - time * 0.38),
      d = STRAND_LENGTH * t,
      w = 0.2 * t;
    out[0] = root[0] + nx * d + (bx * a + cx * b) * w;
    out[1] = root[1] + ny * d + (by * a + cy * b) * w;
    out[2] = root[2] + nz * d + (bz * a + cz * b) * w;
    return out;
  }

  function engine(n) {
    const rand = random(145),
      data = new Float32Array(n * 4);
    for (let i = 0; i < data.length; i++) data[i] = rand();
    const e = {
      data,
      n,
      time: 0,
      speed: 0,
      bass: 0,
      vocal: 0,
      wave: 2,
      rotation: 0,
      phase: 0,
      pulse: 0,
      hit: 0,
      attacks: 0,
      kicks: 0,
      beats: 0,
      thread: 0,
      mix: 0,
      change: 0,
      first: true,
      duration: 2.25,
      palette: [174, 246],
      unfold: 0
    };
    let stepBeat,
      voice = false,
      fast = 0,
      slow = 0,
      hold = 0,
      cooldown = 0;
    // Fixed roots ride the surface as the shape unfolds.
    e.rootPos = (k, out) => {
      const j = e.rootIdx[k] * 3;
      for (let a = 0; a < 3; a++) out[a] = e.to[j + a] * (1 - e.mix) + e.alt[j + a] * e.mix;
      return out;
    };
    e.track = (t) => {
      const seed = Math.abs(Number(t.seed ?? hash(t.slug))) || hash(t.slug);
      e.first = !e.to;
      e.from = e.to || new Float32Array(n * 3);
      e.to = surface(seed, n);
      e.alt = surface(seed + 1, n);
      e.change = e.mix = e.unfold = fast = slow = hold = 0;
      stepBeat = rhythm(t);
      e.kicks = e.beats = e.attacks = e.pulse = e.phase = e.hit = e.thread = 0;
      voice = t.voice === true;
      // Five to seven fixed roots on the surface. A run of particles belongs to each.
      const pick = random(seed ^ 0x7f4a7c15);
      e.strands = 5 + (seed % 3);
      e.run = Math.max(1, Math.min(500, Math.floor(n / (e.strands + 1))));
      e.rootIdx = Int32Array.from({ length: e.strands }, () => Math.floor(pick() * n));
      e.wave = 2;
      cooldown = 4;
      e.duration = e.first ? 2.25 : 1.85;
      e.palette = [seed % 360, (seed + 88) % 360];
    };
    e.step = (dt, playing, bass, vocal, loud, reduced, position, high = 0, low = 0) => {
      e.change = reduced ? 1 : min(1, e.change + dt / e.duration);
      e.speed += ((playing ? 1 : 0) - e.speed) * min(1, dt * 6);
      if (e.speed < 0.002) e.speed = 0;
      if (reduced) {
        e.pulse = 0;
        e.wave = 2;
        e.thread = 0;
        return;
      }
      e.time += dt * e.speed;
      e.bass += ((playing ? bass : 0) - e.bass) * min(1, dt * 11);
      e.vocal += ((playing ? vocal : 0) - e.vocal) * min(1, dt * 8);
      stepBeat(e, dt, playing, bass, loud, position, low, high);
      // Threads need the catalogue's voice flag, then sustained midrange with the
      // bright, percussive part discounted. Instrumentals stay at exactly zero.
      const presence = smooth((vocal - 0.36) / 0.29) * smooth((vocal - high * 0.52 - 0.12) / 0.3) * (1 - 0.85 * e.hit);
      const want = voice && playing ? presence : 0;
      e.thread += (want - e.thread) * min(1, dt * (want > e.thread ? 1 / 0.3 : 1 / 0.8));
      if (e.thread < 0.002) e.thread = 0;
      if (!playing) return;
      fast += (loud - fast) * min(1, dt * 1.6);
      slow += (loud - slow) * min(1, dt * (cooldown > 2 ? 2 : 0.12));
      cooldown -= dt;
      hold = Math.abs(fast - slow) > 0.075 ? hold + dt : 0;
      if (cooldown < 0 && hold > 0.65) {
        e.unfold = 1 - e.unfold;
        cooldown = 7;
      }
      e.mix += (e.unfold - e.mix) * min(1, dt * 1.25);
    };
    return e;
  }

  function draw2d(g, e, layout) {
    if (!e.to) return;
    const { w, h, y, scale, peel = 0, targets, grab = 0, wheel, ui = 0, count = e.n } = layout;
    const { data, from, to, alt, time, change, mix, thread, bass, wave, palette } = e;
    const a = e.rotation,
      b = 0.48 + 0.45 * sin(time * 0.16),
      ca = cos(a),
      sa = sin(a),
      cb = cos(b),
      sb = sin(b);
    const hueDelta = ((palette[1] - palette[0] + 540) % 360) - 180;
    const colors = Array.from({ length: 24 }, (_, k) => {
      const f = k / 23;
      return 'hsl(' + (palette[0] + f * hueDelta) + ' 95% ' + (57 + 21 * f) + '%)';
    });
    const roots = thread > 0 ? Array.from({ length: e.strands }, (_, k) => e.rootPos(k, [0, 0, 0])) : [],
      tip = [0, 0, 0];
    g.save();
    g.clearRect(0, 0, w, h);
    g.globalCompositeOperation = 'lighter';
    for (let i = 0; i < count; i++) {
      const j = i * 3,
        k = i * 4,
        u = data[k],
        v = data[k + 1],
        s = data[k + 2],
        l = data[k + 3];
      const f = smooth((change - 0.28 * s) / 0.72),
        scatter = 4 * f * (1 - f);
      const axis = (d) => from[j + d] * (1 - f) + f * (to[j + d] * (1 - mix) + alt[j + d] * mix);
      let x = axis(0),
        yy = axis(1),
        z = axis(2);
      // A strand takes a run of particles out along its curve, tip last.
      const strand = Math.floor(i / e.run);
      if (thread > 0 && strand < e.strands && f > 0.9) {
        const tp = (i - strand * e.run) / e.run,
          m = (1 - smooth((tp - thread + 0.05) / 0.05)) * smooth((f - 0.9) / 0.1);
        if (m > 0) {
          strandAt(roots[strand], strand, tp, time, tip);
          x += (tip[0] + (u - 0.5) * 0.014 - x) * m;
          yy += (tip[1] + (v - 0.5) * 0.014 - yy) * m;
          z += (tip[2] + (s - 0.5) * 0.014 - z) * m;
        }
      }
      const rad = sqrt(x * x + yy * yy + z * z);
      const rim = max(0, 1 - Math.abs(wave - rad) * 12);
      const depth = yy * sb + z * cb;
      const r =
        (scale *
          (0.89 + bass * 0.17 + e.pulse * 0.115 + rim * 0.034)) /
        (1 - depth * 0.21);
      let px = (ca * x - sa * (yy * cb - z * sb)) * r,
        py = (sa * x + ca * (yy * cb - z * sb)) * r;
      const bend = scatter * (e.first ? 0.46 : 1.8) * scale;
      px += bend * (2 * u - 1);
      py += bend * (2 * v - 1);
      const p = targets && l < 0.79 ? smooth((peel - u * 0.2) * 1.25) : 0;
      const m = wheel && l < 0.11 ? max(grab, ui) * (1 - p) : 0;
      px += w / 2;
      py += y;
      if (m) {
        const r = wheel[2] * (1 + 0.22 * v);
        px += m * (wheel[0] + cos(u * tau) * r - px);
        py += m * (wheel[1] + sin(u * tau) * r - py);
      }
      if (p) {
        px += p * (targets[j] - px);
        py += p * (targets[j + 1] - py);
      }
      g.globalAlpha = clamp(
        (0.25 + 0.55 * l + 0.35 * depth + rim * 0.5 + e.pulse * 0.22) * (1 - peel * (p ? 0.14 : 0.92))
      );
      g.fillStyle = l > 0.945 ? '#fff' : colors[Math.floor(clamp(0.5 + yy * 0.5) * 23)];
      const size = 1 + (l > 0.95 ? 1 : 0) + (scale > 260 ? 0.6 : 0);
      g.fillRect(px, py, size, size);
    }
    g.restore();
  }
  return { hash, engine, draw2d, clamp, smooth, strandAt };
})();
