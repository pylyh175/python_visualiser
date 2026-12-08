// Permutations sim (2026-12-08 permutations design): runs runner.py on the default
// code with CPython, replays the trace through the pure facts module, and checks the
// moments the animation must show — a choice, its undo, an order, equal values that
// are skipped, an empty list, an error. Broken code must break the rule it breaks;
// other ways to write it must be found, and other code must not.
//   node tests/permutations.sim.mjs          → assertions
//   node tests/permutations.sim.mjs --dump   → one caption per step
import assert from 'node:assert/strict';
import { DSA_DEFAULT_CODE } from '../src/defaultCode.js';
import * as facts from '../src/panels/recursion/permutationsFacts.js';
import { play as playMode } from './recursionKit.mjs';

const { scan } = facts;
const play = (code) => playMode(facts, code);

const code = DSA_DEFAULT_CODE['recursion.permutations'].replace(/\r\n/g, '\n');
const { t, F, frames, caps } = play(code);
assert.equal(t.error, null, 'default code runs cleanly');

if (process.argv.includes('--dump')) {
  caps.forEach((c, i) => { if (c !== caps[i - 1]) console.log(String(i).padStart(4), `L${t.steps[i].line}`, c); });
  process.exit(0);
}

let checks = 0;
const ok = (cond, msg) => { assert.ok(cond, msg); checks++; };
const eq = (a, b, msg) => { assert.deepEqual(a, b, msg); checks++; };
const at = (re, from = 0) => { const i = caps.findIndex((c, k) => k >= from && re.test(c)); assert.ok(i >= 0, `caption ${re}`); checks++; return i; };
// The list: filled places | the rest, * the value being tried.
const list = (f) => f.cells.map((c, k) => `${k === f.filled ? '|' : ''}${c.text}${c.mark}${c.id === f.trying ? '*' : ''}`).join(' ');
const marks = (f) => f.markers.map((m) => `${m.name}=${m.value}@${m.pos}`).join(' ');
const rules = (f) => f.rules.map((r) => (r.ok === null ? '–' : r.ok ? '✓' : '✗')).join('');
const strips = (f) => f.strip.cells.map((c) => `${c.text} ${c.sub} ${c.state}`);
const of = (f, ...states) => f.tree.filter((x) => states.includes(x.state)).map((x) => (x.kind === 'root' ? 'root' : x.text + (x.mark || '')));
const orders = (f) => f.tree.filter((x) => x.kind === 'order').map((x) => x.text).join(' ');
const last = (p) => p.frames.at(-1);

// The first example. Before it starts, the tree of all that is to come.
let i = at(/^First: every order of 1 2 3\. Place 0 has 3 choices, the next place one less: 3 × 2 × 1 = 6\.$/);
eq([list(frames[i]), marks(frames[i]), rules(frames[i]), orders(frames[i]), of(frames[i], 'todo').length], ['|1 2 3', '', '–––', '· · · · · ·', 22], '16 calls and 6 orders to come');
i = at(/^Start with place 0: it can take 1, 2 or 3\. Each gets its turn\.$/);
eq([marks(frames[i]), frames[i].now, of(frames[i], 'active')], ['start=0@0', 0, ['root']], 'the first call');
at(/^Try what is left for place 0, one after the other: 1, 2, 3\.$/);

// A value that is at its place already.
i = at(/^Next for place 0: 1\.$/);
eq([list(frames[i]), marks(frames[i])], ['|1* 2 3', 'start=0@0 i=0@0'], 'i is at start');
i = at(/^1 is at place 0 already: choose it, and the swap changes nothing\.$/);
i = at(/^Place 0 holds 1\. Now the same for places 1 and 2: call backtrack again\.$/);
eq([list(frames[i]), frames[i].moved, frames[i].now], ['1 |2 3', { ids: [0], undo: false }, null], 'place 0 is filled');
i = at(/^A new call, for place 1: it can take 2 or 3\.$/);
eq([of(frames[i], 'open', 'active'), rules(frames[i])], [['root', '1'], '✓––'], 'one more place');

// An order.
at(/^Place 2 holds 3\. No place is left: call backtrack once more\.$/);
i = at(/^A new call, but every place is filled\. This is the base case\.$/);
eq([list(frames[i]), marks(frames[i]), of(frames[i], 'open', 'active')], ['1 2 3', 'start=3@3', ['root', '1', '2', '3']], 'start is past the end');
i = at(/^Every place is filled: 1 2 3 is order 1 of 6\. Put it in result\.$/);
eq([frames[i].found, orders(frames[i])], [0, '· · · · · ·'], 'not there yet');
i = at(/^result has 1 of 6 orders\. It is a copy: it stays as it is when nums changes\.$/);
eq([frames[i].found, frames[i].total, orders(frames[i]), frames[i].fly, rules(frames[i])], [1, 6, '123 · · · · ·', 0, '✓–✓'], 'there');
at(/^Back to place 2\.$/);

// The undo.
i = at(/^1 2 3 is done\. Now undo the choice of 3\.$/);
eq(list(frames[i]), '1 2 3', 'place 2 is still filled');
i = at(/^Undo: 3 never moved, so nums stays 1 2 3\. Place 2 has had every value\.$/);
eq([list(frames[i]), frames[i].moved, rules(frames[i])], ['1 2 |3', { ids: [2], undo: true }, '✓✓✓'], 'place 2 is open again');
at(/^Place 2 has had every value\. Back to place 1\.$/);
at(/^All orders that start with 1 2 are done\. Now undo the choice of 2\.$/);
i = at(/^Choose 3 for place 1: swap it with 2\.$/);
eq([list(frames[i]), marks(frames[i])], ['1 |2 3*', 'start=1@1 i=2@2'], 'about to swap');
i = at(/^Place 1 holds 3\./, i);
eq([list(frames[i]), frames[i].moved, orders(frames[i])], ['1 3 |2', { ids: [2, 1], undo: false }, '123 · · · · ·'], 'swapped, and the order in the result did not change with it');
i = at(/^Undo: 2 and 3 swap back, so nums is 1 2 3 again\. Place 1 has had every value\.$/, i);
eq([list(frames[i]), frames[i].moved], ['1 |2 3', { ids: [1, 2], undo: true }], 'swapped back');
i = at(/^Undo: 1 never moved, so nums stays 1 2 3\. Place 0 can still take 2 or 3\.$/, i);
i = at(/^Place 0 has had every value\. That was the first place, so this is the end\.$/, i);
i = at(/^All 6 orders of 1 2 3: 3 × 2 × 1\. One more value makes 4 times as many, 24\.$/, i);
eq([list(frames[i]), orders(frames[i]), of(frames[i], 'todo'), strips(frames[i])[0]], ['|1 2 3', '123 132 213 231 321 312', [], '[1, 2, 3] 6 orders taken'], 'all of them, and the list as it was');

// Equal values.
i = at(/^Next: every order of 1 1 2\. Some values are equal, so only 3 of the 6 orders are different\.$/, i);
eq([list(frames[i]), new Set(frames[i].cells.map((c) => c.hue)).size, frames[i].total], ['|1a 1b 2', 2, 3], 'told apart, in one colour');
at(/^Next for place 0: 1\. No equal value was tried here yet\.$/, i);
i = at(/^Next for place 0: 1\. But an equal value was already tried here\.$/, i);
eq(of(frames[i], 'skip'), [], 'not skipped yet');
i = at(/^Skip 1: place 0 had an equal value already, so the same orders would come again\.$/, i);
eq(of(frames[i], 'skip'), ['1b'], 'skipped');
at(/^Place 0 can still take 2\.$/, i);
i = at(/^Skip 1: place 1 had an equal value already/, i);
eq([list(frames[i]), of(frames[i], 'skip')], ['2 |1b 1a*', ['1b', '1a']], 'and once deeper');
i = at(/^All 3 different orders of 1 1 2\. With the equal ones it would be 3 × 2 × 1 = 6\.$/, i);
eq(orders(frames[i]), '112 121 211', 'three orders');

// One value, none, and a text.
i = at(/^Next: every order of 7\. One value, so one order\.$/, i);
i = at(/^One value has one order\.$/, i);
i = at(/^Next: the orders of an empty list\.$/, i);
i = at(/^Every place is filled: there are none\. This is the base case\.$/, i);
eq([list(frames[i]), marks(frames[i])], ['', 'start=0@0'], 'no places');
i = at(/^Every place is filled: the empty order is order 1 of 1\. Put it in result\.$/, i);
i = at(/^An empty list has one order: the empty one\.$/, i);
eq(orders(frames[i]), '[ ]', 'one empty order');
i = at(/^Start with place 0: it can take a, b or c\. Each gets its turn\.$/, i);
i = at(/^backtrack stopped with TypeError: the letters of a text cannot be swapped\.$/, i);
eq(of(frames[i], 'bad'), ['root'], 'the call that failed');
eq(strips(last({ frames })), ['[1, 2, 3] 6 orders taken', '[1, 1, 2] 3 orders taken', '[7] 1 order taken', '[] 1 order taken', "'abc' error bad"], 'the examples');
eq([last({ frames }).banner, F.rows], [null, 0], 'caught: no banner; no rows');

// Every step of it: the places add up, and what the result holds never changes.
for (const f of frames) {
  ok(f.filled >= 0 && f.filled <= f.n && f.cells.length === f.n && new Set(f.cells.map((c) => c.id)).size === f.n, 'each value once');
  ok(f.tree.every((x) => x.parent === null || f.tree.findIndex((y) => y.key === x.parent) < f.tree.indexOf(x)), 'a parent comes before what is under it');
}

/* ---------- broken code ---------- */

const fn = code.slice(0, code.indexOf('# 3 values'));
const edit = (a, b, values = '[1, 2, 3]') => { assert.ok(fn.includes(a), a); return play(`${fn.replace(a, b)}print(permute_backtrack(${values}))\n`); };
const UNDO = /\n.*# 3\. undo.*/.exec(fn)[0];

let p = edit('nums[:]', 'nums');
eq([rules(last(p)), p.bad(3), orders(last(p)), strips(last(p))], ['✓✓✗', 'result holds nums itself, not a copy', '123 123 123 123 123 123', ['[1, 2, 3] 6 orders bad']], 'no copy: every order is the list');
ok(p.says(/^result now holds nums itself, not a copy: when nums changes, this order changes too!$/), 'it says so at the first');
ok(p.frames.some((f) => orders(f).startsWith('321 321 321 321')), 'and they all change');
ok(p.says(/^Done, but only 1 of the 6 orders of 1 2 3 is there\.$/), 'at the end');

p = edit(UNDO, '');
eq([rules(last(p)), p.bad(2)], ['✓✗✗', 'a choice was not undone'], 'no undo');
ok(p.says(/^The choice was not undone: nums is 1 3 2, but it was 1 2 3\.$/) && p.says(/^Done, but only 4 of the 6 orders of 1 2 3 are there\.$/), 'what goes wrong');

p = edit(/\n.*an equal value.*\n.*continue/.exec(fn)[0], '', '[1, 1, 2]');
eq([rules(last(p)), p.bad(3), strips(last(p))], ['✓✓✗', '1 1 2 is there 2 times', ['[1, 1, 2] 6 orders bad']], 'equal values are not skipped');
ok(p.says(/^1 1 2 was there already: now it is there twice\.$/) && p.says(/^Done, but only 3 of the 6 orders of 1 1 2 are different\.$/), 'what goes wrong');

p = edit('backtrack(start + 1)', 'backtrack(i + 1)');
eq([rules(last(p)), p.bad(1)], ['✗✓✓', 'backtrack(1) calls backtrack(3)'], 'i + 1: places are left out');

p = edit('backtrack(start + 1)', 'backtrack(start)');
eq([p.bad(1), last(p).tree.length <= 6], ['backtrack(0) calls backtrack(0)', true], 'start: it never gets on');
ok(/^The trace stopped after \d+ calls: the place to fill does not move on, so the calls never end\.$/.test(last(p).banner), 'and never ends');

p = play(`${fn}print(len(permute_backtrack([1, 2, 3, 4])))\n`);
eq([orders(last(p)).split(' ').length, last(p).total, rules(last(p))], [24, 24, '✓✓✓'], 'four values');

/* ---------- other ways to write it ---------- */

const PATH = `def permute(nums):
    result = []
    path = []
    def backtrack():
        if len(path) == len(nums):
            result.append(path[:])
            return
        for x in nums:
            if x in path:
                continue
            path.append(x)
            backtrack()
            path.pop()
    backtrack()
    return result
print(permute([1, 2, 3]))
`;
p = play(PATH);
eq([F.s.kind, p.F.s.kind, orders(last(p)), rules(last(p))], ['swap', 'path', '123 132 213 231 312 321', '✓✓✓'], 'a path');
ok(p.says(/^Choose 3 for place 1: add it to path\.$/) && p.says(/^1 is in use already: on to the next value\.$/) && p.says(/^Undo: 3 leaves path again\. Place 1 has had every value\.$/), 'what it does');
eq(p.frames.every((f) => !of(f, 'skip').length), true, 'a value in use is not a choice that is skipped');

p = play(PATH.replace('            path.pop()\n', ''));
eq([p.bad(2), rules(last(p))[1]], ['a choice was not undone', '✗'], 'a path with no undo');
p = play(PATH.replace('path[:]', 'path'));
eq(p.bad(3), 'result holds path itself, not a copy', 'a path with no copy');
p = play(PATH.replace('            if x in path:\n                continue\n', ''));
eq([p.bad(1), strips(last(p))], ['1 is used twice', ['[1, 2, 3] 27 orders bad']], 'values that are used twice');
ok(p.says(/^Choose 1 for place 1: add it to path\. But it is in use already!$/) && p.says(/^Done, but with 27 orders of 1 2 3 instead of 6: 1 is used twice\.$/), 'what goes wrong');

const USED = `def backtrack(nums, path, used, result):
    if len(path) == len(nums):
        result.append(list(path))
        return
    for i in range(len(nums)):
        if used[i] or (i > 0 and nums[i] == nums[i - 1] and not used[i - 1]):
            continue
        used[i] = True
        path.append(nums[i])
        backtrack(nums, path, used, result)
        path.pop()
        used[i] = False
result = []
backtrack([1, 1, 2], [], [False] * 3, result)
`;
p = play(USED);
eq([orders(last(p)), of(last(p), 'skip'), rules(last(p))], ['112 121 211', ['1b', '1b'], '✓✓✓'], 'indexes in use, and equal values');
ok(p.says(/^All 3 different orders/), 'all of them');
eq(p.caps.find((c) => c.startsWith('Next for place 1: 1')), 'Next for place 1: 1. No equal value was tried here yet.', 'the 1 in use was not tried at place 1');

p = play('def permute(a, l, r):\n    if l == r:\n        print("".join(a))\n    else:\n        for i in range(l, r + 1):\n            a[l], a[i] = a[i], a[l]\n            permute(a, l + 1, r)\n            a[l], a[i] = a[i], a[l]\na = list("ABC")\npermute(a, 0, len(a) - 1)\n');
eq([orders(last(p)), last(p).result, rules(last(p))], ['ABC ACB BAC BCA CBA CAB', 'printed', '✓✓✓'], 'printed, with one value left as the base case');
ok(p.says(/^Every place is filled: B C A is order 4 of 6\. Print it\.$/) && p.says(/^That was order 4 of 6\.$/), 'what it does');

p = play(fn.replace('            nums[start], nums[i] = nums[i], nums[start]  # 1', '            if i != start:\n                nums[start], nums[i] = nums[i], nums[start]  # 1') + 'permute_backtrack([1, 2, 3])\n');
eq([orders(last(p)), rules(last(p))], ['123 132 213 231 321 312', '✓✓✓'], 'only swaps when it must');
p = play('result = []\ndef go(nums, start):\n    if start == len(nums):\n        result.append(tuple(nums))\n    for i in range(start, len(nums)):\n        nums[start], nums[i] = nums[i], nums[start]\n        go(nums, start + 1)\n        nums[start], nums[i] = nums[i], nums[start]\ngo([1, 2], 0)\ngo([3, 4], 0)\n');
eq([p.F.runs.length, orders(p.frames[p.F.runs[0].end]), orders(last(p)), rules(last(p))], [2, '12 21', '34 43', '✓✓✓'], 'one result for two examples');
p = play(PATH.replace('len(path) == len(nums)', 'len(path) == 2'));
eq([orders(last(p)), last(p).total, rules(last(p))], ['12 13 21 23 31 32', 6, '✓✓✓'], 'two out of three');

/* ---------- other code: the recursion tree ---------- */

for (const [id, other] of Object.entries(DSA_DEFAULT_CODE)) if (id !== 'recursion.permutations') eq(scan(other.replace(/\r\n/g, '\n')), null, `${id} is something else`);
const not = (what, text) => ok(!play(text).F, `${what} is something else`);
not('a subset', PATH.replace('backtrack():', 'backtrack(s):').replace('for x in nums:', 'for i in range(s, len(nums)):').replace('if x in path:\n                continue\n            path.append(x)\n            backtrack()', 'path.append(nums[i])\n            backtrack(i + 1)').replace('    backtrack()\n    return', '    backtrack(0)\n    return'));
not('a row of queens', 'def place(row, cols):\n    if row == 4:\n        print(cols)\n        return\n    for col in range(4):\n        if col not in cols:\n            cols.append(col)\n            place(row + 1, cols)\n            cols.pop()\nplace(0, [])\n');
not('a copy for each call', 'def permute(rest, path):\n    if not rest:\n        print(path)\n    for x in rest:\n        permute([y for y in rest if y != x], path + [x])\npermute([1, 2], [])\n');
not('a generator', 'def permute(nums, start):\n    if start == len(nums):\n        yield nums[:]\n    for i in range(start, len(nums)):\n        nums[start], nums[i] = nums[i], nums[start]\n        yield from permute(nums, start + 1)\n        nums[start], nums[i] = nums[i], nums[start]\nprint(list(permute([1, 2], 0)))\n');
not('a long list', `${fn}permute_backtrack(list(range(9))) if False else None\ntry:\n    permute_backtrack((1,) * 9)\nexcept TypeError:\n    pass\n`);

console.log(`ok — ${checks} checks`);
