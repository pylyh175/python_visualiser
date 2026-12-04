# BFS visualiser — design (2026-12-04)

Grilled 2026-12-04, Q1–Q17 (all answered "yes, recommended"). Mode id
`graph.bfs` (Graphs → BFS), today `status: 'planned'`; this design makes it
`ready`. The default code is the `graph.bfs` entry in `src/defaultCode.js`
(Graph ADT over a plain dict of `Vertex` objects, each holding its outgoing
`Edge` objects; directed; three BFS runs, `path_to`, a missing-start error).

## Intent

Show a learner *why* BFS visits vertices in layers and why that gives
shortest paths (fewest edges): the queue's FIFO order, the visited mark set
on enqueue, and `distance` / `previous` filling in level by level. Every
decision the code makes on an edge is named in plain words.

## Goals

- Animate the user's own `bfs()` step by step, in sync with the code lines.
- Make every edge decision visible with its reason: discover, skip because
  already queued, skip because already served, skip a self-loop.
- Show the data structures, not only the picture: the adjacency lists, the
  queue with `front`, and per-vertex `visited` / `distance` / `previous`.
- Catch the classic mistake (marking visited on dequeue → duplicates in the
  queue) through rules that turn red.
- Tie the run to its cost: O(V + E) over what is reachable.

## Non-goals (v1)

- Plain dict-of-lists graphs (`graph = {"A": ["B"]}` with a `visited` set).
  Later version (Q5).
- Weighted shortest paths (that is the planned Dijkstra mode). Weights are
  drawn but ignored by BFS (Q17).
- Editing the graph by dragging vertices.

## Anti-goals

- Vertices that move between runs: the learner compares runs from A, D and
  G on one fixed picture (Q2, Q9).
- A colour per skip reason: one calm "skipped" look, the caption teaches the
  difference (Q4).

## Recognised code (Q5)

Class style only: a graph object whose vertex container is a dict of vertex
objects (`vertices`, `graph`, `adj`, `nodes`), each vertex with an edge list
(`edges`, `neighbours`, `neighbors`, `adj`, `out`) of edge objects with a
target (`v`, `to`, `dest`, `target`) — or of vertex objects directly — and
BFS fields `visited` (`seen`, `discovered`), `distance` (`dist`, `d`,
`level`) and `previous` (`parent`, `prev`, `pred`). A `weight` / `cost` /
`w` on the edge is drawn as a label (Q17). The BFS function is the one that
owns a local list `queue` (or `q`, `frontier`) of vertex objects; a local
index `front` (`head`, `i`) marks the served prefix when present, otherwise
the list is served by `pop(0)` and the served part is what has left it.

## What is animated (Q1, Q10–Q12)

- **Graph building**: each `add_vertex` / `add_edge` makes its vertex or
  arrow appear with a one-line caption. Light: no extra panels yet beyond
  the adjacency-list table growing.
- **`bfs()`**: full detail (below).
- **`reset()`**: each loop pass clears that vertex — colour back to plain,
  table row back to `False / None / None`, the last run's green discovery
  edges fade. Caption on the run's first line: "new BFS from D: forget the
  last run".
- **`path_to`**: walks backwards from the target along `previous`, lighting
  each link as the loop follows it while `path` grows `['F']`,
  `['F', 'D']`, …; at `path.reverse()` the route flips and draws forward as
  one highlighted path. Unreachable target: "G was never discovered, so
  there is no path".
- **Missing start (`bfs("Z")`)**: red banner beside the graph, "Z is not in
  graph.vertices (keys: A–H)", caption names the `ValueError`. The previous
  run's colours stay, since the error comes before `reset()`.

## Layout (Q2, Q7, Q9, Q15)

- Columns by BFS distance from the **first** BFS start of the program run
  (A: column 0; B, C: 1; D, E: 2; F: 3). Vertices never reached from it sit
  in a separate "not reached" area (G, H). Order within a column follows
  discovery order, so tree edges mostly run straight.
- Computed once per program run from the final graph; positions never move
  between runs.
- Later runs (from D, from G) show their own distance as a `d=` badge on
  each vertex; the column labels dim to "columns: distance from A". The
  current run's start vertex is always ringed, even in the "not reached"
  area.
- Arrows always (directed). An opposite pair A→B / B→A is two slightly
  curved arrows, not overlapping lines. A self-loop is a small loop on its
  vertex.
- No BFS call at all: the graph alone, laid out by BFS distance from the
  first vertex added, with a note "call bfs() to see the traversal".
- Fit to the pane with − / Fit / + zoom (as the Ukkonen suffix tree pane);
  past ~40 vertices a text view replaces the drawing (as the recursion tree
  does). The 40 is a starting estimate, to be checked against the real
  layout.

## Pane parts (Q3, Q4, Q13, Q14)

1. **Graph.** Vertex states: unseen (plain) · in queue (amber) · served
   (teal) · current (bold ring). Edges: being checked (thick) · discovery
   edge (solid green, stays — together they are the BFS tree) · skipped
   (flashes dashed grey).
2. **Queue strip.** The `queue` list; each slot shows the vertex and its
   distance under it (`B` / `1`); served slots greyed left of a `front`
   marker; a duplicate entry is outlined red.
3. **Vertex table.** One row per vertex: `edges` (out-neighbours in
   insertion order, the edge being checked highlighted), `visited`,
   `distance`, `previous`; the cell that just changed is highlighted.
4. **Caption.** One sentence per step, e.g. "C → D: D is already in the
   queue (found via B), skip". Skip reasons: already queued / already served
   / self-loop. The first discovery caption says once: "edges are checked in
   the order they were added, so add_edge order decides BFS order between
   ties".
5. **Visit order.** The `order` list growing.

## Rules and counters (Q6, Q8)

Rules strip, each turning red the moment it breaks (with the offending
vertex named):

1. Each vertex enters the queue at most once.
2. Distances along the queue never decrease and differ by at most 1.
3. `distance = previous.distance + 1` for every discovered non-start vertex.

Counters: vertices served, edges checked, queue size (now / peak). At the
end of a run: "served 6 vertices, checked 9 edges → O(V + E)", plus which
vertices were never touched (G, H) — the cost is over what is reachable.
With weights present: "BFS counts edges, not weights — for weighted
shortest paths see Dijkstra" (Q17).

## Interaction (Q16)

Click a vertex: jump to the step it was discovered; click again: to the
step it was served. Click an edge: jump to the step it was checked.

## Approaches considered

- **Facts module + pane over the existing trace (chosen).** A pure
  `bfsFacts.js` reads the runner's per-step locals / object snapshots and
  produces one frame per step; a `bfs.js` pane draws frames. Same split as
  every other visualiser, testable in Node without a browser.
- **Instrumenting the user's code in runner.py** (emit BFS events). Rejected:
  every other visualiser reads the plain trace, and a learner's own variant
  would need its own instrumentation.
- **Generic force-directed layout.** Rejected (Q2): says nothing about BFS
  levels and moves between runs.

## Build (builder's call, following the existing visualisers)

- `src/panels/graphs/bfsFacts.js` (trace → frames, no DOM) and
  `src/panels/graphs/bfs.js` (drawing), one entry in `src/panels/panes.js`,
  `graph.bfs` set to `ready` in `src/config.js`.
- `tests/bfs.sim.mjs`: runs the default code through `runner.py`, replays
  the frames and checks the moments above (each skip reason, the reset, the
  backward path walk, the missing-start banner, rules stay green, counters).
  A variant that marks visited on dequeue must turn rule 1 red.
- README feature entry.

## Ground truth found while building

- **Tracer depth cap.** `runner.py` records object diagrams 4 boxes deep:
  graph → `vertices` dict → `Vertex` → `edges` list → `Edge` is the 5th, so
  every edge list arrived as `["…", "…"]` (confirmed on a real trace). Fix
  in `__viz_mem_node`: a list attribute whose items are edge-like objects
  pointing back at the owner's class (`Edge.v` is a `Vertex`) costs no depth
  — the graph form of the existing same-class rule for linked lists, tries
  and B-trees. All 25 existing sims still pass.
- **Deep sightings.** An object met deep in a step's diagram (a vertex
  reached through another vertex's edge) still arrives with its far links
  cut to "…". The facts module keeps a `world` (oid → latest node) and lets
  a "…" slot keep the value a nearer sighting gave.
- **When a check ends.** A check starts with a new `edge` / `neighbour`
  local of the vertex being served and ends when the trace returns to (or
  above) the line it began on — the `for` / `while` header.

## Known limits

- Plain dict-of-lists graphs are not recognised yet (Q5).
- Past 100 objects in one step the tracer cuts linked structures
  (`MEM_MAX_LINKED`), so very large graphs lose edges; past 40 vertices the
  pane shows the table only anyway.
- An undirected graph written as one edge object shared by both vertices is
  drawn by each vertex's own list, so it appears as two arrows.

## Left to the builder

Exact colours (from the theme tokens), animation timings, caption wording
beyond the examples, how the text view looks, and the zoom threshold.
