// Deterministic rooted geometry shared by the shader, vector view and catalogue.
globalThis.NOBODY_VIS = globalThis.NOBODY_VIS || {};
NOBODY_VIS.genepool = (() => {
  const { sin, cos, PI } = Math,
    tau = 2 * PI;
  const clamp = (x) => Math.max(0, Math.min(1, x));
  function smooth(x) {
    x = clamp(x);
    return x * x * (3 - 2 * x);
  }
  function hash(key) {
    let h = 2166136261;
    for (const c of String(key)) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
    return h >>> 0;
  }
  const random = (seed) => () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  function genes(t, founder = t, album = '') {
    const id = hash([founder.seed, founder.slug, founder.prompt]),
      r = random(id),
      m = random(hash([t.seed, t.slug, t.prompt]));
    const n = t.numbers || {},
      clan = hash(album || founder.key || founder.slug);
    return {
      id,
      kind: id % 3,
      count: 5 + Math.floor(4 * r()),
      phase: r() * tau,
      family: clan % 4,
      flare: 0.82 + 0.34 * m(),
      curl: (m() - 0.5) * 0.9,
      twist: (r() - 0.5) * 0.65,
      ribs: 6 + (clan % 5) + Math.round(clamp((founder.numbers?.onsets_per_s ?? 3) / 7) * 4),
      fullness: 0.82 + 0.41 * clamp((n.boominess_pct || 8) / 30),
      light: 0.76 + 0.33 * clamp((n.brightness_pct ?? 1) / 4) + 0.13 * clamp(((n.lufs ?? -16) + 20) / 9),
      hue: ((id % 3 === 2 ? 10 : 135) + (clan % 65) + Math.floor(130 * m())) % 360,
      tint: m(),
      accent: 12 + m() * 37
    };
  }
  // Coordinates never depend on the current frame. Every point records the
  // time it can first be seen and the distance a pulse must travel to reach it.
  const height = (age) => 0.105 + 0.895 * clamp(age) ** 0.81;
  const ageAt = (h) => clamp((h - 0.105) / 0.895) ** (1 / 0.81);
  function stages(time, child) {
    const divide = child ? smooth((time - 0.35) / 1.45) : 0;
    const morph = child ? smooth((time - 2.15) / 2.2) : 1;
    const split = divide * (1 - morph);
    return { split, morph, fade: divide * (1 - smooth((time - 2.15) / 1.5)) };
  }

  // Section changes and drops are expressed in fractions of the recording.
  // In a sparse score the main stem also bears a few regularly spaced shoots.
  function schedule(sections = [], duration = 1) {
    const times = sections.map((t) => t / duration).filter((t) => t > 0 && t < 0.998);
    for (let i = 1; i <= 9; i++) {
      const at = i * 0.095;
      if (times.every((v) => Math.abs(v - at) > 0.075)) times.push(at);
    }
    return times.sort((a, b) => a - b);
  }
  function grow(d, births = schedule(), depth = 3) {
    const paths = [],
      buds = [],
      limbs = [],
      r = random(d.id);
    const flip = d.twist < 0 ? -1 : 1;
    const kind = d.kind;
    const turns = 3.25 + 0.22 * d.family + 0.09 * d.count;
    const root = -0.79;
    function axis(h) {
      const x =
        kind === 2
          ? 0.39 * sin(6 * h) * h + 0.08 * h
          : kind === 1
            ? 0.43 * h * h - 0.14 * sin(4.2 * h)
            : -0.55 * h + 0.14 * sin(8 * h);
      return flip * x + 0.13 * d.curl * h;
    }
    function trunk(h, side) {
      const angle = h * tau * turns + d.phase;
      const a = (0.077 - 0.041 * h) * Math.min(1, 0.06 + 18 * h);
      return {
        x: axis(h) + side * a * sin(angle),
        y: root + 1.51 * h,
        z: side * a * cos(angle) * 3,
        born: ageAt(h),
        dist: h * 1.72
      };
    }
    function path(points, type, tone, radius) {
      const line = { points, type, tone, radius };
      paths.push(line);
      if (type === 'branch') limbs.push(line);
      return line;
    }
    const sample = (n, fn) => Array.from({ length: n + 1 }, (_, i) => fn(i / n));
    for (const side of [-1, 1]) {
      path(
        sample(200, (h) => trunk(h, side)),
        'stem',
        side === 1 ? 0.04 : 0.92,
        0.0145
      );
    }
    const rungs = 56 + 5 * d.ribs;
    for (let i = 1; i < rungs; i++) {
      const h = i / rungs;
      path(
        sample(4, (t) => trunk(h, 2 * t - 1)),
        'rung',
        i % 3 === 0 ? 0.95 : 0.32,
        0.0027
      );
    }
    // A fan of capillary roots anchors the seed to the same point throughout.
    const seed = trunk(0, 0);
    buds.push({ ...seed, size: 0.032, seed: true });
    for (let i = 0; i < 38; i++) {
      const dir = i % 2 ? 1 : -1,
        span = 0.09 + 0.69 * r() ** 2,
        phase = r() * tau;
      const drop = 0.03 + r() * 0.13;
      path(
        sample(23, (t) => ({
          x: dir * span * t,
          y: root - drop * Math.sqrt(t) + 0.018 * t * sin(12 * t + phase),
          z: -0.1,
          born: Math.max(0, (t - 0.33) * 0.2),
          dist: -1
        })),
        'root',
        r() * 0.75,
        0.0018 + r() * 0.0034
      );
    }
    function leaf(p, angle, len, delay, rng) {
      const curl = (rng() - 0.5) * 1.2 + d.curl,
        hue = rng();
      const width = len * [0.25, 0.155, 0.295][kind] * d.fullness;
      const points = sample(9, (t) => {
        const a = angle + curl * t;
        return {
          x: p.x + sin(a) * len * t,
          y: p.y + cos(a) * len * t,
          z: p.z + 0.07 * sin(t * PI),
          born: p.born + t * delay,
          dist: p.dist + t * len
        };
      });
      path(points, 'leaf', hue > 0.82 ? 0.92 : hue * 0.33, width);
      buds.push({ ...points.at(-1), size: 0.004 + rng() * 0.006 });
    }
    // Each branch has its own random stream. Adding phone detail or another
    // generation of forks cannot move an existing branch.
    function limb(p, side, len, angle, bend, level, start, span, key) {
      const rng = random(key),
        wobble = rng() * tau,
        depthTilt = rng() - 0.5;
      const at = (t) => {
        const turn = angle + bend * t;
        const sweep = len * t * (1 + 0.04 * sin(wobble + 8 * t));
        const x = p.x + side * sweep * sin(turn) + 0.026 * t * sin(wobble + 5 * t);
        const y = p.y + sweep * cos(turn);
        return { x, y, z: p.z + depthTilt * t * 0.28, born: start + span * t, dist: p.dist + t * len };
      };
      const pts = sample([24, 13, 8, 5][level], at);
      path(pts, 'branch', level ? 0.12 + rng() * 0.36 : 0.22, 0.0095 * 0.59 ** level);
      const tip = pts.at(-1);
      if (level === depth || (level === 2 && key % 4 !== 0)) {
        const a = side * (angle + bend);
        leaf(tip, a, 0.045 + 0.075 * rng() * d.flare, span * 0.46, rng);
        if (rng() > 0.73) leaf(tip, a + side * (rng() > 0.5 ? 1 : -1), 0.052 + rng() * 0.045, span * 0.52, rng);
        return;
      }
      const n = level === 0 ? 3 : 2;
      for (let j = 0; j < n; j++) {
        const atIndex = Math.round((pts.length - 1) * (0.29 + (0.69 * (j + rng() * 0.25)) / n));
        const origin = pts[atIndex];
        let a = angle + (bend * atIndex) / (pts.length - 1) + (j % 2 ? 1 : -1) * (0.35 + rng() * 0.85);
        if (kind === 1 && level === 0) a = 1.7 + rng() * 0.9;
        if (kind === 0) a *= 0.7;
        const reach = len * (0.27 + rng() * 0.28);
        limb(
          origin,
          side,
          reach,
          a,
          (rng() - 0.52) * 0.84 + (kind === 1 ? 0.33 : 0),
          level + 1,
          origin.born,
          span * 0.64,
          hash([key, j])
        );
      }
      leaf(tip, side * (angle + bend), 0.08 + 0.065 * rng(), span * 0.38, rng);
    }
    for (let i = 0; i < births.length; i++) {
      const age = births[i],
        h = height(age) * (0.79 + 0.16 * r());
      const side = (kind === 2 ? (i % 4 === 1 ? -1 : 1) : i % 2 ? 1 : -1) * flip;
      const p = trunk(h, side);
      const outward = side * p.x;
      const reach = (0.02 + 0.91 * Math.sin(PI * h) ** 0.9) * (0.36 + 0.47 * r()) * (0.9 + 0.1 * d.flare);
      const length = Math.max(0.09, reach * (kind === 2 && side !== flip ? 0.59 : 1) - outward * 0.62);
      const a = [1.42, 0.26, 1.52][kind] + 0.75 * (r() - 0.5);
      const bend = [-0.78, 1.38, -0.38][kind] + 0.42 * (r() - 0.5) + d.curl * 0.25;
      const span = Math.min(0.022 + 0.04 * r(), (1 - age) * 0.33);
      limb(p, side, length, a, bend, 0, age, span, hash([d.id, i]));
    }
    // Bound the mature crown once. During playback only the growing front
    // moves. Existing leaves never shrink to make space for younger ones.
    function bound(p) {
      const x = Math.abs(p.x);
      if (x > 0.66) p.x = Math.sign(p.x) * (0.66 + 0.53 * Math.tanh((x - 0.66) / 0.53));
      if (p.y > 0.63) p.y = 0.63 + 0.29 * Math.tanh((p.y - 0.63) / 0.29);
      if (p.y < -0.75) p.y = -0.75 - 0.21 * Math.tanh((-p.y - 0.75) / 0.21);
    }
    // Junction points may be shared by more than one path.
    const unique = new Set(buds);
    for (const line of paths) for (const p of line.points) unique.add(p);
    for (const p of unique) bound(p);
    return { paths, buds, limbs, depth };
  }

  function width(type, t) {
    if (type === 'leaf') return Math.sin(PI * t) ** 0.7 * (1.23 - 0.5 * t);
    if (type === 'stem') return 1 - 0.64 * t;
    if (type === 'rung') return 0.8;
    return 1 - 0.85 * t;
  }
  function phase(s) {
    const reach = 0.32 + 2.28 * height(s.growth);
    return [s.pulse * reach, (s.previous ?? 3) * reach];
  }
  // Canvas projection for context loss, standalone embeds and tree specimens.
  function vector(g, d, s, size, x, y, opacity = 1, simple = false, model = grow(d, schedule(), simple ? 0 : 2)) {
    const [front, previous] = phase(s);
    const hue = d.hue;
    g.save();
    g.translate(x, y);
    g.scale(size, -size);
    g.globalCompositeOperation = 'lighter';
    const color = (h, l, a) => 'hsla(' + h + ' 88% ' + l + '% / ' + a * opacity + ')';
    const project = (p) => {
      if (p.dist < 0) return [p.x, p.y];
      const flex = Math.max(0, p.y + 0.79);
      return [p.x + s.bass * flex * (0.065 + 0.095 * sin(4 * p.y + 2 * p.x)), p.y + s.bass * p.x * 0.1];
    };
    function glow(p, r, h, a) {
      const [x, y] = project(p);
      const grad = g.createRadialGradient(x, y, 0, x, y, r);
      grad.addColorStop(0, color(h, 89, a));
      grad.addColorStop(0.22, color(h, 63, a * 0.55));
      grad.addColorStop(1, color(h, 45, 0));
      g.fillStyle = grad;
      g.fillRect(x - r, y - r, r * 2, r * 2);
    }
    const age = s.growth;
    for (const { points, type, tone, radius } of model.paths) {
      if (points[0].born > age) continue;
      const tint = tone > 0.68 ? d.accent : hue;
      const leaf = type === 'leaf';
      const strip = [];
      let best = null,
        diff = Infinity;
      g.beginPath();
      for (const [j, p] of points.entries()) {
        if (p.born > age) break;
        const [x, y] = project(p);
        if (leaf) {
          const t = j / (points.length - 1),
            w = radius * width(type, t) * (0.52 + s.voice);
          const q = points.at(-1),
            dx = q.x - points[0].x,
            dy = q.y - points[0].y,
            scale = w / (Math.hypot(dx, dy) || 1);
          g.lineTo(x - dy * scale, y + dx * scale);
          strip.push([x + dy * scale, y - dx * scale]);
        } else g.lineTo(x, y);
        const delta = Math.min(Math.abs(p.dist - front), Math.abs(p.dist - previous));
        if (delta < diff) {
          best = p;
          diff = delta;
        }
      }
      if (leaf) {
        for (const pt of strip.reverse()) g.lineTo(...pt);
        g.closePath();
        g.fillStyle = color(tint, 50, 0.16);
        g.fill();
      }
      g.lineWidth = Math.max(0.75 / size, leaf ? 0.0016 : radius);
      g.strokeStyle = color(tint, type === 'stem' ? 75 : 60, type === 'root' ? 0.32 : leaf ? 0.55 : 0.8);
      g.stroke();
      if (!simple && best && diff < 0.04) glow(best, 0.048, 47, 0.95);
    }
    for (const p of model.buds)
      if (p.born <= age) glow(p, p.seed ? 0.145 : p.size * (2 + 4 * (s.high || 0)), d.accent, 0.85);
    g.restore();
  }
  return { clamp, smooth, hash, random, genes, grow, schedule, height, width, phase, stages, vector };
})();
