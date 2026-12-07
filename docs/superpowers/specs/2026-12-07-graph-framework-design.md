# Graph framework — design (2026-12-07)

Goal: the graph modes still to come (Bellman-Ford, Ford-Fulkerson) plug in
without edits to the other modes or to the shared code. The seven existing
modes were rebuilt on it with no visible change. Agreed in conversation, after
Prim, Kruskal and Floyd-Warshall each had to edit older files.

## Shape

| File (`src/panels/graphs/`) | Role |
|------|------|
| `graphs.js` | Registry, one line per mode, and the **contract** (header comment). |
| `graphPane.js` | The one renderer: tab, header, rules, caption, graph, sides, legend. Knows no mode. |
| `<algo>.js` | One per mode: what it draws around the graph, and its options for the graph. |
| `<algo>Facts.js` | One per mode, pure: reads the trace, one frame per step. All algorithm knowledge lives here. |
| `graphModel.js`, `edgeList.js`, `pqRun.js`, `pqDraw.js`, `mst.js` | What several modes share. No mode imports another mode's file. |
| `../kits/graphDraw.js` | The SVG graph. An edge mark needs no entry there: `bfs-edge-<mark>`, `bfs-head-<mark>` and `bfs-w-<mark>` colour the line, the arrowhead and the weight. |

`tests/graphs.sim.mjs` checks every registered mode against the contract, on
every step of its default code.

## Adding a graph mode

1. Default code in `DSA_DEFAULT_CODE['graph.<algo>']` (`src/defaultCode.js`).
2. `<algo>Facts.js` and `<algo>.js`; its own section at the end of `style.css`.
3. An import and a line in `graphs.js`; `status: 'ready'` in `DSA_MODES`
   (`src/config.js`).
4. `tests/<algo>.sim.mjs` for the facts (copy `floyd.sim.mjs`).
5. README entry; headless screenshot check.

## Approaches considered

- **One pane per family (chosen)**, as for sorting and DP.
- **One pane for every family.** Rejected: it would have to know every kind of
  drawing, so each new kind would mean editing it.
- **Classes with a base class.** Rejected: the modes share a contract but no
  state, so plain objects are enough.

## Known limits

- A new *kind* of drawing is still added to `graphDraw.js`, as an option.
- Code that turns out to be shared still moves out of the first mode that had
  it, once. Copying it is the only alternative.
