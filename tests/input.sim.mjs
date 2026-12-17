// input() by replay: a run stops at the first unanswered input() and reports its
// prompt; the same code run again with one more answer gets one input() further.
//   node tests/input.sim.mjs
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

const root = fileURLToPath(new URL('..', import.meta.url));
const py = `
import sys, json, builtins
g = {}
exec(open("runner.py", encoding="utf-8").read(), g)
before = builtins.input
out = g["__viz_run"](*json.loads(sys.stdin.read()))
assert builtins.input is before, "input() is restored after the run"
sys.stdout.write(out)
`;
const run = (code, answers = [], seed = 1) => JSON.parse(execFileSync(process.env.PYTHON || 'python', ['-c', py],
  { cwd: root, input: JSON.stringify([code, answers, seed]), timeout: 30000 }).toString());
let passed = 0;
const check = (name, fn) => { fn(); passed++; console.log(`  ✓ ${name}`); };
const last = (t) => t.steps[t.steps.length - 1];

const TWO = 'print("start")\na = input("a? ")\nb = input("b? ")\nprint(a + b)\n';

check('waits at the first input() with its prompt', () => {
  const t = run(TWO);
  assert.equal(t.waiting, 'a? ');
  assert.equal(t.output, 'start\n');
  assert.equal(t.error, null);
  assert.equal(last(t).line, 2);
  assert.ok(!last(t).finished);
});
check('each answer gets one input() further; earlier steps are unchanged', () => {
  const t0 = run(TWO), t1 = run(TWO, ['x']), t2 = run(TWO, ['x', '']);
  assert.equal(t1.waiting, 'b? ');
  assert.equal(last(t1).line, 3);
  assert.deepEqual(t1.steps.slice(0, t0.steps.length), t0.steps);
  assert.equal(t2.waiting, null);
  assert.equal(t2.output, 'start\na? x\nb? \nx\n');
  assert.ok(last(t2).finished);
  assert.ok('a' in last(t2).locals && 'b' in last(t2).locals && !('input' in last(t2).locals));
});
check('input() with no prompt still waits', () => assert.equal(run('x = input()').waiting, ''));
check('two input() calls on one line: the waiting step shows the first answer', () => {
  const t = run('n = int(input("a? ")) + int(input("b? "))', ['5']);
  assert.equal(t.waiting, 'b? ');
  assert.equal(last(t).outLen, 'a? 5\n'.length);
});
for (const [what, code] of [
  ['bare except in a loop', 'while True:\n    try:\n        n = int(input("n? "))\n        break\n    except:\n        print("bad")\nprint("ok", n)'],
  ['except ValueError in a loop', 'while True:\n    try:\n        n = int(input("n? "))\n        break\n    except ValueError:\n        print("bad")\nprint("ok", n)'],
  ['finally', 'def ask():\n    try:\n        return input("n? ")\n    finally:\n        print("bye")\nn = ask()\nprint("ok", n)'],
]) check(`${what} does not swallow the wait or add to the output`, () => {
  const t = run(code);
  assert.equal(t.waiting, 'n? ');
  assert.equal(t.output, '');
  assert.equal(last(t).line, 3);
  assert.equal(t.error, null);
  assert.match(run(code, ['7']).output, /ok 7\n$/);
});
check('a wrong answer runs the handler and asks again', () => {
  const t = run('while True:\n    try:\n        n = int(input("n? "))\n        break\n    except ValueError:\n        print("bad")', ['x']);
  assert.equal(t.waiting, 'n? ');
  assert.equal(t.output, 'n? x\nbad\n');
});
check('an error after the answer is the program\'s own error', () => {
  const t = run('n = int(input("n? "))', ['x']);
  assert.equal(t.waiting, null);
  assert.match(t.error, /^ValueError/);
  assert.equal(t.errorLine, 1);
});
check('the seed fixes random across reruns', () => {
  const code = 'import random\ns = random.random()\nprint(s)\ninput()';
  assert.equal(run(code, [], 1).output, run(code, [], 1).output);
  assert.notEqual(run(code, [], 1).output, run(code, [], 2).output);
});
check('a user function named input is left alone', () => {
  const t = run('def input(p):\n    return "mine"\nprint(input("?"))');
  assert.equal(t.waiting, null);
  assert.equal(t.output, 'mine\n');
});
console.log(`input.sim: ${passed} checks passed`);
