// One stable particle index across all the forms. The page and the embedded 2D player
// share the surface sampler, the envelope follower and the software projection.
globalThis.NOBODY_VIS = globalThis.NOBODY_VIS || {};
NOBODY_VIS.apparition = (() => {
  const { sin, cos, PI, min, max, sqrt } = Math,
    tau = 2 * PI;
  const clamp = (x) => min(1, max(0, x));
  const smooth = (x) => ((x = clamp(x)), x * x * (3 - 2 * x));
  const hash = (str) => Array.from(String(str)).reduce((s, c) => Math.imul(s ^ c.charCodeAt(0), 16777619) >>> 0, 2166136261);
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
      kicks: 0,
      mix: 0,
      change: 0,
      first: true,
      duration: 2.25,
      palette: [174, 246],
      unfold: 0
    };
    let prev = 0,
      fast = 0,
      slow = 0,
      hold = 0,
      cooldown = 0;
    e.track = (t) => {
      const seed = Math.abs(Number(t.seed ?? hash(t.slug))) || hash(t.slug);
      e.first = !e.to;
      e.from = e.to || new Float32Array(n * 3);
      e.to = surface(seed, n);
      e.alt = surface(seed + 1, n);
      e.change = e.mix = e.unfold = fast = slow = hold = prev = 0;
      cooldown = 4;
      e.duration = e.first ? 2.25 : 1.85;
      e.palette = [seed % 360, (seed + 88) % 360];
    };
    e.step = (dt, playing, bass, vocal, loud, reduced) => {
      e.change = reduced ? 1 : min(1, e.change + dt / e.duration);
      e.speed += ((playing ? 1 : 0) - e.speed) * min(1, dt * 6);
      if (e.speed < 0.002) e.speed = 0;
      if (reduced) return;
      e.time += dt * e.speed;
      e.bass += ((playing ? bass : 0) - e.bass) * min(1, dt * 11);
      e.vocal += ((playing ? vocal : 0) - e.vocal) * min(1, dt * 8);
      e.wave = min(2, e.wave + dt * 1.85);
      if (playing && bass > 0.29 && bass - prev > 0.085 && e.wave > 0.64) {
        e.wave = 0;
        e.kicks++;
      }
      prev += (bass - prev) * min(1, dt * 10);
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
    const { data, from, to, alt, time, change, mix, vocal, bass, wave, palette } = e;
    const a = time * 0.14,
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
      const x = axis(0),
        yy = axis(1),
        z = axis(2);
      const rad = sqrt(x * x + yy * yy + z * z);
      const rim = max(0, 1 - Math.abs(wave - rad) * 12);
      const depth = yy * sb + z * cb;
      const r =
        (scale * (0.92 + bass * 0.14 + rim * 0.068 + (i % 7 ? 0 : vocal * sin(8 * x + time) * 0.28))) / (1 - depth * 0.21);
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
      g.globalAlpha = clamp((0.25 + 0.55 * l + 0.35 * depth + rim) * (1 - peel * (p ? 0.14 : 0.92)));
      g.fillStyle = l > 0.945 ? '#fff' : colors[Math.floor(clamp(0.5 + yy * 0.5) * 23)];
      const size = 1 + (l > 0.95 ? 1 : 0) + (scale > 260 ? 0.6 : 0);
      g.fillRect(px, py, size, size);
    }
    g.restore();
  }
  return { hash, engine, draw2d, clamp, smooth };
})();
