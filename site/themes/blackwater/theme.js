// BLACKWATER. The horizon doubles as the station's seek control.
NOBODY.themes.blackwater = (() => {
  const { sky, weather, clamp } = NOBODY_VIS.blackwater;
  const paths = {
    play: 'M6 4L20 12L6 20Z',
    pause: 'M6 4h4v16H6zM14 4h4v16h-4z',
    prev: 'M4 5h2v14H4zM19 5L7 12l12 7Z',
    next: 'M18 5h2v14h-2zM5 5l12 7-12 7Z',
    close: 'M5 5l14 14M5 19L19 5',
    add: 'M5 12h14M12 5v14',
    check: 'M4 12l5 5L20 6',
    terminal: 'M4 5l7 7-7 7M13 19h7',
    full: 'M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5',
    book: 'M12 6Q8 3 2 5v14q6-2 10 1q4-3 10-1V5Q16 3 12 6v14',
    queue: 'M3 5h18M3 11h18M3 17h10M17 15l4 3-4 3Z',
    left: 'M15 5l-7 7 7 7',
    right: 'M9 5l7 7-7 7',
    list: 'M3 5h2m4 0h12M3 12h2m4 0h12M3 19h2m4 0h12',
    search: 'M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0M15 15l6 6',
    moon: 'M2 13h20M5 11a7 7 0 0 1 14 0M6 16h12M9 19h6'
  };
  function icon(k) {
    return `<svg aria-hidden="true" viewBox="0 0 24 24" fill="${['play', 'pause', 'prev', 'next'].includes(k) ? 'currentColor' : 'none'}"><path d="${paths[k]}"/></svg>`;
  }
  function node(tag, cls = '', text) {
    const x = document.createElement(tag);
    x.className = cls;
    if (text != null) x.textContent = text;
    return x;
  }
  function btn(symbol, title, click, label) {
    const b = node('button', 'bw-btn');
    b.title = b.ariaLabel = title;
    if (symbol) b.innerHTML = icon(symbol);
    if (label) b.append(node('span', '', label));
    b.onclick = click;
    return b;
  }
  function init(c) {
    const { el } = c,
      body = document.body,
      ctrl = new AbortController(),
      inserts = [];
    const listen = (target, key, fn, opts = {}) => target.addEventListener(key, fn, { ...opts, signal: ctrl.signal });
    function mount(parent, n) {
      inserts.push(n);
      parent.append(n);
      return n;
    }
    // an album's cover is its art. an album without art shows its title on a plain ground, and a track with no album shows
    // nothing: no generated sky, no placeholder
    function plain(a, title) {
      const p = node('div', 'bw-art bw-plain');
      p.append(node('span', '', title || a.title || a.slug));
      return p;
    }
    function image(a, large = false, title = '') {
      if (!a) return document.createComment('no album');
      if (!(a.cover_400 || a.cover_1400)) return plain(a, title);
      const img = node('img', 'bw-art');
      img.alt = '';
      if (!c.fileMode()) img.crossOrigin = 'anonymous';
      img.src = c.cover(a, large ? 1400 : 400);
      img.onerror = () => {
        img.onerror = null;
        img.replaceWith(plain(a, title));
      };
      return img;
    }
    const host = mount(body, node('div', 'bw-sea'));
    const ocean = Blackwater.ocean(c, host);
    // Every input reaches the water. It is struck where the pointer was, or under the control a key stands for.
    let pointer = null,
      struck = 0;
    listen(document, 'pointerdown', (e) => (pointer = { x: e.clientX, y: e.clientY, at: performance.now() }), {
      capture: true
    });
    function strike(target, power, size = 1) {
      let x = innerWidth / 2,
        y = innerHeight * 0.8;
      if (pointer && performance.now() - pointer.at < 700) ({ x, y } = pointer);
      else if (target) {
        const b = target.getBoundingClientRect();
        if (b.width) {
          x = b.x + b.width / 2;
          y = b.y + b.height / 2;
        }
      }
      ocean.disturb(x, y, power, size);
      struck = performance.now();
    }
    const tools = mount(el.headerMain, node('nav', 'bw-tools'));
    const browse = mount(
      el.headerMain,
      btn('book', 'Collection', () => library.toggle(), 'Collection')
    );
    browse.classList.add('bw-browse');
    const info = mount(
      el.transmitter,
      btn(null, 'Track details', () => c.open(c.current()))
    );
    info.classList.add('bw-info');
    const title = node('strong'),
      album = node('span'),
      meta = node('small'),
      caption = node('div');
    caption.append(album, title, meta);
    info.append(caption);
    const controls = mount(el.transmitter, node('div', 'bw-controls'));
    const toggle = btn('play', 'Play or pause', () => el.fatPlay.click());
    controls.append(
      btn('prev', 'Previous', () => el.fatPrev.click()),
      toggle,
      btn('next', 'Next', () => el.fatNext.click())
    );
    const library = Blackwater.collection({ c, node, btn, image, icon, mount, listen });
    const wave = mount(el.progress, node('div', 'bw-wave'));
    wave.tabIndex = 0;
    wave.role = 'slider';
    wave.ariaLabel = wave.title = 'Drag the horizon to seek';
    const time = node('time'),
      end = node('time'),
      bead = node('i'),
      tip = node('output');
    wave.append(time, end, bead, tip);
    let drag,
      duration = 0;
    function progress(t, d) {
      if (!d) return;
      duration = d;
      const f = clamp(t / d);
      wave.style.setProperty('--pos', 100 * f + '%');
      time.textContent = c.fmt(t);
      end.textContent = c.fmt(d);
      wave.setAttribute('aria-valuemax', Math.ceil(d));
      wave.setAttribute('aria-valuenow', Math.floor(t));
      wave.setAttribute('aria-valuetext', time.textContent + ' of ' + end.textContent);
      tip.textContent = time.textContent;
      tip.style.left = 'clamp(42px, ' + f * 100 + '%, 100% - 42px)';
    }
    function fraction(x) {
      const b = wave.getBoundingClientRect();
      return clamp((x - b.left) / b.width);
    }
    function seek(e) {
      if (e.pointerId !== drag) return;
      const f = fraction(e.clientX);
      ocean.s.head = f;
      progress(f * duration, duration);
      c.seek(f);
    }
    listen(wave, 'pointerdown', (e) => {
      if (e.button || !duration) return;
      e.preventDefault();
      drag = e.pointerId;
      wave.setPointerCapture(drag);
      wave.classList.add('bw-active');
      ocean.s.scrub();
      ocean.s.grab = 1;
      seek(e);
    });
    listen(wave, 'pointermove', seek);
    listen(wave, 'lostpointercapture', () => {
      drag = null;
      ocean.s.grab = 0;
      wave.classList.remove('bw-active');
    });
    listen(wave, 'click', (e) => e.stopPropagation());
    // A seek from the keys or a tap lands on the horizon where the playhead now stands.
    listen(
      document,
      'seeking',
      (e) => {
        if (drag == null && e.target === c.deck) strike(bead, 0.7, 1.2);
      },
      { capture: true }
    );
    for (const [b, k] of [
      [el.fatPrev, 'prev'],
      [el.fatNext, 'next']
    ])
      listen(b, 'click', () => strike(controls.children[k === 'prev' ? 0 : 2], 1, 1.3));
    // Keep the station rail's keyboard, mute, wheel and ARIA behaviour. Project
    // pointer positions onto a 270 degree arc, leaving a gap beneath the dial.
    const rail = el.vol.querySelector('.vol-rail');
    function dial(e) {
      e.stopImmediatePropagation();
      if (e.type === 'pointerdown') {
        if (e.button) return;
        e.preventDefault();
        rail.setPointerCapture(e.pointerId);
      }
      if (!rail.hasPointerCapture(e.pointerId)) return;
      const box = rail.getBoundingClientRect(),
        x = e.clientX - box.x - box.width / 2,
        y = e.clientY - box.y - box.height / 2;
      if (Math.hypot(x, y) > 4)
        NOBODY.st.setVol(Math.round(10 * clamp(0.5 + Math.atan2(x, -y) / (1.5 * Math.PI))), e.type !== 'pointerup');
    }
    for (const type of ['pointerdown', 'pointermove', 'pointerup']) listen(rail, type, dial, { capture: true });
    let was, level, heard;
    const sync = () => {
      const active = c.S.state === 'playing';
      toggle.innerHTML = icon(active ? 'pause' : 'play');
      toggle.ariaLabel = active ? 'Pause' : 'Play';
      const v = Number(rail.getAttribute('aria-valuenow')),
        text = rail.getAttribute('aria-valuetext');
      rail.style.setProperty('--dial', v * 27 + 'deg');
      // Play and pause strike the water under the button; the sea then gathers or coasts down by itself.
      // Tuning between two songs is neither.
      if (['playing', 'paused'].includes(c.S.state)) {
        if (was != null && active !== was) strike(toggle, active ? 1 : 0.8, 1.2);
        was = active;
      }
      // A volume step sends a ring from the dial, bigger for a bigger step; mute sends one too.
      if (level != null && (v !== level || text !== heard)) strike(rail, 0.35 + 0.12 * Math.abs(v - level), 1.4);
      level = v;
      heard = text;
    };
    const watch = new MutationObserver(sync);
    watch.observe(el.chip, { childList: true, characterData: true, subtree: true });
    watch.observe(rail, { attributes: true, attributeFilter: ['aria-valuenow', 'aria-valuetext'] });
    sync();
    // Opening or closing the collection strikes the water under its button.
    let reading = body.classList.contains('bw-reading');
    const classes = new MutationObserver(() => {
      const now = body.classList.contains('bw-reading');
      if (now !== reading) strike(browse, now ? 1.1 : 0.8, 2.6);
      reading = now;
    });
    classes.observe(body, { attributes: true, attributeFilter: ['class'] });
    function terminal(on) {
      body.classList.toggle('bw-console', on);
      if (on) library.close();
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
    ).classList.add('bw-dismiss');
    function full() {
      if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
      else document.documentElement.requestFullscreen?.().catch(() => {});
    }
    tools.append(
      btn('terminal', 'Terminal and requests', () =>
        body.classList.contains('bw-console') ? terminal(false) : c.T.focus('')
      ),
      btn('full', 'Full screen', full)
    );
    listen(
      document,
      'keydown',
      (e) => {
        if (e.target.matches('input,select,.bw-query')) {
          if (e.target.tagName === 'SELECT') e.stopPropagation();
          return;
        }
        if (e.target.closest('.bw-btn,.bw-reader,.bw-drawer,.bw-wave,.vol-rail') && ['Tab', 'Enter'].includes(e.key))
          e.stopPropagation();
        if (c.S.onAir && !e.metaKey && !e.ctrlKey && !e.altKey && ['P', 'N'].includes(e.key))
          (e.key === 'P' ? el.fatPrev : el.fatNext).click();
      },
      { capture: true }
    );
    let start;
    listen(host, 'pointerdown', (e) => {
      start = [e.clientX, e.clientY];
    });
    listen(host, 'pointerup', (e) => {
      if (!start || !c.S.onAir) return;
      const dx = e.clientX - start[0],
        dy = e.clientY - start[1];
      start = null;
      if (Math.abs(dx) > 65 && Math.abs(dy) < 50) (dx < 0 ? el.fatNext : el.fatPrev).click();
      if (dy < -70 && Math.abs(dx) < 55) library.open();
    });
    el.licence.textContent = theme.strings.licence;
    return {
      c,
      ocean,
      library,
      full,
      fraction,
      progress(t, d) {
        if (drag == null) progress(t, d);
      },
      playing(slug) {
        const t = c.S.bySlug[slug],
          a = c.albumOf(t),
          cover = image(a);
        title.textContent = t.title || slug;
        album.textContent = a?.title || t.project || 'Track';
        meta.textContent = [t.bpm && t.bpm + ' BPM', t.key, t.voice ? 'Vocal' : 'Instrumental']
          .filter(Boolean)
          .join('  /  ');
        info.querySelector('.bw-art')?.remove();
        info.prepend(cover);
        duration = t.duration || 0;
        progress(0, duration);
        ocean.track(t, cover);
        // A new song rolls in as a swell from under its sun. A pick also strikes the water where it was made.
        ocean.swell(1.2);
        const at = performance.now();
        if (pointer && at - pointer.at < 700 && at - struck > 400) strike(null, 0.8, 1.3);
        library.update();
        sync();
      },
      escape() {
        if (body.classList.contains('bw-console')) terminal(false);
        else library.escape();
      },
      dispose() {
        ctrl.abort();
        watch.disconnect();
        classes.disconnect();
        ocean.release();
        library.close();
        inserts.forEach((n) => n.remove());
        rail.style.removeProperty('--dial');
        body.classList.remove('bw-console');
        el.stationName.textContent = el.stationName2.textContent = 'NOBODY FM';
        el.dial.textContent = el.tower.textContent = '';
      }
    };
  }
  let app;
  const theme = {
    name: 'blackwater',
    swatch: ['#050a10', '#b4cee1', '#f4dfb7'],
    blurb: 'An ocean of black chrome. Seek along the horizon and open the record collection.',
    strings: {
      boot(n, v) {
        return [
          ['NOBODY FM   /   88.8', ''],
          ['receiver    ', 'open'],
          ['carrier     ', 'locked'],
          ['depth       ', 'sounding'],
          ['reflection  ', 'clear'],
          ['collection  ', n + ' tracks · ' + v + ' voices'],
          ['tide        ', 'rising'],
          ['signal      ', 'ready']
        ];
      },
      wait: (phone) => (phone ? 'Tap to tune in' : 'Press any key or click to tune in'),
      tagline: 'the transmitter nobody can find.',
      licence:
        'nobody fm. every track generated locally from a text prompt. no samples, no reference audio, no third-party rights claimed.',
      switched: 'theme: blackwater. drag the horizon to seek.',
      idle: 'the water is still.'
    },
    interface: () => ({ kind: 'blackwater', visualizer: false, keys: ['l', 'f', 'ArrowUp', 'ArrowDown'] }),
    keys(e) {
      if (e.key === 'ArrowUp' || e.key === 'ArrowDown')
        NOBODY.st.setVol(Math.min(10, Math.max(0, NOBODY.synth.volume + (e.key === 'ArrowUp' ? 1 : -1))));
      else if (e.key === 'f') app.full();
      else app.library.toggle();
      return true;
    },
    help: () => [
      ['l / esc', 'collection / back'],
      ['/', 'search'],
      ['f', 'full screen'],
      ['up / down', 'volume']
    ],
    init(c) {
      app = init(c);
    },
    dispose() {
      app.dispose();
      app = null;
    },
    libsReady() {
      app?.ocean.ready();
    },
    resize() {
      app?.ocean.resize();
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
      app?.ocean.frame(A, S.state === 'playing', now, app.library.reading());
    },
    progress(el, bar, t, d) {
      app?.progress(t, d);
    },
    progressHit(el, x) {
      return app.fraction(x);
    },
    dial(el, f) {
      el.textContent = 'Tuning  ' + f.toFixed(1) + ' MHz';
    },
    banner(el) {
      el.textContent = 'Blackwater';
    },
    stationName(el) {
      el.innerHTML = icon('moon') + 'NOBODY FM';
    },
    transition(from, to) {
      if (to === 'boot' || to === 'off') app.c.glass.classList.toggle('off', to === 'off');
      if (['page', 'guestbook', 'off'].includes(to)) app.library.close();
      return Promise.resolve();
    },
    towerStart(el) {
      el.textContent = '≈';
      return true;
    },
    towerStop() {},
    towerState: () => 'still',
    artwork: () => app.c.cover(null, 400),
    widget: () => ({ kind: 'horizon', host: 'transmitter' }),
    state: () => app && { widget: 'horizon', ...app.ocean.state(), ...app.library.state() }
  };
  return theme;
})();
