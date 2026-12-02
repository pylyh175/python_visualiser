# Bubble sort visualiser — design (2026-12-02)

Goal: animate `DSA_DEFAULT_CODE['sorting.bubble-sort']` so a learner sees
each neighbour comparison, each swap, the largest value sinking to the end of
every pass, and the early exit once a pass makes no swaps.

Files: `src/panels/bubbleFacts.js` (pure source scan + trace analysis),
`src/panels/bubble.js` (pane), `tests/bubble.sim.mjs`, a `PANES` entry, the
engage line in `output.js`, `state.bubbleScan` (set in `runner.js`), styles in
`style.css`, the mode (and the Sorting parent) set to `ready` in `src/config.js`.

## Decisions

- **Q1 Drawing.** Revised after review: the Container pane's bars (the kit's
  `'bars'` variant, `.tp-array[data-container]`), wider, one per value, value
  label on top and index below. Height scales min..max of the array so zero
  and negatives still draw; the tallest bar fills the pane. Non-numbers get a
  stub bar.
- **Q2 Detection.** `scanBubble(code)` finds the neighbour comparison
  `arr[j] OP arr[j + 1]` (or the mirrored `arr[j + 1] OP arr[j]`), which gives
  the array, the index and the sort direction. The outer loop variable is the
  first other `for x in range(` name; the flag comes from `if not <flag>:`. A
  step is detected when the array and `j` are in its locals; the second marker
  is `j+1`. The sorted tail starts at `n - i` and is shaded only when the
  snapshot proves it (in order, and every value belongs after the prefix);
  otherwise a warning names the broken bound.
- **Q3 Information.** Strip: array, `j` / `j+1` with values, pass k / n,
  comparisons, swaps, the flag. Captions: each comparison with its result,
  the step before a swap, the swap (which value moves which way), the end of a
  pass, the value settled at the start of the next pass, the early exit, and
  "sorted ✓ — N comparisons, M swaps" (kept after the function returns).
  Legend: out of order, in order, sorted.
- **Q4 Animation.** Compared pair amber (will swap) or blue (keep); markers
  slide; a swap slides the two bars past each other (the one moving right
  lifts over the other; pulse when not a single forward step); the settled cell flashes at a new pass; every cell flashes on the
  early exit or return when the array is sorted.
- **Q5 Scope.** Bubble Sort only, matched by its exact mode id. Shared parts
  moved to `src/panels/sortBars.js` with Selection Sort (2026-12-02 selection
  sort design). No pin control
  (`renderPointerPane(..., { pin: false })`): `j+1` is not a variable.
- **Q6 Checks.** `tests/bubble.sim.mjs`: counts match a reference run
  (44 comparisons, 22 swaps, 8 passes), the shaded tail is always sorted, it
  grows one cell per pass, key captions, and a broken inner bound never shades
  a wrong tail and shows the warning.

Update 2026-12-02: the pane is now the generic `src/panels/sortPane.js` fed by
this facts module through the frame contract and registry of the sorting
framework (2026-12-02-sorting-framework-design.md); `bubble.js` /
`selection.js` / `sortBars.js` and `state.<x>Scan` are gone.
