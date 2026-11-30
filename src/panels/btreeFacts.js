/* ═══════════════ B-Tree facts (2026-11-30 B-tree design) ═══════════════
   Pure trace analysis for panels/btree.js (no DOM). A node holds a key list
   and a child list, so this does not build on bstFacts (left / right):
   - analyseTables (hashShared) finds the tree instance and every call on it;
   - G[i]: every node's keys and children at step i, carried over from the
     last step that recorded it when a step's mem misses it;
   - each call's node argument and locals (recorded while innermost);
   - freeze windows: split / merge / borrow calls, start → return;
   - case chains per operation, read from the calls it makes.
   frameAt() builds the view model of one step: the nodes to draw (frozen
   while a list operation runs), key copies, path / scan / tags, the rules
   strip, the case chain, counters and the caption.
   shortcut: attribute, method and local NAMES below; upgrade to structural
   detection if learners' code uses other names. */

import { isRef, attrsOf, py, h, analyseTables, snap, topId, inside } from './hashShared.js';

export { py };

export const ROOT_NAMES = ['root', '_root'];
export const T_NAMES = ['t', 'min_degree', 'order', 'degree', '_t'];
export const KEYS_NAMES = ['keys', '_keys', 'key_list'];
export const KIDS_NAMES = ['children', 'child', 'kids', '_children'];
const SIZE_NAMES = ['length', 'size', 'count', 'n', '_length', '_size'];
const NODE_ARGS = ['node', 'x', 'parent', 'current', 'cur', 'n'];
const KEY_ARGS = ['key', 'k', 'target', 'value'];
const KINDS = {
  search: ['search', 'search_aux', '_search', 'find', '_search_aux'],
  contains: ['__contains__', 'contains'],
  insert: ['insert', 'add', 'put'],
  insNF: ['insert_non_full', '_insert_non_full', 'insert_nonfull'],
  split: ['split_child', '_split_child', 'split'],
  delete: ['delete', 'remove', '__delitem__'],
  delAux: ['delete_aux', '_delete', '_delete_aux', 'delete_key'],
  delInner: ['delete_from_inner', 'delete_internal_node', '_delete_internal', 'delete_from_non_leaf'],
  fill: ['fill_child', 'fill', '_fill', 'fix_child'],
  borrowL: ['borrow_from_left', 'borrow_from_prev', 'borrow_left'],
  borrowR: ['borrow_from_right', 'borrow_from_next', 'borrow_right'],
  merge: ['merge_children', 'merge', '_merge'],
  min: ['get_min', 'get_minimal', 'minimum', 'min_key', 'get_successor_key'],
  max: ['get_max', 'get_maximal', 'maximum', 'max_key', 'get_predecessor_key'],
  height: ['height', 'get_height'],
  inorder: ['in_order', 'in_order_aux', 'inorder', 'traverse', 'in_order_traversal'],
  print: ['print_tree', 'print_levels', 'display', 'show'],
  keyIdx: ['key_index', 'find_key', '_key_index', 'find_index'],
  full: ['is_full'],
  len: ['__len__'],
  init: ['__init__'],
};
const WALKERS = ['search', 'insNF', 'delAux'];
const LIST_OPS = ['split', 'merge', 'borrowL', 'borrowR'];

export function btKind(fn) {
  for (const [kind, names] of Object.entries(KINDS)) if (names.includes(fn)) return kind === 'init' ? null : kind;
  return 'other';
}

const listOf = (nodes, v) => { const l = isRef(v) && nodes[String(v.ref)]; return l && l.t === 'list' ? l : null; };
function nodeShape(nd, nodes) {
  if (!nd || nd.t !== 'inst') return null;
  const a = attrsOf(nd);
  const keys = KEYS_NAMES.find((n) => a.has(n) && listOf(nodes, a.get(n)));
  const kids = KIDS_NAMES.find((n) => a.has(n) && listOf(nodes, a.get(n)));
  return keys && kids ? { cls: nd.cls, keys, kids } : null;
}
function findShape(steps) {
  for (const st of steps) {
    const nodes = st.mem && st.mem.nodes;
    if (!nodes) continue;
    for (const nd of Object.values(nodes)) { const s = nodeShape(nd, nodes); if (s) return s; }
  }
  return null;
}

// The tree instance `oid` at this step (no walk: the nodes come from G).
function treeAt(step, oid, shape) {
  const nodes = step.mem && step.mem.nodes;
  const t = nodes && nodes[oid];
  if (!t || t.t !== 'inst' || !shape || t.cls === shape.cls) return null;
  const a = attrsOf(t);
  const rootName = ROOT_NAMES.find((n) => a.has(n));
  const tName = T_NAMES.find((n) => a.has(n) && typeof a.get(n) === 'number');
  if (!rootName || !tName) return null;
  const r = a.get(rootName);
  if (!isRef(r)) return null;
  const rn = nodes[String(r.ref)];
  if (!rn || rn.cls !== shape.cls) return null;
  const sizeName = SIZE_NAMES.find((n) => a.has(n) && typeof a.get(n) === 'number');
  return { oid: String(oid), cls: t.cls, rootName, root: String(r.ref), t: a.get(tName), size: sizeName ? a.get(sizeName) : null, sizeName: sizeName || 'size' };
}

function buildG(F) {
  const sh = F.shape;
  F.G = [];
  let prev = new Map();
  for (const st of F.steps) {
    const nodes = st.mem && st.mem.nodes;
    const cur = new Map(prev);
    if (nodes && sh) {
      for (const [id, nd] of Object.entries(nodes)) {
        if (nd.t !== 'inst' || nd.cls !== sh.cls) continue;
        const a = attrsOf(nd);
        const kl = listOf(nodes, a.get(sh.keys)), cl = listOf(nodes, a.get(sh.kids));
        if (!kl || !cl) continue;
        cur.set(id, { oid: id, keys: kl.items.filter((x) => !isRef(x) && !(x && typeof x === 'object')), kids: cl.items.filter(isRef).map((x) => String(x.ref)) });
      }
    }
    F.G.push(cur);
    prev = cur;
  }
}

// Node-valued (oid / null) and scalar locals of the innermost frame.
function localsAt(F, i) {
  const st = F.steps[i];
  const roots = (st.mem && st.mem.roots) || {};
  const nodes = {}, vals = {};
  for (const [name, v] of Object.entries(st.locals || {})) {
    if (name === 'self') continue;
    const r = roots[name];
    if (isRef(r) && F.G[i].has(String(r.ref))) nodes[name] = String(r.ref);
    else if (v === null) nodes[name] = null;
    else if (typeof v === 'number' || typeof v === 'boolean') vals[name] = v;
    else if (isRef(r) && st.mem.nodes[String(r.ref)] && st.mem.nodes[String(r.ref)].t === 'list') {
      const l = st.mem.nodes[String(r.ref)];
      vals[name] = l.items.every((x) => isRef(x) && F.G[i].has(String(x.ref))) ? { nodes: l.items.map((x) => String(x.ref)) } : { list: l.items.filter((x) => !isRef(x)) };
    }
  }
  return { nodes, vals };
}
export const lastLocals = (c, i) => { let m = null; for (const [s, x] of c.locals || []) { if (s > i) break; m = x; } return m || { nodes: {}, vals: {} }; };

const fmt = (keys) => `[${(keys || []).map((k) => py(k, 8)).join(', ')}]`;
const hk = (keys) => h(fmt(keys).slice(1, -1) === '' ? '[]' : fmt(keys), 60).replace(/^'|'$/g, '');
const N = (G, o) => (o && G.get(o) ? `<b>${escHtml(fmt(G.get(o).keys))}</b>` : 'None');
const kk = (x) => h(x, 14);
const escHtml = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const muted = (s) => `<span class="tp-cap-muted">${s}</span>`;
const isLeaf = (G, o) => !!o && G.has(o) && G.get(o).kids.length === 0;

export function analyse(steps) {
  const shape = findShape(steps);
  const F = analyseTables(steps, (st, oid) => treeAt(st, oid, shape), btKind);
  F.shape = shape;
  if (!shape) { F.G = steps.map(() => new Map()); return F; }
  buildG(F);
  F.kids = new Map();
  for (const c of F.calls.values()) {
    c.locals = [];
    const p = F.calls.get(c.parent);
    if (p) { if (!F.kids.has(p.id)) F.kids.set(p.id, []); F.kids.get(p.id).push(c); }
  }
  for (const list of F.kids.values()) list.sort((a, b) => a.start - b.start);
  for (let i = 0; i < steps.length; i++) {
    const c = F.calls.get(topId(steps[i]));
    if (!c) continue;
    const m = localsAt(F, i);
    if (!c.locals.length) {
      for (const k of Object.keys(m.nodes)) if (!(k in c.args)) delete m.nodes[k];
      for (const k of Object.keys(m.vals)) if (!(k in c.args)) delete m.vals[k];
    }
    c.locals.push([i, m]);
  }
  for (const c of F.calls.values()) {
    const first = c.locals.length ? c.locals[0][1] : { nodes: {} };
    c.nodeArg = NODE_ARGS.find((n) => n in c.args && first.nodes[n]) || null;
    c.startNode = c.nodeArg ? first.nodes[c.nodeArg] : null;
    c.keyArg = KEY_ARGS.find((n) => n in c.args) || null;
    c.key = c.keyArg ? c.args[c.keyArg] : undefined;
    let op = c;
    while (op.op !== null && F.calls.get(op.op)) op = F.calls.get(op.op);
    c.top = op;
  }
  F.freezes = [...F.calls.values()].filter((c) => LIST_OPS.includes(c.kind))
    .map((c) => ({ c, start: c.start, end: c.hasRet ? c.retAt : c.end + 1 }));
  chains(F);
  return F;
}

export const treeFound = (F) => F.tables.length > 0;

const kidsOf = (F, c, kind) => (F.kids.get(c.id) || []).filter((k) => !kind || k.kind === kind);
const intArg = (c, names) => { const n = names.find((x) => typeof c.args[x] === 'number'); return n ? c.args[n] : undefined; };

// The case chain of every insert / delete, from the calls it makes.
function chains(F) {
  for (const op of F.calls.values()) {
    if (op.op !== null || (op.kind !== 'insert' && op.kind !== 'delete')) continue;
    const ev = [];
    const within = [...F.calls.values()].filter((c) => c !== op && inside(c, op)).sort((a, b) => a.start - b.start);
    for (const c of within) {
      const G = F.G[c.start];
      if (c.kind === 'split') {
        const p = F.calls.get(c.parent);
        const pn = G.get(c.startNode);
        const ci = intArg(c, ['i', 'index', 'idx']);
        const child = pn && ci !== undefined ? pn.kids[ci] : null;
        const what = p && p.kind === 'insert' ? 'root split' : isLeaf(G, child) ? 'leaf split' : 'inner split';
        const keys = child && G.get(child) ? G.get(child).keys : [];
        ev.push({ at: c.start, short: what, text: `${what}: ${fmt(keys)} → ${py(keys[Math.floor(keys.length / 2)], 8)} moves up`, action: `${what} ${hk(keys)}` });
      }
      if (c.kind === 'insNF' && isLeaf(G, c.startNode)) {
        ev.push({ at: c.start, short: 'into leaf', text: `leaf ${fmt(G.get(c.startNode).keys)} takes ${py(c.key, 8)}`, action: `leaf ${hk(G.get(c.startNode).keys)} takes ${kk(c.key)}` });
      }
      if (c.kind === 'fill') {
        const ci = intArg(c, ['i', 'index', 'idx']);
        const pn = G.get(c.startNode);
        const inner = pn && ci !== undefined && !isLeaf(G, pn.kids[ci]) ? ' (inner)' : '';
        const k = kidsOf(F, c).find((x) => ['borrowL', 'borrowR', 'merge'].includes(x.kind));
        if (!k) continue;
        let short, text;
        if (k.kind === 'borrowL') { short = 'Case 3a borrow left'; text = `Case 3a · borrow from the left sibling${inner}`; }
        else if (k.kind === 'borrowR') { short = 'Case 3a borrow right'; text = `Case 3a · borrow from the right sibling${inner}`; }
        else {
          const mi = intArg(k, ['i', 'index', 'idx']);
          const left = mi !== undefined && ci !== undefined && mi < ci;
          short = `Case 3b merge ${left ? 'left' : 'right'}`;
          text = `Case 3b · merge with the ${left ? 'left' : 'right'} sibling${inner}`;
        }
        ev.push({ at: c.start, short, text, action: `${short.toLowerCase()}${inner}` });
      }
      if (c.kind === 'delInner') {
        const ks = kidsOf(F, c);
        const has = (kind) => ks.some((x) => x.kind === kind);
        const ki = intArg(c, ['i', 'index', 'idx']);
        const key = G.get(c.startNode) && ki !== undefined ? G.get(c.startNode).keys[ki] : c.key;
        if (has('max')) ev.push({ at: c.start, short: 'Case 2a', text: `Case 2a · ${py(key, 8)} → predecessor`, action: `case 2a predecessor replaces ${kk(key)}` });
        else if (has('min')) ev.push({ at: c.start, short: 'Case 2b', text: `Case 2b · ${py(key, 8)} → successor`, action: `case 2b successor replaces ${kk(key)}` });
        else if (has('merge')) ev.push({ at: c.start, short: 'Case 2c', text: `Case 2c · merge around ${py(key, 8)}`, action: `case 2c merge around ${kk(key)}` });
      }
      if (c.kind === 'delAux' && isLeaf(G, c.startNode) && G.get(c.startNode).keys.some((k) => sameKey(k, c.key))) {
        ev.push({ at: c.start, short: 'Case 1', text: `Case 1 · remove ${py(c.key, 8)} from the leaf`, action: `case 1 removes ${kk(c.key)}` });
      }
    }
    // Root shrink: the root becomes its own child during the operation.
    for (let i = op.start + 1; i <= op.end; i++) {
      const a = snap(F, op.oid, i - 1), b = snap(F, op.oid, i);
      if (a && b && a.root !== b.root && F.G[i - 1].get(a.root) && F.G[i - 1].get(a.root).kids.includes(b.root)) {
        ev.push({ at: i, short: 'root shrinks', text: 'root shrinks · the tree gets one level shorter', action: 'the root shrinks' });
      }
    }
    op.chain = ev.sort((a, b) => a.at - b.at);
  }
}
const sameKey = (a, b) => JSON.stringify(a) === JSON.stringify(b);

function reach(G, root) {
  const out = [];
  const seen = new Set();
  const walk = (o, d) => { if (!o || seen.has(o) || !G.has(o)) return; seen.add(o); out.push([o, d]); for (const k of G.get(o).kids) walk(k, d + 1); };
  walk(root, 0);
  return out;
}

function opAt(F, i) {
  for (const e of F.steps[i].stack || []) { const c = F.calls.get(e.id); if (c && c.op === null) return { op: c, live: true }; }
  let last = null;
  for (const c of F.calls.values()) if (c.op === null && c.start <= i && (!last || c.start > last.start)) last = c;
  return last ? { op: last, live: false } : null;
}

function opLabel(op, name) {
  const args = Object.entries(op.args).filter(([k]) => k !== 'self').map(([, v]) => py(v, 12));
  if (op.kind === 'contains') return `${args[0]} in ${name}`;
  if (op.kind === 'len') return `len(${name})`;
  return `${name}.${op.fn}(${args.join(', ')})`;
}

export function frameAt(F, i) {
  const st = F.steps[i];
  const at = opAt(F, i);
  const op = at ? at.op : null;
  const meta = (op && F.tables.find((x) => x.oid === op.oid)) || F.tables.find((x) => x.first <= i) || null;
  const out = {
    tree: null, name: meta ? meta.name : 'tree', nodes: new Map(), display: [], freeze: null, marks: new Map(),
    keyMarks: new Map(), copies: new Set(), edges: new Map(), scan: null, tags: [], levelHi: new Set(),
    rules: null, chain: null, counters: null, caption: '', stack: [], op: null, badge: null, result: null, visits: new Map(), flashes: new Map(),
  };
  if (!meta || meta.first > i) { out.caption = 'No tree yet.'; return out; }
  const t = snap(F, meta.oid, i);
  if (!t) return out;
  const G = F.G[i];
  const Gp = i > 0 ? F.G[i - 1] : null;
  out.tree = t;
  const frames = (st.stack || []).map((e) => F.calls.get(e.id)).filter((c) => c && c.oid === t.oid);
  const rets = new Map((st.ret || []).map((r) => [r.id, r.value]));
  const inner = frames[frames.length - 1] || null;

  // What to draw: the tree; while a list operation runs, also every node it
  // started with and the nodes its locals hold (a new right node, a merged one).
  const fz = F.freezes.filter((f) => f.c.oid === t.oid && f.start <= i && i < f.end).pop() || null;
  const shown = new Map(reach(G, t.root));
  if (fz) {
    const t0 = snap(F, t.oid, fz.start);
    out.freeze = { nodes: F.G[fz.start], root: t0 ? t0.root : t.root };
    for (const [o, d] of reach(F.G[fz.start], out.freeze.root)) if (!shown.has(o)) shown.set(o, d);
  }
  for (const c of frames) for (const o of Object.values(lastLocals(c, i).nodes)) if (o && G.has(o) && !shown.has(o)) shown.set(o, null);
  for (const [o] of shown) out.nodes.set(o, G.get(o));
  out.display = [...shown.keys()];

  // A key in two nodes: the copy is where it was on the previous step.
  const where = new Map();
  for (const o of out.display) for (const k of G.get(o).keys) { const s = JSON.stringify(k); if (!where.has(s)) where.set(s, []); where.get(s).push(o); }
  for (const [s, os] of where) {
    if (os.length < 2) continue;
    const old = os.filter((o) => Gp && Gp.get(o) && Gp.get(o).keys.some((k) => JSON.stringify(k) === s));
    const keep = os.find((o) => !old.includes(o)) || os[0];
    for (const o of os) if (o !== keep) out.copies.add(`${s}@${o}`);
  }

  // Path and the current node.
  const walkers = frames.filter((c) => WALKERS.includes(c.kind) && c.startNode);
  for (const c of walkers) out.marks.set(c.startNode, 'path');
  for (let k = 1; k < walkers.length; k++) out.edges.set(`${walkers[k - 1].startNode}>${walkers[k].startNode}`, 'path');
  const cur = walkers[walkers.length - 1];
  if (cur) out.marks.set(cur.startNode, 'active');

  // The scan marker and the gap chosen to go down.
  const scanFrame = [...frames].reverse().find((c) => c.startNode && typeof lastLocals(c, i).vals.i === 'number' && (c.kind === 'keyIdx' || WALKERS.includes(c.kind) || c.kind === 'fill' || c.kind === 'delInner' || c.kind === 'split'));
  if (scanFrame && (scanFrame.kind === 'keyIdx' || !frames.some((c) => c.kind === 'keyIdx'))) {
    const v = lastLocals(scanFrame, i).vals.i;
    out.scan = { node: scanFrame.startNode, i: v, gap: scanFrame.kind !== 'keyIdx' };
  }
  if (cur && !frames.some((c) => c.kind === 'keyIdx')) {
    const v = lastLocals(cur, i).vals.i;
    const n = G.get(cur.startNode);
    if (typeof v === 'number' && n && n.kids[v] && !(n.keys[v] !== undefined && sameKey(n.keys[v], cur.key))) out.edges.set(`${cur.startNode}>${n.kids[v]}`, 'go');
  }

  // Tags: the current node, then node locals of the frames (innermost first).
  const tags = [];
  const addTag = (name, o) => { if (o && shown.has(o) && !tags.some((x) => x.name === name)) tags.push({ name, target: o }); };
  if (cur) addTag('node', cur.startNode);
  for (const c of [...frames].reverse()) for (const [name, o] of Object.entries(lastLocals(c, i).nodes)) addTag(name, o);
  out.tags = tags;

  // Key marks: found / duplicate / the answer of get_min / get_max / search.
  if (op && (op.kind === 'search' || op.kind === 'contains') && op.hasRet && op.retAt <= i && op.ret !== false) {
    if (op.key !== undefined) out.keyMarks.set(JSON.stringify(op.key), 'found');
  }
  if (op && op.kind === 'insert' && op.exc && op.excAt <= i) out.keyMarks.set(JSON.stringify(op.key), 'dup');
  for (const [id, val] of rets) {
    const c = F.calls.get(id);
    if (c && (c.kind === 'min' || c.kind === 'max')) out.keyMarks.set(JSON.stringify(val), 'found');
  }
  if (op && op.exc === 'KeyError' && op.excAt <= i) {
    const miss = [...F.calls.values()].filter((c) => c.exc && inside(c, op) && c.startNode).pop();
    if (miss) out.marks.set(miss.startNode, 'miss');
  }

  // In order: the result list and visit numbers; print_tree: the level.
  const rl = [...frames].reverse().map((c) => lastLocals(c, i).vals.result).find((x) => x && x.list);
  if (rl) {
    out.result = { name: 'result', items: rl.list };
    rl.list.forEach((k, n) => out.visits.set(JSON.stringify(k), n + 1));
  } else if (op && op.kind === 'inorder' && op.hasRet && op.retAt <= i && Array.isArray(op.ret)) {
    out.result = { name: 'result', items: op.ret };
    op.ret.forEach((k, n) => out.visits.set(JSON.stringify(k), n + 1));
  }
  const lv = [...frames].reverse().map((c) => lastLocals(c, i).vals.level).find((x) => x && x.nodes);
  if (lv) for (const o of lv.nodes) out.levelHi.add(o);

  // Rules (over the nodes that hang from the root), paused while frozen.
  const T = t.t;
  const tn = reach(G, t.root);
  const leafDepths = new Set(tn.filter(([o]) => G.get(o).kids.length === 0).map(([, d]) => d));
  const seq = [];
  const walkKeys = (o) => { const n = G.get(o); if (!n) return; n.keys.forEach((k, j) => { if (n.kids[j]) walkKeys(n.kids[j]); seq.push(k); }); if (n.kids.length > n.keys.length) walkKeys(n.kids[n.keys.length]); };
  walkKeys(t.root);
  const badCount = tn.filter(([o]) => { const n = G.get(o).keys.length; return o === t.root ? n > 2 * T - 1 || (n === 0 && G.get(o).kids.length > 0) : n < T - 1 || n > 2 * T - 1; }).map(([o]) => o);
  const badKids = tn.filter(([o]) => { const n = G.get(o); return n.kids.length > 0 && n.kids.length !== n.keys.length + 1; }).map(([o]) => o);
  out.rules = {
    paused: !!fz,
    items: [
      // ≤, not <: a predecessor / successor sits in two places until it is deleted from its leaf.
      { n: '1', text: 'keys sorted', ok: seq.every((k, j) => j === 0 || seq[j - 1] <= k) },
      { n: '2', text: `${T - 1} to ${2 * T - 1} keys per node`, ok: !badCount.length },
      { n: '3', text: 'k keys → k + 1 children', ok: !badKids.length },
      { n: '4', text: 'leaves at one depth', ok: leafDepths.size <= 1 },
    ],
  };
  if (!fz) for (const o of [...badCount, ...badKids]) out.marks.set(o, out.marks.get(o) === 'active' ? 'active-bad' : 'bad');

  // Flashes: keys that arrived in a node this step; a thin child about to be entered.
  if (Gp) for (const o of out.display) {
    const a = Gp.get(o), b = G.get(o);
    if (!b) continue;
    for (const k of b.keys) if (!a || !a.keys.some((x) => sameKey(x, k))) out.flashes.set(`k:${JSON.stringify(k)}`, 'bt-arrive');
  }
  if (cur && cur.kind === 'delAux') {
    const v = lastLocals(cur, i).vals.i;
    const n = G.get(cur.startNode);
    const ch = n && typeof v === 'number' ? n.kids[v] : null;
    if (ch && G.get(ch).keys.length === T - 1 && !kidsOf(F, cur, 'fill').some((x) => x.start <= i)) out.flashes.set(`min:${ch}`, 'bt-thin');
  }

  // Header: op, chain, counters, stack.
  const height = (() => { let d = 1, o = t.root; while (o && G.get(o) && G.get(o).kids.length) { o = G.get(o).kids[0]; d++; } return d; })();
  const keyCount = tn.reduce((s, [o]) => s + G.get(o).keys.length, 0);
  const extra = [['height', height], ['t', T]];
  if (op && op.oid === t.oid) {
    const within = [...F.calls.values()].filter((c) => inside(c, op) && c.start <= i);
    const visited = new Set(within.filter((c) => WALKERS.includes(c.kind) && c.startNode).map((c) => c.startNode));
    extra.push(['visited', visited.size], ['splits', within.filter((c) => c.kind === 'split').length],
      ['merges', within.filter((c) => c.kind === 'merge').length], ['borrows', within.filter((c) => c.kind === 'borrowL' || c.kind === 'borrowR').length]);
    out.op = { label: opLabel(op, out.name), live: at.live };
    if (op.exc && op.excAt <= i) out.badge = { kind: 'err', text: op.exc };
    const ev = (op.chain || []).filter((e) => e.at <= i);
    if (ev.length) out.chain = ev.map((e, k) => ({ short: e.short, text: e.text, current: k === ev.length - 1 }));
  }
  out.counters = { size: t.size !== null ? t.size : keyCount, sizeName: t.sizeName, extra };
  out.stack = [...frames].reverse().map((c) => ({
    label: `${c.fn}(${Object.entries(c.args).filter(([k]) => k !== 'self').slice(0, 3).map(([k, v]) => `${k}=${k === c.nodeArg && c.startNode && F.G[c.start].get(c.startNode) ? fmt(F.G[c.start].get(c.startNode).keys) : py(v, 12)}`).join(', ')})`,
    active: c === inner && !rets.has(c.id),
    ret: rets.has(c.id) ? py(rets.get(c.id), 16) : null,
  }));
  out.caption = caption(F, i, t, out, { at, op, frames, rets, inner, fz, height, keyCount }) || '';
  return out;
}

// What the previous line changed: keys, children, new nodes, the root.
function diffText(F, i, t, out) {
  const G = F.G[i], Gp = i > 0 ? F.G[i - 1] : null;
  if (!Gp) return null;
  const parts = [];
  for (const o of out.display) {
    const a = Gp.get(o), b = G.get(o);
    if (!b) continue;
    if (!a) { parts.push(`new node ${escHtml(fmt(b.keys))}`); continue; }
    if (!sameKey(a.keys, b.keys)) {
      const add = b.keys.filter((k) => !a.keys.some((x) => sameKey(x, k)));
      const gone = a.keys.filter((k) => !b.keys.some((x) => sameKey(x, k)));
      const copies = add.filter((k) => out.copies.has(`${JSON.stringify(k)}@${o}`) === false && out.display.some((p) => p !== o && G.get(p).keys.some((x) => sameKey(x, k))));
      let s;
      if (add.length === 1 && !gone.length) s = `${kk(add[0])} goes into ${escHtml(fmt(a.keys))} → <b>${escHtml(fmt(b.keys))}</b>`;
      else if (gone.length === 1 && !add.length) s = `${kk(gone[0])} leaves ${escHtml(fmt(a.keys))} → <b>${escHtml(fmt(b.keys))}</b>`;
      else if (gone.length === 1 && add.length === 1) s = `${escHtml(fmt(a.keys))}: ${kk(gone[0])} → <b>${kk(add[0])}</b>`;
      else s = `${escHtml(fmt(a.keys))} → <b>${escHtml(fmt(b.keys))}</b>`;
      if (copies.length) s += muted(` (${copies.map((k) => py(k, 8)).join(', ')} is still in its old node for now)`);
      parts.push(s);
    }
    if (!sameKey(a.kids, b.kids)) {
      const add = b.kids.filter((k) => !a.kids.includes(k));
      const gone = a.kids.filter((k) => !b.kids.includes(k));
      const nk = (x) => escHtml(fmt(G.get(x) ? G.get(x).keys : []));
      if (add.length && !gone.length) parts.push(`${escHtml(fmt(b.keys))} links child ${add.map(nk).join(', ')}`);
      else if (gone.length && !add.length) parts.push(`${escHtml(fmt(b.keys))} drops child ${gone.map(nk).join(', ')}`);
      else parts.push(`children of ${escHtml(fmt(b.keys))} change`);
    }
  }
  const t0 = snap(F, t.oid, i - 1);
  if (t0 && t0.root !== t.root) parts.push(`${escHtml(t.rootName)} = ${N(G, t.root)}`);
  return parts.length ? parts.join('; ') : null;
}

function caption(F, i, t, out, ctx) {
  const { at, op, frames, rets, inner } = ctx;
  const G = F.G[i];
  const T = t.t;
  if (!op || op.oid !== t.oid || !out.op) {
    return `${escHtml(out.name)}: ${ctx.keyCount} key${ctx.keyCount === 1 ? '' : 's'}, height ${ctx.height}, t = ${T}`;
  }
  const label = escHtml(out.op.label);
  const summary = () => {
    const head = `${label} done — ${ctx.keyCount} key${ctx.keyCount === 1 ? '' : 's'}, height ${ctx.height}`;
    const acts = (op.chain || []).map((e) => e.action);
    return acts.length ? `${head} · ${acts.join(', ')}` : head;
  };
  if (!at.live) {
    if (op.exc === 'ValueError') return `${label} raised <b>ValueError</b> — ${kk(op.key)} is already in the tree`;
    if (op.exc === 'KeyError') {
      const miss = [...out.marks].find(([, m]) => m === 'miss');
      return `${label} raised <b>KeyError</b> — ${kk(op.key)} is not in the tree${miss ? ` (leaf ${N(G, miss[0])} does not hold it)` : ''}`;
    }
    if (op.kind === 'insert' || op.kind === 'delete') return summary();
    if (op.hasRet) {
      const v = op.ret;
      if (op.kind === 'search' && typeof v === 'string') return `${label} → node <b>${escHtml(v.replace(/^\w+ instance \{ (?:\w+: )?/, '').slice(0, 40))}</b>`;
      return `${label} → <b>${h(v, 60)}</b>`;
    }
    return `${label} done`;
  }
  const raw = (F.steps[i].stack || []).slice(-1)[0];
  if (raw && raw.oid != null && G.has(String(raw.oid))) {
    const o = String(raw.oid);
    const leaf = G.get(o).kids.length === 0;
    return `${escHtml(raw.fn)}: ${N(G, o)} ${raw.fn === 'is_leaf' ? `has ${leaf ? 'no children → <b>True</b>' : `${G.get(o).kids.length} children → <b>False</b>`}` : ''}`;
  }
  const c = inner;
  if (!c) return label;
  const ret = rets.has(c.id);
  const val = rets.get(c.id);
  const fn = escHtml(c.fn);
  const m = lastLocals(c, i);
  const node = c.startNode;
  const n = G.get(node);
  if (ret && c === op && (op.kind === 'insert' || op.kind === 'delete')) return summary();

  if (c.kind === 'full' && n) {
    const full = n.keys.length === 2 * T - 1;
    return `${fn}(${N(G, node)}): ${n.keys.length} of 2t − 1 = ${2 * T - 1} keys → <b>${full ? 'True' : 'False'}</b>`;
  }
  if (c.kind === 'keyIdx' && n) {
    const iv = m.vals.i;
    if (ret) {
      const here = typeof val === 'number' && n.keys[val] !== undefined && sameKey(n.keys[val], c.key);
      return `${fn} → <b>i = ${h(val)}</b>${here ? ` — ${kk(c.key)} is right here` : val === n.keys.length ? ` — ${kk(c.key)} is bigger than every key in ${N(G, node)}` : ` — ${kk(c.key)} &lt; ${kk(n.keys[val])}`}`;
    }
    if (typeof iv !== 'number') return `${fn}(${N(G, node)}, ${kk(c.key)}): scan from the left`;
    if (iv >= n.keys.length) return `end of ${N(G, node)} → stop: i = ${iv}`;
    return c.key > n.keys[iv] ? `${kk(c.key)} &gt; ${kk(n.keys[iv])} → next` : `${kk(c.key)} ≤ ${kk(n.keys[iv])} → stop: i = ${iv}`;
  }

  const diff = diffText(F, i, t, out);
  if (diff) {
    const pre = ctx.fz ? `${muted(`${escHtml(ctx.fz.c.fn)}:`)} ` : '';
    return pre + diff;
  }

  const kidsDone = (kind) => kidsOf(F, c, kind).some((k) => k.hasRet && k.retAt < i);
  // What the code saw when key_index returned (later lines change the node).
  const ki = kidsOf(F, c, 'keyIdx').find((k) => k.hasRet && k.retAt < i);
  const Gd = ki ? F.G[ki.retAt] : G;
  const nd = Gd.get(node);
  const ivd = ki ? ki.ret : undefined;
  const foundD = !!(nd && typeof ivd === 'number' && nd.keys[ivd] !== undefined && sameKey(nd.keys[ivd], c.key));
  const leafD = !!nd && nd.kids.length === 0;
  const childD = nd && typeof ivd === 'number' ? nd.kids[ivd] : null;
  const backUp = WALKERS.includes(c.kind) && kidsOf(F, c, c.kind).some((k) => k.hasRet && k.retAt < i);
  const kidStarted = (kind) => kidsOf(F, c, kind).some((k) => k.start <= i);
  const iv = m.vals.i;
  const child = n && typeof iv === 'number' ? n.kids[iv] : null;
  const found = n && typeof iv === 'number' && n.keys[iv] !== undefined && sameKey(n.keys[iv], c.key);

  switch (c.kind) {
    case 'search': {
      if (!node) return ret ? `${fn} → node ${escHtml(String(val).replace(/^\w+ instance \{ (?:\w+: )?/, '').slice(0, 30))}` : `${fn}(${kk(c.key)}): start at the root ${N(G, t.root)}`;
      if (ret) return `${fn} returns node ${N(G, node)}`;
      if (backUp) return `back up in ${N(G, node)} — pass the answer up`;
      if (!ki) return `${fn}: look for ${kk(c.key)} in ${N(G, node)}`;
      if (foundD) return `${kk(c.key)} == keys[${ivd}] → <b>found</b> in ${N(G, node)}`;
      if (leafD) return `${N(G, node)} is a leaf without ${kk(c.key)} → <b class="bst-cap-err">raise KeyError</b>`;
      return `${kk(c.key)} is not here → go down child ${ivd}: ${N(G, childD)}`;
    }
    case 'contains':
      return ret ? `${fn} → <b>${val ? 'True' : 'False'}</b>` : `is ${kk(c.key)} already in the tree?`;
    case 'insert': {
      const rootN = G.get(t.root);
      if (!kidsDone('contains') && !kidsDone('search')) return `${label}: first check that ${kk(c.key)} is not in the tree yet`;
      if (kidsOf(F, c, 'split').length && !kidStarted('split')) return `root ${N(G, t.root)} is <b>full</b> (2t − 1 = ${2 * T - 1} keys) → split it under a new root: the tree grows one level taller`;
      if (kidStarted('insNF')) return `${kk(c.key)} is in — size ${ctx.keyCount}`;
      return rootN && rootN.keys.length === 2 * T - 1 ? `root ${N(G, t.root)} is full → split it first` : `${kk(c.key)} is new → insert_non_full from the root ${N(G, t.root)}`;
    }
    case 'insNF': {
      if (!n) return null;
      if (ret) return `${fn} done`;
      if (backUp) return `back up in ${N(G, node)} — ${kk(c.key)} is in place below`;
      if (!ki) return `${fn}(${N(G, node)}): where does ${kk(c.key)} belong?`;
      if (leafD) return `leaf ${N(Gd, node)} has room → ${kk(c.key)} goes in at position ${ivd}`;
      const sp = kidsOf(F, c, 'split')[0];
      if (sp && sp.start > i) return `child ${iv} ${N(G, child)} is <b>full</b> → split it before going down`;
      if (sp && sp.hasRet && sp.retAt < i && !kidStarted('insNF')) {
        const up = n.keys[(intArg(sp, ['i', 'index', 'idx']) ?? iv)];
        return `${kk(c.key)} ${c.key > up ? '&gt;' : '&lt;'} ${kk(up)} (the key that moved up) → go down child ${iv}: ${N(G, child)}`;
      }
      return `child ${iv} ${N(G, child)} has room → go down`;
    }
    case 'split': {
      const ci = intArg(c, ['i', 'index', 'idx']);
      const G0 = F.G[c.start];
      const full = n0(G0, node, ci);
      if (ret) { const p = G.get(node); return `split done: ${N(G, p && p.kids[ci])} | ${kk(p && p.keys[ci])} ↑ | ${N(G, p && p.kids[ci + 1])}`; }
      if (full && i === c.start) return `split full ${escHtml(fmt(full.keys))}: middle ${kk(full.keys[T - 1])} moves up into ${N(G, node)}, the keys after it go to a new right node`;
      const nm = Object.keys(m.nodes).find((x) => !(x in c.args) && m.nodes[x] && !G0.has(m.nodes[x]));
      const prev = lastLocals(c, i - 1);
      if (m.vals.middle !== undefined && prev.vals.middle === undefined) return `middle = ${kk(m.vals.middle)} — it will move up`;
      if (nm && !(nm in prev.nodes)) return `${escHtml(nm)} = a new empty node`;
      if (m.vals.middle !== undefined) return `${fn}: move the keys after ${kk(m.vals.middle)} to the new node, then lift ${kk(m.vals.middle)}`;
      return `${fn}: split child ${ci} of ${N(G, node)}`;
    }
    case 'delete': {
      if (!kidStarted('delAux')) return `${label}: walk down from the root ${N(G, t.root)}`;
      const rootN = G.get(t.root);
      if (rootN && rootN.keys.length === 0 && rootN.kids.length) return `root ${N(G, t.root)} lost its last key → its only child becomes the root: the tree gets one level shorter`;
      return `${kk(c.key)} removed — size ${ctx.keyCount}`;
    }
    case 'delAux': {
      if (!n) return null;
      if (ret) return `${fn} done`;
      if (backUp) return `back up in ${N(G, node)} — ${kk(c.key)} is gone below`;
      if (!ki) return `${fn}(${N(G, node)}): where is ${kk(c.key)}?`;
      if (foundD && leafD) return Gd.get(node).keys.length !== n.keys.length ? `${kk(c.key)} removed from the leaf → return` : `<b>case 1</b>: ${kk(c.key)} is in leaf ${N(G, node)} → remove it`;
      if (foundD && kidsOf(F, c, 'delInner').some((k) => k.hasRet && k.retAt < i)) return `case 2 done in ${N(G, node)} → return`;
      if (foundD) return `<b>case 2</b>: ${kk(c.key)} is in inner node ${N(Gd, node)} → delete_from_inner`;
      if (leafD) return `leaf ${N(G, node)} does not hold ${kk(c.key)} → <b class="bst-cap-err">raise KeyError</b>`;
      const fl = kidsOf(F, c, 'fill')[0];
      if (fl && fl.start > i) return `child ${ivd} ${N(G, childD)} has only ${T - 1} key${T - 1 === 1 ? '' : 's'} (t − 1) → fix it before going down (<b>case 3</b>)`;
      if (fl && fl.hasRet && fl.retAt < i) return `fixed → go down child ${iv}: ${N(G, child)}`;
      return `child ${ivd} ${N(G, childD)} has ${childD && Gd.get(childD) ? Gd.get(childD).keys.length : 0} keys (≥ t) → go down`;
    }
    case 'delInner': {
      const ki = intArg(c, ['i', 'index', 'idx']);
      const key = n && ki !== undefined ? n.keys[ki] : c.key;
      const L = n && n.kids[ki], R = n && n.kids[ki + 1];
      const lk = L && G.get(L) ? G.get(L).keys.length : 0, rk = R && G.get(R) ? G.get(R).keys.length : 0;
      const ks = kidsOf(F, c);
      const pick = ks.find((x) => ['max', 'min', 'merge'].includes(x.kind));
      if (ret) return `${fn} done`;
      if (pick && pick.hasRet && pick.retAt < i) {
        if (pick.kind === 'max') return `predecessor ${kk(pick.ret)} replaces ${kk(c.key ?? key)} → now delete ${kk(pick.ret)} from the left child`;
        if (pick.kind === 'min') return `successor ${kk(pick.ret)} replaces ${kk(c.key ?? key)} → now delete ${kk(pick.ret)} from the right child`;
        return `merged → now delete ${kk(key)} from the merged child`;
      }
      if (!pick) return `${fn}: ${kk(key)} sits between ${N(G, L)} and ${N(G, R)}`;
      if (pick.kind === 'max') return `<b>case 2a</b>: left child ${N(G, L)} has ${lk} ≥ t keys → replace ${kk(key)} with its predecessor (the biggest key on the left)`;
      if (pick.kind === 'min') return `<b>case 2b</b>: left child ${N(G, L)} has only ${lk}, right child ${N(G, R)} has ${rk} ≥ t → replace ${kk(key)} with its successor`;
      return `<b>case 2c</b>: both children have only t − 1 keys → merge them around ${kk(key)}`;
    }
    case 'fill': {
      const ci = intArg(c, ['i', 'index', 'idx']);
      if (ret) return `${fn} → go down child <b>${h(val)}</b>${val !== ci ? ' (the merge moved it one place left)' : ''}`;
      const G0 = F.G[c.start];
      const p0 = G0.get(node);
      const L = p0 && ci > 0 ? p0.kids[ci - 1] : null, R = p0 && ci < p0.kids.length - 1 ? p0.kids[ci + 1] : null;
      const k = kidsOf(F, c).find((x) => ['borrowL', 'borrowR', 'merge'].includes(x.kind));
      const lk = L && G0.get(L) ? G0.get(L).keys.length : 0, rk = R && G0.get(R) ? G0.get(R).keys.length : 0;
      if (!k) return `${fn}: child ${ci} needs one more key`;
      if (k.hasRet && k.retAt < i) return `child ${ci} has t keys now → return its index`;
      if (k.kind === 'borrowL') return `left sibling ${N(G0, L)} has ${lk} ≥ t keys → <b>case 3a</b>: borrow from the left`;
      if (k.kind === 'borrowR') return `${L ? `left sibling ${N(G0, L)} has only ${lk}; ` : ''}right sibling ${N(G0, R)} has ${rk} ≥ t keys → <b>case 3a</b>: borrow from the right`;
      const mi = intArg(k, ['i', 'index', 'idx']);
      return mi < ci
        ? `last child, and its left sibling ${N(G0, L)} has only t − 1 keys → <b>case 3b</b>: merge with the left sibling`
        : `${L ? `left sibling ${N(G0, L)} and ` : ''}right sibling ${N(G0, R)} have only t − 1 keys → <b>case 3b</b>: merge with the right sibling`;
    }
    case 'borrowL': case 'borrowR': {
      const ci = intArg(c, ['i', 'index', 'idx']);
      const G0 = F.G[c.start];
      const p0 = G0.get(node);
      const left = c.kind === 'borrowL';
      const sib = p0 && p0.kids[left ? ci - 1 : ci + 1];
      const sep = p0 && p0.keys[left ? ci - 1 : ci];
      const sk = sib && G0.get(sib) ? (left ? G0.get(sib).keys[G0.get(sib).keys.length - 1] : G0.get(sib).keys[0]) : undefined;
      if (ret) return `${fn} done — the child has t keys now`;
      return `rotate through the parent: separator ${kk(sep)} drops into the child, the ${left ? 'left' : 'right'} sibling's ${left ? 'biggest' : 'smallest'} key ${kk(sk)} rises to replace it${sib && !isLeaf(G0, sib) ? ', and its end subtree moves across' : ''}`;
    }
    case 'merge': {
      const ci = intArg(c, ['i', 'index', 'idx']);
      const G0 = F.G[c.start];
      const p0 = G0.get(node);
      if (ret) return `${fn} done → ${N(G, G.get(node) && G.get(node).kids[ci])}`;
      return `merge ${N(G0, p0 && p0.kids[ci])} + ${kk(p0 && p0.keys[ci])} + ${N(G0, p0 && p0.kids[ci + 1])} into one node`;
    }
    case 'min': case 'max': {
      const o = m.nodes.node || node;
      const on = G.get(o);
      if (ret) return `the ${c.kind === 'min' ? 'smallest' : 'biggest'} key there is <b>${h(val)}</b>`;
      if (on && on.kids.length) return `${N(G, o)} is not a leaf → go ${c.kind === 'min' ? 'left' : 'right'}`;
      return `leaf ${N(G, o)} reached → ${c.kind === 'min' ? 'first' : 'last'} key`;
    }
    case 'height':
      return ret ? `${fn} → <b>${h(val)}</b> levels (every leaf is at the same depth)` : `${fn}: count levels down the left edge`;
    case 'inorder': {
      if (out.result && out.result.items.length) return `in order: child, key, child, … → ${escHtml(out.result.name)} = ${h(out.result.items, 60)}`;
      return `${fn}: child 0, key 0, child 1, key 1, …, last child`;
    }
    case 'print': {
      const d = m.vals.depth;
      if (out.levelHi.size) return `${typeof d === 'number' ? `level ${d}` : 'next level'}: ${[...out.levelHi].map((o) => N(G, o)).join('  ')}`;
      return `${fn}: print one level at a time, from the root down`;
    }
    case 'len':
      return `len → ${escHtml(out.name)}.${escHtml(t.sizeName)} = <b>${ctx.keyCount}</b>`;
    default:
      return null;
  }
}

const n0 = (G, p, ci) => { const pn = G.get(p); return pn && ci !== undefined ? G.get(pn.kids[ci]) : null; };
