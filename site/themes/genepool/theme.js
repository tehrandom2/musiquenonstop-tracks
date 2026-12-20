NOBODY.themes.genepool = (() => {
  const { clamp, random, hash } = NOBODY_VIS.genepool;
  const icons = {
    dna: 'M5 2c0 11 14 9 14 20M19 2C19 13 5 11 5 22M6 5h12M8 9h8M8 15h8M6 19h12',
    tree: 'M12 4v5M5 15v-5h14v5M12 10v5M3 16h4v4H3zM10 16h4v4h-4zM17 16h4v4h-4z',
    albums: 'M3 6h14v15H3zM7 3h14v14M7 13a3 3 0 1 0 6 0 3 3 0 1 0-6 0',
    search: 'M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0M15 15l6 6',
    queue: 'M3 5h18M3 11h18M3 17h9M16 14l5 3-5 3Z',
    pin: 'M6 3h12v18l-6-4-6 4z',
    add: 'M5 12h14M12 5v14',
    close: 'M5 5l14 14M5 19L19 5',
    prev: 'M4 5h2v14H4zM19 5L7 12l12 7Z',
    next: 'M18 5h2v14h-2zM5 5l12 7-12 7Z',
    play: 'M6 4L20 12L6 20Z',
    pause: 'M6 4h4v16H6zM14 4h4v16h-4z',
    full: 'M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5',
    terminal: 'M4 5l7 7-7 7M13 19h7',
    back: 'M10 5l-7 7 7 7M3 12h18',
    filter: 'M3 7h4m4 0h10M3 17h9m4 0h5M7 5h4v4H7zM12 15h4v4h-4z',
    compare: 'M4 7h16l-4-4M20 17H4l4 4',
    check: 'M4 12l5 5L20 6'
  };
  function icon(k) {
    return (
      '<svg aria-hidden="true" viewBox="0 0 24 24" fill="' +
      (['play', 'pause', 'prev', 'next'].includes(k) ? 'currentColor' : 'none') +
      '"><path d="' +
      icons[k] +
      '"/></svg>'
    );
  }
  function node(tag, cls = '', text) {
    const el = document.createElement(tag);
    el.className = cls;
    if (text != null) el.textContent = text;
    return el;
  }
  function btn(symbol, title, click, label) {
    const b = node('button', 'gp-btn');
    b.title = b.ariaLabel = title;
    if (symbol) b.innerHTML = icon(symbol);
    if (label) b.append(node('span', '', label));
    b.onclick = click;
    return b;
  }
  function timeline(c, mount, listen, organism) {
    const line = mount(c.el.progress, node('div', 'gp-line')),
      wave = node('div', 'gp-wave'),
      bars = node('canvas'),
      played = node('canvas');
    const start = node('time'),
      end = node('time'),
      tip = node('output'),
      marks = node('div', 'gp-marks'),
      cursor = node('i');
    wave.role = 'slider';
    wave.tabIndex = 0;
    wave.ariaLabel = 'Seek through track';
    wave.setAttribute('aria-valuemin', 0);
    const pin = btn('pin', 'Add or remove bookmark', () => {
      const near = points.findIndex((p) => Math.abs(p - now) < 1);
      if (near === -1) points.push(now);
      else points.splice(near, 1);
      save();
    });
    line.append(start, wave, end, pin);
    wave.append(bars, played, marks, cursor, tip);
    let now = 0,
      duration = 0,
      drag = null,
      moving = null,
      points = [],
      data = null,
      key;
    function save() {
      try {
        localStorage.setItem(key, JSON.stringify(points));
      } catch {}
      drawPins();
    }
    function drawPins() {
      marks.replaceChildren();
      for (const [i, at] of points.entries()) {
        const mark = btn(null, 'Bookmark ' + c.fmt(at) + ' · drag to move', (e) => {
          if (!e.detail) c.seek(at / duration);
        });
        mark.dataset.index = i;
        mark.style.left = (100 * at) / duration + '%';
        mark.onkeydown = (e) => {
          if (e.key === 'Delete') {
            points.splice(i, 1);
            save();
          }
        };
        marks.append(mark);
      }
    }
    function progress(t, d) {
      if (!d) return;
      now = t;
      duration = d;
      const pct = 100 * clamp(t / d) + '%';
      wave.style.setProperty('--at', pct);
      start.textContent = tip.textContent = c.fmt(t);
      end.textContent = c.fmt(d);
      wave.setAttribute('aria-valuemax', Math.ceil(d));
      wave.setAttribute('aria-valuenow', Math.floor(t));
      wave.setAttribute('aria-valuetext', c.fmt(t) + ' of ' + c.fmt(d));
      pin.classList.toggle(
        'gp-on',
        points.some((p) => Math.abs(p - t) < 1)
      );
    }
    function draw() {
      const w = wave.clientWidth,
        h = wave.clientHeight;
      if (!w || !h) return;
      for (const cv of [bars, played]) {
        cv.width = w * 2;
        cv.height = h * 2;
        const g = cv.getContext('2d');
        g.scale(2, 2);
        g.fillStyle = cv === bars ? '#78999b' : '#83ffda';
        const x = data?.level,
          n = Math.floor(w / 4);
        const cuts = (data?.sections || []).map((s) => Math.round((n * s) / duration));
        for (let i = 0; i < n; i++) {
          if (cuts.includes(i) || (w > 500 && cuts.includes(i - 1))) continue;
          let y = 0;
          if (x) {
            const a = Math.floor((i * x.length) / n),
              b = Math.floor(((i + 1) * x.length) / n);
            for (let j = a; j < b; j++) y += x[j] * x[j];
            y = Math.sqrt(y / Math.max(1, b - a));
          }
          const height = x ? Math.min(h * 0.88, 2 + h * 0.92 * y) : i % 8 ? 4 : 12;
          g.fillRect((i * w) / n, (h - height) / 2, 2.35, height);
        }
      }
    }
    const resize = new ResizeObserver(draw);
    resize.observe(wave);
    const fraction = (x) => {
      const box = wave.getBoundingClientRect();
      return clamp((x - box.left) / box.width);
    };
    function seek(e) {
      if (e.pointerId !== drag) return;
      let f = fraction(e.clientX);
      if (moving != null) {
        if (e.type === 'pointerdown') f = points[moving] / duration;
        points[moving] = f * duration;
        marks.children[moving].style.left = f * 100 + '%';
      }
      progress(f * duration, duration);
      organism.seek(now);
      c.seek(f);
    }
    listen(wave, 'pointerdown', (e) => {
      if (e.button || !duration) return;
      e.preventDefault();
      drag = e.pointerId;
      const mark = e.target.closest('.gp-marks button');
      moving = mark ? +mark.dataset.index : null;
      wave.setPointerCapture(drag);
      wave.classList.add('gp-drag');
      seek(e);
    });
    listen(wave, 'pointermove', seek);
    listen(wave, 'lostpointercapture', () => {
      drag = null;
      if (moving != null) save();
      moving = null;
      wave.classList.remove('gp-drag');
      organism.seek(null);
    });
    listen(line, 'click', (e) => e.stopPropagation());
    return {
      fraction,
      dispose: () => resize.disconnect(),
      draw(dataForTrack) {
        data = dataForTrack;
        draw();
      },
      track(t) {
        key = 'nobody.genepool.' + t.slug;
        points = [];
        data = null;
        try {
          const list = JSON.parse(localStorage.getItem(key));
          if (Array.isArray(list))
            points = list.filter((p) => Number.isFinite(p) && p >= 0 && p < t.duration);
        } catch {}
        progress(0, t.duration);
        drawPins();
        draw();
      },
      progress(t, d) {
        if (drag == null) progress(t, d);
      }
    };
  }
  function init(c) {
    const { el } = c,
      body = document.body,
      inserts = [],
      ctrl = new AbortController();
    const listen = (target, k, fn, opts = {}) =>
      target.addEventListener(k, fn, { ...opts, signal: ctrl.signal });
    function mount(parent, n) {
      parent.append(n);
      inserts.push(n);
      return n;
    }
    function art(t) {
      const img = node('img', 'gp-cover');
      img.alt = '';
      img.draggable = false;
      img.loading = 'lazy';
      if (!c.fileMode()) img.crossOrigin = 'anonymous';
      const a = c.albumOf(t);
      if (a?.cover_400 || a?.cover_1400) img.src = c.cover(a, 400);
      else {
        const h = hash(a?.slug || t.slug) % 360;
        img.src =
          'data:image/svg+xml,' +
          encodeURIComponent(
            '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect width="100" height="100" fill="#041019"/><g stroke="hsl(' +
              h +
              ',95%,72%)" fill="none">' +
              Array.from(
                { length: 24 },
                (_, i) =>
                  '<ellipse cx="50" cy="50" rx="41" ry="18" transform="rotate(' + i * 7.5 + ' 50 50)"/>'
              ).join('') +
              '</g></svg>'
          );
      }
      return img;
    }
    const host = mount(body, node('div', 'gp-ocean')),
      dust = mount(body, node('canvas', 'gp-water'));
    function plankton() {
      const w = (dust.width = innerWidth),
        h = (dust.height = innerHeight);
      const g = dust.getContext('2d'),
        r = random(198);
      for (let i = 0; i < (w * h) / 1470; i++) {
        g.beginPath();
        g.arc(r() * w, r() * h, 0.34 + r() ** 5 * 1.45, 0, 7);
        g.fillStyle = 'rgba(158,230,215,' + (0.05 + 0.33 * r()) + ')';
        g.fill();
      }
    }
    plankton();
    const organism = Genepool.organism(c, host, (data) => wave.draw(data));
    const wave = timeline(c, mount, listen, organism);
    const nav = mount(el.headerMain, node('nav', 'gp-nav')),
      tools = mount(el.headerMain, node('div', 'gp-tools'));
    const info = mount(
      el.transmitter,
      btn(null, 'Inspect current recipe', () => library.inspect(c.current()))
    );
    info.classList.add('gp-now');
    const label = node('div'),
      title = node('strong'),
      meta = node('span');
    label.append(title, meta);
    info.append(label);
    const transport = mount(el.transmitter, node('div', 'gp-controls'));
    const toggle = btn('play', 'Play', () => el.fatPlay.click());
    transport.append(
      btn('prev', 'Previous track', () => el.fatPrev.click()),
      toggle,
      btn('next', 'Next track', () => el.fatNext.click())
    );
    const queue = mount(
      el.transmitter,
      btn('queue', 'Queue', () => library.toggle('queue'), 'Queue')
    );
    queue.classList.add('gp-queue');
    const tag = mount(el.transmitter, node('div', 'gp-tag')),
      meters = mount(el.transmitter, node('div', 'gp-meters'));
    const gene = node('span'),
      kind = node('small');
    tag.append(gene, kind);
    const bands = ['Bass', 'Nerve', 'Voice'].map((k) => {
      const b = node('div', '', k),
        i = node('i');
      b.append(i);
      meters.append(b);
      return i;
    });
    const library = Genepool.tree({ c, mount, node, btn, listen, art, nav, queue });
    function terminal(open) {
      body.classList.toggle('gp-console', open);
      if (open) library.close();
      else document.activeElement?.blur();
    }
    if ([el.cmd, el.makeWords].includes(document.activeElement)) document.activeElement.blur();
    for (const x of [el.cmd, el.makeWords]) {
      listen(x, 'focus', () => terminal(true));
      listen(
        x,
        'keydown',
        (e) => {
          if (e.key === 'Escape' && !x.value) terminal(false);
        },
        { capture: true }
      );
    }
    mount(
      el.terminal,
      btn('close', 'Close terminal', () => terminal(false))
    ).classList.add('gp-dismiss');
    function full() {
      if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
      else document.documentElement.requestFullscreen?.().catch(() => {});
    }
    tools.append(
      btn('terminal', 'Terminal and requests', () =>
        body.classList.contains('gp-console') ? terminal(false) : c.T.focus('')
      ),
      btn('full', 'Full screen', full)
    );
    function sync() {
      const active = c.S.state === 'playing';
      toggle.innerHTML = icon(active ? 'pause' : 'play');
      toggle.title = toggle.ariaLabel = active ? 'Pause' : 'Play';
    }
    const rail = el.vol.querySelector('.vol-rail');
    const orient = () => {
      if (innerWidth <= 800) rail.setAttribute('aria-orientation', 'vertical');
      else rail.removeAttribute('aria-orientation');
    };
    orient();
    listen(window, 'resize', orient);
    const watch = new MutationObserver(sync);
    watch.observe(el.chip, { childList: true, subtree: true });
    sync();
    listen(
      document,
      'keydown',
      (e) => {
        if (e.target.tagName === 'SELECT') {
          e.stopPropagation();
          return;
        }
        if (e.target.closest('.gp-btn,.gp-wave,.vol-rail,.gp-panel') && ['Tab', 'Enter', ' '].includes(e.key))
          e.stopPropagation();
      },
      { capture: true }
    );
    return {
      c,
      library,
      organism,
      wave,
      full,
      resize() {
        plankton();
        organism.resize();
      },
      playing(slug) {
        const t = c.S.bySlug[slug],
          cover = art(t);
        cover.loading = 'eager';
        info.querySelector('img')?.remove();
        info.prepend(cover);
        title.textContent = t.title || slug;
        meta.textContent = [c.albumOf(t)?.title || t.project || 'Single', t.bpm && t.bpm + ' BPM', t.key]
          .filter(Boolean)
          .join('  ·  ');
        gene.textContent = 'GENEPOOL  /  ' + String(c.S.num[slug] || 0).padStart(4, '0');
        kind.textContent = 'Seed ' + (t.seed ?? '—') + '  ·  ' + (t.model || '—');
        bands[2].parentNode.hidden = !t.voice;
        wave.track(t);
        organism.track(t);
        library.playing();
        sync();
      },
      frame(A, S, now) {
        organism.frame(A);
        const s = organism.state();
        library.frame(s, now);
        const text = [s.section, s.fold, s.letters].filter(Boolean).join('  ·  ');
        if (text && kind.textContent !== text) kind.textContent = text;
        [s.bass, s.electric, s.voice].forEach((v, i) => bands[i].style.setProperty('--level', v * 100 + '%'));
      },
      escape() {
        if (body.classList.contains('gp-console')) terminal(false);
        else library.escape();
      },
      dispose() {
        rail.removeAttribute('aria-orientation');
        ctrl.abort();
        watch.disconnect();
        wave.dispose();
        organism.release();
        library.close();
        inserts.forEach((x) => x.remove());
        body.classList.remove('gp-console');
        el.stationName.textContent = el.stationName2.textContent = 'NOBODY FM';
        el.dial.textContent = el.tower.textContent = '';
      }
    };
  }
  let app;
  const theme = {
    name: 'genepool',
    swatch: ['#02090d', '#83ffda', '#ffac75'],
    blurb: 'Watch a melody fold into an animal. Explore the menagerie.',
    strings: {
      boot: (n, v) => [
        ['NOBODY FM  /  88.8', ''],
        ['sequence   ', 'read'],
        ['membrane   ', 'forming'],
        ['codons     ', 'folded'],
        ['nucleus    ', 'ready'],
        ['catalogue  ', n + ' tracks · ' + v + ' voices'],
        ['receiver   ', 'open'],
        ['signal     ', 'ready']
      ],
      wait: (phone) => (phone ? 'Tap to tune in' : 'Press any key or click to tune in'),
      tagline: 'the transmitter nobody can find.',
      licence: 'Generated locally from text. No samples or reference audio.',
      switched: 'theme: genepool. L opens the family tree.',
      idle: 'The pool is still.'
    },
    interface: () => ({
      kind: 'genepool',
      visualizer: false,
      keys: ['l', 'f', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight']
    }),
    keys(e) {
      if (e.key.startsWith('Arrow')) return app.library.arrow(e.key);
      if (e.key.toLowerCase() === 'f') app.full();
      else app.library.toggle('tree');
      return true;
    },
    help: () => [
      ['L / Esc', 'family tree / back'],
      ['arrows', 'move between branches'],
      ['/', 'search recordings'],
      ['F', 'full screen']
    ],
    init(c) {
      app = init(c);
    },
    dispose() {
      app.dispose();
      app = null;
    },
    hidden() {
      app?.organism.resize();
    },
    libsReady() {},
    resize() {
      app?.resize();
    },
    catalogue() {
      app?.library.index();
    },
    playing(slug) {
      app?.playing(slug);
    },
    queue() {
      app?.library.update();
    },
    search() {
      app.library.search();
    },
    escape() {
      app.escape();
    },
    scheme() {},
    frame(A, S, now) {
      A.baselineText(A.live);
      app?.frame(A, S, now);
    },
    progress(el, bar, t, d) {
      app?.wave.progress(t, d);
    },
    progressHit(el, x) {
      return app.wave.fraction(x);
    },
    dial(el, f) {
      el.textContent = 'Tuning  ' + f.toFixed(1) + ' MHz';
    },
    banner(el) {
      el.textContent = 'GENEPOOL';
    },
    stationName(el) {
      el.innerHTML = icon('dna') + 'NOBODY FM';
    },
    transition(from, to) {
      if (to === 'air') app.organism.resize();
      if (to === 'boot' || to === 'off') app.c.glass.classList.toggle('off', to === 'off');
      if (['page', 'guestbook', 'off'].includes(to)) app.library.close();
      return Promise.resolve();
    },
    towerStart(el) {
      el.textContent = '∿';
      return true;
    },
    towerStop() {},
    towerState: () => 'still',
    artwork: () => app.c.cover(null, 400),
    widget: () => ({ kind: 'organism', host: 'transmitter' }),
    state: () => app && { widget: 'organism', ...app.organism.state(), ...app.library.state() }
  };
  return theme;
})();
