/* ═══════════════ Dijkstra facts (2026-12-04 Dijkstra design) ═══════════════
   Pure, no DOM: reads runner.py steps and gives one view model per step for
   panels/graphs/dijkstra.js. The graph is found as for BFS / DFS
   (graphModel.js); the runs, the priority queue and the relax outcomes are
   read by pqRun.js, shared with Prim. Here: the layout by final distance, the
   rules, the arithmetic and the captions (Q5). path_to-like calls are walked
   back along previous (Q9). Only the decrease-key style is read: lazy deletion
   (pushing a vertex twice) is left for a later version. */

import { esc, b, plural, buildCaption, missingBanner, shortest, untangleRows } from './graphModel.js';
import { analyseRuns, graphFound, heapCaption, keyOf, weightOf, TREE_MAX } from './pqRun.js';

export { graphFound };
export const NEEDS = 'No weighted graph found — needs a class whose dict of vertices holds Vertex objects, each with a list of edges (Edge objects with a target vertex and a weight).';

/* ---------- layout: columns by final distance from the first source (Q2) ---------- */

function djLayout(model, startOid) {
  const dist = new Map(), prev = new Map(), order = [];
  if (startOid && model.byOid.has(startOid)) {
    dist.set(startOid, 0);
    const done = new Set();
    for (;;) {
      let u = null;
      for (const [o, d] of dist) if (!done.has(o) && (u === null || d < dist.get(u))) u = o;
      if (u === null) break;
      done.add(u);
      order.push(u);
      for (const e of model.byOid.get(u).edges) {
        if (!model.byOid.has(e.to) || done.has(e.to)) continue;
        const nd = dist.get(u) + weightOf(e);
        if (!dist.has(e.to) || nd < dist.get(e.to)) { dist.set(e.to, nd); prev.set(e.to, u); }
      }
    }
  }
  const labels = [...new Set(order.map((o) => dist.get(o)))].sort((x, y) => x - y);
  const colOf = new Map(labels.map((d, c) => [d, c]));
  const kids = new Map();
  for (const o of order) if (prev.has(o)) (kids.get(prev.get(o)) || kids.set(prev.get(o), []).get(prev.get(o))).push(o);
  // The first child (in serve order) stays on its parent's row, later ones
  // take the next free row; equal distances share a column, one row each.
  const pos = new Map(), taken = new Set();
  let rows = 0;
  const put = (o, row) => {
    const col = colOf.get(dist.get(o));
    let r = row;
    while (taken.has(`${col},${r}`)) r++;
    taken.add(`${col},${r}`);
    pos.set(o, { col, row: r });
    rows = Math.max(rows, r + 1);
    let firstKid = true;
    for (const k of kids.get(o) || []) { put(k, firstKid ? r : rows); firstKid = false; }
  };
  if (order.length) put(order[0], 0);
  const rest = model.verts.map((v) => v.oid).filter((o) => !pos.has(o));
  for (const [r, o] of rest.entries()) pos.set(o, { col: labels.length, row: r, unreached: true });
  const L = { pos, levels: labels.length, labels, hasRest: rest.length > 0, rows: Math.max(1, rows, rest.length) };
  // Then move vertices between rows (never columns) so the arrows read.
  return untangleRows(model, L, new Set([...prev].map(([o, p]) => `${p}>${o}`)));
}

/* ---------- analyse ---------- */

const DIJKSTRA = {
  layout: djLayout,
  relaxKey: (du, w) => du + w,
  // Rule 1: served distances never go down.
  onServe(rs, ev) {
    const lastKey = rs.served.length ? rs.servedKey.get(rs.served[rs.served.length - 1]) : null;
    if (lastKey !== null && ev.key < lastKey && !rs.drop1) rs.drop1 = { oid: ev.oid, key: ev.key, after: rs.served[rs.served.length - 1], afterKey: lastKey };
  },
  // Rule 3: distance = previous.distance + weight.
  onQuiet(rs, model, S) {
    if (!S.distAttr || !S.prevAttr) return;
    const bad = model.verts.find((v) => {
      const p = v.prev && model.byOid.get(v.prev);
      return p && typeof v.distance === 'number' && typeof p.distance === 'number' && !p.edges.some((e) => e.to === v.oid && v.distance === p.distance + weightOf(e));
    });
    rs.rule3 = bad ? { oid: bad.oid, d: bad.distance, p: bad.prev, pd: model.byOid.get(bad.prev).distance } : null;
  },
};
export const analyse = (steps) => analyseRuns(steps, DIJKSTRA);

/* ---------- one view model per step ---------- */

export function frameAt(F, i) {
  const rec = F.recs[i];
  if (!rec || !rec.model) return null;
  const S = F.schema;
  const m = rec.model;
  const run = rec.run;
  const last = rec.lastRun;
  const R = run || last;
  const out = {
    model: m, layout: F.layout, layoutStart: F.layoutStart, layoutStartKey: keyOf(m, F.layoutStart), textOnly: F.textOnly,
    states: new Map(), edgeMarks: new Map(), badges: new Map(), vclass: new Map(), startOid: null, dimCols: false,
    heap: null, order: null, table: [], caption: '', rules: null, counters: null, banner: null, path: null,
    noRun: F.noRun, jumps: null, graphName: S.graphName, schema: S, live: !!run, fnName: R ? R.rs.call.fn : null,
    startKey: R ? keyOf(m, R.startOid) : null,
  };
  const inHeap = new Map((run ? run.heap : []).map((x) => [x.oid, x.key]));

  // Vertex states and distance badges: dashed while tentative, solid once final (Q3).
  for (const v of m.verts) {
    let s = 'plain';
    if (run) {
      if (v.oid === run.cur && run.phase !== 'done') s = 'current';
      else if (run.servedKey.has(v.oid)) s = 'served';
      else if (inHeap.has(v.oid)) s = 'queued';
      else if (v.visited) s = 'served';
      else if (v.disc === true) s = 'queued';
    } else if (v.visited) s = 'served';
    out.states.set(v.oid, s);
    const own = S.distAttr && typeof v.distance === 'number' ? v.distance : undefined;
    const d = run ? (own ?? run.servedKey.get(v.oid) ?? inHeap.get(v.oid)) : own;
    if (d !== undefined && (s !== 'plain' || !run)) out.badges.set(v.oid, { d });
    if (s === 'queued') out.vclass.set(v.oid, 'dj-tent');
  }
  const win = run && run.win;
  if (win && win.outcome === 'improve' && out.badges.has(win.to)) {
    const bd = out.badges.get(win.to);
    if (bd.d !== win.old) out.badges.set(win.to, { d: bd.d, from: win.old });
  }

  // Shortest-path tree: each vertex's previous edge, green (Q5).
  for (const v of m.verts) {
    const p = S.prevAttr ? v.prev : run ? run.prev.get(v.oid) : null;
    const pv = p && m.byOid.get(p);
    if (!pv) continue;
    const es = pv.edges.filter((x) => x.to === v.oid);
    const e = es.find((x) => typeof v.distance === 'number' && typeof pv.distance === 'number' && v.distance === pv.distance + weightOf(x)) || es[0];
    if (e) out.edgeMarks.set(e.id, 'tree');
  }
  if (win) {
    if (win.outcome === 'improve' && win.oldPrev) {
      const old = m.byOid.get(win.oldPrev)?.edges.find((x) => x.to === win.to);
      if (old) out.edgeMarks.set(old.id, 'dropped');
    }
    out.edgeMarks.set(win.eid, win.outcome === 'discover' || win.outcome === 'improve' ? 'check' : 'skip');
  }

  out.startOid = run ? run.startOid : last ? last.startOid : null;
  out.dimCols = !!out.startOid && out.startOid !== F.layoutStart;

  // The queue: its array and the same items as a binary tree (Q4).
  if (run) {
    const ev = run.event;
    const hl = new Set(ev ? (ev.kind === 'swap' ? [ev.i, ev.j] : ev.kind === 'append' || ev.kind === 'key' ? [ev.k] : []) : []);
    out.heap = {
      name: run.rs.call.pqName, index: run.index, hl, tree: run.heap.length <= TREE_MAX,
      items: run.heap.map((x, k) => ({ key: keyOf(m, x.oid), d: x.key, slot: k })),
      popped: ev && ev.kind === 'pop' ? { key: keyOf(m, ev.oid), d: ev.key } : null,
    };
  }
  const servedList = (X) => X.served.map((o) => ({ key: keyOf(m, o), d: X.servedKey.get(o) }));
  if (R) out.order = { items: servedList(R), past: !run };

  // Path walk: the cheapest route white, the fewest-edges route faint (Q9).
  if (rec.path) {
    const ks = rec.path.path;
    const oids = ks.map((k) => (m.verts.find((v) => v.key === k) || {}).oid).filter(Boolean);
    out.path = { oids, walk: rec.path.walk };
    const rev = rec.path.event === 'reverse' || (rec.path.done && oids.length > 1);
    const along = rev ? oids : [...oids].reverse();
    const steps = [];
    for (let k = 0; k + 1 < along.length; k++) {
      const es = m.byOid.get(along[k])?.edges.filter((x) => x.to === along[k + 1]) || [];
      const e = es.sort((x, y) => weightOf(x) - weightOf(y))[0];
      if (e) { out.edgeMarks.set(e.id, 'route'); steps.push(weightOf(e)); }
    }
    out.path.weights = steps;
    if (rec.path.done && oids.length > 1) {
      const sr = shortest(m, oids[0], oids[oids.length - 1]);
      if (sr && sr.join() !== oids.join()) {
        out.path.fewest = sr;
        let cost = 0;
        for (let k = 0; k + 1 < sr.length; k++) {
          const es = m.byOid.get(sr[k]).edges.filter((x) => x.to === sr[k + 1]).sort((x, y) => weightOf(x) - weightOf(y));
          cost += weightOf(es[0]);
          if (out.edgeMarks.get(es[0].id) !== 'route') out.edgeMarks.set(es[0].id, 'short');
        }
        out.path.fewestCost = cost;
      }
    }
    if (last) out.startOid = last.startOid;
  }

  // Vertex table (Q12).
  for (const v of m.verts) {
    out.table.push({
      oid: v.oid, key: v.key,
      edges: v.edges.map((e) => ({ id: e.id, key: keyOf(m, e.to), w: e.w, checking: !!win && win.eid === e.id, tree: out.edgeMarks.get(e.id) === 'tree' })),
      discovered: v.disc, visited: v.visited, distance: v.distance, was: rec.was.get(v.oid), previous: v.prev ? keyOf(m, v.prev) : null,
      changed: rec.changed.get(v.oid) || null, state: out.states.get(v.oid),
    });
  }

  // Rules (Q7) and counters (Q8): the run in progress, else the last run.
  if (R) {
    const k = (o) => keyOf(m, o);
    const items = [
      { n: 1, ok: !R.drop1, text: R.drop1 ? `served distances never go down — ${k(R.drop1.oid)} (${R.drop1.key}) was served after ${k(R.drop1.after)} (${R.drop1.afterKey})` : 'served distances never go down' },
    ];
    if (S.distAttr) items.push({ n: 2, ok: !R.drop2, text: R.drop2 ? `a served distance never changes — ${k(R.drop2.oid)} went ${R.drop2.from} → ${R.drop2.to} after it was served` : 'a served distance never changes again' });
    if (S.distAttr && S.prevAttr) items.push({ n: 3, ok: !R.rule3, text: R.rule3 ? `distance = previous.distance + weight — ${k(R.rule3.oid)}: ${R.rule3.d} is not ${R.rule3.pd} + weight(${k(R.rule3.p)} → ${k(R.rule3.oid)})` : 'distance = previous.distance + weight' });
    items.push({ n: 4, ok: !R.heapBad, text: R.heapBad ? `parent key ≤ child keys — slot ${R.heapBad.p} ${k(R.heapBad.pi.oid)} (${R.heapBad.pi.key}) > slot ${R.heapBad.c} ${k(R.heapBad.ci.oid)} (${R.heapBad.ci.key})` : 'heap order: every parent key ≤ its children\'s' });
    out.rules = items;
    out.counters = { served: R.served.length, checked: R.checked, improves: R.improves, swaps: R.swaps, qNow: run ? run.heap.length : 0, qPeak: R.peak };
    out.jumps = R.rs.J;
  }

  out.caption = caption(F, rec, out, m);
  if (rec.error) out.banner = bannerOf(S, m, rec.error);
  return out;
}

const argText = (x) => (typeof x === 'string' ? x : String(x).replace(/^-/, '−'));
const negArg = (e) => (e.args || []).some((x) => typeof x === 'number' && x < 0);
function bannerOf(S, m, e) {
  if (e.kind === 'source') return missingBanner(S, m, e.key);
  const call = `${e.fn}(${e.args.map(argText).join(', ')})`;
  return negArg(e)
    ? `${call} refused: Dijkstra needs weights ≥ 0 — a negative edge could make a served (final) distance wrong; Bellman-Ford handles them.`
    : `${call} raised ${e.exc}.`;
}

function summaryText(F, m, X) {
  const reached = new Set(X.served);
  const never = m.verts.filter((v) => !reached.has(v.oid)).map((v) => v.key);
  const start = keyOf(m, X.startOid);
  let s = `queue empty → Dijkstra from ${b(start)} is done. Served ${plural(X.served.length, 'vertex')}, checked ${plural(X.checked, 'edge')}, ${plural(X.improves, 'improvement')}. Each serve and each update is O(log V) heap work → <b>O((V + E) log V)</b>.`;
  if (never.length) s += ` Never reached from ${esc(start)}: ${never.map(esc).join(', ')}.`;
  return s;
}

function caption(F, rec, out, m) {
  const S = F.schema;
  const run = rec.run;
  if (rec.error && rec.error.kind === 'source') {
    const e = rec.error;
    return `<b>${esc(e.fn)}(${esc(e.key)})</b>: ${esc(e.key)} is not in ${esc(S.graphName)}.${esc(S.vertsAttr)} → <b>${esc(e.exc || 'error')}</b>. The call stops before reset(), so the last run's colours stay.`;
  }
  if (rec.error && rec.error.kind === 'build') {
    const e = rec.error;
    return `<b>${esc(e.fn)}(${e.args.map((x) => esc(argText(x))).join(', ')})</b> raises <b>${esc(e.exc)}</b>${negArg(e) ? ': a negative weight is refused, so the edge is not added. Dijkstra trusts that a served distance is final — a negative edge found later could still lower it.' : '.'}`;
  }
  if (run) {
    const k = (o) => esc(keyOf(m, o));
    const start = keyOf(m, run.startOid);
    const fresh = rec.lastRun && rec.lastRun.rs !== run.rs;
    switch (run.phase) {
      case 'reset':
        return `${fresh ? 'new ' : ''}Dijkstra from ${b(start)}: ${fresh ? 'forget the last run — ' : 'start clean — '}reset() clears discovered, visited, distance and previous on every vertex.`;
      case 'start':
        return `start at ${b(start)}: discovered, distance 0. It goes into the priority queue with key 0 — the queue always serves the smallest distance next.`;
      case 'heap':
        return heapCaption(m, run);
      case 'loop':
        return `the queue holds ${run.heap.map((x) => `${k(x.oid)} (${esc(x.key)})`).join(', ') || 'nothing'}. While it is not empty: serve the smallest key, then relax that vertex's edges.`;
      case 'serve': {
        const v = m.byOid.get(run.cur);
        if (!v) return 'serve the next vertex.';
        const d = run.servedKey.get(v.oid);
        const done = run.curChecked && run.curChecked.cur === v.oid ? run.curChecked.n : 0;
        if (done && done < v.edges.length) return `${b(v.key)}: ${done} of ${plural(v.edges.length, 'edge')} relaxed — next ${esc(v.key)} → ${k(v.edges[done].to)}.`;
        if (done) return `${b(v.key)}: ${v.edges.length === 1 ? 'its only edge' : `all ${v.edges.length} edges`} relaxed — serve the next smallest from the queue.`;
        const head = `serve ${b(v.key)}: it had the smallest key in the queue, distance ${esc(d)} — final now: any other way to ${esc(v.key)} goes through a vertex at least as far (weights ≥ 0).`;
        if (!v.edges.length) return `${head} It has no outgoing edges — a dead end.`;
        return `${head} Relax its ${plural(v.edges.length, 'edge')}: ${v.edges.map((e) => `${esc(v.key)} → ${k(e.to)} (${esc(weightOf(e))})`).join(', ')}.`;
      }
      case 'check': {
        const w = run.win;
        const from = k(w.from), to = k(w.to);
        const sum = `${esc(w.du)} + ${esc(weightOf(w))} = ${esc(w.nd)}`;
        const head = `${from} → ${to} (weight ${esc(weightOf(w))}): `;
        const viaOld = w.oldPrev ? ` (via ${k(w.oldPrev)})` : '';
        switch (w.outcome) {
          case 'discover': return `${head}${b(keyOf(m, w.to))} not discovered yet → distance ${sum}, previous = ${from}, append it to the queue.`;
          case 'improve': return `${head}${sum} &lt; ${esc(w.old)} → improve ${b(keyOf(m, w.to))}: distance ${esc(w.nd)}, previous = ${from}, update its key in the queue.${w.oldPrev ? ` The old way to ${to} (${k(w.oldPrev)} → ${to}) is dropped.` : ''}`;
          case 'tie': return `${head}${sum}, not &lt; ${esc(w.old)} — a tie: keep previous = ${w.oldPrev ? k(w.oldPrev) : '?'}, nothing changes.`;
          case 'worse': return `${head}${sum} &gt; ${esc(w.old)} — not shorter: ${to} keeps ${esc(w.old)}${viaOld}.`;
          case 'served': return `${head}${b(keyOf(m, w.to))} was already served — its distance ${esc(run.servedKey.get(w.to))} is final, skip.`;
          case 'self': return `${head}a self-loop — ${b(keyOf(m, w.to))} is being served, its distance is final, skip.`;
          default: return `${head}checked.`;
        }
      }
      case 'done':
        return summaryText(F, m, run);
      default:
        return '';
    }
  }
  if (rec.path) {
    const p = rec.path;
    const P = out.path;
    if (p.done && (p.ret === 'None' || p.ret === null) && !p.path.length) return `${b(p.target)} was never served by the last run, so there is no path — path_to returns None.`;
    if (p.done && p.path.length > 1) {
      const ws = P.weights;
      let s = `cheapest path to ${b(p.target)}: ${p.path.map(esc).join(' → ')}, cost ${ws.join(' + ')} = ${ws.reduce((x, y) => x + y, 0)} (${plural(p.path.length - 1, 'edge')}).`;
      if (P.fewest && P.fewest.length < p.path.length) s += ` The route ${P.fewest.map((o) => esc(keyOf(m, o))).join(' → ')} has fewer edges (${P.fewest.length - 1}) but costs ${P.fewestCost} — fewest edges is not cheapest, which is why BFS is not enough with weights.`;
      else if (!P.fewest) s += ' It is also the route with the fewest edges.';
      return s;
    }
    if (p.event === 'reverse') return `reverse: the walk went ${esc(p.target)} → source, so flip it to read source → ${esc(p.target)}: ${p.path.map(esc).join(' → ')}.`;
    if (p.path.length) {
      const lastK = p.path[p.path.length - 1];
      const v = m.verts.find((x) => x.key === lastK);
      const nxt = v && v.prev ? keyOf(m, v.prev) : null;
      return `walk back from ${b(p.target)} along previous: path = [${p.path.map(esc).join(', ')}]. ${nxt ? `${esc(lastK)}.previous is ${b(nxt)}.` : `${esc(lastK)}.previous is None — that is the source, stop.`}`;
    }
    return `path to ${b(p.target)}: follow previous links back from it to the source.`;
  }
  if (rec.opCall && rec.opCall.exc && negArg(rec.opCall)) return `${esc(rec.opCall.fn)}(${rec.opCall.args.map((x) => esc(argText(x))).join(', ')}): the weight is negative — check it before touching the graph.`;
  if (F.noRun) return F.pq ? 'Call dijkstra() to see the shortest paths.' : 'No priority queue found yet — Dijkstra needs one whose list holds [distance, vertex] pairs.';
  const bc = buildCaption(rec.build);
  if (bc) return bc;
  if (rec.lastRun) return summaryText(F, m, rec.lastRun).replace('queue empty → ', 'last run: ');
  return `graph: ${plural(m.verts.length, 'vertex')}, ${plural(m.verts.reduce((s, v) => s + v.edges.length, 0), 'edge')}.`;
}
