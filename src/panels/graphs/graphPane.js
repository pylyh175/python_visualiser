/* ═══════════════ Graph pane (generic renderer) ═══════════════
   2026-12-07 graph framework design. Draws any graph mode registered in
   graphs.js (the contract is there): its tab, the header with the call and the
   counters, rules, caption, the strips above the graph, the graph itself
   (kits/graphDraw.js), what is beside it, and the legend. Nothing here knows a
   mode. */

import { state } from '../../state.js';
import { els } from '../../dom.js';
import { setCaption, setLegend, showMessage, animMs } from '../kits/pointerKit.js';
import { graphView, dropGraphView, resetGraphView, drawGraph, drawRules, setHtml, esc } from '../kits/graphDraw.js';

const DOT = '<span class="rt-dot">·</span>';

// DOM ids (els keys) of a mode's tab button and pane body.
export const graphIds = (g) => ({ tabEl: `${g.tab}Tab`, bodyEl: `${g.tab}Body` });

// The facts of the current run, recomputed when a new trace arrives.
let cache = {};
function factsFor(g) {
  if (cache.g !== g || cache.steps !== state.steps) cache = { g, steps: state.steps, F: g.facts.analyse(state.steps) };
  return cache.F;
}
export const graphFoundFor = (g) => state.steps.length > 0 && g.facts.graphFound(factsFor(g));

export function renderGraphPane(g) {
  const F = factsFor(g);
  const { tabEl, bodyEl } = graphIds(g);
  const tab = els[tabEl], body = els[bodyEl];
  const first = g.facts.graphFound(F) ? F.first : -1;
  els.outTabs.hidden = false;
  els.outTitle.hidden = true;
  tab.hidden = false;
  if (!state.userTab && !state.graphAnnounced && first >= 0 && state.idx >= first) {
    state.graphAnnounced = true;
    state.outTab = g.tab;
  }
  els.tabOut.classList.toggle('active', state.outTab === 'out');
  tab.classList.toggle('active', state.outTab === g.tab);
  els.output.hidden = state.outTab !== 'out';
  body.hidden = state.outTab !== g.tab;
  if (state.outTab !== g.tab) return;

  const out = first >= 0 && state.idx >= first ? g.facts.frameAt(F, state.idx) : null;
  if (!out) {
    dropGraphView(body);
    showMessage(body, first < 0 ? g.facts.NEEDS : 'The graph has not been created yet.', 'Use Prev/Next to navigate.');
    return;
  }
  const v = graphView(body, g.draw);
  resetGraphView(v, state.steps);
  body.style.setProperty('--tp-anim', `${animMs()}ms`);

  const [call, live] = g.call ? g.call(out) : [out.fnName && `${esc(out.fnName)}(${esc(out.startKey ?? '')})`, out.live];
  v.strip.innerHTML = `
    <span class="tp-arr">${esc(out.schema.graphCls)} ${esc(out.graphName)}</span>
    ${call ? `<span class="tp-ptr${live ? '' : ' bst-op-last'}">${live ? '' : '<span class="tp-cap-muted">last: </span>'}${call}</span>` : ''}
    ${out.banner ? '<span class="tp-badge ht-badge-err">error</span>' : ''}
    ${g.counters(out).filter(Boolean).map((items) => `<span class="bst-counters">${items.join(DOT)}</span>`).join('')}`;
  drawRules(v, out.rules, out.banner);
  setCaption(v, out.caption);
  setHtml(v.queue, g.strips(out));
  setHtml(v.side, g.side(out));
  drawGraph(v, out);
  setLegend(v, g.legend);
}
