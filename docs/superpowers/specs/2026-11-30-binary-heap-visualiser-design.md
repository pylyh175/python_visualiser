# Binary heap visualiser — design (2026-11-30)

Goal: animate the binary heap default code (`DSA_DEFAULT_CODE['binary-heap']`)
so a learner sees that a heap is a list read as a complete tree, how the
index arithmetic finds parents and children, and why insert, extract_min and
change_key cost one root-to-leaf path while heapify costs O(n).

Files: `src/panels/bheapFacts.js` (pure trace analysis), `src/panels/bheap.js`
(renderer), `tests/bheap.sim.mjs` (sim over the default code), wiring in
`index.html`, `src/dom.js`, `src/state.js`, `src/runner.js`,
`src/panels/shared.js`, `src/panels/output.js`, styles in `style.css`.

## Decisions

- **Q1 Process.** Spec → facts → renderer → sim → headless screenshots → mark
  `ready`. Commits only after the user's OK.
- **Q2 Modules.** Own facts / renderer pair, reusing `hashShared.analyseTables`,
  the strip, rules, call stack, legend styling and glides.
- **Q3 Detection.** An instance with a 0-based list attribute (`heap`, `data`,
  `items`, `array`, `arr`, `values`, …) of scalars; methods tracked by name.
  Min or max from the data (the order that holds whenever no operation runs),
  "max" in the class name as the tie-break. 1-based heaps left out.
- **Q4 Two linked views.** A tree (circle with the value, index badge) above
  the array row (cells with their index); one highlight shows in both; array
  cells tinted by tree level.
- **Q5 Index arithmetic.** Captions with real numbers ("parent of 4 =
  (4 − 1) // 2 = 1", "left child of 1 = 2·1 + 1 = 3"); arcs under the array
  from the current index to its parent or children.
- **Q6 Swaps.** Values are tokens: a swap glides both values in both views at
  once; the compared pair is lit the step before.
- **Q7 Comparisons.** Each comparison captioned; sift_down compares the two
  children, then the parent with the smaller; a missing child (index ≥ size)
  is a dashed slot past the end.
- **Q8** Every heap variable drawn side by side, labelled; the one the
  running operation does not use is dimmed.
- **Q9 Rules.** 1 heap order (parent ≤ child, ≥ for a max-heap), 2 `heap[0]`
  is the minimum, 3 complete tree (always true for a list; named). Honest red
  on the broken edge.
- **Q10 Counters, chains, summaries.** Size, height, comparisons and swaps per
  operation, the path the value took (≤ height → O(log n)); a badge chain and
  a pinned summary per call.
- **Q11 Tags.** Integer index locals (`index`, `parent_index`, `left`,
  `right`, `smallest`, `i`, `j`) as tags under the array cell and the node.
- **Q12 insert.** append at the next free index (new, dashed green), why that
  spot, then sift_up comparison by comparison; stop partway or at the root.
- **Q13 extract_min.** The root lit as the answer, pop() of the last cell (why
  the end), the last value held "in hand", the root set aside as the return
  value, the last value fills the hole (rule 1 red), sift_down; one value →
  empty.
- **Q14 change_key.** Key flash old → new; the direction named (smaller → up,
  bigger → down); "no children: nothing to fix".
- **Q15 heapify.** Copy in as-is (rule 1 red), leaves shaded "already heaps",
  parents from the last back to the root, each finished subtree "heap ✓";
  O(n) note with the swap count.
- **Q16** Heap sort: consecutive extract_min results gather into an
  "extracted so far" chip row. peek / len / is_empty one caption each;
  levels() lights each level; IndexError captioned.
- **Q17** parent / left_child / right_child: one caption with the arithmetic,
  the target cell lit; swap(i, j) is the step both values move.
- **Q18 Pane.** Strip, caption, rules, the tree with the call stack beside it,
  the array row under the tree (arcs, past-the-end slot), chips, legend.

## Ground truth

- A step's state is before its line runs; a call's own locals are its
  arguments plus names it binds or changes (the tracer shows every visible
  name). Line roles come from what the next step of the same frame shows.
- Values are plain scalars (duplicates allowed): identity comes from tokens
  that follow swaps, appends, pops and the root overwrite.

## Known limits

- Captions rely on method and local names; other spellings get generic
  "what changed" captions.
- A past-the-end child below the deepest drawn level is shown only in the
  array row.
