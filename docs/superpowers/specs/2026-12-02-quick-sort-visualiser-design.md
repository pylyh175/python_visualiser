# Quick sort visualiser — design (2026-12-02)

Goal: animate `DSA_DEFAULT_CODE['sorting.quick-sort']` so a learner sees how
one partition splits a range around its pivot, why the pivot lands in its
final position, and how the recursion keeps shrinking the range until only
empty and one-item ranges are left — and what that shape costs.

The demo input `[6, 4, 7, 2, 5, 10, 9, 1, 8, 5]` is the shared list with one
`3` changed into a second `5`, so every partition case occurs: a real and a
no-op park (`mid == start`), real and no-op inner swaps (`i == boundary`), an
item equal to the pivot (stays right), a pivot that is the largest (empty
right side) and the smallest (empty left side), and empty and one-item base
cases. 21 comparisons, 13 calls, max depth 4.

Built on the sorting framework (2026-12-02-sorting-framework-design.md):
`src/panels/quickFacts.js`, one line in `sorts.js`, the mode `ready`,
`tests/quick.sim.mjs`. Framework extensions (additive, the other sorts are
unchanged): tags `less` and `more`, the flash class `sb-noop`, and two
optional frame fields drawn by `sortPane.js`:

- `guide: { value, from, to, label }` — a dashed horizontal line at the
  height `value` would have, across bars `from..to`, labelled at its end.
- `tree: [{ lo, hi, depth, state, pivot? }]` — a range tree drawn under the
  bars, one row per depth, each node a bracket over the columns `lo..hi`
  (`lo > hi` = an empty range, drawn as a tick); `state` is `active`, `open`
  (on the call stack, waiting) or `done`; `pivot` is the index where that
  call's pivot ended up. Merge sort can reuse it for its halves.

## Decisions (grilled 2026-12-02)

- **Q1 Scope.** In-place Lomuto-family quick sorts: one left-to-right scan
  with a boundary index, any names, any pivot choice. Hoare partition and
  list-comprehension versions show `NEEDS`.
- **Q2 Recursion.** Bars outside the active call's `lo..hi` dim (`out`), and
  the range tree (`tree`) grows under the bars as calls happen.
- **Q3 Zones.** Pivot `key`; smaller zone `less`; scanned and not smaller
  `more`; not yet scanned `range`; pivots placed and one-item ranges `done`
  for the rest of the run. Two bars about to swap are `hit`.
- **Q4 Pivot line.** `guide` at the pivot's height across the active range,
  labelled `pivot = 5`, from the pivot assignment to the partition's return.
- **Q5 Markers.** `i` (`fast`), `boundary` (`slow`), and the pivot index
  variable (`mid`, role `min`) until the pivot is parked.
- **Q6 No-op swaps.** Swaps that change nothing (park with `mid == start`,
  `i == boundary`, pivot already final) pulse in place (`sb-noop`) with a
  caption saying why; real swaps slide (`swapMoves`).
- **Q7 Captions.** One plain-English line per step naming the real values:
  call entry and base cases, pivot choice, park, each comparison and its
  result (equal items: "not < 5, stays right"), the boundary growing, each
  swap, the end of the scan, the pivot's final position, the recursive calls,
  each return.
- **Q8 Duplicates.** No tags on equal values.
- **Q9 Renderer.** `guide` and `tree` are generic optional fields validated by
  `checkFrame`.
- **Q10 Tags.** `less` (teal) and `more` (orange) join `TAGS`.
- **Q11 Tree layout.** Icicle rows aligned with the bars (positions measured
  from the bar cells, re-laid out on resize); finished calls dim, the active
  call is highlighted, calls not started yet are not drawn; the tree scrolls
  when the recursion is deep.
- **Q12 Badges.** Current call, `depth d (max m)`, comparisons,
  `swaps r (+k no-op)`, `final k / n` (placed pivots plus one-item ranges —
  every item ends up final, so the count reaches n). Counters run for the
  whole sort, not per call.
- **Q13 Verdict.** "sorted ✓ — 21 comparisons, … Balanced splits cost about
  n·log₂n ≈ 33; the worst case (every pivot the smallest or largest of its
  range) costs n(n−1)/2 = 45."
- **Q14 Detection.** `scan()` needs a `for i in range(…)` loop comparing
  `arr[i] < pivot` or `<=` (either side), `b += 1` followed by the swap of
  `arr[i]` and `arr[b]`, and a function calling itself twice. Partition may
  be its own function or inline. With `<=`, captions say equal items go left.
- **Q15 Delivery.** Branch `feat/quick-sort-visualiser`, one commit per step
  of the framework recipe.

## How the facts are read

- Active range: the innermost frame of the recursive function on the trace's
  call stack; `lo` / `hi` are its first two integer arguments (locals are
  innermost-wins, so the caller's range must come from `stack[d].args`).
- The line that ran: the previous step's line when it was in the same call.
- Pivot slot: from the pivot's index variable when it is a name, else the
  first slot holding the pivot value in `lo..hi`; it follows the pivot
  through any swap that moves it. The smaller zone starts one past the
  boundary's value at the first comparison of the partition.
- Park / place: a tuple swap of `arr` before the loop / after it. Real or
  no-op is read from the snapshots.
- Done: the return of the outermost recursive call, or the first step after
  it with the array in scope.

Not built: Hoare partition, three-way partition, descending order, a
best/worst input switch.
