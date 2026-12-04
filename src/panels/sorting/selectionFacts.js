/* ═══════════════ Selection sort facts (pure — no DOM, no state) ═══════════════
   2026-12-02 selection sort design. Reads the running code once
   (scanSelection) and the tracer's per-step snapshots (analyse): the slot i
   being filled, the scanner j, the minimum found so far, each comparison, the
   swap at the end of a pass (or the self-swap when the minimum is already in
   place), and how much of the prefix is final. The sorted prefix is only
   shaded once the snapshot proves it. Importable from Node.
   Frames follow the sorting contract in sortFacts.js. */

import {
  ID, FLIP, codeLines, rangeLoopVars, lineSet, isIdx, callId, fmt, cmpVals, inOrder,
  changedIdx, addTag, tagRange, swapMoves, flashAll,
} from '../kits/sortFacts.js';

export const NEEDS = 'No selection sort found — needs a comparison such as arr[j] < arr[min_idx] and an assignment min_idx = j.';

// arr[a] OP arr[b] with two plain index names (arr[j + 1] does not match).
const PAIR = new RegExp(`(${ID})\\s*\\[\\s*(${ID})\\s*\\]\\s*(<=|>=|<|>)\\s*\\1\\s*\\[\\s*(${ID})\\s*\\]`);
const ASSIGN = new RegExp(`^\\s*(${ID})\\s*=\\s*(${ID})\\s*$`);

// Source scan: the array, the scanner j, the min variable (the one assigned
// `min = j`), the direction, the outer loop variable, and the lines of the
// comparison, the `min = i` reset, the swap and the returns.
export function scanSelection(code) {
  const lines = codeLines(code);
  const assigns = [];
  lines.forEach((t, k) => { const m = ASSIGN.exec(t); if (m) assigns.push({ to: m[1], from: m[2], line: k + 1 }); });
  let scan = null;
  // The scanner is a `for … in range` variable (heap sort's `largest = left` is not a scan).
  const loopVars = new Set(rangeLoopVars(lines));
  lines.forEach((t, k) => {
    if (scan) return;
    const m = PAIR.exec(t);
    if (!m || m[2] === m[4]) return;
    const [, arr, p, op, q] = m;
    // The min variable is the one that takes the scanner's value.
    const a = assigns.find((x) => ((x.to === p && x.from === q) || (x.to === q && x.from === p)) && loopVars.has(x.from));
    if (!a) return;
    const min = a.to, j = a.from;
    scan = { arr, j, min, op: p === j ? op : FLIP[op], cmpLine: k + 1 };
  });
  if (!scan) return null;
  scan.i = rangeLoopVars(lines).find((x) => x !== scan.j) ?? null;
  const reset = assigns.find((x) => x.to === scan.min && x.from === scan.i);
  scan.minInitLine = reset ? reset.line : null;
  scan.swapLine = null;
  const A = scan.arr.replace(/\W/g, '');
  const SWAP = new RegExp(`^\\s*${A}\\s*\\[\\s*(${ID})\\s*\\]\\s*,\\s*${A}\\s*\\[\\s*(${ID})\\s*\\]\\s*=`);
  lines.forEach((t, k) => {
    const m = SWAP.exec(t);
    if (m && scan.swapLine == null && new Set([m[1], m[2]]).has(scan.min)) scan.swapLine = k + 1;
  });
  scan.returnLines = lineSet(lines, /^\s*return\b/);
  // Ascending when a new minimum is taken on arr[j] < arr[min].
  scan.asc = scan.op === '<' || scan.op === '<=';
  return scan;
}

export const scan = scanSelection;

export const legend = (s) => {
  const MIN = s && !s.asc ? 'maximum' : 'minimum';
  return [['key', `current ${MIN}`], ['hit', `compared: new ${MIN}`], ['cmp', `compared: not ${s && !s.asc ? 'larger' : 'smaller'}`], ['done', 'sorted (final place)']];
};

// The array plus i in one step's locals.
export function detectSelection(locals, scan) {
  if (!scan || !locals || scan.i == null) return null;
  const arr = locals[scan.arr];
  if (!Array.isArray(arr)) return null;
  const i = locals[scan.i];
  if (!isIdx(i, arr.length)) return null;
  return { arr, i };
}

// arr[:to] is in order and no value after it belongs before arr[to - 1].
export function prefixSettled(arr, to, asc) {
  for (let k = 0; k + 1 < to; k++) if (!inOrder(arr[k], arr[k + 1], asc)) return false;
  if (to <= 0 || to >= arr.length) return true;
  for (let k = to; k < arr.length; k++) if (!inOrder(arr[to - 1], arr[k], asc)) return false;
  return true;
}

// One frame per step (null where the step has no array + i in scope). Besides
// the contract fields: n, pass, passes, i, j, m, comparisons, swaps,
// selfSwaps, cmpTotal, sortedTo, cmp, swap, settled (read by the sim).
export function analyse(steps, scan) {
  let prev = null, comparisons = 0, swaps = 0, selfSwaps = 0, passCmp = 0;
  return steps.map((st) => {
    const loc = (st && st.locals) || {};
    const det = detectSelection(loc, scan);
    if (!det) return null;
    const { arr, i } = det, n = arr.length, A = scan.arr;
    const call = callId(st);
    if (prev && prev.call !== call) { comparisons = 0; swaps = 0; selfSwaps = 0; passCmp = 0; prev = null; }
    const f = {
      n, arr, call, i, pass: i + 1, passes: n - 1, cmpTotal: (n * (n - 1)) / 2,
      event: null, cmp: null, swap: null, settled: null, tone: '', warn: '',
    };
    const newPass = !!prev && prev.i !== i;
    if (newPass) { f.event = 'pass'; f.settled = prev.i; passCmp = 0; }
    const onCmp = st.line === scan.cmpLine;
    // j is live once this pass has compared; the min index once it was reset to i.
    const jv = loc[scan.j], mv = loc[scan.min];
    f.j = isIdx(jv, n) && jv > i && (passCmp > 0 || onCmp) ? jv : null;
    f.m = isIdx(mv, n) && mv >= i && st.line !== scan.minInitLine && !(newPass && mv !== i) ? mv : null;

    if (prev) {
      const ch = changedIdx(prev.arr, arr);
      if (ch.length === 2) { f.event = 'swap'; f.swap = ch; swaps++; }
    }
    if (onCmp && f.j != null && f.m != null) {
      comparisons++; passCmp++;
      f.event = f.event || 'compare';
      f.cmp = { j: f.j, m: f.m, x: arr[f.j], y: arr[f.m], result: cmpVals(arr[f.j], arr[f.m], scan.op), k: comparisons };
    }
    if (!f.event && prev && prev.i === i && prev.m != null && f.m != null && f.m !== prev.m) f.event = 'new-min';
    if (st.line === scan.swapLine && !f.event && f.m != null) {
      if (f.m === i) { f.event = 'self-swap'; selfSwaps++; } else f.event = 'swap-next';
    }
    if (scan.returnLines.has(st.line) && !f.event) f.event = 'done';
    Object.assign(f, { comparisons, swaps, selfSwaps });

    // Sorted prefix: at return the whole array if it really is sorted;
    // during pass i, arr[:i] when the snapshot proves it.
    if (f.event === 'done') f.sortedTo = prefixSettled(arr, n, scan.asc) ? n : null;
    else {
      f.sortedTo = prefixSettled(arr, i, scan.asc) ? i : null;
      // The swap (or self-swap) just placed arr[i]: it is final from this step on.
      if ((f.event === 'swap' || f.event === 'self-swap') && prefixSettled(arr, i + 1, scan.asc)) f.sortedTo = i + 1;
      if (f.sortedTo == null) f.warn = `${A}[:${i}] should hold the ${i} ${scan.asc ? 'smallest' : 'largest'} values in order, but does not — check the loop bounds`;
    }

    // Caption (plain text; the renderer escapes it).
    const MIN = scan.asc ? 'minimum' : 'maximum', SM = scan.asc ? 'smallest' : 'largest';
    const rest = `${A}[${i}..${n - 1}]`;
    if (f.event === 'swap') {
      const [a, b] = f.swap;
      f.caption = `swapped ${A}[${a}] ↔ ${A}[${b}] — ${fmt(arr[a])} is now final at ${A}[${a}], ${fmt(arr[b])} moves to ${A}[${b}]`;
    } else if (f.event === 'compare') {
      const c = f.cmp;
      const q = `comparison #${c.k}: ${A}[${c.j}]=${fmt(c.x)} ${scan.op} current ${MIN} ${A}[${c.m}]=${fmt(c.y)}`;
      f.caption = c.result == null ? `${q}?` : c.result ? `${q} → yes, new ${MIN}` : `${q} → no, ${fmt(c.y)} stays the ${MIN}`;
      f.tone = c.result ? 'warn' : '';
    } else if (f.event === 'new-min') {
      f.caption = `new ${MIN}: ${A}[${f.m}]=${fmt(arr[f.m])} (was ${fmt(prev.arr[prev.m])} at ${A}[${prev.m}])`;
    } else if (f.event === 'swap-next') {
      f.caption = `scan done: the ${SM} of ${rest} is ${fmt(arr[f.m])} at ${A}[${f.m}] → swap it into ${A}[${i}]`;
      f.tone = 'warn';
    } else if (f.event === 'self-swap') {
      f.caption = `scan done: the ${SM} of ${rest} is already at ${A}[${i}] → it swaps with itself, nothing moves`;
      f.tone = 'good';
    } else if (f.event === 'pass') {
      const ok = f.sortedTo != null && f.settled < f.sortedTo;
      f.caption = ok
        ? `pass ${f.pass} starts — ${fmt(arr[f.settled])} is final at ${A}[${f.settled}]; next, find the ${SM} of ${rest}`
        : `pass ${f.pass} starts`;
    } else if (f.event === 'done') {
      const self = selfSwaps ? ` + ${selfSwaps} self-swap${selfSwaps === 1 ? '' : 's'}` : '';
      f.caption = f.sortedTo === n
        ? `sorted ✓ — ${comparisons} comparisons (always n(n−1)/2 = ${f.cmpTotal}, whatever the input), ${swaps} swaps (at most n−1 = ${n - 1})${self}`
        : `returned, but ${A} is not sorted ✗`;
      f.tone = f.sortedTo === n ? 'good' : 'warn';
    } else if (prev && prev.event === 'compare' && prev.cmp.result && f.j === prev.cmp.j) {
      f.caption = `${scan.min} = ${scan.j}: remember ${A}[${f.j}]=${fmt(arr[f.j])} as the new ${MIN}`;
      f.tone = 'warn';
    } else if (st.line === scan.minInitLine) {
      f.caption = `pass ${f.pass}: assume ${A}[${i}]=${fmt(arr[i])} is the ${SM}, then scan ${A}[${i + 1}..${n - 1}]`;
    } else if (f.m != null) {
      f.caption = `pass ${f.pass}: scanning ${rest} — current ${MIN} ${fmt(arr[f.m])} at ${A}[${f.m}]`;
    } else {
      f.caption = `pass ${f.pass}: fill ${A}[${i}] with the ${SM} of ${rest}`;
    }

    // The pane's view of this step (sortFacts.js contract).
    f.name = A;
    f.markers = [
      { name: scan.i, idx: i, role: 'left' },
      ...(f.j != null ? [{ name: scan.j, idx: f.j, role: 'fast' }] : []),
      ...(f.m != null ? [{ name: scan.min, idx: f.m, role: 'min' }] : []),
    ];
    f.tags = {};
    if (f.sortedTo != null) tagRange(f.tags, 0, f.sortedTo, 'done');
    // After the swap the old minimum slot holds another value: no purple there.
    if (f.m != null && f.event !== 'swap') addTag(f.tags, f.m, 'key');
    if (f.cmp) addTag(f.tags, f.cmp.j, f.cmp.result ? 'hit' : 'cmp');
    f.badges = [
      { text: `pass ${f.pass} / ${f.passes}` },
      { text: `comparisons ${comparisons} of ${f.cmpTotal}`, title: 'Selection sort always compares n(n−1)/2 pairs, whatever the input' },
      { text: `swaps ${swaps} (≤ ${f.passes})${selfSwaps ? ` + ${selfSwaps} self` : ''}`, title: 'At most one swap per pass' },
    ];
    f.moves = f.swap ? swapMoves(f.swap[0], f.swap[1]) : [];
    f.flashes = [];
    if (f.event === 'new-min') f.flashes.push({ idx: f.m, cls: 'sb-pop' });
    if (f.event === 'self-swap') f.flashes.push({ idx: i, cls: 'tp-found' });
    if (f.event === 'pass' && f.sortedTo != null && f.settled < f.sortedTo) f.flashes.push({ idx: f.settled, cls: 'tp-found' });
    if (f.event === 'done' && !(prev && prev.event === 'done') && f.sortedTo === n) f.flashes.push(...flashAll(n));
    prev = f;
    return f;
  });
}
