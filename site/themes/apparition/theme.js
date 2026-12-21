// APPARITION × RESONANCE. The station still owns playback, volume and queue order.
NOBODY.themes.apparition = (() => {
  'use strict'; // an undeclared name throws instead of becoming a window global that outlives the theme
  const paths = {
    play: 'M6 4L20 12 6 20Z',
    pause: 'M5 4h5v16H5zM14 4h5v16h-5z',
    prev: 'M4 4h3v16H4zM20 4L8 12l12 8z',
    next: 'M17 4h3v16h-3zM4 4l12 8-12 8z',
    library: 'M3 4v16M8 4v16M13 4v16M17 5l4 14',
    queue: 'M3 6h18M3 12h11M3 18h8M17 13l5 3-5 3z',
    full: 'M3 9V3h6M15 3h6v6M21 15v6h-6M9 21H3v-6',
    console: 'M4 6l6 6-6 6M13 18h7',
    like: 'M12 2v20M2 12h20M5 5l14 14M19 5L5 19M9 3l3 3 3-3M9 21l3-3 3 3',
    close: 'M6 6l12 12M6 18L18 6',
    add: 'M5 12h14M12 5v14',
    check: 'M4 12l5 5L20 6',
    drag: 'M5 9h14M5 15h14',
    pin: 'M8 3h8M9 3l-1 8-3 4h14l-3-4-1-8M12 15v6',
    search: 'M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0M15 15l6 6',
    filter: 'M3 8h4m4 0h10M3 16h10m4 0h4M7 5h4v6H7zM13 13h4v6h-4z',
    signal: 'M2 10v4m4-8v12M10 3v18m4-15v12m4-10v8m4-6v4',
    back: 'M20 12H4m7-7-7 7 7 7',
    up: 'M6 15l6-6 6 6',
    down: 'M6 9l6 6 6-6'
  };
  function icon(name) {
    return `<svg viewBox="0 0 24 24" aria-hidden="true" fill="${['play', 'pause', 'next', 'prev'].includes(name) ? 'currentColor' : 'none'}"><path d="${paths[name]}"/></svg>`;
  }
  const node = (tag, cls, text) => {
    const el = document.createElement(tag);
    el.className = cls;
    if (text != null) el.textContent = text;
    return el;
  };
  function button(symbol, title, action, label) {
    const b = node('button', 'ap-button');
    b.title = title;
    b.setAttribute('aria-label', title);
    if (symbol) b.innerHTML = icon(symbol);
    if (label) b.append(node('span', '', label));
    b.onclick = action;
    return b;
  }
  const { hash, clamp } = NOBODY_VIS.apparition;
  /* an album's cover is its art. an album without art shows its title on a plain ground, and a track with no album shows
     nothing: no generated sleeve, no placeholder */
  const hasArt = (album) => !!(album?.cover_400 || album?.cover_1400);
  const plainGround = (album, title) => {
    const plain = node('div', 'ap-cover ap-plain');
    plain.append(node('span', '', title || album.title || album.slug));
    return plain;
  };
  function cover(c, album, title) {
    if (!album) return document.createComment('no album');
    if (!hasArt(album)) return plainGround(album, title);
    const img = node('img', 'ap-cover');
    img.alt = '';
    if (!c.fileMode()) img.crossOrigin = 'anonymous';
    img.onerror = () => {
      img.onerror = null;
      img.replaceWith(plainGround(album, title));
    };
    img.src = c.cover(album, 400);
    return img;
  }
  function sample(img, seed) {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 48;
    const g = canvas.getContext('2d');
    g.drawImage(img, 0, 0, 48, 48);
    const p = g.getImageData(0, 0, 48, 48).data,
      bins = new Float32Array(36);
    for (let i = 0; i < p.length; i += 4) {
      const r = p[i],
        b = p[i + 2],
        green = p[i + 1],
        high = Math.max(r, b, green),
        d = high - Math.min(r, b, green);
      if (d < 12) continue;
      const h = high === r ? (green - b) / d : high === green ? (b - r) / d + 2 : (r - green) / d + 4;
      bins[(36 + Math.round(h * 6)) % 36] += d * d;
    }
    const best = () => bins.indexOf(Math.max(...bins));
    const first = best(),
      weight = bins[first];
    if (!weight) return [seed % 360, (seed % 360) + 90];
    for (let i = -4; i <= 4; i++) bins[(first + i + 36) % 36] = 0;
    const second = best();
    return [first * 10, bins[second] > weight * 0.035 ? second * 10 : first * 10 + 68];
  }

  function transport(c, field, wheel, wave, hint, listen) {
    const { el, fmt } = c;
    let profile,
      version = 0,
      decoded,
      abort,
      pos = 0,
      duration = 0,
      drag,
      angle = 0;
    const bars = 512,
      canvas = node('canvas', 'ap-wave'),
      g = canvas.getContext('2d');
    const start = node('time', ''),
      end = node('time', '');
    wave.replaceChildren(start, canvas, end);
    wave.title = 'Drag to seek · pull up for precision';
    function draw() {
      if (!profile) return;
      const w = canvas.clientWidth,
        h = canvas.clientHeight,
        dpr = devicePixelRatio;
      if (!w || !h) return;
      if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
        canvas.width = Math.round(w * dpr);
        canvas.height = Math.round(h * dpr);
      }
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      g.clearRect(0, 0, w, h);
      const head = (w * pos) / (duration || 1);
      const step = w < 550 ? 3 : 4;
      for (let x = 0; x < w; x += step) {
        const level = profile[Math.floor((x * bars) / w)];
        const size = Math.max(2, h * level * 0.89);
        g.fillStyle = x <= head ? '#9fffe1' : '#78818e';
        g.fillRect(x, (h - size) / 2, step - 1.4, size);
      }
      g.fillStyle = '#effffb';
      g.fillRect(head, 0, 2, h);
      // only when the text changes: the bits re-read the page on every change
      const a = fmt(pos),
        b = fmt(duration);
      if (start.textContent !== a) start.textContent = a;
      if (end.textContent !== b) end.textContent = b;
      wheel.style.setProperty('--spin', angle + pos * 6 + 'deg');
      wheel.setAttribute('aria-valuenow', Math.round(pos));
      wheel.setAttribute('aria-valuemax', Math.ceil(duration));
    }
    async function decode(slug) {
      if (c.fileMode() || !NOBODY.synth.ctx || navigator.connection?.saveData) return;
      abort?.abort();
      const job = (abort = new AbortController());
      try {
        const res = await fetch(c.src(slug), { signal: job.signal });
        if (!res.ok) return;
        const audio = await NOBODY.synth.ctx.decodeAudioData(await res.arrayBuffer());
        if (job.signal.aborted || slug !== c.current()) return;
        const data = audio.getChannelData(0),
          stride = data.length / bars;
        let peak = 0.0001;
        for (let i = 0; i < bars; i++) {
          let sum = 0;
          for (let j = Math.floor(i * stride); j < (i + 1) * stride; j += 8) sum += data[j] ** 2;
          profile[i] = Math.sqrt(sum / stride);
          peak = Math.max(peak, profile[i]);
        }
        for (let i = 0; i < bars; i++) profile[i] /= peak;
        decoded = true;
        version++;
        draw();
      } catch {
        /* The live analyser writes buckets under the head. */
      }
    }
    function seek(t) {
      if (!duration) return;
      pos = clamp(t / duration) * duration;
      c.seek(pos / duration);
      draw();
      hint.textContent = (drag?.fine ? 'Fine  ·  ' : '') + fmt(pos) + '.' + (Math.floor(pos * 10) % 10);
    }
    function fraction(x) {
      const r = canvas.getBoundingClientRect();
      return clamp((x - r.left) / r.width);
    }
    function begin(ev) {
      if (ev.button !== 0 || drag || !duration) return;
      ev.preventDefault();
      const jog = ev.currentTarget === wheel,
        b = wheel.getBoundingClientRect();
      const x = b.x + b.width / 2,
        y = b.y + b.height / 2;
      const theta = (e) => Math.atan2(e.clientY - y, e.clientX - x);
      drag = {
        jog,
        theta,
        last: theta(ev),
        x: ev.clientX,
        y: ev.clientY,
        id: ev.pointerId,
        fine: jog && Math.hypot(ev.clientX - x, ev.clientY - y) > 0.425 * b.width
      };
      ev.currentTarget.setPointerCapture(ev.pointerId);
      field.state.jog = jog;
      el.transmitter.classList.add('ap-seeking');
      seek(jog ? pos : fraction(ev.clientX) * duration);
    }
    function move(ev) {
      if (!drag || drag.id !== ev.pointerId) return;
      if (drag.jog) {
        const a = drag.theta(ev),
          diff = a - drag.last;
        const turn = Math.atan2(Math.sin(diff), Math.cos(diff)) / (2 * Math.PI);
        drag.last = a;
        angle += turn * (drag.fine ? 342 : 0);
        seek(pos + turn * (drag.fine ? 3 : 60));
      } else {
        const factor = 1 + Math.max(0, drag.y - ev.clientY) / 20;
        drag.fine = factor > 2;
        seek(pos + (((ev.clientX - drag.x) / canvas.clientWidth) * duration) / factor);
        drag.x = ev.clientX;
      }
    }
    function finish() {
      drag = null;
      el.transmitter.classList.remove('ap-seeking');
      field.state.jog = false;
    }
    for (const control of [wheel, canvas]) {
      listen(control, 'pointerdown', begin);
      listen(control, 'pointermove', move);
      listen(control, 'lostpointercapture', finish);
      listen(
        control,
        'wheel',
        (ev) => {
          ev.preventDefault();
          seek(pos - Math.sign(ev.deltaY) * (ev.shiftKey ? 0.1 : 2));
        },
        { passive: false }
      );
    }
    // The station handles timeline clicks after pointerup. Keep a fine drag's final value.
    listen(canvas, 'click', (ev) => ev.stopPropagation());
    return {
      load(t) {
        finish();
        abort?.abort();
        decoded = false;
        version++;
        profile = new Float32Array(bars);
        duration = t.duration || 0;
        pos = angle = 0;
        draw();
        decode(t.slug);
      },
      progress(t, d) {
        if (!drag) {
          pos = t;
          duration = d;
        }
        if (profile && !decoded && d) {
          const i = Math.floor((t / d) * bars);
          if (profile[i] !== c.A.loud) version++;
          profile[i] = c.A.loud;
        }
        draw();
      },
      fraction,
      draw,
      bars: () => ({ canvas, profile, bars, version, pos, duration }),
      dispose() {
        abort?.abort();
        wave.replaceChildren();
        wave.removeAttribute('title');
        finish();
      },
      source: () => (decoded ? 'decoded' : 'live')
    };
  }

  let app;
  function init(c) {
    const { el } = c,
      controller = new AbortController(),
      inserts = [];
    const listen = (target, type, fn, opts = {}) => target.addEventListener(type, fn, { ...opts, signal: controller.signal });
    const mount = (parent, n) => {
      parent.append(n);
      inserts.push(n);
      return n;
    };
    const host = mount(document.body, node('div', 'ap-space'));
    // At boot a field of dotted orbits collapses visually to the single light
    // from which the track will start. It only draws once.
    const orbit = mount(el.boot, node('canvas', 'ap-orbit'));
    orbit.width = orbit.height = 540;
    orbit.ariaHidden = 'true';
    const pen = orbit.getContext('2d');
    pen.translate(270, 270);
    for (let arc = 0; arc < 54; arc++) {
      pen.rotate(0.116);
      pen.fillStyle = 'hsl(' + (166 + arc * 1.8) + ' 96% 80% / .7)';
      for (let i = 0; i < 144; i++) {
        const u = (i * Math.PI) / 72;
        const r = 1.5 + Math.sin(u + arc * 0.03);
        pen.fillRect(Math.cos(u) * 220, Math.sin(u) * 54, r, r);
      }
    }
    const tools = mount(el.headerMain, node('nav', 'ap-tools'));
    const nav = mount(el.headerMain, node('nav', 'ap-nav'));
    const player = button('signal', 'Player', () => library.close(), 'Player');
    const browse = button('library', 'Browse catalogue', () => library.open(), 'Browse');
    nav.append(player, browse);
    const main = mount(el.transmitter, node('div', 'ap-transport'));
    const title = node('strong', ''),
      album = node('span', 'ap-album'),
      specs = node('small', '');
    const info = button(null, 'Track details', () => c.open(c.current()));
    info.classList.add('ap-info');
    const meta = node('div', 'ap-meta');
    meta.append(title, album, specs);
    info.append(meta);
    const controls = node('div', 'ap-controls');
    const wheel = node('div', 'ap-jog');
    wheel.tabIndex = 0;
    wheel.setAttribute('role', 'slider');
    wheel.setAttribute('aria-label', 'Seek');
    wheel.title = 'Spin to seek · outer edge for fine control';
    wheel.dataset.bitsQuiet = '1'; // its spin is a style change every frame; the bits draw the wheel themselves
    const toggle = button('play', 'Play or pause', () => el.fatPlay.click());
    const hint = node('output', 'ap-time');
    const hub = node('div', 'ap-hub');
    hub.append(wheel, toggle, hint);
    controls.append(
      button('prev', 'Previous', () => el.fatPrev.click()),
      hub,
      button('next', 'Next', () => el.fatNext.click())
    );
    main.append(info, controls);
    const field = Apparition.scene(c, host, wheel, el.progress);
    const deck = transport(c, field, wheel, el.progress, hint, listen);
    // the interface is drawn in bits: the DOM keeps hit testing, focus and screen readers, its text goes transparent
    for (const b of [toggle, ...controls.querySelectorAll(':scope > .ap-button')]) b.dataset.bits = 'ring';
    let waves = { sig: '', list: [] };
    // every part of the page that is drawn in bits: the player, the browser and queue, and the overlays (terminal,
    // request form, track pages, help, themes)
    const ROOTS = '#header, #transmitter, .ap-browser, .ap-drawer, #terminal, #make, #page, #help, #themes';
    const shown = (n) => {
      if (n.hidden) return false;
      const st = getComputedStyle(n);
      return st.display !== 'none' && st.visibility !== 'hidden' && parseFloat(st.opacity) > 0.05;
    };
    const ui = Apparition.bitsUI({
      scene: field,
      roots: () => Array.from(document.querySelectorAll(ROOTS)).filter(shown),
      watch: () => Array.from(document.querySelectorAll(ROOTS)),
      overlay: '#terminal, #make, #page, #help, #themes',
      extra: (h) => {
        if (!document.body.classList.contains('ap-bits')) return [];
        const out = [];
        // marks drawn by pseudo-elements, which the walker cannot see: the on-air dot and the theme menu's chevron
        const chip = el.chip.getBoundingClientRect();
        if (chip.width && getComputedStyle(el.chip).display !== 'none') {
          const cx = chip.left + 3.5,
            cy = chip.top + chip.height / 2 - 1;
          const dot = [];
          for (const [dx, dy] of [[0, 0], [-1.5, 0], [1.5, 0], [0, -1.5], [0, 1.5], [-1, -1], [1, -1], [-1, 1], [1, 1]]) dot.push(...h.snapTo(cx + dx * 1.4, cy + dy * 1.4, 2));
          out.push({ key: 'chip|' + Math.round(cx) + ',' + Math.round(cy), pts: Float32Array.from(dot), rgb: [0.62, 1, 0.88, 1], ver: 0, size: 2.2 / h.dpr });
        }
        const tb = el.themeBtn?.getBoundingClientRect();
        if (tb?.width) {
          const x = tb.right - 19,
            y = tb.top + tb.height / 2 - 1;
          out.push({ key: 'chev|' + Math.round(x) + ',' + Math.round(y) + '|' + h.pitch, pts: h.along([[x - 3.5, y - 1.8], [x, y + 1.7], [x + 3.5, y - 1.8]], h.step * 0.7, false), rgb: [0.95, 0.96, 1, 0.9], ver: 0, size: h.size });
        }
        // the frame round the build: four corner marks round the object on the stage, re-formed with every new object
        const box = field.objectBox();
        if (box && !field.holding() && !document.body.classList.contains('ap-browsing')) {
          const pad = innerWidth < 700 ? 10 : 18,
            x0 = Math.max(6, box[0] - pad),
            y0 = box[1] - pad,
            x1 = Math.min(innerWidth - 6, box[2] + pad),
            y1 = box[3] + pad;
          const len = Math.min(30, Math.max(12, (x1 - x0) * 0.12));
          const pts = [];
          for (const c3 of [
            [[x0, y0 + len], [x0, y0], [x0 + len, y0]],
            [[x1 - len, y0], [x1, y0], [x1, y0 + len]],
            [[x1, y1 - len], [x1, y1], [x1 - len, y1]],
            [[x0 + len, y1], [x0, y1], [x0, y1 - len]]
          ])
            pts.push(...h.along(c3, h.step * 1.6, false));
          out.push({ key: 'frame|' + [x0, y0, x1, y1].map(Math.round) + '|' + h.pitch, pts: Float32Array.from(pts), rgb: [0.62, 1, 0.88, 0.5], ver: 0, size: h.size });
        }
        if (document.body.classList.contains('ap-browsing')) return out;
        const b = deck.bars(),
          r = b.canvas.getBoundingClientRect(),
          j = wheel.getBoundingClientRect();
        if (r.width && b.profile) {
          // the tracker is a field of dots, at rest too: each column a stack of separate dots (they read as a bar, and up
          // close as dots). The played part fills in on the music: it reaches the playhead's place at the last hit (a kick
          // or snare; on a beatless song a melody note), so columns fill in bursts on the beat, each one deposited from the
          // swarm. The playhead is a bright cluster of dots.
          const stepX = r.width < 550 ? 3 : 4,
            headX = r.width * (b.pos / (b.duration || 1)),
            hit = b.duration ? Math.min(b.pos, field.lastHit(b.pos)) : b.pos,
            fillX = r.width * (hit / (b.duration || 1)),
            col = Math.floor(fillX / stepX),
            gap = Math.max(h.step * 1.5, 2.25);
          const sig = [r.left | 0, r.top | 0, r.width | 0, r.height | 0, b.version, col, h.pitch].join();
          if (sig !== waves.sig) {
            const list = [];
            for (let x = 0; x < r.width; x += stepX) {
              const level = b.profile[Math.floor((x * b.bars) / r.width)];
              const size = Math.max(2, r.height * level * 0.89),
                played = x <= fillX,
                px = h.snap(r.left + x + 1, 0)[0],
                pts = [];
              for (let y = r.top + (r.height - size) / 2; y <= r.top + (r.height + size) / 2 + 0.01; y += gap) pts.push(px, h.snap(0, y)[1]);
              list.push({ key: 'w|' + x / stepX + '|' + Math.round(size) + '|' + +played + '|' + h.pitch, pts: Float32Array.from(pts), rgb: played ? [0.62, 1, 0.88, 0.95] : [0.47, 0.5, 0.56, 0.8], ver: 0, size: h.size * 0.85, spray: played });
            }
            waves = { sig, list };
          }
          out.push(...waves.list);
          // the playhead: a bright cluster (a small disc of dots) on a sparse line, handed along the bar
          const hx = h.snap(r.left + headX, 0)[0],
            cy = r.top + r.height / 2,
            pts = [];
          for (let y = r.top; y <= r.bottom; y += gap) pts.push(hx, h.snap(0, y)[1]);
          for (let dy = -3; dy <= 3; dy += 1.5) for (let dx = -3; dx <= 3; dx += 1.5) if (dx * dx + dy * dy <= 10) pts.push(...h.snapTo(hx + dx, cy + dy, 2));
          out.push({ key: 'head', pts: Float32Array.from(pts), rgb: [0.94, 1, 0.98, 1], ver: Math.round(hx * h.dpr), size: h.size * 1.1 });
        }
        if (j.width) {
          const cx = j.x + j.width / 2,
            cy = j.y + j.height / 2,
            rr = j.width / 2;
          out.push({ key: 'jog|' + [cx, cy, rr].map(Math.round) + '|' + h.pitch, pts: h.ring(cx, cy, rr - 1), rgb: [0.5, 0.56, 0.62, 0.9], ver: 0, size: h.size });
          const ticks = [];
          for (let a = 0; a < 72; a++) {
            const th = (a * Math.PI) / 36,
              q = h.snap(cx + (rr - 6) * Math.cos(th), cy + (rr - 6) * Math.sin(th));
            ticks.push(q[0], q[1]);
          }
          out.push({ key: 'jogt|' + [cx, cy, rr].map(Math.round) + '|' + h.pitch, pts: Float32Array.from(ticks), rgb: [0.4, 0.44, 0.5, 0.8], ver: 0, size: h.size });
          const frac = b.duration ? b.pos / b.duration : 0,
            arc = [],
            dθ = (h.step * 1.4) / (rr - 12);
          const seen = new Set();
          for (let a = 0; a * dθ < frac * Math.PI * 2; a++) {
            const th = -Math.PI / 2 + a * dθ,
              q = h.snap(cx + (rr - 12) * Math.cos(th), cy + (rr - 12) * Math.sin(th)),
              id = q.join();
            if (!seen.has(id)) (seen.add(id), arc.push(q[0], q[1]));
          }
          out.push({ key: 'arc|' + [cx, cy, rr].map(Math.round) + '|' + h.pitch, pts: Float32Array.from(arc), rgb: [0.62, 1, 0.88, 1], ver: arc.length, size: h.size });
        }
        return out;
      }
    });
    field.attach(ui);
    ui.disable(); // bitsMode turns it on when the scene has a GPU (and off for the car view)
    let bitsOn = false;
    // everything is bits whenever the scene has a GPU, overlays included; only the car view keeps its own plain layout
    const bitsMode = () => {
      const want = field.state.ui && document.documentElement.dataset.view !== 'car';
      if (want === bitsOn) return;
      bitsOn = want;
      body.classList.toggle('ap-bits', want);
      want ? ui.enable() : ui.disable();
    };
    const library = Apparition.library({ c, field, mount, listen, button, cover, node, icon, deck });
    const actions = node('div', 'ap-actions');
    actions.append(
      button('like', 'Find songs like this', () => library.similar(), 'Similar'),
      library.queueButton
    );
    main.append(actions);
    el.vol.querySelector('.vol-rail').setAttribute('aria-orientation', 'vertical');
    const body = document.body;
    const consolePanel = (on) => {
      body.classList.toggle('ap-console', on);
      if (on) library.drawer(false);
      else document.activeElement?.blur();
    };
    const term = button('console', 'Terminal and requests', () => {
      const on = !body.classList.contains('ap-console');
      consolePanel(on);
      if (on) c.T.focus('');
    });
    // A switch made by typing in the previous theme can leave a clipped
    // prompt focused. Give shortcuts back to the player on arrival.
    if (document.activeElement === el.cmd || document.activeElement === el.makeWords) document.activeElement.blur();
    listen(el.cmd, 'focus', () => consolePanel(true));
    listen(el.makeWords, 'focus', () => consolePanel(true));
    listen(
      el.cmd,
      'keydown',
      (ev) => {
        if (ev.key === 'Escape' && !el.cmd.value) consolePanel(false);
      },
      { capture: true }
    );
    const closeConsole = mount(
      el.terminal,
      button('close', 'Close terminal', () => consolePanel(false))
    );
    closeConsole.classList.add('ap-dismiss');
    let immersive = false,
      timer;
    function wake() {
      if (!immersive && !field.state.hidden) return;
      clearTimeout(timer);
      body.classList.remove('ap-vanish');
      field.state.hidden = false;
      if (immersive) timer = setTimeout(hide, 2300);
    }
    function hide() {
      if (
        !immersive ||
        field.state.gallery ||
        field.state.jog ||
        !el.themes.hidden ||
        !el.help.hidden ||
        body.classList.contains('ap-console')
      )
        return;
      body.classList.add('ap-vanish');
      field.state.hidden = true;
    }
    function fullscreen() {
      immersive = !immersive;
      if (immersive) {
        library.close();
        consolePanel(false);
        document.documentElement.requestFullscreen?.().catch(() => {});
        hide();
      } else {
        if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
        wake();
      }
    }
    listen(document, 'fullscreenchange', () => {
      if (!document.fullscreenElement) {
        immersive = false;
        wake();
      }
    });
    listen(document, 'pointermove', wake);
    listen(document, 'pointerdown', wake);
    listen(
      document,
      'keydown',
      (ev) => {
        if (immersive) wake();
        if (ev.target.closest('.ap-button,.ap-tile,.ap-play') && ev.key === 'Enter') ev.stopPropagation();
        if (ev.target.closest('.ap-browser, .ap-drawer, .ap-transport, .ap-nav, .ap-tools') && ev.key === 'Tab')
          ev.stopPropagation();
        if (ev.target === el.cmd || ev.target === el.makeWords || ev.target.tagName === 'INPUT') return;
        if (ev.key === 'N' || ev.key === 'P') {
          if (!ev.ctrlKey && !ev.metaKey && !ev.altKey && c.S.onAir) (ev.key === 'N' ? el.fatNext : el.fatPrev).click();
        }
        if (ev.target.tagName === 'SELECT') ev.stopPropagation();
      },
      { capture: true }
    );
    tools.append(term, button('full', 'Full screen', fullscreen));
    listen(wheel, 'keydown', (ev) => {
      if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(ev.key)) return;
      ev.stopPropagation();
      ev.preventDefault();
      const dir = /Right|Up/.test(ev.key) ? 1 : -1;
      if (c.deck.duration) c.seek((c.deck.currentTime + dir * (ev.shiftKey ? 0.1 : 2)) / c.deck.duration);
    });
    let swipe;
    listen(host, 'pointerdown', (ev) => {
      swipe = [ev.clientX, ev.clientY];
    });
    listen(host, 'pointerup', (ev) => {
      if (!swipe) return;
      const dx = ev.clientX - swipe[0],
        dy = ev.clientY - swipe[1];
      if (Math.abs(dx) > 55 && Math.abs(dy) < 45) (dx < 0 ? el.fatNext : el.fatPrev).click();
      if (dy < -65 && Math.abs(dx) < 45) library.open();
      swipe = null;
    });
    const sync = () => {
      const on = /ON AIR/.test(el.chip.textContent);
      toggle.innerHTML = icon(on ? 'pause' : 'play');
      toggle.setAttribute('aria-label', on ? 'Pause' : 'Play');
    };
    const watch = new MutationObserver(sync);
    watch.observe(el.chip, { childList: true, subtree: true, characterData: true });
    sync();
    el.licence.textContent = theme.strings.licence;
    let sampled, artSource;
    function scheme() {
      if (sampled) field.palette(document.documentElement.dataset.phosphor === 'amber' ? [32, 6] : sampled);
    }
    function playing(slug) {
      const t = c.S.bySlug[slug],
        a = c.albumOf(t);
      title.textContent = t.title || slug;
      album.textContent = a?.title || t.project || 'Track';
      specs.textContent = [t.bpm && t.bpm + ' BPM', t.key, t.voice ? 'Vocal' : innerWidth < 700 ? 'Inst.' : 'Instrumental']
        .filter(Boolean)
        .join('  ·  ');
      info.querySelector('.ap-cover')?.remove();
      const image = cover(c, a);
      info.prepend(image);
      field.track(t);
      sampled = field.inspect().palette;
      artSource = 'seed';
      if (image.tagName === 'IMG') image.onload = () => {
        if (controller.signal.aborted || c.current() !== slug) return;
        try {
          sampled = sample(image, hash(slug));
          artSource = 'cover';
        } catch {
          /* local files can taint a sampling canvas */
        }
        scheme();
      };
      scheme();
      deck.load(t);
      library.playing();
    }
    return {
      c,
      field,
      ui,
      bitsMode,
      library,
      deck,
      playing,
      scheme,
      fullscreen,
      source: () => artSource,
      escape() {
        if (body.classList.contains('ap-console')) consolePanel(false);
        else if (immersive) fullscreen();
        else library.escape();
      },
      dispose() {
        controller.abort();
        watch.disconnect();
        clearTimeout(timer);
        if (immersive && document.fullscreenElement) document.exitFullscreen().catch(() => {});
        ui.dispose();
        field.release();
        deck.dispose();
        library.dispose();
        inserts.forEach((n) => n.remove());
        el.vol.querySelector('.vol-rail').removeAttribute('aria-orientation');
        body.classList.remove('ap-vanish', 'ap-console', 'ap-browsing', 'ap-queued', 'ap-bits', 'ap-scrolling');
        el.dial.textContent = '';
        el.tower.textContent = '';
        el.stationName.textContent = el.stationName2.textContent = 'NOBODY FM';
      }
    };
  }

  const theme = {
    name: 'apparition',
    blurb: 'A sculpture in every signal. Spin the wheel, trace a set through tempo and key.',
    swatch: ['#030407', '#a1ffe2', '#ad93ff'],
    strings: {
      boot(n, v) {
        return [
          ['NOBODY FM   /   88.8', ''],
          ['receiver    ', 'awake'],
          ['light       ', 'one point'],
          ['carrier     ', 'locked'],
          ['spectrum    ', '64 bands'],
          ['catalogue   ', n + ' tracks · ' + v + ' voices'],
          ['room        ', 'dark'],
          ['signal      ', 'waiting for you', 'amber']
        ];
      },
      wait: (phone) => (phone ? 'Tap to tune in' : 'Press any key or click to tune in'),
      tagline: 'the transmitter nobody can find.',
      licence:
        'nobody fm. every track generated locally from a text prompt. no samples, no reference audio, no third-party rights claimed.',
      switched: 'theme: apparition. one point, then the whole song.',
      idle: 'the signal is sleeping.'
    },
    interface: () => ({ kind: 'apparition', visualizer: false, keys: ['f', 'l', 'ArrowUp', 'ArrowDown'] }),
    keys(ev) {
      if (ev.key === 'ArrowUp' || ev.key === 'ArrowDown')
        NOBODY.st.setVol(Math.min(10, Math.max(0, NOBODY.synth.volume + (ev.key === 'ArrowUp' ? 1 : -1))));
      else if (ev.key.toLowerCase() === 'f') app.fullscreen();
      else app.library.open();
      return true;
    },
    help: () => [
      ['l / esc', 'browse / back'],
      ['/', 'search the catalogue'],
      ['f', 'full screen'],
      ['up / down', 'volume']
    ],
    search() {
      app.library.search();
    },
    // for the checks in site/tools and the handoff harnesses: the live scene and interface
    debug: () => app && { field: app.field, ui: app.ui },
    escape() {
      app.escape();
    },
    init(c) {
      app = init(c);
    },
    dispose() {
      app.dispose();
      app = null;
    },
    resize() {
      app?.field.resize();
      app?.deck.draw();
      app?.library.resize();
    },
    libsReady() {
      app?.field.ready();
    },
    catalogue() {
      app?.library.index();
    },
    playing(slug) {
      app?.playing(slug);
    },
    scheme() {
      app?.scheme();
    },
    queue() {
      app?.library.queue();
    },
    frame(A, S, now) {
      if (app) {
        A.baselineText(A.live);
        app.bitsMode();
        if (app.ui.enabled) app.ui.tick(now);
        app.field.frame(A, S.state === 'playing', now);
      }
    },
    progress(el, bar, t, d) {
      app?.deck.progress(t, d);
    },
    progressHit(el, x) {
      return app.deck.fraction(x);
    },
    dial(el, f) {
      el.textContent = 'Tuning   ' + f.toFixed(1) + ' MHz';
    },
    banner(el) {
      el.textContent = 'Apparition';
    },
    stationName(el) {
      el.innerHTML = icon('signal') + 'NOBODY FM';
    },
    transition(from, to, info) {
      if (to === 'boot' || to === 'off') app.c.glass.classList.toggle('off', to === 'off');
      if (to === 'tuning' && info?.crossfade) app.field.crossfade(info.ms);
      if (to === 'playing' || to === 'home') app.deck.draw();
      if (to === 'page' || to === 'guestbook' || to === 'off') app.library.close();
      return Promise.resolve();
    },
    towerStart(el) {
      el.textContent = '·   ✧   ·';
      return true;
    },
    towerStop() {},
    towerState: () => 'waiting',
    artwork: () => null,
    widget: () => ({ kind: 'jog', host: 'transmitter' }),
    state: () =>
      app && {
        widget: 'jog',
        ...app.field.inspect(),
        bits: app.ui.enabled,
        uiDots: app.ui.count(),
        scan: app.ui.stats(),
        pitch: app.ui.pitch(),
        profile: app.deck.source(),
        color: app.source(),
        ...app.library.state()
      }
  };
  return theme;
})();
