# Ukkonen suffix tree visualiser — design (2026-12-01)

Goal: animate the Ukkonen default code (`DSA_DEFAULT_CODE['suffix-tree-ukkonen']`)
so a learner sees every trick that makes the build linear: edge labels as
index pairs, rapid leaf extension through the shared end `e`, skip-count,
suffix links, the showstopper, and the remainder that carries rule 3's
deferred work into the next phase. The demo text `abacabadadbcabad` starts
with the worked example `abacabad` (phases 0–7 match it exactly) and adds
the cases it never reaches.

Files: `src/panels/suffixTreeFacts.js` (pure trace analysis),
`src/panels/suffixTree.js` (renderer), `tests/suffixtree.sim.mjs` (sim over
the default code), a `PANES` entry in `src/panels/panes.js`, styles in
`style.css`, the mode set to `ready` in `src/config.js`.

## Decisions

- **Q1 Scope.** The whole build (17 phases) and `search()` animate;
  `print_tree()` and the `$` error only show in Output. The plain "Suffix
  Tree" mode stays planned.
- **Q2 Direction.** Left to right: root on the left, one leaf per row,
  parents centred on their children — the shape of `print_tree()`.
- **Q3 Edge labels.** Text over its `start..end` indexes; a leaf edge's end is
  written `e`, so rapid leaf extension visibly changes one value.
- **Q4 Text strip.** Indexes, `i` (phase character), `j` (suffix extended,
  `j..i` underlined), the remainder shaded, `▲e` under the global end, and the
  focused edge's `start..end` range overlined.
- **Q5 State card.** `i`, `j`, active node, remainder (text, start, length),
  `last_j`, `e`, `pending`; a changed value flashes.
- **Q6 Extension grid.** Phase rows × suffix columns: rule 1 via `e` (pale),
  rule 2 (green), rule 3 (amber), skipped by the showstopper (hatched); the
  current cell outlined.
- **Q7 Suffix links.** Every link as a faint dashed arc; the one set or
  followed is lit; a link about to be set is previewed in amber; the pending
  node is tagged `pending · link?`. The root's self link is not drawn.
- **Q8 Skip-count.** The active ring hops node to node; captions show only the
  first character is read and the arithmetic (`2 ≤ 3: skip the whole edge`,
  `10 > 1: stop 1 character in`).
- **Q9 Rules.** Rule 1: every leaf label's new character flashes as `e`
  moves. Rule 2: a new leaf, or an edge split with a new internal node. Rule 3:
  the compared character, then the remainder grows. The extension point is a
  dot, on a node or partway down an edge.
- **Q10 Counters.** Explicit vs naive extensions, skip-count hops and
  characters, links followed, root drops, leaves, internal nodes.
- **Q11 Node labels.** Internal nodes by the string they spell (`"aba"`), the
  root as `root`, leaves as boxes with their suffix number.
- **Q12 Implicit suffixes.** A hollow tick `jN` where each suffix
  `last_j + 1 .. e` ends; they turn into leaves in the `$` phase.
- **Q13 Search.** A pattern row; the walk lights matched characters; a
  mismatch is red on the edge, a missing edge is a ghost stub; the subtree
  below the match lights up and its leaves are collected, then sorted.
- **Q14 Rules strip.** Distinct first characters, internal nodes with 2+
  children, leaves = `last_j + 1`, every internal node linked except
  `pending`. The node a running `rule_2` is building is exempt.
- **Q15 Pacing.** One Python line per step; no phase-jump control.
- **Q16 Detection.** Exact names of the default code: a tree with `text`,
  `root`, `global_end`, `active_node`, `rem_start`, `rem_length`, `last_j`
  (and `pending`); nodes with `start`, `end`, `children` (dict),
  `suffix_link`, `suffix_index`.
- **Q17 Events.** The tree, active point, links and counters come from the
  snapshots; the method name plus what the line changed picks the caption.
- **Q18 Long labels.** More than 12 characters keep both ends (`cabad…cabad$`);
  the full text and indexes are in the tooltip.
- **Q19 Arrangement.** Op strip, text strip, caption, then the tree beside a
  side column holding the state card, the grid and the call stack; counters,
  rules and legend below. Changed during the build from "card and grid in a
  row under the tree": that row left the tree about 150 px tall. On a narrow
  pane the side column drops below the tree.
- **Q20 Motion.** Only a single forward step animates; jumps redraw.
- **Q21 Split.** Ground truth line by line: the old lower edge, cut loose for
  two lines of `rule_2`, stays faded under its old parent, tagged `detached`.
- **Q22 After the build.** The tree stays, the state card dims ("build done"),
  search draws on top; `print_tree` changes nothing.
- **Q23 Colours.** The trie palette: amber active / rule 3, blue path /
  remainder, green new / rule 2, red mismatch / broken rule, violet links.
- **Q24 Files and tests.** As listed above; the sim pins one summary per
  phase, the build and search summaries, and one caption or drawing check for
  each of the 24 cases.

## Ground truth

- A step's state is before its line runs; a caption describes what that line
  does (the change up to the call's next step, or the child call it makes).
- Inside `Node()` / `End()` the snapshot does not reach the tree; the last
  tree is carried over.
- `rem_start` and `rem_length` change on separate lines; while `skip_count` or
  `follow_suffix_link` runs, the extension point is drawn from the state at
  the call's start.

## Known limits

- Captions and detection rely on the default code's names; other spellings
  show the message naming the needed fields, or generic captions.
- Only the first tree in a run is drawn.
- The tree keeps a scale of at least 0.8 so labels stay readable; on a short
  pane it scrolls and follows the active node.
