// B-Tree sim (2026-11-30 design, Q14): runs runner.py on the default code
// with CPython, replays the trace through the pure facts module, and checks
// the moments the animation must show — every insert and delete case.
//   node tests/btree.sim.mjs          → assertions
//   node tests/btree.sim.mjs --dump   → one caption per step
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import { DSA_DEFAULT_CODE } from '../src/defaultCode.js';
import { analyse, frameAt, treeFound } from '../src/panels/trees/btreeFacts.js';

const root = fileURLToPath(new URL('..', import.meta.url));
const py = `
import sys, json
g = {}
exec(open("runner.py", encoding="utf-8").read(), g)
sys.stdout.write(g["__viz_run"](sys.stdin.read()))
`;
const run = (code) => JSON.parse(execFileSync(process.env.PYTHON || 'python', ['-c', py], { cwd: root, input: code, maxBuffer: 1 << 28 }).toString());

const trace = run(DSA_DEFAULT_CODE['dsa.b-tree']);
assert.equal(trace.error, null, 'default code runs without error');
const facts = analyse(trace.steps);
const frames = trace.steps.map((_, i) => frameAt(facts, i));
const strip = (s) => s.replace(/<[^>]+>/g, '').replace(/&gt;/g, '>').replace(/&lt;/g, '<').replace(/&amp;/g, '&');
const keysOf = (f, o) => { const n = f.nodes.get(o); return n ? `[${n.keys.join(',')}]` : o; };
const chainText = (f) => (f.chain ? f.chain.map((e) => (e.current ? `[${e.text}]` : e.short)).join(' → ') : '');

if (process.argv.includes('--dump')) {
  let last = '';
  frames.forEach((f, i) => {
    const c = strip(f.caption);
    const rules = f.rules ? (f.rules.paused ? 'paused' : f.rules.items.map((x) => (x.ok ? '' : x.n)).join('')) : '';
    const extra = ` [${f.op ? f.op.label + (f.op.live ? '' : ' (last)') : '-'}${f.chain ? ' | ' + chainText(f) : ''}${f.freeze ? ' | FROZEN' : ''}${f.scan ? ` | scan ${keysOf(f, f.scan.node)}@${f.scan.i}` : ''}${f.copies.size ? ' | copies ' + [...f.copies].join(',') : ''} | tags ${f.tags.map((t) => t.name + '@' + keysOf(f, t.target)).join(',')} | rules ${rules || 'ok'}${f.counters ? ' | ' + f.counters.extra.map(([k, v]) => `${k} ${v}`).join(', ') : ''}]`;
    if (c + extra !== last) console.log(String(i).padStart(4), trace.steps[i].line, c + extra);
    last = c + extra;
  });
  process.exit(0);
}

const caps = frames.map((f) => strip(f.caption));
const has = (re, msg) => assert.ok(caps.some((c) => re.test(c)), msg);
const any = (fn, msg) => assert.ok(frames.some(fn), msg);
const chained = (re, msg) => assert.ok(frames.some((f) => f.chain && re.test(chainText(f))), msg);
assert.ok(treeFound(facts), 'B-tree detected');
assert.deepEqual(facts.tables.map((t) => t.name), ['tree'], 'one tree, by variable name');

// Q15: the tracer records every node of the 3-level tree.
assert.ok(frames.some((f) => f.tree && f.display.length === 10), 'all 10 nodes of the full tree are drawn');

// Q11: every insert / delete summary, in order — this pins every case of the demo.
const done = [...new Set(caps.filter((c) => /^tree\.(insert|delete)\(\d+\) done — /.test(c)))];
assert.deepEqual(done, [
  'tree.insert(45) done — 1 key, height 1 · leaf [] takes 45',
  'tree.insert(50) done — 2 keys, height 1 · leaf [45] takes 50',
  'tree.insert(55) done — 3 keys, height 1 · leaf [45, 50] takes 55',
  'tree.insert(85) done — 4 keys, height 2 · root split [45, 50, 55], leaf [55] takes 85',
  'tree.insert(65) done — 5 keys, height 2 · leaf [55, 85] takes 65',
  'tree.insert(40) done — 6 keys, height 2 · leaf [45] takes 40',
  'tree.insert(70) done — 7 keys, height 2 · leaf split [55, 65, 85], leaf [85] takes 70',
  'tree.insert(20) done — 8 keys, height 2 · leaf [40, 45] takes 20',
  'tree.insert(90) done — 9 keys, height 2 · leaf [70, 85] takes 90',
  'tree.insert(95) done — 10 keys, height 2 · leaf split [70, 85, 90], leaf [90] takes 95',
  'tree.insert(15) done — 11 keys, height 3 · root split [50, 65, 85], leaf split [20, 40, 45], leaf [20] takes 15',
  'tree.insert(5) done — 12 keys, height 3 · leaf [15, 20] takes 5',
  'tree.insert(35) done — 13 keys, height 3 · leaf split [5, 15, 20], leaf [20] takes 35',
  'tree.insert(25) done — 14 keys, height 3 · inner split [15, 40, 50], leaf [20, 35] takes 25',
  'tree.delete(5) done — 13 keys, height 3 · case 3b merge right (inner), case 3a borrow right, case 1 removes 5',
  'tree.delete(45) done — 12 keys, height 3 · case 3a borrow left, case 1 removes 45',
  'tree.delete(40) done — 11 keys, height 3 · case 3b merge right, case 1 removes 40',
  'tree.delete(85) done — 10 keys, height 3 · case 3a borrow left (inner), case 2b successor replaces 85, case 1 removes 90',
  'tree.delete(65) done — 9 keys, height 3 · case 2a predecessor replaces 65, case 1 removes 55',
  'tree.delete(20) done — 8 keys, height 3 · case 3a borrow right (inner), case 2c merge around 20, case 1 removes 20',
  'tree.delete(95) done — 7 keys, height 2 · case 3b merge left (inner), case 3b merge left, case 1 removes 95, the root shrinks',
], 'one summary per insert / delete');

// Q5: the scan.
has(/85 > 50 → next/, 'scan steps right');
has(/key_index → i = 3 — 85 is bigger than every key in \[45, 50, 55\]/, 'scan result');
any((f) => f.scan && f.scan.i === 3, 'scan marker past the last key');
any((f) => [...f.edges.values()].includes('go'), 'the chosen link lights up');
// Q6 / Q7: list operations.
has(/root \[45, 50, 55\] is full \(2t − 1 = 3 keys\) → split it under a new root/, 'root split announced');
has(/split full \[45, 50, 55\]: middle 50 moves up/, 'split explained');
has(/middle = 50 — it will move up/, 'middle bound');
has(/55 goes into \[\] → \[55\] \(55 is still in its old node for now\)/, 'slice copy named');
any((f) => f.freeze && f.copies.size > 0, 'a faded copy while frozen');
any((f) => f.rules && f.rules.paused && f.freeze, 'rules paused while keys move');
has(/child 1 \[55, 65, 85\] is full → split it before going down/, 'full child split on the way down');
has(/merge \[15\] \+ 40 \+ \[50\] into one node/, 'merge explained');
has(/rotate through the parent: separator 15 drops into the child, the right sibling's smallest key 20 rises to replace it/, 'borrow right');
has(/separator 65 drops into the child, the left sibling's biggest key 35 rises to replace it, and its end subtree moves across/, 'inner borrow moves a subtree');
has(/\[20\] drops child \[50, 55\]; \[65, 85\] links child \[50, 55\]/, 'subtree moves across');
// Q9: thin child, cases.
has(/child 0 \[15\] has only 1 key \(t − 1\) → fix it before going down \(case 3\)/, 'thin child announced');
any((f) => [...f.flashes.keys()].some((k) => k.startsWith('min:')), 'min tag flashes');
has(/case 1: 5 is in leaf \[5, 15\] → remove it/, 'case 1');
has(/case 2: 85 is in inner node \[65, 85\]/, 'case 2');
has(/case 2a: left child \[50, 55\] has 2 ≥ t keys → replace 65 with its predecessor/, 'case 2a');
has(/case 2b: left child \[70\] has only 1, right child \[90, 95\] has 2 ≥ t → replace 85 with its successor/, 'case 2b');
has(/case 2c: both children have only t − 1 keys → merge them around 20/, 'case 2c');
has(/left sibling \[25, 35\] has 2 ≥ t keys → case 3a: borrow from the left/, 'case 3a left');
has(/right sibling \[20, 25, 35\] has 3 ≥ t keys → case 3a: borrow from the right/, 'case 3a right');
has(/case 3b: merge with the right sibling/, 'case 3b right');
has(/last child, and its left sibling \[35\] has only t − 1 keys → case 3b: merge with the left sibling/, 'case 3b left');
has(/root \[\] lost its last key → its only child becomes the root: the tree gets one level shorter/, 'root shrinks');
chained(/^Case 3b merge right → Case 3a borrow right → \[Case 1 · remove 5 from the leaf\]$/, 'delete chain');
chained(/^root split → leaf split → \[leaf \[20\] takes 15\]$/, 'insert chain');
// Q8: rules.
any((f) => f.rules && !f.rules.paused && f.rules.items.some((x) => x.n === '2' && !x.ok), 'rule 2 broken while the root is empty');
assert.ok(frames.every((f) => !f.rules || f.rules.paused || f.rules.items.find((x) => x.n === '4').ok), 'leaves always at one depth');
// Q12: other methods.
has(/insert\(55\) raised ValueError — 55 is already in the tree/, 'duplicate insert');
any((f) => [...f.keyMarks.values()].includes('dup'), 'duplicate key flagged');
has(/25 == keys\[1\] → found in \[20, 25, 35\]/, 'search hit');
any((f) => [...f.keyMarks.values()].includes('found'), 'found key marked');
has(/search\(60\) raised KeyError — 60 is not in the tree/, 'search miss');
has(/delete\(60\) raised KeyError — 60 is not in the tree/, 'delete miss');
has(/the smallest key there is 90/, 'get_min');
has(/the biggest key there is 55/, 'get_max');
has(/level 1: \[15, 25\]  \[50\]  \[70, 90\]/, 'print_tree highlights a level');
any((f) => f.levelHi.size === 3, 'level nodes highlighted');
any((f) => f.result && f.result.items.length === 14 && f.visits.size === 14, 'in-order numbers every key');
// Q10: counters.
any((f) => f.op && /delete\(95\)/.test(f.op.label) && f.counters.extra.some(([k, v]) => k === 'merges' && v === 2), 'merges counter');
any((f) => f.op && /insert\(15\)/.test(f.op.label) && f.counters.extra.some(([k, v]) => k === 'splits' && v === 2), 'splits counter');
console.log(`ok — ${trace.steps.length} steps`);
