// Graph framework sim (2026-12-07 graph framework design): every mode in
// src/panels/graphs/graphs.js runs its default code through runner.py
// (CPython) and must meet the contract there, on every step. A new mode is
// checked here with no new test code; its own <name>.sim.mjs checks the
// algorithm's facts.
//   node tests/graphs.sim.mjs
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import { DSA_DEFAULT_CODE } from '../src/defaultCode.js';
import { DSA_MODES } from '../src/config.js';
import { GRAPHS } from '../src/panels/graphs/graphs.js';

const root = fileURLToPath(new URL('..', import.meta.url));
const py = `
import sys, json
g = {}
exec(open("runner.py", encoding="utf-8").read(), g)
sys.stdout.write(g["__viz_run"](sys.stdin.read()))
`;
const run = (code) => JSON.parse(execFileSync(process.env.PYTHON || 'python', ['-c', py], { cwd: root, input: code, maxBuffer: 1 << 28 }).toString());

assert.equal(new Set(GRAPHS.map((g) => g.tab)).size, GRAPHS.length, 'tab ids are unique');
const ready = DSA_MODES.find((m) => m.id === 'graph').subModes.filter((m) => m.status === 'ready').map((m) => m.id);
assert.deepEqual(ready.sort(), GRAPHS.map((g) => g.id).sort(), 'the modes in graphs.js are the graph modes marked ready');

// No mode file imports another mode's (graphs.js says why).
const dir = new URL('../src/panels/graphs/', import.meta.url);
const files = [...readFileSync(new URL('graphs.js', dir), 'utf8').matchAll(/^import \w+ from '\.\/(\w+)\.js'/gm)].map((m) => m[1]);
assert.equal(files.length, GRAPHS.length, 'one mode file each');
for (const name of files) for (const f of [`${name}.js`, `${name}Facts.js`]) {
  const own = [...readFileSync(new URL(f, dir), 'utf8').matchAll(/from '\.\/(\w+)\.js'/g)].map((m) => m[1].replace(/Facts$/, ''));
  assert.deepEqual(own.filter((x) => x !== name && files.includes(x)), [], `${f} imports another mode's file`);
}

const NONSENSE = /undefined|NaN|\[object/;
for (const g of GRAPHS) {
  const where = g.id;
  for (const k of ['NEEDS', 'analyse', 'graphFound', 'frameAt']) assert.ok(g.facts[k], `${where}: facts module exports ${k}`);
  for (const k of ['badgeText', 'vertexTitle', 'jumpVertex', 'jumpEdge']) assert.equal(typeof g.draw[k], 'function', `${where}: draw.${k}`);
  for (const k of ['counters', 'strips', 'side']) assert.equal(typeof g[k], 'function', `${where}: ${k}`);
  assert.ok(g.legend.length && g.legend.every((x) => x.length === 2 && x[1]), `${where}: legend`);
  assert.ok(!g.facts.graphFound(g.facts.analyse(run('x = 1\n').steps)), `${where}: finds no graph where there is none`);

  const trace = run(DSA_DEFAULT_CODE[g.id]);
  assert.equal(trace.error, null, `${where}: default code runs`);
  const F = g.facts.analyse(trace.steps);
  assert.ok(g.facts.graphFound(F) && F.first >= 0, `${where}: finds the graph of its default code`);
  let n = 0;
  for (let i = F.first; i < trace.steps.length; i++) {
    const out = g.facts.frameAt(F, i), at = `${where} step ${i}`;
    if (!out) continue;
    n++;
    assert.ok(out.model && out.layout && out.states && out.edgeMarks && out.badges, `${at}: what graphDraw.js draws`);
    assert.ok(out.schema.graphCls && out.graphName, `${at}: the graph's name`);
    const groups = g.counters(out);
    assert.ok(groups.filter(Boolean).every((x) => Array.isArray(x) && x.length), `${at}: counters are lists`);
    const html = [out.caption || '', out.banner || '', groups, g.call ? g.call(out)[0] || '' : '', g.strips(out), g.side(out), [...out.badges.values()].map(g.draw.badgeText), out.model.verts.map((v) => g.draw.vertexTitle(v, out))].flat(2).join('\n');
    assert.ok(!NONSENSE.test(html), `${at}: ${(html.match(/.{0,60}(undefined|NaN|\[object).{0,40}/) || [])[0]}`);
  }
  assert.ok(n > 0, `${where}: some step has a frame`);
  console.log(`  ✓ ${where}: ${n} frames meet the contract`);
}
console.log(`graph framework sim: ok (${GRAPHS.length} modes)`);
