globalThis.Genepool = {};
Genepool.sound = (() => {
  const { clamp } = NOBODY_VIS.genepool;
  const { envelopes, score } = NOBODY_VIS.blackwater;
  // Decoded samples are mono at 12 kHz. Reject bass and hiss with cascaded
  // high/low pass filters, then follow the sustained vocal band on voice takes.
  function midrange(audio, n) {
    const x = audio.getChannelData(0),
      y = audio.getChannelData(audio.numberOfChannels - 1);
    let a = 0,
      b = 0,
      c = 0,
      d = 0;
    const mid = new Float32Array(n);
    for (let i = 0; i < n * 120; i++) {
      const v = (x[i] + y[i]) * 0.5;
      a += 0.16 * (v - a);
      b += 0.16 * (v - a - b);
      c += 0.7 * (v - a - b - c);
      d += 0.7 * (c - d);
      mid[Math.floor(i / 120)] += (d * d) / 120;
    }
    return mid.map(Math.sqrt);
  }
  function profile(audio, t) {
    const bands = envelopes(audio),
      map = score(audio, t, bands);
    if (!map) return null;
    const { level, low, bright } = bands;
    const peak = (x) => Math.max(0.0001, x.slice().sort()[Math.floor(0.95 * x.length)]);
    function follow(x, attack, release) {
      const norm = peak(x);
      let last = 0;
      return x.map((v) => {
        const u = clamp(v / norm);
        last += (u - last) * (u > last ? attack : release);
        return last;
      });
    }
    // Remove the short drum attack from the branch bend. The impulse
    // travels independently down the nerves for 380 ms.
    const bed = low.slice();
    for (const hit of map.hits) {
      const i = Math.round(hit * 100);
      for (let j = 0; j < 11 && i + 11 < bed.length; j++)
        bed[i + j] = Math.min(bed[i + j], low[i - 1] + ((low[i + 11] - low[i - 1]) * j) / 11);
    }
    const bass = follow(bed, 0.26, 0.12),
      voice = t.voice ? follow(midrange(audio, level.length), 0.105, 0.068) : null;
    const air = follow(bright, 0.2, 0.1),
      power = follow(level, 0.3, 0.12);
    // Treble attacks only. A constant bright passage produces no sparks.
    const sparks = new Float32Array(air.length);
    const reference = peak(bright);
    for (let i = 5; i < air.length; i++) {
      const rise = (bright[i] - bright[i - 4]) / reference;
      sparks[i] = Math.max(sparks[i - 1] * 0.89, clamp((rise - 0.22) * 1.9));
    }
    // Compare two bars on either side. Keep the strongest boundary in a
    // two-bar neighbourhood, ignoring small changes within a steady phrase.
    const bars = [];
    for (let i = map.first; i + 4 < map.beats.length; i += 4) {
      const time = map.beats[i].time,
        from = Math.max(0, Math.round(time * 100)),
        end = Math.round(map.beats[i + 4].time * 100);
      const features = [bass, power, air, ...(voice ? [voice] : [])].map((x) => {
        let sum = 0;
        for (let j = from; j < end; j++) sum += x[j];
        return sum / (end - from);
      });
      bars.push({ time, features });
    }
    const candidates = [];
    for (let i = 2; i < bars.length - 1; i++) {
      const delta = Math.hypot(
        ...bars[i].features.map(
          (v, j) => (v + bars[i + 1].features[j] - bars[i - 1].features[j] - bars[i - 2].features[j]) * 0.5
        )
      );
      if (delta > 0.19) candidates.push({ time: bars[i].time, i, delta });
    }
    const peaks = [];
    for (const b of candidates.sort((a, b) => b.delta - a.delta))
      if (peaks.every((p) => Math.abs(p.i - b.i) >= 2)) peaks.push(b);
    // A drop on a sustained bass bed starts a shoot even without a
    // large change in average level. Merge nearly coincident detections.
    const sections = peaks.map((b) => b.time);
    for (const downbeat of map.drops) {
      if (downbeat > 1 && sections.every((v) => Math.abs(v - downbeat) > 1.5)) sections.push(downbeat);
    }
    return {
      duration: audio.duration || level.length / 100,
      sparks,
      hits: map.hits,
      bass,
      voice,
      power,
      level,
      sections: sections.sort((a, b) => a - b)
    };
  }
  function at(data, time) {
    const i = Math.min(data.level.length - 1, Math.round(time * 100));
    const hit = data.hits.findLastIndex((v) => v <= time);
    return {
      bass: data.bass[i],
      voice: data.voice?.[i] || 0,
      power: data.power[i],
      high: data.sparks[i],
      growth: clamp(time / data.duration),
      pulse: (time - (data.hits[hit] ?? -1)) / 0.38,
      previous: (time - (data.hits[hit - 1] ?? -1)) / 0.38
    };
  }
  async function load(c, t, signal) {
    if (c.fileMode() || navigator.connection?.saveData || !window.OfflineAudioContext) return null;
    try {
      const res = await fetch(c.src(t.slug), { cache: 'force-cache', signal });
      if (!res.ok) return null;
      const buf = await res.arrayBuffer();
      if (signal.aborted) return null;
      const audio = await new OfflineAudioContext(1, 1, 12000).decodeAudioData(buf);
      if (!signal.aborted) return profile(audio, t);
    } catch {
      /* An unavailable decode leaves live bands and a duration ruler. */
    }
    return null;
  }
  function live() {
    let treble = 0,
      base = 0,
      hit = -1,
      bass = 0,
      voice = 0;
    return (a, t, time) => {
      const signal = a.live && !a.tuning;
      const low = signal ? a.bass : 0;
      let mid = 0,
        hi = 0;
      if (signal) {
        for (let i = 23; i < 44; i++) mid += a.v64[i] / 21;
        for (let i = 48; i < 60; i++) hi += a.v64[i] / 12;
      }
      if (hit > time) hit = -1;
      if (low > base + 0.13 && hi > 0.07 && time - hit > 0.18) hit = time;
      const high = clamp((hi - treble - 0.04) * 5);
      treble += (hi - treble) * 0.15;
      base += (low - base) * 0.13;
      bass += (low - bass) * 0.24;
      voice += ((t.voice ? mid : 0) - voice) * 0.16;
      return {
        bass,
        voice,
        pulse: (time - hit) / 0.38,
        power: signal ? a.loud : 0,
        growth: clamp(time / t.duration || 0),
        high
      };
    };
  }
  return { load, profile, at, live };
})();
