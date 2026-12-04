/* ═══════════════ Ukkonen suffix tree facts (2026-12-01 design) ═══════════════
   Pure trace analysis for panels/suffixTree.js (no DOM). Reads the default
   code's exact names (Q16): a tree with text, root, global_end, active_node,
   rem_start, rem_length, last_j and pending; nodes with start, end,
   children (a dict), suffix_link and suffix_index.
   - T[i]: the tree's fields and every node record at step i, carried over on
     steps whose snapshot does not reach the tree (inside Node() / End());
   - S[i]: the drawn structure — children in character order, path strings,
     and an edge cut loose for two lines of a split, kept faded under its old
     parent until it is re-attached (Q21);
   - per call, line by line: what changed before its next step (its effect).
     The method name plus that effect pick the caption (Q17);
   - the extension grid, counters and rules (Q6, Q10, Q14).
   frameAt() builds the view model of one step.
   shortcut: exact field and method names of the default code; upgrade to
   synonyms if learners' code names them differently. */

import { isRef, attrsOf, py, analyseTables, visibleAt, ownLocals, lastLocals, linkCalls, plural, same } from '../kits/traceKit.js';
import { escapeHtml } from '../../utils.js';

export const NEEDS = 'No Ukkonen suffix tree found — needs a class with text, root, global_end, active_node, rem_start, rem_length and last_j, and nodes with start, end, children and suffix_link.';

const KINDS = {
  build: ['__init__'], phase: ['phase'], skip: ['skip_count'], match: ['next_char_matches'],
  rule2: ['rule_2'], rule3: ['rule_3'], link: ['resolve_suffix_link'], follow: ['follow_suffix_link'],
  edgeEnd: ['edge_end'], search: ['search'], collect: ['collect_leaves'], print: ['print_tree'],
};
export function stKind(fn) {
  for (const [k, names] of Object.entries(KINDS)) if (names.includes(fn)) return k;
  return 'other';
}

// ── shape ──
function nodeInst(nd, nodes) {
  if (!nd || nd.t !== 'inst') return false;
  const a = attrsOf(nd);
  const ch = a.get('children');
  return typeof a.get('start') === 'number' && a.has('end') && a.has('suffix_link')
    && isRef(ch) && !!nodes[String(ch.ref)] && nodes[String(ch.ref)].t === 'dict';
}
function treeAt(step, oid) {
  const nodes = step.mem && step.mem.nodes;
  const t = nodes && nodes[oid];
  if (!t || t.t !== 'inst') return null;
  const a = attrsOf(t);
  const text = a.get('text'), r = a.get('root');
  if (typeof text !== 'string' || !isRef(r) || !nodeInst(nodes[String(r.ref)], nodes)) return null;
  const ref = (k) => (isRef(a.get(k)) ? String(a.get(k).ref) : null);
  const num = (k) => (typeof a.get(k) === 'number' ? a.get(k) : null);
  const eOid = ref('global_end');
  const ev = eOid && nodes[eOid] ? attrsOf(nodes[eOid]).get('value') : null;
  return {
    oid: String(oid), cls: t.cls, text, root: String(r.ref), nodeCls: nodes[String(r.ref)].cls,
    eOid, e: typeof ev === 'number' ? ev : null, lastJ: num('last_j'), active: ref('active_node'),
    remStart: num('rem_start'), remLength: num('rem_length'), pending: ref('pending'), has: [...a.keys()],
  };
}

function nodeRec(id, nd, nodes, tree, old) {
  const a = attrsOf(nd);
  const start = a.get('start');
  if (typeof start !== 'number') return old || null;
  let end = a.get('end');
  if (isRef(end)) {
    const eo = String(end.ref);
    if (eo === tree.eOid) end = 'e';
    else end = nodes[eo] ? attrsOf(nodes[eo]).get('value') : (old ? old.end : null);
  }
  const cv = a.get('children');
  const box = isRef(cv) && nodes[String(cv.ref)];
  const kids = box && box.t === 'dict'
    ? box.items.filter(Array.isArray).filter(([, v]) => isRef(v)).map(([k, v]) => [String(k), String(v.ref)])
    : (old ? old.kids : []);
  const ln = a.get('suffix_link');
  const si = a.get('suffix_index');
  return {
    id, start, end: typeof end === 'number' || end === 'e' ? end : null, kids,
    link: isRef(ln) ? String(ln.ref) : null, leaf: typeof si === 'number' ? si : -1,
  };
}

// T[i] = { tree, recs }: the tree's fields and node records, carried over.
function buildT(F) {
  const t0 = F.tables[0];   // shortcut: the first tree only; upgrade if a demo builds several
  F.T = [];
  let tree = null, recs = new Map();
  F.steps.forEach((st, i) => {
    const nodes = st.mem && st.mem.nodes;
    const tr = t0 && i >= t0.first ? treeAt(st, t0.oid) : null;
    if (tr) tree = tr;
    if (nodes && tree) {
      let next = recs;
      for (const [id, nd] of Object.entries(nodes)) {
        if (nd.t !== 'inst' || nd.cls !== tree.nodeCls) continue;
        const old = recs.get(id);
        const rec = nodeRec(id, nd, nodes, tree, old);
        if (!rec || (old && same(old, rec))) continue;
        if (next === recs) next = new Map(recs);
        next.set(id, rec);
      }
      recs = next;
    }
    F.T.push({ tree, recs });
  });
}

export const endOf = (tree, r) => (r.end === 'e' ? tree.e : r.end);
export const edgeText = (tree, r) => {
  const end = r ? endOf(tree, r) : null;
  return r && end !== null && end >= r.start ? tree.text.slice(r.start, end + 1) : '';
};
const byKey = (a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0);

// S[i]: children in character order, parents, edge labels, paths; a node that
// was attached and is not now hangs (detached) under its last parent.
function buildS(F) {
  F.S = [];
  const lastParent = new Map();
  for (let i = 0; i < F.steps.length; i++) {
    const { tree, recs } = F.T[i];
    if (!tree || !recs.has(tree.root)) { F.S.push(null); continue; }
    const S = { kids: new Map(), parent: new Map(), key: new Map(), label: new Map(), path: new Map(), detached: new Set(), order: [] };
    const seen = new Set();
    const walk = (o, p, det, d) => {
      seen.add(o);
      S.order.push(o);
      S.path.set(o, p);
      if (det) S.detached.add(o);
      const r = recs.get(o);
      const ks = d < 300 ? (r ? r.kids : []).filter(([, k]) => recs.has(k) && !seen.has(k)).sort(byKey) : [];
      S.kids.set(o, ks.map(([, k]) => k));
      for (const [ch, k] of ks) { S.parent.set(k, o); S.key.set(k, ch); S.label.set(k, edgeText(tree, recs.get(k))); seen.add(k); }
      for (const [, k] of ks) walk(k, p + S.label.get(k), det, d + 1);
    };
    S.label.set(tree.root, '');
    walk(tree.root, '', false, 0);
    const real = new Set(seen);
    for (const [o, lp] of lastParent) {
      if (seen.has(o) || !recs.has(o) || !S.kids.has(lp.parent)) continue;
      S.parent.set(o, lp.parent);
      S.key.set(o, lp.key);
      S.label.set(o, edgeText(tree, recs.get(o)));
      const ks = [...S.kids.get(lp.parent), o].sort((a, b) => byKey([S.key.get(a)], [S.key.get(b)]));
      S.kids.set(lp.parent, ks);
      seen.add(o);
      walk(o, S.path.get(lp.parent) + S.label.get(o), true, 0);
    }
    for (const o of real) if (S.parent.has(o)) lastParent.set(o, { parent: S.parent.get(o), key: S.key.get(o) });
    F.S.push(S);
  }
}

// ── per-line effects ──
const ATTRS = ['active', 'remStart', 'remLength', 'lastJ', 'e', 'pending'];
function effect(F, c, i, n) {
  if (n === null) return { ret: true, attrs: new Set(), locals: new Set(), kids: [], starts: [], links: [] };
  const A = F.T[i], B = F.T[n];
  const attrs = new Set();
  if (A.tree && B.tree) for (const k of ATTRS) if (A.tree[k] !== B.tree[k]) attrs.add(k);
  const kids = [], starts = [], links = [];
  if (A.recs !== B.recs) {
    for (const [id, b] of B.recs) {
      const a = A.recs.get(id);
      if (!a) continue;
      if (!same(a.kids, b.kids)) {
        const before = new Map(a.kids);
        kids.push({ node: id, added: b.kids.filter(([k, o]) => before.get(k) !== o) });
      }
      if (a.start !== b.start) starts.push({ node: id, from: a.start, to: b.start });
      if (a.link !== b.link) links.push({ node: id, from: a.link, to: b.link });
    }
  }
  const M = lastLocals(c, i), N = lastLocals(c, n);
  const locals = new Set(Object.keys(N).filter((k) => !(k in M) || !same(M[k], N[k])));
  const between = (F.kids.get(c.id) || []).find((y) => y.start > i && y.start < n) || null;
  return { ret: false, attrs, locals, kids, starts, links, between, n };
}

// ── analysis ──
export function analyse(steps) {
  const F = analyseTables(steps, treeAt, stKind);
  if (!F.tables.length) { F.T = []; F.S = []; F.events = []; return F; }
  buildT(F);
  buildS(F);
  const vis = steps.map((_, i) => visibleAt(F, i, { isNode: (k, o) => F.T[k].recs.has(o) }));
  ownLocals(F, vis);
  linkCalls(F);
  for (const c of F.calls.values()) {
    c.S = c.locals.map(([s]) => s);
    c.fx = c.S.map((s, k) => effect(F, c, s, k + 1 < c.S.length ? c.S[k + 1] : null));
  }
  gridEvents(F);
  tallies(F);
  for (const c of F.calls.values()) if (c.kind === 'search') searchFail(F, c);
  // Another tree whose constructor raised (SuffixTree("a$b")): never a table.
  F.badInits = [];
  const cls = F.T[F.T.length - 1].tree.cls;
  steps.forEach((st, i) => {
    for (const e of st.stack || []) {
      if (e.fn !== '__init__' || e.oid == null || String(e.oid) === F.tables[0].oid) continue;
      const nd = st.mem && st.mem.nodes && st.mem.nodes[String(e.oid)];
      let b = F.badInits.find((x) => x.id === e.id);
      if (!b && nd && nd.cls === cls) { b = { id: e.id, start: i, end: i, text: e.args && e.args.text }; F.badInits.push(b); }
      if (b) b.end = i;
    }
  });
  return F;
}

export const treeFound = (F) => F.tables.length > 0;
const num = (x) => (typeof x === 'number' ? x : Number(x));
const kidsOf = (F, c) => F.kids.get(c.id) || [];

// Grid cells (Q6): rule 1 via e, rule 2, rule 3, skipped by the showstopper.
function gridEvents(F) {
  F.events = [];
  for (const c of [...F.calls.values()].filter((x) => x.kind === 'phase').sort((a, b) => a.start - b.start)) {
    const pi = num(c.args.i);
    let at = null;
    for (let s = c.start; s <= c.end; s++) if (F.T[s].tree && F.T[s].tree.e === pi) { at = s; break; }
    const lj = at !== null ? F.T[at].tree.lastJ : null;
    if (at !== null && typeof lj === 'number') for (let j = 0; j <= lj; j++) F.events.push({ at, i: pi, j, type: 'r1' });
    for (const k of kidsOf(F, c)) {
      if (k.kind === 'rule2') F.events.push({ at: k.start, i: pi, j: num(k.args.j), type: 'r2' });
      if (k.kind === 'rule3') {
        const j = (F.T[k.start].tree.lastJ ?? -1) + 1;
        F.events.push({ at: k.start, i: pi, j, type: 'r3' });
        for (let s = j + 1; s <= pi; s++) F.events.push({ at: Math.min(k.end + 1, c.end), i: pi, j: s, type: 'skip' });
      }
    }
  }
}

// Counters (Q10): skip-count hops and characters, links followed, root drops.
function tallies(F) {
  F.hops = []; F.follows = []; F.drops = [];
  for (const c of F.calls.values()) {
    c.fx.forEach((fx, k) => {
      if (fx.ret) return;
      const s = c.S[k];
      if (c.kind === 'skip' && fx.attrs.has('active')) {
        const M = lastLocals(c, s);
        F.hops.push({ at: fx.n, len: M.length && typeof M.length.val === 'number' ? M.length.val : 0 });
      }
      if (c.kind === 'follow' && fx.attrs.has('active')) F.follows.push({ at: fx.n });
      if (c.kind === 'follow' && fx.attrs.has('remLength')) F.drops.push({ at: fx.n });
    });
  }
}

// A search that found nothing: a missing edge, or a mismatch on an edge.
function searchFail(F, c) {
  if (!c.hasRet || !Array.isArray(c.ret) || c.ret.length) return;
  let lastNode = null, M = {}, none = null;
  for (const [s, m] of c.locals) {
    if (m.node && m.node.node) lastNode = m.node.node;
    if (none === null && m.node && 'val' in m.node && m.node.val === null) none = s;
    M = m;
  }
  const p = typeof c.args.pattern === 'string' ? c.args.pattern : '';
  const matched = M.matched && typeof M.matched.val === 'number' ? M.matched.val : 0;
  // at: the step the failure shows — node became None, or the `return []` after a mismatch.
  if (none !== null) c.fail = { kind: 'missing', from: lastNode, ch: p[matched], matched, at: none };
  else if (M.node && M.node.node && M.k) c.fail = { kind: 'mismatch', child: M.node.node, k: M.k.val, matched, at: c.S[Math.max(0, c.S.length - 2)] };
}

// ── walking the tree ──
// Walk str down from `from`: the characters covered on each edge, and where
// it ends ({node} or {child, offset}). trust = skip-count (the path is known
// to be there); otherwise every character is compared.
export function walkDown(T, from, str, trust) {
  const { tree, recs } = T;
  const ranges = [];
  let node = from, off = 0;
  while (off < str.length) {
    const r = recs.get(node);
    const kid = r && r.kids.find(([ch]) => ch === str[off]);
    if (!kid || !recs.has(kid[1])) return { ranges, end: null, fail: { node, off } };
    const child = kid[1];
    const lab = edgeText(tree, recs.get(child));
    const take = Math.min(lab.length, str.length - off);
    if (!take) return { ranges, end: null, fail: { node, off } };
    if (!trust) {
      for (let t = 0; t < take; t++) {
        if (lab[t] !== str[off + t]) { ranges.push({ child, from: 0, to: t }); return { ranges, end: null, fail: { child, offset: t, off: off + t } }; }
      }
    }
    ranges.push({ child, from: 0, to: take });
    off += take;
    if (take < lab.length) return { ranges, end: { child, offset: take } };
    node = child;
  }
  return { ranges, end: { node } };
}

// ── view model ──
const muted = (s) => `<span class="tp-cap-muted">${s}</span>`;
const good = (s) => `<span class="tp-cap-good">${s}</span>`;
const warn = (s) => `<span class="tp-cap-warn">${s}</span>`;
const err = (s) => `<b class="bst-cap-err">${s}</b>`;
const q = (s) => `<b>"${escapeHtml(s)}"</b>`;
const cq = (s) => `<b>'${escapeHtml(s ?? '?')}'</b>`;
const valOf = (M, k) => (M[k] && 'val' in M[k] ? M[k].val : undefined);
const nodeOfL = (M, k) => (M[k] && M[k].node ? M[k].node : null);

export function frameAt(F, i) {
  const out = {
    ready: false, message: '', text: '', strip: null, pattern: null, S: null, T: null,
    marks: new Map(), edgeCls: new Map(), hi: [], point: null, ticks: [], links: [], ghost: null, tags: [],
    flashes: new Map(), card: null, grid: null, counters: [], rules: null, caption: '', stack: [], op: null,
    collect: null, buildLive: false, done: false,
  };
  const st = F.steps[i];
  const t0 = F.tables[0];
  const frames = (st.stack || []).map((e) => F.calls.get(e.id)).filter(Boolean);
  const raw = (st.stack || []).slice(-1)[0];
  if (!t0 || i < t0.first || !F.S[i]) {
    out.message = t0 ? 'The suffix tree has not been created yet.' : NEEDS;
    return out;
  }
  const T = F.T[i], S = F.S[i], tree = T.tree, recs = T.recs, text = tree.text;
  out.ready = true; out.T = T; out.S = S; out.text = text;
  const inner = frames[frames.length - 1] || null;
  let op = frames.find((c) => c.op === null) || null;
  const live = !!op;
  if (!op) for (const c of F.calls.values()) if (c.op === null && c.start <= i && (!op || c.start > op.start)) op = c;
  const buildLive = live && op.kind === 'build';
  out.buildLive = buildLive;
  out.done = !buildLive;
  const phaseC = [...frames].reverse().find((c) => c.kind === 'phase') || null;
  const pi = phaseC ? num(phaseC.args.i) : null;
  const PL = phaseC ? lastLocals(phaseC, i) : {};
  const r2 = [...frames].reverse().find((c) => c.kind === 'rule2') || null;
  let jNow = valOf(PL, 'j');
  if (r2) jNow = num(r2.args.j);
  else if (phaseC && frames.some((c) => c.kind === 'rule3')) jNow = (tree.lastJ ?? -1) + 1;

  // Names.
  const isLeaf = (o) => recs.has(o) && recs.get(o).leaf >= 0;
  const name = (o) => {
    if (o === null || o === undefined) return 'None';
    if (o === tree.root) return 'root';
    const r = recs.get(o);
    if (r && r.leaf >= 0) return `leaf ${r.leaf}`;
    return S.path.has(o) ? `"${S.path.get(o)}"` : 'the new node';
  };
  const NB = (o) => `<b>${escapeHtml(name(o))}</b>`;
  const rem = (t = tree) => (t.remLength > 0 ? text.substr(t.remStart, t.remLength) : '');
  const remQ = (t = tree) => (t.remLength > 0 ? q(rem(t)) : '<b>""</b> (empty)');

  // Marks, highlights and the extension point (Q8, Q9, Q12).
  const mark = (o, m) => { if (o && !out.marks.has(o)) out.marks.set(o, m); };
  const L = inner ? lastLocals(inner, i) : {};
  if (buildLive && tree.active && S.path.has(tree.active)) {
    mark(tree.active, 'active');
    // While skip_count / follow_suffix_link run, rem_start and rem_length move
    // on separate lines: draw the point they started from until they return.
    const mover = [...frames].reverse().find((c) => c.kind === 'skip' || c.kind === 'follow');
    const at = mover ? F.T[mover.start].tree : tree;
    if (typeof at.remStart === 'number' && typeof at.remLength === 'number' && S.path.has(at.active)) {
      const w = walkDown(T, at.active, rem(at), true);
      for (const r of w.ranges) out.hi.push({ ...r, cls: 'rem' });
      out.point = w.end;
    }
    // Implicit suffixes: j in last_j+1 .. e, each where it ends now.
    if (typeof tree.e === 'number' && typeof tree.lastJ === 'number') {
      for (let j = tree.lastJ + 1; j <= tree.e && out.ticks.length < 10; j++) {
        let w = walkDown(T, tree.root, text.slice(j, tree.e + 1), false);
        if (!w.end) w = tree.e > j ? walkDown(T, tree.root, text.slice(j, tree.e), false) : { end: null };
        if (w.end && w.end.node !== tree.root && !isLeaf(w.end.node)) out.ticks.push({ j, at: w.end });
      }
    }
  }
  if (inner && ['skip', 'match', 'rule2'].includes(inner.kind)) {
    const e = nodeOfL(L, 'edge');
    if (e && S.parent.has(e)) {
      out.edgeCls.set(e, 'focus');
      const off = inner.kind === 'skip' ? 0 : inner.kind === 'match' ? tree.remLength : null;
      if (off !== null && off < (S.label.get(e) || '').length) out.hi.push({ child: e, from: off, to: off + 1, cls: 'cmp' });
    }
  }
  if (r2) {
    const born = F.S[r2.start];
    for (const o of S.order) if (born && !born.path.has(o)) { mark(o, 'new'); if (S.parent.has(o)) out.edgeCls.set(o, out.edgeCls.get(o) || 'new'); }
  }
  for (const o of S.detached) out.marks.set(o, 'detached');

  // Suffix links (Q7): all of them; the one set or followed now is hot.
  const prevT = i > 0 ? F.T[i - 1] : null;
  const fx = inner ? inner.fx[inner.S.indexOf(i)] : null;
  for (const o of S.order) {
    const r = recs.get(o);
    if (!r || o === tree.root || !r.link || !S.path.has(r.link)) continue;
    const pr = prevT && prevT.recs.get(o);
    let cls = '';
    if (pr && pr.link !== r.link) cls = 'hot';
    if (inner && inner.kind === 'follow' && fx && !fx.ret && fx.attrs.has('active') && tree.active === o) cls = 'hot';
    if (inner && inner.kind === 'follow' && prevT && prevT.tree && prevT.tree.active === o && tree.active === r.link && tree.active !== o) cls = 'hot';
    out.links.push({ from: o, to: r.link, cls });
  }
  if (inner && inner.kind === 'link' && tree.pending && fx && !fx.ret && fx.links.length) {
    const tgt = nodeOfL(L, 'node');
    if (tgt && S.path.has(tgt) && S.path.has(tree.pending)) out.links.push({ from: tree.pending, to: tgt, cls: 'next' });
  }

  // Tags: active, pending, detached, and the running method's node names.
  if (buildLive && tree.active && S.path.has(tree.active)) out.tags.push({ target: tree.active, text: 'active', cls: 'cur' });
  if (tree.pending && S.path.has(tree.pending)) out.tags.push({ target: tree.pending, text: 'pending · link?', cls: 'pend' });
  for (const o of S.detached) if (!S.detached.has(S.parent.get(o))) out.tags.push({ target: o, text: 'detached', cls: 'det' });
  if (inner && !['search', 'collect', 'print'].includes(inner.kind)) {
    for (const [nm, x] of Object.entries(L)) if (x.node && S.path.has(x.node) && x.node !== tree.active) out.tags.push({ target: x.node, text: nm, cls: '' });
  }

  // Flashes: nodes just attached; leaf labels that grew (rule 1).
  if (i > 0 && F.S[i - 1]) {
    const Sp = F.S[i - 1];
    for (const o of S.order) if (!Sp.path.has(o)) out.flashes.set(o, 'st-newflash');
    if (prevT.tree && prevT.tree.e !== tree.e && typeof tree.e === 'number') {
      for (const o of S.order) if (isLeaf(o) && S.parent.has(o) && Sp.path.has(o)) {
        const lab = S.label.get(o) || '';
        out.hi.push({ child: o, from: lab.length - 1, to: lab.length, cls: 'grow' });
      }
    }
  }

  // Search (Q13): the pattern row, the walk, a missing edge or a mismatch, the leaves.
  const sc = op && op.kind === 'search' ? op : null;
  if (sc) {
    const p = typeof sc.args.pattern === 'string' ? sc.args.pattern : '';
    const scEnd = Math.min(i, sc.end);
    const M = lastLocals(sc, scEnd);
    const matched = valOf(M, 'matched') ?? 0;
    const failed = !!sc.fail && (!live || i >= sc.fail.at);
    const w = walkDown(T, tree.root, p.slice(0, matched), false);
    for (const r of w.ranges) out.hi.push({ ...r, cls: 'match' });
    const path = new Set();
    const pathTo = (o) => { let x = o; while (x && S.parent.has(x)) { path.add(x); x = S.parent.get(x); } };
    const cur = nodeOfL(M, 'node');
    if (cur) pathTo(cur);
    for (const o of path) mark(o, 'path');
    if (live && cur && i < sc.end) mark(cur, 'active');
    const kNow = valOf(M, 'k');
    if (cur && typeof kNow === 'number' && S.parent.has(cur) && !failed) {
      const off = kNow - recs.get(cur).start;
      if (off >= 0 && off < (S.label.get(cur) || '').length && matched < p.length) out.hi.push({ child: cur, from: off, to: off + 1, cls: 'cmp' });
    }
    if (failed && sc.fail.kind === 'mismatch' && S.parent.has(sc.fail.child)) {
      const off = sc.fail.k - recs.get(sc.fail.child).start;
      out.hi.push({ child: sc.fail.child, from: off, to: off + 1, cls: 'bad' });
    }
    if (failed && sc.fail.kind === 'missing' && sc.fail.from) out.ghost = { from: sc.fail.from, ch: sc.fail.ch };
    const pos = M.positions && 'list' in M.positions ? M.positions.list : null;
    const collecting = pos !== null || (!live && Array.isArray(sc.ret) && sc.ret.length);
    if (collecting && cur) {
      const sub = new Set();
      const walkSub = (o) => { sub.add(o); for (const k of S.kids.get(o) || []) walkSub(k); };
      walkSub(cur);
      for (const o of S.order) if (!sub.has(o) && !path.has(o) && o !== tree.root) mark(o, 'dim');
      for (const o of sub) mark(o, 'sub');
      for (const c of F.calls.values()) if (c.kind === 'collect' && c.top === sc && c.start <= i) { const n = nodeOfL(lastLocals(c, c.start), 'node'); if (n && isLeaf(n)) out.marks.set(n, 'done'); }
    }
    let items = pos ? pos.map(String) : [];
    const deep = [...frames].reverse().find((c) => c.kind === 'collect');
    if (deep) { const dl = lastLocals(deep, i); if (dl.positions && 'list' in dl.positions) items = dl.positions.list.map(String); }
    const sorted = !live && Array.isArray(sc.ret);
    if (sorted) items = sc.ret.map(String);
    if (items.length || sorted) out.collect = { name: sorted ? 'result' : 'positions', items, sorted };
    out.pattern = { text: p, matched, failAt: failed ? (sc.fail.matched ?? matched) : null, live: live && i < sc.end };
  }

  // Text strip (Q4).
  const focus = [...out.edgeCls].find(([, c]) => c === 'focus');
  const edgeRange = focus ? [recs.get(focus[0]).start, endOf(tree, recs.get(focus[0]))] : null;
  out.strip = {
    i: buildLive ? pi : null, j: buildLive && typeof jNow === 'number' ? jNow : null,
    rem: buildLive && tree.remLength > 0 ? [tree.remStart, tree.remStart + tree.remLength] : null,
    e: tree.e, edge: edgeRange,
  };

  // State card (Q5), extension grid (Q6), counters (Q10).
  const pT = prevT && prevT.tree;
  const ch = (k) => !!pT && pT[k] !== tree[k];
  const prevPhase = i > 0 ? [...(F.steps[i - 1].stack || [])].map((e) => F.calls.get(e.id)).filter(Boolean) : [];
  const pPh = [...prevPhase].reverse().find((c) => c.kind === 'phase');
  const pj = pPh ? valOf(lastLocals(pPh, i - 1), 'j') : undefined;
  out.card = [
    { k: 'i (phase)', v: pi === null ? '—' : `${pi}  '${text[pi]}'`, changed: !!pPh && pi !== num(pPh.args.i) },
    { k: 'j (extension)', v: typeof jNow === 'number' && phaseC ? String(jNow) : '—', changed: phaseC && jNow !== pj && typeof jNow === 'number' },
    { k: 'active_node', v: name(tree.active), changed: ch('active') },
    { k: 'remainder', v: typeof tree.remLength === 'number' ? `"${rem()}"  start ${tree.remStart}, length ${tree.remLength}` : '—', changed: ch('remStart') || ch('remLength') },
    { k: 'last_j', v: tree.lastJ ?? '—', changed: ch('lastJ') },
    { k: 'e  (global_end)', v: tree.e ?? '—', changed: ch('e') },
    { k: 'pending', v: name(tree.pending), changed: ch('pending') },
  ];
  const cells = new Map();
  for (const ev of F.events) if (ev.at <= i) cells.set(`${ev.i},${ev.j}`, ev.type);
  out.grid = { n: text.length, text, cells, cur: buildLive && pi !== null && typeof jNow === 'number' && phaseC ? [pi, jNow] : null };
  const explicit = F.events.filter((e) => e.at <= i && (e.type === 'r2' || e.type === 'r3')).length;
  let naive = 0;
  for (const c of F.calls.values()) if (c.kind === 'phase' && c.start <= i) naive += num(c.args.i) + 1;
  const hops = F.hops.filter((h) => h.at <= i);
  let leaves = 0, internal = 0;
  for (const o of S.order) { if (o === tree.root) continue; if (isLeaf(o)) leaves++; else internal++; }
  out.counters = [
    ['explicit extensions', `${explicit} of ${naive} naive`],
    ['skip-count', `${plural(hops.length, 'hop')}, ${hops.reduce((s, h) => s + h.len, 0)} chars skipped`],
    ['links followed', F.follows.filter((f) => f.at <= i).length],
    ['root drops', F.drops.filter((d) => d.at <= i).length],
    ['leaves', leaves],
    ['internal nodes', internal],
  ];

  // Rules (Q14).
  const splitLocal = r2 ? nodeOfL(lastLocals(r2, i), 'split') : null;
  const keysOk = S.order.every((o) => S.detached.has(o) || (recs.get(o) ? recs.get(o).kids : []).every(([k, c]) => !recs.has(c) || text[recs.get(c).start] === k));
  const thin = S.order.filter((o) => o !== tree.root && !isLeaf(o) && !S.detached.has(o) && o !== splitLocal && (S.kids.get(o) || []).length < 2);
  const leafIdx = new Set(S.order.filter(isLeaf).map((o) => recs.get(o).leaf));
  const lj = tree.lastJ;
  const leavesOk = typeof lj !== 'number' || leaves === lj + 1 || (buildLive && leaves === lj + 2 && leafIdx.has(lj + 1));
  const waiting = S.order.filter((o) => o !== tree.root && !isLeaf(o) && !S.detached.has(o) && o !== tree.pending && o !== splitLocal && !recs.get(o).link);
  out.rules = {
    items: [
      { n: '1', text: 'edges out of a node start with different characters', ok: keysOk },
      { n: '2', text: 'internal nodes have 2+ children', ok: !thin.length },
      { n: '3', text: `leaves = last_j + 1${typeof lj !== 'number' ? '' : leaves === lj + 1 ? ` (${leaves} = ${lj + 1})` : leavesOk ? ` (leaf ${lj + 1} is new: last_j = ${lj + 1} comes next)` : ` (${leaves} ≠ ${lj + 1})`}`, ok: leavesOk },
      { n: '4', text: 'every internal node has a suffix link, except pending', ok: !waiting.length },
    ],
  };
  for (const o of [...thin, ...waiting]) out.marks.set(o, 'bad');

  // Header and call stack.
  if (op) out.op = { label: opLabel(F, op, i), live };
  const rets = new Map((st.ret || []).map((r) => [r.id, r.value]));
  out.stack = [...frames].reverse().map((c) => ({
    label: `${c.fn}(${Object.entries(c.args).filter(([k]) => k !== 'self').slice(0, 3).map(([k, v]) => `${k}=${typeof v === 'string' && v.includes('instance') ? 'Node' : py(v, 18)}`).join(', ')})`,
    active: c === inner && !rets.has(c.id),
    ret: rets.has(c.id) ? py(rets.get(c.id), 24) : null,
  }));

  const X = { F, i, T, S, tree, text, name, NB, rem, remQ, inner, op, live, phaseC, pi, jNow, raw, frames, L, fx, explicit, naive, leaves, internal };
  out.caption = caption(X) || '';
  return out;
}

function opLabel(F, op, i) {
  const t = F.tables[0];
  const arg = Object.entries(op.args).find(([k]) => k !== 'self');
  if (op.kind === 'build') return `${F.T[i].tree.cls}(${arg ? py(arg[1], 30) : ''})`;
  return `${t.name}.${op.fn}(${arg ? py(arg[1], 30) : ''})`;
}

// ── captions ──
function caption(X) {
  const { F, i, T, tree, text, name, NB, rem, remQ, inner, op, live, raw } = X;
  // A constructor running inside a tree method (Node(), End()) or a second tree.
  if (raw && (!inner || raw.id !== inner.id) && raw.fn === '__init__' && raw.oid != null && String(raw.oid) !== tree.oid) {
    const nd = F.steps[i].mem && F.steps[i].mem.nodes && F.steps[i].mem.nodes[String(raw.oid)];
    const cls = nd ? nd.cls : '';
    if (cls === tree.nodeCls) return `${muted('Node(...)')}: set up the new node's fields — the edge into it is stored as text[start..end]: two numbers, not a copy of the substring`;
    if (cls === tree.cls) return `${escapeHtml(tree.cls)}(${escapeHtml(py(raw.args && raw.args.text, 20))}): the text is checked first — ${q('$')} is the terminal character, so a text containing it ${err('raises ValueError')} and no tree is built`;
    if (cls) return `${muted(`${escapeHtml(cls)}(...)`)}: the one end object every leaf edge will point at`;
  }
  if (!op) return '';
  if (!live) {
    const bad = F.badInits.filter((b) => b.end < i && b.end > op.end).pop();
    if (bad) return `${escapeHtml(tree.cls)}(${escapeHtml(py(bad.text, 20))}) ${err('raised ValueError')}: ${q('$')} is reserved for the end of the text — no tree was built, the first tree is unchanged`;
    return summary(X, op);
  }
  const c = inner;
  if (!c) return escapeHtml(opLabel(F, op, i));
  const k = c.S.indexOf(i);
  if (k < 0) return escapeHtml(opLabel(F, op, i));
  const fx = c.fx[k];
  const prev = k > 0 ? c.fx[k - 1] : null;
  const n = fx.ret ? i : fx.n;
  const B = F.T[n].tree;
  const M = lastLocals(c, i), N = lastLocals(c, n);
  const A = tree.active, rl = tree.remLength, rs = tree.remStart;
  const pi = c.args && 'i' in c.args ? num(c.args.i) : X.pi;
  const chq = cq(text[pi]);
  const lab = (o) => (o && T.recs.get(o) ? edgeText(tree, T.recs.get(o)) : '');
  const labN = (o) => (o && F.T[n].recs.get(o) ? edgeText(B, F.T[n].recs.get(o)) : '');
  const rangeTxt = (o) => { const r = T.recs.get(o); return r ? `text[${r.start}..${r.end === 'e' ? 'e' : r.end}]` : ''; };
  const noChange = !fx.ret && !fx.attrs.size && !fx.locals.size && !fx.kids.length && !fx.starts.length && !fx.links.length && !fx.between;
  const prevNoChange = (q2) => q2 && !q2.ret && !q2.attrs.size && !q2.locals.size && !q2.kids.length && !q2.starts.length && !q2.links.length && !q2.between;

  switch (c.kind) {
    case 'build': {
      if (fx.ret) return summary(X, c);
      if (fx.between && fx.between.kind === 'phase') {
        const p = num(fx.between.args.i);
        return `<b>phase ${p}</b>: add ${cq(text[p])} — after it, every suffix of ${q(text.slice(0, p + 1))} is in the tree`;
      }
      if (fx.locals.has('i') && N.i) return `next phase: i = <b>${N.i.val}</b> (${cq(text[N.i.val])})`;
      const added = B ? B.has.filter((a) => !tree.has.includes(a)) : [];
      if (added.includes('global_end')) return `global_end = End(-1): <b>one</b> end object that every leaf edge will share — moving it grows all leaves at once (rapid leaf extension)`;
      if (added.includes('last_j')) return 'last_j = -1: no suffix has a leaf yet';
      if (added.includes('active_node')) return 'active_node = root: the extension point starts at the root';
      if (added.includes('rem_start') || added.includes('rem_length')) return 'the remainder (rem_start, rem_length) is empty: nothing to walk below the active node';
      if (added.includes('pending')) return 'pending = None: no new node is waiting for its suffix link';
      if (fx.links.some((l) => l.node === tree.root)) return 'the root\'s suffix link points to itself';
      if (fx.n === c.retAt) return `all ${text.length} phases done`;
      return `${escapeHtml(tree.cls)}(${escapeHtml(py(text.slice(0, -1), 24))}): the text gets ${q('$')} at the end, so no suffix is a prefix of another and every suffix ends at its own leaf`;
    }
    case 'phase': {
      const j = X.jNow;
      if (fx.ret) return phaseSummary(X, c);
      const b = fx.between;
      if (b && b.kind === 'skip') return rl > 0 ? `extension ${j}: find where ${q(text.slice(j, pi))} ends — skip-count the remainder ${remQ()} down from ${NB(A)}` : `extension ${j}: the remainder is empty, so the extension point is ${NB(A)} itself`;
      if (b && b.kind === 'match') return `does the path go on with ${chq} after the extension point? → <b>${b.ret ? 'yes' : 'no'}</b>${b.ret ? ' → rule 3' : ' → rule 2'}`;
      if (b && b.kind === 'rule3') return `${warn('rule 3')}: ${q(text.slice(j, pi + 1))} is already in the tree (implicitly) — nothing to add`;
      if (b && b.kind === 'rule2') return `${good('rule 2')}: ${q(text.slice(j, pi + 1))} is not in the tree — add leaf ${j}`;
      if (b && b.kind === 'follow') return j < pi ? `move on to extension ${j + 1}: from the end of ${q(text.slice(j, pi))} to the end of ${q(text.slice(j + 1, pi))}` : `move the active point on — j = ${j} was the last extension of phase ${pi}`;
      if (fx.attrs.has('e')) {
        const lj = tree.lastJ;
        return `<b>phase ${pi}</b>: add ${chq}. ${good('rapid leaf extension')}: e = ${pi}, so ${typeof lj === 'number' && lj >= 0 ? `leaves 0..${lj} each grow by ${chq} — rule 1 for ${lj + 1} ${lj ? 'suffixes' : 'suffix'} in <b>one</b> assignment, no walking` : 'no leaves yet'}`;
      }
      if (fx.attrs.has('lastJ')) return `last_j = <b>${B.lastJ}</b>: suffixes 0..${B.lastJ} end at leaves, so from now on rule 1 (moving e) extends them for free`;
      if (fx.locals.has('j') && N.j) {
        const nj = N.j.val;
        return `extension j = <b>${nj}</b>: suffix ${q(text.slice(nj, pi + 1))} — explicit, because suffix ${nj} has no leaf yet (last_j = ${tree.lastJ})`;
      }
      if (noChange && fx.n === c.retAt) {
        const r3 = kidsOf(F, c).filter((y) => y.kind === 'rule3' && y.start < i).pop();
        if (r3) {
          const jj = (F.T[r3.start].tree.lastJ ?? -1) + 1;
          const skipped = pi - jj;
          return `${warn('showstopper')}: rule 3 at j = ${jj} means ${skipped ? `j = ${jj + 1}..${pi} would be rule 3 too — skip ${plural(skipped, 'extension')} and` : 'that was the last extension —'} end phase ${pi}`;
        }
        return `every extension of phase ${pi} was rule 2: all suffixes of ${q(text.slice(0, pi + 1))} now end at leaves`;
      }
      return `phase ${pi}`;
    }
    case 'skip': {
      const e = nodeOfL(M, 'edge');
      const len = valOf(M, 'length');
      if (fx.ret) return rl === 0 ? `extension point: ${NB(A)} itself — the remainder is used up` : `extension point: ${plural(rl, 'character')} down the edge ${q(lab(T.recs.get(A) && T.recs.get(A).kids.find(([k2]) => k2 === text[rs]) ? T.recs.get(A).kids.find(([k2]) => k2 === text[rs])[1] : null))} from ${NB(A)}`;
      if (fx.locals.has('edge')) {
        const ne = nodeOfL(N, 'edge');
        return `the remainder ${remQ()} starts with ${cq(text[rs])}: take ${NB(A)}'s edge that starts with it — <b>only this first character</b> is looked at (${q(lab(ne))})`;
      }
      if (fx.locals.has('length')) {
        const r = T.recs.get(e);
        const nl = valOf(N, 'length');
        return `edge ${q(lab(e))} = ${rangeTxt(e)}${r && r.end === 'e' ? ` with e = ${tree.e}` : ''}: length = ${endOf(tree, r)} − ${r.start} + 1 = <b>${nl}</b>`;
      }
      if (fx.attrs.has('active')) return `${len} ≤ ${rl}: ${good('skip the whole edge')} without reading it → jump to ${NB(B.active)}`;
      if (fx.attrs.has('remStart')) return `rem_start ${rs} → ${B.remStart}: the remainder drops the ${plural(len, 'skipped character')}`;
      if (fx.attrs.has('remLength')) return `rem_length ${rl} → ${B.remLength}: remainder now ${remQ(B)}`;
      if (noChange && prev && prev.locals.has('length')) return `edge length ${len} ${len > rl ? '>' : '≤'} remainder ${rl} → ${len > rl ? `the extension point is <b>inside</b> this edge, ${plural(rl, 'character')} in` : 'skip it whole'}`;
      if (noChange && prevNoChange(prev) && typeof len === 'number' && len > rl) return `break: stop ${plural(rl, 'character')} down ${q(lab(e))}`;
      return rl > 0 ? `remainder ${remQ()} (${rl}) still to walk below ${NB(A)} → go on` : `remainder empty → the extension point is ${NB(A)}`;
    }
    case 'match': {
      if (fx.ret) return `→ <b>${c.ret ? 'True' : 'False'}</b>`;
      if (fx.locals.has('edge')) return `the extension point is partway down the edge ${q(lab(nodeOfL(N, 'edge')))} from ${NB(A)}`;
      if (k === 0) return `is the extension point a node? rem_length = ${rl} → <b>${rl === 0 ? 'yes' : 'no'}</b>${rl === 0 ? `: look at ${NB(A)}'s edges` : ': it is partway down an edge'}`;
      if (rl === 0) return `does ${NB(A)} have an edge starting with ${chq}? → <b>${c.ret ? 'yes' : 'no'}</b>`;
      const e = nodeOfL(M, 'edge');
      const r = T.recs.get(e);
      const pos = r ? r.start + rl : null;
      return `the character after the extension point is text[${pos}] = ${cq(text[pos])}; the new character is ${chq} → <b>${c.ret ? 'same' : 'different'}</b>`;
    }
    case 'rule2': {
      const j = num(c.args.j);
      if (fx.ret) return `rule 2 done: leaf ${j} spells ${q(text.slice(j, (B.e ?? pi) + 1))} and will grow with e`;
      if (fx.locals.has('leaf') && !('leaf' in M)) return `leaf = Node(${pi}, e, ${j}): a new leaf for suffix ${j} — its edge text[${pi}..e] starts with ${chq} and <b>shares</b> the global end e`;
      if (fx.locals.has('edge') && !('edge' in M)) {
        const ne = nodeOfL(N, 'edge');
        const into = ne && T.recs.get(ne) && T.recs.get(ne).leaf < 0;
        return `case 2: the extension point is ${plural(rl, 'character')} down the edge ${q(lab(ne))} from ${NB(A)} — split it there${into ? `. This edge leads into the internal node ${NB(ne)}, so its whole subtree moves down with it` : ''}`;
      }
      if (fx.locals.has('split') && !('split' in M)) {
        const e = nodeOfL(M, 'edge');
        const s = T.recs.get(e) ? T.recs.get(e).start : 0;
        return `split = Node(${s}, ${s + rl - 1}): a new internal node for the first ${plural(rl, 'character')} ${q(text.substr(s, rl))}`;
      }
      const kc = fx.kids.find((x) => x.node === A);
      const split = nodeOfL(M, 'split'), leaf = nodeOfL(M, 'leaf'), e = nodeOfL(M, 'edge');
      if (kc && kc.added.some(([, o]) => o === leaf)) return `case 1: hang leaf ${j} from ${NB(A)} under ${chq}`;
      if (kc && kc.added.some(([, o]) => o === split)) return `${NB(A)}'s ${cq(text[rs])} edge now leads to the new node — the old lower part ${q(lab(e))} is ${warn('detached')} for a moment`;
      const st2 = fx.starts.find((x) => x.node === e);
      if (st2) return `the old edge keeps only the part below the split: start ${st2.from} → ${st2.to} (${q(labN(e))})`;
      const ks = fx.kids.find((x) => x.node === split);
      if (ks && ks.added.some(([, o]) => o === e)) return `re-attach the old edge under the new node by its first character ${cq(text[F.T[n].recs.get(e).start])}`;
      if (ks && ks.added.some(([, o]) => o === leaf)) return `hang leaf ${j} from the new node under ${chq}`;
      if (fx.between && fx.between.kind === 'link') return `if a node is waiting for its suffix link, it links to ${rl === 0 ? NB(A) : 'the new node'}`;
      if (fx.attrs.has('pending')) return `pending = the new node ${NB(B.pending)}: its suffix link is set in the next extension`;
      return `is the extension point a node? rem_length = ${rl} → ${rl === 0 ? '<b>yes</b>: case 1, no split' : '<b>no</b>: case 2, split the edge'}`;
    }
    case 'rule3': {
      if (fx.ret) return `rule 3 done: nothing added — the work waits in the remainder ${remQ()}`;
      if (fx.between && fx.between.kind === 'link') return tree.pending ? `rule 3 changes nothing in the tree, but the waiting node ${NB(tree.pending)} gets its suffix link now: ${NB(A)}` : 'rule 3: no node is waiting for a suffix link';
      if (fx.attrs.has('remStart')) return `the remainder was empty: it now starts at text[${pi}] = ${chq}`;
      if (fx.attrs.has('remLength')) return `remainder ${remQ()} → ${remQ(B)}: the next phase restarts at this same extension, one character further down`;
      if (prevNoChange(prev) && rl === 0) return `rem_start = ${pi}: the remainder starts at the character just matched, ${chq}`;
      return `is the remainder empty? rem_length = ${rl}`;
    }
    case 'link': {
      const tgt = nodeOfL(M, 'node');
      const P = tree.pending;
      if (fx.links.length) {
        const pp = X.S.path.get(P) || '';
        return `suffix link ${NB(P)} → ${NB(tgt)}: ${q(pp)} without its first character ${cq(pp[0])} is ${tgt === tree.root ? '"" — the root' : q(X.S.path.get(tgt) || '')}`;
      }
      if (fx.attrs.has('pending')) return 'pending = None: no node is waiting any more';
      if (fx.ret) return P ? `${NB(P)} is waiting for its link` : muted('nothing to resolve');
      return P ? `${NB(P)} is waiting for its suffix link → set it to ${NB(tgt)}` : `no node is waiting for a suffix link (pending is None) — nothing to do`;
    }
    case 'follow': {
      if (fx.ret) return `next extension point: ${NB(A)} + remainder ${remQ()}`;
      if (fx.attrs.has('active')) return `follow the suffix link ${NB(A)} → ${NB(B.active)}: it drops the path's first character, so the remainder ${remQ()} stays the same`;
      if (fx.attrs.has('remStart')) return `the root's link is itself, so drop the remainder's first character instead: rem_start ${rs} → ${B.remStart}`;
      if (fx.attrs.has('remLength')) return `rem_length ${rl} → ${B.remLength}: remainder now ${remQ(B)}`;
      if (k === 0) return `is the active node the root? → <b>${A === tree.root ? 'yes' : `no (${escapeHtml(name(A))})`}</b>`;
      return rl > 0 ? `remainder ${remQ()} → drop its first character` : 'the remainder is empty — nothing to drop (that was the last extension of the phase)';
    }
    case 'edgeEnd': {
      const nd = nodeOfL(M, 'node');
      const r = T.recs.get(nd);
      if (fx.ret) return `edge_end → <b>${escapeHtml(py(c.ret))}</b>`;
      return r && r.end === 'e' ? `a leaf edge: its end is the shared e = <b>${tree.e}</b>` : `an internal edge: its end is fixed at <b>${r ? r.end : '?'}</b>`;
    }
    case 'search': return searchCaption(X, c, k, fx, M, N);
    case 'collect': {
      const nd = nodeOfL(M, 'node');
      const r = T.recs.get(nd);
      if (fx.ret) return muted(`back from ${escapeHtml(name(nd))}`);
      if (fx.between && fx.between.kind === 'collect') {
        const kid = nodeOfL(lastLocals(fx.between, fx.between.start), 'node');
        return `${NB(nd)} is not a leaf — go down to ${NB(kid)}`;
      }
      if (r && r.leaf >= 0) return fx.locals.has('positions') || (prev && !prev.ret) ? `leaf ${r.leaf}: the pattern starts at position <b>${r.leaf}</b> → positions` : `${NB(nd)} is a leaf: the pattern starts at ${r.leaf}`;
      return `${NB(nd)} is not a leaf — collect from each child`;
    }
    case 'print': return 'print_tree(): one line per edge — output only, the tree does not change';
    default: return escapeHtml(`${c.fn}()`);
  }
}

function searchCaption(X, c, k, fx, M, N) {
  const { T, text, NB, S } = X;
  const p = typeof c.args.pattern === 'string' ? c.args.pattern : '';
  const m = valOf(M, 'matched');
  const nd = nodeOfL(M, 'node');
  if (fx.ret) return summary(X, c);
  if (fx.between && fx.between.kind === 'collect') return `collect every leaf below ${NB(nd)} (depth first)`;
  if (fx.locals.has('node')) {
    if (N.node && 'val' in N.node && N.node.val === null) return `${err('no edge')} from ${NB(nd)} starts with ${cq(p[m])} → ${q(p)} is not in the text`;
    const nn = nodeOfL(N, 'node');
    if (!nd && nn) return `start at the root, nothing matched yet`;
    return `from ${NB(nd)} take the edge starting with ${cq(p[m])}: ${q(S.label.get(nn) || '')} — search compares <b>every</b> character, because the pattern may not be in the tree`;
  }
  if (fx.locals.has('matched')) {
    const nm = valOf(N, 'matched');
    if (m === undefined) return 'matched = 0';
    const kk = valOf(M, 'k');
    return `${cq(p[m])} = text[${kk}] ✓ — matched ${nm} of ${p.length}`;
  }
  if (fx.locals.has('k')) { const kk = valOf(N, 'k'); return `next character on the edge: text[${kk}] = ${cq(text[kk])}`; }
  if (fx.locals.has('positions')) return `all ${p.length} characters matched: every leaf below ${NB(nd)} is a start position`;
  const kk = valOf(M, 'k');
  // Lines that change nothing: tell them apart by what the previous line did.
  const pf = k > 0 ? c.fx[k - 1] : null, pf2 = k > 1 ? c.fx[k - 2] : null;
  const quiet = (f) => f && !f.ret && !f.locals.size && !f.between;
  if (nd === null && M.node && 'val' in M.node) return `${err('return []')}: no edge, so no match`;
  if (pf && pf.locals.has('node')) return `is there such an edge? → <b>yes</b>: walk along ${q(S.label.get(nd) || '')}, one character at a time`;
  if (pf && pf.locals.has('k')) return m < p.length ? `pattern used up? matched ${m} of ${p.length} → <b>no</b>: compare the next character` : `pattern used up? matched ${m} of ${p.length} → <b>yes</b>: it ends partway down this edge`;
  if (quiet(pf) && pf2 && pf2.locals.has('k')) {
    if (m === p.length) return `break: the pattern ${q(p)} ends partway down ${q(S.label.get(nd) || '')}`;
    return text[kk] === p[m] ? `text[${kk}] = ${cq(text[kk])} and pattern[${m}] = ${cq(p[m])} → <b>equal</b> ✓` : `text[${kk}] = ${cq(text[kk])} ≠ pattern[${m}] = ${cq(p[m])} → ${err('mismatch')}: ${q(p)} is not in the text`;
  }
  if (fx.n === c.retAt && nd && typeof kk === 'number' && m < p.length && text[kk] !== p[m]) return `${err('return []')}: ${q(p)} is not in the text`;
  if (pf && pf.locals.has('matched') && valOf(lastLocals(c, c.S[k - 1]), 'matched') !== undefined) return m < p.length ? `edge ${q(S.label.get(nd) || '')} done — matched ${m} of ${p.length}, go on to the next edge` : `matched all ${p.length} characters`;
  if (typeof m === 'number') return m < p.length ? `matched ${m} of ${p.length} < ${p.length} → look for the next edge` : `matched all ${p.length} characters → stop`;
  return `search(${q(p)})`;
}

function phaseSummary(X, c) {
  const { F, text } = X;
  const pi = num(c.args.i);
  const evs = F.events.filter((e) => e.i === pi);
  const r1 = evs.filter((e) => e.type === 'r1').length;
  const r2 = evs.filter((e) => e.type === 'r2').map((e) => e.j);
  const r3 = evs.find((e) => e.type === 'r3');
  const sk = evs.filter((e) => e.type === 'skip').length;
  const parts = r1 ? [`rule 1 ×${r1} (via e)`] : [];
  if (r2.length) parts.push(`rule 2 for j = ${r2.join(', ')}`);
  if (r3) parts.push(`rule 3 at j = ${r3.j}${sk ? `, ${plural(sk, 'extension')} skipped` : ''}`);
  return `phase ${pi} (${cq(text[pi])}) done: ${parts.join(' · ')}`;
}

function summary(X, op) {
  const { F, i, text, explicit, naive, leaves, internal } = X;
  const label = escapeHtml(opLabel(F, op, i));
  if (op.exc) return `${label} raised <b>${escapeHtml(op.exc)}</b>`;
  if (op.kind === 'build') return `${label} built in ${text.length} phases: <b>${explicit}</b> explicit extensions instead of the naive ${naive} · ${leaves} leaves, ${internal} internal nodes`;
  if (op.kind === 'search') {
    const p = typeof op.args.pattern === 'string' ? op.args.pattern : '';
    const ret = Array.isArray(op.ret) ? op.ret : null;
    if (!ret) return label;
    if (ret.length) return `${label} → <b>${escapeHtml(py(ret, 60))}</b>: ${q(p)} starts at ${plural(ret.length, 'position')} — one per leaf below where it ends`;
    if (op.fail && op.fail.kind === 'missing') return `${label} → <b>[]</b>: after ${q(p.slice(0, op.fail.matched))} no edge starts with ${cq(op.fail.ch)}`;
    if (op.fail && op.fail.kind === 'mismatch') return `${label} → <b>[]</b>: after ${q(p.slice(0, op.fail.matched))} the edge goes on with ${cq(text[op.fail.k])}, not ${cq(p[op.fail.matched])}`;
    return `${label} → <b>[]</b>`;
  }
  if (op.kind === 'print') return `${label}: printed every edge (output only)`;
  return `${label} done`;
}
