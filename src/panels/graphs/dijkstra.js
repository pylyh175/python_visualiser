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

import { state } from '../../state.js';
import { els } from '../../dom.js';
import { escapeHtml } from '../../utils.js';
import { setCaption, setLegend, showMessage, animMs } from '../kits/pointerKit.js';
import { hideOutTabsAll } from '../kits/shared.js';
import { graphView, dropGraphView, resetGraphView, drawGraph, drawRules, setHtml, pyVal } from '../kits/graphDraw.js';
import { analyse, frameAt, graphFound, NEEDS } from './dijkstraFacts.js';

const esc = (x) => escapeHtml(String(x));

const G = {
  id: 'dj',
  routeAround: true,
  colLabel: (c, out) => `dist ${out.layout.labels[c]}`,
  colNote: (out) => `columns: final distance from ${out.layoutStartKey}`,
  badgeText: (t) => (t.from !== undefined && t.from !== null ? `${t.from}→${t.d}` : `d=${t.d}`),
  vertexTitle: (vx) => `${vx.key} · discovered ${pyVal(vx.disc)} · visited ${pyVal(vx.visited)} · distance ${pyVal(vx.distance)} — click: jump to where it was discovered, again: served`,
  jumpVertex: (out, oid) => {
    if (!out.jumps) return undefined;
    const d = out.jumps.disc.get(oid), s = out.jumps.serve.get(oid);
    return d !== undefined && state.idx !== d ? d : s;
  },
  jumpEdge: (out, eid) => (out.jumps ? out.jumps.relax.get(eid) : undefined),
};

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

function queueHtml(out) {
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

function tableHtml(out) {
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
  return `<thead>${head}</thead><tbody>${rows.join('')}</tbody>`;
}

const LEGEND = [
  ['bfs-sw-plain', 'not discovered'],
  ['bfs-sw-queued dj-sw-tent', 'in the queue (distance can still drop)'],
  ['bfs-sw-served', 'served (distance final)'],
  ['bfs-sw-current', 'being served'],
  ['bfs-sw-start', 'source'],
  ['bfs-sw-tree', 'shortest-path tree (previous)'],
  ['bfs-sw-check', 'edge being relaxed'],
  ['bfs-sw-skip', 'not taken / old way dropped'],
];

let cache = { steps: null, facts: null };
const facts = () => {
  if (cache.steps !== state.steps) cache = { steps: state.steps, facts: analyse(state.steps) };
  return cache.facts;
};
export const dijkstraFound = () => state.steps.length > 0 && graphFound(facts());

export function renderDijkstraPanel() {
  if (!state.steps.length) { hideOutTabsAll(state.dsaMode); return; }
  const F = facts();
  const tab = els.tabDijkstra;
  const body = els.dijkstraBody;
  const first = graphFound(F) ? F.first : -1;
  els.outTabs.hidden = false;
  els.outTitle.hidden = true;
  tab.hidden = false;
  if (!state.userTab && !state.dijkstraAnnounced && first >= 0 && state.idx >= first) {
    state.dijkstraAnnounced = true;
    state.outTab = 'dijkstra';
  }
  els.tabOut.classList.toggle('active', state.outTab === 'out');
  tab.classList.toggle('active', state.outTab === 'dijkstra');
  els.output.hidden = state.outTab !== 'out';
  body.hidden = state.outTab !== 'dijkstra';
  if (state.outTab !== 'dijkstra') return;

  const out = first >= 0 && state.idx >= first ? frameAt(F, state.idx) : null;
  if (!out) {
    dropGraphView(body);
    showMessage(body, first < 0 ? NEEDS : 'The graph has not been created yet.', 'Use Prev/Next to navigate.');
    return;
  }
  const v = graphView(body, G);
  resetGraphView(v, state.steps);
  body.style.setProperty('--tp-anim', `${animMs()}ms`);

  const c = out.counters;
  const call = out.fnName ? `${esc(out.fnName)}(${esc(out.startKey ?? '')})` : null;
  const dot = '<span class="rt-dot">·</span>';
  v.strip.innerHTML = `
    <span class="tp-arr">${esc(out.schema.graphCls)} ${esc(out.graphName)}</span>
    ${call ? `<span class="tp-ptr${out.live ? '' : ' bst-op-last'}">${out.live ? '' : '<span class="tp-cap-muted">last: </span>'}${call}</span>` : ''}
    ${out.banner ? '<span class="tp-badge ht-badge-err">error</span>' : ''}
    ${c ? `<span class="bst-counters">served <b>${c.served}</b>${dot}edges checked <b>${c.checked}</b>${dot}improved <b>${c.improves}</b>${dot}heap swaps <b>${c.swaps}</b>${dot}queue <b>${c.qNow}</b> (peak ${c.qPeak})</span>` : ''}
    <span class="bst-counters">V <b>${out.model.verts.length}</b>${dot}E <b>${out.model.verts.reduce((s, x) => s + x.edges.length, 0)}</b></span>`;
  drawRules(v, out.rules, out.banner);
  setCaption(v, out.caption);
  setHtml(v.queue, queueHtml(out));
  setHtml(v.table, tableHtml(out));
  drawGraph(v, out);
  setLegend(v, LEGEND);
}
