// Unbounded knapsack sim (2026-12-03 unbounded knapsack design): runs runner.py
// on the default code with CPython, replays the trace through the pure facts
// module, and checks the table, the work counts, every case the template's
// "What to watch" comment lists, the arcs / tray / recurrence / chains / greedy
// row / item hues on every frame, both calls, the other shapes (your original
// max() one-liner, the item-outer order, zip and (w, v) pairs), the broken
// variants (no weights[i] <= c check, a capacity loop counting down, the 0/1
// loop, a loop that stops short), the notes (fill exactly, >=) and the shapes
// it must refuse.
//   node tests/knap.sim.mjs          → assertions
//   node tests/knap.sim.mjs --dump   → one caption per step
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import { DSA_DEFAULT_CODE } from '../src/defaultCode.js';
import { scan as scanKnap, analyse } from '../src/panels/dp/knapFacts.js';
import { scan as scanCoin } from '../src/panels/dp/coinFacts.js';
import { checkFrame } from '../src/panels/dp/dpFacts.js';
import { SORTS } from '../src/panels/sorting/sorts.js';

const root = fileURLToPath(new URL('..', import.meta.url));
const py = `
import sys, json
g = {}
exec(open("runner.py", encoding="utf-8").read(), g)
sys.stdout.write(g["__viz_run"](sys.stdin.read()))
`;
const run = (code) => JSON.parse(execFileSync(process.env.PYTHON || 'python', ['-c', py], { cwd: root, input: code, maxBuffer: 1 << 28 }).toString());
const framesOf = (code, { error = null } = {}) => {
  const t = run(code);
  if (error) assert.ok(String(t.error).includes(error), `expected ${error}, got ${t.error}`);
  else assert.equal(t.error, null, 'code runs without error');
  const s = scanKnap(code);
  assert.ok(s, 'scan finds the knapsack table');
  const fr = analyse(t.steps, s).filter(Boolean);
  fr.forEach((f) => checkFrame(f, `frame ${f.event}`));
  return fr;
};

const code = DSA_DEFAULT_CODE['dynamic-programming.unbounded-knapsack'];
const trace = run(code);
assert.equal(trace.error, null, 'default code runs without error');
const scan = scanKnap(code);
const facts = analyse(trace.steps, scan);

if (process.argv.includes('--dump')) {
  facts.forEach((f, i) => console.log(`${i} L${trace.steps[i].line} ${f ? `${f.event} ${f.caption}${f.warn ? ` ⚠ ${f.warn}` : ''}` : '-'}`));
  process.exit(0);
}

assert.deepEqual(
  [scan.fn, scan.T, scan.V, scan.X, scan.WX, scan.VX, scan.I, scan.kind, scan.order, scan.shape, scan.sentinel, scan.candVar, scan.op, scan.L, scan.W, scan.U, scan.desc,
    scan.initLine, scan.outer, scan.inner, scan.guardLine, scan.candLine, scan.improveLine, scan.writeLine, scan.lastLine, scan.walkLine, scan.appendLine, scan.stepLine],
  ['unbounded_knapsack', 'max_value', 'c', 'capacity', 'weights[i]', 'values[i]', 'i', 'index', 'capacity', 'if', 'zero', 'candidate', '>', 'last_item', 'c', 'taken', false,
    14, 18, 19, 20, 23, 24, 25, 26, 32, 33, 34], 'scan');

const live = facts.filter(Boolean);
const call1 = live.filter((f) => f.call === 1), call2 = live.filter((f) => f.call === 2);
assert.equal(live[0].calls, 2, 'two calls');
const end1 = call1.at(-1), end2 = call2.at(-1);
assert.equal(end1.event, 'done');
assert.deepEqual(end1.values, ['0', '0', '3', '4', '6', '7', '9', '10'], 'call 1 table');
assert.deepEqual(end1.subs, ['', '', '#0', '#1', '#0', '#0', '#0', '#0'], 'last items');
assert.deepEqual(end1.hues, [null, null, 0, 1, 0, 0, 0, 0], 'item hues under the cells');
assert.deepEqual(end1.totals, { checks: 21, tooHeavy: 6, candidates: 15, improves: 7, ties: 2 }, 'call 1 work');
assert.equal(end1.answer, 10);
assert.deepEqual(end1.used, { label: 'taken', items: ['#0', '#0', '#1'], hues: [0, 0, 1], note: 'weight 2+2+3 = 7 / 7 · value 3+3+4 = 10 ✓' }, 'walk back');
assert.equal(end1.tone, 'good');
assert.deepEqual(end2.values, ['0', '0', '0', '0', '5', '5', '8', '8', '10', '10'], 'call 2 table');
assert.deepEqual(end2.totals, { checks: 18, tooHeavy: 8, candidates: 10, improves: 8, ties: 0 }, 'call 2 work');
assert.deepEqual(end2.used.items, ['#0', '#0']);
assert.ok(!live.some((f) => f.warn), 'no warnings on the default code');

// Greedy (best value per unit first): wrong at 3, 5, 7 and at 8, 9.
const greedyOf = (f) => f.rows.find((r) => r.label.startsWith('greedy'));
assert.deepEqual(greedyOf(end1).values, ['0', '0', '3', '3', '6', '6', '9', '9']);
const diffs = (r) => Object.keys(r.tags).filter((k) => r.tags[k].includes('diff')).map(Number);
assert.deepEqual(diffs(greedyOf(end1)), [3, 5, 7], 'call 1 greedy mismatches');
assert.deepEqual(diffs(greedyOf(end2)), [8, 9], 'call 2 greedy mismatches');
assert.ok(!call1.slice(0, -1).some((f) => f.rows.length), 'greedy row only at the end');

// Chains (hover), frozen recurrences, empty cells.
assert.equal(end1.chains[7].text, '7: #0 + #0 + #1 — weight 2+2+3 = 7, value 3+3+4 = 10');
assert.deepEqual(end1.chains[7].cells, [7, 5, 3, 0]);
assert.deepEqual(end1.chains[7].hues, [0, 0, 1]);
assert.equal(end2.chains[9].text, '9: #0 + #0 — weight 4+4 = 8, value 5+5 = 10, 1 left empty');
assert.equal(end1.chains[1].text, '1: nothing fits — value 0');
assert.equal(end1.why[7].map((p) => p.text).join(''), 'max_value[7] = max(3+max_value[5]=10, 4+max_value[4]=10, 5+max_value[3]=9) = 10');
assert.equal(end1.why[1].map((p) => p.text).join(''), 'max_value[1] = max(#0 too heavy, #1 too heavy, #2 too heavy) = 0: nothing fits');
assert.deepEqual(Object.keys(end2.tags).filter((k) => end2.tags[k].includes('empty')).map(Number), [1, 2, 3], 'empty bag cells');

// Every case the template's "What to watch" comment promises.
const caps = live.map((f) => f.caption);
const has = (c, msg) => assert.ok(caps.includes(c), `${msg}: missing caption\n  ${c}`);
has('max_value = [0] * (capacity + 1): 8 cells, one per capacity 0..7, all 0 — an empty bag is worth 0 and is always allowed', 'init');
has('#0 weighs 2 > 1: too heavy for this capacity — skip it', 'too heavy');
has('max_value[1] stays 0: nothing fits in 1 — the bag stays empty', 'nothing fits');
has('#0: 3 + max_value[1] = 3 + 0 = 3 (nothing fits in the 1 left: that space stays empty) — compare with max_value[3] = 0', 'empty space left');
has('4 > 3: more value — update max_value[3]', 'c = 3 improves twice');
has('4 > 6? no — keep 6', 'c = 4 worse');
has('7 > 7? no, a tie: keep the first item found (#0)', 'c = 5 tie');
has('10 > 10? no, a tie: keep the first item found (#0)', 'c = 7 tie');
has('max_value[7] = 10 is final: no later step changes it, because larger capacities only read smaller ones', 'final');
has('last_item[7] = 0: #0 (w 2, v 3) gave max_value[7] = 10 — take it', 'walk');
has('taken gets #1 → [#0, #0, #1]', 'pick');
has('c = 0: the bag is full', 'walk ends full');
has('last_item[1] is None: nothing fits in 1 — 1 unit of space stays empty', 'walk ends with space left');
assert.equal(end1.caption, 'call 1 of 2: unbounded_knapsack(weights [2, 3, 4], values [3, 4, 5], 7) → 10: #0 + #0 + #1, weight 2+2+3 = 7 of 7, value 3+3+4 = 10 ✓. Table [0, 0, 3, 4, 6, 7, 9, 10]. 21 item checks = 7 capacities × 3 items (6 too heavy, 15 candidates, 7 improvements): each cell reuses smaller cells already solved instead of trying every combination. Greedy (best value per unit first) is wrong at 3 (3 vs 4), 5 (6 vs 7), 7 (9 vs 10). With each item at most once (0/1 knapsack) the best is 9: reusing items is what makes 10.');
assert.ok(end2.caption.includes('1 unit of space left empty: nothing fits in it — the best bag is not always a full one. Extra space adds nothing at 5, 7, 9 (each equals the capacity one smaller). Greedy (best value per unit first) is wrong at 8 (8 vs 10), 9 (8 vs 10). With each item at most once (0/1 knapsack) the best is 8'), end2.caption);

// Per frame: arcs end at the cell being filled (or follow the walk back) in the
// item's hue, the bubble sits on it, tray badges match the outcomes.
for (const f of live) {
  for (const a of f.arcs) {
    if (a.state === 'walk') assert.ok(f.phase !== 'fill');
    else { assert.equal(a.to, f.c, `arc ends at c (${f.event})`); assert.equal(a.hue, f.item % 8, 'arc in the item hue'); }
  }
  if (f.float) assert.equal(f.float.idx, f.c);
  if (f.tray) { assert.equal(f.phase, 'fill'); f.tray.items.forEach((it, k) => assert.equal(it.hue, k)); }
  if (f.event === 'write') assert.deepEqual(f.writes, [f.c]);
}
const tray5 = call1.find((f) => f.event === 'c-done' && f.caption.startsWith('max_value[5]')).tray.items;
assert.deepEqual(tray5.map((x) => `${x.text}: ${x.state} ${x.badge}`), ['#0 w2 v3: win improves → 7', '#1 w3 v4: tie tie: keeps first', '#2 w4 v5: worse worse · 1 empty']);
assert.deepEqual(call1.find((f) => f.event === 'c-start').tray.items.map((x) => x.badge), ['1.5/unit', '1.33/unit', '1.25/unit'], 'value per unit');
const cand4 = call1.find((f) => f.event === 'candidate' && f.c === 4 && f.item === 0);
assert.deepEqual(cand4.float, { idx: 4, text: '3 + 3 = 6' });
assert.deepEqual(cand4.arcs, [{ from: 2, to: 4, label: '#0 +3', state: 'win', hue: 0 }]);

// Your original: the max() one-liner, no last_item, returns an int.
const orig = `def unbounded_knapsack(weights, values, capacity):
    dp = [0] * (capacity + 1)
    for c in range(1, capacity + 1):
        for i in range(len(weights)):
            if weights[i] <= c:
                dp[c] = max(dp[c], values[i] + dp[c - weights[i]])
    return dp[capacity]


weights = [2, 3, 4]
values = [3, 4, 5]
capacity = 7
print(unbounded_knapsack(weights, values, capacity))
`;
const of = framesOf(orig);
assert.equal(scanKnap(orig).shape, 'max');
assert.deepEqual(of.at(-1).values, end1.values);
assert.deepEqual(of.at(-1).totals, end1.totals, 'same work as the template');
assert.equal(of.at(-1).chains[7].text, '7: #0 + #0 + #1 — weight 2+2+3 = 7, value 3+3+4 = 10 (derived from the table)');
assert.ok(of.at(-1).caption.includes('#0 + #0 + #1, weight 2+2+3 = 7 of 7, value 3+3+4 = 10 (derived from the table: this code does not record the items)'));
assert.ok(of.some((f) => f.event === 'update' && f.caption === '#1: 4 + dp[0] = 4 + 0 = 4 (fills the bag exactly) → more than 3: dp[3] becomes 4'), 'one-liner update');
assert.ok(!of.some((f) => f.event === 'walk'), 'no walk back phase');

// Item outer: the pass ladder.
const itemOuter = `def knap(weights, values, capacity):
    dp = [0] * (capacity + 1)
    for i in range(len(weights)):
        for c in range(weights[i], capacity + 1):
            dp[c] = max(dp[c], dp[c - weights[i]] + values[i])
    return dp[capacity]


print(knap([2, 3, 4], [3, 4, 5], 7))
`;
const io = framesOf(itemOuter);
assert.deepEqual([scanKnap(itemOuter).order, scanKnap(itemOuter).guarded], ['item', true]);
assert.deepEqual(io.at(-1).rows.filter((r) => !r.label.startsWith('greedy')).map((r) => `${r.label}: ${r.values.join(' ')}`), [
  'start: 0 0 0 0 0 0 0 0', 'after #0: 0 0 3 3 6 6 9 9', 'after #1: 0 0 3 4 6 7 9 10', 'after #2: 0 0 3 4 6 7 9 10',
], 'pass ladder');
assert.ok(io.some((f) => f.caption === 'after #1: 3 cells improved (3, 5, 7) — answers so far use only the items seen'));
assert.ok(io.some((f) => f.caption === 'after #2: no cell improved — answers so far use only the items seen'));
assert.ok(io.some((f) => f.caption === 'item #0 (w 2, v 3): for every capacity from 2 to 7, does one #0 on top of dp[c − 2] beat dp[c]? (this order refines the whole table once per item)'));
assert.equal(io.at(-1).tone, 'good');

// Items as pairs: zip(weights, values) and a list of (w, v).
for (const loop of ['for w, v in zip(weights, values):', 'for w, v in items:']) {
  const pc = `def knap(${loop.includes('zip') ? 'weights, values' : 'items'}, cap):\n    best = [0] * (cap + 1)\n    for c in range(1, cap + 1):\n        ${loop}\n            if w <= c:\n                best[c] = max(best[c], v + best[c - w])\n    return best[cap]\n\n\nprint(knap(${loop.includes('zip') ? '[2, 3, 4], [3, 4, 5]' : '[(2, 3), (3, 4), (4, 5)]'}, 7))\n`;
  const pf = framesOf(pc);
  assert.equal(scanKnap(pc).kind, 'pair');
  assert.deepEqual(pf.at(-1).values, end1.values, loop);
  assert.deepEqual(pf.at(-1).totals, end1.totals, loop);
}

// Broken: no weights[i] <= c check — negative indexes wrap (Python then fails in the walk back).
const noguard = code.replace('            if weights[i] > c:\n                continue  # item i is too heavy for this capacity\n', '');
assert.notEqual(noguard, code);
const ng = framesOf(noguard, { error: 'IndexError' });
const wrapF = ng.find((f) => f.warn.startsWith('c − w = 1 − 2 = -1 is negative'));
assert.ok(wrapF && wrapF.arcs.some((a) => a.state === 'wrap' && a.from === 7 && a.hue == null) && wrapF.tags[7].includes('wrap'), 'wrapped read drawn in red from the end');
assert.ok(wrapF.caption.startsWith('max_value[1 − 2] = max_value[-1] wraps around to max_value[7] = 0'), wrapF.caption);

// Broken: capacity loop counting down reads cells not filled yet.
const desc = framesOf(code.replace('for c in range(1, capacity + 1):', 'for c in range(capacity, 0, -1):'));
assert.ok(desc.some((f) => f.warn.startsWith('max_value[5] is not filled yet (still 0): the capacity loop counts down')));
assert.ok(desc.some((f) => f.warn === 'returned 5, but the most value for capacity 7 is 10'));

// Broken: item outer counting down is 0/1 knapsack.
const z1 = framesOf(itemOuter.replace('for c in range(weights[i], capacity + 1):', 'for c in range(capacity, weights[i] - 1, -1):'));
assert.ok(z1.some((f) => f.warn.endsWith('this computes 0/1 knapsack, not unbounded')));
assert.equal(z1.at(-1).warn, 'returned 9 — the 0/1 answer (each item once); unbounded knapsack gets 10');
assert.ok(!z1.at(-1).rows.some((r) => r.label.startsWith('greedy')), 'no greedy row for 0/1');

// Broken: range(1, capacity) never fills the capacity cell.
const short = framesOf(code.replace('for c in range(1, capacity + 1):', 'for c in range(1, capacity):'));
assert.ok(short.some((f) => f.warn === 'max_value[7] was never filled: the capacity loop stops at 6 — use range(1, capacity + 1)'));

// Note: fill exactly (start at -inf).
const exact = framesOf(code.replace('    max_value = [0] * (capacity + 1)\n', '    max_value = [float("-inf")] * (capacity + 1)\n    max_value[0] = 0\n'));
assert.ok(exact.some((f) => f.note === 'starting at −∞ finds the best bag that is exactly full; [0] * (capacity + 1) would allow empty space'));
assert.ok(!exact.some((f) => f.warn), 'fill exactly is not a warning');
assert.deepEqual(exact.at(-1).values, ['0', '−∞', '−∞', '−∞', '5', '−∞', '8', '−∞', '10', '−∞']);
assert.ok(exact.at(-1).caption.includes('Cannot be filled exactly: 1, 2, 3, 5, 7, 9. This is the "fill exactly" version: starting at 0 would allow empty space and get 10.'));
assert.ok(exact.some((f) => f.caption === 'max_value[9] is −∞: 9 cannot be filled exactly, so there is nothing to walk back'));

// Note: >= takes the later item on a tie.
const ge = framesOf(code.replace('if candidate > max_value[c]:', 'if candidate >= max_value[c]:'));
assert.ok(ge.some((f) => f.note === '>= overwrites on a tie: last_item[5] becomes the later item #1 — still the most value'));
assert.ok(!ge.some((f) => f.warn), '>= is not a warning');

// Shapes it must refuse; no other facts module claims this code, nor this one theirs.
const memo = 'from functools import lru_cache\ndef k(w, v, cap):\n    @lru_cache(None)\n    def go(c):\n        return max([v[i] + go(c - w[i]) for i in range(len(w)) if w[i] <= c], default=0)\n    return go(cap)\nprint(k([2, 3], [3, 4], 7))\n';
const twoD = 'def k(w, v, cap):\n    n = len(w)\n    dp = [[0] * (cap + 1) for _ in range(n + 1)]\n    for i in range(1, n + 1):\n        for c in range(cap + 1):\n            dp[i][c] = dp[i - 1][c]\n            if w[i - 1] <= c:\n                dp[i][c] = max(dp[i][c], dp[i][c - w[i - 1]] + v[i - 1])\n    return dp[n][cap]\nprint(k([2, 3], [3, 4], 7))\n';
assert.equal(scanKnap(memo), null, 'memoised recursion refused');
assert.equal(scanKnap(twoD), null, '2D table refused');
assert.equal(scanKnap('print(1)'), null);
assert.equal(scanKnap(DSA_DEFAULT_CODE['dynamic-programming.coins-change']), null, 'not coin change');
assert.equal(scanCoin(code), null, 'coin change does not claim knapsack');
for (const s of SORTS) {
  assert.equal(scanKnap(DSA_DEFAULT_CODE[s.id]), null, `must not claim ${s.id}`);
  assert.equal(s.facts.scan(code), null, `${s.id} must not claim knapsack`);
}

console.log(`unbounded knapsack sim: ok (${live.length} frames, 2 calls, ${end1.totals.checks} + ${end2.totals.checks} item checks, answers 10 and 10)`);
