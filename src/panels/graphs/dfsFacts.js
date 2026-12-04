/* ═══════════════ DFS facts (2026-12-04 DFS design) ═══════════════
   Pure, no DOM: reads runner.py steps and gives one view model per step for
   panels/graphs/dfs.js. The graph itself is found by graphModel.js.

   Recursive DFS only (Q7): the visit function is the one bound to a vertex
   parameter that calls itself. Its frames on the call stack ARE the DFS
   stack: a new frame enters a vertex, a frame leaving finishes it, and the
   function that calls the outermost visit (dfs / dfs_all) is the run. The
   pane keeps its own clock (one tick per enter and per finish) and
   classifies every edge itself when it is checked, from the call stack at
   that moment (Q8): target never entered → tree; on the stack → back; else
   finished, entered after the current vertex → forward, before → cross. An
   edge.kind the code sets is checked against that (rule 3). */

import {
  CUR_NAMES, NB_NAMES, PATH_NAMES, WALK_NAMES,
  esc, b, plural, keyText, merge, refOid, findSchema, modelOf, rootsOf, top, argOf,
  TEXT_ONLY_OVER, buildNoteOf, buildCaption, trackPath, missingBanner,
} from './graphModel.js';

export const NEEDS = 'No graph found — needs a class whose dict of vertices holds Vertex objects, each with a list of edges (Edge objects with a target vertex).';
export const KINDS = ['tree', 'back', 'forward', 'cross'];
const FOLD_OVER = 12;           // stack frames: past this the strip folds its middle (Q18)
const VISIT_NAME = /dfs|visit|explore|util|search/i;

/* ---------- calls: the visit function, the runs, path walks ---------- */

function findCalls(steps, S) {
  const world = new Map();
  const vertexParam = new Map();   // fn → its parameter bound to a vertex
  const frameV = new Map();        // frame id → the vertex it visits
  const recursive = new Set();
  for (const st of steps) {
    merge(world, st);
    const t = top(st);
    if (t && !frameV.has(t.id)) {
      const roots = rootsOf(st);
      const p = Object.keys(t.args || {}).find((k) => k !== 'self' && world.get(refOid(roots[k]) || '')?.cls === S.vCls);
      if (p) { frameV.set(t.id, refOid(roots[p])); if (!vertexParam.has(t.fn)) vertexParam.set(t.fn, p); }
    }
    for (let k = 1; k < st.stack.length; k++) if (st.stack[k].fn === st.stack[k - 1].fn) recursive.add(st.stack[k].fn);
  }
  let visitFns = new Set([...vertexParam.keys()].filter((fn) => recursive.has(fn)));
  if (!visitFns.size) visitFns = new Set([...vertexParam.keys()].filter((fn) => VISIT_NAME.test(fn)));
  const isVisit = (f) => visitFns.has(f.fn);

  // Drivers: what calls the outermost visit. Called straight from the
  // module, the outermost visit frame is its own run.
  const driverFns = new Set();
  let selfDriven = false;
  const loopLine = new Map();      // visit fn → first line of an edge check (filled while stepping)
  for (const st of steps) {
    st.stack.forEach((f, k) => {
      if (!isVisit(f) || (k && isVisit(st.stack[k - 1]))) return;
      if (k && st.stack[k - 1].fn !== '<module>') driverFns.add(st.stack[k - 1].fn); else selfDriven = true;
    });
  }
  const pathFns = new Set(), pathName = new Map();
  for (const st of steps) {
    const t = top(st);
    if (!t || t.fn === '<module>' || visitFns.has(t.fn) || driverFns.has(t.fn)) continue;
    const pn = PATH_NAMES.find((n) => Array.isArray(st.locals[n]));
    if (pn) { pathFns.add(t.fn); if (!pathName.has(t.fn)) pathName.set(t.fn, pn); }
  }
  const calls = new Map();
  steps.forEach((st, i) => {
    st.stack.forEach((f, k) => {
      const rootVisit = isVisit(f) && selfDriven && (!k || st.stack[k - 1].fn === '<module>');
      const kind = driverFns.has(f.fn) || rootVisit ? 'dfs' : pathFns.has(f.fn) ? 'path' : null;
      if (!kind || f.fn === '<module>') return;
      let c = calls.get(f.id);
      if (!c) {
        c = { id: f.id, fn: f.fn, kind, first: i, last: i, arg: argOf(f), exc: null, ret: undefined, self: rootVisit, roots: [], lastVisit: -1, pathName: pathName.get(f.fn) };
        calls.set(f.id, c);
      }
      c.last = i;
    });
    for (const e of st.exc || []) if (calls.has(e.id)) { const c = calls.get(e.id); c.exc = e.exc; c.end = i; }
    for (const r of st.ret || []) if (calls.has(r.id)) { const c = calls.get(r.id); c.ret = r.value; c.end = i; }
  });
  for (const c of calls.values()) {
    if (c.end === undefined) c.end = c.last;
    if (c.kind !== 'dfs') continue;
    // Its tree roots (the outermost visits) and its last step inside a visit.
    for (let i = c.first; i <= c.last; i++) {
      const st = steps[i];
      const k = st.stack.findIndex((f) => f.id === c.id);
      const vf = st.stack.slice(c.self ? k : k + 1).filter(isVisit);
      if (!vf.length) continue;
      c.lastVisit = i;
      const r = frameV.get(vf[0].id);
      if (r && c.roots[c.roots.length - 1] !== r && !c.roots.includes(r)) c.roots.push(r);
    }
    c.forest = c.roots.length > 1 || (c.arg === undefined && !c.self);
  }
  return { calls: [...calls.values()].sort((a, b2) => a.first - b2.first), visitFns, frameV, loopLine };
}

/* ---------- layout: columns by DFS-tree depth from the first run (Q2) ---------- */

function dfsLayout(model, startOid) {
  const pos = new Map();
  let maxD = -1, rows = 0;
  if (startOid && model.byOid.has(startOid)) {
    // The first child stays on its parent's row, each later one takes the
    // next free row: chains run straight, branches stack below.
    const visit = (oid, depth, row) => {
      pos.set(oid, { col: depth, row });
      maxD = Math.max(maxD, depth);
      rows = Math.max(rows, row + 1);
      let first = true;
      for (const e of model.byOid.get(oid).edges) {
        if (pos.has(e.to) || !model.byOid.has(e.to)) continue;
        visit(e.to, depth + 1, first ? row : rows);
        first = false;
      }
    };
    visit(startOid, 0, 0);
  }
  const rest = model.verts.map((v) => v.oid).filter((o) => !pos.has(o));
  for (const [r, o] of rest.entries()) pos.set(o, { col: maxD + 1, row: r, unreached: true });
  return { pos, levels: maxD + 1, hasRest: rest.length > 0, rows: Math.max(1, rows, rest.length) };
}

// Fewest-edges route from a to z (for the path_to comparison, Q12), or null.
function shortest(model, a, z) {
  const prev = new Map([[a, null]]);
  const q = [a];
  for (let k = 0; k < q.length; k++) {
    if (q[k] === z) break;
    for (const e of model.byOid.get(q[k])?.edges || []) if (!prev.has(e.to)) { prev.set(e.to, q[k]); q.push(e.to); }
  }
  if (!prev.has(z)) return null;
  const route = [];
  for (let o = z; o !== null; o = prev.get(o)) route.unshift(o);
  return route;
}

/* ---------- analyse ---------- */

function newRun(call, i, model) {
  return {
    call, began: i, fstate: new Map(), entered: new Map(), finished: new Set(), times: new Map(), kinds: new Map(),
    dups: [], trees: [], timeline: [], clock: 0, enterCount: 0, checked: 0, maxDepth: 0,
    disc: new Map(), fin: new Map(), kindStep: new Map(),
    startOid: model && call.arg !== undefined ? (model.verts.find((v) => v.key === keyText(call.arg)) || {}).oid : call.roots[0],
  };
}

// One step of a run: frames that left finish their vertex, new frames enter
// one, a new edge local starts a check. Maps and lists are replaced, never
// changed in place, so every step's record keeps its own view.
function stepRun(rs, st, i, model, world, S, C) {
  const keyOf = (o) => model?.byOid.get(o)?.key ?? '?';
  const k0 = st.stack.findIndex((f) => f.id === rs.call.id);
  const vf = k0 < 0 ? [] : st.stack.slice(rs.call.self ? k0 : k0 + 1).filter((f) => C.visitFns.has(f.fn));
  const live = new Set(vf.map((f) => f.id));
  rs.justFinished = null;
  for (const [fid, fs] of rs.fstate) {
    if (live.has(fid)) continue;
    rs.fstate.delete(fid);
    if (!fs.oid || fs.dup) continue;
    rs.clock++;
    rs.times = new Map(rs.times).set(fs.oid, { ...rs.times.get(fs.oid), f: rs.clock });
    rs.finished = new Set(rs.finished).add(fs.oid);
    rs.timeline = rs.timeline.concat([`${keyOf(fs.oid)})`]);
    if (!rs.fin.has(fs.oid)) rs.fin.set(fs.oid, i);
    const parent = rs.fstate.get(fs.parent);
    if (parent) parent.childDone = fs.oid;
    rs.justFinished = fs.oid;
  }
  let parentFid = null;
  for (const f of vf) {
    if (!rs.fstate.has(f.id)) {
      const oid = C.frameV.get(f.id);
      const fs = { fid: f.id, fn: f.fn, oid, done: 0, win: null, lastKey: null, childDone: null, parent: parentFid, dup: false, at: i };
      rs.fstate.set(f.id, fs);
      if (oid) {
        rs.enterCount++;
        const parent = rs.fstate.get(parentFid);
        if (rs.entered.has(oid)) {
          fs.dup = true;
          if (!rs.dups.includes(oid)) rs.dups = rs.dups.concat([oid]);
          if (parent && parent.win && parent.win.to === oid) parent.win = { ...parent.win, wrong: true };
        } else {
          rs.entered = new Map(rs.entered).set(oid, rs.entered.size);
          rs.clock++;
          rs.times = new Map(rs.times).set(oid, { d: rs.clock, f: null });
          if (!rs.disc.has(oid)) rs.disc.set(oid, i);
        }
        rs.timeline = rs.timeline.concat([`(${keyOf(oid)}`]);
        if (!parentFid) rs.trees = rs.trees.concat([[oid]]);
        else if (rs.trees.length && !fs.dup) rs.trees = rs.trees.slice(0, -1).concat([rs.trees[rs.trees.length - 1].concat([oid])]);
      }
    }
    parentFid = f.id;
  }
  rs.maxDepth = Math.max(rs.maxDepth, vf.length);
  rs.frames = vf.map((f) => rs.fstate.get(f.id));

  const t = top(st);
  const fs = t && rs.fstate.get(t.id);
  if (fs && fs.oid && model) {
    const cur = fs.oid;
    const roots = rootsOf(st);
    // Back at (or above) the line the check began on — the for header — it is over.
    if (fs.win && st.line < fs.win.line) fs.win = null;
    const es = model.byOid.get(cur)?.edges || [];
    let eid = null, to = null, k = -1;
    const eRoot = S.eCls && Object.values(roots).map(refOid).find((o) => o && world.get(o)?.cls === S.eCls);
    if (eRoot) {
      k = es.findIndex((e) => e.id === `e${eRoot}`);
    } else {
      const nb = NB_NAMES.map((n) => refOid(roots[n])).find((o) => o && es.some((e) => e.to === o));
      if (nb) k = es.findIndex((e, idx) => idx >= fs.done && e.to === nb);
    }
    if (k >= 0) { eid = es[k].id; to = es[k].to; }
    const key = eid && `${t.id}|${eid}`;
    if (key && key !== fs.lastKey) {
      const onStack = new Set(rs.frames.map((x) => x.oid));
      const kind = !rs.entered.has(to) ? 'tree' : onStack.has(to) ? 'back' : rs.entered.get(to) > rs.entered.get(cur) ? 'forward' : 'cross';
      fs.win = { eid, from: cur, to, kind, start: i, line: st.line, wrong: false };
      C.loopLine.set(fs.fn, Math.min(C.loopLine.get(fs.fn) ?? Infinity, st.line));
      fs.lastKey = key;
      fs.done = k + 1;
      fs.childDone = null;
      rs.checked++;
      rs.kinds = new Map(rs.kinds).set(eid, kind);
      if (!rs.kindStep.has(eid)) rs.kindStep.set(eid, i);
    }
  }

  let phase;
  const n = fs && model ? (model.byOid.get(fs.oid)?.edges.length || 0) : 0;
  if (rs.call.exc && !rs.entered.size) phase = 'error';
  else if (fs && fs.oid) {
    if (st.retStep && t.id === fs.fid) phase = 'finish';
    else if (fs.win) phase = fs.childDone ? 'back' : 'check';
    else if (!n) phase = st.line > (C.loopLine.get(fs.fn) ?? Infinity) ? 'finish' : 'enter';
    else if (!fs.done) phase = 'enter';
    else if (fs.done >= n) phase = 'finish';
    else phase = 'next';
  } else if (!rs.entered.size) phase = 'reset';
  else if (i > rs.call.lastVisit) phase = 'done';
  else phase = 'between';
  // dfs_all's loop: the vertex it is looking at.
  let loopV = null;
  if (phase === 'between') {
    const roots = rootsOf(st);
    loopV = [...WALK_NAMES, ...CUR_NAMES].map((nm) => refOid(roots[nm])).find((o) => o && model && model.byOid.has(o)) || null;
  }
  return {
    phase, rs, frames: rs.frames.map((x) => ({ oid: x.oid, done: x.done, dup: x.dup, win: x.win, childDone: x.childDone })),
    top: fs ? { oid: fs.oid, done: fs.done, win: fs.win, childDone: fs.childDone, dup: fs.dup, fn: fs.fn, n } : null,
    entered: rs.entered, finished: rs.finished, times: rs.times, kinds: rs.kinds, dups: rs.dups, trees: rs.trees,
    timeline: rs.timeline, clock: rs.clock, enterCount: rs.enterCount, checked: rs.checked, maxDepth: rs.maxDepth,
    justFinished: rs.justFinished, loopV,
  };
}

export function analyse(steps) {
  const F = { steps, schema: null, first: -1, recs: [], calls: [] };
  if (!steps || !steps.length) return F;
  const finalWorld = new Map();
  for (const st of steps) merge(finalWorld, st);
  const S = findSchema(finalWorld);
  if (!S) return F;
  F.schema = S;
  const C = findCalls(steps, S);
  F.calls = C.calls;
  for (const st of steps) {
    const r = Object.entries(rootsOf(st)).find(([k, v]) => k !== 'self' && refOid(v) === S.graphOid);
    if (r) { S.graphName = r[0]; break; }
  }
  S.graphName = S.graphName || 'self';

  const finalModel = modelOf(finalWorld, S);
  const firstRun = F.calls.find((c) => c.kind === 'dfs' && !c.exc && c.roots.length);
  F.layoutStart = (firstRun && firstRun.roots[0]) || (finalModel && finalModel.verts[0] ? finalModel.verts[0].oid : null);
  F.layout = finalModel ? dfsLayout(finalModel, F.layoutStart) : null;
  F.noDfs = !F.calls.some((c) => c.kind === 'dfs');
  F.weighted = !!S.weightAttr;
  F.textOnly = !!finalModel && finalModel.verts.length > TEXT_ONLY_OVER;
  F.lastStep = steps.length - 1;

  const world = new Map();
  let prevModel = null, rs = null, lastRun = null, ps = null, buildNote = null, errorShown = null, lastView = null;
  steps.forEach((st, i) => {
    merge(world, st);
    const model = modelOf(world, S);
    if (model && F.first < 0) F.first = i;
    const ids = new Set(st.stack.map((f) => f.id));
    const call = F.calls.filter((c) => ids.has(c.id)).pop() || F.calls.find((c) => c.end === i && c.kind === 'dfs' && c.exc);
    // Leaving a finished run: it becomes the last run (colours, summary, rules).
    if (rs && rs.call !== (call && call.kind === 'dfs' ? call : null) && !rs.call.exc && lastView) lastRun = lastView;
    if (call) buildNote = null;
    const rec = { model, run: null, path: null, build: null, error: null, lastRun: null };

    if (call && call.kind === 'dfs') {
      if (!rs || rs.call !== call) { rs = newRun(call, i, model); ps = null; }
      rec.run = stepRun(rs, st, i, model, world, S, C);
      if (rec.run.phase !== 'error') lastView = rec.run;
      errorShown = rec.run.phase === 'error' ? { key: keyText(call.arg), exc: call.exc } : null;
    } else if (call && call.kind === 'path') {
      if (!ps || ps.call !== call) ps = { call, path: [], walk: null, event: null };
      rec.path = trackPath(ps, st, model, i);
      errorShown = null;
    } else {
      rs = null;
      ps = null;
      buildNote = buildNoteOf(prevModel, model) || buildNote;
      rec.build = buildNote;
    }
    if (errorShown && !(call && call.kind === 'dfs' && !call.exc)) rec.error = errorShown;
    rec.lastRun = lastRun;
    rec.changed = new Map();
    if (model && prevModel) {
      for (const v of model.verts) {
        const p = prevModel.byOid.get(v.oid);
        if (!p) { rec.changed.set(v.oid, new Set(['row'])); continue; }
        const ch = new Set();
        if (p.visited !== v.visited) ch.add('visited');
        if (p.disc !== v.disc) ch.add('discovered');
        if (p.fin !== v.fin) ch.add('finished');
        if (p.prev !== v.prev) ch.add('previous');
        if (p.edges.length !== v.edges.length || p.edges.some((e, k) => e.kind !== v.edges[k]?.kind)) ch.add('edges');
        if (ch.size) rec.changed.set(v.oid, ch);
      }
    }
    F.recs.push(rec);
    prevModel = model;
  });
  // The first non-root enter of the program carries the "deep first" note.
  let deep = null;
  for (const rec of F.recs) {
    const r = rec.run;
    if (deep && !(r && r.phase === 'enter' && r.top && r.top.oid === deep)) break;
    if (r && r.phase === 'enter' && r.frames.length > 1) { r.deepNote = true; deep = r.top.oid; }
  }
  return F;
}

export const graphFound = (F) => !!F.schema && F.first >= 0;

/* ---------- one view model per step ---------- */

const keyOf = (m, oid) => (m && m.byOid.get(oid) ? m.byOid.get(oid).key : '?');

// The vertex's time pair: the code's own fields when it has them, else the pane's clock.
function timesOf(S, v, own) {
  if (S.discAttr) return typeof v.disc === 'number' ? { d: v.disc, f: typeof v.fin === 'number' ? v.fin : null } : null;
  return own ? own.get(v.oid) || null : null;
}

export function frameAt(F, i) {
  const rec = F.recs[i];
  if (!rec || !rec.model) return null;
  const S = F.schema;
  const m = rec.model;
  const run = rec.run && rec.run.phase !== 'error' ? rec.run : null;
  const live = run && run.phase !== 'reset' ? run : null;   // this run has entered something
  const last = rec.lastRun;
  const X = run || last;                                      // rules, counters, jumps
  const out = {
    model: m, layout: F.layout, layoutStart: F.layoutStart, layoutStartKey: keyOf(m, F.layoutStart), textOnly: F.textOnly,
    states: new Map(), edgeMarks: new Map(), badges: new Map(), startOids: new Set(), dimCols: false, vclass: new Map(),
    stack: null, order: null, timeline: null, table: [], caption: '', rules: null, counters: null, banner: null,
    path: null, weighted: F.weighted, noDfs: F.noDfs, jumps: null, graphName: S.graphName, schema: S, live: !!run,
    kindCounts: null, startKey: null, fnName: null,
  };
  const visitedNow = (v) => (S.visitedAttr ? v.visited === true : S.discAttr ? typeof v.disc === 'number' : null);

  // Vertex states (Q3): on the call stack, finished, current.
  const stackOids = live ? live.frames.map((f) => f.oid) : [];
  const curOid = live && live.top ? live.top.oid : null;
  for (const v of m.verts) {
    let s = 'plain';
    if (live) {
      if (v.oid === curOid) s = 'current';
      else if (stackOids.includes(v.oid)) s = 'active';
      else if (live.finished.has(v.oid)) s = 'finished';
    } else {
      const vis = visitedNow(v);
      if (vis === true || (vis === null && last && last.finished.has(v.oid))) s = 'finished';
    }
    out.states.set(v.oid, s);
  }
  for (const o of (live ? live.dups : [])) out.vclass.set(o, 'bfs-dupv');

  // Edge kinds (Q5): this run's; before it has entered anything, the last
  // run's, fading as reset() clears them.
  const edgeById = new Map(m.verts.flatMap((v) => v.edges.map((e) => [e.id, { e, from: v }])));
  if (live) for (const [eid, kd] of live.kinds) out.edgeMarks.set(eid, kd);
  else if (last) {
    for (const [eid, kd] of last.kinds) {
      const x = edgeById.get(eid);
      if (!x) continue;
      const kept = S.kindAttr ? x.e.kind !== null && x.e.kind !== undefined : visitedNow(x.from) !== false;
      if (kept) out.edgeMarks.set(eid, kd);
    }
  }
  const win = live && live.top && live.top.win && !live.top.childDone && run.phase === 'check' ? live.top.win : null;
  if (win) out.edgeMarks.set(win.eid, 'check');

  // Badges: discovered / finished (Q6).
  const own = live ? live.times : last ? last.times : null;
  for (const v of m.verts) {
    const t = timesOf(S, v, own);
    if (t) out.badges.set(v.oid, t);
  }
  const roots = (X && X.trees.length ? X.trees.map((t) => t[0]) : run && run.rs.startOid ? [run.rs.startOid] : []);
  out.startOids = new Set(roots);
  out.dimCols = !!roots[0] && roots[0] !== F.layoutStart;

  // Strips: the call stack (Q4), the visit order, the timeline.
  if (live && live.frames.length) {
    const items = live.frames.map((f, k) => {
      const v = m.byOid.get(f.oid);
      return { key: keyOf(m, f.oid), done: f.done, n: v ? v.edges.length : 0, dup: f.dup, top: k === live.frames.length - 1 };
    });
    out.stack = items.length > FOLD_OVER
      ? { fn: live.top ? live.top.fn : '', items: [...items.slice(0, 3), { fold: items.length - 9 }, ...items.slice(-6)], depth: items.length }
      : { fn: live.top ? live.top.fn : '', items, depth: items.length };
  } else if (live) out.stack = { fn: '', items: [], depth: 0 };
  const shown = live || last;
  if (shown) {
    out.order = { trees: shown.trees.map((t) => t.map((o) => keyOf(m, o))), past: !live };
    out.timeline = { tokens: shown.timeline.length > 60 ? ['…', ...shown.timeline.slice(-60)] : shown.timeline, past: !live };
  }

  // Path walk and the shortest route beside it (Q12).
  if (rec.path) {
    const ks = rec.path.path;
    const oids = ks.map((k) => (m.verts.find((v) => v.key === k) || {}).oid).filter(Boolean);
    out.path = { oids, reversed: rec.path.event === 'reverse', walk: rec.path.walk };
    const marks = new Map(out.edgeMarks);
    for (let k = 0; k + 1 < oids.length; k++) {
      const [a, c] = rec.path.event === 'reverse' ? [oids[k], oids[k + 1]] : [oids[k + 1], oids[k]];
      const e = m.byOid.get(a)?.edges.find((x) => x.to === c);
      if (e) marks.set(e.id, 'route');
    }
    const finalPath = rec.path.done || rec.path.event === 'reverse';
    if (finalPath && oids.length > 1) {
      const sr = shortest(m, oids[0], oids[oids.length - 1]);
      if (sr && sr.length < oids.length) {
        out.path.shortest = sr;
        for (let k = 0; k + 1 < sr.length; k++) {
          const e = m.byOid.get(sr[k])?.edges.find((x) => x.to === sr[k + 1]);
          if (e && marks.get(e.id) !== 'route') marks.set(e.id, 'short');
        }
      }
    }
    out.edgeMarks = marks;
  }

  // Vertex table (Q13).
  for (const v of m.verts) {
    const t = out.badges.get(v.oid);
    out.table.push({
      oid: v.oid, key: v.key, state: out.states.get(v.oid), changed: rec.changed.get(v.oid) || null,
      edges: v.edges.map((e) => ({ id: e.id, key: keyOf(m, e.to), w: e.w, kind: out.edgeMarks.get(e.id), checking: win && win.eid === e.id })),
      visited: v.visited, discovered: S.discAttr ? v.disc : t ? t.d : null, finished: S.finAttr ? v.fin : t ? t.f : null,
      previous: v.prev ? keyOf(m, v.prev) : null,
    });
  }

  // Rules (Q9), counters (Q10), jumps (Q13).
  if (X) {
    const dupKey = X.dups.length ? keyOf(m, X.dups[0]) : null;
    const items = [{ n: 1, ok: !dupKey, text: dupKey ? `each vertex is entered once — ${dupKey} was entered again` : 'each vertex is entered at most once' }];
    const iv = m.verts.map((v) => [v, timesOf(S, v, X.times)]).filter(([, t]) => t);
    let bad = null;
    for (const [v, t] of iv) {
      if (t.f !== null && t.f < t.d) { bad = `${v.key}: finished ${t.f} before discovered ${t.d}`; break; }
      for (const [w, u] of iv) {
        if (t.d < u.d && t.f !== null && u.d < t.f && u.f !== null && t.f < u.f) { bad = `${v.key} (${t.d}/${t.f}) and ${w.key} (${u.d}/${u.f}) partly overlap`; break; }
      }
      if (bad) break;
    }
    items.push({ n: 2, ok: !bad, text: bad ? `times nest like brackets — ${bad}` : 'times nest: two intervals are nested or apart, never partly overlapping' });
    if (S.kindAttr) {
      let wrongK = null;
      for (const [eid, kd] of X.kinds) {
        const x = edgeById.get(eid);
        const ck = x && x.e.kind;
        if (typeof ck === 'string' && ck !== kd) { wrongK = `${x.from.key} → ${keyOf(m, x.e.to)}: the code says "${ck}", the call stack says ${kd}`; break; }
      }
      items.push({ n: 3, ok: !wrongK, text: wrongK ? `${S.kindAttr} matches the call stack — ${wrongK}` : `edge.${S.kindAttr} matches the call stack` });
    }
    out.rules = items;
    out.counters = { entered: X.enterCount, checked: X.checked, depth: live ? live.frames.length : 0, maxDepth: X.maxDepth, live: !!run };
    out.jumps = { disc: X.rs.disc, fin: X.rs.fin, kind: X.rs.kindStep };
    const kc = Object.fromEntries(KINDS.map((k) => [k, 0]));
    for (const kd of X.kinds.values()) kc[kd]++;
    out.kindCounts = kc;
    out.startKey = roots[0] ? keyOf(m, roots[0]) : null;
    out.fnName = X.rs.call.fn;
    out.forest = X.rs.call.forest;
  }

  out.caption = caption(F, rec, out, m);
  if (rec.error) out.banner = missingBanner(S, m, rec.error.key);
  else if (live && live.dups.length && i === F.lastStep) {
    const k = keyOf(m, live.dups[0]);
    out.banner = `The trace stopped at ${live.frames.length} nested calls: ${k} was entered again before it was marked visited, so the recursion never ends (Python would raise RecursionError: maximum recursion depth exceeded).`;
  }
  return out;
}

/* ---------- captions ---------- */

const cycleText = (m, frames, to) => {
  // The innermost copy: on a runaway stack the vertex is there many times.
  let k = frames.length - 1;
  while (k > 0 && frames[k].oid !== to) k--;
  return [...frames.slice(k).map((f) => keyOf(m, f.oid)), keyOf(m, to)].map(esc).join(' → ');
};

function summaryText(F, m, X) {
  const call = X.rs.call;
  const start = X.trees.length ? keyOf(m, X.trees[0][0]) : '?';
  const kc = Object.fromEntries(KINDS.map((k) => [k, 0]));
  const back = [];
  for (const [eid, kd] of X.kinds) {
    kc[kd]++;
    if (kd === 'back') {
      const v = m.verts.find((x) => x.edges.some((e) => e.id === eid));
      const e = v && v.edges.find((x) => x.id === eid);
      if (e) back.push(`${esc(v.key)} → ${esc(keyOf(m, e.to))}`);
    }
  }
  const head = call.forest && X.trees.length > 1
    ? `DFS forest done: ${plural(X.trees.length, 'tree')} — ${X.trees.map((t) => `[${t.map((o) => esc(keyOf(m, o))).join(', ')}]`).join(', ')} — cover all ${plural(X.entered.size, 'vertex')}.`
    : `DFS from ${b(start)} is done.`;
  let s = `${head} Entered ${plural(X.entered.size, 'vertex')}, checked ${plural(X.checked, 'edge')}: each vertex once, each of its edges once → <b>O(V + E)</b>. ${KINDS.map((k) => `${kc[k]} ${k}`).join(' · ')}.`;
  s += back.length ? ` Back edges mean a cycle: ${back.join(', ')}.` : ' No back edge → no cycle.';
  const never = m.verts.filter((v) => !X.entered.has(v.oid)).map((v) => v.key);
  if (never.length) s += ` Never reached from ${esc(start)}: ${never.map(esc).join(', ')}.`;
  if (F.weighted) s += ' DFS ignores weights.';
  return s;
}

function caption(F, rec, out, m) {
  const S = F.schema;
  if (rec.error) {
    const e = rec.error;
    return `<b>dfs(${esc(e.key)})</b>: ${esc(e.key)} is not in ${esc(S.graphName)}.${esc(S.vertsAttr)} → <b>${esc(e.exc || 'error')}</b>. The call stops before reset(), so the last run's colours stay.`;
  }
  const run = rec.run;
  if (run) {
    const rs = run.rs;
    const k = (o) => esc(keyOf(m, o));
    const T = run.top;
    const v = T && m.byOid.get(T.oid);
    const timeD = (o) => run.times.get(o)?.d ?? '?';
    const fnCall = (o) => `${esc(T ? T.fn : 'dfs_visit')}(${k(o)})`;
    switch (run.phase) {
      case 'reset': {
        const fresh = rec.lastRun && rec.lastRun.rs !== rs;
        const what = `reset() clears visited, discovered, finished and previous on every vertex${S.kindAttr ? `, and every edge's ${esc(S.kindAttr)}` : ''}`;
        if (rs.call.forest) return `${fresh ? 'new ' : ''}DFS forest: ${fresh ? 'forget the last run — ' : ''}${what}. Then a tree starts at every vertex not reached yet.`;
        return `${fresh ? 'new ' : ''}DFS from ${b(keyOf(m, rs.startOid))}: ${fresh ? 'forget the last run — ' : 'start clean — '}${what}.`;
      }
      case 'enter': {
        const n = v ? v.edges.length : 0;
        const edgesText = n ? `Its ${plural(n, 'edge')} in order: ${v.edges.map((e) => `${esc(v.key)} → ${k(e.to)}`).join(', ')}.` : 'It has no outgoing edges.';
        if (T.dup) {
          const p = run.frames[run.frames.length - 2];
          return `enter ${b(v.key)} <b>again</b> — ${esc(v.key)} is already on the call stack, but ${esc(v.key)}.${esc(S.visitedAttr || 'visited')} is still False (it is set too late), so ${p ? `${k(p.oid)} → ${esc(v.key)}` : 'the edge'} looked new. Each vertex must be entered once: this recursion never ends.`;
        }
        if (run.frames.length === 1) {
          const tree = rs.call.forest ? ` — tree ${run.trees.length} of the forest` : '';
          return `start at ${b(v.key)}${tree}: mark it visited, discovered = ${esc(timeD(T.oid))}. ${edgesText}`;
        }
        const note = run.deepNote ? ' <span class="tp-cap-muted">(DFS goes deep first: it follows each new edge all the way down before it tries the next one)</span>' : '';
        return `enter ${b(v.key)} (call depth ${run.frames.length}): mark it visited, discovered = ${esc(timeD(T.oid))}. ${edgesText}${note}`;
      }
      case 'check': {
        const w = T.win;
        const from = keyOf(m, w.from), to = keyOf(m, w.to);
        const head = `${esc(from)} → ${esc(to)}: `;
        const ft = run.times.get(w.from), tt = run.times.get(w.to);
        if (w.kind === 'tree') return `${head}${b(to)} not visited yet → <b>tree edge</b>. previous = ${esc(from)}, go deeper: ${fnCall(w.to)}.`;
        if (w.kind === 'back' && w.to === w.from) return `${head}a self-loop — ${b(from)} is the vertex being visited, still on the call stack → <b>back edge</b>: the smallest cycle.`;
        if (w.kind === 'back') return `${head}${b(to)} is still on the call stack (an ancestor of ${esc(from)}) → <b>back edge</b>: a cycle ${cycleText(m, run.frames, w.to)}.`;
        const tv = m.byOid.get(w.to);
        if (w.kind === 'forward') return `${head}${b(to)} is finished and was discovered after ${esc(from)} (${esc(tt?.d ?? '?')} &gt; ${esc(ft?.d ?? '?')}): it is below ${esc(from)} in the DFS tree${tv && tv.prev ? `, reached via ${k(tv.prev)}` : ''} → <b>forward edge</b>, skip.`;
        return `${head}${b(to)} is finished and was discovered before ${esc(from)} (${esc(tt?.d ?? '?')} &lt; ${esc(ft?.d ?? '?')}), in another branch → <b>cross edge</b>, skip.`;
      }
      case 'back': {
        const c = T.childDone;
        const n = v.edges.length;
        const next = T.done < n ? `next edge: ${esc(v.key)} → ${k(v.edges[T.done].to)}.` : `that was ${esc(v.key)}'s last edge.`;
        return `back in ${b(v.key)} from ${k(c)}: ${k(c)} finished at ${esc(run.times.get(c)?.f ?? '?')}. ${next}`;
      }
      case 'next':
        if (T.childDone) return `back in ${b(v.key)} from ${k(T.childDone)} (${k(T.childDone)} finished at ${esc(run.times.get(T.childDone)?.f ?? '?')}): ${T.done} of ${plural(v.edges.length, 'edge')} checked — next ${esc(v.key)} → ${k(v.edges[T.done].to)}.`;
        return `${b(v.key)}: ${T.done} of ${plural(v.edges.length, 'edge')} checked — next ${esc(v.key)} → ${k(v.edges[T.done].to)}.`;
      case 'finish': {
        const f = typeof v.fin === 'number' && S.finAttr ? v.fin : run.clock + 1;
        const p = run.frames[run.frames.length - 2];
        let back;
        if (p) {
          const pv = m.byOid.get(p.oid);
          const more = pv && p.done < pv.edges.length ? `${esc(pv.key)}'s next edge: ${esc(pv.key)} → ${k(pv.edges[p.done].to)}` : `${esc(pv ? pv.key : '?')} has no edges left`;
          back = `back to ${k(p.oid)} (${more})`;
        } else back = `back to ${esc(rs.call.fn)}(): ${rs.call.forest ? `tree ${run.trees.length} is done` : 'the search is over'}`;
        if (!v.edges.length) return `${b(v.key)} has no edges: a dead end → finished at ${esc(f)}, ${back}.`;
        return `${b(v.key)}: all ${plural(v.edges.length, 'edge')} done → finished at ${esc(f)}, ${back}.`;
      }
      case 'between': {
        const o = run.loopV;
        if (o && !run.entered.has(o)) return `${b(keyOf(m, o))} was not reached yet → start tree ${run.trees.length + 1} of the forest at ${k(o)}.`;
        const lt = run.trees[run.trees.length - 1];
        if (o && lt && lt[0] === o) return `tree ${run.trees.length} is done: [${lt.map(k).join(', ')}]. Keep looking for a vertex not reached yet.`;
        if (o) {
          const t = run.trees.findIndex((tr) => tr.includes(o));
          return `${b(keyOf(m, o))} is already in tree ${t + 1} — skip it.`;
        }
        return 'look for a vertex not reached yet.';
      }
      case 'done':
        return summaryText(F, m, run);
      default:
        return '';
    }
  }
  if (rec.path) {
    const p = rec.path;
    const walk = p.walk && m.byOid.get(p.walk);
    if (p.done && (p.ret === 'None' || p.ret === null) && !p.path.length) return `${b(p.target)} was never reached by the last DFS, so there is no path — path_to returns None.`;
    if (walk && walk.visited === false && !p.path.length) return `path to ${b(p.target)}: ${esc(walk.key)} was never reached (visited is False), so there is no path.`;
    if (p.event === 'reverse' || (p.done && p.path.length > 1)) {
      if (!p.done) return `reverse: the walk went ${esc(p.target)} → start, so flip it to read start → ${esc(p.target)}: ${p.path.map(esc).join(' → ')}.`;
      const sr = out.path && out.path.shortest;
      const dfsLen = p.path.length - 1;
      const tail = sr
        ? ` The shortest has ${plural(sr.length - 1, 'edge')} (${sr.map((o) => esc(keyOf(m, o))).join(' → ')}): DFS does not find shortest paths — that is BFS.`
        : ' Here it is also a shortest path, but DFS does not promise that — BFS does.';
      return `DFS path to ${b(p.target)}: ${p.path.map(esc).join(' → ')} (${plural(dfsLen, 'edge')}), the way the DFS tree went.${tail}`;
    }
    if (p.path.length) {
      const lastK = p.path[p.path.length - 1];
      const v = m.verts.find((x) => x.key === lastK);
      const nxt = v && v.prev ? keyOf(m, v.prev) : null;
      return `walk back from ${b(p.target)} along previous: path = [${p.path.map(esc).join(', ')}]. ${nxt ? `${esc(lastK)}.previous is ${b(nxt)}.` : `${esc(lastK)}.previous is None — that is the start, stop.`}`;
    }
    return `path to ${b(p.target)}: follow previous links back from it to the start.`;
  }
  if (F.noDfs) return 'Call dfs() to see the traversal.';
  const bc = buildCaption(rec.build);
  if (bc) return bc;
  if (rec.lastRun) return `last run: ${summaryText(F, m, rec.lastRun)}`;
  return `graph: ${plural(m.verts.length, 'vertex')}, ${plural(m.verts.reduce((s, v) => s + v.edges.length, 0), 'edge')}.`;
}
