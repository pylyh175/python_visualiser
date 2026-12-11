# LZ77 visualiser — design (2026-12-11)

Grilled 2026-12-11, Q1–Q12, all answered "yes, recommended". Mode id
`data-compression.lz77` (Data Compression → Lempel-Ziv 77), made `ready` by this design.
The tuples, the colours and the bits are the lecture's (FIT3155 week 5, slides 32–36). The
default code is that entry in `src/defaultCode.js`: `lz77_encode`, `find_longest_match` and
`lz77_decode`. It makes seven items:

| Item | What it shows |
|------|---------------|
| `aacaacabcabaaac`, window 6 | the lecture's example, with a match that overlaps itself |
| `abracadabra`, window 7 | a match of 3 just within reach; the end of the text |
| `abracadabra`, window 6 | the same match out of reach: 8 tuples, not 6; a tie |
| `aaaaaaaa` | a copy that is made almost wholly of itself |
| the empty text | no tuples |
| decode `(3, 2, 'c')` after 2 characters | it goes back too far |
| decode `(0, 2, 'c')` | it copies from nowhere |

## Intent

Show the three things that are hard to see in the code:

- Where the two parts of the window are, and how far they move after each tuple.
- Why the encoder picks its match: every offset is tried, and the longest wins.
- How a match can be longer than its offset: the copy reads what it has just written.

## Non-goals (Q7)

- LZSS, packing bits into bytes, a faster search such as the Z-algorithm.
- Texts of more than 40 characters, runs of more than 40 texts. The pane says so, and draws
  the rest. A search of more than 8 offsets keeps the 8 longest, and counts the others
  (Q12).

## Where it lives

`src/panels/compression/lz77Facts.js` (pure) and `lz77.js` (drawing), drawn by the generic
recursion pane renderer (`recursionPane.js`). `panes.js` gives the mode its own entry,
`LZ77`, matched by mode id. Two kits hold what the three compression modes share:
`callKit.js` (the calls of a trace, the words of a caption, an Elias omega codeword) and
`stageKit.js` (the fit of the stage, the tabs of its parts, the scroll of a short pane).
The right column has Huffman's CSS classes (`.huf-*`).

## Pane parts (Q8)

1. **Strip (Q5).** One cell per text, red for an error or a wrong result. Two tabs on the
   stage, encode and decode, jump to either half. Beside them is the tuple in hand: the
   best so far, the one found, or the one being decoded.
2. **The text (Q1).** One row of boxes. Two bands slide along it: the search window and the
   lookahead buffer. Text past them is grey. Each finished tuple gets a border around its
   part; a click jumps to it.
3. **The search (Q2).** A row for each offset: the lookahead buffer laid that far back, so
   each letter is under the one it is compared with. Green matches, the first difference is
   red, and a star marks the longest so far. The dashed line is the place reached, so an
   overlapping match is seen to cross it. When the tuple is written, an arrow steps back by
   its offset. The rows stay until the next turn.
4. **Decode (Q3).** The text empties and grows again, one box at a time; `?` is the next
   one. Arcs run from each character to its copy. An arc from a box that the same tuple has
   just written is orange.
5. **The table and the sizes (Q4).** Tuple, the text it stands for, its bits, how many. The
   offset and the length are in Elias omega, each plus 1, for 0 has no codeword; the
   character is in Huffman. Three bars set the total against a fixed length and ASCII. The
   caption says that LZ77 needs long repeats to win: the lecture's example takes 46 bits,
   against 30.
6. **Colours (Q9).** Blue is the search window and an offset, purple the lookahead buffer,
   green a match and a length, yellow the next character, orange a copy of a copy, grey not
   reached, red a difference or an error.
7. **Errors (Q10).** The tuple turns red. An arrow points at an empty red box before the
   text, or at the box that is being written. Without the check, the caption says what
   Python copies by mistake.

## Rules (Q6)

Judged over the whole run, as the trace goes:

| # | Rule | Broken by, for example |
|---|------|------------------------|
| 1 | Each match is the longest there is | stopping a match at the place reached; taking the first match |
| 2 | No match leaves the window | searching the whole text; no limit on the length |
| 3 | The tuples spell out the text | `pos += length`; leaving no next character at the end |
| 4 | Decoding gives the text back | copying a slice; no check of the offset |

Two habits are drawn without breaking a rule, and the caption says how the lecture does it
(Q11): a last tuple with no next character, and the farther match on a tie.

## Recognition (Q7)

A function is told by what it takes and gives, not by its name:

- **encode** takes a text and gives a list of `(offset, length, character)`.
- **decode** takes such a list and gives a text.

The outermost calls are the items, and a decode joins the encode that gave its list. If no
encode gives a list, a function in which one grows is taken for it: one that never ends,
crashes, or forgets its `return`. The turn it stopped in is drawn too, up to where it
stopped. With neither function, the tab shows `NEEDS`.

Inside an encode, the facts list every value that each variable gets:

- A turn ends when the list of tuples grows.
- The variable that goes through the offsets is the one whose values cover most of the
  window in each turn, as offsets or as places in the text. Each value is a try.
- The length of a try is the variable that ends most tries on the right length, as a count
  or as a pointer.
- The two sizes are whole numbers with such a name (`window_size`, `LOOKAHEAD`). Without
  one, they are told from how far the tries get.

A search that cannot be followed, such as one by `str.rfind`, shows only the match it found.

## Fit

Sizes are fixed, so one CSS zoom (×0.75 to ×2) holds for every step, fitted to the largest
view of the run. The boxes shrink from 28 px to 22 px when a text is longer than 24. The
right column drops below when there is no room beside the text.

## Tests

- `tests/lz77.sim.mjs` runs the default code through `runner.py` and checks the moments
  above, the tuples against slide 34 and the bits against slide 35. It also runs other ways
  to write the search and the decode, broken code for each rule, an encode that stops
  part-way, the limits, and every other default code.
- `tests/mode-switch.e2e.mjs` checks in Focus that the stage zooms and fits, that the bands
  are kept and slide, and the rows, arcs and borders at four moments.
