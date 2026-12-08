/* ═══════════════ Edge list (2026-12-07 Kruskal and Floyd-Warshall designs) ═══════════════
   Pure, no DOM: a graph kept as a list of edges, for the facts of Kruskal,
   Floyd-Warshall and Bellman-Ford. Found by shape: an object whose list
   attribute holds edge objects with two ends (vertex keys) and a weight. Read
   back in the form of graphModel.js, so that graphDraw.js can draw it. */

import { keyText, refOid, hopLayout, VERTS_NAMES, WEIGHT_NAMES } from './graphModel.js';
import { attrsOf, isRef } from '../kits/traceKit.js';

export const ENDS = [['u', 'v'], ['a', 'b'], ['src', 'dst'], ['src', 'dest'], ['source', 'target'], ['start', 'end']];
export const isScalar = (x) => typeof x === 'string' || typeof x === 'number';
export const num = (x) => String(x).replace('-', '−');
export const oidOf = (k) => `v${keyText(k)}`;
export const keyOf = (m, o) => m.byOid.get(o)?.key ?? '?';

export function findGraph(world) {
  let best = null;
  for (const [oid, node] of world) {
    if (!node || node.t !== 'inst') continue;
    const attrs = attrsOf(node);
    for (const [attr, val] of attrs) {
      const l = world.get(refOid(val) || '');
      if (!l || l.t !== 'list' || l.items.length <= (best ? best.n : 0)) continue;
      const es = l.items.filter(isRef).map((r) => world.get(String(r.ref)));
      if (!es.length || !es.every((e) => e && e.t === 'inst' && e.cls === es[0].cls)) continue;
      const ea = attrsOf(es[0]);
      const ends = ENDS.find(([u, v]) => isScalar(ea.get(u)) && isScalar(ea.get(v)));
      const weightAttr = WEIGHT_NAMES.find((n) => typeof ea.get(n) === 'number');
      if (!ends || !weightAttr) continue;
      const vertsAttr = VERTS_NAMES.find((n) => {
        const c = n !== attr && world.get(refOid(attrs.get(n)) || '');
        return c && (c.t === 'dict' || (c.t === 'list' && c.items.every(isScalar)));
      });
      best = { n: l.items.length, graphOid: oid, graphCls: node.cls, edgesAttr: attr, eCls: es[0].cls, ends, weightAttr, vertsAttr };
    }
  }
  return best;
}

// Vertices (oid = v + key) with both halves of every edge; `twin` names the
// second half, which is not drawn.
export function modelOf(world, S) {
  const g = world.get(S.graphOid);
  if (!g) return null;
  const a = attrsOf(g);
  const itemsOf = (n) => world.get(refOid(a.get(n)) || '')?.items || [];
  const verts = [], byOid = new Map(), edges = [], edgeById = new Map(), twin = new Map();
  const add = (k) => {
    const oid = oidOf(k);
    if (!byOid.has(oid)) { const v = { oid, key: keyText(k), edges: [] }; byOid.set(oid, v); verts.push(v); }
    return byOid.get(oid);
  };
  if (S.vertsAttr) for (const it of itemsOf(S.vertsAttr)) { const k = Array.isArray(it) ? it[0] : it; if (isScalar(k)) add(k); }
  for (const r of itemsOf(S.edgesAttr)) {
    const node = world.get(refOid(r) || '');
    if (!node || node.t !== 'inst') continue;
    const ea = attrsOf(node);
    const [ku, kv] = S.ends.map((n) => ea.get(n));
    const w = ea.get(S.weightAttr);
    if (!isScalar(ku) || !isScalar(kv) || typeof w !== 'number') continue;
    const u = add(ku), v = add(kv), id = `e${refOid(r)}`;
    const e = { id, u: u.oid, v: v.oid, w };
    edges.push(e);
    edgeById.set(id, e);
    u.edges.push({ id, to: v.oid, w });
    if (u !== v) { v.edges.push({ id: `${id}~`, to: u.oid, w }); twin.set(`${id}~`, id); }
  }
  return { verts, byOid, edges, edgeById, twin };
}

// Every edge once, as an arrow.
export function directed(m) {
  const verts = m.verts.map((v) => ({ ...v, edges: v.edges.filter((e) => !m.twin.has(e.id)) }));
  return { ...m, verts, byOid: new Map(verts.map((v) => [v.oid, v])) };
}

// Where to draw a directed edge list: as Prim and Kruskal, by edges from the
// first vertex, and along the arrows if those reach as many vertices.
export function arrowLayout(m) {
  const placed = [directed(m), m].map((x) => hopLayout(x, m.verts[0]?.oid));
  const apart = placed.map((L) => [...L.pos.values()].filter((p) => p.unreached).length);
  return placed[apart[0] > apart[1] ? 1 : 0];
}

/* ---------- calls, costs and paths (Floyd-Warshall, Bellman-Ford) ---------- */

// Every call that kindOf(frame) gives a kind: call id → its arguments, its first
// step, and what it raised (exc, seen at step excAt).
export function callsOf(steps, kindOf) {
  const calls = new Map();
  steps.forEach((st, i) => {
    st.stack.forEach((f, d) => {
      if (!d || calls.has(f.id)) return;
      const kind = kindOf(f), args = Object.entries(f.args || {}).filter(([k]) => k !== 'self');
      if (kind) calls.set(f.id, { id: f.id, fn: f.fn, kind, first: i, argNames: args.map(([k]) => k), args: args.map(([, x]) => x), exc: null });
    });
    for (const e of st.exc || []) if (calls.has(e.id)) Object.assign(calls.get(e.id), { exc: e.exc, excAt: i });
  });
  return calls;
}

// The plain arguments of a call: the tracer writes an object (the graph) out as a text.
export const plain = (args) => args.filter((x) => isScalar(x) && !/^\w+ instance \{/.test(x));

const NO_PATH = 99999;   // a number this big stands for infinity
export const cost = (x) => (typeof x === 'number' && x < NO_PATH ? x : Infinity);
export const same = (x, y) => x === y || Math.abs(x - y) < 1e-9;
export const show = (c) => (c === Infinity ? '∞' : num(c));
export const term = (c) => (c < 0 ? `(${num(c)})` : num(c));
export const list = (xs, word) => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} ${word} ${xs[xs.length - 1]}`);

// The (lightest) edge on every hop of a way; undefined where there is none.
export const edgesOn = (m, way) => (way || []).slice(1).map((z, k) => m.edges.filter((e) => e.u === way[k] && e.v === z).sort((x, y) => x.w - y.w)[0]);
