# Kruskal visualiser — design (2026-12-07)

Grilled 2026-12-07 in one round, Q1–Q12, all answered "yes, recommended".
Mode id `graph.kruskal` (Graphs → Kruskal's Algorithm), made `ready` by this
design. The default code is the `graph.kruskal` entry in `src/defaultCode.js`:
an edge list and a `UnionFind` (union by rank, path compression) on the Prim
graph, `kruskal()` twice (a forest; one tree, stopping early) and a refused
edge. Only what differs from the Prim pane
(`2026-12-07-prim-visualiser-design.md`) is argued here.

## Intent

Show that Kruskal walks once along the sorted edges and takes each one that
joins two trees; that many trees grow at once and merge, where Prim grows one;
and what the union-find is for: answering "same tree already?" quickly.

## Non-goals (v1)

- The steps of the sort: `sorted()` hides them, and sorting has modes of its own.
- `[u, v, w]` lists with `parent` and `rank` as local lists (Q12): runs, does
  not animate.

## Pane parts (Q2–Q7)

1. **Graph**, placed as in Prim over the edges the last run looked at: one it
   never needed must not pull the vertices about. Every tree glows in a colour
   of its own; when two join, the colour of the root that stays on top wins; a
   single vertex is grey. Edges: waiting grey, being checked amber, taken
   green, skipped faint dots, never needed faint dashes. While an edge is being
   rejected, the cycle it would close is red.
2. **Edge strip.** All edges in sorted order, marked as Kruskal reaches them.
3. **Total** of the edges taken, and the trees left.
4. **Union-find** at the side: parent links as small trees in the same colours,
   the climb of a `find` and the link that moved lit; `parent` and `rank` as
   rows below. Headed "parent links, not graph edges", the usual confusion.

## Rules (Q9)

1. Edges are checked from lightest to heaviest.
2. An edge is taken exactly when it joins two different trees.
3. Two vertices have the same root exactly when taken edges connect them;
   checked between edges only.

A broken rule stays red for the rest of that run. Forgetting the sort breaks
1, forgetting the cycle check breaks 2, `union` on the vertices instead of
their roots breaks 3.

## Approaches considered

- **The pane's own count of what the taken edges connect (chosen)** for the
  colours and rules. Trusting the code's union-find could not catch a wrong one.
- **Vertex objects with adjacency lists in the default code**, so that the
  shared graph reader works as it is. Rejected: Kruskal never uses them. The
  edge list is read in `kruskalFacts.js` and handed to `graphDraw.js` in the
  same form.
- **A vertex table as in the other panes.** Rejected: there is nothing in it
  but `parent` and `rank`, which fit in two rows.
