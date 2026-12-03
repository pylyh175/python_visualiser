# Tim sort visualiser — design (2026-12-03)

Goal: animate `DSA_DEFAULT_CODE['sorting.tim-sort']` so a learner sees the
two halves of a (simplified) Tim sort and why it combines them: step 1
insertion-sorts short runs of `MIN_RUN = 4` items (cheap on short or nearly
sorted data), step 2 merges neighbouring runs bottom-up, doubling the run
size (4 → 8 → 16 → 32), skipping pairs already in order. The verdict compares
the work with insertion sort alone and merge sort alone on the same input,
confirms stability and lists what real Tim sort adds.

The demo input `[5, 2, 9, 5, 1, 5, 7, 8, 14, 12, 6, 4, 17, 15, 20, 16, 11, 3]`
covers every case:

- Runs 0–3 (2 shifts, a 5ᵃ / 5ᵇ tie), 4–7 (already sorted: 3 comparisons,
  0 shifts), 8–11 (reversed, the worst case: 6 shifts), 12–15 (3 shifts) and
  16–17 (the shorter last run).
- Size 4: merge 0–3 with 4–7 (two ties, 5ᵃ = 5ᶜ and 5ᵇ = 5ᶜ, the left one
  goes first; the right run is used up first, 1 item copied without a
  comparison); 8–15 skipped (14 ≤ 15); 16–17 lone.
- Size 8: merge 0–7 with 8–15 (the left run is used up first, 6 copied free);
  16–17 lone again.
- Size 16: merge 0–15 with 16–17 (the right run is used up first, 6 copied
  free). Size 32 ≥ 18 ends the loop.
- Totals: 19 + 29 comparisons, 4 order checks, 12 shifts, 42 writes to temp
  and 42 copies back; sorted and stable.

Built on the sorting framework (2026-12-02-sorting-framework-design.md):
`src/panels/timFacts.js`, one line in `sorts.js`, the mode `ready`,
`tests/tim.sim.mjs`.

## Decisions

1. **One pane, reused pieces.** No new renderer features: the insertion
   sort reuses the float (lifted key), moves (shifts) and hole; the merge
   reuses the temp lane, flights and the lhalf / rhalf / taken tags; the
   plan reuses the bracket tree.
2. **Scope.** Full support: the template's shape with any names — an
   `insertion_sort(arr, left, right)` (found by the insertion scan) called
   from `for start in range(0, n, MIN_RUN)`, `while size < n` with
   `size *= 2`, a merge through a temp buffer and a copy back
   `arr[i] = temp[i]`, with or without the `if arr[mid] <= arr[mid + 1]:
   continue` check, `MIN_RUN` global or local. Partial support: a
   list-returning `merge(left, right)` with a slice write-back (the user's
   original). Anything else (CPython-style timsort with natural runs and a
   run stack) is refused with `NEEDS`.
3. **The plan tree.** Every run and every merge is drawn faintly from the
   first frame and lit as it happens: depth 0 the runs, then one row per
   round. Done labels: `2 shifts`, `7 cmp`, `in order ✓`, `lone`; titles
   give the full numbers (before / after lists, comparisons, free copies and
   which run was used up first).
4. **Insertion sort on a run.** As in the insertion sort pane: key lifted,
   comparison captions (an equal item stops the key: stable), shifts as
   moves, the key dropped into the hole. Each run ends with a summary that
   calls out "already sorted: no shifts" and "reversed: the worst case".
5. **Merge.** As in the merge sort pane: compare the two fronts, the taken
   item flies into temp, a tie caption says `<=` takes the left one (stable),
   free copies once a run is used up, then the copy back flies each temp
   slot to its bar. Markers `left` / `right` on the fronts.
6. **Skips.** The order check frame names both values and what the skip
   saves ("up to 7 comparisons and 16 copies"); a lone run says where its
   partner would start (past the end) and that it waits for a bigger merge.
7. **Badges.** The step (`step 1: insertion sort, run 3/5` / `step 2:
   merge, size 4 → 8`), `n`, `MIN_RUN`, comparisons (insertion + merge +
   order checks, split in the title), shifts, writes to temp, copies back,
   skipped merges (merges for the list version).
8. **Verdict.** Totals; insertion sort alone (shifts = inversions) and merge
   sort alone (comparisons) computed on the same input; n·log₂n; stability
   with the tagged equal items; what real Tim sort adds (natural runs,
   minrun 32–64, galloping; n − 1 comparisons on sorted input). When n ≤
   MIN_RUN it says no merge was needed.
9. **Warnings.** `<` in the merge (a tie takes the right item → not stable),
   `>=` in the insertion sort (an equal item is shifted past), a run not
   sorted after its insertion sort, a merged range not sorted, a skipped
   pair that is not in order, a copy back that misses slots.
10. **Scanners.** The bubble scan now needs a write to `arr[j]` /
    `arr[j + 1]` within four lines of its comparison, so Tim sort's order
    check is not taken for bubble sort. The insertion scan legitimately
    finds Tim sort's run sort: `tests/sorting.sim.mjs` allows that one
    containment by name.
11. **Tags.** Step 1: bars outside the current run `out` (finished runs also
    `sorted`). Step 2: left run `lhalf`, right run `rhalf`, outside `out`,
    copied to temp `taken`, copied back `sorted` (`done` in the last merge).
    `done` everywhere only once one run covers the list.
12. **The temp row** shows only during a merge and its copy back, offset to
    the merged range.
13. **The original version.** While the recursive `merge(left, right)` runs
    the frame holds with "building a new list (recursion depth k)" and why it
    is O(n²); the slice write-back flashes the changed slots in one step and
    the tree node reads `one step`. Its comparisons are counted on the
    `left[0] < right[0]` line.
14. **Captions** cover every line: the intro lists the runs, every
    `while size < n` check lists the round's pairs (or why the loop stops),
    pointer setup, "fill temp[k]" with both fronts, the copy back, and the
    round's end (size doubles).
