/* ═══════════════ Sorting algorithm registry (pure) ═══════════════
   2026-12-02 sorting framework design. One line per animated sort: its DSA
   mode id, its tab id and its facts module (contract in sortFacts.js). The
   pane, the tab, the auto-engage and tests/sorting.sim.mjs all come from this
   list — a new sort is a facts module plus one line here. */

import * as bubble from './bubbleFacts.js';
import * as selection from './selectionFacts.js';
import * as insertion from './insertionFacts.js';
import * as quick from './quickFacts.js';
import * as merge from './mergeFacts.js';
import * as heap from './heapFacts.js';
import * as counting from './countingFacts.js';
import * as radix from './radixFacts.js';
import * as tim from './timFacts.js';

export const SORTS = [
  { id: 'sorting.bubble-sort', tab: 'bubble-sort', facts: bubble },
  { id: 'sorting.selection-sort', tab: 'selection-sort', facts: selection },
  { id: 'sorting.insertion-sort', tab: 'insertion-sort', facts: insertion },
  { id: 'sorting.quick-sort', tab: 'quick-sort', facts: quick },
  { id: 'sorting.merge-sort', tab: 'merge-sort', facts: merge },
  { id: 'sorting.heap-sort', tab: 'heap-sort', facts: heap },
  { id: 'sorting.counting-sort', tab: 'counting-sort', facts: counting },
  { id: 'sorting.radix-sort', tab: 'radix-sort', facts: radix },
  { id: 'sorting.tim-sort', tab: 'tim-sort', facts: tim },
];

export const sortFor = (mode) => SORTS.find((s) => s.id === mode);
