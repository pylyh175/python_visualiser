// Tower of Hanoi sim (2026-12-08 tower of hanoi design): runs runner.py on the
// default code with CPython, replays the trace through the pure facts module, and
// checks the moments the animation must show — the job of each call, the disk in
// the air, the calls' plans, the cells of the moves, the sums on the way back, a
// move against the rules and an empty peg. Broken code must break the rule it
// breaks; other ways to write it must be found, and other code must not.
//   node tests/hanoi.sim.mjs          → assertions
//   node tests/hanoi.sim.mjs --dump   → one caption per step
import assert from 'node:assert/strict';
import { DSA_DEFAULT_CODE } from '../src/defaultCode.js';
import * as facts from '../src/panels/recursion/hanoiFacts.js';
import { play as playMode, strip } from './recursionKit.mjs';

const { scan } = facts;
const play = (code) => playMode(facts, code);

const code = DSA_DEFAULT_CODE['recursion.tower-of-hanoi'].replace(/\r\n/g, '\n');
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
const pegs = (f) => f.pegs.map((p) => `${p.name}${p.disks.join('')}`).join(' ') + (f.air ? ` ${f.air.disk} over ${f.pegs[f.air.peg].name}` : '');
const roles = (f) => f.roles.map((r) => `${r.name} ${f.pegs[r.peg].name}`).join(', ');
const goal = (f) => f.goal.map((g) => `${g.disk}@${f.pegs[g.peg].name}${g.k}`).join(' ');
const rows = (f) => f.rows.map((r) => `${strip(r.text)}${r.ret === null ? '' : ` = ${r.ret}`}${r.state === 'active' ? ' *' : ''}`);
const moves = (f) => f.cells.map((c) => `${c.mine ? '[' : ''}${c.disk ?? '_'}${c.mine ? ']' : ''}`).join('');
const strips = (f) => f.strip.cells.map((c) => `${c.text} ${c.sub} ${c.state}`);
const rules = (f) => f.rules.map((r) => (r.ok === null ? '–' : r.ok ? '✓' : '✗')).join('');
const last = (p) => p.frames.at(-1);

// The first example: the job of a call.
let i = at(/^First: move 3 disks from A to C\. One disk at a time, and never onto a smaller one\.$/);
eq([pegs(frames[i]), roles(frames[i]), frames[i].dim, rows(frames[i]), rules(frames[i])], ['A321 B C', '', [], [], '–✓–'], 'before it starts, before there are pegs');
i = at(/^hanoi\(3\): move 3 disks from A to C\. B is the helper: disks can wait there\.$/);
eq([roles(frames[i]), goal(frames[i]), frames[i].dim, moves(frames[i])], ['source A, helper B, target C', '3@C0 2@C1 1@C2', [], '[_][_][_][_][_][_][_]'], 'all three disks to C: seven moves');
eq(rows(frames[i]), ['hanoi(3) A→C ▶ 2 disks A→B · disk 3 A→C · 2 disks B→C *'], 'its plan');
at(/^Disk 3 cannot move yet: 2 disks are on it\. First move those to B\.$/);
i = at(/^A new call: move 2 disks from A to B, out of the way of disk 3\. C is now the helper\.$/);
eq([roles(frames[i]), goal(frames[i]), frames[i].dim, moves(frames[i]), rules(frames[i])], ['source A, helper C, target B', '2@B0 1@B1', [3], '[_][_][_]____', '–✓✓'], 'the pegs swap roles, disk 3 is left alone');
at(/^Disk 2 cannot move yet: disk 1 is on it\. First move that to C\.$/);
i = at(/^A new call: move 1 disk from A to C, out of the way of disk 2\.$/);
eq([roles(frames[i]), frames[i].dim, moves(frames[i])], ['source A, helper B, target C', [2, 3], '[_]______'], 'one disk');
at(/^Nothing is on disk 1, so nothing has to move out of the way\.$/);

// A call without disks: the work of its caller stays on show.
i = at(/^hanoi\(0\): no disks, so nothing to move\. This is the base case\.$/);
eq([roles(frames[i]), frames[i].dim, rows(frames[i]).length, rows(frames[i])[3]], ['source A, helper B, target C', [2, 3], 4, 'hanoi(0) no disks *'], 'the base case');
at(/^No disks: nothing to move\. Back to hanoi\(1\)\.$/);

// A move: lifted, put down.
i = at(/^Disk 1 is on top: move it from A to C\.$/);
eq(pegs(frames[i]), 'A321 B C', 'about to');
i = at(/^Disk 1 is in the air\. Put it on C, which is empty\.$/);
eq([pegs(frames[i]), goal(frames[i]), rules(frames[i])], ['A32 B C 1 over A', '1@C0', '✓✓✓'], 'in the air');
i = at(/^Move 1: disk 1 from A to C\. With an odd number of disks, the first move is to the target\.$/);
eq([pegs(frames[i]), goal(frames[i]), moves(frames[i]), frames[i].cells[0].now, frames[i].made], ['A32 B C1', '', '[1]______', true, 1], 'put down');
eq(frames[i].cells[0].title, 'move 1: disk 1 from A to C', 'its cell');
at(/^Nothing has to go on top of disk 1\.$/);
at(/^hanoi\(1\) is done: 0 \+ 1 \+ 0 = 1 move\. The disk is on C\.$/);
i = at(/^hanoi\(1\) returns 1\. Back to hanoi\(2\): disk 2 is free now\.$/);
eq(rows(frames[i]).slice(1), ['hanoi(2) A→B ✓ 1 disk A→C ▶ disk 2 A→B · 1 disk C→B', 'hanoi(1) A→C ✓ disk 1 A→C = 1 *'], 'one part of the plan is done');
at(/^Disk 2 is free now: move it from A to B\.$/);
at(/^Move 2: disk 2 from A to B\. The smaller disk can now go on top of it\.$/);
at(/^Next: 1 disk from C to B, on top of disk 2\.$/);
i = at(/^A new call: move 1 disk from C to B, on top of disk 2\.$/);
eq([roles(frames[i]), moves(frames[i])], ['source C, helper A, target B', '12[_]____'], 'its one move is the third');
at(/^Disk 1 is in the air\. Put it on B, onto disk 2, which is bigger\.$/);
at(/^Move 3: disk 1 from C to B\. That is all hanoi\(1\) has to do\.$/);
at(/^hanoi\(1\) returns 1\. Back to hanoi\(2\): its disk 2 has the smaller one on top\.$/);
at(/^hanoi\(2\) is done: 1 \+ 1 \+ 1 = 3 moves\. All 2 disks are on B\.$/);
i = at(/^Move 4: disk 3 from A to C\. The 2 smaller disks can now go on top of it\.$/);
eq([pegs(frames[i]), goal(frames[i]), rows(frames[i])], ['A B21 C3', '2@C1 1@C2', ['hanoi(3) A→C ✓ 2 disks A→B ✓ disk 3 A→C ▶ 2 disks B→C *']], 'half way');
at(/^A new call: move 2 disks from B to C, on top of disk 3\. A is now the helper\.$/);
at(/^hanoi\(3\) is done: 3 \+ 1 \+ 3 = 7 moves\. All 3 disks are on C\.$/);
at(/^hanoi\(3\) returns 7: that is the answer\.$/);
i = at(/^3 disks from A to C in 7 moves, the fewest possible: 3 \+ 1 \+ 3\. One more disk takes 7 \+ 1 \+ 7 = 15\.$/);
eq([pegs(frames[i]), moves(frames[i]), roles(frames[i]), rows(frames[i]), strips(frames[i])[0]], ['A B C321', '1213121', '', ['hanoi(3) A→C ✓ 2 disks A→B ✓ disk 3 A→C ✓ 2 disks B→C = 7'], '3 A→C 7 moves taken'], 'done');

// Part of a tower, an even number: the disk under it is left alone.
i = at(/^Next: move 2 disks from C to B\.$/, i);
i = at(/^hanoi\(2\): move 2 disks from C to B\. A is the helper/, i);
eq([frames[i].dim, goal(frames[i]), frames[i].fewest], [[3], '2@B0 1@B1', 3], 'two of the three');
i = at(/^Move 1: disk 1 from C to A\. With an even number of disks, the first move is to the helper\.$/, i);

// One disk, and none.
i = at(/^1 disk from B to C in 1 move\. One more disk takes 1 \+ 1 \+ 1 = 3\.$/, i);
i = at(/^Next: move 0 disks from A to C\.$/, i);
i = at(/^No disks: nothing to move\. hanoi\(0\) returns 0\.$/, i);
i = at(/^No disks, so no moves\.$/, i);

// Against the rules, and from an empty peg.
i = at(/^Disk 2 is on top: move it from B to C\. But disk 1 there is smaller!$/, i);
i = at(/^Disk 2 is in the air\. Put it on C, onto disk 1, which is smaller\.$/, i);
eq([rules(frames[i]), frames[i].bad], ['✓✓✓', []], 'not yet');
i = at(/^Move 1: disk 2 from B to C\. Disk 1 under it is smaller: against the rules! The code does not check that\.$/, i);
eq([rules(frames[i]), frames[i].rules[1].text, frames[i].bad, pegs(frames[i])], ['✓✗✓', 'disk 2 is on disk 1', [2], 'A B C312'], 'red');
i = at(/^Done in 1 move, but against the rules: it put disk 2 on disk 1\.$/, i);
i = at(/^hanoi\(1\): move 1 disk from A to C\. But A has no disks!$/, i);
eq([frames[i].dim, frames[i].bad, rules(frames[i])], [[], [2], '–✗–'], 'it still lies there');
i = at(/^Take a disk from A: but it has none!$/, i);
eq(rows(frames[i]), ['hanoi(1) A→C ✗ a disk A→C *'], 'it fails');
at(/^hanoi\(1\) stopped with IndexError: there is no disk on A to take\.$/, i);
eq(strips(frames.at(-1)), ['3 A→C 7 moves taken', '2 C→B 3 moves taken', '1 B→C 1 move taken', '0 A→C 0 moves taken', '1 B→C 1 move bad', '1 A→C error bad'], 'the examples');
eq([frames.at(-1).banner, F.rows], [null, 4], 'caught: no banner; room for four calls');

/* ---------- broken code ---------- */

const fn = code.slice(0, code.indexOf('# Rules'));
const main = 'pegs = {"A": [3, 2, 1], "B": [], "C": []}\nhanoi(3, "A", "B", "C")\n';
const edit = (a, b) => { assert.ok(fn.includes(a), a); return fn.replace(a, b) + main; };
const FIRST = 'hanoi(n - 1, source, target, helper)';

let p = play(edit(FIRST, 'hanoi(n - 1, source, helper, target)'));
eq([p.bad(2), last(p).banner], ['disk 2 is on disk 1', 'hanoi() raised IndexError.'], 'the pegs not swapped');
p = play(edit(FIRST, 'hanoi(n, source, target, helper)'));
eq(p.bad(3), 'hanoi(3) calls hanoi(3)', 'not one less');
ok(/^The trace stopped after \d+ calls: the number of disks no longer gets smaller, so the calls never end\.$/.test(last(p).banner), 'says why');
p = play(fn.replace(/ {4}if n < 1:.*\n.*return 0\n/, '') + main);
eq(p.bad(3), 'hanoi(0) calls hanoi(-1)', 'no base case');
ok(/the code goes on after 0 disks, so the calls never end\.$/.test(last(p).banner) && /nothing to move, but the calls do not stop\.$/.test(p.caps.at(-1)), 'says why');
p = play(fn.replace(/ {4}disk = [^]*?print.*\n/, '    pegs[target].append(pegs[source].pop(0))\n') + main);
ok(p.bad(1) === 'disk 3 is not at the top' || p.bad(2), 'from the bottom');
p = play(fn.replace('    if n < 1:', '    if n == 3:\n        pegs[target] += pegs[source]\n        pegs[source] = []\n        return 1\n    if n < 1:') + main);
eq([p.bad(1), strips(last(p))], ['3 disks move at once', ['3 A→C 3 moves bad']], 'all at once');
p = play(fn + main.replace('3, 2, 1', '2, 1'));
eq([last(p).banner, p.says(/^hanoi\(3\): move 3 disks from A to C\. But A has only 2 disks!$/)], ['hanoi() raised IndexError.', true], 'too few disks');

/* ---------- other ways to write it ---------- */

// The parameters are the pegs. They are called like the parameters, so A, B and C.
const lists = `def hanoi(n, source, helper, target):
    if n > 0:
        hanoi(n - 1, source, target, helper)
        if source:
            target.append(source.pop())
        hanoi(n - 1, helper, source, target)

source = [4, 3, 2, 1]
target = []
helper = []
hanoi(len(source), source, helper, target)
`;
p = play(lists);
eq([scan(lists).kind, pegs(last(p)), strips(last(p)), moves(last(p))], ['lists', 'A B C4321', ['4 A→C 15 moves taken'], '121312141213121'], 'lists');
ok(p.says(/^First: .* A is source, B is helper, C is target\.$/) && p.says(/^4 disks from A to C in 15 moves/) && p.says(/^hanoi\(1\) is done\. Back to hanoi\(2\): disk 2 is free now\.$/), 'lists: captions');
ok(p.frames.every((f) => f.pegs.flatMap((x) => x.disks).length === 4), 'lists: no disk is ever lost, nor in the air');
p = play(lists.replace(/^source = [^]*/m, 'a, b, c = [2, 1], [], []\nhanoi(3, a, b, c)\nhanoi(2, c, a, b)\n'));
eq([pegs(last(p)), strips(last(p)).map((x) => x.slice(0, 5))], ['a b21 c', ['3 a→c', '2 c→b']], 'lists by other names keep them, and their places');
ok(p.says(/^a had only 2 disks, not 3\. Next: move 2 disks from c to b\.$/), 'fewer than asked for');

// No pegs at all: the moves are told.
const told = `def tower(n, src, dst, aux):
    if n == 1:
        print("Move disk 1 from", src, "to", dst)
        return
    tower(n - 1, src, aux, dst)
    print(f"Move disk {n} from {src} to {dst}")
    tower(n - 1, aux, dst, src)

tower(3, "A", "C", "B")
tower(2, "A", "C", "B")
`;
p = play(told);
eq([scan(told).kind, pegs(p.frames[0]), pegs(last(p)), strips(last(p))], ['model', 'A321 B C', 'A B C21', ['3 A→C 7 moves taken', '2 A→C 3 moves taken']], 'told');
const printed = p.t.output.trim().split('\n').map((x) => x.match(/disk (\d) from (\w) to (\w)/).slice(1).join(''));
eq(p.F.runs.flatMap((r) => r.moves.map((m) => `${m.disk}${m.from}${m.to}`)), printed, 'told: the moves are those printed');
p = play(told.replace('tower(n - 1, src, aux, dst)', 'tower(n - 1, src, dst, aux)'));
eq(p.bad(2), 'disk 2 is on disk 1', 'told: broken');

for (const [what, text, end] of [
  ['a list of pegs', `${fn}pegs = [[2, 1], [], []]\nhanoi(2, 0, 1, 2)\n`, '0 1 221'],
  ['pegs passed on', 'def h(n, pegs, a, b, c):\n    if n == 0:\n        return\n    h(n - 1, pegs, a, c, b)\n    pegs[c].append(pegs[a].pop())\n    h(n - 1, pegs, b, a, c)\nh(2, {"L": [2, 1], "M": [], "R": []}, "L", "M", "R")\n', 'L M R21'],
  ['the top at the front', `${fn.replace('.pop()', '.pop(0)').replace('.append(disk)', '.insert(0, disk)')}pegs = {"A": [1, 2], "B": [], "C": []}\nhanoi(2, "A", "B", "C")\n`, 'A B C21'],
  ['a class', 'class T:\n    def __init__(self):\n        self.pegs = {"A": [2, 1], "B": [], "C": []}\n    def go(self, n, a, b, c):\n        if n == 0:\n            return\n        self.go(n - 1, a, c, b)\n        self.pegs[c].append(self.pegs[a].pop())\n        self.go(n - 1, b, a, c)\nT().go(2, "A", "B", "C")\n', 'A B C21'],
  ['a list of moves', 'def hanoi(n, a, c, b, moves):\n    if n == 0:\n        return moves\n    hanoi(n - 1, a, b, c, moves)\n    moves.append((a, c))\n    hanoi(n - 1, b, c, a, moves)\n    return moves\nprint(hanoi(2, "A", "C", "B", []))\n', 'A B C21'],
]) {
  p = play(text);
  eq([pegs(last(p)), last(p).strip.cells[0].sub, rules(last(p))], [end, '3 moves', '✓✓✓'], what);
}

// Six disks: no cells, only the count.
p = play(`${fn}pegs = {"A": [6, 5, 4, 3, 2, 1], "B": [], "C": []}\nhanoi(6, "A", "B", "C")\n`);
ok(p.frames.every((f) => f.cells === null) && last(p).made === 63, 'six disks');

/* ---------- for the recursion tree ---------- */

for (const [what, text] of [
  ['thirteen disks', `${fn}pegs = {"A": list(range(13, 0, -1)), "B": [], "C": []}\nhanoi(1, "A", "B", "C")\n`],
  ['only counting', 'def hanoi(n):\n    return 0 if n == 0 else hanoi(n - 1) + 1 + hanoi(n - 1)\nprint(hanoi(3))\n'],
  ['a generator', 'def hanoi(n, a, b, c):\n    if n > 0:\n        yield from hanoi(n - 1, a, c, b)\n        yield a, c\n        yield from hanoi(n - 1, b, a, c)\nprint(list(hanoi(2, "A", "B", "C")))\n'],
]) eq(play(text).F, null, what);
for (const id of Object.keys(DSA_DEFAULT_CODE)) if (id !== 'recursion.tower-of-hanoi') eq(scan(DSA_DEFAULT_CODE[id]), null, `${id} is no Tower of Hanoi`);

console.log(`ok — ${checks} checks`);
