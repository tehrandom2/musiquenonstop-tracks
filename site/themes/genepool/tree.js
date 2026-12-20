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
    ['albums', 'Albums', 'albums'],
    ['search', 'Search', 'search']
  ]) {
    tabs[id] = btn(icon, title, () => (id === 'search' ? search() : toggle(id)), title);
    nav.append(tabs[id]);
  }
  let graph,
    view = 'player',
    anchor,
    album,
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
    searchRows = c
      .tracks()
      .map((t) => ({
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
    for (const [id, b] of Object.entries(tabs)) b.classList.toggle('gp-on', id === view);
    queue.classList.toggle('gp-on', view === 'queue');
    filters.hidden = true;
    if (panel.hidden) return;
    head.replaceChildren();
    const caption = { tree: 'Family tree', albums: 'Albums', search: 'Search', queue: 'Queue', recipe: 'Recipe' }[
      view
    ];
    const back = btn('back', 'Back', escape);
    if (view === 'recipe' || (view === 'albums' && album)) head.append(back);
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
    if (id === 'albums') album = null;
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
    else if (view === 'albums' && album) {
      album = null;
      open('albums');
    } else if (!filters.hidden) filters.hidden = true;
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
  // a track started inside an album or a collection plays on in order from there; anywhere else it is the radio
  function play(t, ctx) {
    close();
    if (c.current() === t.slug) c.el.fatPlay.click();
    else if (ctx?.collection) c.playFromCollection(ctx.collection, t.slug);
    else if (ctx?.album) c.playFromAlbum(ctx.album, t.slug);
    else c.play(t.slug);
  }
  const within = (a) => (a.collection ? { collection: a.collection } : a.slug ? { album: a.slug } : null);
  function branch(t) {
    anchor = t;
    open('tree');
  }
  function gesture(b, t, against, ctx) {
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
      if (!held || !e.detail) play(t, ctx);
    };
  }
  function enqueue(t) {
    if (t.slug !== c.current()) c.add(t.slug);
  }
  // In the tree the node itself is a specimen, even on a record where
  // every track has the same sleeve. Use the root's skeleton for descendants.
  function specimen(t, large = false) {
    const canvas = node('canvas', 'gp-cover gp-specimen');
    const core = NOBODY_VIS.genepool,
      root = graph.ancestors(t).at(-1) || t;
    const d = core.genes(t, root, c.albumOf(root)?.slug);
    const n = large ? 580 : 116;
    canvas.width = canvas.height = n;
    const g = canvas.getContext('2d');
    const idle = { bass: 0, voice: 0, pulse: 2, time: 0, growth: 1 };
    core.vector(g, d, idle, 0.415 * n, n / 2, n / 2, 1, !large);
    return canvas;
  }
  function row(t, detail, against, relation, ctx) {
    const line = node('div', 'gp-row');
    const b = btn(null, 'Play ' + title(t));
    b.classList.add('gp-track');
    b.dataset.slug = t.slug;
    const caption = node('div');
    caption.append(node('strong', '', title(t)), node('small', '', detail || info(t)));
    b.append(view === 'tree' ? specimen(t) : art(t), caption);
    gesture(b, t, against, ctx);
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
    const changed = reverse ? base.lineage.changed : base && graph.parent(t) === base ? t.lineage.changed : null;
    if (changed) {
      const edits = [changed.from, changed.to || changed.inserted].filter(Boolean);
      text.append(node('p', 'gp-change', (reverse ? edits.reverse() : edits).join(' → ')));
    }
    for (const k of ['model', 'seed', 'bpm', 'key', 'voice', 'mood', 'project', 'duration', 'prompt', 'lyrics']) {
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
    body.append(node('h4', '', 'Up next · ' + c.mode().label));
    for (const slug of c.rotationList().slice(0, 30)) body.append(row(track(slug)));
  }
  function albums() {
    if (album) {
      const header = node('div', 'gp-actions');
      header.append(node('h3', '', title(album)));
      if (album.slug)
        header.append(
          btn(
            'play',
            'Play album',
            () => {
              close();
              c.playAlbum(album.slug);
            },
            'Play album'
          )
        );
      header.append(btn('add', 'Queue album', () => c.addMany(album.tracks), 'Queue album'));
      body.append(header);
      for (const slug of album.tracks) body.append(row(track(slug), undefined, undefined, undefined, within(album)));
      return;
    }
    const grid = node('div', 'gp-albums');
    const list = c.albums();
    for (const a of list) {
      const b = btn(null, title(a), () => {
        album = a;
        open('albums');
      });
      b.append(
        art(track(a.tracks[0])),
        node('strong', '', title(a)),
        node('small', '', a.tracks.length + ' tracks')
      );
      grid.append(b);
    }
    body.append(grid);
  }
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
    body.replaceChildren();
    body.scrollTop = 0;
    if (view !== 'player') ({ tree, recipe, queue: drawer, albums, search: find })[view]();
    sync();
  }
  function pulse(s) {
    if (view !== 'tree' && view !== 'recipe') return;
    panel.style.setProperty('--beat-light', 1 - Math.min(1, s.pulse));
    panel.style.setProperty('--bend', s.bass * 5 + 'deg');
  }
  function update() {
    if (view === 'queue') render();
    else sync();
  }
  function arrow(k) {
    if (view === 'player') return false;
    if (k === 'ArrowLeft') {
      escape();
      return true;
    }
    const rows = [...body.querySelectorAll('.gp-track,.gp-albums button')];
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
    pulse,
    playing() {
      anchor = track(c.current());
      if (view !== 'player') render();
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
