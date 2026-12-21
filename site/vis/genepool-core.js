// The same articulated animal is drawn at deck scale and in the menagerie.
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
  // The only inputs to anatomy are measurements. For a missing analysis the
  // catalogue's audio summary provides a coarse silhouette for the analyser.
  function signature(key) {
    const names = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
    const tonic = typeof key === 'string' ? Math.max(0, names.indexOf(key.split(' ')[0])) : key?.tonic || 0;
    const minor = typeof key === 'string' ? key.endsWith('minor') : key?.mode === 'minor';
    return { fifths: (tonic * 7) % 12, minor };
  }
  // Neighbouring pigments for tissue and its interior. The key divides
  // the circle of fifths in half, then mode and spectral colour split it.
  const palettes = [
    ['Kelp', 158, 182],
    ['Pearl', 30, 53],
    ['Fjord', 199, 222],
    ['Ice', 179, 201],
    ['Clay', 7, 36],
    ['Rose', 333, 361],
    ['Slate', 219, 246],
    ['Iris', 252, 282]
  ];
  function colours(m, familyKey) {
    const { fifths, minor } = signature(m.key);
    const bright = 0.55 * m.brightness + 0.45 * (m.timbre ?? m.brightness) >= 0.685;
    const index = (minor ? 4 : 0) + (fifths >= 6 ? 2 : 0) + (bright ? 1 : 0);
    const [palette, body, organ] = palettes[index];
    const tint = familyKey ? signature(familyKey).fifths * 0.6 - 3 : 0;
    return { palette, hue: body + (fifths % 6) - 2, accent: organ + tint };
  }
  // Fixed rest pose and topology per anatomical family. Music selects
  // the family and sculpts its tissue, not the locations of its joints.
  function trunk(layout, pose, clearance) {
    return { layout, pose, clearance };
  }
  const trunks = {
    arthropod: trunk('axis', 1.7, 72),
    hydra: trunk('hub', 3.8, 74),
    colony: trunk('axis', 4.4, 46),
    cephalopod: trunk('axis', 2.9, 78),
    winged: trunk('axis', 3.5, 62),
    medusa: trunk('rim', 2.2, 0),
    mycelium: trunk('hub', 4, 94),
    chimera: trunk('shell', 3.2, 18),
    annelid: trunk('axis', 5.8, 30),
    nautilus: trunk('shell', 1, 24),
    urchin: trunk('hub', 3, 98),
    lyre: trunk('axis', 2.35, 30)
  };
  function genes(t = {}, measurements, familyKey) {
    const numbers = t.numbers || {};
    const bpm = t.bpm || numbers.tempo_bpm || 0;
    const m = measurements || {
      key: t.key,
      voice: !!t.voice,
      vocals: t.voice ? 0.37 : 0,
      vocalPhrases: t.voice ? 4 : 0,
      drums: (numbers.onsets_per_s || 0) * 2,
      attack: (numbers.onsets_per_s || 0) / 4,
      bass: (numbers.boominess_pct || 0) / 100,
      sustain: 0.46,
      brightness: (numbers.brightness_pct || 0) / 6,
      tempo: bpm,
      meter: 0,
      bars: ((t.duration || 120) * bpm) / 240,
      phrases: 0,
      range: 24,
      contour: 0,
      leap: 3,
      notes: 1.5,
      harmony: 0.7,
      profile: Array(12).fill(0)
    };
    // Competing specialisations. A loud stem is not necessarily a busy one.
    const drums = clamp(m.drums / 14),
      attack = clamp(m.attack),
      armour = 0.55 * drums + 0.45 * attack;
    const bass = clamp((m.bass - 0.24) / 0.34),
      bright = clamp((m.brightness - 0.4) / 0.39);
    const voice = m.voice ? clamp(m.vocals / 0.4) : 0,
      pad = clamp(m.sustain / 0.59) * (1 - drums);
    const leaps = clamp((m.leap - 2) / 5),
      pace = clamp(m.notes / 3.6),
      change = clamp(m.harmony / 1.55);
    const scores = {
      arthropod: armour,
      hydra: bass * (0.7 + 0.37 * change),
      colony: bass * (1.09 - 0.47 * change),
      cephalopod: voice * (1.25 - 0.39 * bright),
      winged: voice * (0.76 + 0.49 * bright),
      medusa: pad * (1.22 - 0.4 * leaps),
      mycelium: pad * (0.63 + 0.55 * leaps + 0.22 * change),
      chimera: Math.sqrt(armour * bass) * (0.69 + 0.48 * leaps),
      annelid: 0.22 + 0.56 * pace + 0.16 * (1 - leaps),
      nautilus: 0.27 + 0.22 * (1 - pace) + 0.26 * clamp(Math.abs(m.contour)) + 0.13 * (1 - change),
      urchin: leaps * (0.36 + 0.56 * bright + 0.14 * drums),
      lyre: change * (0.52 + 0.36 * (1 - pace) + 0.18 * bright)
    };
    const plans = Object.keys(scores);
    const plan = plans.reduce((a, b) => (scores[b] > scores[a] ? b : a));
    const curl = m.contour;
    return {
      kind: plans.indexOf(plan),
      plan,
      child: false,
      symmetry: m.meter ? m.meter * 2 : 5 + Math.round(change * 4),
      segments: Math.min(38, 6 + Math.round(0.58 * m.phrases + 0.065 * m.bars)),
      depth: 0.68 + 0.54 * bass + 0.16 * pad,
      ...colours(m, familyKey),
      trunk: trunks[plan],
      buds: m.buds ?? Array(6).fill(null),
      curl,
      phase: tau * (0.54 * pace + 0.24 * change + 0.22 * leaps),
      flare: 0.65 + 0.54 * attack + 0.17 * bright,
      eyes: Math.min(8, Math.ceil(Math.sqrt(m.vocalPhrases))),
      crest: 3 + Math.round(5 * change),
      feelers: 2 + Math.round(5 * drums),
      pairs: 2 + Math.round(6 * drums),
      length: 0.5 + 0.87 * clamp(m.range / 54),
      spread: 0.68 + 0.62 * leaps,
      skew: 0.38 * curl,
      voice: m.voice,
      frill: bright,
      profile: m.profile
    };
  }
  // Preserve the parent's skeleton. Interpolate toward the child's measured
  // traits, so an unchanged performance has no invented mutation.
  function mutate(parent, child) {
    const d = { ...parent, child: true, voice: child.voice };
    for (const k of ['segments', 'eyes', 'crest', 'pairs', 'feelers'])
      d[k] = Math.round(0.45 * parent[k] + 0.55 * child[k]);
    for (const k of ['depth', 'curl', 'flare', 'length', 'spread', 'skew', 'frill', 'phase'])
      d[k] = parent[k] + 0.48 * (child[k] - parent[k]);
    // A remix inherits the pigments and trunk. A changed local signal
    // replaces only its own bud, retaining the parent's scale in part.
    d.buds = child.buds.map((bud, i) => {
      const old = parent.buds[i];
      if (!old || !bud) return bud;
      return { ...bud, force: old.force + 0.65 * (bud.force - old.force) };
    });
    d.profile = parent.profile.map((p, i) => p + 0.48 * (child.profile[i] - p));
    return d;
  }
  function specimen(d) {
    const organs = d.voice
      ? [{ type: 'tendril', u: 0.35, t: -8, side: 1, energy: d.flare * 0.7, turn: d.skew }]
      : [];
    return {
      time: 0,
      mass: 0.94,
      hue: 0,
      phase: 0,
      orbit: 0,
      grain: 0.55,
      reach: 0.65,
      breath: 0.32,
      bass: 0.32,
      pitch: d.skew,
      voice: 0,
      electric: 0,
      hits: [],
      organs,
      domains: [],
      codons: []
    };
  }
  // Fallback only. Running followers read analyser bands, never an invented beat grid.
  function live(d) {
    const s = specimen(d);
    let last = null,
      floor = 0,
      route = 0;
    s.mass = 0.28;
    return (time, low, mid, air) => {
      const dt = last == null ? 0 : Math.min(0.1, Math.max(0, time - last));
      if (time < last) {
        s.hits = [];
        s.mass = 0.28;
      }
      last = s.time = time;
      const follow = (a, b, lag) => a + (b - a) * (1 - Math.exp(-dt / lag));
      s.breath = s.bass = follow(s.bass, low, 0.52);
      s.pitch = follow(s.pitch, mid - air, 0.6);
      s.grain = follow(s.grain, air, 0.3);
      s.reach = follow(s.reach, mid, 0.29);
      s.voice = d.voice ? s.reach : 0;
      s.orbit += dt * (low + mid) * 0.13;
      s.phase += dt * (0.6 * s.bass + 0.5 * mid);
      s.mass = clamp(s.mass + dt * (low + mid) * 0.009);
      s.hits = s.hits.filter((h) => time - h.t < 0.65);
      if (low > floor + 0.14 && air > 0.06 && (!s.hits.length || time - s.hits.at(-1).t > 0.2))
        s.hits.push({ t: time, strength: low, band: 0, route: route++ });
      floor = follow(floor, low, 0.12);
      s.electric = s.hits.at(-1)?.strength || 0;
      return s;
    };
  }
  const mix = (a, b, f) => [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f];
  const offset = (p, x, y) => [p[0] + x, p[1] + y];
  const sample = (n, fn) => Array.from({ length: n + 1 }, (_, i) => fn(i / n));
  // Measure once per frame. Use the actual joints in the wake so a
  // short trail never cuts across a loop or between neighbouring folds.
  function conductor(path) {
    const distance = [0];
    for (let i = 1; i < path.length; i++)
      distance.push(distance[i - 1] + Math.hypot(path[i][0] - path[i - 1][0], path[i][1] - path[i - 1][1]));
    const length = distance.at(-1);
    function at(x) {
      if (x >= length) return { point: path.at(-1), index: path.length - 1 };
      let i = 1;
      while (distance[i] <= x) i++;
      return {
        point: mix(path[i - 1], path[i], (x - distance[i - 1]) / (distance[i] - distance[i - 1])),
        index: i
      };
    }
    return (hit, time) => {
      const age = time - hit.t,
        travel = [0.61, 0.46, 0.32][hit.band];
      if (age < 0 || age >= travel + 0.04) return null;
      // Keep the head visible on arrival before fading it at the tip.
      const progress = clamp(age / travel),
        power = clamp(hit.strength) * (1 - smooth((age - travel) / 0.04));
      const head = at(progress * length),
        tail = at(Math.max(0, progress * length - Math.min(56, 0.18 * length)));
      return {
        head: head.point,
        trail: [tail.point, ...path.slice(tail.index, head.index), head.point],
        power
      };
    };
  }
  function draw(g, d, s, w, h, compact = false) {
    const upright = h > w * 1.12;
    const scale = Math.min((upright ? h : w) / 990, (upright ? w : h) / 570);
    g.save();
    g.translate(w / 2, h / 2);
    if (upright) g.rotate(PI / 2);
    g.scale(scale, scale);
    g.lineJoin = g.lineCap = 'round';
    const hue = d.hue + s.hue * 0.16,
      contrast = d.accent + s.hue * 0.09;
    const ink = (l, a = 1, v = hue) => {
      const pigment = Math.max(hue - 7, Math.min(contrast + 5, v));
      return 'hsla(' + pigment + ',50%,' + l + '%,' + a + ')';
    };
    const hot = (l, a = 1) => ink(l, a, contrast);
    const dark = '#020b18',
      white = ink(91);
    function line(points, c, width = 1, fill) {
      g.beginPath();
      for (const p of points) g.lineTo(...p);
      if (fill) {
        g.fillStyle = fill;
        g.fill();
      }
      if (width) {
        g.strokeStyle = c;
        g.lineWidth = width;
        g.stroke();
      }
    }
    function oval(p, rx, ry, angle, fill, stroke, width = 1) {
      g.beginPath();
      g.ellipse(...p, rx, ry, angle, 0, tau);
      if (fill) {
        g.fillStyle = fill;
        g.fill();
      }
      if (stroke) {
        g.lineWidth = width;
        g.strokeStyle = stroke;
        g.stroke();
      }
    }
    function dot(p, r, c) {
      oval(p, r, r, 0, c);
    }
    function glow(p, r, c) {
      const grad = g.createRadialGradient(...p, 0, ...p, r);
      grad.addColorStop(0, c);
      grad.addColorStop(1, 'transparent');
      dot(p, r, grad);
    }
    const { mass, breath, pitch, grain } = s;
    const phase = d.phase + s.phase,
      reach = 0.58 + 0.48 * s.reach;
    const grow = (birth, duration) => smooth((mass - birth) / duration);
    const tissue = grow(0.038, 0.21),
      adult = grow(0.16, 0.84);
    const axis = grow(0.025, 0.38);
    const polar = (p, a, r) => offset(p, r * cos(a), r * sin(a));
    // Interpolate the recorded pitch contour along the body. A rise in
    // one passage changes the curvature and thickness of that region.
    function contour(u) {
      const x = clamp(u) * 11,
        i = Math.floor(x);
      return d.profile[i] + ((d.profile[i + 1] ?? d.profile[i]) - d.profile[i]) * (x - i);
    }
    const unit = (i) =>
      clamp(0.5 + 0.37 * sin(i * 131.37 + d.phase * 3 + d.frill) + 0.29 * contour(Math.abs(i % 12) / 11));
    const flow = (v) => breath * cos(phase - v * 7.6);
    const routes = [];
    const hasChain = s.codons.length && s.codons[0].t <= s.time;
    // Dolly away from the cell as tissue accumulates. Yaw, roll and
    // parallax follow integrated energy, never individual transients.
    const orbit = d.trunk.pose + s.orbit;
    const zoom = compact ? 1 : 1 + 1.26 * (1 - smooth(mass / 0.4));
    g.scale(zoom, zoom);
    const yaw = compact ? 0.1 * sin(d.trunk.pose) : 0.88 * sin(orbit * 0.72);
    const tilt = compact ? 0.22 : 0.88 * sin(orbit * 0.53 + 0.68);
    const roll = compact ? 0.14 * sin(d.trunk.pose) : 0.38 * sin(orbit * 0.46);
    const drift = compact ? 0 : ((98 * cos(0.57 * orbit)) / zoom) * (1 - 0.64 * adult);
    const root = [
      (d.plan === 'cephalopod' ? -115 : d.plan === 'nautilus' ? -65 : 0) * axis + drift,
      -pitch * 23 * axis
    ];
    const rotation = d.skew + 0.21 * pitch + roll;
    const radial = d.plan === 'medusa',
      spiral = d.plan === 'nautilus' || d.plan === 'chimera';
    const branches = d.symmetry;
    const winding = 10.7 + 2.4 * d.curl;
    const bodyLength = 0.32 * axis + 0.68 * mass;
    const bell = (52 * tissue + 122 * mass) * d.depth;
    function project([x, y]) {
      // Bend distal tissue back in depth before it reaches the frame.
      const edge = (v, b, margin) => {
        if (Math.abs(v) < b) return v;
        const t = (Math.abs(v) - b) / margin;
        return Math.sign(v) * (b + (margin * t) / (1 + 0.3 * t * t));
      };
      return [edge(x, 353 / zoom, 120 / zoom), edge(y, 146 / zoom, 110 / zoom)];
    }
    // Rotate a local 3D skeleton around its nucleus before projecting
    // muscles and vessels. Near appendages foreshorten differently from far ones.
    function view(x, y, z = 0) {
      const a = cos(yaw) * x + sin(yaw) * z,
        b = cos(yaw) * z - sin(yaw) * x;
      const c = cos(tilt) * y - sin(tilt) * b;
      const f = 900 / (900 - b * cos(tilt) - y * sin(tilt));
      return project(offset(root, f * (a * cos(roll) - c * sin(roll)), f * (c * cos(roll) + a * sin(roll))));
    }
    function spoke(a, v) {
      const r =
        v *
        bell *
        (1 +
          0.12 * flow(v + a * 0.29) +
          0.1 * sin(a * branches + d.curl) +
          0.05 * cos(a * 3) +
          0.18 * contour(0.5 + 0.5 * cos(a)));
      const bend = a + d.skew + 0.21 * pitch + 0.34 * v * sin(0.68 * orbit + d.curl) + 0.16 * flow(v);
      return view(r * 1.27 * cos(bend), r * sin(bend), bell * v * v * (0.52 + 0.25 * flow(v + a * 0.2)));
    }
    // Parameter u runs from the nucleus to the growing edge.
    function spine(u) {
      const v = u * bodyLength;
      const contraction = flow(v);
      if (radial) return spoke(u * tau, 1);
      if (spiral) {
        const a = v * winding + rotation;
        const r = (18 + 155 * v) * axis * (1 + 0.07 * contraction);
        return view(r * cos(a), r * sin(a), v * 55);
      }
      if (d.plan === 'cephalopod')
        return view(185 * v, 45 * (contraction - flow(0)) - 64 * v * pitch, 58 * v * sin(phase - v * 3));
      if (d.plan === 'winged')
        return view(295 * v, 53 * contraction * v + pitch * 55 * v, 88 * v * cos(phase - v * 3));
      if (d.plan === 'hydra' || d.plan === 'mycelium') return view(68 * v, 26 * sin(v * 4) * breath);
      const sweep = d.plan === 'arthropod' ? 258 : d.plan === 'colony' ? 320 : 392;
      const wave = phase - v * 7.6;
      const turn = (d.plan === 'arthropod' ? 1.21 : 2.24) * sin(orbit * 0.83) + 0.25 * d.curl;
      const arc = turn * v;
      const extent = (sweep - 19 * s.bass) * v * (Math.abs(arc) < 0.001 ? 1 : sin(arc) / arc);
      return view(
        extent + 16 * breath * (sin(wave) - sin(phase)),
        54 * v * contour((u + 1) / 2) +
          sweep * 0.69 * v * sin(arc * 0.6) +
          42 * (contraction - flow(0)) +
          pitch * 71 * Math.max(0, -v) ** 2,
        77 * v * sin(3.2 * v + orbit) + 35 * v * contraction
      );
    }
    // Use the original tissue nerves only before translation starts or
    // when running on live analyser bands without a melody file.
    function nerve(u, path, threshold = 0, birth = -Infinity) {
      if (compact || hasChain) return;
      const cord =
        path[0][0] === root[0] && path[0][1] === root[1]
          ? []
          : radial
            ? sample(6, (v) => spoke(u * tau, v))
            : sample(12, (v) => spine(v * u));
      routes.push({ threshold, birth, path: [...cord, ...path] });
    }
    function fluid(p, rx, ry, angle, tint = hue, opacity = 1) {
      if (rx < 0.06 || ry < 0.06) return;
      g.save();
      g.translate(...p);
      g.rotate(angle);
      g.scale(rx, ry);
      g.globalAlpha *= opacity;
      const glass = g.createRadialGradient(-0.26, -0.55, 0.025, 0, 0, 1);
      for (const [at, l, a, h] of [
        [0, 96, 0.8, -8],
        [0.075, 76, 0.35, -10],
        [0.26, 42, 0.29, 0],
        [0.49, 12, 0.54, 19],
        [0.72, 17, 0.47, 12],
        [0.88, 44, 0.37, -3],
        [0.962, 67, 0.65, -16],
        [1, 90, 0.32, -10]
      ])
        glass.addColorStop(at, ink(l, a, tint + h));
      dot([0, 0], 1, glass);
      if (!compact) {
        for (let i = 0; i < 5; i++) {
          g.beginPath();
          g.arc(0, 0, 0.85 + i * 0.028, 3.05 + i * 0.13, 4.79 + i * 0.07);
          g.lineWidth = 0.012 + i * 0.002;
          g.strokeStyle = ink(96, 0.11 + i * 0.06, tint);
          g.stroke();
        }
        oval([-0.31, -0.71], 0.16, 0.028, -0.43, ink(98, 0.85));
        oval([0.48, 0.73], 0.24, 0.026, -0.54, ink(89, 0.5, tint - 18));
      }
      g.restore();
    }
    // A tapered bundle of muscle fibres. Build normals from neighbouring
    // samples so the reflected light follows the curvature of each limb.
    function muscle(path, width, tint = hue, opacity = 1) {
      const left = [],
        right = [];
      for (let i = 0; i < path.length; i++) {
        const p = path[i],
          a = path[i - 1] || p,
          b = path[i + 1] || p;
        const v = i / (path.length - 1),
          r = width(v);
        const k = r / (Math.hypot(b[0] - a[0], b[1] - a[1]) || 1);
        const x = (b[1] - a[1]) * k,
          y = (a[0] - b[0]) * k;
        left.push(offset(p, x, y));
        right.push(offset(p, -x, -y));
      }
      g.save();
      g.globalAlpha *= opacity;
      line([...left, ...right.slice().reverse()], null, 0, ink(18, 0.71, tint + 13));
      for (const f of compact ? [0.12, 0.67] : [0.025, 0.1, 0.19, 0.26, 0.61, 0.86, 0.97]) {
        const points = left.map((p, i) => mix(p, right[i], f));
        line(
          points,
          ink(f < 0.3 ? 83 : 58, f < 0.12 ? 0.69 : 0.37, tint - 6),
          compact ? 2.4 : f === 0.19 ? 2.1 : 0.84
        );
      }
      line(path, ink(68, 0.62, tint + 12), compact ? 2 : 1.1);
      g.restore();
    }
    function organ(p, r, a, i) {
      const tint = contrast + 23 * sin(i * 4);
      glow(p, 2 * r, ink(43, 0.34, tint));
      fluid(p, r * 0.68, r, a, tint, 0.9);
      if (!compact) {
        for (let j = 0; j < 9; j++) {
          const q = polar(p, 2.4 * j + a, (0.15 + 0.42 * unit(i + j)) * r);
          dot(q, r * (0.024 + 0.084 * unit(i * j)), ink(84, 0.76, tint));
        }
      }
    }
    function eye(p, r, a) {
      if (r < 0.3) return;
      fluid(p, r * 1.42, r, a, hue - 18);
      oval(p, r, r * 0.68, a, '#020813', hot(68, 0.7), 0.85);
      const iris = polar(p, a, pitch * r * 0.24);
      dot(iris, r * 0.47, hot(46, 0.85));
      dot(iris, r * 0.39, dark);
      dot(offset(iris, -r * 0.18, -r * 0.26), r * 0.098, white);
      oval(offset(p, 0, -r * 0.5), 0.41 * r, 0.038 * r, a, ink(95, 0.72));
    }
    function mouth(p, r, a) {
      oval(p, r, r * 0.63, a, dark, ink(57, 0.53), 1.7);
      const teeth = 9 + d.crest;
      for (let i = 0; i < teeth; i++) {
        const arc = (i * tau) / teeth;
        const edge = (k) =>
          offset(
            p,
            r * k * (cos(arc) * cos(a) - 0.63 * sin(arc) * sin(a)),
            r * k * (cos(arc) * sin(a) + 0.63 * sin(arc) * cos(a))
          );
        line([edge(1), edge(0.42 + 0.26 * unit(i))], hot(82, 0.89), r * 0.061);
      }
    }
    function silk(u, p, angle, length, width, id, threshold = 0, birth = -Infinity) {
      if (length < 1) return;
      length *= d.length;
      const twist = d.curl * 0.64 + sin(id * 2.3) * 0.53 + 0.54 * sin(orbit + id);
      const recoil = smooth((length * zoom - 104) / 138) * 0.63;
      const path = sample(compact ? 12 : 31, (v) => {
        const a =
          angle +
          v * twist +
          recoil * v * v +
          0.22 * sin(5 * v + id) +
          0.55 * breath * sin(phase * 0.73 - 4 * v + id * 0.42);
        return project(
          polar(
            p,
            a,
            length * v * (0.91 + 0.09 * flow(v) + 0.16 * sin(orbit * 0.79 + id) - 0.27 * recoil * v)
          )
        );
      });
      muscle(path, (v) => width * (1 - v) ** 1.17, hue + 16 * unit(id));
      if (!compact)
        for (let i = 4; i < path.length; i += 2) {
          const q = path[i],
            a = angle + 1.32 + (twist * i) / path.length;
          const end = polar(q, a, (width + 5) * (0.45 + 0.7 * grain));
          line([q, end], ink(77, 0.48), 0.7);
          dot(q, 0.55 + width * 0.12, hot(80, 0.76));
        }
      nerve(u, path, threshold, birth);
    }
    // A thin veil with capillaries branching along its outer edge.
    function veil(u, p, angle, length, fan, id, threshold = 0, birth = -Infinity) {
      if (length < 1) return;
      const n = compact ? 18 : 26;
      const rim = sample(n, (v) => {
        const a = angle + fan * (v - 0.5) + 0.22 * flow(v + id);
        return project(polar(p, a, length * (0.48 + 0.52 * sin(PI * v)) * (1 + 0.078 * sin(27 * v + id))));
      });
      const mat = g.createLinearGradient(...p, ...rim[n / 2]);
      mat.addColorStop(0, ink(26, 0.42));
      mat.addColorStop(0.65, ink(42, 0.16, hue + 24));
      mat.addColorStop(1, ink(76, 0.37, hue + 38));
      line([p, ...rim, p], ink(74, 0.4), 1, mat);
      rim.forEach((q, i) => {
        const ray = sample(6, (v) => polar(mix(p, q, v), angle + 0.85, length * 0.18 * sin(PI * v)));
        line(ray, ink(82, 0.18 + grain * 0.45), i % 4 ? 0.66 : 1.6);
        if (i % 5 === 0) dot(q, 1.42, hot(79));
        if (i === Math.floor(n / 2)) nerve(u, ray, threshold, birth);
      });
    }
    function limb(u, p, a, length, id, claw, threshold = 0, birth = -Infinity) {
      if (length < 1) return;
      const sign = (sin(a) < 0 ? -1 : 1) * (u > 0.01 ? -1 : 1);
      const angle = a + 0.32 * flow(u) + 0.21 * pitch + 0.26 * sin(orbit + id);
      length *= 0.92 + 0.16 * sin(orbit + id) + 0.13 * flow(u - 0.22);
      const knee = project(polar(p, angle, length * 0.53));
      const ankle = project(
        polar(knee, angle + sign * (0.85 + d.skew + 0.43 * flow(u + 0.2)), length * 0.52)
      );
      const tip = project(
        polar(ankle, angle + sign * (0.47 + s.reach * 0.37 + 0.36 * flow(u + 0.35)), length * 0.36)
      );
      const r = length * (claw ? 0.075 : 0.049);
      for (const [start, end, w] of [
        [p, knee, r],
        [knee, ankle, r * 0.69],
        [ankle, tip, r * 0.41]
      ]) {
        muscle(
          sample(6, (v) => mix(start, end, v)),
          (v) => w * (0.73 + 0.38 * sin(v * PI)),
          hue - 8
        );
        fluid(end, w * 0.84, w, angle);
      }
      nerve(u, [p, knee, ankle, tip], threshold, birth);
      if (!compact) {
        for (let i = 1; i < 7; i++) {
          const q = mix(knee, ankle, i / 7);
          line([q, polar(q, angle + sign * 2.1, r * (1 + unit(id + i)))], ink(83, 0.64), 0.9);
        }
      }
      if (claw) {
        for (const side of [-1, 1]) {
          const hook = sample(12, (v) =>
            project(polar(tip, angle + sign * 0.86 + side * (0.68 - 0.54 * v), length * 0.36 * v))
          );
          muscle(hook, (v) => r * 0.75 * (1 - v), contrast);
        }
      }
    }
    function medusa() {
      // A tilted bell, with independent canals converging on the gastric cavity.
      const step = tau / branches;
      for (let i = 0; i < branches; i++) {
        const u = i / branches,
          a = u * tau;
        const start = 0.14 + 0.59 * unit(i + 13),
          extension = grow(start, 0.26);
        const p = spoke(a, 0.78);
        const len = extension * (74 + 146 * unit(i)) * reach;
        silk(u, p, a + rotation, len, 6 + 6 * unit(i + 4), i, start);
        if (d.voice || i % 2 === 1) silk(u, p, a + rotation + 0.23, len * 0.84, 3, i + 0.55, start);
      }
      const n = compact ? 60 : 160;
      const edge = sample(n, (v) => spoke(v * tau, 1));
      const film = g.createRadialGradient(...root, 0, ...root, Math.max(1, bell * 1.43));
      film.addColorStop(0, ink(18, 0.84));
      film.addColorStop(0.38, ink(44, 0.26));
      film.addColorStop(0.63, ink(19, 0.46));
      film.addColorStop(0.85, ink(77, 0.32));
      film.addColorStop(1, ink(80, 0.55));
      line(edge, ink(80, 0.6), 1.2, film);
      for (let i = 0; i < branches; i++) {
        const a = step * i;
        const open = grow(0.07 + 0.43 * unit(i), 0.23);
        const path = sample(16, (v) => spoke(a + 0.23 * sin(v * PI + d.curl), v));
        muscle(path, (v) => open * (4 + 11 * adult) * (1 - v * 0.86), hue + 26, open);
        nerve(i / branches, path, 0.08);
        if (!compact) {
          for (let j = 0; j < 15; j++) {
            const b = a + (step * j) / 15,
              tip = spoke(b, 1);
            const base = spoke(b - 0.12, 0.57);
            line([base, spoke(b + 0.014, 0.85), tip], ink(80, 0.16 + 0.26 * unit(i + j)), 0.68);
            dot(tip, open * (0.6 + unit(j) * 1.34), ink(91, 0.93));
          }
        }
        const q = spoke(a + step * 0.35, 0.57);
        organ(q, open * (9 + 17 * adult) * d.flare, a + PI / 2 + rotation, i);
        if (i < d.eyes) eye(spoke(a, 0.86), grow(0.34 + 0.08 * i, 0.25) * (4 + 7 * unit(i)), a + rotation);
      }
      for (let i = 0; i < 4; i++)
        line(
          sample(n, (v) => spoke(v * tau, 0.86 + i * 0.041)),
          ink(89, 0.23 + i * 0.055),
          i === 2 ? 2.2 : 0.78
        );
      fluid(root, bell * 0.68, bell * 0.46, rotation, hue, 0.76);
    }
    function segmented() {
      const arthropod = d.plan === 'arthropod',
        colony = d.plan === 'colony';
      const n = d.segments;
      const path = sample(54, (v) => spine(2 * v - 1));
      if (arthropod) {
        const pairs = d.pairs;
        for (let j = 0; j < pairs; j++)
          for (const side of [-1, 1]) {
            const u = (j / (pairs - 1) - 0.5) * 1.42;
            const id = j + side * 0.31,
              threshold = 0.075 + (0.58 * (j + 0.29 * unit(id))) / pairs;
            const a = side * (PI * 0.51 - u * 0.85 + d.skew * 0.4) + roll + 0.29 * sin(orbit + side);
            const length = grow(threshold, 0.19) * (165 + 92 * unit(id)) * d.flare;
            limb(u, spine(u), a, length, id, j === 0 && side === 1, threshold);
          }
      }
      if (!colony) muscle(path, (v) => tissue * (8 + sin(v * PI) * (arthropod ? 44 : 20)) * d.depth);
      else line(path, ink(86, 0.82), compact ? 5 : 2);
      for (let i = n; i >= 0; i--) {
        const u = (2 * i) / n - 1,
          start = 0.045 + 0.73 * Math.abs(u);
        const alive = grow(start, 0.2);
        if (!alive) continue;
        const p = spine(u),
          q = spine(u + 0.01);
        const angle = Math.atan2(q[1] - p[1], q[0] - p[0]);
        const r = alive * d.depth * (1 + 0.15 * flow(u)) * (0.79 + 0.27 * unit(i));
        if (colony) {
          const a = angle + (i % 3 ? 1.5 : -1.64) + 0.35 * d.curl;
          const sac = project(polar(p, a, r * (38 + 79 * unit(i + 1))));
          muscle(
            sample(6, (v) => mix(p, sac, v)),
            () => r * 4
          );
          organ(sac, 24 * r, a, i);
          fluid(sac, r * 42, r * 26, a, hue + unit(i) * 47);
          silk(u, sac, a + 0.64, r * (62 + 149 * unit(i)) * reach, r * 4, i, start);
          if (i < d.eyes) eye(sac, r * 7, a);
          continue;
        }
        const width = (arthropod ? 61 : 32) * r * (1 - 0.55 * Math.abs(u) ** 1.5);
        if (!arthropod)
          for (const side of [-1, 1]) {
            const a = angle + side * (1.15 + 0.22 * sin(i));
            const q = polar(p, a, width * 2.1);
            line([p, q], ink(87, 0.63), 1.2);
            nerve(u, [p, q], start);
            if (i % 3 === 0) veil(u, p, a, width * (2.2 + unit(i)), 0.48, i, start);
          }
        organ(p, width * 0.62, angle, i);
        fluid(p, r * (arthropod ? 34 : 21), width, angle, hue + 17 * unit(i));
        if (arthropod) {
          for (const side of [-1, 1]) {
            const edge = sample(10, (v) =>
              polar(p, angle + side * (1.8 - v * 0.81), width * (0.6 + 0.6 * sin(v * 2.18)))
            );
            muscle(edge, (v) => r * (14 - 12 * v), hue + 25);
            nerve(u, edge, start);
          }
        }
      }
      line(path, ink(92, 0.67), 1.4);
      if (colony) return;
      const head = spine(-0.82),
        bud = grow(0.61, 0.32);
      for (let j = 0; j < d.eyes; j++) {
        const p = polar(head, 2.1 + 0.51 * j, 24 * bud);
        eye(p, bud * (5 + 7 * unit(j)), d.skew + 0.9 * j);
      }
      mouth(head, bud * 15, rotation);
      for (let i = 0; i < d.feelers; i++)
        silk(-0.82, head, PI + sin(i * 2) * 0.85, 150 * unit(i) * bud * reach, bud * 5, i, 0.61);
    }
    function shell() {
      const length = winding * bodyLength;
      const cross = (u, v) => polar(spine(u), u * length + rotation, v * (10 + 66 * u * u) * axis);
      const path = sample(compact ? 45 : 110, (u) => spine(u));
      muscle(path, (v) => (12 + 65 * v * v) * axis);
      for (let j = 0; j < d.segments; j++) {
        const u = j / d.segments,
          a = u * length + rotation;
        const p = spine(u),
          w = (8 + 60 * u * u) * axis;
        const rib = sample(12, (v) => polar(cross(u, 2 * v - 1), a - 1.57, w * 0.45 * sin(v * PI)));
        organ(p, w * 0.43, a, j);
        fluid(p, w, w * 0.48, a, hue + 20 * u);
        line(rib, ink(88, 0.82), 1.4);
      }
      if (d.plan === 'nautilus')
        for (let i = 0; i < d.eyes; i++) {
          const u = 1 - 0.019 * i;
          eye(spine(u), grow(0.49 + 0.04 * i, 0.18) * 12, rotation + u * length);
        }
      for (let i = 0; i < d.feelers + 5; i++) {
        const threshold = 0.31 + 0.051 * i;
        silk(
          1,
          spine(1),
          length + rotation + 1.1 + i * 0.13,
          240 * grow(threshold, 0.19) * reach,
          10,
          i,
          threshold
        );
      }
    }
    function mantle() {
      const end = spine(1);
      for (let j = 0; j < d.feelers + 6; j++) {
        const a = unit(j) * 1.3 - 0.68 + 0.37 * pitch;
        const start = 0.11 + (0.71 * j) / (d.feelers + 6);
        const length = grow(start, 0.18) * (224 + 133 * unit(j + 2)) * reach;
        silk(1, end, a, length, 7 + 10 * unit(j + 1), j, start);
      }
      const arc = sample(41, (v) => spine(2 * v - 1));
      muscle(arc, (v) => tissue * (14 + 85 * sin(PI * v) ** 0.9) * (1 + 0.14 * flow(v)));
      for (let j = 0; j < d.segments; j++) {
        const p = arc[Math.round(4 + (33 * j) / d.segments)],
          r = (39 - (16 * j) / d.segments) * tissue;
        organ(p, r, rotation + j * 0.7, j);
      }
      fluid(root, 172 * bodyLength, 95 * tissue, rotation * 0.6, hue, 0.85);
      for (let i = 0; i < d.eyes; i++)
        eye(offset(end, -20, (i - d.eyes * 0.5) * 14), grow(0.52 + 0.05 * i, 0.23) * 13, rotation);
      mouth(end, 21 * adult, rotation);
    }
    function hydra() {
      const n = Math.min(8, 2 + Math.round(d.pairs * 0.6) + Math.floor(d.symmetry / 5));
      for (let j = 0; j < n; j++) {
        const start = 0.05 + (0.72 * j) / n;
        const mature = grow(start, 0.23);
        if (!mature) continue;
        const a = (j * tau) / n + rotation;
        const path = sample(28, (v) => {
          const theta = a + 0.66 * flow(v + j) + sin(v * 5 + d.phase) * 0.28 + pitch * v * 0.24;
          return view(
            351 * mature * v * cos(theta),
            217 * mature * v * sin(theta),
            113 * mature * v * sin(j + orbit)
          );
        });
        muscle(path, (v) => mature * (33 - 22 * v) * (1 + 0.23 * flow(v + j)));
        const tip = path.at(-1);
        fluid(tip, mature * 36, mature * 27, a);
        mouth(tip, mature * (13 + reach * 8), a);
        for (let k = 0; k < Math.floor((d.eyes + n - 1 - j) / n); k++)
          eye(polar(tip, a + 2 + k * 0.56, 26 * mature), mature * 6, a);
        nerve(0, path, start);
      }
    }
    function ray() {
      for (const side of [-1, 1]) {
        const wings = grow(side > 0 ? 0.12 : 0.28, 0.54);
        const a = side * (PI / 2 + d.skew + 0.36 * sin(orbit)) + roll;
        veil(0, root, a, 298 * wings * d.spread, 1.25 + d.depth, side);
        veil(0, root, a - 0.87 * side, 276 * wings * d.depth, 0.8 + d.frill, side + 0.4);
        for (let j = 0; j < d.pairs; j++) {
          const u = (0.8 * j) / d.pairs - 0.44;
          silk(u, spine(u), a - 0.74 * side, wings * 220, 4, j);
        }
      }
      const path = sample(31, (v) => spine(v * 2 - 1));
      muscle(path, (v) => tissue * (5 + 78 * sin(PI * v) ** 1.2 * (1 - v)));
      for (let i = 0; i < d.eyes; i++)
        eye(spine(-0.42 + i * 0.06), grow(0.32 + 0.06 * i, 0.18) * 9, rotation);
    }
    // Branching hyphae fuse back into a porous, spore-bearing lattice.
    function mycelium() {
      let previous;
      for (let i = 0; i < d.segments; i++) {
        const birth = 0.04 + 0.74 * unit(i);
        const open = grow(birth, 0.2);
        const a = (i * tau) / d.segments + d.skew;
        const branch = sample(12, (v) => {
          const r = open * v * (0.64 + 0.34 * unit(i + 1));
          const angle = a + 0.37 * sin(4 * v + d.phase) + 0.24 * flow(v);
          return view(390 * r * cos(angle), 231 * r * sin(angle), r * 96 * sin(a * 3 + orbit));
        });
        if (!open) {
          previous = null;
          continue;
        }
        muscle(branch, (v) => open * (9 - 6 * v));
        nerve(0, branch, birth);
        for (let j = 4; j <= 12; j += 2) {
          const p = branch[j];
          const q = polar(p, a + roll + 0.85, open * (16 + 44 * unit(i + j)));
          line([p, q], ink(78, 0.8), 2 * open);
          const r = open * (3 + 16 * unit(i * j));
          fluid(q, r, r * 0.84, a, contrast);
          if (previous) {
            const bridge = sample(9, (v) => polar(mix(p, previous[j], v), a, 22 * sin(v * PI) * flow(v)));
            line(bridge, ink(80, 0.77), compact ? 2.2 : 1.25);
          }
        }
        if (i < d.eyes) eye(branch.at(-1), open * 9, a);
        previous = branch;
      }
    }
    // A branching crown along a hollow spine, tuned by chord turnover.
    function lyre() {
      const stem = sample(38, (v) => spine(v * 2 - 1));
      muscle(stem, (v) => tissue * (6 + 24 * sin(v * PI)));
      for (let i = 0; i < d.segments; i++) {
        const u = (2 * i) / (d.segments - 1) - 1,
          p = spine(u),
          start = 0.07 + 0.68 * Math.abs(u);
        const size = grow(start, 0.2) * (130 + 81 * contour((u + 1) / 2) + 55 * unit(i));
        const path = sample(15, (v) =>
          project(polar(p, roll - PI / 2 + u * 0.64 + v * d.curl + 0.2 * flow(u + v), size * v))
        );
        muscle(path, (v) => size * 0.045 * (1 - 0.79 * v));
        nerve(u, path, start);
        if (i < d.eyes) eye(path.at(-1), size * 0.085, rotation);
        else organ(path.at(-1), size * 0.076, rotation, i);
        if (i % 2 === 0) silk(u, p, roll + 1.4, size * 0.51, 4, i, start);
      }
    }
    // Bright, wide leaps favour a spiny radial shell.
    function urchin() {
      const count = d.segments + d.symmetry;
      for (let i = 0; i < count; i++) {
        const a = (tau * i) / count,
          start = 0.035 + 0.65 * unit(i);
        const r = grow(start, 0.23) * (124 + 163 * unit(i + 3)) * d.length;
        const tip = view(cos(a) * r, sin(a) * r, 0.47 * r * sin(3 * a + orbit));
        const path = sample(9, (v) => polar(mix(root, tip, v), a + 1.6, 0.1 * r * sin(PI * v) * d.curl));
        muscle(path, (v) => r * 0.074 * (1 - v), hue + 42 * unit(i));
        nerve(0, path, start);
        if (i < d.eyes) eye(tip, r * 0.055, a);
        else if (i % 3 === 1) organ(tip, r * 0.048, a, i);
      }
      fluid(root, 96 * tissue, 84 * tissue, rotation);
      mouth(root, 32 * adult, rotation);
    }
    function chimera() {
      // A nacre spiral rides a many-throated walking host.
      shell();
      hydra();
      for (let i = 0; i < 4; i++) {
        const u = 0.45 + 0.13 * i;
        limb(u, spine(u), u * winding * bodyLength + rotation, grow(u - 0.31, 0.26) * 165, i, true, u - 0.31);
      }
    }
    // The same six sites run along a spine, round a rim or out from
    // a radial nucleus. Draw in body coordinates so they follow a seek,
    // the turn of the camera and the passing wave of contraction.
    function branch(bud, i) {
      if (!bud) return;
      const v = (i + 0.5) / 6;
      const open = grow(0.065 + 0.74 * v, 0.16);
      if (open <= 0) return;
      const side = i % 2 ? 1 : -1;
      let p, angle;
      const { layout, clearance } = d.trunk;
      if (layout === 'rim' || layout === 'shell') {
        const u = layout === 'rim' ? v : 0.55 + 0.45 * v;
        p = spine(u);
        angle = Math.atan2(p[1] - root[1], p[0] - root[0]);
      } else if (layout === 'hub') {
        p = root;
        angle = tau * v + roll;
      } else {
        const u = (v - 0.5) * 1.65;
        p = spine(u);
        const q = spine(u + 0.01);
        const tangent = Math.atan2(q[1] - p[1], q[0] - p[0]);
        angle = roll + (side * PI) / 2 + 0.38 * sin(tangent - roll);
      }
      // Shorten the stem before foreshortening the organ at the edge.
      const size = open * (47 + 64 * bud.force) * (1 + 0.12 * flow(v));
      const room = (242 / zoom - Math.sign(sin(angle)) * p[1]) / Math.max(0.1, Math.abs(sin(angle)));
      const fit = Math.max(0.58, Math.min(1, room / (size * 1.44 + open * clearance)));
      const r = size * fit;
      const bend = 0.33 * d.profile[i * 2] + 0.16 * flow(v);
      const point = (u, w = 0) => {
        const dir = angle + u * bend;
        const length = r * u + fit * open * clearance * smooth(u / 0.55);
        return project(polar(polar(p, dir, length), dir + PI / 2, r * w));
      };
      const base = sample(14, (u) => point(u * 0.74));
      muscle(base, (u) => r * (0.057 - 0.032 * u), contrast, 0.88);
      const tip = base.at(-1),
        a = angle + 0.74 * bend;
      const filament = (path, width = 1.5) => line(path, hot(81, 0.76), width * open);
      // Give the organ room to read against the legs at player size.
      // Pivot at its attachment so the stem and trunk stay in place.
      if (!compact) {
        g.save();
        g.translate(...tip);
        g.scale(1.25, 1.25);
        g.translate(-tip[0], -tip[1]);
      }
      switch (bud.type) {
        case 'bladder': {
          // Nested gas chambers with a displaced internal vesicle.
          fluid(tip, 0.49 * r, 0.29 * r, a, hue, 0.95);
          for (let k = -1; k <= 1; k++) {
            const q = point(0.74 + k * 0.22, 0.05 * sin(k * 2 + phase));
            fluid(q, r * 0.11, r * (0.19 - 0.06 * Math.abs(k)), a, contrast);
          }
          break;
        }
        case 'comb': {
          // A single curved gill with parallel tapering lamellae.
          const n = 5 + Math.round(6 * bud.force);
          const rim = [];
          for (let j = 0; j <= n; j++) {
            const t = j / n;
            const ray = sample(9, (x) =>
              point(0.31 + 0.65 * t + 0.26 * x, x * side * (0.14 + 0.34 * sin(PI * t)) + 0.07 * sin(x * PI))
            );
            rim.push(ray.at(-1));
            muscle(ray, (x) => r * 0.019 * (1 - 0.91 * x), contrast);
          }
          filament(rim);
          break;
        }
        case 'coral': {
          function split(b, dir, len, order) {
            const q = project(polar(b, dir, len));
            filament([b, q], order * 1.45 + 1);
            if (!order) {
              dot(q, r * 0.034, hot(84, 0.85));
              return;
            }
            for (const sign of [-1, 1])
              split(
                q,
                dir + sign * (0.53 + 0.14 * flow(v + order)),
                len * (sign > 0 ? 0.62 : 0.83),
                order - 1
              );
          }
          split(tip, a, r * 0.33, 3);
          break;
        }
        case 'lantern': {
          for (const sign of [-1, 1]) {
            const hook = sample(18, (t) => point(0.74 + t * 0.43, sign * 0.24 * sin(t * PI)));
            filament(hook, 2.4);
          }
          const light = point(0.96);
          glow(light, 0.32 * r, hot(68, 0.38));
          fluid(light, 0.18 * r, 0.118 * r, a, contrast);
          dot(light, 0.046 * r, hot(90, 0.94));
          break;
        }
        case 'sail': {
          const rim = sample(21, (t) => point(0.39 + 0.9 * t, side * 0.42 * sin(t * PI)));
          line([point(0.39), ...rim, point(0.39)], hot(84, 0.7), 1.4 * open, ink(57, 0.23));
          for (let j = 2; j < 21; j += 2) filament([point(0.41 + j * 0.028), rim[j]], 1.2);
          break;
        }
        case 'fork': {
          for (const sign of [-1, 1]) {
            const tine = sample(18, (t) =>
              point(0.74 + t * (sign < 0 ? 0.58 : 0.83), sign * (0.39 * t + 0.082 * sin(t * PI * 2)))
            );
            muscle(tine, (t) => r * 0.042 * (1 - 0.87 * t), contrast);
            for (let j = 8; j <= 18; j += 5) dot(tine[j], r * 0.028, hot(86));
          }
          break;
        }
        case 'plates': {
          for (let j = 0; j < 5; j++) {
            const u = 1.08 - 0.16 * j,
              w = 0.23 - 0.018 * j;
            const shell = [
              point(u - 0.21, -w),
              point(u + 0.02, -w * 0.68),
              point(u + 0.11),
              point(u + 0.02, w * 0.68),
              point(u - 0.21, w)
            ];
            line(shell, hot(83, 0.84), open * 1.9, ink(25, 0.78));
            filament([point(u - 0.13), point(u + 0.08)]);
          }
          break;
        }
        case 'coil': {
          const coil = sample(52, (t) => {
            const theta = t * tau * (1.3 + 0.63 * bud.force);
            const radius = 0.34 * (1 - 0.88 * t);
            return point(1.08 - radius * cos(theta), side * radius * sin(theta));
          });
          muscle(coil, (t) => r * (0.052 - 0.038 * t), contrast);
          for (let j = 2; j < 52; j += 4) dot(coil[j], r * 0.017, hot(90));
          break;
        }
      }
      if (!compact) g.restore();
    }
    function differentiate() {
      for (const [i, o] of s.organs.entries()) {
        if (o.t >= s.time) break;
        const opening = smooth((s.time - o.t) / (2 + 3 * o.energy)) * grow(0.028, 0.104);
        if (opening < 0.005) continue;
        // Older tissues keep their place as the underlying body bends.
        const size = (74 + 120 * o.energy) * opening * d.spread;
        for (const side of o.paired ? [-1, 1] : [o.side]) {
          const u = radial ? o.u + (side === 1 ? 0.5 : 0) : spiral ? o.u : (o.u - 0.25) * 1.52;
          const p = spine(u);
          const a = radial ? u * tau + rotation + o.turn : side * 1.52 + o.turn + roll;
          const r = size * (side < 0 ? 0.88 : 1) * (0.79 + 0.34 * unit(i));
          const birth = o.t + 0.4;
          switch (o.type) {
            case 'claw':
              limb(u, p, a, r * 1.29, i, true, 0.06, birth);
              break;
            case 'shell':
              for (let j = 0; j < 5; j++) {
                const q = polar(p, a - 0.49 + j * 0.22, r * (0.48 + 0.18 * sin(j)));
                fluid(q, 0.25 * r, 0.13 * r, a + j * 0.25, hue + 14);
              }
              break;
            case 'eye': {
              const stalk = sample(10, (v) =>
                project(polar(p, a + 0.22 * sin(v * 3 + phase) * breath, r * v * 0.74))
              );
              muscle(stalk, (v) => r * (0.11 - 0.07 * v));
              nerve(u, stalk, 0.06, birth);
              veil(u, p, a, r * 0.64, 0.75, i, 0.06, birth);
              eye(stalk.at(-1), r * 0.112, a);
              break;
            }
            case 'tendril':
              for (let j = 0; j < (i < 5 ? 3 : 1); j++)
                silk(u, p, a + j * 0.18, r * 1.14 * reach, r * 0.047, i + j, 0.06, birth);
              break;
            default:
              veil(
                u,
                p,
                a,
                r * (o.type === 'fan' ? 1.34 : 0.73),
                o.type === 'veil' ? 1.85 : 0.93,
                i,
                0.06,
                birth
              );
          }
        }
      }
      // Each phrase adds a permanent, vascularised sac to the growing margin.
      for (const event of s.domains) {
        if (event.t > s.time) break;
        const v = event.u,
          u = radial ? v : spiral ? v : 2 * v - 1;
        const p = spine(u);
        const a = radial ? u * tau + rotation : event.side * 1.52 + event.root * 0.058;
        const r = grow(0.035, 0.19) * smooth((s.time - event.t) / 2.6) * (16 + event.energy * 26);
        if (r < 0.3) continue;
        const q = project(polar(p, a, r * (1 + 0.66 * unit(event.index))));
        line([p, q], ink(86, 0.48), 1.4);
        nerve(u, [p, q], 0.04, event.t + 0.4);
        fluid(q, 0.48 * r, 0.26 * r, a, hue + event.root * 4);
        organ(q, 0.19 * r, a, event.index);
      }
      if (compact) return;
      for (const c of s.codons) {
        if (c.end >= s.time || c.notes.length !== 3) break;
        const u = radial || spiral ? c.u : 2 * c.u - 1;
        const p = spine(u),
          a = radial ? u * tau + rotation : c.turn;
        const size = (14 + 27 * c.notes[0].size) * smooth((s.time - c.end) / 2) * grow(0.015, 0.1);
        for (const sign of c.paired ? [-1, 1] : [Math.sign(c.turn)]) {
          const q = project(polar(p, a + sign * (radial ? 0.42 : 1.03), size));
          const mid = polar(mix(p, q, 0.5), a, size * (c.fold === 'helix' ? -0.3 : 0.22));
          line([p, mid, q], ink(88, 0.54, hue + c.root * 4), c.fold === 'sheet' ? 1.6 : 0.9);
          dot(q, 1.4, hot(73, 0.88));
        }
      }
    }
    function embryo() {
      // Mitosis is driven by accumulated translation and sustained energy.
      // Daughter cells later become the translucent viscera of the adult.
      const radius = 49 + 13 * grow(0, 0.11) - 18 * tissue;
      g.save();
      g.globalAlpha = 1 - (compact ? 0.78 : 0.58) * tissue;
      const separation = grow(0.001, 0.035);
      for (let i = 0; i < 8; i++) {
        const division = i === 0 ? 1 : grow(0.001 + (i - 1) * 0.011, 0.03);
        const a = i * 2.4 + orbit * 0.49 + d.phase + 0.12 * flow(i / 8);
        const r =
          (i === 0 ? 28 - 15 * separation : division * (10 + 8 * unit(i))) * (1 + 0.11 * flow(i * 0.1));
        const p = polar(root, a, separation * (i === 0 ? 12 : radius * (0.32 + unit(i) * 0.4)));
        if (r > 0.2) {
          organ(p, r, a, i);
          fluid(p, r, r * 0.84, a, hue + 17);
        }
        const q = polar(root, a, radius * 0.92);
        if (!compact && !hasChain) routes.push({ path: [root, p, q], threshold: 0, birth: -Infinity });
        line([root, p, q], ink(88, 0.46), 1.1);
      }
      fluid(root, radius * (1 + 0.12 * tissue), radius * 0.94, rotation, hue, 0.92 - 0.33 * adult);
      if (!compact) {
        for (let i = 0; i < 105; i++) {
          const a = i * 2.4 + d.phase;
          const q = polar(root, a, radius * (0.18 + 0.74 * unit(i)));
          dot(q, 0.43 + 1.16 * unit(i + 0.7), ink(93, 0.54));
        }
      }
      g.restore();
    }
    if (!compact) glow(root, 162 + 123 * mass, ink(50, 0.14));
    if (mass > 0.038) {
      g.save();
      g.globalAlpha = grow(0.038, 0.09);
      ({
        annelid: segmented,
        arthropod: segmented,
        colony: segmented,
        hydra,
        medusa,
        nautilus: shell,
        cephalopod: mantle,
        winged: ray,
        mycelium,
        lyre,
        urchin,
        chimera
      })[d.plan]();
      d.buds.forEach(branch);
      differentiate();
      g.restore();
    }
    embryo();
    if (radial) mouth(root, adult * 24, rotation);
    if (!compact) {
      const path = chain();
      if (s.hits.length) electricity(path);
    }
    function chain() {
      const n = s.codons.findLastIndex((c) => c.t <= s.time);
      if (n < 0) return;
      g.save();
      g.globalAlpha = smooth((s.time - s.codons[0].t) / 0.4);
      // Feed the cord more slowly than residues appear. This leaves a
      // growing, initially straight tip whose older links fold behind it.
      const first = Math.max(0, n - 9);
      let front = first;
      for (let i = first; i <= n; i++)
        for (const a of s.codons[i].notes) front += smooth((s.time - a.t) / 1.16) / 3;
      // A crescent on the zygote slowly takes up its place on the
      // individual plan. The same notes survive the change of coordinates.
      function anchor(k) {
        const age = front - k;
        const v = 1 - age / 6;
        const arc = PI * 1.55 + v * 3.85 + rotation + 0.32 * orbit;
        const embryo = polar(root, arc, 76 + 18 * axis);
        let site;
        if (radial) site = spoke(arc, 1.1);
        else if (spiral) site = spine(0.72 + 0.28 * v);
        else if (d.plan === 'hydra') site = polar(root, arc, 96 + 73 * mass);
        else {
          const p = spine((v - 0.5) * 1.74);
          site = offset(p, (v - 0.5) * 60, (d.plan === 'cephalopod' ? 54 : 42) + 17 * sin(PI * v));
        }
        // Keep the translating end outside the tissue as the body unfolds.
        const rib = mix(embryo, site, grow(0.085, 0.46));
        return project(rib);
      }
      let prev;
      const strand = [];
      for (let i = first; i <= n; i++) {
        const c = s.codons[i];
        const fold = smooth((s.time - c.t - 0.18) / 1.25);
        const color = ink(74, 0.95, contrast + c.root * 4);
        const size = clamp((i - front + 7) / 4);
        if (!size) continue;
        const points = [],
          other = [],
          beads = [];
        for (const [j, note] of c.notes.entries()) {
          if (note.t > s.time) break;
          const growth = smooth((s.time - note.t) / Math.min(0.42, note.dur));
          const from = c.notes[Math.max(0, j - 1)].size;
          // Retract the fading end continuously as the six-codon window
          // advances. The tether follows the first remaining residue.
          const trim = Math.max(0, (front - 6 - i) * 3 - j);
          if (trim >= 1) continue;
          for (let k = 0; k <= 12; k++) {
            const sub = growth * (trim + ((1 - trim) * k) / 12);
            const f = (j + sub) / 3;
            const height = (10 + (from + (note.size - from) * sub) * 9) * size * fold;
            const p = anchor(i + f);
            const v = tau * f;
            const x = c.fold === 'loop' ? 19 * sin(v) * fold * size : 0;
            const y =
              c.fold === 'helix' ? sin(2 * v) : c.fold === 'loop' ? 1 - cos(v) : Math.sin(v * 0.5) * 0.83;
            const turn = c.turn * height * sin(v * 0.5);
            const b = anchor(i + f + 0.002);
            const a = Math.atan2(b[1] - p[1], b[0] - p[0]);
            const q = polar(p, a, x);
            points.push(polar(q, a + PI / 2, turn + height * y));
            other.push(polar(q, a + PI / 2, turn - height * y * 0.8));
          }
          beads.push({
            p: points.at(-1),
            r: size * (2.3 + note.vel * 2.6) * growth,
            tint: contrast + note.size * 74
          });
        }
        if (!points.length) continue;
        if (prev) line([prev, points[0]], white, 1.8 * size);
        else {
          const tether = sample(18, (v) => polar(mix(root, points[0], v), rotation, 16 * sin(v * PI)));
          line(tether, ink(80, 0.75), 1.6);
          for (let j = 3; j < 18; j += 3) dot(tether[j], 1.64, hot(78));
          strand.push(...tether);
        }
        strand.push(...points);
        const sheet = c.fold === 'sheet';
        if (sheet) line([...points, ...other.slice().reverse()], null, 0, hot(56, 0.24));
        for (let j = 0; j < points.length; j += sheet ? 3 : 4) line([points[j], other[j]], color, 1.3 * size);
        line(other, ink(86, c.paired ? 1 : 0.63), size * (c.paired ? 2.6 : 1.4));
        line(points, dark, 4 * size);
        line(points, color, 2.1 * size);
        for (const { p, r, tint } of beads) {
          glow(p, 3.2 * r, ink(60, 0.56, tint));
          dot(p, r, dark);
          dot(p, 0.8 * r, ink(71, 1, tint));
          dot(offset(p, -0.2 * r, -0.24 * r), r * 0.29, white);
        }
        prev = points.at(-1);
      }
      if (prev) {
        dot(prev, 5, white);
        glow(prev, 27, hot(66, 0.76));
      }
      g.restore();
      return strand;
    }
    function electricity(strand) {
      const travel = strand && conductor(strand);
      const packets = [];
      let flash = 0;
      for (const hit of s.hits) {
        let follow = travel;
        if (!follow) {
          const available = routes.filter((r) => r.birth <= hit.t && r.threshold <= (hit.mass ?? mass));
          const nerve = available[hit.route % available.length];
          if (!nerve) continue;
          follow = conductor(nerve.path);
        }
        const packet = follow(hit, s.time);
        if (!packet || !packet.power) continue;
        packets.push(packet);
        flash = Math.max(flash, packet.power);
      }
      // Bound the flash even on simultaneous hits. Source-over preserves
      // detail where the strand crosses itself or the transparent body.
      if (strand && flash) line(strand, ink(76, 0.1 * flash), 1.2);
      for (const { head, trail, power } of packets) {
        line(trail, hot(60, 0.27 * power), 6);
        line(trail, ink(81, 0.85 * power), 1 + 1.6 * power);
        glow(head, 17, hot(61, 0.72 * power));
        dot(head, 3 + 3 * power, 'rgba(1,12,22,' + 0.82 * power + ')');
        dot(head, 1.7 + 2.6 * power, ink(93, power));
      }
    }
    g.restore();
  }
  return { clamp, smooth, hash, random, genes, mutate, specimen, live, conductor, draw };
})();
