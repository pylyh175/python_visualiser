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
  rules and legend below (moved into the side column by Q26). Changed during the build from "card and grid in a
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

## Fit (second round, same day)

The default demo did not fit a maximised output panel (about 1110 × 628 px):
the counters, rules and legend under the tree left it about 215 px tall.

- **Q25 Focus mode.** A generic ⛶ Focus button in the output tab bar
  (`src/focus.js`) makes the output panel fill the window. It is a CSS overlay,
  not the browser Fullscreen API.
- **Q26 Side column.** Counters, rules and legend move into the side column
  (state card, grid, counters, rules, call stack, legend), so the tree runs to
  the pane's bottom. The column drops below the tree on panes narrower than
  560 px (was 700 px, which stacked a 676 px pane and left the tree 144 px).
- **Q27 Rules.** One summary line, "✓ 4 invariants hold"; click to list them.
  It turns red and opens itself when a rule breaks.
- **Q28 Legend.** A `Legend` toggle, closed by default, remembered in
  localStorage (`vizStLegend`).
- **Q29 Inline indexes.** `start..end` sits after the edge text on one line;
  rows go from 34 to 24 px. Implicit-suffix tick labels move beside their
  circle (above it on a node) so they don't reach the next row.
- **Q30 Zoom.** Fit by default with a floor of 0.5 (was 0.8), capped at the
  viewport's base scale; − / Fit / + buttons in the tree's corner.
- **Q31 Grid.** Cells shrink to the column's width (8 px minimum); past 20
  columns only every 5th is numbered.
- **Q32 Focus controls.** The real Execution-steps panel moves to the top of
  the overlay and back, so nothing is duplicated. On stacked layouts the
  bottom dock (z-index 50) already floats above the overlay (z-index 40).
- **Q33 Focus shows output only.** The Variables panel stays hidden; the
  button shows with the tab bar.
- **Q34 Not remembered, no shortcut.** Focus starts off after a reload; Esc
  or the button exits, and so does a run reset that hides the tab bar.
- **Q35 One scale per run.** Fitted once to the run's final (largest) tree;
  refitted only when the pane changes size or layout. The svg keeps the final
  tree's size, so the root doesn't shift as the tree grows.
- **Q36 Stable chrome.** The caption reserves two lines. A run that calls
  `search()` keeps the pattern row from the start, and the collected
  positions sit on that row, so the build → search change doesn't shrink the
  tree box.
- **Q37 Manual zoom.** ×1.25 a click within 0.5–2, kept until Fit or a new
  run; not saved.
- **Q38 Counters.** One label / value row each, styled like the state card.
- **Q39 Tests.** `tests/mode-switch.e2e.mjs`: the final tree fits its pane at
  1400 × 900 without scrolling; Focus fills the window and its step bar steps;
  Esc restores the controls. The sim is unchanged (no facts changed).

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
- The tree keeps a scale of at least 0.5 so labels stay readable; on a short
  pane it scrolls and follows the active node. Fit never enlarges past the
  viewport's base scale; use + for that.
