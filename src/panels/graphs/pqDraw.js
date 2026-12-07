/* ═══════════════ Priority queue drawing (2026-12-04 Dijkstra design, Q4) ═══════════════
   For the modes whose queue pqRun.js reads: Dijkstra and Prim. */

import { esc } from '../kits/graphDraw.js';

// The heap as a small binary tree: slot k's children are 2k+1 and 2k+2.
export function miniTree(h) {
  const n = h.items.length;
  if (!n || !h.tree) return '';
  const levels = Math.floor(Math.log2(n)) + 1;
  const W = Math.max(90, 2 ** (levels - 1) * 44), DY = 26;
  const at = (k) => {
    const l = Math.floor(Math.log2(k + 1)), j = k - (2 ** l - 1);
    return { x: ((j + 0.5) * W) / 2 ** l, y: 11 + l * DY };
  };
  const lines = [], nodes = [];
  for (let k = 0; k < n; k++) {
    const p = at(k);
    if (k) { const q = at((k - 1) >> 1); lines.push(`<line x1="${q.x}" y1="${q.y}" x2="${p.x}" y2="${p.y}"/>`); }
    nodes.push(`<g class="dj-tn${h.hl.has(k) ? ' dj-hl' : ''}" transform="translate(${p.x},${p.y})"><rect x="-19" y="-9" width="38" height="18" rx="5"/><text text-anchor="middle" y="4"><tspan class="dj-tk">${esc(h.items[k].key)}</tspan> ${esc(h.items[k].d)}</text></g>`);
  }
  return `<svg class="dj-tree" width="${W}" height="${22 + (levels - 1) * DY}" aria-label="the queue as a binary tree">${lines.join('')}${nodes.join('')}</svg>`;
}
