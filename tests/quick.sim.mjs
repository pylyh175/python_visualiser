// Quick sort sim (2026-12-02 quick sort design): runs runner.py on the
// default code with CPython, replays the trace through the pure facts module,
// and checks the counts against a reference run, every case the template's
// "What to watch" comment lists, the zones / guide / tree on every frame,
// other Lomuto shapes, the shapes it must refuse, and a broken final swap.
//   node tests/quick.sim.mjs          → assertions
//   node tests/quick.sim.mjs --dump   → one caption per step
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import { DSA_DEFAULT_CODE } from '../src/defaultCode.js';
import { scan as scanQuick, analyse } from '../src/panels/sorting/quickFacts.js';
import { scan as scanInsertion } from '../src/panels/sorting/insertionFacts.js';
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
  return analyse(t.steps, scanQuick(code)).filter(Boolean);
};

const code = DSA_DEFAULT_CODE['sorting.quick-sort'];
const trace = run(code);
assert.equal(trace.error, null, 'default code runs without error');
const scan = scanQuick(code);
const facts = analyse(trace.steps, scan);

if (process.argv.includes('--dump')) {
  facts.forEach((f, i) => console.log(`${i} L${trace.steps[i].line} ${f ? `${f.event ?? '-'} (${f.lo ?? '-'},${f.hi ?? '-'}) i=${f.i ?? '-'} b=${f.b ?? '-'} ${f.caption}` : '-'}`));
  process.exit(0);
}

assert.deepEqual(
  [scan.fn, scan.partFn, scan.A, scan.I, scan.B, scan.P, scan.op, scan.pivotVar, scan.midLine, scan.pivotLine, scan.bInitLine,
    scan.forLine, scan.cmpLine, scan.incLine, scan.swapLine, [...scan.parkLines], [...scan.placeLines], scan.recCallLines],
  ['quick_sort_aux', 'partition', 'arr', 'i', 'boundary', 'pivot', '<', 'mid', 17, 18, 22, 23, 24, 26, 27, [19], [31], [11, 12]], 'scan');

// Reference run of the demo input: the template's algorithm, counted.
const input = [6, 4, 7, 2, 5, 10, 9, 1, 8, 5];
const ref = { cmp: 0, swaps: 0, noops: 0, calls: 0, maxDepth: 0, parts: [], bases: [] };
{
  const a = [...input];
  const swap = (x, y) => { if (x === y) ref.noops++; else { ref.swaps++; [a[x], a[y]] = [a[y], a[x]]; } };
  const aux = (lo, hi, d) => {
    ref.calls++;
    ref.maxDepth = Math.max(ref.maxDepth, d);
    if (lo >= hi) { ref.bases.push([lo, hi]); return; }
    const mid = Math.floor((lo + hi) / 2), pivot = a[mid];
    swap(lo, mid);
    let b = lo;
    for (let i = lo + 1; i <= hi; i++) { ref.cmp++; if (a[i] < pivot) { b++; swap(i, b); } }
    swap(lo, b);
    ref.parts.push({ lo, hi, mid, pivot, at: b });
    aux(lo, b - 1, d + 1);
    aux(b + 1, hi, d + 1);
  };
  aux(0, a.length - 1, 0);
  assert.ok(isSorted(a), 'reference sorts');
}
const live = facts.filter(Boolean);
const last = live.at(-1);
assert.equal(last.event, 'done', 'ends on the verdict');
assert.deepEqual([last.comparisons, last.swaps, last.noops, last.calls, last.maxDepth], [ref.cmp, ref.swaps, ref.noops, ref.calls, ref.maxDepth], 'counts match the reference run');
assert.deepEqual([ref.cmp, ref.swaps, ref.noops, ref.calls, ref.maxDepth], [21, 15, 8, 13, 4], 'the demo numbers the spec quotes');
assert.equal(last.caption, 'sorted ✓ — 21 comparisons in 13 calls, max depth 4. Balanced splits cost about n·log₂n ≈ 33; the worst case (every pivot the smallest or largest of its range) costs n(n−1)/2 = 45');

// Every case the template's "What to watch" comment promises.
const caps = live.map((f) => f.caption);
const has = (c, msg) => assert.ok(caps.includes(c), `${msg}: missing caption\n  ${c}`);
has('pivot = arr[4] = 5 — items < 5 will end up on its left, items ≥ 5 (equal items too) on its right', 'first pivot');
has('pivot 5 parked at arr[0] (swapped with 6) — out of the way while the rest of the range is scanned', 'real park');
has('the pivot already sits at arr[0], so the park swap swaps it with itself — nothing moves', 'no-op park, partition(0, 1)');
has('the pivot already sits at arr[6], so the park swap swaps it with itself — nothing moves', 'no-op park, partition(6, 7)');
has('i == boundary (1): arr[1] swaps with itself — nothing moves; 4 is already in the smaller zone', 'no-op inner swap at i = 1');
has('swapped: 2 joins the smaller zone at arr[2]; 7 moves to arr[3], still on the right', 'real inner swap');
has('comparison #9: arr[9] = 5 < pivot 5? → no: 5 stays on the right — 5 is not < 5, so equal items stay right', 'equal item stays right');
has('pivot 5 swapped into arr[3] — its final position: 3 items on its left, 6 items on its right. Next: left quick_sort_aux(0, 2), right quick_sort_aux(4, 9)', 'first placement');
has('pivot 4 swapped into arr[2] — its final position: 2 items on its left, 0 items on its right (it was the largest). Next: left quick_sort_aux(0, 1), right quick_sort_aux(3, 2)', 'largest pivot');
has('pivot 9 swapped into arr[8] — its final position: 4 items on its left, 1 item on its right. Next: left quick_sort_aux(4, 7), right quick_sort_aux(9, 9)', 'pivot 9 lands at 8');
has('pivot 7 stays at arr[6] (swapped with itself) — its final position: 0 items on its left, 1 item on its right (it was the smallest). Next: left quick_sort_aux(6, 5), right quick_sort_aux(7, 7)', 'smallest pivot');
for (const [lo, hi] of ref.bases) {
  has(lo > hi ? `quick_sort_aux(${lo}, ${hi}): empty range — nothing to sort, the base case returns at once`
    : `quick_sort_aux(${lo}, ${hi}): one item, ${last.arr[lo]} — already in its final position (base case)`, `base case (${lo}, ${hi})`);
}
for (const p of ref.parts) assert.ok(live.some((f) => f.event === 'place' && f.placed === p.at), `pivot ${p.pivot} placed at ${p.at}`);

const sorted = [...input].sort((x, y) => x - y);
let prevDone = 0;
for (const f of live) {
  assert.equal(f.warn, '', `no invariant warning on the demo: ${f.warn}`);
  checkFrame(f, `frame ${f.event}`);
  const tagged = (t) => Object.keys(f.tags).filter((k) => f.tags[k].includes(t)).map(Number);
  // done = final: the value already sits where the sorted array has it, and stays.
  for (const k of tagged('done')) assert.equal(f.arr[k], sorted[k], `done at ${k} is final`);
  assert.ok(tagged('done').length >= prevDone, 'final positions only grow');
  prevDone = tagged('done').length;
  // Zones: the smaller zone holds smaller items; the pivot is the key.
  if (f.pivot != null) {
    for (const k of tagged('less')) assert.ok(f.arr[k] < f.pivot, `less zone at ${k} holds ${f.arr[k]} < ${f.pivot}`);
    for (const k of tagged('more')) assert.ok(f.arr[k] >= f.pivot, `more zone at ${k} holds ${f.arr[k]} ≥ ${f.pivot}`);
    assert.deepEqual(f.guide, { value: f.pivot, from: f.lo, to: f.hi, label: `pivot = ${f.pivot}` }, 'guide at the pivot over the active range');
  } else assert.equal(f.guide, null, 'no guide outside a partition');
  if (f.slot != null && f.placed == null && f.event !== 'place') assert.equal(f.arr[f.slot], f.pivot, 'the key slot holds the pivot');
  // Outside the active call everything is dimmed.
  if (f.lo != null && f.event !== 'done') for (let k = 0; k < f.n; k++) assert.equal((f.tags[k] || []).includes('out'), k < f.lo || k > f.hi, `out at ${k}`);
  // Tree: one active node at most, at the current depth.
  const act = f.tree.filter((t) => t.state === 'active');
  assert.ok(act.length <= 1, 'one active call');
  if (act.length) assert.deepEqual([act[0].lo, act[0].hi, act[0].depth], [f.lo, f.hi, f.depth], 'the active node is the current call');
  // Swaps: a real one is two moves, a no-op pulses in place.
  if (['park', 'swap', 'place'].includes(f.event)) assert.ok(f.moves.length === 2 || f.flashes.some((x) => x.cls === 'sb-noop'), `${f.event} animates`);
}
assert.equal(last.tree.length, ref.calls, 'one tree node per call');
assert.ok(last.tree.every((t) => t.state === 'done'), 'every call finished');
assert.equal(last.badges.at(-1).text, 'final 10 / 10');

// Other Lomuto shapes: last-element pivot with <=, and partition inlined.
const classic = `def partition(a, low, high):
    pivot = a[high]
    i = low - 1
    for j in range(low, high):
        if a[j] <= pivot:
            i += 1
            a[i], a[j] = a[j], a[i]
    a[i + 1], a[high] = a[high], a[i + 1]
    return i + 1

def quick(a, low, high):
    if low < high:
        p = partition(a, low, high)
        quick(a, low, p - 1)
        quick(a, p + 1, high)

data = [3, 7, 1, 7, 2, 9, 4]
quick(data, 0, len(data) - 1)
print(data)`;
const inline = `def qs(arr, lo, hi):
    if lo >= hi:
        return
    pivot = arr[lo]
    b = lo
    for i in range(lo + 1, hi + 1):
        if pivot > arr[i]:
            b += 1
            arr[i], arr[b] = arr[b], arr[i]
    arr[lo], arr[b] = arr[b], arr[lo]
    qs(arr, lo, b - 1)
    qs(arr, b + 1, hi)
    return arr
print(qs([5, 1, 4, 2, 8, 2], 0, 5))`;
for (const [name, src] of [['last-pivot <=', classic], ['inline partition', inline]]) {
  const fr = framesOf(src);
  fr.forEach((f) => checkFrame(f, name));
  const end = fr.at(-1);
  assert.equal(end.event, 'done', `${name}: verdict`);
  assert.ok(isSorted(end.arr) && end.final.length === end.n, `${name}: sorted, every item final`);
  assert.ok(fr.every((f) => f.warn === ''), `${name}: no warning`);
}
assert.ok(framesOf(classic).some((f) => f.caption.includes('(equal items go left)')), '<= sends equal items left');

// Shapes it must refuse: Hoare partition, list comprehensions, other sorts.
assert.equal(scanQuick(`def qs(a, lo, hi):
    if lo < hi:
        p = a[(lo + hi) // 2]
        i, j = lo, hi
        while i <= j:
            while a[i] < p: i += 1
            while a[j] > p: j -= 1
            if i <= j:
                a[i], a[j] = a[j], a[i]
                i += 1; j -= 1
        qs(a, lo, j); qs(a, i, hi)`), null, 'Hoare partition');
assert.equal(scanQuick(`def qs(a):
    if len(a) <= 1: return a
    p = a[0]
    return qs([x for x in a[1:] if x < p]) + [p] + qs([x for x in a[1:] if x >= p])`), null, 'list comprehensions');
for (const id of ['sorting.bubble-sort', 'sorting.selection-sort', 'sorting.insertion-sort']) assert.equal(scanQuick(DSA_DEFAULT_CODE[id]), null, `not ${id}`);
assert.equal(scanInsertion(code), null, 'insertion does not claim quick sort');

// A broken final swap (pivot swapped with the end) warns and ends honestly.
const bad = code.replace('arr[start], arr[boundary] = arr[boundary], arr[start]', 'arr[start], arr[end] = arr[end], arr[start]');
assert.notEqual(bad, code);
const badFacts = framesOf(bad);
assert.ok(badFacts.some((f) => f.event === 'place' && /not between its zones/.test(f.warn)), 'buggy code: placement warning');
assert.match(badFacts.at(-1).caption, /not sorted ✗/, 'buggy code: honest verdict');

console.log(`quick sort sim: ok (${live.length} frames, ${ref.cmp} comparisons, ${ref.swaps} swaps + ${ref.noops} no-op, ${ref.calls} calls, max depth ${ref.maxDepth})`);
