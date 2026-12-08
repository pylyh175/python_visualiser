/* ═══════════════ Graph mode registry ═══════════════
   2026-12-07 graph framework design. One line per animated graph mode: its DSA
   mode id, its tab id (its CSS hook too: #<tab>Body), its tab label and its
   mode file. The pane (graphPane.js), the tab and tests/graphs.sim.mjs all
   come from this list — a new mode is its own files plus an import and a line
   here.

   A mode file's default export:
     facts     its facts module: NEEDS (the message when the code has no such
               graph), analyse(steps) → facts, graphFound(facts),
               frameAt(facts, step) → the frame `out`, or null
     draw      options for the graph drawing (kits/graphDraw.js)
     legend    [[swatch class, text], …]
     counters  (out) → groups for the header, each a list of HTML items or null
     strips    (out) → HTML above the graph: queue, call stack, order …
     side      (out) → HTML beside it: tables
     call      optional: (out) → [HTML of the call the header names, is it
               running]; without it, out.fnName(out.startKey) and out.live
     cls       optional: looks that several modes share (style.css, "looks")

   A frame gives what graphDraw.js draws, and schema.graphCls, graphName,
   caption, rules and banner for the pane; the rest is the mode's own business.

   No mode file imports another mode's: what two of them share goes in a file
   of its own (graphModel.js, edgeList.js, pqRun.js, pqDraw.js, mst.js). */

import bfs from './bfs.js';
import dfs from './dfs.js';
import dijkstra from './dijkstra.js';
import kahn from './kahn.js';
import prim from './prim.js';
import kruskal from './kruskal.js';
import floyd from './floyd.js';
import bellman from './bellman.js';
import ford from './ford.js';

export const GRAPHS = [
  { id: 'graph.bfs', tab: 'bfs', label: 'BFS', ...bfs },
  { id: 'graph.dfs', tab: 'dfs', label: 'DFS', ...dfs },
  { id: 'graph.dijkstra', tab: 'dijkstra', label: 'Dijkstra', ...dijkstra },
  { id: 'graph.kahns', tab: 'kahn', label: 'Kahn', ...kahn },
  { id: 'graph.prim', tab: 'prim', label: 'Prim', ...prim },
  { id: 'graph.kruskal', tab: 'kruskal', label: 'Kruskal', ...kruskal },
  { id: 'graph.floyd-warshall', tab: 'floyd', label: 'Floyd-Warshall', ...floyd },
  { id: 'graph.bellman-ford', tab: 'bellman', label: 'Bellman-Ford', ...bellman },
  { id: 'graph.ford-fulkerson', tab: 'ford', label: 'Ford-Fulkerson', ...ford },
];
