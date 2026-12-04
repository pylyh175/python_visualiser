// Coin change sim (2026-12-03 coin change design): runs runner.py on the
// default code with CPython, replays the trace through the pure facts module,
// and checks the table, the work counts, every case the template's "What to
// watch" comment lists, the arcs / tray / recurrence / chains / greedy row on
// every frame, both calls, the other shapes (your original min() one-liner,
// the coin-outer order with an amount + 1 sentinel), the broken variants (no
// c <= v check, no base case, a 0-filled table, a loop that stops short) and
// the shapes it must refuse.
//   node tests/coin.sim.mjs          → assertions
//   node tests/coin.sim.mjs --dump   → one caption per step
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import { DSA_DEFAULT_CODE } from '../src/defaultCode.js';
import { scan as scanCoin, analyse } from '../src/panels/dp/coinFacts.js';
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
  const s = scanCoin(code);
  assert.ok(s, 'scan finds the coin change table');
  const fr = analyse(t.steps, s).filter(Boolean);
  fr.forEach((f) => checkFrame(f, `frame ${f.event}`));
  return fr;
};

const code = DSA_DEFAULT_CODE['dynamic-programming.coins-change'];
const trace = run(code);
assert.equal(trace.error, null, 'default code runs without error');
const scan = scanCoin(code);
const facts = analyse(trace.steps, scan);

if (process.argv.includes('--dump')) {
  facts.forEach((f, i) => console.log(`${i} L${trace.steps[i].line} ${f ? `${f.event} ${f.caption}${f.warn ? ` ⚠ ${f.warn}` : ''}` : '-'}`));
  process.exit(0);
}

assert.deepEqual(
  [scan.fn, scan.T, scan.V, scan.C, scan.X, scan.COINS, scan.order, scan.shape, scan.sentinel, scan.candVar, scan.op, scan.L, scan.W, scan.U,
    scan.initLine, scan.baseLine, scan.outer, scan.inner, scan.guardLine, scan.candLine, scan.improveLine, scan.writeLine, scan.lastLine, scan.checkLine, scan.walkLine],
  ['coin_change', 'min_coins', 'v', 'c', 'target', 'coins', 'amount', 'if', 'inf', 'candidate', '<', 'last_coin', 'v', 'used',
    14, 16, 19, 20, 21, 25, 26, 27, 28, 30, 36], 'scan');

const live = facts.filter(Boolean);
const call1 = live.filter((f) => f.call === 1), call2 = live.filter((f) => f.call === 2);
assert.equal(live[0].calls, 2, 'two calls');
const end1 = call1.at(-1), end2 = call2.at(-1);
assert.equal(end1.event, 'done');
assert.deepEqual(end1.values, ['0', '∞', '1', '∞', '2', '1', '1', '2', '2', '3', '2'], 'call 1 table');
assert.deepEqual(end1.subs, ['', '', '+2', '', '+2', '+5', '+6', '+2', '+2', '+2', '+5'], 'last coins');
assert.deepEqual(end1.totals, { checks: 30, tooBig: 10, candidates: 20, improves: 10, ties: 3 }, 'call 1 work');
assert.equal(end1.answer, 2);
assert.deepEqual(end1.used, { label: 'used', items: ['5', '5'], note: '5 + 5 = 10 ✓' }, 'walk back');
assert.equal(end1.tone, 'good');
assert.equal(end2.event, 'done');
assert.deepEqual(end2.values, ['0', '∞', '∞', '∞', '1', '∞', '1', '∞'], 'call 2 table');
assert.equal(end2.answer, Infinity);
assert.ok(!live.some((f) => f.warn), 'no warnings on the default code');

// The greedy row: wrong at 7 and 9 (finds nothing) and 10 (3 vs 2).
const gr = end1.rows.find((r) => r.label === 'greedy');
assert.deepEqual(gr.values, ['0', '✗', '1', '✗', '2', '1', '1', '✗', '2', '✗', '3']);
assert.deepEqual(Object.keys(gr.tags).filter((k) => gr.tags[k].includes('diff')).map(Number), [7, 9, 10], 'greedy mismatches');
assert.ok(!call1.slice(0, -1).some((f) => f.rows.length), 'greedy row only at the end');

// Chains (hover): how 9 and 10 are built.
assert.deepEqual(end1.chains[9], { cells: [9, 7, 5, 0], picks: ['+2', '+2', '+5'], derived: false });
assert.deepEqual(end1.chains[10].cells, [10, 5, 0]);
assert.equal(end1.chains[1], undefined, 'no chain for a cell that cannot be made');
assert.deepEqual(end1.why[10].map((p) => p.text).join(''), 'min_coins[10] = 1 + min(min_coins[8]=2, min_coins[5]=1, min_coins[4]=2) = 2', 'frozen recurrence for 10');
assert.deepEqual(end1.why[1].map((p) => p.text).join(''), 'min_coins[1] = 1 + min(2 too big, 5 too big, 6 too big) = ∞');

// Every case the template's "What to watch" comment promises.
const caps = live.map((f) => f.caption);
const has = (c, msg) => assert.ok(caps.includes(c), `${msg}: missing caption\n  ${c}`);
has('min_coins = [∞] * (target + 1): 11 cells, one per amount 0..10, all ∞ — "no way to make it found yet"', 'init');
has('min_coins[0] = 0: zero coins make amount 0 — the base case every other cell builds on', 'base');
has('coin 2 > 1: too big for this amount — skip it', 'too big');
has('min_coins[1] stays ∞: no coin leads to an amount that can be made — 1 cannot be made', 'unreachable 1');
has('min_coins[3 − 2] = min_coins[1] is ∞ (1 cannot be made), so coin 2 is no help here — compare with min_coins[3] = ∞', 'no help');
has('min_coins[6]: 3 → 1 — 1 coin: one 6 plus the best way to make 0', 'v = 6 improves');
has('2 < 2? no, a tie: keep the first coin found (2)', 'v = 7 tie');
has('min_coins[10]: 3 → 2 — 2 coins: one 5 plus the best way to make 5', 'v = 10 improves');
has('3 < 2? no — keep 2', 'v = 10 worse');
has('v = 10 > 0: min_coins[10] = 2 came from coin 5 — take it', 'walk');
has('used gets 5 → [5, 5]', 'pick');
has('min_coins[7] is still ∞: no combination of [4, 6] adds up to 7', 'call 2 check');
assert.ok(end1.caption.startsWith('call 1 of 2: coin_change([2, 5, 6], 10) → 2 coins: 5 + 5 = 10 ✓. Table [0, ∞, 1, ∞, 2, 1, 1, 2, 2, 3, 2]. 30 coin checks = 10 amounts × 3 coins'), end1.caption);
assert.ok(end1.caption.endsWith('Cannot be made: 1, 3. Greedy (biggest coin first) is wrong at 7 (finds nothing), 9 (finds nothing), 10 (3 coins vs 2).'), end1.caption);
assert.ok(end2.caption.startsWith('call 2 of 2: coin_change([4, 6], 7) → -1: every coin is a multiple of 2, so only multiples of 2 can be made, and 7 is not one. Cannot be made: 1, 2, 3, 5, 7.'), end2.caption);

// Per frame: arcs end at the cell being filled (or follow the walk back), the
// bubble sits on it, unset cells only ahead of it, ∞ cells really ∞.
for (const f of live) {
  const n = f.values.length;
  for (const a of f.arcs) {
    if (a.state === 'walk') assert.ok(f.phase !== 'fill');
    else { assert.equal(a.to, f.v, `arc ends at v (${f.event})`); assert.equal(a.from, f.v - f.c, 'arc starts at v − c'); assert.equal(a.label, `+${f.c}`); }
  }
  if (f.float) assert.equal(f.float.idx, f.v);
  for (let k = 0; k < n; k++) {
    const t = f.tags[k] || [];
    if (t.includes('unset') && f.phase === 'fill' && f.v != null) assert.ok(k > f.v, `unset cell ${k} behind v = ${f.v}`);
    if (t.includes('inf')) assert.equal(f.values[k], '∞');
  }
  if (f.event === 'write') assert.deepEqual(f.writes, [f.v]);
  if (f.tray) assert.ok(f.phase === 'fill');
}
const outcomes = (v) => call1.filter((f) => f.v === v && f.outcome).reduce((m, f) => m.set(f.c, f.outcome), new Map());
assert.deepEqual([...outcomes(7)], [[2, 'improves'], [5, 'tie'], [6, 'no help']], 'v = 7 outcomes');
assert.deepEqual([...outcomes(10)], [[2, 'improves'], [5, 'improves'], [6, 'worse']], 'v = 10 outcomes');

// Your original: min() one-liner, no last_coin, returns an int.
const orig = `def coin_change(coins, target):
    min_coins = [float("inf")] * (target + 1)
    min_coins[0] = 0
    for v in range(1, target + 1):
        for c in coins:
            if c <= v:
                min_coins[v] = min(min_coins[v], 1 + min_coins[v - c])
    return min_coins[target] if min_coins[target] != float("inf") else -1


coins = [1, 3, 4]
target = 6
print(coin_change(coins, target))
`;
const of = framesOf(orig);
assert.equal(scanCoin(orig).shape, 'min');
assert.deepEqual(of.at(-1).values, ['0', '1', '2', '1', '1', '2', '2']);
assert.deepEqual(of.at(-1).chains[6], { cells: [6, 3, 0], picks: ['+3', '+3'], derived: true }, 'derived chain');
assert.ok(of.at(-1).caption.includes('3 + 3 = 6 (derived from the table: this code does not record the coins)'), of.at(-1).caption);
assert.ok(of.at(-1).caption.includes('Greedy (biggest coin first) is wrong at 6 (3 coins vs 2)'));
assert.ok(of.some((f) => f.event === 'update' && f.caption === 'min_coins[3 − 3] = min_coins[0] = 0: one 3 coin on top makes 1 → fewer than 3: min_coins[3] becomes 1'), 'one-liner update');
assert.ok(!of.some((f) => f.event === 'walk'), 'no walk back phase');

// Coin outer, amount + 1 as infinity (the common LeetCode form).
const leet = `def coinChange(coins, amount):
    dp = [amount + 1] * (amount + 1)
    dp[0] = 0
    for coin in coins:
        for a in range(coin, amount + 1):
            dp[a] = min(dp[a], dp[a - coin] + 1)
    return dp[amount] if dp[amount] <= amount else -1


print(coinChange([2, 5, 6], 10))
`;
const lf = framesOf(leet);
const ls = scanCoin(leet);
assert.deepEqual([ls.order, ls.sentinel, ls.guarded], ['coin', 'number', true]);
assert.deepEqual(lf.at(-1).values, end1.values, 'same table in either order');
assert.ok(lf.some((f) => f.caption === 'dp = [amount + 1] * (amount + 1): 11 cells, all 11 — no answer can need more than 10 coins, so 11 stands for ∞'), 'sentinel explained');
assert.deepEqual(lf.at(-1).rows.filter((r) => r.label !== 'greedy').map((r) => `${r.label}: ${r.values.join(' ')}`), [
  'start: 0 ∞ ∞ ∞ ∞ ∞ ∞ ∞ ∞ ∞ ∞',
  'after 2: 0 ∞ 1 ∞ 2 ∞ 3 ∞ 4 ∞ 5',
  'after 5: 0 ∞ 1 ∞ 2 1 3 2 4 3 2',
  'after 6: 0 ∞ 1 ∞ 2 1 1 2 2 3 2',
], 'pass ladder');
assert.ok(lf.some((f) => f.caption === 'after coin 5: 4 cells improved (5, 7, 9, 10) — answers so far use only the coins seen'));
assert.equal(lf.at(-1).tone, 'good');

// Broken: no c <= v check — negative indexes wrap to the end of the list.
const noguard = code.replace('            if c > v:\n                continue  # coin too big for this amount\n', '');
assert.notEqual(noguard, code);
const ng = framesOf(noguard);
const wrapF = ng.find((f) => f.warn.startsWith('v − c = 1 − 2 = -1 is negative'));
assert.ok(wrapF, 'wrap warns');
assert.ok(wrapF.caption.startsWith('min_coins[1 − 2] = min_coins[-1] wraps around to min_coins[10] = ∞'), wrapF.caption);
assert.ok(wrapF.arcs.some((a) => a.state === 'wrap' && a.from === 10) && wrapF.tags[10].includes('wrap'), 'the wrapped read is drawn in red from the end');

// Broken: no base case.
const nobase = code.replace('    min_coins[0] = 0  # base case: 0 coins make 0\n', '');
const nb = framesOf(nobase);
assert.ok(nb.some((f) => f.warn.startsWith('min_coins[0] is ∞, not 0')), 'missing base warns');
assert.ok(nb.find((f) => f.event === 'done').caption.includes('min_coins[0] is ∞, not 0, so no cell had a base case to build on and every cell stayed ∞'));

// Broken: filled with 0 (the walk back then crashes in Python itself).
const zero = code.replace('min_coins = [INF] * (target + 1)', 'min_coins = [0] * (target + 1)');
assert.ok(framesOf(zero, { error: 'NoneType' }).some((f) => f.warn.startsWith('min_coins starts at 0, not ∞')), '0-filled warns');

// Broken: range(1, target) never fills the target.
const short = code.replace('for v in range(1, target + 1):', 'for v in range(1, target):');
assert.ok(framesOf(short).some((f) => f.warn === 'min_coins[10] was never filled: the amount loop stops at 9 — use range(1, target + 1)'));

// <= in the update: a note, not a warning.
const le = framesOf(code.replace('if candidate < min_coins[v]:', 'if candidate <= min_coins[v]:'));
assert.ok(le.some((f) => f.note === '<= overwrites on a tie: last_coin[7] becomes the later coin 5 — still the fewest coins'));
assert.ok(!le.some((f) => f.warn), '<= is not a warning');

// Shapes it must refuse; and no sort claims this code.
const memo = 'from functools import lru_cache\ndef cc(coins, t):\n    @lru_cache(None)\n    def go(v):\n        if v == 0:\n            return 0\n        return min((go(v - c) + 1 for c in coins if c <= v), default=float("inf"))\n    return go(t)\nprint(cc([1, 2], 5))\n';
assert.equal(scanCoin(memo), null, 'memoised recursion refused');
assert.equal(scanCoin('print(1)'), null);
for (const s of SORTS) {
  assert.equal(scanCoin(DSA_DEFAULT_CODE[s.id]), null, `must not claim ${s.id}`);
  assert.equal(s.facts.scan(code), null, `${s.id} must not claim coin change`);
}

console.log(`coin change sim: ok (${live.length} frames, 2 calls, ${end1.totals.checks} + ${end2.totals.checks} coin checks, answers 2 and -1)`);
