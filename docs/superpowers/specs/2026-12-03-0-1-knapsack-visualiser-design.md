# 0/1 knapsack visualiser — design (2026-12-03)

Goal: animate `DSA_DEFAULT_CODE['dynamic-programming.0-1-knapsack']` so a
learner sees the 2D table fill row by row: row `i` decides item `i − 1`, each
cell `max_value[i][c]` picks the better of leaving the item out (the cell
above) or putting it in (its value plus the row above, `w` columns left). Then
the walk back up the rows lists the items. Every step names the line that just
ran (`L27 if take > skip:`) before its caption, so the learner can tie each
change in the table to the code.

The template's two calls cover every case:

- `knapsack_01([2, 3, 4], [3, 4, 5], 7)` → `(9, [1, 2])`: too-heavy cells
  (copied from above); take wins; skip wins (row 3, c = 5: 5 vs 7); the bag
  fills exactly; the best-per-unit item #0 is left out; greedy wrong at 3, 4,
  6, 7; unbounded would get 10. 21 cells = 3 × 7 (6 too heavy, take won 14,
  skip won 1, 0 ties).
- `knapsack_01([2, 3, 5], [4, 5, 5], 9)` → `(10, [1, 2])`: a tie (row 3,
  c = 7: 9 vs 9, item left out); skip wins at c = 5 and 6; the walk ends with 1
  unit empty; greedy wrong at 3, 4, 8, 9; unbounded gets 17. 27 cells (7 too
  heavy, take won 17, skip won 2, 1 tie).

## Architecture (Q1)

`src/panels/k01Facts.js` (`NEEDS`, `scan`, `legend`, `analyse`), registered in
`dps.js`; the mode is `ready`. The generic DP pane gained a grid mode: a frame
with `grid` (rows × columns, tags keyed `'r,k'`, arrows between cells, hover
chains and recurrences, writes, focus) is drawn by `renderGrid` in
`dpPane.js`; any frame may carry `ran: { line, text }`, shown as a code chip
before the caption. The contract (`dpFacts.js`) gained `grid`, `ran` and the
`up` / `changed` tags, with `checkGrid` validating them.

The 1D rolling array (counting down) is not a grid: `k01Facts.scan` hands it to
`knapFacts` and `analyse` calls `knapFacts.analyse(steps, s, { zeroOne: true })`,
which judges it as 0/1 (0/1 reference answer, greedy each item once, chains
walked back through the pass ladder, the unbounded answer as contrast, and a
warning when the loop counts up).

## Decisions

- **Q2 grid**: row labels are coloured item cards `#k w v` (row 0 = "no
  items"); capacity columns with a header; current cell outlined; the skip
  source (above) and the take source (row above, w left) shaded.
- **Q3 arrows**: a vertical `skip` arrow and a diagonal `#k +v` arrow in the
  item's colour; winner green, loser faded, tie yellow. Only the live decision,
  plus hover chains. Rows sit 18px apart so arrows and labels run in the gaps.
- **Q4 tray**: skip and take cards with badges (take wins / skip wins / tie:
  item left out / too heavy: w > c, struck).
- **Q5 recurrence**: `max_value[3][5] = max(skip max_value[2][5]=7, take
  5+max_value[2][1]=5) = 7`, frozen per cell for hover.
- **Q6 cell chips**: `#k` in the item hue where the item went in, `↓` where it
  was too heavy.
- **Q7 row done**: the cells this item raised are outlined, with a caption.
- **Q8 walk back**: a compare step and a decide step per row (`9 ≠ 7: #2 was
  taken — move up a row and 4 columns left` / `0 = 0: #0 was left out — move
  straight up`); path arrows (vertical = left out, diagonal = taken); a taken
  tray with weight / value ✓; hover any cell for its own walk back.
- **Q9 contrasts**: greedy row (best value per unit, each item once) at the
  end; the unbounded answer as verdict text.
- **Q10 shapes**: the template with any names; the user's original (`memo`,
  `max()` one-liner, `else` copy, no walk back: items found by walking back the
  table); capacity-outer 2D (column-done captions, Q17); the 1D array counting
  down (drawn in 1D with a ladder, Q16). Refused: memoised recursion.
- **Q11 warnings**: take reads its own row (red arrow, "this computes
  unbounded"); the 1D loop counting up; no `w > c` check (negative index wraps);
  no `else` copy (too-heavy cells stay 0); `range(1, capacity)`; a wrong answer
  vs a brute-force reference. Note: `>=` takes the item on a tie.
- **Q12 badges**: row / phase, call, items, capacity, cells, too heavy, take
  won, skip won, ties, work.
- **Q13 verdict**: answer, items, weight / value ✓ (✗ when they do not add
  up), unused space, last row, work n × C, items never taken, "best per unit
  yet left out", greedy mismatches, the unbounded answer and why row i − 1
  stops reuse.
- **Q14 long capacities**: column windowing keeps the live cell and both arrow
  ends in view; arrows to hidden columns start at the edge.
- **Guide**: every frame's `ran` chip names the line just run.

## Tests

`node tests/k01.sim.mjs` (`--dump` for one caption per step): scan, both
tables, row labels and cell chips, work totals, every "What to watch" case as a
caption, the `ran` chip, per-frame arrow / tag / tray checks, frozen
recurrences, row-done outlines, the walk path, hover chains, the greedy row;
the original one-liner, capacity-outer, the 1D rolling array; each broken
variant and the `>=` note; refusals, and that no other facts module claims the
code (or this one theirs). `tests/knap.sim.mjs` still covers the unbounded
mode of `knapFacts`.
