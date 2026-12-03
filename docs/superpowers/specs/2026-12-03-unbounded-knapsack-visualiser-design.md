# Unbounded knapsack visualiser — design (2026-12-03)

Goal: animate `DSA_DEFAULT_CODE['dynamic-programming.unbounded-knapsack']` so a
learner sees bottom-up DP maximising value: one cell per capacity `0..capacity`,
`max_value[c] = max(values[i] + max_value[c − weights[i]])` over every item
that fits, each item usable any number of times, then the walk back through
`last_item` that lists the items, possibly leaving space empty.

The template's two calls cover every case:

- `unbounded_knapsack([2, 3, 4], [3, 4, 5], 7)` → `(10, [0, 0, 1])`: nothing
  fits at 1 (stays 0, the empty bag); too-heavy items; two improvements in one
  cell (c = 3); worse (c = 4); ties keep the first item (c = 5, 7); space left
  empty inside a candidate (`4 + max_value[1]`); item 0 reused; greedy (best
  value per unit first) wrong at 3, 5, 7; 0/1 knapsack would get 9. 21 item
  checks = 7 × 3 (6 too heavy, 15 candidates, 7 improvements).
- `unbounded_knapsack([4, 6], [5, 8], 9)` → `(10, [0, 0])`: capacities 1–3 hold
  nothing; extra space adds nothing at 5, 7, 9; the walk back stops at 1 with
  1 unit empty (the best bag is not always full); greedy takes item 1 first and
  is wrong at 8 and 9; 0/1 gets 8. 18 checks (8 too heavy, 10 candidates,
  8 improvements).

## Architecture (Q1)

Same generic DP pane as coin change (`dpPane.js`, contract in `dpFacts.js`);
new `src/panels/knapFacts.js` (`NEEDS`, `scan`, `legend`, `analyse`), one line
in `dps.js`, the mode `ready`, `tests/knap.sim.mjs`. `coinFacts.js` is
unchanged: the only shared pieces would have been one-liners. The contract
gained what knapsack needs and coin change ignores: `hues` (per cell), `hue`
on arcs and tray items, `used.hues`, `chains[k].text` / `hues`, and the
`empty` tag.

## Decisions

- **Q2 cells**: value large, `#i` chip under it in item i's colour (8 hues,
  cycling; the `#i` label always shows — Q16). Cells still 0 because nothing
  fits are dimmed ("empty bag"); no hatching unless the table starts at −∞.
- **Q3 item tray**: cards `#0 w2 v3` with `1.5/unit` while idle, then too
  heavy / improves → x / tie: keeps first / worse, plus `· k empty` when the
  space left holds nothing.
- **Q4 arc and bubble**: arc `c − w → c` in the item's colour labelled
  `#0 +3`; bubble `3 + 7 = 10`; an improvement drops in and strikes the old
  value; worse / tie fade. Arcs only for the live attempt and on hover.
- **Q5 recurrence**: `max_value[7] = max(3+max_value[5]=10, 4+max_value[4]=10,
  5+max_value[3]=9) = 10`, too-heavy items struck; frozen per cell (hover).
- **Q6 walk back**: path arcs in item colours, used tray `#0 #0 #1 · weight
  2+2+3 = 7 / 7 · value 3+3+4 = 10 ✓` (checked once the walk ends); a walk
  that stops early says how much space stays empty. Hover any cell for its
  chain (`9: #0 + #0 — weight 4+4 = 8, value 5+5 = 10, 1 left empty`).
- **Q7 greedy row**: best value per unit first, as many as fit, ties to the
  lower index; mismatches red.
- **Q8 0/1 contrast**: verdict text only.
- **Q9 calls**: reset per call, "call k of N", a verdict per call.
- **Q10 shapes**: the template with any names; the `max()` one-liner (items
  derived from the table, no walk back); item-outer order with a pass ladder;
  items as `zip(weights, values)` or `(w, v)` pairs. Refused: memoised
  recursion, a 2D `dp[i][c]` table.
- **Q11 warnings**: no `weights[i] <= c` check (negative index wraps, red
  arc); capacity loop counting down (reads cells not filled yet); item-outer
  counting down ("this computes 0/1 knapsack"); `range(1, capacity)`; wrong
  answer vs a reference DP. Notes: −∞ start ("fill exactly", −∞ hatched,
  "no help: −∞" badges — Q17), `>=` takes the later item on a tie.
- **Q12 badges**: phase, call, items, capacity, cells, candidates, too heavy,
  improvements, empty cells (or −∞ cells), work x/(capacity × items).
- **Q13 verdict**: answer, items, weight / capacity, value ✓, table, work vs
  bound, unused space, capacities where extra space adds nothing, greedy
  mismatches, the 0/1 answer, why DP works.
- **Q14 long capacities**: the same cell windowing as coin change.
- **Q18 item-outer tray**: items as passes, "after #1: n cells improved".
- **Q19**: the template comment now also lists greedy's miss at 8.

The pane's children no longer shrink (`.dp-pane > * { flex-shrink: 0 }`): a
shrinking caption moved the cells when the hover text appeared, and the hover
flickered on and off.

## Tests

`node tests/knap.sim.mjs` (`--dump` for one caption per step): scan, both
tables, hues, work totals, walk back and used tray, greedy rows, chains and
frozen recurrences, every "What to watch" case as a caption, per-frame
arc / bubble / tray checks, the one-liner, item-outer ladder, pair loops,
each broken variant and note, refusals, and that no other facts module claims
the code (or this one theirs).
