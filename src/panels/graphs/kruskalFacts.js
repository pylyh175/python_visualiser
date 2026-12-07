/* ═══════════════ Kruskal facts (2026-12-07 Kruskal design) ═══════════════
   Pure, no DOM: reads runner.py steps and gives one view model per step for
   panels/graphs/kruskal.js.

   Kruskal's graph is an edge list, so it is found here by shape: an object
   whose list attribute holds edge objects with two ends and a weight. The
   union-find is an object with a `parent` dict (or list), `rank` optional. A
   run is one call of a function that owns a union-find.

   A new edge local starts a check. The edge counts as taken when the code's
   union-find joins its ends, or the code's result list grows. The pane keeps
   its own count of which vertices the taken edges connect, and that is what
   the colours and the rules are judged by, not the code's union-find. */

import {
  esc, b, plural, keyText, merge, refOid, rootsOf, top,
  TEXT_ONLY_OVER, VERTS_NAMES, WEIGHT_NAMES, missingBanner,
} from './graphModel.js';
import { attrsOf, isRef } from '../kits/traceKit.js';
import { layout, leaving, verify } from './primFacts.js';

export const NEEDS = 'No edge list found — needs a class whose list of edges holds Edge objects with two ends (u, v) and a weight, and a union-find class with a parent dict.';
export const COLORS = 5;   // tree colours; CSS classes kr-c0 … kr-c4

const ENDS = [['u', 'v'], ['a', 'b'], ['src', 'dst'], ['src', 'dest'], ['source', 'target'], ['start', 'end']];
const PARENT_NAMES = ['parent', 'parents', 'link', 'links'];
const RANK_NAMES = ['rank', 'ranks', 'height'];
const isScalar = (x) => typeof x === 'string' || typeof x === 'number';
const num = (x) => String(x).replace('-', '−');
const oidOf = (k) => `v${keyText(k)}`;
const keyOf = (m, o) => m.byOid.get(o)?.key ?? '?';
const keyIn = (o) => o.slice(1);

/* ---------- the graph and the union-find, by shape ---------- */

function findGraph(world) {
  let best = null;
  for (const [oid, node] of world) {
    if (!node || node.t !== 'inst') continue;
    const attrs = attrsOf(node);
    for (const [attr, val] of attrs) {
      const l = world.get(refOid(val) || '');
      if (!l || l.t !== 'list' || l.items.length <= (best ? best.n : 0)) continue;
      const es = l.items.filter(isRef).map((r) => world.get(String(r.ref)));
      if (!es.length || !es.every((e) => e && e.t === 'inst' && e.cls === es[0].cls)) continue;
      const ea = attrsOf(es[0]);
      const ends = ENDS.find(([u, v]) => isScalar(ea.get(u)) && isScalar(ea.get(v)));
      const weightAttr = WEIGHT_NAMES.find((n) => typeof ea.get(n) === 'number');
      if (!ends || !weightAttr) continue;
      const vertsAttr = VERTS_NAMES.find((n) => {
        const c = n !== attr && world.get(refOid(attrs.get(n)) || '');
        return c && (c.t === 'dict' || (c.t === 'list' && c.items.every(isScalar)));
      });
      best = { n: l.items.length, graphOid: oid, graphCls: node.cls, edgesAttr: attr, eCls: es[0].cls, ends, weightAttr, vertsAttr };
    }
  }
  return best;
}

function findUnionFind(world, S) {
  for (const node of world.values()) {
    if (!node || node.t !== 'inst' || node.cls === S.graphCls || node.cls === S.eCls) continue;
    const a = attrsOf(node);
    const table = (n) => { const c = world.get(refOid(a.get(n)) || ''); return !!c && (c.t === 'dict' || c.t === 'list'); };
    const parentAttr = PARENT_NAMES.find(table);
    if (parentAttr) return { cls: node.cls, parentAttr, rankAttr: RANK_NAMES.find(table) || null };
  }
  return null;
}

// Vertices (oid = v + key) with both halves of every edge; `twin` names the
// second half, which is not drawn.
function modelOf(world, S) {
  const g = world.get(S.graphOid);
  if (!g) return null;
  const a = attrsOf(g);
  const itemsOf = (n) => world.get(refOid(a.get(n)) || '')?.items || [];
  const verts = [], byOid = new Map(), edges = [], edgeById = new Map(), twin = new Map();
  const add = (k) => {
    const oid = oidOf(k);
    if (!byOid.has(oid)) { const v = { oid, key: keyText(k), edges: [] }; byOid.set(oid, v); verts.push(v); }
    return byOid.get(oid);
  };
  if (S.vertsAttr) for (const it of itemsOf(S.vertsAttr)) { const k = Array.isArray(it) ? it[0] : it; if (isScalar(k)) add(k); }
  for (const r of itemsOf(S.edgesAttr)) {
    const node = world.get(refOid(r) || '');
    if (!node || node.t !== 'inst') continue;
    const ea = attrsOf(node);
    const [ku, kv] = S.ends.map((n) => ea.get(n));
    const w = ea.get(S.weightAttr);
    if (!isScalar(ku) || !isScalar(kv) || typeof w !== 'number') continue;
    const u = add(ku), v = add(kv), id = `e${refOid(r)}`;
    const e = { id, u: u.oid, v: v.oid, w };
    edges.push(e);
    edgeById.set(id, e);
    u.edges.push({ id, to: v.oid, w });
    if (u !== v) { v.edges.push({ id: `${id}~`, to: u.oid, w }); twin.set(`${id}~`, id); }
  }
  return { verts, byOid, edges, edgeById, twin };
}

// The same graph with only these edges.
function only(m, ids) {
  const verts = m.verts.map((v) => ({ ...v, edges: v.edges.filter((e) => ids.has(m.twin.get(e.id) || e.id)) }));
  return { ...m, verts, byOid: new Map(verts.map((v) => [v.oid, v])) };
}

// The union-find's links as oid → oid, or null before it has any.
function ufAt(world, oid, U) {
  const node = world.get(oid || '');
  if (!node) return null;
  const a = attrsOf(node);
  const table = (n) => {
    const c = n && world.get(refOid(a.get(n)) || '');
    if (!c) return new Map();
    return new Map((c.t === 'dict' ? c.items.filter(Array.isArray) : c.items.map((x, k) => [k, x])).map(([k, x]) => [oidOf(k), x]));
  };
  const parent = new Map([...table(U.parentAttr)].map(([k, x]) => [k, oidOf(x)]));
  return parent.size ? { parent, rank: table(U.rankAttr) } : null;
}
// The way from o up to its root (a loop of links, from wrong code, just ends).
function climb(uf, o) {
  const way = [o];
  for (let p = uf.parent.get(o); p !== undefined && !way.includes(p); p = uf.parent.get(p)) way.push(p);
  return way;
}
const rootIn = (uf, o) => climb(uf, o).pop();

/* ---------- which vertices the taken edges connect: the pane's own count ---------- */

function groupsOf(m, taken) {
  const g = new Map(m.verts.map((v) => [v.oid, v.oid]));
  for (const id of taken) {
    const e = m.edgeById.get(id);
    if (!e) continue;
    const a = g.get(e.u), z = g.get(e.v);
    if (a !== z) for (const [o, x] of g) if (x === z) g.set(o, a);
  }
  return g;
}
const membersOf = (g, o) => [...g].filter(([, x]) => x === g.get(o)).map(([k]) => k);
const treesIn = (g) => new Set(g.values()).size;

// The way u … v over taken edges: the rest of the cycle an edge u–v would close.
function wayIn(m, taken, u, v) {
  const via = new Map([[u, null]]), q = [u];
  for (let k = 0; k < q.length && !via.has(v); k++) for (const id of taken) {
    const e = m.edgeById.get(id);
    if (!e) continue;
    const to = e.u === q[k] ? e.v : e.v === q[k] ? e.u : null;
    if (to && !via.has(to)) { via.set(to, { from: q[k], id }); q.push(to); }
  }
  if (!via.has(v)) return null;
  const oids = [v], ids = [];
  for (let x = via.get(v); x; x = via.get(x.from)) { oids.unshift(x.from); ids.unshift(x.id); }
  return { oids, ids };
}

/* ---------- analyse ---------- */

const argsOf = (f) => Object.entries(f.args || {}).filter(([k]) => k !== 'self').map(([, x]) => x);

export function analyse(steps) {
  const F = { steps, schema: null, first: -1, recs: [], noRun: true };
  if (!steps || !steps.length) return F;
  const end = new Map();
  for (const st of steps) merge(end, st);
  const S = findGraph(end);
  if (!S) return F;
  F.schema = S;
  const U = findUnionFind(end, S);
  F.uf = U;
  const ufOids = new Set(U ? [...end].filter(([, n]) => n && n.t === 'inst' && n.cls === U.cls).map(([o]) => o) : []);
  S.graphName = steps.map((st) => Object.entries(rootsOf(st)).find(([k, r]) => k !== 'self' && refOid(r) === S.graphOid)).find(Boolean)?.[0] || 'self';

  // Runs: calls of a function with a union-find of its own. Other graph
  // methods are kept for their errors.
  const runFns = new Set();
  for (const st of steps) {
    const t = top(st);
    if (st.stack.length < 2 || t.fn.startsWith('<') || ufOids.has(String(t.oid))) continue;
    if (Object.entries(rootsOf(st)).some(([n, r]) => n !== 'self' && ufOids.has(refOid(r) || ''))) runFns.add(t.fn);
  }
  const calls = new Map();
  steps.forEach((st, i) => {
    st.stack.forEach((f, d) => {
      if (!d || calls.has(f.id) || ufOids.has(String(f.oid))) return;
      const kind = runFns.has(f.fn) ? 'run' : String(f.oid) === S.graphOid ? 'graph' : null;
      if (kind) calls.set(f.id, { id: f.id, fn: f.fn, kind, first: i, args: argsOf(f), exc: null });
    });
    for (const e of st.exc || []) if (calls.has(e.id)) Object.assign(calls.get(e.id), { exc: e.exc, excAt: i });
  });
  F.calls = [...calls.values()];
  F.noRun = !runFns.size;

  // What each outermost union-find call leaves behind, so that its first step
  // can already say what it will do.
  const after = new Map();
  const w1 = new Map();
  for (const st of steps) {
    merge(w1, st);
    const f = st.stack.find((x) => ufOids.has(String(x.oid)));
    if (f) after.set(f.id, ufAt(w1, String(f.oid), U));
  }

  const world = new Map();
  const ctx = { S, U, ufOids, after, world };
  let prev = null, rs = null, lastRun = null, note = null, error = null;
  steps.forEach((st, i) => {
    merge(world, st);
    const model = modelOf(world, S);
    if (model && F.first < 0) F.first = i;
    const rec = { model, run: null, lastRun: null, note: null, error: null };
    const call = st.stack.map((f) => calls.get(f.id)).find((c) => c && c.kind === 'run');
    const failed = F.calls.find((c) => c.excAt === i);
    if (call && model) {
      if (!rs || rs.call !== call) rs = newRun(call);
      rec.run = stepRun(rs, st, i, model, ctx);
      rs.view = rec.run;
      note = null;
      error = null;
    } else if (model) {
      if (rs && !rs.call.exc) lastRun = rs.view;
      rs = null;
      if (failed) error = failed;
      else if (st.stack.some((f) => calls.get(f.id)?.kind === 'graph' && !calls.get(f.id).exc)) error = null;
      const ne = model.edges.filter((e) => !prev?.edgeById.has(e.id));
      const nv = model.verts.filter((v) => !prev?.byOid.has(v.oid));
      if (ne.length) note = { edge: ne[ne.length - 1] };
      else if (nv.length) note = { verts: nv.map((v) => v.key) };
    }
    Object.assign(rec, { lastRun, note, error });
    F.recs.push(rec);
    prev = model;
  });

  // Placed as in Prim, over the edges the last run looked at: one it never
  // needed must not pull the vertices about.
  const used = lastRun ? [...lastRun.taken, ...lastRun.skipped] : [];
  const last = modelOf(end, S);
  const m = used.length ? only(last, new Set(used)) : last;
  F.layout = layout(m, m.verts[0]?.oid);
  F.textOnly = last.verts.length > TEXT_ONLY_OVER;
  return F;
}

const newRun = (call) => ({
  call, ufOid: null, uf: null, order: null, lens: new Map(), result: null, win: null, checks: [], taken: [], skipped: [], color: new Map(),
  op: null, event: null, ops: new Set(), back: new Set(), checked: 0, climbs: 0, compressed: 0, bad1: null, bad2: null, bad3: null,
  J: { edge: new Map(), vertex: new Map() },   // click targets, complete once analyse is done
});

// The edge being checked is taken: the colours of its two trees become one.
function take(rs, m, i) {
  const { eid } = rs.win;
  const e = m.edgeById.get(eid), g = groupsOf(m, rs.taken);
  const parts = [membersOf(g, e.u), membersOf(g, e.v)];
  rs.win = { ...rs.win, took: true, parts };
  rs.taken = rs.taken.concat(eid);
  for (const o of [e.u, e.v]) if (!rs.J.vertex.has(o)) rs.J.vertex.set(o, i);
  if (g.get(e.u) === g.get(e.v)) return;
  // The colour of the tree whose root stays on top; two single vertices get a free one.
  const top2 = rs.uf && parts[1].includes(rootIn(rs.uf, e.u)) ? 1 : 0;
  const had = [top2, 1 - top2].map((k) => rs.color.get(parts[k][0])).find((c) => c !== undefined);
  const used = new Set(rs.color.values());
  const free = [...Array(COLORS).keys()].find((c) => !used.has(c)) ?? rs.taken.length % COLORS;
  rs.color = new Map(rs.color);
  for (const o of parts.flat()) rs.color.set(o, had ?? free);
}

// The check is over: was the edge taken exactly when it joins two trees (rule 2)?
function closeCheck(rs) {
  const w = rs.win;
  if (!w || w.closed || !(w.op || w.took)) return;
  rs.win = { ...w, closed: true };
  const took = rs.result ? w.appended : w.took;
  if (!took) rs.skipped = rs.skipped.concat(w.eid);
  if (took !== (w.outcome === 'join') && !rs.bad2) rs.bad2 = { eid: w.eid, took };
}

// Between checks: same root exactly when connected (rule 3).
function checkRoots(rs, m) {
  if (!rs.uf || rs.bad3) return;
  const g = groupsOf(m, rs.taken);
  const os = m.verts.map((v) => v.oid).filter((o) => rs.uf.parent.has(o));
  for (const [k, x] of os.entries()) for (const y of os.slice(k + 1)) {
    const same = rootIn(rs.uf, x) === rootIn(rs.uf, y);
    if (same !== (g.get(x) === g.get(y))) { rs.bad3 = { x, y, rx: rootIn(rs.uf, x), ry: rootIn(rs.uf, y), same }; return; }
  }
}

// One step of a run. Maps and lists in the view are replaced, never changed
// in place, so every step's record keeps its own.
function stepRun(rs, st, i, m, { S, U, ufOids, after, world }) {
  const k0 = st.stack.findIndex((f) => f.id === rs.call.id);
  const inner = k0 === st.stack.length - 1;
  const roots = Object.entries(rootsOf(st)).filter(([n]) => n !== 'self').map(([, r]) => refOid(r)).filter(Boolean);
  const frames = st.stack.slice(k0 + 1).filter((f) => ufOids.has(String(f.oid)));
  const making = frames.length > 0 && frames[0].fn === '__init__';
  const own = frames.length ? String(frames[0].oid) : inner ? roots.find((o) => ufOids.has(o)) : null;
  if (own) rs.ufOid = own;
  const before = rs.uf;
  rs.uf = (rs.ufOid && ufAt(world, rs.ufOid, U)) || rs.uf;

  // The union-find call in progress, and the link it moved.
  const opF = making ? null : frames[0] || null;
  const isFind = (f) => argsOf(f).length === 1;
  if ((opF && opF.id) !== rs.op) { rs.op = opF ? opF.id : null; rs.event = null; rs.ufStart = before || rs.uf; }
  const returned = new Map((st.ret || []).map((r) => [r.id, r.value]));
  if (opF && before && rs.uf) for (const [k, p] of rs.uf.parent) {
    const from = before.parent.get(k);
    if (from === undefined || from === p) continue;
    const find = isFind(frames[frames.length - 1]);
    rs.event = { kind: find ? 'compress' : 'link', key: k, from, to: p, frame: frames[frames.length - 1].id };
    if (find) rs.compressed++;
  }
  let find = null;
  if (opF && isFind(frames[frames.length - 1])) {
    const f = frames[frames.length - 1];
    const start = frames.findIndex((x, k) => frames.slice(k).every(isFind));
    const chain = frames.slice(start);
    if (!rs.ops.has(chain[0].id)) { rs.ops.add(chain[0].id); if (rs.uf) rs.climbs += climb(rs.uf, oidOf(argsOf(chain[0])[0])).length - 1; }
    if (returned.has(f.id) && chain.length > 1) rs.back.add(chain[chain.length - 2].id);
    find = { key: oidOf(argsOf(f)[0]), way: chain.map((x) => oidOf(argsOf(x)[0])), back: rs.back.has(f.id), ret: returned.has(f.id) ? oidOf(returned.get(f.id)) : null, frame: f.id, outer: chain.length === 1 };
    if (find.outer && find.ret && rs.win) rs.win = { ...rs.win, roots: new Map(rs.win.roots).set(find.key, find.ret) };
  }
  let union = null;
  if (opF && !isFind(opF) && !find) {
    const [x, y] = argsOf(opF).map(oidOf);
    union = { x, y, start: rs.ufStart, after: after.get(opF.id) };
  }
  if (opF && rs.win && !rs.win.op) { rs.win = { ...rs.win, op: true }; rs.checked++; }

  // The code's own lists: the sorted edges, and the result (a list that began empty).
  let grew = false;
  if (inner) for (const o of roots) {
    const l = world.get(o);
    if (!l || l.t !== 'list') continue;
    const n = l.items.length;
    if (n && n === m.edges.length && rs.lens.get(o)?.first !== 0 && l.items.every((x) => m.edgeById.has(`e${refOid(x)}`))) rs.order = l.items.map((x) => `e${refOid(x)}`);
    const seen = rs.lens.get(o);
    if (seen && seen.first === 0 && n > seen.n && rs.win) { rs.result = o; grew = true; }
    rs.lens.set(o, { first: seen ? seen.first : n, n });
  }

  // Taken: the union-find joined the two ends, or the result grew.
  if (rs.win && !rs.win.closed) {
    const e = m.edgeById.get(rs.win.eid);
    const joined = rs.uf && !rs.win.same && rootIn(rs.uf, e.u) === rootIn(rs.uf, e.v);
    if ((joined || grew) && !rs.win.took) take(rs, m, i);
    if (grew) rs.win = { ...rs.win, appended: true };
  }

  // The next edge.
  const eid = inner && rs.uf ? roots.filter((o) => world.get(o)?.cls === S.eCls).map((o) => `e${o}`).find((id) => m.edgeById.has(id)) : null;
  if (eid && !rs.J.edge.has(eid)) {
    closeCheck(rs);
    checkRoots(rs, m);
    const e = m.edgeById.get(eid), was = rs.win && m.edgeById.get(rs.win.eid);
    if (was && e.w < was.w && !rs.bad1) rs.bad1 = { eid, after: was.id };
    const way = e.u === e.v ? null : wayIn(m, rs.taken, e.u, e.v);
    rs.win = {
      eid, outcome: e.u === e.v ? 'self' : way ? 'cycle' : 'join', way, was: was ? was.id : null, full: rs.taken.length >= m.verts.length - 1,
      same: rootIn(rs.uf, e.u) === rootIn(rs.uf, e.v), roots: new Map(), took: false, appended: false, op: false, closed: false, parts: null,
    };
    rs.J.edge.set(eid, i);
  }
  const done = returned.has(rs.call.id);
  if (done) { closeCheck(rs); checkRoots(rs, m); }

  const lambda = !inner && !frames.length ? roots.find((o) => world.get(o)?.cls === S.eCls) : null;
  return {
    phase: done ? 'done' : making ? 'make' : !rs.uf ? (rs.order ? 'sorted' : 'sort') : find ? 'find' : union ? 'union' : rs.win ? 'edge' : 'loop',
    reading: lambda ? `e${lambda}` : null, done, uf: rs.uf, ufBefore: before, find, union, event: rs.event, order: rs.order, win: rs.win,
    taken: rs.taken, skipped: rs.skipped, color: rs.color, checked: rs.checked, climbs: rs.climbs, compressed: rs.compressed,
    bad1: rs.bad1, bad2: rs.bad2, bad3: rs.bad3, J: rs.J, fn: rs.call.fn, edgesThen: m.edges.length, vertsThen: m.verts.length,
  };
}

export const graphFound = (F) => !!F.schema && F.first >= 0;

/* ---------- one view model per step ---------- */

const ends = (m, id) => { const e = m.edgeById.get(id); return e ? `${keyOf(m, e.u)}–${keyOf(m, e.v)}` : '?'; };
const wOf = (m, id) => m.edgeById.get(id)?.w ?? 0;
const edgeText = (m, id) => `${esc(ends(m, id))} (${num(wOf(m, id))})`;
const names = (m, oids) => oids.map((o) => esc(keyOf(m, o))).join(' ');
// Both roots of the edge being checked are known.
const knows = (m, w) => { const e = m.edgeById.get(w.eid); return !!e && w.roots.has(e.u) && w.roots.has(e.v); };

export function frameAt(F, i) {
  const rec = F.recs[i];
  if (!rec || !rec.model) return null;
  const S = F.schema, m = rec.model, run = rec.run, R = run || rec.lastRun;
  const win = run && run.win;
  const out = {
    model: m, layout: F.layout, textOnly: F.textOnly, twin: m.twin, halos: [], states: new Map(), vclass: new Map(), edgeMarks: new Map(), badges: new Map(),
    startOid: null, dimCols: false, path: null, strip: null, total: null, uf: null, rules: null, counters: null, banner: null, caption: '', jumps: R ? R.J : null,
    graphName: S.graphName, schema: S, live: !!run, fnName: R ? R.fn : null,
  };
  const g = R ? groupsOf(m, R.taken) : null;

  // Vertices: the colour of their tree; the ends of the edge being checked ringed, with their roots.
  for (const v of m.verts) {
    out.states.set(v.oid, 'plain');
    const c = R && R.color.get(v.oid);
    const cls = c === undefined || c === null ? [] : [`kr-c${c}`];
    if (win && !win.closed && !run.done) {
      const e = m.edgeById.get(win.eid);
      if (v.oid === e.u || v.oid === e.v) cls.push('kr-end');
      if (win.roots.has(v.oid) && !win.took) out.badges.set(v.oid, { txt: `root ${keyOf(m, win.roots.get(v.oid))}` });
    }
    if (cls.length) out.vclass.set(v.oid, cls.join(' '));
  }
  if (R) for (const rep of new Set(g.values())) {
    const oids = membersOf(g, rep);
    if (oids.length > 1) out.halos.push({ cls: `kr-c${R.color.get(oids[0])}`, oids, edges: R.taken.filter((id) => oids.includes(m.edgeById.get(id)?.u)) });
  }

  // Edges: taken, skipped, never needed, being checked, the cycle it would close.
  const stateOf = new Map();
  if (R) {
    for (const id of R.taken) stateOf.set(id, 'taken');
    for (const id of R.skipped) if (stateOf.get(id) !== 'taken') stateOf.set(id, 'skip');
    if (R.done && R.taken.length >= R.vertsThen - 1) for (const id of R.order || []) if (!stateOf.has(id)) stateOf.set(id, 'rest');
    if (win && !win.closed && !run.done && !win.took) stateOf.set(win.eid, 'now');
  }
  const MARK = { taken: 'tree', skip: 'gone', rest: 'rest', now: 'check' };
  for (const [id, s] of stateOf) out.edgeMarks.set(id, MARK[s]);
  if (win && !win.closed && !win.took && !run.done && win.way && knows(m, win)) for (const id of win.way.ids) out.edgeMarks.set(id, 'back');

  // All edges in the order Kruskal walks along (Q5).
  const order = (R && R.order) || [];
  const ids = [...order.filter((id) => m.edgeById.has(id)), ...m.edges.map((e) => e.id).filter((id) => !order.includes(id))];
  const sorted = ids.every((id, k) => !k || wOf(m, ids[k - 1]) <= wOf(m, id));
  out.strip = { sorted, items: ids.map((id) => ({ id, name: ends(m, id), w: num(wOf(m, id)), state: stateOf.get(id) || 'wait' })) };
  if (R && R.uf) out.total = { ws: R.taken.map((id) => num(wOf(m, id))), sum: num(R.taken.reduce((s, id) => s + wOf(m, id), 0)), n: R.taken.length, need: R.vertsThen - 1, trees: treesIn(g), past: !run };

  // The union-find (Q6).
  if (R && R.uf) {
    const ch = new Set();
    if (run && run.ufBefore && run.ufBefore !== R.uf) for (const [k, p] of R.uf.parent) {
      if (run.ufBefore.parent.get(k) !== p) ch.add(`p${k}`);
      if (run.ufBefore.rank.get(k) !== R.uf.rank.get(k)) ch.add(`r${k}`);
    }
    const order2 = m.verts.map((v) => v.oid).filter((o) => R.uf.parent.has(o));
    out.uf = {
      nodes: order2.map((o) => ({ o, key: keyOf(m, o), parent: R.uf.parent.get(o), rank: R.uf.rank.get(o), color: R.color.get(o), pNew: ch.has(`p${o}`), rNew: ch.has(`r${o}`) })),
      names: { parent: F.uf.parentAttr, rank: F.uf.rankAttr }, past: !run,
      lit: new Set(run && run.find ? [...run.find.way, run.find.ret].filter(Boolean) : run && run.union ? [run.union.x, run.union.y] : []),
      moved: run && run.event ? run.event : null,
    };
  }

  if (R) {
    const rule = (n, bad, text, why) => ({ n, ok: !bad, text: bad ? `${text} — ${why(bad)}` : text });
    const k = (o) => keyOf(m, o);
    const pair = (id) => { const e = m.edgeById.get(id); return `${k(e.u)} and ${k(e.v)}`; };
    out.rules = [
      rule(1, R.bad1, 'lightest edge first', (x) => `${ends(m, x.eid)} (${num(wOf(m, x.eid))}) came after ${ends(m, x.after)} (${num(wOf(m, x.after))})`),
      rule(2, R.bad2, 'taken = joins two trees', (x) => (x.took ? `${ends(m, x.eid)} was taken, but ${pair(x.eid)} were connected already` : `${ends(m, x.eid)} was skipped, but ${pair(x.eid)} were not connected`)),
      rule(3, R.bad3, 'same root = connected', (x) => (x.same ? `${k(x.x)} and ${k(x.y)} both have root ${k(x.rx)}, but are not connected` : `${k(x.x)} and ${k(x.y)} are connected, but have roots ${k(x.rx)} and ${k(x.ry)}`)),
    ];
    out.counters = { checked: R.checked, edges: R.edgesThen, taken: R.taken.length, skipped: R.skipped.length, climbs: R.climbs, compressed: R.compressed };
  }
  if (rec.error) out.banner = missingKey(m, rec.error) !== null ? missingBanner({ ...S, vertsAttr: S.vertsAttr || 'vertices' }, m, missingKey(m, rec.error)) : `${rec.error.fn}() raised ${rec.error.exc}`;
  out.caption = caption(F, rec, m, g);
  return out;
}

/* ---------- captions (Q8) ---------- */

const missingKey = (m, e) => e.args.slice(0, 2).filter(isScalar).map(keyText).find((k) => !m.byOid.has(`v${k}`)) ?? null;

// Prim's total over every part of the graph: an independent check (Q10).
function primTotal(m) {
  const done = new Set();
  let total = 0;
  for (const v of m.verts) {
    if (done.has(v.oid)) continue;
    const part = new Set([v.oid]);
    for (;;) {
      const e = leaving(m, part).reduce((x, y) => (x && x.w <= y.w ? x : y), null);
      if (!e) break;
      part.add(e.to);
      total += e.w;
    }
    for (const o of part) done.add(o);
  }
  return total;
}

function summaryText(m, X) {
  // As the graph was then: edges added since do not count.
  const then = new Set(X.order || m.edges.map((e) => e.id));
  const mm = only(m, then);
  const tree = X.taken.map((id) => m.edgeById.get(id)).filter(Boolean);
  const g = groupsOf(m, X.taken);
  const trees = treesIn(g);
  const total = tree.reduce((s, e) => s + e.w, 0);
  let s = `Kruskal is done: ${plural(tree.length, 'edge')} taken, total weight <b>${num(total)}</b>. `;
  if (tree.length > m.verts.length - trees) return `${s}That is more than joining the vertices needs, so it has <b>a cycle</b> and is not a tree.`;
  if (total !== primTotal(mm)) return `${s}Prim's method finds ${num(primTotal(mm))}, so this is <b>not minimal</b>.`;
  const rest = [...then].filter((id) => !X.taken.includes(id) && !X.skipped.includes(id)).length;
  if (trees > 1) s += `The edges ran out with ${trees} trees left (${[...new Set(g.values())].map((r) => names(m, membersOf(g, r))).join(' | ')}): a <b>minimum spanning forest</b>, the best there is when not everything is connected.`;
  else s += `One tree joins all ${plural(m.verts.length, 'vertex')}: a <b>minimum spanning tree</b>${rest ? `, so ${rest === 1 ? 'the last edge was' : `the last ${rest} edges were`} never needed` : ''}. Prim's method finds the same total.`;
  const { swap } = verify(mm, tree, new Set(m.verts.map((v) => v.oid)));
  if (swap) s += ` ${esc(`${keyOf(m, swap.in.u)}–${keyOf(m, swap.in.v)}`)} could replace ${esc(`${keyOf(m, swap.out.u)}–${keyOf(m, swap.out.v)}`)} (both ${num(swap.in.w)}), so it is not the only one.`;
  return `${s} Sorting is the slow part → <b>O(E log E)</b>.`;
}

function findText(m, run) {
  const { key, way, back, ret, frame, outer } = run.find;
  const k = (o) => esc(keyOf(m, o));
  const ev = run.event && run.event.kind === 'compress' && run.event.frame === frame ? run.event : null;
  const moved = ev ? `<b>path compression</b>: ${k(ev.key)}'s link moves from ${k(ev.from)} straight to ${k(ev.to)}, so the next find(${k(ev.key)}) is one step.` : '';
  if (ret && outer) return `find(${k(key)}) returns <b>${k(ret)}</b>: ${key === ret ? `${k(key)} is its own root` : `the root of ${k(key)}'s tree`}.${moved ? ` ${moved}` : ''}`;
  if (ret) return `find(${k(key)}) returns ${k(ret)}, back to find(${k(way[way.length - 2])}).`;
  const p = run.uf.parent.get(key);
  if (back) return moved || `find(${k(key)}): ${k(key)} already points straight at the root ${k(p)}, so no link changes.`;
  if (p === key) return `find(${k(key)}): ${k(key)} is its own parent, so it is <b>a root</b>.`;
  return `find(${k(key)}): ${k(key)}'s parent is ${k(p)}, so climb to ${k(p)}.`;
}

function unionText(m, run) {
  const { x, y, start, after } = run.union;
  const k = (o) => esc(keyOf(m, o));
  const head = `union(${k(x)}, ${k(y)}): `;
  const [c, p] = [...(after || run.uf).parent].find(([o, to]) => start.parent.get(o) !== to) || [];
  if (!c) return `${head}the two have the same root, so there is nothing to join.`;
  const notRoot = [x, y].find((o) => start.parent.get(o) !== o);
  if (notRoot) return `${head}<b>${k(notRoot)} is not a root</b> (its parent is ${k(start.parent.get(notRoot))}), so linking ${k(c)} to ${k(p)} may join the wrong trees.`;
  const rc = start.rank.get(c), rp = start.rank.get(p);
  if (run.uf.parent.get(c) === p) {
    const up = run.uf.rank.get(p);
    return `${head}${k(c)}'s parent is now ${k(p)}, so ${k(p)} is the root of both trees.${up !== rp ? ` Its rank goes ${rp} → ${up}.` : ''}`;
  }
  if (rc === undefined || rp === undefined) return `${head}put the root ${k(c)} under the root ${k(p)}.`;
  if (rc === rp) return `${head}rank ${rc} = rank ${rp}, equally tall, so either may go on top. ${k(c)} goes under ${k(p)}, and only now the tree gets taller.`;
  if (rc < rp) return `${head}${k(c)} has rank ${rc} &lt; ${rp} of ${k(p)}, so the shorter tree ${k(c)} goes under ${k(p)} and the tree gets no taller.`;
  return `${head}${k(c)} has rank ${rc} &gt; ${rp} of ${k(p)}, yet it goes under ${k(p)}: the tree gets taller than it needs to be.`;
}

function edgeCaption(m, run, g) {
  const w = run.win, e = m.edgeById.get(w.eid);
  const k = (o) => esc(keyOf(m, o));
  const T = edgeText(m, w.eid);
  if (w.took && w.outcome !== 'join') return `${T} is taken although it <b>closes a cycle</b>: the result is not a tree any more.`;
  if (w.took) return `${T} taken: ${w.parts.map((p) => names(m, p)).join(' and ')} become <b>one tree</b>. ${plural(treesIn(g), 'tree')} left.`;
  const ru = w.roots.get(e.u), rv = w.roots.get(e.v);
  if (ru && rv) {
    if (w.outcome === 'self') return `${T}: a self-loop joins ${k(e.u)} to itself. Same root, so <b>skip it</b>.`;
    if (ru !== rv) return `${T}: ${k(e.u)} has root ${k(ru)}, ${k(e.v)} has root ${k(rv)}. <b>Different trees</b>, so take it.`;
    if (!w.way) return `${T}: both have root ${k(ru)}, so it is skipped, although no taken edges connect them.`;
    const heaviest = w.way.ids.every((id) => wOf(m, id) <= e.w);
    return `${T}: ${k(e.u)} and ${k(e.v)} both have root ${k(ru)}. It would <b>close the cycle</b> ${[...w.way.oids, e.u].map(k).join('–')}, so skip it.${heaviest ? ' No edge on that cycle is heavier, so nothing is lost.' : ''}`;
  }
  if (ru) return `${T}: ${k(e.u)} has root ${k(ru)}. Now find the root of ${k(e.v)}.`;
  if (w.full) return `${plural(run.taken.length, 'edge')} already join all ${plural(m.verts.length, 'vertex')} into one tree, so ${T} and anything heavier is <b>not needed</b>.`;
  const tie = w.was && wOf(m, w.was) === e.w ? ` <span class="tp-cap-muted">(a tie with ${esc(ends(m, w.was))}: the one added first came first)</span>` : '';
  const what = w.was && wOf(m, w.was) > e.w ? 'next edge' : 'next lightest edge';
  return e.u === e.v ? `${what}: ${T}, a self-loop.${tie}` : `${what}: ${T}. Are ${k(e.u)} and ${k(e.v)} in the same tree already? Compare their roots.${tie}`;
}

function buildText(rec, m, g) {
  const n = rec.note;
  if (n && n.verts) return `add vertex ${n.verts.map(b).join(', ')} — no edges yet.`;
  if (!n || !n.edge) return null;
  const e = n.edge;
  const s = `add edge ${b(keyOf(m, e.u))}–${b(keyOf(m, e.v))} (weight ${num(e.w)})`;
  if (e.u === e.v) return `${s}: a self-loop, never part of a tree.`;
  if (e.w < 0) return `${s}: a negative weight is fine here. Kruskal only compares weights.`;
  if (rec.lastRun && g.get(e.u) !== g.get(e.v)) return `${s}: it connects two trees that the last run could not join.`;
  return `${s} to the list.`;
}

function caption(F, rec, m, g) {
  const S = F.schema, run = rec.run;
  if (rec.error) {
    const e = rec.error, k = missingKey(m, e);
    return `<b>${esc(e.fn)}(${e.args.map((x) => esc(num(x))).join(', ')})</b>${k !== null ? `: ${esc(k)} is not in ${esc(S.graphName)}.${esc(S.vertsAttr || 'vertices')} →` : ' raises'} <b>${esc(e.exc)}</b>.${k !== null ? ' The edge is not added.' : ''}`;
  }
  if (run) switch (run.phase) {
    case 'sort': return run.reading && m.edgeById.has(run.reading)
      ? `sorting: read the weight of ${edgeText(m, run.reading)}.`
      : `Kruskal starts by <b>sorting</b> the ${plural(m.edges.length, 'edge')} by weight. It then walks along them once, from lightest to heaviest.`;
    case 'sorted': return 'sorted: lightest edge first. Edges of equal weight stay in the order they were added.';
    case 'make': return `make the union-find: every vertex starts as <b>its own tree</b>, so it is its own parent${F.uf.rankAttr ? `, with ${esc(F.uf.rankAttr)} 0` : ''}.`;
    case 'loop': return `${plural(m.verts.length, 'vertex')}, ${plural(treesIn(g), 'tree')}. Every edge taken joins two trees into one; an edge inside one tree would close a cycle.`;
    case 'find': return findText(m, run);
    case 'union': return unionText(m, run);
    case 'edge': return edgeCaption(m, run, g);
    default: return summaryText(m, run);
  }
  if (F.noRun) return F.uf ? 'Call kruskal() to see the trees join.' : 'No union-find found yet — Kruskal needs a class with a parent dict.';
  const bt = buildText(rec, m, g);
  if (bt) return bt;
  if (rec.lastRun) return `last run: ${summaryText(m, rec.lastRun)}`;
  return `graph: ${plural(m.verts.length, 'vertex')}, ${plural(m.edges.length, 'edge')}.`;
}
