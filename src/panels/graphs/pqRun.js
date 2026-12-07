/* ═══════════════ Priority-queue runs (Dijkstra and Prim) ═══════════════
   Pure, no DOM: the part of reading a trace that Dijkstra and Prim share — one
   grows a tree by whole distance, the other by single edges, but both serve
   the smallest key from a priority queue and lower keys in it. The queue is
   found by SHAPE: an object whose list attribute holds [key, vertex] pairs
   (lists or tuples, either order).

   A run is one call of a function that owns such a queue. The queue's array
   is read on every step and diffed with the last one: an item at the end is
   an append, two slots exchanged a swap, an item gone a pop (the serve), a key
   lowered in place an update (decrease-key). Each queue method call (the
   outermost frame on the queue object) is classified by what it did, so its
   first step can already say what it is for. A new `edge` local of the vertex
   being served starts a relax; its outcome is decided here, from the queue —
   discover, improve, tie, worse, already served, self-loop.

   analyseRuns(steps, alg) takes what differs:
     layout    (model, startOid) → positions
     relaxKey  (key of the vertex served, edge weight) → the key it offers
     onServe   (rs, pop event, model): before the vertex is counted as served
     onQuiet   (rs, model, S): check the algorithm's rules between operations */

import {
  esc, keyText, merge, refOid, findSchema, modelOf, rootsOf, top, argOf,
  TEXT_ONLY_OVER, buildNoteOf, trackPath, PATH_NAMES,
} from './graphModel.js';
import { attrsOf } from '../kits/traceKit.js';

export const TREE_MAX = 31;   // heap items: past this the mini tree is not drawn (the row still is)
export const weightOf = (e) => (typeof e.w === 'number' ? e.w : 1);
export const keyOf = (m, oid) => (m && m.byOid.get(oid) ? m.byOid.get(oid).key : '?');

/* ---------- the priority queue, by shape ---------- */

// [key, vertex] (or [vertex, key]): which slot holds the key, or -1.
function pairShape(node, world, vCls) {
  if (!node || (node.t !== 'list' && node.t !== 'tuple') || node.items.length !== 2) return -1;
  const [x, y] = node.items;
  const isV = (r) => world.get(refOid(r) || '')?.cls === vCls;
  if (typeof x === 'number' && isV(y)) return 0;
  if (typeof y === 'number' && isV(x)) return 1;
  return -1;
}

// The queue's class and array attribute: the first object seen holding pairs.
function findPq(steps, S) {
  const world = new Map();
  for (const st of steps) {
    merge(world, st);
    for (const oid in (st.mem && st.mem.nodes) || {}) {
      const n = world.get(oid);
      if (!n || n.t !== 'inst' || n.cls === S.graphCls || n.cls === S.vCls) continue;
      for (const [attr, val] of attrsOf(n)) {
        const l = world.get(refOid(val) || '');
        if (!l || l.t !== 'list' || !l.items.length) continue;
        const shapes = l.items.map((r) => pairShape(world.get(refOid(r) || ''), world, S.vCls));
        if (shapes.every((k) => k === shapes[0]) && shapes[0] >= 0) return { cls: n.cls, arrayAttr: attr, keyAt: shapes[0] };
      }
    }
  }
  return null;
}

// The queue's items as [{ key, oid }], or null when it is not in view.
function heapOf(world, pqOid, Q) {
  const pq = world.get(pqOid || '');
  if (!pq || pq.t !== 'inst') return null;
  const l = world.get(refOid(attrsOf(pq).get(Q.arrayAttr)) || '');
  if (!l || l.t !== 'list') return null;
  const out = [];
  for (const r of l.items) {
    const p = world.get(refOid(r) || '');
    if (!p || !p.items || p.items.length !== 2) return null;
    out.push({ key: p.items[Q.keyAt], oid: refOid(p.items[1 - Q.keyAt]) });
  }
  return out;
}
// The queue's index-like dict, shown as hover text only (Q4).
function indexText(world, pqOid, Q) {
  const pq = world.get(pqOid || '');
  if (!pq) return null;
  for (const [attr, val] of attrsOf(pq)) {
    if (attr === Q.arrayAttr) continue;
    const d = world.get(refOid(val) || '');
    if (d && d.t === 'dict') return `${attr} = {${d.items.filter(Array.isArray).map(([k, v]) => `${k}: ${v}`).join(', ')}}`;
  }
  return null;
}

// What changed between two snapshots of the array.
function diffHeap(a, z) {
  if (!a || !z) return null;
  const same = (x, y) => x.oid === y.oid && x.key === y.key;
  if (z.length === a.length + 1 && a.every((x, k) => same(x, z[k]))) return { kind: 'append', k: a.length, ...z[a.length] };
  if (z.length === a.length - 1) {
    const gone = a.find((x) => !z.some((y) => y.oid === x.oid));
    return gone ? { kind: 'pop', ...gone } : { kind: 'other' };
  }
  if (z.length !== a.length) return { kind: 'other' };
  const diff = [];
  for (let k = 0; k < a.length; k++) if (!same(a[k], z[k])) diff.push(k);
  if (!diff.length) return null;
  if (diff.length === 1 && a[diff[0]].oid === z[diff[0]].oid) return { kind: 'key', k: diff[0], oid: z[diff[0]].oid, from: a[diff[0]].key, key: z[diff[0]].key };
  if (diff.length === 2) {
    const [i, j] = diff;
    if (same(a[i], z[j]) && same(a[j], z[i])) return { kind: 'swap', i, j };
  }
  return { kind: 'other' };
}

/* ---------- calls ---------- */

function findCalls(steps, S, Q) {
  const world = new Map();
  const runFns = new Set(), pathFns = new Set(), pqName = new Map(), pathName = new Map();
  for (const st of steps) {
    merge(world, st);
    const t = top(st);
    if (!t || t.id === 0) continue;
    const roots = rootsOf(st);
    const own = world.get(String(t.oid ?? ''));
    if (own && own.cls === Q.cls) continue;   // the queue's own methods
    for (const [n, r] of Object.entries(roots)) {
      if (n === 'self') continue;
      if (world.get(refOid(r) || '')?.cls === Q.cls) { runFns.add(t.fn); if (!pqName.has(t.fn)) pqName.set(t.fn, n); }
    }
    if (!runFns.has(t.fn)) {
      const pn = PATH_NAMES.find((n) => Array.isArray(st.locals[n]));
      if (pn) { pathFns.add(t.fn); if (!pathName.has(t.fn)) pathName.set(t.fn, pn); }
    }
  }
  // Calls: runs of the algorithm, path walks, and the graph's own methods (a
  // refused add_edge is shown as an error, Q11).
  const calls = new Map();
  steps.forEach((st, i) => {
    for (const [d, f] of st.stack.entries()) {
      if (f.id === 0 || d === 0) continue;
      const kind = runFns.has(f.fn) ? 'run' : pathFns.has(f.fn) ? 'path' : String(f.oid) === S.graphOid ? 'graph' : null;
      if (!kind) continue;
      let c = calls.get(f.id);
      if (!c) {
        c = { id: f.id, fn: f.fn, kind, first: i, last: i, arg: argOf(f), args: Object.entries(f.args || {}).filter(([k]) => k !== 'self').map(([, v]) => v), exc: null, ret: undefined };
        calls.set(f.id, c);
      }
      c.last = i;
    }
    for (const e of st.exc || []) if (calls.has(e.id)) { const c = calls.get(e.id); c.exc = e.exc; c.end = i; }
    for (const r of st.ret || []) if (calls.has(r.id)) { const c = calls.get(r.id); c.ret = r.value; c.end = i; }
  });
  for (const c of calls.values()) {
    if (c.end === undefined) c.end = c.last;
    c.pqName = pqName.get(c.fn); c.pathName = pathName.get(c.fn);
  }
  return [...calls.values()].sort((a, z) => a.first - z.first);
}

/* ---------- analyse ---------- */

function newRun(call, i, model) {
  return {
    call, began: i, heap: [], ever: false, served: [], servedKey: new Map(), prev: new Map(), cur: null, win: null, lastKey: null,
    curChecked: null, checked: 0, improves: 0, swaps: 0, peak: 0, event: null, op: null, opSwaps: 0,
    disc: new Map(), serve: new Map(), relax: new Map(), drop1: null,
    // Click-to-jump targets: one map per run, filled as it goes (complete
    // once analyse is done), so an early step can jump ahead (Q13).
    J: { disc: new Map(), serve: new Map(), relax: new Map() }, drop2: null, heapBad: null, rule3: null,
    startOid: model && call.arg !== undefined ? (model.verts.find((v) => v.key === keyText(call.arg)) || {}).oid : undefined,
  };
}

export function analyseRuns(steps, alg) {
  const F = { steps, schema: null, first: -1, recs: [], calls: [] };
  if (!steps || !steps.length) return F;
  const finalWorld = new Map();
  for (const st of steps) merge(finalWorld, st);
  const S = findSchema(finalWorld);
  if (!S || S.direct) return F;
  F.schema = S;
  const Q = findPq(steps, S);
  F.pq = Q;
  F.calls = Q ? findCalls(steps, S, Q) : [];
  for (const st of steps) {
    const r = Object.entries(rootsOf(st)).find(([k, v]) => k !== 'self' && refOid(v) === S.graphOid);
    if (r) { S.graphName = r[0]; break; }
  }
  S.graphName = S.graphName || 'self';

  const finalModel = modelOf(finalWorld, S);
  const firstRun = F.calls.find((c) => c.kind === 'run' && !c.exc);
  const startOf = (c) => (c && finalModel ? (finalModel.verts.find((v) => v.key === keyText(c.arg)) || {}).oid : undefined);
  F.layoutStart = startOf(firstRun) || (finalModel && finalModel.verts[0] ? finalModel.verts[0].oid : null);
  F.layout = finalModel ? alg.layout(finalModel, F.layoutStart) : null;
  F.noRun = !F.calls.some((c) => c.kind === 'run');
  F.textOnly = !!finalModel && finalModel.verts.length > TEXT_ONLY_OVER;

  // Pass 1: the queue array on every step of a run, and what each queue
  // method call did (append / serve / update), for its first step's caption.
  const world1 = new Map();
  const heaps = [], ops = new Map(), pqOf = new Map();
  steps.forEach((st, i) => {
    merge(world1, st);
    const ids = new Set(st.stack.map((f) => f.id));
    const call = F.calls.filter((c) => c.kind === 'run' && ids.has(c.id)).pop();
    if (!call) { heaps.push(null); return; }
    const r = refOid(rootsOf(st)[call.pqName]);
    if (r && !pqOf.has(call.id)) pqOf.set(call.id, r);
    const pqOid = pqOf.get(call.id);
    const h = heapOf(world1, pqOid, Q);
    heaps.push(h);
    const k0 = st.stack.findIndex((f) => f.id === call.id);
    const opF = st.stack.slice(k0 + 1).find((f) => String(f.oid) === pqOid);
    if (!opF) return;
    if (!ops.has(opF.id)) ops.set(opF.id, { id: opF.id, fn: opF.fn, kind: null, oid: null, key: null, swaps: 0, first: i });
    const op = ops.get(opF.id);
    const ev = diffHeap(heaps[i - 1], h);
    if (!ev) return;
    if (ev.kind === 'append' && !op.kind) Object.assign(op, { kind: 'insert', oid: ev.oid, key: ev.key });
    else if (ev.kind === 'pop') Object.assign(op, { kind: 'serve', oid: ev.oid, key: ev.key });
    else if (ev.kind === 'key' && !op.kind) Object.assign(op, { kind: 'update', oid: ev.oid, key: ev.key, from: ev.from });
    else if (ev.kind === 'swap') op.swaps++;
  });
  F.ops = ops;

  const world = new Map();
  let prevModel = null, rs = null, lastRun = null, ps = null, buildNote = null, errorShown = null;
  steps.forEach((st, i) => {
    merge(world, st);
    const model = modelOf(world, S);
    if (model && F.first < 0) F.first = i;
    const ids = new Set(st.stack.map((f) => f.id));
    const live = F.calls.filter((c) => c.kind !== 'graph' && ids.has(c.id)).pop();
    const failed = F.calls.find((c) => c.end === i && c.exc && !ids.has(c.id) && c.kind !== 'path');
    const call = live || failed;
    const graphLive = F.calls.filter((c) => c.kind === 'graph' && ids.has(c.id)).pop();
    if (rs && rs.call !== (call && call.kind === 'run' ? call : null) && !rs.call.exc && rs.ever) lastRun = rs.view;
    if (live && live.kind !== 'graph') buildNote = null;
    const rec = { model, run: null, path: null, build: null, error: null, lastRun: null, opCall: null };

    if (call && call.kind === 'run' && !call.exc) {
      if (!rs || rs.call !== call) { rs = newRun(call, i, model); ps = null; }
      rec.run = stepRun(rs, st, i, model, world, S, heaps, ops, pqOf.get(call.id), Q, alg);
      rs.view = rec.run;
      errorShown = null;
    } else if (call && call.kind === 'run') {
      rs = null;
      if (call.end === i || (call.exc && ids.has(call.id))) errorShown = { kind: 'source', key: keyText(call.arg), exc: call.exc, fn: call.fn };
    } else if (call && call.kind === 'path') {
      if (!ps || ps.call !== call) ps = { call, path: [], walk: null, event: null };
      rec.path = trackPath(ps, st, model, i);
      errorShown = null;
    } else {
      rs = null;
      ps = null;
      if (call && call.kind === 'graph' && call.exc && call.end === i) errorShown = { kind: 'build', fn: call.fn, args: call.args, exc: call.exc };
      else if (graphLive) errorShown = null;
      buildNote = buildNoteOf(prevModel, model) || buildNote;
      rec.build = buildNote;
      rec.opCall = graphLive || null;
    }
    rec.error = errorShown;
    rec.lastRun = lastRun;
    // Cells that changed this step, with an improved distance's old value (Q12).
    rec.changed = new Map();
    rec.was = new Map();
    if (model && prevModel) {
      for (const v of model.verts) {
        const p = prevModel.byOid.get(v.oid);
        if (!p) { rec.changed.set(v.oid, new Set(['row'])); continue; }
        const ch = new Set();
        if (p.visited !== v.visited) ch.add('visited');
        if (p.disc !== v.disc) ch.add('discovered');
        if (p.distance !== v.distance) { ch.add('distance'); rec.was.set(v.oid, p.distance); }
        if (p.prev !== v.prev) ch.add('previous');
        if (p.edges.length !== v.edges.length) ch.add('edges');
        if (ch.size) rec.changed.set(v.oid, ch);
      }
    }
    F.recs.push(rec);
    prevModel = model;
  });
  return F;
}

// One step of a run. Maps and lists are replaced, never changed in place,
// so every step's record keeps its own view.
function stepRun(rs, st, i, model, world, S, heaps, ops, pqOid, Q, alg) {
  const k0 = st.stack.findIndex((f) => f.id === rs.call.id);
  const inner = k0 === st.stack.length - 1;
  const opF = k0 < 0 ? null : st.stack.slice(k0 + 1).find((f) => String(f.oid) === pqOid);
  const op = opF ? ops.get(opF.id) : null;
  const heap = heaps[i] || (rs.ever ? rs.heap : []);
  const ev = diffHeap(rs.heap, heaps[i]);
  if (op !== rs.op) { rs.op = op; rs.event = null; rs.opSwaps = 0; rs.opPopped = false; }
  // A swap's role: in a serve, the root to the end first, then sinking; else rising.
  if (ev && ev.kind === 'swap') ev.role = op && op.kind === 'serve' ? (rs.opPopped ? 'sink' : 'toEnd') : 'rise';
  if (ev && ev.kind === 'pop') rs.opPopped = true;
  if (ev) rs.event = { ...ev, at: i, before: rs.heap };
  rs.heap = heap;
  if (heap.length) rs.ever = true;
  rs.peak = Math.max(rs.peak, heap.length);
  if (ev && ev.kind === 'swap') { rs.swaps++; rs.opSwaps++; }
  if (ev && (ev.kind === 'append' || ev.kind === 'key') && !rs.disc.has(ev.oid)) { rs.disc = new Map(rs.disc); rs.disc.set(ev.oid, i); rs.J.disc.set(ev.oid, i); }
  // A pop is the serve: the vertex left with the smallest key.
  if (ev && ev.kind === 'pop') {
    alg.onServe(rs, ev, model);
    rs.served = rs.served.concat([ev.oid]);
    rs.servedKey = new Map(rs.servedKey); rs.servedKey.set(ev.oid, ev.key);
    rs.serve = new Map(rs.serve); rs.serve.set(ev.oid, i); rs.J.serve.set(ev.oid, i);
    rs.cur = ev.oid;
    rs.win = null; rs.lastKey = null; rs.curChecked = null; rs.postLine = null; rs.backAtLoop = false;
  }
  // Back at the loop after serving: the first line run after the serve,
  // then any line above it (the while check). A dead end is done only then.
  if (rs.cur && inner && !opF) {
    if (rs.postLine === null || rs.postLine === undefined) rs.postLine = st.line;
    else if (st.line < rs.postLine) rs.backAtLoop = true;
  } else if (rs.cur && opF && rs.postLine !== null && rs.postLine !== undefined) rs.backAtLoop = true;
  const keyIn = (o) => { const it = heap.find((x) => x.oid === o); return it ? it.key : undefined; };
  // Back at (or above) the line the relax began on — the for header — it is over.
  if (rs.win && inner && st.line < rs.win.line) rs.win = null;
  // A new edge local of the vertex being served: a relax starts (Q5).
  if (inner && model && rs.cur) {
    const roots = rootsOf(st);
    const es = model.byOid.get(rs.cur)?.edges || [];
    const eid = Object.values(roots).map(refOid).filter(Boolean).map((o) => `e${o}`).find((id) => es.some((e) => e.id === id));
    const key = eid && `${rs.cur}|${eid}`;
    if (key && key !== rs.lastKey) {
      const e = es.find((x) => x.id === eid);
      const du = rs.servedKey.get(rs.cur);
      const nd = alg.relaxKey(du, weightOf(e));
      const old = keyIn(e.to);
      let outcome;
      if (e.to === rs.cur) outcome = 'self';
      else if (rs.servedKey.has(e.to)) outcome = 'served';
      else if (old === undefined) outcome = 'discover';
      else outcome = nd < old ? 'improve' : nd === old ? 'tie' : 'worse';
      const oldPrev = rs.prev.get(e.to) || null;
      rs.win = { eid, from: rs.cur, to: e.to, w: e.w, du, nd, old, outcome, oldPrev, line: st.line, start: i };
      rs.lastKey = key;
      rs.checked++;
      if (outcome === 'improve') rs.improves++;
      if (outcome === 'discover' || outcome === 'improve') { rs.prev = new Map(rs.prev); rs.prev.set(e.to, rs.cur); }
      if (!rs.relax.has(eid)) { rs.relax = new Map(rs.relax); rs.relax.set(eid, i); rs.J.relax.set(eid, i); }
      const n = es.findIndex((x) => x.id === eid);
      rs.curChecked = { cur: rs.cur, n: n + 1 };
    }
  }
  // Rule 2: a served distance never changes again (the code's own field).
  if (model && S.distAttr && !rs.drop2) {
    for (const o of rs.served) {
      const v = model.byOid.get(o);
      if (v && typeof v.distance === 'number' && v.distance !== rs.servedKey.get(o)) { rs.drop2 = { oid: o, from: rs.servedKey.get(o), to: v.distance }; break; }
    }
  }
  // Rule 4: heap order, only between queue operations (never mid-swap).
  if (!opF) {
    let bad = null;
    for (let k = 1; k < heap.length && !bad; k++) if (heap[(k - 1) >> 1].key > heap[k].key) bad = { p: (k - 1) >> 1, c: k };
    rs.heapBad = bad ? { ...bad, pi: heap[bad.p], ci: heap[bad.c] } : null;
  }
  // The algorithm's own rules, at quiet moments only (between setting distance
  // and previous they are briefly off).
  const busy = opF || (rs.win && (rs.win.outcome === 'discover' || rs.win.outcome === 'improve'));
  if (model && !busy && inner) alg.onQuiet(rs, model, S);
  const sv = model && rs.startOid ? model.byOid.get(rs.startOid) : null;
  if (sv && sv.distance !== 0) rs.cleared = true;
  const curEdges = (model && rs.cur && model.byOid.get(rs.cur)?.edges.length) || 0;
  const curDone = rs.cur && (curEdges ? rs.curChecked && rs.curChecked.cur === rs.cur && rs.curChecked.n >= curEdges : rs.backAtLoop);
  let phase;
  if (op && op.kind) phase = 'heap';
  else if (!rs.ever) phase = rs.cleared && sv && sv.distance === 0 ? 'start' : 'reset';
  else if (rs.win) phase = 'check';
  else if (!heap.length && curDone) phase = 'done';
  else if (rs.cur) phase = 'serve';
  else phase = 'loop';
  return {
    phase, heap, cur: rs.cur, win: rs.win, op: op && op.kind ? op : null, opFn: opF ? opF.fn : null, event: op && op.kind ? rs.event : null,
    opSwaps: rs.opSwaps, served: rs.served, servedKey: rs.servedKey, prev: rs.prev, checked: rs.checked, improves: rs.improves,
    swaps: rs.swaps, peak: rs.peak, startOid: rs.startOid, drop1: rs.drop1, drop2: rs.drop2, heapBad: rs.heapBad, rule3: rs.rule3,
    disc: rs.disc, serve: rs.serve, relax: rs.relax, curChecked: rs.curChecked, index: indexText(world, pqOid, Q), rs, cut: rs.cut, kept: rs.kept,
  };
}

export const graphFound = (F) => !!F.schema && F.first >= 0;

/* ---------- what both panes show of the queue ---------- */

export function heapCaption(m, run) {
  const op = run.op, ev = run.event;
  const k = (o) => esc(keyOf(m, o));
  const before = ev && ev.before;
  const at = (h, n) => (h && h[n] ? `${k(h[n].oid)} (${esc(h[n].key)})` : '?');
  const fn = esc(run.opFn || op.fn);
  if (ev && ev.kind === 'append') {
    const p = (ev.k - 1) >> 1;
    const tail = ev.k === 0 ? ' — the only item, so it is the root.' : run.heap[p] && run.heap[p].key > ev.key ? `; its parent slot ${p} holds ${at(run.heap, p)}, bigger, so it must rise.` : `; its parent slot ${p} holds ${at(run.heap, p)}, not bigger — heap order holds, no swaps.`;
    return `${esc(op.fn)}(${k(ev.oid)}, ${esc(ev.key)}): put ${k(ev.oid)} in the next free slot, ${ev.k}${tail}`;
  }
  if (ev && ev.kind === 'key') {
    const p = (ev.k - 1) >> 1;
    const tail = ev.k === 0 ? ' It is the root already — no swaps.' : run.heap[p] && run.heap[p].key > ev.key ? ` Its parent slot ${p} holds ${at(run.heap, p)}, bigger, so it rises.` : ` Its parent slot ${p} holds ${at(run.heap, p)}, not bigger — heap order holds, no swaps.`;
    return `${esc(op.fn)}(${k(ev.oid)}, ${esc(ev.key)}): lower its key in slot ${ev.k}, ${esc(ev.from)} → ${esc(ev.key)}, in place — a smaller key can only move up.${tail}`;
  }
  if (ev && ev.kind === 'pop') return `pop ${k(ev.oid)} (${esc(ev.key)}) off the end: it leaves the queue.${run.heap.length ? ` ${at(run.heap, 0)} is now at the root and sinks back down.` : ' The queue is empty now.'}`;
  if (ev && ev.kind === 'swap') {
    const [hi, lo] = ev.i < ev.j ? [ev.i, ev.j] : [ev.j, ev.i];
    const A = before[hi], Z = before[lo];
    if (ev.role === 'toEnd') return hi === lo ? `${fn}: the root ${at(before, 0)} is the only item.` : `${fn}: swap the root ${at(before, 0)} — the smallest key — with the last item ${at(before, lo)}, so it can leave from the end of the array.`;
    if (ev.role === 'sink') return `sink: ${k(A.oid)} (${esc(A.key)}) is bigger than its smaller child ${k(Z.oid)} (${esc(Z.key)}) → swap slots ${hi} and ${lo}.`;
    return `rise: ${k(Z.oid)} (${esc(Z.key)}) is smaller than its parent ${k(A.oid)} (${esc(A.key)}) → swap slots ${lo} and ${hi}.`;
  }
  if (op.kind === 'insert') return `${esc(op.fn)}(${k(op.oid)}, ${esc(op.key)}): add ${k(op.oid)} to the priority queue with key ${esc(op.key)}.`;
  if (op.kind === 'update') return `${esc(op.fn)}(${k(op.oid)}, ${esc(op.key)}): ${k(op.oid)} is already in the queue — lower its key instead of adding a second copy.`;
  return `${esc(op.fn)}(): take the item with the smallest key — the root, slot 0.`;
}
