# DFS visualiser — design (2026-12-04)

Grilled 2026-12-04 in two rounds, Q1–Q19, all answered "yes, recommended".
Mode id `graph.dfs` (Graphs → DFS), made `ready` by this design. The
default code is the `graph.dfs` entry in `src/defaultCode.js`: the BFS
Graph / Vertex / Edge, a recursive `dfs_visit` that stores `discovered` /
`finished` times on vertices and `kind` on edges, `dfs("A")`, `path_to`,
`dfs("E")`, `dfs_all()` and a missing start. Same approach as the BFS pane
(`2026-12-04-bfs-visualiser-design.md`); only the differences are argued
here.

## Intent

Show a learner why DFS goes deep before it goes wide — the call stack is
its stack — and what DFS finds that BFS does not: the four edge kinds, the
cycles that back edges reveal, and discovered / finished times that nest
like brackets. Show also what DFS does *not* give: shortest paths.

## Goals

- Animate the user's own recursive DFS step by step, in sync with the code.
- Name every edge decision and its reason: tree (go deeper), back (still
  on the call stack: a cycle), forward (finished, below), cross (finished,
  another branch).
- Make backtracking visible: every finish says where DFS goes back to and
  what that vertex does next.
- Catch the classic bug — `visited` set on the way out — before the
  runaway recursion buries it.

## Non-goals (v1)

- Iterative DFS with an explicit `stack` list (later version, Q7).
- Plain dict-of-lists graphs (as BFS).
- Topological sort / strongly connected components on top of the times.

## Anti-goals

- Vertices that move between runs (Q2, Q16).
- Edge colours that vanish once decided: the kinds are the lesson (Q5).

## What is animated (Q1, Q15, Q17)

Building, `reset()` (each vertex back to plain, its edges' kinds fading as
`edge.kind = None` runs), `dfs("A")` in full, the `path_to` walk, `dfs("E")`
from another start, `dfs_all()`, the missing-start `ValueError` banner.
Every enter, check and finish has its own caption; a dead end says so.

## Layout (Q2, Q16)

Columns by **DFS-tree depth** from the first run, rows by discovery: the
first child stays on its parent's row, each later child takes the next free
row (A–B–C–D on row 0, E–F below). Fixed for the whole program run; never
reached vertices apart. Tree edges then step right, back edges curve left,
forward edges jump columns, cross edges go across. Later runs dim the column
labels ("columns: depth in the DFS tree from A"). No DFS call: laid out from
the first vertex added, "Call dfs() to see the traversal".

## Pane parts (Q3–Q6, Q13)

1. **Graph.** Vertices: not visited · on the call stack (amber) · finished
   (teal) · being visited (bold ring); a start ring on every tree root; a
   `d/f` badge. Edges keep their kind: tree green, back red, forward blue,
   cross grey dotted; the edge being checked amber.
2. **Call-stack strip.** One frame per `dfs_visit` call, bottom → top, each
   with its edge progress (`edge 1/2`); folded past 12 frames (Q18).
3. **Visit order** (per tree in a forest) and the **timeline**
   `(A (B (C (D D) C) B) (E (F F) E) A)`.
4. **Vertex table.** `edges` (each target coloured by its kind, the one
   being checked lit), `visited`, `discovered`, `finished`, `previous`;
   changed cells highlighted.
5. **Caption**, e.g. "C → A: A is still on the call stack (an ancestor of
   C) → back edge: a cycle A → B → C → A."

## Classification (Q8)

The pane classifies each edge itself when the check starts, from its own
view of the call stack: target never entered → tree; on the stack → back;
else finished — entered after the current vertex → forward, before →
cross. `edge.kind`, when the code sets it, is compared with that (rule 3).

## Rules, counters (Q9, Q10)

1. Each vertex is entered at most once.
2. Times nest: two intervals are nested or apart, never partly overlapping.
3. `edge.kind` matches the call stack (only when the code sets a kind).

Counters: entered, edges checked, stack now / deepest, the four kind counts.
End summary: "Entered 6 vertices, checked 9 edges → O(V + E). 5 tree ·
2 back · 1 forward · 1 cross. Back edges mean a cycle: C → A, D → D. Never
reached from A: G, H." (plus "DFS ignores weights" with weights, Q19).

## Forest, path, interaction (Q11–Q13)

`dfs_all()`: "G was not reached yet → start tree 2 of the forest at G",
every root ringed, trees listed apart. `path_to("D")`: the walk back, then
"DFS path to D: A → B → C → D (3 edges)… The shortest has 2 edges (A → B →
D): DFS does not find shortest paths — that is BFS", the shorter route
drawn faint. Clicks: a vertex → discovered, again → finished; an edge →
where it was classified. Zoom and the table-only view past 40 vertices as
BFS.

## Runaway recursion (Q18)

The bug variant (visited set after the loop) re-enters A from C → A and
never ends. Every trace step repeats each live frame's args, so the trace
grew past 268 MB before Python's RecursionError. `runner.py` now stops a
run once those repeated args pass `ARGS_BUDGET` (24 MB; the largest default
program uses about 6 MB): the trace ends `stopped` at ~58 frames in about
3 s in the browser. The pane shows rule 1 red, duplicates outlined red, the
folded stack, and a banner: "The trace stopped at 56 nested calls: A was
entered again before it was marked visited, so the recursion never ends
(Python would raise RecursionError…)".

## Approaches considered

- **Facts module + pane over the plain trace, drawing shared with BFS
  (chosen, Q14).** `graphs/graphModel.js` (graph found by shape, building
  and path-walk helpers) and `kits/graphDraw.js` (the SVG, zoom, clicks)
  serve both panes; `dfsFacts.js` / `dfs.js` hold only what is DFS.
- **Copy `bfs.js` into `dfs.js`.** Rejected: two copies of the drawing
  drifting apart.
- **Trust `edge.kind` from the code.** Rejected (Q8): a learner without
  it gets no colours, one with a wrong `kind` gets wrong ones.

## Ground truth found while building

- A new frame's mem roots still show the caller's `edge` / `neighbour`, so
  "an edge is bound" does not mean the loop has started. The loop's first
  line is learned from the first real check of the visit function; a dead
  end finishes once the trace is past it.
- After a child returns, this code resumes on the `for` header, never on
  the call line again, so "back in B from C" is folded into the next
  caption: "back in B from C (C finished at 6): 1 of 2 edges checked —
  next B → D."
- BFS captions are byte-identical before and after the shared refactor
  (`node tests/bfs.sim.mjs --dump` against HEAD).

## Left to the builder

Exact colours, caption wording beyond the examples, the fold threshold.
