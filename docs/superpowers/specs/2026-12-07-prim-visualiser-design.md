# Prim visualiser — design (2026-12-07)

Grilled 2026-12-07 in one round, Q1–Q13, all answered "yes, recommended".
Mode id `graph.prim` (Graphs → Prim's Algorithm), made `ready` by this design.
The default code is the `graph.prim` entry in `src/defaultCode.js`: the
Dijkstra Graph, Vertex, Edge and PriorityQueue on an undirected graph, `prim()`
three times (A, H, the missing Z), two `path_to` walks and a bridge added in
between. Only what differs from the Dijkstra pane
(`2026-12-04-dijkstra-visualiser-design.md`) is argued here.

## Intent

Show that Prim does one thing: *of all edges leaving the tree, take the
lightest*. And that this makes the whole tree light, not each path in it.

## Non-goals (v1)

- `heapq` and numbered nodes, or pushing a vertex twice instead of updating
  its key (Q13): as in Dijkstra, better done once for both.
- Kruskal as a mode of its own.

## Pane parts (Q2–Q7)

1. **Graph.** Undirected: both ends list an edge, so the two halves are paired
   and drawn as one line without an arrowhead. Columns by fewest edges from
   the first source, fixed, unlabelled (Prim does not grow in that order).
   The tree has a teal glow; its edges are green. Leaving it, amber: the best
   edge to a vertex solid, the others (heavier, or not checked yet) dashed.
   An edge with both ends in the tree fades to dots: it would close a cycle.
   Badge: `w=7`, the weight of the vertex's lightest edge to the tree; `7→5`
   on the step it drops; dashed until it joins.
2. **Queue** as in Dijkstra, every item naming its edge.
3. **Tree strip.** The edges added, their total, and how many are needed.
4. **Vertex table.**

## Captions, end of a run, paths (Q8, Q10, Q11)

A serve says out of how many edges the one taken is the lightest. Where
counting the whole way from the source would choose differently, the caption
says what Dijkstra would do; not with negative weights on the way. At the end
the pane checks the total itself with Kruskal's method, says whether the tree
spans the graph, and names an equal-weight edge that could replace one of its
edges. `path_to` draws the cheapest route faint beside the one in the tree.

## Rules (Q9)

1. The edge taken is the lightest one leaving the tree, by the pane's own count.
2. A vertex in the tree keeps its edge.
3. `distance` is the lightest edge from the tree, over the edges checked so far.
4. Heap order between operations.

A broken rule 1, 2 or 3 stays red for the rest of that run.
`u.distance + edge.w`, which silently turns Prim into Dijkstra, breaks 1 and 3.

## Approaches considered

- **Share Dijkstra's trace reading (chosen)**: `graphs/pqRun.js` holds the
  queue, the runs and the edge outcomes; each algorithm passes in its layout,
  its key and its rules. Dijkstra's frames were byte-identical before and after.
- **Copy it.** Rejected: 350 lines that would have to stay in step.
- **Columns by place in the tree.** Rejected: eight columns shrink the graph.
