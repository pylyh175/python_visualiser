// Kahn sim (2026-12-07 Kahn design): runs runner.py on the default code with
// CPython, replays the trace through the pure facts module, and checks the
// moments the animation must show — the opening scan, every edge removal
// (still waiting / made ready), the serves, the order line and its arcs, the
// three is_valid checks, the cycle with a vertex stuck behind it, the run
// where nothing is ready, the refused edge, the rules and the counters.
// Variants that never reset, that queue a vertex the first time it is reached,
// and that pop from either end of a list must behave as they should.
//   node tests/kahn.sim.mjs          → assertions
//   node tests/kahn.sim.mjs --dump   → one caption per step
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import { DSA_DEFAULT_CODE } from '../src/defaultCode.js';
import { analyse, frameAt, graphFound } from '../src/panels/graphs/kahnFacts.js';

const root = fileURLToPath(new URL('..', import.meta.url));
const py = `
import sys, json
g = {}
exec(open("runner.py", encoding="utf-8").read(), g)
sys.stdout.write(g["__viz_run"](sys.stdin.read()))
`;
const run = (code) => JSON.parse(execFileSync(process.env.PYTHON || 'python', ['-c', py], { cwd: root, input: code, maxBuffer: 1 << 28 }).toString());
const strip = (html) => String(html || '').replace(/<[^>]+>/g, '').replace(/&gt;/g, '>').replace(/&lt;/g, '<').replace(/&amp;/g, '&').replace(/&#39;/g, "'").replace(/&quot;/g, '"');
const replay = (code) => {
  const trace = run(code);
  assert.equal(trace.error, null, 'the code runs cleanly');
  const F = analyse(trace.steps);
  const frames = trace.steps.map((_, i) => frameAt(F, i));
  return { trace, F, frames, caps: frames.map((f) => (f ? strip(f.caption) : '')) };
};

const code = DSA_DEFAULT_CODE['graph.kahns'];
const { trace, F, frames, caps } = replay(code);

if (process.argv.includes('--dump')) {
  caps.forEach((c, i) => { if (c !== caps[i - 1]) console.log(String(i).padStart(4), `L${trace.steps[i].line}`, c || '(no graph yet)'); });
  process.exit(0);
}

let checks = 0;
const ok = (cond, msg) => { assert.ok(cond, msg); checks++; };
const eq = (a, z, msg) => { assert.deepEqual(a, z, msg); checks++; };
const at = (re, from = 0) => { const i = caps.findIndex((c, k) => k >= from && re.test(c)); ok(i >= 0, `caption ${re}`); return i; };
const m = frames[frames.length - 1].model;
const oid = (k) => m.verts.find((v) => v.key === k).oid;
const eid = (a, z) => m.byOid.get(oid(a)).edges.find((e) => e.to === oid(z)).id;
const states = (f) => m.verts.map((v) => f.states.get(v.oid));
const arc = (f, a, z) => f.line.arcs.find((x) => f.line.keys[x.a] === a && f.line.keys[x.z] === z)?.mark;

// Detection and layout (Q2, Q12).
ok(graphFound(F), 'graph found');
eq(F.counters, { left: 'remaining', deg: 'in_degree' }, 'the counter that drops and the fixed one');
eq(F.calls.map((c) => [c.kind, c.exc]), [['sort', null], ['check', null], ['check', null], ['check', null], ['sort', 'ValueError'], ['sort', 'ValueError']], 'calls');
eq(['E', 'F', 'G', 'A', 'C', 'D', 'B', 'H'].map((k) => F.layout.pos.get(oid(k)).col), [0, 0, 0, 1, 1, 2, 3, 4], 'columns are levels');
ok(!F.layout.hasRest, 'the first sort has no cycle, so nothing sits apart');
at(/^add edge E → A\. E must come before A\.$/);

// Reset and the opening scan (Q6).
const r1 = at(/^topological sort: start clean — copy every vertex's in_degree into remaining/);
const look = at(/^find where to start: look at every vertex once/, r1);
const scanA = at(/^A has 2 incoming edges \(from E and F\) → not ready\.$/, look);
eq(frames[scanA].vclass.get(oid('A')), 'kahn-scan', 'the scanned vertex is ringed');
at(/^E has no incoming edges: nothing must come before it → ready, it joins the queue\.$/, scanA);
const start = at(/^E, F and G are ready\. While the queue is not empty/, scanA);
eq(states(frames[start]), ['plain', 'plain', 'plain', 'plain', 'queued', 'queued', 'queued', 'plain'], 'three vertices ready at the start');

// Serves and removals (Q3, Q4, Q8).
const sE = at(/^serve E from the front of the queue: everything before it is done, so it is #1 in the order\. Now remove its 2 outgoing edges: E → A, E → B\. \(F and G were ready too: any ready vertex may go next\)$/);
eq([frames[sE].states.get(oid('E')), frames[sE].badges.get(oid('E'))], ['current', { at: 1 }], 'E is being served, #1');
const rEA = at(/^remove E → A: A drops 2 → 1\. It still waits for F\.$/, sE);
eq(frames[rEA].edgeMarks.get(eid('E', 'A')), 'check', 'the edge being removed is amber');
const drop = frames.findIndex((f, k) => k >= rEA && f.badges.get(oid('A')).from === 2);
eq(frames[drop].badges.get(oid('A')), { d: 1, from: 2 }, 'the badge reads 2→1 on the step it drops');
eq(frames[drop].table.find((r) => r.key === 'A').waits, ['F'], 'A waits for F only');
const nxt = at(/^E: 1 of 2 edges removed — next E → B\.$/, drop);
eq(frames[nxt].edgeMarks.get(eid('E', 'A')), 'gone', 'a removed edge fades');
at(/^remove F → D: D drops 2 → 1\. It still waits for C\.$/);
const rFA = at(/^remove F → A: A drops 1 → 0 — nothing left to wait for, so A joins the queue\.$/);
ok(frames.slice(rFA, rFA + 4).some((f) => f.edgeMarks.get(eid('F', 'A')) === 'tree'), 'green when it makes its target ready');
at(/^C: its only edge is removed — back to the queue/);
at(/^serve G .*#3 in the order\. It has no outgoing edges, so nobody was waiting for it\./);
const sA = at(/^serve A .*#5 in the order/);
eq([arc(frames[sA], 'E', 'A'), arc(frames[sA], 'F', 'A')], ['hot', 'hot'], 'the arcs into the vertex just placed are lit');
eq(frames[sA].line.slots.map((s) => s.cls), ['on', 'on', 'on', 'on', 'new', 'free', 'free', 'free'], 'order line slots');

// Done (Q11).
const done = at(/^queue empty, all 8 vertices placed → E, F, G, C, A, D, B, H is a topological order\. Each vertex was served once and each of the 8 edges removed once → O\(V \+ E\)\. 5 times more than one vertex was ready, so other orders are valid too\.$/);
eq(frames[done].counters, { placed: 8, n: 8, removed: 8, edges: 8, qNow: 0, qPeak: 3, choices: 5 }, 'counters');
ok(frames[done].line.arcs.length === 8 && frames[done].line.arcs.every((x) => x.mark === 'ok' && x.a < x.z), 'every arc points right');
ok(frames[done].jumps.ready.get(oid('B')) < frames[done].jumps.serve.get(oid('B')) && frames[done].jumps.remove.has(eid('E', 'B')), 'jumps: ready, served, removed');
ok(frames.every((f) => !f || !f.rules || f.rules.every((r) => r.ok)), 'all rules green on every step of the default code');
eq(frames[done].rules.map((r) => r.n), [1, 2, 3], 'three rules');

// is_valid (Q7).
const v1 = at(/^is E, F, G, C, A, D, B, H a topological order\?/, done);
ok(frames[v1].line.arcs.every((x) => x.mark === 'wait'), 'no arc judged yet');
at(/^all 8 edges point forward → E, F, G, C, A, D, B, H is a valid topological order\.$/, v1);
at(/^all 8 edges point forward → G, F, C, D, E, B, H, A is a valid topological order\. It differs from the order the sort found/, v1);
const bad = at(/^D → B, but B stands before D: this arc points backward, so A, B, C, D, E, F, G, H is not a topological order\.$/, v1);
eq([arc(frames[bad], 'D', 'B'), arc(frames[bad], 'B', 'H'), frames[bad].edgeMarks.get(eid('D', 'B'))], ['bad', 'ok', 'back'], 'the backward edge is red on the line and in the graph');

// A cycle, with H stuck behind it (Q9).
const back = at(/^add edge B → C\. B must come before C\. This arrow points back, from level 3 to level 1\.$/, bad);
ok(!frames[back].rules && states(frames[back]).every((s) => s === 'plain'), 'a changed graph drops the last result');
at(/^a new sort: forget the last one/, back);
const dry = at(/^the queue is empty, but only 4 of 8 vertices are placed\. B, C, D and H still wait/, back);
const cyc = at(/^the reason is a cycle B → C → D → B: .* H is not on a cycle, but waits for B\. No topological order exists\.$/, dry);
eq(states(frames[cyc]), ['served', 'stuck', 'stuck', 'stuck', 'served', 'served', 'served', 'behind'], 'on the cycle / behind it');
eq([...frames[cyc].edgeMarks].filter(([, k]) => k === 'back').map(([e]) => e).sort(), [eid('B', 'C'), eid('C', 'D'), eid('D', 'B')].sort(), 'the cycle is red');
at(/^last sort: a cycle B → C → D → B: /, cyc);
ok(frames.slice(cyc).some((f) => f.banner === 'topological_sort() raised ValueError: a cycle B → C → D → B'), 'cycle banner');

// Nothing ready at all, and the refused edge (Q1).
const self = at(/^add edge G → G: a self-loop\. G would have to come before itself\.$/, cyc);
const none = at(/^no vertex is ready: every one has an incoming edge, so the queue is empty from the start/, self);
const all = at(/^cycles A → E → A, B → C → D → B, G → G: /, none);
eq(states(frames[all]), ['stuck', 'stuck', 'stuck', 'stuck', 'stuck', 'stuck', 'stuck', 'behind'], 'only H is off the cycles');
const z = at(/^add_edge\(A, Z\): Z is not in g\.vertices → ValueError\. The edge is not added/, all);
eq(frames[z].banner, 'Z is not in g.vertices (keys: A–H)', 'missing-vertex banner');

// Variants (Q10, Q12).
const variant = (edits) => {
  let c = code;
  for (const [a, b] of edits) { assert.ok(c.includes(a), `variant edit: ${a}`); c = c.replace(a, b); }
  return replay(c);
};
const red = (fr, n) => fr.map((f) => f && f.rules && f.rules.find((r) => r.n === n && !r.ok)).find(Boolean);
{
  // The sort eats in_degree itself, so the second run starts from zeros.
  const V = variant([['        self.reset()                  # a new run forgets the previous one\n', ''], ['vertex.remaining == 0', 'vertex.in_degree == 0'], ['v.remaining -= 1 ', 'v.in_degree -= 1 '], ['if v.remaining == 0', 'if v.in_degree == 0'], ['    g.add_edge("B", "C")\n', '    print(g.topological_sort())\n']]);
  eq(V.F.counters.left, 'in_degree', 'a counter that is in_degree itself');
  ok(/^in_degree = edges left — \w has 0, but \d are left/.test(red(V.frames, 2)?.text), 'no reset: rule 2 red');
  ok(red(V.frames, 3), 'no reset: rule 3 red');
}
{
  const V = variant([['                if v.remaining == 0:\n', '                if v not in ready:\n']]);
  ok(/A was placed|B was placed/.test(red(V.frames, 3)?.text), 'queued when first reached: rule 3 red');
  ok(V.caps.some((c) => /but the code queues it too early: it still waits for/.test(c)), 'queued too early is named');
}
for (const [pop, order] of [['ready.pop(0)', 'E, F, G, C, A, D, B, H'], ['ready.pop()', null]]) {
  const V = variant([['        front = 0                     # index of the next vertex to serve\n', ''], ['while front < len(ready)', 'while ready'], ['ready[front]          # serve from the front (no pop(0) shifting)\n            front += 1', pop]]);
  const end = V.caps.find((c) => /^queue empty, all 8 vertices placed/.test(c));
  ok(end && (!order || end.includes(order)), `${pop} style sorts`);
  ok(V.frames.every((f) => !f || !f.rules || f.rules.every((r) => r.ok)), `${pop} style keeps every rule`);
}
{
  // A cycle already at the first sort: its vertices sit apart.
  const V = variant([['    order = g.topological_sort()\n    print("topological order:", order)\n    print("valid:", g.is_valid(order))\n', '']].concat([['    print("also valid:", g.is_valid(["G", "F", "C", "D", "E", "B", "H", "A"]))\n', ''], ['    print("alphabetical valid:", g.is_valid(["A", "B", "C", "D", "E", "F", "G", "H"]))\n', '']]));
  ok(V.F.layout.hasRest && V.frames.every((f) => !f || [...f.model.byOid.keys()].every((o) => f.layout.pos.has(o))), 'stuck vertices apart, every vertex placed');
}
{
  // A ready list built in one go (once it stays empty), and no sort at all.
  const V = variant([['        ready = []                    # a queue of vertices with no incoming edges left\n        for vertex in self.vertices.values():\n            if vertex.remaining == 0:\n                ready.append(vertex)\n', '        ready = [x for x in self.vertices.values() if x.remaining == 0]\n']]);
  ok(V.caps.some((c) => /^queue empty, all 8 vertices placed/.test(c)) && V.caps.some((c) => /^cycles A → E → A/.test(c)), 'ready built by a comprehension');
  const W = replay(code.slice(0, code.indexOf('    order = g.topological_sort()')));
  ok(/^add edge B → H/.test(W.caps[W.caps.length - 1]) && !W.frames[W.frames.length - 1].rules, 'no sort: the graph alone');
}

console.log(`ok — ${checks} checks`);
