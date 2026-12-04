/* ═══════════════ Dijkstra facts (2026-12-04 Dijkstra design) ═══════════════
   Pure, no DOM: reads runner.py steps and gives one view model per step for
   panels/graphs/dijkstra.js. The graph is found as for BFS / DFS
   (graphModel.js); the priority queue is found by SHAPE (Q6): an object whose
   list attribute holds [key, vertex] pairs (lists or tuples, either order).

   A Dijkstra run is one call of a function that owns such a queue. The
   queue's array is read on every step and diffed with the last one: an item
   at the end is an append, two slots exchanged a swap, an item gone a pop
   (the serve), a key lowered in place an update (decrease-key). Each queue
   method call (the outermost frame on the queue object) is classified by
   what it did, so its first step can already say what it is for (Q4). A new
   `edge` local of the vertex being served starts a relax; the pane decides
   its outcome itself from its own view of the queue — discover, improve,
   tie, not shorter, already served, self-loop — and the arithmetic (Q5).
   path_to-like calls are walked back along previous (Q9). Only the
   decrease-key style is read: lazy deletion (pushing a vertex twice) is left
   for a later version. */

import {
  esc, b, plural, keyText, merge, refOid, findSchema, modelOf, rootsOf, top, argOf,
  TEXT_ONLY_OVER, buildNoteOf, buildCaption, trackPath, missingBanner, shortest, untangleRows, PATH_NAMES,
} from './graphModel.js';
import { attrsOf } from '../kits/traceKit.js';

export const NEEDS = 'No weighted graph found — needs a class whose dict of vertices holds Vertex objects, each with a list of edges (Edge objects with a target vertex and a weight).';
export const TREE_MAX = 31;   // heap items: past this the mini tree is not drawn (the row still is)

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
  const djFns = new Set(), pathFns = new Set(), pqName = new Map(), pathName = new Map();
  for (const st of steps) {
    merge(world, st);
    const t = top(st);
    if (!t || t.id === 0) continue;
    const roots = rootsOf(st);
    const own = world.get(String(t.oid ?? ''));
    if (own && own.cls === Q.cls) continue;   // the queue's own methods
    for (const [n, r] of Object.entries(roots)) {
      if (n === 'self') continue;
      if (world.get(refOid(r) || '')?.cls === Q.cls) { djFns.add(t.fn); if (!pqName.has(t.fn)) pqName.set(t.fn, n); }
    }
    if (!djFns.has(t.fn)) {
      const pn = PATH_NAMES.find((n) => Array.isArray(st.locals[n]));
      if (pn) { pathFns.add(t.fn); if (!pathName.has(t.fn)) pathName.set(t.fn, pn); }
    }
  }
  // Calls: Dijkstra runs, path walks, and the graph's own methods (a
  // refused add_edge is shown as an error, Q11).
  const calls = new Map();
  steps.forEach((st, i) => {
    for (const [d, f] of st.stack.entries()) {
      if (f.id === 0 || d === 0) continue;
      const kind = djFns.has(f.fn) ? 'dj' : pathFns.has(f.fn) ? 'path' : String(f.oid) === S.graphOid ? 'graph' : null;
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

/* ---------- layout: columns by final distance from the first source (Q2) ---------- */

const weightOf = (e) => (typeof e.w === 'number' ? e.w : 1);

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

export function analyse(steps) {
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
  const firstRun = F.calls.find((c) => c.kind === 'dj' && !c.exc);
  const startOf = (c) => (c && finalModel ? (finalModel.verts.find((v) => v.key === keyText(c.arg)) || {}).oid : undefined);
  F.layoutStart = startOf(firstRun) || (finalModel && finalModel.verts[0] ? finalModel.verts[0].oid : null);
  F.layout = finalModel ? djLayout(finalModel, F.layoutStart) : null;
  F.noRun = !F.calls.some((c) => c.kind === 'dj');
  F.textOnly = !!finalModel && finalModel.verts.length > TEXT_ONLY_OVER;

  // Pass 1: the queue array on every step of a run, and what each queue
  // method call did (append / serve / update), for its first step's caption.
  const world1 = new Map();
  const heaps = [], ops = new Map(), pqOf = new Map();
  steps.forEach((st, i) => {
    merge(world1, st);
    const ids = new Set(st.stack.map((f) => f.id));
    const call = F.calls.filter((c) => c.kind === 'dj' && ids.has(c.id)).pop();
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
    if (rs && rs.call !== (call && call.kind === 'dj' ? call : null) && !rs.call.exc && rs.ever) lastRun = rs.view;
    if (live && live.kind !== 'graph') buildNote = null;
    const rec = { model, run: null, path: null, build: null, error: null, lastRun: null, opCall: null };

    if (call && call.kind === 'dj' && !call.exc) {
      if (!rs || rs.call !== call) { rs = newRun(call, i, model); ps = null; }
      rec.run = stepRun(rs, st, i, model, world, S, heaps, ops, pqOf.get(call.id), Q);
      rs.view = rec.run;
      errorShown = null;
    } else if (call && call.kind === 'dj') {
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
function stepRun(rs, st, i, model, world, S, heaps, ops, pqOid, Q) {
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
  // A pop is the serve: the vertex left with the smallest key — final now.
  if (ev && ev.kind === 'pop') {
    const lastKey = rs.served.length ? rs.servedKey.get(rs.served[rs.served.length - 1]) : null;
    if (lastKey !== null && ev.key < lastKey && !rs.drop1) rs.drop1 = { oid: ev.oid, key: ev.key, after: rs.served[rs.served.length - 1], afterKey: lastKey };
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
      const nd = du + weightOf(e);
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
  // Rule 3: distance = previous.distance + weight, at quiet moments only
  // (between setting distance and previous it is briefly off).
  const busy = opF || (rs.win && (rs.win.outcome === 'discover' || rs.win.outcome === 'improve'));
  if (model && S.distAttr && S.prevAttr && !busy && inner) {
    const bad = model.verts.find((v) => {
      const p = v.prev && model.byOid.get(v.prev);
      return p && typeof v.distance === 'number' && typeof p.distance === 'number' && !p.edges.some((e) => e.to === v.oid && v.distance === p.distance + weightOf(e));
    });
    rs.rule3 = bad ? { oid: bad.oid, d: bad.distance, p: bad.prev, pd: model.byOid.get(bad.prev).distance } : null;
  }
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
    disc: rs.disc, serve: rs.serve, relax: rs.relax, curChecked: rs.curChecked, index: indexText(world, pqOid, Q), rs,
  };
}

export const graphFound = (F) => !!F.schema && F.first >= 0;

/* ---------- one view model per step ---------- */

const keyOf = (m, oid) => (m && m.byOid.get(oid) ? m.byOid.get(oid).key : '?');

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

function heapCaption(m, run) {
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
