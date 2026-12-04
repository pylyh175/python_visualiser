// Radix sort sim (2026-12-03 radix sort design): runs runner.py on the
// default code with CPython, replays the trace through the pure facts module,
// and checks the counts per pass, every case the template's "What to watch"
// comment lists, the bars / output row / counts row / brackets / ladder on
// every frame, stability, the other radix shapes (the original with an index
// loop, the split counting_sort(arr, exp) helper), placing from the front,
// negative values, a broken running total and the shapes it must refuse.
//   node tests/radix.sim.mjs          → assertions
//   node tests/radix.sim.mjs --dump   → one caption per step
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import { DSA_DEFAULT_CODE } from '../src/defaultCode.js';
import { scan as scanRadix, analyse } from '../src/panels/sorting/radixFacts.js';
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
  const s = scanRadix(code);
  assert.ok(s, 'scan finds the radix sort');
  const fr = analyse(t.steps, s).filter(Boolean);
  fr.forEach((f) => checkFrame(f, `frame ${f.event}`));
  return fr;
};

const code = DSA_DEFAULT_CODE['sorting.radix-sort'];
const trace = run(code);
assert.equal(trace.error, null, 'default code runs without error');
const scan = scanRadix(code);
const facts = analyse(trace.steps, scan);

if (process.argv.includes('--dump')) {
  facts.forEach((f, i) => console.log(`${i} L${trace.steps[i].line} ${f ? `${f.event} ${f.caption}` : '-'}`));
  process.exit(0);
}

assert.deepEqual(
  [scan.A, scan.C, scan.E, scan.K, scan.I, scan.M, scan.W, scan.O, scan.backward,
    scan.whileLine, scan.countLine, scan.totalsLine, scan.writeLine, scan.decLine, scan.copyLine, scan.expLine],
  ['arr', 'count', 'exp', 'd', 'i', 'max_num', 'exp', 'output', true, 15, 20, 25, 34, 35, 39, 41], 'scan');

const input = [170, 45, 75, 90, 802, 24, 2, 66, 45, 41];
const sorted = [...input].sort((a, b) => a - b);
const live = facts.filter(Boolean);
const last = live.at(-1);
assert.equal(last.event, 'done', 'ends on the verdict');
assert.equal(last.passes, 3, 'one pass per digit of 802');
assert.deepEqual(last.totals, { count: 30, total: 27, place: 30, copy: 30 }, 'work per phase');
assert.deepEqual(last.arr, sorted, 'sorted');
assert.ok(last.stable, 'stable');
assert.equal(last.caption, 'sorted ✓ — 0 comparisons: 3 passes (one per digit of max_num = 802), 30 counts + 27 running totals + 30 placements + 30 copies: O(d·(n + b)) with d = 3 digits, n = 10, b = 10 buckets. Counting sort on this list would need 801 counters (2..802); radix sort reuses 10, once per digit. The cost grows with the digits: a 64-bit number can have up to 20. Every pass was stable ✓ (45ᵃ, 45ᵇ in input order): that is what lets each pass keep the work of the ones before.');

// The ladder: the list after every pass, as the template's comment lists it.
assert.deepEqual(last.ladder.rows.map((r) => [r.label, r.values]), [
  ['input', input],
  ['by ones', [170, 90, 41, 802, 2, 24, 45, 75, 45, 66]],
  ['by tens', [802, 2, 24, 41, 45, 45, 66, 170, 75, 90]],
  ['by hundreds', sorted],
], 'ladder rows');
assert.equal(last.ladder.width, 3, 'numbers padded to 3 digits');
assert.deepEqual(last.ladder.rows[2].ids, [4, 6, 5, 9, 1, 8, 7, 0, 2, 3], 'identities follow the items');

// Every case the template's "What to watch" comment promises.
const caps = live.map((f) => f.caption);
const has = (c, msg) => assert.ok(caps.includes(c), `${msg}: missing caption\n  ${c}`);
has('max_num = 802 has 3 digits, so 3 passes: ones, tens, hundreds', 'digits of the max');
has('802 // 1 = 802 > 0: 802 still has a ones digit → pass 1, by the ones digit', 'first check');
has('exp = 1000. 802 // 1000 = 0: 802 has no thousands digit, so stop — 3 passes, one per digit of max_num', 'the loop stops');
has('170 (arr[0]): its ones digit is (170 // 1) % 10 = 0', 'a 0 digit at the end');
has('802 (arr[3]): its tens digit is (802 // 10) % 10 = 0', 'a 0 digit inside');
has('2 (arr[4]): its tens digit is (2 // 10) % 10 = 0', 'a short number reads 0');
has('running totals: the counts [2, 1, 2, 0, 1, 3, 1, 0, 0, 0] add up to 10 (no ones digit 3, 7, 8, 9: zero). count[d] becomes how many items have a ones digit ≤ d', 'empty buckets');
has('count[5] = 3 + 6 = 9: 9 items have a ones digit ≤ 5 — digit 5 ends just before slot 9', 'three 5s');
has('45ᵃ → output[6], just before 75: both have ones digit 5. 45ᵃ was before 75 in the input, and it stays that way (stable)', 'three 5s in input order');
has('41 → output[3], just before 45ᵃ: both have tens digit 4. 41 was before 45ᵃ after pass 1, and it stays that way (stable) — in the input it was after; an earlier pass fixed that, and this one keeps it', 'why stability matters');
has('802 → output[0], just before 2: both have tens digit 0. 802 was before 2 after pass 1, and it stays that way (stable)', '802 and 2 share bucket 0');
has('170 → output[7], just before 75: both have tens digit 7. 170 was before 75 after pass 1, and it stays that way (stable)', '170 and 75 tie on 7');
has('running totals: the counts [8, 1, 0, 0, 0, 0, 0, 0, 1, 0] add up to 10 (no hundreds digit 2, 3, 4, 5, 6, 7, 9: zero). count[d] becomes how many items have a hundreds digit ≤ d', '8 numbers in bucket 0');
has('pass 2: sort by the tens digit (exp = 10). arr is already sorted by its last digit; a stable sort by the tens digit keeps that order among equal tens digits, so afterwards arr is sorted by its last 2 digits', 'why LSD works');

let flights = 0;
for (const f of live) {
  assert.equal(f.warn, '', `no invariant warning on the demo: ${f.warn}`);
  flights += f.flights.length;
  if (f.event === 'count') assert.deepEqual(Object.keys(f.flights[0].to), ['row', 'k'], 'a count flies to its counter');
  if (f.event === 'place') assert.deepEqual(Object.keys(f.flights[0].to), ['lane'], 'a placement flies into the output row');
  if (f.event === 'copy') assert.deepEqual(Object.keys(f.flights[0].from), ['lane'], 'a copy flies up from the output row');
  // The digit underlined is the pass's digit; the ladder's amber digit too.
  if (f.digit != null) assert.equal(f.digit, f.pass - 1, 'digit = pass place');
  if (f.ladder.place != null) assert.equal(f.ladder.place, f.pass - 1, 'ladder place = pass place');
  // Brackets: every slot of a bracket holds (or will hold) that digit.
  const mod = 10 ** f.pass, after = [...f.ladder.rows.at(-1).values];
  if (f.tree.length && f.phase === 3) {
    const want = [...after].sort((a, b) => ((Math.floor(a / (mod / 10)) % 10) - (Math.floor(b / (mod / 10)) % 10)));
    for (const t of f.tree) for (let k = t.lo; k <= t.hi; k++) assert.equal(String(Math.floor(want[k] / (mod / 10)) % 10), /^d=(\d)/.exec(t.label)[1], `slot ${k} in ${t.label}`);
  }
  // Final means final.
  for (const [k, tags] of Object.entries(f.tags)) if (tags.includes('done')) assert.equal(f.arr[k], sorted[k], `done at ${k}`);
}
assert.equal(flights, 90, '30 counts + 30 placements + 30 copies fly');

// Your original version: index loop, no return, the list at module level.
const orig = `def radix_sort(arr):
    max_num = max(arr)
    exp = 1  # Represents current digit place (1, 10, 100, ...)

    while max_num // exp > 0:
        n = len(arr)
        output = [0] * n
        count = [0] * 10  # For digits 0–9

        # Count occurrences of each digit
        for num in arr:
            index = (num // exp) % 10
            count[index] += 1

        # Convert count[] to actual positions
        for i in range(1, 10):
            count[i] += count[i - 1]

        # Build output array (in reverse for stability)
        for i in range(n - 1, -1, -1):
            index = (arr[i] // exp) % 10
            output[count[index] - 1] = arr[i]
            count[index] -= 1

        # Copy output to arr[]
        for i in range(n):
            arr[i] = output[i]

        exp *= 10

arr = [170, 45, 75, 90, 802, 24, 2, 66]
radix_sort(arr)
print(arr)`;
const of = framesOf(orig);
assert.ok(of.every((f) => f.warn === ''), 'original: no warning');
assert.equal(of.at(-1).event, 'done', 'original: verdict');
assert.deepEqual(of.at(-1).arr, [2, 24, 45, 66, 75, 90, 170, 802], 'original: sorted');
assert.match(of.at(-1).caption, /^sorted ✓ .*3 passes.*Every pass was stable ✓/, 'original: verdict text');

// The split version: counting_sort(arr, exp) called once per pass.
const split = `def counting_sort(arr, exp1):
    n = len(arr)
    output = [0] * (n)
    count = [0] * (10)
    for i in range(0, n):
        index = arr[i] // exp1
        count[index % 10] += 1
    for i in range(1, 10):
        count[i] += count[i - 1]
    i = n - 1
    while i >= 0:
        index = arr[i] // exp1
        output[count[index % 10] - 1] = arr[i]
        count[index % 10] -= 1
        i -= 1
    i = 0
    for i in range(0, len(arr)):
        arr[i] = output[i]


def radix_sort(arr):
    max1 = max(arr)
    exp = 1
    while max1 / exp >= 1:
        counting_sort(arr, exp)
        exp *= 10


arr = [170, 45, 75, 90, 802, 24, 2, 66]
radix_sort(arr)
print(arr)`;
const sf = framesOf(split);
assert.ok(sf.every((f) => f.warn === ''), 'split: no warning');
assert.deepEqual(sf.at(-1).arr, [2, 24, 45, 66, 75, 90, 170, 802], 'split: sorted');
assert.equal(sf.at(-1).passes, 3, 'split: 3 passes');
assert.ok(sf.some((f) => f.caption === 'exp = 1000. 802 / 1000 = 0.802: 802 has no thousands digit, so stop — 3 passes, one per digit of max1'), 'split: float division check');

// Placing from the front reverses ties: the passes undo each other.
const forward = code.replace('for num in reversed(arr):', 'for num in arr:');
assert.notEqual(forward, code);
const ff = framesOf(forward);
assert.equal(ff.at(-1).stable, false, 'front: not stable');
assert.ok(ff.some((f) => /this pass reverses ties ✗/.test(f.caption)), 'front: the flipped tie is named');
assert.equal(isSorted(ff.at(-1).arr), false, 'front: the demo comes out unsorted');
assert.match(ff.at(-1).caption, /^returned, but arr is not sorted ✗ Not stable ✗: in pass 1 /, 'front: verdict');

// Negative values: Python's floor division gives a wrong digit.
const neg = code.replace('print(radix_sort([170, 45, 75, 90, 802, 24, 2, 66, 45, 41]))', 'print(radix_sort([-5, 3]))');
assert.notEqual(neg, code);
const nf = framesOf(neg);
assert.ok(nf.some((f) => /-5 is negative: \(-5 \/\/ 1\) % 10 = 5/.test(f.warn)), 'negative: warning');

// A broken running total (starts at 2): it shows.
const bad = code.replace('for d in range(1, 10):', 'for d in range(2, 10):');
assert.notEqual(bad, code);
const bf = analyse(run(bad).steps, scanRadix(bad)).filter(Boolean);
assert.ok(bf.some((f) => /last running total|already filled|outside digit|not sorted by its/.test(f.warn)), 'broken totals: warning');

// Shapes it must refuse: the bucket-list version, other sorts.
assert.equal(scanRadix(`def radix_sort(arr):
    max_num = max(arr)
    exp = 1
    while max_num // exp > 0:
        buckets = [[] for _ in range(10)]
        for num in arr:
            buckets[(num // exp) % 10].append(num)
        arr = [x for b in buckets for x in b]
        exp *= 10
    return arr`), null, 'bucket lists');
for (const s of SORTS.filter((x) => x.id !== 'sorting.radix-sort')) {
  assert.equal(scanRadix(DSA_DEFAULT_CODE[s.id]), null, `not ${s.id}`);
  assert.equal(s.facts.scan(code), null, `${s.id} does not claim the radix sort`);
  assert.equal(s.facts.scan(orig), null, `${s.id} does not claim the original radix sort`);
  assert.equal(s.facts.scan(split), null, `${s.id} does not claim the split radix sort`);
}

console.log(`radix sort sim: ok (${live.length} frames, 3 passes, 0 comparisons: ${last.totals.count} counts + ${last.totals.total} totals + ${last.totals.place} placements + ${last.totals.copy} copies, n = 10, d = 3)`);
