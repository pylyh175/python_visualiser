/* ═══════════════ Bubble Sort pane (2026-12-02 bubble sort design) ═══════════════
   Container-style bars (the kit's 'bars' variant), fed by panels/bubbleFacts.js:
   one bar per value, j and j+1 markers slide underneath, the compared pair
   lights up (amber = out of order, blue = in order), a swap slides the two
   bars past each other, and the proven-sorted tail turns green. */

import { state } from '../state.js';
import { els } from '../dom.js';
import { escapeHtml, fmtValue } from '../utils.js';
import { syncCells, placeMarkers, cellAt, flash, ptrChip, setCaption, setLegend } from './pointerKit.js';
import { renderPointerPane, buildCells, valHtml } from './twoPointers.js';
import { NEEDS, detectBubble, analyse } from './bubbleFacts.js';

// One stable function: the kit caches detections per detector identity.
export const detectBubbleStep = (locals) => detectBubble(locals, state.bubbleScan);

let memo = { steps: null, facts: [] };
function factsAt(i) {
  if (memo.steps !== state.steps) memo = { steps: state.steps, facts: analyse(state.steps, state.bubbleScan) };
  return memo.facts[i];
}

const TONE = { good: 'tp-cap-good', warn: 'tp-cap-warn' };
const TOP_BOTTOM_BANDS = 42;   // value label above + index label below (container CSS)
const PROVISIONAL_AREA = 180;  // a hidden pane has no height yet
const MIN_BAR = 6;

// A swap: the two bars trade places. Their heights switch at once (no height
// transition, class bs-moving), then each bar slides in from the other's slot.
function slideSwap(v, a, b, ms) {
  const ea = cellAt(v, a), eb = cellAt(v, b);
  if (!ms || !ea || !eb || typeof ea.animate !== 'function') return;
  const dx = eb.getBoundingClientRect().left - ea.getBoundingClientRect().left;
  const opts = { duration: Math.round(ms * 1.5), easing: 'ease-in-out' };
  // The bar now at b travels a → b, lifted so the two never overlap.
  v.flights.push(eb.animate([
    { transform: `translateX(${-dx}px)` },
    { transform: `translate(${-dx / 2}px, -14px)`, offset: 0.5 },
    { transform: 'none' },
  ], opts));
  v.flights.push(ea.animate([{ transform: `translateX(${dx}px)` }, { transform: 'none' }], opts));
}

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

  let cap;
  // After the sort returned, the held frame's verdict is still the news.
  if (!live && f.event === 'done' && frame.frameStep < state.idx) cap = `<span class="${TONE[f.tone] || ''}">${escapeHtml(f.caption)}</span>`;
  else if (!live) cap = `<span class="tp-cap-muted">⏸ holding step ${frame.frameStep + 1}'s array — this step runs outside the sorting loop</span>`;
  else {
    cap = `<span class="${TONE[f.tone] || ''}">${escapeHtml(f.caption)}</span>`;
    if (f.warn) cap += ` <span class="tp-cap-warn">⚠ ${escapeHtml(f.warn)}</span>`;
  }
  setCaption(v, cap);
  setLegend(v, [
    ['bs-sw-swap', 'compared: out of order'],
    ['bs-sw-cmp', 'compared: in order'],
    ['tp-sw-done', 'sorted (final place)'],
  ]);
  // Bar height = value, scaled min..max so zero and negatives still draw;
  // the tallest bar fills the pane (container pane's rule). Measured after
  // the strip, caption and legend are filled, so their height is known.
  const BAR_AREA = !els.bubbleBody.hidden && v.array.clientHeight > 0
    ? Math.max(60, v.array.clientHeight - TOP_BOTTOM_BANDS) : PROVISIONAL_AREA;
  const nums = arr.filter((x) => typeof x === 'number');
  const lo = Math.min(...nums), hi = Math.max(...nums);
  const barPx = (x) => (typeof x !== 'number' ? MIN_BAR
    : hi === lo ? BAR_AREA : Math.round(MIN_BAR + ((BAR_AREA - MIN_BAR) * (x - lo)) / (hi - lo)));
  for (const s of specs) {
    if (!(s.idx >= 0 && s.idx < arr.length)) continue;
    s.html = `<span class="tp-val">${escapeHtml(fmtValue(arr[s.idx]))}</span>`;
    s.style = `height: ${barPx(arr[s.idx])}px;`;
  }
  syncCells(v.array, specs);
  placeMarkers(v, pointers, ctx.animate);

  if (!live) return;
  if (f.swap) {
    if (ctx.travel) slideSwap(v, f.swap[0], f.swap[1], ctx.ms);
    else if (ctx.animate) for (const k of f.swap) flash(cellAt(v, k), 'tp-swap');
  }
  if (!ctx.animate) return;
  if (f.event === 'pass' && f.sortedFrom != null && f.settled >= f.sortedFrom) flash(cellAt(v, f.settled), 'tp-found');
  const before = factsAt(frame.frameStep - 1);
  const finished = (x) => x && (x.event === 'break' || x.event === 'done');
  if (finished(f) && !finished(before) && f.sortedFrom === 0) for (let k = 0; k < arr.length; k++) flash(cellAt(v, k), 'tp-found');
}

export function renderBubblePanel() {
  els.outTabs.hidden = false;
  els.outTitle.hidden = true;
  els.tabBubble.hidden = false;
  // Visibility first so the persistent view can measure its cells.
  els.output.hidden = state.outTab !== 'out';
  els.bubbleBody.hidden = state.outTab !== 'bubble-sort';
  renderPointerPane(els.bubbleBody, {
    detect: detectBubbleStep,
    empty: [NEEDS, 'Use Prev/Next to navigate.'],
    variant: 'bars',
    build: buildBubble,
    pin: false,
  });
}
