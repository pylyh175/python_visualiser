/* ═══════════════ Bellman-Ford pane (2026-12-07 Bellman-Ford design) ═══════════════
   Draws the view model of panels/graphs/bellmanFacts.js; the SVG graph itself is
   kits/graphDraw.js, shared with the other graph panes:
   - columns by the number of edges on the cheapest path: column k is sure to be
     right after round k (Q2);
   - the edge being checked amber, the pred of every vertex green, the edge just
     replaced dashed; badges dashed until the run is over (Q5);
   - two strips: the rounds with their changes, and the edges in the order the
     code checks them, marked ✓ ✗ – as the round goes on (Q4);
   - the costs after every round as a table, with the preds (Q3);
   - a negative cycle red as soon as the preds go round in a circle (Q8);
   - click a round: its start; an edge: its next check; a vertex or a cell of the
     row in progress: its next change; an older cell: where it was set (Q11). */

import { state } from '../../state.js';
import { esc, sizeOf } from '../kits/graphDraw.js';
import * as facts from './bellmanFacts.js';

const next = (steps) => steps && (steps.find((s) => s > state.idx) ?? steps[0]);
const changes = (out, oid) => out.jumps?.change.get(oid) || [];
const nextChange = (out, oid) => next(changes(out, oid).map((x) => x.i));
const nextCheck = (out, eid) => next(out.jumps?.edge.get(eid));

const draw = {
  routeAround: true,
  loopAside: true,
  narrow: 860,
  colLabel: (c) => (c ? `${c} edge${c > 1 ? 's' : ''}` : 'source'),
  colNote: (out) => out.colNote,
  badgeText: (t) => (t.from !== null ? `${t.from}→${t.d}` : `d=${t.d}`),
  vertexTitle: (vx) => `${vx.key} — click: jump to its next change`,
  jumpVertex: nextChange,
  jumpEdge: nextCheck,
  clicks: {
    '[data-round]': (out, el) => (el.dataset.round === 'check' ? out.jumps?.final : out.jumps?.round.get(Number(el.dataset.round))),
    '[data-edge]': (out, el) => nextCheck(out, el.dataset.edge),
    '[data-cell]': (out, el) => {
      const [k, oid] = [el.dataset.cell.split('|')[0], el.dataset.cell.slice(el.dataset.cell.indexOf('|') + 1)];
      return k === 'now' ? nextChange(out, oid) : changes(out, oid).filter((x) => x.k <= Number(k)).pop()?.i;
    },
  },
};

// state → [look (the strip cells of Kruskal's pane), sign, words]
const ROUND = {
  wait: ['wait', '', 'not yet'], now: ['now', '▲', 'in progress'], taken: ['taken', '✓', 'done'], rest: ['rest', '', 'not needed'], bad: ['bad', '✗', 'an edge still helped'],
};
const EDGE = {
  wait: ['wait', '', 'not checked yet'], now: ['now', '▲', 'being checked'], yes: ['taken', '✓', 'it helped'], no: ['skip', '✗', 'no help'], far: ['rest', '–', 'its start is not reached'], bad: ['bad', '✗', 'it still helps'],
};
const cell = ([look, sign, words], attr, title, main, sub) => `<button type="button" class="bfs-qc kr-cell kr-cell-${look}" ${attr} title="${esc(title)}: ${words}"><b>${esc(main)}</b><i>${esc(sub)}</i><u>${sign}</u></button>`;

function strips(out) {
  if (!out.rounds) return '';
  const { items, past } = out.rounds;
  const row = (label, cells, hint) => `<div class="bfs-qrow kr-strip${past ? ' bfs-past' : ''}"><span class="bfs-qlabel">${label}</span><span class="bfs-qcells">${cells}</span><span class="bfs-qhint">${hint}</span></div>`;
  const rounds = items.map((x) => cell(ROUND[x.state], `data-round="${x.id}"`, x.id === 'check' ? 'last check' : `round ${x.id}`, x.id, x.n === null ? '·' : `+${x.n}`)).join('');
  const edges = out.edges.map((e) => cell(EDGE[e.state], `data-edge="${esc(e.id)}"`, `${e.u} → ${e.v}`, `${e.u}→${e.v}`, e.w)).join('');
  return row('rounds', rounds, '+n = changes') + row('edges', edges, '✓ helped · ✗ no help · – start not reached');
}

// A cell whose vertex changes somewhere in the run is a button.
function side(out) {
  const t = out.table;
  if (!t) return '<div class="tp-cap-muted">The table has not been created yet.</div>';
  const td = (c) => `<td class="${c.cls}" title="${esc(c.title)}">${c.txt ? `<button type="button" data-cell="${esc(c.id)}">${esc(c.txt)}</button>` : ''}</td>`;
  const tr = (r, cls) => `<tr class="${cls}"><th scope="row">${esc(r.label)}</th>${r.cells.map(td).join('')}</tr>`;
  return `<table class="bfs-table"><thead><tr><th scope="col">${esc(t.name)}</th>${t.keys.map((k) => `<th scope="col">${esc(k)}</th>`).join('')}</tr></thead><tbody>${t.rows.map((r) => tr(r, r.live ? 'bl-live' : '')).join('')}${t.pred ? tr(t.pred, 'bl-pred') : ''}</tbody></table>`;
}

const legend = [
  ['bl-sw-reached', 'reached, can still drop'],
  ['bl-sw-sure', 'final'],
  ['bl-sw-check', 'being checked'],
  ['bl-sw-pred', 'pred'],
  ['bl-sw-old', 'just replaced'],
  ['bl-sw-new', 'changed'],
];

function counters(out) {
  const c = out.counters;
  return [c ? [`round <b>${c.round}</b>/${c.of}`, `checks <b>${c.checks}</b>`, `improved <b>${c.improved}</b>`] : sizeOf(out)];
}

export default { facts, draw, legend, counters, strips, side, cls: 'graph-bold-weights graph-small-rules' };
