# Coin change visualiser — design (2026-12-03)

Goal: animate `DSA_DEFAULT_CODE['dynamic-programming.coins-change']` so a
learner sees bottom-up dynamic programming: one table cell per amount
`0..target`, filled left to right, each cell built from cells already solved
(`min_coins[v] = 1 + min(min_coins[v − c])`), then the walk back through
`last_coin` that turns the table into the actual coins.

The template's two calls cover every case:

- `coin_change([2, 5, 6], 10)` → `(2, [5, 5])`: base case; coins too big;
  amounts that cannot be made (1, 3: ∞ stays); a coin that is no help because
  `v − c` is ∞; improvements; a tie at 7 (5 + 2 vs 2 + 5: `<` keeps the first);
  a worse candidate at 10; greedy (biggest coin first) is wrong at 7, 9
  (finds nothing) and 10 (3 coins vs 2). 30 coin checks = 10 amounts × 3 coins
  (10 too big, 20 candidates, 10 improvements).
- `coin_change([4, 6], 7)` → `(-1, [])`: every coin is a multiple of 2, so
  odd amounts are never reachable; 14 checks (8 too big, 6 candidates,
  2 improvements).

## Architecture (Q1)

- `src/panels/dpFacts.js` — the generic 1D DP frame contract and `checkFrame`.
  Fields: `values`, `subs`, `tags`, `markers`, `arcs`, `float`, `strike`,
  `tray`, `work`, `why`, `chains`, `rows`, `used`, `badges`, `caption`,
  `tone`, `warn`, `note`, `writes`, `flashes`, `event`.
- `src/panels/dpPane.js` — the generic pane (cells via pointerKit, SVG arcs,
  bubble, tray, recurrence line, aligned rows, used tray, hover chains).
- `src/panels/coinFacts.js` — `NEEDS`, `scan`, `legend`, `analyse` (same
  pattern as the sort facts modules).
- `src/panels/dps.js` — registry; wired in `panes.js` and `output.js`.
- `tests/coin.sim.mjs` — runs runner.py with CPython and checks the frames.

## Decisions

- **Q2 cells**: ∞ hatched, unfilled cells faint, `+c` chip under each cell for
  `last_coin`. Current cell outlined; arc `v − c → v` labelled `+c`; candidate
  bubble over the cell; an improvement drops in, strikes the old value and
  flashes; a non-improvement fades the arc.
- **Q3 coin tray**: per-v badges — too big / no help: ∞ / worse / tie: keeps
  first / improves → x.
- **Q4 recurrence**: a live line filled in term by term, frozen per cell and
  shown again on hover.
- **Q5 walk back**: animated path plus a "used" tray with the sum checked;
  hovering any cell previews its chain back to 0.
- **Q6 greedy**: a greedy row at the end of each call, mismatches in red.
- **Q7 calls**: reset per call, "call k of N", a verdict per call; −1 explained
  by the gcd of the coins.
- **Q8 shapes**: (a) the template with any names; (b) the `min()` one-liner;
  (c) coin-outer order (`for coin in coins: for a in range(coin, …)`) with a
  pass ladder; (d) memoised recursion refused via `NEEDS`.
- **Q9 menu**: Dynamic Programming `ready`, Coins Change `ready`, the other DP
  sub-modes `planned`.
- **Q10 sentinel**: `amount + 1` style drawn as ∞, with the reason.
- **Q11 pass ladder**: coin-outer order only ("after coin 5: …").
- **Q12 badges**: phase, call, coins, target, cells x/target, candidates, too
  big, improvements, ∞ cells, work x/(target × coins).
- **Q13 verdict**: answer + coins + sum ✓, table, work vs bound, unreachable
  amounts, greedy mismatches, why DP works.
- **Q14 warnings**: missing `c <= v` check (negative index wraps to the end of
  the list, drawn as a red arc); missing base case; table filled with 0;
  `range(1, target)`; `<=` in the update as a note only; a wrong answer vs a
  brute-force check.
- **Q15 long targets**: the house cell windowing (gap cells) keeps the current
  cell and its source in view; arcs whose start is off-screen get a
  "← from k" edge label; lists past the tracer's 100-item cap get a notice.
- **Q16 arcs**: only the current attempt and the hovered chain; no permanent
  arcs.
- **Q17 code without `last_coin`**: chains derived from the table, labelled
  "derived from the table"; no walk-back phase.

## Tests

`node tests/coin.sim.mjs` (`--dump` for one caption per step): scan fields,
both tables, work totals, `last_coin` chips, walk back and used tray, greedy
row and mismatches, chains and frozen recurrences, every "What to watch" case
as a caption, per-frame arc / bubble / tag invariants, shapes (b) and (c), the
sentinel, each broken variant, refusals (memoised recursion, `print(1)`, every
sort's default code) and that no sort claims the coin change code.
