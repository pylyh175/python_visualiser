# Kahn visualiser — design (2026-12-07)

Grilled 2026-12-07 in one round, Q1–Q14, all answered "yes, recommended".
Mode id `graph.kahns` (Graphs → Kahn's Algorithm), made `ready` by this
design. The default code is the `graph.kahns` entry in `src/defaultCode.js`:
the BFS Graph, Vertex and Edge with `in_degree` (fixed) and `remaining` (its
copy that counts down), `topological_sort()` three times (success, a cycle,
nothing ready), three `is_valid(order)` checks and a refused edge. Same
approach as the BFS pane (`2026-12-04-bfs-visualiser-design.md`); only the
differences are argued here.

## Intent

Show a learner what a topological order *is* (every edge points forward), why
Kahn finds one (only a vertex that waits for nothing may go next), and why a
cycle makes it impossible.

## Non-goals (v1)

- Numbered nodes with `defaultdict` / `deque` (Q12): the tracer does not
  record a `deque`, so this is better done once for every graph mode.
- Listing every valid order; a separate pseudocode box (Q8).

## What is animated (Q1, Q6)

Building (each edge: "E must come before A"), `reset()`, the opening scan one
vertex at a time, the sorts and `is_valid` in full, the refused edge. Changing
the graph drops the last sort's colours: they are out of date.

## Layout (Q2)

Columns by level: the longest chain of vertices before a vertex, from the
graph as it is at the **first** sort, fixed for the program run. Later edges
that close a cycle therefore point back. If the first sort already has a
cycle, its stuck vertices sit apart on the right. Rows by `untangleRows`.

## Pane parts (Q3–Q5, Q7, Q9)

1. **Graph.** Vertices: waiting · ready (amber) · being served (white ring) ·
   placed (teal) · on a cycle (red) · stuck behind it (dashed red). Badge:
   `in 2`, `2→1` on the step it drops, `#3` once placed. Edges: being removed
   (amber), green when it makes its target ready, removed (faint dots).
2. **Order line.** One slot per vertex; edges between placed vertices as arcs.
   Forward above, backward red below. Chips past 20 vertices.
3. **Queue strip** with `front`.
4. **Vertex table.** `edges` (removed ones struck out), "waits for" (derived),
   `in_degree`, `remaining`.

When the queue runs dry early: one step says how many are placed, the next
names the cycle, found by the pane among the vertices left over.

## Rules, counters (Q10, Q11)

1. Queued at most once.
2. `remaining` = incoming edges not removed yet, by the pane's own count.
3. A vertex is placed only after everything that points to it.

A broken rule stays red for the rest of that sort. Counters: placed, edges
removed, queue now / peak, choices (serves with more than one vertex ready;
zero means the order is the only valid one).

## Approaches considered

- **Facts module + pane over the plain trace (chosen)**, as every visualiser;
  `graphModel.js` and `graphDraw.js` shared.
- **Columns by place in the order.** Rejected: only known at the end, and it
  would differ between runs.
- **Trust the code's counter for what a vertex waits for.** Rejected: the
  pane's own set of removed edges is what lets rule 2 catch a wrong counter.

## Ground truth found while building

- The step's `locals` include the module's: inside a second sort, `order` is
  first the module's old list. The pane uses its own served list instead.
- The counting attribute is found by behaviour (the integer one that drops),
  not by name, so code that counts down `in_degree` itself works too.
- At the default pane size (about 730 px) the table below the graph squeezed
  it to half scale. `graphDraw.js` takes an optional `narrow` width, so this
  pane keeps the table at the side down to 600 px.
