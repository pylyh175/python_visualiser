/* ═══════════════ Z-algorithm facts (pure — no DOM, no state) ═══════════════
   2026-12-10 Z-algorithm design. scan() finds a Z-algorithm in the code: a function
   with `for k in range(1, …)`, `z[k] += 1` in a while loop that compares `s[z[k]]`, and
   a Z-box set from k. Names come from there, so any will do. analyse() reads the trace:
   every call is a run, and each k of it records the box it started with, its case, its
   compares and the Z value it ends with. frameAt() is all the pane draws for one step.

   The case of a k is worked out from the values at its start (Z[k'] and remaining),
   not from the branch that runs, so the short form `z[i] = min(r - i + 1, z[i - l])`
   gets the same captions as the four cases written out (Q9). */

import { ID, codeLines, defsOf } from '../kits/sortFacts.js';
import { h, bare, plural, topId } from '../kits/traceKit.js';
import { valueIn, findCalls, placeAt, runCells, bannerAt } from '../recursion/callFacts.js';
import { escapeHtml } from '../../utils.js';

export const NEEDS = 'No Z-algorithm found — needs a function with for k in range(1, n), z[k] += 1 in a while loop that compares s[z[k]] with s[k + z[k]], and a Z-box set as l = k and r = k + z[k] - 1.';
export const CASES = ['1', '2a', '2b', '2c'];
const MAX = 100;   // the tracer keeps the first 100 values of a list

export function scan(code) {
  const lines = codeLines(code);
  for (const d of defsOf(lines)) {
    const body = d.body.map((n) => [n, lines[n - 1]]);
    const loop = body.map(([, t]) => new RegExp(`^\\s*for\\s+(${ID})\\s+in\\s+range\\s*\\(\\s*1\\s*,`).exec(t)).find(Boolean);
    if (!loop) continue;
    const K = loop[1];
    const inc = new RegExp(`^\\s*(${ID})\\s*\\[\\s*${K}\\s*\\]\\s*(?:\\+=\\s*1|=\\s*\\1\\s*\\[\\s*${K}\\s*\\]\\s*\\+\\s*1)\\s*$`);
    const incs = body.filter(([, t]) => inc.test(t));
    if (!incs.length) continue;
    const Z = inc.exec(incs[0][1])[1], zk = `${Z}\\s*\\[\\s*${K}\\s*\\]`;
    const cmp = new RegExp(`^\\s*while\\b.*?\\b(${ID})\\s*\\[\\s*${zk}\\s*\\]`);
    const whiles = body.filter(([, t]) => cmp.test(t));
    if (!whiles.length) continue;
    // The box: l = k and r = k + z[k] - 1 (inclusive r) or k + z[k] (exclusive), or both at once.
    const reach = `${K}\\s*\\+\\s*${zk}(\\s*-\\s*1)?`;
    const both = new RegExp(`^\\s*(${ID})\\s*,\\s*(${ID})\\s*=\\s*${K}\\s*,\\s*${reach}\\s*$`);
    const left = new RegExp(`^\\s*(${ID})\\s*=\\s*${K}\\s*$`), right = new RegExp(`^\\s*(${ID})\\s*=\\s*${reach}\\s*$`);
    let L = null, R = null, excl = false;
    const boxLines = new Set();
    for (const [n, t] of body) {
      for (const seg of t.split(';')) {
        let m = both.exec(seg);
        if (m) { [L, R, excl] = [m[1], m[2], !m[3]]; boxLines.add(n); continue; }
        if ((m = left.exec(seg))) { L = m[1]; boxLines.add(n); continue; }
        if ((m = right.exec(seg))) { [R, excl] = [m[1], !m[2]]; boxLines.add(n); }
      }
    }
    if (!L || !R) continue;
    return {
      fn: d.fn, K, Z, S: cmp.exec(whiles[0][1])[1], L, R, excl, boxLines,
      whiles: new Set(whiles.map(([n]) => n)), incs: new Set(incs.map(([n]) => n)),
    };
  }
  return null;
}

/* ---------- the trace ---------- */

// The Z-array worked out here, to check the code's (rule 1).
function truthOf(str) {
  const z = [null];
  for (let k = 1; k < str.length; k++) {
    let j = 0;
    while (k + j < str.length && str[j] === str[k + j]) j++;
    z.push(j);
  }
  return z;
}

// The code's Z-box, inclusive: null while there is none (l and r still 0).
function boxOf(L, s) {
  const l = L[s.L], r = L[s.R];
  if (!Number.isInteger(l) || !Number.isInteger(r)) return null;
  const ri = s.excl ? r - 1 : r;
  return l >= 1 && ri >= l ? { l, r: ri } : null;
}

// Each k of a run: { k, start, last, box, kp, rem, zkp, case, cmps: [{ i, j, p, kind }],
// z, zAt, boxAt }. kind: ok, bad (a mismatch), end (past the end of the string).
function build(run, steps, s) {
  const c = run.calls[0], { str, n } = run;
  const end = Math.min(run.end, steps.length - 1);
  run.own = [];
  run.ks = [];
  let rec = null;
  for (let i = run.first; i <= end; i++) {
    const st = steps[i];
    if (topId(st) !== c.id) continue;
    run.own.push(i);
    const L = st.locals || {}, k = L[s.K], Z = L[s.Z];
    if (!Number.isInteger(k) || !Array.isArray(Z) || k < 1 || k >= n) continue;
    if (!rec || rec.k !== k) {
      rec = { k, start: i, box: boxOf(L, s), cmps: [], zAt: i, boxAt: null, z: Z[k] };
      if (!rec.box || k > rec.box.r) rec.case = '1';
      else {
        rec.kp = k - rec.box.l;
        rec.rem = rec.box.r - k + 1;
        rec.zkp = Z[rec.kp];
        rec.case = !Number.isInteger(rec.zkp) ? null : rec.zkp < rec.rem ? '2a' : rec.zkp > rec.rem ? '2b' : '2c';
      }
      run.ks.push(rec);
    }
    rec.last = i;
    if (Z[k] !== rec.z) { rec.z = Z[k]; rec.zAt = i; }
    if (s.boxLines.has(st.line) && rec.boxAt === null) rec.boxAt = i;
    if (s.whiles.has(st.line) && Number.isInteger(Z[k])) {
      const j = Z[k], p = k + j;
      rec.cmps.push({ i, j, p, kind: p >= n ? 'end' : str[j] === str[p] ? 'ok' : 'bad' });
    }
  }
  run.name = s.S;
  run.truth = truthOf(str);
  run.naive = run.truth.reduce((t, z, k) => (k ? t + z + (k + z < n ? 1 : 0) : t), 0);
  // A string with one "$" is pattern + "$" + text: Z = m marks a match (Q12).
  const m = str.indexOf('$');
  run.m = m >= 1 && str.indexOf('$', m + 1) < 0 ? m : null;
  run.wrong = run.ks.find((r) => r.z !== run.truth[r.k]) || null;
}

// null: nothing here to draw.
export function analyse(steps, s) {
  const C = findCalls(steps, s.fn, (c, st, f) => {
    if (c.parent) return true;
    const str = valueIn(st, f, s.S);
    if (typeof str !== 'string') return false;
    Object.assign(c.run, { str, n: str.length, long: str.length > MAX });
    return true;
  });
  if (!C) return null;
  for (const run of C.runs) if (!run.long) build(run, steps, s);
  return { ...C, s, rows: 0 };
}

/* ---------- one step ---------- */

const bold = (t) => `<b>${t}</b>`;
const quote = (str, cap = 24) => `"${escapeHtml(bare(str, cap))}"`;
const N = (run) => escapeHtml(run.name);
const P = (run, p) => `${N(run)}[${p}] ${h(run.str[p])}`;   // s[3] 'a'
const madeAt = (run, i) => run.ks.filter((r) => r.start <= i);
const doneAt = (run, i) => run.ks.filter((r) => r.last < i);
const cmpsAt = (run, i) => run.ks.reduce((t, r) => t + r.cmps.filter((c) => c.kind !== 'end' && c.i <= i).length, 0);
const hitsOf = (run, ks) => (run.m === null ? [] : ks.filter((r) => r.z === run.m));

// Where step i is: the run, its k (rec), and what the step does.
function placeOf(F, i) {
  const { run, call, phase } = placeAt(F, i);
  if (phase !== 'call' || run.long) return { run, phase };
  const at = { run, call, rec: null, cmp: null };
  const own = run.own.filter((k) => k <= i).pop();
  const L = own === undefined ? {} : F.steps[own].locals || {};
  at.Z = Array.isArray(L[F.s.Z]) ? L[F.s.Z] : null;
  at.box = boxOf(L, F.s);
  at.rec = madeAt(run, i).pop() || null;
  if (!at.rec) return { ...at, phase: 'setup' };
  const line = F.steps[i].line;
  at.cmp = at.rec.cmps.find((c) => c.i === i) || null;
  if (at.cmp) return { ...at, phase: 'cmp' };
  if (F.s.incs.has(line)) return { ...at, phase: 'inc' };
  if (F.s.boxLines.has(line)) return { ...at, phase: 'box' };
  return { ...at, phase: 'case' };
}

function setupText(run) {
  if (!run.n) return `The string is ${bold('empty')}: there is nothing to compute, so Z is [].`;
  if (run.n === 1) return `One character: only Z[0], which ${bold('has no value')} (the whole string matches itself). Nothing to compute.`;
  return `Set up Z: one slot per character. Z[0] ${bold('has no value')}: the whole string matches itself. There is no Z-box yet.`;
}

function caseText(run, r, i) {
  const { k, z } = r;
  const cmpDone = r.cmps.length > 0 && i > r.cmps[r.cmps.length - 1].i;
  if (r.case === '1') {
    const head = r.box ? `k = ${k} is outside the Z-box [${r.box.l}, ${r.box.r}] (k &gt; r): nothing is known about it.` : `k = ${k}, and there is no Z-box yet: nothing is known about k.`;
    if (!cmpDone) return `${head} ${bold('Case 1')}: compare from scratch, ${N(run)}[0…] with ${N(run)}[${k}…].`;
    return `${bold('Case 1')} done: ${z ? `Z[${k}] = ${bold(z)}, the first ${plural(z, 'character')} ${z === 1 ? 'matches' : 'match'} from ${k} on.` : `Z[${k}] = ${bold(0)}, no match${r.box ? `, so the Z-box stays [${r.box.l}, ${r.box.r}]` : ''}.`}`;
  }
  const { box: { l, r: right }, kp, rem, zkp } = r;
  const head = `k = ${k} is inside the Z-box [${l}, ${right}]: its mirror is k' = ${k} − ${l} = ${bold(kp)}, and ${plural(rem, 'character')} of the box ${rem === 1 ? 'is' : 'are'} left (remaining).`;
  if (r.case === null) return `${head} Z[${kp}] is not a number, so the case is unknown.`;
  if (r.case === '2a') return `${head} ${bold('Case 2a')}: Z[k'] = Z[${kp}] = ${zkp} &lt; ${rem}, the match at k' ends inside the box. So Z[${k}] = ${bold(zkp)}, copied with no compares.`;
  if (r.case === '2b') {
    const p = right + 1, q = right - l + 1;
    const why = p >= run.n ? `the string ends at ${right}` : run.str[p] !== run.str[q] ? `the box ends at ${right}, as ${P(run, p)} ≠ ${P(run, q)}` : `the code cuts it at the box edge`;
    return `${head} ${bold('Case 2b')}: Z[${kp}] = ${zkp} &gt; ${rem}, it runs past the box, but ${why}. So Z[${k}] = ${bold(rem)}, no compares.`;
  }
  if (!cmpDone) return `${head} ${bold('Case 2c')}: Z[${kp}] = ${zkp} = remaining, the match reaches the box edge and past ${right} nothing is known. Keep ${rem}, then ${right + 1 < run.n ? `compare on from ${N(run)}[${right + 1}]` : 'the string ends: nothing to compare'}.`;
  return `${bold('Case 2c')} done: ${z > rem ? `the match grew past the box, Z[${k}] = ${bold(z)}` : `nothing more matched, Z[${k}] = ${bold(z)}`}.`;
}

function cmpText(run, r, c) {
  const { k } = r, past = r.case === '2c' && c === r.cmps[0] ? 'Past the box: ' : '';
  const cap = (t) => (past ? past + t : t[0].toUpperCase() + t.slice(1));
  if (c.kind === 'end') return `${past}k + Z[${k}] = ${c.p} is past the end of the string: ${bold('stop')}, Z[${k}] = ${c.j}.`;
  const what = cap(`compare ${P(run, c.j)} with ${P(run, c.p)}`);
  if (c.kind === 'ok') return `${what}: ${bold('match')}.`;
  const sep = run.m !== null && (c.j === run.m || c.p === run.m) ? ` "$" is in neither pattern nor text, so no match runs past it.` : '';
  return `${what}: ${bold('mismatch')}, stop. Z[${k}] = ${c.j}.${sep}`;
}

function boxText(r) {
  const e = r.k + r.z - 1;
  if (r.case === '1') return `Z[${r.k}] = ${r.z} reaches index ${e}${r.box ? `, past r = ${r.box.r}` : ''}: the ${bold('Z-box')} is now [${r.k}, ${e}].`;
  return `The match at ${r.k} reaches ${e}${r.box && e === r.box.r ? ', the box edge' : ''}: the ${bold('Z-box')} moves to [${r.k}, ${e}].`;
}

function doneText(run) {
  if (run.long) return `${quote(run.str)} has ${run.n} characters: the tracer keeps only ${MAX} values of a list, so this call is not drawn.`;
  if (run.n <= 1) return `${quote(run.str)} done: Z is ${run.n ? '[None]' : '[]'}, nothing to compute.`;
  if (run.calls[0].retAt === Infinity) return `The call for ${quote(run.str)} stopped with ${bold(escapeHtml(run.calls[0].exc || 'an error'))}.`;
  const cost = `Z of ${quote(run.str)} done in ${bold(plural(cmpsAt(run, Infinity), 'compare'))}; comparing from scratch at every k takes ${run.naive}.`;
  if (run.wrong) return `${cost} But Z[${run.wrong.k}] is ${h(run.wrong.z)}, and should be ${bold(run.truth[run.wrong.k])}.`;
  if (run.m === null) return cost;
  const hits = hitsOf(run, run.ks), pat = quote(run.str.slice(0, run.m));
  if (!hits.length) return `${cost} No Z value is ${run.m}: ${pat} is ${bold('not in the text')}.`;
  return `${cost} Z = ${run.m} at k = ${hits.map((r) => r.k).join(', ')}: ${pat} is at text index ${bold(hits.map((r) => r.k - run.m - 1).join(', '))}.`;
}

function beforeText(F, run, i) {
  const prev = run.k && F.runs[run.k - 1].end === i - 1 ? `${doneText(F.runs[run.k - 1])} ` : '';
  const what = `${run.k ? 'Next' : 'First'}: the Z-array of ${bold(quote(run.str))}, ${plural(run.n, 'character')}.`;
  if (run.m !== null) return `${prev}${what} It is pattern ${quote(run.str.slice(0, run.m))} + "$" + text: Z[k] = ${run.m} means the whole pattern starts at k.`;
  return `${prev}${what}${!run.k && run.n > 1 ? ' Z[k] is how far the string, read from k, matches its own start.' : ''}`;
}

function caption(F, at, i) {
  const { run, rec: r } = at;
  switch (at.phase) {
    case 'before': return beforeText(F, run, i);
    case 'after': case 'ret': return doneText(run);
    case 'setup': return setupText(run);
    case 'cmp': return cmpText(run, r, at.cmp);
    case 'inc': return `${bold('Match')}: Z[${r.k}] grows from ${at.Z[r.k]} to ${bold(at.Z[r.k] + 1)}.`;
    case 'box': return boxText(r);
    default: return caseText(run, r, i);
  }
}

function rulesOf(run, at, i) {
  if (run.long || run.n <= 1 || !run.ks) return [{ n: 1, ok: null, text: 'no Z values to check' }, { n: 2, ok: null, text: 'no Z-box' }];
  const done = at.phase === 'after' || at.phase === 'ret' ? run.ks : doneAt(run, i);
  const bad = done.find((r) => r.z !== run.truth[r.k]);
  const one = { n: 1, ok: done.length ? !bad : null, text: bad ? `Z[${bad.k}] = ${bare(bad.z)}, expected ${run.truth[bad.k]}` : done.length ? `Z[1..${done[done.length - 1].k}] are right` : 'each Z[k] is right' };
  // The furthest a match reaches before k (r), and the box the code had there.
  const r = at.rec || (at.phase === 'after' || at.phase === 'ret' ? run.ks[run.ks.length - 1] : null);
  if (!r || r.k < 2) return [one, { n: 2, ok: null, text: 'the Z-box reaches furthest right' }];
  let reach = 0;
  for (let k = 1; k < r.k; k++) if (run.truth[k] > 0) reach = Math.max(reach, k + run.truth[k] - 1);
  const b = r.box, ok = reach < 1 ? !b : !!b && b.r === reach && b.l + run.truth[b.l] - 1 === reach;
  return [one, { n: 2, ok, text: ok ? (b ? `the Z-box [${b.l}, ${b.r}] reaches furthest right` : 'no match yet, so no Z-box') : `at k = ${r.k} the Z-box should reach ${reach}, it is ${b ? `[${b.l}, ${b.r}]` : 'not set'}` }];
}

// The characters and Z values, with their tags (zAlgorithm.js turns them into classes).
function cellsOf(F, at, i) {
  const { run } = at;
  const chars = [...run.str].map((c, idx) => ({ idx, text: c, tags: [] }));
  const zs = chars.map((c) => ({ idx: c.idx, text: c.idx ? '' : '—', tags: c.idx ? ['todo'] : ['undef'], step: null }));
  if (run.m !== null) chars.forEach((c) => c.tags.push(c.idx < run.m ? 'pat' : c.idx === run.m ? 'sep' : 'text'));
  if (at.phase === 'before' || run.long) return { chars, zs };
  const done = at.phase === 'after' || at.phase === 'ret' ? run.ks : doneAt(run, i);
  const show = (r, val, fin) => {
    const z = zs[r.k];
    z.text = bare(val);
    z.tags = [];
    if (fin) {
      z.step = r.zAt;
      if (val !== run.truth[r.k]) z.tags.push('wrong');
      if (run.m !== null && val === run.m) {
        z.tags.push('hit');
        for (let p = r.k; p < r.k + run.m; p++) chars[p].tags.push('hit');
      }
    }
  };
  for (const r of done) show(r, r.z, true);
  const r = at.rec;
  if (r && !done.includes(r) && at.Z) {
    show(r, at.Z[r.k], false);
    zs[r.k].tags.push('now');
    // What is known: the run matched so far, or the copy the box holds.
    const j = at.cmp ? at.cmp.j : Number.isInteger(at.Z[r.k]) ? at.Z[r.k] : 0;
    if (at.phase === 'cmp' || at.phase === 'inc' || r.case === '1' || (r.case === '2c' && r.cmps.length && i > r.cmps[0].i)) {
      for (let p = 0; p < j; p++) { chars[p].tags.push('mpre'); chars[r.k + p].tags.push('mrun'); }
    } else if (r.box) {
      for (let p = 0; p < r.rem; p++) { chars[r.kp + p].tags.push('mirror'); chars[r.k + p].tags.push('copy'); }
      zs[r.kp].tags.push('src');
    }
    if (at.cmp && at.cmp.kind !== 'end') for (const p of [at.cmp.j, at.cmp.p]) chars[p].tags.push(at.cmp.kind);
  }
  return { chars, zs };
}

function linkOf(at) {
  const { rec: r, cmp } = at;
  if (!r) return null;
  if (cmp) return cmp.kind === 'end' ? null : { a: cmp.j, b: cmp.p, kind: cmp.kind, label: cmp.kind === 'ok' ? '=' : '≠' };
  if (at.phase === 'case' && r.box && r.case !== '1' && !(r.case === '2c' && r.cmps.length)) return { a: r.kp, b: r.k, kind: 'copy', label: `Z[${r.kp}] → Z[${r.k}]` };
  return null;
}

// All the pane draws for step i.
export function frameAt(F, i) {
  const at = placeOf(F, i), { run, rec: r } = at;
  const live = at.phase !== 'before' && !run.long && run.ks;
  const made = live ? madeAt(run, i) : [];
  const tally = Object.fromEntries(CASES.map((c) => [c, made.filter((x) => x.case === c).length]));
  const ended = at.phase === 'after' || at.phase === 'ret';
  return {
    run, phase: at.phase, fn: F.s.fn, name: F.s.S,
    caption: caption(F, at, i),
    rules: rulesOf(run, at, i),
    banner: bannerAt(F, i, null),
    ...cellsOf(F, at, i),
    // The box drawn is the code's, as it is now.
    box: live && !ended ? at.box : live ? boxOf(F.steps[run.own[run.own.length - 1]].locals || {}, F.s) : null,
    k: r && !ended ? r.k : null,
    kp: r && !ended && r.case !== '1' && r.box ? r.kp : null,
    rem: r && !ended && r.case !== '1' ? r.rem : null,
    now: r && !ended ? r.case : null,
    link: ended ? null : linkOf(at),
    tally,
    compares: live ? cmpsAt(run, i) : 0,
    naive: live ? run.naive : null,
    hits: live && run.m !== null ? hitsOf(run, ended ? run.ks : doneAt(run, i)).map((x) => x.k - run.m - 1) : [],
    strip: { label: 'calls', cells: runCells(F, run, i, callCell) },
  };
}

function callCell(run) {
  const bad = run.calls[0].retAt === Infinity || (!run.long && run.wrong);
  const hits = run.long || run.m === null ? null : hitsOf(run, run.ks).length;
  return {
    text: `"${bare(run.str, 12)}"`, state: bad ? 'bad' : 'taken',
    sub: bad ? 'wrong' : run.n <= 1 ? 'edge' : hits === null ? 'Z done' : plural(hits, 'match').replace('matchs', 'matches'),
    title: `z on ${run.n} characters${hits === null ? '' : `: pattern ${run.str.slice(0, run.m)} in ${run.str.slice(run.m + 1)}`}`,
  };
}
