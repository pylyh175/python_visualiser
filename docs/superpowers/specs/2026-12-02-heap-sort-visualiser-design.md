# Heap sort visualiser — design (2026-12-02)

Goal: animate `DSA_DEFAULT_CODE['sorting.heap-sort']` so a learner sees a
plain list read as a binary tree, phase 1 build a max-heap from the bottom up
by sinking each parent, phase 2 swap the root (the max) to the end and sink
the new root, and why heap sort costs about n·log₂n for any input, sorts in
place, builds its heap in O(n) and is not stable.

The demo input `[6, 4, 7, 2, 5, 10, 9, 1, 8, 5]` is shared with Quick Sort
and Merge Sort. Every case occurs: a parent with only a left child, equal to
it (nothing moves); a right-child and a left-child swap; a sink that stops
after one level and one that goes two levels; a right child already in the
sorted tail; two equal children (the left wins); a root that beats its only
child; the two 5s ending in swapped order. 37 comparisons (13 to build the
heap), 17 sink swaps + 9 root swaps, max sink depth 2.

Built on the sorting framework (2026-12-02-sorting-framework-design.md):
`src/panels/heapFacts.js`, one line in `sorts.js`, the mode `ready`,
`tests/heap.sim.mjs`. Framework extensions (additive): tags `heap`, `largest`;
one optional frame field drawn by `sortPane.js`:

- `heap: { size, ids, path }` — the array drawn again as a binary tree under
  the bars (SVG, slots by index as in `bheap.js`, its `.bh-*` node / edge
  styles reused), node colours from the same tags, marker names under their
  nodes. `ids` key each value so a swap glides along the edge; nodes from
  `size` on are faded with no edge (sorted tail), and a dashed divider sits
  between bar `size − 1` and bar `size`; `path`'s edges are highlighted.

`selectionFacts.scan` now needs its scanner to be a `for … in range`
variable (it claimed heap sort's `largest = left`).

## Decisions (grilled 2026-12-02)

- **Q1 Scope.** Any in-place max-heap sort: a sink function (recursive or a
  `while` loop with `root = largest`), any names (`heapify` / `heapSort`,
  `l` / `r`, `right = left + 1`), called from a build loop and an extract
  loop. Min-heaps, `heapq` and copying sorts show `NEEDS`.
- **Q2 Two views.** Bars plus the tree; node i is bar i, with its index.
- **Q3 Tail.** Divider "heap │ sorted"; the tail is final green at once and
  cut off in the tree.
- **Q4 Phases.** Badge "phase 1: build heap" / "phase 2: take max ×k/n−1";
  captions at each phase start (the leaves; the built heap).
- **Q5 Captions.** One per step with real values: child checks, a child
  outside the heap, stop reasons, the tie rule.
- **Q6 Badges.** Phase, `heap_size`, sink depth (max), comparisons, sink
  swaps, root swaps — names from the code.
- **Q7 Stability.** Duplicates tagged `ᵃ` / `ᵇ`, tracked through every swap.
- **Q8 Verdict.** "sorted ✓ — 37 comparisons, 17 sink swaps + 9 root swaps …
  about n·log₂n ≈ 33 for ANY input … in place: no extra buffer. Building the
  heap took only 13 comparisons (O(n)). Not stable ✗: 5ᵇ ended before 5ᵃ."
- **Q9 Checks.** After phase 1 and after each phase-2 sink: every parent ≥
  its children; each root swap: the value moved to the end is ≥ the heap and
  the tail is in order. A failure warns; the verdict says not sorted.
- **Q10 Delivery.** On `main`, uncommitted; the user commits.
- **Q11 Layout.** The tree under the bars, edges drawn.
- **Q12 Colours.** Sinking value amber, compared children blue, largest so
  far gold outline; phase 1 heap-ordered subtrees teal (growing up to the
  root), unsifted parents plain; phase 2 heap teal, tail green.
- **Q13 Markers.** The code's `root`, `left`, `right`; `largest` is the gold
  outline only.
- **Q14 Formula.** "children of index 3: left = 7, right = 2·3+2 = 8
  (values 1 and 8)", after "left = 2·3+1 = 7".
- **Q15 Movement.** Sink swaps slide the bars and glide the tree nodes; the
  root swap glides the max from the root to its tail slot.
- **Q16 Sink path.** Its edges stay highlighted until the sink ends.
- **Q17 Recursion.** Shown by the path and the sink depth badge, no call tree.

## How the facts are read

- Captions describe the line that just ran (the check's result, the swap).
- Locals are innermost-wins, so a recursive sink sees its caller's `left`,
  `right`, `largest`: a name counts only once assigned in the current call.
- One sink episode per outermost sink call: its path starts at the root
  argument and grows by `largest` on each sink swap.
- Heap size: n in phase 1; the extract loop's end variable after each root
  swap. Phase changes come from the main loops' lines.
- Done: the main function returns, or the extract loop is left.

Not built: min-heap (descending) sorts, `heapq`, bottom-up (Floyd) sinks that
hold the value in a hole.
