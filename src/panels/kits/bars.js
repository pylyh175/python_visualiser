/* ═══════════════ Bars kit: a list drawn as bars, beyond pointerKit.js ═══════════════
   Bar heights, a guide line at a value's height, and the span of some bars. `v` is a
   'bars' view (ensureView). Shared by the sorting pane and the recursion modes. */

import { cellAt } from './pointerKit.js';

const TOP_BOTTOM_BANDS = 42;   // value label above + index label below (container CSS)
const PROVISIONAL_AREA = 180;  // a hidden pane has no height yet
const MIN_BAR = 6;

// Bar height = value, scaled min..max of `values` so zero and negatives still draw; the
// tallest bar fills the pane, but for `lift` px. Call it after the text rows are filled.
export function barPxFor(v, values, lift = 0) {
  const area = (!v.body.hidden && v.array.clientHeight > 0
    ? Math.max(60, v.array.clientHeight - TOP_BOTTOM_BANDS) : PROVISIONAL_AREA) - lift;
  const nums = values.filter((x) => typeof x === 'number');
  const lo = Math.min(...nums), hi = Math.max(...nums);
  return (x) => (typeof x !== 'number' ? MIN_BAR
    : hi === lo ? area : Math.round(MIN_BAR + ((area - MIN_BAR) * (x - lo)) / (hi - lo)));
}

// The visible cells of from..to (the window may hide some): first, last, x span.
export function cellSpan(v, from, to) {
  let a = null, b = null;
  for (let k = from; k <= to; k++) { const c = cellAt(v, k); if (c) { a = a || c; b = c; } }
  return a && { a, left: a.offsetLeft, right: b.offsetLeft + b.offsetWidth };
}

// The guide: a dashed line at the height `value` would have, across from..to.
export function placeGuide(v, g, barPx) {
  let el = v.array.querySelector(':scope > .sb-guide');
  if (!el) {
    el = document.createElement('div');
    el.className = 'sb-guide';
    el.innerHTML = '<span class="sb-guide-label"></span>';
    v.array.appendChild(el);
  }
  const span = g ? cellSpan(v, g.from, g.to) : null;
  if (!span) { el.hidden = true; return; }
  el.hidden = false;
  el.firstChild.textContent = g.label;
  el.style.left = `${span.left}px`;
  el.style.width = `${span.right - span.left}px`;
  el.style.bottom = `${v.array.clientHeight - span.a.offsetTop - span.a.offsetHeight + barPx(g.value)}px`;
}
