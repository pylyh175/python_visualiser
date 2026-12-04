/* ═══════════════ Merge sort facts (pure — no DOM, no state) ═══════════════
   2026-12-02 merge sort design. Reads the running code once (scan) and the
   tracer's per-step snapshots (analyse) for a top-down merge sort on index
   ranges of one list: a function that calls itself twice (left half, right
   half), a merge that takes front items of the two halves into a buffer
   (shared temp, or a list made inside the merge) and a copy back into arr.
   Each frame carries the active call's range (from the call stack's
   arguments: locals are innermost-wins), the halves being merged, the buffer
   as a lane under the bars, values flying between them, stability tags on
   duplicate values, and the whole split plan as a range tree.
   Frames follow sortFacts.js. */

import {
  ID, codeLines, blockOf, defsOf, isIdx, callId, fmt, cmpVals, isSorted, changedIdx, addTag, flashAll,
} from '../kits/sortFacts.js';

export const NEEDS = 'No merge sort found — needs a function that calls itself on both halves, a merge loop taking arr[left] / arr[right] into a buffer (temp[i] = arr[left]), and a copy back (arr[i] = temp[i]).';

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const plural = (k, w) => `${k} ${w}${k === 1 ? '' : 's'}`;
const SUP = 'ᵃᵇᶜᵈᵉᶠᵍʰⁱʲᵏˡᵐⁿᵒᵖʳˢᵗᵘᵛʷˣʸᶻ';
const list = (xs) => `[${xs.map(fmt).join(', ')}]`;

// Source scan. Needs: a function whose body calls itself at least twice;
// take lines `T[k] = A[X]` or `T.append(A[X])` reading two index names (the
// halves' fronts); a comparison of A[X] with A[Y]; a copy back `A[…] = T[…]`.
// Also read: which name is the right half (initialised with a + 1), the
// "half used up?" checks before the comparison, the increments, the merge
// loop, the split variable and the line that calls the merge.
export function scan(code) {
  const lines = codeLines(code);
  const defs = defsOf(lines);
  const rec = defs.find((d) => d.calls >= 2);
  if (!rec) return null;
  const TAKE = new RegExp(`^\\s*(${ID})\\s*\\[\\s*(${ID})\\s*\\]\\s*=\\s*(${ID})\\s*\\[\\s*(${ID})\\s*\\]\\s*$`);
  const APPEND = new RegExp(`^\\s*(${ID})\\s*\\.\\s*append\\s*\\(\\s*(${ID})\\s*\\[\\s*(${ID})\\s*\\]\\s*\\)\\s*$`);
  const takes = lines.flatMap((t, k) => {
    let m = TAKE.exec(t);
    if (m) return [{ line: k + 1, T: m[1], slot: m[2], A: m[3], X: m[4] }];
    m = APPEND.exec(t);
    return m ? [{ line: k + 1, T: m[1], slot: null, A: m[2], X: m[3] }] : [];
  });
  for (const t0 of takes) {
    const { T, A } = t0;
    if (T === A) continue;
    const mine = takes.filter((t) => t.T === T && t.A === A);
    const vars = [...new Set(mine.map((t) => t.X))];
    if (vars.length !== 2) continue;
    const at = (re) => lines.findIndex((t) => re.test(t)) + 1 || null;
    const ix = (v) => `${A}\\s*\\[\\s*${v}\\s*\\]`;
    const CMP = new RegExp(`${ix(`(${vars[0]}|${vars[1]})`)}\\s*(<=|>=|<|>)\\s*${ix(`(${vars[0]}|${vars[1]})`)}`);
    const cmpLine = lines.findIndex((t) => { const m = CMP.exec(t); return m && m[1] !== m[3]; }) + 1 || null;
    if (!cmpLine) continue;
    const COPY = new RegExp(`^\\s*${A}\\s*\\[([^\\]]+)\\]\\s*=\\s*${T}\\s*\\[([^\\]]+)\\]\\s*$`);
    const copyLine = at(COPY);
    if (!copyLine) continue;
    const [, copyA, copyT] = COPY.exec(lines[copyLine - 1]).map((x) => x.trim());
    // The right half's index starts one past the middle: `right = mid + 1`.
    const initOf = (v) => lines.map((t, k) => [new RegExp(`^\\s*${v}\\s*=\\s*([^=].*)$`).exec(t), k + 1]).find(([m]) => m);
    const plusOne = (v) => { const i = initOf(v); return i && /\+\s*1\b/.test(i[0][1]); };
    let [L, R] = vars;
    if (plusOne(L) && !plusOne(R)) [L, R] = [R, L];
    else if (!plusOne(R)) { const m = CMP.exec(lines[cmpLine - 1]); L = m[1]; R = m[3]; }
    const home = defs.filter((d) => d.body.includes(cmpLine)).pop();
    if (!home) continue;
    const cm = CMP.exec(lines[cmpLine - 1]);
    // The loop around the comparison (for or while) and its body.
    const loopLine = home.body.filter((ln) => ln < cmpLine && /^\s*(for|while)\b/.test(lines[ln - 1]) && blockOf(lines, ln).includes(cmpLine)).pop() || null;
    const loopBody = loopLine ? blockOf(lines, loopLine) : [];
    const COND = /^\s*(?:if|elif)\s+(.+?)\s*:\s*$/;
    const checks = loopBody.filter((ln) => ln < cmpLine).flatMap((ln) => {
      const m = COND.exec(lines[ln - 1]);
      if (!m || new RegExp(`${A}\\s*\\[`).test(m[1])) return [];
      const v = new RegExp(`\\b${L}\\b`).test(m[1]) ? L : new RegExp(`\\b${R}\\b`).test(m[1]) ? R : null;
      return v ? [{ line: ln, v, cond: m[1], block: blockOf(lines, ln) }] : [];
    });
    const cmpBlock = blockOf(lines, cmpLine);
    const winTake = mine.find((t) => cmpBlock.includes(t.line));
    const copyLoop = defs.flatMap((d) => d.body).filter((ln) => ln < copyLine && /^\s*for\b/.test(lines[ln - 1]) && blockOf(lines, ln).includes(copyLine)).pop() || null;
    const recCalls = rec.body.filter((ln) => new RegExp(`\\b${rec.fn}\\s*\\(`).test(lines[ln - 1]));
    const firstCall = new RegExp(`\\b${rec.fn}\\s*\\((.*)\\)`).exec(lines[recCalls[0] - 1]);
    const midVar = rec.body.filter((ln) => ln < recCalls[0]).map((ln) => new RegExp(`^\\s*(${ID})\\s*=[^=]`).exec(lines[ln - 1]))
      .filter((m) => m && firstCall && new RegExp(`\\b${m[1]}\\b`).test(firstCall[1])).map((m) => m[1]).pop() || null;
    const INC = (v) => new RegExp(`^\\s*${v}\\s*\\+=\\s*1\\s*$`);
    return {
      fn: rec.fn, mergeFn: home.fn, A, T, L, R, op: cm[2], cmpLeft: cm[1],
      cmpLine, winVar: winTake ? winTake.X : null,
      takeLines: new Map(mine.map((t) => [t.line, { X: t.X, slot: t.slot }])),
      initLines: new Map([L, R].map((v) => [initOf(v) && initOf(v)[1], v]).filter(([ln]) => ln)),
      copyA: new RegExp(`^${ID}$`).test(copyA) ? copyA : null, copyT: new RegExp(`^${ID}$`).test(copyT) ? copyT : null,
      checks, loopLine, loopBody: new Set(loopBody),
      loopVar: loopLine ? (/^\s*for\s+(\w+)/.exec(lines[loopLine - 1]) || [])[1] || null : null,
      incLines: new Map(lines.flatMap((t, k) => (INC(L).test(t) ? [[k + 1, L]] : INC(R).test(t) ? [[k + 1, R]] : []))),
      copyLine, copyLoop,
      midVar, midLine: midVar ? rec.body.find((ln) => new RegExp(`^\\s*${midVar}\\s*=[^=]`).test(lines[ln - 1])) : null,
      recCalls,
      mergeCallLine: home.fn !== rec.fn ? rec.body.find((ln) => new RegExp(`\\b${home.fn}\\s*\\(`).test(lines[ln - 1])) || null : null,
    };
  }
  return null;
}

export const legend = () => [
  ['lhalf', 'left half'],
  ['rhalf', 'right half'],
  ['taken', 'already copied into temp'],
  ['hit', 'front item taken'],
  ['cmp', 'compared, waits'],
  ['sorted', 'sorted run (not final)'],
  ['out', 'outside the current call'],
  ['done', 'final position'],
];

// The split plan: every call merge sort will make on lo..hi (mid = middle,
// rounded down), known before any value is looked at.
function planOf(lo, hi, depth, out = []) {
  out.push({ lo, hi, depth });
  if (lo < hi) {
    const mid = Math.floor((lo + hi) / 2);
    planOf(lo, mid, depth + 1, out);
    planOf(mid + 1, hi, depth + 1, out);
  }
  return out;
}

// One frame per step (null where arr is not in scope). Besides the contract
// fields: n, event, lo, mid, hi, depth, maxDepth, calls, comparisons, free,
// tempWrites, copies, take ({ k, src, half, value, free }), cmp, stable, ids.
export function analyse(steps, s) {
  const { A, T, L, R } = s;
  const nodes = new Map();       // recursive call id → { id, lo, hi, depth, mid, done, label }
  const merges = new Map();      // recursive call id → its merge's state
  let plan = null, planOk = true;
  let comparisons = 0, free = 0, writes = 0, copies = 0, maxDepth = 0, calls = 0;
  let prev = null, rootId = null, finished = false;
  let ids = null, tids = [], dupTag = null, ties = [];

  return steps.map((st, idx) => {
    const loc = (st && st.locals) || {};
    const arr = loc[A];
    if (!Array.isArray(arr)) return null;
    const n = arr.length;
    const buf = Array.isArray(loc[T]) ? loc[T] : null;
    // Identity of every value (its index in the input), for the stability tags.
    if (!ids) {
      ids = arr.map((_, k) => k);
      const seen = new Map();
      dupTag = arr.map((x) => { const key = JSON.stringify(x); const c = seen.get(key) || 0; seen.set(key, c + 1); return c; });
      const many = new Set([...seen].filter(([, c]) => c > 1).map(([key]) => key));
      dupTag = dupTag.map((c, k) => (many.has(JSON.stringify(arr[k])) ? SUP[c] || `#${c + 1}` : ''));
    }
    const tagOf = (id, x) => (id != null && dupTag[id] ? `${fmt(x)}${dupTag[id]}` : null);
    const recs = (st.stack || []).filter((fr) => fr.fn === s.fn);
    const call = callId(st);
    const before = steps[idx - 1];
    const ran = before && callId(before) === call ? before.line : null;
    const rets = new Map((st.ret || []).map((r) => [r.id, r.value]));

    // Calls: a node per recursive frame; a left child tells its parent's mid.
    let entered = null;
    recs.forEach((fr, d) => {
      if (nodes.has(fr.id)) return;
      const ints = Object.values(fr.args || {}).filter(Number.isInteger);
      if (ints.length < 2) return;
      const node = { id: fr.id, lo: ints[0], hi: ints[1], depth: d, mid: null, done: false, label: null };
      nodes.set(fr.id, node);
      calls++;
      maxDepth = Math.max(maxDepth, d);
      if (rootId == null) { rootId = fr.id; plan = planOf(node.lo, node.hi, 0); }
      const parent = d > 0 ? nodes.get(recs[d - 1].id) : null;
      if (parent && parent.mid == null && node.lo === parent.lo) parent.mid = node.hi;
      if (plan && !plan.some((p) => p.lo === node.lo && p.hi === node.hi && p.depth === d)) planOk = false;
      entered = node;
    });
    const onStack = new Set(recs.map((fr) => fr.id));
    for (const nd of nodes.values()) {
      if (!nd.done && !onStack.has(nd.id)) { nd.done = true; nd.label = nd.lo <= nd.hi ? arr.slice(nd.lo, nd.hi + 1).map(fmt).join(' ') : '∅'; }
    }
    const top = recs.length ? nodes.get(recs[recs.length - 1].id) || null : null;
    const depth = recs.length - 1;
    if (rootId != null && (rets.has(rootId) || !recs.length)) finished = true;
    if (top && top.lo < top.hi && top.mid == null && s.midVar && ran === s.midLine && Number.isInteger(loc[s.midVar])) top.mid = loc[s.midVar];

    // The merge of the active call: born on its first step inside the merge
    // code (or at its first take), finished once its range is copied back.
    const inMerge = top && !finished && ((call !== top.id && st.stack && st.stack[st.stack.length - 1].fn === s.mergeFn)
      || (s.mergeFn === s.fn && call === top.id && (s.loopBody.has(st.line) || st.line === s.loopLine)));
    let mg = top ? merges.get(top.id) || null : null;
    let event = null;
    if (inMerge && !mg) {
      mg = { lo: top.lo, hi: top.hi, mid: top.mid, taken: new Set(), written: new Set(), copied: new Set(), pendingCmp: false, inLoop: false, call };
      merges.set(top.id, mg);
      if (s.mergeFn !== s.fn) event = 'merge-enter';
    }
    const live = !!(mg && top && !finished && mg.copied.size < mg.hi - mg.lo + 1);
    if (live && inMerge && (s.loopBody.has(st.line) || st.line === s.loopLine)) mg.inLoop = true;

    // The buffer: a lane under the bars. A shorter list made inside the merge
    // starts under the merge's first slot.
    const offset = buf ? (buf.length >= n ? 0 : Math.max(0, Math.min(mg ? mg.lo : top ? top.lo : 0, n - buf.length))) : 0;
    const prevBuf = prev && prev.buf;
    if (buf && (!prevBuf || buf.length < prevBuf.length)) tids = buf.map(() => null);
    const tch = !buf || !prevBuf ? [] : buf.length === prevBuf.length + 1 ? [buf.length - 1] : buf.length === prevBuf.length ? changedIdx(prevBuf, buf) : [];
    const ach = prev ? changedIdx(prev.arr, arr) : [];

    let take = null, copy = null, cmp = null, check = null, flights = [];
    if (finished) event = 'done';
    else if (entered && entered === top) event = 'enter';
    else if (live && s.takeLines.has(ran) && (tch.length === 1 || Number.isInteger(loc[s.takeLines.get(ran).slot]))) {
      // The take line ran: its slot from the slot name (a rewrite of the same
      // value changes nothing), else from the one slot that changed.
      const { X, slot } = s.takeLines.get(ran);
      const k = slot && Number.isInteger(loc[slot]) && buf && loc[slot] >= 0 && loc[slot] < buf.length ? loc[slot] : tch[0];
      let src = loc[X];
      if (!isIdx(src, n) || !same(arr[src], buf[k])) src = arr.findIndex((x, j) => same(x, buf[k]) && j >= mg.lo && j <= mg.hi && !mg.taken.has(j));
      const isFree = !mg.pendingCmp;
      take = { k, src, half: X === L ? 'left' : 'right', value: buf[k], free: isFree };
      writes++;
      if (isFree) free++;
      mg.pendingCmp = false;
      if (isIdx(src, n)) { mg.taken.add(src); tids[k] = ids[src]; }
      mg.written.add(k);
      if (isIdx(src, n)) flights.push({ from: { bar: src }, to: { lane: k }, value: tagOf(ids[src], buf[k]) || fmt(buf[k]) });
      event = 'take';
    } else if (live && ran === s.copyLine && (ach.length === 1 || isIdx(loc[s.copyA], n))) {
      const k = s.copyA && isIdx(loc[s.copyA], n) ? loc[s.copyA] : ach[0];
      const lk = s.copyT && Number.isInteger(loc[s.copyT]) ? loc[s.copyT] : k - offset;
      copy = { k, lk, value: arr[k] };
      copies++;
      if (buf && lk >= 0 && lk < buf.length) { ids[k] = tids[lk]; flights.push({ from: { lane: lk }, to: { bar: k }, value: tagOf(tids[lk], arr[k]) || fmt(arr[k]) }); }
      mg.copied.add(k);
      event = 'copy';
    } else if (live && mg.inLoop && st.line === s.cmpLine && isIdx(loc[L], n) && isIdx(loc[R], n)) {
      const x = arr[loc[L]], y = arr[loc[R]];
      const lhs = s.cmpLeft === L ? x : y, rhs = s.cmpLeft === L ? y : x;
      const result = cmpVals(lhs, rhs, s.op);
      const otherVar = s.winVar === L ? R : L;
      const winner = result == null || !s.winVar ? null : result ? s.winVar : otherVar;
      comparisons++;
      mg.pendingCmp = true;
      cmp = { l: loc[L], r: loc[R], x, y, result, winner, tie: same(x, y), k: comparisons };
      if (cmp.tie && winner) ties.push({ x, winner, ids: [ids[loc[L]], ids[loc[R]]] });
      event = 'compare';
    } else if (live && mg.inLoop && s.checks.some((c) => c.line === ran)) {
      const c = s.checks.find((q) => q.line === ran);
      check = { ...c, used: c.block.includes(st.line) };
      event = 'check';
    } else if (live && s.incLines.has(ran)) event = 'advance';
    else if (live && inMerge && call !== top.id && rets.has(call)) event = 'merge-return';
    else if (live && mg.inLoop && ran === s.cmpLine) event = 'decided';
    else if (live && s.initLines.has(ran)) event = 'init';
    else if (live && mg.inLoop && ran === s.loopLine) event = 'slot';
    else if (event === 'merge-enter') { /* set above */ } else if (live && !inMerge && call === top.id && st.line === s.copyLoop && !mg.copied.size) event = 'copy-start';
    else if (live && !inMerge && call === top.id && st.line === s.copyLine) event = 'copy-next';
    else if (top && call === top.id && s.midLine && ran === s.midLine && top.mid != null) event = 'split';
    else if (top && call === top.id && rets.has(top.id)) event = 'return';
    else if (top && call === top.id && s.mergeCallLine && st.line === s.mergeCallLine) event = 'merge-call';
    else if (top && call === top.id && s.recCalls.includes(st.line)) event = 'recurse';
    else if (!top) event = rootId == null ? (buf ? 'buffer' : 'start') : 'idle';
    if (ach.length && event !== 'copy') for (const k of ach) ids[k] = null;   // written some other way: identity unknown

    const f = {
      n, arr, buf, event, call, depth, maxDepth, calls, comparisons, free, tempWrites: writes, copies,
      lo: top ? top.lo : null, hi: top ? top.hi : null, mid: mg ? mg.mid : top ? top.mid : null,
      take, copy, cmp, check, ids: [...ids], tone: '', warn: '',
    };

    // Stability: equal values keep their input order (identity ids rising).
    const order = new Map();
    let stable = true;
    arr.forEach((x, k) => { const key = JSON.stringify(x); const id = ids[k]; if (id == null || !dupTag[id]) return; if (order.has(key) && order.get(key) > id) stable = false; order.set(key, id); });
    f.stable = stable;

    // Caption (plain text; the renderer escapes it).
    const rng = (lo, hi) => `${s.fn}(${lo}, ${hi})`;
    const half = (lo, hi) => `${A}[${lo}..${hi}]`;
    const lab = (k) => (isIdx(k, n) ? tagOf(ids[k], arr[k]) || fmt(arr[k]) : '?');
    const LEFT = (x) => `${x} ${s.op === '<' ? '<' : s.op === '>' ? '>' : s.op === '>=' ? '≥' : '≤'} `;
    const left = () => (mg ? Math.max(0, mg.mid - (isIdx(loc[L], n) ? loc[L] : mg.mid + 1) + 1) : 0);
    const right = () => (mg ? Math.max(0, mg.hi - (isIdx(loc[R], n) ? loc[R] : mg.hi + 1) + 1) : 0);
    if (event === 'done') {
      const ok = isSorted(arr);
      const nlogn = Math.round(n * Math.log2(Math.max(n, 1)));
      const dup = ties.length ? ties[0] : null;
      const stab = !dupTag.some(Boolean) ? '' : stable
        ? ` Stable ✓: equal values kept their input order${dup ? ` (${fmt(dup.x)}${dupTag[dup.ids[0]] || ''} before ${fmt(dup.x)}${dupTag[dup.ids[1]] || ''})` : ''}.`
        : ' Not stable ✗: equal values changed order — a tie took the right item first.';
      f.caption = ok
        ? `sorted ✓ — ${comparisons} comparisons + ${free} free takes, ${copies} copies back, max depth ${maxDepth}. Merge sort always splits evenly, so it costs about n·log₂n ≈ ${nlogn} for ANY input (quick sort's worst case is n(n−1)/2 = ${(n * (n - 1)) / 2}), but it needs a buffer of ${n} extra slots.${stab}`
        : `returned, but ${A} is not sorted ✗`;
      f.tone = ok ? 'good' : 'warn';
    } else if (event === 'enter') {
      const { lo, hi } = top;
      if (lo > hi) f.caption = `${rng(lo, hi)}: empty range — nothing to sort (base case)`;
      else if (lo === hi) { f.caption = `${rng(lo, hi)}: one item, ${lab(lo)} — already a sorted run (base case)`; f.tone = 'good'; }
      else f.caption = `${rng(lo, hi)}: sort ${half(lo, hi)} (${hi - lo + 1} items) at depth ${depth} — split it, sort both halves, then merge them`;
    } else if (event === 'split') {
      const { lo, hi, mid } = top;
      f.caption = `${s.midVar} = ${mid}: left half ${half(lo, mid)} (${mid - lo + 1}), right half ${half(mid + 1, hi)} (${hi - mid})${mid - lo + 1 !== hi - mid ? ' — uneven: the left half gets the extra item' : ''}`;
    } else if (event === 'recurse') {
      const { lo, hi, mid } = top;
      const first = st.line === s.recCalls[0];
      f.caption = mid == null ? `calling ${s.fn}`
        : first ? `sort the left half first: ${rng(lo, mid)}`
          : `left half ${half(lo, mid)} = ${list(arr.slice(lo, mid + 1))} is a sorted run — now sort the right half: ${rng(mid + 1, hi)}`;
    } else if (event === 'merge-call') {
      const { lo, hi, mid } = top;
      f.caption = mid == null ? `merge ${half(lo, hi)}`
        : `both halves are sorted runs: ${list(arr.slice(lo, mid + 1))} and ${list(arr.slice(mid + 1, hi + 1))} — merge them into ${T}[${lo}..${hi}]`;
    } else if (event === 'merge-enter') {
      f.caption = `${s.mergeFn}(${mg.lo}, ${mg.mid}, ${mg.hi}): fill ${T}[${mg.lo}..${mg.hi}] by taking, again and again, the smaller front item of the two halves`;
    } else if (event === 'init') {
      const v = s.initLines.get(ran), isL = v === L, val = loc[v];
      f.caption = `${v} = ${val}: the ${isL ? 'left' : 'right'} half ${isL ? half(mg.lo, mg.mid) : half(mg.mid + 1, mg.hi)} starts at ${A}[${val}] = ${lab(val)}`;
    } else if (event === 'decided') {
      const t = s.takeLines.get(st.line);
      f.caption = t ? `so the ${t.X === L ? 'left' : 'right'} half's front item ${lab(loc[t.X])} goes into ${T} next` : `comparison #${comparisons} decided`;
    } else if (event === 'merge-return') {
      f.caption = `${s.mergeFn} returns: ${T}[${mg.lo}..${mg.hi}] = ${list(buf ? buf.slice(mg.lo - offset, mg.hi - offset + 1) : [])} is one sorted run — ${A}[${mg.lo}..${mg.hi}] still holds the two halves`;
    } else if (event === 'copy-next') {
      const k = s.copyA && isIdx(loc[s.copyA], n) ? loc[s.copyA] : null;
      f.caption = k == null ? `copy back into ${A}` : `next: ${A}[${k}] = ${T}[${k - offset}] (${fmt(buf ? buf[k - offset] : '?')})`;
    } else if (event === 'slot') {
      const k = s.loopVar && Number.isInteger(loc[s.loopVar]) ? loc[s.loopVar] : null;
      f.caption = `fill the next slot of ${T}${k != null ? `: ${T}[${k}]` : ''} — is either half used up?`;
    } else if (event === 'check') {
      const v = check.v, isL = v === L, val = loc[v];
      const lim = isL ? mg.mid : mg.hi;
      f.caption = check.used
        ? `${check.cond} → yes (${v} = ${val}): the ${isL ? 'left' : 'right'} half is used up — the rest comes from the ${isL ? 'right' : 'left'} half, no comparison needed`
        : `${check.cond} → no (${v} = ${val}, ${isL ? 'mid' : 'end'} = ${lim}): the ${isL ? 'left' : 'right'} half still has items`;
    } else if (event === 'compare') {
      const c = cmp, X = lab(c.l), Y = lab(c.r);
      const q = `comparison #${c.k}: front items ${A}[${c.l}] = ${X} (left) and ${A}[${c.r}] = ${Y} (right)`;
      if (c.winner == null) f.caption = `${q} — these values cannot be compared`;
      else if (c.tie) {
        f.caption = c.winner === L
          ? `${q}: a tie, ${fmt(c.x)} ${s.op === '<' ? '<' : '≤'} ${fmt(c.y)} → take the LEFT ${X} first: on a tie the left item wins, so equal items keep their order (stable)`
          : `${q}: a tie → the RIGHT ${Y} goes first — with ${s.op} the right item wins a tie, so equal items swap order (not stable)`;
        f.tone = c.winner === L ? 'good' : 'warn';
      } else f.caption = `${q} → take ${c.winner === L ? X : Y} from the ${c.winner === L ? 'left' : 'right'} half (the smaller one)`;
    } else if (event === 'take') {
      const t = take, X = tagOf(tids[t.k], t.value) || fmt(t.value);
      f.caption = `${X} copied from ${A}[${t.src}] into ${T}[${t.k}]${t.free ? ' (free take: the other half is used up)' : ''}${mg.written.size === 1 ? ` — ${A} itself stays unchanged until the copy back` : ''}`;
    } else if (event === 'advance') {
      const v = s.incLines.get(ran), isL = v === L, val = loc[v], end = isL ? mg.mid : mg.hi;
      f.caption = val <= end
        ? `${v} = ${val}: the ${isL ? 'left' : 'right'} half's next front item is ${A}[${val}] = ${lab(val)} (${isL ? left() : right()} left to take)`
        : `${v} = ${val} > ${isL ? 'mid' : 'end'} = ${end}: the ${isL ? 'left' : 'right'} half is used up`;
    } else if (event === 'copy-start') {
      f.caption = `${T}[${mg.lo}..${mg.hi}] = ${list(buf ? buf.slice(mg.lo - offset, mg.hi - offset + 1) : [])} is merged — copy it back into ${half(mg.lo, mg.hi)}`;
    } else if (event === 'copy') {
      f.caption = `copied ${T}[${copy.lk}] = ${lab(copy.k)} back into ${A}[${copy.k}] (${mg.copied.size} of ${mg.hi - mg.lo + 1})${mg.copied.size === mg.hi - mg.lo + 1 ? ` — ${half(mg.lo, mg.hi)} is now one sorted run` : ''}`;
      if (mg.copied.size === mg.hi - mg.lo + 1) f.tone = 'good';
    } else if (event === 'return') {
      const { lo, hi } = top;
      f.caption = lo >= hi ? `${rng(lo, hi)} returns — base case` : `${rng(lo, hi)} returns — ${half(lo, hi)} = ${list(arr.slice(lo, hi + 1))} is a sorted run`;
      f.tone = lo >= hi ? '' : 'good';
    } else if (event === 'buffer') {
      f.caption = `${T} = ${buf.length} empty slots: every merge writes into it, then copies back into ${A}`;
    } else if (event === 'start') {
      f.caption = `${A} has ${plural(n, 'item')} — the first call covers the whole range 0..${n - 1}`;
    } else if (top) {
      f.caption = top.lo < top.hi ? `${rng(top.lo, top.hi)}: ${top.lo} < ${top.hi}, more than one item — split it` : `${rng(top.lo, top.hi)}: base case`;
    } else f.caption = `${A}[0..${n - 1}]`;

    // Invariant: a finished run is in order.
    if (event === 'return' && top.lo < top.hi && !isSorted(arr, top.lo, top.hi + 1)) {
      f.warn = `${half(top.lo, top.hi)} should be a sorted run after the merge, but is not — check the merge`;
      f.tone = 'warn';
    }

    // The pane's view of this step (sortFacts.js contract).
    f.name = A;
    f.markers = [];
    if (live && mg.inLoop && !take && !copy) {
      if (isIdx(loc[L], n) && loc[L] <= mg.mid) f.markers.push({ name: L, idx: loc[L], role: 'left' });
      if (isIdx(loc[R], n) && loc[R] <= mg.hi) f.markers.push({ name: R, idx: loc[R], role: 'right' });
    }
    // (The temp slot being written is its lane box's own highlight, not a marker:
    // a marker chip would show arr's value at that index.)

    f.tags = {};
    const runs = [...nodes.values()].filter((nd) => nd.done && nd.lo <= nd.hi);
    for (let k = 0; k < n; k++) {
      if (finished) { if (isSorted(arr)) addTag(f.tags, k, 'done'); continue; }
      const inTop = top && k >= top.lo && k <= top.hi;
      if (live && inTop && mg.mid != null) {
        // The two compared fronts show the result (taken / compared) instead of their half.
        if (cmp && (k === cmp.l || k === cmp.r)) addTag(f.tags, k, cmp.winner === (k === cmp.l ? L : R) ? 'hit' : 'cmp');
        else if (mg.copied.has(k)) addTag(f.tags, k, 'sorted');
        else {
          addTag(f.tags, k, k <= mg.mid ? 'lhalf' : 'rhalf');
          if (mg.taken.has(k)) addTag(f.tags, k, 'taken');
        }
        if (take && k === take.src) addTag(f.tags, k, 'hit');
      } else if (runs.some((nd) => k >= nd.lo && k <= nd.hi)) addTag(f.tags, k, 'sorted');
      else if (inTop) addTag(f.tags, k, 'range');
      if (top && !inTop) addTag(f.tags, k, 'out');
    }
    f.labels = {};
    arr.forEach((x, k) => { const t = tagOf(ids[k], x); if (t) f.labels[k] = t; });

    f.lane = null;
    if (buf && offset + buf.length <= n) {
      const tags = {}, labels = {};
      buf.forEach((x, k) => {
        const lt = tagOf(tids[k], x);
        if (lt) labels[k] = lt;
        if (x == null) return;
        if ((take && take.k === k) || (copy && copy.lk === k)) tags[k] = ['hit'];
        else if (live && mg.written.has(k)) tags[k] = ['sorted'];
        else tags[k] = ['out'];
      });
      f.lane = { label: T, values: buf, offset, tags, labels };
    }
    f.flights = f.lane ? flights : [];

    const seen = new Map([...nodes.values()].map((nd) => [`${nd.lo},${nd.hi},${nd.depth}`, nd]));
    const shown = planOk && plan ? plan.map((p) => seen.get(`${p.lo},${p.hi},${p.depth}`) || { ...p, todo: true }) : [...nodes.values()];
    f.tree = shown
      .filter((t) => t.lo >= 0 && t.lo <= n && t.hi >= -1 && t.hi < n && t.lo <= t.hi + 1)
      .map((t) => ({
        lo: t.lo, hi: t.hi, depth: t.depth,
        state: t.todo ? 'todo' : finished || t.done ? 'done' : t === top ? 'active' : 'open',
        ...(t.label && !t.todo ? { label: t.label } : {}),
        title: `${rng(t.lo, t.hi)}${t.todo ? ': planned, not called yet' : t.lo === t.hi ? ': one item, base case' : t.done ? `: sorted run ${t.label}` : ''}`,
      }));

    f.badges = [
      { text: top && !finished ? `call ${rng(top.lo, top.hi)}` : 'no call active' },
      { text: `depth ${Math.max(depth, 0)} (max ${maxDepth})`, title: 'Merge sort always halves the range, so the depth is about log₂n whatever the values' },
      { text: `comparisons ${comparisons}`, title: `About n·log₂n ≈ ${Math.round(n * Math.log2(Math.max(n, 1)))} at most, for any input` },
      { text: `free takes ${free}`, title: 'Items taken because the other half was used up: no comparison needed' },
      { text: `writes to ${T} ${writes}` },
      { text: `copies back ${copies}` },
    ];
    f.moves = [];
    f.writes = copy ? [copy.k] : [];
    f.flashes = event === 'done' && !(prev && prev.event === 'done') && isSorted(arr) ? flashAll(n) : [];
    prev = f;
    return f;
  });
}
