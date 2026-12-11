# Huffman Coding visualiser — design (2026-12-11)

Grilled 2026-12-11, Q1–Q16, all answered "yes, recommended". Mode id
`data-compression.huffman-coding` (Data Compression → Huffman Coding), made `ready` by
this design. The default code is that entry in `src/defaultCode.js`:

- `calculate_frequencies(text)`: count each letter;
- `build_huffman_tree(frequencies)`: merge the two smallest nodes until one is left, with
  two sorted queues in place of a heap (no imports);
- `generate_huffman_codes(node, code, codes)`: the path to each leaf, 0 left and 1 right;
- `huffman_encode(text, codes)` and `huffman_decode(encoded_text, root)`.

It runs four texts, then three errors:

| Input | What it shows |
|-------|---------------|
| `"geese need seeds"` | every kind of merge, a three-way tie, a deep tree: 36 bits |
| `"abcd"` | equal counts, a balanced tree: no shorter than a fixed length |
| `"zzzz"` | one letter: the root is a leaf, and its code is `0` |
| `"lossless"` | a chain: each merge adds one leaf |
| `""` | no letters, so no tree |
| encode `"lesson"` | `n` has no code |
| decode `"1101"` | the bits stop in the middle of a code |

## Intent

Show why the code is short, and why it can be read back:

- A merge puts every letter below it one level deeper, so each of them costs one more bit
  each time it appears. The rare letters should pay, so the two smallest nodes merge.
- The sums of the merges add up to the bits the text takes.
- Letters are only at the leaves, so no code is the start of another. The decoder needs
  no separators: the first leaf it reaches is the letter.

## Non-goals (Q8)

- Canonical and adaptive Huffman, storing the tree as bits, packing bits into bytes.
- Texts of more than 100 letters (the tracer keeps 100 items) or more than 24 different
  ones. The pane says so, and draws the rest of the run.
- The entropy limit (Q6).

## Where it lives (Q2)

`src/panels/compression/huffFacts.js` (pure) and `huffman.js` (drawing), drawn by the
generic recursion pane renderer (`recursionPane.js`). `panes.js` gives the mode its own
entry, `HUFFMAN`, matched by mode id. The tree is drawn with `kits/treeLayout.js` and the
BST's CSS classes (`.bst-*`). The BST, AVL and red-black panes are untouched.

## Pane parts

1. **Strip and stages (Q1, Q4).** One cell per text with its result (`36 bits`), and one
   red cell per error. Under it, the stages of the text on show: count, build, codes,
   encode, decode. Everything jumps when clicked. An encode or a decode of other data than
   the text's is a cell by itself, with the tree it uses.
2. **The text (Q9, Q12, Q13).** A row of letters, with a pointer while it is counted.
   Encoding puts each letter's code under it. Decoding turns it around: the bits not read
   are grey, and each letter appears over the bits that made it. Each code is a block, in
   two alternating shades. A space is drawn `␣`.
3. **The tree (Q3, Q10).**
   - While it is built, the top row is the queues: the leaves waiting on the left, the
     inner nodes on the right. A heap or a sorted list is one queue.
   - The fronts are outlined in blue. The one taken turns yellow and stays at the front.
   - On a merge, the two slide under their new parent, which joins the end of its queue.
     Nodes are keyed by the tracer's id, so the CSS `transform` transition moves each one.
   - Once it is one tree, it moves up and to the middle.
4. **The table, the sums, the sizes (Q6, Q9, Q11).** Letter, count, code, and
   count × length. Then the sums of the merges. Then three bars: Huffman, fixed length,
   ASCII (left out when a letter is not ASCII), and a note that the table must be stored.
5. **Codes (Q11).** The path lights up, with the code so far under the node in hand.
6. **Encode and decode (Q12).** Encoding lights the letter's row, and faintly its path.
   Decoding walks down from the root, green at a leaf.
7. **Errors (Q14).** An empty stage with the reason, a ghost row in the table, or a red
   node where the walk is stuck.

## Rules (Q5)

| # | Rule | Judged |
|---|------|--------|
| 1 | Each merge takes the two smallest nodes | at each merge, against all the nodes waiting |
| 2 | No code is the start of another | once the codes are made; an empty code breaks it |
| 3 | The encoded text is as short as can be | once the codes are made, against the true counts |
| 4 | Decoding gives the text back | when the decode returns |

Rule 1 is told from the tree, not the order of a tie: any two nodes with the smallest
counts will do. A letter with one code of one bit counts as the shortest for a text of one
letter. A decode that goes the wrong way is said at once, in the caption.

## Recognition (Q7)

- **The merge** is the sum of one attribute of two names, such as
  `left.frequency + right.frequency`. It gives the attribute and the function that builds.
- **Nodes** are instances with that attribute and two children. The children are told by
  what they link to, and the symbol by its name or by holding text.
- **Queues** are lists read at an index and then that attribute
  (`leaves[next_leaf].frequency`), else the lists that nodes are popped from. A heap is
  shown in the order its nodes leave. A tuple with a node in it counts as the node.
- **The other functions** are told by what they take and give:

| Stage | Takes | Gives |
|-------|-------|-------|
| count | the text | a dict of letter → number, before the build |
| codes | a node | a dict of letter → bits |
| encode | a text | bits |
| decode | bits and a node, or bits and the codes | a text |

Stages that the program lacks are left out. With no count, the text is the string whose
letters are the leaves'. With no such string, there is no row of letters. When there is no
tree at all, the tab shows `NEEDS`.

Two traps in the trace:

- A step shows the variables of outer frames too. Until a function sets a name, what the
  step shows under it may be the last run's, so the facts wait for that line.
- Python empties a list while it sorts it. In a sort's key function the queue keeps what it
  had.

## Fit (Q15)

Sizes are fixed, so one CSS zoom holds for every step. It is fitted to the largest view of
the run: the tree beside the table, or above it. It goes from ×1 to ×2, and Focus fills the
room. When the pane is too short for all of it, the node in hand is scrolled into view and
the caption sticks to the top.

## Tests (Q16)

- `tests/huffman.sim.mjs` runs the default code through `runner.py`. It checks the moments
  above, and on every frame: no two nodes overlap, each inner node is the sum of its
  children, and the bits add up. It also runs a heap, a sorted list, a heap of tuples, code
  outside any function, broken code for each rule, and texts past the limits.
- `tests/mode-switch.e2e.mjs` checks in Focus that the stage zooms, fits, and keeps its
  nodes over a merge.
