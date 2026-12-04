/* ═══════════════ Tim sort facts (pure — no DOM, no state) ═══════════════
   2026-12-03 tim sort design. Reads the running code once (scan) and the
   tracer's per-step snapshots (analyse) for a simplified Tim sort: step 1
   insertion-sorts runs of MIN_RUN items (an insertion_sort(arr, left, right)
   called from a `for start in range(0, n, MIN_RUN)` loop), step 2 merges
   neighbouring runs bottom-up (`while size < n`, pairs start..mid and
   mid+1..end, size doubling), each merge through a temp buffer and a copy
   back — or, the slow way, a merge(left, right) that returns a new list
   written back with a slice. An optional `if arr[mid] <= arr[mid + 1]:
   continue` skips pairs already in order. Each frame carries the lifted key
   (float) and the shifts (moves) of the insertion sorts, the temp row (lane)
   and the values in flight of the merges, and the whole plan as a bracket
   tree: one row of runs, then one row per merge round.
   Frames follow sortFacts.js. */

import { ID, codeLines, blockOf, defsOf, isIdx, callId, fmt, isSorted, addTag, cmpVals, inversions } from '../kits/sortFacts.js';
import { scan as scanInsertion } from './insertionFacts.js';

export const NEEDS = 'No Tim sort found — needs insertion_sort(arr, left, right) called on runs from a for start in range(0, n, MIN_RUN) loop, then while size < n merging neighbouring runs (merge(arr, start, mid, end, temp) and a copy back, or a slice write-back) with size *= 2.';

const SUP = 'ᵃᵇᶜᵈᵉᶠᵍʰⁱʲᵏˡᵐⁿᵒᵖʳˢᵗᵘᵛʷˣʸᶻ';
const plural = (k, w) => `${k} ${w}${k === 1 ? '' : 's'}`;
const list = (a) => `[${a.map(fmt).join(', ')}]`;
const paramsOf = (line) => (/\(([^)]*)\)/.exec(line) || [, ''])[1].split(',').map((p) => p.split('=')[0].trim()).filter(Boolean);

export function scan(code) {
  const ins = scanInsertion(code);
  if (!ins) return null;
  const lines = codeLines(code);
  const L = (k) => lines[k - 1];
  const defs = defsOf(lines);
  const defAt = (ln) => defs.filter((d) => d.line < ln && d.body.includes(ln)).pop() || null;
  const insDef = defAt(ins.liftLine);
  if (!insDef) return null;
  const insParams = paramsOf(L(insDef.line));
  if (insParams.length < 3) return null;
  // The Tim sort function: calls the insertion sort from a range loop with a step.
  const callRe = new RegExp(`\\b${insDef.fn}\\s*\\(`);
  const runCall = lines.findIndex((t, k) => callRe.test(t) && !insDef.body.includes(k + 1) && k + 1 !== insDef.line) + 1;
  if (!runCall) return null;
  const timDef = defAt(runCall);
  if (!timDef) return null;
  let runFor = null;
  for (let ln = runCall - 1; ln > timDef.line; ln--) if (/^\s*for\b/.test(L(ln)) && blockOf(lines, ln).includes(runCall)) { runFor = ln; break; }
  const rm = runFor && new RegExp(`range\\s*\\(\\s*0\\s*,\\s*(${ID})\\s*,\\s*(${ID}|\\d+)\\s*\\)`).exec(L(runFor));
  if (!rm) return null;
  const R = rm[2];
  const RV = (new RegExp(`^\\s*for\\s+(${ID})\\s+in`).exec(L(runFor)) || [])[1];
  const body = timDef.body;
  const find = (re) => body.find((ln) => re.test(L(ln))) ?? null;
  const WHILE = new RegExp(`^\\s*while\\s+(${ID})\\s*<\\s*(${ID})\\s*:\\s*$`);
  const whileLine = find(WHILE);
  if (!whileLine) return null;
  const [, W] = WHILE.exec(L(whileLine));
  const growLine = find(new RegExp(`^\\s*${W}\\s*(?:\\*=\\s*2|=\\s*${W}\\s*\\*\\s*2)\\s*$`));
  if (!growLine) return null;
  const pairFor = body.find((ln) => ln > whileLine && /^\s*for\b/.test(L(ln)));
  const S = pairFor && (new RegExp(`^\\s*for\\s+(${ID})\\s+in`).exec(L(pairFor)) || [])[1];
  const A = ins.arr;
  const loneLine = find(/^\s*if\s+\w+\s*>=\s*\w+\s*:\s*$/);
  const checkM = body.map((ln) => [ln, new RegExp(`^\\s*if\\s+${A}\\s*\\[\\s*(${ID})\\s*\\]\\s*(<=|<)\\s*${A}\\s*\\[\\s*\\1\\s*\\+\\s*1\\s*\\]\\s*:\\s*$`).exec(L(ln))]).find(([, m]) => m);
  const base = {
    A, R, RV, W, S, ins, insFn: insDef.fn, insLo: insParams[1], insHi: insParams[2], insBody: new Set(insDef.body),
    timFn: timDef.fn, runFor, runCall, whileLine, growLine, pairFor, loneLine,
    checkLine: checkM ? checkM[0] : null, checkMid: checkM ? checkM[1][1] : null, checkOp: checkM ? checkM[1][2] : null,
  };
  // Merge through a temp buffer: T[I] = A[x] lines, a comparison A[L] op A[R], a copy back.
  const mergeDef = defs.find((d) => d !== insDef && d !== timDef && body.some((ln) => new RegExp(`\\b${d.fn}\\s*\\(`).test(L(ln)))
    && d.body.filter((ln) => new RegExp(`^\\s*${ID}\\s*\\[\\s*${ID}\\s*\\]\\s*=\\s*${A}\\s*\\[\\s*${ID}\\s*\\]\\s*$`).test(L(ln))).length >= 2);
  if (mergeDef) {
    const WR = new RegExp(`^\\s*(${ID})\\s*\\[\\s*(${ID})\\s*\\]\\s*=\\s*${A}\\s*\\[\\s*(${ID})\\s*\\]\\s*$`);
    const writes = new Map(mergeDef.body.filter((ln) => WR.test(L(ln))).map((ln) => [ln, WR.exec(L(ln))[3]]));
    const [, T, I] = WR.exec(L([...writes.keys()][0]));
    const cm = mergeDef.body.map((ln) => [ln, new RegExp(`${A}\\s*\\[\\s*(${ID})\\s*\\]\\s*(<=|<)\\s*${A}\\s*\\[\\s*(${ID})\\s*\\]`).exec(L(ln))]).find(([, m]) => m);
    if (!cm) return null;
    const mp = paramsOf(L(mergeDef.line));
    const COPY = new RegExp(`^\\s*${A}\\s*\\[\\s*(${ID})\\s*\\]\\s*=\\s*(${ID})\\s*\\[\\s*\\1\\s*\\]\\s*$`);
    const copyLine = [...body, ...mergeDef.body].find((ln) => COPY.test(L(ln)));
    if (!copyLine || mp.length < 4) return null;
    const mergeFor = mergeDef.body.find((ln) => /^\s*for\b/.test(L(ln)));
    return {
      ...base, kind: 'temp', mergeFn: mergeDef.fn, mLo: mp[1], mMid: mp[2], mHi: mp[3], T, I, writes,
      mCmpLine: cm[0], mL: cm[1][1], mOp: cm[1][2], mR: cm[1][3], mergeFor, copyLine, copyI: COPY.exec(L(copyLine))[1],
    };
  }
  // Merge that returns a new list, written back with a slice.
  const SLICE = new RegExp(`^\\s*${A}\\s*\\[\\s*(${ID})\\s*:[^\\]]*\\]\\s*=\\s*(${ID})\\s*$`);
  const sliceLine = find(SLICE);
  if (!sliceLine) return null;
  const [, sliceStart, M] = SLICE.exec(L(sliceLine));
  const mcall = find(new RegExp(`^\\s*${M}\\s*=\\s*(${ID})\\s*\\(`));
  if (!mcall) return null;
  const listFn = new RegExp(`^\\s*${M}\\s*=\\s*(${ID})\\s*\\(`).exec(L(mcall))[1];
  const lDef = defs.find((d) => d.fn === listFn);
  const lcmpLine = lDef ? lDef.body.find((ln) => new RegExp(`${ID}\\s*\\[\\s*0\\s*\\]\\s*(<=|<)\\s*${ID}\\s*\\[\\s*0\\s*\\]`).test(L(ln))) ?? null : null;
  return { ...base, kind: 'list', listFn, lcmpLine, sliceLine, sliceStart, M };
}

export const legend = () => [
  ['key', 'key (lifted out)'],
  ['hit', 'compared: moves / taken'],
  ['cmp', 'compared: stays'],
  ['lhalf', 'left run'],
  ['rhalf', 'right run'],
  ['taken', 'copied into temp'],
  ['sorted', 'sorted run (not final)'],
  ['done', 'final position'],
];

// The whole plan: the runs, then each merge round's pairs (lone runs carried up).
function planOf(n, R) {
  const rows = [[]];
  for (let lo = 0; lo < n; lo += R) rows[0].push({ key: `r${lo}`, lo, hi: Math.min(lo + R - 1, n - 1), run: true });
  for (let size = R, d = 1; size < n; size *= 2, d++) {
    const row = [];
    for (let lo = 0; lo < n; lo += 2 * size) {
      const mid = Math.min(lo + size - 1, n - 1), hi = Math.min(lo + 2 * size - 1, n - 1);
      row.push({ key: `m${size}:${lo}`, lo, mid, hi, size, lone: mid >= hi });
    }
    rows.push(row);
  }
  return rows;
}

// Cost of the two parent sorts on the same input (for the verdict).
function insertionCost(a) {
  const x = [...a];
  let cmp = 0, shifts = 0;
  for (let i = 1; i < x.length; i++) {
    const key = x[i];
    let j = i - 1;
    while (j >= 0) { cmp++; if (!(cmpVals(x[j], key, '>') === true)) break; x[j + 1] = x[j]; shifts++; j--; }
    x[j + 1] = key;
  }
  return { cmp, shifts };
}
function mergeSortCmp(a) {
  let cmp = 0;
  const sort = (x) => {
    if (x.length < 2) return x;
    const m = Math.ceil(x.length / 2), l = sort(x.slice(0, m)), r = sort(x.slice(m)), out = [];
    let i = 0, j = 0;
    while (i < l.length && j < r.length) { cmp++; out.push(cmpVals(l[i], r[j], '<=') ? l[i++] : r[j++]); }
    return [...out, ...l.slice(i), ...r.slice(j)];
  };
  sort(a);
  return cmp;
}

// One frame per step (null where the list is not in scope). Besides the
// contract fields: n, event, step (1 runs, 2 merges), run, size, totals
// { icmp, mcmp, checks, shifts, writes, copies, skips, merges }, nodes
// (plan state by key), stable, ids (read by the sim).
export function analyse(steps, s) {
  const { A, ins } = s;
  let ids = null, dupTag = null, input = null, plan = null, R = null, n = 0;
  let timId = null, finished = false, step = 0, prev = null;
  let run = null, lifted = false, hole = null, keyId = null, keyVal = null, passShifts = 0;
  let mg = null, iterStart = -1, lastCmp = null, size = null;
  const runs = [];
  const nodes = new Map();   // plan key → { state, label, title }
  const tot = { icmp: 0, mcmp: 0, checks: 0, shifts: 0, writes: 0, copies: 0, skips: 0, merges: 0 };
  const flips = [];

  return steps.map((st, idx) => {
    const loc = (st && st.locals) || {};
    const arr = loc[A];
    const stack = st.stack || [];
    if (timId == null) { const t = stack.find((fr) => fr.fn === s.timFn); if (t) timId = t.id; }
    if (!Array.isArray(arr) || timId == null) return null;
    if (!ids) {
      n = arr.length;
      input = [...arr];
      ids = arr.map((_, k) => k);
      const seen = new Map();
      const nth = arr.map((x) => { const key = JSON.stringify(x); const c = seen.get(key) || 0; seen.set(key, c + 1); return c; });
      const many = new Set([...seen].filter(([, c]) => c > 1).map(([key]) => key));
      dupTag = nth.map((c, k) => (many.has(JSON.stringify(arr[k])) ? SUP[c] || `#${c + 1}` : ''));
    }
    if (!plan) {
      const r = /^\d+$/.test(s.R) ? Number(s.R) : loc[s.R];
      if (Number.isInteger(r) && r > 0) { R = r; plan = planOf(n, R); }
    }
    const tagOf = (id, x) => (id != null && dupTag[id] ? `${fmt(x)}${dupTag[id]}` : fmt(x));
    const lab = (k) => (isIdx(k, n) ? tagOf(ids[k], arr[k]) : '?');
    const top = stack[stack.length - 1] || {};
    const call = callId(st);
    const before = steps[idx - 1];
    const ran = before && callId(before) === call ? before.line : null;
    const rets = new Set((st.ret || []).map((r) => r.id));
    if (!finished && (rets.has(timId) || !stack.some((fr) => fr.id === timId))) finished = true;
    if (Number.isInteger(loc[s.W]) && top.fn === s.timFn) size = loc[s.W];
    const nodeOf = (lo, sz) => plan && plan.flat().find((p) => !p.run && p.size === sz && p.lo === lo);
    const setNode = (key, o) => nodes.set(key, { ...(nodes.get(key) || {}), ...o });

    let event = 'loop', warn = '', moves = [], writes = [], flights = [], cmp = null, check = null, info = '';
    const sameVal = (a, b) => JSON.stringify(a) === JSON.stringify(b);

    // ── Step 1: an insertion sort on one run ──
    if (!finished && top.fn === s.insFn) {
      if (!run || run.call !== call) {
        run = { call, lo: loc[s.insLo], hi: loc[s.insHi], cmp: 0, shifts: 0, k: runs.length, before: null };
        if (!Number.isInteger(run.hi)) run.hi = Math.min(n - 1, (run.lo ?? 0) + (R || n) - 1);
        run.before = arr.slice(run.lo, run.hi + 1);
        runs.push(run);
        step = 1;
        lifted = false;
        setNode(`r${run.lo}`, { state: 'active' });
        event = 'run-start';
      }
      const jv = loc[ins.j];
      if (ran === ins.liftLine && isIdx(loc[ins.i], n)) {
        hole = loc[ins.i]; keyId = ids[hole]; keyVal = arr[hole]; lifted = true; passShifts = 0; event = 'lift';
      } else if (ran === ins.shiftLine && lifted && isIdx(jv, n) && isIdx(jv + 1, n)) {
        moves = [{ from: jv, to: jv + 1 }];
        ids[jv + 1] = ids[jv];
        hole = jv; run.shifts++; tot.shifts++; passShifts++;
        event = 'shift';
      } else if (ran === ins.placeLine && lifted && Number.isInteger(jv)) {
        const at = jv + 1;
        ids[at] = keyId; writes = [at]; lifted = false; event = 'place'; hole = at;
      }
      if (st.line === ins.cmpLine && lifted && Number.isInteger(jv)) {
        if (jv >= run.lo) {
          run.cmp++; tot.icmp++;
          cmp = { j: jv, x: arr[jv], result: cmpVals(arr[jv], keyVal, ins.op) };
          event = 'compare';
          if (sameVal(arr[jv], keyVal) && cmp.result) { warn = `${A}[${jv}] ${ins.op} key is true for an equal item: it shifts past it, so equal items swap order — use > to keep the sort stable`; flips.push([keyId, ids[jv]]); }
        } else event = 'front';
      }
      if (st.line === ins.liftLine && event === 'loop') event = 'pass';
      if (st.line === ins.shiftLine && lifted && event === 'loop' && isIdx(jv, n)) event = 'shifting';
      if (st.line === ins.placeLine && lifted && event === 'loop') event = 'placing';
      if (rets.has(run.call)) {
        event = 'run-done';
        const now = arr.slice(run.lo, run.hi + 1);
        if (!isSorted(now)) warn = `run ${run.lo}–${run.hi} is not sorted after its insertion sort`;
        setNode(`r${run.lo}`, {
          state: 'done', label: plural(run.shifts, 'shift'),
          title: `run ${run.lo}–${run.hi}: ${list(run.before)} → ${list(now)}, ${plural(run.cmp, 'comparison')}, ${plural(run.shifts, 'shift')}`,
        });
      }
    }

    // ── Step 2: a merge through temp ──
    if (!finished && s.kind === 'temp' && top.fn === s.mergeFn) {
      if (!mg || mg.call !== call) {
        mg = { call, lo: loc[s.mLo], mid: loc[s.mMid], hi: loc[s.mHi], written: new Set(), taken: new Set(), copied: new Set(), tids: [], cmp: 0, free: 0, first: null, size };
        mg.node = nodeOf(mg.lo, size);
        if (mg.node) setNode(mg.node.key, { state: 'active' });
        tot.merges++;
        event = 'merge-start';
      }
      if (st.line === s.mergeFor) iterStart = idx;
      if (st.line === s.mCmpLine) {
        const a = loc[s.mL], b = loc[s.mR];
        if (isIdx(a, n) && isIdx(b, n)) {
          mg.cmp++; tot.mcmp++;
          lastCmp = { idx, a, b, res: cmpVals(arr[a], arr[b], s.mOp) };
          cmp = lastCmp;
          event = 'mcompare';
          if (sameVal(arr[a], arr[b]) && !lastCmp.res) { warn = `${lab(a)} ${s.mOp} ${lab(b)} is false for equal items: the right one goes first, so equal items swap order — use <= to keep the sort stable`; flips.push([ids[b], ids[a]]); }
        }
      }
      if (s.writes.has(ran)) {
        const src = loc[s.writes.get(ran)], k = loc[s.I];
        if (isIdx(src, n) && isIdx(k, n)) {
          const compared = lastCmp && lastCmp.idx > iterStart;
          if (!compared) { mg.free++; if (!mg.first) mg.first = src <= mg.mid ? 'right' : 'left'; }
          mg.written.add(k); mg.taken.add(src); mg.tids[k] = ids[src];
          tot.writes++;
          flights.push({ from: { bar: src }, to: { lane: k - mg.lo }, value: lab(src) });
          event = compared ? 'take' : 'free';
          info = { src, k, compared };
        }
      }
      if (rets.has(mg.call)) { event = 'merge-done'; mg.back = true; }
    }
    if (!finished && s.kind === 'temp' && mg && ran === s.copyLine && (top.fn === s.timFn || top.fn === s.mergeFn)) {
      const k = loc[s.copyI];
      if (isIdx(k, n)) {
        ids[k] = mg.tids[k] ?? ids[k];
        mg.copied.add(k);
        tot.copies++;
        flights.push({ from: { lane: k - mg.lo }, to: { bar: k }, value: lab(k) });
        event = 'copy';
        if (mg.copied.size === mg.hi - mg.lo + 1) {
          event = 'merged';
          const ok = isSorted(arr, mg.lo, mg.hi + 1);
          if (!ok) warn = `${A}[${mg.lo}..${mg.hi}] is not sorted after its merge`;
          if (mg.node) setNode(mg.node.key, {
            state: 'done', label: `${mg.cmp} cmp`,
            title: `${mg.lo}–${mg.mid} + ${mg.mid + 1}–${mg.hi}: ${plural(mg.cmp, 'comparison')}, ${mg.free} copied without comparing (the ${mg.first || '?'} run was used up first) → ${list(arr.slice(mg.lo, mg.hi + 1))}`,
          });
        }
      }
    }

    // ── Step 2: a merge that returns a new list (slice write-back) ──
    if (!finished && s.kind === 'list') {
      if (top.fn === s.listFn) { event = 'listmerge'; if (st.line === s.lcmpLine) tot.mcmp++; }
      if (ran === s.sliceLine && top.fn === s.timFn && prev) {
        const lo = loc[s.sliceStart], m = loc[s.M];
        const hi = Array.isArray(m) ? lo + m.length - 1 : lo;
        // shortcut: identities re-matched by value in old order (assumes a stable merge), upgrade if a demo needs unstable merges.
        const old = prev.arr.slice(lo, hi + 1).map((x, q) => ({ x, id: ids[lo + q] }));
        for (let k = lo; k <= hi; k++) { const q = old.findIndex((o) => sameVal(o.x, arr[k])); if (q >= 0) { ids[k] = old[q].id; old.splice(q, 1); } }
        writes = [];
        for (let k = lo; k <= hi; k++) if (!sameVal(prev.arr[k], arr[k])) writes.push(k);
        const node = nodeOf(lo, size);
        tot.merges++;
        if (node && !node.lone) setNode(node.key, { state: 'done', label: 'one step', title: `${lo}–${hi} merged by a new list and written back in one step → ${list(arr.slice(lo, hi + 1))}` });
        event = 'slice';
        info = { lo, hi };
        if (!isSorted(arr, lo, hi + 1)) warn = `${A}[${lo}..${hi}] is not sorted after its merge`;
      }
    }

    // ── The Tim sort function's own lines ──
    if (!finished && top.fn === s.timFn && event === 'loop') {
      const lo = loc[s.S];
      if (mg && mg.back && mg.copied.size < mg.hi - mg.lo + 1 && (st.line === s.whileLine || st.line === s.loneLine || st.line === s.pairFor || st.line === s.growLine)) {
        warn = `only ${mg.copied.size} of ${mg.hi - mg.lo + 1} items of temp[${mg.lo}..${mg.hi}] were copied back — check the copy loop's range`;
        if (mg.node) setNode(mg.node.key, { state: 'done', label: `${mg.cmp} cmp ✗`, title: warn });
        mg.back = false;
      }
      if (st.line === s.whileLine && Number.isInteger(size)) {
        event = 'while';
        if (mg) mg = null;
        step = size < n ? 2 : step;
      } else if (s.loneLine && st.line === s.loneLine && Number.isInteger(lo)) {
        const node = nodeOf(lo, size);
        event = node && node.lone ? 'lone' : 'pair';
        if (node && node.lone) setNode(node.key, { state: 'done', label: 'lone', title: `${node.lo}–${node.hi} has no partner in the size ${size} round` });
        mg = null;
        info = node;
      } else if (s.checkLine && st.line === s.checkLine && Number.isInteger(lo)) {
        const m = loc[s.checkMid];
        if (isIdx(m, n) && isIdx(m + 1, n)) {
          tot.checks++;
          const res = cmpVals(arr[m], arr[m + 1], s.checkOp);
          check = { m, res };
          event = 'check';
          const node = nodeOf(lo, size);
          if (res) {
            tot.skips++;
            if (node) setNode(node.key, { state: 'done', label: 'in order ✓', title: `${node.lo}–${node.mid} ends with ${fmt(arr[m])} ${s.checkOp} ${fmt(arr[m + 1])}, the start of ${node.mid + 1}–${node.hi}: already in order, merge skipped` });
            if (node && !isSorted(arr, node.lo, node.hi + 1)) warn = `skipped ${node.lo}–${node.hi}, but it is not in order`;
          }
          info = node;
        }
      } else if (st.line === s.pairFor) mg = null;
      else if (ran === s.growLine) event = 'grow';
      else if (st.line === s.runCall && Number.isInteger(loc[s.RV])) event = 'run-call';
    }
    // A lone run in a code shape without the `mid >= end` check (the list merge).
    if (s.kind === 'list' && event === 'slice' && info) {
      const node = nodeOf(info.lo, size);
      if (node && node.lone) setNode(node.key, { state: 'done', label: 'lone', title: `${node.lo}–${node.hi} has no partner in the size ${size} round` });
    }
    if (finished) event = 'done';

    // Stability: equal values with their identities rising, at the end.
    const stable = !flips.length && arr.every((x, a) => a === 0 || !sameVal(arr[a - 1], x) || ids[a - 1] < ids[a] || !finished);
    const f = {
      n, arr: [...arr], event, step, size, run: run ? run.k + 1 : 0, runsTotal: plan ? plan[0].length : 0,
      totals: { ...tot }, nodes: Object.fromEntries(nodes), stable, ids: [...ids], tone: '', warn,
    };

    const allDone = isSorted(arr) && Number.isInteger(size) && size >= n;
    // ── Caption (plain text; the renderer escapes it) ──
    const K = keyId != null ? tagOf(keyId, keyVal) : fmt(keyVal);
    const runTxt = run ? `${A}[${run.lo}..${run.hi}]` : '';
    if (event === 'done') {
      const ok = isSorted(arr);
      const ic = insertionCost(input), mc = mergeSortCmp(input);
      const all = tot.icmp + tot.mcmp;
      const groups = new Map();
      arr.forEach((x, a) => { if (dupTag[ids[a]]) { const g = groups.get(JSON.stringify(x)) || []; g.push(tagOf(ids[a], x)); groups.set(JSON.stringify(x), g); } });
      const stab = !stable ? ' Not stable ✗: equal items changed order.' : groups.size ? ` Stable ✓ (${[...groups.values()].map((g) => g.join(', ')).join('; ')} in input order).` : '';
      f.caption = ok
        ? `sorted ✓ — ${tot.merges ? `${all} comparisons (${tot.icmp} in insertion sorts + ${tot.mcmp} in merges)` : `${plural(all, 'comparison')}, all in insertion sort: n ≤ ${s.R} = ${R}, so one run covers the list and nothing is merged`}${tot.checks ? ` + ${tot.checks} order checks` : ''}, ${plural(tot.shifts, 'shift')}${s.kind === 'temp' && tot.writes ? `, ${tot.writes} copies into temp and back` : ''}${tot.skips ? `, ${tot.skips} merge skipped` : ''}. On this list insertion sort alone would make ${ic.shifts} shifts (${ic.cmp} comparisons), merge sort alone ${mc} comparisons; n·log₂n ≈ ${Math.round(n * Math.log2(Math.max(n, 1)))}.${stab} Real Tim sort also finds natural runs, picks minrun between 32 and 64 and gallops: on already sorted input it makes only n − 1 comparisons.`
        : `returned, but ${A} is not sorted ✗`;
      f.tone = ok && stable ? 'good' : 'warn';
    } else if (event === 'run-start') {
      const intro = run.k === 0 && plan ? `step 1: cut ${A} into runs of ${R} (${plan[0].map((p) => `${p.lo}–${p.hi}`).join(', ')}${plan[0].at(-1).hi - plan[0].at(-1).lo + 1 < R ? '; the last is shorter' : ''}) and insertion-sort each — insertion sort is fast on short runs. ` : '';
      f.caption = `${intro}run ${run.k + 1}/${plan ? plan[0].length : '?'}: ${runTxt} = ${list(run.before)}`;
    } else if (event === 'pass') {
      f.caption = `${ins.i} = ${loc[ins.i]}: lift ${lab(loc[ins.i])} and find its place in ${A}[${run.lo}..${loc[ins.i] - 1}]`;
    } else if (event === 'lift') {
      f.caption = `key ${K} lifted out of ${A}[${hole}] — that slot is a hole`;
    } else if (event === 'compare') {
      const q = `${A}[${cmp.j}]=${lab(cmp.j)} ${ins.op} key ${K}`;
      f.caption = warn || (cmp.result ? `${q} → yes: shift it right`
        : sameVal(cmp.x, keyVal) ? `${q} → no: equal items stop here, so ${lab(cmp.j)} stays ahead of ${K} (stable)` : `${q} → no: stop, the key goes right after it`);
      if (warn) f.tone = 'warn';
    } else if (event === 'front') {
      f.caption = `reached the start of the run (${ins.j} = ${loc[ins.j]} < ${run.lo}): ${K} is the smallest so far in this run`;
    } else if (event === 'shift') {
      f.caption = `${lab(moves[0].to)} moves right into ${A}[${moves[0].to}]; the hole moves to ${A}[${moves[0].from}]`;
    } else if (event === 'place') {
      f.caption = `${K} placed at ${A}[${writes[0]}] ${passShifts ? `after ${plural(passShifts, 'shift')}` : '(no shifts)'}`;
    } else if (event === 'run-done') {
      const len = run.hi - run.lo + 1, now = arr.slice(run.lo, run.hi + 1).map((_, q) => lab(run.lo + q));
      const why = run.shifts === 0 && len > 1 ? ` — it was already sorted: only ${plural(run.cmp, 'comparison')}, no shifts. That is why Tim sort uses insertion sort on short runs`
        : run.shifts === (len * (len - 1)) / 2 && len > 2 ? ` — it was reversed, the worst case: ${run.shifts} shifts, the most a run of ${len} can need` : '';
      f.caption = warn || `run ${run.lo}–${run.hi} sorted: [${now.join(', ')}] (${plural(run.cmp, 'comparison')}, ${plural(run.shifts, 'shift')}; sorted, not final)${why}`;
    } else if (event === 'while') {
      const row = plan && plan.find((r) => r[0] && r[0].size === size);
      f.caption = size < n
        ? `${s.W} = ${size} < ${n}: step 2, merge pairs of runs into runs of ${size * 2}${row ? ` — ${row.map((p) => (p.lone ? `${p.lo}–${p.hi} has no partner` : `${p.lo}–${p.mid} with ${p.mid + 1}–${p.hi}`)).join('; ')}` : ''}`
        : `${s.W} = ${size} ≥ ${n}: one run covers everything — done`;
    } else if (event === 'lone') {
      f.caption = `${info.lo}–${info.hi} has no partner this round (a partner would start at ${A}[${info.lo + size}], past the end): it waits for a bigger merge`;
    } else if (event === 'pair') {
      f.caption = info ? `next pair: ${A}[${info.lo}..${info.mid}] and ${A}[${info.mid + 1}..${info.hi}]` : 'next pair';
    } else if (event === 'check') {
      const { m, res } = check;
      const len = info ? info.hi - info.lo + 1 : 0;
      f.caption = res
        ? `${A}[${m}] = ${lab(m)} ${s.checkOp} ${A}[${m + 1}] = ${lab(m + 1)}: the left run already ends before the right one starts — skip, saving up to ${len - 1} comparisons and ${2 * len} copies`
        : `${A}[${m}] = ${lab(m)} ${s.checkOp} ${A}[${m + 1}] = ${lab(m + 1)}? no — the runs overlap, so merge them`;
      if (warn) { f.caption = warn; f.tone = 'warn'; }
    } else if (event === 'merge-start') {
      f.caption = `merge ${A}[${mg.lo}..${mg.mid}] (left, teal) with ${A}[${mg.mid + 1}..${mg.hi}] (right, orange) into temp[${mg.lo}..${mg.hi}]: compare the two front items, the smaller goes first`;
    } else if (event === 'mcompare') {
      const { a, b, res } = cmp;
      const q = `${lab(a)} ${s.mOp} ${lab(b)}`;
      f.caption = warn || (sameVal(arr[a], arr[b]) ? `${q}: equal — ${s.mOp} takes the left one first, so equal items keep their order (stable)`
        : res ? `${q}: yes → take ${lab(a)} from the left run` : `${q}: no → take ${lab(b)} from the right run`);
      if (warn) f.tone = 'warn';
    } else if (event === 'take') {
      f.caption = `temp[${info.k}] = ${lab(info.src)} — ${mg.written.size}/${mg.hi - mg.lo + 1} written`;
    } else if (event === 'free') {
      const side = info.src <= mg.mid ? 'left' : 'right', other = side === 'left' ? 'right' : 'left';
      f.caption = `the ${other} run is used up: temp[${info.k}] = ${lab(info.src)} is copied from the ${side} run without a comparison`;
    } else if (event === 'merge-done') {
      f.caption = `temp[${mg.lo}..${mg.hi}] holds the merged run: ${plural(mg.cmp, 'comparison')} + ${mg.free} copied without comparing (the ${mg.first || '?'} run was used up first). Now copy it back`;
    } else if (event === 'copy') {
      f.caption = `${A}[${loc[s.copyI]}] = temp[${loc[s.copyI]}] = ${lab(loc[s.copyI])} (${mg.copied.size}/${mg.hi - mg.lo + 1})`;
    } else if (event === 'merged') {
      const final = mg.lo === 0 && mg.hi === n - 1;
      f.caption = warn || `${A}[${mg.lo}..${mg.hi}] = ${list(arr.slice(mg.lo, mg.hi + 1))} is one sorted run of ${mg.hi - mg.lo + 1}${final ? ' — the whole list' : ' (not final)'}`;
      if (!warn && final) f.tone = 'good';
    } else if (event === 'listmerge') {
      f.caption = `${s.listFn}() is building a new list (recursion depth ${stack.filter((fr) => fr.fn === s.listFn).length}): one recursive call per item, and every slice copies the rest — O(n²) work and deep recursion; a merge through a temp buffer walks two indexes instead`;
    } else if (event === 'slice') {
      f.caption = warn || `${A}[${info.lo}..${info.hi}] = ${list(arr.slice(info.lo, info.hi + 1))}: the merged list is written back in one step`;
    } else if (event === 'grow') {
      f.caption = `${s.W} = ${loc[s.W]}: the runs are now up to ${loc[s.W]} long — the next round merges pairs of them`;
    } else if (event === 'run-call') {
      f.caption = `next run: ${A}[${loc[s.RV]}..${Math.min(loc[s.RV] + R - 1, n - 1)}]`;
    } else if (event === 'shifting') {
      f.caption = `${lab(loc[ins.j])} moves one slot right, from ${A}[${loc[ins.j]}] into the hole at ${A}[${loc[ins.j] + 1}]`;
    } else if (event === 'placing') {
      f.caption = `the hole is at ${A}[${hole}]: drop key ${K} into it`;
    } else if (!finished && top.fn === s.insFn && run) {
      f.caption = `insertion sort on ${runTxt}`;
    } else if (!finished && s.kind === 'temp' && top.fn === s.mergeFn && mg) {
      const l = loc[s.mL], r = loc[s.mR], k = mg.lo + mg.written.size;  // loop headers still show the old i
      const front = (p, end, side) => (Number.isInteger(p) && p <= end ? `${side} front ${A}[${p}] = ${lab(p)}` : `${side} run used up`);
      const full = !(Number.isInteger(l) && l <= mg.mid) && !(Number.isInteger(r) && r <= mg.hi);
      f.caption = !Number.isInteger(l) || !Number.isInteger(r) ? `set the two front pointers: ${s.mL} at ${A}[${mg.lo}], ${s.mR} at ${A}[${mg.mid + 1}]`
        : full ? `both runs used up: temp[${mg.lo}..${mg.hi}] is full` : isIdx(k, n) ? `fill temp[${k}]: ${front(l, mg.mid, 'left')}, ${front(r, mg.hi, 'right')}` : `merge ${A}[${mg.lo}..${mg.mid}] with ${A}[${mg.mid + 1}..${mg.hi}]`;
    } else if (!finished && s.kind === 'temp' && mg && top.fn === s.timFn) {
      const k = loc[s.copyI];
      f.caption = st.line === s.copyLine && isIdx(k, n) && Array.isArray(loc[s.T])
        ? `copy back: ${A}[${k}] = temp[${k}] = ${tagOf(mg.tids[k], loc[s.T][k])}`
        : `copy temp[${mg.lo}..${mg.hi}] back into ${A}[${mg.lo}..${mg.hi}]`;
    } else if (!finished && top.fn === s.timFn && st.line === s.growLine && Number.isInteger(size)) {
      f.caption = `round done: every run is now up to ${Math.min(size * 2, n)} long — ${s.W} doubles to ${size * 2}`;
    } else if (!finished && top.fn === s.timFn && allDone) {
      f.caption = `${A} is one sorted run: return it`;
    } else if (!finished && top.fn === s.timFn && step === 2 && Number.isInteger(loc[s.S]) && Number.isInteger(size)) {
      const node = nodeOf(loc[s.S], size), o = node && nodes.get(node.key);
      f.caption = !node ? `round ${s.W} = ${size}: merge pairs of runs of ${size}`
        : node.lone ? `${node.lo}–${node.hi} is a lone run: skip it this round`
          : o && o.label === 'in order ✓' ? `${node.lo}–${node.mid} and ${node.mid + 1}–${node.hi} are already in order: skip the merge`
            : `pair: ${A}[${node.lo}..${node.mid}] (left) and ${A}[${node.mid + 1}..${node.hi}] (right)`;
    } else if (!finished && top.fn === s.timFn && step === 1 && plan && runs.length === plan[0].length && !Number.isInteger(loc[s.W])) {
      f.caption = `step 1 done: all ${plural(runs.length, 'run')} are sorted. Step 2 merges neighbouring runs, starting with ${s.W} = ${R}`;
    } else if (!finished && top.fn === s.timFn && step === 1 && Number.isInteger(loc[s.RV]) && R) {
      f.caption = `next run: ${A}[${loc[s.RV]}..${Math.min(loc[s.RV] + R - 1, n - 1)}]`;
    } else {
      f.caption = `${A} has ${plural(n, 'item')}: Tim sort insertion-sorts short runs, then merges them, doubling their size`;
    }
    if (warn && !f.tone) f.tone = 'warn';

    // ── The pane's view of this step ──
    f.name = A;
    f.markers = [];
    f.tags = {};
    const inMerge = !!mg && !finished && (top.fn === s.mergeFn || top.fn === s.timFn);
    const runDone = (k) => runs.some((r) => r !== run && k >= r.lo && k <= r.hi) || (run && event === 'run-done' && k >= run.lo && k <= run.hi);
    for (let k = 0; k < n; k++) {
      if (finished || allDone) { if (isSorted(arr)) addTag(f.tags, k, 'done'); continue; }
      if (top.fn === s.insFn && run && event !== 'run-done') {
        if (k < run.lo || k > run.hi) { if (runDone(k)) addTag(f.tags, k, 'sorted'); addTag(f.tags, k, 'out'); continue; }
        if (lifted && k === hole) { addTag(f.tags, k, 'hole'); continue; }
        if (cmp && k === cmp.j) { addTag(f.tags, k, cmp.result ? 'hit' : 'cmp'); continue; }
        const upTo = lifted || event === 'place' ? loc[ins.i] : (loc[ins.i] ?? run.lo) - 1;
        if (k <= upTo) addTag(f.tags, k, 'sorted');
        continue;
      }
      if (inMerge) {
        const last = mg.lo === 0 && mg.hi === n - 1;
        if (k < mg.lo || k > mg.hi) { addTag(f.tags, k, 'sorted'); addTag(f.tags, k, 'out'); continue; }
        if (mg.copied.has(k)) { addTag(f.tags, k, last ? 'done' : 'sorted'); continue; }
        if (mg.back) { addTag(f.tags, k, 'taken'); continue; }
        if (cmp && (k === cmp.a || k === cmp.b)) { addTag(f.tags, k, k === (cmp.res ? cmp.a : cmp.b) ? 'hit' : 'cmp'); continue; }
        addTag(f.tags, k, k <= mg.mid ? 'lhalf' : 'rhalf');
        if (mg.taken.has(k)) addTag(f.tags, k, 'taken');
        continue;
      }
      if (check && (k === check.m || k === check.m + 1)) { addTag(f.tags, k, check.res ? 'cmp' : 'hit'); continue; }
      if (step >= 1 && (runDone(k) || step === 2)) addTag(f.tags, k, n <= (R || 0) && step === 1 && event === 'run-done' ? 'done' : 'sorted');
    }
    if (!finished) {
      if (top.fn === s.insFn && run) {
        if (isIdx(loc[ins.i], n) && event !== 'run-done') f.markers.push({ name: ins.i, idx: loc[ins.i], role: 'left' });
        if (lifted && isIdx(loc[ins.j], n) && loc[ins.j] >= run.lo) f.markers.push({ name: ins.j, idx: loc[ins.j], role: 'fast' });
      } else if (inMerge && top.fn === s.mergeFn) {
        if (isIdx(loc[s.mL], n) && loc[s.mL] <= mg.mid) f.markers.push({ name: s.mL, idx: loc[s.mL], role: 'left' });
        if (isIdx(loc[s.mR], n) && loc[s.mR] <= mg.hi) f.markers.push({ name: s.mR, idx: loc[s.mR], role: 'right' });
      } else if (inMerge && mg.back && isIdx(loc[s.copyI], n)) f.markers.push({ name: s.copyI, idx: loc[s.copyI], role: 'fast' });
      else if (check) f.markers.push({ name: s.checkMid, idx: check.m, role: 'left' });
    }
    f.labels = {};
    arr.forEach((x, a) => { if (dupTag[ids[a]]) f.labels[a] = tagOf(ids[a], x); });
    f.float = !finished && lifted && top.fn === s.insFn && isIdx(hole, n) ? { idx: hole, value: keyVal } : null;
    f.moves = moves;
    f.writes = writes;

    // The temp row while a merge or its copy back runs.
    const T = s.kind === 'temp' ? loc[s.T] : null;
    f.lane = inMerge && Array.isArray(T) && T.length >= mg.hi + 1 ? {
      label: s.T,
      values: T.slice(mg.lo, mg.hi + 1).map((x, q) => (mg.written.has(mg.lo + q) ? x : null)),
      offset: mg.lo,
      tags: Object.fromEntries([...mg.written].map((k) => [k - mg.lo, [info && info.k === k && (event === 'take' || event === 'free') ? 'hit' : mg.copied.has(k) ? 'out' : 'sorted']])),
      labels: Object.fromEntries([...mg.written].filter((k) => dupTag[mg.tids[k]]).map((k) => [k - mg.lo, tagOf(mg.tids[k], T[k])])),
    } : null;
    f.flights = f.lane ? flights : [];

    // The plan: runs, then one row per merge round.
    f.tree = [];
    if (plan) plan.forEach((row, d) => row.forEach((p) => {
      const o = nodes.get(p.key) || {};
      const state = finished ? 'done' : o.state || 'todo';
      f.tree.push({
        lo: p.lo, hi: p.hi, depth: d, state,
        label: o.label && state === 'done' ? o.label : `${p.lo}–${p.hi}`,
        title: o.title || (p.run ? `run ${p.lo}–${p.hi}: insertion sort` : p.lone ? `${p.lo}–${p.hi}: no partner in the size ${p.size} round` : `merge ${p.lo}–${p.mid} with ${p.mid + 1}–${p.hi} (size ${p.size} → ${p.size * 2})`),
      });
    }));

    const all = tot.icmp + tot.mcmp + tot.checks;
    f.badges = [
      { text: finished ? 'sorted' : step === 1 ? `step 1: insertion sort, run ${run ? run.k + 1 : 0}/${plan ? plan[0].length : '?'}` : step === 2 ? `step 2: merge, size ${size} → ${size * 2}` : 'not started', tone: finished ? 'good' : undefined },
      { text: `n ${n}` },
      ...(R ? [{ text: `MIN_RUN ${R}`, title: 'Run length; real Tim sort picks 32 to 64' }] : []),
      { text: `comparisons ${all}`, title: `${tot.icmp} in insertion sorts + ${tot.mcmp} in merges + ${tot.checks} order checks` },
      { text: `shifts ${tot.shifts}` },
      ...(s.kind === 'temp' ? [{ text: `to temp ${tot.writes}` }, { text: `copied back ${tot.copies}` }] : [{ text: `merges ${tot.merges}` }]),
      ...(s.checkLine ? [{ text: `skipped ${tot.skips}`, title: 'Pairs of runs already in order: no merge needed' }] : []),
    ];
    f.flashes = event === 'done' && !(prev && prev.event === 'done') && isSorted(arr) ? Array.from({ length: n }, (_, k) => ({ idx: k, cls: 'tp-found' })) : [];
    if (event === 'run-done') run = null;
    prev = f;
    return f;
  });
}
