// Trie sim (2026-11-30 trie design): runs runner.py on the default code with
// CPython, replays the trace through the pure facts module, and checks the
// moments the animation must show.
//   node tests/trie.sim.mjs          → assertions
//   node tests/trie.sim.mjs --dump   → one caption per step
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import { DSA_DEFAULT_CODE } from '../src/defaultCode.js';
import { analyse, frameAt, trieFound } from '../src/panels/trees/trieFacts.js';

const root = fileURLToPath(new URL('..', import.meta.url));
const py = `
import sys, json
g = {}
exec(open("runner.py", encoding="utf-8").read(), g)
sys.stdout.write(g["__viz_run"](sys.stdin.read()))
`;
const run = (code) => JSON.parse(execFileSync(process.env.PYTHON || 'python', ['-c', py], { cwd: root, input: code, maxBuffer: 1 << 28 }).toString());

const trace = run(DSA_DEFAULT_CODE['dsa.trie']);
assert.equal(trace.error, null, 'default code runs without error');
assert.ok(!trace.stopped, 'the trace is complete');
const facts = analyse(trace.steps);
const frames = trace.steps.map((_, i) => frameAt(facts, i));
const strip = (s) => s.replace(/<[^>]+>/g, '').replace(/&gt;/g, '>').replace(/&lt;/g, '<').replace(/&amp;/g, '&');
const chainText = (f) => (f.chain ? f.chain.map((e) => (e.current ? `[${e.text}]` : e.short)).join(' → ') : '');
const wordText = (f) => (f.wordRow ? f.wordRow.letters.map((l) => (l.st === 'done' ? l.ch.toUpperCase() : l.st === 'cur' ? `[${l.ch}]` : l.st === 'bad' ? `!${l.ch}!` : l.ch)).join('') : '');

if (process.argv.includes('--dump')) {
  frames.forEach((f, i) => {
    const marks = [...f.marks].map(([o, m]) => `${f.labels.get(o) || (o.startsWith('ghost') ? 'G' : 'root')}:${m}`).join(' ');
    const slot = f.slotRow ? `slots(${f.slotRow.label}${f.slotRow.index !== undefined ? '@' + f.slotRow.index : ''})` : '';
    console.log(`${i} L${trace.steps[i].line} ${strip(f.caption)}  ‖ ${wordText(f)} ${slot} ${marks}${f.chain ? ' ‖ ' + chainText(f) : ''}${f.collect ? ' ‖ [' + f.collect.items.join(',') + ']' : ''}${f.freeze ? ' ‖ FREEZE' : ''}${f.rules && !f.rules.paused && f.rules.items.some((x) => !x.ok) ? ' ‖ RULE ' + f.rules.items.filter((x) => !x.ok).map((x) => x.n).join(',') : ''}`);
  });
  process.exit(0);
}

const caps = frames.map((f) => strip(f.caption));
const has = (re, msg) => assert.ok(caps.some((c) => re.test(c)), msg);
const any = (fn, msg) => assert.ok(frames.some(fn), msg);
const at = (re) => caps.findIndex((c) => re.test(c));
assert.ok(trieFound(facts), 'trie detected');
assert.deepEqual(facts.tables.map((t) => t.name), ['trie'], 'the trie, by variable name');

// Q10 / Q19: one summary per top-level call, in order — pins every case of the demo.
const done = [];
for (const c of caps) if (/^(trie\.\w+\(|len\(trie\))/.test(c) && (/ (done|raised) /.test(c) || / → /.test(c)) && !/→ word_count =/.test(c) && done[done.length - 1] !== c) done.push(c);
assert.deepEqual(done, [
  'trie.insert("car") done — no shared prefix, new c a r · mark r · words 1, nodes 3 · work 3 letters',
  'trie.insert("cat") done — reused c a, new t · mark t · words 2, nodes 4 · work 3 letters',
  'trie.insert("cart") done — reused c a r, new t · mark t · words 3, nodes 5 · work 4 letters',
  'trie.insert("care") done — reused c a r, new e · mark e · words 4, nodes 6 · work 4 letters',
  'trie.insert("dog") done — no shared prefix, new d o g · mark g · words 5, nodes 9 · work 3 letters',
  'trie.insert("do") done — reused d o, no new nodes · mark o · words 6, nodes 9 · work 2 letters',
  'trie.insert("cat") done — reused c a t, no new nodes · "cat" was already stored — nothing changes · words 6, nodes 9 · work 3 letters',
  'len(trie) → 6',
  'trie.words_with_prefix("") → [\'car\', \'care\', \'cart\', \'cat\', \'do\', \'dog\'] — 6 words below the root, in a → z order (slot order)',
  'trie.search("cat") → True — the path c a t ends at a word end',
  'trie.search("do") → True — the path d o ends at a word end',
  'trie.search("ca") → False — the path c a exists, but no word ends at its last \'a\': "ca" is only a prefix',
  'trie.search("cow") → False — c has no child \'o\': the path stops after "c"',
  'trie.search("carts") → False — t has no child \'s\': the path stops after "cart"',
  'trie.insert("boX") raised ValueError — \'X\' is not a lowercase letter a–z; nothing was changed',
  'trie.starts_with("ca") → True — the path c a exists; a word end is not needed',
  'trie.starts_with("dog") → True — the path d o g exists; a word end is not needed',
  'trie.starts_with("b") → False — root has no child \'b\'',
  'trie.words_with_prefix("car") → [\'car\', \'care\', \'cart\'] — 3 words below "car", in a → z order (slot order)',
  'trie.words_with_prefix("x") → [] — no path for "x", so no words',
  'trie.delete("ca") → False — "ca" is not stored: nothing changes',
  'trie.delete("car") → True — unmark r, no node removed, stop at r (still leads to care, cart) · words 5, nodes 9',
  'trie.delete("care") → True — unmark e, prune e, stop at r (still leads to cart) · words 4, nodes 8',
  'trie.delete("cart") → True — unmark t, prune t, r, stop at a (still leads to cat) · words 3, nodes 6',
  'trie.delete("dog") → True — unmark g, prune g, stop at o ("do" ends there) · words 2, nodes 5',
  'trie.delete("cat") → True — unmark t, prune t, a, c, up to the root · words 1, nodes 2',
  'len(trie) → 1',
  'trie.words_with_prefix("") → [\'do\'] — 1 word below the root, in a → z order (slot order)',
], 'one summary per top-level call');

// Q12 insert: the index, a new node, reuse, the follow, the mark, the count, a duplicate.
has(/^index = ord\('t'\) − ord\("a"\) = 116 − 97 = 19 → slot 19$/, 'index arithmetic');
has(/^is slot 2 \('c'\) of root empty\? yes → no path for "c" yet: make a node$/, 'empty slot → make');
has(/^is slot 0 \('a'\) of c empty\? no → 'a' is already there: reuse it \(shared prefix "ca"\)$/, 'taken slot → reuse');
has(/^children\[19\] = TrieNode\(\): the new node for 't' goes into slot 19 of r$/, 'slot assignment');
has(/^new node for 'c': 26 empty slots \(all None\), not a word end$/, 'node being built');
has(/^mark r as a word end: the path c a r now spells "car" ●$/, 'mark');
has(/^word_count 0 → 1$/, 'count');
has(/^is t already a word end\? yes → "cat" is already stored: nothing changes$/, 'duplicate');
any((f) => f.ghosts.some((g) => g.kind === 'new') && f.kids.size > 1, 'new node drawn under its parent while built');
any((f) => f.rules && !f.rules.paused && f.rules.items.find((x) => x.n === '2' && !x.ok) && /^word_count 0 → 1/.test(strip(f.caption)), 'rule 2 red between the mark and the count');
assert.ok(frames.every((f) => !f.op || !f.op.live || !/insert/.test(f.op.label) || !f.rules || f.rules.items.find((x) => x.n === '1').ok), 'an insert building its path never shows a dead branch');
// Q14 check_word.
has(/^is 'X' in a–z\? no → raise ValueError$/, 'bad letter');
any((f) => f.wordRow && f.wordRow.letters.map((l) => l.st).join(',') === 'done,done,bad', 'bad letter red in the word cursor');
// Q13 find / search / starts_with.
has(/^is slot 14 \('o'\) of c empty\? yes → no stored word starts with "co"$/, 'missing child');
has(/^the path ends at a; is it a word end\? no → False: "ca" is only a prefix of stored words$/, 'prefix only');
has(/^the path ends at t; is it a word end\? yes → True$/, 'word found');
any((f) => f.ghosts.some((g) => g.kind === 'missing') && f.labels.get(f.ghosts[0].id) === 's', 'ghost for the missing s of carts');
any((f) => f.wordRow && f.wordRow.label === 'find_node("cow")' && f.wordRow.letters.map((l) => l.st).join(',') === 'done,bad,', 'cow: c found, o missing, w never reached');
// Q5 slot strip.
any((f) => f.slotRow && f.slotRow.label === 'r' && f.slotRow.index === 19 && f.slotRow.cells.length === 26 && f.slotRow.cells[19].lit, 'slot 19 lit on r');
// Q15 autocomplete.
has(/^slot 4 \('e'\) holds e → go down: "car" \+ 'e' = "care"$/, 'go down while collecting');
has(/^slot 3 \('d'\) is empty → skip$/, 'skip an empty slot');
has(/^words\.append\("care"\) → \['car', 'care'\]$/, 'append');
has(/^at r \("car"\): is it a word end\? yes → add "car"$/, 'word end found while collecting');
any((f) => f.collect && f.collect.items.join() === 'car,care' && f.collect.fresh, 'a new chip');
any((f) => [...f.marks.values()].includes('dim') && [...f.marks.values()].includes('sub'), 'subtree lit, the rest dimmed');
assert.ok(frames.some((f) => f.chain && f.chain.some((e) => e.short === 'found car, care, cart')), 'found chain without repeats');
// Q16 / Q17 / Q18 delete.
has(/^delete\("ca"\): is it stored\? search first$/, 'delete searches first');
has(/^unmark r: is_end_of_word = False — "car" is no longer stored \(no node goes yet\)$/, 'unmark');
has(/^r has 2 children: e, t → True$/, 'has_children lists the slots');
has(/^return False: r still leads to care, cart → keep it — the pruning stops here$/, 'stop at a branch');
has(/^return True: e ends no word and has no children → its parent may prune it$/, 'not needed');
has(/^e returned True \(not needed\) → children\[4\] = None: prune e$/, 'prune');
has(/is o still needed\? it ends the word "do" → yes: return False$/, 'stop at a word end');
has(/^the root returns False — delete ignores it: the root itself is never removed$/, 'root never removed');
any((f) => f.freeze && f.marks.get(f.freeze.child) === 'gone' && f.rules.paused, 'pruned node held as a ghost, rules paused');
any((f) => f.rules && !f.rules.paused && f.rules.items.find((x) => x.n === '1' && !x.ok), 'rule 1 red between unmark and prune');
assert.ok(frames.every((f) => !f.rules || f.rules.paused || f.rules.items.find((x) => x.n === '3').ok), '26 slots everywhere');
const pr = at(/^trie\.delete\("cat"\) → True/);
assert.equal(frames[pr].chain.map((e) => e.short).join(' → '), 'walk c a t → down c a t → unmark t → prune t → prune a → prune c', 'delete chain');
console.log(`ok — ${trace.steps.length} steps`);
