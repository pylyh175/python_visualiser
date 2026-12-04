// DFS sim (2026-12-04 DFS design): runs runner.py on the default code with
// CPython, replays the trace through the pure facts module, and checks the
// moments the animation must show — the four edge kinds and their reasons,
// enter / backtrack / dead end, the times nesting, the reset between runs,
// the forest, the path walk against the shortest route, the missing-start
// banner, the rules and the counters. A variant that marks visited too late
// must break rule 1 and stop the runaway recursion with a banner.
//   node tests/dfs.sim.mjs          → assertions
//   node tests/dfs.sim.mjs --dump   → one caption per step
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import { DSA_DEFAULT_CODE } from '../src/defaultCode.js';
import { analyse, frameAt, graphFound } from '../src/panels/graphs/dfsFacts.js';

const root = fileURLToPath(new URL('..', import.meta.url));
const py = `
import sys, json
g = {}
exec(open("runner.py", encoding="utf-8").read(), g)
sys.stdout.write(g["__viz_run"](sys.stdin.read()))
`;
const run = (code) => JSON.parse(execFileSync(process.env.PYTHON || 'python', ['-c', py], { cwd: root, input: code, maxBuffer: 1 << 28 }).toString());
const strip = (html) => String(html || '').replace(/<[^>]+>/g, '').replace(/&gt;/g, '>').replace(/&lt;/g, '<').replace(/&amp;/g, '&').replace(/&#39;/g, "'").replace(/&quot;/g, '"');

const code = DSA_DEFAULT_CODE['graph.dfs'];
const trace = run(code);
assert.equal(trace.error, null, 'default code runs cleanly');
const F = analyse(trace.steps);
const frames = trace.steps.map((_, i) => frameAt(F, i));

if (process.argv.includes('--dump')) {
  let last = '';
  frames.forEach((f, i) => {
    const c = f ? strip(f.caption) : '(no graph yet)';
    if (c !== last) console.log(String(i).padStart(4), `L${trace.steps[i].line}`, c);
    last = c;
  });
  process.exit(0);
}

let passed = 0;
const check = (cond, msg) => { assert.ok(cond, msg); passed++; console.log(`  ✓ ${msg}`); };
const caps = frames.map((f) => (f ? strip(f.caption) : ''));
const has = (re) => caps.some((c) => re.test(c));
const any = (pred) => frames.some((f) => f && pred(f));
const vOid = (f, k) => f.model.verts.find((v) => v.key === k).oid;
const eOf = (f, a, z) => f.model.verts.find((v) => v.key === a).edges.find((e) => e.to === vOid(f, z)).id;
const fin = frames.at(-1);

check(graphFound(F) && F.schema.vCls === 'Vertex' && F.schema.eCls === 'Edge', 'finds Graph → Vertex → Edge by shape');
check(F.schema.discAttr === 'discovered' && F.schema.finAttr === 'finished' && F.schema.kindAttr === 'kind' && F.schema.visitedAttr === 'visited', 'finds visited / discovered / finished / kind');
const dfsCalls = F.calls.filter((c) => c.kind === 'dfs');
check(dfsCalls.length === 4 && dfsCalls.map((c) => c.fn).join() === 'dfs,dfs,dfs_all,dfs' && F.calls.filter((c) => c.kind === 'path').length === 2, '4 runs (dfs A, dfs E, dfs_all, dfs Z) and 2 path walks');

// Layout: columns by DFS-tree depth from A (Q2).
const pos = (k) => F.layout.pos.get(vOid(fin, k));
check(pos('A').col === 0 && pos('B').col === 1 && pos('C').col === 2 && pos('D').col === 3 && pos('E').col === 1 && pos('F').col === 2, 'columns: A | B E | C F | D');
check(pos('A').row === 0 && pos('D').row === 0 && pos('E').row === 1 && pos('F').row === 1, 'the A–B–C–D chain on row 0, E–F below');
check(pos('G').unreached && pos('H').unreached, 'G and H in the not-reached area');

// Building (Q1) and reset (Q15).
check(has(/^add vertex A — no edges yet/) && has(/^add edge D → D: a self-loop/), 'build captions');
check(has(/^DFS from A: start clean — reset\(\)/) && has(/^new DFS from E: forget the last run — reset\(\)/), 'reset captions, first and later run');

// Entering, the four kinds, backtracking (Q3–Q5, Q17).
check(has(/^start at A: mark it visited, discovered = 1\. Its 2 edges in order: A → B, A → E/), 'start caption with the edge order');
check(has(/^enter B \(call depth 2\): .*DFS goes deep first/), 'first deeper enter carries the deep-first note');
check(has(/^A → B: B not visited yet → tree edge\. previous = A, go deeper: dfs_visit\(B\)/), 'tree edge caption');
check(has(/^C → A: A is still on the call stack \(an ancestor of C\) → back edge: a cycle A → B → C → A/), 'back edge caption names the cycle');
check(has(/^D → D: a self-loop — D is the vertex being visited.*back edge: the smallest cycle/), 'self-loop is a back edge');
check(has(/^B → D: D is finished and was discovered after B \(4 > 2\): it is below B in the DFS tree, reached via C → forward edge/), 'forward edge caption with times');
check(has(/^E → C: C is finished and was discovered before E \(3 < 8\), in another branch → cross edge/), 'cross edge caption with times');
check(has(/^F has no edges: a dead end → finished at 10, back to E \(E has no edges left\)/), 'dead end caption');
check(has(/^C: all 2 edges done → finished at 6, back to B \(B's next edge: B → D\)/), 'finish caption names the next edge of the parent');
check(has(/^back in B from C \(C finished at 6\): 1 of 2 edges checked — next B → D/), 'back-in caption after a return');
check(has(/^tree 1 is done: \[A, B, C, D, E, F\]\. Keep looking/), 'forest: tree 1 done');
check(has(/^A: all 2 edges done → finished at 12, back to dfs\(\): the search is over/), 'root finish');
check(has(/^DFS from A is done\. Entered 6 vertices, checked 9 edges.*O\(V \+ E\)\. 5 tree · 2 back · 1 forward · 1 cross\. Back edges mean a cycle: C → A, D → D\. Never reached from A: G, H/), 'done summary: counts, kinds, cycles, never reached');

const doneA = frames.find((f, i) => f && /^DFS from A is done/.test(caps[i]));
const kindsA = ['A>B', 'A>E', 'B>C', 'B>D', 'C>A', 'C>D', 'D>D', 'E>C', 'E>F'].map((p) => doneA.edgeMarks.get(eOf(doneA, ...p.split('>'))));
check(kindsA.join() === 'tree,tree,tree,forward,back,tree,back,cross,tree', 'edge marks after the run: tree / back / forward / cross');
check(['A', 'B', 'C', 'D', 'E', 'F'].map((k) => `${doneA.badges.get(vOid(doneA, k)).d}/${doneA.badges.get(vOid(doneA, k)).f}`).join(' ') === '1/12 2/7 3/6 4/5 8/11 9/10', 'badges d/f: 1/12 2/7 3/6 4/5 8/11 9/10');
check(doneA.timeline.tokens.join(' ') === '(A (B (C (D D) C) B) (E (F F) E) A)', 'timeline (A (B (C (D D) C) B) (E (F F) E) A)');
check(doneA.order.trees.length === 1 && doneA.order.trees[0].join('') === 'ABCDEF', 'visit order A B C D E F');
check(any((f) => f.stack && f.stack.items.map((s) => s.key).join('') === 'ABCD'), 'stack strip A › B › C › D');
check(any((f) => [...f.states.values()].includes('current') && [...f.states.values()].includes('active') && [...f.states.values()].includes('finished')), 'vertex states current / on the stack / finished');
check(any((f) => [...f.edgeMarks.values()].includes('check')), 'the edge being checked is marked');
check(any((f) => f.table.some((r) => r.edges.some((e) => e.checking))), 'table highlights the edge being checked');
check(any((f) => f.table.some((r) => r.changed && r.changed.has('finished'))), 'table highlights a changed finished time');
check(frames.every((f) => !f || !f.rules || f.rules.every((r) => r.ok)), 'rules 1–3 stay green on the default code');
check(any((f) => f.counters && f.counters.entered === 6 && f.counters.checked === 9 && f.counters.maxDepth === 4), 'counters: entered 6, checked 9, deepest stack 4');

// Path walk against the shortest route (Q12).
check(has(/^walk back from D along previous: path = \[D\]\. D\.previous is C\./), 'path_to walks back along previous');
check(has(/^DFS path to D: A → B → C → D \(3 edges\), the way the DFS tree went\. The shortest has 2 edges \(A → B → D\): DFS does not find shortest paths/), 'DFS path compared with the shortest');
check(any((f) => f.path && f.path.shortest && [...f.edgeMarks.values()].filter((x) => x === 'route').length === 3 && [...f.edgeMarks.values()].includes('short')), 'route and the faint shorter route marked');
check(has(/^G was never reached by the last DFS, so there is no path|^path to G: G was never reached/), 'path to G: no path');

// Later runs (Q11, Q15, Q16).
check(any((f) => f.dimCols && f.startOids.has(vOid(f, 'E'))), 'run from E dims the column labels, E ringed');
check(has(/^DFS from E is done\. Entered 6 vertices.*5 tree · 3 back · 1 forward · 0 cross/) && has(/^B → C: C is still on the call stack/), 'run from E: B → C is now a back edge');
check(has(/^new DFS forest: forget the last run — reset\(\)/), 'forest reset caption');
check(has(/^G was not reached yet → start tree 2 of the forest at G/) && has(/^H was not reached yet → start tree 3 of the forest at H/), 'forest: new trees at G and H');
check(has(/^B is already in tree 1 — skip it/), 'forest: skip a vertex already in a tree');
check(has(/^G → A: A is finished and was discovered before G \(1 < 13\), in another branch → cross edge/), 'forest: G → A is a cross edge');
check(has(/^DFS forest done: 3 trees — \[A, B, C, D, E, F\], \[G\], \[H\] — cover all 8 vertices/), 'forest summary');
check(any((f) => f.startOids.size === 3), 'forest: all three roots ringed');

// Missing start.
check(has(/^dfs\(Z\): Z is not in g\.vertices → ValueError/), 'missing start: caption names ValueError');
check(fin.banner === 'Z is not in g.vertices (keys: A–H)', 'missing start: banner with the keys');
check([...fin.states.values()].filter((s) => s === 'finished').length === 8, 'after the error the forest keeps its colours');

// The classic bug: visited marked on the way out (Q9, Q18).
const buggy = code
  .replace('        current.visited = True\n        self.clock += 1\n        current.discovered', '        self.clock += 1\n        current.discovered')
  .replace('        # Leave: every edge is done, so backtrack to the caller.\n', '        current.visited = True\n        # Leave: every edge is done, so backtrack to the caller.\n');
assert.notEqual(buggy, code, 'bug variant applied');
const bt = run(buggy);
check(bt.stopped === true, 'bug variant: the runner stops the runaway recursion');
const BF = analyse(bt.steps);
const bf = BF.recs.map((_, i) => frameAt(BF, i));
check(bf.some((f) => f && f.rules && f.rules[0].ok === false && /A was entered again/.test(f.rules[0].text)), 'bug variant: rule 1 turns red naming A');
check(bf.some((f) => f && /^enter A again — A is already on the call stack, but A\.visited is still False/.test(strip(f.caption))), 'bug variant: caption explains the second enter');
const bl = bf.at(-1);
check(bl.stack && bl.stack.depth > 12 && bl.stack.items.some((s) => s.fold) && bl.stack.items.some((s) => s.dup), 'bug variant: the stack strip folds and marks duplicates');
check(/^The trace stopped at \d+ nested calls: A was entered again before it was marked visited/.test(bl.banner || ''), 'bug variant: banner names the cause');

console.log(`ok — ${passed} checks`);
