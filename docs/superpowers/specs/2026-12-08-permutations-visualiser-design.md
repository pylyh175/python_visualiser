# Permutations visualiser — design (2026-12-08)

Grilled 2026-12-08, Q1–Q8, all answered "yes, recommended". Mode id
`recursion.permutations` (Recursion → Permutations), made `ready` by this design, on the
recursion framework (`2026-12-08-recursion-framework-design.md`). The default code is
that entry in `src/defaultCode.js`: backtracking that swaps in place, and five examples
(three values; two of them equal; one value; none; a text, which fails).

## Intent

Show backtracking as **choose, explore, undo**: each call fills one place, and the undo
is what lets the next choice start from the same list.

## Non-goals (v1)

- More than 8 values, generators, code that passes a copy to each call (`path + [x]`) and
  so has nothing to undo: the recursion tree.

## Pane parts

1. **The list and the tree of choices (Q1).** A branch is a choice, a leaf an order. The
   whole tree is there from the start, faint, so that nothing moves as it fills in. The
   lit path is the open calls, so there are no call rows.
2. **Choose and undo (Q2).** Two values swap in blue, and back in orange. One that is at
   its place already pulses. Filled places are locked in green. `start` and `i` are
   markers; at the base case `start` is past the end.
3. **The result (Q3).** The leaves show what `result` really holds at that step. Without
   the copy (`nums[:]`) they all change together and turn red. A copy flies down when an
   order is found.
4. **Equal values (Q4).** One colour, and a letter each. A choice that is skipped is a
   crossed-out stub.
5. **Longer lists (Q5).** More than 24 orders, or a tree that is too wide: only the open
   branch, with the finished ones as a count. A run that was cut off says so.

In a pane lower than 440 px the tree is beside the list, so that it needs no scrolling.
Clicking an example, a choice or an order jumps there.

## Captions (Q6)

What a place can still take, why a value is skipped, which order was found, and what the
list is again after an undo.

## Rules (Q7)

1. Each call fills one more place. Broken by `backtrack(start)`, which never ends, by
   `backtrack(i + 1)`, and in a path by a value that is used twice.
2. Each choice is undone: the list is as it was before the choice.
3. No order is there twice. Broken by a missing copy, undo or check for equal values.

## Other code (Q8)

| Code | What it is |
|------|------------|
| `nums[start], nums[i] = …` | swap in place; any names, nested or not |
| `path.append(x)` … `path.pop()` | a path; the values that are left follow it in the list |

Orders may be appended, added or only printed.

## Approaches considered

- **The list and a tree of choices (chosen).**
- **The list and a row per open call**, as in Tower of Hanoi. Rejected: it hides the
  branches that are done, and the number of orders is what they add up to.

## Known limits

- A swap must be one line; a helper `swap()` gets the recursion tree.
- A run of six values is cut off before its end: that is the app's limit on a trace.
