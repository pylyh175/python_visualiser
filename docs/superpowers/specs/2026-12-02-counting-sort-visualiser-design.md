# Counting sort visualiser — design (2026-12-02)

Goal: animate `DSA_DEFAULT_CODE['sorting.counting-sort']` so a learner sees
a sort that never compares two items: phase 1 counts how often each value
occurs, phase 2 turns the counts into running totals (how many items are
≤ each value, so where each value's slots end), phase 3 places every item
from the back into its value's slots (stable), phase 4 copies the output
back. The verdict explains O(n + k), why it beats n·log₂n, and its limits
(integers only, k counters + n output slots).

The demo input `[3, -1, 4, 0, 3, -2, 5, 3, 1, -1]` covers every case:
negative values (shift by `min_val`), the minimum landing in `counts[0]`,
zero as a value, a gap (no 2: count 0), a duplicate pair (−1ᵃ/−1ᵇ) and a
triple (3ᵃ/3ᵇ/3ᶜ) that keep their order. n = 10, k = 8: 10 counts + 7
running totals + 10 placements + 10 copies, 0 comparisons.

Built on the sorting framework (2026-12-02-sorting-framework-design.md):
`src/panels/countingFacts.js`, one line in `sorts.js`, the mode `ready`,
`tests/counting.sim.mjs`.

## Decisions

1. **Scope.** Recognised: counts indexed by `X` or `X - M` (M a name or an
   integer); `for X in A: C[key] += 1`; totals `C[K] += C[K - 1]` (or
   `C[K] = C[K] + C[K - 1]`) in `for K in range`; placement
   `for Y in reversed(A)` (stable) or `for Y in A` (unstable — the verdict
   says so), via a `position` variable or `O[C[key] - 1] = Y`, with
   `C[key] -= 1`; then `A[I] = O[I]` or `return O`. The enumerate/extend
   version (no running totals) is refused with `NEEDS`.
2. **Layout** (top to bottom): input bars; output row (a box under each
   bar); each value's slot range as a bracket; the counts row.
3. **Phases.** Badge `phase 1/4: count` … `4/4: copy back`; each phase
   opens with a caption that says what it does and why.
4. **Counting.** The item being read is amber (`hit`); it flies to its
   counter; counted bars turn `range`. Caption shows the shift:
   `counts[num - min_val] = counts[3 - (-2)] = counts[5]`.
5. **Running totals.** `counts[k-1]` blue (`cmp`), `counts[k]` amber;
   caption `counts[5] = 3 + 5 = 8: 8 items are ≤ 3 — the 3s end just before
   slot 8`; a zero count says the total does not grow.
6. **Placing.** The item flies from its bar to `output[position]`; the bar
   fades (`taken`); the counter drops and the caption names the next slot
   for that value. Position is read when the write line runs (line-based,
   so a 0 written over a placeholder 0 still counts).
7. **Copy back.** Each slot flies from the output row up to its bar, which
   turns `done`; identities follow so dup tags stay right.
8. **Stability.** Dup tags `ᵃ ᵇ ᶜ` on bars, output row and flights; the
   verdict lists each group in order (or the first pair that flipped).
9. **Badges.** phase, `n`, `k (min..max)`, `comparisons 0` (title: min() and
   max() only find the range), counted / totals / placed / copied progress.
10. **Verdict.** `sorted ✓ — 0 comparisons: … O(n + k) … beats n·log₂n ≈ 33
    … needs k counters + n output slots: a range like 1..1 000 000 would
    need a million counters. Stable ✓: …`; `not sorted ✗` when wrong.
11. **Wide ranges.** The counts row scrolls and keeps the active counter in
    view.
12. **Warnings.** Counts not summing to n; totals going down or not ending
    at n; a placement outside its value's slots or onto a filled slot; output
    not full before the copy back.
13. **Brackets** (`tree` nodes, depth 0): `3 ×3: 5–7`, one slot `4: 8`;
    `pivot` marks the value's next free slot (`counts[j] − 1`); active while
    that value is placed, done when full. A value with no items is a labelled
    mark between slots (`2: none`, depth 1).
14. **Counts row.** Each counter labelled with the value it counts above and
    its index below; zero counters dashed (`hole`) during phases 1–2.
15. **Output placeholders.** Unwritten slots show `·`; the phase 3 caption
    explains the placeholder 0s.
16. **No shift with negatives.** `counts[-1]` is the LAST counter in Python:
    warn and say to shift by the minimum.
17. **Markers.** `reading` / `placing` / `i` under the bar (not the loop
    variable `num`, which holds a value, not an index).

## Framework extensions (additive)

- `rows[r].heads` / `rows[r].subs`: text above / below each cell
  (`sortPane.rowsHtml`, `.sb-col`, `.sb-head`, `.sb-sub`); `checkFrame`
  checks their length. Row chips take `hit`, `cmp`, `hole` colours.
- Flight endpoint `{ row: r, k }` (cell k of `rows[r]`), in `flyValues` and
  `checkFrame`.
- `drawTree`: an empty node (lo > hi) with a `label` draws wider, with its
  label instead of `∅`.
- A row wider than the pane scrolls its `hit` cell into view.
