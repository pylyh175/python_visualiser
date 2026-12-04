// Counting sort sim (2026-12-02 counting sort design): runs runner.py on the
// default code with CPython, replays the trace through the pure facts module,
// and checks the counts per phase, every case the template's "What to watch"
// comment lists, the output row / counts row / slot brackets / flights on
// every frame, stability, other counting sort shapes (the original countSort,
// placing from the front, returning the output), the shapes it must refuse,
// negative values without the shift, and a broken running total.
//   node tests/counting.sim.mjs          → assertions
//   node tests/counting.sim.mjs --dump   → one caption per step
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import { DSA_DEFAULT_CODE } from '../src/defaultCode.js';
import { scan as scanCounting, analyse } from '../src/panels/sorting/countingFacts.js';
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
  const s = scanCounting(code);
  assert.ok(s, 'scan finds the counting sort');
  return analyse(t.steps, s).filter(Boolean);
};

const code = DSA_DEFAULT_CODE['sorting.counting-sort'];
const trace = run(code);
assert.equal(trace.error, null, 'default code runs without error');
const scan = scanCounting(code);
const facts = analyse(trace.steps, scan);

if (process.argv.includes('--dump')) {
  facts.forEach((f, i) => console.log(`${i} L${trace.steps[i].line} ${f ? `${f.event} ${f.caption}` : '-'}`));
  process.exit(0);
}

assert.deepEqual(
  [scan.A, scan.C, scan.X, scan.M, scan.K, scan.Y, scan.O, scan.P, scan.I, scan.reversed,
    scan.countLine, scan.totalsLine, scan.posLine, scan.writeLine, scan.decLine, scan.copyLine, scan.minVar, scan.maxVar],
  ['arr', 'counts', 'num', 'min_val', 'k', 'num', 'output', 'position', 'i', true, 13, 18, 23, 24, 25, 29, 'min_val', 'max_val'], 'scan');

const input = [3, -1, 4, 0, 3, -2, 5, 3, 1, -1];
const live = facts.filter(Boolean);
const last = live.at(-1);
assert.equal(last.event, 'done', 'ends on the verdict');
assert.deepEqual([last.nCount, last.nTotal, last.nPlaced, last.nCopied, last.k, last.shift], [10, 7, 10, 10, 8, -2], 'counts per phase');
assert.deepEqual(last.arr, [...input].sort((a, b) => a - b), 'sorted');
assert.equal(last.caption, 'sorted ✓ — 0 comparisons: 10 counts + 7 running-total steps + 10 placements + 10 copies, O(n + k) with n = 10, k = 8. No item is compared with another, so it beats n·log₂n ≈ 33 — but it only works on integers and needs 8 counters + 10 output slots: a range like 1..1 000 000 would need a million counters. Stable ✓: -1ᵃ, -1ᵇ and 3ᵃ, 3ᵇ, 3ᶜ kept their order.');
assert.ok(last.stable, 'stable');

// Every case the template's "What to watch" comment promises.
const caps = live.map((f) => f.caption);
const has = (c, msg) => assert.ok(caps.includes(c), `${msg}: missing caption\n  ${c}`);
has('max_val = 5: the values span -2..5, so 8 counters are needed (k = 8)', 'range');
has('counts = [0] * 8: one counter per possible value -2..5 — counts[v - min_val] counts the value v (min_val = -2). Phase 1: count how often each value occurs', 'phase 1');
has('num = -2 (arr[5]) → its counter is counts[num - min_val] = counts[-2 - (-2)] = counts[0]', 'the minimum shifts to counter 0');
has('num = 0 (arr[3]) → its counter is counts[num - min_val] = counts[0 - (-2)] = counts[2]', 'zero as a value');
has('counts[5] (the 3s) is now 3 — 8/10 counted', 'three 3s');
has('phase 2: running totals. The counts [1, 2, 1, 1, 0, 3, 1, 1] add up to 10 (no 2 in the list: zero). Each counter now becomes how many items are ≤ its value', 'phase 2');
has('counts[4] = 0 + 5 = 5: 5 items are ≤ 2 — no 2 in the list, so the total does not grow', 'a zero count');
has('counts[5] = 3 + 5 = 8: 8 items are ≤ 3 — the 3s end just before slot 8', 'the 3s end at slot 8');
has('num = -1ᵇ (arr[9]) → counts[1] = 3: the -1s\' next free slot is 3 − 1 = 2', 'placing from the back');
has('counts[5] = 7: the next 3 will go to slot 6', 'decrement moves the next slot');
has('3ᵃ placed in output[5] — 10/10 placed', 'first 3 lands last, in the lowest slot');
has('phase 4: output = [-2, -1, -1, 0, 1, 3, 3, 3, 4, 5] is sorted — copy it back into arr', 'phase 4');

const sorted = [...input].sort((a, b) => a - b);
let flights = 0;
for (const f of live) {
  checkFrame(f, `frame ${f.event}`);
  assert.equal(f.warn, '', `no invariant warning on the demo: ${f.warn}`);
  flights += f.flights.length;
  const ev = f.event;
  if (ev === 'count') assert.equal(f.flights.length, 1, 'a count flies to its counter');
  if (ev === 'count') assert.ok(f.flights[0].to.row === 0, 'into the counts row');
  if (ev === 'place') assert.deepEqual(Object.keys(f.flights[0].to), ['lane'], 'a placement flies into the output row');
  if (ev === 'copy') assert.deepEqual(Object.keys(f.flights[0].from), ['lane'], 'a copy flies up from the output row');
  // The output row only shows written slots, each already holding its sorted value.
  if (f.lane) f.lane.values.forEach((x, s) => { if (x != null) assert.equal(x, sorted[s], `output[${s}] holds its sorted value`); });
  // Brackets: every value's slots, the next free slot inside its bracket.
  if (f.phase >= 3) {
    assert.equal(f.tree.length, 8, 'one bracket per value');
    for (const t of f.tree) if (t.lo <= t.hi) for (let s = t.lo; s <= t.hi; s++) assert.equal(String(sorted[s]), t.label.split(/[: ×]/)[0], `slot ${s} in ${t.label}`);
  }
  // Final means final.
  for (const [k, tags] of Object.entries(f.tags)) if (tags.includes('done')) assert.equal(f.arr[k], sorted[k], `done at ${k}`);
}
assert.equal(flights, 30, '10 counts + 10 placements + 10 copies fly');
assert.ok(live.some((f) => f.tree.some((t) => t.label === '2: none')), '2 gets no slots');
assert.ok(live.some((f) => f.tree.some((t) => t.label === '3 ×3: 5–7' && t.pivot === 6)), 'the 3s\' next slot moves left');

// Other shapes: the original countSort (no shift), placing from the front
// (unstable), returning the output list (no copy back).
const orig = `def countSort(arr):
    max_val = max(arr)
    count = [0] * (max_val + 1)
    output = [0] * len(arr)

    for num in arr:
        count[num] += 1

    for i in range(1, len(count)):
        count[i] += count[i - 1]

    for num in reversed(arr):
        output[count[num] - 1] = num
        count[num] -= 1

    for i in range(len(arr)):
        arr[i] = output[i]

    return arr


arr = [4, 2, 2, 8, 3, 3, 1]
sorted_arr = countSort(arr)
print("Sorted array is:", sorted_arr)`;
const of = framesOf(orig);
of.forEach((f) => checkFrame(f, 'original'));
assert.ok(of.every((f) => f.warn === ''), 'original: no warning');
assert.deepEqual(of.at(-1).arr, [1, 2, 2, 3, 3, 4, 8], 'original: sorted');
assert.match(of.at(-1).caption, /^sorted ✓ .* k = 9\. .*Stable ✓/, 'original: k = max + 1, stable');
assert.ok(of.some((f) => f.caption === 'num = 2ᵃ (arr[1]) → its counter is count[2]'), 'original: no shift');

const forward = code.replace('for num in reversed(arr):', 'for num in arr:');
assert.notEqual(forward, code);
const ff = framesOf(forward);
assert.ok(isSorted(ff.at(-1).arr), 'front: still sorted');
assert.equal(ff.at(-1).stable, false, 'front: not stable');
assert.match(ff.at(-1).caption, /Not stable ✗: -1ᵇ ended before -1ᵃ \(placing from the front reverses equal items\)/, 'front: verdict');

const ret = code.replace('    for i in range(len(arr)):\n        arr[i] = output[i]\n\n    return arr', '    return output');
assert.notEqual(ret, code);
const rf = framesOf(ret);
assert.equal(rf.at(-1).event, 'done', 'return output: verdict');
assert.match(rf.at(-1).caption, /^sorted ✓ .*10 placements, O\(n \+ k\)/, 'return output: no copies');

// Negative values without the shift: counts[-1] is the last counter.
const neg = orig.replace('arr = [4, 2, 2, 8, 3, 3, 1]', 'arr = [2, -1, 0]');
const nf = framesOf(neg);
assert.ok(nf.some((f) => /a negative index counts from the END/.test(f.warn)), 'negative without shift: warning');

// Shapes it must refuse: no running totals, other sorts.
assert.equal(scanCounting(`def counting_sort(arr):
    counts = [0] * (max(arr) + 1)
    for num in arr:
        counts[num] += 1
    out = []
    for v, c in enumerate(counts):
        out += [v] * c
    return out`), null, 'no running totals');
for (const s of SORTS.filter((x) => x.id !== 'sorting.counting-sort')) {
  assert.equal(scanCounting(DSA_DEFAULT_CODE[s.id]), null, `not ${s.id}`);
  assert.equal(s.facts.scan(code), null, `${s.id} does not claim the counting sort`);
}

// A broken running total (starts at 2): the totals go wrong, and it shows.
const bad = code.replace('for k in range(1, len(counts)):', 'for k in range(2, len(counts)):');
assert.notEqual(bad, code);
const bt = run(bad);
const bf = analyse(bt.steps, scanCounting(bad)).filter(Boolean);
assert.ok(bf.some((f) => /last running total|already filled|outside the/.test(f.warn)), 'broken totals: warning');

console.log(`counting sort sim: ok (${live.length} frames, 0 comparisons: ${last.nCount} counts + ${last.nTotal} totals + ${last.nPlaced} placements + ${last.nCopied} copies, n = 10, k = 8)`);
