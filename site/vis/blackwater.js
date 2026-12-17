import './blackwater-core.js';
export const info = { context: '2d', w: 512, h: 288 };
export function create(opts = {}) {
  const core = globalThis.NOBODY_VIS.blackwater,
    s = core.sea(),
    env = document.createElement('canvas');
  let w = info.w,
    h = info.h,
    last;
  function paint() {
    core.sky(env, w, h, s.weather);
  }
  paint();
  return {
    setTrack(t) {
      s.track(t || {});
      paint();
    },
    resize(width, height) {
      w = width;
      h = height;
      paint();
    },
    draw(g, bytes, wave, t) {
      const bin = (opts.sampleRate || 48000) / (2 * bytes.length);
      const band = (lo, hi) => {
        let sum = 0;
        const a = Math.floor(lo / bin),
          b = Math.min(bytes.length, Math.ceil(hi / bin));
        for (let i = a; i < b; i++) sum += bytes[i];
        return sum / (255 * Math.max(1, b - a));
      };
      s.step(
        last == null ? 1 / 30 : Math.max(0, Math.min(0.1, t - last)),
        true,
        band(40, 120),
        band(350, 3100),
        band(4800, 12000),
        band(40, 8000),
        opts.reducedMotion
      );
      last = t;
      core.draw2d(g, s, env);
    },
    destroy() {
      env.width = env.height = 0;
    }
  };
}
