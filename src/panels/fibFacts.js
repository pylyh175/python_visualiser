/* ═══════════════ Fibonacci heap facts (2026-11-30 Fibonacci heap design) ═══════════════
   Pure trace analysis for panels/fibheap.js (no DOM). Nodes sit in circular
   doubly linked rings (left / right), one child pointer each:
   - analyseTables (hashShared) finds every heap instance and every call on it;
   - G[i]: every node's key / degree / mark / parent / child / left / right at
     step i, carried over from the last step that recorded it;
   - each call's OWN locals (the tracer shows every visible name, so a name
     counts only once the call binds or changes it), node / heap arguments;
   - freeze windows (Q16): link, cut, merge, each child promoted by
     extract_min, the minimum leaving the root ring;
   - struct[i] (Q5, Q18, Q19): each heap's root order and each node's child
     order, anchored on the previous step's leftmost node so the rows never
     rotate, held while a freeze window runs;
   - the chain of every top-level operation, work and potential (Q13, Q14, Q23).
   frameAt() builds the view model of one step.
   shortcut: attribute, method and local NAMES below; upgrade to structural
   detection if learners' code uses other names. */

import { isRef, attrsOf, py, analyseTables, snap, topId, inside, same } from './hashShared.js';

export { py };

export const MIN_NAMES = ['min_node', 'min', 'minimum', 'min_root', '_min', '_min_node'];
const SIZE_NAMES = ['size', 'n', 'num_nodes', 'count', 'length', '_size', 'total_nodes'];
const F_KEY = ['key', 'value', 'priority', 'val'];
const F_DEG = ['degree', 'rank'];
const F_MARK = ['mark', 'marked'];
const F_PARENT = ['parent', 'p'];
const F_CHILD = ['child'];
const F_LEFT = ['left', 'prev'];
const F_RIGHT = ['right', 'next'];
const KINDS = {
  len: ['__len__'],
  empty: ['is_empty'],
  addLeft: ['add_left_of', 'insert_left', 'add_before', 'splice_left'],
  removeRing: ['remove_from_ring', 'remove_from_list', 'unlink', '_remove_from_ring'],
  ring: ['ring', 'siblings', 'iterate', '_iterate', 'nodes_in_ring'],
  addRoot: ['add_root', '_add_root', 'add_to_root_list', '_add_to_root_list'],
  insert: ['insert', 'push', 'add'],
  findMin: ['find_min', 'minimum', 'get_min', 'peek'],
  merge: ['merge', 'union', 'meld'],
  extract: ['extract_min', 'pop_min', 'pop', 'delete_min'],
  maxDeg: ['max_degree', '_max_degree'],
  consolidate: ['consolidate', '_consolidate'],
  link: ['link', '_link', 'heap_link'],
  decrease: ['decrease_key', '_decrease_key'],
  cut: ['cut', '_cut'],
  cascade: ['cascading_cut', 'cascade_cut', '_cascading_cut', '_cascade_cut'],
  delete: ['delete', 'remove', 'delete_node'],
  treeText: ['tree_text', '_tree_text'],
  print: ['print_heap', 'display', 'show', 'print_tree'],
  init: ['__init__'],
};
const PHI = (1 + Math.sqrt(5)) / 2;

export function fibKind(fn) {
  for (const [kind, names] of Object.entries(KINDS)) if (names.includes(fn)) return kind === 'init' ? null : kind;
  return 'other';
}

// ── shape and heaps ──
function nodeShape(nd) {
  if (!nd || nd.t !== 'inst') return null;
  const a = attrsOf(nd);
  const f = (names) => names.find((n) => a.has(n)) || null;
  const s = { cls: nd.cls, key: f(F_KEY), deg: f(F_DEG), mark: f(F_MARK), parent: f(F_PARENT), child: f(F_CHILD), left: f(F_LEFT), right: f(F_RIGHT) };
  return s.key && s.deg && s.child && s.left && s.right ? s : null;
}
function findShape(steps) {
  for (const st of steps) {
    const nodes = st.mem && st.mem.nodes;
    if (!nodes) continue;
    for (const nd of Object.values(nodes)) { const s = nodeShape(nd); if (s) return s; }
  }
  return null;
}
function heapAt(step, oid, shape) {
  const nodes = step.mem && step.mem.nodes;
  const t = nodes && nodes[oid];
  if (!t || t.t !== 'inst' || !shape || t.cls === shape.cls) return null;
  const a = attrsOf(t);
  const isNode = (v) => v === null || (isRef(v) && nodes[String(v.ref)] && nodes[String(v.ref)].cls === shape.cls);
  const minName = MIN_NAMES.find((n) => a.has(n) && isNode(a.get(n)));
  if (!minName) return null;
  const sizeName = SIZE_NAMES.find((n) => a.has(n) && typeof a.get(n) === 'number');
  const m = a.get(minName);
  return { oid: String(oid), cls: t.cls, minName, min: isRef(m) ? String(m.ref) : null, size: sizeName ? a.get(sizeName) : null, sizeName: sizeName || 'size' };
}

function buildG(F) {
  const sh = F.shape;
  F.G = [];
  let prev = new Map();
  for (const st of F.steps) {
    const nodes = st.mem && st.mem.nodes;
    let cur = prev;
    if (nodes) {
      for (const [id, nd] of Object.entries(nodes)) {
        if (nd.t !== 'inst' || nd.cls !== sh.cls) continue;
        const a = attrsOf(nd);
        const r = (n) => { if (!n) return null; const v = a.get(n); return isRef(v) ? String(v.ref) : null; };
        const rec = { oid: id, key: a.get(sh.key), degree: a.get(sh.deg), mark: sh.mark ? !!a.get(sh.mark) : false, parent: r(sh.parent), child: r(sh.child), left: r(sh.left), right: r(sh.right) };
        const old = prev.get(id);
        if (old && same(old, rec)) continue;
        if (cur === prev) cur = new Map(prev);
        cur.set(id, rec);
      }
    }
    F.G.push(cur);
    prev = cur;
  }
}

// ── locals ──
// Every visible name at step i: {node}, {ref} (another instance), {list} (items
// {node} / {ref} / scalars) or {val} (scalars, None, ±inf).
function visibleAt(F, i) {
  const st = F.steps[i];
  const roots = (st.mem && st.mem.roots) || {};
  const nodes = (st.mem && st.mem.nodes) || {};
  const G = F.G[i];
  const out = {};
  for (const [name, v] of Object.entries(st.locals || {})) {
    if (name === 'self') continue;
    const r = roots[name];
    if (isRef(r)) {
      const o = String(r.ref);
      const nd = nodes[o];
      if (G.has(o)) out[name] = { node: o };
      else if (nd && nd.t === 'list') out[name] = { list: nd.items.map((x) => (isRef(x) ? (G.has(String(x.ref)) ? { node: String(x.ref) } : { ref: String(x.ref) }) : x)) };
      else out[name] = { ref: o };
    } else if (v === null || typeof v === 'number' || typeof v === 'boolean' || (typeof v === 'string' && /^-?inf$/.test(v))) out[name] = { val: v };
  }
  return out;
}
const lastLocals = (c, i) => { let m = null; for (const [s, x] of c.locals || []) { if (s > i) break; m = x; } return m || {}; };
const nodeOf = (L, name) => (L[name] && L[name].node) || null;
const listOf = (L) => { const e = Object.entries(L).find(([, x]) => x.list); return e ? { name: e[0], items: e[1].list } : null; };

// ── keys ──
const kv = (k) => (k === '-inf' ? -Infinity : k === 'inf' ? Infinity : k);
const keyStr = (k) => (k === '-inf' ? '−∞' : k === 'inf' ? '∞' : py(k, 8));
const escHtml = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const K = (G, o) => (o && G.get(o) ? `<b>${escHtml(keyStr(G.get(o).key))}</b>` : 'None');
const KT = (G, o) => (o && G.get(o) ? keyStr(G.get(o).key) : 'None');
const muted = (s) => `<span class="tp-cap-muted">${s}</span>`;
const err = (s) => `<b class="bst-cap-err">${s}</b>`;
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;

function ringOf(G, start, cap = 400) {
  const out = [];
  const seen = new Set();
  let o = start;
  while (o && G.has(o) && !seen.has(o) && out.length < cap) { out.push(o); seen.add(o); o = G.get(o).right; }
  return out;
}
function anchored(ring, prev) {
  if (!prev || !prev.length) return ring;
  const a = prev.find((o) => ring.includes(o));
  if (!a) return ring;
  const k = ring.indexOf(a);
  return [...ring.slice(k), ...ring.slice(0, k)];
}

// ── analysis ──
export function analyse(steps) {
  const shape = findShape(steps);
  const F = analyseTables(steps, (st, oid) => heapAt(st, oid, shape), fibKind);
  F.shape = shape;
  if (!shape) { F.G = steps.map(() => new Map()); F.struct = steps.map(() => ({ heaps: new Map(), kids: new Map() })); F.freezes = []; return F; }
  buildG(F);
  F.kids = new Map();
  for (const c of F.calls.values()) {
    c.locals = [];
    c.own = new Set(Object.keys(c.args).filter((k) => k !== 'self'));
    const p = F.calls.get(c.parent);
    if (p) { if (!F.kids.has(p.id)) F.kids.set(p.id, []); F.kids.get(p.id).push(c); }
  }
  for (const list of F.kids.values()) list.sort((a, b) => a.start - b.start);
  for (let i = 0; i < steps.length; i++) {
    const c = F.calls.get(topId(steps[i]));
    if (!c) continue;
    const vis = visibleAt(F, i);
    if (!c.base) c.base = c.start > 0 ? visibleAt(F, c.start - 1) : {};
    // The first step may carry stale locals of an earlier call: arguments only.
    if (c.locals.length) for (const [k, x] of Object.entries(vis)) if (!c.own.has(k) && (!(k in c.base) || !same(c.base[k], x))) c.own.add(k);
    const m = {};
    for (const k of c.own) if (k in vis) m[k] = vis[k];
    c.locals.push([i, m]);
  }
  const heapIds = new Set(F.tables.map((t) => t.oid));
  for (const c of F.calls.values()) {
    const first = c.locals.length ? c.locals[0][1] : {};
    c.nodeArgs = {};
    c.heapArgs = {};
    for (const k of Object.keys(c.args)) {
      if (k === 'self' || !first[k]) continue;
      if (first[k].node) c.nodeArgs[k] = first[k].node;
      if (first[k].ref && heapIds.has(first[k].ref)) c.heapArgs[k] = first[k].ref;
    }
    c.node = c.nodeArgs.node || c.nodeArgs.child || Object.values(c.nodeArgs)[0] || null;
    let op = c;
    while (op.op !== null && F.calls.get(op.op)) op = F.calls.get(op.op);
    c.top = op;
    if (c.kind === 'ring') {
      const last = c.locals.length ? c.locals[c.locals.length - 1][1] : {};
      const l = listOf(last);
      c.ringList = l ? l.items.filter((x) => x && x.node).map((x) => x.node) : [];
    }
  }
  // Freeze windows (Q16).
  F.freezes = [];
  const endOf = (c) => (c.hasRet ? c.retAt : c.end + 1);
  for (const c of F.calls.values()) {
    if (c.kind === 'link' || c.kind === 'cut' || (c.kind === 'merge' && c.op === null)) F.freezes.push({ c, kind: c.kind, start: c.start, end: endOf(c) });
    if (c.kind === 'removeRing') {
      const p = F.calls.get(c.parent);
      if (!p || p.kind !== 'extract') continue;
      const sib = kidsOf(F, p).find((x) => x.start > c.start);
      if (sib && sib.kind === 'addRoot' && sib.node === c.node) F.freezes.push({ c, kind: 'promote', node: c.node, start: c.start, end: endOf(sib) });
      else F.freezes.push({ c, kind: 'leave', node: c.node, start: c.start, end: endOf(c) });
    }
  }
  F.freezes.sort((a, b) => a.start - b.start);
  buildStruct(F);
  for (const c of F.calls.values()) {
    if (c.kind !== 'consolidate') continue;
    const r = kidsOf(F, c, 'ring')[0];
    c.ringCall = r || null;
    c.finalAt = null;
    for (let s = r && r.hasRet ? r.retAt : c.start; s <= c.end; s++) {
      const hp = snap(F, c.oid, s);
      if (topId(steps[s]) === c.id && hp && hp.min === null) { c.finalAt = s; c.forLine = steps[s].line; break; }
    }
  }
  chains(F);
  return F;
}

export const heapFound = (F) => F.tables.length > 0;
const kidsOf = (F, c, kind) => (F.kids.get(c.id) || []).filter((k) => !kind || k.kind === kind);
const frozenAt = (F, i) => F.freezes.find((f) => f.start <= i && i < f.end) || null;

// The heap of the running top-level operation, then the others.
function opAt(F, i) {
  for (const e of F.steps[i].stack || []) { const c = F.calls.get(e.id); if (c && c.op === null) return { op: c, live: true }; }
  let last = null;
  for (const c of F.calls.values()) if (c.op === null && c.start <= i && (!last || c.start > last.start)) last = c;
  return last ? { op: last, live: false } : null;
}

function structAt(F, i, prev) {
  const G = F.G[i];
  const heaps = new Map(), kids = new Map();
  const claimed = new Set();
  const at = opAt(F, i);
  const order = [...F.tables].filter((t) => t.first <= i).sort((a, b) => (at && a.oid === at.op.oid ? -1 : at && b.oid === at.op.oid ? 1 : 0));
  for (const t of order) {
    const hp = snap(F, t.oid, i);
    if (!hp) continue;
    let ring = [];
    if (hp.min && G.has(hp.min)) {
      let top = hp.min;
      const seen = new Set();
      while (G.get(top).parent && G.has(G.get(top).parent) && !seen.has(top)) { seen.add(top); top = G.get(top).parent; }
      ring = ringOf(G, top);
    } else if (prev && prev.heaps.get(t.oid) && (hp.size === null || hp.size > 0)) {
      const p = prev.heaps.get(t.oid).find((o) => G.has(o) && !G.get(o).parent);
      if (p) ring = ringOf(G, p);
    }
    ring = anchored(ring.filter((o) => !claimed.has(o)), prev && prev.heaps.get(t.oid));
    for (const r of ring) claimed.add(r);
    heaps.set(t.oid, ring);
    const walk = (o, depth) => {
      const n = G.get(o);
      let ks = n.child && G.has(n.child) && depth < 40 ? ringOf(G, n.child).filter((k) => !claimed.has(k)) : [];
      ks = anchored(ks, prev && prev.kids.get(o));
      for (const k of ks) claimed.add(k);
      kids.set(o, ks);
      for (const k of ks) walk(k, depth + 1);
    };
    for (const r of ring) walk(r, 0);
  }
  return { heaps, kids };
}
function buildStruct(F) {
  F.struct = [];
  let prev = null;
  for (let i = 0; i < F.steps.length; i++) {
    const fz = frozenAt(F, i);
    const s = fz && fz.start < i ? F.struct[fz.start] : structAt(F, i, prev);
    F.struct.push(s);
    prev = s;
  }
}
const inStruct = (S, o) => S.kids.has(o);
function heapNodes(S, hoid) {
  const out = [];
  const walk = (o) => { out.push(o); for (const k of S.kids.get(o) || []) walk(k); };
  for (const r of S.heaps.get(hoid) || []) walk(r);
  return out;
}
function potential(F, i, hoid) {
  const S = F.struct[i], G = F.G[i];
  const roots = (S.heaps.get(hoid) || []).length;
  const marked = heapNodes(S, hoid).filter((o) => G.get(o) && G.get(o).mark).length;
  return { roots, marked, phi: roots + 2 * marked };
}

// ── chains, work, potential per top-level operation (Q14, Q23) ──
function chains(F) {
  for (const op of F.calls.values()) {
    if (op.op !== null) continue;
    const ev = [];
    const within = [...F.calls.values()].filter((c) => c !== op && inside(c, op)).sort((a, b) => a.start - b.start);
    const cnt = { links: 0, cuts: 0, ccuts: 0, kids: 0 };
    let promoted = 0;
    for (const c of within) {
      const G0 = F.G[c.start];
      const G1 = F.G[c.hasRet ? c.retAt : c.end];
      const p = F.calls.get(c.parent);
      if (c.kind === 'link') {
        const ch = c.nodeArgs.child || c.node, pa = c.nodeArgs.parent || Object.values(c.nodeArgs)[1];
        const d = G0.get(pa) ? G0.get(pa).degree : '?';
        cnt.links++;
        ev.push({ at: c.start, link: true, short: `link ${KT(G0, ch)}→${KT(G0, pa)}`, text: `link ${KT(G0, ch)} under ${KT(G0, pa)} (degree ${d} → ${typeof d === 'number' ? d + 1 : '?'})` });
      } else if (c.kind === 'cut') {
        const pa = c.nodeArgs.parent || Object.values(c.nodeArgs)[1];
        const casc = p && p.kind === 'cascade';
        if (casc) cnt.ccuts++; else cnt.cuts++;
        ev.push({ at: c.start, short: `${casc ? 'cascade cut' : 'cut'} ${KT(G0, c.node)}`, text: `${casc ? 'cascading cut' : 'cut'}: ${KT(G0, c.node)} leaves ${KT(G0, pa)} for the root list` });
      } else if (c.kind === 'cascade') {
        const n0 = G0.get(c.node), n1 = G1.get(c.node);
        if (n0 && !n0.parent) ev.push({ at: c.start, short: `stop at root ${KT(G0, c.node)}`, text: `${KT(G0, c.node)} is a root → the cascade stops` });
        else if (n0 && n1 && !n0.mark && n1.mark) ev.push({ at: c.start, short: `mark ${KT(G0, c.node)}`, text: `${KT(G0, c.node)} lost its first child → marked, stop` });
      } else if (c.kind === 'addRoot' && p && p.kind === 'extract') {
        cnt.kids++;
        const pf = F.freezes.find((f) => f.kind === 'promote' && f.node === c.node && f.c.parent === p.id);
        if (!promoted++) ev.push({ at: pf ? pf.start : c.start, promote: true, short: 'promote children', text: 'the children become roots' });
      } else if (c.kind === 'removeRing' && p && p.kind === 'extract' && !F.freezes.some((f) => f.c === c && f.kind === 'promote')) {
        ev.push({ at: c.start, short: `remove ${KT(G0, c.node)}`, text: `${KT(G0, c.node)} leaves the root list` });
      } else if (c.kind === 'consolidate') {
        ev.push({ at: c.start, short: 'consolidate', text: 'consolidate: link roots of equal degree' });
      } else if (c.kind === 'addRoot' && p && p.kind === 'insert') {
        ev.push({ at: c.start, short: `add root ${KT(G0, c.node)}`, text: `${KT(G0, c.node)} joins the root list` });
      } else if (c.kind === 'decrease' && op.kind === 'delete') {
        ev.push({ at: c.start, short: `${KT(G0, c.node)} → −∞`, text: `decrease ${KT(G0, c.node)} to −∞: it becomes the minimum` });
      } else if (c.kind === 'extract' && op.kind === 'delete') {
        ev.push({ at: c.start, short: 'extract_min', text: 'extract_min removes it' });
      }
    }
    for (const e of ev) if (e.promote) { e.short = `promote ${promoted === 1 ? '1 child' : `${promoted} children`}`; e.text = promoted === 1 ? 'its child becomes a root' : `its ${promoted} children become roots`; }
    // No cut in decrease_key: heap order still holds.
    if (op.kind === 'decrease' && !within.some((c) => c.kind === 'cut')) {
      const end = op.hasRet ? op.retAt : op.end;
      const n = F.G[end].get(op.node);
      const pAt = (op.locals.find(([, m]) => 'parent' in m) || [op.start + 1])[0];
      if (n && n.parent && !op.exc) ev.push({ at: pAt, short: 'no cut', text: `${keyStr(n.key)} ≥ parent ${KT(F.G[end], n.parent)}: heap order holds` });
    }
    // The minimum: the last change during the operation.
    const end = op.hasRet ? op.retAt : op.end;
    const h0 = snap(F, op.oid, op.start), h1 = snap(F, op.oid, end);
    if (h0 && h1 && !op.exc) {
      let last = null;
      for (let s = op.start + 1; s <= end; s++) { const a = snap(F, op.oid, s - 1), b = snap(F, op.oid, s); if (a && b && a.min !== b.min) last = s; }
      if (h1.min === null && h0.min && op.kind === 'extract') ev.push({ at: last !== null ? last : end, short: 'heap empty', text: `${KT(F.G[op.start], h0.min)} was the only node → the heap is empty` });
      if (h1.min !== h0.min && last !== null && h1.min) ev.push({ at: last, short: `new min ${KT(F.G[end], h1.min)}`, text: `${KT(F.G[end], h1.min)} is the new minimum` });
      else if (op.kind === 'insert' && h1.min) ev.push({ at: end, short: `min stays ${KT(F.G[end], h1.min)}`, text: `the minimum stays ${KT(F.G[end], h1.min)}` });
    }
    op.chain = ev.sort((a, b) => a.at - b.at);
    op.count = cnt;
    op.phi0 = potential(F, op.start, op.oid);
  }
}
const actionsOf = (chain) => {
  const out = [];
  for (const e of chain) {
    if (e.link && out.length && out[out.length - 1].links) { out[out.length - 1].links++; continue; }
    out.push(e.link ? { links: 1 } : { text: e.short });
  }
  return out.map((x) => (x.links ? plural(x.links, 'link') : x.text));
};

// ── labels ──
function argText(F, c, k, v) {
  if (c.nodeArgs[k]) return KT(F.G[c.start], c.nodeArgs[k]);
  if (c.heapArgs[k]) { const t = F.tables.find((x) => x.oid === c.heapArgs[k]); return t ? t.name : 'heap'; }
  return v === '-inf' ? '−∞' : py(v, 10);
}
function opLabel(F, op, name) {
  const a = Object.entries(op.args).filter(([k]) => k !== 'self');
  if (op.kind === 'len') return `len(${name})`;
  if (op.kind === 'decrease' && a.length >= 2) return `${name}.${op.fn}(${argText(F, op, a[0][0], a[0][1])} → ${argText(F, op, a[1][0], a[1][1])})`;
  return `${name}.${op.fn}(${a.map(([k, v]) => argText(F, op, k, v)).join(', ')})`;
}
const heapName = (F, oid) => { const t = F.tables.find((x) => x.oid === oid); return t ? t.name : 'heap'; };

// What changed since the previous step, in plain words.
function ptrDiff(F, i, ids) {
  if (i === 0) return [];
  const G = F.G[i], Gp = F.G[i - 1];
  const parts = [];
  for (const o of ids) {
    const a = Gp.get(o), b = G.get(o);
    if (!a || !b) continue;
    const me = K(G, o);
    if (!same(a.key, b.key)) parts.push(`key ${escHtml(keyStr(a.key))} → <b>${escHtml(keyStr(b.key))}</b>`);
    if (a.right !== b.right) parts.push(b.right === o ? `${me}'s right points back at itself` : `${me}'s right neighbour is now ${K(G, b.right)}`);
    if (a.left !== b.left) parts.push(b.left === o ? `${me}'s left points back at itself` : `${me}'s left neighbour is now ${K(G, b.left)}`);
    if (a.parent !== b.parent) parts.push(b.parent ? `${me}'s parent is now ${K(G, b.parent)}` : `${me} has no parent now`);
    if (a.child !== b.child) parts.push(b.child ? `${me}.child now names ${K(G, b.child)}` : `${me}.child = None: no children left`);
    if (a.degree !== b.degree) parts.push(`${me}'s degree ${a.degree} → <b>${b.degree}</b>`);
    if (a.mark !== b.mark) parts.push(b.mark ? `${me} is marked ●` : `${me}'s mark is cleared`);
  }
  for (const t of F.tables) {
    const a = snap(F, t.oid, i - 1), b = snap(F, t.oid, i);
    if (!a || !b) continue;
    if (a.min !== b.min) parts.push(`${escHtml(t.name)}.${escHtml(b.minName)} = ${K(G, b.min)}`);
    if (a.size !== b.size) parts.push(`${escHtml(t.name)}.${escHtml(b.sizeName)} ${a.size} → <b>${b.size}</b>`);
  }
  return parts;
}

// ── the view model of one step ──
export function frameAt(F, i) {
  const st = F.steps[i];
  const out = {
    heaps: [], struct: null, nodes: new Map(), display: [], extras: [], marks: new Map(), edges: new Map(), pending: [],
    tags: [], table: null, collect: null, rules: null, chain: null, counters: null, caption: '', stack: [], op: null,
    badge: null, flashes: new Map(), freeze: null, printHi: new Set(),
  };
  const metas = F.tables.filter((t) => t.first <= i);
  if (!F.shape || !metas.length) { out.caption = 'No heap yet.'; return out; }
  const G = F.G[i], Gp = i > 0 ? F.G[i - 1] : null;
  const S = F.struct[i];
  const fz = frozenAt(F, i);
  const at = opAt(F, i);
  const op = at ? at.op : null;
  out.struct = S;
  out.nodes = G;
  out.freeze = fz;
  out.heaps = metas.map((t) => ({ oid: t.oid, name: t.name, snap: snap(F, t.oid, i) })).filter((x) => x.snap);
  const frames = (st.stack || []).map((e) => F.calls.get(e.id)).filter(Boolean);
  const rets = new Map((st.ret || []).map((r) => [r.id, r.value]));
  const inner = frames[frames.length - 1] || null;
  const raw = (st.stack || []).slice(-1)[0];
  const rawNode = raw && raw.oid != null && G.has(String(raw.oid)) ? String(raw.oid) : null;
  const printing = frames.some((c) => c.kind === 'print');

  // What to draw: the structure, plus nodes held by locals (a new node, the extracted minimum).
  const display = new Set();
  for (const h of out.heaps) for (const o of heapNodes(S, h.oid)) display.add(o);
  const extra = (o, c) => {
    if (!o || display.has(o) || out.extras.some((e) => e.oid === o) || !G.has(o)) return;
    let s = i - 1;
    while (s >= 0 && !inStruct(F.struct[s], o)) s--;
    out.extras.push({ oid: o, kind: s >= 0 ? 'out' : 'new', heap: c ? c.oid : out.heaps[0].oid });
  };
  for (const c of frames) for (const x of Object.values(lastLocals(c, i))) if (x.node) extra(x.node, c);
  if (rawNode && G.get(rawNode).key !== undefined) extra(rawNode, inner);
  out.display = [...display];

  // Marks.
  const mark = (o, m) => { if (o && G.has(o) && !out.marks.has(o)) out.marks.set(o, m); };
  const L = inner ? lastLocals(inner, i) : {};
  if (inner && !printing) {
    if (inner.kind === 'link') { mark(inner.nodeArgs.child, 'active'); mark(inner.nodeArgs.parent, 'target'); }
    else if (inner.kind === 'cut') { mark(inner.node, 'active'); mark(inner.nodeArgs.parent, 'target'); }
    else if (inner.kind === 'consolidate') { mark(nodeOf(L, 'root'), 'active'); if (inner.finalAt === null || inner.finalAt > i) mark(nodeOf(L, 'other'), 'target'); }
    else if (inner.kind === 'extract') { mark(nodeOf(L, 'child'), 'active'); }
    else if (inner.node) mark(inner.node, 'active');
  }
  for (const e of out.extras) mark(e.oid, e.kind);
  if (fz) {
    const G0 = F.G[fz.start];
    for (const o of [...display, ...out.extras.map((e) => e.oid)]) if (G0.get(o) && !same(G0.get(o), G.get(o))) mark(o, 'touched');
    if (fz.kind === 'link') { const ch = fz.c.nodeArgs.child, pa = fz.c.nodeArgs.parent; if (ch && pa) out.pending.push({ from: pa, to: ch, kind: 'link' }); }
    if (fz.kind === 'cut') { const pa = fz.c.nodeArgs.parent; if (pa) out.edges.set(`${pa}>${fz.c.node}`, 'cut'); }
  }

  // Print: the tree being written.
  if (printing) {
    const pc = frames.find((c) => c.kind === 'print');
    const tt = frames.find((c) => c.kind === 'treeText' && c.parent === pc.id);
    if (tt && tt.node) { out.marks.set(tt.node, 'print'); const walk = (o) => { out.printHi.add(o); for (const k of S.kids.get(o) || []) walk(k); }; walk(tt.node); }
  }

  // Tags (Q20): the innermost frame's node locals, plus min per heap.
  if (inner && !printing) for (const [name, x] of Object.entries(L)) if (x.node && (display.has(x.node) || out.extras.some((e) => e.oid === x.node))) out.tags.push({ name, target: x.node });

  // Degree table (Q7, Q17).
  const cons = [...frames].reverse().find((c) => c.kind === 'consolidate');
  if (cons) {
    const CL = lastLocals(cons, i);
    const tl = Object.entries(CL).find(([, x]) => x.list && x.list.every((y) => y === null || (y && y.node)));
    if (tl) {
      const slots = tl[1].list.map((y) => (y ? y.node : null));
      const final = cons.finalAt !== null && cons.finalAt <= i;
      let active = null;
      if (final) {
        let n = 0;
        for (let s = cons.finalAt; s <= i; s++) if (topId(F.steps[s]) === cons.id && F.steps[s].line === cons.forLine) n++;
        active = n - 1 < slots.length ? n - 1 : null;
      } else if (CL.degree && typeof CL.degree.val === 'number') active = CL.degree.val;
      const md = kidsOf(F, cons, 'maxDeg')[0];
      out.table = { heap: cons.oid, name: tl[0], slots, active, final, n: snap(F, cons.oid, i).size, D: md && md.hasRet ? md.ret : slots.length - 1 };
    }
  }

  // Ring walk / snapshot lists (Q8).
  const ringF = !printing && [...frames].reverse().find((c) => c.kind === 'ring');
  if (ringF) {
    const l = listOf(lastLocals(ringF, i));
    const items = l ? l.items.filter((x) => x && x.node).map((x) => x.node) : [];
    out.collect = { label: `ring(${KT(G, ringF.node)}) collects`, name: l ? l.name : 'nodes', items, at: items.length - 1, done: false };
  } else if (!printing) {
    const host = [...frames].reverse().find((c) => (c.kind === 'consolidate' || c.kind === 'extract') && kidsOf(F, c, 'ring').some((r) => r.hasRet && r.retAt <= i));
    if (host) {
      const r = kidsOf(F, host, 'ring').filter((x) => x.hasRet && x.retAt <= i).pop();
      const items = r.ringList;
      let idx = -1;
      const loopVar = host.kind === 'consolidate' ? 'root' : 'child';
      if (host.kind === 'consolidate' && host.finalAt !== null && host.finalAt <= i) idx = items.length;
      else for (const [s, rec] of host.locals) { if (s > i) break; const o = nodeOf(rec, loopVar); if (idx + 1 < items.length && o === items[idx + 1]) idx++; }
      if (host.kind !== 'extract' || idx < items.length) {
        out.collect = { label: host.kind === 'consolidate' ? 'roots to visit (snapshot)' : `children of ${KT(G, nodeOf(lastLocals(host, i), 'smallest'))} to promote`, name: '', items, at: idx, done: true };
        if (host.kind === 'extract' && !frames.some((c) => c !== host && inside(c, host) && c.kind !== 'ring') && idx < 0) out.collect = null;
      }
    }
  }

  // Rules (Q12): over the drawn structure, paused while frozen.
  const bad = new Set();
  const order = [], minOk = [], unmarked = [], degOk = [];
  // The minimum being extracted keeps its old degree: it is thrown away, not fixed.
  const leaving = new Set(frames.filter((c) => c.kind === 'extract').map((c) => nodeOf(lastLocals(c, i), 'smallest')).filter(Boolean));
  let maxDeg = 0, total = 0;
  for (const hp of out.heaps) {
    const roots = S.heaps.get(hp.oid) || [];
    const all = heapNodes(S, hp.oid);
    total = Math.max(total, all.length);
    for (const o of all) {
      const n = G.get(o);
      const ks = S.kids.get(o) || [];
      maxDeg = Math.max(maxDeg, n.degree);
      for (const k of ks) if (kv(G.get(k).key) < kv(n.key)) { order.push(k); out.edges.set(`${o}>${k}`, 'bad'); }
      if (n.degree !== ks.length && !leaving.has(o)) degOk.push(o);
    }
    for (const r of roots) if (G.get(r).mark) unmarked.push(r);
    if (roots.length) {
      const m = hp.snap.min;
      const best = Math.min(...roots.map((r) => kv(G.get(r).key)));
      if (!m || !G.get(m) || kv(G.get(m).key) > best || !roots.includes(m)) minOk.push(m || roots[0]);
    }
  }
  const opHeap = (op && out.heaps.find((x) => x.oid === op.oid)) || out.heaps[0];
  const nOp = heapNodes(S, opHeap.oid).length;
  const bound = nOp > 0 ? Math.floor(Math.log(nOp) / Math.log(PHI) + 1e-9) : 0;
  const degHi = heapNodes(S, opHeap.oid).filter((o) => G.get(o).degree > bound);
  const items = [
    { n: '1', text: 'heap order: parent ≤ child', ok: !order.length },
    { n: '2', text: 'min_node is the smallest root', ok: !minOk.length },
    { n: '3', text: 'roots are unmarked', ok: !unmarked.length },
    { n: '4', text: 'degree = number of children', ok: !degOk.length },
    { n: '5', text: `degree ≤ ⌊log_φ n⌋ = ${bound}`, ok: !degHi.length },
  ];
  const consDone = op && [...F.calls.values()].filter((c) => c.kind === 'consolidate' && inside(c, op) && c.hasRet && c.retAt <= i).pop();
  if (consDone && !frames.some((c) => c.kind === 'consolidate')) {
    const degs = (S.heaps.get(op.oid) || []).map((r) => G.get(r).degree);
    items.push({ n: '6', text: 'root degrees all differ (after consolidate)', ok: new Set(degs).size === degs.length });
  }
  out.rules = { paused: !!fz, items };
  if (!fz) for (const o of [...order, ...unmarked, ...degOk, ...minOk.filter(Boolean)]) bad.add(o);
  for (const o of bad) if (!out.marks.has(o)) out.marks.set(o, 'bad');

  // Flashes: key changes, marks, a new minimum.
  if (Gp) {
    for (const o of [...display, ...out.extras.map((e) => e.oid)]) {
      const a = Gp.get(o), b = G.get(o);
      if (!a || !b) continue;
      if (!same(a.key, b.key)) out.flashes.set(o, 'fh-keychg');
      else if (a.mark !== b.mark) out.flashes.set(o, 'fh-markflash');
    }
    for (const hp of out.heaps) { const a = snap(F, hp.oid, i - 1); if (a && hp.snap.min && a.min !== hp.snap.min && !out.flashes.has(hp.snap.min)) out.flashes.set(hp.snap.min, 'fh-newmin'); }
  }

  // Header: op, chain, counters, stack.
  const pot = potential(F, i, opHeap.oid);
  const extraC = [['roots', pot.roots], ['marked', pot.marked], ['max degree', `${maxDeg} / ${bound}`]];
  if (op) {
    const within = [...F.calls.values()].filter((c) => inside(c, op) && c.start <= i);
    const links = within.filter((c) => c.kind === 'link').length;
    const cuts = within.filter((c) => c.kind === 'cut' && !(F.calls.get(c.parent) && F.calls.get(c.parent).kind === 'cascade')).length;
    const ccuts = within.filter((c) => c.kind === 'cut' && F.calls.get(c.parent) && F.calls.get(c.parent).kind === 'cascade').length;
    extraC.push(['links', links], ['cuts', cuts], ['cascade cuts', ccuts]);
    const d = pot.phi - op.phi0.phi;
    extraC.push(['Φ = t + 2m', `${pot.phi} (${d > 0 ? '+' : d < 0 ? '−' : '±'}${Math.abs(d)})`]);
    out.op = { label: opLabel(F, op, heapName(F, op.oid)), live: at.live };
    if (op.exc && op.excAt <= i) out.badge = { kind: 'err', text: op.exc };
    const ev = (op.chain || []).filter((e) => e.at <= i);
    if (ev.length) {
      const chain = [];
      ev.forEach((e, k) => {
        const cur = k === ev.length - 1;
        const prev = chain[chain.length - 1];
        if (e.link && prev && prev.links && !cur) { prev.links++; prev.short = `${prev.links} links`; return; }
        chain.push({ short: e.link && !cur ? '1 link' : e.short, text: e.text, current: cur, links: e.link && !cur ? 1 : 0 });
      });
      out.chain = chain;
    }
  } else extraC.push(['Φ = t + 2m', `${pot.phi}`]);
  out.counters = { size: opHeap.snap.size !== null ? opHeap.snap.size : nOp, sizeName: `${opHeap.name}.${opHeap.snap.sizeName}`, extra: extraC };
  out.stack = [...frames].reverse().map((c) => ({
    label: `${c.fn}(${Object.entries(c.args).filter(([k]) => k !== 'self').slice(0, 3).map(([k, v]) => `${k}=${argText(F, c, k, v)}`).join(', ')})`,
    active: c === inner && !rets.has(c.id),
    ret: rets.has(c.id) ? (c.kind === 'ring' ? `${c.ringList.length} nodes` : py(rets.get(c.id), 16)) : null,
  }));
  out.caption = caption(F, i, out, { at, op, frames, rets, inner, fz, rawNode, opHeap, pot, printing }) || '';
  return out;
}

// ── captions ──
const QUERIES = ['len', 'empty', 'findMin', 'print', 'treeText', 'ring', 'other'];
function summary(F, op, i, label) {
  if (QUERIES.includes(op.kind)) return op.hasRet && op.ret !== null && op.ret !== undefined ? `${label} → <b>${escHtml(py(op.ret, 16))}</b>` : `${label} done`;
  const end = Math.min(i, op.hasRet ? op.retAt : op.end);
  const hp = snap(F, op.oid, end);
  const pot = potential(F, end, op.oid);
  const val = op.hasRet && op.ret !== null && op.ret !== undefined && op.kind !== 'insert' ? ` → <b>${escHtml(op.ret === '-inf' ? '−∞' : py(op.ret, 12))}</b>` : '';
  const acts = actionsOf(op.chain || []);
  const c = op.count;
  const work = 1 + c.links + c.cuts + c.ccuts + c.kids;
  const parts = [];
  if (c.links) parts.push(plural(c.links, 'link'));
  if (c.cuts + c.ccuts) parts.push(plural(c.cuts + c.ccuts, 'cut'));
  if (c.kids) parts.push(c.kids === 1 ? '1 child' : `${c.kids} children`);
  const d = pot.phi - op.phi0.phi;
  return `${label} done${val} — ${hp && hp.size !== null ? `n ${hp.size}, ` : ''}${plural(pot.roots, 'root')}${acts.length ? ` · ${escHtml(acts.join(', '))}` : ''} · work ${work}${parts.length ? ` (${parts.join(', ')})` : ''} · Φ ${op.phi0.phi} → ${pot.phi} (${d > 0 ? '+' : d < 0 ? '−' : '±'}${Math.abs(d)})`;
}

function caption(F, i, out, ctx) {
  const { at, op, frames, rets, inner, fz, rawNode, opHeap } = ctx;
  const G = F.G[i];
  const heapCap = () => {
    const h = opHeap;
    const roots = F.struct[i].heaps.get(h.oid) || [];
    return h.snap.min ? `${escHtml(h.name)}: ${plural(heapNodes(F.struct[i], h.oid).length, 'node')} in ${plural(roots.length, 'tree')}, min ${K(G, h.snap.min)}` : `${escHtml(h.name)} is empty`;
  };
  if (rawNode && (!inner || F.steps[i].stack.slice(-1)[0].id !== inner.id)) {
    const n = G.get(rawNode);
    const rk = F.steps[i].stack.slice(-1)[0].args.key;
    if (n.key === undefined) return `new node for key ${escHtml(keyStr(rk))}: set its fields`;
    if (n.right === rawNode && n.left === rawNode) return `new node ${K(G, rawNode)}: degree 0, unmarked, no parent or child; left and right point at itself — a ring of one`;
    return `new node ${K(G, rawNode)}: degree 0, not marked, no parent, no child yet`;
  }
  if (!op) return heapCap();
  const label = escHtml(opLabel(F, op, heapName(F, op.oid)));
  if (!at.live) {
    if (op.exc) return excText(F, op, label);
    return summary(F, op, i, label);
  }
  const c = inner;
  if (!c) return label;
  const ret = rets.has(c.id);
  if (ret && c === op && !op.exc && !QUERIES.includes(op.kind)) return summary(F, op, i, label);
  const L = lastLocals(c, i);
  const Lp = i > c.start ? lastLocals(c, i - 1) : {};
  const changed = (name) => i > c.start && !same(L[name], Lp[name]);
  const kidStarted = (kind) => kidsOf(F, c, kind).some((k) => k.start <= i);
  const kidDone = (kind) => kidsOf(F, c, kind).some((k) => k.hasRet && k.retAt < i);
  const hp = snap(F, c.oid, i);
  const hname = escHtml(heapName(F, c.oid));
  const val = rets.get(c.id);
  const fn = escHtml(c.fn);
  const G0 = F.G[c.start];
  const diffIds = [...out.display, ...out.extras.map((e) => e.oid)];
  const diff = () => ptrDiff(F, i, diffIds).join('; ');
  const pre = !fz || (fz.c === c && fz.kind !== 'promote' && fz.kind !== 'leave') ? '' : `${muted(`${escHtml(fzName(F, fz))}:`)} `;

  switch (c.kind) {
    case 'len': return `len(${hname}) → ${escHtml(hp.sizeName)} = <b>${hp.size}</b>`;
    case 'empty': return `${fn}: ${escHtml(hp.minName)} is ${hp.min ? K(G, hp.min) : 'None'} → <b>${hp.min ? 'False' : 'True'}</b>`;
    case 'findMin':
      if (ret) return `${fn} → <b>${escHtml(py(val, 12))}</b>`;
      if (!hp.min) return `${hname} is empty → ${err('raise IndexError')}`;
      return `${fn}: ${escHtml(hp.minName)} points at ${K(G, hp.min)} → return its key — O(1), the minimum is always at hand`;
    case 'print': case 'treeText': {
      const pc = frames.find((x) => x.kind === 'print');
      const roots = F.struct[i].heaps.get(pc.oid) || [];
      const tt = frames.find((x) => x.kind === 'treeText' && x.parent === pc.id);
      if (!roots.length && !tt) return `${escHtml(pc.fn)}: ${escHtml(heapName(F, pc.oid))} is empty`;
      if (tt) return `${escHtml(pc.fn)}: write tree ${K(G, tt.node)} (${roots.indexOf(tt.node) + 1} of ${roots.length}) as key(children); a * marks a marked node`;
      return `${escHtml(pc.fn)}: one tree after another, roots from the minimum`;
    }
    case 'ring': {
      const start = c.node;
      const l = listOf(L);
      const cur = nodeOf(L, 'node');
      const n = l ? l.items.length : 0;
      if (ret) return `${fn}(${K(G, start)}) → ${plural(c.ringList.length, 'node')}: ${c.ringList.map((o) => K(G, o)).join(' ')}`;
      if (!l) return `${fn}(${K(G, start)}): collect every node of its ring, walking right until back at ${K(G, start)}`;
      if (cur === start) return `back at ${K(G, start)} → the ring has ${plural(n, 'node')}`;
      if (cur && l.items.some((x) => x && x.node === cur)) return `collected ${K(G, cur)} (${n} so far) → step right to ${K(G, G.get(cur).right)}`;
      if (cur) return `${K(G, cur)} is not ${K(G, start)} → collect it`;
      return `start the list with ${K(G, start)}`;
    }
    case 'addLeft': {
      const anchor = c.nodeArgs.anchor || Object.values(c.nodeArgs)[0], node = c.nodeArgs.node || Object.values(c.nodeArgs)[1];
      const d = diff();
      if (ret) return `${K(G, node)} is in the ring: … ${K(G, G.get(node).left)} ⇄ ${K(G, node)} ⇄ ${K(G, G.get(node).right)} …`;
      if (d) return pre + d;
      const l0 = G0.get(anchor) ? G0.get(anchor).left : null;
      return `${pre}${fn}: put ${K(G, node)} into ${K(G, anchor)}'s ring just left of it${l0 && l0 !== anchor ? `, between ${K(G, l0)} and ${K(G, anchor)}` : ''} — 4 pointers change`;
    }
    case 'removeRing': {
      const node = c.node;
      const d = diff();
      if (ret) return `${pre}${K(G, node)} is out: a ring of one`;
      if (d) return pre + d;
      const n0 = G0.get(node);
      if (n0 && n0.right === node) return `${pre}${K(G, node)} is alone in its ring — nothing to unlink`;
      if (n0 && n0.left === n0.right) return `${pre}take ${K(G, node)} out of its ring: its only neighbour ${K(G, n0.right)} is left alone, pointing at itself`;
      return `${pre}take ${K(G, node)} out of its ring: its neighbours ${K(G, n0 && n0.left)} and ${K(G, n0 && n0.right)} link to each other`;
    }
    case 'addRoot': {
      const node = c.node;
      const d = diff();
      if (d && !kidStarted('addLeft')) return pre + d;
      if (kidDone('addLeft')) {
        if (hp.min === node) return `${pre}${K(G, node)} &lt; the old minimum → ${escHtml(hp.minName)} = ${K(G, node)}`;
        if (ret) return `${pre}${K(G, node)} is a root; the minimum stays ${K(G, hp.min)}`;
        const less = hp.min && G.get(hp.min) && kv(G.get(node).key) < kv(G.get(hp.min).key);
        return `${pre}${K(G, node)} &lt; min ${K(G, hp.min)}? ${less ? '<b>yes</b> → it becomes the minimum' : '<b>no</b> → the minimum stays'}`;
      }
      if (ret || (hp.min === node && !kidStarted('addLeft'))) return `${pre}the heap was empty → ${K(G, node)} is the only root and the minimum`;
      if (!hp.min && i > c.start) return `${pre}no roots yet → ${K(G, node)} becomes the only root`;
      if (i > c.start + 1 || (G.get(node) && !G.get(node).parent && !G.get(node).mark && i > c.start)) return `${pre}add ${K(G, node)} to the root ring, left of min ${K(G, hp.min)}`;
      return `${pre}${fn}(${K(G, node)}): no parent, no mark — roots are never marked`;
    }
    case 'insert': {
      const node = nodeOf(L, 'node');
      if (ret) return `${fn} → node ${K(G, node)} (keep the handle: decrease_key needs it)`;
      if (!node) return `${fn}(${escHtml(keyStr(c.args.key ?? Object.values(c.args)[1]))}): make a one-node tree`;
      if (!kidStarted('addRoot')) return `new node ${K(G, node)} → add it as a root: no comparisons except with the minimum`;
      const s0 = snap(F, c.oid, c.start);
      return hp.size !== s0.size ? `${escHtml(hp.sizeName)} = <b>${hp.size}</b>` : `${K(G, node)} is a root → count it`;
    }
    case 'merge': {
      const oh = Object.values(c.heapArgs)[0];
      const oname = escHtml(heapName(F, oh));
      const o0 = snap(F, oh, c.start), s0 = snap(F, c.oid, c.start);
      const o1 = snap(F, oh, i);
      if (ret) return `merged: ${hname} has ${plural(hp.size, 'node')}, min ${K(G, hp.min)}; ${oname} is empty`;
      if (!o0.min) return `${oname} is empty → nothing to merge`;
      if (!s0.min && i === c.start) return `${hname} is empty → take ${oname}'s root list as ours`;
      if (i === c.start) return `${fn}: splice ${oname}'s ring ${ringOf(G0, o0.min).map((o) => K(G, o)).join(' ')} into ours, right after min ${K(G, s0.min)} — O(1): no tree is touched`;
      const nb = Object.entries(L).filter(([k, x]) => x.node && changed(k) && !(k in c.args));
      const d = diff();
      if (nb.length) return nb.map(([k, x]) => `${escHtml(k)} = ${K(G, x.node)}`).join(', ') + muted(k0(nb[0][0]));
      if (d) return pre + d;
      if (o1.min === null && o1.size === 0) return `${oname} is empty now: its nodes belong to ${hname}`;
      if (hp.size !== s0.size) return `${escHtml(hp.sizeName)} = ${s0.size} + ${o0.size} = <b>${hp.size}</b>`;
      const om = o0.min;
      const spliced = hp.min && ringOf(G, hp.min).includes(om);
      if (!spliced) {
        const nextBind = Object.keys(lastLocals(c, i + 1)).find((k) => !(k in L) && !(k in c.args));
        if (nextBind) return `${escHtml(nextBind)}: remember ${nextBind === 'ours_next' ? `our min's right neighbour ${K(G, G.get(hp.min).right)}` : `their min's left neighbour ${K(G, G.get(om).left)}`}`;
        return `${oname} is not empty, ${hname} is not empty → splice the two rings`;
      }
      if (hp.min === s0.min && G.get(om) && G.get(hp.min)) return `the rings are one; is ${K(G, om)} &lt; ${K(G, hp.min)}? ${kv(G.get(om).key) < kv(G.get(hp.min).key) ? '<b>yes</b> → their minimum is the new minimum' : '<b>no</b> → our minimum stays'}`;
      return `${fn}: ${oname}'s roots join ${hname}`;
    }
    case 'extract': {
      const sm = nodeOf(L, 'smallest');
      const s0 = snap(F, c.oid, c.start);
      if (!sm) return hp.min ? `${fn}: the minimum is ${K(G, hp.min)} — take it out` : `${hname} is empty → ${err('raise IndexError')}`;
      const promo = F.freezes.filter((f) => f.kind === 'promote' && f.c.parent === c.id);
      const pf = fz && fz.kind === 'promote' && fz.c.parent === c.id ? fz : null;
      if (pf) {
        const k = promo.indexOf(pf);
        const m0 = F.G[pf.start].get(pf.node);
        return `${pre}promote child ${K(G, pf.node)} (${k + 1} of ${promo.length}): out of ${K(G, sm)}'s child ring, into the root list${m0 && m0.mark ? ' — its mark ● is cleared: roots are never marked' : ''}`;
      }
      const leave = F.freezes.find((f) => f.kind === 'leave' && f.c.parent === c.id);
      if (fz && fz === leave) return `${pre}take ${K(G, sm)} out of the root ring`;
      const d = diff();
      if (kidDone('consolidate')) return `consolidate done → return ${K(G, sm)}'s key`;
      if (kidStarted('consolidate')) return `consolidate`;
      if (leave && leave.end <= i) return `${K(G, sm)} is out → consolidate the ${plural((F.struct[i].heaps.get(c.oid) || []).length, 'root')}`;
      if (hp.min !== s0.min && hp.min) return `${escHtml(hp.minName)} = ${K(G, hp.min)} (smallest.right) — ${muted('<i>temporary</i>: any root will do until consolidate finds the real minimum')}`;
      if (hp.min === null && s0.min) return `${K(G, sm)} was the only node → the heap is empty, nothing to consolidate`;
      if (hp.size !== s0.size) {
        const alone = G.get(sm).right === sm;
        return `${escHtml(hp.sizeName)} = ${hp.size}. Is ${K(G, sm)} alone in the root ring? ${alone ? '<b>yes</b> → the heap becomes empty' : '<b>no</b> → point min_node at a neighbour for now'}`;
      }
      if (d) return d;
      if (promo.length && promo.every((f) => f.end <= i)) return `all ${promo.length === 1 ? '1 child is' : `${promo.length} children are`} roots now`;
      const n = G.get(sm);
      if (kidDone('ring')) { const r = kidsOf(F, c, 'ring')[0]; return `children to promote: ${r.ringList.map((o) => K(G, o)).join(', ')} — one at a time`; }
      if (kidStarted('ring')) return `collect ${K(G, sm)}'s children first: moving them changes the ring`;
      return n.child ? `smallest = ${K(G, sm)}: it has ${n.degree === 1 ? '1 child' : `${n.degree} children`} → each becomes a root first` : `smallest = ${K(G, sm)}: no children to promote`;
    }
    case 'maxDeg': {
      const n = hp.size;
      if (ret) return `${fn} → ⌊log_φ ${n}⌋ = ⌊${(Math.log(n) / Math.log(PHI)).toFixed(2)}⌋ = <b>${escHtml(py(val))}</b> — a root of degree d has at least F(d + 2) ≥ φ^d nodes below it, so no degree can be bigger`;
      return `${fn}: the biggest degree ${plural(n, 'node')} allow (φ = ${PHI.toFixed(3)}, the golden ratio)`;
    }
    case 'consolidate': return consCaption(F, i, c, out, { L, ret, hp, G });
    case 'link': {
      const ch = c.nodeArgs.child, pa = c.nodeArgs.parent;
      const d = diff();
      if (ret) return `${K(G, ch)} is now a child of ${K(G, pa)} — ${K(G, pa)} has degree <b>${G.get(pa).degree}</b>`;
      if (i === c.start) return `${fn}: ${K(G, ch)} (degree ${G0.get(ch).degree}) goes under ${K(G, pa)} (degree ${G0.get(pa).degree}) — ${K(G, pa)} ≤ ${K(G, ch)}, so heap order holds`;
      if (d) return pre + d;
      if (kidDone('removeRing') && !kidStarted('addLeft')) return `${pre}${G.get(pa).child ? `add ${K(G, ch)} to ${K(G, pa)}'s child ring, left of ${K(G, G.get(pa).child)}` : `${K(G, pa)} has no children yet → its child pointer names ${K(G, ch)}`}`;
      return `${pre}${fn}: ${K(G, ch)} under ${K(G, pa)}`;
    }
    case 'decrease': {
      const node = c.node;
      const nk = Object.entries(c.args).find(([k]) => k !== 'self' && !c.nodeArgs[k]);
      const newKey = nk ? nk[1] : undefined;
      const k0 = G0.get(node) ? G0.get(node).key : undefined;
      if (c.exc && kv(newKey) > kv(k0)) return `new key ${escHtml(keyStr(newKey))} &gt; current key ${escHtml(keyStr(k0))} → ${err('raise ValueError')}: keys only go down`;
      const n = G.get(node);
      if (same(n.key, k0) && !same(newKey, k0)) return kv(newKey) > kv(k0) ? `new key ${escHtml(keyStr(newKey))} &gt; ${escHtml(keyStr(k0))} → ${err('raise ValueError')}` : `${fn}(${escHtml(keyStr(k0))} → ${escHtml(keyStr(newKey))}): set the new key, then check heap order`;
      if (kidStarted('cut') && !kidDone('cascade') && !kidDone('cut')) return `cut`;
      if (kidDone('cut') && !kidStarted('cascade')) return `${K(G, node)} is a root now → its old parent lost a child: cascading_cut`;
      const parent = L.parent;
      if (!parent) return `key ${escHtml(keyStr(k0))} → <b>${escHtml(keyStr(n.key))}</b>`;
      const cutDone = !kidsOf(F, c, 'cut').length || kidDone('cascade');
      if (changed('parent') && !kidsOf(F, c, 'cut').length) {
        const P = parent.node;
        if (!P) return `${K(G, node)} is a root → no parent, nothing can break heap order`;
        return `${K(G, node)} ≥ parent ${K(G, P)} → heap order holds, nothing moves`;
      }
      if (changed('parent') && parent.node) return `${K(G, node)} &lt; parent ${K(G, parent.node)} → ${err('heap order broken')} → cut ${K(G, node)} off`;
      const cutCall = kidsOf(F, c, 'cut').find((k) => k.start === i + 1);
      if (cutCall) return `cut(${K(G, node)}, ${K(G, parent.node)}): move ${K(G, node)} and its subtree to the root list`;
      const casCall = kidsOf(F, c, 'cascade').find((k) => k.start === i + 1);
      if (casCall) return `${K(G, parent.node)} just lost a child → cascading_cut(${K(G, parent.node)})`;
      if (cutDone) {
        if (hp.min === node && snap(F, c.oid, i - 1).min !== node) return `${escHtml(hp.minName)} = ${K(G, node)}: the new minimum`;
        if (ret) return `${fn} done`;
        if (hp.min === node) return `${K(G, node)} is already the minimum (add_root saw to that)`;
        const less = hp.min && kv(n.key) < kv(G.get(hp.min).key);
        return `${K(G, node)} &lt; min ${K(G, hp.min)}? ${less ? '<b>yes</b> → it becomes the minimum' : '<b>no</b> → the minimum stays'}`;
      }
      return `${fn}: ${K(G, node)}`;
    }
    case 'cut': {
      const node = c.node, pa = c.nodeArgs.parent;
      const d = diff();
      if (ret) return `${pre}${K(G, node)} is a root now, with its subtree — ${K(G, pa)} has degree ${G.get(pa).degree}`;
      if (i === c.start) return `${fn}: detach ${K(G, node)} from ${K(G, pa)}; its whole subtree becomes a separate tree in the root list`;
      if (d) return pre + d;
      if (kidDone('removeRing') && !kidStarted('addRoot')) return `${pre}${K(G, pa)} lost a child: degree ${G.get(pa).degree} → ${G.get(pa).degree - 1}`;
      if (!kidStarted('removeRing')) {
        const n0 = G0.get(node), p0 = G0.get(pa);
        if (n0.right === node) return `${pre}${K(G, node)} is ${K(G, pa)}'s only child → ${K(G, pa)}.child = None`;
        if (p0.child === node) return `${pre}${K(G, pa)}.child names ${K(G, node)} → point it at the next child ${K(G, n0.right)}`;
        return `${pre}${K(G, pa)}.child names ${K(G, p0.child)}, not ${K(G, node)} → leave it`;
      }
      return `${pre}${fn}: ${K(G, node)} from ${K(G, pa)}`;
    }
    case 'cascade': {
      const node = c.node;
      const n0 = G0.get(node), n = G.get(node);
      if (ret) return `${fn}(${K(G, node)}) done`;
      if (!('parent' in L) || i === c.start) return `${fn}(${K(G, node)}): ${K(G, node)} just lost a child — was it the second?`;
      const P = L.parent.node;
      if (!P) return `${K(G, node)} is a root → <b>stop</b>: a root has no parent to lose`;
      if (!n0.mark) return n.mark ? `${K(G, node)} is marked ● — one more lost child and it gets cut too` : `${K(G, node)} lost its <b>first</b> child → mark it ● and stop`;
      if (kidDone('cascade')) return `back in ${fn}(${K(G, node)})`;
      if (kidDone('cut')) return `${K(G, node)} is a root now → move up: ${fn}(${K(G, P)})`;
      return `${K(G, node)} is already marked ● → this is its <b>second</b> lost child → cut it from ${K(G, P)} too, then check ${K(G, P)}`;
    }
    case 'delete': {
      const node = c.node;
      if (kidDone('extract')) return `${K(G0, node)} is gone`;
      if (kidDone('decrease')) return `${K(G, node)} is the minimum now → extract_min removes it`;
      return `${fn}(${K(G0, node)}): lower its key to −∞ so it becomes the minimum, then extract_min removes it`;
    }
    default: {
      const d = diff();
      return d || `${fn}`;
    }
  }
}
function fzName(F, fz) {
  const G0 = F.G[fz.start];
  if (fz.kind === 'link') return `link ${KT(G0, fz.c.nodeArgs.child)} under ${KT(G0, fz.c.nodeArgs.parent)}`;
  if (fz.kind === 'cut') return `cut ${KT(G0, fz.c.node)}`;
  if (fz.kind === 'promote') { const all = F.freezes.filter((f) => f.kind === 'promote' && f.c.parent === fz.c.parent); return `promote child ${KT(G0, fz.node)} (${all.indexOf(fz) + 1} of ${all.length})`; }
  if (fz.kind === 'leave') return `remove ${KT(G0, fz.node)}`;
  return fz.c.fn;
}
const k0 = (name) => (name === 'ours_next' ? ' (right of our minimum)' : name === 'theirs_last' ? ' (left of their minimum)' : '');

function excText(F, op, label) {
  if (op.exc === 'IndexError') return `${label} raised <b>IndexError</b> — ${escHtml(heapName(F, op.oid))} is empty`;
  if (op.exc === 'ValueError') {
    const nk = Object.entries(op.args).find(([k]) => k !== 'self' && !op.nodeArgs[k]);
    return `${label} raised <b>ValueError</b> — ${escHtml(keyStr(nk ? nk[1] : '?'))} is bigger than the current key ${K(F.G[op.start], op.node)}`;
  }
  return `${label} raised <b>${escHtml(op.exc)}</b>`;
}


// consolidate (Q7): each line is told from what it is about to do — the next
// step of the same frame shows its effect (a new root, degree, other, a swap,
// a slot written, a link call).
function consCaption(F, i, c, out, x) {
  const { L, ret, hp, G } = x;
  const tbl = out.table;
  const fn = escHtml(c.fn);
  if (ret) {
    const roots = F.struct[i].heaps.get(c.oid) || [];
    return `${fn} done: ${plural(roots.length, 'tree')}, degrees ${roots.map((o) => G.get(o).degree).join(', ')} — all different; ${plural(kidsOf(F, c, 'link').length, 'link')}, min ${K(G, hp.min)}`;
  }
  const md = kidsOf(F, c, 'maxDeg')[0];
  if (!tbl) {
    if (md && md.hasRet && md.retAt < i) return `max_degree is ${escHtml(py(md.ret))} → a table of ${md.ret + 1} slots, one per possible degree 0–${md.ret}`;
    return `${fn}: link roots of equal degree until every root has a different degree. First size a table: one slot per possible degree`;
  }
  const r = c.ringCall;
  if (!r || r.start > i) return `${escHtml(tbl.name)} = [None × ${tbl.slots.length}]: slots for degrees 0–${tbl.slots.length - 1}. Next, snapshot the root list — linking will change the ring while we walk it`;
  const items = r.ringList;
  const own = c.locals.map(([s]) => s);
  const k = own.indexOf(i);
  const prevS = k > 0 ? own[k - 1] : null, nextS = k >= 0 && k + 1 < own.length ? own[k + 1] : null;
  const Lp = prevS !== null ? lastLocals(c, prevS) : {};
  const Ln = nextS !== null ? lastLocals(c, nextS) : {};
  const slotsOf = (M) => { const e = Object.values(M).find((y) => y.list); return e ? e.list.map((y) => (y ? y.node : null)) : null; };
  const root = nodeOf(L, 'root'), other = nodeOf(L, 'other');
  const deg = L.degree && typeof L.degree.val === 'number' ? L.degree.val : null;
  const hN = nextS !== null ? snap(F, c.oid, nextS) : hp;

  // Final phase: scan the table for the new minimum.
  if (c.finalAt !== null && c.finalAt <= i) {
    const j = tbl.active;
    const head = i === c.finalAt ? `all roots sit in the table → ${escHtml(hp.minName)} = None; scan the slots for the new minimum. ` : '';
    if (j === null || j >= tbl.slots.length) return `table scanned → the minimum is ${K(G, hp.min)}`;
    if (F.steps[i].line === c.forLine) return `${head}slot ${j}: ${tbl.slots[j] ? K(G, tbl.slots[j]) : 'empty → skip'}`;
    const cand = tbl.slots[j];
    if (!cand) return `slot ${j} is empty → skip`;
    if (hN && hN.min !== hp.min) return `${escHtml(hp.minName)} = ${K(G, cand)}`;
    const f = own.find((s) => s > i && F.steps[s].line === c.forLine);
    const hF = snap(F, c.oid, f !== undefined ? f : c.end);
    if (hF && hF.min === cand && hp.min !== cand) return hp.min ? `is ${K(G, cand)} &lt; min ${K(G, hp.min)}? <b>yes</b> → new minimum` : `${K(G, cand)} is the first root found → the minimum so far`;
    return `is ${K(G, cand)} &lt; min ${K(G, hp.min)}? <b>no</b> → keep the minimum`;
  }

  // The line that resets min_node (the loop is over).
  if (hN && hN.min === null && hp.min !== null) {
    const roots = tbl.slots.filter(Boolean);
    return `all ${plural(items.length, 'root')} visited: degrees ${roots.map((o) => G.get(o).degree).join(', ')} all differ → ${plural(roots.length, 'tree')}. Now find the minimum among them`;
  }
  const call = kidsOf(F, c).find((x) => x.start > i && (nextS === null || x.start < nextS));
  if (call && call.kind === 'link') {
    const ch = call.nodeArgs.child, pa = call.nodeArgs.parent;
    return `link: ${K(G, ch)} goes under ${K(G, pa)} — both have degree ${G.get(pa).degree}, the tree of ${K(G, pa)} becomes degree ${G.get(pa).degree + 1}`;
  }
  let idx = -1;
  for (const [s, rec] of c.locals) { if (s > i) break; const o = nodeOf(rec, 'root'); if (idx + 1 < items.length && o === items[idx + 1]) idx++; }
  const rN = nodeOf(Ln, 'root'), oN = nodeOf(Ln, 'other');
  const slots = tbl.slots, slotsN = slotsOf(Ln);
  if (root && other && rN === other && oN === root) return `${K(G, other)} &lt; ${K(G, root)} → swap them: the smaller key ${K(G, other)} stays a root`;
  if (oN && oN !== other && rN === root) return `slot ${deg} is taken by ${K(G, oN)} → other = ${K(G, oN)}, a root with the same degree`;
  if (slotsN) {
    const j = slotsN.findIndex((o, q) => o !== slots[q]);
    if (j >= 0 && slotsN[j] === null) return `empty slot ${j}: ${K(G, root)}'s tree has degree ${j + 1} now, so it moves on`;
    if (j >= 0) return `park ${K(G, slotsN[j])} in slot ${j}${idx + 1 < items.length ? '' : ' — the last root'}`;
  }
  if (rN && rN !== root) return `next root from the snapshot: ${K(G, rN)} (${idx + 2} of ${items.length})`;
  const dN = Ln.degree && typeof Ln.degree.val === 'number' ? Ln.degree.val : null;
  if (dN !== null && (dN !== deg || changedIter(Lp, L))) {
    if (deg !== null && dN === deg + 1 && nodeOf(Lp, 'root') === root) return `degree ${deg} → ${dN}: look at the next slot`;
    return `${changedIter(Lp, L) ? `root ${K(G, root)} (${idx + 1} of ${items.length}): ` : ''}degree = ${K(G, root)}'s degree = <b>${dN}</b>`;
  }
  // A test line: the while (is the slot taken?) or the if (which key is smaller?).
  if (oN && nodeOf(Lp, 'other') !== other) {
    const less = kv(G.get(other).key) < kv(G.get(root).key);
    return `is ${K(G, other)} &lt; ${K(G, root)}? ${less ? `<b>yes</b> → swap, so ${K(G, other)} stays a root` : `<b>no</b> → ${K(G, root)} stays a root, ${K(G, other)} goes under it`}`;
  }
  if (root && deg !== null && slots[deg] === root) return idx + 1 < items.length ? `next root from the snapshot` : `no roots left in the snapshot → leave the loop`;
  if (root && deg !== null) {
    const occ = slots[deg];
    return `is slot ${deg} taken? ${occ ? `<b>yes</b>, by ${K(G, occ)} → two trees of degree ${deg}: link them` : `<b>no</b> → park ${K(G, root)} there`}`;
  }
  return `walk the snapshot: ${plural(items.length, 'root')}`;
}
const changedIter = (Lp, L) => nodeOf(Lp, 'root') !== nodeOf(L, 'root');
