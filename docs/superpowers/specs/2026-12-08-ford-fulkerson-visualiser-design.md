# Ford-Fulkerson visualiser — design (2026-12-08)

Grilled 2026-12-08 in two rounds, Q1–Q10 and Q11–Q17, all answered "yes,
recommended". Mode id `graph.ford-fulkerson` (Graphs → Ford-Fulkerson), made
`ready` by this design. The default code is the `graph.ford-fulkerson` entry in
`src/defaultCode.js`: Edge objects with a capacity, a flow and a reverse edge, a
recursive `dfs()`, and `max_flow()` six times (S to T; the edges in another order;
a wider cut; T to S; the source as sink; a missing sink), `min_cut()` once. Built
on the graph framework (`2026-12-07-graph-framework-design.md`).

## Intent

Show a network fill up: find a path with room on every edge, send what its
tightest edge allows, again and again. Show why that is not enough without
**taking flow back**, which is what backward edges are for, and why the answer is
right: when no path is left, the edges around what can still be reached are full.

## Non-goals (v1)

- BFS (Edmonds-Karp): the network is drawn, the searches are not (Q10).
- An adjacency matrix: runs, does not animate (Q10).
- The residual network as a second graph (Q1): the table's columns *room* and
  *can be taken back* are the same thing (Q16).

## Pane parts (Q1–Q4, Q9, Q11–Q16)

1. **Graph.** The real edges only, as pipes: as wide as the capacity, the blue
   inside as wide as the flow, labelled `flow/capacity`. Column k holds the
   vertices k edges from the source, the sink is alone in the last one, and
   nothing moves after the first run. A backward edge is drawn inside its own
   pipe, dashed purple with the arrowhead at the other end, only while a search
   checks it or goes along it. Vertices as in the DFS pane. Red means the min cut
   and nothing else.
2. **Path strip.** The call stack as a path, with what it can carry up to each
   vertex and the tightest edge underlined. It stays whole while it is filled.
3. **Searches strip.** One cell per search: `+6`, or `none` for the last.
4. **Table.** One row per edge; `+3` / `−3` is the change since the search began.

## Captions (Q5, Q6, Q8)

Every check gives the sum and the reason: room, full, nothing to take back, on the
path already, a dead end. Filling gives before and after. After a path that took
flow back, who gets what from whom: "D now gets 3 from B instead of A, and A sends
its 3 on to C."

When a search fails, the min cut and why no more can get through, whether or not
the code has a `min_cut()`; if it has one, why each edge is in it or not. The end
of a run compares it with the last one from the same source to the same sink.

## Rules (Q7)

1. 0 ≤ flow ≤ capacity on every edge.
2. What flows into a vertex flows out, except at the source and the sink. Judged
   when a search starts and at the end; paused while a path is being filled.
3. At the end no path is left, and what the run returns is what flows into the
   sink. Forgetting `edge.reverse.flow -= augment` breaks it: 12 instead of 15.

## Approaches considered

- **The pane's own answers (chosen)** for what a path can carry, the paths left
  and the min cut, from the flow on the real edges. A learner's mistake then
  shows up against them instead of being drawn as if it were right.
- **An edge belongs to a call if it leaves the call's vertex (chosen).** A new
  call still shows its caller's `edge`; that one leaves another vertex.
- **Of each pair, the edge with more capacity is the real one (chosen)**, decided
  when the two are linked. Works with or without a list of the real edges.
- **Two graphs side by side.** Rejected (Q1): each half the size, and the learner
  would have to look from one to the other.
- **A backward edge as an arrow of its own.** Rejected (Q12): A and D already have
  one each way.

## Changes to shared code

- `kits/graphDraw.js`: the option `pipes`, and `out.against` for an arrowhead at
  the start. The other modes use neither.
- `graphs/edgeList.js`: `plain()`, from Bellman-Ford; `ENDS` is exported.
- The default code resets `visited` with `dict.fromkeys`: the comprehension took
  8 steps in every search, one per vertex.

## Known limits

- Two edges from the same vertex to the same other one are drawn on top of each
  other, as in the other modes.
- An undirected network made of one pair with a capacity both ways: only one of
  the two counts as real.
