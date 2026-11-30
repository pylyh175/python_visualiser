# B-Tree visualiser — design

Mode id `b-tree` (DSA folder). Grilled 2026-11-30 in two rounds (Q1–Q15); every recommendation was accepted. The look follows the BST / AVL / Red-Black panes (shell, call-stack column, captions, legend, fit-zoom, narrow pane, reduced motion, op badge, case badges, rules strip), but a B-tree node holds a list of keys and a list of children, so it has its own facts module and renderer.

- **Default code:** `DSA_DEFAULT_CODE['b-tree']` in `src/config.js`, with `t = 2`. 14 inserts (plain leaf insert, leaf split, inner split, two root splits) and 7 deletes cover case 1, 2a, 2b, 2c, 3a borrow left / right (leaf and inner level), 3b merge right / left (leaf and inner level) and the root shrinking; plus a duplicate insert, a search hit and miss, and a delete miss.

## Decisions

| # | Decision |
|---|----------|
| Q1 | Tabs `Output \| B-Tree`: the tree plus a call-stack column. |
| Q2 | `panels/btreeFacts.js` (on `hashShared`'s table / call analysis, not on `bstFacts`) and its own renderer `panels/btree.js`, reusing the shared caption, legend, call stack, fit-zoom and flash helpers. |
| Q3 | A node is a row of `2t − 1` key cells (empty cells faint, dashed). Child links leave from the gaps between keys. A full node (`2t − 1` keys) gets an amber `full` tag; a non-root node at the minimum (`t − 1` keys) a blue `min` tag. |
| Q4 | Leaves left to right in key order on one row; each parent centred over its children; nodes glide on every change of shape. |
| Q5 | The `key_index` scan: an `i` marker steps across the cells with the comparison in the caption (`25 > 15 → next`, `25 ≤ 40 → stop: i = 1`); then the link into the chosen gap lights up. |
| Q6 | During `split_child`, `merge_children`, `borrow_from_left` and `borrow_from_right` node positions freeze; key cells are tracked by key value, so a key glides from its old cell to its new one; a key briefly in two nodes (list slicing) shows a faded copy in the node it is leaving. When the call returns, everything glides into the new layout. |
| Q7 | Split: the middle key lifts into the parent, the right half slides into a new node; a root split adds a new root above (height + 1). Borrow (3a): the separator drops into the thin child and the sibling's end key rises (and, at the inner level, a subtree's link moves across). Merge (2c, 3b): the separator drops, the right child's keys slide in, the emptied node fades; the empty root fades (height − 1). Predecessor / successor (2a, 2b): the walk to the max / min, then that key moves up into the inner node's cell. |
| Q8 | Rules strip: rule 1 keys sorted · rule 2 every non-root node has t − 1 … 2t − 1 keys · rule 3 k keys → k + 1 children · rule 4 all leaves at the same depth. Paused while a list operation (Q6) is mid-way. A node breaking rule 2 or 3 gets a red ring. |
| Q9 | Walking down: the recursive frames (`search_aux`, `insert_non_full`, `delete_aux`) light a path, with a gliding `node` tag on the current one. A thin child about to be entered flashes its `min` tag, with the caption `child [50] has only 1 key (t − 1) → fix it before going down (case 3)`. |
| Q10 | Header: the operation, then `size`, `height`, `t`, `visited` (nodes entered), and `splits` / `merges` / `borrows` within the operation. |
| Q11 | Case chains as in Red-Black: delete `Case 3b merge → Case 3a borrow right → **Case 1**`, insert `root split → **leaf split**`. The "done" caption summarises the operation. |
| Q12 | `search`: the walk, then a green ring on the found key or a red miss in the leaf. `get_min` / `get_max`: the edge walk with a ring on the answer. `height`: the left-edge walk. `in_order`: visit numbers and a `result` strip. `print_tree`: the printed level's nodes highlighted. A duplicate insert flashes the equal key red. |
| Q13 | Detection: a tree is an instance with `root` and `t` (`min_degree` / `order` / `degree`); a node is an instance with a key list (`keys`) and a child list (`children` / `child` / `kids`). Methods come from name lists (`shortcut:`). No-tree note: "No B-tree found — needs a class with root and t, and nodes with keys and children lists." |
| Q14 | Spec → tracer change → `btreeFacts.js` → `btree.js` → `tests/btree.sim.mjs` (every case of the demo) → headless screenshots → mark `ready`. Commits only after the user's OK. |
| Q15 | Tracer (`runner.py`): a list attribute whose items are all instances of the owner's class (`children`) costs no depth, like a same-class link, capped by `MEM_MAX_LINKED`. Without it, the tracer's `MEM_MAX_DEPTH` cut the leaves of a 3-level tree. |

## Ground truth used

- **Nodes per step:** every node instance in `mem` (its `keys` and `children` lists), carried over from the last step that recorded it when a step's `mem` misses it (as in `rotationKit`).
- **Freeze window:** from a list-operation call's first step up to its return step.
- **Key identity:** keys are unique (a duplicate insert raises), so a key cell is the same element wherever it sits. A key found in two nodes is shown in full where it was not on the previous step, and as a faded copy where it was.
- **Cases:** read from the calls each operation makes — `split_child` from `insert` = root split, else a leaf or inner split by the child's kind; `fill_child` → which of `borrow_from_left` / `borrow_from_right` / `merge_children(i)` / `merge_children(i − 1)` it calls; `delete_from_inner` → `get_max` (2a) / `get_min` (2b) / `merge_children` (2c); case 1 = a `delete_aux` call on a leaf holding the key; root shrink = the root changing to its own child.

## Known limits

- Detection uses attribute, method and local names (the `shortcut:` above).
- Keys must be unique.
- Trees over 100 nodes are cut by the tracer.
