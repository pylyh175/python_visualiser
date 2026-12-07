/* ═══════════════ Dijkstra pane (2026-12-04 Dijkstra design) ═══════════════
   Draws the view model of panels/graphs/dijkstraFacts.js; the SVG graph
   itself is kits/graphDraw.js, shared with the BFS and DFS panes:
   - columns by final distance from the first source, labelled with the
     distance, fixed between runs (Q2, Q10);
   - vertices not discovered / in the queue (dashed badge: can still change) /
     served (solid badge: final) / being served; an improved badge reads
     20→7 for that step (Q3);
   - the priority queue as its array row and as a small binary tree, the
     cells a swap moves lit in both (Q4);
   - the shortest-path tree green, the edge being relaxed amber, the old way
     to an improved vertex grey; a path walk white, the fewest-edges route
     faint (Q5, Q9);
   - rules, counters, the vertex table, both error banners (Q7, Q8, Q11, Q12);
   - click a vertex: where it was discovered, again: where it was served; an
     edge: where it was first relaxed (Q13). */

import { esc, pyVal, sizeOf, jumpBetween } from '../kits/graphDraw.js';
import { miniTree } from './pqDraw.js';
import * as facts from './dijkstraFacts.js';

const draw = {
  routeAround: true,
  colLabel: (c, out) => `dist ${out.layout.labels[c]}`,
  colNote: (out) => `columns: final distance from ${out.layoutStartKey}`,
  badgeText: (t) => (t.from !== undefined && t.from !== null ? `${t.from}→${t.d}` : `d=${t.d}`),
  vertexTitle: (vx) => `${vx.key} · discovered ${pyVal(vx.disc)} · visited ${pyVal(vx.visited)} · distance ${pyVal(vx.distance)} — click: jump to where it was discovered, again: served`,
  jumpVertex: jumpBetween('disc', 'serve'),
  jumpEdge: (out, eid) => (out.jumps ? out.jumps.relax.get(eid) : undefined),
};

function strips(out) {
  const parts = [];
  const h = out.heap;
  if (h) {
    const cells = h.items.map((x, k) => `<span class="bfs-qc${h.hl.has(k) ? ' dj-hl' : ''}" title="slot ${k}"><b>${esc(x.key)}</b><i>${esc(x.d)}</i><u>${k}</u></span>`).join('');
    const pop = h.popped ? `<span class="bfs-qsep"></span><span class="bfs-qc bfs-qc-served" title="left the queue"><b>${esc(h.popped.key)}</b><i>${esc(h.popped.d)}</i><u>served</u></span>` : '';
    parts.push(`<div class="bfs-qrow dj-hrow"><span class="bfs-qlabel"${h.index ? ` title="${esc(h.index)}"` : ''}>queue</span><span class="bfs-qcells">${cells || '<span class="bfs-qc bfs-qc-end"><b>&nbsp;</b><i>empty</i></span>'}${pop}</span>${miniTree(h)}<span class="bfs-qhint">${esc(h.name || 'queue')}: a min-heap array, [key, vertex] per slot — children of slot k: 2k+1, 2k+2</span></div>`);
  }
  if (out.order) {
    const it = out.order.items;
    const chips = it.map((x, n) => `<span class="bst-chip${n === it.length - 1 && !out.order.past ? ' bst-chip-new' : ''}">${esc(x.key)}<sub>${esc(x.d)}</sub></span>`).join(', ');
    parts.push(`<div class="bfs-orow${out.order.past ? ' bfs-past' : ''}"><span class="bfs-qlabel">served</span>[${chips}]${out.order.past ? ' <span class="tp-cap-muted">(last run)</span>' : ''}</div>`);
  }
  return parts.join('');
}

function side(out) {
  const S = out.schema;
  const cols = [
    S.discAttr && ['discovered', S.discAttr],
    S.visitedAttr && ['visited', S.visitedAttr],
    S.distAttr && ['distance', S.distAttr],
    S.prevAttr && ['previous', S.prevAttr],
  ].filter(Boolean);
  const head = `<tr><th>vertex</th><th>${esc(S.edgesAttr)}</th>${cols.map(([, n]) => `<th>${esc(n)}</th>`).join('')}</tr>`;
  const rows = out.table.map((r) => {
    const chg = (f) => r.changed && (r.changed.has(f) || r.changed.has('row'));
    const c = (f) => (chg(f) ? ' class="bfs-chg"' : '');
    const edges = r.edges.length ? r.edges.map((e) => `<span class="bfs-ek${e.tree ? ' dfs-ek-tree' : ''}${e.checking ? ' bfs-ek-on' : ''}">${esc(e.key)}${e.w !== null && e.w !== undefined ? `<sub>${esc(e.w)}</sub>` : ''}</span>`).join(' ') : '<span class="tp-cap-muted">—</span>';
    const cell = (f) => (f === 'distance' && chg('distance') && r.was !== undefined && r.was !== null && typeof r.distance === 'number' ? `${esc(pyVal(r.was))} → ${esc(r.distance)}` : esc(pyVal(r[f])));
    return `<tr class="bfs-row-${r.state}"><td class="bfs-tk">${esc(r.key)}</td><td${c('edges')}>${edges}</td>${cols.map(([f]) => `<td${c(f)}>${cell(f)}</td>`).join('')}</tr>`;
  });
  return `<table class="bfs-table"><thead>${head}</thead><tbody>${rows.join('')}</tbody></table>`;
}

const legend = [
  ['bfs-sw-plain', 'not discovered'],
  ['bfs-sw-queued dj-sw-tent', 'in the queue (distance can still drop)'],
  ['bfs-sw-served', 'served (distance final)'],
  ['bfs-sw-current', 'being served'],
  ['bfs-sw-start', 'source'],
  ['bfs-sw-tree', 'shortest-path tree (previous)'],
  ['bfs-sw-check', 'edge being relaxed'],
  ['bfs-sw-skip', 'not taken / old way dropped'],
];

function counters(out) {
  const c = out.counters;
  return [c && [`served <b>${c.served}</b>`, `edges checked <b>${c.checked}</b>`, `improved <b>${c.improves}</b>`, `heap swaps <b>${c.swaps}</b>`, `queue <b>${c.qNow}</b> (peak ${c.qPeak})`], sizeOf(out)];
}

export default { facts, draw, legend, counters, strips, side };
