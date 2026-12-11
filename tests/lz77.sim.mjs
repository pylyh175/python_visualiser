// LZ77 sim (2026-12-11 LZ77 design): runs runner.py on the default code with CPython,
// replays the trace through the pure facts module, and checks the moments the animation
// must show: the window, a row for each offset that is tried, a match that overlaps itself,
// the tuple; each character of a decode and where it is copied from; the two bad tuples.
// The tuples and the bits are checked against the lecture's slides. Other ways to write it
// must be read too; broken code must break the rule it breaks; other code is not drawn.
//   node tests/lz77.sim.mjs          → assertions
//   node tests/lz77.sim.mjs --dump   → one caption per step
import assert from 'node:assert/strict';
import { DSA_DEFAULT_CODE } from '../src/defaultCode.js';
import { dsaEntryById } from '../src/config.js';
import * as facts from '../src/panels/compression/lz77Facts.js';
import { play as playMode } from './recursionKit.mjs';

const ID = 'data-compression.lz77';
const code = DSA_DEFAULT_CODE[ID].replace(/\r\n/g, '\n');

let checks = 0;
const ok = (cond, msg) => { assert.ok(cond, msg); checks++; };
const eq = (a, b, msg) => { assert.deepEqual(a, b, msg); checks++; };

/* ---------- what must hold on every frame of any run ---------- */

// Everything that is drawn has to fit in the room that the facts ask for.
function checkFrames({ F, frames }, name) {
  frames.forEach((f, i) => {
    const at = `${name}, step ${i}`, { fit, picture: p, table } = f;
    assert.doesNotMatch(JSON.stringify(f), /undefined|NaN/, at);
    assert.ok(table.rows.length <= fit.table, `${at}: ${table.rows.length} tuples fit in the table`);
    if (table.total !== null) assert.equal(table.total, table.rows.reduce((n, r) => n + r.n, 0), `${at}: the table adds up`);
    if (!p) return;
    const inText = (x) => x >= 0 && x < fit.n;
    assert.ok(p.cells.length <= fit.n && p.ask < fit.n && p.under >= -2, `${at}: the text fits`);
    assert.ok(p.rows.length <= fit.rows && p.rows.every((r) => r.o >= 1 && r.from >= 0 && r.side <= fit.n), `${at}: the rows fit`);
    assert.ok(p.arcs.every((a) => fit.arcs && inText(a.from) && inText(a.to) && a.from < a.to), `${at}: the arcs fit`);
    assert.ok(p.blocks.every((b) => b.from < b.to && b.to <= p.cells.length), `${at}: the blocks fit`);
    for (const [a, b] of [p.win, p.ahead].filter(Boolean)) assert.ok(a >= 0 && a <= b && b <= fit.n, `${at}: the window fits`);
    if (p.arrow) assert.ok(inText(p.arrow.from) && p.arrow.to >= p.under && p.arrow.to <= p.arrow.from, `${at}: the arrow points back`);
    if (p.win && p.rows.length) assert.ok(p.rows.every((r) => r.from + r.o === p.win[1]), `${at}: each row is laid its offset back`);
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
const tuple = (r) => `(${r.o}, ${r.l}, ${r.c})`;
const hand = (f) => f.hand && `${f.hand.name} ${tuple(f.hand)} ${f.hand.state}`;
// A picture: the letters and their looks; a row of the search; an arc.
const text = (f) => f.picture.cells.map((c) => c.ch).join('');
const looks = (f) => f.picture.cells.map((c) => c.look).join(' ');
const row = (r) => `${r.o}: ${r.cells.map((c) => `${{ copy: '=', miss: '/', cmp: '?', faint: '' }[c.look]}${c.ch}`).join('')}${r.ended ? ` ${r.n}` : ''}${r.best ? ' *' : ''}`;
const rows = (f) => f.picture.rows.map(row);
const arcs = (f) => f.picture.arcs.map((a) => `${a.from}>${a.to}${a.own ? ' own' : ''}${a.now ? ' now' : ''}${a.next ? ' next' : ''}`);
const blocks = (f) => f.picture.blocks.map((b) => [b.from, b.to]);
const table = (f) => f.table.rows.map((r) => [tuple(r), r.copy + r.next, r.bits && `${r.bits.o} ${r.bits.l} ${r.bits.c}`]);

/* ---------- the texts (Q5) ---------- */

eq([dsaEntryById('data-compression').status, dsaEntryById(ID).status], ['ready', 'ready'], 'the mode is in the menu');
ok(frames.every((f) => !f.rules.some((r) => r.ok === false)), 'the default code breaks no rule');
eq(cells(P), ['"aacaacabcab…" 5 tuples taken', '"abracadabra" 6 tuples taken', '"abracadabra" 8 tuples taken', '"aaaaaaaa" 3 tuples taken', '"" 0 tuples taken', "(3, 2, 'c') rejected bad", "(0, 2, 'c') rejected bad"], 'the strip');
eq(frames[0].strip.cells.map((c) => c.state), ['now', ...Array(6).fill('wait')], 'the strip at the start');
for (const [k, c] of frames[0].strip.cells.entries()) ok(frames[c.step].strip.cells[k].state === 'now', `cell ${k} jumps to its text`);
eq(caps[0], 'LZ77 shortens a text by pointing back to what came before. First: encode "aacaacabcabaaac".', 'the first caption');
eq([frames[10].stages.map((s) => `${s.name} ${s.state}`), caps[frames[10].stages[1].step]], [['encode now', 'decode todo'], 'Decode 5 tuples. Nothing has to be searched for: each tuple says what to copy from the text so far.'], 'the two stages, to jump to');

/* ---------- encode: the window (Q1) ---------- */

let i = at(/^Encode 15 characters\. The search window is the text just behind, up to 6; the lookahead buffer is what comes next, up to 4\.$/);
eq([frames[i].W, frames[i].L, frames[i].of], [6, 4, 15], 'the sizes');
i = at(/^Nothing is encoded yet, so the search window is empty\.$/, i);
eq([frames[i].picture.win, frames[i].picture.ahead, looks(frames[i])], [[0, 0], [0, 4], `${'in '.repeat(4)}${'rest '.repeat(11)}`.trim()], 'the window at the start, and the text past it in grey');
i = at(/^Write the tuple \(0, 0, 'a'\): nothing is copied, there is just 'a'\.$/, i);
eq([hand(frames[i]), looks(frames[i]).split(' ')[0], frames[i].picture.arrow, blocks(frames[i])], ["tuple 1 (0, 0, 'a') known", 'next', null, [[0, 1]]], 'a tuple that copies nothing');
at(/^Move on by 1: past the match and its next character\.$/, i);
i = at(/^Where in the search window does the lookahead buffer, "acaa", match for longest\?$/, i);
eq([frames[i].picture.win, frames[i].picture.ahead, hand(frames[i])], [[0, 1], [1, 5], 'best so far (0, 0, ?) search'], 'the window moves on');

/* ---------- encode: the search (Q2) ---------- */

i = at(/^Offset 1 matches nothing: 'a' is not 'c'\.$/, i);
eq([rows(frames[i]), frames[i].picture.win, frames[i].picture.ahead], [['1: /aaca 0'], [0, 3], [3, 7]], 'a row that matches nothing');
i = at(/^Offset 2: 1 matched so far\. Is 'a' the same as 'c', 2 back\? No\.$/, i);
eq([rows(frames[i])[1], frames[i].picture.cells.map((c, k) => (c.mark ? k : -1)).filter((k) => k >= 0)], ['2: =a?aca', [2, 4]], 'the two letters being compared stand out');
i = at(/^Offset 2 matches 1 character, then 'a' is not 'c'\. The longest so far\.$/, i);
eq([rows(frames[i]), hand(frames[i])], [['1: /aaca 0', '2: =a/aca 1 *'], 'best so far (2, 1, ?) search'], 'the longest so far has the star');
i = at(/^Offset 3: 3 matched so far\. Is 'a' the same as 'a', 3 back\? Yes\. That 'a' is part of the match itself: it overlaps\.$/, i);
eq(rows(frames[i])[2], '3: =a=a=c?a', 'the fourth letter is past the dashed line');
ok(frames[i].picture.rows[2].from + 3 === frames[i].picture.win[1], 'it is in the lookahead buffer');
i = at(/^Offset 3 matches 4 characters, which fills the lookahead buffer\. The longest so far\.$/, i);
eq(rows(frames[i]), ['1: /aaca 0', '2: =a/aca 1', '3: =a=a=c=a 4 *'], 'the star moves');
i = at(/^The longest match is 4 characters, starting 3 back\. The next character after it is 'b'\.$/, i);
eq([hand(frames[i]), looks(frames[i]).split(' ').slice(3, 9), frames[i].picture.arrow], ["longest match (3, 4, 'b') found", ['copy', 'copy', 'copy', 'copy', 'next', 'rest'], { from: 3, to: 0, bad: false }], 'the match, the next character, the arrow');
i = at(/^Write the tuple \(3, 4, 'b'\): go 3 back, copy 4, then add 'b'\.$/, i);
eq([hand(frames[i]), blocks(frames[i]), table(frames[i]), rows(frames[i]).length], ["tuple 3 (3, 4, 'b') known", [[0, 1], [1, 3], [3, 8]], [["(0, 0, 'a')", 'a', '1 1 1'], ["(1, 1, 'c')", 'ac', '010 010 01'], ["(3, 4, 'b')", 'aacab', '000100 000101 00']], 3], 'the tuple: a border, and a row in the table');
eq(frames[i].table.rows.map((r) => r.tag), ['', '', 'write'], 'the row stands out');
i = at(/^Move on by 5: past the match and its next character\.$/, i);
eq([frames[i].picture.rows, frames[i].picture.win, frames[i].picture.ahead], [[], [2, 8], [8, 12]], 'a new turn clears the rows');
i = at(/^Offset 6 matches 2 characters, then 'b' is not 'a'\. Offset 3 matches more\.$/, i);
eq(rows(frames[i]), ['1: /caba 0', '2: /caba 0', '3: =c=a=b/a 3 *', '4: /caba 0', '5: /caba 0', '6: =c=a/ba 2'], 'all six offsets of the window');
for (const r of frames[i].picture.rows) ok(caps[r.step].startsWith(`Offset ${r.o}: lay the lookahead buffer `), `row ${r.o} jumps to its try`);
i = at(/^Encoded: 15 characters in 5 tuples\.$/, i);
eq([table(frames[i]).map((r) => r[0]), blocks(frames[i])], [["(0, 0, 'a')", "(1, 1, 'c')", "(3, 4, 'b')", "(3, 3, 'a')", "(1, 2, 'c')"], [[0, 1], [1, 3], [3, 8], [8, 12], [12, 15]]], 'the tuples of slide 34');
for (const b of frames[i].picture.blocks) ok(caps[b.step].startsWith(`Write the tuple ${b.text}`), `the border of ${b.text} jumps to it`);

/* ---------- decode (Q3) ---------- */

i = at(/^Next: decode 5 tuples\.$/, i);
eq([text(frames[i]), frames[i].table.total], ['aacaacabcabaaac', 46], 'the text stays until the decode starts; the bits of slide 35');
i = at(/^Decode 5 tuples\. Nothing has to be searched for/, i);
eq([text(frames[i]), frames[i].table.rows.length, frames[i].stages.map((s) => s.state)], ['', 5, ['done', 'now']], 'then it empties, and the table stays');
i = at(/^Tuple 3 of 5 is \(3, 4, 'b'\): step back 3, copy 4, then add 'b'\.$/, i);
eq([text(frames[i]), hand(frames[i]), frames[i].picture.arrow, frames[i].picture.ask, arcs(frames[i]), frames[i].table.rows.map((r) => r.tag)], ['aac', "tuple 3 of 5 (3, 4, 'b') known", { from: 3, to: 0, bad: false }, 3, ['0>3 next'], ['', '', 'read', '', '']], 'a tuple in hand');
i = at(/^Copy 2 of 4: 'a'\.$/, i);
eq([text(frames[i]), arcs(frames[i])], ['aacaa', ['0>3', '1>4 now']], 'a letter is copied');
i = at(/^3 of 4 copied\. Next, the character 3 back: 'a'\. This tuple has only just written it\.$/, i);
eq([arcs(frames[i]), frames[i].picture.ask, frames[i].picture.cells[3].mark], [['0>3', '1>4', '2>5', '3>6 own next'], 6, true], 'the next one comes from the same copy');
i = at(/^Copy 4 of 4: 'a'\. It comes from this same tuple’s copy, so it had to be written first: one character at a time\.$/, i);
eq(arcs(frames[i]).at(-1), '3>6 own now', 'its arc has its own colour');
i = at(/^The copy is done\. Now add the next character, 'b'\.$/, i);
i = at(/^'b' is added\. The text so far: aacaacab\.$/, i);
eq(looks(frames[i]), 'in in in copy copy copy copy next', 'the looks of a tuple that is done');
i = at(/^Decoded: "aacaacabcabaaac", the same text\.$/, i);
eq([blocks(frames[i]).length, frames[i].hand], [5, null], 'the text is back');
i = at(/^46 bits, against 30 with a fixed 2 bits a letter\. A text this short gains nothing: LZ77 wins when long parts repeat\.$/, i);
eq([rules(frames[i]), frames[i].bars], ['✓✓✓✓', [{ name: 'LZ77', bits: 46 }, { name: 'fixed', bits: 30 }, { name: 'ASCII', bits: 120 }]], 'the rules, and the three sizes (Q4)');
eq(table(frames[i]), [["(0, 0, 'a')", 'a', '1 1 1'], ["(1, 1, 'c')", 'ac', '010 010 01'], ["(3, 4, 'b')", 'aacab', '000100 000101 00'], ["(3, 3, 'a')", 'caba', '000100 000100 1'], ["(1, 2, 'c')", 'aac', '010 011 01']], 'the bits of each tuple, as on slide 35');

/* ---------- the other texts ---------- */

i = at(/^Offset 7 matches 3 characters; the last one must be left as the next character\. The longest so far\.$/, i);
at(/^Write the tuple \(7, 3, 'a'\)/, i);
i = at(/^Next: the same text, with a search window of 6 in place of 7\.$/, i);
at(/^Offset 5 matches 1 character, then 'd' is not 'b'\. A tie with offset 2, so keep the first: a smaller offset takes fewer bits\.$/, i);
i = at(/^With a search window of 6, not 7, the same text takes 8 tuples, not 6: a match was out of reach\.$/, i);
i = at(/^Write the tuple \(1, 4, 'a'\)/, i);
i = at(/^Copy 4 of 4: 'a'\. It comes from this same tuple’s copy/, i);
eq(arcs(frames[i]), ['0>1', '1>2 own', '2>3 own', '3>4 own now'], 'a run of one letter copies itself');
i = at(/^The text is empty, so there is nothing to encode\.$/, i);
at(/^There are no tuples, so the text is empty\.$/, i);
at(/^An empty text takes no tuples\.$/, i);

/* ---------- the bad tuples (Q10) ---------- */

i = at(/^\(3, 2, 'c'\) goes back 3, but there are only 2 characters so far\.$/, i);
eq([hand(frames[i]), text(frames[i]), frames[i].picture.arrow, frames[i].picture.under, frames[i].picture.ask, frames[i].picture.askBad], ["tuple 3 of 3 (3, 2, 'c') bad", 'ab', { from: 2, to: -1, bad: true }, -1, 2, true], 'the arrow points at a red box before the text');
at(/^\(3, 2, 'c'\) goes back 3, .* It raises ValueError\.$/, i);
i = at(/^The tuples are rejected: \(3, 2, 'c'\) copies from where there is nothing\.$/, i);
i = at(/^\(0, 2, 'c'\) copies 2, but goes 0 back: it would copy what is not written yet\.$/, i);
eq([frames[i].picture.arrow, frames[i].picture.under], [{ from: 2, to: 2, bad: true }, 0], 'the arrow points at the box to be written');
eq(rules(last(P)), '✓✓✓✓', 'rejecting them breaks no rule');

/* ---------- other ways to write it (Q7, Q11) ---------- */

const DECODE = `
def decode(ts):
    out = []
    for o, l, c in ts:
        s = len(out) - o
        for k in range(l):
            out.append(out[s + k])
        if c:
            out.append(c)
    return "".join(out)
`;
const search = (c) => c.tuples.map((x) => x.tries.map((y) => y.o));
const ONE = [[], [1], [1, 2, 3], [1, 2, 3, 4, 5, 6], [1, 2, 3, 4, 5, 6]], FROM_FAR = ONE.map((x) => [...x].reverse());

// A window given by where it starts; no lookahead buffer; the last tuple has no next character.
let p = play(`
def compress(data, window_size=20):
    out = []
    i = 0
    n = len(data)
    while i < n:
        best_offset = 0
        best_length = 0
        for j in range(max(0, i - window_size), i):
            length = 0
            while i + length < n and data[j + length] == data[i + length]:
                length += 1
            if length > best_length:
                best_offset = i - j
                best_length = length
        next_char = data[i + best_length] if i + best_length < n else ""
        out.append((best_offset, best_length, next_char))
        i += best_length + 1
    return out
${DECODE}
print(decode(compress("abracadabra")))
`, 'the first code');
eq([rules(last(p)), search(p.F.encodes[0]).at(-1)], ['✓✓✓✓', [7, 6, 5, 4, 3, 2, 1]], 'a search from the far end');
ok(p.says(/^Write the tuple \(7, 4, ''\): go 7 back, copy 4\. \(In the lecture, a tuple always ends with a character\.\)$/) && p.says(/^Offset 2 matches 1 character, .* A tie with offset 5, so keep the first\.$/), 'the caption says how the lecture does it');

// The last of the longest; pointers that walk; a window that is not a parameter.
p = play(`
WINDOW = 6
def encode(s):
    i, res = 0, []
    while i < len(s):
        bo = bl = 0
        for j in range(max(0, i - WINDOW), i):
            a, b = j, i
            while b < len(s) - 1 and s[a] == s[b]:
                a += 1
                b += 1
            if b - i >= bl and b > i:
                bl = b - i
                bo = i - j
        res.append((bo, bl, s[i + bl]))
        i += bl + 1
    return res
${DECODE}
print(decode(encode("aacaacabcabaaac")), decode(encode("abracadabra")))
`, 'pointers');
eq([rules(last(p)), p.F.encodes[0].W, search(p.F.encodes[0])], ['✓✓✓✓', 6, FROM_FAR], 'pointers, and a constant');
ok(p.says(/^Offset 2 matches 1 character, .* A tie with offset 5: this program keeps the later one\.$/), 'a tie goes to the later one');

// A helper that counts; lists for tuples; methods; a decode that recurses.
p = play(`
def common(s, a, b, most):
    k = 0
    while k < most and s[a + k] == s[b + k]:
        k += 1
    return k
class LZ77:
    def __init__(self, w):
        self.w = w
    def encode(self, s, window):
        i, res = 0, []
        while i < len(s):
            best = (0, 0)
            d = 1
            while d <= min(window, i):
                m = common(s, i - d, i, len(s) - 1 - i)
                if m > best[1]:
                    best = (d, m)
                d += 1
            res.append([best[0], best[1], s[i + best[1]]])
            i = i + best[1] + 1
        return res
    def decode(self, ts, text=""):
        if not ts:
            return text
        o, l, c = ts[0]
        for _ in range(l):
            text += text[-o]
        return self.decode(ts[1:], text + c)
z = LZ77(6)
print(z.decode(z.encode("aacaacabcabaaac", 6)))
`, 'a class');
eq([rules(last(p)), cells(p).length, search(p.F.encodes[0]).map((x) => x.filter((o) => o <= 6))], ['✓✓✓✓', 1, ONE], 'a class');

// A search that cannot be followed: only the match is shown.
p = play(`
def enc(s, W=6, L=4):
    out, i = [], 0
    while i < len(s):
        for l in range(min(L, len(s) - i - 1), 0, -1):
            at = s.rfind(s[i:i+l], max(0, i - W), i + l - 1)
            if at >= 0:
                out.append((i - at, l, s[i + l]))
                i += l + 1
                break
        else:
            out.append((0, 0, s[i]))
            i += 1
    return out
${DECODE}
print(decode(enc("aacaacabcabaaac")))
`, 'rfind');
eq([rules(last(p)), p.frames.some((f) => f.picture && f.picture.rows.length)], ['✓✓✓✓', false], 'a search by rfind has no rows');
ok(p.says(/^The longest match is 4 characters, starting 3 back\. The next character after it is 'b'\.$/), 'but its match is shown');

p = play(`${DECODE}\nprint(decode([(0, 0, "x"), (1, 2, "y"), (0, 0, " ")]))`, 'a decode alone');
eq([rules(last(p)), cells(p)], ['–––✓', ['3 tuples decoded taken']], 'a decode alone');
p = play(code.replace('    for text, window_size in', '    a = lz77_encode("abcabc", 6, 4)\n    b = lz77_encode("zzzz", 6, 4)\n    lz77_decode(a)\n    lz77_decode(b)\n    for text, window_size in').replace(/in \[\("aacaac.*\]:/, 'in []:'), 'all encodes first');
eq([rules(last(p)), cells(p).slice(0, 2)], ['✓✓✓✓', ['"abcabc" 4 tuples taken', '"zzzz" 2 tuples taken']], 'a decode joins its own encode');

/* ---------- broken code (Q6) ---------- */

const change = (...pairs) => pairs.reduce((s, [a, b]) => { assert.ok(s.includes(a), `the default code has ${a}`); return s.replace(a, b); }, code);
const broken = (n, says, name, ...pairs) => { const x = play(change(...pairs), name); eq(x.bad(n), says, name); return x; };
broken(1, "(3, 3, 'a') copies 3, but 4 could be copied", 'a match that may not overlap breaks rule 1', ['while length < max_length and', 'while length < max_length and start + length < pos and']);
broken(1, "(2, 1, 'a') copies 1, but 4 could be copied", 'taking the first match breaks rule 1', ['            best_length = length\n', '            best_length = length\n            break\n']);
broken(2, "(7, 3, 'a') goes back 7, but the search window is 6", 'ignoring the search window breaks rule 2', ['min(window_size, pos)', 'pos']);
broken(2, "(1, 6, 'a') copies 6, but the lookahead buffer is 4", 'ignoring the lookahead buffer breaks rule 2', ['max_length = min(lookahead_size, len(text) - pos - 1)', 'max_length = len(text) - pos - 1']);
p = broken(3, "(0, 0, 'c') is not what the text has at 3", 'not stepping past the next character breaks rule 3', ['pos += length + 1', 'pos += max(1, length)']);
ok(p.says(/^Write the tuple \(0, 0, 'c'\): .* But that is not what the text has here\.$/), 'and is said at once');
p = broken(4, 'aacaacabcabaa… came back as aacaacbacbaac', 'copying a slice breaks rule 4', ['        for i in range(length):\n            text += text[start + i]\n', '        text += text[start:start + length]\n']);
ok(p.says(/^The program wrote 'b'\. But character 6 should be 'a'\.$/), 'and is said at the first wrong letter');
p = broken(4, "(3, 2, 'c') copies from nowhere, but it was accepted", 'a bad tuple must be rejected', ['        if length > 0 and not 1 <= offset <= len(text):\n            raise ValueError(f"cannot go back {offset} characters: the text so far is {text!r}")\n', '']);
ok(p.says(/But the program wrote "ba", for Python counts a negative place from the end\.$/), 'and what Python copies is said');

// An encode that stops part-way: what it was searching for is still drawn.
p = broken(3, 'the tuples stop before the end of "abracadabra"', 'a match that leaves no next character', ['len(text) - pos - 1)', 'len(text) - pos)']);
eq([p.t.error.split(':')[0], rows(last(p)).at(-1)], ['IndexError', '7: =a=b=r=a 4 *'], 'its search');
ok(p.says(/^The encoding stopped\. It raises IndexError\.$/), 'it stopped');
p = play(change(['    return tuples\n', '']), 'no return');
ok(p.says(/^The encoding is done\. But it returns nothing\.$/), 'a forgotten return');
p = broken(3, 'the tuples stop before the end of "aacaacabcab…"', 'a forgotten append', ['        tuples.append((offset, length, next_char))\n', '']);
p = play(change(['pos += length + 1', 'pos += 0']), 'a loop that never ends');
ok(p.says(/^The text is at its end, but the program goes on\.$/) && last(p).rules[2].ok === false, 'a loop that never ends');

/* ---------- the limits (Q12), and other code ---------- */

p = play(change(['("aaaaaaaa", 6)', '("abcdefghij" * 5, 6)']), 'a long text');
ok(p.says(/^This is not drawn: it has 50 characters, and at most 40 fit\.$/) && cells(p)[3] === '"abcdefghija…" too long taken', 'a long text is not drawn');
p = play(change(['("aaaaaaaa", 6)', '("the rain in spain stays mainly in the", 30)'], ['lookahead_size = 4', 'lookahead_size = 12']), 'a wide window');
eq([p.F.fit.rows, p.F.fit.more, Math.max(...p.frames.map((f) => (f.picture ? f.picture.others : 0)))], [8, true, 22], 'a wide window has eight rows, and counts the others');
p = play(code.replace(/in \[\("aacaac.*\]:/, 'in [("ab" * (k % 4), 3) for k in range(60)]:'), 'many texts');
ok(p.F.items.length === 40 && p.says(/^Only the first 40 texts are drawn\.$/), 'nor more than 40 texts');
p = play(change(['("aaaaaaaa", 6)', '("<b>&<b>&\'\\"", 6)']), 'html');
ok(p.says(/^Next: encode "<b>&<b>&'""\.$/) && p.frames.every((f) => !f.caption.includes("<b>&<b>") && !f.title.includes("<b>")), 'a text with tags is escaped');

for (const [id, src] of Object.entries(DSA_DEFAULT_CODE)) if (id !== ID) ok(playMode(facts, src.replace(/\r\n/g, '\n')).F === null, `${id} is not LZ77`);
eq([facts.scan('print(1)'), playMode(facts, 'def f(s):\n    return [(0, c) for c in s]\nprint(f("ab"))\n').F], [null, null], 'nor is a print, or a list of pairs');
ok(/^No LZ77 code found/.test(facts.NEEDS), 'the message for other code');

console.log(`ok — ${checks} checks, ${t.steps.length} steps, ${F.items.length} texts`);
