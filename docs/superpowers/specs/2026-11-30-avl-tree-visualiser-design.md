# AVL Tree visualiser — design

Mode id `avl-tree` (DSA folder). Grilled 2026-11-30 in two rounds (Q1–Q19); every recommendation was accepted. It builds on the Binary Search Tree visualiser (`2026-11-29-binary-search-tree-visualiser-design.md`): everything that spec says about layout, the `current` tag, ghost slots, return chips, delete cases, the narrow pane and reduced motion applies here too.

- **Default code:** `DSA_DEFAULT_CODE['avl-tree']` in `src/config.js`. The demo runs all four insert rotations (LL, RR, LR, RL), inserts that need no rotation, a duplicate, a search hit and a miss, all three delete cases, a delete followed by a single rotation, the delete case where the child's balance is 0, a delete followed by a double rotation, and a delete miss.

## Decisions

| # | Decision |
|---|----------|
| Q1 | Tabs `Output \| AVL Tree`. Same shell as BST: the tree plus a call-stack column, e.g. `rebalance(current=30)`, `rotate_right(current=30)`. |
| Q2 | `panels/avlFacts.js` calls into `bstFacts` (insert, search, delete cases, min, in_order) and adds only the AVL facts: heights, balance, rebalance, rotations. `bst.js` becomes a small factory (`makeTreePane`) with hooks for the extra badges and the rotation overlay; `panels/avl.js` configures it. |
| Q3 | Each node shows key and item, plus two badges that are always visible: `h` (the stored height) and `bf` (`left − right`). `bf` is grey for 0, amber for ±1 and red for ±2. |
| Q4 | A rotation plays line by line. The `current`, `new_root` and `middle` tags appear; an edge being cut turns dashed red and fades; an edge being made draws in green. Node positions stay frozen from the rotation's first step until the parent's link (or `self.root`) is reassigned; then everything glides into the new layout at once. While frozen, edges carry arrowheads, because a link can briefly point up (the cycle `current.left ↔ new_root.right`). A ↻ / ↺ arrow sits around the pivot for the whole rotation. |
| Q5 | When `rebalance` finds `|balance| > 1`, the node gets a red ring and its taller side (down to the deepest leaf, by stored heights) is shaded until the first rotation starts. The caption shows the arithmetic (`balance(30) = h(left) 2 − h(right) 0 = 2 > 1 → left side too tall`), then the child check (`left child 20 has balance +1 → Left-Left`). A case badge names the case and the fix (`Left-Left → rotate right at 30`). |
| Q6 | Double rotations: the badge reads `Left-Right · step 1 of 2: rotate left at 5 (straighten the left child)`, then `step 2 of 2: rotate right at 10`. Between them the caption says `now it is a Left-Left shape`. |
| Q7 | Every ancestor on the way up shows `height(20) = 1 + max(2, 1) = 3` and `balance(20) = 1 → still balanced`, even with no rotation. |
| Q8 | Delete reuses the BST case visuals, then rebalances on the way up. The balance-0 case has its own caption: `left child 7 has balance 0 → a single right rotation is enough`. |
| Q9 | Detection by shape, as BST Q9, plus a height attribute on the node (`height`, `h`, `_height`, `ht`). Rotation, rebalance and helper methods come from name lists (`shortcut:`). `balance` is a balance-factor name (it returns a number in common code), not a rebalance name. `height(node)` with a node argument counts as `get_height`. Without rotation methods the tree just glides from link changes, with no case badges. No-tree note: "No AVL tree found — needs a class with root and nodes with left/right/height." |
| Q10 | Header: the operation, then `size`, `height`, `visited` and `rotations` (within the operation). |
| Q11 | Spec → `avlFacts.js` + renderer → `tests/avl.sim.mjs` (every case of the demo) → headless screenshots → mark `ready`. Commits only after the user's OK. |
| Q12 | Gliding tags use the code's names (`current`, `new_root`, `middle`). The textbook roles appear only in captions: `30 (unbalanced) · 20 (taller child) · 10 (grandchild)`. |
| Q13 | When `middle` is `None`, a dashed `None` chip tagged `middle` sits at the empty child spot and moves across on `current.left = middle`. |
| Q14 | An `h` badge gets a dotted amber outline while the stored height differs from the real height of that subtree. |
| Q15 | `bf` badges are always `left − right`. Captions quote the code's `get_balance` return as it is; the subtraction is shown only when it matches. |
| Q16 | Helper frames (`get_height`, `get_balance`, `update_height`) appear in the call stack like any method, each with its own caption (`get_height(20) → 2, read from 20.height`), and pulse that node's badge. |
| Q17 | `height()` reads `root.height`: the root's `h` badge pulses and the caption reads `height() → 4 — stored at the root, no walk needed`. |
| Q18 | No separate case diagram; the real tree is the diagram. |
| Q19 | The "done" caption lists the rotations: `insert(7, 'H') done — 8 keys, height 4 · Left-Right (rotate left at 5, rotate right at 10)`, or `· no rotation needed`. |

## Ground truth used

- **The trace:** a step's state is the state *before* its line runs, so a caption that names a link change describes the line just executed (as in BST).
- **Detached nodes:** `mem.roots` only holds the innermost frame's locals. While a helper runs inside a rotation, the detached `new_root` subtree is missing from `mem`. A node missing from a step keeps its last recorded links and height. This is sound: code that cannot reach an object cannot change it.
- **Rotation window:** from the rotation's first step until the first step, at or after its return, where every node of the tree at rotation start is reachable from the root again and the links have no cycle.
- **Rotation roles:** `current` = the node argument at the start; `new_root` = its left child (rotate right) or right child (rotate left); `middle` = `new_root`'s inner child, all read from the links at the rotation's start.
- **Case:** rotations are grouped by the frame that called them. A single right rotation is Left-Left; a single left rotation is Right-Right; left then right is Left-Right; right then left is Right-Left. The balance values come from the `get_balance` calls in the same frame: the first on the pivot, the next on its child.

## Known limits

- Detection uses attribute, method and local names (the `shortcut:` above).
- Keys must be unique (return values are matched by key, as in BST).
- Trees over 100 nodes are cut by the tracer.
