/* ═══════════════ Bubble sort facts (pure — no DOM, no state) ═══════════════
   2026-12-02 bubble sort visualiser design. Reads the running code once
   (scanBubble) and the tracer's per-step snapshots (analyse): which pair is
   compared, which swap happened, which pass is running, how much of the tail
   is in its final place. Every fact comes from the snapshots; the sorted tail
   is only shaded once the snapshot proves it. Importable from Node. */

export const NEEDS = 'No bubble sort found — needs a comparison of neighbours such as arr[j] > arr[j + 1].';

const FLIP = { '<': '>', '>': '<', '<=': '>=', '>=': '<=' };
// arr[j] > arr[j + 1]   and the mirrored   arr[j + 1] < arr[j]
const CMP = /([A-Za-z_]\w*)\s*\[\s*([A-Za-z_]\w*)\s*\]\s*(<=|>=|<|>)\s*\1\s*\[\s*\2\s*\+\s*1\s*\]/;
const CMP_REV = /([A-Za-z_]\w*)\s*\[\s*([A-Za-z_]\w*)\s*\+\s*1\s*\]\s*(<=|>=|<|>)\s*\1\s*\[\s*\2\s*\]/;

// Source scan: the array, the inner index, the comparison and its line, the
// outer loop variable, the early-exit flag and the break/return lines.
// shortcut: only the arr[j] / arr[j + 1] pair is recognised, add arr[j - 1] / arr[j] when a demo needs it.
export function scanBubble(code) {
  const lines = String(code || '').split('\n').map((t) => t.replace(/#.*$/, ''));
  let scan = null;
  lines.forEach((t, k) => {
    if (scan) return;
    let m = CMP.exec(t);
    if (m) scan = { arr: m[1], j: m[2], op: m[3], cmpLine: k + 1 };
    else if ((m = CMP_REV.exec(t))) scan = { arr: m[1], j: m[2], op: FLIP[m[3]], cmpLine: k + 1 };
  });
  if (!scan) return null;
  scan.i = null; scan.flag = null; scan.flagLine = null;
  scan.breakLines = new Set(); scan.returnLines = new Set();
  lines.forEach((t, k) => {
    let m = /^\s*for\s+([A-Za-z_]\w*)\s+in\s+range\s*\(/.exec(t);
    if (m && m[1] !== scan.j && scan.i == null) scan.i = m[1];
    if ((m = /^\s*if\s+not\s+([A-Za-z_]\w*)\s*:/.exec(t)) && scan.flag == null) { scan.flag = m[1]; scan.flagLine = k + 1; }
    if (/^\s*break\b/.test(t)) scan.breakLines.add(k + 1);
    if (/^\s*return\b/.test(t)) scan.returnLines.add(k + 1);
  });
  // Ascending when a swap fires on arr[j] > arr[j + 1].
  scan.asc = scan.op === '>' || scan.op === '>=';
  return scan;
}

// The array plus j and j + 1 in one step's locals, in the shape the pointer
// kit draws (two markers: j and j+1).
export function detectBubble(locals, scan) {
  if (!scan || !locals) return null;
  const arr = locals[scan.arr];
  const j = locals[scan.j];
  if (!Array.isArray(arr) || !Number.isInteger(j) || j < 0 || j >= arr.length) return null;
  return {
    arrName: scan.arr, arrValue: arr,
    leftName: scan.j, leftIdx: j,
    rightName: `${scan.j}+1`, rightIdx: j + 1,
  };
}

const cmpVals = (x, y, op) => {
  const ok = (typeof x === 'number' && typeof y === 'number') || (typeof x === 'string' && typeof y === 'string');
  if (!ok) return null;
  return op === '>' ? x > y : op === '<' ? x < y : op === '>=' ? x >= y : x <= y;
};
const inOrder = (x, y, asc) => {
  const r = cmpVals(x, y, asc ? '<=' : '>=');
  return r == null ? false : r;
};
// arr[from:] is in order and every value there belongs after every value before it.
export function tailSettled(arr, from, asc) {
  for (let k = from; k + 1 < arr.length; k++) if (!inOrder(arr[k], arr[k + 1], asc)) return false;
  if (from <= 0 || from >= arr.length) return true;
  for (let k = 0; k < from; k++) if (!inOrder(arr[k], arr[from], asc)) return false;
  return true;
}

const callId = (st) => {
  const s = (st && st.stack) || [];
  return s.length ? s[s.length - 1].id : null;
};
const fmt = (v) => (typeof v === 'string' ? JSON.stringify(v) : String(v));

// One fact per step (null where the step has no array + j in scope).
// fact: { det, n, pass, comparisons, swaps, flag, sortedFrom, event,
//         cmp, swap, settled, caption, tone }
export function analyse(steps, scan) {
  let prev = null, comparisons = 0, swaps = 0, passSwaps = 0, broke = false;
  return steps.map((st) => {
    const loc = (st && st.locals) || {};
    const det = detectBubble(loc, scan);
    if (!det) return null;
    const arr = det.arrValue, j = det.leftIdx, n = arr.length, A = scan.arr;
    const call = callId(st);
    if (prev && prev.call !== call) { comparisons = 0; swaps = 0; passSwaps = 0; broke = false; prev = null; }
    const pi = scan.i != null && Number.isInteger(loc[scan.i]) ? loc[scan.i] : null;
    const f = {
      det, n, call, arr, pass: pi == null ? null : pi + 1, pi,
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
      const ch = [];
      for (let k = 0; k < n; k++) if (JSON.stringify(arr[k]) !== JSON.stringify(prev.arr[k])) ch.push(k);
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
    } else if (prev && prev.event === 'compare' && prev.cmp.result && prev.det.leftIdx === j) {
      f.caption = `${fmt(arr[j])} and ${fmt(arr[j + 1])} are out of order → swapping ${A}[${j}] and ${A}[${j + 1}]`;
      f.tone = 'warn';
    } else if (prev && prev.det.leftIdx !== j) {
      f.caption = `${scan.j} ${prev.det.leftIdx} → ${j}: next pair ${A}[${j}], ${A}[${j + 1}]`;
    } else {
      f.caption = pi != null ? `pass ${f.pass}: compare neighbours in ${A}[0..${Math.max(0, n - pi - 1)}]` : `compare neighbours ${A}[${j}], ${A}[${j + 1}]`;
    }
    prev = f;
    return f;
  });
}
