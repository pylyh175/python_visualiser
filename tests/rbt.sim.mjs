// Red-Black Tree sim (2026-11-30 design, Q14): runs runner.py on the
// default code with CPython, replays the trace through the pure facts
// module, and checks the moments the animation must show — every fix-up
// case of the demo.
//   node tests/rbt.sim.mjs          → assertions
//   node tests/rbt.sim.mjs --dump   → one caption per step
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import { DSA_DEFAULT_CODE } from '../src/defaultCode.js';
import { analyse, frameAt, treeFound } from '../src/panels/trees/rbFacts.js';

const root = fileURLToPath(new URL('..', import.meta.url));
const py = `
import sys, json
g = {}
exec(open("runner.py", encoding="utf-8").read(), g)
sys.stdout.write(g["__viz_run"](sys.stdin.read()))
`;
const run = (code) => JSON.parse(execFileSync(process.env.PYTHON || 'python', ['-c', py], { cwd: root, input: code, maxBuffer: 1 << 28 }).toString());

const trace = run(DSA_DEFAULT_CODE['dsa.red-black-tree']);
assert.equal(trace.error, null, 'default code runs without error');
const facts = analyse(trace.steps);
const frames = trace.steps.map((_, i) => frameAt(facts, i));
const strip = (s) => s.replace(/<[^>]+>/g, '').replace(/&gt;/g, '>').replace(/&lt;/g, '<').replace(/&amp;/g, '&');
const keyOf = (f, o) => { const n = f.tree && (f.tree.nodes.get(o) || f.tree.loose.get(o) || (f.extraNodes && f.extraNodes.get(o))); return n ? n.key : o; };
const chainText = (f) => (f.chain ? f.chain.map((e) => (e.current ? `[${e.text}]` : e.short)).join(' → ') : '');

if (process.argv.includes('--dump')) {
  let last = '';
  frames.forEach((f, i) => {
    const c = strip(f.caption);
    const rules = f.rules ? (f.rules.paused ? 'paused' : f.rules.items.map((x) => (x.ok ? '' : x.n)).join('')) : '';
    const extra = ` [${f.op ? f.op.label + (f.op.live ? '' : ' (last)') : '-'}${f.chain ? ' | ' + chainText(f) : ''}${f.subBadge ? ' | ' + f.subBadge : ''}${f.caseBadge ? ' | ' + f.caseBadge : ''}${f.freeze ? ' | FROZEN' : ''}${f.slot ? ` | slot ${f.slot.state} ${keyOf(f, f.slot.parent)}.${f.slot.side}` : ''} | tags ${f.tags.map((t) => t.name + '@' + (t.target === 'ghost' ? 'ghost' : keyOf(f, t.target.slice(1)))).join(',')} | rules ${rules || 'ok'}${f.parentLinks && f.parentLinks.length ? ' | up ' + f.parentLinks.map((x) => `${keyOf(f, x.from)}→${keyOf(f, x.to)}`).join(',') : ''}${f.counters && f.counters.extra ? ' | ' + f.counters.extra.map(([k, v]) => `${k} ${v}`).join(', ') : ''}]`;
    if (c + extra !== last) console.log(String(i).padStart(4), trace.steps[i].line, c + extra);
    last = c + extra;
  });
  process.exit(0);
}

const caps = frames.map((f) => strip(f.caption));
const has = (re, msg) => assert.ok(caps.some((c) => re.test(c)), msg);
const any = (fn, msg) => assert.ok(frames.some(fn), msg);
const chained = (re, msg) => assert.ok(frames.some((f) => f.chain && re.test(chainText(f))), msg);
const ruleBroken = (f, n) => f.rules && !f.rules.paused && f.rules.items.some((x) => x.n === n && !x.ok);
assert.ok(treeFound(facts), 'Red-Black tree detected');
assert.deepEqual(facts.tables.map((t) => t.name), ['rbt'], 'one tree, by variable name');

// Q19: every operation's summary, in order — this pins every case of the demo.
const done = [...new Set(caps.filter((c) => / done — \d+ keys?/.test(c)).map((c) => c.replace(/^.*?(rbt\.\w+\([^)]*\)) done/, '$1 done')))];
assert.deepEqual(done, [
  "rbt.insert(10, 'A') done — 1 key, black height 1 · the new root turns black",
  "rbt.insert(20, 'B') done — 2 keys, black height 1 · parent is black: nothing to fix",
  "rbt.insert(30, 'C') done — 3 keys, black height 1 · case 3 rotate left at 10",
  "rbt.insert(35, 'D') done — 4 keys, black height 2 · case 1 recolor at 20",
  "rbt.insert(95, 'E') done — 5 keys, black height 2 · case 3 rotate left at 30",
  "rbt.insert(40, 'F') done — 6 keys, black height 2 · case 1 recolor at 35",
  "rbt.insert(25, 'G') done — 7 keys, black height 2 · parent is black: nothing to fix",
  "rbt.insert(80, 'H') done — 8 keys, black height 2 · case 2 rotate left at 40, case 3 rotate right at 95",
  "rbt.insert(70, 'I') done — 9 keys, black height 2 · case 1 recolor at 80, case 3 rotate left at 20",
  "rbt.insert(45, 'J') done — 10 keys, black height 2 · case 2 rotate right at 70, case 3 rotate left at 40",
  "rbt.insert(65, 'K') done — 11 keys, black height 3 · case 1 recolor at 45, case 1 recolor at 35",
  "rbt.insert(50, 'L') done — 12 keys, black height 3 · case 3 rotate right at 70",
  "rbt.delete(95) done — 11 keys, black height 3 · case 1 rotate right at 80, case 4 rotate right at 80",
  "rbt.delete(45) done — 10 keys, black height 3 · successor 50 moved in; case 3 rotate right at 80, case 4 rotate left at 65",
  "rbt.delete(40) done — 9 keys, black height 3 · case 1 rotate left at 50, case 2 push up to 50",
  "rbt.delete(70) done — 8 keys, black height 3 · successor 80 moved in; case 3 rotate left at 50, case 4 rotate right at 80",
  "rbt.delete(30) done — 7 keys, black height 3 · red child 25 turned black",
  "rbt.delete(80) done — 6 keys, black height 2 · case 2 push up to 65, case 2 push up to 35",
  "rbt.delete(35) done — 5 keys, black height 2 · successor 50 moved in; a red node was removed: nothing to fix",
  "rbt.delete(25) done — 4 keys, black height 2 · case 2 push up to 20",
], 'one summary per insert / delete');

// Q6: the iterative walk.
has(/30 > 20 → go right \(it is None\)/, 'comparison while walking down');
has(/current is None → 30 goes under 20 as its right child/, 'empty spot found');
any((f) => f.slot && f.slot.state === 'new' && f.slot.oid, 'new node drawn in the slot');
has(/new node 35 created — red, so no black height changes/, 'new node is red');
has(/35\.parent = 30 \(the link back up\)/, 'parent link named');
any((f) => f.parentLinks && f.parentLinks.length > 0, 'parent link flashes');
has(/30\.right = 35 → linked/, 'linked in');
// Q4: rules strip.
any((f) => ruleBroken(f, '3') && [...(f.extra || new Map()).values()].some((v) => v.includes('rb-redred')), 'rule 3 broken with the red-red pair marked');
any((f) => ruleBroken(f, '2'), 'rule 2 broken while the new root is red');
any((f) => ruleBroken(f, '4') && f.slot && f.slot.state === 'short' && f.slot.sub === '−1 black', 'rule 4 broken: short side marked');
any((f) => f.rules && f.rules.paused && f.freeze, 'rules paused while frozen');
// Q7 / Q8: insert cases.
has(/uncle 10 is red → Case 1: parent 30 and uncle 10 turn black, grandparent 20 turns red/, 'case 1 explained');
any((f) => f.subBadge === 'recolor 2/3', 'recolor sub-badge');
has(/30: red → black/, 'recolor before → after');
has(/node = 20 → check again from the grandparent/, 'case 1 moves up');
has(/uncle is None \(counts as black\), and 30 → 20 → 10 is a line → Case 3: rotate left at 10/, 'case 3 line');
has(/is a triangle → Case 2: rotate left at 40 to make it a line/, 'case 2 triangle');
has(/swap the names: node = 40, parent = 80 → now a straight line: Case 3, rotate right at 95/, 'case 2 becomes case 3');
any((f) => [...(f.extra || new Map()).values()].some((v) => v.includes('rb-shape')) && (f.links || []).some((l) => l.mark === 'shape'), 'triangle / line highlighted');
chained(/^Case 2 → \[Case 3 · line → rotate right at 95\]$/, 'insert chain case 2 → 3');
chained(/^Case 1 → \[Case 3 · line → rotate left at 20\]$/, 'insert chain case 1 → 3');
chained(/^Case 1 → \[Case 1 · red uncle → recolor\]$/, 'insert chain case 1 twice');
any((f) => f.tags.some((t) => t.name === 'uncle') && f.tags.some((t) => t.name === 'grandparent'), 'family tags');
// Q4 (AVL) rotations, with parent links.
has(/rotate left at 10: 20 \(its right child\) moves up, 10 moves down to its left/, 'rotation intro');
has(/middle = 65 — 45's right subtree, it will change sides/, 'a real middle');
has(/65\.parent = 80 \(the link back up follows\)/, 'middle parent link fixed');
has(/rotate_left done → 20 is the new top of this subtree/, 'rotation done');
// Q9: delete cases and the double black.
has(/found 95: a leaf → just unlink it/, 'leaf found');
has(/95 was black and nothing red replaced it → double black at the empty spot under 80/, 'double black named');
any((f) => f.slot && f.slot.state === 'db' && f.slot.sub === '+1 black', 'double black on the ghost slot');
any((f) => [...(f.extra || new Map()).values()].some((v) => v.includes('rb-db')) && f.tags.some((t) => t.name === '+1 black'), 'double black on a node');
has(/sibling 45 is red → Case 1: make it black and parent 80 red, rotate right at 80/, 'delete case 1');
has(/sibling 50 is black and both its children are black → Case 2/, 'delete case 2');
has(/its near child 70 is red, its far child None black → Case 3: rotate right at 80/, 'delete case 3');
has(/its far child 50 is red → Case 4: rotate right at 80 and recolor/, 'delete case 4');
has(/the double black moves up to 50 — it is red, so it can absorb it/, 'stops at a red node');
has(/35 is the root → the extra black just leaves the tree \(every path lost one black\)/, 'climbs to the root');
has(/case 4 added the missing black → the loop ends/, 'case 4 ends the loop');
any((f) => f.tags.some((t) => t.name === 'near') && f.tags.some((t) => t.name === 'far'), 'near / far tags');
chained(/^Case 1 → \[Case 4 · far child red → rotate right at 80, done\]$/, 'delete chain 1 → 4');
chained(/^Case 3 → \[Case 4 · far child red → rotate left at 65, done\]$/, 'delete chain 3 → 4');
chained(/^Case 2 → \[Case 2 · black sibling, black children → push up\]$/, 'delete chain 2 → 2');
has(/copied 50 \(key and item\) into 45's node/, 'successor copy');
any((f) => (f.flights || []).some((x) => x.kind === 'copy' && x.text === '50'), 'successor key flies in');
has(/removed 50 was red → no black height changed: nothing to fix/, 'red removal');
has(/30 was black, but its child 25 is red → it turns black/, 'red child takes the black');
any((f) => f.caseBadge === 'two children → remove successor 50', 'removal badge');
// Other methods.
has(/insert\(40, 'X'\) raised ValueError — 40 is already in the tree/, 'duplicate insert');
has(/search\(65\) → 'K'/, 'search hit');
has(/search\(55\) raised KeyError — 55 is not in the tree \(fell off at 50\.right\)/, 'search miss');
has(/delete\(99\) raised KeyError — 99 is not in the tree \(fell off at 65\.right\)/, 'delete miss');
has(/is_red\(uncle 10\) → True — 10 is red/, 'is_red names the role');
has(/is_red\(None\) → False — an empty child counts as black/, 'None counts as black');
has(/black_height\(20\) = 0 \+ 1 \(20 is black\) = 1/, 'black_height formula');
any((f) => f.op && /black_height/.test(f.op.label) && f.hb.size > 0 && [...f.hb.values()].every((x) => /^bh=/.test(x.text)), 'bh badges fill in during black_height');
has(/in_order\(\) → \[10, 20, 50, 65\]/, 'final in-order');
// Q11 / Q15: counters and bh badges.
any((f) => f.counters && f.counters.extra && f.counters.extra.some(([k, v]) => k === 'recolors' && v === 4), 'recolors counter');
any((f) => f.hb && [...f.hb.values()].some((x) => /≠/.test(x.text)), 'unequal black heights shown on a badge');
assert.ok(frames.every((f) => !f.tree || !f.hb || f.op && /black_height/.test(f.op.label) || f.display.every((o) => f.hb.has(o))), 'every drawn node has a bh badge');
console.log(`ok — ${trace.steps.length} steps, ${facts.rots.size} rotations`);
