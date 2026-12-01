# Naive suffix tree visualiser — design (2026-12-01)

Goal: animate the naive build in `DSA_DEFAULT_CODE['suffix-tree']` so a
learner sees each suffix inserted from the root, character by character, and
why that costs O(n²) time and space. The demo text `abacabadadbcabad` is the
Ukkonen mode's, so both modes build the same tree.

Files: `src/panels/naiveSuffixTreeFacts.js` (pure trace analysis),
`src/panels/naiveSuffixTree.js` (pane config), `makeSuffixTreePane()` in
`src/panels/suffixTree.js` (the drawing, shared with Ukkonen),
`tests/naivesuffixtree.sim.mjs`, a `PANES` entry, styles in `style.css`, the
mode set to `ready` in `src/config.js`.

## Decisions

- **Q1 Scope.** The build (17 insertions) and the 6 `search()` calls animate;
  `print_tree()` and the `$` error only show in Output. Tab "Suffix Tree".
- **Q2 Shared renderer.** The Ukkonen renderer became `makeSuffixTreePane(cfg)`
  (like `makeTreePane` in `bst.js`); the naive facts produce the same view
  model. Ukkonen-only parts (links, extension point, ticks, grid, index line)
  are simply absent.
- **Q3 Edge labels.** The stored string only; the tooltip gives its length
  ("a copy: n characters stored").
- **Q4 Text strip.** The suffix underlined from `start`, its matched part
  shaded, the character being compared boxed (`i`).
- **Q5 The walk.** `curr` amber, the path from the root blue; on the edge
  being walked matched characters green, the compared one amber, a mismatch red.
- **Q6 Split, line by line.** `mid_node` floats (dashed) where it will hang;
  attaching it detaches the old child (faded, tagged), whose label then
  shrinks; it is re-attached, then the new leaf floats and is hung.
- **Q7 State card.** suffix (`start_index`, text), `i` and the text index it
  points at, `curr`, `first_char`, `child`, `edge_label`, `j`; search shows the
  pattern instead.
- **Q8 Work chart** (replaces the grid). One bar per suffix: grey its length,
  blue the characters compared; total against the n(n+1)/2 bound.
- **Q9 Counters.** Characters compared, edges walked whole, leaves hung from
  the root / from a node, splits of a leaf edge / into a node, leaves,
  internal nodes, characters stored and what index pairs would store.
  One short row each (the side column is 248 px).
- **Q10 Invariants.** 1 distinct first characters, 2 internal nodes have 2+
  children (the running `mid_node` exempt), 3 leaves = suffixes inserted.
  Detached and floating nodes are exempt.
- **Q11 Captions.** One per Python line; a summary per suffix (pinned by the
  sim, matching the default code's comments) and for the build.
- **Q12 Search.** As in the Ukkonen pane: pattern row, compared and matched
  characters, a red mismatch, a ghost for a missing edge, the subtree lit,
  `results` collected depth first, then sorted.
- **Q13 No worst-case demo.** The default code stays as approved; paste
  `"aaaaaaaa"` to see the quadratic case.
- **Q14 Detection.** Exact names: `text`, `root`; nodes with `label`,
  `children` (dict), `leaf_index`; methods `_build`, `_insert_suffix`,
  `search`, `_collect_leaves`, `print_tree`.
- **Q15 Pacing and motion.** As the Ukkonen pane.
- **Q16 Legend.** curr, path from the root, matched / compared character,
  mismatch, new node, detached, missing edge, invariant broken.
- **Q17 Tags.** The names pointing at nodes: `curr`, `child`, `mid_node`,
  `leaf`, `new_leaf`, `node` (collect). Leaf tags sit right of the box, side
  by side (24 px rows leave no room below); this also applies to Ukkonen.
- **Q18 Work chart details.** Suffixes not yet inserted dim; the current one
  outlined; "compared" counts every `edge_label[j] == suffix[i]` test,
  including the failing one (35 for the demo).
- **Q19 After the build.** The card dims, search draws on top.
- **Q20 Tests and docs.** This spec, the sim, the README bullet; the e2e
  "Every pane" check covers the new mode.

## Ground truth

- Line roles are learned from every run of a method: a line is named by what
  it ever changes (`#kids`, `#label`, `#leaf`, a child call, a local); a line
  that never changes anything is a test, named by the lines before it
  (after `first_char` → the edge test; after `j` → the inner `while`; after
  `curr` / `i` → the outer `while`; after the inner `while` → `j ==
  len(edge_label)` or the search compare). A repeated value (the same
  `first_char` twice) cannot hide an assignment.
- Floating nodes come from the running frame's `mid_node`, `leaf` and
  `new_leaf` while they are not reachable from the root.

## Known limits

- Exact names of the default code; other spellings get the message naming
  the needed fields.
- Only the first tree in a run is drawn.
