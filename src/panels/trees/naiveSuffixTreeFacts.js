/* ═══════════════ Naive suffix tree facts (2026-12-01 naive design) ═══════════════
   Pure trace analysis for the naive suffix tree pane (panels/naiveSuffixTree.js,
   drawn by makeSuffixTreePane in panels/suffixTree.js). It builds the same view
   model as suffixTreeFacts.js, so both suffix-tree modes look alike (Q2).
   Reads the default code's exact names (Q14): a tree with text and root;
   nodes with label, children (a dict) and leaf_index; methods _build,
   _insert_suffix, search, _collect_leaves and print_tree.
   - T[i]: the tree and every node record at step i, carried over on steps
     whose snapshot does not reach the tree (inside Node());
   - S[i]: the drawn structure — children in character order, paths, an edge
     cut loose during a split (detached, Q6) and nodes made but not attached
     yet (floating: mid_node, leaf, new_leaf);
   - line roles: what each line of a method does, learned from all its runs
     (the locals or tree parts it changes; a condition by the lines before
     it), so a repeated value never hides an assignment;
   - per suffix: characters compared, edges walked whole and how it ended
     (Q8, Q9, Q11).
   shortcut: exact field and method names of the default code; upgrade to
   synonyms if learners' code names them differently. */

import { isRef, attrsOf, py, analyseTables, visibleAt, ownLocals, lastLocals, linkCalls, plural, same } from '../kits/traceKit.js';
import { escapeHtml } from '../../utils.js';

export const NEEDS = 'No suffix tree found — needs a class with text and root, and nodes with label, children and leaf_index.';

const KINDS = {
  build: ['__init__'], loop: ['_build'], insert: ['_insert_suffix'], search: ['search'],
  collect: ['_collect_leaves'], print: ['print_tree'],
};
function kindOf(fn) {
  for (const [k, names] of Object.entries(KINDS)) if (names.includes(fn)) return k;
  return 'other';
}

// ── shape ──
function nodeInst(nd, nodes) {
  if (!nd || nd.t !== 'inst') return false;
  const a = attrsOf(nd);
  const ch = a.get('children');
  return typeof a.get('label') === 'string' && a.has('leaf_index')
    && isRef(ch) && !!nodes[String(ch.ref)] && nodes[String(ch.ref)].t === 'dict';
}
function treeAt(step, oid) {
  const nodes = step.mem && step.mem.nodes;
  const t = nodes && nodes[oid];
  if (!t || t.t !== 'inst') return null;
  const a = attrsOf(t);
  const text = a.get('text'), r = a.get('root');
  if (typeof text !== 'string' || !isRef(r) || !nodeInst(nodes[String(r.ref)], nodes)) return null;
  return { oid: String(oid), cls: t.cls, text, root: String(r.ref), nodeCls: nodes[String(r.ref)].cls };
}

function nodeRec(id, nd, nodes, old) {
  const a = attrsOf(nd);
  const label = a.get('label');
  if (typeof label !== 'string') return old || null;
  const cv = a.get('children');
  const box = isRef(cv) && nodes[String(cv.ref)];
  const kids = box && box.t === 'dict'
    ? box.items.filter(Array.isArray).filter(([, v]) => isRef(v)).map(([k, v]) => [String(k), String(v.ref)])
    : (old ? old.kids : []);
  const li = a.get('leaf_index');
  return { id, label, kids, leaf: typeof li === 'number' ? li : -1 };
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
        const rec = nodeRec(id, nd, nodes, old);
        if (!rec || (old && same(old, rec))) continue;
        if (next === recs) next = new Map(recs);
        next.set(id, rec);
      }
      recs = next;
    }
    F.T.push({ tree, recs });
  });
}

const byKey = (a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0);

// S[i]: children in character order, parents, labels, paths. A node that was
// attached and is not now hangs (detached) under its last parent; a node the
// running insert made but has not attached hangs (floating) where it will go.
function buildS(F, vis) {
  F.S = [];
  const lastParent = new Map();
  for (let i = 0; i < F.steps.length; i++) {
    const { tree, recs } = F.T[i];
    if (!tree || !recs.has(tree.root)) { F.S.push(null); continue; }
    const S = { kids: new Map(), parent: new Map(), key: new Map(), label: new Map(), path: new Map(), detached: new Set(), floating: new Set(), order: [] };
    const seen = new Set();
    const walk = (o, p, det, d) => {
      seen.add(o);
      S.order.push(o);
      S.path.set(o, p);
      if (det) S.detached.add(o);
      const r = recs.get(o);
      const ks = d < 300 ? (r ? r.kids : []).filter(([, k]) => recs.has(k) && !seen.has(k)).sort(byKey) : [];
      S.kids.set(o, ks.map(([, k]) => k));
      for (const [ch, k] of ks) { S.parent.set(k, o); S.key.set(k, ch); S.label.set(k, recs.get(k).label); seen.add(k); }
      for (const [, k] of ks) walk(k, p + S.label.get(k), det, d + 1);
    };
    const hang = (o, parent, key, det) => {
      S.parent.set(o, parent);
      S.key.set(o, key);
      S.label.set(o, recs.get(o).label);
      S.kids.set(parent, [...S.kids.get(parent), o].sort((a, b) => byKey([S.key.get(a)], [S.key.get(b)])));
      seen.add(o);
      walk(o, S.path.get(parent) + S.label.get(o), det, 0);
    };
    S.label.set(tree.root, '');
    walk(tree.root, '', false, 0);
    const real = new Set(seen);
    for (const [o, lp] of lastParent) {
      if (seen.has(o) || !recs.has(o) || !S.kids.has(lp.parent)) continue;
      hang(o, lp.parent, lp.key, true);
    }
    const v = vis[i] || {};
    const nodeOf = (n) => (v[n] && v[n].node ? v[n].node : null);
    const float = (o, parent, key) => {
      if (!o || seen.has(o) || !recs.has(o) || !parent || !S.kids.has(parent) || typeof key !== 'string') return;
      hang(o, parent, key, false);
      S.floating.add(o);
    };
    const fc = v.first_char && typeof v.first_char.val === 'string' ? v.first_char.val : null;
    float(nodeOf('mid_node'), nodeOf('curr'), fc);
    float(nodeOf('leaf'), nodeOf('curr'), fc);
    const nl = nodeOf('new_leaf');
    float(nl, nodeOf('mid_node'), nl && recs.get(nl) ? recs.get(nl).label[0] : null);
    for (const o of real) if (S.parent.has(o)) lastParent.set(o, { parent: S.parent.get(o), key: S.key.get(o) });
    F.S.push(S);
  }
}

// ── per-line effects ──
function effect(F, c, i, n) {
  if (n === null) return { ret: true, locals: new Set(), kids: [], labels: [], leafs: [], between: null };
  const A = F.T[i], B = F.T[n];
  const kids = [], labels = [], leafs = [];
  if (A.recs !== B.recs) {
    for (const [id, b] of B.recs) {
      const a = A.recs.get(id);
      if (!a) continue;
      if (!same(a.kids, b.kids)) {
        const before = new Map(a.kids);
        kids.push({ node: id, added: b.kids.filter(([k, o]) => before.get(k) !== o) });
      }
      if (a.label !== b.label) labels.push({ node: id, from: a.label, to: b.label });
      if (a.leaf !== b.leaf) leafs.push({ node: id, to: b.leaf });
    }
  }
  const M = lastLocals(c, i), N = lastLocals(c, n);
  const locals = new Set(Object.keys(N).filter((k) => !(k in M) || !same(M[k], N[k])));
  const between = (F.kids.get(c.id) || []).find((y) => y.start > i && y.start < n) || null;
  return { ret: false, locals, kids, labels, leafs, between, n };
}

// Line roles: a line that changes something is named by what it changes
// ('#kids', '#label', '#leaf', '#call', then the local); a line that never
// changes anything is a test, named by the lines that run before it.
const LOCAL_ORDER = ['mid_node', 'new_leaf', 'leaf', 'child', 'edge_label', 'first_char', 'curr', 'j', 'i', 'results', 'node'];
function lineRoles(F) {
  const info = new Map();
  const keyOf = (c, s) => `${c.fn}:${F.steps[s].line}`;
  for (const c of F.calls.values()) {
    c.S.forEach((s, k) => {
      const fx = c.fx[k];
      if (fx.ret) return;
      const key = keyOf(c, s);
      let r = info.get(key);
      if (!r) { r = { kind: c.kind, ch: new Set(), preds: new Set(), runs: 0, rets: 0, first: false }; info.set(key, r); }
      r.runs++;
      if (fx.n === c.retAt) r.rets++;
      if (k === 0) r.first = true;
      for (const x of fx.locals) r.ch.add(x);
      if (fx.kids.length) r.ch.add('#kids');
      if (fx.labels.length) r.ch.add('#label');
      if (fx.leafs.length) r.ch.add('#leaf');
      if (fx.between) r.ch.add('#call');
      if (k > 0) r.preds.add(keyOf(c, c.S[k - 1]));
    });
  }
  F.roles = new Map();
  for (const [key, r] of info) {
    if (!r.ch.size) continue;
    const pick = ['#kids', '#label', '#leaf', '#call', ...LOCAL_ORDER].find((x) => r.ch.has(x)) || [...r.ch][0];
    F.roles.set(key, pick);
  }
  for (let pass = 0; pass < 3; pass++) {
    for (const [key, r] of info) {
      if (r.ch.size) continue;
      const pr = new Set([...r.preds].map((p) => F.roles.get(p)));
      let role = 'test';
      if (r.rets === r.runs) role = 'return';
      else if (pr.has('first_char')) role = 'ifEdge';
      else if (pr.has('j')) role = 'inner';
      else if (pr.has('curr') || pr.has('i')) role = 'outer';
      else if (pr.has('inner')) role = r.kind === 'search' ? 'ifCmp' : 'ifFull';
      else if (r.first) role = 'first';
      F.roles.set(key, role);
    }
  }
}
const roleAt = (F, c, k) => (k < 0 ? null : c.fx[k].ret ? 'ret' : F.roles.get(`${c.fn}:${F.steps[c.S[k]].line}`) || 'test');

// ── analysis ──
const num = (x) => (typeof x === 'number' ? x : Number(x));
const valOf = (M, k) => (M[k] && 'val' in M[k] ? M[k].val : undefined);
const nodeOfL = (M, k) => (M[k] && M[k].node ? M[k].node : null);

export function analyse(steps) {
  const F = analyseTables(steps, treeAt, kindOf);
  if (!F.tables.length) { F.T = []; F.S = []; F.inserts = []; return F; }
  buildT(F);
  const vis = steps.map((_, i) => visibleAt(F, i, { isNode: (k, o) => F.T[k].recs.has(o) }));
  buildS(F, vis);
  ownLocals(F, vis);
  linkCalls(F);
  for (const c of F.calls.values()) {
    c.S = c.locals.map(([s]) => s);
    c.fx = c.S.map((s, k) => effect(F, c, s, k + 1 < c.S.length ? c.S[k + 1] : null));
  }
  lineRoles(F);
  inserts(F);
  for (const c of F.calls.values()) if (c.kind === 'search') searchFail(F, c);
  // Another tree whose constructor raised (NaiveSuffixTree("a$b")): never a table.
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

// Per suffix (Q8, Q9, Q11): the characters compared, edges walked whole, the outcome.
function inserts(F) {
  F.inserts = [];
  F.insertOf = new Map();
  for (const c of [...F.calls.values()].filter((x) => x.kind === 'insert').sort((a, b) => a.start - b.start)) {
    const suffix = typeof c.args.suffix === 'string' ? c.args.suffix : '';
    const x = { c, k: num(c.args.start_index), suffix, compared: [], walked: [], outcome: null, matched: 0 };
    c.S.forEach((s, k) => {
      const role = roleAt(F, c, k);
      const M = lastLocals(c, s);
      const iv = valOf(M, 'i'), jv = valOf(M, 'j'), lab = valOf(M, 'edge_label');
      if (role === 'inner' && typeof lab === 'string' && jv < lab.length && iv < suffix.length) x.compared.push(s);
      if (role === 'curr' && 'curr' in M) x.walked.push({ at: c.fx[k].n, label: lab, to: nodeOfL(M, 'child') });
      if (role === '#kids') {
        const S = F.S[s], recs = F.T[s].recs;
        const curr = nodeOfL(M, 'curr'), child = nodeOfL(M, 'child'), mid = nodeOfL(M, 'mid_node');
        const added = c.fx[k].kids.flatMap((y) => y.added.map(([, o]) => o));
        const where = (o) => (o === F.T[s].tree.root ? 'the root' : `node "${S.path.get(o)}"`);
        if (nodeOfL(M, 'leaf') && added.includes(nodeOfL(M, 'leaf'))) x.outcome = { kind: 'leaf', at: s, from: curr, where: where(curr) };
        else if (mid && added.includes(mid) && child && !x.outcome) {
          const cr = recs.get(child);
          x.outcome = {
            kind: 'split', at: s, child, mid, leafEdge: !!cr && cr.leaf >= 0, leafNo: cr ? cr.leaf : -1,
            into: S.path.get(child), after: typeof lab === 'string' ? lab.slice(0, jv) : '', midPath: S.path.get(curr) + (typeof lab === 'string' ? lab.slice(0, jv) : ''),
          };
        }
      }
    });
    x.matched = valOf(lastLocals(c, c.end), 'i') ?? 0;
    F.inserts.push(x);
    F.insertOf.set(c.id, x);
  }
}

// ── walking the tree by labels ──
// Match str down from `from`: the characters covered on each edge, where it
// ends ({node} or {child, offset}), or where it fails.
export function walkLabels(T, from, str) {
  const { recs } = T;
  const ranges = [];
  let node = from, off = 0;
  while (off < str.length) {
    const r = recs.get(node);
    const kid = r && r.kids.find(([ch]) => ch === str[off]);
    if (!kid || !recs.has(kid[1])) return { ranges, end: null, fail: { kind: 'missing', from: node, ch: str[off], matched: off } };
    const child = kid[1];
    const lab = recs.get(child).label;
    let t = 0;
    while (t < lab.length && off < str.length) {
      if (lab[t] !== str[off]) { ranges.push({ child, from: 0, to: t }); return { ranges, end: null, fail: { kind: 'mismatch', child, j: t, matched: off } }; }
      t++; off++;
    }
    ranges.push({ child, from: 0, to: t });
    if (t < lab.length) return { ranges, end: { child, offset: t } };
    node = child;
  }
  return { ranges, end: { node } };
}

// A search that found nothing: where it failed, shown from the test that decided it.
function searchFail(F, c) {
  if (!c.hasRet || !Array.isArray(c.ret) || c.ret.length) return;
  const p = typeof c.args.pattern === 'string' ? c.args.pattern : '';
  const T = F.T[c.start];
  if (!T.tree) return;
  const w = walkLabels(T, T.tree.root, p);
  if (w.fail) c.fail = { ...w.fail, at: c.S[Math.max(0, c.S.length - 3)] };
}

// ── view model ──
const muted = (s) => `<span class="tp-cap-muted">${s}</span>`;
const good = (s) => `<span class="tp-cap-good">${s}</span>`;
const warn = (s) => `<span class="tp-cap-warn">${s}</span>`;
const err = (s) => `<b class="bst-cap-err">${s}</b>`;
const q = (s) => `<b>"${escapeHtml(s ?? '')}"</b>`;
const cq = (s) => `<b>'${escapeHtml(s ?? '?')}'</b>`;
const cut = (s, n = 18) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

// The state card's rows at step i (Q7): the running insert's or search's names.
function cardRows(F, i) {
  const frames = (F.steps[i].stack || []).map((e) => F.calls.get(e.id)).filter(Boolean);
  const c = [...frames].reverse().find((x) => x.kind === 'insert' || x.kind === 'search') || null;
  const T = F.T[i], S = F.S[i];
  const name = (o) => {
    if (!o) return '—';
    if (o === T.tree.root) return 'root';
    const r = T.recs.get(o);
    if (r && r.leaf >= 0) return `leaf ${r.leaf}`;
    return S && S.path.has(o) ? `"${S.path.get(o)}"` : 'a new node';
  };
  const M = c ? lastLocals(c, i) : {};
  const iv = valOf(M, 'i'), jv = valOf(M, 'j'), lab = valOf(M, 'edge_label'), fc = valOf(M, 'first_char');
  const text = T.tree.text;
  let head;
  if (c && c.kind === 'insert') {
    const k0 = num(c.args.start_index);
    head = [
      { k: 'suffix', v: `${k0}  "${cut(String(c.args.suffix), 16)}"` },
      { k: 'i (in suffix)', v: typeof iv === 'number' ? `${iv} → text[${k0 + iv}] '${text[k0 + iv] ?? ''}'` : '—' },
    ];
  } else if (c) {
    head = [
      { k: 'pattern', v: `"${cut(String(c.args.pattern), 16)}"` },
      { k: 'i (in pattern)', v: typeof iv === 'number' ? String(iv) : '—' },
    ];
  } else head = [{ k: 'suffix', v: '—' }, { k: 'i', v: '—' }];
  return [
    ...head,
    { k: 'curr', v: name(nodeOfL(M, 'curr')) },
    { k: 'first_char', v: typeof fc === 'string' ? `'${fc}'` : '—' },
    { k: 'child', v: name(nodeOfL(M, 'child')) },
    { k: 'edge_label', v: typeof lab === 'string' ? `"${cut(lab, 16)}"` : '—' },
    { k: 'j', v: typeof jv === 'number' ? String(jv) : '—' },
  ];
}

export function frameAt(F, i) {
  const out = {
    ready: false, message: '', text: '', strip: null, pattern: null, S: null, T: null,
    marks: new Map(), edgeCls: new Map(), hi: [], point: null, ticks: [], links: [], ghost: null, tags: [],
    flashes: new Map(), card: null, grid: null, work: null, counters: [], rules: null, caption: '', stack: [], op: null,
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
  const ins = [...frames].reverse().find((c) => c.kind === 'insert') || null;
  const kNow = inner ? inner.S.indexOf(i) : -1;
  const roleNow = inner ? roleAt(F, inner, kNow) : null;

  const isLeaf = (o) => recs.has(o) && recs.get(o).leaf >= 0;
  const name = (o) => {
    if (o === null || o === undefined) return 'None';
    if (o === tree.root) return 'root';
    const r = recs.get(o);
    if (r && r.leaf >= 0) return `leaf ${r.leaf}`;
    return S.path.has(o) ? `"${S.path.get(o)}"` : 'a new node';
  };
  const NB = (o) => `<b>${escapeHtml(name(o))}</b>`;
  const mark = (o, m) => { if (o && S.path.has(o) && !out.marks.has(o)) out.marks.set(o, m); };
  const pathTo = (o) => { const p = []; let x = o; while (x && S.parent.has(x)) { p.push(x); x = S.parent.get(x); } return p; };
  const attached = (o) => !S.detached.has(o) && !S.floating.has(o);
  for (const o of S.detached) out.marks.set(o, 'detached');
  for (const o of S.floating) { out.marks.set(o, 'new'); out.edgeCls.set(o, 'float'); }
  const strip = { i: null, j: null, rem: null, e: null, edge: null, suf: null, top: null };

  // The walk of the running insert (Q4, Q5, Q6).
  if (ins) {
    const M = lastLocals(ins, i);
    const k0 = num(ins.args.start_index);
    const suffix = typeof ins.args.suffix === 'string' ? ins.args.suffix : '';
    const curr = nodeOfL(M, 'curr'), child = nodeOfL(M, 'child');
    const iv = valOf(M, 'i'), jv = valOf(M, 'j'), lab = valOf(M, 'edge_label');
    const role = inner === ins ? roleNow : null;
    if (curr && S.path.has(curr)) {
      for (const o of pathTo(curr)) if (!out.edgeCls.has(o)) out.edgeCls.set(o, 'path');
      mark(curr, 'active');
    }
    if (child && S.parent.has(child) && attached(child) && typeof lab === 'string' && typeof jv === 'number' && S.label.get(child) === lab) {
      out.edgeCls.set(child, 'focus');
      const differ = jv < lab.length && typeof iv === 'number' && iv < suffix.length && lab[jv] !== suffix[iv];
      // `j = 0` and `j += 1` share a role: the value j takes next tells them apart.
      const jNext = role === 'j' ? valOf(lastLocals(ins, ins.fx[kNow].n), 'j') : undefined;
      let upto = jv;
      if (role === 'j') upto = jNext === 0 ? 0 : jv + 1;   // j += 1: this character just matched
      if (upto > 0) out.hi.push({ child, from: 0, to: Math.min(upto, lab.length), cls: 'match' });
      if (role === 'inner' && jv < lab.length && iv < suffix.length) out.hi.push({ child, from: jv, to: jv + 1, cls: 'cmp' });
      if (differ && ['ifFull', 'mid_node'].includes(role)) out.hi.push({ child, from: jv, to: jv + 1, cls: 'bad' });
    }
    const mid = nodeOfL(M, 'mid_node');
    if (mid && attached(mid) && S.parent.has(mid)) out.hi.push({ child: mid, from: 0, to: (S.label.get(mid) || '').length, cls: 'match' });
    for (const nm of ['mid_node', 'leaf', 'new_leaf']) {
      const o = nodeOfL(M, nm);
      if (o && S.path.has(o)) { mark(o, 'new'); if (attached(o) && S.parent.has(o)) out.edgeCls.set(o, 'new'); }
    }
    // Tags: the names pointing at nodes right now (Q17).
    if (curr && S.path.has(curr)) out.tags.push({ target: curr, text: 'curr', cls: 'cur' });
    for (const nm of ['child', 'mid_node', 'leaf', 'new_leaf']) {
      const o = nodeOfL(M, nm);
      if (o && S.path.has(o) && o !== curr) out.tags.push({ target: o, text: nm, cls: '' });
    }
    strip.top = { [k0]: 'start' };
    strip.suf = [k0, text.length - 1];
    if (typeof iv === 'number') {
      if (iv > 0) strip.rem = [k0, k0 + iv];
      if (iv < suffix.length) strip.i = k0 + iv;
    }
  }
  for (const o of S.detached) if (!S.detached.has(S.parent.get(o))) out.tags.push({ target: o, text: 'detached', cls: 'det' });

  // Flashes: nodes just attached.
  if (i > 0 && F.S[i - 1]) {
    const Sp = F.S[i - 1];
    for (const o of S.order) if (attached(o) && (!Sp.path.has(o) || Sp.floating.has(o))) out.flashes.set(o, 'st-newflash');
  }

  // Search (Q12): the pattern row, the walk, a missing edge or a mismatch, the leaves.
  const sc = op && op.kind === 'search' ? op : null;
  if (sc) {
    const p = typeof sc.args.pattern === 'string' ? sc.args.pattern : '';
    const scEnd = Math.min(i, sc.end);
    const M = lastLocals(sc, scEnd);
    const matched = valOf(M, 'i') ?? 0;
    const failed = !!sc.fail && (!live || i >= sc.fail.at);
    const w = walkLabels(T, tree.root, p.slice(0, matched));
    for (const r of w.ranges) if (r.to > r.from) out.hi.push({ ...r, cls: 'match' });
    const curr = nodeOfL(M, 'curr'), child = nodeOfL(M, 'child');
    for (const o of pathTo(curr)) mark(o, 'path');
    if (live && curr && i < sc.end) { out.marks.set(curr, 'active'); }
    const jv = valOf(M, 'j'), lab = valOf(M, 'edge_label');
    const role = inner === sc ? roleNow : null;
    if (live && child && S.parent.has(child) && typeof jv === 'number' && typeof lab === 'string' && !failed
      && ['inner', 'ifCmp'].includes(role) && jv < lab.length && matched < p.length) {
      out.hi.push({ child, from: jv, to: jv + 1, cls: 'cmp' });
      out.edgeCls.set(child, 'focus');
    }
    if (live && child && S.parent.has(child) && typeof jv === 'number' && typeof lab === 'string' && !failed) {
      const jNext = role === 'j' ? valOf(lastLocals(sc, sc.fx[kNow].n), 'j') : undefined;
      if (role === 'j' && jNext !== 0 && jv < lab.length) out.hi.push({ child, from: jv, to: jv + 1, cls: 'match' });
      if (role === 'i' && 'j' in M && jv > 0) out.hi.push({ child, from: jv - 1, to: jv, cls: 'match' });
    }
    if (failed && sc.fail.kind === 'mismatch' && S.parent.has(sc.fail.child)) out.hi.push({ child: sc.fail.child, from: sc.fail.j, to: sc.fail.j + 1, cls: 'bad' });
    if (failed && sc.fail.kind === 'missing' && sc.fail.from) out.ghost = { from: sc.fail.from, ch: sc.fail.ch };
    if (live && i < sc.end) {
      if (curr && S.path.has(curr)) out.tags.push({ target: curr, text: 'curr', cls: 'cur' });
      if (child && child !== curr && S.path.has(child) && !failed) out.tags.push({ target: child, text: 'child', cls: '' });
    }
    // The leaves below where the pattern ends, collected depth first, then sorted.
    const res = M.results && 'list' in M.results ? M.results.list : null;
    const deep = [...frames].reverse().find((c) => c.kind === 'collect');
    let items = res ? res.map(String) : [];
    if (deep) {
      const dl = lastLocals(deep, i);
      if (dl.results && 'list' in dl.results) items = dl.results.list.map(String);
      const nd = nodeOfL(dl, 'node');
      if (nd && S.path.has(nd)) out.tags.push({ target: nd, text: 'node', cls: 'cur' });
    }
    const collecting = res !== null || (!live && Array.isArray(sc.ret) && sc.ret.length);
    if (collecting && curr) {
      const sub = new Set();
      const walkSub = (o) => { sub.add(o); for (const k of S.kids.get(o) || []) walkSub(k); };
      walkSub(curr);
      for (const o of S.order) if (!sub.has(o) && !out.marks.has(o) && o !== tree.root) mark(o, 'dim');
      for (const o of sub) if (out.marks.get(o) !== 'active') out.marks.set(o, 'sub');
      for (const c of F.calls.values()) {
        if (c.kind !== 'collect' || c.top !== sc || c.start > i) continue;
        const n = nodeOfL(lastLocals(c, c.start), 'node');
        if (n && isLeaf(n) && (c.end < i || c.S.some((s, k) => s <= i && c.fx[k].locals.has('results')))) out.marks.set(n, 'done');
      }
    }
    const sorted = !live && Array.isArray(sc.ret);
    if (sorted) items = sc.ret.map(String);
    if (items.length || sorted) out.collect = { name: sorted ? 'result' : 'results', items, sorted };
    out.pattern = { text: p, matched, failAt: failed ? sc.fail.matched : null, live: live && i < sc.end };
  }
  out.strip = strip;

  // State card (Q7), work chart (Q8, Q18), counters (Q9).
  const rows = cardRows(F, i);
  const prevRows = i > 0 && F.S[i - 1] ? cardRows(F, i - 1) : null;
  out.card = rows.map((r, k) => ({ ...r, changed: !!prevRows && prevRows[k].k === r.k && prevRows[k].v !== r.v }));
  const n = text.length;
  const items = F.inserts.map((x) => ({
    k: x.k, len: x.suffix.length, compared: x.compared.filter((s) => s <= i).length,
    started: x.c.start <= i, cur: !!ins && ins === x.c,
  }));
  const total = items.reduce((s, x) => s + x.compared, 0);
  out.work = { items, total, bound: (n * (n + 1)) / 2, n };
  const seen = F.inserts.filter((x) => x.c.start <= i);
  const walked = seen.reduce((s, x) => s + x.walked.filter((w) => w.at <= i).length, 0);
  const outs = seen.map((x) => x.outcome).filter((o) => o && o.at < i);
  let leaves = 0, internal = 0, stored = 0, edges = 0;
  for (const o of S.order) {
    if (o === tree.root || S.floating.has(o)) continue;
    if (isLeaf(o)) leaves++; else internal++;
    stored += (S.label.get(o) || '').length;
    edges++;
  }
  // One short row each: the side column is narrow.
  out.counters = [
    ['characters compared', total],
    ['edges walked whole', walked],
    ['leaves hung from root', outs.filter((o) => o.kind === 'leaf' && o.from === tree.root).length],
    ['leaves hung from a node', outs.filter((o) => o.kind === 'leaf' && o.from !== tree.root).length],
    ['splits of a leaf edge', outs.filter((o) => o.kind === 'split' && o.leafEdge).length],
    ['splits into a node', outs.filter((o) => o.kind === 'split' && !o.leafEdge).length],
    ['leaves', leaves],
    ['internal nodes', internal],
    ['characters stored', stored],
    ['as index pairs', `${2 * edges} numbers`],
  ];

  // Invariants (Q10): what every finished insert leaves true.
  const midLive = ins ? nodeOfL(lastLocals(ins, i), 'mid_node') : null;
  const keysOk = S.order.every((o) => !attached(o) || (S.kids.get(o) || []).every((k) => !attached(k) || (S.label.get(k) || '')[0] === S.key.get(k)));
  const thin = S.order.filter((o) => o !== tree.root && attached(o) && !isLeaf(o) && o !== midLive && (S.kids.get(o) || []).filter(attached).length < 2);
  const inserted = F.inserts.filter((x) => x.c.hasRet && x.c.retAt <= i).length;
  const liveLeaf = ins && F.insertOf.get(ins.id) && F.insertOf.get(ins.id).outcome && F.insertOf.get(ins.id).outcome.at < i ? F.insertOf.get(ins.id).k : null;
  const leavesOk = leaves === inserted || (liveLeaf !== null && leaves === inserted + 1);
  out.rules = {
    items: [
      { n: '1', text: 'edges out of a node start with different characters', ok: keysOk },
      { n: '2', text: 'internal nodes have 2+ children', ok: !thin.length },
      { n: '3', text: `leaves = suffixes inserted${leaves === inserted ? ` (${leaves} = ${inserted})` : leavesOk ? ` (leaf ${liveLeaf} is new: suffix ${liveLeaf} is finishing)` : ` (${leaves} ≠ ${inserted})`}`, ok: leavesOk },
    ],
  };
  for (const o of thin) out.marks.set(o, 'bad');

  // Header and call stack.
  if (op) out.op = { label: opLabel(F, op, i), live };
  const rets = new Map((st.ret || []).map((r) => [r.id, r.value]));
  out.stack = [...frames].reverse().map((c) => ({
    label: `${c.fn}(${Object.entries(c.args).filter(([k]) => k !== 'self').slice(0, 3).map(([k, v]) => `${k}=${typeof v === 'string' && v.includes('instance') ? 'Node' : py(v, 18)}`).join(', ')})`,
    active: c === inner && !rets.has(c.id),
    ret: rets.has(c.id) ? py(rets.get(c.id), 24) : null,
  }));

  const X = { F, i, T, S, tree, text, name, NB, inner, op, live, raw, frames, roleNow, kNow, total, leaves, internal, stored };
  out.caption = caption(X) || '';
  return out;
}

function opLabel(F, op, i) {
  const t = F.tables[0];
  const arg = Object.entries(op.args).find(([k]) => k !== 'self');
  if (op.kind === 'build') return `${F.T[i].tree.cls}(${arg ? py(arg[1], 30) : ''})`;
  return `${t.name}.${op.fn}(${arg && arg[1] !== null ? py(arg[1], 30) : ''})`;
}

// ── captions (Q11) ──
function caption(X) {
  const { F, i, tree, inner, op, live, raw } = X;
  // A constructor running inside a tree method (Node()) or a second tree.
  if (raw && (!inner || raw.id !== inner.id) && raw.fn === '__init__' && raw.oid != null && String(raw.oid) !== tree.oid) {
    const nd = F.steps[i].mem && F.steps[i].mem.nodes && F.steps[i].mem.nodes[String(raw.oid)];
    const cls = nd ? nd.cls : '';
    const lab = raw.args && typeof raw.args.label === 'string' ? raw.args.label : null;
    if (cls === tree.nodeCls) return lab ? `${muted('Node(...)')}: a new node — its edge label is a <b>copy</b> of the substring, ${plural(lab.length, 'character')} stored` : `${muted('Node()')}: a new, empty node`;
    if (cls === tree.cls) return `${escapeHtml(tree.cls)}(${escapeHtml(py(raw.args && raw.args.text, 20))}): the text is checked first — ${q('$')} is the terminal symbol, so a text containing it ${err('raises ValueError')} and no tree is built`;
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
  const n = fx.ret ? i : fx.n;
  const M = lastLocals(c, i), N = lastLocals(c, n);
  const role = roleAt(F, c, k);
  switch (c.kind) {
    case 'build': {
      if (fx.ret) return summary(X, c);
      if (fx.between && fx.between.kind === 'loop') return `self._build(): insert all ${tree.text.length} suffixes of ${q(tree.text)}, longest first, each walked down from the root`;
      return `${escapeHtml(tree.cls)}(${escapeHtml(py(tree.text.slice(0, -1), 24))}): the text gets ${q('$')} at the end, so no suffix is a prefix of another and every suffix ends at its own leaf`;
    }
    case 'loop': {
      const text = tree.text;
      if (fx.ret) return muted(`all ${text.length} suffixes inserted`);
      if (fx.between && fx.between.kind === 'insert') {
        const s = num(fx.between.args.start_index);
        return `insert suffix ${s}: ${q(cut(text.slice(s), 24))} — ${plural(text.length - s, 'character')}, walked from the root`;
      }
      if (fx.locals.has('i') && N.i) return `next suffix: i = <b>${N.i.val}</b> → text[${N.i.val}:] = ${q(cut(text.slice(N.i.val), 24))}`;
      return `all ${text.length} suffixes inserted — the loop ends`;
    }
    case 'insert': return insertCaption(X, c, k, role, fx, M, N);
    case 'search': return searchCaption(X, c, k, role, fx, M, N);
    case 'collect': {
      const { NB } = X;
      const nd = nodeOfL(M, 'node');
      const r = X.T.recs.get(nd);
      if (fx.ret) return muted(`back from ${escapeHtml(X.name(nd))}`);
      if (fx.between && fx.between.kind === 'collect') return `collect below ${NB(nodeOfL(M, 'child'))}`;
      if (fx.locals.has('results')) return `leaf ${r ? r.leaf : '?'}: the pattern starts at position <b>${r ? r.leaf : '?'}</b> → results`;
      if (role === 'child' && fx.n === c.retAt) return r && r.leaf >= 0 ? `${NB(nd)} has no children — done` : `no more children of ${NB(nd)}`;
      if (role === 'child') return `next child of ${NB(nd)}: ${NB(nodeOfL(N, 'child'))}`;
      if (r && r.leaf >= 0) return `${NB(nd)} is a leaf: suffix ${r.leaf} starts with the pattern`;
      return `${NB(nd)} is not a leaf — collect from each child`;
    }
    case 'print': return 'print_tree(): one line per edge — output only, the tree does not change';
    default: return escapeHtml(`${c.fn}()`);
  }
}

function insertCaption(X, c, k, role, fx, M, N) {
  const { T, NB } = X;
  const k0 = num(c.args.start_index);
  const suffix = typeof c.args.suffix === 'string' ? c.args.suffix : '';
  const iv = valOf(M, 'i'), jv = valOf(M, 'j'), lab = valOf(M, 'edge_label'), fc = valOf(M, 'first_char');
  const curr = nodeOfL(M, 'curr'), child = nodeOfL(M, 'child'), mid = nodeOfL(M, 'mid_node');
  if (fx.ret) return insertSummary(X, c);
  switch (role) {
    case 'curr':
      if (!('curr' in M)) return `insert suffix ${k0} ${q(cut(suffix, 24))}: start at the root`;
      return `curr = child: the whole edge ${q(lab)} matched — go down to ${NB(child)} (${plural(iv, 'character')} of the suffix matched so far)`;
    case 'i':
      if (!('i' in M)) return 'i = 0: i counts how much of the suffix is matched';
      return `i = <b>${valOf(N, 'i')}</b>: ${plural(valOf(N, 'i'), 'character')} of the suffix matched`;
    case 'outer':
      return iv < suffix.length ? `i = ${iv} &lt; len(suffix) = ${suffix.length} → more to place: the next character is suffix[${iv}] = ${cq(suffix[iv])}` : 'the whole suffix is matched';
    case 'first_char':
      return `first_char = suffix[${iv}] = ${cq(suffix[iv])} (text[${k0 + iv}]): only the edge starting with it can go on`;
    case 'ifEdge': {
      const has = (T.recs.get(curr) ? T.recs.get(curr).kids : []).some(([ch]) => ch === fc);
      return `does ${NB(curr)} have an edge starting with ${cq(fc)}? → <b>${has ? 'yes' : 'no'}</b>${has ? ': walk along it' : ': the suffix leaves the tree here, so it gets a new leaf'}`;
    }
    case 'leaf':
      return `leaf = Node(label=suffix[${iv}:]): a new leaf for the rest of the suffix, ${q(cut(suffix.slice(iv), 24))} — a copy, ${plural(suffix.length - iv, 'character')} stored`;
    case 'new_leaf':
      return `new_leaf = Node(label=suffix[${iv}:]): a new leaf for the rest of the suffix, ${q(cut(suffix.slice(iv), 24))} — a copy, ${plural(suffix.length - iv, 'character')} stored`;
    case '#leaf':
      return `leaf_index = ${k0}: this leaf is where suffix ${k0} ends`;
    case '#kids': {
      const added = fx.kids.flatMap((y) => y.added.map(([key, o]) => [key, o]));
      const has = (o) => added.find(([, x]) => x === o);
      const lf = nodeOfL(M, 'leaf'), nl = nodeOfL(M, 'new_leaf');
      if (lf && has(lf)) return `${good('new leaf')}: hang leaf ${k0} from ${NB(curr)} under ${cq(fc)}`;
      if (nl && has(nl)) return `${good('new leaf')}: hang leaf ${k0} from the new node ${NB(mid)} under ${cq(has(nl)[0])}`;
      if (mid && has(mid)) return `${NB(curr)}'s ${cq(fc)} edge now leads to mid_node — the old child ${q(lab)} is ${warn('detached')} for a moment`;
      if (child && has(child)) return `re-attach the old child under mid_node by its new first character ${cq(has(child)[0])}`;
      return 'the tree changes';
    }
    case 'child':
      return `child = ${NB(nodeOfL(N, 'child'))}: the edge from ${NB(curr)} that starts with ${cq(fc)}`;
    case 'edge_label':
      return `edge_label = ${q(valOf(N, 'edge_label'))}: walk along it, comparing one character at a time`;
    case 'j':
      if (valOf(N, 'j') === 0) return 'j = 0: j counts how much of this edge is matched';
      return `same character — j = <b>${valOf(N, 'j')}</b>`;
    case 'inner': {
      if (jv >= lab.length) return `j = ${jv} = len(edge_label): ${good('the whole edge')} ${q(lab)} matched → stop comparing`;
      if (iv >= suffix.length) return 'the suffix is used up → stop comparing';
      const eq = lab[jv] === suffix[iv];
      return `compare edge_label[${jv}] = ${cq(lab[jv])} with suffix[${iv}] = ${cq(suffix[iv])} → <b>${eq ? 'same ✓' : 'different ✗'}</b>${eq ? (jv === 0 ? ' — always, the edge was picked by this character' : ', keep walking') : ': the suffix leaves this edge here'}`;
    }
    case 'ifFull':
      return jv === lab.length
        ? `j == len(edge_label)? ${jv} = ${lab.length} → <b>yes</b>: the whole edge matched, go down`
        : `j == len(edge_label)? ${jv} ≠ ${lab.length} → <b>no</b>: suffix and edge differ after ${q(lab.slice(0, jv))} — ${warn('split')} the edge there`;
    case 'mid_node':
      return `mid_node = Node(label=edge_label[:${jv}]): a new internal node for the shared part ${q(lab.slice(0, jv))}${child && T.recs.get(child) && T.recs.get(child).leaf < 0 ? `. The edge leads into the internal node ${NB(child)}, so its whole subtree moves down with it` : ''}`;
    case '#label': {
      const ch = fx.labels[0];
      return `child.label = edge_label[${jv}:]: the old edge keeps only the part after the split — ${q(ch ? ch.from : lab)} → ${q(ch ? ch.to : '')}`;
    }
    case 'return':
      return `return: suffix ${k0} now ends at leaf ${k0}`;
    default:
      return `${muted('_insert_suffix')}: suffix ${k0}`;
  }
}

function insertSummary(X, c) {
  const { F } = X;
  const x = F.insertOf.get(c.id);
  if (!x) return `suffix ${num(c.args.start_index)} inserted`;
  const parts = [];
  if (x.walked.length) {
    const last = x.walked[x.walked.length - 1];
    const S = F.S[last.at];
    parts.push(`walked ${x.walked.map((w) => q(w.label)).join(', ')} to node ${q(S && S.path.get(last.to))}`);
  }
  parts.push(`${plural(x.matched, 'character')} matched`);
  const o = x.outcome;
  if (o && o.kind === 'leaf') parts.push(`new leaf ${x.k} from ${o.where}`);
  if (o && o.kind === 'split') parts.push(`split ${o.leafEdge ? `leaf ${o.leafNo}'s edge` : `the edge into node ${q(o.into)}`} after ${q(o.after)} → node ${q(o.midPath)}, leaf ${x.k}`);
  return `suffix ${x.k} inserted: ${parts.join(', ')}`;
}

function searchCaption(X, c, k, role, fx, M, N) {
  const { NB } = X;
  const below = (o) => (X.T.recs.get(o) && X.T.recs.get(o).leaf >= 0 ? `${NB(o)} itself` : `every leaf below ${NB(o)}`);
  const p = typeof c.args.pattern === 'string' ? c.args.pattern : '';
  const iv = valOf(M, 'i'), jv = valOf(M, 'j'), lab = valOf(M, 'edge_label'), fc = valOf(M, 'first_char');
  const curr = nodeOfL(M, 'curr'), child = nodeOfL(M, 'child');
  if (fx.ret) return summary(X, c);
  if (fx.between && fx.between.kind === 'collect') return `collect ${below(curr)} (depth first) — each leaf is a position where ${q(p)} starts`;
  switch (role) {
    case 'curr':
      if (!('curr' in M)) return `search(${q(p)}): start at the root — search compares <b>every</b> character, because the pattern may not be in the tree`;
      return jv < (lab || '').length
        ? `curr = child: the pattern ended partway down ${q(lab)}, so ${below(child)} matches`
        : `curr = child: the whole edge ${q(lab)} matched — go down to ${NB(child)}`;
    case 'i':
      if (!('i' in M)) return 'i = 0: nothing of the pattern matched yet';
      return `i = <b>${valOf(N, 'i')}</b>: matched ${valOf(N, 'i')} of ${p.length}`;
    case 'outer':
      return iv < p.length ? `i = ${iv} &lt; len(pattern) = ${p.length} → match the next character, ${cq(p[iv])}` : `i = ${iv} = len(pattern) → ${good('all of it matched')}`;
    case 'first_char':
      return `first_char = pattern[${iv}] = ${cq(p[iv])}`;
    case 'ifEdge': {
      const has = (X.T.recs.get(curr) ? X.T.recs.get(curr).kids : []).some(([ch]) => ch === fc);
      return `does ${NB(curr)} have an edge starting with ${cq(fc)}? → <b>${has ? 'yes' : 'no'}</b>${has ? '' : ` → ${q(p)} is not in the text`}`;
    }
    case 'child':
      return `child = ${NB(nodeOfL(N, 'child'))}, through the edge starting with ${cq(fc)}`;
    case 'edge_label':
      return `edge_label = ${q(valOf(N, 'edge_label'))}: compare along it`;
    case 'j':
      return valOf(N, 'j') === 0 ? 'j = 0: start at the edge\'s first character' : `j = <b>${valOf(N, 'j')}</b>`;
    case 'inner':
      if (jv >= lab.length) return `j = ${jv} = len(edge_label): the whole edge matched`;
      if (iv >= p.length) return `i = ${iv} = len(pattern): the pattern ends partway down ${q(lab)}`;
      return `j &lt; len(edge_label) and i &lt; len(pattern) → compare the next pair`;
    case 'ifCmp': {
      const eq = lab[jv] === p[iv];
      return `edge_label[${jv}] = ${cq(lab[jv])} vs pattern[${iv}] = ${cq(p[iv])} → <b>${eq ? 'equal ✓' : 'different ✗'}</b>${eq ? (jv === 0 ? ' — always, the edge was picked by this character' : '') : ` — ${err('mismatch')}`}`;
    }
    case 'results':
      return `results = []: the pattern was found — ${below(curr)} gives the start positions`;
    case 'return':
      if (Array.isArray(c.ret) && c.ret.length) return `return sorted(results): depth-first order is not position order — sort it`;
      return `${err('return []')}: ${q(p)} is not in the text`;
    default:
      return `search(${q(p)})`;
  }
}

function summary(X, op) {
  const { F, i, total, leaves, internal, stored, text } = X;
  const label = escapeHtml(opLabel(F, op, i));
  if (op.exc) return `${label} raised <b>${escapeHtml(op.exc)}</b>`;
  if (op.kind === 'build') {
    const n = text.length;
    return `${label} built: ${n} suffixes, <b>${total}</b> characters compared (bound ${(n * (n + 1)) / 2} = ${n}·${n + 1}/2) · ${leaves} leaves, ${internal} internal nodes · ${stored} characters stored`;
  }
  if (op.kind === 'search') {
    const p = typeof op.args.pattern === 'string' ? op.args.pattern : '';
    const ret = Array.isArray(op.ret) ? op.ret : null;
    if (!ret) return label;
    if (ret.length) return `${label} → <b>${escapeHtml(py(ret, 60))}</b>: ${q(p)} starts at ${plural(ret.length, 'position')} — one per leaf below where it ends`;
    if (op.fail && op.fail.kind === 'missing') return op.fail.matched ? `${label} → <b>[]</b>: after ${q(p.slice(0, op.fail.matched))} no edge starts with ${cq(op.fail.ch)}` : `${label} → <b>[]</b>: no edge from the root starts with ${cq(op.fail.ch)}`;
    if (op.fail && op.fail.kind === 'mismatch') {
      const lab = F.T[op.start].recs.get(op.fail.child);
      return `${label} → <b>[]</b>: after ${q(p.slice(0, op.fail.matched))} the edge goes on with ${cq(lab ? lab.label[op.fail.j] : '?')}, not ${cq(p[op.fail.matched])}`;
    }
    return `${label} → <b>[]</b>`;
  }
  if (op.kind === 'print') return `${label}: printed every edge (output only)`;
  return `${label} done`;
}
