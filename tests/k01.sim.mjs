// 0/1 knapsack sim (2026-12-03 0/1 knapsack design): runs runner.py on the
// default code with CPython, replays the trace through the pure facts module,
// and checks the 2D grid frames: the table row by row, the work counts, every
// case the template's "What to watch" comment lists, the skip / take arrows and
// tray, the walk back up the rows, the greedy row, hover chains, the line that
// ran, both calls; the other shapes (your original max() one-liner, capacity
// outer, the 1D rolling array counting down), the broken variants (reading its
// own row, the 1D loop counting up, no w <= c check, no else copy, a loop that
// stops short), the >= note and the shapes it must refuse.
//   node tests/k01.sim.mjs          → assertions
//   node tests/k01.sim.mjs --dump   → one caption per step
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import { DSA_DEFAULT_CODE } from '../src/defaultCode.js';
import { scan as scan01, analyse } from '../src/panels/dp/k01Facts.js';
import { scan as scanKnap } from '../src/panels/dp/knapFacts.js';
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
  const s = scan01(code);
  assert.ok(s, 'scan finds the 0/1 table');
  const fr = analyse(t.steps, s).filter(Boolean);
  fr.forEach((f) => checkFrame(f, `frame ${f.event}`));
  return fr;
};
const rowsOf = (f) => f.grid.rows.map((r) => r.values.join(' '));

const code = DSA_DEFAULT_CODE['dynamic-programming.0-1-knapsack'];
const trace = run(code);
assert.equal(trace.error, null, 'default code runs without error');
const scan = scan01(code);
const facts = analyse(trace.steps, scan);

if (process.argv.includes('--dump')) {
  facts.forEach((f, i) => console.log(`${i} L${trace.steps[i].line} ${f ? `${f.event} ${f.caption}${f.warn ? ` ⚠ ${f.warn}` : ''}` : '-'}`));
  process.exit(0);
}

assert.deepEqual(
  [scan.dim, scan.fn, scan.T, scan.I, scan.C, scan.X, scan.WX, scan.VX, scan.WS, scan.VS, scan.order, scan.shape, scan.sameRow, scan.skipVar, scan.takeVar, scan.op, scan.U,
    scan.initLine, scan.outer, scan.inner, scan.wLine, scan.vLine, scan.skipLine, scan.guardLine, scan.takeLine, scan.improveLine, scan.writeLines, scan.cmpLine, scan.appendLine, scan.stepLine, scan.reverseLine],
  [2, 'knapsack_01', 'max_value', 'i', 'c', 'capacity', 'w', 'v', 'weights', 'values', 'item', 'if', false, 'skip', 'take', '>', 'taken',
    15, 17, 20, 18, 19, 21, 22, 26, 27, [23, 28, 30], 37, 38, 39, 40], 'scan');

const live = facts.filter(Boolean);
const call1 = live.filter((f) => f.call === 1), call2 = live.filter((f) => f.call === 2);
assert.equal(live[0].calls, 2, 'two calls');
const end1 = call1.at(-1), end2 = call2.at(-1);
assert.equal(end1.event, 'done');
assert.deepEqual(rowsOf(end1), ['0 0 0 0 0 0 0 0', '0 0 3 3 3 3 3 3', '0 0 3 4 4 7 7 7', '0 0 3 4 5 7 8 9'], 'call 1 table');
assert.deepEqual(rowsOf(end2), ['0 0 0 0 0 0 0 0 0 0', '0 0 4 4 4 4 4 4 4 4', '0 0 4 5 5 9 9 9 9 9', '0 0 4 5 5 9 9 9 10 10'], 'call 2 table');
assert.deepEqual(end1.totals, { cells: 21, heavy: 6, takes: 14, skips: 1, ties: 0 }, 'call 1 work');
assert.deepEqual(end2.totals, { cells: 27, heavy: 7, takes: 17, skips: 2, ties: 1 }, 'call 2 work');
assert.deepEqual([end1.answer, end2.answer], [9, 10]);
assert.deepEqual(end1.used, { label: 'taken', items: ['#1', '#2'], hues: [1, 2], note: 'weight 3+4 = 7 / 7 · value 4+5 = 9 ✓' }, 'walk back');
assert.deepEqual(end2.used.note, 'weight 3+5 = 8 / 9 · value 5+5 = 10 ✓');
assert.equal(end1.tone, 'good');
assert.ok(!live.some((f) => f.warn), 'no warnings on the default code');

// Row labels and what each cell records: +#k where the item went in, ↓ where too heavy.
assert.deepEqual(end1.grid.rows.map((r) => [r.text, r.hue ?? null]), [['no items', null], ['#0 w2 v3', 0], ['#1 w3 v4', 1], ['#2 w4 v5', 2]]);
assert.deepEqual(end1.grid.rows[3].subs, ['', '↓', '↓', '↓', '#2', '', '#2', '#2'], 'row 3 decisions');
assert.deepEqual(end1.grid.rows[3].hues, [null, null, null, null, 2, null, 2, 2]);
assert.equal(end1.grid.header.join(' '), '0 1 2 3 4 5 6 7');

// Every case the template's "What to watch" comment promises.
const caps = live.map((f) => f.caption);
const has = (c, msg) => assert.ok(caps.includes(c), `${msg}: missing caption\n  ${c}`);
has('max_value: 4 rows (row 0 = no items, then one per item) × 8 columns (capacity 0..7), all 0 — row 0 and column 0 are the base cases: no items, or no space, is worth 0', 'init');
has('row 1: decide #0 (w 2, v 3) for every capacity — leave it out (copy the cell above) or put it in (its value + the row above, 2 columns left)', 'row start');
has('#0 weighs 2 > 1: it does not fit — the only choice is to leave it out', 'too heavy');
has('max_value[1][1] = 0: copied from above — #0 does not fit in 1', 'copy');
has('take = 4 + max_value[1][0] = 4 + 0 = 4: put #1 in, plus the best for the 0 left without it (row above) — it fills the bag exactly', 'take');
has('4 > 3: putting #1 in is worth more — take it', 'row 2, c = 3: take beats skip');
has('5 > 7? no — leaving #2 out is worth more', 'row 3, c = 5: skip wins');
has('9 > 9? no, a tie — leave #2 out (same value either way)', 'call 2 tie');
has('row 1 done: #0 raised the value at capacities 2, 3, 4, 5, 6, 7 (outlined)', 'row done');
has('row 3 done: #2 raised the value at capacities 4, 6, 7 (outlined)', 'row 3 done');
has('row 3, c = 7: did #2 change the value? Compare max_value[3][7] = 9 with the cell above, max_value[2][7] = 7', 'walk check');
has('9 ≠ 7: #2 (w 4, v 5) was taken — record it, then move up a row and 4 columns left', 'walk: taken');
has('0 = 0: #0 was left out — move straight up', 'walk: left out');
has('row 0: no items left to decide — the bag is full', 'walk end full');
has('row 0: no items left to decide — 1 unit of space stays empty', 'walk end with space');
has('taken reversed → [#1, #2]: the walk went bottom-up, so it found the items last-first', 'reverse');
assert.equal(end1.caption, 'call 1 of 2: knapsack_01(weights [2, 3, 4], values [3, 4, 5], 7) → 9: #1 + #2, weight 3+4 = 7 of 7, value 4+5 = 9 ✓. Last row [0, 0, 3, 4, 5, 7, 8, 9]. 21 cells = 3 items × 7 capacities (6 too heavy; take won 14, skip won 1, 0 ties): each cell is one in-or-out decision built on the row above. Not taken: #0 — #0 is worth the most per unit (1.5) yet is left out. Greedy (best value per unit first) is wrong at 3 (3 vs 4), 4 (3 vs 5), 6 (7 vs 8), 7 (7 vs 9). Unbounded knapsack (items reusable) gets 10: here row i reads row i − 1, the answers without that item, so no item is counted twice.');
assert.ok(end2.caption.includes('1 unit of space left empty. Not taken: #0 — #0 is worth the most per unit (2) yet is left out. Greedy (best value per unit first) is wrong at 3 (4 vs 5), 4 (4 vs 5), 8 (9 vs 10), 9 (9 vs 10). Unbounded knapsack (items reusable) gets 17'), end2.caption);

// The line that ran is named on every step inside the function that ran one.
assert.equal(live.find((f) => f.event === 'take').ran.text, 'take = v + max_value[i - 1][c - w]');
assert.equal(live.find((f) => f.event === 'compare').ran.line, 27);

// Per frame: the live cell's arrows (skip from above, take from the row above
// w columns left, in the item's hue), tags, tray.
for (const f of live.filter((x) => x.phase === 'fill' && x.outcome !== undefined)) {
  for (const a of f.grid.arrows) {
    if (a.state === 'walk') continue;
    assert.deepEqual(a.to, [f.i, f.c], `arrow ends at the live cell (${f.event})`);
    if (a.label === 'skip') assert.deepEqual(a.from, [f.i - 1, f.c]);
    else { assert.equal(a.from[0], f.i - 1, 'take reads the row above'); assert.equal(a.hue, (f.i - 1) % 8); }
  }
}
const cmp35 = call1.find((f) => f.event === 'compare' && f.i === 3 && f.c === 5);
assert.deepEqual(cmp35.grid.arrows, [
  { from: [2, 5], to: [3, 5], label: 'skip', state: 'win' },
  { from: [2, 1], to: [3, 5], label: '#2 +5', state: 'lose', hue: 2 },
]);
assert.deepEqual(cmp35.grid.tags['3,5'], ['cur']);
assert.deepEqual(cmp35.grid.tags['2,5'], ['up']);
assert.deepEqual(cmp35.grid.tags['2,1'], ['src']);
assert.deepEqual(cmp35.tray.items.map((x) => `${x.state}: ${x.text} (${x.badge})`), ['win: skip 7 (skip wins)', 'worse: take 5 + 0 = 5 (max_value[2][5 − 4])']);
const heavy = call1.find((f) => f.event === 'too-heavy' && f.i === 3 && f.c === 2);
assert.deepEqual(heavy.tray.items.map((x) => `${x.state}: ${x.text}`), ['cur: skip 3', 'skip: take']);
assert.equal(heavy.tray.items[1].badge, 'too heavy: 4 > 2');
assert.deepEqual(call1.find((f) => f.event === 'write' && f.i === 3 && f.c === 7).grid.writes, ['3,7']);
assert.equal(end1.grid.why['3,7'].map((p) => p.text).join(''), 'max_value[3][7] = max(skip max_value[2][7]=7, take 5+max_value[2][3]=9) = 9');
assert.equal(end1.grid.why['3,2'].map((p) => p.text).join(''), 'max_value[3][2] = skip max_value[2][2] = 3 (#2 too heavy: 4 > 2)');
const rowDone3 = call1.find((f) => f.event === 'row-done' && f.caption.startsWith('row 3'));
assert.deepEqual(Object.keys(rowDone3.grid.tags).filter((k) => rowDone3.grid.tags[k].includes('changed')).sort(), ['3,4', '3,6', '3,7']);
assert.ok(!end1.grid.arrows.some((a) => a.state !== 'walk'), 'no decision arrows once done');
assert.deepEqual(end1.grid.arrows.map((a) => `${a.from}>${a.to} ${a.label}`), ['3,7>2,3 #2 +5', '2,3>1,0 #1 +4', '1,0>0,0 out'], 'walk path');

// Hover chains and the greedy row.
assert.equal(end1.grid.chains['3,6'].text, 'max_value[3][6]: #0 + #2 — weight 2+4 = 6, value 3+5 = 8');
assert.deepEqual(end1.grid.chains['3,6'].cells, [[3, 6], [2, 2], [1, 2], [0, 0]]);
assert.equal(end2.grid.chains['3,9'].text, 'max_value[3][9]: #1 + #2 — weight 3+5 = 8, value 5+5 = 10, 1 left empty');
const gr = (f) => f.rows.find((r) => r.label.startsWith('greedy'));
assert.deepEqual(gr(end1).values, ['0', '0', '3', '3', '3', '7', '7', '7']);
assert.deepEqual(Object.keys(gr(end1).tags).filter((k) => gr(end1).tags[k].includes('diff')).map(Number), [3, 4, 6, 7]);
assert.ok(!call1.slice(0, -1).some((f) => f.rows.length), 'greedy row only at the end');

// Your original: max() one-liner with an else copy, no walk back.
const orig = `def knapsack_01_2d(weights, values, capacity):
    n = len(weights)
    # memo[i][c] = max value using the first i items with capacity c
    memo = [[0] * (capacity + 1) for _ in range(n + 1)]

    for i in range(1, n + 1):
        w = weights[i - 1]
        v = values[i - 1]
        for c in range(1, capacity + 1):
            if w <= c:
                # Max of excluding item i vs. including item i from previous row (i - 1)
                memo[i][c] = max(memo[i - 1][c], v + memo[i - 1][c - w])
            else:
                memo[i][c] = memo[i - 1][c]

    return memo[n][capacity]


weights = [2, 3, 4]
values = [3, 4, 5]
capacity = 7
print(knapsack_01_2d(weights, values, capacity))
`;
const of = framesOf(orig);
assert.equal(scan01(orig).shape, 'max');
assert.deepEqual(rowsOf(of.at(-1)), rowsOf(end1));
assert.deepEqual(of.at(-1).totals, end1.totals, 'same decisions as the template');
assert.ok(of.at(-1).caption.includes('→ 9: #1 + #2, weight 3+4 = 7 of 7, value 4+5 = 9 (found by walking back the table)'));
assert.ok(of.some((f) => f.caption === 'memo[3][5] = max(skip 7, take 5 + memo[2][1] = 5) = 7: #2 stays out'), 'one-liner write');
assert.ok(!of.some((f) => f.event === 'walk-check'));

// Capacity outer: column by column.
const capOuter = `def knap(weights, values, capacity):
    n = len(weights)
    best = [[0] * (capacity + 1) for _ in range(n + 1)]
    for c in range(1, capacity + 1):
        for i in range(1, n + 1):
            w = weights[i - 1]
            v = values[i - 1]
            if w <= c:
                best[i][c] = max(best[i - 1][c], v + best[i - 1][c - w])
            else:
                best[i][c] = best[i - 1][c]
    return best[n][capacity]


print(knap([2, 3, 4], [3, 4, 5], 7))
`;
const co = framesOf(capOuter);
assert.equal(scan01(capOuter).order, 'capacity');
assert.deepEqual(rowsOf(co.at(-1)), rowsOf(end1));
assert.ok(co.some((f) => f.caption === 'column 5 done: with all items, capacity 5 is worth at most 7'));

// The 1D rolling array counting down: drawn in 1D with a ladder, judged as 0/1.
const oneD = `def knap(weights, values, capacity):
    dp = [0] * (capacity + 1)
    for i in range(len(weights)):
        for c in range(capacity, weights[i] - 1, -1):
            dp[c] = max(dp[c], values[i] + dp[c - weights[i]])
    return dp[capacity]


print(knap([2, 3, 4], [3, 4, 5], 7))
`;
const od = framesOf(oneD);
assert.equal(scan01(oneD).dim, 1);
assert.ok(!od.some((f) => f.grid || f.warn), 'no grid, no warning');
assert.deepEqual(od.at(-1).rows.filter((r) => !r.label.startsWith('greedy')).map((r) => `${r.label}: ${r.values.join(' ')}`), [
  'start: 0 0 0 0 0 0 0 0', 'after #0: 0 0 3 3 3 3 3 3', 'after #1: 0 0 3 4 4 7 7 7', 'after #2: 0 0 3 4 5 7 8 9',
], 'the ladder is the 2D table');
assert.ok(od.at(-1).caption.includes('→ 9: #1 + #2, weight 3+4 = 7 of 7, value 4+5 = 9'), od.at(-1).caption);
assert.ok(od.at(-1).caption.includes('Unbounded knapsack (items reusable) gets 10: counting down keeps each item to one use.'));
assert.ok(od.some((f) => f.event === 'pass-start' && f.caption.endsWith('each item is used at most once')));
assert.equal(od.at(-1).chains[7].text, '7: #1 + #2 — weight 3+4 = 7, value 4+5 = 9 (walked back through the passes)');

// Broken: the 1D loop counting up is unbounded.
const up = framesOf(oneD.replace('for c in range(capacity, weights[i] - 1, -1):', 'for c in range(weights[i], capacity + 1):'));
assert.ok(up.some((f) => f.warn.startsWith('the capacity loop counts up')));
assert.equal(up.at(-1).warn, 'returned 10 — the unbounded answer (items reused); 0/1 knapsack gets 9');

// Broken: take reads its own row.
const same = framesOf(code.replace('take = v + max_value[i - 1][c - w]', 'take = v + max_value[i][c - w]'));
const sameF = same.find((f) => f.warn.startsWith('take reads max_value[1][2 − 2], its own row'));
assert.ok(sameF && sameF.grid.arrows.some((a) => a.state === 'wrap' && a.from[0] === 1), 'red take arrow from its own row');
assert.ok(same.some((f) => f.warn === 'returned 10 — the unbounded answer (items reused); 0/1 knapsack gets 9'));

// Broken: no w > c check — negative columns wrap.
const ng = framesOf(code.replace('            if w > c:\n                max_value[i][c] = skip  # too heavy: it can only be left out\n                continue\n', ''));
assert.ok(ng.some((f) => f.warn === 'c − w = 1 − 2 = -1 is negative: Python reads max_value[0][-1] as max_value[0][7], the end of the row — check w <= c first'));

// Broken: no else copy — too-heavy cells stay 0.
const noElse = framesOf(orig.replace('            else:\n                memo[i][c] = memo[i - 1][c]\n', ''));
assert.ok(noElse.some((f) => f.warn === 'memo[2][2] = 0, but the row above has 3: #1 is too heavy there, so the cell must copy from above (the else branch)'));

// Broken: range(1, capacity).
const short = framesOf(code.replace('for c in range(1, capacity + 1):', 'for c in range(1, capacity):'));
assert.ok(short.some((f) => f.warn === 'column 7 was never filled: the capacity loop stops at 6 — use range(1, capacity + 1)'));

// Note: >= takes the item on a tie.
const ge = framesOf(code.replace('if take > skip:', 'if take >= skip:'));
assert.ok(ge.some((f) => f.note.startsWith('>= takes the item on a tie: max_value[3][7]')));
assert.ok(!ge.some((f) => f.warn), '>= is not a warning');

// Refused shapes; no other facts module claims this code, nor this one theirs.
const memo = 'from functools import lru_cache\ndef k(w, v, cap):\n    @lru_cache(None)\n    def go(i, c):\n        if i == 0:\n            return 0\n        best = go(i - 1, c)\n        if w[i - 1] <= c:\n            best = max(best, v[i - 1] + go(i - 1, c - w[i - 1]))\n        return best\n    return go(len(w), cap)\nprint(k([2, 3], [3, 4], 7))\n';
assert.equal(scan01(memo), null, 'memoised recursion refused');
assert.equal(scan01('print(1)'), null);
assert.equal(scan01(DSA_DEFAULT_CODE['dynamic-programming.coins-change']), null, 'not coin change');
assert.equal(scanKnap(code), null, 'unbounded knapsack does not claim the 2D table');
assert.equal(scanCoin(code), null, 'coin change does not claim it');
for (const s of SORTS) {
  assert.equal(scan01(DSA_DEFAULT_CODE[s.id]), null, `must not claim ${s.id}`);
  assert.equal(s.facts.scan(code), null, `${s.id} must not claim 0/1 knapsack`);
}

console.log(`0/1 knapsack sim: ok (${live.length} frames, 2 calls, ${end1.totals.cells} + ${end2.totals.cells} cells, answers 9 and 10)`);
