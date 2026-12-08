/* ═══════════════ Binary search facts (pure — no DOM, no state) ═══════════════
   2026-12-08 binary search design. scan() finds a recursive binary search in the
   code: a function that calls itself, sets `mid` from two of its own parameters
   and reads `arr[mid]`. Names come from there, so any will do. analyse() reads the
   trace: every search (a call from outside) with its calls (low, high, mid, what
   each returned). frameAt() is all the pane draws for one step.

   A new call still shows its caller's `mid` until it sets its own, so a call's mid
   only counts once its own line has run. low and high come from the arguments. */

import { ID, codeLines, defsOf, isIdx, isSorted, inOrder, cmpVals, addTag } from '../kits/sortFacts.js';
import { h, py, plural } from '../kits/traceKit.js';
import { escapeHtml } from '../../utils.js';

const TARGET = /^(x|key|target|val|value|item|needle|goal|wanted|find)$/i;
const CUT = /^… \+\d+ more$/;   // the tracer keeps the first 100 values of a list

const paramsOf = (def) => (/\((.*)\)/.exec(def) || ['', ''])[1].split(',').map((p) => p.split(/[:=]/)[0].trim()).filter((p) => p && p !== 'self');

export function scan(code) {
  const lines = codeLines(code);
  for (const d of defsOf(lines)) {
    if (!d.calls) continue;
    const params = paramsOf(lines[d.line - 1]);
    for (const ln of d.body) {
      const m = new RegExp(`^\\s*(${ID})\\s*=\\s*(.*(?:/\\s*2|>>\\s*1).*?)\\s*$`).exec(lines[ln - 1]);
      const bounds = m ? [...new Set(m[2].match(new RegExp(ID, 'g')))].filter((x) => params.includes(x)) : [];
      if (bounds.length !== 2) continue;
      const body = d.body.map((k) => lines[k - 1]);
      const reads = new RegExp(`\\b(${ID})\\s*\\[\\s*${m[1]}\\s*\\]`);
      const A = (body.map((t) => reads.exec(t)).find(Boolean) || [])[1];
      const rest = params.filter((p) => !bounds.includes(p) && p !== A);
      // Not passed on: what arr[mid] is compared with.
      const eq = new RegExp(`\\b${A}\\s*\\[\\s*${m[1]}\\s*\\]\\s*==\\s*(${ID})|(${ID})\\s*==\\s*${A}\\s*\\[`);
      const X = rest.find((p) => TARGET.test(p)) || rest[0] || (body.map((t) => eq.exec(t)).filter(Boolean).map((e) => e[1] || e[2])[0]);
      if (!A || !X) continue;
      return {
        fn: d.fn, A, X, M: m[1], midLine: ln, midExpr: m[2],
        bounds: params.filter((p) => bounds.includes(p)),
        recLines: new Set(d.body.filter((k) => new RegExp(`\\b${d.fn}\\s*\\(`).test(lines[k - 1]))),
      };
    }
  }
  return null;
}

/* ---------- the trace ---------- */

const listOf = (x) => (Array.isArray(x) ? (x[0] === '(tuple)' ? x.slice(1) : x) : null);
const topOf = (st) => (st && st.stack && st.stack[st.stack.length - 1]) || null;
const sizeOf = (c) => Math.max(0, c.hi - c.lo + 1);

// null: nothing here to draw.
export function analyse(steps, s) {
  if (!s) return null;
  const F = { steps, s, searches: [], calls: new Map(), low: s.bounds[0], high: s.bounds[1], first: -1, rows: 0 };
  const val = (st, f, name) => (f.args && name in f.args ? f.args[name] : (st.locals || {})[name]);
  const recs = (st) => (st.stack || []).filter((f) => f.fn === s.fn);

  // low is the smaller one at the start of a search.
  for (const st of steps) {
    const f = recs(st)[0];
    const [a, b] = f ? s.bounds.map((p) => val(st, f, p)) : [];
    if (!Number.isInteger(a) || !Number.isInteger(b) || a === b || !(listOf(val(st, f, s.A)) || []).length) continue;
    if (a > b) [F.low, F.high] = [F.high, F.low];
    break;
  }

  for (let i = 0; i < steps.length; i++) {
    const st = steps[i], stack = recs(st), top = topOf(st);
    for (let d = 0; d < stack.length; d++) {
      const f = stack[d];
      if (F.calls.has(f.id)) continue;
      const parent = d ? F.calls.get(stack[d - 1].id) : null;
      let S = parent && parent.search;
      if (!S) {
        const arr = listOf(val(st, f, s.A));
        if (!arr || CUT.test(arr[arr.length - 1])) return null;
        const x = val(st, f, s.X);
        const bad = arr.findIndex((v, k) => k + 1 < arr.length && !inOrder(v, arr[k + 1], true));
        S = { k: F.searches.length, arr, x, n: arr.length, calls: [], first: i, sorted: isSorted(arr), bad, at: arr.flatMap((v, k) => (v === x ? [k] : [])) };
        F.searches.push(S);
      }
      const c = { id: f.id, search: S, parent, child: null, depth: d, first: i, lo: val(st, f, F.low), hi: val(st, f, F.high), mid: null, midAt: Infinity, retAt: Infinity };
      c.given = [c.lo, c.hi].map(Number.isInteger);
      if (!c.given[0]) c.lo = 0;
      if (!c.given[1]) c.hi = S.n - 1;
      if (parent && !parent.child) parent.child = c;
      S.calls.push(c);
      F.calls.set(f.id, c);
    }
    const c = top && F.calls.get(top.id), p = topOf(steps[i - 1]);
    if (c && c.mid === null && p && p.id === top.id && steps[i - 1].line === s.midLine && Number.isInteger(st.locals[s.M])) {
      c.mid = st.locals[s.M];
      c.midAt = i;
      // A default such as high=None is only set inside the call.
      if (!c.given[0] && Number.isInteger(st.locals[F.low])) c.lo = st.locals[F.low];
      if (!c.given[1] && Number.isInteger(st.locals[F.high])) c.hi = st.locals[F.high];
    }
    for (const r of st.ret || []) { const q = F.calls.get(r.id); if (q) Object.assign(q, { ret: r.value, retAt: i }); }
    for (const e of st.exc || []) { const q = F.calls.get(e.id); if (q) q.exc = e.exc; }
  }
  if (!F.searches.length) return null;
  F.first = F.searches[0].first;
  F.rows = Math.max(...F.searches.map((S) => S.calls.length));
  for (const S of F.searches) {
    const root = S.calls[0], r = root.ret;
    S.end = root.retAt;
    S.looks = S.calls.filter((c) => c.mid !== null).length;
    S.found = r === true || (isIdx(r, S.n) && typeof r === 'number');
    S.index = typeof r === 'number' ? r : S.at[0];
    S.wrong = S.found ? (r === true ? !S.at.length : S.arr[r] !== S.x) : S.at.length > 0;
    // A call that did not return what it got: `return` forgotten.
    S.dropped = S.calls.find((c) => c.child && c.retAt < Infinity && JSON.stringify(c.ret) !== JSON.stringify(c.child.ret)) || null;
    // The bars' scale, with room for the target's line below and above them all.
    const nums = S.arr.filter((v) => typeof v === 'number'), lo = Math.min(...nums), hi = Math.max(...nums), pad = hi - lo || 1;
    S.scale = nums.length ? [lo - pad * 0.06, hi + pad * 0.14] : [];
    S.line = nums.length && typeof S.x === 'number' ? Math.max(S.scale[0], Math.min(S.scale[1], S.x)) : null;
  }
  return F;
}

/* ---------- one step ---------- */

// Where this step is: the search, the call that runs, and what it is doing.
function placeOf(F, i) {
  const st = F.steps[i], stack = (st.stack || []).map((f) => F.calls.get(f.id)).filter(Boolean);
  const c = stack[stack.length - 1] || null;
  if (!c) {
    const past = F.searches.filter((S) => S.first <= i), next = F.searches[past.length];
    if (!past.length || (next && next.first === i + 1)) return { S: next, c, phase: 'before' };
    return { S: past[past.length - 1], c, phase: 'after' };
  }
  const at = { S: c.search, c, value: valueAt(c) };
  if (c.retAt === i) return { ...at, phase: 'ret' };
  if (c.midAt > i) return { ...at, phase: c.lo > c.hi ? 'empty' : st.line === F.s.midLine ? 'mid' : 'enter' };
  if (c.midAt === i) return { ...at, phase: 'look' };
  if (at.value === c.search.x) return { ...at, phase: 'found' };
  return { ...at, phase: F.s.recLines.has(st.line) ? 'go' : 'why' };
}

// What arr[mid] is, the way Python reads it: a negative index counts from the end.
const valueAt = (c) => c.search.arr[c.mid < 0 ? c.search.n + c.mid : c.mid];
// 'less' (too small), 'more' (too big), 'done' (found), or null (no such value).
function verdict(c) {
  const v = valueAt(c), { x } = c.search;
  return v === x ? 'done' : cmpVals(v, x, '<') ? 'less' : cmpVals(v, x, '>') ? 'more' : null;
}
const WORDS = { less: 'too small', more: 'too big', done: 'found' };
const span = (lo, hi) => (lo === hi ? `${lo}` : `${lo}–${hi}`);

function tagsOf(S, at, open, i) {
  const tags = {};
  const put = (a, z, ...names) => { for (let k = Math.max(0, a); k <= Math.min(S.n - 1, z); k++) for (const t of names) addTag(tags, k, t); };
  if (at.phase === 'before') return tags;
  const last = open[open.length - 1];
  for (const c of open) if (c.child && c.child.first <= i) {
    put(c.lo, Math.min(c.hi, c.child.lo - 1), 'less', 'out');
    put(Math.max(c.lo, c.child.hi + 1), c.hi, 'more', 'out');
  }
  const kind = last.midAt <= i ? verdict(last) : null;
  if (kind === 'done') {
    put(last.lo, last.mid - 1, 'out');
    put(last.mid + 1, last.hi, 'out');
    put(last.mid, last.mid, 'done');
  } else {
    put(last.lo, last.hi, 'range');
    if (at.phase === 'look') put(last.mid, last.mid, 'key');
    else if (kind === 'less') put(last.lo, last.mid, 'less');
    else if (kind === 'more') put(last.mid, last.hi, 'more');
  }
  return tags;
}

function rowsOf(F, S, at, open, i) {
  return open.map((c) => {
    const kind = c.midAt <= i ? verdict(c) : null;
    const range = c.lo > c.hi ? `${c.lo} &gt; ${c.hi}: nothing left` : span(c.lo, c.hi);
    return {
      lo: c.lo, hi: c.hi, mid: c.midAt <= i ? c.mid : null, kind, step: c.first,
      text: kind ? `${range}: ${F.s.A}[${c.mid}] = ${h(valueAt(c), 12)}, ${WORDS[kind]}` : range,
      ret: c.retAt <= i ? h(c.ret, 12) : null,
      state: at.phase !== 'after' && c === at.c ? 'active' : c.retAt <= i ? 'done' : 'open',
    };
  });
}

function rulesOf(F, S, open) {
  const { A } = F.s, x = py(S.x, 12), b = open[open.length - 1];
  const lost = S.at.length ? open.find((c) => !S.at.some((k) => k >= c.lo && k <= c.hi)) : null;
  const stuck = open.find((c) => c.parent && sizeOf(c) >= sizeOf(c.parent));
  return [
    { n: 1, ok: S.sorted, text: S.sorted ? 'the list is sorted' : `not sorted: ${A}[${S.bad}] = ${py(S.arr[S.bad], 8)} is before ${py(S.arr[S.bad + 1], 8)}` },
    { n: 2, ok: b ? !lost : null, text: !b ? `${x} is never thrown away` : lost ? `${x} is at index ${S.at[0]}, but was thrown away` : b.lo > b.hi ? `${x} is not in the list` : `${x} can only be ${b.lo === b.hi ? 'at' : 'in'} ${span(b.lo, b.hi)}` },
    { n: 3, ok: b && b.parent ? !stuck : null, text: stuck ? (stuck.lo > stuck.hi ? 'it goes on with nothing left' : `${span(stuck.lo, stuck.hi)} is no smaller than before`) : 'each call has fewer values' },
  ];
}

/* ---------- captions (HTML) ---------- */

const bold = (t) => `<b>${t}</b>`;
const listText = (S) => (!S.n ? 'an empty list' : S.sorted ? `a sorted list of ${plural(S.n, 'value')}` : `a list of ${plural(S.n, 'value')} that is ${bold('not sorted')}`);
const rangeText = (c) => (c.lo === c.hi ? `index ${c.lo}` : `${c.lo} to ${c.hi}`);

function midText(F, c) {
  const num = { [F.low]: c.lo, [F.high]: c.hi };
  const sum = F.s.midExpr.replace(new RegExp(ID, 'g'), (w) => (w in num ? (num[w] < 0 ? `(${num[w]})` : num[w]) : w)).replace(/ - /g, ' − ');
  return `${sizeOf(c) === 1 ? `Only ${bold('one value')} is left.` : `Look in the ${bold('middle')} of ${c.lo} to ${c.hi}.`} ${escapeHtml(F.s.M)} = ${escapeHtml(sum)}${c.mid === null ? '' : ` = ${bold(c.mid)}`}.`;
}
function lookText(F, c) {
  const kind = verdict(c), x = h(c.search.x, 12);
  const k = c.search.calls.filter((o) => o.mid !== null && o.midAt <= c.midAt).length;
  if (kind === null) return `Look ${k}: ${escapeHtml(F.s.A)}[${c.mid}] ${valueAt(c) === undefined ? `${bold('does not exist')}. The last index is ${c.search.n - 1}` : `cannot be compared with ${x}`}.`;
  const v = bold(h(valueAt(c), 12));
  return `Look ${k}: ${escapeHtml(F.s.A)}[${c.mid}] = ${v}. Is it ${x}? ${kind === 'done' ? bold('Yes, found!') : `${bold('No')}, it is ${kind === 'less' ? 'smaller' : 'bigger'}.`}`;
}

function whyText(c) {
  const kind = verdict(c);
  if (kind !== 'less' && kind !== 'more') return 'The search goes on in what is left.';
  const [lo, hi] = kind === 'less' ? [c.lo, c.mid] : [c.mid, c.hi];
  const side = kind === 'less' ? 'left' : 'right', k = hi - lo + 1;
  const out = k === 1 ? `index ${lo} is out` : `indexes ${lo} to ${hi} are out, ${bold(`${k} values at once`)}`;
  const head = `${h(valueAt(c), 12)} is ${bold(WORDS[kind])}.`;
  if (k === 1) return `${head} So ${out}.`;
  if (!c.search.sorted) return `${head} In a sorted list, so is everything to its ${side}. This list is ${bold('not sorted')}, but the code throws away ${lo} to ${hi} all the same.`;
  return `${head} The list is sorted, so everything to its ${side} is ${WORDS[kind]} as well: ${out}.`;
}

function goText(c) {
  const n = c.child;
  if (!n) return 'Search what is left with a new call.';
  if (n.lo > n.hi) return `That leaves ${bold('nothing')}. A new call will notice: from ${n.lo} to ${n.hi} there are no values.`;
  return `That leaves ${n.lo === n.hi ? 'only ' : ''}${bold(rangeText(n))}${n.lo === n.hi ? '' : `, ${plural(sizeOf(n), 'value')}`}. Search there with a ${bold('new call')}.`;
}

function emptyText(F, c) {
  const S = c.search, x = h(S.x, 12), v = (k) => h(S.arr[k], 12);
  if (!S.n) return `The list is ${bold('empty')}, so ${x} is not in it.`;
  const head = `${escapeHtml(F.low)} = ${c.lo} has passed ${escapeHtml(F.high)} = ${c.hi}: ${bold('nothing is left')}, so`;
  if (S.at.length || !S.sorted) return `${head} the code says that ${x} is not in the list.`;
  const k = S.arr.findIndex((y) => cmpVals(y, S.x, '>'));   // where x would go
  return `${head} ${x} is not in the list. It would go ${k === 0 ? `before ${v(0)}` : k < 0 ? `after ${v(S.n - 1)}` : `between ${v(k - 1)} and ${v(k)}`}, at index ${bold(k < 0 ? S.n : k)}.`;
}

function retText(c) {
  const r = bold(h(c.ret, 12));
  if (!c.child) {
    if (!c.parent) return c.mid === null ? `The answer is ${r}, without a look.` : `The answer is ${r}, at the first look. No call is waiting for it.`;
    return `${c.mid === null ? 'Not found' : 'Found'}: the answer ${r} now goes back up through ${c.depth === 1 ? 'the call that waits' : `the ${c.depth} calls that wait`}.`;
  }
  const back = `Back in the call for ${rangeText(c)}.`;
  if (JSON.stringify(c.ret) !== JSON.stringify(c.child.ret)) return `${back} It got ${bold(h(c.child.ret, 12))} but returns ${r}: is a ${bold('return')} missing in front of the call?`;
  return `${back} It returns the same ${r}${c.parent ? '' : ': that is the answer'}.${c.child.child ? '' : ` There is ${bold('nothing left to work out')} on the way up, unlike in Factorial.`}`;
}

function doneText(S) {
  const x = h(S.x, 12), looks = plural(S.looks, 'look');
  if (S.wrong) {
    const says = `The search says that ${x} is ${S.found ? `at index ${S.index}` : 'not in the list'}, but it is ${S.at.length ? `at index ${bold(S.at[0])}` : bold('not there')}.`;
    return `${says} ${S.dropped ? `A call did not ${bold('return')} the answer it got.` : !S.sorted ? `Binary search only works in a ${bold('sorted list')}: here it threw away the wrong half.` : `A call threw away the half with ${x} in it.`}`;
  }
  if (!S.n) return `${x} is ${bold('not in the list')}: it is empty, so there was nothing to look at.`;
  if (!S.found) return `${x} is ${bold('not in the list')}. ${looks} ${S.looks === 1 ? 'was' : 'were'} enough to know; checking one by one takes all ${S.n}.`;
  const one = S.at[0] + 1;
  return `${x} is at index ${bold(S.index)}, found in ${bold(looks)}. Checking one by one takes ${one}${one <= S.looks ? ', only because it is so near the start' : ''}.`;
}

function caption(F, at, i) {
  const { S, c, phase } = at, x = bold(h(S.x, 12));
  switch (phase) {
    case 'before': return `${S.k && F.searches[S.k - 1].end === i - 1 ? `${doneText(F.searches[S.k - 1])} ` : ''}${S.k ? 'Next search' : 'First search'}: ${x} in ${listText(S)}.${!S.k && S.sorted && S.n > 1 ? ' One look in the middle can rule out half of them.' : ''}`;
    case 'after': return doneText(S);
    case 'enter': return c.parent
      ? `A ${bold('new call')}, with its own ${escapeHtml(F.low)} and ${escapeHtml(F.high)}: search ${bold(rangeText(c))}, ${c.lo === c.hi ? 'the only value left' : plural(sizeOf(c), 'value')}. The call before it waits.`
      : `${x} could be anywhere from ${escapeHtml(F.low)} = ${bold(c.lo)} to ${escapeHtml(F.high)} = ${bold(c.hi)}: ${plural(sizeOf(c), 'value')} to search.`;
    case 'mid': return midText(F, c);
    case 'look': return lookText(F, c);
    case 'why': return whyText(c);
    case 'go': return i === c.midAt + 1 ? `${whyText(c)} ${goText(c)}` : goText(c);
    case 'found': return `${escapeHtml(F.s.A)}[${c.mid}] is ${x}: return ${escapeHtml(F.s.M)}, which is ${bold(c.mid)}.`;
    case 'empty': return emptyText(F, c);
    default: return retText(c);
  }
}

// All the pane draws for step i.
export function frameAt(F, i) {
  const at = placeOf(F, i), { S, c, phase } = at;
  const open = phase === 'before' ? [] : S.calls.filter((o) => o.first <= i);
  const rules = rulesOf(F, S, open);
  const last = i === F.steps.length - 1;
  const dead = last && c && S.end === Infinity;
  return {
    name: F.s.A, target: F.s.X, S, phase, rules, open: open.length,
    caption: caption(F, at, i),
    banner: !dead ? null : rules[2].ok === false
      ? `The trace stopped after ${plural(open.length, 'call')}: the range no longer gets smaller, so the calls never end.`
      : c.exc ? `${F.s.fn}() raised ${c.exc}.` : null,
    tags: tagsOf(S, at, open, i),
    markers: c ? [{ name: F.low, idx: c.lo, role: 'left' }, ...(c.midAt <= i ? [{ name: F.s.M, idx: c.mid, role: 'min' }] : []), { name: F.high, idx: c.hi, role: 'right' }] : [],
    flash: phase === 'look' && at.value === S.x ? c.mid : null,
    rows: rowsOf(F, S, at, open, i),
    looks: open.filter((o) => o.midAt <= i).length,
    left: c && phase !== 'ret' ? sizeOf(c) : null,
    searches: F.searches.map((o) => {
      const state = o.first > i ? (o === S ? 'now' : 'wait') : o.end >= i && o === S ? 'now' : o.end === Infinity ? 'bad' : o.wrong ? 'bad' : o.found ? 'taken' : 'skip';
      return { x: o.x, step: Math.max(0, o.first), state, index: o.index, found: o.found, looks: o.looks, n: o.n };
    }),
  };
}
