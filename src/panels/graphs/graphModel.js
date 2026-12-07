/* ═══════════════ Graph model (2026-12-04 BFS / DFS designs) ═══════════════
   Pure, no DOM: finds a class-style graph in runner.py steps and reads it
   back, for bfsFacts.js and dfsFacts.js.

   The graph is found by SHAPE: an object whose dict (or list) attribute holds
   vertex objects of one class, each with a list of edge objects that point
   back at a vertex (Edge.v) — or of vertex objects directly. Names only break
   ties and find the traversal fields (visited / distance / previous, and the
   DFS discovered / finished times and edge kind). Every object the tracer
   saw is kept in a `world` (oid → latest node), so a vertex keeps its state
   on steps where the graph itself is out of scope. */

import { escapeHtml } from '../../utils.js';
import { isRef, attrsOf, py } from '../kits/traceKit.js';

export const VERTS_NAMES = ['vertices', 'graph', 'adj', 'nodes', 'adjacency', 'vertex_map', 'verts'];
export const EDGES_NAMES = ['edges', 'neighbours', 'neighbors', 'adj', 'out', 'adjacent', 'connections', 'links'];
export const KEY_NAMES = ['key', 'name', 'id', 'label', 'value', 'val'];
export const VISITED_NAMES = ['visited', 'seen', 'discovered', 'marked'];
export const DIST_NAMES = ['distance', 'dist', 'd', 'level', 'depth'];
export const PREV_NAMES = ['previous', 'parent', 'prev', 'pred', 'predecessor', 'came_from'];
export const TARGET_NAMES = ['v', 'to', 'dest', 'target', 'end', 'dst', 'head'];
export const DISC_NAMES = ['discovered', 'disc', 'd', 'entered', 'pre', 'tin', 'start_time'];
export const FIN_NAMES = ['finished', 'fin', 'f', 'finish', 'post', 'tout', 'end_time'];
export const KIND_NAMES = ['kind', 'type', 'edge_type', 'category', 'label'];
export const WEIGHT_NAMES = ['weight', 'cost', 'w', 'length'];
export const CUR_NAMES = ['current', 'cur', 'curr', 'u', 'node', 'vertex', 's'];
export const NB_NAMES = ['neighbour', 'neighbor', 'nb', 'nbr', 'v', 'w', 'nxt', 'next_vertex', 'child', 'adj'];
export const PATH_NAMES = ['path', 'route'];
export const WALK_NAMES = ['vertex', 'v', 'node', 'cur', 'current', 'x', 'u'];
export const ORDER_NAMES = ['order', 'visit_order', 'result', 'res', 'traversal', 'out'];
export const first = (names, has) => names.find(has);
export const esc = (x) => escapeHtml(String(x));
export const b = (x) => `<b>${esc(x)}</b>`;
export const plural = (n, w) => `${n} ${n === 1 ? w : w === 'vertex' ? 'vertices' : `${w}s`}`;
export const keyText = (k) => (typeof k === 'string' ? k : py(k, 12));

/* ---------- the world: every object the tracer has shown so far ---------- */

// An object met deep in the diagram arrives with its far links cut to "…";
// those slots keep what the world already knew (a nearer sighting).
export const CUT = '…';
export function patch(old, node) {
  if (!old || old.t !== node.t || old.cls !== node.cls || !node.items.some((it) => it === CUT || (Array.isArray(it) && it[1] === CUT))) return node;
  const was = new Map(old.items.filter(Array.isArray));
  const items = node.items.map((it, k) => {
    if (it === CUT) return old.items[k] !== undefined ? old.items[k] : it;
    if (Array.isArray(it) && it[1] === CUT && was.has(it[0])) return [it[0], was.get(it[0])];
    return it;
  });
  return { ...node, items };
}

export function merge(world, step) {
  const nodes = step.mem && step.mem.nodes;
  if (nodes) for (const oid in nodes) world.set(oid, patch(world.get(oid), nodes[oid]));
}
export const refOid = (x) => (isRef(x) ? String(x.ref) : null);
const valuesOf = (n) => (n.t === 'dict' ? n.items.filter(Array.isArray).map((it) => it[1]) : n.items.filter((x) => !(x && x.more)));

// Find the graph's schema in the final world (the graph is at its largest).
export function findSchema(world) {
  let best = null;
  for (const [oid, node] of world) {
    if (!node || node.t !== 'inst') continue;
    for (const [attr, val] of attrsOf(node)) {
      const c = world.get(refOid(val) || '');
      if (!c || (c.t !== 'dict' && c.t !== 'list')) continue;
      const vals = valuesOf(c);
      if (!vals.length || !vals.every(isRef)) continue;
      const vs = vals.map((r) => world.get(String(r.ref)));
      if (!vs.every((v) => v && v.t === 'inst' && v.cls === vs[0].cls) || vs[0].cls === node.cls) continue;
      const score = vs.length + (VERTS_NAMES.includes(attr) ? 1000 : 0);
      if (!best || score > best.score) best = { score, graphOid: oid, graphCls: node.cls, vertsAttr: attr, vCls: vs[0].cls, vOids: vals.map((r) => String(r.ref)) };
    }
  }
  if (!best) return null;
  // The edge list: a list attribute of the vertices whose items are edge
  // objects pointing at a vertex, or vertices themselves.
  const vNodes = best.vOids.map((o) => world.get(o));
  const vAttrs = attrsOf(vNodes[0]);
  let edgesAttr = null, eCls = null;
  for (const name of [...EDGES_NAMES.filter((n) => vAttrs.has(n)), ...vAttrs.keys()]) {
    let isList = false, kind = null;
    for (const vn of vNodes) {
      const l = world.get(refOid(attrsOf(vn).get(name)) || '');
      if (!l || l.t !== 'list') { isList = false; break; }
      isList = true;
      for (const it of l.items) {
        const e = world.get(refOid(it) || '');
        if (!e || e.t !== 'inst') continue;
        if (e.cls === best.vCls) kind = kind || 'direct';
        else if ([...attrsOf(e).values()].some((a) => world.get(refOid(a) || '')?.cls === best.vCls)) { kind = 'edge'; eCls = e.cls; }
      }
    }
    if (isList && (kind || EDGES_NAMES.includes(name))) { edgesAttr = name; best.direct = kind === 'direct'; break; }
  }
  if (!edgesAttr) return null;
  best.edgesAttr = edgesAttr;
  best.eCls = eCls;
  const has = (n) => vAttrs.has(n);
  best.keyAttr = first(KEY_NAMES, has) || null;
  best.visitedAttr = first(VISITED_NAMES, has) || null;
  best.distAttr = first(DIST_NAMES, has) || null;
  best.prevAttr = first(PREV_NAMES, has) || null;
  // DFS times (CLRS v.d / v.f): `d` only when `f` is there too, else it is a distance.
  best.finAttr = first(FIN_NAMES, has) || null;
  best.discAttr = first(DISC_NAMES.filter((n) => n !== 'd' || best.finAttr === 'f'), has) || null;
  if (best.visitedAttr === best.discAttr) best.visitedAttr = null;
  if (best.distAttr === best.discAttr) best.distAttr = null;
  if (eCls) {
    // Target: a vertex attribute named like one, else the last vertex attribute.
    for (const [, node] of world) {
      if (!node || node.t !== 'inst' || node.cls !== eCls) continue;
      const ea = attrsOf(node);
      const vRefs = [...ea].filter(([, a]) => world.get(refOid(a) || '')?.cls === best.vCls).map(([k]) => k);
      best.targetAttr = TARGET_NAMES.find((n) => vRefs.includes(n)) || vRefs[vRefs.length - 1];
      best.weightAttr = WEIGHT_NAMES.find((n) => ea.has(n) && typeof ea.get(n) === 'number') || null;
      best.kindAttr = KIND_NAMES.find((n) => ea.has(n)) || null;
      break;
    }
  }
  return best;
}

// The graph as of this world: vertices in insertion order with their edges.
export function modelOf(world, S) {
  const g = world.get(S.graphOid);
  if (!g) return null;
  const cont = world.get(refOid(attrsOf(g).get(S.vertsAttr)) || '');
  if (!cont) return null;
  const pairs = cont.t === 'dict'
    ? cont.items.filter(Array.isArray).map(([k, r]) => [k, refOid(r)])
    : cont.items.map((r) => [null, refOid(r)]);
  const verts = [];
  const byOid = new Map();
  for (const [dk, oid] of pairs) {
    const vn = oid && world.get(oid);
    if (!vn || vn.t !== 'inst') continue;
    const a = attrsOf(vn);
    const key = S.keyAttr && a.has(S.keyAttr) ? a.get(S.keyAttr) : dk;
    const v = {
      oid, key: keyText(key),
      visited: S.visitedAttr ? a.get(S.visitedAttr) === true : null,
      distance: S.distAttr ? a.get(S.distAttr) : undefined,
      prev: S.prevAttr ? refOid(a.get(S.prevAttr)) : null,
      disc: S.discAttr ? a.get(S.discAttr) : undefined,
      fin: S.finAttr ? a.get(S.finAttr) : undefined,
      edges: [],
    };
    const l = world.get(refOid(a.get(S.edgesAttr)) || '');
    for (const [n, it] of ((l && l.items) || []).entries()) {
      const eo = refOid(it);
      if (!eo) continue;
      if (S.direct) { v.edges.push({ id: `${oid}>${eo}#${n}`, to: eo, w: null }); continue; }
      const en = world.get(eo);
      if (!en || en.t !== 'inst') continue;
      const ea = attrsOf(en);
      const to = refOid(ea.get(S.targetAttr));
      if (to) v.edges.push({ id: `e${eo}`, to, w: S.weightAttr ? ea.get(S.weightAttr) : null, kind: S.kindAttr ? ea.get(S.kindAttr) : undefined });
    }
    verts.push(v);
    byOid.set(oid, v);
  }
  return { verts, byOid };
}

export const rootsOf = (step) => (step.mem && step.mem.roots) || {};
export const top = (step) => step.stack[step.stack.length - 1];
export const argOf = (frame) => {
  const e = Object.entries(frame.args || {}).find(([k]) => k !== 'self');
  return e ? e[1] : undefined;
};

export const TEXT_ONLY_OVER = 40;   // vertices: past this the pane shows the table only

/* ---------- shared steps: building, path walks, a missing start ---------- */

// Graph building: what changed since the last step, or null for nothing.
export function buildNoteOf(prevModel, model) {
  if (!model) return null;
  const pv = prevModel ? new Set(prevModel.verts.map((v) => v.oid)) : new Set();
  const pe = prevModel ? new Set(prevModel.verts.flatMap((v) => v.edges.map((e) => e.id))) : new Set();
  const nv = model.verts.filter((v) => !pv.has(v.oid));
  const ne = model.verts.flatMap((v) => v.edges.filter((e) => !pe.has(e.id)).map((e) => ({ from: v, e })));
  if (nv.length) return { kind: 'vertex', keys: nv.map((v) => v.key) };
  if (!ne.length) return null;
  const { from, e } = ne[ne.length - 1];
  const to = model.byOid.get(e.to);
  const back = to && to.edges.some((x) => x.to === from.oid);
  return { kind: 'edge', from: from.key, to: to ? to.key : '?', self: e.to === from.oid, back, w: e.w };
}

export function buildCaption(n) {
  if (n && n.kind === 'vertex') return `add vertex ${n.keys.map(b).join(', ')} — no edges yet.`;
  if (n && n.kind === 'edge') {
    let s = `add edge ${b(n.from)} → ${b(n.to)}${n.w !== null && n.w !== undefined ? ` (weight ${esc(n.w)})` : ''}`;
    if (n.self) s += ': a self-loop';
    else if (n.back) s += `: ${esc(n.to)} → ${esc(n.from)} exists too, so the pair is drawn as two curved arrows`;
    return s + '.';
  }
  return null;
}

// One step of a path_to-like call (a local list named path, walked back
// along previous): ps = { call, path, walk, event } carried between steps.
export function trackPath(ps, st, model, i) {
  const call = ps.call;
  const t = top(st);
  const roots = rootsOf(st);
  const inner = t && t.id === call.id;
  if (inner && Array.isArray(st.locals[call.pathName])) {
    const p = st.locals[call.pathName].map((x) => (isRef(x) ? (model?.byOid.get(String(x.ref))?.key ?? '?') : keyText(x)));
    if (p.length > ps.path.length) ps.event = 'append';
    else if (p.length > 1 && p.join() !== ps.path.join() && [...p].reverse().join() === ps.path.join()) ps.event = 'reverse';
    ps.path = p;
  }
  if (inner) {
    const w = WALK_NAMES.map((n) => refOid(roots[n])).find((o) => o && model && model.byOid.has(o));
    if (w) ps.walk = w;
  }
  return { call, path: ps.path, walk: ps.walk, event: ps.event, target: keyText(call.arg), done: call.end === i, ret: call.ret };
}

// Fewest-edges route from a to z (for the path_to comparison, Q12), or null.
export function shortest(model, a, z) {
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

// "Z is not in g.vertices (keys: A–H)".
export function missingBanner(S, m, key) {
  const keys = m.verts.map((v) => v.key);
  return `${key} is not in ${S.graphName}.${S.vertsAttr} (keys: ${keys.length > 6 ? `${keys[0]}–${keys[keys.length - 1]}` : keys.join(', ')})`;
}

/* ---------- readable rows (2026-12-04 Dijkstra follow-up) ---------- */

// Grid geometry in column widths, matching kits/graphDraw.js (COL_W 112,
// ROW_H 76, REST_GAP 36, vertex radius 17).
const ROW_Y = 76 / 112, REST_X = 36 / 112, CLEAR = 30 / 112;
const ptSeg = (p, a, z) => {
  const dx = z.x - a.x, dy = z.y - a.y, l2 = dx * dx + dy * dy || 1;
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / l2));
  return Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy);
};
const cross = (a, b, c) => (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
const crosses = (a, b, c, d) => cross(a, b, c) * cross(a, b, d) < 0 && cross(c, d, a) * cross(c, d, b) < 0;

// Keep each vertex's column, move it between rows so that straight arrows
// miss other vertices, cross little and never leave one vertex almost on top
// of another; tree edges ("u>v" in `tree`) weigh more so the tree reads
// straight. Local search from the layout's own rows; the pane is table-only
// past 40 vertices, so the graphs here are small.
export function untangleRows(model, L, tree = new Set()) {
  const oids = [...L.pos.keys()];
  if (oids.length < 3) return L;
  const segs = [];
  const seen = new Set();
  for (const v of model.verts) for (const e of v.edges) {
    if (e.to === v.oid || !L.pos.has(v.oid) || !L.pos.has(e.to)) continue;
    const k = [v.oid, e.to].sort().join('|');
    const t = tree.has(`${v.oid}>${e.to}`);
    if (seen.has(k)) { if (t) segs.find((s) => s.k === k).tree = true; continue; }
    seen.add(k);
    segs.push({ k, a: v.oid, z: e.to, tree: t });
  }
  const rows = new Map(oids.map((o) => [o, L.pos.get(o).row]));
  const xy = (o) => { const p = L.pos.get(o); return { x: p.col + (p.unreached ? REST_X : 0), y: rows.get(o) * ROW_Y }; };
  const cost = () => {
    const P = new Map(oids.map((o) => [o, xy(o)]));
    let c = 0;
    for (const s of segs) {
      const a = P.get(s.a), z = P.get(s.z);
      c += Math.hypot(z.x - a.x, z.y - a.y) * (s.tree ? 4 : 1);
      for (const o of oids) if (o !== s.a && o !== s.z && ptSeg(P.get(o), a, z) < CLEAR) c += 40;   // it would have to curve round o
    }
    for (let i = 0; i < segs.length; i++) for (let j = i + 1; j < segs.length; j++) {
      const s = segs[i], t = segs[j];
      const shared = [s.a, s.z].find((o) => o === t.a || o === t.z);
      if (!shared) { if (crosses(P.get(s.a), P.get(s.z), P.get(t.a), P.get(t.z))) c += 12; continue; }
      // Two arrows at one vertex almost on top of each other.
      const o = P.get(shared), p = P.get(s.a === shared ? s.z : s.a), q = P.get(t.a === shared ? t.z : t.a);
      const ang = Math.abs(Math.atan2(p.y - o.y, p.x - o.x) - Math.atan2(q.y - o.y, q.x - o.x));
      if (Math.min(ang, 2 * Math.PI - ang) < 0.26) c += 25;
    }
    return c + 4 * Math.max(...rows.values());
  };
  const maxRow = Math.max(L.rows, 3);
  let best = cost();
  for (let pass = 0; pass < 12; pass++) {
    let moved = false;
    for (const o of oids) {
      const col = L.pos.get(o).col, un = !!L.pos.get(o).unreached;
      const from = rows.get(o);
      for (let r = 0; r <= maxRow; r++) {
        if (r === from) continue;
        // The slot's owner (same column) swaps rows with it.
        const other = oids.find((x) => x !== o && rows.get(x) === r && L.pos.get(x).col === col && !!L.pos.get(x).unreached === un);
        rows.set(o, r); if (other) rows.set(other, from);
        const c = cost();
        if (c < best - 1e-9) { best = c; moved = true; break; }
        rows.set(o, from); if (other) rows.set(other, r);
      }
    }
    if (!moved) break;
  }
  // Drop empty rows.
  const used = [...new Set(rows.values())].sort((x, y) => x - y);
  const pos = new Map(oids.map((o) => [o, { ...L.pos.get(o), row: used.indexOf(rows.get(o)) }]));
  return { ...L, pos, rows: Math.max(1, used.length) };
}

/* ---------- layout: compact, by edges from a start (2026-12-07 Prim design, Q3) ---------- */

export function hopLayout(m, startOid) {
  const hops = new Map(), pos = new Map(), used = new Map(), tree = new Set();
  const q = startOid && m.byOid.has(startOid) ? [startOid] : [];
  if (q.length) hops.set(startOid, 0);
  for (let k = 0; k < q.length; k++) for (const e of m.byOid.get(q[k]).edges) {
    if (!hops.has(e.to) && m.byOid.has(e.to)) { hops.set(e.to, hops.get(q[k]) + 1); q.push(e.to); tree.add(`${q[k]}>${e.to}`); }
  }
  const put = (o, col, extra) => { const r = used.get(col) || 0; used.set(col, r + 1); pos.set(o, { col, row: r, ...extra }); };
  for (const o of q) put(o, hops.get(o));
  const levels = Math.max(-1, ...hops.values()) + 1;
  const rest = m.verts.map((v) => v.oid).filter((o) => !pos.has(o));
  for (const o of rest) put(o, levels, { unreached: true });
  const L = { pos, levels, hasRest: rest.length > 0, rows: Math.max(1, ...used.values()) };
  return m.verts.length > 40 ? L : untangleRows(m, L, tree);
}
