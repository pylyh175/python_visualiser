// Ford-Fulkerson sim (2026-12-08 Ford-Fulkerson design): runs runner.py on the
// default code with CPython, replays the trace through the pure facts module,
// and checks the moments the animation must show — the searches and their paths,
// every outcome of a check, the bottleneck, filling a path, flow taken back, dead
// ends, the min cut, the comparison of the runs, the errors. Variants (the reverse
// edge forgotten, visited never reset, no min …) must break the rules they break;
// other ways to write it must not.
//   node tests/ford.sim.mjs          → assertions
//   node tests/ford.sim.mjs --dump   → one caption per step
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import { DSA_DEFAULT_CODE } from '../src/defaultCode.js';
import { state } from '../src/state.js';
import mode from '../src/panels/graphs/ford.js';

const { analyse, frameAt, graphFound } = mode.facts;
const root = fileURLToPath(new URL('..', import.meta.url));
const py = `
import sys, json
g = {}
exec(open("runner.py", encoding="utf-8").read(), g)
sys.stdout.write(g["__viz_run"](sys.stdin.read()))
`;
const run = (code) => JSON.parse(execFileSync(process.env.PYTHON || 'python', ['-c', py], { cwd: root, input: code, maxBuffer: 1 << 29 }).toString());
const strip = (html) => String(html || '').replace(/<[^>]+>/g, '').replace(/&gt;/g, '>').replace(/&lt;/g, '<').replace(/&amp;/g, '&').replace(/&#39;/g, "'").replace(/&quot;/g, '"');

const code = DSA_DEFAULT_CODE['graph.ford-fulkerson'].replace(/\r\n/g, '\n');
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
const name = (f, id) => { const e = f.model.edgeById.get(id); return e.u[1] + e.v[1]; };
const marked = (f, mark) => f.model.edges.filter((e) => f.edgeMarks.get(e.id) === mark).map((e) => e.u[1] + e.v[1]).join(' ');
const against = (f) => [...f.against].map((id) => name(f, id)).join(' ');
const states = (f, s) => [...f.states].filter(([, x]) => x === s).map(([o]) => o[1]).join('');
const badges = (f) => [...f.badges].map(([o, t]) => `${o[1]} ${t}`).sort().join(', ');
const flows = (f) => f.table.map((r) => `${r.u}${r.v} ${r.flow}/${r.cap}`).join(' ');
const row = (f, uv) => f.table.find((r) => r.u + r.v === uv);
const cells = (f) => f.searches.items.map((x) => `${x.n}${x.add === null ? '…' : x.add > 0 ? `+${x.add}` : '✗'}`).join(' ');
const path = (f) => f.pathRow.items.map((x, k) => `${k ? (x.back ? ' ~> ' : ' > ') : ''}${x.key}${x.can}${x.tight ? '!' : ''}`).join('');
const rules = (f) => f.rules.map((r) => (r.ok === null ? '–' : r.ok ? '✓' : '✗')).join('');

// Detection and layout (Q9).
ok(graphFound(F), 'network found');
eq(F.calls.filter((c) => c.kind === 'run').map((c) => c.args.join('')), ['ST', 'ST', 'ST', 'TS', 'SS', 'SZ'], 'six runs');
eq([...F.layout.pos].map(([o, p]) => o[1] + p.col).sort().join(' '), 'A1 B1 C2 D2 E2 S0 T3', 'a column per edge from the source, the sink last');
eq([0, 1, 2, 3].map((c) => mode.draw.colLabel(c, { layout: F.layout })), ['source', '1 edge', '2 edges', 'sink'], 'column labels');
ok(frames.every((f) => !f || f.layout === F.layout), 'no vertex ever moves');

// Building.
at(/^add edge S → A, capacity 10\. With it comes a backward edge, A ~> S: it carries nothing, but lets a search take flow back later\.$/);
at(/^add edge D → A, capacity 2\. Now there is one each way: two pipes, each with a backward edge\.$/);
const start = at(/^How much can flow from S to T at once, .* All pipes start empty\.$/);
eq(frames[start].model.edges.length, 10, 'only the real edges are drawn');

// Search 1: every caption of a check, the bottleneck, the path filled from the sink (Q2, Q5, Q15).
const s1 = at(/^Search 1: is there a path from S to T with room on every edge\?$/, start);
at(/^Search 1 starts at S, the source\. Nothing limits the path yet \(∞\)\.$/, s1);
let i = at(/^A → D: room 6 − 0 = 6, and D is new, so go on\. The path can then carry min\(10, 6\) = 6\.$/, s1);
eq([marked(frames[i], 'check'), marked(frames[i], 'tree'), states(frames[i], 'active'), states(frames[i], 'current')], ['AD', 'SA', 'S', 'A'], 'checked amber, path green');
eq([row(frames[i], 'AD').look, badges(frames[i])], ['room', 'A 10, S ∞, T in 0'], 'the room is lit; what the path can carry');
i = at(/^A ~> S, backwards: nothing flows along S → A, so there is nothing to take back\.$/, s1);
eq([marked(frames[i], 'undocheck'), against(frames[i]), row(frames[i], 'SA').look], ['SA', 'SA', 'takes'], 'a backward edge, in its own pipe');
at(/^D → A: room 2 − 0 = 2, but A is already on the path\. It would go round in a cycle\.$/, s1);
i = at(/^Reached the sink\. S → A → D → T can carry 6, the room on its tightest edge A → D\. Now fill it, from T back to S\.$/, s1);
eq(path(frames[i]), 'S∞ > A10 > D6! > T6', 'the path strip');
eq([frames[i].pathRow.can, cells(frames[i]), rules(frames[i])], ['carries 6 (tightest: A → D)', '1…', '✓✓–'], 'path found');
i = at(/^D → T: 0 \+ 6 = 6 of 8\. A later search can take it back\.$/, s1);
eq([rules(frames[i]), badges(frames[i]).split(', ').pop(), row(frames[i], 'DT').delta], ['✓––', 'T in 6', '+6'], 'rule 2 paused while the path is filled');
ok(frames.slice(i - 2, i + 1).some((f) => [...f.pipes].some(([id, p]) => p.cls.includes('ff-pulse') && name(f, id) === 'DT')), 'the pipe pulses');
i = at(/^A → D: 0 \+ 6 = 6 of 6, now full\./, s1);
eq(path(frames[i]), 'S∞ > A10 > D6! > T6', 'the path stays until it is filled');
const pipe = (f, uv) => f.pipes.get(f.model.edges.find((e) => e.u[1] + e.v[1] === uv).id);
eq([pipe(frames[i], 'SA').width, pipe(frames[i], 'AD').width, pipe(frames[i], 'AD').inside, pipe(frames[i], 'AD').cls.includes('ff-full')], [15, 9, 9, true], 'as wide as its capacity, filled');
i = at(/^Search 1 sent 6 along S → A → D → T\. The flow into T is now 6\.$/, s1);
eq([flows(frames[i]).split(' AE')[0], rules(frames[i])], ['SA 6/10 SB 0/8 AD 6/6', '✓✓–'], 'after search 1');

// Searches 2 and 3: full, dead ends, the way it came.
const s2 = at(/^Search 2: is there another path from S to T with room on every edge\?$/, i);
at(/^A ~> S, backwards: S → A carries 6, so up to 6 can be taken back, but S is already on the path\. It has just come through that pipe\.$/, s2);
at(/^A → D is full \(6\/6\): no room\.$/, s2);
at(/^Every edge out of E is tried and none leads on: E is a dead end\. Back to A\.$/, s2);
i = at(/^Back in A: E was a dead end, so going there does not help\. Try the next edge\.$/, s2);
eq([marked(frames[i], 'lost'), states(frames[i], 'finished')], ['AE', 'E'], 'what led nowhere fades');
at(/^Search 2 sent 2 along S → A → C → D → T\. The flow into T is now 8\.$/, s2);
at(/^Every edge out of D is tried and none leads on: D is a dead end\. Back to C\.$/, s2);

// Search 4: flow taken back (Q12).
const s4 = at(/^Search 4: /, s2);
i = at(/^D ~> A, backwards: A → D carries 6, so up to 6 can be taken back, and A is new, so go on\. The path can then carry min\(8, 6\) = 6\.$/, s4);
eq([row(frames[i], 'AD').takes, row(frames[i], 'AD').full], ['6', true], 'room and what can be taken back (Q16)');
i = at(/^Reached the sink\./, s4);
eq([path(frames[i]), marked(frames[i], 'undo'), marked(frames[i], 'tree'), against(frames[i])], ['S∞ > B8 > D8 ~> A6 > C3! > T3', 'AD', 'SB AC BD CT', 'AD'], 'the backward edge dashed, against the arrow');
at(/^Back in D: the path got to the sink, so take 3 back from A → D\.$/, i);
i = at(/^A → D: 6 − 3 = 3 of 6\. 3 of its flow is taken back\.$/, i);
eq(row(frames[i], 'AD').delta, '−3', 'and −3 in the table');
at(/^Search 4 sent 3 along S → B → D ~> A → C → T\. D now gets 3 from B instead of A, and A sends its 3 on to C\. The flow into T is now 13\.$/, i);
at(/^C ~> A, backwards: A → C carries 7, so up to 7 can be taken back, but A is a dead end: this search has tried it already\.$/, i);
at(/^C → D: 2 − 2 = 0 of 4\. 2 of its flow is taken back\.$/, i);
const s6 = at(/^Search 5 sent 2 along S → B → D ~> C → T\. D now gets 2 from B instead of C, and C sends its 2 on to T\. The flow into T is now 15\.$/, i);

// The last search, and the min cut (Q6).
at(/^Every edge out of S is tried, and S is the source: there is no path\.$/, s6);
i = at(/^Search 6 found no path\. It reached S, A, B, D and E\. The only edges out, A → C \(7\) and D → T \(8\), are full: 7 \+ 8 = 15, exactly the flow\. So no more can get through: this is the min cut\.$/, s6);
eq([marked(frames[i], 'cut'), states(frames[i], 'finished'), frames[i].halos[0].oids.map((o) => o[1]).sort().join(''), cells(frames[i])], ['AC DT', 'SABDE', 'ABDES', '1+6 2+2 3+2 4+3 5+2 6✗'], 'the min cut red, what was reached glowing');
eq(frames[i].pathRow.items.length, 0, 'no path any more');
i = at(/^The max flow from S to T is 15, after 6 searches\. The min cut says why it cannot be more: A → C \(7\) and D → T \(8\), all full\.$/, i);
eq(rules(frames[i]), '✓✓✓', 'all rules hold');
eq(flows(frames[i]), 'SA 10/10 SB 5/8 AD 3/6 AE 0/4 AC 7/7 BD 5/9 CD 0/4 CT 7/9 DA 0/2 DT 8/8', 'the flow found');

// min_cut(): why each edge is in it or not.
at(/^Which edges lead across, from what the last search reached \(S, A, B, D and E\) to the rest \(C and T\)\?$/, i);
at(/^S → A: both ends were reached, so it does not lead across\.$/, i);
at(/^A → C: A was reached, C was not, so it is in the cut\. It is full: 7\/7\.$/, i);
at(/^C → D: it leads back, from the far side, so it does not count\. It carries 0/, i);
at(/^C → T: neither end was reached, so it does not lead across\.$/, i);
const cutEnd = at(/^The min cut: A → C \(7\) and D → T \(8\)\. Together 7 \+ 8 = 15, and the max flow is 15: always the same number\.$/, i);

// The other runs, compared (Q8).
at(/^a search now tries the edges out of S in another order: first to B, then A\.$/, cutEnd);
at(/^A new run forgets the old flow: 7 pipes left to empty\.$/, cutEnd);
i = at(/^The max flow from S to T is 15 again, after only 3 searches instead of 6\. S → A carries 7 now instead of 10: the order of the edges changes the paths, never the maximum\.$/, cutEnd);
eq(cells(frames[i]), '1+8 2+7 3✗', 'two good paths');
i = at(/^A → C can now carry 9 instead of 7\. It is in the min cut, so more may get through\.$/, i);
i = at(/^The max flow from S to T is 17, after 3 searches\. That is 2 more than before: A → C got wider, and it was in the min cut\.$/, i);
i = at(/^Search 1 found no path\. It reached only T, and no edge leads out: nothing can flow from T to S\.$/, i);
eq([frames[i].startOid, frames[i].vclass.get('vS'), frames[i].dimCols], ['vT', 'ff-sink', true], 'source and sink swapped');
at(/^The max flow from T to S is 0, after 1 search\./, i);
i = at(/^max_flow\(S, S\) raises ValueError: the source and the sink are the same vertex\.$/, i);
i = at(/^max_flow\(S, Z\): Z is not in g\.vertices → ValueError\.$/, i);
eq(frames[i].banner, 'Z is not in g.vertices (S, A, B, C, D, E, T)', 'a missing sink');
at(/^add_edge\(B, T, −3\) raises ValueError: a capacity cannot be negative\.$/, i);
ok(frames.every((f) => !f || !f.rules || f.rules.every((r) => r.ok !== false)), 'no rule is ever broken');

// Clicks (Q17).
{
  state.idx = s1;
  const f = frames[s4];
  eq(caps[Number(f.searches.items[1].first)], 'Search 2 starts at S, the source. Nothing limits the path yet (∞).', 'a search: its start');
  ok(/^At D\. The path S → A → D/.test(caps[mode.draw.jumpVertex(f, 'vD')]), 'a vertex: the next time a search enters it');
  ok(/^D → T: 0 \+ 6/.test(caps[mode.draw.jumpEdge(f, f.model.edges.find((e) => name(f, e.id) === 'DT').id)]), 'an edge: its next change');
  const sink = frames[at(/^Reached the sink\./, s4)];
  const html = mode.strips(sink);
  const id = html.match(/data-call="(\d+)"[^>]*><b>A</)[1];
  ok(/^At A\. The path S → B → D ~> A can carry 6: D ~> A is its tightest edge now\.$/.test(caps[mode.draw.clicks['[data-call]'](sink, { dataset: { call: id } })]), 'a vertex of the path: where it was entered');
}

/* ---------- variants ---------- */

const cut = (a, z) => code.slice(code.indexOf(a), code.indexOf(z));
function variant(edits) {
  let src = code;
  for (const [a, z, all] of edits) {
    assert.ok(src.includes(a), `variant: ${a}`);
    src = all ? src.replaceAll(a, z) : src.replace(a, () => z);
  }
  const t = run(src), V = analyse(t.steps), fs = t.steps.map((_, k) => frameAt(V, k)).filter(Boolean);
  for (const f of fs) assert.ok(!/undefined|NaN|\[object/.test([f.caption, f.banner, mode.strips(f), mode.side(f), mode.counters(f)].join()), 'no nonsense');
  return {
    error: t.error, F: V, frames: fs, says: (re) => fs.some((f) => re.test(strip(f.caption))),
    bad: (n) => fs.flatMap((f) => f.rules || []).find((r) => r.n === n && r.ok === false)?.text,
  };
}
const only = (edits, n, text, msg) => {
  const { bad } = variant(edits);
  eq([1, 2, 3].map((k) => (k === n ? bad(k) : !!bad(k))), [1, 2, 3].map((k) => (k === n ? text : false)), msg);
};

// Mistakes: each breaks its own rule.
const LOCKED = 'no path left — S → B → D ~> C → T still has room: the flow on C → D cannot be taken back';
const VISITED = '            self.visited = dict.fromkeys(self.vertices, False)   # none yet\n';
const REVERSE = '                    edge.reverse.flow -= augment      # on a backward edge: takes flow back\n';
only([[REVERSE, '']], 3, LOCKED, 'the reverse edge forgotten: rule 3 red');
only([['edge.reverse.flow -= augment', 'edge.reverse.flow += augment']], 3, LOCKED, 'the wrong sign: rule 3 red');
only([['        self.adj[v].append(back)\n', '']], 3, LOCKED, 'the backward edge not in adj: rule 3 red');
ok(variant([[REVERSE, '']]).says(/^Search 5 found no path\. But there is one: S → B → D ~> C → T still has room\.$/), 'and the caption says which path it missed');
only([[VISITED, ''], ['        flow = 0\n        while True:', `        flow = 0\n${VISITED.slice(4)}        while True:`]], 3, 'no path left — S → A → C → T still has room', 'visited never reset: rule 3 red');
only([['            flow += augment\n', '            flow = augment\n']], 3, 'no path left, and all is counted — it returns 2, but 15 flows into T', 'the total not added up: rule 3 red');
only([['min(bottleneck, residual)', 'residual']], 1, '0 ≤ flow ≤ capacity — A → D carries 8, but its capacity is 6', 'no min: rule 1 red');
only([['edge.flow += augment', 'edge.flow = augment']], 2, 'flow in = flow out — 2 into A, but 8 out of it', 'flow replaced, not added: rule 2 red');
{
  const { bad, says } = variant([[cut('        for edge in self.edges:               # a new run', '        self.searches = 0\n\n'), '']]);
  eq(bad(3), 'no path left, and all is counted — it returns 0, but 15 flows into T', 'the old flow not forgotten: rule 3 red');
  ok(says(/^Search 1: .* But 7 pipes still carry the flow of the last run\.$/), 'and the caption says so');
}
{
  const { frames: fs } = variant([['        self.visited[u] = True                # once per search: never round in a cycle\n', '']]);
  ok(/^The trace stopped at \d+ nested calls: A was entered again while it was still on the path/.test(fs[fs.length - 1].banner), 'visited never set: the runaway banner');
  ok(fs[fs.length - 1].pathRow.items.some((x) => x.fold), 'and the path strip folds');
}
ok(variant([['cut[0].capacity += 2', 'g.edges[5].capacity += 2']]).says(/^The max flow from S to T is 15, after 3 searches\. No change: B → D got wider, but it was not in the min cut\.$/), 'a wider edge that is not in the cut');

// Other ways to write it: green.
const METHODS = cut('    def max_flow', '    def min_cut'), DFS = cut('    def dfs', '    def min_cut');
const ALL = '[e for es in self.adj.values() for e in es if e.capacity > 0]:';
const others = {
  'plain functions': [[METHODS, ''], ['if __name__ ==', `${METHODS.replace(/^ {4}/gm, '').replaceAll('(self, ', '(graph, ').replaceAll('self.dfs(', 'dfs(graph, ').replaceAll('self.', 'graph.')}\n\nif __name__ ==`], ['g.max_flow(', 'max_flow(g, ', true]],
  'dfs inside max_flow': [[DFS, ''], ['        # With whole numbers', `${DFS.replace(/^ {4}/gm, '        ').replace('def dfs(self, ', 'def dfs(').replaceAll('self.dfs(', 'dfs(')}\n        # With whole numbers`], ['self.dfs(source', 'dfs(source']],
  'other names': [['capacity', 'cap', true], ['.flow', '.f', true], ['.reverse', '.rev', true], ['g.adj[key].rev()', 'g.adj[key].reverse()']],
  'no list of edges': [['        self.edges = []      # the Edge objects that were added\n', ''], ['        self.edges.append(edge)\n', ''], ['for edge in self.edges:               # a new run forgets the previous one', `for edge in ${ALL}`], ['        for edge in self.edges:\n            if self.visited', `        for edge in ${ALL}\n            if self.visited`], ['in g.edges]', 'in []]', true]],
  'residual() as a method': [['residual = edge.capacity - edge.flow', 'residual = edge.residual()'], ['    def __repr__', '    def residual(self):\n        return self.capacity - self.flow\n\n    def __repr__']],
  'the sink kept in self': [['def dfs(self, u, sink, bottleneck)', 'def dfs(self, u, bottleneck)'], ['if u == sink:', 'if u == self.sink:'], ['self.dfs(source, sink, INF)', 'self.dfs(source, INF)'], ['self.dfs(edge.v, sink, min', 'self.dfs(edge.v, min'], ['        self.searches = 0\n\n', '        self.searches = 0\n        self.sink = sink\n\n']],
  'an index': [['        for edge in self.adj[u]:\n', '        i = -1\n        while i + 1 < len(self.adj[u]):\n            i += 1\n            edge = self.adj[u][i]\n']],
  'visited checked on entry': [['            if residual > 0 and not self.visited[edge.v]:\n', '            if residual > 0:\n'], ['        self.visited[u] = True ', '        if self.visited[u]:\n            return 0\n        self.visited[u] = True ']],
  'no min_cut()': [[cut('    def min_cut', '\n\nif __name__'), ''], [cut('    cut = g.min_cut()', '    # The same edges'), ''], ['cut[0].capacity', 'g.edges[4].capacity']],
};
for (const [what, edits] of Object.entries(others)) {
  const { bad, error, says } = variant(edits);
  eq([error, bad(1), bad(2), bad(3)], [null, undefined, undefined, undefined], `${what}: rules green`);
  ok(says(/^Search 4 sent 3 along S → B → D ~> A → C → T\. D now gets 3 from B instead of A/), `${what}: the searches are found`);
  ok(says(/^The max flow from S to T is 15 again, after only 3 searches instead of 6\./) && says(/^The max flow from S to T is 17, /), `${what}: the runs are compared`);
}
{
  const { error, bad, says } = variant([...'SABCDET'].map((k, n) => [`"${k}"`, String(n), true]));
  eq([error, bad(1), bad(2), bad(3)], [null, undefined, undefined, undefined], 'the vertices 0 … 6: rules green');
  ok(says(/^Search 4 sent 3 along 0 → 2 → 4 ~> 1 → 3 → 6\./), 'the vertices 0 … 6: the searches are found');
}

// Not a recursive search (Q10): the network, and a hint.
{
  const BFS = `    def dfs(self, source, sink, limit):
        via = {source: None}
        queue = [source]
        while queue and sink not in via:
            for edge in self.adj[queue.pop(0)]:
                if edge.capacity > edge.flow and edge.v not in via:
                    via[edge.v] = edge
                    queue.append(edge.v)
        self.visited = {v: v in via for v in self.vertices}
        if sink not in via:
            return 0
        path = []
        edge = via[sink]
        while edge:
            path.append(edge)
            edge = via[edge.u]
        add = min(e.capacity - e.flow for e in path)
        for e in path:
            e.flow += add
            e.reverse.flow -= add
        return add

`;
  const { error, F: V, says } = variant([[DFS, BFS]]);
  eq([error, graphFound(V), V.noRun], [null, true, true], 'BFS: the network is drawn, no search');
  ok(says(/^To see the searches, call a max_flow\(source, sink\) that looks for each path with a dfs that calls itself\.$/), 'BFS: a hint');
  ok(!graphFound(analyse(run('class Graph:\n    def __init__(self, m):\n        self.graph = m\n\ng = Graph([[0, 3], [0, 0]])\n').steps)), 'a matrix is no network');
}

console.log(`ok — ${checks} checks`);
