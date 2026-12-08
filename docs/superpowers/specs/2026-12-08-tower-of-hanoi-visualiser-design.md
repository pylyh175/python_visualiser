# Tower of Hanoi visualiser — design (2026-12-08)

Grilled 2026-12-08, Q1–Q8, all answered "yes, recommended". Mode id
`recursion.tower-of-hanoi` (Recursion → Tower of Hanoi), made `ready` by this design, on
the recursion framework (`2026-12-08-recursion-framework-design.md`). The default code
is that entry in `src/defaultCode.js`: a recursive `hanoi(n, source, helper, target)`
and six examples (a whole tower; part of one; one disk; none; a move against the rules;
an empty peg).

## Intent

Show **why** the calls are as they are: the biggest disk can only move once all smaller
ones are out of its way, and moving those is the same problem with one disk less and the
pegs in other roles.

## Non-goals (v1)

- More than 12 disks, generators, a loop, or code that only counts: the recursion tree.

## Pane parts

1. **Pegs (Q1).** `pop()` lifts the disk, `append()` carries it over and puts it down.
2. **The running call's job (Q2).** Its source, helper and target under the pegs; the
   disks it must move are bright, the others fade; a dashed outline where they must end
   up. A call with no disks keeps its caller's, so that the picture does not flicker.
3. **A row per open call (Q3)**, with its plan: done, now, to do. Calls that have ended
   are the ticks in their caller's plan.
4. **A cell per move (Q4)**, in the colour of its disk, up to 31. The running call's own
   are underlined.
5. **Examples (Q7).** A cell each: its moves, red if it broke a rule or stopped.

Clicking an example, a row or a move jumps there.

## Captions (Q5)

Why a disk cannot move yet, what a new call is for ("out of the way of disk 3", "on top
of disk 3"), the sum on the way back (3 + 1 + 3 = 7), and at the end the fewest moves
possible.

## Rules (Q6)

1. One disk at a time, from the top of a peg.
2. No disk is on a smaller one. Red as long as one is, also in the examples after it.
3. Each call has fewer disks. Breaking it never ends: the pane says so when the trace
   stops.

## Other code (Q8)

| Code | Where the pegs come from |
|------|--------------------------|
| `pegs[source].pop()` | the dict or list `pegs` |
| `source.pop()` | the lists, told apart by their identity in the trace |
| `print(…, source, …, target)` | worked out: each such line moves the top disk, from a tower of n disks |

Pegs that the trace does not show (in an object, say) are worked out as well. Lists with
the names of the parameters are called A, B and C: after one call "the target" would be
two different things.

## Approaches considered

- **Pegs and roles from what the code does (chosen)**: where it pops from and appends to,
  so broken code, such as pegs that are not swapped, still gets a picture of what goes
  wrong.
- **Roles from the order of the arguments in the two calls.** Rejected: that is what
  beginners get wrong.
- **A row for every call.** Rejected: 15 for three disks.

## Known limits

- Code that only prints must name the source before the target.
- A helper peg that is worked out (`6 - a - b`) instead of passed on: the tree.
