/* ═══════════════ Coin change facts (pure — no DOM, no state) ═══════════════
   2026-12-03 coin change design. Reads the running code once (scan) and the
   tracer's per-step snapshots (analyse) for bottom-up "fewest coins" DP: a
   table T = [INF] * (target + 1) with T[0] = 0, filled by two nested loops
   (amount outer: for v … for c in coins; or coin outer: for c in coins … for v
   in range(c, target + 1)) from the candidate T[v - c] + 1, written either
   through `if candidate < T[v]` (optionally recording the coin, L[v] = c) or
   by T[v] = min(T[v], 1 + T[v - c]). An optional `while v > 0` walk back
   collects the coins. INF may be float("inf") / math.inf or a sentinel such
   as amount + 1. Frames follow dpFacts.js. */

import { ID, codeLines, blockOf, defsOf } from '../kits/sortFacts.js';

export const NEEDS = 'No coin change table found — needs dp = [INF] * (target + 1) with dp[0] = 0, filled by for v in range(1, target + 1): for c in coins: … dp[v - c] + 1 (or the coin loop outside), bottom-up. Memoised recursion is not drawn here.';

const plural = (k, w) => `${k} ${w}${k === 1 ? '' : 's'}`;

export function scan(code) {
  const lines = codeLines(code);
  const L = (k) => lines[k - 1];
  const CAND = new RegExp(`(?:(${ID})\\s*\\[\\s*(${ID})\\s*-\\s*(${ID})\\s*\\]\\s*\\+\\s*1\\b|\\b1\\s*\\+\\s*(${ID})\\s*\\[\\s*(${ID})\\s*-\\s*(${ID})\\s*\\])`);
  const candLine = lines.findIndex((t) => CAND.test(t)) + 1;
  if (!candLine) return null;
  const m = CAND.exec(L(candLine));
  const [T, V, C] = m[1] ? [m[1], m[2], m[3]] : [m[4], m[5], m[6]];
  const def = defsOf(lines).filter((d) => d.body.includes(candLine)).pop();
  if (!def) return null;
  const body = def.body;
  const find = (re) => body.find((ln) => re.test(L(ln))) ?? null;
  const INIT = new RegExp(`^\\s*${T}\\s*=\\s*(?:\\[\\s*(.+?)\\s*\\]\\s*\\*\\s*\\(\\s*(${ID})\\s*\\+\\s*1\\s*\\)|\\[\\s*(.+?)\\s+for\\s+${ID}\\s+in\\s+range\\s*\\(\\s*(${ID})\\s*\\+\\s*1\\s*\\)\\s*\\])\\s*$`);
  const initLine = find(INIT);
  if (!initLine) return null;
  const im = INIT.exec(L(initLine));
  const S = (im[1] ?? im[3]).trim(), X = im[2] ?? im[4];
  const vLoop = find(new RegExp(`^\\s*for\\s+${V}\\s+in\\s+range\\s*\\(`));
  const cm = body.map((ln) => [ln, new RegExp(`^\\s*for\\s+${C}\\s+in\\s+(${ID})\\s*:\\s*$`).exec(L(ln))]).find(([, x]) => x);
  if (!vLoop || !cm) return null;
  const [cLoop, [, COINS]] = cm;
  const order = vLoop < cLoop ? 'amount' : 'coin';
  const [outer, inner] = order === 'amount' ? [vLoop, cLoop] : [cLoop, vLoop];
  if (!blockOf(lines, outer).includes(inner)) return null;
  const innerBody = new Set(blockOf(lines, inner));
  const outerBlock = new Set([outer, ...blockOf(lines, outer)]);
  if (!innerBody.has(candLine)) return null;
  const inIn = (re) => [...innerBody].find((ln) => re.test(L(ln))) ?? null;
  const writeLine = inIn(new RegExp(`^\\s*${T}\\s*\\[\\s*${V}\\s*\\]\\s*=(?!=)`));
  if (!writeLine) return null;
  const shape = writeLine === candLine ? 'min' : 'if';
  const cv = new RegExp(`^\\s*(${ID})\\s*=\\s*`).exec(L(candLine));
  const candVar = shape === 'if' && cv && cv[1] !== T ? cv[1] : null;
  const improveLine = shape === 'if' ? inIn(new RegExp(`^\\s*if\\b.*(<=|<|>=|>).*${T}\\s*\\[\\s*${V}\\s*\\]`)) : null;
  const iop = improveLine && /(<=|<|>=|>)/.exec(L(improveLine).replace(new RegExp(`${T}\\s*\\[\\s*${V}\\s*\\]`), ''))[1];
  const guardLine = inIn(new RegExp(`^\\s*if\\s+(?:${C}\\s*(?:>|<=)\\s*${V}|${V}\\s*(?:>=|<)\\s*${C}|${V}\\s*-\\s*${C}\\s*(?:>=|<)\\s*0)\\s*:`));
  const rangeGuard = order === 'coin' && new RegExp(`range\\s*\\(\\s*${C}\\s*,`).test(L(vLoop));
  const lm = [...innerBody].map((ln) => [ln, new RegExp(`^\\s*(${ID})\\s*\\[\\s*${V}\\s*\\]\\s*=\\s*${C}\\s*$`).exec(L(ln))]).find(([, x]) => x);
  const baseLine = find(new RegExp(`^\\s*${T}\\s*\\[\\s*0\\s*\\]\\s*=`));
  const lInitLine = lm ? find(new RegExp(`^\\s*${lm[1][1]}\\s*=\\s*\\[`)) : null;
  const sc = {
    fn: def.fn, T, V, C, X, S, COINS, order, outer, inner, outerBlock, innerBody,
    initLine, lInitLine, baseLine, candLine, candVar, shape, writeLine, improveLine, op: iop === '<=' || iop === '>=' ? '<=' : '<',
    guardLine, guarded: !!guardLine || rangeGuard, L: lm ? lm[1][1] : null, lastLine: lm ? lm[0] : null,
    sentinel: /inf/i.test(S) ? 'inf' : /^0+$/.test(S) ? 'zero' : 'number',
    checkLine: find(new RegExp(`${T}\\s*\\[\\s*${X}\\s*\\]\\s*(?:==|!=|>=|>|<)`)),
  };
  // The walk back: while W > 0: U.append(L[W]); W -= L[W]
  if (sc.L) {
    const wl = body.map((ln) => [ln, /^\s*while\s+([A-Za-z_]\w*)\s*>\s*0\s*:\s*$/.exec(L(ln))]).find(([ln, x]) => x && !outerBlock.has(ln));
    if (wl) {
      const W = wl[1][1];
      sc.W = W; sc.walkLine = wl[0];
      const ap = find(new RegExp(`^\\s*(${ID})\\.append\\s*\\(\\s*${sc.L}\\s*\\[\\s*${W}\\s*\\]\\s*\\)`));
      if (ap) { sc.appendLine = ap; sc.U = new RegExp(`^\\s*(${ID})`).exec(L(ap))[1]; }
      sc.stepLine = find(new RegExp(`^\\s*${W}\\s*-=`));
    }
  }
  return sc;
}

export const legend = (s) => [
  ['cur', 'cell being filled'],
  ['src', s && s.order === 'coin' ? 'v − c: the cell it builds on' : 'v − c: the smaller amount it builds on'],
  ['win', 'just improved'],
  ['inf', '∞: cannot be made'],
  ['unset', 'not filled yet'],
  ['walk', 'walk back'],
  ['diff', 'greedy differs'],
];

// Fewest coins per amount (the reference answer) and greedy's count.
function solve(coins, X) {
  const best = Array(X + 1).fill(Infinity);
  best[0] = 0;
  for (let v = 1; v <= X; v++) for (const c of coins) if (c > 0 && c <= v && best[v - c] + 1 < best[v]) best[v] = best[v - c] + 1;
  return best;
}
function greedy(coins, v) {
  let k = 0;
  for (const c of [...coins].filter((c) => c > 0).sort((a, b) => b - a)) while (c <= v) { v -= c; k++; }
  return v === 0 ? k : null;
}
const gcd = (a, b) => (b ? gcd(b, a % b) : Math.abs(a));

// One frame per step (null outside the table's function). Besides the
// contract fields: call, calls, phase, v, c, outcome, totals { checks,
// tooBig, candidates, improves, ties }, table (raw numbers, Infinity for ∞),
// answer, picked (read by the sim).
export function analyse(steps, s) {
  const callIds = [];
  for (const st of steps) for (const fr of (st && st.stack) || []) if (fr.fn === s.fn && !callIds.includes(fr.id)) callIds.push(fr.id);
  let cur = null, prev = null;

  const fresh = (id) => ({
    id, k: callIds.indexOf(id) + 1, sent: null, attempt: null, vs: null, why: {}, ladder: [], passCoin: null, passBefore: null,
    firstPassDone: false, maxV: 0, walk: [], walkCoins: [], walkFrom: null, done: false, baseWarned: false, wrapWarned: false,
    tot: { checks: 0, tooBig: 0, candidates: 0, improves: 0, ties: 0 }, outcomes: new Map(), passChanged: [],
  });

  return steps.map((st, idx) => {
    const stack = (st && st.stack) || [];
    const top = stack[stack.length - 1] || {};
    const loc = (st && st.locals) || {};
    const T = loc[s.T];
    if (top.fn !== s.fn || !Array.isArray(T)) return null;
    if (!cur || cur.id !== top.id) { cur = fresh(top.id); prev = null; }
    const g = cur;
    const before = steps[idx - 1];
    const ran = before && (before.stack || []).at(-1)?.id === top.id ? before.line : null;
    const n = T.length, X = n - 1;
    const coins = Array.isArray(loc[s.COINS]) ? loc[s.COINS] : [];
    const Lt = s.L && Array.isArray(loc[s.L]) ? loc[s.L] : null;
    const v = loc[s.V], c = loc[s.C];
    const inFill = s.outerBlock.has(st.line);
    if (inFill) g.started = true;
    if (g.started && !inFill) g.ended = true;
    if (g.sent == null && (ran === s.initLine || st.line !== s.initLine)) g.sent = s.sentinel === 'inf' ? Infinity : T[n - 1];
    const num = (x) => (x === 'inf' || x === 'Infinity' ? Infinity : x === '-inf' ? -Infinity : x);
    const isInf = (x) => { x = num(x); return x === Infinity || (s.sentinel === 'number' && typeof x === 'number' && typeof g.sent === 'number' && x >= g.sent); };
    const show = (x) => (isInf(x) ? '∞' : x == null ? '·' : String(num(x)));
    const tab = T.map((x) => (isInf(x) ? Infinity : num(x)));
    const ref = coins.length ? solve(coins, X) : null;
    const At = (k) => `${s.T}[${k}]`;

    let event = 'loop', warn = '', note = '', writes = [], strike = null, outcome = null;
    const rets = new Set((st.ret || []).map((r) => r.id));

    // ── A new (v, c) attempt inside the inner loop ──
    if (s.innerBody.has(st.line) && Number.isInteger(v) && Number.isInteger(c) && (!g.attempt || g.attempt.v !== v || g.attempt.c !== c)) {
      g.attempt = { v, c, src: v - c, outcome: null, cand: null, guarded: false };
      g.tot.checks++;
      if (s.order === 'amount' && (!g.vs || g.vs.v !== v)) g.vs = { v, terms: [], done: false };
      if (s.order === 'coin') g.vs = { v, terms: [], done: false, old: tab[v] };
      if (v > g.maxV) g.maxV = v;
      if (!g.baseWarned && tab[0] !== 0) {
        g.baseWarned = true;
        warn = `${At(0)} is ${show(T[0])}, not 0: every answer is built on the base case "0 coins make 0", so the whole table comes out wrong`;
      }
    }
    const a = g.attempt;
    const term = (o) => { if (g.vs && !g.vs.terms.some((t) => t.c === o.c)) g.vs.terms.push(o); };

    // Too big: the guard ran and skipped this coin (or, unguarded, c > v).
    if (a && s.guardLine && ran === s.guardLine && a.v === v && a.c === c && c > v) {
      a.outcome = 'too big'; g.tot.tooBig++; event = 'too-big';
      term({ c, skip: true });
    } else if (a && s.guardLine && st.line === s.guardLine && a.v === v && a.c === c) event = 'try';

    // The candidate: T[v - c] + 1.
    if (a && ran === s.candLine && a.v === v && a.c === c && !a.cand) {
      const src = v - c, wrap = src < 0, si = wrap ? src + n : src;
      const pt = prev ? prev.table : tab;
      const srcVal = isIdx(si, n) ? (s.shape === 'min' ? pt[si] : tab[si]) : Infinity;
      const cand = srcVal + 1;
      const old = s.shape === 'min' ? pt[v] : tab[v];
      a.cand = cand; a.srcIdx = si; a.wrap = wrap; a.old = old;
      g.tot.candidates++;
      a.outcome = srcVal === Infinity ? 'no help' : cand < old ? 'improves' : cand === old ? 'tie' : 'worse';
      if (a.outcome === 'improves') g.tot.improves++;
      if (a.outcome === 'tie') g.tot.ties++;
      event = s.shape === 'min' ? 'update' : 'candidate';
      term({ c, src, si, val: srcVal, cand, wrap });
      if (wrap) {
        warn = `${s.V} − ${s.C} = ${v} − ${c} = ${src} is negative: Python reads ${At(src)} as ${At(si)}, the end of the list — check ${s.C} <= ${s.V} first`;
        g.wrapWarned = true;
      }
      if (s.shape === 'min' && tab[v] !== old) { writes = [v]; strike = { idx: v, old: show(old) }; }
    }
    if (a && st.line === s.candLine && a.v === v && a.c === c && a.cand == null && event === 'loop') event = 'fits';
    if (a && s.improveLine && ran === s.improveLine && a.v === v && a.c === c && a.cand != null) event = 'compare';
    if (a && s.shape === 'if' && ran === s.writeLine && a.v === v && a.c === c && prev) {
      event = 'write'; writes = [v]; strike = { idx: v, old: show(prev.table[v]) };
      if (a.outcome === 'tie' && s.op === '<=') note = `<= overwrites on a tie: ${s.L ? `${s.L}[${v}] becomes the later coin ${c}` : 'the later coin wins'} — still the fewest coins`;
    }
    if (a && s.lastLine && ran === s.lastLine && a.v === v && a.c === c) event = 'last';

    // Cell / pass boundaries.
    if (s.order === 'amount' && ran === s.outer && Number.isInteger(v) && st.line !== s.outer) {
      event = 'v-start';
      if (!g.vs || g.vs.v !== v) g.vs = { v, terms: [], done: false };
    }
    if (s.order === 'amount' && g.vs && !g.vs.done && (st.line === s.outer || !inFill) && ran !== s.outer) {
      g.vs.done = true; event = 'v-done';
    }
    if (s.order === 'coin' && ran === s.outer && Number.isInteger(c) && g.passCoin !== c) {
      if (g.passCoin != null) g.firstPassDone = true;
      g.passCoin = c; g.passBefore = [...tab]; g.passChanged = []; event = 'pass-start';
      if (!g.ladder.length) g.ladder.push({ label: 'start', values: tab.map(show), tags: {} });
    }
    if (s.order === 'coin' && g.passCoin != null && g.passBefore && (st.line === s.outer || !inFill) && ran !== s.outer && event === 'loop') {
      const changed = tab.flatMap((x, k) => (x !== g.passBefore[k] ? [k] : []));
      g.ladder.push({ label: `after ${g.passCoin}`, values: tab.map(show), tags: Object.fromEntries(changed.map((k) => [k, ['diff']])) });
      g.passChanged = changed; g.passBefore = null; event = 'pass-done';
      if (!inFill) g.firstPassDone = true;
    }
    if (ran === s.initLine) event = 'init';
    if (s.baseLine && ran === s.baseLine) { event = 'base'; writes = [0]; }
    if (s.lInitLine && ran === s.lInitLine) event = 'init-last';
    if (ran === s.baseLine || (g.started && !s.baseLine)) g.based = true;

    // After the loops: the check, the walk back.
    if (!inFill && s.checkLine && st.line === s.checkLine) event = 'check';
    if (s.walkLine && !inFill) {
      const w = loc[s.W];
      if (st.line === s.walkLine && Number.isInteger(w)) {
        event = 'walk';
        if (!g.walk.length || g.walk.at(-1) !== w) g.walk.push(w);
      }
      if (s.appendLine && ran === s.appendLine) event = 'pick';
      if (s.stepLine && ran === s.stepLine && Number.isInteger(w)) { event = 'step'; if (g.walk.at(-1) !== w) g.walk.push(w); }
    }
    if (rets.has(g.id)) { event = 'done'; g.done = true; }

    // Freeze a finished cell's recurrence.
    const workOf = (vs) => {
      if (!vs) return null;
      const out = [];
      if (s.order === 'coin') {
        const t = vs.terms[0];
        if (!t) return null;
        out.push({ text: `${At(vs.v)} = min(${At(vs.v)}=${show(vs.old)}, ` });
        out.push({ text: `${At(t.si ?? t.src)} + 1 = ${show(t.cand)}`, cls: t.val === Infinity ? 'inf' : t.cand < vs.old ? 'best' : undefined });
        out.push({ text: `) = ${show(tab[vs.v])}` });
        return out;
      }
      out.push({ text: `${At(vs.v)} = 1 + min(` });
      const live = vs.terms.filter((t) => !t.skip && t.val !== Infinity);
      const best = live.length ? Math.min(...live.map((t) => t.val)) : null;
      vs.terms.forEach((t, k) => {
        if (k) out.push({ text: ', ' });
        if (t.skip) out.push({ text: `${t.c} too big`, cls: 'skip' });
        else out.push({ text: `${At(t.si)}=${show(t.val)}`, cls: t.val === Infinity ? 'inf' : t.val === best ? 'best' : undefined });
      });
      const all = vs.done || vs.terms.length >= coins.length;
      out.push({ text: all ? `) = ${show(tab[vs.v])}` : ', …)', cls: all ? undefined : 'muted' });
      if (!all && !vs.terms.length) out[out.length - 1].text = '…)';
      return out;
    };
    if (g.vs && (g.vs.done || s.order === 'coin') && (event === 'v-done' || (s.order === 'coin' && a && a.cand != null))) g.why[g.vs.v] = workOf(g.vs);

    // ── The frame ──
    const visited = (k) => (k === 0 ? g.based : g.ended || (g.started && (s.order === 'amount' ? (g.vs ? k <= g.vs.v : false) : g.firstPassDone || k <= g.maxV)));
    const f = {
      name: s.T, event, call: g.k, calls: callIds.length, phase: inFill ? 'fill' : g.done ? 'done' : 'after',
      v: inFill ? v : null, c: inFill ? c : null, outcome: a && a.v === v && a.c === c ? a.outcome : null, totals: { ...g.tot }, table: tab,
      values: T.map(show), subs: T.map((_, k) => (Lt && Lt[k] != null && k > 0 ? `+${Lt[k]}` : '')),
      tone: '', warn, note, writes, strike, flashes: [],
    };
    if (ran === s.initLine) f.writes = [];

    // Tags.
    f.tags = {};
    const add = (k, t) => { if (isIdx(k, n)) (f.tags[k] || (f.tags[k] = [])).push(t); };
    for (let k = 0; k < n; k++) {
      if (!visited(k)) add(k, 'unset');
      else if (tab[k] === Infinity) add(k, 'inf');
    }
    const live = inFill && a && a.v === v && a.c === c && st.line !== s.outer && st.line !== s.inner;
    if (inFill && g.vs) add(g.vs.v, 'cur');
    if (live && a.outcome !== 'too big' && (a.cand != null || st.line === s.candLine)) {
      const si = a.srcIdx ?? (a.src < 0 ? a.src + n : a.src);
      add(si, a.src < 0 ? 'wrap' : 'src');
    }
    if (writes.length && event !== 'base') add(v, 'win');
    const path = g.walk.length ? g.walk : [];
    path.forEach((k) => add(k, 'walk'));
    if (g.done && isIdx(X, n) && tab[X] !== Infinity) add(X, 'final');

    // Markers.
    f.markers = [];
    if (inFill && isIdx(v, n)) f.markers.push({ name: s.V, idx: v, role: 'left' });
    if (live && a.outcome !== 'too big' && (a.cand != null || st.line === s.candLine)) {
      const si = a.srcIdx ?? (a.src < 0 ? a.src + n : a.src);
      if (isIdx(si, n) && si !== v) f.markers.push({ name: `${s.V}−${s.C}`, idx: si, role: 'right' });
    }
    if (!inFill && s.W && isIdx(loc[s.W], n) && (event === 'walk' || event === 'pick' || event === 'step')) f.markers.push({ name: s.W, idx: loc[s.W], role: 'fast' });

    // Arcs: the current attempt; the walk back.
    f.arcs = [];
    if (live && a.outcome !== 'too big') {
      const si = a.srcIdx ?? (a.src < 0 ? a.src + n : a.src);
      const state = a.src < 0 ? 'wrap' : a.outcome == null ? 'try' : a.outcome === 'improves' ? 'win' : a.outcome === 'tie' ? 'tie' : 'lose';
      if (isIdx(si, n) && si !== v && (a.cand != null || st.line === s.candLine || st.line === s.improveLine || st.line === s.writeLine)) f.arcs.push({ from: si, to: v, label: `+${c}`, state });
    }
    for (let q = 1; q < path.length; q++) f.arcs.push({ from: path[q], to: path[q - 1], label: `+${path[q - 1] - path[q]}`, state: 'walk' });
    f.float = live && a.cand != null && (event === 'candidate' || event === 'compare') ? { idx: v, text: show(a.cand) } : null;

    // Coin tray: this cell's outcome per coin (amount order) or the passes (coin order).
    const badgeOf = (o) => ({ 'too big': ['skip', 'too big'], 'no help': ['nohelp', 'no help: ∞'], worse: ['worse', 'worse'], tie: ['tie', s.op === '<=' ? 'tie: takes it' : 'tie: keeps first'], improves: ['win', 'improves'] }[o]);
    if (s.order === 'amount') {
      if (inFill && a && a.v === v) g.outcomes.set(c, a.outcome);
      if (event === 'v-start') g.outcomes = new Map();
      f.tray = inFill ? {
        label: `coins for v = ${g.vs ? g.vs.v : v}`,
        items: coins.map((x) => {
          const o = g.vs && a && a.v === g.vs.v ? g.outcomes.get(x) : undefined;
          const b = o ? badgeOf(o) : null;
          const isCur = live && x === c && !o;
          return { text: String(x), state: b ? b[0] : isCur ? 'cur' : 'idle', badge: b ? (o === 'improves' && a.c === x ? `improves → ${show(a.cand)}` : b[1]) : isCur ? 'trying' : '' };
        }),
      } : null;
    } else {
      const k = coins.indexOf(g.passCoin);
      f.tray = inFill ? {
        label: 'coin passes',
        items: coins.map((x, q) => ({ text: String(x), state: q < k ? 'done' : q === k ? 'cur' : 'idle', badge: q === k && live && a.outcome ? badgeOf(a.outcome)[1] : q < k ? 'done' : '' })),
      } : null;
    }

    // Recurrence: the live one; frozen ones per cell (hover).
    f.work = inFill && g.vs ? workOf(g.vs) : null;
    f.why = { ...g.why };

    // Chains: how each finite cell is built, walking back to 0.
    f.chains = {};
    for (let k = 1; k < n; k++) {
      if (!visited(k) || tab[k] === Infinity) continue;
      const cells = [k], picks = [];
      let w = k, ok = true;
      while (w > 0 && cells.length <= n) {
        let cc = Lt && Lt[w] != null ? Lt[w] : null;
        if (cc == null) cc = coins.find((x) => x > 0 && x <= w && tab[w - x] === tab[w] - 1) ?? null;
        if (cc == null || w - cc < 0) { ok = false; break; }
        picks.push(`+${cc}`); w -= cc; cells.push(w);
      }
      if (ok && w === 0) f.chains[k] = { cells, picks, derived: !Lt };
    }

    // Rows: the pass ladder (coin order); greedy at the end of a call.
    f.rows = s.order === 'coin' && g.ladder.length ? g.ladder.map((r) => ({ ...r })) : [];
    if (g.done && coins.length) {
      const gv = tab.map((_, k) => greedy(coins, k));
      const tags = {};
      gv.forEach((x, k) => { const dpv = tab[k]; const same = (x == null && dpv === Infinity) || x === dpv; tags[k] = [same ? 'same' : 'diff']; });
      f.rows.push({ label: 'greedy', values: gv.map((x) => (x == null ? '✗' : String(x))), tags, title: 'Greedy: always take the biggest coin that fits' });
    }

    // The coins the walk back collected.
    const U = s.U && Array.isArray(loc[s.U]) ? loc[s.U] : null;
    f.used = U ? { label: s.U, items: U.map(String), note: U.length && U.reduce((p, x) => p + x, 0) === X && !inFill ? `${U.join(' + ')} = ${X} ✓` : '' } : null;
    if (event === 'pick' && U) f.flashes = [];

    // ── Caption ──
    const C = s.C, V = s.V;
    const coinList = `[${coins.join(', ')}]`;
    if (event === 'init') {
      f.caption = s.sentinel === 'inf'
        ? `${s.T} = [∞] * (${s.X} + 1): ${plural(n, 'cell')}, one per amount 0..${X}, all ∞ — "no way to make it found yet"`
        : s.sentinel === 'zero' ? `${s.T} starts at 0 everywhere` : `${s.T} = [${s.S}] * (${s.X} + 1): ${plural(n, 'cell')}, all ${show(T[1] ?? T[0]) === '∞' ? g.sent : T[0]} — no answer can need more than ${X} coins, so ${g.sent} stands for ∞`;
      if (s.sentinel === 'zero') { f.warn = `${s.T} starts at 0, not ∞: every amount already looks free, so no candidate can ever be smaller — fill it with float("inf")`; }
    } else if (event === 'base') {
      f.caption = `${At(0)} = 0: zero coins make amount 0 — the base case every other cell builds on`;
    } else if (event === 'v-start') {
      f.caption = `v = ${v}: ${At(v)} = 1 + min(${At(`${v} − c`)}) over every coin c ≤ ${v} — try the coins ${coinList} one by one`;
    } else if (event === 'pass-start') {
      f.caption = `coin ${c}: for every amount from ${c} to ${X}, does one ${c} coin on top of ${At(`v − ${c}`)} beat ${At('v')}? (this order refines the whole table once per coin)`;
    } else if (event === 'init-last') {
      f.caption = `${s.L}: for each amount, the coin that gave its best answer — none yet; the walk back will follow these`;
    } else if (event === 'fits') {
      f.caption = `coin ${c} ≤ ${v}: it fits — look up ${At(`${v} − ${c}`)} = ${At(v - c < 0 ? v - c + n : v - c)}, the best way to make what is left`;
    } else if (event === 'try') {
      f.caption = `coin ${c}: does it fit into ${v}?`;
    } else if (event === 'too-big') {
      f.caption = `coin ${c} > ${v}: too big for this amount — skip it`;
    } else if (event === 'candidate' || event === 'update') {
      const sv = a.srcIdx;
      const base = a.wrap
        ? `${At(`${v} − ${c}`)} = ${At(v - c)} wraps around to ${At(sv)} = ${show(tab[sv])}, a cell that has nothing to do with ${v} − ${c}`
        : a.outcome === 'no help'
        ? `${At(`${v} − ${c}`)} = ${At(sv)} is ∞ (${sv} cannot be made${s.order === 'coin' ? ' with the coins so far' : ''}), so coin ${c} is no help here`
        : `${At(`${v} − ${c}`)} = ${At(sv)} = ${show(tab[sv] ?? Infinity)}: one ${c} coin on top makes ${show(a.cand)}`;
      if (event === 'update') {
        f.caption = `${base} → ${a.outcome === 'improves' ? `fewer than ${show(a.old)}: ${At(v)} becomes ${show(tab[v])}` : a.outcome === 'tie' ? `equal to ${show(a.old)}: min keeps it` : a.outcome === 'worse' ? `not fewer than ${show(a.old)}: keep it` : `keep ${show(a.old)}`}`;
      } else f.caption = `${base} — compare with ${At(v)} = ${show(a.old)}`;
    } else if (event === 'compare') {
      const cv2 = show(a.cand), ov = show(a.old);
      f.caption = a.outcome === 'improves' ? `${cv2} < ${ov}: fewer coins — update ${At(v)}`
        : a.outcome === 'tie' ? (s.op === '<=' ? `${cv2} <= ${ov}: a tie, and <= takes it` : `${cv2} < ${ov}? no, a tie: keep the first coin found${Lt && Lt[v] != null ? ` (${Lt[v]})` : ''}`)
          : `${cv2} < ${ov}? no — keep ${ov}`;
    } else if (event === 'write') {
      f.caption = `${At(v)}: ${strike.old} → ${show(tab[v])} — ${plural(tab[v], 'coin')}: one ${c} plus the best way to make ${v - c}`;
    } else if (event === 'last') {
      f.caption = `${s.L}[${v}] = ${c}: remember the coin that gave ${v} its best answer (the walk back follows these)`;
    } else if (event === 'v-done') {
      const vv = g.vs.v, val = tab[vv];
      f.caption = val === Infinity ? `${At(vv)} stays ∞: no coin leads to an amount that can be made — ${vv} cannot be made`
        : `${At(vv)} = ${val} is final: no later step changes it, because larger amounts only read smaller ones`;
    } else if (event === 'pass-done') {
      const ch = g.passChanged;
      f.caption = `after coin ${g.passCoin}: ${ch.length ? `${plural(ch.length, 'cell')} improved (${ch.join(', ')})` : 'no cell improved'} — answers so far use only the coins seen`;
    } else if (event === 'check') {
      f.caption = tab[X] === Infinity ? `${At(X)} is still ∞: no combination of ${coinList} adds up to ${X}` : `${At(X)} = ${tab[X]}: ${X} can be made`;
    } else if (event === 'walk') {
      const w = loc[s.W];
      f.caption = w > 0 ? `${s.W} = ${w} > 0: ${At(w)} = ${tab[w]} came from coin ${Lt ? Lt[w] : '?'} — take it` : `${s.W} = 0: the walk back reached the base case`;
    } else if (event === 'pick') {
      f.caption = U && U.length ? `${s.U} gets ${U.at(-1)} → [${U.join(', ')}]` : `${s.U} is still empty`;
    } else if (event === 'step') {
      const w = loc[s.W];
      f.caption = `${s.W} = ${w}: ${w > 0 ? `${plural(tab[w], 'coin')} still to find (${At(w)} = ${tab[w]})` : 'nothing left to pay'}`;
    } else if (event === 'done') {
      const r = (st.ret || []).find((x) => x.id === g.id);
      let rv = r ? r.value : null;
      if (Array.isArray(rv) && rv[0] === '(tuple)') rv = rv.slice(1);
      const count = Array.isArray(rv) ? rv[0] : rv;
      const picked = Array.isArray(rv) && Array.isArray(rv[1]) ? rv[1] : null;
      const want = ref ? (ref[X] === Infinity ? -1 : ref[X]) : null;
      const right = want == null || num(count) === want || (want === -1 && isInf(count));
      const unreach = tab.flatMap((x, k) => (x === Infinity ? [k] : []));
      const gw = [];
      for (let k = 1; k < n; k++) {
        const gr = greedy(coins, k);
        if (tab[k] !== Infinity && gr == null) gw.push(`${k} (finds nothing)`);
        else if (gr != null && tab[k] !== Infinity && gr !== tab[k]) gw.push(`${k} (${gr} coins vs ${tab[k]})`);
      }
      const head = `call ${g.k} of ${callIds.length}: ${s.fn}(${coinList}, ${X}) → `;
      const chain = f.chains[X];
      const coinsTxt = picked ? `${picked.join(' + ')} = ${picked.reduce((p, x) => p + x, 0)}${picked.reduce((p, x) => p + x, 0) === X ? ' ✓' : ' ✗'}`
        : chain ? `${chain.picks.map((p) => p.slice(1)).join(' + ')} = ${X} (derived from the table: this code does not record the coins)` : '';
      const work = `${g.tot.checks} coin checks ${g.tot.checks === X * coins.length ? '=' : '≤'} ${X} amounts × ${coins.length} coins (${g.tot.tooBig} too big, ${g.tot.candidates} candidates, ${g.tot.improves} improvements): each cell reuses smaller cells already solved instead of trying every combination`;
      if (tab[0] !== 0) {
        f.caption = `${head}${JSON.stringify(rv)}: ${At(0)} is ${show(T[0])}, not 0, so no cell had a base case to build on${tab.every((x) => x === Infinity) ? ' and every cell stayed ∞' : ''}.`;
      } else if (tab[X] === Infinity) {
        const gg = coins.reduce((p, x) => gcd(p, x), 0);
        const why = gg > 1 && X % gg !== 0 ? `every coin is a multiple of ${gg}, so only multiples of ${gg} can be made, and ${X} is not one` : `no combination of ${coinList} adds up to ${X}`;
        f.caption = `${head}${count}: ${why}. Cannot be made: ${unreach.join(', ')}. ${work}.`;
      } else {
        f.caption = `${head}${plural(tab[X], 'coin')}${coinsTxt ? `: ${coinsTxt}` : ''}. Table [${tab.map(show).join(', ')}]. ${work}.${unreach.length ? ` Cannot be made: ${unreach.join(', ')}.` : ''}${gw.length ? ` Greedy (biggest coin first) is wrong at ${gw.join(', ')}.` : ' Greedy happens to match on every amount here.'}`;
      }
      if (!right) f.warn = `returned ${JSON.stringify(rv)}, but the fewest coins for ${X} is ${want === -1 ? 'none (−1)' : want}`;
      else if (s.baseLine == null || tab[0] !== 0) f.warn = `${At(0)} is not 0 — the base case is missing`;
      f.tone = right && tab[0] === 0 ? 'good' : 'warn';
    } else {
      f.caption = inFill ? (g.vs ? (st.line === s.inner && s.order === 'amount' ? `next coin for ${At(g.vs.v)}` : `filling ${At(g.vs.v)}`) : 'filling the table') : `${s.fn}: ${X + 1} amounts, coins ${coinList}`;
    }
    if (g.done && event === 'done' && !g.vs && s.order === 'amount') { /* nothing filled */ }
    // Never-filled target: the loop stopped short.
    if (event === 'done' && g.maxV < X && X > 0) f.warn = `${At(X)} was never filled: the amount loop stops at ${g.maxV} — use range(1, ${s.X} + 1)`;
    if (f.warn && !f.tone) f.tone = 'warn';

    // Badges.
    const filled = tab.filter((x, k) => k > 0 && visited(k)).length;
    f.badges = [
      { text: g.done ? 'done' : inFill ? (s.order === 'amount' ? `fill v = ${g.vs ? g.vs.v : '·'} / ${X}` : `pass coin ${g.passCoin ?? '·'}`) : s.walkLine && g.walk.length ? 'walk back' : 'table ready', tone: g.done ? 'good' : undefined },
      ...(callIds.length > 1 ? [{ text: `call ${g.k} of ${callIds.length}` }] : []),
      { text: `coins ${coinList}` },
      { text: `target ${X}` },
      { text: `cells ${filled}/${X}`, title: 'Amounts 1..target the loops have reached' },
      { text: `candidates ${g.tot.candidates}`, title: `${s.T}[v − c] + 1 computed` },
      { text: `too big ${g.tot.tooBig}` },
      { text: `improvements ${g.tot.improves}` },
      { text: `∞ cells ${tab.filter((x, k) => x === Infinity && visited(k)).length}` },
      { text: `work ${g.tot.checks}/${X * coins.length}`, title: `coin checks so far, out of target × coins = ${X} × ${coins.length}: O(target × coins)` },
    ];
    f.answer = g.done ? tab[X] : null;
    prev = f;
    return f;
  });
}

const isIdx = (k, n) => Number.isInteger(k) && k >= 0 && k < n;
