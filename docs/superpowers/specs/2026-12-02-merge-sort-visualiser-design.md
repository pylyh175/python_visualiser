# Merge sort visualiser — design (2026-12-02)

Goal: animate `DSA_DEFAULT_CODE['sorting.merge-sort']` so a learner sees the
range split in half again and again down to one-item runs, each merge take
the smaller front item of two sorted halves into the `temp` buffer (or copy
the rest for free once a half is used up), the merged run copied back into
`arr`, and why merge sort costs about n·log₂n for any input, needs n extra
slots, and is stable.

The demo input `[6, 4, 7, 2, 5, 10, 9, 1, 8, 5]` is shared with Quick Sort,
so the two can be compared. Every merge case occurs: the right front item
smaller, the left half used up first and the right half used up first,
uneven halves, alternating takes, and a tie (5 ≤ 5, the left 5 goes first).
20 comparisons + 14 free takes, 34 copies back, 19 calls, max depth 4.

Built on the sorting framework (2026-12-02-sorting-framework-design.md):
`src/panels/mergeFacts.js`, one line in `sorts.js`, the mode `ready`,
`tests/merge.sim.mjs`. Framework extensions (additive, the other sorts are
unchanged): tags `lhalf`, `rhalf`, `taken`; tree state `todo` and a node
`label`; three optional frame fields drawn by `sortPane.js`:

- `lane: { label, values, offset, tags?, labels? }` — value boxes under the
  bars, box k under bar offset + k (the buffer).
- `flights: [{ from, to, value }]` — a value flying between `{ bar }` and
  `{ lane }` on a forward step.
- `labels: { idx: text }` — bar text instead of the value (`5ᵃ`).

`blockOf` and `defsOf` (code blocks, recursive functions) moved into
`sortFacts.js`, shared by quick and merge sort. `tests/sorting.sim.mjs` now
accepts flights as a sort's animation.

## Decisions (grilled 2026-12-02)

- **Q1 Scope.** Top-down recursive merge sorts on index ranges of one list,
  merging into a buffer (shared, or made inside the merge) and copying back.
  Slicing and bottom-up versions show `NEEDS`.
- **Q2 Buffer.** A lane of value boxes aligned under the bars; `None` slots
  show `·`.
- **Q3 Colours.** Left half teal, right half orange, a taken value dashed and
  faded, outside the call dimmed; `left` / `right` markers; a finished call's
  range outlined green "sorted run (not final)", all final green only at the
  end. The compared fronts show taken (amber) / waits (blue).
- **Q4 Tree.** The whole split plan (mid rounded down) drawn faintly from the
  first call (`todo`); calls light up as they run; a finished node shows its
  run. If the code splits differently, only real calls are drawn.
- **Q5 Badges.** Call, `depth (max)`, comparisons, free takes, writes to
  temp, copies back — counted for the whole sort.
- **Q6 Captions.** One line per step with real values, including both "used
  up?" checks, the tie rule and copy-back progress.
- **Q7 Stability.** Duplicate values tagged `ᵃ`, `ᵇ` … by input order; the
  tags travel through `temp` and back (identity tracked per take / copy).
  With strict `<` ties go right: captions and the verdict say not stable.
- **Q8 Verdict.** "sorted ✓ — 20 comparisons + 14 free takes, 34 copies back,
  max depth 4. … about n·log₂n ≈ 33 for ANY input (quick sort's worst case is
  n(n−1)/2 = 45), but it needs a buffer of 10 extra slots. Stable ✓ …"
- **Q9 Delivery.** On `main`, uncommitted; the user commits.
- **Q10 Movement.** A take flies the value from its bar into its lane box
  (the bar stays: `arr` is unchanged until the copy back, and dims as
  taken); a copy back flies it up into the bar. Old buffer values stay
  faded until overwritten.
- **Q11 Detection.** `scan()` needs a function calling itself twice, take
  lines `T[k] = A[X]` / `T.append(A[X])` over two index names, a comparison of
  `A[X]` with `A[Y]`, and a copy back `A[…] = T[…]`. A shorter buffer is drawn
  from the merge's first slot.
- **Q12 Checks.** The "half used up?" conditions get their own caption
  (`left > mid → no (left = 0, mid = 0): the left half still has items`).

## How the facts are read

- Active range: the innermost frame of the recursive function; its mid from
  its left child's arguments (a child sees its parent's `mid` otherwise).
- Takes and copies: from the line that ran (a rewrite of the same value
  changes nothing in the snapshot), the slot from the slot name.
- A take is free when no comparison came since the last take.
- Done: the return of the outermost call, or the first step after it.

Not built: slicing and bottom-up merge sorts, natural / in-place merges.
