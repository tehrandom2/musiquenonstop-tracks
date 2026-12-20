import './genepool-core.js';
export const info = { context: '2d', w: 512, h: 288 };
export function create(opts = {}) {
  const core = globalThis.NOBODY_VIS.genepool;
  let d = core.genes({}),
    tree = core.grow(d, core.schedule(), 1),
    duration = 0,
    treble = 0,
    w = info.w,
    h = info.h,
    last = 0,
    hit = -1;
  return {
    setTrack(t) {
      d = core.genes(t || {});
      tree = core.grow(d, core.schedule(), 1);
      duration = t?.duration || 0;
      treble = 0;
      last = 0;
      hit = -1;
    },
    resize(width, height) {
      w = width;
      h = height;
    },
    draw(g, bytes, wave, t) {
      const band = (lo, hi) => {
        const bin = (opts.sampleRate || 48000) / (2 * bytes.length);
        let sum = 0,
          n = 0;
        for (let i = Math.floor(lo / bin); i < Math.min(bytes.length, hi / bin); i++) {
          sum += bytes[i];
          n++;
        }
        return sum / (255 * Math.max(1, n));
      };
      const bass = band(40, 125),
        air = band(3600, 8000);
      if (t < hit) hit = -1;
      if (bass - last > 0.13 && t - hit > 0.2) hit = t;
      last = bass;
      g.fillStyle = '#020b10';
      g.fillRect(0, 0, w, h);
      const s = {
        bass,
        voice: band(350, 3000),
        high: core.clamp((air - treble) * 5),
        growth: duration > 0 ? core.clamp(t / duration) : 1,
        pulse: (t - hit) / 0.38
      };
      treble += (air - treble) * 0.15;
      if (opts.reducedMotion) Object.assign(s, { bass: 0, high: 0, voice: 0, pulse: 2 });
      core.vector(g, d, s, Math.min(w, h) * 0.42, w / 2, h / 2, 1, false, tree);
    },
    destroy() {}
  };
}
