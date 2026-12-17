# 🐍 Python Code Visualiser

A web-based Python code visualiser — type or paste Python code, visualise its execution
step by step, and inspect the output at each point.

## How to run

Double-click **`start.bat`** — it starts a tiny local web server and opens the
browser. An internet connection is required to load the Pyodide (Python 3.14)
runtime from the CDN.

Browsers refuse to let a `file://` page read sibling files, so `runner.py` can
only be fetched over http — opening `index.html` directly (without the server)
shows a friendly message reminding you to use `start.bat`.

To stop the server, close its minimized console window.

## Project structure

- `index.html` — page layout only
- `runner.py` — the Python tracer that runs inside Pyodide
- `style.css` — all styling
- `src/main.js` — application logic (editor rendering, step controls, Pyodide integration)
- `src/config.js` — settings and the DSA mode registry
- `src/defaultCode.js` — the sample Python code the editor shows for each mode
- `src/panels/panes.js` — the Output-panel pane registry: a new visualiser is one
  entry here (tab, match, render, "not found" note) plus its own pane files
- `src/panels/` — the general panels (`output`, `variables`, `recursion`,
  `displayOptions`) at the top, and one folder per family of visualisers, matching
  the mode menu: `sorting/`, `two-pointers/`, `dp/`, `linear/` (stack, queues,
  linked list), `hashing/`, `trees/`, `heaps/`, `graphs/`, `recursion/`, `patterns/`,
  `compression/`. A visualiser is a pane file
  (drawing) plus its `*Facts.js` (reads the trace, no DOM). Sorting, DP and graphs
  have one pane for the whole family and a list of its modes (`sorts.js`, `dps.js`,
  `graphs.js`): a new mode is its own files plus a line in the list. Recursion modes
  are registered in `recursions.js` and share `recursionPane.js`; pattern matching and
  compression draw through that same recursion pane.
- `src/panels/graphs/` — besides the modes, what they share: `graphModel.js`,
  `edgeList.js` (graphs kept as a list of edges), `pqRun.js` and `pqDraw.js` (priority
  queues), `mst.js` (spanning trees)
- `src/panels/recursion/` — besides the modes, what they share: `callFacts.js` (who called
  whom, when, and what came back) and `stage.js` (things that move). A recursion mode without a pane of its own gets the
  tree in `src/panels/recursion.js`
- `src/panels/kits/` — helpers shared across families; `traceKit.js` is the
  trace-reading kit every `*Facts.js` builds on: structures and calls on them,
  snapshots, each call's own names, Python spelling; `graphDraw.js` is the SVG graph that
  every graph mode shares
- `start.bat` — starts the local web server and opens the browser

## Features

- **Code editor** with line numbers and a *Visualize* button
- **Grey comments**: `#` comments and docstrings (a `"""` or `'''` string that starts
  its own line) are shown in grey, so the explanations stand apart from the code
- **Automatic indentation** while you type:
  - pressing Enter after a line ending in `:` (for / while / if / elif / else / def /
    class / try / except / finally / with) indents the next line automatically
  - typing `else`, `elif`, `except` or `finally` at the start of an indented line
    pops the line back out one level by itself
  - `return`, `pass`, `break`, `continue` also back out one level afterwards
  - pressing Enter on a blank auto-indented line exits the block
  - Backspace at the start of an indented line removes one indent level;
    Tab inserts 4 spaces and Shift+Tab outdents the current line
- **Step controls** once visualised:
  - `First` — jump to the first step
  - `Prev` — previous step
  - `Next` — next step
  - `Last` — jump straight to the final step
  - (arrow keys `←` / `→` also work)
- **Two arrows in the gutter**:
  - 🟢 green `▶` — the line that just executed
  - 🟠 orange `▶` — the next line to be executed
- **Smart stepping**: comment lines and docstrings (module, class or function
  doc blocks, including multi-line ones) are treated as documentation and are
  never marked as the current or next line — the arrows jump straight to the
  next executable line.
- **Variables panel** on the right showing the state of variables at the current step
- **Output panel** showing exactly what has been printed so far at the current step;
  **⛶ Focus** (in its tab bar) fills the window with it, step controls on top — Esc exits
- Works with `for` loops, `while` loops, `if/else`, `print`, nested functions, lists,
  dicts, and strings — i.e. anything the real Python interpreter can run

### DSA visualisers (auto-detected from your code)

- **Recursion tree** — animated call tree for recursive functions; grows with
  depth, switches to text view beyond 250 nodes; click a node to jump to its step.
- **Binary Search** (Recursion) — the sorted list as bars, with a dashed line at the
  height of the value searched for: a bar above it is too big, one below it too small.
  `low`, `mid` and `high` slide under the bars, with an empty slot at either end for
  when they leave the list. Every look says what it found and why half of what is left
  can go; that half turns teal (too small) or orange (too big) and fades. Each call adds
  a row under the bars, as wide as the range it searches, and the answer climbs back up
  through the rows unchanged. A strip has one cell per search; the end of each compares
  the looks with checking one by one. Click a search or a row to jump. Rules: the list is
  sorted, the value is never thrown away, each call has fewer values. An unsorted list,
  `mid` instead of `mid + 1` or the wrong half turns them red. Other recursive versions
  (slices, over 100 values) get the recursion tree — see
  `docs/superpowers/specs/2026-12-08-binary-search-visualiser-design.md`.
- **Tower of Hanoi** (Recursion) — three pegs with coloured, numbered disks; a disk that
  moves is lifted, carried over and put down. Under the pegs, `source`, `helper` and
  `target` slide to where the running call has them. The disks that call must move stay
  bright, with a dashed outline where they must end up; the others fade. A row per open
  call shows its plan (the smaller disks out of the way, its own disk, the smaller disks
  on top) and how far it is. A cell per move, up to 5 disks, shows the pattern
  `1 2 1 3 1 2 1`. Captions say why a disk cannot move yet, and add up the moves on the way
  back. Click an example, a call or a move to jump. Rules: one disk at a time from the top,
  none on a smaller one, each call has fewer disks. Any names will do, for pegs in a dict or
  list, pegs passed as lists, or code that only prints its moves — see
  `docs/superpowers/specs/2026-12-08-tower-of-hanoi-visualiser-design.md`.
- **Permutations** (Recursion) — the list, and below it the tree of choices: a branch per
  choice, a leaf per order. All of it is there from the start, faint, and lights up as it is
  tried. A choice swaps two values in blue and locks the place; its undo swaps them back in
  orange. The leaves show what `result` really holds, so without the copy they all change
  together. Equal values share a colour and have a letter each; a choice that is skipped is
  crossed out. With more than 24 orders the finished branches fold into a count. Click an
  example, a choice or an order to jump. Rules: each call fills one more place, each choice
  is undone, no order is there twice. Any names will do, for values swapped in place or a
  `path` that is appended to and popped — see
  `docs/superpowers/specs/2026-12-08-permutations-visualiser-design.md`.
- **N-Queens** (Recursion) — the board with its queens. The squares they attack are shaded,
  and hovering one says which queen attacks it and how. The square being tried is outlined.
  When it is skipped, a line runs from each queen that attacks it, coloured by kind: column,
  `/` diagonal (`row + col`) or `\` diagonal (`row - col`). Beside the board each set is a
  chip: the value looked up is green if it is free and red if it is taken, and values glow
  as they are added or removed. A helper such as `is_safe` shows the row it compares with.
  A dead end flashes its row with the reason on each square. Below is the tree of tries:
  one level per row, a crossed-out stub per skipped column, red dead ends and green
  solutions. Each solution flies into a small board, which says when it mirrors an earlier
  one. Counters split the skips by kind. Click an example, a node or a solution to jump.
  Rules: every queen placed is safe, each choice is undone, each solution is a copy. Any
  names will do, for a board with sets or a `queens` list (appended or indexed) with a
  helper — see `docs/superpowers/specs/2026-12-09-n-queens-visualiser-design.md`.
- **Z-Algorithm** (Pattern Matching) — the string with its index, and the Z row under it,
  filled in as each value is set (Z[0] is `—`). The Z-box is a solid yellow frame round its
  characters, and the prefix it copies a dashed one further out: where they overlap, both
  lines show. Markers `k` (blue) and, inside the box, its mirror `k'` (purple). Each compare
  is its own step: a link between the two characters, green on a match and red on a
  mismatch, with the match so far tinted. A copy (cases 2a, 2b) is a dashed link from Z[k']
  to Z[k]. The caption names the case with the real numbers, and a row of the four cases
  lights the current one and counts them. Counters set the compares against a naive scan of
  the same string. A string with one `$` (as `z_search` builds it) is drawn as pattern |
  `$` | text, and each Z equal to the pattern length is a match at its text index. Click a
  call or a Z value to jump. Rules: each Z[k] is right, the Z-box reaches furthest right.
  Any names will do, for the four cases written out or the short `min(...)` form, with an
  inclusive or exclusive `r` — see
  `docs/superpowers/specs/2026-12-10-z-algorithm-visualiser-design.md`.
- **Boyer-Moore** (Pattern Matching) — first the tables, one step per entry, with only the
  pattern on the stage. The bad character table copies row k−1 and writes one cell. The
  good suffix table frames the copy of a suffix that ends at p (yellow), marks the
  characters before it that differ (red underline), and notes when a copy further right
  overwrites an entry. The matched prefix table frames the prefix that a suffix equals, or
  copies the value from the right. Each Z-algorithm call is one summary step; the reversed
  one shows reverse, Z, and reverse back. Then the search: the text fixed, and the pattern
  under it at its shift. Characters are compared right to left, one step each, green or
  red, with the good suffix matched so far tinted. At a mismatch a card builds up both
  rules: the bad character (`k − r`, with `r` marked) and the good suffix (a copy, an
  empty suffix, a matched prefix, or a full shift). Then `max` picks the winner, and a
  dashed ghost shows where the pattern lands. After a match the card shows `m − mp[1]`, so
  overlapping matches are kept. The R grid, `gs` and `mp` stay below, with the cells read
  outlined. Text the pattern passed without comparing turns grey, and matches are
  underlined. Counters set the compares against a naive search. Rules: the tables are
  right, every match is real, no shift jumps over a match, and the result equals a naive
  search. Any names will do. Tables built inline are worked out by the pane — see
  `docs/superpowers/specs/2026-12-10-boyer-moore-visualiser-design.md`.
- **BWT** (Pattern Matching) — first the index, once: the suffixes listed in text order,
  then sorted (each row slides to its place), then the suffix array read off. Each row then
  grows into a full rotation, and an arrow takes `new_text[p − 1]` down to its L cell (p = 0
  wraps to `$`). rank counts L, then marks each character's block of rows in F. occ fills
  column by column, carrying each count across and adding the character at L[i]. Then each
  search runs backward over the pattern. The rows sp..ep are tinted, and the pattern found
  so far is framed in each of them. The c's in `L[sp..ep]` turn yellow. On the sp line the
  old range turns dashed and `sp′` appears. On the ep line the range moves, and LF arrows
  run from each yellow L cell to its row in F. A card builds both formulas with the real
  numbers, and the rank and occ cells read are outlined, `sp` exclusive and `ep + 1`
  inclusive. A character not in the text shows a red ghost in rank. An empty range puts
  `sp′` below `ep′` in red. At the end the SA cells give the positions, which are
  underlined in the text. Counters set the lookups against a naive search. Rules: the
  suffix array is sorted, the BWT is column L, rank and occ match it, and each result
  equals a naive search. Any names will do. With no builders, L is read off occ and
  inverted to get the text. The stage zooms (×1 to ×2) to fill the room it has, Focus
  included. rank and occ are ruled grids, and occ's tinted staircase shows where each
  count rises — see `docs/superpowers/specs/2026-12-10-bwt-visualiser-design.md`.
- **Huffman Coding** (Data Compression) — five stages per text, each a tab to jump to:
  count, build, codes, encode, decode. The count walks the text and grows the code table.
  The build shows the two queues, waiting leaves on the left and inner nodes on the right.
  The fronts are outlined, and the caption says why one is taken: the smaller count, the
  only queue left, or a tie. The two taken nodes sink under their new parent, with 0 on
  the left edge and 1 on the right. The sums of the merges run along and end at the number
  of bits the text takes. For the codes, the path from the root lights up with the code so
  far, which drops into the table at a leaf. Encoding puts each letter's code under it.
  Decoding walks the tree bit by bit and writes a letter at each leaf. The table gives
  each letter's count, code and bits, and three bars set Huffman against a fixed length
  and ASCII. The error cases are cells of their own: an empty text, a letter with no code,
  and bits that stop in the middle of a code. Rules: each merge takes the two smallest
  nodes, no code is the start of another, the encoded text is as short as can be, and
  decoding gives the text back. Any names will do, for two queues, a heap or a sorted
  list. Stages the program lacks are left out — see
  `docs/superpowers/specs/2026-12-11-huffman-coding-visualiser-design.md`.
- **Elias Omega** (Data Compression) — the lecture's form, where the first bit of each
  length is flipped to 0. Encoding grows a row per component: N in binary, then each
  length as it is measured, written in binary, flipped and put in front of the codeword.
  The stream of bits stays on top, and each finished codeword joins it as a block.
  Decoding starts from the bare bits. A frame slides over the ones it reads, and each
  component tells how wide the next frame is. A codeword gets its border and number back
  once it is decoded. Lengths are blue and N is green everywhere. A table lists each
  number's components, codeword and bits, and two bars set the total against a fixed
  length. The error cases are cells of their own: 0 has no codeword, bits that are cut
  off, and a character that is not a bit. Rules: a length is the next component's, minus
  1, lengths start with 0 and N with 1, no codeword is the start of another, and decoding
  gives the numbers back. Any names will do, with a loop or recursion. The standard form
  is shown beside the lecture's, not drawn — see
  `docs/superpowers/specs/2026-12-11-elias-omega-visualiser-design.md`.
- **Lempel-Ziv 77** (Data Compression) — the lecture's tuples: step back, copy, add a
  character. While encoding, the search window and the lookahead buffer slide along the
  text, and each offset that is tried is a row under it: the lookahead buffer laid that far
  back, green where it matches, red at the first difference, a star on the longest. A match
  that overlaps itself is seen to cross the line where the encoder is. Decoding grows the
  text one box at a time, with an arc from each character to its copy; an arc is orange when
  the same tuple has only just written that character. A table lists each tuple, its part of
  the text and its bits (Elias omega and Huffman), and three bars set the total against a
  fixed length and ASCII. Two bad tuples are cells of their own: one goes back too far, one
  copies from nowhere. Rules: each match is the longest there is, none leaves the window,
  the tuples spell out the text, and decoding gives the text back. Any names will do, with
  offsets or places in the text — see
  `docs/superpowers/specs/2026-12-11-lz77-visualiser-design.md`.
- **Stack** — capacity-driven figure: the user's `max_capacity` (or `capacity`,
  `limit`, etc.) decides whether **one** dashed "room left" box appears above
  content; full stack draws none, unknown capacity draws one; strip shows
  `size: N / C` or plain `size: N`; multiple `Stack` instances each get their
  own figure with their own capacity.
- **Queue** — linear array queue on the two-pointer kit: queued items solid,
  freed slots at front hatched (served, never reused), room at rear dashed;
  front/rear glide markers; strip shows `size: N / C` and `front`/`rear` values;
  badges for `empty` / `full` / `full — N freed slots wasted`.
- **Circular Queue** — an SVG ring with one segment per slot, index 0 at 12
  o'clock and every slot reusable: queued segments solid, empty ones dashed.
  `front` and `rear` arrows sweep along the arc, a ±1 move adding one slot of
  angle so 3 → 0 keeps turning forward, and a jump such as `clear()` snaps.
  The centre gives `length N / C` with `FULL` / `EMPTY`; captions show the modulo
  (`rear = (3 + 1) % 4 = 0 ↺ wrapped`) and the `front == rear` callout. Stored
  values flash in, served ones fly out, and a read-only strip mirrors the array.
- **Linked List** — each node is a box `[ data | next ● ]` linked by an SVG arrow,
  with `⏚` for `None`. The chain follows `next` from `head`; a new node floats
  above ("not linked yet"), an unlinked one drops below, and detached nodes sit
  before their new successor. `head` / `tail` and locals such as `current`,
  `previous` and `new_node` are gliding tags, so index walks are visible.
  Insert and delete steps glow the changed arrow or draw an amber bypass; index
  labels come from chain position, and the row scrolls to the active node.
- **Hash Table (Linear Probing)** — one slot row per table with a load gauge
  (½ marker); the hash strip walks the key's characters, then the probe shows
  its home slot, cursor and colour-coded trail (collision / match / empty), with
  a wrap arrow past the last slot; delete shows the gap, the cluster scan and
  each re-placed key; rehash keeps the old table dimmed above the new one;
  a full table gets a "Table is full!" banner.
- **Hash Table (Separate Chaining)** — a column of buckets, each with its chain
  of Linked List boxes and "len n"; the hash strip picks the home bucket, then
  `current` / `previous` tags walk the chain (passed nodes grey, match green,
  `None` amber at the end); a new node floats above and links in at the front;
  delete drops the node below with a bypass arc; load factor can pass 1.
- **Binary Search Tree** — the data tree in in-order layout (left to right =
  sorted); a `current` tag walks the path of recursive frames with the
  comparison in the caption, a dashed ghost slot marks the `None` child reached
  (the new node grows there, red on a miss); returns travel up each edge and
  name the relink; delete shows case 1 / 2 / 3 with the successor key flying
  into place; `height` and `in_order` fill in badges and a result strip; a
  call-stack column and size / height / visited counters sit alongside.
- **AVL Tree** — the BST pane plus an `h` (stored height) and `bf` (balance)
  badge on every node; each ancestor shows its height formula and balance
  check on the way up. An imbalance gets a red ring, its taller side shaded,
  the arithmetic in the caption and a case badge (Left-Left / Right-Right /
  Left-Right / Right-Left, double rotations as step 1 and 2). Rotations play
  line by line with positions frozen: `current` / `new_root` / `middle` tags,
  cut links dashed red, new links green, a ↻ / ↺ arrow and a `None` chip for
  an empty middle; when the parent relinks, the tree glides into its new shape.
- **Red-Black Tree** — red / black nodes with a `bh` (black height) badge and
  a rules strip (1 red or black · 2 root black · 3 no red-red · 4 equal black
  heights) that turns red the moment a rule breaks, marking the red-red pair
  or the side that is one black short. The iterative walk shows `current` /
  `parent`, the comparison and the empty spot; the insert fix-up tags `node` /
  `parent` / `grandparent` / `uncle`, highlights the triangle or line and
  names the case chain (`Case 1 → Case 3`); delete shows the double black on a
  node or empty slot, `sibling` with `near` / `far`, and cases 1–4. Rotations
  play as in AVL, and parent links flash as they are set.
- **B-Tree** — nodes as rows of 2t − 1 key cells (empty cells dashed, `full`
  / `min` tags) with child links leaving from the gaps between keys. An `i`
  marker scans each node; the walk lights the path and the chosen link.
  Splits, merges and borrows freeze the layout while key cells glide between
  nodes (a faded copy marks a key still in its old node). A rules strip
  (sorted keys, t − 1 … 2t − 1 keys, k + 1 children, leaves at one depth) and
  case chains (`Case 3b merge → Case 3a borrow right → Case 1`, `root split →
  leaf split`) explain every delete and insert; the root grows and shrinks.
- **Fibonacci Heap** — every heap as a root row with its trees below, sibling
  rings, degree badges and mark dots, and a `min_node` tag. Consolidate shows
  the `root_by_degree` table (sized by ⌊log_φ n⌋) with slots pointing at their
  roots, the snapshot of roots being walked, each key comparison, swap and
  link, then the scan for the new minimum. extract_min promotes children one by
  one; decrease_key shows heap order breaking, the cut and every cascading cut;
  merge splices the two root rows. A rules strip (heap order, minimum, unmarked
  roots, degrees, the degree bound) and counters with Φ = t + 2m show the
  amortised cost of each operation.
- **Trie** — the tree top-down with a letter per node, word ends as double
  rings labelled with their word, a word cursor and the active node's 26-slot
  `children` strip (`ord("t") − ord("a") = 19 → slot 19`). insert shows each
  letter's node made or reused (shared prefix); search and starts_with walk the
  path and name the test that decided (a missing child drawn as a ghost, or no
  word end); autocomplete lights the prefix's subtree and collects words depth
  first in a → z order; delete unmarks the word and prunes, on the way back up,
  every node no other word needs. Rules (no dead branches, word count, 26
  slots) and counters (letters walked, nodes made / reused / pruned).
- **Binary Heap** — the list drawn twice, linked: as a complete tree and as
  the array row (cells tinted by tree level), so the index arithmetic
  (`parent = (i − 1) // 2`, children `2i + 1`, `2i + 2`) is visible with arcs
  between related cells. Each swap glides in both views; sift_up and
  sift_down caption every comparison; extract_min holds the popped last value
  and sets the root aside before it sinks; change_key names the direction;
  heapify shades leaves and finished subtrees as heaps, bottom-up. Rules
  (heap order, the root, the shape), comparisons / swaps per operation, and an
  "extracted so far" row that shows heap sort.
- **Suffix Tree** (naive build) — the same drawing as the Ukkonen pane: every
  suffix, longest first, walked down from the root one character at a time.
  The text strip marks the suffix, its matched part and the character being
  compared; on the tree `curr` and the path from the root light up, matched
  characters turn green, the one being compared amber, a mismatch red. A
  split shows `mid_node` made, the old child detached and shortened, then
  re-attached beside the new leaf. Edges store copies, so a counter sets the
  characters stored against index pairs, and a work chart shows the characters
  compared per suffix against the n(n+1)/2 bound. Search walks and collects
  the leaves as in the Ukkonen pane; invariants and a legend sit under the tree.
- **Suffix Tree (Ukkonen)** — the tree left to right, each edge labelled with
  its text then its `start..end` indexes (leaf ends read `e`, the one shared
  end), internal nodes named by the string they spell. The whole final tree is
  fitted once per run (− / Fit / + to zoom), beside a side column with the
  state, the grid (with its colour key) and counters; the invariants and the
  legend sit under it. A text strip marks the
  phase character `i`, the suffix `j`, the remainder and `e`. Each phase
  shows rapid leaf extension (every leaf grows as `e` moves), then the
  explicit extensions: skip-count hopping whole edges by their length, rule 2
  adding a leaf or splitting an edge (the lower part drawn detached for the two
  lines it is loose), rule 3 and the showstopper, suffix links set one
  extension later and followed (or the remainder trimmed at the root), and
  ticks where each implicit suffix ends until `$` turns them into leaves. A
  state card, a phase × suffix grid of rule 1 / rule 2 / rule 3 / skipped,
  counters (explicit vs naive extensions, hops, links) and rules; search walks
  every character and collects the leaves below the match.
- **Bubble Sort** — one bar per value, as in the Container pane; `j` and `j+1`
  markers slide underneath. The compared pair lights up amber (out of order,
  swap) or blue (in order, keep), a swap slides the two bars past each other,
  and the tail turns green once the snapshot proves it sorted. A strip
  counts the pass, comparisons, swaps and the `swapped` flag; captions name
  each comparison, swap, settled value and the early exit.
- **Selection Sort** — the same bars, with three markers: `i` (the slot being
  filled), `j` (the scanner) and `min_idx` (the minimum so far, purple). Each
  comparison lights the scanned bar amber (new minimum) or blue (not smaller);
  a new minimum flashes; the end-of-pass swap slides the minimum into slot `i`
  (a self-swap pulses in place); the proven-sorted prefix turns green. The strip
  counts comparisons against n(n−1)/2 (always reached, whatever the input) and
  swaps against n−1.

- **Insertion Sort** — the key is lifted out of `arr[i]` and hovers (purple)
  over the hole it left; bigger values slide one slot right while the hole and
  the key glide left, until a smaller value or the front stops it and the key
  drops in. The prefix is outlined "sorted so far (not final)" until the end.
  The strip counts comparisons against best n−1 / worst n(n−1)/2 and shifts
  against the input's inversion count (always equal).

- **Quick Sort** — the active call's range stays bright while the rest dims,
  with a dashed `pivot = v` line across it. The pivot (purple) is parked, then
  `i` scans the range: smaller items join a teal zone behind `boundary`, the
  rest an orange zone; swaps slide, and swaps that change nothing (`i ==
  boundary`, a pivot already in place) pulse with a caption saying why. The
  pivot then drops between the zones and turns green: its final position. A
  range tree under the bars grows one row per recursion depth, down to the
  empty and one-item base cases. The strip shows the current call, depth,
  comparisons, swaps (+ no-ops) and items final; the verdict compares the
  comparisons with n·log₂n and the worst case n(n−1)/2.
- **Merge Sort** — the `temp` buffer is a row of boxes under the bars, each
  under the slot it will fill. During a merge the left half is teal and the
  right half orange; the two front items are compared, and the smaller flies
  down into `temp` while its bar fades as "taken" (`arr` is unchanged until
  the copy back). Once a half is used up the rest is copied for free, with a
  caption for each "used up?" check. The merged run then flies back up into
  `arr` and is outlined "sorted run (not final)". Duplicate values carry
  `ᵃ`/`ᵇ` tags that travel with them, so a tie shows the left item going
  first (stable). The whole split plan is drawn faintly as a tree from the
  start; calls light up as they run and finished ones show their run. The
  strip counts comparisons, free takes, writes to temp and copies back; the
  verdict sets n·log₂n for any input against quick sort's worst case and the
  n extra slots it costs.
- **Heap Sort** — the list is drawn twice: as bars, and as a binary tree
  under them (node `i` has children `2i+1` and `2i+2`, same colours). Phase 1
  builds a max-heap from the bottom up: heap-ordered subtrees turn teal while
  each parent sinks. A sink shows the value being sunk (amber), its children
  being compared (blue) and the largest so far (gold outline), with a caption
  for the child formula, every check (a child outside the heap, a tie) and
  why the sink stops; its path down the tree stays highlighted and the values
  glide along the edges as they swap. Phase 2 swaps the root to the end: a
  divider splits the heap from the sorted tail, which is final at once and
  cut off from the tree. The strip shows the phase, `heap_size`, sink depth,
  comparisons, sink swaps and root swaps; duplicates carry `ᵃ`/`ᵇ` tags, and
  the verdict sets n·log₂n for any input against quick sort's worst case,
  notes it sorts in place, the O(n) cost of building the heap, and that it
  is not stable.
- **Counting Sort** — no item is ever compared with another. Under the bars
  sit the `output` row (one box per slot, `·` until written) and the
  `counts` row, each counter labelled with the value it counts and its
  index (zero counters dashed). Phase 1 reads each item (amber) and flies it
  to its counter, with the `num - min_val` shift spelled out. Phase 2 turns
  counts into running totals ("8 items are ≤ 3, so the 3s end just before
  slot 8"). Phase 3 brackets each value's output slots (`3 ×3: 5–7`,
  `2: none`), marks the next free slot, and places items from the back: each
  flies into its slot and the counter drops. Phase 4 copies the output back.
  `ᵃ`/`ᵇ`/`ᶜ` tags show equal items keep their order (stable). The strip
  shows the phase, n, k, 0 comparisons and the progress of each phase; the
  verdict explains O(n + k), and the cost in counters for a wide range.
  Placing from the front is flagged unstable; negative values without a
  shift are warned about.
- **Radix Sort** — one stable counting sort per digit, ones first. Each
  pass shows its digit underlined in every bar, then counts (items fly to
  `count[digit]`), running totals, placing from the back into the `output`
  row (brackets such as `d=5 ×3: 6–8` mark each digit's slots) and the copy
  back. Under it, the pass ladder stacks the list after every pass (`input`,
  `by ones`, `by tens`, …) with numbers zero-padded, the digits sorted so far
  in teal and the current digit in amber; a curve joins each item to its
  next place, and hovering a number lights its whole path. Ties are
  explained as they land ("41 was before 45ᵃ after pass 1, and it stays that
  way") and their paths turn purple. Each `while` check shows why another
  pass runs or the loop stops. The strip shows the pass, its step and what
  the list is sorted by; the verdict explains O(d·(n + b)) and why 10
  counters beat counting sort's one per value. Placing from the front and
  negative numbers are flagged; the split `counting_sort(arr, exp)` version
  works too.
- **Tim Sort** — a simplified Tim sort: insertion sort on runs of
  `MIN_RUN = 4`, then bottom-up merges that double the run size. Step 1
  lifts each key, shifts bigger items and drops the key into the hole, and
  each run ends with a summary ("already sorted: no shifts", "reversed: the
  worst case"). Step 2 compares the two run fronts, flies the smaller into
  the `temp` row (ties take the left item: stable), copies the rest free
  once a run is used up, then flies temp back. The `arr[mid] <= arr[mid + 1]`
  check skips pairs already in order and says what that saves; lone runs
  wait for a bigger merge. A plan tree shows every run and merge from the
  start and lights them in order (`2 shifts`, `7 cmp`, `in order ✓`,
  `lone`). The verdict compares the work with insertion sort alone and
  merge sort alone on the same list, confirms stability and lists what real
  Tim sort adds (natural runs, minrun 32–64, galloping). `<` in the merge
  and `>=` in the insertion sort are flagged unstable; the list-returning
  `merge(left, right)` version with a slice write-back works too.

  All nine are drawn by one generic sorting pane; adding a sort is a facts module
  plus a registry line — see `docs/superpowers/specs/2026-12-02-sorting-framework-design.md`.
- **Coins Change** (Dynamic Programming) — the bottom-up table as one row of
  cells, `0..target`, with the coin that gave each answer under it (`+5`);
  ∞ cells are hatched and cells not filled yet are faint. For the amount being
  filled, a tray shows each coin's outcome (`too big`, `no help: ∞`, `worse`,
  `tie: keeps first`, `improves → 1`), an arc runs from `v − c` to `v` with the
  candidate floating over the cell, and the recurrence fills in term by term
  (`min_coins[10] = 1 + min(min_coins[8]=2, min_coins[5]=1, min_coins[4]=2) = 2`).
  The walk back draws its path and collects the coins (`5 + 5 = 10 ✓`); at the
  end a greedy row marks every amount where "biggest coin first" is wrong.
  Hovering a cell shows its recurrence and how its answer is built, back to 0.
  Each call gets its own verdict (the template's second call explains its −1).
  Also drawn: the `min()` one-liner (coins derived from the table), the
  coin-outer order (a ladder of the table after each coin) and `amount + 1`
  as infinity; a missing `c <= v` check (Python's negative index wraps, drawn
  in red), a missing base case, a 0-filled table and a loop that stops short
  are flagged. Drawn by a generic DP pane (`dpPane.js`, contract in
  `dpFacts.js`) — see `docs/superpowers/specs/2026-12-03-coin-change-visualiser-design.md`.
- **Unbounded Knapsack** (Dynamic Programming) — the same pane for the most
  value in a bag: one cell per capacity, the item that gave each answer under
  it (`#0`, one colour per item), cells where nothing fits dimmed. For the
  capacity being filled, item cards (`#0 w2 v3 · 1.5/unit`) get `too heavy`,
  `improves → 7`, `tie: keeps first`, `worse` and `· 1 empty` badges; an arc in
  the item's colour runs from `c − w` with the sum floating over the cell
  (`4 + 3 = 7`); the recurrence fills in term by term. The walk back lists the
  items and checks weight and value (`weight 2+2+3 = 7 / 7 · value 3+3+4 = 10 ✓`),
  or shows the space left empty. At the end, a greedy row (best value per unit
  first) marks where greedy loses, and the verdict gives the 0/1 answer for
  contrast. Also drawn: the `max()` one-liner, the item-outer order (a ladder
  of the table after each item), `zip(weights, values)` / `(w, v)` pairs and
  the "fill exactly" −∞ start. Flagged: a missing `weights[i] <= c` check, a
  capacity loop counting down, the 0/1 loop by mistake and a loop that stops
  short — see `docs/superpowers/specs/2026-12-03-unbounded-knapsack-visualiser-design.md`.
- **0/1 Knapsack** (Dynamic Programming) — the DP pane's grid mode: the 2D
  table fills row by row, one row per item (`#1 w3 v4` row labels in the
  item's colour), one column per capacity. For each cell, a vertical `skip`
  arrow from the cell above and a diagonal `#1 +4` arrow from the row above,
  `w` columns left, show the two choices; skip / take cards say which wins
  (`take wins`, `skip wins`, `tie: item left out`, `too heavy`). Each step
  names the line that just ran (`L27 if take > skip:`). When a row ends, the
  cells the item raised are outlined. The walk back compares each cell with the
  one above, moves straight up (left out) or diagonally (taken), and checks the
  items' weight and value (`weight 3+4 = 7 / 7 · value 4+5 = 9 ✓`). Hover any
  cell for its recurrence and its own walk back. At the end, a greedy row (each
  item once) marks where greedy loses, and the verdict gives the unbounded
  answer for contrast. Also drawn: the `max()` one-liner, capacity-outer order
  and the 1D array counting down. Flagged: reading its own row, a 1D loop
  counting up, a missing `w > c` check or `else` copy, and a loop that stops
  short — see `docs/superpowers/specs/2026-12-03-0-1-knapsack-visualiser-design.md`.
- **Maze Paths** (Dynamic Programming) — the DP pane's grid drawn as a maze:
  walls as bricks, the start `S` bottom-left and the finish `F` top-right, each
  open cell counting the routes that reach it moving only up or right. For the
  cell being filled, an `↑ 2` arrow from below and a `→ 1` arrow from the left
  show what each neighbour adds (faded when a wall or an unreachable cell gives
  0), cards say `adds 2`, `wall: 0`, `unreachable: 0` or `off the grid: 0`, and
  the recurrence fills in (`paths[3][1] = paths[4][1] + paths[3][0] = 2 + 1 = 3`).
  Open cells no route reaches are hatched; each row's end outlines the new
  ones. Hover a cell to shade every cell on a route to it. At the end, the cells
  on some route to the finish are shaded and a stepper draws each route
  (`route 3 of 15: ↑→↑↑→↑→→→↑→`). The verdict checks the count by listing every
  route and compares it with C(11, 5) = 462 for no walls. Also drawn: the
  one-liner, columns outer and the classic top-left start moving down or right.
  Flagged: rows filled the wrong way, a missing `c - 1 >= 0` (or `r - 1 >= 0`)
  guard, a missing wall check, the base case before the wall check and a
  missing base case — see `docs/superpowers/specs/2026-12-03-maze-paths-visualiser-design.md`.
- **Two Pointers** — generic two-pointer animation (e.g. two-sum, remove
  duplicates); cell windowing keeps both pointers in view on narrow screens;
  reverse array and palindrome sub-modes.
- **Container With Most Water** — proportional bars with water level; three
  bar-width presets per viewport class (phone/tablet/laptop/monitor).
- **BFS** (Graphs) — the graph drawn in columns by distance from the first
  BFS start (vertices never move between runs; ones never reached sit apart),
  arrows for directed edges, opposite pairs curved, self-loops as loops.
  Vertices are not seen / in the queue (amber) / served (teal) / being served
  (white ring); the start has a dashed ring and every vertex a `d=` badge.
  Discovery edges turn green and stay (the BFS tree), the edge being checked
  is amber, a skipped one dashed, and the caption says why: already in the
  queue, already served, or a self-loop. The queue strip shows each vertex
  with its distance, served slots greyed left of `front`; the vertex table
  lists each adjacency list (the edge being checked lit) with `visited`,
  `distance` and `previous`, changes highlighted. `reset()` visibly clears a
  new run, `path_to` walks back along `previous` and flips at `reverse()`, a
  missing start shows a red banner. Rules (each vertex queued once, queue
  distances never drop and differ by ≤ 1, `distance = previous.distance + 1`)
  turn red on the classic bug of marking visited when served; counters end
  in an O(V + E) summary. Click a vertex to jump to where it was discovered
  (again: served), an edge to where it was checked; − / Fit / + zoom — see
  `docs/superpowers/specs/2026-12-04-bfs-visualiser-design.md`.
- **DFS** (Graphs) — the same graph drawing, in columns by DFS-tree depth
  from the first run. Recursive DFS: each `dfs_visit` frame is a box in the
  call-stack strip (with its edge progress), vertices are not visited / on
  the call stack (amber) / finished (teal) / being visited (white ring),
  and every vertex gets a `d/f` badge as the clock ticks, while a timeline
  grows like brackets: `(A (B (C (D D) C) B) (E (F F) E) A)`. The pane
  classifies each edge when it is checked and the colour stays: tree
  green, back red (a cycle, named in the caption), forward blue, cross grey
  dotted; `edge.kind` in the code is checked against it. Every finish says
  where DFS goes back to and the next edge there; a dead end says so.
  `dfs_all()` builds a forest (each root ringed), `path_to` compares the
  DFS path with the shortest one (drawn faint: DFS does not find shortest
  paths). Rules: each vertex entered once, times nest, `kind` agrees. The
  classic bug — `visited` set on the way out — turns rule 1 red and the
  runaway recursion is stopped by the tracer with a banner naming the
  cause — see `docs/superpowers/specs/2026-12-04-dfs-visualiser-design.md`.
- **Dijkstra** (Graphs) — the same graph drawing, in columns by final
  distance from the first source (labelled `dist 0 | 1 | 3 …`), so the served
  colour sweeps left to right. Vertices are not discovered / in the queue
  (amber, dashed `d=` badge: can still drop) / served (teal, solid badge:
  final) / being served; an improved badge reads `20→7` for that step. The
  priority queue is found by shape (a list of `[key, vertex]` pairs) and drawn
  twice — its array row (slot numbers under the cells, the popped item beside
  it) and a small binary tree — with every append, rise, serve's swap to the
  end, pop, sink and update its own step, the moved cells lit in both. Each
  relax gets its arithmetic and outcome: discover, improve (the old
  `previous` edge turns grey as the green shortest-path tree re-routes), tie,
  not shorter, already served, self-loop. `path_to` adds up the cheapest path
  and draws the fewest-edges route faint beside it (fewest edges is not
  cheapest). Rules: served distances never go down, a served distance never
  changes, `distance = previous.distance + weight`, heap order between
  operations. A refused negative weight and a missing source get banners — see
  `docs/superpowers/specs/2026-12-04-dijkstra-visualiser-design.md`.
- **Kahn's Algorithm** (Graphs) — topological sort on the same graph drawing,
  in columns by level (the longest chain of vertices that must come before),
  so every arrow points right until an edge closes a cycle. Each vertex
  carries what it still waits for (`2→1` on the step it drops), then `#3`, its
  place in the order; a removed edge fades to dots, so the solid arrows are the
  graph that is left. The order is drawn as a line of vertices with the edges
  as arcs: forward above it, and during `is_valid` a backward one red below it.
  When the queue runs dry early the pane finds the cycle itself and separates
  the vertices on it (solid red) from those only stuck behind it (dashed).
  Counters include the choices — serves where more than one vertex was ready,
  so other orders are valid too. Rules: queued at most once, `remaining` =
  edges left, placed after all before it. Never restoring the in-degrees, or
  queueing a vertex when it is first reached, turns them red — see
  `docs/superpowers/specs/2026-12-07-kahn-visualiser-design.md`.
- **Prim's Algorithm** (Graphs) — minimum spanning tree on an undirected graph
  (one plain line per edge). The tree grows in a teal glow with green edges;
  every edge leaving it is amber (the best one to a vertex solid, the others
  dashed), and an edge that would close a cycle fades to dots. A vertex next to
  the tree carries its lightest edge's weight (`7→5` on the step it drops). The
  priority queue is Dijkstra's, each item naming its edge; the edges added are
  listed with their running total. Captions say why the edge taken is the
  lightest and where Dijkstra would choose differently; at the end the pane
  checks the total with Kruskal's method and says whether the tree spans the
  graph and is the only one. `path_to` shows that the way inside the tree is
  not always the cheapest. Rules: lightest edge out, tree edges stay,
  `distance` = best edge, heap order. Adding `u.distance`, as Dijkstra does,
  turns them red — see `docs/superpowers/specs/2026-12-07-prim-visualiser-design.md`.
- **Kruskal's Algorithm** (Graphs) — minimum spanning tree from a sorted edge
  list, on the Prim graph. All edges stand in a strip from lightest to heaviest,
  marked ✓ or ✗ as Kruskal walks along them. Every tree of the forest glows in
  its own colour, and two become one when an edge joins them; when an edge is
  skipped, the cycle it would close turns red. The union-find is drawn at the
  side as small trees of parent links: `find` lights the climb to the root, path
  compression moves the link, `union` puts one root under the other by rank. At
  the end the pane checks the total with Prim's method and says whether it is
  one tree or a forest, and the only one. Rules: lightest edge first, taken =
  joins two trees, same root = connected. Forgetting the sort or the cycle
  check, or calling `union` on vertices instead of roots, turns them red — see
  `docs/superpowers/specs/2026-12-07-kruskal-visualiser-design.md`.
- **Floyd-Warshall** (Graphs) — the cheapest path between every two vertices,
  negative weights included. The `dist` and `next_hop` tables stand beside the
  graph. Each round allows one more vertex `k` as a stop, and every check asks
  whether the detour u → k → v is cheaper: its two halves are blue and purple in
  the graph, the table and the sum, and the caption names the outcome (first
  path, cheaper, tie, longer, a half missing, a round trip). `path()` walks down
  a column of `next_hop`. A negative cycle turns red as soon as it shows on the
  diagonal. Click a round or a vertex for its round, a cell for its next change.
  Rules: one `k` at a time, `dist` = cheapest so far, `next_hop` leads there. `k`
  as the inner loop, a wrong start table or a forgotten `next_hop` turns them red
  — see `docs/superpowers/specs/2026-12-07-floyd-warshall-visualiser-design.md`.
- **Bellman-Ford** (Graphs) — the cheapest path from one vertex to all others,
  negative weights included. Every round checks every edge, in the order of the
  code's list: a strip marks each edge ✓ (it helped), ✗ (no help) or – (its start
  is not reached). The columns of the graph are the number of edges on the
  cheapest path, so column k is sure to be right after round k; a table keeps the
  costs after every round. Captions give the sum and the outcome of each check,
  say when an improvement comes too late for this round, and where Dijkstra would
  go wrong; the second run, with the edges reversed, needs 2 rounds instead of 5.
  A negative cycle turns red as soon as `pred` goes round in a circle, rounds
  before the code notices. Click a round, an edge, a vertex or a cell to jump.
  Rules: every edge in every round, round k finds the paths of k edges, `pred`
  leads back to the source. Too few rounds, a misplaced `break`, a forgotten
  `pred` or no check for a negative cycle turns them red — see
  `docs/superpowers/specs/2026-12-07-bellman-ford-visualiser-design.md`.
- **Ford-Fulkerson** (Graphs) — the most that can flow from a source to a sink.
  Every edge is a pipe, as wide as its capacity, with the blue inside as wide as
  its flow. A strip shows the path a search is building and what it can carry up to
  each vertex, the tightest edge underlined; another one has a cell per search. A
  path may go backwards through a pipe (dashed purple) to take flow back, and the
  caption says who gets what from whom instead. A table gives the flow, the capacity,
  the room left and what can be taken back of every edge. Once no path is left, the
  min cut turns red: the full edges around what can still be reached, which is why
  no more gets through. The default code then shows that the order of the edges
  changes the paths but never the maximum, and that only a wider min cut helps.
  Click a search, an edge, a vertex or a step of the path to jump. Rules: no edge
  over its capacity, flow in = flow out, no path left at the end. A forgotten reverse
  edge, a `visited` that is never reset or a missing `min` turns them red — see
  `docs/superpowers/specs/2026-12-08-ford-fulkerson-visualiser-design.md`.

## How it works

- The page loads [Pyodide](https://pyodide.org) — the real CPython interpreter compiled
  to WebAssembly (currently Python 3.14).
- When you click **Visualize**, your code is executed inside Pyodide with a
  `sys.settrace` hook. At every executed line, the tracer records:
  - the line number,
  - the current variables (as JSON-safe snapshots),
  - how much output has been printed so far.
- The browser then plays back those recorded snapshots when you step with
  First / Prev / Next / Last — nothing is re-executed while stepping.
- When the program reaches an `input()`, the run stops on that line and a box opens
  under the Output panel. Submitting it (Enter works too) runs the code again from the
  top with every answer so far, so the program carries on past that line. The reruns
  share one random seed for `random` and `np.random`; an unseeded
  `np.random.default_rng()`, `secrets` and the clock can still differ between them.
  Only `input()` is covered, not reading `sys.stdin` directly.
- Safety limits: runs are capped at 20,000 steps / 10 seconds so infinite loops
  can't hang the browser.

## Project status / roadmap

Implemented (v1 + DSA visualisers):
- stepper UI, arrows, output and variables visualisation for single-file scripts
- recursion: tree, Fibonacci, binary search, Tower of Hanoi, permutations, N-Queens
- sorting: bubble, selection, insertion, quick, merge, heap, counting, radix, tim sort
- two pointers: remove duplicate, two sum, reverse array/string, valid palindrome,
  container with most water
- dynamic programming: coin change, unbounded and 0/1 knapsack, maze paths
- linear: stack, queue, circular queue, linked list
- hashing: linear probing and separate chaining
- trees: binary search tree, AVL tree, red-black tree, B-tree, trie, suffix tree
  (naive and Ukkonen)
- heaps: binary heap, Fibonacci heap
- graphs: BFS, DFS, Dijkstra, Kahn's algorithm, Prim's algorithm, Kruskal's
  algorithm, Floyd-Warshall, Bellman-Ford, Ford-Fulkerson
- pattern matching: Z-Algorithm, Boyer-Moore, Burrows-Wheeler Transform
- data compression: Huffman coding, Elias Omega, Lempel-Ziv 77
- responsive layouts: stacked (phone/tablet) with bottom dock + swipe step,
  split (laptop/monitor) side-by-side; CSS device tokens
- `input()`: a box under the Output panel asks for the value, then the run continues
- class cards in Variables panel with call facts (×N calls, last return, exceptions)

Possible next steps:
- factorial recursion visualiser (the last mode still marked `planned`)
- function call stack visualization (nested frames)
- memory diagram-style object visualisation (Python Tutor style)
- sharing/loading code from URLs
