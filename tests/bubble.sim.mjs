// Bubble sort sim (2026-12-02 bubble sort design): runs runner.py on the
// default code with CPython, replays the trace through the pure facts module,
// and checks the counts, the sorted tail and the early exit.
//   node tests/bubble.sim.mjs          → assertions
//   node tests/bubble.sim.mjs --dump   → one caption per step
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import { DSA_DEFAULT_CODE } from '../src/defaultCode.js';
import { scanBubble, analyse, tailSettled } from '../src/panels/sorting/bubbleFacts.js';

const root = fileURLToPath(new URL('..', import.meta.url));
const py = `
import sys, json
g = {}
exec(open("runner.py", encoding="utf-8").read(), g)
sys.stdout.write(g["__viz_run"](sys.stdin.read()))
`;
const run = (code) => JSON.parse(execFileSync(process.env.PYTHON || 'python', ['-c', py], { cwd: root, input: code, maxBuffer: 1 << 28 }).toString());

const code = DSA_DEFAULT_CODE['sorting.bubble-sort'];
const trace = run(code);
assert.equal(trace.error, null, 'default code runs without error');
const scan = scanBubble(code);
const facts = analyse(trace.steps, scan);

if (process.argv.includes('--dump')) {
  facts.forEach((f, i) => console.log(`${i} L${trace.steps[i].line} ${f ? `[${f.sortedFrom ?? '!'}] ${f.caption}` : '-'}`));
  process.exit(0);
}

assert.deepEqual([scan.arr, scan.j, scan.op, scan.i, scan.flag, scan.cmpLine, scan.asc], ['arr', 'j', '>', 'i', 'swapped', 7, true], 'scan');
// Mirrored comparison: arr[j + 1] < arr[j] is the same ascending sort.
assert.equal(scanBubble('if a[k + 1] < a[k]:\n    a[k], a[k + 1] = a[k + 1], a[k]').op, '>');
// A comparison without a swap is not bubble sort (Tim sort's "already in order" check).
assert.equal(scanBubble('if a[k] <= a[k + 1]:\n    continue'), null);
assert.equal(scanBubble('print(1)'), null);
assert.ok(tailSettled([3, 1, 2, 9, 10], 3, true) && !tailSettled([3, 11, 2, 9, 10], 3, true), 'tail check');

// Reference count of comparisons and swaps for the demo input.
let refCmp = 0, refSwap = 0, passes = 0;
{
  const a = [6, 4, 7, 2, 3, 10, 9, 1, 8, 5];
  for (let i = 0; i < a.length; i++) {
    passes++;
    let sw = false;
    for (let j = 0; j < a.length - i - 1; j++) {
      refCmp++;
      if (a[j] > a[j + 1]) { [a[j], a[j + 1]] = [a[j + 1], a[j]]; refSwap++; sw = true; }
    }
    if (!sw) break;
  }
}
const last = facts.filter(Boolean).at(-1);
assert.equal(last.comparisons, refCmp, 'every comparison counted once');
assert.equal(last.swaps, refSwap, 'every swap counted once');
assert.equal(last.sortedFrom, 0, 'whole array shaded at the end');
assert.match(last.caption, new RegExp(`^sorted ✓ — ${refCmp} comparisons, ${refSwap} swaps$`));

const caps = facts.filter(Boolean).map((f) => f.caption);
assert.ok(caps.includes(`pass ${passes} made no swaps → the array is sorted; stopping early after ${passes} of 10 passes`), 'early exit');
assert.ok(caps.includes('comparison #1: arr[0]=6 > arr[1]=4 → yes, the larger value is on the left: swap'), 'first comparison');
assert.ok(caps.includes('swapped arr[0] ↔ arr[1] — 6 moves right, 4 moves left'), 'first swap');
assert.ok(caps.includes('pass 2 starts — 10 is in its final place at arr[9]'), 'pass 1 settles the max');
assert.ok(caps.some((c) => / → no, already in order: keep$/.test(c)), 'a kept pair');
assert.ok(caps.includes('6 and 4 are out of order → swapping arr[0] and arr[1]'), 'the step before the swap lands');
// The shaded tail never claims an unsorted cell, and no step warns on the demo.
for (const f of facts.filter(Boolean)) {
  assert.ok(f.sortedFrom == null || tailSettled(f.arr, f.sortedFrom, true), 'shaded tail is sorted');
  assert.equal(f.warn, '', 'no invariant warning on the demo');
}
// Shading grows one cell per pass.
const froms = [...new Set(facts.filter((f) => f && f.event !== 'done' && f.event !== 'break').map((f) => f.sortedFrom))];
assert.deepEqual(froms.slice(0, 3), [10, 9, 8], 'tail grows by one per pass');

// A broken bound (inner loop one short) never shades a wrong tail.
const bad = code.replace('range(0, n - i - 1)', 'range(0, n - i - 2)');
const badFacts = analyse(run(bad).steps, scanBubble(bad)).filter(Boolean);
assert.ok(badFacts.every((f) => f.sortedFrom == null || tailSettled(f.arr, f.sortedFrom, true)), 'buggy code: no false shading');
assert.ok(badFacts.some((f) => f.warn), 'buggy code: warning shown');

console.log(`bubble sort sim: ok (${facts.filter(Boolean).length} frames, ${refCmp} comparisons, ${refSwap} swaps, ${passes} passes)`);
