/* ═══════════════ Red-Black Tree facts (2026-11-30 RB design) ═══════════════
   Pure trace analysis for panels/rbt.js (no DOM). Builds on bstFacts
   (tree and call detection) and rotationKit (per-step graph with colors and
   parent links, rotations, freeze windows). The RB code is iterative, so
   the walk, the fix-up roles and the double black come from loop variables
   (trackLocals), not from call frames:
   - insert iterations start when `grandparent` changes; the uncle's color
     (the first is_red call after that) and the rotations made pick the case;
   - delete decisions happen whenever `sibling` changes: red sibling →
     case 1, black children → case 2, far child black → case 3, else case 4;
   - rules 1–4 are checked over the nodes that hang from the root, paused
     while a rotation holds positions.
   frameAt() extends the BST view model with colors, bh badges, the rules
   strip, the case chain, the double black, parent-link flashes, counters
   and captions.
   shortcut: method, attribute and local NAMES below; upgrade to structural
   detection if learners' code uses other names. */

import { attrsOf, py, h, snap, inside } from '../kits/traceKit.js';
import { analyse as bstAnalyse, frameAt as bstFrameAt, bstKind, nodeOf, opAt, stackCalls } from './bstFacts.js';
import {
  SIDES, kk, escHtml, muted, sameKey, realH, buildGraphs, analyseRotations, rotationView, rotCaption, lastLocals, retOid,
} from './rotationKit.js';

export { py };

export const COLOR_NAMES = ['color', 'colour', '_color', 'red', 'is_red'];
export const PARENT_NAMES = ['parent', '_parent', 'p'];
const RB_KINDS = {
  rotR: ['rotate_right', 'right_rotate', 'rotr', 'rot_right', '_rotate_right', '_right_rotate'],
  rotL: ['rotate_left', 'left_rotate', 'rotl', 'rot_left', '_rotate_left', '_left_rotate'],
  fixIns: ['fix_after_insert', 'insert_fix', 'fix_insert', '_fix_insert', 'insert_fixup', '_insert_fixup', 'fix_insert_violation'],
  fixDel: ['fix_after_delete', 'delete_fix', 'fix_delete', '_fix_delete', 'delete_fixup', '_delete_fixup'],
  isRed: ['is_red', '_is_red', 'isRed', 'is_red_node'],
  replace: ['replace_child', '_replace_child', 'replace_node', '_replace_node', 'transplant', '_transplant'],
  search: ['find_node', '_find_node', 'search_node'],
  bh: ['black_height', '_black_height', 'check_black_height', 'black_height_aux'],
};
// Local names for the roles (first match wins).
const WALK = ['current', 'curr', 'cur', 'curr_node', 'walker'];
const NODE = ['node', 'x', 'z', 'n', 'new_node'];
const PARENT = ['parent', 'p', 'par'];
const GRAND = ['grandparent', 'gp', 'grand', 'g'];
const UNCLE = ['uncle', 'u', 'y'];
const SIBLING = ['sibling', 'sib', 's', 'w', 'brother'];
const SUCC = ['succ', 'successor'];
const CHILD = ['child', 'replacement', 'c'];
const KEY_ARGS = ['key', 'k', 'target', 'value', 'val'];

export function rbKind(fn) {
  for (const [kind, names] of Object.entries(RB_KINDS)) if (names.includes(fn)) return kind;
  return bstKind(fn);
}

const pickName = (m, names) => names.find((n) => n in m);
const role = (m, names) => { const n = pickName(m, names); return n === undefined ? undefined : m[n]; };

export function colorOf(n) {
  if (!n) return undefined;
  const v = n.color;
  if (typeof v === 'boolean') return v ? 'red' : 'black';
  if (typeof v === 'string') {
    const l = v.toLowerCase();
    if (l === 'red' || l === 'r') return 'red';
    if (l === 'black' || l === 'b') return 'black';
  }
  return undefined;
}
const redAt = (G, o) => !!o && colorOf(G.get(o)) === 'red';

export function analyse(steps) {
  const F = bstAnalyse(steps, rbKind);
  F.colorName = null;
  F.parentName = null;
  if (F.shape) {
    outer: for (const st of steps) {
      const nodes = st.mem && st.mem.nodes;
      if (!nodes) continue;
      for (const nd of Object.values(nodes)) {
        if (nd.t !== 'inst' || nd.cls !== F.shape.cls) continue;
        const a = attrsOf(nd);
        F.colorName = F.colorName || COLOR_NAMES.find((n) => a.has(n) && colorOf({ color: a.get(n) })) || null;
        F.parentName = F.parentName || PARENT_NAMES.find((n) => a.has(n)) || null;
        if (F.colorName && F.parentName) break outer;
      }
    }
  }
  buildGraphs(F, { color: F.colorName, parent: F.parentName });
  for (const c of F.calls.values()) if (['insert', 'search', 'delete', 'fixIns', 'fixDel', 'replace'].includes(c.kind)) c.locals = [];
  analyseRotations(F);
  // Nodes that changed color at each step.
  F.recolors = F.G.map((G, i) => {
    if (!i) return 0;
    let n = 0;
    for (const [o, b] of G) { const a = F.G[i - 1].get(o); if (a && colorOf(a) && colorOf(b) && colorOf(a) !== colorOf(b)) n++; }
    return n;
  });
  insertIterations(F);
  deleteDecisions(F);
  removals(F);
  return F;
}

export const treeFound = (F) => F.tables.length > 0 && !!F.colorName;

// Insert fix-up: one iteration per grandparent.
function insertIterations(F) {
  for (const d of F.calls.values()) {
    if (d.kind !== 'fixIns') continue;
    d.iters = [];
    let prev;
    for (const [s, m] of d.locals) {
      const gp = role(m, GRAND);
      if (gp === undefined || gp === prev) continue;
      prev = gp;
      d.iters.push({ start: s, GP: gp });
    }
    const kids = F.kids.get(d.id) || [];
    d.iters.forEach((it, k) => {
      it.end = k + 1 < d.iters.length ? d.iters[k + 1].start - 1 : d.end;
      const ir = kids.find((x) => x.kind === 'isRed' && x.start > it.start && x.start <= it.end);
      it.decideAt = ir ? ir.start : it.start;
      it.verdictAt = ir && ir.hasRet ? ir.retAt : it.decideAt;
      const m = lastLocals(d, it.verdictAt);
      const G = F.G[it.verdictAt];
      it.N = role(m, NODE); it.P = role(m, PARENT); it.U = role(m, UNCLE);
      it.red = ir ? ir.ret === true : redAt(G, it.U);
      it.rots = [...F.rots.values()].filter((r) => r.c.parent === d.id && r.start >= it.start && r.start <= it.end).sort((a, b) => a.start - b.start);
      const gpn = G.get(it.GP), pn = G.get(it.P);
      const pLeft = gpn && gpn.left === it.P;
      it.triangle = !!pn && (pLeft ? pn.right === it.N : pn.left === it.N);
      it.keys = { N: key(G, it.N), P: key(G, it.P), GP: key(G, it.GP), U: key(G, it.U) };
      // Done: case 1 when node moves up to the grandparent; a rotation case after its two recolors.
      let last = it.verdictAt;
      if (it.red) {
        for (const [s, mm] of d.locals) if (s > it.verdictAt && s <= it.end && role(mm, NODE) === it.GP) { last = s; break; }
      } else if (it.rots.length) {
        let n = 0;
        for (let j = it.rots[it.rots.length - 1].end; j <= it.end && n < 2; j++) if (F.recolors[j] > 0) { n += F.recolors[j]; last = j; }
      }
      it.doneAt = last;
      it.entries = [];
      const P = kk(it.keys.P), GP = kk(it.keys.GP);
      if (it.red) it.entries.push({ at: it.verdictAt, n: 1, text: 'Case 1 · red uncle → recolor', action: `case 1 recolor at ${GP}` });
      else if (it.rots.length >= 2) {
        it.entries.push({ at: it.verdictAt, n: 2, text: `Case 2 · triangle → rotate ${it.rots[0].dir} at ${py(it.keys.P, 10)}`, action: `case 2 rotate ${it.rots[0].dir} at ${P}` });
        it.entries.push({ at: it.rots[0].end, n: 3, text: `Case 3 · line → rotate ${it.rots[1].dir} at ${py(it.keys.GP, 10)}`, action: `case 3 rotate ${it.rots[1].dir} at ${GP}` });
      } else if (it.rots.length === 1) {
        it.entries.push({ at: it.verdictAt, n: 3, text: `Case 3 · line → rotate ${it.rots[0].dir} at ${py(it.keys.GP, 10)}`, action: `case 3 rotate ${it.rots[0].dir} at ${GP}` });
      }
    });
    d.entries = d.iters.flatMap((it) => it.entries);
  }
}

const key = (G, o) => (o && G.get(o) ? G.get(o).key : undefined);
const sideOfNode = (G, P, N) => { const pn = G.get(P); return pn && pn.left === N ? 'left' : 'right'; };

// Delete fix-up: a decision each time `sibling` changes.
function deleteDecisions(F) {
  for (const d of F.calls.values()) {
    if (d.kind !== 'fixDel') continue;
    d.entries = [];
    let prev;
    for (const [s, m] of d.locals) {
      const S = role(m, SIBLING);
      if (S === undefined || S === prev) continue;
      prev = S;
      const G = F.G[s];
      const N = role(m, NODE), P = role(m, PARENT);
      const side = sideOfNode(G, P, N);
      const sn = G.get(S);
      if (!sn) continue;
      const near = side === 'left' ? sn.left : sn.right;
      const far = side === 'left' ? sn.right : sn.left;
      const other = side === 'left' ? 'right' : 'left';
      const n = redAt(G, S) ? 1 : !redAt(G, near) && !redAt(G, far) ? 2 : !redAt(G, far) ? 3 : 4;
      const Pk = py(key(G, P), 10), Sk = py(key(G, S), 10);
      const e = { at: s, n, side, N, P, S, near, far, keys: { N: key(G, N), P: key(G, P), S: key(G, S), near: key(G, near), far: key(G, far) } };
      if (n === 1) Object.assign(e, { text: `Case 1 · red sibling → rotate ${side} at ${Pk}`, action: `case 1 rotate ${side} at ${kk(e.keys.P)}` });
      if (n === 2) Object.assign(e, { text: 'Case 2 · black sibling, black children → push up', action: `case 2 push up to ${kk(e.keys.P)}` });
      if (n === 3) Object.assign(e, { text: `Case 3 · near child red → rotate ${other} at ${Sk}`, action: `case 3 rotate ${other} at ${kk(e.keys.S)}` });
      if (n === 4) Object.assign(e, { text: `Case 4 · far child red → rotate ${side} at ${Pk}, done`, action: `case 4 rotate ${side} at ${kk(e.keys.P)}` });
      d.entries.push(e);
    }
  }
}

// What each delete removed, and what followed.
function removals(F) {
  for (const c of F.calls.values()) {
    if (c.kind !== 'delete') continue;
    const kids = F.kids.get(c.id) || [];
    const fk = kids.find((k) => k.kind === 'search');
    const rc = kids.find((k) => k.kind === 'replace');
    const fix = kids.find((k) => k.kind === 'fixDel') || null;
    if (!fk || !fk.hasRet || !rc) continue;
    const Gf = F.G[fk.retAt];
    const found = retOid(F, fk.retAt, fk.ret);
    const fn = found && Gf.get(found);
    const m = lastLocals(c, rc.start);
    const N = role(m, NODE), C = role(m, CHILD) ?? null, S = role(m, SUCC);
    const Gr = F.G[rc.start];
    const two = !!(fn && fn.left && fn.right);
    c.removal = {
      found, two, N, C, foundKey: fn ? fn.key : undefined, succKey: S ? key(Gr, S) : undefined,
      NKey: key(Gr, N), CKey: key(Gr, C), foundAt: fk.retAt, rc, fix,
      kind: two ? 'two' : fn && (fn.left || fn.right) ? 'one' : 'leaf',
      outcome: colorOf(Gr.get(N)) === 'red' ? 'red' : redAt(Gr, C) ? 'redchild' : 'fix',
    };
  }
}

const iterAt = (d, i) => (d.iters || []).filter((it) => it.start <= i).pop() || null;
const entriesTo = (d, i) => (d.entries || []).filter((e) => e.at <= i);
const changed = (c, i, names) => {
  const a = lastLocals(c, i), b = lastLocals(c, i - 1);
  const n = pickName(a, names);
  const fresh = (c.locals || []).some(([s]) => s === i) && (c.locals || []).some(([s]) => s < i);
  return n !== undefined && fresh && (!(n in b) || a[n] !== b[n]) ? n : undefined;
};

export function frameAt(F, i) {
  const out = bstFrameAt(F, i);
  const t = out.tree;
  if (!t || !F.colorName) return out;
  const G = F.G[i];
  const Gp = i > 0 ? F.G[i - 1] : null;
  const frames = stackCalls(F, i).filter((c) => c.oid === t.oid);
  const rets = new Map((F.steps[i].ret || []).map((x) => [x.id, x.value]));
  const at = opAt(F, i);
  const op = at && at.op && at.op.oid === t.oid ? at.op : null;
  const r = rotationView(F, i, t, out, frames, rets);
  const display = new Set(out.display);
  out.extra = new Map();
  const addX = (o, cls) => { if (!out.extra.has(o)) out.extra.set(o, []); out.extra.get(o).push(cls); };

  // The walk: trail, current, and the ghost slot when current is None.
  const walkFrame = [...frames].reverse().find((c) => (c.kind === 'insert' || c.kind === 'search') && pickName(lastLocals(c, i), WALK));
  let trailOf = null;
  if (walkFrame) {
    const m = lastLocals(walkFrame, i);
    const wn = pickName(m, WALK);
    const cur = m[wn];
    const trail = [];
    for (const [s, mm] of walkFrame.locals) { if (s > i) break; const o = mm[wn]; if (o && !trail.includes(o)) trail.push(o); }
    trailOf = trail;
    for (const o of trail) if (t.nodes.has(o) && !out.marks.has(o)) out.marks.set(o, 'path');
    if (cur && t.nodes.has(cur)) out.marks.set(cur, 'active');
    for (let k = 1; k < trail.length; k++) { const l = out.links.find((x) => x.from === trail[k - 1] && x.to === trail[k]); if (l && !l.mark) l.mark = 'path'; }
    const kv = walkFrame.args[KEY_ARGS.find((n) => n in walkFrame.args)];
    if (cur === null) {
      const N = role(m, NODE);
      const P = walkFrame.kind === 'insert' ? role(m, PARENT) : trail[trail.length - 1];
      const pk = key(G, P);
      const side = P && pk !== undefined && kv < pk ? 'left' : 'right';
      if (!(N && t.nodes.has(N)) && (P ? t.nodes.has(P) : !t.root)) {
        out.slot = { parent: P || null, side, oid: N && t.loose.has(N) ? N : null, state: N ? 'new' : walkFrame.exc ? 'miss' : 'ghost' };
        out.edges.set('slot', 'path');
      }
    }
  } else if (op && !at.live && op.exc && op.exc === 'KeyError') {
    const wf = [...F.calls.values()].filter((c) => c.kind === 'search' && c.exc && inside(c, op)).pop();
    if (wf) {
      const trail = [];
      for (const [, mm] of wf.locals) { const o = role(mm, WALK); if (o && !trail.includes(o)) trail.push(o); }
      const P = trail[trail.length - 1];
      const kv = wf.args[KEY_ARGS.find((n) => n in wf.args)];
      if (P && t.nodes.has(P)) out.slot = { parent: P, side: kv < key(G, P) ? 'left' : 'right', oid: null, state: 'miss' };
    }
  }

  // Found / duplicate marks on a finished search or insert.
  if (op && !at.live) {
    const kv = op.args[KEY_ARGS.find((n) => n in op.args)];
    const hit = [...t.nodes.values()].find((n) => sameKey(n.key, kv));
    if (hit && op.kind === 'search' && !op.exc) out.marks.set(hit.oid, 'found');
    if (hit && op.kind === 'insert' && op.exc) out.marks.set(hit.oid, 'dup');
  }

  // Colors, black heights, rules.
  const badged = new Set(display);
  if (out.slot && out.slot.oid) badged.add(out.slot.oid);
  for (const o of badged) { const c = colorOf(G.get(o)); if (c) addX(o, `rb-${c}`); }
  const bhInfo = new Map();
  const bhOf = (o, path = new Set()) => {
    if (!o || !G.has(o) || path.has(o)) return 0;
    path.add(o);
    const n = G.get(o);
    const l = bhOf(n.left, path), rr = bhOf(n.right, path);
    path.delete(o);
    const b = Math.max(l, rr) + (colorOf(n) === 'black' ? 1 : 0);
    bhInfo.set(o, { l, r: rr, bh: b });
    return b;
  };
  for (const o of badged) bhOf(o);
  if (t.root) bhOf(t.root);
  out.hb = new Map();
  const bhOp = op && op.kind === 'bh';
  if (bhOp) {
    for (const c of F.calls.values()) {
      if (c.kind === 'bh' && c.walker && c.startNode && c.hasRet && c.retAt <= i && inside(c, op)) out.hb.set(c.startNode, { text: `bh=${c.ret}` });
    }
  } else {
    // While frozen the links are mid-rewire; badges hold their values from the rotation's start (Q17).
    let info = bhInfo;
    if (r) {
      const G0 = F.G[r.start];
      info = new Map();
      const walk = (o, path = new Set()) => {
        if (!o || !G0.has(o) || path.has(o)) return 0;
        path.add(o);
        const n = G0.get(o);
        const l = walk(n.left, path), rr = walk(n.right, path);
        path.delete(o);
        const b = Math.max(l, rr) + (colorOf(n) === 'black' ? 1 : 0);
        info.set(o, { l, r: rr, bh: b });
        return b;
      };
      for (const o of badged) walk(o);
    }
    for (const o of badged) {
      const x = info.get(o);
      if (x) out.hb.set(o, x.l === x.r ? { text: `bh=${x.bh}` } : { text: `bh ${x.l}≠${x.r}`, stale: true });
    }
  }
  const tn = [...t.nodes.keys()];
  const pairs = [];
  for (const o of tn) {
    if (!redAt(G, o)) continue;
    for (const s of SIDES) { const ch = G.get(o)[s]; if (ch && t.nodes.has(ch) && redAt(G, ch)) pairs.push([o, ch]); }
  }
  const short = tn.filter((o) => { const x = bhInfo.get(o) || bhInfo.get(o); return x && x.l !== x.r; });
  out.rules = {
    paused: !!r,
    items: [
      { n: '1', text: 'red or black', ok: tn.every((o) => colorOf(G.get(o))) },
      { n: '2', text: 'root is black', ok: !t.root || colorOf(G.get(t.root)) === 'black' },
      { n: '3', text: 'no red-red', ok: !pairs.length },
      { n: '4', text: 'equal black heights', ok: !short.length },
    ],
  };
  if (!r) {
    for (const [a, b] of pairs) {
      addX(a, 'rb-redred'); addX(b, 'rb-redred');
      const l = out.links.find((x) => x.from === a && x.to === b);
      if (l) l.mark = 'redred';
    }
    for (const o of short) {
      addX(o, 'rb-short');
      const x = bhInfo.get(o);
      const s = x.l < x.r ? 'left' : 'right';
      const ch = G.get(o)[s];
      const l = ch && out.links.find((y) => y.from === o && y.to === ch);
      if (l) { l.mark = 'short'; l.label = '−1 black'; } else if (!ch && !out.slot) out.slot = { parent: o, side: s, oid: null, state: 'short', sub: '−1 black' };
    }
  }

  // Fix-up frames: the case chain, the family, the double black.
  const fixFrame = [...frames].reverse().find((c) => c.kind === 'fixIns' || c.kind === 'fixDel')
    || (op && at.live ? [...F.calls.values()].filter((c) => (c.kind === 'fixIns' || c.kind === 'fixDel') && inside(c, op) && c.start <= i).pop() : null);
  out.chain = null;
  out.subBadge = null;
  const tags = out.tags.filter((x) => x.role === 'root' || x.target === 'ghost');
  const addTag = (name, o) => {
    if (o && (display.has(o) || (out.slot && out.slot.oid === o)) && !tags.some((x) => x.name === name)) tags.push({ name, target: `n${o}` });
  };
  if (fixFrame) {
    const es = entriesTo(fixFrame, i);
    if (es.length) out.chain = es.map((e, k) => ({ short: `Case ${e.n}`, text: e.text, current: k === es.length - 1 }));
    const live = frames.includes(fixFrame);
    if (fixFrame.kind === 'fixIns' && live) {
      const it = iterAt(fixFrame, i);
      if (it && it.red && i >= it.verdictAt && i <= it.doneAt) {
        const G0 = F.G[it.verdictAt];
        const n = [it.P, it.U, it.GP].filter((o) => o && colorOf(G.get(o)) !== colorOf(G0.get(o))).length;
        if (n) out.subBadge = `recolor ${n}/3`;
      }
      if (it && !it.red && i >= it.verdictAt && (!it.rots.length || i < it.rots[0].start)) {
        for (const o of [it.N, it.P, it.GP]) if (o) addX(o, 'rb-shape');
        for (const [a, b] of [[it.GP, it.P], [it.P, it.N]]) { const l = out.links.find((x) => x.from === a && x.to === b); if (l) l.mark = 'shape'; }
      }
    }
    if (fixFrame.kind === 'fixDel' && live) {
      const m = lastLocals(fixFrame, i);
      const N = role(m, NODE), P = role(m, PARENT), S = role(m, SIBLING);
      const absorb = N && (N === t.root || redAt(G, N));
      const last = entriesTo(fixFrame, i).pop();
      // Case 4 fixed it (node = root only ends the loop), or a red node took the extra black and turned black.
      const movedAt = (fixFrame.locals || []).filter(([s, mm]) => s <= i && role(mm, NODE) === N).map(([s]) => s)[0];
      const solved = N && ((N === t.root && last && last.n === 4) || (movedAt !== undefined && redAt(F.G[movedAt], N) && !redAt(G, N)));
      if (solved) { /* no double black left */ } else if (N && display.has(N)) {
        addX(N, 'rb-db');
        tags.push({ name: absorb ? 'absorbs +1 black' : '+1 black', target: `n${N}` });
      } else if (N === null && P && display.has(P)) {
        const pn = G.get(P);
        out.slot = { parent: P, side: pn && pn.left === null ? 'left' : 'right', oid: null, state: 'db', sub: '+1 black' };
      }
      if (S && G.get(S) && P !== undefined) {
        const side = sideOfNode(G, P, N);
        const sn = G.get(S);
        addTag('near', side === 'left' ? sn.left : sn.right);
        addTag('far', side === 'left' ? sn.right : sn.left);
      }
    }
  }
  for (const c of [...frames].reverse()) {
    if (c.locals && c.kind !== 'replace') for (const [name, o] of Object.entries(lastLocals(c, i))) addTag(name, o);
    else if (c.walker && c.nodeName) addTag(c.nodeName, nodeOf(c, i));
  }
  if (walkFrame && out.slot && out.slot.state !== 'new') {
    const wn = pickName(lastLocals(walkFrame, i), WALK);
    if (wn && !tags.some((x) => x.name === wn)) tags.push({ name: wn, target: 'ghost' });
  }
  out.tags = tags;

  // Removal badge for a live delete.
  out.caseBadge = null;
  if (op && at.live && op.kind === 'delete' && op.removal && i >= op.removal.foundAt) {
    const rm = op.removal;
    out.caseBadge = rm.kind === 'two' ? `two children → remove successor ${py(rm.succKey ?? rm.NKey, 10)}` : rm.kind === 'one' ? 'one child → it takes the place' : 'leaf';
  }

  // Pulses: recolors and parent links set this step.
  out.parentLinks = [];
  if (Gp) {
    for (const o of badged) {
      const a = Gp.get(o), b = G.get(o);
      if (!a || !b) continue;
      if (colorOf(a) && colorOf(a) !== colorOf(b)) out.flashes.set(`n${o}`, 'rb-recolor');
      if (F.parentName && a.parent !== b.parent && b.parent && badged.has(b.parent)) out.parentLinks.push({ from: o, to: b.parent });
    }
  }

  // Counters.
  if (out.counters) {
    if (r) out.counters.height = realH(F.G[r.start], r.tree0.root);
    let rootBh = t.root && bhInfo.get(t.root) ? bhInfo.get(t.root).bh : 0;
    if (r) { const G0 = F.G[r.start]; const b = (o) => (!o || !G0.has(o) ? 0 : Math.max(b(G0.get(o).left), b(G0.get(o).right)) + (colorOf(G0.get(o)) === 'black' ? 1 : 0)); rootBh = b(r.tree0.root); }
    const extra = [['black height', rootBh]];
    if (op) {
      const seen = new Set();
      for (const c of F.calls.values()) {
        if ((c.kind !== 'insert' && c.kind !== 'search') || !c.locals || !inside(c, op)) continue;
        for (const [s, mm] of c.locals) { if (s > i) break; const o = role(mm, WALK); if (o) seen.add(o); }
      }
      out.counters.visited = seen.size;
      let rec = 0;
      for (let j = op.start + 1; j <= i; j++) rec += F.recolors[j];
      extra.push(['rotations', [...F.rots.values()].filter((x) => inside(x.c, op) && x.start <= i).length], ['recolors', rec]);
    }
    out.counters.extra = extra;
  }

  const cap = rbCaption(F, i, t, out, { at, op, frames, rets, r, bhInfo, trailOf, walkFrame });
  if (cap) out.caption = cap;
  return out;
}

function summary(F, op, t, out, bh) {
  const label = escHtml(out.op.label);
  const head = `${label} done — ${t.size} key${t.size === 1 ? '' : 's'}, black height ${bh}`;
  const fix = [...F.calls.values()].find((c) => (c.kind === 'fixIns' || c.kind === 'fixDel') && inside(c, op));
  const acts = fix ? (fix.entries || []).map((e) => e.action) : [];
  if (op.kind === 'insert') {
    if (acts.length) return `${head} · ${acts.join(', ')}`;
    return `${head} · ${t.size === 1 ? 'the new root turns black' : muted('parent is black: nothing to fix')}`;
  }
  const rm = op.removal;
  if (!rm) return head;
  const pre = rm.two ? `successor ${kk(rm.succKey ?? rm.NKey)} moved in; ` : '';
  if (rm.outcome === 'red') return `${head} · ${pre}a red node was removed: ${muted('nothing to fix')}`;
  if (rm.outcome === 'redchild') return `${head} · ${pre}red child ${kk(rm.CKey)} turned black`;
  return `${head} · ${pre}${acts.length ? acts.join(', ') : 'the double black reached the root'}`;
}

// What the previous line changed: new nodes, links, parent links, colors, key copies, the root.
function diffText(F, i, t) {
  const G = F.G[i], Gp = i > 0 ? F.G[i - 1] : null;
  if (!Gp) return null;
  const K = (o) => (o && G.get(o) ? kk(G.get(o).key) : 'None');
  const parts = [];
  for (const [o, b] of G) {
    const a = Gp.get(o);
    if (!a || a.key === undefined || colorOf(a) === undefined) continue;   // created or still being built
    if (!sameKey(a.key, b.key)) parts.push(`copied ${kk(b.key)} (key and item) into ${kk(a.key)}'s node`);
    for (const s of SIDES) {
      if (a[s] === b[s]) continue;
      parts.push(b[s] ? `${kk(b.key)}.${s} = ${K(b[s])} → <b class="bst-cap-change">linked</b>` : `${kk(b.key)}.${s} = None → <b class="bst-cap-change">${K(a[s])} unlinked</b>`);
    }
    if (a.parent !== b.parent) parts.push(`${kk(b.key)}.parent = ${K(b.parent)} ${muted('(the link back up)')}`);
    const ca = colorOf(a), cb = colorOf(b);
    if (ca && cb && ca !== cb) parts.push(`${kk(b.key)}: ${ca} → <b class="rb-cap-${cb}">${cb}</b>`);
  }
  const t0 = snap(F, t.oid, i - 1);
  if (t0 && t0.root !== t.root) parts.push(`${escHtml(t.rootName)} = ${K(t.root)}${t.root ? ' → <b class="bst-cap-change">new root</b>' : ''}`);
  return parts.length ? parts.join('; ') : null;
}

function rbCaption(F, i, t, out, ctx) {
  const { at, op, frames, rets, bhInfo, trailOf, walkFrame } = ctx;
  if (!op || !out.op) return null;
  const G = F.G[i];
  const K = (o) => (o && G.get(o) ? kk(G.get(o).key) : 'None');
  const col = (o) => colorOf(G.get(o));
  const label = escHtml(out.op.label);
  const bh = t.root && bhInfo.get(t.root) ? bhInfo.get(t.root).bh : 0;
  const kv = op.args[KEY_ARGS.find((n) => n in op.args)];
  if (!at.live) {
    if (op.exc === 'ValueError' && op.kind === 'insert') return `${label} raised <b>ValueError</b> — ${kk(kv)} is already in the tree`;
    if (op.exc === 'KeyError') {
      const P = out.slot && out.slot.state === 'miss' ? out.slot.parent : null;
      return `${label} raised <b>KeyError</b> — ${kk(kv)} is not in the tree${P ? ` (fell off at ${K(P)}.${out.slot.side})` : ''}`;
    }
    if (!op.exc && (op.kind === 'insert' || op.kind === 'delete')) return summary(F, op, t, out, bh);
    return null;
  }
  const raw = (F.steps[i].stack || []).slice(-1)[0];
  if (raw && raw.fn === '__init__' && raw.oid != null && G.has(String(raw.oid))) {
    return `${escHtml(F.shape.cls)}(${kk(kv)}, …): build the new node — it starts <b class="rb-cap-red">red</b>, with no children and no parent`;
  }
  const c = frames[frames.length - 1];
  if (!c) return null;
  const ret = rets.has(c.id);
  const val = rets.get(c.id);
  const fn = escHtml(c.fn);
  if (ret && c === op && (op.kind === 'insert' || op.kind === 'delete')) return summary(F, op, t, out, bh);

  if (c.kind === 'isRed') {
    const X = role(lastLocals(c, i), NODE) ?? nodeOf(c, i);
    const node = c.nodeName ? nodeOf(c, i) : X;
    const caller = F.calls.get(c.parent);
    const rl = caller && caller.locals ? Object.entries(lastLocals(caller, i)).find(([n, o]) => o && o === node) : null;
    const who = rl && !NODE.includes(rl[0]) ? `${escHtml(rl[0])} ${K(node)}` : K(node);
    if (!ret) return `${fn}(${who})? ${muted(node ? 'look at its color' : 'None counts as black')}`;
    if (!node) return `${fn}(None) → <b>False</b> — an empty child counts as black`;
    return `${fn}(${who}) → <b>${val ? 'True' : 'False'}</b> — ${K(node)} is <b class="rb-cap-${col(node)}">${col(node)}</b>`;
  }
  if (c.kind === 'bh' && c.walker) {
    const X = nodeOf(c, i);
    const ks = (F.kids.get(c.id) || []).filter((k) => k.fn === c.fn);
    if (ret) {
      if (!X) return `${fn}(None) = <b>0</b> — no black nodes below an empty child`;
      const l = ks[0] && ks[0].hasRet ? ks[0].ret : '?';
      return `${fn}(${K(X)}) = ${h(l)} + ${col(X) === 'black' ? 1 : 0} (${K(X)} is ${col(X)}) = <b>${h(val)}</b>`;
    }
    if (!X) return `${fn}(None): an empty child → 0`;
    const done = ks.filter((k) => k.hasRet && k.retAt < i);
    if (done.length === 0) return `${fn}(${K(X)}): count the black nodes on the left side first`;
    if (done.length === 1) return `left side of ${K(X)} has ${h(done[0].ret)} → now the right side`;
    return sameKey(done[0].ret, done[1].ret) ? `both sides of ${K(X)} have ${h(done[0].ret)} → rule 4 holds here` : `left ${h(done[0].ret)} ≠ right ${h(done[1].ret)} → rule 4 broken: raise ValueError`;
  }
  if (c.kind === 'rotR' || c.kind === 'rotL') return rotCaption(F, i, c, ret, val, K, null);
  const rot = [...frames].reverse().find((x) => F.rots.has(x.id));
  const pre = rot && rot !== c ? `${muted(`rotate ${F.rots.get(rot.id).dir} at ${K(F.rots.get(rot.id).z)}:`)} ` : '';
  const diff = diffText(F, i, t);
  if (diff) {
    const fx = [...frames].reverse().find((x) => x.kind === 'fixIns');
    const it = fx && iterAt(fx, i);
    const note = it && it.red && out.subBadge && out.subBadge !== 'recolor 3/3' ? muted(' · rule 4 holds again once all three are recolored') : '';
    return pre + diff + note;
  }
  if (c.kind === 'replace') {
    const m = lastLocals(c, i);
    if (ret) return `${fn} done`;
    return `${pre}${fn}: hang ${K(m.new)} where ${K(m.old)} was, under ${m.parent ? K(m.parent) : 'the root'}`;
  }

  // The walk (find_node, and the first half of insert).
  if (c === walkFrame || (c.kind === 'search' && c.locals)) {
    const m = lastLocals(c, i);
    const wn = pickName(m, WALK);
    const cur = wn ? m[wn] : undefined;
    const ck = c.args[KEY_ARGS.find((n) => n in c.args)];
    if (ret && c.kind === 'search') { const rn = retOid(F, i, val); return rn ? `${fn} returns node ${K(rn)}` : null; }
    if (cur) {
      const nk = key(G, cur);
      if (sameKey(ck, nk)) return c.kind === 'insert' ? `${kk(ck)} == ${kk(nk)} → <b class="bst-cap-err">duplicate key</b>: raise ValueError` : `${kk(ck)} == ${kk(nk)} → <b>found</b>`;
      const go = ck < nk ? 'left' : 'right';
      const next = G.get(cur)[go];
      return `${kk(ck)} ${ck < nk ? '&lt;' : '&gt;'} ${kk(nk)} → go <b>${go}</b>${next ? ` to ${K(next)}` : ' (it is None)'}`;
    }
    if (cur === null && c.kind === 'search') {
      const P = trailOf && trailOf[trailOf.length - 1];
      return `${escHtml(wn)} is None → <b>${kk(ck)}</b> is not in the tree${P ? ` (fell off at ${K(P)}.${ck < key(G, P) ? 'left' : 'right'})` : ''}: raise KeyError`;
    }
  }
  if (c.kind === 'insert') {
    const m = lastLocals(c, i);
    const N = role(m, NODE), P = role(m, PARENT);
    const cur = role(m, WALK);
    if (N && t.nodes.has(N)) return `${K(N)} is linked in — red, so only rule 3 can break → fix_after_insert checks it`;
    if (N && t.loose.has(N)) return `new node ${K(N)} created — <b class="rb-cap-red">red</b>, so no black height changes; now link it in`;
    if (cur === null) return P ? `current is None → <b>${kk(kv)}</b> goes under ${K(P)} as its ${kv < key(G, P) ? 'left' : 'right'} child` : `the tree is empty → <b>${kk(kv)}</b> becomes the root`;
    if (cur === undefined) return t.root ? `${label}: walk down from the root ${K(t.root)} to the empty spot` : `${label}: the tree is empty`;
  }
  if (c.kind === 'search' && !c.locals) return null;
  if (c.kind === 'fixIns') return fixInsCaption(F, i, c, ret, K, col, t);
  if (c.kind === 'fixDel') return fixDelCaption(F, i, c, ret, K, col, t);
  if (c.kind === 'delete') return deleteCaption(F, i, c, K, col, label);
  return null;
}

function fixInsCaption(F, i, c, ret, K, col, t) {
  const fn = escHtml(c.fn);
  const G = F.G[i];
  if (ret) return `${fn} done — rules 2 and 3 hold`;
  const m = lastLocals(c, i);
  const N = role(m, NODE), P = role(m, PARENT), U = role(m, UNCLE);
  const it = iterAt(c, i);
  const cn = changed(c, i, NODE), cp = changed(c, i, PARENT);
  if (it && cn && cp && it.rots.length >= 2) return `swap the names: node = ${K(N)}, parent = ${K(P)} → now a straight line: <b>Case 3</b>, rotate ${it.rots[1].dir} at ${K(it.GP)}`;
  if (it && cn && N === it.GP) return `node = ${K(N)} → check again from the grandparent`;
  if (it && i >= it.verdictAt && i <= it.doneAt) {
    if (it.red) return `uncle ${K(it.U)} is <b class="rb-cap-red">red</b> → <b>Case 1</b>: parent ${K(it.P)} and uncle ${K(it.U)} turn black, grandparent ${K(it.GP)} turns red`;
    const un = it.U ? `uncle ${K(it.U)} is <b>black</b>` : `uncle is None (counts as <b>black</b>)`;
    const shape = `${K(it.N)} → ${K(it.P)} → ${K(it.GP)} is a <b>${it.triangle ? 'triangle' : 'line'}</b>`;
    if (it.rots.length >= 2 && i < it.rots[0].start) return `${un}, and ${shape} → <b>Case 2</b>: rotate ${it.rots[0].dir} at ${K(it.P)} to make it a line`;
    if (it.rots.length && i < it.rots[it.rots.length - 1].start) return `${un}, and ${shape} → <b>Case 3</b>: rotate ${it.rots[it.rots.length - 1].dir} at ${K(it.GP)}, then swap colors`;
    return `rotated → now swap colors: ${K(P)} turns black, ${K(it.GP)} turns red`;
  }
  if (it && i > it.start && i < it.verdictAt) return `grandparent = ${K(it.GP)} → the uncle is its other child${U !== undefined ? `: ${K(U)}` : ''}`;
  // The loop check.
  const pn = N && G.get(N) ? G.get(N).parent : undefined;
  if (pn && col(pn) === 'red') return `${K(N)} and its parent ${K(pn)} are both <b class="rb-cap-red">red</b> → rule 3 broken: look at the uncle`;
  if (pn) return `parent ${K(pn)} is black → rule 3 holds: stop`;
  if (N) return `${K(N)} is the root → stop, and make sure the root is black (rule 2)`;
  return null;
}

function fixDelCaption(F, i, c, ret, K, col, t) {
  const fn = escHtml(c.fn);
  const G = F.G[i];
  if (ret) return `${fn} done — every path has the same number of black nodes again`;
  const m = lastLocals(c, i);
  const N = role(m, NODE), P = role(m, PARENT);
  const where = N ? K(N) : `the empty spot under ${K(P)}`;
  const e = (c.entries || []).find((x) => x.at === i);
  if (e && changed(c, i, SIBLING)) {
    const k = e.keys;
    const S = kk(k.S), Pk = kk(k.P), near = k.near !== undefined ? kk(k.near) : 'None', far = k.far !== undefined ? kk(k.far) : 'None';
    if (e.n === 1) return `sibling ${S} is <b class="rb-cap-red">red</b> → <b>Case 1</b>: make it black and parent ${Pk} red, rotate ${e.side} at ${Pk}; the double black then has a black sibling`;
    if (e.n === 2) return `sibling ${S} is black and both its children are black → <b>Case 2</b>: make ${S} red, so both sides of ${Pk} are one black short; the double black moves up to ${Pk}`;
    if (e.n === 3) return `sibling ${S} is black; its near child ${near} is red, its far child ${far} black → <b>Case 3</b>: rotate ${e.side === 'left' ? 'right' : 'left'} at ${S} so the red child ends up far`;
    return `sibling ${S} is black and its far child ${far} is <b class="rb-cap-red">red</b> → <b>Case 4</b>: rotate ${e.side} at ${Pk} and recolor — that adds the missing black`;
  }
  if (changed(c, i, NODE)) {
    if (N === t.root && (c.entries || []).some((x) => x.n === 4 && x.at < i) && (c.entries || []).filter((x) => x.at < i).pop().n === 4) return `fixed → node = ${escHtml(t.rootName)} ends the loop`;
    return `the double black moves up to ${K(N)}${col(N) === 'red' ? ' — it is red, so it can absorb it' : N === t.root ? ' — the root' : ''}`;
  }
  if (c.start === i || i <= c.start + 1) return `${where} is <b>double black</b>: every path through it is one black short`;
  if (N && col(N) === 'red') return `${K(N)} is red → it turns black and absorbs the extra black`;
  const lastE = (c.entries || []).filter((x) => x.at <= i).pop();
  if (N && N === t.root && lastE && lastE.n === 4) return `case 4 added the missing black → the loop ends; the root stays black`;
  if (N && N === t.root) return `${K(N)} is the root → the extra black just leaves the tree (every path lost one black)`;
  const cur = (c.entries || []).filter((x) => x.at <= i).pop();
  if (cur && !changed(c, i, NODE)) {
    const fresh = !(c.locals || []).some(([s, mm]) => s > cur.at && s <= i && role(mm, NODE) !== cur.N);
    if (fresh) return `<b>${escHtml(cur.text)}</b>`;
  }
  return `${where} is double black → look at its sibling`;
}

function deleteCaption(F, i, c, K, col, label) {
  const rm = c.removal;
  const G = F.G[i];
  const m = lastLocals(c, i);
  if (changed(c, i, SUCC)) return `two children → successor ${K(role(m, SUCC))}: the smallest key in the right subtree`;
  if (changed(c, i, NODE) && rm && rm.two && role(m, NODE) !== rm.found) return `now remove the successor's old node instead — it has no left child`;
  if (changed(c, i, CHILD)) { const C = role(m, CHILD); return `child = ${K(C)} — it takes ${K(role(m, NODE))}'s place`; }
  if (!rm) return null;
  if (i > rm.rc.end) {
    if (rm.outcome === 'red') return `removed ${kk(rm.NKey)} was <b class="rb-cap-red">red</b> → no black height changed: <b>nothing to fix</b>`;
    if (rm.outcome === 'redchild') return `${kk(rm.NKey)} was black, but its child ${kk(rm.CKey)} is red → it turns black and takes over the missing black`;
    return `${kk(rm.NKey)} was black and nothing red replaced it → <b>double black</b> at ${rm.C ? kk(rm.CKey) : `the empty spot under ${K(role(m, PARENT))}`}`;
  }
  if (i >= rm.foundAt) {
    const what = rm.kind === 'two' ? 'two children → copy in the successor, then remove that node' : rm.kind === 'one' ? 'one child → the child takes its place' : 'a leaf → just unlink it';
    return `found ${kk(rm.foundKey)}: ${what}`;
  }
  return `${label}: find the node first`;
}
