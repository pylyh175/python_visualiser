/* ═══════════════ Bellman-Ford facts (2026-12-07 Bellman-Ford design) ═══════════════
   Pure, no DOM: reads runner.py steps and gives one view model per step for
   panels/graphs/bellman.js.

   The graph is an edge list (edgeList.js finds and reads it). A run is a call
   that goes through the edges, again and again, and changes a table with one
   cost per vertex (`dist`). A step shows the state just BEFORE its line runs,
   so on a `for` line the loop variable is still the old one. Which lines take
   the next edge and start the next round is learned from the trace (loopsOf).

   The sums in captions are read from the code's table, the one on screen. What
   the rules are judged by is the pane's own answer (layersOf). */

import {
  esc, b, plural, merge, refOid, rootsOf, top, keyText, untangleRows,
  TEXT_ONLY_OVER, PATH_NAMES, missingBanner,
} from './graphModel.js';
import {
  findGraph, modelOf, directed, arrowLayout, callsOf, edgesOn, isScalar, num, oidOf, keyOf, cost, same, show, list,
} from './edgeList.js';
import { attrsOf } from '../kits/traceKit.js';

export const NEEDS = 'No edge list found — needs a class whose list of edges holds Edge objects with two ends (u, v) and a weight, and a method that checks every edge, round after round, against a dist table.';

const D_NAMES = ['dist', 'distance', 'distances', 'd', 'cost', 'costs'];
const P_NAMES = ['pred', 'predecessor', 'predecessors', 'prev', 'previous', 'parent', 'parents', 'came_from'];

/* ---------- the pane's own answer ---------- */

// The cheapest costs from s with at most 0, 1, 2 … edges, and the last edge of
// each path that got cheaper. It stops when nothing does; if something still
// does with as many edges as vertices, s reaches a negative cycle.
function layersOf(m, s) {
  let d = new Map(m.verts.map((v) => [v.oid, v.oid === s ? 0 : Infinity]));
  const L = [{ d, by: new Map() }];
  for (let k = 1; k <= m.verts.length; k++) {
    const next = new Map(d), by = new Map();
    for (const e of m.edges) {
      const t = d.get(e.u) + e.w;
      if (t < next.get(e.v) - 1e-9) { next.set(e.v, t); by.set(e.v, e); }
    }
    if (!by.size) break;
    L.push({ d: next, by });
    d = next;
  }
  return L;
}
const layer = (L, k = Infinity) => L[Math.min(k, L.length - 1)];
const endless = (L, m) => L.length > m.verts.length;
// The vertices on the cheapest path to v of at most k edges.
function wayTo(L, v, k = Infinity) {
  const way = [v];
  for (let j = Math.min(k, L.length - 1); j > 0; j--) {
    const e = L[j].by.get(way[0]);
    if (e) way.unshift(e.u);
  }
  return way;
}
// How many edges the cheapest path to each reached vertex has.
function hopsOf(L) {
  const end = layer(L).d;
  return new Map([...end].filter(([, c]) => c !== Infinity).map(([o, c]) => [o, L.findIndex((x) => same(x.d.get(o), c))]));
}

/* ---------- layout: by edges on the cheapest path (Q2) ---------- */

// Column k is what round k is sure to finish. Of the final graph, but with the
// paths of the first run, so that no later edge moves a vertex.
function cheapestLayout(then, s, last) {
  const L = layersOf(then, s);
  if (endless(L, then)) return null;
  const hops = hopsOf(L), pos = new Map(), used = new Map(), tree = new Set();
  const put = (o, col, extra) => { const row = used.get(col) || 0; used.set(col, row + 1); pos.set(o, { col, row, ...extra }); };
  for (const [o, k] of hops) { put(o, k); if (k) tree.add(`${L[k].by.get(o).u}>${o}`); }
  const levels = Math.max(...hops.values()) + 1;
  for (const v of last.verts) if (!hops.has(v.oid)) put(v.oid, levels, { unreached: true });
  const P = { pos, levels, hasRest: last.verts.length > hops.size, rows: Math.max(...used.values()) };
  return last.verts.length > TEXT_ONLY_OVER ? P : untangleRows(last, P, tree);
}

/* ---------- analyse ---------- */

// A dict (or a list, if the vertices are 0, 1, 2 …) with one plain value per
// vertex, as oid → value.
function tableAt(world, oid, m) {
  const n = world.get(oid || '');
  if (!n || (n.t !== 'dict' && n.t !== 'list')) return null;
  const items = n.t === 'dict' ? n.items.filter(Array.isArray) : n.items.map((x, k) => [k, x]);
  if (!items.every(([k, x]) => isScalar(k) && m.byOid.has(oidOf(k)) && (x === null || isScalar(x)))) return null;
  return new Map(items.map(([k, x]) => [oidOf(k), x]));
}
// What goes by one of these names: a variable, or else the graph's own.
function named(st, world, S, names) {
  const roots = rootsOf(st), attrs = attrsOf(world.get(S.graphOid));
  return names.flatMap((name) => [roots[name], attrs.get(name)].map(refOid).filter(Boolean).map((oid) => ({ name, oid })));
}
function tableIn(st, world, S, m, names, stale = []) {
  for (const x of named(st, world, S, names)) {
    const T = !stale.includes(x.oid) && tableAt(world, x.oid, m);
    if (T) return { ...x, T };
  }
  return null;
}

// The functions that go through the edges, and how:
//   heads   the lines that take the next edge → the lines run right after them
//   relax   the first of them: the edges of a round; any other is a last check
//   loop    the lines of a round's inner loop; hdr is its first
//   outer   the line that starts the next round, or null for a single one
//   rounds  the lines run right after `outer` when a round does start
function loopsOf(steps, edgeOf) {
  const calls = new Map();
  for (const st of steps) {
    const t = top(st);
    if (st.stack.length < 2 || t.fn.startsWith('<')) continue;
    if (!calls.has(t.id)) calls.set(t.id, { fn: t.fn, ss: [] });
    calls.get(t.id).ss.push(st);
  }
  const out = new Map();
  for (const fn of new Set([...calls.values()].map((c) => c.fn))) {
    const runs = [...calls.values()].filter((c) => c.fn === fn).map((c) => c.ss);
    if (!runs.some((ss) => new Set(ss.map(edgeOf).filter(Boolean)).size > 1)) continue;
    const heads = new Map();
    for (const ss of runs) ss.forEach((st, i) => {
      const e = edgeOf(st);
      if (i && e && e !== edgeOf(ss[i - 1])) heads.set(ss[i - 1].line, (heads.get(ss[i - 1].line) || new Set()).add(st.line));
    });
    if (!heads.size) continue;
    const relax = heads.keys().next().value, loop = new Set([relax]), gaps = [];
    for (const ss of runs) {
      let pass = null, from = 0;
      ss.forEach((st, i) => {
        if (!i || ss[i - 1].line !== relax || !heads.get(relax).has(st.line)) return;
        const e = edgeOf(st), between = ss.slice(from, i + 1).map((x) => x.line);
        if (pass && !pass.has(e)) for (const l of between.slice(0, -1)) loop.add(l);
        else { gaps.push({ between, again: !!pass }); pass = new Set(); }
        pass.add(e);
        from = i;
      });
    }
    const again = gaps.filter((g) => g.again).flatMap((g) => g.between);
    const outer = again.length ? again.reduce((x, y) => Math.min(x, y)) : null;
    const rounds = new Set(outer === null ? [] : gaps.map((g) => g.between[g.between.lastIndexOf(outer) + 1]));
    out.set(fn, { heads, relax, loop, hdr: [...loop].reduce((x, y) => Math.min(x, y)), outer, rounds });
  }
  return out;
}

export function analyse(steps) {
  const F = { steps, schema: null, first: -1, recs: [], noRun: true };
  if (!steps || !steps.length) return F;
  const end = new Map();
  for (const st of steps) merge(end, st);
  const S = findGraph(end);
  if (!S) return F;
  F.schema = S;
  S.graphName = steps.map((st) => Object.entries(rootsOf(st)).find(([k, r]) => k !== 'self' && refOid(r) === S.graphOid)).find(Boolean)?.[0] || 'self';
  const last = directed(modelOf(end, S));
  const edges = steps.map((st) => {
    const o = Object.entries(rootsOf(st)).filter(([n]) => n !== 'self').map(([, r]) => refOid(r)).find((x) => x && end.get(x)?.cls === S.eCls);
    return o ? `e${o}` : null;
  });
  const at = new Map(steps.map((st, i) => [st, i]));
  const loops = loopsOf(steps, (st) => edges[at.get(st)]);

  // A run changes the costs; a function that only prints the edges does not.
  const seen = new Map(), changes = new Set(), early = new Map();
  for (const st of steps) {
    merge(early, st);
    const t = top(st), D = loops.has(t.fn) && tableIn(st, early, S, last, D_NAMES);
    if (!D) continue;
    const txt = JSON.stringify([...D.T]);
    if (seen.has(t.id) && seen.get(t.id) !== txt) changes.add(t.fn);
    seen.set(t.id, txt);
  }
  for (const fn of loops.keys()) if (!changes.has(fn)) loops.delete(fn);
  F.noRun = !loops.size;

  // If that function does one round only, the run is the method that calls it:
  // the one that is given the source.
  const given = (f) => Object.entries(f.args || {}).some(([k, x]) => k !== 'self' && isScalar(x) && last.byOid.has(oidOf(x)));
  const ofGraph = (f) => String(f.oid) === S.graphOid;
  const runFns = new Set();
  for (const st of steps) if (loops.has(top(st).fn)) {
    let d = st.stack.length - 1;
    while (d > 1 && !given(st.stack[d]) && ofGraph(st.stack[d - 1])) d--;
    runFns.add(st.stack[d].fn);
  }
  const pathFns = new Set(steps.filter((st) => ofGraph(top(st)) && PATH_NAMES.some((n) => Array.isArray(st.locals[n]))).map((st) => top(st).fn));
  const calls = callsOf(steps, (f) => (runFns.has(f.fn) ? 'run' : !ofGraph(f) ? null : pathFns.has(f.fn) ? 'path' : 'graph'));
  F.calls = [...calls.values()];

  const world = new Map();
  let prev = null, rs = null, ps = null, lastRun = null, path = null, note = null, error = null;
  steps.forEach((st, i) => {
    merge(world, st);
    const both = modelOf(world, S);
    const model = both && directed(both);
    if (model && F.first < 0) F.first = i;
    const rec = { model, run: null };
    const on = st.stack.map((f) => calls.get(f.id)).filter(Boolean);
    const call = on.find((c) => c.kind === 'run'), walk = on.find((c) => c.kind === 'path');
    if (model && rs && rs.call !== call) {
      if (rs.call.exc) finish(rs, model, true);
      if (rs.vals.size) lastRun = { ...viewOf(rs, model), failed: rs.call.exc };
      rs = null;
    }
    if (call && model) {
      if (!rs) rs = newRun(call, model, lastRun, named(st, world, S, [...D_NAMES, ...P_NAMES]).map((x) => x.oid));
      if (loops.has(top(st).fn)) advance(rs, st, i, model, { S, world, L: loops.get(top(st).fn), eid: edges[i] });
      if ((st.ret || []).some((r) => r.id === call.id)) { finish(rs, model, false); rs.phase = 'done'; }
      rec.run = viewOf(rs, model);
      ps = null; path = null; note = null; error = null;
    } else if (model) {
      if (walk) {
        if (!ps || ps.call !== walk) ps = { call: walk, list: [], at: null };
        path = stepPath(ps, st, model);
        note = null; error = null;
      } else ps = null;
      const failed = F.calls.find((c) => c.excAt === i);
      if (failed) { error = failed; path = null; }
      else if (on.some((c) => c.kind === 'graph' && !c.exc) && !walk) error = null;
      const ne = model.edges.filter((e) => !prev?.edgeById.has(e.id));
      const nv = model.verts.filter((v) => !prev?.byOid.has(v.oid));
      const order = prev && !ne.length && prev.edges.length === model.edges.length && model.edges.some((e, k) => e.id !== prev.edges[k].id);
      if (ne.length) note = { edge: ne[ne.length - 1] };
      else if (nv.length) note = { verts: nv.map((v) => v.key) };
      else if (order) note = { order: model.edges.every((e, k) => e.id === prev.edges[prev.edges.length - 1 - k].id) ? 'reversed' : 'changed' };
      if (ne.length || nv.length || order) path = null;
    }
    Object.assign(rec, { lastRun, path, note, error });
    F.recs.push(rec);
    prev = model;
  });

  // The layout, and what its columns mean.
  const one = F.recs.find((r) => r.run && r.model.byOid.has(r.run.source));
  const cheapest = one && cheapestLayout(one.model, one.run.source, last);
  F.start = cheapest ? one.run.source : last.verts[0]?.oid;
  F.layout = cheapest || arrowLayout(last);
  F.colNote = last.verts.length ? `columns: edges on the ${cheapest ? 'cheapest' : 'shortest'} path from ${keyOf(last, F.start)}` : '';
  F.textOnly = last.verts.length > TEXT_ONLY_OVER;
  return F;
}

// The plain arguments of a call: the tracer writes an object (the graph) out as a text.
const plain = (args) => args.filter((x) => isScalar(x) && !/^\w+ instance \{/.test(x));
// Of those, the vertex it starts from, in the graph or not.
const sourceOf = (m, args) => { const xs = plain(args); return xs.find((x) => m.byOid.has(oidOf(x))) ?? xs[0]; };

// stale: the tables that were there before the run.
const newRun = (call, m, before, stale) => {
  const key = sourceOf(m, call.args);
  return {
    call, before, stale, key: key === undefined ? null : keyText(key), source: key === undefined ? null : oidOf(key),
    own: null, hops: new Map(), D: null, P: null, vals: new Map(), line: null, phase: 'start', rounds: [], rows: [], live: false, final: false,
    seen: new Set(), marks: new Map(), tint: new Set(), via: new Map(), win: null, checks: 0, improved: 0, said: new Set(),
    neg: null, bad1: null, bad2: null, bad3: null,
    J: { round: new Map(), edge: new Map(), change: new Map() },   // click targets, complete once analyse is done
  };
};
const push = (map, k, x) => map.set(k, (map.get(k) || []).concat(x));
const now = (rs, o) => rs.vals.get(o) ?? Infinity;
const pre = (rs, m, o) => { const x = rs.P && rs.P.T.get(o); return isScalar(x) && m.byOid.has(oidOf(x)) ? oidOf(x) : null; };

// One step of a run, in the function that goes through the edges. Maps and
// lists are replaced, never changed in place: every step's view keeps its own.
function advance(rs, st, i, m, { S, world, L, eid }) {
  const was = rs.line, line = st.line;
  rs.line = line;
  const takes = !!eid && m.edgeById.has(eid) && !!L.heads.get(was)?.has(line), starts = was === L.outer && L.rounds.has(line);
  if (takes || starts) rs.stale = [];   // code that has filled its old tables in again
  rs.D = tableIn(st, world, S, m, D_NAMES, rs.stale) || rs.D;
  rs.P = tableIn(st, world, S, m, P_NAMES, rs.stale) || rs.P;
  readCosts(rs, i, m);
  if (rs.win && !rs.neg) findCycle(rs, m);

  if (takes && was === L.relax) {
    if (!rs.live || rs.phase === 'roundEnd' || rs.seen.has(eid)) newRound(rs, i, m);
    rs.phase = 'check';
    startCheck(rs, i, m, eid);
  } else if (takes || (L.heads.has(line) && line !== L.relax && rs.phase !== 'last')) {
    if (!rs.final) { closeRound(rs, m); fewRounds(rs, m); rs.final = true; rs.marks = new Map(); rs.J.final = i; }
    rs.phase = takes ? 'last' : 'final';
    if (takes) startCheck(rs, i, m, eid); else rs.win = null;
  } else if (rs.phase === 'last' && L.heads.has(was)) {
    rs.phase = 'after';
    rs.win = null;
  } else if (rs.final) {
    if (rs.win && L.heads.has(line)) rs.win = { ...rs.win, end: true };
  } else if (starts) {
    newRound(rs, i, m);
    rs.phase = 'round';
  } else if (rs.phase === 'check' && (line === L.outer || (was === L.hdr && !L.loop.has(line)))) {
    endPass(rs, m);
  } else if (!rs.rounds.length) {
    rs.phase = !rs.vals.size ? 'start' : rs.vals.size === m.verts.length && [...rs.vals.values()].includes(0) ? 'ready' : 'fill';
  } else if (rs.win && line === L.hdr) rs.win = { ...rs.win, end: true };
}

// What has changed in the code's costs since the step before.
function readCosts(rs, i, m) {
  if (!rs.D) return;
  for (const [o, x] of rs.D.T) {
    const c = cost(x);
    if (rs.vals.has(o) && same(rs.vals.get(o), c)) continue;
    rs.vals = new Map(rs.vals).set(o, c);
    push(rs.J.change, o, { i, k: rs.rounds.length });
    if (!rs.rounds.length) continue;
    rs.improved++;
    rs.rounds = rs.rounds.map((r, k) => (k === rs.rounds.length - 1 ? { ...r, n: r.n + 1 } : r));
    rs.tint = new Set(rs.tint).add(o);
    if (rs.win && rs.win.v === o && !rs.win.wrote && rs.phase === 'check') wrote(rs, m, c);
  }
}

// The check in hand has changed the cost of its vertex v.
function wrote(rs, m, c) {
  const { eid, v } = rs.win;
  rs.via = new Map(rs.via).set(v, eid);
  // The edges that would pass the news on: checked already this round, or still to come?
  const helps = rs.neg ? [] : m.edges.filter((e) => e.u === v && e.v !== v && c + e.w < now(rs, e.v) - 1e-9).map((e) => e.id);
  const late = helps.filter((id) => rs.seen.has(id)), soon = helps.filter((id) => !rs.seen.has(id));
  const first = late.length > 0 && !rs.said.has('late');
  if (first) rs.said.add('late');
  rs.win = { ...rs.win, wrote: true, now: c, late, soon, first };
}

// Does the way back from v lead to v again? Then every lap is cheaper (Q8).
function findCycle(rs, m) {
  const { v, u, wrote: changed } = rs.win;
  if (!changed || (rs.P && rs.P.T.size && pre(rs, m, v) !== u)) return;   // its pred is not set yet
  const way = [v];
  let w = 0;
  for (let e = m.edgeById.get(rs.via.get(v)); e && way.length <= m.verts.length; e = e.u === v ? null : m.edgeById.get(rs.via.get(e.u))) {
    way.unshift(e.u);
    w += e.w;
  }
  if (way.length < 2 || way[0] !== v || w > -1e-9) return;
  foundCycle(rs, m, way, w);
  rs.win = { ...rs.win, found: rs.neg };
}
function foundCycle(rs, m, oids, w) {
  const reach = new Set(oids);
  for (const o of reach) for (const e of m.edges) if (e.u === o) reach.add(e.v);
  rs.neg = { oids, w, reach };
}
// The same from the pane's own answer, if the preds have not shown it by the
// last check: a path with as many edges as vertices meets one of them twice.
function ownCycle(rs, m) {
  const L = rs.own, way = wayTo(L, layer(L).by.keys().next().value);
  const j = way.findIndex((o, k) => way.indexOf(o) < k), oids = way.slice(way.indexOf(way[j]), j + 1);
  foundCycle(rs, m, oids, edgesOn(m, oids).reduce((s, e) => s + e.w, 0));
}

function newRound(rs, i, m) {
  if (!rs.rounds.length) {
    if (!rs.source) rs.source = [...rs.vals].find(([, c]) => c === 0)?.[0] || null;
    rs.rows = [{ k: 0, d: rs.vals, won: new Set() }];
    rs.own = layersOf(m, rs.source);
    rs.hops = hopsOf(rs.own);
  }
  closeRound(rs, m);
  const k = rs.rounds.length + 1;
  Object.assign(rs, { rounds: rs.rounds.concat({ k, n: 0 }), marks: new Map(), tint: new Set(), seen: new Set(), live: true, win: null });
  rs.J.round.set(k, i);
}

// Every edge has had its turn, or the code has left the loop: rule 1.
function endPass(rs, m) {
  rs.phase = 'roundEnd';
  rs.win = null;
  if (rs.seen.size < m.edges.length && !rs.bad1) rs.bad1 = { k: rs.rounds.length, n: rs.seen.size, of: m.edges.length };
}

// The round's costs stay in the table: rule 2. Not yet in endPass: code that
// keeps two tables puts the new one in place after the loop.
function closeRound(rs, m) {
  if (!rs.live) return;
  if (rs.phase === 'check') endPass(rs, m);
  rs.live = false;
  rs.rows = rs.rows.concat({ k: rs.rounds.length, d: rs.vals, won: rs.tint });
  judge(rs, m, rs.rounds.length);
}

// Are the costs at least as good as every path of up to k edges, and never too
// good? With a negative cycle in reach that means nothing.
function judge(rs, m, k) {
  if (rs.bad2 || !rs.own || !rs.D || endless(rs.own, m)) return;
  const high = layer(rs.own, k).d, low = layer(rs.own).d;
  for (const { oid } of m.verts) {
    const has = now(rs, oid), under = has < low.get(oid) - 1e-9;
    if (under || has > high.get(oid) + 1e-9) { rs.bad2 = { v: oid, k, has, want: (under ? low : high).get(oid), way: wayTo(rs.own, oid, k) }; return; }
  }
}

// It may stop after n − 1 rounds, or after one that changed nothing: rule 1.
function fewRounds(rs, m) {
  const k = rs.rounds.length, of = m.verts.length - 1;
  if (k < of && (!k || rs.rounds[k - 1].n) && !rs.bad1 && !(rs.own && endless(rs.own, m))) rs.bad1 = { few: k, of };
}

// The run is over: all rules.
function finish(rs, m, failed) {
  if (rs.phase === 'done' || !rs.D || !m.byOid.has(rs.source)) return;
  if (failed && rs.phase === 'check') rs.phase = 'roundEnd';   // stopped on purpose, not a round cut short
  closeRound(rs, m);
  rs.own = rs.own || layersOf(m, rs.source);
  const n = m.verts.length, k = rs.rounds.length;
  if (endless(rs.own, m)) {
    if (!failed && !rs.final && k < n && !rs.bad2) rs.bad2 = { missed: true };
    return;
  }
  fewRounds(rs, m);
  if (failed) { rs.bad2 = rs.bad2 || { failed: true }; return; }
  judge(rs, m, Infinity);
  if (!rs.P || !rs.P.T.size) return;
  const want = layer(rs.own).d;
  for (const { oid: v } of m.verts) {
    if (rs.bad3 || now(rs, v) === Infinity || !same(now(rs, v), want.get(v))) continue;
    const p = pre(rs, m, v);
    if (v === rs.source) { if (p && p !== v) rs.bad3 = { v, root: p }; continue; }
    const way = [v];
    while (way[0] !== rs.source && way.length <= n) { const x = pre(rs, m, way[0]); if (!x) break; way.unshift(x); }
    const es = edgesOn(m, way), gap = es.findIndex((e) => !e), sum = es.reduce((s, e) => s + (e ? e.w : 0), 0);
    if (way[0] !== rs.source || gap >= 0 || !same(sum, now(rs, v))) rs.bad3 = { v, has: now(rs, v), sum, stuck: way[0] !== rs.source ? way[0] : null, round: way.length > n, gap: gap >= 0 ? [way[gap], way[gap + 1]] : null };
  }
}

function startCheck(rs, i, m, eid) {
  const e = m.edgeById.get(eid), last = rs.phase === 'last';
  const a = now(rs, e.u), c = now(rs, e.v), t = a + e.w, better = t < c && !same(t, c);
  const outcome = a === Infinity ? 'far'
    : better ? (c === Infinity ? 'first' : 'better')
    : e.u === e.v ? 'loop'
    : e.v === rs.source ? (same(t, c) ? 'zero' : 'trip')
    : !same(t, c) ? 'longer' : rs.via.get(e.v) === eid ? 'own' : 'tie';
  if (last && better) {
    rs.own = rs.own || layersOf(m, rs.source);
    if (!endless(rs.own, m)) rs.bad2 = rs.bad2 || { early: e };
    else if (!rs.neg) ownCycle(rs, m);
  }
  // Dijkstra serves the nearest vertex first and never looks back: v before u.
  const dijkstra = outcome === 'better' && !last && !rs.neg && e.w < 0 && c <= a && !rs.said.has('dijkstra');
  if (dijkstra) rs.said.add('dijkstra');
  if (!last) { rs.checks++; rs.seen = new Set(rs.seen).add(eid); }
  rs.marks = new Map(rs.marks).set(eid, a === Infinity ? 'far' : !better ? 'no' : last ? 'bad' : 'yes');
  push(rs.J.edge, eid, i);
  rs.win = { eid, u: e.u, v: e.v, w: e.w, a, c, t, better, outcome, dijkstra, last, lap: !!rs.neg, had: pre(rs, m, e.v), via: rs.via.get(e.v), wrote: false, now: c, end: false };
}

const viewOf = (rs, m) => ({
  phase: rs.phase, win: rs.win, key: rs.key ?? (rs.source ? keyOf(m, rs.source) : ''), source: rs.source, rounds: rs.rounds, rows: rs.rows, live: rs.live, final: rs.final, marks: rs.marks, tint: rs.tint,
  checks: rs.checks, improved: rs.improved, vals: rs.vals, preds: rs.P && new Map(m.verts.map((v) => [v.oid, pre(rs, m, v.oid)])), hasPred: rs.P && rs.P.T, via: rs.via, hops: rs.hops, own: rs.own,
  endless: !!rs.own && endless(rs.own, m), dName: rs.D ? rs.D.name : 'dist', pName: rs.P ? rs.P.name : 'pred',
  neg: rs.neg, bad1: rs.bad1, bad2: rs.bad2, bad3: rs.bad3, J: rs.J, fn: rs.call.fn, vertsThen: m.verts.length, edgesThen: m.edges.length, before: rs.before && { ...rs.before, before: null },
  done: rs.phase === 'done',
});

// One step of path_to(v): the list so far, source first, and where the walk is.
function stepPath(ps, st, m) {
  const c = ps.call, key = c.args.find(isScalar), to = key === undefined ? null : oidOf(key);
  if (top(st).id === c.id) {
    const l = PATH_NAMES.map((n) => st.locals[n]).find(Array.isArray);
    if (l) ps.list = l.filter(isScalar).map(oidOf).filter((o) => m.byOid.has(o));
    const x = st.locals[c.argNames[0]];
    ps.at = isScalar(x) && m.byOid.has(oidOf(x)) ? oidOf(x) : null;
  }
  const ret = (st.ret || []).find((r) => r.id === c.id);
  const turned = ps.list[ps.list.length - 1] === to;
  return { fn: c.fn, to, at: ps.at, list: turned ? ps.list : [...ps.list].reverse(), turned, done: !!ret, none: !!ret && ret.value === null };
}

export const graphFound = (F) => !!F.schema && F.first >= 0;

/* ---------- one view model per step ---------- */

// The run is over, and its costs mean something.
const sureOf = (R) => R.done && !R.failed && !R.neg && !R.endless;

export function frameAt(F, i) {
  const rec = F.recs[i];
  if (!rec || !rec.model) return null;
  const S = F.schema, m = rec.model, run = rec.run, R = run || rec.lastRun, P = rec.path;
  const w = run ? run.win : null;
  const out = {
    model: m, layout: F.layout, textOnly: F.textOnly, halos: [], states: new Map(), vclass: new Map(), edgeMarks: new Map(), badges: new Map(),
    startOid: null, dimCols: !!R && !!R.source && R.source !== F.start, colNote: F.colNote, path: null, rounds: null, edges: null, table: null, rules: null, counters: null,
    banner: null, caption: '', jumps: R ? R.J : null, graphName: S.graphName, schema: S, live: !!run, fnName: R ? R.fn : null, startKey: R ? R.key : null,
  };
  const sure = !!R && sureOf(R);
  if (R && m.byOid.has(R.source)) out.startOid = R.source;

  // Vertices: reached amber, for any cost can still drop; teal once the run is over (Q5).
  for (const { oid: o } of m.verts) {
    const c = R ? R.vals.get(o) : undefined, cls = [];
    out.states.set(o, c === undefined || c === Infinity ? 'plain' : sure ? 'served' : 'queued');
    if (c !== undefined) {
      out.badges.set(o, { d: show(c), from: w && w.v === o && w.wrote ? show(w.c) : null });
      if (!sure && c !== Infinity) cls.push('dj-tent');
    }
    if (run && run.live && run.tint.has(o)) cls.push('bl-won');
    if (w && (o === w.u || o === w.v)) cls.push('bl-end');
    if (R && R.neg && R.neg.oids.includes(o)) cls.push('bl-neg');
    if (cls.length) out.vclass.set(o, cls.join(' '));
  }

  // Edges: the pred of every vertex, the edge in hand and the one it has just replaced.
  const mark = (way, as) => { for (const e of edgesOn(m, way)) if (e) out.edgeMarks.set(e.id, as); };
  if (R) for (const { oid: o } of m.verts) {
    const p = R.preds ? R.preds.get(o) : null, by = m.edgeById.get(R.via.get(o));
    if (by && (!R.preds || by.u === p)) out.edgeMarks.set(by.id, 'tree');
    else if (p) mark([p, o], 'tree');
  }
  if (w) {
    const old = m.edgeById.get(w.via);
    if (w.wrote && old && old.id !== w.eid && (!run.preds || run.preds.get(w.v) === w.u)) out.edgeMarks.set(old.id, 'dropped');
    out.edgeMarks.set(w.eid, 'check');
  }
  if (R && R.neg) mark(R.neg.oids, 'back');
  if (w && R.neg && w.lap) out.edgeMarks.set(w.eid, 'check');
  if (P) {
    const oids = P.at && P.list.length && !P.list.includes(P.at) ? [P.at, ...P.list] : P.list;
    if (oids.length) out.path = { oids, walk: P.done ? null : P.at };
    mark(oids, 'route');
  }

  if (R) {
    out.rounds = roundsOf(R, run);
    out.edges = m.edges.map((e) => ({ id: e.id, u: keyOf(m, e.u), v: keyOf(m, e.v), w: num(e.w), state: w && w.eid === e.id && !(w.last && w.better) ? 'now' : (run && run.marks.get(e.id)) || 'wait' }));
    if (R.vals.size) out.table = tableOf(F, i, m, R, run, w, P);
    out.counters = { round: R.rounds.length, of: R.vertsThen - 1, checks: R.checks, improved: R.improved };
    if (m.byOid.has(R.source)) out.rules = rulesOf(m, R);
  }
  if (rec.error) {
    const k = missingKey(m, rec.error);
    out.banner = k !== null ? missingBanner({ ...S, vertsAttr: S.vertsAttr || 'vertices' }, m, k)
      : `${rec.error.fn}() raised ${rec.error.exc}${rec.error.kind === 'run' && R && R.neg ? `: the cycle ${R.neg.oids.map((o) => keyOf(m, o)).join(' → ')} costs ${num(R.neg.w)}` : ''}`;
  }
  out.caption = caption(F, rec, m);
  return out;
}

// The rounds 1 … n − 1, and the last check (Q4). A round not needed fades.
function roundsOf(R, run) {
  const k = R.rounds.length, over = !run || R.final || R.done;
  const items = [];
  for (let j = 1; j <= Math.max(R.vertsThen - 1, k); j++) {
    items.push({ id: j, n: j <= k ? R.rounds[j - 1].n : null, state: j > k ? (over ? 'rest' : 'wait') : j === k && run && R.live && R.phase !== 'roundEnd' ? 'now' : 'taken' });
  }
  const last = { id: 'check', n: null, state: !R.final ? (over ? 'rest' : 'wait') : run && ['final', 'last'].includes(R.phase) ? 'now' : R.failed ? 'bad' : 'taken' };
  return { items: items.concat(last), past: !run };
}

// One row of costs per round, the one in progress, and the preds (Q3).
function tableOf(F, i, m, R, run, w, P) {
  const os = m.verts.map((v) => v.oid), key = (o) => keyOf(m, o), d = R.dName;
  const before = run && !run.rounds.length ? F.recs[i - 1]?.run : null;   // filling it in
  const live = R.live || !R.rows.length;
  const rows = R.rows.map((r) => ({ ...r, label: r.k ? `round ${r.k}` : 'start' }));
  if (live) rows.push({ k: 'now', label: !R.rows.length ? 'start' : R.phase === 'roundEnd' ? `round ${R.rounds.length}` : 'now', d: R.vals, won: R.tint });
  const cells = (r, lit) => os.map((o) => {
    const c = r.d.get(o), cls = [];
    let txt = c === undefined ? '' : show(c);
    if (c === Infinity) cls.push('bl-inf');
    if (r.won.has(o)) cls.push(lit && live ? 'bl-won' : 'bl-chg');
    if (lit && w && o === w.u && w.outcome !== 'far') cls.push('bl-from');
    if (lit && w && o === w.v) {
      cls.push(w.wrote ? 'bl-new' : w.last && w.better ? 'bl-bad' : 'bl-t');
      if (w.wrote) txt = `${show(w.c)}→${txt}`;
    }
    if (lit && before && c !== undefined && before.vals.get(o) !== c) cls.push('bl-new');
    if (lit && P && o === P.to) cls.push('bl-t');
    return { id: `${r.k}|${o}`, txt, cls: cls.join(' '), title: c === undefined ? '' : `${d}[${key(o)}] ${r.k === 'now' ? 'now' : r.k ? `after round ${r.k}` : 'at the start'}: ${c === Infinity ? 'not reached' : num(c)}` };
  });
  const out = rows.map((r, n) => ({ label: r.label, live: n === rows.length - 1 && !!run, cells: cells(r, n === rows.length - 1) }));
  const preds = R.hasPred && os.map((o) => {
    const p = R.preds.get(o), cls = [];
    if (!p) cls.push('bl-inf');
    if (w && w.v === o && w.wrote && p !== w.had) cls.push('bl-new');
    if (P && P.list.length && P.list.includes(o)) cls.push(o === P.at && !P.done ? 'bl-t' : 'bl-chg');
    return { id: `now|${o}`, txt: !R.hasPred.has(o) ? '' : p ? key(p) : '–', cls: cls.join(' '), title: !R.hasPred.has(o) ? '' : p ? `the cheapest path to ${key(o)} comes from ${key(p)}` : 'None' };
  });
  return { name: d, keys: os.map(key), rows: out, pred: preds ? { label: R.pName, cells: preds } : null };
}

function rulesOf(m, R) {
  const K = (o) => keyOf(m, o), way = (os) => os.map(K).join(' → ');
  const rule = (n, bad, text, why) => ({ n, ok: !bad, text: bad ? `${text} — ${why(bad)}` : text });
  const held = (r) => (r.ok && R.neg ? { ...r, ok: null, text: 'paused (negative cycle)' } : r);
  const out = [
    rule(1, R.bad1, 'every edge, every round', (x) => (x.few !== undefined ? x.few ? `only ${x.few} of ${x.of} rounds, and the last one still changed something` : 'there is no round at all' : `round ${x.k} checked ${x.n} of ${x.of}`)),
    held(rule(2, R.bad2, (R.bad2 ? !(R.bad2.k < Infinity) : sureOf(R)) ? 'no edge helps any more' : 'round k: paths of k edges', (x) => (
      x.missed ? 'one still does, and the code does not notice the negative cycle'
      : x.early ? `${K(x.early.u)} → ${K(x.early.v)} still does`
      : x.failed ? 'it gives up, but there is no negative cycle'
      : x.want === Infinity ? `${K(x.v)} is ${show(x.has)}, but there is no such path`
      : `${K(x.v)} is ${show(x.has)}${x.k === Infinity ? '' : ` after round ${x.k}`}, but ${x.way.length > 1 ? way(x.way) : 'staying there'} costs ${show(x.want)}`))),
  ];
  if (R.hasPred) out.push(held(rule(3, R.bad3, `${R.pName} leads back to ${R.key}`, (x) => (
    x.root ? `${K(x.v)} is the source, yet its ${R.pName} is ${K(x.root)}`
    : x.stuck === x.v && !x.round ? `${K(x.v)} has none`
    : `from ${K(x.v)} it ${x.round ? 'goes round in a circle' : x.stuck ? `ends at ${K(x.stuck)}` : x.gap ? `takes ${way(x.gap)}, which is not an edge` : `costs ${num(x.sum)}, not ${show(x.has)}`}`))));
  return out;
}

/* ---------- captions (Q6, Q8, Q9, Q10) ---------- */

const missingKey = (m, e) => plain(e.kind === 'run' ? [sourceOf(m, e.args)] : e.args.slice(0, 2)).map(keyText).find((k) => !m.byOid.has(`v${k}`)) ?? null;
const plus = (w) => `${w < 0 ? '−' : '+'} ${num(Math.abs(w))}`;
const MEANINGLESS = ' <span class="tp-cap-muted">(not a real cost: it goes round the negative cycle)</span>';

function checkText(m, R, w) {
  const K = (o) => esc(keyOf(m, o)), arrow = (id) => { const e = m.edgeById.get(id); return e ? `${K(e.u)} → ${K(e.v)}` : '?'; };
  const u = K(w.u), v = K(w.v), c = show(w.c), d = esc(R.dName), me = `${u} → ${v}: `;
  const sum = `${num(w.a)} ${plus(w.w)} = ${show(w.t)}`;
  if (w.wrote && !w.better) return `${me}${w.outcome === 'far' ? `${u} is not reached` : `${sum}, which is not cheaper`}, yet the code changes ${c} to <b>${show(w.now)}</b>.`;
  if (w.wrote && w.found) return `The way to ${v} now starts at ${v} itself: ${w.found.oids.map(K).join(' → ')} costs ${num(w.found.w)}. <b>A negative cycle</b>: every lap is cheaper still, so there is no cheapest path.`;
  if (w.wrote && !w.end) {
    const set = R.preds && R.preds.get(w.v) === w.u && w.had !== w.u;
    return set ? `${esc(R.pName)}[${v}] = <b>${u}</b>: the way to ${v} now comes from ${u}.` : `${d}[${v}] = <b>${show(w.now)}</b>, the cheapest so far.`;
  }
  if (w.wrote) {
    // The way there, unless a part of it has got cheaper since: that news is still on its way.
    const way = [w.v];
    for (let e; (e = m.edgeById.get(R.via.get(way[0]))) && way.length <= m.verts.length;) way.unshift(e.u);
    const fits = way[0] === R.source && same(way.slice(1).reduce((s, o) => s + m.edgeById.get(R.via.get(o)).w, 0), w.now);
    const late = w.late.map(arrow), soon = w.soon.map(arrow), ends = w.late.map((id) => K(m.edgeById.get(id).v));
    const tail = !late.length ? (soon.length ? ` <b>In time</b> for ${list(soon, 'and')}, still to come in this round.` : '')
      : ` <b>Too late</b> for ${list(late, 'and')}${w.first ? `: already checked in this round, so ${list(ends, 'and')} must wait for the next` : ' in this round'}${soon.length ? `, in time for ${list(soon, 'and')}` : ''}.`;
    return `${v} now costs <b>${show(w.now)}</b>${fits && !R.neg ? `: ${way.map(K).join(' → ')}` : ''}.${tail}`;
  }
  if (w.outcome === 'far') return `${me}${layer(R.own).d.get(w.u) === Infinity ? `${u} <b>cannot be reached</b> from ${esc(R.key)}` : `${u} is <b>not reached yet</b>`} (∞), so this edge cannot help${w.last ? '' : R.own && layer(R.own).d.get(w.u) === Infinity ? '' : ' now'}.`;
  if (w.last) {
    if (!w.better) return `${me}${sum}, no better than ${c}: this edge <b>no longer helps</b>.`;
    return `${me}${sum} &lt; ${c}: this edge <b>still helps</b>${R.endless ? ` after ${plural(R.rounds.length, 'round')}, which only <b>a negative cycle</b> can do` : ', so the rounds stopped too early'}.`;
  }
  const kept = w.better && w.end ? ` But the code keeps ${c}.` : '';
  const lost = w.lap && R.neg.reach.has(w.u) ? MEANINGLESS : '';
  switch (w.outcome) {
    case 'first': return `${me}${sum} &lt; ∞: <b>the first path</b> to ${v}.${kept}${lost}`;
    case 'better': {
      const old = m.edgeById.get(w.via), onCycle = w.lap && edgesOn(m, R.neg.oids).some((e) => e && e.id === w.eid);
      if (onCycle) return `${me}${sum} &lt; ${c}: <b>another lap</b> of the negative cycle, ${num(w.c - w.t)} cheaper.${kept}`;
      if (w.v === R.source) return `${me}${sum} &lt; ${c}: even ${v}, the source, seems to get cheaper.${kept}${lost}`;
      return `${me}${sum} &lt; ${c}: <b>cheaper</b>${!old ? '' : old.id === w.eid ? `, because ${u} itself got cheaper` : ` than from ${K(old.u)}`}.${w.dijkstra ? ` <b>Dijkstra</b> would have called ${v} final at ${c}, before looking at this edge.` : ''}${kept}${lost}`;
    }
    case 'loop': return `${me}${sum} ${same(w.t, w.c) ? '=' : '&gt;'} ${c}: <b>a self-loop</b>, no better than staying at ${v}.`;
    case 'zero': return `${me}${sum}, back at the source for nothing: <b>a cycle that costs 0</b>. That is fine, only less than 0 is not.`;
    case 'trip': return `${me}${sum} &gt; ${c}: back at the source, <b>a round trip</b>. Staying there costs ${c}.`;
    case 'own': return `${me}${sum}. ${v} <b>already comes this way</b>, so nothing changes.`;
    case 'tie': return `${me}${sum}, <b>a tie</b> with ${c}. Not cheaper, so nothing changes.`;
    default: return `${me}${sum} &gt; ${c}: <b>longer</b>, so ${v} stays ${c}.`;
  }
}

const unreached = (m, R) => m.verts.filter((v) => R.vals.get(v.oid) === Infinity).map((v) => esc(v.key));

function roundEndText(m, R) {
  const { k, n } = R.rounds[R.rounds.length - 1];
  if (!n) return `Round ${k} changed <b>nothing</b>. No edge helps any more, so none ever will${k < R.vertsThen - 1 ? ': the rounds left can be skipped' : ''}.`;
  const who = list([...R.tint].map((o) => esc(keyOf(m, o))), 'and');
  const s = `Round ${k} is done: <b>${plural(n, 'change')}</b> (${who}).`;
  if (R.neg) return `${s} But with a negative cycle the costs <b>mean nothing</b>.`;
  if (R.bad1 || R.bad2 || R.endless) return s;
  const right = m.verts.filter((v) => R.hops.get(v.oid) <= k).map((v) => esc(v.key));
  return `${s} Cheapest paths of up to ${plural(k, 'edge')} are now found, so ${list(right, 'and')} ${right.length > 1 ? 'are' : 'is'} <b>sure to be right</b>.`;
}

function summaryText(m, R) {
  const k = R.rounds.length, E = R.edgesThen, B = R.before;
  let s = `Bellman-Ford is done: ${R.checks === k * E ? `${plural(k, 'round')} × ${plural(E, 'edge')} = ` : ''}${plural(R.checks, 'check')}, ${plural(R.improved, 'improvement')} → <b>O(V · E)</b>.`;
  if (R.neg || R.endless) return `${s} But there is <b>a negative cycle</b>, so the costs mean nothing.`;
  if (R.bad2) return `${s} But not every cost is right: <b>rule 2 is broken</b>.`;
  if (B && B.done && B.source === R.source && B.rounds.length !== k && B.vals.size === R.vals.size && [...R.vals].every(([o, c]) => same(c, B.vals.get(o)))) {
    return `${s} <b>Same answer</b>, ${plural(k, 'round')} instead of ${B.rounds.length}: the order of the edges changes the number of rounds, never the costs.`;
  }
  const lost = unreached(m, R);
  if (lost.length) s += ` ${list(lost, 'and')} cannot be reached from ${esc(R.key)} (∞).`;
  if (B && B.neg && B.neg.oids.every((o) => R.vals.get(o) === Infinity)) return `${s} So <b>the negative cycle</b> ${B.neg.oids.map((o) => esc(keyOf(m, o))).join(' → ')} does no harm.`;
  const neg = m.edges.find((e) => e.w < 0);
  return `${s} Dijkstra is faster, ${neg ? `but a negative weight like ${esc(keyOf(m, neg.u))} → ${esc(keyOf(m, neg.v))} (${num(neg.w)}) can break it` : 'and would do: no weight here is negative'}.`;
}

function runText(m, R) {
  const K = (o) => esc(keyOf(m, o)), n = R.vertsThen, k = R.rounds.length, src = esc(R.key);
  switch (R.phase) {
    case 'start': return m.byOid.has(R.source) || !R.source ? `Bellman-Ford finds the cheapest path <b>from ${src || 'one vertex'} to every vertex</b>, negative weights included.` : `is ${src} in the graph?`;
    case 'fill': return `every vertex starts at ∞: <b>no path to it is known yet</b>.`;
    case 'ready': return `Only ${src} is reached, for 0. A cheapest path never needs a vertex twice, so with ${plural(n, 'vertex')} it has <b>at most ${plural(n - 1, 'edge')}</b>: ${plural(n - 1, 'round')} will do.`;
    case 'round': return k >= n ? `<b>Round ${k}</b>, one more than any path needs: if an edge <b>still helps</b> now, there is a negative cycle.` : k === 1 ? `<b>Round 1 of ${n - 1}</b>: check all ${R.edgesThen} edges in turn. Is going to u, then along the edge to v, <b>cheaper</b>?` : `<b>Round ${k} of ${n - 1}</b>: all ${R.edgesThen} edges once more. What round ${k - 1} changed may help others now.`;
    case 'check': case 'last': return checkText(m, R, R.win);
    case 'roundEnd': return roundEndText(m, R);
    case 'final': return `One last check of every edge. If one <b>still helps</b> now, going round in a cycle keeps getting cheaper: a negative cycle.`;
    case 'after': return R.neg || R.bad2 ? 'All edges are checked.' : `No edge helps any more, so <b>every cost is right</b>${R.vals.size ? `: ${m.verts.map((v) => `${K(v.oid)} ${show(R.vals.get(v.oid) ?? Infinity)}`).join(', ')}` : ''}.`;
    default: return summaryText(m, R);
  }
}

function pathText(m, R, P) {
  const K = (o) => (m.byOid.has(o) ? esc(keyOf(m, o)) : esc(String(o).slice(1)));
  const head = `${esc(P.fn)}(${P.to ? K(P.to) : ''}): `;
  if (!R || !m.byOid.has(P.to)) return `${head}is it in the graph?`;
  const d = esc(R.dName), p = esc(R.pName), c = R.vals.get(P.to) ?? Infinity;
  if (c === Infinity) return `${head}${d}[${K(P.to)}] is ∞, so there is <b>no path</b>${P.done ? ' and it returns None' : ''}.`;
  if (!P.list.length) return `${head}${d}[${K(P.to)}] = ${num(c)}, so there is a path. Walk it <b>backwards</b>, from ${p} to ${p}.`;
  if (P.list[0] === R.source && (P.turned || P.done) && (P.list.length > 1 || P.done)) {
    const ws = edgesOn(m, P.list);
    return `${head}<b>${P.list.map(K).join(' → ')}</b>${ws.length && ws.every(Boolean) ? `: ${ws.map((e, k) => (k ? plus(e.w) : num(e.w))).join(' ')} = <b>${num(ws.reduce((s, e) => s + e.w, 0))}</b>` : ''}.`;
  }
  if (!P.at) return `${head}${K(P.list[0])} has no ${p}: it is the source. Now turn the list round.`;
  if (!P.list.includes(P.at)) return `${head}${p}[${K(P.list[0])}] says <b>${K(P.at)}</b>.`;
  const x = R.preds && R.preds.get(P.at);
  return `${head}${K(P.at)} is on the path. ${x ? `Where does it come from? See ${p}[${K(P.at)}]` : `${p}[${K(P.at)}] is None, so the walk ends here`}.`;
}

function buildText(rec, m) {
  const n = rec.note;
  if (n && n.verts) return `add vertex ${n.verts.map(b).join(', ')} — no edges yet.`;
  if (n && n.order) return `the edges are now in ${n.order === 'reversed' ? 'the <b>reverse</b>' : 'another'} order: the same graph, but each round checks them in this order.`;
  if (!n || !n.edge) return null;
  const e = n.edge, K = (o) => esc(keyOf(m, o));
  const s = `add edge ${b(keyOf(m, e.u))} → ${b(keyOf(m, e.v))} (weight ${num(e.w)})`;
  if (e.u === e.v) return `${s}: a self-loop, ${e.w < 0 ? 'and <b>a negative cycle</b> on its own' : 'never better than staying put'}.`;
  const L = layersOf({ ...m, edges: m.edges.filter((x) => x.id !== e.id) }, e.v), c = layer(L).d.get(e.u) + e.w;
  if (!endless(L, m) && c <= 0) {
    const way = [e.u, ...wayTo(L, e.u)].map(K).join(' → ');
    return c < 0 ? `${s}: it closes <b>a negative cycle</b>, ${way}, which costs ${num(c)}.` : `${s}: it closes a cycle, ${way}, which costs exactly 0. That is fine.`;
  }
  return e.w < 0 ? `${s}: a negative weight is fine, as long as no cycle costs less than 0.` : `${s}.`;
}

function caption(F, rec, m) {
  const S = F.schema, R = rec.lastRun;
  if (rec.error) {
    const e = rec.error, k = missingKey(m, e);
    const call = `<b>${esc(e.fn)}(${plain(e.args).map((x) => esc(num(x))).join(', ')})</b>`;
    if (k !== null) return `${call}: ${esc(k)} is not in ${esc(S.graphName)}.${esc(S.vertsAttr || 'vertices')} → <b>${esc(e.exc)}</b>.`;
    if (e.kind === 'run' && R && R.neg) return `${call} raises <b>${esc(e.exc)}</b>: every lap of ${R.neg.oids.map((o) => esc(keyOf(m, o))).join(' → ')} costs ${num(R.neg.w)}, so paths that meet it have <b>no cheapest</b>.`;
    return `${call} raises <b>${esc(e.exc)}</b>.`;
  }
  if (rec.run) return runText(m, rec.run);
  if (rec.path) return pathText(m, R, rec.path);
  const bt = buildText(rec, m);
  if (bt) return bt;
  if (R) return R.failed ? `last run: stopped by ${esc(R.failed)}${R.neg ? ', because of the negative cycle' : ''}.` : `last run: ${summaryText(m, R)}`;
  if (F.noRun) return 'Call bellman_ford(source) to see the rounds.';
  return `graph: ${plural(m.verts.length, 'vertex')}, ${plural(m.edges.length, 'edge')}.`;
}
