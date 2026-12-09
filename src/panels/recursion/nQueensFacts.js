/* ═══════════════ N-Queens facts (pure — no DOM, no state) ═══════════════
   2026-12-09 N-Queens design. scan() finds backtracking that puts one queen per row: a
   function of `row` with a loop over the columns that places a queen, calls itself for
   row + 1 and takes the queen back. Where the queens are:
     board   board[row][col] = "Q": a square that is not empty holds a queen
     append  queens.append(col) … queens.pop(): queens[k] is row k's column
     index   queens[row] = col: the rows before the call's are filled, later ones are old
   How a square is checked: sets that hold the columns and diagonals taken (`sets`), a
   helper such as is_safe, or the `if` alone. A function around the backtracking makes the
   examples; without one, each call from outside does.

   analyse() reads the trace: every example with its calls, the columns each call tries,
   the solutions and the dead ends, and the queens and sets at every step. frameAt() is
   all the pane draws for one step.

   A try, `it`: { s, end, row, col, by, check, cont, placed, undo, child, before }: its
   first and last step, the square, the queens that attack it when it starts, when the
   check and `continue` run, when the queen was placed and taken back, the call it made,
   and what the board and sets were before it. */

import { ID, codeLines, defsOf, blockOf } from '../kits/sortFacts.js';
import { plural, same, topId } from '../kits/traceKit.js';
import { paramsOf, valueIn, findCalls, placeAt, runCells, bannerAt, madeBy } from './callFacts.js';
import { escapeHtml } from '../../utils.js';

export const DRAW = 10;   // the largest board that is drawn
export const GALLERY = 12;   // solutions shown as boards
const MAX = 20;   // a larger n is something else
// How many ways n queens have, n = 0 … 12.
export const WAYS = [1, 1, 0, 0, 2, 10, 4, 40, 92, 352, 724, 2680, 14200];
export const KINDS = { col: 'column', pos: '/ diagonal', neg: '\\ diagonal', row: 'row' };
export const SIGNS = { col: '|', pos: '/', neg: '\\', row: '—' };

const FOR = new RegExp(`^\\s*for\\s+(${ID})\\s+in\\s+range\\s*\\((.+)\\)\\s*:`);
const norm = (e) => e.replace(/\s+/g, '');

export function scan(code) {
  const lines = codeLines(code), text = (ln) => lines[ln - 1], defs = defsOf(lines);
  for (const d of defs) {
    const self = new RegExp(`\\b${d.fn}\\s*\\((.*)\\)`);
    if (d.body.some((ln) => /\byield\b/.test(text(ln)))) continue;
    const loop = d.body.find((ln) => FOR.test(text(ln)) && blockOf(lines, ln).some((k) => self.test(text(k))));
    if (!loop) continue;
    const body = blockOf(lines, loop), col = FOR.exec(text(loop))[1], call = body.find((ln) => self.test(text(ln)));
    const row = paramsOf(text(d.line)).find((p) => new RegExp(`\\b${p}\\s*\\+\\s*1\\b`).test(self.exec(text(call))[1]));
    if (!row) continue;
    const before = body.filter((ln) => ln < call), q = placeIn(text, before, row, col);
    if (!q) continue;
    const base = d.body.filter((ln) => ln < loop).map((ln) => ({ ln, m: new RegExp(`^\\s*if\\s+${row}\\s*(?:==|>=)\\s*(.+?)\\s*:`).exec(text(ln)) })).find((x) => x.m);
    if (!base) continue;

    const sets = before.map((ln) => new RegExp(`^\\s*(${ID})\\.add\\(\\s*(.+?)\\s*\\)\\s*$`).exec(text(ln))).filter(Boolean)
      .map(([, name, e]) => ({ name, expr: e.trim(), ...kindOf(e, row, col) })).filter((x) => x.kind);
    const check = before.find((ln) => ln < q.place && /^\s*if\b/.test(text(ln))) || -1;
    const names = check > 0 ? [...text(check).matchAll(new RegExp(`\\b(${ID})\\s*\\(`, 'g'))].map((m) => m[1]) : [];
    const h = defs.find((x) => x !== d && names.includes(x.fn));
    const hLoop = h && h.body.map((ln) => new RegExp(`^\\s*for\\s+(${ID})(?:\\s*,\\s*${ID})?\\s+in\\s+(?:range|enumerate)\\s*\\(`).exec(text(ln))).find(Boolean);

    // Where a solution goes, in the base case.
    const outs = blockOf(lines, base.ln).map((ln) => ({ ln, t: text(ln) }));
    const kept = outs.map((x) => ({ ...x, m: new RegExp(`(${ID})\\.append\\s*\\(`).exec(x.t) })).find((x) => x.m && x.m[1] !== q.list);
    const counted = !kept && outs.map((x) => ({ ...x, m: new RegExp(`^\\s*(${ID})\\s*\\+=\\s*1\\s*$`).exec(x.t) })).find((x) => x.m);
    const printed = !kept && !counted && outs.find((x) => /\bprint\s*\(/.test(x.t));
    const out = kept || counted || printed;

    const inner = new Set([d.line, ...d.body]);
    const wrap = defs.find((x) => x !== d && x !== h && x.body.some((ln) => !inner.has(ln) && self.test(text(ln))));
    return {
      fn: d.fn, row, col, loop, body: new Set(body), call, ...q, size: base.m[1], base: base.ln, check, cont: body.find((ln) => /^\s*continue\s*$/.test(text(ln))) || -1,
      sets, helper: h ? { fn: h.fn, row: hLoop ? hLoop[1] : null } : null, undo: new Set(body.filter((ln) => ln > call && text(ln).trim())),
      out: out ? out.ln : -1, result: kept ? kept.m[1] : counted ? counted.m[1] : null, how: kept ? 'list' : counted ? 'count' : printed ? 'print' : null, wrap: wrap ? wrap.fn : null,
    };
  }
  return null;
}

// The line that places the queen, and what it is in.
function placeIn(text, lines, row, col) {
  for (const ln of lines) {
    const t = text(ln);
    let m = new RegExp(`^\\s*(${ID})\\[\\s*${row}\\s*\\]\\[\\s*${col}\\s*\\]\\s*=\\s*(.+?)\\s*$`).exec(t);
    if (m) return { kind: 'board', list: m[1], place: ln };
    m = new RegExp(`^\\s*(${ID})\\[\\s*${row}\\s*\\]\\s*=\\s*${col}\\s*$`).exec(t);
    if (m) return { kind: 'index', list: m[1], place: ln };
    m = new RegExp(`^\\s*(${ID})\\.append\\(\\s*${col}\\s*\\)\\s*$`).exec(t);
    if (m) return { kind: 'append', list: m[1], place: ln };
  }
  return null;
}

// What a set holds: a column or a diagonal.
function kindOf(e, row, col) {
  const x = norm(e);
  if (x === col) return { kind: 'col' };
  if (x === `${row}+${col}` || x === `${col}+${row}`) return { kind: 'pos' };
  if (x === `${row}-${col}`) return { kind: 'neg', flip: false };
  if (x === `${col}-${row}`) return { kind: 'neg', flip: true };
  return {};
}

/* ---------- the trace ---------- */

const local = (st, name) => (st.locals || {})[name];
const valsOf = (x) => (Array.isArray(x) ? (x[0] === '(tuple)' ? x.slice(1) : x) : x && typeof x === 'object' ? Object.values(x) : null);
const topFn = (st) => { const s = st.stack || []; return s.length ? s[s.length - 1].fn : null; };
const byRow = (a, b) => a[0] - b[0] || a[1] - b[1];
export const probeOf = (x, row, col) => (x.kind === 'col' ? col : x.kind === 'pos' ? row + col : x.flip ? col - row : row - col);

// The queens that attack square (row, col), one kind each, the column first.
export function attackers(queens, row, col) {
  return queens.filter(([r, c]) => r !== row || c !== col).flatMap(([r, c]) => {
    const kind = c === col ? 'col' : r + c === row + col ? 'pos' : r - c === row - col ? 'neg' : r === row ? 'row' : null;
    return kind ? [{ r, c, kind }] : [];
  }).sort((a, b) => ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind) || a.r - b.r);
}
// The order a check usually looks: the column first, then the diagonals.
const ORDER = ['col', 'pos', 'neg', 'row'];

// The value of the base case's n, from what is there.
function sizeIn(s, vars) {
  const m = /^len\(\s*([A-Za-z_]\w*)\s*\)$/.exec(s.size);
  if (m) return Array.isArray(vars[m[1]]) ? vars[m[1]].length : null;
  const v = /^-?\d+$/.test(s.size) ? Number(s.size) : vars[s.size];
  return Number.isInteger(v) ? v : null;
}

// The queens in what a solution or the board holds: rows of squares, or a column per row.
function cellsOf(x, empty) {
  const rows = valsOf(x);
  if (!Array.isArray(rows)) return null;
  if (rows.length && rows.every(Number.isInteger)) return rows.map((c, r) => [r, c]);
  const out = [];
  rows.forEach((row, r) => {
    const sq = typeof row === 'string' ? [...row] : valsOf(row);
    if (Array.isArray(sq)) sq.forEach((v, c) => { if (isQueen(v, empty)) out.push([r, c]); });
  });
  return out;
}
const isQueen = (v, empty) => (empty !== null && empty !== undefined ? !same(v, empty) : !['.', 0, false, '', ' ', '-', '_', null].includes(v));

// null: nothing here to draw.
export function analyse(steps, s) {
  const Cf = findCalls(steps, s.fn, (c, st, f) => {
    Object.assign(c, { row: valueIn(st, f, s.row), its: [], it: null, own: -1, pick: null, dead: false, deadFrom: Infinity, sol: null });
    return Number.isInteger(c.row);
  });
  const Cw = s.wrap ? findCalls(steps, s.wrap) : null, C = Cw || Cf;
  if (!C) return null;
  for (const r of C.runs) {
    const q = !Cf ? null : Cw ? Cf.runs.find((x) => x.first >= r.first && x.first <= r.end) || null : r;
    const st = steps[q ? q.first : r.first], frame = st.stack.find((f) => f.fn === (q ? s.fn : s.wrap)) || {};
    const n = sizeIn(s, { ...(frame.args || {}), ...(q ? st.locals : {}) });
    if (q && (n === null || n < 0 || n > MAX)) return null;
    Object.assign(r, { q, n, total: n !== null && n >= 0 && n < WAYS.length ? WAYS[n] : null, sols: [], empty: null, base: null, unsafe: null, mess: null, alias: null, undone: Infinity, stuck: false });
  }

  const F = { ...C, Cf, s, rows: 0, list: [] };
  let run = null, now = null;
  for (let i = 0; i < steps.length; i++) {
    const r = placeAt(C, i).run, st = steps[i], c0 = Cf ? Cf.at[i] : null, c = c0 && c0.run === r.q ? c0 : null;
    if (r !== run) { run = r; now = { queens: [], raw: null, sets: s.sets.map(() => []), result: null }; }
    now = { ...now, c, it: null };
    if ((c && topId(st) === c.id) || (!c && topFn(st) === s.wrap)) read(s, r, st, now, c);
    if (c) tries(F, r, c, i, now);
    if (s.kind === 'index') now.queens = indexQueens(now.raw, c, i);
    if (c) after(F, r, c, i, now);
    F.list.push(now);
  }
  for (const r of C.runs) for (const c of r.q ? r.q.calls : []) {
    if (c.row < r.n && c.end < Infinity && !c.exc && !c.its.some((it) => it.placed < Infinity)) Object.assign(c, { dead: true, deadFrom: c.its.length ? c.its[c.its.length - 1].end : c.end });
  }
  return F;
}

function read(s, r, st, now, c) {
  now.sets = s.sets.map((x, k) => { const v = valsOf(local(st, x.name)); return v ? [...v].sort((a, b) => a - b) : now.sets[k]; });
  if (s.result) { const v = local(st, s.result); if (v !== undefined) now.result = v; }
  const x = local(st, s.list);
  if (!Array.isArray(x)) return;
  if (s.kind === 'board') {
    if (r.empty === null && x.length && Array.isArray(x[0]) && x[0].length) {
      const all = x.flat(), count = (v) => all.filter((y) => same(y, v)).length;
      r.empty = all.reduce((a, b) => (count(b) > count(a) ? b : a), all[0]);
    }
    now.queens = (cellsOf(x, r.empty) || []).sort(byRow);
  } else if (s.kind === 'append') now.queens = x.flatMap((v, k) => (Number.isInteger(v) ? [[k, v]] : []));
  else now.raw = x;
  if (c && r.base === null && Array.isArray(now.result)) r.base = now.result.length;
}

// queens[row] = col: rows above the call's, and its own once it is placed.
function indexQueens(raw, c, i) {
  if (!Array.isArray(raw) || !c) return [];
  const rows = c.row + (c.it && c.it.placed <= i ? 1 : 0);
  return raw.slice(0, rows).flatMap((v, k) => (Number.isInteger(v) ? [[k, v]] : []));
}

const snap = (s, now, c) => JSON.stringify([s.kind === 'index' ? now.queens.filter(([r]) => r < c.row) : now.queens, now.sets]);

// What call c does at step i: a try begins, is checked, skipped, placed, undone or ends.
function tries(F, r, c, i, now) {
  const { s, steps } = F, st = steps[i], own = topId(st) === c.id && c.retAt !== i, prev = c.own >= 0 ? steps[c.own].line : -1;
  if (i === c.first && c.parent) {
    const p = c.parent;
    if (p.it) { p.it.child = p.it.child || c; c.pick = p.it.col; }
    if (c.row !== p.row + 1) r.stuck = true;
  }
  if (own) {
    if (st.line === s.loop && c.it) endTry(F, r, c, i, now);
    else if (prev === s.loop && s.body.has(st.line)) {
      const col = local(st, s.col);
      c.it = { s: i, end: Infinity, row: c.row, col, by: attackers(now.queens, c.row, col), check: -1, cont: -1, placed: Infinity, undo: Infinity, child: null, before: snap(s, now, c) };
      c.its.push(c.it);
    }
    const it = c.it;
    if (it) {
      if (st.line === s.check && it.check < 0) it.check = i;
      if (st.line === s.cont && it.cont < 0) it.cont = i;
      if (prev === s.place && it.placed === Infinity) {
        it.placed = i;
        if (it.by.length && !r.unsafe) r.unsafe = { step: i, text: `the queen at ${sq(it.row, it.col)} is on the ${KINDS[it.by[0].kind]} of the queen at ${sq(it.by[0].r, it.by[0].c)}` };
      }
      if (s.undo.has(st.line) && it.undo === Infinity && it.placed < i) it.undo = i;
    }
  }
  if (c.retAt === i && c.it) endTry(F, r, c, i, now);
  now.it = c.it;
}

function endTry(F, r, c, i, now) {
  const it = c.it;
  it.end = i;
  c.it = null;
  if (it.placed === Infinity) return;
  const is = snap(F.s, now, c);
  if (is === it.before) { r.undone = Math.min(r.undone, i); return; }
  if (!r.mess) r.mess = { step: i, text: messText(F.s, JSON.parse(it.before), JSON.parse(is)) };
}

function messText(s, [qa, sa], [qb, sb]) {
  const key = ([r, c]) => `${r},${c}`, had = new Set(qa.map(key)), left = qb.find((x) => !had.has(key(x)));
  if (left) return `the queen at ${sq(left[0], left[1])} was not taken back`;
  for (let k = 0; k < s.sets.length; k++) {
    const extra = (sb[k] || []).find((v) => !(sa[k] || []).includes(v));
    if (extra !== undefined) return `${s.sets[k].name} still holds ${extra}`;
    const gone = (sa[k] || []).find((v) => !(sb[k] || []).includes(v));
    if (gone !== undefined) return `${s.sets[k].name} lost ${gone}`;
  }
  return 'the board is not as it was before the try';
}

// Solutions: found in the base case, saved by the line after it. A saved one that changes
// was not a copy.
function after(F, r, c, i, now) {
  const { s, steps } = F, prev = c.own >= 0 && c.own < i ? steps[c.own].line : -1;
  if (i === c.first && c.row >= r.n) {
    c.sol = { k: r.sols.length, call: c, step: i, cells: now.queens.map((x) => [...x]), saved: Infinity, content: null };
    r.sols.push(c.sol);
  }
  const top = topId(steps[i]) === c.id;
  // A list has it once it is longer; a line can run more than one step (a comprehension).
  const done = s.how === 'list' ? Array.isArray(now.result) && now.result.length > (r.base || 0) + (c.sol ? c.sol.k : 0) : s.out < 0 ? i === c.first : prev === s.out && steps[i].line !== s.out;
  if (c.sol && c.sol.saved === Infinity && done && (top || c.retAt === i)) {
    c.sol.saved = i;
    const item = s.how === 'list' && Array.isArray(now.result) ? now.result[(r.base || 0) + c.sol.k] : undefined;
    c.sol.content = item === undefined ? null : item;
  }
  if (top && c.retAt !== i) c.own = Math.max(c.own, i);
  if (!r.alias && s.how === 'list' && Array.isArray(now.result)) {
    const bad = r.sols.find((o) => o.saved < i && o.content !== null && !same(now.result[(r.base || 0) + o.k], o.content));
    if (bad) r.alias = { step: i, k: bad.k };
  }
}

/* ---------- one step ---------- */

export const sq = (r, c) => `row ${r}, column ${c}`;
const bold = (t) => `<b>${t}</b>`;
const name = (x) => escapeHtml(x);
const orList = (a) => (a.length < 2 ? a.join('') : `${a.slice(0, -1).join(', ')} and ${a[a.length - 1]}`);
const chainOf = (c) => (c ? [...chainOf(c.parent), c] : []);
const saved = (r, i) => r.sols.filter((o) => o.saved <= i);
const itsOf = (r, i) => (r.q ? r.q.calls.flatMap((c) => c.its.filter((it) => it.s <= i)) : []);
const isSkip = (it, i) => it.placed === Infinity && (it.cont >= 0 ? it.cont <= i : it.end <= i);
const reasonOf = (by) => (by.length ? by[0].kind : null);

// What a saved solution holds now.
function contentAt(F, r, o, i) {
  const list = F.list[i].result;
  if (F.s.how === 'list' && Array.isArray(list) && o.content !== null) return cellsOf(list[(r.base || 0) + o.k], r.empty) || o.cells;
  return o.cells;
}
const mirror = (cells, n) => cells.map(([r, c]) => [r, n - 1 - c]).sort(byRow);

function rulesOf(F, r, i, begun) {
  const { s } = F, unsafe = begun && r.unsafe && r.unsafe.step <= i, mess = begun && r.mess && r.mess.step <= i, alias = begun && r.alias && r.alias.step <= i;
  const placed = begun && itsOf(r, i).some((it) => it.placed <= i), kept = begun && s.how === 'list' && saved(r, i).length > 0;
  return [
    { n: 1, ok: unsafe ? false : placed ? true : null, text: unsafe ? r.unsafe.text : 'every queen placed is safe' },
    { n: 2, ok: mess ? false : begun && r.undone <= i ? true : null, text: mess ? r.mess.text : 'each choice is undone' },
    { n: 3, ok: alias ? false : kept ? true : null, text: alias ? `${s.result} changes with ${s.list}: not a copy` : 'each solution is a copy' },
  ];
}

// The tree of tries: a node per call (the queen its parent placed), a stub per column
// skipped, also those to come.
function treeOf(F, r, i) {
  if (!r.q) return [];
  const open = chainOf(F.list[i].c), nodes = [], sols = new Map();
  for (const o of r.sols) for (const c of chainOf(o.call)) sols.set(c, (sols.get(c) || 0) + (o.saved <= i ? 1 : 0));
  for (const c of r.q.calls) {
    if (c.depth > r.n + 1) continue;
    const kind = !c.parent ? 'root' : c.sol ? 'sol' : 'call';
    nodes.push({
      key: `c${c.id}`, parent: c.parent ? `c${c.parent.id}` : null, kind, depth: c.depth, step: c.first, text: c.parent ? String(c.pick) : '',
      title: c.parent ? `${sq(c.row - 1, c.pick)}${c.sol ? `: way ${c.sol.k + 1}` : ''}` : 'the first call',
      state: c.first > i ? 'todo' : c.exc && c.end <= i ? 'bad' : c === open[open.length - 1] ? 'active' : open.includes(c) ? 'open' : c.dead && c.end <= i ? 'dead' : 'done', sols: sols.get(c) || 0,
    });
    c.its.forEach((it, k) => {
      if (it.placed < Infinity || it.end === Infinity) return;
      const at = it.cont >= 0 ? it.cont : it.end, why = reasonOf(it.by);
      nodes.push({ key: `s${c.id}-${k}`, parent: `c${c.id}`, kind: 'skip', depth: c.depth + 1, step: at, text: why ? SIGNS[why] : '·', title: `${sq(it.row, it.col)}: ${why ? `the ${KINDS[why]} of the queen at ${sq(it.by[0].r, it.by[0].c)}` : 'skipped'}`, state: at <= i ? 'skip' : 'todo' });
    });
  }
  return nodes.sort((a, b) => a.step - b.step);
}

function galleryOf(F, r, i) {
  const all = saved(r, i), cards = all.slice(0, GALLERY).map((o) => ({ o, cells: contentAt(F, r, o, i) }));
  return {
    cards: cards.map(({ o, cells }, k) => {
      const m = mirror(cells, r.n), twin = cards.slice(0, k).findIndex((x) => same([...x.cells].sort(byRow), m));
      return { k: o.k, step: o.saved, cells, mirror: twin >= 0 && !same([...cells].sort(byRow), m) ? cards[twin].o.k : null, state: r.alias && r.alias.step <= i && !same(cells, o.cells) ? 'bad' : o.saved === i ? 'new' : 'done' };
    }),
    more: Math.max(0, all.length - GALLERY),
  };
}

function countsOf(r, i, begun) {
  const its = begun ? itsOf(r, i) : [], skips = { col: 0, pos: 0, neg: 0, row: 0, none: 0 };
  for (const it of its) if (isSkip(it, i)) skips[reasonOf(it.by) || 'none']++;
  return {
    tries: its.length, skips, placed: its.filter((it) => it.placed <= i).length,
    dead: r.q ? r.q.calls.filter((c) => c.dead && c.end <= i).length : 0, found: begun ? saved(r, i).length : 0,
  };
}

/* ---------- captions (HTML) ---------- */

const fnName = (F) => name(F.s.fn);
const columns = (cols) => (cols.length === 1 ? `column ${cols[0]}` : `columns ${orList(cols.map(String))}`);
const range = (n) => Array.from({ length: Math.max(0, n) }, (_, k) => k);
const ways = (k) => (k === 1 ? 'way' : 'ways');

function beforeText(F, r) {
  const head = r.k ? 'Next' : 'First', n = r.n;
  if (n === null) return `${head}: another board.`;
  if (n < 0) return `${head}: ${n} queens.`;
  if (n === 0) return `${head}: 0 queens, so an empty board.`;
  if (n === 1) return `${head}: 1 queen on a 1 × 1 board.`;
  return `${head}: ${bold(`${n} queens`)} on a ${n} × ${n} board, so that no two share a row, a column or a diagonal. Two queens in a row attack, so each row gets ${bold('one')} queen: only its column is chosen.`;
}

function wrapText(F, r, i) {
  const { s } = F, n = r.n;
  if (r.end === i && r.calls[0].exc) return `${name(s.wrap)} stops with ${bold(escapeHtml(r.calls[0].exc))}${n !== null && n < 0 ? `: there is no board with ${n} rows` : ''}.`;
  if (r.q && r.q.end < i) return `The search is over: ${name(s.wrap)} returns ${bold(plural(saved(r, i).length, 'way'))}.`;
  if (!r.q && n !== null && n < 0) return `n is ${bold(n)}: a board cannot have ${n} rows.`;
  const sets = s.sets.length ? ` and ${s.sets.length === 1 ? 'a set' : `${s.sets.length} sets`} for what the queens attack` : '';
  if (r.q && i === r.q.first - 1) return `Start the search: ${fnName(F)}(0) fills the rows from the top.`;
  return `${name(s.wrap)} sets up ${n > 0 ? `an empty ${n} × ${n} board` : 'an empty board'}${sets}.`;
}

function enterText(F, r, c, i) {
  if (c.row >= r.n) return r.n ? `${r.n === 1 ? `The ${bold('queen')} is` : `All ${bold(plural(r.n, 'queen'))} are`} placed: ${c.parent ? `row ${c.row} is past the last row` : 'there are no rows'}. This is the ${bold('base case')}.` : `Row 0 is the end already: there are no rows to fill. This is the ${bold('base case')}.`;
  const free = range(r.n).filter((col) => !attackers(F.list[i].queens, c.row, col).length);
  if (!c.parent) return r.n === 1 ? 'Start with row 0: it has one column.' : `Start with row 0: try its ${r.n} columns one after the other.`;
  return `A ${bold('new call')} for row ${c.row}. ${!free.length ? `Every column is attacked: this will be a ${bold('dead end')}.` : free.length === r.n ? 'No column is attacked yet.' : `Only ${columns(free)} ${free.length === 1 ? 'is' : 'are'} safe.`}`;
}

function checkText(F, r, c, it) {
  const { s } = F, kinds = new Set(it.by.map((x) => x.kind));
  if (s.sets.length) {
    const looks = s.sets.map((x) => { const v = probeOf(x, it.row, it.col); return `${x.kind === 'col' ? 'column' : `${SIGNS[x.kind]} diagonal`} ${v} ${kinds.has(x.kind) ? `is ${bold('taken')} (in ${name(x.name)})` : 'is free'}`; });
    return `Is ${sq(it.row, it.col)} safe? ${looks.join(', ')}.`;
  }
  if (s.helper) return `Is ${sq(it.row, it.col)} safe? ${name(s.helper.fn)} checks it against the queens above.`;
  return `Is ${sq(it.row, it.col)} safe? Check it against the queens above.`;
}

function whyText(it) {
  const [a] = it.by, more = it.by.length > 1 ? ` (and ${plural(it.by.length - 1, 'other queen')})` : '';
  if (a.kind === 'col') return `the queen at ${sq(a.r, a.c)} is in column ${a.c} too${more}`;
  const line = a.kind === 'pos' ? `/ diagonal (row + col = ${a.r + a.c})` : a.kind === 'neg' ? `\\ diagonal (row − col = ${a.r - a.c})` : `row ${a.r}`;
  return `the queen at ${sq(a.r, a.c)} is on the same ${line}${more}`;
}

function helperText(F, r, c, it, i) {
  const { s } = F, st = F.steps[i], k = s.helper.row && local(st, s.helper.row), q = Number.isInteger(k) && k < c.row ? F.list[i].queens.find(([qr]) => qr === k) : null;
  if (!it) return `${name(s.helper.fn)} runs.`;
  if (!q) return `${name(s.helper.fn)} checks ${sq(it.row, it.col)}.`;
  const hit = attackers([q], it.row, it.col)[0];
  return `${name(s.helper.fn)} compares with the queen in row ${q[0]} (column ${q[1]}): ${hit ? `it ${bold('attacks')} along the ${KINDS[hit.kind]}` : 'no attack'}.`;
}

function placedText(F, r, c, it, i) {
  const { s } = F, line = F.steps[i].line;
  if (line === s.call) return `Row ${it.row} holds a queen at column ${it.col}. ${it.row + 1 < r.n ? `Now the rows below: ${bold('call')} ${fnName(F)}(${it.row + 1}).` : `That was the last row: ${bold('call')} ${fnName(F)}(${r.n}) once more.`}`;
  if (s.sets.length) return `The queen is on ${sq(it.row, it.col)}. Mark what it attacks: ${s.sets.map((x) => `${name(x.name)} gets ${probeOf(x, it.row, it.col)}`).join(', ')}.`;
  return `The queen is on ${sq(it.row, it.col)}.`;
}

function backText(F, r, c, it) {
  return `Back in row ${it.row}: everything below the queen at column ${it.col} has been tried. Now ${bold('undo')}: take it back.`;
}

function undoText(F, r, c, it) {
  return `${bold('Undo')}: the queen leaves ${sq(it.row, it.col)}${F.s.sets.length ? `, and ${orList(F.s.sets.map((x) => name(x.name)))} forget what it attacked` : ''}. The board is as it was before this try.`;
}

function restText(F, r, c, i) {
  const last = c.its.filter((x) => x.s <= i).pop(), left = range(r.n).filter((col) => col > last.col);
  return left.length ? `Row ${c.row} can still try ${columns(left)}.` : `Row ${c.row} has tried every column.`;
}

function deadText(F, c) {
  return `Row ${c.row}: every column is attacked, so this is a ${bold('dead end')}. Go back to row ${c.row - 1} and move its queen on.`;
}

function saveText(F, r, c) {
  const { s } = F;
  if (s.how === 'count') return `Count this way: ${name(s.result)} goes up by one.`;
  if (s.how === 'print') return `Print this way.`;
  return `Save this way in ${name(s.result)}${s.kind === 'board' ? `: a ${bold('copy')} of each row, because ${name(s.list)} keeps changing` : ''}.`;
}

function foundText(F, r, o, i) {
  const { s } = F, k = o.k + 1, of = r.total !== null ? ` of ${r.total}` : '';
  if (s.how === 'count') return `${name(s.result)} is now ${bold(k)}${of}.`;
  if (s.how === 'print') return `Way ${bold(k)}${of} is printed.`;
  return `${name(s.result)} has ${bold(k)}${of} ${ways(r.total || k)}.${o.k ? '' : ` It is a ${bold('copy')}: it stays as it is when ${name(s.list)} changes.`}`;
}

function retText(F, r, c) {
  if (!c.parent) return c.sol ? 'There are no rows, so that was the only way: the search is over.' : `Row 0 has tried every column: the search is over.`;
  if (c.sol) return `Back to row ${c.row - 1}.`;
  if (c.dead) return `Back to row ${c.row - 1}, to move its queen on.`;
  return `Row ${c.row} has tried every column. Back to row ${c.row - 1}.`;
}

function doneText(F, r) {
  const root = r.calls[0], i = Math.min(root.end, F.steps.length - 1), got = saved(r, i).length, n = r.n, C = countsOf(r, i, true);
  if (root.retAt === Infinity) return `${name(F.s.wrap || F.s.fn)} stopped with ${bold(escapeHtml(root.exc || 'an error'))}${n !== null && n < 0 ? `: n must not be negative` : ''}.`;
  if (!r.q) return `Done with ${n} queens.`;
  const gal = galleryOf(F, r, i), twins = gal.cards.filter((x) => x.mirror !== null).map((x) => `way ${x.k + 1} is the mirror of way ${x.mirror + 1}`);
  const wrong = r.mess || r.unsafe;
  if (wrong && got === r.total) return `Done with ${plural(got, 'way')}, but ${escapeHtml(wrong.text)}.`;
  if (r.alias) return `Done, but each saved way is ${bold(`${name(F.s.list)} itself`)}, so they all show the board as it is now.`;
  if (r.total !== null && got < r.total) return `Done, but only ${bold(got)} of the ${plural(r.total, 'way')} ${got === 1 ? 'was' : 'were'} found.`;
  if (r.total !== null && got > r.total) return `Done, but with ${bold(got)} ways instead of ${r.total}${r.unsafe ? `: ${escapeHtml(r.unsafe.text)}` : ''}.`;
  if (n === 0) return `No queens: ${bold('one way')}, the empty board.`;
  if (n === 1) return `One queen: ${bold('one way')}, the only square.`;
  if (!got) return `${bold('No way')} for ${n} queens: every try ended in a dead end (${C.dead} of them).`;
  const skips = Object.values(C.skips).reduce((a, b) => a + b, 0);
  return `All ${bold(plural(got, 'way'))} for ${n} queens, after ${plural(C.placed, 'queen')} placed, ${plural(skips, 'square')} skipped and ${plural(C.dead, 'dead end')}.${twins.length > 2 ? ` ${twins.length} of them are mirrors of earlier ways.` : twins.length ? ` W${twins.join(', ').slice(1)}.` : ''}`;
}

function caption(F, place, i) {
  const { run: r, phase } = place, { s } = F, now = F.list[i], c = now.c;
  if (phase === 'after') return doneText(F, r);
  if (phase === 'before') return `${r.k && F.runs[r.k - 1].end === i - 1 ? `${doneText(F, F.runs[r.k - 1])} ` : ''}${beforeText(F, r)}`;
  if (!c) return wrapText(F, r, i);
  const o = r.sols.find((x) => x.saved === i);
  if (o && o.call.first !== i) return foundText(F, r, o, i);
  if (r.alias && r.alias.step === i) return `Way ${r.alias.k + 1} just changed with ${name(s.list)}: ${name(s.result)} holds ${bold(`${name(s.list)} itself`)}, not a copy!`;
  if (r.mess && r.mess.step === i) return `The try was ${bold('not undone')}: ${escapeHtml(r.mess.text)}.`;
  if (c.retAt === i) return retText(F, r, c);
  if (i === c.first) return `${enterText(F, r, c, i)}${o ? ` That is way ${bold(o.k + 1)}.` : ''}`;
  if (topId(F.steps[i]) !== c.id && s.helper && F.steps[i].stack.some((f) => f.fn === s.helper.fn)) return helperText(F, r, c, now.it, i);
  const it = now.it, line = F.steps[i].line;
  if (!it) {
    if (c.row >= r.n) return c.sol && c.sol.saved <= i ? `Way ${c.sol.k + 1} is saved. Go back up and look for more.` : line === s.out ? saveText(F, r, c) : `All ${plural(r.n, 'queen')} are placed.`;
    if (c.dead && c.deadFrom <= i) return deadText(F, c);
    return c.its.some((x) => x.s <= i) ? restText(F, r, c, i) : `Row ${c.row}: try ${r.n === 1 ? 'its one column' : `columns 0 ${r.n === 2 ? 'and' : 'to'} ${r.n - 1}, one after the other`}.`;
  }
  if (it.child && it.child.end < i) return it.undo <= i ? undoText(F, r, c, it) : backText(F, r, c, it);
  if (it.placed <= i) return placedText(F, r, c, it, i);
  if (line === s.place) return it.by.length ? `The code places the queen, but ${whyText(it)}!` : `${bold('Safe')}: no queen on column ${it.col} or on its diagonals. ${bold('Place')} the queen.`;
  if (it.cont >= 0 && it.cont <= i) return it.by.length ? `${bold('Attacked')}: ${whyText(it)}. ${bold('Skip')} column ${it.col}.` : `${bold('Skip')} column ${it.col}, but no queen on the board attacks ${sq(it.row, it.col)}${s.sets.length ? ': a set still holds an old value' : ''}!`;
  if (it.check >= 0 && it.check <= i) return checkText(F, r, c, it);
  return `Try ${sq(it.row, it.col)}.`;
}

// All the pane draws for step i.
export function frameAt(F, i) {
  const { s } = F, place = placeAt(F, i), { run: r, phase } = place, now = F.list[i], c = now.c, it = now.it, begun = phase !== 'before';
  const n = r.n, live = it && it.placed > i ? it : null, step = F.steps[i];
  const queens = (begun ? now.queens : []).map(([qr, qc]) => ({ r: qr, c: qc, key: `${qr},${qc}`, state: attackers(now.queens, qr, qc).length ? 'bad' : it && it.placed === i && it.row === qr && it.col === qc ? 'new' : 'set' }));
  const attacked = n > 0 && n <= DRAW && begun ? range(n).flatMap((qr) => range(n).flatMap((qc) => {
    if (now.queens.some(([a, b]) => a === qr && b === qc)) return [];
    const by = attackers(now.queens, qr, qc);
    return by.length ? [{ r: qr, c: qc, by }] : [];
  })) : [];
  // The helper's compare, or the reason for a skip.
  const hk = s.helper && s.helper.row && live && topId(step) !== c.id ? local(step, s.helper.row) : null;
  const cmp = Number.isInteger(hk) && hk < live.row ? now.queens.find(([qr]) => qr === hk) : null;
  const lines = live && live.cont >= 0 && live.cont <= i ? live.by : cmp ? attackers([cmp], live.row, live.col) : [];
  const prev = i && F.list[i - 1].c && placeAt(F, i - 1).run === r ? F.list[i - 1] : null;
  const probing = live && live.check >= 0 && live.check <= i;
  const gal = galleryOf(F, r, i);
  return {
    caption: caption(F, place, i), rules: rulesOf(F, r, i, begun), banner: bannerOf(F, place, i),
    strip: { label: 'examples', cells: runCells(F, r, i, (x) => runCell(F, x)) },
    n, draw: n !== null && n > 0 && n <= DRAW, row: c ? c.row : null, kind: s.kind,
    queens, attacked,
    trying: live ? { r: live.row, c: live.col, verdict: probing || live.cont >= 0 && live.cont <= i ? (live.by.length ? 'bad' : 'ok') : null } : null,
    lines: lines.map((a) => ({ from: { r: a.r, c: a.c }, to: { r: live.row, c: live.col }, kind: a.kind })),
    dead: c && c.dead && c.deadFrom <= i && i <= c.end ? { row: c.row, marks: range(n).map((col) => reasonOf(attackers(now.queens, c.row, col))) } : null,
    chips: s.sets.map((x, k) => {
      const vals = now.sets[k], was = prev ? prev.sets[k] : vals, probe = probing ? probeOf(x, live.row, live.col) : null;
      return { name: x.name, kind: x.kind, expr: x.expr, values: vals, probe, hit: probe !== null && vals.includes(probe), added: vals.filter((v) => !was.includes(v)), removed: was.filter((v) => !vals.includes(v)) };
    }),
    scan: s.helper && !s.sets.length ? { name: s.helper.fn, rows: now.queens.filter(([qr]) => !c || qr < c.row).map(([qr, qc]) => ({ r: qr, c: qc })), at: cmp ? cmp[0] : null, hit: lines.length > 0 } : null,
    tree: treeOf(F, r, i), depth: n !== null && n > 0 ? n + 1 : 1,
    gallery: gal.cards, more: gal.more, fly: gal.cards.some((x) => x.state === 'new') ? gal.cards.find((x) => x.state === 'new').k : null,
    counts: countsOf(r, i, begun), total: r.total, result: s.how === 'list' ? s.result : s.how === 'count' ? 'counted' : s.how === 'print' ? 'printed' : '',
  };
}

function bannerOf(F, { run: r }, i) {
  const c = F.list[i].c;
  if (!c || i < F.steps.length - 1) return null;
  const said = bannerAt(F.Cf, i, r.stuck ? 'the row does not move on' : null);
  if (said || c.run.end < Infinity) return said;
  return `The run was cut off after ${plural(madeBy(c.run, i).length, 'call')}${r.n >= 7 ? `: ${r.n} queens take too many steps to record` : ''}.`;
}

function runCell(F, r) {
  const root = r.calls[0], i = Math.min(root.end, F.steps.length - 1), error = root.retAt === Infinity, got = saved(r, i).length;
  const bad = error || r.unsafe || r.mess || r.alias || r.stuck || (r.q && r.total !== null && got !== r.total);
  return { text: `n = ${r.n === null ? '?' : r.n}`, sub: error ? 'error' : plural(got, 'way'), state: bad ? 'bad' : 'taken', title: `${r.n} queens` };
}
