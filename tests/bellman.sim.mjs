// Bellman-Ford sim (2026-12-07 Bellman-Ford design): runs runner.py on the
// default code with CPython, replays the trace through the pure facts module,
// and checks the moments the animation must show — the rounds, every outcome
// of a check, news that comes too late or in time, the last check, the path,
// the negative cycle, the source out of its reach, the missing vertex. Variants
// (too few rounds, a misplaced break, the comparison turned round, pred
// forgotten, no check for a negative cycle …) must break the rules they break;
// other ways to write it must not.
//   node tests/bellman.sim.mjs          → assertions
//   node tests/bellman.sim.mjs --dump   → one caption per step
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import { DSA_DEFAULT_CODE } from '../src/defaultCode.js';
import { state } from '../src/state.js';
import mode from '../src/panels/graphs/bellman.js';

const { analyse, frameAt, graphFound } = mode.facts;
const root = fileURLToPath(new URL('..', import.meta.url));
const py = `
import sys, json
g = {}
exec(open("runner.py", encoding="utf-8").read(), g)
sys.stdout.write(g["__viz_run"](sys.stdin.read()))
`;
const run = (code) => JSON.parse(execFileSync(process.env.PYTHON || 'python', ['-c', py], { cwd: root, input: code, maxBuffer: 1 << 28 }).toString());
const strip = (html) => String(html || '').replace(/<[^>]+>/g, '').replace(/&gt;/g, '>').replace(/&lt;/g, '<').replace(/&amp;/g, '&').replace(/&#39;/g, "'").replace(/&quot;/g, '"');

const code = DSA_DEFAULT_CODE['graph.bellman-ford'].replace(/\r\n/g, '\n');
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
const marked = (f, mark) => f.model.edges.filter((e) => f.edgeMarks.get(e.id) === mark).map((e) => e.u[1] + e.v[1]).sort().join(' ');
const SIGN = { wait: '', rest: '~', now: '▲', taken: '✓', yes: '✓', no: '✗', far: '–', bad: '!' };
const roundsOf = (f) => f.rounds.items.map((x) => `${x.id}${x.n === null ? '' : `+${x.n}`}${SIGN[x.state]}`).join(' ');
const edgesOf = (f) => f.edges.map((e) => e.u + e.v + SIGN[e.state]).join(' ');
const rows = (f) => f.table.rows.map((r) => `${r.label}: ${r.cells.map((c) => c.txt).join(' ')}`);
const pred = (f) => f.table.pred.cells.map((c) => c.txt).join(' ');
const lit = (f, cls) => f.table.rows.flatMap((r) => r.cells.filter((c) => c.cls.split(' ').includes(cls)).map((c) => `${r.label} ${c.id.slice(-1)}`)).join(', ');
const badges = (f) => [...f.badges].map(([o, b]) => o[1] + mode.draw.badgeText(b).replace('d=', '')).join(' ');
const states = (f, s) => [...f.states].filter(([, x]) => x === s).map(([o]) => o[1]).join('');
const classed = (f, cls) => [...f.vclass].filter(([, c]) => c.split(' ').includes(cls)).map(([o]) => o[1]).join('');

// Detection and layout (Q2).
ok(graphFound(F), 'graph found');
eq(F.calls.filter((c) => c.kind === 'run').map((c) => c.args[0]), ['A', 'A', 'A', 'F', 'Z'], 'five runs');
eq(F.calls.filter((c) => c.kind === 'path').length, 2, 'two paths');
eq([...F.layout.pos].map(([o, p]) => `${o[1]}${p.col}`).sort().join(' '), 'A0 B2 C1 D3 E4 F5', 'a column per edge on the cheapest path');
eq([...F.layout.pos].filter(([, p]) => p.unreached).map(([o]) => o[1]), ['F'], 'F apart');
eq([0, 1, 4].map((c) => mode.draw.colLabel(c)), ['source', '1 edge', '4 edges'], 'column labels');
eq(mode.draw.colNote(frames[F.first]), 'columns: edges on the cheapest path from A', 'what the columns mean');
ok(frames.every((f) => !f || f.layout === F.layout), 'no vertex ever moves');

// Building (Q1).
at(/^add edge D → E \(weight −6\): a negative weight is fine, as long as no cycle costs less than 0\.$/);
at(/^add edge B → B \(weight 3\): a self-loop, never better than staying put\.$/);
at(/^add edge A → C \(weight 5\): it closes a cycle, A → C → B → D → A, which costs exactly 0\. That is fine\.$/);

// The start values (Q1, Q3).
const start = at(/^Bellman-Ford finds the cheapest path from A to every vertex, negative weights included\.$/);
eq([frames[start].table, roundsOf(frames[start]), frames[start].startOid], [null, '1 2 3 4 5 check', 'vA'], 'no table, no round yet; A ringed');
at(/^every vertex starts at ∞: no path to it is known yet\.$/);
const ready = at(/^Only A is reached, for 0\. A cheapest path never needs a vertex twice, so with 6 vertices it has at most 5 edges: 5 rounds will do\.$/);
eq([rows(frames[ready]), pred(frames[ready])], [['start: 0 ∞ ∞ ∞ ∞ ∞'], '– – – – – –'], 'the start row');
eq([states(frames[ready], 'queued'), badges(frames[ready])], ['A', 'A0 B∞ C∞ D∞ E∞ F∞'], 'only A reached');

// Rounds and the two strips (Q4).
const r1 = at(/^Round 1 of 5: check all 9 edges in turn\. Is going to u, then along the edge to v, cheaper\?$/);
eq([roundsOf(frames[r1]), edgesOf(frames[r1])], ['1+0▲ 2 3 4 5 check', 'DE DA BD BB CB AC AB AE FE'], 'round 1, edges in the order of the code');
const r2 = at(/^Round 2 of 5: all 9 edges once more\. What round 1 changed may help others now\.$/);
eq(rows(frames[r2]), ['start: 0 ∞ ∞ ∞ ∞ ∞', 'round 1: 0 4 5 ∞ 7 ∞', 'now: 0 4 5 ∞ 7 ∞'], 'a row per round, and the one in progress');
eq([roundsOf(frames[r2]), edgesOf(frames[r2])], ['1+3✓ 2+0▲ 3 4 5 check', 'DE DA BD BB CB AC AB AE FE'], 'the marks are cleared');
at(/^Round 1 is done: 3 changes \(C, B and E\)\. Cheapest paths of up to 1 edge are now found, so A and C are sure to be right\.$/);
at(/^Round 4 is done: 1 change \(E\)\. Cheapest paths of up to 4 edges are now found, so A, B, C, D and E are sure to be right\.$/);
at(/^Round 5 changed nothing\. No edge helps any more, so none ever will\.$/);

// Every outcome of a check, with its sum (Q5, Q6).
at(/^D → E: D is not reached yet \(∞\), so this edge cannot help now\.$/);
at(/^F → E: F cannot be reached from A \(∞\), so this edge cannot help\.$/);
const ac = at(/^A → C: 0 \+ 5 = 5 < ∞: the first path to C\.$/);
eq([marked(frames[ac], 'check'), marked(frames[ac], 'tree'), lit(frames[ac], 'bl-t'), lit(frames[ac], 'bl-from')], ['AC', '', 'now C', 'now A'], 'the edge and the cell in question amber');
eq([edgesOf(frames[ac]), classed(frames[ac], 'bl-end')], ['DE– DA– BD– BB– CB– AC▲ AB AE FE', 'AC'], 'the edges so far; both ends');
at(/^dist\[C\] = 5, the cheapest so far\.$/, ac);
at(/^pred\[C\] = A: the way to C now comes from A\.$/, ac);
const cb = at(/^C → B: 5 − 3 = 2 < 4: cheaper than from A\. Dijkstra would have called B final at 4, before looking at this edge\.$/);
eq([marked(frames[cb], 'check'), marked(frames[cb], 'tree'), badges(frames[cb])], ['CB', 'AB AC AE BD', 'A0 B4 C5 D6 E7 F∞'], 'not changed yet');
const set = at(/^pred\[B\] = C: the way to B now comes from C\.$/, cb);
eq([marked(frames[set], 'dropped'), marked(frames[set], 'tree'), badges(frames[set])], ['AB', 'AC AE BD', 'A0 B4→2 C5 D6 E7 F∞'], 'the edge it replaced dashed, the drop in the badge');
eq([rows(frames[set]).pop(), lit(frames[set], 'bl-new'), lit(frames[set], 'bl-won'), classed(frames[set], 'bl-won')], ['now: 0 4→2 5 6 7 ∞', 'now B', 'now B, now D', 'BD'], 'changed cells green until the round ends');
eq(caps.filter((c, i) => /Dijkstra would have/.test(c) && c !== caps[i - 1]).length, 3, 'Dijkstra: once a run from A');
at(/^D → E: 6 − 6 = 0 < 7: cheaper than from A\.$/);
at(/^B → D: 2 \+ 2 = 4 < 6: cheaper, because B itself got cheaper\.$/);
at(/^A → C: 0 \+ 5 = 5\. C already comes this way, so nothing changes\.$/);
at(/^A → B: 0 \+ 4 = 4 > 2: longer, so B stays 2\.$/);
at(/^B → B: 4 \+ 3 = 7 > 4: a self-loop, no better than staying at B\.$/);
at(/^D → A: 6 − 4 = 2 > 0: back at the source, a round trip\. Staying there costs 0\.$/);
at(/^D → A: 4 − 4 = 0, back at the source for nothing: a cycle that costs 0\. That is fine, only less than 0 is not\.$/);

// News that comes too late in round 1 … (Q6)
at(/^C now costs 5: A → C\. Too late for C → B: already checked in this round, so B must wait for the next\.$/);
at(/^B now costs 2: A → C → B\. Too late for B → D in this round\.$/);
const stale = at(/^E now costs 0\.$/);
ok(stale < at(/^E now costs −2: A → C → B → D → E\.$/), 'a way that has got cheaper meanwhile is not shown as the one that costs 0');

// The last check, and the end of the run (Q4, Q10).
const final = at(/^One last check of every edge\. If one still helps now, going round in a cycle keeps getting cheaper: a negative cycle\.$/);
eq(roundsOf(frames[final]), '1+3✓ 2+2✓ 3+2✓ 4+1✓ 5+0✓ check▲', 'all rounds done');
const ab = at(/^A → B: 0 \+ 4 = 4, no better than 2: this edge no longer helps\.$/);
eq([lit(frames[ab], 'bl-t'), edgesOf(frames[ab])], ['round 5 B', 'DE✗ DA✗ BD✗ BB✗ CB✗ AC✗ AB▲ AE FE'], 'it reads the last row');
at(/^No edge helps any more, so every cost is right: A 0, B 2, C 5, D 4, E −2, F ∞\.$/);
const end = at(/^Bellman-Ford is done: 5 rounds × 9 edges = 45 checks, 8 improvements → O\(V · E\)\. F cannot be reached from A \(∞\)\. Dijkstra is faster, but a negative weight like D → E \(−6\) can break it\.$/);
eq(rows(frames[end]), ['start: 0 ∞ ∞ ∞ ∞ ∞', 'round 1: 0 4 5 ∞ 7 ∞', 'round 2: 0 2 5 6 7 ∞', 'round 3: 0 2 5 4 0 ∞', 'round 4: 0 2 5 4 −2 ∞', 'round 5: 0 2 5 4 −2 ∞'], 'the textbook table');
eq([pred(frames[end]), marked(frames[end], 'tree'), states(frames[end], 'served'), classed(frames[end], 'dj-tent')], ['– C A B D –', 'AC BD CB DE', 'ABCDE', ''], 'the preds green, the badges solid');
ok(frames.slice(start, end).every((f) => !states(f, 'served')), 'nothing is final before the end');

// The paths (Q9).
const walk = at(/^path_to\(E\): pred\[D\] says B\.$/);
eq([marked(frames[walk], 'route'), frames[walk].path], ['BD DE', { oids: ['vB', 'vD', 'vE'], walk: 'vB' }], 'backwards along pred');
at(/^path_to\(E\): A has no pred: it is the source\. Now turn the list round\.$/);
const path = at(/^path_to\(E\): A → C → B → D → E: 5 − 3 \+ 2 − 6 = −2\.$/);
eq(marked(frames[path], 'route'), 'AC BD CB DE', 'the path white');
const none = at(/^path_to\(F\): dist\[F\] is ∞, so there is no path and it returns None\.$/);
eq([frames[none].path, lit(frames[none], 'bl-t')], [null, 'round 5 F'], 'its ∞ lit');

// The same edges the other way round: … in time (Q4, Q6, Q10).
const turned = at(/^the edges are now in the reverse order: the same graph, but each round checks them in this order\.$/);
eq(edgesOf(frames[turned]), 'FE AE AB AC CB BB BD DA DE', 'the strip is reversed too');
at(/^B now costs 2: A → C → B\. In time for B → D, still to come in this round\.$/, turned);
const again = at(/^Bellman-Ford is done: 2 rounds × 9 edges = 18 checks, 6 improvements → O\(V · E\)\. Same answer, 2 rounds instead of 5: the order of the edges changes the number of rounds, never the costs\.$/);
eq(roundsOf(frames[again]), '1+6✓ 2+0✓ 3~ 4~ 5~ check✓', 'rounds not needed fade');
at(/^Round 2 changed nothing\. No edge helps any more, so none ever will: the rounds left can be skipped\.$/, turned);

// The negative cycle (Q8).
at(/^add edge D → C \(weight 0\): it closes a negative cycle, D → C → B → D, which costs −1\.$/);
const neg = at(/^The way to C now starts at C itself: C → B → D → C costs −1\. A negative cycle: every lap is cheaper still, so there is no cheapest path\.$/);
eq([roundsOf(frames[neg]), pred(frames[neg])], ['1+7▲ 2 3 4 5 check', '– C D B D –'], 'as soon as the preds go round: in round 1');
eq([marked(frames[neg], 'back'), marked(frames[neg], 'check'), classed(frames[neg], 'bl-neg')], ['BD CB DC', '', 'BCD'], 'the cycle red');
ok(!marked(frames[neg - 1], 'back'), 'not before');
eq(frames[neg].rules.map((r) => r.ok), [true, null, null], 'rules 2 and 3 pause');
const lap = at(/^C → B: 4 − 3 = 1 < 2: another lap of the negative cycle, 1 cheaper\.$/);
eq([marked(frames[lap], 'check'), marked(frames[lap], 'back')], ['CB', 'BD DC'], 'the edge in hand amber again');
at(/^D → A: 3 − 4 = −1 < 0: even A, the source, seems to get cheaper\. \(not a real cost: it goes round the negative cycle\)$/);
at(/^Round 2 is done: 5 changes \(B, D, A, E and C\)\. But with a negative cycle the costs mean nothing\.$/);
const still = at(/^C → B: 0 − 3 = −3 < −2: this edge still helps after 5 rounds, which only a negative cycle can do\.$/);
eq([lit(frames[still], 'bl-bad'), edgesOf(frames[still])], ['round 5 B', 'FE– AE✗ AB✗ AC✗ CB! BB BD DA DE DC'], 'red in the table and the strip');
const fail = at(/^bellman_ford\(A\) raises ValueError: every lap of C → B → D → C costs −1, so paths that meet it have no cheapest\.$/);
eq([frames[fail].banner, roundsOf(frames[fail]), states(frames[fail], 'served')], ['bellman_ford() raised ValueError: the cycle C → B → D → C costs −1', '1+7✓ 2+5✓ 3+5✓ 4+5✓ 5+5✓ check!', ''], 'banner; nothing is final');

// From F, out of its reach (Q10); Z is not there.
const f0 = at(/^Bellman-Ford finds the cheapest path from F to every vertex/);
eq([frames[f0].table, frames[f0].dimCols, frames[f0].startOid], [null, true, 'vF'], 'the old costs are gone; the columns are for A');
const harmless = at(/^Bellman-Ford is done: 2 rounds × 10 edges = 20 checks, 1 improvement → O\(V · E\)\. A, B, C and D cannot be reached from F \(∞\)\. So the negative cycle C → B → D → C does no harm\.$/);
eq([marked(frames[harmless], 'back'), marked(frames[harmless], 'tree')], ['', 'FE'], 'nothing red');
at(/^is Z in the graph\?$/);
const last = frames[frames.length - 1];
eq([last.banner, caps[caps.length - 1]], ['Z is not in g.vertices (keys: A, B, C, D, E, F)', 'bellman_ford(Z): Z is not in g.vertices → ValueError.'], 'missing-vertex banner');

// Rules green throughout (Q7).
ok(frames.every((f) => !f || !f.rules || f.rules.every((r) => r.ok !== false)), 'no rule red on any step of the default code');
eq(frames[end].rules.map((r) => `${r.n} ${r.ok} ${r.text}`), ['1 true every edge, every round', '2 true no edge helps any more', '3 true pred leads back to A'], 'three rules');
eq(frames[cb].rules[1].text, 'round k: paths of k edges', 'rule 2 during the rounds');

// Clicks (Q11).
const click = (sel, data, i) => { state.idx = i; return mode.draw.clicks[sel](frames[i], { dataset: data }); };
eq([click('[data-round]', { round: '2' }, start), click('[data-round]', { round: 'check' }, start)], [r2, final], 'a round: its start, from before it too');
const eAB = frames[r1].model.edges.find((e) => e.u === 'vA' && e.v === 'vB').id;
eq([click('[data-edge]', { edge: eAB }, cb), click('[data-edge]', { edge: eAB }, end)].map((i) => [i > cb, caps[i]]), [[true, 'A → B: 0 + 4 = 4 > 2: longer, so B stays 2.'], [false, 'A → B: 0 + 4 = 4 < ∞: the first path to B.']], 'an edge: its next check, then the first again');
state.idx = cb;
eq(caps[mode.draw.jumpEdge(frames[cb], eAB)], 'A → B: 0 + 4 = 4 > 2: longer, so B stays 2.', 'the edge in the graph likewise');
eq([caps[mode.draw.jumpVertex(frames[cb], 'vE')], caps[click('[data-cell]', { cell: 'now|vE' }, cb)]], ['dist[E] = 0, the cheapest so far.', 'dist[E] = 0, the cheapest so far.'], 'a vertex or a cell in progress: its next change');
eq([caps[click('[data-cell]', { cell: '3|vE' }, end)], caps[click('[data-cell]', { cell: '2|vE' }, end)], frames[click('[data-cell]', { cell: '0|vA' }, end)].badges.get('vA').d], ['dist[E] = 0, the cheapest so far.', 'dist[E] = 7, the cheapest so far.', '0'], 'an older cell: where it was set');

// What the strips and the table say in HTML.
const html = mode.strips(frames[set]) + mode.side(frames[set]);
ok(html.includes('data-round="check"') && html.includes(`data-edge="${eAB}"`) && html.includes('data-cell="1|vB"') && html.includes('4→2'), 'strips and table');

// Wrong code (Q7).
const variant = (edits) => {
  let c = code;
  for (const [a, z, all] of edits) { assert.ok(c.includes(a), `variant edit: ${a}`); c = all ? c.replaceAll(a, z) : c.replace(a, z); }
  const t = run(c), V = analyse(t.steps);
  const fr = t.steps.map((_, i) => frameAt(V, i));
  const cp = fr.map((f) => (f ? strip(f.caption) : ''));
  return { fr, error: t.error, bad: (n) => fr.map((f) => f?.rules?.find((r) => r.n === n && r.ok === false)?.text).find(Boolean), says: (re) => cp.some((x) => re.test(x)) };
};
const cut = (a, z) => code.slice(code.indexOf(a), code.indexOf(z, code.indexOf(a)));
const LOOP = cut('        for k in range(1, n):', '        # Unless that cycle');
const INNER = cut('            for edge in self.edges:\n                new_dist', '            if not changed');
const FINAL = cut('        for edge in self.edges:\n            if dist[edge.u] + edge.w <', '        return dist');
const NO_PATHS = [cut('    print("path A -> E', '    # The same edges'), ''];
{
  const { bad } = variant([['range(1, n)', 'range(1, n - 1)']]);
  eq(bad(1), 'every edge, every round — only 4 of 5 rounds, and the last one still changed something', 'a round too few: rule 1 red, though the costs happen to be right');
  ok(!bad(2), 'a round too few: rule 2 green');
}
{
  const { bad, error, says } = variant([['range(1, n)', 'range(1, n - 2)']]);
  ok(/negative cycle/.test(error), 'two rounds too few: a false alarm');
  eq(bad(2), 'no edge helps any more — D → E still does', 'two rounds too few: rule 2 red');
  ok(says(/this edge still helps, so the rounds stopped too early\.$/), 'two rounds too few: said so');
}
{
  const { bad } = variant([['            if not changed:\n                break ', '                if not changed:\n                    break ']]);
  eq(bad(1), 'every edge, every round — round 1 checked 1 of 9', 'break in the inner loop: rule 1 red');
}
{
  const { bad, says } = variant([['if new_dist < dist', 'if new_dist > dist'], NO_PATHS]);
  eq(bad(2), 'round k: paths of k edges — A is ∞ after round 1, but staying there costs 0', 'comparison turned round: rule 2 red');
  ok(says(/^D → A: D is not reached, yet the code changes 0 to ∞\.$/), 'comparison turned round: said so');
}
eq(variant([['if new_dist < dist', 'if new_dist <= dist'], NO_PATHS]).bad(3), 'pred leads back to A — A is the source, yet its pred is D', 'ties taken: rule 3 red');
eq(variant([['new_dist = dist[edge.u] + edge.w', 'new_dist = edge.w']]).bad(2), 'round k: paths of k edges — A is −4 after round 1, but staying there costs 0', 'dist[u] forgotten: rule 2 red');
eq(variant([['        dist[source] = 0\n', '']]).bad(2), 'round k: paths of k edges — A is ∞ after round 1, but staying there costs 0', 'no 0 at the source: rule 2 red');
{
  const { bad } = variant([['                    pred[edge.v] = edge.u\n', ''], NO_PATHS]);
  eq([bad(1), bad(2), bad(3)], [undefined, undefined, 'pred leads back to A — B has none'], 'pred forgotten: rule 3 red only');
}
eq(variant([['pred[edge.v] = edge.u', 'pred[edge.v] = edge.v'], NO_PATHS]).bad(3), 'pred leads back to A — from B it goes round in a circle', 'pred = v: rule 3 red');
eq(variant([[FINAL, '']]).bad(2), 'no edge helps any more — one still does, and the code does not notice the negative cycle', 'no last check: rule 2 red');

// Other ways to write it: green.
const RELAX = '                if dist[edge.u] + edge.w < dist[edge.v]:\n                    dist[edge.v] = dist[edge.u] + edge.w\n                    pred[edge.v] = edge.u\n';
const METHOD = cut('    def bellman_ford', '    def path_to');
const others = {
  'a plain function': [[METHOD, ''], ['if __name__ ==', `${METHOD.replace(/^ {4}/gm, '').replace('(self, source)', '(graph, source)').replaceAll('self.', 'graph.')}
if __name__ ==`], ['g.bellman_ford("', 'bellman_ford(g, "', true]],
  'other names, an index, a guard': [[INNER, '            for j in range(len(self.edges)):\n                e = self.edges[j]\n                if dist[e.u] != INF and dist[e.u] + e.w < dist[e.v]:\n                    dist[e.v] = dist[e.u] + e.w\n                    pred[e.v] = e.u\n                    changed = True\n'], ['dist', 'cost', true], ['pred', 'parent', true]],
  'always n − 1 rounds, unreached skipped': [[LOOP, `        for _ in range(n - 1):\n            for edge in self.edges:\n                if dist[edge.u] == INF:\n                    continue\n${RELAX}`]],
  'a while loop': [[LOOP, `        changed, k = True, 0\n        while changed and k < n - 1:\n            k += 1\n            changed = False\n            for edge in self.edges:\n${RELAX}                    changed = True\n`]],
  'two tables': [[LOOP, '        for k in range(1, n):\n            new = dict(dist)\n            for edge in self.edges:\n                if dist[edge.u] + edge.w < new[edge.v]:\n                    new[edge.v] = dist[edge.u] + edge.w\n                    pred[edge.v] = edge.u\n            dist = new\n            self.dist = dist\n']],
  'the last check as round n': [[LOOP, `        for k in range(1, n + 1):\n            for edge in self.edges:\n                if k == n and dist[edge.u] + edge.w < dist[edge.v]:\n                    raise ValueError("negative cycle")\n${RELAX}`], [FINAL, '']],
  'relax() as a method': [[INNER, '            for edge in self.edges:\n                changed = self.relax(edge.u, edge.v, edge.w) or changed\n'], ['    def path_to', '    def relax(self, u, v, w):\n        if self.dist[u] + w < self.dist[v]:\n            self.dist[v] = self.dist[u] + w\n            self.pred[v] = u\n            return True\n        return False\n\n    def path_to']],
  'one method per round': [[INNER, '            changed = self.relax_all()\n'], ['    def path_to', '    def relax_all(self):\n        changed = False\n        for edge in self.edges:\n            if self.dist[edge.u] + edge.w < self.dist[edge.v]:\n                self.dist[edge.v] = self.dist[edge.u] + edge.w\n                self.pred[edge.v] = edge.u\n                changed = True\n        return changed\n\n    def path_to']],
  'None for a negative cycle': [['                raise ValueError(f"negative cycle: {edge.u} -> {edge.v} still helps")\n', '                return None\n']],
  'the old tables filled in again': [['        dist = {}\n        pred = {}\n        self.dist = dist                  # a new run forgets the previous one\n        self.pred = pred\n', '        dist = self.dist\n        pred = self.pred\n']],
  'lists, the vertices 0 … 5': [...'ABCDEF'].map((k, i) => [`"${k}"`, String(i), true]).concat([['        dist = {}\n        pred = {}\n', '        dist = [INF] * 6\n        pred = [None] * 6\n']]),
  'a function that prints the edges': [['    g.edges.reverse()\n', '    g.edges.reverse()\n    show(g)\n'], ['if __name__ ==', 'def show(g):\n    for e in g.edges:\n        print(e)\n\n\nif __name__ ==']],
};
for (const [name, edits] of Object.entries(others)) {
  const { bad, error, says } = variant(edits);
  eq([error, bad(1), bad(2), bad(3)], [null, undefined, undefined, undefined], `${name}: rules green`);
  ok(!says(/from one vertex to every vertex/), `${name}: nothing else is taken for a run`);
  ok(says(/^bellman_ford\(Z\): Z is not in g\.vertices → ValueError\.$/), `${name}: the source is found`);
  ok(says(/^(C|2) → (B|1): 5 − 3 = 2 < 4: cheaper/) && says(/^Bellman-Ford is done: .* 8 improvements/), `${name}: every check is found`);
}

console.log(`ok — ${checks} checks`);
