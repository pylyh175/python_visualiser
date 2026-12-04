// Naive suffix tree sim (2026-12-01 naive design): runs runner.py on the
// default code with CPython, replays the trace through the pure facts module,
// and checks that every case the demo was chosen for reaches the screen.
//   node tests/naivesuffixtree.sim.mjs          → assertions
//   node tests/naivesuffixtree.sim.mjs --dump   → one caption per step
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import { DSA_DEFAULT_CODE } from '../src/defaultCode.js';
import { analyse, frameAt, treeFound } from '../src/panels/trees/naiveSuffixTreeFacts.js';

const root = fileURLToPath(new URL('..', import.meta.url));
const py = `
import sys, json
g = {}
exec(open("runner.py", encoding="utf-8").read(), g)
sys.stdout.write(g["__viz_run"](sys.stdin.read()))
`;
const run = (code) => JSON.parse(execFileSync(process.env.PYTHON || 'python', ['-c', py], { cwd: root, input: code, maxBuffer: 1 << 28 }).toString());

const trace = run(DSA_DEFAULT_CODE['dsa.suffix-tree']);
assert.equal(trace.error, null, 'default code runs without error');
assert.ok(!trace.stopped, 'the trace is complete');
const facts = analyse(trace.steps);
const frames = trace.steps.map((_, i) => frameAt(facts, i));
const strip = (s) => s.replace(/<[^>]+>/g, '').replace(/&gt;/g, '>').replace(/&lt;/g, '<').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'");

if (process.argv.includes('--dump')) {
  frames.forEach((f, i) => {
    const s = f.strip;
    const st = s ? `i=${s.i ?? '-'} rem=${s.rem ? s.rem.join('..') : '-'}` : '';
    const hi = f.hi ? f.hi.map((h) => `${h.cls}:${f.S.path.get(h.child)}[${h.from},${h.to})`).join(' ') : '';
    const bad = f.rules && f.rules.items.filter((x) => !x.ok).map((x) => x.n).join(',');
    const extra = f.S ? `${f.S.detached.size ? ' DET' : ''}${f.S.floating.size ? ' FLOAT' : ''}` : '';
    console.log(`${i} L${trace.steps[i].line} ${f.ready ? strip(f.caption) : f.message}  ‖ ${st} ${hi}${bad ? ` RULE ${bad}` : ''}${extra}${f.ghost ? ' GHOST' : ''}`);
  });
  process.exit(0);
}

const caps = frames.map((f) => strip(f.caption));
const has = (re, msg) => assert.ok(caps.some((c) => re.test(c)), msg);
const any = (fn, msg) => assert.ok(frames.some(fn), msg);
const at = (re, from = 0) => caps.findIndex((c, k) => k >= from && re.test(c));
assert.ok(treeFound(facts), 'tree detected');
assert.deepEqual(facts.tables.map((t) => t.name), ['tree'], 'the tree, by variable name');

// Q11: one summary per suffix, in order — the same story as the default code's comments.
const uniq = (list) => list.filter((c, k) => c !== list[k - 1]);
assert.deepEqual(uniq(caps.filter((c) => /^suffix \d+ inserted: /.test(c))), [
  'suffix 0 inserted: 0 characters matched, new leaf 0 from the root',
  'suffix 1 inserted: 0 characters matched, new leaf 1 from the root',
  'suffix 2 inserted: 1 character matched, split leaf 0\'s edge after "a" → node "a", leaf 2',
  'suffix 3 inserted: 0 characters matched, new leaf 3 from the root',
  'suffix 4 inserted: walked "a" to node "a", 3 characters matched, split leaf 0\'s edge after "ba" → node "aba", leaf 4',
  'suffix 5 inserted: 2 characters matched, split leaf 1\'s edge after "ba" → node "ba", leaf 5',
  'suffix 6 inserted: walked "a" to node "a", 1 character matched, new leaf 6 from node "a"',
  'suffix 7 inserted: 0 characters matched, new leaf 7 from the root',
  'suffix 8 inserted: walked "a" to node "a", 2 characters matched, split leaf 6\'s edge after "d" → node "ad", leaf 8',
  'suffix 9 inserted: 1 character matched, split leaf 7\'s edge after "d" → node "d", leaf 9',
  'suffix 10 inserted: 1 character matched, split the edge into node "ba" after "b" → node "b", leaf 10',
  'suffix 11 inserted: 5 characters matched, split leaf 3\'s edge after "cabad" → node "cabad", leaf 11',
  'suffix 12 inserted: walked "a", "ba" to node "aba", 4 characters matched, split leaf 4\'s edge after "d" → node "abad", leaf 12',
  'suffix 13 inserted: walked "b", "a" to node "ba", 3 characters matched, split leaf 5\'s edge after "d" → node "bad", leaf 13',
  'suffix 14 inserted: walked "a", "d" to node "ad", 2 characters matched, new leaf 14 from node "ad"',
  'suffix 15 inserted: walked "d" to node "d", 1 character matched, new leaf 15 from node "d"',
  'suffix 16 inserted: 0 characters matched, new leaf 16 from the root',
], 'one summary per suffix');
assert.deepEqual(uniq(caps.filter((c) => /^(NaiveSuffixTree\('abacabadadbcabad'\) built|tree\.search\()/.test(c))), [
  "NaiveSuffixTree('abacabadadbcabad') built: 17 suffixes, 35 characters compared (bound 153 = 17·18/2) · 17 leaves, 9 internal nodes · 127 characters stored",
  "tree.search('aba') → [0, 4, 12]: \"aba\" starts at 3 positions — one per leaf below where it ends",
  "tree.search('cab') → [3, 11]: \"cab\" starts at 2 positions — one per leaf below where it ends",
  "tree.search('abacabad') → [0]: \"abacabad\" starts at 1 position — one per leaf below where it ends",
  "tree.search('abd') → []: after \"ab\" the edge goes on with 'a', not 'd'",
  "tree.search('abab') → []: after \"aba\" no edge starts with 'b'",
  "tree.search('xyz') → []: no edge from the root starts with 'x'",
], 'build and search summaries');

// The insert cases the demo string was chosen for, each reaching a caption or the drawing.
has(/^new leaf: hang leaf 0 from root under 'a'$/, 'a new leaf from the root');
has(/^new leaf: hang leaf 6 from "a" under 'd'$/, 'a new leaf from an internal node');
has(/^new leaf: hang leaf 14 from "ad" under '\$'$/, 'a "$" leaf from an internal node');
has(/^curr = child: the whole edge "a" matched — go down to "a"/, 'an edge walked whole');
has(/^compare edge_label\[0\] = 'a' with suffix\[0\] = 'a' → same ✓ — always, the edge was picked by this character$/, 'the first compare on an edge');
has(/^compare edge_label\[2\] = 'c' with suffix\[3\] = 'd' → different ✗: the suffix leaves this edge here$/, 'a mismatch partway down an edge');
has(/^compare edge_label\[5\] = 'a' with suffix\[5\] = '\$' → different ✗/, 'the "$" ends a suffix inside an edge');
has(/^j == len\(edge_label\)\? 2 ≠ 16 → no: suffix and edge differ after "ba" — split the edge there$/, 'the split decision');
has(/^mid_node = Node\(label=edge_label\[:1\]\): a new internal node for the shared part "b"\. The edge leads into the internal node "ba", so its whole subtree moves down with it$/, 'a split of an edge into an internal node');
has(/^root's 'a' edge now leads to mid_node — the old child "abacabadadbcabad\$" is detached for a moment$/, 'the old child cut loose');
has(/^child\.label = edge_label\[1:\]: the old edge keeps only the part after the split — "ba" → "a"$/, 'the old edge shortened');
has(/^re-attach the old child under mid_node by its new first character 'a'$/, 'the old child re-attached');
has(/^new leaf: hang leaf 2 from the new node "a" under 'c'$/, 'the new leaf hung from the split node');
has(/^Node\(\.\.\.\): a new node — its edge label is a copy of the substring, 17 characters stored$/, 'labels are copies');
has(/^NaiveSuffixTree\('a\$b'\) raised ValueError: "\$" is reserved/, 'the $ check');

// The drawing (Q4–Q6, Q17).
any((f) => f.S && f.S.detached.size === 1 && f.tags.some((t) => t.text === 'detached'), 'a child detached for two lines');
any((f) => f.S && f.S.floating.size === 1 && [...f.S.floating].every((o) => f.marks.get(o) === 'new'), 'a node made but not attached yet');
any((f) => f.strip && f.strip.top && f.strip.i !== null && f.strip.rem, 'the suffix, its start, the matched part and the compared character');
any((f) => f.hi.some((h) => h.cls === 'match') && f.hi.some((h) => h.cls === 'cmp') && f.tags.some((t) => t.text === 'curr'), 'the walk: matched, compared, curr');
any((f) => f.hi.some((h) => h.cls === 'bad') && !f.pattern, 'a mismatch while inserting');
assert.ok(frames.every((f) => !f.rules || f.rules.items.every((x) => x.ok)), 'no invariant breaks on the default code');
// Q8, Q9: the work chart and counters at the end of the build.
const done = frames[at(/^NaiveSuffixTree\('abacabadadbcabad'\) built/)];
assert.deepEqual(done.work.items.map((x) => x.compared), [0, 0, 2, 0, 4, 3, 1, 0, 3, 2, 2, 6, 5, 4, 2, 1, 0], 'characters compared per suffix');
assert.equal(done.work.total, 35, 'total compared');
assert.equal(done.work.bound, 153, 'naive bound');
const counter = (f, k) => (f.counters.find(([n]) => n === k) || [])[1];
assert.equal(counter(done, 'characters stored'), 127, 'characters stored in labels');
assert.equal(counter(done, 'as index pairs'), '52 numbers', 'what index pairs would store');
assert.equal(counter(done, 'splits into a node'), 1, 'one split of an edge into a node');
// Q12 search: ends at a node, partway down an edge, on a leaf; a mismatch, a missing edge (internal, root).
has(/^curr = child: the pattern ended partway down "cabad", so every leaf below "cabad" matches$/, 'search ends partway down an edge');
has(/^collect leaf 0 itself/, 'search ends on a leaf edge');
any((f) => f.hi.some((h) => h.cls === 'bad') && f.pattern && f.pattern.text === 'abd' && f.pattern.failAt === 2, 'abd: mismatch on the edge');
any((f) => f.ghost && f.ghost.ch === 'b' && f.pattern && f.pattern.text === 'abab', 'abab: missing edge below a node');
any((f) => f.ghost && f.ghost.ch === 'x' && f.ghost.from === f.T.tree.root && f.pattern && f.pattern.text === 'xyz', 'xyz: missing edge at the root');
any((f) => f.collect && f.collect.sorted && f.collect.items.join() === '0,4,12', 'aba: sorted positions');
any((f) => f.collect && !f.collect.sorted && f.collect.items.join() === '0,4,12' && f.pattern && f.pattern.text === 'aba', 'aba: collected depth first');
console.log(`ok — ${trace.steps.length} steps`);
