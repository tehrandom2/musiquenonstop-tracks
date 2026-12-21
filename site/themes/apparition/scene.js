// APPARITION v2: one pool of bits. Every dot on the page is a slot in the same buffer: the objects the song builds, the
// letters, frames, fills, covers and controls of the interface, and the loose matter they are made from. A slot has a home
// in the reservoir (a curl-noise drift whose speed follows the mix), a target, and three times: when it leaves, when it
// lands, when it lets go. Object bits land in a cloud. A single musical coordinate per half brings them home once,
// then their position, size and colour are frozen until release. The CPU writes a slot only when its target changes.
window.Apparition = window.Apparition || {};
Apparition.scene = function (ctx, host, wheel, timeline) {
  'use strict';
  const OBJ = () => NOBODY_VIS.apparitionObjects,
    DRV = () => NOBODY_VIS.apparitionDrive;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const FAR = 1e9;
  const HOLD = 1.05; // seconds a blow-apart takes to settle before anything re-forms (and before a slot is re-used)
  const LOOKAHEAD = 1.3; // the file is known: bits start their flight early and arrive on the note
  const QUIET = 8; // rectangles the loose matter keeps out of (the interface panels)
  let canvas = null,
    layer = null,
    g = null,
    gpu = null,
    geometry = null,
    material = null,
    cloud = null,
    world = null,
    camera = null,
    onLost = null,
    last,
    lost = false,
    disposed = false;
  const state = { gallery: false, jog: false, hidden: false, ui: false };

  // ---- the pool: [0, xN) is kept for the waveform, playhead and wheel; [xN, uiN) for the page; the rest is two object halves
  let N = 0,
    uiN = 0,
    xN = 0,
    H = 0;
  let to, from, T, col, attrs, tint, landing;
  const settle = [0, 0];
  let dirty = null;
  const touchRange = (a, b) => {
    const k = a < uiN ? 0 : 1;
    if (!dirty[k]) dirty[k] = [a, b];
    else (dirty[k][0] = Math.min(dirty[k][0], a)), (dirty[k][1] = Math.max(dirty[k][1], b));
  };
  const rand01 = (s) => {
    s = Math.sin(s * 127.1) * 43758.5453;
    return s - Math.floor(s);
  };
  const wall = () => performance.now() / 1000;

  function size() {
    const phone = innerWidth < 700;
    return gpu ? (phone ? 24000 : 120000) : phone ? 8000 : 18000;
  }
  function pools(n) {
    N = n;
    const phone = innerWidth < 700;
    uiN = gpu ? Math.round(n * (phone ? 0.5 : 0.48)) : 0;
    xN = Math.round(uiN * (phone ? 0.14 : 0.1));
    H = Math.floor((N - uiN) / 2);
    landing = new Float32Array(N * 3);
    to = new Float32Array(N * 3);
    from = new Float32Array(N * 3);
    T = new Float32Array(N * 4);
    col = new Float32Array(N * 4);
    tint = gpu ? null : new Uint16Array(N);
    for (let i = 0; i < N; i++) {
      T[i * 4] = FAR;
      T[i * 4 + 1] = FAR;
      T[i * 4 + 2] = FAR;
      T[i * 4 + 3] = rand01(i + 1.7);
      col[i * 4 + 3] = 2;
    }
    // lane 0: the page; lane 1: the waveform, playhead and wheel; lane 2: the object halves, lent to the page while the
    // browser is up (no object is built then) and taken back when it closes (that switch blows everything apart anyway)
    lanes = [
      { q: Array.from({ length: uiN - xN }, (_, i) => xN + i), h: 0 },
      { q: Array.from({ length: xN }, (_, i) => i), h: 0 },
      { q: gpu ? Array.from({ length: N - uiN }, (_, i) => uiN + i) : [], h: 0 }
    ];
    freeAt = new Float32Array(N);
    cells.clear();
    short.clear();
    halves = [null, null];
    dirty = [null, null];
  }

  // ---- shaders
  const vertex = `
    attribute vec3 aTo, aFrom;
    attribute vec4 aT, aCol;
    uniform vec2 screen, settle;
    uniform vec3 burst;
    uniform float time, flow, pixel, reduce, dust, dustSize, swirl, quietN;
    uniform vec4 orbit;   // the swarm: ring centre x, y, its x radius, the swarm's screen angle (the planner's own)
    uniform vec4 orbit2;  // the ring's y radius, share of members shown, on (0/1), arc the swarm spans (radians)
    uniform vec3 swarmCol;
    uniform vec4 quiet[${QUIET}];
    varying vec4 vColor;
    varying float vUi;
    float h1(float n){ return fract(sin(n*127.1)*43758.5453); }
    vec2 g2(vec2 p){ p = vec2(dot(p,vec2(127.1,311.7)), dot(p,vec2(269.5,183.3))); return fract(sin(p)*43758.5453)*2.-1.; }
    float gnoise(vec2 p){
      vec2 i = floor(p), f = fract(p), u = f*f*(3.-2.*f);
      return mix(mix(dot(g2(i),f), dot(g2(i+vec2(1.,0.)),f-vec2(1.,0.)),u.x),
                 mix(dot(g2(i+vec2(0.,1.)),f-vec2(0.,1.)), dot(g2(i+vec2(1.,1.)),f-vec2(1.,1.)),u.x), u.y);
    }
    // the curl of a noise field: divergence-free, so loose matter swirls in streams instead of bunching up
    vec2 curl(vec2 p){
      const float e = .07;
      return vec2(gnoise(p+vec2(0.,e))-gnoise(p-vec2(0.,e)), gnoise(p-vec2(e,0.))-gnoise(p+vec2(e,0.)))/(2.*e);
    }
    // the reservoir: a home on the screen carried along the curl field; the field moves as the mix plays (flow)
    vec2 drift(float s){
      vec2 p = vec2(h1(s), h1(s+7.13))*screen;
      for (int i = 0; i < 3; i++) p += curl(p*.0032 + vec2(flow*.11, -flow*.07) + float(i)*3.7)*40.;
      return p;
    }
    bool hushed(vec2 p){
      for (int i = 0; i < ${QUIET}; i++) {
        if (float(i) >= quietN) break;
        vec4 r = quiet[i];
        if (p.x > r.x && p.y > r.y && p.x < r.z && p.y < r.w) return true;
      }
      return false;
    }
    // a swarm member's place: its share of the arc and the ring's thickness come from its seed alone, with hashes that
    // give the same answer in float32 and float64 (the CPU predicts where a member leaves from with the same numbers)
    vec3 seeds(float s){
      float u1 = fract(s*97.13);
      float u2 = fract(u1*u1*317.9 + s*13.7);
      float u3 = fract(u2*u1*211.3 + .71);
      return vec3(u1, u2, u3);
    }
    // the ring hugs the object's box (a tall object, a tall ring); a member sits at its screen angle on it, with some
    // thickness and lift; its lower half is the near side
    vec2 swarmAt(float s, float th){
      vec3 u = seeds(s);
      float a = th + (u.x - .5)*orbit2.w;
      vec2 d = vec2(cos(a), sin(a));
      float r = 1./sqrt(d.x*d.x/(orbit.z*orbit.z) + d.y*d.y/(orbit2.x*orbit2.x));
      float m = min(orbit.z, orbit2.x);
      r += (u.y - .5)*.35*m;
      return orbit.xy + d*r + vec2(0., (u.z - .5)*.22*m);
    }
    float frontOf(float s, float th){ return .5 + .5*sin(th + (seeds(s).x - .5)*orbit2.w); }
    void main(){
      float s = aT.w;
      vec2 L = drift(s);
      float t0 = aT.x, t1 = aT.y, tr = aT.z;
      float ui = aTo.z < 0. ? 1. : 0.;
      float shell = aCol.w < 0. ? 1. : 0.;
      float size = abs(aCol.w);
      vec3 loose = vec3(.34,.62,.6);
      vec2 pos = L;
      vec3 c = loose;
      float alpha = dust*(.5+.8*h1(s+2.));
      float sz = dustSize*(.7+.6*h1(s+4.));
      float isDust = 1.;
      // a member of the swarm: an object bit waiting to be deposited (aFrom.z 2 once its deposit is scheduled, 3 before)
      float member = aFrom.z > 1.5 && aTo.z >= 0. ? 1. : 0.;
      // The position attribute holds the cloud landing and the half index. Flight, rest and release
      // share one destination, including a pause or seek before the object has taken shape.
      vec2 target = aTo.xy;
      if (member > .5) {
        float f = position.z < .5 ? settle.x : settle.y;
        if (reduce > .5) f = step(s, f);
        if (f < 1.) target = mix(position.xy, target, f);
      }
      if (member > .5 && orbit2.z > .5 && time < t0 && time < tr) {
        float fr = frontOf(s, orbit.w);
        pos = swarmAt(s, orbit.w);
        c = mix(swarmCol*.85, vec3(1.), .06*fr);
        alpha = step(h1(s+27.), orbit2.y)*(.25 + .5*fr);
        sz = (1. + .9*fr)*(dustSize/1.25);
        isDust = 1.;
      } else if (reduce > .5) {
        // reduced motion: nothing flies; a bit fades in where it belongs and fades out where it was
        if (time >= tr) {
          float f = 1.-smoothstep(0.,.45,time-tr);
          if (f > 0.) { pos = target; c = aCol.rgb; alpha = f; sz = size; isDust = 0.; }
        } else if (time >= t0) {
          pos = target; c = aCol.rgb; alpha = smoothstep(t0, t0+.4, time); sz = size; isDust = 0.;
        }
      } else if (time >= tr) {
        float u = time - tr;
        vec2 d = target - burst.xy;
        float ang = h1(s+3.1)*6.2832;
        vec2 dir = normalize(d + vec2(1e-3) + 90.*vec2(cos(ang), sin(ang)));
        float sp = (260. + 820.*h1(s+5.2)) * burst.z;
        float kd = 2.4;
        vec2 sc = target + dir*sp*(1.-exp(-kd*u))/kd + vec2(0., 190.*u*u*h1(s+1.9));
        float back = smoothstep(.35, HOLD, u);
        // the afterglow: scattered matter settles as a faint cloud that keeps a hint of its colour and fades into the
        // reservoir over two seconds, so the page is never an empty black between the blow-apart and the re-form
        float glow = 1. - smoothstep(HOLD*.8, HOLD + 2.2, u);
        float cloud = .5*glow*(.55 + .8*h1(s+2.));
        // an object's bit goes back into the swarm, everything else into the reservoir
        vec2 home = member > .5 && orbit2.z > .5 ? swarmAt(s, orbit.w) : L;
        pos = mix(sc, home, back);
        c = mix(aCol.rgb*1.15 + .15, mix(loose, aCol.rgb, .55*glow), back);
        alpha = mix(1., max(alpha, cloud), back);
        sz = mix(size*1.2, max(sz, mix(sz, max(1.6, size*.8), glow)), back);
        isDust = step(.999, back);
      } else if (time >= t0) {
        float e = clamp((time-t0)/max(t1-t0, 1e-3), 0., 1.);
        isDust = 0.;
        if (e >= 1.) {
          // locked: exactly where it belongs, its own size and colour, nothing else
          pos = target; c = aCol.rgb; alpha = 1.; sz = size;
        } else {
          float k = 1.-pow(1.-e, 3.);
          vec2 a = aFrom.z > .5 ? aFrom.xy : L;
          vec2 lin = mix(a, target, k);
          // the flight streams along the curl field; its swirl grows with the mix level
          // (a move of the interface, aFrom.z 1, is a straight slide; a deposit from the swarm curls like a flight from the
          // reservoir)
          vec2 sw = aFrom.z > .5 && aFrom.z < 1.5 ? vec2(0.) : curl(lin*.0045 + vec2(flow*.2, s*5.3))*swirl*(member > .5 ? .45 : 1.);
          pos = lin + sw*sin(3.14159*k);
          float arrive = smoothstep(.0, 1., k);
          float flare = 4.*e*(1.-e);
          // a drum-shell bit snaps white near the end of its flight; the accent is over before it locks
          float snap = shell*smoothstep(.5,.78,e)*(1.-smoothstep(.78,.98,e));
          c = mix(loose, aCol.rgb, arrive) + flare*.3*(1.-ui) + snap*.75;
          alpha = mix(.55, 1., smoothstep(0.,.5,e));
          float straight = aFrom.z > .5 && aFrom.z < 1.5 ? 1. : 0.;
          sz = mix(dustSize*1.4, size, arrive)*(1.+.5*flare*(1.-straight)*(1.-ui) + .6*snap);
        }
      }
      // loose matter keeps off the interface panels, and an object (formed or on its way) never shows through a panel;
      // only a blow-apart flies across them
      if ((isDust > .5 || (ui < .5 && time < tr)) && hushed(pos)) alpha = 0.;
      gl_Position = vec4(pos/screen*vec2(2.,-2.)+vec2(-1.,1.), 0., 1.);
      gl_PointSize = max(1., sz*pixel);
      vColor = vec4(c, alpha);
      vUi = ui*(1.-isDust);
    }`.replace(/HOLD/g, HOLD.toFixed(2));
  const fragment = `
    varying vec4 vColor;
    varying float vUi;
    void main(){
      vec2 p = gl_PointCoord*2.-1.;
      float disc = 1. - smoothstep(.7, 1., dot(p,p));
      vec2 q = p*p;
      float square = 1. - smoothstep(.6, 1., q.x*q.x + q.y*q.y);
      // matter is round; the interface is set in rounded square dots on a pixel grid, so type reads clean
      vec3 rgb = vColor.rgb * vColor.a * mix(disc, square, vUi);
      gl_FragColor = vec4(rgb, max(max(rgb.r, rgb.g), rgb.b));
    }`;

  function attribute(name, array, itemSize) {
    const { BufferAttribute, DynamicDrawUsage } = ctx.libs().THREE;
    const a = new BufferAttribute(array, itemSize);
    a.setUsage(DynamicDrawUsage);
    geometry.setAttribute(name, a);
    return a;
  }
  function makeGeometry(T3) {
    geometry = new T3.BufferGeometry();
    attrs = [attribute('position', landing, 3), attribute('aTo', to, 3), attribute('aFrom', from, 3), attribute('aT', T, 4), attribute('aCol', col, 4)];
    geometry.setDrawRange(0, N);
    if (cloud) cloud.geometry = geometry;
    else {
      cloud = new T3.Points(geometry, material);
      cloud.frustumCulled = false;
      world.add(cloud);
    }
  }
  // everything the scene holds on the GPU and in the page: listeners first, then geometry, material, renderer, context
  function release() {
    if (canvas && onLost) canvas.removeEventListener('webglcontextlost', onLost);
    onLost = null;
    geometry?.dispose();
    material?.dispose();
    if (gpu) {
      gpu.dispose();
      try {
        gpu.forceContextLoss();
      } catch {
        /* the context may already be gone */
      }
    }
    gpu = geometry = material = cloud = world = camera = g = attrs = null;
    layer?.remove();
    layer = canvas = null;
  }
  function setup(n) {
    release();
    layer = document.createElement('div');
    layer.className = 'ap-bitlayer';
    canvas = document.createElement('canvas');
    canvas.className = 'ap-field';
    canvas.ariaHidden = 'true';
    layer.append(canvas);
    document.body.append(layer);
    const T3 = ctx.libs()?.THREE;
    let gl = null;
    if (T3 && !lost) {
      try {
        gl = canvas.getContext('webgl2', { alpha: true, antialias: false });
      } catch {
        gl = null;
      }
    }
    if (gl) {
      gpu = new T3.WebGLRenderer({ canvas, context: gl, alpha: true, antialias: false });
      onLost = () => {
        lost = true;
        // not inside the event: fall back to 2D on the next task, outside any frame
        setTimeout(() => {
          if (disposed) return;
          setup();
          if (slug) track(ctx.S.bySlug[slug]);
          ui?.refresh();
        }, 0);
      };
      canvas.addEventListener('webglcontextlost', onLost, { once: true });
      world = new T3.Scene();
      camera = new T3.Camera();
      material = new T3.ShaderMaterial({
        vertexShader: vertex,
        fragmentShader: fragment,
        uniforms: {
          screen: { value: [1, 1] },
          settle: { value: settle },
          burst: { value: [0, 0, 1] },
          time: { value: 0 },
          flow: { value: 0 },
          pixel: { value: 1 },
          reduce: { value: 0 },
          dust: { value: 0.1 },
          dustSize: { value: 1.25 },
          swirl: { value: 100 },
          quietN: { value: 0 },
          orbit: { value: [0, 0, 1, 0] },
          orbit2: { value: [0.4, 0, 0, 1.4] },
          swarmCol: { value: [0.6, 0.6, 0.7] },
          quiet: { value: Array.from({ length: QUIET }, () => new T3.Vector4(0, 0, 0, 0)) }
        },
        depthTest: false,
        depthWrite: false,
        transparent: true,
        premultipliedAlpha: true,
        blending: T3.AdditiveBlending
      });
      pools(n || size());
      makeGeometry(T3);
    } else {
      g = canvas.getContext('2d');
      pools(n || size());
    }
    state.ui = !!gpu;
    resize();
    layoutDirty = true;
  }
  // the pool replaced by a smaller one on the same renderer (no new context, nothing to leak)
  function replacePool(n) {
    if (gpu) {
      geometry.dispose();
      pools(n);
      makeGeometry(ctx.libs().THREE);
    } else pools(n);
    ui?.refresh();
  }
  // for tools and checks: shed now (the frame's own path waits for a blow-apart)
  function shrink(n) {
    replacePool(n);
    if (slug) track(ctx.S.bySlug[slug]);
  }
  // the object-half size a pool of n bits would have (the same arithmetic as pools())
  function halfFor(n) {
    const ui0 = gpu ? Math.round(n * (innerWidth < 700 ? 0.5 : 0.48)) : 0;
    return Math.floor((n - ui0) / 2);
  }
  function resize() {
    if (!canvas) return;
    const dpr = Math.min(devicePixelRatio, 3);
    canvas.width = Math.round(innerWidth * dpr);
    canvas.height = Math.round(innerHeight * dpr);
    if (gpu) gpu.setSize(canvas.width, canvas.height, false);
    else g.setTransform(dpr, 0, 0, dpr, 0, 0);
    pixel = dpr;
    layoutDirty = true;
  }
  let pixel = 1,
    layoutDirty = true;

  // ---- writing a slot (kind < 0 marks an interface dot)
  function form(slot, x, y, kind, r, gg, b, sizeDev, t0, t1, fromX, fromY, hasFrom, shell) {
    const i3 = slot * 3,
      i4 = slot * 4;
    to[i3] = x;
    to[i3 + 1] = y;
    to[i3 + 2] = kind;
    from[i3] = fromX;
    from[i3 + 1] = fromY;
    from[i3 + 2] = hasFrom === true ? 1 : hasFrom || 0; // 1 a straight slide, 2 a deposit leaving the swarm
    T[i4] = t0;
    T[i4 + 1] = t1;
    T[i4 + 2] = FAR;
    col[i4] = r;
    col[i4 + 1] = gg;
    col[i4 + 2] = b;
    col[i4 + 3] = shell ? -sizeDev : sizeDev;
    if (tint) tint[slot] = (Math.min(15, (r * 16) | 0) << 8) | (Math.min(15, (gg * 16) | 0) << 4) | Math.min(15, (b * 16) | 0);
    touchRange(slot, slot + 1);
  }
  // a bit that has begun its flight scatters; one still waiting to leave the reservoir simply stays there
  function letGo(slot, t) {
    const i = slot * 4;
    if (T[i] >= FAR || T[i + 2] < FAR) return;
    if (T[i] > t) T[i] = T[i + 1] = FAR;
    else T[i + 2] = t;
    touchRange(slot, slot + 1);
  }
  const hsl = (h, s, l) => {
    h = (((h % 360) + 360) % 360) / 360;
    const q = l < 0.5 ? l * (1 + s) : l + s - l * s,
      p = 2 * l - q;
    const f = (t) => ((t = (t + 1) % 1), t < 1 / 6 ? p + (q - p) * 6 * t : t < 0.5 ? q : t < 2 / 3 ? p + (q - p) * (2 / 3 - t) * 6 : p);
    return [f(h + 1 / 3), f(h), f(h - 1 / 3)];
  };

  // ---- the interface cells: one list of descriptors in, slots out
  // A descriptor: {key, pts (css x,y pairs), rgb [r,g,b,a], ver, size, w? (per-dot intensity), cols? (per-dot rgb)}.
  // Slots come from two lanes of free slots (the page, and the reserve for the waveform and wheel). A released slot cools
  // for HOLD seconds before it is handed out again, so its scatter is never cut short. A cell that could not get all its
  // slots is topped up every frame until it is whole.
  let lanes, freeAt;
  const cells = new Map(),
    short = new Set();
  let uiHold = 0,
    uiPitch = 2;
  function take(n, now, lane) {
    const out = [];
    const pull = (L) => {
      while (out.length < n && L.h < L.q.length) {
        const s = L.q[L.h];
        if (freeAt[s] > now) break;
        out.push(s);
        L.h++;
      }
      if (L.h > 4096) (L.q = L.q.slice(L.h)), (L.h = 0);
    };
    pull(lanes[lane]);
    if (lane === 1) pull(lanes[0]);
    if (lending()) pull(lanes[2]);
    return Int32Array.from(out);
  }
  let galleryAt = 0,
    lent = false;
  const lending = () => state.gallery && wasGallery && wall() >= galleryAt + HOLD;
  function giveBack(slot, t) {
    freeAt[slot] = t + (reduced.matches ? 0.5 : HOLD);
    lanes[slot < xN ? 1 : slot < uiN ? 0 : 2].q.push(slot);
  }
  function formCell(c, d, now, delay, quick, start = 0) {
    const [r, gr, b, a] = d.rgb,
      n = c.slots.length;
    const dot = d.size ?? (uiPitch * 0.78) / pixel;
    for (let k = start; k < n; k++) {
      const x = d.pts[k * 2],
        y = d.pts[k * 2 + 1];
      const s = c.slots[k];
      const j = rand01(s * 0.37 + 11.1);
      // a page-sized change forms row by row; a digit ticking over is quick
      const t0 = quick ? now + 0.02 + j * 0.06 : now + delay + (y / innerHeight) * 0.55 + j * 0.3;
      const dur = reduced.matches ? 0.35 : quick ? 0.2 + 0.2 * rand01(s * 0.91 + 3.3) : 0.5 + 0.5 * rand01(s * 0.91 + 3.3);
      const w = d.w ? d.w[k] : 1;
      const origin = d.spray && !reduced.matches ? (k === 0 || !c.origin ? (c.origin = swarmPoint()) : c.origin) : null;
      if (d.spray && !reduced.matches && !origin && now - (c.waitFrom ??= now) < 2.5) {
        // no swarm yet (just after a blow-apart): the column waits, and forms from the swarm once there is one
        awaitingSwarm.add(c);
        return;
      }
      if (origin) {
        // deposited from the swarm: the bit leaves the swarm's place on its orbit and curls down to its spot
        const st = now + delay * 0.2 + j * 0.35,
          fl = 0.55 + 0.45 * rand01(s * 0.91 + 3.3);
        const R0 = d.cols ? d.cols[k * 3] : r,
          G0 = d.cols ? d.cols[k * 3 + 1] : gr,
          B0 = d.cols ? d.cols[k * 3 + 2] : b;
        form(s, x, y, -1, R0 * a * w, G0 * a * w, B0 * a * w, dot, st, st + fl, origin[0] + (rand01(s * 1.7) - 0.5) * 60, origin[1] + (rand01(s * 2.3) - 0.5) * 30, 2, false);
        continue;
      }
      const R = d.cols ? d.cols[k * 3] : r,
        G = d.cols ? d.cols[k * 3 + 1] : gr,
        B = d.cols ? d.cols[k * 3 + 2] : b;
      form(s, x, y, -1, R * a * w, G * a * w, B * a * w, dot, t0, t0 + dur, 0, 0, false, false);
    }
  }
  function retarget(c, d, now) {
    const n = c.slots.length;
    for (let k = 0; k < n; k++) {
      const s = c.slots[k],
        i3 = s * 3;
      const ox = to[i3],
        oy = to[i3 + 1];
      const nx = d.pts[k * 2],
        ny = d.pts[k * 2 + 1];
      if (nx === ox && ny === oy) continue;
      const i4 = s * 4;
      // a bit still on its way keeps flying; it just has a new place to land
      if (T[i4 + 1] > now) {
        to[i3] = nx;
        to[i3 + 1] = ny;
        touchRange(s, s + 1);
        continue;
      }
      to[i3] = nx;
      to[i3 + 1] = ny;
      from[i3] = ox;
      from[i3 + 1] = oy;
      from[i3 + 2] = 1;
      T[i4] = now;
      T[i4 + 1] = now + 0.16;
      touchRange(s, s + 1);
    }
  }
  function dropSlots(slots, now, spread) {
    for (const s of slots) {
      const t = now + rand01(s * 1.31) * spread;
      letGo(s, t);
      giveBack(s, t);
    }
  }
  // a letter of an edited field goes back to loose matter at once and its slot is free at once: typing must never wait
  // for a blow-apart to finish
  function vanish(slots) {
    for (const s of slots) {
      const i = s * 4;
      T[i] = T[i + 1] = T[i + 2] = FAR;
      freeAt[s] = 0;
      lanes[s < xN ? 1 : s < uiN ? 0 : 2].q.push(s);
      touchRange(s, s + 1);
    }
  }
  const retire = (c, slots, now, spread) => (c.key.startsWith('in|') ? vanish(slots) : dropSlots(slots, now, spread));
  function grow(c, now, quick) {
    const have = c.slots.length;
    if (have >= c.want) return;
    const extra = take(c.want - have, now, c.layer === 'extra' ? 1 : 0);
    if (!extra.length) return;
    const merged = new Int32Array(have + extra.length);
    merged.set(c.slots);
    merged.set(extra, have);
    c.slots = merged;
    formCell(c, c.d, now, 0, quick, have);
  }
  // Called with every descriptor of one layer as it is now. Only what differs from the last call is touched: cells that
  // went away and the tails of cells that shrank are retired first, then new cells and growth are allocated.
  function setCells(list, layerName = 'dom') {
    if (!gpu) return;
    const now = wall();
    if (now < uiHold) return false;
    const want = new Map();
    for (const d of list) want.set(d.key, d);
    for (const [key, c] of cells)
      if (c.layer === layerName && !want.has(key)) {
        retire(c, c.slots, now, 0.25);
        cells.delete(key);
        short.delete(c);
      }
    let fresh = 0;
    for (const d of list) {
      const c = cells.get(d.key);
      if (!c) fresh++;
      else if (d.ver !== c.ver && d.pts.length / 2 < c.slots.length) {
        const n = d.pts.length / 2;
        retire(c, c.slots.subarray(n), now, 0);
        c.slots = c.slots.slice(0, n);
      }
    }
    const quick = fresh < 40 && cells.size > 100;
    for (const d of list) {
      let c = cells.get(d.key);
      const n = d.pts.length / 2;
      if (!c) {
        c = { key: d.key, slots: take(n, now, layerName === 'extra' ? 1 : 0), ver: d.ver, layer: layerName, d, want: n };
        cells.set(d.key, c);
        formCell(c, d, now, 0.05, quick || d.key.startsWith('in|')); // what is typed forms at once
      } else if (d.ver !== c.ver) {
        c.ver = d.ver;
        c.d = d;
        c.want = n;
        retarget(c, d, now);
        grow(c, now, true);
      } else c.d = d;
      if (c.slots.length < c.want) short.add(c);
      else short.delete(c);
    }
    return true;
  }
  function topUp(now) {
    if (!short.size || now < uiHold) return;
    for (const c of short) {
      if (cells.get(c.key) !== c) {
        short.delete(c);
        continue;
      }
      grow(c, now, true);
      if (c.slots.length >= c.want) short.delete(c);
    }
  }
  let blasts = 0;
  function blastUI(now) {
    blasts++;
    uiReleasedAt = now;
    for (const c of cells.values())
      for (const s of c.slots) {
        letGo(s, now + rand01(s * 2.1) * 0.12);
        giveBack(s, now);
      }
    cells.clear();
    short.clear();
    uiHold = now + (reduced.matches ? 0.5 : HOLD);
    // the page has to be read again once the hold is over, whether or not anything on it changes (a pause changes nothing)
    ui?.refresh();
  }

  // ---- the objects
  let F = null,
    plan = null,
    halves = [null, null],
    slug,
    loading = false,
    token = 0,
    deckLast = 0,
    wallLast = 0,
    wasPlaying = null,
    wasGallery = false,
    pendingBuild = 0,
    energy = 0.3,
    flow = 0,
    objectName = '',
    stage = null,
    quietRects = [];
  const objState = { section: -1, built: 0, total: 0 };
  // the stage is everything between the header and the console: the object is scaled to fill it
  function stageBox() {
    const w = innerWidth,
      h = innerHeight,
      phone = w < 700;
    const head = ctx.el.header?.getBoundingClientRect?.() || document.getElementById('header')?.getBoundingClientRect();
    const top = (head && head.bottom > 0 ? head.bottom : phone ? 66 : 84) + (phone ? 8 : 12);
    const deck = ctx.el.transmitter.getBoundingClientRect();
    const bottom = state.hidden || ctx.hidden() || !deck.height ? h - 40 : deck.top - (phone ? 16 : 22);
    return { cx: w / 2, cy: (top + bottom) / 2, w: w * (state.hidden ? 0.8 : phone ? 0.86 : 0.7), h: Math.max(80, bottom - top) };
  }
  // the object of section si on its half, or null while its layout is still being prepared (the caller tries again)
  function ensure(si, force) {
    const h = si % 2;
    let ob = halves[h];
    if (ob && ob.si === si) return ob;
    const ready = prepare(si, H, force);
    if (!ready) return null;
    const { built, lay } = ready;
    ob = { si, h, base: uiN + h * H, lay, built, pR: 0, pS: lay.nR, rel: false, sx: new Float32Array(lay.n), sy: new Float32Array(lay.n), dot: 2, rgb: new Float32Array(lay.n * 3), box: null };
    halves[h] = ob;
    // every slot of the half joins the swarm until it is deposited (the ones the object never uses keep circling)
    for (let k = 0; k < H; k++) {
      const i3 = (ob.base + k) * 3;
      if (from[i3 + 2] < 1.5) from[i3 + 2] = 3;
    }
    touchRange(ob.base, ob.base + H);
    ob.settleAt = settlement(lay);
    settle[h] = ob.settleAt(ctx.deck.currentTime || 0);
    place(ob);
    return ob;
  }
  // a section's object and lock schedule, by section and half-size, computed once and kept (a blow-apart, a browser
  // visit or a seek inside the section re-forms from it). A Web Worker does the work, so no frame waits for it: the
  // next section is asked for while this one plays, the slow-frame budget asks for its smaller size ahead, a seek asks for
  // the section it lands in. Without a worker (a page opened from a file) it runs here, in idle time when it can.
  const prepared = new Map(),
    waiting = new Map();
  let worker = null,
    workerFailed = false,
    workerSlug = null,
    jobId = 0,
    idleJob = 0;
  function keep(key, value) {
    prepared.set(key, value);
    if (prepared.size > 5) prepared.delete(prepared.keys().next().value);
  }
  function startWorker() {
    if (worker || workerFailed || !window.Worker) return worker;
    try {
      worker = new Worker('vis/apparition-worker.js');
      worker.onmessage = (ev) => {
        const m = ev.data,
          w = waiting.get(m.id);
        waiting.delete(m.id);
        if (!w || disposed || w.plan !== plan) return;
        if (m.error) return void (w.failed = true);
        const lay = { ...m.lay, section: plan.sections[m.si] };
        keep(m.si + '|' + m.h, { built: m.built, lay });
      };
      worker.onerror = () => {
        workerFailed = true;
        worker?.terminate();
        worker = null;
      };
    } catch {
      workerFailed = true;
      worker = null;
    }
    return worker;
  }
  const asking = new Set();
  function prepare(si, h, force) {
    if (!plan || si >= plan.sections.length) return null;
    const key = si + '|' + h;
    if (prepared.has(key)) return prepared.get(key);
    const run = () => {
      const built = OBJ().build(plan.sections[si].object, h);
      keep(key, { built, lay: DRV().layout(F, plan, si, built) });
      return prepared.get(key);
    };
    // no feature file: nothing heavy to do (the clock layout), done at once
    if (!F || force) return run();
    if (startWorker()) {
      if (!asking.has(key + '|' + slug)) {
        asking.add(key + '|' + slug);
        const id = ++jobId;
        waiting.set(id, { plan });
        const msg = { id, slug, meta: { slug, duration: F.duration }, si, h };
        if (workerSlug !== slug) (msg.doc = F.doc), (workerSlug = slug);
        worker.postMessage(msg);
      }
      return null;
    }
    if (!idleJob) {
      const mine = plan,
        go = () => {
          idleJob = 0;
          if (!disposed && plan === mine && !prepared.has(key)) run();
        };
      idleJob = window.requestIdleCallback ? requestIdleCallback(go, { timeout: 4000 }) : setTimeout(go, 200);
    }
    return null;
  }
  const prepareSoon = (si) => void prepare(si, H);
  // Smooth the landed fraction in deck time. Only the original lock schedule contributes, never
  // the lookahead cursor. Skip silent intervals, and finish by the last sounding deposit. Sampling
  // the same curve on a seek or rebuild gives the same positions without storing frame history.
  function settlement(lay) {
    const { lockT, n, section } = lay;
    if (!n) return () => 0;
    const rate = F?.rate || 50,
      last = Math.ceil((lockT[n - 1] - section.t) * rate),
      curve = new Float32Array(last + 1);
    let k = 0,
      progress = 0;
    const audible = (t) => !F?.has('mix.level') || F.at('mix.level', t) >= 0.12;
    for (let i = 0; i <= last; i++) {
      const t = section.t + i / rate;
      while (k < n && lockT[k] <= t) k++;
      if (i === last) progress = 1;
      else if (audible(t) && audible(t - 1 / rate)) {
        progress += (k / n - progress) / Math.max(1, Math.min(0.24 * rate, last - i + 1));
      }
      curve[i] = Math.max(0, Math.min(1, (progress - 0.45) / 0.42));
    }
    // A large late payment can otherwise finish the entire collapse in one frame. Reserve
    // a second of sounding time for a full traversal, working back from the last landing.
    let x = 1;
    for (let i = last; i >= 0; i--) {
      const t = section.t + i / rate;
      x = Math.max(x, curve[i]);
      curve[i] = 1 - (1 - x * x * (3 - 2 * x)) ** 2;
      if (audible(t) && audible(t - 1 / rate)) x -= 1 / rate;
    }
    return (t) => {
      if (t < lockT[0]) return 0;
      if (t >= lockT[n - 1]) return 1;
      const u = Math.max(0, (t - section.t) * rate),
        i = Math.floor(u);
      return curve[i] + (curve[i + 1] - curve[i]) * (u - i);
    };
  }
  function place(ob) {
    const st = (stage = stageBox());
    const { built, lay } = ob;
    const scale = Math.min((st.h * 0.94) / built.h, st.w / built.w);
    const area = built.w * built.h * scale * scale * 0.55;
    ob.dot = Math.max(1.3, Math.min(innerWidth < 700 ? 3.4 : 3.4, Math.sqrt(area / Math.max(1, lay.n)) * 0.95));
    let x0 = Infinity,
      y0 = Infinity,
      x1 = -Infinity,
      y1 = -Infinity;
    for (let k = 0; k < lay.n; k++) {
      const i = lay.point[k] * 3;
      const x = (ob.sx[k] = st.cx + built.pos[i] * scale),
        y = (ob.sy[k] = st.cy - built.pos[i + 1] * scale);
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
      const c = hsl(lay.hue[k], 0.38 + 0.55 * lay.tone[k], 0.4 + 0.3 * built.shade[lay.point[k]]);
      ob.rgb[k * 3] = c[0];
      ob.rgb[k * 3 + 1] = c[1];
      ob.rgb[k * 3 + 2] = c[2];
    }
    ob.box = lay.n ? [x0, y0, x1, y1] : null;
    ob.scale = scale;
    const sec = lay.section;
    const pulse = F?.pulse ?? 0.5;
    const notes = F ? F.events('notes').length / Math.max(1, F.duration) : 1;
    // The same song keeps its winding numbers. The tempo sets the lobes and the
    // melody's note density sets how often the ribbon crosses itself.
    ob.folds = Math.max(2, Math.min(7, Math.round((F?.tempo || 0) / 28)));
    ob.turns = Math.min(4, 1 + Math.floor(notes));
    if (plan.beatless && ob.folds === ob.turns) ob.folds++;
    ob.phase = (Math.PI * plan.tonic) / 6;
    // Alternate the viewing axis with winding parity. Brighter sections open the folds.
    const cross = ob.turns % 2;
    const roll = cross * Math.PI * (notes + plan.tonic / 12);
    ob.cos = Math.cos(roll);
    ob.sin = Math.sin(roll);
    ob.turn = F?.key?.mode === 'minor' ? -1 : 1;
    ob.pinch = 0.92 * pulse;
    ob.twist = 0.35 + 1.4 * sec.bright;
    const open = Math.max(0, Math.min(1, 5 * (sec.bright - 0.4)));
    ob.tilt = Math.cos(ob.phase + sec.bright * 2.5 - (cross * open * Math.PI) / 2);
    ob.diffusion = 0.035 + 0.18 * (1 - pulse) + 0.06 * sec.bright;
    ob.rx = st.w * (0.23 + 0.17 * sec.mixLevel);
    ob.ry = st.h * (0.30 + 0.16 * sec.mixLevel);
    ob.frame = ob.box && [Math.min(x0, st.cx - ob.rx), Math.min(y0, st.cy - ob.ry), Math.max(x1, st.cx + ob.rx), Math.max(y1, st.cy + ob.ry)];
  }
  // a deposit: the bit leaves the swarm from where the swarm will be at that moment (the orbit is a function of deck time,
  // so the place is known ahead) and curls in to its target. Kicks and snares carry the white snap, over before the lock.
  function putBit(ob, k, arrive, dur, deckAtArrival) {
    const slot = ob.base + k;
    // Use the unprojected musical phase, before the planner fits the ring to a target.
    // Pulse bunches matter along the ribbon. Brightness twists its front and back apart.
    const j = slot * 3,
      seed = T[slot * 4 + 3],
      z = seed - 0.5;
    const bearing = DRV().orbitAt(plan, ob.lay.lockT[k]).phase + (rand01(seed * 19) - 0.5) * 2.4;
    const angle = bearing + (ob.pinch / ob.folds) * Math.sin(ob.folds * bearing + ob.phase);
    const fold = ob.folds * angle + ob.phase + ob.turn * z * ob.twist;
    const spin = angle * ob.turns + ob.phase + z * 0.35;
    const x = 0.57 * Math.cos(spin) + 0.34 * Math.cos(fold);
    const y = 0.52 * Math.sin(spin) * ob.tilt + 0.4 * Math.sin(fold) * ob.turn;
    landing[j] = stage.cx + ob.rx * (x * ob.cos - y * ob.sin + ob.diffusion * (rand01(seed * 43) - 0.5));
    landing[j + 1] = stage.cy + ob.ry * (x * ob.sin + y * ob.cos + ob.diffusion * (rand01(seed * 71) - 0.5));
    landing[j + 2] = ob.h;
    const i = ob.lay.point[k];
    const kind = ob.lay.kind ? ob.lay.kind[k] : k >= ob.lay.nR ? 1 : 0;
    const leave = deckAtArrival - dur,
      from = activeFor(ob, leave);
    const [fx, fy] = swarmXY(T[slot * 4 + 3], thetaFor(from, leave), ringFor(from));
    form(slot, ob.sx[k], ob.sy[k], ob.built.shade[i], ob.rgb[k * 3], ob.rgb[k * 3 + 1], ob.rgb[k * 3 + 2], ob.dot, arrive - dur, arrive, fx, fy, 2, kind === 1 || kind === 2);
    recent[recentAt++ % recent.length] = [arrive, ob.sx[k], ob.sy[k], kind];
  }
  // flight times by what deposited the bit: a kick peels off and lands fast, a hat drifts in; a build speeds them up
  function flightOf(ob, k) {
    if (reduced.matches) return 0.3;
    const kind = ob.lay.kind ? ob.lay.kind[k] : 0,
      r = rand01(k * 0.41);
    const base = kind === 1 ? 0.28 + 0.12 * r : kind === 2 ? 0.38 + 0.15 * r : kind === 3 ? 0.75 + 0.35 * r : 0.55 + 0.5 * r;
    const build = plan.sections[ob.si].label === 'build' ? 1 - 0.5 * (ob.pR / Math.max(1, ob.lay.n)) : 1;
    return (base * build) / (0.55 + 0.9 * energy);
  }
  // the swarm. Its screen angle comes from the planner's track for the object (the same angle the targets were chosen
  // round); its ring hugs that object's box at the scale the object is drawn. While paused it sways a little (bounded),
  // and the sway is gone within a second of play, before any deposit leaves.
  const orb = { cx: 0, cy: 0, rx: 1, ry: 1, theta: 0, drift: 0, pausedFor: 0 };
  function ringFor(ob) {
    const st = stage || stageBox(),
      ring = DRV().ringOf(ob.built),
      tilt = plan ? DRV().orbitAt(plan, ctx.deck.currentTime || 0).tilt : 0,
      grow = 0.92 + 0.16 * energy,
      b = ob.box || [st.cx - 50, st.cy - 50, st.cx + 50, st.cy + 50];
    const cap = (v, m) => Math.min(m, v);
    const f = settle[ob.h];
    const rx = 1.24 * ob.rx * (1 - f) + ring.rx * ob.scale * f;
    const ry = 1.24 * ob.ry * (1 - f) + ring.ry * ob.scale * f;
    return {
      cx: st.cx * (1 - f) + ((b[0] + b[2]) / 2) * f,
      cy: st.cy * (1 - f) + ((b[1] + b[3]) / 2) * f,
      rx: cap(rx * (1 + tilt) * grow, st.w * 0.5),
      ry: cap(ry * (1 - tilt) * grow, st.h * 0.62)
    };
  }
  function thetaFor(ob, deckT) {
    const angle = DRV().thetaAt(ob.lay, deckT) + orb.drift;
    // A section can end between 20 Hz samples. Ease out that residual over the last
    // fraction of a second so the swarm and its flight origins meet the next cloud exactly.
    const end = ob.lay.section.end,
      next = halves[1 - ob.h];
    if (deckT <= end - 0.35 || next?.si !== ob.si + 1) return angle;
    const f = Math.min(1, 1 - (end - deckT) / 0.35);
    return angle + (next.lay.theta[0] - DRV().thetaAt(ob.lay, end)) * f * f * (3 - 2 * f);
  }
  // the swarm as it is at deck time t: the track and ring of the object whose section holds t (a bit for the next section
  // leaves from the swarm that is on screen, not from the next object's track before it begins)
  function activeFor(ob, deckT) {
    if (!plan) return ob;
    const si = DRV().sectionAt(plan, deckT).i;
    return halves.find((o) => o && o.si === si) || ob;
  }
  function swarmXY(seed, th, ring) {
    const fr = (x) => x - Math.floor(x),
      f = Math.fround;
    const u1 = fr(f(seed * 97.13)),
      u2 = fr(f(f(u1 * u1) * 317.9) + f(seed * 13.7)),
      u3 = fr(f(f(u2 * u1) * 211.3) + 0.71);
    const a = th + (u1 - 0.5) * arcNow,
      dx = Math.cos(a),
      dy = Math.sin(a);
    const m = Math.min(ring.rx, ring.ry);
    const r = 1 / Math.sqrt((dx * dx) / (ring.rx * ring.rx) + (dy * dy) / (ring.ry * ring.ry)) + (u2 - 0.5) * 0.35 * m;
    return [ring.cx + dx * r, ring.cy + dy * r + (u3 - 0.5) * 0.22 * m];
  }
  const recent = new Array(600);
  let recentAt = 0;
  const awaitingSwarm = new Set();
  const ARC = 1.9;
  let arcNow = ARC,
    hitTimes = null;
  // the middle of the swarm on screen, when there is one (the tracker's columns are deposited from it)
  function swarmPoint() {
    const ob = halves.find((o) => o && !o.rel && o.si === objState.section);
    if (!plan || state.gallery || reduced.matches || !ob) return null;
    return swarmXY(0.5, thetaFor(ob, ctx.deck.currentTime || 0), ringFor(ob));
  }
  function freeObject(ob, now) {
    for (let k = 0; k < ob.lay.n; k++) letGo(ob.base + k, now + rand01(k * 0.7) * 0.2);
    ob.rel = true;
  }
  function blastObjects(now) {
    for (const ob of halves) if (ob && !ob.rel) freeObject(ob, now);
    halves = [null, null];
    pendingBuild = now + (reduced.matches ? 0.5 : HOLD);
    touchRange(uiN, N);
  }
  // Put the object back at deck time t, with the scatter it had then.
  function rebuild(t, now) {
    if (!plan) return true;
    const sec = DRV().sectionAt(plan, t);
    const ob = ensure(sec.i, now - rebuildAsked > 3);
    if (!ob) return false;
    for (const o of halves) if (o && o !== ob && !o.rel) freeObject(o, now);
    const [eR, eS] = DRV().lockedAt(ob.lay, t);
    const base = reduced.matches ? 0.05 : 0.1;
    for (let k = 0; k < eR; k++) {
      const arrive = now + base + 0.45 + (k / Math.max(1, eR)) * 1.1 + rand01(k * 0.13) * 0.35;
      putBit(ob, k, arrive, reduced.matches ? 0.3 : 0.6 + 0.5 * rand01(k * 0.29), t + (arrive - now));
    }
    for (let k = ob.lay.nR; k < eS; k++) {
      const arrive = now + base + 0.45 + rand01(k * 0.17) * 1.2;
      putBit(ob, k, arrive, 0.5, t + (arrive - now));
    }
    ob.pR = eR;
    ob.pS = Math.max(ob.lay.nR, eS);
    objState.section = sec.i;
    return true;
  }
  let rebuildAsked = 0;
  function drive(deck, playing, now) {
    if (!plan || loading) return;
    if (state.gallery) return;
    // a seek is the deck moving further than the time that passed (or backwards). A slow or stalled frame is not a seek:
    // treating it as one blew the object apart on every frame and it never built
    const moved = deck - deckLast,
      passed = playing && wallLast ? now - wallLast : 0;
    const seeked = moved < -0.45 || moved > passed + (playing ? 0.45 : 0.05);
    deckLast = deck;
    wallLast = now;
    if (pendingBuild) {
      if (now < pendingBuild) return;
      if (!rebuildAsked) rebuildAsked = now;
      layoutDirty = false;
      if (!rebuild(deck, now)) return; // its layout is still being prepared
      pendingBuild = 0;
      rebuildAsked = 0;
      return;
    }
    if (layoutDirty) {
      layoutDirty = false;
      blastObjects(now);
      return;
    }
    if (seeked) {
      blastObjects(now);
      prepare(DRV().sectionAt(plan, deck).i, H);
      return;
    }
    const sec = DRV().sectionAt(plan, deck);
    if (!halves.some((o) => o && !o.rel)) {
      rebuild(deck, now);
      return;
    }
    // the next section, asked for well ahead
    // sections end: release the finished object
    for (const ob of halves) if (ob && !ob.rel && ob.si !== sec.i && plan.sections[ob.si].end <= deck + 1e-3) freeObject(ob, now);
    if (!playing) return;
    const head = deck + LOOKAHEAD;
    for (const s of [sec.i, sec.i + 1]) {
      if (s >= plan.sections.length || plan.sections[s].t > head) continue;
      const ob = ensure(s);
      if (!ob) continue;
      const [eR, eS] = DRV().lockedAt(ob.lay, head);
      for (let k = ob.pR; k < eR; k++) {
        const arrive = now + (ob.lay.lockT[k] - deck);
        const when = Math.max(arrive, now + 0.2);
        putBit(ob, k, when, flightOf(ob, k), deck + (when - now));
      }
      ob.pR = Math.max(ob.pR, eR);
      for (let k = ob.pS; k < eS; k++) {
        const when = Math.max(now + (ob.lay.lockT[k] - deck), now + 0.1);
        putBit(ob, k, when, 0.12 + 0.14 * rand01(k * 0.77), deck + (when - now));
      }
      ob.pS = Math.max(ob.pS, eS);
    }
    if (plan.sections[sec.i + 1] && plan.sections[sec.i + 1].t - deck < 12) prepareSoon(sec.i + 1);
    const cur = halves.find((o) => o && o.si === sec.i);
    if (cur) {
      objState.section = sec.i;
      objState.built = cur.pR + (cur.pS - cur.lay.nR);
      objState.total = cur.lay.n;
    }
    objectName = sec.object;
  }

  // ---- tracks
  function track(t) {
    if (!t) return;
    slug = t.slug;
    const mine = ++token;
    loading = true;
    blastObjects(wall());
    plan = null;
    F = null;
    prepared.clear();
    asking.clear();
    const done = (f) => {
      if (mine !== token || disposed) return;
      F = f;
      hitTimes = null;
      const dur = (ctx.deck && ctx.deck.duration) || t.duration || 180;
      plan = DRV().plan(F, { slug: t.slug, bpm: t.bpm, duration: F?.duration || dur });
      objState.section = -1;
      loading = false;
      pendingBuild = Math.max(pendingBuild, wall() + 0.05);
      deckLast = ctx.deck.currentTime;
    };
    if (!NOBODY_VIS.features) return done(null);
    NOBODY_VIS.features.load(ctx.src(t.slug)).then(done, () => done(null));
  }
  let palettePair = [190, 280];
  function palette(pair) {
    palettePair = pair;
    host.style.setProperty('--hue', pair[0]);
  }

  // ---- the frame
  const intervals = new Float32Array(90);
  let samples = 0,
    wantN = 0,
    wantAt = 0,
    uiReleasedAt = -1e9;
  // the shed itself, done where nothing is formed: at the end of a blow-apart of the object AND the interface, just
  // before both re-form, with the smaller object's layout already prepared (the renderer stays, the plan stays)
  function shedNow(t) {
    const n = wantN;
    wantN = 0;
    replacePool(n);
    if (plan) pendingBuild = t + 0.05; // the object re-forms a few frames later, not in the frame that replaced the pool
  }
  // the smaller layout of the section on the stage, asked for before the shed needs it
  function prepareFor(n) {
    if (!plan) return true;
    return !!prepare(DRV().sectionAt(plan, ctx.deck.currentTime || 0).i, halfFor(n));
  }
  function frame(A, playing, now) {
    if (disposed || !to || !canvas) return;
    const t = wall();
    const raw = last ? (now - last) / 1000 : 0;
    const dt = Math.max(0, Math.min(0.12, last ? raw : 0.016));
    last = now;
    // slow-frame budget (both renderers): the median of the last 90 frame intervals (a lone stall does not move a
    // median; a machine that is slow all the time does, however slow) over 33 ms means a third of the bits will go.
    // Only frame intervals over a second (a hidden tab, a debugger) are left out. The bits are never pulled out from
    // under a formed page: the shed waits for a blow-apart of the object and the interface together, at its end, with the
    // smaller layout prepared; if none comes within 10 s, the page is blown apart once to make room.
    if (raw > 0 && raw <= 1) {
      intervals[samples++ % 90] = raw;
      if (samples >= 90 && samples % 90 === 0 && !wantN) {
        const sorted = Array.from(intervals).sort((a, b) => a - b),
          floor = gpu ? 8000 : 3000;
        if (sorted[45] > 0.033 && N > floor) (wantN = Math.max(floor, Math.round(N * 0.64))), (wantAt = t);
      }
    }
    if (wantN) {
      const ready = prepareFor(wantN);
      if (ready && t - wantAt > 10 && (!pendingBuild || state.gallery) && t >= uiHold) {
        blastObjects(t);
        blastUI(t);
      }
      const uiApart = t - uiReleasedAt < HOLD + 0.6 && t >= uiHold - 0.05;
      if (ready && uiApart && (pendingBuild || state.gallery) && t >= pendingBuild - 0.05) shedNow(t);
    }
    const deck = ctx.deck.currentTime || 0;
    const live = A.loud || 0;
    // the mix level drives how fast loose matter streams and how fast bits fly
    const level = F ? F.at('mix.level', deck) : live;
    energy += (level - energy) * Math.min(1, dt * 2);
    flow += dt * (reduced.matches ? 0 : (0.2 + 1.5 * energy) * (playing ? 1 : 0.2));
    // play and pause blow everything apart and put it back; so do browser and visualiser
    if (wasPlaying !== null && playing !== wasPlaying) {
      blastObjects(t);
      blastUI(t);
    }
    wasPlaying = playing;
    if (state.gallery !== wasGallery) {
      wasGallery = state.gallery;
      galleryAt = t;
      blastObjects(t);
      blastUI(t);
    }
    if (!state.gallery) {
      const st = stageBox();
      if (stage && Math.abs(stage.cy - st.cy) + Math.abs(stage.w - st.w) + Math.abs(stage.h - st.h) > 2) layoutDirty = true;
      drive(deck, playing, t);
      // Leave the releasing half at its last position through the blow-apart.
      for (const ob of halves) if (ob && !ob.rel) settle[ob.h] = ob.settleAt(deck);
    }
    // tracker columns that waited for the swarm form as soon as it is there
    if (awaitingSwarm.size && (swarmPoint() || awaitingSwarm.size > 0)) {
      for (const c of awaitingSwarm) {
        if (cells.get(c.key) !== c) {
          awaitingSwarm.delete(c);
          continue;
        }
        if (swarmPoint() || t - (c.waitFrom ?? t) >= 2.5) {
          awaitingSwarm.delete(c);
          formCell(c, c.d, t, 0, true, 0);
        }
      }
    }
    if (gpu) {
      // the browser's loan of the object pool starts (or ends): the page is read again with the room it has now
      const lend = lending();
      if (lend !== lent) {
        lent = lend;
        ui?.refresh();
      }
      topUp(t);
      flush();
      const w = innerWidth,
        h = innerHeight;
      const u = material.uniforms;
      u.screen.value = [w, h];
      u.burst.value = [w / 2, h * 0.45, 1.6];
      u.time.value = t;
      u.flow.value = flow;
      u.pixel.value = pixel;
      u.reduce.value = reduced.matches ? 1 : 0;
      u.dust.value = (state.gallery ? 0.05 : 0.11) + 0.12 * energy;
      u.dustSize.value = N < 30000 ? 1.8 : 1.25;
      u.swirl.value = 90 * (0.5 + energy);
      // the swarm round the arena: centred on the object, its radius and how many members show follow the mix level, a
      // build thickens it; paused, it keeps drifting slowly; reduced motion and the browser hide it
      const ob = halves.find((o) => o && !o.rel && o.si === objState.section) || halves.find((o) => o && !o.rel);
      const swarmOn = !!(plan && !state.gallery && !reduced.matches && ob);
      // paused, the swarm sways within a quarter turn; playing, the sway decays to nothing in about a second
      if (!playing) (orb.pausedFor += dt), (orb.drift = 0.35 * Math.sin(orb.pausedFor * 0.6));
      else (orb.pausedFor = 0), (orb.drift *= Math.exp(-dt * 4));
      if (swarmOn) {
        const ring = ringFor(ob),
          ease = Math.min(1, dt * 3);
        for (const k of ['cx', 'cy', 'rx', 'ry']) orb[k] = orb[k] > 1 ? orb[k] + (ring[k] - orb[k]) * ease : ring[k];
        orb.theta = thetaFor(ob, deck);
        const sec = plan.sections[objState.section] || plan.sections[0];
        const build = sec.label === 'build' ? Math.min(1, Math.max(0, (deck - sec.t) / Math.max(1, sec.end - sec.t))) : 0;
        u.orbit.value = [orb.cx, orb.cy, orb.rx, orb.theta];
        arcNow = ARC + 0.8 * build;
        u.orbit2.value = [orb.ry, Math.min(0.06, (0.012 + 0.03 * energy + 0.03 * build) * (playing ? 1 : 0.6)), 1, arcNow];
        let rr = 0,
          gg = 0,
          bb = 0;
        const m = Math.min(ob.lay.n, 400);
        for (let k = 0; k < m; k++) (rr += ob.rgb[k * 3]), (gg += ob.rgb[k * 3 + 1]), (bb += ob.rgb[k * 3 + 2]);
        if (m) u.swarmCol.value = [rr / m, gg / m, bb / m];
      } else u.orbit2.value = [orb.ry, 0, 0, ARC];
      // while the page is blown apart there are no panels to keep the cloud out of
      const q = state.ui && t >= uiHold ? quietRects : [];
      u.quietN.value = Math.min(QUIET, q.length);
      for (let i = 0; i < QUIET; i++) {
        const r = q[i];
        if (r) u.quiet.value[i].set(r[0], r[1], r[2], r[3]);
      }
      gpu.render(world, camera);
    } else if (g) draw2d(t);
  }
  function flush() {
    if (!dirty[0] && !dirty[1]) return;
    for (const a of attrs) {
      const s = a.itemSize;
      a.clearUpdateRanges();
      for (const r of dirty) if (r) a.addUpdateRange(r[0] * s, (r[1] - r[0]) * s);
      a.needsUpdate = true;
    }
    dirty = [null, null];
  }

  // ---- the 2D fallback: the objects only; the page keeps its own type. Dots are batched by colour and opacity, so the
  // fill style changes a few hundred times a frame instead of once per dot. Reduced motion: stationary fades, nothing flies.
  const batches = new Map();
  const shade4 = (k) => `rgb(${((k >> 8) & 15) * 17},${((k >> 4) & 15) * 17},${(k & 15) * 17})`;
  const styles = new Map();
  function draw2d(t) {
    const w = innerWidth,
      h = innerHeight;
    g.clearRect(0, 0, w, h);
    const still = reduced.matches;
    for (const b of batches.values()) b.length = 0;
    const dust = [];
    for (let s = 0; s < N; s++) {
      const i4 = s * 4,
        i3 = s * 3;
      const t0 = T[i4],
        t1 = T[i4 + 1],
        tr = T[i4 + 2];
      const seed = T[i4 + 3];
      const lx = rand01(seed * 50 + 1) * w + Math.sin(flow * 0.3 + seed * 90) * 90,
        ly = rand01(seed * 50 + 2) * h + Math.cos(flow * 0.27 + seed * 70) * 90;
      const f = settle[landing[i3 + 2]];
      const mix = still ? (f >= seed ? 1 : 0) : f;
      const tx = landing[i3] * (1 - mix) + to[i3] * mix;
      const ty = landing[i3 + 1] * (1 - mix) + to[i3 + 1] * mix;
      let x, y, a;
      if (tr < FAR && t >= tr) {
        const u = t - tr;
        if (still) {
          a = 1 - Math.min(1, u / 0.45);
          x = tx;
          y = ty;
        } else if (u > HOLD) a = 0;
        else {
          const ang = rand01(seed * 3.1) * 6.28,
            sp = 260 + 820 * rand01(seed * 5.2),
            k = (1 - Math.exp(-2.4 * u)) / 2.4;
          const b = Math.min(1, Math.max(0, (u - 0.35) / (HOLD - 0.35)));
          const sx = tx + Math.cos(ang) * sp * k,
            sy = ty + Math.sin(ang) * sp * k + 190 * u * u;
          // the scatter eases back into the reservoir: exactly the loose position once it is over
          x = sx + (lx - sx) * b;
          y = sy + (ly - sy) * b;
          a = 1 - 0.85 * b;
        }
        if (!(a > 0.02)) {
          if (s % 3 === 0) dust.push(lx, ly);
          continue;
        }
      } else if (t >= t0 && t0 < FAR) {
        const e = Math.min(1, (t - t0) / Math.max(1e-3, t1 - t0)),
          k = 1 - (1 - e) ** 3;
        if (still) {
          x = tx;
          y = ty;
          a = e;
        } else {
          x = lx + (tx - lx) * k;
          y = ly + (ty - ly) * k;
          a = 0.4 + 0.6 * e;
        }
      } else {
        if (s % 3 === 0) dust.push(lx, ly);
        continue;
      }
      const key = (tint[s] << 2) | Math.min(3, (a * 4) | 0);
      let b = batches.get(key);
      if (!b) batches.set(key, (b = []));
      b.push(x, y, Math.max(1.6, Math.abs(col[i4 + 3]) * 1.5));
    }
    // axis-aligned fillRect is the rasteriser's fast path; the style is set once per batch, never per dot
    g.globalAlpha = 1;
    g.fillStyle = 'rgba(87,158,153,0.16)';
    for (let i = 0; i < dust.length; i += 2) g.fillRect(dust[i], dust[i + 1], 1.6, 1.6);
    for (const [key, b] of batches) {
      if (!b.length) continue;
      const c = key >> 2;
      let style = styles.get(c);
      if (!style) styles.set(c, (style = shade4(c)));
      g.fillStyle = style;
      g.globalAlpha = ((key & 3) + 1) / 4;
      for (let i = 0; i < b.length; i += 3) g.fillRect(b[i], b[i + 1], b[i + 2], b[i + 2]);
    }
    g.globalAlpha = 1;
  }

  let ui = null;
  setup();
  return {
    state,
    track,
    palette,
    frame,
    resize,
    // the theme is going away: every listener, the renderer and its context, the layer
    release() {
      disposed = true;
      if (idleJob) (window.cancelIdleCallback ? cancelIdleCallback(idleJob) : clearTimeout(idleJob)), (idleJob = 0);
      worker?.terminate();
      worker = null;
      waiting.clear();
      release();
      cells.clear();
      short.clear();
      ui = null;
    },
    setCells,
    attach(u) {
      ui = u;
    },
    pitch(p) {
      uiPitch = p;
    },
    // the panels loose matter keeps out of, as [x0, y0, x1, y1] in css px
    quiet(rects) {
      quietRects = rects || [];
    },
    // the box of the object on the stage now (css px), for the frame drawn around it
    objectBox() {
      if (state.gallery || state.hidden || !plan) return null;
      const ob = halves.find((o) => o && !o.rel && o.si === objState.section);
      return ob?.frame || null;
    },
    destinations() {},
    hover() {},
    crossfade() {},
    capacity: (lane) => (lane === 'extra' ? xN : uiN - xN + (lending() ? N - uiN : 0)),
    relayout() {
      layoutDirty = true;
    },
    ready() {
      if (!disposed && !gpu && !lost && ctx.libs()?.THREE) {
        setup();
        if (slug) track(ctx.S.bySlug[slug]);
        ui?.refresh();
      }
    },
    blastUI: () => blastUI(wall()),
    // the middle of the swarm on screen, when there is one (the tracker is deposited from it)
    swarmPoint,
    // the last hit at or before deck time t (a kick or snare that sounds; on a beatless song, a melody note): the tracker
    // fills in up to the playhead's place at that moment
    lastHit(t) {
      if (!plan) return t;
      if (!hitTimes) {
        hitTimes = plan.pulse
          ? plan.drums.filter((e) => (e[2] === 1 || e[2] === 2) && (!F || F.at('mix.level', e[0]) >= 0.12)).map((e) => e[0])
          : (F ? F.events('notes').map((n) => n.t) : []);
      }
      if (!hitTimes.length) return t;
      let lo = 0,
        hi = hitTimes.length;
      while (lo < hi) {
        const mid = (lo + hi) >> 1;
        if (hitTimes[mid] <= t) lo = mid + 1;
        else hi = mid;
      }
      return lo ? hitTimes[lo - 1] : 0;
    },
    holding: () => wall() < uiHold || pendingBuild > 0,
    inspect() {
      let formed = 0,
        missing = 0;
      const t = wall();
      for (let s = 0; s < N; s++) if (T[s * 4 + 1] <= t && T[s * 4 + 2] >= FAR) formed++;
      for (const c of short) missing += c.want - c.slots.length;
      return {
        renderer: gpu ? 'webgl2' : '2d',
        particles: N,
        change: wall() < uiHold || pendingBuild > 0 || loading ? 0 : 1,
        palette: palettePair,
        object: objectName,
        section: objState.section,
        sections: plan?.sections.length || 0,
        built: objState.built,
        objectBits: objState.total,
        formed,
        cells: cells.size,
        short: short.size,
        missing,
        features: !!F,
        pulse: !!plan?.pulse,
        energy: +energy.toFixed(3),
        pool: { ui: uiN, reserve: xN, half: H },
        box: this.objectBox(),
        halves: halves.map((o) => o && { si: o.si, pR: o.pR, pS: o.pS, rel: o.rel, n: o.lay.n }),
        pending: pendingBuild ? +(pendingBuild - wall()).toFixed(2) : 0,
        objects: plan ? plan.sections.map((s) => [+s.t.toFixed(1), +s.end.toFixed(1), s.label, s.object]) : []
      };
    },
    objects: () => (plan ? plan.sections.map((s) => [s.t, s.end, s.label, s.object]) : []),
    debug: {
      cells,
      short,
      get plan() {
        return plan;
      },
      get F() {
        return F;
      },
      // for the proof harnesses: bits locked now in the object on the stage, the swarm, the latest deposits
      locked: () => {
        const ob = halves.find((o) => o && !o.rel && o.si === objState.section);
        return ob ? [DRV().lockedAt(ob.lay, ctx.deck.currentTime || 0)[0], ob.lay.n, ob.si] : [0, 0, -1];
      },
      swarm: () => ({ ...orb }),
      budget: () => ({ particles: N, wantN, uiReleasedAt, pendingBuild }),
      // for the proof harnesses: as if the budget had just judged the frames too slow
      wantShed: (n) => ((wantN = n), (wantAt = wall())),
      jobs: () => ({ worker: !!worker, failed: workerFailed, waiting: waiting.size, asking: [...asking], prepared: [...prepared.keys()] }),
      deposits: (since) => recent.filter((r) => r && r[0] >= since && r[0] <= wall()),
      wall,
      free: (lane = 0) => {
        const L = lanes[lane],
          t = wall();
        let n = 0;
        for (let i = L.h; i < L.q.length; i++) if (freeAt[L.q[i]] <= t) n++;
        return n;
      },
      shrink,
      blasts: () => blasts,
      lanes: () => {
        const t = wall(),
          inCells = new Set();
        let dup = 0;
        for (const c of cells.values()) for (const x of c.slots) inCells.has(x) ? dup++ : inCells.add(x);
        return lanes.map((L) => {
          const q = L.q.slice(L.h);
          return { queued: q.length, ready: q.filter((x) => freeAt[x] <= t).length, headWait: q.length ? +(freeAt[q[0]] - t).toFixed(2) : 0, alsoInCells: q.filter((x) => inCells.has(x)).length, dupInCells: dup, dupInQueue: q.length - new Set(q).size };
        });
      }
    }
  };
};
