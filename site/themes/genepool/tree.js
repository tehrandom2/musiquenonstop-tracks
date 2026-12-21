// Only explicit parent edges participate in ancestry. Similarity is symmetric
// and never written back to a track, even if two recipes are identical.
Genepool.catalogue = (tracks, albumOf) => {
  const by = new Map(tracks.map((t) => [t.slug, t]));
  const children = new Map(),
    words = new Map();
  const parent = (t) => by.get(t?.lineage?.parent);
  for (const t of tracks) {
    const p = parent(t);
    if (p) {
      if (!children.has(p)) children.set(p, []);
      children.get(p).push(t);
    }
    words.set(t, new Set((t.prompt || '').toLowerCase().match(/[\p{L}]{4,}/gu)));
  }
  function ancestors(t) {
    const list = [],
      seen = new Set([t]);
    for (let p = parent(t); p && !seen.has(p); p = parent(p)) {
      list.push(p);
      seen.add(p);
    }
    return list;
  }
  function lineage(t) {
    const line = ancestors(t),
      seen = new Set([t, ...line]);
    const links = line
      .reverse()
      .map((entry, i) => ({ entry, relation: i === line.length - 1 ? 'Parent' : 'Ancestor', depth: i }));
    function visit(node, level) {
      for (const entry of children.get(node) || []) {
        if (seen.has(entry)) continue;
        seen.add(entry);
        links.push({ entry, relation: level === 1 ? 'Remix' : 'Descendant', depth: level - 1 });
        visit(entry, level + 1);
      }
    }
    visit(t, 1);
    for (const entry of children.get(parent(t)) || []) {
      if (!seen.has(entry)) links.push({ entry, relation: 'Sibling', depth: 0 });
    }
    return links;
  }
  function match(a, b) {
    if (!a || !b) return { score: 0, reason: '' };
    const same = albumOf(a) && albumOf(a) === albumOf(b);
    const x = words.get(a) || new Set(),
      y = words.get(b) || new Set();
    const shared = [...x].filter((w) => y.has(w));
    const key = a.key && a.key === b.key;
    const tempo = a.bpm && b.bpm ? Math.max(0, 1 - Math.abs(a.bpm - b.bpm) / 32) : 0;
    let numbers = 0;
    for (const [k, scale] of [
      ['lufs', 5],
      ['brightness_pct', 3],
      ['boominess_pct', 18],
      ['onsets_per_s', 4]
    ]) {
      const diff = Math.abs(a.numbers?.[k] - b.numbers?.[k]);
      if (Number.isFinite(diff)) numbers += Math.max(0, 1 - diff / scale) / 4;
    }
    const score =
      (same ? 0.24 : 0) +
      (0.34 * 2 * shared.length) / Math.max(1, x.size + y.size) +
      (key ? 0.12 : 0) +
      0.15 * tempo +
      0.15 * numbers;
    const reason = [
      same && 'Album',
      key && a.key,
      tempo > 0.72 && b.bpm + ' BPM',
      shared.length && shared.length + ' prompt words',
      numbers > 0.65 && 'Audio profile'
    ]
      .filter(Boolean)
      .join(' · ');
    return { score, reason };
  }
  return { parent, ancestors, lineage, match };
};
// Inherit each generation's changes, even across releases.
Genepool.ancestry = (c, t) => {
  const line = [t],
    seen = new Set(line);
  for (let p = c.S.bySlug[t.lineage?.parent]; p && !seen.has(p); p = c.S.bySlug[p.lineage?.parent]) {
    line.push(p);
    seen.add(p);
  }
  return line.reverse();
};
Genepool.genome = (c, t) => {
  const line = Genepool.ancestry(c, t);
  // A family tint comes from the opening recording's key, never the album ID.
  const opener = c.albumOf(line[0])?.tracks?.[0];
  const family = c.S.bySlug[opener]?.key;
  const core = NOBODY_VIS.genepool;
  const dna = (entry) => core.genes(entry, Genepool.sound.measurement(entry), family);
  return line.map(dna).reduce(core.mutate);
};
// Follow offspring immediately after their parent, including a child
// released on a different record. Preserve that record's entry as well.
Genepool.families = (tracks, albums, albumOf) => {
  const groups = new Map(),
    children = new Map(),
    by = new Map(tracks.map((t) => [t.slug, t]));
  for (const t of tracks) {
    const p = by.get(t.lineage?.parent);
    if (!p || p === t) continue;
    if (!children.has(p)) children.set(p, []);
    children.get(p).push(t);
  }
  function group(key, list) {
    const seen = new Set(groups.get(key));
    function add(t) {
      if (!t || seen.has(t)) return;
      seen.add(t);
      for (const child of children.get(t) || []) add(child);
    }
    for (const t of list) {
      add(by.get(t.lineage?.parent));
      add(t);
    }
    if (seen.size) groups.set(key, [...seen]);
  }
  for (const a of albums)
    group(
      a.collection || a,
      a.tracks.map((slug) => by.get(slug))
    );
  for (const t of tracks) if (!albumOf(t) && !by.has(t.lineage?.parent)) group(t, [t]);
  const placed = new Set([...groups.values()].flat());
  for (const t of tracks) if (!placed.has(t)) group(t, [t]);
  return groups;
};

Genepool.menagerie = ({ c, body, head, node, btn, art, listen, close }) => {
  const core = NOBODY_VIS.genepool;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const field = node('div', 'gp-field'),
    net = node('canvas', 'gp-net'),
    caption = node('div', 'gp-caption');
  const status = node('span', 'gp-status');
  status.setAttribute('aria-live', 'polite');
  let families = [],
    overview = true,
    index = 0,
    pageIndex = 0,
    visible = [],
    target,
    start,
    wheel = 0,
    last = 0;
  function pages() {
    const group = families[index],
      limit = size(),
      list = [];
    let batch = [];
    // Keep the measured founder on the same page as a remix, including
    // second-generation edits. Never fetch extra records off screen.
    for (const t of group) {
      const line = Genepool.ancestry(c, t);
      const family = line.length > limit ? [line[0], ...line.slice(1 - limit)] : line;
      if (batch.length + family.filter((p) => !batch.includes(p)).length > limit) {
        list.push(batch);
        batch = [];
      }
      for (const entry of family) if (!batch.includes(entry)) batch.push(entry);
    }
    if (batch.length) list.push(batch);
    // Fill a short final view with neighbours from the previous one.
    if (list.length > 1 && batch.length < limit) {
      for (const t of list.at(-2).slice().reverse()) {
        if (!batch.includes(t)) batch.unshift(t);
        if (batch.length === limit) break;
      }
    }
    return list;
  }
  // Spread the first view across predicted plans using catalogue summaries.
  // Only the final selection loads measured anatomy.
  function diversity(focus) {
    const plans = new Map();
    function add(t) {
      const { plan } = Genepool.genome(c, t);
      if (!plans.has(plan)) plans.set(plan, t);
    }
    add(focus);
    // Previously visited specimens already have exact plans.
    for (const t of c.tracks()) {
      if (plans.size >= size()) break;
      if (!t.lineage?.parent && Genepool.sound.measurement(t)) add(t);
    }
    for (let i = 1; i <= families.length && plans.size < size(); i++) {
      const group = families[(index + i) % families.length];
      const t = group.find((t) => c.albumOf(t) && !t.lineage?.parent);
      if (t) add(t);
      if (plans.size === size()) break;
    }
    if (plans.size < size())
      for (const t of c.tracks()) {
        if (!t.lineage?.parent) add(t);
        if (plans.size === size()) break;
      }
    const chosen = [
      focus,
      ...Genepool.ancestry(c, focus).slice(0, -1),
      ...[...plans.values()].slice(1)
    ].slice(0, size());
    // Several estimates may coincide before any files have arrived.
    // Fill remaining slots with the most dissimilar audio summaries.
    const distance = (a, b) => {
      const x = a.numbers || {},
        y = b.numbers || {};
      return (
        Number(!!a.voice !== !!b.voice) +
        Math.abs(x.onsets_per_s - y.onsets_per_s || 0) / 3 +
        Math.abs(x.brightness_pct - y.brightness_pct || 0) / 4 +
        Math.abs(x.boominess_pct - y.boominess_pct || 0) / 36 +
        Math.abs(a.bpm - b.bpm || 0) / 80
      );
    };
    while (chosen.length < size()) {
      let best,
        gap = -1;
      for (const t of c.tracks()) {
        if (t.lineage?.parent || chosen.includes(t)) continue;
        const nearest = Math.min(...chosen.map((other) => distance(t, other)));
        if (nearest > gap) {
          best = t;
          gap = nearest;
        }
      }
      if (!best) break;
      chosen.push(best);
    }
    return chosen;
  }
  const toggle = btn(null, 'Switch between all life and this lineage', () => {
    overview = !overview;
    render();
  });
  toggle.classList.add('gp-scope');
  const prev = btn('prev', 'Previous lineage', () => move(-1, true));
  const next = btn('next', 'Next lineage', () => move(1, true));
  const back = btn('back', 'Previous group', () => move(-1));
  const forward = btn('back', 'Next group', () => move(1));
  const controls = node('div', 'gp-pool-nav');
  controls.append(prev, back, status, forward, next);
  const size = () => (field.clientWidth < 700 ? 5 : 9);
  const format = (n) => String(n).padStart(2, '0');
  function move(dir, skip = false) {
    if (!families.length) return;
    if (overview) {
      overview = false;
      if (!skip && dir === 1) {
        render();
        return;
      }
    }
    const nextPage = pageIndex + dir;
    if (!skip && nextPage >= 0 && nextPage < pages().length) pageIndex = nextPage;
    else {
      index = (index + dir + families.length) % families.length;
      pageIndex = dir === 1 || skip ? 0 : pages().length - 1;
    }
    render();
  }
  function open() {
    const groups = Genepool.families(c.tracks(), c.albums(), c.albumOf);
    families = [...groups.values()];
    const t = c.S.bySlug[c.current()];
    const key = c.albumOf(t)?.collection || c.albumOf(t) || t;
    index = Math.max(0, [...groups.keys()].indexOf(key));
    if (!groups.has(key))
      index = Math.max(
        0,
        families.findIndex((list) => list.includes(t))
      );
    overview = true;
    body.append(field, controls);
    head.querySelector('.gp-guide')?.remove();
    const label = node('small', 'gp-guide', '← →  Browse    ↑ ↓  Select    Enter  Play');
    head.insertBefore(label, head.lastChild);
    head.insertBefore(toggle, head.lastChild);
    if (families.length)
      pageIndex = Math.max(
        0,
        pages().findIndex((page) => page.includes(t))
      );
    render();
  }
  // Prefer station context when play installs it. For builds that
  // only set context on deep links, wrap the remaining tracks here.
  function pick(t) {
    const item = visible.find((o) => o.t === t);
    const box = item.button.getBoundingClientRect();
    const stage = document.querySelector('.gp-ocean');
    const album = c.albumOf(t);
    const previous = c.S.context;
    close();
    if (album?.collection && c.playFromCollection) c.playFromCollection(album.collection, t.slug);
    else if (album && c.playFromAlbum) c.playFromAlbum(album.slug, t.slug);
    else c.play(t.slug);
    if (!reduced.matches) {
      const rect = stage.getBoundingClientRect();
      const x = box.left + box.width / 2 - rect.left - rect.width / 2,
        y = box.top + box.height / 2 - rect.top - rect.height / 2;
      stage.animate(
        [
          { transform: 'translate(' + x + 'px,' + y + 'px) scale(' + box.width / rect.width + ')' },
          { transform: 'none' }
        ],
        { duration: 490, easing: 'ease-out' }
      );
    }
    if (c.playFromAlbum || c.S.context !== previous) return;
    if (album) {
      const start = album.tracks.indexOf(t.slug);
      const run = album.tracks
        .slice(start + 1)
        .concat(album.tracks.slice(0, start))
        .filter(c.inRotation);
      c.S.context = {
        kind: 'album',
        slug: t.slug,
        album: album.slug,
        label: (album.title || album.slug) + ', in its order',
        run: [t.slug, ...run]
      };
      c.S.queue = run.concat(c.queueList().filter((slug) => !run.includes(slug)));
    } else c.S.context = null;
  }
  function show(item) {
    target = item;
    caption.hidden = !item;
    if (!item) return;
    const { t, x, y } = item;
    const a = c.albumOf(t),
      text = node('div');
    text.append(node('strong', '', t.title || t.slug), node('small', '', a?.title || 'Single'));
    caption.replaceChildren(art(t), text);
    const margin = caption.offsetWidth / 2;
    caption.style.left =
      Math.max(margin, Math.min(field.clientWidth - margin, (x * field.clientWidth) / 100)) + 'px';
    caption.style.top = y + '%';
    caption.classList.toggle('above', y > 60);
  }
  function render() {
    if (!field.isConnected || !families.length) return;
    const list = pages();
    pageIndex = Math.min(pageIndex, list.length - 1);
    let page = list[pageIndex];
    const current = page.find((t) => t.slug === c.current());
    if (current) page.unshift(...page.splice(page.indexOf(current), 1));
    if (overview) page = diversity(page[0]);
    toggle.textContent = overview ? 'View lineage' : 'All life';
    field.replaceChildren(net, caption);
    show(null);
    const text = 'Lineage ' + format(index + 1) + ' / ' + format(families.length);
    status.replaceChildren(
      node('b', '', overview ? 'All life' : text),
      node(
        'span',
        '',
        overview
          ? page.length + ' creatures'
          : list.length > 1
            ? 'Group ' + (pageIndex + 1) + ' / ' + list.length
            : page.length === 1
              ? 'Solitary'
              : page.length + ' creatures'
      )
    );
    const mobile = size() === 5;
    field.classList.toggle('gp-small', mobile);
    const slots = mobile
      ? [
          [50, 50],
          [28, 16],
          [75, 26],
          [70, 81],
          [21, 71]
        ]
      : [
          [50, 50],
          [28, 20],
          [53, 15],
          [77, 21],
          [89, 54],
          [71, 81],
          [47, 85],
          [22, 76],
          [11, 43]
        ];
    visible = page.map((t, i) => {
      const [x, y] = slots[i];
      const d = Genepool.genome(c, t),
        button = btn(null, 'Play ' + (t.title || t.slug), () => pick(t));
      const canvas = node('canvas');
      button.classList.add('gp-animal');
      button.removeAttribute('title');
      button.dataset.slug = t.slug;
      button.dataset.plan = d.plan;
      button.style.left = x + '%';
      button.style.top = y + '%';
      button.style.setProperty('--hue', d.hue);
      canvas.width = i ? 440 : 800;
      canvas.height = i ? 248 : 450;
      button.append(canvas);
      field.append(button);
      const item = { t, x, y, d, button, g: canvas.getContext('2d'), s: core.specimen(d) };
      button.onpointerenter = (e) => {
        if (e.pointerType !== 'touch') show(item);
      };
      button.onpointerleave = () => {
        if (target === item && button !== document.activeElement) show(null);
      };
      // Pointer-up handles taps so a swipe or long press can never
      // fall through to the synthetic touch click.
      button.addEventListener(
        'click',
        (e) => {
          if (e.pointerType === 'touch') e.stopImmediatePropagation();
        },
        true
      );
      button.onfocus = () => show(item);
      button.onblur = () => {
        if (target === item) show(null);
      };
      return item;
    });
    const w = (net.width = field.clientWidth * 2),
      h = (net.height = field.clientHeight * 2);
    const g = net.getContext('2d');
    if (!overview)
      for (const item of visible) {
        const parent = visible.find((o) => o.t.slug === item.t.lineage?.parent);
        const album = c.albumOf(item.t);
        const base = parent || (album && visible.find((o) => c.albumOf(o.t) === album));
        if (!base || base === item) continue;
        const x = (base.x * w) / 100,
          y = (base.y * h) / 100,
          a = (item.x * w) / 100,
          b = (item.y * h) / 100;
        g.beginPath();
        g.moveTo(x, y);
        g.bezierCurveTo(x + (a - x) * 0.6, y - (b - y) * 0.19, a - (a - x) * 0.47, b + (b - y) * 0.26, a, b);
        g.lineWidth = parent ? 3 : 1.7;
        g.strokeStyle = parent ? '#ffc691' : '#93d9db53';
        g.setLineDash(parent ? [] : [5, 9]);
        g.stroke();
      }
    // Only the displayed entries request analyses. Coalesce children with
    // their visible parents and ignore late results after a page change.
    const ready = new Map();
    for (const item of visible) {
      paint(item);
      ready.set(item.t, Genepool.sound.preview(c, item.t));
    }
    for (const item of visible) {
      Promise.all(Genepool.ancestry(c, item.t).map((t) => ready.get(t))).then(() => {
        if (!item.button.isConnected) return;
        item.d = Genepool.genome(c, item.t);
        item.s = core.specimen(item.d);
        item.button.dataset.plan = item.d.plan;
        item.button.style.setProperty('--hue', item.d.hue);
        paint(item);
      });
    }
  }
  function paint({ g, d, s }, signal) {
    const { width, height } = g.canvas;
    g.clearRect(0, 0, width, height);
    g.save();
    g.translate(width / 2, height / 2);
    g.rotate(d.skew * 0.62);
    if (d.curl < 0) g.scale(-1, 1);
    g.translate(-width / 2, -height / 2);
    if (signal && !reduced.matches) {
      s.phase = signal.phase;
      s.pitch = signal.pitch * 0.65;
      s.breath = 0.14 + signal.bass * 0.56;
      s.reach = 0.46 + signal.voice * 0.38;
    }
    core.draw(g, d, s, width, height, true);
    g.restore();
  }
  let cursor = 0;
  function frame(s, now) {
    if (!visible.length || reduced.matches || now - last < 45) return;
    last = now;
    paint(target || visible[0], s);
    paint(visible[cursor++ % visible.length], s);
  }
  function arrow(k) {
    if (k === 'ArrowRight' || k === 'ArrowLeft') move(k === 'ArrowRight' ? 1 : -1);
    else {
      const i = visible.findIndex((o) => o.button === document.activeElement);
      visible[
        i < 0 ? 0 : (i + (k === 'ArrowDown' ? 1 : -1) + visible.length) % visible.length
      ]?.button.focus();
    }
    return true;
  }
  listen(field, 'pointerdown', (e) => {
    if (!e.isPrimary || e.button) return;
    start = { x: e.clientX, y: e.clientY, at: e.timeStamp };
    if (e.pointerType === 'touch') e.target.closest('.gp-animal')?.focus({ preventScroll: true });
  });
  listen(field, 'pointercancel', () => {
    start = null;
  });
  listen(field, 'pointerup', (e) => {
    if (!start || !e.isPrimary) return;
    const dx = e.clientX - start.x,
      dy = e.clientY - start.y;
    const short = e.timeStamp - start.at < 550;
    start = null;
    if (Math.abs(dx) > 48) move(dx < 0 ? 1 : -1);
    else if (e.pointerType === 'touch' && short && Math.hypot(dx, dy) < 12)
      e.target.closest('.gp-animal')?.click();
  });
  listen(
    field,
    'wheel',
    (e) => {
      e.preventDefault();
      if (e.timeStamp - wheel < 360) return;
      wheel = e.timeStamp;
      move((e.deltaX || e.deltaY) > 0 ? 1 : -1);
    },
    { passive: false }
  );
  listen(window, 'resize', () => {
    if (field.isConnected) render();
  });
  return { open, frame, arrow };
};

Genepool.tree = ({ c, mount, node, btn, listen, art, nav, queue }) => {
  const panel = mount(c.el.main, node('section', 'gp-panel band'));
  const head = node('div', 'gp-head'),
    body = node('div', 'gp-body'),
    filters = node('div', 'gp-filters');
  const query = node('input', 'gp-query');
  query.type = 'search';
  query.placeholder = 'Titles, prompts, lyrics';
  query.ariaLabel = 'Search titles, prompts and lyrics';
  const sort = node('select'),
    selects = {};
  sort.ariaLabel = 'Sort by';
  for (const [value, name] of [
    ['date', 'Newest'],
    ['tempo', 'Tempo'],
    ['similarity', 'Similarity']
  ])
    sort.add(new Option(name, value));
  for (const [key, label] of [
    ['model', 'Model'],
    ['mood', 'Mood'],
    ['voice', 'Vocals'],
    ['project', 'Project']
  ]) {
    const s = node('select');
    s.ariaLabel = label;
    selects[key] = s;
    filters.append(s);
    s.onchange = render;
  }
  filters.append(
    btn(
      null,
      'Reset filters',
      () => {
        for (const s of Object.values(selects)) s.value = '';
        render();
      },
      'Reset'
    )
  );
  const filter = btn(
    'filter',
    'Filters',
    () => {
      filters.hidden = !filters.hidden;
    },
    'Filter'
  );
  const closeBtn = btn('close', 'Close browser', close);
  panel.append(head, filters, body);
  panel.hidden = filters.hidden = true;
  const tabs = {};
  for (const [id, title, icon] of [
    ['player', 'Organism', 'dna'],
    ['tree', 'Family tree', 'tree'],
    ['albums', 'Menagerie', 'albums'],
    ['search', 'Search', 'search']
  ]) {
    tabs[id] = btn(icon, title, () => (id === 'search' ? search() : toggle(id)), title);
    nav.append(tabs[id]);
  }
  let graph,
    view = 'player',
    anchor,
    selected,
    results = [],
    searchRows = [],
    timer;
  const track = (slug) => c.S.bySlug[slug];
  const title = (t) => t.title || t.slug;
  const info = (t) =>
    [t.bpm && t.bpm + ' BPM', t.key, t.voice ? 'Vocal' : 'Instrumental'].filter(Boolean).join(' · ');
  function index() {
    graph = Genepool.catalogue(c.tracks(), c.albumOf);
    searchRows = c.tracks().map((t) => ({
      t,
      text: [title(t), t.slug, t.prompt, t.lyrics, c.albumOf(t)?.title].join(' ').toLowerCase()
    }));
    for (const [k, s] of Object.entries(selects)) {
      const old = s.value;
      s.replaceChildren(new Option('All · ' + s.ariaLabel, ''));
      if (k === 'voice') s.append(new Option('Vocal', 'true'), new Option('Instrumental', 'false'));
      else
        for (const value of [
          ...new Set(
            c
              .tracks()
              .map((t) => t[k])
              .filter(Boolean)
          )
        ].sort())
          s.add(new Option(value, value));
      if ([...s.options].some((o) => o.value === old)) s.value = old;
    }
    if (view !== 'player') render();
  }
  function open(next) {
    view = next;
    panel.hidden = view === 'player';
    document.body.classList.toggle('gp-reading', !panel.hidden);
    document.body.classList.toggle('gp-browsing', view === 'albums');
    panel.classList.toggle('gp-pool', view === 'albums');
    for (const [id, b] of Object.entries(tabs)) b.classList.toggle('gp-on', id === view);
    queue.classList.toggle('gp-on', view === 'queue');
    filters.hidden = true;
    if (panel.hidden) {
      body.replaceChildren();
      return;
    }
    head.replaceChildren();
    const caption = {
      tree: 'Family tree',
      albums: 'Menagerie',
      search: 'Search',
      queue: 'Queue',
      recipe: 'Recipe'
    }[view];
    const back = btn('back', 'Back', escape);
    if (view === 'recipe') head.append(back);
    if (view === 'search') head.append(query, sort, filter);
    else head.append(node('h2', '', caption));
    if (view === 'tree')
      head.append(node('small', 'gp-guide', 'Tap to play   /   Swipe to queue   /   Hold to inspect'));
    head.append(closeBtn);
    render();
  }
  function close() {
    clearTimeout(timer);
    open('player');
  }
  function toggle(id) {
    if (view === id || id === 'player') return close();
    if (id === 'tree') anchor = track(c.current());
    open(id);
  }
  function search() {
    open('search');
    query.focus();
    query.select();
  }
  function escape() {
    if (view === 'recipe') open(previous);
    else if (!filters.hidden) filters.hidden = true;
    else close();
  }
  let previous = 'player',
    base;
  function inspect(slug, against) {
    if (!track(slug)) return;
    if (view !== 'recipe') previous = view;
    selected = track(slug);
    base = against || graph.parent(selected) || track(c.current());
    if (base === selected) base = null;
    open('recipe');
  }
  function play(t) {
    close();
    if (c.current() === t.slug) c.el.fatPlay.click();
    else c.play(t.slug);
  }
  function branch(t) {
    anchor = t;
    open('tree');
  }
  function gesture(b, t, against) {
    let start,
      held = false;
    b.onpointerdown = (e) => {
      if (e.button) return;
      start = [e.clientX, e.clientY];
      held = false;
      b.setPointerCapture(e.pointerId);
      clearTimeout(timer);
      timer = setTimeout(() => {
        held = true;
        inspect(t.slug, against);
      }, 500);
    };
    b.onpointermove = (e) => {
      if (!start) return;
      const dx = e.clientX - start[0],
        dy = e.clientY - start[1];
      if (Math.hypot(dx, dy) > 9) clearTimeout(timer);
      if (Math.abs(dx) > 18 && Math.abs(dy) < 38)
        b.style.transform = 'translateX(' + Math.min(75, Math.max(-75, dx)) + 'px)';
    };
    b.onpointerup = (e) => {
      if (start && Math.abs(e.clientX - start[0]) > 60 && Math.abs(e.clientY - start[1]) < 38) {
        held = true;
        enqueue(t);
      }
      reset();
    };
    function reset() {
      clearTimeout(timer);
      start = null;
      b.style.transform = '';
    }
    b.onpointercancel = reset;
    b.ondragstart = b.oncontextmenu = (e) => e.preventDefault();
    b.onclick = (e) => {
      if (!held || !e.detail) play(t);
    };
  }
  function enqueue(t) {
    if (t.slug !== c.current()) c.add(t.slug);
  }
  const previewDraw = new WeakMap();
  const observer = new IntersectionObserver((entries) => {
    for (const { target, isIntersecting } of entries) {
      if (!isIntersecting || !target.isConnected) continue;
      observer.unobserve(target);
      const t = track(target.dataset.slug);
      if (t)
        Promise.all(Genepool.ancestry(c, t).map((entry) => Genepool.sound.preview(c, entry))).then(() => {
          if (target.isConnected) previewDraw.get(target)?.();
        });
    }
  });
  // In the tree the node itself is a specimen, even on a record where
  // every track has the same sleeve. Use the root's skeleton for descendants.
  function specimen(t, large = false) {
    const canvas = node('canvas', 'gp-cover gp-specimen');
    const core = NOBODY_VIS.genepool;
    const n = large ? 580 : 116;
    canvas.width = canvas.height = n;
    function draw() {
      const d = Genepool.genome(c, t),
        g = canvas.getContext('2d');
      g.clearRect(0, 0, n, n);
      core.draw(g, d, core.specimen(d), n, n, !large);
    }
    draw();
    canvas.dataset.slug = t.slug;
    previewDraw.set(canvas, draw);
    observer.observe(canvas);
    return canvas;
  }
  function row(t, detail, against, relation) {
    const line = node('div', 'gp-row');
    const b = btn(null, 'Play ' + title(t));
    b.classList.add('gp-track');
    b.dataset.slug = t.slug;
    const caption = node('div');
    caption.append(node('strong', '', title(t)), node('small', '', detail || info(t)));
    b.append(view === 'tree' ? specimen(t) : art(t), caption);
    gesture(b, t, against);
    if (relation) b.prepend(node('em', '', relation));
    const compare = btn('compare', 'Compare recipe', () => inspect(t.slug, against));
    const add = btn('add', 'Add to queue', () => enqueue(t));
    add.dataset.pick = t.slug;
    if (view === 'queue' && c.mine().includes(t.slug)) {
      add.innerHTML = btn('close', 'Remove').innerHTML;
      add.title = add.ariaLabel = 'Remove from queue';
      add.onclick = () => c.remove(t.slug);
      delete add.dataset.pick;
    }
    line.append(
      b,
      btn('tree', 'Explore ' + title(t), () => branch(t)),
      compare,
      add
    );
    return line;
  }
  function hero(t) {
    const h = node('section', 'gp-hero'),
      cap = node('div');
    cap.append(
      node('small', '', c.albumOf(t)?.title || t.project || 'Single'),
      node('h3', '', title(t)),
      node('p', '', info(t))
    );
    const actions = node('div', 'gp-actions');
    const on = c.current() === t.slug && c.S.state === 'playing';
    actions.append(btn(on ? 'pause' : 'play', on ? 'Pause' : 'Play', () => play(t), on ? 'Pause' : 'Play'));
    if (view === 'tree') actions.append(btn('compare', 'Inspect recipe', () => inspect(t.slug), 'Recipe'));
    else actions.append(btn('tree', 'Family tree', () => branch(t), 'Family tree'));
    cap.append(actions);
    const image = specimen(t, true);
    if (t.slug === c.current()) image.classList.add('gp-live');
    h.append(image, cap);
    return h;
  }
  function tree() {
    const t = anchor || track(c.current());
    if (!t) return;
    const real = graph.lineage(t),
      omit = new Set([t, ...real.map((l) => l.entry)]);
    const related = c
      .tracks()
      .filter((x) => !omit.has(x))
      .map((entry) => ({ entry, ...graph.match(t, entry) }))
      .filter((x) => x.score > 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, 8);
    const wrap = node('div', 'gp-tree'),
      root = hero(t),
      links = node('div', 'gp-links');
    if (t.slug !== c.current())
      root.append(btn('back', 'Return to current track', () => branch(track(c.current())), 'Now playing'));
    const blood = node('section', 'gp-blood');
    blood.append(node('h4', '', real.length ? 'Lineage' : 'No recorded lineage'));
    for (const { entry, relation, depth } of real) {
      const item = row(entry, info(entry), t, relation);
      item.style.setProperty('--depth', Math.min(3, depth));
      blood.append(item);
    }
    const matches = node('section', 'gp-related');
    matches.append(node('h4', '', 'Related'), node('small', '', 'Estimated from shared traits'));
    for (const { entry, reason } of related) matches.append(row(entry, reason || info(entry), t));
    links.append(blood, matches);
    wrap.append(root, links);
    body.append(wrap);
  }
  function recipe() {
    const wrap = node('div', 'gp-tree'),
      text = node('div', 'gp-recipe');
    const t = selected;
    if (base) text.append(node('h4', '', 'Compared with ' + title(base)));
    const reverse = base && graph.parent(base) === t;
    const changed = reverse
      ? base.lineage.changed
      : base && graph.parent(t) === base
        ? t.lineage.changed
        : null;
    if (changed) {
      const edits = [changed.from, changed.to || changed.inserted].filter(Boolean);
      text.append(node('p', 'gp-change', (reverse ? edits.reverse() : edits).join(' → ')));
    }
    for (const k of [
      'model',
      'seed',
      'bpm',
      'key',
      'voice',
      'mood',
      'project',
      'duration',
      'prompt',
      'lyrics'
    ]) {
      if (!t[k] && !base?.[k] && k !== 'voice') continue;
      const diff = base && t[k] !== base[k];
      const value = (x) => (k === 'voice' ? (x.voice ? 'Vocal' : 'Instrumental') : String(x[k] ?? '—'));
      const line = node('div', diff ? 'gp-diff' : '');
      line.append(node('small', '', k));
      if (diff) line.append(node('del', '', value(base)));
      line.append(node('span', '', value(t)));
      text.append(line);
    }
    text.append(
      btn(
        null,
        'Full track notes',
        () => {
          close();
          c.open(t.slug);
        },
        'Full track notes ↗'
      )
    );
    wrap.append(hero(t), text);
    body.append(wrap);
  }
  function groupKey(t) {
    const founder = graph.ancestors(t).at(-1) || t;
    return c.albumOf(founder)?.slug || founder.slug;
  }
  function groups(list) {
    const all = new Map();
    for (const t of list) {
      const key = groupKey(t);
      if (!all.has(key)) all.set(key, []);
      all.get(key).push(t);
    }
    return [...all.values()];
  }
  function drawer() {
    const picks = c.mine().map(track);
    if (picks.length) {
      const actions = node('div', 'gp-actions');
      actions.append(
        btn(
          'tree',
          'Group related picks',
          () =>
            c.addMany(
              groups(picks)
                .flat()
                .map((t) => t.slug)
            ),
          'Group related'
        ),
        btn(null, 'Clear picks', () => c.clear(), 'Clear picks')
      );
      body.append(actions);
      let last;
      for (const t of picks) {
        const key = groupKey(t);
        if (key !== last) {
          const root = graph.ancestors(t).at(-1) || t;
          body.append(node('h4', '', c.albumOf(root)?.title || title(root)));
          last = key;
        }
        body.append(row(t));
      }
    } else body.append(node('p', '', 'Swipe a track or press + to queue it here.'));
    body.append(node('h4', '', c.mode ? 'Up next · ' + c.mode().label : 'Station rotation'));
    for (const slug of c.rotationList().slice(0, 30)) body.append(row(track(slug)));
  }
  const pool = Genepool.menagerie({ c, body, head, node, btn, art, listen, close });
  function find() {
    const terms = query.value.trim().toLowerCase().split(/\s+/);
    results = searchRows
      .filter(
        ({ text, t }) =>
          terms.every((q) => text.includes(q)) &&
          Object.entries(selects).every(([k, s]) => !s.value || String(t[k]) === s.value)
      )
      .map((x) => x.t);
    if (sort.value === 'tempo') results.sort((a, b) => (b.bpm || 0) - (a.bpm || 0));
    if (sort.value === 'similarity') {
      const scores = new Map(results.map((t) => [t, graph.match(track(c.current()), t).score]));
      results.sort((a, b) => scores.get(b) - scores.get(a));
    }
    const count = node(
      'h4',
      '',
      results.length +
        ' recordings' +
        (sort.value === 'similarity' ? ' · closest to ' + title(track(c.current())) : '')
    );
    body.append(count);
    let start = 0;
    function more() {
      for (const t of results.slice(start, start + 50))
        body.append(row(t, [c.albumOf(t)?.title, t.date, info(t)].filter(Boolean).join(' · ')));
      start += 50;
      if (start < results.length) {
        const next = btn(
          null,
          'More recordings',
          () => {
            next.remove();
            more();
            sync();
          },
          'Show more'
        );
        body.append(next);
      }
    }
    more();
  }
  query.oninput = sort.onchange = render;
  query.onkeydown = (e) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      query.blur();
      escape();
    }
    if (e.key === 'Enter' && results.length) play(results[0]);
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      arrow(e.key);
    }
  };
  function sync() {
    const picks = new Set(c.mine());
    queue.querySelector('span').textContent = 'Queue' + (picks.size ? ' · ' + picks.size : '');
    for (const b of body.querySelectorAll('[data-pick]')) {
      const active = picks.has(b.dataset.pick);
      if (!active && b.classList.contains('gp-picked')) b.innerHTML = btn('add', 'Add').innerHTML;
      b.disabled = b.dataset.pick === c.current() || active;
      b.classList.toggle('gp-picked', active);
      if (active) b.innerHTML = btn('check', 'Queued').innerHTML;
    }
  }
  function render() {
    observer.disconnect();
    body.replaceChildren();
    body.scrollTop = 0;
    if (view !== 'player') ({ tree, recipe, queue: drawer, albums: pool.open, search: find })[view]();
    sync();
  }
  function frame(s, now) {
    if (view === 'albums') pool.frame(s, now);
  }
  function update() {
    if (view === 'queue') render();
    else sync();
  }
  function arrow(k) {
    if (view === 'player') return false;
    if (view === 'albums') return pool.arrow(k);
    if (k === 'ArrowLeft') {
      escape();
      return true;
    }
    const rows = [...body.querySelectorAll('.gp-track')];
    const i = rows.indexOf(document.activeElement);
    if (k === 'ArrowRight' && i >= 0) {
      const slug = rows[i].dataset.slug;
      if (slug) branch(track(slug));
      else rows[i].click();
    } else rows[i < 0 ? 0 : (i + (k === 'ArrowUp' ? -1 : 1) + rows.length) % rows.length]?.focus();
    return true;
  }
  close();
  return {
    index,
    frame,
    playing() {
      anchor = track(c.current());
      if (view !== 'player' && view !== 'albums') render();
    },
    update,
    search,
    toggle,
    close,
    escape,
    inspect,
    arrow,
    state: () => ({ view, results: results.length, picks: c.mine().length, anchor: anchor?.slug })
  };
};
