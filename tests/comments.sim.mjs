// Comment colouring sim (2026-12-14, grilled Q1–Q10): the editor shows `#`
// comments and own-line triple-quoted docstrings in grey. commentParts() splits
// each line into [text, isComment] pieces; joined, they must give the line back
// exactly, or the textarea's caret drifts off the visible letters.
//   node tests/comments.sim.mjs
import assert from 'node:assert/strict';
import { commentParts } from '../src/editor/comments.js';
import { DEFAULT_CODE, DSA_DEFAULT_CODE } from '../src/defaultCode.js';

let checks = 0;
const eq = (a, b, msg) => { assert.deepEqual(a, b, msg); checks++; };
// Each line comes back as one string, its comment pieces in [brackets]: 'x = 1  [# note]'.
const shape = (lines) => commentParts(lines).map((ps) => ps.map(([t, c]) => (c ? `[${t}]` : t)).join(''));

eq(shape(['x = 1  # note']), ['x = 1  [# note]'], 'a comment after code');
eq(shape(['# a whole line']), ['[# a whole line]'], 'a whole-line comment');
eq(shape(['    # indented']), ['    [# indented]'], 'an indented comment keeps its indent as code');
eq(shape(['print("#")']), ['print("#")'], 'a # inside a string is code');
eq(shape(["print('a # b')  # c"]), ["print('a # b')  [# c]"], 'string first, then the real comment');
eq(shape(['s = "a\\"#b"  # c']), ['s = "a\\"#b"  [# c]'], 'an escaped quote does not end the string');
eq(shape(['s = ""  # c']), ['s = ""  [# c]'], 'an empty string');
eq(shape(['s = "#']), ['s = "#'], 'an unclosed string runs to the end of its line');
eq(shape(['s = "#', 'x = 1  # c']), ['s = "#', 'x = 1  [# c]'], '...and stops there');
eq(shape(['s = "a \\', '# b"  # c']), ['s = "a \\', '# b"  [# c]'], 'a \\ at the end carries a string on');
eq(shape(['s = "a \\\\', '# c']), ['s = "a \\\\', '[# c]'], 'but an escaped \\\\ does not');

eq(shape(['"""', 'Text # not a comment', '"""', 'def f():']),
  ['["""]', '[Text # not a comment]', '["""]', 'def f():'], 'a docstring over several lines');
eq(shape(['    """One line."""', '    return 1  # one']),
  ['    ["""One line."""]', '    return 1  [# one]'], 'a one-line docstring, indented');
eq(shape(["'''", 'single quotes', "'''"]), ["[''']", '[single quotes]', "[''']"], "''' works too");
eq(shape(['r"""', 'raw \\d', '"""']), ['[r"""]', '[raw \\d]', '["""]'], 'an r prefix');
eq(shape(['"""Doc', 'ends here."""  # after']), ['["""Doc]', '[ends here."""]  [# after]'], 'a comment after the closing quotes');
eq(shape(['"""', 'say \\""" here', '"""']), ['["""]', '[say \\""" here]', '["""]'], 'an escaped quote inside a docstring');
eq(shape(['"""', 'x = 1']), ['["""]', '[x = 1]'], 'an unclosed docstring greys the rest, as editors do');

eq(shape(['x = """', 'a # b', '"""', 'y = 1  # c']), ['x = """', 'a # b', '"""', 'y = 1  [# c]'],
  'an assigned triple-quoted string is code, # and all');
eq(shape(['print("""hi # there""")  # c']), ['print("""hi # there""")  [# c]'], 'a passed triple-quoted string is code');
eq(shape(['f"""', '{x} # y', '"""']), ['f"""', '{x} # y', '"""'], 'an f-string is data, not a docstring');

// Every default renders exactly the text it holds, and its docstring and comments go grey.
const all = { '(none)': DEFAULT_CODE, ...DSA_DEFAULT_CODE };
for (const [id, code] of Object.entries(all)) {
  const lines = code.replace(/\r\n/g, '\n').split('\n');
  eq(commentParts(lines).map((ps) => ps.map(([t]) => t).join('')), lines, `${id}: the pieces give the text back`);
  eq(commentParts(lines).every((ps) => ps.every(([t], k) => t !== '' && (k === 0 || ps[k - 1][1] !== ps[k][1]))), true,
    `${id}: no empty pieces, and neighbours differ`);
}
const fib = shape(DSA_DEFAULT_CODE['recursion.fibonacci'].split('\n'));
eq([fib[0], fib.find((l) => l.startsWith('def ')), fib.find((l) => l.startsWith('print('))],
  ['["""]', 'def fib(n):', 'print(fib(6))                        [# 8]'], 'Fibonacci: docstring grey, code not, comment grey');

console.log(`ok — ${checks} checks`);
