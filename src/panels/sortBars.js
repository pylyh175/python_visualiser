/* ═══════════════ Sorting panes: shared bar layer ═══════════════
   2026-12-02 selection sort design (Q1): what the Bubble and Selection panes
   share. Container-style bars (the kit's 'bars' variant, one bar per value,
   value on top, index below), the swap slide, the per-run facts memo, the
   caption rules and the pane's show/render flow. */

import { state } from '../state.js';
import { els } from '../dom.js';
import { escapeHtml, fmtValue } from '../utils.js';
import { syncCells, cellAt, flash, setCaption } from './pointerKit.js';
import { renderPointerPane } from './twoPointers.js';

const TONE = { good: 'tp-cap-good', warn: 'tp-cap-warn' };
const TOP_BOTTOM_BANDS = 42;   // value label above + index label below (container CSS)
const PROVISIONAL_AREA = 180;  // a hidden pane has no height yet
const MIN_BAR = 6;

// Facts for the current run, recomputed only when a new trace arrives.
export function factsMemo(analyse, scanOf) {
  let memo = { steps: null, facts: [] };
  return (i) => {
    if (memo.steps !== state.steps) memo = { steps: state.steps, facts: analyse(state.steps, scanOf()) };
    return memo.facts[i];
  };
}

// Bar height = value, scaled min..max so zero and negatives still draw; the
// tallest bar fills the pane (container pane's rule). Call after the strip,
// caption and legend are filled, so their height is already known.
export function syncBars(v, body, specs, arr) {
  const area = !body.hidden && v.array.clientHeight > 0
    ? Math.max(60, v.array.clientHeight - TOP_BOTTOM_BANDS) : PROVISIONAL_AREA;
  const nums = arr.filter((x) => typeof x === 'number');
  const lo = Math.min(...nums), hi = Math.max(...nums);
  const barPx = (x) => (typeof x !== 'number' ? MIN_BAR
    : hi === lo ? area : Math.round(MIN_BAR + ((area - MIN_BAR) * (x - lo)) / (hi - lo)));
  for (const s of specs) {
    if (!(s.idx >= 0 && s.idx < arr.length)) continue;
    s.html = `<span class="tp-val">${escapeHtml(fmtValue(arr[s.idx]))}</span>`;
    s.style = `height: ${barPx(arr[s.idx])}px;`;
  }
  syncCells(v.array, specs);
}

// A swap: the two bars trade places. Their heights switch at once (no height
// transition, class bs-moving), then each bar slides in from the other's slot.
export function slideSwap(v, a, b, ms) {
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

// The swap of this step: slide on a single forward step, pulse otherwise.
export function animateSwap(v, ctx, swap) {
  if (ctx.travel) slideSwap(v, swap[0], swap[1], ctx.ms);
  else if (ctx.animate) for (const k of swap) flash(cellAt(v, k), 'tp-swap');
}

export function flashAll(v, n) {
  for (let k = 0; k < n; k++) flash(cellAt(v, k), 'tp-found');
}

// Caption: the fact's own text; a held frame says so, except the final
// verdict, which stays the news after the function returned.
export function sortCaption(v, f, frame) {
  const live = !frame.frozen;
  let cap;
  if (!live && f.event === 'done' && frame.frameStep < state.idx) cap = `<span class="${TONE[f.tone] || ''}">${escapeHtml(f.caption)}</span>`;
  else if (!live) cap = `<span class="tp-cap-muted">⏸ holding step ${frame.frameStep + 1}'s array — this step runs outside the sorting loop</span>`;
  else {
    cap = `<span class="${TONE[f.tone] || ''}">${escapeHtml(f.caption)}</span>`;
    if (f.warn) cap += ` <span class="tp-cap-warn">⚠ ${escapeHtml(f.warn)}</span>`;
  }
  setCaption(v, cap);
}

// Show the pane's tab and body, then draw through the pointer kit.
export function renderSortPane({ tab, tabEl, bodyEl, detect, needs, build }) {
  els.outTabs.hidden = false;
  els.outTitle.hidden = true;
  els[tabEl].hidden = false;
  // Visibility first so the persistent view can measure its bars.
  els.output.hidden = state.outTab !== 'out';
  els[bodyEl].hidden = state.outTab !== tab;
  els[bodyEl].classList.add('sort-bars');
  renderPointerPane(els[bodyEl], {
    detect, empty: [needs, 'Use Prev/Next to navigate.'], variant: 'bars', build, pin: false,
  });
}
