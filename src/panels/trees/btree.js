/* ═══════════════ B-Tree pane (2026-11-30 B-tree design) ═══════════════
   Draws the view model of panels/btreeFacts.js:
   - nodes as rows of 2t − 1 key cells (empty cells dashed), `full` / `min`
     tags, child links leaving from the gaps between keys (Q3);
   - leaves left to right on one row, parents centred over their children;
     nodes glide on every change of shape (Q4);
   - key cells keyed by key value, so a key glides between nodes; a key in
     two nodes shows a faded copy where it is leaving; positions freeze
     while a split / merge / borrow runs (Q6, Q7);
   - the scan marker `i`, path / current node, tags, the rules strip, the
     case chain, counters, call stack and the in-order result (Q5, Q8–Q12). */

import { state } from '../../state.js';
import { els } from '../../dom.js';
import { escapeHtml } from '../../utils.js';
import { setCaption, setLegend, showMessage, flash, animMs } from '../kits/pointerKit.js';
import { hideOutTabsAll } from '../kits/shared.js';
import { vizScale } from '../../viewportClass.js';
import { analyse, frameAt, treeFound, py } from './btreeFacts.js';

const SVGNS = 'http://www.w3.org/2000/svg';
const CELL_W = 32;
const NODE_H = 30;
const PADX = 4;
const LEVEL_H = 86;
const GAP = 16;
const PAD = 18;
const TOP = 34;

let cache = { steps: null, facts: null };
function facts() {
  if (cache.steps !== state.steps) cache = { steps: state.steps, facts: analyse(state.steps) };
  return cache.facts;
}
export function btreeFound() {
  return state.steps.length > 0 && treeFound(facts());
}

const svgEl = (tag, attrs = {}) => {
  const el = document.createElementNS(SVGNS, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  return el;
};
const label = (x) => (typeof x === 'string' ? (x.length > 4 ? x.slice(0, 4) + '…' : x) : py(x, 5));

function ensureView(body) {
  const old = body._btView;
  if (old && body.contains(old.svg)) return old;
  body.innerHTML = `
    <div class="tp-strip bst-strip"></div>
    <div class="tp-caption" aria-live="polite"></div>
    <div class="rb-rules" hidden></div>
    <div class="bst-main">
      <div class="bst-scroll">
        <svg class="bst-svg bt-svg" xmlns="${SVGNS}"><g class="bt-edges"></g><g class="bt-nodes"></g><g class="bt-keys"></g><g class="bt-tags"></g><g class="bt-over"></g></svg>
      </div>
      <div class="rt-stack bst-stack"></div>
    </div>
    <div class="bst-result" hidden></div>
    <div class="tp-legend"></div>`;
  const q = (s) => body.querySelector(s);
  const v = {
    body, strip: q('.bst-strip'), caption: q('.tp-caption'), rules: q('.rb-rules'), main: q('.bst-main'), scroll: q('.bst-scroll'),
    svg: q('.bt-svg'), gEdges: q('.bt-edges'), gNodes: q('.bt-nodes'), gKeys: q('.bt-keys'), gTags: q('.bt-tags'), gOver: q('.bt-over'),
    stack: q('.bst-stack'), result: q('.bst-result'), legend: q('.tp-legend'),
    nodeEls: new Map(), keyEls: new Map(), edgeEls: new Map(), tagEls: new Map(), scanEl: null, lastStep: -1, stepsRef: null, legendHtml: null,
  };
  if (typeof ResizeObserver !== 'undefined') {
    v.ro = new ResizeObserver(() => {
      const w = v.body.clientWidth;
      if (!w || w === v.lastW) return;
      v.lastW = w;
      v.main.classList.toggle('bst-narrow', w < 700);
      if (v.lastModel) draw(v, v.lastModel, 0);
    });
    v.ro.observe(body);
  }
  body._btView = v;
  return v;
}

// Leaves left to right; each parent centred over its children.
function place(graph, root, W) {
  const pos = new Map();
  let x = PAD;
  const walk = (o, d) => {
    const n = graph.get(o);
    if (!n || pos.has(o)) return;
    pos.set(o, null);   // guards a child listed twice mid-slice
    const kids = n.kids.filter((k) => graph.has(k) && !pos.has(k));
    if (!kids.length) { pos.set(o, { x, y: TOP + d * LEVEL_H }); x += W + GAP; return; }
    for (const k of kids) walk(k, d + 1);
    const xs = kids.map((k) => pos.get(k)).filter(Boolean);
    pos.set(o, { x: (xs[0].x + xs[xs.length - 1].x) / 2, y: TOP + d * LEVEL_H });
  };
  walk(root, 0);
  for (const [k, p] of pos) if (!p) pos.delete(k);
  return pos;
}

function layout(out) {
  const T = out.tree.t;
  const W = (2 * T - 1) * CELL_W + 2 * PADX;
  const pos = out.freeze ? place(out.freeze.nodes, out.freeze.root, W) : place(out.nodes, out.tree.root, W);
  // Nodes the base layout has no place for: above their children, beside a
  // sibling, or right of the node they were split from.
  for (let pass = 0; pass < 3; pass++) {
    for (const o of out.display) {
      if (pos.has(o)) continue;
      const n = out.nodes.get(o);
      const kids = n ? n.kids.filter((k) => pos.has(k)) : [];
      if (kids.length) {
        const a = pos.get(kids[0]), b = pos.get(kids[kids.length - 1]);
        pos.set(o, { x: (a.x + b.x) / 2, y: a.y - LEVEL_H });
        continue;
      }
      for (const [p, pn] of out.nodes) {
        const j = pn.kids.indexOf(o);
        if (j < 0) continue;
        const prev = pn.kids.slice(0, j).reverse().find((k) => pos.has(k) && k !== o);
        const next = pn.kids.slice(j + 1).find((k) => pos.has(k) && k !== o);
        if (prev) { pos.set(o, { x: pos.get(prev).x + W + GAP, y: pos.get(prev).y }); break; }
        if (next) { pos.set(o, { x: pos.get(next).x - W - GAP, y: pos.get(next).y }); break; }
        if (pos.has(p)) { pos.set(o, { x: pos.get(p).x, y: pos.get(p).y + LEVEL_H }); break; }
      }
      if (pos.has(o)) continue;
      const anchor = out.tags.find((t) => (t.name === 'left' || t.name === 'child') && pos.has(t.target));
      if (pass === 2 || anchor) {
        const a = anchor ? pos.get(anchor.target) : { x: Math.max(PAD, ...[...pos.values()].map((p) => p.x)), y: TOP };
        pos.set(o, { x: a.x + W + GAP, y: a.y + (anchor ? 0 : 0) });
      }
    }
  }
  let minY = Infinity, minX = Infinity, maxX = 0, maxY = 0;
  for (const p of pos.values()) { minY = Math.min(minY, p.y); minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x + W); maxY = Math.max(maxY, p.y); }
  const dy = minY < TOP ? TOP - minY : 0, dx = minX < PAD ? PAD - minX : 0;
  if (dx || dy) for (const p of pos.values()) { p.x += dx; p.y += dy; }
  return { pos, W, T, width: Math.max(maxX + dx + PAD, 160), height: maxY + dy + NODE_H + 52 };
}

function fitScale(v, w) {
  const vp = state.viewport || { device: 'laptop' };
  const base = vizScale(vp.device);
  const avail = v.scroll.clientWidth - 4;
  if (avail <= 0) return base;
  return Math.max(0.6, Math.min(base, avail / w));
}

const appear = (el, tr) => {
  el.style.transition = 'none';
  el.style.opacity = '0';
  el.style.transform = tr;
  void el.getBoundingClientRect();
  el.style.transition = '';
};
const fade = (el, map, k, ms) => {
  el.classList.add('bt-gone');
  el.style.opacity = '0';
  setTimeout(() => { if (el.classList.contains('bt-gone')) { el.remove(); if (map.get(k) === el) map.delete(k); } }, ms + 60);
};

function draw(v, out, ms) {
  const L = layout(out);
  const { pos, W, T } = L;
  const scale = fitScale(v, L.width);
  v.svg.setAttribute('viewBox', `0 0 ${L.width} ${L.height}`);
  v.svg.setAttribute('width', Math.ceil(L.width * scale));
  v.svg.setAttribute('height', Math.ceil(L.height * scale));
  v.scaleNow = scale;

  // Nodes: a frame of 2t − 1 slots.
  const seenN = new Set();
  for (const o of out.display) {
    const p = pos.get(o);
    const n = out.nodes.get(o);
    if (!p || !n) continue;
    seenN.add(o);
    let g = v.nodeEls.get(o);
    if (!g || g.classList.contains('bt-gone')) {
      if (g) g.remove();
      g = svgEl('g', { class: 'bt-node' });
      g.appendChild(svgEl('rect', { class: 'bt-box', x: 0, y: 0, rx: 7, ry: 7, width: W, height: NODE_H }));
      for (let j = 0; j < 2 * T - 1; j++) g.appendChild(svgEl('rect', { class: 'bt-slot', x: PADX + j * CELL_W + 2, y: 3, width: CELL_W - 4, height: NODE_H - 6, rx: 4, ry: 4 }));
      const tg = svgEl('text', { class: 'bt-cap', x: W - 2, y: -5, 'text-anchor': 'end' });
      g.appendChild(tg);
      v.gNodes.appendChild(g);
      v.nodeEls.set(o, g);
      appear(g, `translate(${p.x}px, ${p.y}px)`);
    }
    const isRoot = o === out.tree.root;
    const cap = n.keys.length === 2 * T - 1 ? 'full' : !isRoot && n.keys.length === T - 1 ? 'min' : '';
    const mark = out.marks.get(o);
    g.setAttribute('class', `bt-node${mark ? ` bt-${mark}` : ''}${out.levelHi.has(o) ? ' bt-level' : ''}${cap ? ` bt-has-${cap}` : ''}`);
    const slots = [...g.querySelectorAll('.bt-slot')];
    slots.forEach((s, j) => s.classList.toggle('bt-slot-empty', j >= n.keys.length));
    const tg = g.querySelector('.bt-cap');
    tg.textContent = cap;
    tg.setAttribute('class', `bt-cap${cap ? ` bt-cap-${cap}` : ''}`);
    g.style.opacity = '1';
    g.style.transform = `translate(${p.x}px, ${p.y}px)`;
  }
  for (const [k, g] of v.nodeEls) if (!seenN.has(k) && !g.classList.contains('bt-gone')) fade(g, v.nodeEls, k, ms);

  // Edges: from the gap between keys j-1 and j down to the child's top.
  const seenE = new Set();
  for (const o of out.display) {
    const p = pos.get(o), n = out.nodes.get(o);
    if (!p || !n) continue;
    n.kids.forEach((c, j) => {
      const q = pos.get(c);
      if (!q || !seenN.has(c)) return;
      const k = `${o}>${c}`;
      seenE.add(k);
      let path = v.edgeEls.get(k);
      if (!path) { path = svgEl('path'); v.gEdges.appendChild(path); v.edgeEls.set(k, path); }
      const d = `M ${p.x + PADX + j * CELL_W} ${p.y + NODE_H} L ${q.x + W / 2} ${q.y}`;
      path.setAttribute('d', d);
      path.style.d = `path("${d}")`;
      const m = out.edges.get(k);
      path.setAttribute('class', `bt-edge${m ? ` bt-edge-${m}` : ''}`);
    });
  }
  for (const [k, el] of v.edgeEls) if (!seenE.has(k)) { el.remove(); v.edgeEls.delete(k); }

  // Keys: one element per key value (+ one per faded copy).
  const seenK = new Set();
  for (const o of out.display) {
    const p = pos.get(o), n = out.nodes.get(o);
    if (!p || !n) continue;
    n.keys.forEach((key, j) => {
      const s = JSON.stringify(key);
      const copy = out.copies.has(`${s}@${o}`);
      const id = copy ? `${s}@copy@${o}` : s;
      seenK.add(id);
      let g = v.keyEls.get(id);
      const tr = `translate(${p.x + PADX + j * CELL_W + 2}px, ${p.y + 3}px)`;
      if (!g || g.classList.contains('bt-gone')) {
        if (g) g.remove();
        g = svgEl('g', { class: 'bt-key' });
        g.appendChild(svgEl('rect', { x: 0, y: 0, width: CELL_W - 4, height: NODE_H - 6, rx: 4, ry: 4 }));
        const tx = svgEl('text', { x: (CELL_W - 4) / 2, y: (NODE_H - 6) / 2 + 4.5, 'text-anchor': 'middle' });
        g.appendChild(tx);
        const vb = svgEl('g', { class: 'bt-visit' });
        vb.appendChild(svgEl('circle', { cx: CELL_W - 6, cy: -2, r: 7 }));
        vb.appendChild(svgEl('text', { x: CELL_W - 6, y: 1.5, 'text-anchor': 'middle' }));
        g.appendChild(vb);
        v.gKeys.appendChild(g);
        v.keyEls.set(id, g);
        appear(g, tr);
      }
      g.firstChild.nextSibling.textContent = label(key);
      const km = out.keyMarks.get(s);
      g.setAttribute('class', `bt-key${copy ? ' bt-copy' : ''}${km ? ` bt-key-${km}` : ''}`);
      const vn = out.visits.get(s);
      const vb = g.querySelector('.bt-visit');
      vb.style.display = vn === undefined || copy ? 'none' : '';
      if (vn !== undefined) vb.lastChild.textContent = String(vn);
      g.style.opacity = '';
      g.style.transform = tr;
    });
  }
  for (const [k, g] of v.keyEls) if (!seenK.has(k) && !g.classList.contains('bt-gone')) fade(g, v.keyEls, k, ms);

  // Tags under their node, stacked.
  const seenT = new Set();
  const rows = new Map();
  for (const tg of out.tags) {
    const p = pos.get(tg.target);
    if (!p) continue;
    seenT.add(tg.name);
    let el = v.tagEls.get(tg.name);
    if (!el) { el = svgEl('text', { 'text-anchor': 'middle' }); v.gTags.appendChild(el); v.tagEls.set(tg.name, el); appear(el, `translate(${p.x + W / 2}px, ${p.y + NODE_H + 14}px)`); }
    const r = rows.get(tg.target) || 0;
    rows.set(tg.target, r + 1);
    el.setAttribute('class', `bst-tag${tg.name === 'node' ? ' bst-tag-cur' : ''}`);
    el.textContent = r ? tg.name : `▲ ${tg.name}`;
    el.style.opacity = '1';
    el.style.transform = `translate(${p.x + W / 2}px, ${p.y + NODE_H + 14 + r * 12}px)`;
  }
  for (const [k, el] of v.tagEls) if (!seenT.has(k)) { el.remove(); v.tagEls.delete(k); }

  // Scan marker `i`.
  const sp = out.scan && pos.get(out.scan.node);
  if (sp) {
    let g = v.scanEl;
    if (!g) {
      g = svgEl('g', { class: 'bt-scan' });
      g.appendChild(svgEl('path', { d: 'M -6 -8 L 6 -8 L 0 0 z' }));   // above the node, pointing down
      g.appendChild(svgEl('text', { x: 0, y: -11, 'text-anchor': 'middle' }));
      v.gOver.appendChild(g);
      v.scanEl = g;
      appear(g, 'translate(0px, 0px)');
    }
    const n = out.nodes.get(out.scan.node);
    const i = out.scan.i;
    const atGap = out.scan.gap || !n || i >= n.keys.length;
    const x = sp.x + PADX + i * CELL_W + (atGap ? 0 : CELL_W / 2);
    g.lastChild.textContent = `i=${i}`;
    g.style.opacity = '1';
    g.style.transform = `translate(${x}px, ${sp.y - 2}px)`;
  } else if (v.scanEl) { v.scanEl.remove(); v.scanEl = null; }
  return L;
}

function keepInView(v, out, L, ms) {
  const act = [...out.marks].find(([, m]) => m === 'active' || m === 'active-bad');
  const p = act ? L.pos.get(act[0]) : null;
  if (!p) return;
  const sc = v.scroll, s = v.scaleNow || 1;
  const vw = sc.clientWidth, vh = sc.clientHeight;
  if (!vw || !vh) return;
  const sr = sc.getBoundingClientRect(), gr = v.svg.getBoundingClientRect();
  const ox = gr.left - sr.left + sc.scrollLeft, oy = gr.top - sr.top + sc.scrollTop;
  const x1 = (p.x - 40) * s + ox, x2 = (p.x + L.W + 40) * s + ox, y1 = (p.y - 30) * s + oy, y2 = (p.y + NODE_H + 40) * s + oy;
  let left = sc.scrollLeft, top = sc.scrollTop;
  if (x1 < left || x2 > left + vw) left = Math.max(0, (x1 + x2) / 2 - vw / 2);
  if (y1 < top || y2 > top + vh) top = Math.max(0, (y1 + y2) / 2 - vh / 2);
  if (left !== sc.scrollLeft || top !== sc.scrollTop) sc.scrollTo({ left, top, behavior: ms > 0 ? 'smooth' : 'auto' });
}

export function renderBtreePanel() {
  if (!state.steps.length) { hideOutTabsAll(state.dsaMode); return; }
  const F = facts();
  const first = treeFound(F) ? F.tables[0].first : -1;
  els.outTabs.hidden = false;
  els.outTitle.hidden = true;
  els.tabBtree.hidden = false;
  if (!state.userTab && !state.btreeAnnounced && first >= 0 && state.idx >= first) {
    state.btreeAnnounced = true;
    state.outTab = 'btree';
  }
  els.tabOut.classList.toggle('active', state.outTab === 'out');
  els.tabBtree.classList.toggle('active', state.outTab === 'btree');
  els.output.hidden = state.outTab !== 'out';
  els.btreeBody.hidden = state.outTab !== 'btree';
  if (state.outTab !== 'btree') return;

  const body = els.btreeBody;
  if (first < 0 || state.idx < first) {
    if (body._btView && body._btView.ro) body._btView.ro.disconnect();
    body._btView = null;
    showMessage(body, first < 0 ? 'No B-tree found — needs a class with root and t, and nodes with keys and children lists.' : 'The tree has not been created yet.', 'Use Prev/Next to navigate.');
    return;
  }
  const v = ensureView(body);
  const sameRun = v.stepsRef === state.steps;
  if (!sameRun) {
    for (const g of [v.gEdges, v.gNodes, v.gKeys, v.gTags, v.gOver]) g.innerHTML = '';
    v.nodeEls.clear(); v.keyEls.clear(); v.edgeEls.clear(); v.tagEls.clear(); v.scanEl = null;
  }
  const newStep = !sameRun || state.idx !== v.lastStep;
  v.stepsRef = state.steps;
  v.lastStep = state.idx;
  const ms = animMs();
  body.style.setProperty('--tp-anim', `${ms}ms`);
  v.svg.style.setProperty('--tp-anim', `${ms}ms`);

  const out = frameAt(F, state.idx);
  v.lastModel = out;
  const c = out.counters;
  const op = out.op;
  v.strip.innerHTML = `
    <span class="tp-arr">${escapeHtml(out.tree ? out.tree.cls : 'tree')}</span>
    ${op ? `<span class="tp-ptr${op.live ? '' : ' bst-op-last'}">${op.live ? '' : '<span class="tp-cap-muted">last: </span>'}${escapeHtml(op.label)}</span>` : ''}
    ${out.badge ? `<span class="tp-badge ht-badge-err">${escapeHtml(out.badge.text)}</span>` : ''}
    ${out.chain ? `<span class="tp-badge avl-badge-rot rb-chain">${out.chain.map((e) => (e.current ? `<b>${escapeHtml(e.text)}</b>` : escapeHtml(e.short))).join(' → ')}</span>` : ''}
    ${c ? `<span class="bst-counters">${escapeHtml(c.sizeName)} <b>${c.size}</b>${c.extra.map(([k, n]) => `<span class="rt-dot">·</span>${escapeHtml(k)} <b>${n}</b>`).join('')}</span>` : ''}`;
  setCaption(v, out.caption);
  v.rules.hidden = !out.rules;
  if (out.rules) {
    const rh = out.rules.paused
      ? '<span class="rb-rule rb-rule-paused">rules 1–4 paused while keys move between nodes</span>'
      : out.rules.items.map((x) => `<span class="rb-rule ${x.ok ? 'rb-rule-ok' : 'rb-rule-bad'}">${x.ok ? '✓' : '✗'} rule ${x.n}: ${escapeHtml(x.text)}</span>`).join('');
    if (v.rules._html !== rh) { v.rules.innerHTML = rh; v.rules._html = rh; }
  }

  if (out.tree) {
    const L = draw(v, out, ms);
    if (newStep) {
      for (const [k, cls] of out.flashes) {
        if (k.startsWith('k:')) { const g = v.keyEls.get(k.slice(2)); if (g) flash(g, cls); }
        if (k.startsWith('min:')) { const g = v.nodeEls.get(k.slice(4)); if (g) flash(g, cls); }
      }
      keepInView(v, out, L, ms);
    }
  }

  const rows = out.stack.map((f) => `<div class="rt-fr${f.ret !== null ? ' rt-fr-ret' : f.active ? ' rt-fr-active' : ''}" title="${escapeHtml(f.label)}">${escapeHtml(f.label)}${f.ret !== null ? `<span class="rt-fr-val">→ ${escapeHtml(f.ret)}</span>` : ''}</div>`);
  const sh = `<div class="rt-stack-title">call stack</div>${rows.length ? rows.join('') : '<div class="bst-stack-empty">(no tree method running)</div>'}`;
  if (v.stack._html !== sh) { v.stack.innerHTML = sh; v.stack._html = sh; }

  v.result.hidden = !out.result;
  if (out.result) {
    const items = out.result.items;
    const rh = `<span class="bst-result-name">${escapeHtml(out.result.name)} =</span> [${items.map((k, n) => `<span class="bst-chip${n === items.length - 1 && op && op.live ? ' bst-chip-new' : ''}">${escapeHtml(py(k, 10))}</span>`).join(', ')}]`;
    if (v.result._html !== rh) { v.result.innerHTML = rh; v.result._html = rh; }
  }

  setLegend(v, [
    ['bst-sw-path', 'on the call path'],
    ['bst-sw-active', 'current node'],
    ['bt-sw-full', 'full (2t − 1 keys)'],
    ['bt-sw-min', 'min (t − 1 keys)'],
    ['bt-sw-copy', 'key still in its old node'],
    ['bst-sw-found', 'found / answer'],
    ['bst-sw-err', 'miss / duplicate / rule broken'],
  ]);
}
