// APPARITION v2: one pool of bits. Every dot on the page is a slot in the same buffer: the objects the song builds, the
// letters, frames, fills, covers and controls of the interface, and the loose matter they are made from. A slot has a home
// in the reservoir (a curl-noise drift whose speed follows the mix), a target, and three times: when it leaves, when it
// locks, when it lets go. Flight, lock and scatter are all computed in the vertex shader from those, so the CPU only writes
// a slot when its target changes. A locked bit is exactly still: its position, size and colour never change again until
// it is released. No pulse, no wiggle, no bob.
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
  let to, from, T, col, attrs, tint;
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
    uniform vec2 screen;
    uniform vec3 burst;
    uniform float time, flow, pixel, reduce, dust, dustSize, swirl, quietN;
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
      if (reduce > .5) {
        // reduced motion: nothing flies; a bit fades in where it belongs and fades out where it was
        if (time >= tr) {
          float f = 1.-smoothstep(0.,.45,time-tr);
          if (f > 0.) { pos = aTo.xy; c = aCol.rgb; alpha = f; sz = size; isDust = 0.; }
        } else if (time >= t0) {
          pos = aTo.xy; c = aCol.rgb; alpha = smoothstep(t0, t0+.4, time); sz = size; isDust = 0.;
        }
      } else if (time >= tr) {
        float u = time - tr;
        vec2 d = aTo.xy - burst.xy;
        float ang = h1(s+3.1)*6.2832;
        vec2 dir = normalize(d + vec2(1e-3) + 90.*vec2(cos(ang), sin(ang)));
        float sp = (260. + 820.*h1(s+5.2)) * burst.z;
        float kd = 2.4;
        vec2 sc = aTo.xy + dir*sp*(1.-exp(-kd*u))/kd + vec2(0., 190.*u*u*h1(s+1.9));
        float back = smoothstep(.35, HOLD, u);
        pos = mix(sc, L, back);
        c = mix(aCol.rgb*1.15 + .15, loose, back);
        alpha = mix(1., alpha, back);
        sz = mix(size*1.2, sz, back);
        isDust = step(.999, back);
      } else if (time >= t0) {
        float e = clamp((time-t0)/max(t1-t0, 1e-3), 0., 1.);
        isDust = 0.;
        if (e >= 1.) {
          // locked: exactly where it belongs, its own size and colour, nothing else
          pos = aTo.xy; c = aCol.rgb; alpha = 1.; sz = size;
        } else {
          float k = 1.-pow(1.-e, 3.);
          vec2 a = aFrom.z > .5 ? aFrom.xy : L;
          vec2 lin = mix(a, aTo.xy, k);
          // the flight streams along the curl field; its swirl grows with the mix level
          vec2 sw = aFrom.z > .5 ? vec2(0.) : curl(lin*.0045 + vec2(flow*.2, s*5.3))*swirl;
          pos = lin + sw*sin(3.14159*k);
          float arrive = smoothstep(.0, 1., k);
          float flare = 4.*e*(1.-e);
          // a drum-shell bit snaps white near the end of its flight; the accent is over before it locks
          float snap = shell*smoothstep(.5,.78,e)*(1.-smoothstep(.78,.98,e));
          c = mix(loose, aCol.rgb, arrive) + flare*.3*(1.-ui) + snap*.75;
          alpha = mix(.35, 1., smoothstep(0.,.5,e));
          sz = mix(dustSize*1.4, size, arrive)*(1.+.5*flare*(1.-aFrom.z)*(1.-ui) + .6*snap);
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
    geometry.setAttribute('position', new T3.BufferAttribute(new Float32Array(N * 3), 3));
    attrs = [attribute('aTo', to, 3), attribute('aFrom', from, 3), attribute('aT', T, 4), attribute('aCol', col, 4)];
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
          burst: { value: [0, 0, 1] },
          time: { value: 0 },
          flow: { value: 0 },
          pixel: { value: 1 },
          reduce: { value: 0 },
          dust: { value: 0.1 },
          dustSize: { value: 1.25 },
          swirl: { value: 100 },
          quietN: { value: 0 },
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
  // the slow-frame budget: fewer bits on the same renderer (no new context, nothing to leak)
  function shrink(n) {
    if (gpu) {
      geometry.dispose();
      pools(n);
      makeGeometry(ctx.libs().THREE);
    } else pools(n);
    if (slug) track(ctx.S.bySlug[slug]);
    ui?.refresh();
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
    from[i3 + 2] = hasFrom ? 1 : 0;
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
  function ensure(si) {
    const h = si % 2;
    let ob = halves[h];
    if (ob && ob.si === si) return ob;
    const sec = plan.sections[si];
    const built = OBJ().build(sec.object, H);
    const lay = DRV().layout(F, plan, si, built);
    ob = { si, h, base: uiN + h * H, lay, built, pR: 0, pS: lay.nR, rel: false, sx: new Float32Array(lay.n), sy: new Float32Array(lay.n), dot: 2, rgb: new Float32Array(lay.n * 3), box: null };
    halves[h] = ob;
    place(ob);
    return ob;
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
  }
  function putBit(ob, k, arrive, dur) {
    const slot = ob.base + k;
    const i = ob.lay.point[k];
    form(slot, ob.sx[k], ob.sy[k], ob.built.shade[i], ob.rgb[k * 3], ob.rgb[k * 3 + 1], ob.rgb[k * 3 + 2], ob.dot, arrive - dur, arrive, 0, 0, false, k >= ob.lay.nR);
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
  // put the object back as it stands at deck time t: everything locked by then forms, bottom to top
  function rebuild(t, now) {
    if (!plan) return;
    const sec = DRV().sectionAt(plan, t);
    for (const ob of halves) if (ob && ob.si !== sec.i && !ob.rel) freeObject(ob, now);
    const ob = ensure(sec.i);
    const [eR, eS] = DRV().lockedAt(ob.lay, t);
    const base = reduced.matches ? 0.05 : 0.1;
    for (let k = 0; k < eR; k++) {
      const arrive = now + base + 0.9 + (k / Math.max(1, eR)) * 1.1 + rand01(k * 0.13) * 0.35;
      putBit(ob, k, arrive, reduced.matches ? 0.3 : 0.6 + 0.5 * rand01(k * 0.29));
    }
    for (let k = ob.lay.nR; k < eS; k++) putBit(ob, k, now + base + 0.9 + rand01(k * 0.17) * 1.2, 0.5);
    ob.pR = eR;
    ob.pS = Math.max(ob.lay.nR, eS);
    objState.section = sec.i;
  }
  function drive(deck, playing, now) {
    if (!plan || loading) return;
    if (state.gallery) return;
    const seeked = Math.abs(deck - deckLast) > (playing ? 0.45 : 0.05);
    deckLast = deck;
    if (pendingBuild) {
      if (now < pendingBuild) return;
      pendingBuild = 0;
      layoutDirty = false;
      rebuild(deck, now);
      return;
    }
    if (layoutDirty) {
      layoutDirty = false;
      blastObjects(now);
      return;
    }
    if (seeked) {
      blastObjects(now);
      return;
    }
    const sec = DRV().sectionAt(plan, deck);
    if (!halves.some((o) => o && !o.rel)) {
      rebuild(deck, now);
      return;
    }
    // sections end: release the finished object
    for (const ob of halves) if (ob && !ob.rel && ob.si !== sec.i && plan.sections[ob.si].end <= deck + 1e-3) freeObject(ob, now);
    if (!playing) return;
    const head = deck + LOOKAHEAD;
    for (const s of [sec.i, sec.i + 1]) {
      if (s >= plan.sections.length || plan.sections[s].t > head) continue;
      const ob = ensure(s);
      const [eR, eS] = DRV().lockedAt(ob.lay, head);
      for (let k = ob.pR; k < eR; k++) {
        const arrive = now + (ob.lay.lockT[k] - deck);
        putBit(ob, k, Math.max(arrive, now + 0.2), (reduced.matches ? 0.3 : 0.5 + 0.55 * rand01(k * 0.41)) / (0.55 + 0.9 * energy));
      }
      ob.pR = Math.max(ob.pR, eR);
      for (let k = ob.pS; k < eS; k++) putBit(ob, k, Math.max(now + (ob.lay.lockT[k] - deck), now + 0.1), 0.12 + 0.14 * rand01(k * 0.77));
      ob.pS = Math.max(ob.pS, eS);
    }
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
    const done = (f) => {
      if (mine !== token || disposed) return;
      F = f;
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
  let samples = 0,
    totalDt = 0;
  function frame(A, playing, now) {
    if (disposed || !to || !canvas) return;
    const t = wall();
    const dt = Math.max(0, Math.min(0.12, last ? (now - last) / 1000 : 0.016));
    last = now;
    // slow-frame budget (both renderers): if the last 75 frames averaged under 30 fps, shed a third of the bits. The
    // frame that sheds draws nothing; the next one starts clean.
    if (dt > 0) {
      totalDt += dt;
      if (++samples === 75) {
        const slow = totalDt > 2.65;
        samples = totalDt = 0;
        const floor = gpu ? 8000 : 3000;
        if (slow && N > floor) {
          const was = playing;
          shrink(Math.max(floor, Math.round(N * 0.64)));
          wasPlaying = was;
          return;
        }
      }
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
      const q = state.ui ? quietRects : [];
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
      let x, y, a;
      if (tr < FAR && t >= tr) {
        const u = t - tr;
        if (still) {
          a = 1 - Math.min(1, u / 0.45);
          x = to[i3];
          y = to[i3 + 1];
        } else if (u > HOLD) a = 0;
        else {
          const ang = rand01(seed * 3.1) * 6.28,
            sp = 260 + 820 * rand01(seed * 5.2),
            k = (1 - Math.exp(-2.4 * u)) / 2.4;
          const b = Math.min(1, Math.max(0, (u - 0.35) / (HOLD - 0.35)));
          const sx = to[i3] + Math.cos(ang) * sp * k,
            sy = to[i3 + 1] + Math.sin(ang) * sp * k + 190 * u * u;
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
          x = to[i3];
          y = to[i3 + 1];
          a = e;
        } else {
          x = lx + (to[i3] - lx) * k;
          y = ly + (to[i3 + 1] - ly) * k;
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
      return ob?.box || null;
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
