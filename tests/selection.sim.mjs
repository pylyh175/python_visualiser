// Selection sort sim (2026-12-02 selection sort design): runs runner.py on the
// default code with CPython, replays the trace through the pure facts module,
// and checks the counts, the self-swap, the sorted prefix and a broken bound.
//   node tests/selection.sim.mjs          → assertions
//   node tests/selection.sim.mjs --dump   → one caption per step
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import { DSA_DEFAULT_CODE } from '../src/defaultCode.js';
import { scanSelection, analyse, prefixSettled } from '../src/panels/sorting/selectionFacts.js';
import { scanBubble } from '../src/panels/sorting/bubbleFacts.js';

const root = fileURLToPath(new URL('..', import.meta.url));
const py = `
import sys, json
g = {}
exec(open("runner.py", encoding="utf-8").read(), g)
sys.stdout.write(g["__viz_run"](sys.stdin.read()))
`;
const run = (code) => JSON.parse(execFileSync(process.env.PYTHON || 'python', ['-c', py], { cwd: root, input: code, maxBuffer: 1 << 28 }).toString());

const code = DSA_DEFAULT_CODE['sorting.selection-sort'];
const trace = run(code);
assert.equal(trace.error, null, 'default code runs without error');
const scan = scanSelection(code);
const facts = analyse(trace.steps, scan);

if (process.argv.includes('--dump')) {
  facts.forEach((f, i) => console.log(`${i} L${trace.steps[i].line} ${f ? `i=${f.i} j=${f.j ?? '-'} m=${f.m ?? '-'} [${f.sortedTo ?? '!'}] ${f.caption}` : '-'}`));
  process.exit(0);
}

assert.deepEqual([scan.arr, scan.j, scan.min, scan.op, scan.i, scan.cmpLine, scan.minInitLine, scan.swapLine, scan.asc],
  ['arr', 'j', 'min_idx', '<', 'i', 10, 6, 14, true], 'scan');
// Mirrored comparison: arr[m] > arr[k] with m = k is the same ascending sort.
assert.equal(scanSelection('m = i\nfor k in range(3):\n  if a[m] > a[k]:\n    m = k').op, '<');
assert.equal(scanSelection('if arr[j] > arr[j + 1]:'), null, 'bubble code is not selection');
assert.equal(scanBubble(code), null, 'selection code is not bubble');
assert.ok(prefixSettled([1, 2, 5, 3, 9], 2, true) && !prefixSettled([1, 4, 5, 3, 9], 2, true), 'prefix check');

// Reference run of the demo input.
let refCmp = 0, refSwap = 0, refSelf = 0;
{
  const a = [6, 4, 7, 2, 3, 10, 9, 1, 8, 5];
  for (let i = 0; i < a.length - 1; i++) {
    let m = i;
    for (let j = i + 1; j < a.length; j++) { refCmp++; if (a[j] < a[m]) m = j; }
    if (m === i) refSelf++; else { [a[i], a[m]] = [a[m], a[i]]; refSwap++; }
  }
}
const live = facts.filter(Boolean);
const last = live.at(-1);
assert.equal(refCmp, 45, 'n(n-1)/2');
assert.equal(last.comparisons, refCmp, 'every comparison counted once');
assert.equal(last.swaps, refSwap, 'every real swap counted once');
assert.equal(last.selfSwaps, refSelf, 'self-swaps counted apart');
assert.equal(last.sortedTo, 10, 'whole array shaded at the end');
assert.equal(last.caption, `sorted ✓ — 45 comparisons (always n(n−1)/2 = 45, whatever the input), ${refSwap} swaps (at most n−1 = 9) + 1 self-swap`);

const caps = live.map((f) => f.caption);
const has = (c, msg) => assert.ok(caps.includes(c), msg);
has('pass 1: assume arr[0]=6 is the smallest, then scan arr[1..9]', 'pass start');
has('comparison #1: arr[1]=4 < current minimum arr[0]=6 → yes, new minimum', 'first comparison');
has('min_idx = j: remember arr[1]=4 as the new minimum', 'the step before min_idx moves');
has('new minimum: arr[7]=1 (was 2 at arr[3])', 'new minimum');
has('comparison #2: arr[2]=7 < current minimum arr[1]=4 → no, 4 stays the minimum', 'a kept minimum');
has('scan done: the smallest of arr[0..9] is 1 at arr[7] → swap it into arr[0]', 'end of scan');
has('swapped arr[0] ↔ arr[7] — 1 is now final at arr[0], 6 moves to arr[7]', 'the swap');
has('scan done: the smallest of arr[3..9] is already at arr[3] → it swaps with itself, nothing moves', 'self-swap');
has('pass 2 starts — 1 is final at arr[0]; next, find the smallest of arr[1..9]', 'settled slot');
for (const f of live) {
  assert.ok(f.sortedTo == null || prefixSettled(f.arr, f.sortedTo, true), 'shaded prefix is sorted');
  assert.equal(f.warn, '', 'no invariant warning on the demo');
  assert.ok(f.m == null || f.m >= f.i, 'the minimum marker never sits in the sorted prefix');
}
assert.deepEqual([...new Set(live.filter((f) => f.event !== 'done').map((f) => f.sortedTo))], [0, 1, 2, 3, 4, 5, 6, 7, 8, 9], 'prefix grows by one per pass (the swap step shades its slot)');

// A broken scan (j stops one short) never shades a wrong prefix.
const bad = code.replace('range(i + 1, n)', 'range(i + 1, n - 1)');
const badFacts = analyse(run(bad).steps, scanSelection(bad)).filter(Boolean);
assert.ok(badFacts.every((f) => f.sortedTo == null || prefixSettled(f.arr, f.sortedTo, true)), 'buggy code: no false shading');
assert.ok(badFacts.some((f) => f.warn), 'buggy code: warning shown');

console.log(`selection sort sim: ok (${live.length} frames, ${refCmp} comparisons, ${refSwap} swaps, ${refSelf} self-swap)`);
