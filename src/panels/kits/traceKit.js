/* ═══════════════ Trace-reading kit (shared by every *Facts.js) ═══════════════
   Pure helpers over runner.py steps, no DOM: Python spelling of tracer values,
   the one pass that finds the structures and the calls on them
   (analyseTables), snapshots, and each call's OWN names over time
   (ownLocals). A facts module adds only what is special about its structure:
   its detector, its method kinds and its captions. */

import { escapeHtml } from '../../utils.js';

// Size-field names a structure may keep (bst / btree / fib facts).
export const SIZE_NAMES = ['length', 'size', 'count', 'n', '_length', '_size', 'num_nodes', 'total_nodes'];

export const isRef = (x) => !!x && typeof x === 'object' && !Array.isArray(x) && 'ref' in x;
export const attrsOf = (node) => new Map((node && node.items || []).filter(Array.isArray));
export const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
export const pick = (obj, names) => names.find((n) => obj && Object.prototype.hasOwnProperty.call(obj, n));

export const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;

// Python spelling of a tracer JSON value (captions, badges).
export function py(x, cap = 40) {
  let s;
  if (x === null || x === undefined) s = 'None';
  else if (typeof x === 'boolean') s = x ? 'True' : 'False';
  else if (typeof x === 'string') s = `'${x.replace(/\n/g, '\\n')}'`;
  else if (Array.isArray(x)) {
    const tuple = x[0] === '(tuple)';
    const items = (tuple ? x.slice(1) : x).map((v) => py(v, cap));
    s = tuple ? `(${items.join(', ')}${items.length === 1 ? ',' : ''})` : `[${items.join(', ')}]`;
  } else if (typeof x === 'object') s = JSON.stringify(x);
  else s = String(x);
  return s.length > cap ? s.slice(0, cap) + '…' : s;
}
// Inside a slot: strings bare (`fig: 1`), everything else in Python spelling.
export const bare = (x, cap = 10) => (typeof x === 'string' ? (x.length > cap ? x.slice(0, cap) + '…' : x) : py(x, cap));
export const h = (x, cap) => escapeHtml(py(x, cap));

// One pass over the trace: the tables (first-appearance order), every call
// on a table (with its nearest operation ancestor), returns and exceptions.
// kindFn: method name → operation kind (null = not tracked). Calls of kind
// 'hash' / 'probe' are helpers: never an operation of their own.
export function analyseTables(steps, tableAt, kindFn) {
  const tables = [];
  const tableIds = new Set();
  const calls = new Map();
  for (let i = 0; i < steps.length; i++) {
    const st = steps[i];
    const mem = st.mem;
    if (mem && mem.nodes) {
      for (const [id, node] of Object.entries(mem.nodes)) {
        if (node.t !== 'inst' || tableIds.has(id)) continue;
        if (tableAt(st, id)) { tableIds.add(id); tables.push({ oid: id, first: i, name: null }); }
      }
    }
    const stack = st.stack || [];
    stack.forEach((e, k) => {
      let c = calls.get(e.id);
      if (!c) {
        const parent = k > 0 ? calls.get(stack[k - 1].id) : null;
        c = {
          id: e.id, fn: e.fn, args: e.args || {}, oid: e.oid != null ? String(e.oid) : null,
          kind: kindFn(e.fn), start: i, end: i, parent: parent ? parent.id : null,
        };
        calls.set(e.id, c);
      }
      c.end = i;
    });
    for (const r of st.ret || []) { const c = calls.get(r.id); if (c) { c.ret = r.value; c.hasRet = true; c.retAt = i; } }
    for (const x of st.exc || []) { const c = calls.get(x.id); if (c) { c.exc = x.exc; c.excAt = i; } }
  }
  // Keep only calls on a table; link each to its nearest operation ancestor.
  const onTable = [...calls.values()].filter((c) => c.oid !== null && tableIds.has(c.oid) && c.kind);
  const byId = new Map(onTable.map((c) => [c.id, c]));
  for (const c of onTable) {
    let p = c.parent;
    c.op = null;
    c.ancestors = new Set();
    while (p !== null && p !== undefined) {
      const pc = calls.get(p);
      if (!pc) break;
      c.ancestors.add(pc.id);
      if (c.op === null && byId.has(pc.id) && pc.kind !== 'hash' && pc.kind !== 'probe') c.op = pc.id;
      p = pc.parent;
    }
    c.key = firstArg(c.args);
  }
  // Scopes: operations, plus hash / probe calls made straight from user code.
  const scopes = onTable.filter((c) => (c.kind !== 'hash' && c.kind !== 'probe') || c.op === null)
    .sort((a, b) => a.start - b.start);
  // Variable names: the first non-self root that points at each table.
  for (const t of tables) {
    for (let i = t.first; i < steps.length && !t.name; i++) {
      const roots = (steps[i].mem && steps[i].mem.roots) || {};
      for (const [n, r] of Object.entries(roots)) if (n !== 'self' && isRef(r) && String(r.ref) === t.oid) { t.name = n; break; }
    }
    t.name = t.name || 'table';
  }
  return { steps, tables, calls: byId, scopes, snapCache: new Map(), tableAt };
}

export function firstArg(args) {
  const e = Object.entries(args || {}).find(([k]) => k !== 'self');
  return e ? e[1] : undefined;
}

export const tableFound = (facts) => facts.tables.length > 0;

// The table as of step i (walking back to the last step that recorded it).
export function snap(facts, oid, i) {
  const k = `${oid}@${i}`;
  if (facts.snapCache.has(k)) return facts.snapCache.get(k);
  let out = null;
  for (let s = i; s >= 0; s--) {
    const t = facts.tableAt(facts.steps[s], oid);
    if (t) { out = t; break; }
  }
  facts.snapCache.set(k, out);
  return out;
}

export const topId = (step) => { const st = step.stack || []; return st.length ? st[st.length - 1].id : null; };
export const live = (c, i) => c.start <= i && i <= c.end;
export const inside = (c, scope) => c.id === scope.id || c.ancestors.has(scope.id);

// ── a call's own names ──
const plainScalar = (v) => v === null || typeof v === 'number' || typeof v === 'boolean' || typeof v === 'string';

// Every visible name at step i (self excluded): {node} (an oid isNode accepts),
// {list} (a list, or tuple unless tuples is false — items mapped to {node} /
// {ref} when isNode is given, else raw), {ref} (another instance) or {val}
// (a value scalar accepts).
export function visibleAt(F, i, { isNode = null, scalar = plainScalar, tuples = true } = {}) {
  const st = F.steps[i];
  const roots = (st.mem && st.mem.roots) || {};
  const nodes = (st.mem && st.mem.nodes) || {};
  const out = {};
  for (const [name, v] of Object.entries(st.locals || {})) {
    if (name === 'self') continue;
    const r = roots[name];
    if (isRef(r)) {
      const o = String(r.ref);
      const nd = nodes[o];
      if (isNode && isNode(i, o)) out[name] = { node: o };
      else if (nd && (nd.t === 'list' || (tuples && nd.t === 'tuple'))) {
        out[name] = { list: isNode ? nd.items.map((x) => (isRef(x) ? (isNode(i, String(x.ref)) ? { node: String(x.ref) } : { ref: String(x.ref) }) : x)) : nd.items };
      } else out[name] = { ref: o };
    } else if (scalar(v)) out[name] = { val: v };
  }
  return out;
}

// c.locals = [[step, {name: visibleAt value}]] for every step the call is the
// innermost frame. Own names: its arguments, plus names that differ from what
// the caller saw when it started. The first step only has the arguments (it
// may still carry the caller's names). With bind, a second pass also counts a
// name its function bound on a line this call already ran, so `smallest =
// index` is owned even when it rebinds the same value (F.bind: fn → name →
// line).
export function ownLocals(F, vis, { bind = true } = {}) {
  F.bind = new Map();
  ownPass(F, vis, false);
  if (bind) ownPass(F, vis, true);
}
function ownPass(F, vis, withBind) {
  for (const c of F.calls.values()) { c.locals = []; c.own = new Set(Object.keys(c.args).filter((k) => k !== 'self')); c.base = null; c.ran = new Set(); c.prevLine = null; }
  for (let i = 0; i < F.steps.length; i++) {
    const c = F.calls.get(topId(F.steps[i]));
    if (!c) continue;
    const v = vis[i];
    if (!c.base) c.base = c.start > 0 ? vis[c.start - 1] : {};
    if (c.locals.length) {
      for (const [k, x] of Object.entries(v)) {
        if (c.own.has(k)) continue;
        if (!(k in c.base) || !same(c.base[k], x)) {
          c.own.add(k);
          if (!withBind) { const b = F.bind.get(c.fn) || new Map(); F.bind.set(c.fn, b); if (!b.has(k)) b.set(k, c.prevLine); }
        }
      }
      if (withBind) for (const [k, line] of F.bind.get(c.fn) || []) if (!c.own.has(k) && k in v && c.ran.has(line)) c.own.add(k);
    }
    const m = {};
    for (const k of c.own) if (k in v) m[k] = v[k];
    c.locals.push([i, m]);
    c.ran.add(F.steps[i].line);
    c.prevLine = F.steps[i].line;
  }
}

// The call's own names as of step i (its last innermost step at or before i).
export const lastLocals = (c, i, blank = {}) => { let m = null; for (const [s, x] of c.locals || []) { if (s > i) break; m = x; } return m || blank; };

// F.kids: call id → its child calls in start order; c.top: the top-level
// operation the call belongs to (itself when it is one).
export function linkCalls(F) {
  F.kids = new Map();
  for (const c of F.calls.values()) {
    const p = F.calls.get(c.parent);
    if (p) { if (!F.kids.has(p.id)) F.kids.set(p.id, []); F.kids.get(p.id).push(c); }
  }
  for (const list of F.kids.values()) list.sort((a, b) => a.start - b.start);
  for (const c of F.calls.values()) {
    let op = c;
    while (op.op !== null && F.calls.get(op.op)) op = F.calls.get(op.op);
    c.top = op;
  }
}
