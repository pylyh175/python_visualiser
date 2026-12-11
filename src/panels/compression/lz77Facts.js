/* ═══════════════ LZ77 facts (pure — no DOM, no state) ═══════════════
   2026-12-11 LZ77 design. The tuples are the lecture's (FIT3155 week 5, slides 32 to 36):
   (offset, length, next character).

   analyse() tells what a function does by what it takes and gives, not by name (Q7):
     encode   takes a text, gives a list of such tuples
     decode   takes such a list, gives a text
   An encode and the decode of its tuples are one item: a cell of the strip (Q5).

   Inside a call, no variable is looked for by name either, but for the sizes of the two
   parts of the window (sizesOf). Each tuple is a turn of the encode:
     offsetVar   the variable that goes through the offsets of the search window, or
                 through the places they lead to: each is a try, a row under the text (Q2)
     lengthVar   the one that says how many characters a try matches
   In a search that cannot be followed, only the match it found is shown. */

import { codeLines, defsOf } from '../kits/sortFacts.js';
import { plural } from '../kits/traceKit.js';
import { callsOf, inside, codeOf, shown, esc, bold, warn, cut, bannerOf } from './callKit.js';

export const NEEDS = 'No LZ77 code found — needs a function that takes a text and gives a list of tuples (offset, length, next character), or one that takes such a list and gives the text.';
const MAX_TEXT = 40, MAX_TRIES = 8, MAX_ITEMS = 40;   // what is drawn (Q12)

/* ---------- the code ---------- */

// The names that a line of code gives a value.
function setsIn(line) {
  const m = /^\s*for\s+(.+?)\s+in\b/.exec(line) || /^\s*\(?((?:[A-Za-z_]\w*\s*(?:,|=(?!=))\s*)*[A-Za-z_]\w*)\)?\s*(?::[^=]+)?(?:[-+*/%|&^]|\/\/)?=(?!=)/.exec(line);
  return m ? m[1].match(/[A-Za-z_]\w*/g) || [] : [];
}

// Any code with a function may be it: the trace tells.
export function scan(code) {
  const lines = codeLines(code);
  return defsOf(lines).length ? { sets: lines.map(setsIn) } : null;
}

/* ---------- what is right ---------- */

const isInt = Number.isInteger;
const partsOfTuple = (x) => (Array.isArray(x) ? (x[0] === '(tuple)' ? x.slice(1) : x) : []);
function isTuple(x) {
  const [o, l, c, ...more] = partsOfTuple(x);
  return isInt(o) && isInt(l) && o >= 0 && l >= 0 && (c === null || (typeof c === 'string' && [...c].length < 2)) && !more.length;
}
const isTuples = (x) => Array.isArray(x) && x[0] !== '(tuple)' && x.every(isTuple);

// The tuples of a list, each with the part of the text it stands for: from to mid is
// copied, then there may be a next character.
function tuplesOf(list) {
  let from = 0;
  return list.map((x, k) => {
    const [o, l, c] = partsOfTuple(x), t = { k, o, l, c: c || '', from, mid: from + l, to: from + l + (c ? 1 : 0) };
    from = t.to;
    return t;
  });
}

// How many characters match, when the text from `at` is compared with `o` before it.
function matchLen(T, at, o, most) {
  let n = 0;
  while (n < most && at + n < T.length && T[at + n - o] === T[at + n]) n++;
  return n;
}
// The longest match in the window at `at`.
function bestLen(T, at, w, most) {
  let best = 0;
  for (let o = 1; o <= Math.min(w, at); o++) best = Math.max(best, matchLen(T, at, o, most));
  return best;
}

// What a list of tuples decodes to. bad: the first tuple that copies from where there is
// nothing.
function expand(tuples) {
  const out = [];
  for (const t of tuples) {
    if (t.l && !(t.o >= 1 && t.o <= out.length)) return { out, bad: t.k };
    for (let k = 0; k < t.l; k++) out.push(out[out.length - t.o]);
    if (t.c) out.push(t.c);
  }
  return { out, bad: -1 };
}

// The Huffman code of each letter of a text. One letter still takes a bit each time.
function huffmanOf(T) {
  const count = new Map(), code = new Map();
  for (const c of T) count.set(c, (count.get(c) || 0) + 1);
  const nodes = [...count].map(([c, n]) => ({ n, letters: [c] }));
  for (const c of count.keys()) code.set(c, nodes.length < 2 ? '0' : '');
  while (nodes.length > 1) {
    nodes.sort((a, b) => a.n - b.n);
    const two = nodes.splice(0, 2);
    two.forEach((x, bit) => x.letters.forEach((c) => code.set(c, bit + code.get(c))));
    nodes.push({ n: two[0].n + two[1].n, letters: [...two[0].letters, ...two[1].letters] });
  }
  return code;
}
// A tuple on a computer (slide 35): the numbers plus 1, for Elias omega has no codeword
// for 0.
const bitsOf = (t, codes) => ({ o: codeOf(t.o + 1), l: codeOf(t.l + 1), c: codes.get(t.c) || '' });
const countBits = (b) => b.o.length + b.l.length + b.c.length;

/* ---------- the trace ---------- */

const argsOf = (c) => Object.entries(c.args).filter(([k]) => k !== 'self' && k !== 'cls').map(([, x]) => x);
const textArg = (c) => argsOf(c).find((x) => typeof x === 'string');
const listArg = (c) => argsOf(c).find(isTuples);
const textOf = (x) => (typeof x === 'string' ? x : Array.isArray(x) && x[0] !== '(tuple)' && x.every((y) => typeof y === 'string') ? x.join('') : null);

// Every value that a variable gets in a call and in the calls it makes, in order. A step
// also shows outer variables, so one counts from when the code gives it a value: then it
// is known even if that is the value it had.
function eventsOf(F, c) {
  const out = [], frames = new Map();
  for (let i = c.first; i <= Math.min(c.end, F.end); i++) {
    const st = F.steps[i], stack = st.stack || [], top = stack.at(-1), locals = st.locals || {};
    if (!stack.some((f) => f.id === c.id)) continue;
    let f = frames.get(top.id);
    const put = (name) => {
      if (!(name in locals)) return;
      f.seen.set(name, JSON.stringify(locals[name]));
      out.push({ i, key: `${top.fn} ${name}`, value: locals[name] });
    };
    if (!f) {
      frames.set(top.id, f = { line: 0, seen: new Map() });
      Object.keys(top.args || {}).forEach(put);
    } else {
      (F.sets[f.line - 1] || []).forEach(put);
      for (const [name, text] of f.seen) if (JSON.stringify(locals[name]) !== text) put(name);   // changed in place
    }
    f.line = st.line;
    for (const r of st.ret || []) if (r.id !== c.id) out.push({ i, key: `${F.fnOf.get(r.id)} return`, value: r.value });
  }
  return out;
}

// The functions that encode and decode, told by their calls.
function kindsOf(F) {
  const kinds = new Map(), outer = F.calls.filter((c) => !(c.up && c.up.fn === c.fn));
  for (const c of outer) {
    if (textArg(c) === undefined || listArg(c)) continue;
    if (isTuples(c.ret) && c.ret.length) kinds.set(c.fn, 'encode');
  }
  for (const c of outer) if (!kinds.has(c.fn) && (listArg(c) || []).length && (typeof c.ret === 'string' || c.ret === undefined)) kinds.set(c.fn, 'decode');
  if ([...kinds.values()].includes('encode')) return kinds;
  // No encode ends well. One that never ends, or forgets to return its list, still has a
  // list of tuples that grows; one that forgets to add to it gives an empty list to decode.
  const like = outer.filter((c) => textArg(c) && !listArg(c) && !kinds.has(c.fn) && (isTuples(c.ret) ? kinds.size : eventsOf(F, c).some((e) => isTuples(e.value) && e.value.length)));
  for (const c of like) if (!like.some((x) => x !== c && inside(x, c))) kinds.set(c.fn, 'encode');
  return kinds;
}

// The sizes of the search window and of the lookahead buffer: whole numbers with such a
// name, that stay the same.
function sizesOf(F, c, ev) {
  const all = new Map(Object.entries({ ...(F.steps[c.first].locals || {}), ...c.args }).filter(([, x]) => isInt(x)));
  const fixed = new Map();
  for (const e of ev) { const name = e.key.split(' ')[1]; fixed.set(name, fixed.has(name) && fixed.get(name) !== e.value ? null : e.value); }
  for (const [name, x] of fixed) if (isInt(x) && /look|ahead|win|search/i.test(name) && !all.has(name)) all.set(name, x);
  const names = [...all.keys()].filter((k) => all.get(k) >= 0 && !/start|end|begin|pos|idx|index|left|right/i.test(k));
  const look = names.find((k) => /look|ahead/i.test(k)) || names.find((k) => /buf|max_?(len|match)/i.test(k)), win = names.find((k) => k !== look && /win|search|dict|hist/i.test(k));
  return { W: win ? all.get(win) : null, L: look ? all.get(look) : null };
}

const tooLong = (c) => [...(c.text || '')].length > MAX_TEXT || c.tuples.length > MAX_TEXT;

// An encode: its tuples, each with a, the first step of its turn, and at, the step from
// which it is in the list.
function readEncode(F, c) {
  Object.assign(c, { kind: 'encode', text: textArg(c), tuples: [], W: null, L: null });
  const T = c.T = [...c.text];
  if (c.long = tooLong(c)) return;
  c.ev = eventsOf(F, c);
  Object.assign(c, sizesOf(F, c, c.ev));
  const lists = c.ev.filter((e) => isTuples(e.value) && e.value.length);
  const all = isTuples(c.ret) ? c.ret : lists.reduce((x, e) => (e.value.length > x.length ? e.value : x), []);
  c.tuples = tuplesOf(all).slice(0, T.length + 1);
  c.over = all.length > c.tuples.length || c.tuples.some((t) => t.from >= T.length);   // it goes on after the text
  c.tuples = c.tuples.filter((t) => t.from < T.length);
  const z = c.tuples.at(-1);
  if (z && z.mid === T.length && z.to > z.mid && !T.includes(z.c)) Object.assign(z, { c: '', to: z.mid });   // a mark for the end, such as '$'
  let a = c.first;
  for (const t of c.tuples) {
    t.a = a;
    t.at = Math.max(a, (lists.find((e) => e.value.length > t.k) || { i: Math.min(c.end, F.end) }).i);
    t.good = t.l <= T.length - t.from && (!t.l || (t.o >= 1 && t.o <= t.from && matchLen(T, t.from, t.o, t.l) === t.l)) && (t.c ? t.c === T[t.mid] : t.mid === T.length);
    a = t.at + 1;
  }
  const to = c.tuples.length ? c.tuples.at(-1).to : 0;
  c.whole = !c.over && c.tuples.every((t) => t.good) && to === T.length;
  // Its turns: one for each tuple, and the one it stopped in, if it did.
  c.turns = c.over || to >= T.length ? c.tuples : [...c.tuples, { k: c.tuples.length, o: 0, l: 0, c: '', from: to, mid: to, to, a, at: Math.min(c.end, F.end) + 1, stopped: true }];
}

// The most characters that a match may have at a tuple: the lookahead buffer is full, or
// the rest must be left for the next character.
const mostAt = (c, t, leave) => Math.min(c.L ?? Infinity, c.T.length - t.from - (leave ? 1 : 0));

// Which variable of the encodes goes through the offsets. Its values are offsets, or the
// places in the text that they lead to.
function offsetVar(encodes) {
  const found = new Map();
  let total = 0;
  for (const c of encodes) {
    for (const t of c.turns) {
      const w = Math.min(c.W ?? Infinity, t.from), vars = new Map();
      total += w;
      c.ev.forEach((e, n) => {
        if (e.i < t.a || e.i >= t.at || !isInt(e.value) || / return$/.test(e.key)) return;
        if (!vars.has(e.key)) vars.set(e.key, { n, values: new Set() });
        vars.get(e.key).values.add(e.value);
      });
      for (const [key, { n, values }] of vars) {
        for (const place of [false, true]) {
          const id = `${key}|${place}`, x = found.get(id) || { key, place, hits: 0, miss: 0, n: 0 };
          const hits = [...values].filter((v) => { const o = place ? t.from - v : v; return o >= 1 && o <= w; }).length;
          Object.assign(x, { hits: x.hits + hits, miss: x.miss + values.size - hits, n: x.n + n });
          found.set(id, x);
        }
      }
    }
  }
  const [best] = [...found.values()].sort((x, y) => (y.hits - y.miss / 2) - (x.hits - x.miss / 2) || x.n - y.n);
  return best && best.hits >= total / 2 ? best : null;
}

// The tries of each tuple: the offsets it looks at, each from step i until the next.
function findTries(encodes, v) {
  for (const c of encodes) {
    for (const t of c.turns) {
      t.tries = [];
      for (const e of c.ev) {
        if (!v || e.key !== v.key || e.i < t.a || e.i >= t.at) continue;
        const o = v.place ? t.from - e.value : e.value, last = t.tries.at(-1);
        if (!isInt(o) || o < 1 || o > t.from || (last && last.o === o)) continue;
        if (last) last.until = e.i;
        t.tries.push({ o, i: e.i, until: t.at });
      }
    }
  }
}

// Which variable says how many characters a try matches, or points past the last of them.
const LENGTHS = [(x) => x, (x, t, o) => x - (t.from - o), (x, t) => x - t.from];
function findLengths(encodes) {
  const found = new Map(), tries = encodes.flatMap((c) => c.turns.flatMap((t) => t.tries.map((y) => ({ c, t, y }))));
  for (const { c, t, y } of tries) {
    const right = new Set([true, false].flatMap((leave) => [mostAt(c, t, leave), mostAt({ ...c, L: null }, t, leave)]).flatMap((most) => [matchLen(c.T, t.from, y.o, most), matchLen(c.T, t.from, y.o, Math.min(most, y.o))]));
    const last = new Map(), many = new Map();
    for (const e of c.ev) if (e.i >= y.i && e.i < y.until && isInt(e.value)) { last.set(e.key, e.value); many.set(e.key, (many.get(e.key) || 0) + 1); }
    for (const [key, x] of last) {
      LENGTHS.forEach((way, k) => {
        if (!right.has(way(x, t, y.o))) return;
        const z = found.get(`${key}|${k}`) || { key, way, hits: 0, many: 0 };
        found.set(`${key}|${k}`, Object.assign(z, { hits: z.hits + 1, many: z.many + many.get(key) }));
      });
    }
  }
  const [best] = [...found.values()].filter((x) => x.hits >= tries.length * 0.6).sort((x, y) => y.hits - x.hits || y.many - x.many);
  for (const { c, t, y } of tries) {
    y.vals = best ? c.ev.filter((e) => e.key === best.key && e.i >= y.i && e.i < y.until && isInt(e.value)).map((e) => ({ i: e.i, n: best.way(e.value, t, y.o) })).filter((x) => x.n >= 0 && x.n <= c.T.length - t.from) : [];
    y.len = y.vals.length ? y.vals.at(-1).n : matchLen(c.T, t.from, y.o, mostAt(c, t, true));
    // From this step on, it is known how long the match is.
    y.fin = Math.max(y.i, Math.min(y.until - 1, Math.max(y.i, y.vals.length ? y.vals.at(-1).i : y.i) + 1));
  }
}

// A decode: the tuples it gets, and what it has written at each step.
function readDecode(F, c) {
  const tuples = tuplesOf(listArg(c)), { out, bad } = expand(tuples);
  Object.assign(c, { kind: 'decode', tuples, want: out, bad, out: [] });
  if (c.long = tooLong(c) || out.length > MAX_TEXT) return;
  const ev = eventsOf(F, c), byKey = new Map();
  for (const e of ev) {
    const text = textOf(e.value);
    if (text === null) continue;
    const had = byKey.get(e.key) || [];
    if (!had.length ? text === '' || (tuples[0] && text === tuples[0].c) : text !== had.at(-1).text && text.startsWith(had.at(-1).text)) had.push({ i: e.i, text });
    byKey.set(e.key, had);
  }
  c.out = [...byKey.values()].filter((x) => x.length && (typeof c.ret !== 'string' || x.at(-1).text === c.ret)).sort((x, y) => y.length - x.length)[0] || [];
  if (typeof c.ret === 'string' && !(c.out.length && c.out.at(-1).text === c.ret)) c.out.push({ i: Math.min(c.end, F.end), text: c.ret });
  for (const x of c.out) x.T = [...x.text];
  // The step at which each tuple is taken.
  for (const t of tuples) t.a = t.from ? ((c.out.find((x) => x.T.length >= t.from) || { i: Math.min(c.end, F.end) }).i + 1) : c.first;
}

export function analyse(steps, s) {
  const F = { steps, sets: s.sets, end: steps.length - 1, calls: callsOf(steps), items: [], rows: 0 };
  F.fnOf = new Map(F.calls.map((c) => [c.id, c.fn]));
  const kinds = kindsOf(F);
  if (!kinds.size) return null;
  F.work = [];
  for (const c of F.calls) if (kinds.has(c.fn) && !F.work.some((x) => inside(c, x)) && (kinds.get(c.fn) === 'encode' ? textArg(c) !== undefined : listArg(c))) F.work.push(c);
  if (!F.work.length) return null;
  F.work.sort((x, y) => x.first - y.first);
  F.more = F.work[MAX_ITEMS * 2] || null;
  F.work.length = Math.min(F.work.length, MAX_ITEMS * 2);
  for (const c of F.work) (kinds.get(c.fn) === 'encode' ? readEncode : readDecode)(F, c);
  F.work.forEach((c, k) => { c.start = k && F.work[k - 1].end >= c.first - 1 ? c.first : Math.max(0, c.first - 1); });

  // The search of each encode.
  F.encodes = F.work.filter((c) => c.kind === 'encode' && !c.long);
  findTries(F.encodes, offsetVar(F.encodes));
  findLengths(F.encodes);
  // Sizes that the code does not name: from how far, and how long, its tries get.
  const tries = F.encodes.flatMap((c) => c.turns.flatMap((t) => t.tries.map((y) => ({ c, t, y })))), far = Math.max(0, ...tries.map(({ y }) => y.o));
  const short = new Set(tries.filter(({ c, t, y }) => y.len < matchLen(c.T, t.from, y.o, mostAt(c, t, true))).map(({ y }) => y.len));
  for (const c of F.encodes) {
    if (c.W === null && tries.length && F.encodes.some((x) => x.tuples.some((t) => t.from > far))) c.W = far;
    if (c.L === null && short.size === 1 && [...short][0] > 1) [c.L] = short;
    for (const t of c.turns) {
      const last = t.tries.at(-1);
      // From this step on, the search is over.
      t.found = t.stopped ? Infinity : last ? Math.min(last.fin + 1, t.at) : Math.max(t.a, Math.min(t.at, Math.max(t.a + 1, t.at - 1)));
      t.best = bestLen(c.T, t.from, c.W ?? Infinity, mostAt(c, t, t.c !== ''));
    }
    c.codes = huffmanOf(c.T);
  }
  // On a tie, does the program keep the try it came to last?
  F.late = F.encodes.some((c) => c.tuples.some((t) => { const ties = t.tries.filter((y) => y.len === t.l); return t.l > 0 && ties.length > 1 && ties[0].o !== t.o; }));

  for (const c of F.work) {
    const list = JSON.stringify(c.kind === 'decode' ? listArg(c).map(partsOfTuple) : isTuples(c.ret) ? c.ret.map(partsOfTuple) : null);
    const from = c.kind === 'decode' ? F.items.filter((x) => x.encode && x.list === list) : [], own = [...from].reverse().find((x) => !x.decode);
    if (own) { c.item = own; own.decode = c; }
    else F.items.push(c.item = { encode: c.kind === 'encode' ? c : null, decode: c.kind === 'decode' ? c : null, list, source: from.at(-1) || null });
    c.source = c.kind === 'decode' ? (own || from.at(-1) || { encode: null }).encode : null;
    const want = c.source && c.source.whole ? c.source.T : c.want;
    if (c.kind === 'decode') Object.assign(c, { want, ok: typeof c.ret === 'string' && c.ret === want.join('') && c.bad < 0 });
  }
  F.items.length = Math.min(F.items.length, MAX_ITEMS);
  F.first = F.work[0].first;
  F.fit = fitOf(F);
  return F;
}

// The room the largest view of the trace needs: the text, the rows of the search, the
// arcs of a decode, the table.
function fitOf(F) {
  const most = (xs) => Math.max(0, ...xs), all = F.work.filter((c) => !c.long), tuples = F.encodes.flatMap((c) => c.tuples), turns = F.encodes.flatMap((c) => c.turns);
  const n = most(all.map((c) => (c.kind === 'encode' ? c.T.length : most([c.want, ...c.out.map((x) => x.T)].map((x) => x.length)) + (c.ok ? 0 : 1)))), tries = most(turns.map((t) => t.tries.length));
  return {
    n, cell: n > 24 ? 22 : 28, rows: Math.min(MAX_TRIES, tries), more: tries > MAX_TRIES, arcs: all.some((c) => c.kind === 'decode' && c.tuples.some((t) => t.l)),
    table: most(all.map((c) => c.tuples.length)), piece: most(tuples.map((t) => t.to - t.from)), bits: most(F.encodes.flatMap((c) => c.tuples.map((t) => countBits(bitsOf(t, c.codes))))), bars: F.encodes.length > 0,
  };
}

/* ---------- where step i is ---------- */

function placeOf(F, i) {
  const c = [...F.work].reverse().find((x) => x.start <= i) || F.work[0], { item } = c;
  const phase = i < c.first ? 'before' : i <= c.end ? c.kind : c.kind === 'encode' && item.decode ? 'between' : 'done';
  return { c, item, phase };
}

// Where an encode is. t: the tuple in hand, null after the last; tries: the ones so far;
// y: the one in hand; found: the search is over; wrote: the tuple is in the list.
function encodeAt(c, i) {
  const t = c.turns.find((x) => i <= x.at) || null;
  if (!t || i > c.end) return { t: null, tries: [], y: null, found: false, wrote: false, pos: c.tuples.length ? c.tuples.at(-1).to : 0, done: c.tuples };
  const tries = t.tries.filter((x) => x.i <= i).map((x) => ({ ...x, ended: i >= x.fin, n: i >= x.fin ? x.len : (x.vals.filter((v) => v.i <= i).at(-1) || { n: 0 }).n }));
  const found = i >= t.found, y = found ? null : tries.at(-1) || null;
  return { t, tries, y, found, wrote: i >= t.at, pos: t.from, done: c.tuples.filter((x) => x.at <= i) };
}
// The longest of the tries that have ended: the program's own choice of two that tie.
function bestOf(F, tries, t) {
  const ended = tries.filter((y) => y.ended && y.len > 0), most = Math.max(0, ...ended.map((y) => y.len)), ties = ended.filter((y) => y.len === most);
  return ties.find((y) => t && tries.length === t.tries.length && y.o === t.o && y.len === t.l) || (F.late ? ties.at(-1) : ties[0]) || null;
}

// Where a decode is. t: the tuple in hand; n: how many characters of it are written; just:
// one was, at this step.
function decodeAt(c, i) {
  const now = [...c.out].reverse().find((x) => x.i <= i), T = now ? now.T : [], ended = i >= c.end;
  const just = !!now && now.i === i && T.length > 0, pos = just ? T.length - 1 : T.length;
  const t = ended && typeof c.ret === 'string' ? null : c.tuples.find((x) => pos < x.to) || null;
  const lost = T.findIndex((x, k) => x !== c.want[k]);
  return { T, t, n: t ? Math.max(0, T.length - t.from) : 0, just, ended, lost, bad: !!t && t.k === c.bad, read: t ? t.k : c.tuples.length };
}

/* ---------- the words ---------- */

const q = (x) => `'${esc(shown(x))}'`;
const quoted = (t, n) => `"${cut([...t].map(shown).join(''), n)}"`;   // plain text
const brief = (t, n = 24) => esc(quoted(t, n));
const raises = (c) => (c.exc ? ` It raises ${bold(c.exc)}.` : '');
const tupleText = (t) => `(${t.o}, ${t.l}, ${t.c ? `'${shown(t.c)}'` : "''"})`;
const chars = (n) => plural(n, 'character');
const listText = (c) => (c.tuples.length > 3 ? plural(c.tuples.length, 'tuple') : c.tuples.map(tupleText).join(', ') || 'no tuples');
const titleOf = (c) => (c.kind === 'encode' ? `encode ${quoted(c.text, 24)}` : `decode ${listText(c)}`);   // plain text

function tryText(F, c, e) {
  const { t, y, tries } = e, { T } = c, name = bold(`Offset ${y.o}`), there = t.from + y.n, back = there - y.o;
  const leave = there >= T.length - 1, full = c.L !== null && y.n >= c.L, more = there < T.length && !full && !(leave && y.len === y.n);
  if (!y.ended) {
    if (!y.vals.some((v) => v.i <= e.i)) return `${name}: lay the lookahead buffer ${plural(y.o, 'place')} back, and compare.`;
    if (!more) return full ? `${name}: ${y.n} matched, and the lookahead buffer is full.` : `${name}: ${y.n} matched. The last character must be left as the ${bold('next character')}.`;
    const eq = T[back] === T[there], so = y.n ? `${y.n} matched so far. ` : '';
    return `${name}: ${so}Is ${q(T[there])} the same as ${q(T[back])}, ${y.o} back? ${bold(eq ? 'Yes' : 'No')}.${eq && back >= t.from ? ` That ${q(T[back])} is part of the match itself: it ${bold('overlaps')}.` : ''}`;
  }
  const others = tries.slice(0, -1), best = bestOf(F, others, null);
  const why = more && T[back] !== T[there] ? `, then ${q(T[there])} is not ${q(T[back])}` : full ? ', which fills the lookahead buffer' : y.n && leave ? '; the last one must be left as the next character' : '';
  if (!y.len) return `${name} matches nothing${more && T[back] !== T[there] ? `: ${q(T[there])} is not ${q(T[back])}` : leave ? ': the last character must be left as the next character' : ''}.`;
  const so = !best || y.len > best.len ? ' The longest so far.' : y.len < best.len ? ` Offset ${best.o} matches more.` : F.late ? ` A tie with offset ${best.o}: this program keeps the later one.` : ` A tie with offset ${best.o}, so keep the first${best.o < y.o ? ': a smaller offset takes fewer bits' : ''}.`;
  return `${name} matches ${bold(chars(y.len))}${why}.${so}`;
}

function encodeText(F, c, e, i) {
  const { T } = c, { t } = e;
  if (i === c.first && T.length) return `${bold('Encode')} ${chars(T.length)}. The ${bold('search window')} is the text just behind${c.W === null ? '' : `, up to ${c.W}`}; the ${bold('lookahead buffer')} is what comes next${c.L === null ? '' : `, up to ${c.L}`}.`;
  if (!T.length) return 'The text is empty, so there is nothing to encode.';
  if (!t || (t.stopped && i >= c.end)) return encodedText(c, i);
  const left = T.length - t.from, w = Math.min(c.W ?? Infinity, t.from), prev = c.tuples[t.k - 1];
  if (e.wrote) {
    const how = !t.l ? `nothing is copied, there is just ${q(t.c)}` : `go ${t.o} back, copy ${t.l}${t.c ? `, then add ${q(t.c)}` : ''}`;
    const bad = !t.good ? warn('But that is not what the text has here.') : t.l < t.best ? warn(`But ${chars(t.best)} could be copied.`) : '';
    return `Write the tuple ${bold(tupleText(t))}: ${how}.${bad || (t.c ? '' : ' (In the lecture, a tuple always ends with a character.)')}`;
  }
  if (e.found) {
    if (!t.l) return `${!w ? 'The search window is empty, so nothing can match' : left === 1 ? 'Only one character is left' : 'Nothing in the search window matches'}: write the character itself, ${q(t.c)}.`;
    return `The longest match is ${bold(chars(t.l))}, starting ${bold(`${t.o} back`)}. ${t.c ? `The next character after it is ${q(t.c)}.` : 'It ends the text.'}`;
  }
  if (e.y) return tryText(F, c, { ...e, i });
  if (i === t.a && prev) return `Move on by ${t.from - prev.from}: past the match and its next character.`;
  if (!w) return `Nothing is encoded yet, so the ${bold('search window')} is empty.`;
  if (left === 1) return `Only ${q(T[t.from])} is left. A tuple ends with a character, so this is it: nothing can match.`;
  const look = T.slice(t.from, t.from + Math.min(c.L ?? Infinity, left)).map(shown).join('');
  return `Where in the search window does the ${bold('lookahead buffer')}, ${brief(look, 12)}, match for longest?`;
}
function encodedText(c, i) {
  if (!isTuples(c.ret) && i >= c.end) return c.exc ? `The encoding stopped.${raises(c)}` : c.ret === null ? `The encoding is done.${warn('But it returns nothing.')}` : 'The encoding never ended.';
  if (!isTuples(c.ret) && c.over) return 'The text is at its end, but the program goes on.';
  return `Encoded: ${chars(c.T.length)} in ${bold(plural(c.tuples.length, 'tuple'))}.${c.whole ? '' : warn('But they do not spell the text.')}`;
}

function decodeText(c, d, i) {
  const { t, T, n } = d, many = c.tuples.length;
  if (!many) return 'There are no tuples, so the text is empty.';
  if (i === c.first) return `${bold('Decode')} ${plural(many, 'tuple')}. Nothing has to be searched for: each tuple says what to copy from the text ${bold('so far')}.`;
  if (d.bad || (c.bad >= 0 && d.lost >= 0)) return badText(c, d);
  if (d.lost >= 0) return `The program wrote ${q(T[d.lost])}.${warn(`But character ${d.lost} should be ${d.lost < c.want.length ? q(c.want[d.lost]) : 'the end'}.`)}`;
  if (!t) return decodedText(c);
  const name = `Tuple ${t.k + 1} of ${many} is ${bold(tupleText(t))}`;
  if (!n) return t.l ? `${name}: step back ${t.o}, copy ${t.l}${t.c ? `, then add ${q(t.c)}` : ''}.` : `${name}: nothing to copy, just add ${q(t.c)}.`;
  if (n <= t.l) {
    const k = n - 1, own = k >= t.o;   // the copy that was made last
    if (d.just) return `Copy ${n} of ${t.l}: ${q(T.at(-1))}.${own ? ` It comes from ${bold('this same tuple’s copy')}, so it had to be written first: one character at a time.` : ''}`;
    if (n < t.l) return `${n} of ${t.l} copied. Next, the character ${t.o} back: ${q(T[T.length - t.o])}.${n >= t.o ? ' This tuple has only just written it.' : ''}`;
    if (t.c) return `The copy is done. Now add the next character, ${q(t.c)}.`;
  }
  return `${t.c ? `${q(t.c)} is added. ` : ''}The text so far: ${bold(cut(T.map(shown).join(''), 30))}.`;
}
// A tuple that copies from where there is nothing (Q10).
function badText(c, d) {
  const t = c.tuples[c.bad], have = t.from;
  const why = t.o < 1 ? `copies ${t.l}, but goes ${t.o} back: it would copy what is not written yet` : `goes back ${t.o}, but there ${have === 1 ? 'is' : 'are'} only ${chars(have)} so far`;
  const wrong = d.T.length > have && t.l > 0 ? warn(`But the program wrote ${brief(d.T.slice(have).join(''), 12)}${t.o > have ? ', for Python counts a negative place from the end' : ''}.`) : '';
  return `${bold(tupleText(t))} ${why}.${wrong || (d.ended ? raises(c) : '')}`;
}
function decodedText(c) {
  if (typeof c.ret !== 'string') return c.exc ? `The tuples are ${bold('rejected')}${c.bad >= 0 ? `: ${bold(tupleText(c.tuples[c.bad]))} copies from where there is nothing` : raises(c)}.` : 'The decoding never ended.';
  if (c.bad >= 0) return `Decoded: ${brief(c.ret)}.${warn(`But ${esc(tupleText(c.tuples[c.bad]))} copies from where there is nothing, so it should be rejected.`)}`;
  return c.ok ? `Decoded: ${brief(c.ret)}${c.source && c.source.whole ? `, ${bold('the same text')}` : ''}.` : `Decoded: ${brief(c.ret)}.${warn(`But the text is ${brief(c.want.join(''))}.`)}`;
}

// What a text took (Q4); the same text with another window is what to compare it with.
function totalText(F, item) {
  const c = item.encode, { own, fixed, each } = totals(c), n = c.tuples.length;
  if (!c.T.length) return 'An empty text takes no tuples.';
  const was = F.items.slice(0, F.items.indexOf(item)).reverse().map((x) => x.encode).find((x) => x && !x.long && x.text === c.text && x.W !== c.W && c.W !== null && x.W !== null);
  if (was && was.tuples.length !== n) return `With a search window of ${c.W}, not ${was.W}, the same text takes ${bold(plural(n, 'tuple'))}, not ${was.tuples.length}: ${n > was.tuples.length ? 'a match was out of reach' : 'more was in reach'}.`;
  return `${bold(plural(own, 'bit'))}, against ${fixed} with a fixed ${plural(each, 'bit')} a letter. ${own < fixed ? 'The parts that repeat make it shorter.' : 'A text this short gains nothing: LZ77 wins when long parts repeat.'}`;
}

function caption(F, at, i, x) {
  const { c, item, phase } = at;
  if (F.more && i >= F.more.first - 1) return `Only the first ${MAX_ITEMS} texts are drawn.`;
  if (phase === 'before') {
    const k = F.work.indexOf(c), was = F.items[F.items.indexOf(item) - 1], twin = c.kind === 'encode' && was && was.encode && was.encode.text === c.text && was.encode.W !== c.W && c.W !== null;
    return !k ? `${bold('LZ77')} shortens a text by pointing back to what came before. First: ${esc(titleOf(c))}.` : twin ? `Next: the same text, with a search window of ${bold(c.W)} in place of ${was.encode.W}.` : `Next: ${esc(titleOf(c))}.`;
  }
  if (c.long) return `This is not drawn: it has ${c.kind === 'encode' ? chars([...c.text].length) : plural(Math.max(c.want.length, c.tuples.length), 'character')}, and at most ${MAX_TEXT} fit.`;
  if (phase === 'encode') return encodeText(F, c, x.e, i);
  if (phase === 'decode') return decodeText(c, x.d, i);
  if (phase === 'between') return `${encodedText(c, i)} Next, decode them.`;
  // First what came back; then, a little later, what it took.
  if (c.kind === 'encode') return encodedText(c, i);
  return c.ok && item.encode && item.encode.whole && i > c.end + 2 ? totalText(F, item) : decodedText(c);
}

/* ---------- the frame ---------- */

// Judged as the trace goes, over the whole run: ok is null until it can be told (Q6).
function rulesOf(F, i) {
  const longest = [], inWindow = [], spelled = [], backs = [];
  for (const c of F.encodes) {
    const name = quoted(c.text, 12);
    for (const t of c.tuples) {
      if (t.at > i) break;
      longest.push({ ok: t.l >= t.best || !t.good, text: `${tupleText(t)} copies ${t.l}, but ${t.best} could be copied` });
      const far = c.W !== null && t.o > c.W, many = c.L !== null && t.l > c.L;
      inWindow.push({ ok: !far && !many, text: far ? `${tupleText(t)} goes back ${t.o}, but the search window is ${c.W}` : `${tupleText(t)} copies ${t.l}, but the lookahead buffer is ${c.L}` });
      spelled.push({ ok: t.good, text: `${tupleText(t)} is not what the text has at ${t.from}` });
    }
    if (c.end <= i && c.tuples.every((t) => t.good)) spelled.push({ ok: c.whole, text: c.over ? `the tuples go on after the end of ${name}` : `the tuples stop before the end of ${name}` });
  }
  for (const c of F.work) {
    if (c.kind !== 'decode' || c.long || c.end > i || (c.bad >= 0 && c.exc)) continue;   // rejected, as it should be
    backs.push({ ok: c.ok, text: c.bad >= 0 ? `${tupleText(c.tuples[c.bad])} copies from nowhere, but it was accepted` : typeof c.ret === 'string' ? `${cut(c.want.join(''), 14)} came back as ${cut(c.ret, 14) || 'nothing'}` : `decoding raised ${c.exc || 'nothing, and gave nothing'}` });
  }
  const judge = (n, list, text) => { const bad = list.find((x) => !x.ok); return { n, ok: bad ? false : list.length ? true : null, text: bad ? bad.text : text }; };
  return [
    judge(1, longest, 'each match is the longest there is'),
    judge(2, inWindow, 'no match leaves the window'),
    judge(3, spelled, 'the tuples spell out the text'),
    judge(4, backs, 'decoding gives the text back'),
  ];
}

// The strip: a cell per text, and per decode by itself (Q5).
function stripOf(F, now, i) {
  return F.items.map((x) => {
    const { encode: e, decode: d } = x, first = e || d, over = (e ? e.end : -1) < i && (!d || d.end < i);
    const bad = (e && !e.long && (!e.whole || e.tuples.some((t) => t.l < t.best))) || (d && !d.long && !d.ok);
    const state = x === now && !(over && d && !e) ? 'now' : first.start > i ? 'wait' : bad ? 'bad' : over ? 'taken' : 'wait', open = state === 'now' || state === 'wait';
    const text = e ? quoted(e.text, 12) : d.bad >= 0 ? tupleText(d.tuples[d.bad]) : plural(d.tuples.length, 'tuple');
    const sub = e ? (open && e.W !== null ? `window ${e.W}` : e.long ? 'too long' : plural(e.tuples.length, 'tuple')) : open ? 'decode' : d.ok ? 'decoded' : d.exc ? 'rejected' : 'wrong';
    return { text, sub, state, step: first.first, title: `${titleOf(first)}${e && e.W !== null ? `, search window ${e.W}` : ''}` };
  });
}

// The two stages of an item, to jump to (Q5).
const stagesOf = (item, c, i) => ['encode', 'decode'].filter((k) => item[k]).map((k) => ({ name: k, step: item[k].first, state: item[k] === c && i <= c.end && i >= c.first ? 'now' : item[k].end < i ? 'done' : 'todo' }));

// The bits of all the tuples, against a code of a fixed length (Q4).
function totals(c) {
  const each = Math.max(1, Math.ceil(Math.log2(c.codes.size || 1)));
  return { own: c.tuples.reduce((n, t) => n + countBits(bitsOf(t, c.codes)), 0), each, fixed: each * c.T.length, ascii: c.T.every((x) => x.charCodeAt(0) < 128) ? 8 * c.T.length : 0 };
}

// The table: a row per tuple, with the text it stands for and its bits (Q4).
function tableOf(F, at, i, x) {
  const { c, item, phase } = at, e = item.encode, d = c.kind === 'decode' && phase !== 'before' ? x.d : null;
  if (phase === 'before' && c.kind === 'encode') return { rows: [], total: null };
  const shownRows = c.kind === 'encode' ? c.tuples.filter((t) => t.at <= i) : c.tuples;
  const rows = shownRows.map((t) => {
    const mine = e && !e.long ? e.tuples[t.k] : null, T = mine ? e.T : d ? d.T.slice(0, t.to) : [], bits = mine ? bitsOf(mine, e.codes) : null;
    const hand = d ? !!d.t && d.t.k === t.k : c.kind === 'encode' && t.at === i;
    return {
      k: t.k, o: t.o, l: t.l, c: t.c ? `'${shown(t.c)}'` : "''", copy: T.slice(t.from, t.mid).map(shown).join(''), next: t.c && T.length > t.mid ? shown(t.c) : '',
      bits, n: bits ? countBits(bits) : null, step: c.kind === 'encode' ? t.at : Math.min(t.a, F.end), tag: hand ? (d && d.bad ? 'ghost' : c.kind === 'encode' ? 'write' : 'read') : '',
    };
  });
  return { rows, total: e && e.whole && (c.kind === 'decode' || i >= c.end) && e.T.length ? totals(e).own : null };
}

// The text as an encode has it: what is behind, the two parts of the window, the match.
function encodePicture(F, c, e, i) {
  const { T } = c, { t, pos, y } = e, w = Math.min(c.W ?? Infinity, pos), look = Math.min(c.L ?? Infinity, T.length - pos), show = !!t && (e.found || e.wrote);
  const cmp = y && !y.ended && y.vals.some((v) => v.i <= i) && t.from + y.n < T.length ? t.from + y.n : -1;   // the character being compared
  const cells = T.map((ch, k) => ({
    ch: shown(ch), look: show && k >= t.from && k < t.mid ? 'copy' : show && t.c && k === t.mid ? 'next' : t && k >= pos + look ? 'rest' : 'in', mark: k === cmp || (cmp >= 0 && k === cmp - y.o),
  }));
  // The rows: every try, or the longest of them.
  const best = bestOf(F, e.tries, t), keep = new Set([...e.tries].sort((a, b) => (b === e.tries.at(-1)) - (a === e.tries.at(-1)) || b.n - a.n).slice(0, MAX_TRIES));
  const rows = e.tries.filter((x) => keep.has(x)).map((x) => {
    const { o, n, ended } = x, from = pos - o, miss = ended && n < look && pos + n < T.length && T[from + n] !== T[pos + n];
    return {
      o, from, n, ended, side: pos + look, best: x === best, isNow: x === e.tries.at(-1) && !!y, isNew: x.i === i, step: x.i,
      cells: T.slice(pos, pos + look).map((ch, k) => ({ ch: shown(ch), look: k < n ? 'copy' : miss && k === n ? 'miss' : !ended && k === n && cmp >= 0 ? 'cmp' : 'faint' })),
    };
  });
  return {
    cells, blocks: e.done.map((x) => ({ from: x.from, to: Math.min(x.to, T.length), step: x.at, text: tupleText(x) })).filter((b) => b.to > b.from), rows, others: e.tries.length - keep.size, ask: -1, arcs: [],
    win: t ? [pos - w, pos] : null, ahead: t ? [pos, pos + look] : null, arrow: show && t.l && t.o <= t.from ? { from: t.from, to: t.from - t.o, bad: !t.good } : null, under: 0,
  };
}

// The text as a decode has it: what is written, and where the tuple in hand copies from.
function decodePicture(c, d, i) {
  const { T, t, n } = d, start = t ? t.from - t.o : 0, wrong = d.bad || d.lost >= 0;
  const cells = T.map((ch, k) => ({ ch: shown(ch), look: d.lost >= 0 && k >= d.lost ? 'bad' : t && k >= t.from && k < t.mid ? 'copy' : t && k === t.mid ? 'next' : 'in', mark: false }));
  const copied = t ? Math.min(n, t.l) : 0, todo = !!t && n < t.l && !d.just && !d.bad;
  const arcs = Array.from({ length: t && !d.bad ? copied + (todo ? 1 : 0) : 0 }, (_, k) => ({ from: start + k, to: t.from + k, own: k >= t.o, now: k === copied - 1 && d.just, next: k === copied }));
  if (todo && cells[start + copied]) cells[start + copied].mark = true;
  return {
    cells, blocks: c.tuples.filter((x) => x.to <= T.length && x.to > x.from && (!t || x.k < t.k) && d.lost < 0).map((x) => ({ from: x.from, to: x.to, step: Math.min(x.a, c.end), text: tupleText(x) })),
    rows: [], others: 0, arcs: wrong ? [] : arcs, win: null, ahead: null,
    ask: t && T.length < t.to && !(d.just && T.length >= t.to) ? T.length : -1, askBad: d.bad, arrow: t && t.l && t.o <= t.from && t.o >= 1 ? { from: t.from, to: start, bad: false } : t && d.bad ? { from: t.from, to: Math.max(-2, start), bad: true } : null,
    under: d.bad && start < 0 ? Math.max(-2, start) : 0,   // boxes before the first one
  };
}

// The tuple in hand (Q8): while an encode searches, the best one so far.
function handOf(F, c, x) {
  const { e, d } = x, t = (e || d || {}).t;
  if (!t) return null;
  if (d) return { o: t.o, l: t.l, c: t.c ? `'${shown(t.c)}'` : "''", state: d.bad ? 'bad' : 'known', name: `tuple ${t.k + 1} of ${c.tuples.length}` };
  if (e.found) return { o: t.o, l: t.l, c: t.c ? `'${shown(t.c)}'` : "''", state: e.wrote ? 'known' : 'found', name: e.wrote ? `tuple ${t.k + 1}` : 'longest match' };
  const best = bestOf(F, e.tries, t);
  return { o: best ? best.o : 0, l: best ? best.len : 0, c: '?', state: 'search', name: 'best so far' };
}

export function frameAt(F, i) {
  const at = placeOf(F, i), { c, item, phase } = at, x = { e: null, d: null }, hide = c.long || (F.more && i >= F.more.first - 1);
  // Until a decode starts, the text stays as it was encoded.
  const shows = phase === 'before' && c.kind === 'decode' && F.work[F.work.indexOf(c) - 1] === item.encode ? item.encode : c;
  if (!hide && shows && !shows.long && (phase !== 'before' || shows.kind === 'encode')) x[shows.kind === 'encode' ? 'e' : 'd'] = shows.kind === 'encode' ? encodeAt(shows, i) : decodeAt(shows, i);
  if (phase === 'before' && x.e && shows === c) Object.assign(x.e, { t: null, pos: 0, done: [] });
  const size = item.encode || { W: null, L: null }, ended = item.encode && item.encode.whole && item.encode.T.length && i >= item.encode.end;
  const sum = ended && !hide ? totals(item.encode) : null, n = c.kind === 'encode' ? [...c.text].length : 0;
  return {
    phase, kind: c.kind, title: esc(titleOf(c)), caption: caption(F, at, i, x), rules: rulesOf(F, i), banner: bannerOf(F, i), strip: { label: 'texts', cells: stripOf(F, item, i) }, rows: [],
    stages: stagesOf(item, c, i), fit: F.fit, W: size.W, L: size.L, hand: x.e || x.d ? handOf(F, c, x) : null, table: hide ? { rows: [], total: null } : tableOf(F, at, i, x),
    picture: x.e ? encodePicture(F, shows, x.e, i) : x.d ? decodePicture(c, x.d, i) : null,
    bars: sum ? [{ name: 'LZ77', bits: sum.own }, { name: 'fixed', bits: sum.fixed }, ...(sum.ascii ? [{ name: 'ASCII', bits: sum.ascii }] : [])] : null, each: sum ? sum.each : 0,
    done: x.e ? (x.e.done.length ? x.e.done.at(-1).to : 0) : x.d ? x.d.read : 0, of: c.kind === 'encode' ? n : c.tuples.length, made: x.e ? x.e.done.length : x.d ? x.d.T.length : 0,
  };
}
