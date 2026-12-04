// Tim sort sim (2026-12-03 tim sort design): runs runner.py on the default
// code with CPython, replays the trace through the pure facts module, and
// checks the work per step, every case the template's "What to watch" comment
// lists, the bars / float / temp row / plan tree on every frame, stability,
// the other shapes (your original list-returning merge, no "already in order"
// check), the unstable variants (< in the merge, >= in the insertion sort), a
// list shorter than one run, a broken copy back and the shapes it must refuse.
//   node tests/tim.sim.mjs          → assertions
//   node tests/tim.sim.mjs --dump   → one caption per step
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import { DSA_DEFAULT_CODE } from '../src/defaultCode.js';
import { scan as scanTim, analyse } from '../src/panels/sorting/timFacts.js';
import { scan as scanInsertion } from '../src/panels/sorting/insertionFacts.js';
import { SORTS } from '../src/panels/sorting/sorts.js';
import { checkFrame } from '../src/panels/kits/sortFacts.js';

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
  const s = scanTim(code);
  assert.ok(s, 'scan finds the tim sort');
  const fr = analyse(t.steps, s).filter(Boolean);
  fr.forEach((f) => checkFrame(f, `frame ${f.event}`));
  return fr;
};

const code = DSA_DEFAULT_CODE['sorting.tim-sort'];
const trace = run(code);
assert.equal(trace.error, null, 'default code runs without error');
const scan = scanTim(code);
const facts = analyse(trace.steps, scan);

if (process.argv.includes('--dump')) {
  facts.forEach((f, i) => console.log(`${i} L${trace.steps[i].line} ${f ? `${f.event} ${f.caption}` : '-'}`));
  process.exit(0);
}

assert.deepEqual(
  [scan.kind, scan.A, scan.R, scan.RV, scan.W, scan.S, scan.insFn, scan.mergeFn, scan.T, scan.mL, scan.mR, scan.mOp,
    scan.runCall, scan.whileLine, scan.loneLine, scan.checkLine, scan.mCmpLine, scan.copyLine, scan.growLine],
  ['temp', 'arr', 'MIN_RUN', 'start', 'size', 'start', 'insertion_sort', 'merge', 'temp', 'left', 'right', '<=',
    50, 54, 58, 60, 29, 64, 65], 'scan');

const input = [5, 2, 9, 5, 1, 5, 7, 8, 14, 12, 6, 4, 17, 15, 20, 16, 11, 3];
const sorted = [...input].sort((a, b) => a - b);
const live = facts.filter(Boolean);
const last = live.at(-1);
assert.equal(last.event, 'done', 'ends on the verdict');
assert.deepEqual(last.arr, sorted, 'sorted');
assert.deepEqual(last.totals, { icmp: 19, mcmp: 29, checks: 4, shifts: 12, writes: 42, copies: 42, skips: 1, merges: 3 }, 'work per step');
assert.ok(last.stable, 'stable');
assert.deepEqual([4, 5, 6].map((k) => last.ids[k]), [0, 3, 5], 'the three 5s end in input order');
assert.equal(last.tone, 'good');

// The plan: one row of runs, then one row per merge round, each node labelled.
assert.deepEqual(last.tree.map((x) => `${x.depth}:${x.lo}-${x.hi}:${x.label}`), [
  '0:0-3:2 shifts', '0:4-7:0 shifts', '0:8-11:6 shifts', '0:12-15:3 shifts', '0:16-17:1 shift',
  '1:0-7:7 cmp', '1:8-15:in order ✓', '1:16-17:lone',
  '2:0-15:10 cmp', '2:16-17:lone',
  '3:0-17:12 cmp',
], 'plan tree');
const first = live.find((f) => f.tree.length);
assert.ok(first.tree.every((x) => x.state === 'todo' || x.lo === 0), 'the whole plan shows from the start, faint');

// Every case the template's "What to watch" comment promises.
const caps = live.map((f) => f.caption);
const has = (c, msg) => assert.ok(caps.includes(c), `${msg}: missing caption\n  ${c}`);
has('step 1: cut arr into runs of 4 (0–3, 4–7, 8–11, 12–15, 16–17; the last is shorter) and insertion-sort each — insertion sort is fast on short runs. run 1/5: arr[0..3] = [5, 2, 9, 5]', 'intro');
has('arr[1]=5ᵃ > key 5ᵇ → no: equal items stop here, so 5ᵃ stays ahead of 5ᵇ (stable)', 'insertion tie');
has('run 0–3 sorted: [2, 5ᵃ, 5ᵇ, 9] (4 comparisons, 2 shifts; sorted, not final)', 'run 1');
has('run 4–7 sorted: [1, 5ᶜ, 7, 8] (3 comparisons, 0 shifts; sorted, not final) — it was already sorted: only 3 comparisons, no shifts. That is why Tim sort uses insertion sort on short runs', 'sorted run');
has('run 8–11 sorted: [4, 6, 12, 14] (6 comparisons, 6 shifts; sorted, not final) — it was reversed, the worst case: 6 shifts, the most a run of 4 can need', 'reversed run');
has('run 16–17 sorted: [3, 11] (1 comparison, 1 shift; sorted, not final)', 'short last run');
has('size = 4 < 18: step 2, merge pairs of runs into runs of 8 — 0–3 with 4–7; 8–11 with 12–15; 16–17 has no partner', 'round 1');
has('5ᵃ <= 5ᶜ: equal — <= takes the left one first, so equal items keep their order (stable)', 'merge tie a');
has('5ᵇ <= 5ᶜ: equal — <= takes the left one first, so equal items keep their order (stable)', 'merge tie b');
has('temp[0..7] holds the merged run: 7 comparisons + 1 copied without comparing (the right run was used up first). Now copy it back', 'merge 1');
has('arr[11] = 14 <= arr[12] = 15: the left run already ends before the right one starts — skip, saving up to 7 comparisons and 16 copies', 'skip');
has('16–17 has no partner this round (a partner would start at arr[20], past the end): it waits for a bigger merge', 'lone');
has('temp[0..15] holds the merged run: 10 comparisons + 6 copied without comparing (the left run was used up first). Now copy it back', 'merge 2');
has('temp[0..17] holds the merged run: 12 comparisons + 6 copied without comparing (the right run was used up first). Now copy it back', 'merge 3');
has('arr[0..17] = [1, 2, 3, 4, 5, 5, 5, 6, 7, 8, 9, 11, 12, 14, 15, 16, 17, 20] is one sorted run of 18 — the whole list', 'last merge');
has('size = 32 ≥ 18: one run covers everything — done', 'loop ends');
assert.ok(last.caption.startsWith('sorted ✓ — 48 comparisons (19 in insertion sorts + 29 in merges) + 4 order checks, 12 shifts, 42 copies into temp and back, 1 merge skipped. On this list insertion sort alone would make 48 shifts (63 comparisons), merge sort alone 52 comparisons; n·log₂n ≈ 75. Stable ✓ (5ᵃ, 5ᵇ, 5ᶜ in input order).'), `verdict\n  ${last.caption}`);
assert.ok(!live.some((f) => f.warn), 'no warnings on the default code');
assert.equal(live.filter((f) => f.event === 'free').length, 13, 'items copied without a comparison: 1 + 6 + 6');
assert.equal(live.filter((f) => f.event === 'run-done').length, 5, 'five runs');

// Per frame: the float only in step 1, the temp row and flights only in a
// merge, moves only as shifts, done only at the end.
for (const f of live) {
  if (f.float) assert.equal(f.step, 1, `float outside step 1 (${f.event})`);
  if (f.flights.length) assert.ok(f.lane, `flight without the temp row (${f.event})`);
  if (f.lane) assert.equal(f.step, 2, `temp row outside step 2 (${f.event})`);
  assert.ok(f.moves.length <= 1, 'one shift at a time');
  if (f.moves.length) assert.equal(f.event, 'shift');
  for (const [k, t] of Object.entries(f.tags)) if (t.includes('done')) assert.equal(f.arr[k], sorted[k], `done on a bar not in its final place (${f.event})`);
  for (const t of f.tree) if (t.state === 'active') assert.ok(f.event !== 'done', 'nothing active at the end');
}
assert.equal(live.filter((f) => f.event === 'take' || f.event === 'free').every((f) => f.flights.length === 1 && 'lane' in f.flights[0].to), true, 'each write to temp flies a bar into the temp row');
assert.equal(live.filter((f) => f.event === 'copy' || f.event === 'merged').every((f) => f.flights.length === 1 && 'bar' in f.flights[0].to), true, 'each copy back flies into a bar');

// Your original version: merge(left, right) returns a new list, slice write-back.
const orig = `def insertion_sort(arr, left=0, right=None):
    if right is None:
        right = len(arr) - 1
    for i in range(left + 1, right + 1):
        key_item = arr[i]
        j = i - 1
        while j >= left and arr[j] > key_item:
            arr[j + 1] = arr[j]
            j -= 1
        arr[j + 1] = key_item
    return arr


def merge(left, right):
    if not left:
        return right
    if not right:
        return left
    if left[0] < right[0]:
        return [left[0]] + merge(left[1:], right)
    else:
        return [right[0]] + merge(left, right[1:])


def tim_sort(arr):
    min_run = 32
    n = len(arr)
    for i in range(0, n, min_run):
        insertion_sort(arr, i, min(i + min_run - 1, (n - 1)))
    size = min_run
    while size < n:
        for start in range(0, n, size * 2):
            midpoint = start + size
            end = min((start + size * 2 - 1), (n - 1))
            merged_array = merge(arr[start:midpoint], arr[midpoint:end + 1])
            arr[start:start + len(merged_array)] = merged_array
        size *= 2
    return arr


a = [5, 3, 1, 4, 6, 2]
sorted_list = tim_sort(a)
print("Sorted list using Tim Sort:", sorted_list)
`;
const o32 = framesOf(orig);
assert.equal(scanTim(orig).kind, 'list');
assert.deepEqual(o32.at(-1).arr, [1, 2, 3, 4, 5, 6], 'original sorts');
assert.equal(o32.at(-1).totals.merges, 0, 'min_run 32 > n: one run, no merge');
assert.ok(o32.at(-1).caption.includes('all in insertion sort: n ≤ min_run = 32, so one run covers the list and nothing is merged'), o32.at(-1).caption);
const o2 = framesOf(orig.replace('min_run = 32', 'min_run = 2').replace('a = [5, 3, 1, 4, 6, 2]', 'a = [5, 3, 1, 4, 6, 2, 9]'));
const o2l = o2.at(-1);
assert.deepEqual(o2l.arr, [1, 2, 3, 4, 5, 6, 9]);
assert.deepEqual([o2l.totals.icmp, o2l.totals.mcmp, o2l.totals.merges], [3, 10, 3], 'original: comparisons in the recursive merge');
assert.ok(o2.some((f) => f.event === 'listmerge' && f.caption.startsWith('merge() is building a new list (recursion depth 3)')), 'held frame during the recursive merge');
assert.ok(o2.some((f) => f.event === 'slice' && f.caption === 'arr[0..3] = [1, 3, 4, 5]: the merged list is written back in one step'), 'slice write-back');
assert.ok(o2l.tree.filter((x) => x.depth > 0).every((x) => x.label === 'one step'), 'merged in one step');

// Without the "already in order" check: 8–15 is merged too.
const noskip = code.replace(/            if arr\[mid\] <= arr\[mid \+ 1\]:\n                continue[^\n]*\n/, '');
assert.notEqual(noskip, code);
const nk = framesOf(noskip).at(-1);
assert.equal(scanTim(noskip).checkLine, null);
assert.deepEqual([nk.totals.mcmp, nk.totals.merges, nk.totals.skips], [33, 4, 0], 'no skip: 4 merges, 33 comparisons');
assert.deepEqual(nk.arr, sorted);

// < in the merge: a tie takes the right item.
const lt = framesOf(code.replace('arr[left] <= arr[right]', 'arr[left] < arr[right]'));
assert.ok(lt.some((f) => f.warn === '5ᵃ < 5ᶜ is false for equal items: the right one goes first, so equal items swap order — use <= to keep the sort stable'), 'merge < warns');
assert.ok(!lt.at(-1).stable && lt.at(-1).caption.includes('Not stable ✗'), 'merge < is unstable');

// >= in the insertion sort: an equal item is shifted past.
const ge = framesOf(code.replace('arr[j] > key', 'arr[j] >= key'));
assert.ok(ge.some((f) => f.warn.startsWith('arr[1] >= key is true for an equal item')), 'insertion >= warns');
assert.ok(!ge.at(-1).stable, 'insertion >= is unstable');

// A list shorter than one run: insertion sort only.
const small = framesOf(code.replace('print(tim_sort([5, 2, 9, 5, 1, 5, 7, 8, 14, 12, 6, 4, 17, 15, 20, 16, 11, 3]))', 'print(tim_sort([3, 1, 2]))'));
assert.deepEqual(small.at(-1).arr, [1, 2, 3]);
assert.equal(small.at(-1).tree.length, 1, 'one run, no merge rounds');

// A broken copy back (range stops one short): warned, and the verdict says so.
const bad = code.replace('            for i in range(start, end + 1):\n                arr[i] = temp[i]', '            for i in range(start, end):\n                arr[i] = temp[i]');
assert.notEqual(bad, code);
const bf = analyse(run(bad).steps, scanTim(bad)).filter(Boolean);
assert.ok(bf.some((f) => f.warn === "only 7 of 8 items of temp[0..7] were copied back — check the copy loop's range"), 'short copy back warns');
assert.equal(bf.at(-1).caption, 'returned, but arr is not sorted ✗');

// Shapes it must refuse: every other sort's default code.
for (const s of SORTS) if (s.id !== 'sorting.tim-sort') assert.equal(scanTim(DSA_DEFAULT_CODE[s.id]), null, `must not claim ${s.id}`);
assert.equal(scanTim('print(1)'), null);
// It contains a real insertion sort, so the insertion pane's scan sees it too (allowed in sorting.sim.mjs).
assert.ok(scanInsertion(code), 'insertion scan finds the run sort');

console.log(`tim sort sim: ok (${live.length} frames, ${last.totals.icmp + last.totals.mcmp} comparisons + ${last.totals.checks} checks, ${last.totals.shifts} shifts, ${last.totals.merges} merges)`);
