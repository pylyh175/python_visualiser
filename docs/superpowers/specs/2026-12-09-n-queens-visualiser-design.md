# N-Queens visualiser — design (2026-12-09)

Grilled 2026-12-09, Q1–Q16, all answered "yes, recommended". Mode id `recursion.n-queens`
(Recursion → N-Queens), made `ready` by this design, on the recursion framework
(`2026-12-08-recursion-framework-design.md`). The default code is that entry in
`src/defaultCode.js`: backtracking row by row with a board and three sets, and six
examples (4 queens, 1, 2, 3, 0, and −1, which raises).

## Intent

Show backtracking on a board: each call puts a queen in one row, a square is skipped for a
reason you can see (a column or a diagonal), and a row with no safe square sends the search
back to move the queen above it.

## Non-goals (v1)

- Code that is not one queen per row and one call per row (a loop over all squares,
  bitmasks, generators, a copy of the board for each call): the recursion tree.
- A board drawn above n = 10: the caption, tree and counters still work.

## Pane parts

1. **The board (Q1).** An n × n board with its queens. The square being tried is outlined.
   Squares that the placed queens attack are shaded (Q10); hovering one says which queen
   attacks it and how.
2. **Why a square is skipped (Q2).** A strong line from each queen that attacks it to the
   square, in the colour of its kind: column, `/` diagonal (`row + col` is the same), `\`
   diagonal (`row - col` is the same).
3. **What tracks the attacks (Q3, Q14).** With sets, a chip per set with its values: the
   one looked up is outlined, green if it is free and red if it is in the set; a value that
   is added glows blue, one that is removed orange. With a `queens` list and a helper such
   as `is_safe`, the earlier rows are listed instead, and the one the helper compares with
   is outlined.
4. **The tree of tries (Q4).** One level per row, a node per queen placed (its column),
   a crossed-out stub per column skipped (its reason: `|`, `/` or `\`), a ✓ per solution. A
   row with no safe column turns its node red. All of it is there from the start, faint.
   A tree that does not fit folds its finished branches into a count (Q13).
5. **Dead ends (Q11).** The row flashes red, and each square shows why it is attacked.
6. **The solutions (Q5, Q15).** A small board per solution, flying there from the board
   when it is saved. A solution that is the mirror of an earlier one says so. After 12
   boards, "+N more".
7. **Several calls (Q6).** One example at a time, each with its own board; the strip has a
   cell per example.

Header: `n = 4 · row 2`. Counters: tries, skips by kind, queens placed, dead ends, ways
found of how many there are (Q12).

## Captions (Q8)

A sentence for every step: the square tried, the set looked up and what it holds, why it is
skipped and by which queen, what is added and removed, a dead end and where the search goes
back to, each solution, and at the end how many ways and how much work they took.

## Rules (Q9)

1. Every queen placed is safe. Broken by a missing or wrong check (`row + col` for both
   diagonals) or a queen that was never taken back.
2. Each choice is undone: after a try, the board and sets are as they were before it.
3. Each solution is a copy. Broken by `solutions.append(board)` (or a shallow copy): the
   saved boards change as the board changes.

## Other code (Q7)

| Code | What it is |
|------|------------|
| `board[row][col] = "Q"` and sets `cols`, `row + col`, `row - col` | the default |
| `queens.append(col)` … `queens.pop()`, or `queens[row] = col` | a list of columns |
| `if is_safe(…)`, `if not is_safe(…): continue`, or an inline check | how a square is checked |

Solutions may be appended, printed or counted. A function around the backtracking (as
`solve_n_queens`) makes the examples, so that one that raises before it starts is there too.

## Approaches considered

- **The board, the sets and a tree of tries (chosen).**
- **The list of columns only**, as in Permutations. Rejected: the diagonals are what make
  the problem, and they only show on a board.

## Known limits

- The check must be in the loop, before the queen is placed; the row must be a parameter.
- A board that is not cleared (`[["."] * n] * n`, one row shared) shows as many queens.
- 8 queens are cut off before the end: that is the app's limit on a trace.
