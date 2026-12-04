/* ═══════════════ Radix sort facts (pure — no DOM, no state) ═══════════════
   2026-12-03 radix sort design. Reads the running code once (scan) and the
   tracer's per-step snapshots (analyse) for an LSD radix sort: a loop
   `while max_num // exp > 0` (or max / exp >= 1) whose passes are each a
   counting sort on the digit (num // exp) % 10 — count = [0] * 10, counts,
   running totals, placement into an output list with count[digit] -= 1, a
   copy back — then exp *= 10. The pass may live in a helper called once per
   pass. Each frame carries the output row (lane), the counts row (one counter
   per digit), each digit's slot range (tree brackets), the values in flight,
   the digit being sorted (bar labels) and the pass ladder: the list after
   every pass, stacked, with each item's path from row to row.
   Frames follow sortFacts.js. */

import { ID, codeLines, blockOf, isIdx, callId, fmt, isSorted, addTag } from '../kits/sortFacts.js';

export const NEEDS = 'No radix sort found — needs while max_num // exp > 0: count each digit (num // exp) % 10 into count = [0] * 10, running totals count[d] += count[d - 1], output[count[digit] - 1] = num with count[digit] -= 1, copy output back into the list, then exp *= 10.';

const SUP = 'ᵃᵇᶜᵈᵉᶠᵍʰⁱʲᵏˡᵐⁿᵒᵖʳˢᵗᵘᵛʷˣʸᶻ';
const PLACES = ['ones', 'tens', 'hundreds', 'thousands', 'ten-thousands', 'hundred-thousands', 'millions'];
export const placeName = (p) => PLACES[p] || `10^${p}s`;
const plural = (k, w) => `${k} ${w}${k === 1 ? '' : w.endsWith('s') ? 'es' : 's'}`;
const lastDigits = (k) => (k === 1 ? 'last digit' : `last ${k} digits`);
const list = (a) => `[${a.map(fmt).join(', ')}]`;
const indent = (t) => t.match(/^\s*/)[0].length;
// Python's (x // e) % 10, for any integer x.
const digitOf = (x, e) => ((Math.floor(x / e) % 10) + 10) % 10;

// The nearest line above k with less indent (its block header).
function headerOf(lines, k) {
  const ind = indent(lines[k - 1]);
  for (let ln = k - 1; ln >= 1; ln--) if (lines[ln - 1].trim() && indent(lines[ln - 1]) < ind) return ln;
  return null;
}

export function scan(code) {
  const lines = codeLines(code);
  const L = (k) => lines[k - 1];
  const find = (re, from = 1) => { for (let k = from; k <= lines.length; k++) if (re.test(L(k))) return k; return null; };
  const WHILE = new RegExp(`^\\s*while\\s+(${ID})\\s*(\\/\\/?)\\s*(${ID})\\s*(>=?)\\s*(\\d+)\\s*:\\s*$`);
  const whileLine = find(WHILE);
  if (!whileLine) return null;
  const [, M, div, W, op, lim] = WHILE.exec(L(whileLine));
  const expLine = find(new RegExp(`^\\s*${W}\\s*(?:\\*=\\s*10|=\\s*${W}\\s*\\*\\s*10)\\s*$`), whileLine + 1);
  if (!expLine) return null;
  for (let c = 1; c <= lines.length; c++) {
    const m = new RegExp(`^\\s*(${ID})\\s*\\[(.+)\\]\\s*\\+=\\s*1\\s*$`).exec(L(c));
    if (!m) continue;
    const C = m[1];
    if (!find(new RegExp(`^\\s*${C}\\s*=\\s*\\[\\s*0\\s*\\]\\s*\\*\\s*\\(?\\s*10\\s*\\)?\\s*$`))) continue;
    const countFor = headerOf(lines, c);
    if (!countFor || !/^\s*(for|while)\b/.test(L(countFor))) continue;
    const countBody = blockOf(lines, countFor);
    const text = countBody.map(L).join('\n');
    const em = new RegExp(`\\/\\/\\s*(${ID})`).exec(text);
    if (!em || !/%\s*10\b/.test(text)) continue;
    const E = em[1];
    const TOT = new RegExp(`^\\s*${C}\\s*\\[\\s*(${ID})\\s*\\]\\s*(?:\\+=\\s*${C}\\s*\\[\\s*\\1\\s*-\\s*1\\s*\\]|=\\s*${C}\\s*\\[\\s*\\1\\s*\\]\\s*\\+\\s*${C}\\s*\\[\\s*\\1\\s*-\\s*1\\s*\\])\\s*$`);
    const totalsLine = find(TOT, c + 1);
    if (!totalsLine) continue;
    const K = TOT.exec(L(totalsLine))[1];
    const totalsFor = headerOf(lines, totalsLine);
    if (!totalsFor) continue;
    // Placement: O[...] = ... with C[...] -= 1 in the same loop, O = [0] * ...
    let place = null;
    for (let p = totalsLine + 1; p <= lines.length && !place; p++) {
      const w = new RegExp(`^\\s*(${ID})\\s*\\[(.+)\\]\\s*=(?!=)\\s*(.+)$`).exec(L(p));
      if (!w || w[1] === C || !find(new RegExp(`^\\s*${w[1]}\\s*=\\s*\\[\\s*0\\s*\\]\\s*\\*`))) continue;
      const placeFor = headerOf(lines, p);
      if (!placeFor || !/^\s*(for|while)\b/.test(L(placeFor))) continue;
      const body = blockOf(lines, placeFor);
      const decLine = body.find((ln) => new RegExp(`^\\s*${C}\\s*\\[.+\\]\\s*-=\\s*1\\s*$`).test(L(ln)));
      if (!decLine) continue;
      const h = L(placeFor);
      const backward = /reversed\s*\(/.test(h) || /,\s*-1\s*,\s*-1\s*\)\s*:/.test(h) || /^\s*while\s+\w+\s*(>=\s*0|>\s*-1)\s*:/.test(h);
      place = { O: w[1], writeLine: p, decLine, placeFor, placeBody: body, backward };
    }
    if (!place) continue;
    const COPY = new RegExp(`^\\s*(${ID})\\s*\\[\\s*(${ID})\\s*\\]\\s*=\\s*${place.O}\\s*\\[\\s*\\2\\s*\\]\\s*$`);
    const copyLine = find(COPY, place.writeLine + 1);
    if (!copyLine) continue;
    const [, A, I] = COPY.exec(L(copyLine));
    const copyFor = headerOf(lines, copyLine);
    const maxLine = find(new RegExp(`^\\s*${M}\\s*=\\s*max\\s*\\(`));
    const set = (h) => new Set([h, ...blockOf(lines, h)]);
    return {
      A, C, E, K, I, M, W, div, op, lim: Number(lim), ...place,
      whileLine, expLine, maxLine,
      countFor, countLine: c, countBody, countLines: set(countFor),
      totalsFor, totalsLine, totalsLines: set(totalsFor),
      placeLines: set(place.placeFor),
      copyFor, copyLine, copyLines: copyFor ? set(copyFor) : new Set([copyLine]),
    };
  }
  return null;
}

export const legend = () => [
  ['hit', 'being read / written'],
  ['range', 'counted this pass'],
  ['taken', 'placed in the output'],
  ['cmp', 'running total added'],
  ['sorted', 'sorted by the digits so far'],
  ['done', 'final position'],
];

// One frame per step (null where the list is not in scope). Besides the
// contract fields: n, pass, passes, phase, event, exp, nCount, nTotal,
// nPlaced, nCopied (this pass), totals { count, total, place, copy } (all
// passes), counts, output, stable, flips, ids (read by the sim).
export function analyse(steps, s) {
  const { A, C, K, I, O, M, W } = s;
  let ids = null, dupTag = null, rows = null, maxVal = 0, minVal = 0, width = 1;
  let pass = 0, phase = 0, fnId = null, finished = false, prev = null, prevOut = null;
  let nCount = 0, nTotal = 0, nPlaced = 0, nCopied = 0, cnt = null, tot = null, pend = null, rowDone = false;
  let written = new Set(), counted = new Set(), placed = new Set(), copied = new Set(), oids = [];
  const sum = { count: 0, total: 0, place: 0, copy: 0 };
  const flips = [];   // [{ pass, a, b }]: a placed after b though a came first

  return steps.map((st, idx) => {
    const loc = (st && st.locals) || {};
    const arr = loc[A];
    if (!Array.isArray(arr)) return null;
    const n = arr.length;
    if (!ids) {
      ids = arr.map((_, k) => k);
      const seen = new Map();
      const nth = arr.map((x) => { const key = JSON.stringify(x); const c = seen.get(key) || 0; seen.set(key, c + 1); return c; });
      const many = new Set([...seen].filter(([, c]) => c > 1).map(([key]) => key));
      dupTag = nth.map((c, k) => (many.has(JSON.stringify(arr[k])) ? SUP[c] || `#${c + 1}` : ''));
      const nums = arr.filter(Number.isInteger);
      maxVal = nums.length ? Math.max(...nums) : 0;
      minVal = nums.length ? Math.min(...nums) : 0;
      width = Math.max(1, ...nums.map((x) => String(Math.abs(x)).length));
      rows = [{ label: 'input', values: [...arr], ids: [...ids] }];
    }
    const tagOf = (id, x) => (id != null && dupTag[id] ? `${fmt(x)}${dupTag[id]}` : fmt(x));
    const lab = (k) => (isIdx(k, n) ? tagOf(ids[k], arr[k]) : '?');
    const idAt = (id) => ids.indexOf(id);

    const counts = Array.isArray(loc[C]) && loc[C].length === 10 ? loc[C] : null;
    const out = Array.isArray(loc[O]) ? loc[O] : null;
    const stack = st.stack || [];
    const call = callId(st);
    const before = steps[idx - 1];
    const ran = before && callId(before) === call ? before.line : null;
    const rets = new Set((st.ret || []).map((r) => r.id));
    if (fnId == null && st.line === s.whileLine) fnId = call;

    // Sub-steps from the loops' lines: 1 count, 2 totals, 3 place, 4 copy back.
    let start = 0;
    const to = s.countLines.has(st.line) ? 1 : s.totalsLines.has(st.line) ? 2 : s.placeLines.has(st.line) ? 3 : s.copyLines.has(st.line) ? 4 : 0;
    if (to === 1 && (phase === 0 || phase === 4)) {
      pass++;
      phase = 1;
      start = 1;
      nCount = nTotal = nPlaced = nCopied = 0;
      cnt = tot = pend = null;
      rowDone = false;
      written = new Set(); counted = new Set(); placed = new Set(); copied = new Set(); oids = arr.map(() => null);
    } else if (to > phase && phase > 0) {
      if (to >= 2 && !cnt && counts) cnt = [...counts];
      if (to >= 3 && !tot && counts) tot = [...counts];
      phase = to;
      start = to;
    }
    if (fnId != null && !finished && (rets.has(fnId) || !stack.some((fr) => fr.id === fnId))) finished = true;
    const p = pass - 1;   // the digit place of this pass (0 = ones)
    const ex = 10 ** Math.max(p, 0);
    const inPass = pass > 0 && !finished && !rowDone;
    const last = Math.floor(maxVal / (ex * 10)) === 0;   // the last pass: no higher digit left

    let event;
    if (finished) event = 'done';
    else if (ran === s.countLine) event = 'count';
    else if (ran === s.totalsLine) event = 'total';
    else if (ran === s.writeLine) event = 'place';
    else if (ran === s.decLine) event = 'dec';
    else if (ran === s.copyLine) event = 'copy';
    else if (st.line === s.whileLine) event = 'check';
    else if (ran === s.expLine) event = 'exp';
    else if (start) event = `phase${start}`;
    else if (st.line === s.countLine) event = 'count-next';
    else if (s.countBody.includes(st.line)) event = 'read';
    else if (st.line === s.totalsLine) event = 'total-next';
    else if (st.line === s.writeLine) event = 'write-next';
    else if (phase === 3 && s.placeBody.includes(st.line) && st.line < s.writeLine) event = 'pread';
    else if (s.maxLine && ran === s.maxLine) event = 'max';
    else event = pass ? 'loop' : 'start';

    let warn = '', cur = null, readAt = null, ties = [], pos = null, ci = null;
    const flights = [];
    // A new item: the count loop reads front to back; placement front or back.
    if (s.countBody[0] === st.line && phase === 1) pend = { i: nCount, x: arr[nCount], id: ids[nCount], fresh: true };
    if (s.placeBody[0] === st.line && phase === 3) {
      const i = s.backward ? n - 1 - nPlaced : nPlaced;
      pend = { i, x: arr[i], id: ids[i], fresh: true };
    }
    if (pend && Number.isInteger(pend.x)) pend.dig = digitOf(pend.x, ex);
    if (pend && (phase === 1 || phase === 3) && ['read', 'count-next', 'count', 'pread', 'write-next', 'place', 'dec'].includes(event)) {
      readAt = pend.i;
      cur = pend.dig;
    }

    if (event === 'count' && pend) {
      nCount++; sum.count++;
      counted.add(pend.i);
      if (pend.x < 0) warn = `${fmt(pend.x)} is negative: (${pend.x} // ${ex}) % 10 = ${pend.dig} in Python (floor division rounds down), not its digit — radix sort as written needs non-negative integers`;
      if (isIdx(pend.i, n) && isIdx(pend.dig, 10)) flights.push({ from: { bar: pend.i }, to: { row: 0, k: pend.dig }, value: lab(pend.i) });
    }
    if (event === 'total') { nTotal++; sum.total++; cur = loc[K]; }
    if (event === 'total-next') cur = loc[K];
    if (event === 'write-next' && pend && counts) pend.pos = s.decLine > s.writeLine ? counts[pend.dig] - 1 : counts[pend.dig];
    let tieWith = null;
    if (event === 'place' && pend) {
      const diff = out && prevOut && prevOut.length === out.length ? out.map((x, k) => (JSON.stringify(x) !== JSON.stringify(prevOut[k]) ? k : -1)).filter((k) => k >= 0) : [];
      pos = diff.length === 1 ? diff[0] : pend.pos;
      nPlaced++; sum.place++;
      placed.add(pend.i);
      if (Number.isInteger(pos) && out && pos >= 0 && pos < out.length) {
        if (written.has(pos)) warn = `${O}[${pos}] was already filled — two items placed in one slot`;
        const lo = tot && cnt ? tot[pend.dig] - cnt[pend.dig] : null;
        if (!warn && lo != null && (pos < lo || pos > tot[pend.dig] - 1)) warn = `${lab(pend.i)} went to slot ${pos}, outside digit ${pend.dig}'s slots ${lo}..${tot[pend.dig] - 1}`;
        // Ties: items with this digit already placed. The nearest one decides the story.
        const mates = [...written].filter((k) => oids[k] != null && digitOf(out[k], ex) === pend.dig && arr[idAt(oids[k])] !== undefined);
        if (mates.length) {
          const near = mates.reduce((b, k) => (b == null || Math.abs(k - pos) < Math.abs(b - pos) ? k : b), null);
          const other = oids[near], oi = idAt(other);
          ties = [pend.id, other];
          const kept = (pend.i < oi) === (pos < near);
          tieWith = { slot: near, id: other, oi, kept, after: pos > near };
          if (!kept) flips.push({ pass, a: pend.id, b: other });
        }
        written.add(pos);
        oids[pos] = pend.id;
        if (isIdx(pend.i, n) && pos < n) flights.push({ from: { bar: pend.i }, to: { lane: pos }, value: lab(pend.i) });
      }
    }
    if (event === 'copy') {
      ci = loc[I];
      nCopied++; sum.copy++;
      if (isIdx(ci, n)) {
        copied.add(ci);
        ids[ci] = oids[ci];
        if (out && ci < out.length) flights.push({ from: { lane: ci }, to: { bar: ci }, value: tagOf(ids[ci], out[ci]) });
      }
      if (nCopied === n && !rowDone) {
        rowDone = true;
        rows = [...rows, { label: `by ${placeName(p)}`, values: [...arr], ids: [...ids] }];
        const mod = 10 ** pass;
        if (arr.every(Number.isInteger) && !isSorted(arr.map((x) => ((x % mod) + mod) % mod))) warn = `after pass ${pass}, ${A} is not sorted by its ${lastDigits(pass)}`;
      }
    }

    // Sub-step checks.
    if (event === 'phase2' && cnt) {
      const t = cnt.reduce((a, b) => a + b, 0);
      if (t !== n) warn = `the counts add up to ${t}, not n = ${n}: some item was not counted (or counted twice)`;
    }
    if (event === 'phase3' && tot) {
      const dip = tot.findIndex((x, j) => j && x < tot[j - 1]);
      if (dip > 0) warn = `the running totals go down at ${C}[${dip}]`;
      else if (tot[9] !== n) warn = `the last running total is ${tot[9]}, not n = ${n}`;
    }
    if (event === 'phase4' && written.size < n) warn = `only ${written.size} of ${n} output slots were filled before the copy back`;

    const passFlips = flips.filter((x) => x.pass === pass);
    const f = {
      n, arr: [...arr], pass, passes: pass, phase, event, exp: ex, nCount, nTotal, nPlaced, nCopied, totals: { ...sum },
      counts: counts ? [...counts] : null, output: out ? [...out] : null, ids: [...ids], flips: [...flips],
      stable: flips.length === 0, tone: '', warn,
    };
    const P = placeName(p);
    const sortedBy = Math.max(0, rowDone ? pass : pass - 1);
    const byTxt = sortedBy ? PLACES.slice(0, sortedBy).map((x, k) => placeName(k)).join(', ') : '—';
    const digitTxt = (x) => `(${fmt(x)} // ${ex}) % 10 = ${digitOf(x, ex)}`;
    const before1 = pass === 1 ? 'in the input' : `after pass ${pass - 1}`;

    // Caption (plain text; the renderer escapes it).
    if (event === 'done') {
      const ok = isSorted(arr);
      const k = maxVal - minVal + 1;
      const tail = dupTag.some(Boolean) ? (() => {
        const groups = new Map();
        arr.forEach((x, a) => { if (dupTag[ids[a]]) { const g = groups.get(JSON.stringify(x)) || []; g.push(tagOf(ids[a], x)); groups.set(JSON.stringify(x), g); } });
        return ` (${[...groups.values()].map((g) => g.join(', ')).join('; ')} in input order)`;
      })() : '';
      const stab = flips.length
        ? ` Not stable ✗: in pass ${flips[0].pass} ${tagOf(flips[0].a, rows[0].values[flips[0].a])} landed after ${tagOf(flips[0].b, rows[0].values[flips[0].b])} though it came first — a pass that reverses ties undoes the earlier passes.`
        : ` Every pass was stable ✓${tail}: that is what lets each pass keep the work of the ones before.`;
      f.caption = ok
        ? `sorted ✓ — 0 comparisons: ${plural(pass, 'pass')} (one per digit of ${M} = ${maxVal}), ${sum.count} counts + ${sum.total} running totals + ${sum.place} placements + ${sum.copy} copies: O(d·(n + b)) with d = ${pass} digits, n = ${n}, b = 10 buckets. Counting sort on this list would need ${k} counters (${minVal}..${maxVal}); radix sort reuses 10, once per digit. The cost grows with the digits: a 64-bit number can have up to 20.${stab}`
        : `returned, but ${A} is not sorted ✗${flips.length ? stab : ''}`;
      f.tone = ok && !flips.length ? 'good' : 'warn';
    } else if (event === 'start' && !(s.maxLine && st.line > s.maxLine + 1)) {
      f.caption = `${A} has ${plural(n, 'number')}. Radix sort orders them one digit at a time — ones, then tens, then hundreds — and never compares two numbers`;
    } else if (event === 'max') {
      f.caption = `${M} = ${fmt(loc[M])} has ${plural(width, 'digit')}, so ${plural(width, 'pass')}: ${PLACES.slice(0, width).map((x, k) => placeName(k)).join(', ')}`;
    } else if (event === 'check') {
      const mv = loc[M], wv = loc[W];
      const pre = ran === s.expLine ? `${W} = ${fmt(wv)}. ` : '';
      if (Number.isInteger(mv) && Number.isFinite(wv)) {
        const q = s.div === '//' ? Math.floor(mv / wv) : mv / wv;
        const go = s.op === '>' ? q > s.lim : q >= s.lim;
        const qs = s.div === '//' ? `${mv} // ${wv} = ${q}` : `${mv} / ${wv} = ${+q.toFixed(3)}`;
        const np = Math.round(Math.log10(wv));
        f.caption = pre + (go
          ? `${qs} ${s.op} ${s.lim}: ${mv} still has a ${placeName(np)} digit → pass ${pass + 1}, by the ${placeName(np)} digit`
          : `${qs}: ${mv} has no ${placeName(np)} digit, so stop — ${plural(pass, 'pass')}, one per digit of ${M}`);
      } else f.caption = `check whether ${M} has another digit`;
    } else if (event === 'phase1') {
      f.caption = pass === 1
        ? `pass 1: sort by the ones digit (exp = 1). The digit at place exp is (num // exp) % 10 — for 802 that is 2, then 0, then 8. Each pass is a counting sort with 10 counters, one per digit 0–9`
        : `pass ${pass}: sort by the ${P} digit (exp = ${ex}). ${A} is already sorted by its ${lastDigits(pass - 1)}; a stable sort by the ${P} digit keeps that order among equal ${P} digits, so afterwards ${A} is sorted by its ${lastDigits(pass)}`;
    } else if (event === 'read' && pend) {
      f.caption = `${lab(pend.i)} (${A}[${pend.i}]): its ${P} digit is ${digitTxt(pend.x)}`;
    } else if (event === 'count-next' && pend) {
      f.caption = `${lab(pend.i)}: ${P} digit ${pend.dig} → ${C}[${pend.dig}] += 1${pass === 1 && pend.fresh && s.countBody.length === 1 ? ` (${digitTxt(pend.x)})` : ''}`;
    } else if (event === 'count' && pend) {
      f.caption = warn || `${C}[${pend.dig}] (${P} digit ${pend.dig}) is now ${counts[pend.dig]} — ${nCount}/${n} counted`;
      if (warn) f.tone = 'warn';
    } else if (event === 'phase2') {
      const zero = cnt ? cnt.map((c, j) => (c ? null : j)).filter((j) => j != null) : [];
      f.caption = `running totals: the counts ${list(cnt || [])} add up to ${n}${zero.length ? ` (no ${P} digit ${zero.join(', ')}: zero)` : ''}. ${C}[d] becomes how many items have a ${P} digit ≤ d`;
    } else if (event === 'total-next') {
      const j = loc[K];
      f.caption = `${C}[${j}] += ${C}[${j - 1}]: add the ${plural(counts[j - 1], 'item')} with digit ≤ ${j - 1} to the ${counts[j]} with digit ${j}`;
    } else if (event === 'total') {
      const j = loc[K], now = counts[j], add = counts[j - 1];
      f.caption = cnt && cnt[j]
        ? `${C}[${j}] = ${cnt[j]} + ${add} = ${now}: ${plural(now, 'item')} have a ${P} digit ≤ ${j} — digit ${j} ends just before slot ${now}`
        : `${C}[${j}] = 0 + ${add} = ${now}: no ${P} digit ${j}, so the total does not grow`;
    } else if (event === 'phase3') {
      f.caption = `place: the totals ${list(tot || [])} mark where each digit's slots end (brackets). Walk ${A} from the ${s.backward ? 'back, so items with the same digit keep their current order' : 'front — items with the same digit will come out reversed'}`;
    } else if (event === 'pread' && pend) {
      f.caption = counts
        ? `${lab(pend.i)} (${A}[${pend.i}]): ${P} digit ${digitTxt(pend.x).split(' = ').pop()} → ${C}[${pend.dig}] = ${counts[pend.dig]}, so slot ${counts[pend.dig]} − 1 = ${counts[pend.dig] - 1}`
        : `${lab(pend.i)} (${A}[${pend.i}])`;
    } else if (event === 'write-next' && pend) {
      f.caption = `place ${lab(pend.i)} in ${O}[${pend.pos}]`;
    } else if (event === 'place' && pend) {
      if (warn) f.caption = warn;
      else if (tieWith) {
        const o = tagOf(tieWith.id, arr[tieWith.oi]);
        f.caption = tieWith.kept
          ? `${lab(pend.i)} → ${O}[${pos}], just ${tieWith.after ? 'after' : 'before'} ${o}: both have ${P} digit ${pend.dig}. ${lab(pend.i)} was ${tieWith.after ? 'after' : 'before'} ${o} ${before1}, and it stays that way (stable)${pass > 1 && (pend.id < tieWith.id) !== (pend.i < tieWith.oi) ? ` — in the input it was ${pend.id < tieWith.id ? 'before' : 'after'}; an earlier pass fixed that, and this one keeps it` : ''}`
          : `${lab(pend.i)} → ${O}[${pos}], ${tieWith.after ? 'after' : 'before'} ${o}: both have ${P} digit ${pend.dig}, but ${lab(pend.i)} was ${tieWith.after ? 'before' : 'after'} it ${before1} — this pass reverses ties ✗`;
        if (!tieWith.kept) f.tone = 'warn';
      } else f.caption = `${lab(pend.i)} → ${O}[${pos}] — ${nPlaced}/${n} placed`;
      if (warn) f.tone = 'warn';
    } else if (event === 'dec' && pend) {
      const j = pend.dig, lo = tot && cnt ? tot[j] - cnt[j] : null, c = counts[j];
      f.caption = `${C}[${j}] = ${c}: ${lo != null && c <= lo ? `all items with ${P} digit ${j} are placed` : `the next one with ${P} digit ${j} goes to slot ${c - 1}`}`;
    } else if (event === 'phase4') {
      f.caption = `copy back: ${O} = ${list(out || [])} is sorted by the ${lastDigits(pass)}${last ? ' — every digit, so fully sorted' : ''}`;
    } else if (event === 'copy') {
      f.caption = rowDone
        ? (warn || `${A} = ${list(arr)}: sorted by its ${lastDigits(pass)} (ladder row "by ${P}")`)
        : `${A}[${ci}] = ${O}[${ci}] = ${lab(ci)} (${nCopied}/${n})`;
      if (warn) f.tone = 'warn';
      else if (rowDone && last) f.tone = 'good';
    } else if (event === 'exp') {
      f.caption = `${W} = ${fmt(loc[W])}: the next digit to the left, the ${placeName(Math.round(Math.log10(loc[W])))} place`;
    } else if (rowDone) {
      f.caption = `pass ${pass} done: ${A} is sorted by its ${lastDigits(pass)}${last ? ' — all of them' : ''}`;
    } else if (pass === 0 && st.line > (s.maxLine || 0)) {
      f.caption = `${C} = [0] * 10 will hold one counter per digit 0–9, cleared at the start of every pass`;
    } else {
      f.caption = phase === 1 ? `next item to count (${nCount}/${n})` : phase === 2 ? 'next running total'
        : phase === 3 ? `next item to place (${nPlaced}/${n})` : phase === 4 && !rowDone ? `next slot to copy back (${nCopied}/${n})` : `${A}[0..${n - 1}]`;
    }

    // The pane's view of this step (sortFacts.js contract).
    f.name = A;
    f.markers = [];
    if (isIdx(readAt, n)) f.markers.push({ name: phase === 3 ? 'placing' : 'reading', idx: readAt, role: 'fast' });
    if (event === 'copy' && isIdx(ci, n) && !rowDone) f.markers.push({ name: I, idx: ci, role: 'fast' });
    f.tags = {};
    for (let a = 0; a < n; a++) {
      let t = null;
      if (finished) t = isSorted(arr) ? 'done' : null;
      else if (!inPass) t = pass ? (last ? 'done' : 'sorted') : null;
      else if (a === readAt || (event === 'copy' && a === ci)) t = 'hit';
      else if (phase === 4) t = copied.has(a) ? (last ? 'done' : 'sorted') : 'taken';
      else if (phase === 3) t = placed.has(a) ? 'taken' : 'range';
      else if (phase === 2 || counted.has(a)) t = 'range';
      if (t) addTag(f.tags, a, t);
    }
    f.labels = {};
    arr.forEach((x, a) => { if (dupTag[ids[a]]) f.labels[a] = tagOf(ids[a], x); });
    f.digit = inPass ? p : null;

    f.lane = out && out.length === n && pass && phase >= 3 && !finished ? {
      label: O,
      values: out.map((x, a) => (written.has(a) ? x : null)),
      offset: 0,
      tags: Object.fromEntries([...written].map((a) => [a, [(event === 'place' && a === pos) || (event === 'copy' && a === ci && !rowDone) ? 'hit' : 'sorted']])),
      labels: Object.fromEntries([...written].filter((a) => oids[a] != null && dupTag[oids[a]]).map((a) => [a, tagOf(oids[a], out[a])])),
    } : null;

    f.rows = counts && pass && !finished ? [{
      label: `${C}[digit]`,
      values: [...counts],
      heads: counts.map((_, j) => String(j)),
      tags: Object.fromEntries(counts.map((c, j) => {
        const t = [];
        if (inPass && j === cur && (phase !== 2 || event === 'total' || event === 'total-next')) t.push('hit');
        else if (inPass && (event === 'total' || event === 'total-next') && j === loc[K] - 1) t.push('cmp');
        else if (c === 0 && inPass && phase < 3) t.push('hole');
        return [j, t];
      }).filter(([, t]) => t.length)),
    }] : [];

    // Each digit's slots in the output (from the placing step on).
    f.tree = [];
    if (tot && cnt && phase >= 3 && pass && !finished && !rowDone) {
      cnt.forEach((c, j) => {
        if (!c) return;
        const hi = tot[j] - 1, lo = tot[j] - c;
        if (lo < 0 || hi >= n) return;
        const node = {
          lo, hi, depth: 0,
          state: phase === 4 || (counts && counts[j] <= lo) ? 'done' : j === cur ? 'active' : 'open',
          label: c === 1 ? `d=${j}: ${lo}` : `d=${j} ×${c}: ${lo}–${hi}`,
          title: `${plural(c, 'item')} with ${P} digit ${j} → output slots ${lo}..${hi}`,
        };
        const next = counts && phase === 3 ? counts[j] - 1 : null;
        if (Number.isInteger(next) && next >= lo && next <= hi) node.pivot = next;
        f.tree.push(node);
      });
    }

    f.ladder = {
      rows,
      width,
      place: inPass ? p : null,
      active: pend && inPass && readAt != null ? [pend.id] : event === 'copy' && isIdx(ci, n) && !rowDone ? [ids[ci]] : [],
      ties,
      sup: Object.fromEntries(dupTag.map((t, id) => [id, t]).filter(([, t]) => t)),
    };
    f.flights = flights;
    const step = ['', `count ${nCount}/${n}`, `totals ${nTotal}/9`, `place ${nPlaced}/${n}`, `copy back ${nCopied}/${n}`][inPass ? phase : 0];
    f.badges = [
      { text: finished ? 'sorted' : pass ? `pass ${pass}/${width}: ${P} (exp = ${ex})` : 'not started', tone: finished ? 'good' : undefined },
      ...(step ? [{ text: step }] : []),
      { text: `n ${n}` },
      { text: `digits d ${width}`, title: `${M} = ${maxVal} has ${plural(width, 'digit')}: one pass each` },
      { text: 'buckets 10', title: 'One counter per digit 0–9, reused every pass' },
      { text: 'comparisons 0', tone: 'good', title: 'No number is ever compared with another (max() only finds how many digits there are)' },
      { text: `sorted by: ${byTxt}` },
    ];
    f.moves = [];
    f.writes = [];
    f.flashes = event === 'done' && !(prev && prev.event === 'done') && isSorted(arr) ? Array.from({ length: n }, (_, k) => ({ idx: k, cls: 'tp-found' })) : [];
    if (pend && ['count', 'place'].includes(event)) pend.fresh = false;
    prevOut = out ? [...out] : null;
    prev = f;
    return f;
  });
}
