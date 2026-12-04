// Maze paths sim (2026-12-03 maze paths design): runs runner.py on the default
// code with CPython, replays the trace through the pure facts module, and
// checks the maze frames: the table cell by cell, every case the template's
// "What to watch" comment lists, the from-below / from-left arrows and tray,
// direction chips, row outlines, hover regions, the route stepper, the
// verdicts of both calls, the line that ran; the other shapes (the one-liner,
// the classic top-left start moving down or right, columns outer), the broken
// variants (rows the wrong way, no c - 1 guard, no r - 1 guard, no wall check,
// the base case before the wall check, no base case) and the refused shapes.
//   node tests/maze.sim.mjs          → assertions
//   node tests/maze.sim.mjs --dump   → one caption per step
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import { DSA_DEFAULT_CODE } from '../src/defaultCode.js';
import { scan as scanMaze, analyse } from '../src/panels/dp/mazeFacts.js';
import { scan as scan01 } from '../src/panels/dp/k01Facts.js';
import { scan as scanKnap } from '../src/panels/dp/knapFacts.js';
import { scan as scanCoin } from '../src/panels/dp/coinFacts.js';
import { checkFrame } from '../src/panels/dp/dpFacts.js';
import { SORTS } from '../src/panels/sorting/sorts.js';

const root = fileURLToPath(new URL('..', import.meta.url));
const py = `
import sys, json
g = {}
exec(open("runner.py", encoding="utf-8").read(), g)
sys.stdout.write(g["__viz_run"](sys.stdin.read()))
`;
const run = (code) => JSON.parse(execFileSync(process.env.PYTHON || 'python', ['-c', py], { cwd: root, input: code, maxBuffer: 1 << 28 }).toString());
const framesOf = (code) => {
  const t = run(code);
  assert.equal(t.error, null, 'code runs without error');
  const s = scanMaze(code);
  assert.ok(s, 'scan finds the maze table');
  const fr = analyse(t.steps, s).filter(Boolean);
  fr.forEach((f) => checkFrame(f, `frame ${f.event}`));
  return fr;
};
const rowsOf = (f) => f.grid.rows.map((r) => r.values.map((x) => x || '.').join(' '));
const warns = (fr) => fr.map((f) => f.warn).filter(Boolean);

const code = DSA_DEFAULT_CODE['dynamic-programming.maze-paths'];
const trace = run(code);
assert.equal(trace.error, null, 'default code runs without error');
const scan = scanMaze(code);
const facts = analyse(trace.steps, scan);

if (process.argv.includes('--dump')) {
  facts.forEach((f, i) => console.log(`${i} L${trace.steps[i].line} ${f ? `${f.event} ${f.caption}${f.warn ? ` ⚠ ${f.warn}` : ''}` : '-'}`));
  process.exit(0);
}

const { outerBlock, innerBody, lines, ...plain } = scan;
assert.deepEqual(plain, {
  fn: 'count_maze_paths', T: 'paths', R: 'r', C: 'c', M: 'maze', dr: 1, order: 'row', outer: 20, inner: 21, initLine: 16,
  writeLines: [23, 25, 30], sumLine: 30, baseLine: 25, wallWrite: 23, wallLine: 22, baseIf: 24,
  vVarLine: 28, vVar: 'from_below', hVarLine: 29, hVar: 'from_left', vGuard: true, hGuard: true,
}, 'scan');

const live = facts.filter(Boolean);
const call1 = live.filter((f) => f.call === 1), call2 = live.filter((f) => f.call === 2);
assert.equal(live[0].calls, 2, 'two calls');
const end1 = call1.at(-1), end2 = call2.at(-1);
assert.equal(end1.event, 'done');
assert.deepEqual(rowsOf(end1), ['0 0 3 6 . 6 15', '0 . 3 3 6 6 9', '. 3 3 . 3 . 3', '1 3 . 3 3 3 3', '1 2 3 3 . 0 0', '1 1 1 . 0 0 0'], 'call 1 table (the template comment)');
assert.deepEqual(rowsOf(end2), ['0 0 0', '. . 0', '1 1 .'], 'call 2 table');
assert.deepEqual([end1.answer, end2.answer, end1.cells, end2.cells], [15, 0, 42, 9]);
assert.ok(!live.some((f) => f.warn), 'no warnings on the default code');
assert.equal(end1.tone, 'good');

// Maze look: walls, start / finish, hatched unreachable cells, chips.
const T1 = end1.grid.tags;
assert.deepEqual(Object.keys(T1).filter((k) => T1[k].includes('wall')).sort(), ['0,4', '1,1', '2,0', '2,3', '2,5', '3,2', '4,4', '5,3']);
assert.deepEqual(Object.keys(T1).filter((k) => T1[k].includes('dead')).sort(), ['0,0', '0,1', '1,0', '4,5', '4,6', '5,4', '5,5', '5,6'], 'the 8 unreachable open cells');
assert.ok(T1['5,0'].includes('start') && T1['0,6'].includes('finish') && T1['0,6'].includes('final'));
assert.deepEqual(end1.grid.rows[4].subs, ['↑', '↑+→', '↑+→', '→', '', '', ''], 'direction chips');
assert.equal(end1.grid.kind, 'maze');
assert.deepEqual([end1.grid.rows[0].text, end1.grid.rows[0].sub, end1.grid.rows[5].sub, end1.grid.header[0], end1.grid.corner], ['row 0', 'top', 'bottom', 'c 0', 'r \\ c']);

// Every case the template's "What to watch" comment lists, as a caption.
const caps = live.map((f) => f.caption);
const has = (c, msg) => assert.ok(caps.includes(c), `${msg}: missing caption\n  ${c}`);
has('paths: 6 rows × 7 columns, all 0 — paths[r][c] will count the routes from the start S (5, 0) to (r, c), moving only up or right', 'init');
has('row 5 (bottom): nothing below, so each cell counts only routes from the left', 'bottom row start');
has('paths[5][0] = 1: the start — one route, standing still. Every other count grows from this 1', 'base case');
has('from_below = 0: nothing below — row 5 is the bottom row', 'off the grid below');
has('paths[5][1] = 0 + 1 = 1: only from the left (bottom row)', 'bottom row: only from the left');
has('paths[4][0] = 1 + 0 = 1: only from below — column 0 has nothing to its left', 'left column, explained once');
has('paths[3][0] = 1 + 0 = 1: only from below (left edge)', 'left column, after that');
has('paths[4][1] = 1 + 1 = 2: routes from below and from the left never overlap, so they add', 'both neighbours');
has('maze[5][3] = 1: a wall — no route can stand on it', 'wall check');
has('paths[5][3] = 0: a wall adds nothing to the cell above it or to its right', 'wall write');
has('paths[5][4] = 0 + 0 = 0: open, but no route reaches it (hatched)', 'unreachable open cell');
has('row 5 (bottom) done: 3 reachable, 3 unreachable (outlined), 1 wall', 'bottom row cut off by the wall');
has('paths[3][3] = 3 + 0 = 3: only from below — the cell to the left is a wall', 'wall to the left');
has('paths[3][4] = 0 + 3 = 3: only from the left — the cell below is a wall', 'wall below');
has('paths[3][5] = 0 + 3 = 3: only from the left — no route reaches the cell below', 'unreachable cell adds 0');
has('row 0 (top) done: 4 reachable, 2 unreachable (outlined), 1 wall', 'left column cut off by the wall at (2, 0)');
has('paths[0][6] = 9 + 6 = 15: routes from below and from the left never overlap, so they add', 'the finish');
assert.equal(end1.caption, 'call 1 of 2: count_maze_paths(6 × 7 maze, 8 walls) → 15 ✓ — every route counted one by one: 15. 42 cells, each filled once from at most two neighbours: O(rows × cols) = 6 × 7 work. 8 walls; 8 open cells unreachable (hatched). (0, 2), (0, 3) are reachable but lead nowhere: no route to the finish passes through them. Every route is 11 steps: 5 up and 6 right — only their order changes. With no walls there would be C(11, 5) = 462 routes: the walls remove 447.');
assert.equal(end2.caption, 'call 2 of 2: count_maze_paths(3 × 3 maze, 3 walls) → 0 ✓ — every route counted one by one: 0. 9 cells, each filled once from at most two neighbours: O(rows × cols) = 3 × 3 work. 3 walls; 4 open cells unreachable (hatched). The start reaches only (2, 0), (2, 1); the walls at (1, 0), (1, 1), (2, 2) close it in, so no route reaches the finish.');

// The live cell: arrows, tags, tray, recurrence, the line that ran.
const sum31 = call1.find((f) => f.event === 'sum' && f.r === 3 && f.c === 1);
assert.deepEqual(sum31.grid.arrows, [{ from: [4, 1], to: [3, 1], label: '↑ 2', state: 'win' }, { from: [3, 0], to: [3, 1], label: '→ 1', state: 'win' }]);
assert.ok(sum31.grid.tags['3,1'].includes('cur') && sum31.grid.tags['4,1'].includes('up') && sum31.grid.tags['3,0'].includes('src'));
assert.deepEqual(sum31.tray.items.map((x) => `${x.state}: ${x.text} (${x.badge})`), ['win: from below 2 (adds 2)', 'win: from left 1 (adds 1)']);
assert.equal(sum31.work.map((p) => p.text).join(''), 'paths[3][1] = paths[4][1] + paths[3][0] = 2 + 1 = 3');
assert.deepEqual(sum31.ran, { line: 30, text: 'paths[r][c] = from_below + from_left' });
assert.deepEqual(sum31.grid.writes, ['3,1']);
const sum35 = call1.find((f) => f.event === 'sum' && f.r === 3 && f.c === 5);
assert.deepEqual(sum35.grid.arrows[0], { from: [4, 5], to: [3, 5], label: '↑ 0', state: 'lose' });
assert.equal(sum35.tray.items[0].badge, 'unreachable: 0');
const sum33 = call1.find((f) => f.event === 'sum' && f.r === 3 && f.c === 3);
assert.deepEqual(sum33.grid.arrows[1], { from: [3, 2], to: [3, 3], label: 'wall: 0', state: 'lose' });
const read51 = call1.find((f) => f.event === 'read-v' && f.r === 5 && f.c === 1);
assert.deepEqual(read51.grid.arrows, [], 'no arrow from off the grid');
assert.deepEqual(read51.tray.items.map((x) => x.badge), ['off the grid: 0', 'paths[5][0]']);
const wall53 = call1.find((f) => f.event === 'wall' && f.r === 5 && f.c === 3);
assert.deepEqual(wall53.tray.items, [{ text: 'wall', state: 'skip', badge: '0 routes' }]);
for (const f of call1.filter((x) => x.phase === 'fill')) for (const a of f.grid.arrows) assert.deepEqual(a.to, [f.r, f.c], 'arrows end at the live cell');
const done5 = call1.find((f) => f.event === 'line-done' && f.caption.startsWith('row 5'));
assert.deepEqual(Object.keys(done5.grid.tags).filter((k) => done5.grid.tags[k].includes('changed')).sort(), ['5,4', '5,5', '5,6']);
assert.equal(end1.grid.why['0,6'].map((p) => p.text).join(''), 'paths[0][6] = paths[1][6] + paths[0][5] = 9 + 6 = 15');
assert.equal(end1.grid.why['2,0'].map((p) => p.text).join(''), 'paths[2][0] = 0 (wall)');

// Hover regions, routes, badges.
assert.equal(end1.grid.chains['1,4'].text, '6 routes reach (1, 4) from the start — every shaded cell lies on at least one of them');
assert.equal(end1.grid.chains['1,4'].region.length, 17);
assert.equal(end1.grid.chains['4,5'].text, 'no route reaches (4, 5): the cell below and the cell to the left give 0');
assert.equal(end1.grid.routes.total, 15);
assert.equal(end1.grid.routes.list.length, 15);
assert.ok(end1.grid.routes.list.every((rt) => rt.text.length === 11 && [...rt.text].filter((x) => x === '↑').length === 5), 'every route: 5 up, 6 right');
assert.equal(new Set(end1.grid.routes.list.map((rt) => rt.text)).size, 15, 'routes are distinct');
assert.equal(end2.grid.routes.total, 0);
assert.equal(Object.keys(T1).filter((k) => T1[k].includes('route')).length, 24, 'cells on some route: not the dead end (0, 2), (0, 3)');
assert.ok(!call1.slice(0, -1).some((f) => f.grid.routes), 'routes only once the call returns');
assert.deepEqual(end1.badges.map((b) => b.text), ['done', 'call 1 of 2', '6 × 7', 'walls 8', 'cells 42/42', 'reachable 26', 'unreachable 8', 'answer 15']);

// Other shapes.
const smallMaze = `

m = [
    [0, 0, 0, 0],
    [0, 1, 0, 1],
    [0, 0, 0, 0],
]
print(count_paths(m))  # 2
`;
const oneLiner = `def count_paths(grid):
    rows, cols = len(grid), len(grid[0])
    paths = [[0] * cols for _ in range(rows)]
    for r in range(rows - 1, -1, -1):
        for c in range(cols):
            if grid[r][c] == 1:
                continue
            if r == rows - 1 and c == 0:
                paths[r][c] = 1
            else:
                paths[r][c] = (paths[r + 1][c] if r + 1 < rows else 0) + (paths[r][c - 1] if c > 0 else 0)
    return paths[0][cols - 1]
${smallMaze}`;
const ol = framesOf(oneLiner);
assert.deepEqual(rowsOf(ol.at(-1)), ['1 1 2 2', '1 . 1 .', '1 1 1 1']);
assert.ok(ol.some((f) => f.caption === '(1, 1) is a wall: paths[1][1] stays 0 — next cell'), 'continue past a wall');
assert.ok(ol.some((f) => f.caption === 'paths[1][2] = 1 + 0 = 1: only from below — the cell to the left is a wall'));
assert.equal(ol.at(-1).tone, 'good');

const classic = `def unique_paths(grid):
    m, n = len(grid), len(grid[0])
    dp = [[0 for _ in range(n)] for _ in range(m)]
    for i in range(m):
        for j in range(n):
            if grid[i][j] == 1:
                dp[i][j] = 0
            elif i == 0 and j == 0:
                dp[i][j] = 1
            else:
                dp[i][j] = (dp[i - 1][j] if i > 0 else 0) + (dp[i][j - 1] if j > 0 else 0)
    return dp[m - 1][n - 1]


g = [
    [0, 0, 0, 0],
    [0, 1, 0, 0],
    [0, 0, 0, 1],
    [1, 0, 0, 0],
]
print(unique_paths(g))
`;
assert.equal(scanMaze(classic).dr, -1);
const cl = framesOf(classic);
assert.deepEqual(rowsOf(cl.at(-1)), ['1 1 1 1', '1 . 1 2', '1 1 2 .', '. 1 3 3']);
assert.ok(cl.at(-1).caption.includes('→ 3 ✓') && cl.at(-1).caption.includes('Every route is 6 steps: 3 down and 3 right'));
assert.ok(cl.some((f) => f.grid.arrows.some((a) => a.label === '↓ 1')), 'arrows come from above');
assert.ok(cl.at(-1).grid.tags['0,0'].includes('start') && cl.at(-1).grid.tags['3,3'].includes('finish'));

const colOuter = code.replace('    for r in range(rows - 1, -1, -1):\n        for c in range(cols):', '    for c in range(cols):\n        for r in range(rows - 1, -1, -1):');
const co = framesOf(colOuter);
assert.equal(scanMaze(colOuter).order, 'col');
assert.deepEqual(rowsOf(co.find((f) => f.event === 'done')), rowsOf(end1));
assert.ok(co.some((f) => f.caption === 'column 0: nothing to the left, so each cell counts only routes from below'));
assert.ok(!co.some((f) => f.warn));

// Broken variants.
const wrong = framesOf(code.replace('for r in range(rows - 1, -1, -1):', 'for r in range(rows):'));
assert.ok(warns(wrong).includes('paths[1][0] is read before it is filled (still 0): the row loop must run from the start row upwards — range(rows - 1, -1, -1)'));
assert.ok(wrong.some((f) => f.grid.arrows.some((a) => a.state === 'wrap')), 'red arrow from the unfilled cell');
assert.ok(warns(wrong).includes('returned 0, but there are 15 routes'));

const noH = framesOf(code.replace('from_left = paths[r][c - 1] if c - 1 >= 0 else 0', 'from_left = paths[r][c - 1]'));
const wrapF = noH.find((f) => f.warn === 'c − 1 = -1 is off the grid, but Python reads paths[4][-1] as paths[4][6], the end of the row — check c - 1 >= 0 first');
assert.ok(wrapF && wrapF.grid.arrows.some((a) => a.state === 'wrap' && a.from.join() === '4,6'), 'wrap arrow from the end of the row');

const noV = framesOf(classic.replace('(dp[i - 1][j] if i > 0 else 0)', 'dp[i - 1][j]'));
assert.ok(warns(noV).includes('i − 1 = -1 is off the grid, but Python reads dp[-1][1] as dp[3][1], the last row — check i - 1 >= 0 first'));

const noWall = framesOf(code.replace('            if maze[r][c] == 1:\n                paths[r][c] = 0  # wall: no route passes through it\n            elif r == rows - 1 and c == 0:', '            if r == rows - 1 and c == 0:'));
assert.ok(warns(noWall).includes('(5, 3) is a wall, but paths[5][3] = 1: routes would pass through it — check maze[r][c] first and write 0'));
assert.ok(warns(noWall).includes('returned 462, but there are 15 routes'));
assert.equal(noWall.find((f) => f.event === 'done').grid.rows[5].values[3], '1', 'the wall shows its wrong count');

const baseFirst = framesOf(code.replace(`            if maze[r][c] == 1:
                paths[r][c] = 0  # wall: no route passes through it
            elif r == rows - 1 and c == 0:
                paths[r][c] = 1  # the start: one route, standing still`, `            if r == rows - 1 and c == 0:
                paths[r][c] = 1  # the start: one route, standing still
            elif maze[r][c] == 1:
                paths[r][c] = 0  # wall: no route passes through it`).replace(/\n# 0 = open[\s\S]*$/, '\n\nprint(count_maze_paths([[0, 0], [1, 0]]))\n'));
assert.ok(warns(baseFirst).includes('the start (1, 0) is a wall, but paths[1][0] = 1: check the wall before the base case'));
assert.ok(baseFirst.at(-1).caption.includes('The start is a wall: no route can begin.'));

const noBase = framesOf(code.replace('            elif r == rows - 1 and c == 0:\n                paths[r][c] = 1  # the start: one route, standing still\n', ''));
assert.ok(warns(noBase).includes('no base case: nothing ever sets the start paths[5][0] = 1, so every count stays 0'));

// Refused shapes; no other facts module claims this code, nor this one theirs.
assert.equal(scanMaze('from functools import lru_cache\ndef count(maze):\n    R, C = len(maze), len(maze[0])\n    @lru_cache(None)\n    def go(r, c):\n        if r >= R or c < 0 or maze[r][c]:\n            return 0\n        if (r, c) == (R - 1, 0):\n            return 1\n        return go(r + 1, c) + go(r, c - 1)\n    return go(0, C - 1)\nprint(count([[0, 0], [0, 0]]))\n'), null, 'memoised recursion refused');
assert.equal(scanMaze('def count(maze):\n    cols = len(maze[0])\n    row = [0] * cols\n    for r in range(len(maze) - 1, -1, -1):\n        for c in range(cols):\n            if maze[r][c]:\n                row[c] = 0\n            elif r == len(maze) - 1 and c == 0:\n                row[c] = 1\n            elif c > 0:\n                row[c] += row[c - 1]\n    return row[-1]\nprint(count([[0, 0], [0, 0]]))\n'), null, 'a rolling row refused');
assert.equal(scanMaze('print(1)'), null);
for (const id of ['dynamic-programming.coins-change', 'dynamic-programming.unbounded-knapsack', 'dynamic-programming.0-1-knapsack']) assert.equal(scanMaze(DSA_DEFAULT_CODE[id]), null, `must not claim ${id}`);
assert.equal(scan01(code), null, '0/1 knapsack does not claim the maze');
assert.equal(scanKnap(code), null, 'unbounded knapsack does not claim the maze');
assert.equal(scanCoin(code), null, 'coin change does not claim the maze');
for (const s of SORTS) {
  assert.equal(scanMaze(DSA_DEFAULT_CODE[s.id]), null, `must not claim ${s.id}`);
  assert.equal(s.facts.scan(code), null, `${s.id} must not claim maze paths`);
}

console.log(`maze paths sim: ok (${live.length} frames, 2 calls, ${end1.cells} + ${end2.cells} cells, answers 15 and 0, ${end1.grid.routes.total} routes listed)`);
