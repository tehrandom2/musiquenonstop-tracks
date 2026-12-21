globalThis.Genepool = {};
Genepool.sound = (() => {
  const { clamp } = NOBODY_VIS.genepool;
  const alphabet = 'ACDEFGHIKLMNPQRSTVWY';
  function residue({ midi, dur }) {
    const register = Math.floor(midi / 12);
    return alphabet[((midi % 12) + 7 * register + (dur < 0.22 ? 0 : dur < 0.6 ? 5 : 11)) % 20];
  }
  function harmony(F, t) {
    const chord = F.chord(t);
    if (chord) return chord;
    let root = F.key?.tonic || 0;
    for (let i = 0; i < 12; i++) if (F.at('chroma.' + i, t) > F.at('chroma.' + root, t)) root = i;
    return { root, quality: F.key?.mode?.slice(0, 3) };
  }
  // Downbeats are timestamps. Count beat starts in each complete bar and
  // take the median, ignoring pick-ups and a possible short final bar.
  function meter(F) {
    const beats = F.events('beats'),
      bars = F.events('downbeats'),
      counts = [];
    let i = 0;
    for (let b = 1; b < bars.length; b++) {
      while (i < beats.length && beats[i] < bars[b - 1] - 0.025) i++;
      const start = i;
      while (i < beats.length && beats[i] < bars[b] - 0.025) i++;
      if (i - start >= 2 && i - start <= 12) counts.push(i - start);
    }
    return counts.sort((a, b) => a - b)[Math.floor(counts.length / 2)] || 0;
  }
  function traits(F) {
    const duration = F.duration,
      notes = F.events('notes');
    // Undo each stem's per-track normalisation before comparing recordings.
    function mean(name, start = 0, end = duration) {
      let sum = 0,
        n = 0;
      for (let t = start; t < end; t += 0.1) {
        sum += F.at(name, t);
        n++;
      }
      return (sum / (n || 1)) * (F.doc.scale?.[name] ?? 1);
    }
    // Each sixth occupies a fixed position on the trunk. Only the music
    // inside that interval can change its bud. All rates are per second.
    const buds = Array.from({ length: 6 }, (_, index) => {
      const span = duration / 6,
        a = index * span,
        b = (index + 1) * span;
      const line = F.between('notes', a, b);
      const strikes = (name) =>
        F.pulse >= 0.35 ? F.between(name, a, b).reduce((sum, event) => sum + event[1], 0) / span : 0;
      const leaps = line.filter((n, i) => i && Math.abs(n.midi - line[i - 1].midi) >= 7).length;
      const held = line.reduce((n, note) => n + (note.dur > 0.45 ? Math.min(b - note.t, note.dur) : 0), 0);
      // Reference levels put stem magnitudes, event rates and time
      // fractions on comparable scales. Quiet windows can stay bare.
      const signals = {
        bladder: (mean('bass.slow', a, b) - 0.3) / 0.3,
        comb: strikes('hat') / 3.2,
        coral: F.between('chords', a, b).length / span / 1.35,
        lantern: F.voice ? mean('vocals.slow', a, b) / 0.4 : 0,
        sail: (mean('other.slow', a, b) - 0.36) / 0.24,
        fork: leaps / span,
        plates: strikes('snare') / 2.2,
        coil: held / span / 0.63
      };
      const type = Object.keys(signals).reduce((x, y) => (signals[x] >= signals[y] ? x : y));
      const force = signals[type];
      return force < 0.52 ? null : { type, force: Math.min(force, 1.65) };
    });
    let lo = Infinity,
      hi = -Infinity,
      travel = 0,
      direction = 0,
      last = -Infinity,
      vocalPhrases = 0,
      rests = 0;
    const profile = Array(12).fill(0),
      counts = Array(12).fill(0);
    for (const [i, n] of notes.entries()) {
      lo = Math.min(lo, n.midi);
      hi = Math.max(hi, n.midi);
      const bin = Math.min(11, Math.floor((12 * n.t) / duration));
      profile[bin] += n.midi;
      counts[bin]++;
      if (i) {
        const prev = notes[i - 1],
          delta = n.midi - prev.midi;
        travel += Math.abs(delta);
        direction += Math.sign(delta);
        if (n.t - prev.t - prev.dur > 0.52) rests++;
      }
      if (n.src === 'vocals') {
        if (n.t - last > 1.35 || F.between('phrases', last, n.t + 0.001).length) vocalPhrases++;
        last = n.t + n.dur;
      }
    }
    const range = notes.length ? hi - lo : 0;
    const steps = Math.max(1, notes.length - 1);
    const drums =
      F.pulse >= 0.35
        ? ['kick', 'snare', 'hat'].reduce((n, key) => n + F.events(key).length, 0) / duration
        : 0;
    return {
      buds,
      timbre: mean('mix.centroid'),
      meter: meter(F),
      bars: F.events('downbeats').length,
      tempo: F.tempo || 0,
      phrases: F.events('phrases').length || rests + Math.ceil(notes.length / 12),
      drums,
      attack: clamp(mean('drums.onset') / (F.doc.scale?.['drums.onset'] ? 3 : 1)),
      bass: mean('bass.slow'),
      sustain: mean('other.slow'),
      brightness: mean('other.centroid'),
      vocals: mean('vocals.slow'),
      voice: F.voice,
      vocalPhrases,
      notes: notes.length / duration,
      range,
      leap: travel / steps,
      contour: Math.tanh((7 * direction) / steps),
      harmony: F.events('chords').length / duration,
      key: F.key,
      profile: profile.map((v, i) => (counts[i] && range ? (2 * (v / counts[i] - lo)) / range - 1 : 0))
    };
  }
  const measured = new WeakMap();
  function remember(t, F) {
    const m = traits(F);
    measured.set(t, m);
    return m;
  }
  function allowed(c) {
    return !c.fileMode() && !globalThis.navigator?.connection?.saveData;
  }
  // The shared loader evicts after six tracks. Share requests still in
  // flight across overlapping pages and the deck, then release the file.
  const pending = new WeakMap();
  function request(c, t) {
    if (!pending.has(t))
      pending.set(
        t,
        NOBODY_VIS.features.load(c.src(t.slug)).finally(() => pending.delete(t))
      );
    return pending.get(t);
  }
  async function preview(c, t) {
    if (measured.has(t) || !allowed(c)) return;
    const F = await request(c, t);
    if (F?.duration > 0 && !measured.has(t)) remember(t, F);
  }
  function code(F) {
    const notes = F.notes(0, F.duration),
      codons = [];
    for (let i = 0; i < notes.length; i += 3) {
      const group = notes.slice(i, i + 3),
        { t } = notes[i],
        prev = notes[i - 1];
      const { root, quality } = harmony(F, t);
      const gap = (a, b) => b.t - a.t - a.dur;
      const rest =
        (prev && gap(prev, group[0]) > 0.52) || group.some((n, j) => j && gap(group[j - 1], n) > 0.52);
      const span = group.at(-1).t + group.at(-1).dur - t;
      const letters = group.map(residue).join('');
      const fold = rest ? 'loop' : group.length / Math.max(0.1, span) >= 3.2 ? 'helix' : 'sheet';
      const turn = (0.26 + root * 0.065) * (quality === 'min' ? -1 : 1);
      codons.push({
        t,
        letters,
        fold,
        turn,
        root,
        paired: quality === 'maj' || (quality !== 'min' && root % 2 === 0),
        notes: group.map((n, j) => ({ ...n, size: alphabet.indexOf(letters[j]) / 19 }))
      });
    }
    return codons;
  }
  // Integrate once at the analysis rate. Reading the same sample always
  // reconstructs the same muscle phase, pitch memory and amount of tissue.
  function compile(F) {
    const codons = code(F),
      rate = F.rate,
      n = Math.ceil(F.duration * rate) + 1;
    const vectors = {};
    for (const name of ['bass', 'pitch', 'voice', 'reach', 'hue', 'grain', 'phase', 'orbit', 'mass', 'level'])
      vectors[name] = new Float32Array(n);
    const { bass, pitch, voice, reach, hue, grain, phase, orbit, mass, level } = vectors;
    const sustenance = new Float32Array(n);
    const pulse = F.pulse >= 0.35;
    const stride = 4 * (meter(F) || 4);
    const melody = F.voice ? 'vocals' : 'other';
    const stem = melody + '.slow';
    const lag = (a, i, v, seconds) =>
      (a[i] = (a[i - 1] || 0) + (v - (a[i - 1] || 0)) * (1 - Math.exp(-1 / (rate * seconds))));
    let effort = 0,
      angle = 0,
      weight = 0,
      noteIndex = 0;
    const notes = F.events('notes');
    for (let i = 0; i < n; i++) {
      const t = i / rate;
      level[i] = F.at('mix.level', t);
      lag(bass, i, F.at('bass.slow', t), 0.19);
      lag(reach, i, F.at(stem, t), 0.18);
      lag(voice, i, F.voice ? F.at('vocals.level', t) : 0, 0.24);
      lag(grain, i, F.at(melody + '.centroid', t), 0.25);
      const p = F.at('melody.pitch', t);
      const target = p ? clamp((p - 0.23) * 2.25) * 2 - 1 : 0;
      lag(pitch, i, target, p ? 0.51 : 1.25);
      const { root, quality } = harmony(F, t);
      lag(hue, i, (root - 5.5) * 5 + (quality === 'min' ? -14 : 12), 0.56);
      // A breath without a metrical grid follows the energy and harmonic motion.
      angle +=
        (pulse
          ? (Math.PI * 2 * (F.tempo || 0)) / 60 / stride
          : 0.42 * reach[i] +
            0.21 * F.at('other.slow', t) +
            0.42 * Math.abs(pitch[i]) +
            0.009 * Math.abs(hue[i]) * level[i]) / rate;
      phase[i] = angle;
      // Integrating effort prevents a change in level from kicking the camera.
      orbit[i] =
        (orbit[i - 1] || 0) +
        (0.11 * level[i] + 0.08 * reach[i] + 0.046 * Math.abs(pitch[i]) + 0.047 * bass[i]) / rate;
      effort += (0.32 * level[i] + 0.25 * reach[i]) / rate;
      while (noteIndex < notes.length && notes[noteIndex].t <= t) {
        const note = notes[noteIndex++];
        weight += 0.3 + 0.7 * note.vel + Math.min(1, note.dur);
      }
      lag(mass, i, weight, 0.6);
      sustenance[i] = effort;
    }
    // Retain a second growth budget for instrumental stretches after the
    // last sung note. Neither budget advances during silence.
    const noteShare = weight && effort ? 0.48 : weight ? 1 : 0;
    for (let i = 1; i < n; i++)
      mass[i] =
        (noteShare * mass[i]) / (mass[n - 1] || 1) + ((1 - noteShare) * sustenance[i]) / (effort || 1);
    mass[0] = 0;
    // Each completed codon leaves a permanent rib where it was translated.
    for (const codon of codons) {
      const last = codon.notes.at(-1);
      codon.end = last.t + last.dur;
      codon.u = mass[Math.min(n - 1, Math.floor(codon.end * rate))];
    }
    // A beatless recording has no phrase grid. Actual rests and groups of
    // four translated codons still supply lasting points of differentiation.
    const phrases = F.events('phrases').length
      ? F.events('phrases')
      : codons.filter((c, i) => i % 4 === 0 || c.fold === 'loop').map((c) => c.t);
    const domains = phrases.map((t, i) => {
      const { root, quality } = harmony(F, t);
      return {
        t,
        root,
        side: quality === 'min' ? -1 : 1,
        energy: F.section(t)?.energy ?? 0.5,
        u: mass[Math.min(n - 1, Math.floor(t * rate))],
        index: i
      };
    });
    const organs = [];
    function bud(t, type, energy, side = 1) {
      const { root, quality } = harmony(F, t);
      const position = mass[Math.floor(t * rate)] || 0;
      const u = 0.065 + (0.18 + 0.59 * position) * ((organs.length * 0.618 + root * 0.075) % 1);
      organs.push({
        t,
        type,
        u,
        side,
        energy,
        turn: (root - 5.5) * 0.07,
        paired: quality !== 'min' || root % 3 === 0
      });
    }
    const organsBySection = {
      intro: 'fin',
      build: 'shell',
      drop: 'claw',
      break: 'eye',
      verse: 'tendril',
      chorus: 'fan',
      bridge: 'eye',
      outro: 'veil'
    };
    for (const s of F.events('sections')) {
      bud(s.t, organsBySection[s.label] || 'fin', s.energy, organs.length % 2 ? 1 : -1);
    }
    if (F.voice) {
      let end = -Infinity;
      for (const note of notes) {
        if (note.src !== 'vocals') continue;
        if (note.t - end > 1.35 || F.between('phrases', end, note.t + 0.001).length) {
          bud(note.t, 'tendril', note.vel, organs.length % 2 ? 1 : -1);
        }
        end = note.t + note.dur;
      }
    }
    organs.sort((a, b) => a.t - b.t);
    const hits = [];
    if (pulse)
      for (const [band, name] of ['kick', 'snare', 'hat'].entries())
        for (const [t, strength] of F.events(name)) hits.push({ t, strength, band });
    hits.sort((a, b) => a.t - b.t);
    hits.forEach((hit, i) => {
      hit.route = i;
      hit.mass = mass[Math.min(n - 1, Math.floor(hit.t * rate))];
    });
    function at(time) {
      const pos = Math.min(n - 1, Math.max(0, time * rate)),
        i = Math.floor(pos),
        f = pos - i;
      const s = { time, codons, organs, domains, section: F.section(time)?.label, hits: [] };
      for (const name in vectors) {
        const a = vectors[name];
        s[name] = a[i] + ((a[i + 1] ?? a[i]) - a[i]) * f;
      }
      let lo = 0,
        hi = hits.length;
      while (lo < hi) {
        const mid = (lo + hi) >> 1;
        if (hits[mid].t <= time) lo = mid + 1;
        else hi = mid;
      }
      for (let j = lo - 1; j >= 0 && time - hits[j].t < 0.65; j--) s.hits.push(hits[j]);
      s.electric = pulse ? F.at('drums.onset', time) : 0;
      s.breath = pulse ? s.bass : 0.42 * s.reach + 0.35 * s.bass + 0.18 * F.at('other.slow', time);
      return s;
    }
    return { at, level, codons, organs, domains, hits, sections: F.events('sections').map((s) => s.t) };
  }
  async function load(c, t) {
    if (!allowed(c)) return null;
    const F = await request(c, t);
    if (!F || !(F.duration > 0)) return null;
    remember(t, F);
    return compile(F);
  }
  return { load, compile, residue, traits, preview, remember, measurement: (t) => measured.get(t) };
})();
