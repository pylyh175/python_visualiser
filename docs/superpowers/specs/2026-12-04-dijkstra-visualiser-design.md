# Dijkstra visualiser — design (2026-12-04)

Grilled 2026-12-04 in one round, Q1–Q14, all answered "yes, recommended".
Mode id `graph.dijkstra` (Graphs → Dijkstra), made `ready` by this design.
The default code is the `graph.dijkstra` entry in `src/defaultCode.js`: the
BFS / DFS Graph, Vertex and Edge with a weight `w`, a min-heap
`PriorityQueue` with `append(data, key)`, `serve()` and decrease-key
`update(data, key)` (an `index` dict keeps each item's slot), `dijkstra("A")`,
two `path_to` walks and one to an unreached vertex, `dijkstra("G")`, a
refused negative weight and a missing source. Same approach as the BFS and
DFS panes (`2026-12-04-bfs-visualiser-design.md`,
`2026-12-04-dfs-visualiser-design.md`); only the differences are argued here.

## Intent

Show a learner the two ideas that make Dijkstra work: the priority queue
always hands out the smallest tentative distance, and once a vertex is
served its distance is final (weights ≥ 0). Show the relax arithmetic on
every edge, how the shortest-path tree re-routes when a distance improves,
and how the binary heap keeps its order with rises and sinks. Show also why
BFS is not enough with weights: fewest edges is not cheapest.

## Goals

- Animate the user's own Dijkstra step by step, in sync with the code,
  including the heap's own methods.
- Name every relax outcome and its reason with the numbers: discover,
  improve, tie, not shorter, already served, self-loop.
- Make "tentative vs final" visible on every vertex.
- Catch the classic bugs — a queue that is not a priority queue, a
  decrease-key that forgets to rise — with rules that turn red.

## Non-goals (v1)

- The lazy style (push a vertex again, skip stale copies when served),
  `heapq`, plain dict-of-lists graphs (Q6).
- Negative weights / Bellman-Ford; A*.

## Anti-goals

- Vertices that move between runs (Q2, Q10).
- A heap drawn only as a list: the parent / child order is the lesson (Q4).

## What is animated (Q1, Q10, Q11)

Building, `reset()` (the last run's colours fade as it clears them),
`dijkstra("A")` in full, both `path_to` walks and the `None` one,
`dijkstra("G")` from another source (column labels dim: "columns: final
distance from A"), the refused `add_edge(B, H, −2)` and the missing `Z`,
each with a red banner. Captions throughout; the loop start gets its own
("the queue holds A (0). While it is not empty: serve the smallest key…").

## Layout (Q2)

Columns by **final distance** from the first source, labelled with the
value: `dist 0 | 1 | 3 | 4 | 5 | 6` holding A, C, B, D, E, F. Equal
distances share a column, one row each. Rows by the shortest-path tree, as
DFS: the first child (in serve order) keeps its parent's row, later children
take the next free row (A–C–B–D on row 0, E–F below). Computed by the pane's
own Dijkstra on the final graph; fixed for the program run; never reached
vertices apart.

Follow-up (same day, after a screenshot showed the arrows too dense): rows
are then rearranged — columns never move — by `untangleRows` in
`graphModel.js`, a local search that moves vertices between rows (swapping
within a column) so straight arrows miss other vertices, cross little, and
no two arrows at a vertex lie almost on top of each other; tree edges weigh
more so the shortest-path tree reads straight. The sample graph becomes a
zig-zag over three rows (B on top; A, E in the middle; C, D, F below). The
Dijkstra pane also sets `routeAround` in the shared kit: an arrow is
straight unless a vertex is in its way (or the opposite arrow exists), and
then bends away from that vertex. BFS and DFS keep their agreed layouts.

Weight labels that would sit on another label slide along
their own edge (shared kit, so BFS / DFS with weights get it too).

## Pane parts (Q3, Q4, Q12)

1. **Graph.** Vertices: not discovered · in the queue (amber, dashed `d=`
   badge: can still drop) · served (teal, solid badge: final) · being served
   (white ring); the source ringed. On an improve, the badge reads `20→7`.
   Edges: the shortest-path tree (each vertex's `previous` edge) green, the
   edge being relaxed amber, a not-taken relax grey dashed, the old way to an
   improved vertex grey dashed ("dropped").
2. **Priority queue.** The array row (vertex, key, slot number under each
   cell; the popped item beside it as "served") and a small binary tree of
   the same items (not drawn past 31 items). Each append, rise swap, serve's
   swap-to-end, pop, sink swap and key change is its own step, the moved
   cells lit in both views. The `index` dict is hover text on the "queue"
   label only.
3. **Served order** with final distances: `[A₀, C₁, B₃, D₄, E₅, F₆]`.
4. **Vertex table.** `edges` (targets with weights; tree edges green, the
   one being relaxed lit), `discovered`, `visited`, `distance` (`20 → 7`
   on the step it drops), `previous`; changed cells highlighted.

## Relax outcomes (Q5)

Decided by the pane when the relax starts, from its own view of the queue
(the code's fields are not trusted for it): target is the vertex being
served → self-loop; already served → final, skip; not in the queue →
discover; else `du + w` against its key: `<` improve, `=` tie, `>` not
shorter. Captions carry the sum, e.g. "C → B (weight 2): 1 + 2 = 3 < 4 →
improve B: distance 3, previous = C, update its key in the queue. The old
way to B (A → B) is dropped."

## Rules, counters (Q7, Q8)

1. Served distances never go down (Dijkstra serves in increasing order).
2. A served distance never changes again (the code's `distance`).
3. `distance = previous.distance + weight(previous → v)` — checked only at
   quiet moments: between setting `distance` and `previous` it is briefly off.
4. Heap order: every parent key ≤ its children's — checked only between
   queue operations, never mid-swap.

Counters: served, edges checked, improved, heap swaps, queue now / peak.
End: "Served 6 vertices, checked 14 edges, 5 improvements. Each serve and
each update is O(log V) heap work → O((V + E) log V). Never reached from A:
G, H."

Bug variants in `tests/dijkstra.sim.mjs`: a first-in-first-out queue (no
rise, `pop(0)`) turns rules 1 and 4 red and leaves B at 4 instead of 3; an
`update` without `rise` turns rule 4 red. Rule 2 cannot break while the code
keeps `elif not v.visited`; the third variant drops that guard on top of the
FIFO queue and turns it red ("B went 4 → 3 after it was served").

## Path, interaction (Q9, Q13)

`path_to("F")`: the walk back along `previous`, the reverse, then "cheapest
path to F: A → C → E → F, cost 1 + 4 + 1 = 6 (3 edges). The route A → F has
fewer edges (1) but costs 20 — fewest edges is not cheapest, which is why
BFS is not enough with weights." — the cheapest route white, the fewest-edges
route faint. Clicks: a vertex → where it was discovered, again → where it was
served; an edge → where it was first relaxed. Zoom and the table-only view
past 40 vertices as BFS.

## Approaches considered

- **Facts module + pane over the plain trace, the drawing shared (chosen,
  Q14).** `graphs/graphModel.js` finds the graph, `kits/graphDraw.js`
  draws it; `dijkstraFacts.js` / `dijkstra.js` hold only what is Dijkstra.
  The heap row and mini tree are drawn in the Dijkstra pane.
- **Reuse the Binary Heap pane for the queue.** Rejected: it is built
  around its own heap class and owns the whole pane body.
- **Trust the code's fields for relax outcomes.** Rejected: the pane's own
  view of the queue gives outcomes even when the code is wrong, so the rules
  can catch it.

## Ground truth found while building

- Frame args, locals and return values reach the trace as repr strings, not
  refs: the served vertex is read from the heap itself (the item that left
  the array), never from `serve()`'s return value.
- Method frames carry their receiver's `oid`: the queue's methods are the
  frames on the queue object, Graph methods (a refused `add_edge`) the
  frames on the graph.
- An exception is reported on the step after its frame has gone, at module
  level: the error banners are keyed on that step.
- `swap` writes both slots in one line, so a swap is one diff of two slots.
  Each queue method call is classified by what it did (append / pop / key
  change) in a first pass, so its first step can already say what it is for.
- After serving a dead end the queue may already be empty; "done" waits
  until the loop is back at its `while` check, so the dead-end caption shows.
- The step right after `array.append` shows the array one item ahead of
  `index`; the pane reads only the array.

## Left to the builder

Exact colours, caption wording beyond the examples, the mini-tree size cap.
