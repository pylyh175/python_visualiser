/* ═══════════════ Prim pane (2026-12-07 Prim design) ═══════════════
   Draws the view model of panels/graphs/primFacts.js; the SVG graph itself is
   kits/graphDraw.js, shared with the other graph panes:
   - an undirected graph, each edge one plain line with its weight, in a
     compact layout fixed for the program run (Q2, Q3);
   - the tree in a soft glow, its edges green; every edge leaving it amber (the
     best one to a vertex solid, the others dashed), an edge that would close
     a cycle faded to dots (Q4);
   - a badge with the weight of a vertex's lightest edge to the tree: dashed
     while it can still drop, `7→5` on the step it does (Q5);
   - the priority queue as in Dijkstra, every item naming its edge, and the
     tree's edges with their running total (Q6, Q7);
   - rules, counters, the vertex table (Q9, Q12);
   - click a vertex: where it was discovered, again: where it joined; an edge:
     where it was first checked (Q12). */

import { state } from '../../state.js';
import { els } from '../../dom.js';
import { escapeHtml } from '../../utils.js';
import { setCaption, setLegend, showMessage, animMs } from '../kits/pointerKit.js';
import { hideOutTabsAll } from '../kits/shared.js';
import { graphView, dropGraphView, resetGraphView, drawGraph, drawRules, setHtml, pyVal } from '../kits/graphDraw.js';
import { miniTree } from './dijkstra.js';
import { analyse, frameAt, graphFound, NEEDS } from './primFacts.js';

const esc = (x) => escapeHtml(String(x));
const num = (x) => String(x).replace('-', '−');

const G = {
  id: 'prim',
  routeAround: true,
  undirected: true,
  narrow: 600,
  restLabel: 'not connected',
  badgeText: (t) => (t.from !== undefined ? `${num(t.from)}→${num(t.d)}` : `w=${num(t.d)}`),
  vertexTitle: (vx) => `${vx.key} — click: jump to where it was discovered, again: where it joined the tree`,
  jumpVertex: (out, oid) => {
    if (!out.jumps) return undefined;
    const d = out.jumps.disc.get(oid), s = out.jumps.serve.get(oid);
    return d !== undefined && state.idx !== d ? d : s;
  },
  // Either half of the edge may have been checked first.
  jumpEdge: (out, eid) => {
    if (!out.jumps) return undefined;
    const at = [eid, ...[...out.twin].filter(([, c]) => c === eid).map(([id]) => id)].map((id) => out.jumps.relax.get(id)).filter((x) => x !== undefined);
    return at.length ? Math.min(...at) : undefined;
  },
};

function queueHtml(out) {
  const parts = [];
  const h = out.heap;
  if (h) {
    const cells = h.items.map((x, k) => `<span class="bfs-qc${h.hl.has(k) ? ' dj-hl' : ''}" title="slot ${k}"><b>${esc(x.key)}</b><i>${esc(x.d)}</i><u>${esc(x.via)}</u></span>`).join('');
    const pop = h.popped ? `<span class="bfs-qsep"></span><span class="bfs-qc bfs-qc-served" title="left the queue"><b>${esc(h.popped.key)}</b><i>${esc(h.popped.d)}</i><u>served</u></span>` : '';
    parts.push(`<div class="bfs-qrow dj-hrow prim-hrow"><span class="bfs-qlabel"${h.index ? ` title="${esc(h.index)}"` : ''}>queue</span><span class="bfs-qcells">${cells || '<span class="bfs-qc bfs-qc-end"><b>&nbsp;</b><i>empty</i></span>'}${pop}</span>${miniTree(h)}<span class="bfs-qhint">vertex / key / its edge to the tree</span></div>`);
  }
  const t = out.tree;
  if (t) {
    const sum = t.items.map((e, n) => `<span class="bst-chip${n === t.items.length - 1 && !t.past ? ' bst-chip-new' : ''}">${esc(e.name)} <b>${esc(num(e.w))}</b></span>`).join(' + ');
    parts.push(`<div class="bfs-orow${t.past ? ' bfs-past' : ''}"><span class="bfs-qlabel">tree</span>${sum ? `${sum} = <b class="prim-total">${esc(num(t.total))}</b>` : '<span class="tp-cap-muted">no edges yet</span>'} <span class="tp-cap-muted">(${t.items.length} of ${t.need} edges)</span></div>`);
  }
  return parts.join('');
}

function tableHtml(out) {
  const S = out.schema;
  const cols = [S.visitedAttr && ['visited', S.visitedAttr], S.distAttr && ['distance', S.distAttr], S.prevAttr && ['previous', S.prevAttr]].filter(Boolean);
  const head = `<tr><th>vertex</th><th>${esc(S.edgesAttr)}</th>${cols.map(([, n]) => `<th>${esc(n)}</th>`).join('')}</tr>`;
  const rows = out.table.map((r) => {
    const chg = (f) => r.changed && (r.changed.has(f) || r.changed.has('row'));
    const c = (f) => (chg(f) ? ' class="bfs-chg"' : '');
    const edges = r.edges.map((e) => `<span class="bfs-ek${e.tree ? ' dfs-ek-tree' : ''}${e.checking ? ' bfs-ek-on' : ''}">${esc(e.key)}<sub>${esc(e.w)}</sub></span>`).join(' ');
    const cell = (f) => (f === 'distance' && chg(f) && typeof r.was === 'number' && typeof r.distance === 'number' ? `${esc(num(r.was))} → ${esc(num(r.distance))}` : esc(num(pyVal(r[f]))));
    return `<tr class="bfs-row-${r.state}"><td class="bfs-tk">${esc(r.key)}</td><td${c('edges')}>${edges || '<span class="tp-cap-muted">—</span>'}</td>${cols.map(([f]) => `<td${c(f)}>${cell(f)}</td>`).join('')}</tr>`;
  });
  return `<thead>${head}</thead><tbody>${rows.join('')}</tbody>`;
}

const LEGEND = [
  ['bfs-sw-plain', 'not discovered'],
  ['bfs-sw-queued dj-sw-tent', 'next to the tree (in the queue)'],
  ['bfs-sw-current', 'joining'],
  ['bfs-sw-served', 'in the tree'],
  ['bfs-sw-tree', 'tree edge'],
  ['prim-sw-cand', 'leaves the tree: best to its vertex'],
  ['prim-sw-cand2', 'leaves the tree: heavier or not checked yet'],
  ['bfs-sw-check', 'edge being checked'],
  ['kahn-sw-gone', 'would close a cycle'],
];

let cache = { steps: null, facts: null };
const facts = () => {
  if (cache.steps !== state.steps) cache = { steps: state.steps, facts: analyse(state.steps) };
  return cache.facts;
};
export const primFound = () => state.steps.length > 0 && graphFound(facts());

export function renderPrimPanel() {
  if (!state.steps.length) { hideOutTabsAll(state.dsaMode); return; }
  const F = facts();
  const tab = els.tabPrim;
  const body = els.primBody;
  const first = graphFound(F) ? F.first : -1;
  els.outTabs.hidden = false;
  els.outTitle.hidden = true;
  tab.hidden = false;
  if (!state.userTab && !state.primAnnounced && first >= 0 && state.idx >= first) {
    state.primAnnounced = true;
    state.outTab = 'prim';
  }
  els.tabOut.classList.toggle('active', state.outTab === 'out');
  tab.classList.toggle('active', state.outTab === 'prim');
  els.output.hidden = state.outTab !== 'out';
  body.hidden = state.outTab !== 'prim';
  if (state.outTab !== 'prim') return;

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
  const dot = '<span class="rt-dot">·</span>';
  v.strip.innerHTML = `
    <span class="tp-arr">${esc(out.schema.graphCls)} ${esc(out.graphName)}</span>
    ${out.fnName ? `<span class="tp-ptr${out.live ? '' : ' bst-op-last'}">${out.live ? '' : '<span class="tp-cap-muted">last: </span>'}${esc(out.fnName)}(${esc(out.startKey ?? '')})</span>` : ''}
    ${out.banner ? '<span class="tp-badge ht-badge-err">error</span>' : ''}
    ${c ? `<span class="bst-counters">joined <b>${c.joined}</b>/${c.n}${dot}edges checked <b>${c.checked}</b>${dot}improved <b>${c.improves}</b>${dot}heap swaps <b>${c.swaps}</b>${dot}queue <b>${c.qNow}</b> (peak ${c.qPeak})</span>`
    : `<span class="bst-counters">V <b>${out.model.verts.length}</b>${dot}E <b>${out.model.verts.reduce((s, x) => s + x.edges.length, 0) - out.twin.size}</b></span>`}`;
  drawRules(v, out.rules, out.banner);
  setCaption(v, out.caption);
  setHtml(v.queue, queueHtml(out));
  setHtml(v.table, tableHtml(out));
  drawGraph(v, out);
  setLegend(v, LEGEND);
}
