// AVL Tree sim (2026-11-30 design, Q11): runs runner.py on the default code
// with CPython, replays the trace through the pure facts module, and checks
// the moments the animation must show — every rotation case of the demo.
//   node tests/avl.sim.mjs          → assertions
//   node tests/avl.sim.mjs --dump   → one caption per step
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import { DSA_DEFAULT_CODE } from '../src/defaultCode.js';
import { analyse, frameAt, treeFound } from '../src/panels/trees/avlFacts.js';

const root = fileURLToPath(new URL('..', import.meta.url));
const py = `
import sys, json
g = {}
exec(open("runner.py", encoding="utf-8").read(), g)
sys.stdout.write(g["__viz_run"](sys.stdin.read()))
`;
const run = (code) => JSON.parse(execFileSync(process.env.PYTHON || 'python', ['-c', py], { cwd: root, input: code, maxBuffer: 1 << 28 }).toString());

const trace = run(DSA_DEFAULT_CODE['dsa.avl-tree']);
assert.equal(trace.error, null, 'default code runs without error');
const facts = analyse(trace.steps);
const frames = trace.steps.map((_, i) => frameAt(facts, i));
const strip = (s) => s.replace(/<[^>]+>/g, '').replace(/&gt;/g, '>').replace(/&lt;/g, '<').replace(/&amp;/g, '&');
const keyOf = (f, o) => { const n = f.tree && (f.tree.nodes.get(o) || f.tree.loose.get(o) || (f.extraNodes && f.extraNodes.get(o))); return n ? n.key : o; };

if (process.argv.includes('--dump')) {
  let last = '';
  frames.forEach((f, i) => {
    const c = strip(f.caption);
    const extra = ` [${f.op ? f.op.label + (f.op.live ? '' : ' (last)') : '-'}${f.rotBadge ? ' | ' + f.rotBadge : ''}${f.caseBadge ? ' | ' + f.caseBadge : ''}${f.freeze ? ' | FROZEN' : ''}${f.nullChip ? ` | None@${keyOf(f, f.nullChip.anchor)}.${f.nullChip.side}` : ''} | tags ${f.tags.map((t) => t.name + '@' + (t.target === 'ghost' ? 'ghost' : keyOf(f, t.target.slice(1)))).join(',')}${f.cuts && f.cuts.length ? ' | cut ' + f.cuts.map((x) => `${keyOf(f, x.from)}.${x.side}`).join(',') : ''}${f.extra && f.extra.size ? ' | ' + [...f.extra].map(([o, v]) => keyOf(f, o) + ':' + v.join('+')).join(',') : ''} | rot ${f.counters ? f.counters.rotations : '-'}]`;
    if (c + extra !== last) console.log(String(i).padStart(4), trace.steps[i].line, c + extra);
    last = c + extra;
  });
  process.exit(0);
}

const caps = frames.map((f) => strip(f.caption));
const has = (re, msg) => assert.ok(caps.some((c) => re.test(c)), msg);
const any = (fn, msg) => assert.ok(frames.some(fn), msg);
const badge = (re, msg) => assert.ok(frames.some((f) => f.rotBadge && re.test(f.rotBadge)), msg);
const groups = facts.groups.map((g) => `${g.case}:${g.rots.map((r) => `${r.dir}@${r.zKey}`).join(',')}`);
assert.ok(treeFound(facts), 'AVL tree detected');
assert.deepEqual(facts.tables.map((t) => t.name), ['avl'], 'one tree, by variable name');

// Every rotation case of the demo, in order (insert 10, 50, 25, 7; delete 50, 40, 5).
assert.deepEqual(groups, [
  'Left-Left:right@30', 'Right-Right:left@30', 'Right-Left:right@40,left@20', 'Left-Right:left@5,right@10',
  'Left-Left:right@30', 'Left-Left:right@25', 'Right-Left:right@25,left@7',
], 'rotation groups');

// Q7: heights and balance on the way up, even without a rotation.
has(/height\(30\) = 1 \+ max\(1, 0\) = 2 \(was 1\)/, 'height formula on the way up');
has(/balance\(30\) = h\(left\) 1 − h\(right\) 0 = \+1 → still balanced/, 'balanced check');
has(/get_height\(20\) → 1, read from 20\.height/, 'helper caption: stored height read');
has(/get_height\(None\) → 0 — an empty subtree has height 0/, 'helper caption: empty subtree');
// Q5: the imbalance, its arithmetic, the child check, roles and the badge.
has(/balance\(30\) = h\(left\) 2 − h\(right\) 0 = \+2 > 1 → left side too tall/, 'left side too tall');
has(/left child 20 leans left too → Left-Left: one right rotation at 30 · 30 \(unbalanced\) · 20 \(taller child\) · 10 \(grandchild\)/, 'Left-Left verdict with roles');
badge(/^Left-Left → rotate right at 30$/, 'Left-Left badge');
badge(/^Right-Right → rotate left at 30$/, 'Right-Right badge');
any((f) => f.extra && [...f.extra.values()].some((v) => v.includes('avl-tall')) && f.links.some((l) => l.mark === 'tall'), 'taller side shaded');
any((f) => f.extra && [...f.extra].some(([o, v]) => v.includes('avl-unbal') && keyOf(f, o) === 30), 'unbalanced ring');
// Q4: line by line, frozen, arrow, cut / new links, the transient cycle.
has(/rotate right at 30: 20 \(its left child\) moves up, 30 moves down to its right/, 'rotation intro');
has(/new_root = 20 — 30's left child, it will move up/, 'new_root bound');
has(/20\.right = 30 → 30 moves down under 20 · for a moment 30 and 20 point at each other/, 'cycle moment named');
has(/30\.left = None → 30 lets go of 20/, 'old link cut');
any((f) => f.freeze && f.rot && f.rot.dir === 'right' && f.cuts.length > 0, 'frozen rotation with a cut link');
any((f) => f.freeze && f.links.some((l) => l.mark === 'new'), 'new link drawn while frozen');
any((f) => f.freeze && f.extraNodes.size > 0, 'detached subtree still drawn while frozen');
has(/height\(30\) = 1 \+ max\(0, 0\) = 1 \(was 3\) — 30 is now lower, so fix it first/, 'lower node height first');
has(/height\(20\) = 1 \+ max\(1, 1\) = 2 .*— then 20, which now sits above it/, 'then the new top');
has(/rotate_right returns 20 → 20 is the new top of this subtree/, 'rotation returns the new top');
has(/returns 20 → root becomes 20 — the new top of this rotated subtree/, 'parent relinks the new top');
const relink = frames.findIndex((f, i) => i > 0 && frames[i - 1].freeze && !f.freeze);
assert.ok(relink > 0 && keyOf(frames[relink], frames[relink].tree.root) === 20, 'freeze ends when the root is relinked');
// Q13: empty middle.
any((f) => f.nullChip && f.nullChip.name === 'middle' && keyOf(f, f.nullChip.anchor) === 20 && f.nullChip.side === 'right', 'None chip at new_root.right');
any((f) => f.nullChip && keyOf(f, f.nullChip.anchor) === 30 && f.nullChip.side === 'left', 'None chip moves to current.left');
has(/middle = None — 20 has no right child, so nothing changes sides/, 'empty middle named');
// Q6: double rotations.
has(/balance\(40\) = h\(left\) 2 − h\(right\) 1 = \+1 → right child 40 leans the other way → Right-Left: straighten 40 first/, 'Right-Left verdict');
badge(/^Right-Left · step 1 of 2: rotate right at 40 \(straighten the right child\)$/, 'Right-Left step 1 badge');
badge(/^Right-Left · step 2 of 2: rotate left at 20$/, 'Right-Left step 2 badge');
has(/step 1 done — now it is a Right-Right shape → rotate left at 20/, 'between the two stages');
has(/middle = 25 — 30's left subtree, it will change sides/, 'a real middle');
has(/20\.right = 25 → middle 25 moves across from 30 to 20/, 'middle moves across');
any((f) => f.tags.some((t) => t.name === 'middle' && keyOf(f, t.target.slice(1)) === 25), 'middle tag on 25');
badge(/^Left-Right · step 1 of 2: rotate left at 5 \(straighten the left child\)$/, 'Left-Right step 1 badge');
has(/now it is a Left-Left shape → rotate right at 10/, 'Left-Right becomes Left-Left');
// Q14: stale stored heights.
any((f) => f.hb && [...f.hb.values()].some((x) => x.stale), 'stale height flagged');
// Q19: done captions.
has(/insert\(20, 'B'\) done — 2 keys, height 2 · no rotation needed/, 'no rotation summary');
has(/insert\(7, 'H'\) done — 8 keys, height 4 · Left-Right \(rotate left at 5, rotate right at 10\)/, 'Left-Right summary');
has(/delete\(5\) done — 3 keys, height 2 · Right-Left \(rotate right at 25, rotate left at 7\)/, 'delete double rotation summary');
// Q8: delete cases, then rebalance; the balance-0 case.
has(/found 50 → case 1 \(leaf\)/, 'delete case 1');
has(/found 20 → case 3 \(two children\)/, 'delete case 3');
has(/found 30 → case 2 \(one child\): return its only child 40/, 'delete case 2');
has(/back at 40 → rebalance 40 on the way up/, 'rebalance after delete');
has(/balance\(7\) = h\(left\) 1 − h\(right\) 1 = 0 → left child 7 has balance 0 → Left-Left: a single right rotation at 25 is enough/, 'balance-0 case');
badge(/^Left-Left → rotate right at 25 \(child balance 0\)$/, 'balance-0 badge');
// Other methods (BST visuals) and Q17.
has(/insert\(25, 'X'\) raised ValueError — 25 is already in the tree/, 'duplicate insert');
has(/search\(10\) → 'C'/, 'search hit');
has(/search\(45\) raised KeyError — 45 is not in the tree \(fell off at 50\.left\)/, 'search miss');
has(/delete\(99\) raised KeyError — 99 is not in the tree \(fell off at 25\.right\)/, 'delete miss');
has(/height\(\) → 4 — stored at the root, no walk needed/, 'height() reads the root');
has(/in_order\(\) → \[7, 10, 25\]/, 'final in-order');
// Q10: counters; Q16: helper pulses.
any((f) => f.op && /insert\(7, 'H'\)/.test(f.op.label) && f.counters.rotations === 2, 'rotations counter');
any((f) => [...f.flashes.keys()].some((k) => k.startsWith('bf:')), 'balance badge pulses');
// Q3: every drawn node carries both badges.
assert.ok(frames.every((f) => !f.tree || !f.hb || f.display.every((o) => f.hb.has(o) && f.bf.has(o))), 'every drawn node has h and bf');
console.log(`ok — ${trace.steps.length} steps, ${facts.rots.size} rotations in ${facts.groups.length} groups`);
