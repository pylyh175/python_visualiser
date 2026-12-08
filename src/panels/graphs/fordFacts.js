/* ═══════════════ Ford-Fulkerson facts (2026-12-08 Ford-Fulkerson design) ═══════════════
   Pure, no DOM: reads runner.py steps and gives one view model per step for
   panels/graphs/ford.js.

   The network is found by shape: an object that holds edge objects with two ends
   (vertex keys), a capacity, a flow and a link to their reverse edge. Of each
   such pair one edge is real, the other one its backward edge: the pane draws
   the real ones only. A search is a call of the function that calls itself
   with one vertex after another; a run is the call that starts the searches.

   A step shows the state just BEFORE its line runs, so on a `for` line the loop
   variable is still the old one: which lines take the next edge is learned from
   the trace (headsOf). What a path can carry, what is left to send and the min
   cut are the pane's own answers, from the flow of the real edges. */

import {
  esc, b, plural, merge, refOid, rootsOf, top, keyText, hopLayout, untangleRows, TEXT_ONLY_OVER, VERTS_NAMES,
} from './graphModel.js';
import { ENDS, callsOf, plain, isScalar, num, oidOf, keyOf, same, list } from './edgeList.js';
import { attrsOf, isRef } from '../kits/traceKit.js';

export const NEEDS = 'No flow network found — needs a class that holds Edge objects with two ends (u, v), a capacity, a flow and a link to their reverse edge, and a method that searches for a path by calling itself (dfs).';

const CAP_NAMES = ['capacity', 'cap', 'c', 'limit'];
const FLOW_NAMES = ['flow', 'f', 'used'];
const SINK_NAMES = ['sink', 't', 'target'];

// Infinity reaches us as a text.
const numOf = (x) => (typeof x === 'number' ? x : x === 'inf' ? Infinity : x === '-inf' ? -Infinity : NaN);
const isNum = (x) => !Number.isNaN(numOf(x));
export const fmt = (x) => (x === Infinity ? '∞' : Number.isNaN(x) ? '?' : num(Number.isInteger(x) ? x : Number(x.toFixed(2))));
const push = (map, k, x) => map.set(k, (map.get(k) || []).concat(x));
const searches = (n) => `${n} search${n === 1 ? '' : 'es'}`;

/* ---------- the network ---------- */

function shapeOf(world, oid) {
  const n = world.get(oid || '');
  if (!n || n.t !== 'inst') return null;
  const a = attrsOf(n);
  const ends = ENDS.find(([u, v]) => isScalar(a.get(u)) && isScalar(a.get(v)));
  const cap = CAP_NAMES.find((x) => isNum(a.get(x))), flow = FLOW_NAMES.find((x) => isNum(a.get(x)));
  const rev = [...a].find(([, x]) => refOid(x) && world.get(refOid(x))?.cls === n.cls)?.[0];
  return ends && cap && flow && rev ? { eCls: n.cls, ends, cap, flow, rev } : null;
}

const entries = (c) => (!c ? [] : c.t === 'dict' ? c.items.filter(Array.isArray) : c.t === 'list' ? c.items.map((x, k) => [k, x]) : []);

// A container of edges: a list of them, or one list per vertex (key → oids).
function edgesIn(world, oid, isEdge) {
  const all = entries(world.get(oid || ''));
  if (!all.length) return null;
  if (all.every(([, x]) => isEdge(refOid(x)))) return { flat: all.map(([, x]) => refOid(x)) };
  const rows = all.map(([k, x]) => [k, world.get(refOid(x) || '')]);
  if (!rows.every(([, l]) => l && l.t === 'list' && l.items.filter(isRef).every((x) => isEdge(refOid(x))))) return null;
  const adj = rows.map(([k, l]) => [k, l.items.filter(isRef).map(refOid)]);
  return adj.some(([, es]) => es.length) ? { adj } : null;
}

function findNetwork(world) {
  let shape = null, best = null;
  for (const oid of world.keys()) if ((shape = shapeOf(world, oid))) break;
  if (!shape) return null;
  const isEdge = (o) => !!o && world.get(o)?.cls === shape.eCls;
  for (const [oid, node] of world) {
    if (!node || node.t !== 'inst' || node.cls === shape.eCls) continue;
    const S = { ...shape, graphOid: oid, graphCls: node.cls, flatAttr: null, adjAttr: null, n: 0 };
    const attrs = attrsOf(node);
    for (const [attr, val] of attrs) {
      const c = edgesIn(world, refOid(val), isEdge);
      if (!c) continue;
      S[c.flat ? 'flatAttr' : 'adjAttr'] = attr;
      S.n += (c.flat || c.adj.flatMap(([, es]) => es)).length;
    }
    S.vertsAttr = VERTS_NAMES.find((x) => x !== S.flatAttr && entries(world.get(refOid(attrs.get(x)) || '')).length) || S.adjAttr;
    if (S.n > (best ? best.n : 0)) best = S;
  }
  return best;
}

// Which edge of each pair is real: the one that can carry something, else the
// one made first. Once decided it stays so, whatever the code does to it later.
function pairUp(world, S) {
  const cap = (o) => numOf(attrsOf(world.get(o)).get(S.cap));
  for (const [oid, n] of world) {
    if (!n || n.cls !== S.eCls || n.t !== 'inst') continue;
    S.made.add(oid);
    const r = refOid(attrsOf(n).get(S.rev));
    if (S.pairs.has(oid) || !r || r === oid || world.get(r)?.cls !== S.eCls) continue;
    const x = cap(oid), y = cap(r);
    const real = x > y || (!(y > x) && [...S.made].find((o) => o === oid || o === r) === oid) ? oid : r;
    for (const o of [oid, r]) S.pairs.set(o, { real, back: real === oid ? r : oid });
  }
}

// The network as of this world, in the form graphDraw.js draws. `takes` is what
// the code's own backward edge says can be taken back (null: there is none), and
// `stuck`: no search can get at that edge.
function modelOf(world, S) {
  const g = world.get(S.graphOid);
  if (!g) return null;
  const a = attrsOf(g), box = (n) => (n ? world.get(refOid(a.get(n)) || '') : null);
  if (![S.vertsAttr, S.flatAttr, S.adjAttr].some(box)) return null;
  const verts = [], byOid = new Map(), edges = [], edgeById = new Map(), hops = new Map(), adj = new Map();
  const add = (k) => {
    const oid = oidOf(k);
    if (!byOid.has(oid)) { const v = { oid, key: keyText(k), edges: [] }; byOid.set(oid, v); verts.push(v); }
    return byOid.get(oid);
  };
  const c = box(S.vertsAttr);
  for (const [k, x] of entries(c)) { const key = c.t === 'list' && isScalar(x) ? x : k; if (isScalar(key)) add(key); }
  const read = (o) => {
    const x = o && world.get(o) ? attrsOf(world.get(o)) : null;
    return x && S.ends.every((n) => isScalar(x.get(n))) && isNum(x.get(S.cap)) && isNum(x.get(S.flow)) ? { u: x.get(S.ends[0]), v: x.get(S.ends[1]), cap: numOf(x.get(S.cap)), flow: numOf(x.get(S.flow)) } : null;
  };
  const take = (o) => {
    const { real, back } = S.pairs.get(o) || { real: o, back: null };
    const id = `e${real}`, x = read(real), r = read(back);
    if (!x || edgeById.has(id)) return;
    const u = add(x.u), v = add(x.v);
    const e = { id, u: u.oid, v: v.oid, cap: x.cap, flow: x.flow, takes: r ? r.cap - r.flow : null, stuck: false, back };
    edges.push(e);
    edgeById.set(id, e);
    hops.set(real, { id, back: false });
    if (back) hops.set(back, { id, back: true });
    u.edges.push({ id, to: v.oid, w: `${fmt(x.flow)}/${fmt(x.cap)}` });
  };
  for (const [, x] of entries(box(S.flatAttr))) if (isRef(x)) take(refOid(x));
  for (const [k, x] of entries(box(S.adjAttr))) {
    const es = (world.get(refOid(x) || '')?.items || []).filter(isRef).map(refOid);
    if (isScalar(k)) adj.set(oidOf(k), es);
    for (const o of es) take(o);
  }
  if (adj.size) for (const e of edges) e.stuck = !(adj.get(e.v) || []).includes(e.back);
  return { verts, byOid, edges, edgeById, hops, adj };
}

/* ---------- the pane's own answers ---------- */

const full = (e) => e.flow > e.cap - 1e-9;
const into = (m, o) => m.edges.reduce((s, e) => s + (e.v === o ? e.flow : 0) - (e.u === o ? e.flow : 0), 0);

// The ways out of u with room: [edge, backward?, where to].
const waysOut = (m, u) => m.edges.flatMap((e) => [
  ...(e.u === u && !full(e) ? [[e, false, e.v]] : []),
  ...(e.v === u && e.flow > 1e-9 ? [[e, true, e.u]] : []),
]);
// What can be reached from s with room on every edge: oid → how it was.
function reachOf(m, s) {
  const from = new Map([[s, null]]);
  for (const u of from.keys()) for (const [e, back, v] of waysOut(m, u)) if (!from.has(v)) from.set(v, { u, e, back });
  return from;
}
// A path from s to t with room on every edge, or null.
function ownPath(m, s, t) {
  const from = reachOf(m, s), way = [];
  if (!from.has(t) || s === t) return null;
  for (let o = t; o !== null; o = from.get(o) && from.get(o).u) way.unshift({ oid: o, eid: from.get(o)?.e.id, back: !!from.get(o)?.back });
  return way;
}
// The edges out of what can be reached from s: the min cut, if t cannot be.
function cutOf(m, s) {
  const side = new Set(reachOf(m, s).keys());
  const es = m.edges.filter((e) => side.has(e.u) && !side.has(e.v));
  return { side, eids: es.map((e) => e.id), cap: es.reduce((x, e) => x + e.cap, 0) };
}

// Column k: the vertices k edges from the source; the sink alone in the last (Q9).
function flowLayout(m, s, t) {
  const hops = new Map([[s, 0]]), pos = new Map(), used = new Map(), tree = new Set();
  for (const u of hops.keys()) if (u !== t) for (const e of m.byOid.get(u).edges) if (!hops.has(e.to)) { hops.set(e.to, hops.get(u) + 1); tree.add(`${u}>${e.to}`); }
  hops.delete(t);
  const levels = Math.max(...hops.values()) + 2;
  const put = (o, col, extra) => { const row = used.get(col) || 0; used.set(col, row + 1); pos.set(o, { col, row, ...extra }); };
  for (const [o, k] of hops) put(o, k);
  put(t, levels - 1);
  for (const v of m.verts) if (!pos.has(v.oid)) put(v.oid, levels, { unreached: true });
  const L = { pos, levels, hasRest: used.has(levels), rows: Math.max(...used.values()), sink: true };
  return m.verts.length > TEXT_ONLY_OVER ? L : untangleRows(m, L, tree);
}

/* ---------- analyse ---------- */

// The lines of a function that take the next edge → the lines run right after.
function headsOf(steps, isIt, edgeAt) {
  const heads = new Map(), was = new Map();
  steps.forEach((st) => {
    const t = top(st);
    if (!isIt(t)) return;
    const e = edgeAt(st, t), p = was.get(t.id);
    if (p && e && e !== p.e) heads.set(p.line, (heads.get(p.line) || new Set()).add(st.line));
    was.set(t.id, { line: st.line, e });
  });
  return heads;
}

// The function that calls itself with one vertex after another: its name, the
// names of its arguments for the vertex and (if it has one) the sink, and its heads.
function findSearch(steps, m, edgeOf) {
  const isV = (x) => isScalar(x) && m.byOid.has(oidOf(x));
  const fns = new Map();
  for (const st of steps) for (let d = 2; d < st.stack.length; d++) {
    const [p, f] = [st.stack[d - 1], st.stack[d]];
    if (p.fn !== f.fn) continue;
    if (!fns.has(f.fn)) fns.set(f.fn, new Map());
    fns.get(f.fn).set(f.id, [p.args || {}, f.args || {}]);
  }
  for (const [fn, links] of fns) {
    const all = [...links.values()];
    const names = Object.keys(all[0][1]).filter((n) => n !== 'self' && all.every((xs) => xs.every((a) => isV(a[n]))));
    const u = names.find((n) => all.some(([p, f]) => p[n] !== f[n]));
    if (!u) continue;
    const edgeAt = (st, f) => edgeOf(st, oidOf((f.args || {})[u]));
    const heads = headsOf(steps, (f) => f.fn === fn, edgeAt);
    if (heads.size) return { fn, u, t: names.find((n) => n !== u && all.every(([p, f]) => p[n] === f[n])) || null, heads, edgeAt };
  }
  return null;
}

export function analyse(steps) {
  const F = { steps, schema: null, first: -1, recs: [], noRun: true, calls: [], J: { edge: new Map(), vertex: new Map(), call: new Map() } };
  if (!steps || !steps.length) return F;
  const end = new Map();
  for (const st of steps) merge(end, st);
  const S = findNetwork(end);
  if (!S) return F;
  F.schema = S;
  Object.assign(S, { pairs: new Map(), made: new Set() });
  S.graphName = steps.map((st) => Object.entries(rootsOf(st)).find(([k, r]) => k !== 'self' && refOid(r) === S.graphOid)).find(Boolean)?.[0] || 'self';
  const early = new Map();
  for (const st of steps) { merge(early, st); pairUp(early, S); }
  const last = modelOf(end, S);

  // The edge that a variable holds; of the edges that leave u, if u is given.
  const edgeOf = (st, u) => Object.entries(rootsOf(st)).filter(([n]) => n !== 'self').map(([, r]) => refOid(r))
    .find((o) => o && end.get(o)?.cls === S.eCls && (!u || oidOf(attrsOf(end.get(o)).get(S.ends[0])) === u)) || null;
  const search = findSearch(steps, last, edgeOf);
  const runFns = new Set();
  if (search) for (const st of steps) {
    const d = st.stack.findIndex((f) => f.fn === search.fn);
    if (d > 1) runFns.add(st.stack[d - 1].fn);
  }
  F.noRun = !runFns.size;
  const calls = callsOf(steps, (f) => (runFns.has(f.fn) ? 'run' : search && f.fn === search.fn ? null : /cut/i.test(f.fn) ? 'cut' : String(f.oid) === S.graphOid ? 'graph' : null));
  F.calls = [...calls.values()];
  const cutHeads = headsOf(steps, (f) => calls.get(f.id)?.kind === 'cut', (st) => edgeOf(st));

  const world = new Map(), runs = [];
  let prev = null, rs = null, cs = null, lastRun = null, note = null, error = null;
  steps.forEach((st, i) => {
    merge(world, st);
    const m = modelOf(world, S);
    if (m && F.first < 0) F.first = i;
    const rec = { model: m, run: null, changed: new Set() };
    F.recs.push(rec);
    if (!m) return;
    const on = st.stack.map((f) => calls.get(f.id)).filter(Boolean);
    const call = on.find((c) => c.kind === 'run'), cut = on.find((c) => c.kind === 'cut');
    for (const e of m.edges) {
      const p = prev && prev.edgeById.get(e.id);
      if (p && !same(p.flow, e.flow)) { rec.changed.add(e.id); if (rs && rs.call === call && rs.searches.length) push(F.J.edge, e.id, i); }
    }
    if (rs && rs.call !== call) {
      if (rs.searches.length) { lastRun = { ...viewOf(rs), failed: rs.call.exc }; if (lastRun.done) runs.push(lastRun); }
      rs = null;
    }
    if (call) {
      if (!rs) rs = newRun(call, m, S, world, runs);
      advance(rs, st, i, m, { F, search, next: steps[i + 1] });
      rec.run = viewOf(rs);
      cs = null; note = null; error = null;
    } else {
      cs = cut ? stepCut(cs && cs.call === cut ? cs : { call: cut, line: null, eid: null, done: false }, st, m, cutHeads, edgeOf) : null;
      if (cut) { note = null; error = null; }
      const failed = F.calls.find((c) => c.excAt === i);
      if (failed) error = failed;
      else if (on.some((c) => c.kind === 'graph' && !c.exc)) error = null;
      const said = noteOf(prev, m);
      if (said) note = said;
    }
    Object.assign(rec, { lastRun, cut: cs, note, error });
    prev = m;
  });

  // The layout, from the first run.
  const one = F.recs.find((r) => r.run && last.byOid.has(r.run.source) && last.byOid.has(r.run.sink) && r.run.source !== r.run.sink);
  F.start = one ? one.run.source : last.verts[0]?.oid;
  F.layout = one ? flowLayout(last, one.run.source, one.run.sink) : hopLayout(last, F.start);
  F.colNote = last.verts.length ? `columns: edges from ${keyOf(last, F.start)}` : '';
  F.textOnly = last.verts.length > TEXT_ONLY_OVER;
  F.maxCap = Math.max(0, ...F.recs.flatMap((r) => (r.model ? r.model.edges.map((e) => e.cap) : [])).filter(Number.isFinite));
  return F;
}

// What building the graph, or changing it, has just done.
function noteOf(prev, m) {
  const ne = m.edges.filter((e) => !prev?.edgeById.has(e.id)), nv = m.verts.filter((v) => !prev?.byOid.has(v.oid));
  if (ne.length) return { edge: ne[ne.length - 1], first: ne.length === m.edges.length };
  if (nv.length) return { verts: nv.map((v) => v.key) };
  const wider = m.edges.find((e) => !same(prev.edgeById.get(e.id).cap, e.cap));
  if (wider) return { wider, was: prev.edgeById.get(wider.id).cap };
  const turned = [...m.adj].find(([o, es]) => { const p = prev.adj.get(o) || []; return es.length > 1 && es.length === p.length && es.some((x, k) => x !== p[k]); });
  return turned ? { turned: turned[0] } : null;
}

function newRun(call, m, S, world, runs) {
  const [s, t] = plain(call.args);
  const attr = attrsOf(world.get(S.graphOid)), own = SINK_NAMES.map((n) => attr.get(n)).find(isScalar);
  return {
    call, runs, source: s === undefined ? null : oidOf(s), sink: t !== undefined ? oidOf(t) : own !== undefined ? oidOf(own) : null,
    phase: 'start', searches: [], cur: null, f: null, checks: 0, cut: null, done: false, value: null, bad1: null, bad2: null, bad3: null,
  };
}

// One step of a run.
function advance(rs, st, i, m, X) {
  const frames = X.search ? st.stack.filter((f) => f.fn === X.search.fn) : [];
  if (frames.length) {
    if (!rs.cur || rs.cur.id !== frames[0].id) openSearch(rs, frames[0], i, m, X);
    const c = rs.cur;
    frames.forEach((fr, k) => { if (!c.frames.has(fr.id)) enter(rs, c, fr, k ? c.frames.get(frames[k - 1].id) : null, i, X); });
    c.stack = frames.map((fr) => c.frames.get(fr.id));
    rs.phase = 'search';
    rs.f = c.stack[c.stack.length - 1];
    if (top(st).id === rs.f.id) inFrame(rs, rs.f, st, m, X);
    for (const r of st.ret || []) if (c.frames.has(r.id)) leave(c, c.frames.get(r.id), r.value, m);
  } else {
    if (rs.cur && rs.cur.open) closeSearch(rs, m);
    rs.phase = X.search && X.next && X.next.stack.some((f) => f.fn === X.search.fn) && X.next.stack.some((f) => f.id === rs.call.id) ? 'next' : rs.cur ? 'between' : 'start';
    rs.f = null;
  }
  if (rs.searches.length) rs.bad1 = rs.bad1 || m.edges.filter((e) => e.flow < -1e-9 || e.flow > e.cap + 1e-9).map((e) => ({ u: e.u, v: e.v, flow: e.flow, cap: e.cap }))[0] || null;
  rs.even = !unbalanced(rs, m);
  const ret = (st.ret || []).find((r) => r.id === rs.call.id);
  if (ret) finish(rs, m, ret.value);
}

// A vertex (not the source or the sink) with more flow in than out, or less.
const unbalanced = (rs, m) => m.verts.find((v) => v.oid !== rs.source && v.oid !== rs.sink && !same(into(m, v.oid), 0)) || null;
function checkBalance(rs, m) {
  const v = unbalanced(rs, m);
  if (v && !rs.bad2) rs.bad2 = { v: v.oid, in: m.edges.reduce((s, e) => s + (e.v === v.oid ? e.flow : 0), 0), out: m.edges.reduce((s, e) => s + (e.u === v.oid ? e.flow : 0), 0) };
}

function openSearch(rs, root, i, m, X) {
  rs.source = oidOf(root.args[X.search.u]);
  if (X.search.t) rs.sink = oidOf(root.args[X.search.t]);
  checkBalance(rs, m);
  rs.cur = { id: root.id, n: rs.searches.length + 1, first: i, open: true, frames: new Map(), stack: [], entered: new Set(), lost: new Set(), hit: null, amount: 0, ret: null, flows: new Map(m.edges.map((e) => [e.id, e.flow])) };
  rs.searches = rs.searches.concat(rs.cur);
}

function enter(rs, c, fr, p, i, X) {
  const u = oidOf(fr.args[X.search.u]), k = p && p.chk;
  const f = { id: fr.id, u, parent: p ? p.id : null, from: p ? p.u : null, line: null, mode: 'enter', chk: null, got: null, can: k ? Math.min(p.can, k.room) : p ? p.can : Infinity, had: p ? p.can : Infinity, eid: k ? k.id : null, back: !!k && k.back };
  // Again, while it is on the path: without `visited` the search goes round for ever.
  for (let q = p; q && !f.again; q = c.frames.get(q.parent)) f.again = q.u === u;
  c.frames.set(fr.id, f);
  c.entered.add(u);
  push(X.F.J.vertex, u, i);
  X.F.J.call.set(String(fr.id), i);
  if (u !== rs.sink) return;
  f.mode = 'sink';
  const way = [];
  for (let q = f; q; q = c.frames.get(q.parent)) way.unshift(q);
  c.hit = way.map(hopOf);
  c.amount = f.can;
}
const hopOf = (f) => ({ oid: f.u, id: f.id, can: f.can, eid: f.eid, back: f.back });

// A step in the innermost call of the search.
function inFrame(rs, f, st, m, X) {
  const was = f.line, after = X.search.heads.get(was), o = X.search.edgeAt(st, st.stack[st.stack.length - 1]);
  f.line = st.line;
  if (!after) return;
  const hop = after.has(st.line) && o ? m.hops.get(o) : null;
  if (!hop) { if (!after.has(st.line)) f.mode = 'leave'; return; }
  const e = m.edgeById.get(hop.id), v = hop.back ? e.u : e.v, room = hop.back ? e.flow : e.cap - e.flow;
  const c = rs.cur, on = c.stack.some((x) => x.u === v);
  rs.checks++;
  f.mode = 'check';
  f.got = null;
  f.chk = { id: hop.id, back: hop.back, v, room, flow: e.flow, cap: e.cap, outcome: room < 1e-9 ? 'none' : on ? 'path' : c.entered.has(v) ? 'dead' : 'go' };
}

// A call of the search returns: did it get to the sink?
function leave(c, f, value, m) {
  const x = value === true ? c.amount : isNum(value) ? numOf(value) : 0;
  f.ret = x;
  const p = c.frames.get(f.parent);
  if (!p) { c.ret = x; return; }
  if (!p.chk) return;
  p.got = x;
  p.mode = x > 0 ? 'fill' : 'back';
  if (x > 0) p.fill = { from: m.edgeById.get(p.chk.id).flow };
  else c.lost = new Set(c.lost).add(p.chk.id);
}

function closeSearch(rs, m) {
  const c = rs.cur;
  c.open = false;
  if (c.ret === null) c.ret = c.hit ? c.amount : 0;
  if (!(c.ret > 0)) rs.cut = ownPath(m, rs.source, rs.sink) ? { missed: ownPath(m, rs.source, rs.sink) } : cutOf(m, rs.source);
}

// The run is over: all rules.
function finish(rs, m, value) {
  rs.done = true;
  rs.value = isNum(value) ? numOf(value) : null;
  rs.total = m.byOid.has(rs.sink) ? into(m, rs.sink) : 0;
  rs.flows = new Map(m.edges.map((e) => [e.id, e.flow]));
  rs.caps = new Map(m.edges.map((e) => [e.id, e.cap]));
  if (!rs.searches.length) return;
  checkBalance(rs, m);
  const way = m.byOid.has(rs.sink) ? ownPath(m, rs.source, rs.sink) : null;
  if (way) {
    const e = way.slice(1).find((h) => h.back && (m.edgeById.get(h.eid).stuck || !(m.edgeById.get(h.eid).takes > 1e-9)));
    rs.bad3 = { way, locked: e ? e.eid : null };
  } else if (rs.value !== null && !same(rs.value, rs.total)) rs.bad3 = { value: rs.value, total: rs.total };
}

// Maps and lists in a view are never changed in place: every step keeps its own.
function viewOf(rs) {
  const c = rs.cur, f = rs.f;
  return {
    fn: rs.call.fn, args: plain(rs.call.args), phase: rs.phase, source: rs.source, sink: rs.sink, done: rs.done, value: rs.value, total: rs.total, flows: rs.flows, caps: rs.caps,
    searches: rs.searches.map((s) => ({ n: s.n, first: s.first, add: s.open ? null : s.ret })),
    n: c ? c.n : 0, open: !!c && c.open, ret: c ? c.ret : null, hit: c ? c.hit : null, amount: c ? c.amount : 0, path: !c ? [] : c.hit || (c.open ? c.stack.map(hopOf) : []), lost: c ? c.lost : new Set(), entered: new Set(c ? c.entered : []), was: c ? c.flows : null,
    f: f && { ...f }, checks: rs.checks, cut: rs.cut, bad1: rs.bad1, bad2: rs.bad2, bad3: rs.bad3, even: rs.even !== false, runs: rs.runs.slice(),
  };
}

// One step of min_cut(): the edge it looks at.
function stepCut(cs, st, m, heads, edgeOf) {
  const t = top(st);
  const out = { ...cs, done: (st.ret || []).some((r) => r.id === cs.call.id) };
  if (t.id !== cs.call.id) return out;
  const o = heads.get(cs.line)?.has(st.line) ? edgeOf(st) : null;
  if (o && m.hops.has(o)) out.eid = m.hops.get(o).id;
  out.line = st.line;
  return out;
}

export const graphFound = (F) => !!F.schema && F.first >= 0;

/* ---------- one view model per step ---------- */

const PIPE = 15;   // px: the widest pipe

export function frameAt(F, i) {
  const rec = F.recs[i];
  if (!rec || !rec.model) return null;
  const S = F.schema, m = rec.model, run = rec.run, R = run || rec.lastRun, f = run ? run.f : null;
  const out = {
    model: m, layout: F.layout, textOnly: F.textOnly, states: new Map(), vclass: new Map(), edgeMarks: new Map(), badges: new Map(), halos: [], against: new Set(), pipes: new Map(),
    startOid: null, dimCols: !!R && !!R.source && R.source !== F.start, colNote: F.colNote, pathRow: null, searches: null, table: null, rules: null, counters: null,
    banner: null, caption: '', jumps: F.J, graphName: S.graphName, schema: S, live: !!run, fnName: R ? R.fn : null, args: R ? R.args : [],
  };
  const known = !!R && m.byOid.has(R.source) && m.byOid.has(R.sink);

  // Pipes (Q11).
  for (const e of m.edges) {
    const width = Math.max(3, F.maxCap ? (PIPE * Math.min(e.cap, F.maxCap)) / F.maxCap : 3);
    const share = e.cap > 0 ? Math.min(1, Math.max(0, e.flow / e.cap)) : 0;
    out.pipes.set(e.id, { width, inside: share ? Math.max(1.6, width * share) : 0, cls: [full(e) && e.cap > 0 ? 'ff-full' : '', run && rec.changed.has(e.id) ? 'ff-pulse' : ''].join(' ').trim() });
  }

  // Vertices and edges: the path, dead ends, the edge being checked (Q4, Q13, Q14).
  const over = !!R && (!run || run.done || run.phase === 'between' || run.phase === 'next') && R.cut && !R.cut.missed ? R.cut : null;
  if (R) {
    const way = run && !run.done && !over ? run.path : [];
    for (const { oid: o } of m.verts) out.states.set(o, (over ? over.side.has(o) : run && !run.done && run.entered.has(o)) ? 'finished' : 'plain');
    for (const h of way) {
      out.states.set(h.oid, 'active');
      if (h.oid !== R.sink) out.badges.set(h.oid, fmt(h.can));
    }
    if (f) out.states.set(f.u, 'current');
    if (run && !run.done && !over) for (const id of run.lost) out.edgeMarks.set(id, 'lost');
    for (const h of way) if (h.eid) {
      out.edgeMarks.set(h.eid, h.back ? 'undo' : 'tree');
      if (h.back) out.against.add(h.eid);
    }
    if (f && f.chk && f.mode === 'check') {
      out.edgeMarks.set(f.chk.id, f.chk.back ? 'undocheck' : 'check');
      if (f.chk.back) out.against.add(f.chk.id); else out.against.delete(f.chk.id);
    }
    if (over) {
      for (const id of over.eids) if (m.edgeById.has(id)) out.edgeMarks.set(id, 'cut');
      out.halos = [{ oids: [...over.side], edges: m.edges.filter((e) => over.side.has(e.u) && over.side.has(e.v)).map((e) => e.id), cls: 'ff-side' }];
    }
    if (rec.cut && rec.cut.eid && !rec.cut.done) out.edgeMarks.set(rec.cut.eid, 'check');
    if (known) {
      out.startOid = R.source;
      out.vclass.set(R.sink, 'ff-sink');
      out.badges.set(R.sink, `in ${fmt(into(m, R.sink))}`);
      out.counters = { flow: fmt(into(m, R.sink)), searches: R.searches.length, checks: R.checks };
      if (R.searches.length) out.rules = rulesOf(m, R, run);
      out.pathRow = run && !run.done ? pathRow(m, run) : null;
      out.searches = { items: R.searches.map((s) => ({ n: s.n, first: s.first, add: s.add, state: s.add === null ? 'now' : s.add > 0 ? 'taken' : 'none' })), flow: fmt(into(m, R.sink)), past: !run };
    }
  }
  out.table = m.edges.map((e) => rowOf(m, e, rec, R, run, f));
  if (rec.error) {
    const k = missingKey(m, rec.error);
    out.banner = k !== null ? `${k} is not in ${S.graphName}.${S.vertsAttr || 'vertices'} (${m.verts.map((v) => v.key).join(', ')})` : `${rec.error.fn}() raised ${rec.error.exc}${whyFailed(rec.error)}`;
  } else if (f && i === F.steps.length - 1 && run.path.length > m.verts.length) {
    const twice = run.path.find((h, k) => run.path.findIndex((x) => x.oid === h.oid) < k);
    out.banner = `The trace stopped at ${run.path.length} nested calls: ${keyOf(m, twice.oid)} was entered again while it was still on the path, so the recursion never ends (Python would raise RecursionError: maximum recursion depth exceeded).`;
  }
  out.caption = caption(F, rec, m);
  return out;
}

const MAX_CHIPS = 14;

// The path being built, with what it can carry at each vertex (Q2).
function pathRow(m, run) {
  const all = run.path.map((h, k) => ({ key: keyOf(m, h.oid), id: h.id, can: fmt(h.can), back: h.back, top: !!run.f && run.f.id === h.id, hop: k ? hopText(m, run.path[k - 1].oid, h) : '' }));
  const end = run.path[run.path.length - 1];
  const tight = end ? run.path.findIndex((h, k) => k > 0 && h.can === end.can) : -1;
  all.forEach((x, k) => { x.tight = k === tight; });
  const fold = all.length - MAX_CHIPS;
  return {
    items: fold > 0 ? [...all.slice(0, 4), { fold }, ...all.slice(4 + fold)] : all,
    none: !!run.n && !run.open,
    can: tight > 0 ? `${run.hit ? 'carries' : 'can carry'} ${fmt(end.can)} (tightest: ${all[tight].hop})` : '',
  };
}

// One edge in the table: what it carries, the room left, what can be taken back (Q16).
function rowOf(m, e, rec, R, run, f) {
  const c = f && f.chk && f.chk.id === e.id && f.mode !== 'leave' ? f.chk : null;
  const was = run && !run.done && run.was ? run.was.get(e.id) : undefined;
  const delta = was === undefined || same(was, e.flow) ? 0 : e.flow - was;
  const filling = !!f && f.mode === 'fill' && !!c;
  return {
    id: e.id, u: keyOf(m, e.u), v: keyOf(m, e.v), flow: fmt(e.flow), cap: fmt(e.cap), room: fmt(e.cap - e.flow), full: full(e), takes: e.takes === null ? '–' : fmt(e.takes),
    delta: same(delta, 0) ? '' : `${delta > 0 ? '+' : '−'}${fmt(Math.abs(delta))}`,
    look: c ? (c.back ? 'takes' : 'room') : rec.cut && rec.cut.eid === e.id && !rec.cut.done ? 'cut' : null,
    changed: rec.changed.has(e.id) && !!run, odd: e.takes !== null && !filling && !!R && R.searches.length > 0 && !same(e.takes, e.flow),
    inCut: !!R && !!R.cut && !R.cut.missed && (!run || run.done || run.phase === 'between') && R.cut.eids.includes(e.id),
  };
}

function rulesOf(m, R, run) {
  const K = (o) => keyOf(m, o);
  const pause = run && !R.bad2 && !R.even;
  const x = R.bad1, y = R.bad2, z = R.bad3;
  return [
    { n: 1, ok: !x, text: x ? `0 ≤ flow ≤ capacity — ${K(x.u)} → ${K(x.v)} carries ${fmt(x.flow)}, ${x.flow < 0 ? 'less than nothing' : `but its capacity is ${fmt(x.cap)}`}` : '0 ≤ flow ≤ capacity' },
    { n: 2, ok: y ? false : pause ? null : true, text: y ? `flow in = flow out — ${fmt(y.in)} into ${K(y.v)}, but ${fmt(y.out)} out of it` : pause ? 'paused (filling the path)' : 'flow in = flow out' },
    { n: 3, ok: z ? false : R.done ? true : null, text: z ? (z.way ? `no path left — ${wayText(m, z.way, '~>')} still has room${z.locked ? `: the flow on ${hopText(m, null, { eid: z.locked })} cannot be taken back` : ''}` : `no path left, and all is counted — it returns ${fmt(z.value)}, but ${fmt(z.total)} flows into ${K(R.sink)}`) : R.done ? 'no path left' : 'at the end: no path left' },
  ];
}

/* ---------- captions (Q5, Q6, Q8) ---------- */

const BACK = '~&gt;';
// The edge a path takes: along the arrow, or backwards. `from` is where it starts.
function hopText(m, from, h) {
  const e = m.edgeById.get(h.eid);
  if (!e) return from ? `${keyOf(m, from)} → ${keyOf(m, h.oid)}` : '?';
  return h.back ? `${keyOf(m, e.v)} ~> ${keyOf(m, e.u)}` : `${keyOf(m, e.u)} → ${keyOf(m, e.v)}`;
}
const wayText = (m, way, back = BACK) => way.map((h, k) => `${k ? ` ${h.back ? back : '→'} ` : ''}${back === BACK ? esc(keyOf(m, h.oid)) : keyOf(m, h.oid)}`).join('');
const missingKey = (m, e) => plain(e.args).slice(0, e.kind === 'run' ? 2 : Math.min(2, e.args.length)).map(keyText).find((k) => !m.byOid.has(`v${k}`)) ?? null;
function whyFailed(e) {
  const xs = plain(e.args);
  if (e.kind === 'run' && xs.length > 1 && xs[0] === xs[1]) return ': the source and the sink are the same vertex';
  return xs.some((x) => typeof x === 'number' && x < 0) ? ': a capacity cannot be negative' : '';
}

function checkText(m, R) {
  const f = R.f, c = f.chk, e = m.edgeById.get(c.id), K = (o) => esc(keyOf(m, o));
  const u = K(f.u), v = K(c.v), real = `${K(e.u)} → ${K(e.v)}`;
  const me = c.back ? `${u} ${BACK} ${v}, backwards` : real;
  if (c.outcome === 'none') {
    return c.back ? `${me}: nothing flows along ${real}, so there is <b>nothing to take back</b>.`
      : c.cap > 0 ? `${me} is <b>full</b> (${fmt(c.flow)}/${fmt(c.cap)}): no room.` : `${me} has capacity 0: no room, ever.`;
  }
  const has = c.back ? `${real} carries ${fmt(c.flow)}, so up to <b>${fmt(c.room)}</b> can be <b>taken back</b>` : `room ${fmt(c.cap)} − ${fmt(c.flow)} = <b>${fmt(c.room)}</b>`;
  if (c.outcome === 'path') return `${me}: ${has}, but ${v} is <b>already on the path</b>. ${c.id === f.eid ? 'It has just come through that pipe' : 'It would go round in a cycle'}.`;
  if (c.outcome === 'dead') return `${me}: ${has}, but ${v} is <b>a dead end</b>: this search has tried it already.`;
  return `${me}: ${has}, and ${v} is ${c.v === R.sink ? 'the sink' : 'new'}, so <b>go on</b>. The path can then carry min(${fmt(f.can)}, ${fmt(c.room)}) = <b>${fmt(Math.min(f.can, c.room))}</b>.`;
}

function fillText(m, R) {
  const f = R.f, c = f.chk, e = m.edgeById.get(c.id), K = (o) => esc(keyOf(m, o)), real = `${K(e.u)} → ${K(e.v)}`;
  const a = fmt(f.got), from = f.fill.from;
  if (same(e.flow, from)) return `Back in ${K(f.u)}: the path got to the sink, so <b>${c.back ? `take ${a} back from` : `send ${a} along`}</b> ${real}.`;
  if (c.back) return `${real}: ${fmt(from)} − ${a} = <b>${fmt(e.flow)}</b> of ${fmt(e.cap)}. ${a} of its flow is <b>taken back</b>.`;
  return `${real}: ${fmt(from)} + ${a} = <b>${fmt(e.flow)}</b> of ${fmt(e.cap)}${full(e) ? ', now <b>full</b>' : ''}.${same(from, 0) && e.takes !== null && same(e.takes, e.flow) ? ' A later search can <b>take it back</b>.' : ''}`;
}

function searchText(m, R) {
  const f = R.f, K = (o) => esc(keyOf(m, o)), u = K(f.u);
  switch (f.mode) {
    case 'sink': {
      const at = R.hit.findIndex((h, k) => k > 0 && h.can === f.can);
      return `<b>Reached the sink.</b> ${wayText(m, R.hit)} can carry <b>${fmt(f.can)}</b>${at > 0 ? `, the room on its tightest edge ${esc(hopText(m, R.hit[at - 1].oid, R.hit[at]))}` : ''}. Now fill it, from ${u} back to ${K(R.source)}.`;
    }
    case 'check': return checkText(m, R);
    case 'fill': return fillText(m, R);
    case 'back': return `Back in ${u}: ${K(f.chk.v)} was ${f.chk.outcome === 'path' ? '<b>on the path</b> already' : '<b>a dead end</b>'}, so going there does not help. Try the next edge.`;
    case 'leave': return f.from ? `Every edge out of ${u} is tried and none leads on: ${u} is <b>a dead end</b>. Back to ${K(f.from)}.` : `Every edge out of ${u} is tried, and ${u} is the source: <b>there is no path</b>.`;
    default: {
      if (!f.from) return `Search ${R.n} starts at ${u}, the source. Nothing limits the path yet (∞).`;
      if (f.again) return `At ${u} <b>again</b>, though it is on the path already: to go on from here is to go round in a cycle.`;
      const me = esc(hopText(m, f.from, { oid: f.u, eid: f.eid, back: f.back }));
      return `At ${u}. The path ${wayText(m, R.path)} can ${f.can < f.had ? `carry <b>${fmt(f.can)}</b>: ${me} is its tightest edge now` : `still carry <b>${fmt(f.can)}</b>: ${me} has room enough`}.`;
    }
  }
}

// After a path that took flow back: who gets what from whom now (Q5).
function swapText(m, way, a) {
  const K = (o) => esc(keyOf(m, o)), n = fmt(a);
  return way.map((h, j) => {
    if (!j || !h.back) return '';
    const [u, v, p, q] = [way[j - 1], h, way[j - 2], way[j + 1]];
    if (p && q && !u.back && !q.back) return ` ${K(u.oid)} now gets ${n} from ${K(p.oid)} <b>instead of ${K(v.oid)}</b>, and ${K(v.oid)} sends its ${n} on to ${K(q.oid)}.`;
    return ` ${n} of the flow on ${K(v.oid)} → ${K(u.oid)} is <b>taken back</b>.`;
  }).join('');
}

// Why no more can get through (Q6).
function cutText(m, R) {
  const K = (o) => esc(keyOf(m, o)), cut = R.cut;
  if (cut.missed) return `Search ${R.n} found no path. But <b>there is one</b>: ${wayText(m, cut.missed)} still has room.`;
  const side = m.verts.filter((v) => cut.side.has(v.oid)).map((v) => esc(v.key)), es = cut.eids.map((id) => m.edgeById.get(id));
  const head = `Search ${R.n} found <b>no path</b>. It reached ${side.length === 1 ? `only ${side[0]}` : list(side, 'and')}`;
  if (!es.length) return `${head}, and <b>no edge leads out</b>: nothing can flow from ${K(R.source)} to ${K(R.sink)}.`;
  const one = es.length === 1;
  return `${head}. The only ${one ? 'edge' : 'edges'} out, ${list(es.map((e) => `${K(e.u)} → ${K(e.v)} (${fmt(e.cap)})`), 'and')}, ${one ? 'is' : 'are'} full: ${one ? '' : `${es.map((e) => fmt(e.cap)).join(' + ')} = `}<b>${fmt(cut.cap)}</b>, exactly the flow. So <b>no more can get through</b>: this is the min cut.`;
}

const cutList = (m, cut) => list(cut.eids.map((id) => m.edgeById.get(id)).map((e) => `${esc(keyOf(m, e.u))} → ${esc(keyOf(m, e.v))} (${fmt(e.cap)})`), 'and');

function summaryText(m, R) {
  const K = (o) => esc(keyOf(m, o)), edge = (id) => `${K(m.edgeById.get(id).u)} → ${K(m.edgeById.get(id).v)}`;
  const head = `The max flow from ${K(R.source)} to ${K(R.sink)} is <b>${fmt(R.value ?? R.total)}</b>`, s = `${head}, after ${searches(R.n)}.`;
  if (R.bad3) return `${s} But that is <b>wrong</b>: rule 3 is broken.`;
  if (R.bad1 || R.bad2) return `${s} But <b>rule ${R.bad1 ? 1 : 2} is broken</b>.`;
  const B = R.runs.filter((x) => x.source === R.source && x.sink === R.sink && x.flows && !x.bad1 && !x.bad2 && !x.bad3).pop();
  if (B) {
    const wider = [...R.caps].find(([id, c]) => B.caps.has(id) && !same(c, B.caps.get(id)));
    if (wider) {
      const [id, c] = wider, up = R.total - B.total, how = `${edge(id)} got ${c > B.caps.get(id) ? 'wider' : 'narrower'}`, inCut = B.cut && B.cut.eids && B.cut.eids.includes(id);
      return `${s} ${same(up, 0) ? `No change: ${how}, but it was ${inCut ? 'in the min cut and another edge holds the flow back' : 'not in the min cut'}.` : `That is <b>${fmt(Math.abs(up))} ${up > 0 ? 'more' : 'less'}</b> than before: ${how}${inCut ? ', and it was <b>in the min cut</b>' : ''}.`}`;
    }
    const other = [...R.flows].find(([id, x]) => B.flows.has(id) && !same(x, B.flows.get(id)));
    if (same(R.total, B.total) && R.flows.size === B.flows.size) return `${head} <b>again</b>, after ${R.n === B.n ? searches(R.n) : `${R.n < B.n ? 'only ' : ''}${searches(R.n)} instead of ${B.n}`}.${other ? ` ${edge(other[0])} carries ${fmt(other[1])} now instead of ${fmt(B.flows.get(other[0]))}: the order of the edges changes the paths, <b>never the maximum</b>.` : ''}`;
  }
  if (!R.cut || R.cut.missed) return s;
  return R.cut.eids.length ? `${s} The min cut says why it cannot be more: ${cutList(m, R.cut)}, ${R.cut.eids.length > 1 ? 'all ' : ''}full.` : `${s} No edge leads from what ${K(R.source)} can reach to ${K(R.sink)}.`;
}

function runText(m, R) {
  const K = (o) => esc(keyOf(m, o));
  if (R.done && R.searches.length) return summaryText(m, R);
  if (R.phase === 'search') return searchText(m, R);
  if (!m.byOid.has(R.source) || !m.byOid.has(R.sink)) return R.sink ? `are ${esc(R.source.slice(1))} and ${esc(R.sink.slice(1))} in the graph?` : 'Max flow: how much can flow from the source to the sink at once?';
  const left = m.edges.filter((e) => !same(e.flow, 0)).length;
  if (R.source === R.sink) return 'The source and the sink have to be <b>two different</b> vertices.';
  if (R.phase === 'next') return `<b>Search ${R.n + 1}</b>: is there ${R.n ? 'another' : 'a'} path from ${K(R.source)} to ${K(R.sink)} with <b>room on every edge</b>?${!R.n && left ? ` But ${plural(left, 'pipe')} still carr${left === 1 ? 'ies' : 'y'} <b>the flow of the last run</b>.` : ''}`;
  if (R.phase === 'between') return R.ret > 0 ? `Search ${R.n} sent <b>${fmt(R.ret)}</b> along ${R.hit ? wayText(m, R.hit) : 'a path'}.${R.hit ? swapText(m, R.hit, R.ret) : ''} The flow into ${K(R.sink)} is now <b>${fmt(into(m, R.sink))}</b>.` : cutText(m, R);
  if (left) return `A new run forgets the old flow: <b>${plural(left, 'pipe')}</b> left to empty.`;
  return `How much can flow <b>from ${K(R.source)} to ${K(R.sink)}</b> at once, if no pipe carries more than its capacity? All pipes start empty.`;
}

function cutCaption(m, cs, R) {
  const K = (o) => esc(keyOf(m, o)), side = R.cut.side, e = m.edgeById.get(cs.eid);
  const names = (yes) => list(m.verts.filter((v) => side.has(v.oid) === yes).map((v) => esc(v.key)), 'and');
  if (cs.done) return R.cut.eids.length ? `The min cut: ${cutList(m, R.cut)}. Together ${R.cut.eids.length > 1 ? `${R.cut.eids.map((id) => fmt(m.edgeById.get(id).cap)).join(' + ')} = ` : ''}<b>${fmt(R.cut.cap)}</b>, and the max flow is ${fmt(R.total)}: always <b>the same number</b>.` : 'The min cut is empty: no edge leads across.';
  if (!e) return `Which edges lead <b>across</b>, from what the last search reached (${names(true)}) to the rest (${names(false)})?`;
  const me = `${K(e.u)} → ${K(e.v)}: `, x = side.has(e.u), y = side.has(e.v);
  if (x && !y) return `${me}${K(e.u)} was reached, ${K(e.v)} was not, so it is <b>in the cut</b>. It is full: ${fmt(e.flow)}/${fmt(e.cap)}.`;
  if (x && y) return `${me}both ends were reached, so it does not lead across.`;
  if (y) return `${me}it leads <b>back</b>, from the far side, so it does not count. It carries ${fmt(e.flow)}${same(e.flow, 0) ? ': flow that comes back would have been wasted' : ''}.`;
  return `${me}neither end was reached, so it does not lead across.`;
}

function buildText(rec, m) {
  const n = rec.note, K = (o) => b(keyOf(m, o));
  if (!n) return null;
  if (n.verts) return `add vertex ${n.verts.map(b).join(', ')} — no edges yet.`;
  if (n.wider) {
    const e = n.wider, up = e.cap > n.was, cut = rec.lastRun && rec.lastRun.cut;
    return `${K(e.u)} → ${K(e.v)} can now carry <b>${fmt(e.cap)}</b> instead of ${fmt(n.was)}. ${!cut || !cut.eids ? '' : cut.eids.includes(e.id) ? `It is in the min cut, so ${up ? 'more may get through' : 'less gets through'}.` : up ? 'It is not in the min cut, so that will not help.' : ''}`;
  }
  if (n.turned) {
    const ways = (m.adj.get(n.turned) || []).map((o) => m.hops.get(o)).filter((h) => h && !h.back).map((h) => esc(keyOf(m, m.edgeById.get(h.id).v)));
    return `a search now tries the edges out of ${b(keyOf(m, n.turned))} in another order${ways.length > 1 ? `: first to ${ways.join(', then ')}` : ''}.`;
  }
  const e = m.edgeById.get(n.edge.id) || n.edge, pair = m.edges.some((x) => x.u === e.v && x.v === e.u && x.id !== e.id);
  return `add edge ${K(e.u)} → ${K(e.v)}, capacity ${fmt(e.cap)}.${e.u === e.v ? ' A self-loop: flow along it gets nowhere.' : pair ? ' Now there is one <b>each way</b>: two pipes, each with a backward edge.' : n.first && e.takes !== null ? ` With it comes a <b>backward edge</b>, ${K(e.v)} ${BACK} ${K(e.u)}: it carries nothing, but lets a search take flow back later.` : ''}`;
}

function caption(F, rec, m) {
  const S = F.schema, R = rec.lastRun;
  if (rec.error) {
    const e = rec.error, k = missingKey(m, e), call = `<b>${esc(e.fn)}(${plain(e.args).map((x) => esc(num(x))).join(', ')})</b>`;
    return k !== null ? `${call}: ${esc(k)} is not in ${esc(S.graphName)}.${esc(S.vertsAttr || 'vertices')} → <b>${esc(e.exc)}</b>.` : `${call} raises <b>${esc(e.exc)}</b>${whyFailed(e)}.`;
  }
  if (rec.run) return runText(m, rec.run);
  if (rec.cut && R && R.cut && !R.cut.missed) return cutCaption(m, rec.cut, R);
  const bt = buildText(rec, m);
  if (bt) return bt;
  if (R) return R.failed ? `last run: stopped by ${esc(R.failed)}.` : R.done ? `last run: ${summaryText(m, R)}` : 'the last run did not finish.';
  if (F.noRun) return 'To see the searches, call a max_flow(source, sink) that looks for each path with a dfs that calls itself.';
  return `graph: ${plural(m.verts.length, 'vertex')}, ${plural(m.edges.length, 'edge')}.`;
}
