# Sorting framework — design (2026-12-02)

Goal: every sorting algorithm still to come (insertion, quick, merge, heap,
counting, radix, Tim) plugs in without touching the shared code. Bubble and
Selection were rebuilt on it with no visible change.

## Shape

| File | Role |
|------|------|
| `src/panels/sortFacts.js` | The frame **contract** (header comment + `checkFrame()`) and pure helpers for facts modules: source scanning (`codeLines`, `rangeLoopVars`, `lineSet`), comparisons (`cmpVals`, `inOrder`, `isSorted`), snapshots (`changedIdx`, `callId`), frame builders (`addTag`, `tagRange`, `swapMoves`, `flashAll`). |
| `src/panels/<algo>Facts.js` | One per sort, pure: `NEEDS`, `scan(code)`, `analyse(steps, scan)` → one frame per step, `legend(scan)`. All algorithm knowledge lives here. |
| `src/panels/sorts.js` | Registry: `{ id, tab, facts }` per sort. |
| `src/panels/sortPane.js` | The one renderer + auto-engage. Knows no algorithm. |
| `tests/sorting.sim.mjs` | Runs every registered sort's default code and checks every frame against the contract, the final verdict and that the demo ends sorted. |

`panes.js` builds one pane per registry entry (tab label from `DSA_MODES`),
`output.js` engages it through `sortFor()`, `runner.js` stores the run's code
in `state.runCode` for the scan. CSS: `.sort-bars` (pane body), `.sb-<tag>`
bar colours with `.sb-sw-<tag>` swatches, `.sb-row` extra rows, `sb-pop`.

## What the contract covers for the sorts still to come

- **Insertion:** the key as a `key` tag (or a one-cell `rows` entry while it is
  lifted out), each shift as one `move` (`{ from: j, to: j + 1 }`), the placed
  key as a `write`.
- **Quick:** the pivot as `key`, the partition window as `range` with `out`
  outside it, `i` / `j` markers, swaps as moves. Recursion: frames carry the
  active call's window; counters are the facts module's business.
- **Merge:** the buffer / halves as `rows`, each write back into `arr` as a
  `write`, the merge window as `range`.
- **Heap:** the heap region as `range`, the sorted tail `done`, sift-down
  swaps as moves.
- **Counting / radix:** the count or bucket arrays as `rows` (tags on their
  cells), output writes as `write`.
- **Tim:** runs as `range`, then the insertion and merge pieces above.

New tags or roles are a one-line CSS rule plus the name in `TAGS` / `ROLES`.

## Adding a sorting algorithm

1. Default code in `DSA_DEFAULT_CODE['sorting.<algo>']` (`src/config.js`).
2. `src/panels/<algo>Facts.js` exporting `NEEDS`, `scan`, `analyse`, `legend`
   (frames per `sortFacts.js`; reuse its helpers).
3. One line in `src/panels/sorts.js`.
4. `status: 'ready'` on the mode in `DSA_MODES`.
5. `tests/<algo>.sim.mjs` for the algorithm's facts (copy `selection.sim.mjs`);
   `tests/sorting.sim.mjs` already checks the contract.
6. README entry; headless screenshot check.

## Known limits

- The bar window keeps the leftmost marker in view when the array is wider
  than the pane (`shortcut:` in `sortPane.js`); markers further apart than the
  pane is wide can fall off.
- A sort whose recursion copies the list (`merge_sort(arr[:mid])`) has a new
  `arr` per call; its facts module must choose which list to draw (e.g. the
  caller's array plus the halves as `rows`).
- `rows` has no animation beyond tag colours; no sort uses it yet.
