// APPARITION: the planner off the main thread. Builds an object and lays out its deposits for one section (the same pure
// code the page would run: features.js, apparition-objects.js, apparition-drive.js), so no frame waits for it.
//   in:  { id, slug, doc? (the feature file, sent once per track), meta, si, h }
//   out: { id, si, h, built: {pos, shade, part, n, w, h, depth}, lay: {...typed arrays} }   (or { id, error })
/* global importScripts, NOBODY_VIS */
'use strict';
importScripts('features.js', 'apparition-objects.js', 'apparition-drive.js');
const tracks = new Map();
self.onmessage = (ev) => {
  const { id, slug, doc, meta, si, h } = ev.data;
  try {
    if (doc) tracks.set(slug, { F: NOBODY_VIS.features.wrap(doc), plan: null });
    const tr = tracks.get(slug);
    if (!tr) throw new Error('no feature file for ' + slug);
    if (!tr.plan) tr.plan = NOBODY_VIS.apparitionDrive.plan(tr.F, meta);
    if (tracks.size > 2) tracks.delete(tracks.keys().next().value);
    const sec = tr.plan.sections[si];
    const built = NOBODY_VIS.apparitionObjects.build(sec.object, h);
    const lay = NOBODY_VIS.apparitionDrive.layout(tr.F, tr.plan, si, built);
    const b = { pos: built.pos.slice(), shade: built.shade.slice(), part: built.part.slice(), n: built.n, w: built.w, h: built.h, depth: built.depth };
    const l = { n: lay.n, nR: lay.nR, point: lay.point, lockT: lay.lockT, kind: lay.kind, edge: lay.edge, hue: lay.hue, tone: lay.tone, theta: lay.theta, thetaRate: lay.thetaRate };
    self.postMessage({ id, si, h, built: b, lay: l }, [b.pos.buffer, b.shade.buffer, b.part.buffer, l.point.buffer, l.lockT.buffer, l.kind.buffer, l.edge.buffer, l.hue.buffer, l.tone.buffer, l.theta.buffer]);
  } catch (e) {
    self.postMessage({ id, error: String(e && e.message) });
  }
};
