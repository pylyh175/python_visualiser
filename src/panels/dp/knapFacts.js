/* ═══════════════ Unbounded knapsack facts (pure — no DOM, no state) ═══════════════
   2026-12-03 unbounded knapsack design. Reads the running code once (scan) and
   the tracer's per-step snapshots (analyse) for bottom-up unbounded knapsack: a
   table T = [0] * (capacity + 1) (or -inf for "fill exactly"), filled by two
   nested loops (capacity outer: for c … for i in range(len(weights)); or item
   outer: for i … for c in range(weights[i], capacity + 1)) from the candidate
   values[i] + T[c - weights[i]], written either through `if candidate > T[c]`
   (optionally recording the item, L[c] = i) or by T[c] = max(T[c], …). Items
   may also come as pairs: for w, v in zip(weights, values) / for w, v in items.
   An optional while loop walks back through L collecting the items. Frames
   follow dpFacts.js; item k is drawn in hue k % 8. */

import { ID, codeLines, blockOf, defsOf, isIdx } from '../kits/sortFacts.js';

export const NEEDS = 'No unbounded knapsack table found — needs dp = [0] * (capacity + 1), filled by for c in range(1, capacity + 1): for i in range(len(weights)): … values[i] + dp[c - weights[i]] (or the item loop outside), bottom-up. Memoised recursion and 2D dp[i][c] tables are not drawn here.';

const plural = (k, w) => `${k} ${w}${k === 1 ? '' : 's'}`;
const esc = (ch) => ch.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
// An expression as a regex that allows spaces between its characters.
const flex = (e) => e.replace(/\s+/g, '').split('').map(esc).join('\\s*');
const HUES = 8;

export function scan(code) {
  const lines = codeLines(code);
  const L = (k) => lines[k - 1];
  const EXPR = `${ID}(?:\\s*\\[\\s*${ID}\\s*\\])?`;
  const SRC = `(${ID})\\s*\\[\\s*(${ID})\\s*-\\s*(${EXPR})\\s*\\]`;
  const CAND = new RegExp(`(?:(${EXPR})\\s*\\+\\s*${SRC}|${SRC}\\s*\\+\\s*(${EXPR}))`);
  const candLine = lines.findIndex((t) => CAND.test(t)) + 1;
  if (!candLine) return null;
  const m = CAND.exec(L(candLine));
  const [VX, T, V, WX] = (m[1] ? [m[1], m[2], m[3], m[4]] : [m[8], m[5], m[6], m[7]]).map((x) => x.replace(/\s+/g, ''));
  if (VX === T) return null;
  const def = defsOf(lines).filter((d) => d.body.includes(candLine)).pop();
  if (!def) return null;
  const body = def.body;
  const find = (re) => body.find((ln) => re.test(L(ln))) ?? null;
  const INIT = new RegExp(`^\\s*${T}\\s*=\\s*(?:\\[\\s*(.+?)\\s*\\]\\s*\\*\\s*\\(\\s*(${ID})\\s*\\+\\s*1\\s*\\)|\\[\\s*(.+?)\\s+for\\s+${ID}\\s+in\\s+range\\s*\\(\\s*(${ID})\\s*\\+\\s*1\\s*\\)\\s*\\])\\s*$`);
  const initLine = find(INIT);
  if (!initLine) return null;
  const im = INIT.exec(L(initLine));
  const S = (im[1] ?? im[3]).trim(), X = im[2] ?? im[4];
  // The two loops around the candidate: capacity (for V in range) and items.
  const around = body.filter((ln) => ln < candLine && /^\s*for\b/.test(L(ln)) && blockOf(lines, ln).includes(candLine));
  const vLoop = around.find((ln) => new RegExp(`^\\s*for\\s+${V}\\s+in\\s+range\\s*\\(`).test(L(ln)));
  const itemLoop = around.filter((ln) => ln !== vLoop).pop();
  if (!vLoop || !itemLoop) return null;
  let kind, I = null, WS = null, VS = null, ITEMS = null, wFirst = true, im2;
  if ((im2 = new RegExp(`^\\s*for\\s+(${ID})\\s+in\\s+range\\s*\\(`).exec(L(itemLoop)))) {
    kind = 'index'; I = im2[1];
    const wm = new RegExp(`^(${ID})\\[${I}\\]$`).exec(WX), vm = new RegExp(`^(${ID})\\[${I}\\]$`).exec(VX);
    if (!wm || !vm) return null;
    WS = wm[1]; VS = vm[1];
  } else if ((im2 = new RegExp(`^\\s*for\\s+\\(?\\s*(${ID})\\s*,\\s*(${ID})\\s*\\)?\\s+in\\s+(?:zip\\s*\\(\\s*(${ID})\\s*,\\s*(${ID})\\s*\\)|(${ID}))\\s*:`).exec(L(itemLoop)))) {
    const [, p, q, z1, z2, its] = im2;
    if (![p, q].includes(WX) || ![p, q].includes(VX) || WX === VX) return null;
    kind = 'pair'; wFirst = p === WX;
    if (z1) [WS, VS] = wFirst ? [z1, z2] : [z2, z1];
    else ITEMS = its;
  } else return null;
  const order = vLoop < itemLoop ? 'capacity' : 'item';
  const [outer, inner] = order === 'capacity' ? [vLoop, itemLoop] : [itemLoop, vLoop];
  const innerBody = new Set(blockOf(lines, inner));
  const outerBlock = new Set([outer, ...blockOf(lines, outer)]);
  const desc = /,\s*-\s*1\s*\)\s*:\s*$/.test(L(vLoop));
  const inIn = (re) => [...innerBody].find((ln) => re.test(L(ln))) ?? null;
  const writeLine = inIn(new RegExp(`^\\s*${T}\\s*\\[\\s*${V}\\s*\\]\\s*=(?!=)`));
  if (!writeLine) return null;
  const shape = writeLine === candLine ? 'max' : 'if';
  const cv = new RegExp(`^\\s*(${ID})\\s*=\\s*`).exec(L(candLine));
  const candVar = shape === 'if' && cv && cv[1] !== T ? cv[1] : null;
  const improveLine = shape === 'if' ? inIn(new RegExp(`^\\s*if\\b.*(<=|<|>=|>).*${T}\\s*\\[\\s*${V}\\s*\\]`)) : null;
  const iop = improveLine && /(<=|<|>=|>)/.exec(L(improveLine).replace(new RegExp(`${T}\\s*\\[\\s*${V}\\s*\\]`), ''))[1];
  const W = flex(WX);
  const guardLine = inIn(new RegExp(`^\\s*if\\s+(?:${W}\\s*(?:>|<=)\\s*${V}|${V}\\s*(?:>=|<)\\s*${W}|${V}\\s*-\\s*${W}\\s*(?:>=|<)\\s*0)\\s*:`));
  const rangeGuard = order === 'item' && (new RegExp(`range\\s*\\(\\s*${W}\\s*,`).test(L(vLoop)) || new RegExp(`,\\s*${W}\\s*-\\s*1\\s*,\\s*-\\s*1\\s*\\)`).test(L(vLoop)));
  const lm = I && [...innerBody].map((ln) => [ln, new RegExp(`^\\s*(${ID})\\s*\\[\\s*${V}\\s*\\]\\s*=\\s*${I}\\s*$`).exec(L(ln))]).find(([, x]) => x);
  const LN = lm ? lm[1][1] : null;
  const sc = {
    fn: def.fn, T, V, X, S, WX, VX, I, WS, VS, ITEMS, wFirst, kind, order, desc, outer, inner, outerBlock, innerBody,
    initLine, lInitLine: LN ? find(new RegExp(`^\\s*${LN}\\s*=\\s*\\[`)) : null, baseLine: find(new RegExp(`^\\s*${T}\\s*\\[\\s*0\\s*\\]\\s*=`)),
    candLine, candVar, shape, writeLine, improveLine, op: iop === '<=' || iop === '>=' ? '>=' : '>',
    guardLine, guarded: !!guardLine || rangeGuard, L: LN, lastLine: lm ? lm[0] : null,
    sentinel: /-/.test(S) && /inf/i.test(S) ? 'ninf' : /^0+$/.test(S) ? 'zero' : 'number',
  };
  // The walk back: while L[c] is not None (or while c > 0): U.append(L[c]); c -= weights[L[c]]
  if (LN) {
    const wl = body.map((ln) => [ln, new RegExp(`^\\s*while\\b.*?${LN}\\s*\\[\\s*(${ID})\\s*\\]`).exec(L(ln)) || /^\s*while\s+([A-Za-z_]\w*)\s*>\s*0\s*:\s*$/.exec(L(ln))]).find(([ln, x]) => x && !outerBlock.has(ln));
    if (wl) {
      const Wv = wl[1][1], wb = blockOf(lines, wl[0]);
      sc.W = Wv; sc.walkLine = wl[0];
      const ap = wb.find((ln) => new RegExp(`^\\s*(${ID})\\.append\\s*\\(`).test(L(ln)));
      if (ap) { sc.appendLine = ap; sc.U = new RegExp(`^\\s*(${ID})`).exec(L(ap))[1]; }
      sc.stepLine = wb.find((ln) => new RegExp(`^\\s*${Wv}\\s*-=`).test(L(ln))) ?? null;
    }
  }
  return sc;
}

export const legend = (s) => [
  ['cur', 'cell being filled'],
  ['src', 'c − w: the space left, already solved'],
  ['win', 'just improved'],
  ...(s && s.sentinel === 'ninf' ? [['inf', '−∞: cannot be filled exactly']] : [['empty', 'nothing fits: empty bag']]),
  ['unset', 'not filled yet'],
  ['walk', 'walk back'],
  ['diff', 'greedy differs'],
];

// Reference answers: unbounded (best weight ≤ c, or exactly c), 0/1, greedy.
function solve(items, X, exact) {
  const best = Array(X + 1).fill(exact ? -Infinity : 0);
  best[0] = 0;
  for (let c = 1; c <= X; c++) for (const it of items) if (it.w > 0 && it.w <= c && it.v + best[c - it.w] > best[c]) best[c] = it.v + best[c - it.w];
  return best;
}
function solve01(items, X) {
  const best = Array(X + 1).fill(0);
  for (const it of items) for (let c = X; c >= it.w && it.w > 0; c--) best[c] = Math.max(best[c], it.v + best[c - it.w]);
  return best;
}
function greedy(items, cap) {
  const order = items.map((x, k) => ({ ...x, k })).filter((x) => x.w > 0).sort((a, b) => b.v / b.w - a.v / a.w || a.k - b.k);
  let val = 0;
  for (const x of order) while (x.w <= cap) { cap -= x.w; val += x.v; }
  return val;
}
function greedy01(items, cap) {
  let val = 0;
  for (const x of items.map((x, k) => ({ ...x, k })).filter((x) => x.w > 0).sort((a, b) => b.v / b.w - a.v / a.w || a.k - b.k)) if (x.w <= cap) { cap -= x.w; val += x.v; }
  return val;
}
const rate = (it) => {
  const r = it.v / it.w;
  return Number.isInteger(r) ? String(r) : r.toFixed(2).replace(/0$/, '');
};

// One frame per step (null outside the table's function). Besides the
// contract fields: call, calls, phase, c, item, outcome, totals { checks,
// tooHeavy, candidates, improves, ties }, table (numbers, -Infinity for −∞),
// answer (read by the sim). opts.zeroOne: judge the code as 0/1 knapsack
// (the 0/1 Knapsack mode draws a 1D rolling array with this module).
export function analyse(steps, s, opts = {}) {
  const zo = !!opts.zeroOne;
  const callIds = [];
  for (const st of steps) for (const fr of (st && st.stack) || []) if (fr.fn === s.fn && !callIds.includes(fr.id)) callIds.push(fr.id);
  let cur = null, prev = null;

  const fresh = (id) => ({
    id, k: callIds.indexOf(id) + 1, attempt: null, vs: null, why: {}, ladder: [], passItem: null, passBefore: null,
    firstPassDone: false, maxV: 0, minV: Infinity, walk: [], done: false, baseWarned: false, unfilledWarned: false, zeroOneWarned: false,
    tot: { checks: 0, tooHeavy: 0, candidates: 0, improves: 0, ties: 0 }, outcomes: new Map(), passChanged: [],
  });
  const num = (x) => (x === 'inf' || x === 'Infinity' ? Infinity : x === '-inf' || x === '-Infinity' ? -Infinity : x);
  const show = (x) => { x = num(x); return x === -Infinity ? '−∞' : x === Infinity ? '∞' : x == null ? '·' : String(x); };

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
    const tab = T.map(num);
    const At = (k) => `${s.T}[${k}]`;
    const tup = (p) => (Array.isArray(p) ? (p[0] === '(tuple)' ? p.slice(1) : p) : null);
    const items = s.ITEMS
      ? (Array.isArray(loc[s.ITEMS]) ? loc[s.ITEMS] : []).map(tup).filter(Boolean).map((p) => ({ w: s.wFirst ? p[0] : p[1], v: s.wFirst ? p[1] : p[0] }))
      : Array.isArray(loc[s.WS]) && Array.isArray(loc[s.VS]) ? loc[s.WS].map((w, k) => ({ w, v: loc[s.VS][k] })) : [];
    const exact = s.sentinel === 'ninf';
    const Lt = s.L && Array.isArray(loc[s.L]) ? loc[s.L] : null;
    const c = loc[s.V];
    const i = s.kind === 'index' ? loc[s.I] : items.findIndex((x) => x.w === loc[s.WX] && x.v === loc[s.VX]);
    const it = Number.isInteger(i) && i >= 0 ? items[i] : null;
    const tag = (k) => `#${k}`;
    const name = (k) => (items[k] ? `#${k} (w ${items[k].w}, v ${items[k].v})` : tag(k));
    const inFill = s.outerBlock.has(st.line);
    if (inFill) g.started = true;
    if (g.started && !inFill) g.ended = true;

    let event = 'loop', warn = '', note = '', writes = [], strike = null;
    const rets = new Set((st.ret || []).map((r) => r.id));

    // ── A new (c, i) attempt inside the inner loop ──
    if (s.innerBody.has(st.line) && Number.isInteger(c) && it && (!g.attempt || g.attempt.c !== c || g.attempt.i !== i)) {
      g.attempt = { c, i, w: it.w, val: it.v, src: c - it.w, outcome: null, cand: null };
      g.tot.checks++;
      if (s.order === 'capacity' && (!g.vs || g.vs.c !== c)) g.vs = { c, terms: [], done: false };
      if (s.order === 'item') g.vs = { c, terms: [], done: false, old: tab[c] };
      if (c > g.maxV) g.maxV = c;
      if (c < g.minV) g.minV = c;
      if (!g.baseWarned && tab[0] !== 0) {
        g.baseWarned = true;
        warn = `${At(0)} is ${show(tab[0])}, not 0: every answer is built on the base case "an empty bag is worth 0", so the whole table comes out wrong`;
      }
    }
    const a = g.attempt;
    const same = a && a.c === c && a.i === i;
    const term = (o) => { if (g.vs && !g.vs.terms.some((t) => t.i === o.i)) g.vs.terms.push(o); };

    // Too heavy: the guard ran and skipped this item.
    if (same && s.guardLine && ran === s.guardLine && a.w > c) {
      a.outcome = 'too heavy'; g.tot.tooHeavy++; event = 'too-heavy';
      term({ i, skip: true });
    } else if (same && s.guardLine && st.line === s.guardLine) event = 'try';

    // The candidate: values[i] + T[c - weights[i]].
    if (same && ran === s.candLine && a.cand == null) {
      const src = c - a.w, wrap = src < 0, si = wrap ? src + n : src;
      const pt = prev ? prev.table : tab;
      const srcVal = isIdx(si, n) ? (s.shape === 'max' ? pt[si] : tab[si]) : -Infinity;
      const cand = a.val + srcVal;
      const old = s.shape === 'max' ? pt[c] : tab[c];
      Object.assign(a, { cand, srcIdx: si, srcVal, wrap, old });
      g.tot.candidates++;
      a.outcome = srcVal === -Infinity ? 'no help' : cand > old ? 'improves' : cand === old ? 'tie' : 'worse';
      if (a.outcome === 'improves') g.tot.improves++;
      if (a.outcome === 'tie') g.tot.ties++;
      event = s.shape === 'max' ? 'update' : 'candidate';
      term({ i, si, val: a.val, srcVal, cand, wrap });
      if (wrap) warn = `${s.V} − w = ${c} − ${a.w} = ${src} is negative: Python reads ${At(src)} as ${At(si)}, the end of the list — check ${s.WX} <= ${s.V} first`;
      else if (s.order === 'capacity' && s.desc && si > 0 && si < c && !g.unfilledWarned) {
        g.unfilledWarned = true;
        warn = `${At(si)} is not filled yet (still ${show(srcVal)}): the capacity loop counts down, so smaller capacities come later and each cell sees only one item — count up with range(1, ${s.X} + 1)`;
      }
      if (s.shape === 'max' && tab[c] !== old) { writes = [c]; strike = { idx: c, old: show(old) }; }
    }
    if (same && st.line === s.candLine && a.cand == null && event === 'loop') event = 'fits';
    if (same && s.improveLine && ran === s.improveLine && a.cand != null) event = 'compare';
    if (same && s.shape === 'if' && ran === s.writeLine && prev) {
      event = 'write'; writes = [c]; strike = { idx: c, old: show(prev.table[c]) };
      if (a.outcome === 'tie' && s.op === '>=') note = `>= overwrites on a tie: ${s.L ? `${s.L}[${c}] becomes the later item ${tag(i)}` : 'the later item wins'} — still the most value`;
    }
    if (same && s.lastLine && ran === s.lastLine) event = 'last';

    // Cell / pass boundaries.
    if (s.order === 'capacity' && inFill && ran === s.outer && Number.isInteger(c) && st.line !== s.outer) {
      event = 'c-start';
      if (!g.vs || g.vs.c !== c) g.vs = { c, terms: [], done: false };
    }
    if (s.order === 'capacity' && g.vs && !g.vs.done && (st.line === s.outer || !inFill) && ran !== s.outer) {
      g.vs.done = true; event = 'c-done';
    }
    if (s.order === 'item' && ran === s.outer && Number.isInteger(i) && i >= 0 && g.passItem !== i) {
      if (g.passItem != null) g.firstPassDone = true;
      g.passItem = i; g.passBefore = [...tab]; g.passChanged = []; event = 'pass-start';
      if (!g.ladder.length) { g.ladder.push({ label: 'start', values: tab.map(show), tags: {} }); g.ladderNums = [[...tab]]; g.passItems = []; }
      if (s.desc !== zo && !g.zeroOneWarned) {
        g.zeroOneWarned = true;
        warn = zo
          ? `the capacity loop counts up: ${At('c − w')} may already include ${tag(i)} from this pass, so it can be used again — this computes unbounded knapsack; count down with range(${s.X}, w - 1, -1)`
          : `the capacity loop counts down: ${At('c − w')} still holds the answer without ${tag(i)}, so each item is used at most once — this computes 0/1 knapsack, not unbounded`;
      }
    }
    if (s.order === 'item' && g.passItem != null && g.passBefore && (st.line === s.outer || !inFill) && ran !== s.outer && event === 'loop') {
      const changed = tab.flatMap((x, k) => (x !== g.passBefore[k] ? [k] : []));
      g.ladder.push({ label: `after ${tag(g.passItem)}`, values: tab.map(show), tags: Object.fromEntries(changed.map((k) => [k, ['diff']])) });
      g.ladderNums.push([...tab]); g.passItems.push(g.passItem);
      g.passChanged = changed; g.passBefore = null; event = 'pass-done';
      if (!inFill) g.firstPassDone = true;
    }
    if (ran === s.initLine) event = 'init';
    if (s.baseLine && ran === s.baseLine) { event = 'base'; writes = [0]; }
    if (s.lInitLine && ran === s.lInitLine) event = 'init-last';
    if (ran === s.baseLine || ran === s.initLine || g.started) g.based = true;

    // After the loops: the walk back.
    if (s.walkLine && !inFill) {
      const w = loc[s.W];
      if (st.line === s.walkLine && Number.isInteger(w)) {
        event = 'walk';
        if (!g.walk.length || g.walk.at(-1) !== w) g.walk.push(w);
      }
      if (s.appendLine && ran === s.appendLine) event = 'pick';
      if (s.stepLine && ran === s.stepLine && Number.isInteger(w)) { event = 'step'; if (g.walk.at(-1) !== w) g.walk.push(w); }
      if (st.line === s.walkLine && Number.isInteger(w)) event = 'walk';  // the header explains the next check
    }
    if (rets.has(g.id)) { event = 'done'; g.done = true; }

    // Freeze a finished cell's recurrence.
    const workOf = (vs) => {
      if (!vs) return null;
      if (s.order === 'item') {
        const t = vs.terms[0];
        if (!t) return null;
        return [
          { text: `${At(vs.c)} = max(${At(vs.c)}=${show(vs.old)}, ` },
          { text: `${t.val}+${At(t.si)}=${show(t.cand)}`, cls: t.srcVal === -Infinity ? 'inf' : t.cand > vs.old ? 'best' : undefined },
          { text: `) = ${show(tab[vs.c])}` },
        ];
      }
      const out = [{ text: `${At(vs.c)} = max(` }];
      const live = vs.terms.filter((t) => !t.skip && t.srcVal !== -Infinity);
      const best = live.length ? Math.max(...live.map((t) => t.cand)) : null;
      vs.terms.forEach((t, k) => {
        if (k) out.push({ text: ', ' });
        if (t.skip) out.push({ text: `${tag(t.i)} too heavy`, cls: 'skip' });
        else out.push({ text: `${t.val}+${At(t.si)}=${show(t.cand)}`, cls: t.srcVal === -Infinity ? 'inf' : t.cand === best ? 'best' : undefined });
      });
      const all = vs.done || vs.terms.length >= items.length;
      out.push({ text: all ? `) = ${show(tab[vs.c])}${!live.length && tab[vs.c] === 0 ? ': nothing fits' : ''}` : vs.terms.length ? ', …)' : '…)', cls: all ? undefined : 'muted' });
      return out;
    };
    if (g.vs && (event === 'c-done' || (s.order === 'item' && a && a.cand != null))) g.why[g.vs.c] = workOf(g.vs);

    // ── The frame ──
    const visited = (k) => (k === 0 ? g.based : g.ended || (g.started && (s.order === 'capacity'
      ? (g.vs ? (s.desc ? k >= g.vs.c : k <= g.vs.c) : false)
      : g.firstPassDone || k <= g.maxV)));
    const hueOf = (k) => (Number.isInteger(k) ? k % HUES : null);
    const f = {
      name: s.T, event, call: g.k, calls: callIds.length, phase: inFill ? 'fill' : g.done ? 'done' : 'after',
      c: inFill ? c : null, item: inFill && it ? i : null, outcome: same && inFill ? a.outcome : null, totals: { ...g.tot }, table: tab,
      values: tab.map(show), subs: tab.map((_, k) => (Lt && Lt[k] != null && k > 0 ? tag(Lt[k]) : '')),
      hues: tab.map((_, k) => (Lt && Lt[k] != null && k > 0 ? hueOf(Lt[k]) : null)),
      tone: '', warn, note, writes, strike, flashes: [],
    };
    if (ran === s.initLine) f.writes = [];

    // Tags.
    f.tags = {};
    const add = (k, t) => { if (isIdx(k, n)) (f.tags[k] || (f.tags[k] = [])).push(t); };
    for (let k = 0; k < n; k++) {
      if (!visited(k)) add(k, 'unset');
      else if (tab[k] === -Infinity) add(k, 'inf');
      else if (k > 0 && tab[k] === 0) add(k, 'empty');
    }
    const live = inFill && same && st.line !== s.outer && st.line !== s.inner;
    const showSrc = live && a.outcome !== 'too heavy' && (a.cand != null || st.line === s.candLine);
    const srcIdx = a ? a.srcIdx ?? (a.src < 0 ? a.src + n : a.src) : null;
    if (inFill && g.vs) add(g.vs.c, 'cur');
    if (showSrc) add(srcIdx, a.src < 0 ? 'wrap' : 'src');
    if (writes.length && event !== 'base') add(c, 'win');
    g.walk.forEach((k) => add(k, 'walk'));  // add() skips indexes off the table
    if (g.done && isIdx(X, n) && tab[X] !== -Infinity) add(X, 'final');

    // Markers.
    f.markers = [];
    if (inFill && isIdx(c, n)) f.markers.push({ name: s.V, idx: c, role: 'left' });
    if (showSrc && isIdx(srcIdx, n) && srcIdx !== c) f.markers.push({ name: `${s.V}−w`, idx: srcIdx, role: 'right' });
    if (!inFill && s.W && isIdx(loc[s.W], n) && ['walk', 'pick', 'step'].includes(event)) f.markers.push({ name: s.W, idx: loc[s.W], role: 'fast' });

    // Arcs: the current attempt (in the item's hue); the walk back.
    f.arcs = [];
    if (live && a.outcome !== 'too heavy' && isIdx(srcIdx, n) && srcIdx !== c && (a.cand != null || [s.candLine, s.improveLine, s.writeLine].includes(st.line))) {
      const state = a.src < 0 ? 'wrap' : a.outcome == null ? 'try' : a.outcome === 'improves' ? 'win' : a.outcome === 'tie' ? 'tie' : 'lose';
      f.arcs.push({ from: srcIdx, to: c, label: `${tag(i)} +${a.val}`, state, ...(state === 'wrap' ? {} : { hue: hueOf(i) }) });
    }
    for (let q = 1; q < g.walk.length; q++) {
      if (!isIdx(g.walk[q], n) || !isIdx(g.walk[q - 1], n)) continue;
      const k = Lt ? Lt[g.walk[q - 1]] : null;
      f.arcs.push({ from: g.walk[q], to: g.walk[q - 1], label: k != null && items[k] ? `${tag(k)} +${items[k].v}` : '', state: 'walk', ...(k != null ? { hue: hueOf(k) } : {}) });
    }
    f.float = live && a.cand != null && (event === 'candidate' || event === 'compare') ? { idx: c, text: `${a.val} + ${show(a.srcVal)} = ${show(a.cand)}` } : null;

    // Item tray: this cell's outcome per item (capacity order) or the passes (item order).
    const badgeOf = (o, t) => {
      const emptyLeft = t && t.srcVal === 0 && t.si > 0 && !t.wrap ? ` · ${t.si} empty` : '';
      return ({
        'too heavy': ['skip', 'too heavy'], 'no help': ['nohelp', 'no help: −∞'], worse: ['worse', `worse${emptyLeft}`],
        tie: ['tie', s.op === '>=' ? 'tie: takes it' : 'tie: keeps first'], improves: ['win', `improves → ${t ? show(t.cand) : ''}${emptyLeft}`],
      })[o];
    };
    const card = (k) => `${tag(k)} w${items[k].w} v${items[k].v}`;
    if (s.order === 'capacity') {
      if (event === 'c-start') g.outcomes = new Map();
      if (inFill && same && a.outcome) g.outcomes.set(i, { o: a.outcome, t: { cand: a.cand, srcVal: a.srcVal, si: a.srcIdx, wrap: a.wrap } });
      const cc = g.vs ? g.vs.c : c;
      f.tray = inFill ? {
        label: `items for c = ${cc}`,
        items: items.map((x, k) => {
          const o = g.vs && a && a.c === g.vs.c ? g.outcomes.get(k) : undefined;
          const b = o ? badgeOf(o.o, o.t) : null;
          const isCur = live && k === i && !o;
          return { text: card(k), state: b ? b[0] : isCur ? 'cur' : 'idle', badge: b ? b[1] : isCur ? 'trying' : `${rate(x)}/unit`, hue: hueOf(k) };
        }),
      } : null;
    } else {
      const k0 = g.passItem;
      f.tray = inFill ? {
        label: 'item passes',
        items: items.map((x, k) => ({ text: card(k), state: k0 == null ? 'idle' : k < k0 ? 'done' : k === k0 ? 'cur' : 'idle', badge: k === k0 && live && a.outcome ? badgeOf(a.outcome, { cand: a.cand, srcVal: a.srcVal, si: a.srcIdx, wrap: a.wrap })[1] : k0 != null && k < k0 ? 'done' : `${rate(x)}/unit`, hue: hueOf(k) })),
      } : null;
    }

    // Recurrence: the live one; frozen ones per cell (hover).
    f.work = inFill && g.vs ? workOf(g.vs) : null;
    f.why = { ...g.why };

    // Chains: how each cell's value is built, walking back until no item was taken.
    const pickAt = (w) => {
      if (Lt) return Lt[w] != null ? Lt[w] : null;
      const k = items.findIndex((x) => x.w > 0 && x.w <= w && tab[w - x.w] + x.v === tab[w] && tab[w] !== -Infinity);
      return k >= 0 && tab[w] > 0 ? k : null;
    };
    f.chains = {};
    // 0/1: the table after each pass is one row of the 2D table — walk back up those rows.
    if (zo && g.ladderNums && g.ladderNums.length > 1) for (let k = 1; k < n; k++) {
      const rows = g.ladderNums, cells = [k], picks = [], took = [];
      let w = k;
      for (let r = rows.length - 1; r >= 1; r--) {
        const p = g.passItems[r - 1];
        if (items[p] && rows[r][w] !== rows[r - 1][w] && w - items[p].w >= 0) { took.unshift(p); picks.push(`${tag(p)} +${items[p].v}`); w -= items[p].w; cells.push(w); }
      }
      const wt = took.reduce((q, p) => q + items[p].w, 0), vt = took.reduce((q, p) => q + items[p].v, 0);
      f.chains[k] = { cells, picks, derived: true, took, hues: took.map((p) => hueOf(p)).reverse(),
        text: took.length ? `${k}: ${took.map(tag).join(' + ')} — weight ${took.map((p) => items[p].w).join('+')} = ${wt}, value ${took.map((p) => items[p].v).join('+')} = ${vt}${k - wt ? `, ${k - wt} left empty` : ''} (walked back through the passes)` : `${k}: nothing fits — value 0` };
    }
    if (!zo) for (let k = 1; k < n; k++) {
      if (!visited(k) || tab[k] === -Infinity) continue;
      const cells = [k], picks = [], took = [];
      let w = k;
      while (cells.length <= n) {
        const p = pickAt(w);
        if (p == null || !items[p] || w - items[p].w < 0) break;
        took.push(p); picks.push(`${tag(p)} +${items[p].v}`); w -= items[p].w; cells.push(w);
      }
      if (exact && w !== 0) continue;
      const wt = took.reduce((q, p) => q + items[p].w, 0), vt = took.reduce((q, p) => q + items[p].v, 0);
      f.chains[k] = {
        cells, picks, derived: !Lt, took, hues: took.map(hueOf),
        text: took.length ? `${k}: ${took.map(tag).join(' + ')} — weight ${took.map((p) => items[p].w).join('+')} = ${wt}, value ${took.map((p) => items[p].v).join('+')} = ${vt}${w ? `, ${w} left empty` : ''}${Lt ? '' : ' (derived from the table)'}`
          : `${k}: nothing fits — value ${show(tab[k])}`,
      };
    }

    // Rows: the pass ladder (item order); greedy at the end of a call.
    f.rows = s.order === 'item' && g.ladder.length ? g.ladder.map((r) => ({ ...r })) : [];
    const zeroOne = !zo && s.order === 'item' && s.desc;  // computes 0/1: greedy-vs-unbounded is beside the point
    const gfn = zo ? greedy01 : greedy;
    if (g.done && items.length && !exact && !zeroOne) {
      const gv = tab.map((_, k) => gfn(items, k));
      f.rows.push({ label: zo ? 'greedy (best value per unit first, each item once)' : 'greedy (best value per unit first)', values: gv.map(String), tags: Object.fromEntries(gv.map((x, k) => [k, [x === tab[k] ? 'same' : 'diff']])), title: 'Greedy: take the item worth the most per unit of weight as many times as it fits, then the next' });
    }

    // The items the walk back collected.
    const U = s.U && Array.isArray(loc[s.U]) ? loc[s.U] : null;
    const usedNote = (list) => {
      const ok = list.every((p) => items[p]);
      if (!list.length || !ok) return '';
      const wt = list.reduce((q, p) => q + items[p].w, 0), vt = list.reduce((q, p) => q + items[p].v, 0);
      return `weight ${list.map((p) => items[p].w).join('+')} = ${wt} / ${X} · value ${list.map((p) => items[p].v).join('+')} = ${vt}${wt <= X && vt === tab[X] ? ' ✓' : ' ✗'}`;
    };
    f.used = U ? { label: s.U, items: U.map((p) => tag(p)), hues: U.map(hueOf), note: !inFill && (g.done || (event === 'walk' && !(Lt && Lt[loc[s.W]] != null))) ? usedNote(U) : '' } : null;

    // ── Caption ──
    const wl = `[${items.map((x) => x.w).join(', ')}]`, vl = `[${items.map((x) => x.v).join(', ')}]`;
    if (event === 'init') {
      f.caption = exact
        ? `${s.T} = [${s.S}] * (${s.X} + 1): ${plural(n, 'cell')}, all −∞ — "no way to fill exactly this much found yet"`
        : s.sentinel === 'zero'
          ? `${s.T} = [0] * (${s.X} + 1): ${plural(n, 'cell')}, one per capacity 0..${X}, all 0 — an empty bag is worth 0 and is always allowed`
          : `${s.T} = [${s.S}] * (${s.X} + 1): ${plural(n, 'cell')}`;
      if (exact) f.note = `starting at −∞ finds the best bag that is exactly full; [0] * (${s.X} + 1) would allow empty space`;
    } else if (event === 'base') {
      f.caption = `${At(0)} = 0: a bag of size 0 holds nothing and is worth 0 — the base case`;
    } else if (event === 'c-start') {
      f.caption = `c = ${c}: ${At(c)} = max(value + ${At(`${c} − weight`)}) over every item that fits in ${c} — try the items one by one`;
    } else if (event === 'pass-start') {
      f.caption = it ? `item ${name(i)}: for every capacity from ${it.w} to ${X}, does one ${tag(i)} on top of ${At(`c − ${it.w}`)} beat ${At('c')}? (this order refines the whole table once per item)${zo && s.desc ? ` — counting down, so ${At(`c − ${it.w}`)} still holds the value from before this item: each item is used at most once` : ''}` : 'next item';
    } else if (event === 'init-last') {
      f.caption = `${s.L}: for each capacity, the item that gave its best value — none yet; the walk back will follow these`;
    } else if (event === 'fits') {
      f.caption = `${tag(i)} weighs ${a.w} ≤ ${c}: it fits — look up ${At(`${c} − ${a.w}`)} = ${At(c - a.w < 0 ? c - a.w + n : c - a.w)}, the best for the space left`;
    } else if (event === 'try') {
      f.caption = `${name(i)}: does it fit in ${c}?`;
    } else if (event === 'too-heavy') {
      f.caption = `${tag(i)} weighs ${a.w} > ${c}: too heavy for this capacity — skip it`;
    } else if (event === 'candidate' || event === 'update') {
      const si = a.srcIdx;
      const base = a.wrap
        ? `${At(`${c} − ${a.w}`)} = ${At(c - a.w)} wraps around to ${At(si)} = ${show(a.srcVal)}, a cell that has nothing to do with ${c} − ${a.w}`
        : a.outcome === 'no help'
          ? `${At(si)} is −∞ (${si} cannot be filled exactly${s.order === 'item' ? ' with the items so far' : ''}), so ${tag(i)} is no help here`
          : `${tag(i)}: ${a.val} + ${At(si)} = ${a.val} + ${show(a.srcVal)} = ${show(a.cand)}${si === 0 ? ' (fills the bag exactly)' : a.srcVal === 0 ? ` (nothing fits in the ${si} left: that space stays empty)` : ''}`;
      if (event === 'update') {
        f.caption = `${base} → ${a.outcome === 'improves' ? `more than ${show(a.old)}: ${At(c)} becomes ${show(tab[c])}` : a.outcome === 'tie' ? `equal to ${show(a.old)}: max keeps it` : `not more than ${show(a.old)}: keep it`}`;
      } else f.caption = `${base} — compare with ${At(c)} = ${show(a.old)}`;
    } else if (event === 'compare') {
      const cv2 = show(a.cand), ov = show(a.old);
      f.caption = a.outcome === 'improves' ? `${cv2} > ${ov}: more value — update ${At(c)}`
        : a.outcome === 'tie' ? (s.op === '>=' ? `${cv2} >= ${ov}: a tie, and >= takes it` : `${cv2} > ${ov}? no, a tie: keep the first item found${Lt && Lt[c] != null ? ` (${tag(Lt[c])})` : ''}`)
          : `${cv2} > ${ov}? no — keep ${ov}`;
    } else if (event === 'write') {
      f.caption = `${At(c)}: ${strike.old} → ${show(tab[c])} — ${name(i)} plus the best for the ${c - a.w} left`;
    } else if (event === 'last') {
      f.caption = `${s.L}[${c}] = ${i}: remember the item that gave ${c} its best value (the walk back follows these)`;
    } else if (event === 'c-done') {
      const cc = g.vs.c, val = tab[cc];
      f.caption = val === -Infinity ? `${At(cc)} stays −∞: no items weigh exactly ${cc} together`
        : val === 0 ? `${At(cc)} stays 0: nothing fits in ${cc} — the bag stays empty`
          : s.desc ? `${At(cc)} = ${val} — but it was built from cells not filled yet`
            : `${At(cc)} = ${val} is final: no later step changes it, because larger capacities only read smaller ones`;
    } else if (event === 'pass-done') {
      const ch = g.passChanged;
      f.caption = `after ${tag(g.passItem)}: ${ch.length ? `${plural(ch.length, 'cell')} improved (${ch.join(', ')})` : 'no cell improved'} — answers so far use only the items seen`;
    } else if (event === 'walk') {
      const w = loc[s.W], p = Lt ? Lt[w] : null;
      f.caption = p != null && items[p] ? `${s.L}[${w}] = ${p}: ${name(p)} gave ${At(w)} = ${show(tab[w])} — take it`
        : w > 0 && tab[w] === -Infinity ? `${At(w)} is −∞: ${w} cannot be filled exactly, so there is nothing to walk back`
        : w > 0 ? `${s.L}[${w}] is None: nothing fits in ${w} — ${plural(w, 'unit')} of space stay${w === 1 ? 's' : ''} empty`
          : `${s.W} = 0: the bag is full`;
    } else if (event === 'pick') {
      f.caption = U && U.length ? `${s.U} gets ${tag(U.at(-1))} → [${U.map(tag).join(', ')}]` : `${s.U} is still empty`;
    } else if (event === 'step') {
      const w = loc[s.W];
      f.caption = `${s.W} = ${w}: ${w > 0 ? `${w} of space left (${At(w)} = ${show(tab[w])})` : 'no space left'}`;
    } else if (event === 'done') {
      const r = (st.ret || []).find((x) => x.id === g.id);
      let rv = r ? r.value : null;
      if (Array.isArray(rv) && rv[0] === '(tuple)') rv = rv.slice(1);
      const value = num(Array.isArray(rv) ? rv[0] : rv);
      const picked = Array.isArray(rv) && Array.isArray(rv[1]) && rv[1].every((p) => Number.isInteger(p) && items[p]) ? rv[1] : null;
      const ref = items.length ? (zo ? solve01(items, X) : solve(items, X, exact)) : null;
      const want = ref ? ref[X] : null;
      const right = want == null || value === want || (want === -Infinity && (value === -1 || value == null));
      const head = `call ${g.k} of ${callIds.length}: ${s.fn}(weights ${wl}, values ${vl}, ${X}) → `;
      const chain = f.chains[X];
      const list = picked || (chain ? chain.took : null);
      const wt = list ? list.reduce((q, p) => q + items[p].w, 0) : null;
      const itemsTxt = list && list.length ? `${list.map(tag).join(' + ')}, weight ${list.map((p) => items[p].w).join('+')} = ${wt} of ${X}, value ${list.map((p) => items[p].v).join('+')} = ${list.reduce((q, p) => q + items[p].v, 0)}${picked ? ' ✓' : ' (derived from the table: this code does not record the items)'}` : '';
      const work = `${g.tot.checks} item checks ${g.tot.checks === X * items.length ? '=' : '≤'} ${X} capacities × ${plural(items.length, 'item')} (${g.tot.tooHeavy} too heavy, ${g.tot.candidates} candidates, ${g.tot.improves} improvements): each cell reuses smaller cells already solved instead of trying every combination`;
      const flat = exact ? [] : tab.flatMap((x, k) => (k > 0 && x > 0 && x === tab[k - 1] ? [k] : []));
      const gw = exact || zeroOne ? [] : tab.flatMap((x, k) => { const gr = gfn(items, k); return gr !== x ? [`${k} (${gr} vs ${x})`] : []; });
      const r01 = items.length ? solve01(items, X)[X] : null;
      const parts = [`${head}${show(value)}${itemsTxt ? `: ${itemsTxt}` : ''}.`, `Table [${tab.map(show).join(', ')}].`, `${work}.`];
      if (right && wt != null && wt < X && !exact) parts.push(`${plural(X - wt, 'unit')} of space left empty: nothing fits in it — the best bag is not always a full one.`);
      if (flat.length) parts.push(`Extra space adds nothing at ${flat.join(', ')} (each equals the capacity one smaller).`);
      if (exact) { const un = tab.flatMap((x, k) => (x === -Infinity ? [k] : [])); if (un.length) parts.push(`Cannot be filled exactly: ${un.join(', ')}.`); }
      if (exact) parts.push(`This is the "fill exactly" version: starting at 0 would allow empty space and get ${show(solve(items, X, false)[X])}.`);
      else if (!zeroOne) parts.push(gw.length ? `Greedy (best value per unit first) is wrong at ${gw.join(', ')}.` : 'Greedy happens to match on every capacity here.');
      const unb = zo && items.length ? solve(items, X, false)[X] : null;
      if (zo) parts.push(unb > want ? `Unbounded knapsack (items reusable) gets ${unb}: counting down keeps each item to one use.` : `Unbounded knapsack gets the same ${unb} here.`);
      else if (r01 != null && !exact) parts.push(r01 < tab[X] ? `With each item at most once (0/1 knapsack) the best is ${r01}: reusing items is what makes ${show(tab[X])}.` : `0/1 knapsack (each item once) gets the same ${r01} here.`);
      f.caption = tab[0] !== 0 ? `${head}${show(value)}: ${At(0)} is ${show(tab[0])}, not 0, so no cell had a base case to build on.` : parts.join(' ');
      if (!right) {
        const r01v = solve01(items, X)[X], unbv = solve(items, X, false)[X];
        f.warn = zo ? (value === unbv ? `returned ${show(value)} — the unbounded answer (items reused); 0/1 knapsack gets ${show(want)}` : `returned ${show(value)}, but the most value for capacity ${X} with each item once is ${show(want)}`)
          : value === r01v && r01v !== want ? `returned ${show(value)} — the 0/1 answer (each item once); unbounded knapsack gets ${show(want)}`
          : `returned ${show(value)}, but the most value for capacity ${X} is ${show(want)}`;
      }
      f.tone = right && tab[0] === 0 ? 'good' : 'warn';
    } else {
      f.caption = inFill ? (g.vs ? (st.line === s.inner && s.order === 'capacity' ? `next item for ${At(g.vs.c)}` : `filling ${At(g.vs.c)}`) : 'filling the table')
        : g.walk.length ? `walking back: ${s.W} = ${loc[s.W]}` : g.ended ? `the table is complete: ${At(X)} = ${show(tab[X])}${s.walkLine ? ' — now walk back to find the items' : ''}` : `${s.fn}: capacities 0..${X}, weights ${wl}, values ${vl}`;
    }
    // Never-filled capacity: the loop stopped short.
    if (event === 'done' && s.order === 'capacity' && !s.desc && g.maxV < X && X > 0) f.warn = `${At(X)} was never filled: the capacity loop stops at ${g.maxV} — use range(1, ${s.X} + 1)`;
    if (f.warn && !f.tone) f.tone = 'warn';

    // Badges.
    const filled = tab.filter((x, k) => k > 0 && visited(k)).length;
    f.badges = [
      { text: g.done ? 'done' : inFill ? (s.order === 'capacity' ? `fill c = ${g.vs ? g.vs.c : '·'} / ${X}` : `pass ${g.passItem != null ? tag(g.passItem) : '·'}`) : s.walkLine && g.walk.length ? 'walk back' : 'table ready', tone: g.done ? 'good' : undefined },
      ...(callIds.length > 1 ? [{ text: `call ${g.k} of ${callIds.length}` }] : []),
      { text: `${plural(items.length, 'item')}` },
      { text: `capacity ${X}` },
      { text: `cells ${filled}/${X}`, title: 'Capacities 1..capacity the loops have reached' },
      { text: `candidates ${g.tot.candidates}`, title: `value + ${s.T}[c − weight] computed` },
      { text: `too heavy ${g.tot.tooHeavy}` },
      { text: `improvements ${g.tot.improves}` },
      exact ? { text: `−∞ cells ${tab.filter((x, k) => x === -Infinity && visited(k)).length}` } : { text: `empty cells ${tab.filter((x, k) => k > 0 && x === 0 && visited(k)).length}`, title: 'Capacities where nothing fits' },
      { text: `work ${g.tot.checks}/${X * items.length}`, title: `item checks so far, out of capacity × items = ${X} × ${items.length}: O(capacity × items)` },
    ];
    f.answer = g.done ? tab[X] : null;
    prev = f;
    return f;
  });
}
