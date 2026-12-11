/* ═══════════════ Elias omega facts (pure — no DOM, no state) ═══════════════
   2026-12-11 Elias omega design. The codewords are the lecture's (FIT3155 week 5, slides
   21 to 30): the components … L3 L2 L1 N, where each L is the length of the component
   after it, minus 1, with its first bit changed from 1 to 0.

   analyse() tells what a function does by what it takes and gives, not by name (Q6):
     encode   takes a number, gives bits that end with the number in binary
     decode   takes bits, gives the numbers in them
   Each outermost call of one is an item: a cell of the strip (Q4).

   Inside a call, no variable is looked for by name either. eventsOf() lists every change
   of every variable, and a component is on show from the step where one holds it:
     an encode  the codeword is the variable that grows at the front (growth). What grew
                by how much gives the components, right or wrong.
     a decode   the components are the lecture's (parse); the trace tells when each one was
                read. A program that gets other numbers is followed until it does. */

import { codeLines, defsOf } from '../kits/sortFacts.js';
import { same, plural } from '../kits/traceKit.js';
import { callsOf, inside, isBits, esc, bold, warn, cut, cap, listOf, bannerOf } from './callKit.js';

export const NEEDS = 'No Elias omega code found — needs a function that takes a number and gives its codeword, or one that takes bits and gives the numbers, in the lecture\'s form: 561 is 0 01 0001 1000110001.';
const MAX_BITS = 32, MAX_STREAM = 200, MAX_CODE = 64, MAX_ITEMS = 40, MAX_ROWS = 7;   // what is drawn (Q7)

/* ---------- the code ---------- */

// Any code with a function may be it: the trace tells.
export const scan = (code) => (defsOf(codeLines(code)).length ? {} : null);

/* ---------- what is right ---------- */

const binary = (n) => n.toString(2);
const unflip = (bits) => `1${bits.slice(1)}`;   // a length, before its first bit became 0
const valueOf = (bits) => parseInt(unflip(bits), 2);

// The components of a number's codeword, from N to the front (slide 23).
function partsOf(n) {
  const parts = [binary(n)];
  while (parts.at(-1).length > 1) parts.push(`0${binary(parts.at(-1).length - 1).slice(1)}`);
  return parts;
}
const codeOf = (n) => partsOf(n).reverse().join('');
// Is N at the end of a codeword, even if its first bit was flipped by mistake?
const endsWithN = (code, n) => code.endsWith(binary(n)) || code.endsWith(`0${binary(n).slice(1)}`);

// What a stream of codewords holds (slide 29). comps: every component, the last one cut
// short if the bits run out; words: where each codeword is, and its number.
export function parse(bits) {
  const P = { comps: [], words: [], numbers: [], bad: bits.search(/[^01]/), cut: false };
  let pos = 0, len = 1, start = 0;
  while (P.bad < 0 && (pos < bits.length || len > 1)) {
    const text = bits.slice(pos, pos + len), comp = { from: pos, to: pos + len, bits: text, word: P.words.length, isN: text[0] === '1', cut: text.length < len };
    P.comps.push(comp);
    if (comp.cut) { P.cut = true; break; }
    pos += len;
    comp.value = valueOf(text);
    len = comp.isN ? 1 : comp.value + 1;
    if (!comp.isN) continue;
    P.words.push({ from: start, to: pos, n: comp.value });
    P.numbers.push(comp.value);
    start = pos;
  }
  return P;
}

// The form in other books, which is not the lecture's: no bit is flipped, and a codeword
// ends with a 0. It is told apart and not drawn (Q6).
function standardParts(n) {
  const parts = ['0'];
  for (let k = n; k > 1; k = binary(k).length - 1) parts.unshift(binary(k));
  return parts;
}
function standardParse(bits) {
  const numbers = [];
  let n = 1, pos = 0;
  while (pos < bits.length) {
    const len = bits[pos] === '0' ? 1 : n + 1, text = bits.slice(pos, pos + len);
    if (text.length < len) return null;
    if (text === '0') numbers.push(n);
    n = text === '0' ? 1 : parseInt(text, 2);
    pos += len;
  }
  return n === 1 ? numbers : null;
}

/* ---------- the trace ---------- */

const numberArg = (c) => Object.values(c.args).find((x) => typeof x === 'number');
const textArg = (c) => Object.values(c.args).find((x) => typeof x === 'string');
// The numbers a decode gave: one, a list, or one in a tuple with where the next one starts.
const numbersIn = (x) => (Number.isInteger(x) ? [x] : !Array.isArray(x) ? null : x[0] === '(tuple)' ? numbersIn(x[1]) : x.every(Number.isInteger) ? x : null);
const gotIt = (numbers, got) => same(numbers, got) || (got.length === 1 && got[0] === numbers[0]);

// Every change of a variable in a call and in the calls it makes, in order. What a frame
// starts with is not a change, for it may be an outer variable; but an argument is.
function eventsOf(F, c) {
  const out = [], frames = new Map();
  for (let i = c.first; i <= Math.min(c.end, F.steps.length - 1); i++) {
    const st = F.steps[i], top = (st.stack || []).at(-1);
    if (!top) continue;
    const isNew = !frames.has(top.id), was = frames.get(top.id) || new Map();
    frames.set(top.id, was);
    for (const [name, value] of Object.entries(st.locals || {})) {
      const text = JSON.stringify(value);
      if (was.get(name) === text) continue;
      was.set(name, text);
      if (!isNew || (top.id !== c.id && name in (top.args || {}))) out.push({ i, name, value });
    }
    for (const r of st.ret || []) if (r.id !== c.id) out.push({ i, name: 'return', value: r.value });
  }
  return out;
}

// The values of the variable that the codeword grows in: each ends with the one before,
// and the last one is the codeword. It may be a list of strings, in either order.
function growth(ev, code, least) {
  const seen = new Map();
  for (const e of ev) {
    const list = Array.isArray(e.value) && e.value.every((x) => typeof x === 'string') ? e.value : null;
    (list ? [list.join(''), [...list].reverse().join('')] : [e.value]).forEach((text, k) => {
      if (!isBits(text) || text.length < least || (code && !code.endsWith(text))) return;
      const key = `${e.name} ${k}`, had = seen.get(key) || [], was = had.at(-1);
      if (!was) seen.set(key, [{ i: e.i, text }]);
      else if (text.length > was.text.length && text.endsWith(was.text)) had.push({ i: e.i, text });
    });
  }
  return [...seen.values()].filter((x) => !code || x.at(-1).text === code).sort((a, b) => b.length - a.length)[0] || [];
}

// The pieces of an encode's codeword, from N to the front, each with the steps at which:
//   sizeAt   the length it stands for is known
//   rawAt    it is in binary, its first bit still 1
//   thereAt  it is as it will be in the codeword
//   at       it joined the codeword
function readEncode(F, c) {
  const n = numberArg(c) ?? JSON.stringify(Object.values(c.args)[0]) ?? '?';
  Object.assign(c, { kind: 'encode', n, code: isBits(c.ret) ? c.ret : null, pieces: [], refused: !Number.isInteger(n) || n < 1 });
  c.long = !c.refused && (n >= 2 ** MAX_BITS || (c.code || '').length > MAX_CODE);
  c.odd = !c.refused && !c.long && !!c.code && !endsWithN(c.code, n);   // N is not at the end: no pieces to show
  if (c.refused || c.long || c.odd) return;
  const ev = eventsOf(F, c), own = binary(n).length, parts = partsOf(n), grown = growth(ev, c.code, own);
  if (c.code && c.code.length === codeOf(n).length) {
    let end = c.code.length;
    for (const p of parts) {
      const bits = c.code.slice(end - p.length, end);
      end -= p.length;
      c.pieces.push({ bits, at: (grown.find((x) => x.text.length >= c.code.length - end) || { i: c.end }).i });
    }
  } else {   // a wrong codeword, or none yet: as it grew
    let had = 0;
    for (const { i, text } of grown.length ? grown : c.code ? [{ i: c.end, text: c.code }] : []) {
      for (const len of had || text.length === own ? [text.length] : [own, text.length]) { c.pieces.push({ bits: text.slice(text.length - len, text.length - had), at: i }); had = len; }
    }
  }
  let from = c.first;
  c.pieces.forEach((p, k) => {
    const prev = c.pieces[k - 1], hit = (lo, x) => (ev.find((e) => e.i >= lo && e.i <= p.at && e.value === x) || {}).i;
    if (prev) {
      p.want = prev.bits.length - 1;
      p.sizeAt = hit(from, p.want);
      if (p.bits[0] === '0') p.rawAt = hit(p.sizeAt ?? from, unflip(p.bits));
    }
    p.thereAt = hit(p.rawAt ?? p.sizeAt ?? from, p.bits) ?? p.at;
    p.first = p.sizeAt ?? p.rawAt ?? p.thereAt;
    from = p.at < c.end ? p.at + 1 : p.first + 1;
  });
}

// When a decode read each component and knew what it was:
//   readAt   it was read
//   flipAt   its first bit was changed back to 1
//   knownAt  it was known how long the next one is, or (N) that a number is decoded
function readDecode(F, c) {
  const bits = textArg(c) ?? '', P = parse(bits);
  Object.assign(c, { kind: 'decode', bits, P, got: numbersIn(c.ret), long: bits.length > MAX_STREAM, lost: null });
  if (c.long) return;
  const ev = eventsOf(F, c), whole = P.comps.filter((x) => !x.cut), end = Math.min(c.end, F.steps.length - 1);
  // The variable that goes through these values, as far as it does.
  const follow = (fits, values, from = 0) => {
    const byName = new Map();
    for (const e of ev) {
      if (!fits(e.value) || e.i < from) continue;
      const at = byName.get(e.name) || [];
      if (at.length < values.length && same(e.value, values[at.length])) at.push(e.i);
      byName.set(e.name, at);
    }
    const [name, at] = [...byName].sort((a, b) => b[1].length - a[1].length || (a[1].at(-1) || 0) - (b[1].at(-1) || 0))[0] || [null, []];
    return { name, at };
  };
  const list = follow(Array.isArray, P.words.map((w, k) => P.numbers.slice(0, k + 1)));
  const text = follow((x) => typeof x === 'string', whole.map((x) => x.bits));
  // How many bits are read: not before there is a component.
  let pos = follow(Number.isInteger, whole.map((x) => x.to), text.at[0]);
  if (pos.at.length < whole.length / 2) pos = { name: null, at: [] };

  let t = c.first;
  whole.forEach((x, j) => {
    const by = pos.at[j], seen = pos.name ? (ev.find((e) => e.i > t && e.i <= (by ?? end) && e.value === x.bits) || {}).i : text.at[j];
    x.readAt = seen ?? by;
    t = x.readAt ?? t;
  });
  // One that no variable ever held shows with the next one, or with the number it makes,
  // or at the end. One that the program never got to is not read.
  const gave = c.got && gotIt(P.numbers, c.got) ? c.got.length : 0;
  for (let j = whole.length - 1; j >= 0; j--) {
    const x = whole[j];
    if (x.word >= gave && gave && !P.cut) x.readAt = Infinity;
    x.readAt ??= Math.min((whole[j + 1] || { readAt: Infinity }).readAt, (x.isN && list.at[x.word]) || Infinity, x.word < gave ? end : Infinity);
  }
  whole.forEach((x, j) => {
    const until = (whole[j + 1] || { readAt: end }).readAt, hit = (v) => (ev.find((e) => e.i >= x.readAt && e.i <= until && e.name !== pos.name && e.value === v) || {}).i;
    if (x.isN) x.knownAt = list.at[x.word] ?? hit(x.value) ?? x.readAt;
    else { x.flipAt = hit(unflip(x.bits)); x.knownAt = hit(x.value + 1) ?? hit(x.value); }
  });
  // A number that is not in the stream: from there on it is not decoding it.
  const off = ev.find((e) => Array.isArray(e.value) && e.value.length && e.value.every(Number.isInteger) && !same(e.value, P.numbers.slice(0, e.value.length)));
  if (off && !P.cut && P.bad < 0) { const k = off.value.findIndex((x, j) => x !== P.numbers[j]); c.lost = { i: off.i, word: k, n: off.value[k] }; }
}

// The functions that encode and decode, told by their calls.
function kindsOf(F) {
  const byFn = new Map(), out = new Map();
  for (const c of F.calls) if (!(c.up && c.up.fn === c.fn)) byFn.set(c.fn, [...(byFn.get(c.fn) || []), c]);
  let standard = null;
  for (const [fn, calls] of byFn) {
    const good = calls.filter((c) => Number.isInteger(numberArg(c)) && numberArg(c) >= 1 && isBits(c.ret)), open = calls.find((c) => numberArg(c) > 1 && c.ret === undefined && !c.exc);
    const holds = (c) => endsWithN(c.ret, numberArg(c)) || c.ret.startsWith(binary(numberArg(c)));
    if (good.length && good.every((c) => c.ret === standardParts(numberArg(c)).join(''))) standard ??= Math.max(...good.map(numberArg));
    else if (good.length && good.every(holds) && (good.some((c) => c.ret.length > binary(numberArg(c)).length) || good.every((c) => c.ret === codeOf(numberArg(c))))) out.set(fn, 'encode');
    else if (open && growth(eventsOf(F, open), null, binary(numberArg(open)).length).length > 1) out.set(fn, 'encode');
  }
  const codes = F.calls.filter((c) => out.get(c.fn) === 'encode' && isBits(c.ret)).map((c) => c.ret), streams = new Set([...codes, codes.join('')]);
  for (const [fn, calls] of byFn) {
    if (out.has(fn)) continue;
    const given = calls.filter((c) => textArg(c) !== undefined), good = given.filter((c) => numbersIn(c.ret));
    const right = good.some((c) => isBits(textArg(c)) && gotIt(parse(textArg(c)).numbers, numbersIn(c.ret)));
    const other = good.find((c) => isBits(textArg(c)) && same(standardParse(textArg(c)), numbersIn(c.ret)));
    if (right || (good.length ? out.size && good.some((c) => streams.has(textArg(c))) : given.length && given.every((c) => c.exc) && /decod/i.test(fn))) out.set(fn, 'decode');
    else if (other) standard ??= Math.max(1, ...numbersIn(other.ret));
  }
  return { kinds: out, standard };
}

export function analyse(steps) {
  const F = { steps, calls: callsOf(steps), items: [], rows: 0, standard: null };
  const { kinds, standard } = kindsOf(F);
  if (!kinds.size && standard === null) return null;
  if (!kinds.size) {
    // Its own largest number, unless the two forms would be hard to compare.
    Object.assign(F, { standard: standard > 1 && standard < 2 ** MAX_BITS ? standard : 561, first: F.calls[0].first });
    return F;
  }
  for (const c of F.calls) {
    const kind = kinds.get(c.fn);
    if (!kind || F.items.some((x) => inside(c, x))) continue;
    (kind === 'encode' ? readEncode : readDecode)(F, c);
    F.items.push(c);
  }
  F.items.sort((x, y) => x.first - y.first);
  F.items.forEach((c, k) => { c.start = k && F.items[k - 1].end >= c.first - 1 ? c.first : Math.max(0, c.first - 1); });
  F.more = F.items[MAX_ITEMS] || null;
  F.items.length = Math.min(F.items.length, MAX_ITEMS);
  F.encodes = F.items.filter((x) => x.kind === 'encode' && x.code && !x.refused && !x.long);
  for (const c of F.items) {
    const last = F.items.filter((x) => x.kind === 'decode' && x.first < c.first).pop();
    c.group = F.encodes.filter((x) => x.first <= c.first && (!last || x.first > last.first));   // what made the stream
    if (c.kind !== 'decode') continue;
    const before = F.encodes.filter((x) => x.first < c.first), all = (xs) => xs.map((x) => x.code).join('') === c.bits && xs.length > 0;
    const from = [before, c.group].find(all) || before.filter((x) => x.code === c.bits).slice(-1);
    c.source = from.length ? from.map((x) => x.n) : null;
  }
  F.first = F.items[0].first;
  F.fit = fitOf(F);
  return F;
}

// The room the largest view of the trace needs: bits in the longest codeword and in the
// longest component, rows, lines of the stream, rows of the table.
function fitOf(F) {
  const most = (xs) => Math.max(0, ...xs), shown = F.items.filter((x) => !x.long);
  const enc = shown.filter((x) => x.kind === 'encode'), dec = shown.filter((x) => x.kind === 'decode');
  const inWord = (P) => [...P.words.keys(), P.words.length].map((k) => P.comps.filter((x) => x.word === k).length);
  return {
    code: most(enc.map((x) => x.pieces.reduce((n, p) => n + p.bits.length, 0))), parts: most(enc.map((x) => x.pieces.length)),
    comp: most(dec.flatMap((x) => x.P.comps.map((y) => Math.min(y.to - y.from, MAX_BITS)))), rows: Math.min(MAX_ROWS, most([1, ...enc.map((x) => x.pieces.length), ...dec.flatMap((x) => inWord(x.P))])),
    stream: most([...dec.map((x) => x.bits.length + missing(x)), ...shown.map((x) => x.group.reduce((n, y) => n + y.code.length, 0)).filter((n) => n <= MAX_STREAM)]),
    words: most([...dec.map((x) => x.P.words.length), ...shown.map((x) => x.group.length)]), table: F.encodes.length, encodes: enc.length > 0, decodes: dec.length > 0,
  };
}

// How many bits a stream that is cut off would still need; only a few of them are drawn.
const missing = (c) => (c.P.cut ? Math.min(8, c.P.comps.at(-1).to - c.bits.length) : 0);

/* ---------- where step i is ---------- */

function placeOf(F, i) {
  const item = [...F.items].reverse().find((x) => x.start <= i) || F.items[0];
  return { item, phase: i < item.first ? 'before' : i <= item.end ? item.kind : 'done' };
}

const nameOf = (k) => (k ? `L${k}` : 'N');

// Where an encode is: the pieces on show, each with its state, and how many have joined.
function encodeAt(c, i) {
  const on = c.pieces.filter((p) => p.first <= i).map((p, k) => ({
    ...p, k, name: nameOf(k), state: i >= p.at ? 'joined' : i >= p.thereAt ? 'there' : i >= p.rawAt ? 'raw' : 'size',
    isNew: i === p.first, justRaw: i === p.rawAt, justThere: i === p.thereAt, justJoined: i === p.at,
  }));
  return { on, joined: on.filter((p) => p.state === 'joined'), ended: i >= c.end };
}

// Where a decode is. cur: the component in hand; next: the one to read next, once the
// program knows how long it is; done: how many numbers it has.
function decodeAt(c, i) {
  const { comps, words } = c.P, t = c.lost ? Math.min(i, c.lost.i) : i, ended = i >= c.end;
  const read = comps.filter((x) => x.readAt <= t), cur = read.at(-1) || null, then = comps[read.length] || null;
  const next = then && (!cur || (cur.isN ? cur.knownAt < t : cur.knownAt <= t)) ? then : null;
  return { t, read, cur, next, done: words.filter((w, k) => comps.some((x) => x.word === k && x.isN && x.knownAt <= t)).length, ended, lost: !!c.lost && i >= c.lost.i };
}

/* ---------- the words ---------- */

const codeText = (c) => (c.odd ? c.code : spaced(c.pieces));
const spaced = (pieces) => pieces.map((p) => p.bits).reverse().join(' ');
const brief = (t) => `"${esc(cut(t, 24))}"`;
const raises = (c) => (c.exc ? ` It raises ${bold(c.exc)}.` : '');
const titleOf = (c) => (c.kind === 'encode' ? `encode ${esc(c.n)}` : c.bits.length > 16 ? `decode ${c.bits.length} bits` : `decode ${brief(c.bits)}`);

// What is wrong with a length component: what it says, or its first bit.
function wrongOf(p) {
  if (p.bits[0] === '1') return `its first bit is still 1, so the decoder would take it for N.`;
  return valueOf(p.bits) !== p.want ? `${p.bits} says ${valueOf(p.bits)}, so the decoder would read ${plural(valueOf(p.bits) + 1, 'bit')}, not ${p.want + 1}.` : '';
}

function encodeText(F, c, e, i) {
  const last = e.on.at(-1), below = e.on.at(-2);
  if (c.refused) return refusedText(c);
  if (c.long) return longText(c);
  if (e.ended && c.code) return `The codeword of ${bold(c.n)} is ${bold(codeText(c))}: ${plural(c.code.length, 'bit')}.${wrongCode(c)}`;
  if (!last) return `${bold(`Encode ${c.n}`)}. First, write it in binary, with no 0s in front.`;
  if (e.on.length > MAX_ROWS) return `The lengths never get down to one bit, so the codeword never ends.${warn('Rule 1 says what is wrong.')}`;
  const { k, name, bits, want, state } = last, len = bits.length, prev = k === 1 ? 'N' : nameOf(k - 1);
  if (!k && (last.isNew || state !== 'joined')) return `${c.n} in binary is ${bold(bits)}. No 0s are in front, so N always ${bold('starts with 1')}.`;
  if (state === 'size') return `${name} is the length of ${prev}, minus 1: ${below.bits.length} − 1 = ${bold(want)}.`;
  if (state === 'raw') return `${want} in binary is ${bold(unflip(bits))}. It starts with 1, so it looks like N.`;
  if (state === 'there') {
    if (bits[0] === '1') return `${name} is ${bold(bits)}.`;
    const as = F.encodes.some((x) => x.n === want && x.first < c.first) && want > 1 ? ` (The number ${want} was ${binary(want)}.)` : '';
    return `${len > 1 ? 'Flip its first bit to 0:' : 'Flip it to'} ${bold(bits)}. Now the decoder can tell that it is ${bold('a length, not N')}.${as}`;
  }
  const bad = k ? wrongOf(last) : '';
  if (k && last.justJoined) return `${bold(bits)} goes in front: the codeword so far is ${bold(spaced(e.joined))}.${bad ? warn(`But ${bad}`) : ''}`;
  if (len > 1) return `${name} is ${plural(len, 'bit')} long. ${k ? 'The decoder must know that too' : 'The decoder must know that before it gets there'}, so put ${k ? 'its' : 'the'} length in front.`;
  return k ? `${name} is only one bit long, so ${bold('stop')}: the decoder always starts by reading one bit.` : `${bold(1)} is only one bit long, so it needs no length in front: it is the whole codeword.`;
}
const wrongCode = (c) => (c.code === codeOf(c.n) ? '' : warn(`But it should be ${partsOf(c.n).reverse().join(' ')}.`));
const refusedText = (c) => `${bold(c.n)} has no codeword${c.n === 0 ? ': N must start with 1, and 0 has no 1. To encode numbers from 0 on, encode n + 1' : ', only the numbers 1, 2, 3, … have'}.${c.code ? warn(`But the program gave ${c.code}.`) : raises(c)}`;
const longText = (c) => (c.kind === 'encode' ? `This number is not drawn: at most ${MAX_BITS} bits fit.` : `These bits are not drawn: there are ${c.bits.length}, and at most ${MAX_STREAM} fit.`);

function encodedText(F, c) {
  if (c.refused) return refusedText(c);
  if (c.long) return longText(c);
  if (!c.code) return `The encoding of ${c.n} never ended.`;
  const prev = F.items[F.items.indexOf(c) - 1], more = c.code.length - ((prev && prev.code) || '').length;
  const jump = prev && prev.kind === 'encode' && prev.n === c.n - 1 && prev.pieces.length < c.pieces.length && more > 1 && c.n > 2;
  return `${bold(c.n)} takes ${bold(plural(c.code.length, 'bit'))}${jump ? `: ${more} more than ${prev.n}, since one more length is needed` : ''}.${wrongCode(c)}`;
}

const flipBack = (x) => (x.bits.length === 1 ? `Flip it back to ${bold(1)}` : `Flip its first bit back to 1: ${unflip(x.bits)} is ${bold(x.value)}`);
function decodeText(c, d, i) {
  if (c.long) return longText(c);
  const { P } = c, { cur, next } = d;
  if (P.bad >= 0) return `${bold(c.bits[P.bad])} is not a bit, so nothing is decoded.${d.ended ? raises(c) : ''}`;
  if (!P.comps.length) return 'There are no bits, so there are no numbers.';
  if (i === c.first) return `${bold('Decode')} ${plural(c.bits.length, 'bit')}. The decoder gets ${bold('only the bits')}: it must find where each codeword ends by itself.`;
  if (d.lost) return `The program got ${bold(c.lost.n)}.${warn(c.lost.word < P.words.length ? `But the codeword ${c.bits.slice(P.words[c.lost.word].from, P.words[c.lost.word].to)} is ${P.words[c.lost.word].n}.` : 'But there is no such codeword in the bits.')}`;
  if (next && next.cut) {
    const left = c.bits.length - next.from;
    return `The next component should be ${plural(next.to - next.from, 'bit')} long, but ${left ? `only ${left} ${left === 1 ? 'is' : 'are'}` : 'none are'} left: the codeword is ${bold('cut off')}.${d.ended ? raises(c) : ''}`;
  }
  if (d.ended) return decodedText(c);
  if (next && cur && !cur.isN) {
    const len = plural(next.to - next.from, 'bit');
    return i > cur.knownAt ? `So read the next ${bold(len)}.` : `${flipBack(cur)}. Add the 1 that was taken off: the next component is ${bold(`${len} long`)}.`;
  }
  if (next) return `${cur ? 'A new codeword starts here. Its' : 'The'} first component is always one bit long, so read ${bold('1 bit')}.`;
  if (!cur.isN) return cur.flipAt <= i ? `${flipBack(cur)}.` : `${bold(cur.bits)} starts with 0, so it is ${bold('a length')}.`;
  if (cur.knownAt > i || cur.readAt === i) return `${bold(cur.bits)} starts with 1, so it is ${bold(`N = ${cur.value}`)}. The codeword ends here.`;
  return `${plural(d.done, 'number')} decoded: ${P.numbers.slice(0, d.done).join(', ')}.${P.comps.indexOf(cur) === P.comps.length - 1 ? ' No bits are left.' : ''}`;
}

function decodedText(c) {
  const { P } = c;
  if (c.exc || !c.got) return `${brief(c.bits)} is ${bold('rejected')}${P.bad >= 0 ? `: ${bold(c.bits[P.bad])} is not a bit` : P.cut ? ': it ends in the middle of a codeword' : `: ${c.exc || 'no numbers came back'}`}.`;
  const want = c.source || P.numbers, got = `Decoded: ${c.got.length ? listOf(c.got.slice(0, 12).map(bold)) : 'no numbers'}`;
  if (P.bad >= 0 || P.cut) return `${got}.${warn('But the bits are not whole codewords, so they should be rejected.')}`;
  const left = gotIt(want, c.got) && c.got.length < want.length ? c.bits.length - P.words[0].to : 0;
  if (left) return `${got}. The ${plural(left, 'bit')} after its codeword ${left === 1 ? 'is' : 'are'} not read.`;
  return gotIt(want, c.got) ? `${got}${!c.source ? '' : want.length > 1 ? ', the same numbers that were encoded' : ', the number that was encoded'}.` : `${got}.${warn(`But the bits are ${want.slice(0, 12).join(', ')}.`)}`;
}

// After a stream of every number so far: what it took (Q3).
function totalText(F, c) {
  const { sizes } = totals(F, c.first);
  const [own, fixed] = sizes.map((x) => x.bits), len = fixed / c.source.length;
  return `${cap(plural(c.source.length, 'number'))} in ${bold(plural(own, 'bit'))}, against ${fixed} with a fixed ${plural(len, 'bit')} each${own < fixed ? '' : ': no shorter here'}. But a fixed length must be agreed on first; this works for any number.`;
}

function caption(F, at, i, x) {
  const { item, phase } = at;
  if (F.more && i >= F.more.first - 1) return `Only the first ${MAX_ITEMS} calls are drawn.`;
  if (phase === 'before') return item === F.items[0] ? `${bold('Elias omega')} gives every number from 1 on a codeword of its own, short for small numbers. First: ${titleOf(item)}.` : `Next: ${titleOf(item)}.`;
  if (phase === 'encode') return encodeText(F, item, x.e, i);
  if (phase === 'decode') return decodeText(item, x.d, i);
  if (item.kind === 'encode') return encodedText(F, item);
  if (item.long) return longText(item);
  // First what came back; then, a little later, what it took.
  return item.source && item.source.length > 1 && gotIt(item.source, item.got || []) && i > item.end + 2 && item.source.length === totals(F, item.first).rows.length ? totalText(F, item) : decodedText(item);
}

/* ---------- the frame ---------- */

// Judged as the trace goes, over the whole run: ok is null until it can be told (Q5).
function rulesOf(F, i) {
  const encodes = F.items.filter((x) => x.kind === 'encode' && !x.refused && !x.long), lens = [], firsts = [], codes = [];
  for (const c of encodes) {
    c.pieces.forEach((p, k) => {
      if (p.at > i) return;
      if (k) lens.push({ ok: valueOf(p.bits) === p.want, text: `${nameOf(k)} of ${c.n} says ${valueOf(p.bits)}, but ${nameOf(k - 1)} has ${plural(p.want + 1, 'bit')}, so it should say ${p.want}` });
      firsts.push({ ok: k ? p.bits[0] === '0' : p.bits[0] === '1', text: `${nameOf(k)} of ${c.n} is ${p.bits}, so it starts with ${p.bits[0]}` });
    });
    if (!c.code || c.end > i) continue;
    codes.push(c);
    if (c.odd) { firsts.push({ ok: false, text: `the codeword of ${c.n} is ${c.code}, but it should end with N, ${binary(c.n)}` }); continue; }
    const front = c.pieces.at(-1);
    if (front.bits.length > 1) lens.push({ ok: false, text: `the codeword of ${c.n} starts with ${front.bits}, but the decoder reads only one bit first` });
  }
  let clash = null;
  for (const a of codes) for (const b of codes) if (!clash && a.n !== b.n && b.code.startsWith(a.code)) clash = `${a.n} = ${a.code} is the start of ${b.n} = ${b.code}`;
  const kinds = new Set(codes.map((c) => c.n)).size, backs = [];
  for (const c of F.items) {
    if (c.kind !== 'decode' || c.long || c.end > i) continue;
    const broken = c.P.cut || c.P.bad >= 0;
    if (broken && !c.got && !c.source) continue;   // rejected, as it should be
    const want = c.source || c.P.numbers, ok = !!c.got && gotIt(want, c.got) && (!broken || !!c.source);
    backs.push({ ok, text: broken && c.got && !c.source ? `${cut(c.bits, 12)} is not whole codewords, but it was accepted` : c.got ? `${want.slice(0, 5).join(', ')} came back as ${c.got.slice(0, 5).join(', ') || 'nothing'}` : `decoding raised ${c.exc || 'nothing, and gave nothing'}` });
  }
  const judge = (n, list, text) => { const bad = list.find((x) => !x.ok); return { n, ok: bad ? false : list.length ? true : null, text: bad ? bad.text : text }; };
  return [
    judge(1, lens, 'a length is the next component’s, minus 1'),
    judge(2, firsts, 'lengths start with 0, N with 1'),
    { n: 3, ok: clash ? false : kinds > 1 ? true : null, text: clash || 'no codeword is the start of another' },
    judge(4, backs, 'decoding gives the numbers back'),
  ];
}

// The strip: a cell per call (Q4).
function stripOf(F, now, i) {
  return F.items.map((c) => {
    const wrong = c.kind === 'encode' ? c.refused || (c.code !== null && c.code !== codeOf(c.n)) || (!c.code && !c.long) : !c.long && (!c.got || c.P.cut || c.P.bad >= 0 || !gotIt(c.source || c.P.numbers, c.got));
    const state = c === now && i <= c.end ? 'now' : c.start > i ? 'wait' : wrong ? 'bad' : 'taken', open = state === 'now' || state === 'wait';
    const text = c.kind === 'encode' ? String(c.n) : c.bits.length > 8 ? `${c.bits.length} bits` : `"${c.bits}"`;
    const sub = open ? c.kind : c.kind === 'encode' ? (c.refused ? 'no codeword' : c.code ? plural(c.code.length, 'bit') : 'too long')
      : c.P.bad >= 0 ? 'not bits' : c.P.cut ? 'cut off' : c.got ? (c.got.length === 1 ? `is ${c.got[0]}` : plural(c.got.length, 'number')) : 'rejected';
    return { text, sub, state, step: c.first, title: `${c.kind} ${text.replace(/"/g, '')}` };
  });
}

// The stream, on top all the time (Q8). cells: { b, look }; words: the codewords with a
// border, { from, to, n }; frame: the bits being read, { from, to, tag, bad }.
function streamOf(F, at, i, x) {
  const { item, phase } = at, out = { cells: [], words: [], frame: null };
  if (item.kind === 'encode') {
    for (const c of item.group.filter((y) => y.end <= i)) {
      const from = out.cells.length;
      for (const [k, p] of [...c.pieces.entries()].reverse()) for (const b of p.bits) out.cells.push({ b, look: k ? 'L' : 'N' });
      if (c.odd) out.cells.push(...bitsOf(c.code, 'rest'));
      out.words.push({ from, to: out.cells.length, n: c.n, step: c.first });
    }
    return out.cells.length > MAX_STREAM ? { cells: [], words: [], frame: null } : out;
  }
  out.cells = [...item.bits].map((b, k) => ({ b, look: k === item.P.bad && phase !== 'before' ? 'bad' : 'rest' }));
  if (!x.d) return out;
  const { d } = x, { comps, words } = item.P;
  for (const c of d.read) for (let k = c.from; k < c.to; k++) out.cells[k].look = c.isN ? 'N' : 'L';
  out.words = words.slice(0, d.done);
  const now = d.ended && !(d.next && d.next.cut) ? null : d.next || d.cur;
  if (!now || d.lost) return out;
  if (now === d.cur) for (let k = now.from; k < now.to; k++) out.cells[k].look = 'cur';
  for (let k = 0; now.cut && k < missing(item); k++) out.cells.push({ b: '', look: 'miss' });
  out.frame = { from: now.from, to: Math.min(now.to, out.cells.length), tag: `read ${plural(now.to - now.from, 'bit')}`, bad: now.cut };
  return out;
}

const bitsOf = (bits, look, first) => [...bits].map((b, k) => ({ b, look: !k && first ? first : look }));

// The rows of an encode: N, then each length under what it measures (Q1).
function encodeRows(c, e) {
  return e.on.slice(0, MAX_ROWS).map((p) => {
    const raw = p.state === 'raw', known = p.state === 'joined' || p.state === 'there', flip = p.k && (raw || p.state === 'there') && p.bits[0] === '0';
    const wrong = p.k && p.state === 'joined' && wrongOf(p), len = p.bits.length;
    return {
      name: p.name, sum: p.k ? `${p.want + 1} − 1 = ${p.want}` : `${c.n}`, isNew: p.isNew, flips: flip && p.justThere,
      bits: known ? bitsOf(p.bits, p.k ? 'L' : 'N', flip ? 'cur' : wrong && p.bits[0] === '1' ? 'bad' : null) : raw ? bitsOf(unflip(p.bits), 'L', 'cur') : [],
      note: wrong ? 'wrong' : !known ? '' : `${plural(len, 'bit')}${len === 1 && p.state === 'joined' ? ': stop' : ''}`, bad: !!wrong,
    };
  });
}

// The rows of a decode: the components of the codeword in hand, in the order they are
// read (Q10).
function decodeRows(c, d) {
  const { next, cur, t } = d, word = next && !d.ended ? next.word : cur ? cur.word : -1;
  if (d.lost && !cur) return [];
  return [...d.read.filter((x) => x.word === word), ...(next && next.word === word ? [next] : [])].map((x) => {
    const len = x.to - x.from, name = `read ${plural(len, 'bit')}`;
    if (x === next) return { name, sum: '', bits: x.cut ? [...bitsOf(x.bits, 'cur'), ...Array(missing(c)).fill({ b: '', look: 'miss' })] : [], note: x.cut ? `only ${c.bits.length - x.from} left` : '', bad: x.cut, isNew: cur ? cur.knownAt === t : false, flips: false };
    const base = { name, sum: '', bits: bitsOf(x.bits, x === cur && !next && !d.ended && x.knownAt > t ? 'cur' : x.isN ? 'N' : 'L'), bad: false, isNew: x === cur && x.readAt === t, flips: false };
    if (x.isN) return { ...base, note: `starts with 1: N = ${x.value}` };
    const known = x.knownAt <= t || x !== cur;
    return { ...base, note: known ? `flip → ${unflip(x.bits)} = ${x.value}, so read ${x.value} + 1 = ${x.value + 1} bits` : x.flipAt <= t ? `flip → ${unflip(x.bits)} = ${x.value}` : 'starts with 0: a length' };
  });
}

// The table and the two sizes: every number encoded by step i (Q3).
function totals(F, i) {
  const rows = F.encodes.filter((c) => c.first <= i), done = rows.filter((c) => c.end <= i);
  const own = done.reduce((n, c) => n + c.code.length, 0), len = done.length ? binary(Math.max(...done.map((c) => c.n))).length : 0;
  return { rows, own, sizes: done.length ? [{ name: 'Elias omega', bits: own }, { name: 'fixed length', bits: len * done.length }] : null, len };
}
function tableOf(F, at, i, x) {
  const { rows, own } = totals(F, i), { item } = at;
  // While a decode has N in hand: the row of its number.
  const got = x.d && !x.d.next && !x.d.ended && !x.d.lost && x.d.cur && x.d.cur.isN && item.source ? x.d.cur : null;
  return {
    own, rows: rows.map((c, k) => {
      const on = encodeAt(c, i).joined, tag = (c === item && i <= c.end) || (got && k === got.word && c.n === got.value) ? 'now' : '';
      const parts = on.map((p) => ({ bits: p.bits, look: p.k ? 'L' : 'N', value: p.k ? p.want : c.n })).reverse();
      return { n: c.n, parts, bits: c.end <= i ? c.code.length : null, step: c.first, tag };
    }),
  };
}

export function frameAt(F, i) {
  if (F.standard !== null) {
    return {
      phase: 'standard', title: 'Elias omega', caption: `This code makes the ${bold('standard')} form of Elias omega, not the lecture's, so it is not drawn.`, rules: null, banner: bannerOf(F, i), strip: null,
      standard: { n: F.standard, standard: standardParts(F.standard), lecture: partsOf(F.standard).reverse() },
    };
  }
  const at = placeOf(F, i), { item, phase } = at, x = { e: null, d: null };
  if (item.kind === 'encode') x.e = encodeAt(item, i);
  else if (phase !== 'before' && !item.long) x.d = decodeAt(item, i);
  const hide = item.long || (F.more && i >= F.more.first - 1), t = totals(F, i), table = tableOf(F, at, i, x);
  const rows = hide || phase === 'before' ? [] : x.d ? decodeRows(item, x.d) : item.kind === 'encode' ? (item.refused ? [{ name: 'N', sum: String(item.n), bits: [], note: 'no codeword', bad: true, isNew: i === item.first, flips: false }] : encodeRows(item, x.e)) : [];
  return {
    phase, kind: item.kind, title: titleOf(item), caption: caption(F, at, i, x), rules: rulesOf(F, i), banner: bannerOf(F, i), strip: { label: 'calls', cells: stripOf(F, item, i) },
    e: x.e, d: x.d, fit: F.fit, standard: null, rows: [],
    chain: rows, word: x.e && !hide && phase !== 'before' ? x.e.joined.map((p) => ({ name: p.name, bits: p.bits, look: p.k ? 'L' : 'N', isNew: p.justJoined && p.k > 0 })).slice(0, MAX_ROWS).reverse() : [],
    stream: hide ? { cells: [], words: [], frame: null } : streamOf(F, at, i, x), table, sizes: t.sizes, len: t.len,
    joined: x.e ? x.e.joined.length : 0, length: x.e ? x.e.joined.reduce((n, p) => n + p.bits.length, 0) : 0, read: x.d && x.d.read.length ? x.d.read.at(-1).to : 0, size: item.kind === 'decode' ? item.bits.length : 0, done: x.d ? x.d.done : 0,
  };
}
