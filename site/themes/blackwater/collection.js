// A continuous record shelf, a persistent index, and a separate reading
// position for each record. The station remains the only source of queue order.
Blackwater.collection = ({ c, node, btn, image, icon, mount, listen }) => {
  const body = document.body;
  const panel = mount(c.el.main, node('section', 'band bw-reader'));
  const drawer = mount(c.el.main, node('section', 'band bw-drawer'));
  panel.hidden = drawer.hidden = true;
  const index = node('aside', 'bw-index'),
    contents = node('div', 'bw-contents'),
    nav = node('div', 'bw-nav');
  const heading = node('h2'),
    label = node('small'),
    search = node('input', 'bw-query'),
    sort = node('select'),
    filter = node('select');
  const back = btn('left', 'Back', () => go(parentOf(selected)), 'Back');
  const pick = btn('list', 'Album index', () => panel.classList.toggle('bw-index-open'), 'Index');
  const closeBtn = btn('close', 'Close collection', close);
  const field = node('label', 'bw-field');
  field.innerHTML = icon('search');
  search.type = 'search';
  search.placeholder = 'Title, lyrics or prompt';
  search.ariaLabel = search.placeholder;
  field.append(search);
  sort.ariaLabel = 'Sort tracks';
  filter.ariaLabel = 'Filter tracks';
  for (const k of ['Release', 'Tempo', 'Energy']) sort.add(new Option(k, k));
  for (const k of ['All tracks', 'Instrumental', 'Vocal', 'B-sides']) filter.add(new Option(k, k));
  nav.append(pick, back, field, filter, sort, closeBtn);
  const page = node('div', 'bw-page');
  page.append(nav, contents);
  panel.append(index, page);
  const head = node('div', 'bw-section'),
    rail = node('div', 'bw-shelf'),
    record = node('div', 'bw-record');
  const tracks = node('div', 'bw-songs'),
    title = node('div');
  title.append(heading, label);
  const scroller = node('div', 'bw-pager');
  for (const d of [-1, 1])
    scroller.append(
      btn(d < 0 ? 'left' : 'right', d < 0 ? 'Previous albums' : 'More albums', () =>
        rail.scrollBy({
          left: d * rail.clientWidth * 0.84,
          behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth'
        })
      )
    );
  head.append(title, scroller);
  contents.append(head, rail, record, tracks);
  const queue = mount(
    c.el.transmitter,
    btn('queue', 'Queue', () => showQueue(drawer.hidden), 'Queue')
  );
  queue.classList.add('bw-queue');
  const stack = node('div', 'bw-stack');
  queue.prepend(stack);
  const queueHead = node('div', 'bw-section'),
    run = node('div', 'bw-run');
  queueHead.append(
    node('h2', '', 'Up next'),
    node('small', 'bw-mode'),
    btn(null, 'Clear picks', () => c.clear(), 'Clear picks'),
    btn('close', 'Close queue', () => showQueue(false))
  );
  // Inside an album or a collection the mode says so; one tap goes back to the random radio.
  const toRadio = btn(null, 'Back to radio', () => c.radio(), 'Back to radio');
  toRadio.classList.add('bw-radio');
  queueHead.children[1].after(toRadio);
  drawer.append(queueHead, run);
  let albums = [],
    entries = [],
    railKey = null,
    selected = null,
    results = [],
    all = [],
    shelfPos = 0;
  const offsets = new Map(),
    settings = new Map();
  const energy = (t) => {
    const n = t.numbers || {};
    return Math.round(
      100 *
        (0.42 * Math.min(1, (n.onsets_per_s || 0) / 6) +
          0.28 * Math.min(1, (n.boominess_pct || 0) / 50) +
          0.18 * Math.min(1, (n.brightness_pct || 0) / 6) +
          0.12 * Math.max(0, Math.min(1, ((n.lufs ?? -16) + 24) / 12)))
    );
  };
  const text = (t) => t.title || t.slug;
  const key = () => selected?.slug || '';
  function remember() {
    if (panel.hidden) return;
    offsets.set(key(), contents.scrollTop);
    settings.set(key(), [search.value, filter.value, sort.value]);
    if (!rail.hidden) shelfPos = rail.scrollLeft;
  }
  // an album that belongs to a collection opens out of it, and Back returns there
  const parentOf = (a) => (a && !a.group ? entries.find((e) => e.group && e.albums.includes(a)) || null : null);
  function fillRail(list) {
    rail.replaceChildren();
    for (const a of list) {
      const tile = btn(null, a.title, () => go(a));
      const n = a.group ? a.albums.length + ' albums' : a.tracks.length + ' tracks';
      tile.append(image(a.group ? a.art || { title: a.title } : a, false, a.title), node('strong', '', a.title), node('small', '', n));
      rail.append(tile);
    }
  }
  function go(a) {
    remember();
    selected = a;
    panel.classList.remove('bw-index-open');
    [search.value, filter.value, sort.value] = settings.get(key()) || ['', 'All tracks', 'Release'];
    render(true);
  }
  function build() {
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
    index.replaceChildren();
    railKey = null;
    const top = btn('moon', 'All albums', () => go(null), 'All albums');
    index.append(top);
    for (const [i, a] of entries.entries()) {
      const b = btn(null, a.title, () => go(a), a.title);
      b.dataset.key = a.slug;
      b.prepend(node('small', '', String(i + 1).padStart(2, '0')));
      index.append(b);
    }
    if (!panel.hidden) render(true);
    update();
  }
  function render(restore = false) {
    const q = search.value.trim().toLowerCase(),
      f = filter.value;
    const coll = selected?.group ? selected : null;
    const shelves = !q && !selected && f === 'All tracks' && sort.value === 'Release';
    const strip = shelves || (!!coll && !q);
    back.hidden = !selected;
    heading.textContent = selected ? selected.title : q ? 'Search results' : shelves ? 'Collection' : 'Tracks';
    rail.hidden = scroller.hidden = !strip;
    tracks.hidden = !!coll && !q;
    if (strip) {
      const k = coll ? coll.slug : '';
      if (railKey !== k) {
        railKey = k;
        fillRail(coll ? coll.albums : entries);
      }
    }
    record.replaceChildren();
    record.hidden = !selected || !!coll;
    if (selected && !coll) {
      const a = selected;
      record.append(image(a.group ? a.art || { title: a.title } : a, true, a.title));
      record.append(btn('play', 'Play album', () => c.playAlbum(a.slug), 'Play album'));
    }
    const lit = (parentOf(selected) || selected)?.slug || '';
    for (const b of index.children) b.ariaPressed = String((b.dataset.key || '') === lit);
    const matches = (t) => [text(t), t.lyrics, t.prompt, t.slug].some((x) => x?.toLowerCase().includes(q));
    const source = selected ? selected.tracks.map((slug) => c.S.bySlug[slug]).filter(Boolean) : all;
    results = source.filter(
      (t) =>
        (!q || matches(t)) && (f === 'All tracks' || (f === 'B-sides' ? t.side === 'b' : !!t.voice === (f === 'Vocal')))
    );
    if (sort.value === 'Energy') results.sort((a, b) => energy(b) - energy(a));
    else if (sort.value === 'Tempo') results.sort((a, b) => b.bpm - a.bpm);
    else if (!selected)
      results.sort((a, b) => String(b.rendered_at || b.date).localeCompare(String(a.rendered_at || a.date)));
    label.textContent = coll && !q ? coll.albums.length + ' albums' : (shelves ? entries.length + ' albums   /   ' : '') + results.length + ' tracks';
    tracks.replaceChildren();
    const table = node('div', 'bw-columns');
    table.append(
      node('span', '', selected ? 'Track listing' : q ? 'Matches' : 'Tracks'),
      node('span', '', 'BPM'),
      node('span', '', 'Energy'),
      node('span', '', 'Time')
    );
    tracks.append(table);
    if (!results.length)
      tracks.append(
        btn(
          null,
          'Clear search and filters',
          () => {
            search.value = '';
            filter.value = 'All tracks';
            render();
          },
          'No matches · Reset filters'
        )
      );
    for (const t of results) {
      const a = c.albumOf(t),
        row = node('div', 'bw-song'),
        play = btn(null, 'Play ' + text(t), () =>
          selected && !selected.group
            ? selected.collection
              ? c.playFromCollection(selected.collection, t.slug)
              : c.playFromAlbum(selected.slug, t.slug)
            : c.play(t.slug)
        ),
        meta = node('div');
      row.dataset.slug = t.slug;
      let sub = [
        a?.title || t.project || 'Track',
        t.side === 'b' ? 'B-side' : t.voice ? 'Vocal' : 'Instrumental'
      ].join('  ·  ');
      if (q && !text(t).toLowerCase().includes(q)) {
        for (const k of ['lyrics', 'prompt']) {
          const i = t[k]?.toLowerCase().indexOf(q) ?? -1;
          if (i >= 0) {
            sub = k + '  /  ' + (i > 20 ? '…' : '') + t[k].slice(Math.max(0, i - 20), i + 100).replace(/\s+/g, ' ');
            break;
          }
        }
      }
      meta.append(node('strong', '', text(t)), node('small', '', sub));
      const pic = image(a, false, a?.title);
      pic.loading = 'lazy';
      play.append(pic, meta);
      const plus = btn('add', 'Add to queue', () => (c.mine().includes(t.slug) ? c.remove(t.slug) : c.add(t.slug)));
      row.append(
        play,
        node('span', '', t.bpm || '—'),
        node('span', '', energy(t)),
        node('time', '', c.fmt(t.duration)),
        plus
      );
      tracks.append(row);
    }
    mark();
    contents.scrollTop = restore ? offsets.get(key()) || 0 : 0;
    if (shelves) rail.scrollLeft = shelfPos;
  }
  function mark() {
    const picks = new Set(c.mine());
    for (const row of tracks.querySelectorAll('.bw-song')) {
      const slug = row.dataset.slug,
        added = picks.has(slug),
        b = row.lastElementChild;
      row.classList.toggle('bw-current', slug === c.current());
      b.disabled = slug === c.current();
      if (b.dataset.added === String(added)) continue;
      b.dataset.added = String(added);
      b.innerHTML = icon(added ? 'check' : 'add');
      b.title = b.ariaLabel = added ? 'Remove from queue' : 'Add to queue';
    }
  }
  function update() {
    const list = c.queueList(),
      picks = new Set(c.mine());
    stack.replaceChildren(...list.slice(0, 3).map((slug) => image(c.albumOf(slug), false, c.albumOf(slug)?.title)));
    queue.querySelector('span').textContent = 'Queue' + (picks.size ? ' · ' + picks.size : '');
    if (!panel.hidden) mark();
    if (drawer.hidden) return;
    const x = run.scrollLeft;
    run.replaceChildren();
    const mode = c.mode();
    queueHead.querySelector('.bw-mode').textContent = mode.label;
    toRadio.hidden = mode.mode === 'radio';
    queueHead.children[3].hidden = !picks.size;
    for (const [i, slug] of list.entries()) {
      const t = c.S.bySlug[slug];
      if (!t) continue;
      const a = c.albumOf(t),
        card = node('div', 'bw-card'),
        play = btn(null, 'Play ' + text(t), () => c.play(slug));
      const img = image(a, false, a?.title);
      img.loading = 'lazy';
      play.append(
        img,
        node('strong', '', text(t)),
        node('small', '', i + 1 + '   /   ' + (picks.has(slug) ? 'Your pick' : 'Rotation'))
      );
      card.append(play);
      if (picks.has(slug)) card.append(btn('close', 'Remove from queue', () => c.remove(slug)));
      else card.append(btn('add', 'Play next', () => c.playNext(slug)));
      run.append(card);
    }
    if (!list.length) run.append(node('p', '', 'Add a track from the collection.'));
    run.scrollLeft = x;
  }
  function showQueue(on) {
    drawer.hidden = !on;
    queue.ariaExpanded = String(on);
    body.classList.toggle('bw-queued', on);
    if (on) update();
  }
  function open() {
    body.classList.remove('bw-console');
    showQueue(false);
    if (!panel.hidden) return;
    panel.hidden = false;
    body.classList.add('bw-reading');
    render(true);
  }
  function close() {
    remember();
    panel.hidden = true;
    panel.classList.remove('bw-index-open');
    showQueue(false);
    body.classList.remove('bw-reading');
  }
  function escape() {
    if (!drawer.hidden) showQueue(false);
    else if (panel.classList.contains('bw-index-open')) panel.classList.remove('bw-index-open');
    else if (selected) go(parentOf(selected));
    else close();
  }
  search.oninput = () => {
    if (!rail.hidden) shelfPos = rail.scrollLeft;
    render();
  };
  for (const s of [filter, sort])
    s.onchange = () => {
      if (!rail.hidden) shelfPos = rail.scrollLeft;
      render();
    };
  search.onkeydown = (e) => {
    e.stopPropagation();
    if (e.key === 'Enter' && results[0]) {
      c.play(results[0].slug);
      search.blur();
    }
    if (e.key === 'Escape') {
      e.preventDefault();
      search.blur();
      escape();
    }
  };
  for (const strip of [rail, run])
    listen(
      strip,
      'wheel',
      (e) => {
        if (!e.deltaY || e.deltaX || strip.scrollWidth <= strip.clientWidth) return;
        const edge =
          e.deltaY < 0 ? strip.scrollLeft <= 0 : strip.scrollLeft + strip.clientWidth >= strip.scrollWidth - 1;
        if (!edge) {
          e.preventDefault();
          strip.scrollLeft += e.deltaY;
        }
      },
      { passive: false }
    );
  return {
    index: build,
    update,
    open,
    close,
    escape,
    toggle() {
      if (panel.hidden) open();
      else close();
    },
    search() {
      open();
      search.focus();
      search.select();
    },
    reading: () => !panel.hidden,
    state: () => ({
      view: !drawer.hidden ? 'queue' : panel.hidden ? 'player' : selected ? 'album' : 'collection',
      results: results.length,
      albums: albums.length,
      picks: c.mine().length
    })
  };
};
