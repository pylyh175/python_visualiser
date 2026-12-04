// Fibonacci heap sim (2026-11-30 design): runs runner.py on the default code
// with CPython, replays the trace through the pure facts module, and checks
// the moments the animation must show.
//   node tests/fibheap.sim.mjs          → assertions
//   node tests/fibheap.sim.mjs --dump   → one caption per step
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import { DSA_DEFAULT_CODE } from '../src/defaultCode.js';
import { analyse, frameAt, heapFound } from '../src/panels/heaps/fibFacts.js';

const root = fileURLToPath(new URL('..', import.meta.url));
const py = `
import sys, json
g = {}
exec(open("runner.py", encoding="utf-8").read(), g)
sys.stdout.write(g["__viz_run"](sys.stdin.read()))
`;
const run = (code) => JSON.parse(execFileSync(process.env.PYTHON || 'python', ['-c', py], { cwd: root, input: code, maxBuffer: 1 << 28 }).toString());

const trace = run(DSA_DEFAULT_CODE['dsa.fibonacci-heap']);
assert.equal(trace.error, null, 'default code runs without error');
assert.ok(!trace.stopped, 'the trace is complete');
const facts = analyse(trace.steps);
const frames = trace.steps.map((_, i) => frameAt(facts, i));
const strip = (s) => s.replace(/<[^>]+>/g, '').replace(/&gt;/g, '>').replace(/&lt;/g, '<').replace(/&amp;/g, '&');
const keyOf = (f, o) => { const n = f.nodes.get(o); return n ? String(n.key) : o; };
const chainText = (f) => (f.chain ? f.chain.map((e) => (e.current ? `[${e.text}]` : e.short)).join(' → ') : '');

if (process.argv.includes('--dump')) {
  let last = '';
  frames.forEach((f, i) => {
    const c = strip(f.caption);
    const rules = f.rules ? (f.rules.paused ? 'paused' : f.rules.items.map((x) => (x.ok ? '' : x.n)).join('')) : '';
    const rows = f.struct ? [...f.struct.heaps].map(([h, rs]) => rs.map((o) => keyOf(f, o)).join(' ')).join(' | ') : '';
    const extra = ` [${f.op ? f.op.label + (f.op.live ? '' : ' (last)') : '-'}${f.chain ? ' | ' + chainText(f) : ''}${f.freeze ? ` | FROZEN ${f.freeze.kind}` : ''}${f.table ? ` | table ${f.table.slots.map((o) => (o ? keyOf(f, o) : '·')).join(',')}@${f.table.active}` : ''}${f.collect ? ` | ${f.collect.label} ${f.collect.items.map((o) => keyOf(f, o)).join(',')}@${f.collect.at}` : ''} | tags ${f.tags.map((t) => t.name + '@' + keyOf(f, t.target)).join(',')}${f.extras.length ? ' | extras ' + f.extras.map((e) => e.kind + ':' + keyOf(f, e.oid)).join(',') : ''} | roots ${rows} | rules ${rules || 'ok'}]`;
    if (c + extra !== last) console.log(String(i).padStart(4), trace.steps[i].line, c + extra);
    last = c + extra;
  });
  process.exit(0);
}
const caps = frames.map((f) => strip(f.caption));
const has = (re, msg) => assert.ok(caps.some((c) => re.test(c)), msg);
const any = (fn, msg) => assert.ok(frames.some(fn), msg);
const chained = (re, msg) => assert.ok(frames.some((f) => f.chain && re.test(chainText(f))), msg);
assert.ok(heapFound(facts), 'heap detected');
assert.deepEqual(facts.tables.map((t) => t.name), ['heap', 'other'], 'both heaps, by variable name');

// Q14 / Q23: every structural operation's summary, in order — pins every case of the demo.
const done = [...new Set(caps.filter((c) => /^(heap|other)\.(insert|extract_min|decrease_key|delete|merge)\(.*\) (done|raised)/.test(c)))];
assert.deepEqual(done.filter((c) => !/\.insert\(/.test(c)), [
  'heap.extract_min() done → 3 — n 17, 2 roots · remove 3, consolidate, 15 links, new min 7 · work 16 (15 links) · Φ 18 → 2 (−16)',
  'heap.decrease_key(50 → 46) done — n 17, 2 roots · no cut · work 1 · Φ 2 → 2 (±0)',
  'heap.decrease_key(26 → 8) done — n 17, 3 roots · cut 8, mark 9 · work 2 (1 cut) · Φ 2 → 5 (+3)',
  'heap.decrease_key(38 → 10) done — n 17, 4 roots · cut 10, mark 15 · work 2 (1 cut) · Φ 5 → 8 (+3)',
  'heap.decrease_key(20 → 11) done — n 17, 7 roots · cut 11, cascade cut 15, cascade cut 9, stop at root 7 · work 4 (3 cuts) · Φ 8 → 7 (−1)',
  'heap.extract_min() done → 7 — n 16, 4 roots · promote 3 children, remove 7, consolidate, 5 links, new min 8 · work 9 (5 links, 3 children) · Φ 7 → 4 (−3)',
  'heap.decrease_key(19 → 4) done — n 16, 4 roots · new min 4 · work 1 · Φ 4 → 4 (±0)',
  'heap.decrease_key(12 → 13) raised ValueError — 13 is bigger than the current key 12',
  'heap.delete(23) done — n 15, 1 root · 23 → −∞, cut −∞, mark 9, extract_min, promote 1 child, remove −∞, consolidate, 4 links · work 7 (4 links, 1 cut, 1 child) · Φ 4 → 3 (−1)',
  'other.extract_min() done → 60 — n 0, 0 roots · heap empty · work 1 · Φ 1 → 0 (−1)',
  'heap.merge(other) done — n 18, 4 roots · new min 2 · work 1 · Φ 3 → 6 (+3)',
  'heap.extract_min() done → 2 — n 17, 2 roots · remove 2, consolidate, 1 link, new min 4 · work 2 (1 link) · Φ 6 → 4 (−2)',
], 'one summary per structural operation');
assert.equal(done.filter((c) => /\.insert\(/.test(c)).length, 22, 'every insert summarised');
has(/^heap\.insert\(3\) done — n 8, 8 roots · add root 3, new min 3 · work 1 · Φ 7 → 8 \(\+1\)$/, 'insert: new minimum');
has(/^heap\.insert\(35\) done — n 3, 3 roots · add root 35, min stays 12/, 'insert: minimum stays');
has(/^other\.find_min\(\) raised IndexError — other is empty$/, 'find_min on an empty heap');
has(/^other\.is_empty\(\) → True$/, 'is_empty');
has(/^len\(heap\) → 17$/, 'len');

// Q5 / Q18: stable rows (the 18 roots keep their order while the minimum moves).
const rowAt = (i) => [...frames[i].struct.heaps.values()][0].map((o) => String(frames[i].nodes.get(o).key)).join(' ');
const allRoots = frames.findIndex((f) => f.struct && [...f.struct.heaps.values()][0].length === 18);
assert.equal(rowAt(allRoots), '41 35 28 19 50 44 23 31 9 26 15 38 47 20 33 3 7 12', 'root row anchored on the first root, new roots left of min');
// Q7: consolidate.
has(/max_degree → ⌊log_φ 17⌋ = ⌊5\.89⌋ = 5/, 'degree bound explained');
has(/root_by_degree = \[None × 6\]: slots for degrees 0–5/, 'table sized');
has(/root 7 \(1 of 17\): degree = 7's degree = 0/, 'first root of the snapshot');
has(/is slot 0 taken\? yes, by 7 → two trees of degree 0: link them/, 'slot taken');
has(/is slot 1 taken\? no → park 7 there/, 'slot free');
has(/is 7 < 12\? yes → swap, so 7 stays a root/, 'compare keys');
has(/7 < 12 → swap them: the smaller key 7 stays a root/, 'swap');
has(/^link: 12 goes under 7 — both have degree 0, the tree of 7 becomes degree 1$/, 'link announced');
has(/empty slot 0: 7's tree has degree 1 now, so it moves on/, 'slot emptied');
has(/degree 0 → 1: look at the next slot/, 'degree carries');
has(/all 17 roots visited: degrees 0, 4 all differ → 2 trees/, 'loop over');
has(/is 7 < min 33\? yes → new minimum/, 'final scan');
has(/consolidate done: 2 trees, degrees 0, 4 — all different; 15 links, min 7/, 'consolidate summary');
any((f) => f.table && f.table.slots.length === 6 && f.table.D === 5 && f.table.active === 4 && f.table.final, 'table scanned in the final phase');
any((f) => f.collect && f.collect.done && f.collect.items.length === 17 && f.collect.at === 16, 'snapshot cursor reaches the last root');
any((f) => f.freeze && f.freeze.kind === 'link' && f.pending.length === 1, 'link freeze with a pending edge');
any((f) => f.counters && f.counters.extra.some(([k, v]) => k === 'links' && v === 15), 'links counter');
any((f) => f.rules && f.rules.items.some((x) => x.n === '6' && x.ok), 'rule 6 after consolidate');
chained(/^remove 3 → consolidate → 14 links → \[link 9 under 7 \(degree 3 → 4\)\]$/, 'link chain collapses');
// Q8: ring walk.
has(/ring\(7\) → 17 nodes: 7 12 41 35 28 19 50 44 23 31 9 26 15 38 47 20 33/, 'ring collected');
has(/collected 12 \(2 so far\) → step right to 41/, 'ring cursor');
// Q9: extract_min.
has(/min_node = 7 \(smallest\.right\) — temporary/, 'temporary minimum');
any((f) => f.rules && !f.rules.paused && f.rules.items.some((x) => x.n === '2' && !x.ok), 'rule 2 red while the minimum is temporary');
has(/children to promote: 12, 35, 19 — one at a time/, 'children listed');
has(/^promote child 12 \(1 of 3\): take 12 out of its ring/, 'promotion');
any((f) => f.extras.some((e) => e.kind === 'out' && String(f.nodes.get(e.oid).key) === '3'), 'extracted minimum set aside');
any((f) => f.extras.some((e) => e.kind === 'new'), 'new node shown while it is built');
has(/60 was the only node → the heap is empty, nothing to consolidate/, 'last node');
// Q10: decrease_key, cut, cascading_cut.
has(/46 ≥ parent 44 → heap order holds, nothing moves/, 'no cut');
has(/8 < parent 9 → heap order broken → cut 8 off/, 'order broken');
any((f) => f.rules && !f.rules.paused && f.rules.items.some((x) => x.n === '1' && !x.ok) && [...f.edges.values()].includes('bad'), 'rule 1 red with the bad edge');
has(/9\.child names 8 → point it at the next child 23/, 'child pointer moves');
has(/its only neighbour 20 is left alone, pointing at itself/, 'two-node ring');
has(/9 lost its first child → mark it ● and stop/, 'mark and stop');
has(/15 is already marked ● → this is its second lost child → cut it from 9 too, then check 9/, 'cascading cut');
has(/7 is a root → stop: a root has no parent to lose/, 'root stops the cascade');
chained(/^cut 11 → cascade cut 15 → cascade cut 9 → \[7 is a root → the cascade stops\]$/, 'cascade chain');
any((f) => f.counters && f.counters.extra.some(([k, v]) => k === 'cascade cuts' && v === 2), 'cascade cuts counter');
has(/4 is a root → no parent, nothing can break heap order/, 'root decrease');
has(/new key 13 > current key 12 → raise ValueError/, 'ValueError');
has(/^delete\(23\): lower its key to −∞/, 'delete');
any((f) => [...f.flashes.values()].includes('fh-keychg'), 'key change flashes');
any((f) => [...f.flashes.values()].includes('fh-markflash'), 'mark flashes');
any((f) => [...f.flashes.values()].includes('fh-newmin'), 'new minimum flashes');
// Q11: insert and merge.
has(/2 < min 14\? yes → it becomes the minimum/, 'insert compares with the minimum');
has(/^merge: splice other's ring 2 14 27 into ours, right after min 4/, 'merge announced');
has(/the rings are one; is 2 < 4\? yes → their minimum is the new minimum/, 'merge compare');
has(/other\.min_node = None/, 'other emptied');
any((f) => f.freeze && f.freeze.kind === 'merge' && f.struct.heaps.size === 2 && [...f.struct.heaps.values()].some((r) => r.length === 3), 'other drawn during the splice');
// Q12: rules hold outside the honest breaks; 5 always.
assert.ok(frames.every((f) => !f.rules || f.rules.items.find((x) => x.n === '5').ok), 'degree bound always holds');
assert.ok(frames.every((f) => !f.rules || f.rules.paused || f.rules.items.find((x) => x.n === '4').ok), 'degrees match children outside a move');
// Q13: potential.
any((f) => f.op && /extract_min/.test(f.op.label) && f.counters.extra.some(([k, v]) => k === 'Φ = t + 2m' && v === '2 (−16)'), 'Φ change shown');
console.log(`ok — ${trace.steps.length} steps`);
