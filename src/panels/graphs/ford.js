/* ═══════════════ Ford-Fulkerson pane (2026-12-08 Ford-Fulkerson design) ═══════════════
   Draws the view model of panels/graphs/fordFacts.js; the SVG graph itself is
   kits/graphDraw.js, shared with the other graph panes:
   - every edge a pipe, as wide as its capacity, the blue inside as wide as its
     flow; it pulses when that changes (Q11, Q15);
   - the path green, the edge being checked amber, what led nowhere faded; a
     backward edge dashed purple inside its own pipe, against the arrow (Q12, Q13);
   - vertices as in the DFS pane, with what the path can carry there; on the
     sink what has arrived (Q4, Q14);
   - two strips: the path so far, and one cell per search (Q2, Q3);
   - a table of the edges: flow, capacity, room, what can be taken back (Q16);
   - the min cut red once a search finds no path, what it reached glowing (Q6);
   - click a search: its start; an edge or its row: its next change; a vertex: the
     next time a search enters it; a vertex of the path: where it was entered (Q17). */

import { state } from '../../state.js';
import { esc, sizeOf } from '../kits/graphDraw.js';
import * as facts from './fordFacts.js';

const next = (steps) => steps && (steps.find((s) => s > state.idx) ?? steps[0]);
const nextChange = (out, eid) => next(out.jumps.edge.get(eid));

const draw = {
  pipes: true,
  routeAround: true,
  loopAside: true,
  narrow: 700,
  colLabel: (c, out) => (!out.layout.sink ? `${c} edge${c === 1 ? '' : 's'}` : c === 0 ? 'source' : c === out.layout.levels - 1 ? 'sink' : `${c} edge${c === 1 ? '' : 's'}`),
  colNote: (out) => out.colNote,
  badgeText: (t) => t,
  vertexTitle: (vx) => `${vx.key} — click: jump to the next time a search enters it`,
  jumpVertex: (out, oid) => next(out.jumps.vertex.get(oid)),
  jumpEdge: nextChange,
  clicks: {
    '[data-call]': (out, el) => out.jumps.call.get(el.dataset.call),
    '[data-search]': (out, el) => Number(el.dataset.search),
    '[data-edge]': (out, el) => nextChange(out, el.dataset.edge),
  },
};

// state → [look (the strip cells of Kruskal's pane), sign, words]
const SEARCH = { now: ['now', '▲', 'searching'], taken: ['taken', '✓', 'found a path'], none: ['skip', '✗', 'no path left'] };

function pathStrip(p) {
  const chip = (x) => (x.fold ? `<span class="dfs-fold">… ${x.fold} more …</span>`
    : `<button type="button" class="dfs-fr ff-chip${x.top ? ' dfs-fr-top' : ''}" data-call="${esc(x.id)}" title="the path can carry ${esc(x.can)} up to ${esc(x.key)} — click: where it was entered"><b>${esc(x.key)}</b><i>${esc(x.can)}</i></button>`);
  const html = p.items.map((x, k) => `${k ? `<span class="dfs-sep${x.back ? ' ff-back' : ''}${x.tight ? ' ff-tight' : ''}"${x.hop ? ` title="${esc(x.hop)}${x.tight ? ', the tightest edge' : ''}"` : ''}>${x.back ? '~›' : '›'}</span>` : ''}${chip(x)}`).join('');
  return `<div class="bfs-qrow dfs-srow"><span class="bfs-qlabel">path</span><span class="dfs-stack">${html || `<span class="tp-cap-muted">${p.none ? 'none left' : 'not started'}</span>`}</span><span class="bfs-qhint">${esc(p.can)}</span></div>`;
}

function strips(out) {
  if (!out.searches) return '';
  const { items, flow, past } = out.searches;
  const cells = items.map((x) => {
    const [look, sign, words] = SEARCH[x.state];
    return `<button type="button" class="bfs-qc kr-cell kr-cell-${look}" data-search="${x.first}" title="search ${x.n}: ${words}"><b>${x.n}</b><i>${x.state === 'taken' ? `+${esc(facts.fmt(x.add))}` : x.state === 'none' ? 'none' : '…'}</i><u>${sign}</u></button>`;
  }).join('');
  const row = `<div class="bfs-qrow kr-strip${past ? ' bfs-past' : ''}"><span class="bfs-qlabel">searches</span><span class="bfs-qcells">${cells || '<span class="tp-cap-muted">none yet</span>'}</span><span class="bfs-qhint">flow ${esc(flow)}</span></div>`;
  return (out.pathRow ? pathStrip(out.pathRow) : '') + row;
}

function side(out) {
  if (!out.table.length) return '<div class="tp-cap-muted">No edges yet.</div>';
  const rows = out.table.map((r) => {
    const cls = [r.look ? 'ff-look' : '', r.inCut ? 'ff-incut' : ''].join(' ').trim();
    return `<tr class="${cls}" data-edge="${esc(r.id)}"><td><button type="button">${esc(r.u)} → ${esc(r.v)}</button></td>`
      + `<td class="${r.changed ? 'ff-new' : ''}">${esc(r.flow)}${r.delta ? ` <i class="ff-${r.delta.startsWith('+') ? 'up' : 'down'}">${esc(r.delta)}</i>` : ''}</td><td>${esc(r.cap)}</td>`
      + `<td class="${r.look === 'room' ? 'ff-t' : ''}">${r.full ? '<span class="ff-none">full</span>' : esc(r.room)}</td>`
      + `<td class="${[r.look === 'takes' ? 'ff-t ff-tb' : '', r.odd ? 'ff-odd' : ''].join(' ').trim()}"${r.odd ? ` title="should be ${esc(r.flow)}, what the edge carries"` : ''}>${r.takes === '0' ? '<span class="ff-none">0</span>' : esc(r.takes)}</td></tr>`;
  }).join('');
  return `<table class="bfs-table"><thead><tr><th scope="col">edge</th><th scope="col">flow</th><th scope="col">capacity</th><th scope="col">room</th><th scope="col">can be taken&nbsp;back</th></tr></thead><tbody>${rows}</tbody></table>`;
}

const legend = [
  ['ff-sw-pipe', 'pipe: width = capacity, blue = flow'],
  ['bfs-sw-queued', 'on the path'],
  ['bfs-sw-served', 'dead end in this search'],
  ['bfs-sw-start', 'source'],
  ['ff-sw-sink', 'sink'],
  ['bfs-sw-check', 'being checked'],
  ['bfs-sw-tree', 'path'],
  ['ff-sw-undo', 'path that takes flow back'],
  ['ff-sw-lost', 'led nowhere'],
  ['ff-sw-cut', 'min cut'],
];

const call = (out) => [out.fnName && `${esc(out.fnName)}(${out.args.map(esc).join(', ')})`, out.live];

function counters(out) {
  const c = out.counters;
  return [c && [`flow <b>${esc(c.flow)}</b>`, `searches <b>${c.searches}</b>`, `edges checked <b>${c.checks}</b>`], sizeOf(out)];
}

export default { facts, draw, legend, call, counters, strips, side, cls: 'graph-bold-weights graph-small-rules' };
