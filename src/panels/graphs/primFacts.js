/* ═══════════════ Prim facts (2026-12-07 Prim design) ═══════════════
   Pure, no DOM: reads runner.py steps and gives one view model per step for
   panels/graphs/prim.js. The runs, the priority queue and the relax outcomes
   are read by pqRun.js, shared with Dijkstra; here a key is one edge's weight.

   The graph is undirected: both ends list an edge, so the two halves are
   paired up (twinsOf) and drawn once. At every serve the pane counts the edges
   leaving the tree itself, so it can say why the edge taken is the right one
   and catch code that takes another (rule 1). */

import { esc, b, plural, buildCaption, missingBanner, untangleRows } from './graphModel.js';
import { analyseRuns, graphFound, heapCaption, keyOf, weightOf, TREE_MAX } from './pqRun.js';

export { graphFound };
export const NEEDS = 'No weighted graph found — needs a class whose dict of vertices holds Vertex objects, each with a list of edges (Edge objects with a target vertex and a weight).';

const num = (x) => String(x).replace('-', '−');
const ends = (m, u, v) => `${keyOf(m, u)}–${keyOf(m, v)}`;
// The lightest edge u → v, if any.
const edgeOf = (m, u, v) => (m.byOid.get(u)?.edges || []).filter((e) => e.to === v).sort((x, y) => weightOf(x) - weightOf(y))[0];

// The second half of every undirected edge → the first, which is the one drawn.
export function twinsOf(m) {
  const open = new Map(), twin = new Map();
  for (const v of m.verts) for (const e of v.edges) {
    if (e.to === v.oid) continue;
    const back = open.get(`${e.to}>${v.oid}|${e.w}`) || [];
    if (back.length) { twin.set(e.id, back.shift()); continue; }
    const k = `${v.oid}>${e.to}|${e.w}`;
    open.set(k, (open.get(k) || []).concat(e.id));
  }
  return twin;
}

/* ---------- layout: compact, by edges from the first source (Q3) ---------- */

export function layout(m, startOid) {
  const hops = new Map(), pos = new Map(), used = new Map(), tree = new Set();
  const q = startOid && m.byOid.has(startOid) ? [startOid] : [];
  if (q.length) hops.set(startOid, 0);
  for (let k = 0; k < q.length; k++) for (const e of m.byOid.get(q[k]).edges) {
    if (!hops.has(e.to) && m.byOid.has(e.to)) { hops.set(e.to, hops.get(q[k]) + 1); q.push(e.to); tree.add(`${q[k]}>${e.to}`); }
  }
  const put = (o, col, extra) => { const r = used.get(col) || 0; used.set(col, r + 1); pos.set(o, { col, row: r, ...extra }); };
  for (const o of q) put(o, hops.get(o));
  const levels = Math.max(-1, ...hops.values()) + 1;
  const rest = m.verts.map((v) => v.oid).filter((o) => !pos.has(o));
  for (const o of rest) put(o, levels, { unreached: true });
  const L = { pos, levels, hasRest: rest.length > 0, rows: Math.max(1, ...used.values()) };
  return m.verts.length > 40 ? L : untangleRows(m, L, tree);
}

/* ---------- analyse ---------- */

// The edges from the vertices in `inside` to the others.
export const leaving = (m, inside) => {
  const out = [];
  for (const o of inside) for (const e of m.byOid.get(o)?.edges || []) if (!inside.has(e.to)) out.push({ from: o, to: e.to, w: weightOf(e), id: e.id });
  return out;
};

const PRIM = {
  layout,
  relaxKey: (du, w) => w,
  // Rule 1: the vertex served comes by the lightest edge leaving the tree.
  onServe(rs, ev, model) {
    const cut = model ? leaving(model, new Set(rs.served)) : [];
    const min = cut.reduce((x, y) => (x && x.w <= y.w ? x : y), null);
    const before = rs.served.length > 1 ? rs.served[rs.served.length - 1] : null;
    rs.cut = { n: cut.length, min, key: ev.key, before, beforeKey: before && rs.servedKey.get(before) };
    if (min && ev.key !== min.w && !rs.drop1) rs.drop1 = { oid: ev.oid, key: ev.key, min };
  },
  onQuiet(rs, model, S) {
    // Rule 2: a vertex in the tree keeps its edge.
    if (S.prevAttr && !rs.kept) {
      const o = rs.served.find((x) => { const v = model.byOid.get(x); return v && rs.prevAt?.has(x) && v.prev !== rs.prevAt.get(x); });
      if (o) rs.kept = { oid: o, from: rs.prevAt.get(o), to: model.byOid.get(o).prev };
    }
    rs.prevAt = rs.prevAt || new Map();
    for (const o of rs.served) if (!rs.prevAt.has(o)) rs.prevAt.set(o, model.byOid.get(o)?.prev ?? null);
    // Rule 3: distance is the lightest edge from the tree, over the edges checked so far.
    if (!S.distAttr) return;
    const inside = new Set(rs.served), best = new Map();
    const n = rs.curChecked && rs.curChecked.cur === rs.cur ? rs.curChecked.n : 0;
    for (const e of leaving(model, inside)) {
      if (e.from === rs.cur && model.byOid.get(e.from).edges.findIndex((x) => x.id === e.id) >= n) continue;
      if (!best.has(e.to) || e.w < best.get(e.to).w) best.set(e.to, e);
    }
    const bad = [...best.values()].find((e) => model.byOid.get(e.to)?.distance !== e.w);
    if (bad && !rs.rule3) rs.rule3 = { oid: bad.to, d: model.byOid.get(bad.to)?.distance, edge: bad };
  },
};
export const analyse = (steps) => analyseRuns(steps, PRIM);

/* ---------- the tree: edges, total, is it minimal (Q7, Q10) ---------- */

const parentOf = (m, S, R, o) => (S.prevAttr ? m.byOid.get(o)?.prev : R.prev.get(o)) || null;

function treeOf(m, S, R) {
  const list = [];
  for (const o of R.served) {
    const p = parentOf(m, S, R, o);
    const e = p && edgeOf(m, p, o);
    if (e) list.push({ u: p, v: o, w: weightOf(e), id: e.id });
  }
  return list;
}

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

// What the way from the source to o costs inside the tree (null: a negative
// edge is on it, so Dijkstra could not be compared).
function wayCost(m, S, R, o) {
  let cost = 0;
  for (let x = o, p = parentOf(m, S, R, x), n = 0; p && n < m.verts.length; x = p, p = parentOf(m, S, R, x), n++) {
    const e = edgeOf(m, p, x);
    if (!e || weightOf(e) < 0) return null;
    cost += weightOf(e);
  }
  return cost;
}

// The cheapest route a → z (plain Dijkstra), or null: none, or negative weights about.
function cheapest(m, a, z) {
  const dist = new Map([[a, 0]]), prev = new Map(), done = new Set();
  for (;;) {
    let u = null;
    for (const [o, d] of dist) if (!done.has(o) && (u === null || d < dist.get(u))) u = o;
    if (u === null) break;
    done.add(u);
    for (const e of m.byOid.get(u).edges) {
      if (weightOf(e) < 0) return null;
      const d = dist.get(u) + weightOf(e);
      if (!dist.has(e.to) || d < dist.get(e.to)) { dist.set(e.to, d); prev.set(e.to, u); }
    }
  }
  if (!dist.has(z)) return null;
  const route = [z];
  while (prev.has(route[0])) route.unshift(prev.get(route[0]));
  return { route, cost: dist.get(z) };
}

/* ---------- one view model per step ---------- */

export function frameAt(F, i) {
  const rec = F.recs[i];
  if (!rec || !rec.model) return null;
  const S = F.schema, m = rec.model, run = rec.run, last = rec.lastRun, R = run || last;
  const twin = twinsOf(m);
  const draw = (id) => twin.get(id) || id;
  const out = {
    model: m, layout: F.layout, textOnly: F.textOnly, twin, halos: [],
    states: new Map(), edgeMarks: new Map(), badges: new Map(), vclass: new Map(), startOid: R ? R.startOid : null, dimCols: false,
    heap: null, tree: null, table: [], caption: '', rules: null, counters: null, banner: null, path: null,
    jumps: null, graphName: S.graphName, schema: S, live: !!run, fnName: R ? R.rs.call.fn : null, startKey: R ? keyOf(m, R.startOid) : null,
  };
  const win = run && run.win;
  const inHeap = new Map((run ? run.heap : []).map((x) => [x.oid, x.key]));
  // Before a run's queue exists, the last run's marks fade as reset() clears them.
  const inside = new Set(run && run.rs.ever && run.heap.length + run.served.length ? run.served : m.verts.filter((v) => v.visited).map((v) => v.oid));

  // Vertices: state, and the weight of the edge they come by (Q5).
  for (const v of m.verts) {
    const s = run && v.oid === run.cur && run.phase !== 'done' ? 'current' : inside.has(v.oid) ? 'served' : inHeap.has(v.oid) || (run && v.disc === true) ? 'queued' : 'plain';
    out.states.set(v.oid, s);
    const d = typeof v.distance === 'number' ? v.distance : inHeap.get(v.oid);
    if (s !== 'plain' && d !== undefined && v.oid !== out.startOid) out.badges.set(v.oid, { d });
    if (s === 'queued') out.vclass.set(v.oid, 'dj-tent');
  }
  if (win && win.outcome === 'improve' && out.badges.has(win.to) && out.badges.get(win.to).d !== win.old) out.badges.set(win.to, { d: out.badges.get(win.to).d, from: win.old });

  // Edges: in the tree / leaving it (the best to a vertex, or not) / closing a cycle (Q4).
  if (inside.size) {
    for (const v of m.verts) for (const e of v.edges) {
      if (!inside.has(v.oid)) continue;
      if (inside.has(e.to)) { if (!out.edgeMarks.has(draw(e.id))) out.edgeMarks.set(draw(e.id), 'gone'); } else {
        const to = m.byOid.get(e.to);
        out.edgeMarks.set(draw(e.id), to && (S.prevAttr ? to.prev : run && run.prev.get(e.to)) === v.oid && edgeOf(m, v.oid, e.to).id === e.id ? 'cand' : 'cand2');
      }
    }
  }
  const tree = R ? treeOf(m, S, { ...R, served: R.served.filter((o) => inside.has(o)) }) : [];
  for (const e of tree) out.edgeMarks.set(draw(e.id), 'tree');
  out.halos = [{ oids: [...inside], edges: tree.map((e) => draw(e.id)) }];
  if (win && !(win.outcome === 'served' && out.edgeMarks.get(draw(win.eid)) === 'tree')) out.edgeMarks.set(draw(win.eid), win.outcome === 'discover' || win.outcome === 'improve' ? 'check' : 'skip');

  // The queue: every item with the edge it stands for (Q6).
  if (run) {
    const ev = run.event;
    out.heap = {
      name: run.rs.call.pqName, index: run.index, tree: run.heap.length <= TREE_MAX,
      hl: new Set(ev ? (ev.kind === 'swap' ? [ev.i, ev.j] : ev.kind === 'append' || ev.kind === 'key' ? [ev.k] : []) : []),
      items: run.heap.map((x) => { const p = parentOf(m, S, run, x.oid); return { key: keyOf(m, x.oid), d: num(x.key), via: p ? ends(m, p, x.oid) : 'start' }; }),
      popped: ev && ev.kind === 'pop' ? { key: keyOf(m, ev.oid), d: num(ev.key) } : null,
    };
  }
  if (R && (!run || run.rs.ever)) out.tree = { items: tree.map((e) => ({ name: ends(m, e.u, e.v), w: e.w })), total: tree.reduce((s, e) => s + e.w, 0), need: m.verts.length - 1, past: !run };

  // A walk inside the tree, beside the cheapest route (Q11).
  if (rec.path) {
    const oids = rec.path.path.map((k) => (m.verts.find((v) => v.key === k) || {}).oid).filter(Boolean);
    out.path = { oids, walk: rec.path.walk, weights: [] };
    for (let k = 0; k + 1 < oids.length; k++) {
      const e = edgeOf(m, oids[k], oids[k + 1]);
      if (e) { out.edgeMarks.set(draw(e.id), 'route'); out.path.weights.push(weightOf(e)); }
    }
    if (rec.path.done && oids.length > 1) {
      const c = cheapest(m, oids[0], oids[oids.length - 1]);
      out.path.cheap = c;
      if (c) for (let k = 0; k + 1 < c.route.length; k++) { const id = draw(edgeOf(m, c.route[k], c.route[k + 1]).id); if (out.edgeMarks.get(id) !== 'route') out.edgeMarks.set(id, 'short'); }
    }
  }

  for (const v of m.verts) {
    out.table.push({
      key: v.key, state: out.states.get(v.oid), changed: rec.changed.get(v.oid) || null, visited: v.visited, distance: v.distance, was: rec.was.get(v.oid), previous: v.prev ? keyOf(m, v.prev) : null,
      edges: v.edges.map((e) => ({ key: keyOf(m, e.to), w: num(e.w), checking: !!win && win.eid === e.id, tree: out.edgeMarks.get(draw(e.id)) === 'tree' })),
    });
  }

  if (R) {
    const k = (o) => keyOf(m, o);
    const rule = (n, bad, text, why) => ({ n, ok: !bad, text: bad ? `${text} — ${why(bad)}` : text });
    out.rules = [rule(1, R.drop1, 'lightest edge out', (x) => `${k(x.oid)} came by key ${num(x.key)}, but ${ends(m, x.min.from, x.min.to)} weighs ${num(x.min.w)}`)];
    if (S.prevAttr) out.rules.push(rule(2, R.kept, 'tree edges stay', (x) => `${k(x.oid)} was joined to ${x.from ? k(x.from) : 'nothing'}, now to ${x.to ? k(x.to) : 'nothing'}`));
    if (S.distAttr) out.rules.push(rule(3, R.rule3, `${S.distAttr} = best edge`, (x) => `${k(x.oid)} has ${x.d === null || x.d === undefined ? 'None' : num(x.d)}, but ${ends(m, x.edge.from, x.edge.to)} weighs ${num(x.edge.w)}`));
    out.rules.push(rule(4, R.heapBad, 'heap order', (x) => `slot ${x.p} ${k(x.pi.oid)} (${num(x.pi.key)}) > slot ${x.c} ${k(x.ci.oid)} (${num(x.ci.key)})`));
    out.counters = { joined: R.served.length, n: m.verts.length, checked: R.checked, improves: R.improves, swaps: R.swaps, qNow: run ? run.heap.length : 0, qPeak: R.peak };
    out.jumps = R.rs.J;
  }
  if (rec.error) out.banner = rec.error.kind === 'source' ? missingBanner(S, m, rec.error.key) : `${rec.error.fn}() raised ${rec.error.exc}`;
  out.caption = caption(F, rec, out, m, tree);
  return out;
}

/* ---------- captions (Q8) ---------- */

function summaryText(m, X, tree) {
  const inside = new Set(X.served), start = esc(keyOf(m, X.startOid));
  const never = m.verts.filter((v) => !inside.has(v.oid)).map((v) => esc(v.key));
  const c = verify(m, tree, inside);
  let s = `Prim from ${start} is done: ${plural(inside.size, 'vertex')} joined by ${plural(tree.length, 'edge')}, total weight <b>${num(c.total)}</b>`;
  if (c.total !== c.best) s += ` — but Kruskal's method finds ${num(c.best)}, so this tree is <b>not minimal</b>.`;
  else if (never.length) s += `. <b>No spanning tree</b> of the whole graph: ${plural(m.verts.length, 'vertex')} need ${plural(m.verts.length - 1, 'edge')}, but ${never.join(', ')} cannot be reached from ${start}.`;
  else s += ` — a <b>minimum spanning tree</b> (Kruskal's method finds the same total).`;
  if (c.swap) s += ` ${esc(ends(m, c.swap.in.u, c.swap.in.v))} could replace ${esc(ends(m, c.swap.out.u, c.swap.out.v))} (both ${num(c.swap.in.w)}), so it is not the only one.`;
  return `${s} Each serve and update is O(log V) heap work → <b>O((V + E) log V)</b>.`;
}

function serveText(m, run, tree) {
  const v = m.byOid.get(run.cur), key = run.servedKey.get(run.cur), c = run.cut;
  const list = v.edges.map((e) => `${esc(ends(m, v.oid, e.to))} (${num(weightOf(e))})`).join(', ');
  const todo = v.edges.length ? ` Check its ${v.edges.length === 1 ? 'only edge' : `${v.edges.length} edges`}: ${list}.` : ' It has no edges.';
  const t = tree.find((e) => e.v === v.oid);
  if (!t || !c || !c.min) return `${b(v.key)} is the first vertex of the tree.${todo}`;
  const by = `${b(v.key)} joins the tree by <b>${esc(ends(m, t.u, t.v))} (${num(t.w)})</b>`;
  if (key !== c.min.w) return `${by}, but ${esc(ends(m, c.min.from, c.min.to))} (${num(c.min.w)}) is the lightest edge leaving it: <b>the wrong choice</b>.${todo}`;
  const why = c.n === 1 ? ', the only edge leaving it: a bridge must be used, however heavy' : `, the lightest of the ${c.n} edges leaving it`;
  const down = c.before && key < c.beforeKey ? ` <span class="tp-cap-muted">(keys can go down: it is lighter than the ${num(c.beforeKey)} before it, but became reachable only now)</span>` : '';
  return `${by}${why}.${todo}${down}`;
}

// Where counting the whole way from the source, as Dijkstra does, would choose differently.
function dijkstraNote(m, S, run, w) {
  if (!w.oldPrev) return '';
  const a = wayCost(m, S, run, w.oldPrev), z = wayCost(m, S, run, w.from);
  if (a === null || z === null || w.w < 0 || w.old < 0) return '';
  const was = a + w.old, now = z + weightOf(w);
  const keeps = w.outcome === 'improve' && now >= was, switches = w.outcome !== 'improve' && now < was;
  if (!keeps && !switches) return '';
  const [pick, x, other, y] = keeps ? [w.oldPrev, was, w.from, now] : [w.from, now, w.oldPrev, was];
  return ` <span class="tp-cap-muted">(Dijkstra counts the whole way from ${esc(keyOf(m, run.startOid))}: ${x} by ${esc(ends(m, pick, w.to))}, ${y} by ${esc(ends(m, other, w.to))}, so it would ${keeps ? 'keep' : 'take'} ${esc(ends(m, pick, w.to))})</span>`;
}

function checkText(m, S, run) {
  const w = run.win, to = keyOf(m, w.to), from = esc(keyOf(m, w.from)), wt = num(weightOf(w));
  const head = `${esc(ends(m, w.from, w.to))} (${wt}): `;
  const old = w.oldPrev ? esc(ends(m, w.oldPrev, w.to)) : '';
  switch (w.outcome) {
    case 'discover': return `${head}the first edge from the tree to ${b(to)} → weight ${wt}, previous = ${from}, append it to the queue.`;
    case 'improve': return `${head}${wt} &lt; ${num(w.old)}, a lighter edge to ${b(to)} → previous = ${from}, update its key in the queue.${old ? ` ${old} is not needed any more.` : ''}${dijkstraNote(m, S, run, w)}`;
    case 'tie': return `${head}not lighter than ${num(w.old)}, a tie: ${b(to)} keeps ${old}. Either edge would give the same total.${dijkstraNote(m, S, run, w)}`;
    case 'worse': return `${head}${wt} &gt; ${num(w.old)}, not lighter: ${b(to)} keeps ${old}.${dijkstraNote(m, S, run, w)}`;
    case 'self': return `${head}a self-loop joins ${b(to)} to itself, never part of a tree, skip.`;
    default: return (parentOf(m, S, run, w.from) === w.to)
      ? `${head}the edge ${from} joined by, already in the tree.`
      : `${head}both ends are in the tree, so it would <b>close a cycle</b>, skip.`;
  }
}

function pathText(rec, out, m) {
  const p = rec.path, P = out.path;
  if (p.done && (p.ret === 'None' || p.ret === null) && !p.path.length) return `${b(p.target)} is not in the tree of the last run, so there is no path: path_to returns None.`;
  if (p.done && p.path.length > 1) {
    const cost = P.weights.reduce((x, y) => x + y, 0);
    const s = `the way to ${b(p.target)} inside the tree: ${p.path.map(esc).join(' – ')}, cost ${P.weights.map(num).join(' + ')} = ${num(cost)}.`;
    if (!P.cheap) return s;
    return P.cheap.cost < cost
      ? `${s} The cheapest route, ${P.cheap.route.map((o) => esc(keyOf(m, o))).join(' – ')}, costs only ${num(P.cheap.cost)}: a minimum spanning tree keeps the <b>whole tree</b> light, not each path. For that, use Dijkstra.`
      : `${s} No route is cheaper.`;
  }
  if (p.event === 'reverse') return `reverse: the walk went ${esc(p.target)} → source, so flip it: ${p.path.map(esc).join(' – ')}.`;
  if (p.path.length) {
    const at = p.path[p.path.length - 1], v = m.verts.find((x) => x.key === at);
    return `walk back from ${b(p.target)} along previous: path = [${p.path.map(esc).join(', ')}]. ${v && v.prev ? `${esc(at)}.previous is ${b(keyOf(m, v.prev))}.` : `${esc(at)}.previous is None: that is the source, stop.`}`;
  }
  return `path to ${b(p.target)}: follow previous links back from it to the source.`;
}

function buildText(F, rec, m) {
  const n = rec.build;
  if (!n || n.kind !== 'edge') return buildCaption(n);
  const [u, v] = n.back ? [n.to, n.from] : [n.from, n.to];
  const s = `add edge ${b(u)}–${b(v)} (weight ${num(n.w)})`;
  if (n.self) return `${s}: a self-loop, never part of a tree.`;
  if (n.w < 0) return `${s}: a negative weight is fine here. Prim compares single edges, it never adds them up along a way.`;
  // After a run: does it join two parts that were separate?
  if (rec.lastRun) {
    const oid = (k) => m.verts.find((x) => x.key === k).oid, a = oid(u), z = oid(v), seen = new Set([a]), todo = [a];
    while (todo.length) { const o = todo.pop(); for (const e of m.byOid.get(o).edges) if (!(o === a && e.to === z) && !seen.has(e.to)) { seen.add(e.to); todo.push(e.to); } }
    if (!seen.has(z)) return `${s}: a <b>bridge</b>, the only edge between two parts, so every spanning tree must use it.`;
  }
  return `${s}, usable in both directions.`;
}

function caption(F, rec, out, m, tree) {
  const S = F.schema, run = rec.run;
  if (rec.error) {
    const e = rec.error;
    if (e.kind === 'source') return `<b>${esc(e.fn)}(${esc(e.key)})</b>: ${esc(e.key)} is not in ${esc(S.graphName)}.${esc(S.vertsAttr)} → <b>${esc(e.exc || 'error')}</b>. The call stops before reset(), so the last tree stays.`;
    return `<b>${esc(e.fn)}(${e.args.map(esc).join(', ')})</b> raises <b>${esc(e.exc)}</b>.`;
  }
  if (run) {
    const start = keyOf(m, run.startOid);
    switch (run.phase) {
      case 'reset': return `${rec.lastRun ? 'new run: ' : ''}Prim from ${b(start)}: ${rec.lastRun ? 'forget the last tree' : 'start clean'} — reset() clears discovered, visited, distance and previous on every vertex.`;
      case 'start': return `start at ${b(start)}: it goes into the priority queue with key 0. The queue always serves the smallest key: the lightest edge leaving the tree.`;
      case 'heap': return heapCaption(m, run);
      case 'loop': return `the queue holds ${run.heap.map((x) => `${esc(keyOf(m, x.oid))} (${num(x.key)})`).join(', ') || 'nothing'}. While it is not empty: serve the smallest key, add that vertex to the tree, check its edges.`;
      case 'serve': {
        const v = m.byOid.get(run.cur);
        const done = run.curChecked && run.curChecked.cur === v.oid ? run.curChecked.n : 0;
        if (done && done < v.edges.length) return `${b(v.key)}: ${done} of ${plural(v.edges.length, 'edge')} checked — next ${esc(ends(m, v.oid, v.edges[done].to))}.`;
        if (done) return `${b(v.key)}: ${v.edges.length === 1 ? 'its only edge' : v.edges.length === 2 ? 'both edges' : `all ${v.edges.length} edges`} checked — back to the queue for the next lightest.`;
        return serveText(m, run, tree);
      }
      case 'check': return checkText(m, S, run);
      case 'done': return `queue empty → ${summaryText(m, run, tree)}`;
      default: return '';
    }
  }
  if (rec.path) return pathText(rec, out, m);
  if (F.noRun) return F.pq ? 'Call prim() to see the tree grow.' : 'No priority queue found yet — Prim needs one whose list holds [weight, vertex] pairs.';
  const bc = buildText(F, rec, m);
  if (bc) return bc;
  if (rec.lastRun) return `last run: ${summaryText(m, rec.lastRun, tree)}`;
  return `graph: ${plural(m.verts.length, 'vertex')}, ${plural(m.verts.reduce((s, v) => s + v.edges.length, 0) - out.twin.size, 'edge')}.`;
}
