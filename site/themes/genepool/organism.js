// The shader and the vector projection read the same rooted paths. A vertex
// carries its birth time and the distance from the seed along its own vein.
Genepool.organism = (() => {
  const { genes, grow, schedule, width: stripWidth, phase, vector, random, stages } = NOBODY_VIS.genepool;
  const vertex = `
 attribute vec3 source;
 attribute vec4 tissue;
 attribute vec4 form;
 uniform vec2 scale,shift,front;
 uniform float bass,voice,high,growth,morph;
 varying vec4 layer;
 varying float wave,lightness,age;
 #ifdef CELL
 attribute vec3 target;
 attribute vec4 travel;
 varying vec2 corner;
 #endif
 void main(){
   float dist=tissue.y;
   age=growth-tissue.x;
   float delta=min(abs(dist-front.x),abs(dist-front.y));
   wave=1.-smoothstep(.0,.067,delta);
   vec3 p=mix(source,
   #ifdef CELL
    target,
   #else
    position,
   #endif
    morph);
   #ifdef CELL
     // Follow the pulse across this segment. Successive instances pick up
     // the packet at the same point, even when the vein forks.
     if(travel.w>0.){
       float head=abs(dist-front.x)<abs(dist-front.y)?front.x:front.y;
       float progress=clamp((head-dist)/travel.w,0.,1.);
       p+=travel.xyz*progress;
       wave=1.-smoothstep(.0,.045,abs(dist+travel.w*progress-head));
     }
   #endif
   // A cantilever bends more at the crown. Below the seed the roots stay fixed.
   float flex=max(0.,p.y+.79);
   vec2 bend=vec2(flex*(.065+.095*sin(4.*p.y+2.*p.x)),p.x*.10);
   p.xy+=bass*bend*step(0.,dist);
   layer=vec4(tissue.z,tissue.w,form.z,form.w);
   lightness=.82+p.z*.87;
   #ifdef CELL
     float spark=(form.w==1.)?high:0.;
     corner=position.xy;
     p.xy+=corner*form.x*(1.+wave*.75+spark*1.3);
     lightness+=spark*.86;
   #else
     float opening=form.w>2.5?.64+voice*.86:1.;
     p.xy+=form.xy*tissue.z*opening;
   #endif
   gl_Position=vec4(p.xy*scale+shift,0.,1.);
 }`;
  const fragment = `
 uniform vec3 ink,fire;
 uniform float alpha,light,high;
 varying vec4 layer;
 varying float wave,lightness,age;
 #ifdef CELL
 varying vec2 corner;
 #endif
 void main(){
   if(age<0.)discard;
   float v=abs(layer.x);
   vec3 tint=mix(ink,fire,layer.y);
   float strength;
   #ifdef CELL
     float r=length(corner);
     float halo=pow(max(0.,1.-r),2.);
     strength=halo*.35+1.-smoothstep(.02,.32,r);
     if(layer.w>1.5)strength=halo*.42+1.-smoothstep(.08,.23,r);
     if(layer.w>.5&&layer.w<1.5){
       float ray=1.-smoothstep(.0,.064,min(abs(corner.x),abs(corner.y)));
       strength+=ray*halo*high*2.;
     }
     strength*=layer.z+.52*wave;
   #else
     float t=layer.z;
     float core=1.-smoothstep(.04,.3,v);
     strength=.35*pow(1.-v,2.)+core*.94;
     if(layer.w<-.5)strength*=.38;
     if(layer.w>.5&&layer.w<1.5)strength*=.49;
     if(layer.w>2.5){
       float ribs=pow(.5+.5*cos(44.*t-6.*v),10.);
       strength=.16+.23*ribs+.42*pow(v,7.)+.48*core;
       tint=mix(tint,ink.gbr,.27*v);
     }
   #endif
   tint=mix(tint,vec3(1.,.83,.34),wave*.86);
   gl_FragColor=vec4(tint*strength*lightness*light*alpha*(1.+wave*1.35),0.);
 }`;
  function build(T, scene, tree, ancestor, lean) {
    const uniforms = {};
    for (const k of ['bass', 'voice', 'high', 'growth', 'morph', 'alpha', 'light']) uniforms[k] = { value: 0 };
    for (const k of ['scale', 'shift', 'front']) uniforms[k] = { value: new T.Vector2() };
    for (const k of ['ink', 'fire']) uniforms[k] = { value: new T.Color() };
    const target = [],
      source = [],
      tissue = [],
      form = [],
      index = [],
      travel = [];
    function add(p, a, v, tone, x, y, t, type) {
      target.push(p.x, p.y, p.z);
      source.push(a.x, a.y, a.z);
      tissue.push(p.born, p.dist, v, tone);
      form.push(x, y, t, type);
    }
    function layer(cells) {
      const geo = cells ? new T.InstancedBufferGeometry() : new T.BufferGeometry();
      const Attr = cells ? T.InstancedBufferAttribute : T.BufferAttribute;
      if (cells) {
        geo.setAttribute('position', new T.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
        geo.setAttribute('travel', new Attr(new Float32Array(travel), 4));
        geo.setIndex([0, 1, 2, 0, 2, 3]);
        geo.instanceCount = target.length / 3;
      } else geo.setIndex(index);
      for (const [key, values, n] of [
        [cells ? 'target' : 'position', target, 3],
        ['source', source, 3],
        ['tissue', tissue, 4],
        ['form', form, 4]
      ])
        geo.setAttribute(key, new Attr(new Float32Array(values), n));
      const mat = new T.ShaderMaterial({
        defines: cells ? { CELL: 1 } : {},
        uniforms,
        vertexShader: vertex,
        fragmentShader: fragment,
        side: T.DoubleSide,
        transparent: true,
        premultipliedAlpha: true,
        blending: T.AdditiveBlending,
        depthWrite: false,
        depthTest: false
      });
      mat.forceSinglePass = true;
      const mesh = new T.Mesh(geo, mat);
      mesh.frustumCulled = false;
      scene.add(mesh);
      target.length = source.length = tissue.length = form.length = index.length = 0;
    }
    const codes = { root: -1, stem: 0, rung: 1, branch: 2, leaf: 3 };
    for (const [i, line] of tree.paths.entries()) {
      const { points, type, tone, radius } = line;
      for (let j = 0; j < points.length; j++) {
        if (lean && type !== 'stem' && j % 2 && j < points.length - 1) continue;
        const p = points[j],
          a = ancestor.paths[i].points[j];
        const b = points[Math.max(0, j - 1)],
          c = points[Math.min(j + 1, points.length - 1)];
        const dx = c.x - b.x,
          dy = c.y - b.y,
          t = j / (points.length - 1);
        const w = radius * stripWidth(type, t);
        const k = (type === 'leaf' ? w : Math.max(0.004, w * 3.15)) / (Math.hypot(dx, dy) || 1);
        const n = target.length / 3;
        for (const side of [-1, 1]) add(p, a, side, tone, -dy * k, dx * k, t, codes[type]);
        if (j) index.push(n - 2, n - 1, n, n, n - 1, n + 1);
      }
    }
    layer(false);
    // Densely sample the same curves. A packet of cells lights up in order
    // of path distance, reaching both daughters at exactly the fork time.
    const r = random(832);
    const count = tree.depth === 2 ? 3000 : lean ? 3900 : 7600;
    const routes = tree.paths
      .map((l, i) => (l.type === 'branch' || l.type === 'stem' ? i : -1))
      .filter((i) => i >= 0);
    const between = (a, b, f) => ({
      x: a.x + (b.x - a.x) * f,
      y: a.y + (b.y - a.y) * f,
      z: a.z + (b.z - a.z) * f,
      born: a.born + (b.born - a.born) * f,
      dist: a.dist + (b.dist - a.dist) * f
    });
    for (let i = 0; i < count; i++) {
      const stem = i % 9 === 0;
      const route = stem ? i % 2 : routes[Math.floor(r() * routes.length)];
      const line = tree.paths[route];
      const n = line.points.length - 1;
      const pos = r() * n,
        j = Math.floor(pos);
      const pick = (l) => between(l.points[j], l.points[j + 1], pos - j);
      const p = pick(line),
        next = line.points[j + 1];
      travel.push(next.x - p.x, next.y - p.y, next.z - p.z, next.dist - p.dist);
      add(
        p,
        pick(ancestor.paths[route]),
        0,
        r(),
        (0.003 + r() * 0.008) * (stem ? 1.15 : 1),
        0,
        0.23 + r() * 0.31,
        0
      );
    }
    for (const [i, p] of tree.buds.entries()) {
      travel.push(0, 0, 0, 0);
      const spark = i % 6 === 0;
      add(
        p,
        ancestor.buds[i],
        0,
        0.9,
        p.seed ? 0.1 : p.size * (spark ? 2.8 : 1.36),
        0,
        p.seed ? 1.3 : 0.72,
        p.seed ? 2 : spark ? 1 : 0
      );
    }
    layer(true);
    return { uniforms, count: count + tree.buds.length };
  }
  function make(c, host, onProfile) {
    const reduced = matchMedia('(prefers-reduced-motion: reduce)');
    let tree, ancestorTree;
    let canvas,
      g,
      renderer,
      scene,
      camera,
      model,
      lost = false;
    let d = genes({}),
      parent = d,
      t = {},
      child = false,
      profile,
      request,
      live = Genepool.sound.live();
    let width,
      height,
      phone,
      lean = false,
      res = 1,
      frames = 0,
      last = 0,
      elapsed = 0,
      dirty = true,
      stats = {},
      scrub = null;
    function clear() {
      if (!scene) return;
      for (const m of scene.children) {
        m.geometry.dispose();
        m.material.dispose();
      }
      scene.clear();
      model = null;
    }
    function rebuild() {
      clear();
      const times = schedule(profile?.sections, profile?.duration);
      const depth = phone || !renderer ? 2 : 3;
      tree = grow(d, times, depth);
      ancestorTree = child ? grow(parent, times, depth) : tree;
      if (renderer) model = build(c.libs().THREE, scene, tree, ancestorTree, lean);
      dirty = true;
    }
    function resize() {
      width = host.clientWidth || innerWidth;
      height = host.clientHeight || innerHeight;
      const small = width < 700;
      if (renderer) renderer.setSize(Math.round(width * res), Math.round(height * res), false);
      else {
        canvas.width = width;
        canvas.height = height;
      }
      if (small !== phone) {
        phone = small;
        rebuild();
      }
      dirty = true;
    }
    function setup() {
      const T = c.libs()?.THREE;
      if (renderer || (lost && g)) return;
      canvas = document.createElement('canvas');
      host.replaceChildren(canvas);
      const context = T && !lost && canvas.getContext('webgl2', { alpha: true, antialias: false });
      if (context) {
        renderer = new T.WebGLRenderer({ canvas, context, alpha: true });
        renderer.autoClear = false;
        scene = new T.Scene();
        camera = new T.Camera();
        canvas.addEventListener(
          'webglcontextlost',
          () => {
            lost = true;
            clear();
            renderer.dispose();
            renderer = g = null;
            setup();
          },
          { once: true }
        );
      } else g = canvas.getContext('2d');
      phone = undefined;
      resize();
      if (!c.S.onAir) frame({ tuning: true }, false, 0);
    }
    function track(entry, cover) {
      t = entry;
      const by = c.S.bySlug;
      let founder = t;
      const seen = new Set();
      const ancestor = by[t.lineage?.parent];
      child = !!ancestor;
      while (by[founder.lineage?.parent] && !seen.has(founder)) {
        seen.add(founder);
        founder = by[founder.lineage.parent];
      }
      const family = c.albumOf(founder)?.slug;
      d = genes(t, founder, family);
      parent = child ? genes(ancestor, founder, family) : d;
      function sample(img, dna) {
        if (!img) return;
        function read() {
          try {
            const h = NOBODY_VIS.blackwater.sample(img, dna.hue);
            dna.hue = (h + 46 + 215 * dna.tint + (dna.kind === 1 ? 85 : 0)) % 360;
            dna.accent = (h + 313 + 45 * dna.tint) % 360;
            dirty = true;
          } catch {
            /* The seed supplies colours for restricted file URLs. */
          }
        }
        if (img.complete && img.naturalWidth) read();
        else img.addEventListener('load', read, { once: true });
      }
      if (c.albumOf(t)?.cover_400 || c.albumOf(t)?.cover_1400) sample(cover, d);
      if (child && c.albumOf(ancestor)?.cover_400) {
        const img = new Image();
        img.crossOrigin = 'anonymous';
        img.src = c.cover(ancestor, 400);
        sample(img, parent);
      }
      profile = null;
      scrub = null;
      live = Genepool.sound.live();
      request?.abort();
      request = new AbortController();
      const { signal } = request;
      Genepool.sound.load(c, t, signal).then((data) => {
        if (signal.aborted || !data) return;
        profile = data;
        rebuild();
        onProfile(data);
      });
      rebuild();
    }
    function frame(A, playing, now) {
      const time = scrub ?? (A.tuning ? 0 : c.deck.currentTime || 0);
      if (!dirty && !playing && stats.time === time) return;
      dirty = false;
      const s = profile ? Genepool.sound.at(profile, time) : live(A, t, time);
      const still = reduced.matches;
      if (!c.S.onAir) s.growth = 0.94;
      if (still) Object.assign(s, { voice: 0, bass: 0, pulse: 3, previous: 3, high: 0 });
      const { morph, split, fade } = stages(still ? 5 : time, child);
      const size = height * 0.485,
        span = Math.min(width * 0.38, size);
      const dx = span * 0.39 * split;
      if (renderer) renderer.clear();
      else g.clearRect(0, 0, width, height);
      function paint(x, f, alpha) {
        const hue = (a, b) => a + (((b - a + 540) % 360) - 180) * f;
        const ink = hue(parent.hue, d.hue),
          fire = hue(parent.accent, d.accent);
        if (renderer) {
          const u = model.uniforms;
          for (const key of ['bass', 'voice', 'high', 'growth']) u[key].value = s[key];
          u.front.value.set(...phase(s));
          u.morph.value = f;
          u.alpha.value = alpha;
          u.light.value = d.light;
          u.ink.value.setHSL(ink / 360, 0.84, 0.59);
          u.fire.value.setHSL(fire / 360, 0.92, 0.59);
          u.scale.value.set((span * 2) / width, (size * 2) / height);
          u.shift.value.set((2 * x) / width, 0);
          renderer.render(scene, camera);
        } else {
          const mix = { ...d, hue: ink, accent: fire };
          g.save();
          g.translate(width / 2 + x, height / 2);
          g.scale(span / size, 1);
          vector(g, mix, s, size, 0, 0, alpha, false, f < 0.5 ? ancestorTree : tree);
          g.restore();
        }
      }
      if (fade > 0.005) paint(-dx, 0, fade);
      paint(dx, morph, 1);
      if (renderer && playing && res > (phone ? 0.85 : 0.58)) {
        if (last) elapsed += Math.min(now - last, 120);
        if (++frames === 22) {
          if (elapsed > 550) {
            res = Math.max(phone ? 0.85 : 0.58, res * 0.78);
            resize();
            if (!lean && !phone) {
              lean = true;
              rebuild();
            }
          }
          elapsed = frames = 0;
        }
        last = now;
      }
      stats = {
        ...s,
        time,
        morph,
        split,
        kind: d.kind,
        child,
        hue: d.hue,
        renderer: renderer ? 'webgl2' : 'vector',
        cells: model?.count ?? tree.buds.length,
        depth: tree.depth,
        branches: tree.limbs.filter((l) => l.points[0].born <= s.growth).length,
        res,
        profile: profile ? 'decoded' : 'live',
        sections: profile?.sections,
        hits: profile?.hits.length,
        scrub
      };
    }
    setup();
    return {
      track,
      resize,
      frame,
      ready: setup,
      state: () => stats,
      seek(x) {
        scrub = x;
        dirty = true;
      },
      release() {
        request?.abort();
        clear();
        renderer?.dispose();
      }
    };
  }
  return make;
})();
