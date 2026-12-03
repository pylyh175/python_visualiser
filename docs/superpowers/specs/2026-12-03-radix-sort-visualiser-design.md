# Radix sort visualiser — design (2026-12-03)

Goal: animate `DSA_DEFAULT_CODE['sorting.radix-sort']` so a learner sees LSD
radix sort as a stack of stable counting sorts, one per digit (ones, tens,
hundreds), and why it works: each pass keeps the order the earlier passes
gave to items whose current digit ties. The verdict explains O(d·(n + b)),
why 10 counters beat counting sort's one per value, and its limits.

The demo input `[170, 45, 75, 90, 802, 24, 2, 66, 45, 41]` covers every
case: 3 passes (802 has 3 digits) and the loop stopping at exp = 1000;
numbers of 1, 2 and 3 digits (short numbers read 0 as their higher digits);
a 0 digit inside (802) and at the end (170); empty buckets in every pass; a
bucket of 3 (45, 75, 45); 41, which comes after both 45s in the input, moved
ahead by pass 1 and kept ahead by pass 2's tie on 4 (why stability matters);
170 / 75 tied on tens 7, separated by hundreds; 8 numbers in pass 3's bucket
0 keeping their pass 2 order; a repeated value (45ᵃ / 45ᵇ). 30 counts + 27
running totals + 30 placements + 30 copies, 0 comparisons.

Built on the sorting framework (2026-12-02-sorting-framework-design.md):
`src/panels/radixFacts.js`, one line in `sorts.js`, the mode `ready`,
`tests/radix.sim.mjs`.

## Decisions

1. **Scope.** Recognised: `while M // exp > 0` (or `M / exp >= 1`) with
   `exp *= 10`, and per pass `count = [0] * 10`, `count[digit] += 1` with
   `// exp` and `% 10` in the count loop, running totals
   `count[d] += count[d - 1]`, `output[...] = ...` with `count[...] -= 1`,
   and `arr[i] = output[i]`. The placement loop may be `reversed(arr)`,
   `range(n - 1, -1, -1)` or `while i >= 0` (stable) or run forwards
   (unstable — flagged). The pass may sit in a helper
   `counting_sort(arr, exp)`. Refused: the bucket-list version, MSD, bases
   other than 10.
2. **Layout** (top to bottom): bars (value heights), the output row, a
   bracket per non-empty digit bucket, the counts row, the pass ladder.
3. **Digits.** Each bar's number underlines the digit of the current pass.
   The ladder pads numbers to d digits (padding faded): the digits a row is
   sorted by are teal, the digit being sorted now is amber in the newest row.
4. **Per pass.** A counting sort: count (item flies to its counter),
   running totals, place from the back (item flies to its output slot; the
   counter drops), copy back (slot flies up to its bar). Captions name the
   pass; the digit formula `(num // exp) % 10` is spelled out on every read.
5. **Strip.** `pass p/d: tens (exp = 10)`, the sub-step with its progress,
   `n`, `digits d`, `buckets 10`, `comparisons 0`, `sorted by: ones, …`.
6. **Stability.** Dup tags (`45ᵃ` / `45ᵇ`). When an item lands next to one
   with the same digit, the caption says which was first after the last
   pass (or in the input) and that it stays so; when the input order was the
   other way, it adds that an earlier pass fixed it. The two items' ladder
   paths turn purple.
7. **Loop check.** Each `while` check: `802 // 100 = 8 > 0: 802 still has a
   hundreds digit → pass 3`, down to `802 // 1000 = 0: … stop — 3 passes`.
8. **Verdict.** 0 comparisons, the work per phase, O(d·(n + b)), counting
   sort's counter count for the same list, 64-bit numbers have up to 20
   digits, every pass stable ✓ (or the first flipped tie).
9. **Warnings.** A negative number (`(-5 // 1) % 10 = 5`); a pass that
   reverses a tie; counts not summing to n; totals going down or not ending
   at n; a slot filled twice or outside its bucket; output not full before
   the copy back; arr not sorted by its last p digits after pass p.
10. **Ladder rows.** `input`, then one row per finished pass (`by ones`,
    `by tens`, …), added when the copy back ends.
11. **Ladder lines.** A curve joins each item to its place in the next row:
    faint grey; the item being read / placed / copied amber; a tie purple;
    hovering a number lights its whole path.
12. **Brackets.** Only buckets that hold items: `d=5 ×3: 6–8`, one slot
    `d=4: 5`; the next free slot is the pivot. Empty buckets show only as
    dashed zeros in the counts row.
13. **Bars** keep value heights (the end is a true staircase).
14. **Counts row** is labelled by digit above each box (the index is the
    digit, so no index below).
15. **Ladder fit.** Column k under bar k, windowed with the bars; it
    scrolls vertically and keeps the newest row in view.
16. **Pass start.** Pass 1 explains the digit formula and that each pass is
    a counting sort with 10 counters; later passes explain why LSD works
    (sorted by the last p − 1 digits, a stable sort by digit p keeps that).

## Framework extensions (additive)

- `digit`: a place; `sortPane.valHtml` underlines that digit in every bar's
  number (`u.sb-dig`).
- `ladder: { rows, width, place, active, ties, sup }`: drawn by
  `sortPane.drawLadder` above the legend (`.sb-ladder`, `.sb-lad-*`,
  `.sb-lp*`, `.sb-d*`); `checkFrame` checks rows (same length, unique ids),
  width, place and highlights.
