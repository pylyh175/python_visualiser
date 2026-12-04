/* ═══════════════ Bubble sort facts (pure — no DOM, no state) ═══════════════
   2026-12-02 bubble sort visualiser design. Reads the running code once
   (scanBubble) and the tracer's per-step snapshots (analyse): which pair is
   compared, which swap happened, which pass is running, how much of the tail
   is in its final place. Every fact comes from the snapshots; the sorted tail
   is only shaded once the snapshot proves it. Importable from Node.
   Frames follow the sorting contract in sortFacts.js. */

import {
  FLIP, codeLines, rangeLoopVars, lineSet, callId, fmt, cmpVals, inOrder,
  changedIdx, addTag, tagRange, swapMoves, flashAll,
} from '../kits/sortFacts.js';

export const NEEDS = 'No bubble sort found — needs a comparison of neighbours such as arr[j] > arr[j + 1].';

// arr[j] > arr[j + 1]   and the mirrored   arr[j + 1] < arr[j]
const CMP = /([A-Za-z_]\w*)\s*\[\s*([A-Za-z_]\w*)\s*\]\s*(<=|>=|<|>)\s*\1\s*\[\s*\2\s*\+\s*1\s*\]/;
const CMP_REV = /([A-Za-z_]\w*)\s*\[\s*([A-Za-z_]\w*)\s*\+\s*1\s*\]\s*(<=|>=|<|>)\s*\1\s*\[\s*\2\s*\]/;

// Source scan: the array, the inner index, the comparison and its line, the
// outer loop variable, the early-exit flag and the break/return lines.
// shortcut: only the arr[j] / arr[j + 1] pair is recognised, add arr[j - 1] / arr[j] when a demo needs it.
export function scanBubble(code) {
  const lines = codeLines(code);
  let scan = null;
  // A comparison counts only with a write to arr[j] or arr[j + 1] in the next
  // lines (the swap): Tim sort's `if arr[mid] <= arr[mid + 1]: continue` is not one.
  const swapsNear = (k, a, j) => {
    const W = new RegExp(`^\\s*(?:${a}\\s*\\[\\s*${j}\\s*(?:\\+\\s*1\\s*)?\\]\\s*,?\\s*)+[^=]*=(?!=)`);
    return lines.slice(k + 1, k + 5).some((t) => W.test(t));
  };
  lines.forEach((t, k) => {
    if (scan) return;
    let m = CMP.exec(t);
    if (m && swapsNear(k, m[1], m[2])) scan = { arr: m[1], j: m[2], op: m[3], cmpLine: k + 1 };
    else if ((m = CMP_REV.exec(t)) && swapsNear(k, m[1], m[2])) scan = { arr: m[1], j: m[2], op: FLIP[m[3]], cmpLine: k + 1 };
  });
  if (!scan) return null;
  scan.i = rangeLoopVars(lines).find((x) => x !== scan.j) ?? null;
  scan.flag = null; scan.flagLine = null;
  lines.forEach((t, k) => {
    const m = /^\s*if\s+not\s+([A-Za-z_]\w*)\s*:/.exec(t);
    if (m && scan.flag == null) { scan.flag = m[1]; scan.flagLine = k + 1; }
  });
  scan.breakLines = lineSet(lines, /^\s*break\b/);
  scan.returnLines = lineSet(lines, /^\s*return\b/);
  // Ascending when a swap fires on arr[j] > arr[j + 1].
  scan.asc = scan.op === '>' || scan.op === '>=';
  return scan;
}
export const scan = scanBubble;

export const legend = () => [['hit', 'compared: out of order'], ['cmp', 'compared: in order'], ['done', 'sorted (final place)']];

// The array plus j in one step's locals.
export function detectBubble(locals, scan) {
  if (!scan || !locals) return null;
  const arr = locals[scan.arr];
  const j = locals[scan.j];
  if (!Array.isArray(arr) || !Number.isInteger(j) || j < 0 || j >= arr.length) return null;
  return { arr, j };
}

// arr[from:] is in order and every value there belongs after every value before it.
export function tailSettled(arr, from, asc) {
  for (let k = from; k + 1 < arr.length; k++) if (!inOrder(arr[k], arr[k + 1], asc)) return false;
  if (from <= 0 || from >= arr.length) return true;
  for (let k = 0; k < from; k++) if (!inOrder(arr[k], arr[from], asc)) return false;
  return true;
}

// One frame per step (null where the step has no array + j in scope). Besides
// the contract fields: n, pass, comparisons, swaps, flag, sortedFrom, cmp,
// swap, settled (read by the sim).
export function analyse(steps, scan) {
  let prev = null, comparisons = 0, swaps = 0, passSwaps = 0, broke = false;
  return steps.map((st) => {
    const loc = (st && st.locals) || {};
    const det = detectBubble(loc, scan);
    if (!det) return null;
    const { arr, j } = det, n = arr.length, A = scan.arr;
    const call = callId(st);
    if (prev && prev.call !== call) { comparisons = 0; swaps = 0; passSwaps = 0; broke = false; prev = null; }
    const pi = scan.i != null && Number.isInteger(loc[scan.i]) ? loc[scan.i] : null;
    const f = {
      n, call, arr, j, pass: pi == null ? null : pi + 1, pi,
      flag: scan.flag && typeof loc[scan.flag] === 'boolean' ? loc[scan.flag] : null,
      event: null, cmp: null, swap: null, settled: null, tone: '', warn: '',
    };

    // New pass: the outer index moved on, so the last slot of the old window is final.
    if (prev && pi != null && prev.pi != null && pi !== prev.pi) {
      f.event = 'pass';
      f.settled = n - prev.pi - 1;
      passSwaps = 0;
    }
    // Swap: exactly two neighbours changed since the previous snapshot.
    if (prev) {
      const ch = changedIdx(prev.arr, arr);
      if (ch.length === 2 && ch[1] === ch[0] + 1) {
        f.event = 'swap'; f.swap = ch; swaps++; passSwaps++;
      }
    }
    if (st.line === scan.cmpLine && j + 1 < n) {
      comparisons++;
      f.event = f.event || 'compare';
      f.cmp = { a: j, b: j + 1, x: arr[j], y: arr[j + 1], op: scan.op, result: cmpVals(arr[j], arr[j + 1], scan.op), k: comparisons };
    }
    if (st.line === scan.flagLine && !f.event) f.event = 'pass-end';
    if (scan.breakLines.has(st.line)) { broke = true; f.event = 'break'; }
    if (scan.returnLines.has(st.line) && !f.event) f.event = 'done';
    f.comparisons = comparisons; f.swaps = swaps; f.passSwaps = passSwaps;

    // Sorted tail: after the early exit or at return, the whole array if it
    // really is sorted; during pass i, arr[n - i:] when the snapshot proves it.
    const whole = broke || f.event === 'done';
    if (whole) f.sortedFrom = tailSettled(arr, 0, scan.asc) ? 0 : null;
    else if (pi != null) {
      let from = Math.max(0, n - pi);
      if (from === 1) from = 0;   // one value left over is in place too
      f.sortedFrom = from >= n || tailSettled(arr, from, scan.asc) ? from : null;
      if (f.sortedFrom == null) f.warn = `${A}[${from}:] should hold the ${pi} ${scan.asc ? 'largest' : 'smallest'} values in order, but does not — check the loop bounds`;
    } else f.sortedFrom = n;

    // Caption (plain text; the renderer escapes it).
    const big = scan.asc ? 'larger' : 'smaller';
    if (f.event === 'swap') {
      const [a, b] = f.swap;
      f.caption = `swapped ${A}[${a}] ↔ ${A}[${b}] — ${fmt(arr[b])} moves right, ${fmt(arr[a])} moves left`;
    } else if (f.event === 'compare') {
      const c = f.cmp;
      const q = `comparison #${c.k}: ${A}[${c.a}]=${fmt(c.x)} ${c.op} ${A}[${c.b}]=${fmt(c.y)}`;
      f.caption = c.result == null ? `${q}?` : c.result ? `${q} → yes, the ${big} value is on the left: swap` : `${q} → no, already in order: keep`;
      f.tone = c.result ? 'warn' : '';
    } else if (f.event === 'break') {
      f.caption = `pass ${f.pass ?? '?'} made no swaps → the array is sorted; stopping early after ${f.pass ?? '?'} of ${n} passes`;
      f.tone = 'good';
    } else if (f.event === 'pass-end') {
      f.caption = passSwaps
        ? `pass ${f.pass ?? '?'} done: ${passSwaps} swap${passSwaps === 1 ? '' : 's'}, so another pass is needed`
        : `pass ${f.pass ?? '?'} done: no swaps`;
    } else if (f.event === 'pass') {
      const ok = f.sortedFrom != null && f.settled >= f.sortedFrom;
      f.caption = ok
        ? `pass ${f.pass} starts — ${fmt(arr[f.settled])} is in its final place at ${A}[${f.settled}]`
        : `pass ${f.pass} starts`;
    } else if (f.event === 'done') {
      f.caption = f.sortedFrom === 0
        ? `sorted ✓ — ${comparisons} comparisons, ${swaps} swaps`
        : `returned, but ${A} is not sorted ✗`;
      f.tone = f.sortedFrom === 0 ? 'good' : 'warn';
    } else if (prev && prev.event === 'compare' && prev.cmp.result && prev.j === j) {
      f.caption = `${fmt(arr[j])} and ${fmt(arr[j + 1])} are out of order → swapping ${A}[${j}] and ${A}[${j + 1}]`;
      f.tone = 'warn';
    } else if (prev && prev.j !== j) {
      f.caption = `${scan.j} ${prev.j} → ${j}: next pair ${A}[${j}], ${A}[${j + 1}]`;
    } else {
      f.caption = pi != null ? `pass ${f.pass}: compare neighbours in ${A}[0..${Math.max(0, n - pi - 1)}]` : `compare neighbours ${A}[${j}], ${A}[${j + 1}]`;
    }

    // The pane's view of this step (sortFacts.js contract).
    f.name = A;
    f.markers = [{ name: scan.j, idx: j, role: 'fast' }, ...(j + 1 < n ? [{ name: `${scan.j}+1`, idx: j + 1, role: 'right' }] : [])];
    f.tags = {};
    if (f.sortedFrom != null) tagRange(f.tags, f.sortedFrom, n, 'done');
    if (f.cmp) for (const k of [f.cmp.a, f.cmp.b]) addTag(f.tags, k, f.cmp.result ? 'hit' : 'cmp');
    f.badges = [
      ...(f.pass != null ? [{ text: `pass ${f.pass} / ${n}` }] : []),
      { text: `comparisons ${comparisons}` },
      { text: `swaps ${swaps}` },
      ...(f.flag != null ? [{ text: `${scan.flag}=${f.flag ? 'True' : 'False'}`, tone: f.flag ? 'warn' : '' }] : []),
    ];
    f.moves = f.swap ? swapMoves(f.swap[0], f.swap[1]) : [];
    f.flashes = [];
    if (f.event === 'pass' && f.sortedFrom != null && f.settled >= f.sortedFrom) f.flashes.push({ idx: f.settled, cls: 'tp-found' });
    const finished = (x) => x && (x.event === 'break' || x.event === 'done');
    if (finished(f) && !finished(prev) && f.sortedFrom === 0) f.flashes.push(...flashAll(n));
    prev = f;
    return f;
  });
}
