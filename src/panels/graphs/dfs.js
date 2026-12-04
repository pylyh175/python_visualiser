/* ═══════════════ DFS pane (2026-12-04 DFS design) ═══════════════
   Draws the view model of panels/graphs/dfsFacts.js; the SVG graph itself is
   kits/graphDraw.js, shared with the BFS pane:
   - columns by DFS-tree depth from the first run, fixed between runs (Q2);
   - vertices not visited / on the call stack / finished / being visited, a
     start ring on every tree root, d/f badges (Q3, Q6, Q11);
   - edges keep their kind once decided — tree, back, forward, cross — the
     edge being checked amber; a path walk white, the shorter route faint (Q5, Q12);
   - the call-stack strip (folded past 12 frames), the visit order, the
     timeline of nested brackets, the vertex table, rules, counters, the
     missing-start and runaway-recursion banners (Q4, Q9, Q10, Q13, Q18);
   - click a vertex: where it was discovered, again: where it finished; an
     edge: where it was classified (Q13). */

import { state } from '../../state.js';
import { els } from '../../dom.js';
import { escapeHtml } from '../../utils.js';
import { setCaption, setLegend, showMessage, animMs } from '../kits/pointerKit.js';
import { hideOutTabsAll } from '../kits/shared.js';
import { graphView, dropGraphView, resetGraphView, drawGraph, drawRules, setHtml, pyVal } from '../kits/graphDraw.js';
import { analyse, frameAt, graphFound, NEEDS, KINDS } from './dfsFacts.js';

const esc = (x) => escapeHtml(String(x));

const G = {
  id: 'dfs',
  colLabel: (c) => `depth ${c}`,
  colNote: (out) => `columns: depth in the DFS tree from ${out.layoutStartKey}`,
  badgeText: (t) => `${t.d}/${t.f ?? ''}`,
  vertexTitle: (vx) => `${vx.key} · visited ${pyVal(vx.visited)} · discovered ${pyVal(vx.disc)} · finished ${pyVal(vx.fin)} — click: jump to where it was discovered, again: finished`,
  jumpVertex: (out, oid) => {
    if (!out.jumps) return undefined;
    const d = out.jumps.disc.get(oid), f = out.jumps.fin.get(oid);
    return d !== undefined && state.idx !== d ? d : f;
  },
  jumpEdge: (out, eid) => (out.jumps ? out.jumps.kind.get(eid) : undefined),
};

// Call stack (bottom → top), visit order, timeline (Q4, Q6).
function stripsHtml(out) {
  const parts = [];
  if (out.stack) {
    const fr = out.stack.items.map((it) => (it.fold
      ? `<span class="dfs-fold">… ${it.fold} frames …</span>`
      : `<span class="dfs-fr${it.top ? ' dfs-fr-top' : ''}${it.dup ? ' bfs-qc-dup' : ''}" title="${it.dup ? 'entered again: already on the stack' : `${it.done} of ${it.n} edges checked`}"><b>${esc(it.key)}</b><i>${it.n ? `edge ${it.done}/${it.n}` : 'no edges'}</i></span>`));
    parts.push(`<div class="bfs-qrow dfs-srow"><span class="bfs-qlabel">call stack</span><span class="dfs-stack">${fr.join('<span class="dfs-sep">›</span>') || '<span class="tp-cap-muted">empty</span>'}</span>${out.stack.depth ? `<span class="bfs-qhint">${esc(out.stack.fn)}() frames, bottom → top</span>` : ''}</div>`);
  }
  if (out.order) {
    const T = out.order.trees;
    const chips = (t, last) => t.map((k, n) => `<span class="bst-chip${last && n === t.length - 1 && !out.order.past ? ' bst-chip-new' : ''}">${esc(k)}</span>`).join(', ');
    const body = T.length > 1 ? T.map((t, n) => `[${chips(t, n === T.length - 1)}]`).join(' ') : `[${chips(T[0] || [], true)}]`;
    parts.push(`<div class="bfs-orow${out.order.past ? ' bfs-past' : ''}"><span class="bfs-qlabel">${T.length > 1 ? 'trees' : 'order'}</span>${body}${out.order.past ? ' <span class="tp-cap-muted">(last run)</span>' : ''}</div>`);
  }
  if (out.timeline && out.timeline.tokens.length) {
    const tk = out.timeline.tokens;
    const html = tk.map((x, n) => `<span class="${x.startsWith('(') ? 'dfs-open' : x === '…' ? 'tp-cap-muted' : 'dfs-close'}${n === tk.length - 1 && !out.timeline.past ? ' dfs-tl-new' : ''}">${esc(x)}</span>`).join(' ');
    parts.push(`<div class="bfs-orow dfs-tl${out.timeline.past ? ' bfs-past' : ''}"><span class="bfs-qlabel">times</span><span>${html}</span></div>`);
  }
  return parts.join('');
}

function tableHtml(out) {
  const S = out.schema;
  const cols = [
    S.visitedAttr && ['visited', S.visitedAttr],
    ['discovered', S.discAttr || 'discovered'],
    ['finished', S.finAttr || 'finished'],
    S.prevAttr && ['previous', S.prevAttr],
  ].filter(Boolean);
  const head = `<tr><th>vertex</th><th>${esc(S.edgesAttr)}</th>${cols.map(([, n]) => `<th>${esc(n)}</th>`).join('')}</tr>`;
  const rows = out.table.map((r) => {
    const c = (f) => (r.changed && (r.changed.has(f) || r.changed.has('row')) ? ' class="bfs-chg"' : '');
    const edges = r.edges.length ? r.edges.map((e) => `<span class="bfs-ek${e.kind && KINDS.includes(e.kind) ? ` dfs-ek-${e.kind}` : ''}${e.checking ? ' bfs-ek-on' : ''}" title="${esc(e.kind && KINDS.includes(e.kind) ? `${e.kind} edge` : 'not checked yet')}">${esc(e.key)}${e.w !== null && e.w !== undefined ? `<sub>${esc(e.w)}</sub>` : ''}</span>`).join(' ') : '<span class="tp-cap-muted">—</span>';
    return `<tr class="bfs-row-${r.state}"><td class="bfs-tk">${esc(r.key)}</td><td${c('edges')}>${edges}</td>${cols.map(([f]) => `<td${c(f)}>${esc(pyVal(r[f]))}</td>`).join('')}</tr>`;
  });
  return `<thead>${head}</thead><tbody>${rows.join('')}</tbody>`;
}

const LEGEND = [
  ['bfs-sw-plain', 'not visited'],
  ['bfs-sw-queued', 'on the call stack'],
  ['bfs-sw-served', 'finished'],
  ['bfs-sw-current', 'being visited'],
  ['bfs-sw-start', 'start'],
  ['bfs-sw-tree', 'tree edge'],
  ['dfs-sw-back', 'back edge (a cycle)'],
  ['dfs-sw-forward', 'forward edge'],
  ['dfs-sw-cross', 'cross edge'],
  ['bfs-sw-check', 'edge being checked'],
];

let cache = { steps: null, facts: null };
const facts = () => {
  if (cache.steps !== state.steps) cache = { steps: state.steps, facts: analyse(state.steps) };
  return cache.facts;
};
export const dfsFound = () => state.steps.length > 0 && graphFound(facts());

export function renderDfsPanel() {
  if (!state.steps.length) { hideOutTabsAll(state.dsaMode); return; }
  const F = facts();
  const tab = els.tabDfs;
  const body = els.dfsBody;
  const first = graphFound(F) ? F.first : -1;
  els.outTabs.hidden = false;
  els.outTitle.hidden = true;
  tab.hidden = false;
  if (!state.userTab && !state.dfsAnnounced && first >= 0 && state.idx >= first) {
    state.dfsAnnounced = true;
    state.outTab = 'dfs';
  }
  els.tabOut.classList.toggle('active', state.outTab === 'out');
  tab.classList.toggle('active', state.outTab === 'dfs');
  els.output.hidden = state.outTab !== 'out';
  body.hidden = state.outTab !== 'dfs';
  if (state.outTab !== 'dfs') return;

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
  const call = out.fnName ? `${out.fnName}(${out.forest ? '' : esc(out.startKey ?? '')})` : null;
  const kc = out.kindCounts;
  v.strip.innerHTML = `
    <span class="tp-arr">${esc(out.schema.graphCls)} ${esc(out.graphName)}</span>
    ${call ? `<span class="tp-ptr${out.live ? '' : ' bst-op-last'}">${out.live ? '' : '<span class="tp-cap-muted">last: </span>'}${call}</span>` : ''}
    ${out.banner ? '<span class="tp-badge ht-badge-err">error</span>' : ''}
    ${c ? `<span class="bst-counters">entered <b>${c.entered}</b><span class="rt-dot">·</span>edges checked <b>${c.checked}</b><span class="rt-dot">·</span>stack <b>${c.depth}</b> (deepest ${c.maxDepth})</span>` : ''}
    ${kc ? `<span class="bst-counters">${KINDS.map((k) => `<span class="dfs-k dfs-k-${k}">${k} <b>${kc[k]}</b></span>`).join('<span class="rt-dot">·</span>')}</span>` : ''}
    <span class="bst-counters">V <b>${out.model.verts.length}</b><span class="rt-dot">·</span>E <b>${out.model.verts.reduce((s, x) => s + x.edges.length, 0)}</b></span>`;
  drawRules(v, out.rules, out.banner);
  setCaption(v, out.caption);
  setHtml(v.queue, stripsHtml(out));
  setHtml(v.table, tableHtml(out));
  drawGraph(v, out);
  setLegend(v, LEGEND);
}
