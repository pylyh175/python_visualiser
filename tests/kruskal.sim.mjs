// Kruskal sim (2026-12-07 Kruskal design): runs runner.py on the default code
// with CPython, replays the trace through the pure facts module, and checks
// the moments the animation must show — the sort, every find and union step
// (a climb, path compression, all three rank cases), an edge taken between
// vertices and trees, the cycle a skipped edge would close, ties, the forest
// when the edges run out, the edge never needed, the refused edge. Variants
// (no sort, no cycle check, the check turned round, union on the vertices)
// must break the rules they break; other ways to write it must not.
//   node tests/kruskal.sim.mjs          → assertions
//   node tests/kruskal.sim.mjs --dump   → one caption per step
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import { DSA_DEFAULT_CODE } from '../src/defaultCode.js';
import { analyse, frameAt, graphFound } from '../src/panels/graphs/kruskalFacts.js';

const root = fileURLToPath(new URL('..', import.meta.url));
const py = `
import sys, json
g = {}
exec(open("runner.py", encoding="utf-8").read(), g)
sys.stdout.write(g["__viz_run"](sys.stdin.read()))
`;
const run = (code) => JSON.parse(execFileSync(process.env.PYTHON || 'python', ['-c', py], { cwd: root, input: code, maxBuffer: 1 << 28 }).toString());
const strip = (html) => String(html || '').replace(/<[^>]+>/g, '').replace(/&gt;/g, '>').replace(/&lt;/g, '<').replace(/&amp;/g, '&').replace(/&#39;/g, "'").replace(/&quot;/g, '"');

const code = DSA_DEFAULT_CODE['graph.kruskal'].replace(/\r\n/g, '\n');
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
const eid = (name) => m.edges.find((e) => [e.u, e.v].join('') === `v${name[0]}v${name[1]}`).id;
const marked = (f, mark) => f.model.edges.filter((e) => f.edgeMarks.get(e.id) === mark).map((e) => [e.u[1], e.v[1]].sort().join('')).sort();
const cells = (f) => f.strip.items.map((x) => x.name + { wait: '', now: '▲', taken: '✓', skip: '✗', rest: '-' }[x.state]).join(' ');
const trees = (f) => f.halos.map((h) => h.oids.map((o) => o[1]).join('')).sort();
const colorOf = (f, k) => (f.vclass.get(`v${k}`) || '').match(/kr-c\d/)?.[0];
const links = (f) => f.uf.nodes.map((n) => n.key + n.parent[1]).join(' ');

// Detection, drawing, layout as in Prim (Q2, Q12).
ok(graphFound(F), 'graph found');
eq(F.uf, { cls: 'UnionFind', parentAttr: 'parent', rankAttr: 'rank' }, 'union-find found');
eq(F.calls.filter((c) => c.kind === 'run').length, 2, 'two runs');
eq([m.verts.length, m.edges.length, m.twin.size], [8, 14, 13], 'every edge once, its second half not drawn');
eq(m.verts.map((v) => `${v.key}${F.layout.pos.get(v.oid).col}${F.layout.pos.get(v.oid).row}`).join(' '), 'A01 B10 C20 D11 E21 F12 G22 H32', 'placed as in Prim');

// Building and the sort (Q1, Q5).
at(/^add edge A–B \(weight 2\) to the list\.$/);
at(/^add edge D–D \(weight 1\): a self-loop, never part of a tree\.$/);
at(/^add edge G–H \(weight −2\): a negative weight is fine here/);
const r0 = at(/^Kruskal starts by sorting the 12 edges by weight/);
eq(cells(frames[r0]), 'A–B A–D A–F B–C B–D B–E C–E F–E E–D D–F D–D G–H', 'before the sort: as added');
ok(!frames[r0].strip.sorted, 'not sorted yet');
at(/^sorting: read the weight of A–D \(6\)\.$/);
const sorted = at(/^sorted: lightest edge first\. Edges of equal weight stay in the order they were added\.$/);
eq(cells(frames[sorted]), 'G–H E–D D–D A–B B–C C–E F–E D–F A–D B–E B–D A–F', 'sorted, ties in the order added');
at(/^make the union-find: every vertex starts as its own tree, so it is its own parent, with rank 0\.$/);
at(/^8 vertices, 8 trees\./);

// The first edge: check, take, join (Q3, Q4, Q8).
const pick = at(/^next lightest edge: G–H \(−2\)\. Are G and H in the same tree already\?/);
eq([marked(frames[pick], 'check'), trees(frames[pick])], [['GH'], []], 'being checked, no trees yet');
at(/^find\(G\): G is its own parent, so it is a root\.$/);
at(/^G–H \(−2\): G has root G\. Now find the root of H\.$/);
const diff = at(/^G–H \(−2\): G has root G, H has root H\. Different trees, so take it\.$/);
eq(['vG', 'vH'].map((o) => frames[diff].badges.get(o).txt), ['root G', 'root H'], 'roots shown on the ends');
ok(/kr-end/.test(frames[diff].vclass.get('vG')), 'its ends are ringed');
at(/^union\(G, H\): rank 0 = rank 0, equally tall, so either may go on top\. H goes under G/);
const linked = at(/^union\(G, H\): H's parent is now G, so G is the root of both trees\.$/);
eq([frames[linked].uf.moved.key, frames[linked].uf.moved.to, links(frames[linked])], ['vH', 'vG', 'AA BB CC DD EE FF GG HG'], 'the new link lit');
at(/^union\(G, H\): .* Its rank goes 0 → 1\.$/);
const took = at(/^G–H \(−2\) taken: G and H become one tree\. 7 trees left\.$/);
eq([trees(frames[took]), marked(frames[took], 'tree')], [['GH'], ['GH']], 'one tree, its edge green');

// Many trees, one colour each; joined, one colour stays.
const three = at(/^C–E \(5\): C has root A, E has root E\. Different trees, so take it\.$/);
eq(trees(frames[three]), ['ABC', 'DE', 'GH'], 'three trees');
eq(new Set(['A', 'D', 'G'].map((k) => colorOf(frames[three], k))).size, 3, 'three colours');
ok(colorOf(frames[three], 'F') === undefined, 'F is still alone');
const merged = at(/^C–E \(5\) taken: A B C and D E become one tree\. 3 trees left\.$/);
eq(new Set(['A', 'B', 'C', 'D', 'E'].map((k) => colorOf(frames[merged], k))), new Set([colorOf(frames[three], 'A')]), 'the colour of the root that stays on top');
eq(frames[merged].total, { ws: ['−2', '1', '2', '3', '5'], sum: '9', n: 5, need: 7, trees: 3, past: false }, 'running total');

// All three rank cases; a climb; path compression (Q6).
at(/^union\(A, C\): C has rank 0 < 1 of A, so the shorter tree C goes under A and the tree gets no taller\.$/);
at(/^union\(F, A\): F has rank 0 < 2 of A, so the shorter tree F goes under A/);
at(/^union\(A, E\): rank 1 = rank 1, equally tall/);
const up = at(/^find\(D\): D's parent is E, so climb to E\.$/, merged);
at(/^find\(E\): E's parent is A, so climb to A\.$/, up);
eq([...frames[at(/^find\(A\): A is its own parent/, up)].uf.lit], ['vD', 'vE', 'vA'], 'the whole climb lit');
at(/^find\(E\): E already points straight at the root A, so no link changes\.$/, up);
const comp = at(/^path compression: D's link moves from E straight to A, so the next find\(D\) is one step\.$/);
eq([frames[comp - 1].uf.nodes.find((n) => n.key === 'D').parent, frames[comp].uf.nodes.find((n) => n.key === 'D').parent], ['vE', 'vA'], 'D moves from E to A');
ok(frames[comp].uf.nodes.find((n) => n.key === 'D').pNew, 'its table cell lit');

// Skipped edges: the cycle, the self-loop, ties (Q4, Q8).
at(/^next lightest edge: F–E \(5\)\..*\(a tie with C–E: the one added first came first\)$/);
const cyc = at(/^D–F \(5\): D and F both have root A\. It would close the cycle D–E–F–D, so skip it\. No edge on that cycle is heavier, so nothing is lost\.$/);
eq([marked(frames[cyc], 'back'), marked(frames[cyc], 'check')], [['DE', 'EF'], ['DF']], 'the cycle red, the edge amber');
const long = at(/^A–D \(6\): A and D both have root A\. It would close the cycle A–B–C–E–D–A/);
eq(marked(frames[long], 'gone'), ['DD', 'DF'], 'skipped edges fade');
at(/^D–D \(1\): a self-loop joins D to itself\. Same root, so skip it\.$/);

// End of the first run: a forest (Q7, Q10).
const forest = at(/^Kruskal is done: 6 edges taken, total weight 14\. The edges ran out with 2 trees left \(A B C D E F \| G H\): a minimum spanning forest, .*D–F could replace F–E \(both 5\), so it is not the only one\. Sorting is the slow part → O\(E log E\)\.$/);
eq(cells(frames[forest]), 'G–H✓ E–D✓ D–D✗ A–B✓ B–C✓ C–E✓ F–E✓ D–F✗ A–D✗ B–E✗ B–D✗ A–F✗', 'every edge marked');
eq(frames[forest].counters, { checked: 12, edges: 12, taken: 6, skipped: 6, climbs: 14, compressed: 1 }, 'counters');

// The second run: one tree, stops early (Q1, Q10).
at(/^add edge F–G \(weight 10\): it connects two trees that the last run could not join\.$/);
const full = at(/^7 edges already join all 8 vertices into one tree, so C–H \(12\) and anything heavier is not needed\.$/);
const end = at(/^Kruskal is done: 7 edges taken, total weight 24\. One tree joins all 8 vertices: a minimum spanning tree, so the last edge was never needed\. Prim's method finds the same total\./, full);
eq([marked(frames[end], 'rest'), trees(frames[end]), frames[end].total.trees], [['CH'], ['ABCDEFGH'], 1], 'C–H never needed, one tree');
eq([frames[end].counters.checked, frames[end].counters.edges], [13, 14], 'C–H does not count as checked');
eq(frames[frames.length - 1].banner, 'Z is not in g.vertices (keys: A–H)', 'refused-edge banner');
at(/^add_edge\(A, Z, 4\): Z is not in g\.vertices → ValueError\. The edge is not added\.$/);

// Rules green throughout; click targets (Q9, Q11).
ok(frames.every((f) => !f || !f.rules || f.rules.every((r) => r.ok)), 'all rules green on every step of the default code');
eq(frames[forest].rules.map((r) => r.n), [1, 2, 3], 'three rules');
eq([frames[pick].jumps.edge.get(eid('CE')) < three, frames[pick].jumps.vertex.get('vC') < three], [true, true], 'an early step can jump ahead');
eq(frames[forest].jumps.edge.size, 12, 'every edge has a target');

// Bug variants (Q9), and other ways to write it.
const variant = (edits) => {
  let c = code;
  for (const [a, z] of edits) { assert.ok(c.includes(a), `variant edit: ${a}`); c = c.replace(a, z); }
  const t = run(c);
  assert.equal(t.error, null, 'variant runs');
  const V = analyse(t.steps);
  const fr = t.steps.map((_, i) => frameAt(V, i));
  const cp = fr.map((f) => (f ? strip(f.caption) : ''));
  return { fr, bad: (n) => fr.map((f) => f?.rules?.find((r) => r.n === n && !r.ok)?.text).find(Boolean), says: (re) => cp.some((x) => re.test(x)) };
};
const SORT = 'sorted(self.edges, key=lambda edge: edge.w)';
{
  const { bad, says } = variant([[SORT, 'list(self.edges)']]);
  eq(bad(1), 'lightest edge first — B–C (3) came after A–F (9)', 'no sort: rule 1 red');
  ok(says(/Prim's method finds 14, so this is not minimal/), 'no sort: not minimal');
  ok(!bad(2) && !bad(3), 'no sort: the other rules hold');
}
{
  const { bad, says } = variant([['            if root_u != root_v:', '            if True:']]);
  eq(bad(2), 'taken = joins two trees — D–D was taken, but D and D were connected already', 'no cycle check: rule 2 red');
  ok(says(/it has a cycle and is not a tree/) && says(/is taken although it closes a cycle/), 'no cycle check: said so');
}
eq(variant([['            if root_u != root_v:', '            if root_u == root_v:']]).bad(2), 'taken = joins two trees — G–H was skipped, but G and H were not connected', 'check turned round: rule 2 red');
{
  const { bad, says } = variant([['forest.union(root_u, root_v)', 'forest.union(edge.u, edge.v)']]);
  ok(/^same root = connected — .* are connected, but have roots /.test(bad(3)), `union on the vertices: rule 3 red (${bad(3)})`);
  ok(says(/is not a root/), 'union on the vertices: said so');
}
{
  // A while-loop find, no compression, no rank, sorting in place, Edge objects in the result.
  const { fr, bad, says } = variant([
    ['        if self.parent[key] != key:\n            # Path compression: link key straight to the root on the way back,\n            # so the next find is one step.\n            self.parent[key] = self.find(self.parent[key])\n        return self.parent[key]\n', '        while self.parent[key] != key:\n            key = self.parent[key]\n        return key\n'],
    ['        if self.rank[root_u] < self.rank[root_v]:\n            self.parent[root_u] = root_v\n        elif self.rank[root_u] > self.rank[root_v]:\n            self.parent[root_v] = root_u\n        else:\n            self.parent[root_v] = root_u   # equally tall: either may go on top ...\n            self.rank[root_u] += 1         # ... and only then the tree gets taller\n', '        self.parent[root_v] = root_u\n'],
    ['        self.rank = {}     # root -> its tree has at most this many levels below it\n', ''],
    ['            self.rank[key] = 0\n', ''],
    [`        edges = ${SORT}`, '        self.edges.sort(key=lambda edge: edge.w)\n        edges = self.edges'],
    ['tree.append((edge.u, edge.v, edge.w))', 'tree.append(edge)'],
    ['sum(w for u, v, w in tree))\n    print("trees left:", len(g.vertices) - len(tree))   #', 'len(tree))\n    print("trees left:", len(g.vertices) - len(tree))   #'],
    ['sum(w for u, v, w in tree))   # 24', 'len(tree))   # 24'],
  ]);
  ok(![1, 2, 3].some(bad), 'written differently: rules green');
  ok(says(/Kruskal is done: 7 edges taken, total weight 24\./), 'written differently: same total');
  ok(says(/^union\(G, H\): put the root H under the root G\.$/), 'no rank: the caption does without');
  eq(fr[fr.length - 1].counters.compressed, 0, 'no path compression counted');
}

console.log(`ok — ${checks} checks`);
