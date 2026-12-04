// Heap sort sim (2026-12-02 heap sort design): runs runner.py on the default
// code with CPython, replays the trace through the pure facts module, and
// checks the counts against a reference run, every case the template's "What
// to watch" comment lists, the tags / heap tree / identities on every frame,
// stability, other heap sort shapes (the original heapify / heapSort, an
// iterative sink), the shapes it must refuse, and a broken build loop.
//   node tests/heap.sim.mjs          → assertions
//   node tests/heap.sim.mjs --dump   → one caption per step
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import { DSA_DEFAULT_CODE } from '../src/defaultCode.js';
import { scan as scanHeap, analyse } from '../src/panels/sorting/heapFacts.js';
import { SORTS } from '../src/panels/sorting/sorts.js';
import { checkFrame, isSorted } from '../src/panels/kits/sortFacts.js';

const root = fileURLToPath(new URL('..', import.meta.url));
const py = `
import sys, json
g = {}
exec(open("runner.py", encoding="utf-8").read(), g)
sys.stdout.write(g["__viz_run"](sys.stdin.read()))
`;
const run = (code) => JSON.parse(execFileSync(process.env.PYTHON || 'python', ['-c', py], { cwd: root, input: code, maxBuffer: 1 << 28 }).toString());
const framesOf = (code) => {
  const t = run(code);
  assert.equal(t.error, null, 'code runs without error');
  const s = scanHeap(code);
  assert.ok(s, 'scan finds the heap sort');
  return analyse(t.steps, s).filter(Boolean);
};

const code = DSA_DEFAULT_CODE['sorting.heap-sort'];
const trace = run(code);
assert.equal(trace.error, null, 'default code runs without error');
const scan = scanHeap(code);
const facts = analyse(trace.steps, scan);

if (process.argv.includes('--dump')) {
  facts.forEach((f, i) => console.log(`${i} L${trace.steps[i].line} ${f ? `${f.event} ${f.caption}` : '-'}`));
  process.exit(0);
}

assert.deepEqual(
  [scan.S, scan.A, scan.MA, scan.L, scan.R, scan.ROOT, scan.BIG, scan.SIZE, scan.op, scan.recursive, scan.leftLine, scan.rightLine,
    scan.initLine, scan.stopLine, scan.sinkSwapLine, [...scan.checkAt], scan.buildVar, scan.endVar, scan.buildCallLine, scan.extractSwapLine],
  ['sink', 'arr', 'arr', 'left', 'right', 'root', 'largest', 'heap_size', '>', true, 21, 22, 20, 31, 32, [[25, 'left'], [27, 'right']], 'i', 'end', 7, 12], 'scan');

// Reference run of the demo input: the template's algorithm, counted.
const input = [6, 4, 7, 2, 5, 10, 9, 1, 8, 5];
function reference(a0) {
  const a = [...a0], r = { cmp: 0, build: 0, sinkSwaps: 0, rootSwaps: 0, maxDepth: 0 };
  const sink = (size, i, d) => {
    r.maxDepth = Math.max(r.maxDepth, d);
    let big = i;
    const l = 2 * i + 1, rt = 2 * i + 2;
    if (l < size) { r.cmp++; if (a[l] > a[big]) big = l; }
    if (rt < size) { r.cmp++; if (a[rt] > a[big]) big = rt; }
    if (big !== i) { [a[i], a[big]] = [a[big], a[i]]; r.sinkSwaps++; sink(size, big, d + 1); }
  };
  const n = a.length;
  for (let i = Math.floor(n / 2) - 1; i >= 0; i--) sink(n, i, 0);
  r.build = r.cmp;
  for (let end = n - 1; end > 0; end--) { [a[0], a[end]] = [a[end], a[0]]; r.rootSwaps++; sink(end, 0, 0); }
  assert.ok(isSorted(a), 'reference sorts');
  return r;
}
const ref = reference(input);
const live = facts.filter(Boolean);
const last = live.at(-1);
assert.equal(last.event, 'done', 'ends on the verdict');
assert.deepEqual([last.comparisons, last.buildComparisons, last.sinkSwaps, last.rootSwaps, last.maxSinkDepth],
  [ref.cmp, ref.build, ref.sinkSwaps, ref.rootSwaps, ref.maxDepth], 'counts match the reference run');
assert.deepEqual([ref.cmp, ref.build, ref.sinkSwaps, ref.rootSwaps], [37, 13, 17, 9], 'the demo numbers the template quotes');
assert.equal(last.caption, 'sorted ✓ — 37 comparisons, 17 sink swaps + 9 root swaps. Like merge sort, heap sort costs about n·log₂n ≈ 33 for ANY input (quick sort\'s worst case is n(n−1)/2 = 45), but it sorts in place: no extra buffer. Building the heap took only 13 comparisons (O(n)). Not stable ✗: 5ᵇ ended before 5ᵃ.');
assert.equal(last.stable, false, 'not stable');

// Every case the template's "What to watch" comment promises.
const caps = live.map((f) => f.caption);
const has = (c, msg) => assert.ok(caps.includes(c), `${msg}: missing caption\n  ${c}`);
has('phase 1: build a max-heap. Indexes 5–9 are leaves (no children), each already a heap of one — so sink the parents 4, 3, …, 0, from the bottom up', 'phase 1');
has('comparison #1: left child arr[9] = 5ᵇ > arr[largest] = 5ᵃ? → no: 5 is not > 5, so largest stays 4 — on a tie the parent stays put', 'parent ties its only child');
has('right = 10 is not < heap_size = 10: no right child inside the heap — skip', 'no right child');
has('children of index 3: left = 7, right = 2·3+2 = 8 (values 1 and 8)', 'index formula');
has('comparison #3: right child arr[8] = 8 > arr[largest] = 2? → yes: 8 is bigger, so largest becomes 8', 'right child wins');
has('comparison #4: left child arr[5] = 10 > arr[largest] = 7? → yes: 10 is bigger, so largest becomes 5', 'left child wins');
has('4 ≥ both children 1 and 2 — this subtree is a heap again, stop', 'stops after one level');
has('6 sank 2 levels to index 6 — the subtree at index 0 is now a heap', 'two-level sink');
has('heap built ✓ — every parent ≥ its children, so the largest item 10 is at the root (13 comparisons: building a heap is O(n)). Phase 2: move the max to the end, 9 rounds', 'heap built');
has('round 1/9: the root 10 is the largest of the heap arr[0..9] → swap it with the last heap item arr[9] = 5ᵇ', 'first round');
has('10 is in its final place arr[9]; the heap shrinks to arr[0..8] (9 items) — 5ᵇ at the root breaks the heap: sink it', 'max to the end');
has('right = 6 is not < heap_size = 6: no right child inside the heap (arr[6] = 7 is in the sorted tail) — skip', 'right child in the sorted tail');
has('comparison #30: right child arr[2] = 5ᵇ > arr[largest] = 5ᵃ? → no: 5 is not > 5, so largest stays 1 — on a tie the left child keeps largest', 'children tie');
has('2 ≥ its only child 1 (its right child, index 2, is outside the heap) — this subtree is a heap again, stop. Nothing moved: 2 is already the largest of the 2 items left', 'root beats its only child');
has('2 is in its final place arr[1]; the heap shrinks to arr[0..0] (1 item) — one item left, the smallest: it is final too', 'last round');

const sorted = [...input].sort((x, y) => x - y);
for (const f of live) {
  checkFrame(f, `frame ${f.event}`);
  assert.equal(f.warn, '', `no invariant warning on the demo: ${f.warn}`);
  const tagged = (t) => Object.keys(f.tags).filter((k) => f.tags[k].includes(t)).map(Number);
  // Identities follow every swap: each slot holds its input value.
  assert.deepEqual([...f.ids].sort((x, y) => x - y), input.map((_, k) => k), 'ids are a permutation');
  f.ids.forEach((id, k) => assert.equal(f.arr[k], input[id], `identity at ${k}`));
  // Final means final; the tail starts at heap_size.
  for (const k of tagged('done')) assert.equal(f.arr[k], sorted[k], `done at ${k} holds its sorted value`);
  if (f.phase === 2 && f.event !== 'done') for (let k = f.heapSize; k < f.n; k++) assert.ok(f.tags[k] && f.tags[k].includes('done'), `tail ${k} final`);
  assert.equal(f.heap.size, f.heapSize, 'tree size = heap size');
  // Heap-ordered parents are ≥ their heap-ordered children.
  const heapK = new Set(tagged('heap'));
  for (const c of heapK) { const p = (c - 1) >> 1; if (c > 0 && heapK.has(p)) assert.ok(f.arr[p] >= f.arr[c], `heap tag at ${p} ≥ ${c} (${f.event})`); }
  // A swap moves two bars; the sink path ends at the sinking value.
  if ((f.event === 'sink-swap' || f.event === 'extract-swap') && f.moves.length) assert.equal(f.moves.length, 2, 'a swap is two moves');
  if (tagged('hit').length && f.heap.path.length && f.event.startsWith('sink')) assert.ok(tagged('hit').includes(f.heap.path.at(-1)), 'sinking value at the end of the path');
  if (f.root != null && f.event !== 'done') assert.ok(f.markers.some((m) => m.idx === f.root), 'root marker');
}
assert.equal(live.filter((f) => f.event === 'extract-swap').length, input.length - 1, 'n − 1 rounds');
assert.equal(live.filter((f) => f.event === 'check' && f.cmp).length, ref.cmp, 'one check frame per comparison');

// Other shapes: the original heapify / heapSort (module-level list), and an
// iterative sink (while loop, right = left + 1).
const orig = `def heapify(arr, n, i):
    largest = i
    l = 2 * i + 1
    r = 2 * i + 2

    if l < n and arr[l] > arr[largest]:
        largest = l

    if r < n and arr[r] > arr[largest]:
        largest = r

    if largest != i:
        arr[i], arr[largest] = arr[largest], arr[i]
        heapify(arr, n, largest)

def heapSort(arr):
    n = len(arr)

    for i in range(n // 2 - 1, -1, -1):
        heapify(arr, n, i)

    for i in range(n - 1, 0, -1):
        arr[i], arr[0] = arr[0], arr[i]
        heapify(arr, i, 0)

arr = [12, 11, 13, 5, 6, 7]
heapSort(arr)
print("Sorted array is:", arr)`;
const of = framesOf(orig);
of.forEach((f) => checkFrame(f, 'original'));
const ol = of.at(-1), oref = reference([12, 11, 13, 5, 6, 7]);
assert.equal(ol.event, 'done', 'original: verdict');
assert.ok(isSorted(ol.arr), 'original: sorted');
assert.ok(of.every((f) => f.warn === ''), 'original: no warning');
assert.deepEqual([ol.comparisons, ol.sinkSwaps, ol.rootSwaps], [oref.cmp, oref.sinkSwaps, oref.rootSwaps], 'original: counts');

const iter = `def sift(a, size, i):
    while True:
        big = i
        l = 2 * i + 1
        r = l + 1
        if l < size and a[l] > a[big]:
            big = l
        if r < size and a[r] > a[big]:
            big = r
        if big == i:
            return
        a[i], a[big] = a[big], a[i]
        i = big

def hsort(a):
    for k in range(len(a) // 2 - 1, -1, -1):
        sift(a, len(a), k)
    for last in range(len(a) - 1, 0, -1):
        a[0], a[last] = a[last], a[0]
        sift(a, last, 0)

data = [3, 9, 2, 9, 1, 7, 4]
hsort(data)
print(data)`;
const itf = framesOf(iter);
itf.forEach((f) => checkFrame(f, 'iterative'));
const il = itf.at(-1), iref = reference([3, 9, 2, 9, 1, 7, 4]);
assert.ok(isSorted(il.arr), 'iterative: sorted');
assert.ok(itf.every((f) => f.warn === ''), 'iterative: no warning');
assert.deepEqual([il.comparisons, il.sinkSwaps, il.rootSwaps, il.maxSinkDepth], [iref.cmp, iref.sinkSwaps, iref.rootSwaps, iref.maxDepth], 'iterative: counts');
assert.ok(itf.some((f) => f.heap.path.length === 3), 'iterative: a two-level sink path');
assert.match(il.caption, /Not stable ✗: 9ᵇ ended before 9ᵃ/, 'iterative: not stable');

// Shapes it must refuse: a min-heap (sorts descending), heapq, other sorts.
assert.equal(scanHeap(code.replace('arr[left] > arr[largest]', 'arr[left] < arr[largest]').replace('arr[right] > arr[largest]', 'arr[right] < arr[largest]')), null, 'min-heap');
assert.equal(scanHeap(`import heapq
def heap_sort(a):
    h = list(a)
    heapq.heapify(h)
    return [heapq.heappop(h) for _ in range(len(h))]`), null, 'heapq');
for (const s of SORTS.filter((x) => x.id !== 'sorting.heap-sort')) {
  assert.equal(scanHeap(DSA_DEFAULT_CODE[s.id]), null, `not ${s.id}`);
  assert.equal(s.facts.scan(code), null, `${s.id} does not claim the heap sort`);
}

// A broken build loop (top-down) leaves a list that is not a heap: warn, honest verdict.
const bad = code.replace('for i in range(n // 2 - 1, -1, -1):', 'for i in range(n // 2):');
assert.notEqual(bad, code);
const bf = framesOf(bad);
assert.ok(bf.some((f) => /not a max-heap/.test(f.warn)), 'broken build: heap warning');
assert.ok(bf.some((f) => /not the largest/.test(f.warn)) || /not sorted ✗/.test(bf.at(-1).caption), 'broken build: shows the damage');

console.log(`heap sort sim: ok (${live.length} frames, ${ref.cmp} comparisons (${ref.build} to build), ${ref.sinkSwaps} sink swaps + ${ref.rootSwaps} root swaps, max sink depth ${ref.maxDepth})`);
