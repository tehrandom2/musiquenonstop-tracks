import './apparition-core.js';
export const info = { context: '2d', w: 512, h: 288 };
export function create(opts = {}) {
  const core = globalThis.NOBODY_VIS.apparition;
  const e = core.engine(8000);
  let w = info.w,
    h = info.h,
    last = null;
  e.track({ seed: 1 });
  return {
    setTrack(entry) {
      e.track(entry || {});
    },
    resize(width, height) {
      w = width;
      h = height;
    },
    draw(g, bytes, wave, t) {
      const avg = (lo, hi) => {
        let sum = 0;
        const bin = (opts.sampleRate || 48000) / (2 * bytes.length);
        const start = Math.floor(lo / bin),
          end = Math.min(bytes.length, Math.ceil(hi / bin));
        for (let i = start; i < end; i++) sum += bytes[i];
        return sum / Math.max(1, end - start) / 255;
      };
      e.step(
        last == null ? 1 / 30 : Math.min(0.1, t - last),
        true,
        avg(40, 125),
        avg(350, 3100),
        avg(40, 8000),
        opts.reducedMotion
      );
      last = t;
      core.draw2d(g, e, { w, h, y: h / 2, scale: Math.min(w, h) * 0.44 });
    },
    destroy() {
      e.from = e.to = e.alt = null;
    }
  };
}
