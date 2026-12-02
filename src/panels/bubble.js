/* ═══════════════ Bubble Sort pane (2026-12-02 bubble sort design) ═══════════════
   Container-style bars (panels/sortBars.js), fed by panels/bubbleFacts.js:
   one bar per value, j and j+1 markers slide underneath, the compared pair
   lights up (amber = out of order, blue = in order), a swap slides the two
   bars past each other, and the proven-sorted tail turns green. */

import { state } from '../state.js';
import { els } from '../dom.js';
import { escapeHtml } from '../utils.js';
import { placeMarkers, cellAt, flash, ptrChip, setLegend } from './pointerKit.js';
import { buildCells, valHtml } from './twoPointers.js';
import { NEEDS, detectBubble, analyse } from './bubbleFacts.js';
import { factsMemo, syncBars, animateSwap, flashAll, sortCaption, renderSortPane } from './sortBars.js';

// One stable function: the kit caches detections per detector identity.
export const detectBubbleStep = (locals) => detectBubble(locals, state.bubbleScan);
const factsAt = factsMemo(analyse, () => state.bubbleScan);

function buildBubble(ctx) {
  const { v, det, arr, frame } = ctx;
  const f = factsAt(frame.frameStep);
  const live = !frame.frozen;
  const cmp = live && f.cmp ? f.cmp : null;
  const moving = live && f.swap && ctx.travel ? f.swap : [];
  const from = f.sortedFrom ?? arr.length;
  const { specs, pointers, roles } = buildCells(arr, det, {
    fit: ctx.fit,
    cellCls: (i) => {
      const c = ['bs-bar'];
      if (i >= from) c.push('tp-done');
      if (cmp && (i === cmp.a || i === cmp.b)) c.push(cmp.result ? 'bs-cmp-swap' : 'bs-cmp');
      if (moving.includes(i)) c.push('bs-moving');
      return c;
    },
  });

  const scan = state.bubbleScan;
  v.strip.innerHTML = `
    <span class="tp-arr">${escapeHtml(det.arrName)}[${arr.length}]</span>
    ${ptrChip(det.leftName, det.leftIdx, valHtml(arr, det.leftIdx), roles[0])}
    ${ptrChip(det.rightName, det.rightIdx, valHtml(arr, det.rightIdx), roles[1])}
    ${f.pass != null ? `<span class="tp-badge">pass ${f.pass} / ${f.n}</span>` : ''}
    <span class="tp-badge">comparisons ${f.comparisons}</span>
    <span class="tp-badge">swaps ${f.swaps}</span>
    ${f.flag != null ? `<span class="tp-badge${f.flag ? ' tp-badge-warn' : ''}">${escapeHtml(scan.flag)}=${f.flag ? 'True' : 'False'}</span>` : ''}`;
  sortCaption(v, f, frame);
  setLegend(v, [
    ['bs-sw-swap', 'compared: out of order'],
    ['bs-sw-cmp', 'compared: in order'],
    ['tp-sw-done', 'sorted (final place)'],
  ]);
  syncBars(v, els.bubbleBody, specs, arr);
  placeMarkers(v, pointers, ctx.animate);

  if (!live) return;
  if (f.swap) animateSwap(v, ctx, f.swap);
  if (!ctx.animate) return;
  if (f.event === 'pass' && f.sortedFrom != null && f.settled >= f.sortedFrom) flash(cellAt(v, f.settled), 'tp-found');
  const before = factsAt(frame.frameStep - 1);
  const finished = (x) => x && (x.event === 'break' || x.event === 'done');
  if (finished(f) && !finished(before) && f.sortedFrom === 0) flashAll(v, arr.length);
}

export function renderBubblePanel() {
  renderSortPane({ tab: 'bubble-sort', tabEl: 'tabBubble', bodyEl: 'bubbleBody', detect: detectBubbleStep, needs: NEEDS, build: buildBubble });
}
