// Dijkstra sim (2026-12-04 Dijkstra design): runs runner.py on the default
// code with CPython, replays the trace through the pure facts module, and
// checks the moments the animation must show — every relax outcome with its
// arithmetic (discover, improve, tie, not shorter, already served,
// self-loop), the heap moves (append, rise, serve's swap-to-end, pop, sink,
// update), the shortest-path tree re-routing, the path walk against the
// fewest-edges route, the re-run from G, both error banners, the rules and
// the counters. Variants with a first-in-first-out queue and with an update
// that forgets to rise must break the rules they break.
//   node tests/dijkstra.sim.mjs          → assertions
//   node tests/dijkstra.sim.mjs --dump   → one caption per step
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import { DSA_DEFAULT_CODE } from '../src/defaultCode.js';
import { analyse, frameAt, graphFound } from '../src/panels/graphs/dijkstraFacts.js';

const root = fileURLToPath(new URL('..', import.meta.url));
const py = `
import sys, json
g = {}
exec(open("runner.py", encoding="utf-8").read(), g)
sys.stdout.write(g["__viz_run"](sys.stdin.read()))
`;
const run = (code) => JSON.parse(execFileSync(process.env.PYTHON || 'python', ['-c', py], { cwd: root, input: code, maxBuffer: 1 << 28 }).toString());
const strip = (html) => String(html || '').replace(/<[^>]+>/g, '').replace(/&gt;/g, '>').replace(/&lt;/g, '<').replace(/&amp;/g, '&').replace(/&#39;/g, "'").replace(/&quot;/g, '"');

const code = DSA_DEFAULT_CODE['graph.dijkstra'];
const trace = run(code);
assert.equal(trace.error, null, 'default code runs cleanly');
const F = analyse(trace.steps);
const frames = trace.steps.map((_, i) => frameAt(F, i));

if (process.argv.includes('--dump')) {
  let last = '';
  frames.forEach((f, i) => {
    const c = f ? strip(f.caption) : '(no graph yet)';
    const h = f && f.heap ? ` [${f.heap.items.map((x) => `${x.key}${x.d}`).join(' ')}]` : '';
    if (c + h !== last) console.log(String(i).padStart(4), `L${trace.steps[i].line}`, c + h);
    last = c + h;
  });
  process.exit(0);
}

let checks = 0;
const ok = (cond, msg) => { assert.ok(cond, msg); checks++; };
const eq = (a, b, msg) => { assert.deepEqual(a, b, msg); checks++; };
const caps = frames.map((f) => (f ? strip(f.caption) : ''));
const at = (re, from = 0) => { const i = caps.findIndex((c, k) => k >= from && re.test(c)); assert.ok(i >= 0, `caption ${re}`); return i; };
const m = frames[frames.length - 1].model;
const oid = (k) => m.verts.find((v) => v.key === k).oid;
const eid = (a, z) => m.byOid.get(oid(a)).edges.find((e) => e.to === oid(z)).id;

// Detection and layout (Q2, Q6).
ok(graphFound(F), 'graph found');
eq(F.pq, { cls: 'PriorityQueue', arrayAttr: 'array', keyAt: 0 }, 'queue found by shape');
eq(F.calls.filter((c) => c.kind === 'run').map((c) => [c.arg, !!c.exc]), [['A', false], ['G', false], ['Z', true]], 'three runs, the last fails');
eq(F.calls.filter((c) => c.kind === 'path').map((c) => c.arg), ['F', 'D', 'H'], 'three path walks');
eq(F.layout.labels, [0, 1, 3, 4, 5, 6], 'columns are the final distances from A');
eq(['A', 'C', 'B', 'D', 'E', 'F'].map((k) => [F.layout.pos.get(oid(k)).col, F.layout.pos.get(oid(k)).row]), [[0, 1], [1, 2], [2, 0], [3, 2], [4, 1], [5, 2]], 'rows rearranged so the arrows read (columns kept)');
ok(F.layout.pos.get(oid('G')).unreached && F.layout.pos.get(oid('H')).unreached, 'G, H apart');

// Start, building, reset.
at(/^add edge A → F \(weight 20\)/);
const r0 = at(/^Dijkstra from A: start clean — reset\(\) clears discovered, visited, distance and previous/);
at(/^start at A: discovered, distance 0/, r0);
at(/^append\(A, 0\): put A in the next free slot, 0 — the only item, so it is the root/, r0);
at(/^the queue holds A \(0\)\. While it is not empty/, r0);

// Every relax outcome with its arithmetic (Q5).
const disc = at(/^A → B \(weight 4\): B not discovered yet → distance 0 \+ 4 = 4, previous = A, append it to the queue\.$/);
const imp = at(/^C → B \(weight 2\): 1 \+ 2 = 3 < 4 → improve B: distance 3, previous = C, update its key in the queue\. The old way to B \(A → B\) is dropped\.$/);
at(/^D → E \(weight 1\): 4 \+ 1 = 5, not < 5 — a tie: keep previous = C, nothing changes\.$/);
at(/^B → E \(weight 3\): 3 \+ 3 = 6 > 5 — not shorter: E keeps 5 \(via C\)\.$/);
at(/^B → A \(weight 1\): A was already served — its distance 0 is final, skip\.$/);
at(/^D → D \(weight 2\): a self-loop — D is being served, its distance is final, skip\.$/);
at(/^D → F \(weight 3\): 4 \+ 3 = 7 < 20 → improve F/);
at(/^E → F \(weight 1\): 5 \+ 1 = 6 < 7 → improve F: .*The old way to F \(D → F\) is dropped/);
ok(/serve F: .*It has no outgoing edges — a dead end\./.test(caps.find((c) => /^serve F:/.test(c))), 'F is a dead end');
at(/^serve C: it had the smallest key in the queue, distance 1 — final now/);
at(/^C: 1 of 3 edges relaxed — next C → D\.$/);

// The heap moves (Q4).
const rise = at(/^rise: C \(1\) is smaller than its parent B \(4\) → swap slots 1 and 0\.$/);
eq([...frames[rise].heap.hl].sort(), [0, 1], 'a swap lights both cells');
eq(frames[rise].heap.items.map((x) => x.key + x.d), ['C1', 'B4'], 'heap after the rise');
at(/^append\(E, 10\): put E in the next free slot, 2; its parent slot 0 holds C \(1\), not bigger — heap order holds, no swaps\.$/);
const toEnd = at(/^serve: swap the root C \(1\) — the smallest key — with the last item F \(20\)/);
const pop = at(/^pop C \(1\) off the end: it leaves the queue\. F \(20\) is now at the root and sinks back down\.$/, toEnd);
eq(frames[pop].heap.popped, { key: 'C', d: 1 }, 'the popped item shown beside the row');
at(/^sink: F \(20\) is bigger than its smaller child B \(4\) → swap slots 0 and 1\.$/, pop);
at(/^update\(B, 3\): lower its key in slot 0, 4 → 3, in place — a smaller key can only move up\. It is the root already — no swaps\.$/);
const up = at(/^update\(D, 4\): lower its key in slot 1, 6 → 4, .*Its parent slot 0 holds E \(5\), bigger, so it rises\.$/);
at(/^rise: D \(4\) is smaller than its parent E \(5\) → swap slots 1 and 0\.$/, up);
ok(frames[up].heap.hl.has(1), 'the lowered key lit');

// The improve moment: amber edge, old way dropped, 4→3 badge (Q3, Q5).
const impSet = frames.findIndex((f, k) => k >= imp && f.badges.get(oid('B'))?.from === 4);
ok(impSet > imp && impSet < imp + 10, 'B badge reads 4→3 once its distance is set');
eq(frames[impSet].badges.get(oid('B')), { d: 3, from: 4 }, 'badge from → to');
eq(frames[imp].edgeMarks.get(eid('C', 'B')), 'check', 'relaxed edge amber');
eq(frames[imp].edgeMarks.get(eid('A', 'B')), 'dropped', 'old way to B grey');
eq(frames[impSet].table.find((r) => r.key === 'B').was, 4, 'table shows the old distance');
eq(frames[disc + 8].states.get(oid('B')), 'queued', 'B in the queue');
eq(frames[disc + 8].vclass.get(oid('B')), 'dj-tent', 'tentative badge dashed');

// Done (Q8).
const done = at(/^queue empty → Dijkstra from A is done\. Served 6 vertices, checked 14 edges, 5 improvements\. Each serve and each update is O\(log V\) heap work → O\(\(V \+ E\) log V\)\. Never reached from A: G, H\.$/);
const D = frames[done];
eq(D.order.items.map((x) => x.key + x.d), ['A0', 'C1', 'B3', 'D4', 'E5', 'F6'], 'served in increasing distance');
eq([...D.edgeMarks].filter(([, k]) => k === 'tree').map(([e]) => e).sort(), [eid('A', 'C'), eid('C', 'B'), eid('B', 'D'), eid('C', 'E'), eid('E', 'F')].sort(), 'shortest-path tree');
eq(['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'].map((k) => D.states.get(oid(k))), ['served', 'served', 'served', 'served', 'served', 'served', 'plain', 'plain'], 'final states');
ok(!D.vclass.size, 'every badge solid at the end');
eq(D.counters, { served: 6, checked: 14, improves: 5, swaps: D.counters.swaps, qNow: 0, qPeak: 4 }, 'counters');
ok(D.counters.swaps >= 10, 'heap swaps counted');
ok(frames.every((f) => !f || !f.rules || f.rules.every((r) => r.ok)), 'all rules green on every step of the default code');
eq(D.rules.map((r) => r.n), [1, 2, 3, 4], 'four rules');
ok(frames[disc].jumps.serve.get(oid('F')) === D.jumps.serve.get(oid('F')), 'an early step can jump ahead to a later serve');
ok(D.jumps.disc.has(oid('F')) && D.jumps.serve.get(oid('F')) > D.jumps.disc.get(oid('F')) && D.jumps.relax.has(eid('A', 'F')), 'jumps: discovered, served, relaxed');

// Path walks (Q9).
const pf = at(/^cheapest path to F: A → C → E → F, cost 1 \+ 4 \+ 1 = 6 \(3 edges\)\. The route A → F has fewer edges \(1\) but costs 20 — fewest edges is not cheapest, which is why BFS is not enough with weights\.$/);
eq([eid('A', 'C'), eid('C', 'E'), eid('E', 'F')].map((e) => frames[pf].edgeMarks.get(e)), ['route', 'route', 'route'], 'cheapest route white');
eq(frames[pf].edgeMarks.get(eid('A', 'F')), 'short', 'fewest-edges route faint');
at(/^walk back from F along previous: path = \[F, E\]\. E\.previous is C\.$/);
at(/^cheapest path to D: A → C → B → D, cost 1 \+ 2 \+ 1 = 4 \(3 edges\)\. The route A → B → D has fewer edges \(2\) but costs 5/);
at(/^H was never served by the last run, so there is no path — path_to returns None\.$/);

// Re-run from G (Q10).
const rg = at(/^new Dijkstra from G: forget the last run — reset\(\) clears/);
ok(frames[rg].dimCols && !frames[r0].dimCols, 'column labels dim for another source');
const dg = at(/^queue empty → Dijkstra from G is done\. Served 7 vertices, checked 15 edges, 5 improvements\..*Never reached from G: H\.$/);
eq(frames[dg].order.items.map((x) => x.key + x.d), ['G0', 'A1', 'C2', 'B4', 'D5', 'E6', 'F7'], 'distances from G');
ok(frames.slice(rg, rg + 60).some((f) => f.states.get(oid('F')) === 'plain'), 'reset clears the last run colours');

// Errors (Q11).
const ne = at(/^add_edge\(B, H, −2\) raises ValueError: a negative weight is refused, so the edge is not added\./);
eq(frames[ne].banner, 'add_edge(B, H, −2) refused: Dijkstra needs weights ≥ 0 — a negative edge could make a served (final) distance wrong; Bellman-Ford handles them.', 'negative-weight banner');
const z = at(/^dijkstra\(Z\): Z is not in g\.vertices → ValueError/);
eq(frames[z].banner, 'Z is not in g.vertices (keys: A–H)', 'missing-source banner');
const L = frames[frames.length - 1];
ok(L.banner && [...L.states.values()].filter((s) => s === 'served').length === 7, 'the run from G keeps its colours after the error');

// Bug variants (Q7).
const variant = (edits) => {
  let c = code;
  for (const [a, z2] of edits) { assert.ok(c.includes(a), `variant edit: ${a}`); c = c.replace(a, z2); }
  const t = run(c);
  assert.equal(t.error, null, 'variant runs');
  const V = analyse(t.steps);
  return { t, V, fr: t.steps.map((_, i) => frameAt(V, i)) };
};
const fifo = [
  ['        self.rise(len(self.array) - 1)\n', '        pass\n'],
  ['        self.swap(0, len(self.array) - 1)   # the minimum goes to the end ...\n        key, data = self.array.pop()        # ... and leaves from there\n        del self.index[data]\n        if len(self.array) > 0:\n            self.sink(0)                    # the item moved to the top sinks back down\n',
    '        key, data = self.array.pop(0)\n        del self.index[data]\n        for k in range(len(self.array)):\n            self.index[self.array[k][1]] = k\n'],
  ['        self.rise(k)\n', '        pass\n'],
];
{
  const { t, fr } = variant(fifo);
  ok(/'B': 4/.test(t.output), 'FIFO queue: B ends at 4, not 3');
  const bad = (n) => fr.find((f) => f && f.rules && f.rules.find((r) => r.n === n && !r.ok));
  ok(/served distances never go down — C \(1\) was served after B \(4\)/.test(bad(1)?.rules[0].text), 'FIFO: rule 1 red');
  ok(bad(4) && /parent key ≤ child keys — slot 0 B \(4\) > slot 1 C \(1\)/.test(bad(4).rules.find((r) => r.n === 4).text), 'FIFO: rule 4 red');
}
{
  const { fr } = variant([['        self.rise(k)\n', '        pass\n']]);
  const f = fr.find((x) => x && x.rules && x.rules.find((r) => r.n === 4 && !r.ok));
  ok(f && /slot 0 E \(5\) > slot 1 D \(4\)/.test(f.rules.find((r) => r.n === 4).text), 'update without rise: rule 4 red');
}
{
  const { fr } = variant([...fifo, ['                elif not v.visited:\n', '                else:\n'], ['                        discovered.update(v, v.distance)\n', '                        if v in discovered.index:\n                            discovered.update(v, v.distance)\n']]);
  const f = fr.find((x) => x && x.rules && x.rules.find((r) => r.n === 2 && !r.ok));
  ok(f && /a served distance never changes — B went 4 → 3 after it was served/.test(f.rules.find((r) => r.n === 2).text), 'no visited guard: rule 2 red');
}

console.log(`ok — ${checks} checks`);
