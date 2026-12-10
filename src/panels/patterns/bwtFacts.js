/* ═══════════════ BWT facts (pure — no DOM, no state) ═══════════════
   2026-12-10 BWT design. scan() finds the search by its shape: a loop whose body updates
     sp = R[c] + O[c][sp]
     ep = R[c] + O[c][ep + 1] - 1
   with c = P[I] (a variable, or written in). Names come from there, so any will do (Q8).

   analyse() reads the trace. Every call of the search is a run. Its rank, occurrence
   and suffix-array arguments link it to the calls that returned them (any function):
   those, and the BWT they were built from, are its index (Q21). The index is built once
   and drawn step by step (Q10-Q14); each search is cut into its loop's iterations, one
   per pattern character, with the sp line and the ep line as steps of their own (Q15).
   With no builder calls, the pane takes the tables the search gets, reads L back off
   the occurrence table and inverts it to get the text (Q21). */

import { ID, codeLines, defsOf, blockOf } from '../kits/sortFacts.js';
import { h, bare, plural } from '../kits/traceKit.js';
import { valueIn, findCalls, placeAt } from '../recursion/callFacts.js';
import { escapeHtml } from '../../utils.js';

export const NEEDS = 'No BWT search found — needs a function whose loop updates sp = rank[c] + occ[c][sp] and ep = rank[c] + occ[c][ep + 1] - 1.';
const MAX = 98;    // the tracer keeps 100 values of a list: occ[c] has n + 2
export const FULL = 24;   // full rotations up to this many characters (Q23)

/* ---------- the code ---------- */

const norm = (t) => t.replace(/\s+/g, '');
const reEsc = (t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const CH = `${ID}(?:\\[${ID}\\])?`;   // c, or pattern[i] (spaces taken out)
const indent = (t) => t.match(/^\s*/)[0].length;

export function scan(code) {
  const lines = codeLines(code), defs = defsOf(lines);
  const spRe = new RegExp(`^(${ID})=(${ID})\\[(${CH})\\]\\+(${ID})\\[(${CH})\\]\\[\\1\\]$`);
  for (const d of defs) {
    const body = d.body.map((n) => [n, lines[n - 1]]);
    const hit = body.map(([n, t]) => [n, spRe.exec(norm(t))]).find(([, m]) => m && m[3] === m[5]);
    if (!hit) continue;
    const [, SP, R, C, O] = hit[1];
    const epRe = new RegExp(`^(${ID})=${reEsc(R)}\\[${reEsc(C)}\\]\\+${reEsc(O)}\\[${reEsc(C)}\\]\\[\\1(?:\\+1)?\\](?:-1)?$`);
    const ep = body.map(([n, t]) => [n, epRe.exec(norm(t))]).find(([, m]) => m && m[1] !== SP);
    if (!ep) continue;
    const EP = ep[1][1];
    const lineSet = (re) => new Set(body.filter(([, t]) => re.test(norm(t))).map(([n]) => n));
    const spLines = lineSet(new RegExp(`^${SP}=${reEsc(R)}\\[${reEsc(C)}\\]\\+${reEsc(O)}\\[`));
    const epLines = lineSet(new RegExp(`^${EP}=${reEsc(R)}\\[${reEsc(C)}\\]\\+${reEsc(O)}\\[`));
    // c is pattern[i] written in, or a variable set from it.
    let P, I, charLine = null;
    const direct = new RegExp(`^(${ID})\\[(${ID})\\]$`).exec(C);
    if (direct) [, P, I] = direct;
    else {
      const set = body.map(([n, t]) => [n, new RegExp(`^${C}=(${ID})\\[(${ID})\\]$`).exec(norm(t))]).find(([, m]) => m);
      if (!set) continue;
      [charLine, [, P, I]] = set;
    }
    // The loop the updates are in.
    let loopLine = null;
    for (let n = hit[0] - 1; n > d.line; n--) {
      const t = lines[n - 1];
      if (t.trim() && indent(t) < indent(lines[hit[0] - 1]) && /^\s*(for|while)\b/.test(t)) { loopLine = n; break; }
    }
    if (!loopLine) continue;
    const all = body.map(([, t]) => t).join('\n');
    const rep = new RegExp(`(${ID})\\s*\\.\\s*append\\s*\\(\\s*(${ID})\\s*\\[`).exec(all);
    const find = (re) => body.find(([, t]) => re.test(t))?.[0] ?? null;
    // Module-level loops over range(len(X)): the print loop shows a row each (Q19).
    const inDef = new Set(defs.flatMap((x) => [x.line, ...x.body]));
    const prints = lines.flatMap((t, k) => {
      const m = new RegExp(`^\\s*for\\s+(${ID})\\s+in\\s+range\\s*\\(\\s*len\\s*\\(\\s*(${ID})\\s*\\)\\s*\\)`).exec(t);
      return m && !inDef.has(k + 1) ? [{ X: m[1], Y: m[2], lines: new Set(blockOf(lines, k + 1)) }] : [];
    });
    return {
      fn: d.fn, P, I, C, cVar: direct ? null : C, SP, EP, R, O,
      SA: rep ? rep[2] : null, OCC: rep ? rep[1] : null,
      spLines, epLines, charLine, loopLine, loopBody: new Set(blockOf(lines, loopLine)),
      absentLine: find(new RegExp(`\\bnot\\s+in\\s+${reEsc(R)}\\b`)),
      emptyLine: find(new RegExp(`\\b${SP}\\s*>\\s*${EP}\\b|\\b${EP}\\s*<\\s*${SP}\\b`)),
      lines, defs, prints,
    };
  }
  return null;
}

/* ---------- what the index should be ---------- */

const cmp = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
export function rankOf(L) {
  const counts = {};
  for (const c of L) counts[c] = (counts[c] || 0) + 1;
  const rank = {};
  let total = 0;
  for (const c of Object.keys(counts).sort(cmp)) { rank[c] = total; total += counts[c]; }
  return rank;
}
export function occOf(L) {
  const occ = {};
  for (const c of [...new Set(L)].sort(cmp)) occ[c] = [0];
  [...L].forEach((x, k) => { for (const c of Object.keys(occ)) occ[c][k + 1] = occ[c][k] + (c === x ? 1 : 0); });
  return occ;
}

// The index of text as the default code builds it.
export function truthOf(text) {
  const nt = `${text}$`, N = nt.length;
  const sa = [...Array(N).keys()].sort((a, b) => cmp(nt.slice(a), nt.slice(b)));
  const L = sa.map((p) => nt[(p - 1 + N) % N]).join('');
  return { nt, N, sa, L, rank: rankOf(L), occ: occOf(L) };
}

// Every index where pat starts, and the compares a naive search makes.
export function naiveOf(pat, text) {
  const m = pat.length, n = text.length, at = [];
  let compares = 0;
  for (let s = 0; m && s <= n - m; s++) {
    let j = 0;
    while (j < m && pat[j] === text[s + j]) j++;
    compares += j < m ? j + 1 : m;
    if (j === m) at.push(s);
  }
  return { at, compares };
}

// L read back off an occurrence table: L[k] is the c whose count rises at k + 1.
export function lOf(O) {
  const cs = Object.keys(O), N = cs.length ? O[cs[0]].length - 1 : 0;
  let L = '';
  for (let k = 0; k < N; k++) {
    const up = cs.filter((c) => O[c][k + 1] - O[c][k] === 1);
    if (up.length !== 1) return null;
    L += up[0];
  }
  return L;
}

// The text back from L, walking the LF-mapping from the row that starts with "$".
export function invert(L) {
  if (!L || [...L].filter((c) => c === '$').length !== 1) return null;
  const R = rankOf(L), seen = {}, before = [...L].map((c) => { const k = seen[c] || 0; seen[c] = k + 1; return k; });
  let r = R.$, out = '';
  for (let k = 0; k < L.length - 1; k++) { const c = L[r]; out = c + out; r = R[c] + before[r]; }
  return out;
}

/* ---------- the trace ---------- */

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
// Dicts compared by their entries, not their order.
const sameMap = (a, b) => isObj(a) && isObj(b) && Object.keys(a).length === Object.keys(b).length && Object.keys(a).every((k) => same(a[k], b[k]));
const isObj = (x) => !!x && typeof x === 'object' && !Array.isArray(x);
const ints = (a) => Array.isArray(a) && a.every(Number.isInteger);
const cut = (x) => JSON.stringify(x).includes('… +');

// Every call of every function: its steps, arguments, and what it returned.
function allCalls(steps) {
  const byId = new Map();
  steps.forEach((st, i) => {
    const stack = st.stack || [];
    stack.forEach((f, k) => {
      if (f.fn === '<module>') return;
      let c = byId.get(f.id);
      if (!c) { c = { id: f.id, fn: f.fn, args: f.args || {}, first: i, end: Infinity, own: [] }; byId.set(f.id, c); }
      if (k === stack.length - 1) c.own.push(i);
    });
    for (const r of st.ret || []) { const c = byId.get(r.id); if (c) Object.assign(c, { ret: r.value, end: i }); }
  });
  return [...byId.values()];
}

// The index a search reads: its tables, the calls that built them, and the text.
function linkIndex(F, run) {
  const { steps, s } = F, st = steps[run.first], f = st.stack[st.stack.length - 1];
  const R = valueIn(st, f, s.R), O = valueIn(st, f, s.O), SA = s.SA ? valueIn(st, f, s.SA) : null;
  // Lists the tracer cut short: too long to draw (Q23).
  if (isObj(O) && cut([R, O, SA])) {
    const old = F.idxs.find((x) => x.long);
    if (old) return old;
    const idx = { key: 'long', long: true, calls: [], k: F.idxs.length };
    F.idxs.push(idx);
    return idx;
  }
  const okR = isObj(R) && Object.values(R).every(Number.isInteger);
  const okO = isObj(O) && Object.values(O).every(ints) && new Set(Object.values(O).map((a) => a.length)).size === 1;
  if (!okR || !okO) return null;
  const key = JSON.stringify([R, O, SA]);
  const old = F.idxs.find((x) => x.key === key);
  if (old) return old;
  const before = F.calls.filter((c) => c.fn !== s.fn && c.end < run.first && 'ret' in c);
  const last = (test) => before.filter((c) => test(c.ret)).pop() || null;
  const occ = last((x) => sameMap(x, O)), rank = last((x) => sameMap(x, R)), sa = ints(SA) ? last((x) => same(x, SA)) : null;
  const strs = (c) => (c ? Object.values(c.args).filter((x) => typeof x === 'string') : []);
  const fromO = lOf(O);
  const L0 = [...strs(occ), ...strs(rank)].find((x) => before.some((c) => c.ret === x)) || fromO;
  const bwt = L0 ? last((x) => x === L0) : null;
  const text = [...strs(sa), ...strs(bwt)].find((x) => !x.includes('$')) ?? invert(fromO);
  const long = cut([R, O, SA]) || typeof text !== 'string' || text.length > MAX;
  const calls = [sa, bwt, rank, occ].filter(Boolean).sort((a, b) => a.first - b.first);
  const idx = { key, R, O, SA: ints(SA) ? SA : null, text, long, calls, sa, bwt, rank, occ, k: F.idxs.length };
  F.idxs.push(idx);
  if (long) return idx;
  const t = idx.truth = truthOf(text);
  idx.N = t.N;
  idx.L = typeof bwt?.ret === 'string' ? bwt.ret : fromO || t.L;
  idx.rows = idx.SA && idx.SA.length === t.N && new Set(idx.SA).size === t.N && idx.SA.every((p) => p >= 0 && p < t.N) ? idx.SA : t.sa;
  idx.first = calls.length ? calls[0].first : Infinity;
  idx.last = calls.length ? Math.max(...calls.map((c) => c.end)) : -1;
  for (const [kind, c] of [['sa', sa], ['bwt', bwt], ['rank', rank], ['occ', occ]]) if (c) c.kind = kind;
  return idx;
}

// A search cut into its init lines, the loop's iterations and what comes after.
function searchOf(F, run) {
  const { steps, s } = F, call = run.calls[0], ix = run.ix;
  run.own = [];
  for (let i = run.first; i <= Math.min(call.end, steps.length - 1); i++) {
    const st = steps[i].stack || [];
    if (st.length && st[st.length - 1].id === call.id) run.own.push(i);
  }
  run.init = [];
  run.its = [];
  run.tail = [];
  let it = null;
  run.own.forEach((i, x) => {
    const st = steps[i], L = st.locals || {}, nx = run.own[x + 1], N = nx === undefined ? null : steps[nx].locals || {};
    if (st.line === s.loopLine) { it = { head: i, body: [] }; run.its.push(it); return; }
    if (!s.loopBody.has(st.line)) { (it ? run.tail : run.init).push(i); return; }
    if (!it) { run.init.push(i); return; }
    it.body.push(i);
    if (it.i === undefined && Number.isInteger(L[s.I])) it.i = L[s.I];
    if (s.spLines.has(st.line) && it.spAt === undefined) { it.spAt = i; it.i = Number.isInteger(L[s.I]) ? L[s.I] : it.i; it.old = { sp: L[s.SP], ep: L[s.EP] }; it.sp2 = N ? N[s.SP] : undefined; }
    if (s.epLines.has(st.line) && it.epAt === undefined) { it.epAt = i; it.ep2 = N ? N[s.EP] : undefined; }
  });
  // A header with no body after it is the loop ending: its step is the tail's.
  for (const x of run.its.filter((y) => !y.body.length)) run.tail.unshift(x.head);
  run.its = run.its.filter((y) => y.body.length);
  run.tail.sort((a, b) => a - b);
  const { R, O } = ix;
  for (const y of run.its) {
    y.c = Number.isInteger(y.i) ? run.pat[y.i] : undefined;
    y.absent = y.spAt === undefined && y.c !== undefined && !(y.c in R);
    if (y.absent && s.absentLine) y.absentAt = y.body.find((i) => steps[i].line === s.absentLine);
    if (y.spAt === undefined) continue;
    const o = y.old, c = y.c;
    const col = (k) => (c in O && Number.isInteger(k) && k >= 0 && k < O[c].length ? O[c][k] : undefined);
    y.rule = c in R && col(o.sp) !== undefined && col(o.ep + 1) !== undefined
      ? { r: R[c], osp: col(o.sp), oep: col(o.ep + 1), sp: R[c] + col(o.sp), ep: R[c] + col(o.ep + 1) - 1 }
      : null;
    if (!y.rule && c in R) y.off = col(o.sp) === undefined ? o.sp : o.ep + 1;
    y.empty = Number.isInteger(y.sp2) && Number.isInteger(y.ep2) && y.sp2 > y.ep2;
  }
  // The range at the start: the first values of sp and ep.
  const first = run.own.find((i) => Number.isInteger((steps[i].locals || {})[s.SP]) && Number.isInteger((steps[i].locals || {})[s.EP]));
  const setAt = first === undefined ? -1 : run.own.indexOf(first);
  run.start = first === undefined ? null : { sp: steps[first].locals[s.SP], ep: steps[first].locals[s.EP], at: setAt > 0 ? run.own[setAt - 1] : first };
  const lastIt = run.its[run.its.length - 1];
  run.final = lastIt && lastIt.epAt !== undefined ? { sp: lastIt.sp2, ep: lastIt.ep2 } : run.start;
  run.naive = naiveOf(run.pat, ix.text);
}

// null: nothing here to draw.
export function analyse(steps, s) {
  const C = findCalls(steps, s.fn, (c, st, f) => {
    if (c.parent) return true;
    const pat = valueIn(st, f, s.P);
    Object.assign(c.run, { pat: typeof pat === 'string' ? pat : '', m: typeof pat === 'string' ? pat.length : 0, str: typeof pat === 'string' });
    return true;
  });
  if (!C) return null;
  const F = { ...C, s, steps, calls: allCalls(steps), idxs: [], rows: 0 };
  for (const run of C.runs) {
    run.ix = linkIndex(F, run);
    if (run.ix && !run.ix.long && run.str) searchOf(F, run);
  }
  F.builds = F.idxs.filter((x) => !x.long && x.calls.length);
  F.first = Math.min(C.first, ...F.builds.map((x) => x.first));
  // The largest index of the run: the stage is fitted to it once (focus fit, Q3).
  const drawn = F.idxs.filter((x) => !x.long && x.N);
  F.fit = drawn.length ? { N: Math.max(...drawn.map((x) => x.N)), s: Math.max(...drawn.map((x) => Object.keys(x.O || {}).length)) } : null;
  return F;
}

/* ---------- one step ---------- */

const bold = (t) => `<b>${t}</b>`;
const many = (n, one, more) => `${n} ${n === 1 ? one : more}`;
const quote = (str, cap = 24) => `"${escapeHtml(bare(str, cap))}"`;
const q1 = (c) => h(c);   // 'c'
const locAt = (F, i) => (F.steps[i] && F.steps[i].locals) || {};

// The state after the line at step i: the call's next step, else what it returned.
function afterOf(F, c, i, name) {
  const nx = c.own.find((x) => x > i);
  if (nx !== undefined) return locAt(F, nx)[name];
  return name === retName(F, c) ? c.ret : undefined;
}
function retName(F, c) {
  const d = F.s.defs.find((x) => x.fn === c.fn);
  if (!d) return null;
  return d.body.map((n) => /^\s*return\s+([A-Za-z_]\w*)\s*$/.exec(F.s.lines[n - 1])).find(Boolean)?.[1] || null;
}

// Where step i is, and what it does.
function placeOf(F, i) {
  for (const idx of F.builds) {
    if (i < idx.first || i > idx.last) continue;
    const b = idx.calls.find((c) => c.first <= i && i <= c.end);
    return b ? { idx, b, phase: 'build' } : { idx, phase: 'between', next: idx.calls.find((c) => c.first > i) };
  }
  if (i < F.first && (F.builds.length || i < F.first - 1)) return { idx: F.builds[0] || F.runs[0].ix, run: F.runs[0], phase: 'start' };
  const pr = printAt(F, i);
  const { run, phase } = placeAt(F, i);
  if (pr && phase !== 'call' && phase !== 'ret') return { ...pr, phase: 'print' };
  if (phase === 'before' && run.first !== i + 1 && !F.runs.some((r) => r.first <= i)) return { idx: run.ix, run, phase: 'ready' };
  if (phase !== 'call') return { idx: run.ix, run, phase };
  if (!run.ix || run.ix.long || !run.str) return { idx: run.ix, run, phase: 'call' };
  if (!run.m && run.own.includes(i)) return { idx: run.ix, run, phase: 'empty' };
  const it = run.its.find((y) => y.head <= i && i <= (y.body[y.body.length - 1] ?? y.head));
  if (it) {
    if (i === it.spAt || (it.spAt < i && it.epAt === undefined)) return { idx: run.ix, run, it, phase: 'sp' };
    if (i === it.epAt) return { idx: run.ix, run, it, phase: 'ep' };
    if (it.epAt !== undefined && i > it.epAt) return { idx: run.ix, run, it, phase: it.empty ? 'emptied' : 'check' };
    return { idx: run.ix, run, it, phase: it.absent && !(i < it.absentAt) ? 'absent' : 'pick' };
  }
  if (run.tail.length && i >= run.tail[0]) return { idx: run.ix, run, phase: 'report' };
  return { idx: run.ix, run, phase: 'init' };
}

// The print loop of __main__: the row it prints (Q19).
function printAt(F, i) {
  const st = F.steps[i], stack = st.stack || [];
  if (stack.length !== 1) return null;
  for (const pl of F.s.prints) {
    if (!pl.lines.has(st.line)) continue;
    const L = st.locals || {}, idx = F.idxs.find((x) => !x.long && x.N && (same(L[pl.Y], x.SA) || same(L[pl.Y], x.rows)));
    if (idx && Number.isInteger(L[pl.X]) && L[pl.X] >= 0 && L[pl.X] < idx.N) {
      const done = F.runs.filter((r) => r.first <= i);
      return { idx, row: L[pl.X], run: done.length ? done[done.length - 1] : F.runs[0] };
    }
  }
  return null;
}

/* ---------- the build (Q10-Q14) ---------- */

const tuplesOf = (L) => {
  for (const [k, v] of Object.entries(L)) {
    if (!Array.isArray(v) || !v.length || !v.every((x) => Array.isArray(x) && x[0] === '(tuple)' && x.length === 3)) continue;
    const rows = v.map(([, a, b]) => (typeof a === 'string' && Number.isInteger(b) ? { suf: a, p: b } : typeof b === 'string' && Number.isInteger(a) ? { suf: b, p: a } : null));
    if (rows.every(Boolean)) return { name: k, rows };
  }
  return null;
};

// What one builder step does, and the part of the index there is after it.
function buildStep(F, idx, b, i) {
  const T = retName(F, b), L = locAt(F, i), N = idx.N, done = i === b.end;
  const now = done ? b.ret : afterOf(F, b, i, T), was = done ? b.ret : L[T];
  const out = { kind: b.kind, done, T };
  if (b.kind === 'sa') {
    const tb = done ? null : tuplesOf(L), ta = done ? null : (() => { const nx = b.own.find((x) => x > i); return nx === undefined ? null : tuplesOf(locAt(F, nx)); })();
    out.sa = ints(now) ? now : [];
    out.list = ta || tb;
    if (ints(was) && out.sa.length > was.length) out.what = { how: 'fill', r: was.length, p: out.sa[was.length] };
    else if (ta && (!tb || ta.rows.length > tb.rows.length)) out.what = { how: 'append', ...ta.rows[ta.rows.length - 1], k: ta.rows.length };
    else if (ta && tb && ta.rows.length === tb.rows.length && !same(ta.rows, tb.rows)) out.what = { how: 'sort' };
    out.sorted = !!out.list && out.list.rows.length === N && out.list.rows.every((x, k) => !k || x.suf > out.list.rows[k - 1].suf);
    return out;
  }
  if (b.kind === 'bwt') {
    out.L = typeof now === 'string' ? now : '';
    const before = typeof was === 'string' ? was : '';
    const rows = ints(Object.values(b.args).find(ints)) ? Object.values(b.args).find(ints) : idx.rows;
    if (out.L.length > before.length && out.L.startsWith(before)) {
      const r = before.length, p = rows[r];
      out.what = { how: 'row', r, p, c: out.L[r], src: Number.isInteger(p) ? (p - 1 + N) % N : null };
    }
    return out;
  }
  if (b.kind === 'rank') {
    const dicts = (X) => Object.entries(X).filter(([k, v]) => k !== T && isObj(v) && Object.keys(v).length && Object.values(v).every(Number.isInteger));
    const nx = b.own.find((x) => x > i), La = done || nx === undefined ? {} : locAt(F, nx);
    const cA = dicts(La)[0], cB = dicts(L).find(([k]) => cA && k === cA[0]);
    out.counts = cA ? cA[1] : cB ? cB[1] : null;
    out.rank = isObj(now) ? now : {};
    const r0 = isObj(was) ? was : {};
    const newKey = Object.keys(out.rank).find((k) => !(k in r0));
    if (newKey !== undefined) out.what = { how: 'rank', c: newKey, v: out.rank[newKey] };
    else if (cA) {
      const before = cB ? cB[1] : {}, up = Object.keys(cA[1]).find((k) => cA[1][k] !== (before[k] || 0));
      if (up !== undefined) out.what = { how: 'count', c: up, v: cA[1][up], k: Object.values(before).reduce((a, x) => a + x, 0) };
    }
    if (done) out.counts = out.counts || countsOf(idx.L);
    return out;
  }
  // The occurrence table: the cell this line writes, by its line or else by what changed.
  out.occ = isObj(now) ? now : {};
  const occ0 = isObj(was) ? was : {};
  const t = norm(F.s.lines[(F.steps[i].line || 1) - 1] || '');
  const carry = new RegExp(`^${reEsc(T || '?')}\\[(${ID})\\]\\[(${ID})\\+1\\]=${reEsc(T || '?')}\\[\\1\\]\\[\\2\\]$`).exec(t);
  const inc = new RegExp(`^${reEsc(T || '?')}\\[.+\\]\\[(${ID})\\+1\\]\\+=1$`).exec(t);
  if (!done && carry && Number.isInteger(L[carry[2]])) {
    const c = L[carry[1]], col = L[carry[2]] + 1;
    out.what = { how: 'carry', c, col, v: (out.occ[c] || [])[col] };
  } else if (!done && inc && Number.isInteger(L[inc[1]])) {
    const col = L[inc[1]] + 1, c = idx.L[col - 1];
    out.what = { how: 'inc', c, col, v: (out.occ[c] || [])[col] };
  } else if (!done) {
    const fresh = Object.keys(out.occ).find((c) => !(c in occ0));
    if (fresh !== undefined) out.what = { how: 'row', c: fresh };
    else {
      for (const c of Object.keys(out.occ)) {
        const col = (out.occ[c] || []).findIndex((x, k) => x !== (occ0[c] || [])[k]);
        if (col > 0) { out.what = { how: out.occ[c][col] === (occ0[c] || [])[col - 1] ? 'carry' : 'inc', c, col, v: out.occ[c][col] }; break; }
      }
    }
  }
  return out;
}
const countsOf = (L) => { const c = {}; for (const x of [...L].sort(cmp)) c[x] = (c[x] || 0) + 1; return c; };

/* ---------- captions ---------- */

function buildText(F, idx, at, bs) {
  const { b } = at, N = idx.N, nt = idx.truth.nt, w = bs.what;
  if (b.kind === 'sa') {
    if (bs.done) return `Suffix array done: ${escapeHtml(bare(bs.sa, 60))}. Row r of the sorted matrix M starts at text index SA[r].`;
    if (!w && (bs.sa.length || bs.sorted)) return `Read the sorted suffixes top to bottom: row ${bs.sa.length} gets the start index of the next one.`;
    if (!w && bs.list && bs.list.rows.length === N) return `All ${N} suffixes listed, in text order. Next: sort them.`;
    if (!w && bs.list) return `${many(bs.list.rows.length, 'suffix', 'suffixes')} of ${N} listed, in text order. Next: the suffix at ${bs.list.rows.length}.`;
    if (!w) return `${escapeHtml(b.fn)}: list every suffix of ${quote(nt, 32)}. The ${q1('$')} at the end is unique, so no suffix is a prefix of another.`;
    if (w.how === 'append') return `Suffix ${w.p}: ${quote(w.suf, 32)}. ${w.k} of ${N} listed, in text order.`;
    if (w.how === 'sort') return `${bold('Sort')} the suffixes: each row slides to its place. Row r is now the r-th smallest suffix, and the rotation starting there is row r of M.`;
    return `suffix_array[${w.r}] = ${bold(w.p)}: row ${w.r} is the suffix ${quote(nt.slice(w.p), 32)}, which starts at text index ${w.p}.`;
  }
  if (b.kind === 'bwt') {
    if (bs.done) return `BWT done: L = ${bold(quote(bs.L, 40))}. Like every column of M, L is a permutation of the text.`;
    if (!w && bs.L.length) return `Next: row ${bs.L.length}.`;
    if (!w) return `${escapeHtml(b.fn)}: build column L of M from the suffix array. Row r starts at SA[r], so its last character is the one just before that, cyclically. Each row is a suffix plus the wrapped part (dim).`;
    if (w.src === N - 1 && w.p === 0) return `Row ${w.r}: SA[${w.r}] = 0, so p − 1 = −1: Python reads the last character, ${q1('$')} — the cyclic wrap. L[${w.r}] = ${bold(q1(w.c))}.`;
    return `Row ${w.r}: SA[${w.r}] = ${w.p}, so L[${w.r}] = new_text[${w.p} − 1] = new_text[${w.src}] = ${bold(q1(w.c))}.`;
  }
  if (b.kind === 'rank') {
    if (bs.done) return `Rank done: rank[c] is the first row of M that starts with c. Column F is L sorted, so counting is enough: no sort.`;
    const counted = bs.counts ? Object.values(bs.counts).reduce((a, x) => a + x, 0) : 0;
    if (!w && (Object.keys(bs.rank).length || counted === N)) return `Step 2, in sorted order: each character's rows start where the smaller characters' rows end.`;
    if (!w && counted) return `Step 1: next, L[${counted}].`;
    if (!w) return `${escapeHtml(b.fn)}: step 1 counts each character of L (one pass); step 2 turns the counts into a running total.`;
    if (w.how === 'count') return `Step 1: L[${w.k}] = ${q1(w.c)}, so counts[${q1(w.c)}] = ${bold(w.v)}.`;
    return `Step 2: rank[${q1(w.c)}] = ${bold(w.v)}: ${plural(w.v, 'character')} of the text ${w.v === 1 ? 'is' : 'are'} smaller than ${q1(w.c)}, so the rows that start with ${q1(w.c)} begin at row ${w.v} of F.`;
  }
  if (bs.done) return `Occurrences done: occ[c][sp] counts the c's in L above row sp (row sp excluded); occ[c][ep + 1] counts them down to row ep (included). One lookup each.`;
  if (!w && Object.keys(bs.occ).length && Object.values(bs.occ).some((a) => a.some((x) => x > 0))) return `Column by column: occ[c][i + 1] starts as occ[c][i] (carry), then the character at L[i] adds one.`;
  if (!w) return `${escapeHtml(b.fn)}: occ[c][i] = how many c's are in L[0..i), i excluded. ${N + 1} columns: the extra one, i = ${N}, counts all of L.`;
  if (w.how === 'row') return `A row of ${N + 1} zeros for ${q1(w.c)}: one column per row of M, and one more.`;
  if (w.how === 'carry') return `Column ${w.col}: carry the count of ${q1(w.c)} across, occ[${q1(w.c)}][${w.col}] = occ[${q1(w.c)}][${w.col - 1}] = ${h(w.v)}.`;
  return `L[${w.col - 1}] = ${q1(w.c)}, so occ[${q1(w.c)}][${w.col}] goes up by one, to ${bold(h(w.v))}.`;
}

function doneText(F, run) {
  const c = run.calls[0], name = `${escapeHtml(F.s.fn)}(${quote(run.pat, 16)})`;
  if (!run.ix) return `${name}: the pane cannot read its rank and occurrence tables, so this call is not drawn.`;
  if (run.ix.long) return `${name}: the tracer keeps only 100 values of a list, so a text longer than ${MAX} characters is not drawn.`;
  if (c.retAt === Infinity) return run.m ? `${name} stopped with ${bold(escapeHtml(c.exc || 'an error'))}.` : `The empty pattern is ${bold('rejected')}: ${escapeHtml(c.exc || 'an error')}.`;
  const got = Array.isArray(c.ret) && c.ret.every(Number.isInteger) ? c.ret : null;
  if (!got) return `${name} returned ${h(c.ret)}.`;
  const cost = `${plural(stepsAt(run, Infinity), 'step')} and ${plural(lookupsAt(run, Infinity), 'lookup')}; ${run.m > run.ix.text.length ? 'a naive search makes no compare: the pattern is longer than the text' : `a naive search makes ${plural(run.naive.compares, 'compare')}`}`;
  const sorted = [...got].sort((a, b) => a - b);
  const order = got.length > 1 && !same(got, sorted) ? ` (row order; in text order ${sorted.join(', ')})` : '';
  const right = same(sorted, run.naive.at) ? '' : ` But a naive search finds ${escapeHtml(JSON.stringify(run.naive.at))}.`;
  return `${name} ${got.length ? `found ${bold(many(got.length, 'match', 'matches'))} at ${bold(got.join(', '))}${order}` : `found ${bold('no match')}`} with ${cost}.${right}`;
}

function caption(F, at, bs) {
  const { idx, run, it } = at, P = escapeHtml(F.s.P);
  switch (at.phase) {
    case 'start': return idx && idx.calls && idx.calls.length && !idx.long ? `First build the index of ${quote(idx.text, 32)}: the suffix array, the BWT (column L), rank and occurrences. Every search after it reads only these.` : `First: search for ${bold(quote(run.pat))}.`;
    case 'between': return at.next ? `Next: ${escapeHtml(at.next.fn)}().` : 'The index is built.';
    case 'build': return buildText(F, idx, at, bs);
    case 'ready': return idx && !idx.long ? `The index of ${quote(idx.text, 32)} is ready: ${idx.N} sorted rows, SA, L, rank and occ. Each search reads only these, so none of it is built again.` : 'Next: the searches.';
    case 'print': {
      const p = idx.rows[at.row], nt = idx.truth.nt, rot = nt.slice(p) + nt.slice(0, p);
      return `Row ${at.row}: SA[${at.row}] = ${p}, the rotation ${quote(rot, 40)}. F is its first character ${q1(rot[0])}, L its last ${q1(rot[rot.length - 1])}.`;
    }
    case 'after': case 'ret': return doneText(F, run);
    case 'call': return doneText(F, run);
    case 'before': {
      if (!run.ix || run.ix.long || !run.str) return doneText(F, run);
      if (!run.m) return `Next: search for the ${bold('empty')} pattern.`;
      const intro = run.k ? '' : ' The rows from sp to ep always start with the part of the pattern searched so far.';
      const own = run.k || run.ix.calls.length ? '' : ' The pane finds no builder calls: it takes the tables the search gets, reads L off occ, and inverts it to get the text.';
      return `${run.k ? 'Next' : 'First'}: search for ${bold(quote(run.pat))} — ${bold('backward')}, from its last character. Start with every row, sp = 0 to ep = ${run.ix.N - 1}.${intro}${own}`;
    }
    case 'empty': return `The pattern is ${bold('empty')}: every row would match it, so the code rejects it.`;
    case 'init': return run.start && at.i >= run.start.at ? `ep = ${run.start.ep}: nothing is searched yet, so every row matches, sp = ${run.start.sp} to ep = ${run.start.ep}.` : `Search for ${quote(run.pat)} (m = ${run.m}) in ${quote(run.ix.text, 32)}.`;
    case 'pick': {
      if (it.c === undefined) return `${P}[${h(it.i)}]: the next character.`;
      const o = rangeBefore(run, it), k = countIn(run.ix.L, it.c, o);
      const done = it.i < run.m - 1 ? ` after ${quote(run.pat.slice(it.i + 1))}` : '';
      const rest = rangeSize(o) - k;
      return `${P}[${it.i}] = ${bold(q1(it.c))}${done}. Which rows in ${o.sp}..${o.ep} can grow by ${q1(it.c)} on the left? Those with ${q1(it.c)} in column L: ${bold(k)}.${rest > 0 && k ? ` The other ${rest} cannot.` : ''}`;
    }
    case 'absent': return `${q1(it.c)} is ${bold('not in rank')}: no row of M starts with ${q1(it.c)}, so ${quote(run.pat.slice(it.i))} is not in the text. Return [].`;
    case 'sp': {
      const r = it.rule, o = it.old;
      if (!r) return it.off !== undefined ? `occ[${q1(it.c)}][${h(it.off)}] is ${bold('out of range')}: occ has columns 0..${run.ix.N}. The range went wrong on an earlier step.` : `sp = ${h(it.sp2)}.`;
      const diff = it.sp2 !== r.sp ? ` The rule gives ${r.sp}; the code gets ${h(it.sp2)}.` : '';
      return `sp = rank[${q1(it.c)}] + occ[${q1(it.c)}][${o.sp}] = ${r.r} + ${r.osp} = ${bold(r.sp)}: ${r.osp ? many(r.osp, q1(it.c), `${q1(it.c)}s`) : `no ${q1(it.c)}`} in L above row ${o.sp} (excluded), so the first row that grows lands at ${r.sp}.${diff}`;
    }
    case 'ep': {
      const r = it.rule, o = it.old;
      if (!r) return it.off !== undefined ? `occ[${q1(it.c)}][${h(it.off)}] is ${bold('out of range')}: occ has columns 0..${run.ix.N}.` : `ep = ${h(it.ep2)}.`;
      const diff = it.ep2 !== r.ep ? ` The rule gives ${r.ep}; the code gets ${h(it.ep2)}.` : '';
      const why = it.empty ? ` That is above sp = ${h(it.sp2)}: the range is empty.` : ' Each arrow is the LF-mapping: L[row] lands at its row in F.';
      return `ep = rank[${q1(it.c)}] + occ[${q1(it.c)}][${o.ep + 1}] − 1 = ${r.r} + ${r.oep} − 1 = ${bold(r.ep)}: ${r.oep ? many(r.oep, q1(it.c), `${q1(it.c)}s`) : `no ${q1(it.c)}`} in L down to row ${o.ep} (included).${why}${diff}`;
    }
    case 'check': {
      const k = it.ep2 - it.sp2 + 1;
      return `Rows ${it.sp2}..${it.ep2} start with ${quote(run.pat.slice(it.i))}: ${bold(plural(k, 'row'))}.${k === rangeSize(rangeBefore(run, it)) ? ' Every row in the range grew: none was lost.' : ''}`;
    }
    case 'emptied': return `sp = ${it.sp2} > ep = ${it.ep2}: no ${q1(it.c)} in L[${it.old.sp}..${it.old.ep}], so ${quote(run.pat.slice(it.i))} is ${bold('not in the text')}. Return [].`;
    case 'report': {
      const f = run.final;
      if (!f || !Number.isInteger(f.sp)) return `The loop is done.`;
      const k = Math.max(0, f.ep - f.sp + 1), row = reportRow(F, run, at.i);
      const head = `All of ${quote(run.pat)} is searched: rows ${f.sp}..${f.ep}, multiplicity ep − sp + 1 = ${bold(k)}.`;
      if (row === null || row > f.ep) return `${head} The suffix array says where each row starts in the text.`;
      const p = run.ix.rows[row];
      return `${head} Row ${row}: SA[${row}] = ${bold(p)}, a match at text index ${p}.`;
    }
    default: return '';
  }
}

const rangeSize = (o) => (Number.isInteger(o.sp) && Number.isInteger(o.ep) ? Math.max(0, o.ep - o.sp + 1) : 0);
function rangeBefore(run, it) {
  if (it.old) return it.old;
  const k = run.its.indexOf(it), prev = run.its[k - 1];
  return prev && prev.epAt !== undefined ? { sp: prev.sp2, ep: prev.ep2 } : run.start || { sp: 0, ep: run.ix.N - 1 };
}
const countIn = (L, c, o) => [...L.slice(o.sp, o.ep + 1)].filter((x) => x === c).length;

// The row the report loop is at: sp + how many positions it has appended.
function reportRow(F, run, i) {
  const f = run.final, occ = F.s.OCC ? locAt(F, i)[F.s.OCC] : null;
  if (!f || !Number.isInteger(f.sp) || !Array.isArray(occ)) return null;
  return f.sp + occ.length;
}

/* ---------- counters and rules ---------- */

const stepsAt = (run, i) => (run.its || []).filter((y) => y.head <= i).length;
const lookupsAt = (run, i) => (run.its || []).reduce((t, y) => t + (y.spAt <= i ? 2 : 0) + (y.epAt <= i ? 1 : 0), 0);

function rulesOf(F, at, i) {
  const none = (n, text) => ({ n, ok: null, text });
  const idx = at.idx;
  const base = [none(1, 'the suffix array is sorted'), none(2, 'the BWT is column L of M'), none(3, 'rank and occ match the BWT'), none(4, 'each result equals a naive search')];
  if (!idx || idx.long) return base;
  const t = idx.truth, back = (c) => c && c.end <= i;
  if (!idx.calls.length) return [none(1, 'the pane takes the index the search gets'), none(2, 'the BWT is read off occ'), none(3, 'rank and occ: not built here'), rule4(F, at, i)];
  const one = !idx.sa ? none(1, 'the suffix array: not built here') : !back(idx.sa) ? base[0]
    : same(idx.sa.ret, t.sa) ? { n: 1, ok: true, text: 'the suffix array is sorted' } : { n: 1, ok: false, text: `suffix_array is ${bare(idx.sa.ret, 30)}, sorting gives ${bare(t.sa, 30)}` };
  const two = !idx.bwt ? none(2, 'the BWT: not built here') : !back(idx.bwt) ? base[1]
    : idx.bwt.ret === t.L ? { n: 2, ok: true, text: 'the BWT is column L of M' } : { n: 2, ok: false, text: `the BWT is "${bare(idx.bwt.ret, 30)}", column L of M is "${bare(t.L, 30)}"` };
  const L = typeof idx.bwt?.ret === 'string' ? idx.bwt.ret : t.L, wrong = [];
  let judged = 0;
  if (back(idx.rank)) { judged++; if (!sameMap(idx.rank.ret, rankOf(L))) wrong.push('rank'); }
  if (back(idx.occ)) { judged++; if (!sameMap(idx.occ.ret, occOf(L))) wrong.push('occ'); }
  const three = !judged ? base[2] : wrong.length ? { n: 3, ok: false, text: `${wrong.join(' and ')} ${wrong.length > 1 ? 'do' : 'does'} not match the BWT` } : { n: 3, ok: true, text: judged === 2 ? 'rank and occ match the BWT' : 'rank and occ match the BWT so far' };
  return [one, two, three, rule4(F, at, i)];
}

function rule4(F, at, i) {
  const run = at.run, none = { n: 4, ok: null, text: 'each result equals a naive search' };
  if (!run || !run.naive || at.phase === 'start' || at.phase === 'build' || at.phase === 'between' || at.phase === 'ready') return none;
  const c = run.calls[0];
  // A search that raised on a real pattern did not find what a naive search finds.
  if (c.retAt === Infinity && c.exc && run.m && (c.end <= i || i === F.steps.length - 1)) return { n: 4, ok: false, text: `raised ${c.exc}, a naive search finds ${JSON.stringify(run.naive.at)}` };
  if (c.retAt > i || c.retAt === Infinity || !Array.isArray(c.ret)) return none;
  const got = [...c.ret].sort((a, b) => a - b);
  return same(got, run.naive.at) ? { n: 4, ok: true, text: 'the result equals a naive search' } : { n: 4, ok: false, text: `returned ${bare(c.ret, 30)}, a naive search finds ${JSON.stringify(run.naive.at)}` };
}

/* ---------- what the stage shows ---------- */

// The board: new_text above the matrix M; the rows, ranges, marks and arrows (Q2, Q10-Q19).
function boardOf(idx) {
  const N = idx.N;
  return {
    N, nt: idx.truth.nt, cut: N > FULL, rows: [], wrap: true, L: idx.L,
    range: null, old: null, marks: {}, pre: null, lf: [], blocks: null,
    rowTags: {}, lTags: {}, saTags: {}, ntTags: {}, ntArrow: null, under: [],
  };
}
const sortedRows = (idx, bd, saShown = idx.N) => { bd.rows = idx.rows.map((p, r) => ({ key: p, r, sa: r < saShown ? p : null })); };
const tag = (map, k, t) => { (map[k] || (map[k] = [])).push(t); };

function buildStage(F, idx, at, bs) {
  const bd = boardOf(idx), N = idx.N, b = at.b;
  const kinds = idx.calls.filter((c) => c.end <= at.i).map((c) => c.kind);
  const st = { stage: 'build', board: bd, rank: null, occ: null, counts: null };
  const haveL = kinds.includes('bwt') || b.kind === 'rank' || b.kind === 'occ';
  bd.Lshown = haveL ? N : 0;
  if (b.kind === 'sa' && !bs.done) {
    bd.wrap = false;
    if (bs.sa.length || (bs.list && bs.sorted)) sortedRows(idx, bd, bs.sa.length);
    else if (bs.list) bd.rows = bs.list.rows.map((x, r) => ({ key: x.p, r, sa: null }));
    const w = bs.what;
    if (w && w.how === 'append') { tag(bd.rowTags, bd.rows.length - 1, 'new'); for (let k = w.p; k < N; k++) tag(bd.ntTags, k, 'suf'); tag(bd.ntTags, w.p, 'start'); }
    if (w && w.how === 'sort') bd.rows.forEach((_, r) => tag(bd.rowTags, r, 'moved'));
    if (w && w.how === 'fill') { tag(bd.saTags, w.r, 'write'); tag(bd.rowTags, w.r, 'cur'); for (let k = w.p; k < N; k++) tag(bd.ntTags, k, 'suf'); tag(bd.ntTags, w.p, 'start'); }
    return st;
  }
  sortedRows(idx, bd);
  if (b.kind === 'sa') { bd.wrap = false; return st; }
  if (b.kind === 'bwt' && !bs.done) {
    bd.Lshown = bs.L.length;
    bd.Lpart = bs.L;
    const w = bs.what;
    if (w) {
      tag(bd.rowTags, w.r, 'cur');
      tag(bd.lTags, w.r, 'write');
      if (w.src !== null) { tag(bd.ntTags, w.p, 'start'); tag(bd.ntTags, w.src, 'src'); bd.ntArrow = { from: w.src, row: w.r, wrap: w.p === 0 }; }
    } else if (bs.L.length < N) tag(bd.rowTags, bs.L.length, 'next');
    return st;
  }
  if (b.kind === 'rank') {
    const w = bs.what;
    st.counts = bs.counts ? { order: Object.keys(bs.counts).sort(cmp), vals: bs.counts, write: w && w.how === 'count' ? w.c : null } : null;
    st.rank = { order: Object.keys(bs.rank).sort(cmp), vals: bs.rank, write: w && w.how === 'rank' ? w.c : null };
    if (w && w.how === 'count') { tag(bd.lTags, w.k, 'read'); }
    const keys = Object.keys(bs.rank).sort(cmp), cnt = countsOf(idx.L);
    bd.blocks = keys.map((c) => ({ c, from: bs.rank[c], to: bs.rank[c] + (cnt[c] || 1) - 1, now: w && w.how === 'rank' && w.c === c }));
    bd.fShown = true;
    return st;
  }
  st.rank = tableOfRank(idx.rank ? idx.rank.ret : idx.R);
  if (b.kind === 'bwt') return st;
  const w = bs.what;
  st.occ = { order: Object.keys(bs.occ).sort(cmp), N, table: bs.occ, L: idx.L, marks: [] };
  if (w && (w.how === 'carry' || w.how === 'inc')) {
    st.occ.marks.push({ c: w.c, col: w.col, how: 'write' });
    if (w.how === 'carry') st.occ.marks.push({ c: w.c, col: w.col - 1, how: 'from' });
    else { st.occ.src = w.col - 1; tag(bd.lTags, w.col - 1, 'read'); }
  }
  if (w && w.how === 'row') st.occ.newRow = w.c;
  return st;
}
const tableOfRank = (R) => (isObj(R) ? { order: Object.keys(R).sort(cmp), vals: R } : null);

function searchStage(F, at, i) {
  const { idx, run, it } = at, bd = boardOf(idx), m = run.m;
  sortedRows(idx, bd);
  bd.Lshown = idx.N;
  bd.fShown = true;
  const st = { stage: 'search', board: bd, rank: tableOfRank(idx.R), occ: { order: Object.keys(idx.O).sort(cmp), N: idx.N, table: idx.O, L: idx.L, marks: [] }, pattern: { text: run.pat, done: [], cur: null } };
  // The characters searched: every iteration whose ep line has run.
  st.pattern.done = run.its.filter((y) => y.epAt !== undefined && y.epAt < i).map((y) => y.i);
  if (it) st.pattern.cur = it.i;
  const range = (o, more = {}) => (o && Number.isInteger(o.sp) && Number.isInteger(o.ep) ? { sp: o.sp, ep: o.ep, ...more } : null);
  const searched = st.pattern.done.length;
  if (at.phase === 'before') { bd.range = range({ sp: 0, ep: idx.N - 1 }); return st; }
  if (at.phase === 'init' || at.phase === 'empty') { if (run.start && i >= run.start.at) bd.range = range(run.start); return st; }
  if (it) {
    const o = rangeBefore(run, it);
    const cRows = [];
    for (let r = o.sp; r <= o.ep; r++) if (idx.L[r] === it.c) cRows.push(r);
    const live = ['pick', 'sp', 'ep'].includes(at.phase);
    if (live) {
      for (let r = o.sp; r <= o.ep; r++) tag(bd.lTags, r, idx.L[r] === it.c ? 'c' : 'dim');
      st.rank.read = it.c;
    }
    if (at.phase === 'pick') { bd.range = range(o); bd.pre = searched ? { len: searched } : null; }
    // A failure: the character red, the old slice of L outlined: no c in it (Q17).
    if (at.phase === 'absent' || at.phase === 'emptied') { st.pattern.bad = it.i; for (let r = o.sp; r <= o.ep; r++) tag(bd.lTags, r, 'noc'); }
    if (at.phase === 'absent') { bd.old = range(o, { dashed: true }); st.rank.ghost = it.c; st.card = { absent: true, c: it.c }; }
    if (at.phase === 'sp' || at.phase === 'ep') {
      bd.old = range(o, { dashed: true });
      bd.marks.sp2 = it.sp2;
      st.card = cardOf(run, it, at.phase);
      if (it.rule) st.occ.marks.push({ c: it.c, col: o.sp, how: 'read', lab: 'sp' });
      st.occ.cols = { [o.sp]: 'sp' };
      if (at.phase === 'ep') {
        bd.marks.ep2 = it.ep2;
        if (it.rule) st.occ.marks.push({ c: it.c, col: o.ep + 1, how: 'read', lab: 'ep+1' });
        st.occ.cols[o.ep + 1] = st.occ.cols[o.ep + 1] ? 'sp · ep+1' : 'ep+1';
        if (!it.empty) { bd.range = range({ sp: it.sp2, ep: it.ep2 }); bd.pre = { len: searched + 1 }; }
        else bd.marks.bad = true;
        const R = idx.R[it.c], O = idx.O[it.c];
        if (Number.isInteger(R) && O) bd.lf = cRows.map((r) => ({ from: r, to: R + O[r] }));
      } else bd.range = null;
      if (at.phase === 'sp') bd.pre = searched ? { len: searched, on: o } : null;
    }
    if (at.phase === 'check') { bd.range = range({ sp: it.sp2, ep: it.ep2 }); bd.pre = { len: searched }; }
    if (at.phase === 'emptied') { bd.old = range(o, { dashed: true }); bd.marks = { sp2: it.sp2, ep2: it.ep2, bad: true }; st.card = cardOf(run, it, 'ep'); }
    return st;
  }
  // The report, and after: the final range, the rows reported, the matches in the text.
  const f = run.final;
  if (f && Number.isInteger(f.sp) && f.sp <= f.ep) { bd.range = range(f); bd.pre = { len: searched }; }
  const ended = at.phase === 'ret' || at.phase === 'after' || at.phase === 'print';
  const row = ended ? Infinity : reportRow(F, run, i);
  if (f && Number.isInteger(f.sp) && row !== null) {
    for (let r = f.sp; r <= f.ep && r < row; r++) {
      tag(bd.saTags, r, 'rep');
      const p = idx.rows[r];
      bd.under.push({ a: p, b: p + m - 1, now: false });
    }
    if (!ended && row <= f.ep) { tag(bd.saTags, row, 'now'); tag(bd.rowTags, row, 'cur'); const p = idx.rows[row]; bd.under.push({ a: p, b: p + m - 1, now: true }); }
  }
  if (f && Number.isInteger(f.sp)) st.card = { report: true, sp: f.sp, ep: f.ep, k: Math.max(0, f.ep - f.sp + 1) };
  return st;
}

function cardOf(run, it, show) {
  const r = it.rule;
  return r ? { c: it.c, i: it.i, show, ...r, old: it.old, sp2: it.sp2, ep2: it.ep2, empty: it.empty } : null;
}

// What sp, ep and i hold once the line at this step has run.
function ptrOf(at) {
  const { run, it, phase } = at;
  if (!run || !run.its) return null;
  if (it) {
    const o = rangeBefore(run, it);
    if (phase === 'sp') return { sp: it.sp2, ep: o.ep, i: it.i };
    if (phase === 'ep' || phase === 'check' || phase === 'emptied') return { sp: it.sp2, ep: it.ep2, i: it.i };
    return { sp: o.sp, ep: o.ep, i: it.i };
  }
  if (['report', 'ret', 'after'].includes(phase) && run.final) return { sp: run.final.sp, ep: run.final.ep };
  if (phase === 'init' && run.start && at.i >= run.start.at) return { sp: run.start.sp, ep: run.start.ep };
  return null;
}

// All the pane draws for step i.
export function frameAt(F, i) {
  const at = { ...placeOf(F, i), i };
  const { idx, run } = at;
  const live = idx && !idx.long && idx.truth;
  let stage = { stage: 'none' }, bs = null;
  if (live && at.phase === 'build') { bs = buildStep(F, idx, at.b, i); stage = buildStage(F, idx, at, bs); }
  else if (live && at.phase === 'between') {
    const prev = idx.calls.filter((c) => c.end <= i).pop();
    if (prev) { const b = prev; bs = buildStep(F, idx, b, b.end); stage = buildStage(F, idx, { ...at, b }, bs); }
  } else if (live && (at.phase === 'ready' || at.phase === 'print')) {
    const bd = boardOf(idx);
    sortedRows(idx, bd);
    bd.Lshown = idx.N;
    bd.fShown = true;
    if (at.phase === 'print') tag(bd.rowTags, at.row, 'print');
    stage = { stage: 'ready', board: bd, rank: tableOfRank(idx.R), occ: { order: Object.keys(idx.O).sort(cmp), N: idx.N, table: idx.O, L: idx.L, marks: [] } };
  } else if (live && at.phase === 'start' && idx.calls.length) {
    stage = { stage: 'build', board: { ...boardOf(idx), rows: [] } };
  } else if (live && run && run.str && run.ix === idx && at.phase !== 'call') stage = searchStage(F, at, i);
  const search = run && ['before', 'init', 'empty', 'pick', 'absent', 'sp', 'ep', 'check', 'emptied', 'report', 'ret', 'after'].includes(at.phase);
  return {
    phase: at.phase, fn: F.s.fn, P: F.s.P, run, idx, kind: at.b ? at.b.kind : null,
    caption: caption(F, at, bs),
    rules: rulesOf(F, at, i),
    banner: bannerOf(F, i),
    ...stage,
    ptr: search ? ptrOf(at) : null,
    it: at.it || null,
    steps: search && run.its ? stepsAt(run, at.phase === 'after' || at.phase === 'ret' ? Infinity : i) : 0,
    lookups: search && run.its ? lookupsAt(run, at.phase === 'after' || at.phase === 'ret' ? Infinity : i) : 0,
    naive: search && run.naive ? run.naive.compares : null,
    mult: search && run.final && Number.isInteger(run.final.sp) && ['report', 'ret', 'after'].includes(at.phase) ? Math.max(0, run.final.ep - run.final.sp + 1) : null,
    strip: { label: 'calls', cells: stripOf(F, at, i) },
    fit: F.fit,
  };
}

// The banner of a trace that ends inside a search: what it raised.
function bannerOf(F, i) {
  if (i < F.steps.length - 1) return null;
  const ids = new Set((F.steps[i].stack || []).map((f) => f.id));
  const run = F.runs.find((r) => ids.has(r.calls[0].id) && r.calls[0].exc);
  return run ? `${F.s.fn}() raised ${run.calls[0].exc}.` : null;
}

// The strip: a cell for each index built, then one per search (Q5, Q20).
function stripOf(F, at, i) {
  const cells = [];
  const runAt = placeAt(F, i).run;
  for (const idx of F.builds) {
    const state = i >= idx.first && i <= idx.last ? 'now' : idx.first > i ? 'wait' : 'taken';
    const r = rulesOf(F, { idx, phase: 'build' }, Infinity).slice(0, 3);
    cells.push({ text: 'index', sub: state === 'now' ? '…' : `"${bare(idx.text, 8)}"`, state: state === 'taken' && r.some((x) => x.ok === false) ? 'bad' : state, step: idx.first, title: `build the index of "${bare(idx.text, 30)}"` });
  }
  const building = F.builds.some((idx) => i >= idx.first && i <= idx.last) || i < F.first;
  for (const run of F.runs) {
    const c = run.calls[0], ret = Array.isArray(c.ret) ? c.ret : null, bad = c.retAt === Infinity;
    const wrong = run.naive && ret && !same([...ret].sort((a, b) => a - b), run.naive.at);
    const state = !building && run === runAt && run.end >= i && run.first <= i + 1 ? 'now' : run.first > i ? 'wait' : wrong || (bad && run.m) ? 'bad' : 'taken';
    cells.push({
      text: `"${bare(run.pat, 10)}"`, step: run.first, state,
      sub: state === 'now' || state === 'wait' ? '…' : bad ? (run.m ? 'error' : 'rejected') : !run.ix || run.ix.long ? 'not drawn' : ret ? (ret.length ? `at ${bare(ret.join(','), 12)}` : 'none') : '?',
      title: `${F.s.fn}("${bare(run.pat, 20)}")${bad ? `: ${c.exc || 'error'}` : ret ? ` → [${ret.join(', ')}]` : ''}`,
    });
  }
  return cells;
}
