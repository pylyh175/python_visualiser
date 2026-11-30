# Fibonacci heap visualiser — design (2026-11-30)

Goal: animate the Fibonacci heap default code (`DSA_DEFAULT_CODE['fibonacci-heap']`)
so a learner sees why every operation costs what it does. Consolidation gets
the most detail; insert, merge, extract_min, decrease_key, cut,
cascading_cut and delete each get their own captions and moments.

Files: `src/panels/fibFacts.js` (pure trace analysis), `src/panels/fibheap.js`
(renderer), `tests/fibheap.sim.mjs` (sim over the default code), wiring in
`index.html`, `src/dom.js`, `src/state.js`, `src/runner.js`,
`src/panels/shared.js`, `src/panels/output.js`, styles in `style.css`.

## Decisions

- **Q1 Process.** Spec → facts → renderer → sim covering every case of the
  demo → headless screenshots → mark `ready`. Commits only after the user's OK.
- **Q2 Modules.** Own facts / renderer pair (built like B-tree), reusing
  `hashShared.analyseTables`, the strip, rules, call-stack and legend styling,
  and freeze-then-glide.
- **Q3 Detection.** A heap is an instance with `min_node` / `min` / `minimum`
  (a node or None); nodes have `key`, `degree`, `child`, `left`, `right`
  (`mark`, `parent` optional). Every heap variable is drawn, labelled by name;
  an empty heap shows "empty".
- **Q4 Layout.** Root row per heap, trees below, parents centred over their
  children. Siblings joined by a dotted ring line plus a wrap arc (above the
  root row, below child rows). Parent edges go to every child; a dot on the
  edge marks the child the `child` pointer names. Node: circle with key, a
  degree badge, an amber mark dot; a `min_node ▼` tag per heap.
  Heaps sit side by side with their root rows on one line, so a merge splice
  reads left to right.
- **Q5 / Q18 Stable order.** A ring has no first node: each row starts from
  the previous step's leftmost node that is still in it (falls back to the
  climbed `min_node`). Child rows use the same rule.
- **Q6 Pointer surgery.** Ring helpers count as one move each: positions held,
  touched nodes outlined, each line captioned in plain words ("33's right
  neighbour is now 7"), then a glide.
- **Q7 / Q17 Consolidation.** The `root_by_degree` table sits above the root
  row with its size explained (`D = ⌊log_φ n⌋`). Filled slots show their key
  and a dashed line to their root; the slot for `degree` lights up. Each line
  is captioned from what it is about to do (the next step of the frame shows
  its effect): next root (k of n), the degree, "is slot d taken?", "other =
  …", "is a < b?", the swap, the link, the slot emptied, `degree + 1`, the
  root parked. The loop end, then the scan for the new minimum ("is 7 < min
  33? yes → new minimum"). Links counter; link badges collapse in the chain
  ("14 links → link 9 under 7").
- **Q8 Ring walk.** `ring()` shows a cursor and the collected chips;
  consolidate and extract_min then show the snapshot with the current item.
  `print_heap` gets one caption per tree and highlights it.
- **Q9 extract_min.** `smallest` lit, children promoted one at a time (marks
  cleared), the temporary `min_node = smallest.right`, the minimum leaves the
  ring and is set aside right of its heap's row, then consolidate. The
  last-node case says the heap is empty.
- **Q10 decrease_key.** Key flash old → new (−∞ for delete); when heap order
  breaks the edge and rule 1 turn red, then the cut. cascading_cut: mark and
  stop, cut again and climb, or stop at a root. No-cut, root and ValueError
  cases captioned.
- **Q11 insert / merge.** A new node appears while it is built, joins the root
  ring left of `min_node`, then "is 2 < min 14?". Merge splices `other`'s row
  into ours, sizes add, `other` empties. find_min, is_empty, `__len__` and
  IndexError captioned.
- **Q12 Rules.** 1 heap order, 2 `min_node` is the smallest root, 3 roots
  unmarked, 4 degree = number of children, 5 degree ≤ ⌊log_φ n⌋; 6 "root
  degrees all differ" after a consolidate within the operation. Paused while
  frozen. Honest red: rule 1 between the key change and the cut, rule 2 while
  the minimum is temporary or not yet updated.
- **Q13 Counters.** size, roots, marked, max degree / bound, links, cuts,
  cascade cuts, Φ = t + 2m with its change since the operation started.
- **Q14 Chains and summaries.** One badge chain per top-level operation and a
  pinned summary, e.g. `heap.decrease_key(20 → 11) done — n 17, 7 roots · cut
  11, cascade cut 15, cascade cut 9, stop at root 7 · work 4 (3 cuts) · Φ 8 → 7
  (−1)`.
- **Q15 Demo size.** Keep the 18-node demo (two-level cascade, 17-root
  consolidation). Browser trace ≈ 5 s against the 10 s limit; the whole run
  with analysis ≈ 6 s.
- **Q16 Freezes.** Each `link`, each `cut`, each child promotion, the minimum
  leaving the ring, and `merge`. Insert does not freeze.
- **Q19 Backwards.** Anchors come from one forward pass (`F.struct[i]`), so
  scrubbing back shows the same picture.
- **Q20 Tags.** The innermost frame's node locals, plus `min_node` per heap.
- **Q21 Temporary minimum.** Rule 2 turns red, the caption says temporary.
- **Q22 Marks.** Amber dot, flashes when set or cleared; `print_heap` keeps `*`.
- **Q23 Amortised.** Work (1 + links + cuts + promoted children) and ΔΦ side
  by side, never summed (CLRS scales Φ by a constant).
- **Q24 Operations.** A call made from module level on a heap; handles are
  labelled by their key at the call (`decrease_key(50 → 46)`, `delete(23)`).

## Ground truth

- The tracer's `locals` / `mem.roots` hold every visible name across frames;
  a call's own locals are its arguments plus names it binds or changes.
  The first step of a call keeps arguments only (stale locals).
- `extract_min` never lowers `smallest.degree`; the leaving node is exempt
  from rule 4.
- During consolidate `min_node` can point at a node that has been linked
  under another; roots are found by climbing parents from it. While
  `min_node` is None (the final scan) the previous root row is kept.

## Known limits

- Detection and captions rely on method and local names (`root`, `other`,
  `degree`, `smallest`, `child`, `parent`, `node`); other spellings fall back
  to pointer-change captions.
- 17 roots push the pane to its 0.6 minimum scale; the row scrolls sideways.
- Keys are shown by value; duplicate keys make captions ambiguous.
