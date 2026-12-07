// Prim sim (2026-12-07 Prim design): runs runner.py on the default code with
// CPython, replays the trace through the pure facts module, and checks the
// moments the animation must show — one line per undirected edge, the tree
// and the edges leaving it, every edge outcome (discover, lighter, not
// lighter, tie, already in the tree, closes a cycle, self-loop), where Dijkstra
// would choose differently, the total checked with Kruskal, the bridge, the
// path that is not the cheapest, the missing source. Variants (Dijkstra's sum,
// a first-in-first-out queue, an update that forgets to rise, no visited
// check) must break the rules they break.
//   node tests/prim.sim.mjs          → assertions
//   node tests/prim.sim.mjs --dump   → one caption per step
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import { DSA_DEFAULT_CODE } from '../src/defaultCode.js';
import { analyse, frameAt, graphFound, twinsOf } from '../src/panels/graphs/primFacts.js';

const root = fileURLToPath(new URL('..', import.meta.url));
const py = `
import sys, json
g = {}
exec(open("runner.py", encoding="utf-8").read(), g)
sys.stdout.write(g["__viz_run"](sys.stdin.read()))
`;
const run = (code) => JSON.parse(execFileSync(process.env.PYTHON || 'python', ['-c', py], { cwd: root, input: code, maxBuffer: 1 << 28 }).toString());
const strip = (html) => String(html || '').replace(/<[^>]+>/g, '').replace(/&gt;/g, '>').replace(/&lt;/g, '<').replace(/&amp;/g, '&').replace(/&#39;/g, "'").replace(/&quot;/g, '"');

const code = DSA_DEFAULT_CODE['graph.prim'].replace(/\r\n/g, '\n');
const trace = run(code);
assert.equal(trace.error, null, 'default code runs cleanly');
const F = analyse(trace.steps);
const frames = trace.steps.map((_, i) => frameAt(F, i));
const caps = frames.map((f) => (f ? strip(f.caption) : ''));

if (process.argv.includes('--dump')) {
  caps.forEach((c, i) => { if (c !== caps[i - 1]) console.log(String(i).padStart(4), `L${trace.steps[i].line}`, c); });
  process.exit(0);
}

let checks = 0;
const ok = (cond, msg) => { assert.ok(cond, msg); checks++; };
const eq = (a, b, msg) => { assert.deepEqual(a, b, msg); checks++; };
const at = (re, from = 0) => { const i = caps.findIndex((c, k) => k >= from && re.test(c)); assert.ok(i >= 0, `caption ${re}`); checks++; return i; };
const m = frames[frames.length - 1].model;
const twin = twinsOf(m);
const oid = (k) => m.verts.find((v) => v.key === k).oid;
// The drawn half of the edge between a and z.
const eid = (name) => { const [a, z] = name; const id = m.byOid.get(oid(a)).edges.find((e) => e.to === oid(z)).id; return twin.get(id) || id; };
const keys = (f, st) => f.model.verts.filter((v) => f.states.get(v.oid) === st).map((v) => v.key).join('');
const marked = (f, mark) => { const names = []; for (const v of f.model.verts) for (const e of v.edges) if (f.edgeMarks.get(e.id) === mark) names.push([v.key, f.model.byOid.get(e.to).key].sort().join('')); return names.sort(); };

// Detection, undirected edges, layout (Q2, Q3).
ok(graphFound(F), 'graph found');
eq(F.calls.filter((c) => c.kind === 'run').map((c) => [c.arg, !!c.exc]), [['A', false], ['H', false], ['Z', true]], 'three runs, the last fails');
eq(F.calls.filter((c) => c.kind === 'path').map((c) => c.arg), ['D', 'G'], 'two path walks');
eq(twin.size, 12, 'twelve edges are listed twice and drawn once; the self-loop once');
ok([...twin.values()].every((id) => !twin.has(id)), 'a drawn half is never itself a second half');
eq(m.verts.map((v) => v.key + F.layout.pos.get(v.oid).col).join(' '), 'A0 B1 C2 D1 E2 F1 G2 H3', 'columns by edges from A');
eq(new Set([...F.layout.pos.values()].map((p) => `${p.col},${p.row}`)).size, 8, 'one place per vertex');
ok(!F.layout.hasRest, 'the bridge added later connects G and H');

// Building.
at(/^add edge A–B \(weight 2\), usable in both directions\.$/);
at(/^add edge D–D \(weight 1\): a self-loop, never part of a tree\.$/);
at(/^add edge G–H \(weight −2\): a negative weight is fine here/);

// Serves: the lightest edge leaving the tree (Q4, Q8).
at(/^Prim from A: start clean/);
at(/^A is the first vertex of the tree\. Check its 3 edges: A–B \(2\), A–D \(6\), A–F \(9\)\.$/);
const joinC = at(/^C joins the tree by B–C \(3\), the lightest of the 5 edges leaving it\. Check its 2 edges/);
eq(keys(frames[joinC], 'served') + '|' + keys(frames[joinC], 'current') + '|' + keys(frames[joinC], 'queued') + '|' + keys(frames[joinC], 'plain'), 'AB|C|DEF|GH', 'tree, joining, next to it, undiscovered');
eq(marked(frames[joinC], 'tree'), ['AB', 'BC'], 'tree edges');
eq(marked(frames[joinC], 'cand'), ['AD', 'AF', 'BE'], 'best edge out to each waiting vertex');
eq(marked(frames[joinC], 'cand2'), ['BD', 'CE'], 'heavier, or not checked yet');
eq(new Set(frames[joinC].halos[0].oids), new Set(['A', 'B', 'C'].map(oid)), 'glow on the tree');
at(/^D joins the tree by E–D \(1\), .*keys can go down: it is lighter than the 5 before it/);

// Every edge outcome (Q8).
at(/^A–B \(2\): the first edge from the tree to B → weight 2, previous = A, append it to the queue\.$/);
const imp = at(/^C–E \(5\): 5 < 7, a lighter edge to E → previous = C, .*B–E is not needed any more\. \(Dijkstra counts the whole way from A: 9 by B–E, 10 by C–E, so it would keep B–E\)$/);
at(/^B–D \(8\): 8 > 6, not lighter: D keeps A–D\.$/);
at(/^D–F \(5\): not lighter than 5, a tie: F keeps E–F\. Either edge would give the same total\.$/);
at(/^B–A \(2\): the edge B joined by, already in the tree\.$/);
const cyc = at(/^E–B \(7\): both ends are in the tree, so it would close a cycle, skip\.$/);
at(/^D–D \(1\): a self-loop joins D to itself/);
eq([frames[imp].edgeMarks.get(eid('CE')), frames[cyc].edgeMarks.get(eid('BE'))], ['check', 'skip'], 'edge being checked: taken / skipped');
const set = frames.findIndex((f, k) => k > imp && f.badges.get(oid('E'))?.from === 7);
eq(frames[set].badges.get(oid('E')), { d: 5, from: 7 }, 'badge reads 7→5');
ok(frames.slice(set).some((f) => marked(f, 'gone').includes('BE')), 'the edge that would close a cycle fades');

// The queue: every item with its edge (Q6); the heap moves come from pqRun.
eq(frames[imp].heap.items.map((x) => `${x.key} ${x.d} ${x.via}`), ['D 6 A–D', 'E 7 B–E', 'F 9 A–F'], 'queue names each edge');
at(/^update\(E, 5\): lower its key in slot \d, 7 → 5/);
at(/^sink: /); at(/^rise: /);

// End of a run (Q7, Q10).
const done = at(/^queue empty → Prim from A is done: 6 vertices joined by 5 edges, total weight 16\. No spanning tree of the whole graph: 8 vertices need 7 edges, but G, H cannot be reached from A\. D–F could replace E–F \(both 5\)/);
const D = frames[done];
eq(D.tree, { items: [['A–B', 2], ['B–C', 3], ['C–E', 5], ['E–D', 1], ['E–F', 5]].map(([name, w]) => ({ name, w })), total: 16, need: 7, past: false }, 'tree strip');
eq(marked(D, 'tree'), ['AB', 'BC', 'CE', 'DE', 'EF'], 'tree drawn');
eq(marked(D, 'gone'), ['AD', 'AF', 'BD', 'BE', 'DD', 'DF'], 'every other edge of that part would close a cycle');
eq(D.counters, { joined: 6, n: 8, checked: 21, improves: 3, swaps: D.counters.swaps, qNow: 0, qPeak: 4 }, 'counters');

// Path inside the tree (Q11).
const path = at(/^the way to D inside the tree: A – B – C – E – D, cost 2 \+ 3 \+ 5 \+ 1 = 11\. The cheapest route, A – D, costs only 6: .*whole tree light, not each path/);
eq([marked(frames[path], 'route'), marked(frames[path], 'short')], [['AB', 'BC', 'CE', 'DE'], ['AD']], 'tree path white, cheapest route faint');
at(/^G is not in the tree of the last run, so there is no path: path_to returns None\.$/);

// The bridge, the second run, the missing source (Q1).
at(/^add edge F–G \(weight 10\): a bridge, the only edge between two parts, so every spanning tree must use it\.$/);
const again = at(/^new run: Prim from H: forget the last tree/);
at(/^F joins the tree by G–F \(10\), the only edge leaving it: a bridge must be used, however heavy\./, again);
const end = at(/^queue empty → Prim from H is done: 8 vertices joined by 7 edges, total weight 24 — a minimum spanning tree \(Kruskal's method finds the same total\)\. D–F could replace F–E/, again);
eq([frames[end].tree.items.length, frames[end].tree.need, frames[end].tree.total], [7, 7, 24], 'a spanning tree');
eq(frames[frames.length - 1].banner, 'Z is not in g.vertices (keys: A–H)', 'missing-source banner');
eq(marked(frames[frames.length - 1], 'tree').length, 7, 'the last tree stays after the error');

// Rules green throughout; click targets (Q9, Q12).
ok(frames.every((f) => !f || !f.rules || f.rules.every((r) => r.ok)), 'all rules green on every step of the default code');
eq(D.rules.map((r) => r.n), [1, 2, 3, 4], 'four rules');
ok(D.jumps.disc.get(oid('E')) < D.jumps.serve.get(oid('E')), 'click a vertex: discovered, then joined');
ok(D.jumps.relax.size > 0, 'click an edge: first checked');

// Bug variants (Q9).
const variant = (edits) => {
  let c = code;
  for (const [a, z] of edits) { assert.ok(c.includes(a), `variant edit: ${a}`); c = c.replace(a, z); }
  const t = run(c);
  assert.equal(t.error, null, 'variant runs');
  const V = analyse(t.steps);
  const fr = t.steps.map((_, i) => frameAt(V, i));
  return { fr, bad: (n) => fr.map((f) => f?.rules?.find((r) => r.n === n && !r.ok)?.text).find(Boolean) };
};
{
  const { fr, bad } = variant([
    ['v.distance = edge.w     #', 'v.distance = u.distance + edge.w     #'],
    ['if edge.w < v.distance:', 'if u.distance + edge.w < v.distance:'],
    ['                        v.distance = edge.w\n', '                        v.distance = u.distance + edge.w\n'],
  ]);
  ok(/^lightest edge out — C came by key 5, but B–C weighs 3$/.test(bad(1)), `Dijkstra's sum: rule 1 red (${bad(1)})`);
  ok(/^distance = best edge — C has 5, but B–C weighs 3$/.test(bad(3)), `Dijkstra's sum: rule 3 red (${bad(3)})`);
  ok(fr.some((f) => f && /total weight 21 — but Kruskal's method finds 16, so this tree is not minimal/.test(strip(f.caption))), "Dijkstra's sum: not minimal");
}
{
  const { fr, bad } = variant([
    ['        self.rise(len(self.array) - 1)\n', '        pass\n'],
    ['        self.swap(0, len(self.array) - 1)   # the minimum goes to the end ...\n        key, data = self.array.pop()        # ... and leaves from there\n        del self.index[data]\n        if len(self.array) > 0:\n            self.sink(0)                    # the item moved to the top sinks back down\n',
      '        key, data = self.array.pop(0)\n        del self.index[data]\n        for k in range(len(self.array)):\n            self.index[self.array[k][1]] = k\n'],
    ['        self.rise(k)\n', '        pass\n'],
  ]);
  ok(/^lightest edge out — D came by key 6, but B–C weighs 3$/.test(bad(1)), `FIFO queue: rule 1 red (${bad(1)})`);
  ok(/^heap order — /.test(bad(4)), 'FIFO queue: rule 4 red');
  ok(fr.some((f) => f && /the wrong choice/.test(f.caption)), 'FIFO queue: the caption says so');
}
ok(/^heap order — /.test(variant([['        self.rise(k)\n', '        pass\n']]).bad(4)), 'update without rise: rule 4 red');
{
  const { bad } = variant([
    ['                elif not v.visited:\n', '                else:\n'],
    ['                        discovered.update(v, v.distance)\n', '                        if v in discovered.index:\n                            discovered.update(v, v.distance)\n'],
    ['        while vertex is not None:\n', '        while vertex is not None and len(path) < 9:\n'],   // previous links form a loop now
  ]);
  ok(/^tree edges stay — E was joined to C, now to D$/.test(bad(2)), `no visited check: rule 2 red (${bad(2)})`);
}

console.log(`ok — ${checks} checks`);
