/* ═══════════════ Minimum spanning trees (2026-12-07 Prim and Kruskal designs) ═══════════════
   Pure, no DOM: what primFacts.js and kruskalFacts.js judge a tree by. */

import { weightOf } from './pqRun.js';

// The edges from the vertices in `inside` to the others.
export const leaving = (m, inside) => {
  const out = [];
  for (const o of inside) for (const e of m.byOid.get(o)?.edges || []) if (!inside.has(e.to)) out.push({ from: o, to: e.to, w: weightOf(e), id: e.id });
  return out;
};

// Kruskal's total over the vertices reached, and an edge that could replace a
// tree edge of the same weight (then the tree is not the only one).
export function verify(m, tree, inside) {
  const root = new Map([...inside].map((o) => [o, o]));
  const find = (x) => { while (root.get(x) !== x) x = root.get(x); return x; };
  const edges = m.verts.flatMap((v) => v.edges.map((e) => ({ u: v.oid, v: e.to, w: weightOf(e) }))).filter((e) => inside.has(e.u) && inside.has(e.v) && e.u !== e.v);
  let best = 0;
  for (const e of [...edges].sort((x, y) => x.w - y.w)) if (find(e.u) !== find(e.v)) { root.set(find(e.u), find(e.v)); best += e.w; }
  const total = tree.reduce((s, e) => s + e.w, 0);
  if (total !== best) return { total, best, swap: null };
  const next = new Map([...inside].map((o) => [o, []]));
  for (const e of tree) { next.get(e.u)?.push([e.v, e]); next.get(e.v)?.push([e.u, e]); }
  const inTree = (x) => tree.some((t) => (t.u === x.u && t.v === x.v) || (t.u === x.v && t.v === x.u));
  for (const x of edges) {
    if (inTree(x)) continue;
    const via = new Map([[x.u, null]]), todo = [x.u];
    while (todo.length) { const o = todo.pop(); for (const [p, e] of next.get(o)) if (!via.has(p)) { via.set(p, [o, e]); todo.push(p); } }
    for (let o = x.v; via.get(o); o = via.get(o)[0]) if (via.get(o)[1].w === x.w) return { total, best, swap: { out: via.get(o)[1], in: x } };
  }
  return { total, best, swap: null };
}
