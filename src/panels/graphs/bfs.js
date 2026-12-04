/* ═══════════════ BFS pane (2026-12-04 BFS design) ═══════════════
   Draws the view model of panels/graphs/bfsFacts.js:
   - the graph as an SVG, vertices in columns by distance from the first BFS
     start (never moving between runs), "not reached" vertices apart; arrows
     always, opposite pairs and back edges curved, self-loops as loops (Q2, Q7);
   - vertex states (plain / in queue / served / current), the start ring and
     d= badges; discovery edges green, the edge being checked thick, a skipped
     edge dashed (Q4, Q9);
   - the queue strip with distances and front, the visit order, the vertex
     table (edges / visited / distance / previous, changes highlighted), the
     rules strip, counters, the missing-start banner (Q3, Q6, Q8, Q12–Q14);
   - − / Fit / + zoom and a table-only view for big graphs (Q15); clicking a
     vertex jumps to where it was discovered, again to where it was served,
     an edge to where it was checked (Q16). */

import { state } from '../../state.js';
import { els } from '../../dom.js';
import { escapeHtml } from '../../utils.js';
import { setCaption, setLegend, showMessage, animMs } from '../kits/pointerKit.js';
import { hideOutTabsAll } from '../kits/shared.js';
import { vizScale } from '../../viewportClass.js';
import { analyse, frameAt, graphFound, NEEDS } from './bfsFacts.js';

const SVGNS = 'http://www.w3.org/2000/svg';
const R = 17;          // vertex radius
const COL_W = 112;
const ROW_H = 76;
const PAD = 34;
const TOP = 72;        // room for the column labels and a self-loop on the first row
const REST_GAP = 36;   // extra space before the "not reached" column
const NARROW = 760;

const svgEl = (tag, attrs = {}) => {
  const el = document.createElementNS(SVGNS, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  return el;
};
const esc = (x) => escapeHtml(String(x));
const pyVal = (x) => (x === null || x === undefined ? 'None' : x === true ? 'True' : x === false ? 'False' : String(x));

function ensureView(body) {
  const old = body._bfsView;
  if (old && body.contains(old.svg)) return old;
  body.innerHTML = `
    <div class="tp-strip bst-strip"></div>
    <div class="tp-caption" aria-live="polite"></div>
    <div class="rb-rules" hidden></div>
    <div class="bfs-banner" role="alert" hidden></div>
    <div class="bfs-queue"></div>
    <div class="bst-main">
      <div class="st-treebox bfs-graphbox">
        <div class="st-zoom" role="group" aria-label="Zoom the graph">
          <button type="button" data-z="out" aria-label="Zoom out" title="Zoom out">−</button>
          <button type="button" data-z="fit" aria-label="Fit the whole graph" title="Fit the whole graph">Fit</button>
          <button type="button" data-z="in" aria-label="Zoom in" title="Zoom in">+</button>
        </div>
        <div class="bst-scroll">
          <svg class="bst-svg bfs-svg" xmlns="${SVGNS}">
            <defs>
              <marker id="bfsArrow" viewBox="0 0 10 10" refX="9" refY="5" markerUnits="userSpaceOnUse" markerWidth="9" markerHeight="9" orient="auto-start-reverse"><path d="M0 0 L10 5 L0 10 z" class="bfs-head"/></marker>
              <marker id="bfsArrowTree" viewBox="0 0 10 10" refX="9" refY="5" markerUnits="userSpaceOnUse" markerWidth="9" markerHeight="9" orient="auto-start-reverse"><path d="M0 0 L10 5 L0 10 z" class="bfs-head-tree"/></marker>
              <marker id="bfsArrowPath" viewBox="0 0 10 10" refX="9" refY="5" markerUnits="userSpaceOnUse" markerWidth="10" markerHeight="10" orient="auto-start-reverse"><path d="M0 0 L10 5 L0 10 z" class="bfs-head-path"/></marker>
              <marker id="bfsArrowHot" viewBox="0 0 10 10" refX="9" refY="5" markerUnits="userSpaceOnUse" markerWidth="10" markerHeight="10" orient="auto-start-reverse"><path d="M0 0 L10 5 L0 10 z" class="bfs-head-hot"/></marker>
            </defs>
            <g class="bfs-g-cols"></g><g class="bfs-g-edges"></g><g class="bfs-g-labels"></g><g class="bfs-g-verts"></g>
          </svg>
        </div>
        <div class="bfs-textonly" hidden></div>
      </div>
      <div class="bfs-side"><table class="bfs-table"></table></div>
    </div>
    <div class="tp-legend"></div>`;
  const q = (s) => body.querySelector(s);
  const v = {
    body, strip: q('.bst-strip'), caption: q('.tp-caption'), rules: q('.rb-rules'), banner: q('.bfs-banner'), queue: q('.bfs-queue'),
    main: q('.bst-main'), scroll: q('.bst-scroll'), svg: q('.bfs-svg'), gCols: q('.bfs-g-cols'), gEdges: q('.bfs-g-edges'),
    gLabels: q('.bfs-g-labels'), gVerts: q('.bfs-g-verts'), zoomBox: q('.st-zoom'), textOnly: q('.bfs-textonly'),
    table: q('.bfs-table'), legend: q('.tp-legend'), vertEls: new Map(), edgeEls: new Map(), labelEls: new Map(),
    zoom: null, fit: null, fitKey: '', lastStep: -1, stepsRef: null, legendHtml: null, lastModel: null,
  };
  if (typeof ResizeObserver !== 'undefined') {
    v.ro = new ResizeObserver(() => {
      const w = v.body.clientWidth, hgt = v.body.clientHeight;
      if (!w || (w === v.lastW && hgt === v.lastH)) return;
      v.lastW = w; v.lastH = hgt;
      v.main.classList.toggle('bst-narrow', w < NARROW);
      if (v.lastModel) draw(v, v.lastModel);
    });
    v.ro.observe(body);
  }
  // − / Fit / +: ×1.25 a click within 0.5–2; kept until Fit or a new run.
  v.zoomBox.addEventListener('click', (e) => {
    const btn = e.target.closest('button');
    if (!btn || !v.lastModel) return;
    const z = btn.dataset.z;
    v.zoom = z === 'fit' ? null : Math.min(2, Math.max(0.5, (v.scaleNow || 1) * (z === 'in' ? 1.25 : 0.8)));
    draw(v, v.lastModel);
  });
  // Click to jump (Q16): a vertex → where it was discovered (again: served),
  // an edge → where it was checked.
  v.svg.addEventListener('click', (e) => {
    const out = v.lastModel;
    if (!out || !out.jumps) return;
    const vg = e.target.closest('[data-oid]');
    const eg = e.target.closest('[data-eid]');
    let to;
    if (vg) {
      const d = out.jumps.disc.get(vg.dataset.oid), s = out.jumps.serve.get(vg.dataset.oid);
      to = d !== undefined && state.idx !== d ? d : s;
    } else if (eg) to = out.jumps.check.get(eg.dataset.eid);
    if (to !== undefined) document.dispatchEvent(new CustomEvent('viz:goto', { detail: to }));
  });
  body._bfsView = v;
  return v;
}

// Pixel position of each vertex: fixed per program run.
function place(L) {
  const pos = new Map();
  let W = 0, H = 0;
  for (const [oid, p] of L.pos) {
    const x = PAD + p.col * COL_W + (p.unreached ? REST_GAP : 0);
    const y = TOP + p.row * ROW_H + R;
    pos.set(oid, { x, y, ...p });
    W = Math.max(W, x); H = Math.max(H, y);
  }
  return { pos, W: W + PAD + 10, H: H + R + 26 };
}

function fitScale(v, W, H) {
  const vp = state.viewport || { device: 'laptop' };
  const base = vizScale(vp.device);
  const aw = v.scroll.clientWidth - 4, ah = v.scroll.clientHeight - 4;
  if (aw <= 0) return base;
  // A small graph may grow past the base scale (up to ×1.6) to fill a big pane.
  return Math.max(0.5, Math.min(Math.max(base, 1.6), aw / W, ah > 40 ? ah / H : base));
}

// Arrow from a to b: straight to the next column, curved otherwise (back,
// same column, long jumps, opposite pairs). Returns the path and its middle.
function edgeGeom(a, b, curved) {
  if (a === b) {
    const { x, y } = a;
    return { d: `M ${x - 9} ${y - R + 3} C ${x - 34} ${y - R - 40}, ${x + 34} ${y - R - 40}, ${x + 9} ${y - R + 3}`, mx: x, my: y - R - 30 };
  }
  const dx = b.x - a.x, dy = b.y - a.y, len = Math.hypot(dx, dy) || 1;
  const nx = -dy / len, ny = dx / len;
  const off = curved ? Math.max(22, Math.min(64, len * 0.22)) : 0;
  const cx = (a.x + b.x) / 2 + nx * off, cy = (a.y + b.y) / 2 + ny * off;
  const toward = (p, tx, ty, r) => { const ux = tx - p.x, uy = ty - p.y, l = Math.hypot(ux, uy) || 1; return [p.x + (ux / l) * r, p.y + (uy / l) * r]; };
  const [x1, y1] = toward(a, cx, cy, R + 1);
  const [x2, y2] = toward(b, cx, cy, R + 3);
  return { d: curved ? `M ${x1} ${y1} Q ${cx} ${cy} ${x2} ${y2}` : `M ${x1} ${y1} L ${x2} ${y2}`, mx: 0.25 * x1 + 0.5 * cx + 0.25 * x2, my: 0.25 * y1 + 0.5 * cy + 0.25 * y2 };
}

function draw(v, out) {
  const m = out.model;
  v.textOnly.hidden = !out.textOnly;
  v.scroll.hidden = !!out.textOnly;
  v.zoomBox.hidden = !!out.textOnly;
  if (out.textOnly) {
    v.textOnly.textContent = `${m.verts.length} vertices — too many to draw clearly, so the table on the side shows the traversal.`;
    return;
  }
  const P = place(out.layout);
  // The box's own size too: the table filling in changes it without resizing the pane.
  const key = `${v.body.clientWidth}x${v.body.clientHeight}x${v.scroll.clientWidth}x${v.scroll.clientHeight}${v.main.className}`;
  if (v.fitKey !== key || v.fit === null) { v.fitKey = key; v.fit = fitScale(v, P.W, P.H); }
  const scale = v.zoom ?? v.fit;
  v.scaleNow = scale;
  v.svg.setAttribute('viewBox', `0 0 ${P.W} ${P.H}`);
  v.svg.setAttribute('width', Math.ceil(P.W * scale));
  v.svg.setAttribute('height', Math.ceil(P.H * scale));
  for (const btn of v.zoomBox.children) btn.setAttribute('aria-pressed', String(btn.dataset.z === 'fit' && v.zoom === null));

  // Column labels: distance from the layout's start; dimmed during runs from elsewhere (Q9).
  const L = out.layout;
  const ch = [];
  for (let c = 0; c < L.levels; c++) ch.push(`<text class="bfs-col${out.dimCols ? ' bfs-col-dim' : ''}" x="${PAD + c * COL_W}" y="14" text-anchor="middle">d ${c}</text>`);
  if (L.hasRest) {
    const x = PAD + L.levels * COL_W + REST_GAP;
    ch.push(`<line class="bfs-rest-line" x1="${x - REST_GAP / 2 - COL_W / 2 + 6}" y1="4" x2="${x - REST_GAP / 2 - COL_W / 2 + 6}" y2="${P.H - 6}"/>`);
    ch.push(`<text class="bfs-col bfs-col-rest" x="${x}" y="14" text-anchor="middle">not reached</text>`);
  }
  ch.push(`<text class="bfs-col-note${out.dimCols ? ' bfs-col-dim' : ''}" x="${PAD - R}" y="30">columns: distance from ${esc(out.layoutStartKey)}</text>`);
  const colsHtml = ch.join('');
  if (v.gCols._html !== colsHtml) { v.gCols.innerHTML = colsHtml; v.gCols._html = colsHtml; }

  // Edges.
  const pairs = new Set();
  for (const vx of m.verts) for (const e of vx.edges) pairs.add(`${vx.oid}>${e.to}`);
  const seenE = new Set(), seenL = new Set();
  for (const vx of m.verts) {
    const a = P.pos.get(vx.oid);
    if (!a) continue;
    for (const e of vx.edges) {
      const b = P.pos.get(e.to);
      if (!b) continue;
      seenE.add(e.id);
      const curved = a !== b && (pairs.has(`${e.to}>${vx.oid}`) || b.col !== a.col + 1 || !!a.unreached !== !!b.unreached);
      const g = edgeGeom(a, b, curved);
      let path = v.edgeEls.get(e.id);
      if (!path) { path = svgEl('path'); v.gEdges.appendChild(path); v.edgeEls.set(e.id, path); }
      if (path._d !== g.d) { path.setAttribute('d', g.d); path._d = g.d; }
      const mark = out.edgeMarks.get(e.id);
      path.setAttribute('class', `bfs-edge${mark ? ` bfs-edge-${mark}` : ''}`);
      path.setAttribute('marker-end', `url(#${mark === 'path' ? 'bfsArrowPath' : mark === 'tree' ? 'bfsArrowTree' : mark === 'check' || mark === 'skip' ? 'bfsArrowHot' : 'bfsArrow'})`);
      path.dataset.eid = e.id;
      if (e.w !== null && e.w !== undefined) {
        seenL.add(e.id);
        let tx = v.labelEls.get(e.id);
        if (!tx) { tx = svgEl('text', { class: 'bfs-w', 'text-anchor': 'middle' }); v.gLabels.appendChild(tx); v.labelEls.set(e.id, tx); }
        tx.setAttribute('x', g.mx); tx.setAttribute('y', g.my - 3); tx.textContent = String(e.w);
      }
    }
  }
  for (const [k, el] of v.edgeEls) if (!seenE.has(k)) { el.remove(); v.edgeEls.delete(k); }
  for (const [k, el] of v.labelEls) if (!seenL.has(k)) { el.remove(); v.labelEls.delete(k); }

  // Vertices.
  const seenV = new Set();
  const onPath = new Set(out.path ? out.path.oids : []);
  for (const vx of m.verts) {
    const p = P.pos.get(vx.oid);
    if (!p) continue;
    seenV.add(vx.oid);
    let g = v.vertEls.get(vx.oid);
    if (!g) {
      g = svgEl('g', { class: 'bfs-v' });
      g.appendChild(svgEl('circle', { class: 'bfs-ring', r: R + 5 }));
      g.appendChild(svgEl('circle', { class: 'bfs-dot', r: R }));
      g.appendChild(svgEl('text', { class: 'bfs-key', 'text-anchor': 'middle', y: 5 }));
      const bd = svgEl('g', { class: 'bfs-badge', transform: `translate(${R - 2}, ${R + 2})` });
      bd.appendChild(svgEl('rect', { rx: 6, ry: 6, height: 14, y: -7 }));
      bd.appendChild(svgEl('text', { 'text-anchor': 'middle', y: 4 }));
      g.appendChild(bd);
      g.appendChild(svgEl('title'));
      g.dataset.oid = vx.oid;
      g.style.opacity = '0';
      v.gVerts.appendChild(g);
      v.vertEls.set(vx.oid, g);
      void g.getBoundingClientRect();
    }
    g.style.opacity = '1';
    g.setAttribute('transform', `translate(${p.x}, ${p.y})`);
    const st = out.states.get(vx.oid) || 'plain';
    const cls = ['bfs-v', `bfs-${st}`];
    if (vx.oid === out.startOid) cls.push('bfs-start');
    if (onPath.has(vx.oid)) cls.push('bfs-onpath');
    if (out.path && out.path.walk === vx.oid) cls.push('bfs-walk');
    g.setAttribute('class', cls.join(' '));
    const [, , tk, bd, title] = g.children;
    const label = vx.key.length > 4 ? vx.key.slice(0, 4) + '…' : vx.key;
    if (tk.textContent !== label) tk.textContent = label;
    const d = out.badges.get(vx.oid);
    bd.style.display = d === undefined ? 'none' : '';
    if (d !== undefined) {
      const txt = `d=${d}`;
      const bw = txt.length * 6 + 8;
      bd.firstChild.setAttribute('x', -bw / 2); bd.firstChild.setAttribute('width', bw);
      bd.lastChild.textContent = txt;
    }
    title.textContent = `${vx.key} · visited ${pyVal(vx.visited)} · distance ${pyVal(vx.distance)} — click: jump to where it was discovered, again: served`;
  }
  for (const [k, g] of v.vertEls) if (!seenV.has(k)) { g.remove(); v.vertEls.delete(k); }
  keepInView(v, out, P, scale);
}

// Scroll the current (or path-walk) vertex into view when the graph overflows.
function keepInView(v, out, P, s) {
  const cur = [...out.states].find(([, st]) => st === 'current');
  const oid = (out.path && out.path.walk) || (cur && cur[0]);
  const p = oid && P.pos.get(oid);
  const sc = v.scroll;
  if (!p || !sc.clientWidth) return;
  const x1 = (p.x - 60) * s, x2 = (p.x + 60) * s, y1 = (p.y - 50) * s, y2 = (p.y + 50) * s;
  let left = sc.scrollLeft, top = sc.scrollTop;
  if (x1 < left || x2 > left + sc.clientWidth) left = Math.max(0, (x1 + x2) / 2 - sc.clientWidth / 2);
  if (y1 < top || y2 > top + sc.clientHeight) top = Math.max(0, (y1 + y2) / 2 - sc.clientHeight / 2);
  if (left !== sc.scrollLeft || top !== sc.scrollTop) sc.scrollTo({ left, top });
}

function queueHtml(out) {
  const parts = [];
  const qd = out.queue;
  if (qd) {
    const cells = qd.items.map((it, k) => {
      const front = qd.front !== null && k === qd.front;
      return `<span class="bfs-qc${it.served ? ' bfs-qc-served' : ''}${it.dup ? ' bfs-qc-dup' : ''}${front ? ' bfs-qc-front' : ''}" title="${it.served ? 'served' : 'waiting'}${it.dup ? ' — in the queue twice' : ''}"><b>${esc(it.key)}</b><i>${it.dist === null || it.dist === undefined ? '·' : esc(it.dist)}</i>${front ? `<u>▲ ${esc(qd.frontName)}</u>` : ''}</span>`;
    });
    if (qd.front !== null && qd.front >= qd.items.length) cells.push(`<span class="bfs-qc bfs-qc-end bfs-qc-front"><b>&nbsp;</b><i>&nbsp;</i><u>▲ ${esc(qd.frontName)} (empty)</u></span>`);
    const servedPop = qd.servedPop && qd.servedPop.length ? `<span class="bfs-qlabel">served</span>${qd.servedPop.map((k) => `<span class="bfs-qc bfs-qc-served"><b>${esc(k)}</b><i>&nbsp;</i></span>`).join('')}<span class="bfs-qsep"></span>` : '';
    parts.push(`<div class="bfs-qrow"><span class="bfs-qlabel">${esc(qd.name)}</span>${servedPop}<span class="bfs-qcells">${cells.join('') || '<span class="tp-cap-muted">[]</span>'}</span><span class="bfs-qhint">vertex / distance</span></div>`);
  }
  if (out.order) {
    parts.push(`<div class="bfs-orow${out.order.past ? ' bfs-past' : ''}"><span class="bfs-qlabel">${esc(out.order.name)}</span>[${out.order.items.map((k, n) => `<span class="bst-chip${n === out.order.items.length - 1 && !out.order.past ? ' bst-chip-new' : ''}">${esc(k)}</span>`).join(', ')}]${out.order.past ? ' <span class="tp-cap-muted">(last run)</span>' : ''}</div>`);
  }
  return parts.join('');
}

function tableHtml(out) {
  const S = out.schema;
  const head = `<tr><th>vertex</th><th>${esc(S.edgesAttr)}</th>${S.visitedAttr ? `<th>${esc(S.visitedAttr)}</th>` : ''}${S.distAttr ? `<th>${esc(S.distAttr)}</th>` : ''}${S.prevAttr ? `<th>${esc(S.prevAttr)}</th>` : ''}</tr>`;
  const rows = out.table.map((r) => {
    const c = (f) => (r.changed && (r.changed.has(f) || r.changed.has('row')) ? ' class="bfs-chg"' : '');
    const edges = r.edges.length ? r.edges.map((e) => `<span class="bfs-ek${e.checking ? ' bfs-ek-on' : ''}">${esc(e.key)}${e.w !== null && e.w !== undefined ? `<sub>${esc(e.w)}</sub>` : ''}</span>`).join(' ') : '<span class="tp-cap-muted">—</span>';
    return `<tr class="bfs-row-${r.state}"><td class="bfs-tk">${esc(r.key)}</td><td${c('edges')}>${edges}</td>${S.visitedAttr ? `<td${c('visited')}>${pyVal(r.visited)}</td>` : ''}${S.distAttr ? `<td${c('distance')}>${pyVal(r.distance)}</td>` : ''}${S.prevAttr ? `<td${c('previous')}>${esc(pyVal(r.previous))}</td>` : ''}</tr>`;
  });
  return `<thead>${head}</thead><tbody>${rows.join('')}</tbody>`;
}

const LEGEND = [
  ['bfs-sw-plain', 'not seen'],
  ['bfs-sw-queued', 'in the queue'],
  ['bfs-sw-served', 'served'],
  ['bfs-sw-current', 'being served'],
  ['bfs-sw-start', 'start'],
  ['bfs-sw-tree', 'discovery edge (BFS tree)'],
  ['bfs-sw-check', 'edge being checked'],
  ['bfs-sw-skip', 'skipped edge'],
];

let cache = { steps: null, facts: null };
const facts = () => {
  if (cache.steps !== state.steps) cache = { steps: state.steps, facts: analyse(state.steps) };
  return cache.facts;
};
export const bfsFound = () => state.steps.length > 0 && graphFound(facts());

export function renderBfsPanel() {
  if (!state.steps.length) { hideOutTabsAll(state.dsaMode); return; }
  const F = facts();
  const tab = els.tabBfs;
  const body = els.bfsBody;
  const first = graphFound(F) ? F.first : -1;
  els.outTabs.hidden = false;
  els.outTitle.hidden = true;
  tab.hidden = false;
  if (!state.userTab && !state.bfsAnnounced && first >= 0 && state.idx >= first) {
    state.bfsAnnounced = true;
    state.outTab = 'bfs';
  }
  els.tabOut.classList.toggle('active', state.outTab === 'out');
  tab.classList.toggle('active', state.outTab === 'bfs');
  els.output.hidden = state.outTab !== 'out';
  body.hidden = state.outTab !== 'bfs';
  if (state.outTab !== 'bfs') return;

  const out = first >= 0 && state.idx >= first ? frameAt(F, state.idx) : null;
  if (!out) {
    if (body._bfsView && body._bfsView.ro) body._bfsView.ro.disconnect();
    body._bfsView = null;
    showMessage(body, first < 0 ? NEEDS : 'The graph has not been created yet.', 'Use Prev/Next to navigate.');
    return;
  }
  const v = ensureView(body);
  if (v.stepsRef !== state.steps) {
    v.gEdges.innerHTML = ''; v.gLabels.innerHTML = ''; v.gVerts.innerHTML = '';
    v.edgeEls.clear(); v.vertEls.clear(); v.labelEls.clear();
    v.zoom = null; v.fit = null; v.gCols._html = null;
  }
  v.stepsRef = state.steps;
  v.lastStep = state.idx;
  const ms = animMs();
  body.style.setProperty('--tp-anim', `${ms}ms`);
  v.lastModel = out;

  const c = out.counters;
  const live = c && c.live;
  const startKey = out.startOid ? out.model.byOid.get(out.startOid)?.key : null;
  v.strip.innerHTML = `
    <span class="tp-arr">${esc(out.schema.graphCls)} ${esc(out.graphName)}</span>
    ${startKey ? `<span class="tp-ptr${live ? '' : ' bst-op-last'}">${live ? '' : '<span class="tp-cap-muted">last: </span>'}bfs(${esc(startKey)})</span>` : ''}
    ${out.banner ? '<span class="tp-badge ht-badge-err">error</span>' : ''}
    ${c ? `<span class="bst-counters">served <b>${c.served}</b><span class="rt-dot">·</span>edges checked <b>${c.checked}</b><span class="rt-dot">·</span>queue <b>${c.qNow}</b> (peak ${c.qPeak})</span>` : ''}
    <span class="bst-counters">V <b>${out.model.verts.length}</b><span class="rt-dot">·</span>E <b>${out.model.verts.reduce((s, x) => s + x.edges.length, 0)}</b></span>`;
  v.rules.hidden = !out.rules;
  if (out.rules) {
    const rh = out.rules.map((x) => `<span class="rb-rule ${x.ok ? 'rb-rule-ok' : 'rb-rule-bad'}">${x.ok ? '✓' : '✗'} rule ${x.n}: ${esc(x.text)}</span>`).join('');
    if (v.rules._html !== rh) { v.rules.innerHTML = rh; v.rules._html = rh; }
  }
  v.banner.hidden = !out.banner;
  if (out.banner) v.banner.textContent = out.banner;
  setCaption(v, out.caption);
  const qh = queueHtml(out);
  if (v.queue._html !== qh) { v.queue.innerHTML = qh; v.queue._html = qh; }
  const th = tableHtml(out);
  if (v.table._html !== th) { v.table.innerHTML = th; v.table._html = th; }
  draw(v, out);
  setLegend(v, LEGEND);
}
