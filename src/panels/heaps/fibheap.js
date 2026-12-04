/* ═══════════════ Fibonacci heap pane (2026-11-30 Fibonacci heap design) ═══════════════
   Draws the view model of panels/fibFacts.js:
   - each heap as a root row with its trees hanging below, labelled by its
     variable name; siblings joined by ring lines with a wrap-around arc, a
     dot on the edge to the child the `child` pointer names (Q3, Q4);
   - nodes as circles with the key, a degree badge and an amber mark dot; a
     `min` tag per heap; local tags under nodes (Q4, Q20, Q22);
   - positions held while a freeze window runs, then everything glides (Q16);
   - the root_by_degree table above the consolidating heap, slots pointing at
     their roots (Q7, Q17); ring / snapshot chips under the picture (Q8);
   - the rules strip, chain, counters with Φ, call stack (Q12–Q14). */

import { state } from '../../state.js';
import { els } from '../../dom.js';
import { escapeHtml } from '../../utils.js';
import { setCaption, setLegend, showMessage, flash, animMs } from '../kits/pointerKit.js';
import { hideOutTabsAll } from '../kits/shared.js';
import { vizScale } from '../../viewportClass.js';
import { analyse, frameAt, heapFound, py } from './fibFacts.js';

const SVGNS = 'http://www.w3.org/2000/svg';
const R = 15;
const NW = 38;
const GAP = 10;
const ROOT_GAP = 16;
const LEVEL_H = 70;
const BAND = 78;
const PAD = 18;
const HEAP_GAP = 44;
const SLOT_W = 30;

let cache = { steps: null, facts: null };
function facts() {
  if (cache.steps !== state.steps) cache = { steps: state.steps, facts: analyse(state.steps) };
  return cache.facts;
}
export function fibFound() {
  return state.steps.length > 0 && heapFound(facts());
}

const svgEl = (tag, attrs = {}) => {
  const el = document.createElementNS(SVGNS, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  return el;
};
const keyLabel = (k) => (k === '-inf' ? '−∞' : k === 'inf' ? '∞' : typeof k === 'string' ? (k.length > 4 ? k.slice(0, 4) + '…' : k) : py(k, 5));

function ensureView(body) {
  const old = body._fhView;
  if (old && body.contains(old.svg)) return old;
  body.innerHTML = `
    <div class="tp-strip bst-strip"></div>
    <div class="tp-caption" aria-live="polite"></div>
    <div class="rb-rules" hidden></div>
    <div class="bst-main">
      <div class="bst-scroll">
        <svg class="bst-svg fh-svg" xmlns="${SVGNS}"><g class="fh-back"></g><g class="fh-edges"></g><g class="fh-nodes"></g><g class="fh-tags"></g><g class="fh-over"></g></svg>
      </div>
      <div class="rt-stack bst-stack"></div>
    </div>
    <div class="bst-result" hidden></div>
    <div class="tp-legend"></div>`;
  const q = (s) => body.querySelector(s);
  const v = {
    body, strip: q('.bst-strip'), caption: q('.tp-caption'), rules: q('.rb-rules'), main: q('.bst-main'), scroll: q('.bst-scroll'),
    svg: q('.fh-svg'), gBack: q('.fh-back'), gEdges: q('.fh-edges'), gNodes: q('.fh-nodes'), gTags: q('.fh-tags'), gOver: q('.fh-over'),
    stack: q('.bst-stack'), result: q('.bst-result'), legend: q('.tp-legend'),
    nodeEls: new Map(), edgeEls: new Map(), tagEls: new Map(), lastStep: -1, stepsRef: null, legendHtml: null,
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
  body._fhView = v;
  return v;
}

// ── layout: subtrees side by side, each parent centred over its children ──
function layoutStruct(S, heaps) {
  const widths = new Map();
  const width = (o) => {
    if (widths.has(o)) return widths.get(o);
    const ks = S.kids.get(o) || [];
    const w = ks.length ? Math.max(NW, ks.reduce((s, k) => s + width(k), 0) + GAP * (ks.length - 1)) : NW;
    widths.set(o, w);
    return w;
  };
  const pos = new Map();
  const place = (o, x, y, d) => {
    const w = width(o);
    pos.set(o, { x: x + w / 2, y, d });
    const ks = S.kids.get(o) || [];
    const tw = ks.reduce((s, k) => s + width(k), 0) + GAP * Math.max(0, ks.length - 1);
    let cx = x + (w - tw) / 2;
    for (const k of ks) { place(k, cx, y + LEVEL_H, d + 1); cx += width(k) + GAP; }
  };
  // Heaps side by side, root rows on one line, so a merge splice reads left to right.
  const boxes = [];
  let x0 = PAD, maxH = 0;
  const rootY = PAD + BAND + R;
  for (const h of heaps) {
    const roots = S.heaps.get(h.oid) || [];
    let x = x0;
    let depth = 0;
    for (const r of roots) { place(r, x, rootY, 0); x += width(r) + ROOT_GAP; }
    for (const o of roots) { const walk = (n) => { depth = Math.max(depth, pos.get(n).d); for (const k of S.kids.get(n) || []) walk(k); }; walk(o); }
    const x1 = Math.max(x - ROOT_GAP, x0 + 150);
    boxes.push({ oid: h.oid, top: PAD, rootY, x0, x1, roots });
    maxH = Math.max(maxH, BAND + depth * LEVEL_H + 2 * R + 30);
    x0 = x1 + HEAP_GAP;
  }
  return { pos, boxes, width: Math.max(x0 - HEAP_GAP + PAD, 280), height: PAD + maxH + PAD };
}
const layoutCache = new WeakMap();
function cachedLayout(S, heaps) {
  const k = heaps.map((h) => h.oid).join(',');
  let m = layoutCache.get(S);
  if (!m) { m = new Map(); layoutCache.set(S, m); }
  if (!m.has(k)) m.set(k, layoutStruct(S, heaps));
  return m.get(k);
}

function layout(out) {
  const L = cachedLayout(out.struct, out.heaps);
  const pos = new Map(L.pos);
  const boxOf = (hoid) => L.boxes.find((b) => b.oid === hoid) || L.boxes[0];
  let width = L.width;
  for (const e of out.extras) {
    const b = boxOf(e.heap);
    if (e.kind === 'out') {
      // Set aside just right of its heap's root row.
      const x = b.x1 + NW;
      pos.set(e.oid, { x, y: b.rootY, d: 0 });
      width = Math.max(width, x + R + PAD);
      continue;
    }
    const h = out.heaps.find((x) => x.oid === e.heap);
    const m = h && h.snap.min ? pos.get(h.snap.min) : null;
    pos.set(e.oid, m ? { x: m.x - NW * 0.7, y: b.rootY - 42, d: 0 } : { x: PAD + R + 4, y: b.rootY - 30, d: 0 });
  }
  return { ...L, pos, width };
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
  el.classList.add('fh-gone');
  el.style.opacity = '0';
  setTimeout(() => { if (el.classList.contains('fh-gone')) { el.remove(); if (map.get(k) === el) map.delete(k); } }, ms + 60);
};
const setPath = (el, d) => { el.setAttribute('d', d); el.style.d = `path("${d}")`; };
const edgeEl = (v, k, cls) => {
  let el = v.edgeEls.get(k);
  if (!el) { el = svgEl('path'); v.gEdges.appendChild(el); v.edgeEls.set(k, el); }
  el.setAttribute('class', cls);
  return el;
};

function draw(v, out, ms) {
  const L = layout(out);
  const { pos } = L;
  const scale = fitScale(v, L.width);
  v.svg.setAttribute('viewBox', `0 0 ${L.width} ${L.height}`);
  v.svg.setAttribute('width', Math.ceil(L.width * scale));
  v.svg.setAttribute('height', Math.ceil(L.height * scale));
  v.scaleNow = scale;
  const G = out.nodes, S = out.struct;

  // Heap labels, empty notes, the degree table.
  v.gBack.innerHTML = '';
  for (const b of L.boxes) {
    const h = out.heaps.find((x) => x.oid === b.oid);
    const t = svgEl('text', { class: 'fh-heap-name', x: b.x0, y: b.top + 12 });
    t.textContent = `${h.name}  ·  ${h.snap.sizeName} ${h.snap.size ?? b.roots.length}`;
    v.gBack.appendChild(t);
    if (!b.roots.length && !out.extras.some((e) => e.kind === 'new' && e.heap === b.oid)) {
      const e = svgEl('text', { class: 'fh-empty', x: b.x0 + 4, y: b.rootY + 4 });
      e.textContent = `empty (${h.snap.minName} = None)`;
      v.gBack.appendChild(e);
    }
  }
  const tb = out.table && L.boxes.find((b) => b.oid === out.table.heap);
  if (tb) {
    const y0 = tb.top + 24;
    const x0 = tb.x0 + 112;
    const lab = svgEl('text', { class: 'fh-table-name', x: tb.x0, y: y0 + 15 });
    lab.textContent = out.table.name;
    v.gBack.appendChild(lab);
    out.table.slots.forEach((o, j) => {
      const x = x0 + j * (SLOT_W + 4);
      const g = svgEl('g', { class: `fh-slot${j === out.table.active ? ' fh-slot-active' : ''}${o ? ' fh-slot-full' : ''}` });
      g.appendChild(svgEl('rect', { x, y: y0, width: SLOT_W, height: 22, rx: 4, ry: 4 }));
      const idx = svgEl('text', { class: 'fh-slot-idx', x: x + SLOT_W / 2, y: y0 - 3, 'text-anchor': 'middle' });
      idx.textContent = String(j);
      g.appendChild(idx);
      if (o && G.get(o)) {
        const kt = svgEl('text', { class: 'fh-slot-key', x: x + SLOT_W / 2, y: y0 + 15.5, 'text-anchor': 'middle' });
        kt.textContent = keyLabel(G.get(o).key);
        g.appendChild(kt);
        const p = pos.get(o);
        if (p) g.appendChild(svgEl('path', { class: 'fh-slot-line', d: `M ${x + SLOT_W / 2} ${y0 + 22} L ${p.x} ${p.y - R - 2}` }));
      }
      v.gBack.appendChild(g);
    });
    const dx = x0 + out.table.slots.length * (SLOT_W + 4) + 8;
    const dt = svgEl('text', { class: 'fh-table-note', x: dx, y: y0 + 15 });
    dt.textContent = `D = ⌊log_φ ${out.table.n}⌋ = ${out.table.D}${out.table.final ? ' · scanning for the minimum' : ''}`;
    v.gBack.appendChild(dt);
  }

  // Nodes.
  const shown = [...out.display, ...out.extras.map((e) => e.oid)];
  const mins = new Set(out.heaps.map((h) => h.snap.min).filter(Boolean));
  const seenN = new Set();
  for (const o of shown) {
    const p = pos.get(o), n = G.get(o);
    if (!p || !n) continue;
    seenN.add(o);
    let g = v.nodeEls.get(o);
    if (!g || g.classList.contains('fh-gone')) {
      if (g) g.remove();
      g = svgEl('g', { class: 'fh-node' });
      g.appendChild(svgEl('circle', { class: 'fh-circle', r: R }));
      g.appendChild(svgEl('text', { class: 'fh-key', y: 4.5, 'text-anchor': 'middle' }));
      const db = svgEl('g', { class: 'fh-deg' });
      db.appendChild(svgEl('circle', { cx: -R + 1, cy: R - 2, r: 6.5 }));
      db.appendChild(svgEl('text', { x: -R + 1, y: R + 1, 'text-anchor': 'middle' }));
      g.appendChild(db);
      g.appendChild(svgEl('circle', { class: 'fh-mark', cx: R - 3, cy: -R + 3, r: 4.5 }));
      v.gNodes.appendChild(g);
      v.nodeEls.set(o, g);
      appear(g, `translate(${p.x}px, ${p.y}px)`);
    }
    const m = out.marks.get(o);
    g.setAttribute('class', `fh-node${m ? ` fh-${m}` : ''}${n.mark ? ' fh-marked' : ''}${mins.has(o) ? ' fh-min' : ''}${out.printHi.has(o) ? ' fh-printhi' : ''}`);
    g.querySelector('.fh-key').textContent = keyLabel(n.key);
    g.querySelector('.fh-deg text').textContent = String(n.degree ?? '');
    g.style.opacity = '';
    g.style.transform = `translate(${p.x}px, ${p.y}px)`;
  }
  for (const [k, g] of v.nodeEls) if (!seenN.has(k) && !g.classList.contains('fh-gone')) fade(g, v.nodeEls, k, ms);

  // Edges, child-pointer dots, ring lines and wrap arcs.
  const seenE = new Set();
  const ringRow = (list, key, above) => {
    const ps = list.map((o) => pos.get(o)).filter(Boolean);
    for (let j = 0; j + 1 < ps.length; j++) {
      const a = ps[j], b = ps[j + 1];
      const k = `ring:${list[j]}>${list[j + 1]}`;
      seenE.add(k);
      setPath(edgeEl(v, k, 'fh-ring'), `M ${a.x + R + 1} ${a.y} L ${b.x - R - 1} ${b.y}`);
    }
    if (ps.length >= 2) {
      const a = ps[ps.length - 1], b = ps[0];
      const k = `wrap:${key}`;
      seenE.add(k);
      const dy = above ? -R - 12 : R + 12;
      const y1 = a.y + (above ? -R + 3 : R - 3), y2 = b.y + (above ? -R + 3 : R - 3);
      setPath(edgeEl(v, k, 'fh-ring fh-wrap'), `M ${a.x} ${y1} C ${a.x} ${a.y + dy}, ${b.x} ${b.y + dy}, ${b.x} ${y2}`);
    }
  };
  for (const b of L.boxes) ringRow(b.roots, b.oid, true);
  for (const [o, ks] of S.kids) {
    const p = pos.get(o);
    if (!p || !ks.length) continue;
    for (const c of ks) {
      const q = pos.get(c);
      if (!q) continue;
      const k = `${o}>${c}`;
      seenE.add(k);
      const m = out.edges.get(k);
      setPath(edgeEl(v, k, `fh-edge${m ? ` fh-edge-${m}` : ''}`), `M ${p.x} ${p.y + R} L ${q.x} ${q.y - R}`);
      if (G.get(o) && G.get(o).child === c) {
        const kd = `dot:${o}`;
        seenE.add(kd);
        const t = 0.28, x = p.x + (q.x - p.x) * t, y = p.y + R + (q.y - R - p.y - R) * t;
        setPath(edgeEl(v, kd, 'fh-childdot'), `M ${x - 3} ${y} a 3 3 0 1 0 6 0 a 3 3 0 1 0 -6 0`);
      }
    }
    if (ks.length >= 2) ringRow(ks, o, false);
  }
  for (const pe of out.pending) {
    const p = pos.get(pe.from), q = pos.get(pe.to);
    if (!p || !q) continue;
    const k = `pending:${pe.from}>${pe.to}`;
    seenE.add(k);
    setPath(edgeEl(v, k, 'fh-edge fh-edge-pending'), `M ${p.x} ${p.y + R} Q ${(p.x + q.x) / 2} ${Math.max(p.y, q.y) + LEVEL_H * 0.6}, ${q.x} ${q.y + R}`);
  }
  for (const [k, el] of v.edgeEls) if (!seenE.has(k)) { el.remove(); v.edgeEls.delete(k); }

  // Tags: min above its node; locals below, stacked.
  const seenT = new Set();
  const rows = new Map();
  const tagAt = (id, text, cls, x, y) => {
    seenT.add(id);
    let el = v.tagEls.get(id);
    if (!el) { el = svgEl('text', { 'text-anchor': 'middle' }); v.gTags.appendChild(el); v.tagEls.set(id, el); appear(el, `translate(${x}px, ${y}px)`); }
    el.setAttribute('class', cls);
    el.textContent = text;
    el.style.opacity = '1';
    el.style.transform = `translate(${x}px, ${y}px)`;
  };
  for (const h of out.heaps) {
    const p = h.snap.min && pos.get(h.snap.min);
    if (p) tagAt(`min:${h.oid}`, `${h.snap.minName} ▼`, 'bst-tag fh-tag-min', p.x, p.y - R - 8);
  }
  for (const tg of out.tags) {
    const p = pos.get(tg.target);
    if (!p) continue;
    const r = rows.get(tg.target) || 0;
    rows.set(tg.target, r + 1);
    tagAt(`t:${tg.name}`, r ? tg.name : `▲ ${tg.name}`, `bst-tag${r === 0 ? ' bst-tag-cur' : ''}`, p.x, p.y + R + 13 + r * 11);
  }
  for (const [k, el] of v.tagEls) if (!seenT.has(k)) { el.remove(); v.tagEls.delete(k); }
  return L;
}

function keepInView(v, out, L, ms) {
  const act = [...out.marks].find(([, m]) => m === 'active' || m === 'print');
  const p = act ? L.pos.get(act[0]) : null;
  if (!p) return;
  const sc = v.scroll, s = v.scaleNow || 1;
  const vw = sc.clientWidth, vh = sc.clientHeight;
  if (!vw || !vh) return;
  const sr = sc.getBoundingClientRect(), gr = v.svg.getBoundingClientRect();
  const ox = gr.left - sr.left + sc.scrollLeft, oy = gr.top - sr.top + sc.scrollTop;
  const x1 = (p.x - 60) * s + ox, x2 = (p.x + 60) * s + ox, y1 = (p.y - 60) * s + oy, y2 = (p.y + 50) * s + oy;
  let left = sc.scrollLeft, top = sc.scrollTop;
  if (x1 < left || x2 > left + vw) left = Math.max(0, (x1 + x2) / 2 - vw / 2);
  if (y1 < top || y2 > top + vh) top = Math.max(0, (y1 + y2) / 2 - vh / 2);
  if (left !== sc.scrollLeft || top !== sc.scrollTop) sc.scrollTo({ left, top, behavior: ms > 0 ? 'smooth' : 'auto' });
}

export function renderFibPanel() {
  if (!state.steps.length) { hideOutTabsAll(state.dsaMode); return; }
  const F = facts();
  const first = heapFound(F) ? F.tables[0].first : -1;
  els.outTabs.hidden = false;
  els.outTitle.hidden = true;
  els.tabFib.hidden = false;
  if (!state.userTab && !state.fibAnnounced && first >= 0 && state.idx >= first) {
    state.fibAnnounced = true;
    state.outTab = 'fib';
  }
  els.tabOut.classList.toggle('active', state.outTab === 'out');
  els.tabFib.classList.toggle('active', state.outTab === 'fib');
  els.output.hidden = state.outTab !== 'out';
  els.fibBody.hidden = state.outTab !== 'fib';
  if (state.outTab !== 'fib') return;

  const body = els.fibBody;
  if (first < 0 || state.idx < first) {
    if (body._fhView && body._fhView.ro) body._fhView.ro.disconnect();
    body._fhView = null;
    showMessage(body, first < 0 ? 'No Fibonacci heap found — needs a class with min_node, and nodes with key, degree, child, left and right.' : 'The heap has not been created yet.', 'Use Prev/Next to navigate.');
    return;
  }
  const v = ensureView(body);
  const sameRun = v.stepsRef === state.steps;
  if (!sameRun) {
    for (const g of [v.gBack, v.gEdges, v.gNodes, v.gTags, v.gOver]) g.innerHTML = '';
    v.nodeEls.clear(); v.edgeEls.clear(); v.tagEls.clear();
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
    <span class="tp-arr">Fibonacci heap</span>
    ${op ? `<span class="tp-ptr${op.live ? '' : ' bst-op-last'}">${op.live ? '' : '<span class="tp-cap-muted">last: </span>'}${escapeHtml(op.label)}</span>` : ''}
    ${out.badge ? `<span class="tp-badge ht-badge-err">${escapeHtml(out.badge.text)}</span>` : ''}
    ${out.chain ? `<span class="tp-badge avl-badge-rot rb-chain">${out.chain.map((e) => (e.current ? `<b>${escapeHtml(e.text)}</b>` : escapeHtml(e.short))).join(' → ')}</span>` : ''}
    ${c ? `<span class="bst-counters">${escapeHtml(c.sizeName)} <b>${c.size}</b>${c.extra.map(([k, n]) => `<span class="rt-dot">·</span>${escapeHtml(k)} <b>${escapeHtml(String(n))}</b>`).join('')}</span>` : ''}`;
  setCaption(v, out.caption);
  v.rules.hidden = !out.rules;
  if (out.rules) {
    const rh = out.rules.paused
      ? '<span class="rb-rule rb-rule-paused">rules paused while pointers are rewired</span>'
      : out.rules.items.map((x) => `<span class="rb-rule ${x.ok ? 'rb-rule-ok' : 'rb-rule-bad'}">${x.ok ? '✓' : '✗'} rule ${x.n}: ${escapeHtml(x.text)}</span>`).join('');
    if (v.rules._html !== rh) { v.rules.innerHTML = rh; v.rules._html = rh; }
  }

  if (out.struct) {
    const L = draw(v, out, ms);
    if (newStep) {
      for (const [o, cls] of out.flashes) { const g = v.nodeEls.get(o); if (g) flash(g, cls); }
      keepInView(v, out, L, ms);
    }
  }

  const rows = out.stack.map((f) => `<div class="rt-fr${f.ret !== null ? ' rt-fr-ret' : f.active ? ' rt-fr-active' : ''}" title="${escapeHtml(f.label)}">${escapeHtml(f.label)}${f.ret !== null ? `<span class="rt-fr-val">→ ${escapeHtml(f.ret)}</span>` : ''}</div>`);
  const sh = `<div class="rt-stack-title">call stack</div>${rows.length ? rows.join('') : '<div class="bst-stack-empty">(no heap method running)</div>'}`;
  if (v.stack._html !== sh) { v.stack.innerHTML = sh; v.stack._html = sh; }

  v.result.hidden = !out.collect;
  if (out.collect) {
    const k = (o) => (out.nodes.get(o) ? keyLabel(out.nodes.get(o).key) : '?');
    const col = out.collect;
    const chips = col.items.map((o, n) => `<span class="bst-chip${col.done ? (n < col.at ? ' fh-chip-done' : n === col.at ? ' bst-chip-new' : '') : n === col.items.length - 1 ? ' bst-chip-new' : ''}">${escapeHtml(k(o))}</span>`).join(' ');
    const rh = `<span class="bst-result-name">${escapeHtml(col.label)}${col.name ? ` ${escapeHtml(col.name)} =` : ':'}</span> [${chips}]`;
    if (v.result._html !== rh) { v.result.innerHTML = rh; v.result._html = rh; }
  }

  setLegend(v, [
    ['bst-sw-active', 'current node'],
    ['fh-sw-target', 'its partner (parent / other)'],
    ['fh-sw-mark', 'marked: lost a child since it became a child'],
    ['fh-sw-min', 'min_node'],
    ['fh-sw-ring', 'ring of siblings (left ⇄ right)'],
    ['fh-sw-touched', 'pointers changed in this move'],
    ['bst-sw-err', 'rule broken'],
  ]);
}
