// Merge sort sim (2026-12-02 merge sort design): runs runner.py on the
// default code with CPython, replays the trace through the pure facts module,
// and checks the counts against a reference run, every case the template's
// "What to watch" comment lists, the halves / lane / flights / tree on every
// frame, stability, other merge shapes, the shapes it must refuse, and a
// broken copy back.
//   node tests/merge.sim.mjs          → assertions
//   node tests/merge.sim.mjs --dump   → one caption per step
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import { DSA_DEFAULT_CODE } from '../src/defaultCode.js';
import { scan as scanMerge, analyse } from '../src/panels/sorting/mergeFacts.js';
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
  return analyse(t.steps, scanMerge(code)).filter(Boolean);
};

const code = DSA_DEFAULT_CODE['sorting.merge-sort'];
const trace = run(code);
assert.equal(trace.error, null, 'default code runs without error');
const scan = scanMerge(code);
const facts = analyse(trace.steps, scan);

if (process.argv.includes('--dump')) {
  facts.forEach((f, i) => console.log(`${i} L${trace.steps[i].line} ${f ? `${f.event ?? '-'} (${f.lo ?? '-'},${f.hi ?? '-'}) ${f.caption}` : '-'}`));
  process.exit(0);
}

assert.deepEqual(
  [scan.fn, scan.mergeFn, scan.A, scan.T, scan.L, scan.R, scan.op, scan.winVar, scan.cmpLine, scan.copyLine, scan.copyLoop,
    scan.midVar, scan.midLine, scan.recCalls, scan.mergeCallLine, scan.loopLine, scan.loopVar, scan.checks.map((c) => [c.line, c.v])],
  ['merge_sort_aux', 'merge', 'arr', 'temp', 'left', 'right', '<=', 'left', 35, 19, 18, 'mid', 12, [13, 14], 17, 26, 'i', [[27, 'left'], [31, 'right']]], 'scan');

// Reference run of the demo input: the template's algorithm, counted.
const input = [6, 4, 7, 2, 5, 10, 9, 1, 8, 5];
const ref = { cmp: 0, free: 0, writes: 0, copies: 0, calls: 0, maxDepth: 0, merges: [] };
{
  const a = [...input], temp = a.map(() => null);
  const merge = (lo, mid, hi) => {
    let l = lo, r = mid + 1;
    const takes = [];
    for (let i = lo; i <= hi; i++) {
      ref.writes++;
      if (l > mid) { ref.free++; takes.push('L-done'); temp[i] = a[r++]; } else if (r > hi) { ref.free++; takes.push('R-done'); temp[i] = a[l++]; } else {
        ref.cmp++;
        if (a[l] <= a[r]) { takes.push(a[l] === a[r] ? 'tie' : 'left'); temp[i] = a[l++]; } else { takes.push('right'); temp[i] = a[r++]; }
      }
    }
    return takes;
  };
  const aux = (lo, hi, d) => {
    ref.calls++;
    ref.maxDepth = Math.max(ref.maxDepth, d);
    if (lo >= hi) return;
    const mid = Math.floor((lo + hi) / 2);
    aux(lo, mid, d + 1);
    aux(mid + 1, hi, d + 1);
    const takes = merge(lo, mid, hi);
    for (let i = lo; i <= hi; i++) { a[i] = temp[i]; ref.copies++; }
    ref.merges.push({ lo, mid, hi, takes, run: a.slice(lo, hi + 1) });
  };
  aux(0, a.length - 1, 0);
  assert.ok(isSorted(a), 'reference sorts');
}
const live = facts.filter(Boolean);
const last = live.at(-1);
assert.equal(last.event, 'done', 'ends on the verdict');
assert.deepEqual([last.comparisons, last.free, last.tempWrites, last.copies, last.calls, last.maxDepth],
  [ref.cmp, ref.free, ref.writes, ref.copies, ref.calls, ref.maxDepth], 'counts match the reference run');
assert.deepEqual([ref.cmp, ref.free, ref.copies, ref.calls, ref.maxDepth], [20, 14, 34, 19, 4], 'the demo numbers the template quotes');
assert.equal(last.caption, 'sorted ✓ — 20 comparisons + 14 free takes, 34 copies back, max depth 4. Merge sort always splits evenly, so it costs about n·log₂n ≈ 33 for ANY input (quick sort\'s worst case is n(n−1)/2 = 45), but it needs a buffer of 10 extra slots. Stable ✓: equal values kept their input order (5ᵃ before 5ᵇ).');
assert.ok(last.stable, 'stable');

// Every case the template's "What to watch" comment promises.
const caps = live.map((f) => f.caption);
const has = (c, msg) => assert.ok(caps.includes(c), `${msg}: missing caption\n  ${c}`);
has('comparison #1: front items arr[0] = 6 (left) and arr[1] = 4 (right) → take 4 from the right half (the smaller one)', 'right item smaller');
has('right > end → yes (right = 2): the right half is used up — the rest comes from the left half, no comparison needed', 'right half used up');
has('left > mid → yes (left = 2): the left half is used up — the rest comes from the right half, no comparison needed', 'left half used up');
has('7 copied from arr[2] into temp[2] (free take: the other half is used up)', '7 copied without a comparison');
has('mid = 2: left half arr[0..2] (3), right half arr[3..4] (2) — uneven: the left half gets the extra item', 'uneven halves');
has('comparison #17: front items arr[2] = 5ᵃ (left) and arr[6] = 5ᵇ (right): a tie, 5 ≤ 5 → take the LEFT 5ᵃ first: on a tie the left item wins, so equal items keep their order (stable)', 'the tie');
has('both halves are sorted runs: [4, 6, 7] and [2, 5] — merge them into temp[0..4]', 'merge(0, 2, 4) inputs');
for (let k = 0; k < input.length; k++) has(`merge_sort_aux(${k}, ${k}): one item, ${k === 4 ? '5ᵃ' : k === 9 ? '5ᵇ' : input[k]} — already a sorted run (base case)`, `leaf ${k}`);
for (const m of ref.merges) {
  if (m.hi - m.lo + 1 < input.length) has(`merge_sort_aux(${m.lo}, ${m.hi}) returns — arr[${m.lo}..${m.hi}] = [${m.run.join(", ")}] is a sorted run`, `run (${m.lo}, ${m.hi})`);   // the root returns into the verdict
  assert.equal(live.filter((f) => f.event === 'take' && f.lo === m.lo && f.hi === m.hi).length, m.hi - m.lo + 1, `every slot of merge (${m.lo}, ${m.hi}) taken once`);
  assert.equal(live.filter((f) => f.event === 'copy' && f.lo === m.lo && f.hi === m.hi).length, m.hi - m.lo + 1, `every slot of (${m.lo}, ${m.hi}) copied back once`);
}

let todo = Infinity;
for (const f of live) {
  assert.equal(f.warn, '', `no invariant warning on the demo: ${f.warn}`);
  checkFrame(f, `frame ${f.event}`);
  const tagged = (t) => Object.keys(f.tags).filter((k) => f.tags[k].includes(t)).map(Number);
  // A sorted run outline never claims an out-of-order stretch of a finished call.
  if (f.event === 'return' && f.lo < f.hi) assert.ok(isSorted(f.arr, f.lo, f.hi + 1), 'finished run in order');
  // Halves sit inside the active call, left of / right of mid.
  for (const k of tagged('lhalf')) assert.ok(k >= f.lo && k <= f.mid, `lhalf at ${k}`);
  for (const k of tagged('rhalf')) assert.ok(k > f.mid && k <= f.hi, `rhalf at ${k}`);
  // A take flies a bar into its lane box; a copy flies a lane box into its bar.
  if (f.event === 'take') assert.deepEqual(f.flights.map((x) => [x.from.bar, x.to.lane]), [[f.take.src, f.take.k]], 'take flight');
  if (f.event === 'copy') assert.deepEqual(f.flights.map((x) => [x.from.lane, x.to.bar]), [[f.copy.lk, f.copy.k]], 'copy flight');
  if (f.lane) assert.equal(f.lane.offset, 0, 'shared temp sits under arr[0]');
  // done only at the end; the planned tree only shrinks its todo part.
  if (f.event !== 'done') assert.equal(tagged('done').length, 0, 'nothing final before the end');
  const t = f.tree.filter((x) => x.state === 'todo').length;
  if (f.tree.length) assert.ok(t <= todo, 'todo nodes only get used up');
  if (f.tree.length) todo = t;
  assert.ok(f.tree.filter((x) => x.state === 'active').length <= 1, 'one active call');
}
assert.equal(live.find((f) => f.tree.length).tree.length, ref.calls, 'the whole split plan is drawn from the first call');
assert.ok(last.tree.every((x) => x.state === 'done'), 'every call finished');
assert.equal(last.tree.find((x) => x.lo === 0 && x.hi === 9).label, '1 2 4 5 5 6 7 8 9 10', 'a finished node shows its run');

// Other shapes: a buffer made inside the merge (append + offset copy back),
// and strict < (ties go right: not stable).
const local = `def merge_sort(a, lo, hi):
    if lo < hi:
        m = (lo + hi) // 2
        merge_sort(a, lo, m)
        merge_sort(a, m + 1, hi)
        merged = []
        p, q = lo, m + 1
        p = lo
        q = m + 1
        while p <= m and q <= hi:
            if a[p] <= a[q]:
                merged.append(a[p])
                p += 1
            else:
                merged.append(a[q])
                q += 1
        while p <= m:
            merged.append(a[p])
            p += 1
        while q <= hi:
            merged.append(a[q])
            q += 1
        for k in range(len(merged)):
            a[lo + k] = merged[k]

data = [3, 1, 2, 3, 0, 2]
merge_sort(data, 0, len(data) - 1)
print(data)`;
const lf = framesOf(local);
lf.forEach((f) => checkFrame(f, 'local buffer'));
assert.equal(lf.at(-1).event, 'done', 'local buffer: verdict');
assert.ok(isSorted(lf.at(-1).arr), 'local buffer: sorted');
assert.ok(lf.some((f) => f.lane && f.lane.offset > 0), 'local buffer: the lane starts under the merge');
assert.ok(lf.every((f) => f.warn === ''), 'local buffer: no warning');
assert.ok(lf.at(-1).stable, 'local buffer: stable');

const strict = code.replace('elif arr[left] <= arr[right]:', 'elif arr[left] < arr[right]:');
assert.notEqual(strict, code);
const sf = framesOf(strict);
assert.ok(sf.some((f) => /the RIGHT 5ᵇ goes first/.test(f.caption)), 'strict <: the tie goes right');
assert.equal(sf.at(-1).stable, false, 'strict <: not stable');
assert.match(sf.at(-1).caption, /Not stable ✗/, 'strict <: verdict says so');

// Shapes it must refuse: slicing (new lists per call), bottom-up loops, other sorts.
assert.equal(scanMerge(`def merge_sort(a):
    if len(a) <= 1:
        return a
    mid = len(a) // 2
    left = merge_sort(a[:mid])
    right = merge_sort(a[mid:])
    out = []
    i = j = 0
    while i < len(left) and j < len(right):
        if left[i] <= right[j]:
            out.append(left[i]); i += 1
        else:
            out.append(right[j]); j += 1
    return out + left[i:] + right[j:]`), null, 'slicing');
assert.equal(scanMerge(`def merge_sort(a):
    width = 1
    while width < len(a):
        for lo in range(0, len(a), 2 * width):
            pass
        width *= 2`), null, 'bottom-up');
for (const id of ['sorting.bubble-sort', 'sorting.selection-sort', 'sorting.insertion-sort', 'sorting.quick-sort']) assert.equal(scanMerge(DSA_DEFAULT_CODE[id]), null, `not ${id}`);

// A broken copy back (misses the last slot) warns and ends honestly.
const bad = code.replace('for i in range(start, end + 1):\n            arr[i] = temp[i]', 'for i in range(start, end):\n            arr[i] = temp[i]');
assert.notEqual(bad, code);
const bf = framesOf(bad);
assert.ok(bf.some((f) => /should be a sorted run/.test(f.warn)), 'buggy code: run warning');
assert.match(bf.at(-1).caption, /not sorted ✗/, 'buggy code: honest verdict');

console.log(`merge sort sim: ok (${live.length} frames, ${ref.cmp} comparisons + ${ref.free} free takes, ${ref.copies} copies back, ${ref.calls} calls, max depth ${ref.maxDepth})`);
