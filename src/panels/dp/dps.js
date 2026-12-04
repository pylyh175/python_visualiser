/* ═══════════════ Dynamic programming registry ═══════════════
   One entry per DP problem drawn by the generic DP pane (dpPane.js): the mode
   id, the tab id, and its facts module (contract in dpFacts.js). Adding a DP
   problem is a facts module plus one line here. */

import * as coin from './coinFacts.js';
import * as knap from './knapFacts.js';
import * as k01 from './k01Facts.js';
import * as maze from './mazeFacts.js';

export const DPS = [
  { id: 'dynamic-programming.coins-change', tab: 'coin-change', facts: coin },
  { id: 'dynamic-programming.unbounded-knapsack', tab: 'unbounded-knapsack', facts: knap },
  { id: 'dynamic-programming.0-1-knapsack', tab: '0-1-knapsack', facts: k01 },
  { id: 'dynamic-programming.maze-paths', tab: 'maze-paths', facts: maze },
];

export const dpFor = (mode) => DPS.find((d) => d.id === mode) || null;
