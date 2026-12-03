# Maze paths visualiser — design (2026-12-03)

Goal: animate `DSA_DEFAULT_CODE['dynamic-programming.maze-paths']` so a learner
sees route counting fill a maze cell by cell: `paths[r][c] = paths[r + 1][c] +
paths[r][c - 1]` (routes arriving from below plus routes arriving from the
left, which never overlap), walls 0, the start 1, from the bottom-left start to
the top-right finish moving only up or right. Every step names the line that
just ran before its caption. (This mode replaced the planned Edit Distance
entry.)

The template's two calls cover every case:

- A 6 × 7 maze with 8 walls → 15 (checked by counting every route):
  - the start = 1;
  - the bottom row comes only from the left and the left column only from below;
  - open cells add both neighbours;
  - a wall next to a cell adds 0 (`(3, 3)`, `(3, 4)`);
  - the wall at `(5, 3)` cuts off the bottom-right corner, leaving open but
    unreachable cells;
  - the wall at `(2, 0)` cuts off the left column above it;
  - an unreachable open cell adds 0 (`(3, 5)`);
  - `(0, 2)` and `(0, 3)` are reachable but lead nowhere;
  - the finish is 9 + 6 = 15.

  With no walls the count would be C(11, 5) = 462.
- A 3 × 3 maze → 0: walls close the start in after one step.

## Architecture (Q1)

`src/panels/mazeFacts.js` (`NEEDS`, `scan`, `legend`, `analyse`), registered in
`dps.js`; the mode is `ready`. It uses the DP pane's grid mode (built for 0/1
knapsack). The contract (`dpFacts.js`) gained:
- the tags `wall`, `start`, `finish`, `dead` and `route`;
- `grid.kind: 'maze'`;
- `grid.routes` (`{ total, label, list: [{ cells, text }] }`);
- `region` on a grid chain.

`dpPane.js` gained:
- a route stepper (◀ route k of N ▶) below the grid;
- region shading on hover;
- a `dp-grid-maze` class with wider gaps, so the arrows fit;
- the maze tags kept on held frames.

## Decisions

- **Q2 maze look**:
  - walls are brick blocks with no number;
  - open cells show the count;
  - unfilled cells are blank;
  - `S` / `F` corner chips;
  - open cells that end at 0 are hatched;
  - row labels `row 5` (`bottom`), headers `c 0..6`, corner `r \ c`.
- **Q3 arrows**: `↑ n` from the cell below and `→ n` from the left. Green when
  they add routes; faded with `wall: 0` or `↑ 0` when they add nothing; no
  arrow from off the grid.
- **Q4 tray**: cards `from below` and `from left`, with the badges `adds n`,
  `wall: 0`, `unreachable: 0` and `off the grid: 0`. A wall gets `wall · 0
  routes` and the start `start · 1 route`. The recurrence `paths[3][1] =
  paths[4][1] + paths[3][0] = 2 + 1 = 3` is frozen per cell for hover.
- **Q5 chips**: `↑+→`, `↑` or `→` under each count.
- **Q6 rows**: start caption (the bottom row explains "nothing below"); done
  caption `row 5 (bottom) done: 3 reachable, 3 unreachable (outlined), 1 wall`
  with the newly unreachable cells outlined; the left edge explained once.
- **Q7 hover**: the frozen recurrence plus every cell on a route from the start
  to that cell, shaded (`6 routes reach (1, 4) …`).
- **Q8 end**: cells on some start-to-finish route shaded green; a stepper
  draws one route at a time (`route 3 of 15 routes: ↑→↑↑→↑→→→↑→`, at most 50
  listed). The stepper shows only once the call returns; hovering a cell
  replaces it until the mouse leaves.
- **Q9 verdict**:
  - the answer ✓, checked by counting every route one by one;
  - the work, rows × cols;
  - the walls and the unreachable open cells;
  - reachable dead ends;
  - every route is 5 up + 6 right;
  - C(11, 5) = 462 without walls, so the walls remove 447;
  - for 0: which cells the start reaches and which walls close it in (or "the
    start / finish is a wall").
- **Q10 shapes**:
  - Accepted: the template with any names; the one-liner (neighbours inline,
    `continue` past walls); the classic top-left start moving down or right
    (`dp[i - 1][j] + dp[i][j - 1]`, arrows `↓`); columns outer.
  - Refused: memoised recursion, a single rolling row.
- **Q11 warnings**:
  - a neighbour read before it is filled (the row loop runs the wrong way):
    red arrow and tag;
  - no `c - 1 >= 0` guard (Python wraps to the end of the row), and no
    `r - 1 >= 0` guard in the classic shape (wraps to the last row): red
    arrow from the wrapped cell;
  - a wall that gets a count (no wall check);
  - the start is a wall but gets 1 (base case before the wall check);
  - no base case;
  - a wrong answer.

  A missing `r + 1 < rows` guard raises an `IndexError` (shown by the runner).
- **Q12 badges**: row or column, call, `6 × 7`, walls, cells, reachable,
  unreachable, answer.
- **Q13**: columns windowed like the other grids; rows scroll.

## Tests

`node tests/maze.sim.mjs` (`--dump` for one caption per step) covers:
- the scan, both tables, walls / dead / start / finish tags and chips;
- every "What to watch" case as a caption;
- the arrows, tray, recurrence and `ran` chip;
- the row outlines, hover regions, routes (15 distinct, 5 up each), badges and
  both verdicts;
- the one-liner, the classic shape and columns outer;
- each broken variant;
- the refusals, and that no other facts module claims the code (or this one
  theirs).
