/* ═══════════════ Floyd-Warshall pane (2026-12-07 Floyd-Warshall design) ═══════════════
   Draws the view model of panels/graphs/floydFacts.js; the SVG graph itself is
   kits/graphDraw.js, shared with the other graph panes:
   - the graph: the detour's first half blue, its second half purple, the best
     way so far dashed; k ringed, the stops already allowed teal (Q4);
   - the rounds, one per k, with how many cells each changed (Q5);
   - at the side the code's two tables, dist and next_hop (Q2): row and column
     k shaded, the two halves in the colours of the graph, the cell in question
     amber, green once it has changed (Q3);
   - a negative cycle red, in the graph and on the diagonal (Q8);
   - click a round or a vertex: its round; a cell: its next change; an edge:
     where it enters the table (Q11). */

import { state } from '../../state.js';
import { els } from '../../dom.js';
import { escapeHtml } from '../../utils.js';
import { setCaption, setLegend, showMessage, animMs } from '../kits/pointerKit.js';
import { hideOutTabsAll } from '../kits/shared.js';
import { graphView, dropGraphView, resetGraphView, drawGraph, drawRules, setHtml } from '../kits/graphDraw.js';
import { analyse, frameAt, graphFound, NEEDS } from './floydFacts.js';

const esc = (x) => escapeHtml(String(x));

const G = {
  id: 'fw',
  routeAround: true,
  loopAside: true,
  narrow: 600,
  restLabel: 'not connected',
  badgeText: (t) => t.txt,
  vertexTitle: (vx) => `${vx.key} — click: jump to the round that allows it as a stop`,
  jumpVertex: (out, oid) => out.jumps?.round.get(oid),
  jumpEdge: (out, eid) => out.jumps?.edge.get(eid),
};

const STATE = { wait: ['', 'not yet'], now: ['▲', 'in progress'], taken: ['✓', 'done'] };

function stripHtml(s) {
  if (!s) return '';
  const cells = s.items.map((x) => `<button type="button" class="bfs-qc kr-cell kr-cell-${x.state}" data-round="${esc(x.id)}" title="round ${esc(s.name)} = ${esc(x.key)}: ${STATE[x.state][1]}${x.n === undefined ? '' : `, cells changed: ${x.n}`}"><b>${esc(x.key)}</b><i>${x.n === undefined ? '·' : `+${x.n}`}</i><u>${STATE[x.state][0]}</u></button>`).join('');
  const hint = s.over ? '+n = cells changed' : s.stops.length ? `stops allowed: ${s.stops.join(' ')}` : 'stops allowed: none yet';
  return `<div class="bfs-qrow kr-strip${s.past ? ' bfs-past' : ''}"><span class="bfs-qlabel">rounds ${esc(s.name)}</span><span class="bfs-qcells">${cells}</span><span class="bfs-qhint">${esc(hint)}</span></div>`;
}

// A cell that changes somewhere in the run is a button: click for its next change.
function tableHtml(t, keys, jumps) {
  if (!t) return '';
  const td = (c) => `<td class="${c.cls}" title="${esc(c.title)}">${jumps && jumps.cell.has(c.id) ? `<button type="button" data-cell="${esc(c.id)}">${esc(c.txt)}</button>` : esc(c.txt)}</td>`;
  return `<caption>${esc(t.name)} <span class="tp-cap-muted">${esc(t.note)}</span></caption><thead><tr><th></th>${keys.map((k) => `<th scope="col">${esc(k)}</th>`).join('')}</tr></thead><tbody>${t.rows.map((r) => `<tr><th scope="row">${esc(r.key)}</th>${r.cells.map(td).join('')}</tr>`).join('')}</tbody>`;
}

const LEGEND = [
  ['fw-sw-k', 'k, the stop'],
  ['fw-sw-stop', 'earlier stop'],
  ['fw-sw-a', 'u → k'],
  ['fw-sw-z', 'k → v'],
  ['fw-sw-cur', 'best so far'],
  ['fw-sw-t', 'in question'],
  ['fw-sw-new', 'changed'],
];

let cache = { steps: null, facts: null };
const facts = () => {
  if (cache.steps !== state.steps) cache = { steps: state.steps, facts: analyse(state.steps) };
  return cache.facts;
};
export const floydFound = () => state.steps.length > 0 && graphFound(facts());

const goto = (step) => { if (step !== null && step !== undefined) document.dispatchEvent(new CustomEvent('viz:goto', { detail: step })); };

export function renderFloydPanel() {
  if (!state.steps.length) { hideOutTabsAll(state.dsaMode); return; }
  const F = facts();
  const tab = els.tabFloyd;
  const body = els.floydBody;
  const first = graphFound(F) ? F.first : -1;
  els.outTabs.hidden = false;
  els.outTitle.hidden = true;
  tab.hidden = false;
  if (!state.userTab && !state.floydAnnounced && first >= 0 && state.idx >= first) {
    state.floydAnnounced = true;
    state.outTab = 'floyd';
  }
  els.tabOut.classList.toggle('active', state.outTab === 'out');
  tab.classList.toggle('active', state.outTab === 'floyd');
  els.output.hidden = state.outTab !== 'out';
  body.hidden = state.outTab !== 'floyd';
  if (state.outTab !== 'floyd') return;

  const out = first >= 0 && state.idx >= first ? frameAt(F, state.idx) : null;
  if (!out) {
    dropGraphView(body);
    showMessage(body, first < 0 ? NEEDS : 'The graph has not been created yet.', 'Use Prev/Next to navigate.');
    return;
  }
  const v = graphView(body, G);
  if (!v.next) {
    v.side = v.table.parentElement;
    v.empty = document.createElement('div');
    v.empty.className = 'tp-cap-muted';
    v.empty.textContent = 'The table has not been created yet.';
    v.next = document.createElement('table');
    v.next.className = 'bfs-table';
    v.side.append(v.next, v.empty);
    v.queue.addEventListener('click', (e) => {
      const chip = e.target.closest('[data-round]');
      if (chip && v.lastModel) goto(G.jumpVertex(v.lastModel, chip.dataset.round));
    });
    v.side.addEventListener('click', (e) => {
      const c = e.target.closest('[data-cell]');
      const steps = c && v.lastModel?.jumps?.cell.get(c.dataset.cell);
      if (steps) goto(steps.find((s) => s > state.idx) ?? steps[0]);
    });
  }
  resetGraphView(v, state.steps);
  body.style.setProperty('--tp-anim', `${animMs()}ms`);

  const c = out.counters;
  const dot = '<span class="rt-dot">·</span>';
  v.strip.innerHTML = `
    <span class="tp-arr">${esc(out.schema.graphCls)} ${esc(out.graphName)}</span>
    ${out.fnName ? `<span class="tp-ptr${out.live ? '' : ' bst-op-last'}">${out.live ? '' : '<span class="tp-cap-muted">last: </span>'}${esc(out.fnName)}()</span>` : ''}
    ${out.banner ? '<span class="tp-badge ht-badge-err">error</span>' : ''}
    <span class="bst-counters">${c ? `checks <b>${c.checks}</b>/${c.total}${dot}improved <b>${c.improved}</b>` : `V <b>${out.model.verts.length}</b>${dot}E <b>${out.model.edges.length}</b>`}</span>`;
  drawRules(v, out.rules, out.banner);
  setCaption(v, out.caption);
  setHtml(v.queue, stripHtml(out.strip));
  const t = out.tables;
  v.empty.hidden = !!t;
  v.next.hidden = !t || !t.n;
  setHtml(v.table, t ? tableHtml({ ...t.d, note: 'row = from, column = to' }, t.keys, out.jumps) : '');
  setHtml(v.next, t ? tableHtml(t.n && { ...t.n, note: 'where to go first' }, t.keys, out.jumps) : '');
  drawGraph(v, out);
  setLegend(v, LEGEND);
}
