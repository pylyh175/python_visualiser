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
import { esc, sizeOf } from '../kits/graphDraw.js';
import * as facts from './floydFacts.js';

const draw = {
  routeAround: true,
  loopAside: true,
  narrow: 600,
  restLabel: 'not connected',
  badgeText: (t) => t.txt,
  vertexTitle: (vx) => `${vx.key} — click: jump to the round that allows it as a stop`,
  jumpVertex: (out, oid) => out.jumps?.round.get(oid),
  jumpEdge: (out, eid) => out.jumps?.edge.get(eid),
  clicks: {
    '[data-round]': (out, el) => out.jumps?.round.get(el.dataset.round),
    '[data-cell]': (out, el) => {
      const steps = out.jumps?.cell.get(el.dataset.cell);
      return steps && (steps.find((s) => s > state.idx) ?? steps[0]);
    },
  },
};

const STATE = { wait: ['', 'not yet'], now: ['▲', 'in progress'], taken: ['✓', 'done'] };

function strips(out) {
  const s = out.strip;
  if (!s) return '';
  const cells = s.items.map((x) => `<button type="button" class="bfs-qc kr-cell kr-cell-${x.state}" data-round="${esc(x.id)}" title="round ${esc(s.name)} = ${esc(x.key)}: ${STATE[x.state][1]}${x.n === undefined ? '' : `, cells changed: ${x.n}`}"><b>${esc(x.key)}</b><i>${x.n === undefined ? '·' : `+${x.n}`}</i><u>${STATE[x.state][0]}</u></button>`).join('');
  const hint = s.over ? '+n = cells changed' : s.stops.length ? `stops allowed: ${s.stops.join(' ')}` : 'stops allowed: none yet';
  return `<div class="bfs-qrow kr-strip${s.past ? ' bfs-past' : ''}"><span class="bfs-qlabel">rounds ${esc(s.name)}</span><span class="bfs-qcells">${cells}</span><span class="bfs-qhint">${esc(hint)}</span></div>`;
}

// A cell that changes somewhere in the run is a button: click for its next change.
function tableHtml(t, keys, jumps) {
  if (!t) return '';
  const td = (c) => `<td class="${c.cls}" title="${esc(c.title)}">${jumps && jumps.cell.has(c.id) ? `<button type="button" data-cell="${esc(c.id)}">${esc(c.txt)}</button>` : esc(c.txt)}</td>`;
  return `<table class="bfs-table"><caption>${esc(t.name)} <span class="tp-cap-muted">${esc(t.note)}</span></caption><thead><tr><th></th>${keys.map((k) => `<th scope="col">${esc(k)}</th>`).join('')}</tr></thead><tbody>${t.rows.map((r) => `<tr><th scope="row">${esc(r.key)}</th>${r.cells.map(td).join('')}</tr>`).join('')}</tbody></table>`;
}

const legend = [
  ['fw-sw-k', 'k, the stop'],
  ['fw-sw-stop', 'earlier stop'],
  ['fw-sw-a', 'u → k'],
  ['fw-sw-z', 'k → v'],
  ['fw-sw-cur', 'best so far'],
  ['fw-sw-t', 'in question'],
  ['fw-sw-new', 'changed'],
];

function counters(out) {
  const c = out.counters;
  return [c ? [`checks <b>${c.checks}</b>/${c.total}`, `improved <b>${c.improved}</b>`] : sizeOf(out)];
}

function side(out) {
  const t = out.tables;
  if (!t) return '<div class="tp-cap-muted">The table has not been created yet.</div>';
  return tableHtml({ ...t.d, note: 'row = from, column = to' }, t.keys, out.jumps) + tableHtml(t.n && { ...t.n, note: 'where to go first' }, t.keys, out.jumps);
}

export default { facts, draw, legend, counters, strips, side, cls: 'graph-bold-weights graph-small-rules' };
