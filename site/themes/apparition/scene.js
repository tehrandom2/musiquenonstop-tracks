// The particle buffer lives for the whole visit. Track changes replace surface
// coordinates, while the gallery and transport provide destinations in CSS pixels.
window.Apparition = {};
Apparition.scene = function (ctx, host, wheel, timeline) {
  const { engine, draw2d, clamp, smooth } = NOBODY_VIS.apparition;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  let canvas,
    g,
    gpu,
    geometry,
    material,
    scene,
    camera,
    last,
    e,
    lost = false;
  let target, hues, duration, slug, colors, oldColors, count, pixel, serial;
  const rootsArray = new Float32Array(21),
    rootPoint = [0, 0, 0];
  let total = 0,
    samples = 0,
    peel = 0,
    grab = 0,
    ui = 0,
    hover = null;
  const state = { gallery: false, jog: false, hidden: false };
  function mount() {
    canvas?.remove();
    canvas = document.createElement('canvas');
    canvas.className = 'ap-field';
    canvas.ariaHidden = 'true';
    host.prepend(canvas);
  }
  const vertex = `
    attribute vec3 origin, alternate, destination, tint;
    attribute vec4 noise;
    attribute float serial;
    uniform vec2 screen;
    uniform vec3 wheel;
    uniform vec4 waveBox, art, deckBox;
    uniform float cy, radius, alpha, unfold, intro, time, bass, shock, pixel, gain;
    uniform float threadAmt, strands, run;
    uniform vec3 roots[7];
    uniform float peel, grab, dissolve, pulse, rotation;
    uniform vec3 previousA, previousB, colorA, colorB;
    varying vec3 light;
    mat2 turn(float a) { float c=cos(a), s=sin(a); return mat2(c,s,-s,c); }
    // A strand leaves its fixed root outward on a smooth curl; t is 0 at the root and 1 at the tip.
    vec3 strandPoint(vec3 r, float k, float t, float tm) {
      vec3 n=normalize(r+vec3(1e-4));
      vec3 b=normalize(vec3(n.y*.5-n.z*.8, n.z*.3-n.x*.5, n.x*.8-n.y*.3)+vec3(1e-5));
      vec3 c=cross(n,b);
      float a=sin(t*4.+k*1.7+tm*.45), d=sin(t*3.1+k*2.9-tm*.38);
      return r+n*(.95*t)+(b*a+c*d)*(.2*t);
    }
    void main(){
      float u=noise.x, v=noise.y, s=noise.z, l=noise.w;
      float t=mix(alpha,max(0.,(alpha-.092)/.908),intro);
      float f=smoothstep(s*.28, .72+s*.28, t);
      vec3 pos=mix(origin,mix(position,alternate,unfold),f);
      float distanceToFront=abs(length(pos)-shock);
      float rim=1.-smoothstep(.0,.1,distanceToFront);
      // A run of particles belongs to each strand. Threads take them out from the root, tip last.
      float strand=0.;
      float sk=floor(serial/run);
      if(threadAmt>0. && sk<strands){
        float tp=(serial-sk*run)/run;
        float m=(1.-smoothstep(threadAmt-.05,threadAmt,tp))*smoothstep(.9,1.,f);
        if(m>0.){
          pos=mix(pos,strandPoint(roots[int(sk)],sk,tp,time)+(vec3(u,v,s)-.5)*.014,m);
          strand=m;
        }
      }
      float fabric=sin(8.*pos.y+time)*.018;
      pos*=.89+.17*bass+.115*pulse+.034*rim+fabric;
      pos.yz=turn(.48+.45*sin(time*.16))*pos.yz;
      pos.xz=turn(.54*sin(time*.113))*pos.xz;
      pos.xy=turn(rotation)*pos.xy;
      float spread=4.*f*(1.-f);
      pos.xy=turn(spread*(1.7+u))*pos.xy + (noise.xy-.5)*spread*mix(3.7,.82,intro);
      float depth=1./(1.-pos.z*.21);
      vec2 p=vec2(screen.x*.5,cy)+radius*depth*pos.xy;
      float fog=step(.973,l);
      p+=fog*(noise.xy-.5)*screen*1.4*f;
      float edge=6.283185*u;
      // Particles rest on the rim and the waveform, and release into the centre
      // as the glass fades. Turning the wheel recruits a wider band of them.
      float leave=smoothstep(.22*s,.78+.22*s,dissolve);
      float m=step(l,.046)*(1.-leave)*f;
      vec2 control=wheel.xy+vec2(cos(edge),sin(edge))*wheel.z*(1.+.05*v);
      if(l<.012) control=waveBox.xy+waveBox.zw*vec2(u,.5+(v-.5)*(.3+.4*sin(31.*u)));
      else if(l<.029) {
        vec2 uv=vec2(cos(edge),sin(edge));
        control=deckBox.xy+deckBox.zw*(.5+.5*uv/max(abs(uv.x),abs(uv.y)));
      } else if(l<.035) {
        control=vec2(u*screen.x,screen.x<700.?36.:46.)+vec2(0.,(v-.5)*18.);
      }
      float tension=4.*m*(1.-m);
      p=mix(p,control,m)+tension*(noise.xy-.5)*radius*.65;
      float jog=grab*step(.047,l)*step(l,.124);
      p=mix(p,wheel.xy+vec2(cos(edge+time),sin(edge+time))*wheel.z*(1.+.35*v*v),jog);
      float flight=smoothstep(.2*u,.8+.2*u,peel)*step(l,.79);
      p=mix(p,destination.xy,flight);
      p+=flight*(1.-flight)*radius*vec2(2.*sin(s*6.28),-2.-v);
      if(art.z>0. && flight>.99 && abs(destination.z-art.w)<.25){
        float a=fract(time*.54+u);
        p+=vec2(s-.5,-v)*a*art.z*.55;
      }
      // A sparse equatorial wave leaves the surface at a bass onset.
      float ring=step(.98,s)*step(shock,1.55)*step(.99,f)*(1.-peel);
      vec2 ripple=vec2(cos(edge),sin(edge)*.68)*radius*(shock+.12+v*.016);
      p=mix(p,vec2(screen.x*.5,cy)+turn(-.32)*ripple,ring);
      float band=smoothstep(-.72,.72,pos.y+.4*pos.x+.19*sin(pos.z*7.+time*.35)+.3*(s-.5));
      vec3 col=mix(mix(previousA,previousB,band),mix(colorA,colorB,band),f);
      float core=pow(v,7.);
      col=mix(col,vec3(1.),.36*core+rim*.33+.2*strand);
      float power=(.23+.52*core+.48*l)*(.68+pos.z*.56)*(.94+rim*.64);
      power*=1.+.5*strand;
      power*=mix(1.,.48,fog)*(1.-.28*spread);
      power*=1.+.42*pulse*(1.-peel)*(1.-fog)*(1.-m)*(1.-jog);
      col=mix(col,tint*1.8,flight);
      light=col*gain*max(power,.09)*mix(1.,.045+.95*flight,peel)*(1.-.7*m);
      light=mix(light,col*(1.55-shock)*.48,ring);
      if(jog>0.) light*=.62;
      if(m>0.) light*=mix(1.+1.9*tension,.06,smoothstep(.90,1.,m));
      if(grab>0. && p.y>wheel.y-wheel.z*1.42 && jog<.1) light=vec3(0.);
      if(peel>.999 && art.z>0.){
        if(flight<.99 || abs(destination.z-art.w)>.25 || v<.62) light=vec3(0.);
        else light*=.66*(1.-fract(time*.54+u));
      }
      gl_Position=vec4(p/screen*vec2(2.,-2.)+vec2(-1.,1.),0.,1.);
      gl_PointSize=pixel*mix((1.24+1.45*v+core*1.65)*(1.+.25*strand)*depth+fog*3.*u,4.,flight);
      if(intro>.5 && t<.05 && u<.015) {
        gl_PointSize+=pixel*26.*(1.-t*20.);
        light*=.002;
      }
    }`;
  const fragment = `
    varying vec3 light;
    void main(){
      vec2 p=gl_PointCoord*2.-1.;
      float k=max(0.,1.-dot(p,p));
      vec3 glow=light*k*k;
      gl_FragColor=vec4(glow,max(max(glow.r,glow.g),glow.b));
    }`;
  function buffer(name, array, size = 3) {
    const { BufferAttribute } = ctx.libs().THREE;
    geometry.setAttribute(name, new BufferAttribute(array, size));
  }
  function surfaces() {
    if (!gpu || !e.to) return;
    buffer('origin', e.from);
    buffer('position', e.to);
    buffer('alternate', e.alt);
  }
  function setup() {
    mount();
    const T = ctx.libs()?.THREE;
    const gl = T && !lost && canvas.getContext('webgl2', { alpha: true, antialias: false });
    if (gl) {
      gpu = new T.WebGLRenderer({ canvas, context: gl, alpha: true, antialias: false });
      canvas.addEventListener(
        'webglcontextlost',
        () => {
          lost = true;
          release();
          setup();
          if (slug) track(ctx.S.bySlug[slug]);
        },
        { once: true }
      );
      scene = new T.Scene();
      camera = new T.Camera();
      geometry = new T.BufferGeometry();
      material = new T.ShaderMaterial({
        vertexShader: vertex,
        fragmentShader: fragment,
        depthTest: false,
        depthWrite: false,
        transparent: true,
        premultipliedAlpha: true,
        blending: T.AdditiveBlending
      });
      const cloud = new T.Points(geometry, material);
      cloud.frustumCulled = false;
      scene.add(cloud);
    } else {
      if (gl === null) mount();
      g = canvas.getContext('2d');
    }
    count = gpu ? (innerWidth < 700 ? 24000 : 100000) : innerWidth < 700 ? 8000 : 18000;
    e = engine(count);
    serial = Float32Array.from({ length: count }, (_, i) => i);
    target = new Float32Array(count * 3);
    hues = new Float32Array(count * 3);
    if (gpu) {
      buffer('noise', e.data, 4);
      buffer('serial', serial, 1);
      buffer('destination', target);
      buffer('tint', hues);
    }
    resize();
  }
  function resize() {
    const dpr = Math.min(devicePixelRatio, 1.5);
    canvas.width = Math.round(innerWidth * dpr);
    canvas.height = Math.round(innerHeight * dpr);
    if (gpu) gpu.setSize(canvas.width, canvas.height, false);
    else g.setTransform(dpr, 0, 0, dpr, 0, 0);
    pixel = dpr * (innerWidth < 700 ? 0.81 : 1);
    count = Math.min(e.n, innerWidth < 700 ? (gpu ? 24000 : 8000) : e.n);
  }
  function release() {
    geometry?.dispose();
    material?.dispose();
    gpu?.dispose();
    gpu = null;
    canvas.remove();
  }
  function track(t) {
    slug = t.slug;
    oldColors = colors;
    if (e.mix > 0.01) {
      for (let i = 0; i < e.to.length; i++) e.to[i] += (e.alt[i] - e.to[i]) * e.mix;
    }
    e.track(t);
    duration = e.duration;
    palette(e.palette);
    surfaces();
    last = performance.now();
  }
  function palette(pair) {
    e.palette = pair;
    if (gpu) {
      const { Color } = ctx.libs().THREE;
      colors = pair.map((h) => new Color().setHSL(((h + 360) % 360) / 360, 0.94, 0.57));
    }
    host.style.setProperty('--hue', pair[0]);
  }
  // Sample the actual rendered images, including generated sleeves. Keep the
  // destinations until the reverse trip finishes, even after the panel closes.
  function destinations(nodes) {
    const tiles = Array.from(nodes)
      .map((node, i) => {
        const box = node.getBoundingClientRect();
        if (!box.width || box.bottom < 0 || box.top > innerHeight) return null;
        const c = document.createElement('canvas');
        c.width = c.height = 48;
        const cg = c.getContext('2d');
        let pixels;
        try {
          cg.drawImage(node, 0, 0, 48, 48);
          pixels = cg.getImageData(0, 0, 48, 48).data;
        } catch {
          /* use the station light while an image loads */
        }
        return { box, i, pixels };
      })
      .filter(Boolean);
    for (let i = 0; i < count; i++) {
      const j = i * 3,
        u = e.data[i * 4],
        v = e.data[i * 4 + 1];
      const tile = tiles[i % tiles.length];
      const rect = tile?.box || { x: 0, y: innerHeight * 0.25, width: innerWidth, height: innerHeight * 0.6 };
      target[j] = rect.x + rect.width * u;
      target[j + 1] = rect.y + rect.height * v;
      target[j + 2] = tile?.i ?? -1;
      const a = 4 * (Math.floor(u * 48) + 48 * Math.floor(v * 48));
      for (let k = 0; k < 3; k++) hues[j + k] = tile?.pixels ? tile.pixels[a + k] / 255 : 0.65;
    }
    if (gpu) {
      geometry.attributes.destination.needsUpdate = true;
      geometry.attributes.tint.needsUpdate = true;
    }
  }
  function frame(A, playing, now) {
    if (!e.to) return;
    const dt = Math.max(0, Math.min(0.12, (now - last) / 1000));
    last = now;
    let vocal = 0,
      high = 0;
    for (let i = 24; i <= 44; i++) vocal += A.v64[i] / 21;
    for (let i = 48; i <= 60; i++) high += A.v64[i] / 13;
    e.duration = duration;
    // A genuinely silent analyser can switch to the station's synthetic bars.
    const silent = !A.live && (A.zeroFrames > 0 || A.ghostReason === 'silent graph');
    e.step(
      dt,
      playing,
      silent ? 0 : A.bass,
      silent ? 0 : vocal,
      silent ? 0 : A.loud,
      reduced.matches,
      ctx.deck.currentTime,
      silent ? 0 : high,
      silent ? 0 : A.low || 0
    );
    const step = (p, yes, rate) => (reduced.matches ? +!!yes : clamp(p + dt * rate * (yes ? 1 : -1)));
    peel = step(peel, state.gallery, 1.25);
    grab = step(grab, state.jog, 3.4);
    ui = step(ui, state.hidden || ctx.hidden(), 1.75);
    host.classList.toggle(
      'ap-front',
      !!gpu && ((peel === 1 && !!hover && state.gallery) || (grab > 0 && !peel) || (ui > 0 && ui < 1))
    );
    if (peel === 1 && !hover && state.gallery && !state.jog) return;
    if (gpu && !peel && e.change === 1 && dt > 0 && count > 8000) {
      total += dt;
      if (++samples === 75) {
        if (total > 2.65) count = Math.max(8000, Math.round(count * 0.64));
        samples = total = 0;
      }
    }
    const w = innerWidth,
      h = innerHeight,
      b = wheel.getBoundingClientRect(),
      r = timeline.getBoundingClientRect();
    const rim = [b.x + b.width / 2, b.y + b.height / 2, b.width / 2 + 3];
    const top = w < 700 ? 62 : 80;
    const deck = ctx.el.transmitter.getBoundingClientRect();
    const bottom = state.gallery ? h * 0.77 : deck.top;
    const y = (top + bottom) * 0.5 * (1 - ui) + h * 0.5 * ui;
    const scale = Math.min(w * 0.446, ((bottom - top) * (1 - ui) + h * ui) * 0.455);
    if (!gpu) {
      draw2d(g, e, { w, h, y, scale, peel, grab, wheel: rim, targets: target, count, ui: 4 * ui * (1 - ui) });
      return;
    }
    const a = oldColors || colors;
    const uniforms = {
      screen: [w, h],
      wheel: rim,
      deckBox: [deck.x, deck.y, deck.width, deck.height],
      waveBox: [r.x, r.y, r.width, r.height],
      art: hover || [0, 0, 0, -1],
      cy: y,
      radius: scale,
      alpha: e.change,
      unfold: e.mix,
      intro: Number(e.first),
      time: e.time,
      bass: e.bass,
      threadAmt: e.thread,
      strands: e.strands,
      run: e.run,
      roots: rootsArray,
      shock: e.wave,
      pulse: e.pulse,
      rotation: e.rotation,
      gain: Math.min(2.25, Math.sqrt(100000 / count)) * (w < 700 ? 0.48 : 1),
      pixel: pixel * Math.min(1.45, (100000 / count) ** 0.16),
      peel,
      grab: smooth(grab),
      dissolve: smooth(ui),
      previousA: a[0],
      previousB: a[1],
      colorA: colors[0],
      colorB: colors[1]
    };
    for (let k = 0; k < e.strands; k++) rootsArray.set(e.rootPos(k, rootPoint), k * 3);
    for (const key in uniforms) (material.uniforms[key] ||= {}).value = uniforms[key];
    geometry.setDrawRange(0, count);
    gpu.render(scene, camera);
  }
  setup();
  return {
    state,
    track,
    palette,
    frame,
    resize,
    release,
    destinations,
    hover(index, box) {
      hover = box ? [box.x, box.y, box.width, index] : null;
    },
    crossfade(ms) {
      duration = Math.max(1.85, ms / 1000);
    },
    ready() {
      if (!gpu && !lost && ctx.libs()?.THREE) {
        const pair = e.palette;
        setup();
        if (slug) {
          track(ctx.S.bySlug[slug]);
          palette(pair);
        }
      }
    },
    inspect: () => ({
      renderer: gpu ? 'webgl2' : '2d',
      particles: count,
      change: e.change,
      peel,
      grab,
      ui,
      kicks: e.kicks,
      attacks: e.attacks,
      rotation: e.rotation,
      pulse: e.pulse,
      phase: e.phase,
      bass: e.bass,
      vocal: e.vocal,
      thread: e.thread,
      strands: e.strands,
      mix: e.mix,
      palette: e.palette,
      time: e.time
    })
  };
};
