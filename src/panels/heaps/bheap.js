/* ═══════════════ Binary heap pane (2026-11-30 binary heap design) ═══════════════
   Draws the view model of panels/bheapFacts.js:
   - each heap twice, linked: the complete tree on top and the array row
     under it (cells tinted by tree level), one highlight in both (Q4);
   - values are tokens, so a swap glides in both views at once; the popped
     last value and the extracted root float beside the tree (Q6, Q13);
   - arcs between the array cells being related, dashed past-the-end slots,
     index tags under the cells and the nodes (Q5, Q7, Q11);
   - the rules strip, chain, counters, call stack, extracted-so-far chips. */

import { state } from '../../state.js';
import { els } from '../../dom.js';
import { escapeHtml } from '../../utils.js';
import { setCaption, setLegend, showMessage, flash, animMs } from '../kits/pointerKit.js';
import { hideOutTabsAll } from '../kits/shared.js';
import { vizScale } from '../../viewportClass.js';
import { analyse, frameAt, heapFound, levelOf, py } from './bheapFacts.js';

const SVGNS = 'http://www.w3.org/2000/svg';
const R = 15;
const SW = 40;        // tree slot width at the deepest level
const LEVEL_H = 56;
const CW = 34;        // array cell pitch
const CH = 28;
const PAD = 16;
const TOP = 40;
const SIDE = 84;      // room for the floating values right of the tree
const HEAP_GAP = 36;

let cache = { steps: null, facts: null };
function facts() {
  if (cache.steps !== state.steps) cache = { steps: state.steps, facts: analyse(state.steps) };
  return cache.facts;
}
export function bheapFound() {
  return state.steps.length > 0 && heapFound(facts());
}

const svgEl = (tag, attrs = {}) => {
  const el = document.createElementNS(SVGNS, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  return el;
};
const label = (v) => { const s = py(v, 6); return s.length > 5 ? s.slice(0, 5) + '…' : s; };

function ensureView(body) {
  const old = body._bhView;
  if (old && body.contains(old.svg)) return old;
  body.innerHTML = `
    <div class="tp-strip bst-strip"></div>
    <div class="tp-caption" aria-live="polite"></div>
    <div class="rb-rules" hidden></div>
    <div class="bst-main">
      <div class="bst-scroll">
        <svg class="bst-svg bh-svg" xmlns="${SVGNS}"><g class="bh-back"></g><g class="bh-tokens"></g><g class="bh-front"></g></svg>
      </div>
      <div class="rt-stack bst-stack"></div>
    </div>
    <div class="bst-result" hidden></div>
    <div class="tp-legend"></div>`;
  const q = (s) => body.querySelector(s);
  const v = {
    body, strip: q('.bst-strip'), caption: q('.tp-caption'), rules: q('.rb-rules'), main: q('.bst-main'), scroll: q('.bst-scroll'),
    svg: q('.bh-svg'), gBack: q('.bh-back'), gTok: q('.bh-tokens'), gFront: q('.bh-front'),
    stack: q('.bst-stack'), result: q('.bst-result'), legend: q('.tp-legend'),
    tokEls: new Map(), lastStep: -1, stepsRef: null, legendHtml: null,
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
  body._bhView = v;
  return v;
}

// ── layout: each heap a block — tree slots by index, the array row below ──
function layout(out) {
  const blocks = [];
  let x0 = PAD, height = 0;
  for (const h of out.heaps) {
    const D = Math.max(h.depth || 0, levelOf(Math.max(0, h.items.length - 1)));
    const treeW = Math.max(Math.pow(2, D) * SW, 120);
    const cells = Math.max(h.items.length + 2, Math.pow(2, D + 1) - 1, 4);
    const arrW = cells * CW;
    const arrY = TOP + D * LEVEL_H + R + 40;
    const w = Math.max(treeW + SIDE, arrW);
    const bx = x0;   // the closures below must not see x0 move on
    const node = (k) => { const d = levelOf(k), p = k - (Math.pow(2, d) - 1); return { x: bx + (p + 0.5) * treeW / Math.pow(2, d), y: TOP + d * LEVEL_H, d }; };
    const cell = (k) => ({ x: bx + k * CW, y: arrY });
    blocks.push({ oid: h.oid, h, D, x0, treeW, arrY, node, cell, side: { x: x0 + treeW + SIDE / 2, y: TOP } });
    x0 += w + HEAP_GAP;
    height = Math.max(height, arrY + CH + 34);
  }
  return { blocks, width: Math.max(x0 - HEAP_GAP + PAD, 260), height };
}

// Fit the width and the height, never below 0.6.
function fitScale(v, w, hgt) {
  const vp = state.viewport || { device: 'laptop' };
  const base = vizScale(vp.device);
  const aw = v.scroll.clientWidth - 4, ah = v.scroll.clientHeight - 4;
  if (aw <= 0) return base;
  return Math.max(0.6, Math.min(base, aw / w, ah > 40 ? ah / hgt : base));
}

const appear = (el, tr) => {
  el.style.transition = 'none';
  el.style.opacity = '0';
  el.style.transform = tr;
  void el.getBoundingClientRect();
  el.style.transition = '';
};
const fade = (el, map, k, ms) => {
  el.classList.add('bh-fading');
  el.style.opacity = '0';
  setTimeout(() => { if (el.classList.contains('bh-fading')) { el.remove(); if (map.get(k) === el) map.delete(k); } }, ms + 60);
};

function draw(v, out, ms) {
  const L = layout(out);
  const scale = fitScale(v, L.width, L.height);
  v.svg.setAttribute('viewBox', `0 0 ${L.width} ${L.height}`);
  v.svg.setAttribute('width', Math.ceil(L.width * scale));
  v.svg.setAttribute('height', Math.ceil(L.height * scale));
  v.scaleNow = scale;
  const back = v.gBack, front = v.gFront;
  back.innerHTML = '';
  front.innerHTML = '';
  const add = (g, tag, attrs, text) => { const el = svgEl(tag, attrs); if (text !== undefined) el.textContent = text; g.appendChild(el); return el; };
  const seen = new Set();

  for (const b of L.blocks) {
    const h = b.h;
    const n = h.items.length;
    const mk = (k) => out.marks.get(`${h.oid}:${k}`);
    const blk = add(back, 'g', { class: `bh-block${h.dim ? ' bh-dim' : ''}` });
    add(blk, 'text', { class: 'bh-heap-name', x: b.x0, y: 14 }, `${h.name}.${h.listName}  ·  size ${n}`);
    if (!n) add(blk, 'text', { class: 'bh-empty', x: b.x0 + 4, y: TOP + 4 }, 'empty: []');
    // Tree edges and index badges.
    for (let k = 1; k < n; k++) {
      const p = b.node(Math.floor((k - 1) / 2)), c = b.node(k);
      const e = out.edges.get(`${h.oid}:${Math.floor((k - 1) / 2)}>${k}`);
      add(blk, 'path', { class: `bh-edge${e ? ` bh-edge-${e}` : ''}`, d: `M ${p.x} ${p.y + R} L ${c.x} ${c.y - R}` });
    }
    for (let k = 0; k < n; k++) { const p = b.node(k); add(blk, 'text', { class: 'bh-idx', x: p.x + R + 2, y: p.y - R + 4 }, String(k)); }
    // Array cells, tinted by level, with their index.
    for (let k = 0; k < n; k++) {
      const c = b.cell(k);
      const m = mk(k);
      add(blk, 'rect', { class: `bh-cell bh-lv${levelOf(k) % 4}${m ? ` bh-c-${m}` : ''}`, x: c.x, y: c.y, width: CW - 4, height: CH, rx: 4 });
      add(blk, 'text', { class: 'bh-cidx', x: c.x + (CW - 4) / 2, y: c.y - 4, 'text-anchor': 'middle' }, String(k));
    }
    // Past-the-end children: dashed slots in the tree (when drawn) and after the last cell.
    out.ghosts.filter((g) => g.heap === h.oid).forEach((g, j) => {
      if (levelOf(g.idx) <= b.D) { const p = b.node(g.idx); add(blk, 'circle', { class: 'bh-ghost', cx: p.x, cy: p.y, r: R }); add(blk, 'text', { class: 'bh-ghost-t', x: p.x, y: p.y + 4, 'text-anchor': 'middle' }, '—'); }
      const c = b.cell(n + j);
      add(blk, 'rect', { class: 'bh-cell bh-cell-ghost', x: c.x, y: c.y, width: CW - 4, height: CH, rx: 4 });
      add(blk, 'text', { class: 'bh-cidx bh-cidx-ghost', x: c.x + (CW - 4) / 2, y: c.y - 4, 'text-anchor': 'middle' }, String(g.idx));
      add(blk, 'text', { class: 'bh-ghost-t', x: c.x + (CW - 4) / 2, y: c.y + 18, 'text-anchor': 'middle' }, '✗');
    });
    // Arcs between related cells (above the array row).
    const ghostCell = (idx) => { const j = out.ghosts.filter((g) => g.heap === h.oid).findIndex((g) => g.idx === idx); return j >= 0 ? n + j : idx; };
    for (const a of out.arcs.filter((x) => x.heap === h.oid)) {
      const f = b.cell(a.from), t = b.cell(a.to < n ? a.to : ghostCell(a.to));
      const x1 = f.x + (CW - 4) / 2, x2 = t.x + (CW - 4) / 2, y = f.y - 12;
      add(front, 'path', { class: `bh-arc${a.kind === 'ghost' ? ' bh-arc-ghost' : ''}`, d: `M ${x1} ${y} Q ${(x1 + x2) / 2} ${y - 16 - Math.min(40, Math.abs(x2 - x1) / 4)} ${x2} ${y}` });
    }
    // Tokens: one node in the tree and one value in the array per value.
    h.toks.forEach((tk, k) => {
      const m = mk(k);
      place(v, `t:${tk}`, 'node', b.node(k), h.items[k], m, seen);
      const c = b.cell(k);
      place(v, `a:${tk}`, 'cellv', { x: c.x + (CW - 4) / 2, y: c.y + CH / 2 }, h.items[k], m, seen);
    });
    // Floating values: the extracted root (answer) and the popped last value (in hand).
    out.extras.filter((e) => e.heap === h.oid).forEach((e, j) => {
      const p = { x: b.side.x, y: b.side.y + j * 58 };
      place(v, `t:${e.tok}`, 'node', p, e.value, e.kind, seen);
      add(front, 'text', { class: `bh-float-label bh-float-${e.kind}`, x: p.x, y: p.y + R + 13, 'text-anchor': 'middle' }, e.kind === 'out' ? `${e.label || 'answer'} ✓` : `${e.label || 'in hand'}`);
    });
    // Index tags: under the array cell and under the tree node.
    const rowsA = new Map(), rowsT = new Map();
    for (const tg of out.tags.filter((x) => x.heap === h.oid)) {
      const c = b.cell(tg.idx), p = b.node(tg.idx);
      const ra = rowsA.get(tg.idx) || 0, rt = rowsT.get(tg.idx) || 0;
      rowsA.set(tg.idx, ra + 1); rowsT.set(tg.idx, rt + 1);
      add(front, 'text', { class: `bst-tag bh-ttag${ra === 0 ? ' bst-tag-cur' : ''}`, x: c.x + (CW - 4) / 2, y: c.y + CH + 11 + ra * 10, 'text-anchor': 'middle' }, tg.name);
      if (levelOf(tg.idx) <= b.D) add(front, 'text', { class: 'bst-tag bh-ttag', x: p.x, y: p.y + R + 11 + rt * 10, 'text-anchor': 'middle' }, tg.name);
    }
  }
  for (const [k, el] of v.tokEls) if (!seen.has(k) && !el.classList.contains('bh-fading')) fade(el, v.tokEls, k, ms);
  return L;
}

// Keep the value being placed (or the heap in use) in view.
function keepInView(v, out, L, ms) {
  const hit = [...out.marks].find(([, m]) => m === 'active' || m === 'swap' || m === 'answer');
  let p = null;
  if (hit) { const [oid, k] = hit[0].split(':'); const b = L.blocks.find((x) => x.oid === oid); if (b) p = b.node(Number(k)); }
  if (!p) { const b = L.blocks.find((x) => !x.h.dim && out.op && out.op.live); if (b) p = { x: b.x0 + b.treeW / 2, y: TOP }; }
  if (!p) return;
  const sc = v.scroll, s = v.scaleNow || 1;
  const vw = sc.clientWidth;
  if (!vw) return;
  const x1 = (p.x - 120) * s, x2 = (p.x + 160) * s;
  let left = sc.scrollLeft;
  if (x1 < left || x2 > left + vw) left = Math.max(0, (x1 + x2) / 2 - vw / 2);
  if (left !== sc.scrollLeft) sc.scrollTo({ left, behavior: ms > 0 ? 'smooth' : 'auto' });
}

function place(v, key, kind, p, value, m, seen) {
  seen.add(key);
  let g = v.tokEls.get(key);
  if (!g || g.classList.contains('bh-fading')) {
    if (g) g.remove();
    g = svgEl('g');
    if (kind === 'node') g.appendChild(svgEl('circle', { class: 'bh-circle', r: R }));
    g.appendChild(svgEl('text', { class: kind === 'node' ? 'bh-val' : 'bh-cval', y: 4.5, 'text-anchor': 'middle' }));
    v.gTok.appendChild(g);
    v.tokEls.set(key, g);
    appear(g, `translate(${p.x}px, ${p.y}px)`);
  }
  g.setAttribute('class', `${kind === 'node' ? 'bh-node' : 'bh-cv'}${m ? ` bh-${m}` : ''}`);
  g.querySelector('text').textContent = label(value);
  g.style.opacity = '';
  g.style.transform = `translate(${p.x}px, ${p.y}px)`;
}

export function renderBheapPanel() {
  if (!state.steps.length) { hideOutTabsAll(state.dsaMode); return; }
  const F = facts();
  const first = heapFound(F) ? F.tables[0].first : -1;
  els.outTabs.hidden = false;
  els.outTitle.hidden = true;
  els.tabBheap.hidden = false;
  if (!state.userTab && !state.bheapAnnounced && first >= 0 && state.idx >= first) {
    state.bheapAnnounced = true;
    state.outTab = 'bheap';
  }
  els.tabOut.classList.toggle('active', state.outTab === 'out');
  els.tabBheap.classList.toggle('active', state.outTab === 'bheap');
  els.output.hidden = state.outTab !== 'out';
  els.bheapBody.hidden = state.outTab !== 'bheap';
  if (state.outTab !== 'bheap') return;

  const body = els.bheapBody;
  if (first < 0 || state.idx < first) {
    if (body._bhView && body._bhView.ro) body._bhView.ro.disconnect();
    body._bhView = null;
    showMessage(body, first < 0 ? 'No binary heap found — needs a class with a list attribute such as heap.' : 'The heap has not been created yet.', 'Use Prev/Next to navigate.');
    return;
  }
  const v = ensureView(body);
  const sameRun = v.stepsRef === state.steps;
  if (!sameRun) { v.gTok.innerHTML = ''; v.tokEls.clear(); }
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
    <span class="tp-arr">${out.order === 'min' ? 'Min' : 'Max'}-heap</span>
    ${op ? `<span class="tp-ptr${op.live ? '' : ' bst-op-last'}">${op.live ? '' : '<span class="tp-cap-muted">last: </span>'}${escapeHtml(op.label)}</span>` : ''}
    ${out.badge ? `<span class="tp-badge ht-badge-err">${escapeHtml(out.badge.text)}</span>` : ''}
    ${out.chain ? `<span class="tp-badge avl-badge-rot rb-chain">${out.chain.map((e) => (e.current ? `<b>${escapeHtml(e.text)}</b>` : escapeHtml(e.short))).join(' → ')}</span>` : ''}
    ${c ? `<span class="bst-counters">${escapeHtml(c.sizeName)} <b>${c.size}</b>${c.extra.map(([k, n]) => `<span class="rt-dot">·</span>${escapeHtml(k)} <b>${escapeHtml(String(n))}</b>`).join('')}</span>` : ''}`;
  setCaption(v, out.caption);
  v.rules.hidden = !out.rules;
  if (out.rules) {
    const rh = out.rules.items.map((x) => `<span class="rb-rule ${x.ok ? 'rb-rule-ok' : 'rb-rule-bad'}">${x.ok ? '✓' : '✗'} rule ${x.n}: ${escapeHtml(x.text)}</span>`).join('');
    if (v.rules._html !== rh) { v.rules.innerHTML = rh; v.rules._html = rh; }
  }

  if (out.heaps.length) {
    const L = draw(v, out, ms);
    if (newStep) {
      for (const [tk, cls] of out.flashes) { flash(v.tokEls.get(`t:${tk}`), cls); flash(v.tokEls.get(`a:${tk}`), cls); }
      keepInView(v, out, L, ms);
    }
  }

  const rows = out.stack.map((f) => `<div class="rt-fr${f.ret !== null ? ' rt-fr-ret' : f.active ? ' rt-fr-active' : ''}" title="${escapeHtml(f.label)}">${escapeHtml(f.label)}${f.ret !== null ? `<span class="rt-fr-val">→ ${escapeHtml(f.ret)}</span>` : ''}</div>`);
  const sh = `<div class="rt-stack-title">call stack</div>${rows.length ? rows.join('') : '<div class="bst-stack-empty">(no heap method running)</div>'}`;
  if (v.stack._html !== sh) { v.stack.innerHTML = sh; v.stack._html = sh; }

  v.result.hidden = !out.sorted;
  if (out.sorted) {
    const s = out.sorted;
    const chips = s.items.map((x, n) => `<span class="bst-chip${s.fresh && n === s.items.length - 1 ? ' bst-chip-new' : ''}">${escapeHtml(py(x, 8))}</span>`).join(' ');
    const rh = `<span class="bst-result-name">extracted from ${escapeHtml(s.name)} so far:</span> [${chips}] <span class="tp-cap-muted">— each is the ${out.order === 'min' ? 'smallest' : 'largest'} left, so they come out sorted</span>`;
    if (v.result._html !== rh) { v.result.innerHTML = rh; v.result._html = rh; }
  }

  setLegend(v, [
    ['bst-sw-active', 'the value being placed'],
    ['bh-sw-target', 'compared with it'],
    ['bh-sw-swap', 'swapping'],
    ['bh-sw-new', 'just appended'],
    ['bh-sw-ok', 'already a heap'],
    ['bh-sw-ghost', 'past the end (no child)'],
    ['bst-sw-err', 'heap order broken'],
  ]);
}
