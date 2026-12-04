/* ═══════════════ BFS facts (2026-12-04 BFS design) ═══════════════
   Pure, no DOM: reads runner.py steps and gives one view model per step for
   panels/graphs/bfs.js.

   The graph is found by SHAPE (Q5): an object whose dict (or list) attribute
   holds vertex objects of one class, each with a list of edge objects that
   point back at a vertex (Edge.v) — or of vertex objects directly. Names only
   break ties and find the BFS fields (visited / distance / previous). Every
   object the tracer saw is kept in a `world` (oid → latest node), so a
   vertex keeps its state on steps where the graph itself is out of scope.

   A BFS run is one call of a function that owns a list of vertices named
   like a queue. Inside a run, the queue's growth is an enqueue, `front`
   moving (or the list losing its head, for pop(0)) is a serve, and a new
   `edge` / `neighbour` local is an edge check; whether the check discovered
   its target is read from the steps that follow it, so every check has an
   outcome and a reason (Q4). path_to-like calls (a local list named path)
   are walked back along `previous` (Q10). */

import {
  CUR_NAMES, NB_NAMES, PATH_NAMES, WALK_NAMES, ORDER_NAMES,
  esc, b, plural, keyText, merge, refOid, findSchema, modelOf, rootsOf, top, argOf,
  TEXT_ONLY_OVER, buildNoteOf, buildCaption, trackPath, missingBanner,
} from './graphModel.js';

export const NEEDS = 'No graph found — needs a class whose dict of vertices holds Vertex objects, each with a list of edges (Edge objects with a target vertex).';

const QUEUE_NAMES = ['queue', 'q', 'frontier', 'to_visit', 'que'];
const FRONT_NAMES = ['front', 'head', 'qi', 'q_front', 'first'];

/* ---------- runs: BFS calls, path walks ---------- */

function findCalls(steps, world0, S) {
  // Pass over the trace: which functions own a queue of vertices / a path list.
  const world = world0;
  const bfsFns = new Set(), pathFns = new Set();
  const queueName = new Map(), frontName = new Map(), pathName = new Map(), orderName = new Map();
  for (const st of steps) {
    merge(world, st);
    const t = top(st);
    if (!t || t.id === 0) continue;
    const roots = rootsOf(st);
    for (const n of QUEUE_NAMES) {
      const l = world.get(refOid(roots[n]) || '');
      if (l && l.t === 'list' && l.items.length && l.items.every((x) => world.get(refOid(x) || '')?.cls === S.vCls)) {
        bfsFns.add(t.fn); if (!queueName.has(t.fn)) queueName.set(t.fn, n);
      }
    }
    if (bfsFns.has(t.fn)) {
      const fn = FRONT_NAMES.find((n) => Number.isInteger(st.locals[n]));
      if (fn && !frontName.has(t.fn)) frontName.set(t.fn, fn);
      const on = ORDER_NAMES.find((n) => Array.isArray(st.locals[n]));
      if (on && !orderName.has(t.fn)) orderName.set(t.fn, on);
    } else {
      const pn = PATH_NAMES.find((n) => Array.isArray(st.locals[n]));
      if (pn) { pathFns.add(t.fn); if (!pathName.has(t.fn)) pathName.set(t.fn, pn); }
    }
  }
  // Calls: frame id → { fn, kind, first, last, arg, exc, ret }.
  const calls = new Map();
  steps.forEach((st, i) => {
    for (const f of st.stack) {
      const kind = bfsFns.has(f.fn) ? 'bfs' : pathFns.has(f.fn) ? 'path' : null;
      if (!kind || f.id === 0) continue;
      let c = calls.get(f.id);
      if (!c) { c = { id: f.id, fn: f.fn, kind, first: i, last: i, arg: argOf(f), exc: null, ret: undefined }; calls.set(f.id, c); }
      c.last = i;
    }
    for (const e of st.exc || []) if (calls.has(e.id)) { const c = calls.get(e.id); c.exc = e.exc; c.end = i; }
    for (const r of st.ret || []) if (calls.has(r.id)) { const c = calls.get(r.id); c.ret = r.value; c.end = i; }
  });
  for (const c of calls.values()) {
    if (c.end === undefined) c.end = c.last;
    c.queueName = queueName.get(c.fn); c.frontName = frontName.get(c.fn); c.pathName = pathName.get(c.fn); c.orderName = orderName.get(c.fn);
  }
  return [...calls.values()].sort((a, b2) => a.first - b2.first);
}

/* ---------- layout: columns by distance from the first BFS start (Q2) ---------- */

function bfsLevels(model, startOid) {
  const dist = new Map([[startOid, 0]]);
  const order = [startOid];
  for (let k = 0; k < order.length; k++) {
    const v = model.byOid.get(order[k]);
    for (const e of (v && v.edges) || []) if (!dist.has(e.to) && model.byOid.has(e.to)) { dist.set(e.to, dist.get(order[k]) + 1); order.push(e.to); }
  }
  return { dist, order };
}

function layoutOf(model, startOid) {
  const cols = [];
  const pos = new Map();
  let maxD = -1;
  if (startOid && model.byOid.has(startOid)) {
    const { dist, order } = bfsLevels(model, startOid);
    for (const o of order) {
      const d = dist.get(o);
      maxD = Math.max(maxD, d);
      (cols[d] || (cols[d] = [])).push(o);
    }
  }
  const rest = model.verts.map((v) => v.oid).filter((o) => !cols.some((c) => c && c.includes(o)));
  for (const [c, list] of cols.entries()) for (const [r, o] of (list || []).entries()) pos.set(o, { col: c, row: r });
  for (const [r, o] of rest.entries()) pos.set(o, { col: maxD + 1, row: r, unreached: true });
  return { pos, levels: maxD + 1, hasRest: rest.length > 0, rows: Math.max(1, ...cols.map((c) => (c ? c.length : 0)), rest.length) };
}

/* ---------- analyse ---------- */

export function analyse(steps) {
  const F = { steps, schema: null, first: -1, recs: [], calls: [] };
  if (!steps || !steps.length) return F;
  const finalWorld = new Map();
  for (const st of steps) merge(finalWorld, st);
  const S = findSchema(finalWorld);
  if (!S) return F;
  F.schema = S;
  F.calls = findCalls(steps, new Map(), S);
  // The graph's own variable name, for captions ("g.vertices").
  for (const st of steps) {
    const r = Object.entries(rootsOf(st)).find(([k, v]) => k !== 'self' && refOid(v) === S.graphOid);
    if (r) { S.graphName = r[0]; break; }
  }
  S.graphName = S.graphName || 'self';

  const finalModel = modelOf(finalWorld, S);
  const firstRun = F.calls.find((c) => c.kind === 'bfs' && !c.exc);
  const startOfRun = (c) => (c && finalModel ? (finalModel.verts.find((v) => v.key === keyText(c.arg)) || {}).oid : undefined);
  F.layoutStart = startOfRun(firstRun) || (finalModel && finalModel.verts[0] ? finalModel.verts[0].oid : null);
  F.layout = finalModel ? layoutOf(finalModel, F.layoutStart) : null;
  F.noBfs = !F.calls.some((c) => c.kind === 'bfs');
  F.weighted = !!S.weightAttr;
  F.textOnly = !!finalModel && finalModel.verts.length > TEXT_ONLY_OVER;

  const world = new Map();
  let prevModel = null;
  let rs = null;            // state of the BFS run in progress
  let lastRun = null;       // the last run that finished without an error
  let ps = null;            // state of the path walk in progress
  let buildNote = null;
  let errorShown = null;    // a failed run's banner, kept until something else happens

  steps.forEach((st, i) => {
    merge(world, st);
    const model = modelOf(world, S);
    if (model && F.first < 0) F.first = i;
    const ids = new Set(st.stack.map((f) => f.id));
    const call = F.calls.filter((c) => ids.has(c.id)).pop() || F.calls.find((c) => c.end === i && c.kind === 'bfs' && c.exc);
    const roots = rootsOf(st);
    const t = top(st);
    // Leaving a finished run: it becomes the last run (colours, summary, rules).
    if (rs && rs.call !== (call && call.kind === 'bfs' ? call : null) && !rs.call.exc) lastRun = { rs, call: rs.call };
    if (call) buildNote = null;
    const rec = { model, call: null, run: null, path: null, build: null, error: null, lastRun };

    if (call && call.kind === 'bfs') {
      if (!rs || rs.call !== call) {
        rs = { call, q: [], front: 0, served: [], cur: null, enq: new Map(), dist: new Map(), checked: 0, peak: 0,
          win: null, lastKey: null, disc: new Map(), serve: new Map(), check: new Map(), dups: [], order: null,
          startOid: model ? (model.verts.find((v) => v.key === keyText(call.arg)) || {}).oid : undefined, began: i };
        ps = null;
      }
      const inner = t && t.id === call.id;
      // Queue and front (only trusted while the BFS frame itself runs).
      const lastQ = rs.q;
      if (inner) {
        const l = world.get(refOid(roots[call.queueName]) || '');
        if (l && l.t === 'list') rs.q = l.items.map(refOid).filter(Boolean);
        if (call.frontName && Number.isInteger(st.locals[call.frontName])) rs.front = st.locals[call.frontName];
        if (call.orderName && Array.isArray(st.locals[call.orderName])) rs.order = st.locals[call.orderName].map(keyText);
      }
      let added = [], served = [];
      if (call.frontName) {
        const same = lastQ.every((o, k) => rs.q[k] === o);
        added = same ? rs.q.slice(lastQ.length) : rs.q.filter((o) => !lastQ.includes(o));
        const was = rs.served.length;
        rs.served = rs.q.slice(0, rs.front);
        served = rs.served.slice(was);
      } else {
        // pop(0) style: the head left the list.
        let r = 0;
        while (r < lastQ.length && !lastQ.slice(r).every((o, k) => rs.q[k] === o)) r++;
        served = lastQ.slice(0, r);
        added = rs.q.slice(lastQ.length - r);
        rs.served = rs.served.concat(served);
      }
      const waiting = call.frontName ? rs.q.slice(rs.front) : rs.q;
      if (served.length) { rs.cur = served[served.length - 1]; rs.win = null; rs.lastKey = null; for (const o of served) if (!rs.serve.has(o)) rs.serve.set(o, i); }
      if (inner) {
        const c = CUR_NAMES.map((n) => refOid(roots[n])).find((o) => o && model && model.byOid.has(o) && rs.served.includes(o));
        if (c) rs.cur = c;
      }
      for (const o of added) {
        rs.enq.set(o, (rs.enq.get(o) || 0) + 1);
        if (rs.enq.get(o) > 1 && !rs.dups.includes(o)) rs.dups = rs.dups.concat([o]);
        if (!rs.dist.has(o)) { rs.dist = new Map(rs.dist); rs.dist.set(o, rs.cur && rs.dist.has(rs.cur) ? rs.dist.get(rs.cur) + 1 : 0); }
        if (!rs.disc.has(o)) rs.disc.set(o, i);
        if (rs.win && rs.win.to === o) rs.win.outcome = 'discover';
      }
      // Visited flags flipping inside a check: that check discovered its target.
      if (model && prevModel && rs.win) {
        const v = model.byOid.get(rs.win.to), pv = prevModel.byOid.get(rs.win.to);
        if (v && pv && v.visited && !pv.visited) { rs.win.outcome = 'discover'; if (!rs.disc.has(v.oid)) rs.disc.set(v.oid, i); }
      }
      // Back at (or above) the line the check began on — the for / while
      // header — the check is over.
      if (rs.win && inner && st.line < rs.win.line) rs.win = null;
      // A new edge / neighbour local: an edge check starts.
      if (inner && model && rs.cur) {
        const eRoot = Object.values(roots).map(refOid).find((o) => o && world.get(o)?.cls === S.eCls && S.eCls);
        let to = null, eid = null;
        if (eRoot) {
          eid = `e${eRoot}`;
          // Only an edge of the vertex being served: a leftover `edge` from
          // the last vertex is not a new check.
          const ed = (model.byOid.get(rs.cur)?.edges || []).find((e) => e.id === eid);
          if (ed) to = ed.to; else eid = null;
        } else {
          const outs = new Set((model.byOid.get(rs.cur)?.edges || []).map((e) => e.to));
          to = NB_NAMES.map((n) => refOid(roots[n])).find((o) => o && outs.has(o));
          if (to) {
            const es = model.byOid.get(rs.cur).edges;
            const done = rs.curChecked && rs.curChecked.cur === rs.cur ? rs.curChecked.n : 0;
            const k = es.findIndex((e, idx) => idx >= done && e.to === to);
            eid = k >= 0 ? es[k].id : `${rs.cur}>${to}`;
          }
        }
        const key = eid && `${rs.cur}|${eid}`;
        if (key && key !== rs.lastKey) {
          const tv = model.byOid.get(to);
          const reason = to === rs.cur ? 'self' : rs.served.includes(to) ? 'served' : waiting.includes(to) ? 'queued' : tv && tv.visited ? 'visited' : null;
          rs.win = { eid, from: rs.cur, to, start: i, line: st.line, outcome: null, reason, firstNote: false };
          rs.lastKey = key;
          rs.checked++;
          if (!rs.check.has(eid)) rs.check.set(eid, i);
          const es = model.byOid.get(rs.cur).edges;
          const k = es.findIndex((e) => e.id === eid);
          rs.curChecked = { cur: rs.cur, n: k + 1 };
        }
      }
      rs.peak = Math.max(rs.peak, waiting.length);
      let phase;
      if (call.exc && !rs.q.length) phase = 'error';
      else if (!rs.q.length) phase = 'reset';
      else if (!rs.served.length) phase = 'start';
      else if (rs.win) phase = 'check';
      else if (!waiting.length && curDone(rs, model)) phase = 'done';
      else phase = 'serve';
      rec.run = {
        phase, q: rs.q, front: call.frontName ? rs.front : null, served: rs.served, waiting, cur: rs.cur, win: rs.win,
        checked: rs.checked, peak: rs.peak, dist: rs.dist, dups: rs.dups, order: rs.order, startOid: rs.startOid, rs,
      };
      rec.call = call;
      if (phase === 'error') errorShown = { key: keyText(call.arg), exc: call.exc, until: null };
      if (phase !== 'error') errorShown = null;
    } else if (call && call.kind === 'path') {
      if (!ps || ps.call !== call) ps = { call, path: [], walk: null, event: null };
      rec.path = trackPath(ps, st, model, i);
      rec.call = call;
      errorShown = null;
    } else {
      rs = null;
      ps = null;
      // Graph building: what changed since the last step (Q1).
      buildNote = buildNoteOf(prevModel, model) || buildNote;
      rec.build = buildNote;
    }
    if (errorShown && !(call && call.kind === 'bfs' && !call.exc)) rec.error = errorShown;
    rec.lastRun = lastRun;
    // Cells that changed this step (vertex table highlight, Q3).
    rec.changed = new Map();
    if (model && prevModel) {
      for (const v of model.verts) {
        const p = prevModel.byOid.get(v.oid);
        if (!p) { rec.changed.set(v.oid, new Set(['row'])); continue; }
        const ch = new Set();
        if (p.visited !== v.visited) ch.add('visited');
        if (p.distance !== v.distance) ch.add('distance');
        if (p.prev !== v.prev) ch.add('previous');
        if (p.edges.length !== v.edges.length) ch.add('edges');
        if (ch.size) rec.changed.set(v.oid, ch);
      }
    }
    F.recs.push(rec);
    prevModel = model;
  });
  // The first discovering check of the program run carries the edge-order note (Q13).
  for (const rec of F.recs) {
    const w = rec.run && rec.run.win;
    if (w && w.outcome === 'discover') { w.firstNote = true; break; }
  }
  return F;
}
// Every edge of the vertex being served has been checked.
function curDone(rs, model) {
  const n = (model && model.byOid.get(rs.cur)?.edges.length) || 0;
  return !n || (rs.curChecked && rs.curChecked.cur === rs.cur && rs.curChecked.n >= n);
}

export const graphFound = (F) => !!F.schema && F.first >= 0;

/* ---------- one view model per step ---------- */

const keyOf = (model, oid) => (model && model.byOid.get(oid) ? model.byOid.get(oid).key : '?');
const listKeys = (model, oids) => oids.map((o) => keyOf(model, o));

export function frameAt(F, i) {
  const rec = F.recs[i];
  if (!rec || !rec.model) return null;
  const S = F.schema;
  const m = rec.model;
  const run = rec.run;
  const last = rec.lastRun;
  const out = {
    model: m, layout: F.layout, layoutStart: F.layoutStart, layoutStartKey: keyOf(m, F.layoutStart), textOnly: F.textOnly,
    states: new Map(), edgeMarks: new Map(), badges: new Map(), startOid: null, dimCols: false,
    queue: null, order: null, table: [], caption: '', rules: null, counters: null, summary: null, banner: null,
    path: null, weighted: F.weighted, noBfs: F.noBfs, jumps: null, graphName: S.graphName, schema: S,
  };
  const ownDist = S.distAttr !== null;
  const distOf = (v, distMap) => (ownDist && v.distance !== null && v.distance !== undefined ? v.distance : distMap && distMap.has(v.oid) ? distMap.get(v.oid) : null);

  // Vertex states.
  for (const v of m.verts) {
    let s = 'plain';
    if (run && run.phase !== 'error') {
      if (v.oid === run.cur && run.phase !== 'done') s = 'current';
      else if (run.served.includes(v.oid)) s = 'served';
      else if (run.waiting.includes(v.oid)) s = 'queued';
      else if (v.visited) s = 'seen';
    } else if (v.visited) s = 'served';
    out.states.set(v.oid, s);
  }
  // Discovery (tree) edges come from `previous` itself: they vanish as reset() clears it.
  for (const v of m.verts) {
    const p = v.prev && m.byOid.get(v.prev);
    const e = p && p.edges.find((x) => x.to === v.oid);
    if (e) out.edgeMarks.set(e.id, 'tree');
  }
  const runState = run && run.phase !== 'error' ? run : null;
  const distMap = runState ? runState.dist : last ? last.rs.dist : null;
  for (const v of m.verts) {
    const d = distOf(v, distMap);
    if (d !== null && d !== undefined) out.badges.set(v.oid, d);
  }
  out.startOid = runState ? runState.startOid : rec.path ? null : last ? last.rs.startOid : null;
  if (rec.path && last) out.startOid = last.rs.startOid;
  out.dimCols = !!out.startOid && out.startOid !== F.layoutStart;

  // Queue strip (Q14) and visit order.
  if (runState) {
    out.queue = {
      name: runState.rs.call.queueName,
      items: runState.q.map((o, k) => ({ key: keyOf(m, o), dist: distOf(m.byOid.get(o) || {}, runState.dist), served: runState.front !== null ? k < runState.front : false, dup: runState.dups.includes(o) })),
      servedPop: runState.front === null ? listKeys(m, runState.served) : null,
      front: runState.front, frontName: runState.rs.call.frontName,
    };
    out.order = { name: runState.rs.call.orderName || 'served', items: runState.order || listKeys(m, runState.served) };
  } else if (last) {
    out.order = { name: last.call.orderName || 'served', items: last.rs.order || listKeys(m, last.rs.served), past: true };
  }

  // Edge being checked (Q4).
  const win = runState && runState.win;
  if (win) {
    const decided = win.outcome === 'discover';
    if (!decided || out.edgeMarks.get(win.eid) !== 'tree') out.edgeMarks.set(win.eid, decided ? 'check' : 'skip');
  }
  if (rec.path) {
    const ks = rec.path.path;
    const oids = ks.map((k) => (m.verts.find((v) => v.key === k) || {}).oid).filter(Boolean);
    out.path = { oids, reversed: rec.path.event === 'reverse', walk: rec.path.walk };
    for (let k = 0; k + 1 < oids.length; k++) {
      const [a, c] = rec.path.event === 'reverse' ? [oids[k], oids[k + 1]] : [oids[k + 1], oids[k]];
      const e = m.byOid.get(a)?.edges.find((x) => x.to === c);
      if (e) out.edgeMarks.set(e.id, 'path');
    }
  }

  // Vertex table (Q3, Q13).
  for (const v of m.verts) {
    out.table.push({
      oid: v.oid, key: v.key, edges: v.edges.map((e) => ({ id: e.id, key: keyOf(m, e.to), w: e.w, checking: win && win.eid === e.id })),
      visited: v.visited, distance: v.distance, previous: v.prev ? keyOf(m, v.prev) : null, changed: rec.changed.get(v.oid) || null,
      state: out.states.get(v.oid),
    });
  }

  // Rules (Q6) and counters (Q8): the run in progress, else the last run.
  const R = runState || (last && { ...last.rs, waiting: [], dups: last.rs.dups, dist: last.rs.dist, checked: last.rs.checked, peak: last.rs.peak, served: last.rs.served });
  if (R) {
    const dupKey = R.dups.length ? keyOf(m, R.dups[0]) : null;
    const wd = (R.waiting || []).map((o) => R.dist.get(o)).filter((d) => d !== undefined);
    let r2 = null;
    for (let k = 1; k < wd.length; k++) if (wd[k] < wd[k - 1]) r2 = `${listKeys(m, R.waiting)[k]} (distance ${wd[k]}) is behind distance ${wd[k - 1]}`;
    if (!r2 && wd.length && Math.max(...wd) - Math.min(...wd) > 1) r2 = `distances ${Math.min(...wd)} and ${Math.max(...wd)} are in the queue together`;
    const items = [
      { n: 1, ok: !dupKey, text: dupKey ? `each vertex enters the queue once — ${dupKey} is in it twice` : 'each vertex enters the queue at most once' },
      { n: 2, ok: !r2, text: r2 ? `queue distances never drop, differ by ≤ 1 — ${r2}` : 'queue distances never drop and differ by at most 1' },
    ];
    if (S.distAttr && S.prevAttr) {
      const bad = m.verts.find((v) => {
        const p = v.prev && m.byOid.get(v.prev);
        return p && typeof v.distance === 'number' && typeof p.distance === 'number' && v.distance !== p.distance + 1;
      });
      items.push({ n: 3, ok: !bad, text: bad ? `distance = previous.distance + 1 — ${bad.key}: ${bad.distance} ≠ ${m.byOid.get(bad.prev).distance} + 1` : 'distance = previous.distance + 1' });
    }
    out.rules = items;
    out.counters = { served: R.served.length, checked: R.checked, qNow: runState ? runState.waiting.length : 0, qPeak: R.peak, live: !!runState };
    const rsRef = runState ? runState.rs : last.rs;
    out.jumps = { disc: rsRef.disc, serve: rsRef.serve, check: rsRef.check };
  }

  // Captions.
  out.caption = caption(F, rec, out, m);
  if (rec.error) out.banner = missingBanner(S, m, rec.error.key);
  return out;
}

function summaryText(F, m, rs, call) {
  const reached = new Set(rs.served);
  const never = m.verts.filter((v) => !reached.has(v.oid)).map((v) => v.key);
  const start = keyOf(m, rs.startOid);
  let s = `queue empty → BFS from ${b(start)} is done. Served ${plural(rs.served.length, 'vertex')}, checked ${plural(rs.checked, 'edge')}: each reachable vertex once, each of its edges once → <b>O(V + E)</b>.`;
  if (never.length) s += ` Never reached from ${esc(start)}: ${never.map(esc).join(', ')} — the cost covers only what is reachable.`;
  if (F.weighted) s += ' BFS counts edges, not weights — for weighted shortest paths see Dijkstra.';
  return s;
}

function caption(F, rec, out, m) {
  const S = F.schema;
  const run = rec.run;
  if (rec.error) {
    const e = rec.error;
    return `<b>bfs(${esc(e.key)})</b>: ${esc(e.key)} is not in ${esc(S.graphName)}.${esc(S.vertsAttr)} → <b>${esc(e.exc || 'error')}</b>. The call stops before reset(), so the last run's colours stay.`;
  }
  if (run) {
    const rs = run.rs;
    const start = keyOf(m, rs.startOid);
    const k = (o) => esc(keyOf(m, o));
    const fresh = rec.lastRun && rec.lastRun.rs !== rs;
    switch (run.phase) {
      case 'reset':
        return `${fresh ? 'new ' : ''}BFS from ${b(start)}: ${fresh ? 'forget the last run — ' : 'start clean — '}reset() clears visited, distance and previous on every vertex.`;
      case 'start':
        return `start at ${b(start)}: mark it visited, distance 0, and put it in the queue. The queue decides the visiting order: first in, first out.`;
      case 'serve': {
        const v = m.byOid.get(run.cur);
        const d = v ? out.badges.get(v.oid) : null;
        const fr = run.front !== null ? ` (${esc(rs.call.frontName)} ${run.front - 1} → ${run.front})` : '';
        if (!v) return 'serve the next vertex from the front of the queue.';
        const done = rs.curChecked && rs.curChecked.cur === v.oid ? rs.curChecked.n : 0;
        if (done && done < v.edges.length) return `${b(v.key)}: ${done} of ${plural(v.edges.length, 'edge')} checked — next ${esc(v.key)} → ${k(v.edges[done].to)}.`;
        if (done) return `${b(v.key)}: all ${plural(v.edges.length, 'edge')} checked — back to the queue for the next vertex.`;
        if (!v.edges.length) return `serve ${b(v.key)} from the front of the queue${fr}: distance ${esc(d ?? '?')}. It has no outgoing edges, so nothing to check.`;
        return `serve ${b(v.key)} from the front of the queue${fr}: distance ${esc(d ?? '?')}. Check its ${plural(v.edges.length, 'edge')} in order: ${v.edges.map((e) => `${esc(v.key)} → ${k(e.to)}`).join(', ')}.`;
      }
      case 'check': {
        const w = run.win;
        const from = keyOf(m, w.from), to = keyOf(m, w.to);
        const head = `${esc(from)} → ${esc(to)}: `;
        if (w.outcome === 'discover') {
          const d = run.dist.get(w.from);
          const note = w.firstNote ? ' <span class="tp-cap-muted">(edges are checked in the order they were added, so add_edge order decides BFS order between ties)</span>' : '';
          return `${head}${b(to)} not visited yet → mark visited, distance ${esc(d ?? '?')} + 1 = ${esc((d ?? 0) + 1)}, previous = ${esc(from)}, enqueue.${note}`;
        }
        const tv = m.byOid.get(w.to);
        const via = tv && tv.prev ? ` (found via ${k(tv.prev)})` : '';
        if (w.reason === 'self') return `${head}a self-loop — ${b(from)} is its own neighbour and already visited, skip.`;
        if (w.reason === 'queued') return `${head}${b(to)} is already in the queue${via}, skip. Marking on enqueue keeps it from entering twice.`;
        if (w.reason === 'served') return `${head}${b(to)} was already served${tv && out.badges.has(tv.oid) ? ` (distance ${esc(out.badges.get(tv.oid))})` : ''}, skip — BFS never goes back to a vertex.`;
        if (w.reason === 'visited') return `${head}${b(to)} is already visited, skip.`;
        return `${head}not taken.`;
      }
      case 'done':
        return summaryText(F, m, rs, rs.call);
      default:
        return '';
    }
  }
  if (rec.path) {
    const p = rec.path;
    const walk = p.walk && m.byOid.get(p.walk);
    if (p.done && (p.ret === 'None' || p.ret === null) && !p.path.length) return `${b(p.target)} was never discovered by the last BFS, so there is no path — path_to returns None.`;
    if (walk && walk.visited === false && !p.path.length) return `path to ${b(p.target)}: ${esc(walk.key)} was never discovered (visited is False), so there is no path.`;
    if (p.event === 'reverse' || (p.done && p.path.length > 1)) {
      return p.done
        ? `shortest path to ${b(p.target)}: ${p.path.map(esc).join(' → ')} — ${plural(p.path.length - 1, 'edge')}, the fewest possible.`
        : `reverse: the walk went ${esc(p.target)} → start, so flip it to read start → ${esc(p.target)}: ${p.path.map(esc).join(' → ')}.`;
    }
    if (p.path.length) {
      const lastK = p.path[p.path.length - 1];
      const v = m.verts.find((x) => x.key === lastK);
      const nxt = v && v.prev ? keyOf(m, v.prev) : null;
      return `walk back from ${b(p.target)} along previous: path = [${p.path.map(esc).join(', ')}]. ${nxt ? `${esc(lastK)}.previous is ${b(nxt)}.` : `${esc(lastK)}.previous is None — that is the start, stop.`}`;
    }
    return `path to ${b(p.target)}: follow previous links back from it to the start.`;
  }
  if (F.noBfs) return 'Call bfs() to see the traversal.';
  const bc = buildCaption(rec.build);
  if (bc) return bc;
  if (rec.lastRun) return summaryText(F, m, rec.lastRun.rs, rec.lastRun.call).replace('queue empty → ', 'last run: ');
  return `graph: ${plural(m.verts.length, 'vertex')}, ${plural(m.verts.reduce((s, v) => s + v.edges.length, 0), 'edge')}.`;
}
