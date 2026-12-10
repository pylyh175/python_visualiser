// Z-algorithm sim (2026-12-10 Z-algorithm design): runs runner.py on the default code with
// CPython, replays the trace through the pure facts module, and checks the moments the
// animation must show: every case with its numbers, the compares against naive, and the
// matches of z_search. Broken code must break the rule it breaks; the short form must be
// found with the same cases, and other code must not.
//   node tests/zalgorithm.sim.mjs          → assertions
//   node tests/zalgorithm.sim.mjs --dump   → one caption per step
import assert from 'node:assert/strict';
import { DSA_DEFAULT_CODE } from '../src/defaultCode.js';
import { dsaEntryById } from '../src/config.js';
import * as facts from '../src/panels/patterns/zFacts.js';
import mode from '../src/panels/patterns/zAlgorithm.js';
import { play as playMode } from './recursionKit.mjs';

const ID = 'pattern-matching.z-algorithm';
const play = (code) => playMode(facts, code);
const code = DSA_DEFAULT_CODE[ID].replace(/\r\n/g, '\n');
const { t, F, frames, caps } = play(code);
assert.equal(t.error, null, 'default code runs cleanly');

if (process.argv.includes('--dump')) {
  caps.forEach((c, i) => { if (c !== caps[i - 1]) console.log(String(i).padStart(4), `L${t.steps[i].line}`, c); });
  process.exit(0);
}

let checks = 0;
const ok = (cond, msg) => { assert.ok(cond, msg); checks++; };
const eq = (a, b, msg) => { assert.deepEqual(a, b, msg); checks++; };
const at = (re, from = 0) => { const i = caps.findIndex((c, k) => k >= from && re.test(c)); assert.ok(i >= 0, `caption ${re}`); checks++; return i; };
const rules = (f) => f.rules.map((r) => (r.ok === null ? '–' : r.ok ? '✓' : '✗')).join('');
const zrow = (f) => f.zs.map((z) => z.text).join(' ');
const tagged = (f, tag) => f.chars.filter((c) => c.tags.includes(tag)).map((c) => c.idx);
const last = (p) => p.frames.at(-1);
const casesOf = (p, k = 0) => p.F.runs[k].ks.map((r) => r.case).join(' ');

eq([dsaEntryById(ID).status, dsaEntryById('pattern-matching').status], ['ready', 'ready'], 'the mode and its family are ready (Q13)');
for (const f of frames) ok(!/undefined|NaN|\[object/.test(mode.header(f) + mode.counters(f).join()), `header ${mode.header(f)}`);

// Every call is a run (Q1): the cases of "aabaabaaa" come in order, one each at least.
eq(F.runs.map((r) => r.str), ['aabaabaaa', 'a', '', 'aba$abacabacabad', 'abd$abacabacabad'], 'one run per call');
eq(casesOf({ F }), '1 1 1 2a 2a 2b 2c 2c', 'every case, in order');

// Case 1: compare from scratch, one step per compare (Q3).
let i = at(/^k = 1, and there is no Z-box yet: nothing is known about k\. Case 1: compare from scratch, pattern\[0…\] with pattern\[1…\]\.$/);
i = at(/^Compare pattern\[0\] 'a' with pattern\[1\] 'a': match\.$/, i);
eq([frames[i].link, tagged(frames[i], 'ok')], [{ a: 0, b: 1, kind: 'ok', label: '=' }, [0, 1]], 'the pair compared is linked');
i = at(/^Compare pattern\[1\] 'a' with pattern\[2\] 'b': mismatch, stop\. Z\[1\] = 1\.$/, i);
eq([frames[i].link.kind, tagged(frames[i], 'mrun'), tagged(frames[i], 'mpre')], ['bad', [1], [0]], 'the match so far is tinted');
i = at(/^Case 1 done: Z\[2\] = 0, no match, so the Z-box stays \[1, 1\]\.$/);
i = at(/^Z\[3\] = 5 reaches index 7, past r = 1: the Z-box is now \[3, 7\]\.$/);

// Case 2a: inside the box, copied from the mirror (Q2, Q4).
i = at(/^k = 4 is inside the Z-box \[3, 7\]: its mirror is k' = 4 − 3 = 1, and 4 characters of the box are left \(remaining\)\. Case 2a: Z\[k'\] = Z\[1\] = 1 < 4/);
eq([frames[i].box, frames[i].k, frames[i].kp, frames[i].now, frames[i].link, tagged(frames[i], 'copy'), tagged(frames[i], 'mirror')],
  [{ l: 3, r: 7 }, 4, 1, '2a', { a: 1, b: 4, kind: 'copy', label: 'Z[1] → Z[4]' }, [4, 5, 6, 7], [1, 2, 3, 4]], 'the box, its copy, k and k\'');
ok(frames[i].zs[1].tags.includes('src') && frames[i].zs[4].tags.includes('now'), 'Z[k\'] is the source, Z[k] the one set');
eq(frames[i].tally, { 1: 3, '2a': 1, '2b': 0, '2c': 0 }, 'the case tally');

// Case 2b: cut at the box edge, and why.
i = at(/^k = 6 .* Case 2b: Z\[3\] = 5 > 2, it runs past the box, but the box ends at 7, as pattern\[8\] 'a' ≠ pattern\[5\] 'b'\. So Z\[6\] = 2, no compares\.$/);
// Case 2c: compares past the box, and once with nothing past it.
i = at(/^k = 7 .* Case 2c: Z\[4\] = 1 = remaining, the match reaches the box edge and past 7 nothing is known\. Keep 1, then compare on from pattern\[8\]\.$/);
i = at(/^Past the box: compare pattern\[1\] 'a' with pattern\[8\] 'a': match\.$/, i);
i = at(/^k \+ Z\[7\] = 9 is past the end of the string: stop, Z\[7\] = 2\.$/, i);
eq(frames[i].link, null, 'nothing to link past the end');
i = at(/^The match at 7 reaches 8: the Z-box moves to \[7, 8\]\.$/, i);
i = at(/^Case 2c done: the match grew past the box, Z\[7\] = 2\.$/, i);
i = at(/^k = 8 .* Keep 1, then the string ends: nothing to compare\.$/, i);
i = at(/^Case 2c done: nothing more matched, Z\[8\] = 1\.$/, i);

// The end of the call: the Z row, compares against naive (Q5), rules all kept.
i = at(/^Z of "aabaabaaa" done in 10 compares; comparing from scratch at every k takes 18\.$/);
eq([zrow(frames[i]), frames[i].compares, frames[i].naive, rules(frames[i])], ['— 1 0 5 1 0 2 2 1', 10, 18, '✓✓'], 'the Z-array, 10 compares against 18');
ok(frames[i].zs.slice(1).every((z) => Number.isInteger(z.step) && z.step > 0), 'each Z value jumps to the step that set it (Q15)');
ok(frames.every((f) => !f.rules.some((r) => r.ok === false)), 'the default code breaks no rule');

// Edge calls (Q6).
at(/^One character: only Z\[0\], which has no value \(the whole string matches itself\)\. Nothing to compute\.$/);
at(/^The string is empty: there is nothing to compute, so Z is \[\]\.$/);

// z_search (Q12): pattern | $ | text, Z = m is a match.
i = at(/^Next: the Z-array of "aba\$abacabacabad", 16 characters\. It is pattern "aba" \+ "\$" \+ text: Z\[k\] = 3 means the whole pattern starts at k\.$/);
eq([tagged(frames[i], 'pat'), tagged(frames[i], 'sep')], [[0, 1, 2], [3]], 'pattern and $');
i = at(/^Compare pattern\[1\] 'b' with pattern\[3\] '\$': mismatch, stop\. Z\[2\] = 1\. "\$" is in neither pattern nor text, so no match runs past it\.$/, i);
i = at(/Z = 3 at k = 4, 8, 12: "aba" is at text index 0, 4, 8\.$/, i);
eq([frames[i].hits, tagged(frames[i], 'hit')], [[0, 4, 8], [4, 5, 6, 8, 9, 10, 12, 13, 14]], 'the matches, in text indexes');
at(/No Z value is 3: "abd" is not in the text\.$/);
eq(F.runs[4].ks.filter((r) => r.z === 3).length, 0, '"abd" is not there');

// The strip: one cell per call.
eq(last({ frames }).strip.cells.map((c) => `${c.text} ${c.sub} ${c.state}`),
  ['"aabaabaaa" Z done taken', '"a" edge taken', '"" edge taken', '"aba$abacabac…" 3 matches taken', '"abd$abacabac…" 0 matches taken'], 'the calls');

/* ---------- broken code breaks its rule (Q10) ---------- */

let p = play(code.replace("elif z_array[k_prime] > remaining:\n                # Case 2b: the match at k_prime runs past the box, but the box stopped at r_box\n                # because pattern[r_box + 1] differs. So the match at k stops at r_box too.\n                z_array[k] = remaining",
  'elif z_array[k_prime] > remaining:\n                z_array[k] = z_array[k_prime]'));
eq(p.bad(1), 'Z[6] = 5, expected 2', '2b that copies instead of cutting');
ok(p.says(/But Z\[6\] is 5, and should be 2\.$/), 'the end of the call says so');
eq(last(p).strip.cells[0].state, 'bad', 'and its strip cell is red');

p = play(code.replace('                l_box = k                     # the match at k reaches r_box or further:\n', ''));
eq(p.bad(2), 'at k = 8 the Z-box should reach 8, it is [3, 8]', '2c that forgets to move l');

/* ---------- other code ---------- */

// The short form, exclusive r (Q9): the same cases, from the values.
p = play(`def z_function(s):
    n = len(s)
    z = [0] * n
    l, r = 0, 0
    for i in range(1, n):
        if i < r:
            z[i] = min(r - i, z[i - l])
        while i + z[i] < n and s[z[i]] == s[i + z[i]]:
            z[i] += 1
        if i + z[i] > r:
            l, r = i, i + z[i]
    return z

print(z_function("aabaabaaa"))
`);
eq([casesOf(p), p.F.s.excl, rules(last(p)), zrow(last(p))], ['1 1 1 2a 2a 2b 2c 2c', true, '✓✓', '— 1 0 5 1 0 2 2 1'], 'the short form, with exclusive r');
ok(p.says(/^k = 6 .* Case 2b: Z\[3\] = 5 > 2/), 'its case 2b');

p = play(`def zarr(text):
    z = [0] * len(text)
    l = r = 0
    for k in range(1, len(text)):
        if k <= r:
            z[k] = min(r - k + 1, z[k - l])
        while k + z[k] < len(text) and text[z[k]] == text[k + z[k]]:
            z[k] = z[k] + 1
        if k + z[k] - 1 > r:
            l = k
            r = k + z[k] - 1
    return z

zarr("abacabacabad")
`);
eq([p.F.s.S, p.F.s.excl, rules(last(p)), casesOf(p)], ['text', false, '✓✓', '1 1 1 1 2a 2a 2a 2b 2a 2c 1'], 'another spelling, the user\'s first example');

// The GeeksforGeeks form grows the box, not Z[k] (Q16): not found, the pane says what it needs.
eq(facts.scan(`def getZarr(s):
    n = len(s)
    Z = [0] * n
    l, r, k = 0, 0, 0
    for i in range(1, n):
        if i > r:
            l, r = i, i
            while r < n and s[r - l] == s[r]:
                r += 1
            Z[i] = r - l
            r -= 1
        else:
            k = i - l
            if Z[k] < r - i + 1:
                Z[i] = Z[k]
            else:
                l = i
                while r < n and s[r - l] == s[r]:
                    r += 1
                Z[i] = r - l
                r -= 1
    return Z
`), null, 'the GfG form');
ok(/needs a function with for k in range\(1, n\)/.test(facts.NEEDS), 'what it needs');
eq(play('x = 1\n').F, null, 'plain code');
// Boyer-Moore builds its tables with a Z-algorithm of its own: that one is found.
eq(facts.scan(DSA_DEFAULT_CODE['pattern-matching.boyer-moore']).fn, 'z_algorithm', 'the Z-algorithm inside Boyer-Moore');
for (const [id, other] of Object.entries(DSA_DEFAULT_CODE)) if (id !== ID && id !== 'pattern-matching.boyer-moore') eq(facts.scan(other), null, `${id} is not a Z-algorithm`);

console.log(`zalgorithm sim: ok — ${checks} checks`);
