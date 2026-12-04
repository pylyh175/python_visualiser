/* ═══════════════ Heap sort facts (pure — no DOM, no state) ═══════════════
   2026-12-02 heap sort design. Reads the running code once (scan) and the
   tracer's per-step snapshots (analyse) for an in-place max-heap sort: a sink
   (sift-down) function that compares arr[left] / arr[right] with
   arr[largest] for children 2·root + 1 / 2·root + 2 and swaps the root with
   the bigger child (recursive, or a while loop with root = largest), called
   from two loops: one that builds the heap (sink each parent, bottom up) and
   one that swaps arr[0] with the end of the heap and sinks the new root.
   Each frame carries the heap (size, value identities, the sink path) for the
   tree drawn under the bars. Frames follow sortFacts.js. */

import {
  ID, FLIP, codeLines, blockOf, defsOf, isIdx, callId, fmt, cmpVals, isSorted, changedIdx, addTag, swapMoves, flashAll,
} from '../kits/sortFacts.js';

export const NEEDS = 'No heap sort found — needs a sink (sift-down) function with left = 2 * root + 1, right = 2 * root + 2, checks like arr[left] > arr[largest], and a swap of arr[root] with arr[largest]; plus two for loops that call it: one that builds the heap, one that swaps arr[0] with the end and sinks again.';

const SUP = 'ᵃᵇᶜᵈᵉᶠᵍʰⁱʲᵏˡᵐⁿᵒᵖʳˢᵗᵘᵛʷˣʸᶻ';
const plural = (k, w) => `${k} ${w}${k === 1 ? '' : 's'}`;
export const levelOf = (k) => (k <= 0 ? 0 : Math.floor(Math.log2(k + 1)));

// `X[a], X[b] = X[b], X[a]` → { A: X, pair: [a, b] } (spaces dropped), else null.
function swapAny(t) {
  const m = new RegExp(`^\\s*(${ID})\\s*\\[([^\\]]+)\\]\\s*,\\s*(${ID})\\s*\\[([^\\]]+)\\]\\s*=\\s*(${ID})\\s*\\[([^\\]]+)\\]\\s*,\\s*(${ID})\\s*\\[([^\\]]+)\\]\\s*$`).exec(t);
  if (!m || new Set([m[1], m[3], m[5], m[7]]).size !== 1) return null;
  const [x, y, y2, x2] = [m[2], m[4], m[6], m[8]].map((v) => v.replace(/\s+/g, ''));
  return x === x2 && y === y2 ? { A: m[1], pair: [x, y] } : null;
}

// The sink function: children by formula, a check of each child against the
// largest so far (child > largest: a max-heap), the swap, and the way it goes
// on down (a call to itself, or root = largest in a loop).
function sinkOf(lines, d) {
  const params = ((/\(([^)]*)\)/.exec(lines[d.line - 1]) || [])[1] || '').split(',').map((p) => p.split('=')[0].trim()).filter(Boolean);
  const body = d.body;
  const norm = (t) => t.replace(/[\s()]/g, '');
  const ASSIGN = new RegExp(`^\\s*(${ID})\\s*=\\s*(.+)$`);
  let L = null, R = null, ROOT = null, leftLine = null, rightLine = null, rightPlus1 = false;
  for (const ln of body) {
    const m = ASSIGN.exec(lines[ln - 1]);
    if (!m) continue;
    const e = norm(m[2]);
    const kid = (c) => new RegExp(`^(?:2\\*(${ID})|(${ID})\\*2)\\+${c}$`).exec(e);
    let r = kid(1);
    if (r && !L) { L = m[1]; ROOT = r[1] || r[2]; leftLine = ln; continue; }
    r = kid(2);
    if (r && L && !R && (r[1] || r[2]) === ROOT) { R = m[1]; rightLine = ln; continue; }
    if (L && !R && e === `${L}+1`) { R = m[1]; rightLine = ln; rightPlus1 = true; }
  }
  if (!L || !R || !params.includes(ROOT)) return null;

  const check = (C) => {
    for (const ln of body) {
      const t = lines[ln - 1];
      let m = new RegExp(`(${ID})\\s*\\[\\s*${C}\\s*\\]\\s*(>=|>|<=|<)\\s*(${ID})\\s*\\[\\s*(${ID})\\s*\\]`).exec(t);
      if (m && m[1] === m[3] && m[4] !== C) return { line: ln, A: m[1], op: m[2], BIG: m[4] };
      m = new RegExp(`(${ID})\\s*\\[\\s*(${ID})\\s*\\]\\s*(>=|>|<=|<)\\s*(${ID})\\s*\\[\\s*${C}\\s*\\]`).exec(t);
      if (m && m[1] === m[4] && m[2] !== C) return { line: ln, A: m[1], op: FLIP[m[3]], BIG: m[2] };
    }
    return null;
  };
  const cl = check(L), cr = check(R);
  if (!cl || !cr || cl.A !== cr.A || cl.BIG !== cr.BIG || cl.op !== cr.op || !cl.op.startsWith('>')) return null;   // < : a min-heap
  const { A, BIG, op } = cl;

  // The bound: `C < SIZE` on the check line, or on an `if` above it.
  const bound = (C, at) => {
    const re = [new RegExp(`\\b${C}\\s*<\\s*(${ID})\\b`), new RegExp(`\\b(${ID})\\s*>\\s*${C}\\b(?!\\s*\\[)`)];
    for (let ln = at; ln >= body[0]; ln--) {
      for (const r of re) { const m = r.exec(lines[ln - 1]); if (m && m[1] !== A) return { line: ln, SIZE: m[1] }; }
      if (ln < at && !/^\s*(if|elif)\b/.test(lines[ln - 1])) break;
    }
    return null;
  };
  const bl = bound(L, cl.line), br = bound(R, cr.line);
  if (!bl || !br || bl.SIZE !== br.SIZE) return null;
  const SIZE = bl.SIZE;
  const lineOf = (re, from = 0) => body.find((ln) => ln >= from && re.test(lines[ln - 1])) ?? null;
  const assignTo = (C, from) => lineOf(new RegExp(`(?:^|:)\\s*${BIG}\\s*=\\s*${C}\\s*$`), from);
  const initLine = lineOf(new RegExp(`^\\s*${BIG}\\s*=\\s*${ROOT}\\s*$`));
  const stopLine = lineOf(new RegExp(`\\b(?:${BIG}\\s*(?:!=|==)\\s*${ROOT}|${ROOT}\\s*(?:!=|==)\\s*${BIG})\\b`));
  const sinkSwapLine = body.find((ln) => { const sw = swapAny(lines[ln - 1]); return sw && sw.A === A && sw.pair.includes(ROOT) && sw.pair.includes(BIG); }) ?? null;
  const recLine = d.calls >= 1 ? lineOf(new RegExp(`\\b${d.fn}\\s*\\(`)) : null;
  const nextLine = recLine ?? lineOf(new RegExp(`^\\s*${ROOT}\\s*=\\s*${BIG}\\s*$`));
  if (initLine == null || stopLine == null || sinkSwapLine == null || nextLine == null) return null;
  return {
    S: d.fn, sinkLines: new Set([d.line, ...body]), A, L, R, ROOT, BIG, SIZE, op, rightPlus1,
    leftLine, rightLine, initLine, stopLine, sinkSwapLine, nextLine, recursive: recLine != null,
    checkAt: new Map([[cl.line, L], [cr.line, R]]),
    boundAt: new Map([[bl.line, L], [br.line, R]].filter(([ln]) => ln !== cl.line && ln !== cr.line)),
    assignAt: new Map([[assignTo(L, cl.line), L], [assignTo(R, cr.line), R]].filter(([ln]) => ln != null)),
  };
}

// The two loops that call sink: build (no swap) and extract (swaps index 0).
function loopsOf(lines, s) {
  const FOR = new RegExp(`^\\s*for\\s+(${ID})\\s+in\\s+range\\s*\\(`);
  const CALL = new RegExp(`\\b${s.S}\\s*\\(`);
  const loops = [];
  for (let k = 1; k <= lines.length; k++) {
    const m = FOR.exec(lines[k - 1]);
    if (!m || s.sinkLines.has(k)) continue;
    const body = blockOf(lines, k);
    const callLine = body.find((ln) => CALL.test(lines[ln - 1]));
    if (!callLine) continue;
    const sw = body.map((ln) => ({ ln, sw: swapAny(lines[ln - 1]) })).find((x) => x.sw && x.sw.pair.includes('0'));
    loops.push({ k, V: m[1], body, callLine, sw });
  }
  const build = loops.find((l) => !l.sw);
  const extract = build && loops.find((l) => l.sw && l.k > build.k);
  if (!extract) return null;
  const endVar = extract.sw.sw.pair.find((x) => x !== '0');
  if (!new RegExp(`^${ID}$`).test(endVar)) return null;
  return {
    MA: extract.sw.sw.A, buildVar: build.V, endVar,
    buildLines: new Set([build.k, ...build.body]), extractLines: new Set([extract.k, ...extract.body]),
    buildFor: build.k, extractFor: extract.k, buildCallLine: build.callLine, extractSwapLine: extract.sw.ln, extractCallLine: extract.callLine,
  };
}

export function scan(code) {
  const lines = codeLines(code);
  for (const d of defsOf(lines)) {
    const s = sinkOf(lines, d);
    const m = s && loopsOf(lines, s);
    if (m) return { ...s, ...m };
  }
  return null;
}

export const legend = () => [
  ['heap', 'heap-ordered: parent ≥ children'],
  ['hit', 'value being sunk'],
  ['cmp', 'children compared'],
  ['largest', 'largest so far'],
  ['done', 'final position (sorted tail)'],
];

// One frame per step (null where the array is not in scope). Besides the
// contract fields: n, event, phase, heapSize, comparisons, buildComparisons,
// sinkSwaps, rootSwaps, sinkDepth, maxSinkDepth, stable, ids (read by the sim).
export function analyse(steps, s) {
  const { A, MA, S, L, R, ROOT, BIG, SIZE } = s;
  let ids = null, dupTag = null, prevArr = null, prev = null;
  let phase = 0, heapSize = 0, builtFrom = 0, mainId = null, finished = false;
  let comparisons = 0, buildComparisons = null, sinkSwaps = 0, rootSwaps = 0, maxSinkDepth = 0;
  let ep = null;   // the sink in progress: { outerId, path, swaps, phase, root0, startLab, closed }
  const seenCalls = new Set();
  const seenVars = new Map();   // call id → names assigned in that call (locals are innermost-wins: a callee sees its caller's)

  return steps.map((st, idx) => {
    const loc = (st && st.locals) || {};
    const arr = Array.isArray(loc[A]) ? loc[A] : Array.isArray(loc[MA]) ? loc[MA] : null;
    if (!arr) return null;
    const n = arr.length;
    if (!ids) {
      ids = arr.map((_, k) => k);
      const seen = new Map();
      dupTag = arr.map((x) => { const key = JSON.stringify(x); const c = seen.get(key) || 0; seen.set(key, c + 1); return c; });
      const many = new Set([...seen].filter(([, c]) => c > 1).map(([key]) => key));
      dupTag = dupTag.map((c, k) => (many.has(JSON.stringify(arr[k])) ? SUP[c] || `#${c + 1}` : ''));
      heapSize = n;
      builtFrom = Math.floor(n / 2);
    }
    const tagOf = (id, x) => (id != null && dupTag[id] ? `${fmt(x)}${dupTag[id]}` : null);
    const lab = (k) => (isIdx(k, n) ? tagOf(ids[k], arr[k]) || fmt(arr[k]) : '?');

    const stack = st.stack || [];
    const call = callId(st);
    const inSink = stack.length > 0 && stack[stack.length - 1].fn === S;
    const sinks = stack.filter((fr) => fr.fn === S);
    const before = steps[idx - 1];
    const ran = before && callId(before) === call ? before.line : null;
    const rets = new Set((st.ret || []).map((r) => r.id));
    const entered = call != null && !seenCalls.has(call);
    if (call != null) seenCalls.add(call);
    if (!seenVars.has(call)) seenVars.set(call, new Set());
    const vars = seenVars.get(call);
    if (inSink) {
      if (ran === s.initLine) { vars.clear(); vars.add(BIG); }
      if (!s.recursive && ran === s.nextLine) vars.clear();
      if (ran === s.leftLine) vars.add(L);
      if (ran === s.rightLine) vars.add(R);
    }
    const val = (name) => (inSink && vars.has(name) && Number.isInteger(loc[name]) ? loc[name] : null);
    const root = inSink && Number.isInteger(loc[ROOT]) ? loc[ROOT] : null;
    const size = inSink && Number.isInteger(loc[SIZE]) ? loc[SIZE] : null;
    const lv = val(L), rv = val(R), bv = val(BIG);

    // Phases: from the main loops' lines (outside sink).
    let phaseStart = 0;
    if (!inSink && mainId == null && (s.buildLines.has(st.line) || s.extractLines.has(st.line))) mainId = call;
    const inMain = !inSink && call === mainId && mainId != null;
    if (inMain && phase === 0 && s.buildLines.has(st.line)) { phase = 1; phaseStart = 1; }
    else if (inMain && phase <= 1 && s.extractLines.has(st.line)) { buildComparisons = comparisons; phase = 2; phaseStart = 2; }
    if (mainId != null && !finished && (rets.has(mainId) || !stack.some((fr) => fr.id === mainId)
      || (inMain && phase === 2 && !s.extractLines.has(st.line)))) finished = true;

    // The sink in progress: one per outermost sink call.
    if (ep && ep.closed && !inSink) ep = null;
    if (inSink && (!ep || ep.outerId !== sinks[0].id)) {
      const a0 = sinks[0].args && sinks[0].args[ROOT];
      const r0 = Number.isInteger(a0) ? a0 : root;
      ep = { outerId: sinks[0].id, path: [r0], swaps: 0, phase, root0: r0, startLab: lab(r0), closed: false };
    }
    const ch = prevArr ? changedIdx(prevArr, arr) : [];

    let event;
    if (finished) event = 'done';
    else if (inSink && rets.has(call)) event = sinks.length === 1 ? 'sink-done' : 'unwind';
    else if (inSink && entered) event = sinks.length === 1 ? 'sink-enter' : 'sink-deeper';
    else if (inSink && ran === s.sinkSwapLine) event = 'sink-swap';
    else if (inSink && ran === s.stopLine) event = 'stop';
    else if (inSink && s.checkAt.has(ran)) event = 'check';
    else if (inSink && s.boundAt.has(ran)) event = 'bound';
    else if (inSink && s.assignAt.has(ran)) event = 'pick';
    else if (inSink && ran === s.rightLine) event = 'children';
    else if (inSink && ran === s.leftLine) event = 'left';
    else if (inSink && ran === s.initLine) event = 'init';
    else if (inSink && !s.recursive && ran === s.nextLine) event = 'sink-next';
    else if (inSink) event = 'sink';
    else if (inMain && ran === s.extractSwapLine) event = 'extract-swap';
    else if (phaseStart === 1) event = 'phase1';
    else if (phaseStart === 2) event = 'built';
    else if (inMain && st.line === s.extractSwapLine) event = 'extract';
    else if (inMain && st.line === s.buildCallLine) event = 'build-next';
    else if (inMain) event = 'loop';
    else event = phase === 0 ? 'start' : 'idle';

    // The stop decision can share a step with the return (the check was the last line).
    const stopHere = inSink && ran === s.stopLine;
    let cmp = null, end = null;
    if (event === 'check' && inSink) {
      const C = s.checkAt.get(ran), c = C === L ? lv : rv;
      if (c != null && size != null && c < size && isIdx(c, n) && isIdx(bv, n)) {
        comparisons++;
        // The assignment has not run yet: arr[largest] is still the value it was compared with.
        cmp = { C, c, k: comparisons, res: cmpVals(arr[c], arr[bv], s.op), tie: JSON.stringify(arr[c]) === JSON.stringify(arr[bv]) };
      }
    }
    if (event === 'sink-swap' && isIdx(root, n) && isIdx(bv, n)) {
      sinkSwaps++;
      ep.swaps++;
      ep.path.push(bv);
      [ids[root], ids[bv]] = [ids[bv], ids[root]];
    } else if (event === 'extract-swap') {
      end = loc[s.endVar];
      rootSwaps++;
      if (isIdx(end, n)) { [ids[0], ids[end]] = [ids[end], ids[0]]; heapSize = end; }
    } else if (ch.length === 2) [ids[ch[0]], ids[ch[1]]] = [ids[ch[1]], ids[ch[0]]];
    else if (ch.length) for (const k of ch) ids[k] = null;   // written some other way: identity unknown
    if (event === 'sink-done') {
      ep.closed = true;
      if (ep.phase === 1) builtFrom = Math.min(builtFrom, ep.root0);
    }
    const sinkingAt = ep && !ep.closed ? ep.path[ep.path.length - 1] : null;
    const sinkDepth = ep ? ep.path.length - 1 : 0;
    maxSinkDepth = Math.max(maxSinkDepth, sinkDepth);
    if (event === 'extract') end = loc[s.endVar];

    const f = {
      n, arr, event, phase, heapSize: phase === 2 ? heapSize : n, comparisons, buildComparisons, sinkSwaps, rootSwaps,
      sinkDepth, maxSinkDepth, root, left: lv, right: rv, largest: bv, size, cmp, ids: [...ids], tone: '', warn: '',
    };

    // Heap checks (invariants): parents ≥ children inside the heap; the tail sorted and ≥ the heap.
    const heapBad = (m) => {
      for (let c = 1; c < m; c++) { const p = (c - 1) >> 1; if (cmpVals(arr[c], arr[p], '>') === true) return [p, c]; }
      return null;
    };
    if (event === 'built' || (event === 'sink-done' && ep.phase === 2)) {
      const bad = heapBad(event === 'built' ? n : heapSize);
      if (bad) f.warn = `not a max-heap: ${MA}[${bad[0]}] = ${lab(bad[0])} is smaller than its child ${MA}[${bad[1]}] = ${lab(bad[1])}`;
    }
    if (event === 'extract-swap' && isIdx(end, n)) {
      const big = arr.slice(0, end).findIndex((x) => cmpVals(x, arr[end], '>') === true);
      if (big >= 0) f.warn = `${MA}[${end}] = ${lab(end)} is not the largest: ${MA}[${big}] = ${lab(big)} is still in the heap — the root was not the max`;
      else if (!isSorted(arr, end, n)) f.warn = `the sorted tail ${MA}[${end}..${n - 1}] is out of order`;
    }

    // Stability: equal values in their input order (identities rising)?
    const flips = [];
    arr.forEach((x, k) => {
      for (let m = k + 1; m < n; m++) {
        if (ids[k] != null && ids[m] != null && dupTag[ids[k]] && JSON.stringify(arr[m]) === JSON.stringify(x) && ids[m] < ids[k]) flips.push([k, m]);
      }
    });
    f.stable = flips.length === 0;

    // Caption (plain text; the renderer escapes it).
    const call3 = (r, sz = size) => `${S}(${A}, ${sz}, ${r})`;
    const kids = (r) => {
      const a = 2 * r + 1, b = 2 * r + 2, sz = size ?? n;
      if (a >= sz) return 'none';
      return b >= sz ? 'one' : 'two';
    };
    const stopTxt = () => {
      const r = root, sz = size;
      if (bv !== r) return `${BIG} = ${bv} ≠ ${ROOT} = ${r}: the child ${lab(bv)} is bigger than ${lab(r)} → swap them`;
      const k = kids(r);
      if (k === 'none') return `leaf: index ${r} has no children inside the heap (2·${r}+1 = ${2 * r + 1} ≥ ${sz}) — ${lab(r)} stays here, stop`;
      if (k === 'one') return `${lab(r)} ≥ its only child ${lab(2 * r + 1)} (its right child, index ${2 * r + 2}, is outside the heap) — this subtree is a heap again, stop`;
      return `${lab(r)} ≥ both children ${lab(2 * r + 1)} and ${lab(2 * r + 2)} — this subtree is a heap again, stop`;
    };
    const kidTxt = (c, sz) => (c < sz ? lab(c) : c < n ? `in the sorted tail` : 'past the end');
    if (event === 'done') {
      const nlogn = Math.round(n * Math.log2(Math.max(n, 1)));
      const ok = isSorted(arr);
      let stab = ' Not stable in general: equal items can change order.';
      if (dupTag.some(Boolean)) {
        if (flips.length) { const [k, m] = flips[0]; stab = ` Not stable ✗: ${lab(k)} ended before ${lab(m)}.`; }
        else stab = ' Equal values kept their order here, but only by luck: heap sort is not stable.';
      }
      f.caption = ok
        ? `sorted ✓ — ${comparisons} comparisons, ${sinkSwaps} sink swaps + ${rootSwaps} root swaps. Like merge sort, heap sort costs about n·log₂n ≈ ${nlogn} for ANY input (quick sort's worst case is n(n−1)/2 = ${(n * (n - 1)) / 2}), but it sorts in place: no extra buffer.${
          buildComparisons != null ? ` Building the heap took only ${buildComparisons} comparisons (O(n)).` : ''}${stab}`
        : `returned, but ${MA} is not sorted ✗`;
      f.tone = ok ? 'good' : 'warn';
    } else if (event === 'start') {
      f.caption = `${MA} has ${plural(n, 'item')}, read as a binary tree: index i has children 2i+1 and 2i+2, so ${MA}[0] is the root`;
    } else if (event === 'phase1') {
      const lf = Math.floor(n / 2);
      f.caption = n < 2 ? `phase 1: build a max-heap — ${plural(n, 'item')} is already a heap`
        : `phase 1: build a max-heap. Indexes ${lf}–${n - 1} are leaves (no children), each already a heap of one — so sink the parents ${lf - 1}, ${lf > 1 ? `${lf - 2}, …, ` : ''}0, from the bottom up`;
    } else if (event === 'build-next') {
      const i = loc[s.buildVar];
      f.caption = `next parent: ${s.buildVar} = ${i} → ${S}(${MA}, ${n}, ${i}) sinks ${lab(i)} until it is ≥ its children`;
    } else if (event === 'built') {
      f.caption = `heap built ✓ — every parent ≥ its children, so the largest item ${lab(0)} is at the root${
        buildComparisons != null ? ` (${buildComparisons} comparisons: building a heap is O(n))` : ''}. Phase 2: move the max to the end, ${plural(Math.max(n - 1, 0), 'round')}`;
      f.tone = f.warn ? 'warn' : 'good';
    } else if (event === 'extract') {
      f.caption = `round ${rootSwaps + 1}/${n - 1}: the root ${lab(0)} is the largest of the heap ${MA}[0..${end}] → swap it with the last heap item ${MA}[${end}] = ${lab(end)}`;
    } else if (event === 'extract-swap') {
      f.caption = `${lab(end)} is in its final place ${MA}[${end}]; the heap shrinks to ${MA}[0..${end - 1}] (${plural(end, 'item')})${
        end > 1 ? ` — ${lab(0)} at the root breaks the heap: sink it` : ' — one item left, the smallest: it is final too'}`;
      f.tone = f.warn ? 'warn' : 'good';
    } else if (event === 'loop') {
      f.caption = phase === 1
        ? (builtFrom === 0 ? 'every parent has been sunk — phase 1 is done' : `${s.buildVar} loop: on to the next parent to the left, index ${builtFrom - 1}`)
        : heapSize <= 1 ? 'one item left in the heap: the smallest, already in place' : `next round: the heap is ${MA}[0..${heapSize - 1}], the sorted tail ${MA}[${heapSize}..${n - 1}]`;
    } else if (event === 'sink-enter') {
      f.caption = ep.phase === 2 && size <= 1 ? `${call3(root)}: a heap of one item — nothing to repair`
        : ep.phase === 2
        ? `${call3(root)}: repair the heap ${A}[0..${size - 1}] — sink ${lab(root)} from the root while a child is bigger`
        : `${call3(root)}: sink ${lab(root)} from index ${root} — the subtrees below it are heaps already, only ${lab(root)} may be out of place`;
    } else if (event === 'sink-deeper' || event === 'sink-next') {
      f.caption = `${event === 'sink-next' ? `${ROOT} = ${root}: ` : `${call3(root)}: `}keep sinking ${lab(root)}, now at index ${root} (level ${levelOf(root)})`;
    } else if (event === 'init') {
      f.caption = `${BIG} = ${ROOT} = ${root}: start by assuming the parent ${lab(root)} is the largest of it and its children`;
    } else if (event === 'left') {
      f.caption = `the children of index ${root} sit at 2·${root}+1 and 2·${root}+2: ${L} = 2·${root}+1 = ${lv} (${kidTxt(lv, size)})`;
    } else if (event === 'children') {
      const both = rv < size ? `values ${lab(lv)} and ${lab(rv)}` : lv < size ? `only the left child ${lab(lv)} is inside the heap of ${size}` : `both are outside the heap of ${size}`;
      f.caption = `children of index ${root}: ${L} = ${lv}, ${R} = ${s.rightPlus1 ? `${L}+1` : `2·${root}+2`} = ${rv} (${both})`;
    } else if (event === 'check' || event === 'bound') {
      const C = (event === 'check' ? s.checkAt : s.boundAt).get(ran), c = C === L ? lv : rv, side = C === L ? 'left' : 'right';
      if (c == null || size == null) f.caption = `${side} child check`;
      else if (c >= size) f.caption = `${C} = ${c} is not < ${SIZE} = ${size}: no ${side} child inside the heap${c < n ? ` (${A}[${c}] = ${lab(c)} is in the sorted tail)` : ''} — skip`;
      else if (event === 'bound') f.caption = `${C} = ${c} < ${SIZE} = ${size}: the ${side} child is inside the heap — compare it`;
      else if (cmp) {
        const q = `comparison #${cmp.k}: ${side} child ${A}[${c}] = ${lab(c)} ${s.op} ${A}[${BIG}] = ${lab(bv)}?`;
        if (cmp.res == null) f.caption = `${q} (these values cannot be compared)`;
        else if (cmp.res) f.caption = `${q} → yes: ${lab(c)} is bigger${cmp.tie ? ' (equal counts with >=)' : ''}, so ${BIG} becomes ${c}`;
        else if (cmp.tie) f.caption = `${q} → no: ${fmt(arr[c])} is not ${s.op} ${fmt(arr[bv])}, so ${BIG} stays ${bv} — on a tie the ${bv === root ? 'parent stays put' : 'left child keeps largest'}`;
        else f.caption = `${q} → no: ${BIG} stays ${bv}`;
        f.tone = cmp.res ? 'warn' : '';
      } else f.caption = `${side} child check`;
    } else if (event === 'pick') {
      f.caption = `${BIG} = ${s.assignAt.get(ran)} = ${bv}: ${lab(bv)} is the largest so far`;
    } else if (event === 'stop') {
      f.caption = stopTxt();
      f.tone = bv !== root ? 'warn' : 'good';
    } else if (event === 'sink-swap') {
      f.caption = `sink swap #${sinkSwaps}: ${lab(root)} moves up to ${A}[${root}], ${lab(bv)} moves down to ${A}[${bv}]`;
    } else if (event === 'unwind') {
      const up = sinks[sinks.length - 2].args && sinks[sinks.length - 2].args[ROOT];
      f.caption = stopHere ? stopTxt() : `${call3(root)} returns to ${call3(up)} — the recursive call was its last line, so it returns too`;
      if (stopHere) f.tone = 'good';
    } else if (event === 'sink-done') {
      const pos = ep.path[ep.path.length - 1];
      const sum = ep.phase === 2
        ? (size <= 1 ? 'a heap of one item is already a heap'
          : ep.swaps ? `heap repaired after ${plural(ep.swaps, 'sink swap')}: ${lab(0)} is the new root, the largest of the ${plural(size, 'item')} left`
            : `nothing moved: ${lab(0)} is already the largest of the ${plural(size, 'item')} left`)
        : ep.swaps ? `${ep.startLab} sank ${plural(ep.swaps, 'level')} to index ${pos} — the subtree at index ${ep.root0} is now a heap`
          : `${ep.startLab} was already ≥ its children — nothing moved; the subtree at index ${ep.root0} is a heap`;
      f.caption = stopHere ? `${stopTxt()}. ${sum[0].toUpperCase()}${sum.slice(1)}` : sum;
      f.tone = f.warn ? 'warn' : 'good';
    } else if (event === 'sink') {
      f.caption = sinkingAt != null ? `${S}: sinking ${lab(sinkingAt)} at index ${sinkingAt}` : `${S}`;
    } else f.caption = `${MA}[0..${n - 1}]`;

    // The pane's view of this step (sortFacts.js contract).
    f.name = inSink ? A : MA;
    f.markers = [];
    if (inSink && !finished) {
      if (isIdx(root, n)) f.markers.push({ name: ROOT, idx: root, role: 'min' });
      if (isIdx(lv, n)) f.markers.push({ name: L, idx: lv, role: 'left' });
      if (isIdx(rv, n)) f.markers.push({ name: R, idx: rv, role: 'right' });
    } else if (event === 'build-next' && isIdx(loc[s.buildVar], n)) f.markers.push({ name: s.buildVar, idx: loc[s.buildVar], role: 'fast' });
    else if ((event === 'extract' || event === 'extract-swap') && isIdx(end, n)) f.markers.push({ name: s.endVar, idx: end, role: 'fast' });

    f.tags = {};
    const liveKids = inSink && !['sink-swap', 'unwind', 'sink-done', 'sink-enter', 'sink-deeper', 'sink-next'].includes(event);
    for (let k = 0; k < n; k++) {
      let t;
      if (finished) t = isSorted(arr) ? 'done' : null;
      else if (k === sinkingAt) t = 'hit';
      else if (liveKids && (k === lv || k === rv) && size != null && k < size) t = 'cmp';
      else if ((event === 'extract' && (k === 0 || k === end)) || (event === 'extract-swap' && k === 0 && end > 1)) t = 'hit';
      else if (event === 'build-next' && k === loc[s.buildVar]) t = 'hit';
      else if (phase === 2 && (k >= heapSize || heapSize <= 1)) t = 'done';
      else if (phase === 2 || (phase === 1 && k >= builtFrom)) t = 'heap';
      if (t) addTag(f.tags, k, t);
      if (!finished && liveKids && k === bv) addTag(f.tags, k, 'largest');
    }
    f.labels = {};
    arr.forEach((x, k) => { const t = tagOf(ids[k], x); if (t) f.labels[k] = t; });
    f.heap = { size: f.heapSize, ids: ids.map((x, k) => (x == null ? `w${k}` : x)), path: ep ? [...ep.path] : [] };
    f.badges = [
      { text: finished ? 'sorted' : phase === 2 ? `phase 2: take max ×${rootSwaps}/${Math.max(n - 1, 0)}` : phase === 1 ? 'phase 1: build heap' : 'not started', tone: finished ? 'good' : undefined },
      { text: `${SIZE} ${f.heapSize}`, title: `Items still in the heap: ${MA}[0..${f.heapSize - 1}]. Everything after it is the sorted tail` },
      { text: `${S} depth ${inSink ? sinkDepth : 0} (max ${maxSinkDepth})`, title: `How many levels the current ${S} has moved its value down. At most the tree's height, ⌊log₂n⌋ = ${levelOf(Math.max(n - 1, 0))}` },
      { text: `comparisons ${comparisons}`, title: `About n·log₂n ≈ ${Math.round(n * Math.log2(Math.max(n, 1)))} for any input` },
      { text: `${S} swaps ${sinkSwaps}` },
      { text: `root swaps ${rootSwaps}`, title: 'Each moves the current max to its final place at the end of the heap' },
    ];
    f.moves = ch.length === 2 ? swapMoves(ch[0], ch[1]) : [];
    f.writes = ch.length && ch.length !== 2 ? ch : [];
    f.flashes = event === 'done' && !(prev && prev.event === 'done') && isSorted(arr) ? flashAll(n)
      : event === 'extract-swap' && isIdx(end, n) ? [{ idx: end, cls: 'tp-found' }] : [];
    prevArr = arr;
    prev = f;
    return f;
  });
}
