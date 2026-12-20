import './genepool-core.js';
export const info = { context: '2d', w: 512, h: 288 };
export function create(opts = {}) {
  const core = globalThis.NOBODY_VIS.genepool;
  let d = core.genes({}),
    follow = core.live(d),
    w = info.w,
    h = info.h;
  return {
    setTrack(t) {
      d = core.genes(t || {});
      follow = core.live(d);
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
      g.fillStyle = '#020b10';
      g.fillRect(0, 0, w, h);
      const s = opts.reducedMotion
        ? core.specimen(d)
        : follow(t, band(40, 125), band(350, 3000), band(3600, 8000));
      core.draw(g, d, s, w, h);
    },
    destroy() {}
  };
}
