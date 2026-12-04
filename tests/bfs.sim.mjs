// BFS sim (2026-12-04 BFS design): runs runner.py on the default code with
// CPython, replays the trace through the pure facts module, and checks the
// moments the animation must show — every skip reason, the reset between
// runs, the backward path walk, the missing-start banner, the rules and the
// counters. A variant that marks visited on dequeue must break rule 1.
//   node tests/bfs.sim.mjs          → assertions
//   node tests/bfs.sim.mjs --dump   → one caption per step
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import { DSA_DEFAULT_CODE } from '../src/defaultCode.js';
import { analyse, frameAt, graphFound } from '../src/panels/graphs/bfsFacts.js';

const root = fileURLToPath(new URL('..', import.meta.url));
const py = `
import sys, json
g = {}
exec(open("runner.py", encoding="utf-8").read(), g)
sys.stdout.write(g["__viz_run"](sys.stdin.read()))
`;
const run = (code) => JSON.parse(execFileSync(process.env.PYTHON || 'python', ['-c', py], { cwd: root, input: code, maxBuffer: 1 << 28 }).toString());
const strip = (html) => String(html || '').replace(/<[^>]+>/g, '').replace(/&gt;/g, '>').replace(/&lt;/g, '<').replace(/&amp;/g, '&').replace(/&#39;/g, "'");

const code = DSA_DEFAULT_CODE['graph.bfs'];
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

check(graphFound(F) && F.schema.vCls === 'Vertex' && F.schema.eCls === 'Edge', 'finds Graph → Vertex → Edge by shape');
check(F.schema.visitedAttr === 'visited' && F.schema.distAttr === 'distance' && F.schema.prevAttr === 'previous', 'finds visited / distance / previous');
check(F.calls.filter((c) => c.kind === 'bfs').length === 4 && F.calls.filter((c) => c.kind === 'path').length === 2, '4 BFS calls (A, D, G, Z) and 2 path walks');

// Layout: columns by distance from A, G and H not reached (Q2).
const col = (k) => F.layout.pos.get(frames.at(-1).model.verts.find((v) => v.key === k).oid);
check(col('A').col === 0 && col('B').col === 1 && col('C').col === 1 && col('D').col === 2 && col('E').col === 2 && col('F').col === 3, 'columns: A | B C | D E | F');
check(col('G').unreached && col('H').unreached, 'G and H in the not-reached area');

// Building (Q1).
check(has(/^add vertex A — no edges yet/) && has(/^add edge A → B\./) && has(/^add edge F → F: a self-loop/), 'build captions: vertex, edge, self-loop');

// The run from A (Q3, Q4).
check(has(/^BFS from A: start clean — reset\(\)/), 'first run: reset caption');
check(has(/^start at A: mark it visited, distance 0/), 'start caption');
check(has(/^serve A from the front of the queue \(front 0 → 1\): distance 0\. Check its 2 edges in order: A → B, A → C/), 'serve caption names the edges in order');
check(has(/^A → B: B not visited yet → mark visited, distance 0 \+ 1 = 1, previous = A, enqueue\..*add_edge order/), 'first discovery carries the edge-order note');
check(has(/^C → D: D is already in the queue \(found via B\), skip/), 'skip: already queued');
check(has(/^E → A: A was already served \(distance 0\), skip/), 'skip: already served');
check(has(/^E → F: F is already in the queue \(found via D\), skip/), 'skip: F already queued');
check(has(/^F → F: a self-loop — F is its own neighbour/), 'skip: self-loop');
check(has(/^queue empty → BFS from A is done\. Served 6 vertices, checked 9 edges.*O\(V \+ E\).*Never reached from A: G, H/), 'done summary: counts, O(V + E), never reached');

const fromA = frames.filter((f) => f && f.queue && f.queue.items[0] && f.queue.items[0].key === 'A');
const lastA = fromA.at(-1);
check(lastA.queue.items.map((q) => `${q.key}${q.dist}`).join(' ') === 'A0 B1 C1 D2 E2 F3', 'queue strip holds A0 B1 C1 D2 E2 F3');
check(fromA.some((f) => f.queue.items.some((q) => q.served)) && lastA.queue.items.every((q) => q.served), 'served slots marked left of front');
check(any((f) => [...f.states.values()].includes('current') && [...f.states.values()].includes('queued') && [...f.states.values()].includes('served')), 'vertex states current / queued / served');
check(any((f) => [...f.edgeMarks.values()].includes('skip')) && any((f) => [...f.edgeMarks.values()].includes('check')), 'edge marks: check and skip');
check(any((f) => [...f.edgeMarks.values()].filter((x) => x === 'tree').length === 5), 'five discovery edges form the BFS tree from A');
check(any((f) => f.table.some((r) => r.edges.some((e) => e.checking))), 'table highlights the edge being checked');
check(any((f) => f.table.some((r) => r.changed && r.changed.has('distance'))), 'table highlights a changed distance');
check(frames.every((f) => !f || !f.rules || f.rules.every((r) => r.ok)), 'rules 1–3 stay green on the default code');
check(any((f) => f.counters && f.counters.served === 6 && f.counters.checked === 9 && f.counters.qPeak === 2), 'counters: served 6, checked 9, peak queue 2');

// Path walks (Q10).
check(has(/^walk back from F along previous: path = \[F\]\. F\.previous is D\./) && has(/path = \[F, D, B, A\]\. A\.previous is None — that is the start, stop/), 'path_to walks back along previous');
check(has(/^reverse: the walk went F → start/) && has(/^shortest path to F: A → B → D → F — 3 edges/), 'reverse, then the shortest path');
check(any((f) => f.path && f.path.oids.length === 4 && [...f.edgeMarks.values()].filter((x) => x === 'path').length === 3), 'path links highlighted');
check(has(/^G was never discovered by the last BFS, so there is no path|^path to G: G was never discovered/), 'path to G: no path');

// Later runs (Q9, Q11).
check(has(/^new BFS from D: forget the last run — reset\(\)/), 'second run: reset caption');
check(any((f) => f.dimCols && f.startOid && f.model.byOid.get(f.startOid).key === 'D'), 'run from D dims the column labels, D ringed');
check(any((f) => f.dimCols && f.model.byOid.get(f.startOid).key === 'G' && f.badges.get(f.startOid) === 0), 'run from G: G ringed with d=0');
check(has(/^queue empty → BFS from D is done\. Served 2 vertices/) && has(/^queue empty → BFS from G is done\. Served 7 vertices/), 'runs from D and G finish');

// Missing start (Q12).
check(has(/^bfs\(Z\): Z is not in g\.vertices → ValueError/), 'missing start: caption names ValueError');
check(any((f) => f.banner === 'Z is not in g.vertices (keys: A–H)'), 'missing start: banner with the keys');
const zFrame = frames.at(-1);
check([...zFrame.states.values()].filter((s) => s === 'served').length === 7, 'after the error the run from G keeps its colours');

// The classic bug: marking visited when served, not when queued (Q6).
const buggy = code.replace(
  `                if not neighbour.visited:
                    neighbour.visited = True
                    neighbour.distance = current.distance + 1`,
  `                if not neighbour.visited:
                    neighbour.distance = current.distance + 1`).replace(
  `            front += 1
            order.append(current.key)`,
  `            front += 1
            current.visited = True
            order.append(current.key)`);
assert.notEqual(buggy, code, 'bug variant applied');
const BF = analyse(run(buggy).steps);
const bf = BF.recs.map((_, i) => frameAt(BF, i));
check(bf.some((f) => f && f.rules && f.rules[0].ok === false && /D is in it twice|F is in it twice/.test(f.rules[0].text)), 'bug variant: rule 1 turns red naming the duplicate');
check(bf.some((f) => f && f.queue && f.queue.items.some((q) => q.dup)), 'bug variant: duplicate outlined in the queue');

console.log(`ok — ${passed} checks`);
