/* ═══════════════ Quick sort facts (pure — no DOM, no state) ═══════════════
   2026-12-02 quick sort design. Reads the running code once (scan) and the
   tracer's per-step snapshots (analyse) for a Lomuto-family quick sort: a
   recursive function that calls itself twice, and a partition loop that
   compares arr[i] with a pivot, grows a boundary and swaps arr[i] into the
   smaller zone. Each frame carries the active call's range (from the call
   stack's arguments: locals are innermost-wins), the partition zones, the
   pivot line (guide) and the range tree of every call so far (tree).
   Frames follow sortFacts.js. */

import { ID, codeLines, isIdx, callId, fmt, cmpVals, isSorted, changedIdx, addTag, swapMoves, flashAll } from './sortFacts.js';

export const NEEDS = 'No quick sort found — needs a function that calls itself twice and a partition loop: for i in range(…), if arr[i] < pivot, boundary += 1, then swap arr[i] and arr[boundary].';

const indent = (t) => t.match(/^\s*/)[0].length;
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const plural = (k, w) => `${k} ${w}${k === 1 ? '' : 's'}`;

// Lines (1-based) of the block under line k: deeper-indented lines, blank
// lines inside it included, trailing blank lines dropped.
function blockOf(lines, k) {
  const ind = indent(lines[k - 1]);
  const out = [];
  for (let n = k; n < lines.length; n++) {
    if (lines[n].trim() && indent(lines[n]) <= ind) break;
    out.push(n + 1);
  }
  while (out.length && !lines[out[out.length - 1] - 1].trim()) out.pop();
  return out;
}

// `A[x], A[y] = A[y], A[x]` → [x, y] (spaces dropped), else null.
function swapOf(A, t) {
  const m = new RegExp(`^\\s*${A}\\s*\\[([^\\]]+)\\]\\s*,\\s*${A}\\s*\\[([^\\]]+)\\]\\s*=\\s*${A}\\s*\\[([^\\]]+)\\]\\s*,\\s*${A}\\s*\\[([^\\]]+)\\]\\s*$`).exec(t);
  if (!m) return null;
  const [x, y, y2, x2] = m.slice(1).map((v) => v.replace(/\s+/g, ''));
  return x === x2 && y === y2 ? [x, y] : null;
}

// Source scan. Needs: a function whose body calls itself at least twice;
// `for I in range(…)` whose body compares A[I] < P or <= (either side, P a
// name), then `B += 1`, then the swap of A[I] and A[B]; `P = A[…]` before the
// loop. Optional: the pivot index variable and the line that sets it, the
// boundary's first value, park swaps before the loop, place swaps after it.
export function scan(code) {
  const lines = codeLines(code);
  const DEF = new RegExp(`^\\s*def\\s+(${ID})\\s*\\(`);
  const defs = lines.flatMap((t, k) => { const m = DEF.exec(t); return m ? [{ fn: m[1], line: k + 1, body: blockOf(lines, k + 1) }] : []; });
  const rec = defs.find((d) => d.body.reduce((c, ln) => c + (lines[ln - 1].match(new RegExp(`\\b${d.fn}\\s*\\(`, 'g')) || []).length, 0) >= 2);
  if (!rec) return null;
  const FOR = new RegExp(`^\\s*for\\s+(${ID})\\s+in\\s+range\\s*\\(`);
  for (let k = 1; k <= lines.length; k++) {
    const m = FOR.exec(lines[k - 1]);
    if (!m) continue;
    const I = m[1], body = blockOf(lines, k);
    const home = defs.filter((d) => d.body.includes(k)).pop();
    if (!home) continue;
    let cmp = null;
    for (const ln of body) {
      const t = lines[ln - 1];
      let c = new RegExp(`(${ID})\\s*\\[\\s*${I}\\s*\\]\\s*(<=|<)\\s*(${ID})\\b(?!\\s*[[(.])`).exec(t);
      if (c && c[1] !== c[3]) { cmp = { line: ln, A: c[1], op: c[2], P: c[3] }; break; }
      c = new RegExp(`\\b(${ID})\\s*(>=|>)\\s*(${ID})\\s*\\[\\s*${I}\\s*\\]`).exec(t);
      if (c && c[1] !== c[3]) { cmp = { line: ln, A: c[3], op: c[2] === '>' ? '<' : '<=', P: c[1] }; break; }
    }
    if (!cmp) continue;
    const { A, P, op } = cmp;
    const after = body.filter((ln) => ln > cmp.line);
    const incLine = after.find((ln) => new RegExp(`^\\s*${ID}\\s*\\+=\\s*1\\s*$`).test(lines[ln - 1]));
    if (!incLine) continue;
    const B = /^\s*(\w+)/.exec(lines[incLine - 1])[1];
    const swapLine = after.find((ln) => {
      const sw = ln > incLine && swapOf(A, lines[ln - 1]);
      return sw && [I, B].every((x) => sw.includes(x));
    });
    if (!swapLine) continue;
    const pre = home.body.filter((ln) => ln < k);
    const post = home.body.filter((ln) => ln > body[body.length - 1]);
    const PIVOT = new RegExp(`^\\s*${P}\\s*=\\s*${A}\\s*\\[(.+)\\]\\s*$`);
    const pivotLine = pre.find((ln) => PIVOT.test(lines[ln - 1]));
    if (!pivotLine) continue;
    const idxExpr = PIVOT.exec(lines[pivotLine - 1])[1].trim();
    const pivotVar = new RegExp(`^${ID}$`).test(idxExpr) ? idxExpr : null;
    const assigns = (name) => (ln) => new RegExp(`^\\s*${name}\\s*=[^=]`).test(lines[ln - 1]);
    return {
      fn: rec.fn, recCallLines: rec.body.filter((ln) => new RegExp(`\\b${rec.fn}\\s*\\(`).test(lines[ln - 1])),
      partFn: home.fn, A, I, B, P, op,
      forLine: k, loopLines: new Set([k, ...body]), cmpLine: cmp.line, incLine, swapLine,
      pivotLine, pivotVar,
      midLine: pivotVar ? pre.filter((ln) => ln < pivotLine).reverse().find(assigns(pivotVar)) ?? null : null,
      bInitLine: [...pre].reverse().find(assigns(B)) ?? null,
      parkLines: new Set(home.body.filter((ln) => ln > pivotLine && ln < k && swapOf(A, lines[ln - 1]))),
      placeLines: new Set(post.filter((ln) => swapOf(A, lines[ln - 1]))),
    };
  }
  return null;
}

const LT = (s) => (s && s.op === '<=' ? '≤' : '<');
const GE = (s) => (s && s.op === '<=' ? '>' : '≥');

export const legend = (s) => [
  ['key', 'pivot'],
  ['less', `smaller zone (${LT(s)} pivot)`],
  ['more', `${GE(s)} pivot`],
  ['range', 'not scanned yet'],
  ['hit', 'about to swap'],
  ['cmp', 'compared: stays right'],
  ['out', 'outside the current call'],
  ['done', 'final position'],
];

// One frame per step (null where arr is not in scope). Besides the contract
// fields: n, event, lo, hi, depth, maxDepth, calls, comparisons, swaps,
// noops, i, b, slot, pivot, placed, final (sorted indexes), cmp (read by the sim).
export function analyse(steps, s) {
  const { A, I, B, P } = s;
  const nodes = new Map();   // recursive call id → { id, lo, hi, depth, pivot }
  const parts = new Map();   // recursive call id → its partition's state
  const final = new Set();
  let comparisons = 0, swaps = 0, noops = 0, maxDepth = 0, calls = 0;
  let prev = null, rootId = null, finished = false;

  return steps.map((st, idx) => {
    const loc = (st && st.locals) || {};
    const arr = loc[A];
    if (!Array.isArray(arr)) return null;
    const n = arr.length;
    const recs = (st.stack || []).filter((fr) => fr.fn === s.fn);
    const call = callId(st);
    const before = steps[idx - 1];
    const ran = before && callId(before) === call ? before.line : null;
    const rets = new Map((st.ret || []).map((r) => [r.id, r.value]));

    // Calls: a node per recursive frame, its range from the first two int arguments.
    let entered = null;
    recs.forEach((fr, d) => {
      if (nodes.has(fr.id)) return;
      const ints = Object.values(fr.args || {}).filter(Number.isInteger);
      if (ints.length < 2) return;
      const node = { id: fr.id, lo: ints[0], hi: ints[1], depth: d, pivot: null };
      nodes.set(fr.id, node);
      calls++;
      if (rootId == null) rootId = fr.id;
      maxDepth = Math.max(maxDepth, d);
      if (node.lo === node.hi && isIdx(node.lo, n)) final.add(node.lo);
      entered = node;
    });
    const top = recs.length ? nodes.get(recs[recs.length - 1].id) || null : null;
    const depth = recs.length - 1;
    if (rootId != null && (rets.has(rootId) || !recs.length)) finished = true;

    // The active partition: born when the pivot line runs, closed once its call is left.
    let part = top ? parts.get(top.id) || null : null;
    if (part && !part.closed && call !== part.call) part.closed = true;
    const ch = prev ? changedIdx(prev.arr, arr) : [];
    let event = null, real = false, cmp = null;
    if (top && !finished && ran === s.pivotLine && !(part && !part.closed && part.call === call)) {
      const pv = s.pivotVar ? loc[s.pivotVar] : null;
      const pivot = loc[P];
      let slot = isIdx(pv, n) && same(arr[pv], pivot) ? pv : null;
      for (let k = Math.max(0, top.lo); slot == null && k <= Math.min(n - 1, top.hi); k++) if (same(arr[k], pivot)) slot = k;
      part = { call, pivot, slot, lessFrom: null, lastCmp: null, pending: null, inLoop: false, bLive: false, scanDone: false, placed: null, closed: false, parkFrom: null };
      parts.set(top.id, part);
      event = 'pivot';
    }
    const live = part && !part.closed && part.call === call && !finished;
    // The pivot follows any swap that moves it (park, place).
    if (live && part.slot != null && ch.length === 2 && ch.includes(part.slot)) {
      part.parkFrom = part.slot;
      part.slot = ch[0] === part.slot ? ch[1] : ch[0];
    }
    const iv = loc[I], bv = loc[B];

    if (finished) event = 'done';
    else if (entered && entered === top) event = 'enter';
    else if (live && s.placeLines.has(ran) && part.placed == null) {
      event = 'place'; real = ch.length > 0;
      part.placed = part.slot; top.pivot = part.slot;
      if (isIdx(part.slot, n)) final.add(part.slot);
    } else if (live && ran === s.swapLine && part.pending) {
      event = 'swap'; real = ch.length > 0; part.pending = null;
    } else if (live && s.parkLines.has(ran) && !part.inLoop) {
      event = 'park'; real = ch.length > 0;
    } else if (live && ran === s.incLine && part.pending) {
      event = 'grow'; part.pending.b = bv;
    } else if (live && st.line === s.cmpLine && isIdx(iv, n)) {
      if (!part.inLoop) { part.inLoop = true; part.bLive = true; part.lessFrom = Number.isInteger(bv) ? bv + 1 : null; }
      comparisons++;
      part.lastCmp = iv;
      cmp = { i: iv, x: arr[iv], result: cmpVals(arr[iv], part.pivot, s.op), k: comparisons };
      if (cmp.result) part.pending = { i: iv, b: null };
      event = 'compare';
    } else if (live && ran === s.cmpLine) event = part.pending ? 'grow-next' : 'stay';
    else if (live && part.inLoop && !part.scanDone && !s.loopLines.has(st.line)) { part.scanDone = true; event = 'scanned'; }
    else if (event === 'pivot') { /* set above */ } else if (live && ran === s.bInitLine) { event = 'binit'; part.bLive = true; }
    else if (top && s.midLine && ran === s.midLine && !(part && !part.closed)) event = 'mid';
    else if (live && rets.has(call) && call !== top.id) event = 'part-return';
    else if (top && rets.has(top.id) && call === top.id) event = 'return';
    else if (top && call === top.id && top.pivot != null && s.recCallLines.includes(st.line)) event = 'recurse';
    else if (top && call !== top.id && before && callId(before) !== call && !(part && !part.closed)) event = 'part-enter';
    else if (!top) event = rootId == null ? 'start' : 'idle';
    if (event === 'park' || event === 'swap' || event === 'place') { if (real) swaps++; else noops++; }

    const f = {
      n, arr, event, call, depth, maxDepth, calls, comparisons, swaps, noops, cmp,
      lo: top ? top.lo : null, hi: top ? top.hi : null,
      i: live && part.inLoop && !part.scanDone && isIdx(iv, n) ? iv : null,
      b: live && part.bLive && Number.isInteger(bv) ? bv : null,
      slot: live ? part.slot : null, pivot: live ? part.pivot : null,
      placed: event === 'place' ? part.placed : null, tone: '', warn: '',
    };
    if (finished && isSorted(arr)) for (let k = 0; k < n; k++) final.add(k);
    f.final = [...final].sort((x, y) => x - y);

    // Invariant: the smaller zone only ever holds smaller items.
    const small = (x) => cmpVals(x, part.pivot, s.op) === true;
    const zoneEnd = live && part.inLoop ? (event === 'grow' ? bv - 1 : bv) : null;   // after grow, arr[b] still waits for its swap
    if (live && part.lessFrom != null && part.placed == null && Number.isInteger(zoneEnd)) {
      for (let k = part.lessFrom; k <= zoneEnd; k++) {
        if (k !== part.slot && isIdx(k, n) && !small(arr[k])) { f.warn = `${A}[${k}] = ${fmt(arr[k])} sits in the smaller zone but is not ${LT(s)} ${fmt(part.pivot)} — check the swap`; break; }
      }
    }
    if (event === 'place' && isIdx(part.slot, n)) {
      const bad = [];
      for (let k = top.lo; k <= top.hi; k++) if (k < part.slot ? !small(arr[k]) : k > part.slot && small(arr[k])) bad.push(k);
      if (bad.length) f.warn = `the pivot is not between its zones: ${bad.map((k) => `${A}[${k}] = ${fmt(arr[k])}`).join(', ')} on the wrong side`;
    }

    // Caption (plain text; the renderer escapes it).
    const PV = live ? fmt(part.pivot) : '';
    const rng = (lo, hi) => `${s.fn}(${lo}, ${hi})`;
    const sideTxt = (k, lo, hi) => `${plural(k - lo, 'item')} on its left, ${plural(hi - k, 'item')} on its right`;
    if (event === 'done') {
      const nlogn = Math.round(n * Math.log2(Math.max(n, 1)));
      f.caption = isSorted(arr)
        ? `sorted ✓ — ${comparisons} comparisons in ${calls} calls, max depth ${maxDepth}. Balanced splits cost about n·log₂n ≈ ${nlogn}; the worst case (every pivot the smallest or largest of its range) costs n(n−1)/2 = ${(n * (n - 1)) / 2}`
        : `returned, but ${A} is not sorted ✗`;
      f.tone = isSorted(arr) ? 'good' : 'warn';
    } else if (event === 'enter') {
      const { lo, hi } = top;
      if (lo > hi) f.caption = `${rng(lo, hi)}: empty range — nothing to sort, the base case returns at once`;
      else if (lo === hi) { f.caption = `${rng(lo, hi)}: one item, ${fmt(arr[lo])} — already in its final position (base case)`; f.tone = 'good'; }
      else f.caption = `${rng(lo, hi)}: sort ${A}[${lo}..${hi}] (${hi - lo + 1} items) at depth ${depth} — partition it around a pivot`;
    } else if (event === 'part-enter') {
      f.caption = `${s.partFn}(${top.lo}, ${top.hi}): choose a pivot, then split ${A}[${top.lo}..${top.hi}] into items ${LT(s)} the pivot and items ${GE(s)} it`;
    } else if (event === 'mid') {
      const m = loc[s.pivotVar];
      f.caption = `${s.pivotVar} = ${m}${m === Math.floor((top.lo + top.hi) / 2) ? ` (the middle of ${top.lo}..${top.hi})` : ''} — the pivot will be ${A}[${m}] = ${isIdx(m, n) ? fmt(arr[m]) : '?'}`;
    } else if (event === 'pivot') {
      f.caption = `pivot = ${A}[${part.slot}] = ${PV} — ${s.op === '<=' ? `items ≤ ${PV} will end up on its left (equal items too), items > ${PV} on its right` : `items < ${PV} will end up on its left, items ≥ ${PV} (equal items too) on its right`}`;
    } else if (event === 'park') {
      f.caption = real
        ? `pivot ${PV} parked at ${A}[${part.slot}] (swapped with ${fmt(arr[part.parkFrom])}) — out of the way while the rest of the range is scanned`
        : `the pivot already sits at ${A}[${part.slot}], so the park swap swaps it with itself — nothing moves`;
    } else if (event === 'binit') {
      f.caption = `${B} = ${bv}: the smaller zone is empty so far; it grows rightwards from ${A}[${bv + 1}]`;
    } else if (event === 'compare') {
      const X = fmt(cmp.x), q = `comparison #${cmp.k}: ${A}[${cmp.i}] = ${X} ${LT(s)} pivot ${PV}?`;
      if (cmp.result == null) f.caption = `${q} (these values cannot be compared)`;
      else if (cmp.result) f.caption = `${q} → yes: ${X} belongs in the smaller zone${same(cmp.x, part.pivot) ? ' (equal items go left)' : ''}`;
      else f.caption = `${q} → no: ${X} stays on the right${same(cmp.x, part.pivot) ? ` — ${X} is not < ${PV}, so equal items stay right` : ''}`;
      f.tone = cmp.result ? 'warn' : '';
    } else if (event === 'grow-next') {
      f.caption = `${fmt(arr[part.pending.i])} ${LT(s)} ${PV}: grow the smaller zone by one slot to make room for it`;
    } else if (event === 'grow') {
      const { i } = part.pending, X = fmt(arr[i]);
      f.caption = bv === i
        ? `${B} = ${bv} = ${I}: ${X} is already at the edge of the smaller zone — the swap will change nothing`
        : `${B} = ${bv}: the smaller zone now ends at ${A}[${bv}]; swap ${X} (${A}[${i}]) with ${fmt(arr[bv])} (${A}[${bv}])`;
      f.tone = 'warn';
    } else if (event === 'swap') {
      f.caption = real
        ? `swapped: ${fmt(arr[bv])} joins the smaller zone at ${A}[${bv}]; ${fmt(arr[iv])} moves to ${A}[${iv}], still on the right`
        : `${I} == ${B} (${iv}): ${A}[${iv}] swaps with itself — nothing moves; ${fmt(arr[iv])} is already in the smaller zone`;
    } else if (event === 'stay') {
      f.caption = `${fmt(arr[iv])} stays at ${A}[${iv}] — the ${GE(s)} zone grows to ${A}[${bv + 1}..${iv}]`;
    } else if (event === 'scanned') {
      const k = Number.isInteger(bv) && part.lessFrom != null ? bv - part.lessFrom + 1 : 0;
      f.caption = `scan done: ${k ? `${A}[${part.lessFrom}..${bv}] holds the ${plural(k, 'item')} ${LT(s)} ${PV}` : `no item is ${LT(s)} ${PV}`} — next, the pivot swaps into the gap between the two zones`;
    } else if (event === 'place') {
      const p = part.slot, { lo, hi } = top;
      f.caption = `${real ? `pivot ${PV} swapped into ${A}[${p}]` : `pivot ${PV} stays at ${A}[${p}] (swapped with itself)`} — its final position: ${sideTxt(p, lo, hi)}${
        p === lo ? ' (it was the smallest)' : p === hi ? ' (it was the largest)' : ''}. Next: left ${rng(lo, p - 1)}, right ${rng(p + 1, hi)}`;
      f.tone = f.warn ? 'warn' : 'good';
    } else if (event === 'part-return') {
      f.caption = `${s.partFn} returns ${fmt(rets.get(call))} — the pivot's final index`;
    } else if (event === 'return') {
      const { lo, hi } = top;
      f.caption = lo >= hi ? `${rng(lo, hi)} returns — base case` : `${rng(lo, hi)} returns — ${A}[${lo}..${hi}] is sorted`;
      f.tone = lo >= hi ? '' : 'good';
    } else if (event === 'recurse') {
      const p = top.pivot, first = st.line === Math.min(...s.recCallLines);
      f.caption = first
        ? `pivot ${fmt(arr[p])} is final at ${A}[${p}] — now sort the left side: ${rng(top.lo, p - 1)}${p - 1 < top.lo ? ' (empty)' : ''}`
        : `left side done — now sort the right side: ${rng(p + 1, top.hi)}${p + 1 > top.hi ? ' (empty)' : ''}`;
    } else if (event === 'start') {
      f.caption = `${A} has ${plural(n, 'item')} — the first call covers the whole range 0..${n - 1}`;
    } else if (top) {
      f.caption = top.lo < top.hi ? `${rng(top.lo, top.hi)}: ${top.lo} < ${top.hi}, more than one item — partition ${A}[${top.lo}..${top.hi}]` : `${rng(top.lo, top.hi)}: base case`;
    } else f.caption = `${A}[0..${n - 1}]`;

    // The pane's view of this step (sortFacts.js contract).
    f.name = A;
    f.markers = [];
    if (s.pivotVar && (event === 'mid' || (live && (event === 'pivot' || event === 'park'))) && isIdx(loc[s.pivotVar], n)) f.markers.push({ name: s.pivotVar, idx: loc[s.pivotVar], role: 'min' });
    if (isIdx(f.b, n)) f.markers.push({ name: B, idx: f.b, role: 'slow' });
    if (f.i != null) f.markers.push({ name: I, idx: f.i, role: 'fast' });

    f.tags = {};
    const zoneOf = (k) => {
      if (!top || k < top.lo || k > top.hi) return null;
      if (live) {
        if (part.placed != null) return k < part.placed ? 'less' : 'more';
        if (k === part.slot) return 'key';
        if (part.pending && (k === part.pending.i || k === part.pending.b)) return 'hit';
        if (cmp && k === cmp.i) return cmp.result ? 'hit' : 'cmp';
        if (part.lessFrom != null && k >= part.lessFrom && Number.isInteger(bv) && k <= bv) return 'less';
        if (part.lessFrom != null && (part.scanDone || (part.lastCmp != null && k <= part.lastCmp))) return 'more';
        return 'range';
      }
      if (top.pivot != null && call === top.id) return k < top.pivot ? 'less' : 'more';
      return 'range';
    };
    for (let k = 0; k < n; k++) {
      if (final.has(k)) addTag(f.tags, k, 'done');
      else { const z = zoneOf(k); if (z) addTag(f.tags, k, z); }
      if (top && !finished && (k < top.lo || k > top.hi)) addTag(f.tags, k, 'out');
    }
    f.guide = live && typeof part.pivot === 'number' && top.lo <= top.hi && isIdx(top.lo, n) && isIdx(top.hi, n)
      ? { value: part.pivot, from: top.lo, to: top.hi, label: `pivot = ${PV}` } : null;
    const onStack = new Set(recs.map((fr) => fr.id));
    f.tree = [...nodes.values()]
      .filter((t) => t.lo >= 0 && t.lo <= n && t.hi >= -1 && t.hi < n && t.lo <= t.hi + 1)
      .map((t) => ({
        lo: t.lo, hi: t.hi, depth: t.depth,
        state: finished || !onStack.has(t.id) ? 'done' : t === top ? 'active' : 'open',
        ...(t.pivot != null ? { pivot: t.pivot } : {}),
        title: `${rng(t.lo, t.hi)}${t.lo > t.hi ? ': empty range, base case' : t.lo === t.hi ? ': one item, base case' : t.pivot != null ? `: pivot ${fmt(arr[t.pivot])} final at index ${t.pivot}` : ''}`,
      }));
    f.badges = [
      { text: top && !finished ? `call ${rng(top.lo, top.hi)}` : 'no call active' },
      { text: `depth ${Math.max(depth, 0)} (max ${maxDepth})`, title: 'How many recursive calls are open. Even splits keep it near log₂n; a pivot that is always the smallest or largest makes it n − 1' },
      { text: `comparisons ${comparisons}`, title: `Balanced splits: about n·log₂n ≈ ${Math.round(n * Math.log2(Math.max(n, 1)))}. Worst case: n(n−1)/2 = ${(n * (n - 1)) / 2}` },
      { text: `swaps ${swaps} (+${noops} no-op)`, title: 'No-op swaps exchange an item with itself: the line runs but nothing moves' },
      { text: `final ${f.final.length} / ${n}`, tone: f.final.length === n ? 'good' : undefined, title: 'Items in their final position: every placed pivot and every one-item range' },
    ];
    f.moves = ch.length === 2 ? swapMoves(ch[0], ch[1]) : [];
    f.writes = ch.length && ch.length !== 2 ? ch : [];
    const noopAt = event === 'park' || event === 'place' ? part.slot : event === 'swap' ? iv : null;
    f.flashes = event === 'done' && !(prev && prev.event === 'done') && isSorted(arr) ? flashAll(n)
      : !real && isIdx(noopAt, n) && ['park', 'swap', 'place'].includes(event) ? [{ idx: noopAt, cls: 'sb-noop' }] : [];
    prev = f;
    return f;
  });
}
