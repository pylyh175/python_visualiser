// Binary heap sim (2026-11-30 binary heap design): runs runner.py on the default code with
// CPython, replays the trace through the pure facts module, and checks the
// moments the animation must show.
//   node tests/bheap.sim.mjs          → assertions
//   node tests/bheap.sim.mjs --dump   → one caption per step
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import { DSA_DEFAULT_CODE } from '../src/defaultCode.js';
import { analyse, frameAt, heapFound } from '../src/panels/heaps/bheapFacts.js';

const root = fileURLToPath(new URL('..', import.meta.url));
const py = `
import sys, json
g = {}
exec(open("runner.py", encoding="utf-8").read(), g)
sys.stdout.write(g["__viz_run"](sys.stdin.read()))
`;
const run = (code) => JSON.parse(execFileSync(process.env.PYTHON || 'python', ['-c', py], { cwd: root, input: code, maxBuffer: 1 << 28 }).toString());

const trace = run(DSA_DEFAULT_CODE['dsa.binary-heap']);
assert.equal(trace.error, null, 'default code runs without error');
assert.ok(!trace.stopped, 'the trace is complete');
const facts = analyse(trace.steps);
const frames = trace.steps.map((_, i) => frameAt(facts, i));
const strip = (s) => s.replace(/<[^>]+>/g, '').replace(/&gt;/g, '>').replace(/&lt;/g, '<').replace(/&amp;/g, '&');
const chainText = (f) => (f.chain ? f.chain.map((e) => (e.current ? `[${e.text}]` : e.short)).join(' → ') : '');

if (process.argv.includes('--dump')) {
  frames.forEach((f, i) => {
    const marks = [...f.marks].map(([k, m]) => `${k.split(':')[1]}:${m}`).join(' ');
    const ex = f.extras.map((e) => `${e.kind}(${e.label}=${e.value})`).join(' ');
    const bad = f.rules && f.rules.items.some((x) => !x.ok) ? ' ‖ RULE ' + f.rules.items.filter((x) => !x.ok).map((x) => x.n).join(',') : '';
    console.log(`${i} L${trace.steps[i].line} ${strip(f.caption)}  ‖ ${f.heaps.map((h) => `${h.name}${h.dim ? '~' : ''}[${h.items.join(',')}]`).join(' ')} ${marks} ${ex}${f.ghosts.length ? ' ghost ' + f.ghosts.map((g) => g.idx).join(',') : ''}${f.tags.length ? ' tags ' + f.tags.map((t) => t.name + '@' + t.idx).join(',') : ''}${f.chain ? ' ‖ ' + chainText(f) : ''}${f.sorted ? ' ‖ sorted [' + f.sorted.items.join(',') + ']' : ''}${bad}`);
  });
  process.exit(0);
}

const caps = frames.map((f) => strip(f.caption));
const has = (re, msg) => assert.ok(caps.some((c) => re.test(c)), msg);
const any = (fn, msg) => assert.ok(frames.some(fn), msg);
assert.ok(heapFound(facts), 'heap detected');
assert.deepEqual(facts.tables.map((t) => t.name), ['heap', 'other'], 'both heaps, by variable name');
assert.equal(facts.order, 'min', 'min-heap worked out from the data');

// Q10: one summary per top-level call, in order — pins every case of the demo.
const done = [];
for (const c of caps) if (/^(heap|other)\.\w+\(|^len\(/.test(c) && (/ (done|raised) /.test(c) || / → /.test(c)) && !/→ len\(self/.test(c) && done[done.length - 1] !== c) done.push(c);
assert.deepEqual(done, [
  'heap.insert(30) done — appended at index 0, the first value: it is the root · 0 swaps, 0 comparisons · size 1, height 0',
  'heap.insert(40) done — appended at index 1, stays at index 1: its parent is smaller or equal · 0 swaps, 1 comparison · size 2, height 1',
  'heap.insert(45) done — appended at index 2, stays at index 2: its parent is smaller or equal · 0 swaps, 1 comparison · size 3, height 1',
  'heap.insert(35) done — appended at index 3, sifted up 3 → 1, stopped partway · 1 swap, 2 comparisons · size 4, height 2',
  'heap.insert(10) done — appended at index 4, sifted up 4 → 1 → 0 — the new minimum · 2 swaps, 2 comparisons · size 5, height 2',
  'heap.insert(15) done — appended at index 5, sifted up 5 → 2, stopped partway · 1 swap, 2 comparisons · size 6, height 2',
  'heap.insert(15) done — appended at index 6, stays at index 6: its parent is smaller or equal · 0 swaps, 1 comparison · size 7, height 2',
  'heap.insert(30) done — appended at index 7, sifted up 7 → 3, stopped partway · 1 swap, 2 comparisons · size 8, height 3',
  'heap.levels() → [[10], [30, 15], [30, 35, 45, 15], [40]]',
  'heap.peek() → 10 — heap[0], O(1): nothing moves',
  'len(heap) → 8',
  'heap.extract_min() → 10 — the last value went to the root and sank 0 → 2 → 6 · 2 swaps, 4 comparisons · size 7, height 2',
  'heap.extract_min() → 15 — the last value went to the root and sank 0 → 2 · 1 swap, 3 comparisons · size 6, height 2',
  'heap.extract_min() → 15 — the last value went to the root and sank 0 → 1 → 3 · 2 swaps, 4 comparisons · size 5, height 2',
  'heap.levels() → [[30], [30, 40], [45, 35]]',
  'heap.change_key(4, 5) done — 35 → 5: smaller → sifted up 4 → 1 → 0 · 2 swaps, 2 comparisons · size 5, height 2',
  'heap.change_key(0, 50) done — 5 → 50: bigger → sifted down 0 → 1 → 4 · 2 swaps, 4 comparisons · size 5, height 2',
  'heap.change_key(2, 41) done — 40 → 41: bigger, but it is already in order: nothing moves · 0 swaps, 0 comparisons · size 5, height 2',
  'heap.levels() → [[30], [30, 41], [45, 50]]',
  'other.heapify([9, 4, 7, 1, 8, 2, 6, 3]) done — 4 parents sifted down (3, 2, 1, 0), leaves left as they are · 6 swaps for 8 values: O(n) · size 8, height 3',
  'other.levels() → [[1], [3, 2], [4, 8, 7, 6], [9]]',
  'len(other) → 8',
  'other.extract_min() → 1 — the last value went to the root and sank 0 → 2 → 6 · 2 swaps, 4 comparisons · size 7, height 2',
  'other.extract_min() → 2 — the last value went to the root and sank 0 → 1 → 3 · 2 swaps, 4 comparisons · size 6, height 2',
  'other.extract_min() → 3 — the last value went to the root and sank 0 → 1 · 1 swap, 4 comparisons · size 5, height 2',
  'other.extract_min() → 4 — the last value went to the root and sank 0 → 2 · 1 swap, 2 comparisons · size 4, height 2',
  'other.extract_min() → 6 — the last value went to the root and sank 0 → 1 · 1 swap, 2 comparisons · size 3, height 1',
  'other.extract_min() → 7 — the last value went to the root and stayed there: no child beats it · 0 swaps, 1 comparison · size 2, height 1',
  'other.extract_min() → 8 — the last value went to the root and stayed there: no child beats it · 0 swaps, 0 comparisons · size 1, height 0',
  'other.extract_min() → 9 — it was the only value: the heap is empty',
  'other.peek() raised IndexError — other is empty',
  'other.extract_min() raised IndexError — other is empty',
], 'one summary per top-level call');

// Q12 insert / sift_up.
has(/^append 10 at index 4: the next free spot keeps the tree complete \(its parent: index 1\)$/, 'why the append spot');
has(/^parent of 4 = \(4 − 1\) \/\/ 2 = 1 → 35$/, 'parent arithmetic');
has(/^is parent 35 > 10\? yes → out of order → swap them$/, 'sift_up compare: swap');
has(/^is parent 15 > 15\? no \(15 ≤ 15\) → heap order holds → stop$/, 'equal parent stops');
has(/^break: 35 stays at index 1 — partway up$/, 'partway');
has(/^sift_up done: 10 reached the root — the new minimum$/, 'to the root');
any((f) => [...f.marks.values()].includes('new'), 'the appended value is marked new');
any((f) => f.arcs.some((a) => a.kind === 'arc') && f.edges.size, 'arcs between related cells');
// Q6: a swap moves tokens, not values.
{
  const k = caps.findIndex((c) => /^swapped: heap\[4\] = 35, heap\[1\] = 10$/.test(c));
  const a = frames[k - 1].heaps[0].toks, b = frames[k].heaps[0].toks;
  assert.ok(a[1] === b[4] && a[4] === b[1], 'swap exchanges the two tokens');
}
// Q7 / Q13 extract_min, sift_down.
has(/^smallest = heap\[0\] = 10: the minimum always sits at the root — that is the answer$/, 'the answer');
has(/^last = heap\.pop\(\) → 40: take the LAST cell away, so the tree stays complete$/, 'pop the end');
has(/^heap\[0\] = last: 40 takes the root's place \(10 is set aside as the answer\)/, 'fill the hole');
has(/^left child of 0 = 2·0 \+ 1 = 1 → 30$/, 'left arithmetic');
has(/^left child of 6 = 2·6 \+ 1 = 13 — past the end \(size 7\): no left child$/, 'past the end');
has(/^is right child 15 < 30\? yes$/, 'children compared');
has(/^smallest = 2 ≠ 0: the smaller child 15 must go above 40 → swap$/, 'swap with the smaller child');
has(/^right child 6 ≥ size 6: no right child — only a left child$/, 'only a left child');
has(/^smallest == index: no child is smaller than 40 → heap order holds → stop$/, 'stop early');
has(/^it was the only value → the heap is empty, nothing to sift$/, 'last value');
any((f) => f.extras.some((e) => e.kind === 'hand' && e.label === 'last'), 'popped value in hand');
any((f) => f.extras.some((e) => e.kind === 'out' && e.label === 'smallest'), 'answer set aside');
any((f) => f.ghosts.length && f.arcs.some((a) => a.kind === 'ghost'), 'dashed past-the-end slot');
any((f) => f.rules && f.rules.items.find((x) => x.n === '1' && !x.ok) && f.extras.some((e) => e.kind === 'out'), 'rule 1 red after the hole is filled');
// Q14 change_key.
has(/^5 < 35: smaller → only its parent can be out of order → sift_up$/, 'direction up');
has(/^50 is bigger → only its children can be out of order → sift_down$/, 'direction down');
has(/index 2 has no children: nothing to fix/, 'no children');
any((f) => [...f.flashes.values()].includes('bh-keychg'), 'key change flashes');
// Q15 heapify.
has(/^copy the 8 values in as they are: a complete tree, but heap order is broken — fix it bottom-up$/, 'copy in');
has(/^the last parent = parent\(7\) = \(7 − 1\) \/\/ 2 = 3: indexes 4–7 are leaves — already heaps$/, 'leaves');
has(/^sift_down\(1\): the subtrees below index 1 are heaps already — sink 4 into them$/, 'bottom-up');
any((f) => f.op && /heapify/.test(f.op.label) && [...f.marks].filter(([k, m]) => k.startsWith(`${facts.tables[1].oid}:`) && m === 'ok').length === 8, 'every subtree heap ✓ at the end');
// Q16 heap sort, levels, peek, errors.
any((f) => f.sorted && f.sorted.items.join() === '1,2,3,4,6,7,8,9', 'extracted so far: sorted');
has(/^level 2: indexes 3–6 → \[30, 35, 45, 15\]$/, 'levels');
has(/^return heap\[0\] = 10: the minimum is always at the root — O\(1\), nothing moves$/, 'peek');
has(/^other is empty → raise IndexError$/, 'IndexError');
// Q8: the other heap is dimmed while one is in use.
any((f) => f.heaps.length === 2 && f.heaps.some((h) => h.dim) && f.heaps.some((h) => !h.dim), 'the heap not in use is dimmed');
console.log(`ok — ${trace.steps.length} steps`);
