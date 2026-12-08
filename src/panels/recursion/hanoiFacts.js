/* ═══════════════ Tower of Hanoi facts (pure — no DOM, no state) ═══════════════
   2026-12-08 tower of hanoi design. scan() finds a Tower of Hanoi in the code: a
   function that calls itself twice, with one disk less and the same three pegs in
   another order. Where it takes a disk from and puts it says which parameter is
   which, so any names will do:
     dict    pegs[source].pop(): the pegs are in a dict or list, the parameters name them
     lists   source.pop(): the parameters are the pegs
     model   print(…, source, …, target): there are no pegs, so each such line is a move
             of the top disk, from a tower of n disks
   analyse() reads the trace: every example (a call from outside) with its calls and
   its moves, and the pegs at every step. frameAt() is all the pane draws for one step.

   A peg's id is what the parameter holds ('A'), or the list's ref in the trace. */

import { ID, codeLines, defsOf } from '../kits/sortFacts.js';
import { h, plural, same, topId } from '../kits/traceKit.js';
import { paramsOf, valueIn, findCalls, placeAt, madeBy, runCells, bannerAt } from './callFacts.js';
import { escapeHtml } from '../../utils.js';

const MAX_DISKS = 12;
const MAX_CELLS = 31;   // moves that get a cell each: 5 disks

// A line's code without the text in quotes; what an f-string puts in stays.
const unquoted = (t) => t.replace(/([fF]?)(["'])(.*?)\2/g, (m, f, q, text) => (f ? (text.match(/\{[^}]*\}/g) || []).join(' ') : ' '));

export function scan(code) {
  const lines = codeLines(code);
  for (const d of defsOf(lines)) {
    if (d.calls < 2) continue;
    const params = paramsOf(lines[d.line - 1]), self = new RegExp(`\\b${d.fn}\\s*\\(`);
    const body = d.body.map((ln) => ({ ln, t: lines[ln - 1] }));
    const calls = body.filter((x) => self.test(x.t)).map((x) => x.t).join('\n');
    const n = !body.some((x) => /\byield\b/.test(x.t)) && params.find((p) => new RegExp(`\\b${p}\\s*-\\s*1\\b`).test(calls));
    if (!n) continue;
    const rest = body.filter((x) => !self.test(x.t));
    const peg = (ops) => rest.map(({ ln, t }) => ({ ln, t, m: new RegExp(`([\\w.]+)\\s*(?:\\[\\s*(${ID})\\s*\\])?\\s*\\.(?:${ops})\\s*\\(`).exec(t) }))
      .filter((x) => x.m && params.includes(x.m[2] || x.m[1]))
      .map((x) => ({ ln: x.ln, t: x.t, name: x.m[2] || x.m[1], of: x.m[2] ? x.m[1] : null }))[0];
    const take = peg('pop|popleft'), put = peg('append|appendleft|insert');
    const told = rest.filter((x) => !/^\s*(if|elif|while|for|return|def)\b/.test(x.t))
      .map((x) => ({ ln: x.ln, names: [...new Set(unquoted(x.t).match(new RegExp(`\\b${ID}\\b(?!\\s*[.([])`, 'g')))].filter((w) => w !== n && params.includes(w)) }))
      .filter((x) => x.names.length > 1);
    const real = take && put;
    if (!real && !told.length) continue;
    const [from, to] = real ? [take.name, put.name] : told[0].names;
    const of = real ? take.of : null;
    const via = params.find((p) => ![n, from, to, of].includes(p) && new RegExp(`\\b${p}\\b`).test(calls));
    if (!via || from === to) continue;
    return {
      fn: d.fn, n, from, via, to, of,
      kind: !real ? 'model' : of ? 'dict' : 'lists',
      moveLines: new Set(real ? [put.ln] : told.filter((x) => same(x.names.slice(0, 2), [from, to])).map((x) => x.ln)),
      flip: !!real && /\.pop\s*\(\s*0\s*\)|\.popleft\s*\(/.test(take.t),   // the top is the front of the list
    };
  }
  return null;
}

/* ---------- the trace ---------- */

const isPeg = (x) => Array.isArray(x) && x.every((d) => typeof d === 'number');

// The pegs at a step, { id: its disks from the bottom up }, or null: not to be seen there.
function readPegs(s, ids, st) {
  const nodes = (st.mem && st.mem.nodes) || {};
  const all = s.kind === 'dict' ? { ...(st.locals || {})[s.of] } : Object.fromEntries(ids.map((id) => [id, (nodes[id] || {}).items]));
  if (!ids.every((id) => id in all) || !Object.values(all).every(isPeg)) return null;
  return Object.fromEntries(Object.entries(all).map(([id, disks]) => [id, s.flip ? [...disks].reverse() : disks]));
}

// The pegs an example starts with when the code has none.
const towerOf = (root) => ({ [root.from]: Array.from({ length: Math.max(0, root.n) }, (_, k) => root.n - k), [root.via]: [], [root.to]: [] });

// null: nothing here to draw.
export function analyse(steps, s) {
  const C = findCalls(steps, s.fn, (c, st, f) => {
    const roots = (st.mem && st.mem.roots) || {};
    const idOf = (p) => (s.kind !== 'lists' ? String(valueIn(st, f, p)) : roots[p] && 'ref' in roots[p] ? String(roots[p].ref) : null);
    Object.assign(c, { n: valueIn(st, f, s.n), from: idOf(s.from), via: idOf(s.via), to: idOf(s.to), moves: [] });
    return Number.isInteger(c.n) && [c.from, c.via, c.to].every((x) => x !== null);
  });
  if (!C) return null;

  const seen = (r) => readPegs(s, [r.calls[0].from, r.calls[0].via, r.calls[0].to], steps[r.first]);
  const model = s.kind === 'model' || !C.runs.every(seen);
  for (const r of C.runs) {
    const root = r.calls[0];
    r.start = model ? towerOf(root) : seen(r);
    r.disks = Object.values(r.start).flat().sort((a, b) => a - b);
    if (r.disks.length > MAX_DISKS || new Set(r.disks).size < r.disks.length) return null;
    r.ids = !model && s.kind === 'dict' ? Object.keys(r.start) : [...new Set([root.from, root.via, root.to])];
    if (model && r.ids.every((id) => id.length === 1)) r.ids.sort();
    if (same([...r.ids].sort(), [...C.runs[0].ids].sort())) r.ids = C.runs[0].ids;   // pegs stay where they are
    // A list goes by its name where the first call is made, unless that is the name of
    // a role too: after a call "the target" would be two things.
    const names = Object.entries(((steps[r.first - 1] || {}).mem || {}).roots || {});
    const named = (id) => (names.find(([, x]) => x && String(x.ref) === id) || [])[0];
    const param = { [root.from]: s.from, [root.via]: s.via, [root.to]: s.to };
    const lists = s.kind === 'lists' ? r.ids.map((id) => named(id) || param[id]) : r.ids;
    r.lists = lists.some((x) => x in { [s.from]: 1, [s.via]: 1, [s.to]: 1 }) ? lists : null;
    r.names = Object.fromEntries(r.ids.map((id, k) => [id, r.lists ? 'ABCDE'[k] : lists[k]]));
    Object.assign(r, { moves: [], cheat: null, fewest: 2 ** r.start[root.from].slice(root.n > 0 ? -root.n : Infinity).length - 1 });
  }

  // The pegs at every step, and the disk in the air: taken from a peg, on none yet.
  const at = [];
  let run = null, air = [];
  for (let i = 0; i < steps.length; i++) {
    const r = placeAt(C, i).run, was = r === run ? at[i - 1].pegs : null;
    if (!was) air = [];
    run = r;
    const pegs = model ? (was ? modelMove(s, C, i - 1, was) : r.start) : readPegs(s, r.ids, steps[i]) || was || r.start;
    if (was && C.at[i]) air = track(r, C.at[i], was, pegs, air, i);
    at.push({ pegs, air: air[0] || null });
  }

  for (const r of C.runs) {
    for (const c of r.calls) {
      const { pegs } = at[c.first];
      c.tower = c.n > 0 ? (pegs[c.from] || []).slice(-c.n) : [];   // what it has to move
      c.base = (pegs[c.to] || []).length;
      c.disk = c.moves.length ? c.moves[0].disk : c.n > 0 && c.tower.length === c.n ? c.tower[0] : null;   // the one it moves itself
    }
    const root = r.calls[0], goal = { ...r.start };
    goal[root.from] = goal[root.from].slice(0, goal[root.from].length - root.tower.length);
    goal[root.to] = [...goal[root.to], ...root.tower];
    r.wrong = root.retAt < Infinity && !same(r.ids.map((id) => goal[id]), r.ids.map((id) => at[root.retAt].pegs[id]));
  }
  return { ...C, s, pegs: at, rows: Math.max(...C.runs.map((r) => Math.max(...r.calls.map((c) => c.depth)))) + 1 };
}

// Without pegs: the line of step i, once it has run, moved the top disk.
function modelMove(s, C, i, was) {
  const c = C.at[i], st = C.steps[i];
  if (!c || c.retAt === i || topId(st) !== c.id || !s.moveLines.has(st.line) || !(was[c.from] || []).length || !was[c.to]) return was;
  const now = { ...was, [c.from]: was[c.from].slice(0, -1) };
  now[c.to] = [...now[c.to], was[c.from][was[c.from].length - 1]];
  return now;
}

// Which disks left a peg or came to one at step i. → the disks in the air.
function track(r, c, was, now, air, i) {
  const last = (a) => a[a.length - 1];
  const where = (pegs) => new Map(r.ids.flatMap((id) => pegs[id].map((disk) => [disk, id])));
  const a = where(was), b = where(now);
  const gone = [...a].filter(([disk, id]) => b.get(disk) !== id).map(([disk, id]) => ({ disk, from: id, lift: i, call: c, top: last(was[id]) === disk }));
  const came = [...b].filter(([disk, id]) => a.get(disk) !== id).map(([disk, id]) => ({ disk, to: id, top: last(now[id]) === disk }));
  const up = [...air, ...gone], inner = [...gone, ...came].find((x) => !x.top);
  if (!r.cheat && (up.length > 1 || came.length > 1)) r.cheat = { step: i, text: `${Math.max(up.length, came.length)} disks move at once` };
  if (!r.cheat && inner) r.cheat = { step: i, text: `disk ${inner.disk} is not at the top` };
  for (const { disk, to } of came) {
    const taken = up.find((x) => x.disk === disk);
    if (!taken) continue;
    const on = now[to][now[to].indexOf(disk) - 1];
    const m = { k: r.moves.length + 1, disk, from: taken.from, to, lift: taken.lift, step: i, on, bad: on < disk };
    r.moves.push(m);
    taken.call.moves.push(m);
  }
  return up.filter((x) => !came.some((y) => y.disk === x.disk));
}

/* ---------- one step ---------- */

const name = (r, id) => escapeHtml(id in r.names ? r.names[id] : id);
const trip = (r, from, to) => `${name(r, from)}→${name(r, to)}`;
const chainOf = (c) => (c ? [...chainOf(c.parent), c] : []);
// The call whose work is shown: one without disks has none, so its caller's stays.
const jobOf = (c) => (!c || c.n > 0 || !c.parent ? c : jobOf(c.parent));
// A disk that lies on a smaller one, [it, the smaller one].
const misfits = (pegs) => Object.values(pegs).flatMap((a) => a.flatMap((d, k) => (k && a[k - 1] < d ? [[d, a[k - 1]]] : [])));
const stuckBy = (r, i) => madeBy(r, i).find((c) => c.parent && (c.n >= c.parent.n || c.parent.n < 1));

// What a call does, in order: [{ at, end, text }]. What it did, then what it would
// still have to do where it broke off.
function planOf(c) {
  if (c.n < 1) return [];
  const r = c.run, part = (disks, from, to, at = Infinity, end = Infinity) => ({ at, end, text: `${disks} ${trip(r, from, to)}` });
  const done = [
    ...c.children.filter((k) => k.n > 0).map((k) => part(plural(k.n, 'disk'), k.from, k.to, k.first, k.retAt)),
    ...c.moves.map((m) => part(`disk ${m.disk}`, m.from, m.to, m.lift, m.step)),
  ].sort((a, b) => a.at - b.at);
  if (c.retAt < Infinity) return done;
  const others = plural(c.n - 1, 'disk'), own = part(c.disk === null ? 'a disk' : `disk ${c.disk}`, c.from, c.to);
  return [...done, ...(c.n > 1 ? [part(others, c.from, c.via), own, part(others, c.via, c.to)] : [own]).slice(done.length)];
}

function rowsOf(F, place, i) {
  const { run, call, phase } = place;
  const open = phase === 'before' ? [] : phase === 'after' ? [run.calls[0]] : chainOf(call);
  return open.map((c) => {
    const plan = planOf(c), next = plan.find((p) => p.end > i);
    const parts = plan.map((p) => {
      const state = p.end <= i ? 'done' : p !== next ? 'todo' : c.end <= i ? 'bad' : 'now';
      return ` <span class="hn-part hn-part-${state}">${{ done: '✓', now: '▶', todo: '·', bad: '✗' }[state]} ${p.text}</span>`;
    });
    return {
      text: `${escapeHtml(F.fn)}(${c.n}) ${c.n > 0 ? trip(run, c.from, c.to) : 'no disks'}${parts.join('')}`,
      ret: c.retAt <= i && typeof c.ret === 'number' ? h(c.ret, 12) : null,
      state: c === call ? 'active' : c.end <= i ? 'done' : 'open', step: c.first, depth: c.depth,
    };
  });
}

function rulesOf(F, r, i, begun) {
  const cheat = r.cheat && r.cheat.step <= i, [misfit] = misfits(F.pegs[i].pegs), stuck = begun && stuckBy(r, i);
  const moved = begun && (F.pegs[i].air || r.moves.some((m) => m.lift <= i));
  return [
    { n: 1, ok: cheat ? false : moved ? true : null, text: cheat ? r.cheat.text : 'one disk at a time, from the top' },
    { n: 2, ok: !misfit, text: misfit ? `disk ${misfit[0]} is on disk ${misfit[1]}` : 'no disk is on a smaller one' },
    { n: 3, ok: stuck ? false : begun && madeBy(r, i).length > 1 ? true : null, text: stuck ? `${F.fn}(${stuck.parent.n}) calls ${F.fn}(${stuck.n})` : 'each call has fewer disks' },
  ];
}

// A cell per move, the job's own among them marked; null: too many.
function cellsOf(r, job, i) {
  const slots = r.calls[0].end < Infinity ? r.moves.length : Math.max(r.moves.length, r.fewest);
  if (!slots || slots > MAX_CELLS) return null;
  const first = job ? r.moves.filter((m) => m.step <= job.first).length : 0;
  const count = !job || job.n < 1 ? 0 : job.end < Infinity ? r.moves.filter((m) => m.step > job.first && m.step <= job.end).length : 2 ** job.tower.length - 1;
  return Array.from({ length: slots }, (_, k) => {
    const m = r.moves[k] && r.moves[k].step <= i ? r.moves[k] : null;
    return { disk: m && m.disk, step: m && m.step, title: m && `move ${m.k}: disk ${m.disk} from ${name(r, m.from)} to ${name(r, m.to)}`, mine: k >= first && k < first + count, now: !!m && m.step === i };
  });
}

/* ---------- captions (HTML) ---------- */

const bold = (t) => `<b>${t}</b>`;
const disksText = (n) => bold(plural(n, 'disk'));
const fnText = (F, c) => `${escapeHtml(F.fn)}(${c.n})`;

function enterText(F, c) {
  const r = c.run, p = c.parent, way = `${disksText(c.n)} from ${bold(name(r, c.from))} to ${bold(name(r, c.to))}`;
  const short = c.tower.length < c.n ? ` But ${name(r, c.from)} has ${c.tower.length ? `only ${plural(c.tower.length, 'disk')}` : 'no disks'}!` : '';
  if (!p) return `${fnText(F, c)}: move ${way}.${short || (c.n > 1 ? ` ${name(r, c.via)} is the helper: disks can wait there.` : '')}`;
  const why = p.disk === null ? '' : p.moves.some((m) => m.step <= c.first) ? `, on top of disk ${p.disk}` : `, out of the way of disk ${p.disk}`;
  return `A ${bold('new call')}: move ${way}${why}.${short || (c.n > 1 ? ` ${name(r, c.via)} is now the helper.` : '')}`;
}

// Why the disk cannot move yet.
function whyText(c) {
  const r = c.run, kid = c.children.find((k) => k.n > 0), k = c.n - 1;
  if (c.disk === null) return `${name(r, c.from)} does not have ${disksText(c.n)}.`;
  if (!k) return `Nothing is on disk ${c.disk}, so ${bold('nothing has to move out of the way')}.`;
  return `Disk ${c.disk} ${bold('cannot move yet')}: ${k === 1 ? `disk ${c.tower[1]} is` : `${k} disks are`} on it. ${kid ? `First move ${k === 1 ? 'that' : 'those'} to ${bold(name(r, kid.to))}.` : ''}`;
}

const fits = (disk, top) => top === undefined || top > disk;
function freeText(c, pegs) {
  const r = c.run, a = pegs[c.from] || [], b = pegs[c.to] || [], disk = a[a.length - 1], top = b[b.length - 1];
  if (disk === undefined) return `Take a disk from ${bold(name(r, c.from))}: but ${bold('it has none')}!`;
  return `Disk ${disk} is ${c.n > 1 && c.tower[0] === disk ? `${bold('free')} now` : 'on top'}: move it from ${name(r, c.from)} to ${bold(name(r, c.to))}.${fits(disk, top) ? '' : ` But disk ${top} there is ${bold('smaller')}!`}`;
}
function airText(c, { disk }, pegs) {
  const b = pegs[c.to] || [], top = b[b.length - 1], to = bold(name(c.run, c.to));
  return `Disk ${disk} is ${bold('in the air')}. Put it on ${to}, ${top === undefined ? 'which is empty' : `onto disk ${top}, which is ${fits(disk, top) ? 'bigger' : bold('smaller')}`}.`;
}

function landText(F, c, m) {
  const r = c.run, root = r.calls[0], head = `Move ${bold(m.k)}: disk ${m.disk} from ${name(r, m.from)} to ${bold(name(r, m.to))}.`;
  if (m.bad) return `${head} Disk ${m.on} under it is smaller: ${bold('against the rules')}! The code does not check that.`;
  if (c.n > 1) return `${head} ${c.n === 2 ? 'The smaller disk' : `The ${c.n - 1} smaller disks`} can now go on top of it.`;
  const odd = root.tower.length % 2;
  if (m.k === 1 && root.tower.length > 1 && m.to === (odd ? root.to : root.via)) return `${head} With an ${bold(odd ? 'odd' : 'even')} number of disks, the first move is to the ${odd ? 'target' : 'helper'}.`;
  return `${head} That is all ${fnText(F, c)} has to do.`;
}

function restText(c, i) {
  const kid = c.children.find((k) => k.first > i), r = c.run;
  if (!kid || kid.n < 1) return `Nothing has to go ${bold('on top')} of disk ${c.disk}.`;
  return `Next: ${disksText(kid.n)} from ${name(r, kid.from)} to ${bold(name(r, kid.to))}, on top of disk ${c.disk}.`;
}

// The moves added up, if that is what the code returns.
function sumOf(c) {
  const kids = c.children.map((k) => k.ret);
  return kids.length === 2 && [...kids, c.ret].every(Number.isInteger) && kids[0] + 1 + kids[1] === c.ret ? `${kids[0]} + 1 + ${kids[1]} = ${bold(c.ret)}` : null;
}
function sumText(F, c) {
  const sum = sumOf(c), r = c.run;
  return `${fnText(F, c)} is done${sum ? `: ${sum} ${c.ret === 1 ? 'move' : 'moves'}` : ''}. ${c.n === 1 ? 'The disk is' : `All ${c.n} disks are`} on ${bold(name(r, c.to))}.`;
}

function retText(F, c) {
  const p = c.parent, says = typeof c.ret === 'number' ? `returns ${bold(h(c.ret, 12))}` : 'is done';
  if (c.n < 1) return `No disks: ${bold('nothing to move')}. ${p ? `Back to ${fnText(F, p)}.` : `${fnText(F, c)} ${says}.`}`;
  if (!p) return `${fnText(F, c)} ${says}${typeof c.ret === 'number' ? ': that is the answer' : ''}.`;
  const after = p.moves.some((m) => m.step <= c.first);
  return `${fnText(F, c)} ${says}. Back to ${fnText(F, p)}${p.disk === null ? '' : after ? `: its disk ${p.disk} has the smaller ${c.n === 1 ? 'one' : 'ones'} on top` : `: disk ${p.disk} is free now`}.`;
}

function doneText(F, r) {
  const root = r.calls[0], n = root.tower.length, k = r.moves.length;
  const way = `${disksText(root.n)} from ${name(r, root.from)} to ${name(r, root.to)}`, moves = bold(plural(k, 'move'));
  if (root.retAt === Infinity) {
    const c = r.calls.filter((x) => x.exc).pop() || root, { pegs } = F.pegs[Math.min(c.end, F.steps.length - 1)];
    return `${fnText(F, root)} stopped with ${bold(escapeHtml(root.exc || 'an error'))}${!c.moves.length && pegs[c.from] && !pegs[c.from].length ? `: there is no disk on ${bold(name(r, c.from))} to take` : ''}.`;
  }
  const bad = r.moves.find((m) => m.bad);
  if (r.cheat || bad) return `Done in ${moves}, but ${bold('against the rules')}: ${r.cheat ? r.cheat.text : `it put disk ${bad.disk} on disk ${bad.on}`}.`;
  if (r.wrong) return `The ${root.n === 1 ? 'disk' : `${root.n} disks`} should be on ${bold(name(r, root.to))} now, but that is ${bold('not so')}.`;
  if (n < root.n) return `${name(r, root.from)} had only ${disksText(n)}, not ${root.n}.`;
  if (!k) return `No disks, so ${bold('no moves')}.`;
  if (k > r.fewest) return `${way} in ${moves}. The fewest possible is ${bold(r.fewest)}.`;
  const half = (r.fewest - 1) / 2;
  return `${way} in ${moves}${n > 1 ? `, the fewest possible: ${half} + 1 + ${half}` : ''}. One more disk takes ${k} + 1 + ${k} = ${bold(2 * k + 1)}.`;
}

function caption(F, place, i) {
  const { run: r, call: c, phase } = place, { pegs, air } = F.pegs[i];
  if (phase === 'after') return doneText(F, r);
  if (phase === 'before') {
    const root = r.calls[0];
    const prev = r.k && F.runs[r.k - 1].end === i - 1 ? `${doneText(F, F.runs[r.k - 1])} ` : '';
    return `${prev}${r.k ? 'Next' : 'First'}: move ${disksText(root.n)} from ${bold(name(r, root.from))} to ${bold(name(r, root.to))}.${r.k ? '' : ' One disk at a time, and never onto a smaller one.'}${r.lists && !r.k ? ` ${r.ids.map((id, k) => `${r.names[id]} is ${escapeHtml(r.lists[k])}`).join(', ')}.` : ''}`;
  }
  const landed = c.moves.find((m) => m.step === i);
  if (landed) return landText(F, c, landed);
  if (phase === 'ret') return retText(F, c);
  if (c.n < 1 && (c.children.length || c.end === Infinity)) return `${fnText(F, c)}: there is nothing to move, but the calls ${bold('do not stop')}.`;
  if (c.n < 1) return `${fnText(F, c)}: no disks, so ${bold('nothing to move')}. This is the base case.`;
  if (air && air.call === c) return airText(c, air, pegs);
  if (i === c.first) return enterText(F, c);
  const kids = c.children.filter((k) => k.first <= i).length, kid = c.children[0], m = c.moves[0];
  if (m && m.step < i) return c.children.some((k) => k.first > i) ? restText(c, i) : sumText(F, c);
  if (!kids && kid && !(m && m.lift < kid.first)) return whyText(c);
  return kids > 1 ? sumText(F, c) : freeText(c, pegs);
}

// All the pane draws for step i.
export function frameAt(F, i) {
  const place = placeAt(F, i), { run: r, call: c, phase } = place, { pegs, air } = F.pegs[i], root = r.calls[0];
  const job = jobOf(c), busy = job && job.tower.length > 0, begun = phase !== 'before';
  const rules = rulesOf(F, r, i, begun), stuck = rules[2].ok === false && stuckBy(r, i);
  return {
    rules, caption: caption(F, place, i),
    banner: bannerAt(F, i, !stuck ? null : stuck.n < stuck.parent.n ? 'the code goes on after 0 disks' : 'the number of disks no longer gets smaller'),
    rows: rowsOf(F, place, i),
    strip: { label: 'examples', cells: runCells(F, r, i, (x) => runCell(F, x)) },
    n: root.n, trip: `${name(r, root.from)} → ${name(r, root.to)}`,
    made: r.moves.filter((m) => m.step <= i).length, fewest: r.fewest,
    disks: r.disks,
    pegs: r.ids.map((id) => ({ name: r.names[id], disks: pegs[id] })),
    air: air && { disk: air.disk, peg: r.ids.indexOf(air.from) },
    roles: job ? ['from', 'via', 'to'].map((role) => ({ role, name: F.s[role], peg: r.ids.indexOf(job[role]) })).filter((x) => x.peg >= 0) : [],
    goal: busy ? job.tower.map((disk, k) => ({ disk, peg: r.ids.indexOf(job.to), k: job.base + k })).filter((g) => g.peg >= 0 && pegs[job.to][g.k] !== g.disk) : [],
    dim: busy ? r.disks.filter((d) => !job.tower.includes(d)) : [],
    bad: misfits(pegs).map(([d]) => d),
    cells: begun ? cellsOf(r, job, i) : null,
  };
}

function runCell(F, r) {
  const root = r.calls[0], error = root.retAt === Infinity, bad = error || r.wrong || r.cheat || r.moves.some((m) => m.bad);
  const way = `${root.n} ${r.names[root.from]}→${r.names[root.to]}`, sub = error ? 'error' : plural(r.moves.length, 'move');
  return { text: way, sub, state: bad ? 'bad' : 'taken', title: `${F.fn}(${root.n}): ${plural(root.n, 'disk')} from ${r.names[root.from]} to ${r.names[root.to]}` };
}
