/* ═══════════════ Recursion mode registry ═══════════════
   2026-12-08 recursion framework design. One line per animated recursion mode, by
   the end of its DSA mode id ('binary-search' is recursion.binary-search). The tab,
   the pane (recursionPane.js) and tests/recursion.sim.mjs all come from this list:
   a new mode is its own files plus an import and a line here. Code that a mode does
   not recognise, and a mode that is not in the list, gets the recursion tree.

   A mode file's default export:
     facts     its facts module (pure; callFacts.js finds the calls):
               scan(code) → what it needs to know of the code, or null: not its kind
               analyse(steps, scan) → facts F, or null: nothing to draw
               frameAt(F, step) → the frame f of any step
     header    (f) → HTML: what is worked on (kits/pointerKit.js has chips)
     counters  (f) → HTML items for the header
     legend    [[swatch class, text], …]
     draw      (v, f, { forward, newStep, ms }) draws the stage, v.track: an empty box,
               or with `array` a list
     array     optional: 'bars' or 'cells', the stage holds a list: v.array and
               v.markers, for syncCells() and placeMarkers() (kits/pointerKit.js)
     rowAt     optional: (v, row) → { left, width, html } (px): where a call's row
               goes. Without it a row is indented by its depth.
     cls       optional: classes for the pane's look

   Facts F: first (the first call's step; the tab opens just before it), rows (the
   most call rows any step has; 0 for none). callFacts.js gives `first`.

   A frame, beside what the mode itself draws:
     caption   HTML, at most two lines
     rules     optional [{ n, ok: true | false | null (not yet known), text }]
     banner    optional: why the run broke off
     strip     optional { label, cells: [{ text, sub, state, step, title }] }, plain text: a
               row of cells above the stage. state: now, wait, taken, skip, bad
     rows      optional [{ text (HTML), ret (HTML or null), state, step, depth }]: a row
               per call under the stage. state: active, open, done

   Anything with data-step="<n>", in the stage too, jumps to step n when clicked.

   No mode file imports another mode's: what two of them share goes in callFacts.js,
   or a file of its own. */

import binarySearch from './binarySearch.js';
import hanoi from './hanoi.js';
import nQueens from './nQueens.js';
import permutations from './permutations.js';

export const RECURSIONS = Object.entries({
  'binary-search': binarySearch,
  'tower-of-hanoi': hanoi,
  permutations,
  'n-queens': nQueens,
}).map(([tab, mode]) => ({ id: `recursion.${tab}`, tab, ...mode }));
