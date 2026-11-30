/* ═══════════════ Binary heap facts (2026-11-30 binary heap design) ═══════════════
   Pure trace analysis for panels/bheap.js (no DOM). A heap is an instance
   holding a 0-based list of scalars read as a complete binary tree:
   - analyseTables (hashShared) finds every heap and every call on one;
   - tokens: each value gets an identity that follows swaps, appends, pops and
     the root overwrite of extract_min, so a value can glide (Q6, Q13);
   - each call's OWN locals (arguments plus names it binds or changes, or a
     name bound by a line this frame has run);
   - line roles from what the next step of the same frame shows (a child
     call, a bound name, a list change), so captions tell what a line does;
   - per top-level operation: comparisons, swaps, the path, the chain and the
     summary (Q10).
   frameAt() builds the view model of one step.
   shortcut: method and local NAMES below; upgrade to structural detection if
   learners' code uses other names. */

import { isRef, attrsOf, py, analyseTables, snap, topId, inside, same } from './hashShared.js';

export { py };

const LIST_NAMES = ['heap', 'data', 'items', 'array', 'arr', 'values', '_heap', '_data', 'elements', 'tree', 'h', 'a'];
const INDEX_NAMES = ['index', 'parent_index', 'left', 'right', 'smallest', 'largest', 'i', 'j', 'k', 'child', 'min_child', 'max_child', 'pos', 'idx', 'left_child_index', 'right_child_index'];
const KINDS = {
  len: ['__len__', 'size'],
  empty: ['is_empty', 'empty'],
  parent: ['parent', '_parent', 'parent_index', '_parent_index'],
  left: ['left_child', '_left_child', 'left', '_left', 'left_index'],
  right: ['right_child', '_right_child', 'right', '_right', 'right_index'],
  swap: ['swap', '_swap'],
  up: ['sift_up', '_sift_up', 'heapify_up', '_heapify_up', 'rise', 'bubble_up', 'percolate_up', 'swim'],
  down: ['sift_down', '_sift_down', 'heapify_down', '_heapify_down', 'sink', 'bubble_down', 'percolate_down', 'min_heapify', 'max_heapify'],
  insert: ['insert', 'push', 'add', 'heappush'],
  peek: ['peek', 'get_min', 'find_min', 'top', 'find_max'],
  extract: ['extract_min', 'extract_max', 'pop', 'delete_min', 'delete_max', 'get_max', 'remove_min', 'heappop', 'poll'],
  change: ['change_key', 'decrease_key', 'increase_key', 'update', 'replace_key'],
  build: ['heapify', 'build_heap', 'build', 'from_list'],
  levels: ['levels', 'print_levels', 'print_heap', 'display', 'show'],
  init: ['__init__'],
};

export function bheapKind(fn) {
  for (const [kind, names] of Object.entries(KINDS)) if (names.includes(fn)) return kind === 'init' ? null : kind;
  return 'other';
}

const scalar = (x) => x === null || typeof x === 'number' || typeof x === 'string' || typeof x === 'boolean';
function heapAt(step, oid) {
  const nodes = step.mem && step.mem.nodes;
  const t = nodes && nodes[oid];
  if (!t || t.t !== 'inst') return null;
  const a = attrsOf(t);
  for (const n of LIST_NAMES) {
    const v = a.get(n);
    const box = isRef(v) && nodes[String(v.ref)];
    if (box && box.t === 'list' && box.items.every(scalar)) return { oid: String(oid), cls: t.cls, listName: n, list: String(v.ref), items: box.items };
  }
  return null;
}

// ── locals ──
function visibleAt(F, i) {
  const st = F.steps[i];
  const roots = (st.mem && st.mem.roots) || {};
  const nodes = (st.mem && st.mem.nodes) || {};
  const out = {};
  for (const [name, v] of Object.entries(st.locals || {})) {
    if (name === 'self') continue;
    const r = roots[name];
    if (isRef(r)) {
      const nd = nodes[String(r.ref)];
      out[name] = nd && (nd.t === 'list' || nd.t === 'tuple') ? { list: nd.items } : { ref: String(r.ref) };
    } else if (scalar(v)) out[name] = { val: v };
  }
  return out;
}
const lastLocals = (c, i) => { let m = null; for (const [s, x] of c.locals || []) { if (s > i) break; m = x; } return m || {}; };
const num = (M, name) => (M[name] && typeof M[name].val === 'number' ? M[name].val : undefined);
const val = (M, name) => (M[name] && 'val' in M[name] ? M[name].val : undefined);

function ownPass(F, vis, withBind) {
  for (const c of F.calls.values()) { c.locals = []; c.own = new Set(Object.keys(c.args).filter((k) => k !== 'self')); c.base = null; c.ran = new Set(); c.prevLine = null; }
  for (let i = 0; i < F.steps.length; i++) {
    const c = F.calls.get(topId(F.steps[i]));
    if (!c) continue;
    const v = vis[i];
    if (!c.base) c.base = c.start > 0 ? vis[c.start - 1] : {};
    if (c.locals.length) {
      for (const [k, x] of Object.entries(v)) {
        if (c.own.has(k)) continue;
        if (!(k in c.base) || !same(c.base[k], x)) {
          c.own.add(k);
          if (!withBind) { const b = F.bind.get(c.fn) || new Map(); F.bind.set(c.fn, b); if (!b.has(k)) b.set(k, c.prevLine); }
        }
      }
      if (withBind) for (const [k, line] of F.bind.get(c.fn) || []) if (!c.own.has(k) && k in v && c.ran.has(line)) c.own.add(k);
    }
    const m = {};
    for (const k of c.own) if (k in v) m[k] = v[k];
    c.locals.push([i, m]);
    c.ran.add(F.steps[i].line);
    c.prevLine = F.steps[i].line;
  }
}

// ── tokens: identity for values that move (Q6) ──
function buildTokens(F) {
  F.tok = [];      // step → Map heap oid → token per index
  F.hand = [];     // step → [{ heap, tok, value }]  popped, not yet placed
  F.gone = [];     // step → [{ heap, tok, value }]  overwritten (the extracted minimum)
  F.vals = new Map();
  let next = 1;
  const S = new Map();
  const opStart = new Map();
  for (const c of F.calls.values()) if (c.op === null) opStart.set(c.start, c.oid);
  for (let i = 0; i < F.steps.length; i++) {
    const cur = new Map(), hand = [], gone = [];
    for (const t of F.tables) {
      if (t.first > i) continue;
      const hp = snap(F, t.oid, i);
      if (!hp) continue;
      let s = S.get(t.oid);
      const b = hp.items;
      if (!s) { s = { list: hp.list, items: b.slice(), toks: b.map(() => next++), limbo: [], gone: [] }; S.set(t.oid, s); }
      else {
        if (opStart.get(i) === t.oid) { s.limbo = []; s.gone = []; }
        const a = s.items;
        if (!same(a, b)) {
          let toks = s.toks.slice();
          if (b.length === a.length + 1 && same(a, b.slice(0, a.length))) toks.push(next++);
          else if (b.length === a.length - 1 && same(b, a.slice(0, b.length))) s.limbo.push({ tok: toks.pop(), value: a[a.length - 1] });
          else if (b.length === a.length && s.list === hp.list) {
            const d = [];
            for (let k = 0; k < a.length; k++) if (!same(a[k], b[k])) d.push(k);
            if (d.length === 2 && same(a[d[0]], b[d[1]]) && same(a[d[1]], b[d[0]])) [toks[d[0]], toks[d[1]]] = [toks[d[1]], toks[d[0]]];
            else for (const k of d) {
              const li = s.limbo.findIndex((x) => same(x.value, b[k]));
              if (li >= 0) { s.gone.push({ tok: toks[k], value: a[k] }); toks[k] = s.limbo[li].tok; s.limbo.splice(li, 1); }
            }
          } else { toks = b.map(() => next++); s.limbo = []; }
          s.toks = toks;
          s.items = b.slice();
        }
        s.list = hp.list;
      }
      cur.set(t.oid, s.toks.slice());
      for (const x of s.limbo) hand.push({ heap: t.oid, tok: x.tok, value: x.value });
      for (const x of s.gone) gone.push({ heap: t.oid, tok: x.tok, value: x.value });
    }
    F.tok.push(cur);
    F.hand.push(hand);
    F.gone.push(gone);
  }
}

// ── analysis ──
export function analyse(steps) {
  const F = analyseTables(steps, (st, oid) => heapAt(st, oid), bheapKind);
  if (!F.tables.length) return F;
  buildTokens(F);
  const vis = steps.map((_, i) => visibleAt(F, i));
  F.bind = new Map();
  ownPass(F, vis, false);
  ownPass(F, vis, true);
  F.kids = new Map();
  for (const c of F.calls.values()) {
    c.S = c.locals.map(([s]) => s);
    const p = F.calls.get(c.parent);
    if (p) { if (!F.kids.has(p.id)) F.kids.set(p.id, []); F.kids.get(p.id).push(c); }
    let op = c;
    while (op.op !== null && F.calls.get(op.op)) op = F.calls.get(op.op);
    c.top = op;
  }
  for (const list of F.kids.values()) list.sort((a, b) => a.start - b.start);
  // Min or max (Q3): the order that holds between operations; the class name breaks a tie.
  let minOk = 0, maxOk = 0;
  for (let i = 0; i < steps.length; i++) {
    if ((steps[i].stack || []).some((e) => F.calls.has(e.id))) continue;
    for (const t of F.tables) {
      const hp = t.first <= i ? snap(F, t.oid, i) : null;
      if (!hp || hp.items.length < 2) continue;
      if (orderOk(hp.items, 'min')) minOk++;
      if (orderOk(hp.items, 'max')) maxOk++;
    }
  }
  F.order = maxOk > minOk || (maxOk === minOk && /max/i.test(F.tables[0] && snap(F, F.tables[0].oid, F.tables[0].first).cls)) ? 'max' : 'min';
  // Layout depth per heap: the deepest level its list ever reaches.
  F.depth = new Map();
  for (const t of F.tables) {
    let n = 1;
    for (let i = t.first; i < steps.length; i++) { const hp = snap(F, t.oid, i); if (hp) n = Math.max(n, hp.items.length); }
    F.depth.set(t.oid, levelOf(n - 1));
  }
  for (const c of F.calls.values()) roles(F, c);
  opFacts(F);
  return F;
}

export const heapFound = (F) => F.tables.length > 0;
export const levelOf = (k) => (k <= 0 ? 0 : Math.floor(Math.log2(k + 1)));
const parentOf = (k) => Math.floor((k - 1) / 2);
const before = (F, a, b) => (F.order === 'min' ? a <= b : a >= b);   // in order: parent a, child b
function orderOk(items, order) {
  for (let k = 1; k < items.length; k++) {
    const p = items[parentOf(k)], c = items[k];
    if (order === 'min' ? p > c : p < c) return false;
  }
  return true;
}
const kidsOf = (F, c, kind) => (F.kids.get(c.id) || []).filter((k) => !kind || k.kind === kind);
const endOf = (c) => (c.hasRet ? c.retAt : c.end);
const within = (F, op) => [...F.calls.values()].filter((c) => inside(c, op)).sort((a, b) => a.start - b.start);
const itemsAt = (F, oid, i) => { const hp = snap(F, oid, i); return hp ? hp.items : []; };

// ── line roles (what the line about to run does, from the next step of the frame) ──
function listDiff(a, b) {
  if (same(a, b)) return null;
  if (b.length === a.length + 1 && same(a, b.slice(0, a.length))) return { kind: 'append', at: a.length };
  if (b.length === a.length - 1 && same(b, a.slice(0, b.length))) return { kind: 'pop', at: b.length, value: a[a.length - 1] };
  if (b.length === a.length) {
    const d = [];
    for (let k = 0; k < a.length; k++) if (!same(a[k], b[k])) d.push(k);
    if (d.length === 2 && same(a[d[0]], b[d[1]]) && same(a[d[1]], b[d[0]])) return { kind: 'swap', i: d[0], j: d[1] };
    if (d.length === 1) return { kind: 'set', at: d[0], from: a[d[0]], to: b[d[0]] };
  }
  return { kind: 'replace' };
}
function roles(F, c) {
  c.role = new Map();
  if (!F.lineRoles) F.lineRoles = new Map();
  const known = F.lineRoles.get(c.fn) || new Map();
  F.lineRoles.set(c.fn, known);
  let tests = 0, inited = false, parentBound = false;
  for (let k = 0; k < c.S.length; k++) {
    const s = c.S[k];
    const n = k + 1 < c.S.length ? c.S[k + 1] : undefined;
    if (c.hasRet && s === c.retAt) { c.role.set(s, { role: 'ret' }); continue; }
    const M = lastLocals(c, s), N = n !== undefined ? lastLocals(c, n) : M;
    const call = kidsOf(F, c).find((y) => y.start > s && (n === undefined || y.start < n)) || null;
    const changed = Object.keys(N).filter((x) => !same(M[x], N[x]));
    const diff = n !== undefined && c.oid ? listDiff(itemsAt(F, c.oid, s), itemsAt(F, c.oid, n)) : null;
    let r;
    if (call) r = { role: 'call', call };
    else if (diff) r = { role: 'list', diff };
    else if (changed.length) r = { role: 'bind', names: changed };
    else if (n !== undefined && c.hasRet && n === c.retAt) r = { role: 'last' };
    else r = { role: 'test' };
    // Iterations of sift_up / sift_down: index moves start a new one.
    if (r.role === 'bind' && changed.includes('index') && (c.kind === 'up' || c.kind === 'down')) { tests = 0; inited = false; parentBound = false; r.move = true; }
    const line = F.steps[s].line;
    if (r.role === 'bind' && c.kind === 'down' && changed.some((x) => x === 'smallest' || x === 'largest')) {
      const nm = changed.find((x) => x === 'smallest' || x === 'largest');
      if (num(N, nm) === num(N, 'index')) { inited = true; tests = 0; r.init = nm; known.set(line, { init: nm }); } else r.pick = nm;
    } else if (c.kind === 'down' && known.has(line) && known.get(line).init && (r.role === 'test' || r.role === 'bind')) {
      inited = true; tests = 0; r.init = known.get(line).init; r.role = 'bind'; r.names = r.names || [];
    }
    if (r.role === 'call' && call.kind === 'parent' && c.kind === 'up') parentBound = true;
    if (r.role === 'test' || r.role === 'last') {
      if (c.kind === 'down') { if (inited && r.role === 'test') { tests++; r.ord = tests; } else if (!inited) r.head = true; }
      if (c.kind === 'up') { if (parentBound) { r.cmp = true; parentBound = false; tests++; } else r.head = true; }
    }
    c.role.set(s, r);
  }
}

// ── per top-level operation: comparisons, swaps, path, chain (Q10) ──
function opFacts(F) {
  for (const op of F.calls.values()) {
    if (op.op !== null) continue;
    const all = within(F, op);
    const end = endOf(op);
    const ev = [];
    let cmps = 0, swaps = 0;
    const path = [];
    for (const c of all) {
      for (const s of c.S) {
        const r = c.role.get(s);
        if (!r) continue;
        if (c.kind === 'up' && r.cmp) { cmps++; const M = lastLocals(c, s); const it = itemsAt(F, c.oid, s); const k = num(M, 'index'), p = num(M, 'parent_index'); if (k !== undefined && p !== undefined && before(F, it[p], it[k])) ev.push({ at: s, short: `stop at ${k}`, text: `parent ${py(it[p])} ${F.order === 'min' ? '≤' : '≥'} ${py(it[k])}: stop at index ${k}` }); }
        if (c.kind === 'down' && r.ord && r.ord <= 2) {
          const M = lastLocals(c, s);
          const ch = num(M, r.ord === 1 ? 'left' : 'right');
          if (ch !== undefined && ch < itemsAt(F, c.oid, s).length) cmps++;
        }
        if (c.kind === 'down' && r.ord === 3) {
          const M = lastLocals(c, s);
          const sm = num(M, 'smallest') ?? num(M, 'largest');
          if (sm === num(M, 'index')) ev.push({ at: s, short: `stop at ${sm}`, text: `no child is ${F.order === 'min' ? 'smaller' : 'bigger'}: stop at index ${sm}` });
        }
      }
      if (c.kind === 'up' || c.kind === 'down') {
        const p = [];
        for (const [, m] of c.locals) { const k = num(m, 'index'); if (k !== undefined && p[p.length - 1] !== k) p.push(k); }
        path.push({ kind: c.kind, at: c.start, idx: p, call: c });
        const last = p[p.length - 1];
        if (c.kind === 'up' && last === 0 && p.length > 1) ev.push({ at: endOf(c), short: 'root', text: `reached the root: the new ${F.order === 'min' ? 'minimum' : 'maximum'}` });
      }
    }
    // List changes inside the operation: appends, swaps, pops, writes.
    for (let s = op.start + 1; s <= end; s++) {
      const d = listDiff(itemsAt(F, op.oid, s - 1), itemsAt(F, op.oid, s));
      if (!d) continue;
      if (d.kind === 'append') ev.push({ at: s, short: `append at ${d.at}`, text: `append at index ${d.at}` });
      else if (d.kind === 'swap') { swaps++; ev.push({ at: s, short: `swap ${d.j}↔${d.i}`, text: `swap index ${d.j} ↔ ${d.i}` }); }
      else if (d.kind === 'pop') ev.push({ at: s, short: `pop ${py(d.value)}`, text: `pop the last value ${py(d.value)}` });
      else if (d.kind === 'set') ev.push({ at: s, short: op.kind === 'extract' ? `${py(d.to)} → root` : `${py(d.from)} → ${py(d.to)}`, text: op.kind === 'extract' ? `${py(d.to)} fills the root` : `heap[${d.at}]: ${py(d.from)} → ${py(d.to)}` });
      else if (d.kind === 'replace') ev.push({ at: s, short: 'copy in', text: 'the list is copied in as it is' });
    }
    if (op.kind === 'build') for (const c of all) if (c.kind === 'down' && c.parent === op.id) ev.push({ at: c.start, short: `sift_down(${num(c.locals[0] ? c.locals[0][1] : {}, 'index')})`, text: `sift_down(${num(c.locals[0] ? c.locals[0][1] : {}, 'index')})` });
    if (op.exc) ev.push({ at: op.excAt, short: op.exc, text: `${op.exc}: the heap is empty` });
    op.chain = ev.sort((a, b) => a.at - b.at);
    op.cmps = cmps;
    op.swaps = swaps;
    op.path = path;
  }
}

// ── labels ──
const escHtml = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const muted = (s) => `<span class="tp-cap-muted">${s}</span>`;
const err = (s) => `<b class="bst-cap-err">${s}</b>`;
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
const B = (x) => `<b>${escHtml(py(x, 20))}</b>`;
const heapName = (F, oid) => { const t = F.tables.find((x) => x.oid === oid); return t ? t.name : 'heap'; };
function opLabel(F, op) {
  const name = heapName(F, op.oid);
  const a = Object.entries(op.args).filter(([k]) => k !== 'self');
  if (op.kind === 'len') return `len(${name})`;
  const first = op.locals.length ? op.locals[0][1] : {};
  return `${name}.${op.fn}(${a.map(([k, v]) => (first[k] && first[k].list ? py(first[k].list, 40) : py(v, 14))).join(', ')})`;
}
// Has this sift_down frame reached its init line in the current iteration?
const inited = (c, i) => { for (let k = c.S.indexOf(i); k >= 0; k--) { const r = c.role.get(c.S[k]); if (r.init) return true; if (r.move) return false; } return false; };
const valText = (v) => (v === true ? 'True' : v === false ? 'False' : v === null || v === undefined ? 'None' : py(v, 40));

// ── the view model of one step ──
export function frameAt(F, i) {
  const st = F.steps[i];
  const out = {
    heaps: [], order: F.order, marks: new Map(), edges: new Map(), arcs: [], ghosts: [], extras: [], tags: [],
    rules: null, chain: null, counters: null, caption: '', stack: [], op: null, badge: null, flashes: new Map(), sorted: null,
  };
  const metas = F.tables.filter((t) => t.first <= i);
  if (!metas.length) { out.caption = 'No heap yet.'; return out; }
  const frames = (st.stack || []).map((e) => F.calls.get(e.id)).filter(Boolean);
  const rets = new Map((st.ret || []).map((r) => [r.id, r.value]));
  const inner = frames[frames.length - 1] || null;
  let op = frames.find((c) => c.op === null) || null;
  const live = !!op;
  if (!op) for (const c of F.calls.values()) if (c.op === null && c.start <= i && (!op || c.start > op.start)) op = c;
  const focus = op && live ? op.oid : null;
  for (const t of metas) {
    const hp = snap(F, t.oid, i);
    if (!hp) continue;
    out.heaps.push({ oid: t.oid, name: t.name, listName: hp.listName, items: hp.items, toks: F.tok[i].get(t.oid) || [], depth: F.depth.get(t.oid), dim: !!focus && focus !== t.oid });
  }
  const K = (oid, k) => `${oid}:${k}`;
  const mark = (oid, k, m) => { if (oid && k !== undefined && k !== null && k >= 0 && !out.marks.has(K(oid, k))) out.marks.set(K(oid, k), m); };

  // Floating values: the popped last value ("in hand") and the extracted root.
  if (op && live) {
    const ex = frames.find((c) => c.kind === 'extract');
    const L = ex ? lastLocals(ex, i) : {};
    const name = (v, pref) => pref.find((n) => L[n] && same(L[n].val, v)) || pref.find((n) => L[n]) || '';
    for (const h of F.hand[i]) if (h.heap === op.oid) out.extras.push({ heap: h.heap, tok: h.tok, value: h.value, kind: 'hand', label: name(h.value, ['last', 'smallest', 'largest', 'max_elt', 'min_value']) });
    for (const g of F.gone[i]) if (g.heap === op.oid) out.extras.push({ heap: g.heap, tok: g.tok, value: g.value, kind: 'out', label: name(g.value, ['smallest', 'largest', 'max_elt', 'min_value', 'min_elt']) });
  }

  // Marks from the innermost frames (Q7, Q11, Q17).
  const L = inner ? lastLocals(inner, i) : {};
  const r = inner ? inner.role.get(i) : null;
  const hoid = inner ? inner.oid : null;
  const items = hoid ? itemsAt(F, hoid, i) : [];
  const size = items.length;
  if (inner) {
    for (const nm of INDEX_NAMES) {
      const k = num(L, nm);
      if (k === undefined || inner.kind === 'extract' || inner.kind === 'levels') continue;
      if (k < size) out.tags.push({ heap: hoid, idx: k, name: nm });
    }
  }
  const sw = frames.find((c) => c.kind === 'swap');
  if (sw) { const M = lastLocals(sw, i); mark(sw.oid, num(M, 'i'), 'swap'); mark(sw.oid, num(M, 'j'), 'swap'); }
  const helper = inner && (inner.kind === 'parent' || inner.kind === 'left' || inner.kind === 'right') ? inner : null;
  if (helper) {
    const k = num(lastLocals(helper, i), 'index');
    const res = helper.kind === 'parent' ? parentOf(k) : helper.kind === 'left' ? 2 * k + 1 : 2 * k + 2;
    mark(helper.oid, k, 'active');
    if (res < size) mark(helper.oid, res, helper.kind === 'parent' ? 'target' : 'child');
    else out.ghosts.push({ heap: helper.oid, idx: res });
    out.arcs.push({ heap: helper.oid, from: k, to: res, kind: res < size ? 'arc' : 'ghost' });
  }
  const sift = [...frames].reverse().find((c) => c.kind === 'up' || c.kind === 'down');
  if (sift) {
    const M = lastLocals(sift, i);
    const k = num(M, 'index');
    const n = itemsAt(F, sift.oid, i).length;
    if (sift.kind === 'up') {
      const p = num(M, 'parent_index');
      mark(sift.oid, k, 'active');
      if (p !== undefined && k !== undefined && p === parentOf(k) && k > 0) {
        mark(sift.oid, p, 'target');
        out.arcs.push({ heap: sift.oid, from: k, to: p, kind: 'arc' });
        out.edges.set(K(sift.oid, `${p}>${k}`), 'cmp');
      }
    } else {
      mark(sift.oid, k, 'active');
      const sm = num(M, 'smallest') ?? num(M, 'largest');
      for (const nm of ['left', 'right']) {
        const ch = num(M, nm);
        if (ch === undefined || k === undefined || (ch !== 2 * k + 1 && ch !== 2 * k + 2)) continue;
        if (ch < n) { mark(sift.oid, ch, sm === ch ? 'pick' : 'child'); out.edges.set(K(sift.oid, `${k}>${ch}`), 'cmp'); }
        else out.ghosts.push({ heap: sift.oid, idx: ch });
        out.arcs.push({ heap: sift.oid, from: k, to: ch, kind: ch < n ? 'arc' : 'ghost' });
      }
    }
  }
  // extract_min: the root is the answer until it is replaced.
  const ex = frames.find((c) => c.kind === 'extract');
  if (ex && !frames.some((c) => c.kind === 'down')) {
    const M = lastLocals(ex, i);
    const it = itemsAt(F, ex.oid, i);
    const ans = ['smallest', 'largest', 'max_elt', 'min_value'].find((nm) => M[nm]);
    if (ans && it.length && same(it[0], M[ans].val) && !F.gone[i].some((g) => g.heap === ex.oid)) mark(ex.oid, 0, 'answer');
  }
  // insert / change_key: the value being placed.
  if (op && live && op.kind === 'insert') {
    const app = F.tok[op.start].get(op.oid) || [];
    const now = F.tok[i].get(op.oid) || [];
    now.forEach((tk, k) => { if (!app.includes(tk)) mark(op.oid, k, 'new'); });
  }
  // heapify (Q15): leaves and finished subtrees are heaps.
  if (op && live && op.kind === 'build') {
    const done = within(F, op).filter((c) => c.kind === 'down' && c.parent === op.id && c.hasRet && c.retAt <= i);
    const firstDown = within(F, op).find((c) => c.kind === 'down' && c.parent === op.id);
    const n = itemsAt(F, op.oid, i).length;
    if (firstDown && firstDown.start <= i + 1) {
      const lastParent = parentOf(n - 1);
      for (let k = lastParent + 1; k < n; k++) mark(op.oid, k, 'ok');
      const sub = (k) => { if (k >= n) return; mark(op.oid, k, 'ok'); sub(2 * k + 1); sub(2 * k + 2); };
      for (const c of done) sub(num(c.locals[0][1], 'index'));
    }
  }
  // levels(): the slice being taken.
  const lv = frames.find((c) => c.kind === 'levels');
  if (lv) {
    const M = lastLocals(lv, i);
    const s0 = num(M, 'start'), w = num(M, 'width');
    if (s0 !== undefined && w !== undefined) for (let k = s0; k < Math.min(s0 + w, itemsAt(F, lv.oid, i).length); k++) mark(lv.oid, k, 'level');
  }

  // Rules (Q9) on the heap in focus (or the first): heap order, the root, the shape.
  const fh = out.heaps.find((h) => h.oid === (op ? op.oid : null)) || out.heaps[0];
  const bad = [];
  for (let k = 1; k < fh.items.length; k++) {
    const p = parentOf(k);
    if (!before(F, fh.items[p], fh.items[k])) { bad.push(k); out.edges.set(K(fh.oid, `${p}>${k}`), 'bad'); }
  }
  const word = F.order === 'min' ? 'minimum' : 'maximum';
  const best = fh.items.length ? fh.items.reduce((a, b) => (F.order === 'min' ? (b < a ? b : a) : (b > a ? b : a))) : null;
  out.rules = {
    items: [
      { n: '1', text: `heap order: parent ${F.order === 'min' ? '≤' : '≥'} child`, ok: !bad.length },
      { n: '2', text: `${fh.listName}[0] is the ${word}`, ok: !fh.items.length || same(fh.items[0], best) },
      { n: '3', text: 'complete tree: no gaps in the list', ok: true },
    ],
  };
  for (const k of bad) mark(fh.oid, k, 'bad');

  // Flashes: a value changed in place (change_key), a new token.
  if (i > 0) for (const h of out.heaps) {
    const d = listDiff(itemsAt(F, h.oid, i - 1), h.items);
    if (d && d.kind === 'set' && !F.gone[i].some((g) => g.heap === h.oid && (F.gone[i - 1] || []).every((x) => x.tok !== g.tok))) out.flashes.set(h.toks[d.at], 'bh-keychg');
  }

  // Header: op, chain, counters, stack, sorted output.
  const n = fh.items.length;
  const extra = [['height', n ? levelOf(n - 1) : 0]];
  if (op && op.oid === fh.oid && op.chain) {
    const ev = op.chain.filter((e) => e.at <= i);
    const swaps = ev.filter((e) => /^swap/.test(e.short)).length;
    let cmps = 0;
    for (const c of within(F, op)) for (const s of c.S) { if (s > i) break; const rr = c.role.get(s); if (!rr) continue; if (c.kind === 'up' && rr.cmp) cmps++; if (c.kind === 'down' && rr.ord && rr.ord <= 2) { const ch = num(lastLocals(c, s), rr.ord === 1 ? 'left' : 'right'); if (ch !== undefined && ch < itemsAt(F, c.oid, s).length) cmps++; } }
    extra.push(['comparisons', cmps], ['swaps', swaps]);
    out.op = { label: opLabel(F, op), live };
    if (op.exc && op.excAt <= i) out.badge = { kind: 'err', text: op.exc };
    if (ev.length) {
      const chain = ev.map((e, k) => ({ short: e.short, text: e.text, current: k === ev.length - 1 }));
      out.chain = chain.length > 7 ? [{ short: `… ${chain.length - 6} earlier`, text: '' }, ...chain.slice(-6)] : chain;
    }
  } else if (op) out.op = { label: opLabel(F, op), live };
  out.counters = { size: n, sizeName: `len(${fh.name})`, extra };
  out.stack = [...frames].reverse().map((c) => ({
    label: `${c.fn}(${Object.entries(c.args).filter(([k]) => k !== 'self').slice(0, 3).map(([k, v]) => { const f0 = c.locals.length ? c.locals[0][1] : {}; return `${k}=${f0[k] && f0[k].list ? py(f0[k].list, 18) : py(v, 12)}`; }).join(', ')})`,
    active: c === inner && !rets.has(c.id),
    ret: rets.has(c.id) ? valText(rets.get(c.id)) : null,
  }));
  // Heap sort (Q16): the run of extract_min calls on one heap.
  if (op && op.kind === 'extract') {
    const tops = [...F.calls.values()].filter((c) => c.op === null && c.start <= i).sort((a, b) => a.start - b.start);
    const run = [];
    for (let k = tops.length - 1; k >= 0; k--) { const c = tops[k]; if (c.kind !== 'extract' || c.oid !== op.oid) break; if (c.hasRet && c.retAt <= i) run.unshift(c.ret); }
    if (run.length) out.sorted = { name: heapName(F, op.oid), items: run, fresh: tops.some((c) => c.hasRet && c.retAt === i && c.kind === 'extract') };
  }
  out.caption = caption(F, i, out, { op, live, frames, inner, r, L, items }) || '';
  return out;
}

// ── captions ──
const QUERIES = ['len', 'empty', 'peek', 'levels', 'other'];
function pathText(p) { return p.idx.join(' → '); }
function summary(F, op, i, label) {
  if (op.exc) return `${label} raised <b>${escHtml(op.exc)}</b> — ${escHtml(heapName(F, op.oid))} is empty`;
  const end = Math.min(i, endOf(op));
  const it = itemsAt(F, op.oid, end);
  const n = it.length;
  const tail = `size ${n}, height ${n ? levelOf(n - 1) : 0}`;
  const work = `${plural(op.swaps, 'swap')}, ${plural(op.cmps, 'comparison')}`;
  const ret = op.hasRet ? op.ret : undefined;
  const word = F.order === 'min' ? 'minimum' : 'maximum';
  if (QUERIES.includes(op.kind)) return `${label} → <b>${escHtml(valText(ret))}</b>${op.kind === 'peek' ? muted(` — ${heapName(F, op.oid)}[0], O(1): nothing moves`) : ''}`;
  const p = op.path.find((x) => x.idx.length) || null;
  switch (op.kind) {
    case 'insert': {
      const at = p ? p.idx[0] : n - 1;
      const where = !p || p.idx.length === 1 ? (at === 0 ? 'the first value: it is the root' : `stays at index ${at}: its parent is ${F.order === 'min' ? 'smaller or equal' : 'bigger or equal'}`) : p.idx[p.idx.length - 1] === 0 ? `sifted up ${pathText(p)} — the new ${word}` : `sifted up ${pathText(p)}, stopped partway`;
      return `${label} done — appended at index ${at}, ${where} · ${work} · ${tail}`;
    }
    case 'extract': {
      if (!p) return `${label} → <b>${escHtml(py(ret))}</b> — it was the only value: the heap is empty`;
      return `${label} → <b>${escHtml(py(ret))}</b> — the last value went to the root and ${p.idx.length > 1 ? `sank ${pathText(p)}` : 'stayed there: no child beats it'} · ${work} · ${tail}`;
    }
    case 'change': {
      const d = op.chain.find((e) => /→/.test(e.short) && !/root/.test(e.short));
      const dir = p ? (p.kind === 'up' ? 'smaller → sifted up' : 'bigger → sifted down') : '';
      const moved = p && p.idx.length > 1 ? `${dir} ${pathText(p)}` : `${dir.split(' → ')[0]}, but it is already in order: nothing moves`;
      return `${label} done — ${d ? escHtml(d.short) : 'key changed'}: ${moved} · ${work} · ${tail}`;
    }
    case 'build': {
      const parents = op.path.filter((x) => x.kind === 'down' && x.call.parent === op.id).map((x) => x.idx[0]);
      return `${label} done — ${plural(parents.length, 'parent')} sifted down (${parents.join(', ')}), leaves left as they are · ${plural(op.swaps, 'swap')} for ${plural(n, 'value')}: O(n) · ${tail}`;
    }
    default: return ret !== undefined && ret !== null ? `${label} → <b>${escHtml(valText(ret))}</b>` : `${label} done`;
  }
}

function caption(F, i, out, x) {
  const { op, live, inner, r, L, items } = x;
  if (!op) { const h = out.heaps[0]; return `${escHtml(h.name)}: ${plural(h.items.length, 'value')}`; }
  const label = escHtml(opLabel(F, op));
  if (!live) return summary(F, op, i, label);
  const c = inner;
  if (!c || !r) return label;
  if (r.role === 'ret' && c === op) return summary(F, op, i, label);
  const fn = escHtml(c.fn);
  const hn = escHtml(heapName(F, c.oid));
  const ln = escHtml((out.heaps.find((h) => h.oid === c.oid) || {}).listName || 'heap');
  const size = items.length;
  const k = num(L, 'index');
  const lt = F.order === 'min' ? '&lt;' : '&gt;';
  const le = F.order === 'min' ? '≤' : '≥';
  const smaller = F.order === 'min' ? 'smaller' : 'bigger';
  const word = F.order === 'min' ? 'minimum' : 'maximum';
  const V = (idx) => (idx !== undefined && idx < size ? B(items[idx]) : 'None');
  const callCap = (y) => {
    const a = y.locals.length ? y.locals[0][1] : {};
    if (y.kind === 'parent') return null;
    if (y.kind === 'swap') return `swap(${num(a, 'i')}, ${num(a, 'j')}): ${V(num(a, 'i'))} ⇄ ${V(num(a, 'j'))}`;
    if (y.kind === 'up') return `sift_up(${num(a, 'index')}): ${V(num(a, 'index'))} may be ${smaller} than its parent`;
    if (y.kind === 'down') return `sift_down(${num(a, 'index')}): ${V(num(a, 'index'))} may be ${F.order === 'min' ? 'bigger' : 'smaller'} than a child — let it sink`;
    if (y.kind === 'empty') return 'first: is the heap empty?';
    return `${escHtml(y.fn)}(…)`;
  };

  switch (c.kind) {
    case 'len': return `len(${hn}) → len(self.${ln}) = <b>${size}</b>`;
    case 'empty': return `${fn}: len(self.${ln}) == 0? → <b>${size === 0 ? 'True' : 'False'}</b>`;
    case 'parent': case 'left': case 'right': {
      const kk = num(lastLocals(c, c.start), 'index');
      const res = c.kind === 'parent' ? parentOf(kk) : c.kind === 'left' ? 2 * kk + 1 : 2 * kk + 2;
      const f = c.kind === 'parent' ? `(${kk} − 1) // 2` : c.kind === 'left' ? `2·${kk} + 1` : `2·${kk} + 2`;
      const what = c.kind === 'parent' ? 'parent' : c.kind === 'left' ? 'left child' : 'right child';
      return `${what} of ${kk} = ${f} = <b>${res}</b>${res < size ? ` → ${V(res)}` : muted(` — past the end (size ${size}): no ${what}`)}`;
    }
    case 'swap': {
      const a = lastLocals(c, c.start);
      const ii = num(a, 'i'), jj = num(a, 'j');
      if (r.role === 'ret') return `swapped: ${ln}[${ii}] = ${V(ii)}, ${ln}[${jj}] = ${V(jj)}`;
      return `swap(${ii}, ${jj}): ${V(ii)} ⇄ ${V(jj)} — both views move at once`;
    }
    case 'up': {
      const p = num(L, 'parent_index');
      if (r.role === 'ret') return k === 0 ? `sift_up done: ${V(0)} reached the root — the new ${word}` : `sift_up done: ${V(k)} settles at index ${k}`;
      if (r.role === 'call' && r.call.kind === 'parent') return `parent of ${k} = (${k} − 1) // 2 = <b>${parentOf(k)}</b> → ${V(parentOf(k))}`;
      if (r.role === 'call') return callCap(r.call);
      if (r.move) return `index = parent_index = ${p}: follow ${V(p)} up`;
      if (r.cmp) {
        const ok = before(F, items[p], items[k]);
        return ok ? `is parent ${V(p)} ${F.order === 'min' ? '&gt;' : '&lt;'} ${V(k)}? <b>no</b> (${escHtml(py(items[p]))} ${le} ${escHtml(py(items[k]))}) → heap order holds → stop` : `is parent ${V(p)} ${F.order === 'min' ? '&gt;' : '&lt;'} ${V(k)}? <b>yes</b> → ${err('out of order')} → swap them`;
      }
      if (r.role === 'last') {
        const rr = [...c.S].filter((s) => s < i).map((s) => c.role.get(s));
        if (rr.length && rr[rr.length - 1].cmp) return `break: ${V(k)} stays at index ${k}${rr.some((x) => x.move) ? ' — partway up' : ' — no swap needed'}`;
        return k === 0 ? `index 0: ${V(0)} is the root → stop` : `index ${k}: stop`;
      }
      if (r.head) return i === c.start ? `sift_up(${k}): ${V(k)} may be ${smaller} than its parent` : k > 0 ? `index ${k} &gt; 0: not the root yet → look at its parent` : `index 0: the root — nothing above it`;
      return fn;
    }
    case 'down': {
      const left = num(L, 'left'), right = num(L, 'right');
      const smN = r.pick || r.init || (L.largest ? 'largest' : 'smallest');
      const sm = num(L, smN);
      if (r.role === 'ret') return `sift_down done: ${V(k)} settles at index ${k}`;
      if (r.role === 'call' && (r.call.kind === 'left' || r.call.kind === 'right')) {
        const ch = r.call.kind === 'left' ? 2 * k + 1 : 2 * k + 2;
        return `${r.call.kind} child of ${k} = 2·${k} + ${r.call.kind === 'left' ? 1 : 2} = <b>${ch}</b>${ch < size ? ` → ${V(ch)}` : muted(` — ≥ size ${size}: past the end, no ${r.call.kind} child`)}`;
      }
      if (r.role === 'call' && r.call.kind === 'down') return `${escHtml(r.call.fn)}(${num(r.call.locals[0][1], 'index')}): carry on one level down`;
      if (r.role === 'call') return callCap(r.call);
      if (r.role === 'bind' && r.names.includes('size') && !('size' in L)) return `size = ${size}: a child index ≥ ${size} does not exist`;
      if (r.init) return `${escHtml(r.init)} = ${k}: assume ${V(k)} is the ${smaller} of the three`;
      if (r.pick) { const nn = num(lastLocals(c, c.S[c.S.indexOf(i) + 1]), r.pick); return `${escHtml(r.pick)} = ${nn === left ? 'left' : 'right'} (index ${nn}, ${V(nn)})`; }
      if (r.move) { const nk = num(lastLocals(c, c.S[c.S.indexOf(i) + 1]), 'index'); return `index = ${escHtml(smN)} = ${nk}: follow ${V(nk)} down`; }
      if (r.head) return i === c.start ? `sift_down(${k}): ${V(k)} may be ${F.order === 'min' ? 'bigger' : 'smaller'} than a child` : `index ${k}: compare ${V(k)} with its children`;
      if (r.ord === 1) return left >= size ? `left child ${left} ≥ size ${size}: no children at all` : `is left child ${V(left)} ${lt} ${V(sm)}? <b>${(F.order === 'min' ? items[left] < items[sm] : items[left] > items[sm]) ? 'yes' : 'no'}</b>`;
      if (r.ord === 2) return right >= size ? `right child ${right} ≥ size ${size}: no right child${left < size ? ` — only a left child` : ''}` : `is right child ${V(right)} ${lt} ${V(sm)}? <b>${(F.order === 'min' ? items[right] < items[sm] : items[right] > items[sm]) ? 'yes' : 'no'}</b>`;
      if (r.role === 'last' && inited(c, i)) return `break: ${V(k)} stays at index ${k}${c.S.some((s) => s < i && c.role.get(s).move) ? '' : ' — it never had to move'}`;
      if (r.ord === 3 || r.role === 'last') return sm === k ? `${escHtml(smN)} == index: ${left !== undefined && left >= size ? 'no children' : `no child is ${smaller} than ${V(k)}`} → heap order holds → stop` : `${escHtml(smN)} = ${sm} ≠ ${k}: the ${smaller} child ${V(sm)} must go above ${V(k)} → swap`;
      return fn;
    }
    case 'insert': {
      if (r.role === 'list' && r.diff.kind === 'append') { const at = r.diff.at; return `append ${B(num(L, 'value') ?? items[at])} at index ${at}: the next free spot keeps the tree complete${at ? ` (its parent: index ${parentOf(at)})` : ' — the first value is the root'}`; }
      if (r.role === 'call') return callCap(r.call);
      return fn;
    }
    case 'peek': {
      const em = kidsOf(F, c, 'empty').find((y) => y.hasRet && y.retAt < i);
      if (r.role === 'call') return callCap(r.call);
      if (em && em.ret === true) return `${hn} is empty → ${err('raise IndexError')}`;
      return `return ${ln}[0] = ${V(0)}: the ${word} is always at the root — O(1), nothing moves`;
    }
    case 'extract': {
      const em = kidsOf(F, c, 'empty').find((y) => y.hasRet && y.retAt < i);
      const ans = ['smallest', 'largest', 'max_elt', 'min_value'].find((nm) => L[nm]);
      if (r.role === 'call') return callCap(r.call);
      if (em && em.ret === true && !ans) return `${hn} is empty → ${err('raise IndexError')}`;
      if (r.role === 'list' && r.diff.kind === 'pop') return `last = ${ln}.pop() → ${B(r.diff.value)}: take the LAST cell away, so the tree stays complete`;
      if (r.role === 'list' && r.diff.kind === 'set') return `${ln}[0] = last: ${B(r.diff.to)} takes the root's place (${B(r.diff.from)} is set aside as the answer) — ${B(r.diff.to)} may be ${F.order === 'min' ? 'bigger' : 'smaller'} than its children`;
      if (r.role === 'bind' && !ans) { const nm = r.names[0]; const v = val(lastLocals(c, c.S[c.S.indexOf(i) + 1]), nm); return `${escHtml(nm)} = ${ln}[0] = ${B(v)}: the ${word} always sits at the root — that is the answer`; }
      if (r.role === 'last') return `return ${B(val(L, ans))}`;
      if (r.role === 'test') return size ? `${plural(size, 'value')} left → the last value fills the root's hole` : `it was the only value → the heap is empty, nothing to sift`;
      return fn;
    }
    case 'change': {
      const M0 = c.locals.length ? c.locals[0][1] : {};
      const kk = num(M0, 'index');
      if (r.role === 'list' && r.diff.kind === 'set') return `${ln}[${r.diff.at}] = ${B(r.diff.to)}: the key changes ${B(r.diff.from)} → ${B(r.diff.to)}`;
      if (r.role === 'bind') { const nm = r.names[0]; return `${escHtml(nm)} = ${ln}[${kk}] = ${B(val(lastLocals(c, c.S[c.S.indexOf(i) + 1]), nm))}`; }
      if (r.role === 'call') return callCap(r.call);
      if (r.role === 'test') {
        const nv = items[kk];
        const ov = val(L, 'old_value');
        const up = F.order === 'min' ? nv < ov : nv > ov;
        return up ? `${B(nv)} ${lt} ${B(ov)}: ${smaller} → only its parent can be out of order → sift_up` : `${B(nv)} is ${F.order === 'min' ? 'bigger' : 'smaller'} → only its children can be out of order → sift_down${2 * kk + 1 >= size ? muted(` (index ${kk} has no children: nothing to fix)`) : ''}`;
      }
      return fn;
    }
    case 'build': {
      const first = c.locals.length ? c.locals[0][1] : {};
      const vals = Object.values(first).find((y) => y.list);
      if (r.role === 'list') return `copy the ${vals ? plural(vals.list.length, 'value') : 'values'} in as they are: a complete tree, but ${err('heap order is broken')} — fix it bottom-up`;
      if (r.role === 'call' && r.call.kind === 'parent') { const a = num(r.call.locals[0][1], 'index'); return `the last parent = parent(${a}) = (${a} − 1) // 2 = <b>${parentOf(a)}</b>: indexes ${parentOf(a) + 1}–${a} are leaves — already heaps`; }
      if (r.role === 'call' && r.call.kind === 'down') { const a = num(r.call.locals[0][1], 'index'); return `sift_down(${a}): the subtrees below index ${a} are heaps already — sink ${V(a)} into them`; }
      if (r.role === 'bind' && r.names.includes('index')) { const nk = num(lastLocals(c, c.S[c.S.indexOf(i) + 1]), 'index'); return `next parent: index ${nk} (${V(nk)})`; }
      if (r.role === 'last' || r.role === 'test') return `index 0 done → the whole list is a heap`;
      return fn;
    }
    case 'levels': {
      const s0 = num(L, 'start'), w = num(L, 'width');
      const rows = Object.values(L).find((y) => y.list);
      if (r.role === 'ret') return `levels() → ${escHtml(py(c.ret, 60))}`;
      if (r.role === 'bind' && r.names.some((nm) => nm === 'rows' || (rows && L[nm] === rows)) && rows) { const d = rows.list.length; return `level ${d}: indexes ${s0}–${Math.min(s0 + w, size) - 1} → ${escHtml(py(items.slice(s0, s0 + w), 40))}`; }
      if (r.role === 'bind' && r.names.includes('start') && s0 === undefined) return `start, width = 0, 1: level 0 is the root alone`;
      if (r.role === 'bind' && r.names.includes('start')) return `the next level starts at index ${s0 + w}`;
      if (r.role === 'bind' && r.names.includes('width')) return `and is twice as wide: ${w * 2} slots`;
      if (r.role === 'bind') return `rows = [], start at index 0 with 1 slot`;
      if (r.role === 'last') return `start ${s0} ≥ size ${size} → no more levels`;
      if (r.role === 'test') return s0 < size ? `start ${s0} &lt; size ${size} → take the next level` : `start ${s0} ≥ size ${size} → no more levels`;
      return fn;
    }
    default: return r.role === 'list' ? `${escHtml(r.diff.kind)} in ${ln}` : fn;
  }
}
