/* ═══════════════ Boyer-Moore facts (pure — no DOM, no state) ═══════════════
   2026-12-10 Boyer-Moore design. scan() finds the search: a function with a while loop
   that compares pattern[k] == text[shift + k] and adds to shift after it. Names come
   from there, so any will do: the tables are the names the search reads as R[k][…],
   G[k + 1] and m - MP[1], and their builders the functions it assigns them from.

   analyse() reads the trace. Every call of the search is a run. Inside it:
   - each builder call (bad character, good suffix, matched prefix) is cut into the
     iterations of its last `for` loop, one frame each (Q1, Q7-Q9); a call it makes (the
     Z-algorithm) is one summary frame (Q10);
   - the search is cut into alignments, one per shift: its compares, right to left, the
     shift decision with both rules, and the shift (Q2, Q3).
   Values come from the code's tables; the pane works them out too, to check them
   (rules, Q15) and to stand in when it cannot find them (Q17). */

import { ID, codeLines, defsOf, blockOf } from '../kits/sortFacts.js';
import { h, bare, plural } from '../kits/traceKit.js';
import { valueIn, findCalls, placeAt, runCells, bannerAt } from '../recursion/callFacts.js';
import { escapeHtml } from '../../utils.js';

export const NEEDS = 'No Boyer-Moore search found — needs a function with a while loop that compares pattern[k] == text[shift + k] as k goes down, and shift += … after it.';
const MAX = 100;   // the tracer keeps the first 100 values of a list

/* ---------- the code ---------- */

// A table builder: the function, the table it returns, and its last for loop.
function builderOf(lines, defs, body, name) {
  if (!name) return null;
  const re = new RegExp(`^\\s*${name}\\s*(?:,\\s*${ID}\\s*)?=\\s*(${ID})\\s*\\(`);
  const fn = body.map(([, t]) => re.exec(t)).find(Boolean)?.[1];
  const d = fn && defs.find((x) => x.fn === fn);
  if (!d) return null;
  const T = d.body.map((n) => /^\s*return\s+([A-Za-z_]\w*)/.exec(lines[n - 1])).find(Boolean)?.[1];
  const loops = d.body.flatMap((n) => {
    const m = new RegExp(`^\\s*for\\s+(${ID})\\s+in\\s+range\\s*\\(`).exec(lines[n - 1]);
    return m ? [[n, m[1]]] : [];
  });
  if (!T || !loops.length) return null;
  const [forLine, V] = loops[loops.length - 1];
  const loopBody = blockOf(lines, forLine);
  const src = new RegExp(`(${ID})\\s*\\[\\s*${V}\\s*\\]`, 'g');
  const names = loopBody.flatMap((n) => [...lines[n - 1].matchAll(src)].map((m) => m[1])).filter((x) => x !== T);
  return { fn, T, V, loopBody: new Set(loopBody), src: names[0] || null };
}

export function scan(code) {
  const lines = codeLines(code), defs = defsOf(lines);
  const pair = new RegExp(`(${ID})\\s*\\[\\s*(${ID})\\s*\\]\\s*==\\s*(${ID})\\s*\\[\\s*(${ID})\\s*\\+\\s*\\2\\s*\\]`);
  const swap = new RegExp(`(${ID})\\s*\\[\\s*(${ID})\\s*\\+\\s*(${ID})\\s*\\]\\s*==\\s*(${ID})\\s*\\[\\s*\\3\\s*\\]`);
  for (const d of defs) {
    const body = d.body.map((n) => [n, lines[n - 1]]);
    let names = null;
    const cmpLines = new Set();
    for (const [n, t] of body) {
      if (!/^\s*while\b/.test(t)) continue;
      const a = pair.exec(t), b = swap.exec(t);
      const got = a ? { P: a[1], K: a[2], T: a[3], S: a[4] } : b ? { T: b[1], S: b[2], K: b[3], P: b[4] } : null;
      if (got && (!names || (got.P === names.P && got.K === names.K))) { names = names || got; cmpLines.add(n); }
    }
    if (!names) continue;
    const { P, T, S, K } = names;
    const shiftRe = new RegExp(`^\\s*${S}\\s*(?:\\+=|=\\s*${S}\\s*\\+)`);
    const shiftLines = new Set(body.filter(([, t]) => shiftRe.test(t)).map(([n]) => n));
    if (!shiftLines.size) continue;
    const all = body.map(([, t]) => t).join('\n');
    const find = (re) => re.exec(all)?.[1] || null;
    const R = find(new RegExp(`(${ID})\\s*\\[\\s*${K}\\s*\\]\\s*\\[`));
    const MP = find(new RegExp(`-\\s*(${ID})\\s*\\[\\s*1\\s*\\]`));
    let G = null, gsLine = null;
    for (const [n, t] of body) {
      for (const m of t.matchAll(new RegExp(`(${ID})\\s*\\[\\s*${K}\\s*\\+\\s*1\\s*\\]`, 'g'))) if (!G && m[1] !== MP) { G = m[1]; gsLine = n; }
    }
    return {
      fn: d.fn, P, T, S, K, cmpLines, shiftLines, gsLine, R, G, MP,
      COLS: R && find(new RegExp(`^\\s*${R}\\s*,\\s*(${ID})\\s*=`, 'm')),
      OCC: find(new RegExp(`(${ID})\\s*\\.\\s*append\\s*\\(\\s*${S}\\s*\\)`)),
      builders: { R: builderOf(lines, defs, body, R), G: builderOf(lines, defs, body, G), MP: builderOf(lines, defs, body, MP) },
    };
  }
  return null;
}

/* ---------- what the tables should be ---------- */

function zOf(str) {
  const z = str.length ? [null] : [];
  for (let k = 1; k < str.length; k++) {
    let j = 0;
    while (k + j < str.length && str[j] === str[k + j]) j++;
    z.push(j);
  }
  return z;
}

// The tables as the default code builds them, the matches and the naive compares.
export function truthOf(pat, txt) {
  const m = pat.length, n = txt.length;
  const cols = [...new Set(pat)].sort();
  const R = [...pat].map((_, k) => cols.map((c) => (k ? pat.lastIndexOf(c, k - 1) : -1)));
  const zsuf = zOf([...pat].reverse().join('')).reverse();
  const gs = [null, ...Array(m).fill(0)];
  for (let p = 0; p < m - 1; p++) gs[m - zsuf[p]] = p + 1;
  const z = zOf(pat), mp = [m, ...Array(m).fill(0)];
  for (let i = m - 1; i > 0; i--) mp[i] = i + z[i] === m ? z[i] : mp[i + 1];
  const occ = [];
  let naive = 0;
  for (let s = 0; m && s <= n - m; s++) {
    let j = 0;
    while (j < m && pat[j] === txt[s + j]) j++;
    naive += j < m ? j + 1 : m;
    if (j === m) occ.push(s);
  }
  return { cols, R, zsuf, gs, z, mp, occ, naive };
}

/* ---------- the trace ---------- */

const KINDS = ['R', 'G', 'MP'];
const untuple = (v) => (Array.isArray(v) && v[0] === '(tuple)' ? v.slice(1) : [v]);
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// The builder calls of a run (its own steps, the steps of the calls they make, their
// loop iterations) and its alignments.
function build(run, steps, s) {
  const c = run.calls[0], { pat, txt, m } = run;
  const end = Math.min(run.end, steps.length - 1);
  run.truth = truthOf(pat, txt);
  run.own = [];
  run.builds = [];
  const rets = new Map();
  for (let i = run.first; i <= end; i++) {
    const st = steps[i], stack = st.stack || [];
    for (const r of st.ret || []) rets.set(r.id, r.value);
    const at = stack.findIndex((f) => f.id === c.id);
    if (at < 0) continue;
    if (at === stack.length - 1) { run.own.push(i); continue; }
    const child = stack[at + 1], kind = KINDS.find((k) => s.builders[k] && s.builders[k].fn === child.fn);
    if (!kind) continue;
    let b = run.builds.find((x) => x.id === child.id);
    if (!b) { b = { kind, id: child.id, first: i, last: i, own: [], nest: [] }; run.builds.push(b); }
    b.last = i;
    (at + 1 === stack.length - 1 ? b.own : b.nest).push(i);
  }
  for (const b of run.builds) {
    const def = s.builders[b.kind], tab = (i) => (steps[i].locals || {})[def.T];
    b.ret = untuple(rets.get(b.id));
    b.iters = [];
    let cur = null;
    for (const i of b.own) {
      const st = steps[i], v = (st.locals || {})[def.V];
      if (!def.loopBody.has(st.line) || !Number.isInteger(v)) continue;
      if (!cur || cur.v !== v) { cur = { v, first: i, last: i }; b.iters.push(cur); }
      cur.last = i;
    }
    for (const it of b.iters) {
      const next = b.own.find((i) => i > it.last);
      it.before = tab(it.first);
      it.after = next === undefined ? b.ret[0] : tab(next);
      it.src = def.src ? (steps[it.first].locals || {})[def.src] : null;
    }
    b.src = b.iters.length ? b.iters[0].src : null;
  }
  // The tables the search reads: the builders' results, else the pane's own (Q17).
  const got = Object.fromEntries(KINDS.map((k) => [k, run.builds.find((b) => b.kind === k)]));
  const tables = (R, cols, G, MP) => Array.isArray(R) && Array.isArray(cols) && Array.isArray(G) && Array.isArray(MP) && { R, cols, G, MP };
  run.code = tables(got.R?.ret[0], got.R?.ret[1], got.G?.ret[0], got.MP?.ret[0]);
  if (!run.code) {
    const first = run.own.find((i) => s.cmpLines.has(steps[i].line));
    const L = first === undefined ? {} : steps[first].locals || {};
    run.code = tables(L[s.R], L[s.COLS], L[s.G], L[s.MP]);
  }
  const t = run.truth;
  run.tabs = run.code || { R: t.R, cols: t.cols, G: t.gs, MP: t.mp, pane: true };
  run.builtAt = run.builds.length ? Math.max(...run.builds.map((b) => b.last)) : -1;

  // The alignments: one per shift, from the compare loop and the shift lines.
  run.al = [];
  let al = null;
  run.own.forEach((i, x) => {
    const st = steps[i], L = st.locals || {};
    if (s.cmpLines.has(st.line)) {
      const sh = L[s.S], k = L[s.K];
      if (Number.isInteger(sh) && Number.isInteger(k) && k < m) {
        if (!al || al.shift !== sh || al.dec) { al = { shift: sh, cmps: [], dec: null }; run.al.push(al); }
        const kind = k < 0 ? 'end' : pat[k] === txt[sh + k] ? 'ok' : 'bad';
        al.cmps.push({ i, k, kind });
        if (kind !== 'ok' && al.res === undefined) Object.assign(al, { res: kind === 'end' ? 'match' : 'mismatch', k, resAt: i });
      }
    }
    const nx = run.own[x + 1];
    // A second change before the next compare (a missing `continue`) adds to the first.
    if (al && nx !== undefined && s.shiftLines.has(st.line)) {
      const a = L[s.S], b = (steps[nx].locals || {})[s.S];
      if (Number.isInteger(a) && Number.isInteger(b) && a !== b) al.dec = { i, from: al.dec ? al.dec.from : a, to: b };
    }
  });
  run.al.forEach((a, x) => {
    a.start = x ? run.al[x - 1].dec.i + 1 : run.own.find((i) => i > run.builtAt);
    if (a.res === 'mismatch') {
      a.card = decide(run, a);
      a.gsAt = s.gsLine ? run.own.find((i) => i > a.resAt && steps[i].line === s.gsLine) : undefined;
    }
    if (a.res === 'match') a.card = { mp1: run.tabs.MP[1], by: m - run.tabs.MP[1] };
  });
}

// Both rules at a mismatch, from the tables the search reads (Q3).
function decide(run, a) {
  const { m, txt } = run, { R, cols, G, MP } = run.tabs, k = a.k, at = a.shift + k, c = txt[at];
  const col = cols.indexOf(c), r = col < 0 ? -1 : (R[k] || [])[col];
  const bc = { c, at, k, r, col, shift: k - r, why: col < 0 ? 'absent' : r < 0 ? 'right' : 'left' };
  const g = G[k + 1], len = m - k - 1, mp = Number.isInteger(MP[k + 1]) ? MP[k + 1] : 0;
  const gs = g > 0 ? { kind: len ? 'copy' : 'empty', g, len, shift: m - g } : { kind: len ? (mp > 0 ? 'prefix' : 'full') : 'same', mp, len, shift: m - mp };
  const best = Math.max(bc.shift, gs.shift);
  return { bc, gs, best, win: bc.shift > gs.shift ? 'bc' : gs.shift > bc.shift ? 'gs' : 'tie' };
}

// null: nothing here to draw.
export function analyse(steps, s) {
  const C = findCalls(steps, s.fn, (c, st, f) => {
    if (c.parent) return true;
    const pat = valueIn(st, f, s.P), txt = valueIn(st, f, s.T), ok = typeof pat === 'string' && typeof txt === 'string';
    Object.assign(c.run, { P: s.P, pat: ok ? pat : '', txt: ok ? txt : '', m: ok ? pat.length : 0, n: ok ? txt.length : 0, long: !ok || pat.length > MAX || txt.length > MAX });
    return true;
  });
  if (!C) return null;
  for (const run of C.runs) if (!run.long) build(run, steps, s);
  return { ...C, s, rows: 0 };
}

/* ---------- one step ---------- */

const bold = (t) => `<b>${t}</b>`;
const quote = (str, cap = 24) => `"${escapeHtml(bare(str, cap))}"`;
const lastOf = (list, i) => list.filter((x) => x.first <= i).pop() || null;

// Where step i is, and what it does.
function placeOf(F, i) {
  const { run, phase } = placeAt(F, i);
  if (phase !== 'call' || run.long) return { run, phase };
  const b = run.builds.find((x) => x.first <= i && i <= x.last);
  if (b) {
    const it = lastOf(b.iters, i), lastIt = b.iters[b.iters.length - 1];
    const nestEnd = b.nest.length ? b.nest[b.nest.length - 1] : -1;
    if (i === b.last || (lastIt && i > lastIt.last) || (!lastIt && b.nest.length && i > nestEnd)) return { run, b, phase: 'built' };
    if (it) return { run, b, it, phase: 'iter' };
    if (b.nest.length && i >= b.nest[0]) return { run, b, phase: 'helper' };
    return { run, b, phase: 'init' };
  }
  if (!run.m) return { run, phase: 'empty' };
  const al = run.al.filter((a) => a.start <= i).pop();
  if (!al) {
    if (run.builtAt >= 0 && i > run.builtAt) return { run, phase: 'end' };
    const done = run.builds.filter((x) => x.last < i).pop();
    return done ? { run, b: done, phase: 'built' } : { run, phase: 'setup' };
  }
  if (al.dec && i > al.dec.i) return { run, al, phase: 'end' };
  const x = run.al.indexOf(al);
  if (i < al.cmps[0].i) return { run, al, phase: x ? 'align' : 'ready' };
  const cmp = al.cmps.filter((q) => q.i <= i).pop();
  if (i === cmp.i || al.res === undefined || i <= al.resAt) return { run, al, cmp, phase: 'cmp' };
  if (al.res === 'match') return { run, al, phase: al.dec && i === al.dec.i ? 'mshift' : 'match' };
  if (al.dec && i === al.dec.i) return { run, al, phase: 'shift' };
  return { run, al, phase: al.gsAt === undefined || i >= al.gsAt ? 'gs' : 'bc' };
}

/* ---------- captions ---------- */

const ruleName = { bc: 'the bad character rule wins', gs: 'the good suffix rule wins', tie: 'a tie' };

function bcText(run, bc) {
  const c = h(bc.c), P = escapeHtml(run.P);
  if (bc.why === 'absent') return `Bad character: text[${bc.at}] ${c} is ${bold('not in the pattern')}, so move past it: k − r = ${bc.k} − (−1) = ${bold(bc.shift)}.`;
  if (bc.why === 'right') return `Bad character: ${c} is in the pattern ${bold('only right of k')} (R[${bc.k}][${c}] = −1), so move past it: k − r = ${bold(bc.shift)}.`;
  return `Bad character: the rightmost ${c} left of k is ${P}[${bc.r}] (R[${bc.k}][${c}] = ${bc.r}). Line it up: k − r = ${bc.k} − ${bc.r} = ${bold(bc.shift)}.`;
}

function gsText(run, k, gs) {
  const { m, pat } = run, P = escapeHtml(run.P), suf = quote(pat.slice(k + 1));
  switch (gs.kind) {
    case 'copy': return `Good suffix ${suf}: gs[${k + 1}] = ${gs.g}, another copy of it ends at ${gs.g - 1}, after a different character. Line it up: m − gs = ${m} − ${gs.g} = ${bold(gs.shift)}.`;
    case 'empty': return `No good suffix (the mismatch is at the last character): gs[${m}] = ${gs.g}, ${P}[${gs.g - 1}] differs from the last character. Line it up: ${m} − ${gs.g} = ${bold(gs.shift)}.`;
    case 'prefix': return `Good suffix ${suf} has no other copy (gs[${k + 1}] = 0), but its last ${plural(gs.mp, 'character')} ${gs.mp === 1 ? 'is' : 'are'} the start of the pattern (mp[${k + 1}] = ${gs.mp}): shift m − mp = ${m} − ${gs.mp} = ${bold(gs.shift)}.`;
    case 'full': return `Good suffix ${suf} has no other copy, and no prefix matches its end (mp[${k + 1}] = 0): move the whole pattern past, shift ${bold(m)}.`;
    default: return `No good suffix, and every character of the pattern equals the last one (gs[${m}] = 0): shift ${bold(gs.shift)}.`;
  }
}

function doneText(run) {
  const name = `boyer_moore(${quote(run.pat, 12)}, ${quote(run.txt, 16)})`;
  if (run.long) return `${name}: the tracer keeps only ${MAX} values of a list, and the pane draws strings only, so this call is not drawn.`;
  const c = run.calls[0];
  if (c.retAt === Infinity) return run.m ? `${name} stopped with ${bold(escapeHtml(c.exc || 'an error'))}.` : `The empty pattern is ${bold('rejected')}: ${escapeHtml(c.exc || 'an error')}.`;
  const got = Array.isArray(c.ret) ? c.ret : null;
  const cost = `${bold(plural(cmpsAt(run, Infinity), 'compare'))}; a naive search compares ${run.truth.naive}`;
  if (run.m > run.n) return `${name} returns [] at once: the pattern is longer than the text.`;
  if (!got) return `${name} returned ${h(c.ret)}.`;
  const right = same(got, run.truth.occ) ? '' : ` But a naive search finds ${escapeHtml(JSON.stringify(run.truth.occ))}.`;
  return `${name} ${got.length ? `found the pattern at ${bold(got.join(', '))}` : `found ${bold('no match')}`} with ${cost}.${right}`;
}

function caption(F, at, i) {
  const { run } = at, P = escapeHtml(run.P || 'pattern'), m = run.m;
  const k = at.al?.k, sh = at.al?.shift;
  switch (at.phase) {
    case 'before': return `${run.k ? 'Next' : 'First'}: search for ${bold(quote(run.pat))} in ${quote(run.txt, 32)}.${run.k ? '' : ' Boyer-Moore compares from the right end of the pattern, and uses what it learns to skip ahead.'}`;
    case 'after': case 'ret': return doneText(run);
    case 'empty': return `The pattern is ${bold('empty')}: there is nothing to search for, so the code rejects it.`;
    case 'setup': return `Search for ${quote(run.pat)} (m = ${m}) in ${quote(run.txt, 32)} (n = ${run.n}). First, tables from the pattern alone${run.builds.length ? '' : ': the pane does not find their builders, so it works them out itself'}.`;
    case 'init': case 'helper': case 'iter': case 'built': return buildText(run, at);
    case 'ready': return `${run.tabs.pane ? 'The pane does not find the code\'s tables, so it works them out itself. ' : 'Tables ready. '}Line ${P}[0] up with text[0] and compare ${bold('from the right end')}, k = ${m - 1}.`;
    case 'align': return `Shift ${bold(sh)}: ${P}[0] is under text[${sh}]. Compare from the right end again, k = ${m - 1}.`;
    case 'cmp': {
      const q = at.cmp;
      if (q.kind === 'end') return `${m === 1 ? "The pattern's one character matches" : `All ${m} characters match`}: the pattern is ${bold(`found at ${sh}`)}.`;
      const what = `Compare ${P}[${q.k}] ${h(run.pat[q.k])} with text[${sh + q.k}] ${h(run.txt[sh + q.k])}`;
      if (q.kind === 'ok') return `${what}: ${bold('match')}, go left.`;
      return `${what}: ${bold('mismatch')} at k = ${q.k}.${q.k < m - 1 ? ` The good suffix ${quote(run.pat.slice(q.k + 1))} matched.` : ''} Now each rule says how far to shift.`;
    }
    case 'match': case 'mshift': {
      const { mp1, by } = at.al.card;
      const how = mp1 ? `the last ${plural(mp1, 'character')} of the pattern ${mp1 === 1 ? 'is' : 'are'} also its start (mp[1] = ${mp1}), so the next match can overlap this one: shift m − mp[1] = ${m} − ${mp1} = ${bold(by)}` : `no suffix of the pattern is also its start (mp[1] = 0), so shift the whole pattern, ${bold(m)}`;
      const did = at.phase === 'mshift' ? ` Shift ${at.al.dec.from} → ${bold(at.al.dec.to)}.` : '';
      return `Found at ${sh}: ${how}.${did}${at.phase === 'mshift' && at.al.dec.to - at.al.dec.from !== by ? ` The code shifts by ${at.al.dec.to - at.al.dec.from}.` : ''}`;
    }
    case 'bc': return bcText(run, at.al.card.bc);
    case 'gs': return gsText(run, k, at.al.card.gs);
    case 'shift': {
      const { bc, gs, best, win } = at.al.card, by = at.al.dec.to - at.al.dec.from;
      return `max(${bc.shift}, ${gs.shift}) = ${best}: ${ruleName[win]}. Both rules are safe, so take the bigger. Shift ${at.al.dec.from} → ${bold(at.al.dec.to)}.${by !== best ? ` The code shifts by ${by}, not ${best}.` : ''}`;
    }
    case 'end': {
      if (!run.al.length) return m > run.n ? `m = ${m} > n = ${run.n}: the pattern is longer than the text, so ${bold('no alignment is possible')}.` : 'The search loop never ran.';
      const last = run.al[run.al.length - 1].dec?.to;
      const c = run.calls[0];
      if (c.retAt === Infinity && c.exc) return `At shift ${h(last)} the code goes on without a new compare, and stops with ${bold(escapeHtml(c.exc))}.`;
      if (!(last > run.n - m)) return `The search loop ended at shift ${h(last)}.`;
      return `Shift ${last} &gt; n − m = ${run.n - m}: the pattern would run past the end of the text. ${bold('Stop')}.`;
    }
    default: return '';
  }
}

function buildText(run, at) {
  const { b, it } = at, P = escapeHtml(run.P), m = run.m, tr = run.truth;
  const cols = run.tabs.cols.map((c) => h(c)).join(', ');
  if (b.kind === 'R') {
    if (at.phase === 'init') return `Bad character table: one row per k, one column per distinct character (${cols}). All −1 at first: nothing is left of k yet.`;
    if (at.phase === 'built') return `Bad character table done: R[k][c] is the rightmost c ${bold('left of k')}, −1 if none. At a mismatch at k it says where to line up the text's character.`;
    const k = it.v, c = run.pat[k - 1];
    return `k = ${k}: row ${k} copies row ${k - 1} (what is left of ${k - 1} is left of ${k} too), then ${P}[${k - 1}] ${h(c)} is left of ${k}: R[${k}][${h(c)}] = ${bold(k - 1)}.`;
  }
  if (b.kind === 'G') {
    if (at.phase === 'init') return `Good suffix table: gs[j] will say where another copy of the suffix ${P}[j..] ends (as p + 1), 0 if there is none.`;
    if (at.phase === 'helper') return `First the Z-suffix values: reverse the pattern, take its Z-array, reverse that back. z_suffix[p] = how many characters ${bold('ending at p')} match the end of the pattern. (Z-Algorithm mode shows how Z values are found.)`;
    if (at.phase === 'built') return `Good suffix table done: gs[j] = p + 1 for the ${bold('rightmost')} copy of ${P}[j..] whose previous character differs; 0: no such copy.`;
    const p = it.v, zs = Array.isArray(it.src) ? it.src[p] : tr.zsuf[p];
    if (!Number.isInteger(zs)) return `p = ${p}: z_suffix[${p}] is ${h(zs)}, not a number.`;
    const j = m - zs, after = Array.isArray(it.after) ? it.after[j] : p + 1, before = Array.isArray(it.before) ? it.before[j] : 0;
    const over = before > 0 && before !== after ? ` It overwrites ${before}: this copy is further right, so its shift is smaller, and still safe.` : '';
    if (!zs) return `p = ${p}: z_suffix[${p}] = 0, ${P}[${p}] ${h(run.pat[p])} differs from the last character. So j = ${m}: gs[${m}] = ${bold(after)}, used when the mismatch is at the last character.${over}`;
    const first = p - zs + 1, why = first > 0 ? `${P}[${first - 1}] differs from ${P}[${j - 1}]` : 'the copy starts the pattern';
    return `p = ${p}: z_suffix[${p}] = ${zs}, so ${P}[${first}..${p}] ${quote(run.pat.slice(first, p + 1))} is a copy of the suffix ${P}[${j}..], and ${why}. j = ${m} − ${zs} = ${j}: gs[${j}] = ${bold(after)}.${over}`;
  }
  if (at.phase === 'init') return `Matched prefix table: mp[i] will be the longest suffix of ${P}[i..] that is also a prefix of the pattern. mp[0] = m = ${m}, the whole pattern.`;
  if (at.phase === 'helper') return `First the Z-array of the pattern: Z[i] = how many characters ${bold('from i')} match its start. (Z-Algorithm mode shows how Z values are found.)`;
  if (at.phase === 'built') return `Matched prefix table done: mp[i] is the longest suffix of ${P}[i..] that is also a ${bold('prefix')} of the pattern.`;
  const i = it.v, z = Array.isArray(it.src) ? it.src[i] : tr.z[i], val = Array.isArray(it.after) ? it.after[i] : null;
  if (Number.isInteger(z) && i + z === m) return `i = ${i}: Z[${i}] = ${z} reaches the end (${i} + ${z} = ${m}), so ${P}[${i}..] ${quote(run.pat.slice(i))} is also a prefix: mp[${i}] = ${bold(h(val))}.`;
  return `i = ${i}: Z[${i}] = ${h(z)} stops before the end, so ${P}[${i}..] is not a prefix. Take the best from further right: mp[${i}] = mp[${i + 1}] = ${bold(h(val))}.`;
}

/* ---------- rules ---------- */

const cmpsAt = (run, i) => (run.al || []).reduce((t, a) => t + a.cmps.filter((q) => q.kind !== 'end' && q.i <= i).length, 0);

function rulesOf(F, at, i) {
  const { run } = at;
  const none = (n, text) => ({ n, ok: null, text });
  if (run.long || !run.m || !run.truth) return [none(1, 'the tables are right'), none(2, 'every match found is real'), none(3, 'every shift is safe'), none(4, 'the result equals a naive search')];
  const t = run.truth, ended = at.phase === 'after' || at.phase === 'ret';
  // 1: the tables, each once its builder has returned (or once the search reads them).
  let one;
  if (!run.code) one = run.builds.length || run.al.length ? none(1, 'the pane works the tables out itself') : none(1, 'the tables are right');
  else {
    const ready = { R: false, G: false, MP: false };
    for (const b of run.builds) if (b.last < i || ended) ready[b.kind] = true;
    if (!run.builds.length && (run.al[0]?.cmps[0].i <= i || ended)) Object.assign(ready, { R: true, G: true, MP: true });
    const c = run.code, wrong = [];
    if (ready.R && !(same(c.R, t.R) && same(c.cols, t.cols))) wrong.push('bad character');
    if (ready.G && !same(c.G, t.gs)) wrong.push('good suffix');
    if (ready.MP && !same(c.MP, t.mp)) wrong.push('matched prefix');
    const n = Object.values(ready).filter(Boolean).length;
    one = { n: 1, ok: n ? !wrong.length : null, text: wrong.length ? `the ${wrong.join(', ')} table${wrong.length > 1 ? 's are' : ' is'} not what the rule gives` : n === 3 ? 'the three tables are right' : 'the tables are right' };
  }
  // 2: every match reported is real.
  const occ = ended && Array.isArray(run.calls[0].ret) ? run.calls[0].ret : (F.steps[i].locals || {})[F.s.OCC];
  const list = Array.isArray(occ) ? occ : [];
  const fake = list.find((o) => !t.occ.includes(o));
  const two = { n: 2, ok: list.length ? fake === undefined : null, text: fake !== undefined ? `${h(fake)} is reported, but the pattern is not there` : list.length ? `${list.join(', ')}: real matches` : 'every match found is real' };
  // 3: no shift jumps over a match.
  const decs = run.al.filter((a) => a.dec && (a.dec.i <= i || ended)).map((a) => a.dec);
  const skip = decs.map((d) => ({ d, o: t.occ.find((o) => o > d.from && o < d.to) })).find((x) => x.o !== undefined);
  const three = { n: 3, ok: decs.length ? !skip : null, text: skip ? `shift ${skip.d.from} → ${skip.d.to} jumps over the match at ${skip.o}` : decs.length ? `${plural(decs.length, 'shift')}, none jumps over a match` : 'every shift is safe' };
  // 4: the result.
  const ret = run.calls[0].ret, four = ended && run.calls[0].retAt !== Infinity
    ? { n: 4, ok: same(ret, t.occ), text: same(ret, t.occ) ? 'the result equals a naive search' : `returned ${bare(ret, 30)}, a naive search finds ${JSON.stringify(t.occ)}` }
    : none(4, 'the result equals a naive search');
  return [one, two, three, four];
}

/* ---------- what the stage shows ---------- */

// One table cell to mark: t (R, G, MP, Z, ZS), at (index, or [row, col] for R), how.
const mark = (t, at, how) => ({ t, at, how });

// The build stage: the pattern, frames on it, the table being filled (Q7-Q10, Q20).
function buildStage(run, at) {
  const { b, it } = at, { pat, m } = run, tr = run.truth;
  const cells = [...pat].map((c, idx) => ({ idx, text: c, tags: [] }));
  const st = { stage: 'build', table: b.kind, pat: cells, frames: [], marks: [], k: null, kName: null, aux: [] };
  const def = (v, fb) => (Array.isArray(v) ? v : fb);
  if (b.kind === 'R') {
    st.R = def(at.phase === 'iter' ? it.after : b.ret[0], tr.R);
    if (at.phase === 'init') st.R = tr.R.map((r) => r.map(() => -1));
    if (at.phase === 'iter') {
      const k = it.v, col = run.tabs.cols.indexOf(pat[k - 1]);
      Object.assign(st, { k, kName: 'k' });
      if (k > 0) cells[k - 1].tags.push('src');
      st.marks.push(mark('R', [k, -1], 'row'), mark('R', [k - 1, -1], 'from'), mark('R', [k, col], 'write'));
    }
    return st;
  }
  const zrow = b.kind === 'G' ? def(b.src, tr.zsuf) : def(b.src, tr.z);
  const table = b.kind === 'G' ? 'G' : 'MP';
  const fresh = b.kind === 'G' ? [null, ...Array(m).fill(0)] : [m, ...Array(m).fill(0)];
  st[table] = at.phase === 'iter' ? def(it.after, fresh) : at.phase === 'built' ? def(b.ret[0], fresh) : fresh;
  if (at.phase === 'helper' && b.kind === 'G') {
    const rev = [...pat].reverse().join(''), zr = [...zrow].reverse();
    st.aux = [{ label: 'reversed', cells: [...rev].map((c) => ({ text: c })) }, { label: 'Z (rev.)', cells: zr.map((z) => ({ text: z === null ? '—' : String(z) })) }, { label: 'z_suffix', cells: zrow.map((z) => ({ text: z === null ? '—' : String(z) })) }];
    st[table] = null;
    return st;
  }
  if (at.phase === 'helper') {
    st.aux = [{ label: 'Z', cells: zrow.map((z) => ({ text: z === null ? '—' : String(z) })) }];
    st[table] = null;
    return st;
  }
  st.Z = zrow;
  if (at.phase !== 'iter') return st;
  if (b.kind === 'G') {
    const p = it.v, zs = zrow[p];
    Object.assign(st, { k: p, kName: 'p' });
    st.marks.push(mark('ZS', p, 'read'));
    if (!Number.isInteger(zs)) return st;
    const j = m - zs, over = Array.isArray(it.before) && it.before[j] > 0;
    st.marks.push(mark('G', j, over ? 'over' : 'write'));
    if (zs) {
      st.frames.push({ a: p - zs + 1, b: p, kind: 'copy', label: `copy, ends at ${p}` });
      for (let q = j; q < m; q++) cells[q].tags.push('suf');
      if (p - zs >= 0) cells[p - zs].tags.push('diff');
      cells[j - 1].tags.push('diff');
    } else { cells[p].tags.push('diff'); cells[m - 1].tags.push('diff'); }
    return st;
  }
  const i = it.v, z = zrow[i];
  Object.assign(st, { k: i, kName: 'i' });
  st.marks.push(mark('Z', i, 'read'));
  if (Number.isInteger(z) && i + z === m && z > 0) {
    for (let q = i; q < m; q++) cells[q].tags.push('suf');
    st.frames.push({ a: 0, b: z - 1, kind: 'pre', label: `prefix, ${z}` });
    st.marks.push(mark('MP', i, 'write'));
  } else st.marks.push(mark('MP', i + 1, 'from'), mark('MP', i, 'write'));
  return st;
}

// The search stage: the text, the pattern under it at its shift, the ghost of where it
// goes next, and the tables with the cells read (Q2-Q5).
function searchStage(F, run, at, i) {
  const { pat, txt, m, n } = run, ended = ['end', 'after', 'ret'].includes(at.phase);
  const al = at.al || (ended ? run.al[run.al.length - 1] : null);
  const shift = al ? (ended && al.dec ? al.dec.to : al.shift) : 0;
  const ghost = (at.phase === 'shift' || at.phase === 'mshift') && al.dec ? al.dec.to : null;
  const width = Math.max(n, ghost === null ? 0 : ghost + m, shift + m);
  const seen = new Set(), hits = [];
  for (const a of run.al) for (const q of a.cmps) if (q.i <= i && q.kind !== 'end') seen.add(a.shift + q.k);
  for (const a of run.al) if (a.res === 'match' && a.resAt <= i) hits.push(a.shift);
  const text = Array.from({ length: width }, (_, idx) => ({ idx, text: idx < n ? txt[idx] : '', tags: idx < n ? [] : ['void'] }));
  for (let c = 0; c < Math.min(n, shift); c++) if (!seen.has(c)) text[c].tags.push('skip');
  for (const o of hits) for (let c = o; c < o + m; c++) text[c].tags.push('hit');
  const patRow = Array.from({ length: width }, (_, idx) => {
    const j = idx - shift;
    return j >= 0 && j < m ? { idx, j, text: pat[j], tags: [] } : { idx, j: null, text: '', tags: ['blank'] };
  });
  const st = { stage: 'search', pat: patRow, text, frames: [], marks: [], k: null, kName: 'k', ghost, shift, aux: [], R: run.tabs.R, G: run.tabs.G, MP: run.tabs.MP, hits };
  if (!al || ended) return st;
  // The compares of this alignment so far: matched run green, the current pair lit.
  const done = al.cmps.filter((q) => q.i <= i), now = at.phase === 'cmp' ? at.cmp : null;
  for (const q of done) if (q.kind === 'ok' && q !== now) { patRow[shift + q.k].tags.push('run'); text[shift + q.k].tags.push('run'); }
  if (now && now.kind !== 'end') for (const row of [patRow, text]) row[shift + now.k].tags.push(now.kind);
  if (now && now.kind === 'end') for (let j = 0; j < m; j++) patRow[shift + j].tags.push('hit');
  const cur = now ? now.k : al.k;
  if (cur !== undefined && cur >= 0) st.k = shift + cur;
  if (al.res === 'mismatch' && ['bc', 'gs', 'shift'].includes(at.phase)) {
    const { bc, gs } = al.card, k = al.k;
    text[shift + k].tags.push('bad');
    patRow[shift + k].tags.push('bad');
    st.marks.push(mark('R', [k, bc.col], 'read'));
    if (bc.r >= 0) patRow[shift + bc.r].tags.push('bcr');
    if (at.phase !== 'bc') {
      st.marks.push(mark('G', k + 1, 'read'));
      if (gs.kind === 'copy') {
        st.frames.push({ a: shift + gs.g - gs.len, b: shift + gs.g - 1, kind: 'copy', label: 'copy' });
        if (gs.g - gs.len - 1 >= 0) patRow[shift + gs.g - gs.len - 1].tags.push('diff');
      }
      if (gs.kind === 'empty') patRow[shift + gs.g - 1].tags.push('diff');
      if (gs.kind === 'prefix') st.frames.push({ a: shift, b: shift + gs.mp - 1, kind: 'pre', label: `prefix, ${gs.mp}` });
      if (gs.kind === 'prefix' || gs.kind === 'full' || gs.kind === 'same') st.marks.push(mark('MP', k + 1, 'read'));
    }
  }
  if (at.phase === 'match' || at.phase === 'mshift') {
    for (let j = 0; j < m; j++) patRow[shift + j].tags.push('hit');
    st.marks.push(mark('MP', 1, 'read'));
    const mp1 = al.card.mp1;
    if (mp1 > 0) st.frames.push({ a: shift, b: shift + mp1 - 1, kind: 'pre', label: `prefix, ${mp1}` });
  }
  return st;
}

// All the pane draws for step i.
export function frameAt(F, i) {
  const at = placeOf(F, i), { run } = at;
  const live = !run.long && run.truth && at.phase !== 'before';
  const stage = !live ? { stage: 'none', pat: [], frames: [], marks: [], aux: [] }
    : at.b && ['init', 'helper', 'iter', 'built'].includes(at.phase) ? buildStage(run, at)
      : run.m && run.al ? searchStage(F, run, at, at.phase === 'after' || at.phase === 'ret' ? Infinity : i)
        : { stage: 'none', pat: [], frames: [], marks: [], aux: [] };
  const card = at.al && at.al.card && ['bc', 'gs', 'shift', 'match', 'mshift'].includes(at.phase)
    ? { ...at.al.card, show: at.phase === 'bc' ? 'bc' : at.phase === 'gs' ? 'both' : 'win', k: at.al.k, match: at.al.res === 'match', dec: at.phase === 'shift' || at.phase === 'mshift' ? at.al.dec : null }
    : null;
  return {
    run, phase: at.phase, fn: F.s.fn, P: F.s.P,
    caption: caption(F, at, i),
    rules: rulesOf(F, at, i),
    banner: bannerAt(F, i, null),
    ...stage,
    cols: live ? run.tabs.cols : [],
    pane: live && !!run.tabs.pane,
    card,
    compares: live ? cmpsAt(run, at.phase === 'after' || at.phase === 'ret' ? Infinity : i) : 0,
    naive: live && run.m ? run.truth.naive : null,
    strip: { label: 'calls', cells: runCells(F, run, i, callCell) },
  };
}

function callCell(run) {
  const c = run.calls[0], bad = c.retAt === Infinity, ret = Array.isArray(c.ret) ? c.ret : null;
  const wrong = !run.long && run.truth && ret && !same(ret, run.truth.occ);
  return {
    text: `"${bare(run.pat, 10)}"`, state: wrong || (bad && run.m) ? 'bad' : 'taken',
    sub: bad ? (run.m ? 'error' : 'rejected') : run.long ? 'not drawn' : ret ? (ret.length ? `at ${bare(ret.join(','), 12)}` : 'none') : '?',
    title: `boyer_moore("${bare(run.pat, 20)}", "${bare(run.txt, 30)}")${bad ? `: ${c.exc || 'error'}` : ret ? ` → [${ret.join(', ')}]` : ''}`,
  };
}
