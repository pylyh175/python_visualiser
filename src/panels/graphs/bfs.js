/* ═══════════════ BFS pane (2026-12-04 BFS design) ═══════════════
   Draws the view model of panels/graphs/bfsFacts.js (the SVG graph itself is
   kits/graphDraw.js, shared with the DFS pane):
   - the graph as an SVG, vertices in columns by distance from the first BFS
     start (never moving between runs), "not reached" vertices apart; arrows
     always, opposite pairs and back edges curved, self-loops as loops (Q2, Q7);
   - vertex states (plain / in queue / served / current), the start ring and
     d= badges; discovery edges green, the edge being checked thick, a skipped
     edge dashed (Q4, Q9);
   - the queue strip with distances and front, the visit order, the vertex
     table (edges / visited / distance / previous, changes highlighted), the
     rules strip, counters, the missing-start banner (Q3, Q6, Q8, Q12–Q14);
   - − / Fit / + zoom and a table-only view for big graphs (Q15); clicking a
     vertex jumps to where it was discovered, again to where it was served,
     an edge to where it was checked (Q16). */

import { esc, pyVal, sizeOf, jumpBetween } from '../kits/graphDraw.js';
import * as facts from './bfsFacts.js';

// What the shared graph drawing (kits/graphDraw.js) needs from BFS.
const draw = {
  colLabel: (c) => `d ${c}`,
  colNote: (out) => `columns: distance from ${out.layoutStartKey}`,
  badgeText: (d) => `d=${d}`,
  vertexTitle: (vx) => `${vx.key} · visited ${pyVal(vx.visited)} · distance ${pyVal(vx.distance)} — click: jump to where it was discovered, again: served`,
  // A vertex → where it was discovered (again: served); an edge → where it was checked (Q16).
  jumpVertex: jumpBetween('disc', 'serve'),
  jumpEdge: (out, eid) => (out.jumps ? out.jumps.check.get(eid) : undefined),
};

function strips(out) {
  const parts = [];
  const qd = out.queue;
  if (qd) {
    const cells = qd.items.map((it, k) => {
      const front = qd.front !== null && k === qd.front;
      return `<span class="bfs-qc${it.served ? ' bfs-qc-served' : ''}${it.dup ? ' bfs-qc-dup' : ''}${front ? ' bfs-qc-front' : ''}" title="${it.served ? 'served' : 'waiting'}${it.dup ? ' — in the queue twice' : ''}"><b>${esc(it.key)}</b><i>${it.dist === null || it.dist === undefined ? '·' : esc(it.dist)}</i>${front ? `<u>▲ ${esc(qd.frontName)}</u>` : ''}</span>`;
    });
    if (qd.front !== null && qd.front >= qd.items.length) cells.push(`<span class="bfs-qc bfs-qc-end bfs-qc-front"><b>&nbsp;</b><i>&nbsp;</i><u>▲ ${esc(qd.frontName)} (empty)</u></span>`);
    const servedPop = qd.servedPop && qd.servedPop.length ? `<span class="bfs-qlabel">served</span>${qd.servedPop.map((k) => `<span class="bfs-qc bfs-qc-served"><b>${esc(k)}</b><i>&nbsp;</i></span>`).join('')}<span class="bfs-qsep"></span>` : '';
    parts.push(`<div class="bfs-qrow"><span class="bfs-qlabel">${esc(qd.name)}</span>${servedPop}<span class="bfs-qcells">${cells.join('') || '<span class="tp-cap-muted">[]</span>'}</span><span class="bfs-qhint">vertex / distance</span></div>`);
  }
  if (out.order) {
    parts.push(`<div class="bfs-orow${out.order.past ? ' bfs-past' : ''}"><span class="bfs-qlabel">${esc(out.order.name)}</span>[${out.order.items.map((k, n) => `<span class="bst-chip${n === out.order.items.length - 1 && !out.order.past ? ' bst-chip-new' : ''}">${esc(k)}</span>`).join(', ')}]${out.order.past ? ' <span class="tp-cap-muted">(last run)</span>' : ''}</div>`);
  }
  return parts.join('');
}

function side(out) {
  const S = out.schema;
  const head = `<tr><th>vertex</th><th>${esc(S.edgesAttr)}</th>${S.visitedAttr ? `<th>${esc(S.visitedAttr)}</th>` : ''}${S.distAttr ? `<th>${esc(S.distAttr)}</th>` : ''}${S.prevAttr ? `<th>${esc(S.prevAttr)}</th>` : ''}</tr>`;
  const rows = out.table.map((r) => {
    const c = (f) => (r.changed && (r.changed.has(f) || r.changed.has('row')) ? ' class="bfs-chg"' : '');
    const edges = r.edges.length ? r.edges.map((e) => `<span class="bfs-ek${e.checking ? ' bfs-ek-on' : ''}">${esc(e.key)}${e.w !== null && e.w !== undefined ? `<sub>${esc(e.w)}</sub>` : ''}</span>`).join(' ') : '<span class="tp-cap-muted">—</span>';
    return `<tr class="bfs-row-${r.state}"><td class="bfs-tk">${esc(r.key)}</td><td${c('edges')}>${edges}</td>${S.visitedAttr ? `<td${c('visited')}>${pyVal(r.visited)}</td>` : ''}${S.distAttr ? `<td${c('distance')}>${pyVal(r.distance)}</td>` : ''}${S.prevAttr ? `<td${c('previous')}>${esc(pyVal(r.previous))}</td>` : ''}</tr>`;
  });
  return `<table class="bfs-table"><thead>${head}</thead><tbody>${rows.join('')}</tbody></table>`;
}

const legend = [
  ['bfs-sw-plain', 'not seen'],
  ['bfs-sw-queued', 'in the queue'],
  ['bfs-sw-served', 'served'],
  ['bfs-sw-current', 'being served'],
  ['bfs-sw-start', 'start'],
  ['bfs-sw-tree', 'discovery edge (BFS tree)'],
  ['bfs-sw-check', 'edge being checked'],
  ['bfs-sw-skip', 'skipped edge'],
];

function call(out) {
  const start = out.startOid ? out.model.byOid.get(out.startOid)?.key : null;
  return [start && `bfs(${esc(start)})`, out.counters?.live];
}

function counters(out) {
  const c = out.counters;
  return [c && [`served <b>${c.served}</b>`, `edges checked <b>${c.checked}</b>`, `queue <b>${c.qNow}</b> (peak ${c.qPeak})`], sizeOf(out)];
}

export default { facts, draw, legend, call, counters, strips, side };
