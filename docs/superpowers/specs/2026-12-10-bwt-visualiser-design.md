# BWT pattern matching visualiser — design (2026-12-10)

Grilled 2026-12-10, Q1–Q29, all answered "yes, recommended". Mode id
`pattern-matching.bwt` (Pattern Matching → Burrows-Wheeler Transform), made `ready` by
this design. The default code is that entry in `src/defaultCode.js`. It follows the FIT3155
lab 4 pseudocode and the Week 3 slides, with 0-based indexes:

- `compute_suffix_array`: list `(suffix, index)`, sort, read the indexes off;
- `compute_bwt(text, suffix_array)`: `L[r] = new_text[SA[r] − 1]`, where p = 0 wraps to `$`;
- `compute_rank`: count L, then a running total (lab Q5);
- `compute_number_of_occurrences`: `occ[c][i]` = the c's in `L[0..i)`, with n + 1 columns,
  so `occ[c][ep + 1]` is the inclusive count (lab Q10);
- `bwt_search`: backward search, `sp = rank[c] + occ[c][sp]` and
  `ep = rank[c] + occ[c][ep + 1] − 1`, then SA lookup for the positions.

It indexes `"mississippi"` once, then searches `"issi"` (two overlapping matches, found in
row order), `"ssip"` (one), `"pss"` (sp > ep), `"xis"` (a character not in the text),
`"mississippi"` (the whole text), `"mississippii"` (longer than the text) and `""`
(rejected).

## Intent

Show why backward search works:

- The rows of M from sp to ep are exactly the rows that start with the part of the
  pattern searched so far.
- The c's in `L[sp..ep]` are the rows that can grow by c on the left. The LF-mapping
  sends each one to its row in F, so the new range is two table lookups away.
- The index is built once and every search reuses it.

Show the index being built too, each entry with the reason it gets its value. Set the
lookups against a naive search of the same text.

## Non-goals (v1, Q29)

- Inverting a BWT back into its text (lab Q3). The pane does invert L internally, but only
  to recover the text when it finds no builders.
- Faster suffix-array builders (prefix doubling, Ukkonen).
- Code that indexes from 1, as the lecture's pseudocode does. It is still traced and
  checked against rule 4; only its captions may not fit.
- A shared pattern-matching kit. The Boyer-Moore spec planned one for when a third mode
  needs it, but BWT draws a matrix, not a pattern under a text, and shares only `esc`. So
  `bwt.js` keeps its own helpers and `bwt-` CSS, which follows the Boyer-Moore channels.

## Where it lives (Q9)

`src/panels/patterns/bwtFacts.js` (pure) and `bwt.js` (drawing), drawn by the generic
recursion pane renderer (`recursionPane.js`). `panes.js` gives the mode its own entry,
`BWT`, matched by mode id. When the code is not recognised, the tab shows `NEEDS`.

## Pane parts

1. **Strip (Q5, Q20).** The first cell is "index", covering the builder calls. After it
   comes one cell per `bwt_search` call, with its result (`at 4,1`, `none`, `rejected`). An
   index whose rules fail, or a search whose result differs from a naive search, turns
   red. The tab opens on the index.
2. **Layout (Q26).**
   - Top: the pattern, with pointer `i`. Searched characters are green, the current one
     yellow (red when it fails), and the rest grey.
   - Left: `new_text` with its index, then M as `row | SA | F … L`, with sp/ep markers in a
     gutter.
   - Right: the card, then rank (and counts while rank is built), then occ.
   - On narrow screens the right column drops below.
3. **The suffix array (Q10, Q11).**
   - The list grows one suffix per append, in text order. Only the suffix is shown, and
     its span in `new_text` is tinted.
   - On `.sort()` the rows slide into sorted order. Rows are keyed by where their suffix
     starts, so the CSS `top` transition moves each one.
   - The SA column then fills one cell per append.
4. **The BWT (Q11, Q12).** The rows become full rotations, with the wrapped part dimmer.
   For each row, an arrow runs from `new_text[p − 1]` to the L cell, and the cell fills in.
   At p = 0 the arrow comes from `$`, and the caption explains Python's −1.
5. **Rank (Q13).** Step 1 outlines each L cell as it is counted, and `counts[c]` flashes.
   Step 2 draws each character's block of rows in F in the gutter, with its first row
   (`rank[c]`) labelled.
6. **Occurrences (Q14).** L sits above the grid, between columns i and i + 1. Each carry
   marks the cell written and the cell it comes from (dashed). Each count outlines L[i]
   and flashes the cell. The caption explains the extra column n once.
7. **The print loop (Q19).** The finished matrix stays on screen with the printed row
   lit. It is found as a module-level `for X in range(len(Y))` where Y is the suffix array.
8. **A search step (Q15, Q16).**
   - The pick lines: the c's in the old `L[sp..ep]` turn yellow, and the others dim.
   - The sp line: the old range turns dashed, an `sp′` marker appears, and the card shows
     the sp formula with its numbers. occ's column sp is labelled "sp".
   - The ep line: the range moves to the new rows. LF arrows run from each yellow L cell
     to its F row (`rank[c] + occ[c][r]`). The card adds the ep formula. occ's column
     ep + 1 is labelled "ep+1".
   - The check line: the new range, with a green frame over the pattern found so far in
     every row.
   The header chips show sp, ep and i as the code holds them after the line.
9. **Failures (Q17).**
   - **Not in rank:** a red ghost cell `c ?` in the rank table, with the card "not in rank
     → []".
   - **Empty range:** `sp′` lands below `ep′`, both red. The old L slice is outlined red,
     since it holds no c.
   In both, the pattern character turns red.
10. **The report (Q18).** The card shows `ep − sp + 1`. On each append, the row's SA cell
    turns blue and the match is underlined in `new_text`. The closing caption gives the
    positions in row order and in text order.
11. **Each search starts clean (Q28).** Its range is every row, and its pattern row is
    new.

## Counters (Q6)

Search steps, table lookups (three per step: `rank[c]`, `occ[c][sp]`, `occ[c][ep + 1]`),
the matches once known, and the compares a naive search makes on the same text.

## Colours (Q22)

| Channel | What it shows |
|---|---|
| Fill | the range (pale blue); the c's in L (yellow); failure (red) |
| Frame | the pattern found so far (green) |
| Bold | the F and L columns |
| Underline | a match in the text (green) |
| Tables | cells being read are blue; cells just written flash yellow |

## Motion (Q27)

Rows slide on the sort. The range tint, the prefix frame and the sp/ep markers slide
between steps, and arrows fade in. All of it uses the shared `--tp-anim` timing, so with
reduced motion on everything jumps straight to place.

## Rules (Q7, Q24)

1. The suffix array is sorted, judged when its builder returns.
2. The BWT is column L of M, judged when its builder returns.
3. rank and occ match the BWT. This is judged against the code's own BWT, so a wrong
   BWT fails rule 2 only.
4. Each result equals a naive search, judged when each search returns. A search on a real
   pattern that raises fails it too.

When the pane finds no builders, rules 1–3 stay "–".

## Other code (Q8, Q21)

`scan` finds the search by its shape: a loop whose body has `SP = R[C] + O[C][SP]` and
`EP = R[C] + O[C][EP (+ 1)] (− 1)`. C is `P[I]` written in, or a variable set from it.
The other names come from there:

- the loop line;
- `C not in R`, which marks the absent check;
- `SP > EP`, which marks the empty check;
- `OCC.append(SA[…])`, which marks the report.

Builders are found by value, not by name. Each search's rank, occ and suffix-array
arguments are matched to the calls that returned them, and the BWT is the string those
were built from. The text comes from the suffix-array builder's argument. With no
builders, the pane reads L off occ (the c whose count rises at i + 1) and inverts it with
the LF-mapping.

If the code's sp or ep differs from the rule, the caption says "the rule gives X; the code
gets Y". When a range runs past the table, the caption says so, and the drawing is clamped
to the board.

## Known limits (Q23)

- Full rotations are drawn up to n = 24. Above that, each row shows F, the matched prefix
  (at least 4 columns), "…" and L.
- The tracer keeps 100 values of a list, and occ has n + 2. So a text longer than 98
  characters is not drawn, and the caption says why.
- `str` text and patterns only.
- Captions for the builders follow the default code's shape: carry and count lines in
  occ, counts then total in rank. Other builders still show the table filling, with
  generic captions.

## Tests

`tests/bwt.sim.mjs` replays the default trace and checks:

- the index built step by step: the list, the sort by key, the SA fill, the BWT arrows
  and the wrap, the count and total steps of rank, and occ's carries and counts;
- each rule as it becomes judged;
- the ranges of every search;
- the sp line, the ep line with its LF arrows, the prefix frame, the report, both
  failures, and the edge calls.

It also checks:

- **Four broken versions:**
  - `new_text[p]`: rules 2 and 4;
  - `occ[c][ep]`: rule 4;
  - rank off by one: rules 3 and 4, through an IndexError;
  - a forward loop: rule 4.
- **Inline tables under other names:** the text is recovered and the rules read `–––✓`.
- **Text length:** a 33-character text is cut, and a 100-character one is not drawn.
- **No false positives:** no other default code scans as BWT.

`tests/mode-switch.e2e.mjs` checks that the mode shows one pane tab.

## Focus fit and grid tables (2026-12-10, second grilling)

In Focus the pane kept its normal size: `bwt.js` draws at fixed pixel sizes, so a bigger
window only added empty space. Grilled as Q1–Q19, all answered "yes, recommended".

- **One zoom (Q1, Q2, Q12).** One CSS `zoom` applies to the pattern row and the stage
  (matrix, arrows, card, rank, occ). It grows whenever there is room, in Focus or in a big
  normal view, with no Focus-only code. Text is laid out again at the new size, so it
  stays sharp, and the fixed geometry of `bwt.js` is unchanged. BWT only.
- **Fitted once per run (Q3, Q18).** `bwtFacts.analyse` gives `F.fit = {N, s}`: the largest
  index of the run and its alphabet. `zoomFor` works the zoom out from fixed sizes, not by
  measuring, so it stays put from step to step. It refits only when the room changes
  (a resize, or Focus on or off), and jumps straight there.
- **What must fit (Q4, Q14, Q15).** The largest view must fit in the room under the strip:
  M with `new_text` above it, beside the right column (the card beside rank, or above it,
  then occ). Both ways are tried and the larger zoom wins. The zoom is ×1 to ×2. It stays
  ×1 when they cannot sit side by side, or when M is too tall, and then M scrolls as
  before. The room is the track's height less whatever overflows the pane, so the zoom
  does not feed back into the measure.
- **Height (Q5).** M's scroll box takes the height left under the pattern row, never less
  than the old 470px. The pattern row takes no space for the empty pattern.
- **Grids (Q6–Q9).** rank, counts and occ are ruled tables (`border-collapse`), with 13px
  numbers and no box around each one. In occ:
  - zeros are faint;
  - where the count rises (`L[k − 1]` is c) the cell has a pale slate tint, so each row
    is a staircase;
  - reads and writes fill and outline the whole cell;
  - L sits on the line between columns;
  - the index row keeps room for `sp` and `ep+1` above its numbers, so it never changes
    height.
  The grid sizes are in both `style.css` and `bwt.js` (`GR`, `GC`, `GN`, `GON`, `GHEAD`,
  `CARDW`, `CARDH`, `PATH`). Change them together.
- **Wide occ (Q16).** occ scrolls sideways, and each step keeps its read and written
  columns in view.
- **Caption (Q10, Q11).** The caption is 15px in Focus. No zoom buttons.
- **Measured.** The default zooms ×1.3 in a 1918×768 Focus and ×1.4 in 1400×900. Every
  one of its 595 steps fits without overflow at both sizes. A 33-character text stays ×1.
- **Tests (Q13).** `tests/mode-switch.e2e.mjs` checks the BWT stage in Focus: zoom above
  ×1, every row of M without scrolling, occ a ruled grid. `tests/bwt.sim.mjs` checks
  `fit`.
