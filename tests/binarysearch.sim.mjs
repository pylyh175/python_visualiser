// Binary search sim (2026-12-08 binary search design): runs runner.py on the
// default code with CPython, replays the trace through the pure facts module, and
// checks the moments the animation must show — every outcome of a look, what is
// thrown away and why, the answer going back up, low and high leaving the list,
// the searches compared. Broken code must break the rule it breaks; other ways to
// write it must be found, and code that is no such search must not.
//   node tests/binarysearch.sim.mjs          → assertions
//   node tests/binarysearch.sim.mjs --dump   → one caption per step
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import { DSA_DEFAULT_CODE } from '../src/defaultCode.js';
import { scan, analyse, frameAt } from '../src/panels/recursion/binarySearchFacts.js';

const root = fileURLToPath(new URL('..', import.meta.url));
const py = `
import sys, json
g = {}
exec(open("runner.py", encoding="utf-8").read(), g)
sys.stdout.write(g["__viz_run"](sys.stdin.read()))
`;
const strip = (html) => String(html || '').replace(/<[^>]+>/g, '').replace(/&gt;/g, '>').replace(/&lt;/g, '<').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&');

function play(code) {
  const t = JSON.parse(execFileSync(process.env.PYTHON || 'python', ['-c', py], { cwd: root, input: code, maxBuffer: 1 << 28 }).toString());
  const F = analyse(t.steps, scan(code));
  const frames = F ? t.steps.map((_, i) => frameAt(F, i)) : [];
  for (const f of frames) assert.ok(!/undefined|NaN|Infinity|\[object/.test(f.caption + JSON.stringify([f.rows, f.rules, f.banner, f.searches])), `no nonsense: ${f.caption}`);
  const caps = frames.map((f) => strip(f.caption));
  return { t, F, frames, caps, says: (re) => caps.some((c) => re.test(c)), bad: (n) => (frames.map((f) => f.rules[n - 1]).find((r) => r.ok === false) || {}).text };
}

const code = DSA_DEFAULT_CODE['recursion.binary-search'].replace(/\r\n/g, '\n');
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
const tagged = (f, tag) => Object.keys(f.tags).filter((k) => f.tags[k].includes(tag)).join('');
const marks = (f) => f.markers.map((m) => `${m.name}${m.idx}`).join(' ');
const rows = (f) => f.rows.map((r) => `${strip(r.text)}${r.ret === null ? '' : ` → ${r.ret}`}${r.state === 'active' ? ' *' : ''}`);
const cells = (f) => f.searches.map((s) => `${s.x}${{ now: '▲', wait: '…', taken: `@${s.index}`, skip: '✗', bad: '!' }[s.state]}`).join(' ');
const rules = (f) => f.rules.map((r) => (r.ok === null ? '–' : r.ok ? '✓' : '✗')).join('');

// Found at once.
eq(F.searches.map((S) => S.x), [15, 31, 5, 1, 99, 7, 40], 'seven searches');
let i = at(/^First search: 15 in a sorted list of 10 values\. One look in the middle can rule out half of them\.$/);
eq([rules(frames[i]), cells(frames[i]), marks(frames[i])], ['✓––', '15▲ 31… 5… 1… 99… 7… 40…', ''], 'before the first search');
i = at(/^15 could be anywhere from low = 0 to high = 9: 10 values to search\.$/);
eq(marks(frames[i]), 'low0 high9', 'low and high');
at(/^Look in the middle of 0 to 9\. mid = 0 \+ \(9 − 0\) \/\/ 2 = 4\.$/);
i = at(/^Look 1: arr\[4\] = 15\. Is it 15\? Yes, found!$/);
eq([frames[i].flash, tagged(frames[i], 'done'), tagged(frames[i], 'out'), marks(frames[i])], [4, '4', '012356789', 'low0 mid4 high9'], 'found: green');
at(/^The answer is 4, at the first look\. No call is waiting for it\.$/);
i = at(/^15 is at index 4, found in 1 look\. Checking one by one takes 5\.$/);
eq(cells(frames[i]), '15@4 31… 5… 1… 99… 7… 40…', 'its cell');

// Right, left, right, found: what is thrown away, and why.
const s2 = at(/^Next search: 31 in a sorted list of 10 values\.$/, i);
i = at(/^Look 1: arr\[4\] = 15\. Is it 31\? No, it is smaller\.$/, s2);
eq([tagged(frames[i], 'key'), tagged(frames[i], 'range'), frames[i].flash], ['4', '0123456789', null], 'the middle');
i = at(/^15 is too small\. The list is sorted, so everything to its left is too small as well: indexes 0 to 4 are out, 5 values at once\.$/, s2);
eq([tagged(frames[i], 'less'), tagged(frames[i], 'out')], ['01234', ''], 'about to go');
at(/^That leaves 5 to 9, 5 values\. Search there with a new call\.$/, s2);
i = at(/^A new call, with its own low and high: search 5 to 9, 5 values\. The call before it waits\.$/, s2);
eq([tagged(frames[i], 'out'), tagged(frames[i], 'range'), marks(frames[i]), frames[i].left], ['01234', '56789', 'low5 high9', 5], 'gone: the mid of the caller does not show');
i = at(/^40 is too big\. The list is sorted, so everything to its right is too big as well: indexes 7 to 9 are out, 3 values at once\.$/, s2);
eq(tagged(frames[i], 'more'), '789', 'too big');
at(/^23 is too small\. So index 5 is out\.$/, s2);
at(/^That leaves only index 6\. Search there with a new call\.$/, s2);
at(/^Only one value is left\. mid = 6 \+ \(6 − 6\) \/\/ 2 = 6\.$/, s2);
i = at(/^Look 4: arr\[6\] = 31\. Is it 31\? Yes, found!$/, s2);
eq(rows(frames[i]), ['0–9: arr[4] = 15, too small', '5–9: arr[7] = 40, too big', '5–6: arr[5] = 23, too small', '6: arr[6] = 31, found *'], 'a row per call');
eq([tagged(frames[i], 'less'), tagged(frames[i], 'more'), tagged(frames[i], 'done'), frames[i].looks], ['012345', '789', '6', 4], 'what was too small, what too big');

// The way back up.
i = at(/^Found: the answer 6 now goes back up through the 3 calls that wait\.$/, i);
i = at(/^Back in the call for 5 to 6\. It returns the same 6\. There is nothing left to work out on the way up, unlike in Factorial\.$/, i);
i = at(/^Back in the call for 5 to 9\. It returns the same 6\.$/, i);
eq(rows(frames[i]).map((r) => r.replace(/:.*?(→|$)/, ' $1')), ['0–9 ', '5–9 → 6 *', '5–6 → 6', '6 → 6'], 'the answer climbs');
eq([marks(frames[i]), tagged(frames[i], 'done')], ['low5 mid7 high9', '6'], 'each call still has its own low, mid and high');
i = at(/^Back in the call for 0 to 9\. It returns the same 6: that is the answer\.$/, i);
i = at(/^31 is at index 6, found in 4 looks\. Checking one by one takes 7\.$/, i);

// Not there: in a gap, below them all, above them all.
i = at(/^That leaves nothing\. A new call will notice: from 3 to 2 there are no values\.$/, i);
i = at(/^low = 3 has passed high = 2: nothing is left, so 5 is not in the list\. It would go between 4 and 10, at index 3\.$/, i);
eq([marks(frames[i]), tagged(frames[i], 'less'), tagged(frames[i], 'more'), tagged(frames[i], 'range'), rows(frames[i])[4]], ['low3 high2', '012', '3456789', '', '3 > 2: nothing left *'], 'the two halves meet where it would go');
i = at(/^Not found: the answer -1 now goes back up through the 4 calls that wait\.$/, i);
i = at(/^5 is not in the list\. 4 looks were enough to know; checking one by one takes all 10\.$/, i);
i = at(/^low = 0 has passed high = -1: nothing is left, so 1 is not in the list\. It would go before 2, at index 0\.$/, i);
eq(marks(frames[i]), 'low0 high-1', 'high is before the list');
i = at(/^low = 10 has passed high = 9: nothing is left, so 99 is not in the list\. It would go after 68, at index 10\.$/, i);
eq(marks(frames[i]), 'low10 high9', 'low is past its end');
ok(F.searches[4].line < 99 && F.searches[4].line > 68 && F.searches[3].line < 2, 'a target off the scale still has its line');

// The empty list, and the one that is not sorted.
i = at(/^The list is empty, so 7 is not in it\.$/, i);
i = at(/^7 is not in the list: it is empty, so there was nothing to look at\. Next search: 40 in a list of 5 values that is not sorted\.$/, i);
ok(frames.slice(0, i).every((f) => !rules(f).includes('✗')), 'no rule is broken before');
eq([rules(frames[i]), frames[i].rules[0].text], ['✗––', 'not sorted: arr[0] = 40 is before 10'], 'rule 1 red at once');
i = at(/^4 is too small\. In a sorted list, so is everything to its left\. This list is not sorted, but the code throws away 0 to 2 all the same\.$/, i);
i = at(/^A new call, with its own low and high: search 3 to 4/, i);
eq([rules(frames[i]), frames[i].rules[1].text], ['✗✗✓', '40 is at index 0, but was thrown away'], 'rule 2 red when 40 goes');
i = at(/^The search says that 40 is not in the list, but it is at index 0\. Binary search only works in a sorted list: here it threw away the wrong half\.$/, i);
eq(cells(frames[i]), '15@4 31@6 5✗ 1✗ 99✗ 7✗ 40!', 'all seven cells');

// A jump lands on the first step of a search.
eq(frames[0].searches.map((s) => caps[s.step].split(' ')[0]), ['15', '31', '5', '1', '99', 'The', '40'], 'a cell jumps to its search');

/* ---------- variants ---------- */

function edited(...edits) {
  let src = code;
  for (const [a, z] of edits) { assert.ok(src.includes(a), `variant: ${a}`); src = src.replace(a, () => z); }
  return play(src);
}
const NEVER = /^The trace stopped after \d+ calls: the range no longer gets smaller, so the calls never end\.$/;
const ending = (p) => p.frames[p.frames.length - 1].banner;

let p = edited(['mid + 1, high', 'mid, high']);
eq([p.bad(1), p.bad(2), p.bad(3)], [undefined, undefined, '2–3 is no smaller than before'], 'mid instead of mid + 1: rule 3 red');
ok(NEVER.test(ending(p)), 'and the banner says that it never ends');
p = edited(['low, mid - 1', 'low, mid']);
eq(p.bad(3), '3 is no smaller than before', 'mid instead of mid - 1: rule 3 red');
p = edited(['    if low > high:                      # base case: nothing left to search\n        return -1\n', '']);
eq(p.bad(3), 'it goes on with nothing left', 'no base case: rule 3 red');
ok(NEVER.test(ending(p)), 'and it never ends either');
p = edited(['arr[mid] > x', 'arr[mid] < x']);
eq([p.bad(2), p.bad(3)], ['31 is at index 6, but was thrown away', undefined], 'the wrong half: rule 2 red');
ok(p.says(/^The search says that 31 is not in the list, but it is at index 6\. A call threw away the half with 31 in it\.$/), 'and the result is wrong');
p = edited(['return binary_search(arr, low', 'binary_search(arr, low'], ['return binary_search(arr, mid', 'binary_search(arr, mid']);
ok(p.says(/^Back in the call for 5 to 6\. It got 6 but returns None: is a return missing in front of the call\?$/), 'return forgotten');
ok(p.says(/^The search says that 31 is not in the list, but it is at index 6\. A call did not return the answer it got\.$/), 'and the result is wrong');
p = edited(['0, len(arr) - 1, x', '0, len(arr), x']);
ok(p.says(/^Look 4: arr\[10\] does not exist\. The last index is 9\.$/), 'high starts past the end');
eq(ending(p), 'binary_search() raised IndexError.', 'and it raises');

// Other ways to write it.
const others = {
  'base case last': `def binary_search(arr, low, high, x):
    if high >= low:
        mid = low + (high - low) // 2
        if arr[mid] == x:
            return mid
        elif arr[mid] > x:
            return binary_search(arr, low, mid - 1, x)
        else:
            return binary_search(arr, mid + 1, high, x)
    else:
        return -1

print(binary_search([1, 3, 5, 7, 9], 0, 4, 7))
print(binary_search([1, 3, 5, 7, 9], 0, 4, 4))
`,
  'other names, high=None': `def find(nums, target, lo=0, hi=None):
    if hi is None:
        hi = len(nums) - 1
    if lo > hi:
        return None
    m = (lo + hi) // 2
    guess = nums[m]
    if guess == target:
        return m
    if guess < target:
        return find(nums, target, m + 1, hi)
    return find(nums, target, lo, m - 1)

print(find([1, 3, 5, 7, 9], 7))
print(find([1, 3, 5, 7, 9], 4))
`,
  'a function in a function': `def search(nums, target):
    def go(left, right):
        if left > right:
            return -1
        mid = (left + right) // 2
        if nums[mid] == target:
            return mid
        if nums[mid] < target:
            return go(mid + 1, right)
        return go(left, mid - 1)
    return go(0, len(nums) - 1)

print(search([1, 3, 5, 7, 9], 7))
print(search([1, 3, 5, 7, 9], 4))
`,
  'a global tuple, True or False': `nums = (1, 3, 5, 7, 9)
def go(x, left, right):
    if left > right:
        return False
    mid = left + (right - left >> 1)
    if nums[mid] == x:
        return True
    return go(x, mid + 1, right) if nums[mid] < x else go(x, left, mid - 1)

print(go(7, 0, 4))
print(go(4, 0, 4))
`,
  'a method': `class Box:
    def find(self, a, l, r, w):
        if l > r:
            return -1
        k = (l + r) // 2
        if a[k] == w:
            return k
        if a[k] > w:
            return self.find(a, l, k - 1, w)
        return self.find(a, k + 1, r, w)

b = Box()
print(b.find([1, 3, 5, 7, 9], 0, 4, 7))
print(b.find([1, 3, 5, 7, 9], 0, 4, 4))
`,
};
for (const [what, src] of Object.entries(others)) {
  p = play(src);
  ok(p.F, `${what}: found`);
  eq(p.F.searches.map((S) => [S.x, S.found, S.looks, S.wrong, S.calls.map((c) => `${c.lo}-${c.hi}`).join(' ')]), [[7, true, 2, false, '0-4 3-4'], [4, false, 3, false, '0-4 0-1 1-1 2-1']], `${what}: its searches`);
  eq([p.bad(1), p.bad(2), p.bad(3)], [undefined, undefined, undefined], `${what}: rules green`);
}
p = play(`${others['a method'].split('b = Box')[0]}print(Box().find(["ant", "bee", "cat", "dog"], 0, 3, "cow"))\n`);
ok(p.says(/^'dog' is too big\. So index 3 is out\.$/) && p.F.searches[0].line === null, 'words: no line, the rest the same');
p = play(`${code.slice(0, code.indexOf('# Each call'))}print(binary_search([2, 2, 2], 0, 2, 2))\n`);
ok(p.says(/^2 is at index 1, found in 1 look\. Checking one by one takes 1, only because it is so near the start\.$/), 'equal values: any of them will do');

// Not such a search (Q9): the pane leaves these to the recursion tree.
for (const id of Object.keys(DSA_DEFAULT_CODE)) if (id !== 'recursion.binary-search') eq(scan(DSA_DEFAULT_CODE[id]), null, `${id} is no binary search`);
eq(scan('def bs(a, x):\n    if not a:\n        return False\n    mid = len(a) // 2\n    if a[mid] == x:\n        return True\n    return bs(a[:mid], x) if a[mid] > x else bs(a[mid+1:], x)\n'), null, 'slices: no');
eq(scan('def bs(a, x):\n    lo, hi = 0, len(a) - 1\n    while lo <= hi:\n        mid = (lo + hi) // 2\n        if a[mid] == x:\n            return mid\n        if a[mid] < x:\n            lo = mid + 1\n        else:\n            hi = mid - 1\n    return -1\n'), null, 'a loop: no');
eq(play(`${code.slice(0, code.indexOf('# Each call'))}print(1)\n`).F, null, 'never called: no');
eq(play(`${code.slice(0, code.indexOf('# Each call'))}print(binary_search(list(range(101)), 0, 100, 7))\n`).F, null, 'more than 100 values: the trace does not hold them all');

console.log(`ok — ${checks} checks`);
