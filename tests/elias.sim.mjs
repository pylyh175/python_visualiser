// Elias omega sim (2026-12-11 Elias omega design): runs runner.py on the default code with
// CPython, replays the trace through the pure facts module, and checks the moments the
// animation must show: each length measured, written in binary, flipped and put in front;
// each component read and flipped back; the three error cases. The codewords are checked
// against the lecture's slides. Other ways to write it must be read too; broken code must
// break the rule it breaks; the standard form and other code are not drawn.
//   node tests/elias.sim.mjs          → assertions
//   node tests/elias.sim.mjs --dump   → one caption per step
import assert from 'node:assert/strict';
import { DSA_DEFAULT_CODE } from '../src/defaultCode.js';
import { dsaEntryById } from '../src/config.js';
import * as facts from '../src/panels/compression/eliasFacts.js';
import { play as playMode } from './recursionKit.mjs';

const ID = 'data-compression.elias-omega';
const code = DSA_DEFAULT_CODE[ID].replace(/\r\n/g, '\n');

let checks = 0;
const ok = (cond, msg) => { assert.ok(cond, msg); checks++; };
const eq = (a, b, msg) => { assert.deepEqual(a, b, msg); checks++; };

/* ---------- what must hold on every frame of any run ---------- */

const bitsIn = (xs) => xs.map((x) => x.b).join('');

function checkFrames({ F, frames }, name) {
  if (F.standard) return;
  frames.forEach((f, i) => {
    const at = `${name}, step ${i}`, { cells, words, frame } = f.stream;
    for (const w of words) assert.ok(w.from < w.to && w.to <= cells.length, `${at}: the codeword of ${w.n} is in the stream`);
    if (frame) assert.ok(frame.from < frame.to && frame.to <= cells.length, `${at}: the frame is in the stream`);
    assert.ok(f.chain.length <= F.fit.rows, `${at}: ${f.chain.length} rows fit`);
    for (const r of f.chain) assert.ok(r.name && r.bits.every((b) => /^(L|N|cur|bad|miss)$/.test(b.look)), `${at}: row ${JSON.stringify(r)}`);
    assert.equal(f.table.own, f.table.rows.reduce((n, r) => n + (r.bits || 0), 0), `${at}: the table adds up`);
    for (const r of f.table.rows) if (r.bits !== null && r.parts.length) assert.equal(r.parts.map((p) => p.bits).join('').length, r.bits, `${at}: the codeword of ${r.n} is whole`);
    if (f.kind === 'decode' && f.d) {
      assert.equal(bitsIn(cells).slice(0, f.size), F.items.filter((c) => c.start <= i).at(-1).bits, `${at}: the stream is what is decoded`);
      assert.ok(f.read <= f.size, `${at}: no more bits are read than there are`);
    }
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

const at = (re, from = 0) => { const i = caps.findIndex((c, k) => k >= from && re.test(c)); assert.ok(i >= 0, `caption ${re} from step ${from}`); checks++; return i; };
const rules = (f) => f.rules.map((r) => (r.ok === null ? '–' : r.ok ? '✓' : '✗')).join('');
const last = (p) => p.frames.at(-1);
const cells = (p) => last(p).strip.cells.map((c) => `${c.text} ${c.sub} ${c.state}`);
const row = (r) => `${r.name}${r.sum ? ` ${r.sum}` : ''} [${r.bits.map((b) => b.b || '_').join('')}]${r.note ? ` ${r.note}` : ''}`;
const rows = (f) => f.chain.map(row);
const looks = (r) => r.bits.map((b) => b.look).join(' ');
const word = (f) => f.word.map((p) => p.bits).join(' ');
const words = (f) => f.stream.words.map((w) => w.n);
const table = (f) => f.table.rows.map((r) => [r.n, r.parts.map((p) => p.value).join(' '), r.parts.map((p) => p.bits).join(' '), r.bits]);

/* ---------- the calls (Q4) ---------- */

eq([dsaEntryById('data-compression').status, dsaEntryById(ID).status], ['ready', 'ready'], 'the mode is in the menu');
ok(frames.every((f) => !f.rules.some((r) => r.ok === false)), 'the default code breaks no rule');
eq(cells(P), ['1 1 bit taken', '3 3 bits taken', '15 7 bits taken', '16 11 bits taken', '561 17 bits taken', '39 bits 5 numbers taken', '0 no codeword bad', '"100111" cut off bad', '"0121" not bits bad'], 'the strip');
eq(frames[0].strip.cells.map((c) => c.state), ['now', ...Array(8).fill('wait')], 'the strip at the start');
for (const [k, c] of frames[0].strip.cells.entries()) ok(frames[c.step].strip.cells[k].state === 'now', `cell ${k} jumps to its call`);
eq(caps[0], 'Elias omega gives every number from 1 on a codeword of its own, short for small numbers. First: encode 1.', 'the first caption');

/* ---------- encode (Q1) ---------- */

let i = at(/^1 in binary is 1\. No 0s are in front, so N always starts with 1\.$/);
at(/^1 is only one bit long, so it needs no length in front: it is the whole codeword\.$/, i);
i = at(/^561 in binary is 1000110001\./, i);
eq([rows(frames[i]), word(frames[i]), words(frames[i])], [['N 561 [1000110001] 10 bits'], '', [1, 3, 15, 16]], 'N, with the codewords so far in the stream');
i = at(/^N is 10 bits long\. The decoder must know that before it gets there, so put the length in front\.$/, i);
eq(word(frames[i]), '1000110001', 'the codeword starts as N');
i = at(/^L1 is the length of N, minus 1: 10 − 1 = 9\.$/, i);
eq(rows(frames[i])[1], 'L1 10 − 1 = 9 []', 'the length is measured');
i = at(/^9 in binary is 1001\. It starts with 1, so it looks like N\.$/, i);
eq([rows(frames[i])[1], looks(frames[i].chain[1])], ['L1 10 − 1 = 9 [1001]', 'cur L L L'], 'in binary; its first bit stands out');
i = at(/^Flip its first bit to 0: 0001\. Now the decoder can tell that it is a length, not N\.$/, i);
eq([rows(frames[i])[1], frames[i].chain[1].flips, frames[i + 1].chain[1].flips], ['L1 10 − 1 = 9 [0001] 4 bits', true, false], 'the bit flips, once');
i = at(/^0001 goes in front: the codeword so far is 0001 1000110001\.$/, i);
eq([word(frames[i]), frames[i].word.map((p) => p.isNew), looks(frames[i].chain[1])], ['0001 1000110001', [true, false], 'L L L L'], 'it joins the codeword');
at(/^Flip its first bit to 0: 01\. .* \(The number 3 was 11\.\)$/, i);
i = at(/^L3 is only one bit long, so stop: the decoder always starts by reading one bit\.$/, i);
eq(rows(frames[i]), ['N 561 [1000110001] 10 bits', 'L1 10 − 1 = 9 [0001] 4 bits', 'L2 4 − 1 = 3 [01] 2 bits', 'L3 2 − 1 = 1 [0] 1 bit: stop'], 'the four components');
i = at(/^The codeword of 561 is 0 01 0001 1000110001: 17 bits\.$/, i);
eq([frames[i].word.map((p) => p.name), words(frames[i]), bitsIn(frames[i].stream.cells)], [['L3', 'L2', 'L1', 'N'], [1, 3, 15, 16, 561], '101100111110000001000000100011000110001'], 'the codeword, and the stream');
at(/^16 takes 11 bits: 4 more than 15, since one more length is needed\.$/);
eq(table(frames[i]), [[1, '1', '1', 1], [3, '1 3', '0 11', 3], [15, '1 3 15', '0 01 1111', 7], [16, '1 2 4 16', '0 00 000 10000', 11], [561, '1 3 9 561', '0 01 0001 1000110001', 17]], 'the table (Q3)');
eq([frames[i].sizes, frames[i].len], [[{ name: 'Elias omega', bits: 39 }, { name: 'fixed length', bits: 50 }], 10], 'the two sizes');

/* ---------- decode (Q2, Q9, Q10) ---------- */

const stepOf = (k) => frames[0].strip.cells[k].step;
i = stepOf(5);
eq([caps[i], words(frames[i]), new Set(frames[i].stream.cells.map((c) => c.look)).size, frames[i].stream.cells[0].look], ['Decode 39 bits. The decoder gets only the bits: it must find where each codeword ends by itself.', [], 1, 'rest'], 'the blocks merge into bare bits');
i = at(/^The first component is always one bit long, so read 1 bit\.$/, i);
eq(frames[i].stream.frame, { from: 0, to: 1, tag: 'read 1 bit', bad: false }, 'the frame on the first bit');
i = at(/^1 number decoded: 1\.$/, i);
eq([words(frames[i]), frames[i].stream.cells[0].look], [[1], 'cur'], 'a codeword gets its border once it is decoded');
i = at(/^000 starts with 0, so it is a length\.$/, i);
eq([rows(frames[i]), looks(frames[i].chain[2])], [['read 1 bit [0] flip → 1 = 1, so read 1 + 1 = 2 bits', 'read 2 bits [00] flip → 10 = 2, so read 2 + 1 = 3 bits', 'read 3 bits [000] starts with 0: a length'], 'cur cur cur'], 'the rows of 16 so far');
i = at(/^Flip its first bit back to 1: 100 is 4\.$/, i);
eq(rows(frames[i])[2], 'read 3 bits [000] flip → 100 = 4', 'flipped back');
eq(frames[i].stream.frame.from, 14, 'the frame stays on it');
i = at(/^Flip its first bit back to 1: 100 is 4\. Add the 1 that was taken off: the next component is 5 bits long\.$/, i);
eq([frames[i].stream.frame, rows(frames[i])[3]], [{ from: 17, to: 22, tag: 'read 5 bits', bad: false }, 'read 5 bits []'], 'the frame moves on and grows');
at(/^So read the next 5 bits\.$/, i);
i = at(/^10000 starts with 1, so it is N = 16\. The codeword ends here\.$/, i);
eq([rows(frames[i])[3], frames[i].table.rows.map((r) => r.tag)], ['read 5 bits [10000] starts with 1: N = 16', ['', '', '', 'now', '']], 'N, and its row in the table');
i = at(/^4 numbers decoded: 1, 3, 15, 16\.$/, i);
i = at(/^A new codeword starts here\. Its first component is always one bit long, so read 1 bit\.$/, i);
eq([rows(frames[i]), frames[i].stream.frame.from, rules(frames[i])], [['read 1 bit []'], 22, '✓✓✓–'], 'the next codeword');
i = at(/^Decoded: 1, 3, 15, 16 and 561, the same numbers that were encoded\.$/, i);
eq([rules(frames[i]), words(frames[i]), frames[i].stream.frame], ['✓✓✓✓', [1, 3, 15, 16, 561], null], 'all five are back');
at(/^5 numbers in 39 bits, against 50 with a fixed 10 bits each\. But a fixed length must be agreed on first; this works for any number\.$/, i);

/* ---------- the errors (Q12) ---------- */

i = at(/^0 has no codeword: N must start with 1, and 0 has no 1\. To encode numbers from 0 on, encode n \+ 1\. It raises ValueError\.$/);
eq([rows(frames[i]), frames[i].chain[0].bad, words(frames[i])], [['N 0 [] no codeword'], true, []], 'zero');
i = at(/^The next component should be 4 bits long, but only 2 are left: the codeword is cut off\.$/, i);
eq([frames[i].stream.frame, frames[i].stream.cells.slice(-2).map((c) => c.look), rows(frames[i]).at(-1), words(frames[i])], [{ from: 4, to: 8, tag: 'read 4 bits', bad: true }, ['miss', 'miss'], 'read 4 bits [11__] only 2 left', [1]], 'the frame sticks out past the end');
at(/^The next component should .* cut off\. It raises ValueError\.$/, i);
at(/^"100111" is rejected: it ends in the middle of a codeword\.$/, i);
i = at(/^2 is not a bit, so nothing is decoded\.$/, i);
eq([frames[i].stream.cells.map((c) => c.look), frames[i].chain], [['rest', 'rest', 'bad', 'rest'], []], 'the 2 is red');
at(/^"0121" is rejected: 2 is not a bit\.$/, i);

/* ---------- the lecture (slides 27, 28) ---------- */

const numbers = (list, src = code) => { assert.ok(src.includes('[1, 3, 15, 16, 561]')); return src.replace('[1, 3, 15, 16, 561]', list); };
const SLIDES = { 1: '1', 2: '0 10', 3: '0 11', 4: '0 00 100', 5: '0 00 101', 7: '0 00 111', 8: '0 01 1000', 9: '0 01 1001', 15: '0 01 1111', 16: '0 00 000 10000', 561: '0 01 0001 1000110001' };
let p = play(numbers(`[${Object.keys(SLIDES)}]`), 'slides');
eq(Object.fromEntries(table(last(p)).map(([n, , bits]) => [n, bits])), SLIDES, 'the codewords of the slides');
eq(facts.parse('0010001').numbers.length, 0, 'a codeword that is cut off has no number');
eq([facts.parse('1010011').numbers, facts.parse('12').bad], [[1, 2, 3], 1], 'a stream');

/* ---------- other ways to write it (Q6) ---------- */

// Recursion both ways; a decode that gives a number and the rest of the bits.
p = play(`
def lengths(k):
    if k == 1:
        return ""
    size = k - 1
    part = "0" + bin(size)[3:]
    return lengths(len(part)) + part

def enc(x):
    b = bin(x)[2:]
    return lengths(len(b)) + b

def dec(s, want=1):
    head, rest = s[:want], s[want:]
    if head[0] == "1":
        return int(head, 2), rest
    return dec(rest, int("1" + head[1:], 2) + 1)

stream = enc(9) + enc(1) + enc(100)
while stream:
    x, stream = dec(stream)
    print(x)
`, 'recursion');
eq([p.t.error, rules(last(p)), cells(p)], [null, '✓✓✓✓', ['9 7 bits taken', '1 1 bit taken', '100 13 bits taken', '21 bits is 9 taken', '14 bits is 1 taken', '13 bits is 100 taken']], 'recursion');
ok(p.says(/^L1 is the length of N, minus 1: 7 − 1 = 6\.$/) && p.says(/^Decoded: 9\. The 14 bits after its codeword are not read\.$/) && p.says(/^1100100 starts with 1, so it is N = 100\./), 'recursion: its steps');
ok(p.frames.every((f) => f.phase !== 'done' || f.kind !== 'decode' || f.read < f.size || f.size === 13), 'what was not read is not coloured');

// The components in a list, put in front, or turned around at the end.
p = play(`
def omega(number):
    parts = [format(number, "b")]
    while len(parts[0]) > 1:
        size = len(parts[0]) - 1
        parts.insert(0, "0" + format(size, "b")[1:])
    return "".join(parts)

def undo(code):
    n, i = 1, 0
    while True:
        group = code[i:i+n]
        i += n
        if group[0] == "1":
            return int(group, 2)
        n = int("1" + group[1:], 2) + 1

for v in [1, 2, 8, 200]:
    c = omega(v)
    print(v, c, undo(c) == v)
`, 'a list');
eq([rules(last(p)), cells(p).slice(-2)], ['✓✓✓✓', ['200 14 bits taken', '14 bits is 200 taken']], 'a list of components');
ok(p.says(/^011 goes in front: the codeword so far is 011 11001000\.$/) && p.says(/^Decoded: 200, the number that was encoded\.$/), 'a list: its steps');
p = play(`
def omega(number):
    parts = []
    cur = f"{number:b}"
    parts.append(cur)
    while len(cur) > 1:
        cur = f"{len(cur) - 1:b}"
        cur = cur.replace("1", "0", 1)
        parts.append(cur)
    return "".join(reversed(parts))
print(omega(16), omega(561))
`, 'a list turned around');
ok(rules(last(p)) === '✓✓✓–' && p.says(/^01 goes in front: the codeword so far is 01 0001 1000110001\.$/), 'a list turned around');

// A decoder that reads one bit at a time, and never holds a component.
p = play(`
def decode(bits):
    out = []
    pos = 0
    while pos < len(bits):
        n = 1
        while bits[pos] == "0":
            v = 1
            for k in range(1, n):
                v = v * 2 + int(bits[pos + k])
            pos += n
            n = v + 1
        v = 0
        for k in range(n):
            v = v * 2 + int(bits[pos + k])
        pos += n
        out.append(v)
    return out
print(decode("101100111110000001000000100011000110001"))
`, 'bit by bit');
eq([rules(last(p)), cells(p)], ['–––✓', ['39 bits 5 numbers taken']], 'bit by bit');
ok(p.says(/^0001 starts with 0, so it is a length\.$/) && p.says(/^Decoded: 1, 3, 15, 16 and 561\.$/), 'bit by bit: its steps');
// The same codeword again and again: no variable changes.
p = play(numbers('[1, 1, 1, 2]'), 'ones');
ok(p.says(/^3 numbers decoded: 1, 1, 1\.$/) && rules(last(p)) === '✓✓✓✓', 'equal codewords in a row');

/* ---------- broken code (Q5) ---------- */

const change = (a, b) => { assert.ok(code.includes(a), `the default code has ${a}`); return code.replace(a, b); };
p = play(change('component = "0" + component[1:] ', 'component = component '), 'no flip');
eq([p.bad(2), p.bad(3)], ['L1 of 3 is 1, so it starts with 1', '1 = 1 is the start of 3 = 111'], 'forgetting the flip breaks rules 2 and 3');
ok(p.says(/^1 goes in front: the codeword so far is 1 11\. But its first bit is still 1, so the decoder would take it for N\.$/), 'and is said at once');
p = play(change('length = len(component) - 1', 'length = len(component)').replace('numbers = [1, 3, 15, 16, 561]', 'numbers = [3]'), 'no minus 1');
ok(p.bad(1) === 'L1 of 3 says 2, but N has 2 bits, so it should say 1' && p.says(/^The lengths never get down to one bit/), 'forgetting the minus 1 breaks rule 1, and never ends');
p = play(change('readlen = int(component, 2) + 1', 'readlen = int(component, 2)'), 'no plus 1');
ok(/came back as/.test(p.bad(4)) && p.says(/^The program got 1\. But the codeword 011 is 3\.$/), 'forgetting the plus 1 breaks rule 4');
p = play(change('codeword = component + codeword ', 'codeword = codeword + component '), 'the wrong end');
eq(p.bad(2), 'the codeword of 3 is 110, but it should end with N, 11', 'a length behind N breaks rule 2');
p = play(code.replace(/ {8}if len\(component\) < readlen:\n.*\n/, ''), 'cut off');
eq(p.bad(4), '100111 is not whole codewords, but it was accepted', 'a cut codeword must be rejected');

/* ---------- not drawn (Q6, Q7) ---------- */

const standard = `
def encode(n):
    code = "0"
    while n > 1:
        b = bin(n)[2:]
        code = b + code
        n = len(b) - 1
    return code
def decode(bits):
    n, pos = 1, 0
    while bits[pos] == "1":
        g = bits[pos:pos + n + 1]
        pos += n + 1
        n = int(g, 2)
    return n
`;
for (const [tail, name] of [['for n in [1, 2, 561]:\n    print(decode(encode(n)))\n', 'both ways'], ['print(decode("11100110001100010"))\n', 'only decoding']]) {
  p = play(standard + tail, `standard, ${name}`);
  eq([last(p).standard, p.caps[0]], [{ n: 561, standard: ['11', '1001', '1000110001', '0'], lecture: ['0', '01', '0001', '1000110001'] }, 'This code makes the standard form of Elias omega, not the lecture\'s, so it is not drawn.'], `the standard form, ${name}`);
}
p = play(numbers('[1, 4294967295, 4294967296]'), '32 bits');
ok(p.says(/^4294967295 takes 43 bits\.$/) && p.says(/^This number is not drawn: at most 32 bits fit\.$/), '32 bits are drawn, 33 are not');
p = play(numbers('[1000000] * 7'), 'a long stream');
ok(p.says(/^These bits are not drawn: there are 217, and at most 200 fit\.$/), 'a long stream is not drawn');
p = play(numbers('list(range(1, 51))'), 'many calls');
ok(p.F.items.length === 40 && p.says(/^Only the first 40 calls are drawn\.$/), 'nor more than 40 calls');

for (const [id, src] of Object.entries(DSA_DEFAULT_CODE)) if (id !== ID) ok(playMode(facts, src.replace(/\r\n/g, '\n')).F === null, `${id} is not Elias omega coding`);
eq([facts.scan('print(1)'), playMode(facts, 'def f(n):\n    return bin(n)[2:]\nprint(f(1), f(5))\n').F], [null, null], 'nor is a print, or plain binary');
ok(/^No Elias omega code found/.test(facts.NEEDS), 'the message for other code');

console.log(`ok — ${checks} checks, ${t.steps.length} steps, ${F.items.length} calls`);
