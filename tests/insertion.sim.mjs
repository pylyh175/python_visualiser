// Insertion sort sim (2026-12-02 insertion sort design): runs runner.py on the
// default code with CPython, replays the trace through the pure facts module,
// and checks the counts, shifts = inversions, the no-shift pass, the passes
// that reach the front, the hole / float and a broken loop.
//   node tests/insertion.sim.mjs          → assertions
//   node tests/insertion.sim.mjs --dump   → one caption per step
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import { DSA_DEFAULT_CODE } from '../src/defaultCode.js';
import { scan as scanInsertion, analyse } from '../src/panels/sorting/insertionFacts.js';
import { inversions, isSorted } from '../src/panels/kits/sortFacts.js';

const root = fileURLToPath(new URL('..', import.meta.url));
const py = `
import sys, json
g = {}
exec(open("runner.py", encoding="utf-8").read(), g)
sys.stdout.write(g["__viz_run"](sys.stdin.read()))
`;
const run = (code) => JSON.parse(execFileSync(process.env.PYTHON || 'python', ['-c', py], { cwd: root, input: code, maxBuffer: 1 << 28 }).toString());

const code = DSA_DEFAULT_CODE['sorting.insertion-sort'];
const trace = run(code);
assert.equal(trace.error, null, 'default code runs without error');
const scan = scanInsertion(code);
const facts = analyse(trace.steps, scan);

if (process.argv.includes('--dump')) {
  facts.forEach((f, i) => console.log(`${i} L${trace.steps[i].line} ${f ? `i=${f.i} j=${f.j ?? '-'} hole=${f.hole ?? '-'} [${f.sortedTo ?? '!'}] ${f.caption}` : '-'}`));
  process.exit(0);
}

assert.deepEqual(
  [scan.arr, scan.key, scan.i, scan.j, scan.op, scan.asc, scan.liftLine, scan.jInitLine, scan.cmpLine, scan.shiftLine, scan.placeLine],
  ['arr', 'key', 'i', 'j', '>', true, 4, 5, 9, 10, 14], 'scan');
// Mirrored comparison: key < a[k] is the same ascending sort.
assert.equal(scanInsertion('for p in range(1, 9):\n  v = a[p]\n  k = p - 1\n  while k >= 0 and v < a[k]:\n    k -= 1').op, '>');
assert.equal(inversions([3, 1, 2]), 2);

// Reference run of the demo input.
const input = [6, 4, 7, 2, 3, 10, 9, 1, 8, 5];
let refCmp = 0, refShift = 0;
const noShift = [], toFront = [];
{
  const a = [...input];
  for (let i = 1; i < a.length; i++) {
    const key = a[i];
    let j = i - 1, s = 0;
    while (j >= 0) { refCmp++; if (a[j] > key) { a[j + 1] = a[j]; j--; s++; refShift++; } else break; }
    a[j + 1] = key;
    if (!s) noShift.push(key);
    if (j < 0) toFront.push(key);
  }
}
const live = facts.filter(Boolean);
const last = live.at(-1);
assert.equal(last.comparisons, refCmp, 'every comparison counted once (j >= 0 only)');
assert.equal(last.shifts, refShift, 'every shift counted once');
assert.equal(refShift, inversions(input), 'shifts = inversions');
assert.equal(last.inversions, inversions(input), 'inversions read from the first snapshot');
assert.equal(last.sortedTo, 10, 'whole array final at the end');
assert.equal(last.caption, `sorted ✓ — ${refCmp} comparisons (best n−1 = 9, worst n(n−1)/2 = 45), ${refShift} shifts = ${refShift} inversions in the input`);

const caps = live.map((f) => f.caption);
const has = (c, msg) => assert.ok(caps.includes(c), msg);
has('pass 1 of 9: lift key = arr[1] = 4; arr[0] alone is sorted', 'first pass');
has('key 4 lifted out of arr[1] — that slot is now a hole; find where 4 belongs in arr[0..0]', 'lift');
has('comparison #1: arr[0]=6 > key 4 → yes, 6 is bigger: shift it right', 'compare → shift');
has('6 moves one slot right, from arr[0] into the hole at arr[1]', 'the step before a shift lands');
has('shifted 6 from arr[0] to arr[1] — the hole moves left to arr[0]', 'shift');
has('reached the front (j = -1) → 4 is the smallest so far; it goes to arr[0]', 'front');
has('comparison #2: arr[1]=6 > key 7 → no, stop: the prefix is sorted, so nothing further left is bigger', 'early stop');
has('place key 7 back into arr[2] — no shifts: it was already in place', 'no-shift pass');
has('7 placed at arr[2] (no shifts) — arr[0..2] is sorted so far (not final: a later key can still land inside it)', 'placed, not final');
for (const k of noShift) assert.ok(caps.some((c) => c.startsWith(`${k} placed at `) && c.includes('(no shifts)')), `no-shift pass for ${k}`);
for (const k of toFront) assert.ok(caps.some((c) => c.startsWith(`${k} placed at arr[0]`)), `${k} reaches the front`);

for (const f of live) {
  assert.equal(f.warn, '', 'no invariant warning on the demo');
  // While the key is out, the float hovers over the hole and the hole is tagged.
  if (f.lifted) {
    assert.deepEqual(f.float, { idx: f.hole, value: f.key }, 'float over the hole');
    assert.ok(f.tags[f.hole].includes('hole'), 'hole tagged');
  } else assert.equal(f.float, null, 'no float while nothing is lifted');
  // "sorted" never claims an out-of-order prefix; "done" only at the end.
  const sorted = Object.keys(f.tags).filter((k) => f.tags[k].includes('sorted')).map(Number).map((k) => f.arr[k]);
  assert.ok(isSorted(sorted), 'shaded prefix is in order');
  if (f.event !== 'done') assert.ok(!Object.values(f.tags).some((t) => t.includes('done')), 'nothing is final before return');
}

// A broken loop (stops one short of the front) never shades a wrong prefix.
const bad = code.replace('while j >= 0 and', 'while j >= 1 and');
const badFacts = analyse(run(bad).steps, scanInsertion(bad)).filter(Boolean);
assert.ok(badFacts.some((f) => f.warn), 'buggy code: warning shown');
assert.ok(badFacts.every((f) => f.sortedTo == null || f.warn === ''), 'buggy code: no shading while warning');
assert.match(badFacts.at(-1).caption, /not sorted ✗/, 'buggy code: honest verdict');

console.log(`insertion sort sim: ok (${live.length} frames, ${refCmp} comparisons, ${refShift} shifts = inversions, no-shift keys ${noShift.join(',')}, front keys ${toFront.join(',')})`);
