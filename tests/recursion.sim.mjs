// Recursion framework sim (2026-12-08 recursion framework design): every mode in
// src/panels/recursion/recursions.js runs its default code through runner.py
// (CPython) and must meet the contract there, on every step. A new mode is checked
// here with no new test code; its own <name>.sim.mjs checks the algorithm's facts.
// callFacts.js, which they all build on, is checked on small programs.
//   node tests/recursion.sim.mjs
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { DSA_DEFAULT_CODE } from '../src/defaultCode.js';
import { dsaEntryById } from '../src/config.js';
import { RECURSIONS } from '../src/panels/recursion/recursions.js';
import { findCalls, placeAt, madeBy, runCells, bannerAt } from '../src/panels/recursion/callFacts.js';
import { run, play } from './recursionKit.mjs';

/* ---------- callFacts.js ---------- */

const calls = (code, fn = 'f') => findCalls(run(code).steps, fn, (c, st, f) => { c.n = f.args.n; });
const tree = (c) => (c.children.length ? `${c.n}(${c.children.map(tree).join(' ')})` : `${c.n}`);

let C = calls('def f(n):\n    if n < 2:\n        return n\n    return f(n - 1) + f(n - 2)\nprint(f(3))\nprint(f(1))\n');
assert.deepEqual(C.runs.map((r) => tree(r.calls[0])), ['3(2(1 0) 1)', '1'], 'who called whom, one run per call from outside');
assert.deepEqual(C.runs[0].calls.map((c) => [c.n, c.depth, c.ret]), [[3, 0, 2], [2, 1, 1], [1, 2, 1], [0, 2, 0], [1, 1, 1]], 'depths and what each returned');
const phases = C.steps.map((_, i) => placeAt(C, i).phase);
assert.equal(phases[C.first - 1], 'before');
assert.equal(phases[C.runs[0].end], 'ret');
assert.equal(phases.at(-1), 'after');
assert.equal(madeBy(C.runs[0], C.runs[0].calls[2].first).length, 3, 'the calls made so far');
const cells = (i) => runCells(C, placeAt(C, i).run, i, () => ({ text: 'x', sub: 'done', state: 'taken', title: 't' })).map((c) => `${c.state} ${c.sub}`);
assert.deepEqual([cells(C.first), cells(C.runs[1].first), cells(C.steps.length - 1)], [['now …', 'wait …'], ['taken done', 'now …'], ['taken done', 'taken done']], 'the strip, run by run');

C = calls('def f(n):\n    if n == 0:\n        raise ValueError("x")\n    return f(n - 1)\ntry:\n    f(2)\nexcept ValueError:\n    print("caught")\n');
assert.ok(C.runs[0].calls.every((c) => c.exc === 'ValueError' && c.retAt === Infinity && C.at[c.end] && !C.at[c.end + 1]), 'calls that raise end too, though they never return');
assert.equal(bannerAt(C, C.steps.length - 1, 'why'), null, 'and what is caught needs no banner');

C = calls('def f(n):\n    return f(n + 1)\nf(0)\n');
const end = C.steps.length - 1;
assert.equal(C.runs[0].end, Infinity, 'calls that never end');
assert.match(bannerAt(C, end, 'n grows'), /^The trace stopped after \d+ calls: n grows, so the calls never end\.$/);
assert.equal(bannerAt(C, end - 1, 'n grows'), null, 'the banner waits for the last step');

C = calls('def f(n):\n    return n // 0 if n == 0 else f(n - 1)\nf(1)\n');
assert.equal(bannerAt(C, C.steps.length - 1, null), 'f() raised ZeroDivisionError.');

assert.equal(calls('def f(n):\n    return 1\nprint(2)\n'), null, 'never called');
assert.equal(findCalls(run('def f(n):\n    return 1\nf(1)\n').steps, 'f', () => false), null, 'the mode gives up');
console.log('  ✓ callFacts.js');

/* ---------- the modes ---------- */

// No mode file imports another mode's (recursions.js says why).
const dir = new URL('../src/panels/recursion/', import.meta.url);
const files = [...readFileSync(new URL('recursions.js', dir), 'utf8').matchAll(/^import \w+ from '\.\/(\w+)\.js'/gm)].map((m) => m[1]);
assert.equal(files.length, RECURSIONS.length, 'one mode file each');
for (const name of files) for (const f of [`${name}.js`, `${name}Facts.js`]) {
  const own = [...readFileSync(new URL(f, dir), 'utf8').matchAll(/from '\.\/(\w+)\.js'/g)].map((m) => m[1].replace(/Facts$/, ''));
  assert.deepEqual(own.filter((x) => x !== name && files.includes(x)), [], `${f} imports another mode's file`);
}

for (const r of RECURSIONS) {
  const where = r.id;
  assert.equal(dsaEntryById(r.id).id, r.id, `${where}: a DSA mode with this id exists`);
  assert.equal(dsaEntryById(r.id).status, 'ready', `${where}: the mode is marked ready`);
  for (const k of ['scan', 'analyse', 'frameAt']) assert.equal(typeof r.facts[k], 'function', `${where}: facts module exports ${k}`);
  for (const k of ['header', 'counters', 'draw']) assert.equal(typeof r[k], 'function', `${where}: ${k}`);
  assert.ok([undefined, 'bars', 'cells'].includes(r.array), `${where}: array`);
  assert.ok(r.legend.every((x) => x.length === 2 && x[1]), `${where}: legend`);
  assert.equal(play(r.facts, 'x = 1\n').F, null, `${where}: leaves other code to the recursion tree`);

  const p = play(r.facts, DSA_DEFAULT_CODE[r.id]);
  assert.equal(p.t.error, null, `${where}: default code runs`);
  assert.ok(p.F && p.F.first >= 0 && p.F.first < p.t.steps.length, `${where}: recognises its default code`);
  for (const f of p.frames) {
    assert.ok(Array.isArray(r.counters(f)), `${where}: counters are a list`);
    assert.ok(!/undefined|NaN|\[object/.test(r.header(f) + r.counters(f).join()), `${where}: header ${r.header(f)}`);
  }
  console.log(`  ✓ ${where}: ${p.frames.length} frames meet the contract`);
}

// The modes shown as the recursion tree: their default code runs.
for (const [id, code] of Object.entries(DSA_DEFAULT_CODE)) {
  if (!id.startsWith('recursion.') || RECURSIONS.some((r) => r.id === id)) continue;
  assert.equal(run(code).error, null, `${id}: default code runs`);
  console.log(`  ✓ ${id}: default code runs`);
}
console.log(`recursion framework sim: ok (${RECURSIONS.length} mode${RECURSIONS.length === 1 ? '' : 's'})`);
