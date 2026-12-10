# Z-Algorithm visualiser — design (2026-12-10)

Grilled 2026-12-10, Q1–Q17, all answered "yes, recommended". Mode id
`pattern-matching.z-algorithm` (Pattern Matching → Z-Algorithm), made `ready` by this
design, and with it the `pattern-matching` family (Q13). The default code is that entry in
`src/defaultCode.js`: Gusfield's Z-algorithm with its four cases written out, run on
`"aabaabaaa"` (every case, in order), `"a"` and `""`, and `z_search`, which runs it on
`pattern + "$" + text`.

## Intent

Show why the Z-algorithm is linear: the Z-box is a copy of the prefix, so a position inside
it can read its answer from its mirror k' (cases 2a and 2b, no compares). It only compares
from scratch outside the box (case 1) or past its right edge (case 2c). And show how one
Z-array finds a pattern in a text.

## Non-goals (v1)

- Code that grows the box instead of Z[k], such as `while r < n and s[r - l] == s[r]: r += 1`
  then `z[i] = r - l` (the GeeksforGeeks form, Q16): the pane says what it looks for.
- A general pattern-matching framework (Q8). What Boyer-Moore and BWT will share is taken
  out of these files when they are built.

## Where it lives (Q8)

`src/panels/patterns/zFacts.js` (pure) and `zAlgorithm.js` (drawing), drawn by the generic
recursion pane renderer (`recursionPane.js`): it already has the strip of runs, caption,
rules, banner, legend and a list stage. `panes.js` gives the mode its own entry, matched by
mode id. When the code is not recognised, the tab shows what the pane looks for.

## Pane parts

1. **Every call is a run (Q1, Q15).** A strip cell per `z_algorithm` call (its string);
   clicking one jumps to its start.
2. **The string and its Z-array (Q2).** A row of characters with their index, and the Z
   row under it, filled in as each value is set. Z[0] is `—` (Q11). Values not computed
   yet are blank. Clicking a Z value jumps to the step that set it (Q15).
3. **The Z-box and its prefix copy (Q2; frames F1–F9).** A solid yellow frame round the
   characters `[l, r]`, 3px out, and a dashed fainter one 6px out round `[0, r − l]`, the
   prefix it copies: where they overlap both lines show, as that part of the string is its
   own copy. Label tabs on their top edge, the box's at the right, the prefix's at the left
   a lane higher, so they never collide. The Z row is not framed. Markers `k` (blue) and,
   inside the box, `k'` (purple).
4. **Compares (Q3).** One step per compare: a link between `pattern[j]` and
   `pattern[k + j]`, green on a match, red on a mismatch; the match so far is tinted.
   In cases 2a/2b a dashed link from Z[k'] to Z[k] shows the copy.
5. **The cases (Q4).** A row of the four cases with how often each was used, the current one
   lit.
6. **Linear time (Q5).** Counters: compares so far, the compares a naive scan makes on the
   same string, and the case tally.
7. **Edge calls (Q6).** `""`: nothing to compute. `"a"`: only Z[0], which is undefined.
8. **Pattern matching (Q12).** A string with exactly one `$` is drawn as pattern | `$` |
   text, m = the index of `$`. A Z value equal to m is a match, marked with its text index
   (k − m − 1); the matches are listed when the call ends.

## Colours: one channel per mark (frames F2, F7, F8)

Re-grilled 2026-12-10 (F1–F9, all "yes, recommended"): the Z-box sits on the characters,
and no two marks share a channel, so overlaps never fight.

| Channel | Marks |
|---|---|
| Frame outside the cells | Z-box (solid yellow), its prefix copy (dashed yellow) |
| Cell border + glow | the pair compared now: green match, red mismatch |
| Cell fill | match so far (green) > copy / mirror (purple) > pattern found (cyan) |
| Text | pattern characters blue, `$` grey |

Yellow is the Z-box's alone: `k`, the Z[k] being worked on, its header chip and the
current case are blue. The amber "now" cell of the calls strip is shared with every
recursion mode and stays.

## Captions (Q4)

Each step's caption names the case with the actual numbers: k outside the box (case 1),
or its mirror k', the box left from k (remaining) and how Z[k'] compares with it. A compare
says what it compares and why it stops (mismatch, `$`, end of string). A new box says how
far it reaches. The end of a call gives the compares against naive, and the matches.

## Rules (Q10)

1. Z[k] is right: each finished Z[k] against the Z-array the pane works out itself; a
   wrong one is red with "expected …".
2. The Z-box reaches furthest right: at the start of each k, r is the furthest any match
   so far reaches (inclusive or exclusive r, as the code writes it).

## Other code (Q9)

`scan()` reads names from the code, not fixed ones: a `def` with `for <k> in range(1, …)`,
`<z>[<k>] += 1`, a `while` that compares `<s>[<z>[<k>]]`, and the box set from k
(`<l> = <k>`, `<r> = <k> + <z>[<k>] - 1` or without `- 1` for an exclusive r, also as one
tuple assignment). The case is worked out from the values at the start of each k (Z[k'] and
remaining), not from the branch that runs, so the short form
`z[i] = min(r - i + 1, z[i - l])` gets the same captions.

## Known limits

- Strings longer than the pane holds show a window around k; brackets are cut at its edges.
- The tracer keeps the first 100 values of a list: longer strings are not drawn.
- Only `str` input (not a list of characters).
