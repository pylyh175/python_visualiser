/* ═══════════════ Selection Sort pane (2026-12-02 selection sort design) ═══════════════
   Container-style bars (panels/sortBars.js), fed by panels/selectionFacts.js.
   Three markers: i (the slot being filled), j (the scanner) and the minimum
   found so far. The final prefix is green, the current minimum purple, the
   bar j compares amber (beats the minimum) or blue (does not); the end-of-pass
   swap slides the minimum into slot i, a self-swap pulses in place. */

import { state } from '../state.js';
import { els } from '../dom.js';
import { escapeHtml } from '../utils.js';
import { placeMarkers, cellAt, flash, ptrChip, setLegend } from './pointerKit.js';
import { buildCells, valHtml } from './twoPointers.js';
import { NEEDS, detectSelection, analyse } from './selectionFacts.js';
import { factsMemo, syncBars, animateSwap, flashAll, sortCaption, renderSortPane } from './sortBars.js';

// One stable function: the kit caches detections per detector identity.
export const detectSelectionStep = (locals) => detectSelection(locals, state.selectionScan);
const factsAt = factsMemo(analyse, () => state.selectionScan);

function buildSelection(ctx) {
  const { v, det, arr, frame } = ctx;
  const f = factsAt(frame.frameStep);
  const scan = state.selectionScan;
  const live = !frame.frozen;
  const cmp = live && f.cmp ? f.cmp : null;
  const moving = live && f.swap && ctx.travel ? f.swap : [];
  const to = f.sortedTo ?? 0;
  // shortcut: the cell window keeps i and j in view, not the minimum; arrays past ~30 values may hide its marker.
  const { specs } = buildCells(arr, det, {
    fit: ctx.fit,
    cellCls: (k) => {
      const c = ['bs-bar'];
      if (k < to) c.push('tp-done');
      // After the swap the old minimum slot holds another value: no purple there.
      if (f.m === k && live && f.event !== 'swap') c.push('ss-min');
      if (cmp && k === cmp.j) c.push(cmp.result ? 'bs-cmp-swap' : 'bs-cmp');
      if (moving.includes(k)) c.push('bs-moving');
      return c;
    },
  });

  const MIN = scan.asc ? 'min' : 'max';
  v.strip.innerHTML = `
    <span class="tp-arr">${escapeHtml(det.arrName)}[${arr.length}]</span>
    ${ptrChip(scan.i, f.i, valHtml(arr, f.i), 'left')}
    ${f.j != null ? ptrChip(scan.j, f.j, valHtml(arr, f.j), 'fast') : ''}
    ${f.m != null ? ptrChip(scan.min, f.m, valHtml(arr, f.m), 'min') : ''}
    <span class="tp-badge">pass ${f.pass} / ${f.passes}</span>
    <span class="tp-badge" title="Selection sort always compares n(n−1)/2 pairs, whatever the input">comparisons ${f.comparisons} of ${f.cmpTotal}</span>
    <span class="tp-badge" title="At most one swap per pass">swaps ${f.swaps} (≤ ${f.passes})${f.selfSwaps ? ` + ${f.selfSwaps} self` : ''}</span>`;
  sortCaption(v, f, frame);
  setLegend(v, [
    ['ss-sw-min', `current ${MIN}imum`],
    ['bs-sw-swap', `compared: new ${MIN}imum`],
    ['bs-sw-cmp', `compared: not ${scan.asc ? 'smaller' : 'larger'}`],
    ['tp-sw-done', 'sorted (final place)'],
  ]);
  syncBars(v, els.selectionBody, specs, arr);
  placeMarkers(v, [
    { name: scan.i, idx: f.i, role: 'left' },
    ...(f.j != null ? [{ name: scan.j, idx: f.j, role: 'fast' }] : []),
    ...(f.m != null ? [{ name: scan.min, idx: f.m, role: 'min' }] : []),
  ], ctx.animate);

  if (!live) return;
  if (f.swap) animateSwap(v, ctx, f.swap);
  if (!ctx.animate) return;
  if (f.event === 'new-min') flash(cellAt(v, f.m), 'ss-newmin');
  if (f.event === 'self-swap') flash(cellAt(v, f.i), 'tp-found');
  if (f.event === 'pass' && f.sortedTo != null && f.settled < f.sortedTo) flash(cellAt(v, f.settled), 'tp-found');
  const prior = factsAt(frame.frameStep - 1);
  if (f.event === 'done' && !(prior && prior.event === 'done') && f.sortedTo === arr.length) flashAll(v, arr.length);
}

export function renderSelectionPanel() {
  renderSortPane({ tab: 'selection-sort', tabEl: 'tabSelection', bodyEl: 'selectionBody', detect: detectSelectionStep, needs: NEEDS, build: buildSelection });
}
