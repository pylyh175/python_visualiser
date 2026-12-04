// Ukkonen suffix tree sim (2026-12-01 design): runs runner.py on the default
// code with CPython, replays the trace through the pure facts module, and
// checks that every case the demo was chosen for reaches the screen.
//   node tests/suffixtree.sim.mjs          → assertions
//   node tests/suffixtree.sim.mjs --dump   → one caption per step
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import { DSA_DEFAULT_CODE } from '../src/defaultCode.js';
import { analyse, frameAt, treeFound } from '../src/panels/trees/suffixTreeFacts.js';

const root = fileURLToPath(new URL('..', import.meta.url));
const py = `
import sys, json
g = {}
exec(open("runner.py", encoding="utf-8").read(), g)
sys.stdout.write(g["__viz_run"](sys.stdin.read()))
`;
const run = (code) => JSON.parse(execFileSync(process.env.PYTHON || 'python', ['-c', py], { cwd: root, input: code, maxBuffer: 1 << 28 }).toString());

const trace = run(DSA_DEFAULT_CODE['dsa.suffix-tree-ukkonen']);
assert.equal(trace.error, null, 'default code runs without error');
assert.ok(!trace.stopped, 'the trace is complete');
const facts = analyse(trace.steps);
const frames = trace.steps.map((_, i) => frameAt(facts, i));
const strip = (s) => s.replace(/<[^>]+>/g, '').replace(/&gt;/g, '>').replace(/&lt;/g, '<').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'");

if (process.argv.includes('--dump')) {
  frames.forEach((f, i) => {
    const s = f.strip;
    const st = s ? `i=${s.i ?? '-'} j=${s.j ?? '-'} rem=${s.rem ? s.rem.join('..') : '-'} e=${s.e}` : '';
    const pt = f.point ? (f.point.node ? `@${f.S.path.get(f.point.node) ?? 'root'}` : `@${f.S.path.get(f.point.child)}+${f.point.offset}`) : '';
    const ticks = f.ticks.length ? ` ticks[${f.ticks.map((t) => t.j).join(',')}]` : '';
    const bad = f.rules && f.rules.items.filter((x) => !x.ok).map((x) => x.n).join(',');
    console.log(`${i} L${trace.steps[i].line} ${f.ready ? strip(f.caption) : f.message}  ‖ ${st} ${pt}${ticks}${bad ? ` RULE ${bad}` : ''}${f.S && f.S.detached.size ? ' DETACHED' : ''}`);
  });
  process.exit(0);
}

const caps = frames.map((f) => strip(f.caption));
const has = (re, msg) => assert.ok(caps.some((c) => re.test(c)), msg);
const any = (fn, msg) => assert.ok(frames.some(fn), msg);
const at = (re, from = 0) => caps.findIndex((c, k) => k >= from && re.test(c));
assert.ok(treeFound(facts), 'tree detected');
assert.deepEqual(facts.tables.map((t) => t.name), ['tree'], 'the tree, by variable name');

// Q6: one summary per phase, in order — pins every rule and showstopper of the demo.
const uniq = (list) => list.filter((c, k) => c !== list[k - 1]);
assert.deepEqual(uniq(caps.filter((c) => /^phase \d+ \('.'\) done: /.test(c))), [
  "phase 0 ('a') done: rule 2 for j = 0",
  "phase 1 ('b') done: rule 1 ×1 (via e) · rule 2 for j = 1",
  "phase 2 ('a') done: rule 1 ×2 (via e) · rule 3 at j = 2",
  "phase 3 ('c') done: rule 1 ×2 (via e) · rule 2 for j = 2, 3",
  "phase 4 ('a') done: rule 1 ×4 (via e) · rule 3 at j = 4",
  "phase 5 ('b') done: rule 1 ×4 (via e) · rule 3 at j = 4, 1 extension skipped",
  "phase 6 ('a') done: rule 1 ×4 (via e) · rule 3 at j = 4, 2 extensions skipped",
  "phase 7 ('d') done: rule 1 ×4 (via e) · rule 2 for j = 4, 5, 6, 7",
  "phase 8 ('a') done: rule 1 ×8 (via e) · rule 3 at j = 8",
  "phase 9 ('d') done: rule 1 ×8 (via e) · rule 3 at j = 8, 1 extension skipped",
  "phase 10 ('b') done: rule 1 ×8 (via e) · rule 2 for j = 8, 9 · rule 3 at j = 10",
  "phase 11 ('c') done: rule 1 ×10 (via e) · rule 2 for j = 10 · rule 3 at j = 11",
  "phase 12 ('a') done: rule 1 ×11 (via e) · rule 3 at j = 11, 1 extension skipped",
  "phase 13 ('b') done: rule 1 ×11 (via e) · rule 3 at j = 11, 2 extensions skipped",
  "phase 14 ('a') done: rule 1 ×11 (via e) · rule 3 at j = 11, 3 extensions skipped",
  "phase 15 ('d') done: rule 1 ×11 (via e) · rule 3 at j = 11, 4 extensions skipped",
  "phase 16 ('$') done: rule 1 ×11 (via e) · rule 2 for j = 11, 12, 13, 14, 15, 16",
], 'one summary per phase');
assert.deepEqual(uniq(caps.filter((c) => /^(SuffixTree\('abacabadadbcabad'\) built|tree\.search\()/.test(c))), [
  "SuffixTree('abacabadadbcabad') built in 17 phases: 29 explicit extensions instead of the naive 153 · 17 leaves, 9 internal nodes",
  "tree.search('aba') → [0, 4, 12]: \"aba\" starts at 3 positions — one per leaf below where it ends",
  "tree.search('cab') → [3, 11]: \"cab\" starts at 2 positions — one per leaf below where it ends",
  "tree.search('abd') → []: after \"ab\" the edge goes on with 'a', not 'd'",
  "tree.search('abab') → []: after \"aba\" no edge starts with 'b'",
], 'build and search summaries');

// The 24 cases the demo string was chosen for, each reaching a caption or the drawing.
has(/^phase 1: add 'b'\. rapid leaf extension: e = 1, so leaves 0\.\.0 each grow by 'b'/, 'rapid leaf extension');
has(/^case 1: hang leaf 0 from root under 'a'$/, 'rule 2: leaf from the root');
has(/^case 1: hang leaf 6 from "a" under 'd'$/, 'rule 2: leaf from an internal node');
has(/^case 2: the extension point is 1 character down the edge "abac" from root — split it there$/, 'rule 2: split a leaf edge');
has(/^case 2: .*edge "ba" from root — split it there\. This edge leads into the internal node "ba", so its whole subtree moves down with it$/, 'rule 2: split an edge into an internal node');
has(/^does root have an edge starting with 'a'\? → yes$/, 'rule 3 at the root');
has(/^does "a" have an edge starting with 'b'\? → yes$/, 'rule 3 at an internal node');
has(/^the character after the extension point is text\[\d+\] = '(.)'; the new character is '\1' → same$/, 'rule 3 partway down an edge');
has(/^showstopper: rule 3 at j = 4 means j = 5\.\.6 would be rule 3 too — skip 2 extensions and end phase 6$/, 'showstopper skips extensions');
has(/^showstopper: rule 3 at j = 10 means that was the last extension — end phase 10$/, 'showstopper after rule 2s in the same phase');
has(/^rule 3 changes nothing in the tree, but the waiting node "b" gets its suffix link now: root$/, 'rule 3 resolves a pending link');
has(/^suffix link "cabad" → "abad": "cabad" without its first character 'c' is "abad"$/, 'link to the node split in the next extension');
has(/^suffix link "bad" → "ad": /, 'link to an existing internal node');
has(/^suffix link "a" → root: "a" without its first character 'a' is "" — the root$/, 'link to the root');
has(/^follow the suffix link "a" → root: /, 'follow a link to the root');
has(/^follow the suffix link "aba" → "ba": it drops the path's first character, so the remainder "d" stays the same$/, 'follow a link node to node');
has(/^the root's link is itself, so drop the remainder's first character instead: rem_start 11 → 12$/, 'drop at the root');
has(/^2 ≤ 3: skip the whole edge without reading it → jump to "aba"$/, 'skip a 2-character edge');
const hop1 = at(/^1 ≤ 4: skip the whole edge without reading it → jump to "a"$/);
assert.ok(hop1 > 0 && at(/^2 ≤ 3: skip the whole edge/, hop1) > hop1 && at(/^break: stop 1 character down "dadbcabad\$"$/, hop1) > at(/^2 ≤ 3: skip the whole edge/, hop1), 'one skip-count: node, node, then partway down an edge');
const fl = at(/^follow the suffix link "ba" → "a"/);
assert.ok(fl > 0 && at(/^1 ≤ 1: skip the whole edge without reading it → jump to "ad"$/, fl) > fl, 'skip-count after following a link to an internal node');
has(/^remainder "caba" → "cabad": the next phase restarts at this same extension, one character further down$/, 'the remainder grows over phases');
has(/^split = Node\(3, 7\): a new internal node for the first 5 characters "cabad"$/, 'the $ phase splits an edge');
has(/^SuffixTree\('a\$b'\) raised ValueError: "\$" is reserved/, 'the $ check');

// The drawing (Q7–Q9, Q12, Q21).
any((f) => f.S && f.S.detached.size === 1 && f.tags.some((t) => t.text === 'detached'), 'a split edge detached for two lines');
any((f) => f.point && f.point.child && f.point.offset === 5, 'extension point 5 characters down an edge');
any((f) => f.ticks.length === 5, 'five implicit suffixes before $');
any((f) => f.links.some((l) => l.cls === 'hot'), 'a link lit when set or followed');
any((f) => f.links.some((l) => l.cls === 'next'), 'a link previewed before it is set');
any((f) => f.hi.some((h) => h.cls === 'grow'), 'leaves grow by rule 1');
any((f) => f.hi.some((h) => h.cls === 'rem') && f.hi.some((h) => h.cls === 'cmp'), 'remainder and compared character');
assert.ok(frames.every((f) => !f.rules || f.rules.items.every((x) => x.ok)), 'no rule breaks on the default code');
// Q6 / Q10: the grid and counters at the end of the build.
const done = frames[at(/^SuffixTree\('abacabadadbcabad'\) built/)];
const cells = [...done.grid.cells.values()];
assert.deepEqual([cells.filter((t) => t === 'r2').length, cells.filter((t) => t === 'r3').length, cells.filter((t) => t === 'skip').length], [17, 12, 14], 'grid: 17 rule 2, 12 rule 3, 14 skipped');
assert.equal(done.counters[0][1], '29 of 153 naive', 'explicit vs naive extensions');
// Q13 search: mismatch, missing edge, the pattern row.
any((f) => f.hi.some((h) => h.cls === 'bad') && f.pattern && f.pattern.text === 'abd' && f.pattern.failAt === 2, 'abd: mismatch on the edge');
any((f) => f.ghost && f.ghost.ch === 'b' && f.pattern && f.pattern.text === 'abab', 'abab: missing edge drawn as a ghost');
any((f) => f.collect && f.collect.sorted && f.collect.items.join() === '0,4,12', 'aba: sorted positions');
console.log(`ok — ${trace.steps.length} steps`);
