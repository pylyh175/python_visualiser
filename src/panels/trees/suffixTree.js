/* ═══════════════ Ukkonen suffix tree pane (2026-12-01 design) ═══════════════
   Draws the view model of panels/suffixTreeFacts.js:
   - the text strip: indexes, i, j, the remainder, e, the edge in focus (Q4),
     and the pattern row while search runs (Q13);
   - the tree left to right (Q2): each edge labelled with its text over its
     start..end indexes, leaf ends written as e (Q3, Q18); internal nodes
     named by their path, leaves by their suffix number (Q11);
   - the active node, the extension point and the remainder, implicit-suffix
     ticks, suffix links, a detached edge, new nodes (Q7–Q9, Q12, Q21);
   - the side column: state card, extension grid with its colour key,
     counters, call stack (Q5, Q6, Q10); under the tree, always open, the
     invariants strip and the legend (Q14, explanation round Q1–Q4).
   Only a single forward step animates (Q20).
   Fit (2026-12-01 fit design, Q2–Q7, Q11–Q14): edge indexes sit inline after
   the text; one zoom per run, fitted to the final tree, with − / Fit / +.
   makeSuffixTreePane() also serves the naive suffix tree pane (2026-12-01
   naive design, Q2): the same drawing fed by naiveSuffixTreeFacts.js, whose
   edges store copies (no index line), with a work chart instead of the grid. */

import { state } from '../../state.js';
import { els } from '../../dom.js';
import { escapeHtml } from '../../utils.js';
import { setCaption, setLegend, showMessage, flash, animMs } from '../kits/pointerKit.js';
import { hideOutTabsAll } from '../kits/shared.js';
import { vizScale } from '../../viewportClass.js';
import { analyse, frameAt, treeFound, NEEDS } from './suffixTreeFacts.js';

const SVGNS = 'http://www.w3.org/2000/svg';
const R = 8;          // internal node radius
const LW = 22;        // leaf box width
const LH = 16;
const JOG = 12;       // the curve from a parent down to a child's row
const ROW = 24;       // one leaf per row: label above the edge, index inline
const TOP = 24;
const LEFT = 44;      // room for the "root" label and suffix-link arcs
const MAXC = 12;      // longer labels keep both ends: head … tail (Q18)
const HEAD = 5;
const IDXW = 0.75;    // the inline index's character width, relative to the label's
const NARROW = 560;   // below this pane width the side column drops under the tree


const svgEl = (tag, attrs = {}) => {
  const el = document.createElementNS(SVGNS, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  return el;
};
const setPath = (el, d) => { el.setAttribute('d', d); el.style.d = `path("${d}")`; };
const appear = (el, tr) => {
  el.style.transition = 'none';
  el.style.opacity = '0';
  el.style.transform = tr;
  void el.getBoundingClientRect();
  el.style.transition = '';
};
const place = (el, x, y, jump) => {
  if (jump) el.style.transition = 'none';
  el.style.transform = `translate(${x}px, ${y}px)`;
  if (jump) { void el.getBoundingClientRect(); el.style.transition = ''; }
};

function ensureView(body, P) {
  const old = body._stView;
  if (old && body.contains(old.svg)) return old;
  body.innerHTML = `
    <div class="tp-strip bst-strip"></div>
    <div class="st-text"></div>
    <div class="tp-caption st-caption" aria-live="polite"></div>
    <div class="bst-main">
      <div class="st-treebox">
      <div class="st-zoom" role="group" aria-label="Zoom the tree">
        <button type="button" data-z="out" aria-label="Zoom out" title="Zoom out">−</button>
        <button type="button" data-z="fit" aria-label="Fit the whole tree" title="Fit the whole tree">Fit</button>
        <button type="button" data-z="in" aria-label="Zoom in" title="Zoom in">+</button>
      </div>
      <div class="bst-scroll">
        <svg class="bst-svg st-svg" xmlns="${SVGNS}">
          <defs><marker id="stArrow" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0 L8 4 L0 8 z" class="st-arrow"/></marker>
          <marker id="stArrowHot" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0 L8 4 L0 8 z" class="st-arrow-hot"/></marker></defs>
          <g class="st-g-links"></g><g class="st-g-edges"></g><g class="st-g-hi"></g><g class="st-g-labels"></g>
          <g class="st-g-nodes"></g><g class="st-g-marks"></g><g class="st-g-tags"></g>
          <text class="st-measure" x="-999" y="-999">aaaaaaaaaa</text>
        </svg>
      </div>
      </div>
      <div class="st-side">
        <div class="st-card"></div>
        <div class="st-grid"></div>
        <div class="st-card st-counters"></div>
        <div class="rt-stack bst-stack"></div>
      </div>
    </div>
    <div class="rb-rules"></div>
    <div class="tp-legend"></div>`;
  const q = (s) => body.querySelector(s);
  const v = {
    body, strip: q('.bst-strip'), text: q('.st-text'), caption: q('.tp-caption'), main: q('.bst-main'), scroll: q('.bst-scroll'),
    svg: q('.st-svg'), gLinks: q('.st-g-links'), gEdges: q('.st-g-edges'), gHi: q('.st-g-hi'), gLabels: q('.st-g-labels'),
    gNodes: q('.st-g-nodes'), gMarks: q('.st-g-marks'), gTags: q('.st-g-tags'), measure: q('.st-measure'),
    stack: q('.bst-stack'), card: q('.st-card'), grid: q('.st-grid'), counters: q('.st-counters'), rules: q('.rb-rules'),
    zoomBox: q('.st-zoom'),
    legend: q('.tp-legend'), zoom: null, fit: null, fitKey: '', maxRef: null, maxL: null,
    nodeEls: new Map(), edgeEls: new Map(), labelEls: new Map(), linkEls: new Map(), tickEls: new Map(), tagEls: new Map(),
    point: null, ghost: null, lastStep: -1, stepsRef: null, legendHtml: null, cw: 0, P,
  };
  if (typeof ResizeObserver !== 'undefined') {
    v.ro = new ResizeObserver(() => {
      const w = v.body.clientWidth, h = v.body.clientHeight;
      if (!w || (w === v.lastW && h === v.lastH)) return;
      v.lastW = w; v.lastH = h;
      v.main.classList.toggle('bst-narrow', w < NARROW);
      if (v.lastModel) draw(v, v.lastModel, 0, true);
    });
    v.ro.observe(body);
  }
  // − / Fit / +: ×1.25 a click within 0.5–2; kept until Fit or a new run (Q6, Q13).
  v.zoomBox.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b || !v.lastModel) return;
    const z = b.dataset.z;
    v.zoom = z === 'fit' ? null : Math.min(2, Math.max(0.5, (v.scaleNow || 1) * (z === 'in' ? 1.25 : 0.8)));
    keepInView(v, draw(v, v.lastModel, 0, true), v.lastModel, 0);
  });
  body._stView = v;
  return v;
}

// Monospace character width of the edge labels (measured once).
function charW(v) {
  if (!v.cw) {
    const w = v.measure.getComputedTextLength ? v.measure.getComputedTextLength() : 0;
    v.cw = w > 20 ? w / 10 : 7.2;
  }
  return v.cw;
}

// Shown label (middle cut when long) and the x of character boundary t.
function shown(label) {
  if (label.length <= MAXC) return label;
  return `${label.slice(0, HEAD)}…${label.slice(label.length - (MAXC - HEAD - 1))}`;
}
function slotOf(label, t) {
  const n = label.length;
  if (n <= MAXC) return t;
  const tail = MAXC - HEAD - 1;
  if (t <= HEAD) return t;
  if (t >= n - tail) return HEAD + 1 + (t - (n - tail));
  return HEAD + 0.5;
}

// Ukkonen edges are index pairs; naive edges store copies, so they have none.
const idxOf = (r) => (r && typeof r.start === 'number' ? `${r.start}..${r.end === 'e' ? 'e' : r.end}` : '');

// ── layout: root on the left, one leaf per row, parents centred on their children ──
function layout(v, out) {
  const { S, T } = out;
  const root = T.tree.root;
  const cw = charW(v);
  const pos = new Map();
  let row = 0, maxX = 0;
  const visit = (o, x, d) => {
    const r = T.recs.get(o);
    const leaf = r && r.leaf >= 0;
    const ks = d < 300 ? S.kids.get(o) || [] : [];
    const half = leaf ? LW / 2 : R;
    const p = { x, y: 0, half, leaf };
    pos.set(o, p);
    maxX = Math.max(maxX, x + half);
    if (!ks.length) { p.y = TOP + row * ROW; row++; return; }
    for (const k of ks) {
      const lab = shown(S.label.get(k) || '');
      const kr = T.recs.get(k);
      const kh = kr && kr.leaf >= 0 ? LW / 2 : R;
      visit(k, x + half + JOG + 4 + Math.max(2, lab.length) * cw + 5 + idxOf(kr).length * cw * IDXW + 8 + kh, d + 1);
    }
    p.y = (pos.get(ks[0]).y + pos.get(ks[ks.length - 1]).y) / 2;
  };
  visit(root, LEFT, 0);
  return { pos, width: maxX + 70, height: TOP + Math.max(1, row) * ROW + 10, cw };
}

function fitScale(v, w, hgt) {
  const vp = state.viewport || { device: 'laptop' };
  const base = vizScale(vp.device);
  const aw = v.scroll.clientWidth - 4, ah = v.scroll.clientHeight - 4;
  if (aw <= 0) return base;
  // Never below 0.5: labels stay readable, the pane scrolls and follows the active node.
  return Math.max(0.5, Math.min(base, aw / w, ah > 40 ? ah / hgt : base));
}

// The run's final tree is its largest: fitting it once keeps the zoom still
// while the tree grows (Q11). Refit only when the pane changes size, not when
// a caption wraps (Q12).
function runScale(v, L) {
  if (v.maxRef !== state.steps) {
    v.maxRef = state.steps;
    const last = v.P.cfg.frameAt(v.P.facts(), state.steps.length - 1);
    v.maxL = last && last.ready && last.S ? layout(v, last) : null;
    v.fitKey = '';
  }
  const M = v.maxL || L;
  const key = `${v.body.clientWidth}x${v.body.clientHeight}${v.main.className}`;
  if (v.fitKey !== key || v.fit === null) { v.fitKey = key; v.fit = fitScale(v, M.width, M.height); }
  return { scale: v.zoom ?? v.fit, w: Math.max(M.width, L.width), h: Math.max(M.height, L.height) };
}

// Where a point sits: on a node, or `offset` characters down the edge into `child`.
function pointXY(out, L, at) {
  if (!at) return null;
  if (at.node) { const p = L.pos.get(at.node); return p ? { x: p.x + p.half + 4, y: p.y, onNode: true } : null; }
  const c = L.pos.get(at.child), p = L.pos.get(out.S.parent.get(at.child));
  if (!c || !p) return null;
  const label = out.S.label.get(at.child) || '';
  return { x: p.x + p.half + JOG + 4 + slotOf(label, at.offset) * L.cw, y: c.y, onNode: false };
}

function draw(v, out, ms, jump) {
  const L = layout(v, out);
  const { pos, cw } = L;
  const { S, T } = out;
  const tree = T.tree;
  // The svg keeps the final tree's size, so the root never shifts as the tree grows.
  const { scale, w, h } = runScale(v, L);
  v.svg.setAttribute('viewBox', `0 0 ${w} ${h}`);
  v.svg.setAttribute('width', Math.ceil(w * scale));
  v.svg.setAttribute('height', Math.ceil(h * scale));
  v.scaleNow = scale;
  for (const b of v.zoomBox.children) b.setAttribute('aria-pressed', String(b.dataset.z === 'fit' && v.zoom === null));

  // Nodes.
  const seenN = new Set();
  for (const o of S.order) {
    const p = pos.get(o);
    if (!p) continue;
    seenN.add(o);
    const r = T.recs.get(o);
    let g = v.nodeEls.get(o);
    if (!g) {
      g = svgEl('g', { class: 'st-node' });
      if (p.leaf) g.appendChild(svgEl('rect', { class: 'st-shape', x: -LW / 2, y: -LH / 2, width: LW, height: LH, rx: 4 }));
      else g.appendChild(svgEl('circle', { class: 'st-shape', r: R }));
      g.appendChild(svgEl('text', { class: 'st-nlab', 'text-anchor': 'middle' }));
      v.gNodes.appendChild(g);
      v.nodeEls.set(o, g);
      appear(g, `translate(${p.x}px, ${p.y}px)`);
    }
    const m = out.marks.get(o);
    const isRoot = o === tree.root;
    g.setAttribute('class', `st-node${p.leaf ? ' st-leaf' : ' st-int'}${isRoot ? ' st-root' : ''}${m ? ` st-${m}` : ''}`);
    const t = g.querySelector('.st-nlab');
    if (p.leaf) { t.textContent = String(r.leaf); t.setAttribute('y', 4); t.setAttribute('x', 0); t.setAttribute('text-anchor', 'middle'); }
    else if (isRoot) { t.textContent = 'root'; t.setAttribute('y', 4); t.setAttribute('x', -R - 5); t.setAttribute('text-anchor', 'end'); }
    else { t.textContent = `"${S.path.get(o)}"`; t.setAttribute('y', -R - 5); t.setAttribute('x', 0); t.setAttribute('text-anchor', 'middle'); }
    g.style.opacity = '';
    place(g, p.x, p.y, jump);
  }
  for (const [k, g] of v.nodeEls) if (!seenN.has(k)) { g.remove(); v.nodeEls.delete(k); }

  // Edges and their labels: text over start..end (leaf ends read e).
  const seenE = new Set();
  for (const o of S.order) {
    const par = S.parent.get(o);
    const p = pos.get(par), c = pos.get(o);
    if (!p || !c) continue;
    seenE.add(o);
    let el = v.edgeEls.get(o);
    if (!el) { el = svgEl('path'); v.gEdges.appendChild(el); v.edgeEls.set(o, el); }
    const x0 = p.x + p.half, xm = x0 + JOG;
    const d = `M ${x0} ${p.y} C ${xm} ${p.y}, ${x0} ${c.y}, ${xm} ${c.y} L ${c.x - c.half} ${c.y}`;
    const ec = out.edgeCls.get(o);
    const m = out.marks.get(o);
    el.setAttribute('class', `st-edge${ec ? ` st-edge-${ec}` : ''}${m === 'detached' ? ' st-edge-detached' : m === 'dim' ? ' st-edge-dim' : m === 'path' || m === 'sub' || m === 'done' ? ' st-edge-path' : ''}`);
    if (jump) el.style.transition = 'none';
    setPath(el, d);
    if (jump) { void el.getBoundingClientRect(); el.style.transition = ''; }

    let lg = v.labelEls.get(o);
    if (!lg) {
      lg = svgEl('g', { class: 'st-elab' });
      const full = svgEl('title');
      lg.appendChild(full);
      lg.appendChild(svgEl('text', { class: 'st-etext', x: 0, y: -5 }));
      lg.appendChild(svgEl('text', { class: 'st-eidx', x: 0, y: -5 }));
      v.gLabels.appendChild(lg);
      v.labelEls.set(o, lg);
      appear(lg, `translate(${xm + 4}px, ${c.y}px)`);
    }
    const r = T.recs.get(o);
    const label = S.label.get(o) || '';
    lg.querySelector('.st-etext').textContent = shown(label);
    const ix = lg.querySelector('.st-eidx');
    ix.textContent = idxOf(r);
    ix.setAttribute('x', Math.max(2, shown(label).length) * cw + 5);
    lg.querySelector('title').textContent = r && typeof r.start === 'number'
      ? `${label}  = text[${r.start}..${r.end === 'e' ? `e = ${tree.e}` : r.end}]`
      : `${label}  — a copy: ${label.length} character${label.length === 1 ? '' : 's'} stored`;
    lg.setAttribute('class', `st-elab${m === 'detached' ? ' st-elab-detached' : m === 'dim' ? ' st-elab-dim' : ''}${r && r.end === 'e' ? ' st-elab-leaf' : ''}`);
    lg.style.opacity = '';
    place(lg, xm + 4, c.y, jump);
  }
  for (const [k, el] of v.edgeEls) if (!seenE.has(k)) { el.remove(); v.edgeEls.delete(k); }
  for (const [k, el] of v.labelEls) if (!seenE.has(k)) { el.remove(); v.labelEls.delete(k); }

  // Character highlights on edge labels: remainder, comparison, match, mismatch, growth.
  v.gHi.innerHTML = '';
  for (const h of out.hi) {
    const c = pos.get(h.child), p = pos.get(S.parent.get(h.child));
    if (!c || !p) continue;
    const label = S.label.get(h.child) || '';
    if (h.from >= h.to || h.from >= label.length) continue;
    const x0 = p.x + p.half + JOG + 4;
    const a = slotOf(label, h.from), b = Math.max(a + 0.5, slotOf(label, Math.min(h.to, label.length)));
    v.gHi.appendChild(svgEl('rect', { class: `st-hi st-hi-${h.cls}`, x: x0 + a * cw - 1, y: c.y - 17, width: (b - a) * cw + 2, height: 15, rx: 3 }));
  }

  // Suffix links (Q7): dashed arcs on the left; the one set or followed now is hot.
  const seenL = new Set();
  for (const ln of out.links) {
    const a = pos.get(ln.from), b = pos.get(ln.to);
    if (!a || !b) continue;
    const k = `${ln.from}>${ln.to}${ln.cls === 'next' ? ':next' : ''}`;
    seenL.add(k);
    let el = v.linkEls.get(k);
    if (!el) { el = svgEl('path'); v.gLinks.appendChild(el); v.linkEls.set(k, el); }
    const dx = 22 + Math.abs(a.y - b.y) * 0.22 + Math.abs(a.x - b.x) * 0.05;
    const ax = a.x - a.half, bx = b.x - b.half - 2;
    setPath(el, `M ${ax} ${a.y} C ${ax - dx} ${a.y}, ${bx - dx} ${b.y}, ${bx} ${b.y}`);
    el.setAttribute('class', `st-link${ln.cls ? ` st-link-${ln.cls}` : ''}`);
    el.setAttribute('marker-end', ln.cls ? 'url(#stArrowHot)' : 'url(#stArrow)');
  }
  for (const [k, el] of v.linkEls) if (!seenL.has(k)) { el.remove(); v.linkEls.delete(k); }

  // Extension point (Q9) and implicit-suffix ticks (Q12).
  const pt = pointXY(out, L, out.point);
  if (pt) {
    if (!v.point) { v.point = svgEl('circle', { class: 'st-point', r: 4.5 }); v.gMarks.appendChild(v.point); appear(v.point, `translate(${pt.x}px, ${pt.y}px)`); }
    v.point.style.opacity = '1';
    place(v.point, pt.x, pt.y, jump);
  } else if (v.point) v.point.style.opacity = '0';
  const seenT = new Set();
  const stackAt = new Map();
  for (const t of out.ticks) {
    const xy = pointXY(out, L, t.at);
    if (!xy) continue;
    const key = `${Math.round(xy.x)},${Math.round(xy.y)}`;
    const n = stackAt.get(key) || 0;
    stackAt.set(key, n + 1);
    seenT.add(t.j);
    let g = v.tickEls.get(t.j);
    if (!g) {
      g = svgEl('g', { class: 'st-tick' });
      g.appendChild(svgEl('circle', { r: 3.2 }));
      // Beside the circle, on the edge line: rows are too tight for a label below (fit Q5).
      g.appendChild(svgEl('text', { x: 5, y: 3 }));
      v.gMarks.appendChild(g);
      v.tickEls.set(t.j, g);
      appear(g, `translate(${xy.x}px, ${xy.y}px)`);
    }
    const tt = g.querySelector('text');
    tt.textContent = `j${t.j}`;
    // On a node the label goes up, into the gap between its two child rows.
    tt.setAttribute('y', xy.onNode ? -4 : 3);
    g.style.opacity = '1';
    place(g, xy.x + (xy.onNode ? 10 : 0), xy.y + n * 12 + (xy.onNode ? 0 : 3), jump);
  }
  for (const [k, g] of v.tickEls) if (!seenT.has(k)) { g.remove(); v.tickEls.delete(k); }

  // Search: a missing edge drawn as a ghost (Q13).
  if (v.ghost) { v.ghost.remove(); v.ghost = null; }
  if (out.ghost && pos.get(out.ghost.from)) {
    const p = pos.get(out.ghost.from);
    const g = svgEl('g', { class: 'st-ghost' });
    // Straight out at the node's own height: the gap between its child rows.
    const x0 = p.x + p.half;
    const label = `'${out.ghost.ch}'? no such edge`;
    g.appendChild(svgEl('path', { d: `M ${x0} ${p.y} L ${x0 + 34} ${p.y}` }));
    g.appendChild(svgEl('rect', { class: 'st-ghost-bg', x: x0 + 36, y: p.y - 8, width: label.length * 6.2 + 6, height: 15, rx: 3 }));
    const t = svgEl('text', { x: x0 + 39, y: p.y + 3.5 });
    t.textContent = label;
    g.appendChild(t);
    v.gMarks.appendChild(g);
    v.ghost = g;
  }

  // Tags: active, pending, detached, the running method's names. Internal
  // nodes: lower left, the end of their own edge label. Leaves: to the right
  // of the box, side by side — the row below is too close at 24 px.
  const seenG = new Set();
  const rows = new Map();
  for (const tg of out.tags) {
    const p = pos.get(tg.target);
    if (!p) continue;
    const n = rows.get(tg.target) || 0;
    const id = `${tg.text}`;
    seenG.add(id);
    let el = v.tagEls.get(id);
    const text = p.leaf ? `${n ? '' : '◂ '}${tg.text}` : n ? tg.text : `▲ ${tg.text}`;
    const x = p.leaf ? p.x + p.half + 4 + n : p.x - p.half - 3, y = p.leaf ? p.y + 3.5 : p.y + 14 + n * 10;
    rows.set(tg.target, p.leaf ? n + (text.length + 1) * 5.6 : n + 1);
    if (!el) { el = svgEl('text'); v.gTags.appendChild(el); v.tagEls.set(id, el); appear(el, `translate(${x}px, ${y}px)`); }
    el.setAttribute('text-anchor', p.leaf ? 'start' : 'end');
    el.setAttribute('class', `bst-tag st-tag${tg.cls ? ` st-tag-${tg.cls}` : ''}`);
    el.textContent = text;
    el.style.opacity = '1';
    place(el, x, y, jump);
  }
  for (const [k, el] of v.tagEls) if (!seenG.has(k)) { el.remove(); v.tagEls.delete(k); }
  return L;
}

function keepInView(v, L, out, ms) {
  const o = out.marks && [...out.marks].find(([, m]) => m === 'active' || m === 'new');
  const p = o ? L.pos.get(o[0]) : null;
  if (!p) return;
  const sc = v.scroll, s = v.scaleNow || 1;
  const vw = sc.clientWidth, vh = sc.clientHeight;
  if (!vw || !vh) return;
  const sr = sc.getBoundingClientRect(), gr = v.svg.getBoundingClientRect();
  const ox = gr.left - sr.left + sc.scrollLeft, oy = gr.top - sr.top + sc.scrollTop;
  const x1 = (p.x - 60) * s + ox, x2 = (p.x + 160) * s + ox, y1 = (p.y - 40) * s + oy, y2 = (p.y + 50) * s + oy;
  let left = sc.scrollLeft, top = sc.scrollTop;
  if (x1 < left || x2 > left + vw) left = Math.max(0, (x1 + x2) / 2 - vw / 2);
  if (y1 < top || y2 > top + vh) top = Math.max(0, (y1 + y2) / 2 - vh / 2);
  if (left !== sc.scrollLeft || top !== sc.scrollTop) sc.scrollTo({ left, top, behavior: ms > 0 ? 'smooth' : 'auto' });
}

// ── HTML rows ──
function textHtml(out, search) {
  const s = out.strip;
  const text = out.text;
  const n = text.length;
  const rem = s.rem ? [s.rem[0], Math.min(n, s.rem[1])] : null;
  const cells = [...text].map((ch, k) => {
    const cls = ['st-ch'];
    if (k === s.i) cls.push('st-ch-i');
    const suf = s.suf || (s.j !== null && s.i !== null ? [s.j, s.i] : null);
    if (suf && k >= suf[0] && k <= suf[1]) cls.push('st-ch-suf');
    if (rem && k >= rem[0] && k < rem[1]) cls.push('st-ch-rem');
    if (s.edge && k >= s.edge[0] && k <= s.edge[1]) cls.push('st-ch-edge');
    const top = [s.top && s.top[k] ? s.top[k] : '', k === s.j ? 'j' : '', k === s.i ? 'i' : ''].filter(Boolean).join(' ');
    return `<span class="${cls.join(' ')}"><small class="st-mk">${top || '&nbsp;'}</small><b>${escapeHtml(ch)}</b><small class="st-idx">${k}</small><small class="st-e">${k === s.e ? '▲e' : '&nbsp;'}</small></span>`;
  }).join('');
  let pat = '';
  if (out.pattern || out.collect || search) {
    const p = out.pattern;
    const letters = p ? [...p.text].map((ch, k) => {
      const st = p.failAt !== null && k === p.failAt ? 'bad' : k < p.matched ? 'done' : k === p.matched && p.live ? 'cur' : '';
      return `<span class="tr-ch${st ? ` tr-ch-${st}` : ''}">${escapeHtml(ch)}</span>`;
    }).join('') : '<span class="tp-cap-muted">—</span>';
    // The leaves search collects sit on the pattern's own row: input and answer together.
    const c = out.collect;
    const res = c ? `<span class="bst-result"><span class="bst-result-name">${escapeHtml(c.name)} =</span> [${c.items.map((x) => `<span class="bst-chip">${escapeHtml(x)}</span>`).join(', ')}]${c.sorted ? ' <span class="tp-cap-muted">sorted</span>' : ''}</span>` : '';
    pat = `<div class="tr-row"><span class="tr-row-label">pattern</span><span class="tr-letters">${letters}</span>${res}</div>`;
  }
  return `<div class="st-chars"><span class="st-row-label">text</span>${cells}</div>${pat}`;
}

function cardHtml(out) {
  const rows = out.card.map((r) => `<div class="st-kv${r.changed ? ' st-kv-changed' : ''}"><span>${escapeHtml(r.k)}</span><b>${escapeHtml(String(r.v))}</b></div>`).join('');
  return `<div class="st-card-title">${out.done ? 'state — build done' : 'state'}</div>${rows}`;
}

function gridHtml(out) {
  const g = out.grid;
  const n = g.n;
  // Long texts: number every 5th column so narrow cells stay legible (Q7).
  const head = `<span class="st-gh"></span>${Array.from({ length: n }, (_, j) => `<span class="st-gh">${n <= 20 || j % 5 === 0 ? j : ''}</span>`).join('')}`;
  const NAMES = { r1: 'rule 1 (via e)', r2: 'rule 2', r3: 'rule 3 — showstopper', skip: 'skipped by the showstopper' };
  let body = '';
  for (let i = 0; i < n; i++) {
    body += `<span class="st-gh st-gr">${i} ${escapeHtml(g.text[i])}</span>`;
    for (let j = 0; j < n; j++) {
      if (j > i) { body += '<span class="st-gc st-gc-none"></span>'; continue; }
      const t = g.cells.get(`${i},${j}`);
      const cur = g.cur && g.cur[0] === i && g.cur[1] === j;
      body += `<span class="st-gc${t ? ` st-gc-${t}` : ''}${cur ? ' st-gc-cur' : ''}" title="phase ${i}, extension ${j}${t ? `: ${NAMES[t]}` : ''}"></span>`;
    }
  }
  const key = [['r1', 'rule 1 (via e)'], ['r2', 'rule 2'], ['r3', 'rule 3 / showstopper'], ['skip', 'skipped'], ['cur', 'now']]
    .map(([t, label]) => `<span class="st-gk"><span class="st-gc st-gc-${t}"></span>${label}</span>`).join('');
  return `<div class="st-card-title">extensions — phase i ↓, suffix j →</div><div class="st-gkey">${key}</div><div class="st-gridbox" style="grid-template-columns: 34px repeat(${n}, minmax(8px, 1fr))">${head}${body}</div>`;
}

// Naive (Q8, Q18): one bar per suffix — grey its length, the most it could
// compare; blue the characters it did compare.
function workHtml(out) {
  const w = out.work;
  const max = Math.max(1, ...w.items.map((x) => x.len));
  const rows = w.items.map((x) => `<div class="nst-wr${x.cur ? ' nst-wr-cur' : ''}${x.started ? '' : ' nst-wr-todo'}" title="suffix ${x.k}: ${x.compared} of ${x.len} characters compared"><span class="nst-wl">${x.k}</span><span class="nst-wbar"><span class="nst-wmax" style="width:${(100 * x.len) / max}%"></span><span class="nst-wcmp" style="width:${(100 * x.compared) / max}%"></span></span><span class="nst-wn">${x.started ? x.compared : ''}</span></div>`).join('');
  return `<div class="st-card-title">work — characters compared per suffix</div><div class="st-gkey"><span class="st-gk"><span class="nst-sw-max"></span>suffix length</span><span class="st-gk"><span class="nst-sw-cmp"></span>compared</span></div><div class="nst-work">${rows}</div><div class="nst-wtot"><b>${w.total}</b> compared · bound ${w.bound} = ${w.n}·${w.n + 1}/2</div>`;
}

// One suffix-tree pane per facts module: cfg = { analyse, frameAt, treeFound,
// noTree, tabKey, bodyKey, tabId, announcedKey, title, legend }.
export function makeSuffixTreePane(cfg) {
  let cache = { steps: null, facts: null, search: false };
  const facts = () => {
    if (cache.steps !== state.steps) {
      const F = cfg.analyse(state.steps);
      // A run that searches keeps the pattern row all along, so the tree never shifts (fit Q12).
      cache = { steps: state.steps, facts: F, search: !!F.calls && [...F.calls.values()].some((c) => c.kind === 'search') };
    }
    return cache.facts;
  };
  const P = { cfg, facts, search: () => cache.search };
  return {
    found: () => state.steps.length > 0 && cfg.treeFound(facts()),
    render: () => renderPane(P),
  };
}

function renderPane(P) {
  const { cfg } = P;
  if (!state.steps.length) { hideOutTabsAll(state.dsaMode); return; }
  const F = P.facts();
  const tab = els[cfg.tabKey];
  const body = els[cfg.bodyKey];
  const first = cfg.treeFound(F) ? F.tables[0].first : -1;
  els.outTabs.hidden = false;
  els.outTitle.hidden = true;
  tab.hidden = false;
  if (!state.userTab && !state[cfg.announcedKey] && first >= 0 && state.idx >= first) {
    state[cfg.announcedKey] = true;
    state.outTab = cfg.tabId;
  }
  els.tabOut.classList.toggle('active', state.outTab === 'out');
  tab.classList.toggle('active', state.outTab === cfg.tabId);
  els.output.hidden = state.outTab !== 'out';
  body.hidden = state.outTab !== cfg.tabId;
  if (state.outTab !== cfg.tabId) return;

  const out = first >= 0 ? cfg.frameAt(F, state.idx) : null;
  if (!out || !out.ready) {
    if (body._stView && body._stView.ro) body._stView.ro.disconnect();
    body._stView = null;
    showMessage(body, first < 0 ? cfg.noTree : out.message, 'Use Prev/Next to navigate.');
    return;
  }
  const v = ensureView(body, P);
  const sameRun = v.stepsRef === state.steps;
  if (!sameRun) {
    for (const g of [v.gLinks, v.gEdges, v.gHi, v.gLabels, v.gNodes, v.gMarks, v.gTags]) g.innerHTML = '';
    for (const m of [v.nodeEls, v.edgeEls, v.labelEls, v.linkEls, v.tickEls, v.tagEls]) m.clear();
    v.point = null; v.ghost = null;
    v.zoom = null;
  }
  // Only a single step forward animates; jumps and steps back redraw (Q20).
  const forward = sameRun && state.idx === v.lastStep + 1;
  const newStep = !sameRun || state.idx !== v.lastStep;
  v.stepsRef = state.steps;
  v.lastStep = state.idx;
  const ms = forward ? animMs() : 0;
  body.style.setProperty('--tp-anim', `${ms}ms`);
  v.lastModel = out;

  const op = out.op;
  v.strip.innerHTML = `
    <span class="tp-arr">${escapeHtml(cfg.title)}</span>
    ${op ? `<span class="tp-ptr${op.live ? '' : ' bst-op-last'}">${op.live ? '' : '<span class="tp-cap-muted">last: </span>'}${escapeHtml(op.label)}</span>` : ''}`;
  const th = textHtml(out, P.search());
  if (v.text._html !== th) { v.text.innerHTML = th; v.text._html = th; }
  setCaption(v, out.caption);

  v.main.classList.toggle('bst-narrow', body.clientWidth < NARROW);
  const L = draw(v, out, ms, !forward);
  if (newStep) {
    if (forward) for (const [o, cls] of out.flashes) { const g = v.nodeEls.get(o); if (g) flash(g, cls); }
    keepInView(v, L, out, ms);
  }

  const ch = cardHtml(out);
  if (v.card._html !== ch) { v.card.innerHTML = ch; v.card._html = ch; }
  v.card.classList.toggle('st-card-done', out.done);
  const gh = out.work ? workHtml(out) : gridHtml(out);
  if (v.grid._html !== gh) { v.grid.innerHTML = gh; v.grid._html = gh; }
  const cth = `<div class="st-card-title">counters</div>${out.counters.map(([k, n]) => `<div class="st-kv"><span>${escapeHtml(k)}</span><b>${escapeHtml(String(n))}</b></div>`).join('')}`;
  if (v.counters._html !== cth) { v.counters.innerHTML = cth; v.counters._html = cth; }
  const rh = out.rules.items.map((x) => `<span class="rb-rule ${x.ok ? 'rb-rule-ok' : 'rb-rule-bad'}">${x.ok ? '✓' : '✗'} invariant ${x.n}: ${escapeHtml(x.text)}</span>`).join('');
  if (v.rules._html !== rh) { v.rules.innerHTML = rh; v.rules._html = rh; }

  const rows = out.stack.map((f) => `<div class="rt-fr${f.ret !== null ? ' rt-fr-ret' : f.active ? ' rt-fr-active' : ''}" title="${escapeHtml(f.label)}">${escapeHtml(f.label)}${f.ret !== null ? `<span class="rt-fr-val">→ ${escapeHtml(f.ret)}</span>` : ''}</div>`);
  const sh = `<div class="rt-stack-title">call stack</div>${rows.length ? rows.join('') : '<div class="bst-stack-empty">(no tree method running)</div>'}`;
  if (v.stack._html !== sh) { v.stack.innerHTML = sh; v.stack._html = sh; }

  setLegend(v, cfg.legend);
}

const ukkonen = makeSuffixTreePane({
  analyse, frameAt, treeFound, noTree: NEEDS,
  tabKey: 'tabSuffixTree', bodyKey: 'suffixTreeBody', tabId: 'suffix-tree', announcedKey: 'suffixTreeAnnounced',
  title: 'Suffix tree (Ukkonen)',
  legend: [
    ['bst-sw-active', 'active node'],
    ['st-sw-point', 'extension point'],
    ['st-sw-rem', 'remainder'],
    ['st-sw-tick', 'implicit suffix j'],
    ['st-sw-link', 'suffix link'],
    ['st-sw-new', 'new node'],
    ['st-sw-detached', 'detached for a moment'],
    ['bst-sw-err', 'invariant broken'],
  ],
});
export const suffixTreeVizFound = ukkonen.found;
export const renderSuffixTreePanel = ukkonen.render;
