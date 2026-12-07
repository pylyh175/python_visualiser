/* ═══════════════ Kahn facts (2026-12-07 Kahn design) ═══════════════
   Pure, no DOM: reads runner.py steps and gives one view model per step for
   panels/graphs/kahn.js. The graph itself is found by graphModel.js.

   A sort is one call of a function that owns a queue-like list of vertices
   (`ready`). Inside it, the list's growth is a vertex becoming ready, `front`
   moving (or the list losing an item) is a serve, and a new `edge` local is an
   edge being removed. The pane keeps its own set of removed edges, so it can
   say what every vertex still waits for, find the cycle when the queue runs
   dry, and check the code's counter against it (rule 2).

   A check is one call of a function with a key → place dict (`position`):
   is_valid, which tests a given order edge by edge. */

import { attrsOf } from '../kits/traceKit.js';
import {
  NB_NAMES, WALK_NAMES, esc, b, plural, keyText, merge, refOid, findSchema, modelOf, rootsOf, top,
  TEXT_ONLY_OVER, buildNoteOf, buildCaption, missingBanner, untangleRows,
} from './graphModel.js';

export const NEEDS = 'No graph found — needs a class whose dict of vertices holds Vertex objects, each with a list of edges (Edge objects with a target vertex).';

const QUEUE_NAMES = ['ready', 'queue', 'q', 'frontier', 'zero', 'sources', 'available', 'no_incoming', 'que'];
const FRONT_NAMES = ['front', 'head', 'qi', 'q_front', 'first'];
const POS_NAMES = ['position', 'pos', 'index', 'rank', 'place', 'where'];
const LEFT_NAMES = ['remaining', 'left', 'waiting', 'pending', 'in_left'];
const DEG_NAMES = ['in_degree', 'indegree', 'indeg', 'in_deg', 'incoming'];
const LINE_MAX = 20;   // vertices: past this the order is chips, not a line with arcs

const keyOf = (m, oid) => (m && m.byOid.get(oid) ? m.byOid.get(oid).key : '?');
const sameList = (a, z) => a.length === z.length && a.every((x, k) => x === z[k]);
const andList = (xs) => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`);

// Incoming edges of every vertex: oid → [{ from, id }].
function incoming(m) {
  const inc = new Map(m.verts.map((v) => [v.oid, []]));
  for (const v of m.verts) for (const e of v.edges) if (inc.has(e.to)) inc.get(e.to).push({ from: v.oid, id: e.id });
  return inc;
}

/* ---------- the counter attributes ---------- */

// The vertex attribute that counts down (remaining) is the integer one that
// drops during the program; the fixed one (in_degree) is found by name.
function findCounters(steps, S) {
  const world = new Map(), was = new Map(), drops = new Map(), ints = new Set();
  for (const st of steps) {
    merge(world, st);
    for (const o of S.vOids) for (const [k, x] of attrsOf(world.get(o))) {
      if (!Number.isInteger(x) || k === S.keyAttr) continue;
      ints.add(k);
      const id = `${o}.${k}`;
      if (was.has(id) && x < was.get(id)) drops.set(k, (drops.get(k) || 0) + 1);
      was.set(id, x);
    }
  }
  const left = [...LEFT_NAMES, ...DEG_NAMES].find((n) => drops.has(n)) || [...drops.keys()][0] || LEFT_NAMES.find((n) => ints.has(n)) || null;
  return { left, deg: DEG_NAMES.find((n) => n !== left && ints.has(n)) || null };
}

/* ---------- calls: sorts and order checks ---------- */

function findCalls(steps, S, keys) {
  const world = new Map(), fns = new Map();   // fn → { kind, queueName, frontName }
  for (const st of steps) {
    merge(world, st);
    const t = top(st);
    if (!t || t.fn === '<module>') continue;
    const roots = rootsOf(st);
    for (const n of QUEUE_NAMES) {
      const l = world.get(refOid(roots[n]) || '');
      if (!l || l.t !== 'list') continue;
      const verts = l.items.length > 0 && l.items.every((x) => world.get(refOid(x) || '')?.cls === S.vCls);
      // A queue that never fills (every vertex on a cycle) is known by the function's name.
      if (!fns.has(t.fn) && (verts || (!l.items.length && /topo|kahn/i.test(t.fn)))) fns.set(t.fn, { kind: 'sort', queueName: n });
    }
    const f = fns.get(t.fn);
    if (f && f.kind === 'sort') {
      if (!f.frontName) f.frontName = FRONT_NAMES.find((n) => Number.isInteger(st.locals[n]));
    } else if (!f) {
      const p = POS_NAMES.map((n) => st.locals[n]).find((x) => x && typeof x === 'object' && !Array.isArray(x));
      const ks = p ? Object.keys(p) : [];
      if (ks.length && ks.every((k) => keys.has(k) && Number.isInteger(p[k]))) fns.set(t.fn, { kind: 'check' });
    }
  }
  const calls = new Map();
  steps.forEach((st, i) => {
    for (const f of st.stack) {
      const d = fns.get(f.fn);
      if (!d) continue;
      if (!calls.has(f.id)) calls.set(f.id, { id: f.id, fn: f.fn, ...d, first: i, list: Object.values(f.args || {}).find(Array.isArray), exc: null, ret: undefined });
      calls.get(f.id).last = i;
    }
    for (const e of st.exc || []) if (calls.has(e.id)) calls.get(e.id).exc = e.exc;
    for (const r of st.ret || []) if (calls.has(r.id)) { calls.get(r.id).ret = r.value; calls.get(r.id).end = i; }
  });
  return [...calls.values()].sort((x, y) => x.first - y.first);
}

/* ---------- layout: columns by level (Q2) ---------- */

// Level = the longest chain of vertices before it. Vertices a cycle keeps from
// being placed get levels of their own, ignoring the edges that close cycles.
function levelsOf(m, oids, skip = new Set()) {
  const inside = new Set(oids);
  const count = new Map(oids.map((o) => [o, 0]));
  const outs = (o) => m.byOid.get(o).edges.filter((e) => inside.has(e.to) && !skip.has(e.id));
  for (const o of oids) for (const e of outs(o)) count.set(e.to, count.get(e.to) + 1);
  const q = oids.filter((o) => !count.get(o));
  const level = new Map(q.map((o) => [o, 0]));
  for (let k = 0; k < q.length; k++) for (const e of outs(q[k])) {
    level.set(e.to, Math.max(level.get(e.to) || 0, level.get(q[k]) + 1));
    count.set(e.to, count.get(e.to) - 1);
    if (!count.get(e.to)) q.push(e.to);
  }
  return { order: q, level };
}

function closingEdges(m, oids) {
  const inside = new Set(oids), state = new Map(), back = new Set();
  const visit = (o) => {
    state.set(o, 1);
    for (const e of m.byOid.get(o).edges) {
      if (!inside.has(e.to)) continue;
      if (state.get(e.to) === 1) back.add(e.id);
      else if (!state.has(e.to)) visit(e.to);
    }
    state.set(o, 2);
  };
  for (const o of oids) if (!state.has(o)) visit(o);
  return back;
}

function layoutOf(m, all) {
  const oids = m.verts.map((v) => v.oid);
  const { order, level } = levelsOf(m, oids);
  const pos = new Map(), used = new Map(), tree = new Set();
  const put = (o, col, unreached) => { const r = used.get(col) || 0; used.set(col, r + 1); pos.set(o, { col, row: r, ...(unreached && { unreached }) }); };
  let levels = 0;
  for (const o of order) { put(o, level.get(o)); levels = Math.max(levels, level.get(o) + 1); }
  // Stuck on a cycle already at the first sort, or added after it: apart.
  const rest = all.verts.map((v) => v.oid).filter((o) => !pos.has(o));
  const sub = levelsOf(all, rest, closingEdges(all, rest)).level;
  for (const o of rest) put(o, levels + (sub.get(o) || 0), true);
  for (const o of order) for (const e of m.byOid.get(o).edges) if (level.get(e.to) === level.get(o) + 1) tree.add(`${o}>${e.to}`);
  const L = { pos, levels, hasRest: rest.length > 0, rows: Math.max(1, ...used.values()) };
  return all.verts.length > TEXT_ONLY_OVER ? L : untangleRows(m, L, tree);
}

/* ---------- cycles among the vertices left over (Q9) ---------- */

export function cyclesOf(m, leftOids) {
  const inside = new Set(leftOids);
  const outs = (o) => m.byOid.get(o).edges.filter((e) => inside.has(e.to));
  const reach = new Map();
  for (const o of leftOids) {
    const seen = new Set(), todo = [o];
    while (todo.length) for (const e of outs(todo.pop())) if (!seen.has(e.to)) { seen.add(e.to); todo.push(e.to); }
    reach.set(o, seen);
  }
  const on = new Set(leftOids.filter((o) => reach.get(o).has(o)));
  const edges = new Set(), paths = [], grouped = new Set();
  for (const o of on) for (const e of outs(o)) if (e.to === o || reach.get(e.to).has(o)) edges.add(e.id);
  for (const o of on) {
    if (grouped.has(o)) continue;
    for (const x of on) if (reach.get(o).has(x) && reach.get(x).has(o)) grouped.add(x);
    // The shortest way from o back to itself.
    const prev = new Map(), q = [o];
    let last = null;
    for (let k = 0; k < q.length && last === null; k++) for (const e of outs(q[k])) {
      if (e.to === o) { last = q[k]; break; }
      if (!prev.has(e.to)) { prev.set(e.to, q[k]); q.push(e.to); }
    }
    const p = [o];
    for (let x = last; x !== o; x = prev.get(x)) p.unshift(x);
    paths.push([o, ...p]);
  }
  return { on, edges, paths };
}

/* ---------- analyse ---------- */

const newRun = (call) => ({
  call, hasQ: false, q: [], front: 0, waiting: [], served: [], cur: null, curDone: 0, lastEid: null, win: null, removed: new Set(),
  peak: 0, choices: 0, choice: null, enq: new Map(), broke: {}, serveLine: 0, fin: null, snap: null,
  scan: null, scanned: 0, scanOver: false, scanEl: undefined, ready: new Map(), serve: new Map(), remove: new Map(),
});

export function analyse(steps) {
  const F = { steps, schema: null, first: -1, recs: [], calls: [] };
  if (!steps || !steps.length) return F;
  const finalWorld = new Map();
  for (const st of steps) merge(finalWorld, st);
  const S = findSchema(finalWorld);
  if (!S) return F;
  F.schema = S;
  F.counters = findCounters(steps, S);
  const finalModel = modelOf(finalWorld, S);
  F.calls = findCalls(steps, S, new Set(finalModel ? finalModel.verts.map((v) => v.key) : []));
  F.noSort = !F.calls.some((c) => c.kind === 'sort');
  S.graphName = 'self';
  for (const st of steps) {
    const r = Object.entries(rootsOf(st)).find(([k, v]) => k !== 'self' && refOid(v) === S.graphOid);
    if (r) { S.graphName = r[0]; break; }
  }
  const { left, deg } = F.counters;
  const modelAt = (w) => {
    const m = modelOf(w, S);
    if (m) for (const v of m.verts) { const a = attrsOf(w.get(v.oid)); v.left = left ? a.get(left) : undefined; v.deg = deg ? a.get(deg) : undefined; }
    return m;
  };
  F.textOnly = !!finalModel && finalModel.verts.length > TEXT_ONLY_OVER;
  const firstSort = F.firstSort = F.calls.find((c) => c.kind === 'sort');

  const world = new Map(), frames = new Map();
  let prevModel = null, rs = null, cs = null, last = null, build = null, error = null;
  steps.forEach((st, i) => {
    merge(world, st);
    for (const f of st.stack) if (!frames.has(f.id)) frames.set(f.id, f);
    const model = modelAt(world);
    if (model && F.first < 0) F.first = i;
    const ids = new Set(st.stack.map((f) => f.id));
    const call = model && F.calls.filter((c) => ids.has(c.id)).pop();
    if (rs && rs.call !== call) { last = rs.snap; rs = null; }
    if (cs && cs.call !== call) cs = null;
    if (firstSort && call === firstSort && !F.layout) F.layout = layoutOf(model, finalModel);
    if (call) { build = null; error = null; }

    const rec = { model, run: null, check: null, changed: changes(prevModel, model) };
    if (call && call.kind === 'sort') {
      rs = rs || newRun(call);
      rec.run = rs.snap = sortStep(F, rs, st, i, world, model, prevModel);
    } else if (call) {
      cs = cs || { call, order: (call.list || []).map(keyText), done: new Map(), cur: null };
      checkStep(S, cs, st, world, model);
      rec.check = { ...cs, done: new Map(cs.done), ended: call.end === i };
    } else {
      const n = buildNoteOf(prevModel, model);
      if (n) { build = n; last = null; error = null; }   // the graph changed: the last result is out of date
      const excs = (st.exc || []).filter((e) => frames.has(e.id));
      if (excs.length && !excs.some((e) => F.calls.some((c) => c.id === e.id))) {
        const e = excs[excs.length - 1], f = frames.get(e.id);
        const args = Object.entries(f.args || {}).filter(([k, x]) => k !== 'self' && x !== null && typeof x !== 'object').map(([, x]) => keyText(x));
        error = { fn: f.fn, args, exc: e.exc, missing: args.find((x) => model && !model.verts.some((v) => v.key === x)) };
        build = null;
      }
    }
    rec.build = build; rec.error = error; rec.last = last;
    F.recs.push(rec);
    prevModel = model;
  });
  if (!F.layout && finalModel) F.layout = layoutOf(finalModel, finalModel);
  // A queue built in one go that stayed empty: no scan ever followed the look.
  for (const { run } of F.recs) if (run && run.phase === 'look' && !run.rs.scanned) { run.phase = 'stuck'; run.named = true; }
  return F;
}

function changes(p, m) {
  const out = new Map();
  if (!p || !m) return out;
  for (const v of m.verts) {
    const o = p.byOid.get(v.oid);
    if (!o) { out.set(v.oid, { row: true }); continue; }
    const c = {};
    if (o.left !== v.left) c.left = o.left;
    if (o.deg !== v.deg) c.deg = o.deg;
    if (o.edges.length !== v.edges.length) c.edges = true;
    if (Object.keys(c).length) out.set(v.oid, c);
  }
  return out;
}

// The edge object a local of this frame points at, if any.
const edgeRoot = (S, st, world) => (S.eCls ? Object.values(rootsOf(st)).map(refOid).find((o) => o && world.get(o)?.cls === S.eCls) : undefined);

function sortStep(F, rs, st, i, world, m, pm) {
  const S = F.schema, { call } = rs, roots = rootsOf(st);
  const inner = top(st).id === call.id;
  const inc = incoming(m);
  const gone = (id) => { if (!rs.removed.has(id)) { rs.removed = new Set(rs.removed).add(id); rs.remove.set(id, i); } };
  const waits = (o) => inc.get(o).filter((e) => !rs.removed.has(e.id)).length;

  // The queue, and what joined or left it since the last step.
  const was = rs.q;
  if (inner) {
    const l = world.get(refOid(roots[call.queueName]) || '');
    if (l && l.t === 'list') { rs.hasQ = true; rs.q = l.items.map(refOid).filter(Boolean); }
    if (call.frontName && rs.hasQ && Number.isInteger(st.locals[call.frontName])) rs.front = st.locals[call.frontName];
  }
  let served = [];
  if (call.frontName) served = rs.q.slice(rs.served.length, rs.front);
  else if (rs.q.length < was.length) served = sameList(was.slice(1), rs.q) ? [was[0]] : [was[was.length - 1]];
  for (const o of served) {
    rs.choice = rs.waiting.length > 1 ? rs.waiting : null;
    if (rs.choice) rs.choices++;
    const early = inc.get(o) && inc.get(o).find((e) => !rs.served.includes(e.from));
    if (early && !rs.broke[3]) rs.broke[3] = `${keyOf(m, o)} was placed before ${keyOf(m, early.from)}, which points to it`;
    rs.fromEnd = !call.frontName && was.length > 1 && o === was[was.length - 1];
    rs.served = [...rs.served, o];
    rs.cur = o; rs.curDone = 0; rs.lastEid = null; rs.win = null; rs.serveLine = st.line; rs.fin = null;
    if (!rs.serve.has(o)) rs.serve.set(o, i);
  }
  for (const o of rs.q.slice(was.length)) {
    rs.enq.set(o, (rs.enq.get(o) || 0) + 1);
    if (rs.enq.get(o) > 1 && !rs.broke[1]) rs.broke[1] = `${keyOf(m, o)} joined it twice`;
    if (!rs.ready.has(o)) rs.ready.set(o, i);
    if (rs.win && rs.win.to === o) rs.win.queued = true;
  }
  rs.waiting = call.frontName ? rs.q.slice(rs.front) : rs.q;
  rs.peak = Math.max(rs.peak, rs.waiting.length);

  // The opening scan: a vertex local that moves on, before anything is served.
  if (inner && rs.hasQ && !rs.served.length && !rs.scanOver) {
    const s = WALK_NAMES.map((n) => refOid(roots[n])).find((o) => o && m.byOid.has(o));
    if (!rs.looked) { rs.looked = true; rs.scanEl = s; }   // left over from an earlier loop
    else if (s && s !== rs.scanEl && !rs.q.includes(s)) { rs.scanEl = s; rs.scan = { oid: s, line: st.line }; rs.scanned++; }
    if (rs.scan && st.line < rs.scan.line && rs.scanned >= m.verts.length) rs.scanOver = true;
  }

  // The edge being removed: dropped when its target's counter goes down, over
  // when the trace is back above the line it began on (the for header).
  if (rs.win) {
    const v = m.byOid.get(rs.win.to), p = pm && pm.byOid.get(rs.win.to);
    if (F.counters.left && v && p && v.left < p.left) { rs.win.from = p.left; rs.win.now = v.left; gone(rs.win.eid); }
    if (inner && st.line < rs.win.line) { gone(rs.win.eid); rs.win = null; }
  }
  if (inner && rs.cur && m.byOid.has(rs.cur)) {
    const es = m.byOid.get(rs.cur).edges;
    const eo = edgeRoot(S, st, world);
    const nb = S.eCls ? null : NB_NAMES.map((n) => refOid(roots[n])).find((o) => o && es.some((x, k) => k >= rs.curDone && x.to === o));
    const e = eo ? es.find((x) => x.id === `e${eo}`) : nb && es.find((x, k) => k >= rs.curDone && x.to === nb);
    if (e && e.id !== rs.lastEid) {
      rs.lastEid = e.id;
      rs.curDone = es.indexOf(e) + 1;
      rs.win = { eid: e.id, u: rs.cur, to: e.to, line: st.line, others: inc.get(e.to).filter((x) => x.id !== e.id && !rs.removed.has(x.id)).map((x) => x.from) };
      if (!F.counters.left) { rs.win.from = waits(e.to); rs.win.now = rs.win.from - 1; gone(e.id); }
    }
  }

  // Back at the loop's own check with nothing waiting: the sort is over.
  if (rs.hasQ && !rs.waiting.length && rs.fin === null && (rs.served.length ? inner && !rs.win && st.line < rs.serveLine : rs.scanOver)) rs.fin = i;
  if (F.counters.left && (rs.scan || rs.q.length || rs.served.length) && !rs.broke[2]) {
    const bad = m.verts.find((v) => Number.isInteger(v.left) && v.left !== waits(v.oid));
    if (bad) rs.broke[2] = `${bad.key} has ${bad.left}, but ${waits(bad.oid)} are left`;
  }
  const all = new Set(rs.served).size >= m.verts.length;
  let phase;
  if (!rs.hasQ) phase = 'reset';
  else if (!rs.served.length) phase = rs.fin !== null ? 'stuck' : rs.scan && !rs.scanOver ? 'scan' : rs.q.length ? 'start' : 'look';
  else if (rs.win) phase = 'remove';
  else if (rs.fin !== null) phase = all ? 'done' : 'stuck';
  else phase = 'serve';
  return {
    phase, rs, call, q: rs.q, front: call.frontName ? rs.front : null, waiting: rs.waiting, served: rs.served, cur: rs.cur, curDone: rs.curDone,
    win: rs.win, removed: rs.removed, peak: rs.peak, choices: rs.choices, choice: rs.choice, fromEnd: rs.fromEnd, broke: { ...rs.broke }, scan: rs.scan && rs.scan.oid,
    named: rs.fin !== null && i > rs.fin,   // the step after the queue ran dry: name the cycle
  };
}

// is_valid: each edge is judged by the pane on the step it becomes the local.
function checkStep(S, cs, st, world, m) {
  if (top(st).id !== cs.call.id) return;
  const eo = edgeRoot(S, st, world);
  const id = eo && `e${eo}`;
  if (!id || cs.done.has(id)) return;
  for (const v of m.verts) for (const e of v.edges) if (e.id === id) {
    const a = cs.order.indexOf(v.key), z = cs.order.indexOf(keyOf(m, e.to));
    cs.cur = { id, from: v.key, to: keyOf(m, e.to), ok: a >= 0 && a < z };
    cs.done.set(id, cs.cur.ok);
  }
}

export const graphFound = (F) => !!F.schema && F.first >= 0;

/* ---------- one view model per step ---------- */

export function frameAt(F, i) {
  const rec = F.recs[i];
  if (!rec || !rec.model) return null;
  const m = rec.model, S = F.schema, inc = incoming(m), check = rec.check;
  const run = check ? null : rec.run || rec.last;   // what the graph shows
  const R = rec.run || rec.last;                    // whose rules and counters
  const live = !!rec.run;
  const n = m.verts.length;
  const out = {
    model: m, layout: F.layout, textOnly: F.textOnly, states: new Map(), edgeMarks: new Map(), badges: new Map(), vclass: new Map(),
    queue: null, line: null, table: [], caption: '', rules: null, counters: null, banner: null, jumps: null,
    graphName: S.graphName, schema: S, names: F.counters, live, fnName: check ? check.call.fn : R ? R.call.fn : null, fnArg: check ? '…' : '',
  };
  const stuck = run && run.phase === 'stuck' ? cyclesOf(m, m.verts.map((v) => v.oid).filter((o) => !run.served.includes(o))) : null;

  // Vertices: state and badge (what it waits for, or its place in the order).
  for (const v of m.verts) {
    const at = run ? run.served.indexOf(v.oid) : -1;
    let s = 'plain';
    if (run) {
      if (live && v.oid === run.cur && (run.phase === 'serve' || run.phase === 'remove')) s = 'current';
      else if (at >= 0) s = 'served';
      else if (run.waiting.includes(v.oid)) s = 'queued';
      else if (stuck) s = run.named && stuck.on.has(v.oid) ? 'stuck' : 'behind';
      if (live && run.phase === 'scan' && run.scan === v.oid) out.vclass.set(v.oid, 'kahn-scan');
    }
    out.states.set(v.oid, s);
    const ch = rec.changed.get(v.oid) || {};
    const own = inc.get(v.oid).filter((e) => !run || !run.removed.has(e.id)).length;
    if (check) { const p = check.order.indexOf(v.key); if (p >= 0) out.badges.set(v.oid, { at: p + 1 }); }
    else if (at >= 0) out.badges.set(v.oid, { at: at + 1 });
    else if (run) out.badges.set(v.oid, { d: Number.isInteger(v.left) ? v.left : own, from: live ? ch.left : undefined });
    else out.badges.set(v.oid, { d: Number.isInteger(v.deg) ? v.deg : own, from: ch.deg });
  }

  // Edges.
  const win = live && run ? run.win : null;
  if (run) for (const id of run.removed) out.edgeMarks.set(id, 'gone');
  if (win) out.edgeMarks.set(win.eid, run.removed.has(win.eid) && win.now === 0 ? 'tree' : 'check');
  if (stuck && run.named) for (const id of stuck.edges) out.edgeMarks.set(id, 'back');
  if (check) for (const [id, ok] of check.done) out.edgeMarks.set(id, ok ? 'tree' : 'back');

  // The queue, while a sort runs.
  if (live && run.rs.hasQ) {
    out.queue = {
      name: run.call.queueName, front: run.front, frontName: run.call.frontName,
      items: run.q.map((o, k) => ({ key: keyOf(m, o), served: run.front !== null && k < run.front, dup: run.q.indexOf(o) !== run.q.lastIndexOf(o) })),
    };
  }
  // The order line: one slot per vertex, the edges between placed ones as arcs (Q7).
  const keys = check ? check.order : run ? run.served.map((o) => keyOf(m, o)) : null;
  if (keys) {
    const fresh = live && run && (run.phase === 'serve' || run.phase === 'remove') ? keys.length - 1 : -1;
    const slots = keys.map((key, k) => ({ key, cls: k === fresh ? 'new' : 'on' }));
    while (slots.length < n) slots.push({ key: '', cls: stuck ? 'never' : 'free' });
    const arcs = [];
    for (const v of m.verts) for (const e of v.edges) {
      const a = keys.indexOf(v.key), z = keys.indexOf(keyOf(m, e.to));
      if (a < 0 || z < 0 || a === z) continue;
      const mark = check && !check.done.has(e.id) ? 'wait' : a > z ? 'bad' : (check ? check.cur && check.cur.id === e.id : z === fresh) ? 'hot' : 'ok';
      arcs.push({ a, z, mark });
    }
    out.line = { keys, slots, arcs, chips: n > LINE_MAX, past: !live && !check, name: check ? 'order being checked' : 'order' };
  }

  for (const v of m.verts) {
    out.table.push({
      key: v.key, state: out.states.get(v.oid), changed: rec.changed.get(v.oid) || {}, deg: v.deg, left: v.left,
      edges: v.edges.map((e) => ({ key: keyOf(m, e.to), gone: !!run && run.removed.has(e.id), on: win ? win.eid === e.id : !!(check && check.cur && check.cur.id === e.id) })),
      waits: inc.get(v.oid).filter((e) => !R || !R.removed.has(e.id)).map((e) => keyOf(m, e.from)),
    });
  }

  if (R) {
    const rule = (k, text) => ({ n: k, ok: !R.broke[k], text: R.broke[k] ? `${text} — ${R.broke[k]}` : text });
    out.rules = [rule(1, 'queued at most once')];
    if (F.counters.left) out.rules.push(rule(2, `${F.counters.left} = edges left`));
    out.rules.push(rule(3, 'placed after all before it'));
    out.counters = { placed: R.served.length, n, removed: R.removed.size, edges: m.verts.reduce((s, v) => s + v.edges.length, 0), qNow: live ? R.waiting.length : 0, qPeak: R.peak, choices: R.choices };
    out.jumps = { ready: R.rs.ready, serve: R.rs.serve, remove: R.rs.remove };
  }
  if (rec.error) out.banner = rec.error.missing !== undefined ? missingBanner(S, m, rec.error.missing) : `${rec.error.fn}() raised ${rec.error.exc}`;
  else if (stuck && !live && stuck.paths.length) out.banner = `${run.call.fn}() ${run.call.exc ? `raised ${run.call.exc}` : 'found no order'}: ${cycleText(m, stuck)}`;
  out.caption = caption(F, rec, m, inc, run, stuck);
  return out;
}

const cycleText = (m, c) => `${c.paths.length > 1 ? 'cycles' : 'a cycle'} ${c.paths.map((p) => p.map((o) => keyOf(m, o)).join(' → ')).join(', ')}`;

/* ---------- captions (Q6, Q8) ---------- */

function stuckText(m, inc, run, c) {
  const left = m.verts.filter((v) => !run.served.includes(v.oid));
  const names = esc(andList(left.map((v) => v.key)));
  if (!run.named || !c.paths.length) {
    return run.served.length
      ? `the queue is empty, but only ${run.served.length} of ${plural(m.verts.length, 'vertex')} are placed. ${names} still ${left.length === 1 ? 'waits' : 'wait'}: none of them will ever reach 0 incoming edges.`
      : `no vertex is ready: every one has an incoming edge, so the queue is empty from the start and the loop never runs.`;
  }
  const self = c.paths.every((p) => p.length === 2);
  let s = `${c.paths.length > 1 ? '' : 'the reason is '}<b>${esc(cycleText(m, c))}</b>: ${self ? 'a vertex that must come before itself can never go' : 'each vertex on a loop waits for another one on it, so none of them can go first'}.`;
  const behind = left.filter((v) => !c.on.has(v.oid));
  if (behind.length === 1) {
    const w = inc.get(behind[0].oid).filter((e) => !run.removed.has(e.id)).map((e) => keyOf(m, e.from));
    s += ` ${b(behind[0].key)} is not on a cycle, but waits for ${esc(andList(w))}.`;
  } else if (behind.length) s += ` ${esc(andList(behind.map((v) => v.key)))} are not on a cycle, but come after one.`;
  return `${s} No topological order exists.`;
}

function doneText(m, run) {
  const more = run.choices
    ? `${run.choices === 1 ? 'Once' : `${run.choices} times`} more than one vertex was ready, so other orders are valid too.`
    : 'Never more than one vertex was ready, so this is the only valid order.';
  return `all ${plural(m.verts.length, 'vertex')} placed → <b>${run.served.map((o) => esc(keyOf(m, o))).join(', ')}</b> is a topological order. Each vertex was served once and each of the ${plural(run.removed.size, 'edge')} removed once → <b>O(V + E)</b>. ${more}`;
}

function caption(F, rec, m, inc, run, stuck) {
  const k = (o) => esc(keyOf(m, o));
  const { left, deg } = F.counters;
  if (rec.error) {
    const e = rec.error;
    const head = `<b>${esc(e.fn)}(${e.args.map(esc).join(', ')})</b>`;
    return e.missing !== undefined
      ? `${head}: ${esc(e.missing)} is not in ${esc(F.schema.graphName)}.${esc(F.schema.vertsAttr)} → <b>${esc(e.exc)}</b>. The edge is not added, so nothing else changes.`
      : `${head} raises <b>${esc(e.exc)}</b>.`;
  }
  if (rec.check) return checkText(rec, m);
  if (rec.run) {
    switch (run.phase) {
      case 'reset':
        return `${run.call === F.firstSort ? 'topological sort: start clean' : 'a new sort: forget the last one'}${left && deg ? ` — copy every vertex's ${b(deg)} into ${b(left)}, the number that will count down to 0. ${esc(deg)} itself stays for the next sort.` : '.'}`;
      case 'look':
        return 'find where to start: look at every vertex once. Which ones have no incoming edges?';
      case 'scan': {
        const from = inc.get(run.scan).map((e) => k(e.from));
        return from.length
          ? `${b(keyOf(m, run.scan))} has ${plural(from.length, 'incoming edge')} (from ${andList(from)}) → not ready.`
          : `${b(keyOf(m, run.scan))} has no incoming edges: nothing must come before it → ready, it joins the queue.`;
      }
      case 'start':
        return `${andList(run.waiting.map((o) => b(keyOf(m, o))))} ${run.waiting.length === 1 ? 'is' : 'are'} ready. While the queue is not empty: serve a vertex, place it next in the order, remove its outgoing edges.`;
      case 'serve': {
        const v = m.byOid.get(run.cur), d = run.curDone;
        if (d && d < v.edges.length) return `${b(v.key)}: ${d} of ${plural(v.edges.length, 'edge')} removed — next ${esc(v.key)} → ${k(v.edges[d].to)}.`;
        if (d) return `${b(v.key)}: ${v.edges.length === 1 ? 'its only edge is' : `all ${v.edges.length} edges`} removed — back to the queue for the next vertex.`;
        const how = run.fromEnd ? 'the end' : 'the front';
        const others = run.choice ? run.choice.filter((o) => o !== run.cur) : [];
        const note = others.length ? ` <span class="tp-cap-muted">(${andList(others.map(k))} ${others.length === 1 ? 'was' : 'were'} ready too: any ready vertex may go next)</span>` : '';
        const todo = v.edges.length
          ? `Now remove its ${v.edges.length === 1 ? 'only outgoing edge' : `${v.edges.length} outgoing edges`}: ${v.edges.map((e) => `${esc(v.key)} → ${k(e.to)}`).join(', ')}.`
          : 'It has no outgoing edges, so nobody was waiting for it.';
        return `serve ${b(v.key)} from ${how} of the queue: everything before it is done, so it is <b>#${run.served.length}</b> in the order. ${todo}${note}`;
      }
      case 'remove': {
        const w = run.win, to = keyOf(m, w.to);
        const head = `remove ${k(w.u)} → ${esc(to)}: `;
        if (w.now === undefined) return `${head}${b(to)} has one thing less to wait for.`;
        const drop = `${head}${b(to)} drops ${w.from} → ${w.now}`;
        if (w.now === 0) return `${drop} — nothing left to wait for, so ${b(to)} joins the queue.`;
        if (w.queued) return `${drop}, but the code queues it <b>too early</b>: it still waits for ${andList(w.others.map(k))}.`;
        return `${drop}. It still waits for ${andList(w.others.map(k))}.`;
      }
      case 'stuck': return stuckText(m, inc, run, stuck);
      case 'done': return `queue empty, ${doneText(m, run)}`;
      default: return '';
    }
  }
  if (rec.build) return buildText(F, rec.build, m);
  if (rec.last) return `last sort: ${stuck ? stuckText(m, inc, run, stuck).replace('the reason is ', '') : rec.last.phase === 'done' ? doneText(m, rec.last) : 'stopped early.'}`;
  if (F.noSort) return 'Call topological_sort() to see the sort.';
  return `graph: ${plural(m.verts.length, 'vertex')}, ${plural(m.verts.reduce((s, v) => s + v.edges.length, 0), 'edge')}.`;
}

function buildText(F, note, m) {
  const s = buildCaption(note);
  if (note.kind !== 'edge') return s;
  if (note.self) return `${s} ${b(note.from)} would have to come before itself.`;
  const at = (key) => F.layout.pos.get((m.verts.find((v) => v.key === key) || {}).oid);
  const a = at(note.from), z = at(note.to);
  const back = a && z && !a.unreached && !z.unreached && z.col <= a.col ? ` This arrow points back, from level ${a.col} to level ${z.col}.` : '';
  return `${s} ${b(note.from)} must come before ${b(note.to)}.${back}`;
}

function checkText(rec, m) {
  const c = rec.check, list = c.order.map(esc).join(', ');
  const total = m.verts.reduce((s, v) => s + v.edges.length, 0);
  const bad = c.cur && !c.cur.ok;
  if (bad) return `${esc(c.cur.from)} → ${esc(c.cur.to)}, but ${b(c.cur.to)} stands before ${b(c.cur.from)}: this arc points <b>backward</b>, so ${list} is not a topological order.`;
  if (c.ended) {
    const own = rec.last && rec.last.phase === 'done' ? rec.last.served.map((o) => keyOf(m, o)) : null;
    const other = own && !sameList(own, c.order) ? ' It differs from the order the sort found: a graph can have many.' : '';
    return `all ${plural(total, 'edge')} point forward → ${list} is a <b>valid</b> topological order.${other}`;
  }
  if (c.cur) return `${esc(c.cur.from)} → ${esc(c.cur.to)}: ${b(c.cur.from)} stands before ${b(c.cur.to)}, forward ✓ <span class="tp-cap-muted">(${c.done.size} of ${plural(total, 'edge')} checked)</span>`;
  return `is ${list} a topological order? Note each vertex's place, then check that every edge points from an earlier vertex to a later one.`;
}
