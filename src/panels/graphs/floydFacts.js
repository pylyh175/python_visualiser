/* ═══════════════ Floyd-Warshall facts (2026-12-07 Floyd-Warshall design) ═══════════════
   Pure, no DOM: reads runner.py steps and gives one view model per step for
   panels/graphs/floyd.js.

   The graph is an edge list (edgeList.js finds and reads it). A run is a call
   of a function with a table of costs (a dict of dicts, `dist`) whose locals
   k, u and v (or k, i, j) walk over the vertices. A step shows the state just
   BEFORE its line runs, so on a `for` line the loop variables are still the
   old ones. Which lines those are is learned from the trace (loopsOf); a
   check starts on the first line after the innermost one.

   The sums in captions are read from the code's table, the one on screen. The
   paths drawn, and what the rules are judged by, are the pane's own. */

import {
  esc, b, plural, merge, refOid, rootsOf, top, keyText,
  TEXT_ONLY_OVER, PATH_NAMES, missingBanner,
} from './graphModel.js';
import { findGraph, modelOf, isScalar, num, oidOf, keyOf } from './edgeList.js';
import { attrsOf } from '../kits/traceKit.js';
import { layout } from './primFacts.js';

export const NEEDS = 'No edge list found — needs a class whose list of edges holds Edge objects with two ends (u, v) and a weight, and a method that fills a dist table (a dict of dicts) in loops over k, u and v.';

const VAR_NAMES = {
  k: ['k', 'mid', 'via', 'stop', 'through'],
  u: ['u', 'i', 'src', 'source', 'start', 'a', 'x'],
  v: ['v', 'j', 'dst', 'dest', 'target', 'end', 'b', 'y'],
};
const D_NAMES = ['dist', 'distance', 'distances', 'd', 'cost', 'costs', 'table'];
const N_NAMES = ['next_hop', 'next', 'nxt', 'next_vertex', 'hop', 'hops'];
const NO_PATH = 99999;   // a number this big stands for infinity
const ROLES = ['k', 'u', 'v'];

/* ---------- tables ---------- */

const cell = (u, v) => `${u}>${v}`;
const cost = (x) => (typeof x === 'number' && x < NO_PATH ? x : Infinity);
const same = (x, y) => x === y || Math.abs(x - y) < 1e-9;
const show = (c) => (c === Infinity ? '∞' : num(c));

// A dict of dicts as vertex oid → the items of its row, or null.
function tableAt(world, oid) {
  const n = world.get(oid || '');
  if (!n || n.t !== 'dict') return null;
  const T = new Map();
  for (const it of n.items) {
    const row = Array.isArray(it) && world.get(refOid(it[1]) || '');
    if (!row || row.t !== 'dict') return null;
    T.set(oidOf(it[0]), row.items);
  }
  return T;
}
const at = (T, u, v) => T?.get(u)?.find((it) => Array.isArray(it) && oidOf(it[0]) === v)?.[1];
const grid = (T) => new Map([...(T || [])].map(([u, items]) => [u, new Map(items.filter(Array.isArray).map(([k, x]) => [oidOf(k), x]))]));

/* ---------- the pane's own answer ---------- */

// Every edge once, as an arrow.
function directed(m) {
  const verts = m.verts.map((v) => ({ ...v, edges: v.edges.filter((e) => !m.twin.has(e.id)) }));
  return { ...m, verts, byOid: new Map(verts.map((v) => [v.oid, v])) };
}

// Paths of at most one edge: their costs, and the vertices on them.
function direct(m) {
  const B = { d: new Map(), way: new Map(), from: new Map(), most: 3 * m.verts.length };
  for (const u of m.verts) for (const v of m.verts) B.d.set(cell(u.oid, v.oid), u === v ? 0 : Infinity);
  for (const v of m.verts) B.way.set(cell(v.oid, v.oid), [v.oid]);
  for (const e of m.edges) if (e.w < B.d.get(cell(e.u, e.v))) { B.d.set(cell(e.u, e.v), e.w); B.way.set(cell(e.u, e.v), [e.u, e.v]); }
  return B;
}
// Is u → k → v cheaper? `from` remembers the stop that gave each cost. Whole
// ways are kept, not next hops: within a round those of other rows lag behind.
function detour(B, k, u, v) {
  const t = B.d.get(cell(u, k)) + B.d.get(cell(k, v));
  if (!(t < B.d.get(cell(u, v)))) return;
  const a = B.way.get(cell(u, k)), z = B.way.get(cell(k, v));
  B.d.set(cell(u, v), t);
  B.way.set(cell(u, v), a && z && a.length + z.length <= B.most ? [...a, ...z.slice(1)] : null);   // laps of a negative cycle grow without end
  B.from.set(cell(u, v), k);
}
function best(m, stops) {
  const B = direct(m);
  for (const k of stops) for (const u of m.verts) for (const v of m.verts) detour(B, k, u.oid, v.oid);
  return B;
}

// The vertices from u to v, hop by hop, or null (no way, or going round).
function wayBy(m, hop, u, v) {
  const way = [u];
  for (let x = u; x !== v;) {
    x = hop(x, v);
    if (!x || way.length > m.verts.length) return null;
    way.push(x);
  }
  return way;
}
const ownWay = (B, u, v) => B.way.get(cell(u, v)) || null;
const codeWay = (m, N, u, v) => wayBy(m, (x, z) => { const y = at(N, x, z); return y === null || y === undefined ? null : oidOf(y); }, u, v);

// The (lightest) edge on every hop of a way; undefined where there is none.
const edgesOn = (m, way) => (way || []).slice(1).map((z, k) => m.edges.filter((e) => e.u === way[k] && e.v === z).sort((x, y) => x.w - y.w)[0]);

/* ---------- analyse ---------- */

const namedArgs = (f) => Object.entries(f.args || {}).filter(([k]) => k !== 'self');

// The functions that loop over k, u and v, and how: the names, the line that
// moves each of them on, the innermost and the outermost of these lines.
function loopsOf(steps, isVertex) {
  const val = (st, n) => (isVertex(st.locals[n]) ? oidOf(st.locals[n]) : null);
  const calls = new Map();   // call id → its steps
  for (const st of steps) {
    const t = top(st);
    if (st.stack.length < 2 || t.fn.startsWith('<')) continue;
    if (!calls.has(t.id)) calls.set(t.id, { fn: t.fn, steps: [] });
    calls.get(t.id).steps.push(st);
  }
  const out = new Map();
  for (const fn of new Set([...calls.values()].map((c) => c.fn))) {
    const runs = [...calls.values()].filter((c) => c.fn === fn).map((c) => c.steps);
    // Before k exists, u and v (or others) only fill the table.
    const names = {};
    for (const r of ROLES) {
      const moves = (n) => runs.reduce((s, ss) => s + ss.filter((st, i) => i && val(st, n) && val(st, n) !== val(ss[i - 1], n) && (r === 'k' || val(ss[i - 1], names.k))).length, 0);
      const most = VAR_NAMES[r].map((n) => [n, moves(n)]).reduce((x, y) => (y[1] > x[1] ? y : x));
      if (!most[1]) break;
      names[r] = most[0];
    }
    if (!names.v) continue;
    const ran = new Map(), moved = { k: new Set(), u: new Set(), v: new Set() };
    for (const ss of runs) ss.forEach((st, i) => {
      ran.set(st.line, (ran.get(st.line) || 0) + 1);
      const was = ss[i - 1];
      if (was) for (const r of ROLES) {
        const x = val(st, names[r]);
        if (x && x !== val(was, names[r]) && (r === 'k' || val(was, names.k))) moved[r].add(was.line);
      }
    });
    if (ROLES.some((r) => !moved[r].size)) continue;
    const heads = ROLES.map((r) => ({ r, line: [...moved[r]].reduce((x, y) => (ran.get(y) > ran.get(x) ? y : x)) }));
    const byRuns = [...heads].sort((x, y) => ran.get(x.line) - ran.get(y.line));
    out.set(fn, { names, kLine: heads[0].line, outer: byRuns[0], mid: byRuns[1], inner: byRuns[2], lines: new Set(ROLES.flatMap((r) => [...moved[r]])) });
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
  const last = modelOf(end, S);
  const loops = loopsOf(steps, (x) => isScalar(x) && last.byOid.has(oidOf(x)));
  F.noRun = !loops.size;

  // Graph methods that build a list called path are path walks; the other
  // graph methods are kept for their errors.
  const pathFns = new Set(steps.filter((st) => String(top(st).oid) === S.graphOid && PATH_NAMES.some((n) => Array.isArray(st.locals[n]))).map((st) => top(st).fn));
  const calls = new Map();
  steps.forEach((st, i) => {
    st.stack.forEach((f, d) => {
      if (!d || calls.has(f.id)) return;
      const kind = loops.has(f.fn) ? 'run' : String(f.oid) !== S.graphOid ? null : pathFns.has(f.fn) ? 'path' : 'graph';
      if (kind) calls.set(f.id, { id: f.id, fn: f.fn, kind, first: i, argNames: namedArgs(f).map(([k]) => k), args: namedArgs(f).map(([, x]) => x), exc: null });
    });
    for (const e of st.exc || []) if (calls.has(e.id)) Object.assign(calls.get(e.id), { exc: e.exc, excAt: i });
  });
  F.calls = [...calls.values()];

  const world = new Map();
  let prev = null, rs = null, ps = null, lastRun = null, path = null, note = null, error = null;
  steps.forEach((st, i) => {
    merge(world, st);
    const both = modelOf(world, S);
    const model = both && directed(both);
    if (model && F.first < 0) F.first = i;
    const rec = { model, run: null, lastRun: null, path: null, note: null, error: null };
    const on = st.stack.map((f) => calls.get(f.id)).filter(Boolean);
    const call = on.find((c) => c.kind === 'run'), walk = on.find((c) => c.kind === 'path');
    if (call && model) {
      if (!rs || rs.call !== call) rs = newRun(call, model, lastRun);
      rec.run = stepRun(rs, st, i, model, { S, world, L: loops.get(call.fn) });
      rs.view = rec.run;
      ps = null; path = null; note = null; error = null;
    } else if (model) {
      if (rs) { lastRun = { ...rs.view, failed: rs.call.exc }; rs = null; }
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
      if (ne.length) note = { edge: ne[ne.length - 1] };
      else if (nv.length) note = { verts: nv.map((v) => v.key) };
      if (ne.length || nv.length) path = null;
    }
    Object.assign(rec, { lastRun, path, note, error });
    F.recs.push(rec);
    prev = model;
  });

  // Placed as in Prim and Kruskal, by edges from the first vertex, over the
  // final graph: an edge added later must not move the vertices. Along the
  // arrows if those reach as many vertices.
  const placed = [directed(last), last].map((m) => layout(m, last.verts[0]?.oid));
  const apart = placed.map((L) => [...L.pos.values()].filter((p) => p.unreached).length);
  F.layout = placed[apart[0] > apart[1] ? 1 : 0];
  F.textOnly = last.verts.length > TEXT_ONLY_OVER;
  return F;
}

const newRun = (call, m, before) => ({
  call, own: direct(m), stale: before ? [before.dOid, before.nOid] : [], D: null, N: null, vals: { k: null, u: null, v: null }, line: null,
  phase: 'start', edge: null, win: null, rounds: [], seen: new Set(), tint: new Set(), checks: 0, improved: 0, lastK: null, whySaid: false,
  diag: null, neg: null, paused: false, bad1: null, bad2: null, bad3: null, judged: false,
  J: { round: new Map(), edge: new Map(), cell: new Map(), diag: false },   // click targets, complete once analyse is done
});

const changedAt = (rs, u, v, i) => rs.J.cell.set(cell(u, v), (rs.J.cell.get(cell(u, v)) || []).concat(i));

// A round is over: is every cell the cheapest with the stops so far (rule 2),
// and do the next hops lead there (rule 3)? Neither means anything once the
// stops allow a negative cycle.
function judge(rs, m, L) {
  rs.judged = true;
  if (!rs.D) return;
  const os = m.verts.map((v) => v.oid);
  const B = best(m, L.outer.r === 'k' ? rs.rounds.map((r) => r.k) : os);
  if (os.some((o) => B.d.get(cell(o, o)) < 0)) { rs.paused = true; return; }
  const d = grid(rs.D.T);
  for (const u of os) for (const v of os) {
    const has = cost(d.get(u)?.get(v)), want = B.d.get(cell(u, v));
    if (!same(has, want)) { rs.bad2 = rs.bad2 || { u, v, has, want, way: ownWay(B, u, v) }; continue; }
    if (rs.bad3 || !rs.N || u === v || has === Infinity) continue;
    const way = codeWay(m, rs.N.T, u, v), es = edgesOn(m, way), gap = es.findIndex((e) => !e);
    const sum = es.reduce((s, e) => s + (e ? e.w : 0), 0);
    if (!way || gap >= 0 || !same(sum, has)) rs.bad3 = { u, v, has, sum, stuck: !way, gap: way && gap >= 0 ? [way[gap], way[gap + 1]] : null };
  }
}

function startCheck(rs, i, { k, u, v }) {
  rs.seen.add(`${k}|${cell(u, v)}`);
  rs.checks++;
  if (!rs.rounds.some((r) => r.k === k)) rs.rounds = rs.rounds.concat({ k, n: 0 });
  else if (rs.lastK !== k && !rs.bad1) rs.bad1 = { k, after: rs.lastK };
  if (!rs.J.round.has(k)) rs.J.round.set(k, i);
  rs.lastK = k;
  const T = rs.D && rs.D.T;
  const a = cost(at(T, u, k)), z = cost(at(T, k, v)), c = cost(at(T, u, v)), t = a + z;
  const own = rs.own;
  const ways = { a: ownWay(own, u, k), z: ownWay(own, k, v), c: c === Infinity ? null : ownWay(own, u, v) };
  const ends = u === k || v === k;
  const outcome = ends ? (t < c ? 'lap' : 'end')
    : t === Infinity ? 'missing'
    : u === v ? (t < c ? 'cycle' : 'trip')
    : t < c ? (c === Infinity ? 'first' : ways.c && ways.c.length === 2 ? 'edge' : 'path')
    : t === c ? 'tie' : 'longer';
  // Once a run: a half that only an earlier round found is why k is the outer loop.
  let why = null;
  if (outcome === 'path' && !rs.whySaid) {
    const half = [['a', u, k], ['z', k, v]].find(([h, x, y]) => ways[h] && ways[h].length > 2 && own.from.has(cell(x, y)));
    if (half) { rs.whySaid = true; why = { u: half[1], v: half[2], way: ways[half[0]], k: own.from.get(cell(half[1], half[2])) }; }
  }
  detour(own, k, u, v);
  if (outcome === 'cycle' && t < 0 && !rs.neg && ways.a && ways.z) rs.neg = { v: u, w: t, oids: [...ways.a, ...ways.z.slice(1)] };
  ways.now = ownWay(own, u, v);
  const N = rs.N && rs.N.T;
  rs.win = { k, u, v, a, z, c, t, outcome, why, ways, better: t < c, hop: at(N, u, k), had: at(N, u, v), wrote: false, now: c, end: false };
}

// One step of a run. Maps and lists in the view are replaced, never changed
// in place, so every step's record keeps its own.
function stepRun(rs, st, i, m, { S, world, L }) {
  const done = (st.ret || []).some((r) => r.id === rs.call.id);
  if (top(st).id === rs.call.id) advance(rs, st, i, m, { S, world, L });
  if (done) { rs.phase = 'done'; if (!rs.judged) judge(rs, m, L); }
  return {
    phase: rs.phase, ...rs.vals, names: L.names, win: rs.win, edge: rs.edge, diag: rs.diag, rounds: rs.rounds, tint: rs.tint, checks: rs.checks, improved: rs.improved,
    D: rs.D && rs.D.T, N: rs.N && rs.N.T, dOid: rs.D && rs.D.oid, nOid: rs.N && rs.N.oid, dName: rs.D ? rs.D.name : 'dist', nName: rs.N && rs.N.name,
    neg: rs.neg, paused: rs.paused, bad1: rs.bad1, bad2: rs.bad2, bad3: rs.bad3, J: rs.J, fn: rs.call.fn, vertsThen: m.verts.length, done,
  };
}

function advance(rs, st, i, m, { S, world, L }) {
  const vals = {};
  for (const r of ROLES) { const x = st.locals[L.names[r]]; vals[r] = isScalar(x) && m.byOid.has(oidOf(x)) ? oidOf(x) : null; }
  const was = rs.vals, ran = rs.line, line = st.line;
  const moved = (r) => vals[r] !== was[r];

  // The tables: locals first, then the graph's own; not those of the run before.
  const roots = rootsOf(st), attrs = attrsOf(world.get(S.graphOid));
  const table = (names) => {
    for (const name of names) for (const ref of [roots[name], attrs.get(name)]) {
      const oid = refOid(ref);
      const T = oid && (vals.k || !rs.stale.includes(oid)) && tableAt(world, oid);
      if (T) return { name, oid, T };
    }
    return null;
  };
  rs.D = table(D_NAMES) || rs.D;
  const hops = table(N_NAMES);
  if (hops && hops.T.size) rs.N = hops;   // made but never filled: not used
  const now = (u, v) => cost(at(rs.D && rs.D.T, u, v));

  // What the check in hand has written.
  if (rs.win && !rs.win.wrote && !same(now(rs.win.u, rs.win.v), rs.win.now)) {
    const { k, u, v } = rs.win;
    rs.win = { ...rs.win, wrote: true, now: now(u, v) };
    rs.improved++;
    rs.rounds = rs.rounds.map((r) => (r.k === k ? { ...r, n: r.n + 1 } : r));
    rs.tint = new Set(rs.tint).add(cell(u, v));
    changedAt(rs, u, v, i);
  }

  const { k, u, v } = vals, outer = L.outer;
  if (!k) {
    // Filling the table, then the edges.
    const eid = Object.entries(roots).filter(([n]) => n !== 'self').map(([, r]) => refOid(r)).filter((o) => o && world.get(o)?.cls === S.eCls).map((o) => `e${o}`).find((id) => m.edgeById.has(id));
    if (eid && eid !== rs.edge?.eid) {
      const e = m.edgeById.get(eid);
      rs.edge = { eid, had: now(e.u, e.v), wrote: false };
      if (!rs.J.edge.has(eid)) rs.J.edge.set(eid, i);
    } else if (rs.edge && !rs.edge.wrote) {
      const e = m.edgeById.get(rs.edge.eid);
      if (!same(now(e.u, e.v), rs.edge.had)) {
        rs.edge = { ...rs.edge, wrote: true };
        changedAt(rs, e.u, e.v, i);
        if (e.u === e.v && e.w < 0 && !rs.neg) rs.neg = { v: e.u, w: e.w, oids: [e.u, e.u] };
      }
    }
    rs.phase = line === L.kLine ? 'ready' : rs.edge ? 'edge' : rs.D && rs.D.T.size ? 'fill' : 'start';
  } else if (rs.phase === 'after') {
    if (moved('v') || moved('u')) { rs.diag = moved('v') ? v : u; rs.J.diag = true; }
  } else if (ran === outer.line && was[outer.r] && !moved(outer.r)) {
    rs.phase = 'after';
    rs.win = null;
    if (!rs.judged || outer.r !== 'k') judge(rs, m, L);
  } else if (ran === L.inner.line && !L.lines.has(line) && u && v && !rs.seen.has(`${k}|${cell(u, v)}`)) {
    rs.phase = 'check';
    startCheck(rs, i, vals);
  } else {
    if (rs.win && L.lines.has(line) && !rs.win.end) rs.win = { ...rs.win, end: true };
    if (outer.r === 'k') {
      if (line === outer.line) { rs.phase = 'roundEnd'; rs.win = null; judge(rs, m, L); }
      else if (moved('k')) { rs.phase = 'round'; rs.win = null; rs.tint = new Set(); rs.J.round.set(k, i); }
      else if (line === L.inner.line && L.mid.r === 'u' && moved('u')) { rs.phase = 'row'; rs.win = null; }
    }
  }
  rs.vals = vals;
  rs.line = line;
}

// One step of path(u, v): the list so far, and the vertex it has reached.
function stepPath(ps, st, m) {
  const c = ps.call;
  const [from, to] = c.args.map((x) => (isScalar(x) ? oidOf(x) : null));
  if (top(st).id === c.id) {
    const l = PATH_NAMES.map((n) => st.locals[n]).find(Array.isArray);
    if (l) ps.list = l.filter(isScalar).map(oidOf).filter((o) => m.byOid.has(o));
    const x = st.locals[c.argNames[0]];
    if (isScalar(x) && m.byOid.has(oidOf(x))) ps.at = oidOf(x);
  }
  const ret = (st.ret || []).find((r) => r.id === c.id);
  if (ret) ps.done = { none: ret.value === null };
  return { fn: c.fn, from, to, list: ps.list, at: ps.at && ps.at !== from ? ps.at : ps.list[ps.list.length - 1] || from, done: !!ps.done, none: !!ps.done && ps.done.none };
}

export const graphFound = (F) => !!F.schema && F.first >= 0;

/* ---------- one view model per step ---------- */

const IN_ROUNDS = ['round', 'row', 'check', 'roundEnd'];

export function frameAt(F, i) {
  const rec = F.recs[i];
  if (!rec || !rec.model) return null;
  const S = F.schema, m = rec.model, run = rec.run, R = run || rec.lastRun, P = rec.path;
  const w = run && run.phase === 'check' ? run.win : null;
  const rounding = !!run && IN_ROUNDS.includes(run.phase);
  const out = {
    model: m, layout: F.layout, textOnly: F.textOnly, halos: [], states: new Map(), vclass: new Map(), edgeMarks: new Map(), badges: new Map(),
    startOid: null, dimCols: false, path: null, strip: null, tables: null, rules: null, counters: null, banner: null, caption: '', jumps: R ? R.J : null,
    graphName: S.graphName, schema: S, live: !!run, fnName: R ? R.fn : null,
  };

  // Vertices: stops already allowed teal, k ringed; k, u and v named as in the code.
  for (const v of m.verts) {
    const o = v.oid, cls = [];
    out.states.set(o, 'plain');
    if (rounding && o === run.k) cls.push('fw-k');
    else if (rounding && run.rounds.some((r) => r.k === o)) cls.push('fw-stop');
    if ((w && (o === w.u || o === w.v)) || (run && run.phase === 'after' && o === run.diag)) cls.push('fw-end');
    if (cls.length) out.vclass.set(o, cls.join(' '));
    const tags = w ? ROLES.filter((r) => w[r] === o) : run && run.phase === 'row' ? ['k', 'u'].filter((r) => run[r] === o) : rounding && o === run.k ? ['k'] : [];
    if (tags.length) out.badges.set(o, { txt: tags.map((r) => run.names[r]).join('=') });
  }

  // Edges: the two halves of the detour, the best way so far, the negative cycle, a path.
  const mark = (way, as) => { for (const e of edgesOn(m, way)) if (e) out.edgeMarks.set(e.id, as); };
  if (w) {
    mark(w.ways.c, 'cur');
    if (w.outcome !== 'end') { mark(w.ways.a, 'half1'); mark(w.ways.z, 'half2'); }
  }
  if (run && run.phase === 'edge') out.edgeMarks.set(run.edge.eid, 'check');
  if (R && R.neg) mark(R.neg.oids, 'back');
  if (P) {
    const oids = P.list.length ? (P.list.includes(P.at) ? P.list : P.list.concat(P.at)) : [];
    if (oids.length) out.path = { oids, walk: P.done ? null : P.at };
    mark(oids, 'route');
  }

  // The rounds (Q5).
  if (R) {
    const n = new Map(R.rounds.map((r) => [r.k, r.n]));
    const over = !run || run.phase === 'after' || run.phase === 'done';
    const items = m.verts.map(({ oid, key }) => ({ id: oid, key, n: n.get(oid), state: rounding && oid === run.k && run.phase !== 'roundEnd' ? 'now' : n.has(oid) ? 'taken' : 'wait' }));
    out.strip = { items, name: R.names.k, stops: items.filter((x) => x.state !== 'wait').map((x) => x.key), over, past: !run };
  }
  if (R && R.D && R.D.size) out.tables = tablesOf(F, i, m, R, w, rounding, P);

  if (R) {
    const rule = (n, bad, text, why) => ({ n, ok: !bad, text: bad ? `${text} — ${why(bad)}` : text });
    const key = (o) => keyOf(m, o), pair = (x) => `${key(x.u)} → ${key(x.v)}`;
    const held = (r) => (r.ok && (R.neg || R.paused) ? { ...r, ok: null, text: 'paused (negative cycle)' } : r);
    out.rules = [rule(1, R.bad1, `one ${R.names.k} at a time`, (x) => `${R.names.k} = ${key(x.k)} came back after ${R.names.k} = ${key(x.after)}, so it is not the outer loop`)];
    out.rules.push(held(rule(2, R.bad2, `${R.dName} = cheapest so far`, (x) => (x.want === Infinity ? `${pair(x)} is ${show(x.has)}, but there is no such path` : `${pair(x)} is ${show(x.has)}, but ${x.u === x.v ? 'staying there' : (x.way || [x.u, x.v]).map(key).join(' → ')} costs ${show(x.want)}`))));
    if (R.nName) out.rules.push(held(rule(3, R.bad3, `${R.nName} leads there`, (x) => `${pair(x)}: following it ${x.stuck ? 'gets stuck' : x.gap ? `takes ${key(x.gap[0])} → ${key(x.gap[1])}, which is not an edge` : `costs ${show(x.sum)}, not ${show(x.has)}`}`)));
    out.counters = { checks: R.checks, total: R.vertsThen ** 3, improved: R.improved };
  }
  if (rec.error) {
    const k = missingKey(m, rec.error);
    out.banner = k !== null ? missingBanner({ ...S, vertsAttr: S.vertsAttr || 'vertices' }, m, k)
      : `${rec.error.fn}() raised ${rec.error.exc}${rec.error.kind === 'run' && R && R.neg ? `: the cycle ${R.neg.oids.map((o) => keyOf(m, o)).join(' → ')} costs ${num(R.neg.w)}` : ''}`;
  }
  out.caption = caption(F, rec, m);
  return out;
}

// dist and next_hop as rows of cells { id, txt, cls, title } (Q2, Q3, Q9).
function tablesOf(F, i, m, R, w, rounding, P) {
  const run = F.recs[i].run;
  const D = grid(R.D), N = R.N && grid(R.N);
  const before = run && ['fill', 'edge', 'ready'].includes(run.phase) ? F.recs[i - 1]?.run : null;
  const D0 = before && before.D ? grid(before.D) : null, N0 = before && before.N ? grid(before.N) : null;
  const key = (o) => keyOf(m, o);
  const hop = (x, z) => { const y = N && N.get(x)?.get(z); return y === null || y === undefined ? null : oidOf(y); };
  const titleOf = (u, v, c) => {
    if (c === Infinity) return `no path from ${key(u)} to ${key(v)} ${run ? 'yet' : 'found'}`;
    const way = N && u !== v ? wayBy(m, hop, u, v) : null, es = edgesOn(m, way);
    // Within a round the next hops of other rows may lag behind.
    const fits = way && es.every(Boolean) && same(es.reduce((s, e) => s + e.w, 0), c);
    return `${fits ? way.map(key).join(' → ') : `${key(u)} → ${key(v)}`}: cost ${num(c)}`;
  };
  const band = (u, v) => (rounding && (u === run.k || v === run.k) ? ['fw-band'] : []);
  const target = (u, v) => !!w && u === w.u && v === w.v;
  const dCell = (u, v) => {
    const val = D.get(u)?.get(v), c = cost(val), cls = band(u, v);
    let txt = val === undefined ? '' : show(c);
    if (c === Infinity) cls.push('fw-inf');
    if (rounding && R.tint.has(cell(u, v))) cls.push('fw-won');
    if (w && u === w.u && v === w.k) cls.push('fw-a');
    if (w && u === w.k && v === w.v) cls.push('fw-z');
    if (run && run.phase === 'row' && u === run.u && v === run.k) cls.push('fw-a');
    if (target(u, v)) {
      cls.push(w.wrote ? 'fw-new' : 'fw-t');
      if (w.outcome === 'end') cls.push('fw-dim');
      if (w.wrote) txt = `${show(w.c)}→${txt}`;
    }
    if (D0 && D0.get(u)?.get(v) !== val) cls.push('fw-new');
    if (run && run.phase === 'after' && u === v && u === run.diag) cls.push('fw-t');
    if (P && u === P.from && v === P.to) cls.push('fw-t');
    if (u === v && c < 0) cls.push('fw-neg');
    return { id: cell(u, v), txt, cls: cls.join(' '), title: val === undefined ? '' : titleOf(u, v, c) };
  };
  const nCell = (u, v) => {
    const val = N.get(u)?.get(v), cls = band(u, v);
    if (val === null) cls.push('fw-inf');
    if (w && w.better && w.outcome !== 'lap' && u === w.u && v === w.k) cls.push('fw-a');
    if (target(u, v) && w.better) cls.push(val !== w.had ? 'fw-new' : 'fw-t');
    if (N0 && N0.get(u)?.get(v) !== val) cls.push('fw-new');
    if (P && v === P.to && D.has(P.to)) {
      cls.push('fw-band');
      if (u === P.at && u !== v && !P.done) cls.push('fw-t');
      else if (P.list.includes(u) && u !== v) cls.push('fw-won');
    }
    return { id: cell(u, v), txt: val === undefined ? '' : val === null ? '–' : keyText(val), cls: cls.join(' '), title: val === undefined ? '' : val === null ? 'None' : `from ${key(u)} to ${key(v)}: go to ${keyText(val)} first` };
  };
  const os = m.verts.map((v) => v.oid);
  const rows = (f) => os.map((u) => ({ key: key(u), cells: os.map((v) => f(u, v)) }));
  return { keys: os.map(key), d: { name: R.dName, rows: rows(dCell) }, n: N ? { name: R.nName, rows: rows(nCell) } : null };
}

/* ---------- captions (Q5, Q6, Q8, Q9, Q10) ---------- */

const missingKey = (m, e) => (e.kind === 'run' ? null : e.args.slice(0, 2).filter(isScalar).map(keyText).find((k) => !m.byOid.has(`v${k}`)) ?? null);
const term = (c) => (c < 0 ? `(${num(c)})` : num(c));
const list = (xs, word) => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} ${word} ${xs[xs.length - 1]}`);
const MEANINGLESS = ' <span class="tp-cap-muted">(not a real cost: it goes round the negative cycle)</span>';

function checkText(m, R, w) {
  const K = (o) => esc(keyOf(m, o));
  const arrow = (u, v) => `${K(u)} → ${K(v)}`;
  const way = (os) => os.map(K).join(' → ');
  const me = arrow(w.u, w.v), k = K(w.k), c = show(w.c);
  const ix = `[${K(w.u)}][${K(w.v)}]`;
  const head = `${me} through ${k}: `;
  const sum = `<span class="fw-ca">${show(w.a)}</span> + <span class="fw-cz">${term(w.z)}</span> = ${show(w.t)}`;
  const lost = R.neg && w.outcome !== 'cycle' ? MEANINGLESS : '';
  if (w.wrote && !w.better) return `${head}${w.t === Infinity ? 'there is no such path' : `${sum}, which is not cheaper`}, yet the code changes ${c} to <b>${show(w.now)}</b>.`;
  if (w.wrote && w.outcome !== 'cycle') {
    if (w.end) return `${me} now costs <b>${show(w.now)}</b>${w.ways.now && w.ways.now.length > 1 && !R.neg ? `: ${way(w.ways.now)}` : ''}.`;
    const hop = w.hop === null || w.hop === undefined ? null : esc(keyText(w.hop));
    return `${esc(R.dName)}${ix} = <b>${show(w.now)}</b>.${R.nName && hop ? ` To get there, set out as if going to ${k}: ${esc(R.nName)}${ix} = ${esc(R.nName)}[${K(w.u)}][${k}] = ${hop}.` : ''}`;
  }
  const kept = w.better && w.end && !w.wrote ? ` But the code keeps ${c}.` : '';
  switch (w.outcome) {
    case 'end': return w.u === w.v ? `${me}: staying at ${k} cannot get cheaper by stopping at ${k}.` : `${me} ${w.u === w.k ? 'starts' : 'ends'} at ${k} anyway, so stopping there changes nothing.`;
    case 'lap': return `${head}${sum} &lt; ${c}: one more lap of the negative cycle.${kept}${lost}`;
    case 'missing': return `${head}${w.a === Infinity && w.z === Infinity ? `no path ${arrow(w.u, w.k)}, and none ${arrow(w.k, w.v)}` : `no path ${w.a === Infinity ? arrow(w.u, w.k) : arrow(w.k, w.v)} yet`}, so there is <b>no detour</b>.`;
    case 'trip': return w.t === w.c ? `${head}${sum}, a round trip for nothing: no better than staying at ${K(w.u)}.` : `${head}${sum} &gt; ${c}, <b>a round trip</b>. Staying at ${K(w.u)} costs ${w.c === 0 ? 'nothing' : c}.`;
    case 'cycle': return `${head}${sum} &lt; ${c}. ${w.t < 0 ? `Going round ${w.ways.a && w.ways.z ? `${way([...w.ways.a, ...w.ways.z.slice(1)])} ` : ''}costs less than nothing: <b>a negative cycle</b>. Every lap is cheaper still, so there is no cheapest path.` : 'A round trip, cheaper than staying.'}${kept}`;
    case 'first': return `${head}${sum} &lt; ∞: <b>the first path</b> found.${kept}${lost}`;
    case 'tie': return `${head}${sum}, <b>a tie</b> with ${c}. Not cheaper, so nothing changes.`;
    case 'longer': return `${head}${sum} &gt; ${c}: <b>longer</b>, so ${me} stays ${c}.`;
    default: {
      const y = w.why ? ` ${arrow(w.why.u, w.why.v)} is really ${way(w.why.way)}, found in round ${K(w.why.k)}: that is why ${esc(R.names.k)} is <b>the outer loop</b>.` : '';
      return `${head}${sum} &lt; ${c}: <b>cheaper</b> than the ${w.outcome === 'edge' ? `edge ${me}` : `path ${w.ways.c ? way(w.ways.c) : me}`}.${y}${kept}${lost}`;
    }
  }
}

function edgeText(m, R) {
  const { eid, had, wrote } = R.edge, e = m.edgeById.get(eid);
  const u = esc(keyOf(m, e.u)), v = esc(keyOf(m, e.v)), d = esc(R.dName);
  const head = `edge ${u} → ${v} (${num(e.w)})`;
  if (wrote) return `${head}: ${d}[${u}][${v}] = <b>${num(e.w)}</b>${e.u === e.v ? '. A negative self-loop is <b>a negative cycle</b> on its own' : R.nName ? `, and the next vertex on the way is ${v} itself` : ''}.`;
  if (e.w < had) return `${head}: ${num(e.w)} &lt; ${show(had)}, so this edge is the best way known.`;
  return e.u === e.v ? `${head} is <b>a self-loop</b>. Staying at ${u} costs 0, so it is no better.` : `${head}: ${num(e.w)} is not below ${show(had)}, so the table keeps the other edge.`;
}

function roundEndText(m, R) {
  const r = R.rounds.find((x) => x.k === R.k), k = esc(keyOf(m, R.k));
  const n = r ? r.n : 0;
  if (R.neg) return `Round ${k} is done: ${plural(n, 'change')}, but with a negative cycle the costs <b>mean nothing</b>.`;
  if (!n) {
    const out = m.edges.some((e) => e.u === R.k && e.v !== R.k), into = m.edges.some((e) => e.v === R.k && e.u !== R.k);
    return `Round ${k} is done and changed <b>nothing</b>: ${!out ? `no edge leaves ${k}, so no path can pass through it` : !into ? `no edge enters ${k}, so no path can pass through it` : `no detour through ${k} was cheaper`}.`;
  }
  return `Round ${k} is done: <b>${plural(n, 'cell')}</b> changed. ${esc(R.dName)} now holds the cheapest paths that stop only at ${list(R.rounds.map((x) => esc(keyOf(m, x.k))), 'or')}.`;
}

function summaryText(m, R) {
  const V = R.vertsThen;
  let s = `Floyd-Warshall is done: ${R.checks === V ** 3 ? `${V} rounds × ${V * V} pairs = ` : ''}${plural(R.checks, 'check')}, ${plural(R.improved, 'improvement')} → <b>O(V³)</b>. `;
  if (R.neg || R.paused) return `${s}But there is <b>a negative cycle</b>, so the costs mean nothing.`;
  if (R.bad2) return `${s}But not every cost is the cheapest: <b>rule 2 is broken</b>.`;
  const D = grid(R.D), os = [...D.keys()];
  const lost = os.map((u) => os.filter((v) => cost(D.get(u).get(v)) === Infinity).length);
  const dead = os.filter((_, k) => lost[k] && lost[k] === os.length - 1), n = lost.reduce((x, y) => x + y, 0);
  if (n && n === dead.length * (os.length - 1)) s += `No path leads out of ${list(dead.map((o) => esc(keyOf(m, o))), 'or')}, so ${dead.length > 1 ? 'their rows stay' : 'its row stays'} ∞. `;
  else if (n) s += `${plural(n, 'pair')} ${n === 1 ? 'has' : 'have'} no path (∞). `;
  const neg = m.edges.find((e) => e.w < 0 && R.J.edge.has(e.id));
  return `${s}Dijkstra would need one run per vertex${neg ? `, and could not take ${esc(keyOf(m, neg.u))} → ${esc(keyOf(m, neg.v))} (${num(neg.w)})` : ''}.`;
}

function runText(m, R) {
  const K = (o) => esc(keyOf(m, o));
  const d = esc(R.dName), V = R.vertsThen, k = R.k && K(R.k);
  switch (R.phase) {
    case 'start': return 'Floyd-Warshall finds the cheapest path from <b>every vertex to every other</b>, all in one table.';
    case 'fill': return R.u ? `row ${K(R.u)}: ${K(R.u)} to itself costs 0, everything else ∞: <b>no path known yet</b>.` : 'fill the table: 0 from a vertex to itself, ∞ for no path known yet.';
    case 'edge': return edgeText(m, R);
    case 'ready': return `The table now knows the paths of <b>at most one edge</b>. Each round from here allows one more vertex, ${esc(R.names.k)}, as a stop on the way.`;
    case 'round': return `<b>Round ${R.rounds.length + 1} of ${V}, ${esc(R.names.k)} = ${k}</b>: paths may now also stop at ${k}. For every pair: is the detour through ${k} cheaper?`;
    case 'row': {
      const a = cost(at(R.D, R.u, R.k)), u = K(R.u);
      if (R.u === R.k) return `From ${u} itself: ${a < 0 ? 'the negative cycle seems to make everything cheaper' : `a path from ${u} gains nothing by stopping at ${u}`}.`;
      return a === Infinity ? `From ${u}: there is no path ${u} → ${k}, so <b>nothing in row ${u} can change</b>.` : `From ${u}: the first half ${u} → ${k} costs <span class="fw-ca">${num(a)}</span>. Add the second half, ${k} → …, from <b>row ${k}</b>.`;
    }
    case 'check': return checkText(m, R, R.win);
    case 'roundEnd': return roundEndText(m, R);
    case 'after': {
      if (!R.diag) return `All ${plural(R.rounds.length, 'round')} are done.${R.J.diag ? ' One last check: a vertex that gets back to <b>itself for less than 0</b> is on a negative cycle.' : ''}`;
      const x = cost(at(R.D, R.diag, R.diag)), v = K(R.diag);
      return x < 0 ? `${d}[${v}][${v}] = ${num(x)} &lt; 0: ${v} is on <b>a negative cycle</b>, so there is no cheapest path.` : `${d}[${v}][${v}] = ${show(x)}: no negative cycle through ${v}.`;
    }
    default: return summaryText(m, R);
  }
}

function pathText(m, R, P) {
  const K = (o) => (m.byOid.has(o) ? esc(keyOf(m, o)) : esc(String(o).slice(1)));
  const head = `${esc(P.fn)}(${K(P.from)}, ${K(P.to)}): `;
  if (!R || !m.byOid.has(P.from) || !m.byOid.has(P.to)) return `${head}are both in the graph?`;
  const d = esc(R.dName), c = cost(at(R.D, P.from, P.to));
  if (c === Infinity) return `${head}${d}[${K(P.from)}][${K(P.to)}] is ∞, so there is <b>no path</b>${P.done ? ' and it returns None' : ''}.`;
  if (!P.list.length) return `${head}${d}[${K(P.from)}][${K(P.to)}] = ${num(c)}, so there is a path.`;
  if (P.done || P.at === P.to) {
    if (P.list[P.list.length - 1] !== P.to) return `${head}${K(P.to)} is reached.`;
    const ws = edgesOn(m, P.list);
    return `${head}<b>${P.list.map(K).join(' → ')}</b>${ws.length && ws.every(Boolean) ? `: ${ws.map((e, k) => (k ? term(e.w) : num(e.w))).join(' + ')} = <b>${num(ws.reduce((s, e) => s + e.w, 0))}</b>` : ''}.`;
  }
  const y = at(R.N, P.at, P.to);
  return y === null || y === undefined ? `${head}at ${K(P.at)}.` : `${head}from ${K(P.at)} towards ${K(P.to)}, ${esc(R.nName)}[${K(P.at)}][${K(P.to)}] says <b>${esc(keyText(y))}</b>.`;
}

function buildText(rec, m) {
  const n = rec.note;
  if (n && n.verts) return `add vertex ${n.verts.map(b).join(', ')} — no edges yet.`;
  if (!n || !n.edge) return null;
  const e = n.edge, K = (o) => esc(keyOf(m, o));
  const s = `add edge ${b(keyOf(m, e.u))} → ${b(keyOf(m, e.v))} (weight ${num(e.w)})`;
  if (e.u === e.v) return `${s}: a self-loop, ${e.w < 0 ? 'and <b>a negative cycle</b> on its own' : 'never better than staying put'}.`;
  const rest = { ...m, edges: m.edges.filter((x) => x.id !== e.id) };
  const B = best(rest, rest.verts.map((v) => v.oid));
  const back = ownWay(B, e.v, e.u), c = B.d.get(cell(e.v, e.u)) + e.w;
  if (back && c < 0) return `${s}: it closes <b>a negative cycle</b>, ${[e.u, ...back].map(K).join(' → ')}, which costs ${num(c)}.`;
  return e.w < 0 ? `${s}: a negative weight is fine, as long as no cycle costs less than 0.` : `${s}.`;
}

function caption(F, rec, m) {
  const S = F.schema, R = rec.lastRun;
  if (rec.error) {
    const e = rec.error, k = missingKey(m, e);
    if (e.kind === 'run' && R && R.neg) return `<b>${esc(e.fn)}()</b> raises <b>${esc(e.exc)}</b>: every lap of ${R.neg.oids.map((o) => esc(keyOf(m, o))).join(' → ')} costs ${num(R.neg.w)}, so paths that meet it have <b>no cheapest</b>.`;
    return `<b>${esc(e.fn)}(${e.args.map((x) => esc(num(x))).join(', ')})</b>${k !== null ? `: ${esc(k)} is not in ${esc(S.graphName)}.${esc(S.vertsAttr || 'vertices')} →` : ' raises'} <b>${esc(e.exc)}</b>.`;
  }
  if (rec.run) return runText(m, rec.run);
  if (rec.path) return pathText(m, R, rec.path);
  const bt = buildText(rec, m);
  if (bt) return bt;
  if (R) return R.failed ? `last run: stopped by ${esc(R.failed)}${R.neg ? ', because of the negative cycle' : ''}.` : `last run: ${summaryText(m, R)}`;
  if (F.noRun) return 'Call floyd_warshall() to see the table fill in.';
  return `graph: ${plural(m.verts.length, 'vertex')}, ${plural(m.edges.length, 'edge')}.`;
}
