// Floyd-Warshall sim (2026-12-07 Floyd-Warshall design): runs runner.py on the
// default code with CPython, replays the trace through the pure facts module,
// and checks the moments the animation must show — the table filling in, every
// outcome of a check, the rounds, the paths, the negative cycle, the missing
// vertex. Variants (k as the inner loop, the comparison turned round, a bad
// start table, next_hop forgotten or wrong) must break the rules they break;
// other ways to write it must not.
//   node tests/floyd.sim.mjs          → assertions
//   node tests/floyd.sim.mjs --dump   → one caption per step
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import { DSA_DEFAULT_CODE } from '../src/defaultCode.js';
import { analyse, frameAt, graphFound } from '../src/panels/graphs/floydFacts.js';

const root = fileURLToPath(new URL('..', import.meta.url));
const py = `
import sys, json
g = {}
exec(open("runner.py", encoding="utf-8").read(), g)
sys.stdout.write(g["__viz_run"](sys.stdin.read()))
`;
const run = (code) => JSON.parse(execFileSync(process.env.PYTHON || 'python', ['-c', py], { cwd: root, input: code, maxBuffer: 1 << 28 }).toString());
const strip = (html) => String(html || '').replace(/<[^>]+>/g, '').replace(/&gt;/g, '>').replace(/&lt;/g, '<').replace(/&amp;/g, '&').replace(/&#39;/g, "'").replace(/&quot;/g, '"');

const code = DSA_DEFAULT_CODE['graph.floyd-warshall'].replace(/\r\n/g, '\n');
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
const marked = (f, mark) => f.model.edges.filter((e) => f.edgeMarks.get(e.id) === mark).map((e) => e.u[1] + e.v[1]).sort();
const rows = (t) => t.rows.map((r) => r.cells.map((c) => c.txt).join(' '));
const cellOf = (t, uv) => t.rows.find((r) => r.key === uv[0]).cells[t.rows.findIndex((r) => r.key === uv[1])];
const withCls = (t, cls) => t.rows.flatMap((r) => r.cells.filter((c) => c.cls.split(' ').includes(cls)).map((c) => c.id.replace(/[v>]/g, '')));
const chips = (f) => f.strip.items.map((x) => x.key + (x.n ?? '') + { wait: '', now: '▲', taken: '✓' }[x.state]).join(' ');
const classed = (f, cls) => [...f.vclass].filter(([, c]) => c.split(' ').includes(cls)).map(([o]) => o[1]).join('');

// Detection, layout (Q2).
ok(graphFound(F), 'graph found');
eq(F.calls.filter((c) => c.kind === 'run').length, 2, 'two runs');
eq(F.calls.filter((c) => c.kind === 'path').length, 3, 'three path calls');
eq([...F.layout.pos].map(([o, p]) => `${o[1]}${p.col}${p.row}`).sort().join(' '), 'A00 B10 C22 D21 E31', 'fixed places');
eq(frames[frames.length - 1].model.verts.map((v) => v.edges.length), [1, 2, 2, 3, 1], 'every edge once, as an arrow');

// Building and filling the table (Q1).
at(/^add edge B → D \(weight −4\): a negative weight is fine, as long as no cycle costs less than 0\.$/);
at(/^add edge C → C \(weight 6\): a self-loop, never better than staying put\.$/);
const start = at(/^Floyd-Warshall finds the cheapest path from every vertex to every other, all in one table\.$/);
eq(frames[start].tables, null, 'no table yet');
const rowB = at(/^row B: B to itself costs 0, everything else ∞: no path known yet\.$/);
eq(rows(frames[rowB].tables.d)[0], '0 ∞ ∞ ∞ ∞', 'row A is filled');
const ab = at(/^edge A → B \(2\): 2 < ∞, so this edge is the best way known\.$/);
eq(marked(frames[ab], 'check'), ['AB'], 'the edge amber');
const abSet = at(/^edge A → B \(2\): dist\[A\]\[B\] = 2, and the next vertex on the way is B itself\.$/);
eq(withCls(frames[abSet].tables.d, 'fw-new'), ['AB'], 'the new cell lit');
at(/^edge C → C \(6\) is a self-loop\. Staying at C costs 0, so it is no better\.$/);
const ready = at(/^The table now knows the paths of at most one edge\./);
eq(rows(frames[ready].tables.d), ['0 2 ∞ ∞ ∞', '∞ 0 9 −4 ∞', '5 ∞ 0 ∞ ∞', '8 ∞ 3 0 4', '∞ ∞ ∞ ∞ 0'], 'dist of one edge');
eq(rows(frames[ready].tables.n), ['– B – – –', '– – C D –', 'A – – – –', 'A – C – E', '– – – – –'], 'next_hop of one edge');
eq(chips(frames[ready]), 'A B C D E', 'no rounds yet');

// Rounds (Q5).
const r2 = at(/^Round 2 of 5, k = B: paths may now also stop at B\. For every pair: is the detour through B cheaper\?$/);
eq(chips(frames[r2]), 'A2✓ B▲ C D E', 'round B in progress');
eq([classed(frames[r2], 'fw-k'), classed(frames[r2], 'fw-stop'), frames[r2].strip.stops], ['B', 'A', ['A', 'B']], 'k ringed, A an earlier stop');
eq(withCls(frames[r2].tables.d, 'fw-band').length, 9, 'row and column B shaded');
at(/^From A: the first half A → B costs 2\. Add the second half, B → …, from row B\.$/, r2);
at(/^From E: there is no path E → B, so nothing in row E can change\.$/, r2);
at(/^From B itself: a path from B gains nothing by stopping at B\.$/, r2);
at(/^Round B is done: 3 cells changed\. dist now holds the cheapest paths that stop only at A or B\.$/, r2);
at(/^Round E is done and changed nothing: no edge leaves E, so no path can pass through it\.$/);

// Every outcome of a check (Q3, Q4, Q6).
const firstPath = at(/^A → C through B: 2 \+ 9 = 11 < ∞: the first path found\.$/);
eq(['fw-a', 'fw-z', 'fw-t'].map((c) => withCls(frames[firstPath].tables.d, c).join()), ['AB', 'BC', 'AC'], 'the three cells lit');
eq([marked(frames[firstPath], 'half1'), marked(frames[firstPath], 'half2'), marked(frames[firstPath], 'cur')], [['AB'], ['BC'], []], 'both halves drawn');
eq([...frames[firstPath].badges].map(([o, x]) => o[1] + x.txt).sort(), ['Au', 'Bk', 'Cv'], 'k, u and v named');
const beats = at(/^A → C through D: −2 \+ 3 = 1 < 11: cheaper than the path A → B → C\. A → D is really A → B → D, found in round B: that is why k is the outer loop\.$/);
eq([marked(frames[beats], 'half1'), marked(frames[beats], 'half2'), marked(frames[beats], 'cur')], [['AB', 'BD'], ['DC'], ['BC']], 'a half along its real edges, the path to beat dashed');
eq([frames[beats].counters, cellOf(frames[beats].tables.d, 'AC').txt], [{ checks: 78, total: 125, improved: 6 }, '11'], 'not changed yet');
const wrote = at(/^dist\[A\]\[C\] = 1\. To get there, set out as if going to D: next_hop\[A\]\[C\] = next_hop\[A\]\[D\] = B\.$/, beats);
eq([cellOf(frames[wrote].tables.d, 'AC').txt, withCls(frames[wrote].tables.d, 'fw-new')], ['11→1', ['AC']], 'old and new cost, green');
const after = at(/^A → C now costs 1: A → B → D → C\.$/, wrote);
ok(cellOf(frames[after + 1].tables.d, 'AC').cls.includes('fw-won'), 'stays tinted for the round');
ok(!/→/.test(cellOf(frames[beats].tables.d, 'BC').title.replace('B → C', '')), 'a lagging next hop is not shown as the way');
const edgeBeaten = at(/^B → C through D: −4 \+ 3 = −1 < 9: cheaper than the edge B → C\.$/);
eq(marked(frames[edgeBeaten], 'cur'), ['BC'], 'the beaten edge dashed');
eq(caps.filter((c, i) => /the outer loop/.test(c) && c !== caps[i - 1]).length, 2, 'why k is the outer loop: once a run');
at(/^D → A through C: 3 \+ 5 = 8, a tie with 8\. Not cheaper, so nothing changes\.$/);
at(/^D → C through B: 10 \+ 9 = 19 > 3: longer, so D → C stays 3\.$/);
at(/^C → D through A: no path A → D yet, so there is no detour\.$/);
at(/^B → B through A: no path B → A yet, so there is no detour\.$/);
at(/^B → C through A: no path B → A, and none A → C, so there is no detour\.$/);
at(/^D → D through B: 10 \+ \(−4\) = 6 > 0, a round trip\. Staying at D costs nothing\.$/);
at(/^A → B ends at B anyway, so stopping there changes nothing\.$/);
at(/^B → C starts at B anyway, so stopping there changes nothing\.$/);
const own = at(/^B → B: staying at B cannot get cheaper by stopping at B\.$/);
eq([withCls(frames[own].tables.d, 'fw-dim'), marked(frames[own], 'half1')], [['BB'], []], 'nothing to gain: dim');

// End of the first run (Q10).
at(/^All 5 rounds are done\. One last check: a vertex that gets back to itself for less than 0 is on a negative cycle\.$/);
const diag = at(/^dist\[C\]\[C\] = 0: no negative cycle through C\.$/);
eq(withCls(frames[diag].tables.d, 'fw-t'), ['CC'], 'the diagonal, cell by cell');
const end = at(/^Floyd-Warshall is done: 5 rounds × 25 pairs = 125 checks, 12 improvements → O\(V³\)\. No path leads out of E, so its row stays ∞\. Dijkstra would need one run per vertex, and could not take B → D \(−4\)\.$/);
eq(rows(frames[end].tables.d), ['0 2 1 −2 2', '4 0 −1 −4 0', '5 7 0 3 7', '8 10 3 0 4', '∞ ∞ ∞ ∞ 0'], 'all cheapest costs');
eq(chips(frames[end]), 'A2✓ B3✓ C1✓ D6✓ E0✓', 'cells changed in each round');

// Paths (Q9).
const hop = at(/^path\(A, C\): from B towards C, next_hop\[B\]\[C\] says D\.$/);
eq([withCls(frames[hop].tables.n, 'fw-t'), withCls(frames[hop].tables.n, 'fw-won'), withCls(frames[hop].tables.n, 'fw-band').length], [['BC'], ['AC'], 5], 'the walk down column C');
const path = at(/^path\(A, C\): A → B → D → C: 2 \+ \(−4\) \+ 3 = 1\.$/);
eq([marked(frames[path], 'route'), frames[path].path.oids], [['AB', 'BD', 'DC'], ['vA', 'vB', 'vD', 'vC']], 'the path white');
const none = at(/^path\(E, A\): dist\[E\]\[A\] is ∞, so there is no path and it returns None\.$/);
eq(withCls(frames[none].tables.d, 'fw-t'), ['EA'], 'its ∞ lit');

// The negative cycle (Q8).
at(/^add edge E → B \(weight −1\): it closes a negative cycle, E → B → D → E, which costs −1\.$/);
ok(!caps.some((c) => /which costs −2/.test(c)), 'the new edge counts once');
const neg = at(/^E → E through D: −5 \+ 4 = −1 < 0\. Going round E → B → D → E costs less than nothing: a negative cycle\./);
eq(marked(frames[neg], 'back'), ['BD', 'DE', 'EB'], 'the cycle red');
eq(frames[neg].rules.map((r) => r.ok), [true, null, null], 'rules 2 and 3 pause');
eq(withCls(frames[neg + 4].tables.d, 'fw-neg'), ['EE'], 'the diagonal cell red');
const stop = at(/^dist\[B\]\[B\] = −1 < 0: B is on a negative cycle, so there is no cheapest path\.$/);
const fail = at(/^floyd_warshall\(\) raises ValueError: every lap of E → B → D → E costs −1, so paths that meet it have no cheapest\.$/, stop);
eq(frames[fail].banner, 'floyd_warshall() raised ValueError: the cycle E → B → D → E costs −1', 'banner');
eq(frames[frames.length - 1].banner, 'Z is not in g.vertices (keys: A, B, C, D, E)', 'missing-vertex banner');

// Rules green throughout; click targets (Q7, Q11).
ok(frames.every((f) => !f || !f.rules || f.rules.every((r) => r.ok !== false)), 'no rule red on any step of the default code');
eq(frames[end].rules.map((r) => [r.n, r.ok]), [[1, true], [2, true], [3, true]], 'three rules');
eq(frames[r2].jumps.cell.get('vA>vC').map((i) => caps[i].slice(0, 15)), ['dist[A][C] = 11', 'dist[A][C] = 1.'], 'a cell: each of its changes');
eq([frames[ab].jumps.round.get('vB'), frames[end].jumps.edge.size], [r2, 8], 'a round can be jumped to from before it; every edge has a target');

// Bug variants (Q7), and other ways to write it.
const variant = (edits) => {
  let c = code;
  for (const [a, z] of edits) { assert.ok(c.includes(a), `variant edit: ${a}`); c = c.replace(a, z); }
  const t = run(c);
  assert.equal(t.error, null, 'variant runs');
  const V = analyse(t.steps);
  const fr = t.steps.map((_, i) => frameAt(V, i));
  const cp = fr.map((f) => (f ? strip(f.caption) : ''));
  return { fr, bad: (n) => fr.map((f) => f?.rules?.find((r) => r.n === n && r.ok === false)?.text).find(Boolean), says: (re) => cp.some((x) => re.test(x)) };
};
const LOOPS = '        for k in self.vertices:\n            for u in self.vertices:\n                for v in self.vertices:\n';
const THROUGH = '                    through_k = dist[u][k] + dist[k][v]\n                    if through_k < dist[u][v]:\n                        dist[u][v] = through_k\n                        next_hop[u][v] = next_hop[u][k]   # start out towards k\n';
const NO_PATHS = ['    print("path A -> C:", g.path("A", "C"))\n', ''];
{
  const { bad, says } = variant([[LOOPS, '        for u in self.vertices:\n            for v in self.vertices:\n                for k in self.vertices:\n']]);
  eq(bad(1), 'one k at a time — k = A came back after k = E, so it is not the outer loop', 'k inner: rule 1 red');
  eq(bad(2), 'dist = cheapest so far — A → C is 11, but A → B → D → C costs 1', 'k inner: rule 2 red');
  ok(says(/But not every cost is the cheapest: rule 2 is broken\./), 'k inner: said so');
}
{
  const { bad, says } = variant([['if through_k < dist[u][v]:', 'if through_k > dist[u][v]:'], NO_PATHS]);
  ok(/^dist = cheapest so far — /.test(bad(2)) && !bad(1), 'comparison turned round: rule 2 red');
  ok(says(/yet the code changes 9 to ∞\./), 'comparison turned round: said so');
}
eq(variant([['if edge.w < dist[edge.u][edge.v]:', 'if True:']]).bad(2), 'dist = cheapest so far — C → C is 6, but staying there costs 0', 'self-loop taken: rule 2 red');
ok(/^dist = cheapest so far — /.test(variant([['0 if u == v else INF', 'INF']]).bad(2)), 'no zeros on the diagonal: rule 2 red');
{
  const { bad } = variant([['next_hop[u][v] = next_hop[u][k]', 'pass'], NO_PATHS]);
  eq(bad(3), 'next_hop leads there — C → B: following it gets stuck', 'next_hop forgotten: rule 3 red');
  ok(!bad(1) && !bad(2), 'next_hop forgotten: the costs are right');
}
eq(variant([['next_hop[u][v] = next_hop[u][k]', 'next_hop[u][v] = k'], NO_PATHS]).bad(3), 'next_hop leads there — C → D: following it takes C → B, which is not an edge', 'next_hop = k: rule 3 red');
{
  // Other names, min(), a guard that skips rows, no next_hop, no check for a negative cycle.
  const { fr, bad, says } = variant([
    [LOOPS + THROUGH, '        for k in self.vertices:\n            for i in self.vertices:\n                if dist[i][k] == INF:\n                    continue\n                for j in self.vertices:\n                    dist[i][j] = min(dist[i][j], dist[i][k] + dist[k][j])\n'],
    ['        self.next_hop = next_hop\n', '        del next_hop\n'],
    ['            next_hop[u] = {}\n', ''],
    ['                next_hop[u][v] = None\n', ''],
    ['                next_hop[edge.u][edge.v] = edge.v\n', ''],
    ['        self.next_hop = {}    # next_hop[u][v]: the vertex that comes right after u on it\n', ''],
    NO_PATHS,
    ['            if dist[v][v] < 0:\n', '            if False:\n'],
  ]);
  eq([1, 2, 3].map(bad).filter(Boolean), [], 'written differently: rules green');
  ok(says(/^A → C through D: −2 \+ 3 = 1 < 11: cheaper/), 'written differently: i and j are found');
  ok(says(/^Floyd-Warshall is done: 100 checks, 12 improvements/), 'written differently: skipped rows are not counted');
  eq([fr.find((f) => f?.tables).tables.n, fr.find((f) => f?.rules).rules.length], [null, 2], 'no next_hop: one table, two rules');
}

console.log(`ok — ${checks} checks`);
