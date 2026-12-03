/* ═══════════════ Dynamic programming registry ═══════════════
   One entry per DP problem drawn by the generic DP pane (dpPane.js): the mode
   id, the tab id, and its facts module (contract in dpFacts.js). Adding a DP
   problem is a facts module plus one line here. */

import * as coin from './coinFacts.js';
import * as knap from './knapFacts.js';

export const DPS = [
  { id: 'dynamic-programming.coins-change', tab: 'coin-change', facts: coin },
  { id: 'dynamic-programming.unbounded-knapsack', tab: 'unbounded-knapsack', facts: knap },
];

export const dpFor = (mode) => DPS.find((d) => d.id === mode) || null;
