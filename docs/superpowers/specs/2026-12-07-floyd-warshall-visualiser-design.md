# Floyd-Warshall visualiser — design (2026-12-07)

Grilled 2026-12-07 in one round, Q1–Q13, all answered "yes, recommended".
Mode id `graph.floyd-warshall` (Graphs → Floyd-Warshall), made `ready` by this
design. The default code is the `graph.floyd-warshall` entry in
`src/defaultCode.js`: a directed edge list, `dist` and `next_hop` as dicts of
dicts, `floyd_warshall()` twice (all pairs; a negative cycle), `path()` three
times (a path, no path, a missing vertex). Only what differs from the Kruskal
pane (`2026-12-07-kruskal-visualiser-design.md`) is argued here.

## Intent

Show that Floyd-Warshall asks one question of every pair, again and again: *is
it cheaper to go through k?* That each round allows one more stop. And why `k`
must be the outer loop: the two halves have to be ready before they are added.

## Non-goals (v1)

- A plain matrix (`graph[i][j]`, `-1` for no path): runs, does not animate (Q12).

## Pane parts (Q2–Q5)

1. **Graph**, placed by edges from the first vertex over the final graph, so
   that the edge added for the second run moves nothing. During a check the
   first half u → k is blue and the second half k → v purple, along their real
   edges; the best way so far is dashed. `k` is ringed, earlier stops are teal.
2. **Round strip.** One chip per `k`, with how many cells its round changed.
3. **Two tables**, as the code has two: `dist` and `next_hop`. Row and column
   `k` are shaded, for both halves always come from there. The two halves have
   the colours of the graph and the caption, the cell in question is amber. One
   that changes is green, shows `11→1`, and stays tinted until the round ends.

## Captions (Q6, Q8–Q10)

Every check names its outcome with the sum: first path, cheaper than an edge or
a path, tie, longer, a half missing, a round trip, nothing to gain (u or v is
k). Once a run, at the first path beaten by a half that only an earlier round
found, the caption says why `k` is the outer loop.

A negative cycle is pointed out as soon as the diagonal goes below 0, a round
before the code notices: the cycle and the cell turn red.

## Rules (Q7)

1. One `k` at a time: a `k` that was left does not come back.
2. After each round, every cell is the cheapest with the stops so far.
3. After each round, following `next_hop` gives a real path of that cost. Only
   checked where `dist` is right, so that one mistake breaks one rule.

A broken rule stays red for the rest of that run. Rules 2 and 3 pause once there
is a negative cycle: nothing is cheapest then.

## Approaches considered

- **Learn the loops from the trace (chosen).** A step shows the state before its
  line runs, so on a `for` line the loop variables are still the old ones. The
  lines that move `k`, `u` and `v` on are found first, and a check starts on the
  line after the innermost. Works for other names, `min()` and skipped rows.
- **Whole ways, kept by the pane (chosen)** for what is drawn. Following
  `next_hop` in the middle of a round gives wrong paths: A → C costs 1 through D
  while B's own next hop to C is still the edge of 9.
- **`next_hop` inside the cells of `dist`.** Rejected: two dicts in the code.
- **Share Kruskal's edge-list reader (chosen)**: now `graphs/edgeList.js`.
  Kruskal's frames were identical before and after.
