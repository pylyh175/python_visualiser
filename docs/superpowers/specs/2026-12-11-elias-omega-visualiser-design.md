# Elias Omega visualiser — design (2026-12-11)

Grilled 2026-12-11, Q1–Q12, all answered "yes, recommended". Mode id
`data-compression.elias-omega` (Data Compression → Elias Omega), made `ready` by this
design. The codewords are the lecture's (FIT3155 week 5, slides 21–30), not the standard
form found in other books. The default code is that entry in `src/defaultCode.js`:
`elias_omega_encode(n)` and `elias_omega_decode(bits)`. It makes nine calls:

| Call | What it shows |
|------|---------------|
| encode 1 | N alone: the loop never runs |
| encode 3 | one length |
| encode 15 | two; 3 is `01` as a length, but `11` as a number |
| encode 16 | three: one more than 15, but 4 bits longer |
| encode 561 | the lecture's example: `0 01 0001 1000110001` |
| decode all of them | one stream of 39 bits with no separators |
| encode 0 | no codeword |
| decode `"100111"` | 1, then a codeword that is cut off |
| decode `"0121"` | not bits |

## Intent

Show why each part of a codeword is there:

- N takes a number of bits that the decoder cannot know, so its length goes in front. That
  takes bits too, so its length goes in front, and so on down to one bit.
- The first bit of a length is flipped to 0. That is how the decoder tells it from N.
- Each component tells the decoder how many bits to read next, so it finds the end of each
  codeword by itself.

## Non-goals (Q7)

- Elias gamma and delta, packing bits into bytes, a graph of length against N, a mode for
  numbers from 0 (slide 30). The last is mentioned when 0 is rejected.
- Numbers of more than 32 bits, streams of more than 200, runs of more than 40 calls. The
  pane says so, and draws the rest of the run.

## Where it lives

`src/panels/compression/eliasFacts.js` (pure) and `elias.js` (drawing), drawn by the
generic recursion pane renderer (`recursionPane.js`). `panes.js` gives the mode its own
entry, `ELIAS`, matched by mode id. What it shares with Huffman is in two kits beside them:
`callKit.js` (the calls of a trace, the words of a caption) and `stageKit.js` (the fit of
the stage). The right column has Huffman's CSS classes (`.huf-*`).

## Pane parts

1. **Strip (Q4).** One cell per call, red for an error or a wrong result.
2. **The stream (Q8, Q9).** On top all the time. Each finished codeword joins it as a block
   with its number. When a decode starts, the blocks merge into one grey run of bits. A
   frame slides over the bits being read and changes width; its tag says how many. A
   codeword gets its border and number back once it is decoded.
3. **Encode (Q1).** A row per component, N first, with the bits lined up on the right. For
   each length, one step each: it is measured (`10 − 1 = 9`), written in binary, its first
   bit flips, and it joins the front of the codeword below.
4. **Decode (Q2, Q10).** The same rows in the other order: the bits read, the flip, and how
   many bits to read next.
5. **The table and the sizes (Q3).** N, components, codeword, bits; a click jumps to the
   call. Two bars set the total against a fixed length.
6. **Colours (Q11).** A length is blue and N is green, everywhere. Yellow is the bit that
   flips or the bits being read, grey is not read yet, red is rejected.
7. **Errors (Q12).** A red row for 0, with the hint to encode n + 1. A frame that sticks out
   past the end, with empty red cells. A character that is not a bit, in red.

## Rules (Q5)

Judged over the whole run, as the trace goes:

| # | Rule | Broken by, for example |
|---|------|------------------------|
| 1 | A length is the length of the next component, minus 1; the first is one bit | forgetting the minus 1 |
| 2 | Lengths start with 0, N with 1 | forgetting the flip |
| 3 | No codeword is the start of another | forgetting the flip |
| 4 | Decoding gives the numbers back | forgetting the plus 1; accepting a codeword that is cut off |

## Recognition (Q6)

A function is told by what it takes and gives, not by its name or its variables:

- **encode** takes a number and gives bits with the number in binary at the end. Bits with
  it at the start are drawn as a wrong attempt.
- **decode** takes bits and gives the numbers in them: one, a list, or one in a tuple with
  where the next one starts.

The outermost calls are the items. A function whose codewords are the standard form is not
drawn: the pane shows the same number in both forms. With neither, the tab shows `NEEDS`.

Inside a call, the facts list every change of every variable:

- The codeword of an encode is the variable that grows at the front (or a list that does).
  How much it grew each time gives the components, right or wrong. A length counts as
  measured, in binary or flipped at the first step where some variable holds that value. A
  stage that the program skips is not shown.
- The components of a decode are the lecture's. One is read when the variable that counts
  the bits gets past it, or when some variable holds it. If the program gets a number that
  is not in the stream, the pane stops there and says so.

Two traps in the trace:

- A step shows the variables of outer frames too, so what a frame starts with is not a
  change, unless it is an argument.
- A variable that is given the value it already had does not change: two codewords `1` in a
  row. That is why the count of the bits read comes first.

## Fit

Sizes are fixed, so one CSS zoom (×1 to ×2) holds for every step, fitted to the largest
view of the run. The bits of the stream shrink from 15 px to 11 px if that keeps it on one
line. The right column drops below when there is no room beside the rows.

## Tests

- `tests/elias.sim.mjs` runs the default code through `runner.py` and checks the moments
  above, and the codewords against slides 27 and 28. It also runs recursion, lists, a
  decoder that reads bit by bit, broken code for each rule, the standard form, the limits,
  and every other default code.
- `tests/mode-switch.e2e.mjs` checks in Focus that the stage zooms and fits, that the frame
  slides, and that the blocks merge.
