# Bellman-Ford visualiser — design (2026-12-07)

Grilled 2026-12-07 in one round, Q1–Q13, all answered "yes, recommended".
Mode id `graph.bellman-ford` (Graphs → Bellman-Ford), made `ready` by this
design. The default code is the `graph.bellman-ford` entry in
`src/defaultCode.js`: a directed edge list, `dist` and `pred` as dicts,
`bellman_ford()` five times (from A; with the edges reversed; with a negative
cycle; from F, out of its reach; from a missing Z) and `path_to()` twice. Built
on the graph framework (`2026-12-07-graph-framework-design.md`); only what
differs from the Floyd-Warshall pane is argued here.

## Intent

Show that Bellman-Ford has one idea, *check every edge, again and again*, and
why n − 1 rounds are enough: round k is sure to find every cheapest path of k
edges. That the order of the edges decides how soon it is done, never the answer.
That no cost is final before the end, which is why negative weights are fine.

## Non-goals (v1)

- A dict of dicts (`graph[u].items()`): runs, does not animate (Q12).

## Pane parts (Q2–Q5)

1. **Graph.** Column k holds the vertices whose cheapest path from the first
   source has k edges, which is exactly what round k is sure to finish. From the
   first run's graph, so neither the reversed edges nor the added one moves a
   vertex. Dijkstra's colours, with one difference: every badge stays dashed
   until the run is over.
2. **Two strips.** The rounds, with the changes of each and the last check;
   rounds that an early stop saves fade. The edges, in the order of the code's
   list, marked ✓ ✗ – afresh each round.
3. **Table.** One row of costs per round, the round in progress, and the preds.

## Captions (Q6, Q8–Q10)

Every check names its outcome with the sum: start not reached, first path,
cheaper, longer, tie, already this way, self-loop, round trip, a cycle that costs
0. After an improvement the caption says which edges it is **too late** for
(checked already this round) or **in time** for. Once a run it says where
Dijkstra would have called a vertex final too early.

A negative cycle turns red once `pred` goes round in a circle, four rounds before
the code notices. From there a check on the cycle reads "another lap".

## Rules (Q7)

1. Every round checks every edge, and there are n − 1 rounds unless one changes
   nothing.
2. After round k, every cost is at least as good as any path of k edges, and
   never too good; at the end no edge helps any more.
3. At the end, following `pred` leads back to the source and costs `dist`. Only
   checked where `dist` is right, so that one mistake breaks one rule.

A broken rule stays red for the rest of that run. Rules 2 and 3 pause once there
is a negative cycle, but a run that returns without looking for it breaks rule 2.

## Approaches considered

- **Learn the loops from the trace (chosen)**, as for Floyd-Warshall: the line
  that takes the next edge, the line that starts the next round. Works for an
  index, a `while`, a helper method, and the last check as round n.
- **Close a round when the next one starts (chosen)**, not when the edges run
  out: code that keeps two tables swaps them in between, and would break rule 2.
- **Place by fewest edges, as Kruskal and Floyd-Warshall do.** Rejected: four
  vertices in one column, and the columns would mean nothing here.
- **Share the call finder and cost helpers with Floyd-Warshall (chosen)**: moved
  to `graphs/edgeList.js`. Floyd-Warshall's frames were identical before and after.
