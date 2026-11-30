/* ═══════════════ Rotation kit (2026-11-30 RB design, Q2) ═══════════════
   Trace machinery shared by the self-balancing tree panes (avlFacts,
   rbFacts), on top of a bstFacts analysis:
   - buildGraphs: every node's links (and height / color / parent when the
     node has them) at each step, G[i]. A node missing from a step's mem (a
     detached subtree while a helper runs) keeps its last record — code that
     cannot reach it cannot change it;
   - trackLocals: the node-valued locals of chosen frames over time;
   - analyseRotations: each rotation's roles at its start (current /
     new_root / middle) and its freeze window (until every node of the tree
     at rotation start hangs from the root again, without a cycle);
   - rotationView: what a frame draws — the display set (frozen while a
     rotation runs), every link with new / path marks, links cut by the last
     line, the None chip for an empty middle, tags for detached nodes, and
     return chips resolved through G;
   - rotCaption: the line-by-line caption inside a rotation. */

import { isRef, attrsOf, py, h, snap, topId } from './hashShared.js';
import { nodeOf, parseKey } from './bstFacts.js';

export const SIDES = ['left', 'right'];
export const kk = (x) => h(x, 14);
export const escHtml = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
export const muted = (s) => `<span class="tp-cap-muted">${s}</span>`;
export const sameKey = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// Real height of a subtree from its links (cycle-safe along the path).
export function realH(G, o, path = new Set()) {
  if (!o || path.has(o) || !G.has(o)) return 0;
  path.add(o);
  const n = G.get(o);
  const r = 1 + Math.max(realH(G, n.left, path), realH(G, n.right, path));
  path.delete(o);
  return r;
}

// attrs: { h, color, parent } attribute names, each optional.
export function buildGraphs(F, attrs = {}) {
  const sh = F.shape;
  F.G = [];
  let prev = new Map();
  const ref = (v) => (isRef(v) ? String(v.ref) : null);
  for (const st of F.steps) {
    const nodes = st.mem && st.mem.nodes;
    const cur = new Map(prev);
    if (nodes && sh) {
      for (const [id, nd] of Object.entries(nodes)) {
        if (nd.t !== 'inst' || nd.cls !== sh.cls) continue;
        const a = attrsOf(nd);
        cur.set(id, {
          oid: id, key: a.get(sh.key), item: sh.item ? a.get(sh.item) : undefined,
          left: ref(a.get(sh.left)), right: ref(a.get(sh.right)),
          h: attrs.h ? a.get(attrs.h) : undefined,
          color: attrs.color ? a.get(attrs.color) : undefined,
          parent: attrs.parent ? ref(a.get(attrs.parent)) : undefined,
        });
      }
    }
    F.G.push(cur);
    prev = cur;
  }
}

// Every node of `set` hangs from the root, and there is no cycle.
export function whole(F, treeOid, i, set) {
  const t = snap(F, treeOid, i);
  if (!t) return false;
  const G = F.G[i];
  const seen = new Set();
  const path = new Set();
  let cyc = false;
  const walk = (o) => {
    if (!o || cyc) return;
    if (path.has(o)) { cyc = true; return; }
    if (seen.has(o) || !G.has(o)) return;
    seen.add(o); path.add(o);
    walk(G.get(o).left); walk(G.get(o).right);
    path.delete(o);
  };
  walk(t.root);
  return !cyc && set.every((o) => seen.has(o));
}

// A local of the innermost frame as a node oid (null = None, undefined = not a node).
export function localNode(F, i, name) {
  const st = F.steps[i];
  const r = st.mem && st.mem.roots && st.mem.roots[name];
  if (isRef(r)) return F.G[i].has(String(r.ref)) ? String(r.ref) : undefined;
  const v = st.locals ? st.locals[name] : undefined;
  if (v === null) return null;
  const k = parseKey(v, F.keyName);
  if (k === undefined) return undefined;
  for (const n of F.G[i].values()) if (sameKey(n.key, k)) return n.oid;
  return undefined;
}

// A returned value as a node oid via its key (null = None, undefined = not a node).
export function retOid(F, i, val) {
  if (val === null) return null;
  const k = parseKey(val, F.keyName);
  if (k === undefined) return undefined;
  for (const n of F.G[i].values()) if (sameKey(n.key, k)) return n.oid;
  return undefined;
}

// c.locals = [[step, { name: oid | null }]] for every call that `pick`
// accepts, recorded while that call is the innermost frame.
export function trackLocals(F, pick) {
  for (const c of F.calls.values()) if (pick(c)) c.locals = [];
  for (let i = 0; i < F.steps.length; i++) {
    const c = F.calls.get(topId(F.steps[i]));
    if (!c || !c.locals) continue;
    const m = {};
    for (const name of Object.keys(F.steps[i].locals || {})) {
      if (name === 'self') continue;
      const o = localNode(F, i, name);
      if (o !== undefined) m[name] = o;
    }
    c.locals.push([i, m]);
  }
}
export const lastLocals = (c, i) => {
  let m = null;
  for (const [s, x] of c.locals || []) { if (s > i) break; m = x; }
  return m || {};
};

export function analyseRotations(F) {
  const steps = F.steps;
  F.rots = new Map();
  for (const c of F.calls.values()) {
    if (c.kind !== 'rotR' && c.kind !== 'rotL') continue;
    const G0 = F.G[c.start];
    const dir = c.kind === 'rotR' ? 'right' : 'left';
    const up = dir === 'right' ? 'left' : 'right';    // side of current that holds new_root
    const inSide = dir === 'right' ? 'right' : 'left'; // side of new_root that holds middle
    const z = c.startNode || null;
    const zn = z && G0.get(z);
    const y = zn ? zn[up] : null;
    const yn = y && G0.get(y);
    const tree0 = snap(F, c.oid, c.start);
    const set = tree0 ? [...tree0.nodes.keys()] : [];
    let op = c;
    while (op.op !== null && F.calls.get(op.op)) op = F.calls.get(op.op);   // the outermost operation
    const limit = Math.min(steps.length, op.end + 1);
    let end = limit;
    for (let j = Math.max(c.start + 1, c.hasRet ? c.retAt : c.end); j < limit; j++) {
      if (whole(F, c.oid, j, set)) { end = j; break; }
    }
    F.rots.set(c.id, {
      c, dir, up, inSide, z, y, inner: yn ? yn[inSide] : null, tree0, set, start: c.start, end,
      zKey: zn ? zn.key : undefined, yKey: yn ? yn.key : undefined,
    });
  }
  trackLocals(F, (c) => F.rots.has(c.id) || !!c.locals);
}

export function activeRot(F, i, oid) {
  let best = null;
  for (const r of F.rots.values()) if (r.c.oid === oid && r.start <= i && i < r.end && (!best || r.start > best.start)) best = r;
  return best;
}

// Fills out.freeze / rot / display / extraNodes / links / cuts / nullChip,
// tags and marks for detached nodes, and return chips. Returns the active rotation.
export function rotationView(F, i, t, out, frames, rets) {
  const G = F.G[i];
  const Gp = i > 0 ? F.G[i - 1] : null;
  const r = activeRot(F, i, t.oid);
  const display = new Set(t.nodes.keys());
  out.freeze = null;
  out.rot = null;
  if (r) {
    out.freeze = { tree: r.tree0 };
    for (const o of r.set) display.add(o);
    out.rot = { pivot: r.z, dir: r.dir };
  }
  out.extraNodes = new Map();
  for (const o of display) {
    if (t.nodes.has(o)) continue;
    const n = G.get(o);
    if (n) out.extraNodes.set(o, { oid: o, key: n.key, item: n.item, hasItem: !!F.shape.item, left: n.left, right: n.right });
    else display.delete(o);
  }
  out.display = [...display];

  // Links with marks; links cut by the previous line.
  const linkOf = (Gx, o, s) => { const n = Gx && Gx.get(o); return n ? n[s] : undefined; };
  out.links = [];
  out.cuts = [];
  for (const o of display) {
    for (const s of SIDES) {
      const to = linkOf(G, o, s);
      const was = linkOf(Gp, o, s);
      if (to && display.has(to)) {
        let mark = null;
        if (Gp && Gp.has(o) && was !== to) mark = 'new';
        else if (out.edges.get(`n${to}`) === 'path') mark = 'path';
        out.links.push({ from: o, side: s, to, mark });
      }
      if (was && was !== to && display.has(was)) out.cuts.push({ from: o, side: s, to: was });
    }
  }

  // While frozen: path marks and tags for the detached nodes too.
  if (r) {
    const nf = frames.filter((c) => c.nodeName).map((c) => ({ c, o: nodeOf(c, i) })).filter((x) => x.o && out.extraNodes.has(x.o));
    for (const x of nf) if (!out.marks.has(x.o)) out.marks.set(x.o, 'path');
    const inner = frames.filter((c) => c.nodeName).pop();
    const io = inner ? nodeOf(inner, i) : null;
    if (io && out.extraNodes.has(io)) {
      out.marks.set(io, 'active');
      if (!out.tags.some((x) => x.name === inner.nodeName)) out.tags.push({ name: inner.nodeName, target: `n${io}` });
    }
  }
  for (const c of frames) {
    const rr = F.rots.get(c.id);
    if (!rr) continue;
    for (const [name, o] of Object.entries(lastLocals(c, i))) {
      if (o && display.has(o) && !out.tags.some((x) => x.name === name)) out.tags.push({ name, target: `n${o}` });
    }
  }

  // None chip: an empty middle, from where it was to where it goes.
  out.nullChip = null;
  if (r && r.inner === null && frames.includes(r.c)) {
    const m = Object.entries(lastLocals(r.c, i)).find(([name, o]) => o === null && !(name in r.c.args));
    if (m) {
      out.nullChip = linkOf(G, r.z, r.up) === r.y
        ? { anchor: r.y, side: r.inSide, name: m[0] }
        : { anchor: r.z, side: r.up, name: m[0] };
    }
  }

  // Return chips, with node returns resolved through G (the BST pass only
  // knows nodes that hang from the root, so a rotated subtree's new top is missing).
  out.flights = out.flights.filter((f) => f.kind !== 'ret');
  for (const [id, val] of rets) {
    const c = F.calls.get(id);
    const p = c && F.calls.get(c.parent);
    if (!c || !c.nodeName || !p || !p.nodeName) continue;
    const from = nodeOf(c, i), to = nodeOf(p, i);
    if (!to || !display.has(to)) continue;
    const src = from && (display.has(from) || (out.slot && out.slot.oid === from)) ? `n${from}` : out.slot ? 'ghost' : null;
    if (!src || src === `n${to}`) continue;
    const rn = retOid(F, i, val);
    out.flights.push({ from: src, to: `n${to}`, text: rn ? py(G.get(rn).key, 10) : py(val, 10), kind: 'ret' });
  }
  return r;
}

// Caption inside a rotation frame: links (and parent links) the last line
// changed, a local it bound, the opening line, the return. `fallback(r)`
// covers the remaining lines (e.g. AVL's height fixes).
export function rotCaption(F, i, c, ret, val, K, fallback) {
  const G = F.G[i];
  const Gp = i > 0 ? F.G[i - 1] : null;
  const r = F.rots.get(c.id);
  const fn = escHtml(c.fn);
  if (ret) {
    return retOid(F, i, val)
      ? `${fn} returns ${K(r.y)} → <b class="bst-cap-change">${K(r.y)} is the new top of this subtree</b>; the caller links it in`
      : `${fn} done → <b class="bst-cap-change">${K(r.y)} is the new top of this subtree</b>`;
  }
  if (Gp && i > c.start) {
    const ch = [];
    const ups = [];
    for (const o of [r.z, r.y, r.inner]) {
      if (!o) continue;
      const a = Gp.get(o), b = G.get(o);
      if (!a || !b) continue;
      for (const s of SIDES) if (a[s] !== b[s]) ch.push({ o, s, was: a[s], now: b[s] });
      if (a.parent !== b.parent) ups.push({ o, now: b.parent });
    }
    // The link from above (the caller's child slot or the root) moving to new_root.
    const zParent = Gp.get(r.z) && Gp.get(r.z).parent;
    if (zParent && G.get(zParent)) {
      for (const s of SIDES) {
        const a = Gp.get(zParent)[s], b = G.get(zParent)[s];
        if (a !== b && b === r.y) ch.push({ o: zParent, s, was: a, now: b, above: true });
      }
    }
    const t0 = snap(F, c.oid, i - 1), t1 = snap(F, c.oid, i);
    if (t0 && t1 && t0.root !== t1.root && t1.root === r.y) ch.push({ root: true });
    if (ch.length || ups.length) {
      const zn = G.get(r.z), yn = G.get(r.y);
      const cyc = zn && yn && zn[r.up] === r.y && yn[r.inSide] === r.z;
      const parts = ch.map((x) => {
        if (x.root) return `${escHtml(t1.rootName)} = ${K(r.y)} → <b class="bst-cap-change">${K(r.y)} takes ${K(r.z)}'s place at the top</b>`;
        const head = `${K(x.o)}.${x.s} = ${K(x.now)}`;
        if (x.above) return `${head} → <b class="bst-cap-change">${K(r.y)} takes ${K(r.z)}'s place under ${K(x.o)}</b>`;
        if (x.now === r.z) return `${head} → <b class="bst-cap-change">${K(r.z)} moves down under ${K(r.y)}</b>`;
        if (x.o === r.z && x.now === null && r.inner === null) return `${head} → <b class="bst-cap-change">${K(r.z)} lets go of ${K(x.was)}</b> ${muted('(middle was empty, so nothing moves across)')}`;
        if (x.o === r.z && x.now === r.inner) return `${head} → <b class="bst-cap-change">middle ${K(r.inner)} moves across from ${K(r.y)} to ${K(r.z)}</b>`;
        return head;
      });
      for (const u of ups) parts.push(`${K(u.o)}.parent = ${K(u.now)} ${muted('(the link back up follows)')}`);
      return parts.join('; ') + (cyc ? muted(` · for a moment ${K(r.z)} and ${K(r.y)} point at each other`) : '');
    }
  }
  if (i === c.start) {
    return `rotate ${r.dir} at ${K(r.z)}: ${K(r.y)} (its ${r.up} child) moves up, ${K(r.z)} moves down to its ${r.dir}${r.inner ? `, and ${K(r.inner)} changes sides` : ''}`;
  }
  const L = lastLocals(c, i);
  const Lp = lastLocals(c, i - 1);
  for (const [name, o] of Object.entries(L)) {
    if (name in Lp || name in c.args) continue;
    if (o === r.y) return `${escHtml(name)} = ${K(o)} — ${K(r.z)}'s ${r.up} child, it will move up`;
    if (o === null) return `${escHtml(name)} = None — ${K(r.y)} has no ${r.inSide} child, so nothing changes sides`;
    if (o === r.inner) return `${escHtml(name)} = ${K(o)} — ${K(r.y)}'s ${r.inSide} subtree, it will change sides`;
    return `${escHtml(name)} = ${K(o)}`;
  }
  if (i === c.start) {
    return `rotate ${r.dir} at ${K(r.z)}: ${K(r.y)} (its ${r.up} child) moves up, ${K(r.z)} moves down to its ${r.dir}${r.inner ? `, and ${K(r.inner)} changes sides` : ''}`;
  }
  return (fallback && fallback(r)) || `rotate ${r.dir} at ${K(r.z)}`;
}
