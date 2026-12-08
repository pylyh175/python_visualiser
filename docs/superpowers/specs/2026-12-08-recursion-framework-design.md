# Recursion framework — design (2026-12-08)

Goal: the recursion modes still to come (Factorial, Tower of Hanoi, Permutations,
N-Queens) plug in without edits to shared code. Binary search was rebuilt on it with
no visible change. Asked for after binary search had to be wired in by hand, with its
own tab code, its own entry in `panes.js` and helpers exported from the sorting pane.

## Shape

| File (`src/panels/recursion/`) | Role |
|------|------|
| `recursions.js` | Registry, one line per mode, and the **contract** (header comment). |
| `recursionPane.js` | The one renderer: tab, header, caption, rules, strip, call rows, legend. Knows no mode. |
| `callFacts.js` | Pure: every call in the trace (parent, children, depth, result), where a step is, the strip's cells, the banner. |
| `<algo>.js` | One per mode: its stage (the drawing in the middle) and header. |
| `<algo>Facts.js` | One per mode, pure: reads the trace, one frame per step. All algorithm knowledge lives here. |
| `../kits/bars.js` | A list as bars: shared with the sorting pane. |

A mode says in `scan(code)` whether it recognises the code. If not, or if the mode has
no files yet, the recursion tree (`../recursion.js`) is shown.

`tests/recursion.sim.mjs` checks every registered mode against the contract, on every
step of its default code.

## Adding a recursion mode

1. Default code in `DSA_DEFAULT_CODE['recursion.<algo>']` (`src/defaultCode.js`).
2. `<algo>Facts.js` and `<algo>.js`. Styles only for a new kind of drawing, at the end
   of `style.css`.
3. An import and a line in `recursions.js`; `status: 'ready'` in `DSA_MODES`
   (`src/config.js`).
4. `tests/<algo>.sim.mjs` for the facts, on `tests/recursionKit.mjs`.
5. README entry; headless screenshot check.

## Approaches considered

- **One pane per family (chosen)**, as for sorting, DP and graphs.
- **One framework for every family.** Rejected: the other families work, and most of
  them get no new modes.
- **Extending the recursion tree.** Rejected: pegs, a chessboard or bars are not trees.

## Known limits

- One recursive function per mode: two that call each other need a change in
  `callFacts.js`.
- The strip and the rows are text. A mode that wants more there draws it in its stage.
