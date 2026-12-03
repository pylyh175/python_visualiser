/* ═══════════════ Dynamic programming registry ═══════════════
   One entry per DP problem drawn by the generic DP pane (dpPane.js): the mode
   id, the tab id, and its facts module (contract in dpFacts.js). Adding a DP
   problem is a facts module plus one line here. */

import * as coin from './coinFacts.js';

export const DPS = [
  { id: 'dynamic-programming.coins-change', tab: 'coin-change', facts: coin },
];

export const dpFor = (mode) => DPS.find((d) => d.id === mode) || null;
