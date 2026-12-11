/* ═══════════════ Huffman facts (pure — no DOM, no state) ═══════════════
   2026-12-11 Huffman design. scan() finds the merge, the sum of one attribute of two
   nodes (left.frequency + right.frequency), so any names will do (Q7).

   analyse() reads the trace. A node is an instance with that attribute and two children;
   the tracer's id follows it from step to step. Every call of the function that merges is
   a run: a text. The calls around it are told apart by what they take and give, not by
   name:
     count    takes the text, fills a dict of letter → number, before the build
     codes    takes a node, fills a dict of letter → bits
     encode   takes a text, gives bits
     decode   takes bits and a node (or the codes), gives a text
   An encode or a decode of other data than the run's is an item of its own (Q4).

   frameAt() lays the trees out too (layoutTree), so the pane only draws. */

import { ID, codeLines, defsOf } from '../kits/sortFacts.js';
import { isRef, same, plural } from '../kits/traceKit.js';
import { layoutTree } from '../kits/treeLayout.js';
import { escapeHtml } from '../../utils.js';

export const NEEDS = 'No Huffman tree found — needs nodes with a left child, a right child, a frequency and a symbol, and a merge such as Node(left.frequency + right.frequency).';
const MAX_TEXT = 100, MAX_LETTERS = 24;   // the tracer keeps 100 items (Q8)
// The tree's sizes (px): a node, a level, the room above the roots for the queue names,
// the room under a leaf for its code.
export const NODE_H = 38, NODE_W = 40, LEVEL = 64, TOP = 40;
const UNDER = 18;
const STAGES = ['count', 'build', 'codes', 'encode', 'decode'];

/* ---------- the code ---------- */

export function scan(code) {
  const lines = codeLines(code), defs = defsOf(lines);
  const sum = new RegExp(`\\b(${ID})\\.(${ID})\\s*\\+\\s*(${ID})\\.(${ID})\\b`);
  for (let n = 1; n <= lines.length; n++) {
    const m = sum.exec(lines[n - 1]);
    if (!m || m[1] === m[3] || m[2] !== m[4]) continue;
    const freq = m[2], def = defs.filter((d) => d.body.includes(n)).pop() || null;
    const text = (def ? def.body.map((k) => lines[k - 1]) : lines).join('\n');
    // Queues read at an index (Q[i].frequency), else lists or heaps that nodes are popped from.
    const at = new Map();
    for (const x of text.matchAll(new RegExp(`\\b(${ID})\\[(${ID})\\]\\.${freq}\\b`, 'g'))) if (!at.has(x[1])) at.set(x[1], x[2]);
    const pops = [...text.matchAll(new RegExp(`\\bheappop\\s*\\(\\s*(${ID})|\\b(${ID})\\.(?:pop|popleft|serve|extract_min|get|remove)\\s*\\(|\\bmin\\s*\\(\\s*(${ID})`, 'g'))].map((x) => x[1] || x[2] || x[3]);
    const queues = at.size ? [...at].map(([name, idx]) => ({ name, idx })) : [...new Set(pops)].map((name) => ({ name, idx: null }));
    return { fn: def ? def.fn : null, freq, queues, heap: /\bheappop\b/.test(text), lines, defs };
  }
  return null;
}

const defOf = (s, c) => s.defs.find((d) => d.line === c.sig) || s.defs.find((d) => d.fn === c.fn) || null;

// The names a function assigns, with the lines that do.
function assignsOf(s, c) {
  const d = defOf(s, c), out = new Map();
  for (const n of d ? d.body : []) {
    const m = new RegExp(`^\\s*(${ID}(?:\\s*,\\s*${ID})*)\\s*[-+]?=(?!=)`).exec(s.lines[n - 1]);
    for (const name of m ? m[1].split(/\s*,\s*/) : []) out.set(name, [...(out.get(name) || []), n]);
  }
  return out;
}

// The loop of a function that goes over the string called `name`.
function loopOf(s, c, name) {
  const d = defOf(s, c);
  if (!d) return null;
  const find = (re) => d.body.find((n) => re.test(s.lines[n - 1]));
  const each = find(new RegExp(`^\\s*for\\b.*\\bin\\b.*\\b${name}\\b`));
  if (each) return { line: each, idx: null };
  const idx = d.body.map((n) => new RegExp(`\\b${name}\\[(${ID})\\]`).exec(s.lines[n - 1])).find(Boolean), loop = find(/^\s*while\b/);
  return idx && loop ? { line: loop, idx: idx[1] } : null;
}

/* ---------- what is right ---------- */

const isBits = (x) => typeof x === 'string' && /^[01]+$/.test(x);
const isObj = (x) => !!x && typeof x === 'object' && !Array.isArray(x);
const isCounts = (x) => isObj(x) && Object.values(x).every(Number.isInteger);
const isCodes = (x) => isObj(x) && Object.keys(x).length > 0 && Object.values(x).every((v) => typeof v === 'string' && /^[01]*$/.test(v));
const sameMap = (a, b) => isObj(a) && isObj(b) && Object.keys(a).length === Object.keys(b).length && Object.keys(a).every((k) => a[k] === b[k]);

// How often each letter appears, in order of first appearance.
function countsOf(text) {
  const c = new Map();
  for (const x of text) c.set(x, (c.get(x) || 0) + 1);
  return c;
}

// The fewest bits a letter-by-letter code can take. One letter still takes a bit each time.
function shortest(freqs) {
  const q = [...freqs];
  if (q.length === 1) return q[0];
  let bits = 0;
  while (q.length > 1) {
    q.sort((a, b) => a - b);
    const t = q.shift() + q.shift();
    bits += t;
    q.push(t);
  }
  return bits;
}
const fixedBits = (k) => Math.max(1, Math.ceil(Math.log2(k)));

/* ---------- the trace ---------- */

// Every call of a named function: its steps, what it took and gave.
function callsOf(steps) {
  const byId = new Map();
  steps.forEach((st, i) => {
    const stack = st.stack || [];
    stack.forEach((f, k) => {
      let c = byId.get(f.id);
      if (!c) {
        c = { id: f.id, fn: f.fn, sig: f.sig, args: f.args || {}, first: i, end: Infinity, exc: null, own: [], up: k ? byId.get(stack[k - 1].id) : null };
        byId.set(f.id, c);
      }
      if (k === stack.length - 1) c.own.push(i);
    });
    for (const r of st.ret || []) { const c = byId.get(r.id); if (c) Object.assign(c, { ret: r.value, end: i }); }
    // Told one step late, once the call has gone.
    for (const e of st.exc || []) { const c = byId.get(e.id); if (c) Object.assign(c, { exc: e.exc, end: stack.some((f) => f.id === e.id) ? i : i - 1 }); }
  });
  return [...byId.values()].filter((c) => !/^<|^__/.test(c.fn) && c.own.length);
}
const inside = (c, outer) => { for (let x = c.up; x; x = x.up) if (x === outer) return true; return false; };

// Which attributes are the children and the symbol, told by what they hold.
function attrNames(steps, s) {
  const SYM = ['symbol', 'sym', 'char', 'character', 'letter', 'ch', 'c', 'value', 'val', 'data', 'key', 'name'];
  let kids = null, cls = null, plain = null;
  const strings = new Set(), others = new Set();
  for (const st of steps) {
    const nodes = (st.mem && st.mem.nodes) || {};
    for (const n of Object.values(nodes)) {
      if (n.t !== 'inst') continue;
      const A = n.items.filter(Array.isArray);
      if (!A.some(([k, x]) => k === s.freq && typeof x === 'number')) continue;
      for (const [k, x] of A) if (k !== s.freq) (typeof x === 'string' ? strings : others).add(k);
      const links = A.filter(([k, x]) => isRef(x) && nodes[x.ref] && nodes[x.ref].cls === n.cls && !/parent|^p$|next|prev/i.test(k)).map(([k]) => k);
      if (!kids && links.length >= 2) { kids = links.slice(0, 2); cls = n.cls; }
      if (!plain) {
        const l = A.find(([k]) => /left|^l$/i.test(k)), r = A.find(([k]) => /right|^r$/i.test(k));
        if (l && r) plain = { kids: [l[0], r[0]], cls: n.cls };
      }
    }
  }
  if (!kids && !plain) return null;
  if (!kids) ({ kids, cls } = plain);   // one-letter texts only: no node has children
  if (/right|^r$|one/i.test(kids[0])) kids = [kids[1], kids[0]];
  const free = (k) => !kids.includes(k);
  const sym = SYM.find((k) => strings.has(k) && free(k)) || [...strings].find(free) || SYM.find((k) => others.has(k) && free(k)) || null;
  return { cls, left: kids[0], right: kids[1], sym };
}

// Every node: what it holds, and since when. versions: [[step, rec], …].
function nodesOf(steps, s, N) {
  const all = new Map(), ref = (x) => (isRef(x) ? String(x.ref) : null);
  steps.forEach((st, i) => {
    for (const [id, n] of Object.entries((st.mem && st.mem.nodes) || {})) {
      if (n.t !== 'inst' || n.cls !== N.cls) continue;
      const A = new Map(n.items.filter(Array.isArray)), f = A.get(s.freq);
      if (typeof f !== 'number' || !A.has(N.left) || !A.has(N.right)) continue;   // half made
      const x = N.sym ? A.get(N.sym) : null;
      const rec = { f, sym: typeof x === 'string' || typeof x === 'number' ? String(x) : null, l: ref(A.get(N.left)), r: ref(A.get(N.right)) };
      if (!all.has(id)) all.set(id, { id, first: i, versions: [] });
      const v = all.get(id).versions;
      if (!v.length || !same(v[v.length - 1][1], rec)) v.push([i, rec]);
    }
  });
  return all;
}
function recAt(node, i) {
  let r = null;
  for (const [k, x] of node.versions) { if (k > i) break; r = x; }
  return r;
}
const isLeaf = (r) => !r.l && !r.r;

// The node a name refers to at a step, if `has` knows it.
function nodeIn(st, name, has) {
  const x = st.mem && st.mem.roots[name];
  return isRef(x) && has(String(x.ref)) ? String(x.ref) : null;
}

// What a call's own name holds at step i. Until the call first sets it, the step may
// still show an outer variable of that name.
function ownAt(F, c, name, i) {
  const st = F.steps[Math.min(i, c.end)], lines = c.assigns.get(name);
  if (lines && !(name in c.args)) {
    const set = c.own.find((k) => lines.includes(F.steps[k].line));
    if (set === undefined || i <= set) return null;
  }
  return { value: (st.locals || {})[name], node: st.mem ? st.mem.roots[name] : undefined };
}
const strOf = (x) => (typeof x === 'string' ? x : Array.isArray(x) && x[0] !== '(tuple)' && x.every((y) => typeof y === 'string') ? x.join('') : null);

// Rule 1: each merge, against all the nodes that were waiting.
function judgeMerges(members, merges, final) {
  const used = new Set(), stepOf = new Map(merges.map((m) => [m.id, m.step]));
  for (const m of merges) {
    const waiting = members.filter((n) => !used.has(n.id) && n.id !== m.id && n.first <= m.step && !(stepOf.get(n.id) > m.step));
    m.best = waiting.map((n) => recAt(n, m.step).f).sort((x, y) => x - y).slice(0, 2);
    m.kids = [m.l, m.r].map((id) => (final.get(id) || { f: 0 }).f);
    m.ok = same([...m.kids].sort((x, y) => x - y), m.best);
    used.add(m.l).add(m.r);
  }
}

// A run: what one build made, and the calls that count its text and read its codes.
function runOf(F, b, after, next) {
  const { steps } = F, members = [...F.nodes.values()].filter((n) => n.first > after && n.first <= b.end);
  const has = new Set(members.map((n) => n.id)), final = new Map(members.map((n) => [n.id, recAt(n, Infinity)]));
  const merges = members.flatMap((n) => { const v = n.versions.find(([, r]) => r.l && r.r); return v ? [{ id: n.id, step: v[0], ...v[1] }] : []; }).sort((x, y) => x.step - y.step);
  const leaves = members.filter((n) => isLeaf(final.get(n.id)));
  const lastMerge = merges[merges.length - 1], root = lastMerge ? lastMerge.id : leaves.length === 1 ? leaves[0].id : null;
  const run = { kind: 'text', b, members, has, final, merges, leaves, root, done: lastMerge ? lastMerge.step : root ? leaves[0].first : b.end, stages: { build: b } };
  judgeMerges(members, merges, final);
  if (!b.call) b.end = Math.min(b.end, run.done + 2);   // code outside any function

  // The path to each node, and the code it makes.
  run.paths = new Map();
  run.codeOf = new Map();
  const walk = (id, path) => {
    const r = final.get(id);
    if (!r || run.paths.has(id)) return;
    run.paths.set(id, path);
    if (isLeaf(r)) { if (r.sym !== null) run.codeOf.set(r.sym, path || '0'); return; }
    if (r.l) walk(r.l, `${path}0`);
    if (r.r) walk(r.r, `${path}1`);
  };
  if (root) walk(root, '');
  const byLeaf = new Map(leaves.map((n) => [final.get(n.id).sym, final.get(n.id).f]));
  run.leafOf = new Map(leaves.map((n) => [final.get(n.id).sym, n.id]));

  // The count: the last call before the build that takes a text and counts its letters.
  const any = (id) => F.nodes.has(id);
  const count = F.calls.filter((c) => c !== b.call && c.first > after && c.first < b.first).reverse().find((c) => {
    const param = Object.keys(c.args).find((k) => {
      const t = c.args[k];
      if (typeof t !== 'string' || nodeIn(steps[c.first], k, any)) return false;
      const fits = (x) => isCounts(x) && Object.keys(x).every((y) => t.includes(y)) && (Object.keys(x).length > 0 || t === '');
      const last = steps[c.own[c.own.length - 1]].locals || {};
      c.dict = [...c.assigns.keys()].find((x) => fits(last[x])) || null;
      return c.dict || fits(c.ret);
    });
    if (param === undefined) return false;
    c.text = c.args[param];
    c.loop = loopOf(F.s, c, param);
    c.input = c.text;
    c.visits = visitsOf(F, c);
    return true;
  });
  if (count) run.stages.count = count;

  // The text: what was counted, else a string in sight whose letters are the leaves'.
  run.text = count ? count.text : null;
  if (run.text === null && leaves.length) {
    const st = steps[Math.min(run.done, steps.length - 1)];
    const strings = [...Object.values(st.locals || {}), ...(st.stack || []).flatMap((f) => Object.values(f.args || {}))].filter((x) => typeof x === 'string');
    run.text = strings.find((t) => { const c = countsOf(t); return c.size === byLeaf.size && [...c].every(([x, n]) => byLeaf.get(x) === n); }) ?? null;
  }
  run.counts = run.text !== null ? countsOf(run.text) : byLeaf;
  run.order = [...run.counts.keys()];
  run.n = [...run.counts.values()].reduce((x, y) => x + y, 0);
  run.long = [...(run.text || '')].length > MAX_TEXT || run.order.length > MAX_LETTERS;

  // The codes: the first call after the tree that takes one of its nodes and fills a dict.
  const mine = (id) => has.has(id);
  const codes = root && F.calls.find((c) => {
    if (c.first <= run.done || c.first >= next || (c.up && c.up.fn === c.fn) || Object.values(c.args).some(isBits)) return false;
    c.nodeParam = Object.keys(c.args).find((k) => nodeIn(steps[c.first], k, mine));
    if (!c.nodeParam) return false;
    const fits = (x) => isCodes(x) && Object.keys(x).every((k) => run.counts.has(k));
    const last = steps[Math.min(c.end, steps.length - 1)].locals || {};
    c.dict = [...Object.keys(c.args), ...c.assigns.keys()].find((k) => fits(last[k])) || null;
    if (!c.dict && !fits(c.ret)) return false;
    run.codes = fits(c.ret) ? c.ret : last[c.dict];
    // Without recursion, the node in hand is a variable of the function.
    c.nodeVar = F.calls.some((x) => x.fn === c.fn && inside(x, c)) ? null : [...c.assigns.keys()].find((k) => c.own.some((i) => nodeIn(steps[i], k, mine))) || null;
    return true;
  });
  if (codes) run.stages.codes = codes;
  return run;
}
// The code of a letter: what the program's table says, else what the tree does.
const codeBy = (run, c) => (run.codes ? run.codes[c] : run.codeOf.get(c));

// The steps at which a call's loop starts a turn.
const visitsOf = (F, c) => (c.loop ? c.own.filter((k) => F.steps[k].line === c.loop.line && !F.steps[k].retStep) : []);

// What an encode or decode call works with.
function readerOf(F, kind, c, run, param) {
  const { steps } = F, names = [...c.assigns.keys()], last = steps[c.own[c.own.length - 1]].locals || {};
  Object.assign(c, { kind, input: c.args[param], loop: loopOf(F.s, c, param) });
  c.visits = visitsOf(F, c);
  c.out = names.find((k) => typeof c.ret === 'string' && strOf(last[k]) === c.ret) || F.outs.get(c.fn)
    || names.find((k) => { const x = strOf(last[k]); return x !== null && (kind === 'encode' ? /^[01]*$/.test(x) : [...x].every((y) => run.counts.has(y))); }) || null;
  if (typeof c.ret === 'string' && c.out) F.outs.set(c.fn, c.out);
  c.node = [...names, ...Object.keys(c.args)].find((k) => c.own.some((i) => nodeIn(steps[i], k, (id) => run.has.has(id)))) || null;
  if (kind !== 'decode') return;
  // Where each letter's bits end: as deep as the leaf where it was written, so that a
  // wrong decoder is shown as it is.
  c.cuts = [];
  let was = null;
  for (const i of c.own) {
    const out = [...outAt(F, c, i)], id = walkAt(F, run, c, i), leaf = id && isLeaf(run.final.get(id)) ? id : was;
    while (c.cuts.length < out.length) c.cuts.push((c.cuts.at(-1) || 0) + ((run.paths.get(leaf) || '').length || (run.codeOf.get(out[c.cuts.length]) || '').length));
    was = id;
  }
}

// The node a decode has walked to.
function walkAt(F, run, c, i) {
  const x = c.node ? ownAt(F, c, c.node, i) : null;
  return x && isRef(x.node) && run.has.has(String(x.node.ref)) ? String(x.node.ref) : null;
}

// The encode and decode calls: a run's own, or items by themselves.
function findReaders(F) {
  const any = (id) => F.nodes.has(id), taken = [];
  for (const c of F.calls) {
    if (F.runs.some((r) => r.stages.count === c || r.b.call === c || (r.b.first > c.first && r.b.first <= c.end))) continue;
    if (c.up && c.up.fn === c.fn) continue;   // a call that the function made of itself
    if ([...taken, ...F.runs.map((r) => r.stages.codes).filter(Boolean)].some((x) => x === c || inside(c, x))) continue;
    const st = F.steps[c.first], args = Object.entries(c.args);
    const nodeArg = args.map(([k]) => nodeIn(st, k, any)).find(Boolean) || null, dict = args.map(([, x]) => x).find(isCodes) || null;
    const texts = args.filter(([k, x]) => typeof x === 'string' && !nodeIn(st, k, any)), bits = texts.find(([, x]) => isBits(x));
    const past = F.runs.filter((r) => r.root && r.done < c.first);
    const kind = bits && (nodeArg || dict) && (nodeArg || !isBits(c.ret)) ? 'decode' : texts.length && (isBits(c.ret) || (dict && c.exc)) ? 'encode' : null;
    if (!kind || !past.length) continue;
    const run = past.find((r) => r.has.has(nodeArg)) || [...past].reverse().find((r) => dict && sameMap(r.codes, dict)) || past[past.length - 1];
    readerOf(F, kind, c, run, (kind === 'decode' ? bits : texts[0])[0]);
    taken.push(c);
    const own = !run.stages[kind] && (kind === 'encode' ? run.text === null || run.text === c.input : !run.stages.encode || run.stages.encode.ret === c.input);
    if (own) run.stages[kind] = c;
    else F.items.push({ kind, base: run, call: c, first: c.first, end: c.end });
  }
}

// In a function that a sort calls, to compare: Python empties a list while it sorts it.
const comparing = (st) => { const top = (st.stack || [])[st.stack.length - 1]; return !!top && /^(<lambda>|__[lg][te]__)$/.test(top.fn); };

// The queues at every step of a build: the nodes waiting in each, first to leave first.
function queuesOf(F, run) {
  const { steps, s } = F, { b } = run;
  run.q = [];
  run.lane = new Map();      // node → the queue it was last in
  run.queued = new Map();    // node → the step it joined one
  run.sorting = new Set();   // the steps inside a sort
  let now = s.queues.map(() => null);
  for (let i = b.first; i <= Math.min(b.end, steps.length - 1); i++) {
    const st = steps[i], nodes = (st.mem && st.mem.nodes) || {};
    now = s.queues.map((q, k) => {
      const root = st.mem && st.mem.roots[q.name];
      if (!isRef(root) || !nodes[root.ref]) return now[k];
      let list = nodes[root.ref], heap = s.heap;
      if (list.t === 'inst') {   // a heap class: the list inside it
        list = list.items.filter(Array.isArray).map(([, x]) => isRef(x) && nodes[x.ref]).find((x) => x && x.t === 'list');
        heap = true;
      }
      if (!list || !/^(list|tuple)$/.test(list.t)) return now[k];
      if (!list.items.length && comparing(st)) { run.sorting.add(i); return now[k]; }
      const front = q.idx && Number.isInteger((st.locals || {})[q.idx]) ? st.locals[q.idx] : 0;
      // A node, or a tuple with one in it: (frequency, order, node).
      const entries = list.items.slice(front).flatMap((x, at) => {
        if (!isRef(x)) return [];
        const id = String(x.ref), tuple = nodes[x.ref];
        if (run.has.has(id)) return [{ id, key: [(recAt(F.nodes.get(id), i) || { f: 0 }).f, at] }];
        const y = tuple && /^(list|tuple)$/.test(tuple.t) ? tuple.items.find((z) => isRef(z) && run.has.has(String(z.ref))) : null;
        return y ? [{ id: String(y.ref), key: [...tuple.items.filter((z) => typeof z === 'number'), at] }] : [];
      });
      // A heap's list is not in order: show the order the nodes leave in.
      if (heap) entries.sort((x, y) => { const j = x.key.findIndex((v, n) => v !== y.key[n]); return j < 0 ? 0 : x.key[j] - y.key[j]; });
      const ids = [...new Set(entries.map((x) => x.id))];
      for (const id of ids) { run.lane.set(id, k); if (!run.queued.has(id)) run.queued.set(id, i); }
      return ids;
    });
    run.q.push(now);
  }
}

export function analyse(steps, s) {
  const N = attrNames(steps, s);
  if (!N) return null;
  const F = { steps, s, nodes: nodesOf(steps, s, N), calls: callsOf(steps), runs: [], items: [], outs: new Map(), rows: 0 };
  if (!F.nodes.size) return null;
  for (const c of F.calls) c.assigns = assignsOf(s, c);
  const end = steps.length - 1;
  const builds = s.fn
    ? F.calls.filter((c) => c.fn === s.fn && !(c.up && c.up.fn === c.fn)).map((c) => ({ call: c, first: c.first, end: Math.min(c.end, end), exc: c.exc }))
    : [{ call: null, first: Math.max(0, Math.min(...[...F.nodes.values()].map((n) => n.first)) - 1), end, exc: null }];
  if (!builds.length) return null;
  builds.forEach((b, k) => F.runs.push(runOf(F, b, k ? builds[k - 1].end : -1, builds[k + 1] ? builds[k + 1].first : Infinity)));
  findReaders(F);
  for (const run of F.runs) {
    queuesOf(F, run);
    const own = Object.values(run.stages);
    F.items.push(Object.assign(run, { first: Math.min(...own.map((x) => x.first)), end: Math.max(...own.map((x) => x.end)) }));
  }
  F.items.sort((x, y) => x.first - y.first);
  for (const x of F.items) x.start = Math.max(0, x.first - 1);
  F.first = F.items[0].first;
  F.fit = fitOf(F);
  return F;
}

// The room the largest view of the trace needs: the tree, the table's rows, and the row
// of letters with their codes (Q15).
export const cellW = (len) => Math.max(20, len * 8 + 8);
function fitOf(F) {
  const fit = { W: 120, H: TOP + NODE_H + UNDER, rows: 1, tape: 0 };
  for (const run of F.runs.filter((r) => !r.long)) {
    run.W = 0;   // of this run's largest view: its trees are centred by it
    for (let i = run.b.first; i <= Math.min(run.b.end, F.steps.length - 1); i++) {
      const t = treeAt(F, run, i);
      run.W = Math.max(run.W, t.W);
      fit.W = Math.max(fit.W, t.W);
      fit.H = Math.max(fit.H, t.H);
    }
    fit.rows = Math.max(fit.rows, run.order.length);
    fit.tape = Math.max(fit.tape, [...(run.text || '')].reduce((w, c) => w + cellW((codeBy(run, c) || '').length) + 3, 0));
  }
  return fit;
}

/* ---------- the trees ---------- */

const shown = (c) => ({ ' ': '␣', '\n': '⏎', '\t': '⇥' }[c] ?? c);

// The trees at step i, laid out: the queues side by side, the nodes taken from a queue
// still at its front (Q3). o: cur, the node in hand; mark, its look; faint, for its path;
// so, the text beside it; codes, under the leaves.
function treeAt(F, run, i, o = {}) {
  const recs = new Map(), parent = new Map();
  for (const n of run.members) { const r = recAt(n, i); if (r) recs.set(n.id, r); }
  for (const [id, r] of recs) for (const k of [r.l, r.r]) if (k && recs.has(k)) parent.set(k, id);
  const roots = [...recs.keys()].filter((id) => !parent.has(id)), building = i >= run.b.first && i <= run.b.end;
  const lanes = building ? run.q[i - run.b.first] : null, next = run.merges.find((m) => m.step > i) || null;
  const wasQueued = (id) => run.queued.get(id) <= i;
  let taken = [], fresh = [], groups = [{ name: null, wait: roots, ids: building ? [...roots].sort((x, y) => recs.get(x).f - recs.get(y).f) : roots }];
  if (lanes && lanes.length && roots.some(wasQueued)) {
    const wait = lanes.map((ids) => (ids || []).filter((id) => roots.includes(id)));
    const out = roots.filter((id) => !wait.some((w) => w.includes(id)));
    taken = out.filter(wasQueued);
    fresh = out.filter((id) => !wasQueued(id));
    if (next) taken.sort((x, y) => (x === next.r) - (y === next.r));
    const lane = (id) => run.lane.get(id) ?? 0, freshLane = (id) => (run.leafOf.get(recs.get(id).sym) === id ? 0 : wait.length - 1);
    groups = wait.map((ids, k) => ({ name: F.s.queues[k].name, wait: ids, ids: [...taken.filter((id) => lane(id) === k), ...ids, ...fresh.filter((id) => freshLane(id) === k)] }));
  }

  const list = [], seen = new Set();
  const visit = (id, up) => {
    const r = recs.get(id);
    if (!r || seen.has(id)) return;
    seen.add(id);
    list.push({ id, parent: up, w: Math.max(NODE_W, r.sym !== null && isLeaf(r) ? shown(r.sym).length * 10 + 18 : 0) });
    if (r.l) visit(r.l, id);
    if (r.r) visit(r.r, id);
  };
  groups.forEach((g, k) => {
    if (list.length && g.ids.length) list.push({ id: `gap${k}`, parent: null, w: 22 });
    for (const id of g.ids) visit(id, null);
  });
  const L = layoutTree(list, { gapX: 18, levelH: LEVEL }), top = roots.length > 1 ? TOP : 14;   // one tree: no queues to name

  // The path from the root to the node in hand.
  const path = new Set();
  for (let id = o.cur; id; id = parent.get(id)) path.add(id);
  const merged = run.merges.filter((m) => m.step <= i).length;
  const smallest = groups.every((g) => g.wait.every((id) => recs.get(id).f >= recs.get(g.wait[0]).f));
  const ready = building && smallest && taken.length < 2 && !fresh.length && merged < run.leaves.length - 1 && run.leaves.every((n) => wasQueued(n.id));
  const fronts = ready ? groups.map((g) => g.wait[0]).filter(Boolean) : [];
  const nodes = list.filter((x) => recs.has(x.id)).map((x) => {
    const r = recs.get(x.id), p = L.pos.get(x.id), leaf = run.leafOf.get(r.sym) === x.id, tags = [];
    if (taken.includes(x.id)) tags.push('taken');
    if (fresh.includes(x.id)) tags.push('new');
    if (fronts.includes(x.id)) tags.push('front');
    if (x.id === o.cur) tags.push(o.mark || 'cur');
    else if (path.has(x.id)) tags.push(o.faint ? 'faint' : 'path');
    return {
      id: x.id, x: p.x, y: top + p.y, w: x.w, leaf, f: r.f, sym: leaf ? shown(r.sym) : '', tags,
      note: next && taken.includes(x.id) ? (x.id === next.l ? 'left 0' : x.id === next.r ? 'right 1' : '') : '',
      code: (leaf && o.codes && o.codes[r.sym]) || '', so: x.id === o.cur && o.so ? o.so : '',
    };
  });
  const edges = [...parent].map(([id, up]) => ({ id, up, bit: recs.get(up).l === id ? '0' : '1', tags: path.has(id) ? [o.faint ? 'faint' : 'path'] : [] }));
  // The names of the queues, over their first nodes, clear of each other.
  const at = new Map(nodes.map((x) => [x.id, x])), labels = [];
  let free = 0;
  for (const g of roots.length > 1 ? groups.filter((x) => x.name && x.ids.length) : []) {
    const first = at.get(g.ids[0]), x = Math.max(free, first.x - first.w / 2);
    labels.push({ name: g.name, x });
    free = x + g.name.length * 6.7 + 10;
  }
  return {
    nodes, edges, recs, taken, fresh, ready, groups, labels, one: roots.length === 1,
    W: Math.max(120, L.width, free - 10), H: Math.max(TOP, ...nodes.map((x) => x.y)) + NODE_H + UNDER,
  };
}

/* ---------- where step i is ---------- */

function placeOf(F, i) {
  const item = [...F.items].reverse().find((x) => x.start <= i) || F.items[0];
  if (item.kind !== 'text') return { item, run: item.base, call: item.call, phase: i < item.first ? 'before' : i <= item.end ? item.kind : 'done' };
  const st = item.stages, hit = ['count', 'codes', 'encode', 'decode', 'build'].find((k) => st[k] && i >= st[k].first && i <= st[k].end);
  if (hit) return { item, run: item, phase: hit, call: st[hit] };
  if (i < item.first) return { item, run: item, phase: 'before', call: null };
  if (i > item.end) return { item, run: item, phase: 'done', call: null };
  const own = STAGES.filter((k) => st[k]);
  return { item, run: item, phase: 'between', call: null, past: own.filter((k) => st[k].end < i).pop(), next: own.find((k) => st[k].first > i) };
}

// The letter or bit that a call's loop is at: -1 before the loop, the length after it.
function posAt(F, c, i) {
  if (!c.loop) return -1;
  if (!c.loop.idx) return c.visits.filter((k) => k <= i).length - 1;
  const x = ownAt(F, c, c.loop.idx, i);
  return x && Number.isInteger(x.value) ? x.value : -1;
}
const onLoop = (F, c, i) => c.visits.includes(i);
function outAt(F, c, i) {
  if (i >= c.end && typeof c.ret === 'string') return c.ret;
  const x = c.out ? ownAt(F, c, c.out, i) : null;
  return (x && strOf(x.value)) || '';
}

// The counts so far, and the codes so far.
function countAt(F, c, i) {
  if (i >= c.end && isCounts(c.ret)) return c.ret;
  const x = c.dict ? ownAt(F, c, c.dict, i) : null;
  return x && isCounts(x.value) ? x.value : {};
}
function codesAt(F, run, i) {
  const c = run.stages.codes;
  if (!c) return run.root && i >= run.b.end ? Object.fromEntries(run.codeOf) : {};
  if (i >= c.end) return run.codes;
  const x = i >= c.first && c.dict ? ownAt(F, c, c.dict, i) : null;
  return x && isCodes(x.value) ? x.value : {};
}
const codesKnown = (run, i) => !!run.root && i >= (run.stages.codes || run.b).end;

// Where an encode is: the letter in hand, how many are written, one that has no code.
function encodeAt(F, run, c, i) {
  const text = [...c.input], pos = posAt(F, c, i), out = outAt(F, c, i), has = (k) => codeBy(run, text[k]) !== undefined;
  let done = 0, len = 0;
  while (done < text.length && has(done) && len + codeBy(run, text[done]).length <= out.length) len += codeBy(run, text[done++]).length;
  const bad = pos >= 0 && pos < text.length && !has(pos) && !onLoop(F, c, i) ? pos : -1;
  return { text, pos, done, out, bad, ended: i >= c.end };
}

// Where a decode is: the bits read, the letters written, the node it has walked to.
function decodeAt(F, run, c, i) {
  const bits = c.input, at = Math.min(i, c.end), ended = i >= c.end, out = outAt(F, c, at);
  let sum = 0;
  const chunks = [...out].map((x, k) => { const from = sum; sum = c.cuts[k] ?? sum + (run.codeOf.get(x) || '').length; return bits.slice(from, sum); });
  if (ended && typeof c.ret === 'string') return { bits, pos: bits.length, out, chunks, sum, read: bits.length, id: null, depth: 0, leaf: false, bad: false, wrong: false, ended };
  const pos = posAt(F, c, at), id = walkAt(F, run, c, at), path = run.paths.get(id) || '', depth = path.length, leaf = depth > 0 && isLeaf(run.final.get(id));
  const read = pos < 0 ? 0 : Math.min(bits.length, leaf && sum === pos + 1 ? sum : id ? Math.min(pos + 1, sum + depth) : Math.max(sum, pos));
  const wrong = depth > 0 && read === pos + 1 && path.at(-1) !== bits[pos];   // it went the other way
  return { bits, pos, out, chunks, sum, read, id, depth, leaf, wrong, bad: depth > 0 && !leaf && (pos >= bits.length || (ended && !!c.exc)), ended, loop: onLoop(F, c, at) };
}

// Where the codes function is: its node, and the path the code has for it.
function codesPlace(F, run, i) {
  const st = F.steps[i], c = run.stages.codes, mine = (x) => run.has.has(x);
  const f = [...(st.stack || [])].reverse().find((x) => x.fn === c.fn) || { args: {} };
  const id = nodeIn(st, c.nodeVar || c.nodeParam, mine);
  const own = Object.entries(f.args).find(([k, x]) => k !== c.nodeParam && typeof x === 'string' && /^[01]*$/.test(x));
  return { id, code: own && !c.nodeVar ? own[1] : run.paths.get(id) || '', ret: !!st.retStep };
}

/* ---------- the words ---------- */

const esc = (x) => escapeHtml(String(x));
const q = (c) => `'${esc(shown(c))}'`;
const bold = (x) => `<b>${esc(x)}</b>`;
const warn = (t) => ` <span class="tp-cap-warn">${t}</span>`;
const cut = (t, n) => ([...t].length > n ? `${[...t].slice(0, n - 1).join('')}…` : t);
const brief = (t) => `"${esc(cut(t, 24))}"`;
const cap = (t) => t[0].toUpperCase() + t.slice(1);
const listOf = (xs) => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`);
const nodeName = (r) => (isLeaf(r) && r.sym !== null ? `${q(r.sym)} × ${r.f}` : `the node ${r.f}`);
function lettersUnder(run, id) {
  const r = run.final.get(id);
  return !r ? [] : isLeaf(r) ? [r.sym] : [r.l, r.r].flatMap((k) => (k ? lettersUnder(run, k) : []));
}
const titleOf = (item) => (item.kind !== 'text' ? `${item.kind} ${brief(item.call.input)}` : item.text !== null ? brief(item.text) : `a text of ${plural(item.n, 'letter')}`);
const bitsOf = (run) => run.order.reduce((n, c) => n + run.counts.get(c) * (codeBy(run, c) || '').length, 0);

function countText(F, run, c, i) {
  const n = [...c.text].length, at = posAt(F, c, i), dict = countAt(F, c, i);
  if (!n) return 'Count the letters: the text is empty, so there are none.';
  if (i >= c.end || at >= n) return `Counted: ${plural(run.order.length, 'different letter')} in ${n}. A common letter should get a short code.`;
  if (at < 0) return `${bold('Count the letters')}: how often each one appears in ${brief(c.text)}.`;
  const x = [...c.text][at], seen = [...c.text].slice(0, at + 1).filter((y) => y === x).length;
  const wrote = Object.keys(dict).find((k) => dict[k] !== countAt(F, c, i - 1)[k]), say = wrote === undefined ? '' : `The count of ${q(wrote)} is now ${bold(dict[wrote])}. `;
  return `${say}Letter ${at + 1} of ${n} is ${q(x)}${seen === 1 ? ', for the first time' : ''}.`;
}

// Which node the next pick takes, and why (Q10).
function pickText(T) {
  const r = T.groups.map((g) => g.wait[0]).filter(Boolean).map((id) => T.recs.get(id));
  if (!r.length) return 'take the smallest node left.';
  if (T.groups.length < 2) {
    const second = T.recs.get(T.groups[0].wait[1]);
    return `the smallest node left is ${nodeName(r[0])}, so take it.${second && second.f === r[0].f ? ` (A tie with ${nodeName(second)}: either gives the same total of bits.)` : ''}`;
  }
  if (r.length < 2) return isLeaf(r[0]) ? `no inner node is waiting, so take the front leaf, ${nodeName(r[0])}.` : `no leaf is left, so take the front inner node, ${r[0].f}.`;
  const [a, b] = r;
  if (a.f === b.f) return `a tie, ${nodeName(a)} and ${nodeName(b)}: take ${isLeaf(a) ? 'the leaf' : nodeName(a)}. Either gives the same total of bits.`;
  const [lo, hi] = a.f < b.f ? [a, b] : [b, a];
  return `${lo.f} is smaller than ${hi.f}, so take ${nodeName(lo)}, not ${nodeName(hi)}.`;
}

function buildText(F, run, i, T) {
  const K = run.leaves.length, M = K - 1, st = F.steps[i], top = st.stack[st.stack.length - 1] || {}, init = top.fn === '__init__';
  const made = run.leaves.filter((n) => n.first <= i), past = run.merges.filter((m) => m.step <= i);
  if (!K) return `The text has no letters, so there is nothing to build a tree from.${run.b.exc ? ` It raises ${bold(run.b.exc)}.` : ''}`;
  if (made.length < K) {
    const sym = init ? Object.values(top.args || {}).find((x) => typeof x === 'string' && run.leafOf.has(x)) : undefined;
    if (sym !== undefined) return `Make the leaf ${q(sym)}: it appears ${plural(run.counts.get(sym), 'time')}.`;
    if (made.length) return `The leaf ${nodeName(recAt(made[made.length - 1], i))} is made: ${made.length} of ${K}.`;
    return `${bold('Build the tree')} from the bottom up. First, ${K > 1 ? `a leaf for each of the ${K} letters` : 'a leaf for the only letter'}${K > 1 && F.s.queues.length > 1 ? ', the smallest count first' : ''}.`;
  }
  if (!M) return `The text has only one letter, so there is nothing to merge: the leaf is the ${bold('root')}.`;
  const last = past[past.length - 1];
  if (last && !T.taken.length && (past.length === M || i <= last.step + 2)) {
    const bad = last.ok ? '' : warn(`But ${listOf(last.best)} were the two smallest.`);
    if (past.length === M && i > last.step + 1) return `One node is left: the ${bold('root')}. The sums, ${run.merges.map((m) => m.f).join(' + ')} = ${bold(run.merges.reduce((n, m) => n + m.f, 0))}, are the bits the text will take.${bad}`;
    const under = lettersUnder(run, last.id);
    return `New node ${bold(last.f)} = ${last.kids.join(' + ')}. ${under.length > 4 ? `All ${under.length} letters below it are` : `${listOf(under.map(q))} are`} now one level deeper: one more bit each time, ${last.f} in all.${bad}`;
  }
  const n = `Merge ${past.length + 1} of ${M}`;
  if (T.taken.length > 1) {
    const [a, b] = T.taken.map((id) => T.recs.get(id));
    return `${n}: ${nodeName(a)} goes left (0), ${nodeName(b)} goes right (1). Their parent is ${a.f} + ${b.f} = ${bold(a.f + b.f)}.`;
  }
  if (run.sorting.has(i)) return `${n}. Sort the nodes, the smallest first.`;
  if (T.fresh.some((id) => run.leafOf.get(T.recs.get(id).sym) === id)) return `The last leaf, ${nodeName(T.recs.get(T.fresh[0]))}, is made: ${K} of ${K}.`;
  if (T.fresh.length) return `${n}: make the parent node.`;
  const had = T.taken.map((id) => `${cap(nodeName(T.recs.get(id)))} is taken. `).join('');
  return `${n}, pick ${T.taken.length + 1} of 2. ${had}${T.ready ? cap(pickText(T)) : 'Next, take the two smallest nodes.'}`;
}

function codesText(run, i, p, codes) {
  const c = run.stages.codes, r = run.final.get(p.id);
  if (i >= c.end) return `Every letter has its code. Letters are only at the leaves, so ${bold('no code is the start of another')}.`;
  if (!r) return 'There is no child here, so go back up.';
  if (isLeaf(r)) {
    const code = codes[r.sym], times = run.counts.get(r.sym) || 0;
    if (p.id === run.root) return code === undefined ? 'The root is a leaf, so its path is empty. The letter still needs a bit, or the decoder could not count it.' : `${q(r.sym)} gets the code ${bold(code)}: one bit each time.`;
    if (code === undefined) return `A leaf, ${q(r.sym)}: the path from the root, ${bold(p.code)}, is its code.`;
    return `${q(r.sym)} = ${bold(code)}: it appears ${plural(times, 'time')} and takes ${plural(code.length, 'bit')} each time, so ${plural(times * code.length, 'bit')}.${p.ret ? ' Go back up.' : ''}`;
  }
  const ready = (id) => !!id && lettersUnder(run, id).every((x) => codes[x] !== undefined);
  const so = p.id === run.root ? 'At the root, the code is empty.' : `The path to this node is ${bold(p.code)}.`;
  if (p.ret || (ready(r.l) && ready(r.r))) return `${so} Both sides are done${p.id === run.root ? ': every letter has its code' : ', so go back up'}.`;
  return ready(r.l) ? `${so} The left side is done. Go right: add ${bold(1)}.` : `${so} Go left: add ${bold(0)}.`;
}

function encodeText(F, run, c, e, i) {
  const n = e.text.length, x = e.text[e.pos], code = codeBy(run, x);
  if (e.bad >= 0) return `${q(x)} has no code: it was not in the text the tree was built from.${c.exc ? ` It raises ${bold(c.exc)}.` : ''}`;
  if (e.ended || e.pos >= n) return `All ${plural(n, 'letter')} are encoded: ${bold(plural(e.out.length, 'bit'))}.`;
  if (e.pos < 0) return `${bold('Encode')} ${brief(c.input)}: replace each letter with its code from the table.`;
  if (e.done > e.pos) return `${q(x)} is written as ${bold(code)}.`;
  const prev = e.text[e.pos - 1], wrote = onLoop(F, c, i) && e.pos > 0 && e.done === e.pos ? `${q(prev)} is written as ${bold(codeBy(run, prev))}. ` : '';
  return `${wrote}Letter ${e.pos + 1} of ${n} is ${q(x)}${code !== undefined && !onLoop(F, c, i) ? `: the table says ${bold(code)}` : ''}.`;
}

function decodeText(run, c, d) {
  const n = d.bits.length, r = run.final.get(d.id), root = run.final.get(run.root);
  if (d.bad) return `The bits ran out at an inner node: ${bold(d.bits.slice(d.sum))} is only the start of a code.${c.exc ? ` It raises ${bold(c.exc)}.` : ''}`;
  if (d.ended && typeof c.ret === 'string') return c !== run.stages.decode || run.text === null ? `Decoded: ${brief(c.ret)}.` : c.ret === run.text ? `Decoded: ${brief(c.ret)}, ${bold('the same text')}.` : `Decoded: ${brief(c.ret)}.${warn(`But the text was ${brief(run.text)}.`)}`;
  if (isLeaf(root)) return `The tree is one leaf, so there are no edges to follow: each of the ${plural(n, 'bit')} is one ${q(root.sym)}.`;
  if (d.pos < 0) return `${bold('Decode')} the bits: start at the root, then 0 goes left and 1 goes right.`;
  if (d.pos >= n) return `All ${plural(n, 'bit')} are read and the walk is back at the root, so no code was cut off.`;
  const bit = `Bit ${d.pos + 1} of ${n} is ${bold(d.bits[d.pos])}`, way = d.bits[d.pos] === '0' ? 'left' : 'right';
  if (!d.id) return `${bit}.`;
  if (d.wrong) return `${bit}.${warn(`But the code went ${way === 'left' ? 'right' : 'left'}: 0 is left and 1 is right.`)}`;
  if (d.leaf) return d.sum === d.pos + 1 ? `${q(r.sym)} is written. Go back to the root: the next bit starts a new code.` : `${bit}: go ${way}. This is a leaf, so the letter is ${q(r.sym)}.`;
  if (d.read <= d.pos) return `${bit}${d.depth ? '' : ', the start of a new code'}: go ${way}.`;
  return d.depth ? `${bit}: go ${way}. Not a leaf yet, so read on.` : `Back at the root. So far: ${brief(d.out)}.`;
}

const NEXT = { build: 'build the tree', codes: 'read the codes off the tree', encode: 'encode the text', decode: 'decode the bits' };
function doneText(run) {
  if (!run.root) return run.b.exc ? `The text is rejected: it has no letters to build a tree from (${bold(run.b.exc)}).` : 'No tree was built.';
  const k = run.order.length, all = bitsOf(run), fix = fixedBits(k) * run.n, best = shortest(run.counts.values());
  const why = all !== best ? 'not the shortest code there is.' : all < fix ? `${Math.round((1 - all / fix) * 100)}% shorter, since common letters have short codes.` : k === 1 ? 'the same, since there is only one letter.' : 'no shorter, since no letter is much more common.';
  return `${bold(plural(all, 'bit'))}, against ${fix} with a fixed ${plural(fixedBits(k), 'bit')} a letter: ${why}`;
}

function caption(F, at, i, x) {
  const { item, run, phase, call } = at;
  if (run.long) return `This text is not drawn: it has ${run.order.length > MAX_LETTERS ? `${run.order.length} different letters, and at most ${MAX_LETTERS}` : `${run.n} letters, and at most ${MAX_TEXT}`} fit.`;
  if (phase === 'before') {
    if (item.kind !== 'text') return `Next: ${titleOf(item)} with the ${item.kind === 'encode' ? 'codes' : 'tree'} of ${titleOf(run)}.`;
    return item === F.items[0] ? `${bold('Huffman coding')} gives common letters short codes. The first text: ${titleOf(item)}.` : `The next text: ${titleOf(item)}.`;
  }
  if (phase === 'count') return countText(F, run, call, i);
  if (phase === 'build') return buildText(F, run, i, x.T);
  if (phase === 'codes') return codesText(run, i, x.place, x.codes);
  if (phase === 'encode') return encodeText(F, run, call, x.e, i);
  if (phase === 'decode') return decodeText(run, call, x.d);
  if (phase === 'between') {
    const was = { count: () => `Counted: ${plural(run.order.length, 'different letter')} in ${run.n}.`, build: () => 'The tree is built.', codes: () => `The codes take ${plural(bitsOf(run), 'bit')} in all.`, encode: () => `Encoded: ${plural(String(run.stages.encode.ret || '').length, 'bit')}.` }[at.past];
    return `${was ? `${was()} ` : ''}${at.next ? `Next: ${NEXT[at.next]}.` : ''}`;
  }
  if (item.kind === 'encode') return call.exc ? `${brief(call.input)} is rejected: ${x.e.bad >= 0 ? `${q(x.e.text[x.e.bad])} has no code` : 'it cannot be encoded'}.` : `${brief(call.input)} takes ${plural(String(call.ret).length, 'bit')}.`;
  if (item.kind === 'decode') return call.exc ? `${brief(call.input)} is rejected: it stops in the middle of a code.` : `${brief(call.input)} decodes to ${brief(String(call.ret))}.`;
  return doneText(run);
}

/* ---------- the frame ---------- */

// Judged as the trace goes: ok is null until it can be told (Q5).
function rulesOf(F, run, i) {
  const past = run.merges.filter((m) => m.step <= i), worse = past.find((m) => !m.ok), codes = codesAt(F, run, i), made = !!run.stages.codes && codesKnown(run, i);
  const ent = run.stages.codes ? Object.entries(codes) : [], empty = ent.find(([, x]) => x === '');
  const clash = ent.flatMap(([a, x]) => ent.filter(([b, y]) => a !== b && x && y.startsWith(x)).map(([b, y]) => `${shown(a)} = ${x} is the start of ${shown(b)} = ${y}`))[0];
  const missing = made ? run.order.find((c) => codes[c] === undefined) : undefined, total = bitsOf(run), best = run.order.length ? shortest(run.counts.values()) : 0;
  const d = run.stages.decode, judged = !!d && i >= d.end && run.text !== null, back = judged && d.ret === run.text;
  return [
    { n: 1, ok: worse ? false : past.length ? true : null, text: worse ? `merge ${run.merges.indexOf(worse) + 1} took ${worse.kids.join(' and ')}, but ${worse.best.join(' and ')} were the smallest` : 'merge the two smallest nodes' },
    { n: 2, ok: clash || empty ? false : made ? true : null, text: clash || (empty ? `${shown(empty[0])} has an empty code` : 'no code is the start of another') },
    { n: 3, ok: made ? missing === undefined && total === best : null, text: !made || (missing === undefined && total === best) ? 'the encoded text is as short as can be' : missing !== undefined ? `${shown(missing)} has no code` : `${plural(total, 'bit')}, but ${best} ${total > best ? 'is possible' : 'are needed'}` },
    { n: 4, ok: judged ? back : null, text: !judged || back ? 'decoding gives the text back' : d.exc ? `decoding raised ${d.exc}` : 'decoding gives another text' },
  ];
}

// The strip: a cell per text, and per encode or decode by itself (Q4).
function stripOf(F, now, i) {
  return F.items.map((x) => {
    const bad = x.kind === 'text' ? !x.root || rulesOf(F, x, Infinity).some((r) => r.ok === false) : !!x.call.exc;
    const state = x === now ? 'now' : x.start > i ? 'wait' : bad ? 'bad' : 'taken', open = state === 'now' || state === 'wait';
    const name = x.kind !== 'text' ? x.call.input : x.text, text = name === null ? plural(x.n, 'letter') : `"${cut(name, 17)}"`;
    const sub = x.kind !== 'text' ? `${x.kind}${!open && x.call.exc ? ': rejected' : ''}` : open ? '…' : x.root ? plural(bitsOf(x), 'bit') : 'rejected';
    return { text, sub, state, step: x.first, title: `${x.kind} ${text.replace(/"/g, '')}` };
  });
}

// The stages of the item on show, to jump to (Q4).
function stagesOf(at, i) {
  const { item, run } = at;
  const list = item.kind === 'text' ? STAGES.filter((k) => run.stages[k]).map((k) => [k, run.stages[k]]) : [[item.kind, item.call]];
  return list.map(([name, c]) => ({ name, step: c.first, state: at.phase === name ? 'now' : c.end < i ? 'done' : 'todo' }));
}

// The row on top: each letter with its code under it, then the bits not read yet (Q12, Q13).
function tapeOf(F, at, i, x) {
  const { item, run, phase, call } = at, row = (label, text, f) => ({ label, cells: [...text].map((c, k) => ({ top: shown(c), bits: '', len: 0, state: '', ...f(c, k) })), rest: '', next: false });
  const len = (c) => (codeBy(run, c) || '').length;
  if (phase === 'count') {
    const p = posAt(F, call, i);
    return row('text', call.text, (c, k) => ({ state: k === p && i < call.end ? 'cur' : k < p ? 'done' : 'todo' }));
  }
  if (x.e) return row('text', x.e.text, (c, k) => ({ bits: k < x.e.done ? codeBy(run, c) : '', len: len(c), state: k === x.e.bad ? 'bad' : k === x.e.pos && !x.e.ended ? 'cur' : k < x.e.done ? 'done' : 'todo' }));
  if (x.d) {
    const { d } = x, out = row('bits', d.out, (c, k) => ({ bits: d.chunks[k], len: d.chunks[k].length, state: 'done' }));
    if (d.read > d.sum) out.cells.push({ top: d.leaf ? shown(run.final.get(d.id).sym) : d.bad ? '?' : '…', bits: d.bits.slice(d.sum, d.read), len: d.read - d.sum, state: d.bad ? 'bad' : 'cur' });
    return { ...out, rest: d.bits.slice(Math.max(d.read, d.sum)), next: !d.ended && d.pos >= 0 && d.read === d.pos };
  }
  if (item.kind === 'encode') return row('text', call.input, () => ({ state: 'todo' }));
  if (item.kind === 'decode') return { ...row('bits', '', () => ({})), rest: call.input };
  if (run.text === null) return null;
  const coded = phase === 'done' || (phase === 'between' && at.past === 'encode');
  return row('text', run.text, (c) => (coded ? { bits: codeBy(run, c) || '', len: len(c), state: 'done' } : {}));
}

// The table: letter, count, code, the bits it takes (Q6, Q9).
function tableOf(F, at, i, x) {
  const { run, phase, call } = at, dict = phase === 'count' ? countAt(F, call, i) : null;
  if (phase === 'before' && at.item.kind === 'text') return { rows: [], n: 0, total: null };
  const was = phase === 'count' && i > call.first ? countAt(F, call, i - 1) : dict, codesWas = phase === 'codes' ? codesAt(F, run, i - 1) : x.codes;
  const cur = x.e && x.e.pos >= 0 && !x.e.ended ? x.e.text[x.e.pos] : x.d && x.d.leaf ? run.final.get(x.d.id).sym : null;
  const rows = run.order.filter((c) => !dict || dict[c] !== undefined).map((c) => {
    const n = dict ? dict[c] : run.counts.get(c), code = x.codes[c] ?? null;
    const tag = (dict && was[c] !== n) || (code !== null && codesWas[c] === undefined) ? 'write' : c === cur ? 'read' : '';
    return { c: shown(c), n, code, bits: code === null ? null : n * code.length, tag };
  });
  if (x.e && x.e.bad >= 0) rows.push({ c: shown(x.e.text[x.e.bad]), n: null, code: null, bits: null, tag: 'ghost' });
  return { rows, n: rows.reduce((t, r) => t + (r.n || 0), 0), total: codesKnown(run, i) ? bitsOf(run) : null };
}

export function frameAt(F, i) {
  const at = placeOf(F, i), { item, run, phase, call } = at, x = { codes: codesAt(F, run, i) };
  const past = run.merges.filter((m) => m.step <= i), known = codesKnown(run, i);
  const base = {
    phase, title: titleOf(item), of: item.kind === 'text' ? null : titleOf(run), known: run.text !== null, n: run.n, k: run.order.length, merged: past.length, merges: Math.max(0, run.leaves.length - 1), bits: known ? bitsOf(run) : null,
    strip: { label: 'texts', cells: stripOf(F, item, i) }, stages: stagesOf(at, i), rules: rulesOf(F, run, item.kind === 'text' ? i : Infinity), banner: bannerOf(F, i), fit: F.fit,
    tree: null, tape: null, table: null, ledger: null, bars: null, empty: '', e: null, d: null,
  };
  if (run.long) return { ...base, caption: caption(F, at, i, x) };
  const o = { codes: x.codes }, kind = item.kind !== 'text' && phase === 'done' ? item.kind : phase;
  if (phase === 'codes') {
    x.place = codesPlace(F, run, i);
    if (i < call.end) Object.assign(o, { cur: x.place.id, so: x.place.code });
  }
  if (kind === 'encode') {
    x.e = encodeAt(F, run, call, i);
    const leaf = x.e.ended ? null : run.leafOf.get(x.e.text[x.e.pos]);
    if (leaf) Object.assign(o, { cur: leaf, mark: 'faint', faint: true });
  }
  if (kind === 'decode') {
    x.d = decodeAt(F, run, call, i);
    if (x.d.id) Object.assign(o, { cur: x.d.id, mark: x.d.bad ? 'bad' : x.d.leaf ? 'found' : 'cur' });
  }
  x.T = treeAt(F, run, i, o);
  const ascii = run.order.every((c) => c.charCodeAt(0) < 128), bar = (name, bits, title) => ({ name, bits, title, per: bits / run.n });
  return {
    ...base, caption: caption(F, at, i, x), tape: tapeOf(F, at, i, x), table: tableOf(F, at, i, x), e: x.e || null, d: x.d || null,
    tree: x.T.nodes.length ? { nodes: x.T.nodes, edges: x.T.edges, labels: x.T.labels, dx: Math.max(0, (F.fit.W - (x.T.one ? x.T.W : run.W)) / 2) } : null,
    empty: !run.leaves.length && phase !== 'before' && phase !== 'count' ? 'no letters, so no tree' : '',
    ledger: past.length && item.kind === 'text' ? { sums: past.map((m) => m.f), all: past.length === base.merges, now: phase === 'build' && i <= past[past.length - 1].step + 2 } : null,
    bars: known && run.n && item.kind === 'text' ? [
      bar('Huffman', bitsOf(run), 'the codes of the tree'),
      bar('fixed', fixedBits(run.order.length) * run.n, `the same length for every letter: ${plural(fixedBits(run.order.length), 'bit')} are enough for ${plural(run.order.length, 'letter')}`),
      ...(ascii ? [bar('ASCII', 8 * run.n, 'a byte for every letter, as in a plain text file')] : []),
    ] : null,
  };
}

// The banner of a trace that ends inside a call: what it raised.
function bannerOf(F, i) {
  if (i < F.steps.length - 1) return null;
  const ids = new Set((F.steps[i].stack || []).map((f) => f.id)), c = F.calls.find((y) => ids.has(y.id) && y.exc);
  return c ? `${c.fn}() raised ${c.exc}.` : null;
}
