/* ═══════════════ AVL Tree facts (2026-11-30 AVL design) ═══════════════
   Pure trace analysis for panels/avl.js (no DOM). Builds on bstFacts:
   analyse() runs the BST pass with AVL method kinds, then adds
   - every node's links and stored height at each step (G[i]); a node that
     is missing from a step's mem (a detached subtree while a helper runs)
     keeps its last recorded record — code that cannot reach it cannot
     change it;
   - rotations: the node roles at their start (current / new_root / middle),
     their locals over time and the freeze window (until every node of the
     tree at rotation start hangs from the root again, without a cycle);
   - rotation groups per calling frame: the case (Left-Left, …), the
     balance checks that decided it, the textbook roles.
   frameAt() extends the BST view model with badges (h, bf), links with
   new / cut / path / tall marks, the frozen layout, the rotation arrow, the
   None chip for an empty middle, the case badge, counters and captions.
   shortcut: method and attribute NAMES below; upgrade to structural
   detection if learners' code uses other names. */

import { attrsOf, py, h, inside } from '../kits/traceKit.js';
import { analyse as bstAnalyse, frameAt as bstFrameAt, bstKind, nodeOf, opAt, stackCalls } from './bstFacts.js';
import { SIDES, realH, buildGraphs, analyseRotations, rotationView, rotCaption, retOid } from './rotationKit.js';

export { py };

export const HEIGHT_NAMES = ['height', 'h', '_height', 'ht'];
const AVL_KINDS = {
  rotR: ['rotate_right', 'right_rotate', 'rotr', 'rot_right', '_rotate_right', '_right_rotate'],
  rotL: ['rotate_left', 'left_rotate', 'rotl', 'rot_left', '_rotate_left', '_left_rotate'],
  rebalance: ['rebalance', '_rebalance', 'rebalance_node', 'balance_node', 'fix', '_fix', 'fix_balance'],
  // `balance` returns a number in common code, so it is a balance-factor name.
  bal: ['get_balance', '_get_balance', 'balance', '_balance', 'balance_factor', 'get_balance_factor', 'bf'],
  getH: ['get_height', '_get_height', 'node_height', '_node_height'],
  updH: ['update_height', '_update_height', 'fix_height', 'update'],
};

export function avlKind(fn) {
  for (const [kind, names] of Object.entries(AVL_KINDS)) if (names.includes(fn)) return kind;
  return bstKind(fn);
}

const storedH = (G, o) => { const n = o && G.get(o); return n && typeof n.h === 'number' ? n.h : 0; };
const bfOf = (G, o) => { const n = G.get(o); return n ? storedH(G, n.left) - storedH(G, n.right) : 0; };
const fmt = (b) => (b > 0 ? `+${b}` : b < 0 ? `−${-b}` : '0');
const kk = (x) => h(x, 14);
const escHtml = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const muted = (s) => `<span class="tp-cap-muted">${s}</span>`;

export function analyse(steps) {
  const F = bstAnalyse(steps, avlKind);
  F.hName = null;
  if (F.shape) {
    outer: for (const st of steps) {
      const nodes = st.mem && st.mem.nodes;
      if (!nodes) continue;
      for (const nd of Object.values(nodes)) {
        if (nd.t !== 'inst' || nd.cls !== F.shape.cls) continue;
        const a = attrsOf(nd);
        F.hName = HEIGHT_NAMES.find((n) => a.has(n) && typeof a.get(n) === 'number') || null;
        if (F.hName) break outer;
      }
    }
  }
  // height(node) with a node argument reads one node's height (Q9).
  for (const c of F.calls.values()) if (c.kind === 'height' && c.nodeName) { c.kind = 'getH'; c.walker = false; }
  buildGraphs(F, { h: F.hName });
  analyseRotations(F);
  // Groups: the rotations one frame makes; a double rotation is a rotation
  // on a child followed by one on its parent.
  F.groups = [];
  const byParent = new Map();
  for (const r of F.rots.values()) {
    if (!byParent.has(r.c.parent)) byParent.set(r.c.parent, []);
    byParent.get(r.c.parent).push(r);
  }
  for (const [pid, rs] of byParent) {
    const pc = F.calls.get(pid);
    if (!pc) continue;
    rs.sort((a, b) => a.start - b.start);
    for (let k = 0; k < rs.length;) {
      const a = rs[k], b = rs[k + 1];
      const pz = b && F.G[a.start].get(b.z);
      const dbl = !!(b && a.dir !== b.dir && pz && pz[b.up] === a.z);
      const rots = dbl ? [a, b] : [a];
      k += rots.length;
      const last = rots[rots.length - 1];
      const tallSide = last.up;
      const kase = dbl ? (a.dir === 'left' ? 'Left-Right' : 'Right-Left') : (last.dir === 'right' ? 'Left-Left' : 'Right-Right');
      const pivot = last.z;
      const child = dbl ? a.z : last.y;
      const kids = (F.kids.get(pid) || []).filter((x) => x.kind === 'bal' && x.hasRet && x.start < rots[0].start && x.start > (F.groups.filter((g) => g.pc === pc).map((g) => g.end).pop() ?? -1));
      const balP = kids.filter((x) => x.startNode === pivot).pop() || null;
      const balC = kids.filter((x) => x.startNode === child && x.start > (balP ? balP.start : -1)).pop() || null;
      const decideAt = balP ? balP.retAt : rots[0].start;
      const Gd = F.G[decideAt];
      const cn = child && Gd.get(child);
      const inward = kase === 'Left-Right' ? 'right' : kase === 'Right-Left' ? 'left' : tallSide;
      const grand = cn ? cn[inward] : null;
      const g = {
        pc, rots, case: kase, pivot, child, grand, tallSide, dir: last.dir, top: last.y, balP, balC,
        childBal: balC && typeof balC.ret === 'number' ? balC.ret : undefined,
        decideAt, end: Math.max(pc.hasRet ? pc.retAt : last.end, last.end - 1),
        zKey: Gd.get(pivot) ? Gd.get(pivot).key : undefined, yKey: cn ? cn.key : undefined,
        xKey: grand && Gd.get(grand) ? Gd.get(grand).key : undefined,
      };
      rots.forEach((r, n) => { r.group = g; r.stage = n + 1; });
      F.groups.push(g);
    }
  }
  return F;
}

export const treeFound = (F) => F.tables.length > 0 && !!F.hName;

const activeGroup = (F, i) => F.groups.find((g) => g.decideAt <= i && i <= g.end) || null;

function badgeText(g, i) {
  const [a, b] = g.rots;
  if (!b) return `${g.case} → rotate ${a.dir} at ${py(a.zKey, 10)}${g.childBal === 0 ? ' (child balance 0)' : ''}`;
  if (i < a.start) return `${g.case} → rotate ${a.dir} at ${py(a.zKey, 10)}, then ${b.dir} at ${py(b.zKey, 10)}`;
  if (i < b.start) return `${g.case} · step 1 of 2: rotate ${a.dir} at ${py(a.zKey, 10)} (straighten the ${g.tallSide} child)`;
  return `${g.case} · step 2 of 2: rotate ${b.dir} at ${py(b.zKey, 10)}`;
}

function rotSummary(F, op) {
  const gs = F.groups.filter((g) => inside(g.pc, op));
  if (!gs.length) return muted('no rotation needed');
  return gs.map((g) => `<b>${g.case}</b> (${g.rots.map((r) => `rotate ${r.dir} at ${kk(r.zKey)}`).join(', ')})`).join('; ');
}

export function frameAt(F, i) {
  const out = bstFrameAt(F, i);
  const t = out.tree;
  if (!t || !F.hName) return out;
  const G = F.G[i];
  const Gp = i > 0 ? F.G[i - 1] : null;
  const frames = stackCalls(F, i).filter((c) => c.oid === t.oid);
  const rets = new Map((F.steps[i].ret || []).map((x) => [x.id, x.value]));
  const r = rotationView(F, i, t, out, frames, rets);
  const g = activeGroup(F, i);
  const display = new Set(out.display);

  // Badges: stored height (dotted when stale) and balance factor.
  out.hb = new Map();
  out.bf = new Map();
  const badged = new Set(display);
  if (out.slot && out.slot.oid) badged.add(out.slot.oid);
  for (const o of badged) {
    const n = G.get(o);
    if (!n || typeof n.h !== 'number') continue;
    out.hb.set(o, { h: n.h, stale: n.h !== realH(G, o) });
    out.bf.set(o, bfOf(G, o));
  }

  // Extra classes: unbalanced ring, taller side, the node moving up.
  out.extra = new Map();
  const addX = (o, cls) => { if (!out.extra.has(o)) out.extra.set(o, []); out.extra.get(o).push(cls); };
  if (!r) for (const o of display) if (Math.abs(out.bf.get(o) || 0) > 1) addX(o, 'avl-unbal');
  if (g && display.has(g.pivot) && !(out.extra.get(g.pivot) || []).includes('avl-unbal')) addX(g.pivot, 'avl-unbal');
  if (g && i < g.rots[0].start) {
    let o = g.pivot;
    const seen = new Set();
    while (o && G.has(o) && !seen.has(o)) {
      seen.add(o);
      if (o !== g.pivot) addX(o, 'avl-tall');
      const n = G.get(o);
      const next = !n.left && !n.right ? null : storedH(G, n.left) >= storedH(G, n.right) ? n.left : n.right;
      const l = next && out.links.find((x) => x.from === o && x.to === next);
      if (l && !l.mark) l.mark = 'tall';
      o = next;
    }
  }
  if (r && r.y && display.has(r.y) && i <= r.c.end) addX(r.y, 'avl-riser');

  // Pulses: helper reads / writes, and stored heights that changed.
  for (const [id] of rets) {
    const c = F.calls.get(id);
    if (!c) continue;
    const o = c.nodeName ? nodeOf(c, i) : null;
    if (!o) continue;
    if (c.kind === 'getH' || c.kind === 'updH') out.flashes.set(`h:n${o}`, 'avl-pulse');
    if (c.kind === 'bal') out.flashes.set(`bf:n${o}`, 'avl-pulse');
  }
  if (Gp) for (const o of display) { const a = Gp.get(o), b = G.get(o); if (a && b && a.h !== b.h) out.flashes.set(`h:n${o}`, 'avl-pulse'); }

  // Counters, case badge, caption.
  const at = opAt(F, i);
  const op = at ? at.op : null;
  // While frozen, the root's subtree is briefly cut; hold the height from the rotation's start.
  if (out.counters && r) out.counters.height = realH(F.G[r.start], r.tree0.root);
  if (out.counters && op && op.oid === t.oid && F.rots.size) {
    out.counters.rotations = [...F.rots.values()].filter((x) => inside(x.c, op) && x.start <= i).length;
  }
  out.rotBadge = g ? badgeText(g, i) : null;
  const cap = avlCaption(F, i, t, out, at, frames, rets, g);
  if (cap) out.caption = cap;
  return out;
}

function avlCaption(F, i, t, out, at, frames, rets, g) {
  const op = at ? at.op : null;
  if (!op || op.oid !== t.oid || !out.op) return null;
  const G = F.G[i];
  const Gp = i > 0 ? F.G[i - 1] : null;
  const K = (o) => (o && G.get(o) ? kk(G.get(o).key) : 'None');
  const label = escHtml(out.op.label);
  if (!at.live) {
    if (op.exc) return null;
    const size = `${t.size} key${t.size === 1 ? '' : 's'}, height ${out.counters.height}`;
    if (op.kind === 'insert' || op.kind === 'delete') return `${label} done — ${size} · ${rotSummary(F, op)}`;
    if (op.kind === 'height' && op.hasRet) return `${label} → <b>${h(op.ret)}</b> — stored at the root, no walk needed`;
    return null;
  }
  const c = frames[frames.length - 1];
  if (!c) return null;
  const ret = rets.has(c.id);
  if (ret && c === op && (op.kind === 'insert' || op.kind === 'delete')) {
    return `${label} done — ${t.size} key${t.size === 1 ? '' : 's'}, height ${out.counters.height} · ${rotSummary(F, op)}`;
  }
  const val = rets.get(c.id);
  const fn = escHtml(c.fn);
  const X = c.nodeName ? nodeOf(c, i) : undefined;
  const n = X ? G.get(X) : null;
  const hl = n ? storedH(G, n.left) : 0;
  const hr = n ? storedH(G, n.right) : 0;
  const hn = escHtml(F.hName);

  if (c.kind === 'getH') {
    if (ret) return X ? `${fn}(${K(X)}) → <b>${h(val)}</b>, read from ${K(X)}.${hn} ${muted('— stored, no walk needed')}` : `${fn}(None) → <b>${h(val)}</b> — an empty subtree has height 0`;
    return X ? `${fn}(${K(X)}): read the stored ${K(X)}.${hn}` : `${fn}(None): is the subtree empty?`;
  }
  if (c.kind === 'updH') {
    if (!n) return null;
    if (!ret) return `${fn}(${K(X)}): height = 1 + the taller child's height`;
    const b0 = F.G[c.start].get(X);
    const was = b0 && typeof b0.h === 'number' && b0.h !== n.h ? ` (was ${h(b0.h)})` : muted(' (unchanged)');
    const pr = F.rots.get(c.parent);
    const tail = pr && X === pr.z ? muted(` — ${K(X)} is now lower, so fix it first`)
      : pr && X === pr.y ? muted(` — then ${K(X)}, which now sits above it`) : '';
    return `height(${K(X)}) = 1 + max(${hl}, ${hr}) = <b>${h(n.h)}</b>${was}${tail}`;
  }
  if (c.kind === 'bal') {
    if (!ret) return n ? `${fn}(${K(X)}): left height − right height` : null;
    const b = typeof val === 'number' ? val : undefined;
    const formula = b !== undefined && n && hl - hr === b
      ? `balance(${K(X)}) = h(left) ${hl} − h(right) ${hr} = <b>${fmt(b)}</b>`
      : `${fn}(${K(X)}) → <b>${h(val)}</b>`;
    const gc = F.groups.find((x) => x.balC === c);
    if (gc) return formula + childVerdict(gc);
    if (b > 1) return `${formula} &gt; 1 → <b class="bst-cap-err">left side too tall</b>`;
    if (b < -1) return `${formula} &lt; −1 → <b class="bst-cap-err">right side too tall</b>`;
    if (b === undefined) return formula;
    return `${formula} → ${muted('still balanced')}`;
  }
  if (c.kind === 'rotR' || c.kind === 'rotL') return rotCaption(F, i, c, ret, val, K, (r) => avlRotTail(F, i, c, r, K));
  if (ret && c.walker && (c.kind === 'insert' || c.kind === 'delete')) {
    const rn = retOid(F, i, val);
    if (!rn || t.nodes.has(rn) || t.loose.has(rn)) return null;   // the BST caption already names it
    const p = F.calls.get(c.parent);
    const rk = K(rn);
    const tail = rn !== c.startNode ? muted(' — the new top of this rotated subtree') : '';
    if (p && p.fn === c.fn) {
      const pn = G.get(nodeOf(p, i));
      const side = pn ? SIDES.find((s) => pn[s] === c.startNode) || SIDES.find((s) => F.G[c.start].get(pn.oid) && F.G[c.start].get(pn.oid)[s] === c.startNode) : null;
      if (pn && side) return `returns ${rk} → <b class="bst-cap-change">${kk(pn.key)}.${side} becomes ${rk}</b>${tail}`;
      return `returns ${rk} back up${tail}`;
    }
    return `returns ${rk} → <b class="bst-cap-change">${escHtml(t.rootName)} becomes ${rk}</b>${tail}`;
  }

  const pg = F.groups.find((x) => x.pc === c && x.decideAt <= i && i <= x.end);
  if (pg) {
    const [a, b] = pg.rots;
    const last = pg.rots[pg.rots.length - 1];
    if (ret) return c.kind === 'rebalance' ? `${fn} returns ${K(pg.top)} → <b class="bst-cap-change">${K(pg.top)} is the new top of this subtree</b> (was ${K(pg.pivot)})` : null;
    if (i < a.start) return `<b>${pg.case}</b> → ${pg.rots.length === 1 ? `rotate ${a.dir} at ${kk(a.zKey)}` : `rotate ${a.dir} at ${kk(a.zKey)} to straighten it, then ${b.dir} at ${kk(b.zKey)}`}`;
    if (b && a.c.hasRet && i > a.c.retAt && i < b.start) return `step 1 done — now it is a <b>${pg.case === 'Left-Right' ? 'Left-Left' : 'Right-Right'}</b> shape → rotate ${b.dir} at ${kk(b.zKey)}`;
    if (last.c.hasRet && i > last.c.retAt) return `${K(pg.top)} is the new top of this subtree → return it`;
  }
  if (c.kind === 'rebalance' && n) {
    const kids = F.kids.get(c.id) || [];
    if (ret) return `${fn} returns ${K(X)} unchanged — ${muted('no rotation needed')}`;
    const b = kids.find((k) => k.kind === 'bal' && k.startNode === X && k.hasRet && k.retAt < i);
    if (b) return `balance(${K(X)}) = ${fmt(b.ret)} → no rotation needed, ${K(X)} stays on top`;
    if (kids.some((k) => k.kind === 'updH' && k.hasRet && k.retAt < i)) return `height of ${K(X)} fixed → now check its balance`;
    return `${fn}(${K(X)}): first fix its height, then check its balance`;
  }
  if (c.walker && (c.kind === 'insert' || c.kind === 'delete') && !ret && n) {
    const kids = F.kids.get(c.id) || [];
    const reb = kids.find((k) => k.kind === 'rebalance' && k.start > i);
    const back = kids.some((k) => k.fn === c.fn && k.hasRet && k.retAt < i);
    if (reb && back && !kids.some((k) => k.kind === 'rebalance' && k.start <= i)) return `back at ${K(X)} → rebalance ${K(X)} on the way up: fix its height, then check its balance`;
  }
  if (op.kind === 'height' && c === op && !ret) return `${label}: read the height stored at the root — no walk needed`;
  return null;
}

function childVerdict(g) {
  const Z = kk(g.zKey), Y = kk(g.yKey);
  const roles = muted(` · ${Z} (unbalanced) · ${Y} (taller child)${g.xKey !== undefined ? ` · ${kk(g.xKey)} (grandchild)` : ''}`);
  if (g.rots.length === 1 && g.childBal === 0) return ` → ${g.tallSide} child ${Y} has balance 0 → <b>${g.case}</b>: a single ${g.dir} rotation at ${Z} is enough${roles}`;
  if (g.rots.length === 1) return ` → ${g.tallSide} child ${Y} leans ${g.tallSide} too → <b>${g.case}</b>: one ${g.dir} rotation at ${Z}${roles}`;
  return ` → ${g.tallSide} child ${Y} leans the other way → <b>${g.case}</b>: straighten ${Y} first, then rotate ${g.dir} at ${Z}${roles}`;
}

// AVL lines after the links are done: the two height fixes, lower node first.
function avlRotTail(F, i, c, r, K) {
  const zn = F.G[i].get(r.z);
  if (!zn || zn[r.up] === r.y) return null;
  const fixed = (F.kids.get(c.id) || []).filter((k) => k.kind === 'updH' && k.hasRet && k.retAt < i).length;
  if (fixed === 0) return `links done → now fix the heights, the lower node (${K(r.z)}) first`;
  if (fixed === 1) return `${K(r.z)} fixed → now ${K(r.y)}, which sits above it`;
  return `links and heights done → return ${K(r.y)}, the new top of this subtree`;
}
