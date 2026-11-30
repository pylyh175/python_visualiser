/* ═══════════════ Trie facts (2026-11-30 trie design) ═══════════════
   Pure trace analysis for panels/trie.js (no DOM). A trie is an instance
   whose `root` names a node; nodes keep `children` (a list of slots, or a
   dict letter → node) and an end-of-word flag:
   - analyseTables (hashShared) finds every trie and every call on one;
   - G[i]: every node's end flag and slots at step i, carried over;
   - each call's OWN locals: arguments plus names it binds or changes, and a
     name bound by a line this frame has run (so a recursive call that binds
     the caller's value is still seen);
   - struct[i]: each trie's tree (letters, words, depths), held for one step
     after a prune so the pruned node fades in place (Q18);
   - per top-level operation: walked letters, created / reused / pruned nodes,
     the badge chain and the summary (Q9, Q10, Q19).
   frameAt() builds the view model of one step.
   shortcut: method and local NAMES below; upgrade to structural detection if
   learners' code uses other names. */

import { isRef, attrsOf, py, analyseTables, snap, topId, inside, same } from './hashShared.js';

export { py };

export const ROOT_NAMES = ['root', '_root', 'root_node', 'head'];
const COUNT_NAMES = ['word_count', 'size', 'count', 'n', '_size', 'num_words', 'length', 'total', 'words'];
const F_CHILDREN = ['children', 'child', 'kids', 'links', 'edges', 'next'];
const F_END = ['is_end_of_word', 'isLeaf', 'is_end', 'end', 'is_word', 'isEndOfWord', 'isEnd', 'is_leaf', 'end_of_word', 'terminal', 'is_terminal', 'word_end', 'eow'];
const NODE_NAMES = ['node', 'curr', 'cur', 'current', 'temp', 'trav', 'p'];
const CHILD_NAMES = ['child', 'next_node', 'nxt'];
const CHAR_NAMES = ['char', 'c', 'ch', 'letter'];
const INDEX_NAMES = ['index', 'idx', 'slot', 'i', 'pos'];
const DEPTH_NAMES = ['depth', 'level', 'd', 'i', 'pos'];
const WORD_NAMES = ['word', 'key', 'prefix', 's', 'string', 'text'];
const SOFAR_NAMES = ['word_so_far', 'so_far', 'current_word', 'path', 'built', 'prefix'];
const RESULT_NAMES = ['words', 'result', 'results', 'out', 'res', 'collected'];
const KINDS = {
  len: ['__len__'],
  check: ['check_word', '_check_word', 'validate', '_validate', 'check'],
  hasKids: ['has_children', '_has_children', 'has_child'],
  insert: ['insert', 'add', 'add_word', 'insert_word', 'put'],
  find: ['find_node', '_find_node', 'find', 'walk', '_walk', 'get_node', '_get_node', 'traverse'],
  search: ['search', 'contains', '__contains__', 'find_word', 'search_word', 'has_word', 'lookup'],
  prefix: ['starts_with', 'startsWith', 'isPrefix', 'is_prefix', 'has_prefix', 'startswith', 'starts'],
  words: ['words_with_prefix', 'autocomplete', 'complete', 'suggestions', 'get_words', 'all_words', 'words_starting_with'],
  collect: ['collect_words', '_collect_words', 'collect', '_collect', 'dfs', '_dfs'],
  delete: ['delete', 'remove', 'delete_word', 'remove_word', 'erase'],
  deleteFrom: ['delete_from', '_delete', '_delete_from', '_remove', 'delete_helper', '_delete_helper', 'remove_from'],
  init: ['__init__'],
};
const LOOP_NAMES = { insert: CHAR_NAMES, find: CHAR_NAMES, check: CHAR_NAMES, collect: INDEX_NAMES };

export function trieKind(fn) {
  for (const [kind, names] of Object.entries(KINDS)) if (names.includes(fn)) return kind === 'init' ? null : kind;
  return 'other';
}

// ── shape and tries ──
function nodeShape(nd, nodes) {
  if (!nd || nd.t !== 'inst') return null;
  const a = attrsOf(nd);
  const end = F_END.find((n) => a.has(n) && typeof a.get(n) === 'boolean');
  const children = F_CHILDREN.find((n) => {
    const v = a.get(n);
    const box = isRef(v) && nodes[String(v.ref)];
    if (!box) return false;
    if (box.t === 'list') return box.items.length > 0 && box.items.every((x) => x === null || isRef(x));
    return box.t === 'dict';
  });
  return end && children ? { cls: nd.cls, end, children } : null;
}
function findShape(steps) {
  for (const st of steps) {
    const nodes = st.mem && st.mem.nodes;
    if (!nodes) continue;
    for (const nd of Object.values(nodes)) { const s = nodeShape(nd, nodes); if (s) return s; }
  }
  return null;
}
function trieAt(step, oid, shape) {
  const nodes = step.mem && step.mem.nodes;
  const t = nodes && nodes[oid];
  if (!t || t.t !== 'inst' || !shape || t.cls === shape.cls) return null;
  const a = attrsOf(t);
  const rootName = ROOT_NAMES.find((n) => { const v = a.get(n); return isRef(v) && nodes[String(v.ref)] && nodes[String(v.ref)].cls === shape.cls; });
  if (!rootName) return null;
  const countName = COUNT_NAMES.find((n) => a.has(n) && typeof a.get(n) === 'number') || null;
  return { oid: String(oid), cls: t.cls, rootName, root: String(a.get(rootName).ref), count: countName ? a.get(countName) : null, countName };
}

const letterAt = (j) => (j >= 0 && j < 26 ? String.fromCharCode(97 + j) : `[${j}]`);
// A node's children as [{ letter, oid, slot }] in slot order (a → z).
export function kidsOfRec(rec) {
  if (!rec) return [];
  if (rec.mode === 'dict') return rec.slots.filter(([, o]) => o).map(([k, o]) => ({ letter: String(k), oid: o, slot: k })).sort((a, b) => (a.letter < b.letter ? -1 : a.letter > b.letter ? 1 : 0));
  const out = [];
  rec.slots.forEach((o, j) => { if (o) out.push({ letter: letterAt(j), oid: o, slot: j }); });
  return out;
}

function buildG(F) {
  const sh = F.shape;
  F.G = [];
  let prev = new Map();
  for (const st of F.steps) {
    const nodes = st.mem && st.mem.nodes;
    let cur = prev;
    if (nodes) {
      for (const [id, nd] of Object.entries(nodes)) {
        if (nd.t !== 'inst' || nd.cls !== sh.cls) continue;
        const a = attrsOf(nd);
        const cv = a.get(sh.children);
        const box = isRef(cv) && nodes[String(cv.ref)];
        const old = prev.get(id);
        let mode, slots;
        if (box && box.t === 'list') { mode = 'list'; slots = box.items.map((x) => (isRef(x) ? String(x.ref) : null)); }
        else if (box && box.t === 'dict') { mode = 'dict'; slots = box.items.filter(Array.isArray).map(([k, v]) => [k, isRef(v) ? String(v.ref) : null]); }
        else if (old) { mode = old.mode; slots = old.slots; }   // cut by the tracer: keep what we knew
        else { mode = 'list'; slots = []; }
        const rec = { oid: id, end: !!a.get(sh.end), mode, slots };
        if (old && same(old, rec)) continue;
        if (cur === prev) cur = new Map(prev);
        cur.set(id, rec);
      }
    }
    F.G.push(cur);
    prev = cur;
  }
}

// Each trie's tree at step i: roots, children, letters, words, depths.
function structAt(F, i) {
  const G = F.G[i];
  const S = { roots: new Map(), kids: new Map(), letter: new Map(), parent: new Map(), word: new Map(), depth: new Map(), slot: new Map() };
  const claimed = new Set();
  for (const t of F.tables) {
    if (t.first > i) continue;
    const hp = snap(F, t.oid, i);
    if (!hp || !G.has(hp.root) || claimed.has(hp.root)) { S.roots.set(t.oid, null); continue; }
    S.roots.set(t.oid, hp.root);
    claimed.add(hp.root);
    const walk = (o, w, d) => {
      S.word.set(o, w);
      S.depth.set(o, d);
      const ks = d < 60 && claimed.size < 800 ? kidsOfRec(G.get(o)).filter((k) => G.has(k.oid) && !claimed.has(k.oid)) : [];
      for (const k of ks) { claimed.add(k.oid); S.letter.set(k.oid, k.letter); S.parent.set(k.oid, o); S.slot.set(k.oid, k.slot); }
      S.kids.set(o, ks.map((k) => k.oid));
      for (const k of ks) walk(k.oid, w + k.letter, d + 1);
    };
    walk(hp.root, '', 0);
  }
  return S;
}
function buildStruct(F) {
  F.struct = [];
  F.prunes = [];
  let real = null;
  for (let i = 0; i < F.steps.length; i++) {
    const s = structAt(F, i);
    let held = null;
    if (real) {
      const G = F.G[i];
      for (const [p, ks] of real.kids) {
        if (!s.kids.has(p)) continue;
        const now = new Set(kidsOfRec(G.get(p)).map((k) => k.oid));
        for (const k of ks) if (!now.has(k)) { F.prunes.push({ at: i, parent: p, child: k, letter: real.letter.get(k), slot: real.slot.get(k) }); held = real; }
      }
    }
    F.struct.push(held || s);
    real = s;
  }
}

// ── locals ──
// Every visible name at step i: {node}, {ref}, {list} or {val} (scalars, strings).
function visibleAt(F, i) {
  const st = F.steps[i];
  const roots = (st.mem && st.mem.roots) || {};
  const nodes = (st.mem && st.mem.nodes) || {};
  const G = F.G[i];
  const out = {};
  for (const [name, v] of Object.entries(st.locals || {})) {
    if (name === 'self') continue;
    const r = roots[name];
    if (isRef(r)) {
      const o = String(r.ref);
      const nd = nodes[o];
      if (G.has(o)) out[name] = { node: o };
      else if (nd && (nd.t === 'list' || nd.t === 'tuple')) out[name] = { list: nd.items.map((x) => (isRef(x) ? (G.has(String(x.ref)) ? { node: String(x.ref) } : { ref: String(x.ref) }) : x)) };
      else out[name] = { ref: o };
    } else if (v === null || typeof v === 'number' || typeof v === 'boolean' || typeof v === 'string') out[name] = { val: v };
  }
  return out;
}
const lastLocals = (c, i) => { let m = null; for (const [s, x] of c.locals || []) { if (s > i) break; m = x; } return m || {}; };
const pickName = (M, names, test) => names.find((n) => M[n] && test(M[n]));
const nodeOf = (M, names = NODE_NAMES) => { const n = pickName(M, names, (x) => 'node' in x || x.val === null); return n && M[n].node ? M[n].node : null; };
const valOf = (M, names, type) => { const n = pickName(M, names, (x) => 'val' in x && (!type || typeof x.val === type)); return n ? M[n].val : undefined; };
const listOf = (M, names = RESULT_NAMES) => { const n = pickName(M, names, (x) => 'list' in x); return n ? { name: n, items: M[n].list } : null; };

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

// ── analysis ──
export function analyse(steps) {
  const shape = findShape(steps);
  const F = analyseTables(steps, (st, oid) => trieAt(st, oid, shape), trieKind);
  F.shape = shape;
  F.tables = F.tables.filter(() => !!shape);
  if (!shape) { F.G = steps.map(() => new Map()); F.struct = []; F.prunes = []; return F; }
  buildG(F);
  buildStruct(F);
  const vis = steps.map((_, i) => visibleAt(F, i));
  F.bind = new Map();
  ownPass(F, vis, false);
  ownPass(F, vis, true);
  F.kids = new Map();
  for (const c of F.calls.values()) {
    const p = F.calls.get(c.parent);
    if (p) { if (!F.kids.has(p.id)) F.kids.set(p.id, []); F.kids.get(p.id).push(c); }
  }
  for (const list of F.kids.values()) list.sort((a, b) => a.start - b.start);
  // Loop lines per function: the first line that sees the loop variable, and the line before it.
  F.loops = new Map();
  for (const c of [...F.calls.values()].sort((a, b) => a.start - b.start)) {
    const names = LOOP_NAMES[c.kind];
    if (!names || F.loops.has(c.fn)) continue;
    const k = c.locals.findIndex(([, m]) => names.some((n) => n in m));
    if (k > 0) F.loops.set(c.fn, { body: steps[c.locals[k][0]].line, head: steps[c.locals[k - 1][0]].line });
  }
  for (const c of F.calls.values()) {
    c.S = c.locals.map(([s]) => s);
    const first = c.locals.length ? c.locals[0][1] : {};
    c.word = valOf(first, WORD_NAMES, 'string');
    if (c.word === undefined) { const e = Object.entries(first).find(([k, x]) => k in c.args && typeof x.val === 'string'); c.word = e ? e[1].val : undefined; }
    c.node = nodeOf(first) || (Object.entries(first).find(([k, x]) => k in c.args && x.node) || [])[1]?.node || null;
    const lp = F.loops.get(c.fn);
    c.body = lp ? lp.body : null;
    c.head = lp ? lp.head : null;
    let op = c;
    while (op.op !== null && F.calls.get(op.op)) op = F.calls.get(op.op);
    c.top = op;
  }
  // A find that fell off the trie: where, and on which letter.
  for (const c of F.calls.values()) {
    if (c.kind !== 'find' && c.kind !== 'insert') continue;
    if (c.kind === 'find' && c.hasRet && c.ret === null) {
      const M = lastLocals(c, c.retAt);
      const it = iterAt(F, c, c.retAt);
      c.fail = { parent: nodeOf(M), letter: c.word ? c.word[it] : '?', slot: valOf(M, INDEX_NAMES, 'number'), it };
    }
  }
  opFacts(F);
  return F;
}

export const trieFound = (F) => F.tables.length > 0;
const kidsOf = (F, c, kind) => (F.kids.get(c.id) || []).filter((k) => !kind || k.kind === kind);
const endOf = (c) => (c.hasRet ? c.retAt : c.end);
const frozenAt = (F, i) => F.prunes.find((p) => p.at === i) || null;
function iterAt(F, c, s) {
  if (c.body === null) return -1;
  let k = -1;
  for (const t of c.S) { if (t > s) break; if (F.steps[t].line === c.body) k++; }
  return k;
}
const within = (F, op) => [...F.calls.values()].filter((c) => inside(c, op)).sort((a, b) => a.start - b.start);
const countEnds = (F, i, root) => { const S = F.struct[i], G = F.G[i]; let n = 0; const walk = (o) => { if (G.get(o) && G.get(o).end) n++; for (const k of S.kids.get(o) || []) walk(k); }; if (root) walk(root); return n; };
const subtree = (S, o) => { const out = []; const walk = (x) => { out.push(x); for (const k of S.kids.get(x) || []) walk(k); }; if (o) walk(o); return out; };
const nodeCount = (S, root) => Math.max(0, subtree(S, root).length - 1);

// ── per top-level operation: moves, events, counts (Q9, Q10) ──
function opFacts(F) {
  for (const op of F.calls.values()) {
    if (op.op !== null) continue;
    const ev = [];
    const moves = [];
    const all = within(F, op);
    const end = endOf(op);
    for (const c of all) {
      if (c.kind === 'insert' || c.kind === 'find') {
        let prev = null;
        for (const [s, m] of c.locals) {
          const o = nodeOf(m);
          if (o && prev && o !== prev) {
            const created = !F.G[op.start].has(o);
            const letter = F.struct[s].letter.get(o) || '?';
            moves.push({ at: s, node: o, letter, created, kind: c.kind });
            ev.push({ at: s, group: c.kind === 'insert' ? (created ? 'new' : 'reuse') : 'walk', letter });
          }
          if (o) prev = o;
        }
        if (c.fail) ev.push({ at: c.retAt, short: `no '${c.fail.letter}'`, text: `no child '${c.fail.letter}' → the path stops` });
      } else if (c.kind === 'deleteFrom' && c.parent !== null && F.calls.get(c.parent) && F.calls.get(c.parent).kind === 'deleteFrom') {
        const letter = F.struct[c.start].letter.get(c.node) || '?';
        moves.push({ at: c.start, node: c.node, letter, created: false, kind: 'delete' });
        ev.push({ at: c.start, group: 'down', letter });
      } else if (c.kind === 'collect') {
        let prev = null, prevS = -1;
        for (const [s, m] of c.locals) {
          const l = listOf(m);
          const n = l ? l.items.length : 0;
          const kid = kidsOf(F, c, 'collect').some((y) => y.start > prevS && y.start < s);
          if (prev !== null && n > prev && !kid) ev.push({ at: s, group: 'found', letter: String(l.items[n - 1]) });
          prev = n;
          prevS = s;
        }
      }
    }
    // Marks and unmarks inside the operation.
    for (let s = op.start + 1; s <= end; s++) {
      const a = F.G[s - 1], b = F.G[s];
      if (a === b) continue;
      for (const [o, r] of b) {
        const q = a.get(o);
        if (!q || q.end === r.end) continue;
        const l = F.struct[s].letter.get(o) || F.struct[s - 1].letter.get(o) || '?';
        ev.push(r.end ? { at: s, short: `mark ${l} ●`, text: `mark ${l}: a word ends here` } : { at: s, short: `unmark ${l}`, text: `unmark ${l}: no word ends here now` });
      }
    }
    const prunes = F.prunes.filter((p) => p.at > op.start && p.at <= end);
    for (const p of prunes) ev.push({ at: p.at, short: `prune ${p.letter}`, text: `prune ${p.letter}: no word needs it` });
    // The first node delete keeps: where the pruning stops.
    let stop = null;
    if (op.kind === 'delete') {
      const df = all.filter((c) => c.kind === 'deleteFrom' && c.hasRet && c.ret === false).sort((a, b) => a.retAt - b.retAt)[0];
      if (df) {
        const G = F.G[df.retAt], S = F.struct[df.retAt];
        const isRoot = S.parent.get(df.node) === undefined;
        const below = subtree(S, df.node).filter((o) => o !== df.node && G.get(o) && G.get(o).end).map((o) => S.word.get(o));
        stop = { at: df.retAt, node: df.node, letter: isRoot ? 'root' : S.letter.get(df.node), root: isRoot, end: !!(G.get(df.node) && G.get(df.node).end), word: S.word.get(df.node), below };
        if (!isRoot) ev.push({ at: df.retAt, short: `keep ${stop.letter}`, text: stop.end ? `keep ${stop.letter}: "${stop.word}" ends there` : `keep ${stop.letter}: it still leads to ${stop.below.join(', ')}` });
      }
      const sr = all.find((c) => c.kind === 'search' && c.parent === op.id);
      if (sr && sr.hasRet && sr.ret === false) ev.push({ at: sr.retAt, short: 'not stored', text: `"${op.word}" is not stored` });
    }
    if (op.kind === 'insert' && !op.exc) {
      const marked = ev.some((e) => e.short && e.short.startsWith('mark'));
      if (!marked) ev.push({ at: end, short: 'already a word', text: `"${op.word}" is already stored` });
    }
    if (op.kind === 'search' && op.hasRet) {
      const fd = all.find((c) => c.kind === 'find');
      if (fd && !fd.fail) ev.push({ at: op.retAt, short: op.ret ? 'word end ✓' : 'not a word end', text: op.ret ? 'a word ends here → True' : 'no word ends here → False' });
    }
    if (op.exc) {
      const ck = all.find((c) => c.kind === 'check' && c.exc);
      const bad = ck ? valOf(lastLocals(ck, ck.end), CHAR_NAMES, 'string') : null;
      op.bad = bad;
      ev.push({ at: op.excAt, short: bad ? `'${bad}' not a–z` : op.exc, text: bad ? `'${bad}' is not a lowercase letter → ValueError` : op.exc });
    }
    op.chain = ev.sort((a, b) => a.at - b.at);
    op.moves = moves;
    op.prunes = prunes;
    op.stop = stop;
    op.fail = (all.find((c) => c.kind === 'find' && c.fail) || {}).fail || null;
  }
}

// ── labels ──
const escHtml = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const muted = (s) => `<span class="tp-cap-muted">${s}</span>`;
const err = (s) => `<b class="bst-cap-err">${s}</b>`;
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
const q = (s) => `"${escHtml(s)}"`;
const ql = (s) => `'${escHtml(s)}'`;
const valText = (F, i, v) => {
  if (v === true) return 'True';
  if (v === false) return 'False';
  if (v === null || v === undefined) return 'None';
  if (typeof v === 'string' && /^TrieNode instance|instance \{/.test(v)) return 'node';
  return py(v, 18);
};
function argText(F, c, k, v, lab) {
  const first = c.locals.length ? c.locals[0][1] : {};
  if (first[k] && first[k].node) return lab(first[k].node);
  if (first[k] && first[k].ref) { const t = F.tables.find((x) => x.oid === first[k].ref); return t ? t.name : k; }
  if (typeof v === 'string' && /instance \{/.test(v)) return k;
  return py(v, 14);
}
const trieName = (F, oid) => { const t = F.tables.find((x) => x.oid === oid); return t ? t.name : 'trie'; };
function opLabel(F, op, lab) {
  const name = trieName(F, op.oid);
  const a = Object.entries(op.args).filter(([k]) => k !== 'self');
  if (op.kind === 'len') return `len(${name})`;
  return `${name}.${op.fn}(${a.map(([k, v]) => (typeof v === 'string' && op.word === v ? `"${v}"` : argText(F, op, k, v, lab))).join(', ')})`;
}

// ── the view model of one step ──
export function frameAt(F, i) {
  const st = F.steps[i];
  const out = {
    tries: [], struct: null, nodes: new Map(), kids: new Map(), labels: new Map(), words: new Map(), ghosts: [], marks: new Map(), edges: new Map(),
    tags: [], wordRow: null, slotRow: null, collect: null, rules: null, chain: null, counters: null, caption: '', stack: [], op: null,
    badge: null, flashes: new Map(), freeze: null,
  };
  const metas = F.tables.filter((t) => t.first <= i);
  if (!F.shape || !metas.length) { out.caption = 'No trie yet.'; return out; }
  const G = F.G[i];
  const S = F.struct[i];
  const fz = frozenAt(F, i);
  out.struct = S;
  out.nodes = G;
  out.freeze = fz;
  out.tries = metas.map((t) => ({ oid: t.oid, name: t.name, snap: snap(F, t.oid, i), root: S.roots.get(t.oid) })).filter((x) => x.snap && x.root);
  const frames = (st.stack || []).map((e) => F.calls.get(e.id)).filter(Boolean);
  const rets = new Map((st.ret || []).map((r) => [r.id, r.value]));
  const inner = frames[frames.length - 1] || null;
  const raw = (st.stack || []).slice(-1)[0];
  const rawNode = raw && raw.oid != null && G.has(String(raw.oid)) && (!inner || raw.id !== inner.id) ? String(raw.oid) : null;
  // The running top-level operation, else the last one (it lingers until the next starts).
  let op = frames.find((c) => c.op === null) || null;
  const live = !!op;
  if (!op) for (const c of F.calls.values()) if (c.op === null && c.start <= i && (!op || c.start > op.start)) op = c;

  // Drawn structure: the tree, plus a node being built and a missing child (ghosts).
  for (const [o, ks] of S.kids) out.kids.set(o, ks);
  for (const [o, l] of S.letter) out.labels.set(o, l);
  for (const o of S.kids.keys()) if (G.get(o) && G.get(o).end) out.words.set(o, S.word.get(o));
  const addUnder = (parent, id, letter, slot) => {
    if (!out.kids.has(parent)) return;
    const ks = [...out.kids.get(parent)];
    const pos = ks.findIndex((k) => { const s = S.slot.get(k); return typeof s === 'number' && typeof slot === 'number' ? s > slot : String(out.labels.get(k)) > String(letter); });
    ks.splice(pos < 0 ? ks.length : pos, 0, id);
    out.kids.set(parent, ks);
    out.labels.set(id, letter);
    out.kids.set(id, out.kids.get(id) || []);
  };
  const ins = [...frames].reverse().find((c) => c.kind === 'insert');
  if (rawNode && !S.kids.has(rawNode) && ins) {
    const M = lastLocals(ins, i);
    const p = nodeOf(M);
    const ch = valOf(M, CHAR_NAMES, 'string');
    const slot = valOf(M, INDEX_NAMES, 'number');
    if (p) { addUnder(p, rawNode, ch || '?', slot); out.ghosts.push({ id: rawNode, kind: 'new' }); }
  }
  const fd = op && live ? within(F, op).find((c) => c.kind === 'find' && c.fail && c.S.some((s) => s <= i)) : null;
  if (fd) {
    const M = lastLocals(fd, i);
    const atFail = iterAt(F, fd, i) === fd.fail.it && valOf(M, INDEX_NAMES, 'number') === fd.fail.slot && (i > fd.S[fd.S.findIndex((s) => F.steps[s].line === fd.body && iterAt(F, fd, s) === fd.fail.it)] || i > fd.end);
    if ((atFail || i > fd.end) && fd.fail.parent && out.kids.has(fd.fail.parent)) {
      const gid = `ghost:${fd.fail.parent}:${fd.fail.slot}`;
      addUnder(fd.fail.parent, gid, fd.fail.letter, fd.fail.slot);
      out.ghosts.push({ id: gid, kind: 'missing' });
    }
  }
  const lab = (o) => (o === null || o === undefined ? 'None' : out.labels.has(o) ? out.labels.get(o) : [...S.roots.values()].includes(o) ? 'root' : '?');
  const KL = (o) => (o === null || o === undefined ? 'None' : `<b>${escHtml(lab(o))}</b>`);

  // Marks.
  const mark = (o, m) => { if (o && !out.marks.has(o)) out.marks.set(o, m); };
  const L = inner ? lastLocals(inner, i) : {};
  const cur = inner ? nodeOf(L) : null;
  for (const g of out.ghosts) mark(g.id, g.kind === 'new' ? 'new' : 'ghost');
  if (fz) { mark(fz.child, 'gone'); out.edges.set(`${fz.parent}>${fz.child}`, 'cut'); }
  if (inner && inner.kind === 'hasKids') mark(inner.node, 'active');
  mark(cur, 'active');
  if (inner && inner.kind === 'deleteFrom') {
    // About to prune: the child that said True.
    const n = inner.S[inner.S.indexOf(i) + 1];
    if (n !== undefined && F.prunes.some((p) => p.at === n || p.at === n - 0)) { const p = F.prunes.find((x) => x.at <= n && x.at > i); if (p) { out.marks.set(p.child, 'prune'); out.edges.set(`${p.parent}>${p.child}`, 'cut'); } }
  }
  // The path from the root to the active node.
  const pathTo = (o) => { const p = []; let x = o; while (x && S.parent.has(x)) { x = S.parent.get(x); p.push(x); } return p; };
  const active = cur || (inner && inner.kind === 'hasKids' ? inner.node : null);
  if (active) for (const o of pathTo(active)) mark(o, 'path');
  if (op && live && op.kind === 'insert') for (const o of S.kids.keys()) if (!F.G[op.start].has(o)) mark(o, 'new');
  // Autocomplete: the subtree under the prefix lit, the rest dimmed, finished nodes done.
  const wf = op && live && op.kind === 'words' ? op : null;
  const prefixNode = wf ? nodeOf(lastLocals(wf, i)) : null;
  if (prefixNode && within(F, wf).some((c) => c.kind === 'collect' && c.start <= i)) {
    const sub = new Set(subtree(S, prefixNode));
    for (const c of within(F, wf)) if (c.kind === 'collect' && c.hasRet && c.retAt < i) mark(c.node, 'done');
    for (const c of frames) if (c.kind === 'collect' && c !== inner) mark(c.node, 'path');
    for (const o of sub) mark(o, 'sub');
    for (const o of S.kids.keys()) if (!sub.has(o)) mark(o, 'dim');
  }

  // Rules (Q8): dead branches, the word count, the slot count; paused while frozen.
  const exempt = new Set();
  if (op && live && op.kind === 'insert') for (const o of S.kids.keys()) if (!F.G[op.start].has(o)) exempt.add(o);
  const dead = [], wrongCount = [], slotBad = [];
  let listMode = true;
  for (const t of out.tries) {
    for (const o of subtree(S, t.root)) {
      const r = G.get(o);
      if (!r) continue;
      if (r.mode !== 'list') listMode = false;
      else if (r.slots.length !== 26) slotBad.push(o);
      if (o !== t.root && !(S.kids.get(o) || []).length && !r.end && !exempt.has(o)) dead.push(o);
    }
    if (t.snap.count !== null && t.snap.count !== countEnds(F, i, t.root)) wrongCount.push(t.oid);
  }
  const items = [{ n: '1', text: 'every leaf ends a word', ok: !dead.length }];
  if (out.tries.some((t) => t.snap.countName)) items.push({ n: '2', text: `${out.tries[0].snap.countName || 'count'} = word ends`, ok: !wrongCount.length });
  if (listMode) items.push({ n: '3', text: '26 slots, slot i = chr(97 + i)', ok: !slotBad.length });
  out.rules = { paused: !!fz, items };
  if (!fz) for (const o of [...dead, ...slotBad]) if (!['prune', 'gone', 'ghost', 'new'].includes(out.marks.get(o))) out.marks.set(o, 'bad');

  // Flashes: a word end set or cleared, a node attached.
  if (i > 0) {
    const Gp = F.G[i - 1];
    for (const o of S.kids.keys()) {
      const a = Gp.get(o), b = G.get(o);
      if (a && b && a.end !== b.end) out.flashes.set(o, 'tr-endflash');
    }
    const Sp = F.struct[i - 1];
    for (const o of S.kids.keys()) if (!Sp.kids.has(o) && S.parent.has(o)) out.flashes.set(o, 'tr-newflash');
  }

  // Tags (Q11): the innermost frame's node locals.
  if (inner) for (const [name, x] of Object.entries(L)) if (x.node && out.kids.has(x.node)) out.tags.push({ name, target: x.node });

  // Word cursor (Q6).
  out.wordRow = wordRow(F, i, frames, inner, op, live);
  // Slot strip (Q5): the active node's children.
  const slotNode = active || (rawNode && out.kids.has(rawNode) ? rawNode : null);
  if (slotNode && G.get(slotNode) && inner && inner.kind !== 'check') {
    const r = G.get(slotNode);
    const idx = valOf(L, INDEX_NAMES, 'number');
    const shown = idx !== undefined && indexFor(inner, i) === slotNode ? idx : undefined;
    const cells = r.mode === 'dict'
      ? kidsOfRec(r).map((k) => ({ letter: k.letter, oid: k.oid, lit: false }))
      : r.slots.map((o, j) => ({ letter: letterAt(j), oid: o, lit: j === shown }));
    out.slotRow = { node: slotNode, label: lab(slotNode), mode: r.mode, cells, index: shown };
  }

  // Result chips (Q15): the words list of the running / last autocomplete.
  const wop = op && op.kind === 'words' ? op : null;
  if (wop) {
    const deep = [...frames].reverse().find((c) => c.kind === 'collect' || c.kind === 'words');
    const src = deep ? lastLocals(deep, i) : lastLocals(wop, Math.min(i, endOf(wop)));
    let l = listOf(src);
    if (!l && !live && Array.isArray(wop.ret)) l = { name: 'words', items: wop.ret };
    if (l) {
      const prev = i > 0 && deep ? listOf(lastLocals(deep, i - 1)) : null;
      out.collect = { name: l.name, items: l.items.map(String), fresh: !!(prev && l.items.length > prev.items.length), done: !live };
    }
  }

  // Header: op, chain, counters, stack.
  const t0 = (op && out.tries.find((t) => t.oid === op.oid)) || out.tries[0];
  if (t0) {
    const nodes = nodeCount(S, t0.root);
    let height = 0;
    for (const o of subtree(S, t0.root)) height = Math.max(height, S.depth.get(o) || 0);
    const extra = [['nodes', nodes], ['height', height]];
    if (op && (op.kind === 'insert' || op.kind === 'delete' || op.kind === 'search' || op.kind === 'prefix' || op.kind === 'words')) {
      const mv = op.moves.filter((m) => m.at <= i);
      extra.push(['letters walked', mv.length]);
      if (op.kind === 'insert') extra.push(['created', mv.filter((m) => m.created).length], ['reused', mv.filter((m) => !m.created).length]);
      if (op.kind === 'delete') extra.push(['pruned', op.prunes.filter((p) => p.at <= i).length]);
      if (op.kind === 'words') extra.push(['visited', within(F, op).filter((c) => c.kind === 'collect' && c.start <= i).length]);
    }
    out.counters = { size: t0.snap.count !== null ? t0.snap.count : countEnds(F, i, t0.root), sizeName: `${t0.name}.${t0.snap.countName || 'words'}`, extra };
  }
  if (op) {
    out.op = { label: opLabel(F, op, lab), live };
    if (op.exc && op.excAt <= i) out.badge = { kind: 'err', text: op.exc };
    const ev = (op.chain || []).filter((e) => e.at <= i);
    if (ev.length) {
      const chain = [];
      ev.forEach((e, k) => {
        const curE = k === ev.length - 1;
        const prev = chain[chain.length - 1];
        if (e.group && prev && prev.group === e.group) { prev.letters.push(e.letter); prev.current = curE; return; }
        chain.push(e.group ? { group: e.group, letters: [e.letter], current: curE } : { short: e.short, text: e.text, current: curE });
      });
      for (const c of chain) if (c.group) { c.short = c.group === 'found' ? `found ${c.letters.join(', ')}` : `${c.group} ${c.letters.join(' ')}`; c.text = c.short; }
      out.chain = chain;
    }
  }
  out.stack = [...frames].reverse().map((c) => ({
    label: `${c.fn}(${Object.entries(c.args).filter(([k]) => k !== 'self').slice(0, 3).map(([k, v]) => `${k}=${argText(F, c, k, v, lab)}`).join(', ')})`,
    active: c === inner && !rets.has(c.id),
    ret: rets.has(c.id) ? valText(F, i, rets.get(c.id)) : null,
  }));
  out.caption = caption(F, i, out, { op, live, frames, rets, inner, fz, rawNode, ins, lab, KL, t0 }) || '';
  return out;
}

// The node `index` was computed for: the node local at the step index last changed.
function indexFor(c, i) {
  let at = null, prev;
  for (const [s, m] of c.locals) {
    if (s > i) break;
    const v = valOf(m, INDEX_NAMES, 'number');
    if (v !== undefined && v !== prev) at = m;
    prev = v;
  }
  return at ? nodeOf(at) || c.node : null;
}

function wordRow(F, i, frames, inner, op, live) {
  const rev = [...frames].reverse();
  const cl = rev.find((c) => c.kind === 'collect');
  if (cl) {
    const sofar = valOf(lastLocals(cl, i), SOFAR_NAMES, 'string');
    if (typeof sofar === 'string') return { label: 'word so far', letters: [...sofar].map((ch) => ({ ch, st: 'done' })) };
  }
  const df = rev.find((c) => c.kind === 'deleteFrom');
  if (df && df.word !== undefined) {
    const d = valOf(lastLocals(df, i), DEPTH_NAMES, 'number');
    return { label: `delete_from depth ${d}`, letters: [...df.word].map((ch, k) => ({ ch, st: k < d ? 'done' : k === d ? 'cur' : '' })) };
  }
  const w = rev.find((c) => (c.kind === 'check' || c.kind === 'insert' || c.kind === 'find') && c.word !== undefined);
  if (w) {
    const it = iterAt(F, w, i);
    const ownSteps = w.S.filter((s) => s <= i);
    const lastLine = ownSteps.length ? F.steps[ownSteps[ownSteps.length - 1]].line : null;
    const done = w.hasRet && w.retAt <= i ? w.word.length : null;
    const exited = !w.fail && w.S.some((s) => s <= i && F.steps[s].line === w.head && iterAt(F, w, s) === w.word.length - 1 && w.S.some((b) => b < s && F.steps[b].line === w.body && iterAt(F, w, b) === w.word.length - 1));
    const k = w.fail && done !== null ? w.fail.it : done !== null || exited ? w.word.length : it;
    const bad = w.kind === 'check' && it >= 0 && !/^[a-z]$/.test(w.word[it]) && lastLine !== w.head ? it : w.fail && it === w.fail.it && lastLine !== w.body ? it : -1;
    return {
      label: `${w.fn}(${JSON.stringify(w.word)})`,
      letters: [...w.word].map((ch, j) => ({ ch, st: j === bad ? 'bad' : j < k ? 'done' : j === k ? 'cur' : '' })),
    };
  }
  if (op && live && op.word !== undefined) {
    const fd = within(F, op).filter((c) => c.kind === 'find' && c.hasRet && c.retAt <= i).pop();
    const upto = fd ? (fd.fail ? fd.fail.it : op.word.length) : 0;
    return { label: `${op.fn}(${JSON.stringify(op.word)})`, letters: [...op.word].map((ch, j) => ({ ch, st: j < upto ? 'done' : fd && fd.fail && j === upto ? 'bad' : '' })) };
  }
  return null;
}

// ── captions ──
const QUERIES = ['len', 'search', 'prefix', 'words', 'other'];
function summary(F, op, i, label, x) {
  const { lab } = x;
  const end = Math.min(i, endOf(op));
  const S = F.struct[end];
  const t = snap(F, op.oid, end);
  const root = S.roots.get(op.oid);
  const words = t && t.count !== null ? t.count : countEnds(F, end, root);
  const tail = `words ${words}, nodes ${nodeCount(S, root)}`;
  const w = op.word;
  const spaced = w ? escHtml([...w].join(' ')) : '';
  if (op.exc) {
    if (op.exc === 'ValueError') return `${label} raised <b>ValueError</b> — ${op.bad ? `${ql(op.bad)} is not a lowercase letter a–z` : 'a bad letter'}; nothing was changed`;
    return `${label} raised <b>${escHtml(op.exc)}</b>`;
  }
  const ret = op.hasRet ? op.ret : undefined;
  switch (op.kind) {
    case 'len': return `${label} → <b>${escHtml(py(ret))}</b>`;
    case 'insert': {
      const reused = op.moves.filter((m) => !m.created).map((m) => m.letter);
      const made = op.moves.filter((m) => m.created).map((m) => m.letter);
      const dup = !op.chain.some((e) => e.short && e.short.startsWith('mark'));
      return `${label} done — ${reused.length ? `reused ${escHtml(reused.join(' '))}` : 'no shared prefix'}${made.length ? `, new ${escHtml(made.join(' '))}` : ', no new nodes'} · ${dup ? `${q(w)} was already stored — nothing changes` : `mark ${escHtml(w.slice(-1))}`} · ${tail} · work ${plural(w.length, 'letter')}`;
    }
    case 'search': {
      if (op.fail) return `${label} → <b>False</b> — ${op.fail.parent ? KLt(F, end, op.fail.parent, lab) : 'the root'} has no child ${ql(op.fail.letter)}: the path stops after ${q(w.slice(0, op.fail.it))}`;
      return ret ? `${label} → <b>True</b> — the path ${spaced} ends at a word end` : `${label} → <b>False</b> — the path ${spaced} exists, but no word ends at its last ${ql(w.slice(-1))}: ${q(w)} is only a prefix`;
    }
    case 'prefix':
      if (op.fail) return `${label} → <b>False</b> — ${KLt(F, end, op.fail.parent, lab)} has no child ${ql(op.fail.letter)}`;
      return `${label} → <b>True</b> — the path ${spaced || '(empty)'} exists; a word end is not needed`;
    case 'words': {
      const list = Array.isArray(ret) ? ret : [];
      if (op.fail) return `${label} → <b>[]</b> — no path for ${q(w)}, so no words`;
      if (!list.length) return `${label} → <b>[]</b> — no word below ${q(w)}`;
      return `${label} → <b>${escHtml(py(list, 60))}</b> — ${plural(list.length, 'word')} below ${w ? q(w) : 'the root'}, in a → z order (slot order)`;
    }
    case 'delete': {
      if (ret === false) return `${label} → <b>False</b> — ${q(w)} is not stored: nothing changes`;
      const pr = op.prunes.map((p) => p.letter);
      const s = op.stop;
      const stopText = s ? (s.root ? ', up to the root' : `, stop at ${escHtml(s.letter)} (${s.end ? `${q(s.word)} ends there` : `still leads to ${escHtml(s.below.join(', '))}`})`) : '';
      return `${label} → <b>True</b> — unmark ${escHtml(w.slice(-1))}${pr.length ? `, prune ${escHtml(pr.join(', '))}` : ', no node removed'}${stopText} · ${tail}`;
    }
    default: return ret !== undefined && ret !== null ? `${label} → <b>${escHtml(valText(F, end, ret))}</b>` : `${label} done`;
  }
}
const allLetters = (w) => (w.length === 1 ? 'the only letter' : `all ${w.length} letters`);
const KLt = (F, i, o, lab) => (o ? `<b>${escHtml(lab(o))}</b>` : 'the root');

function caption(F, i, out, x) {
  const { op, live, inner, rawNode, ins, lab, KL, t0, fz } = x;
  const G = F.G[i];
  const S = F.struct[i];
  if (rawNode) {
    const r = G.get(rawNode);
    const M = ins ? lastLocals(ins, i) : {};
    const ch = valOf(M, CHAR_NAMES, 'string');
    const filled = r && r.slots.length;
    if (!ins) return filled ? `the root node: ${r.mode === 'dict' ? 'no children yet' : `${r.slots.length} empty slots`}, not a word end — it stands for the empty prefix ""` : 'TrieNode(): set up the root\'s fields';
    return filled ? `new node for ${ql(ch || '?')}: ${r.mode === 'dict' ? 'no children yet' : `${r.slots.length} empty slots (all None)`}, not a word end` : `TrieNode(): a new node for ${ql(ch || '?')} — set up its fields`;
  }
  const trieCap = () => (t0 ? `${escHtml(t0.name)}: ${plural(countEnds(F, i, t0.root), 'word')}, ${plural(nodeCount(S, t0.root), 'node')} below the root` : '');
  if (!op) return trieCap();
  const label = escHtml(opLabel(F, op, lab));
  if (!live) return summary(F, op, i, label, x);
  const c = inner;
  if (!c) return label;
  const k = c.S.indexOf(i);
  if (k < 0) return label;
  const ret = c.hasRet && c.retAt === i;
  if (ret && c === op) return summary(F, op, i, label, x);
  const n = k + 1 < c.S.length ? c.S[k + 1] : undefined;
  const M = lastLocals(c, i), N = n !== undefined ? lastLocals(c, n) : M;
  const line = F.steps[i].line;
  const prevLine = k > 0 ? F.steps[c.S[k - 1]].line : null;
  const between = kidsOf(F, c).find((y) => y.start > i && (n === undefined || y.start < n));
  const fn = escHtml(c.fn);
  const w = c.word;
  const node = nodeOf(M), nodeN = nodeOf(N);
  const ch = valOf(M, CHAR_NAMES, 'string');
  const idx = valOf(M, INDEX_NAMES, 'number'), idxN = valOf(N, INDEX_NAMES, 'number');
  const it = iterAt(F, c, i), itN = n !== undefined ? iterAt(F, c, n) : it;
  const Gn = n !== undefined ? F.G[n] : G;
  const endSet = (o) => o && G.get(o) && Gn.get(o) && G.get(o).end !== Gn.get(o).end;
  const tn = n !== undefined ? snap(F, c.oid, n) : null, tc = snap(F, c.oid, i);
  const countMoved = tn && tc && tn.count !== tc.count;
  const pre = fz ? `${muted(`${escHtml(fz.letter)} is gone (slot ${escHtml(String(fz.slot))} = None).`)} ` : '';
  const ordText = (letter, v) => `index = ord(${ql(letter)}) − ord("a") = ${letter.charCodeAt(0)} − 97 = <b>${v}</b> → slot ${v}`;

  switch (c.kind) {
    case 'len': return `len(${escHtml(trieName(F, c.oid))}) → ${escHtml(tc.countName || 'count')} = <b>${tc.count}</b>`;
    case 'check': {
      if (ret) return `every letter of ${q(w)} is a–z ✓ → go on`;
      if (line === c.head) return itN > it ? `check letter ${itN + 1} of ${w.length}: ${ql(w[itN])}` : (w.length ? `${allLetters(w)} ${w.length === 1 ? 'is' : 'are'} a–z ✓` : 'no letters to check ✓');
      const bad = ch !== undefined && !/^[a-z]$/.test(ch);
      if (line === c.body) return bad ? `is ${ql(ch)} in a–z? <b>no</b> → ${err('raise ValueError')}` : `is ${ql(ch)} in a–z? <b>yes</b> ✓`;
      return `${err('raise ValueError')}: ${ql(ch)} has no slot — nothing was changed, the check runs before any node is made`;
    }
    case 'insert': case 'find': {
      const ins2 = c.kind === 'insert';
      if (ret) {
        if (c.fail) return `${err('return None')}: no node for ${ql(c.fail.letter)} under ${KL(c.fail.parent)}`;
        return ins2 ? `${fn} done` : `the path ${q(w)} exists → return its last node ${KL(node)}`;
      }
      if (between && between.kind === 'check') return `${fn}(${q(w)}): first check_word — every letter must be a–z ${ins2 ? 'before any node is made' : 'to have a slot'}`;
      if (!node && nodeN) return `start at the root: ${escHtml(pickName(N, NODE_NAMES, (y) => 'node' in y))} = root, the empty prefix ""`;
      if (line === c.head) {
        if (itN > it) return `letter ${itN + 1} of ${w.length}: ${escHtml(pickName(N, CHAR_NAMES, () => true) || 'char')} = ${ql(w[itN])}`;
        return ins2 ? `${allLetters(w)} walked → ${KL(node)} is the node of the last letter` : (w.length ? `${allLetters(w)} found → return ${KL(node)}` : `the empty prefix: nothing to walk → return ${KL(node)}`);
      }
      if (line === c.body && idxN !== undefined) return ordText(ch, idxN);
      const r = G.get(node), rn = node ? Gn.get(node) : null;
      if (ins2 && r && rn && idx !== undefined && !r.slots[idx] && rn.slots[idx]) return `children[${idx}] = TrieNode(): the new node for ${ql(ch)} goes into slot ${idx} of ${KL(node)}`;
      if (node && nodeN && nodeN !== node) {
        const made = ins && op.moves.some((m) => m.node === nodeN && m.created);
        return `follow ${ql(lab(nodeN))} down: ${escHtml(pickName(N, NODE_NAMES, (y) => 'node' in y))} = ${KL(nodeN)}${ins2 ? (made ? muted(' — the node just made') : muted(` — shared with words already stored`)) : ''}`;
      }
      if (ins2 && endSet(node)) return `mark ${KL(node)} as a word end: the path ${escHtml([...w].join(' '))} now spells ${q(w)} ●`;
      if (countMoved) return `${escHtml(tc.countName)} ${tc.count} → <b>${tn.count}</b>`;
      if (prevLine === c.body && idx !== undefined && r) {
        const prefix = w.slice(0, it + 1);
        if (!r.slots[idx]) return ins2 ? `is slot ${idx} (${ql(ch)}) of ${KL(node)} empty? <b>yes</b> → no path for ${q(prefix)} yet: make a node` : `is slot ${idx} (${ql(ch)}) of ${KL(node)} empty? <b>yes</b> → no stored word starts with ${q(prefix)}`;
        return ins2 ? `is slot ${idx} (${ql(ch)}) of ${KL(node)} empty? <b>no</b> → ${ql(ch)} is already there: reuse it (shared prefix ${q(prefix)})` : `slot ${idx} (${ql(ch)}) of ${KL(node)} holds a node → keep walking`;
      }
      if (!ins2 && n !== undefined && n === c.retAt && !c.fail) return `return ${KL(node)}: the node where ${q(w)} ends`;
      if (!ins2 && n !== undefined && n === c.retAt && c.fail) return `${err('return None')}: the path stops — ${q(w.slice(0, it + 1))} is not in the trie`;
      if (ins2 && r) return r.end ? `is ${KL(node)} already a word end? <b>yes</b> → ${q(w)} is already stored: nothing changes` : `is ${KL(node)} a word end yet? <b>no</b> → mark it`;
      return `${fn}`;
    }
    case 'search': {
      if (ret) return `${fn} → <b>${valText(F, i, c.ret)}</b>`;
      const fdc = kidsOf(F, c, 'find')[0];
      if (!fdc || fdc.start > i) return `${fn}(${q(w)}): walk the path first (find_node), then test the end mark`;
      if (!node) return `find_node gave None → the path is missing → <b>False</b>`;
      const e = G.get(node) && G.get(node).end;
      return `the path ends at ${KL(node)}; is it a word end? ${e ? '<b>yes</b> → True' : `<b>no</b> → False: ${q(w)} is only a prefix of stored words`}`;
    }
    case 'prefix': {
      if (ret) return `${fn} → <b>${valText(F, i, c.ret)}</b>${c.ret ? muted(' — the path exists; a word end is not needed') : ''}`;
      return `${fn}(${q(w)}): only the path has to exist (find_node), not a word end`;
    }
    case 'words': {
      if (ret) return `${fn} → ${escHtml(py(c.ret, 50))}`;
      if (between && between.kind === 'find') return `walk down to the end of ${w ? q(w) : 'the empty prefix (the root)'} (find_node)`;
      if (n !== undefined && n === c.retAt && listOf(M)) return `return ${escHtml(listOf(M).name)} = ${escHtml(py(listOf(M).items, 60))}`;
      if (between && between.kind === 'collect') return `collect_words(${KL(node)}, ${q(w)}, words): depth first from ${KL(node)}`;
      if (!listOf(M) && listOf(N)) return `${escHtml(listOf(N).name)} = []: the results go here`;
      if (kidsOf(F, c, 'find').some((y) => y.hasRet && y.retAt < i)) return node ? `${q(w)} ends at ${KL(node)} → collect every word below it` : `no path for ${q(w)} → no words`;
      return `${fn}(${q(w)})`;
    }
    case 'collect': {
      const sofar = valOf(M, SOFAR_NAMES, 'string') ?? '';
      const child = nodeOf(M, CHILD_NAMES);
      const l = listOf(M), lN = listOf(N);
      if (ret) { const p = F.calls.get(c.parent); return `all slots of ${KL(c.node)} checked → back ${p && p.kind === 'collect' ? `up to ${KL(p.node)}` : `to ${escHtml(p ? p.fn : 'the caller')}`}`; }
      if (between && between.kind === 'collect') return `collect_words(${KL(child)}, ${q(sofar + lab(child))}, words): one level down`;
      if (lN && l && lN.items.length > l.items.length) return `words.append(${q(sofar)}) → ${escHtml(py(lN.items, 60))}`;
      if (i === c.start) return G.get(c.node) && G.get(c.node).end ? `at ${KL(c.node)} (${sofar ? q(sofar) : 'the empty prefix'}): is it a word end? <b>yes</b> → add ${q(sofar)}` : `at ${KL(c.node)} (${sofar ? q(sofar) : 'the empty prefix'}): a word end? <b>no</b> → nothing to add here`;
      if (between && between.kind === 'collect') return `collect_words(${KL(child)}, ${q(sofar + lab(child))}, words): one level down`;
      if (line === c.head) return itN > it ? `look at slot ${idxN} (${ql(letterAt(idxN))})` : `all ${G.get(c.node) ? G.get(c.node).slots.length : 26} slots of ${KL(c.node)} checked`;
      if (line === c.body) return child ? `slot ${idx} (${ql(letterAt(idx))}) holds ${KL(child)} → go down: ${q(sofar)} + ${ql(lab(child))} = ${q(sofar + lab(child))}` : `slot ${idx} (${ql(letterAt(idx))}) is empty → skip`;
      return `${fn}(${KL(c.node)})`;
    }
    case 'deleteFrom': {
      const d = valOf(M, DEPTH_NAMES, 'number');
      const me = c.node;
      const r = G.get(me);
      const child = nodeOf(M, CHILD_NAMES), childN = nodeOf(N, CHILD_NAMES);
      const isRoot = !S.parent.has(me) && [...S.roots.values()].includes(me);
      if (ret) {
        if (isRoot && c.parent && F.calls.get(c.parent) && F.calls.get(c.parent).kind !== 'deleteFrom') return `the root returns ${valText(F, i, c.ret)} — delete ignores it: the root itself is never removed`;
        if (c.ret === true) return `${pre}return <b>True</b>: ${KL(me)} ends no word and has no children → its parent may prune it`;
        const below = subtree(S, me).filter((o) => o !== me && G.get(o) && G.get(o).end).map((o) => S.word.get(o));
        const stopHere = op.stop && op.stop.node === me && op.stop.at === i;
        return `${pre}return <b>False</b>: ${KL(me)} ${r && r.end ? `ends the word ${q(S.word.get(me))}` : `still leads to ${escHtml(below.join(', '))}`} → keep it${stopHere ? muted(' — the pruning stops here') : ''}`;
      }
      if (i === c.start) return d === w.length ? `depth ${d} = len(${q(w)}) → ${KL(me)} is the node of the last letter → unmark it` : `depth ${d} &lt; ${w.length} → go down along ${ql(w[d])}`;
      if (endSet(me)) return `unmark ${KL(me)}: is_end_of_word = False — ${q(w)} is no longer stored (no node goes yet)`;
      if (idxN !== undefined && idx === undefined) return ordText(w[d], idxN);
      if (childN && !child) return `child = children[${idx}] = ${KL(childN)}`;
      if (between && between.kind === 'deleteFrom') return `delete_from(${KL(child)}, ${q(w)}, ${d + 1}): one level down`;
      const pr = F.prunes.find((p) => p.at > i && (n === undefined || p.at <= n) && p.parent === me);
      if (pr) return `${KL(pr.child)} returned True (not needed) → children[${escHtml(String(pr.slot))}] = None: prune ${KL(pr.child)}`;
      const kidRet = kidsOf(F, c, 'deleteFrom').find((y) => y.hasRet && y.retAt < i && y.retAt > (k > 0 ? c.S[k - 1] : -1));
      const head = kidRet && kidRet.ret === false ? muted(`${escHtml(lab(kidRet.node))} is kept (False) → nothing to prune here. `) : pre;
      if (r && r.end) return `${head}is ${KL(me)} still needed? it ends the word ${q(S.word.get(me))} → <b>yes</b>: return False`;
      if (between && between.kind === 'hasKids') return `${head}is ${KL(me)} still needed? no word ends here — does it have children?`;
      return `${head}${fn}(${KL(me)})`;
    }
    case 'hasKids': {
      const r = G.get(c.node);
      const ks = kidsOfRec(r).map((y) => y.letter);
      if (ret) return ks.length ? `${KL(c.node)} has ${ks.length === 1 ? '1 child' : `${ks.length} children`}: ${escHtml(ks.join(', '))} → <b>True</b>` : `${KL(c.node)}: every slot is None → <b>False</b>`;
      return `has_children(${KL(c.node)}): ${ks.length ? `children ${escHtml(ks.join(', '))} → True` : `all ${r ? r.slots.length : 26} slots are None → False`}`;
    }
    case 'delete': {
      const sr = kidsOf(F, c, 'search')[0];
      if (between && between.kind === 'deleteFrom') return `delete_from(root, ${q(w)}, 0): go down to the last letter, unmark it, prune on the way back up`;
      if (between && between.kind === 'search') return `${fn}(${q(w)}): is it stored? search first`;
      if (countMoved) return `${escHtml(tc.countName)} ${tc.count} → <b>${tn.count}</b>`;
      if (n !== undefined && n === c.retAt) return `return <b>${valText(F, i, c.ret)}</b>`;
      if (sr && sr.hasRet && sr.retAt < i) return sr.ret ? `search said True → stored: remove it` : `search said False → ${q(w)} is not stored: return False, nothing to delete`;
      return `${fn}(${q(w)})`;
    }
    default: return `${fn}`;
  }
}
