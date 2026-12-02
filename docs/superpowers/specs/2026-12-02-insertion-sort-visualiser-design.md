# Insertion sort visualiser — design (2026-12-02)

Goal: animate `DSA_DEFAULT_CODE['sorting.insertion-sort']` so a learner sees
each key lifted out of `arr[i]`, bigger values shifting right while the hole
moves left, the early stop (or the front), and the key dropped in — and why
the prefix is "sorted so far" but not final, and why shifts = inversions.
The demo input (`[6, 4, 7, 2, 3, 10, 9, 1, 8, 5]`, shared with Bubble and
Selection) has no-shift passes (keys 7, 10) and keys reaching the front
(4, 2, 1): 28 comparisons, 22 shifts = 22 inversions.

Built on the sorting framework (2026-12-02-sorting-framework-design.md):
`src/panels/insertionFacts.js`, one line in `sorts.js`, the mode `ready`,
`tests/insertion.sim.mjs`. Framework extensions (additive, no change to the
other sorts): tags `sorted` and `hole`, the optional frame field `float`
(drawn by `sortPane.js` as a bar hovering over its slot, with headroom
reserved for sorts that use it), writes now drop in (`sb-drop`), and
`inversions()` in `sortFacts.js`.

## Decisions

- **Q1 The lifted key.** `float: { idx: hole, value: key }` — a purple bar
  hovering 28px over the hole; it glides left as the hole moves and drops in
  on placement. The hole is an empty dashed slot (its stale copy is hidden).
- **Q2 Colours.** Prefix `sorted` (green outline: in order so far, not
  final); `done` (solid green) only at return; `arr[j]` amber when bigger than
  the key (shifts), blue when not (stop).
- **Q3 Markers.** `i` (blue), `j` (green) once `j = i - 1` ran this pass;
  hidden at `j = -1` (the caption says "reached the front").
- **Q4 Information.** Strip: pass `i / n−1`, `key`, comparisons with best
  n−1 / worst n(n−1)/2, shifts "of <inversions>". Captions: pass start (lift
  key, prefix sorted so far), lift, each comparison and its result, the step
  before a shift, the shift (hole moves left), the front, placing (or "no
  shifts: already in place"), placed, and "sorted ✓ — 28 comparisons (best
  n−1 = 9, worst n(n−1)/2 = 45), 22 shifts = 22 inversions in the input".
- **Q5 Learning points.** Shifts = inversions (computed from the first
  snapshot), the early stop explained, sorted-so-far vs final. Not built:
  stability demo, best/worst input switch.
- **Q6 Animation.** Lift (float appears over `arr[i]`), shift (bar slides one
  slot right, float glides left), placement (value drops in), done (all flash).
- **Q7 Checks.** `tests/insertion.sim.mjs`: counts vs a reference run, shifts
  = inversions, no-shift and front passes, float always over the hole, the
  `sorted` prefix always in order, nothing `done` before return, and a broken
  loop (`j >= 1`) warns and ends "not sorted ✗". `tests/sorting.sim.mjs`
  checks the contract.

Detection: `scan()` finds `key = arr[i]`, the comparison of `arr[j]` with
`key` (either side), `j = i - 1`, the shift `arr[j + 1] = arr[j]` and the
placement `arr[j + 1] = key`. A shift is read from the snapshots (one slot
took its left neighbour's value); a placement from the line that ran, since
a key already in place changes nothing.
