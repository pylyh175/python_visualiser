/* ═══════════════ Counting sort facts (pure — no DOM, no state) ═══════════════
   2026-12-02 counting sort design. Reads the running code once (scan) and the
   tracer's per-step snapshots (analyse) for a counting sort: a counts list
   indexed by value (optionally shifted by the minimum), a loop that counts
   (counts[num - min] += 1), a running-totals loop (counts[k] += counts[k - 1]),
   a placement loop into an output list (from the back = stable), and a copy
   back into the input (or the output returned). Each frame carries the output
   row (lane), the counts row (rows, labelled by value), each value's slot range
   (tree brackets, the next free slot as the pivot) and the values in flight.
   Frames follow sortFacts.js. */

import { ID, codeLines, blockOf, isIdx, callId, fmt, isSorted, addTag } from '../kits/sortFacts.js';

export const NEEDS = 'No counting sort found — needs counts[num - min_val] += 1 in a loop over the list, running totals counts[k] += counts[k - 1], then output[counts[num - min_val] - 1] = num with counts[num - min_val] -= 1 in a loop over the list.';

const SUP = 'ᵃᵇᶜᵈᵉᶠᵍʰⁱʲᵏˡᵐⁿᵒᵖʳˢᵗᵘᵛʷˣʸᶻ';
const plural = (k, w) => `${k} ${w}${k === 1 ? '' : 's'}`;
const list = (a) => `[${a.map(fmt).join(', ')}]`;
const indent = (t) => t.match(/^\s*/)[0].length;
const norm = (t) => t.replace(/\s+/g, '');

// `X` or `X - M` (M a name or an integer) → { X, M }, else null.
function keyOf(e) {
  const t = norm(e);
  let m = new RegExp(`^(${ID})$`).exec(t);
  if (m) return { X: m[1], M: null };
  m = new RegExp(`^(${ID})-(${ID}|\\d+)$`).exec(t);
  return m ? { X: m[1], M: m[2] } : null;
}

// The nearest line above k with less indent (its block header).
function headerOf(lines, k) {
  const ind = indent(lines[k - 1]);
  for (let ln = k - 1; ln >= 1; ln--) if (lines[ln - 1].trim() && indent(lines[ln - 1]) < ind) return ln;
  return null;
}

export function scan(code) {
  const lines = codeLines(code);
  const FORIN = new RegExp(`^\\s*for\\s+(${ID})\\s+in\\s+(?:reversed\\s*\\(\\s*(${ID})\\s*\\)|(${ID}))\\s*:\\s*$`);
  const FORR = new RegExp(`^\\s*for\\s+(${ID})\\s+in\\s+range\\s*\\(`);
  const at = (re, from = 1) => { for (let k = from; k <= lines.length; k++) if (re.test(lines[k - 1])) return k; return null; };
  for (let c = 1; c <= lines.length; c++) {
    const m = new RegExp(`^\\s*(${ID})\\s*\\[(.+)\\]\\s*\\+=\\s*1\\s*$`).exec(lines[c - 1]);
    const key = m && keyOf(m[2]);
    if (!key) continue;
    const C = m[1], { X, M } = key;
    const countFor = headerOf(lines, c);
    const f = countFor && FORIN.exec(lines[countFor - 1]);
    if (!f || f[1] !== X || f[2]) continue;
    const A = f[3];
    // Running totals: C[K] += C[K - 1] (or C[K] = C[K] + C[K - 1]) in `for K in range`.
    const TOT = new RegExp(`^\\s*${C}\\s*\\[\\s*(${ID})\\s*\\]\\s*(?:\\+=\\s*${C}\\s*\\[\\s*\\1\\s*-\\s*1\\s*\\]|=\\s*${C}\\s*\\[\\s*\\1\\s*\\]\\s*\\+\\s*${C}\\s*\\[\\s*\\1\\s*-\\s*1\\s*\\])\\s*$`);
    const totalsLine = at(TOT, c + 1);
    if (!totalsLine) continue;
    const K = TOT.exec(lines[totalsLine - 1])[1];
    const totalsFor = headerOf(lines, totalsLine);
    if (!totalsFor || (FORR.exec(lines[totalsFor - 1]) || [])[1] !== K) continue;
    // Placement: for Y in reversed(A) / A, output[P] = Y, C[Y - M] -= 1.
    let place = null;
    for (let p = totalsLine + 1; p <= lines.length && !place; p++) {
      const g = FORIN.exec(lines[p - 1]);
      if (!g || (g[2] || g[3]) !== A) continue;
      const Y = g[1], body = blockOf(lines, p);
      const sameKey = (e) => { const q = keyOf(e); return q && q.X === Y && q.M === M; };
      const writeLine = body.find((ln) => new RegExp(`^\\s*${ID}\\s*\\[.+\\]\\s*=\\s*${Y}\\s*$`).test(lines[ln - 1]));
      const decLine = body.find((ln) => { const d = new RegExp(`^\\s*${C}\\s*\\[(.+)\\]\\s*-=\\s*1\\s*$`).exec(lines[ln - 1]); return d && sameKey(d[1]); });
      if (!writeLine || !decLine) continue;
      const w = new RegExp(`^\\s*(${ID})\\s*\\[(.+)\\]\\s*=`).exec(lines[writeLine - 1]);
      const O = w[1], P = w[2].trim();
      const named = new RegExp(`^${ID}$`).test(P) ? P : null;
      const posLine = named ? body.find((ln) => ln < writeLine && new RegExp(`^\\s*${named}\\s*=`).test(lines[ln - 1])) ?? null : null;
      place = { Pexpr: w[2].trim(), Y, reversed: !!g[2], placeFor: p, placeLines: new Set([p, ...body]), writeLine, decLine, O, P: named, posLine, firstPlaceLine: body[0] };
    }
    if (!place) continue;
    // Copy back (optional): A[I] = O[I] in `for I in range`.
    const COPY = new RegExp(`^\\s*${A}\\s*\\[\\s*(${ID})\\s*\\]\\s*=\\s*${place.O}\\s*\\[\\s*\\1\\s*\\]\\s*$`);
    const copyLine = at(COPY, place.writeLine + 1);
    const copyFor = copyLine ? headerOf(lines, copyLine) : null;
    const assign = (name) => at(new RegExp(`^\\s*${name}\\s*=[^=]`));
    const minLine = at(new RegExp(`^\\s*${ID}\\s*=\\s*min\\s*\\(\\s*${A}\\s*\\)\\s*$`));
    const maxLine = at(new RegExp(`^\\s*${ID}\\s*=\\s*max\\s*\\(\\s*${A}\\s*\\)\\s*$`));
    return {
      A, C, X, M, K, ...place,
      countFor, countLine: c, countLines: new Set([countFor, ...blockOf(lines, countFor)]),
      totalsFor, totalsLine, totalsLines: new Set([totalsFor, ...blockOf(lines, totalsFor)]),
      copyLine, I: copyLine ? COPY.exec(lines[copyLine - 1])[1] : null, copyFor,
      copyLines: copyFor ? new Set([copyFor, ...blockOf(lines, copyFor)]) : new Set(),
      countsInit: assign(C), outputInit: assign(place.O),
      minLine, minVar: minLine ? /^\s*(\w+)/.exec(lines[minLine - 1])[1] : null,
      maxLine, maxVar: maxLine ? /^\s*(\w+)/.exec(lines[maxLine - 1])[1] : null,
    };
  }
  return null;
}

export const legend = () => [
  ['hit', 'being read / written'],
  ['range', 'counted'],
  ['taken', 'placed in the output'],
  ['cmp', 'running total added'],
  ['sorted', 'output slot filled'],
  ['done', 'final position'],
];

// One frame per step (null where the list is not in scope). Besides the
// contract fields: n, k, shift, event, phase, nCount, nTotal, nPlaced, nCopied,
// counts, output, written, stable, ids (read by the sim).
export function analyse(steps, s) {
  const { A, C, X, M, K, Y, O, P, I } = s;
  let ids = null, dupTag = null, inp = null, prevCounts = null, prev = null;
  let phase = 0, fnId = null, finished = false;
  let nCount = 0, nTotal = 0, nPlaced = 0, nCopied = 0, lastK = 0, lastShift = 0;
  let cnt = null, tot = null, pend = null;
  const written = new Set(), copied = new Set(), counted = new Set(), placed = new Set();
  let tids = [];

  return steps.map((st, idx) => {
    const loc = (st && st.locals) || {};
    const arr = loc[A];
    if (!Array.isArray(arr)) return null;
    const n = arr.length;
    if (!ids) {
      ids = arr.map((_, k) => k);
      inp = [...arr];
      const seen = new Map();
      dupTag = arr.map((x) => { const key = JSON.stringify(x); const c = seen.get(key) || 0; seen.set(key, c + 1); return c; });
      const many = new Set([...seen].filter(([, c]) => c > 1).map(([key]) => key));
      dupTag = dupTag.map((c, k) => (many.has(JSON.stringify(arr[k])) ? SUP[c] || `#${c + 1}` : ''));
      tids = arr.map(() => null);
    }
    const tagOf = (id, x) => (id != null && dupTag[id] ? `${fmt(x)}${dupTag[id]}` : fmt(x));
    const lab = (k) => (isIdx(k, n) ? tagOf(ids[k], arr[k]) : '?');
    const labIn = (k) => (isIdx(k, n) ? tagOf(k, inp[k]) : '?');

    const counts = Array.isArray(loc[C]) ? loc[C] : null;
    const out = Array.isArray(loc[O]) ? loc[O] : null;
    const k = counts ? (lastK = counts.length) : lastK;   // after the return the list is gone, the verdict still needs k
    const shift = M == null ? 0 : /^\d+$/.test(M) ? Number(M) : Number.isInteger(loc[M]) ? (lastShift = loc[M]) : lastShift;
    const valOf = (j) => j + shift;
    const idxOf = (v) => v - shift;
    const stack = st.stack || [];
    const call = callId(st);
    const before = steps[idx - 1];
    const ran = before && callId(before) === call ? before.line : null;
    const rets = new Set((st.ret || []).map((r) => r.id));

    // Phases from the loops' lines, in the function that holds them.
    let phaseStart = 0;
    const inFn = fnId == null || call === fnId;
    if (inFn) {
      const to = s.countLines.has(st.line) ? 1 : s.totalsLines.has(st.line) ? 2 : s.placeLines.has(st.line) ? 3 : s.copyLines.has(st.line) ? 4 : 0;
      if (to > phase) {
        if (to === 1) fnId = call;
        if (to >= 2 && !cnt && counts) cnt = [...counts];
        if (to >= 3 && !tot && counts) tot = [...counts];
        phase = to;
        phaseStart = to;
      }
    }
    if (fnId != null && !finished && (rets.has(fnId) || !stack.some((fr) => fr.id === fnId))) finished = true;

    let event;
    if (finished) event = 'done';
    else if (inFn && ran === s.countLine) event = 'count';
    else if (inFn && ran === s.totalsLine) event = 'total';
    else if (inFn && ran === s.writeLine) event = 'place';
    else if (inFn && ran === s.decLine) event = 'dec';
    else if (inFn && s.posLine && ran === s.posLine) event = 'position';
    else if (inFn && ran === s.copyLine) event = 'copy';
    else if (phaseStart) event = `phase${phaseStart}`;
    else if (inFn && st.line === s.countLine) event = 'count-next';
    else if (inFn && st.line === s.totalsLine) event = 'total-next';
    else if (inFn && phase === 3 && st.line === s.firstPlaceLine) event = 'place-next';
    else if (inFn && s.minLine && ran === s.minLine) event = 'min';
    else if (inFn && s.maxLine && ran === s.maxLine) event = 'max';
    else if (inFn && phase === 3 && st.line === s.writeLine) event = 'write-next';
    else if (phase && inFn) event = 'loop';
    else event = phase ? 'idle' : 'start';

    let warn = '', flights = [], cur = null;   // cur: the counter (j) this step is about
    // The item this step reads, from the loop's progress (for-in loops have no index).
    if (event === 'count-next') pend = { ci: nCount, x: loc[X], j: idxOf(loc[X]) };
    if (event === 'count' && pend) {
      const { ci, x } = pend;
      let { j } = pend;
      nCount++;
      counted.add(ci);
      if (j < 0) { warn = `${X} = ${fmt(x)} → ${C}[${j}]: a negative index counts from the END, so this hit ${C}[${j + k}] — shift by the minimum (${C}[${X} - min_val])`; j += k; }
      cur = j;
      if (isIdx(ci, n) && isIdx(j, k)) flights.push({ from: { bar: ci }, to: { row: 0, k: j }, value: labIn(ci) });
      pend = { ...pend, j };
    }
    if (event === 'place-next') {
      const pi = s.reversed ? n - 1 - nPlaced : nPlaced;
      pend = { pi, y: loc[Y], j: idxOf(loc[Y]) };
    }
    if (event === 'write-next' && pend && !P) {
      // output[expr] = y: the slot the line is about to use, from the counts as they are now.
      const m = new RegExp(`^${C}\\[(.+)\\](-1)?$`).exec(norm(s.Pexpr));
      pend.pos = m && isIdx(pend.j, k) ? counts[pend.j] - (m[2] ? 1 : 0) : null;
    }
    let pos = null;
    if (event === 'place' && pend) {
      pos = P ? loc[P] : pend.pos ?? (isIdx(pend.j, k) && counts ? counts[pend.j] - 1 : null);
      nPlaced++;
      placed.add(pend.pi);
      cur = pend.j;
      if (Number.isInteger(pos) && out && pos >= 0 && pos < out.length) {
        if (written.has(pos)) warn = `${O}[${pos}] was already filled — two items placed in one slot`;
        const lo = tot && cnt && isIdx(pend.j, k) ? tot[pend.j] - cnt[pend.j] : null;
        if (!warn && lo != null && (pos < lo || pos > tot[pend.j] - 1)) warn = `${fmt(pend.y)} went to slot ${pos}, outside the ${fmt(pend.y)}s' slots ${lo}..${tot[pend.j] - 1}`;
        written.add(pos);
        tids[pos] = pend.pi;
        if (isIdx(pend.pi, n) && pos < n) flights.push({ from: { bar: pend.pi }, to: { lane: pos }, value: labIn(pend.pi) });
      }
      pend.pos = pos;
    }
    if (event === 'position' && pend) { cur = pend.j; pend.pos = loc[P]; }
    if (event === 'dec' && pend) cur = pend.j;
    let ci = null;
    if (event === 'copy') {
      ci = loc[I];
      nCopied++;
      if (isIdx(ci, n)) { copied.add(ci); ids[ci] = tids[ci]; if (out && ci < out.length) flights.push({ from: { lane: ci }, to: { bar: ci }, value: tagOf(tids[ci], out[ci]) }); }
    }
    if (event === 'total') { nTotal++; cur = loc[K]; }
    if (event === 'total-next') cur = loc[K];

    // Phase checks.
    if (event === 'phase2' && cnt) {
      const sum = cnt.reduce((a, b) => a + b, 0);
      if (sum !== n) warn = `the counts add up to ${sum}, not n = ${n}: some item was not counted (or counted twice)`;
    }
    if (event === 'phase3' && tot) {
      const dip = tot.findIndex((x, j) => j && x < tot[j - 1]);
      if (dip > 0) warn = `the running totals go down at ${C}[${dip}]`;
      else if (tot.length && tot[tot.length - 1] !== n) warn = `the last running total is ${tot[tot.length - 1]}, not n = ${n}`;
    }
    if (event === 'phase4' && out && written.size < n) warn = `only ${written.size} of ${n} output slots were filled before the copy back`;

    const result = s.copyLine ? arr : out || arr;
    // Stability: equal values in their input order (identities rising) in the result.
    const rids = s.copyLine ? ids : tids;
    const flips = [];
    result.forEach((x, a) => {
      for (let b = a + 1; b < result.length; b++) {
        if (rids[a] != null && rids[b] != null && JSON.stringify(result[b]) === JSON.stringify(x) && rids[b] < rids[a]) flips.push([a, b]);
      }
    });
    const f = {
      n, arr, k, shift, event, phase, nCount, nTotal, nPlaced, nCopied, counts: counts ? [...counts] : null, output: out ? [...out] : null,
      written: [...written].sort((a, b) => a - b), stable: flips.length === 0, ids: [...ids], tone: '', warn,
    };

    // Caption (plain text; the renderer escapes it).
    const minus = (v) => (v < 0 ? `(${v})` : `${v}`);
    const shiftTxt = M == null ? `${C}[v] counts the value v` : `${C}[v - ${M}] counts the value v (${M} = ${shift})`;
    const vs = (j) => `${fmt(valOf(j))}s`;
    if (event === 'done') {
      const ok = isSorted(result);
      const nlogn = Math.round(n * Math.log2(Math.max(n, 1)));
      let stab;
      if (dupTag.some(Boolean)) {
        if (flips.length) { const [a, b] = flips[0]; stab = ` Not stable ✗: ${tagOf(rids[a], result[a])} ended before ${tagOf(rids[b], result[b])}${s.reversed ? '' : ' (placing from the front reverses equal items)'}.`; }
        else {
          const groups = new Map();
          result.forEach((x, a) => { if (rids[a] != null && dupTag[rids[a]]) { const g = groups.get(JSON.stringify(x)) || []; g.push(tagOf(rids[a], x)); groups.set(JSON.stringify(x), g); } });
          stab = ` Stable ✓: ${[...groups.values()].map((g) => g.join(', ')).join(' and ')} kept their order.`;
        }
      } else stab = s.reversed ? ' Placing from the back keeps equal items in order: stable.' : ' Placing from the front would reverse equal items: not stable.';
      f.caption = ok
        ? `sorted ✓ — 0 comparisons: ${nCount} counts + ${nTotal} running-total steps + ${nPlaced} placements${s.copyLine ? ` + ${nCopied} copies` : ''}, O(n + k) with n = ${n}, k = ${k}. No item is compared with another, so it beats n·log₂n ≈ ${nlogn} — but it only works on integers and needs ${k} counters + ${n} output slots: a range like 1..1 000 000 would need a million counters.${stab}`
        : `returned, but ${s.copyLine ? A : O} is not sorted ✗`;
      f.tone = ok ? 'good' : 'warn';
    } else if (event === 'start') {
      f.caption = `${A} has ${plural(n, 'item')}, all integers — counting sort will place them without comparing any two`;
    } else if (event === 'min') {
      f.caption = `${s.minVar} = ${fmt(loc[s.minVar])}: the smallest value — its counter will be ${C}[0]`;
    } else if (event === 'max') {
      const lo = loc[s.minVar], hi = loc[s.maxVar];
      f.caption = Number.isInteger(lo) && Number.isInteger(hi)
        ? `${s.maxVar} = ${fmt(hi)}: the values span ${lo}..${hi}, so ${hi - lo + 1} counters are needed (k = ${hi - lo + 1})`
        : `${s.maxVar} = ${fmt(hi)}: the largest value`;
    } else if (event === 'phase1') {
      f.caption = `${C} = [0] * ${k}: one counter per possible value ${valOf(0)}..${valOf(k - 1)} — ${shiftTxt}. Phase 1: count how often each value occurs`;
    } else if (event === 'count-next') {
      const { ci: i, x, j } = pend;
      f.caption = M == null
        ? `${X} = ${labIn(i)} (${A}[${i}]) → its counter is ${C}[${fmt(x)}]`
        : `${X} = ${labIn(i)} (${A}[${i}]) → its counter is ${C}[${X} - ${M}] = ${C}[${fmt(x)} - ${minus(shift)}] = ${C}[${j}]`;
      cur = j;
    } else if (event === 'count') {
      f.caption = warn || `${C}[${pend.j}] (the ${vs(pend.j)}) is now ${counts[pend.j]} — ${nCount}/${n} counted`;
      if (warn) f.tone = 'warn';
    } else if (event === 'phase2') {
      const zero = cnt ? cnt.map((c, j) => (c ? null : valOf(j))).filter((v) => v != null) : [];
      f.caption = `phase 2: running totals. The counts ${list(cnt || [])} add up to ${n}${zero.length ? ` (no ${zero.join(', ')} in the list: zero)` : ''}. Each counter now becomes how many items are ≤ its value`;
    } else if (event === 'total-next') {
      const j = loc[K];
      f.caption = `${K} = ${j}: ${C}[${j}] += ${C}[${j - 1}] — add the total so far (${plural(counts[j - 1], "item")} ≤ ${valOf(j - 1)}) to the count of ${valOf(j)} (${counts[j]})`;
    } else if (event === 'total') {
      const j = loc[K], old = prevCounts ? prevCounts[j] : null, add = counts[j - 1], now = counts[j];
      f.caption = `${C}[${j}] = ${old} + ${add} = ${now}: ${plural(now, 'item')} are ≤ ${valOf(j)}${cnt && cnt[j]
        ? ` — the ${vs(j)} end just before slot ${now}` : ` — no ${valOf(j)} in the list, so the total does not grow`}`;
    } else if (event === 'phase3') {
      f.caption = `phase 3: place. Running totals ${list(tot || [])}: ${C}[j] is one past the last slot of its value (brackets). ${O} starts as ${n} placeholder ${fmt(out ? out[0] : 0)}s (shown ·). Go through ${A} from the ${s.reversed ? 'back, so equal items keep their order' : 'front — equal items will come out reversed'}`;
    } else if (event === 'place-next') {
      const { pi, j } = pend;
      f.caption = isIdx(j, k)
        ? `${Y} = ${labIn(pi)} (${A}[${pi}]) → ${C}[${j}] = ${counts[j]}: the ${vs(j)}' next free slot is ${counts[j]} − 1 = ${counts[j] - 1}`
        : `${Y} = ${labIn(pi)} (${A}[${pi}])`;
      cur = j;
    } else if (event === 'position') {
      f.caption = `${P} = ${C}[${pend.j}] − 1 = ${loc[P]}`;
    } else if (event === 'write-next') {
      f.caption = `place ${labIn(pend.pi)} in ${O}`;
      cur = pend.j;
    } else if (event === 'place') {
      f.caption = warn || `${labIn(pend.pi)} placed in ${O}[${pos}] — ${nPlaced}/${n} placed`;
      f.tone = warn ? 'warn' : '';
    } else if (event === 'dec') {
      const j = pend.j, lo = tot && cnt && isIdx(j, k) ? tot[j] - cnt[j] : null, c = counts[j];
      f.caption = `${C}[${j}] = ${c}: ${lo != null && c <= lo ? `all ${vs(j)} are placed` : `the next ${valOf(j)} will go to slot ${c - 1}`}`;
    } else if (event === 'phase4') {
      f.caption = `phase 4: ${O} = ${list(out || [])} is sorted — copy it back into ${A}`;
    } else if (event === 'copy') {
      f.caption = `${A}[${ci}] = ${O}[${ci}] = ${lab(ci)} — in its final place (${nCopied}/${n})`;
      f.tone = 'good';
    } else if (event === 'loop') {
      const inLoop = [null, s.countLines, s.totalsLines, s.placeLines, s.copyLines][phase].has(st.line);
      if (!inLoop) f.caption = phase === 2 ? `running totals done: ${list(counts || [])}` : `phase ${phase} done`;
      else f.caption = phase === 1 ? `next item to count (${nCount}/${n} so far)` : phase === 2 ? 'next running total'
        : phase === 3 ? `next item to place (${nPlaced}/${n} so far)` : `next slot to copy back (${nCopied}/${n})`;
    } else f.caption = `${A}[0..${n - 1}]`;

    // The pane's view of this step (sortFacts.js contract).
    f.name = A;
    f.markers = [];
    const readAt = (event === 'count-next' || event === 'count') && pend ? pend.ci
      : phase === 3 && pend && ['place-next', 'position', 'write-next', 'place', 'dec'].includes(event) ? pend.pi : null;
    if (isIdx(readAt, n)) f.markers.push({ name: phase === 3 ? 'placing' : 'reading', idx: readAt, role: 'fast' });   // not the loop variable: it holds the value, the marker an index
    if (event === 'copy' && isIdx(ci, n)) f.markers.push({ name: I, idx: ci, role: 'fast' });

    f.tags = {};
    for (let a = 0; a < n; a++) {
      let t = null;
      if (finished) t = isSorted(result) && s.copyLine ? 'done' : 'taken';
      else if (a === readAt || (event === 'copy' && a === ci)) t = 'hit';
      else if (copied.has(a)) t = 'done';
      else if (placed.has(a) || phase === 4) t = 'taken';
      else if (counted.has(a) || phase >= 2) t = 'range';
      if (t) addTag(f.tags, a, t);
    }
    f.labels = {};
    arr.forEach((x, a) => { if (ids[a] != null && dupTag[ids[a]]) f.labels[a] = tagOf(ids[a], x); });

    // The output row: written slots only (the rest are placeholders).
    f.lane = out && out.length === n && phase >= 3 ? {
      label: O,
      values: out.map((x, a) => (written.has(a) ? x : null)),
      offset: 0,
      tags: Object.fromEntries([...written].map((a) => [a, [(event === 'place' && a === pos) || (event === 'copy' && a === ci) ? 'hit' : 'sorted']])),
      labels: Object.fromEntries([...written].filter((a) => tids[a] != null && dupTag[tids[a]]).map((a) => [a, tagOf(tids[a], out[a])])),
    } : null;

    // The counts row, each box labelled by the value it counts.
    f.rows = counts ? [{
      label: C,
      values: [...counts],
      heads: counts.map((_, j) => fmt(valOf(j))),
      subs: counts.map((_, j) => `[${j}]`),
      tags: Object.fromEntries(counts.map((c, j) => {
        const t = [];
        if (j === cur && isIdx(j, k)) t.push('hit');
        else if ((event === 'total' || event === 'total-next') && j === loc[K] - 1) t.push('cmp');
        else if (c === 0 && phase >= 1 && phase < 3) t.push('hole');
        return [j, t];
      }).filter(([, t]) => t.length)),
    }] : [];

    // Each value's slot range (from phase 3): a bracket over the output row,
    // its next free slot as the pivot. Values that never occur: a mark between slots.
    f.tree = [];
    if (tot && cnt && phase >= 3 && tot.length === cnt.length) {
      cnt.forEach((c, j) => {
        const hi = tot[j] - 1, lo = tot[j] - c;
        if (lo < 0 || hi >= n || lo > n) return;
        const v = fmt(valOf(j));
        const next = counts && phase === 3 ? counts[j] - 1 : null;
        const node = {
          lo, hi, depth: c ? 0 : 1,
          state: finished || phase === 4 || (counts && counts[j] <= lo) ? 'done' : j === cur ? 'active' : 'open',
          label: c === 0 ? `${v}: none` : c === 1 ? `${v}: ${lo}` : `${v} ×${c}: ${lo}–${hi}`,
          title: c === 0 ? `${v} does not occur: no slots` : `${v} occurs ${plural(c, 'time')} → output slots ${lo}..${hi}`,
        };
        if (c && Number.isInteger(next) && next >= lo && next <= hi) node.pivot = next;
        f.tree.push(node);
      });
    }
    f.flights = flights;
    f.badges = [
      { text: finished ? 'sorted' : phase ? `phase ${phase}/4: ${['', 'count', 'running totals', 'place', 'copy back'][phase]}` : 'not started', tone: finished ? 'good' : undefined },
      { text: `n ${n}` },
      ...(k ? [{ text: `k ${k} (${valOf(0)}..${valOf(k - 1)})`, title: 'Counters: one per possible value from the minimum to the maximum' }] : []),
      { text: 'comparisons 0', tone: 'good', title: 'No item is ever compared with another to decide its place (min() and max() only find the range)' },
      { text: `counted ${nCount}/${n}` },
      { text: `totals ${nTotal}/${Math.max(k - 1, 0)}` },
      { text: `placed ${nPlaced}/${n}` },
      ...(s.copyLine ? [{ text: `copied ${nCopied}/${n}` }] : []),
    ];
    f.moves = [];
    f.writes = [];
    f.flashes = event === 'done' && !(prev && prev.event === 'done') && isSorted(result) && s.copyLine ? Array.from({ length: n }, (_, idx2) => ({ idx: idx2, cls: 'tp-found' })) : [];
    prevCounts = counts ? [...counts] : prevCounts;
    prev = f;
    return f;
  });
}
