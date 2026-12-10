// BWT sim (2026-12-10 BWT design): runs runner.py on the default code with CPython,
// replays the trace through the pure facts module, and checks the moments the animation
// must show: the index built step by step (suffixes listed, sorted, SA filled; L from
// new_text[p − 1], the wrap at p = 0; rank counted then totalled; occ carried and
// counted), and every search of the default code with its ranges, the LF arrows, the
// two ways to fail, and the report. Broken code must break the rule it breaks; an index
// built inline is read off the search's tables; other code is not BWT.
//   node tests/bwt.sim.mjs          → assertions
//   node tests/bwt.sim.mjs --dump   → one caption per step
import assert from 'node:assert/strict';
import { DSA_DEFAULT_CODE } from '../src/defaultCode.js';
import { dsaEntryById } from '../src/config.js';
import * as facts from '../src/panels/patterns/bwtFacts.js';
import mode from '../src/panels/patterns/bwt.js';
import { play as playMode } from './recursionKit.mjs';

const ID = 'pattern-matching.bwt';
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
const tagged = (map, tag) => Object.keys(map).map(Number).filter((k) => map[k].includes(tag));
const last = (p) => p.frames.at(-1);
const cells = (p) => last(p).strip.cells.map((c) => `${c.text} ${c.sub} ${c.state}`);

eq(dsaEntryById(ID).status, 'ready', 'the mode is ready (Q9)');
for (const f of frames) ok(!/undefined|NaN|\[object/.test(mode.header(f) + mode.counters(f).join()), `header ${mode.header(f)}`);
ok(frames.every((f) => !f.rules.some((r) => r.ok === false)), 'the default code breaks no rule');

// One index, then one run per search (Q5, Q20).
eq(F.builds.map((x) => [x.text, x.calls.map((c) => c.kind).join(',')]), [['mississippi', 'sa,bwt,rank,occ']], 'one index, from its four builders');
eq(F.runs.map((r) => r.pat), ['issi', 'ssip', 'pss', 'xis', 'mississippi', 'mississippii', ''], 'one run per search');
ok(F.runs.every((r) => r.ix === F.builds[0]), 'every search reads that index');
eq(frames[F.first - 1].phase, 'start', 'the tab opens just before the index is built (Q20)');
eq(frames[0].fit, { N: 12, s: 5 }, 'the stage is fitted once, to the largest index (focus fit, Q3)');
eq(cells({ frames }), ['index "mississi…" taken', '"issi" at 4,1 taken', '"ssip" at 5 taken', '"pss" none taken', '"xis" none taken', '"mississipp…" at 0 taken', '"mississipp…" none taken', '"" rejected taken'], 'the strip');

/* ---------- the index, built step by step (Q10-Q14) ---------- */

let i = at(/^compute_suffix_array: list every suffix of "mississippi\$"\./);
i = at(/^Suffix 3: "sissippi\$"\. 4 of 12 listed, in text order\.$/, i);
eq([frames[i].board.wrap, frames[i].board.rows.map((r) => r.key), tagged(frames[i].board.rowTags, 'new')], [false, [0, 1, 2, 3], [3]], 'the list grows in text order, suffixes only (Q10, Q11)');
i = at(/^Sort the suffixes: each row slides to its place\./, i);
eq(frames[i].board.rows.map((r) => r.key), [11, 10, 7, 4, 1, 0, 9, 8, 6, 3, 5, 2], 'the sort moves each row by its key (Q10, Q27)');
eq(frames[i - 1].board.rows.map((r) => r.key), [...Array(12).keys()], 'from text order');
i = at(/^suffix_array\[3\] = 4: row 3 is the suffix "issippi\$", which starts at text index 4\.$/, i);
eq([frames[i].board.rows.map((r) => r.sa).slice(0, 5), tagged(frames[i].board.saTags, 'write')], [[11, 10, 7, 4, null], [3]], 'the SA column fills, one cell per append');
i = at(/^Suffix array done: \[11, 10, 7, 4, 1, 0, 9, 8, 6, 3, 5, 2\]\./, i);
eq(rules(frames[i]), '✓–––', 'rule 1, once the suffix array is back (Q24)');

i = at(/^compute_bwt: build column L of M from the suffix array\./, i);
eq([frames[i].board.wrap, frames[i].board.Lshown], [true, 0], 'rows become rotations, the wrap dim (Q11)');
i = at(/^Row 2: SA\[2\] = 7, so L\[2\] = new_text\[7 − 1\] = new_text\[6\] = 's'\.$/, i);
eq([frames[i].board.ntArrow, tagged(frames[i].board.lTags, 'write'), tagged(frames[i].board.ntTags, 'src'), frames[i].board.Lshown], [{ from: 6, row: 2, wrap: false }, [2], [6], 3], 'an arrow from new_text[p − 1] to L (Q12)');
i = at(/^Row 5: SA\[5\] = 0, so p − 1 = −1: Python reads the last character, '\$' — the cyclic wrap\. L\[5\] = '\$'\.$/, i);
eq(frames[i].board.ntArrow, { from: 11, row: 5, wrap: true }, 'p = 0 wraps to $');
i = at(/^BWT done: L = "ipssm\$pissii"\./, i);
eq(rules(frames[i]), '✓✓––', 'rule 2');

i = at(/^Step 1: L\[3\] = 's', so counts\['s'\] = 2\.$/, i);
eq([tagged(frames[i].board.lTags, 'read'), frames[i].counts.vals, frames[i].counts.write], [[3], { i: 1, p: 1, s: 2 }, 's'], 'step 1 counts L (Q13)');
i = at(/^Step 2: rank\['s'\] = 8: 8 characters of the text are smaller than 's', so the rows that start with 's' begin at row 8 of F\.$/, i);
eq(frames[i].board.blocks.map((x) => `${x.c}${x.from}-${x.to}${x.now ? '*' : ''}`), ['$0-0', 'i1-4', 'm5-5', 'p6-7', 's8-11*'], 'step 2: each character\'s block of rows in F');
eq([frames[i].rank.vals, frames[i].rank.write], [{ $: 0, i: 1, m: 5, p: 6, s: 8 }, 's'], 'the rank table');

i = at(/^compute_number_of_occurrences: occ\[c\]\[i\] = how many c's are in L\[0\.\.i\), i excluded\. 13 columns/, i);
i = at(/^Column 4: carry the count of 's' across, occ\['s'\]\[4\] = occ\['s'\]\[3\] = 1\.$/, i);
eq(frames[i].occ.marks, [{ c: 's', col: 4, how: 'write' }, { c: 's', col: 3, how: 'from' }], 'a carry: the cell, and the one it comes from (Q14)');
i = at(/^L\[3\] = 's', so occ\['s'\]\[4\] goes up by one, to 2\.$/, i);
eq([frames[i].occ.marks, frames[i].occ.src, tagged(frames[i].board.lTags, 'read')], [[{ c: 's', col: 4, how: 'write' }], 3, [3]], 'a count: L[i] outlined, the cell written');
i = at(/^Occurrences done: occ\[c\]\[sp\] counts the c's in L above row sp \(row sp excluded\); occ\[c\]\[ep \+ 1\] counts them down to row ep \(included\)\./, i);
eq(rules(frames[i]), '✓✓✓–', 'rule 3');

i = at(/^Row 4: SA\[4\] = 1, the rotation "ississippi\$m"\. F is its first character 'i', L its last 'm'\.$/, i);
eq([frames[i].phase, tagged(frames[i].board.rowTags, 'print')], ['print', [4]], 'the print loop lights its row (Q19)');

/* ---------- the searches (Q2-Q4, Q15-Q18) ---------- */

const trail = (run) => run.its.map((y) => (y.absent ? `${y.c}:absent` : `${y.c}:[${y.sp2},${y.ep2}]${y.empty ? ' empty' : ''}`)).join(' ');
eq(F.runs.slice(0, 6).map((r) => `${r.pat} ${trail(r)}`), [
  'issi i:[1,4] s:[8,9] s:[10,11] i:[3,4]',
  'ssip p:[6,7] i:[2,2] s:[8,8] s:[10,10]',
  'pss s:[8,11] s:[10,11] p:[8,7] empty',
  'xis s:[8,11] i:[3,4] x:absent',
  'mississippi i:[1,4] p:[6,6] p:[7,7] i:[2,2] s:[8,8] s:[10,10] i:[3,3] s:[9,9] s:[11,11] i:[4,4] m:[5,5]',
  'mississippii i:[1,4] i:[2,1] empty',
], 'the ranges of every search of the default code');

i = at(/^First: search for "issi" — backward, from its last character\. Start with every row, sp = 0 to ep = 11\./);
eq([frames[i].board.range, frames[i].pattern.text], [{ sp: 0, ep: 11 }, 'issi'], 'a search starts clean, every row (Q28)');
i = at(/^pattern\[3\] = 'i'\. Which rows in 0\.\.11 can grow by 'i' on the left\? Those with 'i' in column L: 4\. The other 8 cannot\.$/, i);
eq([tagged(frames[i].board.lTags, 'c'), frames[i].pattern.cur, frames[i].rank.read], [[0, 7, 10, 11], 3, 'i'], 'the c\'s in L lit, the others dim (Q16)');
i = at(/^sp = rank\['i'\] \+ occ\['i'\]\[0\] = 1 \+ 0 = 1: no 'i' in L above row 0 \(excluded\), so the first row that grows lands at 1\.$/, i);
eq([frames[i].board.old, frames[i].board.range, frames[i].board.marks, frames[i].card.show, frames[i].occ.marks], [{ sp: 0, ep: 11, dashed: true }, null, { sp2: 1 }, 'sp', [{ c: 'i', col: 0, how: 'read', lab: 'sp' }]], 'the sp line: the old range dashed, sp′ (Q15)');
eq(mode.header(frames[i]).includes('sp = 1') && mode.header(frames[i]).includes('ep = 11'), true, 'the chips: new sp, old ep');
i = at(/^ep = rank\['i'\] \+ occ\['i'\]\[12\] − 1 = 1 \+ 4 − 1 = 4: 4 'i's in L down to row 11 \(included\)\. Each arrow is the LF-mapping/, i);
eq([frames[i].board.range, frames[i].board.lf, frames[i].occ.cols], [{ sp: 1, ep: 4 }, [{ from: 0, to: 1 }, { from: 7, to: 2 }, { from: 10, to: 3 }, { from: 11, to: 4 }], { 0: 'sp', 12: 'ep+1' }], 'the ep line: the range moves, LF arrows from L to F (Q16)');
eq([frames[i].steps, frames[i].lookups], [1, 3], 'three lookups a step (Q6)');
i = at(/^Rows 10\.\.11 start with "ssi": 2 rows\. Every row in the range grew: none was lost\.$/, i);
eq([frames[i].board.pre, frames[i].pattern.done], [{ len: 3 }, [3, 2, 1]], 'the pattern found so far is framed in every row (Q2)');
i = at(/^All of "issi" is searched: rows 3\.\.4, multiplicity ep − sp \+ 1 = 2\. Row 4: SA\[4\] = 1, a match at text index 1\.$/, i);
eq([tagged(frames[i].board.saTags, 'rep'), tagged(frames[i].board.saTags, 'now'), frames[i].board.under], [[3], [4], [{ a: 4, b: 7, now: false }, { a: 1, b: 4, now: true }]], 'the report: SA blue, the match underlined in the text (Q18)');
i = at(/^bwt_search\("issi"\) found 2 matches at 4, 1 \(row order; in text order 1, 4\) with 4 steps and 12 lookups; a naive search makes 15 compares\.$/, i);
eq([frames[i].mult, frames[i].naive, rules(frames[i])], [2, 15, '✓✓✓✓'], 'the payoff, and every rule kept');

// The two ways to fail (Q17).
i = at(/^sp = 8 > ep = 7: no 'p' in L\[10\.\.11\], so "pss" is not in the text\. Return \[\]\.$/, i);
eq([frames[i].board.marks, frames[i].pattern.bad, tagged(frames[i].board.lTags, 'noc'), frames[i].card.empty], [{ sp2: 8, ep2: 7, bad: true }, 0, [10, 11], true], 'an empty range: sp′ below ep′, both red');
i = at(/^'x' is not in rank: no row of M starts with 'x', so "xis" is not in the text\. Return \[\]\.$/, i);
eq([frames[i].rank.ghost, frames[i].card, frames[i].board.range], ['x', { absent: true, c: 'x' }, null], 'a character not in the text: a red ghost in rank');

// The whole text, a pattern longer than it, the empty pattern.
at(/^bwt_search\("mississippi"\) found 1 match at 0 with 11 steps and 33 lookups; a naive search makes 11 compares\.$/, i);
at(/^sp = 2 > ep = 1: no 'i' in L\[1\.\.4\], so "ii" is not in the text\. Return \[\]\.$/, i);
at(/^bwt_search\("mississippii"\) found no match with 2 steps and 6 lookups; a naive search makes no compare: the pattern is longer than the text\.$/, i);
at(/^The pattern is empty: every row would match it, so the code rejects it\.$/, i);
at(/^The empty pattern is rejected: ValueError/, i);

/* ---------- broken code breaks its rule (Q25) ---------- */

const broken = (a, b) => { assert.ok(code.includes(a), `the default code has ${a}`); return play(code.replace(a, b)); };
let p = broken('        text_bwt += new_text[p - 1]', '        text_bwt += new_text[p]');
eq([p.bad(1), p.bad(2), p.bad(3), p.bad(4)], [undefined, 'the BWT is "$iiiimppssss", column L of M is "ipssm$pissii"', undefined, 'returned [], a naive search finds [1,4]'], 'L taken from p, not p − 1: rules 2 and 4');
eq(cells(p)[0], 'index "mississi…" bad', 'the index cell is red');

p = broken('        ep = rank[character] + no_of_occurrences[character][ep + 1] - 1', '        ep = rank[character] + no_of_occurrences[character][ep] - 1');
eq([p.bad(1), p.bad(2), p.bad(3), p.bad(4)], [undefined, undefined, undefined, 'returned [], a naive search finds [1,4]'], 'ep exclusive: rule 4');
ok(p.says(/^ep = rank\['i'\] \+ occ\['i'\]\[12\] − 1 = 1 \+ 4 − 1 = 4: .* The rule gives 4; the code gets 3\.$/), 'the caption names what the code got');

p = broken('        rank[character] = total\n        total += counts[character]', '        total += counts[character]\n        rank[character] = total');
eq([p.bad(1), p.bad(2), p.bad(3), p.bad(4)], [undefined, undefined, 'rank does not match the BWT', 'raised IndexError, a naive search finds [1,4]'], 'rank off by one: rules 3 and 4');
ok(p.says(/is out of range: occ has columns 0\.\.12/) && /raised IndexError/.test(last(p).banner || ''), 'the read out of range, and the banner');

p = broken('    for i in range(len(pattern) - 1, -1, -1):', '    for i in range(len(pattern)):');
eq([p.bad(1), p.bad(2), p.bad(3), p.bad(4)], [undefined, undefined, undefined, 'returned [], a naive search finds [5]'], 'a forward search: rule 4');

/* ---------- other code (Q8, Q21, Q23) ---------- */

// No builders, other names: the pane reads L off occ and inverts it.
p = play(`def find(pat, R, occ, sa):
    lo, hi = 0, len(sa) - 1
    for j in range(len(pat) - 1, -1, -1):
        ch = pat[j]
        if ch not in R:
            return []
        lo = R[ch] + occ[ch][lo]
        hi = R[ch] + occ[ch][hi + 1] - 1
        if lo > hi:
            return []
    out = []
    for r in range(lo, hi + 1):
        out.append(sa[r])
    return out

t = "banana$"
sa = sorted(range(len(t)), key=lambda k: t[k:])
L = "".join(t[k - 1] for k in sa)
R = {}
total = 0
for c in sorted(set(L)):
    R[c] = total
    total += L.count(c)
occ = {c: [0] * (len(L) + 1) for c in set(L)}
for k, x in enumerate(L):
    for c in occ:
        occ[c][k + 1] = occ[c][k] + (1 if c == x else 0)
print(find("ana", R, occ, sa))
`);
eq([p.F.runs[0].ix.text, p.F.runs[0].ix.calls.length, trail(p.F.runs[0])], ['banana', 0, 'a:[1,3] n:[5,6] a:[2,3]'], 'the text back from occ, the same steps');
eq(rules(last(p)), '–––✓', 'rules 1-3 not judged, rule 4 kept');
ok(p.says(/The pane finds no builder calls: it takes the tables the search gets, reads L off occ, and inverts it to get the text\.$/), 'and says so');

// A long text: rows cut to F, the prefix, "…" and L (Q23); past 98 characters, not drawn.
const text = 'abracadabra'.repeat(3);
p = play(code.replace('text = "mississippi"', `text = "${text}"`));
const b = p.frames.find((f) => f.phase === 'pick').board;
eq([b.N, b.cut], [34, true], 'a text of 33 characters is cut');
p = play(code.replace('text = "mississippi"', `text = "${'ab'.repeat(50)}"`));
ok(p.F.runs[0].ix.long && p.says(/a text longer than 98 characters is not drawn/), 'a text of 100 is not drawn');

ok(/sp = rank\[c\] \+ occ\[c\]\[sp\] and ep = rank\[c\] \+ occ\[c\]\[ep \+ 1\] - 1/.test(facts.NEEDS), 'what it needs');
eq(play('x = 1\n').F, null, 'plain code');
for (const [id, other] of Object.entries(DSA_DEFAULT_CODE)) if (id !== ID) eq(facts.scan(other), null, `${id} is not BWT`);

// The helpers the pane trusts.
eq(facts.invert('ipssm$pissii'), 'mississippi', 'invert L');
eq(facts.lOf(facts.occOf('lo$oogg')), 'lo$oogg', 'L back off occ');
eq(facts.truthOf('googol').sa, [6, 3, 0, 5, 2, 4, 1], 'the lecture\'s googol');

console.log(`bwt sim: ok — ${checks} checks`);
