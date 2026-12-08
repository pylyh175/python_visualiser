# Binary search visualiser — design (2026-12-08)

Grilled 2026-12-08, Q1–Q9, all answered "yes, recommended". Mode id
`recursion.binary-search` (Recursion → Binary Search), made `ready` by this design.
The default code is that entry in `src/defaultCode.js`: a recursive
`binary_search(arr, low, high, x)` and seven searches (found at once; found after
right, left, right; in a gap; below all values; above them all; an empty list; a
list that is not sorted).

## Intent

Show that one look rules out half of what is left, and **why**: the list is sorted.
Show the recursion as well: every call has its own low, mid and high, searches a
smaller range, and passes the answer back unchanged.

## Non-goals (v1)

- A loop: runs without animation (Q9).
- Slices, or more than 100 values (the trace keeps no more): the recursion tree (Q9).

## Pane parts

1. **Bars (Q1).** The list, with a dashed line at the height of the target. Thrown
   away bars fade but stay teal (too small) or orange (too big), so that after a miss
   the two colours meet where the target would go. The scale depends on the list only;
   a target beyond it has its line just below or above all bars.
2. **Markers.** low, mid and high of the call that runs, so on the way back up they
   are the waiting call's own again. An empty slot at either end (Q5).
3. **A row per call (Q2, Q4).** A bracket under the range it searches, the middle
   marked, then what came of it and its answer. Replaces the recursion tree.
4. **Searches (Q8).** A cell each: where it was found, or `no`; red if that is wrong.
5. **Counters (Q7).** Looks, and values left to search.

Clicking a cell or a row jumps to where that search or call starts.

## Captions (Q3–Q5, Q7)

A look is told in steps: the sum for mid, the comparison, why a half can go, what is
left. A miss says where the value would go. On the way up, each call "returns the same
6". The end of a search compares its looks with checking one by one. A call that
returns something other than what it got is asked whether a `return` is missing.

## Rules (Q6)

1. The list is sorted.
2. If the target is in the list, every call still has it between low and high.
3. Each call has fewer values than the one before. Breaking it never ends: the pane
   says so when the trace stops.

## Approaches considered

- **A pane of its own on the sorting panes' bars (chosen)**: their colours, bar heights
  and dashed line are reused (`src/panels/kits/bars.js`). Since the recursion framework
  (`2026-12-08-recursion-framework-design.md`) it is a mode of the recursion pane.
- **One more entry for the generic sorting pane.** Rejected: its contract is about
  sorting (it must end sorted, with moves), and has no rules, searches or clicks.
- **Names from the code (chosen)**: mid is set from two of the function's own
  parameters, and the list is what is read at `[mid]`. A list of usual names would miss
  some and need upkeep.
- **The pane's choice by what it finds (chosen)**: code that `scan()` does not recognise
  gets the tree, so that unusual code still gets a picture.

## Known limits

- A `high` that is one past the end (`low >= high` as base case): works, but says that
  one more value is left than there is.
- A list sorted from big to small counts as not sorted.
- A list wider than the pane shows a part of it, and a marker outside has no arrow.
