// APPARITION v2: the object library. About two dozen recognisable physical things built from a few primitives (lathe
// profiles, swept tubes, boxes, tori, extruded outlines) and sampled to surface points, ordered bottom to top so a build
// reads like a printer head climbing the object. Pure data: no DOM, no WebGL, runs in node and in the page.
//
//   const O = NOBODY_VIS.apparitionObjects;
//   O.names                       every object name
//   O.tags(name)                  {heavy, bright, round, tall} each 0..1
//   O.build(name, n)              {pos: Float32Array(3n) x right, y up, z toward the viewer, shade: Float32Array(n),
//                                  part: Uint8Array(n) which of the object's parts each point is on, w, h, depth}  sorted by y ascending; back-facing points are dropped; same input, same output
globalThis.NOBODY_VIS = globalThis.NOBODY_VIS || {};
NOBODY_VIS.apparitionObjects = (() => {
  const { sin, cos, PI, sqrt, max, min, abs, hypot } = Math,
    tau = 2 * PI;
  function rng(seed) {
    let s = seed >>> 0 || 1;
    return () => {
      s = (Math.imul(s ^ (s >>> 15), 2246822507) + 0x9e3779b9) >>> 0;
      s = Math.imul(s ^ (s >>> 13), 3266489909) >>> 0;
      return ((s ^ (s >>> 16)) >>> 0) / 4294967296;
    };
  }
  const hashStr = (str) => Array.from(String(str)).reduce((s, c) => Math.imul(s ^ c.charCodeAt(0), 16777619) >>> 0, 2166136261);

  // ---- placement: scale, rotate x then y then z, translate; normals follow the rotation (and the inverse scale)
  function place(part, o = {}) {
    const [rx, ry, rz] = o.r || [0, 0, 0],
      [tx, ty, tz] = o.t || [0, 0, 0],
      [sx, sy, sz] = o.s || [1, 1, 1];
    const cx = cos(rx),
      sx_ = sin(rx),
      cy = cos(ry),
      sy_ = sin(ry),
      cz = cos(rz),
      sz_ = sin(rz);
    const rot = (x, y, z) => {
      let t = y * cx - z * sx_;
      z = y * sx_ + z * cx;
      y = t;
      t = x * cy + z * sy_;
      z = -x * sy_ + z * cy;
      x = t;
      t = x * cz - y * sz_;
      y = x * sz_ + y * cz;
      return [t, y, z];
    };
    return {
      area: part.area * ((sx + sy + sz) / 3) ** 2,
      boost: o.boost ?? part.boost ?? 1,
      at(a, b, c, out) {
        part.at(a, b, c, out);
        const p = rot(out[0] * sx, out[1] * sy, out[2] * sz);
        const n = rot(out[3] / sx, out[4] / sy, out[5] / sz);
        const l = hypot(n[0], n[1], n[2]) || 1;
        out[0] = p[0] + tx;
        out[1] = p[1] + ty;
        out[2] = p[2] + tz;
        out[3] = n[0] / l;
        out[4] = n[1] / l;
        out[5] = n[2] / l;
      }
    };
  }

  // ---- primitives. at(a, b, c, out): three uniforms in, position and normal out
  // a closed or open profile of [r, y]; smoothed with Catmull-Rom so a handful of points make a curve
  function curve2(points, sub = 6, sharp = false) {
    if (sharp) return points;
    const out = [],
      p = (i) => points[max(0, min(points.length - 1, i))];
    for (let i = 0; i < points.length - 1; i++) {
      const a = p(i - 1),
        b = p(i),
        c = p(i + 1),
        d = p(i + 2);
      for (let k = 0; k < sub; k++) {
        const t = k / sub,
          t2 = t * t,
          t3 = t2 * t;
        out.push(
          [0, 1].map(
            (j) => 0.5 * (2 * b[j] + (-a[j] + c[j]) * t + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t2 + (-a[j] + 3 * b[j] - 3 * c[j] + d[j]) * t3)
          )
        );
      }
    }
    out.push(points[points.length - 1]);
    return out;
  }
  function pick(cum, u) {
    let lo = 0,
      hi = cum.length - 1;
    while (lo < hi) {
      const m = (lo + hi) >> 1;
      if (cum[m] < u) lo = m + 1;
      else hi = m;
    }
    return lo;
  }
  // surface of revolution about y. profile runs bottom to top along the outside, then inward over the top (outward normals)
  function lathe(profile, o = {}) {
    const pts = curve2(profile, o.sub ?? 6, o.sharp),
      cum = [];
    let area = 0;
    for (let i = 0; i < pts.length - 1; i++) {
      const [r0, y0] = pts[i],
        [r1, y1] = pts[i + 1];
      area += tau * ((r0 + r1) / 2) * hypot(r1 - r0, y1 - y0) + 1e-9;
      cum.push(area);
    }
    return {
      area,
      at(a, b, c, out) {
        const i = pick(cum, a * area),
          lo = i ? cum[i - 1] : 0,
          f = (a * area - lo) / (cum[i] - lo || 1);
        const [r0, y0] = pts[i],
          [r1, y1] = pts[i + 1],
          r = r0 + (r1 - r0) * f,
          y = y0 + (y1 - y0) * f,
          th = tau * b,
          l = hypot(r1 - r0, y1 - y0) || 1,
          nr = (y1 - y0) / l,
          ny = -(r1 - r0) / l;
        out[0] = r * cos(th);
        out[1] = y;
        out[2] = r * sin(th);
        out[3] = nr * cos(th);
        out[4] = ny;
        out[5] = nr * sin(th);
      }
    };
  }
  // a tube swept along a 3D path; radius a number or [start, end]
  function tube(path, radius = 0.08, o = {}) {
    const rad = Array.isArray(radius) ? radius : [radius, radius];
    // Catmull-Rom through the points, then arc lengths
    const sub = o.sub ?? 8,
      P = [],
      q = (i) => path[max(0, min(path.length - 1, i))];
    for (let i = 0; i < path.length - 1; i++) {
      const a = q(i - 1),
        b = q(i),
        c = q(i + 1),
        d = q(i + 2);
      for (let k = 0; k < (o.straight ? 1 : sub); k++) {
        const t = o.straight ? 0 : k / sub,
          t2 = t * t,
          t3 = t2 * t;
        P.push([0, 1, 2].map((j) => 0.5 * (2 * b[j] + (-a[j] + c[j]) * t + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t2 + (-a[j] + 3 * b[j] - 3 * c[j] + d[j]) * t3)));
      }
    }
    P.push(path[path.length - 1]);
    const N = [],
      B = [],
      T = [],
      len = [0];
    for (let i = 0; i < P.length; i++) {
      const a = P[max(0, i - 1)],
        b = P[min(P.length - 1, i + 1)];
      let t = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
      const l = hypot(...t) || 1;
      t = t.map((v) => v / l);
      T.push(t);
      if (i) len.push(len[i - 1] + hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1], P[i][2] - P[i - 1][2]));
    }
    let n0 = abs(T[0][1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
    for (let i = 0; i < P.length; i++) {
      const t = T[i],
        d = n0[0] * t[0] + n0[1] * t[1] + n0[2] * t[2];
      let n = [n0[0] - d * t[0], n0[1] - d * t[1], n0[2] - d * t[2]];
      const l = hypot(...n) || 1;
      n = n.map((v) => v / l);
      N.push(n);
      B.push([t[1] * n[2] - t[2] * n[1], t[2] * n[0] - t[0] * n[2], t[0] * n[1] - t[1] * n[0]]);
      n0 = n;
    }
    const total = len[len.length - 1],
      cum = [];
    let area = 0;
    for (let i = 0; i < P.length - 1; i++) {
      const r = (rad[0] + (rad[1] - rad[0]) * (len[i] / total + len[i + 1] / total) * 0.5);
      area += tau * r * (len[i + 1] - len[i]) + 1e-9;
      cum.push(area);
    }
    return {
      area,
      at(a, b, c, out) {
        const i = pick(cum, a * area),
          lo = i ? cum[i - 1] : 0,
          f = (a * area - lo) / (cum[i] - lo || 1),
          s = (len[i] + (len[i + 1] - len[i]) * f) / total,
          r = rad[0] + (rad[1] - rad[0]) * s,
          ph = tau * b;
        const nn = [0, 1, 2].map((j) => N[i][j] + (N[i + 1][j] - N[i][j]) * f),
          bb = [0, 1, 2].map((j) => B[i][j] + (B[i + 1][j] - B[i][j]) * f);
        for (let j = 0; j < 3; j++) {
          const dir = nn[j] * cos(ph) + bb[j] * sin(ph);
          out[3 + j] = dir;
          out[j] = P[i][j] + (P[i + 1][j] - P[i][j]) * f + dir * r;
        }
      }
    };
  }
  function box(w, h, d) {
    const faces = [
      [h * d, 0],
      [h * d, 1],
      [w * d, 2],
      [w * d, 3],
      [w * h, 4],
      [w * h, 5]
    ];
    const area = 2 * (w * h + h * d + w * d),
      cum = [];
    let s = 0;
    for (const f of faces) cum.push((s += f[0]));
    return {
      area,
      at(a, b, c, out) {
        const f = pick(cum, a * area),
          u = b - 0.5,
          v = c - 0.5;
        const sign = f % 2 ? -1 : 1;
        out.fill(0);
        if (f < 2) {
          out[0] = sign * w * 0.5;
          out[1] = u * h;
          out[2] = v * d;
          out[3] = sign;
        } else if (f < 4) {
          out[0] = u * w;
          out[1] = sign * h * 0.5;
          out[2] = v * d;
          out[4] = sign;
        } else {
          out[0] = u * w;
          out[1] = v * h;
          out[2] = sign * d * 0.5;
          out[5] = sign;
        }
      }
    };
  }
  const sphere = (r) => ({
    area: 4 * PI * r * r,
    at(a, b, c, out) {
      const z = 2 * a - 1,
        q = sqrt(1 - z * z),
        th = tau * b;
      out[3] = q * cos(th);
      out[4] = z;
      out[5] = q * sin(th);
      out[0] = out[3] * r;
      out[1] = out[4] * r;
      out[2] = out[5] * r;
    }
  });
  // a ring about y (rotate to stand it up)
  const torus = (R, r) => ({
    area: 4 * PI * PI * R * r,
    at(a, b, c, out) {
      let v = tau * b;
      // thicker on the outside of the ring: keep the surface uniform
      for (let k = 0; k < 4 && c * (R + r) > R + r * cos(v); k++) v = tau * ((b * 7.31 + k * 0.37 + c) % 1);
      const u = tau * a;
      out[3] = cos(v) * cos(u);
      out[4] = sin(v);
      out[5] = cos(v) * sin(u);
      out[0] = (R + r * cos(v)) * cos(u);
      out[1] = r * sin(v);
      out[2] = (R + r * cos(v)) * sin(u);
    }
  });
  const disc = (r, r0 = 0, both = false) => ({
    area: PI * (r * r - r0 * r0) * (both ? 2 : 1),
    at(a, b, c, out) {
      const rr = sqrt(r0 * r0 + (r * r - r0 * r0) * a),
        th = tau * b,
        up = both && c < 0.5 ? -1 : 1;
      out[0] = rr * cos(th);
      out[1] = 0;
      out[2] = rr * sin(th);
      out[3] = 0;
      out[4] = up;
      out[5] = 0;
    }
  });
  // an extruded outline in the XY plane (z from -depth/2 to depth/2). rings[0] is the outside, the rest are holes.
  function prism(rings, depth, o = {}) {
    let minX = Infinity,
      maxX = -Infinity,
      minY = Infinity,
      maxY = -Infinity,
      per = 0,
      fill = 0;
    for (const ring of rings[0])
      (minX = min(minX, ring[0])), (maxX = max(maxX, ring[0])), (minY = min(minY, ring[1])), (maxY = max(maxY, ring[1]));
    const inside = (x, y) => {
      let c = false;
      for (const ring of rings)
        for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
          const [xi, yi] = ring[i],
            [xj, yj] = ring[j];
          if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c;
        }
      return c;
    };
    rings.forEach((ring, k) => {
      let a = 0;
      for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
        a += ring[j][0] * ring[i][1] - ring[i][0] * ring[j][1];
        per += hypot(ring[i][0] - ring[j][0], ring[i][1] - ring[j][1]);
      }
      fill += (k ? -1 : 1) * abs(a / 2);
    });
    const wallShare = (per * depth) / (per * depth + 2 * fill);
    const edges = [];
    let ecum = 0;
    const ecums = [];
    const outward = rings.map((ring, k) => {
      let a = 0;
      for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) a += ring[j][0] * ring[i][1] - ring[i][0] * ring[j][1];
      return (a > 0) === (k === 0) ? 1 : -1;
    });
    rings.forEach((ring, k) => {
      for (let i = 0; i < ring.length; i++) {
        const p = ring[i],
          q = ring[(i + 1) % ring.length],
          l = hypot(q[0] - p[0], q[1] - p[1]);
        ecum += l;
        edges.push({ p, q, l, cum: ecum, k });
        ecums.push(ecum);
      }
    });
    return {
      area: per * depth + 2 * fill,
      at(a, b, c, out) {
        if (a < wallShare) {
          const e = edges[pick(ecums, (a / wallShare) * ecum)],
            f = b;
          const dx = (e.q[0] - e.p[0]) / (e.l || 1),
            dy = (e.q[1] - e.p[1]) / (e.l || 1),
            s = outward[e.k];
          out[0] = e.p[0] + (e.q[0] - e.p[0]) * f;
          out[1] = e.p[1] + (e.q[1] - e.p[1]) * f;
          out[2] = (c - 0.5) * depth;
          out[3] = dy * s;
          out[4] = -dx * s;
          out[5] = 0;
        } else {
          // rejection sampling in the outline's box, with a small hash generator seeded by the three inputs
          let h = (Math.imul((b * 4294967296) >>> 0, 2654435761) ^ Math.imul((c * 4294967296) >>> 0, 2246822519)) >>> 0 || 1;
          const next = () => {
            h ^= h << 13;
            h >>>= 0;
            h ^= h >>> 17;
            h ^= h << 5;
            h >>>= 0;
            return h / 4294967296;
          };
          let x = minX + (maxX - minX) * b,
            y = minY + (maxY - minY) * c,
            tries = 0;
          while (!inside(x, y) && ++tries < 80) {
            x = minX + (maxX - minX) * next();
            y = minY + (maxY - minY) * next();
          }
          const seed = next();
          out[0] = x;
          out[1] = y;
          out[2] = (seed > 0.5 ? 0.5 : -0.5) * depth;
          out[3] = out[4] = 0;
          out[5] = out[2] > 0 ? 1 : -1;
        }
      }
    };
  }
  const circle = (cx, cy, r, n = 28, from = 0) => Array.from({ length: n }, (_, i) => [cx + r * cos(from + (tau * i) / n), cy + r * sin(from + (tau * i) / n)]);
  const mirror = (half) => half.concat(half.slice(0, -1).reverse().map(([x, y]) => [-x, y]));
  const arc = (cx, cy, r, a0, a1, n = 10) => Array.from({ length: n }, (_, i) => [cx + r * cos(a0 + ((a1 - a0) * i) / (n - 1)), cy + r * sin(a0 + ((a1 - a0) * i) / (n - 1))]);
  const ball = (r, o) => place(sphere(r), o);
  const bar = (a, b, r, o = {}) => tube([a, b], r, { straight: true, ...o });

  // ---- the objects. Each returns parts in a y-up frame; tags say how the object feels.
  const lib = {};
  const def = (name, tags, yaw, pitch, parts) => (lib[name] = { name, tags, yaw, pitch, parts });

  def('bell', { heavy: 0.95, bright: 0.45, round: 0.9, tall: 0.5 }, 0.3, 0.06, () => [
    lathe([[0.02, 1.35], [0.14, 1.3], [0.16, 1.05], [0.26, 0.98], [0.4, 0.7], [0.55, 0.3], [0.75, -0.1], [0.92, -0.45], [1.04, -0.62], [1.05, -0.7], [0.97, -0.7]]),
    lathe([[0.97, -0.7], [0.88, -0.66], [0.62, 0.1], [0.3, 0.8], [0.0, 0.9]], { sub: 4 }),
    place(torus(0.22, 0.045), { r: [PI / 2, 0, 0], t: [0, 1.55, 0] }),
    ball(0.17, { t: [0, -0.82, 0] }),
    bar([0, -0.7, 0], [0, 0.4, 0], 0.03)
  ]);
  def('vase', { heavy: 0.55, bright: 0.4, round: 1, tall: 0.7 }, 0.3, 0.12, () => [
    lathe([[0.0, -1.2], [0.5, -1.2], [0.58, -1.05], [0.82, -0.6], [0.95, -0.05], [0.8, 0.5], [0.42, 0.95], [0.27, 1.25], [0.34, 1.55], [0.52, 1.7], [0.5, 1.75], [0.36, 1.66], [0.2, 1.4], [0.0, 1.0]]),
    tube([[0.3, 1.35, 0], [0.75, 1.2, 0], [0.95, 0.6, 0], [0.78, 0.35, 0]], 0.07),
    tube([[-0.3, 1.35, 0], [-0.75, 1.2, 0], [-0.95, 0.6, 0], [-0.78, 0.35, 0]], 0.07)
  ]);
  def('lamp', { heavy: 0.4, bright: 0.9, round: 0.6, tall: 0.8 }, 0.3, 0.12, () => [
    lathe([[0, -1.3], [0.55, -1.3], [0.6, -1.2], [0.4, -1.05], [0.2, -0.75], [0.35, -0.35], [0.4, 0.0], [0.28, 0.4], [0.07, 0.6], [0.07, 0.85]]),
    lathe([[0.2, 0.88], [0.62, 0.85], [0.95, 0.35], [1.1, -0.05], [1.12, -0.1], [1.06, -0.1], [0.9, 0.3], [0.58, 0.8], [0.18, 0.84]], { sub: 4 }),
    ball(0.15, { t: [0, 1.0, 0] }),
    tube([[0.2, 0.7, 0], [0.34, 0.2, 0], [0.4, -0.2, 0]], 0.012, { straight: true }),
    ball(0.45, { t: [0, 0.3, 0], boost: 0.35 })
  ]);
  def('wineglass', { heavy: 0.1, bright: 1, round: 0.9, tall: 0.9 }, 0.2, 0.08, () => [
    lathe([[0.0, -1.5], [0.7, -1.5], [0.72, -1.44], [0.14, -1.34], [0.06, -1.0], [0.05, -0.4], [0.3, -0.18], [0.7, 0.3], [0.85, 0.85], [0.78, 1.35], [0.74, 1.4], [0.7, 1.35], [0.72, 0.9], [0.55, 0.4], [0.1, -0.1], [0.0, -0.12]]),
    place(disc(0.78), { t: [0, 0.75, 0], boost: 0.5 })
  ]);
  def('bottle', { heavy: 0.5, bright: 0.5, round: 0.8, tall: 1 }, 0.25, 0.08, () => [
    lathe([[0, -1.6], [0.5, -1.6], [0.58, -1.52], [0.58, 0.2], [0.5, 0.65], [0.26, 1.0], [0.2, 1.3], [0.21, 1.75], [0.27, 1.8], [0.27, 1.9], [0.2, 1.93], [0.0, 1.93]]),
    lathe([[0.585, -0.95], [0.585, -0.1], [0.55, -0.1], [0.55, -0.95]], { sharp: true }),
    place(disc(0.2), { t: [0, 1.94, 0] })
  ]);
  def('king', { heavy: 0.6, bright: 0.35, round: 0.7, tall: 0.9 }, 0.25, 0.12, () => [
    lathe([[0, -1.3], [0.75, -1.3], [0.78, -1.15], [0.6, -1.05], [0.36, -0.75], [0.25, -0.2], [0.2, 0.3], [0.45, 0.45], [0.5, 0.58], [0.25, 0.62], [0.25, 0.8], [0.62, 1.15], [0.55, 1.3], [0.3, 1.2], [0.0, 1.18]]),
    place(box(0.14, 0.62, 0.14), { t: [0, 1.62, 0] }),
    place(box(0.5, 0.14, 0.14), { t: [0, 1.7, 0] }),
    place(torus(0.46, 0.07), { r: [0, 0, 0], t: [0, 0.6, 0] })
  ]);
  def('trumpet', { heavy: 0.5, bright: 1, round: 0.6, tall: 0.1 }, 0.25, 0.1, () => [
    tube([[-1.9, 0.5, 0], [0.5, 0.5, 0], [0.95, 0.25, 0], [0.5, 0.0, 0], [-0.9, 0.0, 0], [-1.25, -0.25, 0], [-0.9, -0.5, 0], [0.9, -0.5, 0]], 0.065),
    place(lathe([[0.05, 0], [0.09, 0.4], [0.2, 0.75], [0.45, 1.05], [0.78, 1.3], [0.82, 1.32], [0.78, 1.3], [0.5, 0.9]], { sub: 5 }), { r: [0, 0, -PI / 2], t: [0.9, -0.5, 0] }),
    place(lathe([[0, 0], [0.1, 0], [0.12, 0.08], [0.06, 0.12], [0.06, 0.6], [0.1, 0.65], [0.0, 0.68]]), { t: [0.0, 0.5, 0], r: [0, 0, 0] }),
    ...[-0.35, 0, 0.35].map((x) => place(lathe([[0.12, -0.55], [0.12, 0.65], [0.15, 0.65], [0.15, 0.78], [0.0, 0.8]], { sharp: true }), { t: [x, -0.05, 0.0] })),
    ball(0.12, { t: [-1.95, 0.5, 0] })
  ]);
  def('teapot', { heavy: 0.6, bright: 0.55, round: 1, tall: 0.1 }, 0.35, 0.25, () => [
    lathe([[0, -0.75], [0.7, -0.75], [0.98, -0.5], [1.12, -0.05], [1.0, 0.45], [0.7, 0.72], [0.5, 0.78], [0.5, 0.68], [0.0, 0.68]]),
    lathe([[0.52, 0.78], [0.42, 0.86], [0.18, 0.98], [0.1, 1.05], [0.15, 1.08], [0.1, 1.2], [0.0, 1.22]], { sub: 5 }),
    ball(0.13, { t: [0, 1.27, 0] }),
    tube([[0.95, -0.25, 0], [1.4, 0.0, 0], [1.75, 0.5, 0], [2.0, 0.78, 0]], [0.2, 0.08]),
    tube([[-0.95, 0.5, 0], [-1.55, 0.55, 0], [-1.7, -0.05, 0], [-1.05, -0.4, 0]], 0.09)
  ]);
  def('key', { heavy: 0.3, bright: 0.8, round: 0.2, tall: 1 }, 0.55, 0.05, () => [
    prism([circle(0, 1.35, 0.52, 36), circle(0, 1.35, 0.3, 24)], 0.14),
    prism([[[-0.09, 0.82], [0.09, 0.82], [0.09, -1.5], [-0.09, -1.5]]], 0.14),
    prism([[[0.09, -1.5], [0.58, -1.5], [0.58, -1.14], [0.38, -1.14], [0.38, -1.0], [0.58, -1.0], [0.58, -0.78], [0.38, -0.78], [0.38, -0.64], [0.09, -0.64]]], 0.14),
    place(torus(0.2, 0.05), { r: [PI / 2, 0, 0], t: [0, 0.82, 0] })
  ]);
  def('gear', { heavy: 0.9, bright: 0.2, round: 0.8, tall: 0.3 }, 0.5, 0.1, () => {
    const out = [],
      teeth = 14;
    for (let i = 0; i < teeth; i++) {
      const a = (tau * i) / teeth,
        w = tau / teeth;
      for (const [da, r] of [[0.0, 0.78], [0.12, 0.78], [0.22, 1.0], [0.4, 1.0], [0.5, 0.78]]) out.push([r * cos(a + w * da * 1.0), r * sin(a + w * da * 1.0)]);
    }
    const holes = [circle(0, 0, 0.25, 22)];
    for (let i = 0; i < 6; i++) holes.push(circle(0.5 * cos((tau * i) / 6), 0.5 * sin((tau * i) / 6), 0.12, 12));
    return [prism([out, ...holes], 0.3), place(torus(0.3, 0.04), { r: [PI / 2, 0, 0], t: [0, 0, 0.15] })];
  });
  def('guitar', { heavy: 0.55, bright: 0.45, round: 0.5, tall: 1 }, 0.55, 0.04, () => {
    const body = mirror([[0, 0.25], [0.3, 0.22], [0.5, 0.0], [0.52, -0.22], [0.42, -0.42], [0.52, -0.7], [0.74, -1.0], [0.74, -1.32], [0.42, -1.55], [0.0, -1.58]]);
    return [
      prism([body, circle(0, -0.45, 0.2, 18)], 0.34),
      place(box(0.2, 1.7, 0.1), { t: [0, 1.1, 0.0] }),
      place(box(0.3, 0.44, 0.08), { t: [0, 2.15, 0] }),
      place(box(0.5, 0.08, 0.04), { t: [0, -1.2, 0.18] }),
      ...[-1, 1].flatMap((s) => [0, 1, 2].map((i) => place(box(0.12, 0.05, 0.05), { t: [s * 0.22, 2.0 + i * 0.12, 0] }))),
      ...[0.4, 0.62, 0.84, 1.04, 1.22, 1.38].map((y) => place(box(0.2, 0.025, 0.115), { t: [0, y, 0] }))
    ];
  });
  def('anchor', { heavy: 1, bright: 0.2, round: 0.3, tall: 0.8 }, 0.3, 0.04, () => [
    bar([0, 1.4, 0], [0, -1.15, 0], 0.075),
    place(torus(0.22, 0.05), { r: [PI / 2, 0, 0], t: [0, 1.66, 0] }),
    bar([-0.65, 1.0, 0], [0.65, 1.0, 0], 0.065),
    ball(0.11, { t: [-0.68, 1.0, 0] }),
    ball(0.11, { t: [0.68, 1.0, 0] }),
    tube([[0, -1.15, 0], [-0.35, -1.25, 0], [-0.8, -1.05, 0], [-1.0, -0.65, 0]], [0.08, 0.06]),
    tube([[0, -1.15, 0], [0.35, -1.25, 0], [0.8, -1.05, 0], [1.0, -0.65, 0]], [0.08, 0.06]),
    place(prism([[[-1.0, -0.62], [-1.28, -0.6], [-1.12, -0.82], [-0.85, -0.95]]], 0.1), { t: [0, 0, 0] }),
    place(prism([[[1.0, -0.62], [1.28, -0.6], [1.12, -0.82], [0.85, -0.95]]], 0.1), { t: [0, 0, 0] }),
    ball(0.12, { t: [0, -1.18, 0] })
  ]);
  def('chair', { heavy: 0.5, bright: 0.3, round: 0.1, tall: 0.7 }, 0.65, 0.2, () => {
    const L = (x, z, y0, y1) => place(box(0.1, y1 - y0, 0.1), { t: [x, (y0 + y1) / 2, z] });
    return [
      place(box(1.1, 0.1, 1.1), { t: [0, 0, 0] }),
      L(-0.5, -0.5, -1.0, 0), L(0.5, -0.5, -1.0, 0), L(-0.5, 0.5, -1.0, 0), L(0.5, 0.5, -1.0, 0),
      L(-0.5, -0.5, 0, 1.4), L(0.5, -0.5, 0, 1.4),
      place(box(1.0, 0.18, 0.06), { t: [0, 0.35, -0.5] }),
      place(box(1.0, 0.18, 0.06), { t: [0, 0.75, -0.5] }),
      place(box(1.1, 0.2, 0.08), { t: [0, 1.3, -0.5] }),
      place(box(0.06, 0.06, 1.0), { t: [-0.5, -0.6, 0] }),
      place(box(0.06, 0.06, 1.0), { t: [0.5, -0.6, 0] })
    ];
  });
  def('table', { heavy: 0.7, bright: 0.3, round: 0.2, tall: 0.1 }, 0.6, 0.3, () => {
    const L = (x, z) => place(box(0.14, 1.1, 0.14), { t: [x, -0.6, z] });
    return [
      place(box(2.3, 0.14, 1.3), { t: [0, 0, 0] }),
      L(-1.0, -0.5), L(1.0, -0.5), L(-1.0, 0.5), L(1.0, 0.5),
      place(box(2.0, 0.07, 0.07), { t: [0, -0.2, -0.5] }),
      place(box(2.0, 0.07, 0.07), { t: [0, -0.2, 0.5] }),
      place(box(0.07, 0.07, 1.0), { t: [-1.0, -0.2, 0] }),
      place(box(0.07, 0.07, 1.0), { t: [1.0, -0.2, 0] })
    ];
  });
  def('house', { heavy: 0.8, bright: 0.5, round: 0, tall: 0.3 }, 0.62, 0.22, () => {
    return [
      place(box(2.0, 1.3, 1.5), { t: [0, 0, 0] }),
      place(box(1.45, 0.07, 1.8), { r: [0, 0, 0.62], t: [-0.64, 1.02, 0] }),
      place(box(1.45, 0.07, 1.8), { r: [0, 0, -0.62], t: [0.64, 1.02, 0] }),
      place(prism([[[-0.97, 0.65], [0, 1.4], [0.97, 0.65]]], 0.05), { t: [0, 0, 0.78] }),
      place(prism([[[-0.97, 0.65], [0, 1.4], [0.97, 0.65]]], 0.05), { t: [0, 0, -0.78] }),
      place(box(0.3, 0.7, 0.3), { t: [0.5, 1.45, -0.3] }),
      place(box(0.42, 0.9, 0.05), { t: [-0.35, -0.2, 0.77] }),
      ball(0.035, { t: [-0.22, -0.22, 0.82] }),
      place(box(0.4, 0.4, 0.05), { t: [0.5, 0.12, 0.77] }),
      place(box(0.04, 0.4, 0.07), { t: [0.5, 0.12, 0.77] }),
      place(box(0.4, 0.04, 0.07), { t: [0.5, 0.12, 0.77] }),
      place(box(0.05, 0.4, 0.4), { t: [1.01, 0.12, 0.0] }),
      place(box(0.08, 0.08, 0.5), { t: [-0.35, -0.68, 0.98] })
    ];
  });
  def('lighthouse', { heavy: 0.85, bright: 0.65, round: 0.8, tall: 1 }, 0.3, 0.1, () => [
    lathe([[0, -1.8], [0.75, -1.8], [0.7, -1.4], [0.55, -0.4], [0.42, 0.7], [0.38, 1.3], [0.62, 1.4], [0.64, 1.5], [0.4, 1.5], [0.0, 1.5]], { sub: 3, sharp: false }),
    lathe([[0.32, 1.5], [0.32, 2.05], [0.35, 2.05], [0.35, 2.1], [0.0, 2.1]], { sharp: true }),
    lathe([[0.0, 2.1], [0.4, 2.08], [0.3, 2.25], [0.06, 2.45], [0.06, 2.55], [0.0, 2.55]], { sub: 4 }),
    ...[0, 1, 2, 3].map((i) => place(box(0.04, 0.55, 0.04), { t: [0.3 * cos((i * PI) / 2 + 0.3), 1.78, 0.3 * sin((i * PI) / 2 + 0.3)] })),
    place(torus(0.62, 0.03), { t: [0, 1.62, 0] }),
    place(box(0.28, 0.55, 0.1), { t: [0, -1.55, 0.7] }),
    ...[-0.8, 0.1].map((y) => place(torus(0.46 - (y + 0.8) * 0.13, 0.03), { t: [0, y, 0], boost: 1.4 })),
    ...[-0.2, 0.5].map((y) => place(box(0.08, 0.12, 0.05), { t: [0.33 - (y + 0.2) * 0.1, y, 0.46 - (y + 0.2) * 0.12] }))
  ]);
  def('bicycle', { heavy: 0.3, bright: 0.6, round: 0.7, tall: 0.1 }, 0.25, 0.04, () => {
    const W = (x) => [
      place(torus(0.85, 0.045), { r: [PI / 2, 0, 0], t: [x, 0, 0] }),
      place(torus(0.76, 0.02), { r: [PI / 2, 0, 0], t: [x, 0, 0], boost: 0.5 }),
      ball(0.1, { t: [x, 0, 0] }),
      ...Array.from({ length: 12 }, (_, i) => bar([x, 0, 0], [x + 0.78 * cos((tau * i) / 12), 0.78 * sin((tau * i) / 12), 0], 0.012))
    ];
    return [
      ...W(-1.35), ...W(1.35),
      bar([-1.35, 0, 0], [-0.25, 0, 0], 0.045),
      bar([-0.25, 0, 0], [-0.55, 0.95, 0], 0.05),
      bar([-0.55, 0.95, 0], [0.85, 0.95, 0], 0.05),
      bar([-0.25, 0, 0], [0.85, 0.95, 0], 0.055),
      bar([-1.35, 0, 0], [-0.55, 0.95, 0], 0.035),
      bar([0.85, 0.95, 0], [1.35, 0, 0], 0.05),
      bar([0.85, 0.95, 0], [0.75, 1.25, 0], 0.045),
      bar([0.75, 1.25, 0], [0.62, 1.3, -0.5], 0.04),
      bar([0.75, 1.25, 0], [0.62, 1.3, 0.5], 0.04),
      bar([-0.55, 0.95, 0], [-0.58, 1.25, 0], 0.04),
      place(box(0.45, 0.07, 0.16), { t: [-0.58, 1.3, 0] }),
      ball(0.15, { t: [-0.25, 0, 0], boost: 0.5 }),
      bar([-0.25, 0, 0], [-0.1, -0.22, 0.2], 0.03),
      place(box(0.25, 0.04, 0.12), { t: [-0.0, -0.25, 0.25] })
    ];
  });
  def('clock', { heavy: 0.35, bright: 0.85, round: 1, tall: 0.5 }, 0.3, 0.05, () => [
    place(torus(0.95, 0.09), { r: [PI / 2, 0, 0], t: [0, 0, 0.0] }),
    place(disc(0.95, 0, false), { r: [PI / 2, 0, 0], t: [0, 0, 0.22], boost: 0.45 }),
    place(lathe([[0.94, 0.12], [0.94, -0.3], [0.7, -0.4], [0.0, -0.4]], { sharp: true }), { r: [PI / 2, 0, 0], t: [0, 0, -0.1] }),
    ...[-1, 1].map((s) => place(lathe([[0.0, 0], [0.34, 0.05], [0.4, 0.2], [0.34, 0.34], [0.0, 0.36]], { sub: 4 }), { r: [0, 0, s * 0.5], t: [s * 0.62, 1.05, 0] })),
    bar([0, 1.0, 0], [0, 1.4, 0], 0.03),
    place(box(0.1, 0.08, 0.12), { t: [0, 1.4, 0] }),
    ...Array.from({ length: 12 }, (_, i) => place(box(0.06, i % 3 ? 0.12 : 0.22, 0.05), { boost: 3, r: [0, 0, (-tau * i) / 12], t: [0.78 * sin((tau * i) / 12), 0.78 * cos((tau * i) / 12), 0.14] })),
    place(box(0.08, 0.62, 0.05), { r: [0, 0, -0.5], t: [0.14, 0.27, 0.16], boost: 3 }),
    place(box(0.07, 0.78, 0.05), { r: [0, 0, 0.9], t: [-0.3, 0.2, 0.17], boost: 3 }),
    ball(0.08, { t: [0, 0, 0.2] }),
    bar([-0.6, -0.9, -0.1], [-0.8, -1.25, 0], 0.07),
    bar([0.6, -0.9, -0.1], [0.8, -1.25, 0], 0.07)
  ]);
  def('telephone', { heavy: 0.6, bright: 0.4, round: 0.5, tall: 0.2 }, 0.5, 0.3, () => [
    place(lathe([[0, -0.55], [1.2, -0.55], [1.3, -0.4], [1.0, 0.05], [0.7, 0.2], [0.0, 0.3]], { sub: 5 }), { s: [1, 1, 0.82] }),
    place(torus(0.5, 0.05), { r: [0.35, 0, 0], t: [0, 0.2, 0.28] }),
    place(disc(0.44, 0, false), { r: [0.35, 0, 0], t: [0, 0.22, 0.29] }),
    ...Array.from({ length: 10 }, (_, i) => place(torus(0.075, 0.025), { r: [0.35, 0, 0], t: [0.34 * cos(0.6 + (i * tau * 0.8) / 10), 0.2 + 0.34 * sin(0.6 + (i * tau * 0.8) / 10) * cos(0.35), 0.31 + 0.34 * sin(0.6 + (i * tau * 0.8) / 10) * sin(0.35)] })),
    tube([[-1.15, 0.55, 0], [-1.05, 0.95, 0], [-0.55, 1.2, 0], [0.55, 1.2, 0], [1.05, 0.95, 0], [1.15, 0.55, 0]], 0.13),
    ball(0.25, { t: [-1.12, 0.52, 0], s: [1, 1.3, 1] }),
    ball(0.25, { t: [1.12, 0.52, 0], s: [1, 1.3, 1] }),
    place(box(0.35, 0.3, 0.3), { t: [-1.0, 0.1, 0] }),
    place(box(0.35, 0.3, 0.3), { t: [1.0, 0.1, 0] }),
    tube([[1.3, -0.35, 0.2], [1.8, -0.7, 0.6], [1.4, -1.0, 0.9], [0.9, -0.95, 0.7]], 0.04)
  ]);
  def('cassette', { heavy: 0.4, bright: 0.5, round: 0.1, tall: 0.0 }, 0.45, 0.12, () => {
    const outline = [[-1.35, 0.9], [1.35, 0.9], [1.35, -0.9], [-1.35, -0.9]];
    return [
      prism([outline, circle(-0.55, 0.15, 0.3, 20), circle(0.55, 0.15, 0.3, 20), [[-0.3, 0.1], [0.3, 0.1], [0.3, 0.45], [-0.3, 0.45]], [[-1.2, 0.55], [-0.9, 0.55], [-0.9, 0.75], [-1.2, 0.75]]], 0.22),
      place(torus(0.3, 0.045), { r: [PI / 2, 0, 0], t: [-0.55, 0.15, 0.0] }),
      place(torus(0.3, 0.045), { r: [PI / 2, 0, 0], t: [0.55, 0.15, 0.0] }),
      place(torus(0.15, 0.04), { r: [PI / 2, 0, 0], t: [-0.55, 0.15, 0.0] }),
      place(torus(0.15, 0.04), { r: [PI / 2, 0, 0], t: [0.55, 0.15, 0.0] }),
      place(box(2.0, 0.04, 0.2), { t: [0, -0.55, 0.0], boost: 1 }),
      place(prism([[[-0.95, -0.9], [0.95, -0.9], [0.7, -0.55], [-0.7, -0.55]], circle(-0.5, -0.72, 0.07, 8), circle(0.5, -0.72, 0.07, 8)], 0.23)),
      ...[[-1.2, 0.75], [1.2, 0.75], [-1.2, -0.75], [1.2, -0.75]].map(([x, y]) => place(torus(0.05, 0.02), { r: [PI / 2, 0, 0], t: [x, y, 0.11] }))
    ];
  });
  def('speaker', { heavy: 0.85, bright: 0.2, round: 0.3, tall: 0.8 }, 0.55, 0.06, () => [
    place(box(1.4, 2.4, 1.0), { t: [0, 0, 0], boost: 0.55 }),
    place(torus(0.46, 0.05), { r: [PI / 2, 0, 0], t: [0, -0.4, 0.51], boost: 4 }),
    place(torus(0.3, 0.03), { r: [PI / 2, 0, 0], t: [0, -0.4, 0.51], boost: 4 }),
    place(lathe([[0.04, 0.1], [0.12, 0.05], [0.36, -0.05], [0.4, -0.05], [0.36, -0.04], [0.12, 0.03]], { sub: 3 }), { r: [PI / 2, 0, 0], t: [0, -0.4, 0.52], boost: 1.2 }),
    ball(0.1, { t: [0, -0.4, 0.52], s: [1, 1, 0.5] }),
    place(torus(0.2, 0.04), { r: [PI / 2, 0, 0], t: [0, 0.7, 0.51], boost: 4 }),
    place(torus(0.12, 0.03), { r: [PI / 2, 0, 0], t: [0, 0.7, 0.51], boost: 4 }),
    place(torus(0.15, 0.04), { r: [PI / 2, 0, 0], t: [0, -1.0, 0.51], boost: 4 }),
    place(box(1.5, 0.08, 1.1), { t: [0, 1.22, 0] }),
    place(box(1.5, 0.08, 1.1), { t: [0, -1.22, 0] })
  ]);
  def('rocket', { heavy: 0.5, bright: 0.8, round: 0.8, tall: 1 }, 0.35, 0.06, () => [
    lathe([[0, -1.5], [0.35, -1.5], [0.5, -1.15], [0.52, -1.0], [0.52, 0.5], [0.46, 1.0], [0.3, 1.5], [0.12, 1.95], [0.0, 2.1]], { sub: 6 }),
    lathe([[0.18, -1.5], [0.32, -1.62], [0.3, -1.85], [0.22, -1.82], [0.14, -1.55]], { sub: 4 }),
    place(torus(0.2, 0.06), { r: [PI / 2, 0, 0], t: [0, 0.4, 0.5], s: [1, 1, 0.5] }),
    place(disc(0.2), { r: [PI / 2, 0, 0], t: [0, 0.4, 0.52], boost: 0.5 }),
    ...[0, 2.09, 4.19].map((a) =>
      place(prism([[[0.45, -0.4], [1.1, -1.4], [1.1, -1.7], [0.45, -1.2]]], 0.08), { r: [0, a + 0.25, 0] })
    ),
    place(torus(0.51, 0.03), { t: [0, -0.9, 0] }),
    place(torus(0.5, 0.03), { t: [0, 0.8, 0] })
  ]);
  def('hand', { heavy: 0.15, bright: 0.6, round: 0.4, tall: 0.9 }, 0.2, 0.05, () => {
    const finger = (x, y, ang, len, r) => {
      const dx = sin(ang),
        dy = cos(ang);
      const pts = [[x, y, 0], [x + dx * len * 0.42, y + dy * len * 0.42, 0.05], [x + dx * len * 0.74, y + dy * len * 0.74, 0.05], [x + dx * len, y + dy * len, 0.02]];
      return [tube(pts, [r, r * 0.8]), ball(r * 0.8, { t: pts[3] })];
    };
    return [
      place(box(1.25, 1.2, 0.34), { t: [0, -0.1, 0] }),
      place(box(0.95, 0.9, 0.3), { t: [0, -1.0, 0] }),
      ...finger(-0.5, 0.45, -0.13, 1.2, 0.12),
      ...finger(-0.17, 0.5, -0.03, 1.4, 0.125),
      ...finger(0.17, 0.5, 0.05, 1.3, 0.12),
      ...finger(0.5, 0.45, 0.2, 1.0, 0.105),
      ...finger(0.55, -0.35, 1.0, 1.0, 0.14),
      place(box(0.2, 0.2, 0.2), { t: [0.4, -0.1, 0.0], boost: 0.1 })
    ];
  });
  def('bulb', { heavy: 0.15, bright: 1, round: 1, tall: 0.6 }, 0.25, 0.06, () => [
    lathe([[0.0, 1.5], [0.4, 1.46], [0.75, 1.2], [0.92, 0.75], [0.86, 0.25], [0.62, -0.15], [0.48, -0.5], [0.46, -0.62], [0.42, -0.64]]),
    lathe(
      [[0.46, -0.62], [0.5, -0.7], [0.4, -0.78], [0.5, -0.86], [0.4, -0.94], [0.5, -1.02], [0.4, -1.1], [0.5, -1.18], [0.42, -1.26], [0.3, -1.38], [0.2, -1.4], [0.0, -1.4]],
      { sharp: true }
    ),
    tube([[-0.12, -0.55, 0], [-0.12, 0.2, 0], [-0.3, 0.7, 0], [-0.1, 0.85, 0], [0.1, 0.7, 0], [0.3, 0.85, 0], [0.12, 0.2, 0], [0.12, -0.55, 0]], 0.02, { straight: true })
  ]);
  def('hourglass', { heavy: 0.4, bright: 0.5, round: 0.7, tall: 1 }, 0.3, 0.1, () => [
    place(disc(0.95), { t: [0, 1.5, 0] }),
    lathe([[0, 1.45], [0.95, 1.45], [0.95, 1.55], [0.0, 1.55]], { sharp: true }),
    lathe([[0, -1.55], [0.95, -1.55], [0.95, -1.45], [0.0, -1.45]], { sharp: true }),
    lathe([[0.1, 1.45], [0.62, 1.2], [0.7, 0.7], [0.5, 0.25], [0.08, 0.04], [0.08, -0.04], [0.5, -0.25], [0.7, -0.7], [0.62, -1.2], [0.1, -1.45]], { sub: 7 }),
    ...[0.2, 2.3, 4.4].map((a) => bar([0.82 * cos(a), -1.5, 0.82 * sin(a)], [0.82 * cos(a), 1.5, 0.82 * sin(a)], 0.045)),
    lathe([[0.0, -1.38], [0.5, -1.35], [0.62, -1.2], [0.5, -0.95], [0.3, -0.85], [0.06, -0.8], [0.0, -0.74]], { sub: 4 }),
    lathe([[0.0, 0.7], [0.2, 0.68], [0.5, 0.63], [0.55, 0.55], [0.0, 0.6]], { sub: 4, sharp: true })
  ]);
  def('candle', { heavy: 0.2, bright: 0.9, round: 0.8, tall: 1 }, 0.25, 0.1, () => [
    lathe([[0, -1.4], [0.8, -1.4], [0.85, -1.3], [0.6, -1.2], [0.2, -0.95], [0.12, -0.5], [0.2, -0.35], [0.45, -0.3], [0.5, -0.2], [0.42, -0.12], [0.0, -0.1]]),
    lathe([[0.32, -0.12], [0.34, 0.9], [0.3, 0.98], [0.0, 1.0]], { sub: 3 }),
    tube([[0, 0.98, 0], [0.02, 1.08, 0]], 0.012, { straight: true }),
    lathe([[0.0, 1.03], [0.14, 1.2], [0.15, 1.45], [0.06, 1.75], [0.0, 1.95], [0.0, 1.0]], { sub: 5 }),
    tube([[0.45, -0.2, 0], [0.7, -0.25, 0], [0.75, -0.5, 0], [0.55, -0.55, 0]], 0.03)
  ]);
  def('umbrella', { heavy: 0.2, bright: 0.4, round: 0.8, tall: 1 }, 0.25, 0.12, () => [
    lathe([[0.0, 1.5], [0.4, 1.46], [0.85, 1.25], [1.3, 0.85], [1.55, 0.5], [1.5, 0.4], [1.3, 0.5], [1.0, 0.4], [0.7, 0.5], [0.3, 0.45], [0.0, 0.45]], { sub: 5 }),
    bar([0, 1.6, 0], [0, -0.9, 0], 0.045),
    tube([[0, -0.9, 0], [0, -1.35, 0], [0.12, -1.6, 0], [0.4, -1.65, 0], [0.55, -1.4, 0]], 0.06),
    ...Array.from({ length: 8 }, (_, i) => {
      const a = (tau * i) / 8;
      return bar([0, 0.5, 0], [1.42 * cos(a), 0.42, 1.42 * sin(a)], 0.018);
    }),
    ball(0.07, { t: [0, 1.65, 0] })
  ]);

  const names = Object.keys(lib);
  const cache = new Map();
  // the view: a fixed three-quarter view, light from the upper left. Nothing about it ever moves.
  const light = (() => {
    const l = [-0.45, 0.7, 0.58],
      m = hypot(...l);
    return l.map((v) => v / m);
  })();
  function build(name, n) {
    const key = name + ':' + n;
    if (cache.has(key)) return cache.get(key);
    const o = lib[name];
    if (!o) throw new Error('no object ' + name);
    const parts = o.parts(),
      rand = rng(hashStr(name));
    let total = 0;
    const weights = parts.map((p) => (total += p.area * (p.boost ?? 1)));
    // sample, rotate to the view, drop what faces away; oversample until n points survive
    const cy = cos(o.yaw),
      sy = sin(o.yaw),
      cp = cos(o.pitch),
      sp = sin(o.pitch);
    const view = (x, y, z) => {
      let t = x * cy + z * sy;
      z = -x * sy + z * cy;
      x = t;
      t = y * cp - z * sp;
      z = y * sp + z * cp;
      return [x, t, z];
    };
    const pos = new Float32Array(n * 3),
      nor = new Float32Array(n * 3),
      partOf = new Uint8Array(n),
      out = new Float32Array(6);
    let have = 0,
      guard = 0;
    while (have < n && guard++ < 40 * n) {
      const idx = pick(weights, rand() * total),
        p = parts[idx];
      if (p.boost === 0) continue;
      p.at(rand(), rand(), rand(), out);
      const P = view(out[0], out[1], out[2]),
        N = view(out[3], out[4], out[5]);
      if (N[2] < -0.12) continue;
      pos.set(P, have * 3);
      nor.set(N, have * 3);
      partOf[have] = min(255, idx);
      have++;
    }
    // bounds, then order by height with a little jitter so layers have grain
    let x0 = Infinity,
      x1 = -Infinity,
      y0 = Infinity,
      y1 = -Infinity,
      z0 = Infinity,
      z1 = -Infinity;
    for (let i = 0; i < have; i++) {
      x0 = min(x0, pos[i * 3]);
      x1 = max(x1, pos[i * 3]);
      y0 = min(y0, pos[i * 3 + 1]);
      y1 = max(y1, pos[i * 3 + 1]);
      z0 = min(z0, pos[i * 3 + 2]);
      z1 = max(z1, pos[i * 3 + 2]);
    }
    const order = Array.from({ length: have }, (_, i) => i).sort((a, b) => pos[a * 3 + 1] + (rand() - 0.5) * 0.012 - (pos[b * 3 + 1] + (rand() - 0.5) * 0.012));
    const res = { pos: new Float32Array(have * 3), shade: new Float32Array(have), part: new Uint8Array(have), n: have, w: x1 - x0, h: y1 - y0, depth: z1 - z0 };
    order.forEach((src, i) => {
      res.pos[i * 3] = pos[src * 3] - (x0 + x1) / 2;
      res.pos[i * 3 + 1] = pos[src * 3 + 1] - (y0 + y1) / 2;
      res.pos[i * 3 + 2] = pos[src * 3 + 2] - (z0 + z1) / 2;
      res.part[i] = partOf[src];
      const d = nor[src * 3] * light[0] + nor[src * 3 + 1] * light[1] + nor[src * 3 + 2] * light[2];
      res.shade[i] = 0.3 + 0.7 * max(0, d) + 0.15 * max(0, 1 - abs(nor[src * 3 + 2]) * 2);
    });
    cache.set(key, res);
    if (cache.size > 6) cache.delete(cache.keys().next().value);
    return res;
  }
  return { names, tags: (name) => lib[name].tags, build, hash: hashStr, rng };
})();
