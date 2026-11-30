# Red-Black Tree visualiser — design

Mode id `red-black-tree` (DSA folder). Grilled 2026-11-30 in two rounds (Q1–Q19); every recommendation was accepted. It builds on the BST and AVL visualisers (`2026-11-29-binary-search-tree-visualiser-design.md`, `2026-11-30-avl-tree-visualiser-design.md`): their layout, tags, ghost slot, return chips, narrow pane, reduced motion, helper frames in the call stack and line-by-line rotations (frozen positions, ↻ / ↺ arrow, cut / new links, `None` chip for `middle`) all apply.

- **Default code:** `DSA_DEFAULT_CODE['red-black-tree']` in `src/config.js`: iterative, with parent links. 12 inserts and 8 deletes reach every fix-up case on both sides (insert cases 1–3 left and right, standalone and chained; delete cases 1–4 left and right, the double black stopping at a red node and climbing to the root), plus a red removal, a black node with a red child, two-children removals, a duplicate insert, a search hit and miss, and a delete miss.

## Decisions

| # | Decision |
|---|----------|
| Q1 | Tabs `Output \| Red-Black Tree`, the `makeTreePane` shell. |
| Q2 | The AVL rotation machinery moves to `panels/rotationKit.js` (per-step link graph, freeze window, cut / new links, `None` chip, rotation captions); `avlFacts` and `rbFacts` both use it. `rbFacts.js` builds on `bstFacts` detection and writes its own captions. |
| Q3 | Nodes are filled red or near-black. A recolor cross-fades the fill and pulses the node. |
| Q4 | A rules strip: rule 1 red or black · rule 2 root is black · rule 3 no red-red · rule 4 equal black heights (plain digits: circled ones render badly in the monospace font), each green while it holds and red while broken. The red-red pair is marked. |
| Q5 | Parent links are not drawn. A step that sets one flashes a dashed upward arrow, and the caption names it. |
| Q6 | Walking down without recursion: gliding `current` / `parent` tags, a trail of the nodes visited, the comparison in the caption, and the ghost slot when `current` is `None` (red on a miss; the new node grows there on insert). |
| Q7 | Insert fix-up: tags `node` / `parent` / `grandparent` / `uncle`; the triangle or line is highlighted before its rotation; case badges `Case 1 · red uncle → recolor`, `Case 2 · triangle → rotate left at 40`, `Case 3 · line → rotate right at 95`; the caption explains the choice through the uncle's color. |
| Q8 | Each recolor shows before → after in the caption; insert case 1 adds a `recolor n/3` sub-badge. |
| Q9 | Delete fix-up: a double black marker on the node (or the ghost slot when it is `None`) that climbs on case 2 and is absorbed at a red node or the root; tags `node` / `parent` / `sibling` plus `near` / `far` on the sibling's children; case badges `Case 1 · red sibling`, `Case 2 · black sibling, black children → push up`, `Case 3 · near child red → rotate sibling`, `Case 4 · far child red → rotate parent, done`. |
| Q10 | No NIL leaves; `None` appears only as the ghost slot. |
| Q11 | Header: the operation, then `size`, `height`, `black height`, `visited`, `rotations`, `recolors`. |
| Q12 | Detection: BST shape plus a color attribute (`color` / `colour` / `red` / `is_red`) holding `red` / `black` (any case), `R` / `B`, or a boolean. `parent` is optional. Fix-up, rotation and helper methods come from name lists (`shortcut:`). No-tree note: "No Red-Black tree found — needs nodes with left/right and a color." |
| Q13 | `black_height()`: `bh` badges fill in as its calls return, with `black_height(30) = 1 + 1 (30 is black) = 2` in the caption; a `ValueError` flashes the offending node. |
| Q14 | Spec → `rotationKit.js` (AVL sim still green) → `rbFacts.js` → renderer hooks → `tests/rbt.sim.mjs` (every case of the demo) → headless screenshots → mark `ready`. Commits only after the user's OK. |
| Q15 | Every node shows a `bh` badge (black nodes on each path down to a `None`, `None` = 0) from the live links. When a node's two sides differ it reads `bh 1≠2`. |
| Q16 | Rule ④ broken: the node gets a red ring; its shorter side's edge (or ghost slot) is dashed red and labelled `−1 black`. |
| Q17 | While a rotation holds positions, the rules strip is grey ("paused during rotation") and is re-checked when it finishes. |
| Q18 | The case badge shows the chain so far with the current case in bold: `Case 1 → Case 3 → **Case 4**`, `Case 2 → **Case 2**`, `Case 1 → **Case 3**`. |
| Q19 | The "done" caption summarises: `insert(70, 'I') done — 9 keys, black height 2 · case 1 recolor at 80, case 3 rotate left at 20`, `delete(30) done — red child 25 turned black`, `· nothing to fix`. |

## Ground truth used

- **Colors, links and parent links per step:** `rotationKit.buildGraphs` (`G[i]`), with the carry-over rule for nodes missing from a step's `mem`.
- **Loop variables:** `trackLocals` records the node-valued locals of the walk, insert, delete, fix-up and `replace_child` frames while each is innermost; tags use the latest values, so they stay put while a helper such as `is_red` runs.
- **Insert iterations:** each starts when `grandparent` changes. The case is decided by the first `is_red` call after that (the uncle's color), and by the rotations the iteration makes (two = case 2 then 3, one = case 3).
- **Delete iterations:** a decision is made whenever `sibling` changes: red sibling → case 1; both of its children black → case 2; far child black → case 3; else case 4. The double black's side follows the code: `node is parent.left`, where `None is parent.left` is true when that child is empty.
- **Rules:** computed over the nodes that hang from the root; paused while a rotation is frozen.

## Known limits

- Detection uses attribute, method and local names (the `shortcut:` above).
- Keys must be unique (return values are matched by key).
- Trees over 100 nodes are cut by the tracer.
