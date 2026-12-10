# Boyer-Moore visualiser — design (2026-12-10)

Grilled 2026-12-10, Q1–Q21, all answered "yes, recommended". Mode id
`pattern-matching.boyer-moore` (Pattern Matching → Boyer-Moore), made `ready` by this
design. The default code is that entry in `src/defaultCode.js`. It is Gusfield's
Boyer-Moore, with these parts:

- the extended bad character table, one row per k;
- Z-suffix values, found by reversing the pattern, running the Z-algorithm and reversing
  back;
- the strong good suffix table, `gs[j] = p + 1`;
- the matched prefix table;
- the search: compare right to left, shift by `max` of the two rules, and after a match
  shift by `m − mp[1]`.

The default code runs `"abbcabb"` in `"aacbccacbcabbcabbcabbddbba"`, which reaches every
case. It also runs three edge calls: `"abc"` in `"ab"`, `"a"` in `"banana"`, and `""`.

## Intent

Show where Boyer-Moore's skips come from:

- It compares from the right end of the pattern.
- At a mismatch, two rules each give a shift that is safe. They read three tables built
  from the pattern alone, and the bigger shift wins.
- After a match, the next match may overlap it.

Show the tables being built too, each entry with the reason it gets its value. Set the
compares against a naive search of the same input.

## Non-goals (v1)

- The Galil rule, and the plain (weak) good suffix rule: the default code has neither.
- Animating the Z-algorithm inside the builders (Q10). Each call of it is one summary step,
  and the Z-Algorithm mode shows how Z values are found.
- A shared pattern-matching kit (Q13). The registry rule (`recursions.js`) is that no mode
  file imports another mode's. So `boyerMoore.js` has its own small frame helpers, and
  `bm-` CSS that follows the Z-algorithm's channels. Pull the shared parts out when a
  third mode (BWT) needs them.

## Where it lives (Q12)

`src/panels/patterns/bmFacts.js` (pure) and `boyerMoore.js` (drawing), drawn by the
generic recursion pane renderer (`recursionPane.js`). `panes.js` gives the mode its own
entry, `BOYER_MOORE`, matched by mode id.

A mode has one pane, so the Z-Algorithm tab does not show here. When the code is not
recognised, the tab shows what the pane looks for (`NEEDS`).

## Pane parts

1. **Every call is a run (Q6, Q16).** The strip has one cell per `boyer_moore` call: its
   pattern, and its result (`at 10,14`, `none`, `rejected`). Clicking a cell jumps to it.
   The tab opens on the first call (Q21).
2. **Building the tables (Q1, Q7–Q10, Q20).** Only the pattern is shown, with the table
   being filled below it. There is one frame per iteration of the builder's last `for`
   loop:
   - **Bad character, per k:** row k copies row k−1, then one new cell is written (flashed
     yellow). Its source character `pattern[k−1]` is outlined blue.
   - **Good suffix, per p:**
     - The substring ending at p that matches a suffix gets a yellow frame.
     - The suffix itself is green.
     - The characters before each are marked as differing, with a red underline. This is
       the strong rule.
     - `gs[j] = p + 1` is written. An overwrite is marked, because the copy further right
       wins.
     - When `z_suffix[p] = 0`, the write goes to `gs[m]`, the case where the good suffix
       is empty.
   - **Matched prefix, per i (right to left):** when `i + Z[i] = m`, the suffix is green
     and the equal prefix gets a dashed frame. Otherwise `mp[i]` is copied from
     `mp[i + 1]`.
   - **The Z-algorithm calls:** one summary step per call. For the Z-suffix values that
     step shows three rows: the reversed pattern, its Z values, and `z_suffix`.
3. **The search (Q2).** The text sits fixed, with its index below each character. The
   pattern sits under it at `shift`, with its own index j. Compares run right to left: one
   step per compare, green for a match and red for a mismatch, with marker `k` in blue.
   The good suffix matched so far is filled green.
4. **The shift decision (Q3).** It is built up over the steps after a mismatch:
   - First, the bad character card: `text[shift + k]`, and r from `R[k][c]` (left of k,
     only right of k, or absent), giving `k − r`. Marker `r` and the pattern cell at r are
     blue.
   - Then the good suffix card, which names its sub-case:
     - a copy, framed yellow, with the character before it marked as differing;
     - empty, read from `gs[m]`;
     - a matched prefix, with a dashed frame;
     - full: nothing matches, so the whole pattern moves past;
     - every character equals the last one.
   - On the shift step: `max(…)`, the winner lit (or a tie), and a dashed ghost row
     showing where the pattern lands.
   - After a match, the card shows `m − mp[1]` instead, the shift that allows overlapping
     matches.
5. **The tables (Q4).** The search shows the R grid, `gs` and `mp`. Each cell the decision
   reads is outlined blue.
6. **The payoff (Q5).** The counters show:
   - the compares so far;
   - the compares a naive search makes on the same input (its real count, not the worst
     case);
   - where the pattern has been found.

   Text characters that the pattern has passed without comparing are grey, and each
   occurrence is underlined in green.
7. **Edge calls (Q6).**
   - When m > n, the caption says no alignment is possible, and the pattern overhangs the
     text.
   - The empty pattern is rejected, and the caption names the error.
   - A one-character pattern runs as usual.

## Colours (Q18)

The channels are the same as in the Z-algorithm. Each mark has its own channel, so marks
never fight over a cell:

| Channel | What it shows |
|---|---|
| Frames | a copy of the good suffix (solid yellow); a matched prefix (dashed yellow) |
| Border | the pair compared now (green / red) |
| Fill | the good suffix matched (green); r and its source (blue); never compared (grey) |
| Underline | differs (red); found (green) |

In the tables, cells being read are blue and cells just written are flashed yellow.

## Captions

The step names its case with the real numbers, for example:

- "Bad character: the rightmost 'a' left of k is pattern[4] (R[6]['a'] = 4). Line it up:
  k − r = 6 − 4 = 2."
- "max(2, 4) = 4: the good suffix rule wins."

## Rules (Q15)

1. The three tables are right. Each is checked once its builder returns, against the
   pane's own tables. When the pane works the tables out itself, this rule is not judged.
2. Every match reported is real.
3. Every shift is safe: no shift jumps over a match.
4. The result equals a naive search.

## Other code (Q17)

`scan` finds the search by its shape:

- a `while` loop comparing `P[K] == T[S + K]` (or the two sides swapped);
- a line adding to S.

The table names come from how the search reads them: `R[K][…]`, `G[K + 1]`, and
`m − MP[1]`. Their builders are the functions those names are assigned from. Each
builder's last `for` loop gives its frames, and the array that loop reads by its variable
is drawn as its source row.

When the builders cannot be found, the pane works the tables out itself and says so. The
shift decision always shows the code's real shift; if that differs from `max`, the caption
says so. If shift changes twice without a compare in between (a missing `continue`), the
two changes count as one shift.

## Known limits (Q19)

- The tracer keeps 100 values of a list, so a call with a pattern or text longer than 100
  is not drawn.
- `str` input only.
- One window of columns is shown, around the pattern and its ghost.
- Captions for the tables follow the default rules. Code that builds different tables
  (a weak good suffix rule, for example) gets numbers that are right but captions that
  are not, and rule 1 fails.

## Tests

`tests/boyermoore.sim.mjs` replays the default trace and checks:

- each table, built frame by frame;
- the case table of the default code: shifts 0, 2, 4, 6, 10, 14 and 18, each with its bad
  character case, good suffix case, winner and shift;
- the captions and marks;
- the edge calls;
- three broken versions, each breaking its rule (a missing `continue` stops with a
  TypeError);
- the pane's own tables for code with inline tables;
- that no other default code is Boyer-Moore.

`tests/mode-switch.e2e.mjs` covers the new tab.
