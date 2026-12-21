// APPARITION v2: the interface as bits. Everything the page shows is read from the real DOM and handed to the scene as a
// list of cells, each a set of dots on a pixel grid:
//   type and icons   every glyph and svg path, rasterised once and sampled, each dot weighted by how much ink it covers
//   frames           every visible border (all four sides or just one), and the rings of the transport buttons
//   fills            every panel, pill and rail that is not the page's own black, as a fine screen of faint dots
//   pictures         covers sampled pixel by pixel into coloured dots; the catalogue map read from its canvas
// The DOM stays where it is, transparent, for hit testing, keyboard, focus rings and screen readers. A cell is keyed by
// what it is and where it is, so a clock that changes one digit a second changes one cell. The pool is shared out so the
// type stays crisp first: a root (the player, the browser, an overlay) that holds too much coarsens on its own, and the
// surfaces share what is left.
window.Apparition = window.Apparition || {};
Apparition.bitsUI = function (opts) {
  'use strict';
  const { scene, roots, extra } = opts;
  const watched = opts.watch || roots;
  const dpr = () => Math.min(devicePixelRatio, 3);
  let pitch = 2, // device pixels between dots for lines, rings and bars
    scale = 1; // grows for a root that holds more than the pool can show
  const clampN = (x, lo, hi) => Math.min(hi, Math.max(lo, x));
  // on a plain screen type is sampled pixel for pixel and weighted by coverage (clean, antialiased); on a dense screen it
  // sets a grid of about a fourteenth of the font size, so the dots show up close
  const pitchFor = (fontCss) => {
    const d = dpr();
    return Math.max(1, Math.round(d < 1.5 ? clampN(fontCss / 30, 0.6, 1.3) * scale : clampN(fontCss / 15, 0.75, 1.6) * d * scale));
  };
  const dotOf = (p) => (p <= 1 ? 1 : 0.9 * p) / dpr();
  const colorOf = (s) => {
    const m = /rgba?\(([^)]+)\)/.exec(s || '');
    if (!m) return [1, 1, 1, 0];
    const v = m[1].split(/[ ,/]+/).filter(Boolean).map(Number);
    return [v[0] / 255, v[1] / 255, v[2] / 255, v[3] ?? 1];
  };
  const PAGE = [3 / 255, 4 / 255, 7 / 255];
  const sprite = document.createElement('canvas');
  const sg = sprite.getContext('2d', { willReadFrequently: true });
  const glyphs = new Map(),
    ascents = new Map(),
    fontIds = new Map(),
    pictures = new Map();
  const range = document.createRange();
  let enabled = true,
    dirty = true,
    last = 0,
    scrolling = false,
    scrollTimer,
    count = 0,
    disposed = false,
    watchSig = '';
  const stats = { scans: 0, scanMs: 0 };
  const fontId = (f) => fontIds.get(f) ?? (fontIds.set(f, fontIds.size), fontIds.size - 1);

  // sample the sprite on a grid of p device pixels: a dot where there is ink, weighted by how much of its cell is covered
  function sample(gx0, gy0, gx1, gy1, p) {
    const W = (gx0 + gx1) * p,
      data = sg.getImageData(0, 0, W, (gy0 + gy1) * p).data,
      pts = [],
      w = [];
    const lo = p === 1 ? 0.1 : 0.16;
    for (let gy = 0; gy < gy0 + gy1; gy++)
      for (let gx = 0; gx < gx0 + gx1; gx++) {
        let sum = 0;
        for (let y = 0; y < p; y++) for (let x = 0; x < p; x++) sum += data[((gy * p + y) * W + gx * p + x) * 4 + 3];
        const cov = sum / (p * p * 255);
        if (cov <= lo) continue;
        pts.push((gx - gx0) * p + p / 2, (gy - gy0) * p + p / 2);
        w.push(p === 1 ? Math.min(1, cov * 1.08) : Math.min(1, (cov - 0.1) / 0.5));
      }
    return { pts, w: Float32Array.from(w) };
  }
  // dots of one glyph, relative to the grid cell holding its origin, in device pixels
  function glyph(font, ch, phx, phy, p) {
    const key = fontId(font) + '|' + ch + '|' + phx + '|' + phy + '|' + p;
    let gl = glyphs.get(key);
    if (gl) return gl;
    sg.font = font;
    const m = sg.measureText(ch);
    const left = Math.ceil(m.actualBoundingBoxLeft) + 2,
      right = Math.ceil(m.actualBoundingBoxRight) + 2,
      asc = Math.ceil(m.actualBoundingBoxAscent) + 2,
      desc = Math.ceil(m.actualBoundingBoxDescent) + 2;
    const gx0 = Math.ceil(left / p) + 1,
      gy0 = Math.ceil(asc / p) + 1,
      gx1 = Math.ceil((right + p) / p) + 1,
      gy1 = Math.ceil((desc + p) / p) + 1;
    sprite.width = (gx0 + gx1) * p;
    sprite.height = (gy0 + gy1) * p;
    sg.font = font;
    sg.textBaseline = 'alphabetic';
    sg.fillStyle = '#fff';
    sg.fillText(ch, gx0 * p + phx, gy0 * p + phy);
    gl = sample(gx0, gy0, gx1, gy1, p);
    glyphs.set(key, gl);
    if (glyphs.size > 6000) glyphs.delete(glyphs.keys().next().value);
    return gl;
  }
  function ascent(font) {
    let a = ascents.get(font);
    if (a == null) {
      sg.font = font;
      const m = sg.measureText('x');
      const px = parseFloat(font.match(/([\d.]+)px/)[1]);
      a = [m.fontBoundingBoxAscent ?? 0.8 * px, m.fontBoundingBoxDescent ?? 0.2 * px];
      ascents.set(font, a);
    }
    return a;
  }
  // place one glyph: origin (css x, css baseline y) -> dots in css px appended to out
  function emit(out, font, ch, x, base, rgba, p) {
    const d = dpr(),
      ox = Math.round(x * d),
      oy = Math.round(base * d),
      gx = Math.floor(ox / p) * p,
      gy = Math.floor(oy / p) * p;
    const gl = glyph(font, ch, ox - gx, oy - gy, p);
    if (!gl.pts.length) return;
    const pts = new Float32Array(gl.pts.length);
    for (let i = 0; i < gl.pts.length; i += 2) {
      pts[i] = (gx + gl.pts[i]) / d;
      pts[i + 1] = (gy + gl.pts[i + 1]) / d;
    }
    out.push({ key: 't|' + p + '|' + fontId(font) + ch + '|' + ox + ',' + oy + '|' + rgba.join(','), pts, w: gl.w, rgb: rgba, ver: 0, size: dotOf(p) });
  }
  const fontOf = (st) => `${st.fontStyle === 'italic' ? 'italic ' : ''}${st.fontWeight} ${parseFloat(st.fontSize) * dpr()}px ${st.fontFamily}`;
  const visible = (st) => st.display !== 'none' && st.visibility !== 'hidden' && parseFloat(st.opacity) > 0.05;

  // snap a point to the dot grid (css in, css out)
  const snapTo = (x, y, pd) => {
    const d = dpr();
    return [(Math.floor((x * d) / pd) * pd + pd / 2) / d, (Math.floor((y * d) / pd) * pd + pd / 2) / d];
  };
  const snap = (x, y) => snapTo(x, y, pitch);
  // dots along a path of points, one every `step` css px, snapped to the grid and unique
  function along(points, step, closed) {
    const seen = new Set(),
      out = [];
    const n = points.length;
    for (let i = 0; i < (closed ? n : n - 1); i++) {
      const a = points[i],
        b = points[(i + 1) % n],
        len = Math.hypot(b[0] - a[0], b[1] - a[1]),
        k = Math.max(1, Math.round(len / step));
      for (let j = 0; j < k; j++) {
        const q = snap(a[0] + ((b[0] - a[0]) * j) / k, a[1] + ((b[1] - a[1]) * j) / k),
          id = q[0] + ',' + q[1];
        if (!seen.has(id)) (seen.add(id), out.push(q[0], q[1]));
      }
    }
    if (!closed && n > 1) {
      const q = snap(points[n - 1][0], points[n - 1][1]);
      if (!seen.has(q[0] + ',' + q[1])) out.push(q[0], q[1]);
    }
    return Float32Array.from(out);
  }
  const step = () => (pitch * 1.0) / dpr();
  function ring(cx, cy, r, from = 0, to = Math.PI * 2) {
    const n = Math.max(12, Math.round((r * Math.abs(to - from)) / step()));
    const pts = [];
    for (let i = 0; i <= n; i++) pts.push([cx + r * Math.cos(from + ((to - from) * i) / n), cy + r * Math.sin(from + ((to - from) * i) / n)]);
    return along(pts, step(), Math.abs(to - from) >= Math.PI * 2 - 1e-6);
  }
  function roundRect(x, y, w, h, r) {
    r = Math.max(0, Math.min(r, w / 2, h / 2));
    const pts = [];
    const corner = (cx, cy, a0) => {
      for (let i = 0; i <= 6; i++) pts.push([cx + r * Math.cos(a0 + (i * Math.PI) / 12), cy + r * Math.sin(a0 + (i * Math.PI) / 12)]);
    };
    corner(x + w - r, y + r, -Math.PI / 2);
    corner(x + w - r, y + h - r, 0);
    corner(x + r, y + h - r, Math.PI / 2);
    corner(x + r, y + r, Math.PI);
    return along(pts, step(), true);
  }

  // an svg icon: its paths drawn once into the sprite and sampled
  function icon(svg, rect, rgba, out) {
    const d = dpr(),
      vb = (svg.getAttribute('viewBox') || '0 0 24 24').split(/[ ,]+/).map(Number),
      st = getComputedStyle(svg);
    const paths = Array.from(svg.querySelectorAll('path')).map((p) => p.getAttribute('d'));
    if (!paths.length) return;
    const p = pitchFor(rect.height * 0.55),
      ox = Math.round(rect.left * d),
      oy = Math.round(rect.top * d),
      gx = Math.floor(ox / p) * p,
      gy = Math.floor(oy / p) * p;
    const w = Math.round(rect.width * d),
      h = Math.round(rect.height * d);
    const filled = st.fill && st.fill !== 'none',
      sw = parseFloat(st.strokeWidth) || 1.7;
    const key = 'i|' + paths.join('') + '|' + w + 'x' + h + '|' + p + '|' + (ox - gx) + ',' + (oy - gy) + '|' + (filled ? 1 : 0);
    let gl = glyphs.get(key);
    if (!gl) {
      const gx0 = 1,
        gy0 = 1,
        gx1 = Math.ceil((w + (ox - gx)) / p) + 1,
        gy1 = Math.ceil((h + (oy - gy)) / p) + 1;
      sprite.width = (gx0 + gx1) * p;
      sprite.height = (gy0 + gy1) * p;
      sg.save();
      sg.translate(gx0 * p + (ox - gx), gy0 * p + (oy - gy));
      sg.scale(w / vb[2], h / vb[3]);
      sg.translate(-vb[0], -vb[1]);
      sg.fillStyle = sg.strokeStyle = '#fff';
      sg.lineWidth = sw;
      sg.lineCap = sg.lineJoin = 'round';
      for (const dd of paths) {
        const path = new Path2D(dd);
        if (filled) sg.fill(path);
        sg.stroke(path);
      }
      sg.restore();
      gl = sample(gx0, gy0, gx1, gy1, p);
      glyphs.set(key, gl);
    }
    const o = new Float32Array(gl.pts.length);
    for (let i = 0; i < gl.pts.length; i += 2) {
      o[i] = (gx + gl.pts[i]) / d;
      o[i + 1] = (gy + gl.pts[i + 1]) / d;
    }
    out.push({ key: key + '|' + gx + ',' + gy + '|' + rgba.join(','), pts: o, w: gl.w, rgb: rgba, ver: 0, size: dotOf(p) });
  }

  // ---- surfaces: borders now, fills and pictures once the type has taken its share
  // a surface colour that differs from the page's own black (a fill on the page colour is the page)
  function fillColour(st) {
    let c = colorOf(st.backgroundColor);
    if (c[3] < 0.04 && st.backgroundImage && st.backgroundImage !== 'none') {
      const stops = Array.from(st.backgroundImage.matchAll(/rgba?\([^)]+\)/g), (m) => colorOf(m[0]));
      if (stops.length) {
        const a = stops.reduce((s, x) => s + x[3], 0) / stops.length;
        c = [0, 1, 2].map((i) => stops.reduce((s, x) => s + x[i] * x[3], 0) / Math.max(1e-6, a * stops.length));
        c.push(a);
      }
    }
    if (c[3] < 0.04) return null;
    let lift = 0;
    for (let i = 0; i < 3; i++) lift = Math.max(lift, Math.abs(c[i] * c[3] + PAGE[i] * (1 - c[3]) - PAGE[i]));
    return lift < 0.025 ? null : c;
  }
  function borders(el, st, rect, c, out) {
    const side = (s) => [parseFloat(st['border' + s + 'Width']) || 0, colorOf(st['border' + s + 'Color'])];
    const sides = { Top: side('Top'), Right: side('Right'), Bottom: side('Bottom'), Left: side('Left') };
    const shows = (s) => sides[s][0] > 0.4 && sides[s][1][3] > 0.03 && st['border' + s + 'Style'] !== 'none';
    const on = Object.keys(sides).filter(shows);
    if (!on.length) return;
    const lift = (c4) => [c4[0], c4[1], c4[2], Math.min(1, c4[3] * 1.9)];
    const id = Math.round(rect.left) + ',' + Math.round(rect.top) + ',' + Math.round(rect.width) + ',' + Math.round(rect.height) + '|' + pitch;
    if (on.length === 4 && on.every((s) => sides[s][1].join() === sides.Top[1].join())) {
      const b = sides.Top[0] / 2,
        r = parseFloat(st.borderTopLeftRadius) || 0;
      const pts = clipPts(roundRect(rect.left + b, rect.top + b, rect.width - 2 * b, rect.height - 2 * b, r), c);
      if (pts.length) out.push({ key: 'b|' + id + '|' + sides.Top[1].join(), pts, rgb: lift(sides.Top[1]), ver: 0, size: dotOf(pitch) });
      return;
    }
    for (const s of on) {
      const b = sides[s][0] / 2,
        L = rect.left + b,
        R = rect.right - b,
        T = rect.top + b,
        B = rect.bottom - b;
      const seg = { Top: [[L, T], [R, T]], Bottom: [[L, B], [R, B]], Left: [[L, T], [L, B]], Right: [[R, T], [R, B]] }[s];
      const pts = clipPts(along(seg, step(), false), c);
      if (pts.length) out.push({ key: 'b' + s[0] + '|' + id + '|' + sides[s][1].join(), pts, rgb: lift(sides[s][1]), ver: 0, size: dotOf(pitch) });
    }
  }
  function clipPts(pts, c) {
    const out = [];
    for (let i = 0; i < pts.length; i += 2) if (pts[i] >= c[0] && pts[i] <= c[2] && pts[i + 1] >= c[1] && pts[i + 1] <= c[3]) out.push(pts[i], pts[i + 1]);
    return out.length === pts.length ? pts : Float32Array.from(out);
  }
  const insideRound = (x, y, r, rad) => {
    if (rad <= 0) return true;
    const cx = x < r.left + rad ? r.left + rad : x > r.right - rad ? r.right - rad : x,
      cy = y < r.top + rad ? r.top + rad : y > r.bottom - rad ? r.bottom - rad : y;
    return (x - cx) ** 2 + (y - cy) ** 2 <= rad * rad;
  };
  // grid points of pitch pd (device px) inside a rect (clipped), honouring its corner radius
  function gridIn(rect, clip, rad, pd) {
    const d = dpr(),
      x0 = Math.max(rect.left, clip[0]),
      y0 = Math.max(rect.top, clip[1]),
      x1 = Math.min(rect.right, clip[2]),
      y1 = Math.min(rect.bottom, clip[3]);
    const pts = [];
    for (let gy = Math.ceil((y0 * d) / pd - 0.5); (gy * pd + pd / 2) / d < y1; gy++) {
      const y = (gy * pd + pd / 2) / d;
      if (y < y0) continue;
      for (let gx = Math.ceil((x0 * d) / pd - 0.5); (gx * pd + pd / 2) / d < x1; gx++) {
        const x = (gx * pd + pd / 2) / d;
        if (x >= x0 && insideRound(x, y, rect, rad)) pts.push(x, y);
      }
    }
    return pts;
  }
  // a picture's colours on a gw x gh grid over its box (object-fit: cover), cached per source and grid
  function picture(img, gw, gh) {
    const key = img.currentSrc + '|' + gw + 'x' + gh;
    let px = pictures.get(key);
    if (px !== undefined) return px;
    try {
      const iw = img.naturalWidth,
        ih = img.naturalHeight,
        k = Math.max(gw / iw, gh / ih),
        sw = gw / k,
        sh = gh / k;
      sprite.width = gw;
      sprite.height = gh;
      sg.imageSmoothingQuality = 'high';
      sg.drawImage(img, (iw - sw) / 2, (ih - sh) / 2, sw, sh, 0, 0, gw, gh);
      px = sg.getImageData(0, 0, gw, gh).data;
    } catch {
      px = null; // a cover from a host that does not allow reading it: drawn as a frame instead
    }
    pictures.set(key, px);
    if (pictures.size > 400) pictures.delete(pictures.keys().next().value);
    return px;
  }
  function pictureCell(job, P) {
    const d = dpr(),
      pd = Math.max(1, Math.round(P * d)),
      { el, rect, clip, rad } = job;
    const pts = gridIn(rect, clip, rad, pd);
    if (!pts.length) return null;
    const size = (pd * 0.92) / d;
    const cover = 0.92 * 0.92 * 0.9;
    const boost = Math.min(1.6, 1.05 / cover);
    if (job.kind === 'canvas') {
      // the canvas read through a small grid (one sprite pixel per dot), so a large map is never read in full
      const gx0 = Math.round((rect.left * d) / pd),
        gy0 = Math.round((rect.top * d) / pd),
        gw = Math.max(1, Math.round((rect.width * d) / pd)),
        gh = Math.max(1, Math.round((rect.height * d) / pd));
      let data;
      try {
        sprite.width = gw;
        sprite.height = gh;
        sg.imageSmoothingQuality = 'high';
        sg.drawImage(el, 0, 0, el.width, el.height, 0, 0, gw, gh);
        data = sg.getImageData(0, 0, gw, gh).data;
      } catch {
        return null;
      }
      const keep = [],
        cols = [];
      let h = 0;
      const lift = Math.min(2.4, boost * 1.6); // thin marks lose brightness when the grid averages them
      for (let i = 0; i < pts.length; i += 2) {
        const x = Math.min(gw - 1, Math.max(0, Math.floor((pts[i] * d) / pd) - gx0)),
          y = Math.min(gh - 1, Math.max(0, Math.floor((pts[i + 1] * d) / pd) - gy0)),
          o = (y * gw + x) * 4;
        const a = data[o + 3] / 255,
          r = (data[o] / 255) * a,
          g = (data[o + 1] / 255) * a,
          b = (data[o + 2] / 255) * a;
        if (Math.max(r, g, b) < 0.06) continue;
        keep.push(pts[i], pts[i + 1]);
        cols.push(Math.min(1, r * lift), Math.min(1, g * lift), Math.min(1, b * lift));
        h = (Math.imul(h, 31) + data[o] * 3 + data[o + 1] * 5 + data[o + 2] * 7 + i) >>> 0;
      }
      if (!keep.length) return null;
      return { key: 'cv|' + h + '|' + pd + '|' + Math.round(rect.left) + ',' + Math.round(rect.top), pts: Float32Array.from(keep), cols: Float32Array.from(cols), rgb: [1, 1, 1, 1], ver: 0, size };
    }
    // a cover: one colour per dot from the picture itself
    const gx0 = Math.round((rect.left * d) / pd),
      gy0 = Math.round((rect.top * d) / pd);
    const gw = Math.max(1, Math.round((rect.width * d) / pd)),
      gh = Math.max(1, Math.round((rect.height * d) / pd));
    const px = el.complete && el.naturalWidth ? picture(el, gw, gh) : null;
    if (!px) {
      if (el.complete && el.naturalWidth) el.dataset.bitsRaw = '1';
      return null;
    }
    const cols = new Float32Array((pts.length / 2) * 3);
    for (let i = 0, k = 0; i < pts.length; i += 2, k += 3) {
      const x = Math.min(gw - 1, Math.max(0, Math.floor((pts[i] * d) / pd) - gx0)),
        y = Math.min(gh - 1, Math.max(0, Math.floor((pts[i + 1] * d) / pd) - gy0)),
        o = (y * gw + x) * 4;
      cols[k] = Math.min(1, (px[o] / 255) * boost);
      cols[k + 1] = Math.min(1, (px[o + 1] / 255) * boost);
      cols[k + 2] = Math.min(1, (px[o + 2] / 255) * boost);
    }
    return { key: 'img|' + el.currentSrc + '|' + pd + '|' + [rect.left, rect.top, rect.width, rect.height, clip[1], clip[3]].map(Math.round), pts: Float32Array.from(pts), cols, rgb: [1, 1, 1, 1], ver: 0, size };
  }
  function fillCell(job, P) {
    const d = dpr();
    // a small solid mark (a handle, a rail, a cursor) is set as densely as type; a panel is a fine screen of faint dots
    const solid = job.area < 1600 || Math.min(job.rect.width, job.rect.height) < 7;
    const pd = solid ? Math.max(2, Math.round(1.5 * d)) : Math.max(2, Math.round(P * d));
    let pts = gridIn(job.rect, job.clip, job.rad, pd);
    if (!pts.length) return null;
    const size = (pd * (solid ? 0.9 : 0.5)) / d;
    // the dots are sparse: each is a little brighter than the panel, so the screen reads as the panel's tone, quieter
    const boost = solid ? 1 : 1.7;
    // and no screen under type: the letters sit on clean black, so nothing speckles between them
    if (!solid && inked) {
      const kept = [];
      for (let i = 0; i < pts.length; i += 2) if (!inked(pts[i], pts[i + 1])) kept.push(pts[i], pts[i + 1]);
      pts = kept;
      if (!pts.length) return null;
    }
    const c = job.rgba;
    const rgb = [Math.min(1, c[0] * boost), Math.min(1, c[1] * boost), Math.min(1, c[2] * boost), c[3]];
    return { key: 'f|' + pd + '|' + [job.rect.left, job.rect.top, job.rect.width, job.rect.height, job.clip[1], job.clip[3]].map(Math.round) + '|' + c.map((v) => v.toFixed(3)), pts: Float32Array.from(pts), rgb, ver: 0, size };
  }

  // ---- the walk
  function inClip(r, clip) {
    return r.right > clip[0] && r.left < clip[2] && r.bottom > clip[1] && r.top < clip[3];
  }
  function walk(el, clip, out, jobs) {
    if (el.nodeType !== 1 || el.hidden) return;
    const tag = el.tagName;
    if (/^(SCRIPT|STYLE|NOSCRIPT|VIDEO|AUDIO|OPTION)$/.test(tag) || el.dataset.bits === 'skip') return;
    const st = getComputedStyle(el);
    const isSvg = tag === 'svg' || el instanceof SVGSVGElement;
    if (!isSvg && !visible(st)) return;
    if (isSvg && (st.display === 'none' || parseFloat(st.opacity) < 0.05)) return;
    const rect = el.getBoundingClientRect();
    if (isSvg) {
      if (rect.width && inClip(rect, clip)) icon(el, rect, colorOf(st.color), out);
      return;
    }
    if (!rect.width && !rect.height && st.display !== 'contents') return;
    if (st.display !== 'contents' && !inClip(rect, clip)) return;
    const rad = parseFloat(st.borderTopLeftRadius) || 0;
    if (tag === 'IMG') {
      jobs.push({ kind: 'img', el, rect, clip, rad: /%/.test(st.borderTopLeftRadius) ? Math.min(rect.width, rect.height) * (rad / 100) : rad, area: rect.width * rect.height });
      return;
    }
    if (tag === 'CANVAS') {
      if (el.dataset.bits === 'canvas') jobs.push({ kind: 'canvas', el, rect, clip, rad: 0, area: rect.width * rect.height });
      return;
    }
    // the panel's own fill and frame
    const fill = fillColour(st);
    if (fill) jobs.push({ kind: 'fill', rect, clip, rad: /%/.test(st.borderTopLeftRadius) ? Math.min(rect.width, rect.height) / 2 : rad, rgba: fill, area: rect.width * rect.height });
    const mode = el.dataset.bits;
    if (mode === 'ring' || mode === 'box') {
      const rgba = colorOf(st.color);
      const r = mode === 'ring' ? Math.min(rect.width, rect.height) / 2 : rad || 8;
      out.push({ key: 'r|' + mode + '|' + [rect.left, rect.top, rect.width, rect.height].map(Math.round) + '|' + pitch + '|' + rgba, pts: roundRect(rect.left + 1, rect.top + 1, rect.width - 2, rect.height - 2, r), rgb: rgba, ver: 0, size: dotOf(pitch) });
    } else borders(el, st, rect, clip, out);
    let c = clip;
    if (st.overflowX !== 'visible' || st.overflowY !== 'visible') {
      c = [Math.max(clip[0], rect.left), Math.max(clip[1], rect.top), Math.min(clip[2], rect.right), Math.min(clip[3], rect.bottom)];
      if (c[0] >= c[2] || c[1] >= c[3]) return;
    }
    if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') {
      const type = el.type;
      if (tag === 'SELECT' || /^(text|search|email|url|)$/.test(type)) field(el, st, rect, c, out);
      return;
    }
    const font = fontOf(st),
      rgba = colorOf(st.color),
      fp = pitchFor(parseFloat(st.fontSize));
    let clipped = false,
      lastRight = 0,
      lastBase = 0;
    for (const n of el.childNodes) {
      if (n.nodeType === 3) {
        const text = n.nodeValue;
        if (!text.trim()) continue;
        const upper = st.textTransform === 'uppercase';
        for (let i = 0; i < text.length; i++) {
          const ch = text[i];
          if (/\s/.test(ch)) continue;
          range.setStart(n, i);
          range.setEnd(n, i + 1);
          const r = range.getBoundingClientRect();
          if (!r.width || !r.height) continue;
          if (!inClip(r, c) || r.right > c[2] + 0.5 || r.left < c[0] - 0.5) {
            clipped = true;
            continue;
          }
          const asc = ascent(font)[0] / dpr();
          emit(out, font, upper ? ch.toUpperCase() : ch, r.left, r.top + asc, rgba, fp);
          lastRight = r.right;
          lastBase = r.top + asc;
        }
      } else if (n.nodeType === 1) walk(n, c, out, jobs);
    }
    if (clipped && st.textOverflow === 'ellipsis' && lastBase) {
      for (let k = 0; k < 3; k++) emit(out, font, '.', lastRight + 1 + k * (parseFloat(st.fontSize) * 0.3), lastBase, rgba, fp);
    }
  }
  // ---- editable fields: the dots follow the control as it is now (value, horizontal scroll), clipped at both edges of
  // its text box, so what the dots say is exactly what the field holds where the field shows it. The native control stays
  // underneath, transparent, with its own caret and selection. Placeholder text is drawn dimmed when the field is empty.
  function field(el, st, rect, c, out) {
    const select = el.tagName === 'SELECT',
      value = select ? el.selectedOptions[0]?.text || '' : el.value,
      text = value || (select ? '' : el.placeholder || '');
    const rgba = colorOf(st.color);
    if (!value) rgba[3] *= 0.6;
    const d = dpr(),
      font = fontOf(st),
      [asc, desc] = ascent(font),
      fp = pitchFor(parseFloat(st.fontSize));
    const left = rect.left + parseFloat(st.borderLeftWidth) + parseFloat(st.paddingLeft),
      right = rect.right - parseFloat(st.borderRightWidth) - parseFloat(st.paddingRight),
      base = rect.top + rect.height / 2 + (asc - desc) / 2 / d;
    const box = [Math.max(c[0], left), c[1], Math.min(c[2], right), c[3]];
    if (box[0] >= box[2]) return;
    sg.font = font;
    sg.letterSpacing = st.letterSpacing === 'normal' ? '0px' : parseFloat(st.letterSpacing) * d + 'px';
    const scroll = select || !value ? 0 : el.scrollLeft;
    const upper = st.textTransform === 'uppercase';
    const tag = 'in|' + (el.id || el.getAttribute('aria-label') || '') + '|';
    for (let i = 0; i < text.length; i++) {
      if (/\s/.test(text[i])) continue;
      const x = left - scroll + sg.measureText(text.slice(0, i)).width / d,
        w = sg.measureText(text[i]).width / d;
      if (x + w < box[0] || x > box[2]) continue;
      const before = out.length;
      emit(out, font, upper ? text[i].toUpperCase() : text[i], x, base, rgba, fp);
      // a letter cut by an edge keeps only its dots inside the box, as the field itself shows it
      for (let k = before; k < out.length; k++) {
        const o = x < box[0] || x + w > box[2] ? cutOut(out[k], [{ left: -1e9, right: box[0], top: -1e9, bottom: 1e9 }, { left: box[2], right: 1e9, top: -1e9, bottom: 1e9 }]) : out[k];
        out[k] = { ...o, key: tag + o.key, ch: text[i], at: i };
      }
    }
    sg.letterSpacing = '0px';
    fields.push(el);
  }
  // the fields drawn in the last pass, and what they looked like: a change to any (typing, deleting, a selection, Home or
  // End scrolling the line, a value set by code such as Escape clearing it) has the page read again
  let fields = [],
    fieldSig = '';
  const fieldState = () =>
    fields.map((f) => f.value + '\u0001' + f.scrollLeft + '\u0001' + (f.selectionStart ?? '') + ',' + (f.selectionEnd ?? '') + (document.activeElement === f ? '*' : '')).join('\u0002');
  const dots = (list) => list.reduce((a, o) => a + o.pts.length / 2, 0);
  // the dots of a cell that fall outside every rect (per-dot weights and colours kept in step)
  function cutOut(o, rects) {
    const keep = [];
    for (let i = 0; i < o.pts.length / 2; i++) {
      const x = o.pts[i * 2],
        y = o.pts[i * 2 + 1];
      if (!rects.some((b) => x >= b.left && x <= b.right && y >= b.top && y <= b.bottom)) keep.push(i);
    }
    if (keep.length === o.pts.length / 2) return o;
    const pts = new Float32Array(keep.length * 2),
      w = o.w && new Float32Array(keep.length),
      cols = o.cols && new Float32Array(keep.length * 3);
    keep.forEach((i, j) => {
      pts[j * 2] = o.pts[i * 2];
      pts[j * 2 + 1] = o.pts[i * 2 + 1];
      if (w) w[j] = o.w[i];
      if (cols) (cols[j * 3] = o.cols[i * 3]), (cols[j * 3 + 1] = o.cols[i * 3 + 1]), (cols[j * 3 + 2] = o.cols[i * 3 + 2]);
    });
    return { ...o, key: o.key + '|cut' + rects.map((b) => [b.left, b.top, b.right, b.bottom].map(Math.round).join(',')).join(';'), pts, w, cols };
  }
  // where the type and icons have ink: every dot of theirs marks its 2 px cell and the cells around it, so a fill keeps a
  // thin clear margin round each letter (no speckle between strokes, no plate behind the line)
  let inked = null;
  function inkTest(list) {
    const G = 2,
      ink = new Set();
    for (const o of list) {
      if (!/^(t|i)\|/.test(o.key)) continue;
      for (let i = 0; i < o.pts.length; i += 2) {
        const gx = Math.round(o.pts[i] / G),
          gy = Math.round(o.pts[i + 1] / G);
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) ink.add((gx + dx) * 65536 + (gy + dy));
      }
    }
    return (x, y) => ink.has(Math.round(x / G) * 65536 + Math.round(y / G));
  }
  // one pass over the page. The probe class shows the surfaces' real colours while they are read (in bits mode the DOM
  // surfaces are transparent); it is set and cleared in the same task, so nothing ever paints with it.
  function scan() {
    const d = dpr();
    const room = scene.capacity('dom') * 0.9; // headroom: slots released by the last change are still cooling
    if (room <= 0) return [];
    const body = document.body;
    fields = [];
    body.classList.add('ap-reading');
    try {
      const rs = roots();
      const scales = rs.map(() => 1),
        found = rs.map(() => null);
      const run = (i) => {
        scale = scales[i];
        pitch = Math.max(2, Math.round(1.5 * d * scale));
        const out = [],
          jobs = [];
        walk(rs[i], [0, 0, innerWidth, innerHeight], out, jobs);
        const under = !(opts.overlay && rs[i].matches(opts.overlay));
        for (const j of jobs) j.under = under;
        found[i] = { out, jobs, n: dots(out) };
      };
      rs.forEach((_, i) => run(i));
      // the type takes its share first; a root that holds too much (a long page, the terminal) coarsens on its own
      for (let attempt = 0; attempt < 10; attempt++) {
        const total = found.reduce((a, f) => a + f.n, 0);
        if (total <= room * 0.8) break;
        let big = -1;
        for (let i = 0; i < rs.length; i++) if (scales[i] < 4 && (big < 0 || found[i].n > found[big].n)) big = i;
        if (big < 0) break;
        scales[big] = Math.min(4, scales[big] * Math.min(1.6, Math.max(1.15, Math.sqrt(found[big].n / Math.max(1, room * 0.8 - (total - found[big].n))) * 1.05)));
        run(big);
      }
      scale = 1;
      pitch = Math.max(2, Math.round(1.5 * d));
      const out = found.flatMap((f) => f.out),
        jobs = found.flatMap((f) => f.jobs);
      let left = room - dots(out);
      inked = inkTest(out);
      // the surfaces share what is left: pictures (covers, the map) first, then the fills as a fine screen
      const pics = jobs.filter((j) => j.kind !== 'fill'),
        fills = jobs.filter((j) => j.kind === 'fill');
      const area = (list) => list.reduce((a, j) => a + Math.max(0, Math.min(j.rect.right, j.clip[2]) - Math.max(j.rect.left, j.clip[0])) * Math.max(0, Math.min(j.rect.bottom, j.clip[3]) - Math.max(j.rect.top, j.clip[1])), 0);
      const pa = area(pics),
        fa = area(fills);
      if (left > 0 && pa > 0) {
        const budget = fa > 0 ? left * 0.65 : left;
        const P = Math.max(d < 1.5 ? 2 : 1, Math.sqrt(pa / Math.max(1, budget)));
        if (P <= 14)
          for (const j of pics) {
            const cell = pictureCell(j, P);
            if (cell) cell.under = j.under;
            if (cell && cell.pts.length / 2 <= left) (out.push(cell), (left -= cell.pts.length / 2));
          }
      }
      if (left > 0 && fa > 0) {
        const P = Math.max(3, Math.sqrt(fa / Math.max(1, left)));
        if (P <= 16)
          for (const j of fills) {
            const cell = fillCell(j, P);
            if (cell) cell.under = j.under;
            if (cell && cell.pts.length / 2 <= left) (out.push(cell), (left -= cell.pts.length / 2));
          }
      }
      // an overlay (terminal, request form, page, help, themes) hides what is under it, as its opaque panel did
      const over = rs.filter((r) => opts.overlay && r.matches(opts.overlay)).map((r) => r.getBoundingClientRect());
      if (over.length) {
        const below = new Set(rs.flatMap((r, i) => (opts.overlay && r.matches(opts.overlay) ? [] : found[i].out)));
        for (let k = 0; k < out.length; k++) if (below.has(out[k]) || out[k].under) out[k] = cutOut(out[k], over);
        for (let k = out.length - 1; k >= 0; k--) if (!out[k] || !out[k].pts.length) out.splice(k, 1);
      }
      count = dots(out);
      fieldSig = fieldState();
      return out;
    } finally {
      body.classList.remove('ap-reading');
      mo.takeRecords();
    }
  }
  // the panels loose matter keeps out of
  function quiet() {
    const out = [];
    for (const r of roots()) {
      const b = r.getBoundingClientRect();
      if (b.width > 0 && b.height > 0 && b.bottom > 0 && b.top < innerHeight) out.push([b.left, b.top, b.right, b.bottom]);
    }
    return out.slice(0, 8);
  }
  // the pieces the walker cannot see (the wheel, the waveform, the frame round the object) come from the theme
  function tick(now) {
    if (!enabled || disposed) return;
    // roots mounted after the last look (the browser, the queue drawer) are watched as soon as they exist
    const sig = watched()
      .map((n) => n.className + (n.id || ''))
      .join('|');
    if (sig !== watchSig) observe();
    scene.quiet(scrolling ? [] : quiet());
    if (scrolling) return;
    if (fields.length && fieldState() !== fieldSig) dirty = true;
    if (dirty && now - last > 90) {
      const t0 = performance.now();
      const list = scan();
      stats.scanMs = +(performance.now() - t0).toFixed(1);
      stats.scans++;
      const ok = scene.setCells(list, 'dom');
      if (ok !== false) {
        dirty = false;
        last = now;
      }
    }
    let more = extra ? extra({ pitch, snap, snapTo, along, ring, roundRect, step: step(), dpr: dpr(), size: dotOf(pitch) }) : [];
    // the theme's own marks sit under an open overlay too
    const over = opts.overlay ? roots().filter((r) => r.matches(opts.overlay)).map((r) => r.getBoundingClientRect()) : [];
    if (over.length) more = more.map((o) => cutOut(o, over)).filter((o) => o.pts.length);
    scene.setCells(more, 'extra');
  }

  // any change re-reads the page, except an element's own style churn it asked to keep quiet (the spinning wheel) and
  // text written into something that is not shown (the station keeps hidden readouts up to date every frame)
  const mo = new MutationObserver((records) => {
    for (const r of records) {
      if (r.type === 'attributes') {
        if (!r.target.dataset?.bitsQuiet) return void (dirty = true);
        continue;
      }
      const el = r.target.nodeType === 1 ? r.target : r.target.parentElement;
      if (!el || !el.checkVisibility || el.checkVisibility()) return void (dirty = true);
    }
  });
  function observe() {
    mo.disconnect();
    const list = watched();
    watchSig = list.map((n) => n.className + (n.id || '')).join('|');
    for (const r of list) mo.observe(r, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['class', 'hidden', 'style', 'aria-pressed', 'aria-label', 'value', 'disabled', 'title', 'src', 'data-v'] });
    // the body's class says which view is up (browsing, console, full screen)
    mo.observe(document.body, { attributes: true, attributeFilter: ['class'] });
    dirty = true;
  }
  const mark = () => {
    if (!disposed) dirty = true;
  };
  // a cover that finishes loading is read on the next pass (load does not bubble: listen in the capture phase)
  const onLoad = (ev) => {
    if (ev.target?.tagName === 'IMG') mark();
  };
  const fonts = document.fonts;
  addEventListener('resize', mark);
  fonts?.addEventListener?.('loadingdone', mark);
  fonts?.ready?.then(mark);
  document.addEventListener('load', onLoad, true);
  // hover and focus change colours the observer cannot see
  const onPoint = (ev) => {
    const t = ev.target;
    if (t && t.nodeType === 1 && roots().some((r) => r.contains(t))) mark();
  };
  for (const type of ['pointerover', 'pointerout', 'focusin', 'focusout']) document.addEventListener(type, onPoint, true);
  const onScroll = (ev) => {
    const t = ev.target;
    if (!t || t.nodeType !== 1 || !roots().some((r) => r.contains(t))) return;
    // a text field scrolling its own line is drawn by field(); only lists and panels hand over to the plain page
    if (/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)) return void (dirty = true);
    if (!scrolling) {
      scrolling = true;
      document.body.classList.add('ap-scrolling');
      scene.setCells([], 'dom');
    }
    clearTimeout(scrollTimer);
    scrollTimer = setTimeout(() => {
      scrolling = false;
      document.body.classList.remove('ap-scrolling');
      dirty = true;
    }, 180);
  };
  document.addEventListener('scroll', onScroll, true);
  observe();
  return {
    tick,
    refresh() {
      if (!disposed) observe();
    },
    observe,
    // every cell dissolves, nothing re-forms until enable()
    disable() {
      if (!enabled) return;
      enabled = false;
      scene.setCells([], 'dom');
      scene.setCells([], 'extra');
      scene.quiet([]);
    },
    enable() {
      if (enabled) return;
      enabled = true;
      dirty = true;
    },
    get enabled() {
      return enabled;
    },
    count: () => count,
    stats: () => ({ ...stats }),
    pitch: () => pitch,
    dispose() {
      disposed = true;
      enabled = false;
      mo.disconnect();
      removeEventListener('resize', mark);
      fonts?.removeEventListener?.('loadingdone', mark);
      document.removeEventListener('load', onLoad, true);
      for (const type of ['pointerover', 'pointerout', 'focusin', 'focusout']) document.removeEventListener(type, onPoint, true);
      document.removeEventListener('scroll', onScroll, true);
      clearTimeout(scrollTimer);
      document.body.classList.remove('ap-scrolling', 'ap-reading');
      glyphs.clear();
      pictures.clear();
      sprite.width = sprite.height = 0;
    }
  };
};
