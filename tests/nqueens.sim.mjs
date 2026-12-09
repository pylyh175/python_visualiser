// N-Queens sim (2026-12-09 N-Queens design): runs runner.py on the default code with
// CPython, replays the trace through the pure facts module, and checks the moments the
// animation must show. Broken code must break the rule it breaks; other ways to write it
// must be found, and other code must not.
//   node tests/nqueens.sim.mjs          → assertions
//   node tests/nqueens.sim.mjs --dump   → one caption per step
import assert from 'node:assert/strict';
import { DSA_DEFAULT_CODE } from '../src/defaultCode.js';
import * as facts from '../src/panels/recursion/nQueensFacts.js';
import { play as playMode, run } from './recursionKit.mjs';

const { scan } = facts;
const play = (code) => playMode(facts, code);

const code = DSA_DEFAULT_CODE['recursion.n-queens'].replace(/\r\n/g, '\n');
const { t, F, frames, caps } = play(code);
assert.equal(t.error, null, 'default code runs cleanly');

if (process.argv.includes('--dump')) {
  caps.forEach((c, i) => { if (c !== caps[i - 1]) console.log(String(i).padStart(4), `L${t.steps[i].line}`, c); });
  process.exit(0);
}

let checks = 0;
const ok = (cond, msg) => { assert.ok(cond, msg); checks++; };
const eq = (a, b, msg) => { assert.deepEqual(a, b, msg); checks++; };
const at = (re, from = 0) => { const i = caps.findIndex((c, k) => k >= from && re.test(c)); assert.ok(i >= 0, `caption ${re}`); checks++; return i; };
const rules = (f) => f.rules.map((r) => (r.ok === null ? '–' : r.ok ? '✓' : '✗')).join('');
const queens = (f) => f.queens.map((q) => `${q.r}${q.c}${q.state === 'set' ? '' : q.state[0]}`).join(' ');
const chips = (f) => f.chips.map((x) => `${x.name}=${x.values.join(',')}${x.probe !== null ? `?${x.probe}${x.hit ? '!' : ''}` : ''}${x.added.length ? `+${x.added}` : ''}${x.removed.length ? `-${x.removed}` : ''}`).join(' ');
const lines = (f) => f.lines.map((l) => `${l.from.r}${l.from.c}${l.kind}`).join(' ');
const strips = (f) => f.strip.cells.map((c) => `${c.text} ${c.sub} ${c.state}`);
const of = (f, ...states) => f.tree.filter((x) => states.includes(x.state)).map((x) => (x.kind === 'root' ? 'root' : x.text));
const ways = (f) => f.gallery.map((x) => x.cells.map(([, c]) => c).join('') + (x.mirror !== null ? `~${x.mirror + 1}` : '')).join(' ');
const last = (p) => p.frames.at(-1);

// Before the first example: nothing on the board, the whole tree faint.
let i = at(/^First: 4 queens on a 4 × 4 board, so that no two share a row, a column or a diagonal\./);
eq([frames[i].n, frames[i].draw, queens(frames[i]), rules(frames[i]), of(frames[i], 'todo').length, frames[i].total], [4, true, '', '–––', 61, 2], '17 calls and 44 skips to come');
at(/^solve_n_queens sets up an empty 4 × 4 board and 3 sets for what the queens attack\.$/);
i = at(/^Start with row 0: try its 4 columns one after the other\.$/);
eq([frames[i].row, of(frames[i], 'active')], [0, ['root']], 'the first call');

// Safe: the look-up, the queen, and what it marks.
i = at(/^Is row 0, column 0 safe\? column 0 is free, \/ diagonal 0 is free, \\ diagonal 0 is free\.$/);
eq([frames[i].trying, chips(frames[i])], [{ r: 0, c: 0, verdict: 'ok' }, 'cols=?0 pos_diag=?0 neg_diag=?0'], 'looked up, not there');
i = at(/^Safe: no queen on column 0 or on its diagonals\. Place the queen\.$/);
i = at(/^The queen is on row 0, column 0\. Mark what it attacks: cols gets 0, pos_diag gets 0, neg_diag gets 0\.$/);
eq([queens(frames[i]), frames[i].trying, frames[i].attacked.length], ['00n', null, 9], 'placed: its column and diagonal are attacked');
i = at(/^Row 0 holds a queen at column 0\. Now the rows below: call backtrack\(1\)\.$/);
eq([queens(frames[i]), chips(frames[i]), rules(frames[i])], ['00', 'cols=0 pos_diag=0 neg_diag=0+0', '✓––'], 'marked: the last add still glows');
i = at(/^A new call for row 1\. Only columns 2 and 3 are safe\.$/);
eq([of(frames[i], 'open', 'active'), frames[i].row], [['root', '0'], 1], 'one row down');

// Skips, one per kind, with the line from the queen that attacks.
i = at(/^Is row 1, column 0 safe\? column 0 is taken \(in cols\)/);
eq([frames[i].trying.verdict, chips(frames[i])], ['bad', 'cols=0?0! pos_diag=0?1 neg_diag=0?1'], 'found in cols');
i = at(/^Attacked: the queen at row 0, column 0 is in column 0 too\. Skip column 0\.$/);
eq([lines(frames[i]), of(frames[i], 'skip')], ['00col', ['|']], 'a column');
i = at(/^Attacked: the queen at row 0, column 0 is on the same \\ diagonal \(row − col = 0\)\. Skip column 1\.$/);
eq(lines(frames[i]), '00neg', 'a \\ diagonal');
i = at(/^Attacked: the queen at row 1, column 2 is on the same \/ diagonal \(row \+ col = 3\)\. Skip column 1\.$/);
eq([lines(frames[i]), frames[i].counts.skips], ['12pos', { col: 2, pos: 1, neg: 1, row: 0, none: 0 }], 'a / diagonal, and the skips by kind');
i = at(/^Attacked: the queen at row 1, column 2 is in column 2 too \(and 1 other queen\)\. Skip column 2\.$/);
eq(lines(frames[i]), '12col 00neg', 'two queens attack: the column first, as the code checks it first');

// A dead end, and back.
i = at(/^A new call for row 2\. Every column is attacked: this will be a dead end\.$/);
i = at(/^Row 2: every column is attacked, so this is a dead end\. Go back to row 1 and move its queen on\.$/, i);
eq([frames[i].dead, of(frames[i], 'skip').slice(-4)], [{ row: 2, marks: ['col', 'pos', 'col', 'neg'] }, ['|', '/', '|', '\\']], 'every square of the row says why');
i = at(/^Back to row 1, to move its queen on\.$/, i);
i = at(/^Undo: the queen leaves row 1, column 2, and cols, pos_diag and neg_diag forget what it attacked\./, i);
const undone = caps.findIndex((c, k) => k > i && /^Row 1 can still try column 3\.$/.test(c));
eq([queens(frames[undone]), chips(frames[undone]), of(frames[undone], 'dead'), rules(frames[undone]), frames[undone].counts.dead], ['00', 'cols=0 pos_diag=0 neg_diag=0--1', ['2'], '✓✓–', 1], 'as it was before the try; the last remove still shows');
ok(frames.slice(i, undone).some((f) => chips(f).includes('-2')), 'what is removed shows');

// The first solution: saved as a copy, flying into the gallery.
i = at(/^Row 3 holds a queen at column 2\. That was the last row: call backtrack\(4\) once more\.$/);
i = at(/^All 4 queens are placed: row 4 is past the last row\. This is the base case\.$/, i);
eq([queens(frames[i]), frames[i].counts.found], ['01 13 20 32', 0], 'four queens, not saved yet');
at(/^Save this way in solutions: a copy of each row, because board keeps changing\.$/, i);
i = at(/^solutions has 1 of 2 ways\. It is a copy: it stays as it is when board changes\.$/, i);
eq([ways(frames[i]), frames[i].fly, frames[i].gallery[0].state, rules(frames[i])], ['1302', 0, 'new', '✓✓✓'], 'saved');
i = at(/^solutions has 2 of 2 ways\.$/, i);
eq(ways(frames[i]), '1302 2031~1', 'the second is the mirror of the first');
i = at(/^All 2 ways for 4 queens, after 16 queens placed, 44 squares skipped and 4 dead ends\. Way 2 is the mirror of way 1\.$/, i);
eq([queens(frames[i]), of(frames[i], 'todo'), frames[i].counts, ways(frames[i])], ['', [], { tries: 60, skips: { col: 28, pos: 9, neg: 7, row: 0, none: 0 }, placed: 16, dead: 4, found: 2 }, '1302 2031~1'], 'all of it');

// One queen, none for 2 and 3, the empty board, and n = -1.
i = at(/^One queen: one way, the only square\./, i);
i = at(/^No way for 2 queens: every try ended in a dead end \(2 of them\)\./, i);
i = at(/^No way for 3 queens: every try ended in a dead end \(3 of them\)\./, i);
i = at(/^Row 0 is the end already: there are no rows to fill\. This is the base case\.$/, i);
eq([frames[i].draw, frames[i].n], [false, 0], 'nothing to draw');
i = at(/^No queens: one way, the empty board\./, i);
i = at(/^n is -1: a board cannot have -1 rows\.$/, i);
eq([frames[i].tree, frames[i].draw], [[], false], 'no search');
i = at(/^solve_n_queens stopped with ValueError: n must not be negative\.$/, i);
eq(strips(last({ frames })), ['n = 4 2 ways taken', 'n = 1 1 way taken', 'n = 2 0 ways taken', 'n = 3 0 ways taken', 'n = 0 1 way taken', 'n = -1 error bad'], 'the examples');
eq([last({ frames }).banner, F.rows], [null, 0], 'caught: no banner; no rows');

for (const f of frames) {
  ok(f.queens.every((q) => q.state !== 'bad') && f.lines.every((l) => f.trying && l.to.r === f.trying.r && l.to.c === f.trying.c), 'no queen is attacked, and lines end at the square tried');
  ok(f.tree.every((x) => x.parent === null || f.tree.findIndex((y) => y.key === x.parent) < f.tree.indexOf(x)), 'a parent comes before what is under it');
}

/* ---------- broken code ---------- */

const fn = code.slice(0, code.indexOf('# One queen per row'));
const edit = (a, b, n = 4) => { assert.ok(fn.includes(a), a); return play(`${fn.replace(a, b)}print(solve_n_queens(${n}))\n`); };
const SAVE = 'solutions.append(["".join(r) for r in board])';

let p = edit(SAVE, 'solutions.append(board)');
eq([rules(last(p)), p.bad(3), strips(last(p))], ['✓✓✗', 'solutions changes with board: not a copy', ['n = 4 2 ways bad']], 'no copy');
ok(p.says(/^Way 1 just changed with board: solutions holds board itself, not a copy!$/) && p.says(/^Done, but each saved way is board itself/), 'it says so');
eq(last(p).gallery.map((x) => x.state), ['bad', 'bad'], 'the saved boards are empty now');
p = edit(SAVE, 'solutions.append(board[:])');
eq(p.bad(3), 'solutions changes with board: not a copy', 'a shallow copy shares the rows');

p = edit('            neg_diag.remove(row - col)\n', '');
eq([rules(last(p)), p.bad(2)], ['✓✗–', 'neg_diag still holds -1'], 'a set is not undone');
ok(p.says(/^The try was not undone: neg_diag still holds -1\.$/) && p.says(/^Skip column \d, but no queen on the board attacks row \d, column \d: a set still holds an old value!$/) && p.says(/^Done, but only 0 of the 2 ways were found\.$/), 'what goes wrong');

p = edit(/\n.*board\[row\]\[col\] = "\.".*/.exec(fn)[0], '');
eq([rules(last(p)), p.bad(2)], ['✗✗✓', 'the queen at row 1, column 2 was not taken back'], 'the board is not undone');
ok(p.frames.some((f) => f.queens.some((q) => q.state === 'bad')), 'queens that attack each other are red');

p = edit('(row - col) in neg_diag', '(row + col) in neg_diag');
eq([rules(last(p))[0], p.bad(1)], ['✗', 'the queen at row 1, column 1 is on the \\ diagonal of the queen at row 0, column 0'], 'the wrong diagonal');
ok(p.says(/^The code places the queen, but the queen at row 1, column 1 is on the same \\ diagonal/) || p.says(/^The code places the queen, but the queen at row 0, column 0 is on the same \\ diagonal/), 'it says so as it places it');

/* ---------- other ways to write it ---------- */

const LIST = `def solve(n):
    queens = []
    count = 0
    def is_safe(row, col):
        for r in range(row):
            c = queens[r]
            if c == col or abs(c - col) == row - r:
                return False
        return True
    def place(row):
        nonlocal count
        if row == n:
            count += 1
            print(queens)
            return
        for col in range(n):
            if not is_safe(row, col):
                continue
            queens.append(col)
            place(row + 1)
            queens.pop()
    place(0)
    return count
print(solve(4))
`;
p = play(LIST);
eq([p.F.s.kind, p.F.s.helper.fn, p.F.s.how, rules(last(p)), strips(last(p))], ['append', 'is_safe', 'count', '✓✓–', ['n = 4 2 ways taken']], 'a list and a helper, counted');
i = p.caps.findIndex((c) => /^is_safe compares with the queen in row 1 \(column 2\): it attacks along the \/ diagonal\.$/.test(c));
eq([p.frames[i].scan, lines(p.frames[i])], [{ name: 'is_safe', rows: [{ r: 0, c: 0 }, { r: 1, c: 2 }], at: 1, hit: true }, '12pos'], 'the row it compares with');
ok(p.says(/^count is now 2 of 2\.$/) && p.frames.every((f) => !f.chips.length), 'counted, and no sets');

p = play(`def solve(n):
    out = []
    cols = [-1] * n
    def ok(r, c):
        return all(cols[k] != c and abs(cols[k] - c) != r - k for k in range(r))
    def go(r):
        if r == n:
            out.append(cols[:])
            return
        for c in range(n):
            if ok(r, c):
                cols[r] = c
                go(r + 1)
    go(0)
    return out
print(solve(5))
`);
eq([p.F.s.kind, rules(last(p)), last(p).counts.found, last(p).gallery.filter((x) => x.mirror !== null).length], ['index', '✓✓✓', 10, 5], 'queens[row] = col with no undo: old values below are not queens');
ok(p.frames.every((f) => f.row === null || f.queens.every((q) => q.r <= f.row)), 'only the rows filled so far');
ok(p.says(/^All 10 ways for 5 queens, .* 5 of them are mirrors of earlier ways\.$/), 'mirrors');

p = play(`N = 4
board = [["."] * N for _ in range(N)]
def safe(r, c):
    for i in range(r):
        if board[i][c] == "Q":
            return False
    for i, j in zip(range(r - 1, -1, -1), range(c - 1, -1, -1)):
        if board[i][j] == "Q":
            return False
    for i, j in zip(range(r - 1, -1, -1), range(c + 1, N)):
        if board[i][j] == "Q":
            return False
    return True
def solve(r):
    if r == N:
        print(board)
        return
    for c in range(N):
        if safe(r, c):
            board[r][c] = "Q"
            solve(r + 1)
            board[r][c] = "."
solve(0)
`);
eq([p.F.s.kind, p.F.s.wrap, p.F.s.how, rules(last(p)), last(p).counts.found], ['board', null, 'print', '✓✓–', 2], 'a board at the top, checked by a helper, printed');
ok(p.says(/^Way 2 of 2 is printed\.$/), 'printed');

p = play('def place(row, cols):\n    if row == 4:\n        print(cols)\n        return\n    for col in range(4):\n        if col not in cols:\n            cols.append(col)\n            place(row + 1, cols)\n            cols.pop()\nplace(0, [])\n');
eq([p.bad(1), strips(last(p))], ['the queen at row 1, column 1 is on the \\ diagonal of the queen at row 0, column 0', ['n = 4 24 ways bad']], 'columns only: rooks, not queens');

// Bigger boards: only the last frame (a frame each would hold thousands of tree nodes).
const end = (src) => { const tr = run(src), G = facts.analyse(tr.steps, scan(src)); return facts.frameAt(G, tr.steps.length - 1); };
let f = end(`${fn}print(len(solve_n_queens(7)))\n`);
ok(f.gallery.length === 12 && f.more > 0 && /^The run was cut off after \d+ calls: 7 queens take too many steps to record\.$/.test(f.banner), 'a gallery of 12, the rest as a count, and the cut-off said');
f = end(`${fn}print(len(solve_n_queens(11)))\n`);
eq([f.draw, f.attacked], [false, []], 'too big to draw');

/* ---------- other code: the recursion tree ---------- */

for (const [id, other] of Object.entries(DSA_DEFAULT_CODE)) if (id !== 'recursion.n-queens') eq(scan(other.replace(/\r\n/g, '\n')), null, `${id} is something else`);
const not = (what, text) => ok(!play(text).F, `${what} is something else`);
not('a copy for each call', 'def place(row, queens):\n    if row == 4:\n        print(queens)\n        return\n    for col in range(4):\n        if all(c != col and abs(c - col) != row - r for r, c in enumerate(queens)):\n            place(row + 1, queens + [col])\nplace(0, [])\n');
not('a row that never moves on', fn.replace('backtrack(row + 1)  ', 'backtrack(row)      ') + 'solve_n_queens(4)\n');
not('a generator', 'def place(row, queens):\n    if row == 4:\n        yield queens[:]\n    for col in range(4):\n        queens.append(col)\n        yield from place(row + 1, queens)\n        queens.pop()\nprint(list(place(0, [])))\n');

console.log(`ok — ${checks} checks`);
