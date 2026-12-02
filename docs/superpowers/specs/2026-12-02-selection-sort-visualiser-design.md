# Selection sort visualiser — design (2026-12-02)

Goal: animate `DSA_DEFAULT_CODE['sorting.selection-sort']` so a learner sees
each pass scan the unsorted part for its minimum, the minimum move into slot
`i` with one swap, and why selection sort always makes n(n−1)/2 comparisons
but at most n−1 swaps. The demo input (`[6, 4, 7, 2, 3, 10, 9, 1, 8, 5]`, the
Bubble Sort demo's) has a self-swap in pass 4.

Files: `src/panels/selectionFacts.js` (pure source scan + trace analysis),
`src/panels/selection.js` (pane), `src/panels/sortBars.js` (shared with Bubble
Sort), `tests/selection.sim.mjs`, a `PANES` entry, the engage line in
`output.js`, `state.selectionScan` (set in `runner.js`), styles in `style.css`
(`.sort-bars`, `ss-*`), the mode set to `ready` in `src/config.js`.

## Decisions

- **Q1 Shared code.** `sortBars.js`: bar sizing, the swap slide, the facts
  memo, captions (with the held final verdict) and the pane render flow. The
  Bubble pane moved onto it unchanged; bar CSS is scoped to `.sort-bars`.
- **Q2 Markers and colours.** Markers `i` (blue), `j` (green), `min_idx`
  (purple). Final prefix green, current minimum purple (not on the swap step,
  where its old slot holds another value), the bar `j` compares amber (new
  minimum) or blue (not smaller), the rest plain.
- **Q3 Detection.** `scanSelection(code)` finds `arr[a] OP arr[b]` with two
  plain names; the min variable is the one assigned from the other (`min = j`),
  which also fixes the direction (`<` ascending, `>` picks the maximum). The
  outer loop variable is `i`; the `min = i` reset and the swap line are found
  by name. A step is detected when the array and `i` are in its locals; `j` and
  the minimum are shown only once live in the current pass. The prefix
  `arr[:i]` (and `arr[i]` from its swap step) is shaded only when the snapshot
  proves it; otherwise a warning names the broken bound.
- **Q4 Information.** Strip: `i`, `j`, `min_idx` with values, pass k / n−1,
  comparisons "of n(n−1)/2", swaps "(≤ n−1)" plus self-swaps. Captions: the
  pass start (assume `arr[i]` is the minimum), each comparison and its result,
  the `min = j` step, the new minimum (and the old one), the end of the scan
  (swap into `arr[i]`, or the self-swap), the swap, the settled slot, and
  "sorted ✓ — 45 comparisons (always n(n−1)/2 = 45, whatever the input),
  8 swaps (at most n−1 = 9) + 1 self-swap".
- **Q5 Learning points.** The comparisons-vs-formula and swaps-vs-n−1
  counters and the final caption. Not built: a bubble-sort comparison on the
  same input, an instability demo with equal values.
- **Q6 Animation.** `j` slides; the compared bar lights up; a new minimum's
  bar flashes purple and lifts; the end-of-pass swap slides the two bars past
  each other (pulse when not a single forward step); a self-swap and each
  newly final slot flash green; every bar flashes at return when sorted.
- **Q7 Checks.** `tests/selection.sim.mjs`: counts match a reference run
  (45 comparisons, 8 swaps, 1 self-swap), the shaded prefix is always sorted
  and grows one slot per pass, the minimum marker never sits in the prefix,
  key captions, bubble and selection code are not mistaken for each other, and
  a broken scan bound never shades a wrong prefix and shows the warning.

Update 2026-12-02: the pane is now the generic `src/panels/sortPane.js` fed by
this facts module through the frame contract and registry of the sorting
framework (2026-12-02-sorting-framework-design.md); `bubble.js` /
`selection.js` / `sortBars.js` and `state.<x>Scan` are gone.
