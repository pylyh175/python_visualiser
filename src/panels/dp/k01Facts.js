/* ═══════════════ 0/1 knapsack facts (pure — no DOM, no state) ═══════════════
   2026-12-03 0/1 knapsack design. Reads the running code once (scan) and the
   tracer's per-step snapshots (analyse) for bottom-up 0/1 knapsack over a 2D
   table T = [[0] * (capacity + 1) for _ in range(n + 1)]: row i decides item
   i - 1 from row i - 1 only — leave it out (T[i - 1][c]) or put it in
   (v + T[i - 1][c - w]) — through skip / take variables and an if, or one
   T[i][c] = max(…) line with an else copy. Rows outer or capacities outer. An
   optional walk back (for i in range(n, 0, -1): if T[i][c] != T[i - 1][c]: …)
   lists the items. Frames carry `grid` (dpFacts.js); the 1D rolling array
   (for c in range(capacity, w - 1, -1)) is drawn by knapFacts.js in 0/1 mode. */

import { ID, codeLines, blockOf, defsOf, isIdx } from '../kits/sortFacts.js';
import * as knap from './knapFacts.js';

export const NEEDS = 'No 0/1 knapsack table found — needs dp = [[0] * (capacity + 1) for _ in range(n + 1)] with dp[i][c] from dp[i - 1][c] (leave item i - 1 out) and v + dp[i - 1][c - w] (put it in), or the 1D dp = [0] * (capacity + 1) filled with the capacity loop counting down. Memoised recursion is not drawn here.';

const plural = (k, w) => `${k} ${w}${k === 1 ? '' : 's'}`;
const esc = (ch) => ch.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const flex = (e) => e.replace(/\s+/g, '').split('').map(esc).join('\\s*');
const HUES = 8;
const IDX = `(?:${ID}\\s*\\[[^\\]]*\\]|${ID})`;
const squash = (e) => e.replace(/\s+/g, '');

function scan2(code) {
  const lines = codeLines(code);
  const L = (k) => lines[k - 1];
  const TAKE = new RegExp(`(${ID})\\s*\\[\\s*(${ID})\\s*(-\\s*1\\s*)?\\]\\s*\\[\\s*(${ID})\\s*-\\s*(${IDX})\\s*\\]`);
  let takeLine = 0, m = null, VX = null;
  for (let k = 1; k <= lines.length && !takeLine; k++) {
    const mm = TAKE.exec(L(k));
    if (!mm || !L(k).includes('+')) continue;
    const before = L(k).slice(0, mm.index), after = L(k).slice(mm.index + mm[0].length);
    const vm = new RegExp(`(${IDX})\\s*\\+\\s*$`).exec(before) || new RegExp(`^\\s*\\+\\s*(${IDX})`).exec(after);
    if (vm) { takeLine = k; m = mm; VX = squash(vm[1]); }
  }
  if (!takeLine) return null;
  const [, T, I, minus, C, WXraw] = m;
  const WX = squash(WXraw), sameRow = !minus;
  const def = defsOf(lines).filter((d) => d.body.includes(takeLine)).pop();
  if (!def) return null;
  const body = def.body;
  const find = (re) => body.find((ln) => re.test(L(ln))) ?? null;
  const INIT = new RegExp(`^\\s*${T}\\s*=\\s*\\[\\s*(?:\\[\\s*(.+?)\\s*\\]\\s*\\*\\s*\\(\\s*(${ID})\\s*\\+\\s*1\\s*\\)|\\[\\s*(.+?)\\s+for\\s+${ID}\\s+in\\s+range\\s*\\(\\s*(${ID})\\s*\\+\\s*1\\s*\\)\\s*\\])\\s+for\\s+${ID}\\s+in\\s+range\\s*\\(.+\\)\\s*\\]\\s*$`);
  const initLine = find(INIT);
  if (!initLine) return null;
  const im = INIT.exec(L(initLine));
  const X = im[2] ?? im[4];
  const around = body.filter((ln) => ln < takeLine && /^\s*for\b/.test(L(ln)) && blockOf(lines, ln).includes(takeLine));
  const iLoop = around.find((ln) => new RegExp(`^\\s*for\\s+${I}\\s+in\\s+range\\s*\\(\\s*1\\s*,`).test(L(ln)));
  const cLoop = around.find((ln) => new RegExp(`^\\s*for\\s+${C}\\s+in\\s+range\\s*\\(`).test(L(ln)));
  if (!iLoop || !cLoop) return null;
  const order = iLoop < cLoop ? 'item' : 'capacity';
  const [outer, inner] = order === 'item' ? [iLoop, cLoop] : [cLoop, iLoop];
  const outerBlock = new Set([outer, ...blockOf(lines, outer)]);
  const innerBody = new Set(blockOf(lines, inner));
  // Item weight / value: a variable set from WS[I - 1], or WS[I - 1] itself.
  const ofRow = (x) => new RegExp(`^(${ID})\\[${I}-1\\]$`).exec(x);
  const src = (x) => {
    const direct = ofRow(x);
    if (direct) return { arr: direct[1], line: null };
    const ln = find(new RegExp(`^\\s*${x}\\s*=\\s*(${ID})\\s*\\[\\s*${I}\\s*-\\s*1\\s*\\]\\s*$`));
    return ln ? { arr: new RegExp(`=\\s*(${ID})`).exec(L(ln))[1], line: ln } : null;
  };
  const ws = src(WX), vs = src(VX);
  if (!ws || !vs) return null;
  const writeLines = [...innerBody].filter((ln) => new RegExp(`^\\s*${T}\\s*\\[\\s*${I}\\s*\\]\\s*\\[\\s*${C}\\s*\\]\\s*=(?!=)`).test(L(ln)));
  if (!writeLines.length) return null;
  const shape = writeLines.includes(takeLine) ? 'max' : 'if';
  const sk = [...innerBody].map((ln) => [ln, new RegExp(`^\\s*(${ID})\\s*=\\s*${T}\\s*\\[\\s*${I}\\s*-\\s*1\\s*\\]\\s*\\[\\s*${C}\\s*\\]\\s*$`).exec(L(ln))]).find(([, x]) => x);
  const tv = new RegExp(`^\\s*(${ID})\\s*=\\s*`).exec(L(takeLine));
  const takeVar = shape === 'if' && tv && tv[1] !== T ? tv[1] : null;
  const skipVar = sk ? sk[1][1] : null;
  const improveLine = takeVar ? [...innerBody].find((ln) => new RegExp(`^\\s*if\\b.*\\b${takeVar}\\b.*(<=|<|>=|>)|^\\s*if\\b.*(<=|<|>=|>).*\\b${takeVar}\\b`).test(L(ln))) ?? null : null;
  let op = '>';
  if (improveLine) {
    const t = L(improveLine);
    const mo = /(<=|>=|<|>)/.exec(t)[1];
    const takeFirst = t.indexOf(takeVar) < t.indexOf(mo);
    op = (takeFirst ? mo : { '<': '>', '<=': '>=', '>': '<', '>=': '<=' }[mo]) === '>=' ? '>=' : '>';
  }
  const W = flex(WX);
  const guardLine = [...innerBody].find((ln) => new RegExp(`^\\s*if\\s+(?:${W}\\s*(?:>|<=)\\s*${C}|${C}\\s*(?:>=|<)\\s*${W}|${C}\\s*-\\s*${W}\\s*(?:>=|<)\\s*0)\\s*:`).test(L(ln))) ?? null;
  const sc = {
    dim: 2, fn: def.fn, T, I, C, X, WX, VX, WS: ws.arr, VS: vs.arr, wLine: ws.line, vLine: vs.line, sameRow, order, outer, inner, outerBlock, innerBody,
    initLine, takeLine, takeVar, skipLine: sk ? sk[0] : null, skipVar, shape, writeLines, improveLine, op, guardLine, lines,
  };
  // Walk back: for WI in range(n, 0, -1): if T[WI][WC] != T[WI - 1][WC]: U.append(WI - 1); WC -= …
  const CMP = new RegExp(`^\\s*if\\s+${T}\\s*\\[\\s*(${ID})\\s*\\]\\s*\\[\\s*(${ID})\\s*\\]\\s*(?:!=|>)\\s*${T}\\s*\\[\\s*\\1\\s*-\\s*1\\s*\\]\\s*\\[\\s*\\2\\s*\\]\\s*:`);
  const cmpLine = body.find((ln) => !outerBlock.has(ln) && CMP.test(L(ln)));
  if (cmpLine) {
    const [, WI, WC] = CMP.exec(L(cmpLine));
    sc.cmpLine = cmpLine; sc.WI = WI; sc.WC = WC;
    sc.walkLoop = body.filter((ln) => ln < cmpLine && new RegExp(`^\\s*for\\s+${WI}\\s+in\\s+range\\s*\\(`).test(L(ln))).pop() ?? null;
    const blk = blockOf(lines, cmpLine);
    sc.appendLine = blk.find((ln) => new RegExp(`^\\s*(${ID})\\.append\\s*\\(`).test(L(ln))) ?? null;
    if (sc.appendLine) sc.U = new RegExp(`^\\s*(${ID})`).exec(L(sc.appendLine))[1];
    sc.stepLine = blk.find((ln) => new RegExp(`^\\s*${WC}\\s*-=`).test(L(ln))) ?? null;
    sc.reverseLine = sc.U ? body.find((ln) => ln > cmpLine && new RegExp(`^\\s*${sc.U}\\s*(?:\\.reverse\\s*\\(|=\\s*${sc.U}\\s*\\[\\s*::\\s*-1\\s*\\])`).test(L(ln))) ?? null : null;
  }
  return sc;
}

export function scan(code) {
  const s2 = scan2(code);
  if (s2) return s2;
  const s1 = knap.scan(code);
  return s1 ? { ...s1, dim: 1 } : null;
}

export const legend = (s) => (s && s.dim === 1 ? knap.legend(s) : [
  ['cur', 'cell being filled'],
  ['up', 'skip: the cell above (item left out)'],
  ['src', 'take: row above, w columns left'],
  ['win', 'just written'],
  ['changed', 'this item raised the value'],
  ['unset', 'not filled yet'],
  ['walk', 'walk back'],
  ['diff', 'greedy differs'],
]);

// Reference answers per capacity: 0/1, unbounded, greedy (each item once).
function solve01(items, X) {
  const best = Array(X + 1).fill(0);
  for (const it of items) for (let c = X; c >= it.w && it.w > 0; c--) best[c] = Math.max(best[c], it.v + best[c - it.w]);
  return best;
}
function solveUnb(items, X) {
  const best = Array(X + 1).fill(0);
  for (let c = 1; c <= X; c++) for (const it of items) if (it.w > 0 && it.w <= c) best[c] = Math.max(best[c], it.v + best[c - it.w]);
  return best;
}
function greedy01(items, cap) {
  let val = 0;
  for (const x of items.map((x, k) => ({ ...x, k })).filter((x) => x.w > 0).sort((a, b) => b.v / b.w - a.v / a.w || a.k - b.k)) if (x.w <= cap) { cap -= x.w; val += x.v; }
  return val;
}
const rate = (it) => { const r = it.v / it.w; return Number.isInteger(r) ? String(r) : r.toFixed(2).replace(/0$/, ''); };

export function analyse(steps, s) {
  if (s.dim === 1) return knap.analyse(steps, s, { zeroOne: true });
  const callIds = [];
  for (const st of steps) for (const fr of (st && st.stack) || []) if (fr.fn === s.fn && !callIds.includes(fr.id)) callIds.push(fr.id);
  let cur = null, prev = null;
  const fresh = (id) => ({
    id, k: callIds.indexOf(id) + 1, at: null, curI: 0, curC: 0, rowI: null, rowOpen: false, colC: null, colOpen: false, dec: {}, why: {},
    changed: new Set(), walk: [], done: false, ended: false, started: false, warned: new Set(),
    tot: { cells: 0, heavy: 0, takes: 0, skips: 0, ties: 0 }, maxC: 0,
  });
  const num = (x) => (x === 'inf' || x === 'Infinity' ? Infinity : x === '-inf' || x === '-Infinity' ? -Infinity : x);
  const show = (x) => { x = num(x); return x === -Infinity ? '−∞' : x === Infinity ? '∞' : x == null ? '·' : String(x); };
  const key = (r, k) => `${r},${k}`;
  const line = (k) => (s.lines[k - 1] || '').trim();

  return steps.map((st, idx) => {
    const stack = (st && st.stack) || [];
    const top = stack[stack.length - 1] || {};
    const loc = (st && st.locals) || {};
    const Tr = loc[s.T];
    if (top.fn !== s.fn || !Array.isArray(Tr) || !Tr.length || !Tr.every(Array.isArray)) return null;
    if (!cur || cur.id !== top.id) { cur = fresh(top.id); prev = null; }
    const g = cur;
    const before = steps[idx - 1];
    const ran = before && (before.stack || []).at(-1)?.id === top.id ? before.line : null;
    const tab = Tr.map((r) => r.map(num));
    const R = tab.length, cols = tab[0].length, X = cols - 1;
    const At = (r, k) => `${s.T}[${r}][${k}]`;
    const items = Array.isArray(loc[s.WS]) && Array.isArray(loc[s.VS]) ? loc[s.WS].map((w, k) => ({ w, v: loc[s.VS][k] })) : [];
    const tag = (k) => `#${k}`;
    const name = (k) => (items[k] ? `#${k} (w ${items[k].w}, v ${items[k].v})` : tag(k));
    const hueOf = (k) => (Number.isInteger(k) && k >= 0 ? k % HUES : null);
    const i = loc[s.I], c = loc[s.C];
    const inFill = s.outerBlock.has(st.line);
    if (inFill) g.started = true;
    if (g.started && !inFill) g.ended = true;
    let event = 'loop', warn = '', note = '', writes = [];
    const warnOnce = (k, msg) => { if (!g.warned.has(k)) { g.warned.add(k); warn = msg; } };
    const rets = new Set((st.ret || []).map((r) => r.id));
    const pt = s.shape === 'max' && prev ? prev.table : tab;

    // ── A new cell (i, c) inside the inner loop ──
    const okCell = inFill && Number.isInteger(i) && Number.isInteger(c) && i >= 1 && i < R && c >= 0 && c < cols && items[i - 1];
    if (okCell && s.innerBody.has(st.line) && (!g.at || g.at.i !== i || g.at.c !== c)) {
      const it = items[i - 1];
      g.at = { i, c, k: i - 1, w: it.w, v: it.v, heavy: it.w > c, skip: tab[i - 1][c], take: null, outcome: null, shownSkip: false };
      g.curI = i; g.curC = c; g.tot.cells++;
      if (g.at.heavy) g.tot.heavy++;
      if (c > g.maxC) g.maxC = c;
    }
    const a = g.at;
    const same = a && okCell && a.i === i && a.c === c;
    const computeTake = (tb) => {
      const row = s.sameRow ? a.i : a.i - 1, sc = a.c - a.w, wrap = sc < 0, si = wrap ? sc + cols : sc;
      a.srcRow = row; a.srcC = si; a.wrap = wrap; a.srcVal = tb[row][si]; a.take = a.v + a.srcVal;
      if (wrap) warnOnce('wrap', `c − w = ${a.c} − ${a.w} = ${sc} is negative: Python reads ${At(row, sc)} as ${At(row, si)}, the end of the row — check ${s.WX} <= ${s.C} first`);
      else if (s.sameRow) warnOnce('same', `take reads ${At(a.i, `${a.c} − ${a.w}`)}, its own row, which may already hold ${tag(a.k)} — so the item can be used again: this computes unbounded knapsack. Read row ${s.I} − 1`);
    };
    const decide = () => {
      if (a.outcome) return;
      if (a.heavy) { a.outcome = 'heavy'; return; }
      a.outcome = a.take > a.skip ? 'take' : a.take === a.skip ? 'tie' : 'skip';
      if (a.outcome === 'take') g.tot.takes++; else if (a.outcome === 'skip') g.tot.skips++; else g.tot.ties++;
    };

    // The inner loop line ran and moved into its body: a new cell (not the loop exit).
    if (same && inFill && ran === s.inner && st.line !== s.outer && st.line !== s.inner) event = 'cell-start';
    if (same && s.skipLine && ran === s.skipLine) { event = 'skip'; a.shownSkip = true; }
    if (same && s.guardLine && ran === s.guardLine) { a.shownSkip = true; event = a.heavy ? 'too-heavy' : 'fits'; }
    if (same && s.shape === 'if' && ran === s.takeLine && a.take == null) { computeTake(tab); event = 'take'; }
    if (same && s.improveLine && ran === s.improveLine && a.take != null) { decide(); event = 'compare'; }
    if (same && s.writeLines.includes(ran)) {
      a.shownSkip = true;
      if (!a.heavy && a.take == null) computeTake(pt);
      decide();
      event = a.heavy ? 'copy' : 'write';
      writes = [key(i, c)];
      const takenHere = a.outcome === 'take' || (a.outcome === 'tie' && s.op === '>=');
      g.dec[key(i, c)] = a.heavy ? 'heavy' : takenHere ? 'take' : a.outcome;
      if (a.outcome === 'tie' && s.op === '>=') note = `>= takes the item on a tie: ${At(i, c)} has the same value either way, so the walk back still reads it as "left out"`;
      // The frozen recurrence for this cell.
      g.why[key(i, c)] = a.heavy
        ? [{ text: `${At(i, c)} = skip ${At(i - 1, c)} = ${show(a.skip)}` }, { text: ` (${tag(a.k)} too heavy: ${a.w} > ${a.c})`, cls: 'skip' }]
        : [{ text: `${At(i, c)} = max(` }, { text: `skip ${At(i - 1, c)}=${show(a.skip)}`, cls: a.outcome !== 'take' ? 'best' : undefined }, { text: ', ' },
          { text: `take ${a.v}+${At(a.srcRow, a.srcC)}=${show(a.take)}`, cls: a.outcome === 'take' || (a.outcome === 'tie' && s.op === '>=') ? 'best' : undefined }, { text: `) = ${show(tab[i][c])}` }];
    }

    // Row (or column) boundaries.
    if (s.order === 'item' && inFill && ran === s.outer && Number.isInteger(i) && st.line !== s.outer && g.rowI !== i) {
      g.rowI = i; g.rowOpen = true; g.changed = new Set(); g.curI = i; g.curC = 0; event = 'row-start';
    }
    if (s.order === 'item' && g.rowOpen && (st.line === s.outer || !inFill) && ran !== s.outer && event === 'loop') {
      g.rowOpen = false; event = 'row-done';
      const r = g.rowI, it = items[r - 1];
      g.changed = new Set(tab[r].flatMap((x, k) => (k > 0 && x !== tab[r - 1][k] ? [key(r, k)] : [])));
      if (it && s.guardLine) for (let k = 1; k < cols; k++) if (it.w > k && tab[r][k] !== tab[r - 1][k]) { warnOnce('copy', `${At(r, k)} = ${show(tab[r][k])}, but the row above has ${show(tab[r - 1][k])}: ${tag(r - 1)} is too heavy there, so the cell must copy from above (the else branch)`); break; }
    }
    if (s.order === 'capacity' && inFill && ran === s.outer && Number.isInteger(c) && st.line !== s.outer && g.colC !== c) {
      g.colC = c; g.colOpen = true; g.changed = new Set(); g.curC = c; g.curI = 0; event = 'col-start';
    }
    if (s.order === 'capacity' && g.colOpen && (st.line === s.outer || !inFill) && ran !== s.outer && event === 'loop') {
      g.colOpen = false; event = 'col-done';
      g.changed = new Set(Object.keys(g.dec).filter((kk) => kk.endsWith(`,${g.colC}`) && g.dec[kk] === 'take'));
    }
    if (ran === s.initLine) event = 'init';
    if (s.wLine && ran === s.wLine && inFill) event = 'item-w';
    if (s.vLine && ran === s.vLine && inFill) event = 'item-v';

    // Walk back.
    const wi = loc[s.WI], wc = loc[s.WC];
    if (s.cmpLine && !inFill && st.line === s.cmpLine && Number.isInteger(wi) && Number.isInteger(wc)) {
      event = 'walk-check';
      g.changed = new Set();
      if (!g.walk.length || g.walk.at(-1).join() !== [wi, wc].join()) g.walk.push([wi, wc]);
    }
    if (s.cmpLine && !inFill && ran === s.cmpLine && g.walk.length) event = 'walk-decide';
    if (s.appendLine && ran === s.appendLine) event = 'pick';
    if (s.stepLine && ran === s.stepLine) event = 'step';
    if (s.reverseLine && ran === s.reverseLine) event = 'reverse';
    if (s.cmpLine && !inFill && g.walk.length && ran === s.walkLoop && st.line !== s.cmpLine) {
      const [lr, lc] = g.walk.at(-1);
      const end = [lr - 1, Number.isInteger(wc) ? wc : lc];
      if (g.walk.at(-1).join() !== end.join() && end[0] === 0 && isIdx(end[1], cols)) { g.walk.push(end); event = 'walk-end'; }
    }
    if (rets.has(g.id)) { event = 'done'; g.done = true; }

    // ── Cells ──
    const visited = (r, k) => r === 0 || k === 0 || g.ended || (g.started && (s.order === 'item'
      ? r < g.curI || (r === g.curI && k <= g.curC)
      : k < g.curC || (k === g.curC && r <= g.curI)));
    const tags = {};
    const add = (r, k, t) => { if (isIdx(r, R) && isIdx(k, cols)) (tags[key(r, k)] || (tags[key(r, k)] = [])).push(t); };
    for (let r = 0; r < R; r++) for (let k = 0; k < cols; k++) if (!visited(r, k)) add(r, k, 'unset');
    const live = inFill && same && st.line !== s.outer && st.line !== s.inner;
    if (live) {
      add(i, c, 'cur');
      if (a.shownSkip || a.take != null) add(i - 1, c, 'up');
      if (a.take != null) add(a.srcRow, a.srcC, a.wrap || s.sameRow ? 'wrap' : 'src');
    } else if (inFill && g.at && event !== 'row-done' && event !== 'col-done') add(g.curI, g.curC, 'cur');
    if (writes.length) add(i, c, 'win');
    for (const kk of g.changed) { const [r, k] = kk.split(',').map(Number); add(r, k, 'changed'); }
    for (const [r, k] of g.walk) add(r, k, 'walk');
    if (g.done) add(R - 1, X, 'final');

    // Arrows: the live decision; the walk back.
    const arrows = [];
    if (live) {
      const st2 = (who) => (a.outcome == null ? 'try' : a.outcome === 'heavy' ? (who === 'skip' ? 'win' : 'lose')
        : a.outcome === 'tie' ? 'tie' : a.outcome === who ? 'win' : 'lose');
      if (a.shownSkip || a.take != null) arrows.push({ from: [i - 1, c], to: [i, c], label: 'skip', state: st2('skip') });
      if (a.take != null) arrows.push({ from: [a.srcRow, a.srcC], to: [i, c], label: `${tag(a.k)} +${a.v}`, state: a.wrap || s.sameRow ? 'wrap' : st2('take'), ...(a.wrap || s.sameRow ? {} : { hue: hueOf(a.k) }) });
    }
    for (let q = 1; q < g.walk.length; q++) {
      const [r1, k1] = g.walk[q - 1], [r2, k2] = g.walk[q];
      const took = k2 !== k1;
      arrows.push({ from: [r1, k1], to: [r2, k2], label: took && items[r1 - 1] ? `${tag(r1 - 1)} +${items[r1 - 1].v}` : 'out', state: 'walk', ...(took ? { hue: hueOf(r1 - 1) } : {}) });
    }

    // Each cell's sub label: +#k where the item went in, ↓ where it was too heavy.
    const subs = tab.map((row, r) => row.map((_, k) => {
      const d = g.dec[key(r, k)];
      return d === 'take' ? tag(r - 1) : d === 'heavy' ? '↓' : '';
    }));
    const subHues = tab.map((row, r) => row.map((_, k) => (g.dec[key(r, k)] === 'take' ? hueOf(r - 1) : null)));

    // Chains: walk back from any filled cell (hover).
    const chains = {};
    for (let r = 1; r < R; r++) for (let k = 1; k < cols; k++) {
      if (!visited(r, k) || (r === g.curI && k === g.curC && live)) continue;
      const cells = [[r, k]], picks = [], hues = [], took = [];
      let kk = k;
      for (let rr = r; rr >= 1; rr--) {
        const it = items[rr - 1];
        if (it && tab[rr][kk] !== tab[rr - 1][kk] && kk - it.w >= 0) { took.unshift(rr - 1); picks.push(`${tag(rr - 1)} +${it.v}`); hues.push(hueOf(rr - 1)); kk -= it.w; }
        else { picks.push('out'); hues.push(null); }
        cells.push([rr - 1, kk]);
      }
      const wt = took.reduce((p, q) => p + items[q].w, 0), vt = took.reduce((p, q) => p + items[q].v, 0);
      chains[key(r, k)] = { cells, picks, hues, text: took.length ? `${At(r, k)}: ${took.map(tag).join(' + ')} — weight ${took.map((q) => items[q].w).join('+')} = ${wt}, value ${took.map((q) => items[q].v).join('+')} = ${vt}${k - wt ? `, ${k - wt} left empty` : ''}` : `${At(r, k)}: nothing fits — value 0` };
    }

    // ── The frame ──
    const rowLabel = (r) => (r === 0 ? { text: 'no items', sub: 'row 0' } : items[r - 1] ? { text: `${tag(r - 1)} w${items[r - 1].w} v${items[r - 1].v}`, sub: `row ${r}`, hue: hueOf(r - 1) } : { text: `row ${r}` });
    const f = {
      name: s.T, event, call: g.k, calls: callIds.length, phase: inFill ? 'fill' : g.done ? 'done' : 'after',
      i: inFill ? i : null, c: inFill ? c : null, outcome: live ? a.outcome : null, totals: { ...g.tot }, table: tab, values: [],
      grid: {
        header: tab[0].map((_, k) => String(k)), corner: 'c →',
        rows: tab.map((row, r) => ({ ...rowLabel(r), values: row.map(show), subs: subs[r], hues: subHues[r] })),
        tags, arrows, chains, why: { ...g.why }, writes, focus: live ? [i, c] : g.walk.length ? g.walk.at(-1) : null,
        float: null,  // the tray shows skip vs take; a bubble would cover the row above
      },
      tone: '', warn, note, flashes: [],
      ran: ran && s.lines[ran - 1] != null && line(ran) ? { line: ran, text: line(ran) } : null,
    };

    // Decision tray: skip vs take.
    if (inFill && a && a.i === g.curI && a.c === g.curC) {
      const o = a.outcome;
      const skipState = o == null ? (a.shownSkip ? 'cur' : 'idle') : o === 'take' ? 'worse' : 'win';
      const takeState = a.heavy ? 'skip' : o == null ? (a.take != null ? 'cur' : 'idle') : o === 'take' ? 'win' : o === 'tie' ? 'tie' : 'worse';
      f.tray = {
        label: `${name(a.k)} at c = ${a.c}`,
        items: [
          { text: `skip ${show(a.skip)}`, state: skipState, badge: o === 'heavy' ? 'the only choice' : o === 'tie' ? (s.op === '>=' ? 'tie' : 'tie: item left out') : o === 'skip' ? 'skip wins' : `${At(a.i - 1, a.c)}` },
          a.heavy ? { text: 'take', state: 'skip', badge: `too heavy: ${a.w} > ${a.c}`, hue: hueOf(a.k) }
            : { text: a.take == null ? `take ${a.v} + ?` : `take ${a.v} + ${show(a.srcVal)} = ${show(a.take)}`, state: takeState, badge: o === 'take' ? 'take wins' : o === 'tie' ? (s.op === '>=' ? 'tie: >= takes it' : 'tie') : a.take == null ? `${rate(items[a.k])}/unit` : `${At(a.srcRow ?? a.i - 1, `${a.c} − ${a.w}`)}`, hue: hueOf(a.k) },
        ],
      };
      f.work = g.why[key(a.i, a.c)] || (a.take != null
        ? [{ text: `${At(a.i, a.c)} = max(skip ${At(a.i - 1, a.c)}=${show(a.skip)}, take ${a.v}+${At(a.srcRow, a.srcC)}=${show(a.take)})` }]
        : [{ text: `${At(a.i, a.c)} = max(skip ${At(a.i - 1, a.c)}=${show(a.skip)}, ` }, { text: a.heavy ? `${tag(a.k)} too heavy` : 'take …)', cls: a.heavy ? 'skip' : 'muted' }, ...(a.heavy ? [{ text: ')' }] : [])]);
    } else { f.tray = null; f.work = null; }

    // Greedy row (each item once) at the end of a call.
    f.rows = [];
    if (g.done && items.length) {
      const last = tab[R - 1];
      const gv = last.map((_, k) => greedy01(items, k));
      f.rows.push({ label: 'greedy (best value per unit first, each item once)', values: gv.map(String), tags: Object.fromEntries(gv.map((x, k) => [k, [x === last[k] ? 'same' : 'diff']])) });
    }

    // The items the walk back collected.
    const U = s.U && Array.isArray(loc[s.U]) ? loc[s.U] : null;
    const usedNote = (list) => {
      if (!list.length || !list.every((p) => items[p])) return '';
      const wt = list.reduce((q, p) => q + items[p].w, 0), vt = list.reduce((q, p) => q + items[p].v, 0);
      return `weight ${list.map((p) => items[p].w).join('+')} = ${wt} / ${X} · value ${list.map((p) => items[p].v).join('+')} = ${vt}${wt <= X && vt === tab[R - 1][X] ? ' ✓' : ' ✗'}`;
    };
    f.used = U ? { label: s.U, items: U.map(tag), hues: U.map(hueOf), note: !inFill && (g.done || event === 'reverse' || event === 'walk-end') ? usedNote([...U].sort((p, q) => p - q)) : '' } : null;

    // ── Caption ──
    const wl = `[${items.map((x) => x.w).join(', ')}]`, vl = `[${items.map((x) => x.v).join(', ')}]`;
    const it = a ? items[a.k] : null;
    if (event === 'init') {
      f.caption = `${s.T}: ${R} rows (row 0 = no items, then one per item) × ${cols} columns (capacity 0..${X}), all 0 — row 0 and column 0 are the base cases: no items, or no space, is worth 0`;
    } else if (event === 'row-start') {
      const ri = items[i - 1];
      f.caption = ri ? `row ${i}: decide ${name(i - 1)} for every capacity — leave it out (copy the cell above) or put it in (its value + the row above, ${ri.w} columns left)` : `row ${i}`;
    } else if (event === 'col-start') {
      f.caption = `column ${c}: capacity ${c}, item by item — each row decides one item using the row above`;
    } else if (event === 'item-w') {
      f.caption = `${s.WX} = ${s.WS}[${i} − 1] = ${loc[s.WX]}: row ${i} decides ${tag(i - 1)}, weight ${loc[s.WX]}`;
    } else if (event === 'item-v') {
      f.caption = `${s.VX} = ${s.VS}[${i} − 1] = ${loc[s.VX]}: ${tag(i - 1)} is worth ${loc[s.VX]}`;
    } else if (event === 'cell-start') {
      f.caption = `${s.C} = ${c}: fill ${At(i, c)} — the best value for capacity ${c} using the first ${plural(i, 'item')}`;
    } else if (event === 'skip') {
      f.caption = `${s.skipVar} = ${At(i - 1, c)} = ${show(a.skip)}: leave ${tag(a.k)} out — the best for capacity ${c} without it, from the row above`;
    } else if (event === 'too-heavy') {
      f.caption = `${tag(a.k)} weighs ${a.w} > ${c}: it does not fit — the only choice is to leave it out`;
    } else if (event === 'fits') {
      f.caption = `${tag(a.k)} weighs ${a.w} ≤ ${c}: it fits — compare leaving it out with putting it in`;
    } else if (event === 'take') {
      f.caption = a.wrap ? `${s.takeVar} = ${a.v} + ${At(a.srcRow, `${c} − ${a.w}`)} = ${a.v} + ${At(a.srcRow, c - a.w)}, which wraps around to ${At(a.srcRow, a.srcC)} = ${show(a.srcVal)}`
        : `${s.takeVar} = ${a.v} + ${At(a.srcRow, c - a.w)} = ${a.v} + ${show(a.srcVal)} = ${show(a.take)}: put ${tag(a.k)} in, plus the best for the ${c - a.w} left ${s.sameRow ? 'from this same row' : 'without it (row above)'}${c - a.w === 0 ? ' — it fills the bag exactly' : a.srcVal === 0 ? ' — nothing fits there' : ''}`;
    } else if (event === 'compare') {
      const tv2 = show(a.take), sv = show(a.skip);
      f.caption = a.outcome === 'take' ? `${tv2} ${s.op} ${sv}: putting ${tag(a.k)} in is worth more — take it`
        : a.outcome === 'tie' ? (s.op === '>=' ? `${tv2} >= ${sv}: a tie, and >= takes ${tag(a.k)}` : `${tv2} > ${sv}? no, a tie — leave ${tag(a.k)} out (same value either way)`)
          : `${tv2} > ${sv}? no — leaving ${tag(a.k)} out is worth more`;
    } else if (event === 'copy') {
      f.caption = `${At(i, c)} = ${show(tab[i][c])}: copied from above — ${tag(a.k)} does not fit in ${c}`;
    } else if (event === 'write') {
      const base = s.shape === 'max' ? `${At(i, c)} = max(skip ${show(a.skip)}, take ${a.v} + ${At(a.srcRow, a.srcC)} = ${show(a.take)}) = ${show(tab[i][c])}` : `${At(i, c)} = ${show(tab[i][c])}`;
      f.caption = `${base}: ${a.outcome === 'take' ? `${tag(a.k)} goes in` : a.outcome === 'tie' ? (s.op === '>=' ? `a tie — >= puts ${tag(a.k)} in` : `a tie — ${tag(a.k)} stays out`) : `${tag(a.k)} stays out`}`;
    } else if (event === 'row-done') {
      const ch = [...g.changed].map((kk) => kk.split(',')[1]);
      f.caption = `row ${g.rowI} done: ${ch.length ? `${tag(g.rowI - 1)} raised the value at capacit${ch.length === 1 ? 'y' : 'ies'} ${ch.join(', ')}` : `${tag(g.rowI - 1)} never helped — the row is a copy of the one above`} (outlined)`;
    } else if (event === 'col-done') {
      f.caption = `column ${g.colC} done: with all items, capacity ${g.colC} is worth at most ${show(tab[R - 1][g.colC])}`;
    } else if (event === 'walk-check') {
      f.caption = `row ${wi}, c = ${wc}: did ${tag(wi - 1)} change the value? Compare ${At(wi, wc)} = ${show(tab[wi][wc])} with the cell above, ${At(wi - 1, wc)} = ${show(tab[wi - 1][wc])}`;
    } else if (event === 'walk-decide') {
      const [r0, c0] = g.walk.at(-1), up = tab[r0 - 1][c0], here = tab[r0][c0], k = r0 - 1;
      f.caption = here !== up ? `${show(here)} ≠ ${show(up)}: ${name(k)} was taken — record it, then move up a row and ${items[k] ? items[k].w : '?'} columns left`
        : `${show(here)} = ${show(up)}: ${tag(k)} was left out — move straight up`;
    } else if (event === 'pick') {
      f.caption = U && U.length ? `${s.U} gets ${tag(U.at(-1))} → [${U.map(tag).join(', ')}]` : `${s.U} is still empty`;
    } else if (event === 'step') {
      f.caption = `${s.WC} = ${wc}: ${wc} of space left for the items above`;
    } else if (event === 'walk-end') {
      f.caption = `row 0: no items left to decide${wc > 0 ? ` — ${plural(wc, 'unit')} of space stay${wc === 1 ? 's' : ''} empty` : ' — the bag is full'}`;
    } else if (event === 'reverse') {
      f.caption = `${s.U} reversed → [${(U || []).map(tag).join(', ')}]: the walk went bottom-up, so it found the items last-first`;
    } else if (event === 'done') {
      const r = (st.ret || []).find((x) => x.id === g.id);
      let rv = r ? r.value : null;
      if (Array.isArray(rv) && rv[0] === '(tuple)') rv = rv.slice(1);
      const value = num(Array.isArray(rv) ? rv[0] : rv);
      const ref = solve01(items, X), want = ref[X], unb = solveUnb(items, X)[X];
      const right = value === want;
      const picked = Array.isArray(rv) && Array.isArray(rv[1]) && rv[1].every((p) => Number.isInteger(p) && items[p]) ? rv[1] : null;
      const ch = chains[key(R - 1, X)];
      const list = picked || (ch ? ch.picks.flatMap((p) => (p === 'out' ? [] : [Number(p.slice(1).split(' ')[0])])).sort((p, q) => p - q) : null);
      const wt = list ? list.reduce((q, p) => q + items[p].w, 0) : null;
      const head = `call ${g.k} of ${callIds.length}: ${s.fn}(weights ${wl}, values ${vl}, ${X}) → `;
      const vt = list ? list.reduce((q, p) => q + items[p].v, 0) : null;
      const adds = wt != null && wt <= X && vt === value;
      const itemsTxt = list && list.length ? `${list.map(tag).join(' + ')}, weight ${list.map((p) => items[p].w).join('+')} = ${wt} of ${X}, value ${list.map((p) => items[p].v).join('+')} = ${vt}${picked ? (adds ? ' ✓' : ' ✗ (does not add up)') : ' (found by walking back the table)'}` : '';
      const n = R - 1;
      const parts = [`${head}${show(value)}${itemsTxt ? `: ${itemsTxt}` : ''}.`, `Last row [${tab[R - 1].map(show).join(', ')}].`,
        `${g.tot.cells} cells ${g.tot.cells === n * X ? '=' : '≤'} ${plural(n, 'item')} × ${X} capacities (${g.tot.heavy} too heavy; take won ${g.tot.takes}, skip won ${g.tot.skips}, ${plural(g.tot.ties, 'tie')}): each cell is one in-or-out decision built on the row above.`];
      if (right && wt != null && wt < X) parts.push(`${plural(X - wt, 'unit')} of space left empty.`);
      if (list && right) {
        const never = items.map((_, k) => k).filter((k) => !list.includes(k));
        if (never.length) {
          const best = items.reduce((b, x, k) => (x.w > 0 && x.v / x.w > items[b].v / items[b].w ? k : b), 0);
          parts.push(`Not taken: ${never.map(tag).join(', ')}${never.includes(best) ? ` — ${tag(best)} is worth the most per unit (${rate(items[best])}) yet is left out` : ''}.`);
        }
      }
      const last = tab[R - 1];
      const gw = last.flatMap((x, k) => { const gr = greedy01(items, k); return gr !== x ? [`${k} (${gr} vs ${show(x)})`] : []; });
      parts.push(gw.length ? `Greedy (best value per unit first) is wrong at ${gw.join(', ')}.` : 'Greedy happens to match on every capacity here.');
      parts.push(unb > want ? `Unbounded knapsack (items reusable) gets ${unb}: here row i reads row i − 1, the answers without that item, so no item is counted twice.` : `Unbounded knapsack gets the same ${unb} here.`);
      f.caption = parts.join(' ');
      if (!right) f.warn = value === unb ? `returned ${show(value)} — the unbounded answer (items reused); 0/1 knapsack gets ${want}` : `returned ${show(value)}, but the most value for capacity ${X} with each item once is ${want}`;
      if (g.maxC < X && X > 0) f.warn = `column ${X} was never filled: the capacity loop stops at ${g.maxC} — use range(1, ${s.X} + 1)`;
      f.tone = right ? 'good' : 'warn';
    } else {
      f.caption = inFill ? (st.line === s.inner && a ? `${At(a.i, a.c)} done — next ${s.order === 'item' ? 'capacity' : 'item'}` : a ? `filling ${At(g.curI, g.curC)}` : 'filling the table')
        : g.walk.length ? `walking back: row ${wi}, c = ${wc}` : g.ended ? (s.U && ran && line(ran).replace(/\s/g, '') === `${s.U}=[]` ? `${s.U} = []: the walk back collects the items here`
          : s.WC && ran && line(ran).startsWith(`${s.WC} =`) ? `${s.WC} = ${show(loc[s.WC])}: start at the bottom-right cell, ${At(R - 1, X)} = ${show(tab[R - 1][X])}, all items and full capacity`
          : `the table is complete: ${At(R - 1, X)} = ${show(tab[R - 1][X])}${s.cmpLine ? ' — now walk back to find the items' : ''}`) : `${s.fn}: weights ${wl}, values ${vl}, capacity ${X}`;
    }
    if (f.warn && !f.tone) f.tone = 'warn';

    // Badges.
    const n = R - 1;
    f.badges = [
      { text: g.done ? 'done' : inFill ? (s.order === 'item' ? `row ${g.curI}/${n} · ${tag(g.curI - 1)}` : `column ${g.curC}/${X}`) : g.walk.length ? 'walk back' : 'table ready', tone: g.done ? 'good' : undefined },
      ...(callIds.length > 1 ? [{ text: `call ${g.k} of ${callIds.length}` }] : []),
      { text: plural(items.length, 'item') },
      { text: `capacity ${X}` },
      { text: `cells ${g.tot.cells}/${n * X}`, title: 'Cells decided: one per item and capacity 1..capacity' },
      { text: `too heavy ${g.tot.heavy}` },
      { text: `take won ${g.tot.takes}` },
      { text: `skip won ${g.tot.skips}` },
      { text: `ties ${g.tot.ties}` },
      { text: `work ${g.tot.cells}/${n * X}`, title: `O(n × capacity) = ${n} × ${X}` },
    ];
    f.answer = g.done ? tab[R - 1][X] : null;
    prev = f;
    return f;
  });
}
