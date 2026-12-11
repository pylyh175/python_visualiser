// Huffman sim (2026-12-11 Huffman design): runs runner.py on the default code with
// CPython, replays the trace through the pure facts module, and checks the moments the
// animation must show: the count, every merge with its reason, the codes, the encode and
// the decode, and the three error cases. Every frame is checked against the algorithm
// itself: the trees, the sums, the bits. Other ways to write Huffman coding (a heap, a
// sorted list, other names, no functions) must be read too; broken code must break the
// rule it breaks; other code is not Huffman.
//   node tests/huffman.sim.mjs          → assertions
//   node tests/huffman.sim.mjs --dump   → one caption per step
import assert from 'node:assert/strict';
import { DSA_DEFAULT_CODE } from '../src/defaultCode.js';
import { dsaEntryById } from '../src/config.js';
import * as facts from '../src/panels/compression/huffFacts.js';
import { play as playMode } from './recursionKit.mjs';

const ID = 'data-compression.huffman-coding';
const code = DSA_DEFAULT_CODE[ID].replace(/\r\n/g, '\n');

let checks = 0;
const ok = (cond, msg) => { assert.ok(cond, msg); checks++; };
const eq = (a, b, msg) => { assert.deepEqual(a, b, msg); checks++; };

/* ---------- what must hold on every frame of any run ---------- */

function checkFrames({ F, frames }, name) {
  frames.forEach((f, i) => {
    const at = `${name}, step ${i}`;
    if (f.tree) {
      const by = new Map(f.tree.nodes.map((n) => [n.id, n]));
      for (const n of f.tree.nodes) {
        assert.ok(n.x - n.w / 2 >= -0.01 && n.x + f.tree.dx + n.w / 2 <= F.fit.W + 0.01 && n.y + facts.NODE_H <= F.fit.H, `${at}: node ${n.f} is inside the fitted room`);
        for (const m of f.tree.nodes) if (m !== n && m.y === n.y) assert.ok(Math.abs(m.x - n.x) >= (m.w + n.w) / 2, `${at}: nodes ${n.f} and ${m.f} do not overlap`);
      }
      const kids = new Map();
      for (const e of f.tree.edges) {
        assert.ok(by.has(e.id) && by.has(e.up), `${at}: an edge joins two nodes`);
        assert.equal(by.get(e.id).y - by.get(e.up).y, facts.LEVEL, `${at}: a child is a level down`);
        kids.set(e.up, [...(kids.get(e.up) || []), e]);
      }
      for (const [up, es] of kids) {
        if (es.length < 2) continue;   // the program has only linked one child yet
        assert.equal(es.reduce((s, e) => s + by.get(e.id).f, 0), by.get(up).f, `${at}: a node is the sum of its children`);
        const [l, r] = ['0', '1'].map((b) => es.find((e) => e.bit === b));
        assert.ok(l && r && by.get(l.id).x < by.get(r.id).x, `${at}: 0 is on the left, 1 on the right`);
      }
    }
    if (f.table && f.table.total !== null) assert.equal(f.table.rows.reduce((s, r) => s + (r.bits || 0), 0), f.table.total, `${at}: the table adds up`);
    if (f.ledger) assert.equal(f.ledger.sums.length, f.merged, `${at}: a sum per merge`);
    if (f.d && f.tape) assert.equal(f.tape.cells.map((c) => c.bits).join('') + f.tape.rest, f.d.bits, `${at}: the bits read and the rest are all the bits`);
    if (f.e && f.tape) assert.ok(f.e.out.startsWith(f.tape.cells.map((c) => c.bits).join('')), `${at}: the codes shown are the bits written`);
    assert.ok(f.stages.filter((s) => s.state === 'now').length <= 1, `${at}: one stage at most is on`);
  });
  checks++;
}
const play = (src, name) => { const p = playMode(facts, src); if (p.F) checkFrames(p, name); return p; };

const P = play(code, 'default'), { t, F, frames, caps } = P;
eq(t.error, null, 'the default code runs cleanly');
if (process.argv.includes('--dump')) {
  caps.forEach((c, i) => { if (c !== caps[i - 1]) console.log(String(i).padStart(4), `L${t.steps[i].line}`, frames[i].phase, c); });
  process.exit(0);
}

const at = (re, from = 0) => { const i = caps.findIndex((c, k) => k >= from && re.test(c)); assert.ok(i >= 0, `caption ${re}`); checks++; return i; };
const rules = (f) => f.rules.map((r) => (r.ok === null ? '–' : r.ok ? '✓' : '✗')).join('');
const last = (p) => p.frames.at(-1);
const cells = (p) => p.F.items.map((x, k) => { const c = last(p).strip.cells[k]; return `${c.text} ${c.sub} ${c.state}`; });
const tagged = (f, tag) => f.tree.nodes.filter((n) => n.tags.includes(tag)).map((n) => (n.leaf ? n.sym : n.f));
const roots = (f) => { const kids = new Set(f.tree.edges.map((e) => e.id)); return f.tree.nodes.filter((n) => !kids.has(n.id)).sort((a, b) => a.x - b.x).map((n) => (n.leaf ? n.sym : n.f)); };
const codesOf = (run) => Object.fromEntries(run.codeOf);

/* ---------- the runs (Q4) ---------- */

eq([dsaEntryById('data-compression').status, dsaEntryById(ID).status], ['ready', 'ready'], 'the mode is in the menu (Q16)');
ok(frames.every((f) => !f.rules.some((r) => r.ok === false)), 'the default code breaks no rule');
eq(F.items.map((x) => (x.kind === 'text' ? x.text : `${x.kind} ${x.call.input}`)), ['geese need seeds', 'abcd', 'zzzz', 'lossless', '', 'encode lesson', 'decode 1101'], 'a cell per text, and per error case');
eq(cells(P).slice(0, 6), ['"geese need seeds" 36 bits taken', '"abcd" 8 bits taken', '"zzzz" 4 bits taken', '"lossless" 14 bits taken', '"" rejected bad', '"lesson" encode: rejected bad'], 'the strip');
eq(frames[0].strip.cells.map((c) => c.state), ['now', 'wait', 'wait', 'wait', 'wait', 'wait', 'wait'], 'the strip at the start');
eq(frames[0].stages.map((s) => [s.name, s.state]), ['count', 'build', 'codes', 'encode', 'decode'].map((s) => [s, 'todo']), 'five stages to jump to');
for (const f of [frames[0], frames.at(-1)]) for (const s of f.stages) ok(frames[s.step].phase === s.name, `the ${s.name} tab jumps to it`);
eq(caps[0], 'Huffman coding gives common letters short codes. The first text: "geese need seeds".', 'the first caption');
eq(F.runs.filter((r) => r.root).map((r) => [r.merges.map((m) => m.f), codesOf(r)]), [
  [[2, 4, 5, 9, 16], { e: '0', ' ': '100', d: '101', g: '1100', n: '1101', s: '111' }],
  [[2, 2, 4], { a: '00', b: '01', c: '10', d: '11' }],
  [[], { z: '0' }],
  [[2, 4, 8], { s: '0', l: '10', o: '110', e: '111' }],
], 'the merges and the codes');

/* ---------- count (Q9) ---------- */

let i = at(/^Letter 1 of 16 is 'g', for the first time\.$/);
eq([frames[i].table.rows.length, frames[i].tape.cells.findIndex((c) => c.state === 'cur')], [0, 0], 'a pointer on the letter');
i = at(/^The count of 'e' is now 2\. Letter 4 of 16 is 's', for the first time\.$/, i);
eq(frames[i].table.rows.map((r) => [r.c, r.n, r.tag]), [['g', 1, ''], ['e', 2, 'write']], 'the table grows, the count just made flashes');
ok(frames[i].tape.cells[5].top === '␣', 'a space is drawn');
i = at(/^Counted: 6 different letters in 16\./, i);
eq(frames[i].table.n, 16, 'all the letters are counted');

/* ---------- build (Q3, Q10) ---------- */

i = at(/^Merge 1 of 5, pick 1 of 2\. No inner node is waiting, so take the front leaf, 'g' × 1\.$/);
eq([roots(frames[i]), tagged(frames[i], 'front')], [['g', 'n', '␣', 'd', 's', 'e'], ['g']], 'the leaves wait, the smallest first');
i = at(/^Merge 1 of 5: 'g' × 1 goes left \(0\), 'n' × 1 goes right \(1\)\. Their parent is 1 \+ 1 = 2\.$/, i);
eq([tagged(frames[i], 'taken'), frames[i].tree.nodes.filter((n) => n.note).map((n) => n.note)], [['g', 'n'], ['left 0', 'right 1']], 'the two taken nodes');
i = at(/^New node 2 = 1 \+ 1\. 'g' and 'n' are now one level deeper: one more bit each time, 2 in all\.$/, i);
eq([roots(frames[i]), rules(frames[i])], [['␣', 'd', 's', 'e', 2], '✓–––'], 'they sink under the new node, which joins the second queue');
i = at(/^Merge 2 of 5, pick 1 of 2\. A tie, '␣' × 2 and the node 2: take the leaf\. Either gives the same total of bits\.$/, i);
eq([tagged(frames[i], 'front'), frames[i].tree.labels.map((l) => l.name)], [['␣', 2], ['leaves', 'inner_nodes']], 'both fronts are compared');
at(/^Merge 3 of 5, pick 1 of 2\. 2 is smaller than 3, so take the node 2, not 's' × 3\.$/, i);
at(/^Merge 5 of 5, pick 2 of 2\. 'e' × 7 is taken\. No leaf is left, so take the front inner node, 9\.$/, i);
i = at(/^One node is left: the root\. The sums, 2 \+ 4 \+ 5 \+ 9 \+ 16 = 36, are the bits the text will take\.$/, i);
eq([frames[i].ledger.sums, frames[i].ledger.all, roots(frames[i])], [[2, 4, 5, 9, 16], true, [16]], 'the sums of the merges');

/* ---------- codes (Q11) ---------- */

i = at(/^At the root, the code is empty\. Go left: add 0\.$/, i);
i = at(/^A leaf, '␣': the path from the root, 100, is its code\.$/, i);
eq([tagged(frames[i], 'cur'), tagged(frames[i], 'path'), frames[i].tree.nodes.find((n) => n.so).so], [['␣'], [16, 9, 4], '100'], 'the path and the code so far');
eq(frames[i].tree.edges.filter((e) => e.tags.includes('path')).length, 3, 'its three edges light up');
i = at(/^'␣' = 100: it appears 2 times and takes 3 bits each time, so 6 bits\.$/, i);
eq(frames[i].table.rows.find((r) => r.c === '␣'), { c: '␣', n: 2, code: '100', bits: 6, tag: 'write' }, 'the code drops into the table');
i = at(/^Every letter has its code\./, i);
eq([rules(frames[i]), frames[i].table.total, frames[i].bars.map((b) => [b.name, b.bits])], ['✓✓✓–', 36, [['Huffman', 36], ['fixed', 48], ['ASCII', 128]]], 'the table and the three sizes (Q6)');

/* ---------- encode and decode (Q12, Q13) ---------- */

i = at(/^Letter 1 of 16 is 'g': the table says 1100\.$/, i);
eq([frames[i].tape.cells[0].state, frames[i].table.rows[0].tag, tagged(frames[i], 'faint').includes('g')], ['cur', 'read', true], 'the letter, its row, its path');
i = at(/^'g' is written as 1100\. Letter 2 of 16 is 'e'\.$/, i);
eq(frames[i].tape.cells.slice(0, 2).map((c) => c.bits), ['1100', ''], 'its code is under it');
i = at(/^Encoded: 36 bits\. Next: decode the bits\.$/, i);
i = at(/^Bit 1 of 36 is 1, the start of a new code: go right\.$/, i);
eq([frames[i].tape.rest.length, frames[i].tape.next, tagged(frames[i], 'cur')], [36, true, [16]], 'the walk starts at the root');
i = at(/^Bit 4 of 36 is 0: go left\. This is a leaf, so the letter is 'g'\.$/, i);
eq([tagged(frames[i], 'found'), frames[i].tape.cells.map((c) => [c.top, c.bits, c.state])], [['g'], [['g', '1100', 'cur']]], 'four bits down to a leaf');
i = at(/^'g' is written\. Go back to the root: the next bit starts a new code\.$/, i);
i = at(/^Decoded: "geese need seeds", the same text\.$/, i);
eq(rules(frames[i]), '✓✓✓✓', 'all four rules hold');
i = at(/^36 bits, against 48 with a fixed 3 bits a letter: 25% shorter, since common letters have short codes\.$/, i);
eq(frames[i].tape.cells.map((c) => c.bits).join(''), '110000111010011010010110011100101111', 'the whole encoded text');

/* ---------- the other texts ---------- */

at(/^8 bits, against 8 with a fixed 2 bits a letter: no shorter, since no letter is much more common\.$/);
i = at(/^The text has only one letter, so there is nothing to merge: the leaf is the root\.$/);
at(/^The root is a leaf, so its path is empty\. The letter still needs a bit, or the decoder could not count it\.$/, i);
at(/^The tree is one leaf, so there are no edges to follow: each of the 4 bits is one 'z'\.$/, i);
at(/^14 bits, against 16 with a fixed 2 bits a letter: 13% shorter/, i);

/* ---------- the errors (Q14) ---------- */

i = at(/^The text has no letters, so there is nothing to build a tree from\. It raises ValueError\.$/);
eq([frames[i].tree, frames[i].empty], [null, 'no letters, so no tree'], 'an empty text has no tree');
i = at(/^Next: encode "lesson" with the codes of "lossless"\.$/, i);
i = at(/^'n' has no code: it was not in the text the tree was built from\. It raises ValueError\.$/, i);
eq([frames[i].table.rows.at(-1), frames[i].tape.cells.map((c) => c.state)], [{ c: 'n', n: null, code: null, bits: null, tag: 'ghost' }, ['done', 'done', 'done', 'done', 'done', 'bad']], 'a ghost row for the unknown letter');
i = at(/^Next: decode "1101" with the tree of "lossless"\.$/, i);
i = at(/^The bits ran out at an inner node: 1 is only the start of a code\. It raises ValueError\.$/, i);
eq([tagged(frames[i], 'bad'), frames[i].tape.cells.map((c) => [c.top, c.bits, c.state])], [[4], [['o', '110', 'done'], ['?', '1', 'bad']]], 'the walk is stuck at an inner node');

/* ---------- other ways to write it (Q7) ---------- */

// One heap of nodes that compare by frequency, no text: only letters and counts.
const heapq = `import heapq

class Node:
    def __init__(self, symbol=None, frequency=None):
        self.symbol = symbol
        self.frequency = frequency
        self.left = None
        self.right = None

    def __lt__(self, other):
        return self.frequency < other.frequency

def build_huffman_tree(chars, freq):
    priority_queue = [Node(char, f) for char, f in zip(chars, freq)]
    heapq.heapify(priority_queue)
    while len(priority_queue) > 1:
        left_child = heapq.heappop(priority_queue)
        right_child = heapq.heappop(priority_queue)
        merged_node = Node(frequency=left_child.frequency + right_child.frequency)
        merged_node.left = left_child
        merged_node.right = right_child
        heapq.heappush(priority_queue, merged_node)
    return priority_queue[0]

def generate_huffman_codes(node, code="", huffman_codes=None):
    if huffman_codes is None:
        huffman_codes = {}
    if node is not None:
        if node.symbol is not None:
            huffman_codes[node.symbol] = code
        generate_huffman_codes(node.left, code + "0", huffman_codes)
        generate_huffman_codes(node.right, code + "1", huffman_codes)
    return huffman_codes

codes = generate_huffman_codes(build_huffman_tree(['a', 'b', 'c', 'd', 'e', 'f'], [4, 7, 15, 17, 22, 42]))
`;
let p = play(heapq, 'heapq');
eq([p.t.error, rules(last(p)), last(p).stages.map((s) => s.name)], [null, '✓✓✓–', ['build', 'codes']], 'a heap: the stages it has, no text to decode');
eq(p.F.runs[0].merges.map((m) => m.f), [11, 26, 39, 65, 107], 'a heap: the merges');
ok(p.says(/^Merge 1 of 5, pick 1 of 2\. The smallest node left is 'a' × 4, so take it\.$/) && p.frames.some((f) => f.tree && f.tree.labels.some((l) => l.name === 'priority_queue')), 'a heap is one queue');
ok(last(p).tape === null && p.says(/The first text: a text of 107 letters\.$/), 'a heap: no text, so no row of letters');

// One global list, sorted at each merge; the count makes the leaves.
const sorted = (word) => `class Node:
    def __init__(self, char=None, freq=0):
        self.char = char
        self.freq = freq
        self.left = None
        self.right = None

nodes = []

def calculate_frequencies(word):
    frequencies = {}
    for char in word:
        if char not in frequencies:
            freq = word.count(char)
            frequencies[char] = freq
            nodes.append(Node(char, freq))

def build_huffman_tree():
    while len(nodes) > 1:
        nodes.sort(key=lambda x: x.freq)
        left = nodes.pop(0)
        right = nodes.pop(0)
        merged = Node(freq=left.freq + right.freq)
        merged.left = left
        merged.right = right
        nodes.append(merged)
    return nodes[0]

def generate_huffman_codes(node, current_code, codes):
    if node is None:
        return
    if node.char is not None:
        codes[node.char] = current_code
    generate_huffman_codes(node.left, current_code + '0', codes)
    generate_huffman_codes(node.right, current_code + '1', codes)

def huffman_encoding(word):
    global nodes
    nodes = []
    calculate_frequencies(word)
    root = build_huffman_tree()
    codes = {}
    generate_huffman_codes(root, '', codes)
    return codes

codes = huffman_encoding("${word}")
`;
p = play(sorted('lossless'), 'sorted list');
eq([p.t.error, rules(last(p)), last(p).stages.map((s) => s.name), p.F.items.map((x) => x.text)], [null, '✓✓✓–', ['count', 'build', 'codes'], ['lossless']], 'a sorted list');
ok(p.says(/^Merge 2 of 3\. Sort the nodes, the smallest first\.$/), 'a sort is a sort');
ok(p.frames.every((f, k) => p.t.steps[k].stack.at(-1)?.fn !== '<lambda>' || !tagged(f, 'taken').length), 'a list that is being sorted has lost no node');
// One letter: its code is empty, so nothing can be decoded.
p = play(sorted('zzzz'), 'one letter');
eq([rules(last(p)), p.bad(2), p.bad(3)], ['–✗✗–', 'z has an empty code', '0 bits, but 4 are needed'], 'one letter with an empty code');
p = play(sorted(''), 'no letters');
ok(p.t.error && p.F === null, 'no letters, no node: nothing to draw');

// (frequency, order, node) in the heap; other names; children by position.
const tuples = `import heapq
from collections import Counter

class Tree:
    def __init__(self, ch, n, l=None, r=None):
        self.ch, self.n, self.l, self.r = ch, n, l, r

def huffman(s):
    h = []
    for i, (ch, n) in enumerate(Counter(s).items()):
        heapq.heappush(h, (n, i, Tree(ch, n)))
    i = len(h)
    while len(h) > 1:
        a = heapq.heappop(h)[2]
        b = heapq.heappop(h)[2]
        heapq.heappush(h, (a.n + b.n, i, Tree(None, a.n + b.n, a, b)))
        i += 1
    return h[0][2]

def walk(t, path, table):
    if t.l is None:
        table[t.ch] = path or "0"
    else:
        walk(t.l, path + "0", table)
        walk(t.r, path + "1", table)

def encode(s, table):
    return "".join(table[c] for c in s)

def decode(bits, t):
    out, cur, i = [], t, 0
    while i < len(bits):
        cur = cur.l if bits[i] == "0" else cur.r
        if cur.l is None:
            out.append(cur.ch)
            cur = t
        i += 1
    return "".join(out)

s = "mississippi river"
t = huffman(s)
table = {}
walk(t, "", table)
bits = encode(s, table)
print(decode(bits, t) == s)
`;
p = play(tuples, 'tuples');
eq([p.t.error, rules(last(p)), last(p).stages.map((x) => x.name), p.F.items.length], [null, '✓✓✓✓', ['build', 'codes', 'encode', 'decode'], 1], 'a heap of tuples, short names');
eq(p.F.items[0].text, 'mississippi river', 'the text is the string whose letters are the leaves');
ok(p.says(/^Bit 1 of \d+ is [01], the start of a new code/) && p.says(/^Decoded: "mississippi river", the same text\.$/), 'a decode by index');

// No functions at all.
p = play(`class N:
    def __init__(self, w, c=None, left=None, right=None):
        self.w = w
        self.c = c
        self.left = left
        self.right = right

q = [N(1, "a"), N(1, "b"), N(3, "c")]
while len(q) > 1:
    q.sort(key=lambda x: x.w)
    x = q.pop(0)
    y = q.pop(0)
    q.append(N(x.w + y.w, None, x, y))
root = q[0]
print(root.w)
`, 'no functions');
eq([p.F.runs[0].merges.map((m) => m.f), codesOf(p.F.runs[0])], [[2, 5], { a: '00', b: '01', c: '1' }], 'code outside any function');

/* ---------- broken code (Q5) ---------- */

const change = (a, b) => { assert.ok(code.includes(a), `the default code has ${a}`); return code.replace(a, b); };
p = play(change('leaves[next_leaf].frequency <= inner_nodes', 'leaves[next_leaf].frequency >= inner_nodes'), 'largest front');
ok(/^merge \d took \d+ and \d+, but \d+ and \d+ were the smallest$/.test(p.bad(1)) && p.says(/But \d+ and \d+ were the two smallest\./), 'taking the larger front breaks rule 1');
p = play(change('code + "1"', 'code + "0"'), 'two lefts');
ok(/is the start of|has an empty code|has no code/.test(p.bad(2)), 'the same bit both ways breaks rule 2');
p = play(change('node = root\n    for bit', 'node = root\n    encoded_text = encoded_text[::-1]\n    for bit'), 'backwards');
ok(p.bad(4), 'decoding backwards breaks rule 4');
p = play(change('if bit == "0":', 'if bit == "1":'), 'wrong way');
ok((p.bad(4) || p.t.error) && p.says(/^Bit 1 of 36 is 1\. But the code went left: 0 is left and 1 is right\.$/), 'going the wrong way is said at once');

/* ---------- too long, and not Huffman (Q8) ---------- */

const one = (s) => code.replace('["geese need seeds", "abcd", "zzzz", "lossless"]', `[${JSON.stringify(s)}]`);
p = play(one('ab'.repeat(51)), 'too long');
ok(p.frames[p.F.first].tree === null && p.says(/^This text is not drawn: it has 102 letters, and at most 100 fit\.$/), 'a long text is not drawn');
p = play(one('abcdefghijklmnopqrstuvwxy'), '25 letters');
ok(p.says(/^This text is not drawn: it has 25 different letters, and at most 24 fit\.$/), 'nor one of too many letters');
p = play(one('abcdefghijklmnopqrstuvwx'), '24 letters');
ok(last(p).rules.slice(0, 3).every((r) => r.ok) && !p.says(/not drawn/), '24 letters are drawn');

for (const [id, src] of Object.entries(DSA_DEFAULT_CODE)) if (id !== ID) ok(facts.scan(src.replace(/\r\n/g, '\n')) === null, `${id} is not Huffman coding`);
eq(facts.scan('print(1)'), null, 'nor is a print');
ok(/^No Huffman tree found/.test(facts.NEEDS), 'the message for other code');

console.log(`ok — ${checks} checks, ${t.steps.length} steps, ${F.items.length} items`);
