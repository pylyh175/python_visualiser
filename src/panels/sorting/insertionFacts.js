/* ═══════════════ Insertion sort facts (pure — no DOM, no state) ═══════════════
   2026-12-02 insertion sort design. Reads the running code once (scan) and
   the tracer's per-step snapshots (analyse): the key lifted out of arr[i],
   the hole it leaves, each comparison of arr[j] with the key, each shift of a
   bigger value one slot right (the hole moves left), the early stop or the
   front, and the key dropped into the hole. The prefix is "sorted so far",
   not final, until the function returns. Frames follow sortFacts.js. */

import {
  ID, FLIP, codeLines, lineSet, isIdx, callId, fmt, cmpVals, isSorted,
  inversions, changedIdx, addTag, flashAll,
} from '../kits/sortFacts.js';

export const NEEDS = 'No insertion sort found — needs key = arr[i] and a loop comparing arr[j] with key.';

const esc = (s) => s.replace(/\W/g, '');

// Source scan: `key = arr[i]` (array, key, outer index), the comparison of
// arr[j] with key (scanner, direction), `j = i - 1`, the shift line
// `arr[j + 1] = arr[j]`, the placement `arr[j + 1] = key`, the returns.
export function scan(code) {
  const lines = codeLines(code);
  const LIFT = new RegExp(`^\\s*(${ID})\\s*=\\s*(${ID})\\s*\\[\\s*(${ID})\\s*\\]\\s*$`);
  for (let k = 0; k < lines.length; k++) {
    const m = LIFT.exec(lines[k]);
    if (!m) continue;
    const [, key, arr, i] = m;
    const A = esc(arr), K = esc(key);
    const CMP = new RegExp(`${A}\\s*\\[\\s*(${ID})\\s*\\]\\s*(<=|>=|<|>)\\s*${K}\\b`);
    const CMP_REV = new RegExp(`\\b${K}\\s*(<=|>=|<|>)\\s*${A}\\s*\\[\\s*(${ID})\\s*\\]`);
    let cmpLine = null, j = null, op = null;
    lines.forEach((t, n) => {
      if (cmpLine) return;
      let c = CMP.exec(t);
      if (c && c[1] !== i) { cmpLine = n + 1; j = c[1]; op = c[2]; return; }
      c = CMP_REV.exec(t);
      if (c && c[2] !== i) { cmpLine = n + 1; j = c[2]; op = FLIP[c[1]]; }
    });
    if (!cmpLine) continue;
    const J = esc(j);
    const at = (re) => { const s = lineSet(lines, re); return s.size ? Math.min(...s) : null; };
    const jInitLine = at(new RegExp(`^\\s*${J}\\s*=\\s*${esc(i)}\\s*-\\s*1\\s*$`));
    const shiftLine = at(new RegExp(`^\\s*${A}\\s*\\[\\s*${J}\\s*\\+\\s*1\\s*\\]\\s*=\\s*${A}\\s*\\[\\s*${J}\\s*\\]\\s*$`));
    const placeLine = at(new RegExp(`^\\s*${A}\\s*\\[\\s*${J}\\s*\\+\\s*1\\s*\\]\\s*=\\s*${K}\\s*$`));
    // A quick sort pivot compared in its scan looks like a key: insertion also
    // needs j = i - 1, the shift or the placement.
    if (jInitLine == null && shiftLine == null && placeLine == null) continue;
    return {
      arr, key, i, j, op, cmpLine,
      liftLine: k + 1,
      jInitLine, shiftLine, placeLine,
      returnLines: lineSet(lines, /^\s*return\b/),
      // Ascending when a value shifts on arr[j] > key.
      asc: op === '>' || op === '>=',
    };
  }
  return null;
}

export const legend = (s) => [
  ['key', 'key (lifted out)'],
  ['hole', 'hole (free slot)'],
  ['hit', `compared: ${s && !s.asc ? 'smaller' : 'bigger'} than key → shifts`],
  ['cmp', 'compared: stop here'],
  ['sorted', 'sorted so far (not final)'],
  ['done', 'sorted (final)'],
];

export function detect(locals, s) {
  if (!s || !locals) return null;
  const arr = locals[s.arr];
  if (!Array.isArray(arr) || !isIdx(locals[s.i], arr.length)) return null;
  return { arr, i: locals[s.i] };
}

// One frame per step (null where the step has no array + i in scope). Besides
// the contract fields: n, i, j, key, lifted, hole, comparisons, shifts,
// inversions, sortedTo, cmp, shift, placed (read by the sim).
export function analyse(steps, s) {
  let prev = null, comparisons = 0, shifts = 0, passShifts = 0, inv = null;
  let lifted = false, hole = null, jFresh = false;
  return steps.map((st, idx) => {
    const loc = (st && st.locals) || {};
    const det = detect(loc, s);
    if (!det) return null;
    const { arr, i } = det, n = arr.length, A = s.arr;
    const call = callId(st);
    if (prev && prev.call !== call) { comparisons = 0; shifts = 0; inv = null; lifted = false; prev = null; }
    if (inv == null) inv = inversions(arr, s.asc);
    // The line that ran to produce this snapshot (same call only).
    const before = steps[idx - 1];
    const ran = before && callId(before) === call ? before.line : null;
    const key = loc[s.key];
    const jv = loc[s.j];
    const f = {
      n, arr, call, i, key, comparisons: 0, shifts: 0, inversions: inv,
      event: null, cmp: null, shift: null, placed: null, tone: '', warn: '',
    };

    if (ran === s.liftLine) { lifted = true; hole = i; jFresh = false; passShifts = 0; f.event = 'lift'; }
    if (ran === s.jInitLine) jFresh = true;
    const ch = prev ? changedIdx(prev.arr, arr) : [];
    // Placement: the place line ran (a key already in place changes nothing).
    // Checked first: a key equal to its left neighbour would look like a shift.
    if (lifted && (ran === s.placeLine || (s.placeLine == null && ch.length === 1 && arr[ch[0]] === key))) {
      f.event = 'place'; f.placed = hole; lifted = false;
    } else if (lifted && ch.length === 1 && ch[0] > 0 && JSON.stringify(arr[ch[0]]) === JSON.stringify(arr[ch[0] - 1])) {
      // Shift: one slot took its left neighbour's value; the hole moves left.
      f.event = 'shift'; f.shift = { from: ch[0] - 1, to: ch[0] };
      hole = ch[0] - 1; shifts++; passShifts++;
    }
    if (st.line === s.cmpLine && lifted && Number.isInteger(jv)) {
      if (jv >= 0 && jv < n) {
        comparisons++;
        f.event = 'compare';
        f.cmp = { j: jv, x: arr[jv], result: cmpVals(arr[jv], key, s.op), k: comparisons };
      } else if (jv < 0) f.event = 'front';
    }
    if (st.line === s.liftLine && !f.event) f.event = 'pass';
    if (st.line === s.placeLine && lifted && !f.event) f.event = 'placing';
    if (st.line === s.shiftLine && lifted && !f.event && isIdx(jv, n)) f.event = 'shifting';
    if (s.returnLines.has(st.line) && !f.event) f.event = 'done';
    Object.assign(f, { comparisons, shifts, lifted, hole: lifted ? hole : null });
    f.j = lifted && jFresh && isIdx(jv, n) ? jv : null;

    // Sorted so far: arr[0..i] (the hole left out while the key is lifted),
    // or arr[0..i-1] before this pass lifts its key; shaded only when true.
    const upTo = lifted || f.event === 'place' ? i + 1 : i;
    const vals = [];
    for (let k = 0; k < upTo; k++) if (!(lifted && k === hole)) vals.push(arr[k]);
    if (f.event === 'done') f.sortedTo = isSorted(arr, 0, n, s.asc) ? n : null;
    else {
      f.sortedTo = isSorted(vals, 0, vals.length, s.asc) ? upTo : null;
      if (f.sortedTo == null) f.warn = `${A}[0..${upTo - 1}] should be in order after ${i} passes, but is not — check the loop`;
    }

    // Caption (plain text; the renderer escapes it).
    const K = fmt(key), BIG = s.asc ? 'bigger' : 'smaller';
    const sortedSoFar = (to) => (to === n - 1 ? `the whole of ${A} is sorted`
      : `${A}[0..${to}] is sorted so far (not final: a later key can still land inside it)`);
    if (f.event === 'shift') {
      const { from, to } = f.shift;
      f.caption = `shifted ${fmt(arr[to])} from ${A}[${from}] to ${A}[${to}] — the hole moves left to ${A}[${from}]`;
    } else if (f.event === 'compare') {
      const c = f.cmp;
      const q = `comparison #${c.k}: ${A}[${c.j}]=${fmt(c.x)} ${s.op} key ${K}`;
      f.caption = c.result == null ? `${q}?`
        : c.result ? `${q} → yes, ${fmt(c.x)} is ${BIG}: shift it right`
          : `${q} → no, stop: the prefix is sorted, so nothing further left is ${BIG}`;
      f.tone = c.result ? 'warn' : '';
    } else if (f.event === 'front') {
      f.caption = `reached the front (${s.j} = ${jv}) → ${K} is the ${s.asc ? 'smallest' : 'largest'} so far; it goes to ${A}[0]`;
      f.tone = 'warn';
    } else if (f.event === 'lift') {
      f.caption = `key ${K} lifted out of ${A}[${i}] — that slot is now a hole; find where ${K} belongs in ${A}[0..${i - 1}]`;
    } else if (f.event === 'shifting') {
      f.caption = `${fmt(arr[jv])} moves one slot right, from ${A}[${jv}] into the hole at ${A}[${jv + 1}]`;
      f.tone = 'warn';
    } else if (f.event === 'placing') {
      f.caption = hole === i
        ? `place key ${K} back into ${A}[${hole}] — no shifts: it was already in place`
        : `place key ${K} into the hole at ${A}[${hole}]`;
    } else if (f.event === 'place') {
      f.caption = `${K} placed at ${A}[${f.placed}]${passShifts ? ` after ${passShifts} shift${passShifts === 1 ? '' : 's'}` : ' (no shifts)'} — ${sortedSoFar(i)}`;
      f.tone = 'good';
    } else if (f.event === 'pass') {
      f.caption = `pass ${i} of ${n - 1}: lift key = ${A}[${i}] = ${fmt(arr[i])}; ${i > 1 ? sortedSoFar(i - 1) : `${A}[0] alone is sorted`}`;
    } else if (f.event === 'done') {
      f.caption = f.sortedTo === n
        ? `sorted ✓ — ${comparisons} comparisons (best n−1 = ${n - 1}, worst n(n−1)/2 = ${(n * (n - 1)) / 2}), ${shifts} shifts${shifts === inv ? ` = ${inv} inversions in the input` : ` (the input had ${inv} inversions)`}`
        : `returned, but ${A} is not sorted ✗`;
      f.tone = f.sortedTo === n ? 'good' : 'warn';
    } else if (lifted && f.j != null) {
      f.caption = `${s.j} = ${f.j}: next compare ${A}[${f.j}]=${fmt(arr[f.j])} with key ${K}`;
    } else if (lifted) {
      f.caption = `key ${K} is out; the hole is at ${A}[${hole}]`;
    } else {
      f.caption = `pass ${i} of ${n - 1}`;
    }

    // The pane's view of this step (sortFacts.js contract).
    f.name = A;
    f.markers = [{ name: s.i, idx: i, role: 'left' }, ...(f.j != null ? [{ name: s.j, idx: f.j, role: 'fast' }] : [])];
    f.tags = {};
    if (f.sortedTo != null) {
      for (let k = 0; k < f.sortedTo; k++) if (!(lifted && k === hole)) addTag(f.tags, k, f.event === 'done' ? 'done' : 'sorted');
    }
    if (lifted) addTag(f.tags, hole, 'hole');
    if (f.cmp) addTag(f.tags, f.cmp.j, f.cmp.result ? 'hit' : 'cmp');
    f.float = lifted ? { idx: hole, value: key } : null;
    f.badges = [
      { text: `pass ${i} / ${n - 1}` },
      ...(lifted ? [{ text: `key = ${K}` }] : []),
      { text: `comparisons ${comparisons} (best ${n - 1} · worst ${(n * (n - 1)) / 2})`, title: 'Already sorted input needs n−1 comparisons; reversed input needs n(n−1)/2' },
      { text: `shifts ${shifts} of ${inv}`, title: 'Each shift fixes exactly one inversion (a pair out of order), so the total is the inversion count of the input' },
    ];
    f.moves = f.shift ? [{ from: f.shift.from, to: f.shift.to }] : [];
    f.writes = f.event === 'place' ? [f.placed] : [];
    f.flashes = f.event === 'done' && !(prev && prev.event === 'done') && f.sortedTo === n ? flashAll(n) : [];
    prev = f;
    return f;
  });
}
