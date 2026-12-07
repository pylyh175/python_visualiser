/* ═══════════════ Kruskal pane (2026-12-07 Kruskal design) ═══════════════
   Draws the view model of panels/graphs/kruskalFacts.js; the SVG graph itself
   is kits/graphDraw.js, shared with the other graph panes:
   - the graph as in Prim: undirected, one plain line per edge (Q2);
   - every tree of the forest in a colour of its own, two becoming one when
     an edge joins them (Q3); taken edges green, skipped ones faint dots, the
     cycle a skipped edge would close red, edges never needed faint dashes (Q4);
   - all edges in sorted order, marked as Kruskal walks along them (Q5), and
     the running total (Q7);
   - at the side the union-find: parent links as small trees in the same
     colours, with the climb of a find and the link that moved lit (Q6);
   - click an edge (or its cell): where it was checked; a vertex: where it
     first joined another (Q11). */

import { state } from '../../state.js';
import { els } from '../../dom.js';
import { escapeHtml } from '../../utils.js';
import { setCaption, setLegend, showMessage, animMs } from '../kits/pointerKit.js';
import { hideOutTabsAll } from '../kits/shared.js';
import { graphView, dropGraphView, resetGraphView, drawGraph, drawRules, setHtml } from '../kits/graphDraw.js';
import { analyse, frameAt, graphFound, NEEDS } from './kruskalFacts.js';

const esc = (x) => escapeHtml(String(x));

const G = {
  id: 'kruskal',
  routeAround: true,
  undirected: true,
  narrow: 600,
  restLabel: 'not connected',
  badgeText: (t) => t.txt,
  vertexTitle: (vx) => `${vx.key} — click: jump to where it first joined another vertex`,
  jumpVertex: (out, oid) => out.jumps?.vertex.get(oid),
  jumpEdge: (out, eid) => out.jumps?.edge.get(eid),
};

const STATE = { wait: ['', 'waiting'], now: ['▲', 'being checked'], taken: ['✓', 'taken'], skip: ['✗', 'skipped: would close a cycle'], rest: ['', 'never needed'] };

function stripHtml(out) {
  const cells = out.strip.items.map((x) => `<button type="button" class="bfs-qc kr-cell kr-cell-${x.state}" data-cell="${esc(x.id)}" title="${esc(x.name)}, weight ${esc(x.w)}: ${STATE[x.state][1]}"><b>${esc(x.name)}</b><i>${esc(x.w)}</i><u>${STATE[x.state][0]}</u></button>`).join('');
  const parts = [`<div class="bfs-qrow kr-strip"><span class="bfs-qlabel">edges</span><span class="bfs-qcells">${cells || '<span class="tp-cap-muted">none yet</span>'}</span>${cells ? `<span class="bfs-qhint">${out.strip.sorted ? 'sorted' : 'as added'}</span>` : ''}</div>`];
  const t = out.total;
  if (t) parts.push(`<div class="bfs-orow${t.past ? ' bfs-past' : ''}"><span class="bfs-qlabel">taken</span>${t.ws.length ? `${t.ws.map((w, k) => `<span class="bst-chip${k === t.ws.length - 1 && !t.past ? ' bst-chip-new' : ''}">${esc(w)}</span>`).join(' + ')} = <b class="prim-total">${esc(t.sum)}</b>` : '<span class="tp-cap-muted">no edges yet</span>'} <span class="tp-cap-muted">(${t.n} of ${t.need} edges, ${t.trees} ${t.trees === 1 ? 'tree' : 'trees'} left)</span></div>`);
  return parts.join('');
}

// The union-find's parent links as small trees, roots on top (Q6).
const UX = 31, UY = 40, UR = 11, UTOP = 28;
function ufHtml(U) {
  if (!U) return '<div class="tp-cap-muted">The union-find has not been created yet.</div>';
  const by = new Map(U.nodes.map((n) => [n.o, n]));
  const kids = new Map();
  for (const n of U.nodes) if (n.parent !== n.o && by.has(n.parent)) kids.set(n.parent, (kids.get(n.parent) || []).concat(n.o));
  const pos = new Map();
  let x = 0, deep = 0;
  const put = (o, d) => {
    if (pos.has(o)) return;
    pos.set(o, null);
    deep = Math.max(deep, d);
    const ks = (kids.get(o) || []).filter((c) => !pos.has(c));
    for (const c of ks) put(c, d + 1);
    if (!ks.length) x += UX;
    const at = ks.length ? (pos.get(ks[0]).x + pos.get(ks[ks.length - 1]).x) / 2 : x - UX / 2;
    pos.set(o, { x: at, y: UTOP + d * UY });
  };
  // Roots first; anything left over hangs in a loop of links (wrong code).
  for (const n of [...U.nodes.filter((r) => r.parent === r.o), ...U.nodes]) put(n.o, 0);
  const mv = U.moved;
  const line = (o, to, cls) => {
    const a = pos.get(o), z = pos.get(to), l = Math.hypot(z.x - a.x, z.y - a.y) || 1;
    const ux = (z.x - a.x) / l, uy = (z.y - a.y) / l;
    return `<line class="kr-link ${cls}" x1="${a.x + ux * UR}" y1="${a.y + uy * UR}" x2="${z.x - ux * (UR + 2)}" y2="${z.y - uy * (UR + 2)}"${cls === 'kr-link-old' ? '' : ` marker-end="url(#krLink${cls ? '-new' : ''})"`}/>`;
  };
  const lines = U.nodes.filter((n) => n.parent !== n.o && by.has(n.parent)).map((n) => line(n.o, n.parent, mv && mv.key === n.o ? 'kr-link-new' : ''));
  if (mv && mv.from !== mv.key && by.has(mv.from)) lines.unshift(line(mv.key, mv.from, 'kr-link-old'));
  const nodes = U.nodes.map((n) => {
    const p = pos.get(n.o), root = n.parent === n.o;
    const label = n.key.length > 3 ? `${n.key.slice(0, 2)}…` : n.key;
    return `<g class="kr-node${n.color === undefined ? '' : ` kr-c${n.color}`}${U.lit.has(n.o) ? ' kr-lit' : ''}" transform="translate(${p.x},${p.y})"><circle r="${UR}"/><text text-anchor="middle" y="4">${esc(label)}</text>${root && n.rank !== undefined ? `<text class="kr-rank" text-anchor="middle" y="-16">${esc(U.names.rank[0])}=${esc(n.rank)}</text>` : ''}</g>`;
  });
  const head = (id, cls) => `<marker id="${id}" viewBox="0 0 10 10" refX="9" refY="5" markerUnits="userSpaceOnUse" markerWidth="7" markerHeight="7" orient="auto"><path d="M0 0 L10 5 L0 10 z" class="${cls}"/></marker>`;
  const H = UTOP + deep * UY + UR + 4;
  const said = U.nodes.filter((n) => n.parent !== n.o).map((n) => `${n.key} under ${by.get(n.parent)?.key ?? '?'}`).join(', ');
  return `<div class="kr-title">union-find <span class="tp-cap-muted">(${esc(U.names.parent)} links, not graph edges${U.names.rank ? `; ${esc(U.names.rank[0])} = ${esc(U.names.rank)}` : ''})</span></div><svg class="kr-uf-svg" viewBox="0 0 ${x} ${H}" width="${x}" height="${H}" role="img" aria-label="union-find: ${esc(said || 'every vertex is its own root')}"><defs>${head('krLink', 'kr-head')}${head('krLink-new', 'kr-head-new')}</defs>${lines.join('')}${nodes.join('')}</svg>`;
}

function tableHtml(U) {
  if (!U) return '';
  const by = new Map(U.nodes.map((n) => [n.o, n.key]));
  const row = (name, cell) => `<tr><th scope="row">${esc(name)}</th>${U.nodes.map(cell).join('')}</tr>`;
  const td = (txt, on, dim) => `<td class="${on ? 'bfs-chg' : ''}${dim ? ' kr-dim' : ''}">${esc(txt)}</td>`;
  return `<tbody>${row('vertex', (n) => `<td class="bfs-tk">${esc(n.key)}</td>`)}${row(U.names.parent, (n) => td(by.get(n.parent) ?? '?', n.pNew, n.parent === n.o))}${U.names.rank ? row(U.names.rank, (n) => td(n.rank ?? '', n.rNew, n.parent !== n.o)) : ''}</tbody>`;
}

const LEGEND = [
  ['bfs-sw-plain', 'alone'],
  ['kr-sw-tree', 'one colour = one tree'],
  ['bfs-sw-check', 'edge being checked'],
  ['bfs-sw-tree', 'taken'],
  ['kr-sw-cycle', 'the cycle it would close'],
  ['kahn-sw-gone', 'skipped'],
  ['kr-sw-rest', 'never needed'],
];

let cache = { steps: null, facts: null };
const facts = () => {
  if (cache.steps !== state.steps) cache = { steps: state.steps, facts: analyse(state.steps) };
  return cache.facts;
};
export const kruskalFound = () => state.steps.length > 0 && graphFound(facts());

export function renderKruskalPanel() {
  if (!state.steps.length) { hideOutTabsAll(state.dsaMode); return; }
  const F = facts();
  const tab = els.tabKruskal;
  const body = els.kruskalBody;
  const first = graphFound(F) ? F.first : -1;
  els.outTabs.hidden = false;
  els.outTitle.hidden = true;
  tab.hidden = false;
  if (!state.userTab && !state.kruskalAnnounced && first >= 0 && state.idx >= first) {
    state.kruskalAnnounced = true;
    state.outTab = 'kruskal';
  }
  els.tabOut.classList.toggle('active', state.outTab === 'out');
  tab.classList.toggle('active', state.outTab === 'kruskal');
  els.output.hidden = state.outTab !== 'out';
  body.hidden = state.outTab !== 'kruskal';
  if (state.outTab !== 'kruskal') return;

  const out = first >= 0 && state.idx >= first ? frameAt(F, state.idx) : null;
  if (!out) {
    dropGraphView(body);
    showMessage(body, first < 0 ? NEEDS : 'The graph has not been created yet.', 'Use Prev/Next to navigate.');
    return;
  }
  const v = graphView(body, G);
  if (!v.uf) {
    v.uf = document.createElement('div');
    v.uf.className = 'kr-uf';
    v.table.before(v.uf);
    v.queue.addEventListener('click', (e) => {
      const cell = e.target.closest('[data-cell]');
      const to = cell && v.lastModel && G.jumpEdge(v.lastModel, cell.dataset.cell);
      if (to !== null && to !== undefined) document.dispatchEvent(new CustomEvent('viz:goto', { detail: to }));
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
    ${c ? `<span class="bst-counters">edges checked <b>${c.checked}</b>/${c.edges}${dot}taken <b>${c.taken}</b>${dot}skipped <b>${c.skipped}</b>${dot}<span title="parent links followed by find">find climbs <b>${c.climbs}</b></span>${dot}<span title="links moved straight to the root">compressed <b>${c.compressed}</b></span></span>`
    : `<span class="bst-counters">V <b>${out.model.verts.length}</b>${dot}E <b>${out.model.edges.length}</b></span>`}`;
  drawRules(v, out.rules, out.banner);
  setCaption(v, out.caption);
  setHtml(v.queue, stripHtml(out));
  setHtml(v.uf, ufHtml(out.uf));
  v.uf.classList.toggle('bfs-past', !!out.uf && out.uf.past);
  setHtml(v.table, tableHtml(out.uf));
  drawGraph(v, out);
  setLegend(v, LEGEND);
}
