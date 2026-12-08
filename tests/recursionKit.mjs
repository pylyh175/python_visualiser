// What the recursion sims share: run code through runner.py (CPython) and replay
// the trace through a mode's pure facts module (contract in
// src/panels/recursion/recursions.js).
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

const root = fileURLToPath(new URL('..', import.meta.url));
const py = `
import sys, json
g = {}
exec(open("runner.py", encoding="utf-8").read(), g)
sys.stdout.write(g["__viz_run"](sys.stdin.read()))
`;
export const run = (code) => JSON.parse(execFileSync(process.env.PYTHON || 'python', ['-c', py], { cwd: root, input: code, maxBuffer: 1 << 28 }).toString());

// HTML → the text it shows.
export const strip = (html) => String(html || '').replace(/<[^>]+>/g, '').replace(/&gt;/g, '>').replace(/&lt;/g, '<').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&');

const CELLS = ['now', 'wait', 'taken', 'skip', 'bad'], ROWS = ['active', 'open', 'done'];
const NONSENSE = /undefined|NaN|Infinity|\[object/;

// The parts of a frame that the pane draws for every mode, on step i of n.
export function checkFrame(f, F, n, at) {
  const step = (k) => Number.isInteger(k) && k >= 0 && k < n;
  assert.ok(f && strip(f.caption), `${at}: a caption`);
  for (const r of f.rules || []) assert.ok(Number.isInteger(r.n) && [true, false, null].includes(r.ok) && r.text, `${at}: rule ${JSON.stringify(r)}`);
  if (f.strip) assert.ok(f.strip.label, `${at}: the strip has a label`);
  for (const c of f.strip ? f.strip.cells : []) assert.ok(CELLS.includes(c.state) && step(c.step) && c.text && typeof c.sub === 'string' && c.title, `${at}: cell ${JSON.stringify(c)}`);
  for (const r of f.rows || []) assert.ok(ROWS.includes(r.state) && step(r.step) && r.text && (r.ret === null || typeof r.ret === 'string'), `${at}: row ${JSON.stringify(r)}`);
  assert.ok(Number.isInteger(F.rows) && (f.rows || []).length <= F.rows, `${at}: F.rows is the most rows there are`);
  const all = [f.caption, f.banner || '', JSON.stringify([f.rules, f.strip, f.rows])].join('\n');
  const bad = NONSENSE.exec(all);
  if (bad) assert.fail(`${at}: ${all.slice(Math.max(0, bad.index - 60), bad.index + 50)}`);
}

// Run code and take every frame: F (null: not this mode's kind), frames, captions
// as text, says(re): is there such a caption, bad(n): what rule n says where it is
// first broken.
export function play(facts, code) {
  const t = run(code), scan = facts.scan(code);
  const F = scan && facts.analyse(t.steps, scan);
  const frames = F ? t.steps.map((_, i) => facts.frameAt(F, i)) : [];
  frames.forEach((f, i) => checkFrame(f, F, t.steps.length, `step ${i}`));
  const caps = frames.map((f) => strip(f.caption));
  return { t, F, frames, caps, says: (re) => caps.some((c) => re.test(c)), bad: (n) => (frames.map((f) => f.rules[n - 1]).find((r) => r.ok === false) || {}).text };
}
