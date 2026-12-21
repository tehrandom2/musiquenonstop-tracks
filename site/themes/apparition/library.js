'use strict'; // the whole file: an undeclared name throws instead of becoming a window global
// The library keeps its own views and scroll positions. The queue always comes
// from the station, including edits by the terminal and changes at a crossfade.
Apparition.library = function ({ c, field, mount, listen, button, cover, node, icon, deck }) {
  const body = document.body;
  const panel = mount(c.el.main, node('section', 'ap-browser band'));
  panel.setAttribute('data-theme-el', '');
  panel.hidden = true;
  const bar = node('div', 'ap-bar'),
    tabs = node('nav', 'ap-tabs');
  const search = node('input', '');
  search.type = 'search';
  search.placeholder = 'Title, lyrics or prompt';
  search.setAttribute('aria-label', 'Search title, lyrics or prompt');
  const box = node('label', 'ap-query');
  box.innerHTML = icon('search');
  box.append(search);
  const filter = button(
    'filter',
    'Filters',
    () => {
      filters.hidden = !filters.hidden;
      resize();
    },
    'Filters'
  );
  const filters = node('div', 'ap-filters');
  filters.hidden = true;
  const summary = node('div', 'ap-summary'),
    content = node('div', 'ap-results');
  const stats = node('span', ''),
    status = node('span', '');
  status.ariaLive = 'polite';
  const order = node('select', '');
  order.ariaLabel = 'Sort tracks';
  const measures = {
    date: 'Release date',
    bpm: 'Tempo',
    duration: 'Duration',
    tempo_bpm: 'Measured tempo',
    lufs: 'Loudness',
    brightness_pct: 'Brightness',
    boominess_pct: 'Bass',
    onsets_per_s: 'Onsets / s',
    peak_dbfs: 'Peak',
    silence_s: 'Silence',
    seam_db: 'Seam',
    lufs_target: 'Target LUFS'
  };
  const metric = (t, k) => (k === 'date' ? Date.parse(t.rendered_at || t.date) || 0 : (t[k] ?? t.numbers?.[k]));
  for (const [key, value] of Object.entries(measures)) order.add(new Option(value, key));
  let desc = true,
    mode = 'Albums',
    all = [],
    albums = [],
    expanded = null,
    inner = null,
    entries = [],
    pins = [],
    matches = [],
    like = null;
  let selected = new Set(),
    plotted = [],
    mapCanvas,
    path = [],
    chosen = null,
    offset = {},
    hoverTimer;
  const direction = button('down', 'Reverse sort', () => {
    desc = !desc;
    direction.innerHTML = icon(desc ? 'down' : 'up');
    render();
  });
  const reset = button('close', 'Reset search and filters', clear, 'Reset');
  const back = button(
    'back',
    'Back to results',
    () => {
      like = null;
      render(true);
    },
    'Back'
  );
  const compare = button('pin', 'Compare pinned albums', () => view('Pinned'));
  const tabButtons = {};
  for (const name of ['Albums', 'Tracks', 'Map']) {
    tabButtons[name] = button(null, name, () => view(name), name);
    tabs.append(tabButtons[name]);
  }
  bar.append(tabs, box, filter, compare, button('close', 'Close browser', close));
  summary.append(back, stats, status, reset, order, direction);
  panel.append(bar, filters, summary, content);
  const drawerEl = mount(c.el.main, node('aside', 'ap-drawer band'));
  drawerEl.setAttribute('data-theme-el', '');
  drawerEl.hidden = true;
  const queueButton = button('queue', 'Queue', () => drawer(drawerEl.hidden), 'Queue');
  const queueList = node('div', 'ap-list');
  const top = node('div', 'ap-bar');
  top.append(
    node('strong', '', 'Queue'),
    button(null, 'Clear my picks', () => c.clear(), 'Clear picks'),
    button('close', 'Close queue', () => drawer(false))
  );
  drawerEl.append(top, queueList);
  const fields = {};
  for (const k of ['Mood', 'Voice', 'Album', 'Project', 'Brightness', 'Bass', 'Duration']) {
    const select = (fields[k] = node('select', ''));
    select.ariaLabel = k;
    select.onchange = () => {
      if (mode === 'Pinned') mode = 'Tracks';
      render();
    };
    filters.append(select);
  }
  function options(k, values) {
    const s = fields[k],
      prev = s.value;
    s.replaceChildren(new Option(k, ''));
    for (const a of values) s.add(new Option(a.title || a, a.slug || a));
    s.value = Array.from(s.options).some((o) => o.value === prev) ? prev : '';
  }
  function index() {
    all = c.tracks();
    albums = c.albums().sort((a, b) => Number(!!b.cover_400) - Number(!!a.cover_400));
    // albums that share a `collection` are one entry; a track with no album is a plain track, never an album
    entries = [];
    const sets = new Map();
    for (const a of albums) {
      if (!a.collection) entries.push(a);
      else if (sets.has(a.collection)) {
        const e = sets.get(a.collection);
        e.albums.push(a);
        e.tracks = e.tracks.concat(a.tracks);
      } else {
        const e = { slug: 'collection:' + a.collection, title: a.collection, group: true, albums: [a], tracks: a.tracks.slice() };
        sets.set(a.collection, e);
        entries.push(e);
      }
    }
    // a collection wears the cover of the first album in it that has one (never the station's placeholder); none: its title on a plain ground
    for (const e of entries) if (e.group) e.art = e.albums.find((x) => x.cover_400 || x.cover_1400) || null;
    const unique = (items) => Array.from(new Set(items.filter(Boolean))).sort();
    options('Mood', unique(all.flatMap((t) => moods(t))));
    options('Voice', ['Vocal', 'Instrumental']);
    options('Album', albums);
    options('Project', unique(all.map((t) => t.project)));
    options('Brightness', ['Brightest half', 'Darker half']);
    options('Bass', ['Heavier half', 'Lighter half']);
    options('Duration', ['Under 2 min', '2–3 min', 'Over 3 min']);
    if (!panel.hidden) render(true);
  }
  function moods(t) {
    return (t.mood || '')
      .toLowerCase()
      .split(/, | and /)
      .map((s) => s.trim());
  }
  function clear() {
    search.value = '';
    like = null;
    Object.values(fields).forEach((s) => (s.selectedIndex = 0));
    path = [];
    render();
  }
  function view(name) {
    save();
    mode = name;
    like = null;
    render(true);
  }
  const albumScroll = new Map();
  function save() {
    offset[like ? 'similar' : mode] = content.scrollTop;
    for (const section of content.querySelectorAll('.ap-expanded')) albumScroll.set(section.dataset.album, section.scrollTop);
  }
  function visible() {
    const query = search.value.toLowerCase().trim(),
      f = {};
    for (const k in fields) f[k] = fields[k].value;
    const median = (k) => {
      const a = all
        .map((t) => metric(t, k))
        .filter(Number.isFinite)
        .sort((a, b) => a - b);
      return a[Math.floor(a.length / 2)];
    };
    const bright = median('brightness_pct'),
      bass = median('boominess_pct');
    return all.filter((t) => {
      if (like) return t.slug !== like.slug;
      return (
        (!query ||
          [t.title, t.prompt, t.lyrics, t.slug, t.model, t.seed, c.albumOf(t)?.title].some((s) =>
            String(s ?? '')
              .toLowerCase()
              .includes(query)
          )) &&
        (!f.Mood || moods(t).includes(f.Mood)) &&
        (!f.Voice || !!t.voice === (f.Voice === 'Vocal')) &&
        (!f.Album || c.albumOf(t)?.slug === f.Album) &&
        (!f.Project || t.project === f.Project) &&
        (!f.Brightness || metric(t, 'brightness_pct') >= bright === (f.Brightness === 'Brightest half')) &&
        (!f.Bass || metric(t, 'boominess_pct') >= bass === (f.Bass === 'Heavier half')) &&
        (!f.Duration || (t.duration < 120 ? 1 : t.duration <= 180 ? 2 : 3) === fields.Duration.selectedIndex)
      );
    });
  }
  function pitch(t) {
    const m = /^([A-G])\s*(#|sharp|♯|b|flat|♭)?/.exec(t.key || '');
    if (!m) return 12;
    const key = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }[m[1]];
    return (key + (!m[2] ? 0 : /#|sharp|♯/.test(m[2]) ? 1 : -1) + 12) % 12;
  }
  function distance(t) {
    const key = like.key && t.key ? Math.abs(pitch(like) - pitch(t)) : 3;
    let d = Math.abs(t.bpm - like.bpm) / 16 + Math.min(key, 12 - key) * 0.18 + Number(t.voice !== like.voice);
    for (const [k, span] of [
      ['brightness_pct', 5],
      ['boominess_pct', 14],
      ['lufs', 5],
      ['onsets_per_s', 3]
    ]) {
      d += Math.abs((metric(t, k) || 0) - (metric(like, k) || 0)) / span;
    }
    if (t.lineage?.parent === like.slug || like.lineage?.parent === t.slug) d -= 2;
    if (t.model === like.model) d -= 0.15;
    if (t.mood && moods(t).some((x) => moods(like).includes(x))) d -= 0.6;
    return d;
  }
  function render(restore = false) {
    if (panel.hidden) return;
    if (hoverTimer) clearTimeout(hoverTimer);
    field.hover(null);
    content.replaceChildren();
    mapCanvas = null;
    matches = visible();
    const current = like ? 'similar' : mode;
    for (const k in tabButtons) tabButtons[k].ariaPressed = String(k === current);
    compare.hidden = !pins.length;
    compare.innerHTML = icon('pin') + pins.length;
    compare.ariaPressed = String(mode === 'Pinned');
    const active = Object.values(fields).some((s) => s.value);
    filter.ariaPressed = String(active || !filters.hidden);
    reset.hidden = !active && !search.value;
    back.hidden = !like;
    order.hidden = direction.hidden = mode !== 'Tracks' || !!like;
    status.textContent = '';
    stats.textContent = like ? 'Like ' + (like.title || like.slug) : matches.length + ' tracks';
    if (!like && (mode === 'Albums' || mode === 'Pinned')) {
      const slugs = new Set(matches.map((t) => t.slug));
      const groups = (mode === 'Pinned' ? albums : entries).filter(
        (a) => a.tracks.some((s) => slugs.has(s)) && (mode !== 'Pinned' || pins.includes(a.slug))
      );
      const total = groups.reduce((n, a) => n + a.tracks.filter((s) => slugs.has(s)).length, 0);
      stats.textContent = groups.length + ' ' + (mode === 'Pinned' ? 'pinned' : 'albums') + ' · ' + total + ' tracks';
      const grid = node('div', mode === 'Pinned' ? 'ap-pinned' : 'ap-grid');
      content.append(grid);
      const record = (a, parent, level) => {
        const songs = a.tracks.filter((s) => slugs.has(s));
        const open = level ? inner === a.slug : expanded === a.slug;
        const wrap = node('article', 'ap-record');
        const tile = button(null, a.title || a.slug, () => {
          if (!level && mode === 'Pinned') {
            expanded = a.slug;
            inner = null;
            view('Albums');
            return;
          }
          if (level) inner = inner === a.slug ? null : a.slug;
          else {
            expanded = expanded === a.slug ? null : a.slug;
            inner = null;
          }
          save();
          render(true);
          if (level ? inner : expanded) Array.from(content.querySelectorAll('.ap-expanded')).pop()?.scrollIntoView({ block: 'nearest' });
        });
        tile.classList.add('ap-tile');
        const count = a.group ? a.albums.length + ' albums · ' + songs.length + ' tracks' : songs.length + ' tracks';
        tile.append(cover(c, a.group ? a.art || { title: a.title } : a, a.title || a.slug), node('strong', '', a.title || a.slug), node('small', '', count));
        wrap.append(tile);
        if (!a.group) {
          const pin = button('pin', pins.includes(a.slug) ? 'Unpin album' : 'Pin album', () => {
            if (pins.includes(a.slug)) pins = pins.filter((s) => s !== a.slug);
            else pins = pins.slice(-1).concat(a.slug);
            save();
            if (!pins.length && mode === 'Pinned') mode = 'Albums';
            render(true);
          });
          pin.ariaPressed = String(pins.includes(a.slug));
          wrap.append(pin);
        }
        parent.append(wrap);
        if (open || (mode === 'Pinned' && !level)) {
          const group = node('section', 'ap-expanded');
          group.dataset.album = a.slug;
          const header = node('div', 'ap-bar');
          header.append(node('strong', '', a.title || a.slug));
          if (!a.group) header.append(button('play', 'Play album', () => c.playAlbum(a.slug), 'Play album'));
          if (mode !== 'Pinned') header.append(button('close', a.group ? 'Collapse collection' : 'Collapse album', () => tile.click()));
          group.append(header);
          if (a.group) {
            const sub = node('div', 'ap-grid');
            group.append(sub);
            a.albums.filter((x) => x.tracks.some((s) => slugs.has(s))).forEach((x) => record(x, sub, 1));
          } else {
            const within = a.collection ? { collection: a.collection } : { album: a.slug };
            songs.forEach((s) => group.append(row(c.S.bySlug[s], true, false, within)));
          }
          if (mode === 'Pinned') wrap.append(group);
          else parent.append(group);
        }
      };
      groups.forEach((a) => record(a, grid, 0));
      const loose = mode === 'Albums' ? matches.filter((t) => !c.albumOf(t)) : [];
      if (loose.length) {
        content.append(node('h3', 'ap-heading', 'Tracks'));
        loose.forEach((t) => content.append(row(t)));
      }
    } else if (!like && mode === 'Map') {
      const keys = node('div', 'ap-legend');
      keys.innerHTML = '<span>● Minor</span><span>◆ Major</span><span>○ Unknown</span>';
      keys.append(node('span', '', 'Tap to play · drag to queue'));
      const read = node('div', 'ap-probe');
      mapCanvas = node('canvas', 'ap-map');
      mapCanvas.tabIndex = 0;
      mapCanvas.dataset.bits = 'canvas'; // the bits read the map from this canvas
      mapCanvas.ariaLabel = 'Tempo by key. Arrows to select, Enter plays, Q queues.';
      content.append(keys, mapCanvas, read);
      bindMap(read);
      plot();
    } else {
      const k = order.value;
      matches.sort((a, b) =>
        like ? distance(a) - distance(b) : (desc ? -1 : 1) * ((metric(a, k) ?? -Infinity) - (metric(b, k) ?? -Infinity))
      );
      if (like) matches = matches.slice(0, 30);
      matches.forEach((t) => content.append(row(t)));
    }
    if (!matches.length) content.append(node('p', 'ap-empty', 'No tracks match. Try a different search or reset the filters.'));
    content.scrollTop = restore ? offset[current] || 0 : 0;
    if (field.state.gallery && mode === 'Albums' && !like) destinations();
    if (restore)
      for (const section of content.querySelectorAll('.ap-expanded'))
        section.scrollTop = albumScroll.get(section.dataset.album) || 0;
  }
  function row(t, compact = false, handle = false, within = null) {
    const r = node('div', 'ap-song' + (compact ? ' ap-compact' : ''));
    const s = t.slug,
      a = c.albumOf(t);
    r.dataset.song = s;
    if (handle) {
      const grip = button('drag', 'Drag to reorder', null);
      grip.classList.add('ap-grip');
      grip.onpointerdown = (ev) => {
        queueList.setPointerCapture(ev.pointerId);
        r.classList.add('moving');
        queueList.onpointermove = (e) => {
          const dest = document.elementFromPoint(e.clientX, e.clientY)?.closest('.ap-song');
          if (!dest || !queueList.contains(dest) || dest === r) return;
          const rect = dest.getBoundingClientRect();
          if (e.clientY < rect.y + rect.height / 2) dest.before(r);
          else dest.after(r);
        };
        queueList.onlostpointercapture = () => {
          queueList.onpointermove = null;
          r.classList.remove('moving');
          const rows = Array.from(queueList.querySelectorAll('.ap-song'));
          c.move(s, rows.indexOf(r));
        };
      };
      grip.onkeydown = (ev) => {
        if (!['ArrowUp', 'ArrowDown'].includes(ev.key)) return;
        ev.stopPropagation();
        ev.preventDefault();
        c.move(s, c.mine().indexOf(s) + (ev.key === 'ArrowUp' ? -1 : 1));
        Array.from(queueList.children)
          .find((el) => el.dataset.song === s)
          ?.firstChild.focus();
      };
      r.append(grip);
    }
    const play = button(null, 'Play ' + (t.title || s), () => (within?.collection ? c.playFromCollection(within.collection, s) : within?.album ? c.playFromAlbum(within.album, s) : c.play(s)));
    play.classList.add('ap-play');
    const label = node('div', '');
    const number = t.segments?.track_no ?? (a ? a.tracks.indexOf(s) + 1 : null);
    let detail = a?.title || t.project || 'Track';
    if (compact) detail = [!handle && number ? '#' + number : null, t.bpm + ' BPM', t.key].filter(Boolean).join(' · ');
    else {
      if (innerWidth <= 700) detail = [t.bpm + ' BPM', t.key, detail].filter(Boolean).join(' · ');
      const q = search.value.toLowerCase().trim();
      for (const name of ['lyrics', 'prompt']) {
        const text = t[name] || '',
          i = text.toLowerCase().indexOf(q);
        if (q && i >= 0) {
          detail = name + ' · ' + (i > 18 ? '…' : '') + text.slice(Math.max(0, i - 18), i + 75).replace(/\s+/g, ' ');
          break;
        }
      }
    }
    label.append(node('strong', '', t.title || s), node('small', '', detail));
    play.append(cover(c, a), label);
    r.append(play);
    if (!compact) {
      const k = order.value;
      const value = k === 'date' ? t.date : k === 'duration' || k === 'bpm' ? null : measures[k] + ' ' + (metric(t, k) ?? '—');
      r.append(node('span', 'ap-measure', value), node('span', 'ap-key', t.key || '—'), node('span', 'ap-bpm', t.bpm + ' BPM'));
    }
    r.append(node('time', '', c.fmt(t.duration)));
    const add = button(handle ? 'close' : 'add', handle ? 'Remove from queue' : 'Add to queue', () => {
      if (handle || selected.has(s)) c.remove(s);
      else c.add(s);
    });
    add.classList.add('ap-add');
    r.append(add);
    mark(r);
    return r;
  }
  function mark(r) {
    const slug = r.dataset.song;
    r.classList.toggle('current', slug === c.current());
    const add = r.querySelector('.ap-add');
    if (r.querySelector('.ap-grip')) return;
    const picked = selected.has(slug);
    add.innerHTML = icon(picked ? 'check' : 'add');
    add.ariaLabel = add.title = picked ? 'Remove from queue' : 'Add to queue';
    add.disabled = slug === c.current();
  }
  function queue() {
    selected = new Set(c.mine());
    if (selected.size) queueButton.dataset.count = selected.size;
    else delete queueButton.dataset.count;
    queueButton.querySelector('span').textContent = 'Queue' + (selected.size ? ' · ' + selected.size : '');
    panel.querySelectorAll('[data-song]').forEach(mark);
    if (drawerEl.hidden) return;
    const y = queueList.scrollTop;
    queueList.replaceChildren();
    const mode = c.mode(),
      modeLine = node('p', 'ap-mode', 'Up next: ' + mode.label);
    // Inside an album or a collection, one tap goes back to the random radio.
    if (mode.mode !== 'radio') modeLine.append(' ', button(null, 'Back to radio', () => c.radio(), 'Back to radio'));
    queueList.append(modeLine);
    if (!selected.size) queueList.append(node('p', 'ap-empty', 'Add tracks with + or drag through the map.'));
    let rotation = false;
    for (const s of c.queueList().slice(0, selected.size + 12)) {
      const inRotation = !selected.has(s);
      if (rotation !== inRotation) {
        rotation = inRotation;
        queueList.append(node('h3', '', rotation ? 'After your picks' : 'Your picks'));
      }
      if (c.S.bySlug[s]) queueList.append(row(c.S.bySlug[s], true, true));
    }
    queueList.scrollTop = y;
  }
  function drawer(on) {
    drawerEl.hidden = !on;
    body.classList.toggle('ap-queued', on);
    if (on) queue();
  }
  function plot(reposition = true) {
    if (!mapCanvas || panel.hidden) return;
    const w = mapCanvas.clientWidth,
      h = mapCanvas.clientHeight;
    if (!w || !h) return;
    const dpr = devicePixelRatio;
    mapCanvas.width = w * dpr;
    mapCanvas.height = h * dpr;
    const g = mapCanvas.getContext('2d');
    g.scale(dpr, dpr);
    mapCanvas.dataset.v = (+mapCanvas.dataset.v || 0) + 1; // a redraw: the bits read the map again
    const labels = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B', '?'];
    const min = Math.floor(Math.min(...all.map((t) => t.bpm), 60) / 10) * 10;
    const max = Math.ceil(Math.max(...all.map((t) => t.bpm), 180) / 10) * 10;
    const x = (b) => 42 + ((w - 64) * (b - min)) / (max - min),
      y = (k) => 20 + ((h - 64) * k) / 12;
    g.strokeStyle = '#222933';
    g.fillStyle = '#b3becb';
    g.font = '12px JetBrains, monospace';
    for (let i = 0; i < 13; i++) {
      g.fillText(labels[i], 4, y(i) + 4);
      g.beginPath();
      g.moveTo(32, y(i));
      g.lineTo(w, y(i));
      g.stroke();
    }
    g.textAlign = 'center';
    for (let i = min; i <= max; i += w < 600 ? 30 : 10) {
      g.fillText(i, x(i), h - 17);
      g.beginPath();
      g.moveTo(x(i), 0);
      g.lineTo(x(i), h - 32);
      g.stroke();
    }
    g.fillText('BPM', w - 17, h - 1);
    // Fan exact ties out in deterministic rings within each key lane. The readout
    // always uses the recorded BPM, including on densely packed phone screens.
    const gap = w < 600 ? 5 : 10;
    if (reposition) {
      plotted = [];
      for (const t of matches) {
        const px = x(t.bpm),
          py = y(pitch(t));
        let dx = 0,
          dy = 0;
        for (let k = 1; k < 240; k++) {
          if (
            Math.abs(dy) < (h - 64) / 25 &&
            px + dx > 30 &&
            px + dx < w - 4 &&
            !plotted.some((p) => (p.x - px - dx) ** 2 + (p.y - py - dy) ** 2 < gap * gap)
          )
            break;
          dx = gap * Math.sqrt(k) * Math.cos(k * 2.4) * 0.78;
          dy = gap * Math.sqrt(k) * Math.sin(k * 2.4) * 0.71;
        }
        plotted.push({ x: px + dx, y: py + dy, t });
      }
    }
    g.lineWidth = 2;
    g.strokeStyle = '#f5fdff';
    g.beginPath();
    for (const slug of path) {
      const p = plotted.find((a) => a.t.slug === slug);
      if (p) g.lineTo(p.x, p.y);
    }
    g.stroke();
    for (const { t, x, y } of plotted) {
      const major = t.key?.includes('major'),
        active = path.includes(t.slug) || t.slug === chosen || t.slug === c.current();
      g.fillStyle = active ? '#fff' : major ? '#c0a4ff' : '#67ebcb';
      g.save();
      g.translate(x, y);
      const r = active ? 6 : gap * 0.38;
      if (major) {
        g.rotate(0.785);
        g.fillRect(-r, -r, 2 * r, 2 * r);
      } else {
        g.beginPath();
        g.arc(0, 0, r, 0, Math.PI * 2);
        if (t.key) g.fill();
        else g.stroke();
      }
      if (active) {
        g.beginPath();
        g.arc(0, 0, 9, 0, Math.PI * 2);
        g.stroke();
      }
      g.restore();
    }
  }
  function bindMap(read) {
    const cv = mapCanvas;
    let origin,
      dragging = false;
    const nearest = (ev) => {
      const b = cv.getBoundingClientRect();
      let best = null,
        d = Infinity;
      for (const p of plotted) {
        const dist = (p.x + b.left - ev.clientX) ** 2 + (p.y + b.top - ev.clientY) ** 2;
        if (dist < d) {
          best = p;
          d = dist;
        }
      }
      return best;
    };
    function probe(p) {
      if (!p) return;
      const t = p.t;
      chosen = t.slug;
      read.textContent = [t.title || t.slug, t.bpm + ' BPM', t.key || 'No key listed'].join(' · ');
    }
    cv.onpointerdown = (ev) => {
      const p = nearest(ev);
      if (!p) return;
      cv.setPointerCapture(ev.pointerId);
      origin = { x: ev.clientX, y: ev.clientY, p };
      path = [];
      dragging = false;
      probe(p);
      plot(false);
    };
    cv.onpointermove = (ev) => {
      const p = nearest(ev);
      if (!p) return;
      probe(p);
      if (!origin) return;
      if (!dragging && Math.hypot(ev.clientX - origin.x, ev.clientY - origin.y) > 7) {
        dragging = true;
        if (origin.p.t.slug !== c.current()) path.push(origin.p.t.slug);
      }
      if (dragging && p.t.slug !== c.current() && !path.includes(p.t.slug)) {
        path.push(p.t.slug);
        status.textContent = path.length + ' selected';
        plot(false);
      }
    };
    cv.onpointerup = () => {
      if (!origin) return;
      if (!dragging) c.play(origin.p.t.slug);
      else {
        c.addMany(path);
        status.textContent = path.length + ' queued';
      }
      origin = null;
      plot(false);
    };
    cv.onpointercancel = () => {
      origin = null;
      path = [];
      plot(false);
    };
    cv.onkeydown = (ev) => {
      if (!plotted.length || !['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'q', 'Enter'].includes(ev.key)) return;
      ev.preventDefault();
      ev.stopPropagation();
      const i = Math.max(
        0,
        plotted.findIndex((p) => p.t.slug === chosen)
      );
      if (ev.key === 'Enter') c.play(plotted[i].t.slug);
      else if (ev.key === 'q') c.add(plotted[i].t.slug);
      else probe(plotted[(i + (/Right|Down/.test(ev.key) ? 1 : -1) + plotted.length) % plotted.length]);
      plot(false);
    };
  }
  function destinations() {
    field.destinations(content.querySelectorAll('.ap-tile img'));
  }
  let afterLoad;
  listen(
    content,
    'load',
    () => {
      if (!panel.hidden && mode === 'Albums' && !like) {
        cancelAnimationFrame(afterLoad);
        afterLoad = requestAnimationFrame(() => {
          if (!panel.hidden) destinations();
        });
      }
    },
    { capture: true }
  );
  listen(content, 'pointerover', (ev) => {
    const tile = ev.target.closest('.ap-tile');
    if (!tile) return;
    const img = tile.querySelector('img');
    field.hover(Array.from(content.querySelectorAll('.ap-tile img')).indexOf(img), img.getBoundingClientRect());
  });
  listen(content, 'pointerout', () => field.hover(null));
  listen(content, 'scroll', () => {
    clearTimeout(hoverTimer);
    hoverTimer = setTimeout(() => {
      if (!panel.hidden && mode === 'Albums') destinations();
    }, 100);
  });
  order.onchange = () => render();
  search.oninput = () => {
    if (mode !== 'Map' || like) {
      if (mode !== 'Tracks') save();
      mode = 'Tracks';
    }
    like = null;
    render();
  };
  search.onkeydown = (ev) => {
    if (ev.key === 'Escape') {
      ev.preventDefault();
      search.blur();
      close();
    }
    if (ev.key === 'Enter') {
      if (matches[0]) c.play(matches[0].slug);
      search.blur();
    }
  };
  function open() {
    drawer(false);
    body.classList.remove('ap-console');
    if (!panel.hidden) return;
    panel.hidden = false;
    body.classList.add('ap-browsing');
    field.state.gallery = true;
    render(true);
    if (mode !== 'Albums') destinations();
    deck.draw();
  }
  function close() {
    drawer(false);
    if (panel.hidden) return;
    save();
    destinations();
    panel.hidden = true;
    like = null;
    body.classList.remove('ap-browsing');
    field.state.gallery = false;
    field.hover(null);
    deck.draw();
  }
  function resize() {
    plot();
    if (!panel.hidden) destinations();
  }
  return {
    open,
    close,
    index,
    drawer,
    queueButton,
    queue,
    resize,
    escape() {
      if (!drawerEl.hidden) drawer(false);
      else if (like) back.click();
      else close();
    },
    playing() {
      if (mapCanvas) plot(false);
    },
    search() {
      open();
      search.focus();
      search.select();
    },
    similar() {
      if (!c.current()) return;
      open();
      save();
      like = c.S.bySlug[c.current()];
      render();
    },
    state: () => ({
      view: panel.hidden ? 'player' : like ? 'similar' : mode,
      results: matches.length,
      plotted: mapCanvas ? plotted.length : 0,
      picks: selected.size
    }),
    dispose() {
      clearTimeout(hoverTimer);
      cancelAnimationFrame(afterLoad);
    }
  };
};
