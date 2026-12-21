// BLACKWATER. Screen-space projected grid. z is distance from the eye in
// camera heights, d is distance below the horizon in screen heights.
window.Blackwater = {};
Blackwater.ocean = function (c, host) {
  const { sea, score, random, sky, draw2d, sample, horizon } = NOBODY_VIS.blackwater;
  const s = sea(),
    env = document.createElement('canvas'),
    reduced = matchMedia('(prefers-reduced-motion: reduce)');
  host.append(env);
  const common = `
 uniform float clock,aspect,horizon,eye,power,bass,mass,voice,high,kick,lift,crash,head,grab,wind,depth,chop,gloss;
 uniform sampler2D ripples;
 uniform float touchX[4],touchD[4],touchAge[4],touchPower[4],touchSize[4];
 vec2 project(vec2 p){return vec2(2.*p.x-1.,1.-2.*(p.y+horizon));}
 float bell(float d){return exp(-d*d);}
 // Where an input struck the water. The struck point bobs and sinks back, and a packet of short waves runs out
 // from it, a broad one faster than a fine one, losing height as its ring spreads. x is height, y the slope.
 vec2 touched(float u,float d){
   vec2 sum=vec2(0.);
   for(int i=0;i<4;i++){
     float size=touchSize[i],age=touchAge[i],life=3.2*sqrt(size);
     if(age>=life) continue;
     float dist=length(vec2((u-touchX[i])*aspect,(d-touchD[i])*2.5))/size;
     float r=.3*age/sqrt(size);
     float front=dist-r;
     float fade=touchPower[i]*(1.-smoothstep(.45*life,life,age))/(1.+9.*r);
     float packet=bell(front*(front>0.?17.:5.));
     float bob=bell(dist*10.)*cos(age*8.)*exp(-age*2.4);
     sum+=fade*vec2(packet*sin(front*60.)+.8*bob,packet*cos(front*60.)*1.8);
   }
   return sum;
 }
 `;
  const vertex =
    common +
    `
 varying vec4 field;
 varying vec4 wave;
 varying vec2 extra;
 void main(){
   float u=uv.x;
   float d=.75*pow(uv.y,1.42);
   vec2 p=vec2((u-.5)*aspect,1.)/(.024+d);
   float t=clock;
   float x=(u-eye)*aspect;
   float dist=length(vec2(x,d*2.5));
   float front=dist-kick*1.28;
   float impact=bell(front*9.)*sin(front*32.)*exp(-kick*2.6);
   // grab is the handle's crest: held up, then falling, overshooting below the level and settling.
   float pull=bell((u-head)*aspect*9.)*grab;
   float crest=bell((d-.118)*10.);
   vec2 drift=vec2(wind,.77)*t;
   float big=sin(dot(p,vec2(2.12,4.2))+t*1.24)+.53*sin(dot(p,vec2(-3.8,6.7))-t*1.71);
   vec2 swell=texture2D(ripples,p*.043+drift*.021).xy-.5;
   // The clock rolls the sea. Bass leans on it only a little.
   float height=(.067*big+.26*swell.y)*(.37+.3*bass*depth)+impact*.19;
   float surface=height*d*power*smoothstep(0.,.05,d);
   // A held bass note lifts two broad masses of the near water and keeps them up.
   // the mass gives way to the wall: gone while it gathers, stands and breaks, back after the crash
   float body=smoothstep(.15,.75,mass)*smoothstep(0.,.3,power)*(1.-smoothstep(0.,.2,lift))*(1.-smoothstep(0.,.25,crash));
   float lump=bell((u-.3-.06*sin(t*.07))*aspect*1.7)*bell((d-.38)*3.4)*.82+bell((u-.73-.05*sin(t*.05+2.))*aspect*1.6)*bell((d-.3)*3.6)*.66;
   surface+=body*lump*.26;
   // The leading edge of the kick ring carries a little light of its own.
   float edge=bell((front-.035)*22.)-.65*bell((front+.03)*30.);
   edge*=exp(-max(0.,kick-.25)*4.)*step(kick,.7)*smoothstep(0.,.05,d);
   extra=vec2(edge,body*lump);
   float ridge=sin(u*aspect*14.+t)+.42*sin(u*aspect*37.-1.9*t)+.29*sin(u*aspect*87.+t*3.);
   float raised=lift*crest*(.45+.039*ridge+.032*swell.x);
   // The handle lifts only the water beneath it, even with the music suspended.
   surface+=raised+pull*bell((d-.042)*22.)*.117+crash*crest*(.021*ridge+.08+swell.x*.19);
   // Struck water stands up nearer the eye than at the horizon.
   surface+=touched(u,d).x*.03*(.3+1.4*d)*smoothstep(0.,.025,d);
   wave=vec4(p,impact,raised);
   field=vec4(u,d-surface,d,pull);
   gl_Position=vec4(project(field.xy),.95-2.*d,1.);
 }`;
  const fragment =
    common +
    `
 uniform sampler2D skyMap,art;
 uniform float artwork;
 varying vec4 field;
 varying vec4 wave;
 varying vec2 extra;
 void main(){
   float u=field.x, d=field.z, y=field.y, t=clock;
   vec2 p=wave.xy;

   vec2 drift=t*vec2(wind,1.);
   vec2 q=p*vec2(.34,.82)+drift*.04;
   vec2 a=texture2D(ripples,.16*q).xy-.5;
   vec2 b=texture2D(ripples,.38*q.yx+drift*.027+a*.083).xy-.5;
   vec2 f=texture2D(ripples,q*1.33-drift*.051+b*.055).xy-.5;
   vec2 r=texture2D(ripples,q*3.67+drift*.07+f*.051).xy-.5;
   vec2 n=a+.57*b+.29*f+.148*r;
   n.y+=wave.z*.28;
   float pull=field.w;
   n.y+=pull*.49*sin(95.*length(vec2((u-head)*aspect,1.7*d))-t*6.);
   vec2 struck=touched(u,d);
   n.y+=struck.y*.42;
   n.x+=struck.y*.09;
   float stir=min(1.4,abs(struck.x)*1.1+abs(struck.y)*.35);
   float rough=power*chop+crash*.58+abs(pull)+stir;
   float amount=rough*smoothstep(.0,.055,d);

   // Reflect a vector from the tilted surface into the same environment as the sky.
   vec2 ray=vec2(u,d)+n*amount*vec2(.25/aspect,1.68)*(.26+sqrt(d));
   float uvY=1.-clamp(abs(ray.y)/horizon,0.,1.);
   vec3 sky=texture2D(skyMap,vec2(ray.x,uvY)).rgb;
   vec3 tint=texture2D(skyMap,vec2(eye,.18)).rgb;
   float light=bell((ray.x-eye)*aspect/(.028+.26*sqrt(d)));
   float caustic=bell(ray.y*42.);
   float fresnel=.94-.63*smoothstep(.0,.56,d);
   vec3 col=sky*fresnel*(1.-amount*.32);
   col+=vec3(.006,.012,.021);
   col+=(.23+gloss*.82)*amount*light*(caustic+pow(sky.b,5.))*vec3(1.15,1.1,1.);
   col+=tint*amount*(.06+.14*light)*smoothstep(.11,.35,-n.y);
   // Narrow, branching submerged light along the ridges.
   float filaments=bell((a.x+b.y*.54+f.y*.12)*46.);
   col+=mix(tint,vec3(.51,.9,1.),.36)*voice*voice*power*filaments*(.12+.54*light);
   col+=max(pull,0.)*(.44+sin(d*93.+t)*.11)*vec3(.69,.92,1.);
   // the trough the falling crest leaves is darker than the level water
   col*=1.-.6*max(-pull,0.)*bell((d-.042)*14.);
   // a struck ring carries a thin line of light on its crests
   col+=mix(tint,vec3(.7,.9,1.),.5)*max(struck.y,0.)*.3*(.35+.65*light+.4*smoothstep(.1,.5,d));
   col+=vec3(.58,.82,1.)*extra.x*(.34+.4*light);
   col+=tint*extra.y*(.1+.3*light);
   col*=1.-.22*extra.y*smoothstep(.5,0.,light);
   if(wave.w>.001){
     // Draw the sleeve in the near-facing slope only. The lip folds
     // forward, streaking its colours down the face as the wave falls.
     vec2 flow=texture2D(ripples,vec2(u*aspect*1.45,y*.42-t*.17)).rg-.5;
     vec2 uv=vec2((u-.5)*aspect,y+.071)/.434+.5;
     uv+=flow*.066+n*.021+vec2(.003*sin(y*177.+t),0.);
     float mask=1.-smoothstep(.39,.52,max(abs(uv.x-.5),abs(uv.y-.5)));
     vec3 reflection=texture2D(art,vec2(uv.x,1.-uv.y)).rgb;
     float foam=bell((d-.131)*65.);
     vec3 wall=mix(col*.23+tint*.08,reflection*(1.+.57*flow.y),mask*artwork);
     wall+=tint*(.17*bell(flow.x*17.)+.48*foam+.45*bell((flow.x+n.y*.13)*55.));
     col=mix(col,wall,smoothstep(.01,.09,wave.w)*lift);
   }
   col+=tint*crash*smoothstep(.0,.31,n.y+wave.z*.06)*bell((d-.16)*7.)*1.84;
   gl_FragColor=vec4(col,1.);
 }`;
  // Spray rises continuously with the treble: the louder the top end, the higher and denser it climbs.
  const sprayVertex =
    common +
    `
 varying float opacity;
 void main(){
   float stepTime=clock*(.55+position.z*.31)+position.y;
   float k=fract(stepTime);
   float height=4.*k*(1.-k);
   float u=position.x;
   float ridge=sin(u*aspect*14.+clock)+.42*sin(u*aspect*37.-1.9*clock)+.29*sin(u*aspect*87.+clock*3.);
   float top=lift*(.45+.039*ridge);
   float energy=high*high*1.18;
   float d=.034+position.z*.18-top-energy*height*(.11+position.y*.33);
   u+=k*(position.z-.5)*.076;
   opacity=smoothstep(0.,.14,k)*(1.-smoothstep(.66,1.,k))*min(1.,energy*2.1);
   gl_Position=vec4(project(vec2(u,d)),0.,1.);
   gl_PointSize=1.+position.z*position.z*3.4;
 }`;
  // On top of it, a sudden treble strike throws a few drops of its own.
  const strikeVertex =
    common +
    `
 uniform float sprayAge[8];
 uniform float sprayPower[8];
 uniform float sprayX[8];
 varying float opacity;
 void main(){
   // One group per treble strike: a few drops leave the water, arc and fall, then wait.
   int group=int(floor(position.y*8.));
   float age=sprayAge[group];
   float strength=sprayPower[group];
   float life=.8+.4*position.z;
   float k=age/life;
   float chosen=fract(position.y*8.);
   if(k>=1.||chosen>.05+.12*strength){
     opacity=0.;
     gl_PointSize=0.;
     gl_Position=vec4(2.,2.,2.,1.);
     return;
   }
   float spread=fract(position.x*53.3);
   float arc=4.*k*(1.-k);
   float u=sprayX[group]+(spread-.5)*.22+k*(position.z-.5)*.1;
   float ridge=sin(u*aspect*14.+clock)+.42*sin(u*aspect*37.-1.9*clock)+.29*sin(u*aspect*87.+clock*3.);
   float top=lift*(.45+.039*ridge);
   float throwUp=(.05+.2*strength)*(.4+.6*spread);
   float d=.034+position.z*.18-top-throwUp*arc;
   opacity=.7*smoothstep(0.,.1,k)*(1.-smoothstep(.62,1.,k))*min(1.,.55+strength);
   gl_Position=vec4(project(vec2(u,d)),0.,1.);
   gl_PointSize=1.7+position.z*position.z*3.2;
 }`;
  const sprayFragment = `
 varying float opacity;
 void main(){
   vec2 d=gl_PointCoord-.5;
   gl_FragColor=vec4(.83,.95,1.,opacity*(1.-smoothstep(.01,.25,dot(d,d))));
 }`;
  // Seamless slope texture, offset and folded at successively shorter wavelengths.
  function texture(T) {
    const w = 256,
      data = new Uint8Array(w * w * 4),
      rand = random(629),
      phase = [];
    for (let i = 0; i < 22; i++) phase.push([Math.floor(rand() * 17) - 8, Math.floor(rand() * 17) - 8, rand() * 6.28]);
    for (let i = 0; i < w * w; i++) {
      const x = ((i % w) * Math.PI) / 128,
        y = ((i >> 8) * Math.PI) / 128;
      let a = 0,
        b = 0;
      for (const [dx, dy, p] of phase) {
        const v = Math.sin(x * dx + y * dy + p);
        a += v * dx;
        b += v * dy;
      }
      data[i * 4] = Math.min(255, Math.max(0, 128 + a * 3.4));
      data[i * 4 + 1] = Math.min(255, Math.max(0, 128 + b * 3.4));
      data[i * 4 + 3] = 255;
    }
    const map = new T.DataTexture(data, w, w);
    map.wrapS = map.wrapT = T.RepeatWrapping;
    map.magFilter = T.LinearFilter;
    map.minFilter = T.LinearMipMapLinearFilter;
    map.generateMipmaps = true;
    map.needsUpdate = true;
    return map;
  }
  let canvas,
    g,
    gpu,
    scene,
    camera,
    uniforms,
    ocean,
    spray,
    strikes,
    mesh,
    cover,
    last = 0,
    lost = false,
    scale = 1,
    total = 0,
    frames = 0,
    resting = false,
    readingFrame = 0,
    // Pixel size of the sky and cover last sent to the GPU.
    skySize = null,
    artSize = null;
  function setup() {
    const T = c.libs()?.THREE;
    canvas = document.createElement('canvas');
    host.append(canvas);
    const gl = T && !lost && canvas.getContext('webgl2', { alpha: true, antialias: false });
    if (!gl) {
      g = canvas.getContext('2d');
      return;
    }
    gpu = new T.WebGLRenderer({ canvas, context: gl, alpha: true, antialias: false });
    canvas.onwebglcontextlost = () => {
      lost = true;
      release();
      setup();
      resize();
    };
    skySize = artSize = null;
    scene = new T.Scene();
    camera = new T.Camera();
    const skyMap = new T.CanvasTexture(env);
    skyMap.flipY = false;
    const art = new T.Texture(cover);
    if (cover) art.needsUpdate = true;
    uniforms = { skyMap: { value: skyMap }, art: { value: art }, ripples: { value: texture(T) } };
    for (const key of 'clock aspect horizon eye power bass mass voice high kick lift crash head grab wind depth chop gloss artwork'.split(
      ' '
    ))
      uniforms[key] = { value: 0 };
    for (const key of ['sprayAge', 'sprayPower', 'sprayX']) uniforms[key] = { value: new Float32Array(8) };
    for (const key of ['touchX', 'touchD', 'touchAge', 'touchPower', 'touchSize']) uniforms[key] = { value: new Float32Array(4) };
    const material = new T.ShaderMaterial({
      uniforms,
      vertexShader: vertex,
      fragmentShader: fragment,
      side: T.DoubleSide
    });
    ocean = new T.Mesh(new T.PlaneGeometry(), material);
    ocean.frustumCulled = false;
    const rand = random(54);
    const drops = (vertexShader) => {
      const points = new T.BufferGeometry();
      points.setAttribute('position', new T.BufferAttribute(Float32Array.from({ length: 4800 }, rand), 3));
      const m = new T.Points(
        points,
        new T.ShaderMaterial({
          uniforms,
          vertexShader,
          fragmentShader: sprayFragment,
          transparent: true,
          depthTest: false,
          depthWrite: false,
          blending: T.AdditiveBlending
        })
      );
      m.frustumCulled = false;
      return m;
    };
    spray = drops(sprayVertex);
    strikes = drops(strikeVertex);
    scene.add(ocean, spray, strikes);
  }
  function release() {
    canvas.onwebglcontextlost = null;
    if (gpu) {
      for (const m of [spray, strikes, ocean]) {
        m.geometry.dispose();
        m.material.dispose();
      }
      for (const key of ['skyMap', 'art', 'ripples']) uniforms[key].value.dispose();
      gpu.dispose();
      gpu.forceContextLoss();
    }
    canvas.remove();
    gpu = g = null;
    skySize = artSize = null;
  }
  function environment() {
    sky(env, innerWidth, innerHeight, s.weather, cover);
    if (gpu) {
      // three allocates texture storage once, at the first size, so a new size needs a new GL texture.
      const size = env.width + 'x' + env.height;
      if (size !== skySize) uniforms.skyMap.value.dispose();
      skySize = size;
      uniforms.skyMap.value.needsUpdate = true;
    }
    draw();
  }
  function resize() {
    const phone = innerWidth < 700;
    if (gpu) {
      mesh = phone ? [112, 96] : [228, 144];
      ocean.geometry.dispose();
      ocean.geometry = new (c.libs().THREE.PlaneGeometry)(2, 2, ...mesh);
      gpu.setSize(Math.round(innerWidth * scale), Math.round(innerHeight * scale), false);
      spray.geometry.setDrawRange(0, phone ? 440 : 1600);
      strikes.geometry.setDrawRange(0, phone ? 440 : 1600);
    } else {
      canvas.width = innerWidth;
      canvas.height = innerHeight;
    }
    environment();
  }
  function draw() {
    if (!gpu) {
      draw2d(g, s, env, cover);
      return;
    }
    const wx = s.weather;
    const values = {
      clock: s.time,
      aspect: innerWidth / innerHeight,
      horizon,
      eye: wx.sun,
      power: s.power,
      bass: s.bass,
      mass: s.swell,
      voice: s.vocal,
      high: s.high,
      kick: s.kick,
      // A wall cut short by a seek or a pause falls instead of vanishing.
      lift: Math.max(s.wall, s.fall),
      crash: s.crash,
      head: s.head,
      grab: s.hold,
      wind: wx.wind,
      depth: wx.depth,
      chop: wx.chop,
      gloss: wx.sparkle + s.light * 0.22,
      artwork: cover ? 1 : 0
    };
    for (const k in values) uniforms[k].value = values[k];
    uniforms.sprayAge.value = s.spray.age;
    uniforms.sprayPower.value = s.spray.power;
    uniforms.sprayX.value = s.spray.x;
    const t = s.touch;
    uniforms.touchX.value = t.x;
    uniforms.touchD.value = t.d;
    uniforms.touchAge.value = t.age;
    uniforms.touchPower.value = t.power;
    uniforms.touchSize.value = t.size;
    gpu.render(scene, camera);
  }
  let request;
  function analyse(t) {
    request?.abort();
    request = new AbortController();
    const { signal } = request;
    const deck = c.deck;
    // A seek may finish between two animation frames.
    deck.addEventListener('seeking', s.scrub, { signal });
    if (c.fileMode() || navigator.connection?.saveData || !window.OfflineAudioContext) return;
    const url = new URL(c.src(t.slug), document.baseURI).href;
    // Tuning calls us before assigning src. A crossfade can already have the
    // whole song. Wait for a continuous buffer before reading the same range.
    const events = ['loadedmetadata', 'progress', 'suspend'];
    const ready = async () => {
      const ranges = deck.buffered;
      if (deck.currentSrc !== url || !Number.isFinite(deck.duration)) return;
      if (!ranges.length || ranges.start(0) > 0 || ranges.end(0) < deck.duration - 0.05) return;
      for (const event of events) deck.removeEventListener(event, ready);
      try {
        const res = await fetch(url, { signal, cache: 'force-cache', headers: { Range: 'bytes=0-' } });
        if (!res.ok) return;
        const data = await res.arrayBuffer();
        if (signal.aborted) return;
        const audio = await new OfflineAudioContext(1, 1, 12000).decodeAudioData(data);
        if (!signal.aborted && c.current() === t.slug) s.score = score(audio, t);
      } catch {
        // Offline, CORS or decode failure leaves the live clock running.
      }
    };
    for (const event of events) deck.addEventListener(event, ready, { signal });
    ready();
  }
  setup();
  resize();
  return {
    s,
    resize,
    release() {
      request?.abort();
      release();
    },
    // An input at screen point (x, y) strikes the water there, at the horizon below it when it sits in the sky, and
    // just above the control bar when it sits on the bar, where the water is still in sight.
    disturb(x, y, power = 1, size = 1) {
      s.disturb(x / innerWidth, Math.min(0.28, Math.max(0.035, y / innerHeight - horizon)), power, size);
      resting = false;
    },
    // A swell rolls in from beyond the horizon under the sun.
    swell(power = 1) {
      s.disturb(s.weather.sun, -0.06, power, 3);
      resting = false;
    },
    ready() {
      if (!gpu && !lost && c.libs()?.THREE) {
        release();
        setup();
        resize();
      }
    },
    track(t, img) {
      s.track(t);
      analyse(t);
      cover = null;
      environment();
      img.onload = () => {
        if (!host.isConnected || c.current() !== t.slug) return;
        try {
          s.weather.hue = sample(img, s.weather.hue);
          cover = img;
          if (gpu) {
            // Same storage rule as the sky: a cover of another size needs a new GL texture.
            const size = img.naturalWidth + 'x' + img.naturalHeight;
            if (size !== artSize) uniforms.art.value.dispose();
            artSize = size;
            uniforms.art.value.image = img;
            uniforms.art.value.needsUpdate = true;
          }
          environment();
        } catch {
          /* File mode can block pixel access. Retain seeded light. */
        }
      };
    },
    frame(A, playing, now, reading) {
      const elapsed = Math.max(0, (now - last) * 0.001);
      last = now;
      let vocal = 0,
        high = 0;
      for (let i = 23; i <= 43; i++) vocal += A.v64[i] / 21;
      for (let i = 48; i <= 60; i++) high += A.v64[i] / 13;

      // Demonstration bars and tuner noise are not musical events.
      const live = A.live && !A.tuning;
      s.step(
        elapsed,
        playing && live && !c.deck.seeking,
        live ? A.bass : 0,
        live ? vocal : 0,
        live ? high : 0,
        live ? A.loud : 0,
        reduced.matches,
        c.deck.currentTime
      );
      // Keep drawing while anything with momentum is still moving.
      const still = !playing && s.calm;
      // Draw the final flat frame even when a paused seek has just ended.
      if (still && resting) return;
      resting = still;
      if (!still && reading && readingFrame++ % 3) return;
      if (gpu && !reading && scale > 0.56) {
        total += Math.min(0.12, elapsed);
        if (++frames >= 45) {
          if (total > 1.02) {
            scale = Math.max(0.55, scale * 0.8);
            gpu.setSize(Math.round(innerWidth * scale), Math.round(innerHeight * scale), false);
          }
          frames = total = 0;
        }
      }
      draw();
    },
    state: () => ({
      renderer: gpu ? 'webgl2' : '2d',
      mesh: gpu ? mesh : null,
      scale,
      cover: !!cover,
      hue: s.weather.hue,
      profile: s.score ? 'decoded' : 'live',
      build: s.build,
      light: s.light,
      pulse: s.pulse,
      kicks: s.kicks,
      rings: s.rings,
      strikes: s.strikes,
      swell: s.swell,
      drops: s.drops,
      dropAt: s.dropAt,
      drop: s.drop,
      wall: s.wall,
      crash: s.crash,
      power: s.power,
      bass: s.bass,
      vocal: s.vocal,
      high: s.high,
      grab: s.grab,
      hold: s.hold,
      fall: s.fall,
      touches: s.touches,
      calm: s.calm
    })
  };
};
