// Boyer-Moore sim (2026-12-10 Boyer-Moore design): runs runner.py on the default code with
// CPython, replays the trace through the pure facts module, and checks the moments the
// animation must show: each table built step by step, every alignment of the case table
// in the default code (shift 0 to 18) with both rules and the winner, the overlapping
// matches, and the edge calls. Broken code must break the rule it breaks; tables the pane
// cannot find it works out itself; other code is not Boyer-Moore.
//   node tests/boyermoore.sim.mjs          → assertions
//   node tests/boyermoore.sim.mjs --dump   → one caption per step
import assert from 'node:assert/strict';
import { DSA_DEFAULT_CODE } from '../src/defaultCode.js';
import { dsaEntryById } from '../src/config.js';
import * as facts from '../src/panels/patterns/bmFacts.js';
import mode from '../src/panels/patterns/boyerMoore.js';
import { play as playMode } from './recursionKit.mjs';

const ID = 'pattern-matching.boyer-moore';
const play = (code) => playMode(facts, code);
const code = DSA_DEFAULT_CODE[ID].replace(/\r\n/g, '\n');
const { t, F, frames, caps } = play(code);
assert.equal(t.error, null, 'default code runs cleanly');

if (process.argv.includes('--dump')) {
  caps.forEach((c, i) => { if (c !== caps[i - 1]) console.log(String(i).padStart(4), `L${t.steps[i].line}`, frames[i].phase, c); });
  process.exit(0);
}

let checks = 0;
const ok = (cond, msg) => { assert.ok(cond, msg); checks++; };
const eq = (a, b, msg) => { assert.deepEqual(a, b, msg); checks++; };
const at = (re, from = 0) => { const i = caps.findIndex((c, k) => k >= from && re.test(c)); assert.ok(i >= 0, `caption ${re}`); checks++; return i; };
const rules = (f) => f.rules.map((r) => (r.ok === null ? '–' : r.ok ? '✓' : '✗')).join('');
const tagged = (row, tag) => row.filter((c) => c.tags.includes(tag)).map((c) => c.idx);
const last = (p) => p.frames.at(-1);
const marks = (f) => f.marks.map((x) => `${x.t}${JSON.stringify(x.at)}:${x.how}`).sort();

eq(dsaEntryById(ID).status, 'ready', 'the mode is ready (Q11)');
for (const f of frames) ok(!/undefined|NaN|\[object/.test(mode.header(f) + mode.counters(f).join()), `header ${mode.header(f)}`);
ok(frames.every((f) => !f.rules.some((r) => r.ok === false)), 'the default code breaks no rule');

// One run per call (Q6).
eq(F.runs.map((r) => `${r.pat}|${r.txt}`), ['abbcabb|aacbccacbcabbcabbcabbddbba', 'abc|ab', 'a|banana', '|aacbccacbcabbcabbcabbddbba'], 'one run per call');
const run = F.runs[0];
ok(frames[F.first - 1].phase === 'before', 'the tab opens just before the first call (Q21)');

/* ---------- the tables, built step by step (Q7-Q10, Q20) ---------- */

let i = at(/^Bad character table: one row per k, one column per distinct character \('a', 'b', 'c'\)\. All −1 at first/);
eq([frames[i].stage, frames[i].table, frames[i].text], ['build', 'R', undefined], 'the pattern alone while a table is built (Q20)');
i = at(/^k = 4: row 4 copies row 3 \(what is left of 3 is left of 4 too\), then pattern\[3\] 'c' is left of 4: R\[4\]\['c'\] = 3\.$/, i);
eq([frames[i].k, tagged(frames[i].pat, 'src'), marks(frames[i]), frames[i].R[4]], [4, [3], ['R[3,-1]:from', 'R[4,-1]:row', 'R[4,2]:write'], [0, 2, 3]], 'row 4: the copy, the new cell, its source');
eq(run.builds.map((b) => `${b.kind}:${b.iters.map((x) => x.v).join('')}`), ['R:123456', 'G:012345', 'MP:654321'], 'one frame per k, p and i');

i = at(/^First the Z-suffix values: reverse the pattern, take its Z-array, reverse that back\./);
eq(frames[i].aux.map((r) => `${r.label}: ${r.cells.map((c) => c.text).join('')}`), ['reversed: bbacbba', 'Z (rev.): —100310', 'z_suffix: 013001—'], 'reverse, Z, reverse back (Q10)');
i = at(/^p = 2: z_suffix\[2\] = 3, so pattern\[0\.\.2\] "abb" is a copy of the suffix pattern\[4\.\.\], and the copy starts the pattern\. j = 7 − 3 = 4: gs\[4\] = 3\.$/, i);
eq([frames[i].frames, tagged(frames[i].pat, 'suf'), tagged(frames[i].pat, 'diff'), marks(frames[i])],
  [[{ a: 0, b: 2, kind: 'copy', label: 'copy, ends at 2' }], [4, 5, 6], [3], ['G4:write', 'ZS2:read']], 'the copy framed, the suffix green, what differs');
i = at(/^p = 3: z_suffix\[3\] = 0, pattern\[3\] 'c' differs from the last character\. So j = 7: gs\[7\] = 4, used when the mismatch is at the last character\. It overwrites 1: this copy is further right/, i);
eq(marks(frames[i]), ['G7:over', 'ZS3:read'], 'an overwrite is marked');
i = at(/^p = 5: z_suffix\[5\] = 1, so pattern\[5\.\.5\] "b" is a copy of the suffix pattern\[6\.\.\], and pattern\[4\] differs from pattern\[5\]\. j = 7 − 1 = 6: gs\[6\] = 6\. It overwrites 2/, i);
i = at(/^Good suffix table done/, i);
eq(frames[i].G, [null, 0, 0, 0, 3, 0, 6, 5], 'the good suffix table');

i = at(/^First the Z-array of the pattern: Z\[i\] = how many characters from i match its start\./, i);
eq(frames[i].aux.map((r) => r.cells.map((c) => c.text).join('')), ['—000300'], 'the Z row (Q10)');
i = at(/^i = 4: Z\[4\] = 3 reaches the end \(4 \+ 3 = 7\), so pattern\[4\.\.\] "abb" is also a prefix: mp\[4\] = 3\.$/, i);
eq([frames[i].frames, tagged(frames[i].pat, 'suf'), marks(frames[i])], [[{ a: 0, b: 2, kind: 'pre', label: 'prefix, 3' }], [4, 5, 6], ['MP4:write', 'Z4:read']], 'a suffix that is a prefix');
i = at(/^i = 3: Z\[3\] = 0 stops before the end, so pattern\[3\.\.\] is not a prefix\. Take the best from further right: mp\[3\] = mp\[4\] = 3\.$/, i);
eq(marks(frames[i]), ['MP3:write', 'MP4:from', 'Z3:read'], 'copied from the right');
i = at(/^Matched prefix table done/, i);
eq(frames[i].MP, [7, 3, 3, 3, 3, 0, 0, 0], 'the matched prefix table');

/* ---------- the search: every alignment of the case table (Q2-Q5, Q11) ---------- */

const table = run.al.map((a) => {
  if (a.res === 'match') return `${a.shift} match +${a.dec.to - a.dec.from}`;
  const { bc, gs, win } = a.card;
  return `${a.shift} k${a.k} bc:${bc.why}=${bc.shift} gs:${gs.kind}=${gs.shift} ${win} +${a.dec.to - a.dec.from}`;
});
eq(table, [
  '0 k6 bc:left=2 gs:empty=2 tie +2',
  '2 k5 bc:left=2 gs:copy=1 bc +2',
  '4 k6 bc:left=2 gs:empty=2 tie +2',
  '6 k1 bc:right=2 gs:prefix=4 gs +4',
  '10 match +4',
  '14 match +4',
  '18 k4 bc:absent=5 gs:full=7 gs +7',
], 'the case table of the default code');

i = at(/^Tables ready\. Line pattern\[0\] up with text\[0\] and compare from the right end, k = 6\.$/);
eq([frames[i].stage, frames[i].shift, frames[i].pat.filter((c) => c.j !== null).map((c) => c.idx)], ['search', 0, [0, 1, 2, 3, 4, 5, 6]], 'the pattern under the text at shift 0');
i = at(/^Compare pattern\[6\] 'b' with text\[6\] 'a': mismatch at k = 6\. Now each rule says how far to shift\.$/, i);
eq([tagged(frames[i].text, 'bad'), tagged(frames[i].pat, 'bad'), frames[i].k], [[6], [6], 6], 'the pair compared');
i = at(/^Bad character: the rightmost 'a' left of k is pattern\[4\] \(R\[6\]\['a'\] = 4\)\. Line it up: k − r = 6 − 4 = 2\.$/, i);
eq([frames[i].card.show, tagged(frames[i].pat, 'bcr'), marks(frames[i])], ['bc', [4], ['R[6,0]:read']], 'the bad character half of the card, R[k][c] read (Q4)');
i = at(/^No good suffix \(the mismatch is at the last character\): gs\[7\] = 5, pattern\[4\] differs from the last character\. Line it up: 7 − 5 = 2\.$/, i);
i = at(/^max\(2, 2\) = 2: a tie\. Both rules are safe, so take the bigger\. Shift 0 → 2\.$/, i);
eq([frames[i].card.show, frames[i].ghost], ['win', 2], 'the winner, and the ghost where the pattern goes');

// Shift 2: a good suffix with a copy in the middle; the bad character wins.
i = at(/^Compare pattern\[6\] 'b' with text\[8\] 'b': match, go left\.$/, i);
i = at(/^Compare pattern\[5\] 'b' with text\[7\] 'c': mismatch at k = 5\. The good suffix "b" matched\./, i);
eq([tagged(frames[i].pat, 'run'), tagged(frames[i].text, 'run')], [[8], [8]], 'the good suffix matched so far is green');
i = at(/^Good suffix "b": gs\[6\] = 6, another copy of it ends at 5, after a different character\. Line it up: m − gs = 7 − 6 = 1\.$/, i);
eq([frames[i].frames, tagged(frames[i].pat, 'diff'), marks(frames[i])], [[{ a: 7, b: 7, kind: 'copy', label: 'copy' }], [6], ['G6:read', 'R[5,2]:read']], 'the copy framed in the pattern');
i = at(/^max\(2, 1\) = 2: the bad character rule wins\. .* Shift 2 → 4\.$/, i);

// Shift 6: the bad character only right of k; the matched prefix wins.
i = at(/^Bad character: 'c' is in the pattern only right of k \(R\[1\]\['c'\] = −1\), so move past it: k − r = 2\.$/, i);
i = at(/^Good suffix "bcabb" has no other copy \(gs\[2\] = 0\), but its last 3 characters are the start of the pattern \(mp\[2\] = 3\): shift m − mp = 7 − 3 = 4\.$/, i);
eq([frames[i].frames, marks(frames[i])], [[{ a: 6, b: 8, kind: 'pre', label: 'prefix, 3' }], ['G2:read', 'MP2:read', 'R[1,2]:read']], 'the prefix framed, gs and mp read');
i = at(/^max\(2, 4\) = 4: the good suffix rule wins\. .* Shift 6 → 10\.$/, i);
ok(tagged(frames[i].text, 'skip').length > 0 && tagged(frames[i].text, 'skip').every((c) => c < 6), 'text never compared is grey (Q5)');

// Shifts 10 and 14: overlapping matches.
i = at(/^All 7 characters match: the pattern is found at 10\.$/, i);
i = at(/^Found at 10: the last 3 characters of the pattern are also its start \(mp\[1\] = 3\), so the next match can overlap this one: shift m − mp\[1\] = 7 − 3 = 4\. Shift 10 → 14\.$/, i);
eq([frames[i].card.match, frames[i].ghost, frames[i].hits, marks(frames[i])], [true, 14, [10], ['MP1:read']], 'a match: m − mp[1], not m');
i = at(/^Found at 14: .* Shift 14 → 18\.$/, i);

// Shift 18: a character not in the pattern; the whole pattern moves past.
i = at(/^Bad character: text\[22\] 'd' is not in the pattern, so move past it: k − r = 4 − \(−1\) = 5\.$/, i);
i = at(/^Good suffix "bb" has no other copy, and no prefix matches its end \(mp\[5\] = 0\): move the whole pattern past, shift 7\.$/, i);
i = at(/^max\(5, 7\) = 7: the good suffix rule wins\. .* Shift 18 → 25\.$/, i);
i = at(/^Shift 25 > n − m = 19: the pattern would run past the end of the text\. Stop\.$/, i);
i = at(/^boyer_moore\("abbcabb", "aacbccacbcabbcab…"\) found the pattern at 10, 14 with 27 compares; a naive search compares 38\.$/, i);
eq([frames[i].compares, frames[i].naive, frames[i].hits, rules(frames[i])], [27, 38, [10, 14], '✓✓✓✓'], '27 compares against 38, every rule kept');

/* ---------- edge calls (Q6) ---------- */

at(/^m = 3 > n = 2: the pattern is longer than the text, so no alignment is possible\.$/);
at(/^boyer_moore\("abc", "ab"\) returns \[\] at once: the pattern is longer than the text\.$/);
at(/^boyer_moore\("a", "banana"\) found the pattern at 1, 3, 5 with 6 compares; a naive search compares 6\.$/);
at(/^The pattern's one character matches: the pattern is found at 1\.$/);
at(/^The pattern is empty: there is nothing to search for, so the code rejects it\.$/);
at(/^The empty pattern is rejected: ValueError/);
eq(last({ frames }).strip.cells.map((c) => `${c.text} ${c.sub} ${c.state}`),
  ['"abbcabb" at 10,14 taken', '"abc" none taken', '"a" at 1,3,5 taken', '"" rejected taken'], 'the calls');

/* ---------- broken code breaks its rule (Q15) ---------- */

// A match recorded one place off: rules 2 and 4.
let p = play(code.replace('occurrences.append(shift)', 'occurrences.append(shift + 1)'));
eq([p.bad(2), p.bad(4)], ['11 is reported, but the pattern is not there', 'returned [11, 15], a naive search finds [10,14]'], 'a match that is not there');
eq(last(p).strip.cells[0].state, 'bad', 'and its strip cell is red');

// No `continue` after a match: the code falls into the shift rules with k = -1 and fails.
p = play(code.replace('            shift += m - matched_prefix_table[1]\n            continue\n', '            shift += m - matched_prefix_table[1]\n'));
ok(p.says(/^At shift 14 the code goes on without a new compare, and stops with TypeError/), 'the missing continue');
ok(/raised TypeError/.test(last(p).banner || ''), `the banner says why: ${last(p).banner}`);

// A plain "last place of c" bad character table: rule 1.
p = play(code.replace('        R_table[k] = R_table[k - 1].copy()    # what was left of k - 1 is left of k too,\n', ''));
eq(p.bad(1), 'the bad character table is not what the rule gives', 'a table that forgets the rows above');

// A shift that jumps over a match: rule 3.
p = play(code.replace('        shift += max(bad_character_shift, good_suffix_shift)', '        shift += max(bad_character_shift, good_suffix_shift) + 3'));
ok(/jumps over the match at/.test(p.bad(3) || ''), `rule 3: ${p.bad(3)}`);

/* ---------- other code (Q17) ---------- */

// Tables built inline, other names: the pane works them out itself.
p = play(`def bm(pat, txt):
    m, n = len(pat), len(txt)
    last = {}
    for i, c in enumerate(pat):
        last[c] = i
    found = []
    s = 0
    while s <= n - m:
        j = m - 1
        while j >= 0 and pat[j] == txt[s + j]:
            j -= 1
        if j < 0:
            found.append(s)
            s += 1
        else:
            s += max(1, j - last.get(txt[s + j], -1))
    return found

print(bm("ab", "xabab"))
`);
ok(p.F && last(p).pane, 'no builders: the pane works the tables out');
eq(rules(last(p)), '–✓✓✓', 'and checks the rest');
eq(p.F.runs[0].al.map((a) => a.shift), [0, 1, 2, 3], 'its alignments');
ok(p.says(/^The pane does not find the code's tables, so it works them out itself\. Line pat\[0\] up/), 'and says so');

ok(/needs a function with a while loop that compares pattern\[k\] == text\[shift \+ k\]/.test(facts.NEEDS), 'what it needs');
eq(play('x = 1\n').F, null, 'plain code');
for (const [id, other] of Object.entries(DSA_DEFAULT_CODE)) if (id !== ID) eq(facts.scan(other), null, `${id} is not Boyer-Moore`);

console.log(`boyermoore sim: ok — ${checks} checks`);
