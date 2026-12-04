// Sorting framework sim (2026-12-02 sorting framework design): every sort in
// src/panels/sorts.js runs its default code through runner.py (CPython), and
// every frame its facts module produces must meet the contract in
// src/panels/sortFacts.js. A new sort is checked here with no new test code;
// its own <name>.sim.mjs checks the algorithm's facts.
//   node tests/sorting.sim.mjs
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import { DSA_DEFAULT_CODE } from '../src/defaultCode.js';
import { dsaEntryById } from '../src/config.js';
import { SORTS, sortFor } from '../src/panels/sorting/sorts.js';
import { checkFrame, TAGS, isSorted } from '../src/panels/kits/sortFacts.js';

const root = fileURLToPath(new URL('..', import.meta.url));
const py = `
import sys, json
g = {}
exec(open("runner.py", encoding="utf-8").read(), g)
sys.stdout.write(g["__viz_run"](sys.stdin.read()))
`;
const run = (code) => JSON.parse(execFileSync(process.env.PYTHON || 'python', ['-c', py], { cwd: root, input: code, maxBuffer: 1 << 28 }).toString());

assert.equal(new Set(SORTS.map((s) => s.tab)).size, SORTS.length, 'tab ids are unique');
for (const s of SORTS) {
  const where = s.id;
  assert.equal(dsaEntryById(s.id).id, s.id, `${where}: a DSA mode with this id exists`);
  assert.equal(dsaEntryById(s.id).status, 'ready', `${where}: the mode is marked ready`);
  assert.equal(sortFor(s.id), s);
  for (const k of ['NEEDS', 'scan', 'analyse', 'legend']) assert.ok(s.facts[k], `${where}: facts module exports ${k}`);
  const code = DSA_DEFAULT_CODE[s.id];
  assert.ok(code, `${where}: has default code`);
  const scan = s.facts.scan(code);
  assert.ok(scan, `${where}: its scan recognises its own default code`);
  for (const [tag] of s.facts.legend(scan)) assert.ok(TAGS.includes(tag), `${where}: legend tag ${tag}`);
  // No other registered sort claims this code (each pane shows only its own sort).
  // Except where one sort contains another: Tim sort runs a real insertion sort.
  const CONTAINS = { 'sorting.tim-sort': ['sorting.insertion-sort'] };
  for (const o of SORTS) if (o !== s && !(CONTAINS[s.id] || []).includes(o.id)) assert.equal(o.facts.scan(code), null, `${o.id} must not recognise ${s.id}'s code`);

  const trace = run(code);
  assert.equal(trace.error, null, `${where}: default code runs`);
  const frames = s.facts.analyse(trace.steps, scan);
  assert.equal(frames.length, trace.steps.length, `${where}: one frame slot per step`);
  const live = frames.filter(Boolean);
  assert.ok(live.length > 0, `${where}: some step is detected`);
  live.forEach((f) => checkFrame(f, `${where} frame`));
  const last = live.at(-1);
  assert.equal(last.event, 'done', `${where}: the last frame is the verdict`);
  assert.ok(isSorted(last.arr), `${where}: the demo ends sorted`);
  assert.ok(last.arr.every((_, k) => (last.tags[k] || []).includes('done')), `${where}: every bar is done at the end`);
  assert.ok(live.some((f) => (f.moves || []).length || (f.flights || []).length), `${where}: some step moves bars or flies a value`);
  console.log(`  ✓ ${where}: ${live.length} frames meet the contract`);
}
console.log(`sorting framework sim: ok (${SORTS.length} sorts)`);
