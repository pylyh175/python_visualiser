/* ═══════════════ The calls of a recursive function (pure — no DOM, no state) ═══════════════
   What every recursion mode reads from the trace: each call of one function, the
   call it was made by and the calls it made, when it started, when it returned and
   what. A call made from outside the function starts a `run` with all the calls that
   come of it.

     run   { k, calls, first, end }: its number, its calls in order, its first step,
           and the step its first call ends
     call  { id, run, parent, children, depth, first, end, retAt, ret, exc }: `end` is
           the step it returns (retAt, with ret) or raises (exc). Infinity: never

   A mode adds what it wants to know to either, in `enter`. */

import { plural } from '../kits/traceKit.js';

// The parameters in a def line.
export const paramsOf = (def) => (/\((.*)\)/.exec(def) || ['', ''])[1].split(',').map((p) => p.split(/[:=]/)[0].trim()).filter((p) => p && p !== 'self');

// What a name holds in a call: a parameter, else what the step shows (a default, a global).
export const valueIn = (step, frame, name) => (frame.args && name in frame.args ? frame.args[name] : (step.locals || {})[name]);

// The calls of fn, or null: none, or enter(call, step, frame) returned false at the
// start of one. at[i] is the innermost call at step i, or null outside of them.
export function findCalls(steps, fn, enter = () => {}) {
  const C = { steps, fn, runs: [], at: [], first: -1 }, byId = new Map();
  for (let i = 0; i < steps.length; i++) {
    const st = steps[i];
    let c = null;
    for (const f of st.stack || []) {
      if (f.fn !== fn) continue;
      const parent = c;
      c = byId.get(f.id);
      if (c) continue;
      if (!parent) C.runs.push({ k: C.runs.length, calls: [], first: i, end: Infinity });
      const run = parent ? parent.run : C.runs[C.runs.length - 1];
      c = { id: f.id, run, parent, children: [], depth: parent ? parent.depth + 1 : 0, first: i, end: Infinity, retAt: Infinity };
      if (parent) parent.children.push(c);
      run.calls.push(c);
      byId.set(f.id, c);
      if (enter(c, st, f) === false) return null;
    }
    C.at.push(c);
    for (const r of st.ret || []) { const q = byId.get(r.id); if (q) Object.assign(q, { ret: r.value, retAt: i, end: i }); }
    // Told one step late, once the call has gone; on the last step if nothing caught it.
    for (const e of st.exc || []) { const q = byId.get(e.id); if (q) Object.assign(q, { exc: e.exc, end: st.stack.some((f) => f.id === e.id) ? Infinity : i - 1 }); }
  }
  if (!C.runs.length) return null;
  for (const run of C.runs) run.end = run.calls[0].end;
  C.first = C.runs[0].first;
  return C;
}

// Where step i is: in a call ('call', or 'ret' as it returns), just 'before' a run,
// or 'after' the last one.
export function placeAt(C, i) {
  const call = C.at[i];
  if (call) return { run: call.run, call, phase: call.retAt === i ? 'ret' : 'call' };
  const past = C.runs.filter((r) => r.first <= i), next = C.runs[past.length];
  const before = !past.length || (next && next.first === i + 1);
  return { run: before ? next : past[past.length - 1], call: null, phase: before ? 'before' : 'after' };
}

// The calls a run has made by step i.
export const madeBy = (run, i) => run.calls.filter((c) => c.first <= i);

// The strip's cells, one per run. `now` is the run shown. cell(run, state) → { text,
// sub, state, title }; its state and sub count once the run has ended (state null).
export function runCells(C, now, i, cell) {
  return C.runs.map((r) => {
    const state = r === now && r.end >= i ? 'now' : r.first > i ? 'wait' : null;
    return { step: r.first, ...cell(r, state), ...(state && { state, sub: '…' }) };
  });
}

// The banner of a trace that ends inside a call: why the calls never end, if the
// mode knows (endless), else the error.
export function bannerAt(C, i, endless) {
  const call = C.at[i];
  if (!call || i < C.steps.length - 1 || call.run.end < Infinity) return null;
  if (endless) return `The trace stopped after ${plural(madeBy(call.run, i).length, 'call')}: ${endless}, so the calls never end.`;
  return call.exc ? `${C.fn}() raised ${call.exc}.` : null;
}
