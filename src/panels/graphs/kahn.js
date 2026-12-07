/* ═══════════════ Kahn pane (2026-12-07 Kahn design) ═══════════════
   Draws the view model of panels/graphs/kahnFacts.js; the SVG graph itself is
   kits/graphDraw.js, shared with the other graph panes:
   - columns by level (the longest chain before a vertex), fixed by the first
     sort, so every arrow points right until an edge closes a cycle (Q2);
   - vertices waiting / ready / being served / placed / stuck, with a badge:
     what is left to wait for (`2→1` on the step it drops), then `#3`, its
     place in the order; a removed edge fades to dots (Q3–Q5);
   - the queue strip, and the order as a line of vertices with the edges as
     arcs: forward above the line, backward (invalid) red below it (Q7);
   - the cycle in red when the queue runs dry, rules, counters, the vertex
     table with "waits for" (Q9–Q11);
   - click a vertex: where it became ready, again: where it was served; an
     edge: where it was removed (Q13). */

import { state } from '../../state.js';
import { els } from '../../dom.js';
import { escapeHtml } from '../../utils.js';
import { setCaption, setLegend, showMessage, animMs } from '../kits/pointerKit.js';
import { hideOutTabsAll } from '../kits/shared.js';
import { graphView, dropGraphView, resetGraphView, drawGraph, drawRules, setHtml, pyVal } from '../kits/graphDraw.js';
import { analyse, frameAt, graphFound, NEEDS } from './kahnFacts.js';

const esc = (x) => escapeHtml(String(x));
const isNum = (x) => typeof x === 'number';

const G = {
  id: 'kahn',
  routeAround: true,
  narrow: 600,
  restLabel: 'on or after a cycle',
  colLabel: (c) => `level ${c}`,
  colNote: () => 'columns: longest chain of vertices that must come before',
  badgeText: (t) => (t.at ? `#${t.at}` : isNum(t.from) ? `${t.from}→${t.d}` : `in ${t.d}`),
  vertexTitle: (vx) => `${vx.key} — click: jump to where it became ready, again: where it was served`,
  jumpVertex: (out, oid) => {
    if (!out.jumps) return undefined;
    const r = out.jumps.ready.get(oid), s = out.jumps.serve.get(oid);
    return r !== undefined && state.idx !== r ? r : s;
  },
  jumpEdge: (out, eid) => (out.jumps ? out.jumps.remove.get(eid) : undefined),
};

function queueHtml(qd) {
  const cells = qd.items.map((it, k) => {
    const front = k === qd.front;
    return `<span class="bfs-qc${it.served ? ' bfs-qc-served' : ''}${it.dup ? ' bfs-qc-dup' : ''}" title="${it.served ? 'served' : 'ready'}${it.dup ? ' — in the queue twice' : ''}"><b>${esc(it.key)}</b>${front ? `<u>▲ ${esc(qd.frontName)}</u>` : ''}</span>`;
  });
  if (qd.front !== null && qd.front >= qd.items.length) cells.push(`<span class="bfs-qc bfs-qc-end"><b>&nbsp;</b><u>▲ ${esc(qd.frontName || '')} (empty)</u></span>`);
  return `<div class="bfs-qrow"><span class="bfs-qlabel">${esc(qd.name)}</span><span class="bfs-qcells">${cells.join('') || '<span class="tp-cap-muted">[] (empty)</span>'}</span></div>`;
}

// The order as a line: a slot per vertex, an arc per edge (Q7).
const SP = 40, SR = 11;
const rise = (span) => Math.min(30, 4 + 4 * span);
function lineHtml(L) {
  const past = L.past ? ' bfs-past' : '';
  const low = Math.max(0, ...L.arcs.filter((x) => x.a > x.z).map((x) => rise(x.a - x.z)));
  const label = `<span class="bfs-qlabel" style="margin-bottom:${low + 6}px">${esc(L.name)}</span>`;
  if (L.chips) return `<div class="bfs-orow${past}">${label}[${L.keys.map((x) => `<span class="bst-chip">${esc(x)}</span>`).join(', ')}]</div>`;
  const n = L.slots.length;
  const y = rise(n - 1) + SR + 6;
  const at = (k) => 18 + k * SP;
  const arcs = [...L.arcs].sort((p, q) => (p.mark === 'hot') - (q.mark === 'hot')).map(({ a, z, mark }) => {
    const up = a < z ? -1 : 1, dir = a < z ? 1 : -1, h = rise(Math.abs(z - a));
    const y0 = y + up * (SR + 1), x1 = at(a) + 4 * dir, x2 = at(z) - 4 * dir;
    return `<path class="kahn-arc kahn-arc-${mark}" marker-end="url(#kahnArc-${mark})" d="M ${x1} ${y0} Q ${(x1 + x2) / 2} ${y0 + up * 2 * h} ${x2} ${y0}"/>`;
  });
  const slots = L.slots.map((s, k) => `<g class="kahn-slot kahn-slot-${s.cls}" transform="translate(${at(k)},${y})"><circle r="${SR}"/><text text-anchor="middle" y="4">${esc(s.key.length > 3 ? s.key.slice(0, 2) + '…' : s.key)}</text></g>`);
  const heads = ['wait', 'ok', 'hot', 'bad'].map((x) => `<marker id="kahnArc-${x}" viewBox="0 0 10 10" refX="9" refY="5" markerUnits="userSpaceOnUse" markerWidth="7" markerHeight="7" orient="auto"><path d="M0 0 L10 5 L0 10 z" class="kahn-head-${x}"/></marker>`);
  return `<div class="kahn-line${past}">${label}<svg width="${36 + (n - 1) * SP}" height="${y + SR + 4 + low}" role="img" aria-label="the order so far: ${esc(L.keys.join(', ') || 'empty')}"><defs>${heads.join('')}</defs>${arcs.join('')}${slots.join('')}</svg></div>`;
}

function tableHtml(out) {
  const { deg, left } = out.names;
  const cols = [deg && ['deg', deg], left && ['left', left]].filter(Boolean);
  const head = `<tr><th>vertex</th><th>${esc(out.schema.edgesAttr)}</th><th title="incoming edges not removed yet">waits for</th>${cols.map(([, n]) => `<th>${esc(n)}</th>`).join('')}</tr>`;
  const dash = '<span class="tp-cap-muted">—</span>';
  const rows = out.table.map((r) => {
    const ch = r.changed;
    const c = (f) => (ch.row || f in ch ? ' class="bfs-chg"' : '');
    const edges = r.edges.map((e) => `<span class="bfs-ek${e.gone ? ' kahn-ek-gone' : ''}${e.on ? ' bfs-ek-on' : ''}">${esc(e.key)}</span>`).join(' ');
    const cell = (f) => (isNum(ch[f]) && isNum(r[f]) ? `${ch[f]} → ${r[f]}` : esc(pyVal(r[f])));
    return `<tr class="bfs-row-${r.state}"><td class="bfs-tk">${esc(r.key)}</td><td${c('edges')}>${edges || dash}</td><td>${r.waits.map(esc).join(' ') || dash}</td>${cols.map(([f]) => `<td${c(f)}>${cell(f)}</td>`).join('')}</tr>`;
  });
  return `<thead>${head}</thead><tbody>${rows.join('')}</tbody>`;
}

const LEGEND = [
  ['bfs-sw-plain', 'waiting'],
  ['bfs-sw-queued', 'ready (in the queue)'],
  ['bfs-sw-current', 'being served'],
  ['bfs-sw-served', 'placed in the order'],
  ['kahn-sw-stuck', 'on a cycle'],
  ['kahn-sw-behind', 'stuck behind it'],
  ['bfs-sw-check', 'edge being removed'],
  ['bfs-sw-tree', 'makes its target ready / points forward'],
  ['kahn-sw-gone', 'removed edge'],
];

let cache = { steps: null, facts: null };
const facts = () => {
  if (cache.steps !== state.steps) cache = { steps: state.steps, facts: analyse(state.steps) };
  return cache.facts;
};
export const kahnFound = () => state.steps.length > 0 && graphFound(facts());

export function renderKahnPanel() {
  if (!state.steps.length) { hideOutTabsAll(state.dsaMode); return; }
  const F = facts();
  const tab = els.tabKahn;
  const body = els.kahnBody;
  const first = graphFound(F) ? F.first : -1;
  els.outTabs.hidden = false;
  els.outTitle.hidden = true;
  tab.hidden = false;
  if (!state.userTab && !state.kahnAnnounced && first >= 0 && state.idx >= first) {
    state.kahnAnnounced = true;
    state.outTab = 'kahn';
  }
  els.tabOut.classList.toggle('active', state.outTab === 'out');
  tab.classList.toggle('active', state.outTab === 'kahn');
  els.output.hidden = state.outTab !== 'out';
  body.hidden = state.outTab !== 'kahn';
  if (state.outTab !== 'kahn') return;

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
  const now = out.live || out.fnArg;
  const dot = '<span class="rt-dot">·</span>';
  v.strip.innerHTML = `
    <span class="tp-arr">${esc(out.schema.graphCls)} ${esc(out.graphName)}</span>
    ${out.fnName ? `<span class="tp-ptr${now ? '' : ' bst-op-last'}">${now ? '' : '<span class="tp-cap-muted">last: </span>'}${esc(out.fnName)}(${out.fnArg})</span>` : ''}
    ${out.banner ? '<span class="tp-badge ht-badge-err">error</span>' : ''}
    ${c ? `<span class="bst-counters">placed <b>${c.placed}</b>/${c.n}${dot}edges removed <b>${c.removed}</b>/${c.edges}${dot}queue <b>${c.qNow}</b> (peak ${c.qPeak})${dot}<span title="serves where more than one vertex was ready: any choice means another valid order exists">choices <b>${c.choices}</b></span></span>` : ''}
    ${c ? '' : `<span class="bst-counters">V <b>${out.model.verts.length}</b>${dot}E <b>${out.model.verts.reduce((s, x) => s + x.edges.length, 0)}</b></span>`}`;
  drawRules(v, out.rules, out.banner);
  setCaption(v, out.caption);
  setHtml(v.queue, `<div class="kahn-top">${out.line ? lineHtml(out.line) : ''}${out.queue ? queueHtml(out.queue) : ''}</div>`);
  setHtml(v.table, tableHtml(out));
  drawGraph(v, out);
  setLegend(v, LEGEND);
}
