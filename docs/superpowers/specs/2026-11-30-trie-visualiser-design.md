# Trie visualiser — design (2026-11-30)

Goal: animate the trie default code (`DSA_DEFAULT_CODE['trie']`) so a learner
sees how a word becomes a path of letters, why search and starts_with differ
only in the end-of-word test, how autocomplete walks a subtree in a → z order,
and how delete removes exactly the nodes no other word needs.

Files: `src/panels/trieFacts.js` (pure trace analysis), `src/panels/trie.js`
(renderer), `tests/trie.sim.mjs` (sim over the default code), wiring in
`index.html`, `src/dom.js`, `src/state.js`, `src/runner.js`,
`src/panels/shared.js`, `src/panels/output.js`, styles in `style.css`.
Tracer: `runner.py` records a `children` list of the owner's class or None
(and a dict of the owner's class) at the owner's depth, so a deep trie is
not cut by the memory depth cap.

## Decisions

- **Q1 Process.** Spec → facts → renderer → sim → headless screenshots → mark
  `ready`. Commits only after the user's OK.
- **Q2 Modules.** Own facts / renderer pair, reusing `hashShared.analyseTables`,
  the strip, rules, call stack, legend styling and freeze-then-glide.
- **Q3 / Q20 Detection.** A trie is an instance with `root` naming a node;
  nodes have `children` (a list of slots or a dict letter → node) and an
  end-of-word flag (`is_end_of_word`, `isLeaf`, `is_end`, `end`, `is_word`, …).
  Method aliases: `isPrefix` / `startsWith` → starts_with; locals `curr` → node,
  `key` → word. Unknown methods get pointer-change captions.
- **Q4 Layout.** Top-down tree, root drawn empty and labelled `""`, each node
  shows the letter leading to it, children in slot order a → z, parents
  centred. A word end has a double ring and the word it spells below it.
- **Q5 Slot strip.** One row of 26 cells (a … z) for the active node (the
  innermost frame's `node`); filled cells bold, the `index` cell lit, the
  caption shows `ord("t") − ord("a") = 19 → slot 19`. Dict children show only
  their keys.
- **Q6 Word cursor.** The word (or prefix) as letter boxes: done letters green,
  the current letter lit, a failing letter red; `word_so_far` while collecting.
- **Q7** Every trie variable drawn, side by side, labelled by name.
- **Q8 Rules.** 1 no dead branches (every leaf is a word end; the path an
  insert is building is exempt), 2 `word_count` = number of word ends, 3 every
  node has 26 slots, slot i = letter chr(97 + i) (list children only; the
  letter is the slot, so the check is the slot count). Honest red: rule 1
  between unmarking and pruning, rule 2 between a mark and the count update.
  Paused while a prune is frozen.
- **Q9 Counters.** Words, nodes, height; per operation letters walked, nodes
  created / reused / pruned, and the work note (O(length of the word)).
- **Q10 / Q19 Chains and summaries.** One badge chain per top-level call and a
  pinned summary; queries (`search`, `starts_with`, `words_with_prefix`, `len`)
  get `→ value — why`.
- **Q11 Tags.** The innermost frame's node locals; `root` above each root.
- **Q12 insert.** check_word, then per letter the index, "slot empty → make a
  node" (dashed green, appears in place) or "slot taken → reuse (shared
  prefix)", node moves down; the end mark (double ring flashes) and the count,
  or "already a word → nothing changes".
- **Q13 find_node / search / starts_with.** The path lights letter by letter;
  a missing slot shows a dashed red ghost node; the verdict names the test that
  decided it.
- **Q14 check_word.** One caption per letter; a bad letter turns red, ValueError,
  nothing changed.
- **Q15 words_with_prefix / collect_words.** Walk to the prefix, the subtree
  lit and the rest dimmed, depth first with the slot cursor across all 26
  slots, each append adds a chip, finished nodes drawn as done; the closing
  caption explains the sorted order.
- **Q16 delete.** The search ("is it stored?"), then delete_from down the
  path (depth cursor), unmark at the bottom, each frame's "still needed?"
  test on the way up, the prune, the first needed node stops the pruning,
  return values on the call stack.
- **Q17 has_children.** Caption lists the filled slots.
- **Q18 Freezes.** Only a prune: the step after `children[i] = None` still
  draws the pruned node as a ghost in place; the next step glides.
- **Q21 Pane.** Strip, caption, rules, word cursor row, slot strip row, then
  the tree with the call stack beside it, result chips, legend.

## Ground truth

- A step's state is before its line runs; a call's own locals are its
  arguments plus names it binds or changes (the tracer shows every visible
  name); the first step keeps arguments only.
- A new node exists (inside `TrieNode.__init__`) before the slot assignment
  attaches it; it is drawn as a new node under its parent meanwhile.

## Known limits

- Captions rely on method and local names (`node`, `child`, `char`, `index`,
  `depth`, `word_so_far`, `words`); other spellings get generic captions.
- A local that a recursive call binds to the same value its caller held is
  not seen as its own until it changes.
- Wide tries push the pane to its 0.6 minimum scale; the tree then scrolls.
