Genepool.organism = (c, host, onProfile) => {
  const core = NOBODY_VIS.genepool;
  const canvas = document.createElement('canvas'),
    g = canvas.getContext('2d');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  host.append(canvas);
  let token = 0,
    profile,
    loading,
    entry,
    d = core.genes({}),
    follow,
    stats = {},
    scrub = null,
    dirty = true;
  function resize() {
    const scale = Math.min(devicePixelRatio || 1, 1.6);
    canvas.width = Math.max(1, Math.round(host.clientWidth * scale));
    canvas.height = Math.max(1, Math.round(host.clientHeight * scale));
    dirty = true;
  }
  const observer = new ResizeObserver(resize);
  observer.observe(host);
  resize();
  function track(t) {
    entry = t;
    const request = ++token;
    d = Genepool.genome(c, t);
    profile = scrub = null;
    loading = true;
    follow = core.live(d);
    dirty = true;
    const parents = Genepool.ancestry(c, t).slice(0, -1);
    Promise.all([Genepool.sound.load(c, t), ...parents.map((p) => Genepool.sound.preview(c, p))]).then(
      ([data]) => {
        if (request !== token) return;
        loading = false;
        dirty = true;
        d = Genepool.genome(c, t);
        if (!data) {
          follow = core.live(d);
          return;
        }
        profile = data;
        onProfile(data);
      }
    );
  }
  function frame(A) {
    const time = scrub ?? (c.deck.currentTime || 0);
    if (!dirty && stats.time === time && stats.reduced === reduced.matches) return;
    dirty = false;
    let s;
    if (!entry || !c.S.onAir) s = core.specimen(d);
    else if (loading) s = { ...core.specimen(d), mass: 0, breath: 0 };
    else if (profile) s = profile.at(time);
    else {
      const signal = A.live && !A.tuning;
      let mid = 0,
        hi = 0;
      if (signal) {
        for (let i = 23; i < 44; i++) mid += A.v64[i] / 21;
        for (let i = 48; i < 60; i++) hi += A.v64[i] / 12;
      }
      s = follow(time, signal ? A.bass : 0, mid, hi);
    }
    if (reduced.matches) s = { ...s, phase: 0, orbit: 0, breath: 0, bass: 0, pitch: 0, reach: 0.5, hits: [] };
    if (!document.body.classList.contains('gp-browsing')) {
      // Reset raster state too so a seek paints like the first frame.
      if (g.reset) g.reset();
      else g.clearRect(0, 0, canvas.width, canvas.height);
      core.draw(g, d, s, canvas.width, canvas.height);
    } else dirty = true;
    const codon = s.codons.findLast((codon) => codon.t <= time);
    stats = {
      time,
      child: d.child,
      kind: d.kind,
      plan: d.plan,
      profile: profile ? 'features' : 'live',
      reduced: reduced.matches,
      bass: s.bass,
      voice: s.voice,
      electric: s.electric,
      section: s.section,
      mass: s.mass,
      phase: s.phase,
      pitch: s.pitch,
      letters: codon?.letters.slice(0, codon.notes.filter((n) => n.t <= time).length),
      fold: codon?.fold,
      organs: s.mass > 0.038 ? s.organs.filter((o) => o.t < time).length : 0,
      chambers: s.domains.filter((o) => o.t < time).length,
      impulses: s.hits.length
    };
  }
  frame({});
  return {
    track,
    frame,
    resize,
    seek(t) {
      scrub = t;
      dirty = true;
    },
    state: () => stats,
    release() {
      token++;
      observer.disconnect();
    }
  };
};
