/* ═══════════════ Permutations facts (pure — no DOM, no state) ═══════════════
   2026-12-08 permutations design. scan() finds backtracking in the code, a function
   with a loop that makes a choice, calls itself and undoes the choice:
     swap   nums[start], nums[i] = nums[i], nums[start]: the places before start are
            filled, the values after it are left
     path   path.append(x) … path.pop(): the values in path are used, the rest are left
   analyse() reads the trace: every example (a call from outside) with its calls, the
   choices each call tries, the orders found, and the list at every step. frameAt() is
   all the pane draws for one step.

   A value's id is its index in the list the example starts with, so that equal values
   are told apart. A choice, `it`: { s, end, id, child, chosen, undone, used, skip }, its
   first and last step in the loop, the value, the call it made, when it was made and
   undone, whether that value is in the path already, and when it was skipped. */

import { ID, codeLines, defsOf, blockOf } from '../kits/sortFacts.js';
import { bare, plural, py, same, topId } from '../kits/traceKit.js';
import { paramsOf, valueIn, findCalls, placeAt, runCells, bannerAt, madeBy } from './callFacts.js';
import { escapeHtml } from '../../utils.js';

const MAX = 8;   // values

const SWAP = new RegExp(`^\\s*(${ID})\\[\\s*(${ID})\\s*\\]\\s*,\\s*\\1\\[\\s*(${ID})\\s*\\]\\s*=\\s*\\1\\[\\s*\\3\\s*\\]\\s*,\\s*\\1\\[\\s*\\2\\s*\\]\\s*$`);
const FOR = new RegExp(`^\\s*for\\s+(?:(${ID})\\s*,\\s*)?(${ID})\\s+in\\s+(.+?)\\s*:`);

export function scan(code) {
  const lines = codeLines(code), text = (ln) => lines[ln - 1];
  for (const d of defsOf(lines)) {
    const self = new RegExp(`\\b${d.fn}\\s*\\((.*)\\)`);
    const loop = d.body.filter((ln) => FOR.test(text(ln)) && blockOf(lines, ln).some((k) => self.test(text(k)))).pop();
    if (!loop || d.body.some((ln) => /\byield\b/.test(text(ln)))) continue;
    const body = blockOf(lines, loop), calls = body.filter((ln) => self.test(text(ln)));
    const s = swapIn(text, body, paramsOf(text(d.line))) || pathIn(text, loop, body, calls[0]);
    // A copy for each call: there is nothing to undo.
    if (!s || calls.some((ln) => new RegExp(`\\b${s.list}\\s*(\\[|\\.|\\+)|\\(\\s*${s.list}\\s*\\)`).test(self.exec(text(ln))[1]))) continue;

    // Where a finished order goes: not in the loop, that is where the choices are.
    const ends = d.body.filter((ln) => ln < loop || ln > body[body.length - 1]).map((ln) => ({ ln, t: text(ln) })).filter((x) => new RegExp(`\\(.*\\b${s.list}\\b`).test(x.t));
    const kept = ends.map((x) => ({ ...x, m: /([\w.]+)\.(?:append|add)\s*\(/.exec(x.t) })).filter((x) => x.m && x.m[1] !== s.list);
    const out = kept.length ? kept : ends.filter((x) => /\bprint\s*\(/.test(x.t));
    return { fn: d.fn, ...s, loop, body: new Set(body), calls: new Set(calls), out: new Set(out.map((x) => x.ln)), result: kept.length ? kept[0].m[1] : null };
  }
  return null;
}

function swapIn(text, body, params) {
  const swaps = body.map((ln) => ({ ln, m: SWAP.exec(text(ln)) })).filter((x) => x.m);
  if (!swaps.length) return null;
  const [, list, a, b] = swaps[0].m, start = [a, b].find((x) => params.includes(x));
  if (!start || a === b) return null;
  return { kind: 'swap', list, values: list, start, i: start === a ? b : a, moves: new Set(swaps.filter((x) => x.m[1] === list).map((x) => x.ln)) };
}

function pathIn(text, loop, body, call) {
  const [, index, name, over] = FOR.exec(text(loop));
  for (const ln of body) {
    const m = ln < call && new RegExp(`^\\s*(${ID})\\.append\\(\\s*(.+?)\\s*\\)\\s*$`).exec(text(ln));
    if (!m) continue;
    const item = new RegExp(`^(${ID})\\[\\s*${name}\\s*\\]$`).exec(m[2]), each = /^(?:enumerate\(\s*)?([A-Za-z_]\w*)\s*\)?$/.exec(over);
    // range(start, …) never goes back to the earlier values: that makes subsets.
    const values = item && /^range\(\s*(0\s*,\s*)?[^,]+\)$/.test(over) ? item[1] : m[2] === name && each ? each[1] : null;
    if (values && values !== m[1]) return { kind: 'path', list: m[1], values, start: null, i: name, index: item ? name : index || null, moves: new Set([ln]) };
  }
  return null;
}

/* ---------- the trace ---------- */

// The values of a list, a tuple or a text, or null.
const valsOf = (x) => (Array.isArray(x) ? (x[0] === '(tuple)' ? x.slice(1) : x) : typeof x === 'string' ? [...x] : null);
const local = (st, name) => (st.locals || {})[name];

// How many different rows of k values can be made of these.
function ways(values, k) {
  if (!k) return 1;
  return values.reduce((n, x, j) => (values.findIndex((y) => same(x, y)) < j ? n : n + ways(values.filter((_, q) => q !== j), k - 1)), 0);
}

// null: nothing here to draw.
export function analyse(steps, s) {
  const C = findCalls(steps, s.fn, (c, st, f) => {
    Object.assign(c, { p: s.start ? valueIn(st, f, s.start) : 0, its: [], orders: [], it: null, own: -1 });
    return Number.isInteger(c.p);
  });
  if (!C) return null;
  for (const r of C.runs) {
    const st = steps[r.first], values = valsOf(local(st, s.values));
    if (!values || values.length > MAX || (s.kind === 'path' && !valsOf(local(st, s.list)))) return null;
    const kept = valsOf(s.result && local(st, s.result));
    Object.assign(r, { values: [...values], n: values.length, text: typeof local(st, s.values) === 'string', orders: [], base: kept ? kept.length : 0, stuck: null, mess: null, undone: Infinity });
  }

  const F = { ...C, s, rows: 0, list: [] };
  let run = null, now = null;
  for (let i = 0; i < steps.length; i++) {
    const r = placeAt(C, i).run, c = C.at[i];
    if (r !== run) { run = r; now = { ids: Array.from({ length: r.n }, (_, k) => k), used: 0, read: -1 }; }
    now = { ...now, moved: null, it: null };
    if (c) {
      const next = follow(F, r, c, i, now);
      if (!next) return null;
      now = next;
      choices(F, r, c, i, now);
    }
    F.list.push(now);
  }
  for (const r of C.runs) {
    const first = r.orders[0], got = first && contentAt(F, r, first, first.step);
    r.different = ways(r.values.slice(0, r.n), r.n);
    r.total = got && got.length < r.n ? ways(r.values.slice(0, r.n), got.length) : r.different;
    r.depth = Math.max(...r.calls.map((c) => c.depth + (c.orders.length ? 1 : 0)));
    for (const c of r.calls) for (const it of c.its) if (it.end < Infinity && !it.child && !it.used && it.chosen === Infinity) it.skip = Math.min(it.s + 1, it.end);
  }
  return F;
}

// The list at step i, from the step before it: the ids in the order they are in (the
// first `used` of them are the path), and what was chosen or undone to get there.
function follow(F, r, c, i, was) {
  const { s, steps } = F, st = steps[i], vals = valsOf(local(st, s.list)), before = steps[i - 1];
  const read = s.result && Array.isArray(local(st, s.result)) ? i : was.read;
  if (!vals) return { ...was, read };
  const mine = c.own === i - 1 && c.it;   // the line before this was c's own, in its loop
  if (s.kind === 'swap') {
    const fits = (ids) => ids.length === vals.length && ids.every((id, k) => same(r.values[id], vals[k]));
    const [a, b] = mine && s.moves.has(before.line) ? [local(before, s.start), local(before, s.i)] : [];
    let hint = was.ids;
    if (a in was.ids && b in was.ids) { hint = [...was.ids]; [hint[a], hint[b]] = [hint[b], hint[a]]; }
    if (fits(hint)) return { ...was, ids: hint, read, moved: hint === was.ids ? null : { ids: [...new Set([was.ids[b], was.ids[a]])] } };
    if (fits(was.ids)) return { ...was, read };
    const left = [...was.ids];
    return { ...was, read, ids: vals.map((x) => { const k = left.findIndex((id) => same(r.values[id], x)); return k < 0 ? r.values.push(x) - 1 : left.splice(k, 1)[0]; }) };
  }
  let k = 0;
  while (k < was.used && k < vals.length && same(r.values[was.ids[k]], vals[k])) k++;
  const path = was.ids.slice(0, k);
  for (; k < vals.length; k++) {
    const free = (id) => id >= 0 && !path.includes(id) && same(r.values[id], vals[k]);
    if (!r.values.some((x) => same(x, vals[k]))) return null;   // not from the list: something else
    let id = mine && free(c.it.id) ? c.it.id : r.values.findIndex((_, q) => free(q));
    if (id < 0) id = r.values.push(vals[k]) - 1;
    if (id >= r.n && !r.stuck) r.stuck = { step: i, text: `${bare(vals[k])} is used twice`, endless: false };
    path.push(id);
  }
  const moved = path.length === was.used ? null : { ids: path.length > was.used ? path.slice(was.used) : was.ids.slice(path.length, was.used) };
  return { ...was, read, used: path.length, ids: [...path, ...Array.from({ length: r.n }, (_, id) => id).filter((id) => !path.includes(id))], moved: mine ? moved : null };
}

// What call c does at step i: a choice begins, is made, calls, is undone or ends. And
// whether the rules hold.
function choices(F, r, c, i, now) {
  const { s, steps } = F, st = steps[i], own = topId(st) === c.id && c.retAt !== i;
  const shown = () => (s.kind === 'path' ? now.ids.slice(0, now.used) : now.ids).map((id) => r.values[id]);
  if (i === c.first) {
    if (s.kind === 'path') c.p = now.used;
    c.before = shown();
    const p = c.parent;
    if (p) {
      c.pick = now.ids[s.kind === 'path' ? Math.max(0, now.used - 1) : p.p];
      if (p.it) p.it.child = c;
      if (c.p !== p.p + 1 && !r.stuck) r.stuck = { step: i, text: s.start ? `${s.fn}(${p.p}) calls ${s.fn}(${c.p})` : `${s.fn}() calls itself with no new value`, endless: c.p <= p.p };
    }
  }
  const prev = F.list[i - 1] && steps[i - 1], done = prev && s.out.has(prev.line) && topId(prev) === c.id && c.own === i - 1 && !c.children.length;
  if (done) {
    const o = { k: r.orders.length, call: c, step: i, vals: shown() };
    r.orders.push(o);
    c.orders.push(o);
  }
  if (now.moved && c.it) {
    now.moved.undo = !!c.it.child;
    c.it[now.moved.undo ? 'undone' : 'chosen'] = i;
  }
  now.it = c.it;
  if (!own) return;
  if (st.line === s.loop && c.it) {
    c.it.end = i;
    if (c.it.child && !same(shown(), c.before)) r.mess = r.mess || { step: i, was: c.before, is: shown() };
    else if (c.it.child) r.undone = Math.min(r.undone, i);
    c.it = null;
  } else if (c.own >= 0 && steps[c.own].line === s.loop && s.body.has(st.line)) {
    const tried = c.its.map((x) => x.id), k = local(st, s.kind === 'swap' ? s.i : s.index), left = now.ids.slice(now.used);
    const byValue = [...left.filter((id) => !tried.includes(id)), ...now.ids].find((id) => same(r.values[id], local(st, s.i)));
    const id = s.kind === 'swap' ? now.ids[k] : s.index ? k : byValue;
    c.it = { s: i, end: Infinity, id, pos: k, child: null, chosen: Infinity, undone: Infinity, used: s.kind === 'path' && !left.includes(id), skip: Infinity };
    c.its.push(c.it);
    now.it = c.it;
  }
  c.own = i;
}

// What the result really holds for an order at step i; what it was when it was found, if
// the trace does not show the result.
function contentAt(F, r, o, i) {
  const { read } = F.list[i], list = read >= r.first && local(F.steps[read], F.s.result);
  return (list && valsOf(list[r.base + o.k])) || o.vals;
}
// Is it the list itself, so that it changes with it?
function aliasAt(F, r, o, i) {
  const { read } = F.list[i], { roots = {}, nodes = {} } = (read >= r.first && F.steps[read].mem) || {}, list = roots[F.s.result] && nodes[roots[F.s.result].ref];
  const item = list && list.items && list.items[r.base + o.k];
  return !!item && !!roots[F.s.list] && item.ref !== undefined && item.ref === roots[F.s.list].ref;
}

/* ---------- one step ---------- */

const word = (x) => bare(x, 6);
const seq = (vals) => (vals.every((x) => word(x).length === 1) ? vals.map(word).join(' ') : vals.map(word).join(', ')) || 'nothing';
const short = (vals) => (vals.length ? vals.map(word).join(vals.every((x) => word(x).length === 1) ? '' : ' ') : '[ ]');
const orList = (a) => (a.length < 2 ? a.join('') : `${a.slice(0, -1).join(', ')} or ${a[a.length - 1]}`);
const chainOf = (c) => (c ? [...chainOf(c.parent), c] : []);
const found = (r, i) => r.orders.filter((o) => o.step <= i);

// Where the choice of call c is at step i: is its place filled?
function isChosen(F, c, i) {
  const { it } = F.list[i];
  if (!it || it.undone <= i || it.end <= i) return false;
  return it.chosen <= i || (it.child && it.child.first <= i) || (F.s.calls.has(F.steps[i].line) && !it.used);
}
// The ids a call could put in its place, and which of those are still to be tried.
const optionsOf = (F, c) => F.list[c.first].ids.slice(c.p);
const leftOf = (F, c, i) => {
  const tried = c.its.filter((it) => it.s <= i).map((it) => it.id);
  return optionsOf(F, c).filter((id) => !tried.includes(id));
};

// An order that is there more than once: [it, how often].
function doubleAt(F, r, i) {
  const all = found(r, i).map((o) => contentAt(F, r, o, i)), twice = all.find((a, k) => all.findIndex((b) => same(a, b)) < k);
  return twice ? [twice, all.filter((a) => same(a, twice)).length] : null;
}

function rulesOf(F, r, i, begun) {
  const { s } = F, stuck = begun && r.stuck && r.stuck.step <= i, mess = begun && r.mess && r.mess.step <= i;
  const got = begun ? found(r, i) : [], alias = got.some((o) => aliasAt(F, r, o, i)), twice = got.length ? doubleAt(F, r, i) : null;
  return [
    { n: 1, ok: stuck ? false : begun && madeBy(r, i).length > 1 ? true : null, text: stuck ? r.stuck.text : 'each call fills one more place' },
    { n: 2, ok: mess ? false : begun && r.undone <= i ? true : null, text: mess ? 'a choice was not undone' : 'each choice is undone' },
    { n: 3, ok: alias || twice ? false : got.length ? true : null, text: alias ? `${s.result} holds ${s.list} itself, not a copy` : twice ? `${seq(twice[0])} is there ${twice[1]} times` : 'no order is there twice' },
  ];
}

// The tree of choices: a node per call, choice skipped and order, also those to come.
function treeOf(F, r, i) {
  const open = chainOf(F.at[i]), count = new Map();
  for (const o of found(r, i)) for (const c of chainOf(o.call)) count.set(c, (count.get(c) || 0) + 1);
  const times = new Map();
  for (const o of found(r, i)) { const key = JSON.stringify(contentAt(F, r, o, i)); times.set(key, (times.get(key) || 0) + 1); }
  const nodes = [];
  for (const c of r.calls) {
    if (c.depth > r.n + 1) continue;
    const at = c.parent ? `place ${c.parent.p} takes ${word(r.values[c.pick])}` : 'the first call';
    nodes.push({
      key: `c${c.id}`, parent: c.parent ? `c${c.parent.id}` : null, kind: c.parent ? 'call' : 'root', depth: c.depth, step: c.first, title: at, ...(c.parent ? cellOf(r, c.pick) : { text: '' }),
      state: c.first > i ? 'todo' : c.exc && c.end <= i ? 'bad' : c === open[open.length - 1] ? 'active' : open.includes(c) ? 'open' : 'done', orders: count.get(c) || 0,
    });
    c.its.forEach((it, k) => {
      if (it.skip < Infinity) nodes.push({ key: `s${c.id}-${k}`, parent: `c${c.id}`, kind: 'skip', depth: c.depth + 1, step: it.skip, title: `place ${c.p} skips ${word(r.values[it.id])}`, ...cellOf(r, it.id), state: it.skip <= i ? 'skip' : 'todo' });
    });
    for (const o of c.orders) {
      const now = o.step <= i, what = contentAt(F, r, o, i);
      nodes.push({ key: `o${o.k}`, parent: `c${c.id}`, kind: 'order', depth: c.depth + 1, step: o.step, title: `order ${o.k + 1}`, text: now ? short(what) : '·', room: short(o.vals).length, state: !now ? 'todo' : times.get(JSON.stringify(what)) > 1 ? 'bad' : o.step === i ? 'new' : 'done' });
    }
  }
  return nodes.sort((a, b) => a.step - b.step);
}

// How a value looks: its text, a colour per different value, and a letter to tell equal
// ones apart.
function cellOf(r, id) {
  const x = r.values[id], own = r.values.slice(0, r.n), equal = own.flatMap((y, k) => (same(x, y) ? [k] : []));
  return { text: word(x), hue: own.filter((y, k) => own.findIndex((z) => same(y, z)) === k).findIndex((y) => same(x, y)), mark: equal.length > 1 && equal.includes(id) ? 'abcdefgh'[equal.indexOf(id)] : '' };
}

/* ---------- captions (HTML) ---------- */

const bold = (t) => `<b>${t}</b>`;
const val = (r, id) => bold(escapeHtml(word(r.values[id])));
const order = (vals) => escapeHtml(seq(vals));
const times = (r) => Array.from({ length: r.n }, (_, k) => r.n - k).join(' × ');
const factorial = (n) => (n < 2 ? 1 : n * factorial(n - 1));

function beforeText(F, r) {
  const all = factorial(r.n), what = `every order of ${bold(order(r.values.slice(0, r.n)))}`;
  if (!r.n) return `${r.k ? 'Next' : 'First'}: the orders of ${bold('an empty list')}.`;
  if (r.n === 1) return `${r.k ? 'Next' : 'First'}: ${what}. One value, so ${bold('one order')}.`;
  return `${r.k ? 'Next' : 'First'}: ${what}. ${r.different === all ? `Place 0 has ${r.n} choices, the next place one less: ${times(r)} = ${bold(all)}.` : `Some values are equal, so only ${bold(r.different)} of the ${all} orders are different.`}`;
}

function enterText(F, c) {
  const r = c.run, ids = optionsOf(F, c), head = c.parent ? `A ${bold('new call')}, for place ${c.p}` : `Start with place ${c.p}`;
  if (c.p >= r.n) return `${c.parent ? `A ${bold('new call')}, but every` : 'Every'} place is filled${r.n ? '' : ': there are none'}. This is the base case.`;
  const vals = [...new Set(ids.map((id) => escapeHtml(word(r.values[id]))))].map(bold);
  return vals.length === 1 ? `${head}: ${r.n === 1 ? 'it can only take' : 'what is left is'} ${vals[0]}.` : `${head}: it can take ${orList(vals)}.${c.parent ? '' : ' Each gets its turn.'}`;
}

function tryText(F, c, it) {
  const r = c.run, tried = equalTried(c, it);
  if (it.used) return `${val(r, it.id)} is ${bold('in use')} already: on to the next value.`;
  const again = r.values.slice(0, r.n).filter((x) => same(x, r.values[it.id])).length > 1;
  return `Next for place ${c.p}: ${val(r, it.id)}.${tried ? ` But an equal value ${bold('was already tried')} here.` : again ? ' No equal value was tried here yet.' : ''}`;
}
const equalTried = (c, it) => c.its.some((x) => x.s < it.s && !x.used && same(c.run.values[x.id], c.run.values[it.id]));

function chooseText(F, c, it, i) {
  const r = c.run, there = F.list[i].ids[c.p];
  if (F.s.kind === 'path') return `${bold('Choose')} ${val(r, it.id)} for place ${c.p}: add it to ${escapeHtml(F.s.list)}.${it.used ? ` But it is ${bold('in use')} already!` : ''}`;
  return it.id === there ? `${val(r, it.id)} is at place ${c.p} already: ${bold('choose')} it, and the swap changes nothing.` : `${bold('Choose')} ${val(r, it.id)} for place ${c.p}: swap it with ${val(r, there)}.`;
}

function chosenText(F, c, i) {
  const r = c.run, held = F.list[i].ids[c.p];
  const rest = r.n - c.p - 1;
  return `Place ${c.p} holds ${val(r, held)}. ${rest > 0 ? `Now the same for ${rest === 1 ? `place ${c.p + 1}` : `places ${c.p + 1} ${rest === 2 ? 'and' : 'to'} ${r.n - 1}`}: ${bold('call')} ${escapeHtml(F.s.fn)} again.` : `No place is left: ${bold('call')} ${escapeHtml(F.s.fn)} once more.`}`;
}

// The call for the next place is done: what now?
function backText(F, c, it, i) {
  const r = c.run, start = F.list[i].ids.slice(0, c.p + 1).map((id) => r.values[id]);
  return `${c.p + 1 < r.n ? `All orders that start with ${bold(order(start))} are done` : `${bold(order(start))} is done`}. Now ${bold('undo')} the choice of ${val(r, it.id)}.`;
}

// What a call has left to do when a choice is over.
function restText(F, c, i) {
  const r = c.run, left = [...new Set(leftOf(F, c, i).map((id) => escapeHtml(word(r.values[id]))))].map(bold);
  return left.length ? `Place ${c.p} can still take ${orList(left)}.` : `Place ${c.p} has had every value.`;
}

function undoText(F, c, i) {
  const r = c.run, { moved, ids, used } = F.list[i], list = escapeHtml(F.s.list), now = order((F.s.kind === 'path' ? ids.slice(0, used) : ids).map((id) => r.values[id]));
  if (F.s.kind === 'path') return `${bold('Undo')}: ${moved.ids.map((id) => val(r, id)).join(' and ')} leaves ${list} again. ${restText(F, c, i)}`;
  if (moved.ids.length < 2) return `${bold('Undo')}: ${val(r, moved.ids[0])} never moved, so ${list} stays ${now}. ${restText(F, c, i)}`;
  return `${bold('Undo')}: ${val(r, moved.ids[0])} and ${val(r, moved.ids[1])} swap back, so ${list} is ${now} again. ${restText(F, c, i)}`;
}

function outText(F, r, i) {
  const { ids, used } = F.list[i], s = F.s, vals = (s.kind === 'path' ? ids.slice(0, used) : ids).map((id) => r.values[id]), k = found(r, i).length + 1;
  return `Every place is filled: ${bold(vals.length ? order(vals) : 'the empty order')} is order ${k}${k <= r.total ? ` of ${r.total}` : ''}. ${s.result ? `Put it in ${escapeHtml(s.result)}.` : 'Print it.'}`;
}

function foundText(F, r, o, i) {
  const s = F.s, name = escapeHtml(s.result || ''), list = escapeHtml(s.list), count = o.k + 1, what = contentAt(F, r, o, i);
  if (aliasAt(F, r, o, i)) return `${name} now holds ${bold(`${list} itself`)}, not a copy: when ${list} changes, this order changes too!`;
  if (found(r, i).some((x) => x !== o && same(contentAt(F, r, x, i), what))) return `${bold(order(what))} was there ${bold('already')}: now it is there twice.`;
  if (!s.result) return `That was order ${bold(count)} of ${r.total}.`;
  return `${name} has ${bold(count)} of ${r.total} ${r.total === 1 ? 'order' : 'orders'}.${o.k || !r.n ? '' : ` It is a ${bold('copy')}: it stays as it is when ${list} changes.`}`;
}

function skipText(F, c, it) {
  const r = c.run;
  return `${bold('Skip')} ${val(r, it.id)}: ${equalTried(c, it) ? `place ${c.p} had an equal value already, so the same orders would come again` : 'the code does not try it here'}.`;
}

function retText(F, c) {
  const p = c.parent, r = c.run;
  if (!c.children.length) return p ? `Back to place ${p.p}.` : `${escapeHtml(F.s.fn)} is done.`;
  return `Place ${c.p} has had every value. ${p ? `Back to place ${p.p}.` : `That was the ${bold('first')} place, so this is the end.`}`;
}

function doneText(F, r) {
  const root = r.calls[0], i = Math.min(root.end, F.steps.length - 1), got = r.orders.length, name = bold(order(r.values.slice(0, r.n)));
  if (root.retAt === Infinity) return `${escapeHtml(F.s.fn)} stopped with ${bold(escapeHtml(root.exc || 'an error'))}${r.text && root.exc === 'TypeError' ? ': the letters of a text cannot be swapped' : ''}.`;
  const all = r.orders.map((o) => JSON.stringify(contentAt(F, r, o, i))), different = new Set(all).size;
  if (!got && F.s.out.size) return `Done, but ${bold('no order')} was found.`;
  if (different < r.total && got) return `Done, but only ${bold(different)} of the ${plural(r.total, 'order')} of ${name} ${different === 1 ? 'is' : 'are'} there.`;
  if (different < got) return `Done, but only ${bold(different)} of the ${got} orders of ${name} are different.`;
  if (!got) return `Done with ${name}.`;
  if (got > r.total) return `Done, but with ${bold(got)} orders of ${name} instead of ${r.total}${r.stuck ? `: ${escapeHtml(r.stuck.text)}` : ''}.`;
  if (!r.n) return `An empty list has ${bold('one order')}: the empty one.`;
  if (r.n === 1) return `One value has ${bold('one order')}.`;
  return r.total < factorial(r.n) && r.total === r.different ? `All ${bold(r.total)} different orders of ${name}. With the equal ones it would be ${times(r)} = ${factorial(r.n)}.`
    : `All ${bold(r.total)} orders of ${name}${r.total === factorial(r.n) ? `: ${times(r)}. One more value makes ${r.n + 1} times as many, ${bold(r.total * (r.n + 1))}` : ''}.`;
}

function caption(F, place, i) {
  const { run: r, call: c, phase } = place, { s } = F;
  if (phase === 'after') return doneText(F, r);
  if (phase === 'before') return `${r.k && F.runs[r.k - 1].end === i - 1 ? `${doneText(F, F.runs[r.k - 1])} ` : ''}${beforeText(F, r)}`;
  const { it, moved } = F.list[i], { line } = F.steps[i], o = r.orders.find((x) => x.step === i);
  if (o) return foundText(F, r, o, i);
  if (phase === 'ret') return retText(F, c);
  if (r.mess && r.mess.step === i) return `The choice was ${bold('not undone')}: ${escapeHtml(s.list)} is ${bold(order(r.mess.is))}, but it was ${order(r.mess.was)}.`;
  if (i === c.first) return enterText(F, c);
  if (moved && it) return moved.undo ? undoText(F, c, i) : chosenText(F, c, i);
  if (s.out.has(line) && !c.children.length) return outText(F, r, i);
  if (!it || it.end <= i) return c.its.some((x) => x.s <= i) ? restText(F, c, i) : c.p >= r.n ? `Every place is filled. This is the base case.` : enterLoop(F, c);
  if (it.skip <= i) return skipText(F, c, it);
  if (it.child && it.child.end < i) return it.undone <= i ? restText(F, c, i) : backText(F, c, it, i);
  if (isChosen(F, c, i)) return chosenText(F, c, i);
  return s.moves.has(line) ? chooseText(F, c, it, i) : tryText(F, c, it);
}

function enterLoop(F, c) {
  const ids = optionsOf(F, c), r = c.run;
  return ids.length === 1 ? `Try what is left for place ${c.p}: ${val(r, ids[0])}.` : `Try what is left for place ${c.p}, one after the other: ${ids.map((id) => val(r, id)).join(', ')}.`;
}

// All the pane draws for step i.
export function frameAt(F, i) {
  const { s } = F, place = placeAt(F, i), { run: r, call: c, phase } = place, { ids, used, moved, it } = F.list[i], begun = phase !== 'before';
  const chosen = !!c && isChosen(F, c, i), live = c && it && it.end > i ? it : null;
  const filled = !c ? 0 : s.kind === 'path' ? used : Math.min(r.n, Math.max(0, c.p) + (chosen ? 1 : 0));
  const pos = live ? ids.indexOf(live.id) : -1, i0 = live && s.kind === 'swap' ? live.pos : pos;
  return {
    caption: caption(F, place, i), rules: rulesOf(F, r, i, begun), banner: bannerOf(F, place, i),
    strip: { label: 'examples', cells: runCells(F, r, i, (x) => runCell(F, x)) },
    name: s.list, held: `${s.kind === 'path' ? `[${ids.slice(0, used).map((id) => py(r.values[id], 8)).join(', ')}]` : `[${ids.map((id) => py(r.values[id], 8)).join(', ')}]`}`,
    cells: ids.map((id) => ({ id, ...cellOf(r, id), extra: id >= r.n })),
    filled, now: c && !chosen && !moved && c.p < r.n ? c.p : null, trying: live && !chosen && live.undone > i ? live.id : null,
    moved: moved && 'undo' in moved ? moved : null,
    markers: [...(c && s.start ? [{ name: s.start, value: c.p, pos: c.p, role: 'start' }] : []), ...(i0 >= 0 ? [{ name: s.i, value: py(local(F.steps[i], s.i), 8), pos: i0, role: 'i', said: s.kind === 'path' }] : [])],
    tree: treeOf(F, r, i), depth: Math.min(r.depth, r.n + 1), result: s.result || (s.out.size ? 'printed' : ''), fly: (r.orders.find((o) => o.step === i) || {}).k ?? null,
    n: r.n, found: begun ? found(r, i).length : 0, total: r.total,
  };
}

function bannerOf(F, { run: r, call: c }, i) {
  if (!c || i < F.steps.length - 1) return null;
  const said = bannerAt(F, i, r.stuck && r.stuck.endless ? 'the place to fill does not move on' : null);
  if (said || c.run.end < Infinity) return said;
  return `The run was cut off after ${plural(madeBy(r, i).length, 'call')}${r.total > 100 ? `: ${r.n} values make ${r.total} orders, too many to record` : ''}.`;
}

function runCell(F, r) {
  const root = r.calls[0], i = Math.min(root.end, F.steps.length - 1), error = root.retAt === Infinity, all = r.orders.map((o) => JSON.stringify(contentAt(F, r, o, i)));
  const bad = error || r.stuck || r.mess || new Set(all).size < all.length || (F.s.out.size > 0 && all.length < r.total);
  const what = py(r.text ? r.values.join('') : r.values.slice(0, r.n), 16);
  return { text: what, sub: error ? 'error' : plural(all.length, 'order'), state: bad ? 'bad' : 'taken', title: `the orders of ${what}` };
}
