/* ═══════════════ Maze paths facts (pure — no DOM, no state) ═══════════════
   2026-12-03 maze paths design. Reads the running code once (scan) and the
   tracer's per-step snapshots (analyse) for counting the routes through a grid
   maze moving one cell at a time: T[r][c] = T[r ± 1][c] + T[r][c - 1], walls
   0, the start 1. Two orientations: the template's bottom-left start moving up
   or right (reads T[r + 1][c]), and the classic top-left start moving down or
   right (reads T[r - 1][c]). The neighbours may be read into variables or
   inline; rows or columns may be the outer loop. Frames carry `grid`
   (dpFacts.js), drawn by the DP pane's grid mode as a maze. */

import { ID, codeLines, blockOf, defsOf, isIdx } from '../kits/sortFacts.js';

export const NEEDS = 'No maze path table found — needs paths = [[0] * cols for _ in range(rows)] filled cell by cell with paths[r][c] = paths[r + 1][c] + paths[r][c - 1] (from below and from the left; or paths[r - 1][c] from above), walls 0 and the start 1. Memoised recursion and a single rolling row are not drawn here.';

const plural = (k, w) => `${k} ${w}${k === 1 ? '' : 's'}`;
const ROUTE_CAP = 50;          // routes listed for the stepper
const BRUTE_CAP = 200000;      // routes counted one by one before giving up

export function scan(code) {
  const lines = codeLines(code);
  const L = (k) => lines[k - 1];
  const V = new RegExp(`(${ID})\\s*\\[\\s*(${ID})\\s*([+-])\\s*1\\s*\\]\\s*\\[\\s*(${ID})\\s*\\]`);
  let vLine = 0, T, R, C, dr;
  for (let k = 1; k <= lines.length && !vLine; k++) {
    const m = V.exec(L(k));
    if (!m) continue;
    const H = new RegExp(`\\b${m[1]}\\s*\\[\\s*${m[2]}\\s*\\]\\s*\\[\\s*${m[4]}\\s*-\\s*1\\s*\\]`);
    if (!lines.some((t) => H.test(t))) continue;
    [, T, R, , C] = m; dr = m[3] === '+' ? 1 : -1; vLine = k;
  }
  if (!vLine) return null;
  const def = defsOf(lines).filter((d) => d.body.includes(vLine)).pop();
  if (!def) return null;
  const body = def.body;
  const find = (re, within = body) => within.find((ln) => re.test(L(ln))) ?? null;
  const around = body.filter((ln) => ln < vLine && /^\s*for\b/.test(L(ln)) && blockOf(lines, ln).includes(vLine));
  const rLoop = around.find((ln) => new RegExp(`^\\s*for\\s+${R}\\s+in\\s+range\\s*\\(`).test(L(ln)));
  const cLoop = around.find((ln) => new RegExp(`^\\s*for\\s+${C}\\s+in\\s+range\\s*\\(`).test(L(ln)));
  if (!rLoop || !cLoop) return null;
  const order = rLoop < cLoop ? 'row' : 'col';
  const [outer, inner] = order === 'row' ? [rLoop, cLoop] : [cLoop, rLoop];
  const outerBlock = new Set([outer, ...blockOf(lines, outer)]);
  const innerBody = [...blockOf(lines, inner)];
  const H = new RegExp(`\\b${T}\\s*\\[\\s*${R}\\s*\\]\\s*\\[\\s*${C}\\s*-\\s*1\\s*\\]`);
  const VR = new RegExp(`\\b${T}\\s*\\[\\s*${R}\\s*${dr > 0 ? '\\+' : '-'}\\s*1\\s*\\]\\s*\\[\\s*${C}\\s*\\]`);
  const WRITE = new RegExp(`^\\s*${T}\\s*\\[\\s*${R}\\s*\\]\\s*\\[\\s*${C}\\s*\\]\\s*=(?!=)`);
  const writeLines = innerBody.filter((ln) => WRITE.test(L(ln)));
  if (!writeLines.length) return null;
  const rhs = (ln) => L(ln).replace(WRITE, '').trim();
  const sumLine = writeLines.find((ln) => rhs(ln).includes('+')) ?? null;
  const baseLine = writeLines.find((ln) => rhs(ln) === '1') ?? null;
  const wallWrite = writeLines.find((ln) => rhs(ln) === '0') ?? null;
  const varOf = (re) => innerBody.map((ln) => [ln, new RegExp(`^\\s*(${ID})\\s*=(?!=)`).exec(L(ln))]).find(([ln, m]) => m && m[1] !== T && re.test(L(ln))) || [null, null];
  const [vVarLine, vm] = varOf(VR), [hVarLine, hm] = varOf(H);
  if (!sumLine && !(vVarLine && hVarLine)) return null;
  // The maze: the grid the wall check reads, else the function's first parameter.
  const WALL = new RegExp(`^\\s*(?:el)?if\\s+(?:not\\s+)?(${ID})\\s*\\[\\s*${R}\\s*\\]\\s*\\[\\s*${C}\\s*\\]`);
  const wallLine = innerBody.find((ln) => WALL.test(L(ln)) && WALL.exec(L(ln))[1] !== T) ?? null;
  const params = (/\(([^)]*)\)/.exec(L(def.line)) || [, ''])[1].split(',').map((p) => p.trim().split(/[=:]/)[0].trim()).filter(Boolean);
  const M = wallLine ? WALL.exec(L(wallLine))[1] : params[0];
  if (!M) return null;
  const baseIf = innerBody.find((ln) => new RegExp(`^\\s*(?:el)?if\\b(?=.*\\b${R}\\s*==)(?=.*\\b${C}\\s*==)`).test(L(ln))) ?? null;
  // Guards: an "if" on the read line, or an if block around it, that compares r (or c).
  const guardText = (ln) => [L(ln), ...innerBody.filter((k) => k < ln && /^\s*(?:el)?if\b/.test(L(k)) && blockOf(lines, k).includes(ln)).map(L)].join(' ');
  const guards = (ln, v) => ln != null && new RegExp(`\\bif\\b[^:]*?(?:\\b${v}\\b[^:]*?(?:<=|>=|<|>|!=)|(?:<=|>=|<|>|!=)\\s*${v}\\b)`).test(guardText(ln));
  const vRead = vVarLine ?? sumLine, hRead = hVarLine ?? sumLine;
  const initLine = find(new RegExp(`^\\s*${T}\\s*=\\s*\\[\\s*\\[`));
  return {
    fn: def.fn, T, R, C, M, dr, order, outer, inner, outerBlock, innerBody: new Set(innerBody), lines, initLine,
    writeLines, sumLine, baseLine, wallWrite, wallLine, baseIf,
    vVarLine, vVar: vm ? vm[1] : null, hVarLine, hVar: hm ? hm[1] : null,
    vGuard: guards(vRead, R), hGuard: guards(hRead, C),
  };
}

export const legend = (s) => [
  ['cur', 'cell being filled'],
  ['up', `from ${s && s.dr < 0 ? 'above' : 'below'}`],
  ['src', 'from the left'],
  ['win', 'just written'],
  ['wall', 'wall'],
  ['dead', 'open, but no route reaches it'],
  ['changed', 'just found unreachable'],
  ['unset', 'not filled yet'],
  ['route', 'on a route to the finish'],
];

const isWall = (x) => x === 1 || x === true || x === '#';

// Routes per cell from the start (fwd) and to the finish (bwd), moving dr / right.
function counts(maze, dr) {
  const R = maze.length, C = maze[0].length;
  const start = dr > 0 ? [R - 1, 0] : [0, 0], finish = dr > 0 ? [0, C - 1] : [R - 1, C - 1];
  const fwd = maze.map((row) => row.map(() => 0)), bwd = maze.map((row) => row.map(() => 0));
  const rowsF = dr > 0 ? [...Array(R).keys()].reverse() : [...Array(R).keys()];
  for (const r of rowsF) for (let c = 0; c < C; c++) {
    if (isWall(maze[r][c])) continue;
    if (r === start[0] && c === start[1]) { fwd[r][c] = 1; continue; }
    fwd[r][c] = (isIdx(r + dr, R) ? fwd[r + dr][c] : 0) + (c > 0 ? fwd[r][c - 1] : 0);
  }
  for (const r of [...rowsF].reverse()) for (let c = C - 1; c >= 0; c--) {
    if (isWall(maze[r][c])) continue;
    if (r === finish[0] && c === finish[1]) { bwd[r][c] = 1; continue; }
    bwd[r][c] = (isIdx(r - dr, R) ? bwd[r - dr][c] : 0) + (c + 1 < C ? bwd[r][c + 1] : 0);
  }
  return { fwd, bwd, start, finish };
}

// Every route, one by one (the brute-force check), and the first few to show.
function enumerate(maze, dr, start, finish, bwd) {
  const R = maze.length, C = maze[0].length, list = [];
  let total = 0, gaveUp = false;
  if (isWall(maze[start[0]][start[1]]) || isWall(maze[finish[0]][finish[1]])) return { total: 0, list, gaveUp };
  const path = [start], moves = [];
  const go = (r, c) => {
    if (gaveUp) return;
    if (r === finish[0] && c === finish[1]) {
      total++;
      if (list.length < ROUTE_CAP) list.push({ cells: path.map((p) => [...p]), text: moves.join('') });
      if (total >= BRUTE_CAP) gaveUp = true;
      return;
    }
    for (const [nr, nc, mv] of [[r - dr, c, dr > 0 ? '↑' : '↓'], [r, c + 1, '→']]) {
      if (!isIdx(nr, R) || !isIdx(nc, C) || isWall(maze[nr][nc]) || !bwd[nr][nc]) continue;
      path.push([nr, nc]); moves.push(mv); go(nr, nc); path.pop(); moves.pop();
    }
  };
  go(start[0], start[1]);
  return { total, list, gaveUp };
}

const binom = (n, k) => { let x = 1; for (let q = 1; q <= k; q++) x = (x * (n - k + q)) / q; return Math.round(x); };

export function analyse(steps, s) {
  const callIds = [];
  for (const st of steps) for (const fr of (st && st.stack) || []) if (fr.fn === s.fn && !callIds.includes(fr.id)) callIds.push(fr.id);
  const vDir = s.dr > 0 ? 'below' : 'above', vArrow = s.dr > 0 ? '↑' : '↓', vMove = s.dr > 0 ? 'up' : 'down';
  const key = (r, k) => `${r},${k}`;
  const line = (k) => (s.lines[k - 1] || '').trim();
  const pos = (r, k) => `(${r}, ${k})`;
  let cur = null;
  const fresh = (id) => ({
    id, k: callIds.indexOf(id) + 1, at: null, filled: new Set(), dir: {}, why: {}, warned: new Set(), changed: new Set(),
    lineOpen: false, lineAt: null, started: false, ended: false, done: false, baseSeen: false, saidV: false, saidH: false, cells: 0, ref: null,
  });

  return steps.map((st, idx) => {
    const stack = (st && st.stack) || [];
    const top = stack[stack.length - 1] || {};
    const loc = (st && st.locals) || {};
    const Tr = loc[s.T], maze = loc[s.M];
    if (top.fn !== s.fn || !Array.isArray(Tr) || !Tr.length || !Tr.every(Array.isArray) || !Array.isArray(maze) || !maze.length || !maze.every(Array.isArray)) return null;
    if (!cur || cur.id !== top.id) cur = fresh(top.id);
    const g = cur;
    const before = steps[idx - 1];
    const ran = before && (before.stack || []).at(-1)?.id === top.id ? before.line : null;
    const tab = Tr;
    const R = tab.length, cols = tab[0].length;
    if (maze.length !== R || maze[0].length !== cols) return null;
    if (!g.ref) { g.ref = counts(maze, s.dr); g.routes = enumerate(maze, s.dr, g.ref.start, g.ref.finish, g.ref.bwd); }
    const { start, finish } = g.ref;
    const At = (r, k) => `${s.T}[${r}][${k}]`;
    const wall = (r, k) => isIdx(r, R) && isIdx(k, cols) && isWall(maze[r][k]);
    const isStart = (r, k) => r === start[0] && k === start[1];
    const r = loc[s.R], c = loc[s.C];
    const inFill = s.outerBlock.has(st.line);
    if (inFill) g.started = true;
    if (g.started && !inFill) g.ended = true;
    let event = 'loop', warn = '', note = '', writes = [];
    const warnOnce = (k, msg) => { if (!g.warned.has(k)) { g.warned.add(k); warn = msg; } };
    const rets = new Set((st.ret || []).map((x) => x.id));

    // ── A new cell (r, c) inside the inner loop ──
    const okCell = inFill && isIdx(r, R) && isIdx(c, cols);
    if (okCell && s.innerBody.has(st.line) && (!g.at || g.at.r !== r || g.at.c !== c)) {
      g.at = { r, c, wall: wall(r, c), start: isStart(r, c), v: null, h: null, checked: false };
      g.cells++;
    }
    const a = g.at;
    const same = a && okCell && a.r === r && a.c === c;

    // One neighbour as the code reads it: off the grid (guarded), wrapped, or a cell.
    const nb = (kind) => {
      const nr = kind === 'v' ? a.r + s.dr : a.r, nc = kind === 'v' ? a.c : a.c - 1;
      const n = kind === 'v' ? R : cols, idx2 = kind === 'v' ? nr : nc;
      const guarded = kind === 'v' ? s.vGuard : s.hGuard;
      if (!isIdx(idx2, n)) {
        if (guarded || idx2 >= n) return { off: true, val: 0 };
        const wr = kind === 'v' ? [nr + R, nc] : [nr, nc + cols];
        return { wrap: true, from: wr, idx: [nr, nc], val: tab[wr[0]][wr[1]] };
      }
      return { from: [nr, nc], val: tab[nr][nc], wall: wall(nr, nc), unfilled: !g.filled.has(key(nr, nc)) && !wall(nr, nc) };
    };
    const readNb = (kind, varName) => {
      const x = nb(kind);
      if (varName != null && typeof loc[varName] === 'number') x.val = loc[varName];
      a[kind] = x;
      if (x.wrap) {
        const what = kind === 'v' ? `${s.R} ${s.dr > 0 ? '+' : '−'} 1` : `${s.C} − 1`;
        warnOnce(`wrap-${kind}`, `${what} = ${kind === 'v' ? x.idx[0] : x.idx[1]} is off the grid, but Python reads ${At(...x.idx)} as ${At(...x.from)}, the ${kind === 'v' ? 'last row' : 'end of the row'} — check ${kind === 'v' ? `${s.R} ${s.dr > 0 ? '+ 1 < rows' : '- 1 >= 0'}` : `${s.C} - 1 >= 0`} first`);
      } else if (x.unfilled) {
        warnOnce(`order-${kind}`, `${At(...x.from)} is read before it is filled (still 0): ${kind === 'v' ? `the row loop must run from the start row ${s.dr > 0 ? 'upwards — range(rows - 1, -1, -1)' : 'downwards — range(rows)'}` : 'the column loop must run left to right — range(cols)'}`);
      }
    };

    if (same && ran === s.inner && st.line !== s.inner && st.line !== s.outer) event = 'cell-start';
    if (same && s.wallLine && ran === s.wallLine) { a.checked = true; event = 'wall-check'; }
    if (same && s.baseIf && ran === s.baseIf) event = 'base-check';
    if (same && s.vVarLine && ran === s.vVarLine) { readNb('v', s.vVar); event = 'read-v'; }
    if (same && s.hVarLine && ran === s.hVarLine) { readNb('h', s.hVar); event = 'read-h'; }
    if (same && s.writeLines.includes(ran)) {
      const val = tab[r][c];
      writes = [key(r, c)];
      if (ran === s.sumLine) {
        if (!a.v) readNb('v', null);
        if (!a.h) readNb('h', null);
        event = 'sum';
      } else event = ran === s.baseLine ? 'base' : ran === s.wallWrite ? 'wall' : 'write';
      if (event === 'base') g.baseSeen = true;
      g.filled.add(key(r, c));
      const vv = a.v ? a.v.val : 0, hv = a.h ? a.h.val : 0;
      g.dir[key(r, c)] = event === 'sum' ? (vv > 0 && hv > 0 ? `${vArrow}+→` : vv > 0 ? vArrow : hv > 0 ? '→' : '') : '';
      const term = (x, kind) => (x.off ? '0' : `${At(...(x.wrap ? x.idx : x.from))}`);
      g.why[key(r, c)] = event === 'sum'
        ? [{ text: `${At(r, c)} = ${term(a.v, 'v')} + ${term(a.h, 'h')} = ` }, { text: `${a.v.off ? '0 (off the grid)' : a.v.val} + ${a.h.off ? '0 (off the grid)' : a.h.val}`, cls: 'muted' }, { text: ` = ${val}` }]
        : [{ text: `${At(r, c)} = ${val}` }, { text: event === 'wall' ? ' (wall)' : event === 'base' ? ' (start)' : '', cls: 'skip' }];
      if (a.wall && val !== 0) warnOnce('wall', a.start && event === 'base'
        ? `the start ${pos(r, c)} is a wall, but ${At(r, c)} = 1: check the wall before the base case`
        : `${pos(r, c)} is a wall, but ${At(r, c)} = ${val}: routes would pass through it — check ${s.M}[${s.R}][${s.C}] first and write 0`);
    }

    // Row (or column) boundaries.
    const lineVar = s.order === 'row' ? r : c;
    if (inFill && ran === s.outer && Number.isInteger(lineVar) && st.line !== s.outer && g.lineAt !== lineVar) {
      g.lineAt = lineVar; g.lineOpen = true; g.changed = new Set(); event = 'line-start';
    }
    if (g.lineOpen && (st.line === s.outer || !inFill) && ran !== s.outer && event === 'loop') {
      g.lineOpen = false; event = 'line-done';
      const cells = s.order === 'row' ? tab[g.lineAt].map((_, k) => [g.lineAt, k]) : tab.map((_, q) => [q, g.lineAt]);
      g.changed = new Set(cells.filter(([q, k]) => !wall(q, k) && g.filled.has(key(q, k)) && tab[q][k] === 0).map(([q, k]) => key(q, k)));
    }
    if (ran === s.initLine) event = 'init';
    if (rets.has(g.id)) { event = 'done'; g.done = true; g.changed = new Set(); }

    // ── Cells ──
    const tags = {};
    const add = (q, k, t) => { if (isIdx(q, R) && isIdx(k, cols)) (tags[key(q, k)] || (tags[key(q, k)] = [])).push(t); };
    // The cell stays live on the frame its write lands (the loop line is next).
    const live = inFill && same && ((st.line !== s.outer && st.line !== s.inner) || writes.length > 0);
    for (let q = 0; q < R; q++) for (let k = 0; k < cols; k++) {
      if (wall(q, k)) add(q, k, 'wall');
      else if (!g.filled.has(key(q, k))) add(q, k, 'unset');
      else if (tab[q][k] === 0) add(q, k, 'dead');
    }
    add(...start, 'start'); add(...finish, 'finish');
    if (live) {
      add(r, c, 'cur');
      if (a.v && !a.v.off) add(...a.v.from, a.v.wrap || a.v.unfilled ? 'wrap' : 'up');
      if (a.h && !a.h.off) add(...a.h.from, a.h.wrap || a.h.unfilled ? 'wrap' : 'src');
    }
    if (writes.length) add(r, c, 'win');
    for (const kk of g.changed) { const [q, k] = kk.split(',').map(Number); add(q, k, 'changed'); }
    const onRoute = (q, k) => g.ref.fwd[q][k] > 0 && g.ref.bwd[q][k] > 0;
    if (g.done) for (let q = 0; q < R; q++) for (let k = 0; k < cols; k++) if (onRoute(q, k)) add(q, k, 'route');
    if (g.done) add(...finish, 'final');

    // Arrows into the live cell.
    const arrows = [];
    const arrowFor = (x, kind) => {
      if (!x || x.off) return;
      const sym = kind === 'v' ? vArrow : '→';
      const bad = x.wrap || x.unfilled;
      arrows.push({ from: x.from, to: [a.r, a.c], label: bad ? `${sym} ${x.val}?` : x.wall ? 'wall: 0' : `${sym} ${x.val}`, state: bad ? 'wrap' : x.val > 0 ? 'win' : 'lose' });
    };
    if (live) { arrowFor(a.v, 'v'); arrowFor(a.h, 'h'); }

    // Hover: the region of cells on a route from the start to (q, k).
    const chains = {};
    for (let q = 0; q < R; q++) for (let k = 0; k < cols; k++) {
      if (!g.filled.has(key(q, k)) || wall(q, k) || (live && q === r && k === c)) continue;
      const v = tab[q][k];
      if (v > 0) {
        const seen = new Set([key(q, k)]), todo = [[q, k]], region = [];
        while (todo.length) {
          const [x, y] = todo.pop();
          region.push([x, y]);
          for (const [px, py] of [[x + s.dr, y], [x, y - 1]]) {
            if (!isIdx(px, R) || !isIdx(py, cols) || wall(px, py) || !(tab[px][py] > 0) || seen.has(key(px, py))) continue;
            seen.add(key(px, py)); todo.push([px, py]);
          }
        }
        chains[key(q, k)] = { cells: [[q, k]], picks: [], region, text: `${plural(v, 'route')} reach ${pos(q, k)} from the start — every shaded cell lies on at least one of them` };
      } else chains[key(q, k)] = { cells: [[q, k]], picks: [], region: [], text: `no route reaches ${pos(q, k)}: the cell ${vDir} and the cell to the left give 0` };
    }

    // ── The frame ──
    const rowLabel = (q) => ({ text: `row ${q}`, sub: q === 0 ? 'top' : q === R - 1 ? 'bottom' : '' });
    const f = {
      name: s.T, event, call: g.k, calls: callIds.length, phase: inFill ? 'fill' : g.done ? 'done' : 'after',
      r: inFill ? r : null, c: inFill ? c : null, table: tab, values: [], cells: g.cells,
      grid: {
        kind: 'maze', header: tab[0].map((_, k) => `c ${k}`), corner: 'r \\ c',
        rows: tab.map((row, q) => ({ ...rowLabel(q), values: row.map((x, k) => (g.filled.has(key(q, k)) && (!wall(q, k) || x !== 0) ? String(x) : '')), subs: row.map((_, k) => g.dir[key(q, k)] || ''), hues: row.map(() => null) })),
        tags, arrows, chains, why: { ...g.why }, writes, focus: live ? [r, c] : null, float: null,
      },
      tone: '', warn, note, flashes: [],
      ran: ran && line(ran) ? { line: ran, text: line(ran) } : null,
    };
    if (g.done) f.grid.routes = { total: g.routes.total, list: g.routes.list, label: `${plural(g.routes.total, 'route')}${g.routes.total > ROUTE_CAP ? ` (first ${ROUTE_CAP} listed)` : ''}` };

    // Tray: the two neighbours (or the wall / the start).
    const card = (x, kind) => {
      const name = kind === 'v' ? `from ${vDir}` : 'from left';
      if (!x) {
        const [nr, nc] = kind === 'v' ? [a.r + s.dr, a.c] : [a.r, a.c - 1];
        return { text: name, state: 'idle', badge: isIdx(nr, R) && isIdx(nc, cols) ? At(nr, nc) : 'off the grid' };
      }
      if (x.off) return { text: `${name} 0`, state: 'skip', badge: 'off the grid: 0' };
      if (x.wrap) return { text: `${name} ${x.val}`, state: 'worse', badge: `wraps to ${pos(...x.from)}` };
      if (x.unfilled) return { text: `${name} ${x.val}`, state: 'worse', badge: 'not filled yet' };
      if (x.wall) return { text: `${name} 0`, state: 'nohelp', badge: 'wall: 0' };
      return x.val > 0 ? { text: `${name} ${x.val}`, state: 'win', badge: `adds ${x.val}` } : { text: `${name} 0`, state: 'nohelp', badge: 'unreachable: 0' };
    };
    if (live) {
      f.tray = { label: `cell ${pos(r, c)}`, items: a.wall && (a.checked || writes.length) ? [{ text: 'wall', state: 'skip', badge: '0 routes' }]
        : a.start && (event === 'base' || event === 'base-check') ? [{ text: 'start', state: 'win', badge: '1 route' }]
          : [card(a.v, 'v'), card(a.h, 'h')] };
      const t = (x, kind) => (!x ? (kind === 'v' ? At(a.r + s.dr, a.c) : At(a.r, a.c - 1)) : x.off ? '0' : String(x.val));
      f.work = g.why[key(r, c)] || (a.wall && a.checked ? [{ text: `${At(r, c)} = 0`, cls: 'skip' }, { text: ' (wall)' }]
        : [{ text: `${At(r, c)} = ${At(r + s.dr, c)} + ${At(r, c - 1)} = ` }, { text: `${t(a.v, 'v')} + ${t(a.h, 'h')}`, cls: 'muted' }]);
    } else { f.tray = null; f.work = null; }
    f.rows = [];

    // ── Caption ──
    const X = (x) => (x.off ? 0 : x.val);
    const reason = (x, kind) => {
      if (x.off) return kind === 'v' ? `nothing ${vDir} — row ${a.r} is the ${s.dr > 0 ? 'bottom' : 'top'} row` : 'nothing to the left — column 0 is the left edge';
      if (x.wrap) return `off the grid, so Python wraps to ${pos(...x.from)}`;
      if (x.unfilled) return `${pos(...x.from)} is not filled yet`;
      if (x.wall) return `${pos(...x.from)} is a wall`;
      return x.val > 0 ? `${plural(x.val, 'route')} arrive${x.val === 1 ? 's' : ''} from ${pos(...x.from)}` : `no route reaches ${pos(...x.from)}`;
    };
    const lineName = (q) => (s.order === 'row' ? `row ${q}${q === 0 ? ' (top)' : q === R - 1 ? ' (bottom)' : ''}` : `column ${q}`);
    if (event === 'init') {
      f.caption = `${s.T}: ${R} rows × ${cols} columns, all 0 — ${s.T}[r][c] will count the routes from the start S ${pos(...start)} to (r, c), moving only ${vMove} or right`;
    } else if (event === 'line-start') {
      const edgeV = s.order === 'row' && !isIdx(lineVar + s.dr, R), edgeH = s.order === 'col' && lineVar === 0;
      f.caption = `${lineName(lineVar)}: ${edgeV ? `nothing ${vDir}, so each cell counts only routes from the left` : edgeH ? `nothing to the left, so each cell counts only routes from ${vDir}` : `each open cell adds the cell ${vDir} and the cell to its left`}`;
    } else if (event === 'line-done') {
      const cells = s.order === 'row' ? tab[g.lineAt].map((_, k) => [g.lineAt, k]) : tab.map((_, q) => [q, g.lineAt]);
      const reach = cells.filter(([q, k]) => !wall(q, k) && tab[q][k] > 0).length, walls = cells.filter(([q, k]) => wall(q, k)).length;
      f.caption = `${lineName(g.lineAt)} done: ${reach} reachable${g.changed.size ? `, ${g.changed.size} unreachable (outlined)` : ''}${walls ? `, ${plural(walls, 'wall')}` : ''}`;
    } else if (event === 'cell-start') {
      f.caption = `${s.order === 'row' ? `${s.C} = ${c}` : `${s.R} = ${r}`}: cell ${pos(r, c)}${a.wall ? ' — a wall' : a.start ? ' — the start' : ''}`;
    } else if (event === 'wall-check') {
      f.caption = a.wall ? `${s.M}[${r}][${c}] = ${maze[r][c]}: a wall — no route can stand on it` : `${s.M}[${r}][${c}] = ${maze[r][c]}: open`;
    } else if (event === 'wall') {
      f.caption = `${At(r, c)} = 0: a wall adds nothing to the cell ${s.dr > 0 ? 'above' : 'below'} it or to its right`;
    } else if (event === 'base-check') {
      f.caption = a.start ? `${pos(r, c)} is the start` : `${pos(r, c)} is not the start — count the routes into it`;
    } else if (event === 'base') {
      f.caption = `${At(r, c)} = 1: the start — one route, standing still. Every other count grows from this 1`;
    } else if (event === 'read-v' || event === 'read-h') {
      const kind = event === 'read-v' ? 'v' : 'h', x = a[kind];
      f.caption = `${kind === 'v' ? s.vVar : s.hVar} = ${x.val}: ${reason(x, kind)}`;
    } else if (event === 'sum') {
      const vv = X(a.v), hv = X(a.h), val = tab[r][c];
      let why;
      if (val === 0 && !a.wall) why = 'open, but no route reaches it (hatched)';
      else if (vv > 0 && hv > 0) why = `routes from ${vDir} and from the left never overlap, so they add`;
      else if (vv > 0) why = `only from ${vDir}${a.h.off ? (g.saidH ? ' (left edge)' : ' — column 0 has nothing to its left') : a.h.wall ? ' — the cell to the left is a wall' : ' — no route reaches the cell to the left'}`;
      else why = `only from the left${a.v.off ? ` (${s.dr > 0 ? 'bottom' : 'top'} row)` : a.v.wall ? ` — the cell ${vDir} is a wall` : ` — no route reaches the cell ${vDir}`}`;
      if (a.h.off) g.saidH = true;
      f.caption = `${At(r, c)} = ${vv} + ${hv} = ${val}: ${why}`;
    } else if (event === 'write') {
      f.caption = `${At(r, c)} = ${tab[r][c]}`;
    } else if (event === 'done') {
      const rr = (st.ret || []).find((x) => x.id === g.id);
      const value = rr ? rr.value : null;
      const want = g.ref.fwd[finish[0]][finish[1]];
      const right = value === want;
      const walls = maze.flat().filter(isWall).length;
      const open = [];
      for (let q = 0; q < R; q++) for (let k = 0; k < cols; k++) if (!wall(q, k)) open.push([q, k]);
      const dead = open.filter(([q, k]) => g.ref.fwd[q][k] === 0);
      const ups = R - 1, rights = cols - 1;
      const parts = [`call ${g.k} of ${callIds.length}: ${s.fn}(${R} × ${cols} maze, ${plural(walls, 'wall')}) → ${value}${right ? ' ✓' : ' ✗'}${g.routes.gaveUp ? '' : right ? ` — every route counted one by one: ${g.routes.total}` : ` — but counting every route one by one gives ${g.routes.total}`}.`,
        `${R * cols} cells, each filled once from at most two neighbours: O(rows × cols) = ${R} × ${cols} work.`,
        `${plural(walls, 'wall')}; ${plural(dead.length, 'open cell')} unreachable (hatched).`];
      if (want > 0) {
        const stuck = open.filter(([q, k]) => g.ref.fwd[q][k] > 0 && g.ref.bwd[q][k] === 0);
        if (stuck.length) parts.push(`${stuck.map(([q, k]) => pos(q, k)).join(', ')} ${stuck.length === 1 ? 'is' : 'are'} reachable but lead${stuck.length === 1 ? 's' : ''} nowhere: no route to the finish passes through ${stuck.length === 1 ? 'it' : 'them'}.`);
        const none = binom(ups + rights, ups);
        parts.push(`Every route is ${ups + rights} steps: ${ups} ${vMove} and ${rights} right — only their order changes.`);
        parts.push(walls ? `With no walls there would be C(${ups + rights}, ${ups}) = ${none} routes: the walls remove ${none - want}.` : `With no walls that is C(${ups + rights}, ${ups}) = ${none}.`);
      } else {
        const reach = open.filter(([q, k]) => g.ref.fwd[q][k] > 0);
        const block = new Set();
        for (const [q, k] of reach) for (const [x, y] of [[q - s.dr, k], [q, k + 1]]) if (wall(x, y)) block.add(key(x, y));
        parts.push(wall(...start) ? 'The start is a wall: no route can begin.'
          : wall(...finish) ? 'The finish is a wall: no route can end there.'
            : `The start reaches only ${reach.map(([q, k]) => pos(q, k)).join(', ')}; the walls at ${[...block].map((kk) => `(${kk.replace(',', ', ')})`).join(', ')} close it in, so no route reaches the finish.`);
      }
      f.caption = parts.join(' ');
      if (!right) f.warn = !g.baseSeen && want > 0 && value === 0 ? `no base case: nothing ever sets the start ${At(...start)} = 1, so every count stays 0` : `returned ${value}, but there ${want === 1 ? 'is 1 route' : `are ${want} routes`}`;
      f.tone = right ? 'good' : 'warn';
    } else {
      f.caption = inFill ? (a ? (a.wall && !g.filled.has(key(a.r, a.c)) ? `${pos(a.r, a.c)} is a wall: ${At(a.r, a.c)} stays 0 — next cell` : `cell ${pos(a.r, a.c)}`) : 'filling the table')
        : g.ended ? `the table is complete: the finish ${At(...finish)} = ${tab[finish[0]][finish[1]]}` : `${s.fn}: a ${R} × ${cols} maze`;
    }
    if (f.warn && !f.tone) f.tone = 'warn';

    // Badges.
    let reach = 0, unreach = 0;
    for (let q = 0; q < R; q++) for (let k = 0; k < cols; k++) if (!wall(q, k) && g.filled.has(key(q, k))) { if (tab[q][k] > 0) reach++; else unreach++; }
    f.badges = [
      { text: g.done ? 'done' : inFill && g.lineAt != null ? `${s.order === 'row' ? 'row' : 'column'} ${g.lineAt}` : g.ended ? 'table ready' : 'setup', tone: g.done ? 'good' : undefined },
      ...(callIds.length > 1 ? [{ text: `call ${g.k} of ${callIds.length}` }] : []),
      { text: `${R} × ${cols}` },
      { text: `walls ${maze.flat().filter(isWall).length}` },
      { text: `cells ${g.cells}/${R * cols}`, title: 'O(rows × cols): each cell once' },
      { text: `reachable ${reach}` },
      { text: `unreachable ${unreach}` },
      ...(g.done ? [{ text: `answer ${tab[finish[0]][finish[1]]}`, tone: 'good' }] : []),
    ];
    f.answer = g.done ? tab[finish[0]][finish[1]] : null;
    return f;
  });
}
